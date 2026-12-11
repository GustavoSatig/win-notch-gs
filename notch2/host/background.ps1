# ---------- SEGUNDO PLANO ----------
# Tela "Segundo plano" da aba Note: o que abre com o Windows e o que está rodando (só lê com a tela aberta: mensagem bgWatch)
# Liga/desliga sem admin só o Run e a pasta Inicializar do usuário e as tarefas da Store (como o Gerenciador de Tarefas);
# o resto (HKLM, Inicializar de todos, serviços) vai só para leitura. Leitura em segundo plano (background.cs)
if ($script:csBundled -notcontains 'background.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'background.cs'))) } catch { Write-NotchLog "Segundo plano (compilar): $_" } }
$BG_RUNNING_MS   = 3000   # nova leitura dos apps rodando com a tela aberta
$BG_SAMPLE_MS    = 1000   # tempo entre as duas amostras de CPU
$BG_CLOSE_WAIT_S = 4      # espera o app fechar a janela antes de forçar
$BG_REG_BASE     = ''     # base das chaves do usuário no HKCU ('' = as do Windows; teste: 'Software\gustavo-notch-teste')
# Nunca encerrados por aqui (nome do .exe), além da lista do Modo Jogo ($PROTECTED):
# notch, Explorer, WebView2, anti-cheats e as ferramentas de dev (editores, terminais, Claude, Node, Java, WSL, Docker, Git, Android)
$BG_PROTECTED    = @(
    'notch*', 'explorer', 'msedgewebview2', '*faceit*', 'GCAC*', 'EMAC*', 'vgc', 'vgtray', 'EasyAntiCheat*', 'BEService*',
    'Code', 'Code - Insiders', 'code-tunnel', 'Antigravity', 'idea64', 'studio64',
    'WindowsTerminal', 'OpenConsole', 'conhost', 'mintty', 'bash', 'sh',
    'claude*', 'chrome-native-host', 'copilot*', 'node', 'java', 'javaw', 'nvcontainer',
    'wsl', 'wslhost', 'wslservice', 'wslrelay', 'vmmem*', 'vmwp',
    'com.docker.*', 'Docker Desktop', 'docker*',
    'git', 'git-*', 'gh', 'ssh', 'ssh-agent', 'gpg-agent',
    'adb', 'emulator*', 'qemu-system-*'
)

try { [Notch2.Background.Startup]::UserBase = $BG_REG_BASE } catch {}

$script:bgWatching    = $false
$script:bgStartupTask = $null
$script:bgRunningTask = $null
$script:bgApps        = @{}   # grupo (caminho do .exe) -> @{ pids; protected } da última leitura (só eles podem ser encerrados)
$script:bgClosing     = @{}   # grupo -> @{ pids; at } esperando a janela fechar
$script:bgStoreNames  = @{}   # pasta do pacote da Store -> @{ name; aumid } (ou $null)

# Ícone de um .exe, atalho ou app da Store (mandado pelo appIcons, como na aba Apps)
function Get-BgIconKey([string]$parsing) {
    if (-not $parsing) { return $null }
    $key = "bg:$parsing"
    $script:iconSources[$key] = $parsing
    $key
}

# App do Iniciar de um pacote da Store pelo nome do pacote ("5319275A.WhatsAppDesktop" -> WhatsApp)
function Get-BgStoreApp([string]$packageName) {
    if ($script:bgStoreNames.ContainsKey($packageName)) { return $script:bgStoreNames[$packageName] }
    $app = $script:startApps | Where-Object { $_.id -like "$($packageName)_*!*" } | Select-Object -First 1
    $found = $(if ($app) { @{ name = $app.name; aumid = $app.id } } else { $null })
    $script:bgStoreNames[$packageName] = $found
    $found
}

function Test-BgProtected([string]$exeName, $pids) {
    if (Test-Protected $exeName) { return $true }
    foreach ($p in $BG_PROTECTED) { if ($exeName -like $p) { return $true } }
    $webview = try { $script:core.BrowserProcessId } catch { 0 }
    foreach ($id in @($pids)) { if ($id -eq $PID -or ($webview -and $id -eq $webview)) { return $true } }
    $false
}

function Send-BgStartup($items) {
    $list = @(foreach ($i in $items) {
        $name = $i.Name; $icon = $null; $detail = $null
        if ($i.Source -eq 'store') {
            $app = Get-BgStoreApp (($i.Package -split '_')[0])
            if ($app) { $name = $app.name; $icon = Get-BgIconKey "shell:AppsFolder\$($app.aumid)" }
            else { $name = (($i.Package -split '_')[0] -split '\.')[-1] }
        } else {
            $icon = Get-BgIconKey $i.Path
            $raw = ($i.Id -split '\|')[-1]   # nome no registro ou do arquivo
            if ($i.Source -in 'run', 'machineRun', 'machineRun32' -and $raw -ne $name) { $detail = $raw }
        }
        @{ id = $i.Id; name = $name; source = $i.Source; enabled = $i.Enabled; editable = $i.Editable; locked = $i.Locked; detail = $detail; icon = $icon }
    })
    Send-ToUi @{ type = 'bgStartup'; items = $list }
}

function Send-BgRunning($apps) {
    $script:bgApps = @{}
    $list = @(foreach ($a in $apps) {
        $name = $a.Name; $icon = $null
        if ($a.Path -match '\\WindowsApps\\([^_\\]+)_') {
            $app = Get-BgStoreApp $matches[1]
            if ($app) { $name = $app.name; $icon = Get-BgIconKey "shell:AppsFolder\$($app.aumid)" }
        }
        if (-not $icon) { $icon = Get-BgIconKey $a.Path }
        $pids = @($a.Pids)
        $isProtected = Test-BgProtected ([IO.Path]::GetFileNameWithoutExtension($a.Path)) $pids
        $script:bgApps[$a.Key] = @{ pids = $pids; protected = $isProtected }
        @{ key = $a.Key; name = $name; ramMb = $a.RamMb; cpu = $a.Cpu; count = $pids.Count; window = $a.HasWindow; protected = $isProtected; closing = $script:bgClosing.ContainsKey($a.Key); icon = $icon }
    })
    Send-ToUi @{ type = 'bgRunning'; apps = $list }
}

function Start-BgStartupRead {
    if ($script:bgStartupTask) { return }
    try { $script:bgStartupTask = [Notch2.Background.Startup]::ReadAsync(); $bgPoll.Start() } catch { Write-NotchLog "Segundo plano (inicialização): $_" }
}

function Start-BgRunningRead {
    if ($script:bgRunningTask) { return }
    try { $script:bgRunningTask = [Notch2.Background.Running]::SampleAsync($BG_SAMPLE_MS, [int[]]@($PID)); $bgPoll.Start() } catch { Write-NotchLog "Segundo plano (rodando): $_" }
}

# Busca o resultado das leituras sem travar a interface
$bgPoll = New-Object System.Windows.Threading.DispatcherTimer
$bgPoll.Interval = [TimeSpan]::FromMilliseconds(200)
$bgPoll.Add_Tick({
    $task = $script:bgStartupTask
    if ($task -and $task.IsCompleted) {
        $script:bgStartupTask = $null
        if ($task.IsFaulted) { Write-NotchLog "Segundo plano (inicialização): $($task.Exception.InnerException.Message)" }
        elseif ($script:bgWatching) { try { Send-BgStartup $task.Result } catch { Write-NotchLog "Segundo plano (inicialização): $_" } }
    }
    $task = $script:bgRunningTask
    if ($task -and $task.IsCompleted) {
        $script:bgRunningTask = $null
        if ($task.IsFaulted) { Write-NotchLog "Segundo plano (rodando): $($task.Exception.InnerException.Message)" }
        elseif ($script:bgWatching) { try { Send-BgRunning $task.Result } catch { Write-NotchLog "Segundo plano (rodando): $_" } }
    }
    if (-not $script:bgStartupTask -and -not $script:bgRunningTask) { $bgPoll.Stop() }
})

$bgTimer = New-Object System.Windows.Threading.DispatcherTimer
$bgTimer.Interval = [TimeSpan]::FromMilliseconds($BG_RUNNING_MS)
$bgTimer.Add_Tick({ Start-BgRunningRead })

# Apps esperando fechar: passou do tempo e continua aberto = força
$bgCloseTimer = New-Object System.Windows.Threading.DispatcherTimer
$bgCloseTimer.Interval = [TimeSpan]::FromSeconds(1)
$bgCloseTimer.Add_Tick({
    foreach ($key in @($script:bgClosing.Keys)) {
        $c = $script:bgClosing[$key]
        $alive = @(Get-Process -Id $c.pids -ErrorAction SilentlyContinue)
        if (-not $alive.Count) { $script:bgClosing.Remove($key); continue }
        if (((Get-Date) - $c.at).TotalSeconds -ge $BG_CLOSE_WAIT_S) {
            $alive | Stop-Process -Force -ErrorAction SilentlyContinue
            $script:bgClosing.Remove($key)
        }
    }
    if (-not $script:bgClosing.Count) { $bgCloseTimer.Stop() }
    if ($script:bgWatching) { Start-BgRunningRead }
})

# Encerrar um app da última lista: pede para fechar a janela; sem janela (ou não fechou a tempo), Stop-Process
function Stop-BgApp([string]$key) {
    $app = $script:bgApps[$key]
    if (-not $app -or $app.protected) { Write-NotchLog "Segundo plano: encerrar recusado ($key)"; return }
    $procs = @(foreach ($id in $app.pids) { try { [Diagnostics.Process]::GetProcessById($id) } catch {} })
    $windowed = @($procs | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero })
    if ($windowed.Count) {
        foreach ($p in $windowed) { try { [void]$p.CloseMainWindow() } catch {} }
        $script:bgClosing[$key] = @{ pids = $app.pids; at = Get-Date }
        $bgCloseTimer.Start()
    } else {
        $procs | Stop-Process -Force -ErrorAction SilentlyContinue
    }
    Start-BgRunningRead
}

function Set-BgWatch([bool]$on) {
    $script:bgWatching = $on
    if (-not $on) { $bgTimer.Stop(); return }
    Update-StartApps
    Start-BgStartupRead
    Start-BgRunningRead
    $bgTimer.Start()
}

function Invoke-BgAction($msg) {
    switch ($msg.type) {
        'bgStartup' {
            $ok = try { [Notch2.Background.Startup]::SetEnabled([string]$msg.id, [bool]$msg.on) } catch { Write-NotchLog "Segundo plano ($($msg.id)): $_"; $false }
            if (-not $ok) { Write-NotchLog "Segundo plano: não mudou $($msg.id)" }
            Start-BgStartupRead
        }
        'bgKill' { Stop-BgApp ([string]$msg.key) }
    }
}
