# Teste do node no pacote instalado: Get-PackageDir e Find-NodeExe (usage.ps1) e Start-NodeTool (integration.ps1) de verdade,
# num layout de pacote falso numa pasta temporária (Notch\atual -> junção para Notch\v1, Notch\node\node.exe falso).
# Confere: Find-NodeExe acha o node portátil (e o PATH vence), Start-NodeTool passa NOTCH_APP_DIR com o caminho da junção
# e os instaladores do notch\claude gravam esse caminho estável. Nunca toca no ~/.claude nem nos dados reais (variáveis de ambiente trocadas).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\instalador-node.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$REPO_DIR = Split-Path (Split-Path $HOST_DIR -Parent) -Parent
$script:failures = 0
$CMD = $env:ComSpec   # caminho completo: o teste troca o PATH

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

function Get-HostFunctionText([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR $file), [ref]$null, [ref]$null)
    $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text }
}
foreach ($text in (Get-HostFunctionText 'usage.ps1' @('Get-PackageDir', 'Find-NodeExe'))) { . ([scriptblock]::Create($text)) }
foreach ($text in (Get-HostFunctionText 'integration.ps1' @('Complete-NodeJob', 'Start-NodeTool'))) { . ([scriptblock]::Create($text)) }

$script:logLines = New-Object System.Collections.Generic.List[string]
function Write-NotchLog([string]$text) { $script:logLines.Add($text) }

# O node de verdade, só para o Start-NodeTool rodar os scripts (a busca do host é testada à parte, com node.exe falso)
$REAL_NODE = (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $REAL_NODE) { Write-Host 'node.exe não encontrado: precisa dele para rodar os instaladores.' -ForegroundColor Red; exit 2 }

