# ---------- USO AO VIVO ----------
# O host pede o número do uso ao Claude Code deste PC sozinho: claude -p /usage --output-format json (sem janela, prioridade baixa).
# O /usage de linha de comando é local: não chama o modelo, não gasta cota e regrava o cache ~/.claude.json (cachedUsageUtilization),
# que o usage.ps1 já vigia. Por isso aqui não há leitor novo: a leitura chega à interface pelo caminho de sempre (via cache).
# Agenda: a cada 10 min na tomada com o Claude em uso, 30 min com ele parado, 60 min na bateria; recuo se falhar; pausa no Modo Jogo, em tela cheia, com anti-cheat aberto e com bateria fraca.
# "Atualizar agora" (usageRefresh) vale mesmo com a consulta automática desligada, mas não no Modo Jogo nem com anti-cheat aberto.
# Segurança: só o claude.exe com assinatura da Anthropic; o que o /usage devolver como "chamou o modelo" (num_turns, custo) desliga a automática.
# Nada de token: nunca lê ~/.claude/.credentials.json nem o config.json do Claude Desktop.
# Log: nunca leva a saída (stdout), o erro (stderr) nem o fim do login (loginEndsAt); só duração, tipo do erro e código de saída.
# Mensagens: usageRefresh (U->H, "Atualizar agora"); usageRefreshState (H->U, só quando muda e na resposta ao usageStatus)
# Testes: NOTCH_CHAT_EXE (+ NOTCH_CHAT_EXE_ARGS) troca o claude.exe e dispensa a assinatura; NOTCH_USAGE_REFRESH_TIMEOUT_S troca o prazo;
#         os scriptblocks $script:USAGE_REFRESH_* trocam relógio, energia, anti-cheat, assinatura e leitura recente; $script:usageRefreshSync confere a assinatura na hora
# Usa: $DATA, $script:uiReady, $script:gameOn, $script:fullscreen, $script:stateWatch, $script:notchSettings, $script:usageKnown (usage.ps1), $ANTICHEATS (fps.ps1),
#      Find-ClaudeCli, ConvertTo-ChatArg, Start-ChatProcess, Stop-ChatProcess e Get-ChatErrorKind (chat.ps1), Update-Usage (usage.ps1), Test-ModuleOn (modules.ps1),
#      Send-ToUi e Write-NotchLog

$USAGE_REFRESH_DIR         = Join-Path $DATA 'uso-consulta'   # pasta de trabalho do claude: vazia, fora de uso\
$USAGE_REFRESH_EVERY_MIN   = 30       # intervalo na tomada (e idade da leitura recente que adia a consulta)
$USAGE_REFRESH_ACTIVE_MIN  = 10       # intervalo na tomada com o Claude em uso (sessão com novidade depois da última leitura)
$USAGE_REFRESH_BATTERY_MIN = 60       # intervalo na bateria
$USAGE_REFRESH_LOW_BATTERY = 20       # abaixo disso (%), fora da tomada, a automática não consulta
$USAGE_REFRESH_FIRST_MIN   = 3        # primeira consulta depois de abrir
$USAGE_REFRESH_TIMEOUT_S   = $(if ([int]$env:NOTCH_USAGE_REFRESH_TIMEOUT_S -gt 0) { [int]$env:NOTCH_USAGE_REFRESH_TIMEOUT_S } else { 45 })   # prazo da consulta
$USAGE_REFRESH_MANUAL_S    = 60       # espera mínima entre duas consultas pelo botão
$USAGE_REFRESH_BACKOFF_MIN = 30, 60, 120, 240   # recuo depois de cada falha seguida (o último vale daí em diante)
$USAGE_REFRESH_LOGIN_MIN   = 360      # sem login: tenta de novo em 6 h
$USAGE_REFRESH_MISSING_MIN = 360      # claude.exe não achado: procura de novo em 6 h
$USAGE_REFRESH_OUT_MAX     = 256KB    # só o fim da saída é lido
$USAGE_REFRESH_BLOCK_TEXT  = @{ game = 'Modo Jogo'; fullscreen = 'tela cheia'; anticheat = 'anti-cheat aberto'; battery = 'bateria abaixo de 20%' }   # motivos da pausa, só para o log

