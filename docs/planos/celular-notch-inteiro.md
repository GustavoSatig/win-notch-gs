# Celular › O notch inteiro no celular · Notch › Modo fino

> Plano do planejador (12/12/2026, só leitura), condensado pela orquestradora. **[V]** = conferido no código; **[S]** = suposição a confirmar. Decidido pela recomendação, sem perguntas. Slots de preview: **76** (NI1), **77** (NI2), **78** (MF), **79** (NI3), **80** (NI4).
> **Só começa depois de C → A → B** (`celular-mais-controles.md`): as três mexem em `phone/server.js`, `phone/actions.js`, `host/notch2.ps1`, `settings-phone.tsx`, `lib/surface.ts` e `notch.tsx`.

| Código | Nome para o Gustavo | Tamanho |
| :--- | :--- | :--- |
| NI1 | Celular › O notch inteiro no celular (parte 1 de 4): espelho e aba Agora | G |
| NI2 | Celular › O notch inteiro no celular (parte 2 de 4): aba Note, som e aparelhos | M |
| MF | Notch › Modo fino | M |
| NI3 | Celular › O notch inteiro no celular (parte 3 de 4): Claude, Fila, Apps e Tela | M |
| NI4 | Celular › O notch inteiro no celular (parte 4 de 4): Ajustes pelo celular | M |

**Ordem: NI1 → NI2 → MF → NI3 → NI4, uma por vez** (todas tocam `host/phone-mirror.ps1` ou `phone/server.js`).

## 0. O que já existe [V]
- A interface só fala com o host por `lib/bridge.ts` (`send`, `onHostMessage`) sobre `lib/transport.ts` (`webview2`, `electron`, `none`), escolhido no carregamento. ~58 arquivos usam a ponte.
- `PanelView` e os cartões (`ClaudeCard`, `MediaCard`, `NoteTab`, `QueueTab`, `AgentsTab`, `SettingsView`) só mostram props; o que prende ao PC fica no `Notch`.
- H→U sai por `Send-ToUi` (`window.ps1`) e por 6 `PostWebMessageAsJson` diretos (`claude.ps1`, `usage.ps1`, `agents.ps1` ×2, `audio.ps1` `audioPeaks`, `neko-skins.ps1`, `Send-Image`). U→H entra por `Invoke-UiMessage` (`notch2.ps1`), com `Test-ModuleBlocked`.
- Vigias (`deviceWatch`, `audioWatch`, `btWatch`, `dockerWatch`, `printerWatch`) aceitam um cliente; `Set-PanelOpen($false)` para `$deviceTimer`/`$audioTimer`.
- Ponte ↔ host só por arquivos. Capacidade ausente vale `true`.

## 1. Decisões gerais
1. **Reaproveitar hooks e cartões, não o `Notch`.** O celular ganha `PhoneNotch` (cabeçalho, abas embaixo, uma coluna) que monta os mesmos hooks e cartões; janela, hover, `bounds`, dock e menus nunca rodam no celular.
2. **Transporte `relay`:** `bridge.ts` ganha `installTransport(t)`; os hooks leem o transporte atual ao assinar. O `PhoneNotch` instala o relay do note antes de montar e remonta (`key` = id do note) ao trocar. PC e Linux não mudam.
3. **Espelho curado:** cada tipo H→U é `mirror` ou `skip`, cada U→H é `relay`, `watch` ou `drop`, em records exaustivos do TypeScript (tipo novo não compila sem classificar). Ponte (JS) e host (PS) têm as mesmas listas; um teste compara as três.
4. **Capacidades no celular por lista de manter:** `remoteCapabilities()` mantém só as de `REMOTE_CAPS = 'keep'` e põe `false` explícito no resto (contorna o "ausente = true"). O resto usa `useRemote()`.
5. **Pedidos do Claude continuam por `POST /api/claude/answer`**; o relay recusa `permission`.

