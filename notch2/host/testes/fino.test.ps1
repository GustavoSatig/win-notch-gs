# Teste do Modo fino (host): ida e volta fino <-> thin, padrão desligado, reserva do dock com o Neko sentado e o marcador celular\fino.ativo
# que avisa a ponte. Funções reais do host com o Windows simulado: nada de janela, timer, ponte ou config.json de verdade (tudo numa pasta temporária).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\fino.test.ps1   (Windows PowerShell 5.1)
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-fino-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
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
function Send-MiniPower { $script:calls.Add('Send-MiniPower') }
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

# ---------- 1. Conversões (settings-extra.ps1) ----------
Check 'ConvertTo-ThinSetting: só booleano verdadeiro liga' @((ConvertTo-ThinSetting $true), (ConvertTo-ThinSetting $false), (ConvertTo-ThinSetting $null)) @($true, $false, $false)
Check 'ConvertTo-ThinSetting: lixo vira desligado ("sim", 1, "true", objeto)' @((ConvertTo-ThinSetting 'sim'), (ConvertTo-ThinSetting 1), (ConvertTo-ThinSetting 'true'), (ConvertTo-ThinSetting @{ a = 1 })) @($false, $false, $false, $false)
Check 'ConvertFrom-UiThin: lê o campo thin da mensagem' @((ConvertFrom-UiThin (From-Json '{"thin":true}')), (ConvertFrom-UiThin (From-Json '{"thin":false}')), (ConvertFrom-UiThin (From-Json '{}')), (ConvertFrom-UiThin (From-Json '{"thin":"sim"}'))) @($true, $false, $false, $false)
Check 'ConvertTo-UiThin: devolve booleano' @((ConvertTo-UiThin $true), (ConvertTo-UiThin $null)) @($true, $false)

# ---------- 2. Config: padrão desligado, só o booleano liga, ida e volta ----------
Check 'config sem fino: desligado' @((Read-Case '{}').fino, (Read-Case '').fino) @($false, $false)
Check 'config com fino true: ligado' (Read-Case '{"fino":true}').fino $true
Check 'config com fino lixo: desligado' @((Read-Case '{"fino":"sim"}').fino, (Read-Case '{"fino":1}').fino, (Read-Case '{"fino":[true]}').fino) @($false, $false, $false)
$s = Read-Case '{"fino":true}'
$ui = Send-AndSave $s
Check 'interface recebe thin ligado' $ui.thin $true
Check 'gravação: fino ligado volta como está' $script:savedSection.fino $true
$again = Read-Case (ConvertTo-Json $script:savedSection -Depth 8)
Check 'releitura do gravado: fino ligado' $again.fino $true
$ui = Send-AndSave (Read-Case '{"fino":true}') { param($m) $m.thin = $false }
Check 'interface desliga o fino: gravado desligado' @($script:savedSection.fino, $script:notchSettings.fino) @($false, $false)
$ui = Send-AndSave (Read-Case '{}') { param($m) $m.thin = $true }
Check 'interface liga o fino: gravado ligado e devolvido à interface' @($script:savedSection.fino, $script:notchSettings.fino, $script:sent[$script:sent.Count - 1].thin) @($true, $true, $true)
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"notch","thin":"sim"}')
Check 'interface com lixo em thin: desligado' @($script:notchSettings.fino, $script:savedSection.fino) @($false, $false)
# o fino vale para os dois modos e as duas variantes: não mexe no resto
$s = Read-Case '{"modo":"dock","variante":{"notch":"neko","dock":"neko"},"fino":true}'
Check 'fino convive com modo e variante (nada trocado)' @($s.modo, $s.variante.notch, $s.variante.dock, $s.fino) @('dock', 'neko', 'neko', $true)

