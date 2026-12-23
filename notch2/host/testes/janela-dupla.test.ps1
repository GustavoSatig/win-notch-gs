# Teste do modo "Os dois" (dock-window.ps1 e o que ele mexe): ida e volta do modo, reserva e borda, lugar do dock em três escalas,
# recusa de qualquer window.open que não seja o do dock, a janela de cada superfície e a espera do dock antes de esconder a barra.
# Funções reais do host com o Windows simulado: nada de janela, WebView2, barra ou config.json de verdade.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\janela-dupla.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:calls = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Take-Calls { $c = $script:calls.ToArray(); $script:calls.Clear(); $c }
function Import-HostFunctions([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $texts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text })
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}
function New-FakeTimer([string]$name) {
    $t = New-Object psobject -Property @{ Name = $name }
    $t | Add-Member -MemberType ScriptMethod -Name Start -Value { $script:calls.Add("$($this.Name).Start") }
    $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $script:calls.Add("$($this.Name).Stop") }
    $t
}
function From-Json([string]$json) { $json | ConvertFrom-Json }

# ----- o host, com o Windows falso -----
$WINDOW_W = 900; $WINDOW_H = 420
$DOCK_PILL_H = 40; $DOCK_EDGE_GAP = 6; $DOCK_TOP_GAP = 0; $DOCK_RESERVE_EXTRA = 4
function Write-NotchLog($msg) { $script:calls.Add("log:$msg") }
function Send-ToUi($obj) { $script:sent.Add($obj) }
# Notch2.Native falso: só registra onde a janela foi posta e se foi mostrada
Add-Type -TypeDefinition @'
namespace Notch2 {
    public static class Native {
        public static string LastMove = "";
        public static string LastShow = "";
        public static void MoveTo(System.IntPtr hwnd, int x, int y) { LastMove = hwnd.ToInt64() + ":" + x + "," + y; }
        public static bool ShowWindow(System.IntPtr hwnd, int cmd) { LastShow = hwnd.ToInt64() + ":" + cmd; return true; }
    }
}
'@
. (Join-Path $HOST_DIR 'settings-extra.ps1')
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'placement.ps1') @('Test-DockMode', 'Test-MainDock', 'Test-DockBoth', 'Test-DockTop', 'Get-DockStripDips'))) { . $b }
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'dock.ps1') @('Get-DockReservePx', 'Get-DockReserveEdge'))) { . $b }
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'dock-window.ps1') @('Get-DockWindowPlace', 'Test-DockWindowExists', 'Test-DockWindowConfirmed', 'Get-SurfaceWindow', 'Test-DockWindowRequest', 'Invoke-NewWindowRequest', 'Move-DockWindow', 'Set-DockWindowShown', 'Reset-DockBothToNotch', 'Sync-DockWindow', 'Receive-DockWindowOpened', 'Send-DockWindowState', 'Set-DockHitRegion'))) { . $b }
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'sleep.ps1') @('Get-UiWebViews'))) { . $b }
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'monitors.ps1') @('Save-NotchSection'))) { . $b }
$DOCK_WINDOW_NAME = 'notch-dock'; $DOCK_WINDOW_OFF = -32000
function Use-NotchSettings { $script:calls.Add("Use-NotchSettings modo=$($script:notchSettings.modo)") }
function Send-NotchSettings { $script:calls.Add('Send-NotchSettings') }
function Sync-TaskbarHidden { $script:calls.Add('Sync-TaskbarHidden') }
function Sync-DockReserve { $script:calls.Add('Sync-DockReserve') }
function Clear-DockThumbs { }
function New-DockWindow { $script:calls.Add('New-DockWindow') }
function Remove-DockWindow { $script:calls.Add('Remove-DockWindow') }
function Set-WindowHitRegion { $script:calls.Add('Set-WindowHitRegion') }
$dockOpenTimer = New-FakeTimer 'dockOpenTimer'
$script:notchFsHidden = $false; $script:uiReady = $true
$script:hwnd = [IntPtr]11; $script:hitRects = , @(0, 0, 50, 20)
$win = $null; $wv = $null

