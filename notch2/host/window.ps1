# Usa:       Write-NotchLog, $WINDOW_W, $WINDOW_H, $DATA e Notch2.Native (notch2.ps1); ConvertTo-HitRects e Notch2.Region.Rgn (region.ps1);
#            Restore-NotchPlace e $script:dragging (placement.ps1);
#            Set-PanelOpen para os timers pelo nome: $mediaTimer (media), $deviceTimer (device), $audioTimer e Set-MicTest (audio), $netTimer (network), $bgTimer (background)
# Miniaturas: Clear-DockThumbs (dock-thumbs.ps1) no DpiChanged
# Sono:      Send-ToUi e Send-ToUiJson guardam a mensagem em Add-SleepQueue enquanto $script:uiAsleep; Set-PanelOpen usa Get-MediaIntervalMs (sleep.ps1)
# Expõe:     $win, $wv, $script:core, $script:hwnd, $script:scale, $script:zoomFactor, $script:hitRect, $script:hitRects, Send-ToUi, Send-Image, Set-HitRegion, Get-MemoryStats, Set-PanelOpen, Set-KeyboardMode
# Mensagens: bounds, stats, panel, keyboard (o roteador Invoke-UiMessage fica no notch2.ps1)
# ---------- JANELA ----------
$win = New-Object System.Windows.Window
$win.Title = 'Notch 2.0'
$win.WindowStyle = 'None'
$win.ResizeMode = 'NoResize'
$win.AllowsTransparency = $false              # transparência vem do DWM (AllowsTransparency quebra o WebView2)
$win.Background = [System.Windows.Media.Brushes]::Transparent
$win.Topmost = $true
$win.ShowInTaskbar = $false
$win.ShowActivated = $false
$win.Width = $WINDOW_W
$win.Height = $WINDOW_H
$win.Left = ([System.Windows.SystemParameters]::PrimaryScreenWidth - $WINDOW_W) / 2
$win.Top = 0

$script:hwnd = [IntPtr]::Zero
$script:hitRect = @(0, 0, 1, 1)   # área clicável atual (pixels físicos, relativa à janela): o retângulo que contém tudo
$script:hitRects = , @(0, 0, 1, 1)   # os retângulos dela (Modo Dock: base e cartão; Modo Notch: só o hitRect)
$script:scale = 1.0   # escala de DPI (1.25 = 125%)
$script:zoomFactor = 1.0   # tamanho do notch (Ajustes: P 0.85 | M 1 | G 1.15); não chamar de $zoom: é o mesmo nome que a tabela $ZOOM

$win.Add_SourceInitialized({
    try {
        $script:hwnd = (New-Object System.Windows.Interop.WindowInteropHelper $win).Handle
        $src = [System.Windows.Interop.HwndSource]::FromHwnd($script:hwnd)
        $src.CompositionTarget.BackgroundColor = [System.Windows.Media.Colors]::Transparent
        $script:scale = $src.CompositionTarget.TransformToDevice.M11

        # Transparência por pixel: "blur behind" com região vazia = sem desfoque, só alfa
        $bb = New-Object Notch2.Native+BLURBEHIND
        $bb.Flags = 3   # ENABLE + BLURREGION
        $bb.Enable = $true
        $bb.Region = [Notch2.Native]::CreateRectRgn(0, 0, -1, -1)
        [void][Notch2.Native]::DwmEnableBlurBehindWindow($script:hwnd, [ref]$bb)

        $noRound = 1; [void][Notch2.Native]::DwmSetWindowAttribute($script:hwnd, 33, [ref]$noRound, 4)      # 33 = cantos: não arredondar
        $noBorder = -2; [void][Notch2.Native]::DwmSetWindowAttribute($script:hwnd, 34, [ref]$noBorder, 4)   # 34 = cor da borda: nenhuma

        $ex = [Notch2.Native]::GetWindowLong($script:hwnd, -20)                                           # -20 = estilos estendidos
        [void][Notch2.Native]::SetWindowLong($script:hwnd, -20, ($ex -bor 0x08000000 -bor 0x80))         # NOACTIVATE + TOOLWINDOW

        Set-HitRegion 0 0 1 1   # até a interface avisar o tamanho, quase nada recebe clique
    } catch { Write-NotchLog "SourceInitialized: $_" }
})

