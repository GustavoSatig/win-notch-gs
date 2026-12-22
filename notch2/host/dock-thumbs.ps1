# ---------- MINIATURAS DO DOCK ----------
# Prévia das janelas de um app do dock (blocos lado a lado): o DWM desenha a miniatura ao vivo por cima do WebView2 (dock-thumbs.cs).
# - Nenhum pixel passa pelo host; nada em disco e nada em log (o log só diz que falhou, sem título de janela).
# - A miniatura do DWM NÃO é recortada pelo SetWindowRgn: o host só aceita retângulos dentro da área clicável ($script:hitRects) e
#   tira todas antes de qualquer mudança que possa deixá-las fora dela (bounds, ready, ProcessFailed, Closed, DpiChanged, tela cheia, Modo Jogo).
# - A interface manda os retângulos só com o cartão parado e [] antes de qualquer mudança (troca de app, de número de janelas, fechar).
# Mensagens da interface: dockThumbs (items: { id, x, y, w, h }[] em px de CSS; [] = tirar todas)
# Mensagens para a interface: dockThumbsShown (ids: as janelas com miniatura desenhada agora; a interface esconde o ícone dessas)
# A visão de tarefas (windows-view.ps1) usa o mesmo desenho com outra FONTE ('windows'): windowThumbs / windowThumbsShown, ids da última
# lista windowsView e no máximo $WINDOW_THUMBS_MAX. O desenho (Live) tem um registro só: mostrar de uma fonte tira o da outra.
# Em "Os dois" as miniaturas são desenhadas na janela que pediu (surface 'notch' ou 'dock': Get-SurfaceWindow, dock-window.ps1); sem o campo, a principal
# Usa:   Write-NotchLog, Send-ToUi, Test-HitNumber (region.ps1), $script:hwnd, $script:scale, $script:zoomFactor, $script:hitRects (window.ps1), Get-SurfaceWindow, $script:dockScale (dock-window.ps1),
#        $script:dockOn, $script:dockWindowIds (dock.ps1), $script:gameOn, $script:fullscreen, $script:notchSettings, $script:core
# Expõe: Test-DockThumbsAllowed, ConvertTo-DockThumbRects, Test-DockThumbBoxesInside, Set-DockThumbs, Clear-DockThumbs, Test-DockThumbsInRegion, tipo Notch2.DockThumbs.Live
if ($script:csBundled -notcontains 'dock-thumbs.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'dock-thumbs.cs'))) } catch { Write-NotchLog "Miniaturas (compilar): $_" } }

$DOCK_THUMBS_MAX = 6   # miniaturas por mensagem (a interface manda de 1 a 4)
$WINDOW_THUMBS_MAX = 8 # miniaturas da visão de tarefas (uma página de 4x2)

$script:dockThumbIds   = @()   # ids com miniatura desenhada agora (a última lista mandada à interface)
$script:thumbShownType = 'dockThumbsShown'   # mensagem que a interface da fonte atual espera (dockThumbsShown | windowThumbsShown)
$script:dockThumbBoxes = @()   # caixas pedidas (@(l, t, r, b) em pixels físicos): precisam continuar dentro da área clicável
$script:thumbSurface = 'notch' # janela onde as miniaturas estão desenhadas agora

# Pode haver miniatura agora? (função pura)
#   $settings  Get-NotchSettings (dock.miniaturas); $dockOn: dock observando; $game: Modo Jogo; $fullscreen: app em tela cheia
function Test-DockThumbsAllowed($settings, [bool]$dockOn, [bool]$game, [bool]$fullscreen) {
    if (-not $dockOn -or $game -or $fullscreen -or $null -eq $settings -or $null -eq $settings.dock) { return $false }
    $settings.dock.miniaturas -eq $true
}

# Pode haver miniatura da visão de tarefas agora? (função pura)
#   $viewOn: visão aberta e observando. Respeita a opção de privacidade "Miniaturas das janelas" (dock.miniaturas)
function Test-WindowThumbsAllowed($settings, [bool]$viewOn, [bool]$game, [bool]$fullscreen) {
    if (-not $viewOn -or $game -or $fullscreen) { return $false }
    if ($null -ne $settings -and $null -ne $settings.dock -and $settings.dock.miniaturas -eq $false) { return $false }
    $true
}

# Esta caixa (@(l, t, r, b)) está inteira dentro de algum retângulo da área clicável? (função pura)
function Test-DockThumbBoxInside($box, $regionRects) {
    foreach ($r in @($regionRects)) {
        if ($box[0] -ge $r[0] -and $box[1] -ge $r[1] -and $box[2] -le $r[2] -and $box[3] -le $r[3]) { return $true }
    }
    $false
}

# Todas as caixas continuam dentro da área clicável? (função pura; sem caixas = sim)
function Test-DockThumbBoxesInside($boxes, $regionRects) {
    foreach ($b in @($boxes)) { if (-not (Test-DockThumbBoxInside $b $regionRects)) { return $false } }
    $true
}

# Mensagem da interface -> caixas em pixels físicos (função pura)
#   $items        lista da mensagem (objetos com id, x, y, w, h em px de CSS) ou $null
#   $known        hashtable com os ids das janelas da última lista do dock
#   $scale/$zoom  escala de DPI e tamanho do notch (P/M/G): CSS x zoom = DIPs; DIPs x escala = pixels
#   $regionRects  área clicável: lista de @(l, t, r, b) em pixels físicos
#   $cap          máximo de caixas
# Descarta: id desconhecido ou repetido, valor que não é número, w/h <= 0, caixa fora da área clicável e o que passar de $cap
# Devolve @(@{ id; l; t; r; b }) (quem chama envolve em @(): zero itens não devolvem nada)
function ConvertTo-DockThumbRects($items, $known, [double]$scale, [double]$zoom, $regionRects, [int]$cap) {
    $out = New-Object System.Collections.Generic.List[object]
    if ($null -eq $items) { return $out.ToArray() }
    $s = $scale * $zoom
    $seen = @{}
    foreach ($it in @($items)) {
        if ($out.Count -ge $cap) { break }
        if ($null -eq $it -or $it.id -isnot [string] -or -not $known.ContainsKey($it.id) -or $seen.ContainsKey($it.id)) { continue }
        if (-not ((Test-HitNumber $it.x) -and (Test-HitNumber $it.y) -and (Test-HitNumber $it.w) -and (Test-HitNumber $it.h))) { continue }
        if ([double]$it.w -le 0 -or [double]$it.h -le 0) { continue }
        $box = @([int]([double]$it.x * $s), [int]([double]$it.y * $s), [int](([double]$it.x + [double]$it.w) * $s), [int](([double]$it.y + [double]$it.h) * $s))
        if ($box[2] -le $box[0] -or $box[3] -le $box[1]) { continue }
        if (-not (Test-DockThumbBoxInside $box $regionRects)) { continue }
        $seen[$it.id] = $true
        $out.Add(@{ id = $it.id; l = $box[0]; t = $box[1]; r = $box[2]; b = $box[3] })
    }
    $out.ToArray()
}

# Manda à interface quais janelas têm miniatura agora (só quando a lista muda)
function Send-DockThumbsShown([string[]]$ids, [string]$type = 'dockThumbsShown') {
    $ids = @($ids)
    if ($type -eq $script:thumbShownType -and ($ids -join ',') -eq ($script:dockThumbIds -join ',')) { return }
    $script:thumbShownType = $type
    $script:dockThumbIds = $ids
    Send-ToUi @{ type = $type; ids = $ids }
}

# Tira todas as miniaturas (e avisa a interface, se alguma estava desenhada)
function Clear-DockThumbs {
    $script:dockThumbBoxes = @()
    try { if ('Notch2.DockThumbs.Live' -as [type]) { [Notch2.DockThumbs.Live]::Clear() } } catch { Write-NotchLog 'Miniatura: falhou ao tirar' }
    if ($script:dockThumbIds.Count) { try { Send-DockThumbsShown @() $script:thumbShownType } catch { $script:dockThumbIds = @() } }
}

# Mensagem dockThumbs (fonte 'dock') ou windowThumbs (fonte 'windows'): desenha as miniaturas pedidas (ou tira tudo)
function Set-DockThumbs($msg, [string]$Source = 'dock', [string]$Surface = 'notch') {
    $shownType = $(if ($Source -eq 'windows') { 'windowThumbsShown' } else { 'dockThumbsShown' })
    try {
        if (-not ('Notch2.DockThumbs.Live' -as [type])) { return }
        # Fonte 'windows': a visão de tarefas ou a faixa do Alt+Tab (windows-view.ps1); a faixa tem a própria lista de ids
        $allowed = $(if ($Source -eq 'windows') { Test-WindowThumbsAllowed $script:notchSettings ([bool]($script:windowsViewOn -or $script:altTabOn)) $script:gameOn $script:fullscreen } else { Test-DockThumbsAllowed $script:notchSettings $script:dockOn $script:gameOn $script:fullscreen })
        $sw = Get-SurfaceWindow $Surface   # a janela que pediu (sem a do dock, a principal)
        if ($sw.hwnd -eq [IntPtr]::Zero -or -not $allowed) { Clear-DockThumbs; return }
        $dpi = $(if ($sw.surface -eq 'dock') { $script:dockScale } else { $script:scale })
        $known = $(if ($Source -eq 'windows') { $(if ($script:altTabOn) { $script:altTabIds } else { $script:windowViewIds }) } else { $script:dockWindowIds })
        $cap = $(if ($Source -eq 'windows') { $WINDOW_THUMBS_MAX } else { $DOCK_THUMBS_MAX })
        $rects = @(ConvertTo-DockThumbRects $msg.items $known $dpi $script:zoomFactor $sw.hitRects $cap)
        if ($rects.Count -eq 0) { Clear-DockThumbs; return }
        $thumbIds = New-Object 'long[]' $rects.Count
        $thumbBox = New-Object 'int[]' ($rects.Count * 4)
        for ($i = 0; $i -lt $rects.Count; $i++) {
            $thumbIds[$i] = [long]$rects[$i].id
            $thumbBox[$i * 4] = $rects[$i].l; $thumbBox[$i * 4 + 1] = $rects[$i].t; $thumbBox[$i * 4 + 2] = $rects[$i].r; $thumbBox[$i * 4 + 3] = $rects[$i].b
        }
        $script:dockThumbBoxes = @($rects | ForEach-Object { , @($_.l, $_.t, $_.r, $_.b) })
        $script:thumbSurface = $sw.surface
        Send-DockThumbsShown ([string[]]@([Notch2.DockThumbs.Live]::Show($sw.hwnd, $thumbIds, $thumbBox))) $shownType
    } catch {
        $exe = ''   # só o .exe das janelas, nunca o título
        if ($Source -ne 'windows') { try { $exe = (@($script:dockApps | Where-Object { $_.windows.id -contains [string]$msg.items[0].id } | Select-Object -First 1).key) } catch {} }
        Write-NotchLog "Miniatura: falhou ($exe)"
        try { Clear-DockThumbs } catch {}
    }
}

# Depois de mudar a área clicável (bounds): miniatura que ficou fora dela sai, porque o DWM não recorta pela região da janela
function Test-DockThumbsInRegion([string]$Surface = 'notch') {
    if ($script:dockThumbBoxes.Count -eq 0) { return }
    $sw = Get-SurfaceWindow $Surface
    if ($sw.surface -ne $script:thumbSurface) { return }   # o bounds é de outra janela: não mexe nas miniaturas desta
    if (-not (Test-DockThumbBoxesInside $script:dockThumbBoxes $sw.hitRects)) { Clear-DockThumbs }
}
