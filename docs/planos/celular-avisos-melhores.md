# Celular › Avisos que servem para alguma coisa e app mais rápido

> **Estado (29/12/2026): parcial.** As 7 partes estão na main desde 29/12; falta o celular real (§7). Ver `docs/quadro.md`.

Marcação: **[S]** = suposição, não conferida. O resto foi lido no código ou medido no build atual (`dist/phone`).

## 1. Objetivo

1. O aviso diz o que é (ferramenta e alvo, a pergunta, ou o que terminou).
2. Tocar nele abre exatamente aquilo. Se já passou, o app diz isso.
3. A inscrição não some calada. Dá para testar pelo app e ver o estado.
4. O app abre e volta do segundo plano sem esperas que são do nosso código.

### O que aconteceu com o "não achei nada pra responder"

Não dá para saber qual destes casos foi sem olhar o aparelho. Os quatro existem no código:

| # | Causa | Onde |
|---|---|---|
| 1 | O hook espera 5 min, apaga o pedido e o Claude pergunta no PC. O aviso continua na bandeja, e o toque abre uma tela vazia. | `notch/claude/hook.js` (`ESPERA_MAX_MS`) |
| 2 | O toque não diz qual pedido abrir (`focus: null`). Com "Notch inteiro no celular" ligado, o pedido só aparece depois que o espelho conecta, e sem destaque. | `panel-app.tsx`, `phone-app.tsx` |
| 3 | Era "Claude terminou": não há o que responder, e o aviso não diz a sessão nem o resultado. | `sw.js` |
| 4 | Se o detalhe do note já estava aberto, o toque não muda aba nem rolagem. | `panel-app.tsx` (`onMessage`) |

### Fica de fora

- App Android próprio (seção 9), dependência nova, porta aberta, Funnel ou túnel.
- Texto de sessão ou de pedido dentro do push, ou em qualquer log.
- Permitir comando perigoso pelo celular; aprovar plano pelo celular.
- Texto livre do celular para o Claude (motivo ao negar, resposta escrita). O hook já aceita (`mensagem`, `livres`), mas a ponte proíbe por regra. Mudar isso é decisão à parte.
- Dividir o pacote JS. As telas do celular têm 5 a 27 KB cada; o peso está no `react-dom` e nos componentes do notch inteiro, que a tela principal já usa. Ganho incerto.
- Tirar o preflight por consulta dos notes que não são o de origem (+1 ida e volta). Exige mudar o contrato com pontes antigas; só vale depois de medir.

## 2. Partes e ordem

| Parte | Nome | Mexe em | Tam. |
|---|---|---|---|
| 1 | Celular › Avisos que não se perdem (parte 1 de 7) | ponte, SW, app | M |
| 2 | Celular › Tocar no aviso abre o lugar certo (parte 2 de 7) | ponte, SW, app | M |
| 3 | Celular › Aviso que diz o que é (parte 3 de 7) | SW, app | M |
| 4 | Celular › App abre na hora (parte 4 de 7) | ponte (arquivos), SW (cópia) | P/M |
| 5 | Celular › App volta e responde na hora (parte 5 de 7) | ponte (consultas), app (consultas) | M |
| 6 | Celular › Aviso some quando já foi respondido (parte 6 de 7) | ponte, SW, app | P |
| 7 | Celular › Avisar mais cedo quando ele está longe do PC (parte 7 de 7) | host, hook, ponte, notch | M |

**Ordem:** 1 → 2 → 3 → 6 e 4 em sequência, porque todas tocam `sw.js` e `server.js`. A 5 pode rodar em paralelo com a 1: só `server.js` é comum, em trechos diferentes. A 7 fica por último e sozinha, porque é a única que toca host e hook.

Se for para escolher: 1, 2 e 3 resolvem a queixa dos avisos; 4 e 5, a da lentidão.

**Conflito com as sessões #160 e #161 (lista "Hoje"):** nenhum em `notch2/phone`, `notch2/ui/src/phone` ou `notch2/ui/phone-public`. Só `notch2/CONTRATOS.md` é comum, em seções diferentes: manter os dois lados. Na junção, também `novidades.json` e `docs/quadro.md`. O worktree que parece ser da #161 estava limpo, então confirmar quando ela tiver diff.

## 3. Decisões

