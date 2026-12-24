# Usa:       Get-ActiveMonitor, Select-MonitorAt, Update-NotchMonitors, Save-NotchSection e $script:monitor (monitors.ps1);
#            $script:notchSettings (settings.ps1); $win, $script:hwnd, $script:zoomFactor, Send-ToUi (window.ps1); Notch2.Native; Move-DockWindow (dock-window.ps1); $script:dockReserve e $DOCK_* (dock.ps1)
# Expõe:     Move-NotchTo, Restore-NotchPlace, Send-Placement, Test-DockMode, Test-MainDock, Test-DockBoth, Test-DockTop, Get-DockStripDips, Start-NotchDrag, Stop-NotchDrag, Reset-NotchPlace, $script:dragging, $script:place, $dragTimer
# Mensagens: dragStart, dragEnd, resetPlace
# ---------- POSIÇÃO (arrastar) ----------
# Modo Notch: o notch pode deslizar no topo ou virar uma ilha flutuante. A janela anda junto; perto da borda da tela ela para
# e o notch anda dentro dela (dx, em px de CSS, que a interface usa para desenhar fora do centro)
# Modo Dock: sempre no centro da base (ou do topo, com dock.borda = 'topo') da tela escolhida; não arrasta e não volta ao centro (mudar de tela: "Outra tela")
# Modo "Os dois" (modo = 'ambos'): esta janela continua sendo o notch (arrasta, ilha, topo); o dock é a segunda janela (dock-window.ps1), sempre no centro da base
$SNAP_Y = 60         # notch solto a menos disso do topo (DIPs) gruda no topo
$CENTER_SNAP = 24    # no topo, a menos disso do centro (DIPs) volta a ser "centralizado"
$EDGE_MARGIN = 90    # o centro do notch fica a pelo menos isso da borda (DIPs, antes do zoom)
$ISLAND_TOP = 30     # na ilha, o notch fica 30 px de CSS afastado da borda da janela (espaço do brilho; igual ao GLOW_MARGIN da interface)
$PILL_H = 34         # altura do notch fechado (px de CSS); o cursor fica no meio dele ao arrastar
$DOCK_EDGE_GAP = 6   # modo dock: folga até a borda da tela (px de CSS)
$DOCK_TOP_GAP = 0    # modo dock no topo: folga até a borda da tela (px de CSS; a barra fica colada)
$DOCK_PILL_H = 40    # modo dock: altura do notch fechado (px de CSS; igual ao DOCK_H da interface)
$script:edgeGap = $ISLAND_TOP   # folga em uso agora (muda com o modo dock)
$script:pillH = $PILL_H         # altura do notch fechado em uso agora (muda com o modo dock)
$script:place = @{ x = $null; y = 0; floating = $false }   # x = $null: centralizado
$script:dragging = $false
$script:placeSent = ''

# Há um dock na tela? ('dock': a janela principal é o dock; 'ambos': o dock é a segunda janela). Serve a reserva, status, atenção, recentes e Win+1…9
function Test-DockMode { [bool]($script:notchSettings -and $script:notchSettings.modo -in 'dock', 'ambos') }

# A janela principal é o dock? (só 'dock': é ela que fica na base, não arrasta e manda placement.layout = 'dock')
function Test-MainDock { [bool]($script:notchSettings -and $script:notchSettings.modo -eq 'dock') }

# Modo "Os dois" (modo = 'ambos'): notch na janela principal e dock na segunda
function Test-DockBoth { [bool]($script:notchSettings -and $script:notchSettings.modo -eq 'ambos') }

# Modo Dock com a barra no topo da tela (dock.borda = 'topo'); no Modo Notch e em 'ambos' nunca (em 'ambos' o dock é sempre na base)
function Test-DockTop { [bool]((Test-MainDock) -and $script:notchSettings.dock -and $script:notchSettings.dock.borda -ceq 'topo') }

