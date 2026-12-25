# Conexões › Celular

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (11/12/2026, só leitura). **[V]** conferido; **[S]** suposição. Perguntas respondidas pela recomendação. Slots de preview 65 a 67.
>
> **Decisões de 16/12/2026 (faxina dos docs):** o **KDE Connect junto do notch (parte 7) está arquivado**: o teste de 5 min e a integração não serão feitos (a PWA já cobre touchpad, área de transferência e arquivos); o conteúdo abaixo fica como histórico. Numeração única: **KDE Connect = parte 7** (os "parte 4 de 4" e "parte 5" abaixo são títulos antigos).

## 0. O que já existe [V]
- Celular **Android Xiaomi**. No Avell: **Tailscale** (note e celular), **KDE Connect da Store** (assinado, roda com o SAC, pareado pelo IP `100.x`), 11 botões "Executar comando" (`scripts/celular*.ps1`), teste pelo 4G ok em 02/12. Regras de firewall do KDE só na interface do Tailscale.
- No ThinkPad (empresa) não há Tailscale nem KDE: o recurso fica desligado. **Não instalar Tailscale em máquina da empresa.**
  - **Decidido em 16/12 (pente-fino §9, item 9):** a frase acima é de 11/12 e foi superada. No ThinkPad o Tailscale é usado **só de vez em quando, ligado pelo Gustavo pela chave do notch** (ele não fica sempre ligado), com `--accept-dns=false`, sem exit node e sem subnet (ver `docs/retomada.md` §4). O KDE Connect continua fora do ThinkPad (e está arquivado).
- **Conexões › Comandos de fora** (`api-local.md`) ainda não foi feita.
- O hook do Claude espera resposta por 5 min, só com `notch2.vivo` < 15 s e sem Modo Jogo (`hook.js`).

## 1. O que o celular faz (ordem de valor)
1. **Aprovar pedidos do Claude** (Permitir, Negar, perguntas) com aviso no celular.
2. **Controlar o PC e ver o estado:** mídia, volume, mudo, Modo Jogo, energia, Avell, bloquear; Modo Jogo, cota do Claude, bateria/CPU do PC.
3. **Notificações do celular no notch:** o KDE Connect já as mostra como toast do Windows [S]; a Central dentro do notch lê esses toasts. Sem código novo.
4. **Link, texto ou arquivo entre os dois:** compartilhar do Android → KDE já funciona; o notch avisa quando chega e ganha "Mandar para o celular".
5. **Achar o celular** (tocar) pelo KDE, se a CLI rodar com o SAC.
6. **Touchpad/teclado:** "Entrada remota" do KDE. Nada a construir.
7. **Fora:** bateria do celular no notch (a versão da Store tirou o plugin; só app nativo resolveria).

## 2. Arquitetura
| | KDE Connect sozinho | **PWA própria + ponte local + `tailscale serve`** | Phone Link |
| :--- | :--- | :--- | :--- |
| Roda com o SAC | sim [V]; CLI não testada [S] | sim (Node assinado, JS puro) [V] | sim [S] |
| Aprovar Claude / ver estado do notch | não | sim | não |
| Visual do notch | não | sim (mesmo React/Tailwind) | não |
| iPhone | limitado | PWA (push a partir do iOS 16.4) | parcial |
| Rede | 1714–1764 só no Tailscale [V] | **nenhuma porta nova** | nuvem da MS |

**Recomendação:** PWA própria como "app do notch" no celular + KDE Connect para o que ele já faz (touchpad, arquivos, notificações, tocar). Phone Link fora (sem API e é UI do Windows).