# Leituras e relógios trocáveis (os testes passam falsos)
$script:USAGE_REFRESH_NOW       = { [DateTimeOffset]::Now.ToUnixTimeMilliseconds() }
$script:USAGE_REFRESH_POWER     = { try { $p = [Notch2.Sys]::Power(); @{ percent = [int]$p[0]; onBattery = ([int]$p[0] -le 100 -and [int]$p[1] -ne 1) } } catch { @{ percent = 255; onBattery = $false } } }   # 255 = sem bateria
$script:USAGE_REFRESH_ANTICHEAT = { if ($script:stateWatch) { [bool]$script:stateWatch.AnticheatOn } else { [bool](Get-Process -Name $ANTICHEATS -ErrorAction SilentlyContinue) } }
$script:USAGE_REFRESH_SIGNATURE = $null   # $null = Get-AuthenticodeSignature num runspace; teste troca por { param($path) @{ status = 'Valid'; subject = 'CN="Anthropic, PBC"' } }
# Hora (ms) da última novidade de uma sessão do Claude neste PC (os arquivos que o hook grava); $null = nenhuma
$script:USAGE_REFRESH_ACTIVITY  = {
    try {
        $last = $null
        foreach ($f in (New-Object IO.DirectoryInfo (Join-Path $DATA 'claude')).GetFiles('*.json')) {
            $at = ([DateTimeOffset]$f.LastWriteTimeUtc).ToUnixTimeMilliseconds()
            if ($null -eq $last -or $at -gt $last) { $last = $at }
        }
        $last
    } catch { $null }
}
# Hora (ms) da leitura mais nova da conta logada (status line ou cache); $null = sem leitura
$script:USAGE_REFRESH_READING   = {
    try {
        $known = $script:usageKnown
        if (-not $known -or -not $known.Count) { return $null }
        $current = ''
        try { $current = [string][Notch2.ClaudeUsageCache]::CurrentKey } catch {}
        $best = $null
        foreach ($k in @($known.Keys)) {
            if ($k -ne '' -and $k -cne $current) { continue }
            $o = [string]$known[$k] | ConvertFrom-Json
            $at = ConvertTo-UsageRefreshMs $o.atualizado
            if ($null -ne $at -and ($null -eq $best -or $at -gt $best)) { $best = $at }
        }
        $best
    } catch { $null }
}

$script:usageRefreshSync     = $false   # teste: confere a assinatura na hora, sem runspace
$script:usageRefreshRun      = $null    # consulta em andamento (Start-UsageRefresh) ou $null
$script:usageRefreshCliCache = $null    # @{ cli; at }: onde o claude.exe foi achado (ou que não foi, até a próxima busca)
$script:usageRefreshSign     = @{ key = ''; status = 'none'; ps = $null; handle = $null; path = '' }   # assinatura da versão atual do exe: none | checking | ok | bad
$script:usageRefreshStop     = $null    # @{ key; kind }: version ou spent pararam a automática até o exe mudar
$script:usageRefreshSent     = ''       # último estado mandado à interface (só manda quando muda)
$script:usageRefreshPauseLog = $null    # último motivo de pausa registrado no log
$script:usageRefreshState    = @{ error = $null; lastOkAt = $null; lastTryAt = $null; nextAt = $null; loginEndsAt = $null; failures = 0; waitReason = $null }

# ---------- Funções puras ----------

# Acha o claude.exe sem rodar nada: o nativo de sempre (Find-ClaudeCli) vence; se não achar, o do pacote npm (...\node_modules\@anthropic-ai\claude-code\bin\claude.exe),
# que é assinado, ao contrário dos claude.cmd e claude.ps1 do npm. Não muda o Find-ClaudeCli: a aba Chat continua achando só o nativo.
# Devolve @{ exe; prefix } (prefix: argumentos antes dos nossos, só em teste) ou $null
function Find-ClaudeUsageCli {
    $native = Find-ClaudeCli
    if ($native) { return $native }
    if ($env:NOTCH_CHAT_EXE) { return $null }
    $relative = 'node_modules\@anthropic-ai\claude-code\bin\claude.exe'
    $dirs = New-Object System.Collections.Generic.List[string]
    foreach ($dir in ([string]$env:PATH -split ';')) {
        $dir = $dir.Trim().Trim('"')
        if ($dir) { $dirs.Add($dir) }
    }
    if ($env:APPDATA) { $dirs.Add((Join-Path $env:APPDATA 'npm')) }
    foreach ($dir in $dirs) {
        try {
            $path = Join-Path $dir $relative
            if ([IO.File]::Exists($path)) { return @{ exe = $path; prefix = '' } }
        } catch {}
    }
    $null
}

# Argumentos fixos do claude (nenhum texto do usuário). O --tools "" precisa das aspas na linha de comando (ConvertTo-ChatArg)
function Get-UsageRefreshArgs {
    @('-p', '/usage', '--output-format', 'json', '--no-session-persistence', '--safe-mode', '--strict-mcp-config', '--tools', '', '--model', 'haiku')
}

# Fim do login (credential_expires_at): data ISO ou número (ms ou s) -> ms desde 1970; $null se não der para ler
function ConvertTo-UsageRefreshMs($value) {
    if ($null -eq $value) { return $null }
    try {
        if ($value -is [datetime]) { return ([DateTimeOffset]$value).ToUnixTimeMilliseconds() }
        if ($value -is [ValueType]) {
            $n = [double]$value
            if ($n -ge 1e11) { return [int64]$n }
            if ($n -gt 1e8) { return [int64]($n * 1000) }
            return $null
        }
        $s = ([string]$value).Trim()
        if (-not $s) { return $null }
        [DateTimeOffset]::Parse($s, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AssumeUniversal).ToUnixTimeMilliseconds()
    } catch { $null }
}

# Tipo do erro por texto (mesmas regras do chat); "limit" aqui é só falha (a consulta tenta de novo com recuo)
function Get-UsageRefreshTextKind([string]$text, $status = $null) {
    $kind = Get-ChatErrorKind $text $status
    if ($kind -eq 'limit') { return 'failed' }
    $kind
}

