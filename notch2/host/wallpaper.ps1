# ---------- VIDRO FOSCO: PAPEL DE PAREDE ----------
# O "vidro" do notch mostra as cores do papel de parede da tela dele, desfocado e parado (não as janelas de trás). A interface só pede com o
# Vidro ligado nos Ajustes (wallpaperWatch). Com o Vidro em "Não" este módulo não lê nada e não guarda nada.
# - Arquivo da tela: IDesktopWallpaper pelo CLSID (wallpaper.cs); sem o COM, HKCU\Control Panel\Desktop\WallPaper. Sem arquivo (cor sólida, papel de
#   parede animado de terceiros, formato que o WPF não abre): image = $null e a interface usa o fundo do Estilo.
# - A imagem é cortada no formato da tela (preenchimento, como o Windows "Preencher") e decodificada já pequena (DecodePixelWidth), em JPEG na MEMÓRIA:
#   uns 2 KB por tela. Nada vai para disco. Vai pela mensagem `image` com a chave "wallpaper:<resumo>" (o resumo é um hash do caminho, da data e do formato:
#   o caminho nunca aparece na chave, no log nem na interface). O espelho do celular não recebe (phone-mirror.ps1 pula "wallpaper:").
# - SEM timer. Releitura do arquivo no máximo 1x por minuto por tela, ao ligar o vigia, quando o notch (ou o dock de "Os dois") muda de lugar ou de tela e ao abrir
#   o painel. Entre uma leitura e outra só a geometria (x, y, w, h) é reenviada, e só se mudou. Arrastando o notch nada é enviado (a interface esconde o vidro
#   e, ao soltar, a posição nova vai de uma vez).
# - Privacidade: o log só leva o tamanho do JPEG e a extensão do arquivo; erro do WPF/COM entra só com o tipo da exceção (a mensagem leva o caminho).
# Mensagem U->H: wallpaperWatch { on }. H->U: wallpaper { image: chave|null, w, h, x, y [, dock: { x, y }] }, em px de CSS: w x h = tamanho da tela do notch;
#   x, y = canto de cima à esquerda da janela do notch dentro dela; dock = o mesmo para a janela do dock de "Os dois" (mesma tela)
# Usa: $script:monitor, $script:zoomFactor, $script:dragging, Test-DockBoth (placement.ps1), Send-Image, Send-ToUi (window.ps1), Write-NotchLog (notch2.ps1);
#      $script:winPos (Move-NotchTo, placement.ps1) e $script:dockPos (Move-DockWindow, dock-window.ps1); wallpaper.cs (Notch2.Wallpaper.Source)
if ($script:csBundled -notcontains 'wallpaper.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'wallpaper.cs'))) } catch { Write-NotchLog "Vidro (compilar): $($_.Exception.GetType().Name)" } }

$WALLPAPER_READ_S  = 60   # a mesma tela só relê o arquivo depois disso
$WALLPAPER_PX      = 64   # largura da imagem enviada (a interface estica: já desfoca)
$WALLPAPER_MAX_DEC = 1024 # teto da largura decodificada (imagem muito mais larga que a tela, como panorama)
$WALLPAPER_QUALITY = 80   # JPEG

$script:wallpaperOn      = $false
$script:wallpaperCache   = @{}   # chave da tela -> @{ at; key; bytes } (a última leitura, para o limite de 1 por minuto)
$script:wallpaperSentKey = $null # chave da imagem já enviada a esta interface
$script:wallpaperSig     = ''    # assinatura da última mensagem enviada
$script:wallpaperClock   = { [DateTime]::UtcNow }   # o teste troca o relógio
$script:winPos           = $null # canto da janela do notch (DIPs da tela dela), gravado pelo Move-NotchTo
$script:dockPos          = $null # idem, da janela do dock de "Os dois", gravado pelo Move-DockWindow

# Corte "preencher" no formato da tela: o maior retângulo com esse formato, centrado. Função pura (inteiros)
function Get-WallpaperCrop([double]$w, [double]$h, [double]$aspect) {
    if ($w -lt 1 -or $h -lt 1 -or $aspect -le 0) { return @{ x = 0; y = 0; w = [int][math]::Max(1.0, $w); h = [int][math]::Max(1.0, $h) } }
    $cw = $w; $ch = $h
    if ($w / $h -gt $aspect) { $cw = $h * $aspect } else { $ch = $w / $aspect }
    $cw = [math]::Max(1.0, [math]::Min($w, [math]::Round($cw)))
    $ch = [math]::Max(1.0, [math]::Min($h, [math]::Round($ch)))
    @{ x = [int][math]::Floor(($w - $cw) / 2); y = [int][math]::Floor(($h - $ch) / 2); w = [int]$cw; h = [int]$ch }
}

# Resumo do arquivo para a chave da imagem: hash do caminho, da data de gravação e do formato da tela. Nunca o caminho
function Get-WallpaperKey([string]$path, [double]$aspect) {
    $stamp = 0
    try { $stamp = [IO.File]::GetLastWriteTimeUtc($path).Ticks } catch { $stamp = 0 }
    $sha = [Security.Cryptography.SHA1]::Create()
    try { $hash = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes("$path|$stamp|$([math]::Round($aspect, 3))")) } finally { $sha.Dispose() }
    'wallpaper:' + (([BitConverter]::ToString($hash) -replace '-', '').Substring(0, 12).ToLowerInvariant())
}