function Set-Mode([string]$modo) { $script:notchSettings = [ordered]@{ modo = $modo; variante = [ordered]@{ notch = 'faixa'; dock = 'completo' }; fino = $false; dock = [ordered]@{ reservar = $true; reservarNeko = $false; borda = 'topo'; esconderBarra = $true } } }

# ---------- 1. Modo: ida e volta (config <-> interface) ----------
$modeCases = @(
    @('notch', 'notch', 'notch'), @('dock', 'dock', 'dock'), @('ambos', 'ambos', 'both'), @('both', 'ambos', 'both'),
    @('Ambos', 'ambos', 'both'), @('DOCK', 'dock', 'dock'), @('', 'notch', 'notch'), @('lixo', 'notch', 'notch'), @($null, 'notch', 'notch'), @(7, 'notch', 'notch'), @($true, 'notch', 'notch')
)
foreach ($c in $modeCases) { Check "modo '$($c[0])' -> config $($c[1]) e interface $($c[2])" @((ConvertTo-Layout $c[0]), (ConvertTo-UiLayout $c[0])) @($c[1], $c[2]) }
Check 'a interface manda layout both: vira ambos' (ConvertFrom-UiLayout (From-Json '{"layout":"both"}')) 'ambos'
Check 'a interface manda layout dock: vira dock' (ConvertFrom-UiLayout (From-Json '{"layout":"dock"}')) 'dock'
Check 'sem layout na mensagem: notch' (ConvertFrom-UiLayout (From-Json '{}')) 'notch'
Check 'ida e volta de ambos' (ConvertTo-UiLayout (ConvertFrom-UiLayout (From-Json '{"layout":"both"}'))) 'both'
Check '$LAYOUTS segue só com as duas superfícies (a variante e a barra não ganham "ambos")' ($LAYOUTS -join ',') 'notch,dock'
Check '$MODES leva os três modos' ($MODES -join ',') 'notch,dock,ambos'
Check 'a variante não aceita ambos como superfície' @((ConvertTo-Variants (From-Json '{"ambos":"neko"}')).notch, (ConvertTo-Variants (From-Json '{"notch":"neko","dock":"neko"}')).dock) @('faixa', 'neko')

# ---------- 2. Barra do Windows em "Os dois" segue a regra do dock ----------
$hideCases = @(
    @('{"modo":"ambos","esconderBarra":false,"dock":{"esconderBarra":true}}', $true),
    @('{"modo":"ambos","esconderBarra":true,"dock":{"esconderBarra":false}}', $false),
    @('{"modo":"ambos"}', $true),
    @('{"modo":"notch","esconderBarra":false,"dock":{"esconderBarra":true}}', $false),
    @('{"modo":"dock","esconderBarra":false,"dock":{"esconderBarra":true}}', $true),
    @('{"modo":"both","dock":{"esconderBarra":false}}', $false)
)
foreach ($h in $hideCases) { Check "Test-HideTaskbarFor $($h[0])" (Test-HideTaskbarFor (From-Json $h[0])) $h[1] }

# ---------- 3. Quem é o quê em cada modo ----------
$who = @(
    @('notch', $false, $false, $false, $false), @('dock', $true, $true, $false, $true), @('ambos', $true, $false, $true, $false)
)
foreach ($w in $who) {
    Set-Mode $w[0]
    Check "modo $($w[0]): Test-DockMode, Test-MainDock, Test-DockBoth, Test-DockTop (borda topo salva)" @((Test-DockMode), (Test-MainDock), (Test-DockBoth), (Test-DockTop)) @($w[1], $w[2], $w[3], $w[4])
}
$script:notchSettings = $null
Check 'sem ajustes: nenhum dos quatro' @((Test-DockMode), (Test-MainDock), (Test-DockBoth), (Test-DockTop)) @($false, $false, $false, $false)

