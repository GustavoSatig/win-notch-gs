# ---------- AGENTES ----------
# Subagentes do Claude Code por sessão. O hook (notch\claude\hook.js) grava em agentes\<sessao>\:
#   <agentId>.json  um por subagente (estado, modelo, atividade...)
#   sessao.json     modelo/esforço/contexto da sessão principal (da status line)
#   lancar-*.pend/.usado, *.tmp e *.lock  internos do hook (ignorados aqui; os velhos são apagados)
# O host só avisa a interface quando algo muda (vigia de pasta + espera de 400 ms para juntar rajadas); parado não gasta nada.
# Mensagem: host -> UI 'agents' { sessions: [ { id; info; agents } ] }

$AGENTS_DIR         = Join-Path $DATA 'agentes'
$AGENTS_DEBOUNCE_MS = 400        # espera para juntar várias gravações seguidas numa leitura só
$AGENTS_MAX_AGE_H   = 6          # agente (ou pasta da sessão) sem mudança há mais que isso: apaga
$AGENTS_TEMP_AGE_H  = 1          # .pend, .usado, .tmp e .lock soltos há mais que isso: apaga
$AGENTS_CLEAN_EVERY = 60         # limpeza no máximo a cada tantos segundos
$AGENTS_MAX_BYTES   = 65536      # arquivo maior que isso é ignorado
$AGENTS_MAX_PER_SESSION = 40     # agentes enviados por sessão (os mais recentes)
$AGENTS_MAX_SESSIONS    = 12     # sessões enviadas (as com gravação mais recente)

$script:agentsWatch     = $null
$script:agentsSignature = $null
$script:agentsCache     = @{}   # caminho -> @{ stamp; text } (text = $null se o JSON é inválido); só relê o que mudou
$script:agentsCleanedAt = [DateTime]::MinValue

$agentsTimer = New-Object System.Windows.Threading.DispatcherTimer
$agentsTimer.Interval = [TimeSpan]::FromMilliseconds($AGENTS_DEBOUNCE_MS)
$agentsTimer.Add_Tick({ $agentsTimer.Stop(); Update-Agents })

# A vigia avisou: agenda uma leitura (várias avisos dentro da espera viram uma só)
function Request-AgentsUpdate {
    if (-not $agentsTimer.IsEnabled) { $agentsTimer.Start() }
}

# Apaga o que ficou velho: agentes e lançamentos soltos, travas esquecidas e pastas de sessão paradas
function Clear-AgentsFolder {
    $now = [DateTime]::UtcNow
    if (($now - $script:agentsCleanedAt).TotalSeconds -lt $AGENTS_CLEAN_EVERY) { return }
    $script:agentsCleanedAt = $now
    try {
        foreach ($dir in (New-Object IO.DirectoryInfo $AGENTS_DIR).GetDirectories()) {
            try {
                foreach ($fi in $dir.GetFiles()) {
                    $hours = ($now - $fi.LastWriteTimeUtc).TotalHours
                    $isTemp = $fi.Extension -in '.pend', '.usado', '.tmp'
                    $isOldAgent = $fi.Extension -eq '.json' -and $fi.Name -ne 'sessao.json' -and $hours -gt $AGENTS_MAX_AGE_H
                    if (($isTemp -and $hours -gt $AGENTS_TEMP_AGE_H) -or $isOldAgent) { try { $fi.Delete() } catch {} }
                }
                foreach ($lock in $dir.GetDirectories('*.lock')) {
                    if (($now - $lock.LastWriteTimeUtc).TotalHours -gt $AGENTS_TEMP_AGE_H) { try { $lock.Delete() } catch {} }
                }
                # Pasta sem nada novo há muito tempo (sessão acabou sem o SessionEnd): some inteira
                $newest = [DateTime]::MinValue
                foreach ($fi in $dir.GetFiles()) { if ($fi.LastWriteTimeUtc -gt $newest) { $newest = $fi.LastWriteTimeUtc } }
                if ($newest -eq [DateTime]::MinValue) { $newest = $dir.LastWriteTimeUtc }
                if (($now - $newest).TotalHours -gt $AGENTS_MAX_AGE_H) { try { $dir.Delete($true) } catch {} }
            } catch {}
        }
    } catch { Write-NotchLog "Agentes (limpar): $_" }
}

