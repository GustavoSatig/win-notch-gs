# ---------- USO DA IA ----------
# Uso do limite da IA (% das janelas de 5 h e da semana) e status line do Claude Code.
# Cada fonte grava uso\<fonte>.json (a do Claude: notch\claude\statusline.js). O host vigia a pasta e manda tudo para a interface.
# Para o Claude, também lê o cache do próprio Claude Code (~/.claude.json, claude-usage-cache.cs) e o histórico do Claude Desktop
# (Claude-Data\<pasta>\plan-usage-history.json): vale o mais novo dos três (campo "via" = cache ou desktop).
# Contas: cada conta do Claude é uma fonte própria (claude-<chave>, chave = hash do organizationUuid); o mais novo vale dentro de cada conta,
# e o Desktop numa conta e o terminal noutra viram duas linhas. uso\claude.json (sem conta, de antes) conta como da conta logada agora.
# Mensagens: host -> UI 'usage' { sources } e 'usageStatus' { state; detail }; UI -> host 'usageStatus' e 'usageInstall' { remove }
# O host também pede o número ao claude -p /usage sozinho (usage-refresh.ps1: 'usageRefresh' U->H, 'usageRefreshState' H->U); o cache que ele regrava entra por aqui
# Carregado pelo notch2.ps1 ($ROOT, $DATA, $win, Send-ToUi, Write-NotchLog e Notch2.FolderWatch já existem).
$USAGE_DIR        = Join-Path $DATA 'uso'
$USAGE_MAX_FILES  = 8            # outras fontes (que não são o Claude) lidas por vez
$USAGE_MAX_CLAUDE = 4            # contas do Claude mostradas por vez (as de leitura mais nova)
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
    if ($script:csBundled -notcontains 'claude-usage-cache.cs') { Add-Type -ReferencedAssemblies System.Web.Extensions -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'claude-usage-cache.cs'))) }
    $script:usageCacheOk = $true
} catch { Write-NotchLog "Uso (compilar cache): $_" }

$script:usageWatch     = $null
$script:usageCacheWatch = $null   # vigia do ~/.claude.json
$script:usageDesktopWatches = @() # vigias das pastas do histórico do Claude Desktop (uma por pasta, até 4)
$script:usageDesktopLogged = 0    # última amostra do Desktop já registrada no log
$script:usageDesktopErr = $null   # último erro do Desktop já registrado no log
$script:usageCacheLogged = 0      # último fetchedAt já registrado no log
$script:usageCacheErr = $null     # último erro do cache já registrado no log
$script:usageSignature = ''
$script:usageFilesSig = $null     # assinatura da pasta uso\ na última leitura dos arquivos
$script:usageClaudeFiles = @()    # textos dos uso\claude*.json válidos (status line)
$script:usageOtherTexts = @()     # textos das outras fontes válidas
$script:usageKnown = $null        # por conta, a leitura mais nova da status line ou do cache (de onde o Desktop herda o horário de volta)
$script:usageKnownStamp = $null   # fetchedAt do cache e conta logada com que $script:usageKnown foi montado
$script:usageInstalling = $false  # instalador da status line em andamento
$script:nodeExe        = $null    # node.exe achado ($false = não achou)

# Assinatura da pasta: nome + data + tamanho dos arquivos. Só relê quando ela muda
function Get-UsageSignature {
    $names = [IO.Directory]::GetFiles($USAGE_DIR, '*.json')
    ($names | Sort-Object | ForEach-Object { $i = New-Object IO.FileInfo $_; "$($i.Name)|$($i.LastWriteTimeUtc.Ticks)|$($i.Length)" }) -join ';'
}

# Módulo "Uso da IA" ligado? (modulos.uso; sem a configuração, ligado)
function Test-UsageModuleOn { Test-ModuleOn 'uso' }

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
            $at = [DateTimeOffset]::FromUnixTimeMilliseconds($stamp).LocalDateTime
            $fmt = if ($at.Date -eq [DateTime]::Today) { 'HH:mm' } else { 'dd/MM HH:mm' }   # leitura de outro dia leva a data
            Write-NotchLog ('Uso: cache do Claude Code de ' + $at.ToString($fmt, [Globalization.CultureInfo]::InvariantCulture))
        }
        $text
    } catch { Write-NotchLog "Uso (cache): $_"; $null }
}

