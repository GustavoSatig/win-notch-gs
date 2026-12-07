# Notch 2.0 - host: janela transparente no topo da tela mostrando a interface React (ui\dist) num WebView2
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

$VERSION  = '0.4.0'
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
if (-not $owned) { Write-Host 'O Notch 2.0 já está aberto.'; exit }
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
# - FindWindowContaining/FocusWindow: acha a janela pelo título (ex.: VS Code do projeto) e traz para frente
Add-Type -Namespace Notch2 -Name Native -MemberDefinition @'
public delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);
[DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hwnd, System.Text.StringBuilder text, int max);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hwnd, int cmd);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
[DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, int flags, IntPtr extra);
[DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SHDefExtractIcon(string file, int index, uint flags, out IntPtr large, out IntPtr small, uint size);
[DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr icon);

// Primeira janela visível cujo título contém "part"; prefere a que também contém "prefer"
public static IntPtr FindWindowContaining(string part, string prefer) {
    IntPtr best = IntPtr.Zero, fallback = IntPtr.Zero;
    EnumWindows(delegate (IntPtr h, IntPtr l) {
        if (!IsWindowVisible(h)) return true;
        var sb = new System.Text.StringBuilder(512);
        GetWindowText(h, sb, 512);
        string t = sb.ToString();
        if (t.IndexOf(part, StringComparison.OrdinalIgnoreCase) < 0) return true;
        if (!string.IsNullOrEmpty(prefer) && t.IndexOf(prefer, StringComparison.OrdinalIgnoreCase) >= 0) { best = h; return false; }
        if (fallback == IntPtr.Zero) fallback = h;
        return true;
    }, IntPtr.Zero);
    return best != IntPtr.Zero ? best : fallback;
}

// Traz a janela para frente (o toque de Alt libera o SetForegroundWindow para um processo em segundo plano)
public static bool FocusWindow(IntPtr h) {
    if (h == IntPtr.Zero) return false;
    if (IsIconic(h)) ShowWindow(h, 9);
    keybd_event(0x12, 0, 0, IntPtr.Zero);
    keybd_event(0x12, 0, 2, IntPtr.Zero);
    return SetForegroundWindow(h);
}
[StructLayout(LayoutKind.Sequential)] public struct BLURBEHIND { public int Flags; public bool Enable; public IntPtr Region; public bool TransitionOnMaximized; }
[DllImport("dwmapi.dll")] public static extern int DwmEnableBlurBehindWindow(IntPtr hwnd, ref BLURBEHIND bb);
[DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);
[DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hwnd, int index);
[DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr hwnd, int index, int value);
[DllImport("gdi32.dll")] public static extern IntPtr CreateRectRgn(int x1, int y1, int x2, int y2);
[DllImport("user32.dll")] public static extern int SetWindowRgn(IntPtr hwnd, IntPtr region, bool redraw);
[StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
[StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
[DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out RECT r);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
[DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);

// Posição do cursor em pixels físicos
public static int[] Cursor() {
    POINT p;
    GetCursorPos(out p);
    return new int[] { p.X, p.Y };
}

// Botão principal do mouse/touchpad apertado? (com os botões trocados, o principal é o direito físico)
public static bool PrimaryButtonDown() {
    int key = GetSystemMetrics(23) != 0 ? 0x02 : 0x01;   // 23 = SM_SWAPBUTTON; 0x01 = esquerdo, 0x02 = direito
    return (GetAsyncKeyState(key) & 0x8000) != 0;
}

// Move a janela (pixels físicos) sem mudar tamanho, ordem nem foco
public static void MoveTo(IntPtr hwnd, int x, int y) {
    SetWindowPos(hwnd, IntPtr.Zero, x, y, 0, 0, 0x0001 | 0x0004 | 0x0010);   // NOSIZE | NOZORDER | NOACTIVATE
}

// Devolve ao Windows a memória que o processo não está usando (working set; volta sob demanda)
[DllImport("kernel32.dll")] public static extern IntPtr GetCurrentProcess();
[DllImport("kernel32.dll")] public static extern bool SetProcessWorkingSetSize(IntPtr process, IntPtr min, IntPtr max);
public static void TrimMemory() {
    GC.Collect(); GC.WaitForPendingFinalizers(); GC.Collect();
    SetProcessWorkingSetSize(GetCurrentProcess(), (IntPtr)(-1), (IntPtr)(-1));
}

// Cursor dentro do retângulo (l,t,r,b) em pixels físicos relativos à janela?
public static bool CursorInside(IntPtr hwnd, int l, int t, int r, int b) {
    POINT p; RECT w;
    if (!GetCursorPos(out p) || !GetWindowRect(hwnd, out w)) return true;
    int x = p.X - w.Left, y = p.Y - w.Top;
    return x >= l && x < r && y >= t && y < b;
}
'@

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
$script:hitRect = @(0, 0, 1, 1)   # área clicável atual (pixels físicos, relativa à janela)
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
function Set-HitRegion([double]$x, [double]$y, [double]$w, [double]$h) {
    $script:hitCss = @($x, $y, $w, $h)   # guardada para refazer quando a escala muda (troca de tela)
    if ($script:hwnd -eq [IntPtr]::Zero) { return }
    $s = $script:scale * $script:zoomFactor
    $script:hitRect = @([int]($x * $s), [int]($y * $s), [int](($x + $w) * $s), [int](($y + $h) * $s))
    $rgn = [Notch2.Native]::CreateRectRgn($script:hitRect[0], $script:hitRect[1], $script:hitRect[2], $script:hitRect[3])
    [void][Notch2.Native]::SetWindowRgn($script:hwnd, $rgn, $true)   # o Windows passa a ser dono da região
}

# Passou para uma tela de outra escala: o WPF já redimensionou a janela; refaz a área clicável e a posição
$script:hitCss = @(0, 0, 1, 1)
$win.Add_DpiChanged({
    param($sender, $e)
    try {
        $script:scale = $e.NewDpi.DpiScaleX
        Set-HitRegion $script:hitCss[0] $script:hitCss[1] $script:hitCss[2] $script:hitCss[3]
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
    if ($script:core) { $script:core.PostWebMessageAsJson(($obj | ConvertTo-Json -Compress -Depth 5)) }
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
$pointerTimer = New-Object System.Windows.Threading.DispatcherTimer
$pointerTimer.Interval = [TimeSpan]::FromMilliseconds(150)
$script:pointerInside = $true
$pointerTimer.Add_Tick({
    $r = $script:hitRect
    $inside = [Notch2.Native]::CursorInside($script:hwnd, $r[0], $r[1], $r[2], $r[3])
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
    $mediaTimer.Interval = [TimeSpan]::FromMilliseconds($(if ($open) { $MEDIA_INTERVAL_MS } else { $MEDIA_CLOSED_MS }))
    if ($open) { $script:pointerInside = $true; $pointerTimer.Start(); $trimTimer.Stop() }
    else { $pointerTimer.Stop(); $deviceTimer.Stop(); $audioTimer.Stop(); Set-MicTest $false; $netTimer.Stop(); $bgTimer.Stop(); $trimTimer.Stop(); $trimTimer.Start(); Set-KeyboardMode $false }
}

# ---------- MÍDIA ----------
# Sessões de mídia do Windows (Spotify, navegador...): título, artista, capa, tocando/pausado, posição
# Capas e ícones vão uma vez só para a interface (mensagem "image" com chave); a lista de mídias só leva as chaves
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$MEDIA_INTERVAL_MS = 1500   # leitura das sessões de mídia com o painel aberto
$MEDIA_CLOSED_MS   = 3000   # com o notch fechado (só a capinha da música)
$MAX_MEDIA         = 3      # no máximo 3 mídias (tocando primeiro)

$asTaskMethod = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
# O PS 5.1 recebe o stream da capa como __ComObject sem métodos: AsStreamForRead por reflexão resolve a interface
$asStreamForRead = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [Type[]]@([Windows.Storage.Streams.IInputStream]))

# Espera uma operação assíncrona do Windows (máx. $ms) e devolve o resultado ($null se demorar)
function Wait-WinRt($operation, [Type]$type, [int]$ms = 1500) {
    $task = $asTaskMethod.MakeGenericMethod($type).Invoke($null, @($operation))
    if ($task.Wait($ms)) { $task.Result }
}

$script:mediaManager = $null
try {
    $script:mediaManager = Wait-WinRt ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) `
        ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]) 3000
} catch { Write-NotchLog "Mídia indisponível: $_" }

$script:mediaSessions = @{}   # id do app -> sessão (para os botões)
$script:imageCache    = @{}   # chave -> $true (já mandada) | $false (sem imagem)
$script:mediaSignature = ''

# Nome amigável e nome do processo a partir do id do app (AUMID)
function Get-MediaApp($aumid) {
    switch -Regex ($aumid) {
        'spotify'               { return @{ name = 'Spotify'; process = 'spotify' } }
        'opera'                 { return @{ name = 'Opera GX'; process = 'opera' } }
        'chrome'                { return @{ name = 'Chrome'; process = 'chrome' } }
        'msedge|MicrosoftEdge'  { return @{ name = 'Edge'; process = 'msedge' } }
        'firefox'               { return @{ name = 'Firefox'; process = 'firefox' } }
        'brave'                 { return @{ name = 'Brave'; process = 'brave' } }
        'discord'               { return @{ name = 'Discord'; process = 'discord' } }
    }
    $n = (($aumid -split '[\\!]')[-1]) -replace '\.exe$', ''
    @{ name = $n; process = $n }
}

# Manda uma imagem (bytes) para a interface como data URL
function Send-Image($key, [byte[]]$bytes) {
    $mime = if ($bytes.Length -gt 3 -and $bytes[0] -eq 0x89 -and $bytes[1] -eq 0x50) { 'image/png' } else { 'image/jpeg' }
    $json = '{"type":"image","key":' + ($key | ConvertTo-Json) + ',"data":"data:' + $mime + ';base64,' + [Convert]::ToBase64String($bytes) + '"}'
    if ($script:core) { $script:core.PostWebMessageAsJson($json) }
}

# Capa do álbum/vídeo: lê uma vez por música; sem miniatura ainda = tenta de novo na próxima leitura
function Get-CoverKey($props, $id) {
    $key = "cover:$id|$($props.Title)|$($props.Artist)"
    if ($script:imageCache.ContainsKey($key)) { return $(if ($script:imageCache[$key]) { $key }) }
    if (-not $props.Thumbnail) { return $null }
    try {
        $stream = Wait-WinRt ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        $mem = New-Object System.IO.MemoryStream
        $asStreamForRead.Invoke($null, @($stream)).CopyTo($mem)
        $bytes = $mem.ToArray()
        if ($bytes.Length -gt 0) { Send-Image $key $bytes; $script:imageCache[$key] = $true; return $key }
    } catch { Write-NotchLog "Capa ($id): $_" }
    $script:imageCache[$key] = $false
    $null
}

# Ícone grande (256 px) do app, para quando não há capa
function Get-IconKey($processName) {
    $key = "icon:$processName"
    if ($script:imageCache.ContainsKey($key)) { return $(if ($script:imageCache[$key]) { $key }) }
    $ok = $false
    try {
        $proc = Get-Process -Name $processName -ErrorAction SilentlyContinue | Where-Object Path | Select-Object -First 1
        if ($proc) {
            $large = [IntPtr]::Zero; $small = [IntPtr]::Zero
            if ([Notch2.Native]::SHDefExtractIcon($proc.Path, 0, 0, [ref]$large, [ref]$small, (256 -bor (16 -shl 16))) -eq 0 -and $large -ne [IntPtr]::Zero) {
                $src = [System.Windows.Interop.Imaging]::CreateBitmapSourceFromHIcon($large, [System.Windows.Int32Rect]::Empty, [System.Windows.Media.Imaging.BitmapSizeOptions]::FromEmptyOptions())
                $enc = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
                $enc.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($src))
                $mem = New-Object System.IO.MemoryStream
                $enc.Save($mem)
                Send-Image $key $mem.ToArray()
                $ok = $true
                [void][Notch2.Native]::DestroyIcon($large)
                if ($small -ne [IntPtr]::Zero) { [void][Notch2.Native]::DestroyIcon($small) }
            }
        }
    } catch { Write-NotchLog "Ícone ($processName): $_" }
    if ($ok -or $proc) { $script:imageCache[$key] = $ok }   # app fechado: tenta de novo depois
    if ($ok) { $key }
}

# A interface recarregou: manda as imagens de novo
function Reset-MediaCache { $script:imageCache.Clear(); $script:mediaSignature = '' }

function Update-Media {
    if (-not $script:mediaManager) { return }
    try {
        $list = @()
        $script:mediaSessions = @{}
        foreach ($s in $script:mediaManager.GetSessions()) {
            $id = $s.SourceAppUserModelId
            $props = Wait-WinRt ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
            if (-not $props -or -not $props.Title) { continue }
            $pb = $s.GetPlaybackInfo()
            $tl = $s.GetTimelineProperties()
            $app = Get-MediaApp $id
            $script:mediaSessions[$id] = $s
            $list += [ordered]@{
                id         = $id
                app        = $app.name
                title      = $props.Title
                artist     = $props.Artist
                playing    = ([int]$pb.PlaybackStatus -eq 4)   # 4 = tocando
                canPrev    = [bool]$pb.Controls.IsPreviousEnabled
                canNext    = [bool]$pb.Controls.IsNextEnabled
                position   = [math]::Round($tl.Position.TotalSeconds, 1)
                duration   = [math]::Round($tl.EndTime.TotalSeconds, 1)
                positionAt = $tl.LastUpdatedTime.ToUnixTimeMilliseconds()
                cover      = Get-CoverKey $props $id
                icon       = Get-IconKey $app.process
            }
        }
        $list = @($list | Sort-Object -Property @{ Expression = { $_.playing }; Descending = $true } | Select-Object -First $MAX_MEDIA)
        $sig = ($list | ForEach-Object { "$($_.id)|$($_.title)|$($_.artist)|$($_.playing)|$($_.duration)|$($_.positionAt)|$($_.cover)|$($_.icon)|$($_.canPrev)|$($_.canNext)" }) -join ';'
        if ($sig -eq $script:mediaSignature) { return }
        $script:mediaSignature = $sig
        Send-ToUi @{ type = 'media'; sessions = $list }
    } catch { Write-NotchLog "Mídia: $_" }
}

# Botões: play/pause, próxima, anterior; relê logo depois para a interface responder rápido
function Invoke-MediaAction($id, $action) {
    $s = $script:mediaSessions[$id]
    if (-not $s) { return }
    switch ($action) {
        'playpause' { [void]$s.TryTogglePlayPauseAsync() }
        'next'      { [void]$s.TrySkipNextAsync() }
        'prev'      { [void]$s.TrySkipPreviousAsync() }
    }
    $mediaSoon.Stop(); $mediaSoon.Start()
}

# Clique no card de mídia: traz o app para frente (Spotify escondido na bandeja abre pelo link spotify:)
function Set-MediaFocus($id) {
    $app = Get-MediaApp $id
    $proc = Get-Process -Name $app.process -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1
    if ($proc) { [void][Notch2.Native]::FocusWindow($proc.MainWindowHandle) }
    elseif ($app.process -eq 'spotify') { Start-Process 'spotify:' }
}

$mediaTimer = New-Object System.Windows.Threading.DispatcherTimer
$mediaTimer.Interval = [TimeSpan]::FromMilliseconds($MEDIA_CLOSED_MS)
$mediaTimer.Add_Tick({ Update-Media })
$mediaSoon = New-Object System.Windows.Threading.DispatcherTimer
$mediaSoon.Interval = [TimeSpan]::FromMilliseconds(350)
$mediaSoon.Add_Tick({ $mediaSoon.Stop(); Update-Media })

# ---------- CLAUDE CODE ----------
# notch\claude\hook.js grava: claude\<sessao>.json (estado da sessão) e claude\pedidos\<id>.json (pedido de permissão)
# O host lê quando algo muda e manda tudo para a interface; a resposta do pedido vai para claude\respostas\<id>.json
$CLAUDE     = Join-Path $DATA 'claude'
$REQUESTS   = Join-Path $CLAUDE 'pedidos'
$ANSWERS    = Join-Path $CLAUDE 'respostas'
$LIMIT      = Join-Path $DATA 'claude-limite.json'   # limite de uso do Claude atingido (gravado pelo hook no StopFailure)
$HEARTBEAT  = Join-Path $DATA 'notch2.vivo'   # o hook só espera clique no notch se este arquivo estiver recente
$SESSION_MAX_AGE_H = 6                        # sessão sem atualização há mais que isso = esquecida (apaga)
$REQUEST_MAX_AGE_M = 15                       # pedido órfão (hook morreu) = apaga
New-Item -ItemType Directory -Force -Path $REQUESTS, $ANSWERS | Out-Null

# Assinatura da pasta: nomes + horário de gravação. Só lê os arquivos quando ela muda
function Get-ClaudeSignature {
    $files = @([IO.Directory]::GetFiles($CLAUDE, '*.json')) + @([IO.Directory]::GetFiles($REQUESTS, '*.json')) + @(if ([IO.File]::Exists($LIMIT)) { $LIMIT })
    ($files | ForEach-Object { "$_|$([IO.File]::GetLastWriteTimeUtc($_).Ticks)" }) -join ';'
}

# Lê os .json válidos de uma pasta (texto cru, já conferido); apaga os velhos demais
function Read-JsonFiles($folder, [double]$maxAgeHours) {
    $now = [DateTime]::UtcNow
    foreach ($f in [IO.Directory]::GetFiles($folder, '*.json')) {
        try {
            if (($now - [IO.File]::GetLastWriteTimeUtc($f)).TotalHours -gt $maxAgeHours) { Remove-Item $f -ErrorAction SilentlyContinue; continue }
            $text = [IO.File]::ReadAllText($f)
            $null = $text | ConvertFrom-Json   # descarta JSON inválido
            $text
        } catch {}
    }
}

$script:claudeSignature = ''
function Update-Claude([switch]$Force) {
    try {
        $sig = Get-ClaudeSignature
        if (-not $Force -and $sig -eq $script:claudeSignature) { return }
        $script:claudeSignature = $sig
        $sessions = @(Read-JsonFiles $CLAUDE $SESSION_MAX_AGE_H)
        $requestList = @(Read-JsonFiles $REQUESTS ($REQUEST_MAX_AGE_M / 60))
        # JSON montado com o texto cru dos arquivos (ConvertTo-Json do PS 5.1 estraga listas de 1 item)
        # (PowerShell não diferencia maiúsculas: não usar $limit aqui, é o mesmo que $LIMIT)
        $limitJson = 'null'
        try { if ([IO.File]::Exists($LIMIT)) { $t = [IO.File]::ReadAllText($LIMIT); $null = $t | ConvertFrom-Json; $limitJson = $t } } catch {}
        $json = '{"type":"claude","sessions":[' + ($sessions -join ',') + '],"requests":[' + ($requestList -join ',') + '],"limit":' + $limitJson + '}'
        if ($script:core) { $script:core.PostWebMessageAsJson($json) }
        Update-QueueDispatch -IfSessionsChanged   # sessão abriu/fechou: destinos da fila
    } catch { Write-NotchLog "Claude: $_" }
}

# Resposta ao pedido de permissão: permitir | negar | terminal | responder (pergunta do Claude, com as opções escolhidas)
# $choices: { "<pergunta>": "<rótulo>" }; o hook confere se batem com as opções do pedido
# (não usar $answers aqui: é o mesmo nome que a constante $ANSWERS)
function Send-PermissionAnswer($id, $decision, $choices) {
    if ($id -notmatch '^[\w-]+$' -or $decision -notin 'permitir', 'negar', 'terminal', 'responder') { return }
    $reply = @{ decisao = $decision }
    if ($decision -eq 'responder') {
        if (-not $choices) { return }
        $map = @{}
        foreach ($p in $choices.PSObject.Properties) { if ($p.Value -is [string]) { $map[$p.Name] = $p.Value } }
        if (-not $map.Count) { return }
        $reply.respostas = $map
    }
    try { [IO.File]::WriteAllText((Join-Path $ANSWERS "$id.json"), ($reply | ConvertTo-Json -Compress -Depth 3)) }
    catch { Write-NotchLog "Resposta de permissão: $_" }
}

# Traz para frente a janela do projeto (VS Code primeiro)
function Set-ProjectFocus($project) {
    if (-not $project) { return }
    $h = [Notch2.Native]::FindWindowContaining($project, 'Visual Studio Code')
    if (-not [Notch2.Native]::FocusWindow($h)) { Write-NotchLog "Foco: janela de '$project' não encontrada" }
}

# Vigias em C# (custam microssegundos e não acordam o PowerShell à toa):
# - FolderWatch: o Windows avisa quando um arquivo muda; chama o PowerShell uma vez (junta avisos seguidos)
# - StateWatch: thread de fundo que confere tela cheia e o arquivo do Modo Jogo a cada 1 s e grava o batimento
#   a cada 5 s; só chama o PowerShell quando tela cheia ou Modo Jogo mudam
# Os avisos chegam em outra thread: Dispatcher.BeginInvoke leva a chamada para a thread da janela (onde o PowerShell roda)
Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition @'
using System;
using System.IO;
using System.Threading;
using System.Runtime.InteropServices;
using System.Windows.Threading;
namespace Notch2 {
    public class FolderWatch : IDisposable {
        private readonly FileSystemWatcher watcher;
        private readonly Dispatcher dispatcher;
        private readonly Action onChange;
        private int pending;
        public FolderWatch(string path, string filter, bool subfolders, Dispatcher dispatcher, Action onChange) {
            this.dispatcher = dispatcher;
            this.onChange = onChange;
            watcher = new FileSystemWatcher(path, filter);
            watcher.IncludeSubdirectories = subfolders;
            watcher.NotifyFilter = NotifyFilters.FileName | NotifyFilters.LastWrite;
            watcher.Created += (s, e) => Notify(); watcher.Changed += (s, e) => Notify(); watcher.Deleted += (s, e) => Notify();
            watcher.Renamed += (s, e) => Notify();
            watcher.Error += (s, e) => Notify();   // estourou o buffer: relê tudo
            watcher.EnableRaisingEvents = true;
        }
        // Vários avisos seguidos (gravar .tmp + renomear) viram uma chamada só, ~80 ms depois do primeiro
        private void Notify() {
            if (Interlocked.Exchange(ref pending, 1) == 1) return;
            ThreadPool.QueueUserWorkItem(_ => {
                Thread.Sleep(80);
                Interlocked.Exchange(ref pending, 0);
                dispatcher.BeginInvoke(onChange);
            });
        }
        public void Dispose() { watcher.Dispose(); }
    }

    public class StateWatch : IDisposable {
        [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
        private readonly Timer timer;
        private readonly Dispatcher dispatcher;
        private readonly Action onChange;
        private readonly string gameFlag, heartbeat;
        private int ticks;
        public bool Fullscreen { get; private set; }
        public bool GameOn { get; private set; }
        /// <summary>Muda quando um monitor entra/sai, a resolução muda ou a tela principal troca</summary>
        public string DisplayKey { get; private set; }
        [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
        // 76-79 = área de todas as telas, 80 = quantos monitores, 0/1 = tamanho da principal
        private static string ReadDisplayKey() {
            return GetSystemMetrics(76) + "," + GetSystemMetrics(77) + "," + GetSystemMetrics(78) + "," + GetSystemMetrics(79) + "," + GetSystemMetrics(80) + "," + GetSystemMetrics(0) + "x" + GetSystemMetrics(1);
        }
        public StateWatch(string gameFlag, string heartbeat, Dispatcher dispatcher, Action onChange) {
            this.gameFlag = gameFlag; this.heartbeat = heartbeat; this.dispatcher = dispatcher; this.onChange = onChange;
            GameOn = File.Exists(gameFlag);
            DisplayKey = ReadDisplayKey();
            Beat();
            timer = new Timer(_ => Tick(), null, 1000, 1000);
        }
        private volatile bool stopped;
        private void Beat() { if (stopped) return; try { File.WriteAllText(heartbeat, DateTime.Now.ToString("o")); } catch { } }
        private void Tick() {
            if (++ticks % 5 == 0) Beat();
            int s;
            // 2 = app em tela cheia, 3 = jogo Direct3D em tela cheia exclusiva, 4 = modo apresentação
            bool fs = SHQueryUserNotificationState(out s) == 0 && (s == 2 || s == 3 || s == 4);
            bool game = File.Exists(gameFlag);
            string display = ReadDisplayKey();
            if (fs == Fullscreen && game == GameOn && display == DisplayKey) return;
            Fullscreen = fs; GameOn = game; DisplayKey = display;
            dispatcher.BeginInvoke(onChange);
        }
        // Para o timer e espera a volta que estiver rodando (para o batimento não ser regravado depois de apagado)
        public void Dispose() {
            stopped = true;
            using (var done = new ManualResetEvent(false)) { if (timer.Dispose(done)) done.WaitOne(500); }
        }
    }
}
'@

# Relê ao mudar algo em claude\ (sessões, pedidos) ou no aviso de limite
# A cada 15 s relê mesmo assim (apaga sessões e pedidos velhos, que somem sem gravar nada)
$claudeTimer = New-Object System.Windows.Threading.DispatcherTimer
$claudeTimer.Interval = [TimeSpan]::FromSeconds(15)
$claudeTimer.Add_Tick({ Update-Claude; Update-QueueDispatch; Update-Usage })

#   (o batimento que avisa ao hook.js que o notch está aberto é gravado pelo StateWatch a cada 5 s)

. (Join-Path $PSScriptRoot 'claude-desktop.ps1')

# ---------- CONTROLES DO NOTE E SISTEMA ----------
# Só lê enquanto a aba "Note" está na tela (mensagem deviceWatch); fechado não custa nada
# Volume (Core Audio), CPU (GetSystemTimes), RAM (GlobalMemoryStatusEx) e bateria (GetSystemPowerStatus): chamadas diretas, sem WMI
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
namespace Notch2 {
    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume {
        int RegisterControlChangeNotify(IntPtr p); int UnregisterControlChangeNotify(IntPtr p); int GetChannelCount(out int c);
        int SetMasterVolumeLevel(float db, ref Guid ctx); int SetMasterVolumeLevelScalar(float level, ref Guid ctx);
        int GetMasterVolumeLevel(out float db); int GetMasterVolumeLevelScalar(out float level);
        int SetChannelVolumeLevel(uint ch, float db, ref Guid ctx); int SetChannelVolumeLevelScalar(uint ch, float level, ref Guid ctx);
        int GetChannelVolumeLevel(uint ch, out float db); int GetChannelVolumeLevelScalar(uint ch, out float level);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice { int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator { int NotImpl1(); int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice dev); }
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }

    // Volume da saída de áudio padrão (pega o dispositivo a cada chamada: fone/caixa podem trocar)
    public static class Audio {
        static IAudioEndpointVolume Endpoint() {
            var en = (IMMDeviceEnumerator)new MMDeviceEnumerator();
            IMMDevice dev;
            Marshal.ThrowExceptionForHR(en.GetDefaultAudioEndpoint(0, 1, out dev));   // 0 = saída, 1 = multimídia
            var iid = typeof(IAudioEndpointVolume).GUID;
            object o;
            Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out o));
            return (IAudioEndpointVolume)o;
        }
        public static int GetVolume() { float v; Endpoint().GetMasterVolumeLevelScalar(out v); return (int)Math.Round(v * 100); }
        public static bool GetMute() { bool m; Endpoint().GetMute(out m); return m; }
        public static void SetVolume(int pct) { var g = Guid.Empty; Endpoint().SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, pct)) / 100f, ref g); }
        public static void SetMute(bool mute) { var g = Guid.Empty; Endpoint().SetMute(mute, ref g); }
    }

    public static class Sys {
        [DllImport("kernel32.dll")] static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
        static long lastIdle, lastTotal;
        // Uso de CPU (%) desde a chamada anterior (kernel já inclui o tempo ocioso)
        public static int CpuPercent() {
            long idle, kernel, user;
            if (!GetSystemTimes(out idle, out kernel, out user)) return -1;
            long total = kernel + user, dIdle = idle - lastIdle, dTotal = total - lastTotal;
            lastIdle = idle; lastTotal = total;
            if (dTotal <= 0) return 0;
            return (int)Math.Round(Math.Max(0, Math.Min(100, (dTotal - dIdle) * 100.0 / dTotal)));
        }

        [StructLayout(LayoutKind.Sequential)]
        struct MEMORYSTATUSEX { public uint dwLength, dwMemoryLoad; public ulong ullTotalPhys, ullAvailPhys, ullTotalPageFile, ullAvailPageFile, ullTotalVirtual, ullAvailVirtual, ullAvailExtendedVirtual; }
        [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX m);
        // [usada, total] em bytes
        public static ulong[] Memory() {
            var m = new MEMORYSTATUSEX();
            m.dwLength = (uint)Marshal.SizeOf(m);
            GlobalMemoryStatusEx(ref m);
            return new ulong[] { m.ullTotalPhys - m.ullAvailPhys, m.ullTotalPhys };
        }

        [StructLayout(LayoutKind.Sequential)]
        struct SYSTEM_POWER_STATUS { public byte ACLineStatus, BatteryFlag, BatteryLifePercent, SystemStatusFlag; public int BatteryLifeTime, BatteryFullLifeTime; }
        [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out SYSTEM_POWER_STATUS s);
        // [% (255 = sem bateria), na tomada (1/0), carregando (1/0)]
        public static int[] Power() {
            SYSTEM_POWER_STATUS s;
            GetSystemPowerStatus(out s);
            return new int[] { s.BatteryLifePercent, s.ACLineStatus == 1 ? 1 : 0, (s.BatteryFlag & 8) != 0 ? 1 : 0 };
        }

    }

    // Idioma do teclado (US / ABNT): o da janela em primeiro plano (o notch nunca pega o foco, então é o app em que você digita)
    public static class KeyboardLayouts {
        [DllImport("user32.dll")] static extern int GetKeyboardLayoutList(int count, IntPtr[] list);
        [DllImport("user32.dll")] static extern IntPtr GetKeyboardLayout(uint threadId);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
        const uint WM_INPUTLANGCHANGEREQUEST = 0x50;

        // Layouts instalados, um por idioma (o padrão do idioma primeiro: variantes que o Windows carrega sozinho ficam de fora)
        public static long[] List() {
            int n = GetKeyboardLayoutList(0, null);
            var all = new IntPtr[n];
            GetKeyboardLayoutList(n, all);
            var byLang = new System.Collections.Generic.Dictionary<int, long>();
            var order = new System.Collections.Generic.List<int>();
            foreach (var h in all) {
                long v = h.ToInt64();
                int lang = (int)(v & 0xFFFF);
                bool standard = ((v >> 16) & 0xFFFF) == lang;
                if (!byLang.ContainsKey(lang)) { byLang[lang] = v; order.Add(lang); }
                else if (standard) byLang[lang] = v;
            }
            var result = new long[order.Count];
            for (int i = 0; i < order.Count; i++) result[i] = byLang[order[i]];
            return result;
        }

        /// <summary>Layout da janela em primeiro plano</summary>
        public static long Current() {
            uint pid;
            uint tid = GetWindowThreadProcessId(GetForegroundWindow(), out pid);
            return GetKeyboardLayout(tid).ToInt64();
        }

        /// <summary>Pede à janela em primeiro plano para trocar de layout (o mesmo que o Win+Espaço faz)</summary>
        public static bool Switch(long layout) {
            return PostMessage(GetForegroundWindow(), WM_INPUTLANGCHANGEREQUEST, IntPtr.Zero, new IntPtr(layout));
        }
    }
}
'@

$SCRIPTS      = Join-Path (Split-Path $ROOT -Parent) 'scripts'   # scripts do note (modo Avell, Modo Jogo)
$GAME_FLAG    = Join-Path $DATA 'modo-jogo.ativo'                # existe enquanto o Modo Jogo está ativo
$AVELL_FILE   = Join-Path $DATA 'avell-modo.txt'                 # último modo aplicado pelo avell-modo.ps1
$DEVICE_MS    = 2000                                             # leitura com a aba "Note" na tela
$SLOW_EVERY   = 3                                                # brilho e nome do Wi-Fi: a cada 3 leituras (são mais lentos)
$NVIDIA_SMI   = (Get-Command nvidia-smi -ErrorAction SilentlyContinue).Source

# O notch mostra só o que existe na máquina: Avell (app Avell Custom Control instalado) e GPU NVIDIA (nvidia-smi)
$HAS_AVELL = Test-Path (Join-Path $env:LOCALAPPDATA 'Packages\ControlCenter3_h329z55cwnj8g')

# Modo de energia do Windows (Configurações -> Energia): o mesmo controle em qualquer note; aparece no lugar dos modos da Avell
Add-Type -Namespace Notch2 -Name Power -MemberDefinition @'
[DllImport("powrprof.dll")] public static extern uint PowerGetEffectiveOverlayScheme(out Guid scheme);
[DllImport("powrprof.dll")] public static extern uint PowerSetActiveOverlayScheme(Guid scheme);
'@
$POWER_MODES = [ordered]@{
    efficiency  = [Guid]'961cc777-2547-4f9d-8174-7d86181b8a7a'   # Melhor eficiência de energia
    balanced    = [Guid]::Empty                                  # Equilibrado
    performance = [Guid]'ded574b5-45a0-4f42-8737-46345c09c238'   # Melhor desempenho
}
$POWER_SAVER = [Guid]'3af9b8d9-7c97-431d-ad78-34a8bfea439f'      # "Melhor bateria" (Windows 10): conta como eficiência

function Get-PowerMode {
    try {
        $g = [Guid]::Empty
        if ([Notch2.Power]::PowerGetEffectiveOverlayScheme([ref]$g) -ne 0) { return $null }
        if ($g -eq $POWER_SAVER) { return 'efficiency' }
        foreach ($k in $POWER_MODES.Keys) { if ($POWER_MODES[$k] -eq $g) { return $k } }
        'custom'
    } catch { $null }
}

# Atalhos permitidos (a interface só manda o nome; nada de comando livre)
$LAUNCH = @{
    settings = 'ms-settings:'
    taskmgr  = 'taskmgr.exe'
    snip     = 'ms-screenclip:'
    wifi     = 'ms-availablenetworks:'   # lista de redes do Windows (rede nova, com senha)
}
if ($HAS_AVELL) { $LAUNCH.avell = 'shell:AppsFolder\ControlCenter3_h329z55cwnj8g!App' }

$script:radios     = $null   # Kind ('WiFi'/'Bluetooth') -> rádio do Windows
$script:brightness = $null
$script:wifiName   = $null
$script:cable      = $null   # cabo de rede (Get-NetLinks), lido junto com o brilho
$script:gpu        = $null   # última leitura do nvidia-smi
$script:gpuProc    = $null   # nvidia-smi rodando (lido na próxima volta, sem travar a janela)
$script:avellProc  = $null   # avell-modo.ps1 rodando
$script:gameProc   = $null   # modo-jogo.ps1 / modo-normal.ps1 rodando
$script:deviceTick = 0

function Initialize-Radios {
    if ($null -ne $script:radios) { return }
    $script:radios = @{}
    try {
        $null = [Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType = WindowsRuntime]
        [void](Wait-WinRt ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus]))
        $all = Wait-WinRt ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
        foreach ($r in $all) { $k = "$($r.Kind)"; if (-not $script:radios.ContainsKey($k)) { $script:radios[$k] = $r } }
    } catch { Write-NotchLog "Rádios: $_" }
}

function Get-Brightness {
    try { [int](Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1).CurrentBrightness } catch { $null }
}
function Set-Brightness([int]$pct) {
    $pct = [math]::Max(0, [math]::Min(100, $pct))
    try {
        Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop |
            Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = [byte]$pct } | Out-Null
        $script:brightness = $pct
    } catch { Write-NotchLog "Brilho: $_" }
}

# Nome da rede Wi-Fi conectada ($null se não estiver conectado)
function Get-WifiName {
    try {
        $line = (netsh wlan show interfaces) | Select-String '^\s+SSID\s+:' | Select-Object -First 1
        if ($line) { $line.ToString().Split(':', 2)[1].Trim() }
    } catch { $null }
}

# GPU NVIDIA: lê a saída do nvidia-smi anterior (se terminou) e dispara o próximo
function Update-Gpu {
    $p = $script:gpuProc
    if ($p) {
        if (-not $p.HasExited) { return }
        try {
            $v = ($p.StandardOutput.ReadToEnd().Trim() -split "`n")[0] -split ',\s*'
            $inv = [Globalization.CultureInfo]::InvariantCulture
            if ($v.Count -ge 4) {
                $script:gpu = @{ use = [int]$v[0]; temp = [math]::Round([double]::Parse($v[1], $inv)); memUsed = [int]$v[2]; memTotal = [int]$v[3] }
            }
        } catch { $script:gpu = $null }
        $p.Dispose(); $script:gpuProc = $null
    }
    if (-not $NVIDIA_SMI) { return }
    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo $NVIDIA_SMI, '--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total --format=csv,noheader,nounits'
        $psi.UseShellExecute = $false; $psi.RedirectStandardOutput = $true; $psi.CreateNoWindow = $true
        $script:gpuProc = [System.Diagnostics.Process]::Start($psi)
    } catch { Write-NotchLog "nvidia-smi: $_" }
}

function Test-Running($proc) { $proc -and -not $proc.HasExited }

# Nome curto do layout do teclado: US, ABNT ou a sigla do idioma
function Get-LayoutLabel([long]$layout) {
    $lang = [int]($layout -band 0xFFFF)
    if ($lang -eq 0x0409) { return 'US' }
    if ($lang -eq 0x0416) { return 'ABNT' }
    try { ([Globalization.CultureInfo]::GetCultureInfo($lang)).TwoLetterISOLanguageName.ToUpper() } catch { '?' }
}

# Layouts instalados e o atual (da janela em primeiro plano); id em hexadecimal (o valor não cabe num número do JSON)
function Get-KeyboardState {
    $layouts = [Notch2.KeyboardLayouts]::List()
    $lang = [Notch2.KeyboardLayouts]::Current() -band 0xFFFF
    $current = $layouts | Where-Object { ($_ -band 0xFFFF) -eq $lang } | Select-Object -First 1
    @{
        current = $(if ($null -ne $current) { '{0:X}' -f $current } else { $null })
        layouts = @($layouts | ForEach-Object {
            $name = try { ([Globalization.CultureInfo]::GetCultureInfo([int]($_ -band 0xFFFF))).DisplayName } catch { '' }
            @{ id = ('{0:X}' -f $_); label = (Get-LayoutLabel $_); name = $name }
        })
    }
}

function Send-Controls([switch]$Full) {
    if ($Full) {
        $script:brightness = Get-Brightness; $script:wifiName = Get-WifiName
        try { $script:cable = (Get-NetLinks).cable } catch { $script:cable = $null }   # cabo: para o botão do Wi-Fi dizer "no cabo"
    }
    $volume = $null; $muted = $false
    try { $volume = [Notch2.Audio]::GetVolume(); $muted = [Notch2.Audio]::GetMute() } catch {}
    $wifi = if ($script:radios) { $script:radios['WiFi'] }
    $bt   = if ($script:radios) { $script:radios['Bluetooth'] }
    $wifiOn = [bool]($wifi -and "$($wifi.State)" -eq 'On')
    $avellMode = if (Test-Path $AVELL_FILE) { (Get-Content $AVELL_FILE -TotalCount 1 -ErrorAction SilentlyContinue).Trim() }
    Send-ToUi @{
        type       = 'controls'
        brightness = $script:brightness
        volume     = $volume
        muted      = $muted
        wifi       = @{ available = [bool]$wifi; on = $wifiOn; name = $(if ($wifiOn) { $script:wifiName }) }
        cable      = @{ connected = [bool]($script:cable -and $script:cable.connected); speed = $(if ($script:cable -and $script:cable.connected) { $script:cable.speed } else { $null }) }
        bluetooth  = @{ available = [bool]$bt; on = [bool]($bt -and "$($bt.State)" -eq 'On') }
        gameMode   = @{ on = (Test-Path $GAME_FLAG); busy = (Test-Running $script:gameProc) }
        avell      = $(if ($HAS_AVELL) { @{ mode = $avellMode; busy = (Test-Running $script:avellProc) } } else { $null })
        powerMode  = $(if ($HAS_AVELL) { $null } else { Get-PowerMode })
        keyboard   = $(try { Get-KeyboardState } catch { $null })
    }
}

function Send-System {
    $mem = [Notch2.Sys]::Memory()
    $pow = [Notch2.Sys]::Power()
    Send-ToUi @{
        type     = 'system'
        cpu      = [Notch2.Sys]::CpuPercent()
        ramUsed  = [math]::Round($mem[0] / 1GB, 1)
        ramTotal = [math]::Round($mem[1] / 1GB, 1)
        gpu      = $script:gpu
        hasGpu   = [bool]$NVIDIA_SMI
        battery  = $(if ($pow[0] -le 100) { @{ pct = $pow[0]; plugged = [bool]$pow[1]; charging = [bool]$pow[2] } })
    }
}

$deviceTimer = New-Object System.Windows.Threading.DispatcherTimer
$deviceTimer.Interval = [TimeSpan]::FromMilliseconds($DEVICE_MS)
$deviceTimer.Add_Tick({
    try {
        $script:deviceTick++
        Update-Gpu
        Send-System
        Send-Controls -Full:($script:deviceTick % $SLOW_EVERY -eq 0)
    } catch { Write-NotchLog "Controles: $_" }
})

# Pouco depois de uma ação (rádio, script): relê para a interface mostrar o estado real
$deviceSoon = New-Object System.Windows.Threading.DispatcherTimer
$deviceSoon.Interval = [TimeSpan]::FromMilliseconds(700)
$deviceSoon.Add_Tick({ $deviceSoon.Stop(); try { Send-Controls -Full } catch {} })

# Scripts rodando (modo Avell / Modo Jogo): avisa a interface quando terminam
$scriptWatch = New-Object System.Windows.Threading.DispatcherTimer
$scriptWatch.Interval = [TimeSpan]::FromMilliseconds(500)
$scriptWatch.Add_Tick({
    if ((Test-Running $script:avellProc) -or (Test-Running $script:gameProc)) { return }
    $scriptWatch.Stop()
    $script:avellProc = $null; $script:gameProc = $null
    try { Send-Controls } catch {}
})

function Set-DeviceWatch([bool]$on) {
    if (-not $on) { $deviceTimer.Stop(); return }
    Initialize-Radios
    [void][Notch2.Sys]::CpuPercent()   # marca o ponto de partida do uso de CPU
    Update-Gpu
    # 1ª leitura da GPU: espera o nvidia-smi (~80 ms) para não mostrar "n/d" ao abrir
    if (-not $script:gpu -and $script:gpuProc) { [void]$script:gpuProc.WaitForExit(400); Update-Gpu }
    Send-Controls -Full
    Send-System
    $script:deviceTick = 0
    $deviceTimer.Start()
}

function Start-NoteScript($file, [string[]]$arguments = @()) {
    $path = Join-Path $SCRIPTS $file
    if (-not (Test-Path $path)) { Write-NotchLog "Script não encontrado: $path"; return $null }
    # conhost --headless: sem janela de terminal; o conhost termina junto com o script (o HasExited continua valendo)
    $proc = Start-Process $CONHOST -WindowStyle Hidden -PassThru -ArgumentList (@('--headless', "`"$PS51`"", '-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', "`"$path`"") + $arguments)
    $scriptWatch.Start()
    $proc
}

# Ações dos controles (valores conferidos aqui; a interface não manda comando livre)
function Invoke-DeviceAction($msg) {
    switch ($msg.type) {
        'brightness' { Set-Brightness ([int]$msg.value) }
        'volume'     { try { [Notch2.Audio]::SetVolume([int]$msg.value); if ([Notch2.Audio]::GetMute()) { [Notch2.Audio]::SetMute($false) } } catch { Write-NotchLog "Volume: $_" } }
        'mute'       { try { [Notch2.Audio]::SetMute([bool]$msg.on) } catch { Write-NotchLog "Mudo: $_" }; Send-Controls }
        'radio' {
            $r = if ($script:radios) { $script:radios[$(if ($msg.kind -eq 'bluetooth') { 'Bluetooth' } else { 'WiFi' })] }
            if ($r) {
                $state = if ($msg.on) { [Windows.Devices.Radios.RadioState]::On } else { [Windows.Devices.Radios.RadioState]::Off }
                try { [void]$r.SetStateAsync($state) } catch { Write-NotchLog "Rádio $($msg.kind): $_" }
                $deviceSoon.Stop(); $deviceSoon.Start()
            }
        }
        'gameMode' {
            if (Test-Running $script:gameProc) { return }
            $script:gameProc = Start-NoteScript $(if ($msg.on) { 'modo-jogo.ps1' } else { 'modo-normal.ps1' })
            Send-Controls
        }
        'powerMode' {
            $mode = [string]$msg.mode
            if (-not $POWER_MODES.Contains($mode)) { return }
            try { [void][Notch2.Power]::PowerSetActiveOverlayScheme($POWER_MODES[$mode]) } catch { Write-NotchLog "Modo de energia: $_" }
            Send-Controls
        }
        'avell' {
            if (-not $HAS_AVELL -or (Test-Running $script:avellProc) -or $msg.mode -notin @('Office', 'Balance', 'Turbo')) { return }
            $script:avellProc = Start-NoteScript 'avell-modo.ps1' @('-Modo', $msg.mode)
            Send-Controls
        }
        'kbLayout' {
            # Só um layout que está instalado (id conferido na lista)
            $id = [string]$msg.id
            $layout = [Notch2.KeyboardLayouts]::List() | Where-Object { ('{0:X}' -f $_) -eq $id } | Select-Object -First 1
            if ($null -ne $layout) { [void][Notch2.KeyboardLayouts]::Switch($layout); $deviceSoon.Stop(); $deviceSoon.Start() }
        }
        'launch' {
            if ($msg.target -eq 'lock') { Start-Process rundll32.exe 'user32.dll,LockWorkStation'; return }
            $target = $LAUNCH[[string]$msg.target]
            if ($target) { try { Start-Process $target } catch { Write-NotchLog "Abrir $($msg.target): $_" } }
        }
    }
}

# ---------- SOM ----------
# Tela "Som" da aba Note (audio.cs): saídas e microfones, trocar o padrão, microfone mudo e volume por app
# Só lê enquanto a tela está aberta (mensagem audioWatch)
try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'audio.cs'))) } catch { Write-NotchLog "Som (compilar): $_" }
$AUDIO_MS = 1500   # leitura com a tela "Som" aberta

