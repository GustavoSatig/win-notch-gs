# Celular › O notch inteiro no celular (parte 3 de 4): Fila e Agentes (NI3)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (17/12/2026, só leitura), sobre a `main` em `0a1f7b2`. **[V]** = conferido no código; **[S]** = suposição a confirmar. **Substitui a §NI3 de `docs/planos/celular-notch-inteiro.md`** (a arquitetura do espelho, §0 a §4 e NI1/NI2, continua valendo). Slot de prévia: **79** (livre [V]). Tamanho **M**, **uma executora só**. Mexe em `host/phone-mirror.ps1`: roda sozinha no host.
> **Decisões da §9 tomadas pela recomendação do planejador em 17/12** (o Gustavo pode vetar depois): Fila dentro da aba Agora; Fila funciona no Modo Jogo e na tela cheia; mesmo ajuste "Notch inteiro no celular" com aviso novo; limite de 2000 caracteres pelo celular; fase renomeada para "Fila e Agentes".

## 0. Estado real [V]

**App do celular (PWA), detalhe de um note** (`ui/src/phone/phone-app.tsx` › `NoteDetail`):
- A barra de baixo tem 6 abas fixas (`NOTE_TABS` em `phone-logic.ts`): **Agora, Controle, Apps, Tela, Energia, Ajustes**.
- Com "Notch inteiro no celular" ligado (`data.mirror`), só **Agora** e **Controle** viram espelho: `PhoneNotch` (`notch-remote.tsx`) com `tab='now'` (`RemoteAgora`: `ClaudeCard` sem agentes, `MediaCard`, `ClockCard` sem agenda, `MascotCard`) e `tab='control'` (`RemoteNote` = `NoteTab` do PC, NI2). As duas ficam montadas.
- **Apps, Tela e Energia já existem no celular por fora do espelho**, nas rotas HTTP da ponte, dentro do `PcControl` (`control.tsx`): `PcApps` (`apps.tsx`: abrir app e a tela "Abertos" com Fechar/Fechar de vez e ícones), `PcScreen` + `PcTouchpad` (`screen.tsx`, ver a tela só com `verTela`) e `PcPower` (`power.tsx`, 3 confirmações + 15 s). Aparecem com ou sem espelho.
- **Conclusão:** o "Apps = `PcApps`, Energia = `PcPower`, Tela = `PcScreen`" do plano velho **já está entregue**; pôr esses componentes dentro do `PhoneNotch` só duplicaria. **Sai da NI3.**

**Notch do PC depois da Organização das abas** (`lib/panel-tabs.ts`, `components/panel-view.tsx`):
- Barra: Agora, Fila, (Trabalho), Controle (id interno `device`), Apps, Chat. **Não existe mais "aba Claude".**
- **Agentes** viraram uma tela dentro da Agora: `AgentsView` (‹ Agentes, Esc volta) envolvendo `AgentsTab`; abre pela linha "N agentes" do `ClaudeCard` (`agents` + `onAgents`) e pelo chip do `TodayCard`.
- **Fila** é aba própria: `QueueTab` (`queue-tab.tsx`, grade de 2 colunas, `textarea` com Enter = adicionar, Colar, clique no item = `queueUse`, ícones no hover, `TargetMenu` por cima do cartão), dados de `useQueue` (`hooks/use-queue.ts`).

