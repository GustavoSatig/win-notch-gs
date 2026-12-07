# Usa:       Read-NoteConfig (config.ps1); conversões de settings-extra.ps1; Add-NotchScreens e Save-NotchSection (monitors.ps1); Restore-NotchPlace (placement.ps1);
#            Update-FpsNeed (fps.ps1); Sync-TaskbarHidden (taskbar.ps1); Sync-WinKey (winkey.ps1); Sync-Watchdog (maintenance.ps1); Update-QueueDispatch (queue-dispatch.ps1);
#            $win, $wv, $script:zoomFactor, Send-ToUi (window.ps1); $miniSystemTimer (device.ps1); $WINDOW_W, $WINDOW_H (notch2.ps1)
# Expõe:     $script:notchSettings (aqui só começa $null: o notch2.ps1 grava o valor real no ciclo de vida), $ZOOM, Get/Send/Use/Save-NotchSettings, Set-NotchZoom
# Mensagens: notchConfig, notchConfigSave
# ---------- AJUSTES DO NOTCH ----------
# Seção "notch" do config.json: tamanho (P/M/G), exibição (fixo/dinamico), o que aparece no notch fechado, avisos de uso da IA e Neko

$ZOOM = @{ P = 0.85; M = 1.0; G = 1.15 }
$CLOSED_ITEMS = 'mascote', 'hora', 'segundos', 'musica', 'limite', 'sistema', 'fila', 'fps', 'uso', 'agentes'
$CLOSED_UI = @{ mascote = 'mascot'; hora = 'time'; segundos = 'seconds'; musica = 'media'; limite = 'limit'; sistema = 'system'; fila = 'queue'; fps = 'fps'; uso = 'usage'; agentes = 'agents' }
$FOCUS_MINUTES = 25, 50   # durações do timer de foco
$script:notchSettings = $null

# Lê a seção (com padrões para o que faltar)
function Get-NotchSettings {
    $cfg = (Read-NoteConfig).notch
    $size = if ($cfg.tamanho -in $ZOOM.Keys) { [string]$cfg.tamanho } else { 'M' }
    $display = if ($cfg.exibicao -eq 'dinamico') { 'dinamico' } else { 'fixo' }
    $closed = [ordered]@{}
    foreach ($k in $CLOSED_ITEMS) {
        $v = $cfg.fechado.$k
        $closed[$k] = if ($null -eq $v) { $k -ne 'sistema' } else { [bool]$v }   # padrão: tudo ligado menos o sistema
    }
    $s = [ordered]@{
        tamanho  = $size
        exibicao = $display
        fechado  = $closed
        som      = $(if ($null -eq $cfg.som) { $true } else { [bool]$cfg.som })   # som quando o Claude termina ou pede algo
        foco     = $(if ([int]$cfg.foco -in $FOCUS_MINUTES) { [int]$cfg.foco } else { 25 })   # minutos do timer de foco
        esconderBarra = [bool]$cfg.esconderBarra   # esconde a barra do Windows enquanto o notch está aberto (padrão: desligado)
        desktopClique = [bool]$cfg.desktopClique   # responder a pergunta do Claude Desktop clicando no app (padrão: desligado)
        reunioes = $(if ($null -eq $cfg.reunioes) { $true } else { [bool]$cfg.reunioes })   # aviso 10 e 2 min antes dos eventos da agenda
        filaAuto = $(if ($null -eq $cfg.filaAuto) { $true } else { [bool]$cfg.filaAuto })   # hook Stop pergunta se roda o próximo item da sessão
        avisosUso = ConvertTo-UsageAlerts $cfg.avisosUso   # avisos do uso da IA: ligado e níveis (%)
        neko     = ConvertTo-NekoSettings $cfg.neko        # brilho geral e, por humor: ligado, cor e brilho
        abrirPainel = ConvertTo-OpenPanel $cfg.abrirPainel # 'passar' (ao parar o mouse) ou 'clicar'
        dock     = ConvertTo-DockSettings $cfg.dock        # dock: apps, abertos, reservar espaço, status, data e onde
        teclaWin = ConvertTo-WinKeySettings $cfg.teclaWin  # tecla Win: ligada (padrão: não) e quais atalhos
        modulos  = ConvertTo-ModuleSettings $cfg.modulos   # partes do notch ligadas
    }
    # posicao: centro x e topo em fração da tela (0 a 1: vale em qualquer monitor) e se é ilha flutuante; sem ela = centralizado no topo
    $p = $cfg.posicao
    if ($p -and $p.x -is [ValueType] -and $p.y -is [ValueType] -and [double]$p.x -le 1 -and [double]$p.y -le 1) {
        $s.posicao = [ordered]@{ x = [double]$p.x; y = [double]$p.y; flutuante = [bool]$p.flutuante }
    }
    Add-NotchScreens $s $cfg   # posição por tela (monitors.ps1)
    $s
}

