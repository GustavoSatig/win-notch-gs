# ---------- JANELA DO DOCK (modo "Os dois") ----------
# Em modo = 'ambos' o notch fica na janela principal (window.ps1), no topo, e o dock numa SEGUNDA janela, na base: um programa só,
# uma página só (um React, um estado, um canal de mensagens). A segunda janela é um WPF com um segundo WebView2 criado do mesmo
# ambiente (mesma pasta de dados e mesmos argumentos), SEM navegar: a própria página abre a janela com window.open('', 'notch-dock')
# e desenha o dock lá dentro por portal do React. Só notch e Só dock não criam essa janela (custo zero).
# Fluxo: Sync-DockWindow cria a janela -> WebView2 inicia -> dockWindow { state: 'ready' } -> a página chama window.open ->
#        NewWindowRequested entrega o WebView2 do dock (e nega qualquer outro window.open) -> a página manda dockWindowOpened { ok } ->
#        com ok a janela vai para a base e a barra do Windows pode sumir; sem resposta em 5 s (ou ok = false) volta para Notch SÓ NA MEMÓRIA.
# Regras: só o notch arrasta; o dock fica parado no centro da base da tela do notch, de pé como o notch (mesmo tamanho P/M/G);
#         tela cheia, sono e troca de tela valem para as duas janelas; nenhuma DLL nova e nenhum handle fora das janelas.
# Sono: sleep.ps1 esconde, suspende e acorda os dois WebView2 (Get-UiWebViews)
# Usa:       $win, $script:core, $script:zoomFactor, Set-NotchWindowStyle, Set-WindowHitRegion (window.ps1); Test-DockBoth, Get-ActiveMonitor (placement.ps1, monitors.ps1);
#            Write-NotchLog, $WINDOW_W, $WINDOW_H, $DevTools (notch2.ps1); Use-NotchSettings, Send-NotchSettings (settings.ps1); Sync-TaskbarHidden (taskbar.ps1);
#            Sync-DockReserve (dock.ps1); Clear-DockThumbs (dock-thumbs.ps1); $script:notchFsHidden (monitors.ps1); Notch2.Native (native.cs)
# Expõe:     Test-DockBoth, Get-DockWindowPlace, Test-DockWindowRequest, Invoke-NewWindowRequest, Get-SurfaceWindow, Test-DockWindowExists, Test-DockWindowConfirmed,
#            Sync-DockWindow, Remove-DockWindow, Test-DockCurrentView, Receive-DockWindowOpened, Move-DockWindow, Set-DockWindowShown, Set-DockHitRegion, $script:dockWin, $script:dockWv, $script:dockCore
# Mensagens: dockWindowOpened (da interface) · dockWindow { state: 'ready' | 'off' } (para a interface)

$DOCK_WINDOW_NAME   = 'notch-dock'   # nome que a interface dá à segunda janela no window.open
$DOCK_WINDOW_WAIT_S = 5              # tempo para a interface abrir a janela (dockWindowOpened); sem resposta, volta para Notch na memória
$DOCK_WINDOW_OFF    = -32000         # onde a janela espera, fora da tela, até a interface abrir
$DOCK_WINDOW_RETRY_MAX = 3           # o WebView2 do dock caiu: recria até isso (zera quando a interface abre a janela)

$script:dockWin         = $null            # janela WPF do dock
$script:dockWv          = $null            # WebView2 dela
$script:dockCore        = $null            # CoreWebView2 (nasce sem navegar; é entregue à página no window.open)
$script:dockHwnd        = [IntPtr]::Zero
$script:dockScale       = 1.0              # escala de DPI da tela do dock
$script:dockHit         = @{ css = @(0, 0, 1, 1); cssRects = $null; rect = @(0, 0, 1, 1); rects = (, @(0, 0, 1, 1)) }   # área clicável do dock (como $script:hitRect e hitRects do notch)
$script:dockWindowReady = $false           # o WebView2 do dock iniciou: a página já pode chamar window.open
$script:dockWindowOk    = $false           # a página abriu a janela (dockWindowOpened ok): o dock está na tela
$script:dockPlaceKey    = ''
$script:dockRetries     = 0
$script:dockFellBack    = $false           # voltou para Notch só na memória: Save-NotchSection (monitors.ps1) segue gravando 'ambos'

