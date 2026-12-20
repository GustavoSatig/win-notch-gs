# ---------- MANUTENÇÃO ----------
# Ajustes › Sobre: versão, commit, atualizar (recompilar, git pull), reiniciar, abrir o log e a pasta de dados, e o vigia que reabre o notch.
# Mensagem da interface: maintenance { action = about | update | pullUpdate | checkUpdate | installUpdate | restart | openLog | openData | watchdogOn | watchdogOff }
# Resposta: about (veja lib/about.ts), mandada ao pedir e quando muda (git conferido, versão nova achada, atualização acabou, vigia ligado/desligado).
# Dois jeitos de instalação (CONTRATOS.md §2 e §10):
#   clone  = repositório (sem pacote.json na raiz): update (só recompila) e pullUpdate (git pull + recompila), por scripts\notch.ps1 -Acao Atualizar
#   pacote = instalado por scripts\instalar.ps1 (pacote.json na raiz): checkUpdate (instalar.ps1 -SoVerificar) e installUpdate (instalar.ps1 -Sim);
#            update e pullUpdate são recusados (vai uma linha no log)
# Vigia (scripts\vigia.ps1): o host inicia quando "Esconder a barra" está ligado e o vigia não foi desligado (marcador vigia.desligado).
#   Fechar pelo menu grava fechado.pedido: é o aviso de que o vigia NÃO deve reabrir.
# Usa: $ROOT, $DATA, $DIST, $VERSION, $PS51, $CONHOST, $LOG, $win, Send-ToUi, Write-NotchLog, $script:core, $script:notchSettings
. (Join-Path $PSScriptRoot 'git-head.ps1')

$MAINT_REPO        = Split-Path $ROOT -Parent                                  # raiz do repositório (a pasta acima de notch2)
$MAINT_NOTCH_PS1   = Join-Path $MAINT_REPO 'scripts\notch.ps1'
$MAINT_VIGIA_PS1   = Join-Path $MAINT_REPO 'scripts\vigia.ps1'
$MAINT_INSTALAR_PS1 = Join-Path $MAINT_REPO 'scripts\instalar.ps1'            # o instalador do pacote (conferir e instalar versão nova)
$MAINT_PACKAGE_JSON = Join-Path $MAINT_REPO 'pacote.json'                      # só existe no pacote; o repositório nunca tem
$MAINT_PACKAGE     = [IO.File]::Exists($MAINT_PACKAGE_JSON)                    # true = instalado por pacote; false = clone
$MAINT_ACTIONS     = 'about', 'update', 'pullUpdate', 'checkUpdate', 'installUpdate', 'restart', 'openLog', 'openData', 'watchdogOn', 'watchdogOff'
$MAINT_CHECK_MAX_H = 6                                                         # ao abrir o Sobre, só confere sozinho se a última conferência é mais velha que isso
$MAINT_CLOSED_FILE = Join-Path $DATA 'fechado.pedido'                          # o notch foi fechado de propósito (menu): o vigia não reabre
$MAINT_VIGIA_OFF   = Join-Path $DATA 'vigia.desligado'                         # o vigia foi desligado em Ajustes › Sobre
$MAINT_UPDATE_LOG  = Join-Path $DATA 'atualizar.log'                           # saída do notch.ps1 -Acao Atualizar (clone) ou do instalar.ps1 (pacote) iniciado pelo Sobre
$MAINT_VIGIA_MUTEX = 'Local\gustavo-notch-vigia'
$MAINT_PROC_MS     = 20000                                                     # tempo máximo de uma consulta do git

