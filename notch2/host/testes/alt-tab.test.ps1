# Teste da JV2 (Alt+Tab do notch): o Decider real (winkey.cs), a sessão do host (windows-view.ps1) e a captura (winkey.ps1) com um gancho falso.
# Nenhuma tecla é injetada de verdade, nenhum gancho real, nenhuma janela é trazida à frente, nenhum config.json: o Windows é trocado por simulações.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\alt-tab.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:sent = New-Object System.Collections.Generic.List[object]
$script:logs = New-Object System.Collections.Generic.List[string]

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
# Corpo do Add_Tick de um timer do arquivo (para simular o tique sem esperar o relógio)
function Get-TickBlock([string]$file, [string]$timerVar) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $call = $ast.FindAll({ param($n) $n -is [Management.Automation.Language.InvokeMemberExpressionAst] -and $n.Member.Value -eq 'Add_Tick' -and $n.Expression.VariablePath.UserPath -eq $timerVar }, $true) | Select-Object -First 1
    if (-not $call) { throw "Add_Tick de $timerVar não achado em $file" }
    $call.Arguments[0].ScriptBlock.GetScriptBlock()
}

Add-Type -AssemblyName WindowsBase
Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'winkey.cs')))

# ---------- 1. Decider real ----------
$T = [Notch2.WinKey.Decider]::TEST_MAGIC
$VK_WIN = 0x5B; $VK_ALT = 0xA4; $VK_RALT = 0xA5; $VK_TAB = 0x09; $VK_ESC = 0x1B; $VK_SHIFT = 0xA0; $VK_F4 = 0x73
$VK_LEFT = 0x25; $VK_UP = 0x26; $VK_RIGHT = 0x27; $VK_DOWN = 0x28
$UP = [Notch2.WinKey.Decider]::UP
$script:clock = [uint32]1000
# Evento "físico" do teste (injetado com a marca de teste, aceita porque AcceptTestInjected está ligado)
function Ev($d, [int]$vk, [bool]$up, [bool]$shift = $false, [bool]$ctrl = $false, [bool]$alt = $false, [bool]$bypassFg = $false) {
    $script:clock += 10
    $d.OnKey($vk, $up, $true, $T, $script:clock, $shift, $ctrl, $alt, $bypassFg)
}
function New-AltDecider {
    $d = New-Object Notch2.WinKey.Decider
    $d.AcceptTestInjected = $true
    $d.MapWin = $true; $d.MapS = $true; $d.MapN = $true; $d.MapA = $true; $d.MapB = $true; $d.MapTab = $true
    $d.MapAltTab = $true
    $d
}
function Sig($r) {
    $inj = if ($null -ne $r.Inject) { (@($r.Inject | ForEach-Object { '{0:X}' -f $_ }) -join '+') } else { '-' }
    "$($r.Swallow)/$($r.Action)/$inj"
}
$RELEASE_ALT = 'E8+100E8+100A4'   # soltar o Alt: máscara 0xE8 (apertar e soltar) e o próprio Alt solto, nessa ordem
function AltDown($d, [bool]$ctrl = $false) { Ev $d $VK_ALT $false $false $ctrl $true }
function TabDown($d, [bool]$shift = $false, [bool]$ctrl = $false, [bool]$bypassFg = $false) { Ev $d $VK_TAB $false $shift $ctrl $true $bypassFg }
function TabUp($d) { Ev $d $VK_TAB $true $false $false $true }

$d = New-AltDecider
Check 'Alt sozinho: a tecla Alt passa (o notch nunca engole o Alt)' (Sig (AltDown $d)) 'False/0/-'
Check 'Alt+Tab: o Tab é engolido e vira a ação 21' (Sig (TabDown $d)) 'True/21/-'
Check 'soltar o Tab é engolido' (Sig (TabUp $d)) 'True/0/-'
Check 'Tab seguido com o Alt apertado: ação 23' (Sig (TabDown $d)) 'True/23/-'
Check 'Tab segurado (repetição do teclado): cada repetição anda uma janela' (Sig (TabDown $d)) 'True/23/-'
[void](TabUp $d)
Check 'Shift+Tab com a faixa ativa: ação 24 (volta)' (Sig (TabDown $d $true)) 'True/24/-'
[void](TabUp $d)
Check 'seta direita: ação 23' (Sig (Ev $d $VK_RIGHT $false $false $false $true)) 'True/23/-'
Check 'seta para baixo: ação 23' (Sig (Ev $d $VK_DOWN $false $false $false $true)) 'True/23/-'
Check 'seta esquerda: ação 24' (Sig (Ev $d $VK_LEFT $false $false $false $true)) 'True/24/-'
Check 'seta para cima: ação 24' (Sig (Ev $d $VK_UP $false $false $false $true)) 'True/24/-'
Check 'soltar a seta engolida também é engolido' (Sig (Ev $d $VK_LEFT $true $false $false $true)) 'True/0/-'
Check 'repetição do Alt (tecla segurada) passa e não zera a faixa' (Sig (AltDown $d)) 'False/0/-'
Check 'depois da repetição do Alt o Tab segue andando (ação 23)' (Sig (TabDown $d)) 'True/23/-'
Check 'soltar o Alt: o "soltar" é engolido, vem 0xE8 + o Alt solto e a ação 26 (trocar)' (Sig (Ev $d $VK_ALT $true)) "True/26/$RELEASE_ALT"
Check 'depois de soltar, Tab sem Alt passa' (Sig (Ev $d $VK_TAB $false $false $false $false)) 'False/0/-'
$d2 = New-AltDecider
Check 'Tab sem Alt apertado passa' (Sig (Ev $d2 $VK_TAB $false $false $false $false)) 'False/0/-'