## 2. O que vai para o celular
| Área | Vai | Fica no PC | Nunca sai do PC |
| :--- | :--- | :--- | :--- |
| Agora | Claude (sessões, pedido, pergunta, diff, limite), mídia com capa, relógio, Neko (NI1) | trazer VS Code/player para a frente, agenda | — |
| Claude | Agentes, Fila (adicionar, tirar, subir, destino) (NI3) | "Usar"/"Colar" da fila, Chat | — |
| Note | brilho, volume, mudos, Bluetooth, Modo Jogo (confirmar), Avell/energia, bloquear, CPU/RAM/GPU/bateria, acessórios, Som, Docker, Impressora (NI2); Energia da fase A (NI3) | Wi-Fi **desligar**, Avião, Hotspot, Projetar, Rede, Parear, Segundo plano, testes de som | senha do hotspot |
| Apps | os da fase A (NI3) | busca de arquivos, bandeja, dock, janelas, tecla Win | nomes de arquivos, títulos de janelas |
| Tela | a da fase B (NI3) | — | — |
| Ajustes | Geral, Modo, Fechado (com Modo fino), Claude, Neko, Estilo, Módulos (NI4) | Dock, Teclado, Celular, Sobre, barra do Windows | código de pareamento, token |
| Avisos | — | sino | **texto das notificações do Windows** |
| Fora sempre | — | Agenda (ICS cru), Trabalho (dado da empresa), Chat | — |

## 3. Arquitetura do espelho
- **Ida (H→U):** tee em `Send-ToUi`/`Send-ToUiJson`: tipo em `$PHONE_MIRROR_TYPES` com o ajuste ligado → guarda o último JSON por tipo (imagem por chave) em memória. Com lease ativo, junta mudanças a cada 250 ms em `celular\espelho\<seq>.json`. A ponte lê, apaga, **saneia por tipo**, guarda o último por tipo e entrega por **long-poll** `GET /api/mirror`. O relay repete os últimos para quem assina depois.
- **Volta (U→H):** `POST /api/ui` → ponte valida (`relay.js`) e grava `celular\interface\<id>.json` → host valida de novo, remonta só os campos validados e chama `Invoke-UiMessage`.
- **Long-poll** (não SSE: `EventSource` não manda `Authorization`; token na URL proibido): segura até 25 s [S: `serve` segurar 25 s; plano B 10 s].
- **Custo [S]:** Agora parado ~5–10 KB/min; aba Note ~60 KB/min. Fora do espelho: `audioPeaks`, `chatStream`, `dock`, `tray`, `pointer`.
- **Lease e época:** a ponte cria a época (16 hex) na primeira consulta, grava `celular\espelho.ativo` a cada 10 s; 30 s sem consulta apaga. Época nova → host manda lote `reset` com o cache. Host para de escrever sem `espelho.ativo` ou com ele velho (> 30 s).
- **Segurança:** rotas com Host → Origin → dono do Tailscale → Bearer; marcador `celular\espelho.ligado` (só com o ajuste); saneamento na ponte (tira `cwd`/`entrada`, pedidos `desk-`, corta textos e diff; imagem só `data:image/png|jpeg;base64` ≤ 400 KB; tipo fora da lista descartado); `celular\interface` com a ACL da API (`Test-ApiFolders`); log só o tipo.
- **Ajuste próprio, desligado por padrão:** Ajustes › Celular › "Notch inteiro no celular" (`celular.notchInteiro` ↔ `phone.mirror`). Leva prompts, resumos e diffs. **Registrado:** no ThinkPad isso manda sessões do Claude da empresa ao celular pessoal; `work` nunca vai.
- **Modo Jogo e tela cheia:** espelho continua; vigias do celular ignorados; U→H só leves (mídia, volume, mudo, microfone, desligar Modo Jogo, fila).

