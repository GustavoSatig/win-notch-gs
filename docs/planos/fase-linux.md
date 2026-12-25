# Fase Linux: Notch 2.0 no Linux Mint (Cinnamon) e no i3, os dois em X11

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> **Status: L1, L2 e L3 implementados (07/12/2026**, sessões `note-setup #4`, `#7` e `#11`; ver `LOG.md`); falta o teste num Linux de verdade e a paridade que o amigo pedir (`docs/planos/pente-fino.md` §6). O texto abaixo é o plano original e fica como histórico. Base: main `58de7d7`.
> O trabalho parcial da AI está no remoto: `origin/feature/ai`, commit `ad68771`.

## 0. Decisões técnicas (o que foi conferido e o que é suspeita)
**Host em Electron (confirmado, com ressalvas)**
- Conferido na doc do Electron:
  - `setShape(rects)` vale para Windows e Linux (experimental).
  - `setIgnoreMouseEvents` com `forward` só existe no macOS e no Windows; no Linux ignorar o mouse vale para a janela inteira. Clique que atravessa só por `setShape`.
  - `type` no Linux aceita `desktop | dock | toolbar | splash | notification`.
  - `focusable:false` no Linux "para de interagir com o WM".
- Conferido no código do Chromium (`ui/ozone/platform/x11/x11_window.cc`) e do Electron:
  - `SetShape` aplica a **ShapeBounding** com a união dos retângulos: recorta o desenho igual ao `SetWindowRgn` (a interface já está preparada).
  - Janela com `focusable:false` vira **override-redirect** e o `activatable_` é fixado na criação: `setFocusable(true)` depois **não** devolve o foco no X11, e o teclado (Fila, buscas, senha de Wi-Fi) não funcionaria. **Não usar override-redirect.**
  - O Chromium não anuncia `WM_TAKE_FOCUS`: com `WM_HINTS.input=False`, o WM não dá foco no clique e o clique continua chegando.
- Contra o Tauri:
  - A doc oficial ("Linux Graphics Issues") confirma problemas do WebKitGTK com NVIDIA (renderer DMABUF, janela em branco; transparente pode ficar invisível).
  - Não há API de input shape no Tauri (precisaria de GTK em Rust).
  - Rust não compila neste Windows: os build scripts são exe sem assinatura (Smart App Control bloqueia).
  - O que decide: é o mesmo Chromium do WebView2, a interface fica idêntica e o preview headless continua valendo.
- RAM e CPU (suspeita, medir na L1): Electron parado ~250–350 MB (principal + GPU + renderer + utilitário), parecido com os ~234 MB do WebView2. CPU parado perto de zero desde que tudo seja por evento (inotify, sinais D-Bus, eventos X11); só o batimento roda a cada 5 s.

**i3 (conferido no código do i3)**
- `_NET_SUPPORTED` tem DOCK, STRUT_PARTIAL, STICKY, FULLSCREEN, ACTIVE_WINDOW e CLIENT_LIST(_STACKING), mas **não** `_NET_WM_STATE_ABOVE` nem `_NET_WORKAREA`.
- Override-redirect não é gerenciada. DIALOG/UTILITY/TOOLBAR/NOTIFICATION/SPLASH viram flutuantes sozinhas; STICKY é respeitado na criação; `WM_HINTS.input` é respeitado (`doesnt_accept_focus`).
- `_NET_ACTIVE_WINDOW` com fonte 2 (pager) **sempre** foca, mesmo em outra workspace.
- **Dock no i3:** o cliente dock vai para a dockarea com a **largura inteira da tela**, e a altura reservada é a altura da janela. A janela de 420 px **não pode** ser do tipo dock no i3.
- IPC do i3 para: `border none`, `sticky enable` e posição da nossa janela; reserva do dock (L3). Foco, lista de janelas e tela cheia por EWMH.

**Cinnamon/Muffin (suspeita, EWMH padrão, conferir na L1):** sempre compõe, mantém o dock acima das janelas e em todas as áreas de trabalho, respeita `_NET_WM_STRUT_PARTIAL` e `input=False`.

