# Teste do phone.ps1 (Celular: ponte e pareamento por QR) com a ponte falsa (fakes\ponte-falsa.js): liga/desliga, estado, QR, pedidos,
# código nunca em arquivo nem em log, ponte que cai. Sem Tailscale, sem rede, sem firewall. Tudo numa pasta temporária ($DATA).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\celular.test.ps1
# Precisa do node no PATH. Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) { Write-Host 'FALHA: o node não está no PATH'; exit 1 }

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
Add-Type -AssemblyName WindowsBase, PresentationCore, PresentationFramework
$DATA = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ("notch-celular-teste-" + [guid]::NewGuid().ToString('N').Substring(0, 8)))).FullName
$ROOT = Split-Path $HOST_DIR -Parent
$win = $null
$script:uiReady = $true
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:sentJson = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg); [IO.File]::AppendAllText((Join-Path $DATA 'notch2.log'), "$msg`n", [Text.Encoding]::UTF8) }
function Send-ToUi($obj) { $j = ($obj | ConvertTo-Json -Compress -Depth 6); $script:sentJson.Add($j); $script:sent.Add(($j | ConvertFrom-Json)) }
$script:caps = @{ phone = $true }
function Test-Capability([string]$name) { [bool]$script:caps[$name] }
$script:fakeNode = $nodeCmd.Source
function Find-NodeExe { $script:fakeNode }
$script:notchSettings = @{ celular = @{ ligado = $false } }
. (Join-Path $HOST_DIR 'phone.ps1')
$PHONE_SERVER = Join-Path $PSScriptRoot 'fakes\ponte-falsa.js'   # a ponte falsa no lugar da de verdade
$PHONE_INDEX = $PHONE_SERVER                                       # "interface buildada" de mentira (só precisa existir)

function Last-Phone { $m = @($script:sent | Where-Object { $_.type -eq 'phone' }); $m[$m.Count - 1] }
function Wait-Until([scriptblock]$cond, [int]$maxMs = 8000) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while (-not (& $cond) -and $sw.ElapsedMilliseconds -lt $maxMs) { Start-Sleep -Milliseconds 100 }
    [bool](& $cond)
}
function Pump { Update-Phone }
# Lê um arquivo que a ponte falsa pode estar gravando ou trocando agora (leitura compartilhada). Sumiu no meio (estado.tmp) = texto vazio
function Read-Shared([string]$path) {
    try { $fs = New-Object IO.FileStream($path, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete)) }
    catch { if ([IO.File]::Exists($path)) { throw }; return '' }
    try { (New-Object IO.StreamReader($fs, [Text.Encoding]::UTF8)).ReadToEnd() } finally { $fs.Dispose() }
}
function Received { @((Read-Shared (Join-Path $PHONE_DIR 'falso-recebidos.jsonl')) -split "`n" | Where-Object { $_.Trim() } | ForEach-Object { $_ | ConvertFrom-Json }) }

# ----- 1. disponibilidade -----
Check 'disponível com node e interface' (Test-PhoneAvailable) $true
$script:fakeNode = $false
Check 'sem node: indisponível' (Test-PhoneAvailable) $false
$script:fakeNode = $nodeCmd.Source

# ----- 2. desligado -----
$script:caps.phone = $true
Sync-Phone
Check 'desligado: reason off' (Last-Phone).reason 'off'
Check 'desligado: sem ponte' (Test-PhoneRunning) $false

# ----- 3. liga -----
$script:notchSettings.celular.ligado = $true
Sync-Phone
Check 'ligado: ponte de pé' (Test-PhoneRunning) $true
$null = Wait-Until { [IO.File]::Exists($PHONE_STATE) }
Pump
Check 'ligado: disponível com estado' @((Last-Phone).available, (Last-Phone).state.tailscale, (Last-Phone).state.serve) @($true, 'ok', 'ok')
Check 'ligado: url do serve' (Last-Phone).state.url 'https://maquina.falsa.ts.net'
Check 'sem tela aberta: sem pareamento' ($null -eq (Last-Phone).state.pairing) $true