**Espelho hoje** (três listas iguais, comparadas por `ui/tools/testes/notch-remoto.test.mjs`):
- `agents` **já é `mirror`** desde a NI1 (saneado em `phone/mirror.js`, `str 400`, `list 20`), mas o celular não usa.
- `queue` e `queueSent` são `skip`; `queue`, `queueAdd`, `queueRemove`, `queueUp`, `queueTarget`, `queuePaste`, `queueUse` são `drop`.
- Volta: não existe `$PHONE_UI_RULES`. As regras do host são `ConvertTo-PhoneUiMessage` (switch por tipo) + `Test-PhoneUiLight` (lista leve) em `host/phone-mirror.ps1`; na ponte, `RULES` em `phone/relay.js`; na interface, `relayBody` em `ui/src/phone/mirror-core.ts`.
- `Invoke-UiMessage` já ignora `queue*` com o módulo Fila desligado (`Test-ModuleBlocked`); `Update-QueueDispatch` também exige o módulo Claude.
- Host da fila: `host/queue.ps1` (`fila.json`, 50 itens, 8000 caracteres, id = 12 hex, sessão `^[\w-]+$`), `host/queue-dispatch.ps1` (`Set-PromptQueueTarget`, `.proximo`/`.perguntando`/`.enviado`). `Send-PromptQueue` usa `Send-ToUi` (passa pelo tee do espelho) e não tem `$(if` dentro da tabela (sem risco de `{}`).
- **Lacuna:** `Sync-PhoneMirror` (linha ~321) reenvia vários tipos quando o ajuste liga, mas **não** `Send-PromptQueue`.
- **Log:** `Write-NotchLog "Fila: $_"` (`queue.ps1:13`) e `"Fila (envio): $_"` (`queue-dispatch.ps1:141`) podem copiar um pedaço do `fila.json` para o log quando o JSON quebra.

## 1. Escopo da NI3, refeito

| Área | Vai ao celular | Fica no PC | Nunca sai |
| :--- | :--- | :--- | :--- |
| Fila | ver por sessão de destino, adicionar (≤ 2000 caracteres), tirar, subir, mudar o destino | "Usar" (copiar + trazer VS Code/Claude Desktop), "Colar" (área de transferência do PC), aviso `queueSent` | — |
| Agentes | tela dos subagentes por sessão (estado, modelo, tempo, pedido/resultado ao tocar) | trazer a janela da sessão para a frente | — |
| Apps, Tela, Energia | **nada novo**: já estão nas abas da PWA | — | títulos de janelas, nomes de arquivos |
| Avisos | — | sino | texto das notificações do Windows |

**Fora desta fase:** cartão "Hoje" no celular (a agenda nunca sai), Chat, Trabalho, Ajustes (NI4), host Linux (o espelho é só do host Windows).

**Nome para o Gustavo:** "Celular › O notch inteiro no celular (parte 3 de 4): **Fila e Agentes**". A próxima: "(parte 4 de 4): Ajustes pelo celular".

## 2. Desenho no celular (menor caminho)

- **Fila e Agentes dentro da aba Agora**, como os Agentes no PC. Embaixo do `ClaudeCard` entra uma fileira com dois botões de cartão inteiro: **"Fila · N"** (só com os módulos Fila **e** Claude ligados) e **"Agentes"** com "N rodando" (só com o módulo Agentes ligado). A linha "N agentes" do `ClaudeCard` também abre os Agentes (`agents` + `onAgents`). Tocar abre a tela no lugar dos cartões, com "‹ Agora" no topo. Altura fixa como a `RemoteNote` (`h-[calc(100dvh-13rem)] min-h-96`), lista rola por dentro. Ao sair da aba Agora, volta para os cartões (como o PC ao trocar de aba).
- `RemoteAgora` ganha o estado `view: 'cards' | 'queue' | 'agents'` e a prop `active`. `useQueue()` e `useAgents()` ficam sempre montados nela, para o "N" andar ao vivo.
- **`QueueTab` reaproveitado com `useRemote()`** (mesmo padrão da NI2, **zero mudança no PC**). No celular: uma coluna; `textarea` com `maxLength={2000}`, `text-base` e Enter = quebra de linha (adiciona só pelo botão); sem "Colar"; item sem clique e sem o ícone ↵; ícones Destino/Subir/Tirar sempre visíveis (o `.notch-remote button` de `phone.css` já dá 32 px no toque); sem `actions.keyboard`/`onTyping`; texto vazio próprio: "Anote aqui o que mandar depois. Quando a sessão de destino terminar, o notch do PC pergunta se roda o próximo dela." (sem "Oferecer a fila": "…e você manda pelo PC.").
- **Rascunho seguro (só no celular):** "Adicionar" não limpa o campo na hora. O campo limpa quando a lista espelhada passa a ter **mais** itens com aquele texto do que antes do envio. Se isso não acontecer em 5 s, mostra "Não chegou ao PC. Tente de novo." e o texto fica. Função pura em `lib/queue.ts`: `countWithText(items, text)`.
- **`AgentsTab` com `useRemote()`:** o cabeçalho da sessão não é clicável (sem `onFocus`, sem cursor nem título "Abrir…") e quebra em duas linhas (título, depois modelo · contexto · "N/M rodando"), sem rolagem lateral em 360 px. A linha do agente continua expandindo. No celular, `AgentsView` recebe `onFocus = NO_OP`.

