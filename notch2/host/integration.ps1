# ---------- INTEGRAÇÃO COM O CLAUDE CODE ----------
# Saúde dos hooks, da status line e do terminal do VS Code, mais o "Corrigir" (instaladores do notch\claude).
# Mensagens: UI -> host 'claudeHealth' | 'claudeFix' { target: hooks|statusLine|all } | 'vscodeTerminal' { action: copy|enable }
#            host -> UI 'claudeHealth' (veja lib/integration.ts) e 'claudeFixResult' { target, ok, output }
# A conferência roda só a pedido (ao abrir a página e depois de corrigir): nada periódico.
# Usa: $ROOT, $DATA, Send-ToUi, Write-NotchLog, Find-NodeExe, Get-PackageDir, Get-StatusLineState, Send-UsageStatus (usage.ps1)
$INTEGRATION_TOOLS_DIR   = Join-Path (Split-Path $ROOT -Parent) 'notch\claude'   # scripts node do repositório (a interface não escolhe o que roda)
$INTEGRATION_TOOL_MS     = 20000    # tempo máximo de cada script node
$INTEGRATION_SESSIONS    = 12       # sessões listadas
$INTEGRATION_SESSION_AGE = 24       # horas: arquivo de sessão mais velho que isso é ignorado
$INTEGRATION_BUSY_MS     = 40000    # conferência "presa" há mais que isso deixa de bloquear a próxima
$INTEGRATION_EPOCH       = New-Object DateTime 1970, 1, 1, 0, 0, 0, ([DateTimeKind]::Utc)
$INTEGRATION_ORIGINS     = @{ 'painel' = 'panel'; 'terminal-vscode' = 'vscodeTerminal'; 'terminal' = 'terminal'; 'sdk' = 'sdk'; 'desktop' = 'desktop'; 'outro' = 'other' }
$VSCODE_TERMINAL_SNIPPET = '"claudeCode.useTerminal": true'

$script:nodeJobs         = New-Object System.Collections.ArrayList   # scripts node em andamento
$script:nodeTimer        = $null
$script:integrationSync  = $false   # testes: roda o script na hora, sem timer
$script:healthSince      = $null    # início da conferência em andamento

# ----- executor de scripts node -----

# Termina um script (acabou ou passou do tempo): registra a saída no log e chama o OnDone com o resultado
function Complete-NodeJob($job, [bool]$TimedOut) {
    $proc = $job.Proc
    $result = @{ ok = $false; exitCode = $null; out = ''; err = ''; timedOut = $TimedOut; reason = $null }
    try {
        if ($TimedOut) { try { $proc.Kill() } catch {} }
        else {
            $result.exitCode = $proc.ExitCode
            $result.out = $(try { $job.Tasks[0].Result.Trim() } catch { '' })
            $result.err = $(try { $job.Tasks[1].Result.Trim() } catch { '' })
            $result.ok = ($proc.ExitCode -eq 0)
        }
        # --verificar só imprime um JSON longo: o log guarda só o código de saída
        $shown = $(if ($job.Name -like '*--verificar*') { '' } else { ($result.out + ' ' + $result.err).Trim() })
        if ($shown.Length -gt 300) { $shown = $shown.Substring(0, 300) }
        Write-NotchLog "Node $($job.Name): $(if ($TimedOut) { 'passou do tempo' } else { 'saiu com ' + $result.exitCode }). $shown"
    } catch { Write-NotchLog "Node $($job.Name): $_" }
    try { $proc.Dispose() } catch {}
    $script:nodeJobs.Remove($job)
    if ($script:nodeJobs.Count -eq 0 -and $script:nodeTimer) { $script:nodeTimer.Stop() }
    try { & $job.OnDone $job.Context $result } catch { Write-NotchLog "Node $($job.Name) (retorno): $_" }
}

