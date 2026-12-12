# Teste das Configurações rápidas (quick-settings.ps1 / quick-settings.cs): modo avião, hotspot e projetar a tela.
# Puras (topologia <-> modo, capacidade e estado do hotspot -> motivo), ações com executores trocados por gravadores
# (NUNCA liga avião, liga hotspot nem troca a projeção de verdade), senha do hotspot fora do estado e do log,
# e, num powershell.exe separado com os tipos do host, a leitura de verdade (só leitura: Airplane.Get, Display.Read e o estado do hotspot).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\config-rapidas.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:logs = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]
$script:sentJson = New-Object System.Collections.Generic.List[string]
$script:ran = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog([string]$m) { $script:logs.Add($m) }
# Igual ao Send-ToUi do window.ps1: a mensagem passa pelo mesmo JSON (-Depth 5) e volta como objeto
function Send-ToUi($obj) { $j = ($obj | ConvertTo-Json -Compress -Depth 5); $script:sentJson.Add($j); $script:sent.Add(($j | ConvertFrom-Json)) }
function Get-Sent([string]$type) { ,@($script:sent | Where-Object { $_.type -eq $type }) }   # a vírgula mantém a lista mesmo com 0 ou 1 item
function Clear-Recorded { $script:sent.Clear(); $script:sentJson.Clear(); $script:ran.Clear(); $script:logs.Clear() }
function Send-Ui([hashtable]$msg) { Invoke-QuickAction ([pscustomobject]$msg) }   # igual ao que o host recebe da interface

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
Add-Type -AssemblyName WindowsBase, PresentationCore, PresentationFramework
$script:closedBlock = $null
$win = [pscustomobject]@{}
$win | Add-Member -MemberType ScriptMethod -Name Add_Closed -Value { param($block) $script:closedBlock = $block }
. (Join-Path $HOST_DIR 'quick-settings.ps1')

# Falsos no lugar do Windows (definidos depois da carga: valem no lugar dos de verdade)
$script:fakeFound = @{ manager = $null; reason = 'noInternet'; fallback = $false }
function Get-HotspotManager { $script:fakeFound }
$script:fakeAirplane = 0
function Read-AirplaneValue { $script:fakeAirplane }
$script:fakeDisplay = @{ mode = 'extend'; available = $true }
function Read-DisplayConfig { $script:fakeDisplay }
function New-FakeManager([string]$state, [int]$clients, [int]$max, [string]$ssid = 'REDE-FALSA', [string]$pass = 'SENHA-FALSA-9999') {
    $manager = [pscustomobject]@{ TetheringOperationalState = $state; ClientCount = $clients; MaxClientCount = $max }
    $config = [pscustomobject]@{ Ssid = $ssid; Passphrase = $pass }
    $manager | Add-Member -MemberType ScriptMethod -Name GetCurrentAccessPointConfiguration -Value { $config }.GetNewClosure()
    $manager
}
function New-DoneTask($result) { [System.Threading.Tasks.Task]::FromResult($result) }
# Executores gravadores: guardam o pedido e devolvem uma tarefa pronta (nada do Windows é tocado)
function Install-Recorders {
    $script:QUICK_RUNNERS = @{
        airplane = { param([bool]$on) $script:ran.Add("airplane:$on"); New-DoneTask 0 }
        display  = { param([string]$mode) $script:ran.Add("display:$mode"); New-DoneTask 0 }
        hotspot  = { param([bool]$on) $script:ran.Add("hotspot:$on"); New-DoneTask ([pscustomobject]@{ Status = 'Success' }) }
        password = { $script:ran.Add('password'); 'SENHA-FALSA-9999' }
    }
}
Install-Recorders

