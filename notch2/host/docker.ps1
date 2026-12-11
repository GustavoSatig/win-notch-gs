# ---------- DOCKER ----------
# Tela "Docker" da aba Note: engine, containers (start/stop/restart, logs num terminal) e imagens (só lista), pelo docker.exe.
# Tudo em segundo plano com tempo máximo (docker.cs) e só com a tela aberta (dockerWatch). Sem docker.exe, a entrada some.
# Carregado pelo notch2.ps1 ($LAUNCH, $PS51 e Send-ToUi já existem).
if ($script:csBundled -notcontains 'docker.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'docker.cs'))) } catch { Write-NotchLog "Docker (compilar): $_" } }
$DOCKER_MS           = 4000    # leitura com a tela aberta
$DOCKER_IMAGES_EVERY = 4       # imagens: a cada 4 leituras (16 s)
$DOCKER_TIMEOUT_MS   = 6000    # tempo máximo de cada comando de leitura
$DOCKER_ACTION_MS    = 30000   # tempo máximo de start/stop/restart (stop espera o container sair)
$DOCKER_PROJECT_MAX_MS = 90000  # tempo máximo de uma ação no projeto inteiro (um docker só, vários containers)
$DOCKER_ACTIONS      = @('start', 'stop', 'restart')
$DOCKER_DESKTOP      = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
$WINDOWS_TERMINAL    = Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\wt.exe'
if (Test-Path $DOCKER_DESKTOP) { $LAUNCH.dockerDesktop = $DOCKER_DESKTOP }

$script:dockerExe     = $null   # caminho do docker.exe ($null = não instalado)
$script:dockerTask    = $null   # leitura em andamento
$script:dockerDirty   = $false   # ação terminou durante uma leitura: ler de novo
$script:dockerTick    = 0
$script:dockerState   = $null   # última leitura (para a interface)
$script:dockerIds     = @{}     # id -> nome dos containers da última lista (só eles recebem ação)
$script:dockerImages  = @()
$script:dockerPorts   = @{}     # id -> portas TCP publicadas no host (só elas podem ser abertas no navegador)
$script:dockerVersion = $null
$script:dockerBusy    = @{}     # id -> ação em andamento
$script:dockerJobs    = @()     # ações em andamento: @{ ids; action; name; task }
$script:dockerList    = @()     # containers da última lista: @{ id; name; state; project } (base das ações do projeto)

# docker.exe: pasta padrão do Docker Desktop ou o PATH
function Find-Docker {
    $default = Join-Path $env:ProgramFiles 'Docker\Docker\resources\bin\docker.exe'
    if (Test-Path $default) { return $default }
    $cmd = Get-Command docker.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { $cmd.Source } else { $null }
}

function Send-DockerInstalled {
    $script:dockerExe = Find-Docker
    Send-ToUi @{ type = 'dockerInstalled'; installed = [bool]($script:dockerExe -and (Test-ModuleOn 'docker')) }
}

# Portas TCP publicadas no host ("0.0.0.0:8080->80/tcp, :::8080->80/tcp" -> 8080)
function Get-DockerHostPorts([string]$text) {
    $found = @()
    foreach ($part in ("$text" -split ',')) {
        if ($part.Trim() -match ':(\d+)(-\d+)?->\d+(-\d+)?/tcp$') { $port = [int]$matches[1]; if ($port -ge 1 -and $port -le 65535 -and $found -notcontains $port) { $found += $port } }
    }
    $found
}

# Projeto do compose de um container: rótulo com.docker.compose.project dentro de "Labels" ("a=1,b=2,..."); $null = fora do compose
function Get-DockerProject([string]$labels) {
    if ("$labels" -match '(?:^|,)com\.docker\.compose\.project=([^,]+)') { return $matches[1].Trim() }
    $null
}

# Containers do "docker ps --format json" como a interface espera (inclui o projeto do compose)
function ConvertFrom-DockerPs([string]$text) {
    @(foreach ($c in (ConvertFrom-JsonLines $text)) {
        $name = "$($c.Names)".Split(',')[0]
        @{ id = "$($c.ID)"; name = $name; image = "$($c.Image)"; state = "$($c.State)"; status = "$($c.Status)"; ports = "$($c.Ports)"; created = "$($c.RunningFor)"; project = (Get-DockerProject "$($c.Labels)") }
    })
}

# Ids de um projeto que a ação atinge: iniciar = parados; parar = os que estão de pé; reiniciar = os que estão rodando.
# Só ids da lista (hexadecimais), nunca texto vindo da interface
function Select-DockerProjectIds($containers, [string]$project, [string]$action) {
    $states = switch ($action) {
        'start'   { @('exited', 'created') }
        'stop'    { @('running', 'restarting', 'paused') }
        'restart' { @('running', 'restarting') }
        default   { @() }
    }
    @($containers | Where-Object { $_.project -and $_.project -ceq $project -and $states -contains $_.state -and $_.id -match '^[0-9a-f]{12,64}$' } | ForEach-Object { $_.id } | Select-Object -Unique)
}

# Linhas JSON do docker (uma por item); linha que não é JSON fica de fora
function ConvertFrom-JsonLines([string]$text) {
    foreach ($line in ("$text" -split "`r?`n")) {
        if (-not $line.Trim()) { continue }
        try { $line | ConvertFrom-Json } catch {}
    }
}

function Send-Docker {
    $s = $script:dockerState
    Send-ToUi @{
        type       = 'docker'
        installed  = [bool]$script:dockerExe
        running    = [bool]($s -and $s.running)
        timedOut   = [bool]($s -and $s.timedOut)
        error      = $(if ($s) { $s.error } else { $null })
        loading    = -not $s
        version    = $script:dockerVersion
        desktop    = [bool]$LAUNCH.dockerDesktop
        containers = @(if ($s) { $s.containers })
        images     = @($script:dockerImages)
        busy       = @($script:dockerBusy.Keys)
    }
}

function Start-DockerRead([switch]$Images, [switch]$Version) {
    if ($script:dockerTask -or -not $script:dockerExe) { return }
    try {
        $script:dockerTask = [Notch2.Docker.Cli]::ReadAsync($script:dockerExe, [bool]$Images, [bool]$Version, $DOCKER_TIMEOUT_MS)
        $dockerPoll.Start()
    } catch { Write-NotchLog "Docker: $_" }
}

function Complete-DockerRead {
    $task = $script:dockerTask
    $script:dockerTask = $null
    if ($script:dockerDirty) { $script:dockerDirty = $false; Start-DockerRead -Images }   # leitura começou antes da última ação: lê de novo
    if ($task.IsFaulted) { Write-NotchLog "Docker: $($task.Exception.InnerException.Message)"; return }
    $r = $task.Result
    $ids = @{}
    $hostPorts = @{}
    $containers = @(ConvertFrom-DockerPs $r.Containers)
    foreach ($c in $containers) { $ids[$c.id] = $c.name; $hostPorts[$c.id] = @(Get-DockerHostPorts $c.ports) }
    if ($r.Running) {
        $script:dockerIds = $ids
        $script:dockerList = $containers
        $script:dockerPorts = $hostPorts
        if ($null -ne $r.Images) {
            $script:dockerImages = @(foreach ($i in (ConvertFrom-JsonLines $r.Images)) {
                @{ id = "$($i.ID)"; repository = "$($i.Repository)"; tag = "$($i.Tag)"; size = "$($i.Size)"; created = "$($i.CreatedSince)" }
            })
        }
        if ($r.Version) { $script:dockerVersion = $r.Version }
    } else { $script:dockerIds = @{}; $script:dockerList = @(); $script:dockerPorts = @{}; $script:dockerImages = @() }
    $script:dockerState = @{ running = $r.Running; timedOut = $r.TimedOut; error = $(if ($r.Error) { $r.Error } else { $null }); containers = $containers }
    Send-Docker
}

$dockerPoll = New-Object System.Windows.Threading.DispatcherTimer
$dockerPoll.Interval = [TimeSpan]::FromMilliseconds(250)
$dockerPoll.Add_Tick({
    try {
        $pending = @()
        $finished = $false
        foreach ($j in $script:dockerJobs) {
            if (-not $j.task.IsCompleted) { $pending += $j; continue }
            foreach ($jobId in $j.ids) { $script:dockerBusy.Remove($jobId) }
            $finished = $true
            $res = if ($j.task.IsFaulted) { $null } else { $j.task.Result }
            if (-not $res -or $res.TimedOut -or $res.Code -ne 0) { Write-NotchLog "Docker: '$($j.action)' em $($j.name) falhou ($(if ($res) { "$($res.Err)".Trim() } else { 'erro' }))" }
        }
        $script:dockerJobs = $pending
        if ($script:dockerTask -and $script:dockerTask.IsCompleted) { Complete-DockerRead }
        if ($finished) { Send-Docker; if ($script:dockerTask) { $script:dockerDirty = $true } else { Start-DockerRead -Images } }
        if (-not $script:dockerTask -and -not $script:dockerJobs.Count) { $dockerPoll.Stop() }
    } catch { $dockerPoll.Stop(); Write-NotchLog "Docker: $_" }
})

$dockerTimer = New-Object System.Windows.Threading.DispatcherTimer
$dockerTimer.Interval = [TimeSpan]::FromMilliseconds($DOCKER_MS)
$dockerTimer.Add_Tick({
    $script:dockerTick++
    Start-DockerRead -Images:($script:dockerTick % $DOCKER_IMAGES_EVERY -eq 0) -Version:(-not $script:dockerVersion)
})

function Set-DockerWatch([bool]$on) {
    if (-not $on) { $dockerTimer.Stop(); return }
    $script:dockerExe = Find-Docker
    if (-not $script:dockerExe) { $script:dockerState = $null; Send-Docker; return }
    Send-Docker
    $script:dockerTick = 0
    Start-DockerRead -Images -Version
    $dockerTimer.Start()
}

# start / stop / restart: só ação conhecida e container da última lista
function Invoke-DockerContainer([string]$id, [string]$action) {
    if (-not $script:dockerExe -or $action -notin $DOCKER_ACTIONS -or -not $script:dockerIds.ContainsKey($id) -or $script:dockerBusy.ContainsKey($id)) { return }
    if ($id -notmatch '^[0-9a-f]{12,64}$') { return }
    try {
        $task = [Notch2.Docker.Cli]::RunAsync($script:dockerExe, "$action $id", $DOCKER_ACTION_MS)
        $script:dockerJobs += @{ ids = @($id); action = $action; name = $script:dockerIds[$id]; task = $task }
        $script:dockerBusy[$id] = $action
        $dockerPoll.Start()
    } catch { Write-NotchLog "Docker ($action): $_" }
    Send-Docker
}

# start / stop / restart de um projeto do compose inteiro: um docker só com os ids da lista, com tempo máximo
function Invoke-DockerProject([string]$project, [string]$action) {
    if (-not $script:dockerExe -or $action -notin $DOCKER_ACTIONS -or -not $project) { return }
    $ids = @(Select-DockerProjectIds $script:dockerList $project $action | Where-Object { $script:dockerIds.ContainsKey($_) -and -not $script:dockerBusy.ContainsKey($_) })
    if (-not $ids.Count) { return }
    try {
        $timeout = [math]::Min($DOCKER_PROJECT_MAX_MS, $DOCKER_ACTION_MS + ($ids.Count - 1) * 10000)
        $task = [Notch2.Docker.Cli]::RunAsync($script:dockerExe, "$action $($ids -join ' ')", $timeout)
        $script:dockerJobs += @{ ids = $ids; action = $action; name = "projeto $project"; task = $task }
        foreach ($id in $ids) { $script:dockerBusy[$id] = $action }
        $dockerPoll.Start()
    } catch { Write-NotchLog "Docker (projeto $action): $_" }
    Send-Docker
}

# Logs ao vivo num terminal: Windows Terminal se existir, senão o PowerShell
function Open-DockerLogs([string]$id) {
    if (-not $script:dockerExe -or -not $script:dockerIds.ContainsKey($id) -or $id -notmatch '^[0-9a-f]{12,64}$') { return }
    $title = 'Logs: ' + ($script:dockerIds[$id] -replace '[^\w.\-]', '')
    try {
        if (Test-Path $WINDOWS_TERMINAL) {
            Start-Process $WINDOWS_TERMINAL -ArgumentList @('-w', 'new', 'new-tab', '--title', "`"$title`"", "`"$($script:dockerExe)`"", 'logs', '-f', '--tail', '200', $id)
        } else {
            Start-Process $PS51 -ArgumentList @('-NoExit', '-NoProfile', '-Command', "`"& '$($script:dockerExe)' logs -f --tail 200 $id`"")
        }
    } catch { Write-NotchLog "Docker (logs): $_" }
}

# URL do container no navegador: só http(s)://localhost ou 127.0.0.1 numa porta TCP publicada no host por ele
function Open-DockerUrl([string]$id, [string]$url) {
    if (-not $script:dockerIds.ContainsKey($id) -or $url -notmatch '^(https?)://(localhost|127\.0\.0\.1):(\d{1,5})/?$') { Write-NotchLog 'Docker: URL recusada'; return }
    if (-not (@($script:dockerPorts[$id]) -contains [int]$matches[3])) { Write-NotchLog 'Docker: porta fora do container'; return }
    try { Start-Process $url } catch { Write-NotchLog "Docker (abrir URL): $_" }
}

function Invoke-DockerAction($msg) {
    switch ($msg.type) {
        'dockerOpen'   { Open-DockerUrl ([string]$msg.id) ([string]$msg.url) }
        'dockerCheck'  { Send-DockerInstalled }
        'dockerWatch'  { Set-DockerWatch ([bool]$msg.on) }
        'dockerAction' { Invoke-DockerContainer ([string]$msg.id) ([string]$msg.action) }
        'dockerProject' { Invoke-DockerProject ([string]$msg.project) ([string]$msg.action) }
        'dockerLogs'   { Open-DockerLogs ([string]$msg.id) }
    }
}

function Stop-DockerWatch { $dockerTimer.Stop(); $dockerPoll.Stop() }