# Os dois: faixa (DIPs) que o dock ocupa na base e que o notch solto não pode invadir. Com a reserva já aplicada nesta tela, a área útil já a perdeu: 0
function Get-DockStripDips($m) {
    if ($script:dockReserve -and $script:dockReserve.edge -ne 'top' -and $script:dockReserve.handle -eq [long]$m.handle) { return 0 }
    ($DOCK_PILL_H + $DOCK_EDGE_GAP + $DOCK_RESERVE_EXTRA) * $script:zoomFactor
}

# Folga e altura do notch conforme o modo dock (usadas por Move-NotchTo e mandadas à interface)
function Update-DockMetrics {
    if (Test-MainDock) { $script:edgeGap = $(if (Test-DockTop) { $DOCK_TOP_GAP } else { $DOCK_EDGE_GAP }); $script:pillH = $DOCK_PILL_H }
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
    if (Test-DockBoth) { $bottom = $bottom - (Get-DockStripDips $m) }   # os dois: o notch solto embaixo para acima da faixa do dock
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
    $script:winPos = @{ left = $left; top = $winTop }   # canto da janela (DIPs da tela atual): o vidro ancora a imagem nele (wallpaper.ps1)
    $script:placeDx = [math]::Round(($cx - ($left + $win.Width / 2)) / $z)
    Send-Placement
    if (Test-DockBoth) { Move-DockWindow $m }   # os dois: o dock segue a tela do notch (e fica parado na base; dock-window.ps1)
    if ($script:wallpaperOn) { Update-Wallpaper }   # vidro ligado: a imagem acompanha a janela (wallpaper.ps1; parado enquanto arrasta)
}

# Conta para a interface onde o notch está (só quando muda)
function Send-Placement([switch]$Force) {
    $dockMode = Test-MainDock   # em 'ambos' a janela principal é o notch: o placement dela não muda
    $moved = (-not $dockMode) -and [bool]$script:notchSettings.posicao   # saiu do centro do topo (só no Modo Notch)
    $layout = $(if ($dockMode) { 'dock' } else { 'notch' })
    $edge = $(if (Test-DockTop) { 'top' } else { 'bottom' })   # borda do dock; fora do Modo Dock é sempre 'bottom'
    $msg = @{ type = 'placement'; dx = [int]$script:placeDx; floating = [bool]$script:place.floating; up = [bool]$script:place.up; dragging = $script:dragging; moved = $moved; layout = $layout; edgeGap = [int]$script:edgeGap; edge = $edge }
    $key = "$($msg.dx)|$($msg.floating)|$($msg.up)|$($msg.dragging)|$($msg.moved)|$($msg.layout)|$($msg.edgeGap)|$($msg.edge)"
    if ($Force -or $key -ne $script:placeSent) { $script:placeSent = $key; Send-ToUi $msg }
}

# Volta para o lugar salvo na tela dele (ou centro do topo); no Modo Dock, centro da base. Relê as telas antes
function Restore-NotchPlace {
    Update-NotchMonitors
    $m = $script:monitor
    $p = $script:notchSettings.posicao
    if (Test-DockTop) { Move-NotchTo ($m.left + $m.width / 2) $m.top $false }
    elseif (Test-MainDock) { Move-NotchTo ($m.left + $m.width / 2) $m.bottom $true }
    elseif ($p) { Move-NotchTo ($m.left + $p.x * $m.width) ($m.top + $p.y * ($m.bottom - $m.top)) $p.flutuante }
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
    if ($script:dragging -or (Test-MainDock)) { return }   # o dock não arrasta (em 'ambos' só o notch anda)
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

# Menu "Voltar pro centro" (no Modo Dock não faz nada)
function Reset-NotchPlace {
    if (Test-MainDock) { return }
    $script:notchSettings.Remove('posicao')
    Save-NotchSection -Here
    Restore-NotchPlace
    Send-Placement -Force
}