# ---------- 1. Parser, BOM, ligação nos outros arquivos ----------
$qsPath = Join-Path $HOST_DIR 'quick-settings.ps1'
$errs = $null
[void][Management.Automation.Language.Parser]::ParseFile($qsPath, [ref]$null, [ref]$errs)
Check 'quick-settings.ps1 sem erro de parser' $errs.Count 0
Check 'quick-settings.ps1 tem BOM UTF-8' ([IO.File]::ReadAllBytes($qsPath)[0..2] -join ',') '239,187,191'
$notchText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1'))
Check 'notch2.ps1 carrega o módulo depois do device.ps1' ($notchText.IndexOf("'quick-settings.ps1'") -gt $notchText.IndexOf("'device.ps1'")) $true
Check "notch2.ps1 desvia as 3 mensagens para o módulo" ([regex]::IsMatch($notchText, "\{ \`$_ -in 'quickWatch', 'quickAction', 'hotspotPassword' \} \{ Invoke-QuickAction \`$msg \}")) $true
Check 'cs-bundle.ps1 compila o quick-settings.cs junto' ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'cs-bundle.ps1')).Contains("'quick-settings.cs'")) $true
Check 'capabilities.ps1 tem a capacidade quickSettings' ([regex]::IsMatch([IO.File]::ReadAllText((Join-Path $HOST_DIR 'capabilities.ps1')), '(?m)^\s*quickSettings\s*=')) $true
$csCode = (([IO.File]::ReadAllLines((Join-Path $HOST_DIR 'quick-settings.cs')) | Where-Object { $_ -notmatch '^\s*//' }) -join "`n")
Check 'o .cs não tem nada de C# 6 (?. $"" out var nameof) fora dos comentários' ([regex]::IsMatch($csCode, '\?\.|\$"|out var |nameof\(')) $false

# ---------- 2. Puras: topologia <-> modo (C#) ----------
$expectedModes = @(@(1, 'internal'), @(2, 'clone'), @(4, 'extend'), @(8, 'external'))
foreach ($m in $expectedModes) { Check "ModeName($($m[0]))" ([Notch2.Quick.Display]::ModeName([uint32]$m[0])) $m[1] }
foreach ($k in 0, 3, 5, 16, 128) { Check "ModeName($k) desconhecida = vazio" ($null -eq [Notch2.Quick.Display]::ModeName([uint32]$k)) $true }
foreach ($m in $expectedModes) { Check "TopologyOf('$($m[1])')" ([Notch2.Quick.Display]::TopologyOf($m[1])) $m[0] }
foreach ($bad in 'Extend', 'EXTEND', '', ' extend', 'extend;calc', 'duplicate', 'second') { Check "TopologyOf('$bad') fora da lista = 0" ([Notch2.Quick.Display]::TopologyOf($bad)) 0 }
Check 'a lista de modos do host é a das 4 topologias' $QUICK_DISPLAY_MODES @('internal', 'clone', 'extend', 'external')

