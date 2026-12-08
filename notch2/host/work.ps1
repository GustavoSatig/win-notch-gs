# ---------- TRABALHO (aba Trabalho) ----------
# Acompanha os tickets do trabalho: as branches do padrão (feat|fix|hot<número>) lidas dos repositórios de uma pasta (workspace)
# e os fixados no config. Para cada ticket roda um adaptador escrito só nesta máquina (trabalho\adaptador.ps1), que devolve um
# JSON neutro: fase do build, container, links e as ações de status permitidas. O notch não sabe que serviço está por trás.
# Um processo por vez (fila: ações na frente, consultas atrás), sem janela, com tempo máximo ($WORK_TIMEOUT_MS).
# Saída lida em segundo plano; o $workPoll (250 ms) só fica ligado com processo rodando.
# Ritmo por ticket: intervalos.andamento com build rodando, intervalos.parado sem. Pausa com Modo Jogo, tela cheia, tela bloqueada e sem rede.
# O host não grava nada em trabalho\: só lê o config e roda o adaptador. O estado vive na memória.
# Log: nunca leva URL (só id, código do erro e um trecho do stderr sem endereços).
# Mensagens: workWatch | workRefresh | workOpen | workCopy | workMark (U->H); work (H->U). Contrato: CONTRATOS.md §2.9
# Testes: NOTCH_WORK_TIMEOUT_MS troca o tempo máximo de cada execução do adaptador.
# Usa: $DATA, $PS51, Send-ToUi, Write-NotchLog (notch2.ps1), Resolve-GitDir (git-head.ps1, carregado pelo maintenance.ps1),
#      $script:gameOn (notch2.ps1) e $script:notchFsHidden (monitors.ps1)

$WORK_FOLDER       = Join-Path $DATA 'trabalho'
$WORK_CONFIG       = Join-Path $WORK_FOLDER 'config.json'      # escrito pela pessoa (formato: CONTRATOS.md §3)
$WORK_ADAPTER      = Join-Path $WORK_FOLDER 'adaptador.ps1'    # escrito pela pessoa; nome fixo
$WORK_TIMEOUT_MS   = $(if ([int]$env:NOTCH_WORK_TIMEOUT_MS -gt 0) { [int]$env:NOTCH_WORK_TIMEOUT_MS } else { 60000 })   # tempo máximo de uma execução
$WORK_MAX_ITEMS    = 12       # tickets na lista
$WORK_LIST_MAX     = 12       # fixados e ocultos do config
$WORK_SCAN_MAX     = 200      # subpastas do workspace olhadas
$WORK_HIDE_MIN     = 60       # ticket que o serviço não conhece some por isso (minutos)
$WORK_STALE_S      = 60       # aba apareceu: leitura mais velha que isso vence na hora
$WORK_FIRST_S      = 20       # primeira rodada depois de o módulo ligar
$WORK_PAUSE_S      = 60       # pausado: confere de novo depois disso
$WORK_EXIT_WAIT_MS = 2000     # o processo saiu e a saída não fechou (um neto segurando o pipe): desiste depois disso
$WORK_OUTPUT_MAX   = 256KB    # saída maior que isso é recusada
$WORK_MARKS        = 'EM_HOMOLOGACAO', 'CONCLUIDO'   # únicos status que o notch marca
$WORK_ID_PATTERN   = '^[A-Za-z0-9._-]{1,64}$'        # id que pode ir para a linha de comando
$WORK_DEFAULT_PATTERN = '^(feat|fix|hot)\d+$'
$WORK_ERROR_CODES  = 'NAO_EXISTE', 'SEM_LOGIN', 'SEM_REDE', 'CONFLITO', 'TEMPO', 'ERRO'
$WORK_PHASES       = [ordered]@{ andamento = 'running'; ok = 'ok'; falha = 'failed'; erro = 'error'; nenhum = 'none' }
$WORK_CONTAINERS   = [ordered]@{ no_ar = 'up'; fora = 'down'; fora_da_rede = 'offNetwork'; nenhum = 'none' }

$script:workOn           = $false   # módulo ligado e agenda rodando
$script:workConfig       = $null    # último config lido (Read-WorkConfig)
$script:workConfigBad    = $false   # config.json ilegível (log uma vez)
$script:workRecords      = New-Object System.Collections.Hashtable -ArgumentList ([StringComparer]::Ordinal)   # id -> @{ id; repos; pinned; data; checkedAt; error; done; nextAt }
$script:workOrder        = @()      # ids na ordem da lista (última varredura)
$script:workHidden       = New-Object System.Collections.Hashtable -ArgumentList ([StringComparer]::Ordinal)   # id -> até quando fica escondido (NAO_EXISTE)
$script:workKnownStatus  = New-Object System.Collections.Hashtable -ArgumentList ([StringComparer]::Ordinal)   # id -> último status marcado pelo notch
$script:workQueue        = New-Object System.Collections.Generic.List[object]   # @{ kind = status | mark; id; status }
$script:workRun          = $null    # execução em andamento
$script:workPaused       = $null    # game | fullscreen | locked | offline
$script:workOfflineUntil = $null    # o adaptador disse SEM_REDE: pausa até aqui (UTC)
$script:workLoginError   = $null    # @{ code = login; message; help }
$script:workConfigError  = $null    # @{ code = config; message; help }
$script:workAction       = $null    # última ação de status (para a interface)
$script:workNextScan     = $null    # próxima varredura do workspace (UTC)
$script:workUpdatedAt    = $null    # última consulta que deu certo (ISO)
$script:workLastJson     = $null    # última mensagem work mandada (só manda se mudou)
$script:workScanMs       = $null    # duração da última varredura (ms)