# Shift desde o primeiro Tab
$d = New-AltDecider
[void](AltDown $d)
Check 'Alt+Shift+Tab: o primeiro Tab vira a ação 22 (para trás)' (Sig (TabDown $d $true)) 'True/22/-'

# Esc cancela
$d = New-AltDecider
[void](AltDown $d); [void](TabDown $d)
Check 'Esc com a faixa ativa: engolido e vira a ação 25 (cancelar)' (Sig (Ev $d $VK_ESC $false $false $false $true)) 'True/25/-'
[void](Ev $d $VK_ESC $true $false $false $true)
Check 'depois do Esc, soltar o Alt só cancela o menu do app (sem trocar)' (Sig (Ev $d $VK_ALT $true)) 'True/0/E8+100E8+100A4'
$d = New-AltDecider
[void](AltDown $d)
Check 'Esc sem faixa passa' (Sig (Ev $d $VK_ESC $false $false $false $true)) 'False/0/-'
Check 'seta sem faixa passa' (Sig (Ev $d $VK_RIGHT $false $false $false $true)) 'False/0/-'

# Toque rápido: Alt+Tab e soltar tudo
$d = New-AltDecider
$acts = @()
$acts += (AltDown $d).Action; $acts += (TabDown $d).Action; $acts += (TabUp $d).Action; $acts += (Ev $d $VK_ALT $true).Action
Check 'toque rápido: ações 0, 21, 0 e 26' $acts @(0, 21, 0, 26)
# Soltar o Alt antes do Tab: o Tab solto depois ainda é engolido (o apertar foi)
$d = New-AltDecider
[void](AltDown $d); [void](TabDown $d); [void](Ev $d $VK_ALT $true)
Check 'Alt solto antes do Tab: o "soltar" do Tab ainda é engolido' (Sig (TabUp $d)) 'True/0/-'
Check 'e um Tab novo sem Alt passa' (Sig (Ev $d $VK_TAB $false $false $false $false)) 'False/0/-'

# Alt sem Tab: nada engolido, nada injetado (o menu do app abre normalmente)
$d = New-AltDecider
[void](AltDown $d)
Check 'Alt apertado e solto sem Tab: passa (o app abre o menu dele como sempre)' (Sig (Ev $d $VK_ALT $true)) 'False/0/-'

# Ctrl+Alt+Tab e Win+Alt passam
$d = New-AltDecider
[void](AltDown $d)
Check 'Ctrl+Alt+Tab passa para o Windows' (Sig (TabDown $d $false $true)) 'False/0/-'
Check 'Ctrl+Alt+Tab: soltar o Alt também passa (nada foi engolido)' (Sig (Ev $d $VK_ALT $true)) 'False/0/-'
$d = New-AltDecider
[void](AltDown $d $true)
Check 'Ctrl apertado antes do Alt: o Tab passa mesmo sem o Ctrl no momento' (Sig (TabDown $d)) 'False/0/-'
$d = New-AltDecider
[void](Ev $d $VK_WIN $false $false $false $true)
[void](AltDown $d)
Check 'Win+Alt+Tab passa' (Sig (TabDown $d)) 'False/0/-'
Check 'Win+Alt+Tab: soltar o Alt passa' (Sig (Ev $d $VK_ALT $true)) 'False/0/-'
Check 'Win+Alt+Tab: soltar a Win passa (combinação do Windows)' (Sig (Ev $d $VK_WIN $true)) 'False/0/-'
$d = New-AltDecider
[void](AltDown $d)
[void](Ev $d $VK_WIN $false $false $false $true)
Check 'Alt, depois a Win, depois Tab: passa' (Sig (TabDown $d)) 'False/0/-'

# Evento injetado por outro programa ou pelo próprio gancho nunca vale
$d = New-AltDecider
[void]$d.OnKey($VK_ALT, $false, $true, 0, ($script:clock += 10), $false, $false, $true, $false)
Check 'Alt injetado por outro programa não conta: o Tab passa' (Sig (TabDown $d)) 'False/0/-'
$d = New-AltDecider
[void](AltDown $d)
Check 'Tab injetado por outro programa passa' (Sig ($d.OnKey($VK_TAB, $false, $true, 0, ($script:clock += 10), $false, $false, $true, $false))) 'False/0/-'
Check 'tecla injetada pelo próprio gancho (SELF_MAGIC) passa' (Sig ($d.OnKey($VK_TAB, $false, $true, [Notch2.WinKey.Decider]::SELF_MAGIC, ($script:clock += 10), $false, $false, $true, $false))) 'False/0/-'
$d = New-AltDecider
$d.AcceptTestInjected = $false
[void](AltDown $d)
Check 'sem o marcador de teste um evento "injetado" nunca vale (nem com a marca)' (Sig (TabDown $d)) 'False/0/-'