**Sistema**
- Conferido: `org.freedesktop.login1.Session.SetBrightness(subsystem, name, value)` serve para programa sem privilégio. Brilho sem root.
- Conferido no npm: `dbus-next` (0.10.2) parado desde 2022 e puxa o nativo opcional `usocket` → usar o fork `@particle/dbus-next` 0.11.4 (só JS). `x11` 4.4.0 é cliente X11 em JS puro. Electron estável: 45.6.1.

## 1. Objetivo e fora de escopo
**Objetivo:** host Linux em Electron (`notch2/linux/`) que roda a mesma `notch2/ui/dist`, no Cinnamon (primeiro) e no i3, com a mesma pasta de dados e o mesmo hook do Claude.

**Fora:** modos Avell, FPS/ETW, anti-cheat, tecla Win, esconder barra, Segundo plano, Claude Desktop; bandeja (StatusNotifierItem depois; `tray:false`); Docker, agenda, layout de teclado (`keyboard:null`), Wayland, nitidez por monitor; mexer no painel do Cinnamon e no `i3bar`; editar o config do i3/picom do usuário (o instalador só **mostra** as linhas).

## 2. Pré-requisitos e ordem
1. AJ → **AI-1 obrigatória** (`transport.ts`, `contracts/`, `notch/claude/dados.js`). Sem ela o hook no Linux grava em `/tmp/gustavo-notch`. **AI-2** antes do aceite da L1 (as capacidades escondem o que é do Windows).
2. **L1 ∥ Modos onda 1.** Junta a Modos onda 1 **primeiro**, depois rebase da L1 e `npm run check`.
3. **L2 ∥ Modos 2A/2B.**
4. **L3 depois da Modos 2A** (camadas do dock e `bounds.rects`).

**Arquivos exclusivos (L1 ∥ Modos onda 1)**
| L1 (só ela) | Modos onda 1 (só ela) |
| :--- | :--- |
| `notch2/linux/**` (novo); `notch2/ui/src/lib/transport.ts` (adaptador `electron`); `notch2/ui/src/lib/capabilities.ts` (`shell` ganha `'electron'`); `notch2/ui/tools/scenes/linux.mjs` (novo); `notch2/CONTRATOS.md` **só a seção 8** | `notch2/host/**`; `lib/settings.ts`; `contracts/messages.ts` (ou `lib/bridge.ts` se a AI-1 não entrou); `hooks/use-notch-settings.ts`; `notch.tsx`; `quick-menu.tsx`; `settings-bar.tsx`; `settings-general.tsx`; `CONTRATOS.md` seções 1–7 |

Ninguém toca em `notch/claude/**`. Na L2 e na L3 os arquivos são todos novos dentro de `notch2/linux/`; ajuste pequeno na interface fica com o orquestrador.