# ---------- Funções puras ----------

# Valor do mapa pela chave exata (diferencia maiúsculas); sem chave = 'none'
function Get-WorkEnum($map, $value) {
    foreach ($k in $map.Keys) { if ($value -is [string] -and $k -ceq $value) { return $map[$k] } }
    'none'
}

# Texto limpo: sem caracteres de controle, sem espaço nas pontas, até $max (sem partir um emoji ao meio)
function ConvertTo-WorkText($value, [int]$max) {
    if ($null -eq $value) { return '' }
    $s = ([string]$value) -replace '[\x00-\x1F\x7F-\x9F]', ''
    $s = $s.Trim()
    if ($s.Length -gt $max) {
        $cut = $max
        if ([char]::IsHighSurrogate($s[$cut - 1])) { $cut-- }
        $s = $s.Substring(0, $cut).TrimEnd()
    }
    $s
}

# Id que pode ir para a linha de comando e para a interface
function Test-WorkId($id) { $id -is [string] -and $id -cmatch $WORK_ID_PATTERN }

# Status do serviço (A_FAZER, EM_HOMOLOGACAO...) ou $null
function Get-WorkStatus($value) {
    if ($value -is [string] -and $value -cmatch '^[A-Z_]{1,32}$') { return $value }
    $null
}

# Link aceito: http(s) absoluto, até 2048, sem espaço, sem usuário na URL
function Test-WorkUrl($url) {
    if ($url -isnot [string] -or $url.Length -gt 2048 -or $url -match '[\x00-\x20\x7F]') { return $false }
    $uri = $null
    if (-not [Uri]::TryCreate($url, [UriKind]::Absolute, [ref]$uri)) { return $false }
    ($uri.Scheme -eq 'http' -or $uri.Scheme -eq 'https') -and -not $uri.UserInfo -and [bool]$uri.Host
}

# Lista de ids válidos, sem repetir, até $WORK_LIST_MAX
function Get-WorkIdList($value) {
    $out = New-Object System.Collections.Generic.List[string]
    foreach ($v in @($value)) {
        if ((Test-WorkId $v) -and -not $out.Contains($v) -and $out.Count -lt $WORK_LIST_MAX) { $out.Add($v) }
    }
    , $out.ToArray()
}

# Segundos do config: número dentro de [min, max] (fora = encostado no limite); outra coisa = padrão
function Get-WorkSeconds($value, [int]$min, [int]$max, [int]$fallback) {
    if ($null -eq $value -or $value -is [bool] -or $value -isnot [ValueType]) { return $fallback }
    $n = [double]$value
    if ($n -lt $min) { return $min }
    if ($n -gt $max) { return $max }
    [int][math]::Round($n)
}

# Regex do padrão com tempo máximo (padrão inválido = $null)
function New-WorkRegex([string]$pattern) {
    try { New-Object System.Text.RegularExpressions.Regex -ArgumentList $pattern, ([System.Text.RegularExpressions.RegexOptions]::None), ([TimeSpan]::FromMilliseconds(200)) }
    catch { $null }
}

# Lê trabalho\config.json. $null = sem arquivo; @{ invalid = $true } = ilegível; senão o config limpo
function Read-WorkConfig([string]$path = $WORK_CONFIG) {
    if (-not [IO.File]::Exists($path)) { return $null }
    $raw = $null
    try { $raw = [IO.File]::ReadAllText($path, [Text.Encoding]::UTF8) | ConvertFrom-Json } catch { return [ordered]@{ invalid = $true } }
    if ($raw -isnot [System.Management.Automation.PSCustomObject]) { return [ordered]@{ invalid = $true } }
    $folder = $null
    if ($raw.workspace -is [string] -and $raw.workspace.Trim()) { $folder = $raw.workspace.Trim() }
    $patternText = $WORK_DEFAULT_PATTERN
    $regex = $null
    if ($raw.padrao -is [string] -and $raw.padrao.Length -le 200 -and $raw.padrao) { $regex = New-WorkRegex $raw.padrao; if ($regex) { $patternText = $raw.padrao } }
    if (-not $regex) { $regex = New-WorkRegex $WORK_DEFAULT_PATTERN }
    $times = $raw.intervalos
    [ordered]@{
        invalid    = $false
        workspace  = $folder
        padrao     = $patternText
        regex      = $regex
        fixados    = (Get-WorkIdList $raw.fixados)
        ocultos    = (Get-WorkIdList $raw.ocultos)
        podeMarcar = ($raw.podeMarcar -is [bool] -and $raw.podeMarcar)
        andamento  = (Get-WorkSeconds $(if ($times) { $times.andamento }) 15 300 30)
        parado     = (Get-WorkSeconds $(if ($times) { $times.parado }) 60 3600 300)
    }
}

$WORK_HEAD_REGEX = New-Object System.Text.RegularExpressions.Regex -ArgumentList '^ref:\s*refs/heads/(.+?)\s*$'
$script:workHeadCache = New-Object System.Collections.Hashtable -ArgumentList ([StringComparer]::OrdinalIgnoreCase)   # caminho do HEAD -> @(data de gravação, branch)