### 3.1 Conteúdo do aviso
- **O push leva só ids opacos.** O service worker (SW) busca o texto na ponte com o Bearer que já guarda no IndexedDB.
- **Prazo da busca: 2,5 s.** Sem resposta, mostra o texto de hoje. Resposta tardia (até 8 s no total) troca o mesmo aviso em silêncio: mesma `tag`, `renotify: false`, `silent: true`. O Chrome dá bem mais que isso ao evento push, cerca de 90 s [S].
- **Sempre mostra um aviso.** O Chrome tolera poucos pushes sem notificação e depois mostra um aviso genérico. O limite atual não foi confirmado [S].
- **A busca depende do Tailscale do celular estar de pé.** Com a VPN dormindo, sai o texto de hoje. Só o aparelho diz a frequência; a parte 5 mostra os tempos.

### 3.2 Tela bloqueada
A web não controla o que aparece com a tela bloqueada. Quem manda é o Android ("conteúdo sensível nas notificações"), e o texto também fica no histórico de notificações, se ele estiver ligado.

Ajuste por note: **"Mostrar o conteúdo nos avisos"**, guardado só no celular. Padrão recomendado: **ligado**. O note da empresa pode ficar desligado. Desligado, o SW nem busca o texto.

### 3.3 Botões no aviso
Permitir e Negar seguem a regra de hoje: um pedido só, de permissão, sem `danger` nem `cut`. A ponte recusa perigoso + permitir de qualquer jeito (`so-no-pc`). Perigoso mostra o texto com "Só no PC" e nenhum botão.

### 3.4 Responder: o que dá e o que não dá

| Situação | Pelo app do notch |
|---|---|
| Permissão comum | Permitir ou Negar, também no aviso |
| Pergunta com opções | sim, no app |
| Comando perigoso, aprovar plano | não; "Responder no terminal" |
| Sim/Não da fila | sim |
| Deixar um próximo pedido para sessão **trabalhando** | sim, pela fila: ela oferece no próximo fim de turno |
| Mandar mensagem a sessão que **já terminou** | **não** |

A última linha é limite do mecanismo: o hook só entrega item da fila no evento de fim de turno, e nada nosso acorda uma sessão parada. O caminho é o **app do Claude com Remote Control**:
- Continua a mesma sessão local pelo celular, com o PC ligado e a sessão aberta.
- Liga com `/remote-control` na sessão (terminal, VS Code ou aba Code do Desktop) ou por padrão em `/config` › "Enable Remote Control for all sessions". VS Code e Desktop têm ajuste equivalente.
- Tem avisos próprios em `/config`: "Push when Claude decides" e "Push when actions required".
- Se ele ligar os dois sistemas, receberá avisos em dobro. Isso é escolha dele.

A folha da sessão que terminou diz isso em uma linha: "Para continuar a conversa, use o app do Claude (Remote Control)". Sem botão que finja mandar.

### 3.5 Os 20 segundos
Fazem sentido com ele no PC, porque dão tempo de responder no notch. Longe do PC, só gastam o prazo do pedido. A parte 7 usa a ausência (2 min sem teclado e mouse): **longe = 3 s; perto = 20 s**.

### 3.6 App aberto
O aviso sai **sem som**, o app mostra uma faixa e fecha o aviso cerca de 2 s depois. Não suprimir o aviso: o Chrome parece dispensar a notificação com a página visível, mas isso não foi confirmado para app instalado no Android [S].

### 3.7 Por que a inscrição some

| Causa | Certeza | Correção |
|---|---|---|
| A renovação (`syncPush`) só roda no cartão da aba Ajustes; abrir o app não renova nada | certa | parte 1: roda ao abrir, para todos os notes |
| Google responde 404/410 (app reinstalado, dados limpos, permissão retirada, token trocado): a ponte apaga e ninguém é avisado | certa | parte 1: guarda "perdida"; app recria; parte 7: PC mostra |
| `auth.load()` e `push.load()` devolvem `[]` em **qualquer** erro de leitura. Com o arquivo preso por um instante, o `prune([])` do tick apaga **todas** as inscrições | bug real; não sei se já ocorreu | parte 1 |
| Parear de novo cria outro aparelho, e a inscrição do antigo é podada | certa | parte 1: reinscreve após parear |
| Não há `pushsubscriptionchange`; os SW de `./n/<id>/` não recebem `update()` | certa | parte 1 |

A orquestradora pode conferir no `ponte.log` só as linhas "inscrição encerrada pelo servidor", "removida", "recusada" e "aparelho pareado". Elas não têm dado privado.

## 4. Contratos