# ---------- 3. Puras: capacidade e estado do hotspot -> motivo ----------
foreach ($c in @(
    @('Enabled', $null), @('DisabledByGroupPolicy', 'policy'), @('DisabledByOperator', 'policy'), @('DisabledBySku', 'policy'),
    @('DisabledByHardwareLimitation', 'hardware'), @('DisabledBySystemCapability', 'hardware'), @('DisabledByRequiredAppNotInstalled', 'hardware'),
    @('DisabledDueToUnknownCause', 'hardware'), @('Qualquer', 'hardware'), @('enabled', 'hardware')
)) { Check "capacidade $($c[0]) -> $($c[1])" ([string](ConvertTo-HotspotCapabilityReason $c[0])) ([string]$c[1]) }
foreach ($c in @(
    @('Success', $null), @('WiFiDeviceOff', 'wifiOff'), @('NetworkLimitedConnectivity', 'noInternet'), @('MobileBroadbandDeviceOff', 'failed'),
    @('EntitlementCheckTimeout', 'failed'), @('EntitlementCheckFailure', 'failed'), @('OperationInProgress', 'failed'), @('BluetoothDeviceOff', 'failed'), @('Unknown', 'failed')
)) { Check "resultado $($c[0]) -> $($c[1])" ([string](ConvertTo-HotspotFailure $c[0])) ([string]$c[1]) }
$r = Read-HotspotManager (New-FakeManager 'On' 2 8)
Check 'Read-HotspotManager: ligado, 2 de 8, nome' "$($r.on) $($r.busy) $($r.clients) $($r.max) $($r.ssid)" 'True False 2 8 REDE-FALSA'
$r = Read-HotspotManager (New-FakeManager 'Off' 0 8)
Check 'Read-HotspotManager: desligado' "$($r.on) $($r.busy) $($r.clients)" 'False False 0'
$r = Read-HotspotManager (New-FakeManager 'InTransition' 0 8)
Check 'Read-HotspotManager: trocando = ocupado, não ligado' "$($r.on) $($r.busy)" 'False True'
$broken = [pscustomobject]@{ TetheringOperationalState = 'On'; ClientCount = 1; MaxClientCount = 8 }
$broken | Add-Member -MemberType ScriptMethod -Name GetCurrentAccessPointConfiguration -Value { throw 'sem configuração' }
Check 'Read-HotspotManager: configuração que falha = sem nome, o resto vale' "$($(Read-HotspotManager $broken).ssid -eq $null) $($(Read-HotspotManager $broken).clients)" 'True 1'

# ---------- 4. Estado completo ----------
Clear-Recorded
$script:fakeFound = @{ manager = (New-FakeManager 'On' 2 8); reason = $null; fallback = $false }
$q = Get-QuickState
Check 'estado: tipo' $q.type 'quick'
Check 'estado: hotspot ligado, rede, 2 de 8' "$($q.hotspot.available) $($q.hotspot.on) $($q.hotspot.busy) $($q.hotspot.reason) $($q.hotspot.ssid) $($q.hotspot.clients) $($q.hotspot.max)" 'True True False  REDE-FALSA 2 8'
Check 'estado: avião desligado e disponível' "$($q.airplane.available) $($q.airplane.on)" 'True False'
Check 'estado: tela com 2+ (estender)' "$($q.display.available) $($q.display.mode) $($q.display.busy)" 'True extend False'
$script:fakeAirplane = 1; Check 'estado: avião ligado (lido do Windows)' (Get-AirplaneState).on $true
$script:fakeAirplane = -1; Check 'estado: avião sem resposta = indisponível' "$((Get-AirplaneState).available) $((Get-AirplaneState).on)" 'False False'
$script:fakeAirplane = 0
$script:fakeDisplay = @{ mode = 'internal'; available = $false }
Check 'estado: uma tela só = projetar indisponível' "$((Get-DisplayState).available) $((Get-DisplayState).mode)" 'False internal'
$script:fakeDisplay = @{ mode = 'extend'; available = $true }
$script:fakeFound = @{ manager = $null; reason = 'noInternet'; fallback = $false }
$h = Get-HotspotState
Check 'hotspot sem internet: indisponível, motivo noInternet' "$($h.available) $($h.on) $($h.reason)" 'False False noInternet'
$script:fakeFound = @{ manager = $null; reason = 'policy'; fallback = $false }
Check 'hotspot bloqueado por política' ((Get-HotspotState).reason) 'policy'
$script:fakeFound = @{ manager = (New-FakeManager 'On' 1 8); reason = $null; fallback = $true }
$h = Get-HotspotState
Check 'sem internet mas a zona está ligada (última leitura): dá para desligar' "$($h.available) $($h.on) [$($h.reason)]" 'True True []'
$script:fakeFound = @{ manager = (New-FakeManager 'Off' 0 8); reason = $null; fallback = $true }
$h = Get-HotspotState
Check 'sem internet e desligada: nada a fazer (noInternet)' "$($h.available) $($h.on) $($h.reason)" 'False False noInternet'
$script:fakeFound = @{ manager = $null; reason = $null; fallback = $false }
Check 'gerenciador que falha na leitura: failed e solta o guardado' ($(function Get-HotspotManager { throw 'quebrou' }; $s = Get-HotspotState; "$($s.available) $($s.reason) $($null -eq $script:hotspotManager)")) 'False failed True'
function Get-HotspotManager { $script:fakeFound }   # de volta ao falso
Clear-Recorded

