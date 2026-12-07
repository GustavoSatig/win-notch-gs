# ---------- USO DA IA ----------
# Uso do limite da IA (% das janelas de 5 h e da semana) e status line do Claude Code.
# Cada fonte grava uso\<fonte>.json (a do Claude: notch\claude\statusline.js). O host vigia a pasta e manda tudo para a interface.
# Para o Claude, também lê o cache do próprio Claude Code (~/.claude.json, claude-usage-cache.cs) e o histórico do Claude Desktop
# (Claude-Data\<pasta>\plan-usage-history.json): vale o mais novo dos três (campo "via" = cache ou desktop).
# Mensagens: host -> UI 'usage' { sources } e 'usageStatus' { state; detail }; UI -> host 'usageStatus' e 'usageInstall' { remove }
# Carregado pelo notch2.ps1 ($ROOT, $DATA, $win, Send-ToUi, Write-NotchLog e Notch2.FolderWatch já existem).
$USAGE_DIR        = Join-Path $DATA 'uso'
$USAGE_MAX_FILES  = 8            # fontes lidas por vez
$USAGE_MAX_BYTES  = 32KB         # arquivo maior que isso é ignorado
# settings.json do Claude Code (NOTCH_CLAUDE_SETTINGS troca o arquivo, só para testes)
$CLAUDE_SETTINGS  = if ($env:NOTCH_CLAUDE_SETTINGS) { $env:NOTCH_CLAUDE_SETTINGS } else { Join-Path ([Environment]::GetFolderPath('UserProfile')) '.claude\settings.json' }

# ~/.claude.json: o Claude Code guarda ali o último uso do limite (cachedUsageUtilization). NOTCH_CLAUDE_JSON troca o arquivo, só para testes
$CLAUDE_JSON      = if ($env:NOTCH_CLAUDE_JSON) { $env:NOTCH_CLAUDE_JSON } else { Join-Path ([Environment]::GetFolderPath('UserProfile')) '.claude.json' }
# Pasta de dados do Claude Desktop (NOTCH_CLAUDE_DATA_DIR troca a pasta, só para testes)
$CLAUDE_DATA_DIR  = if ($env:NOTCH_CLAUDE_DATA_DIR) { $env:NOTCH_CLAUDE_DATA_DIR } else { Join-Path $env:LOCALAPPDATA 'Claude-Data' }
# Leitor do cache (claude-usage-cache.cs); se não compilar, o uso segue só pela status line
$script:usageCacheOk = $false
try {
    Add-Type -ReferencedAssemblies System.Web.Extensions -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'claude-usage-cache.cs')))
    $script:usageCacheOk = $true
} catch { Write-NotchLog "Uso (compilar cache): $_" }

$script:usageWatch     = $null
$script:usageCacheWatch = $null   # vigia do ~/.claude.json
$script:usageDesktopWatch = $null # vigia da pasta do histórico do Claude Desktop
$script:usageDesktopLogged = 0    # última amostra do Desktop já registrada no log
$script:usageDesktopErr = $null   # último erro do Desktop já registrado no log
$script:usageCacheLogged = 0      # último fetchedAt já registrado no log
$script:usageCacheErr = $null     # último erro do cache já registrado no log
$script:usageSignature = ''
$script:usageInstalling = $false  # instalador da status line em andamento
$script:nodeExe        = $null    # node.exe achado ($false = não achou)

# Assinatura da pasta: nome + data + tamanho dos arquivos. Só relê quando ela muda
function Get-UsageSignature {
    $names = [IO.Directory]::GetFiles($USAGE_DIR, '*.json')
    ($names | Sort-Object | ForEach-Object { $i = New-Object IO.FileInfo $_; "$($i.Name)|$($i.LastWriteTimeUtc.Ticks)|$($i.Length)" }) -join ';'
}