# Branch do repositório (HEAD em refs/heads/<nome>) ou $null (sem .git, HEAD solto, ilegível).
# O HEAD só é lido de novo quando a data de gravação muda (cache em memória: a leitura é o que mais custa)
function Get-WorkBranch([string]$repo) {
    try {
        $dot = $repo + '\.git'
        $headFile = $null
        if ([IO.Directory]::Exists($dot)) { $headFile = $dot + '\HEAD' }
        elseif ([IO.File]::Exists($dot)) { $gitDir = Resolve-GitDir $repo; if ($gitDir) { $headFile = [IO.Path]::Combine($gitDir, 'HEAD') } }
        if (-not $headFile) { return $null }
        $stamp = [IO.File]::GetLastWriteTimeUtc($headFile).Ticks
        $hit = $script:workHeadCache[$headFile]
        if ($hit -and $hit[0] -eq $stamp) { return $hit[1] }
        $branch = $null
        if ([IO.File]::Exists($headFile)) {
            $m = $WORK_HEAD_REGEX.Match([IO.File]::ReadAllText($headFile).Trim())
            if ($m.Success) { $branch = $m.Groups[1].Value }
        }
        $script:workHeadCache[$headFile] = @($stamp, $branch)
        return $branch
    } catch {}
    $null
}

# Tickets do workspace e dos fixados. Só as subpastas diretas (até $WORK_SCAN_MAX), sem rodar o git.
# Devolve @{ tickets = @(@{ id; repos; pinned }) ordenados (mais repositórios, fixados, id) e cortados em $WORK_MAX_ITEMS; missing = pasta configurada e ausente }
function Find-WorkTickets([string]$folder, $regex, [string[]]$pinned = @(), [string[]]$hidden = @()) {
    $counts = New-Object 'System.Collections.Generic.Dictionary[string,int]' -ArgumentList ([StringComparer]::Ordinal)
    $missing = $false
    if ($folder) {
        $dirs = $null
        try { if ([IO.Directory]::Exists($folder)) { $dirs = [IO.Directory]::GetDirectories($folder) } } catch { $dirs = $null }
        if ($null -eq $dirs) { $missing = $true }
        else {
            [Array]::Sort($dirs, [StringComparer]::OrdinalIgnoreCase)
            $total = [math]::Min($dirs.Length, $WORK_SCAN_MAX)
            for ($i = 0; $i -lt $total; $i++) {
                $branch = Get-WorkBranch $dirs[$i]
                if (-not $branch -or $branch -cnotmatch $WORK_ID_PATTERN) { continue }
                $hit = $false
                try { $hit = $regex.IsMatch($branch) } catch { $hit = $false }
                if (-not $hit) { continue }
                if ($counts.ContainsKey($branch)) { $counts[$branch]++ } else { $counts[$branch] = 1 }
            }
        }
    }
    # Ordem por chave de texto (mais repositórios, fixado, id): o Sort-Object custaria mais que a varredura
    $keys = New-Object System.Collections.Generic.List[string]
    $list = New-Object System.Collections.Generic.List[object]
    foreach ($k in $counts.Keys) {
        if ($hidden -ccontains $k) { continue }
        $isPinned = $pinned -ccontains $k
        $keys.Add(('{0:D4}{1}{2}' -f (9999 - $counts[$k]), $(if ($isPinned) { 0 } else { 1 }), $k))
        $list.Add(@{ id = $k; repos = $counts[$k]; pinned = $isPinned })
    }
    foreach ($p in $pinned) {
        if ($counts.ContainsKey($p) -or $hidden -ccontains $p) { continue }
        $keys.Add(('{0:D4}0{1}' -f 9999, $p))
        $list.Add(@{ id = $p; repos = 0; pinned = $true })
    }
    $keyArray = $keys.ToArray()
    $itemArray = $list.ToArray()
    [Array]::Sort($keyArray, $itemArray, [StringComparer]::Ordinal)
    $total = [math]::Min($itemArray.Length, $WORK_MAX_ITEMS)
    $top = New-Object object[] $total
    [Array]::Copy($itemArray, $top, $total)
    @{ tickets = $top; missing = $missing }
}

# Um item da saída do adaptador (pt) -> campos da interface (en), validados
function ConvertTo-WorkItem($raw) {
    $links = New-Object System.Collections.Generic.List[object]
    foreach ($l in @($raw.links)) {
        if ($links.Count -ge 4) { break }
        if ($null -eq $l -or -not (Test-WorkUrl $l.url)) { continue }
        $label = ConvertTo-WorkText $l.rotulo 24
        if (-not $label) { $label = 'Link' }
        $links.Add([ordered]@{ label = $label; url = [string]$l.url })
    }
    $marks = New-Object System.Collections.Generic.List[string]
    foreach ($a in @($raw.acoes)) {
        foreach ($s in $WORK_MARKS) { if ($a -is [string] -and $a -ceq "marcar:$s" -and -not $marks.Contains($s)) { $marks.Add($s) } }
    }
    $title = ConvertTo-WorkText $raw.titulo 120
    [ordered]@{
        title     = $(if ($title) { $title } else { $null })
        status    = (Get-WorkStatus $raw.status)
        phase     = (Get-WorkEnum $WORK_PHASES $raw.fase)
        phaseText = (ConvertTo-WorkText $raw.faseTexto 120)
        container = (Get-WorkEnum $WORK_CONTAINERS $raw.container)
        done      = ($raw.fim -is [bool] -and $raw.fim)
        links     = $links.ToArray()
        marks     = $marks.ToArray()
    }
}

function New-WorkFailure([string]$code, [string]$message) {
    [ordered]@{ ok = $false; code = $code; message = $message; help = $null; item = $null; result = $null }
}