## 3. Arquitetura
- **Processo:** principal do Electron em JS CommonJS com `// @ts-check` e JSDoc; tipos de `../ui/src/contracts/messages.ts` por `import('…')` no JSDoc, sem passo de build. Módulos puros (sem `require('electron')`) para testar com `node --test` no Windows. Dependências exatas: `electron@45.x`, `@particle/dbus-next`, `x11`, `typescript` e `@types/node` (dev). Nada nativo.
- **Pasta de dados:** `require('../../notch/claude/dados.js').dataDir()` (Linux: `$XDG_STATE_HOME/gustavo-notch` ou `~/.local/state/gustavo-notch`). Mesmo layout do Windows: `claude/`, `claude/pedidos`, `claude/respostas`, `notch2.vivo`, `modo-jogo.ativo`, `claude-limite.json`, `fila.json`, `uso/`, `agentes/`, `config.json`, `notch-linux.log` (gira em 1 MB), `notch-linux.pid`, `electron/` (`app.setPath('userData')`).
- **Interface:** protocolo próprio `notch://app/` (`protocol.registerSchemesAsPrivileged` standard + secure, `protocol.handle` servindo `ui/dist`), como o host virtual do WebView2; `--dev` carrega `http://127.0.0.1:5173/`. `will-navigate` bloqueado e `setWindowOpenHandler` → deny. `contextIsolation:true`, `sandbox:true`, `nodeIntegration:false`, `spellcheck:false`. Flags como as do WebView2: `disable-background-networking`, `disable-component-update`, `disable-features=Translate,MediaRouter,OptimizationHints,HardwareMediaKeyHandling,MediaSessionService` (as duas últimas evitam o próprio notch virar player MPRIS; nome exato das features é suspeita, conferir com `busctl --user list | grep mpris`).
- **Lançador:** `notch2/linux/notch.sh` → `exec "$DIR/node_modules/.bin/electron" --ozone-platform=x11 "$DIR" "$@"` (o Electron recente tenta Wayland sozinho).
- **Janela, estratégia A (gerenciada e sem foco no clique):**
  - Comum: `BrowserWindow` com `frame:false`, `transparent:<tem compositor>`, `backgroundColor:'#00000000'`, `resizable:false`, `show:false`, `focusable:true`, `alwaysOnTop:true`, `skipTaskbar:true`, `hasShadow:false`, 900×420 × zoom. Mostrar com `showInactive()`. Depois, pelo `x11` com o XID de `getNativeWindowHandle()`: `WM_HINTS.input=False` e `setShape([{x:0,y:0,width:1,height:1}])` até chegar o primeiro `bounds`.
  - WM detectado **antes** de criar a janela: `_NET_SUPPORTING_WM_CHECK` → `_NET_WM_NAME`, tentando por até 10 s no autostart.
    - Cinnamon e outros: `type:'dock'` + `setVisibleOnAllWorkspaces(true)`.
    - i3: `type:'notification'` (já fica flutuante) + IPC `[id=<xid>] sticky enable, border none, move absolute position <x> <y>`.
  - Teclado (`keyboard on`): `input=True` + `win.focus()`; ao sair, `input=False`. Mesma regra dos ~200 ms da interface.
  - **Plano B** só se a A falhar no passo 2 da L1: override-redirect (`focusable:false`). Tudo funciona menos digitar.
- **Transparência:** o Chromium escolhe o visual ARGB na criação e só tem transparência com compositor (dono de `_NET_WM_CM_S0`). Sem compositor (i3 sem picom): janela opaca + `webContents.insertCSS(opaque.css)` (tira brilho e sombra; o CSS fica em `notch2/linux/`, a interface não muda). Picom ligado depois só vale reabrindo o notch (anotar no log).
- **Clique:** `bounds` → `setShape` com `rects` (ou o retângulo único) em CSS × zoom. Unidade DIP vs pixel é suspeita: conferir com `xwininfo -shape` em escala 1,5. Painel aberto: timer de 150 ms com `screen.getCursorScreenPoint()` manda `pointer {inside:false}`, como no Windows.

## 4. Contratos
- **`transport.ts`:** `kind` = `'webview2' | 'electron' | 'tauri' | 'none'`; `'notchHost' in window` → `electron`. Preload:
  ```js
  contextBridge.exposeInMainWorld('notchHost', {
    send: (m) => ipcRenderer.send('notch:ui', m),
    subscribe: (cb) => { const h = (_e, m) => cb(m); ipcRenderer.on('notch:host', h); return () => ipcRenderer.removeListener('notch:host', h) }
  })
  ```
  Host → interface: `webContents.send('notch:host', obj)` (objeto, sem string JSON). Valem as regras da AI: `ready` primeiro, mensagem desconhecida ignorada, nada síncrono.