# Os dois: a janela do dock é do tamanho da principal ($WINDOW_W x $WINDOW_H x zoom, em DIPs), parada no centro da base da tela do notch.
# Função pura: $monitor em DIPs (left, top, width, bottom e, se a reserva do dock está aplicada, dockBottom; scale = DPI/96)
# Devolve @{ left; top } em DIPs e @{ x; y } em pixels do monitor
function Get-DockWindowPlace($monitor, [double]$zoom) {
    $w = $WINDOW_W * $zoom
    $h = $WINDOW_H * $zoom
    $bottom = $(if ($null -ne $monitor.dockBottom) { [double]$monitor.dockBottom } else { [double]$monitor.bottom })
    $screenL = [double]$monitor.left; $screenT = [double]$monitor.top   # double nos dois lados: [math]::Max(0, 0.5) escolhe a versão de inteiros (PowerShell 5.1)
    $center = $screenL + [double]$monitor.width / 2
    $left = [math]::Max($screenL, [math]::Min($screenL + [double]$monitor.width - $w, $center - $w / 2))
    $top = [math]::Max($screenT, $bottom - $h)
    @{ left = $left; top = $top; x = [int]($left * $monitor.scale); y = [int]($top * $monitor.scale) }
}

# A janela existe e já tem o handle? (a área clicável e o teclado só falam com ela depois disso)
function Test-DockWindowExists { [bool]($script:dockWin -and $script:dockHwnd -ne [IntPtr]::Zero) }

# A barra do Windows só pode sumir em "Os dois" depois de o dock estar na tela (dockWindowOpened ok); nos outros modos não há o que esperar
function Test-DockWindowConfirmed { (-not (Test-DockBoth)) -or $script:dockWindowOk }

# A janela de uma superfície: 'notch' = a principal; 'dock' = a do dock. Sem a janela do dock, devolve a principal (quem chama usa .surface para saber qual veio)
function Get-SurfaceWindow([string]$surface = 'notch') {
    if ($surface -eq 'dock' -and (Test-DockWindowExists)) {
        return @{ surface = 'dock'; win = $script:dockWin; wv = $script:dockWv; hwnd = $script:dockHwnd; hitRects = $script:dockHit.rects }
    }
    @{ surface = 'notch'; win = $win; wv = $wv; hwnd = $script:hwnd; hitRects = $script:hitRects }
}

# window.open da página: só vale o nome 'notch-dock' com endereço vazio (ou about:blank). Função pura
function Test-DockWindowRequest([string]$name, [string]$uri) {
    ($name -ceq $DOCK_WINDOW_NAME) -and ($uri -eq '' -or $uri -eq 'about:blank')
}

# NewWindowRequested do WebView2 principal: entrega o WebView2 do dock ao pedido certo; qualquer outro não abre nada (Handled)
function Invoke-NewWindowRequest($ev) {
    $ev.Handled = $true
    if ((Test-DockBoth) -and $script:dockCore -and (Test-DockWindowRequest ([string]$ev.Name) ([string]$ev.Uri))) { $ev.NewWindow = $script:dockCore }
    else { Write-NotchLog 'Janela nova bloqueada' }
}

# Área clicável do dock (px de CSS do dock -> pixels físicos dele)
function Set-DockHitRegion([double]$x, [double]$y, [double]$w, [double]$h, $rects = $null) {
    $script:dockHit.css = @($x, $y, $w, $h)   # guardada para refazer quando a escala muda
    $script:dockHit.cssRects = $rects
    if ($script:dockHwnd -eq [IntPtr]::Zero) { return }
    $r = Set-WindowHitRegion $script:dockHwnd $script:dockHit.css $rects $script:dockScale $script:zoomFactor
    $script:dockHit.rect = $r.rect
    $script:dockHit.rects = $r.rects
}