# ----- layout: <TMP>\Notch\v1 (a versão), <TMP>\Notch\atual (junção), <TMP>\Notch\node\node.exe (falso) -----
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-inst-node-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$INSTALL = Join-Path $TMP 'Notch'
$V1 = Join-Path $INSTALL 'v1'
$ATUAL = Join-Path $INSTALL 'atual'
$CLONE = Join-Path $TMP 'clone'
New-Item -ItemType Directory -Force -Path (Join-Path $V1 'notch\claude'), (Join-Path $V1 'notch2\host'), (Join-Path $CLONE 'notch\claude'), (Join-Path $CLONE 'notch2\host'), (Join-Path $TMP 'vazio') | Out-Null
Set-Content -Encoding ASCII -Path (Join-Path $V1 'pacote.json') -Value "{`n  `"versao`": `"0.0.0-teste`"`n}"
foreach ($pasta in @((Join-Path $V1 'notch\claude'), (Join-Path $CLONE 'notch\claude'))) {
    # os instaladores de verdade (a cópia no layout falso) e um script que mostra o NOTCH_APP_DIR recebido
    foreach ($f in 'instalar-hooks.js', 'instalar-statusline.js', 'hook.js', 'statusline.js', 'dados.js') { Copy-Item (Join-Path $REPO_DIR "notch\claude\$f") (Join-Path $pasta $f) }
    Set-Content -Encoding ASCII -Path (Join-Path $pasta 'env-teste.js') -Value "console.log('APP=' + (process.env.NOTCH_APP_DIR || '(vazio)'));"
}
& $CMD /c mklink /J "$ATUAL" "$V1" | Out-Null
$FAKE_NODE_DIR = Join-Path $INSTALL 'node'
New-Item -ItemType Directory -Force -Path $FAKE_NODE_DIR | Out-Null
Set-Content -Encoding ASCII -Path (Join-Path $FAKE_NODE_DIR 'node.exe') -Value 'falso'   # só precisa existir: Find-NodeExe não executa

# Ambiente isolado: PATH e ProgramFiles sem node de verdade; settings, dados e variáveis do pacote em pasta temporária
$saved = @{}
foreach ($n in 'PATH', 'ProgramFiles', 'NOTCH_APP_DIR', 'NOTCH_NODE_CMD', 'NOTCH_CLAUDE_SETTINGS', 'NOTCH_DATA_DIR', 'LOCALAPPDATA') { $saved[$n] = [Environment]::GetEnvironmentVariable($n) }
function Restore-Env { foreach ($n in $saved.Keys) { [Environment]::SetEnvironmentVariable($n, $saved[$n]) } }
try {
    $env:PATH = Join-Path $TMP 'vazio'
    $env:ProgramFiles = Join-Path $TMP 'vazio'
    $env:NOTCH_APP_DIR = $null; $env:NOTCH_NODE_CMD = $null
    $env:NOTCH_CLAUDE_SETTINGS = Join-Path $TMP 'settings.json'
    $env:NOTCH_DATA_DIR = Join-Path $TMP 'dados'
    $env:LOCALAPPDATA = Join-Path $TMP 'local'
    $INTEGRATION_TOOL_MS = 20000
    $script:nodeJobs = New-Object System.Collections.ArrayList
    $script:nodeTimer = $null
    $script:integrationSync = $true

    # ----- 1. clone (sem pacote.json): nada muda -----
    $ROOT = Join-Path $CLONE 'notch2'
    $INTEGRATION_TOOLS_DIR = Join-Path (Split-Path $ROOT -Parent) 'notch\claude'
    Check 'clone: Get-PackageDir é nulo' ($null -eq (Get-PackageDir)) $true
    $script:nodeExe = $null
    Check 'clone: sem node no PATH, Find-NodeExe não acha (nem o node da pasta vizinha)' (Find-NodeExe) $false
    $script:nodeExe = $REAL_NODE
    $got = $null
    Start-NodeTool 'env-teste.js' @() { param($c, $r) $script:got = $r }
    Check 'clone: Start-NodeTool roda o script' $got.ok $true
    Check 'clone: NOTCH_APP_DIR não é definido' $got.out 'APP=(vazio)'

    # ----- 2. pacote, chamado pela junção (como o notch.ps1 abre o host) -----
    $ROOT = Join-Path $ATUAL 'notch2'
    $INTEGRATION_TOOLS_DIR = Join-Path (Split-Path $ROOT -Parent) 'notch\claude'
    Check 'pacote: Get-PackageDir é a pasta "atual" (a junção, sem resolver)' (Get-PackageDir) $ATUAL
    $script:nodeExe = $null
    Check 'pacote: Find-NodeExe acha Notch\node\node.exe' (Find-NodeExe) (Join-Path $FAKE_NODE_DIR 'node.exe')
    # o node do PATH vem antes do portátil
    $pathNode = Join-Path $TMP 'node-do-path'
    New-Item -ItemType Directory -Force -Path $pathNode | Out-Null
    Set-Content -Encoding ASCII -Path (Join-Path $pathNode 'node.exe') -Value 'falso'
    $env:PATH = $pathNode + ';' + (Join-Path $TMP 'vazio')
    $script:nodeExe = $null
    Check 'pacote: o node do PATH vence o portátil' (Find-NodeExe) (Join-Path $pathNode 'node.exe')
    $env:PATH = Join-Path $TMP 'vazio'
    # sem node portátil e sem PATH: não acha
    Rename-Item $FAKE_NODE_DIR (Join-Path $INSTALL 'node-off')
    $script:nodeExe = $null
    Check 'pacote: sem node portátil nem PATH, não acha' (Find-NodeExe) $false
    Rename-Item (Join-Path $INSTALL 'node-off') $FAKE_NODE_DIR
    # o resultado fica guardado (a busca não repete)
    $script:nodeExe = $null
    Find-NodeExe | Out-Null
    Rename-Item $FAKE_NODE_DIR (Join-Path $INSTALL 'node-off')
    Check 'pacote: a busca é guardada na primeira vez' (Find-NodeExe) (Join-Path $FAKE_NODE_DIR 'node.exe')
    Rename-Item (Join-Path $INSTALL 'node-off') $FAKE_NODE_DIR

    # ----- 3. Start-NodeTool no pacote: NOTCH_APP_DIR com o caminho da junção -----
    $script:nodeExe = $REAL_NODE
    $got = $null
    Start-NodeTool 'env-teste.js' @() { param($c, $r) $script:got = $r }
    Check 'pacote: Start-NodeTool roda o script' $got.ok $true
    Check 'pacote: NOTCH_APP_DIR é o caminho da junção "atual", não o da versão' $got.out "APP=$ATUAL"
    Check 'pacote: o ambiente do próprio host não foi alterado' ([string]$env:NOTCH_APP_DIR) ''

    # ----- 4. os instaladores de verdade, pelo Start-NodeTool: gravam o caminho estável -----
    $got = $null
    Start-NodeTool 'instalar-hooks.js' @() { param($c, $r) $script:got = $r }
    Check 'pacote: instalar-hooks.js saiu com 0' $got.exitCode 0
    $cfg = Get-Content -Raw -Encoding UTF8 $env:NOTCH_CLAUDE_SETTINGS | ConvertFrom-Json
    $esperado = 'node "' + $ATUAL.Replace('\', '/') + '/notch/claude/hook.js" Stop'
    Check 'pacote: o hook gravado usa o caminho da junção' $cfg.hooks.Stop[0].hooks[0].command $esperado
    $got = $null
    Start-NodeTool 'instalar-hooks.js' @('--verificar') { param($c, $r) $script:got = $r }
    $json = ($got.out -split "`n" | Where-Object { $_.StartsWith('{') } | Select-Object -Last 1) | ConvertFrom-Json
    Check 'pacote: --verificar pelo host dá tudo ok' (@($json.eventos.PSObject.Properties | Where-Object { $_.Value -ne 'ok' }).Count) 0
    $got = $null
    Start-NodeTool 'instalar-statusline.js' @() { param($c, $r) $script:got = $r }
    $cfg = Get-Content -Raw -Encoding UTF8 $env:NOTCH_CLAUDE_SETTINGS | ConvertFrom-Json
    Check 'pacote: a status line gravada usa o caminho da junção' $cfg.statusLine.command ('node "' + $ATUAL.Replace('\', '/') + '/notch/claude/statusline.js"')
    # trocar de versão = apontar a junção para outra pasta: nada gravado precisa mudar
    $V2 = Join-Path $INSTALL 'v2'
    New-Item -ItemType Directory -Force -Path (Join-Path $V2 'notch\claude'), (Join-Path $V2 'notch2') | Out-Null
    Copy-Item (Join-Path $V1 'pacote.json') (Join-Path $V2 'pacote.json')
    Copy-Item (Join-Path $V1 'notch\claude\*') (Join-Path $V2 'notch\claude')
    & $CMD /c rmdir "$ATUAL" | Out-Null
    & $CMD /c mklink /J "$ATUAL" "$V2" | Out-Null
    Remove-Item -Recurse -Force $V1
    $got = $null
    Start-NodeTool 'instalar-hooks.js' @('--verificar') { param($c, $r) $script:got = $r }
    $json = ($got.out -split "`n" | Where-Object { $_.StartsWith('{') } | Select-Object -Last 1) | ConvertFrom-Json
    Check 'pacote: depois de trocar de versão (e apagar a antiga) os hooks continuam ok' (@($json.eventos.PSObject.Properties | Where-Object { $_.Value -ne 'ok' }).Count) 0
    Check 'pacote: o log não registrou erro' (@($script:logLines | Where-Object { $_ -match 'erro|Exception' }).Count) 0
} finally {
    Restore-Env
    # a junção sai por rmdir (o Remove-Item -Recurse do 5.1 seguiria o link e apagaria a versão)
    if (Test-Path $ATUAL) { & $CMD /c rmdir "$ATUAL" | Out-Null }
    Remove-Item -Recurse -Force $TMP -ErrorAction SilentlyContinue
}

if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`ntudo certo" -ForegroundColor Green