- **`capabilities`:** `{platform:'linux', shell:'electron', hostVersion, caps}`. L1 manda `false` para `avell, fps, claudeDesktop, taskbar, appBar, startup, background, winKey, tray, docker, wifiJoin, perMonitorDpi, bluetooth, dock, gameMode`; `gpu` = `nvidia-smi` no PATH. L2 liga `bluetooth` e `wifiJoin`; L3 liga `dock`, `appBar` e `gameMode`.
- **`hello`:** `{version, webview: process.versions.chrome, dpi: display.scaleFactor}`.
- **`placement` (L1, fixo):** `{dx:0, floating:false, up:false, dragging:false, moved:false, layout:'notch', edgeGap:30}` (contrato da Modos onda 1), montado numa função só em `placement.js`.
- **`bounds`:** aceita `rects?` desde a L1.
- **Claude (mesmos arquivos do hook):** `{type:'claude', sessions, requests, limit}` com os JSONs validados; apaga sessão com mais de 6 h e pedido com mais de 15 min. Resposta em `claude/respostas/<id>.json` = `{decisao}` ou `{decisao:'responder', respostas:{…}}`, gravada atômica (`.tmp` + rename); `id` casa `^[\w-]+$` e a decisão está em `permitir|negar|terminal|responder`. Batimento `notch2.vivo` a cada 5 s, apagado ao sair e com o módulo `claude` desligado.
- **`config.json`:** chave `notch` = o `NotchSettings` **em inglês, como a interface manda** no `notchConfigSave`, devolvido igual no `notchConfig`; o host só lê `size`, `layout`, `variant`, `modules` com padrão. Chave `linux` só do host: `{ "gpu": "auto" | "off" }` (`off` → `app.disableHardwareAcceleration()`, saída de emergência com NVIDIA). Evita portar as conversões pt↔en do `settings-extra.ps1`; documentado na seção 8 do `CONTRATOS.md`.
- **Instância única:** `app.requestSingleInstanceLock()`. `notch.sh --reabrir`: a aberta recebe `second-instance`, faz `app.relaunch()` e `app.exit(0)`; sem resposta em 15 s, mata pelo `notch-linux.pid`.

## 5. Ondas
### L1: esqueleto
**Novos em `notch2/linux/`:** `package.json`, `package-lock.json`, `tsconfig.json` (checkJs, noEmit), `.gitattributes` (`*.sh text eol=lf`), `notch.sh`, `instalar.sh`, `LEIAME.md`, `main.js` (ciclo de vida, protocolo, roteador), `preload.js`, `window.js`, `placement.js`, `paths.js`, `log.js`, `settings.js`, `capabilities.js`, `claude.js`, `focus.js`, `sound.js`, `opaque.css`, `wm/x11.js` (átomos, propriedades, client message, eventos do root), `wm/detect.js`, `wm/i3-ipc.js` (socket por `I3SOCK` ou `I3_SOCKET_PATH` do root; quadro `"i3-ipc"` + tamanho + tipo em LE; RUN_COMMAND=0, SUBSCRIBE=2), `testes/*.test.js`. Mais: `transport.ts`, `capabilities.ts`, `scenes/linux.mjs` e `CONTRATOS.md` §8.

**Passos:**
1. `package.json` com o Electron fixado. No Windows: `ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci` (o SAC bloqueia o Electron; aqui ele só serve pelos tipos). Scripts: `check` (tsc), `test` (`node --test testes/`), `start`.
2. **Spike da janela** em Xvfb + i3 no WSL (seção 6): estratégia A, `xprop` e `xwininfo -shape`, clique que atravessa, `input=False`, foco para digitar. Se falhar, registrar e usar o plano B.
3. `paths.js`, `log.js`, `settings.js`, `capabilities.js` (puros).
4. `window.js` + `wm/*`: criação por WM, zoom (`setZoomFactor` + tamanho), shape, timer do ponteiro, transparência e `opaque.css`.
5. `main.js`: protocolo `notch://`, preload, roteador. Trata `ready`, `bounds`, `ping`, `stats` (`app.getAppMetrics()`), `panel`, `permission`, `focus`, `sound`, `keyboard`, `notchConfig`, `notchConfigSave`, `quit`; o resto é ignorado com uma linha no log, uma vez por tipo.
6. `claude.js`: `fs.watch` em `claude/`, `claude/pedidos/` e na pasta de dados (para `claude-limite.json`), junta avisos em 100 ms, compara nome+mtime, relê a cada 15 s; batimento.
7. `focus.js`: `_NET_CLIENT_LIST` + `_NET_WM_NAME` com o projeto e "Visual Studio Code" → `_NET_ACTIVE_WINDOW` com fonte 2.
8. `sound.js`: `paplay /usr/share/sounds/freedesktop/stereo/{complete,dialog-warning,bell}.oga`; se não existir, fica mudo.
9. `transport.ts` (adaptador) e `capabilities.ts`.
10. `instalar.sh` (sem root): confere Node ≥ 22; `npm ci` em `ui` (+ build) e em `linux`; `node notch/claude/instalar-hooks.js`; grava `~/.config/autostart/gustavo-notch.desktop`; mostra a linha `exec --no-startup-id …/notch.sh` para o i3 e a regra do picom (`shadow-exclude`/`fade-exclude` para `class_g = 'notch-linux'`).
11. `LEIAME.md` e `CONTRATOS.md` §8.

