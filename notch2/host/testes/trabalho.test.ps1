# Teste do work.ps1 (aba Trabalho): config, varredura do workspace, saída do adaptador, runner com o adaptador falso
# (testes\fakes\trabalho-falso.ps1, rodado com o powershell.exe de verdade), pausas, ações e módulo desligado.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\trabalho.test.ps1
# Tudo numa pasta temporária (NOTCH_DATA_DIR); não abre janela nem toca no serviço do trabalho. Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$FAKE = Join-Path $PSScriptRoot 'fakes\trabalho-falso.ps1'
$script:failures = 0
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]
$script:opened = New-Object System.Collections.Generic.List[string]
$script:pids = New-Object System.Collections.Generic.List[int]
$script:clipboard = $null

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
Add-Type -AssemblyName WindowsBase, PresentationCore, PresentationFramework
$DATA = Join-Path ([IO.Path]::GetTempPath()) ("notch-trabalho-teste-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
$DATA = (New-Item -ItemType Directory -Force -Path $DATA).FullName   # caminho longo (o TEMP pode vir no formato 8.3)
$LOG = Join-Path $DATA 'notch2.log'
$PS51 = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg); [IO.File]::AppendAllText($LOG, "$msg`n", [Text.Encoding]::UTF8) }
# Igual ao Send-ToUi do window.ps1: a mensagem passa pelo mesmo JSON (-Depth 5) e volta como objeto
function Send-ToUi($obj) { $script:sent.Add(($obj | ConvertTo-Json -Compress -Depth 5 | ConvertFrom-Json)) }
$script:gameOn = $false
$script:notchFsHidden = $false
$env:NOTCH_WORK_TIMEOUT_MS = '3000'
$env:NOTCH_WORK_FAKE_DIR = Join-Path $DATA 'falso'
Remove-Item Env:\NOTCH_WORK_FAKE_LOGIN, Env:\NOTCH_WORK_FAKE_OFFLINE -ErrorAction SilentlyContinue
. (Join-Path $HOST_DIR 'git-head.ps1')
. (Join-Path $HOST_DIR 'work.ps1')
$realLocked = Test-WorkLocked
$realOnline = Test-WorkOnline
$script:fakeLocked = $false
$script:fakeOnline = $true
function Test-WorkLocked { $script:fakeLocked }
function Test-WorkOnline { $script:fakeOnline }
function Set-WorkClipboard([string]$text) { $script:clipboard = $text }   # não mexe na área de transferência de verdade
function Start-Process($FilePath) { $script:opened.Add([string]$FilePath) }   # o link não abre de verdade

[void][IO.Directory]::CreateDirectory($WORK_FOLDER)
Copy-Item $FAKE $WORK_ADAPTER
function Write-WorkConfig($cfg) { [IO.File]::WriteAllText($WORK_CONFIG, (ConvertTo-Json -InputObject $cfg -Depth 5), (New-Object Text.UTF8Encoding $false)) }
function Get-Sent([string]$type) { @($script:sent | Where-Object { $_.type -eq $type }) }
function Get-LastWork { $s = Get-Sent 'work'; $s[$s.Count - 1] }
function Get-UiItem([string]$id) { (Get-LastWork).items | Where-Object { $_.id -ceq $id } }
function Get-RunLines { $p = Join-Path $env:NOTCH_WORK_FAKE_DIR 'execucoes.log'; if ([IO.File]::Exists($p)) { @([IO.File]::ReadAllLines($p) | Where-Object { $_ }) } else { @() } }
function Get-RunCount { @(Get-RunLines | Where-Object { $_ -like 'inicio *' }).Count }
# Roda o runner até a fila acabar (ou o tempo estourar); devolve os ms
function Wait-Work([int]$maxMs = 30000) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while (($script:workRun -or $script:workQueue.Count) -and $sw.ElapsedMilliseconds -lt $maxMs) {
        if ($script:workRun -and $script:workRun.proc) { try { if (-not $script:pids.Contains($script:workRun.proc.Id)) { $script:pids.Add($script:workRun.proc.Id) } } catch {} }
        Step-WorkRunner
        if (-not $script:workRun) { Start-WorkNext }
        Start-Sleep -Milliseconds 100
    }
    $sw.ElapsedMilliseconds
}
function Test-Alive([int]$id) { [bool](Get-Process -Id $id -ErrorAction SilentlyContinue) }
function New-Repo([string]$dir, [string]$head) {
    [void][IO.Directory]::CreateDirectory((Join-Path $dir '.git'))
    [IO.File]::WriteAllText((Join-Path $dir '.git\HEAD'), "$head`n")
}
function Reset-Work {
    Stop-Work
    $script:workHidden.Clear(); $script:workKnownStatus.Clear()
    $script:sent.Clear()
}
function Send-Ui([hashtable]$msg) { Invoke-WorkAction ([pscustomobject]$msg) }