## 4. Modo fino
- Ajuste `notch.fino` ↔ `thin`, padrão desligado, independente da variante.
- Modo Notch: repouso vira **linha** de 120×6 px (ilha 56×8) no topo, só borda e brilho do humor. Modo Dock: repouso vira o Neko sentado. Hover 0,32 s abre o painel.
- **Some:** avisos de baixa prioridade (`done`, `sent`, `battery`, `usage`, `summary`, `printer`, trecho do dock); ficam no sino e, com celular, "terminou" vira push.
- **Fica:** pedido e pergunta do Claude, reunião, foco, volume, menus, painel, energia remota, tela vista, prévia do dock.
- **Só manual** (menu do botão direito, Ajustes › Fechado, celular na NI4). Automático por "celular conectado" descartado: o long-poll para com a PWA em segundo plano e o notch mudaria de forma a cada olhada.
- **Push "Claude terminou" só no Modo fino:** host grava `celular\fino.ativo`; ponte manda `{ t: 'done', p: projeto ≤ 40 }` quando uma sessão vira `pronto` com `fim` novo, 1 por sessão a cada 60 s, notch vivo, fora do Modo Jogo. Nunca o resumo.

---

## NI1 — espelho e aba Agora — G
**Objetivo:** infra do espelho; no PC o ajuste e "N celular(es) com o notch aberto"; no celular, botão "Abrir o notch" no detalhe do note (com `notch.mirror`) e `PhoneNotch` com cabeçalho (nome, voltar, faixa "Notch fechado no PC"/"Modo Jogo"/"Desligado no PC") e a aba **Agora** (`ClaudeCard` com Permitir/Negar/Terminal/perguntas pela rota existente, `MediaCard`, `ClockCard` sem agenda, `MascotCard`).
- **Novos:** `phone/mirror.js`, `phone/relay.js`, `phone/testes/espelho.test.js`, `relay.test.js`, `phone/testes/fixtures/host-espelho-falso.js`; `host/phone-mirror.ps1` (BOM), `host/testes/celular-espelho.test.ps1`; `ui/src/lib/remote.ts`, `ui/src/hooks/use-remote.ts`, `ui/src/phone/mirror-core.ts`, `phone/mirror-transport.ts`, `phone/notch-remote.tsx`, `phone/notch-remote.css`; `ui/tools/testes/notch-remoto.test.mjs`, `ui/tools/scenes/celular-notch.mjs`.
- **Alterados:** `phone/server.js`, `paths.js`, `state.js`; `host/window.ps1` (tee, `Send-ToUiJson`), `claude.ps1`, `usage.ps1`, `agents.ps1` (trocam `PostWebMessageAsJson` por `Send-ToUiJson`), `notch2.ps1` (carrega depois de `phone.ps1`; `Stop-PhoneMirror` no `Closed`), `phone.ps1` (`espelho.ligado`, `state.mirror.viewers`), `settings-extra.ps1`; `ui/src/lib/transport.ts`, `bridge.ts` (`installTransport`, `send(message, { confirm })`), `settings.ts`, `phone.ts`, `contracts/messages.ts`, `files.ts`, `settings-phone.tsx`, `claude-card.tsx`, `media-card.tsx`, `side-cards.tsx`, `phone/phone-app.tsx`, `panel-app.tsx`, `phone-logic.ts` (`#nota=<id>&notch`, `answersToIndexes`), `phone-api.ts`, `phone.test.mjs`; `CONTRATOS.md` §1, §2.11, §3, §5, §9.
- **Contratos:** `espelho.ligado` (vazio, host); `espelho.ativo` (ponte: `{ v:1, epoch, updatedAt, devices, watches: [] }`); `espelho\<seq 12 dígitos>.json` (host, `.tmp`+renomear, ≤ 1 MB, `{ v:1, epoch, seq, reset, msgs }` por concatenação de JSON cru; ponte apaga ao ler; host apaga > 30 s); `interface\<id>.json` (ponte, ≤ 16 KB, `{ v:1, at, device, confirm, message }`). Tipos NI1: `capabilities`, `notchConfig`, `claude`, `media`, `image`, `usage`, `agents`, `game` (ao ligar, reenviar `capabilities` e mídia). Mensagem > 900 KB fica fora. `GET /api/mirror?epoch=&since=` sempre 200 `{ epoch, seq, reset, problem: null|'desligado'|'fechado'|'sem-resposta', msgs }`, um long-poll por aparelho, ≤ 10 no total, ordem no `reset`: `capabilities`, `notchConfig`, `image`s, resto por `seq`; imagens LRU 32 / 4 MB. `POST /api/ui { message, confirm? }` → 202; 400 `tipo|campo|confirmacao`; 409 `desligado|fechado|jogo`; 413; 429 (30 em 10 s por aparelho); NI1 aceita `media { id ^[\w.:|-]{1,200}$, action: playpause|next|prev }` e `notchConfig {}`. Host: `FolderWatch` em `celular\interface` (≤ 16 KB, ≤ 10 s, sem link), `$PHONE_UI_RULES`; recusa loga `Celular (notch): <tipo> recusado <motivo>`. `UI_FROM_PHONE` `drop` para `ready`, `bounds`, `panel`, `keyboard`, `sound`, `focus`, `mediaFocus`, `permission` e tudo do PC. `PhoneNotch` mostra "Conectando ao notch…" até o 1º lote.
- **Testes:** ponte (ordem, saneadores, descarte de `notifFeed`/`hotspotPassword`/`phone`/`work`/`fileResults`/`tray`/`dock`/`about`, long-poll com relógio falso, lease, 401/403, **sentinela** token e "SEGREDO-PROMPT" nunca no `ponte.log`); `relay.test.js`; host (tipo fora da lista ou sem lease não grava, 2 `media` em 250 ms = 1 lote, imagem por chave, grande, `reset`, ajuste desligado esvazia, U→H validação/velho/grande/link/ACL/Modo Jogo); interface (as três listas por regex, `remoteCapabilities`, `applyBatch`, `answersToIndexes`). Cena `celular-notch` (agora, pedido, fechado, desligado, ajustes); cenas do PC (`base`, `superficie`, `botoes`) sem mudança — **zero mudança no CSS do PC**.
- **Roteiro (Avell):** ligar ajuste → Agora; card ao vivo; Permitir pelo cartão; Spotify ida e volta < 1,5 s; celular bloqueado 40 s → `espelho.ativo` some; Modo Jogo mantém mídia; desligar → "Desligado no PC"; CPU < +0,3% de um núcleo; Defender sem pico; logs limpos; `serve` segura 25 s.
- **Riscos:** long-poll no `serve` [S]; cartões feitos para 760 px e hover (`@media (hover: none)` só no remoto); tee em todo envio (try/catch, desligado = um `if`); Defender nos temporários [S].