Toda rota nova segue a ordem Host → Origin → dono do Tailscale → Bearer, com CORS igual ao das outras. O log leva só evento e código, nunca id, título ou projeto.

### 4.1 Payload do push (compatível com SW antigo, que ignora campo extra)

| Payload | Novo | Nível mínimo do SW |
|---|---|---|
| `{t:'claude', n, p, id?, r?}` | `r` = id do pedido mais recente, de qualquer tipo. `id` mantém o sentido de hoje: "pode ter Permitir/Negar" | 1 |
| `{t:'done', p, s?}` | `s` = 16 hex, início do SHA-256 de sessão + `fim` | 1 |
| `{t:'test'}` | parte 1 | **2** |
| `{t:'clear', r}` | parte 6 | **3** |

O SW antigo trata `t` desconhecido como "um pedido esperando você". Por isso `test` e `clear` só vão para inscrição que declarou o nível.

### 4.2 Nível do SW
- `sw.js`: constante `PUSH_LEVEL`. Hoje, sem resposta = 1; parte 1 → 2; parte 6 → 3.
- A página pergunta por `MessageChannel` `{t:'level'}` e recebe `{level}`. Sem resposta em 1 s = 1.
- `POST /api/push/subscribe` ganha `v` opcional, inteiro de 1 a 99; ausente = 1. Fica no registro de `push.json`.

### 4.3 Rotas
- **`GET /api/push/status`** → `{ state: 'on'|'lost'|'off', level, lastOkAt: ISO|null }`, só do aparelho do Bearer.
- **`POST /api/push/test`** → `{ ok: true }`. Erros: 404 `sem-inscricao`, 409 `app-antigo` (nível < 2), 410 `perdida`, 429 `espere` (1 a cada 10 s), 502 `envio`.
- **`GET /api/notice?r=<id>`** ou **`?s=<16 hex>`**:
  - pedido aberto: `{ kind:'request', state:'open', n, title, line, request: PhoneRequest }`
  - pedido que já saiu: `{ kind:'request', state:'gone', how:'phone'|'other'|'expired' }`
  - sessão: `{ kind:'session', state:'open', project, title, summary, endedAt, error, working }`
  - sessão que não existe mais: `{ kind:'session', state:'gone' }`
  - 400 `pedido` se faltar, vier os dois ou o formato estiver errado.
- `title` (até 60) e `line` (até 140) vêm prontos da ponte, sem caracteres de controle nem quebra de linha. `summary` até 220.
- `how`: memória da ponte, 30 min e até 50 itens. `phone` = respondido por esta ponte; `expired` = sumiu depois do prazo de espera; `other` = sumiu antes. Ponte reiniciada e sem memória = `other`.
- `s`: a ponte guarda `s → sessão` na mesma memória. Sem ela, recalcula sobre as sessões atuais.
- **`GET /api/summary` e `GET /api/mirror`** ganham `c=<8 hex>` opcional, o id da página:
  - mesmo aparelho e mesmo `c`: a consulta nova **troca** a antiga, que termina com 204;
  - `c` diferente: até 2 por aparelho; a terceira = 429;
  - sem `c` (app antigo): regra de hoje.

### 4.4 Endereço e mensagens SW ↔ página
- Hash: `#nota=<id>&pedido=<reqid>` (já aceito por `parseNoteHash`) e novo `#nota=<id>&sessao=<16 hex>`. Sem `nota` (SW da raiz): `#pedido=<reqid>` e `#sessao=<16 hex>`. Sem id, vale o de hoje.
- `postMessage` do toque: `{t:'pedido', note?, r?}` e `{t:'done', note?, s?}`.
- `postMessage` com o app aberto: `{t:'notice', kind, note?, r?|s?, title, line}`.

### 4.5 Guardado no celular
- `TailnetNote` e `SwNote` ganham `noticeText?: boolean` (ausente = ligado). Entrar também em `readTailnetFields`, que descarta campo desconhecido.
- `wantPush?: boolean` por note: ligado ao "Ligar avisos", desligado ao "Desligar". É o que permite recriar inscrição perdida sem desfazer a vontade dele. Quem já tem inscrição migra para `true`.
- **Nenhum texto de sessão ou pedido é gravado no aparelho.**

### 4.6 Host (parte 7)
- `celular\ausente.ativo`: existe enquanto não há teclado nem mouse há 2 min. Arquivo vazio.
- `estado.json` › `devices[].push`: `'on'|'lost'|'off'`. Ausente = ponte antiga, sem texto.

## 5. Partes em detalhe