# Janela elevada ou da lista de contorno (desktop remoto, máquina virtual): confere no primeiro Tab, passa tudo
$d = New-AltDecider
[void](AltDown $d)
Check 'janela da frente elevada ou em contorno: o Tab passa' (Sig (TabDown $d $false $false $true)) 'False/0/-'
Check 'contorno: o Tab seguinte também passa' (Sig (TabDown $d)) 'False/0/-'
Check 'contorno: soltar o Alt passa (nada foi engolido)' (Sig (Ev $d $VK_ALT $true)) 'False/0/-'
Check 'contorno é por toque no Alt: no seguinte, sem contorno, o Alt+Tab é do notch' ((Sig (AltDown $d)), (Sig (TabDown $d))) @('False/0/-', 'True/21/-')

# Opção desligada, anti-cheat (MapAltTab falso) e interface sem resposta
$d = New-AltDecider
$d.MapAltTab = $false
[void](AltDown $d)
Check 'MapAltTab desligado: o Alt+Tab é do Windows' (Sig (TabDown $d)) 'False/0/-'
$d = New-AltDecider
$d.AltPassthrough = $true
[void](AltDown $d)
Check 'interface sem resposta (AltPassthrough): o Alt+Tab é do Windows' (Sig (TabDown $d)) 'False/0/-'
$d = New-AltDecider
$d.Passthrough = $true
[void](AltDown $d)
Check 'Passthrough geral: o Alt+Tab também passa' (Sig (TabDown $d)) 'False/0/-'
$d = New-AltDecider
[void](AltDown $d); [void](TabDown $d)
$d.AltPassthrough = $true
Check 'AltPassthrough no meio da faixa: o Tab seguinte passa para o Windows' (Sig (TabDown $d)) 'False/0/-'
$d = New-AltDecider
[void](AltDown $d); [void](TabDown $d)
$d.MapAltTab = $false
Check 'MapAltTab desligado no meio da faixa (ex.: anti-cheat abriu): o Tab seguinte passa' (Sig (TabDown $d)) 'False/0/-'
Check 'e soltar o Alt só cancela o menu do app, sem a ação de trocar' (Sig (Ev $d $VK_ALT $true)) 'True/0/E8+100E8+100A4'

# Alt que o gancho acha apertado mas já foi solto (soltar perdido)
$d = New-AltDecider
[void](AltDown $d)
Check 'Tab com o Alt já solto de verdade (soltar perdido): passa' (Sig (Ev $d $VK_TAB $false $false $false $false)) 'False/0/-'
Check 'e o gancho esqueceu o Alt: o Tab seguinte sem Alt também passa' (Sig (Ev $d $VK_TAB $false $false $false $false)) 'False/0/-'
$d = New-AltDecider
[void](AltDown $d); [void](TabDown $d)
$script:clock += 5000   # o soltar do Alt se perdeu e o usuário aperta o Alt de novo, muito depois
Check 'Alt apertado de novo muito depois: o toque é novo (a faixa velha não vale)' ((Sig (AltDown $d)), (Sig (TabDown $d))) @('False/0/-', 'True/21/-')

# Outra tecla durante a faixa (Alt+F4): a faixa fecha e a tecla vai ao Windows
$d = New-AltDecider
[void](AltDown $d); [void](TabDown $d)
Check 'Shift apertado durante a faixa não cancela' (Sig (Ev $d $VK_SHIFT $false $true $false $true)) 'False/0/-'
Check 'e a faixa segue (Tab = 23)' (Sig (TabDown $d)) 'True/23/-'
Check 'F4 (Alt+F4) durante a faixa: passa para o Windows e cancela a faixa (25)' (Sig (Ev $d $VK_F4 $false $false $false $true)) 'False/25/-'
Check 'depois do F4, soltar o Alt só cancela o menu (sem trocar)' (Sig (Ev $d $VK_ALT $true)) 'True/0/E8+100E8+100A4'

# O host encerra a sessão (15 s, interface sem resposta, clique num cartão)
$d = New-AltDecider
[void](AltDown $d); [void](TabDown $d)
$d.AbortAlt()
Check 'AbortAlt: soltar o Alt não manda trocar (a sessão do host já acabou), mas ainda cancela o menu' (Sig (Ev $d $VK_ALT $true)) 'True/0/E8+100E8+100A4'
[void](AltDown $d)
Check 'e o Alt+Tab seguinte volta a abrir a faixa (ação 21)' (Sig (TabDown $d)) 'True/21/-'

# Alt direito e Alt genérico
$d = New-AltDecider
[void](Ev $d $VK_RALT $false $false $false $true)
Check 'Alt direito + Tab: ação 21' (Sig (TabDown $d)) 'True/21/-'
Check 'soltar o Alt direito: injeta o Alt direito solto (0xA5)' (Sig (Ev $d $VK_RALT $true)) 'True/26/E8+100E8+100A5'
$d = New-AltDecider
[void](Ev $d 0x12 $false $false $false $true)
Check 'VK_MENU genérico (0x12) também vale' (Sig (TabDown $d)) 'True/21/-'
$d = New-AltDecider
[void](AltDown $d); [void](Ev $d $VK_RALT $false $false $false $true); [void](TabDown $d)
Check 'dois Alt apertados: soltar um só passa' (Sig (Ev $d $VK_ALT $true)) 'False/0/-'
Check 'soltar o último troca' ((Ev $d $VK_RALT $true).Action) 26