# ---------- 4. Reserva e borda ----------
# reserva = ceil((40 + folga + 4) x zoom x escala): base = 6 de folga; topo = 0
Set-Mode 'dock';  Check 'dock com borda topo: borda top, reserva sem a folga da base' @((Get-DockReserveEdge $script:notchSettings), (Get-DockReservePx $script:notchSettings $true 1.0 1.0)) @('top', 44)
Set-Mode 'ambos'; Check 'ambos com borda topo salva: o dock fica na base (borda bottom)' (Get-DockReserveEdge $script:notchSettings) 'bottom'
Check 'ambos: reserva usa a folga da base (6): ceil(50 x 1,15 x 1,5) = 87' (Get-DockReservePx $script:notchSettings (Test-DockMode) 1.15 1.5) 87
Check 'ambos: M a 100%' (Get-DockReservePx $script:notchSettings (Test-DockMode) 1.0 1.0) 50
$script:notchSettings.variante.dock = 'neko'
Check 'ambos: a variante Neko do dock não conta (vale dock.reservar)' (Get-DockReservePx $script:notchSettings $true 1.0 1.0) 50
$script:notchSettings.fino = $true
Check 'ambos: o Modo fino não troca a reserva (afina só o notch)' (Get-DockReservePx $script:notchSettings $true 1.0 1.0) 50
$script:notchSettings.dock.reservar = $false
Check 'ambos: dock.reservar desligado = 0' (Get-DockReservePx $script:notchSettings $true 1.0 1.0) 0
Set-Mode 'dock'; $script:notchSettings.variante.dock = 'neko'; $script:notchSettings.fino = $false
Check 'Só dock Neko continua usando reservarNeko (desligado = 0)' (Get-DockReservePx $script:notchSettings $true 1.0 1.0) 0
Set-Mode 'dock'; $script:notchSettings.fino = $true
Check 'Só dock com Modo fino continua usando reservarNeko' (Get-DockReservePx $script:notchSettings $true 1.0 1.0) 0
Check 'sem dock na tela: 0' (Get-DockReservePx $script:notchSettings $false 1.0 1.0) 0
# a faixa que o notch solto não pode invadir: já descontada da área útil quando a reserva está aplicada nesta tela
Set-Mode 'ambos'; $script:zoomFactor = 1.0
$script:dockReserve = $null
Check 'faixa do dock sem reserva aplicada: (40 + 6 + 4) x zoom' (Get-DockStripDips @{ handle = 1 }) 50
$script:zoomFactor = 1.15
Check 'faixa do dock sem reserva aplicada, tamanho G' (Get-DockStripDips @{ handle = 1 }) 57.5
$script:dockReserve = @{ handle = 1; px = 80; edge = 'bottom' }
Check 'faixa do dock com a reserva aplicada nesta tela: 0 (a área útil já a perdeu)' (Get-DockStripDips @{ handle = 1 }) 0
Check 'reserva em outra tela: a desta continua valendo' (Get-DockStripDips @{ handle = 2 }) 57.5
$script:dockReserve = $null