# Área clicável em px de CSS -> pixels físicos (CSS x zoom = DIPs; DIPs x escala de DPI = pixels)
# $rects (só no Modo Dock): base e cartão; a região vira a união deles. Sem rects (ou inválidos): o retângulo único de sempre
function Set-HitRegion([double]$x, [double]$y, [double]$w, [double]$h, $rects = $null) {
    $script:hitCss = @($x, $y, $w, $h)   # guardada para refazer quando a escala muda (troca de tela)
    $script:hitCssRects = $rects
    if ($script:hwnd -eq [IntPtr]::Zero) { return }
    $s = $script:scale * $script:zoomFactor
    $script:hitRect = @([int]($x * $s), [int]($y * $s), [int](($x + $w) * $s), [int](($y + $h) * $s))
    $script:hitRects = , $script:hitRect
    if ($null -ne $rects) { $script:hitRects = ConvertTo-HitRects $script:hitCss $rects $script:scale $script:zoomFactor $WINDOW_W $WINDOW_H }
    if ($script:hitRects.Count -gt 1 -and ('Notch2.Region.Rgn' -as [type])) {
        $rgn = [Notch2.Region.Rgn]::Union([int[]]@($script:hitRects | ForEach-Object { $_ }))
        if ($rgn -ne [IntPtr]::Zero) {
            if ([Notch2.Native]::SetWindowRgn($script:hwnd, $rgn, $true) -eq 0) { [Notch2.Region.Rgn]::Delete($rgn) }   # deu certo: o Windows passa a ser dono da região
            return
        }
    }
    if ($script:hitRects.Count -gt 1) { $script:hitRects = , $script:hitRect }   # sem a união (region.cs não compilou): só o que contém tudo
    $rgn = [Notch2.Native]::CreateRectRgn($script:hitRect[0], $script:hitRect[1], $script:hitRect[2], $script:hitRect[3])
    [void][Notch2.Native]::SetWindowRgn($script:hwnd, $rgn, $true)   # o Windows passa a ser dono da região
}

# Passou para uma tela de outra escala: o WPF já redimensionou a janela; refaz a área clicável e a posição
$script:hitCss = @(0, 0, 1, 1)
$script:hitCssRects = $null
$win.Add_DpiChanged({
    param($sender, $e)
    try {
        $script:scale = $e.NewDpi.DpiScaleX
        Clear-DockThumbs   # a miniatura do DWM está em pixels da escala velha e não é recortada pela região: sai antes
        Set-HitRegion $script:hitCss[0] $script:hitCss[1] $script:hitCss[2] $script:hitCss[3] $script:hitCssRects
        if (-not $script:dragging) { $win.Dispatcher.BeginInvoke([Action]{ Restore-NotchPlace }) | Out-Null }
        Write-NotchLog "Escala da tela: $script:scale"
    } catch { Write-NotchLog "DpiChanged: $_" }
})

# ---------- WEBVIEW2 ----------
$wv = New-Object Microsoft.Web.WebView2.Wpf.WebView2
$wv.DefaultBackgroundColor = [System.Drawing.Color]::Transparent
$props = New-Object Microsoft.Web.WebView2.Wpf.CoreWebView2CreationProperties
$props.UserDataFolder = Join-Path $DATA 'webview2'
# Desliga o que um notch local não usa: atualização de componentes, rede em segundo plano, sync, extensões, tradutor
$props.AdditionalBrowserArguments = '--disable-background-networking --disable-component-update --disable-sync --disable-extensions --no-pings --disable-features=Translate,msSmartScreenProtection,AutofillServerCommunication,MediaRouter,OptimizationHints'
$wv.CreationProperties = $props
$win.Content = $wv

$script:core = $null

function Send-ToUi($obj) {
    if ($script:core) {
        $json = ($obj | ConvertTo-Json -Compress -Depth 5)
        if ($script:uiAsleep) { Add-SleepQueue ([string]$obj.type) $json ([string]$obj.key) } else { $script:core.PostWebMessageAsJson($json) }   # interface dormindo (sleep.ps1): guarda a última de cada tipo
        if ($script:phoneMirrorOn) { try { Add-PhoneMirror ([string]$obj.type) $json ([string]$obj.key) } catch {} }   # espelho no celular (phone-mirror.ps1): só com o ajuste ligado
    }
}

# Igual ao Send-ToUi para JSON já montado (texto cru de arquivo): manda à interface e, com o ajuste ligado, ao espelho do celular
function Send-ToUiJson([string]$json, [string]$type, [string]$key = '') {
    if ($script:core) {
        if ($script:uiAsleep) { Add-SleepQueue $type $json $key } else { $script:core.PostWebMessageAsJson($json) }   # interface dormindo (sleep.ps1)
        if ($script:phoneMirrorOn) { try { Add-PhoneMirror $type $json $key } catch {} }
    }
}