# Põe o dock no lugar (centro da base da tela do notch) e do tamanho do notch; só mexe quando algo mudou
function Move-DockWindow($m = $null, [switch]$Force) {
    if (-not (Test-DockWindowExists) -or -not $script:dockWindowOk) { return }
    try {
        if (-not $m) { $m = Get-ActiveMonitor }
        $z = $script:zoomFactor
        $place = Get-DockWindowPlace $m $z
        $key = "$($place.x)|$($place.y)|$z|$($m.scale)"
        if (-not $Force -and $key -eq $script:dockPlaceKey) { return }
        $script:dockPlaceKey = $key
        $script:dockWin.Width = $WINDOW_W * $z
        $script:dockWin.Height = $WINDOW_H * $z
        [Notch2.Native]::MoveTo($script:dockHwnd, $place.x, $place.y)
        $script:dockPos = @{ left = $place.left; top = $place.top }   # canto da janela do dock (DIPs): o vidro ancora a imagem dele (wallpaper.ps1)
        if ($script:wallpaperOn) { Update-Wallpaper }   # o dock pode mudar de lugar sem o notch mudar (janela recém-aberta, barra do Windows sumiu)
        try { if ($script:dockWv.ZoomFactor -ne $z) { $script:dockWv.ZoomFactor = $z } } catch { Write-NotchLog "Dock (zoom): $_" }
    } catch { Write-NotchLog "Dock (posição): $_" }
}

# Mostra ou esconde a janela do dock (tela cheia na tela do notch: somem as duas juntas)
function Set-DockWindowShown([bool]$show) {
    if (-not (Test-DockWindowExists)) { return }
    if ($show -and -not $script:dockWindowOk) { return }
    [void][Notch2.Native]::ShowWindow($script:dockHwnd, $(if ($show) { 4 } else { 0 }))   # 4 = mostra sem roubar o foco; 0 = esconde
}

# Avisa a interface que ela pode (ou não pode mais) chamar window.open
function Send-DockWindowState([string]$state) { Send-ToUi @{ type = 'dockWindow'; state = $state } }

# O dock não abriu: volta para Notch SÓ NA MEMÓRIA (o config.json não muda: a próxima vez que o notch abrir, tenta de novo)
function Reset-DockBothToNotch([string]$why) {
    Write-NotchLog "Dock: $why; voltando para Notch só na memória"
    if ($script:notchSettings) { $script:notchSettings.modo = 'notch'; $script:dockFellBack = $true }
    try { Use-NotchSettings; Send-NotchSettings } catch { Write-NotchLog "Dock (voltar para Notch): $_" }
}

$dockOpenTimer = New-Object System.Windows.Threading.DispatcherTimer
$dockOpenTimer.Interval = [TimeSpan]::FromSeconds($DOCK_WINDOW_WAIT_S)
$dockOpenTimer.Add_Tick({ $dockOpenTimer.Stop(); if ((Test-DockBoth) -and -not $script:dockWindowOk) { Reset-DockBothToNotch "a interface não abriu a janela do dock em $DOCK_WINDOW_WAIT_S s" } })

# O WebView2 do dock caiu: destrói a janela e cria outra (até $DOCK_WINDOW_RETRY_MAX vezes seguidas)
$dockRetryTimer = New-Object System.Windows.Threading.DispatcherTimer
$dockRetryTimer.Interval = [TimeSpan]::FromSeconds(1)
$dockRetryTimer.Add_Tick({ $dockRetryTimer.Stop(); try { Sync-DockWindow } catch { Write-NotchLog "Dock (recriar): $_" } })

# O aviso veio da janela de agora? Quem é descartado enquanto ainda abre avisa depois (com erro): esse aviso não pode mexer na janela nova nem no modo
function Test-DockCurrentView($source) { [bool]($script:dockWv -and [object]::ReferenceEquals($source, $script:dockWv)) }

