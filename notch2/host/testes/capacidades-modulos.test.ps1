# Teste de capabilities.ps1 e modules.ps1 com detectores e funções falsos (só lê e simula: nada de timer, vigia ou arquivo de verdade)
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\capacidades-modulos.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:calls = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Take-Calls { $c = $script:calls.ToArray(); $script:calls.Clear(); $c }

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
$VERSION = 'teste'
$HAS_AVELL = $false; $NVIDIA_SMI = $null; $SCRIPTS = $null; $PER_MONITOR_DPI = $true
$HEARTBEAT = Join-Path ([IO.Path]::GetTempPath()) 'notch-teste-vivo-inexistente'
function Write-NotchLog($msg) { $script:calls.Add("log:$msg") }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function New-FakeTimer([string]$name) {
    $t = New-Object psobject -Property @{ Name = $name }
    $t | Add-Member -MemberType ScriptMethod -Name Start -Value { $script:calls.Add("$($this.Name).Start") }
    $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $script:calls.Add("$($this.Name).Stop") }
    $t
}
$claudeTimer = New-FakeTimer 'claudeTimer'; $mediaTimer = New-FakeTimer 'mediaTimer'; $mediaSoon = New-FakeTimer 'mediaSoon'
$agendaTimer = New-FakeTimer 'agendaTimer'; $agendaPoll = New-FakeTimer 'agendaPoll'; $appsTimer = New-FakeTimer 'appsTimer'
$batteryTimer = New-FakeTimer 'batteryTimer'; $batteryPoll = New-FakeTimer 'batteryPoll'
$script:stateWatch = New-Object psobject -Property @{ BeatOn = $true }
foreach ($fn in 'Update-Claude', 'Start-DesktopQuestions', 'Stop-DesktopQuestions', 'Reset-MediaCache', 'Update-Media',
    'Start-AgendaFetch', 'Start-BatteryRead', 'Stop-BluetoothWatch', 'Stop-DockerWatch', 'Send-DockerInstalled', 'Start-AgentsWatch', 'Stop-AgentsWatch',
    'Start-UsageWatch', 'Stop-UsageWatch', 'Start-QueueDispatch', 'Stop-QueueDispatch') {
    Set-Item -Path "function:script:$fn" -Value ([scriptblock]::Create("`$script:calls.Add('$fn')"))
}

. (Join-Path $HOST_DIR 'settings-extra.ps1')
. (Join-Path $HOST_DIR 'capabilities.ps1')
. (Join-Path $HOST_DIR 'modules.ps1')
# vigias do Claude: o modules.ps1 define as de verdade; aqui entram as falsas por cima
foreach ($fn in 'Start-ClaudeWatchers', 'Stop-ClaudeWatchers') { Set-Item -Path "function:script:$fn" -Value ([scriptblock]::Create("`$script:calls.Add('$fn')")) }

# ----- capacidades -----
$allFalse = @{}
foreach ($k in $CAPABILITY_DETECTORS.Keys) { $allFalse[$k] = { $false } }
$caps = Get-HostCapabilities -Detectors $allFalse
Check 'capacidades: as 14 chaves existem' $caps.Count 14
Check 'capacidades: todas falsas com detectores falsos' (@($caps.Values | Where-Object { $_ }).Count) 0
$mixed = $allFalse.Clone(); $mixed.avell = { $true }; $mixed.docker = { throw 'detector quebrado' }
$caps = Get-HostCapabilities -Detectors $mixed
Check 'capacidades: avell verdadeiro' $caps.avell $true
Check 'capacidades: detector que dá erro fica de fora' $caps.Contains('docker') $false
Check 'capacidades: o log registra o erro' (@(Take-Calls | Where-Object { $_ -like 'log:Capacidade (docker)*' }).Count) 1
$real = Get-HostCapabilities
Check 'capacidades reais: nenhuma explode com os globais vazios' ($real.Count -ge 1) $true
Check 'capacidades reais: perMonitorDpi acompanha o global' $real.perMonitorDpi $true
Check 'capacidades reais: avell falso sem $HAS_AVELL' $real.avell $false
$script:capsCache = @{}
$script:sent.Clear()
Send-Capabilities
$msg = $script:sent[0]
Check 'mensagem capabilities: tipo' $msg.type 'capabilities'
Check 'mensagem capabilities: plataforma e shell' @($msg.platform, $msg.shell, $msg.hostVersion) @('windows', 'wpf-webview2', 'teste')
Check 'mensagem capabilities: só booleanos' (@($msg.caps.Values | Where-Object { $_ -isnot [bool] }).Count) 0

