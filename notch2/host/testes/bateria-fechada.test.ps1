# Teste da bateria do notch fechado (host): contrato miniPower (só com bateria, pct <= 100), timer de 30 s ligado e desligado pelo ajuste
# fechado.bateria (padrão ligado), ida e volta pt <-> interface e o aviso no ready e ao fechar. Leitor de bateria falso: nada de Win32 de verdade.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\bateria-fechada.test.ps1   (Windows PowerShell 5.1)
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-bateria-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $TMP
$script:failures = 0
$script:calls = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Get-HostFunctionText([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text }
}
function Import-HostFunctions([string]$file, [string[]]$names) {
    $texts = @(Get-HostFunctionText $file $names)
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}
function New-FakeTimer([string]$name) {
    $t = New-Object psobject -Property @{ Name = $name }
    $t | Add-Member -MemberType ScriptMethod -Name Start -Value { $script:calls.Add("$($this.Name).Start") }
    $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $script:calls.Add("$($this.Name).Stop") }
    $t
}
function From-Json([string]$json) { if ($json) { $json | ConvertFrom-Json } else { $null } }

# ----- o host, com o Windows falso -----
Add-Type -AssemblyName WindowsBase   # DispatcherTimer do placement.ps1 e do phone.ps1 (só é criado, nunca roda)
$DATA = $TMP
$ROOT = Split-Path $HOST_DIR -Parent   # notch2 (o phone.ps1 acha a ponte por aqui)
$WINDOW_W = 900; $WINDOW_H = 420
function Write-NotchLog($msg) { $script:calls.Add("log:$msg") }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function Test-Capability([string]$name) { $true }
. (Join-Path $HOST_DIR 'settings-extra.ps1')
. (Join-Path $HOST_DIR 'shortcuts.ps1'); . (Join-Path $HOST_DIR 'settings.ps1')
. (Join-Path $HOST_DIR 'placement.ps1')
. (Join-Path $HOST_DIR 'phone.ps1')
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'monitors.ps1') @('ConvertTo-ScreenPlace', 'Add-NotchScreens'))) { . $fnBlock }
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'dock.ps1') @('Get-DockReservePx', 'Get-DockReserveEdge'))) { . $fnBlock }
$DOCK_RESERVE_EXTRA = 4

$SCREEN = @{ key = 'TELA1'; primary = $true; left = 0; top = 0; width = 1600; bottom = 1000; scale = 1.5; handle = 1; name = 'Tela 1' }
function Get-NotchMonitors { @($SCREEN) }
function Update-NotchMonitors { $script:monitor = $SCREEN }
function Get-ActiveMonitor { $SCREEN }
function Save-NotchSection([switch]$Here) { $script:savedSection = ConvertFrom-Json (ConvertTo-Json $script:notchSettings -Depth 8) }
$miniSystemTimer = New-FakeTimer 'miniSystemTimer'
$miniPowerTimer = New-FakeTimer 'miniPowerTimer'
foreach ($fn in 'Set-NotchZoom', 'Update-FpsNeed', 'Sync-TaskbarHidden', 'Sync-DockReserve', 'Sync-DockWindow', 'Sync-WinKey', 'Sync-KeyOsd', 'Sync-Watchdog', 'Sync-NotchModules', 'Update-QueueDispatch', 'Update-NotificationBadges', 'Sync-TraySpy') {
    Set-Item -Path "function:script:$fn" -Value ([scriptblock]::Create("`$script:calls.Add('$fn')"))
}
$script:uiReady = $true
$script:apiProblem = $null
function Test-ApiFolders($paths) { $script:apiProblem }

function Read-Case([string]$sectionJson) {
    $script:cfgNow = $(if ($sectionJson) { From-Json ('{"notch":' + $sectionJson + '}') } else { $null })
    Get-NotchSettings
}
function Read-NoteConfig { $script:cfgNow }

function Send-AndSave($s, $edit) {
    $script:notchSettings = $s
    $script:sent.Clear()
    Send-NotchSettings
    $ui = ConvertFrom-Json (ConvertTo-Json $script:sent[0] -Depth 8)   # como a interface recebe e devolve
    $ui.type = 'notchConfigSave'
    if ($edit) { & $edit $ui }
    Save-NotchSettings $ui
    $ui
}

