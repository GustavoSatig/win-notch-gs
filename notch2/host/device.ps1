# Usa:       Send-ToUi (window.ps1); Wait-WinRt (media.ps1); Get-NetLinks (network.ps1); Write-NotchLog, $DATA, $ROOT, $PS51, $CONHOST (notch2.ps1)
# Expõe:     Notch2.Audio, Notch2.Sys, Notch2.KeyboardLayouts, Notch2.Power, $LAUNCH (wifi, bluetooth e docker acrescentam chaves depois), $POWER_ACTIONS, Get-PowerCommand, Invoke-PowerAction, $script:POWER_RUNNER, $script:SLEEP_RUNNER, $GAME_FLAG, $HAS_AVELL, $SCRIPTS,
#            Initialize-Radios, Update-Gpu, Send-Controls, Send-System, Send-MiniSystem, $script:radios, $script:gpu, $script:cable, $deviceTimer, $miniSystemTimer
# Mensagens: deviceWatch, brightness, volume, mute, radio, gameMode, avell, powerMode, launch, kbLayout
# ---------- CONTROLES DO NOTE E SISTEMA ----------
# Só lê enquanto a aba "Note" está na tela (mensagem deviceWatch); fechado não custa nada
# Volume (Core Audio), CPU (GetSystemTimes), RAM (GlobalMemoryStatusEx) e bateria (GetSystemPowerStatus): chamadas diretas, sem WMI
if ($script:csBundled -notcontains 'system.cs') { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'system.cs'))) }

$SCRIPTS      = Join-Path (Split-Path $ROOT -Parent) 'scripts'   # scripts do note (modo Avell, Modo Jogo)
$GAME_FLAG    = Join-Path $DATA 'modo-jogo.ativo'                # existe enquanto o Modo Jogo está ativo
$AVELL_FILE   = Join-Path $DATA 'avell-modo.txt'                 # último modo aplicado pelo avell-modo.ps1
$DEVICE_MS    = 2000                                             # leitura com a aba "Note" na tela
$SLOW_EVERY   = 3                                                # brilho e nome do Wi-Fi: a cada 3 leituras (são mais lentos)
$NVIDIA_SMI   = (Get-Command nvidia-smi -ErrorAction SilentlyContinue).Source

# O notch mostra só o que existe na máquina: Avell (app Avell Custom Control instalado) e GPU NVIDIA (nvidia-smi)
$HAS_AVELL = Test-Path (Join-Path $env:LOCALAPPDATA 'Packages\ControlCenter3_h329z55cwnj8g')

# Modo de energia do Windows (Configurações -> Energia): o mesmo controle em qualquer note; aparece no lugar dos modos da Avell
Add-Type -Namespace Notch2 -Name Power -MemberDefinition @'
[DllImport("powrprof.dll")] public static extern uint PowerGetEffectiveOverlayScheme(out Guid scheme);
[DllImport("powrprof.dll")] public static extern uint PowerSetActiveOverlayScheme(Guid scheme);
'@
$POWER_MODES = [ordered]@{
    efficiency  = [Guid]'961cc777-2547-4f9d-8174-7d86181b8a7a'   # Melhor eficiência de energia
    balanced    = [Guid]::Empty                                  # Equilibrado
    performance = [Guid]'ded574b5-45a0-4f42-8737-46345c09c238'   # Melhor desempenho
}
$POWER_SAVER = [Guid]'3af9b8d9-7c97-431d-ad78-34a8bfea439f'      # "Melhor bateria" (Windows 10): conta como eficiência

function Get-PowerMode {
    try {
        $g = [Guid]::Empty
        if ([Notch2.Power]::PowerGetEffectiveOverlayScheme([ref]$g) -ne 0) { return $null }
        if ($g -eq $POWER_SAVER) { return 'efficiency' }
        foreach ($k in $POWER_MODES.Keys) { if ($POWER_MODES[$k] -eq $g) { return $k } }
        'custom'
    } catch { $null }
}

