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
    ($n -is [Management.Automation.Language.FunctionDefinitionAst] -and @('Get-PowerCommand', 'Invoke-PowerAction', 'Get-PowerCaps', 'Test-PowerHibernate') -contains $n.Name) -or
    ($n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Parent -is [Management.Automation.Language.StatementBlockAst] -eq $false -and $n.Left.Extent.Text -match '^\$(script:)?(POWER_ACTIONS|POWER_RUNNER|SLEEP_RUNNER|HIBERNATE_RUNNER|SCREEN_OFF_RUNNER|POWER_CAPS_READER|powerCaps|powerCapsRead)$')
}, $true)
if (@($wanted).Count -ne 12) { throw "Trecho de energia não achado em device.ps1 (veio $(@($wanted).Count) de 12)" }
foreach ($n in $wanted) { . ([scriptblock]::Create($n.Extent.Text)) }
$before = @(Get-Process -Name shutdown -ErrorAction SilentlyContinue).Count

# ---------- 1. Comando de cada ação ----------
Check 'POWER_ACTIONS' $POWER_ACTIONS @('sleep', 'hibernate', 'restart', 'shutdown', 'signout')
Check 'hibernate: pela API (hibernate)' (Get-PowerCommand 'hibernate') 'hibernate'
Check 'sleep: pela API (suspend)' (Get-PowerCommand 'sleep') 'suspend'
$r = Get-PowerCommand 'restart';  Check 'restart: shutdown /r /t 0, sem /f' "$($r.File) $($r.Args)" 'shutdown.exe /r /t 0'
$r = Get-PowerCommand 'shutdown'; Check 'shutdown: shutdown /s /t 0, completo' "$($r.File) $($r.Args)" 'shutdown.exe /s /t 0'
$r = Get-PowerCommand 'signout';  Check 'signout: shutdown /l' "$($r.File) $($r.Args)" 'shutdown.exe /l'
foreach ($bad in 'Hibernate', 'Restart', 'SHUTDOWN', '', 'lock', 'format', 'devmgmt') { Check "'$bad' é desconhecida" ($null -eq (Get-PowerCommand $bad)) $true }

# ---------- 2. Invoke-PowerAction com gravadores (nada roda de verdade) ----------
$script:POWER_RUNNER = { param($file, $arguments) $script:ran.Add("proc:$file $arguments") }
$script:SLEEP_RUNNER = { $script:ran.Add('suspend') }
$script:HIBERNATE_RUNNER = { $script:ran.Add('hibernate'); $true }
$script:SCREEN_OFF_RUNNER = { $script:ran.Add('screenoff') }
# máquina com hibernação (como o ThinkPad: S0 Modern Standby, sem S3, com S4 e arquivo de hibernação)
$script:POWER_CAPS_READER = { @{ s3 = $false; s4 = $true; hiberFile = $true; aoac = $true } }
$script:powerCaps = $null; $script:powerCapsRead = $false
foreach ($a in 'sleep', 'hibernate', 'restart', 'shutdown', 'signout') { [void](Invoke-PowerAction $a) }
Check 'executores chamados na ordem' $script:ran.ToArray() @('suspend', 'hibernate', 'proc:shutdown.exe /r /t 0', 'proc:shutdown.exe /s /t 0', 'proc:shutdown.exe /l')
Check 'log "Energia: <ação> (menu)", com a leitura das capacidades uma vez (na primeira que precisa)' $script:logs.ToArray() @('Energia: sleep (menu)', 'Energia: S3=n S0=s S4=s', 'Energia: hibernate (menu)', 'Energia: restart (menu)', 'Energia: shutdown (menu)', 'Energia: signout (menu)')
Check 'Test-PowerHibernate com S4 e arquivo = verdadeiro' (Test-PowerHibernate) $true
$script:ran.Clear(); $script:logs.Clear()
[void](Invoke-PowerAction 'shutdown' 'celular')
Check 'origem celular (contagem do remote.ps1): mesmo comando, o log diz "(celular)"' (($script:ran.ToArray() -join ';') + '|' + ($script:logs.ToArray() -join ';')) 'proc:shutdown.exe /s /t 0|Energia: shutdown (celular)'
$script:ran.Clear(); $script:logs.Clear()
Check 'ação desconhecida devolve falso' (Invoke-PowerAction 'Hibernate') $false
Check 'ação desconhecida não executa nem loga' (($script:ran.Count + $script:logs.Count)) 0
# hibernar sem a capacidade (sem arquivo de hibernação, S4 desligado ou leitura que falhou): falso e nenhum executor chamado
foreach ($case in @(@{ s3 = $true; s4 = $true; hiberFile = $false; aoac = $false }, @{ s3 = $true; s4 = $false; hiberFile = $true; aoac = $false }, $null)) {
    $script:ran.Clear(); $script:logs.Clear()
    $caseCaps = $case; $script:POWER_CAPS_READER = { $caseCaps }.GetNewClosure(); $script:powerCaps = $null; $script:powerCapsRead = $false
    Check "hibernate sem a capacidade ($(if ($case) { "s4=$($case.s4) arquivo=$($case.hiberFile)" } else { 'leitura falhou' })): falso e nenhum executor" "$(Invoke-PowerAction 'hibernate' 'menu')/$($script:ran.Count)" 'False/0'
    Check 'hibernate recusada: o log diz o motivo' ($script:logs[-1]) 'Energia: hibernate recusada (menu): sem a capacidade'
}
$script:ran.Clear(); $script:logs.Clear()
# executor que o Windows recusa (devolve falso) = falso e log
$script:POWER_CAPS_READER = { @{ s3 = $false; s4 = $true; hiberFile = $true; aoac = $true } }; $script:powerCaps = $null; $script:powerCapsRead = $false
$script:HIBERNATE_RUNNER = { $false }
Check 'hibernar recusado pelo Windows: falso' (Invoke-PowerAction 'hibernate') $false
Check 'hibernar recusado: o log diz' ($script:logs[-1]) 'Energia: hibernate recusada pelo Windows'
$script:HIBERNATE_RUNNER = { $script:ran.Add('hibernate'); $true }
$script:POWER_RUNNER = { throw 'falhou' }
Check 'executor que falha: devolve falso e loga' ((Invoke-PowerAction 'restart')) $false
Check 'log do erro' ($script:logs[-1].StartsWith('Energia restart')) $true