# Roda "node <script> <args>" em segundo plano (timer de 300 ms confere se acabou, até 20 s) e chama $OnDone com ($Context, $result).
# $ScriptName: arquivo de notch\claude (só nome simples) | $ToolArgs: só opções fixas do host (--verificar, --remover...)
# result: ok, exitCode, out, err, timedOut, reason (nonode | noscript | erro)
function Start-NodeTool([string]$ScriptName, [string[]]$ToolArgs, [scriptblock]$OnDone, $Context = $null) {
    $failed = { param($why) @{ ok = $false; exitCode = $null; out = ''; err = ''; timedOut = $false; reason = $why } }
    $scriptPath = Join-Path $INTEGRATION_TOOLS_DIR $ScriptName
    $node = Find-NodeExe
    if ($ScriptName -cnotmatch '^[a-z0-9-]+\.js$' -or -not [IO.File]::Exists($scriptPath)) { try { & $OnDone $Context (& $failed 'noscript') } catch { Write-NotchLog "Node ${ScriptName}: $_" }; return }
    if (-not $node) { try { & $OnDone $Context (& $failed 'nonode') } catch { Write-NotchLog "Node ${ScriptName}: $_" }; return }
    $argText = ''
    foreach ($a in @($ToolArgs)) {
        if (-not $a) { continue }
        if ($a -cnotmatch '^--[a-z]+$') { try { & $OnDone $Context (& $failed 'erro') } catch {}; return }
        $argText += ' ' + $a
    }
    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = $node
        $psi.Arguments = '"' + $scriptPath + '"' + $argText
        $psi.UseShellExecute = $false
        $psi.CreateNoWindow = $true
        $psi.RedirectStandardOutput = $true
        $psi.RedirectStandardError = $true
        $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
        $psi.StandardErrorEncoding = [Text.Encoding]::UTF8
        # pacote: os instaladores gravam o caminho estável ("atual"), não o da pasta da versão (o Node resolve a junção no __dirname)
        $package = Get-PackageDir
        if ($package) { $psi.EnvironmentVariables['NOTCH_APP_DIR'] = $package }
        $proc = [System.Diagnostics.Process]::Start($psi)
        $job = @{ Name = "$ScriptName$argText"; Proc = $proc; Tasks = @($proc.StandardOutput.ReadToEndAsync(), $proc.StandardError.ReadToEndAsync()); Start = [DateTime]::UtcNow; OnDone = $OnDone; Context = $Context }
    } catch {
        Write-NotchLog "Node ${ScriptName}: $_"
        try { & $OnDone $Context (& $failed 'erro') } catch {}
        return
    }
    if ($script:integrationSync) {
        $exited = $proc.WaitForExit($INTEGRATION_TOOL_MS)
        Complete-NodeJob $job (-not $exited)
        return
    }
    [void]$script:nodeJobs.Add($job)
    if (-not $script:nodeTimer) {
        $script:nodeTimer = New-Object System.Windows.Threading.DispatcherTimer
        $script:nodeTimer.Interval = [TimeSpan]::FromMilliseconds(300)
        $script:nodeTimer.Add_Tick({
            foreach ($j in @($script:nodeJobs)) {
                if ($j.Proc.HasExited) { Complete-NodeJob $j $false }
                elseif (([DateTime]::UtcNow - $j.Start).TotalMilliseconds -gt $INTEGRATION_TOOL_MS) { Complete-NodeJob $j $true }
            }
        })
    }
    $script:nodeTimer.Start()
}

# ----- leitura da saúde -----

# JSON da última linha com chaves da saída de um script (null se não houver)
function ConvertFrom-ToolOutput($result) {
    if (-not $result -or -not $result.out) { return $null }
    $line = @($result.out -split "`n" | ForEach-Object { $_.Trim() } | Where-Object { $_.StartsWith('{') }) | Select-Object -Last 1
    if (-not $line) { return $null }
    try { return ($line | ConvertFrom-Json) } catch { return $null }
}

function ConvertTo-EpochMs([DateTime]$when) { [long][math]::Floor(($when.ToUniversalTime() - $INTEGRATION_EPOCH).TotalMilliseconds) }

