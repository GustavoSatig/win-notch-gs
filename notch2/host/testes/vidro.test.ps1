# Teste do vidro fosco (wallpaper.ps1 e wallpaper.cs): corte no formato da tela e decodificação pequena (caminho com acento, arquivo ausente, arquivo que não é imagem),
# limite de 1 leitura por minuto por tela, nada lido com o vigia desligado, geometria (notch e dock de "Os dois"), chave sem caminho, nada no log nem no celular,
# a conversão visual.vidro <-> look.glass e a leitura real do COM nesta máquina (só lê; o resultado impresso nunca leva o caminho).
# Funções reais do host com o resto falso: nenhuma janela, nada de mudar o papel de parede.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\vidro.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
Add-Type -AssemblyName PresentationCore, WindowsBase, System.Drawing

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Import-HostFunctions([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $texts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text })
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}

# ----- o host, com o resto falso -----
$script:logged = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]
$script:images = New-Object System.Collections.Generic.List[object]
function Write-NotchLog($msg) { $script:logged.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function Send-Image($key, [byte[]]$bytes) { $script:images.Add(@{ key = [string]$key; bytes = $bytes }) }
$script:fakeBoth = $false
function Test-DockBoth { $script:fakeBoth }
. (Join-Path $HOST_DIR 'wallpaper.ps1')

# ----- imagens de teste, numa pasta com acento no nome (a pasta é só deste teste) -----
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-vidro-teste-' + [guid]::NewGuid().ToString('n').Substring(0, 8) + '-ação')
New-Item -ItemType Directory -Path $TMP | Out-Null
function New-TestImage([string]$name, [int]$w, [int]$h, [scriptblock]$paint) {
    $bmp = New-Object System.Drawing.Bitmap $w, $h
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    try { & $paint $g $w $h } finally { $g.Dispose() }
    $path = Join-Path $TMP $name
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
    $path
}
$RED = [System.Drawing.Brushes]::Red; $BLUE = [System.Drawing.Brushes]::Blue; $WHITE = [System.Drawing.Brushes]::White
# 400x100: esquerda vermelha, direita azul (mais larga que a tela: sobra dos lados)
$wide = New-TestImage 'papel de parede ção.png' 400 100 { param($g, $w, $h) $g.FillRectangle($RED, 0, 0, $w / 2, $h); $g.FillRectangle($BLUE, $w / 2, 0, $w / 2, $h) }
# 100x400: em cima vermelha, embaixo azul (mais alta que a tela: sobra em cima e embaixo)
$tall = New-TestImage 'alta.png' 100 400 { param($g, $w, $h) $g.FillRectangle($RED, 0, 0, $w, $h / 2); $g.FillRectangle($BLUE, 0, $h / 2, $w, $h / 2) }
$white = New-TestImage 'branca.png' 320 200 { param($g, $w, $h) $g.FillRectangle($WHITE, 0, 0, $w, $h) }
$notImage = Join-Path $TMP 'texto.png'; [IO.File]::WriteAllText($notImage, 'isto não é uma imagem')
$ASPECT = 1706.7 / 1066.7   # 2560 x 1600 a 150 %

# Pixel (x, y) de um JPEG: r, g, b
function Get-Px([byte[]]$bytes, [int]$x, [int]$y) {
    $ms = New-Object IO.MemoryStream -ArgumentList (, $bytes)
    $dec = [Windows.Media.Imaging.BitmapDecoder]::Create($ms, [Windows.Media.Imaging.BitmapCreateOptions]::None, [Windows.Media.Imaging.BitmapCacheOption]::OnLoad)
    $conv = New-Object Windows.Media.Imaging.FormatConvertedBitmap -ArgumentList $dec.Frames[0], ([Windows.Media.PixelFormats]::Bgra32), $null, 0
    $px = New-Object byte[] 4
    $conv.CopyPixels((New-Object Windows.Int32Rect -ArgumentList $x, $y, 1, 1), $px, 4, 0)
    $ms.Dispose()
    @{ r = [int]$px[2]; g = [int]$px[1]; b = [int]$px[0] }
}
function Get-JpegSize([byte[]]$bytes) {
    $ms = New-Object IO.MemoryStream -ArgumentList (, $bytes)
    $dec = [Windows.Media.Imaging.BitmapDecoder]::Create($ms, [Windows.Media.Imaging.BitmapCreateOptions]::None, [Windows.Media.Imaging.BitmapCacheOption]::OnLoad)
    $s = "$($dec.Frames[0].PixelWidth)x$($dec.Frames[0].PixelHeight)"; $ms.Dispose(); $s
}

try {
    # ---------- 1. Corte "preencher" (função pura) ----------
    $c = Get-WallpaperCrop 400 100 1.6
    Check 'corte: imagem larga perde os lados, centrado' "$($c.x),$($c.y),$($c.w),$($c.h)" '120,0,160,100'
    $c = Get-WallpaperCrop 100 400 1.6
    Check 'corte: imagem alta perde cima e baixo, centrado' "$($c.x),$($c.y),$($c.w),$($c.h)" '0,169,100,62'
    $c = Get-WallpaperCrop 1600 1000 1.6
    Check 'corte: mesmo formato da tela = imagem inteira' "$($c.x),$($c.y),$($c.w),$($c.h)" '0,0,1600,1000'
    $c = Get-WallpaperCrop 0 0 1.6
    Check 'corte: tamanho zero não quebra' "$($c.w),$($c.h)" '1,1'

    # ---------- 2. Decodificação pequena, em JPEG, na memória ----------
    $logBefore = $script:logged.Count
    $jpg = Read-WallpaperJpeg $wide $ASPECT
    Check 'caminho com acento: lê e devolve JPEG (FFD8)' ($jpg -and $jpg[0] -eq 0xFF -and $jpg[1] -eq 0xD8) $true
    Check 'tamanho 64 de largura, no formato da tela (64x40)' (Get-JpegSize $jpg) '64x40'
    Check 'poucos KB (menos de 4)' ($jpg.Length -lt 4096) $true
    $left = Get-Px $jpg 4 20; $right = Get-Px $jpg 59 20
    Check 'imagem larga: esquerda vermelha' ($left.r -gt 200 -and $left.b -lt 60) $true
    Check 'imagem larga: direita azul' ($right.b -gt 200 -and $right.r -lt 60) $true
    $jpg2 = Read-WallpaperJpeg $tall $ASPECT
    $top = Get-Px $jpg2 32 2; $bottom = Get-Px $jpg2 32 37
    Check 'imagem alta: corta cima e baixo e mantém a ordem (cima vermelha, baixo azul)' ($top.r -gt 150 -and $top.b -lt 110 -and $bottom.b -gt 150 -and $bottom.r -lt 110) $true
    $jw = Read-WallpaperJpeg $white $ASPECT
    $p = Get-Px $jw 30 20
    Check 'papel de parede branco: segue branco' ($p.r -gt 245 -and $p.g -gt 245 -and $p.b -gt 245) $true
    $removed = $true; try { Remove-Item $white -ErrorAction Stop } catch { $removed = $false }
    Check 'o arquivo não ficou preso (dá para apagar)' $removed $true
    Check 'arquivo que não é imagem: $null' ($null -eq (Read-WallpaperJpeg $notImage $ASPECT)) $true
    Check 'arquivo ausente: $null' ($null -eq (Read-WallpaperJpeg (Join-Path $TMP 'nao-existe.png') $ASPECT)) $true
    Check 'o log não leva o caminho (nem a pasta com acento) nem a mensagem da exceção' (@($script:logged | Select-Object -Skip $logBefore | Where-Object { $_ -match 'ação' -or $_ -match [regex]::Escape($TMP) -or $_ -match 'texto\.png' -or $_ -match 'nao-existe' }).Count) 0
    Check 'o erro entra no log só com o tipo da exceção' ((@($script:logged | Select-Object -Skip $logBefore | Where-Object { $_ -like 'Vidro (imagem): *' }).Count) -ge 1) $true

    # ---------- 3. Chave: resumo, nunca o caminho ----------
    $k1 = Get-WallpaperKey $wide $ASPECT
    Check 'chave: wallpaper:<12 hex>' ($k1 -cmatch '^wallpaper:[0-9a-f]{12}$') $true
    Check 'chave: não contém o caminho nem o nome do arquivo' (($k1 -like '*ação*') -or ($k1 -like '*papel*')) $false
    Check 'chave: igual para o mesmo arquivo e formato' (Get-WallpaperKey $wide $ASPECT) $k1
    Check 'chave: muda com outro formato de tela' ((Get-WallpaperKey $wide 1.78) -cne $k1) $true
    Check 'chave: muda com outro arquivo' ((Get-WallpaperKey $tall $ASPECT) -cne $k1) $true

    # ---------- 4. Vigia desligado: nada é lido ----------
    $script:pathCalls = 0; $script:readCalls = 0; $script:fakePath = $wide
    function Get-WallpaperPath($m) { $script:pathCalls++; $script:fakePath }
    $realRead = ${function:Read-WallpaperJpeg}
    function Read-WallpaperJpeg([string]$path, [double]$aspect) { $script:readCalls++; & $realRead $path $aspect }
    $script:monitor = @{ key = 'tela1'; handle = 1; left = 0.0; top = 0.0; width = 1706.7; height = 1066.7; scale = 1.5 }
    $script:zoomFactor = 1.0
    $script:winPos = @{ left = 403.3; top = 0.0 }
    $script:dragging = $false
    Update-Wallpaper
    Check 'vigia desligado: Update não lê nada' "$($script:pathCalls),$($script:readCalls)" '0,0'
    Check 'vigia desligado: nada é enviado' ($script:sent.Count + $script:images.Count) 0

    # ---------- 5. Liga: lê, manda a imagem e a posição ----------
    $script:now = [DateTime]::new(2026, 12, 24, 12, 0, 0, [DateTimeKind]::Utc)
    $script:wallpaperClock = { $script:now }
    Set-WallpaperWatch $true
    Check 'liga: leu o arquivo uma vez' "$($script:pathCalls),$($script:readCalls)" '1,1'
    Check 'liga: mandou uma imagem e uma mensagem' "$($script:images.Count),$($script:sent.Count)" '1,1'
    $msg = $script:sent[0]
    Check 'mensagem: tipo e geometria em px de CSS' "$($msg.type)|$($msg.w)|$($msg.h)|$($msg.x)|$($msg.y)" 'wallpaper|1706.7|1066.7|403.3|0'
    Check 'mensagem: image é a chave da imagem mandada' ($msg.image -ceq $script:images[0].key) $true
    Check 'mensagem sem dock fora de "Os dois"' ($msg.ContainsKey('dock')) $false
    $json = ConvertTo-Json $msg -Compress
    Check 'o JSON da mensagem não leva o caminho' (($json -like '*ação*') -or ($json -like '*Temp*') -or ($json -like '*.png*')) $false
    Check 'a imagem mandada é JPEG em memória (nada gravado)' ($script:images[0].bytes[0] -eq 0xFF -and $script:images[0].bytes[1] -eq 0xD8) $true
    Check 'a pasta do teste só tem os arquivos do teste' (@(Get-ChildItem $TMP -Filter *.jp*g).Count) 0

    # ---------- 6. No máximo 1 leitura por minuto por tela ----------
    $script:sent.Clear(); $script:images.Clear()
    $script:winPos = @{ left = 403.3; top = 0.0 }
    for ($i = 0; $i -lt 5; $i++) { $script:now = $script:now.AddSeconds(10); Update-Wallpaper }
    Check 'dentro de 1 minuto: nenhuma leitura nova (50 s depois da primeira)' "$($script:pathCalls),$($script:readCalls)" '1,1'
    Check 'sem mudança: nada reenviado' ($script:sent.Count + $script:images.Count) 0
    $script:winPos = @{ left = 100.5; top = 300.0 }
    Update-Wallpaper
    Check 'o notch mudou de lugar: só a geometria vai (sem ler o arquivo, sem reenviar a imagem)' "$($script:pathCalls),$($script:readCalls),$($script:images.Count),$($script:sent.Count)" '1,1,0,1'
    Check 'nova posição: x e y' "$($script:sent[0].x)|$($script:sent[0].y)" '100.5|300'
    $script:now = $script:now.AddSeconds(15)   # 65 s desde a primeira
    Update-Wallpaper
    Check 'passou de 1 minuto: relê o caminho (1 leitura nova)' $script:pathCalls 2
    Check 'mesmo arquivo e data: não decodifica de novo' $script:readCalls 1
    $script:fakePath = $tall
    $script:now = $script:now.AddSeconds(61)
    Update-Wallpaper
    Check 'outro arquivo depois de 1 minuto: decodifica e manda a imagem nova' "$($script:pathCalls),$($script:readCalls),$($script:images.Count)" '3,2,1'
    Check 'a imagem nova tem outra chave' ($script:images[0].key -cne $k1) $true
    $script:now = $script:now.AddSeconds(61); $script:fakePath = $null
    Update-Wallpaper
    Check 'sem arquivo (cor sólida, animado): image = $null' ($null -eq $script:sent[$script:sent.Count - 1].image) $true

    # ---------- 7. Outra tela: cache por tela ----------
    $script:pathCalls = 0; $script:fakePath = $wide
    $script:monitor = @{ key = 'tela2'; handle = 2; left = 1920.0; top = 0.0; width = 1920.0; height = 1080.0; scale = 1.0 }
    $script:winPos = @{ left = 2370.0; top = 0.0 }
    $script:now = $script:now.AddSeconds(5)
    Update-Wallpaper
    Check 'outra tela: lê o arquivo dela (cada tela tem o seu minuto)' $script:pathCalls 1
    Check 'outra tela: x relativo ao canto da tela dela' "$($script:sent[$script:sent.Count - 1].x)|$($script:sent[$script:sent.Count - 1].w)" '450|1920'
    $script:zoomFactor = 0.85
    Update-Wallpaper
    $last = $script:sent[$script:sent.Count - 1]
    Check 'zoom P (0,85): tamanho e canto em px de CSS (DIPs / zoom)' "$($last.w)|$($last.x)" '2258.8|529.4'
    $script:zoomFactor = 1.0

    # ---------- 8. Os dois: a janela do dock tem o canto dela ----------
    $script:monitor = @{ key = 'tela1'; handle = 1; left = 0.0; top = 0.0; width = 1706.7; height = 1066.7; scale = 1.5 }
    $script:fakeBoth = $true
    $script:winPos = @{ left = 403.3; top = 0.0 }
    $script:dockPos = @{ left = 403.3; top = 646.7 }
    Update-Wallpaper
    $last = $script:sent[$script:sent.Count - 1]
    Check 'Os dois: a mensagem traz o canto do dock' "$($last.x)|$($last.y)|$($last.dock.x)|$($last.dock.y)" '403.3|0|403.3|646.7'
    $script:fakeBoth = $false

    # ---------- 9. Arrastando e desligando ----------
    $script:sent.Clear(); $script:images.Clear()
    $script:dragging = $true; $script:winPos = @{ left = 5.0; top = 5.0 }
    Update-Wallpaper
    Check 'arrastando: nada é enviado' ($script:sent.Count) 0
    $script:dragging = $false
    Update-Wallpaper
    Check 'soltou: a posição nova vai de uma vez' "$($script:sent.Count)|$($script:sent[0].x)" '1|5'
    $script:pathCalls = 0
    Set-WallpaperWatch $false
    Check 'desliga: esquece o cache e o vigia' "$($script:wallpaperOn)|$($script:wallpaperCache.Count)" 'False|0'
    $script:now = $script:now.AddSeconds(1); Update-Wallpaper
    Check 'desligado de novo: nada é lido' $script:pathCalls 0
    Set-WallpaperWatch $true
    Check 'liga de novo: relê na hora (o cache foi esquecido)' $script:pathCalls 1

    # ---------- 10. Privacidade: nada no log com o caminho; nada no celular ----------
    Check 'log do teste inteiro: nenhuma linha leva o caminho' (@($script:logged | Where-Object { $_ -match 'ação' -or $_ -match [regex]::Escape($TMP) }).Count) 0
    Check 'log: só o tamanho e a extensão ao ler' ((@($script:logged | Where-Object { $_ -like 'Vidro: papel de parede lido (* bytes, .png)' }).Count) -ge 1) $true
    foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'phone-mirror.ps1') @('Add-PhoneMirror'))) { . $b }
    $PHONE_MIRROR_TYPES = @('image', 'media'); $PHONE_MIRROR_MSG_MAX = 400000; $PHONE_MIRROR_IMG_MAX = 32
    $script:phoneMirrorCache = [ordered]@{}; $script:phoneMirrorPending = [ordered]@{}; $script:phoneMirrorLive = $true
    Add-PhoneMirror 'image' '{"type":"image","key":"wallpaper:0123456789ab","data":"data:image/jpeg;base64,AAAA"}' 'wallpaper:0123456789ab'
    Check 'celular: a imagem wallpaper: não entra no espelho' ($script:phoneMirrorCache.Count + $script:phoneMirrorPending.Count) 0
    Add-PhoneMirror 'image' '{"type":"image","key":"cover:1","data":"data:image/jpeg;base64,AAAA"}' 'cover:1'
    Check 'celular: capa de música continua entrando' $script:phoneMirrorCache.Count 1

    # ---------- 11. Config: visual.vidro <-> look.glass ----------
    . (Join-Path $HOST_DIR 'settings-extra.ps1')
    Check 'config: sem a chave = nao' (ConvertTo-VisualSettings $null).vidro 'nao'
    Check 'config: suave e forte passam' ((ConvertTo-VisualSettings @{ vidro = 'suave' }).vidro + ',' + (ConvertTo-VisualSettings @{ vidro = 'forte' }).vidro) 'suave,forte'
    Check 'config: valor inválido vira nao (maiúscula, número, inglês)' ((@('SUAVE', 7, 'soft', '', $true) | ForEach-Object { (ConvertTo-VisualSettings @{ vidro = $_ }).vidro }) -join ',') 'nao,nao,nao,nao,nao'
    $ui = ConvertTo-UiVisual @{ movimento = 'fluido'; abas = 'texto'; destaque = 'humor'; vidro = 'forte' }
    Check 'ida: look.glass em inglês' $ui.glass 'strong'
    $back = ConvertFrom-UiVisual @{ look = @{ motion = 'fluid'; tabs = 'text'; accent = 'mood'; glass = 'strong' } }
    Check 'volta: visual.vidro em português' $back.vidro 'forte'
    Check 'volta: glass inválido ou ausente = nao' ((ConvertFrom-UiVisual @{ look = @{ glass = 'xyz' } }).vidro + ',' + (ConvertFrom-UiVisual @{ look = @{ motion = 'fluid' } }).vidro) 'nao,nao'
    Check 'visual limpo tem só as chaves conhecidas, em ordem' ((ConvertTo-VisualSettings @{ vidro = 'suave'; lixo = 1 }).Keys -join ',') 'movimento,abas,destaque,vidro'

    # ---------- 12. Ligações no host (texto dos arquivos) ----------
    $notch2 = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1'))
    Check 'notch2.ps1 carrega o wallpaper.ps1 e trata wallpaperWatch' (($notch2 -match "wallpaper\.ps1") -and ($notch2 -match "'wallpaperWatch'\s*\{ Set-WallpaperWatch")) $true
    Check 'o ready do host reinicia o vidro quando ele está ligado' ($notch2 -match '''ready''\s*\{ if \(\$script:wallpaperOn\) \{ Set-WallpaperWatch \$true \} \}') $true
    Check 'Move-NotchTo grava winPos e chama o vidro' (([IO.File]::ReadAllText((Join-Path $HOST_DIR 'placement.ps1')) -match '\$script:winPos = ') -and ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'placement.ps1')) -match 'Update-Wallpaper')) $true
    Check 'Move-DockWindow grava dockPos' ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'dock-window.ps1')) -match '\$script:dockPos = ') $true
    Check 'abrir o painel confere o papel de parede' ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'window.ps1')) -match 'Update-Wallpaper') $true
    Check 'sem timer no módulo (nada de DispatcherTimer nem Start-Sleep)' ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'wallpaper.ps1')) -match 'DispatcherTimer|Start-Sleep|System\.Timers') $false
    Check 'o .cs do vidro está na compilação junta' ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'cs-bundle.ps1')) -match "'wallpaper\.cs'") $true
    Check 'capacidade wallpaper tem detector' ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'capabilities.ps1')) -match '(?m)^\s*wallpaper\s*=') $true

    # ---------- 13. O COM de verdade nesta máquina (só lê) ----------
    Check 'o tipo do COM compilou' ([bool]('Notch2.Wallpaper.Source' -as [type])) $true
    $real = $null; $threw = $false
    try { $real = [Notch2.Wallpaper.Source]::PathFor(0, 0, 1920, 1080) } catch { $threw = $true }
    Check 'IDesktopWallpaper pelo CLSID: responde sem exceção (caminho ou nada)' $threw $false
    Check 'o que voltou é um arquivo que existe, ou $null' (($null -eq $real) -or [IO.File]::Exists($real)) $true
    $regPath = [Notch2.Wallpaper.Source]::RegistryPath()
    Check 'reserva (registro): arquivo que existe, ou $null' (($null -eq $regPath) -or [IO.File]::Exists($regPath)) $true
    Write-Host ("      (nesta máquina: COM achou arquivo = {0}; registro achou arquivo = {1})" -f ($null -ne $real), ($null -ne $regPath))
    if ($real) {
        $realJpg = & $realRead $real $ASPECT
        Check 'o papel de parede real decodifica em JPEG pequeno (64 de largura, menos de 8 KB)' ($realJpg -and (Get-JpegSize $realJpg) -like '64x*' -and $realJpg.Length -lt 8192) $true
        Write-Host ("      (tamanho: {0}, {1} bytes)" -f (Get-JpegSize $realJpg), $realJpg.Length)
    }
    # soltar o objeto COM: 200 leituras seguidas não acumulam objetos presos
    $handles0 = (Get-Process -Id $PID).HandleCount
    for ($i = 0; $i -lt 200; $i++) { [void][Notch2.Wallpaper.Source]::PathFor(0, 0, 1920, 1080) }
    [GC]::Collect(); [GC]::WaitForPendingFinalizers()
    $handles1 = (Get-Process -Id $PID).HandleCount
    Check 'sem vazamento: 200 leituras do COM não deixam handles (folga de 30)' (($handles1 - $handles0) -lt 30) $true
}
finally {
    Remove-Item $TMP -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
if ($script:failures -eq 0) { Write-Host 'Tudo certo.' -ForegroundColor Green; exit 0 }
Write-Host "$($script:failures) falha(s)." -ForegroundColor Red; exit 1
