# Notch - host: janela transparente no topo da tela mostrando a interface React (ui\dist) num WebView2
# Rodar:   powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\notch2.ps1
# Opções:  -Dev       carrega do servidor do Vite (http://127.0.0.1:5173) em vez de ui\dist (rode "npm run dev" em notch2\ui)
#          -DevTools  abre o DevTools do WebView2 e libera o menu do botão direito
#          -Reinicio  usado pelo próprio notch ao se reiniciar (espera a instância anterior fechar)
#          -Reabrir   fecha o notch aberto (se houver) e abre de novo; usado pelo atalho "Notch" do Menu Iniciar
# Fechar:  botão direito no notch -> Fechar notch (ou o botão de desligar no painel aberto)
# Ajustes: botão direito -> Ajustes (seção "notch" do config.json em %LOCALAPPDATA%\gustavo-notch)
# Log:     %LOCALAPPDATA%\gustavo-notch\notch2.log
# Precisa: host\lib com as DLLs do WebView2 (rode host\baixar-webview2.ps1 uma vez)
param([switch]$Dev, [switch]$DevTools, [switch]$Reinicio, [switch]$Reabrir)

$VERSION  = '0.11.0'
$ROOT     = Split-Path $PSScriptRoot -Parent          # pasta notch2
$LIB      = Join-Path $PSScriptRoot 'lib'              # DLLs do WebView2 SDK
$DIST     = Join-Path $ROOT 'ui\dist'                  # interface buildada (npm run build)
$DATA     = $(if ($env:NOTCH_DATA_DIR) { $env:NOTCH_DATA_DIR } else { Join-Path $env:LOCALAPPDATA 'gustavo-notch' })   # NOTCH_DATA_DIR: pasta de dados dos testes
$LOG      = Join-Path $DATA 'notch2.log'
$WINDOW_W = 900   # largura máxima que o notch ocupa aberto (DIPs)
$WINDOW_H = 420   # altura máxima (DIPs)
$PS51     = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
$CONHOST  = "$env:WINDIR\System32\conhost.exe"         # "conhost --headless": roda PowerShell sem janela de terminal

New-Item -ItemType Directory -Force -Path $DATA | Out-Null
function Write-NotchLog($msg) { try { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $msg" | Add-Content -Path $LOG -Encoding UTF8 } catch {} }

# Uma instância só
# (reinício: espera até 15 s a anterior fechar; mutex abandonado = a anterior morreu, segue normal)
# (reabrir: grava reabrir.pedido, a aberta fecha sozinha; se não fechar em 15 s, está travada e é encerrada à força)
$REOPEN_FLAG = Join-Path $DATA 'reabrir.pedido'
$mutex = New-Object System.Threading.Mutex($false, 'Local\gustavo-notch2')
function Wait-NotchMutex([int]$waitMs) {
    try { $mutex.WaitOne($waitMs) } catch [System.Threading.AbandonedMutexException] { $true }
}
$owned = Wait-NotchMutex $(if ($Reinicio) { 15000 } else { 0 })
if (-not $owned -and $Reabrir) {
    Write-NotchLog 'Reabrir: pedindo para o notch aberto fechar'
    [IO.File]::WriteAllText($REOPEN_FLAG, '')
    $owned = Wait-NotchMutex 15000
    if (-not $owned) {
        Write-NotchLog 'Reabrir: o notch aberto não respondeu em 15 s; encerrando à força'
        Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
            Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -match '-File\s+"?[^"]*\\notch2\.ps1' } |
            ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
        $owned = Wait-NotchMutex 5000
    }
}
if (-not $owned) { Write-Host 'O Notch já está aberto.'; exit }
Remove-Item $REOPEN_FLAG -ErrorAction SilentlyContinue

if (-not (Test-Path (Join-Path $LIB 'Microsoft.Web.WebView2.Wpf.dll'))) {
    Write-Host 'Faltam as DLLs do WebView2. Rode: notch2\host\baixar-webview2.ps1' -ForegroundColor Red; exit 1
}
if (-not $Dev -and -not (Test-Path (Join-Path $DIST 'index.html'))) {
    Write-Host 'Interface não buildada. Rode: cd notch2\ui; npm run build' -ForegroundColor Red; exit 1
}

# Escala por tela (Per-Monitor V2): cada tela desenha na escala dela, sem o Windows esticar a janela (borrado, borda branca,
# WebView2 que para de desenhar em tela de escala diferente). Tem que vir antes do WPF carregar; o switch faz o WPF
# redimensionar a janela sozinho quando ela passa para uma tela de outra escala
[AppContext]::SetSwitch('Switch.System.Windows.DoNotScaleForDpiChanges', $false)
Add-Type -Name Dpi -Namespace Notch2Boot -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);'
$PER_MONITOR_DPI = try { [Notch2Boot.Dpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) } catch { $false }   # -4 = PER_MONITOR_AWARE_V2

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing, System.Runtime.WindowsRuntime
Add-Type -Path (Join-Path $LIB 'Microsoft.Web.WebView2.Core.dll')
Add-Type -Path (Join-Path $LIB 'Microsoft.Web.WebView2.Wpf.dll')
[Microsoft.Web.WebView2.Core.CoreWebView2Environment]::SetLoaderDllFolderPath($LIB)

# Funções do Windows usadas pela janela (P/Invoke):
# - DwmEnableBlurBehindWindow: deixa a janela transparente por pixel (alfa composto pelo DWM)
# - DwmSetWindowAttribute: tira cantos arredondados e borda que o Windows 11 põe nas janelas
# - Get/SetWindowLong: estilos "não rouba foco" e "fora do Alt+Tab"
# - CreateRectRgn/SetWindowRgn: limita a área que recebe cliques (fora dela os cliques atravessam)
# - CursorInside: posição do cursor (seguro para o "mouse saiu" que o WebView2 às vezes perde)
# - SHDefExtractIcon: ícone grande (256 px) do .exe de um app, para mídia sem capa
# - FindWindowContaining: acha a janela pelo título (ex.: VS Code do projeto)
# - FocusWindow: traz uma janela para frente sem piscar (todo clique do notch que traz janela, e o teclado do notch)
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'native.cs')))