# ---------- 5. Modo avião ----------
$script:fakeFound = @{ manager = (New-FakeManager 'Off' 0 8); reason = $null; fallback = $false }
Send-Ui @{ type = 'quickAction'; action = 'airplane'; on = $true }
Check 'avião: o executor foi chamado uma vez com on' $script:ran.ToArray() @('airplane:True')
Check 'avião: pedido em andamento' $script:quickJobs.ContainsKey('airplane') $true
Check 'avião: durante o pedido, o estado já mostra o ligado' (Get-AirplaneState).on $true
Send-Ui @{ type = 'quickAction'; action = 'airplane'; on = $false }
Check 'avião: segundo pedido enquanto o primeiro roda é ignorado' $script:ran.Count 1
Complete-QuickJobs
Check 'avião: pedido que terminou sai da lista' $script:quickJobs.Count 0
Check 'avião: deu certo, nada no log' $script:logs.Count 0
Clear-Recorded
Send-Ui @{ type = 'quickAction'; action = 'airplane'; on = $false }
Check 'avião: desligar chama o executor com off' $script:ran.ToArray() @('airplane:False')
Complete-QuickJobs; Clear-Recorded
foreach ($bad in 'true', 1, 'on', $null) {
    Send-Ui @{ type = 'quickAction'; action = 'airplane'; on = $bad }
    Check "avião: on inválido ($bad) é ignorado" $script:ran.Count 0
}
Send-Ui @{ type = 'quickAction'; action = 'airplane' }
Check 'avião: sem on é ignorado' $script:ran.Count 0
$script:QUICK_RUNNERS.airplane = { param([bool]$on) $script:ran.Add("airplane:$on"); New-DoneTask -2147467259 }
Send-Ui @{ type = 'quickAction'; action = 'airplane'; on = $true }
Complete-QuickJobs
Check 'avião: o Windows recusou: registra o código' ($script:logs | Where-Object { $_ -like 'Configurações rápidas (airplane): código *' }).Count 1
Install-Recorders; Clear-Recorded

# ---------- 6. Projetar a tela ----------
foreach ($mode in 'internal', 'clone', 'external') {
    Send-Ui @{ type = 'quickAction'; action = 'display'; mode = $mode }
    Check "projetar: $mode chama o executor" $script:ran.ToArray() @("display:$mode")
    Check "projetar ($mode): ocupado durante o pedido" (Get-DisplayState).busy $true
    Complete-QuickJobs; Clear-Recorded
}
Send-Ui @{ type = 'quickAction'; action = 'display'; mode = 'extend' }
Check 'projetar: modo que já é o atual não faz nada' $script:ran.Count 0
foreach ($bad in 'Extend', 'duplicate', 'second', '', 'extend; calc', '../x', $null) {
    Send-Ui @{ type = 'quickAction'; action = 'display'; mode = $bad }
    Check "projetar: modo fora da lista ('$bad') é ignorado" $script:ran.Count 0
}
$script:fakeDisplay = @{ mode = 'internal'; available = $false }
Send-Ui @{ type = 'quickAction'; action = 'display'; mode = 'clone' }
Check 'projetar: com uma tela só não faz nada' $script:ran.Count 0
$script:fakeDisplay = @{ mode = 'extend'; available = $true }
Send-Ui @{ type = 'quickAction'; action = 'display'; mode = 'clone' }
Send-Ui @{ type = 'quickAction'; action = 'display'; mode = 'internal' }
Check 'projetar: segundo pedido com o primeiro rodando é ignorado' $script:ran.ToArray() @('display:clone')
Complete-QuickJobs; Clear-Recorded
Send-Ui @{ type = 'quickAction'; action = 'desligar'; on = $true }
Send-Ui @{ type = 'quickAction'; action = 'Airplane'; on = $true }
Send-Ui @{ type = 'quickAction'; action = 'shutdown'; mode = 'internal' }
Send-Ui @{ type = 'quickAction' }
Check 'ação desconhecida (ou com maiúscula diferente) é ignorada' $script:ran.Count 0
Check 'e não deixa pedido pendente' $script:quickJobs.Count 0