# ----- 3b. reserva de 15 s e o estado.json lido uma vez por chamada -----
Check 'reserva do Update-Phone: 15 s (o vigia do estado.json acorda na hora)' $PHONE_TICK_S 15
Check '$phoneTimer anda de 5 em 5 s (confere a ociosidade; a cada 3 passos faz o Update-Phone)' $script:phoneTimer.Interval.TotalSeconds 5
$script:readOriginal = (Get-Command Read-PhoneState).ScriptBlock
$script:stateReads = 0
function Read-PhoneState { $script:stateReads++; & $script:readOriginal }
Pump
Check 'Update-Phone lê o estado.json uma vez (tinha até 3 leituras)' $script:stateReads 1
$script:stateReads = 0
Update-Phone -Force
Check 'Update-Phone -Force também lê uma vez' $script:stateReads 1
Check 'a mensagem continua com o estado' @((Last-Phone).available, (Last-Phone).state.serve) @($true, 'ok')
$script:stateReads = 0
$null = Get-PhoneMessage
Check 'Get-PhoneMessage sozinho (sem estado passado) ainda lê' $script:stateReads 1
Set-Item -Path function:Read-PhoneState -Value $script:readOriginal

# ----- 4. QR / pareamento -----
Invoke-PhoneAction ([pscustomobject]@{ type = 'phoneWatch'; on = $true })
Invoke-PhoneAction ([pscustomobject]@{ type = 'phonePair'; action = 'start' })
$code = $script:phonePair.code
Check 'código de 128 bits (22 caracteres base64url)' ($code -cmatch '^[A-Za-z0-9_-]{22}$') $true
$null = Wait-Until { @(Received).Count -ge 1 }
$got = @(Received)
Check 'ponte recebeu pair-start com o hash' @($got[0].action, $got[0].codeHash) @('pair-start', (& $nodeCmd.Source -e "process.stdout.write(require('crypto').createHash('sha256').update('$code').digest('hex'))"))
$null = Wait-Until { Pump; $null -ne (Last-Phone).state.pairing }
Check 'QR com o código no fragmento' ((Last-Phone).state.pairing.url) "https://maquina.falsa.ts.net/#parear=$code"
Check 'validade em até 5 min' (([DateTime]::Parse((Last-Phone).state.pairing.expiresAt).ToUniversalTime() - [DateTime]::UtcNow).TotalSeconds -le 300) $true
# o código nunca vai para arquivo nem log
$leaks = @(Get-ChildItem $DATA -Recurse -File | Where-Object { (Read-Shared $_.FullName).Contains($code) })
Check 'código fora de qualquer arquivo' $leaks.Count 0
Check 'código fora do log' (@($script:logLines | Where-Object { $_ -match [regex]::Escape($code) }).Count) 0

# ----- 5. aparelho entra: o código é gasto -----
[IO.File]::WriteAllText((Join-Path $PHONE_DIR 'falso-aparelho.json'), '')
$null = Wait-Until { Pump; @((Last-Phone).state.devices).Count -eq 1 }
Check 'aparelho na lista' @((Last-Phone).state.devices)[0].id '0123456789abcdef'
Check 'pareamento encerrado depois do uso' ($null -eq $script:phonePair) $true
Check 'sem pareamento na mensagem' ($null -eq (Last-Phone).state.pairing) $true

# ----- 6. Desconectar -----
Invoke-PhoneAction ([pscustomobject]@{ type = 'phoneForget'; id = '../../etc/passwd' })
Invoke-PhoneAction ([pscustomobject]@{ type = 'phoneForget'; id = '0123456789ABCDEF' })
Start-Sleep -Milliseconds 400
Check 'id inválido não vira pedido' (@(Received | Where-Object { $_.action -eq 'forget' }).Count) 0
Invoke-PhoneAction ([pscustomobject]@{ type = 'phoneForget'; id = '0123456789abcdef' })
$null = Wait-Until { Pump; @((Last-Phone).state.devices).Count -eq 0 }
Check 'aparelho removido' @((Last-Phone).state.devices).Count 0