# As regras da Win seguem as mesmas com o Alt+Tab ligado
$d = New-AltDecider
[void](Ev $d $VK_WIN $false)
Check 'Win sozinha continua abrindo Apps (ação 1)' (Sig (Ev $d $VK_WIN $true)) 'True/1/E8+100E8+1005B'
$d = New-AltDecider
[void](Ev $d $VK_WIN $false)
Check 'Win+Tab continua abrindo a visão de tarefas (ação 5)' (Sig (Ev $d $VK_TAB $false)) 'True/5/-'
$d = New-AltDecider
[void](Ev $d $VK_WIN $false)
[void](Ev $d 0x53 $false)
Check 'Win+S continua abrindo Apps ao soltar a Win' ((Ev $d $VK_WIN $true).Action) 1
$d = New-AltDecider
$d.MapAltTab = $false
[void](Ev $d $VK_WIN $false)
Check 'sem MapAltTab as regras da Win seguem iguais (Win+Tab = ação 5)' ((Ev $d $VK_TAB $false).Action) 5

# ---------- 2. Sessão do host (windows-view.ps1) com Windows simulado ----------
$view = Join-Path $HOST_DIR 'windows-view.ps1'
foreach ($fn in (Import-HostFunctions $view @('Get-AltTabStartIndex', 'Step-AltTabIndex', 'Start-AltTab', 'Step-AltTab', 'Stop-AltTab', 'Set-AltTabNoAck', 'Receive-AltTabAck', 'Receive-AltTabPick', 'Receive-AltTab', 'Reset-AltTab'))) { . $fn }
function Write-NotchLog($msg) { $script:logs.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function New-FakeTimer {
    $t = New-Object psobject -Property @{ IsEnabled = $false }
    $t | Add-Member -MemberType ScriptMethod -Name Start -Value { $this.IsEnabled = $true }
    $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $this.IsEnabled = $false }
    $t
}
$ALTTAB_MAX = 20
$altTabAckTimer = New-FakeTimer
$altTabHoldTimer = New-FakeTimer
$script:altTabOn = $false; $script:altTabItems = @(); $script:altTabIds = @{}; $script:altTabIndex = 0; $script:altTabWaiting = $false; $script:altTabNoAck = $false
$script:block = $null
$script:listReads = 0; $script:thumbClears = 0; $script:replays = 0; $script:syncs = 0
$script:focused = New-Object System.Collections.Generic.List[long]
$script:keyboard = New-Object System.Collections.Generic.List[bool]
function Test-WindowsViewAvailable { $true }
function Get-WindowsViewBlockNow { $script:block }
function Get-DockWindowList { $script:listReads++; $script:wins }
function Get-WindowsViewScreens($wins) { @{ monitors = @{}; handles = @() } }
function ConvertTo-WindowsViewItems($wins, $monitors, $handles, [int]$max) {
    @($wins | ForEach-Object { @{ id = [string]$_.id; title = [string]$_.title; app = 'App'; icon = $null; minimized = $false; screen = $null } } | Select-Object -First $max)
}
function Clear-DockThumbs { $script:thumbClears++ }
function Set-KeyboardMode([bool]$on, [switch]$NoRestore) { $script:keyboard.Add($on) }
function Set-DockWindowFocus([long]$id) { $script:focused.Add($id) }
function Sync-WinKey { $script:syncs++ }
function Resume-AltTabToWindows { $script:replays++ }   # o real injeta um Tab de verdade: aqui só conta
$script:winKeyHook = New-Object psobject -Property @{ Decider = (New-AltDecider) }
function New-Wins([int]$count) { if ($count -le 0) { return @() }; @(1..$count | ForEach-Object { @{ id = [string](1000 + $_); title = "Segredo $_"; exe = 'x'; path = 'x' } }) }
function Reset-Test([int]$count = 4) {
    $script:wins = New-Wins $count
    $script:sent.Clear(); $script:logs.Clear(); $script:focused.Clear(); $script:keyboard.Clear()
    $script:block = $null; $script:listReads = 0; $script:thumbClears = 0; $script:replays = 0; $script:syncs = 0
    if (-not $script:winKeyHook) { $script:winKeyHook = New-Object psobject -Property @{ Decider = $null } }
    $script:winKeyHook.Decider = New-AltDecider
    Reset-AltTab
    $script:sent.Clear(); $script:logs.Clear()
}

Check 'índice inicial: com 4 janelas começa na anterior (1)' (Get-AltTabStartIndex 4 $false) 1
Check 'índice inicial: com Shift começa na última (3)' (Get-AltTabStartIndex 4 $true) 3
Check 'índice inicial: com 1 janela fica em 0' (Get-AltTabStartIndex 1 $false) 0
Check 'índice inicial: com 0 janelas fica em 0' (Get-AltTabStartIndex 0 $true) 0
Check 'andar do último para o primeiro: volta' (Step-AltTabIndex 3 4 1) 0
Check 'andar do primeiro para trás: vai para o último' (Step-AltTabIndex 0 4 -1) 3
Check 'andar no meio' (Step-AltTabIndex 1 4 1) 2
Check 'andar com 0 janelas não quebra' (Step-AltTabIndex 0 0 1) 0