**Aceite:** no Cinnamon e no i3: notch fechado e Neko aparecem; painel abre; clique atravessa fora do notch; clicar no notch não tira o foco do app; pedido de permissão e pergunta respondidos pelo notch; card → foca o VS Code; Recarregar e Fechar funcionam; CPU parado ≤ 0,5% de um núcleo (todos os processos) depois de 30 s.

### L2: sistema e Claude completo
**Novos:** `media.js`, `audio.js`, `brightness.js`, `system.js`, `network.js`, `bluetooth.js`, `launch.js`, `queue.js` (+ despacho do `.proximo`, portado de `queue-dispatch.ps1`), `usage.js` (`uso/*.json` + `~/.claude.json` › `cachedUsageUtilization`, só leitura), `agents.js`, `dbus.js` (sessão e sistema, respeitando `DBUS_SYSTEM_BUS_ADDRESS`), `testes/*`, `testes/fakes/*`. Formatos iguais aos de `lib/media.ts`, `device.ts`, `sound.ts`, `network.ts`, `bluetooth.ts`.
- **Mídia (MPRIS):** lista `org.mpris.MediaPlayer2.*`; escuta `NameOwnerChanged` e `PropertiesChanged`; `Position` só com o painel aberto (1,5 s). Capa `file://` direta; `https://` baixada com 5 s e 2 MB no máximo, cache pela chave da mensagem `image`; sem capa: `icon:null`.
- **Som:** `pactl -f json list sinks|sources|sink-inputs` e `set-*`; `pactl subscribe` só com `audioWatch`; volume e mudo em `controls`.
- **Brilho:** lê `/sys/class/backlight/*/{brightness,max_brightness}`; grava pelo `SetBrightness` do logind em `/org/freedesktop/login1/session/auto`. Sem backlight: `null`.
- **Sistema:** `/proc/stat` (diferença) e `/proc/meminfo` (`MemAvailable`); bateria pelo UPower (`DisplayDevice`); `nvidia-smi` só com `deviceWatch` e só se `/sys/bus/pci/devices/<gpu>/power/runtime_status` não estiver `suspended` (senão acorda a dGPU em PRIME on-demand).
- **Wi-Fi e cabo:** NetworkManager (`WirelessEnabled`, conexão ativa, `Wired.Speed`, `RequestScan`, `ActivateConnection`, `AddAndActivateConnection` para a senha).
- **Bluetooth:** BlueZ (`Adapter1.Powered`, `Device1` pareados/conectados, `Battery1.Percentage`, `Connect`/`Disconnect` para qualquer tipo).
- **`launch`:** lista fixa por WM. Configurações = `cinnamon-settings`; Tarefas = `gnome-system-monitor`; Captura = `gnome-screenshot -i`; Bloquear = `loginctl lock-session`. Binário ausente só gera log.

**Aceite:** aba Agora com Spotify (capa e controles); aba Note com brilho, volume, Wi-Fi, Bluetooth, CPU/RAM/GPU/bateria; telas de Som, Rede e Bluetooth; Fila, Agentes e chip de uso; CPU parado igual ao da L1.