# ----- 7. fechar a tela cancela o pareamento -----
Invoke-PhoneAction ([pscustomobject]@{ type = 'phonePair'; action = 'start' })
Check 'pareamento aberto' ($null -ne $script:phonePair) $true
Invoke-PhoneAction ([pscustomobject]@{ type = 'phoneWatch'; on = $false })
Check 'tela fechou: código descartado' ($null -eq $script:phonePair) $true
$null = Wait-Until { @(Received | Where-Object { $_.action -eq 'pair-cancel' }).Count -ge 1 }
Check 'ponte recebeu pair-cancel' (@(Received | Where-Object { $_.action -eq 'pair-cancel' }).Count -ge 1) $true
# pareamento recusado com a tela fechada ainda é possível (tela só fecha o QR): sem tela, a mensagem não leva url
Invoke-PhoneAction ([pscustomobject]@{ type = 'phonePair'; action = 'start' })
Pump
Check 'sem tela aberta a mensagem não leva o código' ($null -eq (Last-Phone).state.pairing) $true
Clear-PhonePair -Notify

# ----- 8. desliga -----
$procId = $script:phoneProc.Id
$script:notchSettings.celular.ligado = $false
Sync-Phone
Check 'desligado: ponte encerrada' ($null -eq (Get-Process -Id $procId -ErrorAction SilentlyContinue)) $true
Check 'desligado: estado.json some' ([IO.File]::Exists($PHONE_STATE)) $false
Check 'desligado: reason off' (Last-Phone).reason 'off'
Check 'pedido de parar apagado' ([IO.File]::Exists($PHONE_STOP)) $false

# ----- 9. ponte que cai -----
$env:FALSO_SAI = '3'
$script:notchSettings.celular.ligado = $true
Sync-Phone
$null = Wait-Until { $script:phoneProc.HasExited }
Pump
Check 'saiu com 3 (porta ocupada): reason error' (Last-Phone).reason 'error'
Remove-Item Env:\FALSO_SAI
$script:notchSettings.celular.ligado = $false
Sync-Phone

# ----- 10. sem capacidade -----
$script:caps.phone = $false
$script:notchSettings.celular.ligado = $true
Sync-Phone
Check 'sem node/interface: reason node' (Last-Phone).reason 'node'
Check 'sem capacidade: não abre a ponte' (Test-PhoneRunning) $false
$script:notchSettings.celular.ligado = $false
Sync-Phone