Caminhos relativos a `C:\Projetos\Pessoal\note-setup`. "Exclusivo" = nenhuma outra parte cria ou altera o arquivo.

### Parte 1 — Avisos que não se perdem

**Altera:** `notch2/phone/push.js`, `notch2/phone/auth.js`, `notch2/phone/server.js`, `notch2/ui/phone-public/sw.js`, `notch2/ui/src/phone/{panel-push.ts,push-card.tsx,panel-app.tsx,phone-api.ts,panel-store.ts,sw-notes.ts,sw-update.ts,phone-logic.ts}`, `notch2/CONTRATOS.md` (seções 3 e 9).
**Cria:** `notch2/phone/testes/avisos-inscricao.test.js`, `notch2/ui/tools/testes/celular-avisos.test.mjs`, `notch2/ui/tools/scenes/celular-avisos.mjs`.
**Exclusivos:** `auth.js`, `panel-push.ts`, `push-card.tsx`, `sw-update.ts`.

1. `auth.load()` e `push.load()`: `ENOENT` = vazio. Outro erro ou JSON quebrado = `null` (não confiável), nova tentativa no próximo tick e a última lista boa em memória. Nunca gravar por cima com base em `null`.
2. O tick só chama `pushStore.prune()` com a lista de aparelhos confiável.
3. `push.js`: guardar `v`, `lastOkAt` e `lostAt`. No 404/410, apagar a inscrição e manter `{deviceId, lostAt}` até nova inscrição ou o aparelho ser desconectado.
4. Rotas `status` e `test`. O teste usa o `pusher.send` atual, ttl 60, sem repetir.
5. `sw.js`: `PUSH_LEVEL = 2`; responder `{t:'level'}`; `t:'test'` mostra "Aviso de teste" / "Os avisos deste note estão chegando", tag própria; `pushsubscriptionchange` recria com a mesma chave e manda para a ponte. Se falhar, a próxima abertura resolve.
6. `syncPush` ao abrir o app e ao voltar depois de mais de 1 h, para todos os notes, um por vez e sem travar a tela. Recria só se `wantPush` e permissão concedida. **Nunca pede permissão sozinho.**
7. `registerShell`: chamar `update()` também nos registros `./n/<id>/`.
8. Cartão em Ajustes: "Avisos ligados neste celular", "Última entrega há N min", botão **"Mandar um aviso de teste"**, com resultado em português:
   - "Mandei. Deve chegar em alguns segundos."
   - "O Google encerrou a inscrição. Ligando de novo…"
   - "Atualize o notch no PC para testar." (ponte antiga, 404)
   - "Feche e abra o app uma vez para testar." (409)

### Parte 2 — Tocar no aviso abre o lugar certo

**Altera:** `notch2/phone/claude.js`, `notch2/phone/server.js`, `notch2/ui/phone-public/sw.js`, `notch2/ui/src/phone/{panel-app.tsx,phone-app.tsx,requests.tsx,phone-logic.ts,phone-api.ts}`, `notch2/CONTRATOS.md` (seção 9).
**Cria:** `notch2/phone/notice.js` (memória e resposta), `notch2/phone/notice-text.js` (título e linha), `notch2/phone/testes/avisos-detalhe.test.js`, `notch2/ui/src/phone/notice-view.tsx`.

1. `notice-text.js`: títulos em português por ferramenta, iguais aos de `requestHeading`. Um teste compara as duas tabelas.
   - Comando → "Rodar comando" + descrição e comando curto.
   - Arquivo → ação + nome do arquivo.
   - Pergunta → "Pergunta do Claude" + texto da pergunta.
   - Vários → linha do mais recente + "e mais N".
2. `notice.js`: memória com TTL, `how` e a chave `s`. O resumo sai do arquivo da sessão (`titulo`, `resumo`, `projeto`, `fim`), sem ler transcript.
3. Payload com `r` e `s`. Atualizar `fino.test.js`, que exige o payload exato de hoje.
4. `sw.js`: guardar `r`/`s` em `notification.data` e usá-los na URL e na mensagem do toque.
5. `panel-app.tsx`: todo toque leva `{focus, seq}`. O `seq` novo força a aba Agora e a rolagem, mesmo com o detalhe já aberto.
6. `phone-app.tsx`: com `focus` de pedido, o `RequestCard` aparece **no topo e destacado, acima do espelho e sem esperar por ele**. Consultar `/api/notice?r=` em paralelo ao resumo e usar o que chegar primeiro.
7. `notice-view.tsx`: folha da sessão com título, projeto, "terminou há N min", resumo e a linha do Remote Control.
8. Pedido que saiu, no mesmo lugar do cartão:
   - `phone`: "Você já respondeu isso pelo celular."
   - `other`: "Já foi respondido no PC."
   - `expired`: "O Claude parou de esperar aqui. Responda no PC ou no app do Claude."
   - Botão "Fechar" e lista de outros pedidos abertos, se houver.
