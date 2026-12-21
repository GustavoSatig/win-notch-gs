# Teste do tailscale.ps1 (ligar e desligar o Tailscale pelo notch) com uma CLI falsa: nunca roda "tailscale up" nem "down" de verdade.
# Confere: linhas de comando exatamente as da lista, estados, outro usuário, tempo esgotado, um comando por vez, "up" recusado,
# nada da saída da CLI (IP, e-mail, nome da máquina) na interface nem no log, sem o exe = sem capacidade.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\tailscale.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
Add-Type -AssemblyName WindowsBase, PresentationCore, PresentationFramework
$DATA = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ("notch-tailscale-teste-" + [guid]::NewGuid().ToString('N').Substring(0, 8)))).FullName
$script:uiReady = $true
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:sentJson = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg) }
function Send-ToUi($obj) { $j = ($obj | ConvertTo-Json -Compress -Depth 6); $script:sentJson.Add($j); $script:sent.Add(($j | ConvertFrom-Json)) }
$script:caps = @{ tailscale = $true }
function Test-Capability([string]$name) { [bool]$script:caps[$name] }
$script:phoneRunning = $true
$script:phoneRequests = New-Object System.Collections.Generic.List[string]
function Test-PhoneRunning { $script:phoneRunning }
function Send-PhoneRequest($request) { $script:phoneRequests.Add([string]$request.action) }
. (Join-Path $HOST_DIR 'tailscale.ps1')
$TS_TIMEOUT_MS = 80   # nos testes o tempo esgotado é curto

# ----- CLI falsa -----
$SENT_IP = '100.101.102.103'; $SENT_MAIL = 'sentinela@exemplo.invalid'; $SENT_HOST = 'SENTINELA-PC'; $SENT_DNS = 'sentinela-pc.tail1234.ts.net'
function New-StatusJson([string]$backend) { "{`"Version`":`"1.80.0`",`"BackendState`":`"$backend`",`"Self`":{`"HostName`":`"$SENT_HOST`",`"DNSName`":`"$SENT_DNS.`",`"TailscaleIPs`":[`"$SENT_IP`"]},`"User`":{`"1`":{`"LoginName`":`"$SENT_MAIL`"}}}" }
$script:calls = New-Object System.Collections.Generic.List[string]
$script:kills = 0
$script:fake = @{}   # 'status' / 'set' / 'up' / 'down' -> @{ exitCode; stdout; stderr } ou @{ hang = $true }
$script:TS_RUNNER = {
    param([string]$exe, [string[]]$cmdArgs)
    $script:calls.Add(($cmdArgs -join ' '))
    $r = $script:fake[$cmdArgs[0]]
    if (-not $r) { $r = @{ exitCode = 0; stdout = ''; stderr = '' } }
    $hang = [bool]$r.hang
    @{
        Poll = { if ($hang) { return $null }; @{ exitCode = $r.exitCode; stdout = [string]$r.stdout; stderr = [string]$r.stderr } }.GetNewClosure()
        Kill = { $script:kills++ }
    }
}
function Reset-Fake {
    $script:calls.Clear(); $script:kills = 0; $script:logLines.Clear(); $script:sentJson.Clear(); $script:sent.Clear(); $script:phoneRequests.Clear()
    $script:fake = @{ status = @{ exitCode = 0; stdout = (New-StatusJson 'Stopped'); stderr = '' } }
    $script:tsState = 'error'; $script:tsReason = $null; $script:tsStateSeen = ''; $script:tsLastJson = ''
    $script:tsPlan = @(); $script:tsJob = $null; $script:tsFailReason = $null; $script:tsPlanOn = $null
    $script:tsLastRead = [DateTime]::MinValue; $script:tsFastUntil = [DateTime]::MinValue
}
# Acompanha os passos como o timer de 200 ms faria
function Pump([int]$max = 40) { $n = 0; while ($script:tsJob -and $n -lt $max) { Start-Sleep -Milliseconds 5; Step-Tailscale; $n++ } }
function Last-Ts { $m = @($script:sent | Where-Object { $_.type -eq 'tailscale' }); $m[$m.Count - 1] }
function Set-Msg([bool]$on, $extra = @{}) { $m = @{ type = 'tailscaleSet'; on = $on } + $extra; [pscustomobject]$m }

