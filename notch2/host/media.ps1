# Usa:       Send-ToUi, Send-Image e $props (window.ps1); Write-NotchLog (notch2.ps1); Notch2.Native
# Expõe:     Wait-WinRt, Get-IconKey, $script:imageCache, Update-Media, Reset-MediaCache, Invoke-MediaAction, Set-MediaFocus, $mediaTimer, $mediaSoon, $MEDIA_INTERVAL_MS, $MEDIA_CLOSED_MS
# Mensagens: media (play/pause, next, prev, seek), mediaFocus
# Na carga: pede o gerenciador de mídia do Windows (Wait-WinRt)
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
    if (-not $script:mediaManager -or -not (Test-ModuleOn 'midia')) { return }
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
                canSeek    = [bool]$pb.Controls.IsPlaybackPositionEnabled
                position   = [math]::Round($tl.Position.TotalSeconds, 1)
                duration   = [math]::Round($tl.EndTime.TotalSeconds, 1)
                positionAt = $tl.LastUpdatedTime.ToUnixTimeMilliseconds()
                cover      = Get-CoverKey $props $id
                icon       = Get-IconKey $app.process
            }
        }
        $list = @($list | Sort-Object -Property @{ Expression = { $_.playing }; Descending = $true } | Select-Object -First $MAX_MEDIA)
        $sig = ($list | ForEach-Object { "$($_.id)|$($_.title)|$($_.artist)|$($_.playing)|$($_.duration)|$($_.positionAt)|$($_.cover)|$($_.icon)|$($_.canPrev)|$($_.canNext)|$($_.canSeek)" }) -join ';'
        if ($sig -eq $script:mediaSignature) { return }
        $script:mediaSignature = $sig
        Send-ToUi @{ type = 'media'; sessions = $list }
    } catch { Write-NotchLog "Mídia: $_" }
}

# Posição pedida pela interface (segundos) -> segundos limitados entre 0 e a duração. Só número de verdade vale (texto, booleano, NaN e infinito não); devolve $null se recusar
function ConvertTo-SeekSeconds($value, [double]$duration) {
    if ($null -eq $value -or $value -is [bool] -or $value -is [string] -or $value -is [char] -or $value -isnot [ValueType]) { return $null }
    try { $seconds = [double]$value } catch { return $null }
    if ([double]::IsNaN($seconds) -or [double]::IsInfinity($seconds) -or $duration -le 0) { return $null }
    [math]::Min([math]::Max($seconds, 0.0), $duration)
}

# Pula para um ponto da faixa (só se a sessão deixa: IsPlaybackPositionEnabled). Devolve $true se pediu ao Windows
function Invoke-MediaSeek($session, $position) {
    try {
        if (-not [bool]$session.GetPlaybackInfo().Controls.IsPlaybackPositionEnabled) { return $false }
        $seconds = ConvertTo-SeekSeconds $position ([double]$session.GetTimelineProperties().EndTime.TotalSeconds)
        if ($null -eq $seconds) { return $false }
        [void]$session.TryChangePlaybackPositionAsync([long]($seconds * 10000000))   # o Windows conta em ticks de 100 ns
        return $true
    } catch { Write-NotchLog "Mídia (seek): $($_.Exception.GetType().Name)"; return $false }
}

# Botões: play/pause, próxima, anterior e seek (position em segundos); relê logo depois para a interface responder rápido
function Invoke-MediaAction($id, $action, $position = $null) {
    $s = $script:mediaSessions[$id]
    if (-not $s) { return }
    switch ($action) {
        'playpause' { [void]$s.TryTogglePlayPauseAsync() }
        'next'      { [void]$s.TrySkipNextAsync() }
        'prev'      { [void]$s.TrySkipPreviousAsync() }
        'seek'      { if (-not (Invoke-MediaSeek $s $position)) { return } }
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