# hooks: resultado do "instalar-hooks.js --verificar" -> { state; missing; wrongPath; duplicated; outdated }
function Get-HooksHealth($result) {
    $health = @{ state = 'unknown'; missing = [string[]]@(); wrongPath = [string[]]@(); duplicated = [string[]]@(); outdated = [string[]]@() }
    $obj = ConvertFrom-ToolOutput $result
    if (-not $obj) { return $health }
    if ($obj.valido -ne $true) { $health.state = 'invalid'; return $health }
    $missing = New-Object System.Collections.Generic.List[string]
    $wrong = New-Object System.Collections.Generic.List[string]
    $outdated = New-Object System.Collections.Generic.List[string]
    $total = 0
    foreach ($p in $obj.eventos.PSObject.Properties) {
        $total++
        switch ([string]$p.Value) {
            'falta'             { $missing.Add($p.Name) }
            'caminho-errado'    { $wrong.Add($p.Name) }
            'opcoes-diferentes' { $outdated.Add($p.Name) }
        }
    }
    $dupes = [string[]]@($obj.duplicados | Where-Object { $_ })
    $health.missing = $missing.ToArray(); $health.wrongPath = $wrong.ToArray(); $health.outdated = $outdated.ToArray(); $health.duplicated = $dupes
    if ($total -gt 0 -and $missing.Count -eq $total) { $health.state = 'none' }
    elseif ($wrong.Count -gt 0 -and $missing.Count -eq 0) { $health.state = 'wrongPath' }
    elseif ($missing.Count -gt 0 -or $wrong.Count -gt 0 -or $outdated.Count -gt 0 -or $dupes.Count -gt 0) { $health.state = 'partial' }
    else { $health.state = 'ok' }
    $health
}

# status line: resultado do "instalar-statusline.js --verificar"; sem node, cai na leitura direta do settings.json
function Get-StatusLineHealth($result) {
    $health = @{ state = 'error'; pathOk = $false; projectOverrides = [string[]]@() }
    $obj = ConvertFrom-ToolOutput $result
    if ($obj -and $obj.estado) {
        $health.state = [string]$obj.estado
        $health.pathOk = ($obj.caminhoCerto -eq $true)
        $health.projectOverrides = [string[]]@($obj.projetos | Where-Object { $_ } | ForEach-Object { [string]$_.arquivo })
    } else {
        $fallback = Get-StatusLineState
        $health.state = [string]$fallback.state
        $health.pathOk = ($health.state -eq 'ours' -or $health.state -eq 'chained')
    }
    $health
}

# claudeCode.useTerminal no settings do VS Code: on | off | unknown | noVscode
function Get-VscodeTerminalHealth($result) {
    $obj = ConvertFrom-ToolOutput $result
    if ($obj -and [string]$obj.estado -in 'on', 'off', 'unknown', 'noVscode') { return [string]$obj.estado }
    'unknown'
}

# Sessões do Claude Code que o notch conhece (claude\<sessao>.json) e se a status line rodou em cada uma (agentes\<sessao>\sessao.json)
function Get-HealthSessions {
    $dir = Join-Path $DATA 'claude'
    $sessions = New-Object System.Collections.Generic.List[object]
    $latest = $null
    if (-not [IO.Directory]::Exists($dir)) { return @{ list = @(); lastHookAt = $null } }
    $files = @([IO.Directory]::GetFiles($dir, '*.json') | ForEach-Object { New-Object IO.FileInfo $_ } | Sort-Object LastWriteTimeUtc -Descending)
    foreach ($f in $files) {
        if (-not $latest) { $latest = ConvertTo-EpochMs $f.LastWriteTimeUtc }
        if ($sessions.Count -ge $INTEGRATION_SESSIONS) { break }
        if (([DateTime]::UtcNow - $f.LastWriteTimeUtc).TotalHours -gt $INTEGRATION_SESSION_AGE -or $f.Length -gt 64KB) { continue }
        try {
            $o = [IO.File]::ReadAllText($f.FullName) | ConvertFrom-Json
            $id = [string]$o.id
            if ($id -notmatch '^[\w-]{1,64}$') { continue }
            $raw = [string]$o.origem
            $origin = $(if ($INTEGRATION_ORIGINS.ContainsKey($raw)) { $INTEGRATION_ORIGINS[$raw] } else { 'unknown' })
            # Arquivo gravado antes de o hook conhecer o app: origem "outro", mas a entrada diz claude-desktop
            if ([string]$o.entrada -like 'claude-desktop*') { $origin = 'desktop' }
            $sessions.Add(@{
                id = $id; project = [string]$o.projeto; origin = $origin
                statusLine = [IO.File]::Exists((Join-Path $DATA "agentes\$id\sessao.json"))
                updatedAt = ConvertTo-EpochMs $f.LastWriteTimeUtc
            })
        } catch { Write-NotchLog "Integração (sessão $($f.Name)): $_" }
    }
    @{ list = $sessions.ToArray(); lastHookAt = $latest }
}

