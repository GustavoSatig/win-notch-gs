# Teste da T6 (Win+1…9 abrem o app N do dock): o Decider real (só no Modo Dock, só com a opção ligada, só com a vaga à vista; Shift, Ctrl, Alt
# e o teclado numérico não mapeiam) e as funções reais do winkey.ps1 (Sync-WinKey, Get-WinKeyWant, Receive-WinKey) com um gancho falso:
# jogo, tela cheia e anti-cheat soltam o gancho (nada é mapeado). Nenhuma tecla é injetada de verdade, nenhum gancho real, nenhum config.json.
# O marcador tecla-win-teste.ativo vive numa pasta temporária (apagada no fim).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\tecla-win-numeros.test.ps1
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

Add-Type -AssemblyName WindowsBase
Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'winkey.cs')))

$TMP = Join-Path ([IO.Path]::GetTempPath()) ("teste-win-numeros-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $TMP | Out-Null
$WINKEY_TEST_FLAG = Join-Path $TMP 'tecla-win-teste.ativo'
Set-Content -Path $WINKEY_TEST_FLAG -Value '' -Encoding ASCII

try {
    # ---------- 1. Decider real ----------
    $T = [Notch2.WinKey.Decider]::TEST_MAGIC
    $VK_WIN = 0x5B
    $script:clock = [uint32]1000
    # Evento "físico" do teste (injetado com a marca de teste, aceita porque o marcador existe)
    function Ev($d, [int]$vk, [bool]$up, [bool]$shift = $false, [bool]$ctrl = $false, [bool]$alt = $false) {
        $script:clock += 10
        $d.OnKey($vk, $up, $true, $T, $script:clock, $shift, $ctrl, $alt, $false)
    }
    function New-TestDecider([bool]$digits, [int]$slots) {
        $d = New-Object Notch2.WinKey.Decider
        $d.AcceptTestInjected = [bool](Test-Path $WINKEY_TEST_FLAG)
        $d.MapWin = $true; $d.MapS = $true; $d.MapN = $true; $d.MapA = $true; $d.MapB = $true
        $d.MapDigits = $digits; $d.DigitSlots = $slots
        $d
    }
    function Sig($r) { "$($r.Swallow)/$($r.Action)/$(if ($null -ne $r.Inject) { 'inj' } else { '-' })" }

    Check 'marcador de teste: o gancho aceita a tecla de teste' (New-TestDecider $true 5).AcceptTestInjected $true

    # Win+2 com 5 vagas: abre a vaga 2 na hora, engole o dígito e a repetição; soltar a Win só cancela o Iniciar
    $d = New-TestDecider $true 5
    [void](Ev $d $VK_WIN $false)
    Check 'Win+2: o dígito é engolido e vira a ação 12' (Sig (Ev $d 0x32 $false)) 'True/12/-'
    Check 'Win+2 segurado: a repetição é engolida sem nova ação' (Sig (Ev $d 0x32 $false)) 'True/0/-'
    Check 'Win+2: soltar o dígito é engolido' (Sig (Ev $d 0x32 $true)) 'True/0/-'
    Check 'Win+2 e depois Win+3 com a Win apertada: vira a ação 13' (Sig (Ev $d 0x33 $false)) 'True/13/-'
    [void](Ev $d 0x33 $true)
    Check 'soltar a Win depois do dígito: engole e injeta só a máscara (não abre o Iniciar nem Apps)' (Sig (Ev $d $VK_WIN $true)) 'True/0/inj'
    Check 'depois disso a Win sozinha volta a abrir Apps' ((Ev $d $VK_WIN $false).Action, (Ev $d $VK_WIN $true).Action) @(0, 1)

    # Todos os dígitos 1..9 com 9 vagas
    $d = New-TestDecider $true 9
    $acts = @()
    foreach ($n in 1..9) { [void](Ev $d $VK_WIN $false); $acts += (Ev $d (0x30 + $n) $false).Action; [void](Ev $d (0x30 + $n) $true); [void](Ev $d $VK_WIN $true) }
    Check 'Win+1…9 viram as ações 11…19' $acts (11..19)

    # Sem a vaga N à vista o dígito passa para o Windows
    $d = New-TestDecider $true 5
    [void](Ev $d $VK_WIN $false)
    Check 'Win+6 com 5 vagas: o dígito passa para o Windows' (Sig (Ev $d 0x36 $false)) 'False/0/-'
    [void](Ev $d 0x36 $true)
    Check 'Win+6 com 5 vagas: a Win ao soltar também passa (combinação do Windows)' (Sig (Ev $d $VK_WIN $true)) 'False/0/-'
    $d = New-TestDecider $true 0
    [void](Ev $d $VK_WIN $false)
    Check 'sem nenhuma vaga à vista (dock fora da tela): Win+1 passa' (Sig (Ev $d 0x31 $false)) 'False/0/-'

    # Opção desligada ou Modo Notch (o host só liga MapDigits no Modo Dock)
    $d = New-TestDecider $false 9
    [void](Ev $d $VK_WIN $false)
    Check 'sem MapDigits (opção desligada ou Modo Notch): Win+1 passa' (Sig (Ev $d 0x31 $false)) 'False/0/-'

    # Teclado numérico e modificadores
    $d = New-TestDecider $true 9
    [void](Ev $d $VK_WIN $false)
    Check 'teclado numérico (VK 0x61) não mapeia' (Sig (Ev $d 0x61 $false)) 'False/0/-'
    foreach ($mod in 'shift', 'ctrl', 'alt') {
        $d = New-TestDecider $true 9
        [void](Ev $d $VK_WIN $false)
        $r = Ev $d 0x31 $false ($mod -eq 'shift') ($mod -eq 'ctrl') ($mod -eq 'alt')
        Check "Win+$mod+1 passa para o Windows" (Sig $r) 'False/0/-'
    }
    # Modificador já apertado quando a Win desceu: a Win inteira é do Windows (bypass), o dígito passa
    $d = New-TestDecider $true 9
    [void]$d.OnKey($VK_WIN, $false, $true, $T, ($script:clock += 10), $true, $false, $false, $false)
    Check 'Shift apertado antes da Win: Win+1 passa' (Sig (Ev $d 0x31 $false $true)) 'False/0/-'
    # Janela da frente elevada ou da lista de bypass (bypassFg): tudo passa
    $d = New-TestDecider $true 9
    [void]$d.OnKey($VK_WIN, $false, $true, $T, ($script:clock += 10), $false, $false, $false, $true)
    Check 'janela da frente em bypass (elevada, desktop remoto): Win+1 passa' (Sig (Ev $d 0x31 $false)) 'False/0/-'
    # Passthrough (interface sem resposta): tudo passa
    $d = New-TestDecider $true 9
    $d.Passthrough = $true
    [void](Ev $d $VK_WIN $false)
    Check 'Passthrough (interface sem resposta): Win+1 passa' (Sig (Ev $d 0x31 $false)) 'False/0/-'
    # Tecla injetada de verdade (sem a marca de teste) nunca vale
    $d = New-TestDecider $true 9
    [void](Ev $d $VK_WIN $false)
    $r = $d.OnKey(0x31, $false, $true, 0, ($script:clock += 10), $false, $false, $false, $false)
    Check 'dígito injetado por outro programa passa' (Sig $r) 'False/0/-'
    # Sem a Win apertada o dígito é do teclado
    $d = New-TestDecider $true 9
    Check 'dígito sozinho (sem Win) passa' (Sig (Ev $d 0x31 $false)) 'False/0/-'
    # Win+S continua funcionando na mesma toada; Win+S depois de um dígito vale
    $d = New-TestDecider $true 9
    [void](Ev $d $VK_WIN $false)
    [void](Ev $d 0x53 $false)
    Check 'Win+S continua abrindo Apps ao soltar a Win' (Sig (Ev $d $VK_WIN $true)) 'True/1/inj'
    # Win+outra tecla do Windows (E) continua do Windows com os dígitos ligados
    $d = New-TestDecider $true 9
    [void](Ev $d $VK_WIN $false)
    Check 'Win+E passa' (Sig (Ev $d 0x45 $false)) 'False/0/-'
    Check 'Win+E: a Win ao soltar passa' (Sig (Ev $d $VK_WIN $true)) 'False/0/-'

    # ---------- 2. winkey.ps1 com gancho falso: modo, opção, jogo, tela cheia e anti-cheat ----------
    foreach ($fn in (Import-HostFunctions (Join-Path $HOST_DIR 'winkey.ps1') @('Get-WinKeyWant', 'Sync-WinKey', 'Stop-WinKeyHook', 'Stop-WinKey', 'Set-WinKeyDigitSlots', 'Receive-WinKey', 'Send-WinKeyState', 'Set-WinKeyNoAck', 'Test-AltTabWanted', 'Set-AltTabCaptureLog'))) { . $fn }
    function Write-NotchLog($msg) { $script:logs.Add([string]$msg) }
    function Send-ToUi($obj) { $script:sent.Add($obj) }
    function New-FakeTimer {
        $t = New-Object psobject -Property @{ IsEnabled = $false }
        $t | Add-Member -MemberType ScriptMethod -Name Start -Value { $this.IsEnabled = $true }
        $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $this.IsEnabled = $false }
        $t
    }
    $script:dockMode = $true
    $script:anticheat = $false
    function Test-DockMode { $script:dockMode }
    function Test-ModuleOn([string]$key) { $true }
    function Test-WinKeyAnticheat { $script:anticheat }
    function New-WinKeyHook {
        $h = New-Object psobject -Property @{ Decider = (New-Object Notch2.WinKey.Decider); Installed = $true; BypassExes = @(); Disposed = $false }
        $h | Add-Member -MemberType ScriptMethod -Name Dispose -Value { $this.Disposed = $true }
        $h
    }
    $WINKEY_BYPASS = 'mstsc'
    $WINKEY_PARTS = @{ 1 = 'apps'; 2 = 'notices'; 3 = 'device'; 4 = 'tray' }
    $WINKEY_SLOT_BASE = 10
    $WINKEY_ALT_FIRST = 21; $WINKEY_ALT_LAST = 26
    $script:winKeyAckTimer = New-FakeTimer
    $script:winKeyHook = $null; $script:winKeyNoAck = $false; $script:winKeyWaiting = $false
    $script:winKeyCur = @{ state = 'off'; reason = $null }; $script:winKeySent = $null; $script:winKeySlots = 0
    $script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false

    function New-Cfg([bool]$digits = $true, [bool]$anticheatPause = $true) {
        @{ ligado = $true; pesquisar = $true; avisos = $true; controles = $true; bandeja = $true; numeros = $digits; pausarAnticheat = $anticheatPause }
    }
    $script:notchSettings = [pscustomobject]@{ teclaWin = (New-Cfg) }

    Set-WinKeyDigitSlots 4
    Check 'vagas contadas antes do gancho existir ficam guardadas' $script:winKeySlots 4
    Sync-WinKey
    Check 'Modo Dock + opção ligada: o gancho liga' @($script:winKeyCur.state, ($null -ne $script:winKeyHook)) @('on', $true)
    $d = $script:winKeyHook.Decider
    Check 'Sync: MapDigits ligado e as vagas guardadas vão para o gancho' @($d.MapDigits, $d.DigitSlots) @($true, 4)
    Check 'Sync: o gancho aceita teclas de teste com o marcador' $d.AcceptTestInjected $true
    Set-WinKeyDigitSlots 7
    Check 'a interface conta mais vagas: o gancho acompanha na hora' $d.DigitSlots 7
    Set-WinKeyDigitSlots 12
    Check 'a conta passa de 9: vale 9' $d.DigitSlots 9
    Set-WinKeyDigitSlots -3
    Check 'conta negativa vale 0' $d.DigitSlots 0
    Set-WinKeyDigitSlots 5

    $script:dockMode = $false
    Sync-WinKey
    Check 'Modo Notch: os dígitos não mapeiam (gancho segue ligado para o resto)' @($script:winKeyHook.Decider.MapDigits, $script:winKeyCur.state) @($false, 'on')
    $script:dockMode = $true
    $script:notchSettings.teclaWin = New-Cfg $false
    Sync-WinKey
    Check 'opção "numeros" desligada: os dígitos não mapeiam' $script:winKeyHook.Decider.MapDigits $false
    $script:notchSettings.teclaWin = New-Cfg $true
    Sync-WinKey
    Check 'opção ligada de novo: mapeia' $script:winKeyHook.Decider.MapDigits $true

    # Pausas: o gancho inteiro é solto, então nenhum dígito (nem a Win) é capturado
    $hookBefore = $script:winKeyHook
    $script:gameOn = $true; Sync-WinKey
    Check 'Modo Jogo: gancho solto e estado pausado (game)' @(($null -eq $script:winKeyHook), $hookBefore.Disposed, $script:winKeyCur.state, $script:winKeyCur.reason) @($true, $true, 'paused', 'game')
    $script:gameOn = $false; Sync-WinKey
    Check 'saiu do Modo Jogo: gancho de novo, com as vagas e os dígitos' @($script:winKeyCur.state, $script:winKeyHook.Decider.MapDigits, $script:winKeyHook.Decider.DigitSlots) @('on', $true, 5)
    $script:fullscreen = $true; Sync-WinKey
    Check 'tela cheia: gancho solto e estado pausado (fullscreen)' @(($null -eq $script:winKeyHook), $script:winKeyCur.state, $script:winKeyCur.reason) @($true, 'paused', 'fullscreen')
    $script:fullscreen = $false; Sync-WinKey
    $script:anticheat = $true; Sync-WinKey
    Check 'anti-cheat aberto (FACEIT, Gamers Club): gancho solto e estado pausado (anticheat)' @(($null -eq $script:winKeyHook), $script:winKeyCur.state, $script:winKeyCur.reason) @($true, 'paused', 'anticheat')
    $script:notchSettings.teclaWin = New-Cfg $true $false
    Sync-WinKey
    Check 'anti-cheat aberto mas com "pausar" desligado pelo usuário: liga (escolha dele)' @($script:winKeyCur.state, ($null -ne $script:winKeyHook)) @('on', $true)
    $script:notchSettings.teclaWin = New-Cfg $true $true
    Sync-WinKey
    Check 'pausar com anti-cheat religado: solta de novo' @(($null -eq $script:winKeyHook), $script:winKeyCur.reason) @($true, 'anticheat')
    $script:anticheat = $false; Sync-WinKey
    Check 'anti-cheat fechou: volta, sem perder as vagas contadas' @($script:winKeyCur.state, $script:winKeyHook.Decider.DigitSlots) @('on', 5)

    # Interface recarregando: o gancho some e a conta zera
    Stop-WinKey
    Check 'Stop-WinKey solta o gancho e zera as vagas' @(($null -eq $script:winKeyHook), $script:winKeySlots) @($true, 0)
    $script:uiReady = $false; Sync-WinKey
    Check 'interface não pronta: pausado (noUi), sem gancho' @($script:winKeyCur.reason, ($null -eq $script:winKeyHook)) @('noUi', $true)
    $script:uiReady = $true

    # Tecla desligada nos Ajustes: nada
    $script:notchSettings.teclaWin = @{ ligado = $false; numeros = $true }
    Sync-WinKey
    Check 'tecla Win desligada: nenhum gancho, mesmo com "numeros" ligado' @($script:winKeyCur.state, ($null -eq $script:winKeyHook)) @('off', $true)
    $script:notchSettings.teclaWin = New-Cfg

    # Módulo Apps desligado, sem Win+N nem Win+A: só os dígitos mantêm a captura no Modo Dock
    function Test-ModuleOn([string]$key) { $key -ne 'apps' }
    $script:notchSettings.teclaWin = @{ ligado = $true; pesquisar = $true; avisos = $false; controles = $false; bandeja = $true; numeros = $true; pausarAnticheat = $false }
    Check 'sem Apps, só com os dígitos no Modo Dock: a captura segue ligada' (Get-WinKeyWant).state 'on'
    $script:dockMode = $false
    Check 'sem Apps, só com os dígitos mas no Modo Notch: captura desligada' (Get-WinKeyWant).state 'off'
    $script:dockMode = $true
    function Test-ModuleOn([string]$key) { $true }

    # ---------- 2b. Config: teclaWin.numeros <-> winKey.digits ----------
    $extra = Join-Path $HOST_DIR 'settings-extra.ps1'
    foreach ($line in ([IO.File]::ReadAllLines($extra) | Where-Object { $_ -match '^\$WINKEY_(FLAGS|DEFAULTS|UI)\s*=' })) { Invoke-Expression $line }
    foreach ($fn in (Import-HostFunctions $extra @('ConvertTo-WinKeySettings', 'ConvertFrom-UiWinKey', 'ConvertTo-UiWinKey', 'ConvertTo-ExtraBool', 'Get-ExtraProp'))) { . $fn }
    Check 'config sem "numeros": padrão ligado' (ConvertTo-WinKeySettings @{ ligado = $true }).numeros $true
    Check 'config com "numeros": false: desligado' (ConvertTo-WinKeySettings @{ numeros = $false }).numeros $false
    Check 'config com "numeros" que não é booleano: padrão (ligado)' (ConvertTo-WinKeySettings @{ numeros = 'sim' }).numeros $true
    Check 'interface -> config: digits false vira numeros false' (ConvertFrom-UiWinKey ([pscustomobject]@{ winKey = [pscustomobject]@{ enabled = $true; digits = $false } })).numeros $false
    Check 'interface -> config: sem digits = padrão (ligado)' (ConvertFrom-UiWinKey ([pscustomobject]@{ winKey = [pscustomobject]@{ enabled = $true } })).numeros $true
    Check 'config -> interface: numeros false vira digits false' (ConvertTo-UiWinKey @{ numeros = $false }).digits $false
    Check 'config limpa tem as 9 chaves' (@((ConvertTo-WinKeySettings @{}).Keys) -join ' ') 'ligado pesquisar avisos controles bandeja numeros tarefas altTab pausarAnticheat'
    Check 'config sem "altTab": padrão desligado (o Alt+Tab do notch troca um hábito)' (ConvertTo-WinKeySettings @{ ligado = $true }).altTab $false

    # ---------- 3. Pedido ao host: shellOpen slot ----------
    $script:sent.Clear()
    Receive-WinKey 12
    Check 'ação 12 manda shellOpen slot 2' @($script:sent[0].type, $script:sent[0].part, $script:sent[0].index) @('shellOpen', 'slot', 2)
    $script:sent.Clear(); Receive-WinKey 19
    Check 'ação 19 manda shellOpen slot 9' @($script:sent[0].part, $script:sent[0].index) @('slot', 9)
    $script:sent.Clear(); Receive-WinKey 1
    Check 'ação 1 continua shellOpen apps' @($script:sent[0].part, $script:sent[0].ContainsKey('index')) @('apps', $false)
    $script:sent.Clear(); Receive-WinKey 4
    Check 'ação 4 continua shellOpen tray' $script:sent[0].part 'tray'
    $script:sent.Clear(); Receive-WinKey 10; Receive-WinKey 20; Receive-WinKey 0
    Check 'ações fora da lista (0, 10, 20) não mandam nada' $script:sent.Count 0
    Check 'o pedido de slot fica esperando o shellAck (sem ele vale o Passthrough de sempre)' $script:winKeyWaiting $true
} finally {
    Remove-Item -Recurse -Force $TMP -ErrorAction SilentlyContinue
}

Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) FALHA(S)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