# Módulo "Uso da IA" ligado? (modulos.uso; sem a configuração, ligado)
function Test-UsageModuleOn {
    try { $m = $script:notchSettings.modulos; -not ($m -is [System.Collections.IDictionary] -and $m['uso'] -eq $false) } catch { $true }
}

# Uso do cache do Claude Code como texto JSON (ou $null). Registra no log, sem valores nem conta, uma vez por busca nova ou erro novo
function Read-UsageCache {
    if (-not $script:usageCacheOk -or -not (Test-UsageModuleOn)) { return $null }
    try {
        $text = [Notch2.ClaudeUsageCache]::Read($CLAUDE_JSON)
        $err = [Notch2.ClaudeUsageCache]::LastError
        if ($err -ne $script:usageCacheErr) { $script:usageCacheErr = $err; if ($err) { Write-NotchLog "Uso: cache do Claude Code ($err)" } }
        $stamp = [Notch2.ClaudeUsageCache]::LastFetchedAtMs
        if ($text -and $stamp -ne $script:usageCacheLogged) {
            $script:usageCacheLogged = $stamp
            Write-NotchLog ('Uso: cache do Claude Code de ' + [DateTimeOffset]::FromUnixTimeMilliseconds($stamp).LocalDateTime.ToString('HH:mm'))
        }
        $text
    } catch { Write-NotchLog "Uso (cache): $_"; $null }
}

# Uso do histórico do Claude Desktop como texto JSON (ou $null). O horário de volta vem do cache já lido ($CacheText).
# Registra no log, sem valores, uma vez por amostra nova ou erro novo (histórico ausente = Desktop não instalado, não é erro)
function Read-UsageDesktop([string]$CacheText) {
    if (-not $script:usageCacheOk -or -not (Test-UsageModuleOn)) { return $null }
    try {
        $text = [Notch2.ClaudeUsageDesktop]::Read($CLAUDE_DATA_DIR, $CacheText)
        $err = [Notch2.ClaudeUsageDesktop]::LastError
        if ($err -ne $script:usageDesktopErr) { $script:usageDesktopErr = $err; if ($err -and $err -ne 'histórico não encontrado') { Write-NotchLog "Uso: histórico do Claude Desktop ($err)" } }
        $stamp = [Notch2.ClaudeUsageDesktop]::LastSampleAtMs
        if ($text -and $stamp -ne $script:usageDesktopLogged) {
            $script:usageDesktopLogged = $stamp
            Write-NotchLog ('Uso: histórico do Claude Desktop de ' + [DateTimeOffset]::FromUnixTimeMilliseconds($stamp).LocalDateTime.ToString('HH:mm'))
        }
        $text
    } catch { Write-NotchLog "Uso (Desktop): $_"; $null }
}