# ---------- 5. Lugar do dock: centro da base da tela do notch, em três escalas e três tamanhos ----------
function Place($mon, $zoom) { $p = Get-DockWindowPlace $mon $zoom; "$($p.x),$($p.y)" }
# tela 1920x1080 a 100% (DIPs = pixels); janela 900 x 420 x zoom parada na base (dockBottom = 1080)
$m100 = @{ left = 0; top = 0; width = 1920; bottom = 1040; dockBottom = 1080; scale = 1.0 }
Check 'escala 100%, M: x = (1920 - 900) / 2, y = 1080 - 420' (Place $m100 1.0) '510,660'
Check 'escala 100%, P: janela 765 x 357 (577,5 arredonda para 578)' (Place $m100 0.85) '578,723'
Check 'escala 100%, G: janela 1035 x 483' (Place $m100 1.15) '442,597'
# tela de 2560x1600 a 150% (1706,67 x 1066,67 DIPs): as contas são em DIPs e viram pixels pela escala
$m150 = @{ left = 0; top = 0; width = 2560 / 1.5; bottom = 1600 / 1.5; dockBottom = 1600 / 1.5; scale = 1.5 }
Check 'escala 150%, M' (Place $m150 1.0) '605,970'
Check 'escala 150%, G' (Place $m150 1.15) '504,876'
# tela 1920x1080 a 125% (1536 x 864 DIPs)
$m125 = @{ left = 0; top = 0; width = 1536; bottom = 830; dockBottom = 864; scale = 1.25 }
Check 'escala 125%, M' (Place $m125 1.0) '398,555'
# segunda tela à direita, com a base da reserva (dockBottom) menor que a da tela
$m2 = @{ left = 1920; top = 0; width = 1920; bottom = 1000; dockBottom = 1040; scale = 1.0 }
Check 'segunda tela (x = 1920): centro dela, dockBottom manda' (Place $m2 1.0) '2430,620'
# sem dockBottom (tela montada sem ele): cai no bottom
Check 'sem dockBottom usa o bottom' (Place @{ left = 0; top = 0; width = 1920; bottom = 1040; scale = 1.0 } 1.0) '510,620'
# janela maior que a tela: gruda no canto esquerdo e no topo
Check 'tela pequena demais: não passa do canto (0, 0)' (Place @{ left = 0; top = 0; width = 800; bottom = 300; dockBottom = 300; scale = 1.0 } 1.0) '0,0'

# ---------- 6. window.open: só o 'notch-dock' vazio abre; o resto é negado ----------
$reqCases = @(
    @('notch-dock', '', $true), @('notch-dock', 'about:blank', $true),
    @('notch-dock', 'https://exemplo.com/', $false), @('notch-dock', 'file:///C:/Users/x/a.txt', $false), @('notch-dock', 'javascript:alert(1)', $false),
    @('', '', $false), @('_blank', '', $false), @('outro', 'about:blank', $false), @('NOTCH-DOCK', '', $false), @('notch-dock ', '', $false)
)
foreach ($r in $reqCases) { Check "window.open(nome '$($r[0])', url '$($r[1])') -> $($r[2])" (Test-DockWindowRequest $r[0] $r[1]) $r[2] }
function New-Ev([string]$name, [string]$uri) { New-Object psobject -Property @{ Name = $name; Uri = $uri; Handled = $false; NewWindow = $null } }
$fakeCore = New-Object psobject -Property @{ Id = 'dock-core' }
# o pedido certo, mas o modo não é "Os dois": nada abre
Set-Mode 'notch'; $script:dockCore = $fakeCore
$ev = New-Ev 'notch-dock' ''; Invoke-NewWindowRequest $ev
Check 'pedido do dock fora de "Os dois": negado (Handled, sem janela)' @($ev.Handled, ($null -eq $ev.NewWindow)) @($true, $true)
Set-Mode 'ambos'; $script:dockCore = $null
$ev = New-Ev 'notch-dock' ''; Invoke-NewWindowRequest $ev
Check 'pedido do dock sem o WebView2 do dock pronto: negado' @($ev.Handled, ($null -eq $ev.NewWindow)) @($true, $true)
$script:dockCore = $fakeCore
$ev = New-Ev 'notch-dock' ''; Invoke-NewWindowRequest $ev
Check 'pedido do dock em "Os dois": entrega o WebView2 do dock' @($ev.Handled, ($ev.NewWindow -eq $fakeCore)) @($true, $true)
$ev = New-Ev 'notch-dock' 'about:blank'; Invoke-NewWindowRequest $ev
Check 'about:blank também entrega' @($ev.Handled, ($ev.NewWindow -eq $fakeCore)) @($true, $true)
$ev = New-Ev '_blank' 'https://exemplo.com/'; Invoke-NewWindowRequest $ev
Check 'qualquer outro window.open: Handled e nenhuma janela' @($ev.Handled, ($null -eq $ev.NewWindow)) @($true, $true)
$ev = New-Ev 'notch-dock' 'https://exemplo.com/'; Invoke-NewWindowRequest $ev
Check 'nome certo com endereço de fora: negado' @($ev.Handled, ($null -eq $ev.NewWindow)) @($true, $true)
$script:dockCore = $null
Take-Calls | Out-Null

