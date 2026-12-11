# ---------- ÁREA CLICÁVEL EM RETÂNGULOS ----------
# No Modo Dock a interface manda bounds com rects (base e cartão): a área clicável vira a união deles e o clique ao lado
# de um menu estreito atravessa. No Modo Notch (sem rects) fica o retângulo único de sempre.
# Usa:   Write-NotchLog (notch2.ps1)
# Expõe: ConvertTo-HitRects, tipo Notch2.Region.Rgn (region.cs; se não compilar, o host usa só o retângulo que contém tudo)
if ($script:csBundled -notcontains 'region.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'region.cs'))) } catch { Write-NotchLog "Região (compilar): $_" } }

$HIT_RECTS_MAX = 4   # retângulos aceitos por mensagem (a interface manda 1 ou 2)

# Número de verdade (não texto, não NaN, não infinito)
function Test-HitNumber($v) {
    if ($null -eq $v -or -not ($v -is [int] -or $v -is [long] -or $v -is [double] -or $v -is [decimal] -or $v -is [single])) { return $false }
    $d = [double]$v
    -not ([double]::IsNaN($d) -or [double]::IsInfinity($d))
}

# Retângulos em px de CSS -> lista de @(l, t, r, b) em pixels físicos (função pura)
#   $box      @(x, y, w, h): o retângulo que contém tudo (fallback, convertido como sempre foi)
#   $rects    lista da mensagem (objetos com x, y, w, h) ou $null
#   $scale    escala de DPI; $zoom: tamanho do notch (P/M/G); $winW/$winH: janela em DIPs ($WINDOW_W, $WINDOW_H)
# Cada retângulo é cortado à janela. Lista vazia, com mais de $HIT_RECTS_MAX itens ou com algum inválido (não número,
# w/h <= 0, nada dentro da janela): volta só o retângulo que contém tudo
function ConvertTo-HitRects($box, $rects, [double]$scale, [double]$zoom, [double]$winW, [double]$winH) {
    $s = $scale * $zoom
    $single = @([int]($box[0] * $s), [int]($box[1] * $s), [int](($box[0] + $box[2]) * $s), [int](($box[1] + $box[3]) * $s))
    $items = @($rects)
    if ($null -eq $rects -or $items.Count -lt 1 -or $items.Count -gt $HIT_RECTS_MAX) { return , @(, $single) }
    $maxX = [int]($winW * $scale)
    $maxY = [int]($winH * $scale)
    $out = New-Object System.Collections.Generic.List[object]
    foreach ($r in $items) {
        if ($null -eq $r -or -not ((Test-HitNumber $r.x) -and (Test-HitNumber $r.y) -and (Test-HitNumber $r.w) -and (Test-HitNumber $r.h))) { return , @(, $single) }
        if ([double]$r.w -le 0 -or [double]$r.h -le 0) { return , @(, $single) }
        $l = [math]::Max(0, [int]([double]$r.x * $s))
        $t = [math]::Max(0, [int]([double]$r.y * $s))
        $rr = [math]::Min($maxX, [int](([double]$r.x + [double]$r.w) * $s))
        $b = [math]::Min($maxY, [int](([double]$r.y + [double]$r.h) * $s))
        if ($rr -le $l -or $b -le $t) { return , @(, $single) }
        $out.Add(@($l, $t, $rr, $b))
    }
    , $out.ToArray()
}
