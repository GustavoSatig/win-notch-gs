# ---------- VISÃO DE TAREFAS DO NOTCH ----------
# Win+Tab (e o botão "Visão de tarefas" do dock) abrem no notch uma grade com as janelas abertas: miniatura ao vivo, ícone, título, busca e fechar.
# - A lista vem do mesmo lugar do dock (Get-DockWindowList, Alt+Tab do Windows, mais recente primeiro); nome e ícone do app saem do .exe (ou do AUMID, nos apps da Store).
# - Só observa enquanto a visão está aberta (a interface manda windowsWatch on/off): usa os avisos do shell do dock (Receive-DockEvent) e, sem eles, confere de 2 em 2 s.
# - Bloqueada com anti-cheat aberto, no Modo Jogo e com app em tela cheia (a lista abre um handle limitado em cada processo): responde available = false e o motivo.
# - Privacidade: o título da janela só vai para a tela (nunca para o log); o log diz só quantas janelas há. Nenhum pixel passa pelo host (miniatura do DWM, dock-thumbs.ps1).
# Mensagens da interface:   windowsWatch { on }                    liga e desliga a observação
#                           windowThumbs { items: { id, x, y, w, h }[] }   caixas das miniaturas em px de CSS (máx. 8; [] tira todas) -> Set-DockThumbs -Source windows
#                           windowAction { id, action: 'focus' | 'close' | 'minimize' }   só vale com id da última lista
# Mensagens para a interface: windowsView { items: [{ id, title, app, icon, minimized, screen }], available, reason? }   (reason: 'anticheat' | 'game' | 'fullscreen')
#                             windowThumbsShown { ids }            (dock-thumbs.ps1)
# Usa:   Get-DockWindowList, Set-DockWindowFocus, Close-DockWindow, Set-DockWindowMinimized, Test-DockFrameHost, Test-DockOwnFlash (dock.ps1), Get-ExeName, Get-AppIconKey (apps.ps1),
#        Test-WinKeyAnticheat (winkey.ps1), Set-KeyboardMode, Send-ToUi, Write-NotchLog, $script:gameOn, $script:fullscreen, tipo Notch2.Monitors.Displays (monitors.cs)
# Expõe: Test-WindowsViewAvailable, Get-WindowsViewBlock, ConvertTo-WindowsViewItems, Set-WindowsWatch, Invoke-WindowAction, Update-WindowsView, $script:windowsViewOn, $script:windowViewIds

$WINDOWS_VIEW_MAX     = 48                                   # janelas na lista (a interface mostra 8 por página)
$WINDOWS_VIEW_TITLE   = 120                                  # caracteres do título que vão para a interface
$WINDOWS_VIEW_ACTIONS = 'focus', 'minimize', 'close'
$WINDOWS_VIEW_DEBOUNCE_MS = 200                              # junta rajadas de avisos do shell numa leitura só

$script:windowsViewOn  = $false   # visão aberta: observando as janelas
$script:windowViewIds  = @{}      # id das janelas da última lista (só elas recebem ação ou miniatura)
$script:windowViewSig  = ''       # assinatura da última lista mandada

# A visão de tarefas existe nesta máquina? (lista de janelas e identidade dos apps compilados)
function Test-WindowsViewAvailable {
    [bool]('Notch2.Apps.Windows' -as [type]) -and [bool]('Notch2.Dock.Identity' -as [type])
}

# Por que a visão não pode abrir agora: 'anticheat' | 'game' | 'fullscreen' | $null (função pura)
function Get-WindowsViewBlock([bool]$anticheat, [bool]$game, [bool]$fullscreen) {
    if ($anticheat) { return 'anticheat' }
    if ($game) { return 'game' }
    if ($fullscreen) { return 'fullscreen' }
    $null
}

# "Tela N" da janela, só com 2 ou mais telas (função pura).
#   $monitor: handle da tela da janela; $handles: handles das telas na ordem da esquerda para a direita
function Get-WindowScreenLabel([long]$monitor, $handles) {
    $list = @($handles)
    if ($list.Count -lt 2) { return $null }
    for ($i = 0; $i -lt $list.Count; $i++) { if ([long]$list[$i] -eq $monitor) { return "Tela $($i + 1)" } }
    $null
}

# Janelas do Dock (Get-DockWindowList) -> itens da visão, na mesma ordem (a mais recente primeiro) (função quase pura: só pede nome e ícone)
#   $wins: @{ id; title; exe; path; aumid; minimized } | $monitors: id da janela -> handle da tela (ou vazio) | $handles: handles das telas | $max: limite
function ConvertTo-WindowsViewItems($wins, $monitors, $handles, [int]$max) {
    $out = New-Object System.Collections.Generic.List[object]
    foreach ($w in @($wins)) {
        if ($out.Count -ge $max) { break }
        $frame = Test-DockFrameHost ([string]$w.exe)
        $title = [string]$w.title
        $app = ''
        $icon = $null
        if ($frame) {
            $app = $title   # app da Store: o ApplicationFrameHost não diz qual é; o AUMID dá o ícone
            if ($w.aumid) { $icon = Get-AppIconKey "shell:AppsFolder\$($w.aumid)" }
        } elseif ($w.path) {
            $app = Get-ExeName ([string]$w.path)
            $icon = Get-AppIconKey ([string]$w.path)
        }
        if (-not $app) { $app = $title }
        if ($title.Length -gt $WINDOWS_VIEW_TITLE) { $title = $title.Substring(0, $WINDOWS_VIEW_TITLE) }
        if ($app.Length -gt $WINDOWS_VIEW_TITLE) { $app = $app.Substring(0, $WINDOWS_VIEW_TITLE) }
        $screen = $null
        if ($monitors -and $monitors.ContainsKey([string]$w.id)) { $screen = Get-WindowScreenLabel ([long]$monitors[[string]$w.id]) $handles }
        $out.Add(@{ id = [string]$w.id; title = $title; app = [string]$app; icon = $icon; minimized = [bool]$w.minimized; screen = $screen })
    }
    $out.ToArray()
}