# sleep real (SLEEP_RUNNER do device.ps1) com a tela apagada no lugar da API: só Modern Standby (AoAc sem S3) apaga a tela, sem chamar SetSuspendState
$sleepAst = $ast.FindAll({ param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$script:SLEEP_RUNNER' }, $true)[0]
. ([scriptblock]::Create($sleepAst.Extent.Text))
$script:ran.Clear(); $script:logs.Clear()
$script:SCREEN_OFF_RUNNER = { $script:ran.Add('screenoff') }
Check 'sleep em Modern Standby (AoAc, sem S3): apaga a tela' "$(& $script:SLEEP_RUNNER)/$($script:ran -join ',')" 'True/screenoff'
Check 'sleep em Modern Standby: o log diz' ($script:logs[-1]) 'Energia: sleep pela tela apagada (Modern Standby)'
Check 'nenhum shutdown.exe iniciado pelo teste' (@(Get-Process -Name shutdown -ErrorAction SilentlyContinue).Count) $before

# ---------- 2b. capacidades de energia: offsets da SYSTEM_POWER_CAPABILITIES (76 bytes) com buffer falso ----------
$readerAst = $ast.FindAll({ param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$script:POWER_CAPS_READER' }, $true)[0]
$readerText = $readerAst.Extent.Text
Check 'leitor de capacidades: 76 bytes, SystemS3=5, SystemS4=6, HiberFilePresent=8, AoAc=20 (winnt.h)' (($readerText -match 'byte\[\] 76') -and ($readerText -match '\$buf\[5\]') -and ($readerText -match '\$buf\[6\]') -and ($readerText -match '\$buf\[8\]') -and ($readerText -match '\$buf\[20\]')) $true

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

# Notch2.Power compilado num powershell.exe separado e lido de verdade (só leitura: GetPwrCapabilities não muda nada); confere o formato do leitor real
$addType = [regex]::Match($devText, "(?s)Add-Type -Namespace Notch2 -Name Power -MemberDefinition @'\r?\n(.*?)\r?\n'@").Groups[1].Value
Check 'Add-Type do Notch2.Power achado no device.ps1' ($addType -match 'GetPwrCapabilities') $true
$childFile = Join-Path ([IO.Path]::GetTempPath()) "energia-caps-$PID.ps1"
$sysCs = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'system.cs'))
[IO.File]::WriteAllText($childFile, @"
`$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
$sysCs
'@
Add-Type -Namespace Notch2 -Name Power -MemberDefinition @'
$addType
'@
$readerText
`$c = & `$script:POWER_CAPS_READER
if (`$null -eq `$c) { 'nulo'; exit 0 }
'{0},{1},{2},{3}' -f `$c.s3, `$c.s4, `$c.hiberFile, `$c.aoac
"@, (New-Object Text.UTF8Encoding $true))
try {
    $out = (& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $childFile 2>&1 | Out-String).Trim()
    Check 'Notch2.Power compila depois dos tipos do host e GetPwrCapabilities devolve 4 booleanos' ($out -match '^(True|False),(True|False),(True|False),(True|False)$') $true
    Write-Host "      (nesta máquina: S3,S4,arquivo,AoAc = $out; conferir com powercfg /a)"
} finally { Remove-Item $childFile -ErrorAction SilentlyContinue }

Check 'device.ps1 tem BOM UTF-8' ([IO.File]::ReadAllBytes($devPath)[0..2] -join ',') '239,187,191'

if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo." -ForegroundColor Green