. (Join-Path $PSScriptRoot 'cs-bundle.ps1')   # compila os .cs do host numa chamada só (a abertura ganha ~5 s); cada módulo se pula se o tipo já existe
. (Join-Path $PSScriptRoot 'region.ps1')   # área clicável em vários retângulos (Modo Dock: base e cartão)
. (Join-Path $PSScriptRoot 'window.ps1')   # janela WPF, WebView2, ponte com a interface, área clicável, painel aberto/fechado, teclado
# Capacidades e módulos vêm antes dos arquivos que os consultam ao carregar (agenda.ps1 e battery.ps1 já leem na carga)
. (Join-Path $PSScriptRoot 'capabilities.ps1')  # o que este host sabe fazer (mandado à interface no ready)
. (Join-Path $PSScriptRoot 'modules.ps1')       # Ajustes › Módulos: liga e desliga partes do notch (módulo ligado e capacidade existente)
. (Join-Path $PSScriptRoot 'media.ps1')   # mídia do Windows: capa, ícone, tocar/pausar
. (Join-Path $PSScriptRoot 'claude.ps1')   # Claude Code: sessões, pedidos de permissão, vigias em C#
. (Join-Path $PSScriptRoot 'claude-desktop.ps1')
. (Join-Path $PSScriptRoot 'device.ps1')   # controles do Note e sistema: brilho, rádios, GPU, modos, teclado
. (Join-Path $PSScriptRoot 'quick-settings.ps1')   # fileira da aba Note: modo avião, hotspot e projetar a tela
. (Join-Path $PSScriptRoot 'audio.ps1')   # tela Som: dispositivos, volume por app, teste de microfone, sons de aviso
. (Join-Path $PSScriptRoot 'network.ps1')   # tela Rede: cabo, Wi-Fi, ping

# Wi-Fi: buscar, conectar com senha e esquecer redes (wifi.ps1)
. (Join-Path $PSScriptRoot 'wifi.ps1')

# ---------- AGENDA ----------
# Várias agendas pelo link iCal (Google, Outlook, iCloud...) e "Entrar na call": tudo em agenda.ps1
. (Join-Path $PSScriptRoot 'agenda.ps1')
. (Join-Path $PSScriptRoot 'apps.ps1')   # aba Apps: Menu Iniciar, fixados, janelas abertas
. (Join-Path $PSScriptRoot 'file-search.ps1')   # aba Apps: busca de arquivos pelo índice do Windows (prefixo "/")
. (Join-Path $PSScriptRoot 'battery.ps1')   # bateria dos acessórios
. (Join-Path $PSScriptRoot 'bluetooth.ps1')
. (Join-Path $PSScriptRoot 'bluetooth-pair.ps1')   # procurar e parear aparelho novo (C# em winrt\, compilado sob demanda)
. (Join-Path $PSScriptRoot 'docker.ps1')
. (Join-Path $PSScriptRoot 'config.ps1')   # config.json do notch: ler e gravar uma seção
. (Join-Path $PSScriptRoot 'game.ps1')   # Modo Jogo: apps protegidos e configuração

# Segundo plano: o que abre com o Windows e o que está rodando (background.ps1)
. (Join-Path $PSScriptRoot 'background.ps1')
. (Join-Path $PSScriptRoot 'settings-extra.ps1')   # conversões puras de avisosUso e neko
. (Join-Path $PSScriptRoot 'settings.ps1')   # Ajustes do notch: tamanho, exibição, itens do notch fechado
. (Join-Path $PSScriptRoot 'placement.ps1')   # posição do notch: arrastar, ilha, voltar ao centro

# Modo Jogo ligou/desligou? App em tela cheia na frente? (chamado pelo StateWatch só quando muda)
$script:gameOn = $null
$script:fullscreen = $false
$script:fsParked = $false         # jogo que estava em tela cheia saiu pelo alt-tab e está minimizado (a reserva do dock espera ele voltar)
$script:displayKey = $null
$script:displayPending = $false   # telas mudaram durante a tela cheia: reinicia só depois que ela acabar
$script:displayKeyBase = $null    # telas de quando o notch abriu
$script:displayFromFs = $false    # o reinício veio de uma tela cheia que acabou (se as telas voltaram ao que eram, não precisa reiniciar)