# Cria a janela do dock (fora da tela, sem navegar) e o WebView2 dela; o resto é a cadeia de eventos descrita no cabeçalho
function New-DockWindow {
    if ($script:dockWin -or -not $script:core) { return }
    $zoom = $script:zoomFactor
    $w = New-Object System.Windows.Window
    $w.Title = 'Notch Dock'
    $w.WindowStyle = 'None'
    $w.ResizeMode = 'NoResize'
    $w.AllowsTransparency = $false
    $w.Background = [System.Windows.Media.Brushes]::Transparent
    $w.Topmost = $true
    $w.ShowInTaskbar = $false
    $w.ShowActivated = $false
    $w.Width = $WINDOW_W * $zoom
    $w.Height = $WINDOW_H * $zoom
    $w.Left = $DOCK_WINDOW_OFF
    $w.Top = $DOCK_WINDOW_OFF
    $v = New-Object Microsoft.Web.WebView2.Wpf.WebView2
    $v.DefaultBackgroundColor = [System.Drawing.Color]::Transparent
    $w.Content = $v
    $script:dockWin = $w
    $script:dockWv = $v
    $script:dockWindowReady = $false
    $script:dockWindowOk = $false
    $script:dockPlaceKey = ''
    $w.Add_SourceInitialized({
        try {
            $script:dockHwnd = (New-Object System.Windows.Interop.WindowInteropHelper $script:dockWin).Handle
            $script:dockScale = Set-NotchWindowStyle $script:dockWin
            Set-DockHitRegion 0 0 1 1   # até a interface avisar o tamanho, quase nada recebe clique
        } catch { Write-NotchLog "Dock (SourceInitialized): $_" }
    })
    $w.Add_DpiChanged({
        param($sender, $e)
        try {
            $script:dockScale = $e.NewDpi.DpiScaleX
            Clear-DockThumbs
            Set-DockHitRegion $script:dockHit.css[0] $script:dockHit.css[1] $script:dockHit.css[2] $script:dockHit.css[3] $script:dockHit.cssRects
            $script:dockPlaceKey = ''
            $script:dockWin.Dispatcher.BeginInvoke([Action]{ Move-DockWindow -Force }) | Out-Null
        } catch { Write-NotchLog "Dock (DpiChanged): $_" }
    })
    $w.Add_Loaded({
        param($sender, $e)
        if (-not (Test-DockCurrentView $sender.Content)) { return }
        try { [void]$script:dockWv.EnsureCoreWebView2Async($script:core.Environment) } catch { Write-NotchLog "Dock (EnsureCoreWebView2Async): $_" }
    })
    $v.Add_CoreWebView2InitializationCompleted({
        param($source, $e)
        try {
            if (-not (Test-DockCurrentView $source)) { return }   # janela já descartada
            if (-not $e.IsSuccess) { Write-NotchLog "Dock: o WebView2 não iniciou: $($e.InitializationException)"; Remove-DockWindow; Reset-DockBothToNotch 'o WebView2 do dock não iniciou'; return }
            $script:dockCore = $script:dockWv.CoreWebView2
            $st = $script:dockCore.Settings
            $st.AreDevToolsEnabled = [bool]$DevTools
            $st.AreDefaultContextMenusEnabled = [bool]$DevTools
            $st.IsStatusBarEnabled = $false
            $st.IsZoomControlEnabled = $false
            $st.AreBrowserAcceleratorKeysEnabled = [bool]$DevTools
            $st.IsSwipeNavigationEnabled = $false
            $st.IsPasswordAutosaveEnabled = $false
            $st.IsGeneralAutofillEnabled = $false
            # A janela em branco carrega o CSS e as fontes da página pelo mesmo endereço virtual (o mapeamento vale por WebView2)
            if (-not $Dev) { $script:dockCore.SetVirtualHostNameToFolderMapping('notch.local', $DIST, [Microsoft.Web.WebView2.Core.CoreWebView2HostResourceAccessKind]::Allow) }
            # A janela do dock nunca navega: arquivo solto nela não pode virar uma página (só a janela em branco que a própria interface preenche)
            $script:dockCore.add_NavigationStarting({ param($s, $ev) if ([string]$ev.Uri -ne '' -and [string]$ev.Uri -ne 'about:blank') { $ev.Cancel = $true } })
            $script:dockCore.add_NewWindowRequested({ param($s, $ev) $ev.Handled = $true })
            $script:dockCore.add_ProcessFailed({
                param($s, $ev)
                Write-NotchLog "Processo do WebView2 do dock falhou: $($ev.ProcessFailedKind)"
                try { Remove-DockWindow } catch {}
                $script:dockRetries++
                if ((Test-DockBoth) -and $script:dockRetries -le $DOCK_WINDOW_RETRY_MAX) { $dockRetryTimer.Stop(); $dockRetryTimer.Start() }
                else { Reset-DockBothToNotch 'o WebView2 do dock caiu de novo' }
            })
            $script:dockWindowReady = $true
            Send-DockWindowState 'ready'
        } catch { Write-NotchLog "Dock (WebView2): $_" }
    })
    $w.Show()   # fora da tela e com a região de 1 px: o WebView2 precisa da janela mostrada para iniciar
    $dockOpenTimer.Stop(); $dockOpenTimer.Start()
    Write-NotchLog 'Dock: janela criada'
}

