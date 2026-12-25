# Fase AJ: host do notch em camadas

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> **Status: implementado (07/12/2026**, sessão `note-setup #1`; ver `LOG.md`). O texto abaixo é o plano original e fica como histórico. Base: main `99ef2f6`.

## 1. O que é e por quê

O `notch2.ps1` é o programa que abre a janela do notch e conversa com a interface. Hoje é um arquivo único de 2.259 linhas (128 KB, ~35 mil tokens) que mistura janela, mensagens da UI, estado e regras de cada recurso. A AJ corta em pedaços menores, um por assunto, **sem mudar nada do que o notch faz**. Para o Gustavo nada muda na tela. O ganho é de desenvolvimento:

- agentes leem um arquivo de ~150 linhas em vez de 2.259;
- duas fases em paralelo deixam de brigar pelo mesmo arquivo;
- erro fica mais fácil de localizar.

**Regra de ouro:** só mover. Nada de renomear, reformatar, "consertar de passagem", mudar comentário dentro do código movido ou trocar a ordem de carga (fora das exceções da seção 4, etapa 1b).

## 2. Mapa do estado atual (main `99ef2f6`)

### 2.1 Números
- `notch2.ps1`: 2.259 linhas, 98 funções, 20 timers, 67 variáveis `$script:` distintas, 12 `Add-Type` (3 com C# embutido grande), 18 cargas de módulo (`. (Join-Path $PSScriptRoot 'x.ps1')`).
- Já separados: 19 módulos `.ps1` (3.634 linhas) e 15 `.cs`. Todos os `.ps1` têm BOM e CRLF. Os `.cs` misturam BOM/sem BOM e CRLF/LF (funcionam).

### 2.2 Blocos do `notch2.ps1`

| Linhas | Bloco | O que faz |
| :--- | :--- | :--- |
| 1–26 | topo | `param`, `$VERSION`, `$ROOT`, `$LIB`, `$DIST`, `$DATA`, `$LOG`, `$WINDOW_W/H`, `$PS51`, `$CONHOST`, `Write-NotchLog` |
| 27–49 | instância única | mutex `Local\gustavo-notch2`, `-Reinicio`, `-Reabrir` (`reabrir.pedido`) |
| 51–68 | checagens e DLLs | DLLs do WebView2, `ui\dist`, DPI Per-Monitor V2, assemblies |
| 70–163 | C# `Notch2.Native` | P/Invoke de janela, foco, região, cursor, ícone, memória (`-MemberDefinition`) |
| 165–229 | JANELA | janela WPF, `SourceInitialized` (DWM, NOACTIVATE), `Set-HitRegion`, `DpiChanged` |
| 231–283 | WEBVIEW2 | `$wv`, `$props`, `Send-ToUi`, `Get-MemoryStats`, `$pointerTimer`, `$trimTimer`, `Set-PanelOpen` |
| 285–444 | MÍDIA | WinRT de mídia, `Wait-WinRt`, `Send-Image`, `Get-CoverKey`, `Get-IconKey`, `Update-Media`, `$mediaTimer` |
| 446–612 | CLAUDE CODE | `$CLAUDE`, `$REQUESTS`, `$ANSWERS`, `$LIMIT`, `$HEARTBEAT`, `Update-Claude`, `Send-PermissionAnswer`, `Set-ProjectFocus`; C# `FolderWatch`/`StateWatch` (519–602); `$claudeTimer`; carrega `claude-desktop.ps1` |
| 614–990 | CONTROLES E SISTEMA | C# `Notch2.Audio`/`Sys`/`KeyboardLayouts` (617–730), `Notch2.Power`, `$LAUNCH`, rádios, brilho, GPU, teclado, `Send-Controls`, `Send-System`, `$deviceTimer`, `Start-NoteScript`, `Invoke-DeviceAction` |
| 992–1096 | SOM | `audio.cs`, `Send-Audio`, teste de microfone, `Invoke-AudioAction` |
| 1098–1255 | REDE | `Get-NetLinks`, ping, redes, `Send-Network`, `$netTimer`, `Connect-Wifi`; carrega `wifi.ps1` |
| 1257–1259 | AGENDA | só carrega `agenda.ps1` |
| 1261–1407 | APPS | `apps.cs`, lista do Iniciar, ícones, fixados, janelas, `Invoke-AppsAction` |
| 1409–1458 | BATERIA | `battery.cs`, leitura em segundo plano (inicia **na carga**); carrega `bluetooth.ps1` e `docker.ps1` |
| 1460–1582 | MODO JOGO | `$CONFIG_FILE` e migração, `$PROTECTED`, `$BACKGROUND`, utilitários gerais de config (`Read-NoteConfig`, `ConvertTo-NoteJson`, `Save-NoteConfigSection`), `Send/Save-GameConfig`; carrega `background.ps1` |
| 1584–1666 | AJUSTES | carrega `settings-extra.ps1`; `$ZOOM`, `Get/Send-NotchSettings`, `Set-NotchZoom` |
| 1668–1792 | POSIÇÃO | constantes, `Move-NotchTo`, `Send-Placement`, `Restore-NotchPlace`, arrastar |
| 1794–1834 | ajustes (resto) | `Use-NotchSettings`, `Save-NotchSettings` |
| 1836–1845 | mini sistema | `$miniSystemTimer`, `Send-MiniSystem` |
| 1847–1889 | estado da tela | `$script:gameOn/fullscreen/displayKey`, `$displayTimer` (reinicia com **`$PSCommandPath`**), `Update-ScreenState` |
| 1891–1893 | cargas | `taskbar.ps1`, `monitors.ps1`, `dock.ps1` |
| 1895–2008 | FPS | `fps.cs`, anti-cheat (`Read-NoteConfig` **na carga**), medidor, resumo da partida |
| 2010–2022 | SOM (aviso) | `$SOUNDS`, `Invoke-NotchSound` |
| 2024–2045 | TECLADO | `Set-KeyboardMode` (tira e põe o NOACTIVATE) |
| 2047–2113 | FILA | `fila.json`, `*-PromptQueue` |
| 2115–2123 | cargas | `queue-dispatch`, `usage`, `agents`, `winkey`, `tray`, `capabilities`, `integration`, `maintenance` |
| 2125–2196 | roteador | `Invoke-UiMessage` (switch com ~90 tipos de mensagem) |
| 2198–2259 | ciclo de vida | init do WebView2, `Loaded` (vigias C#, timers), ajustes iniciais, `Closed` (para ~30 timers pelo nome), `ShowDialog` |

### 2.3 Módulos que já existem

| Arquivo | Linhas | Responsabilidade |
| :--- | ---: | :--- |
| `dock.ps1` (+`dock.cs`) | 497 | dock na base: janelas, fixados, status, reserva de espaço (AppBar) |
| `integration.ps1` | 330 | saúde da integração com o Claude Code |
| `agenda.ps1` | 270 | agendas iCal, avisos; **inicia timer e baixa na carga** |
| `maintenance.ps1` (+`git-head.ps1`) | 255 | Sobre, atualizar, reiniciar, log, vigia |
| `docker.ps1` (+`.cs`) | 231 | containers e compose; acrescenta `$LAUNCH.dockerDesktop` |
| `settings-extra.ps1` | 223 | conversões puras dos Ajustes |
| `tray.ps1` (+`.cs`) | 222 | bandeja |
| `usage.ps1` (+`claude-usage-cache.cs`) | 215 | uso da IA |
| `monitors.ps1` (+`.cs`) | 191 | telas, posição por tela |
| `wifi.ps1` (+`.cs`) | 189 | buscar/conectar/esquecer; acrescenta `$LAUNCH.location` |
| `background.ps1` (+`.cs`) | 175 | Segundo plano |
| `queue-dispatch.ps1` | 155 | fila direcionada por sessão |
| `taskbar.ps1` (+`.cs`) | 153 | esconder a barra, faixa |
| `winkey.ps1` (+`.cs`) | 151 | tecla Win |
| `agents.ps1` | 149 | subagentes do Claude Code |
| `bluetooth.ps1` (+`.cs`) | 107 | pareados; depende do `battery.cs`; acrescenta `$LAUNCH.bluetooth` |
| `claude-desktop.ps1` (+`.cs`) | 58 | perguntas do Claude Desktop |
| `git-head.ps1` | 54 | commit atual (também usado por `scripts\notch.ps1`) |
| `capabilities.ps1` | 9 | `Send-Capabilities` (casca; a AI preenche) |

### 2.4 Como os módulos se enxergam
Todo módulo é carregado com `.` (dot-source) no nível de cima do `notch2.ps1`, no **mesmo escopo de script**: `$script:x` e variáveis do topo são as mesmas, e funções/timers criados no módulo ficam visíveis (o `Closed` para `$agendaTimer` pelo nome). Os 19 módulos atuais provam que funciona.

**Estado compartilhado mais usado:** `$script:notchSettings` (~10 módulos); `$win`, `$wv`, `$script:core`, `$script:hwnd`, `$script:scale`, `$script:zoomFactor`; `$script:imageCache`; `$script:startApps/startAppIds/iconSources`; `$script:radios`; `$script:gpu`; `$script:gameOn` e `$script:fullscreen`; `$script:dragging`; `$script:monitor` ↔ `$script:dockReserve`; `$script:wifiScanError/wifiScanning`; constantes `$DATA`, `$ROOT`, `$VERSION`, `$PS51`, `$CONHOST`, `$GAME_FLAG`, `$HAS_AVELL`, `$CLAUDE`, `$REQUESTS`, `$HEARTBEAT`, `$ANTICHEATS`.

**Armadilhas escondidas**

1. **Ordem de carga importa:** FPS chama `Read-NoteConfig` na carga (config antes); mídia chama `Wait-WinRt` na carga; `wifi`, `bluetooth`, `docker` acrescentam chaves em `$LAUNCH` (controles antes); `bluetooth.cs` precisa do `battery.cs`; `dock.ps1` regrava `$APPS_MAX_PINNED = 24` depois do bloco APPS (16), então **hoje o limite real é 24 nos dois**.
2. **Efeitos na carga:** agenda (`Start-AgendaFetch` + timer), bateria (`Start-BatteryRead` + timer), mídia (pede o gerenciador WinRT).
3. **Utilitários gerais morando em blocos de recurso:** `Wait-WinRt`, `Get-IconKey`, `Send-Image` (mídia); `Get-NetLinks` (rede); `Test-Protected` (Modo Jogo); `Save-NoteConfigSection` (Modo Jogo); `Set-KeyboardMode` (teclado).
4. **Chamadas circulares** (só em execução, ok): controles ↔ rede; ajustes ↔ posição; monitors ↔ dock; usage ↔ integration; fila ↔ queue-dispatch.
5. **Listas que conhecem tudo:** `Set-PanelOpen` (timers de 5 módulos), `Closed` (~30 timers por nome), `ready` (~20 funções).
6. **`$PSCommandPath`** no `$displayTimer`. Em arquivo carregado com `.`, aponta para o módulo, não para o `notch2.ps1`. Por isso o estado da tela fica no `notch2.ps1`.
7. **Nomes que se escondem** (maiúsculas não contam): `$props`, `$data`×`$DATA`, `$version`×`$VERSION`, `$zoom`×`$ZOOM`, `$place`, `$cable`. Hoje são locais de função (inofensivo), mas viram bug se o código sair de dentro da função.
8. **COM:** o C# dos controles tem `[ComImport] class MMDeviceEnumerator` (CLSID `BCDE0395…`). `audio.cs`, `bluetooth.cs` e `dock.cs` criam pelo CLSID por causa disso. Não juntar esses C# nem criar outra classe com esse CLSID.

## 3. Arquitetura-alvo

### 3.1 Camadas (quem pode depender de quem; **não** é ordem de carga)

| Camada | Arquivos | Pode chamar |
| :--- | :--- | :--- |
| 0. Entrada | `notch2.ps1`: topo, instância única, DLLs, `Notch2.Native`, lista de carga, estado da tela, roteador, ciclo de vida | tudo (em execução) |
| 1. Janela e ponte | `window.ps1` | camada 0 |
| 2. Estado e ajustes | `config.ps1`, `settings-extra.ps1`, `settings.ps1`, `placement.ps1`, `monitors.ps1`, `taskbar.ps1` | 0, 1 |
| 3. Recursos | `media`, `claude` (+`claude-desktop`, `usage`, `agents`, `integration`), `device`, `audio`, `network` (+`wifi`), `agenda`, `apps`, `dock`, `tray`, `background`, `battery` (+`bluetooth`, `docker`), `game`, `fps`, `queue` (+`queue-dispatch`), `winkey`, `capabilities`, `maintenance` | 0, 1, 2 e outros recursos, só em execução |

### 3.2 Módulos novos

| Arquivo novo | Origem (linhas no `99ef2f6`) | Tam. | Mensagens da UI | Expõe |
| :--- | :--- | ---: | :--- | :--- |
| `window.ps1` | 165–283; move `Send-Image`, TECLADO | ~150 | `bounds`, `stats`, `panel`, `keyboard` | `$win`, `$wv`, `$script:core/hwnd/scale/zoomFactor`, `Send-ToUi`, `Send-Image`, `Set-HitRegion`, `Set-PanelOpen`, `Set-KeyboardMode` |
| `media.ps1` | 285–444 (sem `Send-Image`) | ~155 | `media`, `mediaFocus` | `Wait-WinRt`, `Get-IconKey`, `$script:imageCache`, `$mediaTimer` |
| `claude.ps1` | 446–610 | ~165 | `permission`, `focus` | `$CLAUDE`, `$REQUESTS`, `$ANSWERS`, `$LIMIT`, `$HEARTBEAT`, `FolderWatch`/`StateWatch`, `Update-Claude`, `$claudeTimer` |
| `device.ps1` | 614–990; move mini sistema | ~390 | `deviceWatch`, `brightness`, `volume`, `mute`, `radio`, `gameMode`, `avell`, `powerMode`, `launch`, `kbLayout` | `Notch2.Audio/Sys/KeyboardLayouts/Power`, `$LAUNCH`, `$GAME_FLAG`, `$HAS_AVELL`, `$SCRIPTS`, `Initialize-Radios`, `Update-Gpu`, `Send-Controls`, `$deviceTimer`, `$miniSystemTimer` |
| `audio.ps1` | 992–1096; move SOM de aviso | ~120 | `audioWatch`, `audioDefault`, `audioApp`, `micMute`, `soundTest`, `micTest`, `micRecord`, `sound` | `Set-MicTest`, `$audioTimer`, `$micTestTimer` |
| `network.ps1` | 1098–1252 | ~155 | `netWatch`, `wifiConnect` | `Get-NetLinks`, `Send-Network`, `$netTimer`, `$netSoon` |
| `apps.ps1` | 1261–1407 | ~147 | `appsWatch`, `appIcons`, `appLaunch`, `windowFocus`, `appPin` | `Update-StartApps`, `Get-AppIconKey`, `Get-PinnedApps`, `Get-ExeName`, `$APPS_MAX_PINNED` |
| `battery.ps1` | 1409–1455 | ~47 | `battery` | `Send-Battery`, `$batteryTimer`, `$batteryPoll` |
| `config.ps1` | 1464–1469 + funções 1489–1524 | ~45 | nenhuma | `$CONFIG_FILE`, `Read-NoteConfig`, `ConvertTo-NoteJson`, `Save-NoteConfigSection` |
| `game.ps1` | 1460–1463, 1471–1487, 1526–1579 | ~75 | `gameConfig`, `gameConfigSave` | `$PROTECTED`, `Test-Protected` |
| `settings.ps1` | 1584–1666 (sem carga do `settings-extra`) + 1794–1834 | ~125 | `notchConfig`, `notchConfigSave` | `$script:notchSettings`, `Get/Send/Use/Save-NotchSettings`, `Set-NotchZoom` |
| `placement.ps1` | 1668–1792 | ~125 | `dragStart`, `dragEnd`, `resetPlace` | `Move-NotchTo`, `Restore-NotchPlace`, `Send-Placement`, `Test-DockMode`, `$script:dragging` |
| `fps.ps1` | 1895–2008 | ~114 | nenhuma | `Update-FpsNeed`, `Start/Stop-GameRun`, `Stop-FpsMeter`, `$ANTICHEATS` |
| `queue.ps1` | 2047–2113 | ~67 | `queue`, `queueAdd`, `queuePaste`, `queueRemove`, `queueUp`, `queueUse` | `Get/Save/Send-PromptQueue` |

Nomes em kebab-case, ao lado do `.cs` de mesmo nome quando existe. O plano antigo do cérebro chamava `battery.ps1` de `accessories.ps1` e `game.ps1` não incluía a config; foram ajustados.

**O que fica no `notch2.ps1`:** topo (1–68), `Notch2.Native` (70–163), lista de carga, estado da tela (1847–1889), roteador (2125–2196), ciclo de vida (2198–2259). ~400 linhas (~310 depois da etapa C#).

### 3.3 Lista de carga final (ordem de hoje, achatada)

```
window → media → claude → claude-desktop → device → audio → network → wifi → agenda → apps
→ battery → bluetooth → docker → config → game → background → settings-extra → settings → placement
→ [estado da tela, no próprio notch2.ps1] → taskbar → monitors → dock → fps → queue → queue-dispatch
→ usage → agents → winkey → tray → capabilities → integration → maintenance
```

- Formato: `. (Join-Path $PSScriptRoot '<arquivo>.ps1')   # comentário curto`.
- Nenhum módulo carrega outro (só `maintenance → git-head`, já existente e compartilhado com `scripts\notch.ps1`).
- Pasta plana em `notch2\host\`. Nada muda de lugar nem de nome (`scripts\notch.ps1` usa caminhos fixos para `taskbar.cs` e `git-head.ps1`).

### 3.4 Convenções entre módulos
- **Cabeçalho** de todo módulo novo: `# Usa:`, `# Expõe:`, `# Mensagens:`.
- **Entradas públicas:** `Invoke-<X>Action $msg`, `Set-<X>Watch [bool]`, `Start-<X>`/`Stop-<X>`, `Send-<X>`. Nomes existentes não mudam.
- **Timers** no topo do módulo, `$<modulo>Timer` (o `Closed` e o `Set-PanelOpen` os param pelo nome).
- **Na carga**, o módulo só define constantes/estado inicial `$script:`, faz `Add-Type` do próprio `.cs`, cria timers e chama funções já carregadas. Exceções existentes (agenda, bateria, mídia, FPS) ficam como estão.

### 3.5 Armadilhas e como evitar
- A AJ **não cria variável nenhuma** (só linhas de carga e comentários). O lint barra o mesmo nome de topo em dois arquivos (exceção: `$APPS_MAX_PINNED`, com `apps` antes de `dock`).
- `$PSCommandPath` e `$MyInvocation` proibidos fora do `notch2.ps1` (lint).
- **Não virar `.psm1`** nem pôr o corpo do módulo dentro de função: módulo tem escopo próprio (`$script:core` deixaria de ser o mesmo) e dentro de função os nomes do item 7 passariam a esconder os globais.
- **BOM + fim de linha:** arquivos novos gravados por script com `UTF8Encoding($true)` e o mesmo fim de linha do `notch2.ps1` de onde o trecho saiu (repo em LF; Avell em CRLF); o lint confere BOM e que nenhum arquivo mistura fins de linha. Nada de `sed`/`node -e` com `\n`.
- **C# 5 e COM:** na etapa 1 o C# nem muda de lugar dentro do arquivo; na etapa 2 só o texto vai para `.cs`, idêntico, com o mesmo tipo de `Add-Type` e na mesma ordem. Nunca juntar `Notch2.Audio` com `audio.cs`.

## 4. Passos (um executor Sonnet, sessão `note-setup #1`, worktree do app)

**Regra:** nunca redigitar código. Toda fatia é cortada e colada por script (`split-host.ps1` no scratchpad) que acha início e fim **pelo texto da linha** (cabeçalho do bloco, `function X`), não pelo número. Depois de cada passo: parser, `host-lint.ps1`, `host-snapshot.ps1` antigo × novo, e `git diff > passo-NN.patch` no scratchpad (para achar o passo culpado).

### Etapa 0. Ferramentas
1. Criar `notch2\host\testes\host-lint.ps1` e `host-snapshot.ps1` (seção 5).
2. Rodar os dois no código **sem mudança**: lint passa; snapshot antigo × antigo idêntico. Se o lint acusar algo no código atual, o erro é da ferramenta.

### Etapa 1. Fatias (de baixo para cima)
3. `queue.ps1` (2047–2113)
4. `fps.ps1` (1895–2008)
5. `placement.ps1` (1668–1792)
6. `settings.ps1` (1584–1666); a carga do `settings-extra.ps1` sai para a lista logo antes
7. `config.ps1` + `game.ps1` (1460–1579); carga do `background.ps1` depois de `game`
8. `battery.ps1` (1409–1455)
9. `apps.ps1` (1261–1407)
10. `network.ps1` (1098–1252); `wifi.ps1` logo depois na lista
11. `audio.ps1` (992–1096)
12. `device.ps1` (614–990)
13. `claude.ps1` (446–610); `claude-desktop.ps1` logo depois
14. `media.ps1` (285–444)
15. `window.ps1` (165–283)

### Etapa 1b. Movimentos que o lint precisa liberar
16. Funções (só rodam quando chamadas, podem ir para qualquer lugar): `Send-Image` e `Set-KeyboardMode` → `window`; `Invoke-NotchSound` → `audio`; `Send-MiniSystem` → `device`; `Use-NotchSettings` e `Save-NotchSettings` → `settings`; `Read-NoteConfig`, `ConvertTo-NoteJson`, `Save-NoteConfigSection` → `config`.
17. Três instruções de topo que mudam de posição na carga (lista de exceções do teste de ordem, justificada no arquivo do teste; só literais e criação de timer, ninguém lê na carga): `$script:keyboardOn` e `$script:prevForeground` → fim do `window.ps1`; `$SOUNDS` → fim do `audio.ps1`; `$miniSystemTimer` (criação, `Interval`, `Add_Tick`) → fim do `device.ps1`.
18. Escrever os cabeçalhos `# Usa:` / `# Expõe:` / `# Mensagens:`.
19. Opcional: corrigir só comentários de cabeçalho dos módulos antigos que citam "do notch2.ps1" (ex.: `claude-desktop.ps1` linha 9, `wifi.ps1` linha 5).

### Etapa 2. C# para `.cs` (recomendada, mesma fase, depois da etapa 1 passar)
20. `Notch2.Native` → `native.cs` (`Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText(...))`, sem try/catch como hoje); `FolderWatch`/`StateWatch` → `watchers.cs` (`-ReferencedAssemblies WindowsBase -TypeDefinition`); `Audio`/`Sys`/`KeyboardLayouts` → `system.cs` (`-TypeDefinition`). `Notch2.Power` (4 linhas) fica embutido. Cada `Add-Type` continua no mesmo ponto.

### Etapa 3. Entrega
21. Relatório: tabela de arquivos (linhas antes/depois), saída final do lint e do snapshot, lista dos patches por passo, tabela "para onde foi cada função" (o snapshot gera).

**Paralelismo:** dentro da AJ, nada. Fora, só fases **apenas de interface** (`notch2\ui`). Nenhuma outra fase que toque `notch2\host` (inclui a AI e a refatoração de modos) pode rodar junto. Depois da junção, worktrees antigos precisam ser recriados a partir da main nova.

**Arquivos da fase**
- Cria: os 14 `.ps1` da seção 3.2; `native.cs`, `watchers.cs`, `system.cs` (etapa 2); `host-lint.ps1` e `host-snapshot.ps1` em `notch2\host\testes\`.
- Altera: `notch2\host\notch2.ps1` e, opcionalmente, comentários de cabeçalho dos módulos antigos.
- Não toca: `notch2\ui`, `notch\claude`, `scripts`, `LOG.md`, `NOTCH2.md`, `CLAUDE.md`, `README.md`.

**Contratos:** nenhum muda. Mensagens host ↔ UI, `config.json`, `fila.json`, `apps.json`, `barra.json`, arquivos do `hook.js`, mutex e marcadores (`reabrir.pedido`, `notch2.vivo`, `modo-jogo.ativo`) ficam iguais.

## 5. Teste de não-regressão

### 5.1 O executor roda sozinho (sem janela, sem mexer no notch real)
1. **Parser** (Windows PowerShell 5.1) em todos os `.ps1` de `notch2\host`: zero erros.
2. **`host-lint.ps1`** (permanente no repo) confere:
   - BOM em todo `.ps1` e nenhum arquivo com fins de linha misturados;
   - nenhuma função definida duas vezes;
   - nenhum nome de topo (sem diferenciar maiúsculas) atribuído em dois arquivos (exceção `APPS_MAX_PINNED`);
   - nenhum `$PSCommandPath`/`$MyInvocation` fora do `notch2.ps1`;
   - nenhum módulo carregando outro (exceção `git-head`);
   - **ordem de carga:** expande a lista e percorre as instruções de topo; fora de scriptblocks, toda função chamada e toda variável de topo lida já têm que existir. Pega "FPS antes da config" e "wifi antes do `$LAUNCH`";
   - imprime a sequência de `Add-Type` (igual à de hoje).
3. **Conservação de linhas:** o conjunto de linhas não vazias do `notch2.ps1` antigo = novo + arquivos novos, menos as linhas de carga e cabeçalho acrescentadas (na etapa 2, o texto C# conferido à parte).
4. **`host-snapshot.ps1 -Base <commit>`:** carga a seco do host antigo e do novo.
   - copia `notch2\host` do commit base (`git archive`) e do worktree para pastas temporárias; copia `lib\` da main;
   - na cópia, apaga do `notch2.ps1` o bloco de `# Uma instância só` até `Remove-Item $REOPEN_FLAG…` e tudo de `# Ajustes do notch aplicados` até o fim. **Nunca chama `ShowDialog`**, nada aparece na tela;
   - roda com `powershell.exe` 5.1 (limpar `PSModulePath` se vier do pwsh 7), com `-Dev`, `NOTCH_DATA_DIR` temporário e `NOTCH_CLAUDE_SETTINGS`, `NOTCH_CLAUDE_JSON`, `NOTCH_CLAUDE_DATA_DIR` apontando para caminhos inexistentes;
   - grava JSON com: funções (nome + SHA-256 do corpo normalizado), variáveis de script (tipo e valor resumido, timers com `Interval`/`IsEnabled`), tipos `Notch2.*` com assinatura pública, `$Error`, `notch2.log` sem horários, `Get-NotchSettings | ConvertTo-Json`;
   - compara antigo × novo: **tem que ser idêntico**. Efeitos reais: só leitura (HID das baterias, gerenciador de mídia, compilação em memória). A agenda não baixa nada.
5. Etapa 2: comparar o texto de cada `.cs` novo com o here-string original e a superfície de tipos.
6. `git diff --stat`: só `notch2\host\…`.

Sem build nem preview da interface (ela não muda).

### 5.2 Só o orquestrador (notch real, depois de juntar)
0. Na main: `git apply -3` do patch; lint e snapshot de novo contra o commit anterior.
1. **Antes de trocar**, medir o atual: CPU e RAM paradas 30 s depois de abrir (referência: host ~0,26% de um núcleo; ~64 MB no host e ~170 MB no WebView2) e tempo até "Iniciado" no `notch2.log`.
2. Avisar o Gustavo: "o notch vai fechar e reabrir em ~10 s".
3. **Smoke com stderr:** abrir com `-Reabrir` a partir do terminal, `PSModulePath` limpo, stderr e saída para arquivo no scratchpad. Não pode ter "(compilar)", "Init WebView2", "Vigias:", "não é reconhecido" ou "Exception".
4. **Passada por tudo:** fechado (hora, Neko, capinha); painel ao passar o mouse; Agora (card do Claude, mídia tocar/pausar/próxima); pedido de permissão simulado (JSON em `claude\pedidos`); Note (brilho, volume, mudo 2x, Som, Rede, Bluetooth, Docker, acessórios, teclado); Apps (busca, ícones, fixar/desafixar, focar janela); Segundo plano, Bandeja, Fila (add, subir, usar, remover), Agenda, Agentes, Uso; Ajustes (tamanho P↔M grava `config.json`, config do Modo Jogo); arrastar e "Voltar pro centro"; menu do botão direito; "Outra tela" (AOC); dock; Sobre (versão e commit); Recarregar; vídeo em tela cheia (some e volta); criar `modo-jogo.ativo` e apagar; Sobre › Reiniciar e atalho "Notch"; Fechar notch (a barra volta, se estava escondida).
5. Medir de novo CPU, RAM e tempo de abrir (diferença aceitável ~10%).
6. **Volta atrás** se quebrar: `git checkout <commit anterior> -- notch2/host` (apagar os arquivos novos) + `-Reabrir`; achar o passo culpado pelos `passo-NN.patch`.
7. Reabrir do jeito normal (conhost headless via `Invoke-CimMethod`), pedir o teste ao Gustavo e commitar.

**Teste do Gustavo:** usar normalmente; se algo sumir ou parar de atualizar, avisar com o horário. ThinkPad: `git pull` → `Notch.cmd` → 1.

## 6. Riscos

| Risco | Cobertura |
| :--- | :--- |
| Executor redigitar código e mudar um detalhe | corte por script; hash das funções; conservação de linhas |
| Ordem de carga (efeito na carga, `$LAUNCH`, config antes do FPS, `APPS_MAX_PINNED`) | mesma posição; lint de ordem; snapshot |
| `$PSCommandPath` mudar de arquivo | estado da tela fica no `notch2.ps1`; lint |
| Nome igual sem diferenciar maiúsculas | a AJ não cria variáveis; lint de duplicados |
| BOM/CRLF errado (acento quebra no 5.1) | gravação por script; lint |
| C# e COM (CLSID, C# 5) | etapa 1 não mexe; etapa 2 com texto idêntico e mesma ordem |
| Erro só em evento (timer, clique) que a carga a seco não roda | corpos idênticos no mesmo escopo; passada completa no notch real com stderr |
| Patch grande conflitar com trabalho em andamento | AJ sozinha no host; main limpa; worktrees recriados depois |
| Abrir mais devagar (mais arquivos) | medir antes e depois |
| `feature/ai` deixar de aplicar | tabela abaixo; a AI já está velha e precisaria de rebase de qualquer jeito |

**Para onde vão os trechos da `feature/ai` no `notch2.ps1`:** `Update-Media` → `media.ps1`; `Update-Claude` e `StateWatch.BeatOn` → `claude.ps1` (etapa 2: `watchers.cs`); `Start-BatteryRead` → `battery.ps1`; `Use-NotchSettings` (`Sync-NotchModules`) → `settings.ps1`; carga do `modules.ps1`, `Test-ModuleBlocked` e `ready` no roteador, `Loaded` (`Start-ClaudeWatchers`, `modulesReady`) → continuam no `notch2.ps1`. Os trechos da AI em `agenda`, `docker`, `queue-dispatch` e `capabilities` não são afetados.

## 7. Decisões em aberto (com recomendação)
1. **Fazer agora?** Recomendo sim: main limpa, nenhuma fase de host aberta, toda fase nova de host fica mais barata, não depende da AI. Custo: uma rodada de executor e ~20–30 min de teste do orquestrador (um reinício do notch).
2. **Antes ou depois da AI?** Antes. A AI está parada com base velha; com a AJ feita, os poucos pontos dela no host vão para arquivos pequenos e conhecidos. O mesmo vale para a refatoração de modos (`docs/refatoracao-modos-notch-dock.md`), que mexe no host.
3. **Etapa 2 (C# para `.cs`) junto?** Sim, depois da etapa 1 passar. Texto idêntico, risco baixo. Se apertar, fica para depois.
4. **Ferramentas no repo?** Sim: `host-lint.ps1` vira guarda permanente; `host-snapshot.ps1 -Base <commit>` serve a qualquer refatoração futura.
5. **`$APPS_MAX_PINNED` (24 nos dois, por acidente de ordem):** não mexer na AJ. Mudar para 16 na aba Apps e 24 no dock seria outra tarefa, com mudança de comportamento.

## 8. Fora de escopo
- Mudar qualquer comportamento, mensagem, config ou texto da UI; corrigir bugs achados; renomear funções ou variáveis; reformatar.
- Registro de ciclo de vida (`Register-NotchModule` com `OnReady`/`OnClosed`/`OnPanelClosed`) e roteador por tabela. Próximo passo possível, com risco próprio (o `switch` do PowerShell roda todos os casos que batem; uma tabela roda só o primeiro).
- Reordenar a carga por camada, subpastas, `.psm1`.
- Tirar os utilitários compartilhados (`Wait-WinRt`, `Get-IconKey`, `Get-NetLinks`, `Test-Protected`) dos blocos de recurso, além dos movimentos da etapa 1b.
- Qualquer coisa da AI (capacidades, módulos liga/desliga, contratos, Linux).
- Interface (`notch2\ui`), `hook.js`, `scripts\*`.

## Perguntas para o Gustavo
1. Pode fazer a AJ agora? Nada muda do que você vê; o notch fecha e reabre uma vez no teste.
2. Posso commitar depois do meu teste no notch real, sem esperar o seu, deixando o roteiro para você conferir no uso normal?
3. A branch `feature/ai` fica guardada para retomar depois da AJ (recomendado) ou pode apagar?
