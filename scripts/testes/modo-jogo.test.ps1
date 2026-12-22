# Teste do scripts\modo-jogo.ps1 (passo "Abrir ao ligar"): plano de abertura, bloqueio igual ao do host e simulação de ponta a ponta.
# Nunca roda o script sem -Simular, nunca usa o LOCALAPPDATA real e nunca cria modo-jogo.ativo: a simulação roda num processo filho
# com o LOCALAPPDATA numa pasta temporária. Nenhum app abre.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\testes\modo-jogo.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$SCRIPTS_DIR = Split-Path $PSScriptRoot -Parent
$REPO = Split-Path $SCRIPTS_DIR -Parent
$SCRIPT = Join-Path $SCRIPTS_DIR 'modo-jogo.ps1'
$GAME_PS1 = Join-Path $REPO 'notch2\host\game.ps1'
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-mj-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $TMP
$script:failures = 0

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

# Texto das partes do script/host (parser, sem executar nada)
$scriptAst = [Management.Automation.Language.Parser]::ParseFile($SCRIPT, [ref]$null, [ref]$null)
$gameAst = [Management.Automation.Language.Parser]::ParseFile($GAME_PS1, [ref]$null, [ref]$null)
function Get-Fn($ast, [string]$name) { $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true).Extent.Text }
function Get-Assign($ast, [string]$var) {
    $a = $ast.Find({ param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq "`$$var" }, $true)
    $a.Right.Extent.Text
}

Write-Host '--- bloqueio igual no script e no host ---'
foreach ($v in 'GAME_OPEN_BLOCK', 'GAME_OPEN_BLOCK_NAMES', 'GAME_OPEN_MAX') {
    Check "`$$v igual nos dois" (Get-Assign $scriptAst $v) (Get-Assign $gameAst $v)
}
Check 'faceit* não é bloqueado' ((Get-Assign $scriptAst 'GAME_OPEN_BLOCK') -match "'faceit\*'") $false

# Carrega do script só as peças puras
. ([scriptblock]::Create((Get-Assign $scriptAst 'GAME_OPEN_BLOCK' | ForEach-Object { "`$GAME_OPEN_BLOCK = $_" })))
. ([scriptblock]::Create("`$GAME_OPEN_BLOCK_NAMES = $(Get-Assign $scriptAst 'GAME_OPEN_BLOCK_NAMES')"))
. ([scriptblock]::Create("`$GAME_OPEN_MAX = $(Get-Assign $scriptAst 'GAME_OPEN_MAX')"))
. ([scriptblock]::Create((Get-Fn $scriptAst 'Get-GameOpenPlan')))
. ([scriptblock]::Create((Get-Fn $scriptAst 'Invoke-GameOpen')))

function Item($id, $nome, $procs = @()) { [pscustomobject]@{ id = $id; nome = $nome; processos = $procs } }
$STEAM = '{7C5A40EF}\Steam\steam.exe'
$FACEIT = 'com.faceit.desktop'
$startIds = @{ $STEAM = 'Steam'; $FACEIT = 'FACEIT'; 'X.Um' = 'Um'; 'X.Dois' = 'Dois'; 'X.Tres' = 'Tres'; 'X.Quatro' = 'Quatro'; 'X.Cinco' = 'Cinco'; 'X.Seis' = 'Seis'; 'X.Sete' = 'Sete'
    '{AA}\FACEIT AC\faceitclient.exe' = 'FACEIT AC'; '{BB}\Gamers Club Anti-Cheat\GCAC.exe' = 'Gamers Club Anti-Cheat'; 'Y.Oculto' = 'Anticheat Qualquer' }

function Acoes($plan) { @($plan | ForEach-Object { $_.acao }) }