# RAM (MB) do próprio host e dos processos do WebView2 (navegador + filhos)
function Get-MemoryStats {
    $hostMb = [math]::Round((Get-Process -Id $PID).WorkingSet64 / 1MB)
    $webMb = 0
    try {
        $browserId = $script:core.BrowserProcessId
        $ids = @($browserId) + @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$browserId" | ForEach-Object ProcessId)
        $webMb = [math]::Round((Get-Process -Id $ids -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum).Sum / 1MB)
    } catch { Write-NotchLog "Memória WebView2: $_" }
    @{ hostMb = $hostMb; webviewMb = $webMb }
}

# Com o painel aberto, confere o cursor a cada 150 ms: se saiu da área e o WebView2 não percebeu, avisa a interface
# (dentro = em algum dos retângulos: no Modo Dock, o vão ao lado de um menu estreito conta como fora)
$pointerTimer = New-Object System.Windows.Threading.DispatcherTimer
$pointerTimer.Interval = [TimeSpan]::FromMilliseconds(150)
$script:pointerInside = $true
$pointerTimer.Add_Tick({
    $inside = $false
    foreach ($r in $script:hitRects) { if ([Notch2.Native]::CursorInside($script:hwnd, $r[0], $r[1], $r[2], $r[3])) { $inside = $true; break } }
    if ($script:pointerInside -and -not $inside) { Send-ToUi @{ type = 'pointer'; inside = $false } }   # só quando sai
    $script:pointerInside = $inside
})

# Limpeza de memória do host: 3 s depois de iniciar e de fechar o painel (se continuar fechado)
$script:panelOpen = $false
$trimTimer = New-Object System.Windows.Threading.DispatcherTimer
$trimTimer.Interval = [TimeSpan]::FromSeconds(3)
$trimTimer.Add_Tick({ $trimTimer.Stop(); if (-not $script:panelOpen) { try { [Notch2.Native]::TrimMemory() } catch {} } })

# Painel aberto: mídia a cada 1,5 s; fechado: mídia a cada 3 s, limpa o host
# O WebView2 fica sempre em memória Normal: no nível Low ele descarta o que já desenhou e a abertura seguinte engasga
function Set-PanelOpen([bool]$open) {
    $script:panelOpen = $open
    $mediaTimer.Interval = [TimeSpan]::FromMilliseconds((Get-MediaIntervalMs $open))   # sleep.ps1: 10 s no Modo Jogo com o painel fechado
    if ($open) { $script:pointerInside = $true; $pointerTimer.Start(); $trimTimer.Stop() }
    else { $pointerTimer.Stop(); Suspend-UiWatches; $netTimer.Stop(); $bgTimer.Stop(); $trimTimer.Stop(); $trimTimer.Start(); Set-KeyboardMode $false }
}

# Manda uma imagem (bytes) para a interface como data URL
function Send-Image($key, [byte[]]$bytes) {
    $mime = if ($bytes.Length -gt 3 -and $bytes[0] -eq 0x89 -and $bytes[1] -eq 0x50) { 'image/png' } else { 'image/jpeg' }
    $json = '{"type":"image","key":' + ($key | ConvertTo-Json) + ',"data":"data:' + $mime + ';base64,' + [Convert]::ToBase64String($bytes) + '"}'
    Send-ToUiJson $json 'image' ([string]$key)
}

# ---------- TECLADO ----------
# A janela do notch nunca pega o foco (NOACTIVATE). Para digitar (fila de prompts), a interface liga o modo teclado:
# a janela vira ativável e vem para frente; ao desligar, volta a não pegar foco e devolve o foco ao app de antes
$script:keyboardOn = $false
$script:prevForeground = [IntPtr]::Zero
function Set-KeyboardMode([bool]$on, [switch]$NoRestore) {
    if ($on -eq $script:keyboardOn -or $script:hwnd -eq [IntPtr]::Zero) { return }
    $script:keyboardOn = $on
    $style = [Notch2.Native]::GetWindowLong($script:hwnd, -20)   # -20 = estilos estendidos; 0x08000000 = NOACTIVATE
    if ($on) {
        $script:prevForeground = [Notch2.Native]::GetForegroundWindow()
        [void][Notch2.Native]::SetWindowLong($script:hwnd, -20, ($style -band (-bnot 0x08000000)))
        [void][Notch2.Native]::FocusWindow($script:hwnd)
        [void]$win.Activate()
        [void]$wv.Focus()
    } else {
        [void][Notch2.Native]::SetWindowLong($script:hwnd, -20, ($style -bor 0x08000000))
        $mine = [Notch2.Native]::GetForegroundWindow() -eq $script:hwnd
        if (-not $NoRestore -and $mine -and $script:prevForeground -ne [IntPtr]::Zero) { [void][Notch2.Native]::FocusWindow($script:prevForeground) }
        $script:pointerInside = $true   # confere o cursor de novo: se saiu enquanto digitava, o painel fecha
    }
}