# Tela de cada janela (id -> handle) e os handles das telas, da esquerda para a direita; sem o tipo, nada (sem etiqueta de tela)
function Get-WindowsViewScreens($wins) {
    $monitors = @{}
    $handles = @()
    try {
        $handles = @([Notch2.Monitors.Displays]::List() | ForEach-Object { [long]$_.Handle })
        if ($handles.Count -ge 2) { foreach ($w in @($wins)) { $monitors[[string]$w.id] = [Notch2.Monitors.Displays]::OfWindow([IntPtr][long]$w.id) } }
    } catch { $handles = @() }
    @{ monitors = $monitors; handles = $handles }
}

# Motivo de bloqueio agora ($null = pode listar)
function Get-WindowsViewBlockNow {
    Get-WindowsViewBlock ([bool](Test-WinKeyAnticheat)) ([bool]$script:gameOn) ([bool]$script:fullscreen)
}

# Lê as janelas e manda a lista à interface (só quando muda; -Force manda de novo)
function Update-WindowsView([switch]$Force) {
    if (-not $script:windowsViewOn) { return }
    try {
        $block = Get-WindowsViewBlockNow
        if ($block) {
            $script:windowViewIds = @{}
            $sig = "blocked|$block"
            if (-not $Force -and $sig -eq $script:windowViewSig) { return }
            $script:windowViewSig = $sig
            Send-ToUi @{ type = 'windowsView'; items = @(); available = $false; reason = $block }
            return
        }
        $wins = @(Get-DockWindowList)
        $screens = Get-WindowsViewScreens $wins
        $items = @(ConvertTo-WindowsViewItems $wins $screens.monitors $screens.handles $WINDOWS_VIEW_MAX)
        $script:windowViewIds = @{}
        foreach ($it in $items) { $script:windowViewIds[$it.id] = $true }
        $sig = (@($items | ForEach-Object { "$($_.id),$($_.title),$($_.minimized),$($_.screen)" }) -join "`n")
        if (-not $Force -and $sig -eq $script:windowViewSig) { return }
        $script:windowViewSig = $sig
        Send-ToUi @{ type = 'windowsView'; items = $items; available = $true }
    } catch { Write-NotchLog "Janelas: $_" }
}

# Junta rajadas de avisos do shell numa leitura só
$windowsViewDebounce = New-Object System.Windows.Threading.DispatcherTimer
$windowsViewDebounce.Interval = [TimeSpan]::FromMilliseconds($WINDOWS_VIEW_DEBOUNCE_MS)
$windowsViewDebounce.Add_Tick({ $windowsViewDebounce.Stop(); Update-WindowsView })

# Sem os avisos do shell, confere de 2 em 2 s enquanto a visão está aberta
$windowsViewFallback = New-Object System.Windows.Threading.DispatcherTimer
$windowsViewFallback.Interval = [TimeSpan]::FromSeconds(2)
$windowsViewFallback.Add_Tick({ Update-WindowsView })

# Um aviso do shell chegou (dock.ps1, Receive-DockEvent): relê a lista em instantes
function Request-WindowsView {
    if (-not $script:windowsViewOn) { return }
    $windowsViewDebounce.Stop(); $windowsViewDebounce.Start()
}

# Liga ou desliga a observação (a interface manda windowsWatch conforme a visão está aberta)
function Set-WindowsWatch([bool]$on) {
    if (-not $on) {
        $script:windowsViewOn = $false
        $windowsViewDebounce.Stop(); $windowsViewFallback.Stop()
        $script:windowViewIds = @{}
        $script:windowViewSig = ''
        Clear-DockThumbs   # o DWM não recorta pela região: nenhuma miniatura fica solta
        if (Get-Command Sync-DockShellEvents -ErrorAction SilentlyContinue) { Sync-DockShellEvents }
        return
    }
    if (-not (Test-WindowsViewAvailable)) { Send-ToUi @{ type = 'windowsView'; items = @(); available = $false }; return }
    $script:windowsViewOn = $true
    $script:windowViewSig = ''
    if (Get-Command Sync-DockShellEvents -ErrorAction SilentlyContinue) { Sync-DockShellEvents }
    if (-not $script:dockEvents) { $windowsViewFallback.Start() }
    Clear-DockThumbs   # a visão assume o desenho das miniaturas (um registro só)
    Update-WindowsView -Force
    Write-NotchLog "Janelas: visão aberta ($($script:windowViewIds.Count))"
}

# Ação sobre uma janela da última lista: traz à frente, minimiza ou pede para fechar (WM_CLOSE: o app pode perguntar "Salvar?")
function Invoke-WindowAction($msg) {
    $id = [string]$msg.id
    $action = [string]$msg.action
    if (-not $script:windowViewIds.ContainsKey($id) -or $action -notin $WINDOWS_VIEW_ACTIONS -or $id -notmatch '^\d{1,20}$') { return }
    if ($action -eq 'focus') { Clear-DockThumbs }   # a janela vai para a frente e o notch some: a miniatura não pode ficar
    Set-KeyboardMode $false -NoRestore
    switch ($action) {
        'focus'    { Set-DockWindowFocus ([long]$id) }
        'minimize' { Set-DockWindowMinimized ([long]$id) }
        'close'    { Close-DockWindow ([long]$id) }
    }
    Request-WindowsView
}