# Telas mudaram (monitor ligado/desligado, arranjo, resolução): a janela do WebView2 não volta a desenhar e a escala fica velha.
# Espera 3 s sem mudança e reinicia o notch (nova instância com -Reinicio; esta fecha)
$displayTimer = New-Object System.Windows.Threading.DispatcherTimer
$displayTimer.Interval = [TimeSpan]::FromSeconds(3)
$displayTimer.Add_Tick({
    $displayTimer.Stop()
    # Jogo em tela cheia troca a resolução (ex.: CS2 em 4:3): reiniciar agora abriria uma janela nova na frente do jogo e tira ele da tela cheia
    if ($script:fullscreen) { $script:displayPending = $true; Write-NotchLog "Telas mudaram em tela cheia ($($script:displayKey)): reinício adiado até sair"; return }
    # O jogo só trocou a resolução e já devolveu: as telas são as mesmas de quando o notch abriu, então só confere a posição (sem os ~10 s de reinício)
    if ($script:displayFromFs) {
        $script:displayFromFs = $false
        if ($script:displayKey -eq $script:displayKeyBase) { Write-NotchLog "Telas voltaram ao que eram depois da tela cheia: sem reiniciar"; try { Restore-NotchPlace } catch { Write-NotchLog "Posição: $_" }; return }
    }
    Write-NotchLog "Telas mudaram ($($script:displayKey)): reiniciando"
    try {
        $cmd = "`"$CONHOST`" --headless `"$PS51`" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`" -Reinicio"
        [void](Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd })
        $win.Close()
    } catch { Write-NotchLog "Reinício: $_" }
})

function Update-ScreenState {
    try {
        $display = $script:stateWatch.DisplayKey
        if ($null -eq $script:displayKey) { $script:displayKey = $display; $script:displayKeyBase = $display }
        elseif ($display -ne $script:displayKey) { $script:displayKey = $display; $displayTimer.Stop(); $displayTimer.Start() }
        $on = $script:stateWatch.GameOn
        if ($on -ne $script:gameOn) {
            $gameWasOff = $script:gameOn   # o valor de antes: só desligado -> ligado avisa (o ready zera para $null: recarregar a interface não repete)
            $script:gameOn = $on; if ($on) { Clear-DockThumbs }; Send-ToUi @{ type = 'game'; on = $on }; Update-FpsNeed; Update-NotificationBadges
            if (Test-VpnGameStart $gameWasOff $on) { try { Send-VpnGameNotice } catch { Write-NotchLog "VPN (aviso do Modo Jogo): $($_.Exception.GetType().Name)" } }   # VPN ligada: o ping pode subir (vpn.ps1)
        }
        $parked = [bool]$script:stateWatch.Parked
        if ($parked -ne $script:fsParked) {
            $script:fsParked = $parked
            Write-NotchLog $(if ($parked) { 'Jogo minimizado: a reserva do dock espera ele voltar' } else { 'Jogo não está mais minimizado' })
        }
        $fs = $script:stateWatch.Fullscreen
        if ($fs -ne $script:fullscreen) {
            $script:fullscreen = $fs
            if ($fs) {
                Clear-DockThumbs                                              # o DWM não recorta pela região: miniatura sai antes
                Set-TaskbarGuardVisible $false                                # faixa da barra escondida some junto
                Update-FpsNeed
                Start-GameRun                                                 # mede o FPS do app em tela cheia (resumo ao sair)
            } else {
                Set-TaskbarGuardVisible $true
                Stop-GameRun
                if ($script:displayPending) { $script:displayPending = $false; $script:displayFromFs = $true; $displayTimer.Stop(); $displayTimer.Start() }   # reinício adiado
            }
            Update-NotificationBadges                                     # tela cheia: sem leitura nem selo; ao sair, volta a ler
            Write-NotchLog "Tela cheia: $fs"
        }
        if ($script:fullscreen) { Stop-RemotePower 'tela cheia' } elseif ($script:gameOn) { Stop-RemotePower 'Modo Jogo' 'celular' }   # energia: sem aviso visível, cancela; no Modo Jogo só a do celular, a do notch segue (remote.ps1)
        Update-FullscreenHide   # o notch some só se a tela cheia é na tela dele (monitors.ps1)
        Update-NotchSleep       # e dorme conforme o Modo Jogo e a tela cheia (sleep.ps1); a ordem importa: o Start-GameRun já marcou fsGame
        Sync-WinKey             # Modo Jogo ou tela cheia pausam a tecla Win (winkey.ps1)
        Sync-KeyOsd             # ... e o aviso das teclas de volume (osd-keys.ps1)
        Sync-MicKey             # ... e o atalho do mudo do microfone (mic.ps1)
        Sync-AskKeys            # ... e os atalhos do cartão do Claude (ask-keys.ps1)
        Sync-GameKey            # ... e o atalho do Modo Jogo (game-key.ps1)
        Sync-GameAsk            # ... e o cartão "Vai jogar?" (game-ask.ps1): FACEIT na frente, ou uma pausa que o tira
        Sync-UsageRefresh       # ... e a consulta do uso ao vivo (usage-refresh.ps1): mostra a pausa na hora
        Sync-Screenshots        # ... e o vigia da pasta de prints (screenshots.ps1): depois do Update-FullscreenHide, que decide o $script:notchFsHidden
        Sync-ProfileAuto        # ... e o perfil que troca sozinho (profiles-auto.ps1)
        Sync-VirtualDesktops    # ... e o controle das áreas de trabalho: só o número, sem setas (virtual-desktops.ps1)
    } catch { Write-NotchLog "Modo Jogo / tela cheia: $_" }
}

. (Join-Path $PSScriptRoot 'taskbar.ps1')   # barra do Windows: esconder (por modo), faixa de proteção e atalhos
. (Join-Path $PSScriptRoot 'monitors.ps1')  # telas: posição por tela, mover para outra tela, tela cheia por tela
. (Join-Path $PSScriptRoot 'dock.ps1')      # dock: janelas abertas, fixados, status e reserva de espaço na base
. (Join-Path $PSScriptRoot 'dock-thumbs.ps1')   # miniaturas ao vivo das janelas na prévia do dock (DWM)
. (Join-Path $PSScriptRoot 'dock-window.ps1')   # modo "Os dois": segunda janela (WebView2) para o dock; nos outros modos nem é criada
. (Join-Path $PSScriptRoot 'profiles.ps1')   # Perfis: conjuntos de ajustes que se trocam de uma vez (seção perfis do config.json)
. (Join-Path $PSScriptRoot 'profiles-auto.ps1')   # Perfis: trocar sozinho (Modo Jogo, monitor, rede)
. (Join-Path $PSScriptRoot 'settings-transfer.ps1')   # levar os ajustes para outro PC num arquivo
. (Join-Path $PSScriptRoot 'windows-view.ps1')   # visão de tarefas do notch (Win+Tab e botão do dock): grade de janelas
. (Join-Path $PSScriptRoot 'jumplist.ps1')   # Recentes no menu dos apps do dock (jump list do Windows)
. (Join-Path $PSScriptRoot 'browser-tabs.ps1')   # Abas do Opera GX na prévia do dock (UI Automation; só leitura e troca de aba)
. (Join-Path $PSScriptRoot 'notifications.ps1')   # selo de notificações pendentes por app no dock (banco da Central de Notificações)
. (Join-Path $PSScriptRoot 'notification-feed.ps1')   # seção "Windows" dos Avisos: as notificações pendentes com título e texto (só para a tela)
. (Join-Path $PSScriptRoot 'fps.ps1')   # medidor de FPS e resumo da partida
. (Join-Path $PSScriptRoot 'queue.ps1')   # fila de prompts
. (Join-Path $PSScriptRoot 'notes.ps1')   # notas rápidas (notas.json)
. (Join-Path $PSScriptRoot 'tasks.ps1')   # lista de hoje: tarefas e hábitos (tarefas.json)

# Destino por item e oferta do próximo item no hook Stop
. (Join-Path $PSScriptRoot 'queue-dispatch.ps1')
. (Join-Path $PSScriptRoot 'usage.ps1')    # uso da IA e status line do Claude Code
. (Join-Path $PSScriptRoot 'neko-skins.ps1')   # bichos e enfeites do Neko importados da pasta neko\
. (Join-Path $PSScriptRoot 'agents.ps1')   # subagentes do Claude Code
. (Join-Path $PSScriptRoot 'chat.ps1')     # aba Chat: claude -p sem ferramentas, resposta ao vivo e histórico
. (Join-Path $PSScriptRoot 'usage-refresh.ps1')   # uso ao vivo: o host pede o número ao claude -p /usage sozinho (depois do chat.ps1: usa a busca e o executor dele)
. (Join-Path $PSScriptRoot 'winkey.ps1')   # tecla Win: captura e atalhos que abrem partes do notch
. (Join-Path $PSScriptRoot 'osd-keys.ps1')   # teclas de volume e mudo: barra do notch no lugar do aviso do Windows
. (Join-Path $PSScriptRoot 'mic.ps1')   # mudo do microfone: atalho Ctrl+Alt+M (RegisterHotKey), aviso e chip "Mudo"
. (Join-Path $PSScriptRoot 'wallpaper.ps1')   # vidro fosco: papel de parede da tela do notch, pequeno e em memória (só com o Vidro ligado nos Ajustes)
. (Join-Path $PSScriptRoot 'ask-keys.ps1')   # atalhos do cartão do Claude: Ctrl+Alt+Enter permite, Ctrl+Alt+Backspace nega (a interface decide; usa o mic-key.cs)
. (Join-Path $PSScriptRoot 'game-key.ps1')   # atalho do Modo Jogo: Ctrl+Alt+J duas vezes liga (RegisterHotKey do mic-key.cs; só liga, nunca desliga)
. (Join-Path $PSScriptRoot 'game-ask.ps1')   # cartão "Vai jogar?": a janela da FACEIT vai para a frente com o Modo Jogo desligado (leitura do StateWatch; nunca liga sozinho)
. (Join-Path $PSScriptRoot 'windows-focus.ps1')   # Foco do Windows (só leitura): a interface silencia o notch enquanto ele está ligado
. (Join-Path $PSScriptRoot 'tray.ps1')     # bandeja do Windows: ícones e ações (Apps › Segundo plano)
. (Join-Path $PSScriptRoot 'system-icons.ps1')   # ícones do sistema: remover hardware com segurança e microfone/câmera em uso
. (Join-Path $PSScriptRoot 'virtual-desktops.ps1')   # áreas de trabalho virtuais: qual é a atual ("2/3") e trocar para a anterior ou a próxima (Ctrl+Win+seta)
. (Join-Path $PSScriptRoot 'integration.ps1')   # saúde da integração com o Claude Code (hooks, status line, terminal do VS Code)
. (Join-Path $PSScriptRoot 'maintenance.ps1')   # Ajustes › Sobre: versão, atualizar, reiniciar, log
. (Join-Path $PSScriptRoot 'work.ps1')          # aba Trabalho: tickets do workspace e adaptador da máquina
. (Join-Path $PSScriptRoot 'printer.ps1')       # Impressora 3D: OctoPrint (estado, avisos, esfriar)
. (Join-Path $PSScriptRoot 'phone.ps1')         # Celular: ponte local (node) e pareamento por QR
. (Join-Path $PSScriptRoot 'phone-mirror.ps1')  # Celular: espelho do notch (lotes para a ponte) e o que o celular faz nele (interface\)
. (Join-Path $PSScriptRoot 'phone-settings.ps1')  # Celular: ajustes do notch pelo celular (notchConfigPatch)
. (Join-Path $PSScriptRoot 'screenshots.ps1')   # Entradas: print novo vira cartão (vigia da pasta de prints; o envio ao celular usa o phone-transfer.ps1 abaixo, só na hora do clique)
. (Join-Path $PSScriptRoot 'phone-transfer.ps1')  # Celular: área de transferência (texto) entre o PC e o celular, só por botão (area\)
. (Join-Path $PSScriptRoot 'phone-inbox.ps1')   # Celular: link e arquivo mandados pelo celular (Compartilhar do Android)
. (Join-Path $PSScriptRoot 'tailscale.ps1')     # Tailscale: ligar e desligar pelo notch (CLI sem admin)
. (Join-Path $PSScriptRoot 'vpn.ps1')           # VPNs: ver o FortiClient, o OpenVPN e outros clientes, as conexões de cada um e quais estão ligadas (abre o app do FortiClient e liga/desliga o OpenVPN pelo OpenVPN GUI; só lê com a lista à mostra)
. (Join-Path $PSScriptRoot 'remote.ps1')        # Celular: abrir apps, fechar e forçar abertos, energia com contagem de 15 s (usado pela API local)
. (Join-Path $PSScriptRoot 'remote-apps.ps1')   # Celular: a lista certa dos abertos (janela, bandeja e segundo plano, agrupados por app)
. (Join-Path $PSScriptRoot 'shortcuts.ps1')     # Celular: atalhos (sequências de ações configuradas no PC; usado pela API local e pelos Ajustes)
. (Join-Path $PSScriptRoot 'screen-share.ps1')   # Celular: ver a tela do PC (tela.ativa, prazo, cortes; o capturador roda na ponte)
. (Join-Path $PSScriptRoot 'input-share.ps1')    # Celular: touchpad e teclado sem ver a tela (entrada.ativa, prazo, cortes; o injetor roda na ponte)
. (Join-Path $PSScriptRoot 'api.ps1')           # API local: comandos de fora (atalhos, KDE Connect, ponte do celular) por arquivo em api\pedidos
. (Join-Path $PSScriptRoot 'sleep.ps1')         # Sono em jogo, tela cheia e tela bloqueada ou apagada: pausa timers, esconde e suspende o WebView2 (wake/awake ao voltar)
# Sono sem resposta ao acordar duas vezes: reinicia o host como o displayTimer (a nova instância espera esta fechar)
$script:SleepRestart = {
    try {
        $cmd = "`"$CONHOST`" --headless `"$PS51`" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`" -Reinicio"
        [void](Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd })
        $win.Close()
    } catch { Write-NotchLog "Reinício (sono): $_" }
}