# ----- 11. config (pt <-> UI) -----
. (Join-Path $HOST_DIR 'settings-extra.ps1')
Check 'config: padrão desligado' (ConvertTo-PhoneSettings $null).ligado $false
Check 'config: lixo vira padrão' (ConvertTo-PhoneSettings @{ ligado = 'sim' }).ligado $false
Check 'config: ligado' (ConvertTo-PhoneSettings @{ ligado = $true }).ligado $true
Check 'config: UI -> pt' (ConvertFrom-UiPhone ([pscustomobject]@{ phone = [pscustomobject]@{ enabled = $true } })).ligado $true
Check 'config: UI sem phone -> desligado' (ConvertFrom-UiPhone ([pscustomobject]@{})).ligado $false
Check 'config: pt -> UI' (ConvertTo-UiPhone @{ ligado = $true }).enabled $true
# ver a tela do PC (verTela <-> screen): desligado por padrão, valor ruim vira padrão, os dois ajustes não se misturam
Check 'config: verTela desligado por padrão' @((ConvertTo-PhoneSettings $null).verTela, (ConvertTo-PhoneSettings @{ ligado = $true }).verTela) @($false, $false)
Check 'config: verTela com lixo vira padrão' (ConvertTo-PhoneSettings @{ verTela = 'sim' }).verTela $false
Check 'config: verTela ligado, sem ligar o celular' @((ConvertTo-PhoneSettings @{ verTela = $true }).verTela, (ConvertTo-PhoneSettings @{ verTela = $true }).ligado) @($true, $false)
Check 'config: UI -> pt (screen)' @((ConvertFrom-UiPhone ([pscustomobject]@{ phone = [pscustomobject]@{ enabled = $true; screen = $true } })).verTela, (ConvertFrom-UiPhone ([pscustomobject]@{ phone = [pscustomobject]@{ enabled = $true } })).verTela, (ConvertFrom-UiPhone ([pscustomobject]@{})).verTela) @($true, $false, $false)
Check 'config: pt -> UI (screen)' @((ConvertTo-UiPhone @{ ligado = $true; verTela = $true }).screen, (ConvertTo-UiPhone @{ ligado = $true }).screen, (ConvertTo-UiPhone $null).screen) @($true, $false, $false)
# controlar a tela (controlarTela <-> control): desligado por padrão, valor ruim vira padrão, não se mistura com os outros dois
Check 'config: controlarTela desligado por padrão' @((ConvertTo-PhoneSettings $null).controlarTela, (ConvertTo-PhoneSettings @{ ligado = $true; verTela = $true }).controlarTela) @($false, $false)
Check 'config: controlarTela com lixo vira padrão' @((ConvertTo-PhoneSettings @{ controlarTela = 'sim' }).controlarTela, (ConvertTo-PhoneSettings @{ controlarTela = 1 }).controlarTela, (ConvertTo-PhoneSettings @{ controlarTela = $null }).controlarTela) @($false, $false, $false)
Check 'config: controlarTela ligado sem mexer nos outros' @((ConvertTo-PhoneSettings @{ controlarTela = $true }).controlarTela, (ConvertTo-PhoneSettings @{ controlarTela = $true }).verTela, (ConvertTo-PhoneSettings @{ controlarTela = $true }).ligado) @($true, $false, $false)
Check 'config: UI -> pt (control)' @((ConvertFrom-UiPhone ([pscustomobject]@{ phone = [pscustomobject]@{ enabled = $true; screen = $true; control = $true } })).controlarTela, (ConvertFrom-UiPhone ([pscustomobject]@{ phone = [pscustomobject]@{ enabled = $true; screen = $true } })).controlarTela, (ConvertFrom-UiPhone ([pscustomobject]@{})).controlarTela) @($true, $false, $false)
Check 'config: pt -> UI (control)' @((ConvertTo-UiPhone @{ ligado = $true; verTela = $true; controlarTela = $true }).control, (ConvertTo-UiPhone @{ ligado = $true }).control, (ConvertTo-UiPhone $null).control) @($true, $false, $false)
Check 'config: ida e volta mantém os cinco (e os minutos da tela, 5 por padrão)' ((ConvertFrom-UiPhone ([pscustomobject]@{ phone = [pscustomobject]@{ enabled = $true; screen = $true; mirror = $true; control = $true; touchpad = $true } })).Values -join ',') 'True,True,True,True,True,5'
foreach ($case in @(@(5, 5), @(15, 15), @(30, 30), @(7, 5), @(0, 5), @(60, 5), @('15', 5), @($true, 5), @($null, 5), @(15.5, 5))) {
    Check "config: screenMinutes $($case[0]) vira $($case[1]) e volta igual" @((ConvertFrom-UiPhone ([pscustomobject]@{ phone = [pscustomobject]@{ screenMinutes = $case[0] } })).minutosTela, (ConvertTo-UiPhone @{ minutosTela = $case[0] }).screenMinutes) @($case[1], $case[1])
}
Check 'config: sem minutosTela no arquivo = 5' (ConvertTo-PhoneSettings @{ ligado = $true }).minutosTela 5