$script:audioApps = @{}   # pid -> @{ name; process } (nome e processo de cada app com som)
$script:audioIds  = @()   # ids dos dispositivos listados (a interface só pode escolher um destes)

# Nome amigável do app: o da sessão de áudio, ou a descrição do exe (ex.: "Spotify"), ou o nome do processo
function Get-AudioApp([uint32]$appPid, [string]$sessionName) {
    if ($script:audioApps.ContainsKey($appPid)) { return $script:audioApps[$appPid] }
    $proc = Get-Process -Id $appPid -ErrorAction SilentlyContinue
    if (-not $proc) { return $null }
    $name = if ($appPid -eq $PID) { 'Notch' }   # os sons de aviso do próprio notch
            elseif ($sessionName -and -not $sessionName.StartsWith('@')) { $sessionName }
            elseif ($proc.Description) { $proc.Description } else { $proc.ProcessName }
    $script:audioApps[$appPid] = @{ name = $name; process = $proc.ProcessName }
    $script:audioApps[$appPid]
}

function Send-Audio {
    $outputs = @([Notch2.Sound.Devices]::List($false))
    $inputs  = @([Notch2.Sound.Devices]::List($true))
    $script:audioIds = @($outputs + $inputs | ForEach-Object { $_.Id })
    $mic = [Notch2.Sound.Devices]::Mic()
    $apps = @(); $system = $null
    foreach ($s in [Notch2.Sound.Devices]::Apps()) {
        if ($s.System) { $system = @{ pid = 0; name = 'Sons do sistema'; volume = $s.Volume; muted = $s.Muted; system = $true; icon = $null }; continue }
        $app = Get-AudioApp $s.Pid $s.Name
        if ($app) { $apps += @{ pid = [int]$s.Pid; name = $app.name; volume = $s.Volume; muted = $s.Muted; system = $false; icon = (Get-IconKey $app.process) } }
    }
    if ($system) { $apps += $system }   # sons do sistema por último
    $device = { param($d) @{ id = $d.Id; name = $d.Name; default = $d.IsDefault } }
    Send-ToUi @{
        type    = 'audio'
        outputs = @($outputs | ForEach-Object { & $device $_ })
        inputs  = @($inputs | ForEach-Object { & $device $_ })
        mic     = $(if ($mic) { @{ volume = $mic[0]; muted = [bool]$mic[1] } })
        apps    = $apps
    }
}