9. Ponte antiga (404): procurar o id nos pedidos do resumo. Não achou = "Esse pedido não está mais esperando."

### Parte 3 — Aviso que diz o que é

**Altera:** `notch2/ui/phone-public/sw.js`, `notch2/ui/src/phone/{push-card.tsx,panel-store.ts,sw-notes.ts,panel-app.tsx}`, `notch2/CONTRATOS.md`.
**Cria:** `notch2/ui/src/phone/notice-banner.tsx`.

(`push-card.tsx` volta aqui só para o interruptor; por isso 1 e 3 nunca rodam juntas.)

1. `fetchNotice()` no SW: URL montada pelo host guardado (validado por `NOTE_HOST_RE`), `redirect:'error'`, `credentials:'omit'`, prazo de 2,5 s, mesmo molde de `answerFromNotification`.
2. Textos:

| Caso | Título | Corpo |
|---|---|---|
| Comando | `Avell · Rodar comando` | `Compilar a interface: npm run build` |
| Pergunta | `Avell · Pergunta do Claude` | texto da pergunta |
| Perigoso | `Avell · Comando perigoso` | comando curto + ` · Só no PC` |
| Vários | `Avell · 3 pedidos esperando` | o mais recente + `e mais 2` |
| Terminou | `Avell · Claude terminou` | título da sessão + quebra + primeira linha do resumo |
| Terminou com erro | `Avell · Claude parou com erro` | título da sessão |
| `gone` ao chegar | título de hoje, sem som | "Já foi respondido" |
| Sem resposta, ponte antiga ou ajuste desligado | textos de hoje | textos de hoje |

3. Resposta tardia troca o aviso só se a mesma `tag` ainda estiver na bandeja com o mesmo `r`/`s`. Ele pode ter dispensado, e não deve voltar.
4. "Terminou": tag por sessão (`done[-id]-<s>`). A partir do 4º, um único "4 sessões terminaram", com até 3 títulos, e os outros fecham.
5. App visível (`clients.matchAll`): aviso `silent`, mensagem `notice`; a página mostra a faixa por 6 s (tocar = mesmo destino do aviso) e fecha o aviso após 2 s. Vale também para outro note. O aviso de teste nunca é silenciado.
6. Interruptor "Mostrar o conteúdo nos avisos", com a nota: "Com a tela bloqueada, quem decide se o texto aparece é o Android."

### Parte 4 — App abre na hora

**Altera:** `notch2/phone/server.js` (só `serveStatic`), `notch2/ui/phone-public/sw.js` (só cópia do app), `notch2/ui/tools/testes/celular-offline.test.mjs`, `notch2/phone/testes/servidor.test.js`, `notch2/CONTRATOS.md`.
**Cria:** `notch2/phone/static-files.js`, `notch2/phone/testes/arquivos.test.js`.

| Medido | Hoje | Depois |
|---|---|---|
| JS + CSS transferidos | 957 KB | cerca de 240 KB (brotli 5) |
| Custo de comprimir | — | cerca de 35 ms, uma vez por arquivo, em memória |
| Tempo a 5 Mbit/s (conta) | ~1,5 s | ~0,4 s |
| Primeira instalação | JS baixado duas vezes (~1,9 MB) | uma vez |

1. `static-files.js`: `zlib` do Node; brotli qualidade 5 ou gzip conforme `Accept-Encoding`; `Vary: Accept-Encoding`; cache em memória por caminho + mtime + tamanho; só texto acima de 1 KB. PNG vai como está.
2. `ETag` e resposta 304. `assets/` com hash: `public, max-age=31536000, immutable`. HTML, manifesto e `sw.js`: `no-cache`.
3. `sw.js`: HTML da **cópia primeiro**; a rede revalida em segundo plano. Hoje é rede primeiro com até **3 s de tela vazia** quando a VPN está acordando.
4. A revalidação só atualiza a cópia se o corpo for **idêntico** (muda só o CSP, com `withKnownCsp`). HTML diferente = versão nova: quem troca é o SW novo, sem misturar versões.
5. Sem cópia: rede, como hoje.
6. `precacheShell`: `cache:'reload'` só para arquivo sem hash.