# ----- 1. achar o exe e a capacidade -----
$tmp = Join-Path $DATA 'path'; $null = New-Item -ItemType Directory -Force -Path $tmp
$oldPath = $env:PATH; $oldPf = $env:ProgramFiles
try {
    $env:PATH = $tmp; $env:ProgramFiles = Join-Path $DATA 'vazio'
    Check 'sem exe: não acha' (Find-TailscaleExe) $null
    Check 'sem exe: capacidade falsa' (Test-TailscaleAvailable) $false
    [IO.File]::WriteAllText((Join-Path $tmp 'tailscale.exe'), '')
    Check 'exe no PATH: acha' (Find-TailscaleExe) (Join-Path $tmp 'tailscale.exe')
    Remove-Item (Join-Path $tmp 'tailscale.exe')
    $pf = Join-Path $env:ProgramFiles 'Tailscale'; $null = New-Item -ItemType Directory -Force -Path $pf; [IO.File]::WriteAllText((Join-Path $pf 'tailscale.exe'), '')
    Check 'exe na pasta padrão: acha' (Find-TailscaleExe) (Join-Path $pf 'tailscale.exe')
} finally { $env:PATH = $oldPath; $env:ProgramFiles = $oldPf }
# daqui em diante o exe é "achado" (a CLI é falsa)
function Find-TailscaleExe { 'C:\falso\tailscale.exe' }

# ----- 2. estado só pelo BackendState -----
foreach ($pair in @(@('Running', 'running'), @('Stopped', 'stopped'), @('NeedsLogin', 'needsLogin'), @('NeedsMachineAuth', 'needsLogin'), @('Starting', 'starting'), @('NoState', 'error'), @('Coisa', 'error'))) {
    Check "estado: $($pair[0])" (ConvertTo-TailscaleState (New-StatusJson $pair[0])) $pair[1]
}
Check 'estado: texto que não é JSON = error' (ConvertTo-TailscaleState 'lixo') 'error'
Check 'estado: vazio = error' (ConvertTo-TailscaleState '') 'error'
Check 'motivo: outro usuário' (ConvertTo-TailscaleReason @{ stderr = 'Tailscale is already in use by another user' }) 'otherUser'
Check 'motivo: tempo esgotado' (ConvertTo-TailscaleReason @{ timedOut = $true }) 'timeout'
Check 'motivo: qualquer outro erro' (ConvertTo-TailscaleReason @{ stderr = 'qualquer coisa' }) 'failed'

# ----- 3. lista de comandos fixa -----
Check 'comandos permitidos' (($TS_ARGS.Keys | Sort-Object | ForEach-Object { "$_=" + ($TS_ARGS[$_] -join ' ') }) -join ';') 'down=down;prefs=set --accept-dns=false;status=status --json;up=up'
$code = (Get-Content -LiteralPath (Join-Path $HOST_DIR 'tailscale.ps1') -Encoding UTF8 | Where-Object { $_.Trim() -notmatch '^#' } | ForEach-Object { ($_ -split '\s#\s')[0] }) -join "`n"
Check 'código sem exit-node, advertise, funnel, serve, reset, accept-routes, hostname, shell' ([regex]::IsMatch($code, 'exit-node|advertise|funnel|\bserve\b|--reset|accept-routes|--hostname|cmd\.exe|Invoke-Expression|\biex\b|UseShellExecute\s*=\s*\$true')) $false

# ----- 4. watch: lê o status e manda o estado -----
Reset-Fake; $script:fake.status.stdout = New-StatusJson 'Running'
Invoke-TailscaleAction ([pscustomobject]@{ type = 'tailscaleWatch'; on = $true })
Pump
Check 'watch: um comando, status --json' ($script:calls -join '|') 'status --json'
Check 'watch: estado running' @((Last-Ts).available, (Last-Ts).state, ($null -eq (Last-Ts).reason)) @($true, 'running', $true)
Invoke-TailscaleAction ([pscustomobject]@{ type = 'tailscaleWatch'; on = $false })
Check 'watch desligado: timer parado' $script:tsWatchTimer.IsEnabled $false
$before = $script:sent.Count
Send-Tailscale
Check 'sem mudança: não manda de novo' $script:sent.Count $before