# ----- 12. bateria do celular (estado.json › devices[].battery -> mensagem phone) -----
# Estados montados como a ponte grava (JSON de verdade lido com ConvertFrom-Json). A chave `battery` só existe com leitura válida: nunca `{}` nem lixo
$script:caps.phone = $true
$script:notchSettings.celular.ligado = $true
function New-BatteryState([string]$devicesJson) {
    $json = '{"v":1,"updatedAt":"2026-12-25T14:40:00.000Z","error":null,"tailscale":"ok","serve":"ok","url":"https://maquina.falsa.ts.net","pairing":null,"devices":' + $devicesJson + ',"mirror":{"viewers":0}}'
    $json | ConvertFrom-Json
}
function Get-BatteryDevices([string]$devicesJson) {
    $msg = Get-PhoneMessage (New-BatteryState $devicesJson) -HasState
    $script:lastBatteryJson = $msg | ConvertTo-Json -Compress -Depth 6
    ,@($msg.state.devices)   # a vírgula mantém a lista como lista (uma tabela sozinha seria desenrolada)
}
$base = '"id":"0123456789abcdef","name":"Xiaomi","createdAt":"2026-12-20T10:00:00.000Z","seenAt":"2026-12-25T14:39:00.000Z"'
$d = Get-BatteryDevices ('[{' + $base + ',"battery":{"level":62,"charging":false,"at":"2026-12-25T14:32:10.123Z"}}]')
Check 'bateria: leitura boa chega' @($d[0].battery.level, $d[0].battery.charging, $d[0].battery.at) @(62, $false, '2026-12-25T14:32:10.123Z')
Check 'bateria: só level, charging e at' (($d[0].battery.Keys | Sort-Object) -join ',') 'at,charging,level'
$d = Get-BatteryDevices ('[{' + $base + ',"battery":{"level":0,"charging":true,"at":"2026-12-25T14:32:10.000Z"}}]')
Check 'bateria: 0% carregando é leitura válida' @($d[0].battery.level, $d[0].battery.charging) @(0, $true)
$d = Get-BatteryDevices ('[{' + $base + '}]')
Check 'bateria: sem leitura a chave não existe' $d[0].ContainsKey('battery') $false
Check 'bateria: sem leitura nenhum {} no JSON' ($script:lastBatteryJson -match 'battery') $false
$bad = @(
    '{"level":"62","charging":false,"at":"2026-12-25T14:32:10.000Z"}',   # nível em texto
    '{"level":101,"charging":false,"at":"2026-12-25T14:32:10.000Z"}',
    '{"level":-1,"charging":false,"at":"2026-12-25T14:32:10.000Z"}',
    '{"level":50.5,"charging":false,"at":"2026-12-25T14:32:10.000Z"}',
    '{"level":null,"charging":false,"at":"2026-12-25T14:32:10.000Z"}',
    '{"level":50,"charging":"sim","at":"2026-12-25T14:32:10.000Z"}',
    '{"level":50,"charging":1,"at":"2026-12-25T14:32:10.000Z"}',
    '{"level":50,"at":"2026-12-25T14:32:10.000Z"}',                       # sem charging
    '{"level":50,"charging":true}',                                       # sem hora
    '{"level":50,"charging":true,"at":"ontem"}',
    '{"level":50,"charging":true,"at":12345}',
    '{"level":50,"charging":true,"at":{"x":1}}',
    '{}', 'null', '"texto"', '5', '[1,2]'
)
$n = 0
foreach ($b in $bad) {
    $n++
    $d = Get-BatteryDevices ('[{' + $base + ',"battery":' + $b + '}]')
    Check "bateria: lixo $n não passa ($b)" @($d.Count, $d[0].ContainsKey('battery'), ($script:lastBatteryJson -match '\{\}')) @(1, $false, $false)
}
$d = Get-BatteryDevices ('[{' + $base + ',"battery":{"level":80,"charging":true,"at":"2026-12-25T14:32:10.000Z"}},{"id":"fedcba9876543210","name":"Pixel","createdAt":"2026-12-20T10:00:00.000Z","seenAt":"2026-12-25T14:39:00.000Z"}]')
Check 'bateria: dois aparelhos, só o primeiro tem leitura' @($d.Count, $d[0].ContainsKey('battery'), $d[1].ContainsKey('battery'), $d[0].battery.level) @(2, $true, $false, 80)
Check 'bateria: a mensagem não leva o nome da rota nem o token' ($script:lastBatteryJson -match 'token|api/battery') $false
$script:notchSettings.celular.ligado = $false