# Atalhos permitidos (a interface só manda o nome; nada de comando livre)
$LAUNCH = @{
    settings = 'ms-settings:'
    taskmgr  = 'taskmgr.exe'
    snip     = 'ms-screenclip:'
    wifi     = 'ms-availablenetworks:'   # lista de redes do Windows (rede nova, com senha)
    airplane = 'ms-settings:network-airplanemode'
    nightlight = 'ms-settings:nightlight'
    hotspot  = 'ms-settings:network-mobilehotspot'
    access   = 'ms-settings:easeofaccess'
    devmgmt  = 'devmgmt.msc'
    terminal = 'wt.exe'   # sem o Windows Terminal, abre o powershell.exe (mensagem launch)
}

# ---------- ENERGIA (menu do ⊞ do dock) ----------
# A interface só manda o nome da ação (e já confirmou com o usuário); o comando sai desta lista fixa.
$POWER_ACTIONS = 'sleep', 'restart', 'shutdown', 'signout'

# Comando de cada ação: @{ File; Args } para um programa, 'suspend' para suspender (API do Windows); outra coisa = $null
# restart e shutdown sem /f: os apps com documento aberto ainda podem avisar. shutdown completo (sem /hybrid)
function Get-PowerCommand([string]$action) {
    switch -CaseSensitive ($action) {
        'sleep'    { 'suspend' }
        'restart'  { @{ File = 'shutdown.exe'; Args = '/r /t 0' } }
        'shutdown' { @{ File = 'shutdown.exe'; Args = '/s /t 0' } }
        'signout'  { @{ File = 'shutdown.exe'; Args = '/l' } }
        default    { $null }
    }
}

# Executores (os testes trocam por gravadores; nada de desligar de verdade fora do notch real)
# ProcessStartInfo sem janela: Start-Process -WindowStyle Hidden pode abrir o Windows Terminal
$script:POWER_RUNNER = {
    param($file, $arguments)
    $psi = New-Object System.Diagnostics.ProcessStartInfo $file, $arguments
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    [void][System.Diagnostics.Process]::Start($psi)
}
# Suspender pela API (nunca rundll32 powrprof.dll,SetSuspendState: hiberna quando a hibernação está ligada)
$script:SLEEP_RUNNER = {
    Add-Type -AssemblyName System.Windows.Forms
    [void][System.Windows.Forms.Application]::SetSuspendState([System.Windows.Forms.PowerState]::Suspend, $false, $false)
}

function Invoke-PowerAction([string]$action, [string]$from = 'menu') {   # $from só vai para o log: menu (⊞ do dock) ou celular (remote.ps1, depois da contagem de 15 s)
    $cmd = Get-PowerCommand $action
    if ($null -eq $cmd) { return $false }
    Write-NotchLog "Energia: $action ($from)"
    try {
        if ($cmd -is [string]) { & $script:SLEEP_RUNNER } else { & $script:POWER_RUNNER $cmd.File $cmd.Args }
        $true
    } catch { Write-NotchLog "Energia $action : $_"; $false }
}
if ($HAS_AVELL) { $LAUNCH.avell = 'shell:AppsFolder\ControlCenter3_h329z55cwnj8g!App' }

$script:radios     = $null   # Kind ('WiFi'/'Bluetooth') -> rádio do Windows
$script:brightness = $null
$script:wifiName   = $null
$script:cable      = $null   # cabo de rede (Get-NetLinks), lido junto com o brilho
$script:gpu        = $null   # última leitura do nvidia-smi
$script:gpuProc    = $null   # nvidia-smi rodando (lido na próxima volta, sem travar a janela)
$script:avellProc  = $null   # avell-modo.ps1 rodando
$script:gameProc   = $null   # modo-jogo.ps1 / modo-normal.ps1 rodando
$script:deviceTick = 0

function Initialize-Radios {
    if ($null -ne $script:radios) { return }
    $script:radios = @{}
    try {
        $null = [Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType = WindowsRuntime]
        [void](Wait-WinRt ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus]))
        $all = Wait-WinRt ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
        foreach ($r in $all) { $k = "$($r.Kind)"; if (-not $script:radios.ContainsKey($k)) { $script:radios[$k] = $r } }
    } catch { Write-NotchLog "Rádios: $_" }
}

function Get-Brightness {
    try { [int](Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1).CurrentBrightness } catch { $null }
}
function Set-Brightness([int]$pct) {
    $pct = [math]::Max(0, [math]::Min(100, $pct))
    try {
        Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop |
            Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = [byte]$pct } | Out-Null
        $script:brightness = $pct
    } catch { Write-NotchLog "Brilho: $_" }
}