### Ponte
- O host abre `notch2/phone/server.js` com o `node.exe` do `Find-NodeExe`, escutando **só em `127.0.0.1:47630`**.
- O celular chega pelo **`tailscale serve`**: HTTPS válido `https://<maquina>.<tailnet>.ts.net`, só a tailnet, **nunca Funnel** [V]. Nenhuma regra de firewall, nada no perfil Public; certificado válido permite PWA instalável, service worker e push.
- Node separado (não C# no host): fora da fila do host, sem limite do C# 5, Web Push com `node:crypto`, reaproveitável no Linux. Ponte ↔ host **só por arquivos** na pasta de dados.

### Segurança
- **Pareamento:** Ajustes › Celular mostra QR `https://…ts.net/#parear=<código>` (128 bits, 5 min, uso único, no fragmento: fora de log e Referer). O celular troca por **token de 256 bits**; a ponte guarda só o SHA-256. Até 5 aparelhos; "Desconectar" revoga.
- **Toda rota `/api`:** `Authorization: Bearer` (sem cookie, sem CSRF); `Host` na lista (`.ts.net` ou `127.0.0.1:47630`); **`Tailscale-User-Login` igual ao dono** (só o serve põe e apaga forjados [V]); pedido local direto sem o cabeçalho é recusado.
- Corpo até 4 KB; pareamento até 5 tentativas/min. CSP `default-src 'self'`, `nosniff`, `no-referrer`.
- Log nunca tem código, token, conteúdo de pedido do Claude nem o nome da tailnet.

## 3. Fases

### Celular › Ponte e pareamento por QR (parte 1 de 4) — M/G, pronta
- **Objetivo:** chave "Celular (pelo Tailscale)" em Ajustes › Celular com estado da ponte, do Tailscale e do serve; "Conectar celular" com QR; lista de aparelhos com "Desconectar"; PWA instalável que mostra PC, notch aberto, Modo Jogo e sessões do Claude, **só leitura**.
- **Fora:** ações, respostas ao Claude, push, KDE, Linux (`phone: false`). Mexe no host: uma por vez com as outras de host.
- **Novos:** `notch2/phone/` (`server.js` HTTP, rotas, estáticos com lista branca, vigia de saída; `auth.js` código/token/hash/`aparelhos.json`; `state.js` lê `claude/*.json`, `notch2.vivo`, `modo-jogo.ativo`; `tailscale.js` `execFile` pelo PATH ou `C:\Program Files\Tailscale\tailscale.exe`, executor injetável; `paths.js` usa `notch/claude/dados.js`; `testes/*.test.js` e `fixtures/`); `notch2/host/phone.ps1` (BOM), `host/testes/celular.test.ps1`; PWA `ui/phone.html`, `ui/vite.phone.config.ts` (saída `dist/phone`), `ui/phone-public/` (manifest, `sw.js` mínimo, ícones 192/512 por script), `ui/src/phone/main.tsx`, `phone-app.tsx`, `phone-api.ts`; Ajustes `ui/src/lib/phone.ts`, `ui/src/hooks/use-phone.ts`, `ui/src/components/settings-phone.tsx`; `ui/tools/testes/phone.test.mjs`, cenas `ajustes-celular` e `celular-pwa`. Dependência `qrcode-generator` (MIT; conferir no `npm view`).
- **Alterados:** `host/notch2.ps1` (carrega, para a ponte no `Closed`), `host/capabilities.ps1` (`phone` = node achado e `dist/phone/index.html`), `host/settings-extra.ps1`; `ui/package.json` (`build` também gera `dist/phone`), `contracts/messages.ts`, `contracts/files.ts`, `lib/settings.ts`, `lib/capabilities.ts`, `lib/settings-pages.ts`, `lib/settings-index.ts`; `linux/capabilities.js`; `CONTRATOS.md` (§2.11, §3, §5, §6, nova §9 "Ponte do celular (HTTP)").
- **Contratos:**
  - Config `celular { ligado }` ↔ `phone { enabled }`, padrão `false`; porta constante `47630`.
  - U→H `phoneWatch { on }`; H→U `phone { available, reason?: 'off'|'node'|'starting'|'error', state: { tailscale: 'ok'|'missing'|'stopped'|'error', serve: 'ok'|'missing', url, pairing: { url, expiresAt }|null, devices: [{ id, name, createdAt, seenAt }] } | null }` (`pairing.url` só com `phoneWatch`); U→H `phonePair { action: 'start'|'cancel' }`, `phoneForget { id }` (`^[a-f0-9]{16}$`).
  - Arquivos em `celular/`: `pedidos/<id>.json` (host → ponte, `.tmp` + rename); `estado.json` (ponte → host, sem hash, quando muda e a cada 10 s); `aparelhos.json` (só a ponte); `ponte.log` (~100 KB).
  - HTTP: `GET /` estáticos de `dist/phone` (`..` ou desconhecido = 404); `GET /api/health`; `POST /api/pair { code, name }` → `{ token, deviceId, pcName }`; `GET /api/state` → `{ pc: { name }, notch: { alive }, gameMode, claude: { sessions: [{ project, state, title }] } }`.
  - Vigia: sai se o pai (`--parent <pid>`) morre, `notch2.vivo` > 30 s ou `celular/parar.pedido`. Porta ocupada: `erro: 'porta'`, código 3.
  - Tailscale: `status --json` (`BackendState`, `Self.DNSName`, login do dono) [S]; serve ok se `serve status --json` tem `127.0.0.1:47630` [S]; relê a cada 60 s; **sem dono identificado, API fechada**.
- **Passos:** (1) `auth.js`, `tailscale.js` puros com testes; (2) `server.js`, `state.js`; (3) PWA (pareia pelo `#parear`, pede nome, token no `localStorage`, `replaceState`, consulta a cada 3 s só com tela visível, 401 → "Conecte de novo pelo QR do notch"); (4) `phone.ps1` (`ProcessStartInfo` `CreateNoWindow`, liga/desliga com a config, `FolderWatch` do `estado.json`, valida mensagens); (5) capacidade e Ajustes (chave, estado, QR 240 px com contagem; serve faltando: comando para copiar + "rodar uma vez como administrador"); (6) `CONTRATOS.md`.
- **Testes da executora:** `node --test notch2/phone/testes` (código vencido/reusado/errado, limite, hash, 5 aparelhos, gravação atômica, 401 sem Bearer/revogado, 403 sem login/login errado/Host fora, travessia `..`/`%2e%2e`, corpo grande, cabeçalhos, vigia, fixtures do Tailscale, servidor real em porta aleatória com `NOTCH_DATA_DIR` temporário, **sentinela de token** zero em `estado.json` e log); parser e `host-lint`, BOM; `celular.test.ps1` com ponte falsa; interface `npm ci`, build (gera `dist/phone`), lint, `phone.test.mjs`, Linux, preview slot 65.
- **Roteiro real (Avell):** (1) Gustavo liga MagicDNS e HTTPS Certificates no console do Tailscale; (2) admin, avisado: `& "C:\Program Files\Tailscale\tailscale.exe" serve --bg --https=443 http://127.0.0.1:47630` (desfazer: `serve --https=443 off`, registrar no LOG); (3) ligar nos Ajustes, `Get-NetTCPConnection -LocalPort 47630` só `127.0.0.1`, nenhuma regra nova; (4) QR → câmera → Conectar → lista → "Adicionar à tela inicial"; (5) `modo-jogo.ativo` aparece; fechar o notch: "notch fechado" e o node sai em 30 s; `-Reabrir` volta; (6) 4G funciona, Tailscale desligado não; (7) `curl` sem token: 401/403; (8) Desconectar pede novo pareamento; (9) logar o primeiro `Host` vindo do serve; (10) token no log/pasta: zero.
- **Riscos:** serve pede admin [V]; formato do JSON do Tailscale e `Host` repassado [S]; 1º certificado lento e nome da máquina nos logs públicos de certificado [V]; MIUI mata a VPN [S]; ponte órfã (vigia).

### Celular › Claude no celular com aviso (parte 2 de 4) — M
- **Objetivo:** responder pedidos do Claude pelo celular (Permitir, Negar, Terminal, opções de pergunta) e **push** quando um pedido fica parado. **Fora:** pedidos `desk-*` ("Responda no PC"), diff completo, aviso de limite. **Não mexe no host.**
- **Arquivos:** novos `notch2/phone/push.js` (VAPID ES256 `dsaEncoding: 'ieee-p1363'`, `aes128gcm` RFC 8291, só `node:crypto`/`https`), `notch2/phone/claude.js`, testes; alterados `server.js`, `state.js`, PWA (`phone-app.tsx`, `sw.js`), `files.ts`, `CONTRATOS.md` §9.
- **Contratos:** `state.claude.requests: [{ id, project, conversation, tool, title, target ≤ 300, kind, questions?, origin, createdAt, answerable }]`; `POST /api/claude/answer { id, decision: 'allow'|'deny'|'terminal'|'answer', answers? }` (id existe em `claude/pedidos`, não `desk-`; respostas validadas; grava `claude/respostas/<id>.json` como o `Send-PermissionAnswer`; sumiu = 409); `GET /api/push/key`, `POST|DELETE /api/push/subscribe` (endpoint `https` em `fcm.googleapis.com`, `*.push.apple.com`, `updates.push.services.mozilla.com`, `*.notify.windows.com`); `celular/vapid.json` só a ponte. Push: pendente há **20 s** com notch vivo, um por pedido, payload só `{ t: 'claude', n, p: projeto ≤ 40 }`; 404/410 apaga a inscrição. No celular "Claude precisa de você" → `/#pedido=<id>`.
- **Testes:** vetor RFC 8291 §5, JWT por `crypto.verify`, lista de endpoints, respostas de pergunta, `npm run test:hooks` + `hook.js` lendo resposta da ponte, push falso local, payload nunca tem o alvo.
- **Roteiro:** Bash pedido no VS Code → push em 20 s; Permitir/Negar/pergunta; responder no notch antes some do celular; Modo Jogo sem push.
- **Riscos:** Xiaomi atrasar push [S]; rede bloqueando FCM; aprovar sem diff (aceito: alvo aparece).

### Celular › Controlar o PC (parte 3 de 4) — M, depois de "Conexões › Comandos de fora"
- **Objetivo:** cartões de mídia, volume, mudo do microfone, Modo Jogo (confirmar), energia, Avell, bloquear; estado (bateria, CPU, cota). **Fora:** abrir o notch, comando arbitrário, dormir/desligar.
- **Arquivos:** `notch2/phone/actions.js`, `server.js`, PWA; host `host/api.ps1` e teste (`state.get`, `sound.volume` 0–100); `CONTRATOS.md` §3.1.
- **Contratos:** `POST /api/action { action, value?, confirm? }` (lista branca da API menos `notch.*`; `game.on` exige `confirm`); grava `api/pedidos/<id>.json` com `origem: 'celular'`, espera `api/respostas` até 5 s; `velho` = 504; `state.get` cacheado 2 s, fora do limitador.
- **Testes:** host com `Invoke-UiMessage` falso; ponte com respondedor falso; ação/valor recusados; confirmação.

### Celular › KDE Connect junto do notch (parte 7; antes "parte 4 de 4") — **arquivado (16/12/2026)** — P (M se a CLI rodar)
1. Teste de ~5 min no Avell (`docs/referencias-ferramentas.md`): `InstallLocation`, `Get-AuthenticodeSignature` em `bin\kdeconnect-cli.exe`, `-l`.
2. `scripts/celular-comandos.ps1`: Modo Jogo/Normal pelo `notch2/api/notch-acao.cmd`.
3. Se a CLI rodar: capacidade `kde`; na aba Note "Tocar o celular" (`--ring`) e "Mandar para o celular" (`--share`); `-d <id>` da pasta de configuração do KDE.
4. Vigiar a pasta de recebidos do KDE: aviso "Chegou do celular: <arquivo>".
5. Notificações do celular: ligar no app; aparecem com a Central dentro do notch.
- **Testes:** lista de argumentos fechada, CLI falsa. **Riscos:** caminho muda por versão; atualização recria regras de firewall (`celular-firewall.ps1` de novo).

**Linux:** agora não (`phone: false`); a ponte é Node e pode ser aberta pelo Electron depois. **iPhone:** partes 1–3 funcionam (PWA; push iOS 16.4+); parte 4 não.

## 4. O que precisa do Gustavo
- Celular: Tailscale com "VPN sempre ativa"; Tailscale e Chrome sem restrição de bateria no MIUI; escanear o QR, "Adicionar à tela inicial", permitir notificações; no KDE, "Sincronizar notificações".
- Console do Tailscale: MagicDNS e HTTPS Certificates (uma vez).
- Um comando de admin (`serve`), avisado antes e reversível.
- Decisões (pela recomendação): push depois de 20 s; recurso desligado por padrão; aceitar o nome da máquina nos logs de certificado; Claude Desktop pelo celular: não agora.

---

## Renumeração (11/12, pedido do Gustavo: painel com todos os notes)
1. Ponte e pareamento por QR · 2. Claude no celular com aviso · **3. Painel de todos os notes** · 4. Controlar o PC (era 3; depois de "Comandos de fora") · 5. KDE Connect junto do notch (era 4; depois virou a parte 7 e foi **arquivado em 16/12**).

### Renumeração final (12/12, de 5 para 7 partes)
Entraram duas fases pedidas pelo Gustavo (`celular-mais-controles.md`) e o KDE Connect foi para o fim. **Valem estes números** (os títulos antigos "parte X de 4/5" abaixo e nos commits são histórico):
1. Ponte e pareamento por QR · 2. Claude no celular com aviso · 3. Painel de todos os notes · 4. Controlar o PC · **5. Apps e energia** · **6. Ver a tela do PC** · **7. Controlar a tela (mouse e teclado) e KDE Connect junto do notch** (a tela entrou em 12/12; o KDE Connect ficou pendente e foi **arquivado em 16/12**).
Também em 12/12, fora da contagem: "O notch inteiro no celular" (4 partes, `celular-notch-inteiro.md`) e os extras `celular-extras.md` (área de transferência, mandar link e arquivo, atalhos, touchpad, Wake-on-LAN). Ponto de retomada: `docs/retomada.md`.

### Celular › Painel de todos os notes (parte 3 de 5) — M, não mexe no host
> Plano do planejador (11/12). **[S]** = suposição. Entra **depois de juntar a parte 2** (mesmos `server.js`, `phone-app.tsx`, `phone-api.ts`, `sw.js`). `PREVIEW_SLOT=68`. Decidido pela recomendação.

**Decisões**
1. **Um PWA só, na origem do note onde foi instalado (o Avell)**, guardando um token por note e chamando os outros por `fetch` cross-origin com CORS restrito à mesma tailnet + Bearer. (Trocar de origem por note daria um ícone, um `localStorage` e um push por note; hospedar fora da tailnet esbarra no bloqueio de rede privada do Chrome.) Custo: com o note do painel desligado, o painel não abre.
2. **Adicionar note pelo QR de cada note, lido dentro do painel** ("Adicionar note", câmera `BarcodeDetector` [S] ou colar o link). QR igual ao de hoje. Sem descoberta automática: o QR é o consentimento.
3. **Conexão agora = o celular é o centro:** card com o estado de cada note e aviso do Claude de qualquer note (VAPID e service worker por note). **Depois:** ponte falando com ponte.
4. **ThinkPad:** card manual "Sem Tailscale (PC da empresa)", sem conexão. Funnel, túneis (cloudflared/ngrok), porta local e push de saída da máquina da empresa: descartados.
5. Parte 2 não muda (só: toda chamada HTTP em `phone-api.ts`; URL do clique numa função só do `sw.js`). Parte 4 chama `POST /api/action` com o host do note e herda o CORS. Parte 5 não muda.

**Objetivo:** tela principal com um card por note (nome, alcance, notch aberto/fechado, Modo Jogo, resumo do Claude, "Claude precisa de você"); tocar abre o detalhe (telas das partes 1 e 2 + "Conexão": endereço, nome deste aparelho, conectado desde, aviso ligado/desligado, renomear, "Remover do painel"); adicionar por QR; adicionar "note sem Tailscale".
**Fora:** ponte↔ponte, descoberta automática, cache offline do app, iPhone além do que já há, Linux, host/ThinkPad além de texto.

**Arquivos**
- Novos: `notch2/ui/src/phone/panel-store.ts` (lista no `localStorage` + migração da parte 1), `panel-app.tsx` (principal, cards, detalhe, Conexão), `scan.tsx`, `panel-push.ts`; `notch2/phone/cors.js`, `testes/cors.test.js`, `testes/ponte-extra.js` (2ª ponte para teste real); cena `celular-painel`.
- Alterados: `notch2/phone/server.js` (CORS, `OPTIONS`, CSP dinâmico, `DELETE /api/device`), `ui/src/phone/phone-api.ts` (note em toda chamada), `phone-logic.ts` (`parsePairLink`, estados do card), `phone-app.tsx` (vira o detalhe), `main.tsx`, `ui/phone-public/sw.js`, `ui/src/components/settings-phone.tsx` (texto sem Tailscale), `ui/tools/testes/phone.test.mjs`, `CONTRATOS.md` §9.

**Contratos**
- Sufixo da tailnet = `dnsName` sem o 1º rótulo; sem `dnsName`, sem CORS. Origem permitida `^https://[a-z0-9-]+\.<sufixo>(:8443)?$`, mais a própria e `http://127.0.0.1:47630`. `/api` com `Origin` fora: 403 `{ error: 'origem' }`. Permitida: `Access-Control-Allow-Origin: <origem>`, `Vary: Origin`, sem `Allow-Credentials`, nunca `*`.
- `OPTIONS /api/*`: depois da checagem de Host, antes da do dono; 204, `Allow-Methods: GET, POST, DELETE`, `Allow-Headers: Authorization, Content-Type`, `Max-Age: 600`; origem ruim 403.
- CSP com sufixo: `connect-src 'self' https://*.<sufixo> https://*.<sufixo>:8443`; `CORP same-origin` fica [S].
- `DELETE /api/device` (Bearer): `auth.forget` do próprio aparelho, 204; depois o token dá 401.
- `localStorage` `notch.panel.v1`: `{ v: 1, notes: [{ id, kind: 'tailnet', host, label, pcName, token, deviceId, addedAt } | { id, kind: 'offline', label, addedAt }] }`, até 8, host único, JSON quebrado = vazio. Migração: `notch.phone.token`/`notch.phone.pc` viram o note de `location.host` e somem.
- Cliente: `noteUrl(note, path)` só `^/api/`; `fetch` com `credentials: 'omit'`, `redirect: 'error'`, `referrerPolicy: 'no-referrer'`, 4 s. Token de um note nunca vai a outro host.
- `parsePairLink(texto, hostDoPainel)` → `{ host, code }` ou erro `formato` | `rede` | `repetido` ("Conectar de novo").
- Hash: `#nota=<id>`, `#nota=<id>&pedido=<pid>`; `#pedido=` sozinho = note do painel.
- Push por note: note do painel no registro da raiz; outros `register('./sw.js', { scope: './n/<id>/' })` + `subscribe` com a chave daquele note → `POST https://<note>/api/push/subscribe`; o `sw.js` tira o id do escopo. Payload `{ t, n, p }`.
- Estados do card: `ok`, `network` ("Fora de alcance (desligado ou sem Tailscale)"), `revoked`, `owner` ("Conta do Tailscale diferente"), `offline` ("Sem Tailscale (PC da empresa)"). Consulta a cada 5 s com a tela visível, em paralelo.

**Passos:** (1) `cors.js` puro + testes; (2) `server.js`: `OPTIONS`, CORS no `send`, CSP dinâmico, `DELETE /api/device`; (3) `panel-store.ts` com migração, `phone-api.ts` com note; (4) `panel-app.tsx` ("Remover do painel" faz `DELETE /api/device`; sem resposta, remove daqui e avisa "Desconecte também em Ajustes › Celular do PC"); (5) `scan.tsx` e "note sem Tailscale"; (6) `panel-push.ts` e `sw.js` com escopo; (7) texto em Ajustes › Celular sem Tailscale ("No painel do celular este PC aparece como 'fora da rede'. Em PC da empresa, não instale o Tailscale."); (8) `ponte-extra.js` (`--port 47631`, pasta temporária, batimento, pareamento, QR num `.html` temporário, só 127.0.0.1); (9) `CONTRATOS.md` §9.

**Testes da executora (fakes):** duas pontes reais na mesma rodada (portas aleatórias, pastas diferentes, `exec` falso com `a.tailX.ts.net`/`b.tailX.ts.net`): recusam `Origin` de outro sufixo, `http://`, `null`, `b.tailX.ts.net.mal.com`, porta 444; aceitam 8443; preflight sem dado e sem Bearer; token de A em B = 401; após `DELETE /api/device` = 401; CSP com sufixo só com `dnsName`; sentinela de token zero. Interface: `npm ci`, build, lint; `phone.test.mjs` (`parsePairLink`, migração, painel corrompido, limite 8, `noteUrl`, escopo→id, hash→note, estados). Preview slot 68 `celular-painel`: 3 cards (ok, fora de alcance, sem Tailscale) e detalhe.

**Roteiro real (Avell, depois do teste da parte 1 e da junção da parte 2):** PWA abre o painel com o card do Avell sem parear de novo; adicionar "ThinkPad" sem Tailscale; admin avisado `tailscale serve --bg --https=8443 http://127.0.0.1:47631` (desfazer `serve --https=8443 off`, LOG) + `ponte-extra.js`; adicionar pelo QR do `.html` (cross-origin real); fechar a ponte extra → "Fora de alcance"; pedido falso → push do 2º note abre o note certo; `curl` com `Origin` ruim 403, preflight ruim 403, token cruzado 401; "Remover do painel" esvazia o `aparelhos.json`; desfazer o serve 8443.

**Riscos:** serve repassar `Origin` e o 8443 [S]; `BarcodeDetector` no Xiaomi [S] (colar o link); vários SW por escopo recebendo push [S]; tokens de todos os notes num `localStorage` (XSS vaza todos; CSP `self`); MIUI limpar dados obriga a parear de novo; renomear a máquina troca a origem.

---

### Celular › Avisos do Claude mais claros e respondíveis (12/12) — P, sem plano à parte
> Pedido do Gustavo depois do teste real da parte 2 (o fluxo funcionou, mas o aviso era cru). Mexe só em `phone/claude.js`, `ui/phone-public/sw.js` e na PWA (`sw-notes.ts`, `phone-logic.ts`, `requests.tsx`, `panel-app.tsx`); contratos em `CONTRATOS.md` §9 ("Avisos respondíveis e cartão legível").

1. **Aviso com o nome do PC:** o título vira `<nome do note no painel> · Claude precisa de você` (a origem que o Android mostra é sempre a da PWA, o Avell, mesmo quando o pedido é do ThinkPad). O `sw.js` tira o nome de um IndexedDB que o app regrava a cada mudança do painel.
2. **Responder pela notificação:** com UM pedido de permissão, a notificação traz **Permitir** e **Negar** (o payload ganha só o `id` opaco; pergunta ou mais de um pedido = só abre o app). O `sw.js` manda `POST /api/claude/answer` com o Bearer do note (também no IndexedDB, apagado junto quando o note sai do painel); falha = "Não deu: abra o app".
3. **Cartão legível:** "Usando AskUserQuestion" vira "Pergunta do Claude"; Bash = "Rodar comando", Edit/Write = "Editar arquivo", WebFetch = "Abrir página", MCP = "<servidor>: <ação>".
4. **Painel:** o card do note com pedido esperando ganha o botão "Responder", que abre o detalhe no pedido.

**Roteiro real (Android, só no celular do Gustavo):** abrir o app uma vez depois da atualização (grava os notes no IndexedDB); pedido de permissão no Avell → notificação "Avell · Claude precisa de você" com Permitir/Negar → tocar em Permitir libera o Claude sem abrir o app; o mesmo no ThinkPad (título "ThinkPad · …", resposta na ponte do ThinkPad); pergunta e dois pedidos juntos → sem botões; responder no notch antes e tocar na notificação velha → "Não deu: abra o app"; "Remover do painel" e conferir que o aviso volta a vir sem nome nem botões.
**Riscos:** [S] o MIUI mostra as ações da notificação do Chrome (até 2); [S] o service worker novo só vale depois que o Chrome o baixa (na próxima abertura do app); Permitir sem ver o alvo (o push nunca leva texto): aceito, quem quer ver abre o app.

---

### Celular › Nunca perder os notes do painel (12/12) — P, sem plano à parte
> Problema real do Gustavo: o app estava instalado pelo endereço do Avell (Avell e ThinkPad no painel); ele abriu pelo endereço do ThinkPad (outra origem), pareou de novo, removeu o app antigo e perdeu a conexão com o Avell. Os tokens ficam no `localStorage` e no IndexedDB **por origem**. Mexe só na PWA (`panel-carry.ts`, `carry.tsx`, `panel-app.tsx`, `phone-app.tsx`, `scan.tsx`, `panel-store.ts`) e, para o volume, em `host/system.cs` e `host/api.ps1`; contratos em `CONTRATOS.md` §3.1 ("Volume e mudo nulos") e §9 ("Levar o painel para outro endereço").

1. **Levar o painel para outro endereço** (rodapé do painel): link `https://<outro note>/#painel=<pacote>&k=<chave>`. Pacote cifrado com AES-GCM (chave aleatória só deste link, em outra parte do fragmento), tudo no fragmento (nunca vai ao servidor), validade de 10 min pelo carimbo do pacote, "Copiar link" e "Abra no Chrome deste celular". Abrir no endereço novo apaga o fragmento na hora, mostra os notes, **confere cada um com `GET /api/state`** e importa os que faltam quando a pessoa confirma (repetido não muda; note de outra tailnet fica de fora; o aviso (push) precisa ser religado por endereço).
2. **Dica ao parear num endereço novo** e na lista vazia: "Tem outro painel? No app antigo: Painel › Levar o painel para outro endereço."
3. **Aviso antes de perder:** "Remover do painel" do último note com token ou do note de origem avisa que desinstalar o app ou limpar os dados apaga os pareamentos e oferece o link do item 1.
4. **Volume "—" no ThinkPad:** `state.get` voltava `volume` e `mudo` nulos no notch aberto do ThinkPad (SYSDEVNOTE023), enquanto o microfone (`audio.cs`) lia normal. `Notch2.Audio` (`system.cs`) era o único caminho do Core Audio que criava o enumerador com `new` de uma classe COM própria; o host tem outras definições COM do mesmo enumerador (`audio.cs`, `osd-keys.cs` e `bluetooth.cs` já criam pelo CLSID por esse motivo). Agora também cria pelo CLSID e o `api.ps1` registra uma linha no log por mudança de erro de leitura. **[S] A causa exata não foi reproduzida fora do host aberto** (o mesmo código lê 46% em processos novos, com o pacote C# inteiro, na thread de um `Dispatcher` e sob `conhost --headless`); conferir no notch real depois de reiniciar: o card do ThinkPad deve mostrar o volume e, se continuar "—", o `notch2.log` diz o erro.

**Roteiro real (Android + dois notes):** (1) no app antigo (Avell), Painel › Levar o painel para outro endereço › ThinkPad › Gerar link › Copiar link; (2) colar no Chrome do celular: aparece "Levar o painel para cá" com o Avell conferido (Avell ligado) ou "Sem resposta agora" (Avell desligado); Importar; o painel novo mostra os dois notes sem QR; o endereço da barra fica sem `#painel=`; (3) o mesmo link depois de 10 min: "Esse link venceu"; (4) o mesmo link de novo antes: "Já está neste painel"; (5) ligar os avisos de cada note no detalhe; (6) Remover do painel do Avell (note de origem) mostra o aviso e o botão do link; (7) o card do ThinkPad mostra o volume de verdade e o slider acompanha.
**Riscos:** o link inteiro dá acesso a todos os notes por 10 min (e o token em si não vence); [S] o Chrome pode guardar o endereço colado na barra (com o fragmento) no histórico dele mesmo com a página limpando o fragmento; por isso a chave e o pacote ficam em partes separadas e o pacote é cifrado, mas quem ler o endereço inteiro tem os dois (apague o item do histórico em celular compartilhado); abrir o link num app com endereço diferente do destino não importa nada (cada endereço é uma origem).