# Arquivo do papel de parede da tela $m ($null = sem arquivo). Troque nos testes
function Get-WallpaperPath($m) {
    try {
        $k = [double]$m.scale
        [Notch2.Wallpaper.Source]::PathFor([int][math]::Round($m.left * $k), [int][math]::Round($m.top * $k), [int][math]::Round(($m.left + $m.width) * $k), [int][math]::Round(($m.top + $m.height) * $k))
    } catch { Write-NotchLog "Vidro (arquivo): $($_.Exception.GetType().Name)"; $null }
}

# Imagem cortada no formato da tela, pequena, em JPEG (bytes); $null se o WPF não abre o arquivo. Troque nos testes
function Read-WallpaperJpeg([string]$path, [double]$aspect) {
    $stream = $null
    try {
        $stream = New-Object IO.FileStream -ArgumentList $path, ([IO.FileMode]::Open), ([IO.FileAccess]::Read), ([IO.FileShare]::ReadWrite)   # não trava o arquivo para o Windows
        $head = [Windows.Media.Imaging.BitmapDecoder]::Create($stream, [Windows.Media.Imaging.BitmapCreateOptions]::DelayCreation, [Windows.Media.Imaging.BitmapCacheOption]::None)
        $srcW = [double]$head.Frames[0].PixelWidth; $srcH = [double]$head.Frames[0].PixelHeight
        if ($srcW -lt 1 -or $srcH -lt 1) { return $null }
        $want = Get-WallpaperCrop $srcW $srcH $aspect   # só para saber quanto do papel sobra na largura
        $dw = [int][math]::Min($WALLPAPER_MAX_DEC, [math]::Min($srcW, [math]::Ceiling($WALLPAPER_PX * $srcW / $want.w)))
        $stream.Position = 0
        $bi = New-Object Windows.Media.Imaging.BitmapImage
        $bi.BeginInit()
        $bi.StreamSource = $stream
        $bi.DecodePixelWidth = $dw
        $bi.CacheOption = [Windows.Media.Imaging.BitmapCacheOption]::OnLoad
        $bi.EndInit()
        $bi.Freeze()
        $c = Get-WallpaperCrop $bi.PixelWidth $bi.PixelHeight $aspect
        $cropped = New-Object Windows.Media.Imaging.CroppedBitmap -ArgumentList $bi, (New-Object Windows.Int32Rect -ArgumentList $c.x, $c.y, $c.w, $c.h)
        $enc = New-Object Windows.Media.Imaging.JpegBitmapEncoder
        $enc.QualityLevel = $WALLPAPER_QUALITY
        $enc.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($cropped))
        $mem = New-Object IO.MemoryStream
        try { $enc.Save($mem); , $mem.ToArray() } finally { $mem.Dispose() }
    } catch { Write-NotchLog "Vidro (imagem): $($_.Exception.GetType().Name)"; $null }
    finally { if ($stream) { $stream.Dispose() } }
}