# Nome da rede Wi-Fi conectada ($null se não estiver conectado)
function Get-WifiName {
    try {
        $line = (netsh wlan show interfaces) | Select-String '^\s+SSID\s+:' | Select-Object -First 1
        if ($line) { $line.ToString().Split(':', 2)[1].Trim() }
    } catch { $null }
}

# GPU NVIDIA: lê a saída do nvidia-smi anterior (se terminou) e dispara o próximo
function Update-Gpu {
    $p = $script:gpuProc
    if ($p) {
        if (-not $p.HasExited) { return }
        try {
            $v = ($p.StandardOutput.ReadToEnd().Trim() -split "`n")[0] -split ',\s*'
            $inv = [Globalization.CultureInfo]::InvariantCulture
            if ($v.Count -ge 4) {
                $script:gpu = @{ use = [int]$v[0]; temp = [math]::Round([double]::Parse($v[1], $inv)); memUsed = [int]$v[2]; memTotal = [int]$v[3] }
            }
        } catch { $script:gpu = $null }
        $p.Dispose(); $script:gpuProc = $null
    }
    if (-not $NVIDIA_SMI) { return }
    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo $NVIDIA_SMI, '--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total --format=csv,noheader,nounits'
        $psi.UseShellExecute = $false; $psi.RedirectStandardOutput = $true; $psi.CreateNoWindow = $true
        $script:gpuProc = [System.Diagnostics.Process]::Start($psi)
    } catch { Write-NotchLog "nvidia-smi: $_" }
}

function Test-Running($proc) { $proc -and -not $proc.HasExited }

# Nome curto do layout do teclado: US, ABNT ou a sigla do idioma
function Get-LayoutLabel([long]$layout) {
    $lang = [int]($layout -band 0xFFFF)
    if ($lang -eq 0x0409) { return 'US' }
    if ($lang -eq 0x0416) { return 'ABNT' }
    try { ([Globalization.CultureInfo]::GetCultureInfo($lang)).TwoLetterISOLanguageName.ToUpper() } catch { '?' }
}

# Layouts instalados e o atual (da janela em primeiro plano); id em hexadecimal (o valor não cabe num número do JSON)
function Get-KeyboardState {
    $layouts = [Notch2.KeyboardLayouts]::List()
    $lang = [Notch2.KeyboardLayouts]::Current() -band 0xFFFF
    $current = $layouts | Where-Object { ($_ -band 0xFFFF) -eq $lang } | Select-Object -First 1
    # Valor ausente = variável $null (um $(if ...) sem valor vira {} no JSON do PowerShell 5.1)
    $currentId = $null
    if ($null -ne $current) { $currentId = '{0:X}' -f $current }
    @{
        current = $currentId
        layouts = @($layouts | ForEach-Object {
            $name = try { ([Globalization.CultureInfo]::GetCultureInfo([int]($_ -band 0xFFFF))).DisplayName } catch { '' }
            @{ id = ('{0:X}' -f $_); label = (Get-LayoutLabel $_); name = $name }
        })
    }
}

function Send-Controls([switch]$Full) {
    if ($Full) {
        $script:brightness = Get-Brightness; $script:wifiName = Get-WifiName
        try { $script:cable = (Get-NetLinks).cable } catch { $script:cable = $null }   # cabo: para o botão do Wi-Fi dizer "no cabo"
    }
    $volume = $null; $muted = $false
    try { $volume = [Notch2.Audio]::GetVolume(); $muted = [Notch2.Audio]::GetMute() } catch {}
    $wifi = if ($script:radios) { $script:radios['WiFi'] }
    $bt   = if ($script:radios) { $script:radios['Bluetooth'] }
    $wifiOn = [bool]($wifi -and "$($wifi.State)" -eq 'On')
    $avellMode = $null
    if (Test-Path $AVELL_FILE) { $avellMode = (Get-Content $AVELL_FILE -TotalCount 1 -ErrorAction SilentlyContinue).Trim() }
    # Valor ausente = variável $null (um $(if ...) sem valor vira {} no JSON do PowerShell 5.1 e a interface esperava texto ou número)
    $wifiNameOut = $null
    if ($wifiOn -and $script:wifiName) { $wifiNameOut = [string]$script:wifiName }
    $cableSpeed = $null
    if ($script:cable -and $script:cable.connected) { $cableSpeed = $script:cable.speed }
    $avellOut = $null
    if ($HAS_AVELL) { $avellOut = @{ mode = $avellMode; busy = (Test-Running $script:avellProc) } }
    $powerOut = $null
    if (-not $HAS_AVELL) { $powerOut = Get-PowerMode }
    Send-ToUi @{
        type       = 'controls'
        brightness = $script:brightness
        volume     = $volume
        muted      = $muted
        wifi       = @{ available = [bool]$wifi; on = $wifiOn; name = $wifiNameOut }
        cable      = @{ connected = [bool]($script:cable -and $script:cable.connected); speed = $cableSpeed }
        bluetooth  = @{ available = [bool]$bt; on = [bool]($bt -and "$($bt.State)" -eq 'On') }
        gameMode   = @{ on = (Test-Path $GAME_FLAG); busy = (Test-Running $script:gameProc) }
        avell      = $avellOut
        powerMode  = $powerOut
        keyboard   = $(try { Get-KeyboardState } catch { $null })
    }
}