# Uso do histórico do Claude Desktop como lista de textos JSON, uma por conta ($Known = leitura mais nova de cada conta, de onde vem o horário de volta).
# Registra no log, sem valores nem conta, uma vez por amostra nova ou erro novo (histórico ausente = Desktop não instalado, não é erro)
function Read-UsageDesktop($Known) {
    if (-not $script:usageCacheOk -or -not (Test-UsageModuleOn)) { return @() }
    try {
        $texts = @([Notch2.ClaudeUsageDesktop]::Read($CLAUDE_DATA_DIR, $Known))
        $err = [Notch2.ClaudeUsageDesktop]::LastError
        if ($err -ne $script:usageDesktopErr) { $script:usageDesktopErr = $err; if ($err -and $err -ne 'histórico não encontrado') { Write-NotchLog "Uso: histórico do Claude Desktop ($err)" } }
        $stamp = [Notch2.ClaudeUsageDesktop]::LastSampleAtMs
        if ($texts.Count -and $stamp -ne $script:usageDesktopLogged) {
            $script:usageDesktopLogged = $stamp
            $at = [DateTimeOffset]::FromUnixTimeMilliseconds($stamp).LocalDateTime
            $fmt = if ($at.Date -eq [DateTime]::Today) { 'HH:mm' } else { 'dd/MM HH:mm' }   # leitura de outro dia leva a data
            Write-NotchLog ('Uso: histórico do Claude Desktop de ' + $at.ToString($fmt, [Globalization.CultureInfo]::InvariantCulture))
        }
        $texts
    } catch { Write-NotchLog "Uso (Desktop): $_"; @() }
}

# Lê os uso\*.json: os do Claude (claude.json ou claude-<chave>.json, que entram na junção por conta) e as outras fontes válidas.
# Fonte válida: nome ^[a-z0-9-]{1,32}.json, versao 1, "fonte" igual ao nome do arquivo; no Claude com chave, "conta" (se vier) igual à chave
function Read-UsageFiles {
    $claude = New-Object System.Collections.Generic.List[string]
    $others = New-Object System.Collections.Generic.List[string]
    $files = @([IO.Directory]::GetFiles($USAGE_DIR, '*.json') | Sort-Object)
    foreach ($f in $files) {
        if ($others.Count -ge $USAGE_MAX_FILES -and $claude.Count -ge $USAGE_MAX_FILES) { break }
        try {
            $id = [IO.Path]::GetFileNameWithoutExtension($f)
            if ($id -cnotmatch '^[a-z0-9-]{1,32}$') { continue }
            if ((New-Object IO.FileInfo $f).Length -gt $USAGE_MAX_BYTES) { continue }
            $text = [IO.File]::ReadAllText($f)
            $obj = $text | ConvertFrom-Json
            if ($obj.versao -ne 1 -or $obj.fonte -cne $id -or $null -eq $obj.janelas) { continue }
            if ($script:usageCacheOk -and $id -cmatch '^claude(-[0-9a-f]{12})?$') {
                if ($id.Length -gt 6 -and $null -ne $obj.conta -and $obj.conta -cne $id.Substring(7)) { continue }
                if ($claude.Count -lt $USAGE_MAX_FILES) { $claude.Add($text.Trim()) }
                continue
            }
            if ($others.Count -lt $USAGE_MAX_FILES) { $others.Add($text.Trim()) }
        } catch { Write-NotchLog "Uso ($f): $_" }
    }
    $script:usageClaudeFiles = $claude.ToArray()
    $script:usageOtherTexts = $others.ToArray()
}

# Lê as fontes válidas e manda para a interface (Claude: uma leitura por conta, a mais nova de cada; depois as outras fontes)
function Update-Usage([switch]$Force) {
    try {
        if (-not [IO.Directory]::Exists($USAGE_DIR)) { return }
        # Uso do cache do Claude Code (~/.claude.json): lido antes da assinatura, que também muda quando ele traz uma busca nova
        $cacheText = Read-UsageCache
        $cacheStamp = $(if ($cacheText) { [Notch2.ClaudeUsageCache]::LastFetchedAtMs } else { 0 })
        # Arquivos da pasta uso\: só relê quando a pasta mudou (ou com -Force); a leitura de cada conta serve de base do horário de volta do Desktop
        $filesSig = Get-UsageSignature
        # A conta logada (do oauthAccount) também entra: o uso\claude.json de antes da separação conta como dela
        $currentKey = $(if ($script:usageCacheOk) { [string][Notch2.ClaudeUsageCache]::CurrentKey } else { '' })
        $knownStamp = "$cacheStamp|$currentKey"
        if ($Force -or $filesSig -ne $script:usageFilesSig) {
            Read-UsageFiles
            $script:usageFilesSig = $filesSig
            $script:usageKnownStamp = $null
        }
        if ($script:usageCacheOk -and $knownStamp -cne $script:usageKnownStamp) {
            try { $script:usageKnown = [Notch2.ClaudeUsageCache]::KnownByAccount([string[]]@($script:usageClaudeFiles), $cacheText) } catch { Write-NotchLog "Uso (contas): $_"; $script:usageKnown = $null }
            $script:usageKnownStamp = $knownStamp
        }
        # Histórico do Claude Desktop: a amostra mais nova de cada conta; herda o horário de volta da leitura da mesma conta
        $desktopTexts = @(Read-UsageDesktop $script:usageKnown)
        $sig = $filesSig + "|cache:$cacheStamp|conta:$currentKey|desk:" + ($desktopTexts -join ';')
        if (-not $Force -and $sig -eq $script:usageSignature) { return }
        $script:usageSignature = $sig
        $texts = New-Object System.Collections.Generic.List[string]
        # Claude: em cada conta vale o mais novo entre a status line, o cache do Claude Code e o histórico do Claude Desktop (qualquer um pode existir sem os outros)
        if ($script:usageCacheOk) {
            try {
                foreach ($merged in [Notch2.ClaudeUsageCache]::MergeByAccount([string[]]@($script:usageClaudeFiles), $cacheText, [string[]]@($desktopTexts), $USAGE_MAX_CLAUDE)) { $texts.Add($merged.Trim()) }
            } catch {
                Write-NotchLog "Uso (cache): $_"
                foreach ($t in $script:usageClaudeFiles) { $texts.Add($t) }
            }
        }
        foreach ($t in $script:usageOtherTexts) { $texts.Add($t) }
        # JSON montado com o texto cru dos arquivos (ConvertTo-Json do PS 5.1 estraga listas de 1 item)
        $json = '{"type":"usage","sources":[' + ($texts -join ',') + ']}'
        Send-ToUiJson $json 'usage'
    } catch { Write-NotchLog "Uso: $_" }
}