$audioTimer = New-Object System.Windows.Threading.DispatcherTimer
$audioTimer.Interval = [TimeSpan]::FromMilliseconds($AUDIO_MS)
$audioTimer.Add_Tick({ try { Send-Audio } catch { Write-NotchLog "Som: $_" } })

# Teste de microfone: medidor ao vivo (~12 leituras/s) enquanto o painel de teste está aberto; desliga sozinho
$MIC_TEST_MS    = 80
$MIC_TEST_MAX_S = 60   # microfone aberto no máximo 1 min por teste
$MIC_RECORD_S   = 3    # "Gravar e ouvir"
$script:micTestSince = $null
$micTestTimer = New-Object System.Windows.Threading.DispatcherTimer
$micTestTimer.Interval = [TimeSpan]::FromMilliseconds($MIC_TEST_MS)
$micTestTimer.Add_Tick({
    try {
        $state = [Notch2.Sound.Tester]::MicState()
        $failed = [Notch2.Sound.Tester]::MicError
        Send-ToUi @{ type = 'micTest'; on = [bool]$state[3]; level = $state[0]; recording = [bool]$state[1]; playing = [bool]$state[2]; error = $failed }
        if ($failed -or ((Get-Date) - $script:micTestSince).TotalSeconds -gt $MIC_TEST_MAX_S) { Set-MicTest $false }
    } catch { Write-NotchLog "Teste do microfone: $_"; Set-MicTest $false }
})