# ----- 13. aviso do aparelho (estado.json › devices[].push -> mensagem phone) -----
# Só 'on', 'lost' e 'off' (minúsculas) passam; ponte antiga e lixo ficam sem a chave, nunca {}
$script:notchSettings.celular.ligado = $true
foreach ($ok in 'on', 'lost', 'off') {
    $d = Get-BatteryDevices ('[{' + $base + ',"push":"' + $ok + '"}]')
    Check "push: $ok chega" @($d[0].push, $d[0].ContainsKey('battery')) @($ok, $false)
}
$d = Get-BatteryDevices ('[{' + $base + '}]')
Check 'push: ponte antiga (sem a chave) fica sem a chave' @($d[0].ContainsKey('push'), ($script:lastBatteryJson -match 'push')) @($false, $false)
foreach ($bad in '"ON"', '"perdida"', '"on "', '1', 'true', 'null', '{}', '[]', '""') {
    $d = Get-BatteryDevices ('[{' + $base + ',"push":' + $bad + '}]')
    Check "push: lixo $bad não passa" @($d.Count, $d[0].ContainsKey('push'), ($script:lastBatteryJson -match '\{\}')) @(1, $false, $false)
}
$d = Get-BatteryDevices ('[{' + $base + ',"push":"lost","battery":{"level":80,"charging":true,"at":"2026-12-25T14:32:10.000Z"}}]')
Check 'push: convive com a bateria' @($d[0].push, $d[0].battery.level) @('lost', 80)
Check 'push: nenhum endpoint nem chave na mensagem' ($script:lastBatteryJson -match 'endpoint|p256dh|auth|token') $false
$script:notchSettings.celular.ligado = $false

# ----- 14. longe do PC (celular\ausente.ativo) -----
# A leitura da ociosidade é trocada por uma falsa (nunca se simula teclado nem mouse); o resto é o código de verdade
Check 'idle.cs: o tipo carregou' ([bool]('Notch2.Idle.Input' -as [type])) $true
$real = Get-PhoneIdleSeconds
Check 'idle.cs: leitura real em segundos (0 ou mais, menos que 49 dias)' @(($real -ge 0), ($real -lt 4294967)) @($true, $true)
Check 'marcador: fica na pasta do celular com o nome certo' @(((Split-Path $PHONE_AWAY_ON -Parent) -ceq $PHONE_DIR), (Split-Path $PHONE_AWAY_ON -Leaf)) @($true, 'ausente.ativo')
$script:realIdle = (Get-Command Get-PhoneIdleSeconds).ScriptBlock
$script:fakeIdle = 0
function Get-PhoneIdleSeconds { $script:fakeIdle }
foreach ($case in @(@(-1, $false), @(0, $false), @(119.9, $false), @(120, $true), @(121, $true), @(99999, $true))) {
    $script:fakeIdle = $case[0]
    Check "Test-PhoneAway: parado $($case[0]) s = longe $($case[1])" (Test-PhoneAway) $case[1]
}
$fresh = { [IO.File]::Exists($PHONE_AWAY_ON) }
$age = { ([DateTime]::UtcNow - [IO.File]::GetLastWriteTimeUtc($PHONE_AWAY_ON)).TotalSeconds }

# celular desligado: nada de marcador, mesmo parado há muito tempo
$script:notchSettings.celular.ligado = $false
$script:fakeIdle = 500
Sync-Phone
Sync-PhoneAway
Check 'desligado: sem marcador mesmo parado há 500 s' (& $fresh) $false

# ligado: um marcador velho de outra execução é apagado na partida
[IO.File]::WriteAllText($PHONE_AWAY_ON, '')
$script:fakeIdle = 5
$script:notchSettings.celular.ligado = $true
Sync-Phone
Check 'ligar: marcador velho (de outra execução) apagado' (& $fresh) $false
$null = Wait-Until { [IO.File]::Exists($PHONE_STATE) }