# Mensagens da interface (JSON): ready | bounds | ping | stats | panel | permission | focus | media | mediaFocus | peakWatch | quit
#                                deviceWatch | brightness | volume | volumeStep | mute | radio | gameMode | avell | powerMode | launch | kbLayout
#                                gameConfig | gameConfigSave | notchConfig | notchConfigSave | dragStart | dragEnd | resetPlace
#                                keyboard | queue | queueAdd | queuePaste | queueTarget | queueRemove | queueUp | queueUse | notes | noteSave | noteDelete | tasks | tasksSave | sound
#                                audioWatch | audioDefault | audioApp | micMute | micToggle | askKeys | soundTest | micTest | micRecord | netWatch | wifiConnect
#                                agenda | agendaAdd | agendaEdit | agendaRemove | agendaRefresh | meetingOpen | appsWatch | appIcons | appLaunch | windowFocus | appPin | appPinMove | appInfo | appAction | fileSearch | fileOpen
#                                (para a interface, appList e appInfo saem do apps.ps1)
#                                battery | taskbarKey | screenMove
#                                bgWatch | bgStartup | bgKill
#                                btWatch | btLink | btScan | btPair | btPairAnswer | btPairCancel | dockerCheck | dockerWatch | dockerAction | dockerLogs | dockerOpen
#                                quickWatch | quickAction | hotspotPassword (para a interface, quick e hotspotPassword saem do quick-settings.ps1)
#                                usageStatus | usageInstall | usageRefresh | dockerProject | nekoSkins | nekoSkinsFolder
#                                dockWindowOpened (a interface abriu a janela do dock em "Os dois"; para a interface, dockWindow { state } sai do dock-window.ps1)
#                                claudeHealth | claudeFix | vscodeTerminal | dockWatch | dockClick | dockLaunch | dockWindow | dockPin | dockPinMove | dockThumbs | windowsWatch | windowThumbs | windowAction | altTabAck | altTabPick | dockNotifWatch | dockNotifMap
#                                awake (para a interface, wake sai do sleep.ps1: acordar depois do sono)
#                                wallpaperWatch (vidro fosco: liga a leitura do papel de parede; para a interface, wallpaper e image saem do wallpaper.ps1)
#                                (para a interface, dockBadges { counts } e dockNotifList saem do notifications.ps1: notificações pendentes por app do dock e a lista "Notificações por app")
#                                notifFeedWatch | notifHide | notifOpen (para a interface, notifFeed sai do notification-feed.ps1: as notificações do Windows nos Avisos)
#                                wifiScan | wifiJoin | wifiForget | maintenance | shellAck | dockSlots | trayWatch | trayOpen | trayMenu | trayClose | trayKill | sysIcons | driveEject
#                                chat | chatSend | chatCancel | chatNew | chatOpen | chatDelete | chatCopy
#                                workWatch | workRefresh | workOpen | workCopy | workMark
#                                printerWatch | printerAction
#                                phoneWatch | phonePair | phoneForget | phoneClipSend | phoneInboxAct | phoneSendFile | phoneSendPick | phoneSendCancel (para a interface, phoneTransfer sai do phone-transfer.ps1: o texto mandado ao celular e o que chegou dele; phoneInbox sai do phone-inbox.ps1: link e arquivo do celular)
#                                tailscaleWatch | tailscaleSet (para a interface, tailscale sai do tailscale.ps1)
#                                vpnWatch | vpnOpenApp | vpnConnect | vpnDisconnect | vpnCancel (para a interface, vpn sai do vpn.ps1: as VPNs de cliente, as conexões de cada uma e quais estão ligadas)
#                                remotePowerCancel | powerAsk | powerNow (para a interface, remotePower sai do remote.ps1: contagem da energia, pedida pelo celular ou pelo próprio notch)
#                                inputShareStop (para a interface, inputShare sai do input-share.ps1: o aviso "Controle pelo celular")
#                                screenShareStop (para a interface, screenShare sai do screen-share.ps1: o aviso "Tela vista")
#                                profiles | profileApply | profileCreate | profileRename | profileDelete | profileRestore (para a interface, profiles sai do profiles.ps1)
#                                profileAutoAsk | profileAuto | settingsTransfer | settingsExport | settingsImportPick | settingsImportApply | settingsImportCancel | settingsImportUndo
#                                dockJump | dockJumpOpen (para a interface, dockJumpList sai do jumplist.ps1: os recentes de um app do dock)
#                                dockTabs | dockTabOpen (para a interface, dockTabsList sai do browser-tabs.ps1: as abas do navegador na prévia de um app do dock)
#                                virtualDesktopStep (para a interface, virtualDesktops sai do virtual-desktops.ps1: a área de trabalho atual, quantas existem e se a troca está pausada)
function Invoke-UiMessage($json, $eventArgs = $null) {   # $eventArgs: o evento do WebView2 (só phoneSendFile lê o AdditionalObjects dele; os outros tipos ignoram)
    try { $msg = $json | ConvertFrom-Json } catch { return }
    if (Test-ModuleBlocked ([string]$msg.type)) { return }   # módulo desligado nos Ajustes (modules.ps1)
    if ($msg.type -in $PHONE_WATCH_TYPES -and $msg.on -is [bool]) { $msg.on = Resolve-WatchFlag ([string]$msg.type) 'ui' $msg.on }   # vigia da interface + vigia do celular (phone-mirror.ps1): sem celular é o mesmo valor
    switch ($msg.type) {
        'ready'      { $script:uiReady = $true; $script:wakeAckOn = [bool]$msg.wakeAck; Set-WindowsWatch $false; Clear-DockThumbs; Clear-NotificationBadges; Reset-NotificationList; Send-ToUi @{ type = 'hello'; version = $VERSION; webview = $script:core.Environment.BrowserVersionString; dpi = $script:scale }; Send-WinKeyState -Force; Set-WinKeyDigitSlots 0; Sync-WinKey; Sync-KeyOsd; Sync-MicKey -Force; Stop-AskKeys; Sync-AskKeys -Force; Sync-GameKey; Sync-GameAsk; Stop-Screenshots; Sync-Screenshots -Force; Update-Claude -Force; Reset-MediaCache; Update-Media; $script:gameOn = $null; if ($script:stateWatch) { Update-ScreenState }; Send-NotchSettings; Send-Placement -Force; Send-Screens -Force; Send-PromptQueue; Send-Agenda; Send-Battery; Sync-TraySpy; Send-Capabilities; Sync-NotchModules -Force; Sync-Phone; Send-Phone -Force; Send-RemotePower; Start-Integration; Start-DockWatch; Start-NekoSkinsWatch; if (Test-SurfaceItemOn 'system') { Send-MiniSystem }; if (Test-MiniPowerNeeded) { Send-MiniPower } }
        'bounds'     { Set-HitRegion $msg.x $msg.y $msg.w $msg.h $msg.rects -Surface ([string]$msg.surface); Test-DockThumbsInRegion ([string]$msg.surface) }   # surface 'dock' = janela do dock (sem o campo: a principal)
        'ping'       { Send-ToUi @{ type = 'pong'; id = $msg.id } }
        'awake'      { Receive-UiAwake ([int]$msg.id) }   # o primeiro quadro depois do wake foi desenhado (sleep.ps1)
        'stats'      { $mem = Get-MemoryStats; Send-ToUi @{ type = 'stats'; hostMb = $mem.hostMb; webviewMb = $mem.webviewMb } }
        'panel'      { Set-PanelOpen ([bool]$msg.open) ([string]$msg.surface) }   # surface: em qual janela o painel está (o host confere o cursor só nela)
        'permission' { if (Test-DesktopRequest $msg.id) { Invoke-DesktopAnswer $msg } else { Send-PermissionAnswer $msg.id $msg.decision $msg.answers $msg.message $msg.free $msg.always }; Update-Claude -Force }
        'focus'      { if ([string]$msg.origin -eq 'desktop') { Show-ClaudeDesktop } else { Set-ProjectFocus $msg.project } }
        'media'      { Invoke-MediaAction $msg.id $msg.action $msg.position }   # position: só o seek (segundos)
        'peakWatch'  { Set-MediaPeak ([bool]$msg.on) ([string]$msg.surface) }   # medidor leve da música (audio.ps1); surface: a janela que pede
        'mediaFocus' { Set-MediaFocus $msg.id }
        'deviceWatch' { Set-DeviceWatch ([bool]$msg.on) }
        'audioWatch'  { Set-AudioWatch ([bool]$msg.on) }
        'netWatch'    { Set-NetWatch ([bool]$msg.on) }
        'wifiConnect' { Connect-Wifi ([string]$msg.name) }
        'agenda'        { Request-Agenda }
        'agendaAdd'     { Add-AgendaFromClipboard ([string]$msg.name) ([string]$msg.color) ([int]$msg.seq) }
        'agendaEdit'    { Edit-Agenda ([string]$msg.id) ([string]$msg.name) ([string]$msg.color) }
        'agendaRemove'  { Remove-Agenda ([string]$msg.id) }
        'agendaRefresh' { Start-AgendaFetch; Send-Agenda }
        'meetingOpen'   { Open-Meeting ([string]$msg.url) }
        'appsWatch'     { Set-AppsWatch ([bool]$msg.on) }
        { $_ -in 'fileSearch', 'fileOpen' } { Invoke-FileSearchAction $msg }
        'bgWatch'       { Set-BgWatch ([bool]$msg.on) }
        { $_ -in 'bgStartup', 'bgKill' } { Invoke-BgAction $msg }
        'battery'       { Request-Battery }
        { $_ -in 'appIcons', 'appLaunch', 'windowFocus', 'appPin', 'appPinMove', 'appInfo', 'appAction' } { Invoke-AppsAction $msg }
        { $_ -in 'btWatch', 'btLink' } { Invoke-BluetoothAction $msg }
        { $_ -in 'btScan', 'btPair', 'btPairAnswer', 'btPairCancel' } { Invoke-BluetoothPairAction $msg }
        { $_ -in 'usageStatus', 'usageInstall' } { Invoke-UsageAction $msg }
        'usageRefresh' { Invoke-UsageRefreshAction $msg }   # "Atualizar agora" (usage-refresh.ps1)
        { $_ -in 'nekoSkins', 'nekoSkinsFolder' } { Invoke-NekoSkinsAction $msg }
        { $_ -in 'dockerCheck', 'dockerWatch', 'dockerAction', 'dockerLogs', 'dockerOpen', 'dockerProject' } { Invoke-DockerAction $msg }
        { $_ -in 'claudeHealth', 'claudeFix', 'vscodeTerminal' } { Invoke-IntegrationAction $msg }
        { $_ -in 'dockWatch', 'dockClick', 'dockLaunch', 'dockWindow', 'dockPin', 'dockPinMove' } { Invoke-DockAction $msg }
        'dockThumbs' { Set-DockThumbs $msg -Surface ([string]$msg.surface) }
        'windowsWatch' { Set-WindowsWatch ([bool]$msg.on) }
        'windowThumbs' { Set-DockThumbs $msg -Source 'windows' -Surface ([string]$msg.surface) }
        'windowAction' { Invoke-WindowAction $msg }
        'altTabAck'    { Receive-AltTabAck }          # a faixa do Alt+Tab chegou à interface (windows-view.ps1)
        'altTabPick'   { Receive-AltTabPick $msg }    # clique num cartão da faixa do Alt+Tab
        { $_ -in 'dockNotifWatch', 'dockNotifMap' } { Invoke-NotificationMapAction $msg }
        { $_ -in 'notifFeedWatch', 'notifHide', 'notifOpen' } { Invoke-NotificationFeedAction $msg }
        { $_ -in 'wifiScan', 'wifiJoin', 'wifiForget' } { Invoke-WifiAction $msg }
        'maintenance' { Invoke-MaintenanceAction $msg }
        'shellAck'    { Receive-ShellAck ([string]$msg.part) }
        'dockSlots'   { Set-WinKeyDigitSlots ([int]$msg.visible) }
        { $_ -in 'trayWatch', 'trayOpen', 'trayMenu', 'trayClose', 'trayKill' } { Invoke-TrayAction $msg }
        { $_ -in 'sysIcons', 'driveEject' } { Invoke-SysIconsAction $msg }
        { $_ -in 'chat', 'chatSend', 'chatCancel', 'chatNew', 'chatOpen', 'chatDelete', 'chatCopy' } { Invoke-ChatAction $msg }
        { $_ -in 'workWatch', 'workRefresh', 'workOpen', 'workCopy', 'workMark' } { Invoke-WorkAction $msg }
        { $_ -in 'printerWatch', 'printerAction' } { Invoke-PrinterAction $msg }
        { $_ -in 'phoneWatch', 'phonePair', 'phoneForget' } { Invoke-PhoneAction $msg }
        'phoneClipSend' { Invoke-PhoneClipSend }
        'phoneInboxAct' { Invoke-PhoneInboxAction $msg }
        'phoneSendFile' { Invoke-PhoneSendFile $eventArgs }   # arquivo solto no notch (phone-transfer.ps1): o caminho vem do AdditionalObjects, nunca do JSON
        'phoneSendPick' { Invoke-PhoneSendPick }
        'phoneSendCancel' { Invoke-PhoneSendCancel }
        { $_ -in 'tailscaleWatch', 'tailscaleSet' } { Invoke-TailscaleAction $msg }
        'vpnWatch'    { Invoke-VpnAction $msg }
        'vpnOpenApp'  { Invoke-VpnAction $msg }   # abrir o app do FortiClient (vpn.ps1; só id de cliente ou conexão da última lista)
        { $_ -in 'vpnConnect', 'vpnDisconnect', 'vpnCancel' } { Invoke-VpnAction $msg }   # ligar, desligar ou cancelar um perfil do OpenVPN pelo OpenVPN GUI (vpn.ps1; só id da última lista)
        'dockWindowOpened' { Receive-DockWindowOpened ([bool]$msg.ok) }   # a página abriu a janela do dock (dock-window.ps1)
        'ready'       { Sync-DockWindow -Resend }   # página nova: a janela do dock (se o modo é "Os dois") avisa de novo que está pronta
        'ready'       { Reset-VpnWatch }   # interface recarregou: quem assinava a lista de VPNs sumiu (vpn.ps1)
        'screenShareStop' { Invoke-ScreenShareAction $msg }
        'inputShareStop' { Invoke-InputShareAction $msg }
        'ready'       { Reset-AltTab }   # interface recarregou: a faixa do Alt+Tab fecha e a espera da interface recomeça (windows-view.ps1)
        'ready'       { Send-InputShare -Force }   # idem, do input-share.ps1 (aviso "Controle pelo celular")
        'ready'       { Send-ScreenShare -Force }   # o switch roda todos os casos que combinam: este vem depois do 'ready' de cima (screen-share.ps1)
        { $_ -in 'dockJump', 'dockJumpOpen' } { Invoke-DockJumpAction $msg }
        { $_ -in 'dockTabs', 'dockTabOpen' } { Invoke-BrowserTabsAction $msg }
        'ready'       { Clear-BrowserTabs }   # interface recarregou: as abas guardadas somem (browser-tabs.ps1)
        'virtualDesktopStep' { Invoke-VirtualDesktopStep ([string]$msg.dir) }   # um passo de área de trabalho (virtual-desktops.ps1; o host confere bloqueio e ponta)
        'ready'       { Sync-VirtualDesktops; Send-VirtualDesktops -Force }   # a área de trabalho de agora (virtual-desktops.ps1)
        { $_ -in 'audioDefault', 'audioApp', 'micMute', 'soundTest', 'micTest', 'micRecord' } { Invoke-AudioAction $msg }
        'screenshotAct' { Invoke-ScreenshotAction $msg }   # cartão do print: copiar caminho, abrir ou mandar ao celular (screenshots.ps1)
        'askKeys'     { Invoke-AskKeysAction $msg }   # a interface diz qual pedido está na tela e se dá para permitir pelo teclado (ask-keys.ps1)
        'micToggle'   { Invoke-MicAction $msg }   # inverte o mudo do microfone (comando do launcher e chip "Mudo"; mic.ps1)
        'wallpaperWatch' { Set-WallpaperWatch ([bool]$msg.on) }   # vidro fosco: liga ou desliga a leitura do papel de parede (wallpaper.ps1)
        'ready'       { if ($script:wallpaperOn) { Set-WallpaperWatch $true } }   # interface recarregou: manda a imagem e a posição de novo; sem vidro ligado não faz nada (wallpaper.ps1)
        'gameConfig'  { Send-GameConfig }
        'gameConfigSave' { Save-GameConfig $msg; Send-GameConfig }
        'notchConfig'     { Send-NotchSettings }
        'notchConfigSave' { Save-NotchSettings $msg }
        'ready'       { Sync-WindowsFocus -Force }   # página nova: o Foco do Windows de agora (windows-focus.ps1)
        'ready'       { Send-Profiles }   # depois do notchConfig do 'ready' de cima (profiles.ps1)
        { $_ -in 'profiles', 'profileApply', 'profileCreate', 'profileRename', 'profileDelete', 'profileRestore' } { Invoke-ProfileAction $msg }
        { $_ -in 'profileAutoAsk', 'profileAuto' } { Invoke-ProfileAutoAction $msg }
        { $_ -in 'settingsTransfer', 'settingsExport', 'settingsImportPick', 'settingsImportApply', 'settingsImportCancel', 'settingsImportUndo' } { Invoke-SettingsTransferAction $msg }
        'dragStart'  { Start-NotchDrag }
        'dragEnd'    { Stop-NotchDrag }
        'resetPlace' { Reset-NotchPlace }
        'screenMove' { Move-NotchToScreen ([string]$msg.key) }
        'taskbarKey' { Invoke-TaskbarShortcut ([string]$msg.key) }
        'keyboard'    { Set-KeyboardMode ([bool]$msg.on) -Surface ([string]$msg.surface) }   # surface: qual janela aceita o foco
        'queue'       { Send-PromptQueue }
        'queueAdd'    { Add-PromptQueue ([string]$msg.text) ([string]$msg.session); Send-PromptQueue; Update-QueueDispatch }
        'queuePaste'  { Add-PromptQueueFromClipboard ([string]$msg.session); Send-PromptQueue; Update-QueueDispatch }
        'queueTarget' { Set-PromptQueueTarget ([string]$msg.id) ([string]$msg.session); Send-PromptQueue; Update-QueueDispatch }
        'queueRemove' { Remove-PromptQueue ([string]$msg.id); Send-PromptQueue; Update-QueueDispatch }
        'queueUp'     { Move-PromptQueueUp ([string]$msg.id); Send-PromptQueue; Update-QueueDispatch }
        'queueUse'    { Use-PromptQueue ([string]$msg.id) ([string]$msg.project) ([string]$msg.origin);Send-PromptQueue; Update-QueueDispatch }
        'notes'       { Send-Notes }   # notes.ps1: o texto nunca vai ao log
        'noteSave'    { Save-Note ([string]$msg.id) ([string]$msg.text) $msg.seq }
        'noteDelete'  { Remove-Note ([string]$msg.id) $msg.seq }
        'tasks'       { Send-Tasks }   # tasks.ps1: o texto nunca vai ao log
        'tasksSave'   { Save-Tasks $msg }
        'sound'       { Invoke-NotchSound ([string]$msg.kind) }
        { $_ -in 'brightness', 'volume', 'volumeStep', 'mute', 'radio', 'gameMode', 'avell', 'powerMode', 'launch', 'kbLayout' } { Invoke-DeviceAction $msg }
        { $_ -in 'quickWatch', 'quickAction', 'hotspotPassword' } { Invoke-QuickAction $msg }
        'remotePowerCancel' { Stop-RemotePower 'notch' }   # Cancelar no aviso de energia, de qualquer origem (remote.ps1)
        'powerAsk'  { [void](Start-RemotePower ([string]$msg.action) 'notch') }   # Reiniciar…, Desligar… e Sair… do menu do notch: contagem de 10 s (remote.ps1 valida a ação)
        'powerNow'  { [void](Invoke-PowerNow) }   # "Agora" no cartão da contagem do notch (a do celular é ignorada)
        'quit'       { Set-ClosedByUser; $win.Close() }   # fechado pelo menu: o vigia não reabre (maintenance.ps1)
    }
}