function Set-MicTest([bool]$on) {
    if ($on) {
        try { [Notch2.Sound.Tester]::StartMic() } catch { Write-NotchLog "Teste do microfone: $_"; return }
        $script:micTestSince = Get-Date
        $micTestTimer.Start()
        return
    }
    if (-not $micTestTimer.IsEnabled) { return }
    $micTestTimer.Stop()
    try {
        [Notch2.Sound.Tester]::StopMic()
        $failed = [Notch2.Sound.Tester]::MicError
        if ($failed) { Write-NotchLog "Teste do microfone: $failed ($([Notch2.Sound.Tester]::Diagnostics))" }
        Send-ToUi @{ type = 'micTest'; on = $false; level = 0; recording = $false; playing = $false; error = $failed }
    } catch {}
}

function Set-AudioWatch([bool]$on) {
    if (-not $on) { $audioTimer.Stop(); Set-MicTest $false; return }
    $script:audioApps = @{}   # pids podem ter sido reaproveitados
    try { Send-Audio } catch { Write-NotchLog "Som: $_" }
    $audioTimer.Start()
}

# Ações da tela "Som" (id do dispositivo conferido na lista; volume -1 / mudo -1 = não mexe)
function Invoke-AudioAction($msg) {
    try {
        switch ($msg.type) {
            'audioDefault' { $id = [string]$msg.id; if ($script:audioIds -contains $id) { [Notch2.Sound.Devices]::SetDefault($id) } }
            'audioApp' {
                $volume = if ($null -ne $msg.volume) { [int]$msg.volume } else { -1 }
                $muted  = if ($null -ne $msg.muted) { [int][bool]$msg.muted } else { -1 }
                [Notch2.Sound.Devices]::SetApp([uint32]$msg.pid, $volume, $muted)
            }
            'micMute'   { [Notch2.Sound.Devices]::SetMicMute([bool]$msg.on) }
            'soundTest' { [Notch2.Sound.Tester]::PlayTone(); return }
            'micTest'   { Set-MicTest ([bool]$msg.on); return }
            'micRecord' { [Notch2.Sound.Tester]::Record($MIC_RECORD_S); return }
        }
        if ($msg.type -ne 'audioApp') { Send-Audio; Send-Controls }   # arrastar o volume do app manda muitos valores: a leitura normal confirma
    } catch { Write-NotchLog "Som ($($msg.type)): $_" }
}

# ---------- REDE ----------
# Tela "Rede" da aba Note: cabo, Wi-Fi, Tailscale, ping e redes Wi-Fi (só lê com a tela aberta: mensagem netWatch)
# Placas pelo .NET (NetworkInterface): o Get-NetAdapter trava por minutos nesta máquina (Hyper-V)
$NET_MS         = 3000        # leitura com a tela "Rede" aberta
$NET_LIST_EVERY = 5           # redes Wi-Fi por perto e salvas: a cada 5 leituras (15 s)
$PING_INTERNET  = '1.1.1.1'   # ping da internet (Cloudflare)
$NOT_PHYSICAL   = 'Hyper-V|Virtual|Loopback|Npcap|TAP-|VPN|WSL|Tailscale|Bluetooth|Wi-Fi Direct'

$script:netTick      = 0
$script:wifiProfiles = @()                          # nomes das redes salvas (netsh)
$script:wifiNearby   = @()                          # redes por perto: @{ ssid; signal }
$script:pingJobs     = @{ internet = $null; router = $null }   # ping em andamento: @{ ping; task }
$script:pingMs       = @{ internet = $null; router = $null }   # último resultado (ms; -1 = sem resposta)

