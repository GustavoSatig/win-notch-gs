# Teste do usage-refresh.ps1 (uso ao vivo): argumentos, classificação, agenda (gate), recuo, busca do claude.exe, assinatura e a consulta de verdade com um
# claude -p /usage falso (testes\fakes\claude-uso-falso.js, rodado com node.exe). Usa o usage.ps1 e o chat.ps1 de verdade.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\uso-ao-vivo.test.ps1
# Tudo numa pasta temporária (NOTCH_DATA_DIR, NOTCH_CLAUDE_JSON); não abre janela, não toca no claude de verdade nem no notch real. Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$FAKE = Join-Path $PSScriptRoot 'fakes\claude-uso-falso.js'
$NODE = (Get-Command node.exe -ErrorAction Stop).Source
$script:failures = 0
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]
$script:usageJson = New-Object System.Collections.Generic.List[string]
$script:pids = New-Object System.Collections.Generic.List[int]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
Add-Type -AssemblyName WindowsBase, PresentationCore, PresentationFramework
$DATA = Join-Path ([IO.Path]::GetTempPath()) ('notch-uso-ao-vivo-teste-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
[void][IO.Directory]::CreateDirectory($DATA)
$TEMP_BASE = Join-Path $DATA 'tmp'
[void][IO.Directory]::CreateDirectory($TEMP_BASE)
$ANTICHEATS = 'faceitclient', 'faceitservice', 'GCAC'
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg) }
# Igual ao Send-ToUi do window.ps1: a mensagem passa pelo mesmo JSON (-Depth 5) e volta como objeto
function Send-ToUi($obj) { $script:sent.Add(($obj | ConvertTo-Json -Compress -Depth 5 | ConvertFrom-Json)) }
function Send-ToUiJson([string]$json, [string]$type, [string]$key = '') { $script:usageJson.Add($json) }
$script:moduleOn = $true
function Test-ModuleOn([string]$key) { $script:moduleOn }
$env:NOTCH_CLAUDE_JSON = Join-Path $DATA 'claude.json'
$env:NOTCH_CLAUDE_DATA_DIR = Join-Path $DATA 'desktop'
$env:NOTCH_CLAUDE_SETTINGS = Join-Path $DATA 'settings.json'
$env:NOTCH_USAGE_REFRESH_TIMEOUT_S = '4'
$env:NOTCH_CHAT_EXE = $NODE
$env:FAKE_CLAUDE_LOG = Join-Path $DATA 'falso.json'
$env:FAKE_USO_SENTINELA = 'SENTINELA-SECRETA-4711'
$env:CLAUDECODE = '1'                       # o filho não pode herdar estas
$env:CLAUDE_PROJECT_DIR = 'C:\x'
$env:CLAUDE_CODE_ENTRYPOINT = 'cli'
$env:CLAUDE_CODE_OAUTH_TOKEN = 'valor-de-teste-nao-e-token'   # esta fica (quem usa setup-token precisa dela)
[IO.File]::WriteAllText($env:NOTCH_CLAUDE_JSON, '{"numStartups":1}')
. (Join-Path $HOST_DIR 'chat.ps1')
. (Join-Path $HOST_DIR 'usage.ps1')
. (Join-Path $HOST_DIR 'usage-refresh.ps1')
$REAL_READING = $script:USAGE_REFRESH_READING   # a leitura de verdade (lê o $script:usageKnown do usage.ps1); abaixo a agenda usa uma falsa
[void][IO.Directory]::CreateDirectory($USAGE_DIR)
$env:NOTCH_CHAT_EXE_ARGS = ConvertTo-ChatArg $FAKE

# Relógio, energia, anti-cheat e leitura recente trocáveis
$script:offsetMs = 0
$script:fakePercent = 80
$script:fakeBattery = $false
$script:fakeAnticheat = $false
$script:fakeReading = $null
$script:USAGE_REFRESH_NOW = { [DateTimeOffset]::Now.ToUnixTimeMilliseconds() + $script:offsetMs }
$script:USAGE_REFRESH_POWER = { @{ percent = $script:fakePercent; onBattery = $script:fakeBattery } }
$script:USAGE_REFRESH_ANTICHEAT = { $script:fakeAnticheat }
$REAL_ACTIVITY = $script:USAGE_REFRESH_ACTIVITY
$script:USAGE_REFRESH_READING = { $script:fakeReading }
$script:fakeActivity = $null
$script:USAGE_REFRESH_ACTIVITY = { $script:fakeActivity }
$script:uiReady = $true
$script:gameOn = $false
$script:fullscreen = $false
$script:notchSettings = $null

function Get-Now { [int64](& $script:USAGE_REFRESH_NOW) }
function Reset-Refresh {
    $script:usageRefreshRun = $null
    $script:usageRefreshState = @{ error = $null; lastOkAt = $null; lastTryAt = $null; nextAt = $null; loginEndsAt = $null; failures = 0; waitReason = $null }
    $script:usageRefreshStop = $null
    $script:usageRefreshSent = ''
    $script:usageRefreshPauseLog = $null
    $script:usageRefreshCliCache = $null
    $script:usageRefreshSign = @{ key = ''; status = 'none'; ps = $null; handle = $null; path = '' }
    $script:offsetMs = 0; $script:fakePercent = 80; $script:fakeBattery = $false; $script:fakeAnticheat = $false; $script:fakeReading = $null
    $script:gameOn = $false; $script:fullscreen = $false; $script:moduleOn = $true; $script:notchSettings = $null
    $script:logLines.Clear(); $script:sent.Clear(); $script:usageJson.Clear()
    Remove-Item Env:\FAKE_USO_MODO -ErrorAction SilentlyContinue
    Remove-Item Env:\FAKE_USO_SEMCACHE -ErrorAction SilentlyContinue
}
function Read-Fake { [IO.File]::ReadAllText($env:FAKE_CLAUDE_LOG, [Text.Encoding]::UTF8) | ConvertFrom-Json }
function Get-Sent([string]$type) { @($script:sent | Where-Object { $_.type -eq $type }) }
function Get-LastState { $s = Get-Sent 'usageRefreshState'; $s[$s.Count - 1] }
# Roda os tiques do acompanhamento até a consulta acabar (ou o tempo estourar); devolve os ms
function Wait-Refresh([int]$maxMs = 20000) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($script:usageRefreshRun -and $sw.ElapsedMilliseconds -lt $maxMs) {
        if ($script:usageRefreshRun.proc) { try { if (-not $script:pids.Contains($script:usageRefreshRun.proc.Id)) { $script:pids.Add($script:usageRefreshRun.proc.Id) } } catch {} }
        Step-UsageRefresh
        Start-Sleep -Milliseconds 30
    }
    $sw.ElapsedMilliseconds
}
function Test-Alive([int]$id) { [bool](Get-Process -Id $id -ErrorAction SilentlyContinue) }
function Click-Refresh { Invoke-UsageRefreshAction ([pscustomobject]@{ type = 'usageRefresh' }) }
function New-Ctx($over = @{}) {
    $n = Get-Now
    $c = @{ manual = $false; auto = $true; moduleOn = $true; uiReady = $true; game = $false; fullscreen = $false; anticheat = $false; onBattery = $false; batteryPercent = 80
        now = $n; nextAt = ($n - 1000); lastTryAt = $null; waitReason = $null; readingAt = $null; cliFound = $true; stopKind = $null; signBad = $false }
    foreach ($k in $over.Keys) { $c[$k] = $over[$k] }
    $c
}
function Gate($over = @{}) { $g = Get-UsageRefreshGate (New-Ctx $over); @($g.run, $g.state, $g.reason) }
function Json($obj) { $obj | ConvertTo-Json -Compress -Depth 5 }
$OK_OBJ = @{ type = 'result'; subtype = 'success'; is_error = $false; num_turns = 0; total_cost_usd = 0; result = 'x'; local_command = 'usage'; credential_expires_at = '2026-12-20T20:00:00.000Z' }
function Outcome($obj, $exit = 0, $err = '', $out = $null) {
    $text = $(if ($null -ne $out) { $out } else { Json $obj })
    $o = Get-UsageRefreshOutcome $exit $text $err $false
    $o
}