function Send-System {
    $mem = [Notch2.Sys]::Memory()
    $pow = [Notch2.Sys]::Power()
    $batteryOut = $null
    if ($pow[0] -le 100) { $batteryOut = @{ pct = $pow[0]; plugged = [bool]$pow[1]; charging = [bool]$pow[2] } }
    Send-ToUi @{
        type     = 'system'
        cpu      = [Notch2.Sys]::CpuPercent()
        ramUsed  = [math]::Round($mem[0] / 1GB, 1)
        ramTotal = [math]::Round($mem[1] / 1GB, 1)
        gpu      = $script:gpu
        hasGpu   = [bool]$NVIDIA_SMI
        battery  = $batteryOut
    }
}

$deviceTimer = New-Object System.Windows.Threading.DispatcherTimer
$deviceTimer.Interval = [TimeSpan]::FromMilliseconds($DEVICE_MS)
$deviceTimer.Add_Tick({
    try {
        $script:deviceTick++
        Update-Gpu
        Send-System
        Send-Controls -Full:($script:deviceTick % $SLOW_EVERY -eq 0)
    } catch { Write-NotchLog "Controles: $_" }
})

# Pouco depois de uma ação (rádio, script): relê para a interface mostrar o estado real
$deviceSoon = New-Object System.Windows.Threading.DispatcherTimer
$deviceSoon.Interval = [TimeSpan]::FromMilliseconds(700)
$deviceSoon.Add_Tick({ $deviceSoon.Stop(); try { Send-Controls -Full } catch {} })

# Scripts rodando (modo Avell / Modo Jogo): avisa a interface quando terminam
$scriptWatch = New-Object System.Windows.Threading.DispatcherTimer
$scriptWatch.Interval = [TimeSpan]::FromMilliseconds(500)
$scriptWatch.Add_Tick({
    if ((Test-Running $script:avellProc) -or (Test-Running $script:gameProc)) { return }
    $scriptWatch.Stop()
    $script:avellProc = $null; $script:gameProc = $null
    try { Send-Controls } catch {}
})

function Set-DeviceWatch([bool]$on) {
    if (-not $on) { $deviceTimer.Stop(); return }
    Initialize-Radios
    [void][Notch2.Sys]::CpuPercent()   # marca o ponto de partida do uso de CPU
    Update-Gpu
    # 1ª leitura da GPU: espera o nvidia-smi (~80 ms) para não mostrar "n/d" ao abrir
    if (-not $script:gpu -and $script:gpuProc) { [void]$script:gpuProc.WaitForExit(400); Update-Gpu }
    Send-Controls -Full
    Send-System
    $script:deviceTick = 0
    $deviceTimer.Start()
}