# Saída do adaptador -> @{ ok; code; message; help; item (status); result (mark) }.
# Aceita BOM e linhas de ruído antes: vale a última linha que começa com "{". code: um de $WORK_ERROR_CODES ou 'adapter' (saída inválida)
function ConvertFrom-WorkOutput([string]$text, [string]$id, [string]$kind) {
    if ($null -eq $text) { $text = '' }
    if ($text.Length -gt $WORK_OUTPUT_MAX) { return (New-WorkFailure 'adapter' 'saída grande demais') }
    $text = $text.Replace([string][char]0xFEFF, '')
    $line = $null
    foreach ($l in ($text -split "`r?`n")) { if ($l.TrimStart().StartsWith('{')) { $line = $l } }
    if (-not $line) { return (New-WorkFailure 'adapter' 'saída sem JSON') }
    $o = $null
    try { $o = $line | ConvertFrom-Json } catch { return (New-WorkFailure 'adapter' 'JSON inválido') }
    if ($o -isnot [System.Management.Automation.PSCustomObject]) { return (New-WorkFailure 'adapter' 'JSON inválido') }
    if (-not ($o.formato -is [int] -and $o.formato -eq 1)) { return (New-WorkFailure 'adapter' 'formato desconhecido') }
    if ($o.erro) {
        $code = [string]$o.erro.codigo
        if ($WORK_ERROR_CODES -cnotcontains $code) { $code = 'ERRO' }
        $fail = New-WorkFailure $code (ConvertTo-WorkText $o.erro.mensagem 200)
        $help = ConvertTo-WorkText $o.erro.ajuda 300
        if ($help) { $fail.help = $help }
        return $fail
    }
    if ($kind -eq 'mark') {
        $r = $o.resultado
        if (-not $r -or [string]$r.id -cne $id) { return (New-WorkFailure 'adapter' 'resultado de outro ticket') }
        $newStatus = Get-WorkStatus $r.status
        if (-not $newStatus) { return (New-WorkFailure 'adapter' 'status inválido') }
        return [ordered]@{ ok = $true; code = $null; message = $null; help = $null; item = $null; result = [ordered]@{ previous = (Get-WorkStatus $r.statusAnterior); status = $newStatus } }
    }
    $first = @($o.itens) | Select-Object -First 1
    if ($null -eq $first -or [string]$first.id -cne $id) { return (New-WorkFailure 'adapter' 'item de outro ticket') }
    [ordered]@{ ok = $true; code = $null; message = $null; help = $null; item = (ConvertTo-WorkItem $first); result = $null }
}

# Próxima consulta de um ticket (s): build rodando = intervalos.andamento; parado ou ainda sem leitura = intervalos.parado
function Get-WorkNextDelay($done, $cfg) {
    if ($done -eq $false) { return [int]$cfg.andamento }
    [int]$cfg.parado
}

# Tela bloqueada: existe o processo da tela de logon
function Test-WorkLocked {
    $procs = [System.Diagnostics.Process]::GetProcessesByName('LogonUI')
    $found = $procs.Length -gt 0
    foreach ($p in $procs) { $p.Dispose() }
    $found
}

# Alguma rede ligada (com adaptador virtual fica sempre verdadeiro: o SEM_REDE do adaptador cobre)
function Test-WorkOnline { [System.Net.NetworkInformation.NetworkInterface]::GetIsNetworkAvailable() }

# Por que as consultas estão pausadas ($null = não estão)
function Get-WorkPauseReason {
    if ($script:gameOn) { return 'game' }
    if ($script:notchFsHidden) { return 'fullscreen' }
    if (Test-WorkLocked) { return 'locked' }
    if ($script:workOfflineUntil -and [DateTime]::UtcNow -lt $script:workOfflineUntil) { return 'offline' }
    if (-not (Test-WorkOnline)) { return 'offline' }
    $null
}

# Trecho do stderr para o log: até 200 caracteres, numa linha, sem endereços
function Get-WorkStderrSnippet([string]$text) {
    $s = (([string]$text) -replace '\s+', ' ').Trim()
    $s = $s -replace '(?i)\b[a-z][a-z0-9+.-]*://\S*', '<endereço>'
    $s = $s -replace '(?i)\bwww\.\S+', '<endereço>'
    if ($s.Length -gt 200) { $s = $s.Substring(0, 200) }
    $s
}

# ---------- Estado para a interface ----------

function Get-WorkIso { [DateTimeOffset]::Now.ToString('o') }

# Um ticket no formato da interface (lib/work.ts › WorkItem)
function Get-WorkUiItem($rec) {
    $d = $rec.data
    $known = $null
    if ($d -and $d.status) { $known = $d.status } elseif ($script:workKnownStatus.Contains($rec.id)) { $known = $script:workKnownStatus[$rec.id] }
    [ordered]@{
        id        = $rec.id
        title     = $(if ($d) { $d.title } else { $null })
        status    = $known
        phase     = $(if ($d) { $d.phase } else { 'none' })
        phaseText = $(if ($d) { $d.phaseText } else { '' })
        container = $(if ($d) { $d.container } else { 'none' })
        done      = [bool]($d -and $d.done)
        links     = @($(if ($d) { $d.links }))
        marks     = @($(if ($d) { $d.marks }))
        repos     = [int]$rec.repos
        pinned    = [bool]$rec.pinned
        checkedAt = $rec.checkedAt
        error     = $rec.error
    }
}

# Mensagem work (lib/work.ts › WorkState)
function Get-WorkState {
    $items = foreach ($id in $script:workOrder) { if ($script:workRecords.Contains($id)) { Get-WorkUiItem $script:workRecords[$id] } }
    $checking = $null
    if ($script:workRun -and $script:workRun.job.kind -eq 'status') { $checking = $script:workRun.job.id }
    $err = $script:workLoginError
    if (-not $err) { $err = $script:workConfigError }
    [ordered]@{
        type       = 'work'
        configured = [bool]$script:workOn
        items      = @($items)
        checking   = $checking
        updatedAt  = $script:workUpdatedAt
        paused     = $script:workPaused
        error      = $err
        canMark    = [bool]($script:workOn -and $script:workConfig -and -not $script:workConfig.invalid -and $script:workConfig.podeMarcar)
        action     = $script:workAction
    }
}

