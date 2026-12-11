# ---------- IMPRESSORA 3D (OctoPrint) ----------
# Estado da impressora (OctoPrint) na tela Note › Impressora: estado, % e tempo restante, temperaturas do bico e da mesa.
# Avisa "aquecida e parada há N min" (uma vez por episódio) e "impressão terminou". A única ação que muda a impressora é "esfriar tudo".
# Configuração só nesta máquina: octoprint.json na pasta de dados (formato: CONTRATOS.md §3). Sem o arquivo não faz nenhuma chamada de rede.
# HTTP no printer.cs, numa thread de fundo (o DNS do .local fora de casa pode levar segundos e não trava a interface).
# O $printerPoll (200 ms) só fica ligado com leitura ou ação em andamento. Modo Jogo e tela cheia NÃO pausam (só leitura, thread de fundo).
# A chave de API fica só aqui no host ($script:printerConfig.key): a interface recebe hasKey e nada mais.
# Log: só status, tipo de erro, código HTTP e fase. Nunca endereço, chave, nome do arquivo impresso, corpo da resposta ou texto de exceção.
# Mensagens: printerWatch | printerAction (U->H); printer (H->U). Contrato: CONTRATOS.md §2.10
# Testes: NOTCH_PRINTER_TIMEOUT_MS troca o tempo de cada chamada (200 a 10000 ms).
# Usa: $DATA, $win, Send-ToUi, Write-NotchLog (notch2.ps1), Invoke-NotchSound só pela interface (o som é da interface)

