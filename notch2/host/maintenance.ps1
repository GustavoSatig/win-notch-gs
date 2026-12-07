# ---------- MANUTENÇÃO ----------
# Ajustes › Sobre: versão, commit, atualizar (recompilar, git pull), reiniciar, abrir o log e a pasta de dados, e o vigia que reabre o notch.
# Mensagem da interface: maintenance { action = about | update | pullUpdate | restart | openLog | openData | watchdogOn | watchdogOff }
# Resposta: about (veja lib/about.ts), mandada ao pedir e quando muda (git conferido, atualização acabou, vigia ligado/desligado).
# Vigia (scripts\vigia.ps1): o host inicia quando "Esconder a barra" está ligado e o vigia não foi desligado (marcador vigia.desligado).
#   Fechar pelo menu grava fechado.pedido: é o aviso de que o vigia NÃO deve reabrir.
# Usa: $ROOT, $DATA, $DIST, $VERSION, $PS51, $CONHOST, $LOG, $win, Send-ToUi, Write-NotchLog, $script:core, $script:notchSettings
. (Join-Path $PSScriptRoot 'git-head.ps1')

$MAINT_REPO        = Split-Path $ROOT -Parent                                  # raiz do repositório (a pasta acima de notch2)
$MAINT_NOTCH_PS1   = Join-Path $MAINT_REPO 'scripts\notch.ps1'
$MAINT_VIGIA_PS1   = Join-Path $MAINT_REPO 'scripts\vigia.ps1'
$MAINT_ACTIONS     = 'about', 'update', 'pullUpdate', 'restart', 'openLog', 'openData', 'watchdogOn', 'watchdogOff'
$MAINT_CLOSED_FILE = Join-Path $DATA 'fechado.pedido'                          # o notch foi fechado de propósito (menu): o vigia não reabre
$MAINT_VIGIA_OFF   = Join-Path $DATA 'vigia.desligado'                         # o vigia foi desligado em Ajustes › Sobre
$MAINT_UPDATE_LOG  = Join-Path $DATA 'atualizar.log'                           # saída do notch.ps1 -Acao Atualizar iniciado pelo Sobre
$MAINT_VIGIA_MUTEX = 'Local\gustavo-notch-vigia'
$MAINT_PROC_MS     = 20000                                                     # tempo máximo de uma consulta do git

$script:maintJobs   = New-Object System.Collections.ArrayList   # processos curtos em andamento (git)
$script:maintTimer  = $null
$script:maintSync   = $false                                    # testes: roda o processo na hora, sem timer
$script:updateProc  = $null                                     # notch.ps1 -Acao Atualizar em andamento
$script:updateTimer = $null
$script:gitState    = @{ repo = $false; clean = $null; upstream = $null }   # $null = ainda conferindo

# ----- utilidades -----

function Test-MaintMutex([string]$name) {
    $m = $null
    try { if ([Threading.Mutex]::TryOpenExisting($name, [ref]$m)) { $m.Dispose(); return $true } } catch {}
    $false
}

function Find-GitExe {
    foreach ($d in (($env:PATH -split ';') + @((Join-Path $env:ProgramFiles 'Git\cmd'), (Join-Path $env:LOCALAPPDATA 'Programs\Git\cmd')))) {
        try { if ($d) { $p = Join-Path $d.Trim('"') 'git.exe'; if ([IO.File]::Exists($p)) { return $p } } } catch {}
    }
    $null
}

# Roda um programa em segundo plano (timer de 300 ms confere se acabou) e chama $OnDone com { ok; exitCode; out; err; timedOut }
function Start-MaintProcess([string]$File, [string[]]$ArgList, [scriptblock]$OnDone) {
    $quoted = foreach ($a in $ArgList) { if ($a -match '[\s"]' -or $a -eq '') { '"' + ($a -replace '"', '\"') + '"' } else { $a } }
    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = $File
        $psi.Arguments = ($quoted -join ' ')
        $psi.UseShellExecute = $false
        $psi.CreateNoWindow = $true
        $psi.RedirectStandardOutput = $true
        $psi.RedirectStandardError = $true
        $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
        $psi.StandardErrorEncoding = [Text.Encoding]::UTF8
        $proc = [System.Diagnostics.Process]::Start($psi)
        $job = @{ Proc = $proc; Tasks = @($proc.StandardOutput.ReadToEndAsync(), $proc.StandardError.ReadToEndAsync()); Start = [DateTime]::UtcNow; OnDone = $OnDone }
    } catch {
        Write-NotchLog "Manutenção ($File): $_"
        try { & $OnDone @{ ok = $false; exitCode = $null; out = ''; err = "$_"; timedOut = $false } } catch {}
        return
    }
    if ($script:maintSync) {
        $exited = $proc.WaitForExit($MAINT_PROC_MS)
        Complete-MaintJob $job (-not $exited)
        return
    }
    [void]$script:maintJobs.Add($job)
    if (-not $script:maintTimer) {
        $script:maintTimer = New-Object System.Windows.Threading.DispatcherTimer
        $script:maintTimer.Interval = [TimeSpan]::FromMilliseconds(300)
        $script:maintTimer.Add_Tick({
            foreach ($j in @($script:maintJobs)) {
                if ($j.Proc.HasExited) { Complete-MaintJob $j $false }
                elseif (([DateTime]::UtcNow - $j.Start).TotalMilliseconds -gt $MAINT_PROC_MS) { Complete-MaintJob $j $true }
            }
        })
    }
    $script:maintTimer.Start()
}

