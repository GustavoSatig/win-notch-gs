# Bandeja › Menu e fechar app direto no notch

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (11/12/2026, só leitura). `PREVIEW_SLOT=62`, **G** (~C# 350, host 250, interface 250, testes 450). Mexe no host. **Fila do host: na frente de "Dock › Recentes no menu"** (dividem `notch2.ps1`, `cs-bundle.ps1`, `capabilities.ps1`, `messages.ts`, `CONTRATOS.md`). Pedido do Gustavo: o notch no lugar da bandeja do Windows, sem cair na UI do Windows. Perguntas (§8) respondidas pela recomendação. **[V]** conferido; **[S]** suposição.

## 0. Como os outros pegam os ícones
- **Win11 22H2+:** a lista do Explorer não é mais legível (`TB_GETBUTTON` no `ToolbarWindow32` falha: bandeja é XAML) [V]. Por esse caminho, não.
- **Funciona com o Explorer rodando: janela "espiã" própria da classe `Shell_TrayWnd`** [V, fonte]: o `Shell_NotifyIcon` acha a bandeja por `FindWindow("Shell_TrayWnd")` (a primeira na ordem Z) e manda `WM_COPYDATA`; `dwData` `0` = AppBar, `1` = ícone (`SHELLTRAYDATA`, assinatura `0x34753423`, NIM_* + `NOTIFYICONDATA` com hWnd/hIcon de **32 bits**), `3` = `Shell_NotifyIconGetRect`.
  - zebar (`systray-util`, GPL-3, só ideia): janela em thread própria; timer de 100 ms que volta ao `HWND_TOPMOST` quando o `FindWindow` não a devolve; lê os NIM_* e **repassa tudo à bandeja real** (escuta passiva); manda `TaskbarCreated` para os apps registrarem de novo. Daí saem `hWnd`, `uID`, `uCallbackMessage`, `uVersion` (`NIM_SETVERSION`), `guidItem`.
  - ManagedShell/RetroBar (Apache-2.0 [S]): mesma janela **sem repassar** (rouba os ícones) e empurra a barra do Explorer para baixo. **Não copiar isso.**
  - Sem injeção, sem DLL: só P/Invoke no `Add-Type`. Funciona no 24H2; no 26300 [S] → **passo 0**.
- **Clique no ícone** [V]: `SendNotifyMessage(hWnd, uCallbackMessage, wParam, lParam)`. `uVersion ≥ 4`: `wParam = MAKELONG(x, y)` (tela), `lParam = MAKELONG(msg, uID)`; antigas: `wParam = uID`, `lParam = msg`. Direito: `WM_RBUTTONDOWN`, `WM_RBUTTONUP` e, com versão ≥ 3, `WM_CONTEXTMENU`. Esquerdo: `WM_LBUTTONDOWN`, `WM_LBUTTONUP` e, com ≥ 3, `NIN_SELECT`. Antes: `AllowSetForegroundWindow(pid)`.
- O menu que aparece é o **nativo do app** (aceitável: é do app, não do Windows).
- **Foreground:** notch é NOACTIVATE e o clique vai ao processo do WebView2, então `AllowSetForegroundWindow` sozinho falharia [S]. Usar o truque do `FocusWindow` (`native.cs:105-111`: Alt com `FOCUS_SELF_MAGIC`, `AllowSetForegroundWindow`, `0xE8`, soltar Alt) e **só depois** mandar as mensagens.
- **App sem menu** (sem `NIF_MESSAGE`, janela morta): só "Abrir" e "Fechar".
- **NO-GO no passo 0:** fase encolhe para só o "Fechar" (M); nada de UIA no "^" do Windows (seria cair na UI do Windows).

## 1. Objetivo / fora
- No "^" e em Apps › Bandeja, botão direito abre o minimenu do notch: **Menu do app** (menu nativo na posição do mouse), **Abrir**, **Fechar** (pede para fechar; sem fechar em 5 s: "Não fechou. Forçar?"). Nos ícones promovidos do dock, botão direito abre direto o menu do app. Clique esquerdo manda o clique do próprio app, como no Windows (menos a tabela de casos especiais: Tailscale, Steam, Spotify).
- **Fora:** ícone ao vivo (`hIcon`; continua a foto do registro); balões (`NIF_INFO`/`szInfo` nunca lidos); ícones do Windows (exe em `%WINDIR%`); clique do meio e duplo; trocar a lista do registro pela ao vivo; teclado no menu do app; Linux.

## 2. Arquivos (a partir de `notch2/`)
- **Novos:** `host/tray-spy.cs` (`Notch2.TraySpy.Spy`), `host/testes/bandeja-menu.test.ps1`, `host/testes/fakes/app-bandeja.ps1` (janela WinForms escondida que obedece ou ignora `WM_CLOSE`, aberta com `conhost.exe --headless`), `ui/tools/scenes/bandeja-menu.mjs`, `ui/tools/testes/tray-menu.test.mjs`.
- **Host:** `tray.ps1`; `tray.cs` (`Uid` e `IconGuid` no `TrayEntry`; existem no `NotifyIconSettings` [V]); `taskbar.cs` (ver passo 2); `cs-bundle.ps1`, `capabilities.ps1`, `notch2.ps1`, `settings-extra.ps1`; testes `bandeja.test.ps1`, `barra.test.ps1`, `capacidades-modulos.test.ps1`, `modos.test.ps1`.
- **Interface:** `lib/tray.ts`, `hooks/use-tray.ts`, `components/tray-grid.tsx`, `tray-menu.tsx`, `dock-bar.tsx`, `notch.tsx` (embrulho `trayActions`, ~l. 840), `contracts/messages.ts`, `lib/capabilities.ts`, `lib/settings.ts`, `settings-dock.tsx`, `tools/scenes/dock-bandeja.mjs`.
- **Linux:** `linux/capabilities.js`, `linux/testes/misc.test.js`.
- `CONTRATOS.md` §2.7, capacidades, §5 (config), filtro de módulos.

## 3. Contratos
- **`tray` (H→U):** item ganha `menu: boolean` (há dados ao vivo) e `close: boolean` (não protegido); `open` aceita também `'click'`.
- **U→H:** `trayMenu { id }`, `trayClose { id }`, `trayKill { id }` (só se o último estado daquele id foi `stuck` há < 60 s). Só ids da última lista, como o `trayOpen`.
- **H→U `trayCloseState { id, state }`:** `closing` | `closed` | `stuck` | `refused` | `denied` (precisa de admin).
- **Capacidade `trayMenu`:** espiã ligada e o `FindWindow` a devolve. Linux `false`.
- **Config:** `notch.dock.menuBandeja` ↔ `dock.trayMenu`, padrão `true`; Ajustes › Dock "Menu dos apps da bandeja"; desligado, a espiã é destruída.
- **Privacidade:** dica e exe só em memória; log só texto fixo e números ("Bandeja: espião ligado, 14 ícones").

## 4. Passos
0. **Go/no-go (primeiro passo da executora, ~15 min, com autorização explícita para esta espiã temporária):** espiã mínima num `powershell.exe` separado, já com a regra do passo 2; `TaskbarCreated` só para as janelas dos apps; contar `NIM_ADD`/`NIM_SETVERSION` (só números); abrir o menu do Lightshot com os parâmetros da versão dele; parar a espiã no fim. Conferir os offsets. **NO-GO → parar e avisar a orquestradora** (a fase vira só "Fechar").
1. **`tray-spy.cs`** (C# 5, thread própria com `GetMessage`; o WndProc nunca chama PowerShell):
   - `Start(className, realClassName)`: janela de topo `WS_POPUP` com `TOOLWINDOW | TOPMOST | NOACTIVATE` e filho `TrayNotifyWnd` (não `HWND_MESSAGE`: o `FindWindow` não acha). `WM_WINDOWPOSCHANGING` tira `SWP_SHOWWINDOW`; `WM_MOUSEACTIVATE` → `MA_NOACTIVATE`.
   - Timer 100 ms: volta ao topo só se o `FindWindow` não a devolver; copia o retângulo da barra real quando muda; a cada ~5 s apaga ícones de janela morta.
   - `WM_COPYDATA` `dwData = 1`: confere `cbData` e assinatura; lê por offset com `Marshal.ReadInt32` (hWnd 12, uID 16, uFlags 20, callback 24, szTip 32, dwState 288, uVersion 808, guid 944 — **conferir no passo 0**); handle 32 → 64 com extensão de sinal. Chave `g:<guid>` com `NIF_GUID`, senão `h:<hwnd>:<uid>`; `MODIFY` só junta os campos das flags; `NIS_HIDDEN` fora. **Sempre** repassa à bandeja real com `SendMessageTimeout(SMTO_ABORTIFHUNG, 3000)` e devolve o resultado dela (sem bandeja real: 1).
   - `dwData = 3`: com âncora de até 5 s para o ícone, msg 1 = `MAKELONG(left, right)`, msg 2 = `MAKELONG(top, bottom)` [S]; senão repassa.
   - Repassa `dwData = 0`, outros, `WM_COMMAND`, `WM_ACTIVATEAPP`, `≥ WM_USER` (`WM_USER+372` por `PostMessage`). `TaskbarCreated` não é repassado.
   - API: `Revision`, `Snapshot()` (`LiveIcon`: Hwnd, Uid, CallbackMessage, Version, Guid, Pid, Tooltip), `IsOnTop()`, `Stop()`; `Refresh(messageName, pid)` (`SendNotifyMessage` só às janelas de topo de outros processos, menos Explorer e o notch; pid 0 = todos; assim os vigias de `TaskbarCreated` do notch, `taskbar.cs:227` e `dock.cs:286`, não disparam); `SendClick(hwnd, uid, msg, version, kind, x, y, grant)` (`IsWindow`; com `grant`, truque do Alt + `AllowSetForegroundWindow`); `SetAnchor(...)`.
2. **`taskbar.cs`:** `List`, `MainHandle`, `SetState` ignoram toda `Shell_TrayWnd` que não for do processo da `GetShellWindow()` (sem ela, ignoram as do próprio pid). Senão o notch acha a própria espiã. `grep Shell_TrayWnd|SHAppBarMessage` no host inteiro.
3. **`tray.ps1`:** `Start-TraySpy`/`Stop-TraySpy` no `ready`, no `Add_Closed` e ao mudar o ajuste; `Refresh` 300 ms depois de ligar. App com processo e sem ícone ao vivo: `Refresh` só para o pid dele, no máximo 1×/min. `ConvertTo-TrayItems $entries $procs $startApps $live`: casa pelo pid (dentro de `procs[exe].Pids`) e, entre vários, por `UID`/`IconGuid` do registro; dica ao vivo vence a `InitialTooltip`. Interface só recebe os booleanos. `Revision` mudou com a lista à mostra: relê.
   - `Invoke-TrayMenu`: âncora (cursor ±2 px), `SendClick right` com `GetCursorPos` (processo DPI por monitor [V]).
   - `Test-TrayCloseProtected` (pura): bloqueia `notch*`, `powershell*`, `pwsh`, `explorer`, `msedgewebview2`, `$ANTICHEATS`, `*faceit*`, `GCAC*`, `EMAC*`, `vgc*`, `EasyAntiCheat*`, `BEService*`, exe em `%WINDIR%`, o `$PID` e o pid do WebView2. **Docker não é protegido aqui** (o Gustavo quer fechar).
   - Fechar: pids frescos pelo `SnapshotNamed` do exe; `PostMessage WM_CLOSE` em todas as janelas de topo (inclusive escondidas, como `taskkill` sem `/F`); timer de 500 ms responde `closed` ou, depois de 5 s, `stuck`. Forçar: `Stop-Process -Force`; acesso negado = `denied`.
4. Roteamento no `notch2.ps1`, capacidade, config, Linux.
5. **Interface:** `tray-grid`: linhas "Menu do app" (com `menu`), "Abrir", "Fechar" (com `close`); estados "Fechando…", "Não fechou. Forçar?" (Forçar/Cancelar), "Precisa de admin". "Menu do Windows" só com `!menu`. Dica do Fechar: "Para Docker e VPN, prefira Sair no menu do app". **Rodapé "Bandeja do Windows" sai.** `dock-bar`: botão direito no promovido manda `trayMenu` quando há `menu`. Pura `trayMenuRows(item, state)` em `lib/tray.ts`.

## 5. Testes da executora
- `bandeja-menu.test.ps1` em `powershell.exe` separado, tipos do host carregados antes; **nunca usa a classe `Shell_TrayWnd` nem o nome `TaskbarCreated`**: classes `Notch2TestTray` e `Notch2TestRealTray` (esta grava os bytes e devolve 7), app falso numa thread. `NIM_ADD`, `SETVERSION 4`, `MODIFY` só com dica, `DELETE`, ícone por GUID, assinatura errada, `cbData` curto, lixo: nada quebra, tudo repassado byte a byte devolvendo 7. `SendClick` com `grant = false` (nenhuma tecla real) nas versões 4 e 0, direito e esquerdo (confere `wParam`/`lParam` e ordem). Âncora `dwData = 3`. Outra topmost da mesma classe: volta ao topo em ≤ 300 ms. `Refresh("Notch2TestTaskbarCreated")`. `Stop`: `FindWindow` dá 0. Sentinela `ZQX-SENTINELA-91` na dica nunca no log. CPU parada 60 s: ≤ +0,05% de um núcleo.
- Puras: casamento ao vivo e `Test-TrayCloseProtected` (tabela). Fechar/forçar com `app-bandeja.ps1` (um obedece, outro ignora); `trayKill` sem `stuck` recusado; id fora da lista recusado. `taskbar.cs`: filtro de pid com classe de teste.
- Gerais: `bandeja.test`, `barra.test`, `cs-bundle.test`, `capacidades-modulos.test`, `host-lint`, `host-snapshot`; `npm ci`, `build`, `lint`, `tray-menu.test.mjs`, `node --test` do Linux. Preview slot 62 (`bandeja-menu`: minimenu, estados, item protegido) e `dock-bandeja` atualizada.

## 6. Roteiro no notch real (orquestradora)
1. Log "espião ligado, N ícones" (N ≥ apps no "^"); `FindWindow("Shell_TrayWnd")` aponta para o pid do notch; Win+B ainda mostra os ícones.
2. Menu do app em FortiClient, Docker, Teams, Lightshot, Steam, Discord, Spotify: abre no mouse; clicar fora fecha; itens funcionam; "Quit" do Docker fecha limpo.
3. Fechar Lightshot e Teams; um que não fecha recebe Forçar; FACEIT sem "Fechar", com "Menu do app".
4. Explorer reiniciado: ícones voltam, barra continua escondida, reserva do dock vale.
5. Notch fechado e morto (`Stop-Process`): apps continuam atualizando no Explorer; ao reabrir, tudo volta.
6. Troca de monitor; ajuste desligado (some "Menu do app"); CPU parada.
7. Em casa: CS2 com FACEIT, nada estranho.

## 7. Riscos
- [S] Insider muda o `Shell_NotifyIcon`: sem "Menu do app"; "Fechar" continua.
- Corrida de ordem Z: até 100 ms de mensagens perdidas; `Refresh` por pid cobre.
- Travamento: thread própria e repasse com timeout.
- [S] App elevado (FortiClient?): UIPI barra `TaskbarCreated` e talvez o clique.
- Sem `TaskbarCreated` não há como pegar os ícones antigos; app mal escrito pode duplicar ícone (o Explorer recusa).
- `WM_CLOSE` em janela escondida pode deixar o app pela metade; Forçar o Docker deixa o backend.
- Código do notch esquecido que ainda acha a própria `Shell_TrayWnd`.
- [S] Anti-cheat: baixo (janela comum, sem injeção).

## 8. Perguntas (respondidas pela recomendação)
1. Clique esquerdo: **clique do próprio app**, como no Windows (menos os casos especiais); "Abrir" no minimenu traz a janela.
2. Botão direito: **minimenu do notch com "Menu do app" no topo**.
3. Rodapé "Bandeja do Windows": **sai**; "Menu do Windows" só sem dados do app.
4. Pausar a espiã com anti-cheat: **não**.
5. Interruptor em Ajustes › Dock, ligado: **sim**.
