# Teste da visão de tarefas do notch (JV1, Win+Tab): o Decider real (Win+Tab = ação 5 na hora; Shift, Ctrl e Alt passam; opção desligada passa; pausa e
# tecla injetada), as funções reais do windows-view.ps1 (bloqueio por anti-cheat, jogo e tela cheia; lista; rótulo de tela; ação só em id da lista) e as
# miniaturas por fonte (ids de uma fonte não valem na outra). Nada de gancho de verdade, janela, miniatura do DWM nem config.json.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\janelas.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:logged = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]
$script:calls = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog($msg) { $script:logged.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function Import-HostFunctions([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $texts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text })
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}

Add-Type -AssemblyName WindowsBase
Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'winkey.cs')))

$TMP = Join-Path ([IO.Path]::GetTempPath()) ("teste-janelas-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $TMP | Out-Null
$WINKEY_TEST_FLAG = Join-Path $TMP 'tecla-win-teste.ativo'
Set-Content -Path $WINKEY_TEST_FLAG -Value '' -Encoding ASCII

try {
    # ---------- 1. Decider real: Win+Tab ----------
    $T = [Notch2.WinKey.Decider]::TEST_MAGIC
    $VK_WIN = 0x5B; $VK_TAB = 0x09
    $script:clock = [uint32]1000
    function Ev($d, [int]$vk, [bool]$up, [bool]$shift = $false, [bool]$ctrl = $false, [bool]$alt = $false) {
        $script:clock += 10
        $d.OnKey($vk, $up, $true, $T, $script:clock, $shift, $ctrl, $alt, $false)
    }
    function New-TestDecider([bool]$tab) {
        $d = New-Object Notch2.WinKey.Decider
        $d.AcceptTestInjected = [bool](Test-Path $WINKEY_TEST_FLAG)
        $d.MapWin = $true; $d.MapS = $true; $d.MapN = $true; $d.MapA = $true; $d.MapB = $true
        $d.MapTab = $tab
        $d
    }
    function Sig($r) { "$($r.Swallow)/$($r.Action)/$(if ($null -ne $r.Inject) { 'inj' } else { '-' })" }

    Check 'a ação da visão de tarefas é a 5' ([Notch2.WinKey.Decider]::ACTION_TASKS) 5

    $d = New-TestDecider $true
    [void](Ev $d $VK_WIN $false)
    Check 'Win+Tab: o Tab é engolido e vira a ação 5 na hora' (Sig (Ev $d $VK_TAB $false)) 'True/5/-'
    Check 'Win+Tab segurado: a repetição é engolida sem nova ação' (Sig (Ev $d $VK_TAB $false)) 'True/0/-'
    Check 'Win+Tab: soltar o Tab é engolido' (Sig (Ev $d $VK_TAB $true)) 'True/0/-'
    Check 'soltar a Win depois do Tab: engole e injeta só a máscara (não abre o Iniciar nem Apps)' (Sig (Ev $d $VK_WIN $true)) 'True/0/inj'
    Check 'depois disso a Win sozinha volta a abrir Apps' ((Ev $d $VK_WIN $false).Action, (Ev $d $VK_WIN $true).Action) @(0, 1)

    $d = New-TestDecider $true
    [void](Ev $d $VK_WIN $false)
    Check 'Win+Tab de novo com a Win apertada: abre outra vez (o notch alterna)' ((Sig (Ev $d $VK_TAB $false)), (Sig (Ev $d $VK_TAB $true)), (Sig (Ev $d $VK_TAB $false))) @('True/5/-', 'True/0/-', 'True/5/-')

    foreach ($case in @(@('Shift', $true, $false, $false), @('Ctrl', $false, $true, $false), @('Alt', $false, $false, $true))) {
        $d = New-TestDecider $true
        [void](Ev $d $VK_WIN $false $case[1] $case[2] $case[3])
        Check "Win+$($case[0])+Tab: o Tab passa para o Windows" (Sig (Ev $d $VK_TAB $false $case[1] $case[2] $case[3])) 'False/0/-'
        [void](Ev $d $VK_TAB $true $case[1] $case[2] $case[3])
        Check "Win+$($case[0])+Tab: a Win ao soltar também passa" (Sig (Ev $d $VK_WIN $true)) 'False/0/-'
    }

    # Shift apertado depois da Win (a Win foi tocada limpa): o Tab com Shift passa
    $d = New-TestDecider $true
    [void](Ev $d $VK_WIN $false)
    Check 'Shift apertado entre a Win e o Tab: o Tab passa' (Sig (Ev $d $VK_TAB $false $true)) 'False/0/-'

    $d = New-TestDecider $false
    [void](Ev $d $VK_WIN $false)
    Check 'opção desligada: o Tab passa para o Windows' (Sig (Ev $d $VK_TAB $false)) 'False/0/-'
    [void](Ev $d $VK_TAB $true)
    Check 'opção desligada: a Win ao soltar também passa' (Sig (Ev $d $VK_WIN $true)) 'False/0/-'

    $d = New-TestDecider $true
    $d.Passthrough = $true
    [void](Ev $d $VK_WIN $false)
    Check 'Passthrough (interface sem resposta): Win+Tab é do Windows' (Sig (Ev $d $VK_TAB $false)) 'False/0/-'

    $d = New-TestDecider $true
    [void]$d.OnKey($VK_WIN, $false, $true, $T, 5000, $false, $false, $false, $true)   # janela da frente elevada ou de área remota (bypass)
    Check 'bypass (app elevado ou área remota): Win+Tab é do Windows' (Sig (Ev $d $VK_TAB $false)) 'False/0/-'

    $d = New-TestDecider $true
    [void](Ev $d $VK_WIN $false)
    $r = $d.OnKey($VK_TAB, $false, $true, 12345, 6000, $false, $false, $false, $false)   # injetada sem a marca de teste
    Check 'Tab injetado por outro programa é ignorado (passa, sem ação)' (Sig $r) 'False/0/-'
    $r = $d.OnKey($VK_TAB, $false, $true, [Notch2.WinKey.Decider]::SELF_MAGIC, 6010, $false, $false, $false, $false)
    Check 'tecla injetada pelo próprio gancho é ignorada' (Sig $r) 'False/0/-'

    $d = New-TestDecider $true
    Check 'Tab sem a Win apertada passa' (Sig (Ev $d $VK_TAB $false)) 'False/0/-'

    $d = New-TestDecider $true
    $d.MapWin = $false
    [void](Ev $d $VK_WIN $false)
    Check 'módulo Apps desligado (MapWin falso): Win+Tab continua no notch' (Sig (Ev $d $VK_TAB $false)) 'True/5/-'

    # Outras teclas continuam como antes
    $d = New-TestDecider $true
    [void](Ev $d $VK_WIN $false)
    Check 'Win+S continua sendo Apps' ((Sig (Ev $d 0x53 $false)), (Sig (Ev $d 0x53 $true)), (Sig (Ev $d $VK_WIN $true))) @('True/0/-', 'True/0/-', 'True/1/inj')
    $d = New-TestDecider $true
    [void](Ev $d $VK_WIN $false)
    Check 'Win+E continua do Windows' (Sig (Ev $d 0x45 $false)) 'False/0/-'

    # ---------- 2. Gancho falso: Sync-WinKey liga MapTab só com a opção e a capacidade ----------
    foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'winkey.ps1') @('Get-WinKeyWant', 'Sync-WinKey', 'Stop-WinKeyHook', 'Send-WinKeyState'))) { . $b }
    foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'windows-view.ps1') @('Test-WindowsViewAvailable'))) { . $b }
    $WINKEY_BYPASS = @('mstsc'); $script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false
    function Test-ModuleOn($name) { $true }
    function Test-DockMode { $false }
    function Test-WinKeyAnticheat { $false }
    function New-WinKeyHook { $h = New-Object psobject -Property @{ Installed = $true; BypassExes = @(); Decider = (New-Object Notch2.WinKey.Decider) }; $h | Add-Member ScriptMethod Dispose {} -PassThru }
    $script:winKeyAckTimer = New-Object psobject; $script:winKeyAckTimer | Add-Member ScriptMethod Stop {}
    $script:winKeyWaiting = $false; $script:winKeyNoAck = $false; $script:winKeySlots = 0; $script:winKeyHook = $null; $script:winKeySent = $null; $script:winKeyCur = @{ state = 'off'; reason = $null }
    $script:notchSettings = @{ teclaWin = @{ ligado = $true; pesquisar = $true; avisos = $true; controles = $true; bandeja = $true; numeros = $true; tarefas = $true; pausarAnticheat = $true } }
    # os tipos do windows-view dependem de apps.cs e dock.cs: aqui só se confere que a função existe e responde a um tipo ausente sem erro
    $script:winKeyHook = $null
    Sync-WinKey
    $hook = $script:winKeyHook
    Check 'Sync-WinKey: gancho criado' ($null -ne $hook) $true
    Check 'Sync-WinKey: MapTab segue a capacidade (sem os tipos do dock no teste = desligado)' $hook.Decider.MapTab (Test-WindowsViewAvailable)
    $script:notchSettings.teclaWin.tarefas = $false
    Sync-WinKey
    Check 'Sync-WinKey: opção tarefas desligada = MapTab desligado' $script:winKeyHook.Decider.MapTab $false

    # ---------- 3. Funções do windows-view.ps1 ----------
    foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'windows-view.ps1') @('Get-WindowsViewBlock', 'Get-WindowScreenLabel', 'ConvertTo-WindowsViewItems', 'Get-WindowsViewScreens', 'Get-WindowsViewBlockNow', 'Update-WindowsView', 'Request-WindowsView', 'Invoke-WindowAction'))) { . $b }
    $WINDOWS_VIEW_MAX = 48; $WINDOWS_VIEW_TITLE = 120; $WINDOWS_VIEW_ACTIONS = 'focus', 'minimize', 'close'
    $script:windowsViewOn = $true; $script:windowViewIds = @{}; $script:windowViewSig = ''

    Check 'bloqueio: nada bloqueia' (Get-WindowsViewBlock $false $false $false) $null
    Check 'bloqueio: anti-cheat' (Get-WindowsViewBlock $true $false $false) 'anticheat'
    Check 'bloqueio: Modo Jogo' (Get-WindowsViewBlock $false $true $false) 'game'
    Check 'bloqueio: tela cheia' (Get-WindowsViewBlock $false $false $true) 'fullscreen'
    Check 'bloqueio: anti-cheat vence o jogo e a tela cheia' (Get-WindowsViewBlock $true $true $true) 'anticheat'

    Check 'rótulo de tela: uma tela só = sem etiqueta' (Get-WindowScreenLabel 200 @(100)) $null
    Check 'rótulo de tela: a primeira' (Get-WindowScreenLabel 100 @(100, 200)) 'Tela 1'
    Check 'rótulo de tela: a segunda (monitor externo)' (Get-WindowScreenLabel 200 @(100, 200)) 'Tela 2'
    Check 'rótulo de tela: tela desconhecida = sem etiqueta' (Get-WindowScreenLabel 999 @(100, 200)) $null

    function Test-DockFrameHost([string]$exe) { [bool]($exe -match '(^|\\)applicationframehost\.exe$') }
    function Get-ExeName([string]$path) { 'App de ' + [IO.Path]::GetFileNameWithoutExtension($path) }
    function Get-AppIconKey([string]$parsing) { "app:$parsing" }
    $wins = @(
        @{ id = '101'; title = 'LOG.md - note-setup'; exe = 'c:\apps\code.exe'; path = 'C:\Apps\Code.exe'; aumid = ''; minimized = $false },
        @{ id = '102'; title = 'Calculadora'; exe = 'c:\windows\system32\applicationframehost.exe'; path = 'C:\Windows\System32\ApplicationFrameHost.exe'; aumid = 'Microsoft.Calc_8wek!App'; minimized = $true },
        @{ id = '103'; title = ('x' * 300); exe = ''; path = ''; aumid = ''; minimized = $false }
    )
    $items = @(ConvertTo-WindowsViewItems $wins @{ '101' = 100; '102' = 200 } @(100, 200) 48)
    Check 'itens: mesma ordem e mesmo número' ($items | ForEach-Object { $_.id }) @('101', '102', '103')
    Check 'itens: app comum = nome do .exe e ícone do caminho' ($items[0].app, $items[0].icon) @('App de Code', 'app:C:\Apps\Code.exe')
    Check 'itens: app da Store = título e ícone pelo AUMID' ($items[1].app, $items[1].icon) @('Calculadora', 'app:shell:AppsFolder\Microsoft.Calc_8wek!App')
    Check 'itens: minimizada' ($items[1].minimized, $items[0].minimized) @($true, $false)
    Check 'itens: etiqueta de tela com dois monitores' ($items[0].screen, $items[1].screen, $items[2].screen) @('Tela 1', 'Tela 2', $null)
    Check 'itens: título cortado em 120' $items[2].title.Length 120
    Check 'itens: janela sem .exe usa o título como app e fica sem ícone' ($items[2].app.Length, $items[2].icon) @(120, $null)
    Check 'itens: o limite vale' @(ConvertTo-WindowsViewItems $wins @{} @() 2).Count 2

    # Update-WindowsView: lista, sem repetir, e bloqueios (a lista nem é lida quando bloqueado)
    $script:anticheat = $false
    function Test-WinKeyAnticheat { $script:anticheat }
    function Get-DockWindowList { $script:calls.Add('lista'); $script:fakeWins }
    $script:fakeWins = @($wins[0], $wins[1])
    $script:gameOn = $false; $script:fullscreen = $false
    $script:sent.Clear(); $script:calls.Clear()
    Update-WindowsView -Force
    Check 'lista: manda windowsView disponível com 2 itens' ($script:sent[0].type, $script:sent[0].available, @($script:sent[0].items).Count) @('windowsView', $true, 2)
    Check 'lista: guarda os ids para as ações e as miniaturas' (($script:windowViewIds.Keys | Sort-Object) -join ',') '101,102'
    Update-WindowsView
    Check 'lista: igual à anterior não manda de novo' $script:sent.Count 1
    $script:fakeWins = @($wins[0])
    Update-WindowsView
    Check 'lista: mudou, manda de novo' ($script:sent.Count, (($script:windowViewIds.Keys | Sort-Object) -join ',')) @(2, '101')

    $script:anticheat = $true; $script:calls.Clear(); $script:sent.Clear()
    Update-WindowsView
    Check 'anti-cheat: manda available false com o motivo' ($script:sent[0].available, $script:sent[0].reason, @($script:sent[0].items).Count) @($false, 'anticheat', 0)
    Check 'anti-cheat: a lista de janelas NÃO é lida (nenhum handle aberto)' $script:calls.Count 0
    Check 'anti-cheat: ids da lista esquecidos (nenhuma ação vale)' $script:windowViewIds.Count 0
    Update-WindowsView
    Check 'anti-cheat: aviso repetido não é mandado de novo' $script:sent.Count 1
    $script:anticheat = $false; $script:gameOn = $true; $script:sent.Clear()
    Update-WindowsView
    Check 'Modo Jogo: available false, motivo game, lista não lida' ($script:sent[0].available, $script:sent[0].reason, $script:calls.Count) @($false, 'game', 0)
    $script:gameOn = $false; $script:fullscreen = $true; $script:sent.Clear()
    Update-WindowsView
    Check 'tela cheia: available false, motivo fullscreen' ($script:sent[0].available, $script:sent[0].reason) @($false, 'fullscreen')
    $script:fullscreen = $false; $script:sent.Clear(); $script:windowsViewOn = $false
    Update-WindowsView -Force
    Check 'visão fechada: nada é lido nem mandado' ($script:sent.Count, $script:calls.Count) @(0, 0)
    $script:windowsViewOn = $true

    # Ações: só id da última lista
    function Set-KeyboardMode { param($on, [switch]$NoRestore) $script:calls.Add("teclado:$on") }
    function Set-DockWindowFocus([long]$id) { $script:calls.Add("focus:$id") }
    function Set-DockWindowMinimized([long]$id) { $script:calls.Add("min:$id") }
    function Close-DockWindow([long]$id) { $script:calls.Add("close:$id") }
    function Clear-DockThumbs { $script:calls.Add('limpa') }
    $windowsViewDebounce = New-Object psobject; $windowsViewDebounce | Add-Member ScriptMethod Stop {}; $windowsViewDebounce | Add-Member ScriptMethod Start {}
    $script:windowViewIds = @{ '101' = $true; '102' = $true }
    $script:calls.Clear()
    Invoke-WindowAction @{ id = '101'; action = 'focus' }
    Check 'ação focus: tira as miniaturas, solta o teclado e traz a janela' ($script:calls -join '|') 'limpa|teclado:False|focus:101'
    $script:calls.Clear()
    Invoke-WindowAction @{ id = '102'; action = 'close' }
    Check 'ação close: pede para fechar a janela' ($script:calls -join '|') 'teclado:False|close:102'
    $script:calls.Clear()
    Invoke-WindowAction @{ id = '102'; action = 'minimize' }
    Check 'ação minimize' ($script:calls -join '|') 'teclado:False|min:102'
    $script:calls.Clear()
    Invoke-WindowAction @{ id = '999'; action = 'close' }
    Invoke-WindowAction @{ id = '101'; action = 'kill' }
    Invoke-WindowAction @{ id = '101 '; action = 'close' }
    Invoke-WindowAction @{ id = $null; action = 'close' }
    Invoke-WindowAction @{ id = '101'; action = $null }
    Check 'ação: id fora da lista, ação desconhecida e valores estranhos são ignorados' $script:calls.Count 0
    Check 'o log nunca recebe título nem .exe' (@($script:logged | Where-Object { $_ -match 'LOG.md|Calculadora|code.exe' }).Count) 0

    # ---------- 4. Miniaturas por fonte ----------
    foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'region.ps1') @('Test-HitNumber'))) { . $b }
    foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'dock-thumbs.ps1') @('Test-DockThumbsAllowed', 'Test-WindowThumbsAllowed', 'Test-DockThumbBoxInside', 'ConvertTo-DockThumbRects'))) { . $b }
    $on = @{ dock = @{ miniaturas = $true } }; $off = @{ dock = @{ miniaturas = $false } }
    Check 'miniaturas da visão: tudo certo' (Test-WindowThumbsAllowed $on $true $false $false) $true
    Check 'miniaturas da visão: visão fechada' (Test-WindowThumbsAllowed $on $false $false $false) $false
    Check 'miniaturas da visão: Modo Jogo' (Test-WindowThumbsAllowed $on $true $true $false) $false
    Check 'miniaturas da visão: tela cheia' (Test-WindowThumbsAllowed $on $true $false $true) $false
    Check 'miniaturas da visão: o ajuste de privacidade "Miniaturas das janelas" desligado vale também aqui' (Test-WindowThumbsAllowed $off $true $false $false) $false
    Check 'miniaturas da visão: sem ajuste lido, vale o padrão (ligado)' (Test-WindowThumbsAllowed $null $true $false $false) $true
    Check 'miniaturas do dock não mudaram: sem o dock observando, não' (Test-DockThumbsAllowed $on $false $false $false) $false

    $region = @(, @(0, 0, 2000, 1000))
    $dockIds = @{ '101' = $true; '102' = $true }; $viewIds = @{ '201' = $true }
    $box = { param($id) @{ id = $id; x = 10; y = 10; w = 100; h = 60 } }
    Check 'fonte do dock: id da visão não vale' (@(ConvertTo-DockThumbRects @(& $box '201') $dockIds 1.5 1 $region 6).Count) 0
    Check 'fonte da visão: id do dock não vale' (@(ConvertTo-DockThumbRects @(& $box '101') $viewIds 1.5 1 $region 8).Count) 0
    Check 'fonte da visão: id da visão vale' (@(ConvertTo-DockThumbRects @(& $box '201') $viewIds 1.5 1 $region 8).Count) 1
    $eight = 1..12 | ForEach-Object { @{ id = "$_"; x = $_ * 10; y = 10; w = 8; h = 8 } }
    $ids12 = @{}; 1..12 | ForEach-Object { $ids12["$_"] = $true }
    Check 'fonte da visão: no máximo 8 miniaturas' (@(ConvertTo-DockThumbRects $eight $ids12 1.5 1 $region 8).Count) 8
    Check 'miniatura fora da área clicável é descartada' (@(ConvertTo-DockThumbRects @(@{ id = '201'; x = 5000; y = 10; w = 10; h = 10 }) $viewIds 1.5 1 $region 8).Count) 0

    # ---------- 5. Arquivos ----------
    foreach ($f in 'windows-view.ps1', 'dock-thumbs.ps1', 'winkey.ps1') {
        $bytes = [IO.File]::ReadAllBytes((Join-Path $HOST_DIR $f))
        Check "$f tem BOM UTF-8 (tem acento)" ($bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) $true
        $errors = $null
        [void][Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR $f), [ref]$null, [ref]$errors)
        Check "$f sem erro de sintaxe" @($errors).Count 0
    }
} finally {
    Remove-Item -Recurse -Force $TMP -ErrorAction SilentlyContinue
}

if ($script:failures -gt 0) { Write-Host "`n$script:failures falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`ntudo certo" -ForegroundColor Green