# Lê as fontes válidas e manda para a interface. Fonte válida: nome ^[a-z0-9-]{1,32}.json, versao 1, "fonte" igual ao nome do arquivo
function Update-Usage([switch]$Force) {
    try {
        if (-not [IO.Directory]::Exists($USAGE_DIR)) { return }
        # Uso do cache do Claude Code (~/.claude.json): lido antes da assinatura, que também muda quando ele traz uma busca nova
        $cacheText = Read-UsageCache
        $cacheStamp = $(if ($cacheText) { [Notch2.ClaudeUsageCache]::LastFetchedAtMs } else { 0 })
        # Histórico do Claude Desktop: só a amostra mais nova; herda o horário de volta do cache
        $desktopText = Read-UsageDesktop $cacheText
        $desktopStamp = $(if ($desktopText) { [Notch2.ClaudeUsageDesktop]::LastSampleAtMs } else { 0 })
        $sig = (Get-UsageSignature) + "|cache:$cacheStamp|desk:$desktopStamp"
        if (-not $Force -and $sig -eq $script:usageSignature) { return }
        $script:usageSignature = $sig
        $texts = New-Object System.Collections.Generic.List[string]
        $claudeText = $null   # uso\claude.json válido (status line); entra depois, junto com o cache
        $files = @([IO.Directory]::GetFiles($USAGE_DIR, '*.json') | Sort-Object)
        foreach ($f in $files) {
            if ($texts.Count -ge $USAGE_MAX_FILES) { break }
            try {
                $id = [IO.Path]::GetFileNameWithoutExtension($f)
                if ($id -cnotmatch '^[a-z0-9-]{1,32}$') { continue }
                if ((New-Object IO.FileInfo $f).Length -gt $USAGE_MAX_BYTES) { continue }
                $text = [IO.File]::ReadAllText($f)
                $obj = $text | ConvertFrom-Json
                if ($obj.versao -ne 1 -or $obj.fonte -cne $id -or $null -eq $obj.janelas) { continue }
                if ($id -ceq 'claude' -and $script:usageCacheOk) { $claudeText = $text.Trim(); continue }
                $texts.Add($text.Trim())
            } catch { Write-NotchLog "Uso ($f): $_" }
        }
        # Claude: vale o mais novo entre a status line, o cache do Claude Code e o histórico do Claude Desktop (qualquer um pode existir sem os outros)
        if ($script:usageCacheOk) {
            try {
                $merged = [Notch2.ClaudeUsageCache]::Merge($claudeText, $cacheText, $desktopText)
                if ($merged) {
                    $texts.Insert(0, $merged.Trim())
                    if ($texts.Count -gt $USAGE_MAX_FILES) { $texts.RemoveAt($texts.Count - 1) }
                }
            } catch { Write-NotchLog "Uso (cache): $_"; if ($claudeText) { $texts.Insert(0, $claudeText) } }
        }
        # JSON montado com o texto cru dos arquivos (ConvertTo-Json do PS 5.1 estraga listas de 1 item)
        $json = '{"type":"usage","sources":[' + ($texts -join ',') + ']}'
        if ($script:core) { $script:core.PostWebMessageAsJson($json) }
    } catch { Write-NotchLog "Uso: $_" }
}

# node.exe: PATH ou pasta padrão do instalador do Node ($false = não achou)
function Find-NodeExe {
    if ($null -ne $script:nodeExe) { return $script:nodeExe }
    $found = $false
    $dirs = @(($env:PATH -split ';') | Where-Object { $_ }) + @(Join-Path $env:ProgramFiles 'nodejs')
    foreach ($d in $dirs) {
        try { $p = Join-Path $d.Trim('"') 'node.exe'; if ([IO.File]::Exists($p)) { $found = $p; break } } catch {}
    }
    $script:nodeExe = $found
    $found
}