try {
    # ----- arquivo e argumentos -----
    $bytes = [IO.File]::ReadAllBytes((Join-Path $HOST_DIR 'usage-refresh.ps1'))
    Check 'arquivo: usage-refresh.ps1 tem BOM UTF-8' @($bytes[0], $bytes[1], $bytes[2]) @(239, 187, 191)
    $modulesText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'modules.ps1'))
    Check 'módulo: a mensagem usageRefresh pertence ao módulo uso' ($modulesText -match "usageRefresh = 'uso'") $true
    Check 'prazo: NOTCH_USAGE_REFRESH_TIMEOUT_S troca o prazo' $USAGE_REFRESH_TIMEOUT_S 4
    $args1 = @(Get-UsageRefreshArgs)
    Check 'args: exatos, na ordem' ($args1 -join '|') '-p|/usage|--output-format|json|--no-session-persistence|--safe-mode|--strict-mcp-config|--tools||--model|haiku'
    Check 'args: 11 itens (o --tools "" é um item vazio)' $args1.Count 11
    Check 'args: linha de comando com --tools "" entre aspas' (($args1 | ForEach-Object { ConvertTo-ChatArg $_ }) -join ' ') '-p /usage --output-format json --no-session-persistence --safe-mode --strict-mcp-config --tools "" --model haiku'

    # ----- classificação do resultado -----
    $endsMs = [DateTimeOffset]::Parse('2026-12-20T20:00:00.000Z', [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AssumeUniversal).ToUnixTimeMilliseconds()
    $o = Outcome $OK_OBJ
    Check 'resultado: ok e fim do login' @($o.kind, $o.loginEndsAt) @('ok', $endsMs)
    $noEnds = $OK_OBJ.Clone(); $noEnds.Remove('credential_expires_at')
    Check 'resultado: ok sem credential_expires_at' @((Outcome $noEnds).kind, ((Outcome $noEnds).loginEndsAt -eq $null)) @('ok', $true)
    $noCost = $OK_OBJ.Clone(); $noCost.Remove('total_cost_usd')
    Check 'resultado: ok sem custo no JSON' (Outcome $noCost).kind 'ok'
    Check 'resultado: fim do login em ms e em segundos' @((ConvertTo-UsageRefreshMs 1797796800000), (ConvertTo-UsageRefreshMs 1797796800), (ConvertTo-UsageRefreshMs 'lixo'), ((ConvertTo-UsageRefreshMs $null) -eq $null), ((ConvertTo-UsageRefreshMs 5) -eq $null)) @(1797796800000, 1797796800000, '', $true, $true)
    Check 'resultado: ok com ruído antes e linha de JSON no fim (CRLF)' (Outcome $null 0 '' ("aviso solto`r`n" + (Json @{ a = 1 }) + "`r`n" + (Json $OK_OBJ) + "`r`n")).kind 'ok'
    Check 'resultado: vale a ÚLTIMA linha que começa com {' (Outcome $null 0 '' ((Json $OK_OBJ) + "`n" + (Json @{ type = 'result'; subtype = 'success'; is_error = $true; result = 'Overloaded' }))).kind 'failed'
    $big = ('x' * 300KB) + "`n" + (Json $OK_OBJ)
    Check 'resultado: mais de 256 KB de saída, só o fim é lido' (Outcome $null 0 '' $big).kind 'ok'
    $turns = $OK_OBJ.Clone(); $turns.num_turns = 2
    $cost = $OK_OBJ.Clone(); $cost.total_cost_usd = 0.0009
    Check 'resultado: num_turns maior que 0 = spent' (Outcome $turns).kind 'spent'
    Check 'resultado: custo maior que 0 = spent' (Outcome $cost).kind 'spent'
    $spentErr = @{ type = 'result'; subtype = 'success'; is_error = $true; num_turns = 1; total_cost_usd = 0.01; result = 'Not logged in' }
    Check 'resultado: chamou o modelo mesmo com erro = spent (a segurança vem primeiro)' (Outcome $spentErr).kind 'spent'
    $noLocal = $OK_OBJ.Clone(); $noLocal.Remove('local_command')
    Check 'resultado: sem local_command = version' (Outcome $noLocal).kind 'version'
    Check 'resultado: unknown option no stderr, sem JSON = version' (Outcome $null 1 "error: unknown option '--safe-mode'" '').kind 'version'
    Check 'resultado: unknown option no result com erro = version' (Outcome @{ type = 'result'; subtype = 'error'; is_error = $true; result = "error: unknown option '--x'" }).kind 'version'
    Check 'resultado: Not logged in = login' (Outcome @{ type = 'result'; subtype = 'success'; is_error = $true; result = 'Not logged in · Please run /login' } 1).kind 'login'
    Check 'resultado: 401 e 403 = login' @((Outcome @{ type = 'result'; subtype = 'success'; is_error = $true; result = 'x'; api_error_status = 401 } 1).kind, (Outcome @{ type = 'result'; subtype = 'success'; is_error = $true; result = 'x'; api_error_status = 403 } 1).kind) @('login', 'login')
    Check 'resultado: login sem JSON (stderr) = login' (Outcome $null 1 'Invalid API key · Please run /login' '').kind 'login'
    Check 'resultado: 429 e erro qualquer = failed (tenta de novo com recuo)' @((Outcome @{ type = 'result'; subtype = 'success'; is_error = $true; result = 'x'; api_error_status = 429 } 1).kind, (Outcome @{ type = 'result'; subtype = 'error'; is_error = $true; result = 'Overloaded' } 1).kind) @('failed', 'failed')
    Check 'resultado: texto solto e saída vazia = failed' @((Outcome $null 0 '' 'isto não é json').kind, (Outcome $null 1 '' '').kind) @('failed', 'failed')
    Check 'resultado: JSON bom mas código de saída 1 = failed' (Outcome $OK_OBJ 1).kind 'failed'
    Check 'resultado: JSON sem is_error = failed' (Outcome @{ type = 'result'; subtype = 'success'; num_turns = 0; local_command = 'usage' }).kind 'failed'
    Check 'resultado: prazo estourado = timeout' (Get-UsageRefreshOutcome $null '' '' $true).kind 'timeout'

    # ----- recuo -----
    Check 'recuo: 30 min na tomada, 60 na bateria' @((Get-UsageRefreshDelayMin 0 $null $false), (Get-UsageRefreshDelayMin 0 $null $true)) @(30, 60)
    Check 'recuo: falhas seguidas na tomada 30 > 60 > 120 > 240 e fica em 240' @((1..6 | ForEach-Object { Get-UsageRefreshDelayMin $_ 'failed' $false })) @(30, 60, 120, 240, 240, 240)
    Check 'recuo: na bateria nunca menos de 60' @((1..5 | ForEach-Object { Get-UsageRefreshDelayMin $_ 'timeout' $true })) @(60, 60, 120, 240, 240)
    Check 'recuo: login e claude.exe não achado = 6 h' @((Get-UsageRefreshDelayMin 1 'login' $false), (Get-UsageRefreshDelayMin 3 'login' $true), (Get-UsageRefreshDelayMin 1 'missing' $false)) @(360, 360, 360)
    Check 'recuo: version, spent e signature não tentam de novo sozinhas' @((Get-UsageRefreshDelayMin 1 'version' $false), (Get-UsageRefreshDelayMin 1 'spent' $false), (Get-UsageRefreshDelayMin 1 'signature' $false)) @($null, $null, $null)

    # ----- agenda (gate): automática -----
    Check 'gate auto: venceu e livre = roda' (Gate) @($true, 'running', $null)
    $n = Get-Now
    $g = Get-UsageRefreshGate (New-Ctx @{ nextAt = ($n + 600000) })
    Check 'gate auto: ainda não venceu = espera e guarda a hora' @($g.run, $g.state, $g.reason, ($g.nextAt -eq ($n + 600000))) @($false, 'waiting', $null, $true)
    $g = Get-UsageRefreshGate (New-Ctx @{ nextAt = $null })
    Check 'gate auto: sem hora marcada = primeira consulta em 3 min ("starting")' @($g.run, $g.state, $g.reason, ([math]::Abs($g.nextAt - (Get-Now) - 180000) -lt 2000)) @($false, 'waiting', 'starting', $true)
    Check 'gate auto: espera de antes de abrir mantém o motivo' (Gate @{ nextAt = ((Get-Now) + 60000); waitReason = 'starting' }) @($false, 'waiting', 'starting')
    Check 'gate auto: Modo Jogo pausa' (Gate @{ game = $true }) @($false, 'paused', 'game')
    Check 'gate auto: tela cheia pausa' (Gate @{ fullscreen = $true }) @($false, 'paused', 'fullscreen')
    Check 'gate auto: anti-cheat pausa' (Gate @{ anticheat = $true }) @($false, 'paused', 'anticheat')
    Check 'gate auto: a pausa vale mesmo antes de vencer (o aviso aparece na hora)' (Gate @{ game = $true; nextAt = ((Get-Now) + 900000) }) @($false, 'paused', 'game')
    Check 'gate auto: bateria abaixo de 20% fora da tomada pausa' (Gate @{ onBattery = $true; batteryPercent = 19 }) @($false, 'paused', 'battery')
    Check 'gate auto: bateria fraca na tomada ou 20% fora dela roda' ((Gate @{ onBattery = $false; batteryPercent = 5 }) + (Gate @{ onBattery = $true; batteryPercent = 20 })) @($true, 'running', $null, $true, 'running', $null)
    Check 'gate auto: módulo Uso desligado = nada' (Gate @{ moduleOn = $false }) @($false, 'idle', $null)
    Check 'gate auto: ajuste desligado = nada' (Gate @{ auto = $false }) @($false, 'idle', $null)
    Check 'gate auto: interface ainda não pronta = nada' (Gate @{ uiReady = $false }) @($false, 'idle', $null)
    $g = Get-UsageRefreshGate (New-Ctx @{ stopKind = 'version' })
    Check 'gate auto: version parou a automática' @($g.run, $g.state, ($null -eq $g.nextAt)) @($false, 'idle', $true)
    Check 'gate auto: spent e signature também' ((Gate @{ stopKind = 'spent' }) + (Gate @{ stopKind = 'signature' })) @($false, 'idle', $null, $false, 'idle', $null)
    $n = Get-Now
    $g = Get-UsageRefreshGate (New-Ctx @{ readingAt = ($n - 600000) })
    Check 'gate auto: leitura da conta com 10 min adia até completar 30 ("fresh")' @($g.run, $g.state, $g.reason, ($g.nextAt -eq ($n - 600000 + 1800000))) @($false, 'waiting', 'fresh', $true)
    Check 'gate auto: leitura com 31 min não adia' (Gate @{ readingAt = ((Get-Now) - 1860000) }) @($true, 'running', $null)
    Check 'gate auto: o claude em uso não pula (nada no contexto muda)' (Gate @{ readingAt = $null }) @($true, 'running', $null)

    # ----- agenda (gate): Claude em uso (10 min) -----
    $n = Get-Now
    $busy = @{ readingAt = ($n - 660000); activityAt = ($n - 1000); nextAt = ($n + 1140000) }
    function Busy($over) { $c = @{}; foreach ($k in $busy.Keys) { $c[$k] = $busy[$k] }; foreach ($k in $over.Keys) { $c[$k] = $over[$k] }; $c }
    Check 'gate em uso: leitura de 11 min e sessão com novidade = consulta antes da hora marcada' (Gate $busy) @($true, 'running', $null)
    $g = Get-UsageRefreshGate (New-Ctx (Busy @{ readingAt = ($n - 300000) }))
    Check 'gate em uso: leitura de 5 min espera completar 10' @($g.run, $g.state, ($g.nextAt -eq ($n + 300000))) @($false, 'waiting', $true)
    Check 'gate em uso: sem novidade depois da leitura segue nos 30 min' (Gate (Busy @{ activityAt = ($n - 700000) })) @($false, 'waiting', $null)
    Check 'gate em uso: na bateria, depois de falha e logo depois de abrir não adianta' ((Gate (Busy @{ onBattery = $true })) + (Gate (Busy @{ failures = 1 })) + (Gate (Busy @{ waitReason = 'starting' }))) @($false, 'waiting', $null, $false, 'waiting', $null, $false, 'waiting', 'starting')
    Check 'gate em uso: consulta que não mudou a leitura não se repete a cada minuto' (Gate (Busy @{ lastTryAt = ($n - 60000) })) @($false, 'waiting', $null)
    Check 'gate em uso: Modo Jogo e tela cheia continuam pausando' ((Gate (Busy @{ game = $true })) + (Gate (Busy @{ fullscreen = $true }))) @($false, 'paused', 'game', $false, 'paused', 'fullscreen')
    $claudeDir = Join-Path $DATA 'claude'
    $had = [IO.Directory]::Exists($claudeDir)
    [void][IO.Directory]::CreateDirectory($claudeDir)
    $file = Join-Path $claudeDir 'teste-em-uso.json'
    [IO.File]::WriteAllText($file, '{}')
    Check 'em uso: a hora vem do arquivo de sessão mais novo' ([math]::Abs((& $REAL_ACTIVITY) - [DateTimeOffset]::Now.ToUnixTimeMilliseconds()) -lt 5000) $true
    [IO.File]::Delete($file)
    if (-not $had) { [IO.Directory]::Delete($claudeDir) }

    # ----- agenda (gate): "Atualizar agora" -----
    Check 'gate manual: livre = roda' (Gate @{ manual = $true }) @($true, 'running', $null)
    Check 'gate manual: roda mesmo com a consulta sozinha desligada' (Gate @{ manual = $true; auto = $false }) @($true, 'running', $null)
    Check 'gate manual: roda mesmo com leitura recente (pedido explícito)' (Gate @{ manual = $true; readingAt = ((Get-Now) - 60000); nextAt = ((Get-Now) + 900000) }) @($true, 'running', $null)
    Check 'gate manual: roda na bateria, mesmo fraca' (Gate @{ manual = $true; onBattery = $true; batteryPercent = 10 }) @($true, 'running', $null)
    Check 'gate manual: Modo Jogo recusa' (Gate @{ manual = $true; game = $true }) @($false, 'paused', 'game')
    Check 'gate manual: anti-cheat recusa' (Gate @{ manual = $true; anticheat = $true }) @($false, 'paused', 'anticheat')
    Check 'gate manual: tela cheia não é conferida (o notch some)' (Gate @{ manual = $true; fullscreen = $true }) @($true, 'running', $null)
    Check 'gate manual: módulo Uso desligado recusa' (Gate @{ manual = $true; moduleOn = $false }) @($false, 'idle', $null)
    Check 'gate manual: menos de 60 s da última tentativa recusa; 61 s libera' ((Gate @{ manual = $true; lastTryAt = ((Get-Now) - 30000) }) + (Gate @{ manual = $true; lastTryAt = ((Get-Now) - 61000) })) @($false, 'idle', $null, $true, 'running', $null)
    Check 'gate manual: spent e assinatura ruim recusam; version deixa tentar' ((Gate @{ manual = $true; stopKind = 'spent' }) + (Gate @{ manual = $true; stopKind = 'signature' }) + (Gate @{ manual = $true; stopKind = 'version' })) @($false, 'idle', $null, $false, 'idle', $null, $true, 'running', $null)

    # ----- busca do claude.exe -----
    $rel = 'node_modules\@anthropic-ai\claude-code\bin'
    function New-Exe([string]$dir) { [void][IO.Directory]::CreateDirectory($dir); $p = Join-Path $dir 'claude.exe'; [IO.File]::WriteAllText($p, 'nao e um exe de verdade'); $p }
    $FIND = Join-Path $TEMP_BASE 'busca'
    $npmRoot = Join-Path $FIND 'npmroot'
    $npmExe = New-Exe (Join-Path $npmRoot $rel)
    [IO.File]::WriteAllText((Join-Path $npmRoot 'claude.cmd'), '@echo off'); [IO.File]::WriteAllText((Join-Path $npmRoot 'claude.ps1'), '# npm')
    $nativeExe = New-Exe (Join-Path $FIND 'nativo')
    $emptyHome = Join-Path $FIND 'home'; [void][IO.Directory]::CreateDirectory($emptyHome)
    $roamingNpmExe = New-Exe (Join-Path $FIND "roaming\npm\$rel")
    $saved = @{ PATH = $env:PATH; USERPROFILE = $env:USERPROFILE; LOCALAPPDATA = $env:LOCALAPPDATA; APPDATA = $env:APPDATA; EXE = $env:NOTCH_CHAT_EXE; ARGS = $env:NOTCH_CHAT_EXE_ARGS }
    try {
        Remove-Item Env:\NOTCH_CHAT_EXE; Remove-Item Env:\NOTCH_CHAT_EXE_ARGS
        $env:USERPROFILE = $emptyHome; $env:LOCALAPPDATA = $emptyHome; $env:APPDATA = $emptyHome
        $env:PATH = $npmRoot
        $f = Find-ClaudeUsageCli
        Check 'busca: PATH só com o npm acha o claude.exe do pacote' @($f.exe, $f.prefix) @($npmExe, '')
        Check 'busca: o Find-ClaudeCli (aba Chat) continua sem achar o do npm' ($null -eq (Find-ClaudeCli)) $true
        $env:PATH = "$FIND\nativo;$npmRoot"
        Check 'busca: o nativo no PATH vence o do npm' (Find-ClaudeUsageCli).exe $nativeExe
        Check 'busca: e o Find-ClaudeCli acha o mesmo nativo' (Find-ClaudeCli).exe $nativeExe
        $env:PATH = $emptyHome; $env:APPDATA = Join-Path $FIND 'roaming'
        Check 'busca: sem PATH, acha em %APPDATA%\npm' (Find-ClaudeUsageCli).exe $roamingNpmExe
        $env:APPDATA = $emptyHome
        Check 'busca: sem nada, $null' ($null -eq (Find-ClaudeUsageCli)) $true
        $env:NOTCH_CHAT_EXE = Join-Path $FIND 'nao-existe.exe'
        Check 'busca: NOTCH_CHAT_EXE que não existe = $null (não cai no npm)' ($null -eq (Find-ClaudeUsageCli)) $true
    } finally {
        $env:PATH = $saved.PATH; $env:USERPROFILE = $saved.USERPROFILE; $env:LOCALAPPDATA = $saved.LOCALAPPDATA; $env:APPDATA = $saved.APPDATA
        $env:NOTCH_CHAT_EXE = $saved.EXE; $env:NOTCH_CHAT_EXE_ARGS = $saved.ARGS
    }

    # ----- assinatura (verificador trocado) -----
    Reset-Refresh
    $sigExe = New-Exe (Join-Path $TEMP_BASE 'assinatura')
    $cli = @{ exe = $sigExe; prefix = '' }
    $script:sigCalls = 0
    $script:sigResult = @{ status = 'Valid'; subject = 'CN="Anthropic, PBC", O="Anthropic, PBC", L=San Francisco, S=California, C=US' }
    $script:USAGE_REFRESH_SIGNATURE = { param($path) $script:sigCalls++; $script:sigResult }
    Remove-Item Env:\NOTCH_CHAT_EXE
    try {
        Check 'assinatura: Valid + Anthropic, PBC = ok' (Get-UsageRefreshSignState $cli) 'ok'
        Check 'assinatura: uma linha no log com o caminho e o estado' @($script:logLines.Count, $script:logLines[0]) @(1, "Uso ao vivo: claude em $sigExe, assinatura Valid")
        Check 'assinatura: conferida uma vez por versão do exe' @((Get-UsageRefreshSignState $cli), $script:sigCalls, $script:logLines.Count) @('ok', 1, 1)
        (Get-Item $sigExe).LastWriteTimeUtc = (Get-Date).AddMinutes(-5).ToUniversalTime()
        $script:sigResult = @{ status = 'NotSigned'; subject = '' }
        Check 'assinatura: exe mudou (data) = confere de novo; NotSigned = bad' @((Get-UsageRefreshSignState $cli), $script:sigCalls) @('bad', 2)
        Check 'assinatura: o log diz NotSigned' $script:logLines[1] "Uso ao vivo: claude em $sigExe, assinatura NotSigned"
        (Get-Item $sigExe).LastWriteTimeUtc = (Get-Date).AddMinutes(-9).ToUniversalTime()
        $script:sigResult = @{ status = 'Valid'; subject = 'CN="Outra Empresa, Ltda", O="Outra"' }
        Check 'assinatura: Valid de outro assinante = bad' (Get-UsageRefreshSignState $cli) 'bad'
        Check 'assinatura: o log avisa "outro assinante"' $script:logLines[2] "Uso ao vivo: claude em $sigExe, assinatura Valid (outro assinante)"
        (Get-Item $sigExe).LastWriteTimeUtc = (Get-Date).AddMinutes(-7).ToUniversalTime()
        $script:sigResult = @{ status = 'Valid'; subject = 'CN="Anthropic, PBC Falsa", O="x"' }
        Check 'assinatura: nome parecido (Anthropic, PBC Falsa) não passa' (Get-UsageRefreshSignState $cli) 'bad'
        # na consulta de verdade: assinatura ruim não abre o processo, vira erro signature e para a automática; o botão também recusa
        Reset-Refresh
        (Get-Item $sigExe).LastWriteTimeUtc = (Get-Date).AddMinutes(-3).ToUniversalTime()
        $script:usageRefreshCliCache = @{ cli = $cli; at = (Get-Now) }
        $script:sigResult = @{ status = 'HashMismatch'; subject = 'CN="Anthropic, PBC"' }
        Click-Refresh
        Check 'assinatura ruim: sem processo, erro signature e nova tentativa nenhuma' @(($null -eq $script:usageRefreshRun), $script:usageRefreshState.error, ($null -eq $script:usageRefreshState.nextAt)) @($true, 'signature', $true)
        $st = Get-LastState
        Check 'assinatura ruim: estado mandado (indisponível, erro signature)' @($st.available, $st.state, $st.error, $st.nextAt) @($false, 'error', 'signature', $null)
        $before = $script:sigCalls
        Click-Refresh
        Check 'assinatura ruim: o botão não tenta de novo' @($script:sigCalls, ($null -eq $script:usageRefreshRun)) @($before, $true)
        Check 'assinatura ruim: o log não leva nada além do estado' (@($script:logLines | Where-Object { $_ -match 'erro signature' }).Count) 1
    } finally {
        $script:USAGE_REFRESH_SIGNATURE = $null
        $env:NOTCH_CHAT_EXE = $NODE
    }

    # ----- a consulta de verdade, com o claude falso -----
    Reset-Refresh
    $startMs = Get-Now
    Click-Refresh
    Check 'consulta: o botão abre uma consulta (running)' @(($null -ne $script:usageRefreshRun), (Get-LastState).state) @($true, 'running')
    $ms = Wait-Refresh
    Check 'consulta ok: terminou rápido' ($ms -lt 15000) $true
    $fake = Read-Fake
    Check 'consulta ok: o claude falso recebeu os argumentos exatos' ($fake.argv -join '|') ($args1 -join '|')
    Check 'consulta ok: pasta de trabalho uso-consulta' $fake.cwd (Join-Path $DATA 'uso-consulta')
    Check 'consulta ok: ambiente (NOTCH_CHAT=1, DISABLE_AUTOUPDATER=1, sem CLAUDECODE nem CLAUDE_PROJECT_DIR)' @($fake.notchChat, $fake.disableAutoupdater, ($null -eq $fake.claudeCode), ($null -eq $fake.claudeProjectDir)) @('1', '1', $true, $true)
    Check 'consulta ok: CLAUDE_CODE_OAUTH_TOKEN fica e os outros CLAUDE_CODE_* saem' @($fake.oauthTokenPresent, ($fake.claudeCodeNames -join ',')) @($true, 'CLAUDE_CODE_OAUTH_TOKEN')
    Check 'consulta ok: entrada padrão vazia (sem BOM)' $fake.stdinHex ''
    Check 'consulta ok: o processo acabou' (Test-Alive $fake.pid) $false
    $st = Get-LastState
    Check 'consulta ok: estado no fim (waiting, sem erro, lastOkAt e próxima em 30 min)' @($st.state, $st.error, ($st.lastOkAt -ge $startMs), ([math]::Abs($st.nextAt - $st.lastOkAt - 1800000) -lt 5000)) @('waiting', $null, $true, $true)
    Check 'consulta ok: o fim do login vai à interface (e só a ela)' $st.loginEndsAt $endsMs
    Check 'consulta ok: log com duração e "cache atualizado"' (@($script:logLines | Where-Object { $_ -match '^Uso ao vivo: ok em \d+,\d s \(cache atualizado\)$' }).Count) 1
    $usage = $script:usageJson[$script:usageJson.Count - 1] | ConvertFrom-Json
    $claude = @($usage.sources | Where-Object { $_.fonte -like 'claude*' })[0]
    Check 'consulta ok: o Update-Usage mandou o uso novo (via cache, 5 h 22%, semana 3%)' @($usage.type, $claude.via, [int]$claude.janelas[0].uso, [int]$claude.janelas[1].uso) @('usage', 'cache', 22, 3)
    Check 'consulta ok: leitura nova (atualizado >= início do teste)' ([DateTimeOffset]::Parse($claude.atualizado).ToUnixTimeMilliseconds() -ge ($startMs - 2000)) $true
    $real = & $REAL_READING
    Check 'consulta ok: a leitura da conta vira a "recente" da agenda (hora de agora, de verdade)' @(($null -ne $real), ($null -ne $real -and [math]::Abs($real - (Get-Now)) -lt 20000)) @($true, $true)
    $count = (Get-Sent 'usageRefreshState').Count
    Send-UsageRefreshState
    Check 'estado: sem mudança não manda de novo' (Get-Sent 'usageRefreshState').Count $count
    Send-UsageRefreshState -Force
    Check 'estado: com -Force manda (resposta ao usageStatus)' (Get-Sent 'usageRefreshState').Count ($count + 1)
    Check 'estado: campos da mensagem' (((Get-LastState).PSObject.Properties.Name) -join ',') 'type,available,auto,state,reason,error,lastOkAt,lastTryAt,nextAt,loginEndsAt'
    Check 'sentinela: texto do result e do stderr e o fim do login não aparecem no log' (@($script:logLines | Where-Object { $_ -match 'SENTINELA|2026-12-20|1797796800000' }).Count) 0

    # espera mínima do botão: logo depois não deixa; 61 s depois deixa
    $lines = $script:logLines.Count
    Click-Refresh
    Check 'botão: segundo clique em menos de 60 s é recusado' @(($null -eq $script:usageRefreshRun), $script:logLines.Count) @($true, $lines)
    $script:offsetMs = 61000
    Click-Refresh
    Check 'botão: 61 s depois a consulta abre' ($null -ne $script:usageRefreshRun) $true
    [void](Wait-Refresh)

    # cache igual: o claude não regravou e a leitura é velha
    Reset-Refresh
    Click-Refresh; [void](Wait-Refresh)
    $script:logLines.Clear()
    $env:FAKE_USO_SEMCACHE = '1'
    $script:offsetMs = 10 * 60000
    Click-Refresh; [void](Wait-Refresh)
    Check 'cache igual: ok, mas o cache não mudou: uma linha só, sem erro' @((@($script:logLines | Where-Object { $_ -match '^Uso ao vivo: ok em \d+,\d s \(cache igual\)$' }).Count), $script:usageRefreshState.error) @(1, $null)
    Remove-Item Env:\FAKE_USO_SEMCACHE

    # login: erro login, tenta de novo em 6 h
    Reset-Refresh
    $env:FAKE_USO_MODO = 'login'
    Click-Refresh; [void](Wait-Refresh)
    $st = Get-LastState
    Check 'login: erro login e nova tentativa em 6 h' @($st.state, $st.error, ([math]::Abs($st.nextAt - (Get-Now) - 21600000) -lt 5000)) @('error', 'login', $true)
    Check 'login: log com o código e o prazo, sem o texto do claude' @($script:logLines | Where-Object { $_ -like 'Uso ao vivo: erro*' }) @('Uso ao vivo: erro login, código 1, próxima em 360 min')
    Check 'login: sentinela do result e do stderr fora do log' (@($script:logLines | Where-Object { $_ -match 'SENTINELA' }).Count) 0
    Check 'login: o fim do login continua chegando à interface (aviso de vencimento)' ([int64]$st.loginEndsAt) $endsMs
    Check 'login: failures contado' $script:usageRefreshState.failures 1

    # chamou o modelo: spent, para a automática e o botão até o exe mudar
    Reset-Refresh
    $env:FAKE_USO_MODO = 'modelo'
    Click-Refresh; [void](Wait-Refresh)
    $st = Get-LastState
    Check 'spent: erro spent, sem próxima consulta' @($st.state, $st.error, $st.nextAt) @('error', 'spent', $null)
    Check 'spent: log diz que não tenta de novo até o claude.exe mudar' @($script:logLines | Where-Object { $_ -like 'Uso ao vivo: erro*' }) @('Uso ao vivo: erro spent, código 0, sem nova tentativa até o claude.exe mudar')
    $script:offsetMs = 3 * 3600000
    Check 'spent: a agenda não roda mais' (Gate @{ stopKind = (Get-UsageRefreshContext).stopKind }) @($false, 'idle', $null)
    $before = $script:logLines.Count
    Click-Refresh
    Check 'spent: o botão recusa' @(($null -eq $script:usageRefreshRun), $script:logLines.Count) @($true, $before)
    $script:usageRefreshStop.key = 'outra-versao'
    Step-UsageRefreshSchedule
    Check 'spent: o exe mudou = recomeça (erro limpo, primeira consulta em 3 min)' @(($null -eq $script:usageRefreshStop), $script:usageRefreshState.error, ($script:usageRefreshState.nextAt -gt (Get-Now))) @($true, $null, $true)

    # versão velha
    Reset-Refresh
    $env:FAKE_USO_MODO = 'versao'
    Click-Refresh; [void](Wait-Refresh)
    Check 'versão: unknown option = erro version e para a automática' @((Get-LastState).error, ($null -eq $script:usageRefreshState.nextAt), $script:usageRefreshStop.kind) @('version', $true, 'version')
    Reset-Refresh
    $env:FAKE_USO_MODO = 'semlocal'
    Click-Refresh; [void](Wait-Refresh)
    Check 'versão: sem local_command = erro version' (Get-LastState).error 'version'

    # saída que não é JSON
    Reset-Refresh
    $env:FAKE_USO_MODO = 'naojson'
    Click-Refresh; [void](Wait-Refresh)
    $st = Get-LastState
    Check 'falhou: texto solto = failed, de novo em 30 min' @($st.error, ([math]::Abs($st.nextAt - (Get-Now) - 1800000) -lt 5000)) @('failed', $true)
    $env:FAKE_USO_MODO = 'saida'
    $script:offsetMs = 61000
    Click-Refresh; [void](Wait-Refresh)
    Check 'saída enorme: mais de 256 KB antes do JSON e ainda dá ok (zera o erro)' @((Get-LastState).error, (Get-LastState).state, $script:usageRefreshState.failures) @($null, 'waiting', 0)

    # travou: prazo de 4 s, mata só o PID e o processo vizinho continua vivo
    Reset-Refresh
    $env:FAKE_USO_MODO = 'travar'
    $sentinelPsi = New-Object System.Diagnostics.ProcessStartInfo
    $sentinelPsi.FileName = $NODE; $sentinelPsi.Arguments = '-e "setInterval(()=>{},1000)"'; $sentinelPsi.UseShellExecute = $false; $sentinelPsi.CreateNoWindow = $true
    $sentinel = [System.Diagnostics.Process]::Start($sentinelPsi)
    $script:pids.Add($sentinel.Id)
    Click-Refresh
    $ms = Wait-Refresh 30000
    $fake = Read-Fake
    $st = Get-LastState
    Check 'prazo: estourou e a consulta terminou' @(($ms -ge 3500), ($ms -lt 20000), $st.error) @($true, $true, 'timeout')
    Check 'prazo: o processo do claude morreu (pelo PID)' (Test-Alive $fake.pid) $false
    Check 'prazo: o processo node vizinho continua vivo (nada de matar pelo nome)' (Test-Alive $sentinel.Id) $true
    Check 'prazo: log erro timeout (com o código do processo morto) e próxima em 30 min' (@($script:logLines | Where-Object { $_ -match '^Uso ao vivo: erro timeout, código \d+, próxima em 30 min$' }).Count) 1

    # Modo Jogo começa no meio da consulta: mata pelo PID, sem erro e sem contar falha
    Reset-Refresh
    $env:FAKE_USO_MODO = 'travar'
    $script:usageRefreshState.nextAt = (Get-Now) - 1000
    Step-UsageRefreshSchedule
    Check 'no meio: a agenda abriu a consulta automática' ($null -ne $script:usageRefreshRun -and -not $script:usageRefreshRun.manual) $true
    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    while ($script:usageRefreshRun -and -not $script:usageRefreshRun.proc -and [DateTime]::UtcNow -lt $deadline) { Step-UsageRefresh; Start-Sleep -Milliseconds 30 }
    $pidMid = $script:usageRefreshRun.proc.Id; $script:pids.Add($pidMid)
    Start-Sleep -Milliseconds 700
    $script:gameOn = $true
    Step-UsageRefresh
    Check 'no meio: Modo Jogo mata a consulta e a agenda fica como estava' @(($null -eq $script:usageRefreshRun), $script:usageRefreshState.failures, $script:usageRefreshState.error) @($true, 0, $null)
    Check 'no meio: processo morto e uma linha "interrompida" no log' @((Test-Alive $pidMid), (@($script:logLines | Where-Object { $_ -eq 'Uso ao vivo: interrompida (Modo Jogo)' }).Count)) @($false, 1)
    Check 'no meio: a pausa aparece no estado (paused/game)' @((Get-LastState).state, (Get-LastState).reason) @('paused', 'game')
    $script:gameOn = $false
    # anti-cheat e tela cheia: mesma coisa
    foreach ($kind in 'anticheat', 'fullscreen') {
        Reset-Refresh
        $env:FAKE_USO_MODO = 'travar'
        $script:usageRefreshState.nextAt = (Get-Now) - 1000
        Step-UsageRefreshSchedule
        while ($script:usageRefreshRun -and -not $script:usageRefreshRun.proc) { Step-UsageRefresh; Start-Sleep -Milliseconds 30 }
        $pidMid = $script:usageRefreshRun.proc.Id; $script:pids.Add($pidMid)
        if ($kind -eq 'anticheat') { $script:fakeAnticheat = $true } else { $script:fullscreen = $true }
        Step-UsageRefresh
        Check "no meio: $kind mata a consulta" @(($null -eq $script:usageRefreshRun), (Test-Alive $pidMid)) @($true, $false)
        $script:fakeAnticheat = $false; $script:fullscreen = $false
    }
    # botão em andamento não é interrompido pela tela cheia (o notch some nela)
    Reset-Refresh
    $env:FAKE_USO_MODO = 'travar'
    Click-Refresh
    while ($script:usageRefreshRun -and -not $script:usageRefreshRun.proc) { Step-UsageRefresh; Start-Sleep -Milliseconds 30 }
    $pidMid = $script:usageRefreshRun.proc.Id; $script:pids.Add($pidMid)
    $script:fullscreen = $true
    Step-UsageRefresh
    Check 'no meio: tela cheia não interrompe a consulta do botão' @(($null -ne $script:usageRefreshRun), (Test-Alive $pidMid)) @($true, $true)
    $script:fullscreen = $false
    Stop-UsageRefreshRun
    Check 'parar a agenda mata a consulta pelo PID, sem erro' @(($null -eq $script:usageRefreshRun), (Test-Alive $pidMid), $script:usageRefreshState.error) @($true, $false, $null)

    # botão recusado no Modo Jogo e com anti-cheat
    Reset-Refresh
    $script:gameOn = $true
    Click-Refresh
    $st = Get-LastState
    Check 'botão: Modo Jogo recusa e o estado mostra a pausa' @(($null -eq $script:usageRefreshRun), $st.state, $st.reason) @($true, 'paused', 'game')
    $script:gameOn = $false; $script:fakeAnticheat = $true
    Click-Refresh
    Check 'botão: anti-cheat recusa' @(($null -eq $script:usageRefreshRun), (Get-LastState).reason) @($true, 'anticheat')
    $script:fakeAnticheat = $false

    # ----- agenda de verdade (tique de 60 s) com o relógio trocado -----
    Reset-Refresh
    $env:FAKE_USO_MODO = 'ok'
    Start-UsageRefreshSchedule
    Check 'agenda: ao ligar, a primeira consulta fica para 3 min depois' @(($script:usageRefreshState.nextAt - (Get-Now) -gt 170000), ($script:usageRefreshState.nextAt - (Get-Now) -le 180000), $script:usageRefreshState.waitReason) @($true, $true, 'starting')
    Check 'agenda: o temporizador de 60 s foi ligado' $script:usageRefreshTimer.IsEnabled $true
    $st = Get-LastState
    Check 'agenda: estado "waiting" com motivo starting' @($st.state, $st.reason, $st.auto, $st.available) @('waiting', 'starting', $true, $true)
    Step-UsageRefreshSchedule
    Check 'agenda: antes dos 3 min não consulta' ($null -eq $script:usageRefreshRun) $true
    $script:offsetMs = 4 * 60000
    Step-UsageRefreshSchedule
    Check 'agenda: passou dos 3 min = consulta sozinha' @(($null -ne $script:usageRefreshRun), $script:usageRefreshRun.manual) @($true, $false)
    [void](Wait-Refresh)
    $st = Get-LastState
    Check 'agenda: depois do ok a próxima é daqui a 30 min' @($st.state, ([math]::Abs($st.nextAt - (Get-Now) - 1800000) -lt 5000)) @('waiting', $true)
    $script:offsetMs += 20 * 60000
    Step-UsageRefreshSchedule
    Check 'agenda: 20 min depois ainda não' ($null -eq $script:usageRefreshRun) $true
    # na bateria: 60 min
    $script:fakeBattery = $true
    $script:offsetMs += 11 * 60000
    $script:fakeReading = $null
    Step-UsageRefreshSchedule
    Check 'agenda: venceu na bateria (45%) = consulta' ($null -ne $script:usageRefreshRun) $true
    [void](Wait-Refresh)
    Check 'agenda: na bateria a próxima é daqui a 60 min' ([math]::Abs((Get-LastState).nextAt - (Get-Now) - 3600000) -lt 5000) $true
    # leitura recente de outra fonte adia
    $script:fakeBattery = $false
    $script:offsetMs += 61 * 60000
    $script:fakeReading = (Get-Now) - 10 * 60000
    Step-UsageRefreshSchedule
    $st = Get-LastState
    Check 'agenda: leitura de 10 min adia, com motivo fresh e hora = leitura + 30 min' @(($null -eq $script:usageRefreshRun), $st.state, $st.reason, ($st.nextAt -eq ($script:fakeReading + 1800000))) @($true, 'waiting', 'fresh', $true)
    $script:fakeReading = $null
    $script:offsetMs += 21 * 60000
    Step-UsageRefreshSchedule
    Check 'agenda: passada a espera, consulta' ($null -ne $script:usageRefreshRun) $true
    [void](Wait-Refresh)
    # pausas: log uma vez só por mudança
    $script:logLines.Clear()
    $script:gameOn = $true
    Send-UsageRefreshState; Send-UsageRefreshState -Force; Step-UsageRefreshSchedule
    Check 'pausa: "pausada (Modo Jogo)" uma linha só, mesmo com vários tiques' (@($script:logLines | Where-Object { $_ -eq 'Uso ao vivo: pausada (Modo Jogo)' }).Count) 1
    $script:gameOn = $false
    Send-UsageRefreshState
    $script:fullscreen = $true
    Send-UsageRefreshState
    Check 'pausa: outro motivo (tela cheia) registra de novo' (@($script:logLines | Where-Object { $_ -eq 'Uso ao vivo: pausada (tela cheia)' }).Count) 1
    $script:fullscreen = $false
    # ajuste desligado: não consulta e o estado diz auto false
    $script:notchSettings = @{ usoAoVivo = $false }
    $script:usageRefreshState.nextAt = (Get-Now) - 1000
    Step-UsageRefreshSchedule
    $st = Get-LastState
    Check 'ajuste desligado: a agenda não consulta e o estado diz auto false' @(($null -eq $script:usageRefreshRun), $st.auto, $st.state, $st.nextAt) @($true, $false, 'idle', $null)
    $script:offsetMs += 61000
    Click-Refresh
    Check 'ajuste desligado: o botão ainda consulta' ($null -ne $script:usageRefreshRun) $true
    [void](Wait-Refresh)
    $script:notchSettings = $null
    # sem o claude.exe: erro missing, 6 h
    Reset-Refresh
    $env:NOTCH_CHAT_EXE = Join-Path $TEMP_BASE 'nao-existe.exe'
    Remove-Item Env:\NOTCH_CHAT_EXE_ARGS
    Click-Refresh
    $st = Get-LastState
    Check 'missing: sem o claude.exe o erro é missing, indisponível e tenta de novo em 6 h' @($st.available, $st.error, $st.state, ([math]::Abs($st.nextAt - (Get-Now) - 21600000) -lt 5000)) @($false, 'missing', 'error', $true)
    $env:NOTCH_CHAT_EXE = $NODE
    $env:NOTCH_CHAT_EXE_ARGS = ConvertTo-ChatArg $FAKE
    # desligar a agenda
    Reset-Refresh
    Start-UsageRefreshSchedule
    Stop-UsageRefreshSchedule
    Check 'agenda: desligar para o temporizador' $script:usageRefreshTimer.IsEnabled $false
    Check 'o claude falso não deixou nada aberto de graça no log: todo erro tem tipo e código' (@($script:logLines | Where-Object { $_ -match 'SENTINELA' }).Count) 0
} finally {
    foreach ($id in $script:pids) { try { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue } catch {} }
    try { Remove-Item -LiteralPath $DATA -Recurse -Force -ErrorAction SilentlyContinue } catch {}
}

if ($script:failures) { Write-Host "`n$script:failures falha(s)." -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo." -ForegroundColor Green
exit 0