## 3. Contratos

### 3.1 Ida (H→U): `queue` passa a `mirror`
- Três listas: `MIRROR_KIND.queue = 'mirror'` (`lib/remote.ts`), `MIRROR_TYPES` (`phone/mirror.js`) e `$PHONE_MIRROR_TYPES` (`host/phone-mirror.ps1`). `queueSent` continua `skip`.
- **Saneamento na ponte** (`mirror.js › sanitize`, `case 'queue'`): `items` = array (senão `[]`). Cada item precisa ser objeto com `id` string `^[\w-]{1,64}$` e `text` string; o resto cai. No máximo 50 itens, saída **só** `{ id, text: clean(text, { str: 1000 }), session }`, com `session` = string `^[\w-]{0,64}$` ou `''`. O `clean` mantém `\n`. Pior caso ~50 KB.
- **Host:** em `Sync-PhoneMirror`, na linha do `if ($script:uiReady) { … }`, acrescentar `Send-PromptQueue`. `agents` não muda (já espelhado).
- **Interface:** `useQueue` se defende do formato (`Array.isArray(message.items)`, item com `id`/`text` string, `session` string ou `''`). No PC o comportamento é o mesmo; é a lição do `{}` de 16/12.

### 3.2 Volta (U→H): 5 tipos novos `relay`, todos leves
| Tipo | Campos (exatos) | Validação (TS `relayBody` = ponte `RULES` = host `ConvertTo-PhoneUiMessage`) |
| :--- | :--- | :--- |
| `queue` | `{}` | nada; host responde com `Send-PromptQueue` |
| `queueAdd` | `{ text, session }` | `text` string; no TS, `\r\n?` vira `\n` antes; `text.trim()` não vazio; `length ≤ 2000` (UTF-16 nos dois lados); sem `[\u0000-\u0008\u000B-\u001F\u007F]` (`\n` e `\t` passam); `session` string `^[\w-]{0,64}$` (obrigatório; `''` = qualquer sessão) |
| `queueRemove` | `{ id }` | `id` string `^[\w-]{1,64}$` |
| `queueUp` | `{ id }` | idem |
| `queueTarget` | `{ id, session }` | `id` como acima; `session` como no `queueAdd` |