Write-Host '--- Get-GameOpenPlan ---'
$p = Get-GameOpenPlan @((Item $STEAM 'Steam' @('steam')), (Item $FACEIT 'FACEIT' @('faceit-launcher', 'faceit'))) $startIds @()
Check 'nada aberto: abre os dois, na ordem' (Acoes $p) @('open', 'open')
Check '... ordem dos nomes' (@($p | ForEach-Object { $_.nome })) @('Steam', 'FACEIT')
$p = Get-GameOpenPlan @((Item $STEAM 'Steam' @('steam')), (Item $FACEIT 'FACEIT' @('faceit-launcher', 'faceit'))) $startIds @('steam', 'explorer')
Check 'Steam aberta: pula só a Steam' (Acoes $p) @('skip-running', 'open')
$p = Get-GameOpenPlan @((Item $FACEIT 'FACEIT' @('faceit-launcher', 'faceit'))) $startIds @('FACEIT')
Check 'processo aberto com outra caixa também conta' (Acoes $p) @('skip-running')
$p = Get-GameOpenPlan @((Item 'sumiu.app' 'Sumiu' @())) $startIds @()
Check 'fora do Iniciar pula' (Acoes $p) @('skip-missing')
$p = Get-GameOpenPlan @((Item '{AA}\FACEIT AC\faceitclient.exe' 'FACEIT AC'), (Item '{BB}\Gamers Club Anti-Cheat\GCAC.exe' 'x'), (Item 'Y.Oculto' 'Anticheat Qualquer')) $startIds @()
Check 'anti-cheat da config editada à mão pula (folha e nome)' (Acoes $p) @('skip-blocked', 'skip-blocked', 'skip-blocked')
$p = Get-GameOpenPlan @((Item 'X.Um' 'Um' @('vgc'))) $startIds @()
Check 'processo anti-cheat na config pula' (Acoes $p) @('skip-blocked')
$p = Get-GameOpenPlan @('texto solto', $null, (Item '' 'x'), (Item "X.Um`n" 'x'), (Item ('A' * 301) 'x'), ([pscustomobject]@{ nome = 'sem id' }), 5) $startIds @()
Check 'item torto pula' (Acoes $p) @('skip-invalid', 'skip-invalid', 'skip-invalid', 'skip-invalid', 'skip-invalid', 'skip-invalid', 'skip-invalid')
$p = Get-GameOpenPlan @((Item 'X.Um' 'Um'), (Item 'X.Um' 'Um'), (Item 'x.um' 'Um')) $startIds @()
Check 'repetido pula' (Acoes $p) @('open', 'skip-invalid', 'skip-invalid')
$p = Get-GameOpenPlan @((Item 'X.Um' 'Um'), (Item 'X.Dois' 'Dois'), (Item 'X.Tres' 'T'), (Item 'X.Quatro' 'Q'), (Item 'X.Cinco' 'C'), (Item 'X.Seis' 'S'), (Item 'X.Sete' 'Sete')) $startIds @()
Check 'o sétimo pula' (Acoes $p) @('open', 'open', 'open', 'open', 'open', 'open', 'skip-invalid')
$p = Get-GameOpenPlan @([pscustomobject]@{ id = 'X.Um'; nome = 'Um'; processos = 'um' }) $startIds @('um')
Check 'processos como texto solto (não lista) também vale' (Acoes $p) @('skip-running')
$p = Get-GameOpenPlan @([pscustomobject]@{ id = 'X.Um' }) $startIds @()
Check 'sem nome nem processos: abre, nome vem do id' ((@(Acoes $p)) + @($p[0].nome)) @('open', 'X.Um')
$p = Get-GameOpenPlan @() $startIds @()
Check 'lista vazia: plano vazio' (@($p).Count) 0

Write-Host '--- Invoke-GameOpen (abridor falso) ---'
$script:opened = New-Object System.Collections.Generic.List[string]
$script:logged = New-Object System.Collections.Generic.List[string]
$abrir = { param($appId) $script:opened.Add($appId) }
$log = { param($t) $script:logged.Add($t) }
$plan = Get-GameOpenPlan @((Item $STEAM 'Steam' @('steam')), (Item $FACEIT 'FACEIT' @('faceit')), (Item 'sumiu' 'Sumiu'), (Item '{AA}\FACEIT AC\faceitclient.exe' 'FACEIT AC'), (Item 'X.Um' 'Um')) $startIds @('steam')
$null = Invoke-GameOpen $plan $abrir $false 0 $log 6>$null
Check 'abre só o que é "open", na ordem' ($script:opened) @($FACEIT, 'X.Um')
Check 'log: uma linha por item, só o nome' ($script:logged) @('Steam já aberto', 'abriu FACEIT', 'Sumiu fora do Iniciar', 'FACEIT AC bloqueado (anti-cheat)', 'abriu Um')
$script:opened.Clear(); $script:logged.Clear()
$null = Invoke-GameOpen $plan $abrir $true 0 $log 6>$null
Check 'simulação não abre nada' ($script:opened.Count) 0
Check 'simulação loga com o prefixo' ($script:logged[1]) '[SIMULACAO] abriria FACEIT'
$script:opened.Clear(); $script:logged.Clear()
$abrirQuebra = { param($appId) throw 'falhou' }
$null = Invoke-GameOpen (Get-GameOpenPlan @((Item 'X.Um' 'Um'), (Item 'X.Dois' 'Dois')) $startIds @()) $abrirQuebra $false 0 $log 6>$null
Check 'abertura que falha não derruba, loga e segue' ($script:logged) @('Um não abriu', 'Dois não abriu')
$t = [Diagnostics.Stopwatch]::StartNew()
$null = Invoke-GameOpen (Get-GameOpenPlan @((Item 'X.Um' 'Um'), (Item 'X.Dois' 'Dois'), (Item 'X.Tres' 'Tres')) $startIds @()) $abrir $false 200 $log 6>$null
$t.Stop()
Check 'espera entre os apps (2 esperas de 200 ms, nenhuma depois do último)' (($t.ElapsedMilliseconds -ge 380) -and ($t.ElapsedMilliseconds -lt 900)) $true