# ---------- 7. Hotspot ----------
Send-Ui @{ type = 'quickAction'; action = 'hotspot'; on = $true }
Check 'hotspot: ligar chama o executor' $script:ran.ToArray() @('hotspot:True')
$h = Get-HotspotState
Check 'hotspot: durante o pedido: ligado e ocupado' "$($h.on) $($h.busy)" 'True True'
Complete-QuickJobs
Check 'hotspot: deu certo, nada no log e sem motivo' "$($script:logs.Count) [$((Get-HotspotState).reason)]" '0 []'
Clear-Recorded
foreach ($case in @(@('WiFiDeviceOff', 'wifiOff'), @('NetworkLimitedConnectivity', 'noInternet'), @('EntitlementCheckFailure', 'failed'))) {
    $status = $case[0]
    $script:QUICK_RUNNERS.hotspot = { param([bool]$on) $script:ran.Add("hotspot:$on"); New-DoneTask ([pscustomobject]@{ Status = $status }) }.GetNewClosure()
    Send-Ui @{ type = 'quickAction'; action = 'hotspot'; on = $true }
    Complete-QuickJobs
    $h = Get-HotspotState
    Check "hotspot: falha $status -> motivo $($case[1]), desligado, livre" "$($h.reason) $($h.on) $($h.busy)" "$($case[1]) False False"
    Check "hotspot: falha $status vai para o log" (@($script:logs | Where-Object { $_ -eq "Configurações rápidas (hotspot): $status" })).Count 1
    Clear-Recorded
}
$script:hotspotFailure = @{ reason = 'wifiOff'; at = [DateTime]::UtcNow.AddMilliseconds(-($HOTSPOT_FAIL_MS + 500)) }
Check 'hotspot: o motivo da falha some depois de um tempo' "[$((Get-HotspotState).reason)]" '[]'
$script:QUICK_RUNNERS.hotspot = { param([bool]$on) throw 'sem gerenciador' }
Send-Ui @{ type = 'quickAction'; action = 'hotspot'; on = $true }
Check 'hotspot: executor que lança erro: motivo failed e nada pendente' "$((Get-HotspotState).reason) $($script:quickJobs.Count)" 'failed 0'
Check 'hotspot: o erro vai para o log' (@($script:logs | Where-Object { $_ -like 'Configurações rápidas (hotspot): *' })).Count 1
Install-Recorders; Clear-Recorded
Send-Ui @{ type = 'quickAction'; action = 'hotspot'; on = 'sim' }
Check 'hotspot: on inválido é ignorado' $script:ran.Count 0
$script:hotspotFailure = @{ reason = 'failed'; at = [DateTime]::UtcNow }
Send-Ui @{ type = 'quickAction'; action = 'hotspot'; on = $false }
Check 'hotspot: um novo pedido apaga a falha antiga' ($null -eq $script:hotspotFailure) $true
Complete-QuickJobs; Clear-Recorded
$script:fakeFound = @{ manager = (New-FakeManager 'On' 1 8); reason = $null; fallback = $false }
$script:hotspotFailure = @{ reason = 'failed'; at = [DateTime]::UtcNow }
Check 'hotspot ligado: a falha antiga não aparece' "[$((Get-HotspotState).reason)]" '[]'
$script:hotspotFailure = $null