# Leitura mais nova da status line: agentes\*\sessao.json ou uso\claude.json / uso\claude-<conta>.json (um por conta)
function Get-LastStatusLineAt {
    $newest = $null
    try {
        $candidates = New-Object System.Collections.Generic.List[string]
        $usoDir = Join-Path $DATA 'uso'
        if ([IO.Directory]::Exists($usoDir)) {
            foreach ($u in [IO.Directory]::GetFiles($usoDir, 'claude*.json')) {
                if ([IO.Path]::GetFileName($u) -cmatch '^claude(-[0-9a-f]{12})?\.json$') { $candidates.Add($u) }
            }
        }
        $agents = Join-Path $DATA 'agentes'
        if ([IO.Directory]::Exists($agents)) { foreach ($d in [IO.Directory]::GetDirectories($agents)) { $candidates.Add((Join-Path $d 'sessao.json')) } }
        foreach ($c in $candidates) {
            if (-not [IO.File]::Exists($c)) { continue }
            $t = (New-Object IO.FileInfo $c).LastWriteTimeUtc
            if (-not $newest -or $t -gt $newest) { $newest = $t }
        }
    } catch { Write-NotchLog "Integração (última leitura): $_" }
    $(if ($newest) { ConvertTo-EpochMs $newest } else { $null })
}

# Junta as três conferências e manda claudeHealth
function Send-IntegrationHealth($results) {
    $script:healthSince = $null
    try {
        $node = Find-NodeExe
        $sessions = Get-HealthSessions
        $health = @{
            type = 'claudeHealth'
            node = @{ found = [bool]$node; path = $(if ($node) { [string]$node } else { $null }) }
            hooks = Get-HooksHealth $results.hooks
            statusLine = Get-StatusLineHealth $results.statusLine
            vscodeTerminal = Get-VscodeTerminalHealth $results.vscode
            lastHookAt = $sessions.lastHookAt
            lastStatusLineAt = Get-LastStatusLineAt
            sessions = $sessions.list
            checkedAt = ConvertTo-EpochMs ([DateTime]::UtcNow)
        }
        Send-ToUi $health
    } catch { Write-NotchLog "Integração (saúde): $_" }
}

# Confere hooks, status line e VS Code (três "--verificar" em paralelo) e manda claudeHealth quando todos voltarem
function Update-IntegrationHealth {
    if ($script:healthSince -and ([DateTime]::UtcNow - $script:healthSince).TotalMilliseconds -lt $INTEGRATION_BUSY_MS) { return }
    $script:healthSince = [DateTime]::UtcNow
    $shared = @{ results = @{}; pending = 3 }
    $onDone = {
        param($c, $r)
        $c.shared.results[$c.key] = $r
        $c.shared.pending--
        if ($c.shared.pending -le 0) { Send-IntegrationHealth $c.shared.results }
    }
    Start-NodeTool 'instalar-hooks.js' @('--verificar') $onDone @{ shared = $shared; key = 'hooks' }
    Start-NodeTool 'instalar-statusline.js' @('--verificar') $onDone @{ shared = $shared; key = 'statusLine' }
    Start-NodeTool 'vscode-terminal.js' @('--verificar') $onDone @{ shared = $shared; key = 'vscode' }
}

# ----- corrigir -----

# Texto curto do resultado de um script
function Format-ToolText($result) {
    $text = ($result.out + "`n" + $result.err).Trim()
    if ($result.timedOut) { $text = 'Passou do tempo.' }
    elseif ($result.reason -eq 'nonode') { $text = 'Node.js não encontrado.' }
    elseif ($result.reason) { $text = 'Não consegui rodar o instalador.' }
    if ($text.Length -gt 600) { $text = $text.Substring(0, 600) }
    $text
}