# O que deu a consulta: @{ kind = ok | spent | version | login | failed | timeout; loginEndsAt }
# Vale a última linha da saída que começa com {. ok = result/success sem erro, local_command usage, 0 turnos e custo 0 (ou sem custo)
function Get-UsageRefreshOutcome($exitCode, [string]$out, [string]$err, [bool]$timedOut) {
    $r = @{ kind = 'failed'; loginEndsAt = $null }
    if ($timedOut) { $r.kind = 'timeout'; return $r }
    if ($out.Length -gt $USAGE_REFRESH_OUT_MAX) { $out = $out.Substring($out.Length - $USAGE_REFRESH_OUT_MAX) }
    $json = $null
    foreach ($line in ($out -split "`r?`n")) {
        $t = $line.Trim()
        if ($t.StartsWith('{')) { $json = $t }
    }
    $obj = $null
    if ($json) { try { $obj = $json | ConvertFrom-Json } catch { $obj = $null } }
    if (-not $obj) { $r.kind = Get-UsageRefreshTextKind "$err $out"; return $r }
    $r.loginEndsAt = ConvertTo-UsageRefreshMs $obj.credential_expires_at
    $turns = 0
    try { $turns = [int]$obj.num_turns } catch {}
    $cost = 0.0
    try { $cost = [double]$obj.total_cost_usd } catch {}
    if ($turns -gt 0 -or $cost -gt 0) { $r.kind = 'spent'; return $r }
    if (($obj.is_error -eq $true) -or ($obj.subtype -and $obj.subtype -ne 'success')) {
        $r.kind = Get-UsageRefreshTextKind "$($obj.result) $($obj.subtype) $err" $obj.api_error_status
        return $r
    }
    if ($obj.type -ne 'result' -or $obj.subtype -ne 'success' -or $obj.is_error -ne $false) { return $r }
    if ($obj.local_command -ne 'usage') { $r.kind = 'version'; return $r }
    if ($null -ne $exitCode -and $exitCode -ne 0) { return $r }
    $r.kind = 'ok'
    $r
}

# Minutos até a próxima consulta depois deste resultado; $null = não tenta de novo sozinha (version, spent, signature: só quando o claude.exe mudar)
function Get-UsageRefreshDelayMin([int]$failures, [string]$kind, [bool]$onBattery) {
    if ($kind -in 'version', 'spent', 'signature') { return $null }
    if ($kind -eq 'login') { return $USAGE_REFRESH_LOGIN_MIN }
    if ($kind -eq 'missing') { return $USAGE_REFRESH_MISSING_MIN }
    if ($failures -le 0) { return $(if ($onBattery) { $USAGE_REFRESH_BATTERY_MIN } else { $USAGE_REFRESH_EVERY_MIN }) }
    $minutes = $USAGE_REFRESH_BACKOFF_MIN[[math]::Min($failures, $USAGE_REFRESH_BACKOFF_MIN.Count) - 1]
    if ($onBattery -and $minutes -lt $USAGE_REFRESH_BATTERY_MIN) { $minutes = $USAGE_REFRESH_BATTERY_MIN }
    $minutes
}

# Motivo que impede de consultar agora: game | fullscreen | anticheat | battery | $null.
# $manual: o botão só respeita Modo Jogo e anti-cheat (tela cheia e bateria só pesam na automática)
function Get-UsageRefreshBlock($ctx, [bool]$manual) {
    if ($ctx.game) { return 'game' }
    if (-not $manual -and $ctx.fullscreen) { return 'fullscreen' }
    if ($ctx.anticheat) { return 'anticheat' }
    if (-not $manual -and $ctx.onBattery -and [int]$ctx.batteryPercent -le 100 -and [int]$ctx.batteryPercent -lt $USAGE_REFRESH_LOW_BATTERY) { return 'battery' }
    $null
}

# Hora em que a consulta pode ser adiantada porque o Claude está em uso: 10 min depois da última leitura ou tentativa. $null = não adianta (na bateria, depois de falha,
# logo depois de abrir, sem leitura ou sem novidade nas sessões desde ela: o número não mudou)
function Get-UsageRefreshActiveAt($ctx) {
    if ($ctx.onBattery -or [int]$ctx.failures -gt 0 -or $ctx.waitReason -eq 'starting') { return $null }
    if ($null -eq $ctx.readingAt -or $null -eq $ctx.activityAt -or [int64]$ctx.activityAt -le [int64]$ctx.readingAt) { return $null }
    $from = [int64]$ctx.readingAt
    if ($null -ne $ctx.lastTryAt -and [int64]$ctx.lastTryAt -gt $from) { $from = [int64]$ctx.lastTryAt }
    $from + $USAGE_REFRESH_ACTIVE_MIN * 60000
}