## NI2 — aba Note, som e aparelhos — M
- **Objetivo:** `NoteTab`, Som, Bluetooth, Docker e Impressora no celular; vigias do celular sobrevivem ao painel do PC.
- **Alterados:** `phone/mirror.js`, `relay.js` (vigias por aparelho → `watches`); `host/phone-mirror.ps1` (árbitro: efetivo = `ui OR phone`, `phone` ignorado no Modo Jogo/tela cheia), `notch2.ps1` (uma linha no `Invoke-UiMessage`: vigia da interface passa por `Resolve-WatchFlag 'ui'`), `window.ps1` (`Set-PanelOpen` não para timer que o celular segura), `audio.ps1` (`Set-AudioWatch -NoPeaks`); interface `remote.ts`, `notch-remote.tsx`, guardas/largura em `note-tab.tsx`, `device-panel.tsx`, `quick-toggles.tsx`, `sound-view.tsx`, `bluetooth-view.tsx`, `docker-view.tsx`, `printer-view.tsx`; `CONTRATOS.md` §9. Novos: `host/testes/celular-vigias.test.ps1`, cena `celular-notch-note.mjs`.
- **Espelhados:** `controls`, `system`, `audio`, `bluetooth`, `battery`, `docker`, `dockerInstalled`, `printer`. **Relay:** `volume`/`brightness` 0–100; `mute`/`micMute`; `radio` (`wifi` só `on: true`); `gameMode` (`on` com `confirm`); `avell`/`powerMode` lista; `launch` só `lock`; `audioDefault` id; `audioApp`; `btLink`; `battery`, `dockerCheck`, `dockerAction` (start|stop|restart), `dockerProject`; `printerAction` (`refresh`, `cool` com `confirm`). Caps mantidas: `avell`, `gpu`, `docker`, `bluetooth`, `gameMode`, `printer`, `claudeDesktop`.
- **Riscos:** a linha no `Invoke-UiMessage` é o ponto mais delicado do host.

