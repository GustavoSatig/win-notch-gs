# Teste da lista do Menu Iniciar logo após o login: vazia não é guardada, pela metade é relida até parar de mudar (apps.ps1).
# Get-StartApps simulado; nada de janela, notch nem arquivo real.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\apps-iniciar.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$file = Join-Path (Split-Path $PSScriptRoot -Parent) 'apps.ps1'
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    if (($actual -join ',') -ceq ($expected -join ',')) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
$ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
foreach ($n in 'Update-StartApps', 'Step-AppsSettle') {
    $f = $ast.Find({ param($x) $x -is [Management.Automation.Language.FunctionDefinitionAst] -and $x.Name -eq $n }, $true)
    if (-not $f) { throw "Função não achada: $n" }
    . ([scriptblock]::Create($f.Extent.Text))
}
$APPS_LIST_MIN = 10
$APPS_SETTLE_S = 20, 40, 60, 120
function Write-NotchLog($msg) { $script:logs += $msg }
function Send-AppList { $script:sent++ }
function Get-StartApps { $script:reads++; for ($i = 1; $i -le $script:fake; $i++) { [pscustomobject]@{ AppID = "app$i"; Name = "App $i" } } }
function Reset([int]$n) {
    $script:fake = $n; $script:reads = 0; $script:sent = 0; $script:logs = @(); $script:gameOn = $false; $script:fullscreen = $false; $script:appsWatching = $false
    $script:startApps = @(); $script:startAppIds = @{}; $script:startAppsAt = [datetime]::MinValue; $script:appsSettle = @{ step = 0; same = 0; count = 0 }
}

Reset 0
Update-StartApps; Update-StartApps
Check 'vazia: não guarda, lê de novo na próxima chamada' @($script:reads, $script:startApps.Count, ($script:startAppsAt -eq [datetime]::MinValue)) @(2, 0, $true)
$script:fake = 3
Update-StartApps; Update-StartApps
Check 'chegou: guarda e não relê' @($script:reads, $script:startApps.Count, $script:startAppIds['app3']) @(3, 3, 'App 3')
$script:fake = 0
Update-StartApps -Force
Check 'vazia depois de cheia: fica a anterior' @($script:startApps.Count, $script:startAppIds.Count) @(3, 3)

Reset 5
Update-StartApps
$n1 = Step-AppsSettle; $script:fake = 130; $script:appsWatching = $true
$n2 = Step-AppsSettle; $sentAfter = $script:sent
$n3 = Step-AppsSettle
$n4 = Step-AppsSettle
Check 'pela metade: relê até completar e avisa a aba aberta uma vez' @($n1, $n2, $n3, $n4, $script:startApps.Count, $sentAfter, $script:sent) @(40, 60, 120, 0, 130, 1, 1)

Reset 130
Update-StartApps
$steps = @(Step-AppsSettle; Step-AppsSettle; Step-AppsSettle)
Check 'já completa: para depois de duas leituras iguais' $steps @(40, 60, 0)

Reset 0
$steps = @(1..6 | ForEach-Object { Step-AppsSettle })
Check 'vazia até o fim: continua tentando' $steps @(40, 60, 120, 120, 120, 120)

Reset 130; $script:gameOn = $true
$g = Step-AppsSettle
Check 'em jogo: não lê, só espera' @($g, $script:reads, $script:appsSettle.step) @(120, 0, 0)

if ($script:failures) { Write-Host "$($script:failures) falha(s)"; exit 1 }
Write-Host 'Tudo certo'