# Imagem desta tela: a da última leitura se tem menos de 1 minuto; senão relê (e só decodifica de novo se o arquivo, a data ou o formato mudaram)
function Get-WallpaperEntry($m) {
    $now = & $script:wallpaperClock
    $hit = $script:wallpaperCache[[string]$m.key]
    if ($hit -and (($now - $hit.at).TotalSeconds -lt $WALLPAPER_READ_S)) { return $hit }
    $entry = @{ at = $now; key = $null; bytes = $null }
    $path = Get-WallpaperPath $m
    if ($path) {
        $aspect = [double]$m.width / [math]::Max(1.0, [double]$m.height)
        $key = Get-WallpaperKey $path $aspect
        if ($hit -and $hit.key -ceq $key) { $entry.key = $hit.key; $entry.bytes = $hit.bytes }
        else {
            $bytes = Read-WallpaperJpeg $path $aspect
            if ($bytes -and $bytes.Length -gt 0) {
                $entry.key = $key; $entry.bytes = $bytes
                Write-NotchLog "Vidro: papel de parede lido ($($bytes.Length) bytes, $([IO.Path]::GetExtension($path).ToLowerInvariant()))"
            }
        }
    }
    $script:wallpaperCache[[string]$m.key] = $entry
    $entry
}

# Geometria em px de CSS: tamanho da tela e canto da janela dentro dela. Função pura: $m em DIPs, $pos @{ left; top } em DIPs da mesma tela
function Get-WallpaperGeometry($m, $pos, [double]$zoom) {
    $z = $(if ($zoom -gt 0) { $zoom } else { 1.0 })
    @{
        w = [math]::Round([double]$m.width / $z, 1); h = [math]::Round([double]$m.height / $z, 1)
        x = [math]::Round(([double]$pos.left - [double]$m.left) / $z, 1); y = [math]::Round(([double]$pos.top - [double]$m.top) / $z, 1)
    }
}

# Manda a imagem (se a chave é nova) e a geometria (se mudou). Sem o vigia ligado, ou arrastando, não faz nada
function Update-Wallpaper([switch]$Force) {
    if (-not $script:wallpaperOn -or $script:dragging) { return }
    try {
        $m = $script:monitor
        if (-not $m -or -not $script:winPos) { return }
        $entry = Get-WallpaperEntry $m
        $geo = Get-WallpaperGeometry $m $script:winPos $script:zoomFactor
        $dockGeo = $null
        if ((Test-DockBoth) -and $script:dockPos) { $dockGeo = Get-WallpaperGeometry $m $script:dockPos $script:zoomFactor }
        $imageKey = $entry.key
        $dockPart = ''
        if ($dockGeo) { $dockPart = "$($dockGeo.x)|$($dockGeo.y)" }
        $sig = "$imageKey|$($geo.w)|$($geo.h)|$($geo.x)|$($geo.y)|$dockPart"
        if ($imageKey -and ($Force -or $imageKey -cne $script:wallpaperSentKey)) { Send-Image $imageKey $entry.bytes; $script:wallpaperSentKey = $imageKey }
        if (-not $Force -and $sig -ceq $script:wallpaperSig) { return }
        $script:wallpaperSig = $sig
        $msg = @{ type = 'wallpaper'; image = $imageKey; w = $geo.w; h = $geo.h; x = $geo.x; y = $geo.y }
        if ($dockGeo) { $msg.dock = @{ x = $dockGeo.x; y = $dockGeo.y } }
        Send-ToUi $msg
    } catch { Write-NotchLog "Vidro (enviar): $($_.Exception.GetType().Name)" }
}

# Esquece tudo (vigia desligado ou interface recarregada): sem vidro nada fica na memória
function Reset-Wallpaper {
    $script:wallpaperOn = $false
    $script:wallpaperCache = @{}
    $script:wallpaperSentKey = $null
    $script:wallpaperSig = ''
}

# Mensagem wallpaperWatch: liga ou desliga o vidro
function Set-WallpaperWatch([bool]$on) {
    if (-not $on) { Reset-Wallpaper; return }
    $script:wallpaperOn = $true
    $script:wallpaperSentKey = $null
    $script:wallpaperSig = ''
    Update-Wallpaper -Force
}