# Alt+Tab (21): a lista e o índice vêm do host
Reset-Test 4
Receive-AltTab 21
$open = $script:sent | Where-Object { $_.type -eq 'altTab' } | Select-Object -First 1
Check 'ação 21: a faixa abre com a lista do host e o índice 1' @($script:altTabOn, $open.open, @($open.items).Count, $open.index) @($true, $true, 4, 1)
Check 'a lista está na ordem do Windows (a mais recente primeiro)' @($open.items | ForEach-Object { $_.id }) @('1001', '1002', '1003', '1004')
Check 'a faixa guarda os ids da sessão (para as miniaturas) e tira as miniaturas antigas' @($script:altTabIds.Count, ($script:thumbClears -ge 1)) @(4, $true)
Check 'espera o altTabAck da interface (1 s) e o limite de 15 s está contando' @($script:altTabWaiting, $altTabAckTimer.IsEnabled, $altTabHoldTimer.IsEnabled) @($true, $true, $true)
Check 'o host leu a lista uma vez' $script:listReads 1
$script:sent.Clear()
Receive-AltTab 23
Receive-AltTab 23
Check 'Tab, Tab: índices 2 e 3 (só o índice vai à interface)' @($script:sent | ForEach-Object { "$($_.type):$($_.index):$($_.ContainsKey('items'))" }) @('altTab:2:False', 'altTab:3:False')
Receive-AltTab 23
Check 'do último volta para o primeiro' $script:altTabIndex 0
Receive-AltTab 24
Check 'Shift+Tab do primeiro vai para o último' $script:altTabIndex 3
$script:sent.Clear()
Receive-AltTab 26
Check 'soltar o Alt (26) traz a janela do índice (a 1004) sem depender da interface' @($script:focused.Count, $script:focused[0]) @(1, 1004)
Check 'a faixa fecha (open = false), solta o teclado do notch e as miniaturas' @($script:altTabOn, $script:sent[0].open, $script:keyboard[0], $altTabHoldTimer.IsEnabled, $altTabAckTimer.IsEnabled) @($false, $false, $false, $false, $false)

# Toque rápido: 21 e 26 em seguida, a interface nem chega a desenhar
Reset-Test 3
Receive-AltTab 21; Receive-AltTab 26
Check 'toque rápido troca direto para a janela anterior (índice 1)' @($script:focused.Count, $script:focused[0]) @(1, 1002)
# Alt+Shift+Tab: começa na última
Reset-Test 4
Receive-AltTab 22
Check 'ação 22: a faixa abre no último índice' $script:altTabIndex 3
Receive-AltTab 26
Check 'e soltar traz a última janela' $script:focused[0] 1004
# Esc cancela
Reset-Test 4
Receive-AltTab 21; Receive-AltTab 23
$script:sent.Clear()
Receive-AltTab 25
Check 'Esc (25): fecha sem trocar' @($script:focused.Count, $script:altTabOn, $script:sent[0].open) @(0, $false, $false)
Receive-AltTab 26
Check 'depois do cancelar, um 26 sozinho não troca nada' $script:focused.Count 0
# 23 sem faixa abre uma (o host é quem manda na sessão)
Reset-Test 4
Receive-AltTab 23
Check 'Tab sem faixa aberta (ex.: depois dos 15 s) abre a faixa' @($script:altTabOn, $script:altTabIndex) @($true, 1)
# Uma janela só / nenhuma
Reset-Test 1
Receive-AltTab 21
Check 'com uma janela só a faixa abre no índice 0' @($script:altTabOn, $script:altTabIndex) @($true, 0)
Reset-Test 0
Receive-AltTab 21
Check 'sem janelas nenhuma faixa abre' @($script:altTabOn, $script:sent.Count) @($false, 0)

# Bloqueio (anti-cheat, Modo Jogo, tela cheia) chegou antes da vigia: não lê janela nenhuma e devolve o Tab ao Windows
foreach ($reason in 'anticheat', 'game', 'fullscreen') {
    Reset-Test 4
    $script:block = $reason
    Receive-AltTab 21
    Check "bloqueio ($reason): nada é lido, nenhuma faixa, o Tab volta ao Windows" @($script:listReads, $script:altTabOn, $script:sent.Count, $script:replays) @(0, $false, 0, 1)
}