# ---------- 8. Pedido que não termina ----------
$never = New-Object 'System.Threading.Tasks.TaskCompletionSource[int]'
$script:QUICK_RUNNERS.display = { param([string]$mode) $never.Task }.GetNewClosure()
Send-Ui @{ type = 'quickAction'; action = 'display'; mode = 'clone' }
Complete-QuickJobs
Check 'pedido que ainda roda continua esperado' $script:quickJobs.ContainsKey('display') $true
$script:quickJobs['display'].at = [DateTime]::UtcNow.AddMilliseconds(-($QUICK_TIMEOUT_MS['display'] + 100))
Complete-QuickJobs
Check 'pedido que passou do tempo deixa de ser esperado' $script:quickJobs.Count 0
Check 'e o log diz que passou do tempo' (@($script:logs | Where-Object { $_ -eq 'Configurações rápidas (display): passou do tempo' })).Count 1
$script:QUICK_RUNNERS.display = { param([string]$mode) $faulted = New-Object 'System.Threading.Tasks.TaskCompletionSource[int]'; $faulted.SetException([InvalidOperationException]'boom'); $faulted.Task }
Send-Ui @{ type = 'quickAction'; action = 'display'; mode = 'clone' }
Complete-QuickJobs
Check 'tarefa com erro: sai da lista e registra a mensagem' "$($script:quickJobs.Count) $((@($script:logs | Where-Object { $_ -eq 'Configurações rápidas (display): boom' })).Count)" '0 1'
Install-Recorders; Clear-Recorded

# ---------- 9. Vigia e envio ----------
Check 'timer de leitura é de 3 s' $quickTimer.Interval.TotalMilliseconds 3000
Check 'sem vigia ligado, o timer está parado' $quickTimer.IsEnabled $false
Send-Ui @{ type = 'quickWatch'; on = $true }
Check 'quickWatch on: manda o estado na hora (1 mensagem quick)' (Get-Sent 'quick').Count 1
Check 'quickWatch on: liga o timer' $quickTimer.IsEnabled $true
Send-Quick
Check 'estado igual não manda de novo' (Get-Sent 'quick').Count 1
$script:fakeDisplay = @{ mode = 'clone'; available = $true }
Send-Quick
Check 'estado que mudou manda' (Get-Sent 'quick').Count 2
Send-Quick -Force
Check '-Force manda mesmo igual' (Get-Sent 'quick').Count 3
$last = (Get-Sent 'quick')[-1]
Check 'mensagem quick: chaves do contrato' (($last.PSObject.Properties.Name) -join ',') 'type,airplane,hotspot,display'
Check 'mensagem quick: airplane' (($last.airplane.PSObject.Properties.Name) -join ',') 'available,on'
Check 'mensagem quick: hotspot' (($last.hotspot.PSObject.Properties.Name) -join ',') 'available,on,busy,reason,ssid,clients,max'
Check 'mensagem quick: display' (($last.display.PSObject.Properties.Name) -join ',') 'available,mode,busy'
Clear-Recorded
Send-Ui @{ type = 'quickAction'; action = 'airplane'; on = $true }
Check 'pedido com o vigia ligado já avisa a interface (ocupado)' (Get-Sent 'quick').Count 1
Complete-QuickJobs
Check 'pedido que terminou avisa de novo' (Get-Sent 'quick').Count 2
$script:QUICK_RUNNERS.display = { param([string]$mode) $never.Task }.GetNewClosure()
$before = (Get-Sent 'quick').Count
Send-Ui @{ type = 'quickAction'; action = 'display'; mode = 'internal' }
$afterRequest = (Get-Sent 'quick').Count
1..5 | ForEach-Object { Complete-QuickJobs }
Check 'pedido ainda rodando: o poll não manda nada a cada volta' ((Get-Sent 'quick').Count) $afterRequest
Check 'o pedido avisou a interface uma vez ao começar' ($afterRequest - $before) 1
$script:quickJobs['display'].at = [DateTime]::UtcNow.AddMilliseconds(-($QUICK_TIMEOUT_MS['display'] + 100))
Complete-QuickJobs
Check 'ao terminar (passou do tempo) avisa uma vez' ((Get-Sent 'quick').Count) ($afterRequest + 1)
Install-Recorders
Check 'timer de relê (depois da ação) ligado' $quickSoon.IsEnabled $true
Send-Ui @{ type = 'quickWatch'; on = $false }
Check 'quickWatch off: para o timer e o relê' "$($quickTimer.IsEnabled) $($quickSoon.IsEnabled)" 'False False'
Clear-Recorded
Complete-QuickJobs; Send-Ui @{ type = 'quickAction'; action = 'airplane'; on = $false }; Complete-QuickJobs
Check 'com o vigia desligado nada é mandado à interface' (Get-Sent 'quick').Count 0
Check 'poll das ações parou quando não sobrou pedido' $quickPoll.IsEnabled $false
Send-Ui @{ type = 'quickWatch'; on = $true }
Check 'ligar o vigia de novo manda de novo (assinatura zerada)' (Get-Sent 'quick').Count 1
Check '$win fechado para os timers' (& {
    $quickPoll.Start(); $quickSoon.Start()
    & $script:closedBlock
    "$($quickTimer.IsEnabled) $($quickSoon.IsEnabled) $($quickPoll.IsEnabled)"
}) 'False False False'
Check 'o módulo registrou o Add_Closed na janela' ($null -ne $script:closedBlock) $true
Clear-Recorded