# mexendo no PC: sem marcador
Sync-PhoneAway
Check 'perto (parado 5 s): sem marcador' (& $fresh) $false
$script:fakeIdle = 119
Sync-PhoneAway
Check 'parado 119 s: ainda sem marcador' (& $fresh) $false

# parou de mexer: marcador vazio, com log só do evento
$before = $script:logLines.Count
$script:fakeIdle = 125
Sync-PhoneAway
Check 'parado 125 s: marcador criado' (& $fresh) $true
Check 'marcador: vazio (nenhum dado vai por ele)' ([IO.FileInfo]$PHONE_AWAY_ON).Length 0
Check 'log: só o evento, sem nome nem caminho' @($script:logLines | Select-Object -Skip $before) @('Celular: longe do PC, aviso mais cedo ligado')

# a data do marcador é regravada a cada 10 s (a ponte e o hook ignoram marcador sem renovação há 30 s)
[IO.File]::SetLastWriteTimeUtc($PHONE_AWAY_ON, [DateTime]::UtcNow.AddSeconds(-60))
$script:phoneAwayRenew = [DateTime]::UtcNow.AddSeconds(-4)
Sync-PhoneAway
Check 'renovação: dentro dos 10 s não regrava a data' ((& $age) -gt 55) $true
$script:phoneAwayRenew = [DateTime]::UtcNow.AddSeconds(-11)
Sync-PhoneAway
Check 'renovação: passados 10 s regrava a data' ((& $age) -lt 5) $true
Check 'renovação: continua vazio' ([IO.FileInfo]$PHONE_AWAY_ON).Length 0

# voltou a mexer: apaga
$script:fakeIdle = 0.4
Sync-PhoneAway
Check 'voltou a mexer: marcador apagado' (& $fresh) $false
Sync-PhoneAway
Check 'sem marcador e perto: nada a fazer' (& $fresh) $false

# pasta sem a permissão segura: o marcador não nasce
function Test-ApiFolders($dirs) { 'insegura' }
$script:fakeIdle = 300
Sync-PhoneAway
Check 'pasta insegura: sem marcador' (& $fresh) $false
Remove-Item function:Test-ApiFolders
Sync-PhoneAway
Check 'pasta segura de novo: marcador criado' (& $fresh) $true

# o passo do $phoneTimer: confere a ociosidade a cada passo e roda o Update-Phone a cada 3
$script:realUpdate = (Get-Command Update-Phone).ScriptBlock
$script:updates = 0
function Update-Phone { $script:updates++ }
$script:phoneSteps = 0
$script:fakeIdle = 0
Step-Phone
Check 'passo 1: confere a ociosidade (voltou a mexer: marcador some), sem Update-Phone' @((& $fresh), $script:updates) @($false, 0)
$script:fakeIdle = 400
Step-Phone
Check 'passo 2: parou de novo, marcador volta, sem Update-Phone' @((& $fresh), $script:updates) @($true, 0)
Step-Phone
Check 'passo 3: Update-Phone roda (a cada 15 s)' $script:updates 1
for ($i = 0; $i -lt 6; $i++) { Step-Phone }
Check 'mais 6 passos: mais 2 Update-Phone' $script:updates 3
Set-Item -Path function:Update-Phone -Value $script:realUpdate

# desligar o celular apaga o marcador (mesmo parado há muito tempo)
$script:notchSettings.celular.ligado = $false
Sync-Phone
Check 'desligar: marcador apagado' (& $fresh) $false
Check 'desligado: o passo não recria o marcador' ((Step-Phone), (& $fresh))[1] $false

# sair do notch apaga o marcador
$script:notchSettings.celular.ligado = $true
Sync-Phone
Sync-PhoneAway
Check 'ligado de novo e parado: marcador criado' (& $fresh) $true
Stop-Phone
Check 'Stop-Phone: marcador apagado' (& $fresh) $false
Set-Item -Path function:Get-PhoneIdleSeconds -Value $script:realIdle

Stop-Phone
Remove-Item $DATA -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures) { Write-Host "`n$script:failures falha(s)"; exit 1 }
Write-Host "`nTudo ok"