# ----- módulo ligado = ajuste ligado E capacidade existente -----
$script:notchSettings = $null
Check 'módulo: sem ajustes lidos vale ligado' (Test-ModuleOn 'claude') $true
$script:notchSettings = [ordered]@{ modulos = ConvertTo-ModuleSettings $null }
Check 'módulo: tudo ligado por padrão (claude)' (Test-ModuleOn 'claude') $true
$script:capsCache = @{ docker = $false; claudeDesktop = $true }
Check 'módulo: docker ligado mas sem docker.exe = desligado' (Test-ModuleOn 'docker') $false
Check 'módulo: desktop com o app instalado = ligado' (Test-ModuleOn 'desktop') $true
$script:capsCache = @{ docker = $true; claudeDesktop = $false }
Check 'módulo: docker com docker.exe = ligado' (Test-ModuleOn 'docker') $true
Check 'módulo: desktop sem o app = desligado' (Test-ModuleOn 'desktop') $false
$script:notchSettings.modulos.docker = $false
Check 'módulo: docker desligado nos Ajustes mesmo com docker.exe' (Test-ModuleOn 'docker') $false
$script:notchSettings.modulos.midia = $false
Check 'mensagem: media é bloqueada com midia desligado' (Test-ModuleBlocked 'media') $true
Check 'mensagem: appIcons nunca é bloqueada (o dock usa)' (Test-ModuleBlocked 'appIcons') $false
Check 'mensagem: claudeHealth nunca é bloqueada' (Test-ModuleBlocked 'claudeHealth') $false
Check 'mensagem: dockerWatch bloqueada com docker desligado' (Test-ModuleBlocked 'dockerWatch') $true
Check 'mensagem: queueAdd liberada com fila ligada' (Test-ModuleBlocked 'queueAdd') $false
$script:notchSettings.modulos.midia = $true; $script:notchSettings.modulos.docker = $true

# ----- Sync-NotchModules -----
$script:capsCache = @{ docker = $true; claudeDesktop = $true }
[void](Take-Calls)
Sync-NotchModules
Check 'sync: antes da janela carregar não faz nada' (Take-Calls) @()
$script:modulesReady = $true
Sync-NotchModules
$first = Take-Calls
Check 'sync: tudo ligado e interface ainda não pronta liga só timers e vigias' ($first -contains 'claudeTimer.Start') $true
Check 'sync: nada de Stop com tudo ligado' (@($first | Where-Object { $_ -like '*Stop*' }).Count) 0
Check 'sync: sem ready não liga as leituras da interface' (@($first | Where-Object { $_ -in 'Start-UsageWatch', 'Start-AgentsWatch', 'Start-DesktopQuestions' }).Count) 0
Sync-NotchModules
Check 'sync: sem mudança não faz nada' (Take-Calls) @()
$script:uiReady = $true
Sync-NotchModules -Force
$forced = Take-Calls
Check 'sync -Force no ready: liga uso, agentes e desktop' (@($forced | Where-Object { $_ -in 'Start-UsageWatch', 'Start-AgentsWatch', 'Start-DesktopQuestions' }).Count) 3

$script:notchSettings.modulos.docker = $false
Sync-NotchModules
Check 'sync: desligar docker para o vigia e avisa a interface' (Take-Calls) @('Stop-DockerWatch', 'Send-DockerInstalled')
$script:notchSettings.modulos.docker = $true
Sync-NotchModules
Check 'sync: ligar docker de novo só reenvia dockerInstalled' (Take-Calls) @('Send-DockerInstalled')

$script:sent.Clear()
$script:notchSettings.modulos.claude = $false
Sync-NotchModules
Check 'sync: desligar claude para timer e vigias' (Take-Calls) @('claudeTimer.Stop', 'Stop-ClaudeWatchers')
Check 'sync: desligar claude para o batimento do hook' $script:stateWatch.BeatOn $false
Check 'sync: desligar claude manda sessões vazias' (@($script:sent | Where-Object { $_.type -eq 'claude' -and @($_.sessions).Count -eq 0 }).Count) 1
$script:notchSettings.modulos.claude = $true
Sync-NotchModules
Check 'sync: ligar claude volta a ler' (Take-Calls) @('claudeTimer.Start', 'Start-ClaudeWatchers', 'Update-Claude')
Check 'sync: ligar claude volta o batimento' $script:stateWatch.BeatOn $true

foreach ($k in 'midia', 'agenda', 'apps', 'acessorios', 'agentes', 'uso', 'fila', 'desktop') { $script:notchSettings.modulos[$k] = $false }
Sync-NotchModules
$off = Take-Calls
$wantedStops = 'mediaTimer.Stop', 'mediaSoon.Stop', 'agendaTimer.Stop', 'agendaPoll.Stop', 'appsTimer.Stop', 'batteryTimer.Stop', 'batteryPoll.Stop', 'Stop-BluetoothWatch', 'Stop-AgentsWatch', 'Stop-UsageWatch', 'Stop-QueueDispatch', 'Stop-DesktopQuestions'
foreach ($w in $wantedStops) { Check "sync: tudo desligado chama $w" ($off -contains $w) $true }
Check 'sync: desligar não liga nada' (@($off | Where-Object { $_ -like '*Start*' }).Count) 0

Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) FALHA(S)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