# ---------- 3. Reserva do dock com o fino ----------
$BASE = '"modo":"dock","dock":{"esconderBarra":true,"reservar":true,"reservarNeko":false}'
Check 'reserva: Dock · Completo sem fino reserva' (Get-DockReservePx (Read-Case ('{' + $BASE + ',"variante":{"dock":"completo"}}')) $true 1.0 1.5) 75
Check 'reserva: Dock · Completo com fino segue o Neko (reservarNeko desligado: não reserva)' (Get-DockReservePx (Read-Case ('{' + $BASE + ',"variante":{"dock":"completo"},"fino":true}')) $true 1.0 1.5) 0
Check 'reserva: Dock · Completo com fino e reservarNeko ligado reserva' (Get-DockReservePx (Read-Case '{"modo":"dock","variante":{"dock":"completo"},"fino":true,"dock":{"esconderBarra":true,"reservar":false,"reservarNeko":true}}') $true 1.0 1.5) 75
Check 'reserva: Dock · Neko continua como era (com e sem fino)' @((Get-DockReservePx (Read-Case '{"modo":"dock","variante":{"dock":"neko"},"dock":{"reservarNeko":true}}') $true 1.0 1.5), (Get-DockReservePx (Read-Case '{"modo":"dock","variante":{"dock":"neko"},"fino":true,"dock":{"reservarNeko":true}}') $true 1.0 1.5)) @(75, 75)
Check 'reserva: Modo Notch nunca reserva, nem com o fino' (Get-DockReservePx (Read-Case '{"modo":"notch","fino":true,"dock":{"reservar":true,"reservarNeko":true}}') $false 1.0 1.5) 0

# ---------- 4. Marcador celular\fino.ativo (phone.ps1) ----------
$null = New-Item -ItemType Directory -Force -Path $PHONE_DIR
$script:calls.Clear()
function Phone([bool]$phone, $thin) { $script:notchSettings = @{ celular = @{ ligado = $phone }; fino = $thin } }
Phone $true $true
Check 'Test-PhoneThinEnabled: fino e celular ligados' (Test-PhoneThinEnabled) $true
Phone $true $false
Check 'Test-PhoneThinEnabled: fino desligado' (Test-PhoneThinEnabled) $false
Phone $false $true
Check 'Test-PhoneThinEnabled: sem a ponte do celular não liga' (Test-PhoneThinEnabled) $false
Phone $true 'sim'
Check 'Test-PhoneThinEnabled: fino com lixo não liga' (Test-PhoneThinEnabled) $false
$script:notchSettings = $null
Check 'Test-PhoneThinEnabled: sem config não liga' (Test-PhoneThinEnabled) $false

Check 'marcador: começa sem' ([IO.File]::Exists($PHONE_THIN_ON)) $false
Check 'marcador: fica na pasta do celular com o nome certo' @(((Split-Path $PHONE_THIN_ON -Parent) -ceq $PHONE_DIR), (Split-Path $PHONE_THIN_ON -Leaf)) @($true, 'fino.ativo')
Phone $true $true
Sync-PhoneThin
Check 'marcador: criado com o fino e o celular ligados' ([IO.File]::Exists($PHONE_THIN_ON)) $true
Check 'marcador: vazio (nenhum dado vai por ele)' ([IO.FileInfo]$PHONE_THIN_ON).Length 0
$n = $script:calls.Count
Sync-PhoneThin
Check 'marcador: de novo não reescreve nem enche o log' $script:calls.Count $n
Phone $true $false
Sync-PhoneThin
Check 'marcador: apagado ao desligar o fino' ([IO.File]::Exists($PHONE_THIN_ON)) $false
Phone $true $true
Sync-PhoneThin
Phone $false $true
Sync-PhoneThin
Check 'marcador: apagado ao desligar a ponte do celular' ([IO.File]::Exists($PHONE_THIN_ON)) $false
$script:apiProblem = 'pasta aberta demais'
Phone $true $true
Sync-PhoneThin
Check 'marcador: pasta com permissão insegura não recebe o arquivo' ([IO.File]::Exists($PHONE_THIN_ON)) $false
Check 'marcador: o log diz o motivo, sem caminho nem conteúdo' (@($script:calls | Where-Object { $_ -like 'log:Celular (fino): aviso no celular desligado*' }).Count -ge 1) $true
$script:apiProblem = $null
Sync-PhoneThin
Check 'marcador: pasta segura de novo, criado' ([IO.File]::Exists($PHONE_THIN_ON)) $true
# o notch fechando apaga o marcador (a ponte não pode achar que o fino continua)
Stop-Phone
Check 'marcador: Stop-Phone apaga' ([IO.File]::Exists($PHONE_THIN_ON)) $false
# Sync-Phone (volta do host) também mantém o marcador em dia
Phone $true $false
[IO.File]::WriteAllText($PHONE_THIN_ON, '')
Sync-PhoneThin
Check 'marcador velho (de outra execução) sem fino: apagado' ([IO.File]::Exists($PHONE_THIN_ON)) $false

Remove-Item $TMP -Recurse -Force -ErrorAction SilentlyContinue
Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) FALHA(S)" -ForegroundColor Red; exit 1 }
Write-Host 'Tudo certo' -ForegroundColor Green
exit 0