# Como está a status line no settings.json do Claude Code: ours | chained | other | none | error
function Get-StatusLineState {
    $state = 'none'; $detail = $null
    try {
        if ([IO.File]::Exists($CLAUDE_SETTINGS)) {
            $cfg = [IO.File]::ReadAllText($CLAUDE_SETTINGS) | ConvertFrom-Json
            $command = $(if ($cfg -and $cfg.statusLine) { [string]$cfg.statusLine.command } else { '' })
            if ($command.Trim()) {
                $norm = $command.Replace('\', '/').ToLowerInvariant()
                if ($norm.Contains('notch/claude/statusline.js')) { $state = $(if ($norm -match '\s--encadear(\s|$)') { 'chained' } else { 'ours' }) }
                else { $state = 'other'; $detail = $command.Trim() }
            }
        }
    } catch { $state = 'error'; $detail = 'settings.json do Claude Code inválido' }
    # Sem node não dá para instalar (e a status line do notch também não roda)
    if (($state -eq 'none' -or $state -eq 'other') -and -not (Find-NodeExe)) { $state = 'error'; $detail = 'Node.js não encontrado' }
    @{ type = 'usageStatus'; state = $state; detail = $detail }
}

function Send-UsageStatus { try { Send-ToUi (Get-StatusLineState) } catch { Write-NotchLog "Uso (estado): $_" } }

# Roda node instalar-statusline.js [--remover] pelo executor genérico (integration.ps1) e manda o estado novo ao terminar
function Start-UsageInstall([bool]$Remove) {
    if ($script:usageInstalling) { return }
    if (-not (Find-NodeExe)) { Send-ToUi @{ type = 'usageStatus'; state = 'error'; detail = 'Node.js não encontrado' }; return }
    $script:usageInstalling = $true
    Start-NodeTool 'instalar-statusline.js' $(if ($Remove) { @('--remover') } else { @() }) {
        param($c, $r)
        $script:usageInstalling = $false
        Send-UsageStatus
        # A saúde da integração (Ajustes › Claude) muda junto
        Update-IntegrationHealth
    }
}

# Liga a vigia da pasta uso\ e manda a primeira leitura (chamado no 'ready')
function Start-UsageWatch {
    try {
        New-Item -ItemType Directory -Force -Path $USAGE_DIR | Out-Null
        if ($script:usageWatch) { try { $script:usageWatch.Dispose() } catch {} }
        $script:usageWatch = New-Object Notch2.FolderWatch($USAGE_DIR, '*.json', $false, $win.Dispatcher, [Action]{ Update-Usage })
    } catch { Write-NotchLog "Uso (vigia): $_" }
    # Vigia do ~/.claude.json (pasta do usuário, só o arquivo): relê o cache quando o Claude Code grava
    try {
        if ($script:usageCacheWatch) { try { $script:usageCacheWatch.Dispose() } catch {} ; $script:usageCacheWatch = $null }
        if ($script:usageCacheOk) {
            $claudeJsonDir = Split-Path -Parent $CLAUDE_JSON
            if ([IO.Directory]::Exists($claudeJsonDir)) {
                $script:usageCacheWatch = New-Object Notch2.FolderWatch($claudeJsonDir, (Split-Path -Leaf $CLAUDE_JSON), $false, $win.Dispatcher, [Action]{ Update-Usage })
            }
        }
    } catch { Write-NotchLog "Uso (vigia do cache): $_" }
    # Vigia da pasta do plan-usage-history.json do Claude Desktop (só o arquivo): relê quando o Desktop grava
    try {
        if ($script:usageDesktopWatch) { try { $script:usageDesktopWatch.Dispose() } catch {} ; $script:usageDesktopWatch = $null }
        if ($script:usageCacheOk) {
            $desktopFile = [Notch2.ClaudeUsageDesktop]::FindFile($CLAUDE_DATA_DIR)
            if ($desktopFile) {
                $script:usageDesktopWatch = New-Object Notch2.FolderWatch((Split-Path -Parent $desktopFile), (Split-Path -Leaf $desktopFile), $false, $win.Dispatcher, [Action]{ Update-Usage })
            }
        }
    } catch { Write-NotchLog "Uso (vigia do Desktop): $_" }
    try { Update-Usage -Force; Send-UsageStatus } catch { Write-NotchLog "Uso (leitura): $_" }
}

# Para a vigia (chamado no Closed da janela; os scripts node são parados em Stop-Integration)
function Stop-UsageWatch {
    if ($script:usageWatch) { try { $script:usageWatch.Dispose() } catch {}; $script:usageWatch = $null }
    if ($script:usageCacheWatch) { try { $script:usageCacheWatch.Dispose() } catch {}; $script:usageCacheWatch = $null }
    if ($script:usageDesktopWatch) { try { $script:usageDesktopWatch.Dispose() } catch {}; $script:usageDesktopWatch = $null }
}

# Mensagens da interface: usageStatus (reenvia leituras e estado da status line) | usageInstall (instala ou remove a status line do notch)
function Invoke-UsageAction($msg) {
    switch ($msg.type) {
        'usageStatus'  { Update-Usage -Force; Send-UsageStatus }
        'usageInstall' { Start-UsageInstall ([bool]$msg.remove) }
    }
}