- `queuePaste` e `queueUse` continuam **`drop`** (mexem na área de transferência e no foco de janela do PC).
- **Host, regex:** nas regras novas usar **`\z` no lugar de `$`**. No .NET, `$` aceita um `\n` no fim (`"abc\n" -match '^[\w-]+$'` dá verdadeiro), o que gravaria `abc\n.proximo`. Exemplos: `'^[\w-]{0,64}\z'`; controle: `$text -match '[\x00-\x08\x0B-\x1F\x7F]'` → recusa. Constante nova `$PHONE_QUEUE_TEXT_MAX = 2000`. Exigir `-is [string]` em `text`, `id` e `session`. Cada `case` numa linha `'queueAdd' {` (o teste conta os casos por essa regex, entre `function ConvertTo-PhoneUiMessage` e `function Test-PhoneUiLight`).
- **Leve no Modo Jogo e na tela cheia:** `relay.js` com `light: true` nos 5; `Test-PhoneUiLight` ganha `'queue','queueAdd','queueRemove','queueUp','queueTarget'` no `-in`. Motivo: só mexem no `fila.json` e nos `.proximo`, sem processo, janela, foco ou handle.
- **Respostas da ponte** (iguais às de hoje): 202; 400 `tipo`/`campo`; 409 `desligado` (ajuste off) e `fechado` (notch fechado); **sem 409 `jogo`** para a fila; 413; 429 (30 pedidos em 10 s por aparelho, somando tudo).
- **Módulo desligado:** o host ignora calado (`Test-ModuleBlocked`). A interface do celular esconde o botão "Fila" com `useModule('queue') && useModule('claude')` (módulos vêm do `notchConfig` espelhado).
- **`REMOTE_CAPS`:** sem mudança (Fila e Agentes não têm capacidade, só módulo).
- **Log:** a ponte já loga só `celular (notch): <tipo> ok|recusado (<motivo>)`, e o host só `Celular (notch): <tipo> recusado (<motivo>)`. **Nunca o texto da fila.** Carona dentro do escopo: em `queue.ps1:13` e `queue-dispatch.ps1:141`, trocar `$_` por `$($_.Exception.GetType().Name)`.

### 3.3 Aviso do ajuste
`settings-phone-mirror.tsx`: "Leva os prompts, **a fila de prompts**, resumos e diffs das sessões do Claude ao celular pareado." (e "Neste PC, isso inclui as da empresa." continua).

## 4. Arquivos (todos da executora; nada em paralelo)
- **Host:** `notch2/host/phone-mirror.ps1` (lista, 5 casos, lista leve, `Send-PromptQueue` no ligar), `notch2/host/queue.ps1` e `notch2/host/queue-dispatch.ps1` (só os 2 logs), `notch2/host/testes/celular-espelho.test.ps1`. Todos `.ps1` com BOM; seguir o fim de linha do arquivo.
- **Ponte:** `notch2/phone/mirror.js`, `notch2/phone/relay.js`, `notch2/phone/testes/espelho.test.js`.
- **Interface:** `ui/src/lib/remote.ts`, `ui/src/phone/mirror-core.ts` (5 casos no `relayBody`), `ui/src/hooks/use-queue.ts`, `ui/src/lib/queue.ts` (`countWithText`), `ui/src/components/queue-tab.tsx`, `ui/src/components/agents-tab.tsx`, `ui/src/phone/notch-remote.tsx` (se passar de ~320 linhas, separar em `ui/src/phone/remote-views.tsx`), `ui/src/components/settings-phone-mirror.tsx`, `ui/tools/testes/notch-remoto.test.mjs`.
- **Novos:** `ui/tools/scenes/celular-notch-fila.mjs` (`PREVIEW_SLOT=79`) e `celular-notch-agentes.mjs`, copiando a montagem da `celular-notch-note.mjs` (PWA real, ponte real em 127.0.0.1, host falso).
- **Docs:** `notch2/CONTRATOS.md` (§2, tabela da fila com a classe do espelho; §2.11, listas e lista leve; §9, regras do `/api/ui`). A orquestradora atualiza na junção `docs/quadro.md`, `LOG.md`, `NOTCH2.md` e a §NI3 do plano velho.

## 5. Passos, na ordem
1. `remote.ts`: reclassificar `queue` (mirror) e os 5 tipos de volta (relay). O `tsc` aponta o `relayBody` incompleto.
2. `mirror-core.ts › relayBody`: os 5 casos, com as constantes de validação exportadas para o teste.
3. `mirror.js` (lista + `case 'queue'`) e `relay.js` (5 `RULES` com `light: true`).
4. `phone-mirror.ps1`: lista, 5 casos com `\z`, `Test-PhoneUiLight`, `Send-PromptQueue` no `Sync-PhoneMirror`; os 2 logs da fila.
5. `use-queue.ts` (defesa do formato) e `queue.ts` (`countWithText`).
6. `queue-tab.tsx` e `agents-tab.tsx` com `useRemote()`. **Nada muda quando `remote` é falso.**
7. `notch-remote.tsx`: fileira Fila/Agentes, telas com "‹ Agora", `active`, rascunho seguro, `ClaudeCard` com `agents`/`onAgents`.
8. Texto do ajuste, testes, cenas, `CONTRATOS.md`.