### L3: dock, janelas, tela cheia, Modo Jogo
**Novos:** `windows.js` (`_NET_CLIENT_LIST`, `WM_CLASS`, `_NET_WM_PID`, `_NET_WM_ICON` → `nativeImage.createFromBitmap` com ARGB→BGRA; agrupa por `WM_CLASS`), `apps.js` (`.desktop` de `/usr/share/applications`, `~/.local/share/applications` e flatpak; ícone por `hicolor`/`pixmaps`; SVG como data URL; abre com `gtk-launch`), `reserve.js`, `fullscreen.js`, `game.js`, `screens.js`, `drag.js`.
1. **Tela cheia:** `PropertyNotify` do root em `_NET_ACTIVE_WINDOW` → `_NET_WM_STATE` da ativa com FULLSCREEN na tela do notch → `win.hide()`; volta ao sair. (Maximizada não é tela cheia: mesma regra corrigida no Windows em 07/12.)
2. **Janelas e dock:** `dockClick` ativa a janela (fonte 2). Minimizar: `WM_CHANGE_STATE` (Iconic) no Cinnamon; o i3 não minimiza, lá o clique só foca.
3. **Reserva:** Cinnamon com `_NET_WM_STRUT_PARTIAL` na própria janela (`bottom` = reserva em px, `bottom_start_x/end_x` = monitor). i3 com `gaps bottom all set <px>` pelo IPC, reaplicado no evento `workspace`, e `0` ao fechar (exige i3 ≥ 4.22; abaixo disso, janela-fantasma DOCK pelo `x11` com a altura da reserva; o que aparece na faixa é suspeita, conferir no Xvfb). Strut só funciona em monitor encostado na borda de baixo da tela X.
4. **Modo Jogo simples:** só o arquivo `modo-jogo.ativo` + estado na interface; `gameConfig` responde listas vazias e `avell:null`.
5. **Arrastar e ilha:** `setPosition` seguindo o cursor (timer só durante o arrasto); posição em fração da tela; "Outra tela" por `screen.getAllDisplays()` + `display-metrics-changed`.

**Aceite:** Dock · Completo na base com reserva (janela maximizada para acima dele) nos dois WMs; clicar no app foca; vídeo em tela cheia esconde o notch; criar e apagar `modo-jogo.ativo`; fechar o notch devolve o espaço.