# Pasta da versão em uso quando o notch roda de um pacote (a pasta "atual", com pacote.json ao lado de notch2); $null no clone de desenvolvimento
function Get-PackageDir {
    try {
        $dir = Split-Path $ROOT -Parent
        if ($dir -and [IO.File]::Exists((Join-Path $dir 'pacote.json'))) { return $dir }
    } catch {}
    return $null
}

# node.exe: PATH, pasta padrão do instalador do Node ou, no pacote, o Node portátil da instalação ($false = não achou)
function Find-NodeExe {
    if ($null -ne $script:nodeExe) { return $script:nodeExe }
    $found = $false
    $dirs = @(($env:PATH -split ';') | Where-Object { $_ }) + @(Join-Path $env:ProgramFiles 'nodejs')
    # pacote: <pasta da instalação>\node (a pasta da instalação é o pai da junção "atual")
    $package = Get-PackageDir
    if ($package) { $dirs += @(Join-Path (Split-Path $package -Parent) 'node') }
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
    # Vigias das pastas do plan-usage-history.json do Claude Desktop (só o arquivo): relê quando o Desktop grava. Uma por pasta (até 4)
    try {
        foreach ($w in @($script:usageDesktopWatches)) { try { $w.Dispose() } catch {} }
        $script:usageDesktopWatches = @()
        if ($script:usageCacheOk) {
            foreach ($desktopFile in @([Notch2.ClaudeUsageDesktop]::FindFiles($CLAUDE_DATA_DIR))) {
                $script:usageDesktopWatches += New-Object Notch2.FolderWatch((Split-Path -Parent $desktopFile), (Split-Path -Leaf $desktopFile), $false, $win.Dispatcher, [Action]{ Update-Usage })
            }
        }
    } catch { Write-NotchLog "Uso (vigia do Desktop): $_" }
    try { Update-Usage -Force; Send-UsageStatus } catch { Write-NotchLog "Uso (leitura): $_" }
    # Consulta sozinha ao claude -p /usage (usage-refresh.ps1)
    if (Get-Command Start-UsageRefreshSchedule -ErrorAction SilentlyContinue) { Start-UsageRefreshSchedule }
}

# Para a vigia (chamado no Closed da janela; os scripts node são parados em Stop-Integration)
function Stop-UsageWatch {
    if ($script:usageWatch) { try { $script:usageWatch.Dispose() } catch {}; $script:usageWatch = $null }
    if ($script:usageCacheWatch) { try { $script:usageCacheWatch.Dispose() } catch {}; $script:usageCacheWatch = $null }
    foreach ($w in @($script:usageDesktopWatches)) { try { $w.Dispose() } catch {} }
    $script:usageDesktopWatches = @()
    # Para a consulta sozinha (e a em andamento, pelo PID)
    if (Get-Command Stop-UsageRefreshSchedule -ErrorAction SilentlyContinue) { Stop-UsageRefreshSchedule }
}

# Mensagens da interface: usageStatus (reenvia leituras e estado da status line, mais o da consulta sozinha) | usageInstall (instala ou remove a status line do notch)
function Invoke-UsageAction($msg) {
    switch ($msg.type) {
        'usageStatus'  { Update-Usage -Force; Send-UsageStatus; if (Get-Command Send-UsageRefreshState -ErrorAction SilentlyContinue) { Send-UsageRefreshState -Force } }
        'usageInstall' { Start-UsageInstall ([bool]$msg.remove) }
    }
}