## 6. Testes da executora (modo leve do `executor.md`)
- **`notch2/ui`:** `npx tsc --noEmit`, `npm run lint`, `node --test tools/testes/notch-remoto.test.mjs tools/testes/phone.test.mjs tools/testes/agora-hoje.test.mjs tools/testes/abas.test.mjs`.
  - Em `notch-remoto`, as três listas já pegam `queue`.
  - Casos novos do `relayBody`: válidos (texto com `\n` passa, `\r\n` vira `\n`, `session ''`); recusados/null (2001 caracteres, `\u0007`, só espaços, `session` com `/` ou 65 caracteres, `id` vazio); `queuePaste` e `queueUse` dão null.
  - No teste "nada perigoso" entram `queueSent: skip`, `queuePaste: drop` e `queueUse: drop`. `parseMirror` mantém `queue`. `countWithText`: texto repetido conta certo.
- **Ponte:** `npm run test:phone` (a partir de `notch2/ui`), ou `node --test ../phone/testes/espelho.test.js` mais a suíte inteira uma vez.
  - `sanitize('queue')`: `items: {}` vira `[]`, corta em 1000, no máximo 50, id ruim cai, sessão ruim vira `''`, chave extra some.
  - Regras: 202 com o `modo-jogo.ativo` presente para os 5; 409 `desligado`/`fechado`; 400 `campo` nos inválidos; arquivo em `interface\` com **exatamente** `{type,text,session}`.
  - **Sentinela:** `queueAdd` com "SEGREDO-FILA", aceito e recusado, nunca aparece no `ponte.log`.
- **Host** (PowerShell 5.1): parser de `phone-mirror.ps1`, `queue.ps1` e `queue-dispatch.ps1`; `celular-espelho.test.ps1`; `celular-vigias.test.ps1`; `capacidades-modulos.test.ps1`; `host-lint.ps1`; `cs-bundle.test.ps1`. Casos novos em `celular-espelho`: `ConvertTo-PhoneUiMessage` dos 5 tipos, incluindo `session = "abc`n"` recusada (o `\z`), texto não string (número), 2001 caracteres e controle; `Test-PhoneUiLight` verdadeiro para os 5; com `$script:gameOn = $true`, um `queueAdd` válido chega ao `Invoke-UiMessage` falso; `Add-PhoneMirror 'queue'` entra no cache e vai no lote `reset`; sentinela "SEGREDO-FILA" fora de `$script:logLines`.
- **Cenas (escrever, não rodar; modo leve):**
  - `celular-notch-fila` (slot 79): Agora com os botões "Fila · 3" e "Agentes"; Fila com 2 seções; adicionar (o host falso lê `interface\`, devolve `queue` e o campo limpa); Destino (`TargetMenu`) → `queueTarget`; Subir → `queueUp`; Tirar → `queueRemove`; host que não responde: "Não chegou ao PC" e o texto fica; `modo-jogo.ativo` presente: adicionar ainda passa; módulo Fila desligado: o botão some; sem rolagem lateral em 360 e 412 px; "SEGREDO-FILA" fora do `ponte.log`.
  - `celular-notch-agentes`: 2 sessões, 1 rodando, expandir uma linha, cabeçalho sem clique, sem rolagem lateral.
- **Na junção (orquestradora):** `npm run build`; cenas 79, `celular-notch` (76) e `celular-notch-note` (77); e as do PC **antes e depois com hash dos PNG iguais**: `base` (`filaVazia`), `abas-topo`, `agora-hoje`, `botoes`.

## 7. Roteiro no notch real (Avell + Android, "Notch inteiro no celular" ligado; reabrir o notch pelo Menu Iniciar e recarregar o app)
1. Agora no celular: aparecem "Fila · N" e "Agentes".
2. Adicionar "teste fila celular" em "Qualquer sessão": aparece na aba Fila do PC em ≤ 2 s e o campo do celular limpa.
3. Mudar o destino para uma sessão aberta, subir, tirar: o PC acompanha. Tirar um item no PC: o celular acompanha.
4. Com "Oferecer a fila" ligado, numa sessão com item: quando ela termina, a pergunta "Fila" aparece no cartão do Claude do celular. Sim: o Claude segue com o item e ele some nos dois.
5. Agentes: numa sessão com subagente rodando, abrir no celular e expandir uma linha.
6. Modo Jogo (basta criar `modo-jogo.ativo`): adicionar na fila funciona; brilho continua recusado.
7. Notch fechado no PC: faixa "Notch fechado no PC"; adicionar mostra "Não chegou ao PC" e o texto fica.
8. Módulo Fila desligado no PC: o botão some no celular.
9. Log do notch e `ponte.log`: só `queueAdd ok` e parecidos, nunca o texto.
10. PC sem mudança: aba Fila e Agentes iguais. Apps, Tela e Energia do celular iguais a antes.

## 8. Riscos e segurança
- **`QueueTab`/`AgentsTab` são do PC:** uma guarda esquecida muda o notch. Tudo fica atrás de `useRemote()` e a junção compara os hashes das cenas do PC.
- **`$` do .NET aceita `\n` no fim:** `\z` nas regras novas, com teste próprio.
- **Rascunho:** sem retorno do `send` (o transporte é "manda e esquece"), a confirmação é pela lista espelhada. Texto repetido é tratado pela contagem, não pela presença.
- **Fila cheia:** com 50 itens, adicionar apaga o mais antigo sem avisar. Já é assim no PC; fica registrado, sem mudança.
- **429:** subir várias vezes rápido pode bater no limite de 30 em 10 s e o pedido some calado. Aceitável.
- **Privacidade:** no ThinkPad a fila pode ter prompts da empresa e vai junto no mesmo consentimento, por isso o aviso muda. `work` continua fora.
- **Anti-cheat, Modo Jogo e tela cheia:** nada novo roda no PC além de gravar `fila.json` e `.proximo`. Nenhum processo, janela, foco, handle em outro processo nem área de transferência (`queueUse`/`queuePaste` ficam `drop`). Ver a tela continua só pela `PcScreen` de antes, com `verTela`.

## 9. Decisões (tomadas pela recomendação em 17/12; o Gustavo pode vetar)
1. Onde fica a Fila no celular: **dentro da aba Agora** (botão "Fila · N" que abre a tela, igual aos Agentes no PC). A alternativa, uma 7ª aba na barra, ficaria apertada (~55 px cada) e só existiria com o espelho ligado.
2. A Fila funciona no Modo Jogo e em tela cheia: **sim** (só mexe no arquivo da fila, nada no jogo).
3. A Fila vai no mesmo ajuste "Notch inteiro no celular", só com o aviso atualizado, sem ajuste novo: **sim**.
4. Limite de 2000 caracteres por prompt pelo celular (no PC continua 8000): **2000**.
5. Nome da fase: "parte 3 de 4: **Fila e Agentes**", já que Apps, Tela e Energia existem no celular: **sim**.

## 10. Perguntas em aberto [S]
- O Enter do Gboard no `textarea` chega como quebra de linha (no celular não tratamos Enter).
- Os ids de sessão do Claude Code (UUID, 36 caracteres) cabem em 64. Conferir num `claude\<sessao>.json` real.
- O item adicionado aparece no celular em ~1,5 s (lote de 250 ms do host + tique de 1 s da ponte + long-poll). Os 5 s do "Não chegou" dão folga.