function Complete-MaintJob($job, [bool]$TimedOut) {
    $result = @{ ok = $false; exitCode = $null; out = ''; err = ''; timedOut = $TimedOut }
    try {
        if ($TimedOut) { try { $job.Proc.Kill() } catch {} }
        else {
            $result.exitCode = $job.Proc.ExitCode
            $result.out = $(try { $job.Tasks[0].Result.Trim() } catch { '' })
            $result.err = $(try { $job.Tasks[1].Result.Trim() } catch { '' })
            $result.ok = ($job.Proc.ExitCode -eq 0)
        }
    } catch { Write-NotchLog "Manutenção (processo): $_" }
    try { $job.Proc.Dispose() } catch {}
    $script:maintJobs.Remove($job)
    if ($script:maintJobs.Count -eq 0 -and $script:maintTimer) { $script:maintTimer.Stop() }
    try { & $job.OnDone $result } catch { Write-NotchLog "Manutenção (retorno): $_" }
}

# ----- Sobre -----

# Quando a interface foi buildada (campo "quando" de ui\dist\.notch-build.json), em ISO; $null se não houver
function Get-MaintBuiltAt {
    try {
        $f = Join-Path $DIST '.notch-build.json'
        if ([IO.File]::Exists($f)) { $q = (Get-Content $f -Raw -Encoding UTF8 | ConvertFrom-Json).quando; if ($q) { return [string]$q } }
    } catch {}
    $null
}

# Falha da última atualização pelo Sobre (últimos 30 min): a última linha [FALHA] do atualizar.log; $null se não houve
function Get-MaintUpdateError {
    try {
        if (-not [IO.File]::Exists($MAINT_UPDATE_LOG)) { return $null }
        if (([DateTime]::Now - (Get-Item $MAINT_UPDATE_LOG).LastWriteTime).TotalMinutes -gt 30) { return $null }
        $lines = @(Get-Content $MAINT_UPDATE_LOG -Tail 60 -Encoding UTF8)
        if (-not ($lines | Where-Object { $_ -match 'RESULTADO: falha' })) { return $null }
        $why = @($lines | Where-Object { $_ -match '\[FALHA\]' }) | Select-Object -Last 1
        $text = $(if ($why) { ($why -replace '^\s*\[FALHA\]\s*', '').Trim() } else { 'a atualização falhou (veja atualizar.log)' })
        return $(if ($text.Length -gt 160) { $text.Substring(0, 160) } else { $text })
    } catch { $null }
}

function Send-About {
    $head = Get-GitHeadInfo $MAINT_REPO
    $webview = $(try { [string]$script:core.Environment.BrowserVersionString } catch { '' })
    Send-ToUi @{
        type = 'about'
        version = $VERSION
        webview = $webview
        commit = $(if ($head) { $head.commit } else { $null })
        branch = $(if ($head) { $head.branch } else { $null })
        builtAt = (Get-MaintBuiltAt)
        root = $MAINT_REPO
        dataDir = $DATA
        updating = [bool]($script:updateProc -and -not $script:updateProc.HasExited)
        updateError = (Get-MaintUpdateError)
        watchdog = @{
            enabled = (-not [IO.File]::Exists($MAINT_VIGIA_OFF))
            running = (Test-MaintMutex $MAINT_VIGIA_MUTEX)
            relevant = [bool]($script:notchSettings -and (Test-HideTaskbarFor $script:notchSettings))   # barra escondida no modo atual
        }
        git = @{ repo = [bool]$script:gitState.repo; clean = $script:gitState.clean; upstream = $script:gitState.upstream }
    }
}

# Confere o git em segundo plano ("status --porcelain --branch": limpo? tem upstream?) e manda o Sobre de novo
function Update-GitState {
    $git = Find-GitExe
    $head = Get-GitHeadInfo $MAINT_REPO
    if (-not $git -or -not $head) { $script:gitState = @{ repo = $false; clean = $null; upstream = $null }; return }
    $script:gitState = @{ repo = $true; clean = $null; upstream = $null }
    Start-MaintProcess $git @('-C', $MAINT_REPO, 'status', '--porcelain', '--branch') {
        param($r)
        if ($r.ok) {
            $lines = @($r.out -split "`n" | ForEach-Object { $_.TrimEnd() } | Where-Object { $_ })
            $script:gitState = @{ repo = $true; clean = ($lines.Count -le 1); upstream = [bool]($lines.Count -gt 0 -and $lines[0] -match '\.\.\.') }
        } else { $script:gitState = @{ repo = $true; clean = $false; upstream = $false } }
        Send-About
    }
}

# ----- atualizar e reiniciar -----