# A agenda: devolve @{ run; state; reason; nextAt } para o contexto $ctx (Get-UsageRefreshContext).
# state: idle (não vai consultar) | paused (reason = o motivo) | waiting (nextAt = quando; reason = starting ou fresh ou nada) | running (só no botão, quando vale rodar)
function Get-UsageRefreshGate($ctx) {
    $now = [int64]$ctx.now
    $r = @{ run = $false; state = 'idle'; reason = $null; nextAt = $ctx.nextAt }
    if (-not $ctx.moduleOn) { return $r }
    if ($ctx.manual) {
        $block = Get-UsageRefreshBlock $ctx $true
        if ($block) { $r.state = 'paused'; $r.reason = $block; return $r }
        if ($ctx.stopKind -eq 'spent' -or $ctx.stopKind -eq 'signature') { return $r }
        if ($null -ne $ctx.lastTryAt -and ($now - [int64]$ctx.lastTryAt) -lt ($USAGE_REFRESH_MANUAL_S * 1000)) { return $r }
        $r.run = $true; $r.state = 'running'
        return $r
    }
    if (-not $ctx.uiReady -or -not $ctx.auto) { return $r }
    $block = Get-UsageRefreshBlock $ctx $false
    if ($block) { $r.state = 'paused'; $r.reason = $block; return $r }
    if ($ctx.stopKind) { $r.nextAt = $null; return $r }
    $next = $ctx.nextAt
    if ($null -eq $next) { $r.state = 'waiting'; $r.reason = 'starting'; $r.nextAt = $now + $USAGE_REFRESH_FIRST_MIN * 60000; return $r }
    $active = Get-UsageRefreshActiveAt $ctx
    if ($null -ne $active) {
        if ($now -ge $active) { $r.run = $true; $r.state = 'running'; return $r }
        # ainda não deu os 10 min: vale a hora marcada, se vier antes
        $r.state = 'waiting'; $r.nextAt = $(if ($now -lt [int64]$next -and [int64]$next -lt $active) { [int64]$next } else { $active })
        return $r
    }
    if ($now -lt [int64]$next) { $r.state = 'waiting'; $r.reason = $ctx.waitReason; return $r }
    # Venceu. Leitura da conta logada com menos de 30 min (status line, cache ou outra janela do Claude): adia até completar 30 min
    if ($null -ne $ctx.readingAt -and ($now - [int64]$ctx.readingAt) -lt ($USAGE_REFRESH_EVERY_MIN * 60000)) {
        $r.state = 'waiting'; $r.reason = 'fresh'; $r.nextAt = [int64]$ctx.readingAt + $USAGE_REFRESH_EVERY_MIN * 60000
        return $r
    }
    $r.run = $true; $r.state = 'running'
    $r
}

# ---------- Estado e contexto ----------

function Write-UsageRefreshLog([string]$text) { Write-NotchLog "Uso ao vivo: $text" }

# O ajuste "Consultar o uso sozinho" (usoAoVivo) está ligado? Sem ajuste lido, ligado
function Get-UsageRefreshAuto {
    $s = $script:notchSettings
    if ($s -and $s.usoAoVivo -is [bool]) { return [bool]$s.usoAoVivo }
    $true
}

# Onde está o claude.exe. O resultado fica guardado: achado vale até o arquivo sumir; não achado vale 6 h (ou até o botão, com -Force)
function Get-UsageRefreshCli([switch]$Force) {
    $now = & $script:USAGE_REFRESH_NOW
    $cache = $script:usageRefreshCliCache
    if (-not $Force -and $cache) {
        if ($cache.cli) { try { if ([IO.File]::Exists($cache.cli.exe)) { return $cache.cli } } catch {} }
        elseif (($now - $cache.at) -lt ($USAGE_REFRESH_MISSING_MIN * 60000)) { return $null }
    }
    $cli = Find-ClaudeUsageCli
    $script:usageRefreshCliCache = @{ cli = $cli; at = $now }
    $cli
}

# Identifica a versão do exe (caminho, data e tamanho): o que muda quando o Claude Code atualiza
function Get-UsageRefreshExeKey($cli) {
    try { $i = New-Object IO.FileInfo $cli.exe; "$($i.FullName)|$($i.LastWriteTimeUtc.Ticks)|$($i.Length)|$($cli.prefix)" } catch { [string]$cli.exe }
}

# Hora (ms) da última leitura do cache do Claude Code que o host fez (0 = nunca)
function Get-UsageRefreshCacheStamp {
    try { [int64][Notch2.ClaudeUsageCache]::LastFetchedAtMs } catch { 0 }
}

# Tudo o que a agenda precisa saber agora. $Manual = pedido do botão
function Get-UsageRefreshContext([switch]$Manual) {
    $st = $script:usageRefreshState
    $power = & $script:USAGE_REFRESH_POWER
    $cli = Get-UsageRefreshCli
    $key = ''
    $stopKind = $null
    $signBad = $false
    if ($cli) {
        $key = Get-UsageRefreshExeKey $cli
        $stop = $script:usageRefreshStop
        if ($stop -and $stop.key -eq $key) { $stopKind = $stop.kind }
        if ($script:usageRefreshSign.key -eq $key -and $script:usageRefreshSign.status -eq 'bad') { $signBad = $true; $stopKind = 'signature' }
    }
    @{
        manual = [bool]$Manual; auto = (Get-UsageRefreshAuto); moduleOn = [bool](Test-ModuleOn 'uso'); uiReady = [bool]$script:uiReady
        game = [bool]$script:gameOn; fullscreen = [bool]$script:fullscreen; anticheat = [bool](& $script:USAGE_REFRESH_ANTICHEAT)
        onBattery = [bool]$power.onBattery; batteryPercent = [int]$power.percent; now = [int64](& $script:USAGE_REFRESH_NOW)
        nextAt = $st.nextAt; lastTryAt = $st.lastTryAt; waitReason = $st.waitReason; readingAt = (& $script:USAGE_REFRESH_READING)
        activityAt = (& $script:USAGE_REFRESH_ACTIVITY); failures = [int]$st.failures
        cliFound = [bool]$cli; stopKind = $stopKind; signBad = $signBad
    }
}