Write-Host '--- modo-jogo.ps1 -Simular de ponta a ponta (LOCALAPPDATA temporário) ---'
$local = Join-Path $TMP 'local'
$dados = Join-Path $local 'gustavo-notch'
$null = New-Item -ItemType Directory -Force -Path $dados
# Um app do Iniciar que existe também com o LOCALAPPDATA trocado (alguns itens, como apps do Chrome, vêm da pasta do usuário)
$oldLocal = $env:LOCALAPPDATA
try {
    $env:LOCALAPPDATA = $local
    $cmdTxt = '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-StartApps | Where-Object { $_.AppID -and $_.Name } | ForEach-Object { $_.AppID + [char]124 + $_.Name }'
    $cmdB64 = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($cmdTxt))
    $apps = @(& powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand $cmdB64 2>$null | ForEach-Object { $i = "$_".IndexOf('|'); if ($i -gt 0) { [pscustomobject]@{ AppID = "$_".Substring(0, $i); Name = "$_".Substring($i + 1) } } })
} finally { $env:LOCALAPPDATA = $oldLocal }
if ($apps.Count -eq 0) {
    Write-Host 'aviso: Get-StartApps não devolveu nada nesta máquina; só confiro as linhas de "fora do Iniciar" e "bloqueado"' -ForegroundColor Yellow
}
$known = $apps | Where-Object { $_.AppID -notlike '*\*anti*' -and $_.Name -notmatch '(?i)anti-?cheat|faceit ac|gcac' -and $_.Name -match '^[\w .\-]+$' } | Select-Object -First 1
$itens = @()
if ($known) { $itens += [ordered]@{ id = [string]$known.AppID; nome = [string]$known.Name; processos = @() } }
$itens += [ordered]@{ id = 'nao.existe.no.iniciar'; nome = 'Fantasma'; processos = @() }
$itens += [ordered]@{ id = '{AA}\FACEIT AC\faceitclient.exe'; nome = 'FACEIT AC'; processos = @() }
$cfg = [ordered]@{ modoJogo = [ordered]@{ fecharApps = @(); encerrarSegundoPlano = @(); avellTurbo = $false; abrirApps = $itens } }
[IO.File]::WriteAllText((Join-Path $dados 'config.json'), (ConvertTo-Json $cfg -Depth 6), (New-Object Text.UTF8Encoding $false))
$script:out = & {
    $old = $env:LOCALAPPDATA
    try { $env:LOCALAPPDATA = $local; & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $SCRIPT -Simular 2>&1 } finally { $env:LOCALAPPDATA = $old }
} | ForEach-Object { "$_" }
$text = $script:out -join "`n"
Check 'a simulação terminou ("Bom jogo")' ($text -match 'Bom jogo') $true
if ($known) {
    Check 'app do Iniciar: "abriria" na tela' ($text -match [regex]::Escape("[SIMULACAO] abriria $($known.Name)")) $true
}
Check 'fora do Iniciar na tela' ($text -match 'Fantasma fora do Iniciar') $true
Check 'anti-cheat bloqueado na tela' ($text -match 'FACEIT AC bloqueado \(anti-cheat\)') $true
Check 'NÃO criou modo-jogo.ativo' (Test-Path (Join-Path $dados 'modo-jogo.ativo')) $false
$logFile = Join-Path $dados 'modo-jogo.log'
Check 'criou o modo-jogo.log temporário' (Test-Path $logFile) $true
$logText = if (Test-Path $logFile) { [IO.File]::ReadAllText($logFile, [Text.Encoding]::UTF8) } else { '' }
Check 'log: linha do fora do Iniciar' ($logText -match 'Modo Jogo: \[SIMULACAO\] Fantasma fora do Iniciar') $true
Check 'log: linha do bloqueado' ($logText -match 'Modo Jogo: \[SIMULACAO\] FACEIT AC bloqueado \(anti-cheat\)') $true
if ($known) { Check 'log: linha do app (abriria)' ($logText -match [regex]::Escape("Modo Jogo: [SIMULACAO] abriria $($known.Name)")) $true }
Check 'log sem caminho de arquivo' ($logText -match '[A-Za-z]:\\') $false

# Sem abrirApps: não faz nada nem lê o Iniciar (config só com o Turbo desligado)
$cfg2 = [ordered]@{ modoJogo = [ordered]@{ fecharApps = @(); encerrarSegundoPlano = @(); avellTurbo = $false } }
[IO.File]::WriteAllText((Join-Path $dados 'config.json'), (ConvertTo-Json $cfg2 -Depth 6), (New-Object Text.UTF8Encoding $false))
Remove-Item $logFile -Force
$script:out = & {
    $old = $env:LOCALAPPDATA
    try { $env:LOCALAPPDATA = $local; & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $SCRIPT -Simular 2>&1 } finally { $env:LOCALAPPDATA = $old }
} | ForEach-Object { "$_" }
Check 'sem abrirApps: termina e não cria log' (((($script:out -join "`n") -match 'Bom jogo')) -and -not (Test-Path $logFile)) $true
Check 'sem abrirApps: NÃO criou modo-jogo.ativo' (Test-Path (Join-Path $dados 'modo-jogo.ativo')) $false

Remove-Item $TMP -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures) { Write-Host "`n$($script:failures) falha(s)." -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo." -ForegroundColor Green
