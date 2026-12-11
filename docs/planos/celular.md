# Conexões › Celular

> Plano do planejador (11/12/2026, só leitura). **[V]** conferido; **[S]** suposição. Perguntas respondidas pela recomendação. Slots de preview 65 a 67.

## 0. O que já existe [V]
- Celular **Android Xiaomi**. No Avell: **Tailscale** (note e celular), **KDE Connect da Store** (assinado, roda com o SAC, pareado pelo IP `100.x`), 11 botões "Executar comando" (`scripts/celular*.ps1`), teste pelo 4G ok em 02/12. Regras de firewall do KDE só na interface do Tailscale.
- No ThinkPad (empresa) não há Tailscale nem KDE: o recurso fica desligado. **Não instalar Tailscale em máquina da empresa.**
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

### Celular › KDE Connect junto do notch (parte 4 de 4) — P (M se a CLI rodar)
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