# ---------- Assinatura do claude.exe ----------

# Só roda o claude.exe com assinatura válida da Anthropic. Confere uma vez por versão do exe (o arquivo tem ~400 MB e a conferência leva ~2 s),
# num runspace para não travar a tela. Com NOTCH_CHAT_EXE (só teste) não confere. Devolve none | checking | ok | bad
function Get-UsageRefreshSignState($cli) {
    if ($env:NOTCH_CHAT_EXE) { return 'ok' }
    $key = Get-UsageRefreshExeKey $cli
    $sign = $script:usageRefreshSign
    if ($sign.key -ne $key) { Start-UsageRefreshSignature $cli $key; $sign = $script:usageRefreshSign }
    elseif ($sign.status -eq 'checking') { Receive-UsageRefreshSignature; $sign = $script:usageRefreshSign }
    [string]$sign.status
}

function Start-UsageRefreshSignature($cli, [string]$key) {
    $script:usageRefreshSign = @{ key = $key; status = 'checking'; ps = $null; handle = $null; path = [string]$cli.exe }
    $verify = $script:USAGE_REFRESH_SIGNATURE
    if ($verify -or $script:usageRefreshSync) {
        try {
            if ($verify) { $res = & $verify $cli.exe }
            else { $sig = Get-AuthenticodeSignature -LiteralPath $cli.exe; $res = @{ status = [string]$sig.Status; subject = $(if ($sig.SignerCertificate) { [string]$sig.SignerCertificate.Subject } else { '' }) } }
        } catch { $res = @{ status = 'Error'; subject = '' } }
        Complete-UsageRefreshSignature $res
        return
    }
    try {
        $ps = [powershell]::Create()
        [void]$ps.AddCommand('Get-AuthenticodeSignature').AddParameter('LiteralPath', [string]$cli.exe)
        $script:usageRefreshSign.ps = $ps
        $script:usageRefreshSign.handle = $ps.BeginInvoke()
    } catch { Complete-UsageRefreshSignature @{ status = 'Error'; subject = '' } }
}

# Recolhe a conferência do runspace quando termina
function Receive-UsageRefreshSignature {
    $sign = $script:usageRefreshSign
    if ($sign.status -ne 'checking' -or -not $sign.handle -or -not $sign.handle.IsCompleted) { return }
    $res = @{ status = 'Error'; subject = '' }
    try {
        $found = @($sign.ps.EndInvoke($sign.handle))
        if ($found.Count -and $found[0]) { $res = @{ status = [string]$found[0].Status; subject = $(if ($found[0].SignerCertificate) { [string]$found[0].SignerCertificate.Subject } else { '' }) } }
    } catch {}
    try { $sign.ps.Dispose() } catch {}
    Complete-UsageRefreshSignature $res
}

# Válida e assinada pela Anthropic = ok; qualquer outra coisa = bad. Uma linha no log por versão do exe
function Complete-UsageRefreshSignature($res) {
    $sign = $script:usageRefreshSign
    $good = ([string]$res.status -eq 'Valid' -and [string]$res.subject -match '(^|,\s*)CN="?Anthropic, PBC"?(,|$)')
    $sign.status = $(if ($good) { 'ok' } else { 'bad' })
    $sign.ps = $null
    $sign.handle = $null
    $other = $(if ([string]$res.status -eq 'Valid' -and -not $good) { ' (outro assinante)' } else { '' })
    Write-UsageRefreshLog "claude em $($sign.path), assinatura $($res.status)$other"
}

# ---------- Consulta ----------

# Começa uma consulta (quem chama já passou pela agenda: Step-UsageRefreshSchedule ou Invoke-UsageRefreshAction). Uma por vez
function Start-UsageRefresh([switch]$Manual) {
    if ($script:usageRefreshRun) { return }
    $st = $script:usageRefreshState
    $now = [int64](& $script:USAGE_REFRESH_NOW)
    $cli = Get-UsageRefreshCli -Force:$Manual
    if (-not $cli) {
        $st.error = 'missing'
        $st.nextAt = $now + $USAGE_REFRESH_MISSING_MIN * 60000
        $st.waitReason = $null
        Write-UsageRefreshLog "erro missing, próxima em $USAGE_REFRESH_MISSING_MIN min"
        Send-UsageRefreshState
        return
    }
    $script:usageRefreshRun = @{
        manual = [bool]$Manual; cli = $cli; key = (Get-UsageRefreshExeKey $cli); phase = 'sign'; started = [DateTime]::UtcNow
        proc = $null; outTask = $null; errTask = $null; before = (Get-UsageRefreshCacheStamp)
    }
    $st.lastTryAt = $now
    $st.waitReason = $null
    if ($script:usageRefreshPoll) { $script:usageRefreshPoll.Start() }
    Step-UsageRefresh
    Send-UsageRefreshState
}