$wv.Add_CoreWebView2InitializationCompleted({
    param($source, $e)
    try {
        if (-not $e.IsSuccess) { Write-NotchLog "WebView2 não iniciou: $($e.InitializationException)"; $win.Close(); return }
        $script:core = $wv.CoreWebView2
        $st = $script:core.Settings
        $st.AreDevToolsEnabled = [bool]$DevTools
        $st.AreDefaultContextMenusEnabled = [bool]$DevTools
        $st.IsStatusBarEnabled = $false
        $st.IsZoomControlEnabled = $false
        $st.AreBrowserAcceleratorKeysEnabled = [bool]$DevTools
        $st.IsSwipeNavigationEnabled = $false
        $st.IsPasswordAutosaveEnabled = $false
        $st.IsGeneralAutofillEnabled = $false

        $script:core.add_WebMessageReceived({ param($s, $ev) Invoke-UiMessage $ev.WebMessageAsJson $ev })
        # window.open da página: só a janela do dock ("Os dois") abre; qualquer outra é negada (dock-window.ps1)
        $script:core.add_NewWindowRequested({ param($s, $ev) try { Invoke-NewWindowRequest $ev } catch { $ev.Handled = $true } })
        $script:core.add_ProcessFailed({ param($s, $ev) Write-NotchLog "Processo do WebView2 falhou: $($ev.ProcessFailedKind)"; $script:uiReady = $false; Set-WindowsWatch $false; Clear-DockThumbs; Clear-NotificationBadges; Stop-WinKey; Stop-KeyOsd; Stop-MicKey; Stop-AskKeys; Stop-GameKey; Stop-Screenshots; Stop-RemotePower 'interface caiu' })
        $script:core.add_ProcessFailed({ Stop-ScreenShare 'interface'; Stop-InputShare 'interface' })   # sem a interface não há aviso "Tela vista": corta a visão do celular

        if ($Dev) {
            $script:core.Navigate('http://127.0.0.1:5173/')
        } else {
            # Host virtual: serve ui\dist como https://notch.local (evita limitações de file://)
            $script:core.SetVirtualHostNameToFolderMapping('notch.local', $DIST, [Microsoft.Web.WebView2.Core.CoreWebView2HostResourceAccessKind]::Allow)
            $script:core.Navigate('https://notch.local/index.html')
        }
        if ($DevTools) { $script:core.OpenDevToolsWindow() }
        Write-NotchLog "Iniciado v$VERSION (WebView2 $($script:core.Environment.BrowserVersionString), escala $script:scale)"
    } catch { Write-NotchLog "Init WebView2: $_" }
})