# Manda o estado se mudou (-Force: manda sempre, a interface pode ter recarregado)
function Send-Work([switch]$Force) {
    $state = Get-WorkState
    $json = ConvertTo-Json -InputObject $state -Depth 6 -Compress
    if (-not $Force -and $json -ceq $script:workLastJson) { return }
    $script:workLastJson = $json
    Send-ToUi $state
}

# ---------- Lista de tickets ----------

# Relê o config; $false = sem config válido (nada roda)
function Update-WorkConfig {
    $cfg = Read-WorkConfig
    if (-not $cfg -or $cfg.invalid) {
        if (-not $script:workConfigBad) { Write-NotchLog "Trabalho: config.json $(if ($cfg) { 'ilegível' } else { 'não encontrado' }); nada roda" }
        $script:workConfigBad = $true
        $script:workConfig = $null
        $script:workConfigError = [ordered]@{ code = 'config'; message = 'O config do trabalho está ilegível'; help = $null }
        return $false
    }
    if ($script:workConfigBad) { Write-NotchLog 'Trabalho: config.json lido de novo'; $script:workConfigError = $null; $script:workNextScan = $null }
    $script:workConfigBad = $false
    $script:workConfig = $cfg
    $true
}

# Varre o workspace e monta a lista (itens novos vencem agora; os que saíram somem da fila)
function Update-WorkTickets {
    $cfg = $script:workConfig
    $nowUtc = [DateTime]::UtcNow
    foreach ($k in @($script:workHidden.Keys)) { if ($script:workHidden[$k] -le $nowUtc) { $script:workHidden.Remove($k) } }
    $hiddenIds = @($cfg.ocultos) + @($script:workHidden.Keys)
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $found = Find-WorkTickets $cfg.workspace $cfg.regex @($cfg.fixados) $hiddenIds
    $script:workScanMs = $sw.ElapsedMilliseconds
    if ($found.missing) {
        if (-not $script:workConfigError) { Write-NotchLog 'Trabalho: a pasta do workspace não existe; só os fixados' }
        $script:workConfigError = [ordered]@{ code = 'config'; message = 'A pasta do workspace não existe'; help = $null }
    } else { $script:workConfigError = $null }
    $ids = New-Object System.Collections.Generic.List[string]
    foreach ($t in $found.tickets) {
        $ids.Add($t.id)
        if ($script:workRecords.Contains($t.id)) {
            $script:workRecords[$t.id].repos = $t.repos
            $script:workRecords[$t.id].pinned = $t.pinned
        } else {
            $script:workRecords[$t.id] = @{ id = $t.id; repos = $t.repos; pinned = $t.pinned; data = $null; checkedAt = $null; checkedUtc = $null; error = $null; done = $null; nextAt = $nowUtc }
        }
    }
    foreach ($k in @($script:workRecords.Keys)) { if (-not $ids.Contains($k)) { $script:workRecords.Remove($k) } }
    $script:workOrder = $ids.ToArray()
    for ($i = $script:workQueue.Count - 1; $i -ge 0; $i--) {
        $job = $script:workQueue[$i]
        if ($job.kind -eq 'status' -and -not $ids.Contains($job.id)) { $script:workQueue.RemoveAt($i) }
    }
    $script:workNextScan = $nowUtc.AddSeconds($cfg.parado)
}

# Tira da fila as consultas (as ações ficam)
function Clear-WorkStatusQueue {
    for ($i = $script:workQueue.Count - 1; $i -ge 0; $i--) { if ($script:workQueue[$i].kind -eq 'status') { $script:workQueue.RemoveAt($i) } }
}

# Põe uma consulta no fim da fila (se ainda não está nela nem rodando)
function Add-WorkStatusJob([string]$id) {
    if ($script:workRun -and $script:workRun.job.id -ceq $id -and $script:workRun.job.kind -eq 'status') { return }
    foreach ($job in $script:workQueue) { if ($job.kind -eq 'status' -and $job.id -ceq $id) { return } }
    $script:workQueue.Add(@{ kind = 'status'; id = $id; status = $null })
}

# ---------- Agenda ----------

# Um tique da agenda (o $workTimer chama; os testes também). -Force: "Atualizar agora" (varre, vence tudo e ignora a pausa)
function Invoke-WorkTick([switch]$Force) {
    if (-not $script:workOn) { return }
    if (-not (Update-WorkConfig)) {
        $script:workOrder = @(); $script:workRecords.Clear(); Clear-WorkStatusQueue; $script:workPaused = $null
        Send-Work; Set-WorkTimer; return
    }
    $nowUtc = [DateTime]::UtcNow
    if ($Force -or ($script:workOfflineUntil -and $nowUtc -ge $script:workOfflineUntil)) { $script:workOfflineUntil = $null }
    $reason = $null
    if (-not $Force) { $reason = Get-WorkPauseReason }
    $script:workPaused = $reason
    if ($reason) { Clear-WorkStatusQueue; Send-Work; Set-WorkTimer; return }
    if ($Force -or -not $script:workNextScan -or $nowUtc -ge $script:workNextScan) { Update-WorkTickets; $nowUtc = [DateTime]::UtcNow }
    foreach ($id in $script:workOrder) {
        $rec = $script:workRecords[$id]
        if ($Force -or $rec.nextAt -le $nowUtc) { Add-WorkStatusJob $id }
    }
    Start-WorkNext
    Send-Work
    Set-WorkTimer
}