# ----- 5. ligar quando está parado -----
Reset-Fake
$script:fake.status = @{ exitCode = 0; stdout = (New-StatusJson 'Stopped'); stderr = '' }
Invoke-TailscaleAction (Set-Msg $true)
Check 'ligar: ocupado enquanto roda' (Last-Ts).state 'busy'
$script:fake.status = @{ exitCode = 0; stdout = (New-StatusJson 'Running'); stderr = '' }   # depois do up o status já vem ligado
Pump
Check 'ligar: comandos, na ordem' ($script:calls -join '|') 'status --json|set --accept-dns=false|up|status --json'
Check 'ligar: estado running' (Last-Ts).state 'running'
Check 'ligar: ponte avisada para reler' ($script:phoneRequests -join ',') 'tailscale-refresh'
Check 'ligar: log' (($script:logLines | Where-Object { $_ -match '^Tailscale: (ligar|estado)' }) -join '|') 'Tailscale: ligar (notch)|Tailscale: estado running'
Check 'ligar: leitura rápida (1 s) por até 10 s' (($script:tsFastUntil - [DateTime]::UtcNow).TotalSeconds -gt 5) $true

# ----- 6. ligar já ligado / sem login -----
Reset-Fake; $script:fake.status.stdout = New-StatusJson 'Running'
Invoke-TailscaleAction (Set-Msg $true); Pump
Check 'ligar com o Tailscale ligado: só confere' ($script:calls -join '|') 'status --json'
Check 'ligar com o Tailscale ligado: running' (Last-Ts).state 'running'
Reset-Fake; $script:fake.status.stdout = New-StatusJson 'NeedsLogin'
Invoke-TailscaleAction (Set-Msg $true); Pump
Check 'sem login: não roda set nem up' ($script:calls -join '|') 'status --json'
Check 'sem login: needsLogin' (Last-Ts).state 'needsLogin'

# ----- 7. desligar -----
Reset-Fake; $script:fake.status.stdout = New-StatusJson 'Stopped'
Invoke-TailscaleAction (Set-Msg $false); Pump
Check 'desligar: down e status' ($script:calls -join '|') 'down|status --json'
Check 'desligar: estado stopped' (Last-Ts).state 'stopped'
Check 'desligar: log' (($script:logLines | Where-Object { $_ -match 'desligar' }) -join '|') 'Tailscale: desligar (notch)'

# ----- 8. origem e espera (pedido do celular) -----
Reset-Fake
Invoke-TailscaleAction (Set-Msg $false @{ origin = 'celular'; delayMs = 1500 })
Check 'com espera: nada roda na hora' $script:calls.Count 0
Check 'com espera: timer armado de 1,5 s' @($script:tsDelayTimer.IsEnabled, $script:tsDelayTimer.Interval.TotalMilliseconds) @($true, 1500)
Start-TailscaleSet $script:tsDelayOn $script:tsDelayOrigin; Pump   # o que o timer faz ao disparar
Check 'com espera: roda o down depois' ($script:calls -join '|') 'down|status --json'
Check 'com espera: log com a origem' (($script:logLines | Where-Object { $_ -match 'desligar' }) -join '|') 'Tailscale: desligar (celular)'
Reset-Fake
Invoke-TailscaleAction (Set-Msg $false @{ origin = 'Origem Ruim!'; delayMs = 99999 })
Check 'espera maior que o limite vira 3 s' $script:tsDelayTimer.Interval.TotalMilliseconds 3000
$script:tsDelayTimer.Stop()
Start-TailscaleSet $script:tsDelayOn $script:tsDelayOrigin; Pump
Check 'origem fora do padrão vira notch' (($script:logLines | Where-Object { $_ -match 'desligar' }) -join '|') 'Tailscale: desligar (notch)'
Reset-Fake
Invoke-TailscaleAction ([pscustomobject]@{ type = 'tailscaleSet'; on = 'sim' })
Invoke-TailscaleAction ([pscustomobject]@{ type = 'tailscaleSet' })
Check 'on que não é booleano: ignorado' $script:calls.Count 0

# ----- 9. outro usuário do Windows -----
Reset-Fake; $script:fake.status.stdout = New-StatusJson 'Stopped'
$script:fake.up = @{ exitCode = 1; stdout = ''; stderr = 'Tailscale is already in use by another user' }
Invoke-TailscaleAction (Set-Msg $true); Pump
Check 'outro usuário: reason otherUser' @((Last-Ts).state, (Last-Ts).reason) @('stopped', 'otherUser')