$win.Add_Loaded({
    try { [void]$wv.EnsureCoreWebView2Async($null) } catch { Write-NotchLog "EnsureCoreWebView2Async: $_" }
    Start-Api   # API local (api.ps1): confere a pasta api\ e vigia api\pedidos; antes do ready, que manda a capacidade "api"
    # Vigias em C# (avisos entregues na thread da janela)
    try {
        Start-ClaudeWatchers   # modules.ps1
        $script:stateWatch  = New-Object Notch2.StateWatch($GAME_FLAG, $HEARTBEAT, $win.Dispatcher, [Action]{ Update-ScreenState })
        Initialize-GameAsk   # a FACEIT que já está na frente agora não pergunta (game-ask.ps1)
        # Longe do PC (sem teclado nem mouse): a vigia só avisa quando muda; o celular cria ou apaga o ausente.ativo (phone.ps1)
        $script:stateWatch.AwayChanged = [Action]{ try { Sync-PhoneAway } catch { Write-NotchLog "Celular (ausente): $($_.Exception.GetType().Name)" } }
        Start-SleepSignals   # tela bloqueada ou apagada: o desenho para (sleep.ps1, nível away)
        # Atalho "Notch" com -Reabrir: outra instância gravou reabrir.pedido e espera esta fechar
        $script:reopenWatch = New-Object Notch2.FolderWatch($DATA, 'reabrir.pedido', $false, $win.Dispatcher, [Action]{
            if ([IO.File]::Exists($REOPEN_FLAG)) { Write-NotchLog 'Reabrir: fechando para abrir de novo'; $win.Close() }
        })
    } catch { Write-NotchLog "Vigias: $_" }
    $claudeTimer.Start()
    $mediaTimer.Start()
    Start-QueueDispatch
    $script:modulesReady = $true
    Sync-NotchModules -Force   # desliga o que os Ajustes › Módulos deixaram desligado (modules.ps1)
})

