# ---------- USO DA IA ----------
# Uso do limite da IA (% das janelas de 5 h e da semana) e status line do Claude Code.
# Cada fonte grava uso\<fonte>.json (a do Claude: notch\claude\statusline.js). O host vigia a pasta e manda tudo para a interface.
# Mensagens: host -> UI 'usage' { sources } e 'usageStatus' { state; detail }; UI -> host 'usageStatus' e 'usageInstall' { remove }
# Carregado pelo notch2.ps1 ($ROOT, $DATA, $win, Send-ToUi, Write-NotchLog e Notch2.FolderWatch já existem).
$USAGE_DIR        = Join-Path $DATA 'uso'
$USAGE_MAX_FILES  = 8            # fontes lidas por vez
$USAGE_MAX_BYTES  = 32KB         # arquivo maior que isso é ignorado
$USAGE_INSTALL_MS = 20000        # tempo máximo do instalador da status line
# settings.json do Claude Code (NOTCH_CLAUDE_SETTINGS troca o arquivo, só para testes)
$CLAUDE_SETTINGS  = if ($env:NOTCH_CLAUDE_SETTINGS) { $env:NOTCH_CLAUDE_SETTINGS } else { Join-Path ([Environment]::GetFolderPath('UserProfile')) '.claude\settings.json' }
# Instalador da status line (caminho fixo dentro do repo: a interface não escolhe o que roda)
$USAGE_INSTALLER  = Join-Path (Split-Path $ROOT -Parent) 'notch\claude\instalar-statusline.js'

$script:usageWatch     = $null
$script:usageSignature = ''
$script:usageProc      = $null    # instalador em andamento
$script:usageProcOut   = $null    # saída (tarefas assíncronas) do instalador
$script:usageProcStart = $null
$script:usageTimer     = $null
$script:nodeExe        = $null    # node.exe achado ($false = não achou)

# Assinatura da pasta: nome + data + tamanho dos arquivos. Só relê quando ela muda
function Get-UsageSignature {
    $names = [IO.Directory]::GetFiles($USAGE_DIR, '*.json')
    ($names | Sort-Object | ForEach-Object { $i = New-Object IO.FileInfo $_; "$($i.Name)|$($i.LastWriteTimeUtc.Ticks)|$($i.Length)" }) -join ';'
}

# Lê as fontes válidas e manda para a interface. Fonte válida: nome ^[a-z0-9-]{1,32}.json, versao 1, "fonte" igual ao nome do arquivo
function Update-Usage([switch]$Force) {
    try {
        if (-not [IO.Directory]::Exists($USAGE_DIR)) { return }
        $sig = Get-UsageSignature
        if (-not $Force -and $sig -eq $script:usageSignature) { return }
        $script:usageSignature = $sig
        $texts = New-Object System.Collections.Generic.List[string]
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
                $texts.Add($text.Trim())
            } catch { Write-NotchLog "Uso ($f): $_" }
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

# Termina o instalador (acabou ou passou do tempo): registra a saída no log e manda o estado novo
function Complete-UsageInstall([bool]$TimedOut) {
    $proc = $script:usageProc
    if (-not $proc) { return }
    try {
        if ($TimedOut) { try { $proc.Kill() } catch {}; Write-NotchLog 'Uso: instalador da status line passou do tempo' }
        else {
            $out = $(try { ($script:usageProcOut[0].Result + $script:usageProcOut[1].Result).Trim() } catch { '' })
            Write-NotchLog "Uso: instalador saiu com $($proc.ExitCode). $out"
        }
    } catch { Write-NotchLog "Uso: $_" }
    try { $proc.Dispose() } catch {}
    $script:usageProc = $null; $script:usageProcOut = $null
    if ($script:usageTimer) { $script:usageTimer.Stop() }
    Send-UsageStatus
}

# Roda node instalar-statusline.js [--remover] em segundo plano; um timer curto confere se acabou
function Start-UsageInstall([bool]$Remove) {
    if ($script:usageProc) { return }
    $node = Find-NodeExe
    if (-not $node -or -not [IO.File]::Exists($USAGE_INSTALLER)) {
        Send-ToUi @{ type = 'usageStatus'; state = 'error'; detail = $(if (-not $node) { 'Node.js não encontrado' } else { 'Instalador não encontrado' }) }
        return
    }
    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = $node
        $psi.Arguments = '"' + $USAGE_INSTALLER + '"' + $(if ($Remove) { ' --remover' } else { '' })
        $psi.UseShellExecute = $false
        $psi.CreateNoWindow = $true
        $psi.RedirectStandardOutput = $true
        $psi.RedirectStandardError = $true
        $proc = [System.Diagnostics.Process]::Start($psi)
        $script:usageProc = $proc
        $script:usageProcOut = @($proc.StandardOutput.ReadToEndAsync(), $proc.StandardError.ReadToEndAsync())
        $script:usageProcStart = [DateTime]::UtcNow
        if (-not $script:usageTimer) {
            $script:usageTimer = New-Object System.Windows.Threading.DispatcherTimer
            $script:usageTimer.Interval = [TimeSpan]::FromMilliseconds(300)
            $script:usageTimer.Add_Tick({
                $p = $script:usageProc
                if (-not $p) { $script:usageTimer.Stop(); return }
                if ($p.HasExited) { Complete-UsageInstall $false }
                elseif (([DateTime]::UtcNow - $script:usageProcStart).TotalMilliseconds -gt $USAGE_INSTALL_MS) { Complete-UsageInstall $true }
            })
        }
        $script:usageTimer.Start()
    } catch {
        Write-NotchLog "Uso (instalar): $_"
        $script:usageProc = $null
        Send-UsageStatus
    }
}

# Liga a vigia da pasta uso\ e manda a primeira leitura (chamado no 'ready')
function Start-UsageWatch {
    try {
        New-Item -ItemType Directory -Force -Path $USAGE_DIR | Out-Null
        if ($script:usageWatch) { try { $script:usageWatch.Dispose() } catch {} }
        $script:usageWatch = New-Object Notch2.FolderWatch($USAGE_DIR, '*.json', $false, $win.Dispatcher, [Action]{ Update-Usage })
        Update-Usage -Force
        Send-UsageStatus
    } catch { Write-NotchLog "Uso (vigia): $_" }
}

# Para a vigia e os timers (chamado no Closed da janela)
function Stop-UsageWatch {
    if ($script:usageWatch) { try { $script:usageWatch.Dispose() } catch {}; $script:usageWatch = $null }
    if ($script:usageTimer) { $script:usageTimer.Stop() }
    if ($script:usageProc) { try { $script:usageProc.Dispose() } catch {}; $script:usageProc = $null }
}

# Mensagens da interface: usageStatus (reenvia leituras e estado da status line) | usageInstall (instala ou remove a status line do notch)
function Invoke-UsageAction($msg) {
    switch ($msg.type) {
        'usageStatus'  { Update-Usage -Force; Send-UsageStatus }
        'usageInstall' { Start-UsageInstall ([bool]$msg.remove) }
    }
}