$script:maintJobs   = New-Object System.Collections.ArrayList   # processos curtos em andamento (git)
$script:maintTimer  = $null
$script:maintSync   = $false                                    # testes: roda o processo na hora, sem timer
$script:updateProc  = $null                                     # notch.ps1 -Acao Atualizar (clone) ou instalar.ps1 (pacote) em andamento
$script:updateTimer = $null
$script:maintUpdate = @{ state = 'idle'; latest = $null; checkedAt = $null; error = $null }   # conferência de versão nova (só no pacote)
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
function Start-MaintProcess([string]$File, [string[]]$ArgList, [scriptblock]$OnDone, [hashtable]$ExtraEnv = @{}) {
    $quoted = foreach ($a in $ArgList) { if ($a -match '[\s"]' -or $a -eq '') { '"' + ($a -replace '"', '\"') + '"' } else { $a } }
    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = $File
        $psi.Arguments = ($quoted -join ' ')
        $psi.UseShellExecute = $false
        foreach ($k in $ExtraEnv.Keys) { $psi.EnvironmentVariables[[string]$k] = [string]$ExtraEnv[$k] }   # só a variável pedida; o resto do ambiente segue herdado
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

# Texto de um campo do pacote.json; $null se faltar ou vier vazio
function Get-MaintPackageField($pkg, [string]$name) {
    $v = $null
    try { if ($pkg -and $pkg.$name) { $v = [string]$pkg.$name } } catch {}
    $v
}

# pacote.json do pacote instalado (commit, tag, versao...); $null no clone ou se o arquivo estiver ilegível
function Read-MaintPackageJson {
    try { return (ConvertFrom-Json ([IO.File]::ReadAllText($MAINT_PACKAGE_JSON, [Text.Encoding]::UTF8))) } catch {}
    $null
}

# Pasta da instalação do pacote: o pai de "atual" (a junção) ou o avô de "versoes\<v>"; $null se a pasta tem outro desenho (testes)
function Get-MaintInstallDir {
    try {
        $dir = [IO.Path]::GetFullPath($MAINT_REPO).TrimEnd('\')
        if ((Split-Path $dir -Leaf) -ieq 'atual') { return (Split-Path $dir -Parent) }
        $parent = Split-Path $dir -Parent
        if ($parent -and (Split-Path $parent -Leaf) -ieq 'versoes') { return (Split-Path $parent -Parent) }
    } catch {}
    $null
}

function Send-About {
    $isPackage = $MAINT_PACKAGE
    $head = $null; $pkg = $null
    $commit = $null; $branch = $null
    $installKind = 'clone'; $installDir = $null; $installTag = $null
    $update = $null
    if ($isPackage) {
        $pkg = Read-MaintPackageJson
        $commit = Get-MaintPackageField $pkg 'commit'
        $installKind = 'package'
        $installDir = Get-MaintInstallDir
        $installTag = Get-MaintPackageField $pkg 'tag'
        $update = @{ state = $script:maintUpdate.state; latest = $script:maintUpdate.latest; checkedAt = $script:maintUpdate.checkedAt; error = $script:maintUpdate.error }
    } else {
        $head = Get-GitHeadInfo $MAINT_REPO
        if ($head) { $commit = $head.commit; $branch = $head.branch }
    }
    $webview = $(try { [string]$script:core.Environment.BrowserVersionString } catch { '' })
    $about = @{
        type = 'about'
        version = $VERSION
        webview = $webview
        commit = $commit
        branch = $branch
        builtAt = (Get-MaintBuiltAt)
        root = $MAINT_REPO
        dataDir = $DATA
        updating = [bool]($script:updateProc -and -not $script:updateProc.HasExited)
        updateError = (Get-MaintUpdateError)
        install = @{ kind = $installKind; dir = $installDir; tag = $installTag }
        watchdog = @{
            enabled = (-not [IO.File]::Exists($MAINT_VIGIA_OFF))
            running = (Test-MaintMutex $MAINT_VIGIA_MUTEX)
            relevant = [bool]($script:notchSettings -and (Test-HideTaskbarFor $script:notchSettings))   # barra escondida no modo atual
        }
        git = @{ repo = [bool]$script:gitState.repo; clean = $script:gitState.clean; upstream = $script:gitState.upstream }
    }
    if ($isPackage) { $about.update = $update }   # só o pacote confere versão nova (no clone o campo não vai: host antigo e clone são iguais para a interface)
    Send-ToUi $about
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

# ----- versão nova (só no pacote) -----

# Última linha do stdout do instalar.ps1 -SoVerificar: {"atual":"0.7.0","nova":"0.7.1","tag":"v0.7.1","temNova":true,"erro":null}
# Devolve @{ current; latest; hasNew; error } ou $null se a linha não é essa
function ConvertFrom-MaintCheckLine([string]$text) {
    $last = @($text -split "`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ }) | Select-Object -Last 1
    if (-not $last) { return $null }
    $j = $null
    try { $j = ConvertFrom-Json $last } catch { return $null }
    if (-not $j -or $j.temNova -isnot [bool]) { return $null }
    $latest = $null; $current = $null; $err = $null
    if ($j.nova) { $latest = [string]$j.nova }
    if ($j.atual) { $current = [string]$j.atual }
    if ($j.erro) { $err = ([string]$j.erro).Trim(); if ($err.Length -gt 160) { $err = $err.Substring(0, 160) } }
    @{ current = $current; latest = $latest; hasNew = [bool]$j.temNova; error = $err }
}

# $Checked = acabou de conferir: grava a hora (UTC); senão mantém a da última conferência
function Set-MaintUpdateState([string]$State, $Latest, $Error, [bool]$Checked) {
    $at = $script:maintUpdate.checkedAt
    if ($Checked) { $at = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ') }
    $script:maintUpdate = @{ state = $State; latest = $Latest; checkedAt = $at; error = $Error }
}

# Ambiente do instalador: a pasta da instalação que está rodando (a pessoa pode ter usado outra); o resto vem herdado
function Get-MaintInstallEnv {
    if ($MAINT_PACKAGE) {
        $d = Get-MaintInstallDir
        if ($d) { return @{ NOTCH_INSTALL_DIR = $d } }
    }
    @{}
}

# Confere se há versão nova (instalar.ps1 -SoVerificar, até 20 s) e manda o Sobre de novo. Só no pacote
function Start-MaintUpdateCheck {
    if (-not $MAINT_PACKAGE) { Write-NotchLog 'Atualizar: checkUpdate ignorado (instalação por clone)'; return }
    if ($script:maintUpdate.state -eq 'checking' -or ($script:updateProc -and -not $script:updateProc.HasExited)) { return }
    if (-not [IO.File]::Exists($MAINT_INSTALAR_PS1)) {
        Write-NotchLog 'Atualizar: scripts\instalar.ps1 não encontrado'
        Set-MaintUpdateState 'error' $script:maintUpdate.latest 'Não achei o instalador (scripts\instalar.ps1)' $true
        Send-About
        return
    }
    Set-MaintUpdateState 'checking' $script:maintUpdate.latest $null $false
    Send-About
    Start-MaintProcess $PS51 @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $MAINT_INSTALAR_PS1, '-SoVerificar') {
        param($r)
        $latestBefore = $script:maintUpdate.latest
        if ($r.timedOut) {
            Write-NotchLog 'Atualizar: a conferência passou de 20 s'
            Set-MaintUpdateState 'error' $latestBefore 'Demorou demais para falar com o GitHub' $true
        } else {
            $c = $(if ($r.out) { ConvertFrom-MaintCheckLine $r.out } else { $null })
            if (-not $c) {
                Write-NotchLog "Atualizar: resposta inesperada do verificador (código $($r.exitCode)): $($r.err)"
                Set-MaintUpdateState 'error' $latestBefore 'Resposta inesperada do verificador' $true
            } elseif ($c.error) {
                Write-NotchLog "Atualizar: $($c.error)"
                Set-MaintUpdateState 'error' $latestBefore $c.error $true
            } else {
                Write-NotchLog "Atualizar: instalada $($c.current), última $($c.latest)$(if ($c.hasNew) { ' (nova)' })"
                Set-MaintUpdateState $(if ($c.hasNew) { 'available' } else { 'current' }) $c.latest $null $true
            }
        }
        Send-About
    } (Get-MaintInstallEnv)
}

# Ao abrir o Sobre no pacote: confere sozinho só se nunca conferiu ou se faz mais de 6 h (nada periódico)
function Start-MaintAutoCheck {
    if (-not $MAINT_PACKAGE) { return }
    if ($script:maintUpdate.state -eq 'checking') { return }
    $at = $script:maintUpdate.checkedAt
    if ($at) {
        try { if (([DateTime]::UtcNow - [DateTime]::Parse($at, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal)).TotalHours -lt $MAINT_CHECK_MAX_H) { return } } catch {}
    }
    Start-MaintUpdateCheck
}

# ----- atualizar e reiniciar -----

# Roda um script de atualização sem janela (conhost --headless, saída em atualizar.log) e acompanha até acabar. O notch reabre sozinho no fim
function Start-MaintUpdateProcess([string]$Script, [string]$ScriptArgs, [string]$What) {
    try {
        Remove-Item $MAINT_UPDATE_LOG -ErrorAction SilentlyContinue
        $argText = "--headless `"$PS51`" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Script`" $ScriptArgs -Log `"$MAINT_UPDATE_LOG`""
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = $CONHOST
        $psi.Arguments = $argText
        $psi.UseShellExecute = $false
        $psi.CreateNoWindow = $true
        $env2 = Get-MaintInstallEnv
        foreach ($k in $env2.Keys) { $psi.EnvironmentVariables[[string]$k] = [string]$env2[$k] }
        $script:updateProc = [System.Diagnostics.Process]::Start($psi)
        Write-NotchLog "Atualizar: $What iniciado"
    } catch { Write-NotchLog "Atualizar: $_"; $script:updateProc = $null; return }
    if (-not $script:updateTimer) {
        $script:updateTimer = New-Object System.Windows.Threading.DispatcherTimer
        $script:updateTimer.Interval = [TimeSpan]::FromSeconds(2)
        $script:updateTimer.Add_Tick({
            if (-not $script:updateProc -or $script:updateProc.HasExited) {
                $script:updateTimer.Stop()
                $script:updateProc = $null
                if ($MAINT_PACKAGE) {
                    # o instalador acabou e este notch continua vivo: falhou (o atualizar.log diz por quê; a versão nova continua oferecida)
                    # ou não havia nada a trocar (confere de novo). O código de saída do conhost não vale: quem diz é o log
                    if (-not (Get-MaintUpdateError)) { Start-MaintUpdateCheck }
                } else { Update-GitState }
                Send-About
            }
        })
    }
    $script:updateTimer.Start()
    Send-About
}

# Clone: roda scripts\notch.ps1 -Acao Atualizar (sem janela, saída em atualizar.log). O notch reabre sozinho no fim
function Start-NotchUpdate([bool]$Pull) {
    if ($script:updateProc -and -not $script:updateProc.HasExited) { return }
    if ($MAINT_PACKAGE) { Write-NotchLog 'Atualizar: update/pullUpdate recusado (instalação por pacote: use "Atualizar" do Sobre)'; Send-About; return }
    if (-not [IO.File]::Exists($MAINT_NOTCH_PS1)) { Write-NotchLog 'Atualizar: scripts\notch.ps1 não encontrado'; return }
    if ($Pull -and -not ($script:gitState.clean -eq $true -and $script:gitState.upstream -eq $true)) { Write-NotchLog 'Atualizar: git pull recusado (repositório com alterações, sem upstream ou ainda conferindo)'; return }
    Start-MaintUpdateProcess $MAINT_NOTCH_PS1 ('-Acao Atualizar -Sim -SemClaude' + $(if ($Pull) { ' -Pull' } else { '' })) $(if ($Pull) { 'notch.ps1 (com git pull)' } else { 'notch.ps1 (só recompilar)' })
}

# Pacote: baixa, confere e troca pela versão nova (instalar.ps1 -Sim, saída em atualizar.log). Só com a conferência dizendo que há versão nova
function Start-PackageUpdate {
    if ($script:updateProc -and -not $script:updateProc.HasExited) { return }
    if (-not $MAINT_PACKAGE) { Write-NotchLog 'Atualizar: installUpdate ignorado (instalação por clone)'; return }
    if ($script:maintUpdate.state -ne 'available') { Write-NotchLog "Atualizar: installUpdate recusado (estado '$($script:maintUpdate.state)': só com versão nova achada)"; Send-About; return }
    if (-not [IO.File]::Exists($MAINT_INSTALAR_PS1)) { Write-NotchLog 'Atualizar: scripts\instalar.ps1 não encontrado'; return }
    Start-MaintUpdateProcess $MAINT_INSTALAR_PS1 '-Sim' "instalar.ps1 (versão $($script:maintUpdate.latest))"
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

# maintenance: action = about | update | pullUpdate | checkUpdate | installUpdate | restart | openLog | openData | watchdogOn | watchdogOff
function Invoke-MaintenanceAction($msg) {
    $action = [string]$msg.action
    if ($action -notin $MAINT_ACTIONS) { return }
    try {
        switch ($action) {
            'about'      { Send-About; Update-GitState; Start-MaintAutoCheck }
            'update'     { Start-NotchUpdate $false }
            'pullUpdate' { Start-NotchUpdate $true }
            'checkUpdate'   { Start-MaintUpdateCheck }
            'installUpdate' { Start-PackageUpdate }
            'restart'    { Restart-NotchHost }
            'openLog'    { [void](Start-Process -FilePath 'notepad.exe' -ArgumentList "`"$LOG`"") }
            'openData'   { [void](Start-Process -FilePath 'explorer.exe' -ArgumentList "`"$DATA`"") }
            'watchdogOn'  { Set-WatchdogEnabled $true; Send-About }
            'watchdogOff' { Set-WatchdogEnabled $false; Send-About }
        }
    } catch { Write-NotchLog "Manutenção ($action): $_" }
}