# Interface sem resposta: o Alt+Tab fica com o Windows até ela responder
Reset-Test 4
Receive-AltTab 21
$d = $script:winKeyHook.Decider
$ackTick = Get-TickBlock $view 'altTabAckTimer'
. $ackTick
Check 'sem altTabAck em 1 s: a faixa fecha e o Alt+Tab passa a ser do Windows (AltPassthrough)' @($script:altTabOn, $script:altTabNoAck, $d.AltPassthrough) @($false, $true, $true)
Check 'o log diz que a interface não respondeu (sem tecla nem título)' (@($script:logs | Where-Object { $_ -match 'Alt\+Tab: a interface não respondeu' }).Count) 1
Receive-AltTabAck
Check 'altTabAck atrasado: o Alt+Tab do notch volta' @($script:altTabNoAck, $d.AltPassthrough) @($false, $false)
# altTabAck dentro do prazo: acaba a espera e não passa a Windows
Reset-Test 4
Receive-AltTab 21
Receive-AltTabAck
. $ackTick
Check 'altTabAck em tempo: a espera acaba e o prazo não derruba nada' @($script:altTabWaiting, $script:altTabNoAck, $script:altTabOn) @($false, $false, $true)
# 15 s com o Alt apertado: fecha sozinha e o gancho para de engolir
Reset-Test 4
$d = $script:winKeyHook.Decider
[void](AltDown $d); [void](TabDown $d); Receive-AltTab 21
$holdTick = Get-TickBlock $view 'altTabHoldTimer'
$script:sent.Clear()
. $holdTick
Check '15 s sem soltar o Alt: a faixa fecha sem trocar' @($script:altTabOn, $script:focused.Count, $script:sent[0].open) @($false, 0, $false)
Check 'e o gancho encerra a sessão (soltar o Alt não manda trocar)' (Sig (Ev $d $VK_ALT $true)) 'True/0/E8+100E8+100A4'
# Clique num cartão
Reset-Test 4
$d = $script:winKeyHook.Decider
[void](AltDown $d); [void](TabDown $d); Receive-AltTab 21
Receive-AltTabPick ([pscustomobject]@{ type = 'altTabPick'; index = 2 })
Check 'clique no cartão 2 troca para a janela 1003 e fecha a faixa' @($script:focused[0], $script:altTabOn) @(1003, $false)
Check 'o gancho encerra a sessão (o Alt pode continuar apertado)' (Sig (Ev $d $VK_ALT $true)) 'True/0/E8+100E8+100A4'
foreach ($bad in -1, 4, 99, 'x', $null, 1.5) {
    Reset-Test 4
    Receive-AltTab 21
    Receive-AltTabPick ([pscustomobject]@{ type = 'altTabPick'; index = $bad })
    Check "clique com índice inválido ($bad) é ignorado" @($script:focused.Count, $script:altTabOn) @(0, $true)
}
Reset-Test 4
Receive-AltTabPick ([pscustomobject]@{ type = 'altTabPick'; index = 1 })
Check 'clique sem faixa aberta é ignorado' $script:focused.Count 0
# Reset (interface recarregou, gancho solto)
Reset-Test 4
Receive-AltTab 21
$script:altTabNoAck = $true; $script:winKeyHook.Decider.AltPassthrough = $true
Reset-AltTab
Check 'Reset-AltTab: fecha a faixa e a espera, e o Alt+Tab do notch volta' @($script:altTabOn, $script:altTabNoAck, $script:winKeyHook.Decider.AltPassthrough, $altTabAckTimer.IsEnabled, $altTabHoldTimer.IsEnabled) @($false, $false, $false, $false, $false)

# Privacidade: nenhum título nem tecla no log, em nenhum caminho
Reset-Test 4
Receive-AltTab 21; Receive-AltTab 23; Receive-AltTab 26
Receive-AltTab 21; . $holdTick; Receive-AltTab 21; . $ackTick; Receive-AltTabAck
Check 'o log da sessão nunca recebe título de janela' (@($script:logs | Where-Object { $_ -match 'Segredo' }).Count) 0
$altSection = (Get-Content $view -Raw -Encoding UTF8).Split('# ---------- ALT+TAB DO NOTCH ----------')[1]
$logLines = @(($altSection -split "`n") | Where-Object { $_ -match 'Write-NotchLog' })
Check 'nenhum Write-NotchLog do Alt+Tab cita título, item ou tecla' (@($logLines | Where-Object { $_ -match '(?i)title|\.id\b|\$it\b|items|\$vk|key' }).Count) 0

# ---------- 3. winkey.ps1: captura ligada só pelo Alt+Tab, pausas e log ----------
$winkey = Join-Path $HOST_DIR 'winkey.ps1'
foreach ($fn in (Import-HostFunctions $winkey @('Get-WinKeyWant', 'Sync-WinKey', 'Stop-WinKeyHook', 'Stop-WinKey', 'Test-AltTabWanted', 'Set-AltTabCaptureLog', 'Receive-WinKey', 'Send-WinKeyState', 'Set-WinKeyNoAck', 'Set-WinKeyDigitSlots'))) { . $fn }
$script:dockMode = $false
$script:anticheat = $false
$script:available = $true
function Test-DockMode { $script:dockMode }
function Test-ModuleOn([string]$key) { $true }
function Test-WinKeyAnticheat { $script:anticheat }
function Test-WindowsViewAvailable { $script:available }
function New-WinKeyHook {
    $h = New-Object psobject -Property @{ Decider = (New-Object Notch2.WinKey.Decider); Installed = $true; BypassExes = @(); Disposed = $false }
    $h | Add-Member -MemberType ScriptMethod -Name Dispose -Value { $this.Disposed = $true }
    $h
}
$WINKEY_BYPASS = 'mstsc'
$WINKEY_TEST_FLAG = Join-Path ([IO.Path]::GetTempPath()) ('nao-existe-' + [guid]::NewGuid().ToString('N'))
$WINKEY_PARTS = @{ 1 = 'apps'; 2 = 'notices'; 3 = 'device'; 4 = 'tray'; 5 = 'windows' }
$WINKEY_SLOT_BASE = 10; $WINKEY_ALT_FIRST = 21; $WINKEY_ALT_LAST = 26
$script:winKeyAckTimer = New-FakeTimer
$script:winKeyHook = $null; $script:winKeyNoAck = $false; $script:winKeyWaiting = $false
$script:winKeyCur = @{ state = 'off'; reason = $null }; $script:winKeySent = $null; $script:winKeySlots = 0
$script:altTabCapture = 'off'
$script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false
function New-AltCfg([bool]$win = $false, [bool]$alt = $true, [bool]$pauseAnticheat = $true) {
    @{ ligado = $win; pesquisar = $true; avisos = $true; controles = $true; bandeja = $true; numeros = $true; tarefas = $true; altTab = $alt; pausarAnticheat = $pauseAnticheat }
}
function Alt-Logs { @($script:logs | Where-Object { $_ -match '^Alt\+Tab:' }) }
$script:logs.Clear(); $script:sent.Clear()