# Texto JSON de um arquivo (do cache se não mudou); $null se vazio, grande demais ou JSON inválido
function Get-AgentsFileText($fi) {
    $stamp = "$($fi.LastWriteTimeUtc.Ticks)|$($fi.Length)"
    $hit = $script:agentsCache[$fi.FullName]
    if ($hit -and $hit.stamp -eq $stamp) { return $hit.text }
    $json = $null
    if ($fi.Length -gt 0 -and $fi.Length -le $AGENTS_MAX_BYTES) {
        try {
            $raw = [IO.File]::ReadAllText($fi.FullName)
            $null = $raw | ConvertFrom-Json   # descarta JSON inválido
            $json = $raw
        } catch {}
    }
    $script:agentsCache[$fi.FullName] = @{ stamp = $stamp; text = $json }
    $json
}

# Lê as pastas das sessões e manda para a interface (só se algo mudou, ou com -Force)
function Update-Agents([switch]$Force) {
    try {
        if (-not [IO.Directory]::Exists($AGENTS_DIR)) {
            if ($Force -or $script:agentsSignature) {
                $script:agentsSignature = ''
                if ($script:core) { $script:core.PostWebMessageAsJson('{"type":"agents","sessions":[]}') }
            }
            return
        }
        Clear-AgentsFolder

        # Só *.json, e a pasta tem que ter nome de sessão
        $sessions = @()
        $sig = New-Object System.Text.StringBuilder
        foreach ($dir in (New-Object IO.DirectoryInfo $AGENTS_DIR).GetDirectories()) {
            if ($dir.Name -notmatch '^[\w-]+$') { continue }
            $files = @($dir.GetFiles('*.json') | Where-Object { $_.Extension -eq '.json' })
            if (-not $files.Count) { continue }
            foreach ($fi in $files) { $null = $sig.Append($fi.FullName).Append('|').Append($fi.LastWriteTimeUtc.Ticks).Append('|').Append($fi.Length).Append(';') }
            $sessions += , @{ id = $dir.Name; files = $files }
        }
        $signature = $sig.ToString()
        if (-not $Force -and $signature -eq $script:agentsSignature) { return }
        $script:agentsSignature = $signature

        $seenPaths = @{}
        $groups = @()
        foreach ($s in $sessions) {
            $infoText = 'null'
            $agentFiles = @()
            foreach ($fi in $s.files) {
                $seenPaths[$fi.FullName] = $true
                if ($fi.Name -eq 'sessao.json') { $t = Get-AgentsFileText $fi; if ($t) { $infoText = $t } }
                else { $agentFiles += $fi }
            }
            if (-not $agentFiles.Count) { continue }
            $texts = @()
            $newest = [DateTime]::MinValue
            foreach ($fi in ($agentFiles | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First $AGENTS_MAX_PER_SESSION)) {
                $t = Get-AgentsFileText $fi
                if ($t) { $texts += $t; if ($fi.LastWriteTimeUtc -gt $newest) { $newest = $fi.LastWriteTimeUtc } }
            }
            if (-not $texts.Count) { continue }
            $groups += , @{ newest = $newest; json = '{"id":"' + $s.id + '","info":' + $infoText + ',"agents":[' + ($texts -join ',') + ']}' }
        }
        # Tira do cache o que sumiu da pasta
        foreach ($key in @($script:agentsCache.Keys)) { if (-not $seenPaths.ContainsKey($key)) { $script:agentsCache.Remove($key) } }

        $sorted = @($groups | Sort-Object { $_.newest } -Descending | Select-Object -First $AGENTS_MAX_SESSIONS)
        # JSON montado com o texto cru dos arquivos (ConvertTo-Json do PS 5.1 estraga listas de 1 item)
        $json = '{"type":"agents","sessions":[' + (($sorted | ForEach-Object { $_.json }) -join ',') + ']}'
        if ($script:core) { $script:core.PostWebMessageAsJson($json) }
    } catch { Write-NotchLog "Agentes: $_" }
}

# Liga a vigia da pasta agentes\ e manda a primeira leitura (chamado no 'ready')
function Start-AgentsWatch {
    try {
        $null = New-Item -ItemType Directory -Force -Path $AGENTS_DIR
        if ($script:agentsWatch) { try { $script:agentsWatch.Dispose() } catch {} }
        $script:agentsWatch = New-Object Notch2.FolderWatch($AGENTS_DIR, '*.json', $true, $win.Dispatcher, [Action]{ Request-AgentsUpdate })
    } catch { Write-NotchLog "Agentes (vigia): $_" }
    $script:agentsCleanedAt = [DateTime]::MinValue
    Update-Agents -Force
}

# Para a vigia e os timers (chamado no Closed da janela)
function Stop-AgentsWatch {
    $agentsTimer.Stop()
    if ($script:agentsWatch) { try { $script:agentsWatch.Dispose() } catch {}; $script:agentsWatch = $null }
    $script:agentsCache = @{}
    $script:agentsSignature = $null
}