## MF — Notch › Modo fino — M
- **Novos:** `ui/src/components/thin-line.tsx`, cena `notch-fino.mjs`, `phone/testes/fino.test.js`.
- **Alterados:** `host/settings.ps1`, `settings-extra.ps1` (`fino`), `phone.ps1` (`fino.ativo`); config do Linux; `ui/src/lib/settings.ts` (`thin`), `surface.ts` (`SurfaceInput.thin`, `RestKind 'thin'`), `notch-modes.ts` (`SIZES.thin`), `notch.tsx`, `quick-menu-card.tsx`, `settings-closed.tsx`, `settings-index.ts`, `surface.test.mjs`, `ajustes.test.mjs`; `phone/claude.js` (push `done`), `paths.js`, `ui/phone-public/sw.js` (`t: 'done'` → "Claude terminou"); `CONTRATOS.md` §2.2, §3, §5, §9.
- **Testes:** prioridades no fino (pedido aparece; `done`/`battery`/`usage`/`summary`/`printer` não; reunião e volume sim); push só com `fino.ativo`, 1 por `fim` e 60 s, payload exatamente `{ t, p }`.

## NI3 — Claude, Fila, Apps e Tela — M
- Aba **Claude** (`AgentsTab` sem "trazer para a frente", `QueueTab` sem "Usar"/"Colar"); **Apps** = `PcApps`; **Energia** = `PcPower` no fim da Note; **Tela** = `PcScreen` (com `verTela`). Apps, Energia e Tela continuam nas rotas HTTP delas.
- Host `queue {}`, `queueAdd { text ≤ 2000 sem controle, session ^[\w-]{0,64}$ }`, `queueRemove`/`queueUp { id }`, `queueTarget { id, session }` (passam no Modo Jogo; log sem o texto). Cena `celular-notch-claude.mjs`.

## NI4 — Ajustes pelo celular — M
- Engrenagem com `SettingsView` (Geral, Modo, Fechado, Claude, Neko, Estilo, Módulos) e botão "PC fino/normal" no cabeçalho.
- Host `Merge-PhoneSettings`: copia **só** `size`, `layout`, `variant`, `thin`, `openPanel`, `closed`, `sound`, `focusMinutes`, `meetingAlerts`, `autoQueue`, `usageAlerts`, `usageAccounts`, `neko`, `style`, `modules`; `phone`, `api`, `winKey`, `hideTaskbar`, `dock`, `keyOsd`, `desktopClick` ficam como estão. Ponte `notchConfigSave` ≤ 16 KB. Interface: `remote.ts`, `settings-pages.ts` (filtro remoto), `settings-view.tsx`, `settings-claude.tsx`. Cena `celular-notch-ajustes.mjs`.

## Docs a atualizar na junção
`CONTRATOS.md`, `docs/planos/celular.md`, `docs/quadro.md`, `NOTCH2.md`, `LOG.md`.

## Depende do Gustavo
Ligar "Notch inteiro no celular" em cada PC que quiser (no ThinkPad, sabendo que sessões do Claude da empresa vão ao celular pessoal) e testar com o celular.