## 6. Testes que o executor roda sozinho
**No Windows, sem Electron:**
- `notch2/linux`: `ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci`, `npm run check`, `npm test`. Cobre `claude.js` com `NOTCH_DATA_DIR` temporário (assinatura, idade, JSON inválido, resposta atômica, id inválido recusado); `settings.js` (vazio, lixo, ida e volta); parsers com fixtures (`/proc/stat`, `meminfo`, `pactl -f json`, MPRIS, `.desktop`, ícone ARGB); quadro do IPC do i3 com stream falso; cálculo de strut e de shape (CSS × zoom).
- `notch2/ui`: `npm run build`, `npm run lint`, `check:hooks` e `test:hooks` (da AI).
- Preview headless (`PREVIEW_SLOT` próprio) com `scenes/linux.mjs`: capacidades Linux em fechado, painel, Note, Apps e Ajustes; listar o que ainda mostra coisa de Windows, sem consertar.
- Antes e depois, conferir que `%LOCALAPPDATA%\gustavo-notch\hook.log` e `claude\` reais não mudaram.

**No WSL Ubuntu 24.04 (depende da pergunta 5):**
- Copiar `notch2/linux`, `notch2/ui/dist` e `notch/claude` para `~/notch-teste` (não rodar `npm ci` em `/mnt/c`).
- `Xvfb :99 -screen 0 1920x1080x24`. **Nunca o `DISPLAY=:0` do WSLg** (desenharia na tela do Gustavo).
- `DISPLAY=:99 i3 -c <config mínima>`, com e sem `picom --backend xrender`; host com `NOTCH_DATA_DIR=/tmp/notch-teste`.
- Conferir `xprop -id <xid> _NET_WM_WINDOW_TYPE WM_HINTS _NET_WM_STATE` e `xwininfo -shape -id <xid>`; clique fora e dentro com `xdotool mousemove … click 1` e `xdotool getwindowfocus` igual a um `xterm` embaixo; pedido falso em `claude/pedidos/` → `import -window root` → clique em Permitir → `respostas/<id>.json`; `node hook.js` com `PermissionRequest` simulado recebendo `allow`; `notch2.vivo` some ao fechar.
- L2: `dbus-run-session` + player MPRIS falso (`@particle/dbus-next`); NetworkManager, UPower e BlueZ falsos num barramento privado via `DBUS_SYSTEM_BUS_ADDRESS`.
- L3: `xterm` em tela cheia (`i3-msg fullscreen`), gaps do i3, janela-fantasma.

**Só na máquina Linux:** comportamento do Muffin (tipo dock, pilha, foco, strut), transparência real, NVIDIA e PRIME, brilho, bateria, Wi-Fi, Bluetooth, PipeWire, capa do Spotify, CPU a 240 Hz, autostart, sandbox do Chromium.

## 7. Roteiro do teste real (Gustavo ou um Claude Code no Linux)
1. `git pull` → `notch2/linux/instalar.sh` → sair e entrar na sessão (testa o autostart).
2. Cinnamon: notch no topo, sem borda; janela maximizada continua encostando no topo; clicar no notch não muda o app em foco; abrir o painel; digitar na Fila; `claude` num terminal: prompt → card → permissão → Permitir → pergunta com opções → clicar no card foca o VS Code.
3. i3: mesmo roteiro sem picom (opaco, sem brilho) e com picom; trocar de workspace (o notch acompanha); `i3bar` continua usável.
4. Vídeo em tela cheia no Firefox (some; na L1 é o comportamento natural do WM).
5. `notch.sh --reabrir`; Fechar notch → o hook volta a perguntar no terminal.
6. CPU: `top -b -d 30 -n 2` nos processos `electron` com o notch fechado; RAM pela soma do RSS.
7. L2 e L3 seguem os aceites de cada onda.

## 8. Riscos
- **Pilha e foco por WM (estratégia A):** comportamento EWMH/ICCCM ainda não testado no Muffin. O spike e o teste real decidem; o plano B perde o teclado.
- **Sandbox do Chromium:** o Ubuntu 24.04 restringe user namespaces pelo AppArmor; se o Mint 22 herdar (suspeita), o Electron do npm não abre. Correção: perfil AppArmor ou `chrome-sandbox` com SUID, uma vez e com admin. **Nunca** `--no-sandbox` por padrão.
- **Escala 150% no Cinnamon X11:** escala fracionária por xrandr, possível desfoque e custo de GPU. No i3, `Xft.dpi=144`. Unidade do `setShape` a conferir.
- **`x11` e `@particle/dbus-next`** têm um mantenedor cada: isolar em `wm/x11.js` e `dbus.js`.
- **Contrato andando em paralelo** (Modos onda 1): `placement` e `notchConfig` mudam → ordem de junção (Modos antes) e uma função só para cada.
- **Interface só esconde o que é do Windows com a AI-2:** sem ela aparecem botões sem efeito.
- **`nvidia-smi` acorda a dGPU:** guarda do `runtime_status`.
- **Strut em multi-monitor** e **i3 < 4.22 sem gaps:** fallback da janela-fantasma.
- **Fim de linha:** `.sh` precisa de **LF** (`.gitattributes` com `*.sh text eol=lf`); um `.sh` em CRLF quebra no bash. No Avell o working tree é CRLF por conversão.

## 8b. Ambiente do usuário Linux (amigo do Gustavo, respostas de 07/12)
- **Linux Mint 22.3**, kernel 7.0, sessão **X11 com i3 4.23** (não usa o Cinnamon): **o alvo da L1 passa a ser o i3**; Cinnamon vira secundário.
- Notebook, **2 monitores**: `eDP` principal 1920×1200 em (0,0) e `HDMI-A-0` 1920×1080 à direita; escala 1x (sem `Xft.dpi`). Notch na tela principal (notebook).
- **Polybar no topo** (duas barras, `main` e `secondary`, uma por monitor); pode ficar **por cima** da polybar. Sem dock: **L3 sai do escopo** por enquanto.
- `picom` instalado e **desligado**: sem compositor não há transparência (ver pergunta pendente).
- GPU AMD Phoenix3 (`amdgpu`): brilho por `amdgpu_bl1` (logind `SetBrightness`), bateria `BAT0` + `AC` (UPower), rede pelo **NetworkManager 1.46**, mídia **Spotify** por MPRIS (há também o `playerctld`: filtrar para não mostrar duas vezes).
- **Áudio:** `pactl` não existe (provável PipeWire sem `pulseaudio-utils`): volume por `wpctl`/WirePlumber ou D-Bus; conferir (pergunta pendente).
- Node 26, Claude Code 2.1.237, terminal `gnome-terminal`. **Usa o Claude pelo Claude Desktop, 2–3 sessões**: ver pergunta pendente (o plano deixava Claude Desktop fora).
- Quer: sessões do Claude, permissão pelo notch, uso/limite, Fila/Agentes, Spotify, volume/brilho/Wi-Fi/bateria. Não quer: só o Neko quieto. **Escopo = L1 + L2**, sem Agenda e Docker.
- Aceita linhas no config do i3. Instalação: prefere **.deb**, mas "o mais fácil": L1/L2 rodam pelo `notch.sh` do repo; `.deb` (electron-builder, gerado no WSL) fica para a entrega.

**Claude:** usa o **VS Code** (extensão do Claude Code: roda local e dispara os hooks, funciona como no Windows) **ou o Claude Desktop** (no Linux não é oficial até onde se sabe; conferir no teste se as sessões dele disparam os hooks; foco e leitura do card do Desktop ficam fora).
**Resolvido sem perguntar:** áudio detecta na hora (`wpctl` ou `pactl`, o que existir); sem `picom` o notch funciona opaco e o teste mostra a diferença; posição sobre a polybar fica ajustável (deslocamento vertical) em vez de depender da altura dela.

## 9. Perguntas para o Gustavo (com recomendação)
**Respondidas em 07/12:** quem vai usar no Linux é um **amigo do Gustavo, no i3wm** (não o Gustavo). Máquina de desenvolvimento: **só VM** por enquanto (sem dual boot). `picom`: sim. Pacotes de teste no WSL Ubuntu do ThinkPad: sim. Escopo e convivência com a barra (3 e 4): **esperando as respostas do amigo** (como ele usa o i3 e o Claude); a expectativa é Claude e sessões + Neko, no modo Notch, sem dock.

1. **Em qual máquina roda o Linux?** Desenvolver numa **VM Hyper-V com Mint 22 Cinnamon** (admin uma vez para criar; não mexe no disco do Avell). No dia a dia, **dual boot no Avell** com NVIDIA em PRIME on-demand (cabe nos ~110 GB livres, mas o particionamento é decisão do Gustavo e exige `Checkpoint-Computer` e backup). ThinkPad do trabalho só se for liberado.
2. **`picom` no i3?** (`sudo apt install picom`, reversível.) **Sim:** sem ele o notch fica opaco e sem brilho.
3. **Convive com o `i3bar` e o painel do Cinnamon ou substitui?** **Conviver** na 1ª versão: Notch no topo, `i3bar`/painel embaixo. Dock · Completo só na L3, com o Gustavo movendo ou escondendo o `i3bar`/painel; o notch não mexe nisso sozinho.
4. **Escopo da 1ª versão?** **L1 + L2** (Claude completo, mídia, controles, Fila, Agentes, Uso); L3 depois de usar uns dias. Agenda, Docker, bandeja e layout de teclado depois.
5. **Instalar pacotes no WSL Ubuntu para testar sem a máquina Linux?** (`xvfb i3 picom x11-utils xdotool imagemagick dbus-x11` + libs do Electron, só no WSL, removíveis com `apt remove`.) **Sim:** é o que deixa o executor testar a janela X11, o clique e o fluxo do Claude sozinho.

Fontes: [Electron BrowserWindow](https://www.electronjs.org/docs/latest/api/browser-window), [BaseWindowOptions](https://www.electronjs.org/docs/latest/api/structures/base-window-options), [Custom Window Styles](https://www.electronjs.org/docs/latest/tutorial/custom-window-styles), [Electron `shell/browser`](https://github.com/electron/electron/tree/main/shell/browser), [Chromium `x11_window.cc`](https://github.com/chromium/chromium/blob/main/ui/ozone/platform/x11/x11_window.cc), [i3 (`manage.c`, `render.c`, `handlers.c`, `window.c`)](https://github.com/i3/i3/tree/next), [i3 User's Guide](https://i3wm.org/docs/userguide.html), [Tauri: Linux Graphics Issues](https://v2.tauri.app/develop/debug/linux-graphics/), [WebKit bug 259644](https://lists.webkit.org/pipermail/webkit-unassigned/2023-August/1117310.html), [org.freedesktop.login1](https://www.freedesktop.org/software/systemd/man/latest/org.freedesktop.login1.html). Versões do npm (`npm view`): `electron` 45.6.1, `@particle/dbus-next` 0.11.4, `dbus-next` 0.10.2, `x11` 4.4.0.