if ($script:csBundled -notcontains 'printer.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'printer.cs'))) } catch { Write-NotchLog "Impressora (compilar): $($_.Exception.GetType().Name)" } }

$PRINTER_CONFIG     = Join-Path $DATA 'octoprint.json'     # escrito pela pessoa
$PRINTER_TEMPLATE   = (@(
        '{'
        '  "url": "http://100.x.y.z:5000",'
        '  "urlReserva": "",'
        '  "apiKey": "",'
        '  "nome": "Ender 3 V3 SE",'
        '  "avisoMin": 15'
        '}'
    ) -join "`n")   # modelo para copiar (sem chave nem endereço de verdade)
$PRINTER_TIMEOUT_MS = $(if ([int]$env:NOTCH_PRINTER_TIMEOUT_MS -ge 200 -and [int]$env:NOTCH_PRINTER_TIMEOUT_MS -le 10000) { [int]$env:NOTCH_PRINTER_TIMEOUT_MS } else { 3000 })   # tempo de cada chamada
$PRINTER_SLOW_S     = 60       # leitura normal
$PRINTER_FAST_S     = 5        # tela aberta e OctoPrint respondendo
$PRINTER_FIRST_S    = 5        # primeira leitura depois de o módulo ligar
$PRINTER_RETRY_S    = 2        # depois de trocar para o endereço reserva
$PRINTER_MIN_GAP_S  = 2        # "Atualizar" com leitura mais nova que isso é ignorado
$PRINTER_CONFIG_MAX = 4096     # arquivo maior que isso é recusado
$PRINTER_FINISH_MIN = 99.5     # % mínima para "terminou" (abaixo disso foi cancelada)
$PRINTER_ACTIONS    = 'cool', 'refresh', 'copyTemplate'
$PRINTER_COOL_CALLS = @(       # únicos corpos que o host manda: zera o alvo do bico e da mesa
    @{ path = '/api/printer/tool'; body = '{"command":"target","targets":{"tool0":0}}' }
    @{ path = '/api/printer/bed';  body = '{"command":"target","target":0}' }
)

$script:printerOn         = $false   # módulo ligado
$script:printerConfig     = $null    # último Read-PrinterConfig (com a chave: nunca sai daqui)
$script:printerConfigStamp = $null   # data de gravação + tamanho do arquivo na última leitura
$script:printerGen        = 0        # troca a cada arquivo novo: leitura de config antiga é descartada
$script:printerJob        = $null    # @{ job; kind = read | cool; count; timeoutMs; withVersion; abandoned; gen }
$script:printerCoolPending = $false  # esfriar pedido com leitura em andamento
$script:printerWatched    = $false   # tela Note › Impressora aberta
$script:printerRead       = $null    # última leitura (qualquer resultado)
$script:printerGood       = $null    # última leitura que o OctoPrint respondeu (ok ou disconnected)
$script:printerUpdatedAt  = $null    # ISO da última leitura boa
$script:printerReadAt     = $null    # UTC do fim da última leitura
$script:printerVersion    = $null    # versão do OctoPrint (lida de novo depois de erro)
$script:printerVersionShown = $null  # última versão lida (a tela continua mostrando durante um erro)
$script:printerEndpoint   = 'primary'
$script:printerFlipDone   = $false   # já trocou de endereço nesta rodada
$script:printerTracker    = @{ hotSince = $null; hotNotified = $false; lastPhase = $null }
$script:printerNotice     = $null    # último aviso (vai em toda mensagem até ser trocado)
$script:printerAction     = $null    # última ação (esfriar)
$script:printerLog        = @{ status = ''; netError = ''; endpoint = ''; phase = '' }
$script:printerLastJson   = $null    # última mensagem mandada (só manda se mudou)
$script:printerWatch      = $null    # vigia do octoprint.json

# ---------- Funções puras ----------

# Texto limpo: sem caracteres de controle, sem espaço nas pontas, até $max (sem partir um emoji ao meio)
function ConvertTo-PrinterText($value, [int]$max) {
    if ($null -eq $value -or $value -isnot [string]) { return '' }
    $s = ([string]$value) -replace '[\x00-\x1F\x7F-\x9F]', ''
    $s = $s.Trim()
    if ($s.Length -gt $max) {
        $cut = $max
        if ([char]::IsHighSurrogate($s[$cut - 1])) { $cut-- }
        $s = $s.Substring(0, $cut).TrimEnd()
    }
    $s
}

# Número finito dentro de [min, max] com 1 casa; outra coisa (texto, bool, NaN, fora do intervalo) = $null
function Get-PrinterNumber($value, [double]$min, [double]$max) {
    if ($null -eq $value -or $value -is [bool] -or $value -isnot [ValueType]) { return $null }
    $n = 0.0
    try { $n = [double]$value } catch { return $null }
    if ([double]::IsNaN($n) -or [double]::IsInfinity($n) -or $n -lt $min -or $n -gt $max) { return $null }
    [math]::Round($n, 1)
}

# Endereço do OctoPrint: http/https absoluto, host, sem usuário, sem ? e #, até 200; sem barra final. Inválido = $null
function ConvertTo-PrinterUrl($value) {
    if ($value -isnot [string]) { return $null }
    $s = $value.Trim()
    if (-not $s -or $s.Length -gt 200 -or $s -match '[\x00-\x20\x7F-\x9F?#]') { return $null }
    $uri = $null
    if (-not [Uri]::TryCreate($s, [UriKind]::Absolute, [ref]$uri)) { return $null }
    if ($uri.Scheme -ne 'http' -and $uri.Scheme -ne 'https') { return $null }
    if (-not $uri.Host -or $uri.UserInfo) { return $null }
    $s.TrimEnd('/')
}

# Chave de API: 16 a 128 letras, números, _ ou -; o placeholder COLE_... não vale. Inválida = $null
function Test-PrinterKey($value) {
    if ($value -isnot [string]) { return $null }
    $s = $value.Trim()
    if ($s -cmatch '^COLE_') { return $null }
    if ($s -cmatch '^[A-Za-z0-9_-]{16,128}$') { return $s }
    $null
}

# Lê octoprint.json. Devolve @{ state = missing | invalid | busy | ok; error; urls; key; name; hotMinutes; hasKey; hasFallback }
# error (com invalid): json | url | key | tooBig. O conteúdo do arquivo nunca vai para log nem mensagem
function Read-PrinterConfig([string]$path = $PRINTER_CONFIG) {
    $out = [ordered]@{ state = 'missing'; error = $null; urls = @(); key = $null; name = 'Impressora 3D'; hotMinutes = 15; hasKey = $false; hasFallback = $false }
    $info = New-Object System.IO.FileInfo $path
    if (-not $info.Exists) { return $out }
    $out.state = 'invalid'
    if ($info.Length -gt $PRINTER_CONFIG_MAX) { $out.error = 'tooBig'; return $out }
    $text = $null
    try { $text = [IO.File]::ReadAllText($path, [Text.Encoding]::UTF8) } catch { $out.state = 'busy'; return $out }   # gravando agora: tenta de novo
    $cfgRaw = $null
    try { $cfgRaw = $text | ConvertFrom-Json } catch { if ($Error.Count) { $Error.RemoveAt(0) } }   # a mensagem do erro traz um trecho do arquivo (e a chave): não fica no $Error
    if ($cfgRaw -isnot [System.Management.Automation.PSCustomObject]) { $out.error = 'json'; return $out }
    $mainUrl = ConvertTo-PrinterUrl $cfgRaw.url
    $backupUrl = $null
    $backupGiven = $false
    if ($null -ne $cfgRaw.urlReserva -and -not ($cfgRaw.urlReserva -is [string] -and -not $cfgRaw.urlReserva.Trim())) {
        $backupGiven = $true
        $backupUrl = ConvertTo-PrinterUrl $cfgRaw.urlReserva
    }
    $nameText = ConvertTo-PrinterText $cfgRaw.nome 30
    if ($nameText) { $out.name = $nameText }
    $minutes = Get-PrinterNumber $cfgRaw.avisoMin -1000000 1000000
    if ($null -ne $minutes) { $out.hotMinutes = [int][math]::Min(240.0, [math]::Max(1.0, [math]::Round($minutes))) }
    if (-not $mainUrl -or ($backupGiven -and -not $backupUrl)) { $out.error = 'url'; return $out }
    $keyText = Test-PrinterKey $cfgRaw.apiKey
    if (-not $keyText) { $out.error = 'key'; $out.urls = @($mainUrl); return $out }
    $out.state = 'ok'
    $out.urls = @($mainUrl)
    if ($backupUrl) { $out.urls = @($mainUrl, $backupUrl); $out.hasFallback = $true }
    $out.key = $keyText
    $out.hasKey = $true
    $out
}

# Fase da impressora pelos flags do OctoPrint (/api/printer › state.flags)
function Get-PrinterPhase($flags) {
    if ($null -eq $flags) { return 'other' }
    $has = { param($name) $flags.$name -eq $true }
    if ((& $has 'error') -or ((& $has 'closedOrError') -and -not (& $has 'operational'))) { return 'error' }
    if ((& $has 'pausing') -or (& $has 'paused')) { return 'paused' }
    if ((& $has 'printing') -or (& $has 'cancelling') -or (& $has 'finishing')) { return 'printing' }
    if ((& $has 'operational') -or (& $has 'ready')) { return 'operational' }
    'other'
}

# Corpo -> objeto (ou $null se não for JSON de objeto)
function ConvertFrom-PrinterBody($body) {
    if ($body -isnot [string] -or -not $body.Trim()) { return $null }
    $obj = $null
    try { $obj = $body | ConvertFrom-Json } catch { if ($Error.Count) { $Error.RemoveAt(0) } }
    if ($obj -is [System.Management.Automation.PSCustomObject]) { return $obj }
    $null
}

# Temperatura de uma ferramenta (tool0 ou bed): @{ actual; target }, 1 casa, finita entre -50 e 500
function Get-PrinterTemp($part) {
    @{ actual = (Get-PrinterNumber $part.actual -50 500); target = (Get-PrinterNumber $part.target -50 500) }
}

# Respostas do C# (versão opcional, /api/printer, /api/job) -> leitura:
# @{ status = ok | disconnected | auth | unreachable; netError; code; version; phase; stateText; tool; bed; progress; timeLeft; printTime; file }
function ConvertFrom-PrinterReplies($replies, [bool]$withVersion) {
    $out = [ordered]@{
        status = 'unreachable'; netError = $null; code = 0; version = $null; phase = $null; stateText = $null
        tool = @{ actual = $null; target = $null }; bed = @{ actual = $null; target = $null }
        progress = $null; timeLeft = $null; printTime = $null; file = $null
    }
    if ($null -eq $replies) { $out.netError = 'network'; return $out }
    $list = @($replies)
    if (-not $list.Count) { $out.netError = 'network'; return $out }
    # Sem resposta, redirecionamento e corpo grande demais
    foreach ($r in $list) {
        if ($r.Error -and $r.Error -ne 'skipped') {
            $out.netError = [string]$r.Error
            $out.code = [int]$r.Status
            return $out
        }
    }
    foreach ($r in $list) {
        if ($r.Status -eq 401 -or $r.Status -eq 403) { $out.status = 'auth'; $out.code = [int]$r.Status; return $out }
    }
    $bad = { $out.status = 'unreachable'; $out.netError = 'badResponse'; $out }
    $i = 0
    if ($withVersion) {
        $ver = $list[$i]; $i++
        if ($ver.Status -ne 200) { return (& $bad) }
        $verObj = ConvertFrom-PrinterBody $ver.Body
        if (-not $verObj) { return (& $bad) }
        $out.version = ConvertTo-PrinterText $verObj.server 40
        if (-not $out.version) { $out.version = $null }
    }
    if ($i -ge $list.Count) { return (& $bad) }
    $prn = $list[$i]; $i++
    $job = $null
    if ($i -lt $list.Count) { $job = $list[$i] }
    $jobObj = $null
    if ($job -and $job.Status -eq 200) { $jobObj = ConvertFrom-PrinterBody $job.Body }
    if ($prn.Status -eq 409) {
        $out.status = 'disconnected'; $out.code = 409
        if ($jobObj) { $t = ConvertTo-PrinterText $jobObj.state 80; if ($t) { $out.stateText = $t } }
        return $out
    }
    if ($prn.Status -ne 200) { return (& $bad) }
    $prnObj = ConvertFrom-PrinterBody $prn.Body
    if (-not $prnObj) { return (& $bad) }
    $out.status = 'ok'; $out.code = 200
    $out.phase = Get-PrinterPhase $prnObj.state.flags
    $text = ConvertTo-PrinterText $prnObj.state.text 80
    if ($text) { $out.stateText = $text }
    $out.tool = Get-PrinterTemp $prnObj.temperature.tool0
    $out.bed = Get-PrinterTemp $prnObj.temperature.bed
    if ($jobObj) {
        $out.progress = Get-PrinterNumber $jobObj.progress.completion 0 100
        $out.timeLeft = Get-PrinterNumber $jobObj.progress.printTimeLeft 0 8640000
        $out.printTime = Get-PrinterNumber $jobObj.progress.printTime 0 8640000
        $fileName = ConvertTo-PrinterText $jobObj.job.file.display 80
        if (-not $fileName) { $fileName = ConvertTo-PrinterText $jobObj.job.file.name 80 }
        if ($fileName) { $out.file = $fileName }
    }
    $out
}

# Aviso por leitura. $tracker = @{ hotSince (UTC); hotNotified; lastPhase }. Devolve @{ tracker; notice } (notice = $null quando não há aviso novo)
#  - aquecida e parada (alvo do bico ou da mesa > 0 sem imprimir) por $hotMinutes: um aviso por episódio
#  - o episódio acaba com os alvos em 0, com a impressão começando ou com 409; sem resposta não acaba
#  - imprimindo ou pausada -> pronta com % >= $PRINTER_FINISH_MIN: "terminou"
function Step-PrinterTracker($tracker, $read, [datetime]$now, [int]$hotMinutes) {
    $next = @{ hotSince = $tracker.hotSince; hotNotified = [bool]$tracker.hotNotified; lastPhase = $tracker.lastPhase }
    $notice = $null
    if ($read.status -eq 'disconnected') {
        $next.hotSince = $null; $next.hotNotified = $false; $next.lastPhase = $null
    } elseif ($read.status -eq 'ok') {
        $phase = [string]$read.phase
        $hot = ($null -ne $read.tool.target -and $read.tool.target -gt 0) -or ($null -ne $read.bed.target -and $read.bed.target -gt 0)
        if ($hot -and $phase -ne 'printing') {
            if (-not $next.hotSince) { $next.hotSince = $now }
            elseif (-not $next.hotNotified -and ($now - $next.hotSince).TotalMinutes -ge $hotMinutes) {
                $next.hotNotified = $true
                $notice = [ordered]@{
                    id = "hotIdle:$($next.hotSince.ToString('o'))"; kind = 'hotIdle'; at = $now.ToString('o'); paused = ($phase -eq 'paused')
                    minutes = [int][math]::Floor(($now - $next.hotSince).TotalMinutes); printTime = $null; tool = $read.tool.target; bed = $read.bed.target
                }
            }
        } else { $next.hotSince = $null; $next.hotNotified = $false }
        $wasPrinting = $tracker.lastPhase -eq 'printing' -or $tracker.lastPhase -eq 'paused'
        if ($wasPrinting -and $phase -eq 'operational' -and $null -ne $read.progress -and $read.progress -ge $PRINTER_FINISH_MIN) {
            $notice = [ordered]@{
                id = "finished:$($now.ToString('o'))"; kind = 'finished'; at = $now.ToString('o'); paused = $false
                minutes = $null; printTime = $read.printTime; tool = $null; bed = $null
            }
        }
        $next.lastPhase = $phase
    }
    @{ tracker = $next; notice = $notice }
}

# Intervalo da próxima leitura: 5 s com a tela aberta e o OctoPrint respondendo; senão 60 s
function Get-PrinterInterval([string]$status, [bool]$watched) {
    if ($watched -and ($status -eq 'ok' -or $status -eq 'disconnected' -or $status -eq 'connecting')) { return $PRINTER_FAST_S }
    $PRINTER_SLOW_S
}

# Alguma rede ligada (os testes trocam esta função)
function Test-PrinterOnline { [System.Net.NetworkInformation.NetworkInterface]::GetIsNetworkAvailable() }

# Copia para a área de transferência (os testes trocam esta função)
function Set-PrinterClipboard([string]$text) {
    try { [System.Windows.Clipboard]::SetText($text) } catch { Write-NotchLog "Impressora (copiar): $($_.Exception.GetType().Name)" }
}

# ---------- Estado para a interface ----------

function Get-PrinterIso { [DateTime]::UtcNow.ToString('o') }

# Estado atual (lib/printer.ts › PrinterState). Campo a campo: nada do config sai daqui além do que está na lista
function Get-PrinterState {
    $cfg = $script:printerConfig
    $read = $script:printerRead
    $good = $script:printerGood
    $status = 'off'
    $configError = $null
    $template = $null
    $name = 'Impressora 3D'
    $hotMinutes = 15
    $hasKey = $false
    $hasFallback = $false
    if ($script:printerOn) {
        if ($cfg) { $name = $cfg.name; $hotMinutes = [int]$cfg.hotMinutes; $hasKey = [bool]$cfg.hasKey; $hasFallback = [bool]$cfg.hasFallback }
        if (-not $cfg -or $cfg.state -ne 'ok') {
            $status = 'unconfigured'
            $template = $PRINTER_TEMPLATE
            if ($cfg) { $configError = $cfg.error }
        } elseif ($read) { $status = [string]$read.status }
        else { $status = 'connecting' }
    }
    $tool = @{ actual = $null; target = $null }
    $bed = @{ actual = $null; target = $null }
    $phase = $null; $stateText = $null; $progress = $null; $timeLeft = $null; $printTime = $null; $file = $null
    $netError = $null
    $version = $null
    if ($status -ne 'off' -and $status -ne 'unconfigured') {
        if ($read) { $netError = $read.netError }
        $version = $script:printerVersionShown
        if ($good) {
            $tool = $good.tool; $bed = $good.bed; $phase = $good.phase; $stateText = $good.stateText
            $progress = $good.progress; $timeLeft = $good.timeLeft; $printTime = $good.printTime; $file = $good.file
        }
    }
    $hotSince = $null
    if ($status -ne 'off' -and $script:printerTracker.hotSince) { $hotSince = $script:printerTracker.hotSince.ToString('o') }
    $live = $script:printerOn -and $status -ne 'off' -and $status -ne 'unconfigured'
    [ordered]@{
        type        = 'printer'
        status      = $status
        name        = $name
        configPath  = $PRINTER_CONFIG
        template    = $template
        configError = $configError
        hasKey      = $hasKey
        hasFallback = $hasFallback
        endpoint    = $(if ($live) { $script:printerEndpoint } else { $null })
        netError    = $netError
        version     = $version
        phase       = $phase
        stateText   = $stateText
        progress    = $progress
        timeLeft    = $timeLeft
        printTime   = $printTime
        file        = $file
        tool        = [ordered]@{ actual = $tool.actual; target = $tool.target }
        bed         = [ordered]@{ actual = $bed.actual; target = $bed.target }
        hotSince    = $hotSince
        hotMinutes  = $hotMinutes
        updatedAt   = $(if ($live) { $script:printerUpdatedAt } else { $null })
        checking    = [bool]($script:printerJob -and -not $script:printerJob.abandoned)
        action      = $script:printerAction
        notice      = $script:printerNotice
    }
}

# Manda o estado se mudou (-Force: manda sempre, a interface pode ter recarregado)
function Send-Printer([switch]$Force) {
    $state = Get-PrinterState
    $json = ConvertTo-Json -InputObject $state -Depth 5 -Compress
    if (-not $Force -and $json -ceq $script:printerLastJson) { return }
    $script:printerLastJson = $json
    Send-ToUi $state
}

# ---------- Log (uma linha por mudança) ----------

function Write-PrinterLog($read) {
    $last = $script:printerLog
    $endpointText = $(if ($script:printerEndpoint -eq 'fallback') { 'endereço reserva' } else { 'endereço principal' })
    $now = @{ status = [string]$read.status; netError = [string]$read.netError; endpoint = [string]$script:printerEndpoint; phase = [string]$read.phase }
    # O endereço só conta com o OctoPrint respondendo (sem resposta alternando principal/reserva não enche o log)
    $statusChanged = $now.status -ne $last.status -or $now.netError -ne $last.netError -or ($now.status -eq 'ok' -and $now.endpoint -ne $last.endpoint)
    if ($statusChanged) {
        switch ($now.status) {
            'ok'           { Write-NotchLog "Impressora: conectada ($(if ($script:printerVersion) { "OctoPrint $($script:printerVersion), " })$endpointText)" }
            'disconnected' { Write-NotchLog 'Impressora: impressora desligada ou sem conexão (409)' }
            'auth'         { Write-NotchLog "Impressora: chave recusada ($([int]$read.code))" }
            default        { Write-NotchLog "Impressora: sem resposta ($($now.netError), $endpointText)" }
        }
    } elseif ($now.status -eq 'ok' -and $now.phase -ne $last.phase) {
        Write-NotchLog "Impressora: $($last.phase) -> $($now.phase)"
    }
    $script:printerLog = $now
}

# ---------- Leitura ----------

function Set-PrinterTimer([int]$seconds) {
    if (-not $printerTimer) { return }
    $printerTimer.Stop()
    $printerTimer.Interval = [TimeSpan]::FromSeconds([math]::Max(1, $seconds))
    $printerTimer.Start()
}

# Intervalo da próxima leitura pelo estado atual
function Get-PrinterNextSeconds {
    $cfg = $script:printerConfig
    if (-not $cfg -or $cfg.state -ne 'ok') { return $PRINTER_SLOW_S }   # sem configuração: só confere o arquivo
    $status = 'connecting'
    if ($script:printerRead) { $status = [string]$script:printerRead.status }
    Get-PrinterInterval $status $script:printerWatched
}

# Começa uma leitura em segundo plano (sem fazer nada se não deve). $true = começou
function Start-PrinterRead {
    if (-not $script:printerOn -or $script:printerJob) { return $false }
    $cfg = $script:printerConfig
    if (-not $cfg -or $cfg.state -ne 'ok') { return $false }
    if (-not (Test-PrinterOnline)) {
        $script:printerRead = [ordered]@{ status = 'unreachable'; netError = 'offline'; code = 0; version = $null; phase = $null; stateText = $null; tool = @{ actual = $null; target = $null }; bed = @{ actual = $null; target = $null }; progress = $null; timeLeft = $null; printTime = $null; file = $null }
        Write-PrinterLog $script:printerRead
        Send-Printer
        return $false
    }
    $withVersion = -not $script:printerVersion
    $calls = New-Object 'System.Collections.Generic.List[Notch2.Printer.Call]'
    $paths = @('/api/printer?exclude=sd', '/api/job')
    if ($withVersion) { $paths = @('/api/version') + $paths }
    foreach ($p in $paths) {
        $c = New-Object Notch2.Printer.Call
        $c.Method = 'GET'; $c.Path = $p
        $calls.Add($c)
    }
    $baseUrl = $cfg.urls[0]
    if ($script:printerEndpoint -eq 'fallback' -and $cfg.hasFallback) { $baseUrl = $cfg.urls[1] }
    $job = $null
    try { $job = [Notch2.Printer.Http]::Start($baseUrl, $cfg.key, $calls.ToArray(), $PRINTER_TIMEOUT_MS) } catch { Write-NotchLog "Impressora: não iniciou a leitura ($($_.Exception.GetType().Name))"; return $false }
    $script:printerJob = @{ job = $job; kind = 'read'; count = $calls.Count; timeoutMs = $PRINTER_TIMEOUT_MS; withVersion = $withVersion; abandoned = $false; gen = $script:printerGen }
    if ($printerPoll) { $printerPoll.Start() }
    Send-Printer
    $true
}

# Um tique do $printerPoll (os testes chamam direto): terminou? estourou o vigia?
function Step-PrinterPoll {
    $entry = $script:printerJob
    if (-not $entry) { if ($printerPoll) { $printerPoll.Stop() }; return }
    $job = $entry.job
    if ($job.Task.IsCompleted) {
        $replies = $null
        try { $replies = $job.Task.Result } catch { $replies = $null }
        $script:printerJob = $null
        if ($printerPoll) { $printerPoll.Stop() }
        if ($entry.abandoned -or $entry.gen -ne $script:printerGen) { return }   # já tratada como sem resposta, ou de um arquivo antigo
        if ($entry.kind -eq 'cool') { Complete-PrinterCool $replies } else { Complete-PrinterRead $replies $entry.withVersion }
        return
    }
    if ($entry.abandoned) { return }
    $limitMs = $entry.timeoutMs * $entry.count + 1000
    if (([DateTime]::UtcNow - $job.StartedUtc).TotalMilliseconds -ge $limitMs) {
        # Preso (DNS): abandona, pula o ciclo seguinte enquanto a thread não soltar
        $entry.abandoned = $true
        try { $job.Abort() } catch {}
        $timeoutReply = New-Object Notch2.Printer.Reply
        $timeoutReply.Error = 'timeout'
        if ($entry.gen -ne $script:printerGen) { return }
        if ($entry.kind -eq 'cool') { Complete-PrinterCool @($timeoutReply) } else { Complete-PrinterRead @($timeoutReply) $false }
    }
}

# Resultado de uma leitura: reserva, tracker, log e mensagem
function Complete-PrinterRead($replies, [bool]$withVersion) {
    $read = ConvertFrom-PrinterReplies $replies $withVersion
    $cfg = $script:printerConfig
    $script:printerRead = $read
    $script:printerReadAt = [DateTime]::UtcNow
    $nextSeconds = $null
    $flip = $false
    if ($read.status -eq 'ok' -or $read.status -eq 'disconnected') {
        $script:printerGood = $read
        $script:printerUpdatedAt = Get-PrinterIso
        if ($read.version) { $script:printerVersion = $read.version; $script:printerVersionShown = $read.version }
        $script:printerFlipDone = $false
    } else {
        $script:printerVersion = $null   # lê a versão de novo na próxima
        if ($read.status -eq 'unreachable' -and $cfg -and $cfg.hasFallback) {
            if (-not $script:printerFlipDone) { $flip = $true } else { $script:printerFlipDone = $false }
        }
    }
    Write-PrinterLog $read
    if ($flip) {
        # Tenta o outro endereço daqui a pouco (uma troca por rodada)
        $script:printerFlipDone = $true
        $script:printerEndpoint = $(if ($script:printerEndpoint -eq 'fallback') { 'primary' } else { 'fallback' })
        Write-NotchLog $(if ($script:printerEndpoint -eq 'fallback') { 'Impressora: usando o endereço reserva' } else { 'Impressora: voltou ao endereço principal' })
        $nextSeconds = $PRINTER_RETRY_S
    }
    $step = Step-PrinterTracker $script:printerTracker $read ([DateTime]::UtcNow) $(if ($cfg) { [int]$cfg.hotMinutes } else { 15 })
    $script:printerTracker = $step.tracker
    if ($step.notice) {
        $script:printerNotice = $step.notice
        if ($step.notice.kind -eq 'hotIdle') { Write-NotchLog "Impressora: aviso aquecida e parada ($($step.notice.minutes) min)" }
        else { Write-NotchLog 'Impressora: aviso impressão terminou' }
    }
    if ($script:printerCoolPending) {
        $script:printerCoolPending = $false
        Start-PrinterCool
    }
    Send-Printer
    if ($null -eq $nextSeconds) { $nextSeconds = Get-PrinterNextSeconds }
    Set-PrinterTimer $nextSeconds
}

# ---------- Esfriar tudo ----------

function Set-PrinterAction([string]$state, $why) {
    $script:printerAction = [ordered]@{ kind = 'cool'; state = $state; error = $why; at = (Get-PrinterIso) }
}

# Manda os dois comandos fixos (alvo 0 no bico e na mesa). Quem chama já conferiu tudo
function Start-PrinterCool {
    $cfg = $script:printerConfig
    $read = $script:printerRead
    if (-not $script:printerOn -or $script:printerJob -or -not $cfg -or $cfg.state -ne 'ok') { Set-PrinterAction 'error' 'busy'; Send-Printer; return }
    # Conferido de novo com a leitura mais nova
    if (-not $read -or $read.status -ne 'ok') { Set-PrinterAction 'error' 'offline'; Write-NotchLog 'Impressora: esfriar recusado (offline)'; Send-Printer; return }
    if ($read.phase -eq 'printing') { Set-PrinterAction 'error' 'printing'; Write-NotchLog 'Impressora: esfriar recusado (printing)'; Send-Printer; return }
    $calls = New-Object 'System.Collections.Generic.List[Notch2.Printer.Call]'
    foreach ($spec in $PRINTER_COOL_CALLS) {
        $c = New-Object Notch2.Printer.Call
        $c.Method = 'POST'; $c.Path = $spec.path; $c.Body = $spec.body
        $calls.Add($c)
    }
    $baseUrl = $cfg.urls[0]
    if ($script:printerEndpoint -eq 'fallback' -and $cfg.hasFallback) { $baseUrl = $cfg.urls[1] }
    $job = $null
    try { $job = [Notch2.Printer.Http]::Start($baseUrl, $cfg.key, $calls.ToArray(), $PRINTER_TIMEOUT_MS) } catch { Set-PrinterAction 'error' 'failed'; Write-NotchLog "Impressora: esfriar não iniciou ($($_.Exception.GetType().Name))"; Send-Printer; return }
    $script:printerJob = @{ job = $job; kind = 'cool'; count = $calls.Count; timeoutMs = $PRINTER_TIMEOUT_MS; withVersion = $false; abandoned = $false; gen = $script:printerGen }
    Set-PrinterAction 'running' $null
    if ($printerPoll) { $printerPoll.Start() }
    Send-Printer
}

# Resultado do esfriar: 2xx nos dois = ok; senão erro pelo primeiro que falhou
function Complete-PrinterCool($replies) {
    $list = @($replies)
    $codes = @()
    $failed = $null
    foreach ($r in $list) {
        $codes += $(if ($r.Status) { [string]$r.Status } elseif ($r.Error) { [string]$r.Error } else { '0' })
        if (-not $failed -and -not ($r.Status -ge 200 -and $r.Status -lt 300 -and -not $r.Error)) { $failed = $r }
    }
    if (-not $list.Count) { $failed = New-Object Notch2.Printer.Reply; $failed.Error = 'network' }
    if (-not $failed) {
        Set-PrinterAction 'ok' $null
        Write-NotchLog "Impressora: esfriar tudo ok ($($codes -join '/'))"
    } else {
        $why = 'failed'
        if ($failed.Status -eq 409) { $why = 'offline' }
        elseif ($failed.Status -eq 401 -or $failed.Status -eq 403) { $why = 'auth' }
        elseif ($failed.Error -eq 'timeout') { $why = 'timeout' }
        elseif ($failed.Error -and $failed.Error -ne 'skipped') { $why = 'network' }
        Set-PrinterAction 'error' $why
        Write-NotchLog "Impressora: esfriar tudo falhou ($($codes -join '/'))"
    }
    Send-Printer
    [void](Start-PrinterRead)   # confere o resultado na hora
    Set-PrinterTimer (Get-PrinterNextSeconds)
}

# Pedido de esfriar da interface: só com confirm literal, leitura boa e sem imprimir. Nenhuma requisição nas recusas
function Request-PrinterCool($msg) {
    if (-not $script:printerOn) { return }
    $read = $script:printerRead
    $refuse = { param($why) Set-PrinterAction 'error' $why; Write-NotchLog "Impressora: esfriar recusado ($why)"; Send-Printer }
    $coolRunning = $script:printerJob -and $script:printerJob.kind -eq 'cool'
    if ($msg.confirm -isnot [bool] -or $msg.confirm -ne $true) { & $refuse 'refused'; return }
    if ($coolRunning -or $script:printerCoolPending) { & $refuse 'busy'; return }
    if (-not $read -or $read.status -ne 'ok') { & $refuse 'offline'; return }
    if ($read.phase -eq 'printing') { & $refuse 'printing'; return }
    if ($script:printerJob) {
        # Leitura em andamento: o esfriar sai quando ela terminar, conferido de novo
        $script:printerCoolPending = $true
        Set-PrinterAction 'running' $null
        Send-Printer
        return
    }
    Start-PrinterCool
}

# ---------- Config, agenda e vida do módulo ----------

# Relê octoprint.json se a data de gravação ou o tamanho mudou. $true = mudou (estado zerado)
function Update-PrinterConfig([switch]$Force) {
    $info = New-Object System.IO.FileInfo $PRINTER_CONFIG
    $stamp = 'missing'
    if ($info.Exists) { $stamp = "$($info.LastWriteTimeUtc.Ticks)|$($info.Length)" }
    if (-not $Force -and $stamp -ceq $script:printerConfigStamp) { return $false }
    $cfg = Read-PrinterConfig
    if ($cfg.state -eq 'busy') { return $false }   # gravando agora: o vigia avisa de novo
    $script:printerConfigStamp = $stamp
    $script:printerConfig = $cfg
    $script:printerGen++
    $job = $script:printerJob
    if ($job) { $job.abandoned = $true; try { $job.job.Abort() } catch {} }   # a leitura com o arquivo antigo não vale
    $script:printerCoolPending = $false
    $script:printerRead = $null; $script:printerGood = $null; $script:printerUpdatedAt = $null
    $script:printerVersion = $null; $script:printerVersionShown = $null; $script:printerEndpoint = 'primary'; $script:printerFlipDone = $false
    $script:printerTracker = @{ hotSince = $null; hotNotified = $false; lastPhase = $null }
    $script:printerNotice = $null; $script:printerAction = $null
    $script:printerLog = @{ status = ''; netError = ''; endpoint = ''; phase = '' }
    if ($cfg.state -eq 'invalid') { Write-NotchLog "Impressora: config inválida ($($cfg.error))" }
    elseif ($cfg.state -eq 'ok') { Write-NotchLog 'Impressora: config lida' }
    $true
}

# Um tique da agenda (o $printerTimer chama; o vigia do arquivo e os testes também)
function Invoke-PrinterTick {
    if (-not $script:printerOn) { return }
    [void](Update-PrinterConfig)
    $started = Start-PrinterRead
    Send-Printer
    # Leitura antiga ainda presa (arquivo trocado): tenta de novo logo, sem esperar o ciclo inteiro
    $waitOld = (-not $started) -and $script:printerJob -and $script:printerJob.abandoned
    Set-PrinterTimer $(if ($waitOld -and $script:printerConfig -and $script:printerConfig.state -eq 'ok') { 1 } else { Get-PrinterNextSeconds })
}

# Liga o módulo: lê o arquivo, vigia a pasta e faz a primeira leitura em $PRINTER_FIRST_S
function Start-PrinterSchedule {
    if ($script:printerOn) { return }
    $script:printerOn = $true
    $script:printerLastJson = $null
    $script:printerWatched = $false
    [void](Update-PrinterConfig -Force)
    if (-not $script:printerWatch -and $win) {
        try { $script:printerWatch = New-Object Notch2.FolderWatch($DATA, 'octoprint.json', $false, $win.Dispatcher, [Action]{ try { Invoke-PrinterTick } catch { Write-NotchLog "Impressora: $($_.Exception.GetType().Name)" } }) }
        catch { Write-NotchLog "Impressora (vigia): $($_.Exception.GetType().Name)" }
    }
    Set-PrinterTimer $PRINTER_FIRST_S
}

# Desliga o módulo: para timers e vigia, abandona a leitura e esquece o estado
function Stop-Printer {
    if ($printerTimer) { $printerTimer.Stop() }
    if ($printerPoll) { $printerPoll.Stop() }
    if ($script:printerWatch) { try { $script:printerWatch.Dispose() } catch {}; $script:printerWatch = $null }
    $entry = $script:printerJob
    $script:printerJob = $null
    if ($entry) { try { $entry.job.Abort() } catch {} }
    $script:printerGen++
    $script:printerOn = $false
    $script:printerConfig = $null; $script:printerConfigStamp = $null
    $script:printerCoolPending = $false; $script:printerWatched = $false
    $script:printerRead = $null; $script:printerGood = $null; $script:printerUpdatedAt = $null; $script:printerReadAt = $null
    $script:printerVersion = $null; $script:printerVersionShown = $null; $script:printerEndpoint = 'primary'; $script:printerFlipDone = $false
    $script:printerTracker = @{ hotSince = $null; hotNotified = $false; lastPhase = $null }
    $script:printerNotice = $null; $script:printerAction = $null
    $script:printerLog = @{ status = ''; netError = ''; endpoint = ''; phase = '' }
}

# ---------- Mensagens da interface ----------

function Invoke-PrinterAction($msg) {
    if (-not $script:printerOn) { return }
    switch ([string]$msg.type) {
        'printerWatch' {
            $on = $msg.on -is [bool] -and $msg.on
            $script:printerWatched = $on
            $stale = $true
            if ($script:printerReadAt) { $stale = ([DateTime]::UtcNow - $script:printerReadAt).TotalSeconds -ge $PRINTER_FAST_S }
            Send-Printer -Force
            if ($on -and $stale) { Invoke-PrinterTick } else { Set-PrinterTimer (Get-PrinterNextSeconds) }
        }
        'printerAction' {
            $name = [string]$msg.action
            if ($PRINTER_ACTIONS -cnotcontains $name) { return }
            switch -CaseSensitive ($name) {
                'refresh' {
                    if ($script:printerJob) { return }
                    if ($script:printerReadAt -and ([DateTime]::UtcNow - $script:printerReadAt).TotalSeconds -lt $PRINTER_MIN_GAP_S) { return }
                    $script:printerFlipDone = $false
                    Invoke-PrinterTick
                }
                'cool' { Request-PrinterCool $msg }
                'copyTemplate' { Set-PrinterClipboard $PRINTER_TEMPLATE }
            }
        }
    }
}

$printerPoll = New-Object System.Windows.Threading.DispatcherTimer
$printerPoll.Interval = [TimeSpan]::FromMilliseconds(200)
$printerPoll.Add_Tick({ try { Step-PrinterPoll } catch { $printerPoll.Stop(); Write-NotchLog "Impressora: $($_.Exception.GetType().Name)" } })

$printerTimer = New-Object System.Windows.Threading.DispatcherTimer
$printerTimer.Interval = [TimeSpan]::FromSeconds($PRINTER_FIRST_S)
$printerTimer.Add_Tick({ try { Invoke-PrinterTick } catch { Write-NotchLog "Impressora: $($_.Exception.GetType().Name)" } })