# Reagenda o $workTimer para o próximo vencimento (entre 5 e 300 s; pausado ou sem config: $WORK_PAUSE_S)
function Set-WorkTimer {
    if (-not $script:workOn -or -not $workTimer) { return }
    $seconds = $WORK_PAUSE_S
    if (-not $script:workPaused -and $script:workConfig) {
        $nowUtc = [DateTime]::UtcNow
        $next = $script:workNextScan
        foreach ($id in $script:workOrder) { $at = $script:workRecords[$id].nextAt; if (-not $next -or $at -lt $next) { $next = $at } }
        $seconds = 300
        if ($next) { $seconds = [int][math]::Ceiling(($next - $nowUtc).TotalSeconds) }
        $seconds = [math]::Min(300, [math]::Max(5, [int]$seconds))
    }
    $workTimer.Stop()
    $workTimer.Interval = [TimeSpan]::FromSeconds($seconds)
    $workTimer.Start()
}

# Liga o módulo: primeira rodada em $WORK_FIRST_S
function Start-WorkSchedule {
    if ($script:workOn) { return }
    $script:workOn = $true
    $script:workLastJson = $null
    [void](Update-WorkConfig)
    $script:workNextScan = $null
    if ($workTimer) {
        $workTimer.Stop()
        $workTimer.Interval = [TimeSpan]::FromSeconds($WORK_FIRST_S)
        $workTimer.Start()
    }
}

# Desliga o módulo: para os timers, mata a execução em andamento e esquece o estado
function Stop-Work {
    if ($workTimer) { $workTimer.Stop() }
    if ($workPoll) { $workPoll.Stop() }
    $run = $script:workRun
    $script:workRun = $null
    if ($run) { Stop-WorkProcess $run.proc; try { $run.proc.Dispose() } catch {} }
    $script:workQueue.Clear()
    $script:workOn = $false
    $script:workRecords.Clear()
    $script:workOrder = @()
    $script:workPaused = $null
    $script:workOfflineUntil = $null
    $script:workLoginError = $null
    $script:workConfigError = $null
    $script:workAction = $null
    $script:workNextScan = $null
    $script:workUpdatedAt = $null
}

# ---------- Execução do adaptador ----------

# Começa a próxima da fila (se nada está rodando)
function Start-WorkNext {
    while (-not $script:workRun -and $script:workQueue.Count) {
        $job = $script:workQueue[0]
        $script:workQueue.RemoveAt(0)
        if ($job.kind -eq 'status' -and -not $script:workRecords.Contains($job.id)) { continue }
        if (Start-WorkRun $job) { return }
    }
    if (-not $script:workRun -and $workPoll) { $workPoll.Stop() }
}

