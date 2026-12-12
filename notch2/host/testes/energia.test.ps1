# Teste da Energia (menu do ⊞): comando de cada ação, ação desconhecida, execução com executores trocados por gravadores
# (nunca desliga, reinicia, suspende nem sai de verdade; nenhum shutdown.exe é iniciado) e o desvio do 'launch' em device.ps1.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\energia.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:logs = New-Object System.Collections.Generic.List[string]
$script:ran = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog([string]$m) { $script:logs.Add($m) }

# Trecho de energia do device.ps1 (carregar o arquivo inteiro abriria áudio, WMI e timers): só as funções e as variáveis dele
$devPath = Join-Path $HOST_DIR 'device.ps1'
$ast = [Management.Automation.Language.Parser]::ParseFile($devPath, [ref]$null, [ref]$null)
$wanted = $ast.FindAll({ param($n)
    ($n -is [Management.Automation.Language.FunctionDefinitionAst] -and @('Get-PowerCommand', 'Invoke-PowerAction') -contains $n.Name) -or
    ($n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Parent -is [Management.Automation.Language.StatementBlockAst] -eq $false -and $n.Left.Extent.Text -match '^\$(script:)?(POWER_ACTIONS|POWER_RUNNER|SLEEP_RUNNER)$')
}, $true)
if (@($wanted).Count -ne 5) { throw "Trecho de energia não achado em device.ps1 (veio $(@($wanted).Count) de 5)" }
foreach ($n in $wanted) { . ([scriptblock]::Create($n.Extent.Text)) }
$before = @(Get-Process -Name shutdown -ErrorAction SilentlyContinue).Count

# ---------- 1. Comando de cada ação ----------
Check 'POWER_ACTIONS' $POWER_ACTIONS @('sleep', 'restart', 'shutdown', 'signout')
Check 'sleep: pela API (suspend)' (Get-PowerCommand 'sleep') 'suspend'
$r = Get-PowerCommand 'restart';  Check 'restart: shutdown /r /t 0, sem /f' "$($r.File) $($r.Args)" 'shutdown.exe /r /t 0'
$r = Get-PowerCommand 'shutdown'; Check 'shutdown: shutdown /s /t 0, completo' "$($r.File) $($r.Args)" 'shutdown.exe /s /t 0'
$r = Get-PowerCommand 'signout';  Check 'signout: shutdown /l' "$($r.File) $($r.Args)" 'shutdown.exe /l'
foreach ($bad in 'hibernate', 'Restart', 'SHUTDOWN', '', 'lock', 'format', 'devmgmt') { Check "'$bad' é desconhecida" ($null -eq (Get-PowerCommand $bad)) $true }

# ---------- 2. Invoke-PowerAction com gravadores (nada roda de verdade) ----------
$script:POWER_RUNNER = { param($file, $arguments) $script:ran.Add("proc:$file $arguments") }
$script:SLEEP_RUNNER = { $script:ran.Add('suspend') }
foreach ($a in 'sleep', 'restart', 'shutdown', 'signout') { [void](Invoke-PowerAction $a) }
Check 'executores chamados na ordem' $script:ran.ToArray() @('suspend', 'proc:shutdown.exe /r /t 0', 'proc:shutdown.exe /s /t 0', 'proc:shutdown.exe /l')
Check 'log "Energia: <ação> (menu)"' $script:logs.ToArray() @('Energia: sleep (menu)', 'Energia: restart (menu)', 'Energia: shutdown (menu)', 'Energia: signout (menu)')
$script:ran.Clear(); $script:logs.Clear()
[void](Invoke-PowerAction 'shutdown' 'celular')
Check 'origem celular (contagem do remote.ps1): mesmo comando, o log diz "(celular)"' (($script:ran.ToArray() -join ';') + '|' + ($script:logs.ToArray() -join ';')) 'proc:shutdown.exe /s /t 0|Energia: shutdown (celular)'
$script:ran.Clear(); $script:logs.Clear()
Check 'ação desconhecida devolve falso' (Invoke-PowerAction 'hibernate') $false
Check 'ação desconhecida não executa nem loga' (($script:ran.Count + $script:logs.Count)) 0
$script:POWER_RUNNER = { throw 'falhou' }
Check 'executor que falha: devolve falso e loga' ((Invoke-PowerAction 'restart')) $false
Check 'log do erro' ($script:logs[-1].StartsWith('Energia restart')) $true
Check 'nenhum shutdown.exe iniciado pelo teste' (@(Get-Process -Name shutdown -ErrorAction SilentlyContinue).Count) $before

# ---------- 3. device.ps1: parser, $LAUNCH e o desvio do launch ----------
$errs = $null
[void][Management.Automation.Language.Parser]::ParseFile($devPath, [ref]$null, [ref]$errs)
Check 'device.ps1 sem erro de parser' $errs.Count 0
$devText = [IO.File]::ReadAllText($devPath)
$lm = [regex]::Match($devText, '(?s)\$LAUNCH\s*=\s*@\{(.*?)\r?\n\}')
$launch = @{}
foreach ($m in [regex]::Matches($lm.Groups[1].Value, "(?m)^\s*(\w+)\s*=\s*'([^']*)'")) { $launch[$m.Groups[1].Value] = $m.Groups[2].Value }
Check 'LAUNCH: devmgmt' $launch['devmgmt'] 'devmgmt.msc'
Check 'LAUNCH: terminal' $launch['terminal'] 'wt.exe'
Check 'LAUNCH: o que já existia continua (settings, taskmgr)' "$($launch['settings']) $($launch['taskmgr'])" 'ms-settings: taskmgr.exe'
foreach ($a in $POWER_ACTIONS) { Check "LAUNCH não tem '$a' (energia só pelo desvio)" $launch.ContainsKey($a) $false }
Check "'launch' desvia a energia antes do LAUNCH" ($devText.IndexOf('Invoke-PowerAction') -lt $devText.IndexOf('$LAUNCH[[string]$msg.target]')) $true
Check 'device.ps1 tem BOM UTF-8' ([IO.File]::ReadAllBytes($devPath)[0..2] -join ',') '239,187,191'

if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo." -ForegroundColor Green