# Manda para a interface (nomes em inglês do lado dela)
function Send-NotchSettings {
    $s = $script:notchSettings
    $c = $s.fechado
    Send-ToUi @{
        type    = 'notchConfig'
        size    = $s.tamanho
        display = $(if ($s.exibicao -eq 'dinamico') { 'dynamic' } else { 'fixed' })
        closed  = $(
            $ui = @{}
            foreach ($k in $CLOSED_ITEMS) { $ui[$CLOSED_UI[$k]] = $c[$k] }
            $ui
        )
        sound        = [bool]$s.som
        focusMinutes = [int]$s.foco
        hideTaskbar  = [bool]$s.esconderBarra
        desktopClick = [bool]$s.desktopClique
        meetingAlerts = [bool]$s.reunioes
        autoQueue    = [bool]$s.filaAuto
        usageAlerts  = ConvertTo-UiUsageAlerts $s.avisosUso
        neko         = ConvertTo-UiNeko $s.neko
        openPanel    = ConvertTo-UiOpenPanel $s.abrirPainel
        dock         = ConvertTo-UiDock $s.dock
        winKey       = ConvertTo-UiWinKey $s.teclaWin
        modules      = ConvertTo-UiModules $s.modulos
    }
}

# Tamanho: zoom do WebView2 e janela proporcional (o painel aberto continua cabendo), no lugar salvo
function Set-NotchZoom([string]$size) {
    $z = $ZOOM[$size]
    if (-not $z) { $z = 1.0 }
    $script:zoomFactor = $z
    $win.Width = $WINDOW_W * $z
    $win.Height = $WINDOW_H * $z
    Restore-NotchPlace
    try { $wv.ZoomFactor = $z } catch { Write-NotchLog "Zoom: $_" }
}

# Aplica tudo: zoom e o leitor de CPU/RAM para o notch fechado
function Use-NotchSettings {
    Set-NotchZoom $script:notchSettings.tamanho
    if ($script:notchSettings.fechado.sistema) { [void][Notch2.Sys]::CpuPercent(); $miniSystemTimer.Start() } else { $miniSystemTimer.Stop() }
    Update-FpsNeed
    Sync-TaskbarHidden
    Sync-WinKey     # liga/desliga a captura da tecla Win conforme os Ajustes (winkey.ps1)
    Sync-Watchdog   # vigia que reabre o notch se cair com a barra escondida (maintenance.ps1)
    Sync-NotchModules   # liga e desliga os módulos que mudaram (modules.ps1)
}

# Salva o que veio da interface (só valores conhecidos)
function Save-NotchSettings($msg) {
    $closed = [ordered]@{}
    foreach ($k in $CLOSED_ITEMS) { $closed[$k] = [bool]$msg.closed.($CLOSED_UI[$k]) }
    $place = $script:notchSettings.posicao   # a posição não vem da interface: mantém a salva
    $screenPlaces = $script:notchSettings.telas; $screenKey = $script:notchSettings.tela
    $script:notchSettings = [ordered]@{
        tamanho  = $(if ([string]$msg.size -in $ZOOM.Keys) { [string]$msg.size } else { 'M' })
        exibicao = $(if ($msg.display -eq 'dynamic') { 'dinamico' } else { 'fixo' })
        fechado  = $closed
        som      = [bool]$msg.sound
        foco     = $(if ([int]$msg.focusMinutes -in $FOCUS_MINUTES) { [int]$msg.focusMinutes } else { 25 })
        esconderBarra = [bool]$msg.hideTaskbar
        desktopClique = [bool]$msg.desktopClick
        reunioes = [bool]$msg.meetingAlerts
        filaAuto = [bool]$msg.autoQueue
        avisosUso = ConvertFrom-UiUsageAlerts $msg
        neko     = ConvertFrom-UiNeko $msg
        abrirPainel = ConvertFrom-UiOpenPanel $msg
        dock     = ConvertFrom-UiDock $msg
        teclaWin = ConvertFrom-UiWinKey $msg
        modulos  = ConvertFrom-UiModules $msg
    }
    if ($place) { $script:notchSettings.posicao = $place }
    if ($screenPlaces) { $script:notchSettings.telas = $screenPlaces }
    if ($screenKey) { $script:notchSettings.tela = $screenKey }
    Save-NotchSection
    Use-NotchSettings
    Send-NotchSettings
    Update-QueueDispatch   # oferecer a fila ligou/desligou
}