# Abre o claude.exe sem janela, em prioridade baixa e com a entrada fechada na hora
function Start-UsageRefreshProcess($run) {
    try {
        if (-not [IO.Directory]::Exists($USAGE_REFRESH_DIR)) { [void][IO.Directory]::CreateDirectory($USAGE_REFRESH_DIR) }
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = $run.cli.exe
        $line = (@(Get-UsageRefreshArgs) | ForEach-Object { ConvertTo-ChatArg $_ }) -join ' '
        if ($run.cli.prefix) { $line = "$($run.cli.prefix) $line" }
        $psi.Arguments = $line
        $psi.UseShellExecute = $false
        $psi.CreateNoWindow = $true
        $psi.RedirectStandardInput = $true
        $psi.RedirectStandardOutput = $true
        $psi.RedirectStandardError = $true
        $psi.StandardOutputEncoding = New-Object Text.UTF8Encoding $false
        $psi.StandardErrorEncoding = New-Object Text.UTF8Encoding $false
        $psi.WorkingDirectory = $USAGE_REFRESH_DIR
        # Ambiente: marca de consulta (guarda do hook.js), sem atualizador, e sem o que ligaria o filho a uma sessão do Claude Code aberta.
        # Só olha os nomes das variáveis, nunca o valor. CLAUDE_CODE_OAUTH_TOKEN fica (quem usa setup-token precisa dele)
        $psi.EnvironmentVariables['NOTCH_CHAT'] = '1'
        $psi.EnvironmentVariables['DISABLE_AUTOUPDATER'] = '1'
        foreach ($name in @($psi.EnvironmentVariables.Keys)) {
            if ($name -eq 'CLAUDECODE' -or $name -eq 'CLAUDE_PROJECT_DIR' -or ($name -like 'CLAUDE_CODE_*' -and $name -ne 'CLAUDE_CODE_OAUTH_TOKEN')) { $psi.EnvironmentVariables.Remove($name) }
        }
        $proc = Start-ChatProcess $psi
        $run.proc = $proc
        try { $proc.PriorityClass = [System.Diagnostics.ProcessPriorityClass]::BelowNormal } catch {}
        try { $proc.StandardInput.Close() } catch {}
        $run.outTask = $proc.StandardOutput.ReadToEndAsync()
        $run.errTask = $proc.StandardError.ReadToEndAsync()
        $run.phase = 'run'
        $run.started = [DateTime]::UtcNow
    } catch {
        Write-UsageRefreshLog "não abriu o claude ($($_.Exception.GetType().Name))"
        Complete-UsageRefresh 'failed'
    }
}

# Um tique do acompanhamento (300 ms, ligado só durante a consulta; os testes chamam direto): assinatura, jogo/tela cheia/anti-cheat, prazo e fim do processo
function Step-UsageRefresh {
    $run = $script:usageRefreshRun
    if (-not $run) { if ($script:usageRefreshPoll) { $script:usageRefreshPoll.Stop() }; return }
    # Modo Jogo, tela cheia ou anti-cheat apareceram no meio: mata a consulta (só pelo PID) e deixa para depois. Bateria fraca não interrompe
    $block = Get-UsageRefreshBlock (Get-UsageRefreshContext) $run.manual
    if ($block -and $block -ne 'battery') {
        if ($run.proc) { Stop-ChatProcess $run.proc }
        Complete-UsageRefresh 'paused' $USAGE_REFRESH_BLOCK_TEXT[$block]
        return
    }
    if ($run.phase -eq 'sign') {
        $sign = Get-UsageRefreshSignState $run.cli
        if ($sign -eq 'checking') {
            if ((([DateTime]::UtcNow - $run.started).TotalSeconds) -ge $USAGE_REFRESH_TIMEOUT_S) { Complete-UsageRefresh 'timeout' }
            return
        }
        if ($sign -ne 'ok') { Complete-UsageRefresh 'signature'; return }
        Start-UsageRefreshProcess $run
        return
    }
    $elapsed = ([DateTime]::UtcNow - $run.started).TotalSeconds
    $exited = $false
    try { $exited = $run.proc.HasExited } catch { $exited = $true }
    if ($exited) {
        if (($run.outTask.IsCompleted) -and ($run.errTask.IsCompleted)) { Complete-UsageRefresh $null; return }
        if ($elapsed -ge $USAGE_REFRESH_TIMEOUT_S) { Complete-UsageRefresh 'timeout' }
        return
    }
    if ($elapsed -ge $USAGE_REFRESH_TIMEOUT_S) {
        Stop-ChatProcess $run.proc
        Complete-UsageRefresh 'timeout'
    }
}