# Só o Alt+Tab ligado (tecla Win desligada): o gancho existe e a Win não é mapeada
$script:notchSettings = [pscustomobject]@{ teclaWin = (New-AltCfg $false $true) }
Sync-WinKey
$d = $script:winKeyHook.Decider
Check 'só o Alt+Tab ligado: o gancho liga' @($script:winKeyCur.state, ($null -ne $script:winKeyHook)) @('on', $true)
Check 'só o Alt+Tab ligado: MapAltTab liga e nenhum atalho da Win é mapeado' @($d.MapAltTab, $d.MapWin, $d.MapS, $d.MapN, $d.MapA, $d.MapB, $d.MapTab, $d.MapDigits) @($true, $false, $false, $false, $false, $false, $false, $false)
Check 'o log diz que a captura ligou' (Alt-Logs) @('Alt+Tab: captura ligada')
Sync-WinKey
Check 'sincronizar de novo não repete o log' @(Alt-Logs).Count 1

# Anti-cheat: o Alt+Tab pausa sempre, sem a Win o gancho inteiro solta
$hookBefore = $script:winKeyHook
$script:anticheat = $true; Sync-WinKey
Check 'anti-cheat aberto: gancho solto (só o Alt+Tab ligado) e pausado por anticheat' @(($null -eq $script:winKeyHook), $hookBefore.Disposed, $script:winKeyCur.state, $script:winKeyCur.reason) @($true, $true, 'paused', 'anticheat')
Check 'o log diz o motivo, sem tecla' @(Alt-Logs)[-1] 'Alt+Tab: captura solta (anticheat)'
$script:anticheat = $false; Sync-WinKey
Check 'anti-cheat fechou: o gancho volta' @($script:winKeyCur.state, $script:winKeyHook.Decider.MapAltTab) @('on', $true)

# Com a Win ligada e "pausar com anti-cheat" desligado, a Win segue, mas o Alt+Tab do notch pausa SEMPRE
$script:notchSettings = [pscustomobject]@{ teclaWin = (New-AltCfg $true $true $false) }
Sync-WinKey
$script:logs.Clear()
$script:anticheat = $true; Sync-WinKey
$d = $script:winKeyHook.Decider
Check 'Win ligada com "pausar" desligado e anti-cheat aberto: a Win segue, o Alt+Tab não' @($script:winKeyCur.state, $d.MapWin, $d.MapAltTab) @('on', $true, $false)
Check 'e o log registra que o Alt+Tab soltou por anticheat' (Alt-Logs) @('Alt+Tab: captura solta (anticheat)')
$script:anticheat = $false; Sync-WinKey
Check 'anti-cheat fechou: o Alt+Tab volta' $script:winKeyHook.Decider.MapAltTab $true

# Modo Jogo, tela cheia, interface sem pronta
foreach ($case in @(@{ name = 'Modo Jogo'; set = { $script:gameOn = $true }; unset = { $script:gameOn = $false }; reason = 'game' }, @{ name = 'tela cheia'; set = { $script:fullscreen = $true }; unset = { $script:fullscreen = $false }; reason = 'fullscreen' }, @{ name = 'interface não pronta'; set = { $script:uiReady = $false }; unset = { $script:uiReady = $true }; reason = 'noUi' })) {
    $script:notchSettings = [pscustomobject]@{ teclaWin = (New-AltCfg $false $true) }
    Sync-WinKey
    $script:logs.Clear()
    & $case.set; Sync-WinKey
    Check "$($case.name): gancho solto e log com o motivo" @(($null -eq $script:winKeyHook), $script:winKeyCur.reason, @(Alt-Logs)[-1]) @($true, $case.reason, "Alt+Tab: captura solta ($($case.reason))")
    & $case.unset; Sync-WinKey
}