# ---------- 10. Senha do hotspot ----------
Send-Ui @{ type = 'hotspotPassword' }
Check 'senha: o executor foi chamado' $script:ran.ToArray() @('password')
$pw = (Get-Sent 'hotspotPassword')
Check 'senha: uma mensagem hotspotPassword com o valor' "$($pw.Count) $($pw[0].value)" '1 SENHA-FALSA-9999'
$script:QUICK_RUNNERS.password = { $null }
Clear-Recorded
Send-Ui @{ type = 'hotspotPassword' }
Check 'senha indisponível: value vazio (null)' "$((Get-Sent 'hotspotPassword').Count) $($null -eq (Get-Sent 'hotspotPassword')[0].value)" '1 True'
$script:QUICK_RUNNERS.password = { throw 'SENHA-FALSA-9999 apareceu na exceção' }
Clear-Recorded
Send-Ui @{ type = 'hotspotPassword' }
Check 'senha com erro: value vazio e o log não repete o erro' "$($null -eq (Get-Sent 'hotspotPassword')[0].value) $(($script:logs -join '|').Contains('SENHA-FALSA-9999'))" 'True False'
Install-Recorders; Clear-Recorded

# A senha nunca viaja no estado nem no log: roda um ciclo inteiro com um gerenciador que tem senha
$script:fakeFound = @{ manager = (New-FakeManager 'On' 3 8 'REDE-DO-TESTE' 'SENHA-FALSA-9999'); reason = $null; fallback = $false }
Send-Ui @{ type = 'quickWatch'; on = $true }
Send-Ui @{ type = 'quickAction'; action = 'hotspot'; on = $false }
Complete-QuickJobs
Send-Quick -Force
Check 'a senha do hotspot não está em nenhuma mensagem quick' (($script:sentJson -join '|').Contains('SENHA-FALSA-9999')) $false
Check 'a senha do hotspot não está no log' (($script:logs -join '|').Contains('SENHA-FALSA-9999')) $false
Check 'o nome da rede está no estado' (($script:sentJson -join '|').Contains('REDE-DO-TESTE')) $true
Send-Ui @{ type = 'quickWatch'; on = $false }
Check 'quick-settings.ps1 só lê a senha numa linha (a função da senha)' ([regex]::Matches([IO.File]::ReadAllText($qsPath), '\.Passphrase').Count) 1