# ----- device.ps1: só o trecho da bateria (carregar o arquivo inteiro abriria áudio e timers de verdade) -----
$devPath = Join-Path $HOST_DIR 'device.ps1'
$ast = [Management.Automation.Language.Parser]::ParseFile($devPath, [ref]$null, [ref]$null)
$wanted = $ast.FindAll({ param($n)
    ($n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Send-MiniPower') -or
    ($n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -match '^\$(script:)?(MINI_POWER_EVERY_S|MINI_POWER_READER)$')
}, $true)
Check 'trecho da bateria achado em device.ps1 (função e 2 variáveis)' @($wanted).Count 3
foreach ($n in $wanted) { . ([scriptblock]::Create($n.Extent.Text)) }
$devText = [IO.File]::ReadAllText($devPath)
Check 'timer de 30 s' $MINI_POWER_EVERY_S 30
Check 'o timer usa a constante e dispara o Send-MiniPower' @($devText.Contains('$miniPowerTimer.Interval = [TimeSpan]::FromSeconds($MINI_POWER_EVERY_S)'), $devText.Contains('$miniPowerTimer.Add_Tick({ Send-MiniPower })')) @($true, $true)
function Write-NotchLog($msg) { $script:calls.Add("log:$msg") }

function Send-WithReader($reader) {
    $script:sent.Clear(); $script:calls.Clear()
    $script:MINI_POWER_READER = $reader
    Send-MiniPower
    ,$script:sent.ToArray()
}

# ---------- 1. Contrato miniPower ----------
$m = Send-WithReader { @{ pct = 62; plugged = $false; charging = $false } }
Check 'fora da tomada: uma mensagem miniPower { pct, plugged, charging }' @($m.Count, $m[0].type, $m[0].pct, $m[0].plugged, $m[0].charging) @(1, 'miniPower', 62, $false, $false)
Check 'campos com os tipos certos (número e booleanos)' @(($m[0].pct -is [int]), ($m[0].plugged -is [bool]), ($m[0].charging -is [bool])) @($true, $true, $true)
Check 'só 4 campos (type, pct, plugged, charging)' (@($m[0].Keys) | Sort-Object) @('charging', 'pct', 'plugged', 'type')
$m = Send-WithReader { @{ pct = 80; plugged = $true; charging = $true } }
Check 'na tomada carregando: manda assim mesmo (a interface é quem esconde)' @($m[0].pct, $m[0].plugged, $m[0].charging) @(80, $true, $true)
$m = Send-WithReader { @{ pct = 100; plugged = $true; charging = $false } }
Check '100% entra (limite do contrato)' @($m.Count, $m[0].pct) @(1, 100)
$m = Send-WithReader { @{ pct = 0; plugged = $false; charging = $false } }
Check '0% entra' @($m.Count, $m[0].pct) @(1, 0)
$m = Send-WithReader { @{ pct = 255; plugged = $true; charging = $false } }
Check 'sem bateria (255): não manda nada' $m.Count 0
$m = Send-WithReader { @{ pct = 101; plugged = $false; charging = $false } }
Check 'pct acima de 100: não manda nada' $m.Count 0
$m = Send-WithReader { $null }
Check 'leitor sem resposta: não manda nada e não quebra' @($m.Count, $script:calls.Count) @(0, 0)
$m = Send-WithReader { throw 'sem energia' }
Check 'leitor que falha: não manda, registra no log e não derruba o timer' @($m.Count, ($script:calls -join '|').StartsWith('log:Mini bateria: ')) @(0, $true)

# ---------- 2. Ajuste fechado.bateria (padrão ligado) ----------
Check 'config sem a chave: ligada' @((Read-Case '{}').fechado.bateria, (Read-Case '').fechado.bateria, (Read-Case '{"fechado":{"sistema":true}}').fechado.bateria) @($true, $true, $true)
Check 'config com bateria false: desligada' (Read-Case '{"fechado":{"bateria":false}}').fechado.bateria $false
Check 'o padrão do CPU/RAM não mudou (desligado)' (Read-Case '{}').fechado.sistema $false
Check 'tabela dos itens: bateria <-> battery' @(($CLOSED_ITEMS -contains 'bateria'), $CLOSED_UI['bateria']) @($true, 'battery')

$ui = Send-AndSave (Read-Case '{}')
Check 'interface recebe closed.battery ligado por padrão' $ui.closed.battery $true
Check 'gravação: fechado.bateria ligado volta como está' $script:savedSection.fechado.bateria $true
$ui = Send-AndSave (Read-Case '{}') { param($mm) $mm.closed.battery = $false }
Check 'interface desliga: gravado e em memória desligados' @($script:savedSection.fechado.bateria, $script:notchSettings.fechado.bateria) @($false, $false)
$again = Read-Case (ConvertTo-Json $script:savedSection -Depth 8)
Check 'releitura do gravado: desligada' $again.fechado.bateria $false
$ui = Send-AndSave (Read-Case '{"fechado":{"bateria":false}}') { param($mm) $mm.closed.battery = $true }
Check 'interface liga de novo: gravado ligado' $script:savedSection.fechado.bateria $true

# ---------- 3. Use-NotchSettings liga e desliga o timer e manda a leitura ----------
$script:MINI_POWER_READER = { @{ pct = 40; plugged = $false; charging = $false } }
function Send-MiniPower { $script:calls.Add('Send-MiniPower') }   # a partir daqui o Use-NotchSettings só registra o pedido
$script:notchSettings = Read-Case '{}'
$script:uiReady = $true; $script:calls.Clear()
Use-NotchSettings
Check 'ligada com a interface pronta: timer liga e manda a leitura na hora' @($script:calls | Where-Object { $_ -like 'miniPowerTimer.*' -or $_ -eq 'Send-MiniPower' }) @('miniPowerTimer.Start', 'Send-MiniPower')
$script:uiReady = $false; $script:calls.Clear()
Use-NotchSettings
Check 'ligada antes do ready: só o timer (o ready manda a primeira leitura)' @($script:calls | Where-Object { $_ -like 'miniPowerTimer.*' -or $_ -eq 'Send-MiniPower' }) @('miniPowerTimer.Start')
$script:notchSettings = Read-Case '{"fechado":{"bateria":false,"segundos":true}}'
$script:uiReady = $true; $script:calls.Clear()
Use-NotchSettings
Check 'bateria desligada e segundos ligados: o timer liga (os segundos somem fora da tomada)' @($script:calls | Where-Object { $_ -like 'miniPowerTimer.*' -or $_ -eq 'Send-MiniPower' }) @('miniPowerTimer.Start', 'Send-MiniPower')
$script:notchSettings = Read-Case '{"fechado":{"bateria":false,"segundos":true,"hora":false}}'
Check 'segundos sem a hora à mostra: não precisa' (Test-MiniPowerNeeded) $false
$script:notchSettings = Read-Case '{"fechado":{"bateria":false,"segundos":false}}'
$script:uiReady = $true; $script:calls.Clear()
Use-NotchSettings
Check 'bateria e segundos desligados: timer para e não manda nada' @($script:calls | Where-Object { $_ -like 'miniPowerTimer.*' -or $_ -eq 'Send-MiniPower' }) @('miniPowerTimer.Stop')
Check 'o CPU/RAM continua independente (desligado: miniSystemTimer.Stop)' ($script:calls -contains 'miniSystemTimer.Stop') $true

# ---------- 4. notch2.ps1: ready manda a primeira leitura e fechar a janela para o timer ----------
$mainText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1'))
Check 'ready: manda a bateria se alguém usa' ($mainText.Contains('if (Test-MiniPowerNeeded) { Send-MiniPower }')) $true
Check 'janela fechando: para o miniPowerTimer' ($mainText.Contains('$miniPowerTimer.Stop();')) $true

Remove-Item $TMP -Recurse -Force -ErrorAction SilentlyContinue
Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) FALHA(S)" -ForegroundColor Red; exit 1 }
Write-Host 'Tudo certo' -ForegroundColor Green
exit 0