# ---------- 7. Get-SurfaceWindow: sem a janela do dock devolve a principal ----------
$script:dockWin = $null; $script:dockWv = $null; $script:dockHwnd = [IntPtr]::Zero
$sw = Get-SurfaceWindow 'dock'
Check 'Get-SurfaceWindow dock sem janela: devolve a principal' @($sw.surface, $sw.hwnd.ToInt64(), $sw.hitRects[0][2]) @('notch', 11, 50)
$sw = Get-SurfaceWindow
Check 'Get-SurfaceWindow sem argumento: a principal' $sw.surface 'notch'
$sw = Get-SurfaceWindow 'lixo'
Check 'Get-SurfaceWindow de nome desconhecido: a principal' $sw.surface 'notch'
$script:dockWin = New-Object psobject -Property @{ Name = 'dockWin'; Width = 0; Height = 0 }; $script:dockWv = New-Object psobject -Property @{ Name = 'dockWv'; ZoomFactor = 1.0 }
$script:dockHwnd = [IntPtr]22
$script:dockHit = @{ css = @(0, 0, 1, 1); cssRects = $null; rect = @(0, 0, 9, 9); rects = (, @(1, 2, 30, 40)) }
$sw = Get-SurfaceWindow 'dock'
Check 'Get-SurfaceWindow dock com janela: a do dock' @($sw.surface, $sw.hwnd.ToInt64(), $sw.wv.Name, $sw.hitRects[0][2]) @('dock', 22, 'dockWv', 30)
$sw = Get-SurfaceWindow 'notch'
Check 'Get-SurfaceWindow notch com a do dock aberta: ainda a principal' @($sw.surface, $sw.hwnd.ToInt64()) @('notch', 11)
$script:dockCore = New-Object psobject -Property @{ Name = 'dockCore' }; $wv = New-Object psobject -Property @{ Name = 'mainWv' }; $script:core = New-Object psobject -Property @{ Name = 'mainCore' }
Check 'Get-UiWebViews com a janela do dock: os dois' (@(Get-UiWebViews | ForEach-Object { $_.wv.Name }) -join ',') 'mainWv,dockWv'
$script:dockWin = $null
Check 'Get-UiWebViews sem a janela do dock: só o principal' (@(Get-UiWebViews | ForEach-Object { $_.wv.Name }) -join ',') 'mainWv'

# ---------- 8. Só notch e Só dock nunca criam a segunda janela ----------
$script:core = New-Object psobject -Property @{ Name = 'core' }
$script:dockWin = $null; $script:dockWindowReady = $false
foreach ($modo in 'notch', 'dock') {
    Set-Mode $modo
    Sync-DockWindow; Sync-DockWindow -Resend
    Check "Sync-DockWindow em $modo sem janela: não cria nada" (Take-Calls) @()
}
Set-Mode 'ambos'
$script:core = $null
Sync-DockWindow
Check 'Sync-DockWindow em ambos antes da página existir: espera (não cria)' (Take-Calls) @()
$script:core = New-Object psobject -Property @{ Name = 'core' }
Sync-DockWindow
Check 'Sync-DockWindow em ambos com a página: cria a janela' (Take-Calls) @('New-DockWindow')
$script:dockWin = New-Object psobject -Property @{ Name = 'dockWin'; Width = 0; Height = 0 }; $script:dockWindowReady = $true
Sync-DockWindow
Check 'Sync-DockWindow com a janela já de pé e sem recarga: não repete o aviso' (Take-Calls) @()
Sync-DockWindow -Resend
$sent = @($script:sent | Where-Object { $_.type -eq 'dockWindow' })
Check 'página recarregada (ready): manda dockWindow ready de novo' @($sent.Count, $sent[-1].state) @(1, 'ready')
Set-Mode 'notch'
Sync-DockWindow
Check 'trocou para Só notch com a janela de pé: destrói' (Take-Calls) @('Remove-DockWindow')
$script:dockWin = $null; $script:sent.Clear()