# Manda o resultado, atualiza a saúde e o estado da status line
function Complete-IntegrationFix([string]$Target, [bool]$Ok, [string]$Output) {
    Send-ToUi @{ type = 'claudeFixResult'; target = $Target; ok = $Ok; output = $Output }
    $script:healthSince = $null   # a conferência de antes não vale mais
    Update-IntegrationHealth
    Send-UsageStatus
}

# Roda os instaladores da fila um depois do outro
function Step-IntegrationFix($ctx) {
    if ($ctx.queue.Count -eq 0) { Complete-IntegrationFix $ctx.target $ctx.ok $ctx.output.ToString().Trim(); return }
    $tool = [string]$ctx.queue.Dequeue()
    Start-NodeTool $tool @() {
        param($c, $r)
        if (-not $r.ok) { $c.ok = $false }
        [void]$c.output.AppendLine((Format-ToolText $r))
        Step-IntegrationFix $c
    } $ctx
}

function Start-IntegrationFix([string]$Target) {
    $queue = New-Object System.Collections.Queue
    if ($Target -eq 'hooks' -or $Target -eq 'all') { $queue.Enqueue('instalar-hooks.js') }
    if ($Target -eq 'statusLine' -or $Target -eq 'all') { $queue.Enqueue('instalar-statusline.js') }
    if ($queue.Count -eq 0) { return }
    Step-IntegrationFix @{ target = $Target; ok = $true; output = (New-Object System.Text.StringBuilder); queue = $queue }
}

# ----- terminal do VS Code -----

# copy: põe o ajuste na área de transferência | enable: roda vscode-terminal.js --ligar (backup do settings.json do VS Code)
function Invoke-VscodeTerminal([string]$Action) {
    if ($Action -eq 'copy') {
        $copied = $false
        for ($i = 0; $i -lt 3 -and -not $copied; $i++) {
            try { [System.Windows.Clipboard]::SetText($VSCODE_TERMINAL_SNIPPET); $copied = $true } catch { Start-Sleep -Milliseconds 60 }
        }
        Send-ToUi @{ type = 'claudeFixResult'; target = 'vscodeCopy'; ok = $copied; output = $(if ($copied) { 'Copiado' } else { 'Não consegui copiar' }) }
        return
    }
    if ($Action -ne 'enable') { return }
    Start-NodeTool 'vscode-terminal.js' @('--ligar') {
        param($c, $r)
        $obj = ConvertFrom-ToolOutput $r
        $done = [bool]($obj -and $obj.ok -eq $true)
        $text = $(
            if ($r.reason -eq 'nonode') { 'Node.js não encontrado.' }
            elseif ($r.exitCode -eq 2) { 'O settings.json do VS Code tem comentários: use "Copiar ajuste".' }
            elseif ($obj -and $obj.estado -eq 'noVscode') { 'VS Code não encontrado.' }
            elseif ($done -and $obj.mudou -eq $true) { 'Ligado. O backup ficou ao lado do settings.json.' }
            elseif ($done) { 'Já estava ligado.' }
            else { 'Não consegui ligar.' }
        )
        Complete-IntegrationFix 'vscodeEnable' $done $text
    }
}

# ----- ciclo de vida e mensagens -----

# Nada periódico: a conferência é só a pedido (chamada no ready)
function Start-Integration { }

# Para o timer e os scripts em andamento (chamada ao fechar)
function Stop-Integration {
    if ($script:nodeTimer) { $script:nodeTimer.Stop() }
    foreach ($j in @($script:nodeJobs)) { try { $j.Proc.Kill() } catch {}; try { $j.Proc.Dispose() } catch {} }
    $script:nodeJobs.Clear()
}

# Mensagens da interface: claudeHealth | claudeFix | vscodeTerminal
function Invoke-IntegrationAction($msg) {
    switch ($msg.type) {
        'claudeHealth'   { Update-IntegrationHealth }
        'claudeFix'      { $t = [string]$msg.target; if ($t -in 'hooks', 'statusLine', 'all') { Start-IntegrationFix $t } }
        'vscodeTerminal' { $a = [string]$msg.action; if ($a -in 'copy', 'enable') { Invoke-VscodeTerminal $a } }
    }
}
