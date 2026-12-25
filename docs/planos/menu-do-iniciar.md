# Energia › Menu do ⊞

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (11/12/2026, só leitura). `PREVIEW_SLOT=63`, **P** (interface ~150, host ~70, Linux ~20, testes ~150). **Roda em paralelo com "Bandeja › Menu e fechar app"**: no host só toca `device.ps1` e o novo `power.ps1`; junta **depois** da Bandeja com `git apply -3`. Perguntas respondidas pela recomendação. **[V]** conferido; **[S]** suposição.

## 1. Objetivo / fora
- Botão direito no ⊞ do dock abre um minimenu do notch, não o Win+X:
  - Energia: **Bloquear**, **Suspender**, **Reiniciar**, **Desligar**, **Sair**. Os três últimos confirmam: o 1º clique vira "Reiniciar? Clique de novo" (vermelho) por 4 s; o 2º executa; sair do item ou Esc cancela.
  - Atalhos: **Gerenciador de Tarefas**, **Gerenciador de Dispositivos**, **Terminal**, **Configurações**.
- **Fora:** energia na busca `>`, atalhos de teclado, hibernar, bloqueio no Modo Jogo. O `taskbarKey powerMenu` fica no host, mas a interface não usa mais.

## 2. Arquivos
- **Novos:** `notch2/host/power.ps1`, `notch2/host/testes/energia.test.ps1`, `notch2/ui/src/lib/power-menu.ts`, `notch2/ui/src/components/power-menu.tsx`, `notch2/ui/tools/scenes/energia-menu.mjs`, teste da interface no padrão dos vizinhos.
- **Só desta fase:** `host/device.ps1` (dot-source de `power.ps1`, alvos novos no `$LAUNCH`, desvio dos alvos de energia no `'launch'`, l. 269 [V]); `ui/src/lib/device.ts` (`LaunchTarget`); `linux/launch.js` e o teste dele.
- **Compartilhados com a Bandeja (trechos diferentes):** `dock-bar.tsx` (`onContextMenu` do ⊞, l. 238-249 [V]); `notch.tsx` (card `powerMenu` junto do `trayMenu`, ~l. 990); `CONTRATOS.md` (linha do `launch`, l. 93).
- **Não mexe em:** `messages.ts`, `capabilities.ps1`, `notch2.ps1`, `cs-bundle.ps1`, `taskbar.*`.

## 3. Contratos
- `launch` (U→H) é a mesma mensagem; `LaunchTarget` ganha `sleep | restart | shutdown | signout | devmgmt | terminal`. A API local **não** ganha esses alvos.

| alvo | comando | obs. |
|---|---|---|
| `lock` | o que já existe (`rundll32 user32.dll,LockWorkStation`) [V] | — |
| `sleep` | `[System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)` | **nunca** `rundll32 powrprof.dll,SetSuspendState` (hiberna com a hibernação ligada) |
| `restart` | `shutdown.exe /r /t 0` | sem `/f` |
| `shutdown` | `shutdown.exe /s /t 0` | completo, sem `/hybrid` |
| `signout` | `shutdown.exe /l` | — |
| `devmgmt` | `devmgmt.msc` (ShellExecute) | — |
| `terminal` | `wt.exe`; se falhar, `powershell.exe` | — |

- `shutdown.exe` por `ProcessStartInfo` (`UseShellExecute=$false`, `CreateNoWindow=$true`): `Start-Process -WindowStyle Hidden` pode cair no Windows Terminal.
- **Modern Standby [S]:** primeiro passo da executora: `powercfg /a` (só leitura), anotar. Se só S0, plano B: `SendMessage(0xFFFF, WM_SYSCOMMAND, SC_MONITORPOWER, 2)` [S].
- `power.ps1`: `$POWER_ACTIONS = 'sleep','restart','shutdown','signout'`; `Get-PowerCommand $action` (pura, devolve `@{ File; Args }` ou `'suspend'`); `Invoke-PowerAction` loga `Energia: <ação> (menu)` e chama `$script:POWER_RUNNER` / `$script:SLEEP_RUNNER` (os testes trocam por gravadores).
- Linux (`launchTable`): `sleep`/`restart`/`shutdown` → `systemctl suspend|reboot|poweroff`; `signout`: i3 `i3-msg exit`, Cinnamon `cinnamon-session-quit --logout --no-prompt`; `terminal` → `i3-sensible-terminal`, `x-terminal-emulator`, `gnome-terminal`; `devmgmt` some no Linux.
- Modo Jogo: nada muda.

## 4. Passos
1. `power.ps1` + dot-source e desvio em `device.ps1`; `devmgmt` e `terminal` no `$LAUNCH` (formato `chave = 'valor'`, o `barra.test.ps1` lê por regex [V]).
2. `lib/power-menu.ts`: `POWER_ITEMS` (id, rótulo, ícone lucide, `confirm`, `platforms`) e pura `pressPowerItem(state, id, now)` → `{ state, run? }` (armar, expirar 4 s, executar).
3. `power-menu.tsx` no estilo do `tray-menu.tsx`: duas seções com separador, teclado (setas/Enter/Esc).
4. `dock-bar.tsx`: prop `onPowerMenu`; o ⊞ chama `onDesktop?.()` e `onPowerMenu()`, sem depender de `canTaskbar`. Dica: "botão direito: energia e atalhos".
5. `notch.tsx`: `powerMenuOpen` e card `powerMenu` igual ao `trayMenu`; `onRun` → `deviceActions.launch(id)` e fecha.
6. `launch.js`. 7. `CONTRATOS.md` (linha do `launch`).

## 5. Testes da executora (nunca desligar, reiniciar ou suspender de verdade)
- `energia.test.ps1`: `Get-PowerCommand` por alvo; desconhecido → `$null`; `Invoke-PowerAction` com runners trocados grava a chamada certa e **não** inicia processo (nenhum `shutdown.exe` no `Get-Process`); parse de `device.ps1` e `$LAUNCH`.
- Todos os `*.test.ps1` do host, `host-lint`, parser. Interface: armar/expirar/executar, Esc cancela, `devmgmt` some no Linux; build, lint, testes. Linux: `resolveLaunch` com `exists` falso e `spawnImpl` gravador.
- Preview slot 63, cena `energia-menu`: menu aberto, "Reiniciar?" armado, dock M e G, temas Padrão e Floresta.

## 6. Roteiro no notch real
1. Botão direito no ⊞: abre o menu, sem Win+X.
2. Bloquear, Gerenciador de Tarefas, Dispositivos, Terminal, Configurações abrem.
3. Reiniciar/Desligar/Sair: um clique só, esperar expirar, nada acontece.
4. Suspender (o Gustavo): `Kernel-Power` 42 mostra S3, não S4 (ou 506 no Modern Standby).
5. Reiniciar de verdade: o Gustavo, no fim.

## 7. Riscos
- `launch` acidental de `shutdown`: só o menu manda esses alvos (API e launcher não).
- Suspender em Modern Standby [S].
- Conflito de merge no bloco de cards do `notch.tsx`.

## 8. Decisões (pela recomendação)
1. Desligar completo (`/s`), sem inicialização rápida.
2. Bloquear/Suspender na busca `>`: não nesta fase.