# ---------- 9. A barra do Windows só some depois do dock aparecer; sem resposta, volta para Notch só na memória ----------
$script:dockWindowOk = $false
foreach ($modo in 'notch', 'dock') { Set-Mode $modo; Check "Test-DockWindowConfirmed em $modo (nada a esperar)" (Test-DockWindowConfirmed) $true }
Set-Mode 'ambos'
Check 'Test-DockWindowConfirmed em ambos antes do dockWindowOpened' (Test-DockWindowConfirmed) $false
$script:dockWindowOk = $true
Check 'Test-DockWindowConfirmed em ambos depois do dockWindowOpened ok' (Test-DockWindowConfirmed) $true
$script:dockWindowOk = $false

# a janela de pé, esperando a interface
$script:dockWin = New-Object psobject -Property @{ Name = 'dockWin'; Width = 0; Height = 0 }; $script:dockWv = New-Object psobject -Property @{ Name = 'dockWv'; ZoomFactor = 1.0 }
$script:dockHwnd = [IntPtr]22; $script:dockWindowReady = $true
$script:zoomFactor = 1.0
$SCREEN = @{ key = 'T1'; left = 0; top = 0; width = 1920; bottom = 1040; dockBottom = 1080; scale = 1.0; handle = 1 }
function Get-ActiveMonitor { $SCREEN }
Set-Mode 'ambos'; Take-Calls | Out-Null
Receive-DockWindowOpened $false
$c = Take-Calls
Check 'ok:false: o modo fica notch só na memória'  $script:notchSettings.modo 'notch'
Check 'ok:false: para o relógio, volta a Notch e manda os ajustes (sem gravar no config)' @(($c -contains 'dockOpenTimer.Stop'), ($c -contains 'Use-NotchSettings modo=notch'), ($c -contains 'Send-NotchSettings'), ($c -notcontains 'Save-NotchSection')) @($true, $true, $true, $true)
Check 'ok:false: nada de esconder a barra' ($c -notcontains 'Sync-TaskbarHidden') $true
# salvar sozinho (posição, mapa de notificações) depois da volta: o arquivo continua com 'ambos', a memória com 'notch'
function Save-NoteConfigSection($name, $section) { $script:savedMode = $section.modo }
$script:monitor = $null
Save-NotchSection
Check 'voltou só na memória: salvar grava ambos e a memória segue notch' @($script:savedMode, $script:notchSettings.modo) @('ambos', 'notch')
$script:dockFellBack = $false
Save-NotchSection
Check 'escolheu Só notch nos Ajustes: salvar grava notch' $script:savedMode 'notch'
Set-Mode 'ambos'; Take-Calls | Out-Null; $script:dockWindowOk = $false
Receive-DockWindowOpened $true
$c = Take-Calls
Check 'ok:true: marca aberto, põe o dock no lugar, esconde a barra e reserva' @($script:dockWindowOk, ($c -contains 'Sync-TaskbarHidden'), ($c -contains 'Sync-DockReserve'), ($c -contains 'dockOpenTimer.Stop')) @($true, $true, $true, $true)
Check 'ok:true: a janela foi para o centro da base' ([Notch2.Native]::LastMove) '22:510,660'
Check 'ok:true: a janela foi mostrada (sem roubar o foco)' ([Notch2.Native]::LastShow) '22:4'
Check 'ok:true: dockWindowOpened repetido (recarga) não esconde a barra de novo' ((Receive-DockWindowOpened $true) -eq $null -and ((Take-Calls) -notcontains 'Sync-TaskbarHidden')) $true
# tela cheia na tela do notch: o dock fica escondido (as duas somem juntas)
$script:notchFsHidden = $true
Set-DockWindowShown $false
Check 'tela cheia: esconde a janela do dock' ([Notch2.Native]::LastShow) '22:0'
Set-DockWindowShown $true
Check 'tela cheia acabou: mostra de novo' ([Notch2.Native]::LastShow) '22:4'
# sem confirmação o dock não é mostrado (a janela espera fora da tela)
$script:dockWindowOk = $false; [Notch2.Native]::LastShow = ''
Set-DockWindowShown $true
Check 'dock ainda não confirmado: não é mostrado' ([Notch2.Native]::LastShow) ''
# ignora o aviso se não há janela de pé ou o modo mudou
$script:dockWin = $null; Take-Calls | Out-Null
Receive-DockWindowOpened $true
Check 'dockWindowOpened sem janela: ignorado' (Take-Calls) @()
Set-Mode 'notch'
$script:dockWin = New-Object psobject -Property @{ Name = 'dockWin' }
Receive-DockWindowOpened $true
Check 'dockWindowOpened fora de "Os dois": ignorado' (Take-Calls) @()