# Ajustes do notch aplicados antes de a janela aparecer (tamanho certo desde o início)
$script:notchSettings = Get-NotchSettings
Initialize-Profiles   # perfis salvos (profiles.ps1)
Select-BootProfile    # o perfil certo para o monitor e a rede de agora, antes de desenhar (profiles-auto.ps1)
Use-NotchSettings
$win.Add_Closed({
    try { Remove-DockWindow } catch {}   # a janela do dock sai antes da principal
    try { Stop-SleepSignals } catch {}   # tela bloqueada ou apagada: desfaz os registros e fecha a janela de mensagens (sleep.ps1)
    try { Stop-AppsExtras } catch {}   # aba Apps: fila de ícones, vigias dos atalhos e timers (apps.ps1)
    try { Clear-DockThumbs } catch {}; try { Stop-NotificationWatch } catch {}; $displayTimer.Stop(); $wakeTimer.Stop(); $script:suspendCheck.Stop(); $claudeTimer.Stop(); $mediaTimer.Stop(); $deviceTimer.Stop(); $audioTimer.Stop(); $micTestTimer.Stop(); try { [Notch2.Sound.Tester]::StopMic() } catch {}; $netTimer.Stop(); $netSoon.Stop(); $agendaTimer.Stop(); $agendaPoll.Stop(); $appsTimer.Stop(); $batteryTimer.Stop(); $batteryPoll.Stop(); $bgTimer.Stop(); $bgPoll.Stop(); $bgCloseTimer.Stop(); $scriptWatch.Stop(); $trimTimer.Stop(); $miniSystemTimer.Stop(); $miniPowerTimer.Stop(); $dragTimer.Stop(); $screenFsTimer.Stop(); $fpsTimer.Stop(); $gameGpuTimer.Stop(); Stop-FpsMeter; Stop-BluetoothWatch; Stop-DockerWatch; Stop-DesktopQuestions; Stop-UsageWatch; Stop-NekoSkinsWatch; Stop-AgentsWatch; Stop-DockWatch; Stop-Integration; Stop-WinKey; Stop-KeyOsd; Stop-MicKey; Stop-AskKeys; Stop-GameKey; Stop-Screenshots; Stop-TrayWatch; Stop-Work; Stop-Printer; Stop-Phone; Stop-Tailscale; Stop-Vpn
    try { Stop-RemotePower 'notch fechando' } catch {}   # energia pedida pelo celular: a contagem nunca sobrevive ao notch (remote.ps1)
    try { Stop-ProfileAuto } catch {}   # perfis: para o que troca sozinho (profiles-auto.ps1)
    try { Stop-Api } catch {}   # API local: para o vigia e esvazia api\pedidos e api\respostas
    $chatPoll.Stop(); Stop-ChatTurn -Reason closed   # chat: o claude -p em andamento é encerrado (a pergunta fica com "cancelada")
    Restore-Taskbar 'notch fechado'; $taskbarPlace.Stop()   # barra do Windows volta como era
    foreach ($w in $script:claudeWatch, $script:limitWatch, $script:stateWatch, $script:reopenWatch) { if ($w) { try { $w.Dispose() } catch {} } }
    try { Stop-InputShare 'notch fechando' } catch {}   # entrada.ativa apagado: o injetor do celular para
    try { Stop-ScreenShare 'notch fechando' } catch {}   # tela.ativa apagado: o capturador do celular para
    Stop-QueueDispatch
    if ($script:gpuProc) { try { $script:gpuProc.Dispose() } catch {} }
    Remove-Item $HEARTBEAT -ErrorAction SilentlyContinue   # hook para de esperar clique e volta ao terminal
    try { $wv.Dispose() } catch {}
    $mutex.ReleaseMutex()
})

[void]$win.ShowDialog()