# Abre o adaptador para um pedido, sem janela e sem esperar. Linha de comando sem texto livre: id conferido e status da lista fixa
function Start-WorkRun($job) {
    if (-not (Test-WorkId $job.id)) { return $false }
    $argText = $null
    if ($job.kind -eq 'mark') {
        if ($WORK_MARKS -cnotcontains $job.status) { return $false }
        $argText = "marcar $($job.id) $($job.status)"
    } else { $argText = "status $($job.id)" }
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $PS51
    $psi.Arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$WORK_ADAPTER`" $argText"
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = New-Object Text.UTF8Encoding $false
    $psi.StandardErrorEncoding = New-Object Text.UTF8Encoding $false
    $psi.WorkingDirectory = $WORK_FOLDER
    try {
        $proc = [System.Diagnostics.Process]::Start($psi)
        try { $proc.PriorityClass = [System.Diagnostics.ProcessPriorityClass]::BelowNormal } catch {}
        $script:workRun = @{ job = $job; proc = $proc; out = $proc.StandardOutput.ReadToEndAsync(); err = $proc.StandardError.ReadToEndAsync(); started = [DateTime]::UtcNow; exitedAt = $null }
    } catch {
        Write-NotchLog "Trabalho: não abriu o adaptador ($($_.Exception.GetType().Name))"
        $script:workRun = @{ job = $job; proc = $null; out = $null; err = $null; started = [DateTime]::UtcNow; exitedAt = $null }
        Complete-WorkRun 'adapter'
        return $false
    }
    if ($workPoll) { $workPoll.Start() }
    $true
}

# Um tique do $workPoll (os testes chamam direto): terminou? estourou o tempo? saiu e a saída não fecha?
function Step-WorkRunner {
    $run = $script:workRun
    if (-not $run) { if ($workPoll) { $workPoll.Stop() }; return }
    $exited = $true
    try { $exited = $run.proc.HasExited } catch { $exited = $true }
    $nowUtc = [DateTime]::UtcNow
    if ($exited -and $run.out.IsCompleted -and $run.err.IsCompleted) { Complete-WorkRun $null; return }
    if ($exited) {
        if (-not $run.exitedAt) { $run.exitedAt = $nowUtc }
        elseif (($nowUtc - $run.exitedAt).TotalMilliseconds -ge $WORK_EXIT_WAIT_MS) { Stop-WorkProcess $run.proc; Complete-WorkRun 'adapter'; return }
    }
    if (($nowUtc - $run.started).TotalMilliseconds -ge $WORK_TIMEOUT_MS) { Stop-WorkProcess $run.proc; Complete-WorkRun 'timeout' }
}

# Encerra o processo e a árvore dele (taskkill /T /F sem janela, até 2 s; Kill() se falhar)
function Stop-WorkProcess($proc) {
    if (-not $proc) { return }
    try { if ($proc.HasExited) { return } } catch { return }
    try {
        $kill = New-Object System.Diagnostics.ProcessStartInfo
        $kill.FileName = Join-Path $env:WINDIR 'System32\taskkill.exe'
        $kill.Arguments = "/PID $($proc.Id) /T /F"
        $kill.UseShellExecute = $false
        $kill.CreateNoWindow = $true
        $kill.RedirectStandardOutput = $true
        $kill.RedirectStandardError = $true
        $k = [System.Diagnostics.Process]::Start($kill)
        [void]$k.WaitForExit(2000)
        $k.Dispose()
    } catch { Write-NotchLog "Trabalho: taskkill: $($_.Exception.GetType().Name)" }
    try { if (-not $proc.HasExited) { $proc.Kill() } } catch {}
}

# Fecha a execução: lê a saída, aplica no ticket (ou na ação), registra no log e começa a próxima.
# $forced: 'timeout' (estourou o tempo) ou 'adapter' (não abriu ou a saída não fechou)
function Complete-WorkRun([string]$forced) {
    $run = $script:workRun
    if (-not $run) { return }
    $script:workRun = $null
    $stdout = ''; $stderr = ''
    if (-not $forced) {
        try { if ($run.out -and $run.out.IsCompleted -and -not $run.out.IsFaulted) { $stdout = [string]$run.out.Result } } catch {}
        try { if ($run.err -and $run.err.IsCompleted -and -not $run.err.IsFaulted) { $stderr = [string]$run.err.Result } } catch {}
    }
    try { if ($run.proc) { $run.proc.Dispose() } } catch {}
    $job = $run.job
    $parsed = $(if ($forced) { New-WorkFailure $(if ($forced -eq 'timeout') { 'TEMPO' } else { 'adapter' }) $forced } else { ConvertFrom-WorkOutput $stdout $job.id $job.kind })
    if (-not $parsed.ok -and $parsed.code -in 'adapter', 'ERRO', 'TEMPO') {
        $line = "Trabalho: $($job.id) $(if ($job.kind -eq 'mark') { "marcar $($job.status)" } else { 'consulta' }) falhou ($($parsed.code)$(if ($parsed.code -eq 'adapter' -and $parsed.message) { ": $($parsed.message)" }))"
        $snippet = Get-WorkStderrSnippet $stderr
        if ($snippet) { $line += ", stderr: $snippet" }
        Write-NotchLog $line
    }
    if ($job.kind -eq 'mark') { Complete-WorkMark $job $parsed } else { Complete-WorkStatus $job $parsed }
    Start-WorkNext
    Send-Work
    Set-WorkTimer
}

# Resultado de uma consulta aplicado no ticket
function Complete-WorkStatus($job, $parsed) {
    $cfg = $script:workConfig
    $nowUtc = [DateTime]::UtcNow
    $rec = $null
    if ($script:workRecords.Contains($job.id)) { $rec = $script:workRecords[$job.id] }
    if ($parsed.ok) {
        $script:workLoginError = $null
        $script:workUpdatedAt = Get-WorkIso
        if (-not $rec) { return }
        $rec.data = $parsed.item
        $rec.checkedAt = $script:workUpdatedAt
        $rec.checkedUtc = $nowUtc
        $rec.error = $null
        $rec.done = [bool]$parsed.item.done
        $rec.nextAt = $nowUtc.AddSeconds((Get-WorkNextDelay $rec.done $cfg))
        return
    }
    switch ($parsed.code) {
        'NAO_EXISTE' {
            $script:workHidden[$job.id] = $nowUtc.AddMinutes($WORK_HIDE_MIN)
            Write-NotchLog "Trabalho: $($job.id) não existe no serviço; escondido por $WORK_HIDE_MIN min"
            if ($rec) { $script:workRecords.Remove($job.id) }
            $script:workOrder = @($script:workOrder | Where-Object { $_ -cne $job.id })
        }
        'SEM_LOGIN' {
            if (-not $script:workLoginError) { Write-NotchLog 'Trabalho: sem login no serviço; tenta de novo no próximo ciclo' }
            $script:workLoginError = [ordered]@{ code = 'login'; message = $(if ($parsed.message) { $parsed.message } else { 'Sem login no serviço do trabalho' }); help = $parsed.help }
            Clear-WorkStatusQueue
            $later = $nowUtc.AddSeconds($cfg.parado)
            foreach ($r in $script:workRecords.Values) { if ($r.nextAt -lt $later) { $r.nextAt = $later } }
        }
        'SEM_REDE' {
            if (-not $script:workOfflineUntil) { Write-NotchLog 'Trabalho: o adaptador disse sem rede; pausa até o próximo ciclo' }
            $script:workOfflineUntil = $nowUtc.AddSeconds($cfg.parado)
            $script:workPaused = 'offline'
            Clear-WorkStatusQueue
        }
        default {
            if (-not $rec) { return }
            $rec.error = $(if ($parsed.code -eq 'TEMPO') { 'timeout' } else { 'adapter' })
            $rec.nextAt = $nowUtc.AddSeconds((Get-WorkNextDelay $rec.done $cfg))
        }
    }
}

# Resultado de uma ação de status
function Complete-WorkMark($job, $parsed) {
    $act = [ordered]@{ id = $job.id; status = $job.status; state = 'ok'; previous = $null; error = $null; at = (Get-WorkIso) }
    if ($parsed.ok) {
        $act.previous = $parsed.result.previous
        $script:workKnownStatus[$job.id] = $parsed.result.status
        if ($script:workRecords.Contains($job.id) -and $script:workRecords[$job.id].data) { $script:workRecords[$job.id].data.status = $parsed.result.status }
        Write-NotchLog "Trabalho: $($job.id) marcado $(if ($act.previous) { $act.previous } else { '?' }) -> $($parsed.result.status)"
    } else {
        $act.state = 'error'
        $act.error = switch ($parsed.code) { 'CONFLITO' { 'conflict' } 'SEM_LOGIN' { 'login' } 'TEMPO' { 'timeout' } default { 'failed' } }
        if ($parsed.code -eq 'SEM_LOGIN') { $script:workLoginError = [ordered]@{ code = 'login'; message = $(if ($parsed.message) { $parsed.message } else { 'Sem login no serviço do trabalho' }); help = $parsed.help } }
        if ($parsed.code -notin 'adapter', 'ERRO', 'TEMPO') { Write-NotchLog "Trabalho: $($job.id) marcar $($job.status) falhou ($($parsed.code))" }
    }
    $script:workAction = $act
}

# ---------- Ações da interface ----------

# Pede para marcar o status: só com podeMarcar, status da lista fixa e oferecido pelo adaptador naquele ticket, uma ação por vez
function Request-WorkMark([string]$id, [string]$status) {
    $validStatus = $(if ($WORK_MARKS -ccontains $status) { $status } else { $null })
    $refuse = { param($why) $script:workAction = [ordered]@{ id = $(if (Test-WorkId $id) { $id } else { '' }); status = $validStatus; state = 'error'; previous = $null; error = $why; at = (Get-WorkIso) } }
    $cfg = $script:workConfig
    $rec = $null
    if ($script:workRecords.Contains($id)) { $rec = $script:workRecords[$id] }
    $busy = ($script:workRun -and $script:workRun.job.kind -eq 'mark') -or @($script:workQueue | Where-Object { $_.kind -eq 'mark' }).Count -gt 0
    if (-not $cfg -or -not $cfg.podeMarcar -or -not $validStatus -or -not $rec -or -not $rec.data -or @($rec.data.marks) -cnotcontains $validStatus) {
        & $refuse 'refused'
        Write-NotchLog "Trabalho: marcar recusado ($(if (Test-WorkId $id) { $id } else { 'id inválido' }))"
    } elseif ($busy) {
        & $refuse 'busy'
    } else {
        $script:workAction = [ordered]@{ id = $id; status = $validStatus; state = 'running'; previous = $null; error = $null; at = (Get-WorkIso) }
        $script:workQueue.Insert(0, @{ kind = 'mark'; id = $id; status = $validStatus })
        Start-WorkNext
    }
    Send-Work
}

# URL que pode ser aberta ou copiada: exatamente um dos links do ticket na última leitura
function Test-WorkKnownLink([string]$id, [string]$url) {
    if (-not $script:workRecords.Contains($id) -or -not (Test-WorkUrl $url)) { return $false }
    $d = $script:workRecords[$id].data
    if (-not $d) { return $false }
    foreach ($l in @($d.links)) { if ($l.url -ceq $url) { return $true } }
    $false
}

function Open-WorkLink([string]$id, [string]$url) {
    if (-not (Test-WorkKnownLink $id $url)) { Write-NotchLog 'Trabalho: link recusado'; return }
    try { Start-Process $url } catch { Write-NotchLog "Trabalho (abrir link): $($_.Exception.GetType().Name)" }
}

# Copia para a área de transferência (os testes trocam esta função)
function Set-WorkClipboard([string]$text) {
    try { [System.Windows.Clipboard]::SetText($text) } catch { Write-NotchLog "Trabalho (copiar): $($_.Exception.GetType().Name)" }
}

function Invoke-WorkAction($msg) {
    switch ([string]$msg.type) {
        'workWatch' {
            if (-not [bool]$msg.on -or -not $script:workOn) { return }
            # Aba apareceu: leitura velha vence agora (e a lista é varrida de novo)
            $limit = [DateTime]::UtcNow.AddSeconds(-$WORK_STALE_S)
            $stale = $false
            foreach ($rec in $script:workRecords.Values) { if (-not $rec.checkedUtc -or $rec.checkedUtc -lt $limit) { $rec.nextAt = [DateTime]::UtcNow; $stale = $true } }
            if ($stale -or -not $script:workOrder.Count) { $script:workNextScan = $null }
            Send-Work -Force
            Invoke-WorkTick
        }
        'workRefresh' { Invoke-WorkTick -Force }
        'workOpen'    { Open-WorkLink ([string]$msg.id) ([string]$msg.url) }
        'workCopy' {
            if ($msg.help -eq $true) {
                if ($script:workLoginError -and $script:workLoginError.help) { Set-WorkClipboard ([string]$script:workLoginError.help) }
            } elseif (Test-WorkKnownLink ([string]$msg.id) ([string]$msg.url)) { Set-WorkClipboard ([string]$msg.url) }
            else { Write-NotchLog 'Trabalho: copiar recusado' }
        }
        'workMark'    { Request-WorkMark ([string]$msg.id) ([string]$msg.status) }
    }
}

$workPoll = New-Object System.Windows.Threading.DispatcherTimer
$workPoll.Interval = [TimeSpan]::FromMilliseconds(250)
$workPoll.Add_Tick({ try { Step-WorkRunner } catch { $workPoll.Stop(); Write-NotchLog "Trabalho: $_" } })

$workTimer = New-Object System.Windows.Threading.DispatcherTimer
$workTimer.Interval = [TimeSpan]::FromSeconds($WORK_FIRST_S)
$workTimer.Add_Tick({ try { Invoke-WorkTick } catch { Write-NotchLog "Trabalho: $_" } })