# ---------- 10. Área clicável do dock ----------
$script:dockWin = $null; $script:dockHwnd = [IntPtr]::Zero; Take-Calls | Out-Null
Set-DockHitRegion 5 6 7 8
Check 'Set-DockHitRegion sem handle: só guarda os números em CSS' @(($script:dockHit.css -join ','), (Take-Calls).Count) @('5,6,7,8', 0)

# ---------- 11. Aviso atrasado de uma janela já descartada ----------
# Troca rápida de modo: o WebView2 descartado enquanto abria avisa depois, com erro. O bloco real do dock-window.ps1 roda aqui com avisos falsos
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'dock-window.ps1') @('Test-DockCurrentView'))) { . $b }
function Reset-DockBothToNotch([string]$why) { $script:calls.Add('Reset-DockBothToNotch') }
$ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR 'dock-window.ps1'), [ref]$null, [ref]$null)
$hook = $ast.Find({ param($n) $n -is [Management.Automation.Language.InvokeMemberExpressionAst] -and "$($n.Member)" -eq 'Add_CoreWebView2InitializationCompleted' }, $true)
$onInit = [scriptblock]::Create($hook.Arguments[0].ScriptBlock.Extent.Text.Trim().TrimStart('{').TrimEnd('}'))
$oldView = New-Object psobject; $newView = New-Object psobject
$failed = New-Object psobject -Property @{ IsSuccess = $false; InitializationException = 'erro' }
$script:dockWv = $newView; [void](Take-Calls)
& $onInit $oldView $failed
Check 'erro da janela antiga com a nova aberta: não mexe em nada' (Take-Calls).Count 0
$script:dockWv = $null
& $onInit $oldView $failed
Check 'erro da janela antiga sem janela (foi para Só dock): o modo não muda' (Take-Calls).Count 0
$script:dockWv = $newView
& $onInit $newView $failed
Check 'erro da janela de agora: destrói e volta para Notch' @(Take-Calls | Where-Object { $_ -notlike 'log:*' }) @('Remove-DockWindow', 'Reset-DockBothToNotch')
$script:dockWv = $null

# ---------- 12. O arquivo novo ----------
$bytes = [IO.File]::ReadAllBytes((Join-Path $HOST_DIR 'dock-window.ps1'))
Check 'dock-window.ps1 tem BOM UTF-8 (tem acento)' @($bytes[0], $bytes[1], $bytes[2]) @(0xEF, 0xBB, 0xBF)
$main = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1'))
Check 'notch2.ps1 carrega o dock-window.ps1' ($main -match "dock-window\.ps1") $true
Check 'notch2.ps1 trata o NewWindowRequested' ($main -match 'add_NewWindowRequested\(\{[^}]*Invoke-NewWindowRequest') $true
Check 'notch2.ps1 destrói a janela do dock antes da principal' ($main -match 'Add_Closed\(\{\s*try \{ Remove-DockWindow \}') $true

Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) FALHA(S)" -ForegroundColor Red; exit 1 }
Write-Host 'Tudo certo' -ForegroundColor Green
exit 0
