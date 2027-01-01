# Usa:       Send-ToUi (window.ps1); Wait-WinRt (media.ps1); Get-NetLinks (network.ps1); Update-StartApps, $script:startAppIds e Invoke-AppsAction (apps.ps1); $BUTTON_TARGETS e $script:notchSettings.botoes (settings-extra.ps1, settings.ps1); Write-NotchLog, $DATA, $ROOT, $PS51, $CONHOST (notch2.ps1)
# Expõe:     Notch2.Audio, Notch2.Sys, Notch2.KeyboardLayouts, Notch2.Power, $LAUNCH (wifi, bluetooth e docker acrescentam chaves depois), Invoke-ButtonApp, $script:BUTTON_APP_LAUNCHER, $POWER_ACTIONS, Get-PowerCommand, Invoke-PowerAction, Invoke-VolumeStep, $VOLUME_STEP_POINTS, $VOLUME_STEP_MAX, $script:POWER_RUNNER, $script:SLEEP_RUNNER, $script:HIBERNATE_RUNNER, $script:SCREEN_OFF_RUNNER, Get-PowerCaps, Test-PowerHibernate, $GAME_FLAG, $HAS_AVELL, $SCRIPTS,
#            Initialize-Radios, Update-Gpu, Find-NvmlPath, Test-NvmlSignature, Test-GpuPresent, Send-Controls, Send-System, Send-MiniSystem, Send-MiniPower, $MINI_POWER_EVERY_S, $script:MINI_POWER_READER, $script:radios, $script:gpu, $script:nvmlState, $script:gpuPresent, $script:cable, $deviceTimer, $miniSystemTimer, $miniPowerTimer
# Mensagens: deviceWatch, brightness, volume, volumeStep (roda do mouse no notch; responde keyOsd com source 'wheel'), mute, radio, gameMode, avell, powerMode, launch, kbLayout; miniPower (H->U, bateria do notch fechado); launchResult (H->U, app escolhido de um botão que não abriu)
# ---------- CONTROLES DO NOTE E SISTEMA ----------
# Só lê enquanto a aba "Note" está na tela (mensagem deviceWatch); fechado não custa nada
# Volume (Core Audio), CPU (GetSystemTimes), RAM (GlobalMemoryStatusEx) e bateria (GetSystemPowerStatus): chamadas diretas, sem WMI
if ($script:csBundled -notcontains 'system.cs') { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'system.cs'))) }
# GPU NVIDIA pelo nvml.dll do driver, sem abrir processo (gpu.cs); se não compilar, a leitura volta ao nvidia-smi
if ($script:csBundled -notcontains 'gpu.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'gpu.cs'))) } catch { Write-NotchLog "GPU (compilar): $_" } }

$SCRIPTS      = Join-Path (Split-Path $ROOT -Parent) 'scripts'   # scripts do note (modo Avell, Modo Jogo)
$GAME_FLAG    = Join-Path $DATA 'modo-jogo.ativo'                # existe enquanto o Modo Jogo está ativo
$AVELL_FILE   = Join-Path $DATA 'avell-modo.txt'                 # último modo aplicado pelo avell-modo.ps1
$DEVICE_MS    = 2000                                             # leitura com a aba "Note" na tela
$SLOW_EVERY   = 3                                                # brilho e nome do Wi-Fi: a cada 3 leituras (são mais lentos)
$NVIDIA_SMI   = (Get-Command nvidia-smi -ErrorAction SilentlyContinue).Source

# O notch mostra só o que existe na máquina: Avell (app Avell Custom Control instalado) e GPU NVIDIA (nvidia-smi ou nvml.dll válido: Test-GpuPresent)
$HAS_AVELL = Test-Path (Join-Path $env:LOCALAPPDATA 'Packages\ControlCenter3_h329z55cwnj8g')

# Modo de energia do Windows (Configurações -> Energia): o mesmo controle em qualquer note; aparece no lugar dos modos da Avell
Add-Type -Namespace Notch2 -Name Power -MemberDefinition @'
[DllImport("powrprof.dll")] public static extern uint PowerGetEffectiveOverlayScheme(out Guid scheme);
[DllImport("powrprof.dll")] public static extern uint PowerSetActiveOverlayScheme(Guid scheme);
[DllImport("powrprof.dll")] [return: MarshalAs(UnmanagedType.U1)] public static extern bool GetPwrCapabilities(byte[] caps);
[DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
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
    account  = 'ms-settings:yourinfo'   # "Sua conta" do menu do usuário (aba Apps)
    devmgmt  = 'devmgmt.msc'
    terminal = 'wt.exe'   # sem o Windows Terminal, abre o powershell.exe (mensagem launch)
}

# ---------- ENERGIA (menu do ⊞ do dock) ----------
# A interface só manda o nome da ação (e já confirmou com o usuário); o comando sai desta lista fixa.
$POWER_ACTIONS = 'sleep', 'hibernate', 'restart', 'shutdown', 'signout'

# Comando de cada ação: @{ File; Args } para um programa, 'suspend' para suspender (API do Windows); outra coisa = $null
# restart e shutdown sem /f: os apps com documento aberto ainda podem avisar. shutdown completo (sem /hybrid)
function Get-PowerCommand([string]$action) {
    switch -CaseSensitive ($action) {
        'sleep'     { 'suspend' }
        'hibernate' { 'hibernate' }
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
# Capacidades de energia da máquina (GetPwrCapabilities, SYSTEM_POWER_CAPABILITIES de 76 bytes; offsets do winnt.h: SystemS3 = 5, SystemS4 = 6, HiberFilePresent = 8, AoAc = 20)
# Lê uma vez e guarda: @{ s3; s4; hiberFile; aoac } (booleanos) ou $null se a leitura falhar. O leitor é trocável nos testes
$script:POWER_CAPS_READER = {
    $buf = New-Object byte[] 76
    if (-not [Notch2.Power]::GetPwrCapabilities($buf)) { return $null }
    @{ s3 = ($buf[5] -ne 0); s4 = ($buf[6] -ne 0); hiberFile = ($buf[8] -ne 0); aoac = ($buf[20] -ne 0) }
}
$script:powerCaps = $null
$script:powerCapsRead = $false
function Get-PowerCaps {
    if (-not $script:powerCapsRead) {
        $script:powerCapsRead = $true
        try { $script:powerCaps = & $script:POWER_CAPS_READER } catch { $script:powerCaps = $null; Write-NotchLog "Energia (capacidades): $_" }
        if ($script:powerCaps) {
            $c = $script:powerCaps
            Write-NotchLog ('Energia: S3={0} S0={1} S4={2}' -f $(if ($c.s3) { 's' } else { 'n' }), $(if ($c.aoac) { 's' } else { 'n' }), $(if ($c.s4 -and $c.hiberFile) { 's' } else { 'n' }))
        }
    }
    $script:powerCaps
}
# Hibernar existe nesta máquina? (S4 e arquivo de hibernação; sem leitura = não)
function Test-PowerHibernate { $c = Get-PowerCaps; [bool]($c -and $c.s4 -and $c.hiberFile) }

# Apaga a tela do notch (WM_SYSCOMMAND, SC_MONITORPOWER, 2 = desligar); no Modern Standby o Windows entra em espera sozinho. Nunca HWND_BROADCAST (pode travar)
$script:SCREEN_OFF_RUNNER = {
    if ($script:hwnd -eq [IntPtr]::Zero) { throw 'sem janela' }
    [void][Notch2.Power]::SendMessage($script:hwnd, 0x0112, [IntPtr]0xF170, [IntPtr]2)
}
# Hibernar pela API; devolve falso se o Windows recusou
$script:HIBERNATE_RUNNER = {
    Add-Type -AssemblyName System.Windows.Forms
    [bool][System.Windows.Forms.Application]::SetSuspendState([System.Windows.Forms.PowerState]::Hibernate, $false, $false)
}
# Suspender: com S3, pela API (nunca rundll32 powrprof.dll,SetSuspendState: hiberna quando a hibernação está ligada), e se ela recusar apaga a tela;
# só com Modern Standby (AoAc, sem S3) a API não serve: apaga a tela. Devolve verdadeiro se pediu
$script:SLEEP_RUNNER = {
    $c = Get-PowerCaps
    if ($c -and $c.aoac -and -not $c.s3) { Write-NotchLog 'Energia: sleep pela tela apagada (Modern Standby)'; & $script:SCREEN_OFF_RUNNER; return $true }
    Add-Type -AssemblyName System.Windows.Forms
    $ok = [bool][System.Windows.Forms.Application]::SetSuspendState([System.Windows.Forms.PowerState]::Suspend, $false, $false)
    if (-not $ok) { Write-NotchLog 'Energia: SetSuspendState recusou, sleep pela tela apagada'; & $script:SCREEN_OFF_RUNNER }
    $true
}

function Invoke-PowerAction([string]$action, [string]$from = 'menu') {   # $from só vai para o log: menu (⊞ do dock) ou celular (remote.ps1, depois da contagem de 15 s)
    $cmd = Get-PowerCommand $action
    if ($null -eq $cmd) { return $false }
    if ($action -ceq 'hibernate' -and -not (Test-PowerHibernate)) { Write-NotchLog "Energia: hibernate recusada ($from): sem a capacidade"; return $false }
    Write-NotchLog "Energia: $action ($from)"
    try {
        $done = $true
        if ($cmd -is [string]) { $done = if ($cmd -ceq 'hibernate') { & $script:HIBERNATE_RUNNER } else { & $script:SLEEP_RUNNER } } else { & $script:POWER_RUNNER $cmd.File $cmd.Args }
        if ($done -is [bool] -and -not $done) { Write-NotchLog "Energia: $action recusada pelo Windows"; return $false }   # gravadores dos testes não devolvem nada: contam como feito
        $true
    } catch { Write-NotchLog "Energia $action : $_"; $false }
}
if ($HAS_AVELL) { $LAUNCH.avell = 'shell:AppsFolder\ControlCenter3_h329z55cwnj8g!App' }

$script:radios     = $null   # Kind ('WiFi'/'Bluetooth') -> rádio do Windows
$script:brightness = $null
$script:wifiName   = $null
$script:cable      = $null   # cabo de rede (Get-NetLinks), lido junto com o brilho
$script:gpu        = $null   # última leitura da GPU (NVML ou nvidia-smi)
$script:nvmlState  = $null   # $null = ainda não escolheu; 'on' = lê pelo NVML; 'off' = reserva (nvidia-smi)
$script:gpuPresent = $null   # $null = ainda não conferiu; $true/$false = há GPU NVIDIA para ler (Test-GpuPresent)
$script:gpuProc    = $null   # nvidia-smi rodando (lido na próxima volta, sem travar a janela)
$script:avellProc  = $null   # avell-modo.ps1 rodando
$script:gameProc   = $null   # modo-jogo.ps1 / modo-normal.ps1 rodando
$script:deviceTick = 0

$script:radiosTries = 0   # tentativas de achar os rádios (a espera do WinRT pode estourar logo depois do boot)

# Sem rádio achado tenta de novo nas próximas aberturas, até 3 vezes (PC sem Wi-Fi nem Bluetooth não espera para sempre)
function Initialize-Radios {
    if ($null -ne $script:radios -and ($script:radios.Count -gt 0 -or $script:radiosTries -ge 3)) { return }
    $script:radiosTries++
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

# nvml.dll do driver NVIDIA: System32 primeiro, depois a pasta do nvidia-smi antigo
function Find-NvmlPath {
    $dirs = @((Join-Path $env:SystemRoot 'System32'), (Join-Path $env:ProgramFiles 'NVIDIA Corporation\NVSMI'))
    foreach ($d in $dirs) { $f = Join-Path $d 'nvml.dll'; if (Test-Path -LiteralPath $f) { return $f } }
    $null
}

# Só carrega o nvml.dll se a assinatura for válida e for da NVIDIA: assinada por ela mesma ou pelo catálogo do driver
# (Microsoft Windows Hardware Compatibility Publisher) com o arquivo dizendo que é da NVIDIA
function Test-NvmlSignature([string]$path) {
    try {
        $sig = Get-AuthenticodeSignature -LiteralPath $path
        if ($sig.Status -ne 'Valid' -or -not $sig.SignerCertificate) { return $false }
        $subject = [string]$sig.SignerCertificate.Subject
        if ($subject -match 'NVIDIA') { return $true }
        if ($subject -match 'Microsoft Windows Hardware Compatibility Publisher') { return ([string](Get-Item -LiteralPath $path).VersionInfo.CompanyName -match 'NVIDIA') }
        $false
    } catch { $false }
}

# Esta máquina tem GPU NVIDIA para ler? Sim com nvidia-smi achado, ou com o leitor NVML compilado e um nvml.dll válido da NVIDIA
# (a leitura pelo NVML não precisa do nvidia-smi). Calcula uma vez e guarda: a conferência da assinatura não roda a cada mensagem
function Test-GpuPresent {
    if ($null -eq $script:gpuPresent) {
        $found = [bool]$NVIDIA_SMI
        if (-not $found -and ('Notch2.Gpu.Nvml' -as [type])) {
            try { $path = Find-NvmlPath; $found = [bool]($path -and (Test-NvmlSignature $path)) } catch { $found = $false }
        }
        $script:gpuPresent = $found
    }
    $script:gpuPresent
}

# Escolhe uma vez como ler a GPU: 'on' = NVML (sem processo), 'off' = nvidia-smi como antes. Cada motivo de reserva vai para o log
function Initialize-Nvml {
    $script:nvmlState = 'off'
    if (-not ('Notch2.Gpu.Nvml' -as [type])) { Write-NotchLog 'GPU: leitor NVML não compilou, uso o nvidia-smi'; return }
    $path = Find-NvmlPath
    if (-not $path) { return }   # sem driver NVIDIA: nada a logar (o nvidia-smi também não existe)
    if (-not (Test-NvmlSignature $path)) { Write-NotchLog 'GPU: nvml.dll sem assinatura da NVIDIA, uso o nvidia-smi'; return }
    try {
        if ([Notch2.Gpu.Nvml]::Load($path)) { $script:nvmlState = 'on'; Write-NotchLog 'GPU: lendo pelo NVML (sem processo)' }
        else { Write-NotchLog "GPU: NVML não carregou ($([Notch2.Gpu.Nvml]::LastError)), uso o nvidia-smi" }
    } catch { Write-NotchLog "GPU: NVML ($_), uso o nvidia-smi" }
}

# GPU pelo NVML: pega a leitura pronta (feita em segundo plano) e dispara a próxima. Devolve $false se o NVML falhou de vez
function Update-GpuNvml {
    $nvml = [Notch2.Gpu.Nvml]
    if ($nvml::Busy) { return $true }
    $v = $nvml::Take()
    if ($v) { $script:gpu = @{ use = [int]$v[0]; temp = [int]$v[1]; memUsed = [int]$v[2]; memTotal = [int]$v[3] } }
    if ($nvml::Failures -ge $nvml::FailLimit) {
        Write-NotchLog "GPU: NVML falhou $($nvml::Failures) vezes ($($nvml::LastError)), volto ao nvidia-smi"
        $script:nvmlState = 'off'; $script:gpu = $null; $nvml::Unload()
        return $false
    }
    [void]$nvml::Start()
    $true
}

# GPU NVIDIA: NVML quando dá; senão (sem NVML, sem assinatura ou com erro) o nvidia-smi como antes
function Update-Gpu {
    if ($null -eq $script:nvmlState) { Initialize-Nvml }
    if ($script:nvmlState -eq 'on') { if (Update-GpuNvml) { return } }
    Update-GpuSmi
}

# GPU pelo nvidia-smi: lê a saída do anterior (se terminou) e dispara o próximo
function Update-GpuSmi {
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
        hasGpu   = (Test-GpuPresent)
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
    # CPU, RAM e bateria vão na hora (a 1ª leitura da CPU é a média desde a última vez); o resto (rádios, brilho, netsh) demora
    Send-System
    Initialize-Radios
    Update-Gpu
    # 1ª leitura da GPU: espera a leitura (NVML ou nvidia-smi, ~80 ms) para não mostrar "n/d" ao abrir
    if (-not $script:gpu -and $script:nvmlState -eq 'on') { [void][Notch2.Gpu.Nvml]::Wait(400); Update-Gpu }
    elseif (-not $script:gpu -and $script:gpuProc) { [void]$script:gpuProc.WaitForExit(400); Update-Gpu }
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

# Central › App de cada botão: abre o app que o Gustavo escolheu para Config., Tarefas ou Captura ($script:notchSettings.botoes, settings-extra.ps1).
# Devolve $true quando o app abriu (o padrão do $LAUNCH não roda). Sem escolha devolve $false sem avisar nada. Com escolha que não abriu
# (app sumiu do Menu Iniciar ou erro ao abrir) avisa a interface (launchResult) e devolve $false: quem chamou abre o padrão
$script:BUTTON_APP_LAUNCHER = { param($id) Invoke-AppsAction ([pscustomobject]@{ type = 'appLaunch'; id = $id }) }   # os testes trocam por um gravador
function Invoke-ButtonApp([string]$target) {
    if ($BUTTON_TARGETS -cnotcontains $target) { return $false }
    $choice = $null
    if ($script:notchSettings -and $script:notchSettings.botoes) { $choice = $script:notchSettings.botoes[$target] }
    if ($null -eq $choice) { return $false }
    $id = [string]$choice.id
    $reason = 'missing'
    try { Update-StartApps } catch { Write-NotchLog "Abrir $target (lista do Iniciar): $_" }
    if ($script:startAppIds -and $script:startAppIds.ContainsKey($id)) {
        $reason = 'failed'
        try { & $script:BUTTON_APP_LAUNCHER $id; return $true } catch { Write-NotchLog "Abrir $target ($($choice.nome)): $_" }
    }
    Send-ToUi @{ type = 'launchResult'; target = $target; ok = $false; reason = $reason; app = [string]$choice.nome; fallback = $true }
    $false
}

# Ações dos controles (valores conferidos aqui; a interface não manda comando livre)
# Roda do mouse em cima do notch: soma passos ao volume de agora e conta o resultado lido de volta (barra do notch).
# $steps: inteiro de -5 a 5, sem zero; qualquer outra coisa é ignorada. Sem Send-Controls: um giro longo manda até 20 mensagens por segundo
$VOLUME_STEP_POINTS = 2   # pontos de volume por passo (igual às teclas de volume)
$VOLUME_STEP_MAX = 5      # teto de passos por mensagem
function Invoke-VolumeStep($steps) {
    if ($steps -isnot [int] -or $steps -eq 0 -or $steps -gt $VOLUME_STEP_MAX -or $steps -lt -$VOLUME_STEP_MAX) { return }
    try {
        $target = [math]::Max(0, [math]::Min(100, [Notch2.Audio]::GetVolume() + $steps * $VOLUME_STEP_POINTS))
        [Notch2.Audio]::SetVolume($target)
        if ([Notch2.Audio]::GetMute()) { [Notch2.Audio]::SetMute($false) }
        $value = [Notch2.Audio]::GetVolume()
        $muted = [Notch2.Audio]::GetMute()
    } catch { Write-NotchLog "Volume (roda): $_"; return }
    Send-ToUi @{ type = 'keyOsd'; kind = 'volume'; value = $value; muted = $muted; source = 'wheel' }
    Request-DockStatusSafe
}

function Invoke-DeviceAction($msg) {
    switch ($msg.type) {
        'brightness' { Set-Brightness ([int]$msg.value) }
        'volume'     { try { [Notch2.Audio]::SetVolume([int]$msg.value); if ([Notch2.Audio]::GetMute()) { [Notch2.Audio]::SetMute($false) } } catch { Write-NotchLog "Volume: $_" }; Request-DockStatusSafe }
        'volumeStep' { Invoke-VolumeStep $msg.steps }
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
            if ($msg.on -and -not (Test-Capability 'gameMode')) { return }   # pacote Jogos desligado (ou sem o script): não liga. Sair (on = $false) sempre vale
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
            if (Invoke-ButtonApp ([string]$msg.target)) { return }   # app escolhido para Config., Tarefas ou Captura (sem escolha, ou se não abriu, segue para o padrão abaixo)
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
# Só manda se CPU ou RAM mudou pelo menos 1 ponto desde o último envio (a interface guarda o último valor), mais um reenvio a cada 30 s
# para quem abriu depois (a interface recarregou). Sem mudança nada vai para a interface nem para o espelho do celular
$MINI_SYSTEM_RESEND_S = 30
$script:miniSystemLast = $null
$script:miniSystemAt = [DateTime]::MinValue
function Test-MiniSystemChanged($cpu, $ram) {
    $last = $script:miniSystemLast
    if ($null -eq $last) { return $true }
    if (([DateTime]::UtcNow - $script:miniSystemAt).TotalSeconds -ge $MINI_SYSTEM_RESEND_S) { return $true }
    ([math]::Abs([double]$cpu - [double]$last.cpu) -ge 1) -or ([math]::Abs([double]$ram - [double]$last.ram) -ge 1)
}
function Send-MiniSystem {
    try {
        $mem = [Notch2.Sys]::Memory()
        $cpu = [Notch2.Sys]::CpuPercent()
        $ram = [math]::Round(100 * $mem[0] / $mem[1])
        if (-not (Test-MiniSystemChanged $cpu $ram)) { return }
        $script:miniSystemLast = @{ cpu = $cpu; ram = $ram }
        $script:miniSystemAt = [DateTime]::UtcNow
        Send-ToUi @{ type = 'miniSystem'; cpu = $cpu; ram = $ram }
    } catch { Write-NotchLog "Mini sistema: $_" }
}
$miniSystemTimer.Add_Tick({ Send-MiniSystem })

# Bateria para o chip do notch fechado e os segundos do relógio (a cada 30 s; só se Test-MiniPowerNeeded, settings.ps1). Só manda com bateria (pct <= 100); desktop não manda nada
$MINI_POWER_EVERY_S = 30
$script:MINI_POWER_READER = { $p = [Notch2.Sys]::Power(); @{ pct = [int]$p[0]; plugged = ([int]$p[1] -eq 1); charging = ([int]$p[2] -eq 1) } }   # os testes trocam por um leitor falso
$miniPowerTimer = New-Object System.Windows.Threading.DispatcherTimer
$miniPowerTimer.Interval = [TimeSpan]::FromSeconds($MINI_POWER_EVERY_S)
function Send-MiniPower {
    try {
        $power = & $script:MINI_POWER_READER
        if ($null -eq $power -or [int]$power.pct -gt 100) { return }   # 255 = sem bateria
        Send-ToUi @{ type = 'miniPower'; pct = [int]$power.pct; plugged = [bool]$power.plugged; charging = [bool]$power.charging }
    } catch { Write-NotchLog "Mini bateria: $_" }
}
$miniPowerTimer.Add_Tick({ Send-MiniPower })