# Opção desligada nos Ajustes: solta e diz "off"
$script:notchSettings = [pscustomobject]@{ teclaWin = (New-AltCfg $true $true) }
Sync-WinKey
$script:logs.Clear()
$script:notchSettings = [pscustomobject]@{ teclaWin = (New-AltCfg $true $false) }
Sync-WinKey
Check 'opção desligada com a Win ligada: o gancho fica (Win) e o Alt+Tab solta (off)' @($script:winKeyCur.state, $script:winKeyHook.Decider.MapAltTab, @(Alt-Logs)[-1]) @('on', $false, 'Alt+Tab: captura solta (off)')
# Sem a lista de janelas (host sem a capacidade): o Alt+Tab não liga
$script:notchSettings = [pscustomobject]@{ teclaWin = (New-AltCfg $false $true) }
$script:available = $false
Sync-WinKey
Check 'sem a capacidade windowsView o Alt+Tab não liga' @($script:winKeyCur.state, ($null -eq $script:winKeyHook)) @('off', $true)
$script:available = $true
# Tudo desligado: nada
$script:notchSettings = [pscustomobject]@{ teclaWin = (New-AltCfg $false $false) }
Sync-WinKey
Check 'tudo desligado: nenhum gancho' @($script:winKeyCur.state, ($null -eq $script:winKeyHook)) @('off', $true)
# Ligar de volta e o Passthrough do Alt vem do estado da espera
$script:notchSettings = [pscustomobject]@{ teclaWin = (New-AltCfg $false $true) }
$script:altTabNoAck = $true
Sync-WinKey
Check 'o Sync passa o AltPassthrough ao gancho (interface sem resposta)' $script:winKeyHook.Decider.AltPassthrough $true
$script:altTabNoAck = $false

# Roteamento: 21..26 vão para o Alt+Tab; as outras ações continuam iguais
Reset-Test 4
$script:winKeyHook = New-Object psobject -Property @{ Decider = (New-AltDecider); Disposed = $false }
$script:sent.Clear()
Receive-WinKey 21
Check 'a ação 21 do gancho abre a faixa (e não é um shellOpen)' @($script:altTabOn, ($script:sent | ForEach-Object { $_.type })) @($true, 'altTab')
Check 'a ação do Alt+Tab não liga a espera do shellAck da Win' $script:winKeyWaiting $false
$script:sent.Clear()
Receive-WinKey 5
Check 'a ação 5 (Win+Tab) continua um shellOpen windows' @($script:sent[0].type, $script:sent[0].part) @('shellOpen', 'windows')
Receive-WinKey 26
Check 'a ação 26 fecha e troca' @($script:altTabOn, $script:focused.Count) @($false, 1)

# ---------- 4. Configuração (teclaWin.altTab <-> winKey.altTab) ----------
$extra = Join-Path $HOST_DIR 'settings-extra.ps1'
foreach ($line in ([IO.File]::ReadAllLines($extra) | Where-Object { $_ -match '^\$WINKEY_(FLAGS|DEFAULTS|UI)\s*=' })) { Invoke-Expression $line }
foreach ($fn in (Import-HostFunctions $extra @('ConvertTo-WinKeySettings', 'ConvertFrom-UiWinKey', 'ConvertTo-UiWinKey', 'ConvertTo-ExtraBool', 'Get-ExtraProp'))) { . $fn }
Check 'config sem altTab: desligado por padrão' (ConvertTo-WinKeySettings @{ ligado = $true }).altTab $false
Check 'config com altTab true: ligado' (ConvertTo-WinKeySettings @{ altTab = $true }).altTab $true
Check 'config com altTab que não é booleano: padrão (desligado)' (ConvertTo-WinKeySettings @{ altTab = 'sim' }).altTab $false
Check 'interface -> config: altTab true' (ConvertFrom-UiWinKey ([pscustomobject]@{ winKey = [pscustomobject]@{ enabled = $false; altTab = $true } })).altTab $true
Check 'interface -> config: sem altTab = padrão (desligado)' (ConvertFrom-UiWinKey ([pscustomobject]@{ winKey = [pscustomobject]@{ enabled = $true } })).altTab $false
Check 'config -> interface: altTab true vira altTab true' (ConvertTo-UiWinKey @{ altTab = $true }).altTab $true
Check 'o Alt+Tab ligado não depende da tecla Win ligada na config' (ConvertTo-WinKeySettings @{ ligado = $false; altTab = $true }).altTab $true

# ---------- 5. Texto dos arquivos: miniaturas da faixa, nada de handle novo, nada de tecla em log ----------
$thumbs = Get-Content (Join-Path $HOST_DIR 'dock-thumbs.ps1') -Raw -Encoding UTF8
Check 'as miniaturas da faixa usam a fonte "windows" com os ids da faixa (altTabIds)' @(($thumbs -match 'windowsViewOn -or \$script:altTabOn'), ($thumbs -match 'altTabIds')) @($true, $true)
$cs = Get-Content (Join-Path $HOST_DIR 'winkey.cs') -Raw -Encoding UTF8
Check 'winkey.cs: nenhum log, arquivo, console ou rastreio (a tecla nunca sai do gancho)' (@($cs | Select-String -Pattern '(Console\.|System\.IO\.File|File\.(Write|Append|Create)|Debug\.|Trace\.|WriteLine)' -AllMatches).Matches.Count) 0
Check 'winkey.cs: a janela da frente só é conferida no primeiro Tab do Alt+Tab' (@([regex]::Matches($cs, 'ForegroundBypass\(\)')).Count) 3   # 2 chamadas (Win e Tab) + a definição
Check 'constantes: 15 s e 1 s' @(((Get-Content $view -Raw -Encoding UTF8) -match '\$ALTTAB_HOLD_S\s*=\s*15\b'), ((Get-Content $view -Raw -Encoding UTF8) -match '\$ALTTAB_ACK_MS\s*=\s*1000\b')) @($true, $true)

Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) FALHA(S)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