A compressão pesa fora de casa, no relé e a cada versão nova. Em casa quase não se nota. O `tailscale serve` não deve comprimir sozinho [S]: conferir o `Content-Encoding` na resposta real.

### Parte 5 — App volta e responde na hora

**Altera:** `notch2/phone/{summary.js,mirror.js,server.js}`, `notch2/ui/src/phone/{note-live.ts,mirror-transport.ts,phone-api.ts,connection.tsx,connection-logic.ts,phone-app.tsx,panel-seen.ts}`, testes `resumo` e `espelho` (ponte), `resumo`, `conexao` e `notch-remoto` (interface), `notch2/CONTRATOS.md`.
**Cria:** `notch2/ui/src/phone/open-timing.ts`, `notch2/ui/tools/testes/celular-rapido.test.mjs`, `notch2/ui/tools/scenes/celular-rapido.mjs`.
**Exclusivos:** `summary.js`, `mirror.js`, `note-live.ts`, `mirror-transport.ts`, `connection*.ts(x)`, `panel-seen.ts`.

| Causa | Custo hoje | Correção |
|---|---|---|
| O 1º resumo espera o host até 5 s, e o celular desiste em 4 s | até 4 s + 2 s de recuo | sem `since`: responder já com o último dado do PC (ou `pc:null`, que o app aceita) e atualizar na consulta seguinte |
| `pageshow` dispara em toda abertura e aborta a 1ª consulta; a 2ª leva 429 | +400 ms | só com `event.persisted`; juntar reinícios em menos de 1 s |
| Voltar do segundo plano com consulta velha presa na ponte: 429 | resumo repete por até 20 s; espelho mostra "Sem resposta do PC" e espera 2/5/10 s | `c`, a troca da seção 4.3 |
| A espera do espelho não acorda com a tela nem com a rede | até 10 s | espera abortável; `visibilitychange`, `online` e `pageshow` tentam já e zeram o recuo |
| A ponte lê o espelho só no tick de 1 s | +0,5 s em média por toque, até 1 s | com alguém esperando, ler a cada 125 ms; sem ninguém, 1 s |
| Espelho novo responde vazio | cartões vazios piscando | segurar a 1ª resposta até o 1º lote, no máximo 1,5 s |
| HTML → JS → resumo → espelho em fila | uma ida e volta a mais | guardar só "espelho sim/não" e abrir os dois em paralelo; desenhar abas e esqueleto na hora |

1. Ponte: `summary.js` e `mirror.js`, com temporizadores que param sem ninguém esperando e no fechamento.
2. App: `c` = 8 hex por carregamento da página, só em memória.
3. 429 do espelho não conta como falha de conexão.
4. **"Tempos desta abertura"** na folha Conexão: app pronto, 1º resumo, 1º espelho e última volta do segundo plano. Só em memória e na tela.

**Só dá para saber medindo no aparelho:** tempo de executar 840 KB de JS no celular; quanto a VPN demora a acordar; se o Chrome reaproveita uma conexão morta depois do segundo plano (custaria até os 4 s de prazo); relé contra conexão direta no 4G. Se depois das partes 4 e 5 a volta continuar lenta com a ponte respondendo rápido, a causa é o Tailscale no Android, não o app.

### Parte 6 — Aviso some quando já foi respondido

**Altera:** `notch2/phone/claude.js`, `notch2/ui/phone-public/sw.js`, `notch2/ui/src/phone/{panel-app.tsx,panel-push.ts}`, testes `claude` e `celular-avisos`, `notch2/CONTRATOS.md`.
**Cria:** `notch2/ui/src/phone/notice-cleanup.ts`.

1. App: a cada resumo, fechar avisos de pedido cujo `r` não está mais aberto. Abrir a folha de uma sessão fecha o aviso dela. Usar `registration.getNotifications()` em todos os registros.
2. SW: `PUSH_LEVEL = 3`. Permitir/Negar com sucesso fecha o aviso, como hoje.
3. Ponte: mandar `{t:'clear', r}` só se **todas** valerem: o push do pedido foi entregue; nível ≥ 3; não foi este celular que respondeu; o aparelho não consultou a ponte depois do push; não há outro pedido aberto. ttl 120, urgência normal, sem repetir.
4. SW ao receber `clear`:
   - outro aviso do mesmo registro na bandeja → fecha o do pedido;
   - era o único → troca em silêncio por "Respondido no PC", sem botões;
   - o do pedido já não estava lá → "Respondido no PC", em silêncio.