# Estado de uma placa: conectada, IPv4, roteador, velocidade do link (Mb/s) e nome
function Get-LinkInfo($nic) {
    if (-not $nic) { return $null }
    $props = $nic.GetIPProperties()
    $ip = ($props.UnicastAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' } | Select-Object -First 1).Address
    $gw = ($props.GatewayAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' } | Select-Object -First 1).Address
    $up = "$($nic.OperationalStatus)" -eq 'Up' -and $ip -and "$ip" -notlike '169.254.*'   # 169.254 = sem endereço de verdade
    @{ connected = [bool]$up; ip = $(if ($up) { "$ip" } else { $null }); gateway = $(if ($up -and $gw) { "$gw" } else { $null }); speed = $(if ($up) { [int][math]::Round($nic.Speed / 1e6) } else { $null }); name = $nic.Description }
}

# Cabo, Wi-Fi e Tailscale (placas físicas primeiro; virtuais ficam de fora)
function Get-NetLinks {
    $all = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()
    $cable = $all | Where-Object { "$($_.NetworkInterfaceType)" -eq 'Ethernet' -and $_.Description -notmatch $NOT_PHYSICAL } |
        Sort-Object { "$($_.OperationalStatus)" -ne 'Up' } | Select-Object -First 1
    $wlan = $all | Where-Object { "$($_.NetworkInterfaceType)" -eq 'Wireless80211' -and $_.Description -notmatch $NOT_PHYSICAL } | Select-Object -First 1
    $tail = $all | Where-Object { $_.Description -match 'Tailscale' } | Select-Object -First 1
    @{ cable = (Get-LinkInfo $cable); wifi = (Get-LinkInfo $wlan); tailscale = (Get-LinkInfo $tail) }
}

# Wi-Fi conectado pelo netsh: nome, sinal (%) e faixa (2,4 / 5 / 6 GHz)
function Get-WifiDetails {
    $fields = @{}
    foreach ($line in (netsh wlan show interfaces)) {
        if ($line -match '^\s+(.+?)\s+:\s(.*)$' -and -not $fields.ContainsKey($matches[1].Trim())) { $fields[$matches[1].Trim()] = $matches[2].Trim() }
    }
    $signal = $fields.Values | Where-Object { $_ -match '^\d+%$' } | Select-Object -First 1   # "Sinal"/"Signal": acha pelo formato
    $band   = $fields.Values | Where-Object { $_ -match '^\d+(\.\d+)? GHz$' } | Select-Object -First 1
    @{ ssid = $fields['SSID']; signal = $(if ($signal) { [int]$signal.TrimEnd('%') } else { $null }); band = $band }
}

# Redes salvas no Windows: pela API (wifi.ps1); o netsh fica de reserva
function Get-WifiProfiles {
    $names = Read-WifiProfiles
    if ($null -ne $names) { return ,@($names) }
    @(netsh wlan show profiles | ForEach-Object { if ($_ -match '^\s{4}\S.*?\s+:\s(.+)$') { $matches[1].Trim() } })
}

# Redes por perto (última busca do Windows), com o melhor sinal e a segurança de cada uma; redes ocultas ficam de fora.
# Pela API (wifi.ps1); o netsh fica de reserva (sem segurança: só as salvas conectam, as novas abrem a lista do Windows)
function Get-WifiNearby {
    $found = Read-WifiNearby
    if ($null -ne $found) { return ,@($found) }
    $list = @(); $current = $null
    foreach ($line in (netsh wlan show networks mode=bssid)) {
        if ($line -match '^SSID \d+ : (.*)$') {
            $current = @{ ssid = $matches[1].Trim(); signal = 0; security = 'other'; connectable = $false; profile = $null }
            if ($current.ssid) { $list += $current }
        } elseif ($current -and $line -match ':\s(\d+)%\s*$') {
            $current.signal = [math]::Max($current.signal, [int]$matches[1])
        }
    }
    @($list | Sort-Object { -$_.signal })
}

# Ping sem travar a janela: lê o resultado do ping anterior (se terminou) e dispara o próximo
function Update-Ping($router) {
    foreach ($kind in @('internet', 'router')) {
        $job = $script:pingJobs[$kind]
        if ($job -and $job.task.IsCompleted) {
            $ms = -1
            try { $reply = $job.task.Result; if ("$($reply.Status)" -eq 'Success') { $ms = [int]$reply.RoundtripTime } } catch {}
            $script:pingMs[$kind] = $ms
            $job.ping.Dispose(); $job = $null; $script:pingJobs[$kind] = $null
        }
        if ($job) { continue }
        $target = if ($kind -eq 'internet') { $PING_INTERNET } else { $router }
        if (-not $target) { $script:pingMs[$kind] = $null; continue }
        $pinger = New-Object System.Net.NetworkInformation.Ping
        $script:pingJobs[$kind] = @{ ping = $pinger; task = $pinger.SendPingAsync($target, 1500) }
    }
}

function Send-Network([switch]$Lists) {
    $links = Get-NetLinks
    $wifi = $links.wifi
    $details = if ($wifi -and $wifi.connected) { Get-WifiDetails }
    $router = if ($links.cable -and $links.cable.gateway) { $links.cable.gateway } elseif ($wifi) { $wifi.gateway }
    Update-Ping $router
    if ($Lists) { $script:wifiProfiles = Get-WifiProfiles; $script:wifiNearby = Get-WifiNearby }
    $radio = if ($script:radios) { $script:radios['WiFi'] }
    $ts = $links.tailscale
    Send-ToUi @{
        type      = 'network'
        cable     = $(if ($links.cable) { @{ connected = $links.cable.connected; ip = $links.cable.ip; speed = $links.cable.speed; name = $links.cable.name } } else { $null })
        wifi      = @{
            available = [bool]$wifi
            on        = [bool]($radio -and "$($radio.State)" -eq 'On')
            connected = [bool]($wifi -and $wifi.connected)
            ssid      = $(if ($details) { $details.ssid } else { $null })
            signal    = $(if ($details) { $details.signal } else { $null })
            band      = $(if ($details) { $details.band } else { $null })
            ip        = $(if ($wifi) { $wifi.ip } else { $null })
            speed     = $(if ($wifi) { $wifi.speed } else { $null })
        }
        tailscale = @{ installed = [bool]$ts; connected = [bool]($ts -and $ts.connected -and $ts.ip -like '100.*'); ip = $(if ($ts -and $ts.ip -like '100.*') { $ts.ip } else { $null }) }
        ping      = @{ internet = $script:pingMs.internet; router = $script:pingMs.router }
        nearby    = @($script:wifiNearby | ForEach-Object { @{ ssid = $_.ssid; signal = $_.signal; saved = [bool]($_.profile -or ($script:wifiProfiles -contains $_.ssid)); security = $_.security; connectable = [bool]$_.connectable } })
        saved     = @($script:wifiProfiles)
        scanError = $script:wifiScanError
        scanning  = [bool]$script:wifiScanning
    }
}

$netTimer = New-Object System.Windows.Threading.DispatcherTimer
$netTimer.Interval = [TimeSpan]::FromMilliseconds($NET_MS)
$netTimer.Add_Tick({
    try { $script:netTick++; Send-Network -Lists:($script:netTick % $NET_LIST_EVERY -eq 0) } catch { Write-NotchLog "Rede: $_" }
})

# Logo depois de abrir ou de conectar: relê (o ping e o Wi-Fi novo chegam em menos de 1 s)
$netSoon = New-Object System.Windows.Threading.DispatcherTimer
$netSoon.Interval = [TimeSpan]::FromMilliseconds(900)
$netSoon.Add_Tick({ $netSoon.Stop(); try { Send-Network } catch { Write-NotchLog "Rede: $_" } })

function Set-NetWatch([bool]$on) {
    if (-not $on) { $netTimer.Stop(); $netSoon.Stop(); return }
    Initialize-Radios
    try { Send-Network -Lists } catch { Write-NotchLog "Rede: $_" }
    $script:netTick = 0
    $netTimer.Start(); $netSoon.Start()
}

# Conectar numa rede salva (o nome tem que estar na lista do Windows; nada de comando livre).
# Pela API (wifi.ps1); se ela recusar, o netsh tenta
function Connect-Wifi([string]$name) {
    $saved = Resolve-WifiProfile $name
    if (-not $saved) { return }
    $done = $false
    if (Test-WifiApi) {
        try { $done = ([Notch2.Wifi.Wlan]::Connect($saved, $false) -eq 0) } catch { Write-NotchLog "Wi-Fi (conectar): $($_.Exception.GetType().Name)" }
    }
    if (-not $done -and -not $saved.Contains('"')) {
        try {
            $psi = New-Object System.Diagnostics.ProcessStartInfo 'netsh.exe', "wlan connect name=`"$saved`""
            $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
            [void][System.Diagnostics.Process]::Start($psi)
        } catch { Write-NotchLog "Wi-Fi ($saved): $_" }
    }
    $netSoon.Interval = [TimeSpan]::FromSeconds(3); $netSoon.Stop(); $netSoon.Start()
}

# Wi-Fi: buscar, conectar com senha e esquecer redes (wifi.ps1)
. (Join-Path $PSScriptRoot 'wifi.ps1')

# ---------- AGENDA ----------
# Várias agendas pelo link iCal (Google, Outlook, iCloud...) e "Entrar na call": tudo em agenda.ps1
. (Join-Path $PSScriptRoot 'agenda.ps1')

# ---------- APPS ----------
# Aba Apps: apps fixados, janelas abertas (clique traz para frente) e busca nos apps do Menu Iniciar.
# Abre só apps da lista do Iniciar (shell:AppsFolder) e foca só janelas da lista enviada; fixados ficam no LOCALAPPDATA
try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'apps.cs'))) } catch { Write-NotchLog "Apps (compilar): $_" }
$APPS_FILE       = Join-Path $DATA 'apps.json'   # fixados: [ { id, name } ]
$APPS_MAX_PINNED = 16                            # fixados no máximo
$APPS_LIST_MIN   = 10                            # minutos que a lista do Iniciar vale antes de ler de novo
$APP_ICON_PX     = 64                            # tamanho dos ícones em pixels

$script:startApps     = @()   # [ @{ id; name } ] do Get-StartApps
$script:startAppIds   = @{}   # id -> nome
$script:startAppsAt   = [datetime]::MinValue
$script:iconSources   = @{}   # chave do ícone -> nome que o Windows entende (shell:AppsFolder\... ou .exe)
$script:windowIds     = @{}   # janelas da última lista (só elas podem ser focadas)
$script:windowsSig    = ''
$script:exeNames      = @{}   # .exe -> nome do app (descrição do arquivo)

# Apps do Menu Iniciar (os da Store também); ~0,5 s, então fica guardada por alguns minutos
function Update-StartApps([switch]$Force) {
    if (-not $Force -and ((Get-Date) - $script:startAppsAt).TotalMinutes -lt $APPS_LIST_MIN) { return }
    try {
        $script:startApps = @(Get-StartApps | Where-Object { $_.AppID -and $_.Name } | ForEach-Object { @{ id = [string]$_.AppID; name = [string]$_.Name } })
        $script:startAppIds = @{}
        foreach ($a in $script:startApps) { $script:startAppIds[$a.id] = $a.name }
        $script:startAppsAt = Get-Date
    } catch { Write-NotchLog "Apps: não deu para ler o Menu Iniciar ($_)" }
}

# Chave do ícone de um app do Iniciar ou de um .exe (a interface pede os que vai mostrar)
function Get-AppIconKey([string]$parsing) {
    $key = "app:$parsing"
    $script:iconSources[$key] = $parsing
    $key
}

# Manda os ícones pedidos (só chaves conhecidas; uma vez cada)
function Send-AppIcons($keys) {
    foreach ($key in @($keys)) {
        $key = [string]$key
        if (-not $script:iconSources.ContainsKey($key) -or $script:imageCache.ContainsKey($key)) { continue }
        $ok = $false
        try {
            $w = 0; $h = 0
            $px = [Notch2.Apps.Icons]::Pixels($script:iconSources[$key], $APP_ICON_PX, [ref]$w, [ref]$h)
            if ($px) {
                $bmp = [System.Windows.Media.Imaging.BitmapSource]::Create($w, $h, 96, 96, [System.Windows.Media.PixelFormats]::Pbgra32, $null, $px, $w * 4)
                $enc = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
                $enc.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($bmp))
                $mem = New-Object System.IO.MemoryStream
                $enc.Save($mem)
                Send-Image $key $mem.ToArray()
                $ok = $true
            }
        } catch { Write-NotchLog "Apps (ícone): $_" }
        $script:imageCache[$key] = $ok
    }
}

function Get-PinnedApps {
    try {
        if (Test-Path $APPS_FILE) {
            $data = Get-Content $APPS_FILE -Raw -Encoding UTF8 | ConvertFrom-Json   # na variável: o PowerShell 5.1 não desmonta o array no pipe
            return @($data | Where-Object { $_.id })
        }
    } catch {}
    @()
}

function Send-AppList {
    $apps = @(foreach ($a in $script:startApps) { @{ id = $a.id; name = $a.name; icon = (Get-AppIconKey "shell:AppsFolder\$($a.id)") } })
    $pinned = @(foreach ($p in Get-PinnedApps) {
        @{ id = [string]$p.id; name = [string]$p.name; icon = (Get-AppIconKey "shell:AppsFolder\$($p.id)"); missing = -not $script:startAppIds.ContainsKey([string]$p.id) }
    })
    Send-ToUi @{ type = 'appList'; apps = $apps; pinned = $pinned }
}

# Nome do app de uma janela: a descrição do .exe (ex.: "Visual Studio Code"); sem descrição, o nome do arquivo
function Get-ExeName([string]$path) {
    if (-not $path) { return '' }
    if (-not $script:exeNames.ContainsKey($path)) {
        $name = try { [Diagnostics.FileVersionInfo]::GetVersionInfo($path).FileDescription } catch { $null }
        if (-not $name) { $name = [IO.Path]::GetFileNameWithoutExtension($path) }
        $name = "$name" -replace ' (Internet Browser|Host)$', ''   # "Opera GX Internet Browser" -> "Opera GX"
        $script:exeNames[$path] = "$name".Trim()
    }
    $script:exeNames[$path]
}

# Janelas abertas (mais recente primeiro); só manda quando muda
function Send-Windows([switch]$Force) {
    $list = try { [Notch2.Apps.Windows]::List($PID) } catch { @() }
    $windows = @(foreach ($w in $list) {
        $app = Get-ExeName $w.Path
        $source = $w.Path
        # Apps da Store rodam dentro do ApplicationFrameHost: acha o app do Iniciar pelo título da janela
        if ($w.Path -match '\\ApplicationFrameHost\.exe$') {
            $match = $script:startApps | Where-Object { $w.Title -eq $_.name -or $w.Title.EndsWith("- $($_.name)") } | Sort-Object { $_.name.Length } -Descending | Select-Object -First 1
            if ($match) { $app = $match.name; $source = "shell:AppsFolder\$($match.id)" }
        }
        @{ id = [string]$w.Handle; title = $w.Title; app = $app; icon = $(if ($source) { Get-AppIconKey $source } else { $null }) }
    })
    $sig = ($windows | ForEach-Object { "$($_.id)|$($_.title)" }) -join "`n"
    if (-not $Force -and $sig -eq $script:windowsSig) { return }
    $script:windowsSig = $sig
    $script:windowIds = @{}
    foreach ($w in $windows) { $script:windowIds[$w.id] = $true }
    Send-ToUi @{ type = 'windows'; windows = $windows }
}

$appsTimer = New-Object System.Windows.Threading.DispatcherTimer
$appsTimer.Interval = [TimeSpan]::FromSeconds(1.5)
$appsTimer.Add_Tick({ Send-Windows })

# Aba Apps aberta: lista do Iniciar, fixados e janelas; fechada: para de ler
function Set-AppsWatch([bool]$on) {
    if ($on) { Update-StartApps; Send-AppList; Send-Windows -Force; $appsTimer.Start() }
    else { $appsTimer.Stop() }
}

function Invoke-AppsAction($msg) {
    switch ($msg.type) {
        'appIcons' { Send-AppIcons $msg.keys }
        'appLaunch' {
            $id = [string]$msg.id
            if (-not $script:startAppIds.ContainsKey($id)) { Write-NotchLog 'Apps: app fora da lista do Iniciar'; return }
            Set-KeyboardMode $false -NoRestore
            try { Start-Process -FilePath 'explorer.exe' -ArgumentList "`"shell:AppsFolder\$id`"" } catch { Write-NotchLog "Apps: não abriu $($script:startAppIds[$id]) ($_)" }
        }
        'windowFocus' {
            $id = [string]$msg.id
            if (-not $script:windowIds.ContainsKey($id)) { return }
            Set-KeyboardMode $false -NoRestore
            [void][Notch2.Native]::FocusWindow([IntPtr][long]$id)
        }
        'appPin' {
            $id = [string]$msg.id
            $pinned = @(Get-PinnedApps | Where-Object { [string]$_.id -ne $id })
            if ($msg.on) {
                if (-not $script:startAppIds.ContainsKey($id) -or $pinned.Count -ge $APPS_MAX_PINNED) { Send-AppList; return }
                $pinned += [pscustomobject]@{ id = $id; name = $script:startAppIds[$id] }
            }
            $null = New-Item -ItemType Directory -Force -Path $DATA
            [IO.File]::WriteAllText($APPS_FILE, (ConvertTo-Json @($pinned) -Compress), (New-Object Text.UTF8Encoding $false))
            Send-AppList
        }
    }
}

# ---------- BATERIA DOS ACESSÓRIOS ----------
# Mouse, fone e controle sem fio (receptor USB pelo HID; Bluetooth pelo nível que o Windows guarda): lido em segundo plano (battery.cs), só leitura
try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'battery.cs'))) } catch { Write-NotchLog "Bateria (compilar): $_" }
$BATTERY_EVERY_MIN = 2    # minutos entre leituras
$BATTERY_FRESH_S   = 30   # aba Note aberta: lê de novo se a última leitura tem mais que isso

$script:batteryTask    = $null
$script:batteryDevices = @()
$script:batteryAt      = [datetime]::MinValue

function Send-Battery { Send-ToUi @{ type = 'battery'; devices = @($script:batteryDevices) } }

function Start-BatteryRead {
    if ($script:batteryTask) { return }
    try {
        $script:batteryTask = [Notch2.Battery.Reader]::ReadAsync()
        $batteryPoll.Start()
    } catch { Write-NotchLog "Bateria: $_" }
}

$batteryPoll = New-Object System.Windows.Threading.DispatcherTimer
$batteryPoll.Interval = [TimeSpan]::FromMilliseconds(300)
$batteryPoll.Add_Tick({
    $task = $script:batteryTask
    if (-not $task -or -not $task.IsCompleted) { return }
    $batteryPoll.Stop()
    $script:batteryTask = $null
    if ($task.IsFaulted) { Write-NotchLog "Bateria: $($task.Exception.InnerException.Message)"; return }
    $script:batteryAt = Get-Date
    $script:batteryDevices = @(foreach ($d in $task.Result) {
        @{ id = $d.Id; name = $d.Name; kind = $d.Kind; level = $(if ($d.Level -ge 0) { $d.Level } else { $null }); charging = $d.Charging; hasBattery = -not $d.NoBattery }
    })
    Send-Battery
})

$batteryTimer = New-Object System.Windows.Threading.DispatcherTimer
$batteryTimer.Interval = [TimeSpan]::FromMinutes($BATTERY_EVERY_MIN)
$batteryTimer.Add_Tick({ Start-BatteryRead })
$batteryTimer.Start()

# Aba Note aberta: manda o que tem e lê de novo se estiver velho
function Request-Battery {
    Send-Battery
    if (((Get-Date) - $script:batteryAt).TotalSeconds -gt $BATTERY_FRESH_S) { Start-BatteryRead }
}

Start-BatteryRead

. (Join-Path $PSScriptRoot 'bluetooth.ps1')
. (Join-Path $PSScriptRoot 'docker.ps1')

# ---------- MODO JOGO E TELA CHEIA ----------
# Config do Modo Jogo (config.json, seção modoJogo) editada pela interface
# Tela cheia (jogo, vídeo): o notch some e volta quando sai da tela cheia
# Modo Jogo ativo: a interface não mostra avisos (o hook.js também não espera clique no notch)
# Config do notch (Ajustes e Modo Jogo): fica só nesta máquina, fora do repositório
$CONFIG_FILE = Join-Path $DATA 'config.json'
$OLD_CONFIG  = Join-Path (Split-Path $ROOT -Parent) 'notch-config.json'   # onde ficava antes (no repositório)
if (-not (Test-Path $CONFIG_FILE) -and (Test-Path $OLD_CONFIG)) {
    try { $null = New-Item -ItemType Directory -Force -Path $DATA; Copy-Item $OLD_CONFIG $CONFIG_FILE; Write-NotchLog 'Config copiada do repositório para o LOCALAPPDATA' } catch { Write-NotchLog "Config (copiar): $_" }
}

# Nunca fechados no Modo Jogo (regra do Gustavo): jogo, plataformas, anti-cheats, música, periféricos, Avell, Windows, terminais
$PROTECTED = @(
    'steam*', 'cs2', 'discord*', '*faceit*', '*gamersclub*', 'GCAC*', 'vgc*', 'EasyAntiCheat*', 'BEService*', 'Spotify*',
    'Razer*', 'nvidia*', 'NVDisplay*', 'ControlCenter*', 'explorer', 'WindowsTerminal', 'OpenConsole', 'powershell',
    'pwsh', 'cmd', 'conhost', 'ApplicationFrameHost', 'TextInputHost', 'ShellExperienceHost', 'StartMenuExperienceHost',
    'SearchHost', 'LockApp', 'SystemSettings', 'msedgewebview2'
)
# Apps de segundo plano (sem janela) que valem a pena encerrar para jogar: processo -> nome mostrado
$BACKGROUND = [ordered]@{
    'Docker Desktop'    = 'Docker Desktop'
    'OneDrive'          = 'OneDrive'
    'ms-teams'          = 'Microsoft Teams'
    'EpicGamesLauncher' = 'Epic Games'
    'browser_assistant' = 'Opera GX Assistant'
}

function Test-Protected([string]$name) { foreach ($p in $PROTECTED) { if ($name -like $p) { return $true } }; $false }

function Read-NoteConfig {
    try { Get-Content $CONFIG_FILE -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json } catch { $null }
}

# JSON com indentação de 2 espaços e listas simples numa linha (o ConvertTo-Json do PS 5.1 indenta torto e suja o diff)
function ConvertTo-NoteJson($value, [int]$level = 0) {
    $pad = '  ' * ($level + 1)
    if ($null -eq $value) { return 'null' }
    if ($value -is [bool]) { return $(if ($value) { 'true' } else { 'false' }) }
    if ($value -is [string]) { return (ConvertTo-Json $value) }
    if ($value -is [ValueType]) { return ([Convert]::ToString($value, [Globalization.CultureInfo]::InvariantCulture)) }
    if ($value -is [System.Collections.IDictionary] -or $value -is [PSCustomObject]) {
        # pares numa lista (com uma chave só, o "if" desembrulhava o par e o JSON saía quebrado)
        $pairs = New-Object System.Collections.ArrayList
        if ($value -is [System.Collections.IDictionary]) { foreach ($entry in $value.GetEnumerator()) { [void]$pairs.Add(@($entry.Key, $entry.Value)) } }
        else { foreach ($prop in $value.PSObject.Properties) { [void]$pairs.Add(@($prop.Name, $prop.Value)) } }
        $items = @(foreach ($pair in $pairs) { "$pad$(ConvertTo-Json ([string]$pair[0])): $(ConvertTo-NoteJson $pair[1] ($level + 1))" })
        if (-not $items.Count) { return '{}' }
        return "{`n" + ($items -join ",`n") + "`n" + ('  ' * $level) + '}'
    }
    if ($value -is [System.Collections.IEnumerable]) {
        return '[' + (@($value | ForEach-Object { ConvertTo-NoteJson $_ ($level + 1) }) -join ', ') + ']'
    }
    ConvertTo-Json ([string]$value)
}

# Troca uma seção do config.json e mantém as outras
function Save-NoteConfigSection([string]$name, $section) {
    $configRoot = [ordered]@{}
    $current = Read-NoteConfig
    if ($current) { foreach ($p in $current.PSObject.Properties) { $configRoot[$p.Name] = $p.Value } }
    $configRoot[$name] = $section
    $null = New-Item -ItemType Directory -Force -Path $DATA
    try { [IO.File]::WriteAllText($CONFIG_FILE, (ConvertTo-NoteJson $configRoot) + "`n", (New-Object System.Text.UTF8Encoding $false)) }
    catch { Write-NotchLog "Config ($name): $_" }
}

# Manda a config + apps para marcar: abertos com janela, de segundo plano rodando e os já marcados (mesmo fechados)
function Send-GameConfig {
    $cfg = (Read-NoteConfig).modoJogo
    $close = @($cfg.fecharApps | Where-Object { $_ })
    $kill = @($cfg.encerrarSegundoPlano | Where-Object { $_ })
    $apps = [ordered]@{}
    foreach ($p in Get-Process | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero -and $_.MainWindowTitle }) {
        $n = $p.ProcessName
        if ($apps.Contains($n) -or (Test-Protected $n) -or $p.Id -eq $PID) { continue }
        # Nome: descrição do exe; sem ela (apps da Store), o título da janela se for curto; senão o processo
        $label = $p.Description
        if (-not $label -or $label -eq $n) { $label = if ($p.MainWindowTitle.Length -le 30) { $p.MainWindowTitle } else { $n } }
        $apps[$n] = [ordered]@{ process = $n; name = $label; kind = 'window'; running = $true; icon = (Get-IconKey $n) }
    }
    foreach ($n in $BACKGROUND.Keys) {
        if (-not $apps.Contains($n) -and (Get-Process -Name $n -ErrorAction SilentlyContinue)) {
            $apps[$n] = [ordered]@{ process = $n; name = $BACKGROUND[$n]; kind = 'background'; running = $true; icon = (Get-IconKey $n) }
        }
    }
    foreach ($n in $close) { if (-not $apps.Contains($n)) { $apps[$n] = [ordered]@{ process = $n; name = $n; kind = 'window'; running = $false; icon = $null } } }
    foreach ($n in $kill) {
        if (-not $apps.Contains($n)) {
            $label = if ($BACKGROUND.Contains($n)) { $BACKGROUND[$n] } else { $n }
            $apps[$n] = [ordered]@{ process = $n; name = $label; kind = 'background'; running = $false; icon = $null }
        }
    }
    Send-ToUi @{
        type       = 'gameConfig'
        closeApps  = $close
        killApps   = $kill
        stopWsl    = [bool]$cfg.desligarWSL
        avellTurbo = [bool]$cfg.avellTurbo
        hasAvell   = $HAS_AVELL
        anticheatPause = [bool]$cfg.pausarFpsComAnticheat
        apps       = @($apps.Values)
    }
}

# Grava a seção modoJogo (mantém o resto do arquivo); só nomes de processo válidos e nunca os protegidos
function Save-GameConfig($msg) {
    $clean = {
        param($list)
        @($list | Where-Object { $_ -is [string] -and $_ -match '^[\w .\-]{1,64}$' -and -not (Test-Protected $_) } | Select-Object -Unique -First 50)
    }
    Save-NoteConfigSection 'modoJogo' ([ordered]@{
        fecharApps           = @(& $clean $msg.closeApps)
        encerrarSegundoPlano = @(& $clean $msg.killApps)
        desligarWSL          = [bool]$msg.stopWsl
        avellTurbo           = [bool]$msg.avellTurbo
        pausarFpsComAnticheat = [bool]$msg.anticheatPause
    })
    $script:anticheatPause = [bool]$msg.anticheatPause
    Update-FpsNeed
}

# Segundo plano: o que abre com o Windows e o que está rodando (background.ps1)
. (Join-Path $PSScriptRoot 'background.ps1')

# ---------- AJUSTES DO NOTCH ----------
# Seção "notch" do config.json: tamanho (P/M/G), exibição (fixo/dinamico), o que aparece no notch fechado, avisos de uso da IA e Neko
. (Join-Path $PSScriptRoot 'settings-extra.ps1')   # conversões puras de avisosUso e neko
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

# ---------- POSIÇÃO (arrastar) ----------
# O notch pode deslizar no topo ou virar uma ilha flutuante. A janela anda junto; perto da borda da tela ela para
# e o notch anda dentro dela (dx, em px de CSS, que a interface usa para desenhar fora do centro)
$SNAP_Y = 60         # notch solto a menos disso do topo (DIPs) gruda no topo
$CENTER_SNAP = 24    # no topo, a menos disso do centro (DIPs) volta a ser "centralizado"
$EDGE_MARGIN = 90    # o centro do notch fica a pelo menos isso da borda (DIPs, antes do zoom)
$ISLAND_TOP = 30     # na ilha, o notch fica 30 px de CSS afastado da borda da janela (espaço do brilho; igual ao GLOW_MARGIN da interface)
$PILL_H = 34         # altura do notch fechado (px de CSS); o cursor fica no meio dele ao arrastar
$DOCK_EDGE_GAP = 6   # modo dock: folga até a borda da tela (px de CSS)
$DOCK_PILL_H = 40    # modo dock: altura do notch fechado (px de CSS; igual ao DOCK_H da interface)
$script:edgeGap = $ISLAND_TOP   # folga em uso agora (muda com o modo dock)
$script:pillH = $PILL_H         # altura do notch fechado em uso agora (muda com o modo dock)
$script:place = @{ x = $null; y = 0; floating = $false }   # x = $null: centralizado
$script:dragging = $false
$script:placeSent = ''

# Modo dock: dock ligado e na posição barra (ou com onde = 'sempre'). A interface usa a mesma regra (isDockMode)
function Test-DockMode { Test-DockModeFor $script:notchSettings.dock (Test-NotchBarPlace) }

# Folga e altura do notch conforme o modo dock (usadas por Move-NotchTo e mandadas à interface)
function Update-DockMetrics {
    if (Test-DockMode) { $script:edgeGap = $DOCK_EDGE_GAP; $script:pillH = $DOCK_PILL_H }
    else { $script:edgeGap = $ISLAND_TOP; $script:pillH = $PILL_H }
}

# Põe o notch com o centro em $cx e o topo em $top (DIPs da tela atual: pixels / escala dela), dentro da tela atual
function Move-NotchTo([double]$cx, [double]$top, [bool]$floating) {
    Update-DockMetrics
    $z = $script:zoomFactor
    $gapPx = $script:edgeGap * $z
    $m = Get-ActiveMonitor
    $screenL = $m.left; $screenR = $m.left + $m.width; $screenT = $m.top
    $bottom = $m.bottom
    $margin = $EDGE_MARGIN * $z
    $cx = [math]::Max($screenL + $margin, [math]::Min($screenR - $margin, $cx))
    $left = [math]::Max($screenL, [math]::Min($screenR - $win.Width, $cx - $win.Width / 2))
    $winTop = $screenT
    $up = $false
    $y = $screenT
    if ($floating) {
        # Metade de baixo da tela: o painel abre para cima (notch no pé da janela)
        $pillPx = $script:pillH * $z
        $up = ($top + $pillPx / 2) -gt (($screenT + $bottom) / 2)
        if ($up) {
            $top = [math]::Min($top, $bottom - $pillPx - $gapPx)
            $winTop = [math]::Max($screenT, $top + $pillPx + $gapPx - $win.Height)
            $y = $winTop + $win.Height - $pillPx - $gapPx
        } else {
            $winTop = [math]::Max($screenT, [math]::Min($bottom - $win.Height, $top - $gapPx))
            $y = $winTop + $gapPx
        }
    }
    if ($script:hwnd -eq [IntPtr]::Zero) { $win.Left = $left; $win.Top = $winTop }
    else { [Notch2.Native]::MoveTo($script:hwnd, [int]($left * $m.scale), [int]($winTop * $m.scale)) }
    $script:place = @{ x = $cx; y = $y; floating = $floating; up = $up }
    $script:placeDx = [math]::Round(($cx - ($left + $win.Width / 2)) / $z)
    Send-Placement
}

# Conta para a interface onde o notch está (só quando muda)
function Send-Placement([switch]$Force) {
    $p = $script:notchSettings.posicao
    $msg = @{ type = 'placement'; dx = [int]$script:placeDx; floating = [bool]$script:place.floating; up = [bool]$script:place.up; dragging = $script:dragging; moved = [bool]$p; bar = (Test-NotchBarPlace); edgeGap = [int]$script:edgeGap }
    $key = "$($msg.dx)|$($msg.floating)|$($msg.up)|$($msg.dragging)|$($msg.moved)|$($msg.bar)|$($msg.edgeGap)"
    if ($Force -or $key -ne $script:placeSent) { $script:placeSent = $key; Send-ToUi $msg }
}

# Volta para o lugar salvo na tela dele (ou centro do topo); relê as telas antes
function Restore-NotchPlace {
    Update-NotchMonitors
    $m = $script:monitor
    $p = $script:notchSettings.posicao
    if ($p) { Move-NotchTo ($m.left + $p.x * $m.width) ($m.top + $p.y * ($m.bottom - $m.top)) $p.flutuante }
    else { Move-NotchTo ($m.left + $m.width / 2) $m.top $false }
}

# Arrastar: a interface avisa o começo; daqui em diante o host segue o cursor até soltar o botão
$dragTimer = New-Object System.Windows.Threading.DispatcherTimer
$dragTimer.Interval = [TimeSpan]::FromMilliseconds(15)
$dragTimer.Add_Tick({
    try {
        $c = [Notch2.Native]::Cursor()
        Select-MonitorAt $c[0] $c[1]   # passou para outra tela: o notch vai junto
        $x = $c[0] / $script:monitor.scale
        $top = $c[1] / $script:monitor.scale - $script:pillH / 2 * $script:zoomFactor
        Move-NotchTo $x $top (($top - $script:monitor.top) -ge $SNAP_Y)
        if (-not [Notch2.Native]::PrimaryButtonDown()) { Stop-NotchDrag }
    } catch { Write-NotchLog "Arrastar: $_"; Stop-NotchDrag }
})

function Start-NotchDrag {
    if ($script:dragging) { return }
    $script:dragging = $true
    Send-Placement
    $dragTimer.Start()
}

# Soltou: perto do centro do topo volta a "centralizado"; grava a posição
function Stop-NotchDrag {
    if (-not $script:dragging) { return }
    $dragTimer.Stop()
    $script:dragging = $false
    $p = $script:place
    $m = $script:monitor
    $center = $m.left + $m.width / 2
    if (-not $p.floating -and [math]::Abs($p.x - $center) -lt $CENTER_SNAP) { $script:notchSettings.Remove('posicao') }
    else {
        $script:notchSettings.posicao = [ordered]@{
            x = [math]::Round(($p.x - $m.left) / $m.width, 4)
            y = [math]::Round([math]::Max(0.0, ($p.y - $m.top) / ($m.bottom - $m.top)), 4)
            flutuante = $p.floating
        }
    }
    Save-NotchSection -Here   # fica nesta tela (monitors.ps1)
    Restore-NotchPlace
    Send-Placement -Force
}

# Menu "Voltar pro centro"
function Reset-NotchPlace {
    $script:notchSettings.Remove('posicao')
    Save-NotchSection -Here
    Restore-NotchPlace
    Send-Placement -Force
}

# Aplica tudo: zoom e o leitor de CPU/RAM para o notch fechado
function Use-NotchSettings {
    Set-NotchZoom $script:notchSettings.tamanho
    if ($script:notchSettings.fechado.sistema) { [void][Notch2.Sys]::CpuPercent(); $miniSystemTimer.Start() } else { $miniSystemTimer.Stop() }
    Update-FpsNeed
    Sync-TaskbarHidden
    Sync-WinKey     # liga/desliga a captura da tecla Win conforme os Ajustes (winkey.ps1)
    Sync-Watchdog   # vigia que reabre o notch se cair com a barra escondida (maintenance.ps1)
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

# CPU e RAM para o chip do notch fechado (a cada 3 s; só se o item "sistema" estiver ligado)
$miniSystemTimer = New-Object System.Windows.Threading.DispatcherTimer
$miniSystemTimer.Interval = [TimeSpan]::FromSeconds(3)
function Send-MiniSystem {
    try {
        $mem = [Notch2.Sys]::Memory()
        Send-ToUi @{ type = 'miniSystem'; cpu = [Notch2.Sys]::CpuPercent(); ram = [math]::Round(100 * $mem[0] / $mem[1]) }
    } catch { Write-NotchLog "Mini sistema: $_" }
}
$miniSystemTimer.Add_Tick({ Send-MiniSystem })

# Modo Jogo ligou/desligou? App em tela cheia na frente? (chamado pelo StateWatch só quando muda)
$script:gameOn = $null
$script:fullscreen = $false
$script:displayKey = $null

# Telas mudaram (monitor ligado/desligado, arranjo, resolução): a janela do WebView2 não volta a desenhar e a escala fica velha.
# Espera 3 s sem mudança e reinicia o notch (nova instância com -Reinicio; esta fecha)
$displayTimer = New-Object System.Windows.Threading.DispatcherTimer
$displayTimer.Interval = [TimeSpan]::FromSeconds(3)
$displayTimer.Add_Tick({
    $displayTimer.Stop()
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
        if ($null -eq $script:displayKey) { $script:displayKey = $display }
        elseif ($display -ne $script:displayKey) { $script:displayKey = $display; $displayTimer.Stop(); $displayTimer.Start() }
        $on = $script:stateWatch.GameOn
        if ($on -ne $script:gameOn) { $script:gameOn = $on; Send-ToUi @{ type = 'game'; on = $on }; Update-FpsNeed }
        $fs = $script:stateWatch.Fullscreen
        if ($fs -ne $script:fullscreen) {
            $script:fullscreen = $fs
            if ($fs) {
                Set-TaskbarGuardVisible $false                                # faixa da barra escondida some junto
                Update-FpsNeed
                Start-GameRun                                                 # mede o FPS do app em tela cheia (resumo ao sair)
            } else {
                Set-TaskbarGuardVisible $true
                Stop-GameRun
            }
            Write-NotchLog "Tela cheia: $fs"
        }
        Update-FullscreenHide   # o notch some só se a tela cheia é na tela dele (monitors.ps1)
        Sync-WinKey             # Modo Jogo ou tela cheia pausam a tecla Win (winkey.ps1)
    } catch { Write-NotchLog "Modo Jogo / tela cheia: $_" }
}

. (Join-Path $PSScriptRoot 'taskbar.ps1')   # barra do Windows: esconder, faixa de proteção, posição "barra" e atalhos
. (Join-Path $PSScriptRoot 'monitors.ps1')  # telas: posição por tela, mover para outra tela, tela cheia por tela
. (Join-Path $PSScriptRoot 'dock.ps1')      # dock: janelas abertas, fixados, status e reserva de espaço na base

# ---------- FPS ----------
# Medidor por eventos do Windows (fps.cs). Só fica ligado quando precisa:
# - jogo em tela cheia (resumo ao sair: FPS médio, 1% low, temperatura máxima da GPU)
# - Modo Jogo com o jogo em janela (FPS ao vivo no notch fechado, item "fps" dos Ajustes)
try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'fps.cs'))) } catch { Write-NotchLog "FPS (compilar): $_" }
# Apps que ficam em tela cheia mas não são jogo (sem resumo)
$NOT_GAMES = 'opera', 'chrome', 'msedge', 'firefox', 'brave', 'vivaldi', 'vlc', 'mpc-hc64', 'mpc-be64', 'PotPlayerMini64', 'wmplayer',
    'Video.UI', 'Microsoft.Media.Player', 'Spotify', 'Discord', 'Code', 'explorer', 'ApplicationFrameHost', 'msedgewebview2', 'POWERPNT', 'Notion'
$SUMMARY_MIN_S = 60     # partida mais curta que isso não gera resumo
$script:fpsMeter = $null
$script:fpsDenied = $false   # sem permissão: não tenta de novo até reiniciar o host
$script:fpsRun = $null       # partida em tela cheia sendo medida
$script:fpsSent = -1
# Anti-cheats (processos que só rodam com o anti-cheat ativo): FACEIT AC e Gamers Club AC
$ANTICHEATS = 'faceitclient', 'faceitservice', 'GCAC'
$script:anticheatPause = [bool](Read-NoteConfig).modoJogo.pausarFpsComAnticheat   # Modo Jogo: "Pausar FPS com anti-cheat"
$script:fpsTicks = 0

# Opção ligada e algum anti-cheat aberto: o notch não abre sessão de eventos (nenhuma leitura de FPS)
function Test-AnticheatBlock {
    $script:anticheatPause -and [bool](Get-Process -Name $ANTICHEATS -ErrorAction SilentlyContinue)
}

# Abre a sessão de eventos (devolve $true se está aberta)
function Start-FpsMeter {
    if ($script:fpsMeter) { return $true }
    if ($script:fpsDenied -or -not ('Notch2.FpsMeter' -as [type])) { return $false }
    try { $script:fpsMeter = New-Object Notch2.FpsMeter; return $true }
    catch {
        if ($_.Exception.InnerException.NativeErrorCode -eq 5) {
            $script:fpsDenied = $true
            Write-NotchLog 'FPS: sem permissão (rode scripts\fps-permissao.ps1 como admin e saia/entre no Windows)'
        } else { Write-NotchLog "FPS: $_" }
        return $false
    }
}

function Stop-FpsMeter {
    if (-not $script:fpsMeter) { return }
    try { $script:fpsMeter.Dispose() } catch { Write-NotchLog "FPS (fechar): $_" }
    $script:fpsMeter = $null
}

# Liga/desliga o FPS ao vivo e fecha a sessão quando ninguém usa
function Update-FpsNeed {
    $live = $script:gameOn -and $script:notchSettings.fechado.fps -and -not $script:fullscreen -and -not (Test-AnticheatBlock)
    if ($live -and (Start-FpsMeter)) { $fpsTimer.Start() }
    else {
        $fpsTimer.Stop()
        if ($script:fpsSent -ne -1) { $script:fpsSent = -1; Send-ToUi @{ type = 'fps'; fps = $null } }
    }
    if (-not $live -and -not $script:fpsRun) { Stop-FpsMeter }
}

# FPS ao vivo do app em primeiro plano (a cada 1 s; manda só quando muda)
$fpsTimer = New-Object System.Windows.Threading.DispatcherTimer
$fpsTimer.Interval = [TimeSpan]::FromSeconds(1)
$fpsTimer.Add_Tick({
    try {
        # a cada 5 s confere se um anti-cheat abriu (com a opção ligada, desliga o FPS ao vivo)
        if ((++$script:fpsTicks % 5) -eq 0 -and (Test-AnticheatBlock)) { Write-NotchLog 'FPS: anti-cheat aberto, pausado'; Update-FpsNeed; return }
        $fg = [Notch2.FpsMeter]::ForegroundPid()
        $fps = 0
        if ($fg -ne $script:fpsMeter.TargetPid) { $script:fpsMeter.TargetPid = $fg } else { $fps = $script:fpsMeter.LiveFps() }
        if ($fps -ne $script:fpsSent) {
            $script:fpsSent = $fps
            Send-ToUi @{ type = 'fps'; fps = $(if ($fps -gt 0) { $fps } else { $null }) }
        }
    } catch { Write-NotchLog "FPS ao vivo: $_" }
})

# Temperatura máxima da GPU durante a partida (nvidia-smi a cada 10 s)
$gameGpuTimer = New-Object System.Windows.Threading.DispatcherTimer
$gameGpuTimer.Interval = [TimeSpan]::FromSeconds(10)
$gameGpuTimer.Add_Tick({
    Update-Gpu
    $temp = $script:gpu.temp
    if ($script:fpsRun -and $null -ne $temp -and ($null -eq $script:fpsRun.gpuMax -or $temp -gt $script:fpsRun.gpuMax)) { $script:fpsRun.gpuMax = $temp }
})

# Entrou em tela cheia: começa a medir o app da frente (se for jogo)
function Start-GameRun {
    try {
        $gamePid = [Notch2.FpsMeter]::ForegroundPid()
        $proc = Get-Process -Id $gamePid -ErrorAction SilentlyContinue
        if (-not $proc -or $proc.ProcessName -in $NOT_GAMES) { return }
        if (Test-AnticheatBlock) { Write-NotchLog "FPS: anti-cheat aberto, sem medir $($proc.ProcessName)"; return }
        if (-not (Start-FpsMeter)) { return }
        $title = $proc.ProcessName
        try { if ($proc.MainModule.FileVersionInfo.FileDescription) { $title = $proc.MainModule.FileVersionInfo.FileDescription } } catch {}
        $script:fpsMeter.TargetPid = 0           # zera mesmo se já media este processo
        $script:fpsMeter.TargetPid = $gamePid
        $script:fpsRun = @{ app = $title; gpuMax = $null }
        $gameGpuTimer.Start()
        Write-NotchLog "FPS: medindo $title ($gamePid)"
    } catch { Write-NotchLog "FPS (início): $_" }
}

# Saiu da tela cheia: manda o resumo (se durou o suficiente)
function Stop-GameRun {
    $run = $script:fpsRun
    if ($run) {
        $gameGpuTimer.Stop()
        $script:fpsRun = $null
        try {
            $s = $script:fpsMeter.Summary()
            Write-NotchLog ("FPS: {0} {1:N0} s, média {2:N0}, 1% low {3:N0}" -f $run.app, $s[1], $s[2], $s[3])
            if ($s[1] -ge $SUMMARY_MIN_S) {
                Send-ToUi @{ type = 'gameSummary'; app = $run.app; seconds = [int]$s[1]; avg = [int][math]::Round($s[2]); low = [int][math]::Round($s[3]); gpuMax = $run.gpuMax }
            }
        } catch { Write-NotchLog "FPS (resumo): $_" }
    }
    Update-FpsNeed
}

# ---------- SOM ----------
# Sons do próprio Windows: Claude terminou, Claude pede algo, foco acabou (só com "som" ligado nos Ajustes e fora do Modo Jogo)
$SOUNDS = @{
    done      = Join-Path $env:WINDIR 'Media\Windows Notify System Generic.wav'
    attention = Join-Path $env:WINDIR 'Media\Windows Notify Messaging.wav'
    focus     = Join-Path $env:WINDIR 'Media\Windows Proximity Notification.wav'
}
function Invoke-NotchSound([string]$kind) {
    if (-not $script:notchSettings.som -or $script:gameOn) { return }
    $file = $SOUNDS[$kind]
    if (-not $file -or -not (Test-Path $file)) { return }
    try { $script:soundPlayer = New-Object System.Media.SoundPlayer $file; $script:soundPlayer.Play() } catch { Write-NotchLog "Som: $_" }   # guardado: tocando em segundo plano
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

# ---------- FILA DE PROMPTS ----------
# Prompts anotados para mandar ao Claude depois. Ficam só nesta máquina (fila.json no LOCALAPPDATA, fora do repositório)
$QUEUE_FILE = Join-Path $DATA 'fila.json'
$QUEUE_MAX = 50          # itens no máximo
$QUEUE_TEXT_MAX = 8000   # caracteres por prompt

function Get-PromptQueue {
    if (-not (Test-Path $QUEUE_FILE)) { return @() }
    try { @(Get-Content $QUEUE_FILE -Raw -Encoding UTF8 | ConvertFrom-Json | ForEach-Object { $_ } | Where-Object { $_.id -and $_.texto }) }
    catch { Write-NotchLog "Fila: $_"; @() }
}

function Save-PromptQueue($entries) {
    # sessao: sessão de destino do Claude Code (vazio = qualquer uma; veja queue-dispatch.ps1)
    $clean = @($entries | ForEach-Object { [ordered]@{ id = [string]$_.id; texto = [string]$_.texto; criado = [string]$_.criado; sessao = [string]$_.sessao } })
    [IO.File]::WriteAllText($QUEUE_FILE, (ConvertTo-Json -InputObject $clean -Depth 3), (New-Object Text.UTF8Encoding $false))
}

function Send-PromptQueue {
    Send-ToUi @{ type = 'queue'; items = @(Get-PromptQueue | ForEach-Object { @{ id = $_.id; text = $_.texto; session = [string]$_.sessao } }) }
}

function Add-PromptQueue([string]$text, [string]$session) {
    $text = $text.Trim()
    if (-not $text) { return }
    if ($text.Length -gt $QUEUE_TEXT_MAX) { $text = $text.Substring(0, $QUEUE_TEXT_MAX) }
    if ($session -notmatch '^[\w-]+$') { $session = '' }
    $entry = [ordered]@{ id = [guid]::NewGuid().ToString('n').Substring(0, 12); texto = $text; criado = (Get-Date).ToString('s'); sessao = $session }
    Save-PromptQueue (@(Get-PromptQueue) + $entry | Select-Object -Last $QUEUE_MAX)
}

function Remove-PromptQueue([string]$id) {
    Save-PromptQueue @(Get-PromptQueue | Where-Object { $_.id -ne $id })
}

# Sobe um item uma posição dentro da seção dele (troca com o item anterior do mesmo destino)
function Move-PromptQueueUp([string]$id) {
    $entries = [System.Collections.ArrayList]@(Get-PromptQueue)
    for ($i = 1; $i -lt $entries.Count; $i++) {
        if ($entries[$i].id -ne $id) { continue }
        for ($j = $i - 1; $j -ge 0; $j--) {
            if ([string]$entries[$j].sessao -ceq [string]$entries[$i].sessao) { $tmp = $entries[$j]; $entries[$j] = $entries[$i]; $entries[$i] = $tmp; break }
        }
        break
    }
    Save-PromptQueue $entries
}

# Usar: copia o prompt, tira da fila e traz o VS Code (do projeto, se souber qual) para frente;
# sessão do Claude Desktop (origin = desktop): traz o app Claude
function Use-PromptQueue([string]$id, [string]$project, [string]$origin) {
    $entry = Get-PromptQueue | Where-Object { $_.id -eq $id } | Select-Object -First 1
    if (-not $entry) { return }
    try { [System.Windows.Clipboard]::SetText([string]$entry.texto) } catch { Write-NotchLog "Fila (copiar): $_"; return }
    Remove-PromptQueue $id
    Set-KeyboardMode $false -NoRestore
    if ($origin -eq 'desktop') { Show-ClaudeDesktop; return }
    $h = [IntPtr]::Zero
    if ($project) { $h = [Notch2.Native]::FindWindowContaining($project, 'Visual Studio Code') }
    if ($h -eq [IntPtr]::Zero) { $h = [Notch2.Native]::FindWindowContaining('Visual Studio Code', $null) }
    if (-not [Notch2.Native]::FocusWindow($h)) { Write-NotchLog "Fila: VS Code não encontrado" }
}

# Colar: o que estiver copiado vira um item da fila
function Add-PromptQueueFromClipboard([string]$session) {
    try { Add-PromptQueue ([System.Windows.Clipboard]::GetText()) $session } catch { Write-NotchLog "Fila (colar): $_" }
}

# Destino por item e oferta do próximo item no hook Stop
. (Join-Path $PSScriptRoot 'queue-dispatch.ps1')
. (Join-Path $PSScriptRoot 'usage.ps1')    # uso da IA e status line do Claude Code
. (Join-Path $PSScriptRoot 'agents.ps1')   # subagentes do Claude Code
. (Join-Path $PSScriptRoot 'winkey.ps1')   # tecla Win: captura e atalhos que abrem partes do notch
. (Join-Path $PSScriptRoot 'tray.ps1')     # bandeja do Windows: ícones e ações (Apps › Segundo plano)
. (Join-Path $PSScriptRoot 'capabilities.ps1')  # o que este host sabe fazer (mandado à interface no ready)
. (Join-Path $PSScriptRoot 'integration.ps1')   # saúde da integração com o Claude Code (hooks, status line, terminal do VS Code)
. (Join-Path $PSScriptRoot 'maintenance.ps1')   # Ajustes › Sobre: versão, atualizar, reiniciar, log

# Mensagens da interface (JSON): ready | bounds | ping | stats | panel | permission | focus | media | mediaFocus | quit
#                                deviceWatch | brightness | volume | mute | radio | gameMode | avell | powerMode | launch | kbLayout
#                                gameConfig | gameConfigSave | notchConfig | notchConfigSave | dragStart | dragEnd | resetPlace
#                                keyboard | queue | queueAdd | queuePaste | queueTarget | queueRemove | queueUp | queueUse | sound
#                                audioWatch | audioDefault | audioApp | micMute | soundTest | micTest | micRecord | netWatch | wifiConnect
#                                agenda | agendaAdd | agendaEdit | agendaRemove | agendaRefresh | meetingOpen | appsWatch | appIcons | appLaunch | windowFocus | appPin
#                                battery | barPlace | taskbarKey | screenMove
#                                bgWatch | bgStartup | bgKill
#                                btWatch | btLink | dockerCheck | dockerWatch | dockerAction | dockerLogs | dockerOpen
#                                usageStatus | usageInstall | dockerProject
#                                claudeHealth | claudeFix | vscodeTerminal | dockWatch | dockClick | dockLaunch | dockWindow | dockPin
#                                wifiScan | wifiJoin | wifiForget | maintenance | shellAck | trayWatch | trayOpen
function Invoke-UiMessage($json) {
    try { $msg = $json | ConvertFrom-Json } catch { return }
    switch ($msg.type) {
        'ready'      { $script:uiReady = $true; Send-ToUi @{ type = 'hello'; version = $VERSION; webview = $script:core.Environment.BrowserVersionString; dpi = $script:scale }; Send-WinKeyState -Force; Sync-WinKey; Update-Claude -Force; Reset-MediaCache; Update-Media; $script:gameOn = $null; if ($script:stateWatch) { Update-ScreenState }; Send-NotchSettings; Send-Placement -Force; Send-Screens -Force; Send-PromptQueue; Send-Agenda; Send-Battery; Start-DesktopQuestions; Start-UsageWatch; Start-AgentsWatch; Send-Capabilities; Start-Integration; Start-DockWatch; if ($script:notchSettings.fechado.sistema) { Send-MiniSystem } }
        'bounds'     { Set-HitRegion $msg.x $msg.y $msg.w $msg.h }
        'ping'       { Send-ToUi @{ type = 'pong'; id = $msg.id } }
        'stats'      { $mem = Get-MemoryStats; Send-ToUi @{ type = 'stats'; hostMb = $mem.hostMb; webviewMb = $mem.webviewMb } }
        'panel'      { Set-PanelOpen ([bool]$msg.open) }
        'permission' { if (Test-DesktopRequest $msg.id) { Invoke-DesktopAnswer $msg } else { Send-PermissionAnswer $msg.id $msg.decision $msg.answers }; Update-Claude -Force }
        'focus'      { if ([string]$msg.origin -eq 'desktop') { Show-ClaudeDesktop } else { Set-ProjectFocus $msg.project } }
        'media'      { Invoke-MediaAction $msg.id $msg.action }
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
        'bgWatch'       { Set-BgWatch ([bool]$msg.on) }
        { $_ -in 'bgStartup', 'bgKill' } { Invoke-BgAction $msg }
        'battery'       { Request-Battery }
        { $_ -in 'appIcons', 'appLaunch', 'windowFocus', 'appPin' } { Invoke-AppsAction $msg }
        { $_ -in 'btWatch', 'btLink' } { Invoke-BluetoothAction $msg }
        { $_ -in 'usageStatus', 'usageInstall' } { Invoke-UsageAction $msg }
        { $_ -in 'dockerCheck', 'dockerWatch', 'dockerAction', 'dockerLogs', 'dockerOpen', 'dockerProject' } { Invoke-DockerAction $msg }
        { $_ -in 'claudeHealth', 'claudeFix', 'vscodeTerminal' } { Invoke-IntegrationAction $msg }
        { $_ -in 'dockWatch', 'dockClick', 'dockLaunch', 'dockWindow', 'dockPin' } { Invoke-DockAction $msg }
        { $_ -in 'wifiScan', 'wifiJoin', 'wifiForget' } { Invoke-WifiAction $msg }
        'maintenance' { Invoke-MaintenanceAction $msg }
        'shellAck'    { Receive-ShellAck ([string]$msg.part) }
        { $_ -in 'trayWatch', 'trayOpen' } { Invoke-TrayAction $msg }
        { $_ -in 'audioDefault', 'audioApp', 'micMute', 'soundTest', 'micTest', 'micRecord' } { Invoke-AudioAction $msg }
        'gameConfig'  { Send-GameConfig }
        'gameConfigSave' { Save-GameConfig $msg; Send-GameConfig }
        'notchConfig'     { Send-NotchSettings }
        'notchConfigSave' { Save-NotchSettings $msg }
        'dragStart'  { Start-NotchDrag }
        'dragEnd'    { Stop-NotchDrag }
        'resetPlace' { Reset-NotchPlace }
        'barPlace'   { Set-NotchBarPlace }
        'screenMove' { Move-NotchToScreen ([string]$msg.key) }
        'taskbarKey' { Invoke-TaskbarShortcut ([string]$msg.key) }
        'keyboard'    { Set-KeyboardMode ([bool]$msg.on) }
        'queue'       { Send-PromptQueue }
        'queueAdd'    { Add-PromptQueue ([string]$msg.text) ([string]$msg.session); Send-PromptQueue; Update-QueueDispatch }
        'queuePaste'  { Add-PromptQueueFromClipboard ([string]$msg.session); Send-PromptQueue; Update-QueueDispatch }
        'queueTarget' { Set-PromptQueueTarget ([string]$msg.id) ([string]$msg.session); Send-PromptQueue; Update-QueueDispatch }
        'queueRemove' { Remove-PromptQueue ([string]$msg.id); Send-PromptQueue; Update-QueueDispatch }
        'queueUp'     { Move-PromptQueueUp ([string]$msg.id); Send-PromptQueue; Update-QueueDispatch }
        'queueUse'    { Use-PromptQueue ([string]$msg.id) ([string]$msg.project) ([string]$msg.origin);Send-PromptQueue; Update-QueueDispatch }
        'sound'       { Invoke-NotchSound ([string]$msg.kind) }
        { $_ -in 'brightness', 'volume', 'mute', 'radio', 'gameMode', 'avell', 'powerMode', 'launch', 'kbLayout' } { Invoke-DeviceAction $msg }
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

        $script:core.add_WebMessageReceived({ param($s, $ev) Invoke-UiMessage $ev.WebMessageAsJson })
        $script:core.add_ProcessFailed({ param($s, $ev) Write-NotchLog "Processo do WebView2 falhou: $($ev.ProcessFailedKind)"; $script:uiReady = $false; Stop-WinKey })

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
    # Vigias em C# (avisos entregues na thread da janela)
    try {
        $script:claudeWatch = New-Object Notch2.FolderWatch($CLAUDE, '*.json', $true, $win.Dispatcher, [Action]{ Update-Claude })
        $script:limitWatch  = New-Object Notch2.FolderWatch($DATA, 'claude-*.json', $false, $win.Dispatcher, [Action]{ Update-Claude })
        $script:stateWatch  = New-Object Notch2.StateWatch($GAME_FLAG, $HEARTBEAT, $win.Dispatcher, [Action]{ Update-ScreenState })
        # Atalho "Notch" com -Reabrir: outra instância gravou reabrir.pedido e espera esta fechar
        $script:reopenWatch = New-Object Notch2.FolderWatch($DATA, 'reabrir.pedido', $false, $win.Dispatcher, [Action]{
            if ([IO.File]::Exists($REOPEN_FLAG)) { Write-NotchLog 'Reabrir: fechando para abrir de novo'; $win.Close() }
        })
    } catch { Write-NotchLog "Vigias: $_" }
    $claudeTimer.Start()
    $mediaTimer.Start()
    Start-QueueDispatch
})

# Ajustes do notch aplicados antes de a janela aparecer (tamanho certo desde o início)
$script:notchSettings = Get-NotchSettings
Use-NotchSettings
$win.Add_Closed({
    $displayTimer.Stop(); $claudeTimer.Stop(); $mediaTimer.Stop(); $deviceTimer.Stop(); $audioTimer.Stop(); $micTestTimer.Stop(); try { [Notch2.Sound.Tester]::StopMic() } catch {}; $netTimer.Stop(); $netSoon.Stop(); $agendaTimer.Stop(); $agendaPoll.Stop(); $appsTimer.Stop(); $batteryTimer.Stop(); $batteryPoll.Stop(); $bgTimer.Stop(); $bgPoll.Stop(); $bgCloseTimer.Stop(); $scriptWatch.Stop(); $trimTimer.Stop(); $miniSystemTimer.Stop(); $dragTimer.Stop(); $screenFsTimer.Stop(); $fpsTimer.Stop(); $gameGpuTimer.Stop(); Stop-FpsMeter; Stop-BluetoothWatch; Stop-DockerWatch; Stop-DesktopQuestions; Stop-UsageWatch; Stop-AgentsWatch; Stop-DockWatch; Stop-Integration; Stop-WinKey; Stop-TrayWatch
    Restore-Taskbar 'notch fechado'; $taskbarPlace.Stop()   # barra do Windows volta como era
    foreach ($w in $script:claudeWatch, $script:limitWatch, $script:stateWatch, $script:reopenWatch) { if ($w) { try { $w.Dispose() } catch {} } }
    Stop-QueueDispatch
    if ($script:gpuProc) { try { $script:gpuProc.Dispose() } catch {} }
    Remove-Item $HEARTBEAT -ErrorAction SilentlyContinue   # hook para de esperar clique e volta ao terminal
    try { $wv.Dispose() } catch {}
    $mutex.ReleaseMutex()
})

[void]$win.ShowDialog()