# Para a consulta em andamento só pelo PID (agenda parando, módulo desligado, host fechando)
function Stop-UsageRefreshRun {
    $run = $script:usageRefreshRun
    if (-not $run) { return }
    if ($run.proc) { Stop-ChatProcess $run.proc }
    Complete-UsageRefresh 'closed'
}

# Fecha a consulta: classifica o resultado, acerta a próxima, atualiza a leitura, registra no log (sem saída nem erro do claude) e manda o estado.
# $Forced: signature | timeout | failed | paused ($Why = motivo, para o log) | closed (agenda parou: sem log nem erro)
function Complete-UsageRefresh([string]$Forced, [string]$Why = '') {
    $run = $script:usageRefreshRun
    if (-not $run) { return }
    $script:usageRefreshRun = $null
    if ($script:usageRefreshPoll) { $script:usageRefreshPoll.Stop() }
    $st = $script:usageRefreshState
    $now = [int64](& $script:USAGE_REFRESH_NOW)
    $onBattery = [bool](& $script:USAGE_REFRESH_POWER).onBattery
    $exitCode = $null
    $out = ''
    $err = ''
    if ($run.proc) {
        try { if ($run.proc.HasExited) { $exitCode = $run.proc.ExitCode } } catch {}
        try { if ($run.outTask -and $run.outTask.IsCompleted -and -not $run.outTask.IsFaulted) { $out = [string]$run.outTask.Result } } catch {}
        try { if ($run.errTask -and $run.errTask.IsCompleted -and -not $run.errTask.IsFaulted) { $err = [string]$run.errTask.Result } } catch {}
    }
    $seconds = [math]::Round(([DateTime]::UtcNow - $run.started).TotalSeconds, 1)
    $kind = $Forced
    $loginEndsAt = $null
    if (-not $kind) {
        $outcome = Get-UsageRefreshOutcome $exitCode $out $err $false
        $kind = $outcome.kind
        $loginEndsAt = $outcome.loginEndsAt
    }
    $out = $null
    $err = $null

    if ($kind -eq 'closed') {
        # A agenda parou: nada a registrar, a próxima fica como estava
    } elseif ($kind -eq 'paused') {
        Write-UsageRefreshLog "interrompida ($Why)"
    } elseif ($kind -eq 'ok') {
        $st.failures = 0
        $st.error = $null
        $st.lastOkAt = $now
        $st.waitReason = $null
        if ($null -ne $loginEndsAt) { $st.loginEndsAt = $loginEndsAt }
        $script:usageRefreshStop = $null
        $st.nextAt = $now + (Get-UsageRefreshDelayMin 0 $null $onBattery) * 60000
        # O cache foi regravado pelo claude; a vigia do ~/.claude.json já leva o número à interface, e isto cobre o caso dela perder o evento
        if (Get-Command Update-Usage -ErrorAction SilentlyContinue) { try { Update-Usage -Force } catch {} }
        $after = Get-UsageRefreshCacheStamp
        $note = $(if ($after -gt $run.before -or ($after -gt 0 -and ($now - $after) -lt 60000)) { 'cache atualizado' } else { 'cache igual' })
        Write-UsageRefreshLog "ok em $($seconds.ToString('0.0', [Globalization.CultureInfo]::GetCultureInfo('pt-BR'))) s ($note)"
    } else {
        $st.failures = [math]::Min([int]$st.failures + 1, 50)
        $st.error = $kind
        $st.waitReason = $null
        if ($null -ne $loginEndsAt) { $st.loginEndsAt = $loginEndsAt }
        $delay = Get-UsageRefreshDelayMin $st.failures $kind $onBattery
        if ($null -eq $delay) {
            $st.nextAt = $null
            if ($kind -in 'version', 'spent', 'signature') { $script:usageRefreshStop = @{ key = $run.key; kind = $kind } }
            Write-UsageRefreshLog "erro $kind, código $exitCode, sem nova tentativa até o claude.exe mudar"
        } else {
            $st.nextAt = $now + $delay * 60000
            Write-UsageRefreshLog "erro $kind, código $exitCode, próxima em $delay min"
        }
    }
    try { if ($run.proc) { $run.proc.Dispose() } } catch {}
    Send-UsageRefreshState
}

# ---------- Estado para a interface ----------

# Como a consulta está agora, no formato da mensagem usageRefreshState (CONTRATOS.md §2.3)
function Get-UsageRefreshView {
    $st = $script:usageRefreshState
    $ctx = Get-UsageRefreshContext
    $gate = Get-UsageRefreshGate $ctx
    $auto = [bool]$ctx.auto
    $available = $true
    $kind = $st.error
    if (-not $ctx.cliFound) { $available = $false; $kind = 'missing' }
    elseif ($ctx.signBad) { $available = $false; $kind = 'signature' }
    # Sem a consulta automática, o botão ainda recusa no Modo Jogo e com anti-cheat: a interface mostra a pausa também
    $block = $(if ($ctx.moduleOn -and $ctx.uiReady) { Get-UsageRefreshBlock $ctx (-not $auto) } else { $null })
    if ($auto -and $block -ne $script:usageRefreshPauseLog) {
        $script:usageRefreshPauseLog = $block
        if ($block) { Write-UsageRefreshLog "pausada ($($USAGE_REFRESH_BLOCK_TEXT[$block]))" }
    }
    $state = 'idle'
    $reason = $null
    if ($script:usageRefreshRun) { $state = 'running' }
    elseif ($block) { $state = 'paused'; $reason = $block }
    elseif ($kind) { $state = 'error' }
    elseif ($auto -and $gate.state -eq 'waiting') { $state = 'waiting'; $reason = $gate.reason }
    $next = $null
    if ($auto -and -not $ctx.stopKind) { $next = $(if ($gate.state -eq 'waiting') { $gate.nextAt } else { $st.nextAt }) }
    [ordered]@{
        type = 'usageRefreshState'; available = $available; auto = $auto; state = $state; reason = $reason; error = $kind
        lastOkAt = $st.lastOkAt; lastTryAt = $st.lastTryAt; nextAt = $next; loginEndsAt = $st.loginEndsAt
    }
}