try {
    # ----- config -----
    Check 'config: sem arquivo = $null' ($null -eq (Read-WorkConfig)) $true
    [IO.File]::WriteAllText($WORK_CONFIG, '{ quebrado')
    Check 'config: JSON quebrado = ilegível' (Read-WorkConfig).invalid $true
    $script:logLines.Clear()
    Start-WorkSchedule
    Invoke-WorkTick
    Check 'config: quebrado vira error config na interface e nada roda' @((Get-LastWork).error.code, (Get-LastWork).configured, @((Get-LastWork).items).Count, [bool]$script:workRun) @('config', $true, 0, $false)
    Check 'config: quebrado vai para o log (uma vez)' (@($script:logLines | Where-Object { $_ -like 'Trabalho: config.json ilegível*' }).Count) 1
    Invoke-WorkTick
    Check 'config: não repete o log a cada tique' (@($script:logLines | Where-Object { $_ -like 'Trabalho: config.json*' }).Count) 1
    Reset-Work
    [IO.File]::WriteAllText($WORK_CONFIG, '{}')
    $c = Read-WorkConfig
    Check 'config: padrões' @(($null -eq $c.workspace), $c.padrao, @($c.fixados).Count, @($c.ocultos).Count, $c.podeMarcar, $c.andamento, $c.parado) @($true, '^(feat|fix|hot)\d+$', 0, 0, $false, 30, 300)
    Write-WorkConfig @{ intervalos = @{ andamento = 5; parado = 10 } }
    $c = Read-WorkConfig
    Check 'config: intervalos abaixo do mínimo' @($c.andamento, $c.parado) @(15, 60)
    Write-WorkConfig @{ intervalos = @{ andamento = 999; parado = 99999 } }
    $c = Read-WorkConfig
    Check 'config: intervalos acima do máximo' @($c.andamento, $c.parado) @(300, 3600)
    Write-WorkConfig @{ intervalos = @{ andamento = 'abc'; parado = $true }; podeMarcar = 'sim' }
    $c = Read-WorkConfig
    Check 'config: intervalos que não são número = padrão; podeMarcar só com true' @($c.andamento, $c.parado, $c.podeMarcar) @(30, 300, $false)
    Write-WorkConfig @{ padrao = '(' }
    Check 'config: padrao inválido = padrão' (Read-WorkConfig).padrao '^(feat|fix|hot)\d+$'
    Write-WorkConfig @{ padrao = ('a' * 201) }
    Check 'config: padrao com mais de 200 = padrão' (Read-WorkConfig).padrao '^(feat|fix|hot)\d+$'
    Write-WorkConfig @{ padrao = '^task\d+$' }
    Check 'config: padrao válido fica' (Read-WorkConfig).padrao '^task\d+$'
    Write-WorkConfig @{ fixados = @('feat100004', 'id inválido', 'x/y', 'feat100004', 7, 'hot100003') }
    Check 'config: fixados inválidos e repetidos saem' (Read-WorkConfig).fixados @('feat100004', 'hot100003')
    Write-WorkConfig @{ fixados = @(1..15 | ForEach-Object { 'feat1000{0:D2}' -f $_ }); podeMarcar = $true }
    $c = Read-WorkConfig
    Check 'config: mais de 12 fixados = 12' @(@($c.fixados).Count, $c.fixados[11], $c.podeMarcar) @(12, 'feat100012', $true)

    # ----- workspace falso -----
    $WS = Join-Path $DATA 'ws'
    New-Repo (Join-Path $WS 'a') 'ref: refs/heads/feat100001'
    New-Repo (Join-Path $WS 'b') 'ref: refs/heads/feat100001'
    $wtGit = Join-Path $DATA 'repo-principal\.git\worktrees\c'
    [void][IO.Directory]::CreateDirectory($wtGit)
    [IO.File]::WriteAllText((Join-Path $wtGit 'HEAD'), "ref: refs/heads/fix100002`n")
    [void][IO.Directory]::CreateDirectory((Join-Path $WS 'c'))
    [IO.File]::WriteAllText((Join-Path $WS 'c\.git'), "gitdir: $wtGit`n")
    New-Repo (Join-Path $WS 'd') 'ref: refs/heads/main'
    New-Repo (Join-Path $WS 'e') ('0123456789abcdef0123456789abcdef01234567')
    [void][IO.Directory]::CreateDirectory((Join-Path $WS 'f'))
    New-Repo (Join-Path $WS 'g') 'ref: refs/heads/feature/x'
    New-Repo (Join-Path $WS 'h') 'ref: refs/heads/hot100003'
    $re = New-WorkRegex $WORK_DEFAULT_PATTERN
    $found = Find-WorkTickets $WS $re @() @()
    $line = @($found.tickets | ForEach-Object { "$($_.id):$($_.repos)" })
    Check 'workspace: 2 repos com feat100001, worktree (gitdir:) com fix100002; main, HEAD solto, sem .git e fora do padrão ficam de fora' $line @('feat100001:2', 'fix100002:1', 'hot100003:1')
    Check 'workspace: existe' $found.missing $false
    $found = Find-WorkTickets $WS $re @('feat100004', 'hot100003') @('fix100002')
    $line = @($found.tickets | ForEach-Object { "$($_.id):$($_.repos):$($_.pinned)" })
    Check 'workspace: ocultos saem, fixado fora entra com 0 repos, fixado vem antes no empate' $line @('feat100001:2:False', 'hot100003:1:True', 'feat100004:0:True')
    $found = Find-WorkTickets (Join-Path $DATA 'nao-existe') $re @('feat100004') @()
    Check 'workspace: pasta inexistente = missing, fixados continuam' @($found.missing, @($found.tickets).Count, $found.tickets[0].id) @($true, 1, 'feat100004')
    $WS2 = Join-Path $DATA 'ws-muitos'
    for ($i = 10; $i -lt 30; $i++) { New-Repo (Join-Path $WS2 "r$i") "ref: refs/heads/feat1000$i" }
    $found = Find-WorkTickets $WS2 $re @() @()
    Check 'workspace: teto de 12' @($found.tickets).Count 12
    $WS64 = Join-Path $DATA 'ws-64'
    for ($i = 0; $i -lt 64; $i++) { New-Repo (Join-Path $WS64 ('r{0:D2}' -f $i)) $(if ($i % 3) { 'ref: refs/heads/main' } else { 'ref: refs/heads/feat1000{0:D2}' -f ($i % 100) }) }
    $sw = [Diagnostics.Stopwatch]::StartNew(); [void](Find-WorkTickets $WS64 $re @() @()); $cold = [math]::Round($sw.Elapsed.TotalMilliseconds, 1)   # 1ª vez: lê os 64 HEAD
    $times = foreach ($k in 1..5) { $sw = [Diagnostics.Stopwatch]::StartNew(); [void](Find-WorkTickets $WS64 $re @() @()); $sw.Elapsed.TotalMilliseconds }
    $best = [math]::Round(($times | Measure-Object -Minimum).Minimum, 1)
    $avg = [math]::Round(($times | Measure-Object -Average).Average, 1)
    Write-Host "info  varredura de 64 pastas: 1ª $cold ms; depois (HEAD em cache) melhor $best ms, média $avg ms (meta do plano < 50 ms)"
    Check 'workspace: 64 pastas com o HEAD em cache em menos de 1 s (folga para máquina lenta; o número vai na linha info)' ($avg -lt 1000) $true
    [IO.File]::WriteAllText((Join-Path $WS64 'r00\.git\HEAD'), "ref: refs/heads/fix100099`n")
    [IO.File]::SetLastWriteTimeUtc((Join-Path $WS64 'r00\.git\HEAD'), [DateTime]::UtcNow.AddMinutes(1))
    Check 'workspace: HEAD gravado de novo é relido (cache pela data)' (@((Find-WorkTickets $WS64 $re @() @()).tickets | Where-Object { $_.id -eq 'fix100099' }).Count) 1

    # ----- saída do adaptador (sem processo) -----
    $base = { param($o) $j = [ordered]@{ formato = 1; erro = $null; resultado = $null; itens = @([ordered]@{ id = 'feat100001'; fase = 'ok'; faseTexto = 'x'; container = 'no_ar'; fim = $true; links = @(); acoes = @() }) }; foreach ($k in $o.Keys) { $j.itens[0][$k] = $o[$k] }; ConvertTo-Json -InputObject $j -Depth 6 -Compress }
    $links = @(
        @{ rotulo = 'Js'; url = 'javascript:alert(1)' }, @{ rotulo = 'Arq'; url = 'file:///C:/x' }, @{ rotulo = 'Usuário'; url = 'https://user:senha@exemplo.invalid/x' },
        @{ rotulo = 'L1'; url = 'https://exemplo.invalid/1' }, @{ rotulo = 'L2'; url = 'http://exemplo.invalid/2' }, @{ rotulo = 'Rótulo grande demais para caber'; url = 'https://exemplo.invalid/3' },
        @{ rotulo = 'L4'; url = 'https://exemplo.invalid/4' }, @{ rotulo = 'L5'; url = 'https://exemplo.invalid/5' }, @{ rotulo = 'L6'; url = 'https://exemplo.invalid/6' })
    $r = ConvertFrom-WorkOutput (& $base @{ links = $links }) 'feat100001' 'status'
    Check 'saída: javascript:, file: e URL com usuário recusados; 6 links bons = 4' @($r.item.links | ForEach-Object { $_.url }) @('https://exemplo.invalid/1', 'http://exemplo.invalid/2', 'https://exemplo.invalid/3', 'https://exemplo.invalid/4')
    Check 'saída: rótulo cortado em 24' $r.item.links[2].label 'Rótulo grande demais par'
    $r = ConvertFrom-WorkOutput (& $base @{ titulo = ('t' * 500); faseTexto = "a$([char]0)b$([char]27)[31mc" }) 'feat100001' 'status'
    Check 'saída: título de 500 = 120; \u0000 e \u001b somem' @($r.item.title.Length, $r.item.phaseText) @(120, 'ab[31mc')
    $r = ConvertFrom-WorkOutput (& $base @{ fase = 'xyz'; container = 'qualquer'; status = 'em_andamento'; acoes = @('marcar:A_FAZER', 'marcar:CONCLUIDO', 'apagar', 'marcar:CONCLUIDO') }) 'feat100001' 'status'
    Check 'saída: fase e container desconhecidos = none; status fora do padrão = null; ações estranhas saem' @($r.item.phase, $r.item.container, ($null -eq $r.item.status), ($r.item.marks -join '|')) @('none', 'none', $true, 'CONCLUIDO')
    $r = ConvertFrom-WorkOutput (& $base @{ fase = 'andamento'; container = 'fora_da_rede'; fim = $false; status = 'EM_ANDAMENTO' }) 'feat100001' 'status'
    Check 'saída: andamento, fora da rede, fim false, status válido' @($r.ok, $r.item.phase, $r.item.container, $r.item.done, $r.item.status) @($true, 'running', 'offNetwork', $false, 'EM_ANDAMENTO')
    $r = ConvertFrom-WorkOutput ((& $base @{}) -replace '"formato":1', '"formato":2') 'feat100001' 'status'
    Check 'saída: formato 2 = erro do adaptador' @($r.ok, $r.code) @($false, 'adapter')
    $r = ConvertFrom-WorkOutput ([string][char]0xFEFF + "carregando`r`n{ ruído que não fecha`r`n" + (& $base @{}) + "`r`n") 'feat100001' 'status'
    Check 'saída: BOM e ruído antes do JSON aceitos (vale a última linha com {)' @($r.ok, $r.item.phase) @($true, 'ok')
    $r = ConvertFrom-WorkOutput (& $base @{}) 'feat100002' 'status'
    Check 'saída: id diferente do pedido = erro' @($r.ok, $r.code) @($false, 'adapter')
    $r = ConvertFrom-WorkOutput 'nada de JSON aqui' 'feat100001' 'status'
    Check 'saída: sem JSON = erro' $r.code 'adapter'
    $r = ConvertFrom-WorkOutput '{"formato":1,"erro":{"codigo":"QUALQUER","mensagem":"m","ajuda":null}}' 'feat100001' 'status'
    Check 'saída: código de erro desconhecido = ERRO' @($r.ok, $r.code, $r.message, ($null -eq $r.help)) @($false, 'ERRO', 'm', $true)
    $r = ConvertFrom-WorkOutput '{"formato":1,"erro":null,"resultado":{"id":"feat100001","statusAnterior":"EM_ANDAMENTO","status":"CONCLUIDO"}}' 'feat100001' 'mark'
    Check 'saída: resultado de marcar' @($r.ok, $r.result.previous, $r.result.status) @($true, 'EM_ANDAMENTO', 'CONCLUIDO')
    $r = ConvertFrom-WorkOutput ('{"formato":1,"itens":[{"id":"feat100001","faseTexto":"' + ('x' * 300000) + '"}]}') 'feat100001' 'status'
    Check 'saída: mais de 256 KB recusada' $r.code 'adapter'
    $cfgTimes = [ordered]@{ andamento = 30; parado = 300 }
    Check 'ritmo: 30 s rodando, 300 s parado ou sem leitura' @((Get-WorkNextDelay $false $cfgTimes), (Get-WorkNextDelay $true $cfgTimes), (Get-WorkNextDelay $null $cfgTimes)) @(30, 300, 300)
    Check 'stderr: endereço some e corta em 200' @((Get-WorkStderrSnippet 'falhou em https://exemplo.invalid/a?b=1 agora'), (Get-WorkStderrSnippet ('x' * 500)).Length) @('falhou em <endereço> agora', 200)
    Check 'pausa (funções reais): tela desbloqueada e alguma rede nesta máquina' @($realLocked, $realOnline) @($false, $true)

    # ----- runner com o falso -----
    # O teto do plano (NOTCH_WORK_TIMEOUT_MS=3000) supõe o powershell.exe abrindo rápido; numa máquina lenta ele leva segundos para abrir.
    # Mede a abertura e usa o maior entre 3 s e 2x a abertura + 3 s (o teto de produção continua 60 s)
    $sw = [Diagnostics.Stopwatch]::StartNew(); & $PS51 -NoProfile -NonInteractive -Command 'exit' | Out-Null; $startMs = $sw.ElapsedMilliseconds
    $WORK_TIMEOUT_MS = [math]::Max(3000, [int](2 * $startMs + 3000))
    Write-Host "info  powershell.exe abre em $startMs ms; teto das execuções no teste: $WORK_TIMEOUT_MS ms"
    Reset-Work
    Write-WorkConfig @{ workspace = $WS; fixados = @('feat100004', 'feat100009'); podeMarcar = $true }
    $script:logLines.Clear()
    Start-WorkSchedule
    Check 'agenda: primeira rodada em 20 s' $workTimer.Interval.TotalSeconds 20
    Invoke-WorkTick
    Check 'fila: 5 consultas, uma rodando e as outras esperando' @([bool]$script:workRun, $script:workQueue.Count) @($true, 4)
    $ms = Wait-Work
    Write-Host "info  5 consultas em $ms ms"
    $runs = Get-RunLines
    $depth = 0; $maxDepth = 0
    foreach ($l in $runs) { if ($l -like 'inicio *') { $depth++ } elseif ($l -like 'fim *') { $depth-- }; if ($depth -gt $maxDepth) { $maxDepth = $depth } }
    Check 'fila: as execuções nunca se sobrepõem (inicio/fim alternados)' @(@($runs).Count, $maxDepth) @(10, 1)
    $ui = Get-LastWork
    Check 'lista: feat100009 (NAO_EXISTE) some; ordem por repositórios e fixados' @($ui.items | ForEach-Object { $_.id }) @('feat100001', 'fix100002', 'hot100003', 'feat100004')
    Check 'lista: feat100001 rodando, 2 repos' @((Get-UiItem 'feat100001').phase, (Get-UiItem 'feat100001').phaseText, (Get-UiItem 'feat100001').repos, (Get-UiItem 'feat100001').done) @('running', 'Compilando 1/3', 2, $false)
    Check 'lista: fix100002 falhou, hot100003 sem build' @((Get-UiItem 'fix100002').phase, (Get-UiItem 'fix100002').links[0].label, (Get-UiItem 'hot100003').phase, @((Get-UiItem 'hot100003').links).Count) @('failed', 'Build com falha', 'none', 0)
    Check 'lista: o acento chega igual' (Get-UiItem 'feat100004').phaseText ('ação çã ü ' + [char]::ConvertFromUtf32(0x1F600))
    Check 'lista: fixado fora do workspace' @((Get-UiItem 'feat100004').pinned, (Get-UiItem 'feat100004').repos) @($true, 0)
    Check 'lista: checking passou por cada ticket' (@(Get-Sent 'work' | Where-Object { $_.checking } | ForEach-Object { $_.checking } | Select-Object -Unique).Count) 5
    Check 'lista: canMark com podeMarcar, sem checking no fim' @($ui.canMark, ($null -eq $ui.checking), ($null -ne $ui.updatedAt)) @($true, $true, $true)
    $wait1 = [math]::Round(($script:workRecords['feat100001'].nextAt - $script:workRecords['feat100001'].checkedUtc).TotalSeconds)
    $wait3 = [math]::Round(($script:workRecords['hot100003'].nextAt - $script:workRecords['hot100003'].checkedUtc).TotalSeconds)
    Check 'ritmo: próxima de feat100001 30 s depois da leitura (rodando), de hot100003 300 s (parado)' @($wait1, $wait3) @(30, 300)
    Check 'NAO_EXISTE: escondido e uma linha no log' @($script:workHidden.Contains('feat100009'), @($script:logLines | Where-Object { $_ -like '*feat100009 não existe*' }).Count) @($true, 1)
    $before = Get-RunCount
    Invoke-WorkTick
    Check 'tique seguinte: nada vencido, nada roda' @([bool]$script:workRun, $script:workQueue.Count, (Get-RunCount)) @($false, 0, $before)
    $due = [math]::Max(5, [math]::Ceiling(($script:workRecords['feat100001'].nextAt - [DateTime]::UtcNow).TotalSeconds))
    Check 'agenda: timer reagendado para a próxima (feat100001)' ([math]::Abs($workTimer.Interval.TotalSeconds - $due) -le 1) $true
    $script:sent.Clear()
    $script:workRecords['feat100001'].nextAt = [DateTime]::UtcNow
    Invoke-WorkTick; [void](Wait-Work)
    $script:workRecords['feat100001'].nextAt = [DateTime]::UtcNow
    Invoke-WorkTick; [void](Wait-Work)
    $phases = @(Get-Sent 'work' | ForEach-Object { ($_.items | Where-Object { $_.id -eq 'feat100001' }).phase }) | Select-Object -Unique
    Check 'feat100001: os work mandados vão de running para ok' $phases @('running', 'ok')
    Check 'feat100001: pronto, no ar, links Container e Build' @((Get-UiItem 'feat100001').container, (((Get-UiItem 'feat100001').links | ForEach-Object { $_.label }) -join '|'), (Get-UiItem 'feat100001').done) @('up', 'Container|Build', $true)
    Check 'feat100001: só ele rodou nos dois tiques' (Get-RunCount) ($before + 2)
    Send-Ui @{ type = 'workRefresh' }
    Check 'Atualizar: feat100009 escondido não volta' @($script:workOrder -ccontains 'feat100009') @($false)
    [void](Wait-Work)
    $count = @(Get-Sent 'work').Count
    Send-Work; Send-Work
    Check 'work: só manda se mudou' @(Get-Sent 'work').Count $count

    # workWatch: leitura velha vence na hora
    foreach ($rec in $script:workRecords.Values) { $rec.checkedUtc = [DateTime]::UtcNow.AddSeconds(-90); $rec.nextAt = [DateTime]::UtcNow.AddSeconds(200) }
    $script:workRecords['hot100003'].checkedUtc = [DateTime]::UtcNow
    $before = Get-RunCount
    Send-Ui @{ type = 'workWatch'; on = $true }
    Check 'workWatch on: os 3 com leitura de mais de 60 s entram (o recente não)' @(([bool]$script:workRun + $script:workQueue.Count), (@($script:workQueue | Where-Object { $_.id -eq 'hot100003' }).Count)) @(3, 0)
    [void](Wait-Work)
    Check 'workWatch on: rodou 3' (Get-RunCount) ($before + 3)

    # ----- ações -----
    $script:sent.Clear()
    $before = Get-RunCount
    Send-Ui @{ type = 'workMark'; id = 'feat100001'; status = 'A_FAZER' }
    Check 'marcar: status fora da lista = refused, sem processo' @((Get-LastWork).action.state, (Get-LastWork).action.error, [bool]$script:workRun) @('error', 'refused', $false)
    Send-Ui @{ type = 'workMark'; id = 'feat100001'; status = 'EM_HOMOLOGACAO' }
    Check 'marcar: aceito = running' @((Get-LastWork).action.state, (Get-LastWork).action.status, [bool]$script:workRun, $script:workRun.job.kind) @('running', 'EM_HOMOLOGACAO', $true, 'mark')
    Send-Ui @{ type = 'workMark'; id = 'fix100002'; status = 'CONCLUIDO' }
    Check 'marcar: segundo pedido durante o primeiro = busy' @((Get-LastWork).action.error, $script:workQueue.Count) @('busy', 0)
    [void](Wait-Work)
    $act = (Get-LastWork).action
    Check 'marcar: ok com o status anterior' @($act.state, $act.previous, $act.id) @('ok', 'EM_ANDAMENTO', 'feat100001')
    Check 'marcar: item.status atualizado' (Get-UiItem 'feat100001').status 'EM_HOMOLOGACAO'
    Check 'marcar: linha no log' (@($script:logLines | Where-Object { $_ -eq 'Trabalho: feat100001 marcado EM_ANDAMENTO -> EM_HOMOLOGACAO' }).Count) 1
    Check 'marcar: só um processo (o busy não rodou)' (Get-RunCount) ($before + 1)
    Write-WorkConfig @{ workspace = $WS; fixados = @('feat100555'); podeMarcar = $true }
    Send-Ui @{ type = 'workRefresh' }; [void](Wait-Work)
    Send-Ui @{ type = 'workMark'; id = 'feat100555'; status = 'CONCLUIDO' }; [void](Wait-Work)
    Check 'marcar: CONFLITO = conflict' @((Get-LastWork).action.state, (Get-LastWork).action.error) @('error', 'conflict')
    Write-WorkConfig @{ workspace = $WS; fixados = @('feat100004'); podeMarcar = $false }
    Send-Ui @{ type = 'workRefresh' }; [void](Wait-Work)
    $before = Get-RunCount
    Send-Ui @{ type = 'workMark'; id = 'feat100004'; status = 'CONCLUIDO' }
    Check 'marcar: podeMarcar false = refused, sem processo' @((Get-LastWork).action.error, [bool]$script:workRun, (Get-RunCount), (Get-LastWork).canMark) @('refused', $false, $before, $false)

    Send-Ui @{ type = 'workOpen'; id = 'feat100001'; url = 'https://exemplo.invalid/outra' }
    Send-Ui @{ type = 'workOpen'; id = 'feat100001'; url = 'javascript:alert(1)' }
    Check 'abrir: URL fora dos links recusada, sem Start-Process' @($script:opened.Count, @($script:logLines | Where-Object { $_ -eq 'Trabalho: link recusado' }).Count) @(0, 2)
    Send-Ui @{ type = 'workOpen'; id = 'feat100001'; url = 'https://exemplo.invalid/container/feat100001' }
    Check 'abrir: link do item abre' @($script:opened) @('https://exemplo.invalid/container/feat100001')
    Send-Ui @{ type = 'workCopy'; id = 'feat100001'; url = 'https://exemplo.invalid/build/feat100001' }
    Check 'copiar: link do item' $script:clipboard 'https://exemplo.invalid/build/feat100001'
    $script:clipboard = $null
    Send-Ui @{ type = 'workCopy'; id = 'fix100002'; url = 'https://exemplo.invalid/build/feat100001' }
    Check 'copiar: link de outro item recusado' ($null -eq $script:clipboard) $true

    # ----- erros: login, rede, tempo, saída sem JSON -----
    Reset-Work
    Write-WorkConfig @{ fixados = @('feat100001', 'fix100002', 'hot100003') }
    Start-WorkSchedule
    $env:NOTCH_WORK_FAKE_LOGIN = '1'
    $before = Get-RunCount
    Send-Ui @{ type = 'workRefresh' }; [void](Wait-Work)
    Remove-Item Env:\NOTCH_WORK_FAKE_LOGIN
    $ui = Get-LastWork
    Check 'login: error.code login com help; os outros da fila não rodam' @($ui.error.code, $ui.error.help, ((Get-RunCount) - $before), $script:workQueue.Count) @('login', 'comando-de-login-falso', 1, 0)
    Check 'login: próxima consulta só no próximo ciclo parado' (@($script:workRecords.Values | Where-Object { ($_.nextAt - [DateTime]::UtcNow).TotalSeconds -lt 290 }).Count) 0
    Send-Ui @{ type = 'workCopy'; help = $true }
    Check 'login: workCopy { help } copia o comando' $script:clipboard 'comando-de-login-falso'
    Send-Ui @{ type = 'workRefresh' }; [void](Wait-Work)
    Check 'login: consulta que dá certo limpa o erro' ($null -eq (Get-LastWork).error) $true

    $env:NOTCH_WORK_FAKE_OFFLINE = '1'
    $before = Get-RunCount
    Send-Ui @{ type = 'workRefresh' }; [void](Wait-Work)
    Check 'offline: SEM_REDE pausa (offline) e não consulta os outros' @((Get-LastWork).paused, ((Get-RunCount) - $before)) @('offline', 1)
    foreach ($rec in $script:workRecords.Values) { $rec.nextAt = [DateTime]::UtcNow }
    Invoke-WorkTick
    Check 'offline: tique normal continua pausado' @((Get-LastWork).paused, [bool]$script:workRun, $workTimer.Interval.TotalSeconds) @('offline', $false, 60)
    Remove-Item Env:\NOTCH_WORK_FAKE_OFFLINE

    Write-WorkConfig @{ fixados = @('feat100666', 'feat100777', 'feat100004') }
    $script:logLines.Clear()
    Send-Ui @{ type = 'workRefresh' }
    $first = $script:workRun.proc.Id
    $ms = Wait-Work
    Write-Host "info  feat100666 (estoura), feat100777 e feat100004 em $ms ms"
    Check 'tempo: feat100666 = timeout' (Get-UiItem 'feat100666').error 'timeout'
    Check 'tempo: o processo morreu' (Test-Alive $first) $false
    $left = @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($WORK_ADAPTER) })
    Check 'tempo: nenhum powershell.exe com o caminho do adaptador' $left.Count 0
    Check 'saída sem JSON: feat100777 = error adapter' (Get-UiItem 'feat100777').error 'adapter'
    Check 'saída sem JSON: stderr no log sem o endereço' (@($script:logLines | Where-Object { $_ -like 'Trabalho: feat100777 consulta falhou (adapter*stderr: falha simulada em <endereço>*' }).Count) 1
    Check 'os outros seguem: feat100004 ok' (Get-UiItem 'feat100004').phase 'ok'

    # ----- pausas -----
    foreach ($rec in $script:workRecords.Values) { $rec.nextAt = [DateTime]::UtcNow }
    $script:gameOn = $true
    Invoke-WorkTick
    Check 'pausa: Modo Jogo' @((Get-LastWork).paused, [bool]$script:workRun, $script:workQueue.Count) @('game', $false, 0)
    $script:gameOn = $false; $script:notchFsHidden = $true
    Invoke-WorkTick
    Check 'pausa: tela cheia' @((Get-LastWork).paused, [bool]$script:workRun) @('fullscreen', $false)
    $script:notchFsHidden = $false; $script:fakeLocked = $true
    Invoke-WorkTick
    Check 'pausa: tela bloqueada' @((Get-LastWork).paused, [bool]$script:workRun) @('locked', $false)
    $script:fakeLocked = $false; $script:fakeOnline = $false
    Invoke-WorkTick
    Check 'pausa: sem rede' @((Get-LastWork).paused, [bool]$script:workRun, $workTimer.Interval.TotalSeconds) @('offline', $false, 60)
    $script:fakeOnline = $true; $script:gameOn = $true
    Write-WorkConfig @{ fixados = @('feat100004') }
    $before = Get-RunCount
    Send-Ui @{ type = 'workRefresh' }
    Check 'pausa: Atualizar roda mesmo com o Modo Jogo' @([bool]$script:workRun, ($null -eq (Get-LastWork).paused)) @($true, $true)
    [void](Wait-Work)
    Check 'pausa: rodou 1' (Get-RunCount) ($before + 1)
    $script:gameOn = $false

    # ----- módulo desligado no meio de uma consulta -----
    Write-WorkConfig @{ fixados = @('feat100666', 'feat100004') }
    Send-Ui @{ type = 'workRefresh' }
    $runningPid = $script:workRun.proc.Id
    Start-Sleep -Milliseconds 600
    Stop-Work
    Start-Sleep -Milliseconds 300
    Check 'módulo: desligar mata o processo e esvazia a fila' @((Test-Alive $runningPid), $script:workQueue.Count, [bool]$script:workRun, $script:workOn) @($false, 0, $false, $false)
    Send-Work
    Check 'módulo: desligado manda configured false sem itens' @((Get-LastWork).configured, @((Get-LastWork).items).Count) @($false, 0)

    # ----- log -----
    Check 'log: nenhuma linha com http' (@([IO.File]::ReadAllLines($LOG) | Where-Object { $_ -match 'http' }).Count) 0
    Start-Sleep -Milliseconds 300
    Check 'processos: nenhum adaptador sobrou' (@($script:pids | Where-Object { Test-Alive $_ }).Count) 0
} finally {
    if ($script:workRun) { Stop-WorkProcess $script:workRun.proc }
    Remove-Item Env:\NOTCH_WORK_FAKE_LOGIN, Env:\NOTCH_WORK_FAKE_OFFLINE, Env:\NOTCH_WORK_TIMEOUT_MS, Env:\NOTCH_WORK_FAKE_DIR -ErrorAction SilentlyContinue
    Remove-Item -Recurse -Force $DATA -ErrorAction SilentlyContinue
}

Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) FALHA(S)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