# ---------- 11. Leitura de verdade (só leitura), num powershell.exe separado com os tipos do host ----------
$child = Join-Path ([IO.Path]::GetTempPath()) ('notch-config-rapidas-' + [guid]::NewGuid().ToString('n').Substring(0, 8) + '.ps1')
try {
    [IO.File]::WriteAllText($child, @'
param([string]$HostDir)
$ErrorActionPreference = 'Stop'
$script:logged = New-Object System.Collections.Generic.List[string]
function Write-NotchLog($m) { $script:logged.Add([string]$m) }
function Send-ToUi($o) { }
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path $HostDir 'native.cs')))
. (Join-Path $HostDir 'cs-bundle.ps1')
'bundled=' + ($script:csBundled -contains 'quick-settings.cs')
'types=' + [bool]('Notch2.Quick.Airplane' -as [type]) + ',' + [bool]('Notch2.Quick.Display' -as [type])
$air = [int][Notch2.Quick.Airplane]::Get()
'airplane=' + $air
$d = [Notch2.Quick.Display]::Read()
'display-error=' + $d.Error
'display-screens=' + $d.Screens
'display-mode=' + $d.Mode
'display-available=' + $d.Available
. (Join-Path $HostDir 'quick-settings.ps1')
$q = Get-QuickState
'quick-keys=' + (($q.Keys) -join ',')
'hotspot-keys=' + (($q.hotspot.Keys) -join ',')
'hotspot-available=' + $q.hotspot.available
'hotspot-on=' + $q.hotspot.on
'hotspot-reason=' + $q.hotspot.reason
'hotspot-max=' + $q.hotspot.max
$json = ConvertTo-Json -InputObject $q -Compress -Depth 5
'json-tem-senha=' + ($json -match 'assphrase|senha')
'logs=' + $script:logged.Count
foreach ($l in $script:logged) { 'log=' + $l }
'@, (New-Object System.Text.UTF8Encoding($true)))
    $out = @(& "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $child -HostDir $HOST_DIR 2>&1 | ForEach-Object { [string]$_ })
    function Get-Out([string]$key) { ($out | Where-Object { $_ -like "$key=*" } | Select-Object -First 1) -replace "^$key=", '' }
    Check 'real: o quick-settings.cs entrou na compilação junta' (Get-Out 'bundled') 'True'
    Check 'real: tipos Airplane e Display existem' (Get-Out 'types') 'True,True'
    Check 'real: Airplane.Get responde 0, 1 ou -1 (só leitura)' ((Get-Out 'airplane') -in '-1', '0', '1') $true
    Check 'real: Display.Read sem erro' (Get-Out 'display-error') '0'
    Check 'real: pelo menos uma tela ligada' ([int](Get-Out 'display-screens') -ge 1) $true
    Check 'real: modo é um dos 4' ((Get-Out 'display-mode') -in 'internal', 'clone', 'extend', 'external') $true
    Check 'real: Available bate com 2+ telas' ((Get-Out 'display-available') -eq [string]([int](Get-Out 'display-screens') -ge 2)) $true
    Check 'real: Get-QuickState tem as 4 chaves' (Get-Out 'quick-keys') 'type,airplane,hotspot,display'
    Check 'real: hotspot tem as 7 chaves' (Get-Out 'hotspot-keys') 'available,on,busy,reason,ssid,clients,max'
    Check 'real: hotspot disponível ou com motivo' (((Get-Out 'hotspot-available') -eq 'True') -or ((Get-Out 'hotspot-reason') -in 'noInternet', 'policy', 'hardware', 'failed')) $true
    Check 'real: hotspot disponível diz o máximo de conectados' (((Get-Out 'hotspot-available') -ne 'True') -or ([int](Get-Out 'hotspot-max') -gt 0)) $true
    Check 'real: o estado não tem senha' (Get-Out 'json-tem-senha') 'False'
    Check 'real: nenhum erro no log da leitura' (Get-Out 'logs') '0'
    foreach ($line in ($out | Where-Object { $_ -like 'log=*' })) { Write-Host "      $line" }
} finally { Remove-Item $child -Force -ErrorAction SilentlyContinue }

if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo." -ForegroundColor Green
exit 0