**Limite honesto:** a web não garante apagar um aviso à distância sem deixar outro. Quando era o único, resta um "Respondido no PC" mudo até ele dispensar ou abrir o app.

### Parte 7 — Avisar mais cedo quando ele está longe do PC

**Altera:** `notch2/host/phone.ps1`, `notch/claude/hook.js`, `notch2/phone/{claude.js,server.js,paths.js}`, `notch2/ui/src/lib/phone.ts`, `notch2/ui/src/components/settings-phone.tsx`, `notch2/ui/src/contracts/files.ts`, `notch2/host/testes/celular.test.ps1`, testes do hook, `notch2/ui/tools/testes/phone.test.mjs`, `notch2/CONTRATOS.md` (seções 3 e 9).
**Cria:** `notch2/host/idle.cs` (`GetLastInputInfo`, C# 5). Conferir como os outros `.cs` entram no carregamento do host e no `cs-bundle.test.ps1`.

1. Host: num temporizador que já existe, checar ociosidade a cada 5 s. Mais de 120 s cria `ausente.ativo`; voltou a mexer, apaga. Apagar também ao iniciar e ao sair. Só com o celular ligado.
2. Ponte: com o marcador, `PUSH_AFTER_MS` vira 3 s. Ignorar marcador com mais de 30 s sem renovação (o host regrava a data).
3. Hook: ao fim dos 5 min, **se** `ausente.ativo` existir, continuar até 9 min (o limite do hook é 600 s). Com ele no PC, tudo igual a hoje.
4. Ponte: `ANSWERABLE_MAX_MS` passa para 9,5 min. Quem dá o fim real é o hook ao apagar o arquivo. ttl do push = tempo restante, entre 60 e 540 s.
5. Ajustes › Celular, em cada aparelho: "avisos ligados", "avisos desligados" ou, em âmbar, "avisos perdidos: abra o app no celular".

O `hook.js` roda em **toda** sessão do Claude, inclusive a da executora: testar só com `LOCALAPPDATA` temporário. Ao juntar na main, vale na hora para todas as sessões.

## 6. Testes que a executora roda

Modo leve do `.claude/agents/executor.md`, sempre com pastas temporárias, sem `npm ci`, build nem prévia.

- **Todas:** `tsc`, lint, `node --test` dos arquivos da parte e das suítes `notch2/phone/testes` e `notch2/ui/tools/testes`.
- **Parte 1:** arquivo preso (EBUSY) ou JSON quebrado não poda nada; `ENOENT` = vazio; 404/410 vira `lost` e a nova inscrição limpa; `v` ausente = 1; `test` só manda para o próprio aparelho; "Desligar" não é desfeito ao abrir; sem permissão não pede.
- **Parte 2:** `open`, os três `gone`, ponte reiniciada; `s` igual para a mesma sessão e `fim`; 400, 401, 403 e CORS da rota; títulos iguais aos de `requestHeading`; hashes novos e antigos; **log sem id nem texto**.
- **Parte 3** (carrega o `sw.js` real, como hoje): resposta em 100 ms, em 5 s, nunca, 401 e 404; ajuste desligado não faz `fetch`; perigoso e cortado sem botões; tardia não ressuscita aviso dispensado; 4 sessões agrupam; app visível = `silent`.
- **Parte 4:** brotli, gzip e sem compressão com os mesmos bytes; 304; cabeçalhos por tipo; cópia abre com a rede pendurada; HTML de outra versão não entra na cópia; CSP preservado; o que hoje exige "rede primeiro" passa a exigir "cópia primeiro".
- **Parte 5:** primeira resposta em menos de 200 ms com host mudo; mesmo `c` troca e outro `c` convive; sem `c` = regra antiga; `online` acorda a espera; toque no espelho em menos de 300 ms com host falso; nenhum temporizador vivo depois de fechar.
- **Parte 6:** cada condição do `clear` separada; nível 2 nunca recebe `clear`; os três caminhos do SW.
- **Parte 7:** parser de `.ps1`, `celular.test.ps1`, `host-lint.ps1`, `cs-bundle.test.ps1`, `npm run test:hooks`; hook com e sem `ausente.ativo` (tempos encurtados por variável só de teste).

**Orquestradora:** build, prévias `celular-avisos` (`PREVIEW_SLOT=303`) e `celular-rapido` (`PREVIEW_SLOT=304`) nos dois temas, `celular-resumo` e `celular-notch*`; conferir `Content-Encoding` no endereço real; registros (`LOG.md`, `NOTCH2.md`, `novidades.json`) e o link deste plano em `docs/quadro.md`, exigido por `docs.test.mjs`.

## 7. Roteiro no celular real

**Uma vez por entrega:** abrir o app, esperar 10 s, fechar e abrir de novo (troca do SW).

1. Ajustes: aparece "Avisos ligados neste celular". Tocar em "Mandar um aviso de teste" com o app fechado: chega em segundos.
2. Pedido de permissão comum, app fechado: o aviso diz a ferramenta e o alvo. Permitir pelo aviso funciona.
3. Outro pedido: tocar no aviso abre o cartão certo no topo, com o "Notch inteiro" ligado e desligado.
4. Responder no PC e **depois** tocar no aviso: "Já foi respondido no PC".
5. Pergunta com opções: o texto dela está no aviso; responder no app.
6. Comando perigoso: sem Permitir. Usar um pedido inofensivo que caia na regra e **negar no PC**.
7. Tela bloqueada, com o conteúdo sensível do Android permitido e escondido; depois com o ajuste do app desligado.
8. Modo fino: duas sessões terminam = dois avisos, cada um abre o próprio resumo.
9. App aberto no Avell e pedido no ThinkPad: faixa no app, sem som.
10. Velocidade, no Wi-Fi e no 4G: abrir do zero; voltar depois de 5 min; trocar de rede com o app aberto. Anotar "Tempos desta abertura" **antes** (com a parte 5 sozinha, se ela for primeiro) e depois.
11. Parte 7: ficar 2 min sem mexer no PC; o aviso chega em cerca de 3 s, e depois de 6 min ainda dá para responder.
12. Tailscale do celular desligado: chega o aviso com o texto de hoje, e o app abre da cópia dizendo que está sem alcance.

## 8. Riscos

| Risco | Cuidado |
|---|---|
| VPN dormindo faz o texto quase nunca chegar | cai no texto de hoje. Se for frequente, a alternativa é levar o texto no push, que já vai cifrado de ponta a ponta. Muda uma regra de privacidade e só entra com decisão do Gustavo |
| Cópia primeiro prende numa versão velha | `update()` a cada volta e SW novo assume; teste próprio |
| SW antigo recebe payload novo | campos extras ignorados; `t` novo só com nível declarado |
| Ponte antiga em outro note | 404 = comportamento de hoje, em todas as rotas novas |
| Leitura do espelho a cada 125 ms gasta CPU | só com alguém esperando; medir a ponte parada e em uso |
| Esperar 9 min atrasa a pergunta no PC ou no app do Claude | só quando ele está ausente |
| Vídeo longo conta como ausência | só adianta o aviso; não perde nada |
| Economia de bateria do Android (POCO) atrasa o push | teste do item 1; se atrasar, tirar o Chrome da otimização de bateria |

## 9. Um app Android próprio resolveria?

Em parte. Ele apagaria avisos em silêncio, controlaria o que aparece na tela bloqueada, aceitaria resposta escrita no próprio aviso e manteria um serviço ligado. Mas não resolveria o que mais incomoda hoje: pedido que expira, aviso sem conteúdo, toque sem destino e esperas de 1 a 5 s são do nosso código e continuariam iguais, assim como a VPN acordando. A decisão registrada em `docs/ideias-para-depois.md` (fica a PWA) continua fazendo sentido. Vale rever só depois destas partes, com os tempos medidos.

## 10. Perguntas para o Gustavo

**Respondidas em 29/12/2026: as três como recomendado.** Conteúdo no aviso ligado, com interruptor por note; "Claude terminou" só com o Modo fino; longe do PC, aviso em 3 s e pedido por 9 min.

1. **O aviso pode mostrar o texto do pedido e do resultado, inclusive na tela bloqueada se o Android deixar?** Recomendo: **sim**, com um interruptor por note para desligar no da empresa.
2. **Quer "Claude terminou" também sem o Modo fino?** Recomendo: **não, deixar como está**. Com várias sessões rodando, viraria barulho.
3. **Quando você estiver longe do PC (2 min sem mexer), pode avisar em 3 s em vez de 20 e segurar o pedido por 9 min em vez de 5?** Recomendo: **sim**. Perto do PC nada muda.