# Destrói a janela do dock (as duas somem juntas no fechamento: a do dock antes da principal)
function Remove-DockWindow {
    $dockOpenTimer.Stop()
    if (-not $script:dockWin) { return }
    $w = $script:dockWin; $v = $script:dockWv
    $script:dockWin = $null; $script:dockWv = $null; $script:dockCore = $null
    $script:dockHwnd = [IntPtr]::Zero
    $script:dockWindowReady = $false; $script:dockWindowOk = $false; $script:dockPlaceKey = ''
    $script:dockHit = @{ css = @(0, 0, 1, 1); cssRects = $null; rect = @(0, 0, 1, 1); rects = (, @(0, 0, 1, 1)) }
    try { Clear-DockThumbs } catch {}
    try { $v.Dispose() } catch {}
    try { $w.Close() } catch {}
    try { Send-DockWindowState 'off' } catch {}
    Write-NotchLog 'Dock: janela destruída'
}

# Cria a janela em "Os dois" e a destrói nos outros modos (Use-NotchSettings chama a cada ajuste; o ready, com -Resend, chama de novo
# para a página recarregada reencontrar a janela). Antes de a página existir ($script:core nulo) não faz nada: o ready chama de novo
function Sync-DockWindow([switch]$Resend) {
    try {
        if (Test-DockBoth) {
            if (-not $script:core) { return }
            if (-not $script:dockWin) { New-DockWindow }
            elseif ($Resend -and $script:dockWindowReady) { Send-DockWindowState 'ready' }
        } elseif ($script:dockWin) { Remove-DockWindow }
    } catch { Write-NotchLog "Dock (janela): $_" }
}

# dockWindowOpened da interface: abriu (ok) ou não (a causa vai para o log da própria interface, nunca para este)
function Receive-DockWindowOpened([bool]$ok) {
    if (-not $script:dockWin -or -not $script:dockWindowReady -or -not (Test-DockBoth)) { return }
    $dockOpenTimer.Stop()
    if (-not $ok) { Reset-DockBothToNotch 'a interface não conseguiu abrir a janela do dock'; return }
    $first = -not $script:dockWindowOk
    $script:dockWindowOk = $true
    $script:dockRetries = 0
    Move-DockWindow -Force
    Set-DockWindowShown (-not $script:notchFsHidden)
    if (Get-Command Sync-SleepDockView -ErrorAction SilentlyContinue) { Sync-SleepDockView }   # aberta com a tela bloqueada: nasce sem desenhar (sleep.ps1)
    if ($first) {
        Write-NotchLog 'Dock: janela do dock aberta'
        try { Sync-TaskbarHidden } catch { Write-NotchLog "Dock (barra): $_" }   # só agora a barra do Windows pode sumir
        try { if ($script:uiReady) { Sync-DockReserve } } catch { Write-NotchLog "Dock (reserva): $_" }
    }
}