# Manda o estado à interface; sem -Force só manda quando mudou desde a última vez
function Send-UsageRefreshState([switch]$Force) {
    try {
        if (-not $script:uiReady) { return }
        $view = Get-UsageRefreshView
        $json = ConvertTo-Json -InputObject $view -Compress -Depth 4
        if (-not $Force -and $json -eq $script:usageRefreshSent) { return }
        $script:usageRefreshSent = $json
        Send-ToUi $view
    } catch { Write-UsageRefreshLog "estado ($($_.Exception.GetType().Name))" }
}

# Os ajustes ou o estado da tela mudaram (usoAoVivo, Modo Jogo, tela cheia, anti-cheat): reavalia e manda o estado
function Sync-UsageRefresh { Send-UsageRefreshState }

# ---------- Agenda ----------

# Um tique da agenda (60 s; os testes chamam direto): vê se venceu e se pode, e começa a consulta
function Step-UsageRefreshSchedule {
    if ($script:usageRefreshRun) { return }
    $st = $script:usageRefreshState
    # O claude.exe mudou (atualização) desde que version ou spent pararam a automática: recomeça
    $cli = Get-UsageRefreshCli
    $stop = $script:usageRefreshStop
    if ($stop -and ((-not $cli) -or $stop.key -ne (Get-UsageRefreshExeKey $cli))) {
        $script:usageRefreshStop = $null
        if ($st.error -in 'version', 'spent', 'signature') { $st.error = $null }
        $st.nextAt = $null
    }
    $gate = Get-UsageRefreshGate (Get-UsageRefreshContext)
    if ($gate.state -eq 'waiting') {
        if ($null -eq $st.nextAt -or $gate.reason -eq 'fresh') { $st.nextAt = $gate.nextAt }
        $st.waitReason = $gate.reason
    }
    if ($gate.run) { Start-UsageRefresh } else { Send-UsageRefreshState }
}

# Liga a agenda (chamado por Start-UsageWatch, no ready ou quando o módulo Uso liga). A primeira consulta vem 3 min depois de abrir
function Start-UsageRefreshSchedule {
    $st = $script:usageRefreshState
    if ($null -eq $st.nextAt) {
        $st.nextAt = [int64](& $script:USAGE_REFRESH_NOW) + $USAGE_REFRESH_FIRST_MIN * 60000
        $st.waitReason = 'starting'
    }
    if ($script:usageRefreshTimer) { $script:usageRefreshTimer.Start() }
    Send-UsageRefreshState
}

# Desliga a agenda (chamado por Stop-UsageWatch: módulo desligado ou janela fechando); mata a consulta em andamento pelo PID
function Stop-UsageRefreshSchedule {
    if ($script:usageRefreshTimer) { $script:usageRefreshTimer.Stop() }
    Stop-UsageRefreshRun
}

# ---------- Ações da interface ----------

# usageRefresh = "Atualizar agora". O Test-ModuleBlocked já barrou com o módulo Uso desligado
function Invoke-UsageRefreshAction($msg) {
    switch ([string]$msg.type) {
        'usageRefresh' {
            if ($script:usageRefreshRun) { Send-UsageRefreshState -Force; return }
            $gate = Get-UsageRefreshGate (Get-UsageRefreshContext -Manual)
            if ($gate.run) { Start-UsageRefresh -Manual } else { Send-UsageRefreshState -Force }
        }
    }
}

# Agenda a cada minuto e acompanhamento a cada 300 ms (esse só roda durante a consulta)
$script:usageRefreshTimer = New-Object System.Windows.Threading.DispatcherTimer
$script:usageRefreshTimer.Interval = [TimeSpan]::FromSeconds(60)
$script:usageRefreshTimer.Add_Tick({ try { Step-UsageRefreshSchedule } catch { Write-NotchLog "Uso ao vivo: agenda ($($_.Exception.GetType().Name))" } })
$script:usageRefreshPoll = New-Object System.Windows.Threading.DispatcherTimer
$script:usageRefreshPoll.Interval = [TimeSpan]::FromMilliseconds(300)
$script:usageRefreshPoll.Add_Tick({ try { Step-UsageRefresh } catch { Write-NotchLog "Uso ao vivo: acompanhamento ($($_.Exception.GetType().Name))" } })