# Roda scripts\notch.ps1 -Acao Atualizar (sem janela, saída em atualizar.log). O notch reabre sozinho no fim
function Start-NotchUpdate([bool]$Pull) {
    if ($script:updateProc -and -not $script:updateProc.HasExited) { return }
    if (-not [IO.File]::Exists($MAINT_NOTCH_PS1)) { Write-NotchLog 'Atualizar: scripts\notch.ps1 não encontrado'; return }
    if ($Pull -and -not ($script:gitState.clean -eq $true -and $script:gitState.upstream -eq $true)) { Write-NotchLog 'Atualizar: git pull recusado (repositório com alterações, sem upstream ou ainda conferindo)'; return }
    try {
        Remove-Item $MAINT_UPDATE_LOG -ErrorAction SilentlyContinue
        $argText = "--headless `"$PS51`" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$MAINT_NOTCH_PS1`" -Acao Atualizar -Sim -SemClaude" + $(if ($Pull) { ' -Pull' } else { '' }) + " -Log `"$MAINT_UPDATE_LOG`""
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = $CONHOST
        $psi.Arguments = $argText
        $psi.UseShellExecute = $false
        $psi.CreateNoWindow = $true
        $script:updateProc = [System.Diagnostics.Process]::Start($psi)
        Write-NotchLog "Atualizar: notch.ps1 iniciado ($(if ($Pull) { 'com git pull' } else { 'só recompilar' }))"
    } catch { Write-NotchLog "Atualizar: $_"; $script:updateProc = $null; return }
    if (-not $script:updateTimer) {
        $script:updateTimer = New-Object System.Windows.Threading.DispatcherTimer
        $script:updateTimer.Interval = [TimeSpan]::FromSeconds(2)
        $script:updateTimer.Add_Tick({
            if (-not $script:updateProc -or $script:updateProc.HasExited) {
                $script:updateTimer.Stop()
                $script:updateProc = $null
                Update-GitState
                Send-About
            }
        })
    }
    $script:updateTimer.Start()
    Send-About
}

# Reinicia o notch: nova instância com -Reinicio (espera esta fechar) e esta fecha
function Restart-NotchHost {
    try {
        $cmd = "`"$CONHOST`" --headless `"$PS51`" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$(Join-Path $ROOT 'host\notch2.ps1')`" -Reinicio"
        [void](Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd })
        $win.Close()
    } catch { Write-NotchLog "Reiniciar: $_" }
}

# ----- vigia -----

# O notch foi fechado de propósito (menu Fechar): o vigia não deve reabrir
function Set-ClosedByUser {
    try { [IO.File]::WriteAllText($MAINT_CLOSED_FILE, '') } catch { Write-NotchLog "Fechado.pedido: $_" }
}

function Start-WatchdogProcess {
    $line = "`"$CONHOST`" --headless `"$PS51`" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$MAINT_VIGIA_PS1`""
    $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $line }
    Write-NotchLog "Vigia: iniciado (código $($r.ReturnValue))"
}

# Chamada ao aplicar os ajustes (inclusive ao abrir): este notch está aberto, então limpa o marcador de "fechado de propósito";
# com "Esconder a barra" ligado no modo atual e o vigia não desligado, garante o vigia rodando
function Sync-Watchdog {
    try {
        Remove-Item $MAINT_CLOSED_FILE -ErrorAction SilentlyContinue
        if (-not (Test-HideTaskbarFor $script:notchSettings)) { return }
        if ([IO.File]::Exists($MAINT_VIGIA_OFF)) { return }
        if (-not [IO.File]::Exists($MAINT_VIGIA_PS1)) { return }
        if (Test-MaintMutex $MAINT_VIGIA_MUTEX) { return }
        Start-WatchdogProcess
    } catch { Write-NotchLog "Vigia: $_" }
}

function Set-WatchdogEnabled([bool]$On) {
    try {
        if ($On) { Remove-Item $MAINT_VIGIA_OFF -ErrorAction SilentlyContinue; Sync-Watchdog }
        else { [IO.File]::WriteAllText($MAINT_VIGIA_OFF, '') }   # o vigia vê o marcador e encerra em até ~5 s
    } catch { Write-NotchLog "Vigia ($On): $_" }
}

# ----- mensagem da interface -----

# maintenance: action = about | update | pullUpdate | restart | openLog | openData | watchdogOn | watchdogOff
function Invoke-MaintenanceAction($msg) {
    $action = [string]$msg.action
    if ($action -notin $MAINT_ACTIONS) { return }
    try {
        switch ($action) {
            'about'      { Send-About; Update-GitState }
            'update'     { Start-NotchUpdate $false }
            'pullUpdate' { Start-NotchUpdate $true }
            'restart'    { Restart-NotchHost }
            'openLog'    { [void](Start-Process -FilePath 'notepad.exe' -ArgumentList "`"$LOG`"") }
            'openData'   { [void](Start-Process -FilePath 'explorer.exe' -ArgumentList "`"$DATA`"") }
            'watchdogOn'  { Set-WatchdogEnabled $true; Send-About }
            'watchdogOff' { Set-WatchdogEnabled $false; Send-About }
        }
    } catch { Write-NotchLog "Manutenção ($action): $_" }
}