# ----- 10. "up" recusado por flags -----
Reset-Fake; $script:fake.status.stdout = New-StatusJson 'Stopped'
$script:fake.up = @{ exitCode = 1; stdout = ''; stderr = 'Error: changing settings via ''tailscale up'' requires mentioning all non-default flags' }
Invoke-TailscaleAction (Set-Msg $true); Pump
Check 'up recusado: log' (($script:logLines | Where-Object { $_ -match 'recusado' }) -join '|') 'Tailscale: up recusado (flags)'
Check 'up recusado: reason failed' (Last-Ts).reason 'failed'

# ----- 11. set falha -----
Reset-Fake; $script:fake.status.stdout = New-StatusJson 'Stopped'
$script:fake.set = @{ exitCode = 1; stdout = ''; stderr = 'erro qualquer' }
Invoke-TailscaleAction (Set-Msg $true); Pump
Check 'set falhou: não roda up' ($script:calls -join '|') 'status --json|set --accept-dns=false|status --json'
Check 'set falhou: reason failed' (Last-Ts).reason 'failed'

# ----- 12. tempo esgotado: encerra só a CLI -----
Reset-Fake
$script:fake.status = @{ hang = $true }
Invoke-TailscaleAction (Set-Msg $true)
Start-Sleep -Milliseconds ($TS_TIMEOUT_MS + 40)
$script:fake.status = @{ exitCode = 0; stdout = (New-StatusJson 'Stopped'); stderr = '' }
Pump 5
Check 'tempo esgotado: matou a CLI uma vez' $script:kills 1
Check 'tempo esgotado: error + timeout' @((Last-Ts).state, (Last-Ts).reason) @('error', 'timeout')
Check 'tempo esgotado: libera para o próximo pedido' ($null -eq $script:tsJob -and $script:tsPlan.Count -eq 0) $true

# ----- 13. um comando por vez -----
Reset-Fake
$script:fake.status = @{ hang = $true }
Invoke-TailscaleAction (Set-Msg $true)
Invoke-TailscaleAction (Set-Msg $false)
Invoke-TailscaleAction (Set-Msg $true)
Check 'um por vez: só o primeiro rodou' ($script:calls -join '|') 'status --json'
$script:fake.status = @{ exitCode = 0; stdout = (New-StatusJson 'Running'); stderr = '' }
$script:tsJob = $null; $script:tsPlan = @()   # solta o que ficou pendurado

# ----- 14. sem o exe -----
Reset-Fake; $script:caps.tailscale = $false
Invoke-TailscaleAction (Set-Msg $true)
Check 'sem a capacidade: nada roda' $script:calls.Count 0
Check 'sem a capacidade: mensagem available false' ((Get-TailscaleMessage).available) $false
$script:caps.tailscale = $true

# ----- 14b. antes da 1ª leitura: "Lendo…" (available false), nunca "Sem resposta" -----
Reset-Fake; $everRead = $script:tsEverRead; $script:tsEverRead = $false
Check 'antes de ler: available false' ((Get-TailscaleMessage).available) $false
$script:tsEverRead = $everRead
Check 'depois de ler: available true' ((Get-TailscaleMessage).available) $true

# ----- 15. a saída da CLI nunca aparece -----
$all = ($script:sentJson -join "`n") + "`n" + ($script:logLines -join "`n")
Reset-Fake; $script:fake.status.stdout = New-StatusJson 'Stopped'; $script:fake.up = @{ exitCode = 1; stdout = (New-StatusJson 'Running'); stderr = "$SENT_IP $SENT_MAIL $SENT_HOST" }
Invoke-TailscaleAction (Set-Msg $true); Pump
Invoke-TailscaleAction ([pscustomobject]@{ type = 'tailscaleWatch'; on = $true }); Pump
$all = ($script:sentJson -join "`n") + "`n" + ($script:logLines -join "`n") + "`n" + ($script:phoneRequests -join "`n")
foreach ($s in $SENT_IP, $SENT_MAIL, $SENT_HOST, $SENT_DNS) { Check "sentinela fora da interface, do log e dos pedidos: $s" ($all -match [regex]::Escape($s)) $false }

Stop-Tailscale
Remove-Item -Recurse -Force $DATA -ErrorAction SilentlyContinue
if ($script:failures -gt 0) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo" -ForegroundColor Green