function Start-NoteScript($file, [string[]]$arguments = @()) {
    $path = Join-Path $SCRIPTS $file
    if (-not (Test-Path $path)) { Write-NotchLog "Script não encontrado: $path"; return $null }
    # conhost --headless: sem janela de terminal; o conhost termina junto com o script (o HasExited continua valendo)
    $proc = Start-Process $CONHOST -WindowStyle Hidden -PassThru -ArgumentList (@('--headless', "`"$PS51`"", '-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', "`"$path`"") + $arguments)
    $scriptWatch.Start()
    $proc
}

# Pede ao dock (dock.ps1, carregado depois deste arquivo) para reenviar o status em instantes; sem o dock carregado, não faz nada
function Request-DockStatusSafe { try { Request-DockStatus } catch {} }

# Ações dos controles (valores conferidos aqui; a interface não manda comando livre)
function Invoke-DeviceAction($msg) {
    switch ($msg.type) {
        'brightness' { Set-Brightness ([int]$msg.value) }
        'volume'     { try { [Notch2.Audio]::SetVolume([int]$msg.value); if ([Notch2.Audio]::GetMute()) { [Notch2.Audio]::SetMute($false) } } catch { Write-NotchLog "Volume: $_" }; Request-DockStatusSafe }
        'mute'       { try { [Notch2.Audio]::SetMute([bool]$msg.on) } catch { Write-NotchLog "Mudo: $_" }; Send-Controls }
        'radio' {
            $r = if ($script:radios) { $script:radios[$(if ($msg.kind -eq 'bluetooth') { 'Bluetooth' } else { 'WiFi' })] }
            if ($r) {
                $state = if ($msg.on) { [Windows.Devices.Radios.RadioState]::On } else { [Windows.Devices.Radios.RadioState]::Off }
                try { [void]$r.SetStateAsync($state) } catch { Write-NotchLog "Rádio $($msg.kind): $_" }
                $deviceSoon.Stop(); $deviceSoon.Start()
            }
        }
        'gameMode' {
            if (Test-Running $script:gameProc) { return }
            $script:gameProc = Start-NoteScript $(if ($msg.on) { 'modo-jogo.ps1' } else { 'modo-normal.ps1' })
            Send-Controls
        }
        'powerMode' {
            $mode = [string]$msg.mode
            if (-not $POWER_MODES.Contains($mode)) { return }
            try { [void][Notch2.Power]::PowerSetActiveOverlayScheme($POWER_MODES[$mode]) } catch { Write-NotchLog "Modo de energia: $_" }
            Send-Controls
        }
        'avell' {
            if (-not $HAS_AVELL -or (Test-Running $script:avellProc) -or $msg.mode -notin @('Office', 'Balance', 'Turbo')) { return }
            $script:avellProc = Start-NoteScript 'avell-modo.ps1' @('-Modo', $msg.mode)
            Send-Controls
        }
        'kbLayout' {
            # Só um layout que está instalado (id conferido na lista)
            $id = [string]$msg.id
            $layout = [Notch2.KeyboardLayouts]::List() | Where-Object { ('{0:X}' -f $_) -eq $id } | Select-Object -First 1
            if ($null -ne $layout) { [void][Notch2.KeyboardLayouts]::Switch($layout); $deviceSoon.Stop(); $deviceSoon.Start(); Request-DockStatusSafe }
        }
        'launch' {
            if ($msg.target -eq 'lock') { Start-Process rundll32.exe 'user32.dll,LockWorkStation'; return }
            if ($POWER_ACTIONS -contains [string]$msg.target) { [void](Invoke-PowerAction ([string]$msg.target)); return }
            $target = $LAUNCH[[string]$msg.target]
            if ($target) {
                try { Start-Process $target } catch {
                    Write-NotchLog "Abrir $($msg.target): $_"
                    if ($msg.target -eq 'terminal') { try { Start-Process powershell.exe } catch { Write-NotchLog "Abrir powershell: $_" } }
                }
            }
        }
    }
}

# CPU e RAM para o chip do notch fechado (a cada 3 s; só se o item "sistema" estiver ligado)
$miniSystemTimer = New-Object System.Windows.Threading.DispatcherTimer
$miniSystemTimer.Interval = [TimeSpan]::FromSeconds(3)
function Send-MiniSystem {
    try {
        $mem = [Notch2.Sys]::Memory()
        Send-ToUi @{ type = 'miniSystem'; cpu = [Notch2.Sys]::CpuPercent(); ram = [math]::Round(100 * $mem[0] / $mem[1]) }
    } catch { Write-NotchLog "Mini sistema: $_" }
}
$miniSystemTimer.Add_Tick({ Send-MiniSystem })
