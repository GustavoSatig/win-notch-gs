# Usa:       Send-ToUi (window.ps1); Write-NotchLog (notch2.ps1); $asTaskMethod (media.ps1); Notch2.Quick.Airplane e Notch2.Quick.Display (quick-settings.cs)
# Expõe:     Get-QuickState, Send-Quick, Set-QuickWatch, Invoke-QuickAction, Stop-QuickSettings, $script:QUICK_RUNNERS, $QUICK_DISPLAY_MODES,
#            ConvertTo-HotspotCapabilityReason, ConvertTo-HotspotFailure, Read-HotspotManager
# Mensagens: quickWatch, quickAction, hotspotPassword (para a interface: quick, hotspotPassword)
# ---------- CONFIGURAÇÕES RÁPIDAS (modo avião, hotspot, projetar a tela) ----------
# Fileira da aba Note. Só lê com a aba na tela (quickWatch), a cada 3 s, e só manda quando algo mudou.
# Avião e Projetar vêm do quick-settings.cs; o hotspot é do WinRT (NetworkOperatorTetheringManager).
# As ações rodam em tarefas (a janela não trava) e são acompanhadas por um timer; um pedido de cada tipo por vez.
# A senha do hotspot nunca entra no estado nem no log: só sai quando a interface pede (hotspotPassword) e não fica guardada aqui.
if ($script:csBundled -notcontains 'quick-settings.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'quick-settings.cs'))) } catch { Write-NotchLog "Configurações rápidas (compilar): $_" } }
$QUICK_MS         = 3000    # leitura com a aba "Note" na tela
$QUICK_POLL_MS    = 250     # confere se as ações terminaram
$QUICK_AFTER_MS   = 1200    # depois de uma ação: relê (o Windows leva um instante para refletir)
$HOTSPOT_FAIL_MS  = 12000   # quanto tempo a interface mostra o motivo da última falha do hotspot
$QUICK_TIMEOUT_MS = @{ airplane = 15000; display = 20000; hotspot = 30000 }   # passou disto, o pedido deixa de ser esperado
$QUICK_DISPLAY_MODES = 'internal', 'clone', 'extend', 'external'               # Só esta tela, Duplicar, Estender, Só a segunda

$script:quickJobs      = @{}     # 'airplane' | 'hotspot' | 'display' -> @{ task; value; at } enquanto o pedido roda
$script:hotspotFailure = $null   # @{ reason; at } última falha de ligar/desligar
$script:hotspotManager = $null   # último gerenciador visto (sem internet ainda dá para desligar uma zona ligada)
$script:quickWinRt     = $false
$script:quickWatching  = $false
$script:quickSig       = ''      # JSON do último estado mandado (só manda de novo se mudou)

# Quem faz o trabalho de verdade (os testes trocam por gravadores: nunca ligar avião, hotspot nem trocar a projeção de mentira)
# airplane/display/hotspot devolvem uma Task; password devolve o texto da senha ou $null
$script:QUICK_RUNNERS = @{
    airplane = { param([bool]$on) [Notch2.Quick.Airplane]::SetAsync($on) }
    display  = { param([string]$mode) [Notch2.Quick.Display]::ApplyAsync($mode) }
    hotspot  = { param([bool]$on) Start-HotspotChange $on }
    password = { Get-HotspotPassphrase }
}

# ----- funções puras -----

# Capacidade de compartilhar (TetheringCapability do Windows) -> motivo para a interface; $null = pode usar
function ConvertTo-HotspotCapabilityReason([string]$capability) {
    if ($capability -ceq 'Enabled') { return $null }
    if ($capability -ceq 'DisabledByGroupPolicy' -or $capability -ceq 'DisabledByOperator' -or $capability -ceq 'DisabledBySku') { return 'policy' }
    'hardware'   # limite do aparelho, recurso de sistema, app necessário ausente ou causa desconhecida
}

# Resultado de ligar/desligar (TetheringOperationStatus) -> motivo; $null = deu certo
function ConvertTo-HotspotFailure([string]$status) {
    if ($status -ceq 'Success') { return $null }
    if ($status -ceq 'WiFiDeviceOff') { return 'wifiOff' }
    if ($status -ceq 'NetworkLimitedConnectivity') { return 'noInternet' }
    'failed'
}

# Estado de um gerenciador de hotspot (o do Windows ou um falso dos testes): ligado, trocando, nome da rede, conectados e máximo
function Read-HotspotManager($manager) {
    $state = "$($manager.TetheringOperationalState)"
    $ssid = $null
    try { $ssid = [string]$manager.GetCurrentAccessPointConfiguration().Ssid } catch { }
    @{ on = ($state -eq 'On'); busy = ($state -eq 'InTransition'); ssid = $ssid; clients = [int]$manager.ClientCount; max = [int]$manager.MaxClientCount }
}

# ----- Windows -----

function Initialize-QuickWinRt {
    if ($script:quickWinRt) { return }
    $null = [Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType = WindowsRuntime]
    $null = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager, Windows.Networking.NetworkOperators, ContentType = WindowsRuntime]
    $script:quickWinRt = $true
}

# Gerenciador do hotspot da conexão com a internet: @{ manager; reason; fallback }
# reason = por que não dá (noInternet, policy, hardware); fallback = veio da última leitura, porque a internet caiu
function Get-HotspotManager {
    Initialize-QuickWinRt
    $tether = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]
    $connection = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()
    if (-not $connection) {
        if ($script:hotspotManager) { return @{ manager = $script:hotspotManager; reason = $null; fallback = $true } }
        return @{ manager = $null; reason = 'noInternet'; fallback = $false }
    }
    $reason = ConvertTo-HotspotCapabilityReason "$($tether::GetTetheringCapabilityFromConnectionProfile($connection))"
    if ($reason) { $script:hotspotManager = $null; return @{ manager = $null; reason = $reason; fallback = $false } }
    $script:hotspotManager = $tether::CreateFromConnectionProfile($connection)
    @{ manager = $script:hotspotManager; reason = $null; fallback = $false }
}

# Liga ou desliga o hotspot; devolve a Task do Windows (resultado com Status)
function Start-HotspotChange([bool]$on) {
    $found = Get-HotspotManager
    if (-not $found.manager) { throw "sem gerenciador do hotspot ($($found.reason))" }
    $operation = if ($on) { $found.manager.StartTetheringAsync() } else { $found.manager.StopTetheringAsync() }
    $asTaskMethod.MakeGenericMethod([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult]).Invoke($null, @($operation))
}

# Senha da rede do hotspot (só a pedido da interface; nunca vai para o log)
function Get-HotspotPassphrase {
    try {
        $found = Get-HotspotManager
        if ($found.manager) {
            $passphrase = [string]$found.manager.GetCurrentAccessPointConfiguration().Passphrase
            if ($passphrase) { return $passphrase }
        }
    } catch { Write-NotchLog 'Hotspot (senha): não deu para ler' }
    $null
}

# ----- leituras -----

# 1 = avião ligado, 0 = desligado, -1 = o Windows não respondeu (os testes trocam esta função)
function Read-AirplaneValue { [int][Notch2.Quick.Airplane]::Get() }

# Modo e quantas telas ligadas: @{ mode; available } (os testes trocam esta função)
function Read-DisplayConfig { $read = [Notch2.Quick.Display]::Read(); @{ mode = $read.Mode; available = [bool]$read.Available } }

function Get-AirplaneState {
    $value = -1
    try { $value = Read-AirplaneValue } catch { Write-NotchLog "Modo avião (ler): $_" }
    $job = $script:quickJobs['airplane']
    [ordered]@{ available = ($value -ge 0); on = $(if ($job) { [bool]$job.value } else { $value -eq 1 }) }
}

function Get-DisplayState {
    $mode = $null
    $available = $false
    try { $read = Read-DisplayConfig; $mode = $read.mode; $available = $read.available } catch { Write-NotchLog "Projetar (ler): $_" }
    [ordered]@{ available = $available; mode = $mode; busy = [bool]$script:quickJobs['display'] }
}

function Get-HotspotState {
    $state = [ordered]@{ available = $false; on = $false; busy = $false; reason = $null; ssid = $null; clients = 0; max = 0 }
    try {
        $found = Get-HotspotManager
        if ($found.reason) { $state.reason = $found.reason }
        if ($found.manager) {
            $read = Read-HotspotManager $found.manager
            if ($found.fallback -and -not $read.on) { $state.reason = 'noInternet' }   # sem internet e desligada: nada a fazer
            else {
                $state.available = $true
                $state.on = $read.on; $state.busy = $read.busy; $state.ssid = $read.ssid; $state.clients = $read.clients; $state.max = $read.max
            }
        }
    } catch { $script:hotspotManager = $null; Write-NotchLog "Hotspot (ler): $_"; $state.reason = 'failed' }
    $job = $script:quickJobs['hotspot']
    if ($job) { $state.on = [bool]$job.value; $state.busy = $true }
    $failure = $script:hotspotFailure
    if ($failure -and -not $job -and -not $state.reason -and -not $state.on -and (([DateTime]::UtcNow - $failure.at).TotalMilliseconds -lt $HOTSPOT_FAIL_MS)) { $state.reason = $failure.reason }
    $state
}

function Get-QuickState {
    [ordered]@{ type = 'quick'; airplane = (Get-AirplaneState); hotspot = (Get-HotspotState); display = (Get-DisplayState) }
}

# Só manda quando mudou (ou com -Force)
function Send-Quick([switch]$Force) {
    $state = Get-QuickState
    $json = ConvertTo-Json -InputObject $state -Compress -Depth 5
    if (-not $Force -and $json -ceq $script:quickSig) { return }
    $script:quickSig = $json
    Send-ToUi $state
}

# ----- ações -----

# Pedidos que terminaram (ou passaram do tempo): registra o que deu errado e relê
function Complete-QuickJobs {
    $finished = $false
    foreach ($name in @($script:quickJobs.Keys)) {
        $job = $script:quickJobs[$name]
        $late = (([DateTime]::UtcNow - $job.at).TotalMilliseconds -gt $QUICK_TIMEOUT_MS[$name])
        if (-not $job.task.IsCompleted -and -not $late) { continue }
        $script:quickJobs.Remove($name)
        $finished = $true
        $failed = $null   # código/motivo da falha; $null = deu certo
        if (-not $job.task.IsCompleted) { $failed = 'passou do tempo' }
        elseif ($job.task.IsFaulted) { $failed = $job.task.Exception.GetBaseException().Message }
        elseif ($name -eq 'hotspot') {
            $status = "$($job.task.Result.Status)"
            $reason = ConvertTo-HotspotFailure $status
            if ($reason) { $script:hotspotFailure = @{ reason = $reason; at = [DateTime]::UtcNow }; $failed = $status } else { $script:hotspotFailure = $null }
        }
        elseif ([int]$job.task.Result -ne 0) { $failed = "código $([int]$job.task.Result)" }
        if ($failed) {
            if ($name -eq 'hotspot' -and -not $script:hotspotFailure) { $script:hotspotFailure = @{ reason = 'failed'; at = [DateTime]::UtcNow } }
            Write-NotchLog "Configurações rápidas ($name): $failed"
        }
        $quickSoon.Stop(); $quickSoon.Start()
    }
    if ($finished -and $script:quickWatching) { Send-Quick -Force }
    if (-not $script:quickJobs.Count) { $quickPoll.Stop() }
}

# quickAction: { action: 'airplane', on } | { action: 'hotspot', on } | { action: 'display', mode }
function Invoke-QuickChange($msg) {
    $action = [string]$msg.action
    if ($script:quickJobs.ContainsKey($action)) { return }   # um pedido de cada tipo por vez
    $value = $null
    switch -CaseSensitive ($action) {
        'airplane' { if ($msg.on -isnot [bool]) { return }; $value = [bool]$msg.on }
        'hotspot'  { if ($msg.on -isnot [bool]) { return }; $value = [bool]$msg.on; $script:hotspotFailure = $null }
        'display' {
            $value = [string]$msg.mode
            if ($QUICK_DISPLAY_MODES -cnotcontains $value) { return }
            $now = Get-DisplayState
            if (-not $now.available -or $now.mode -ceq $value) { return }   # com uma tela só não há o que projetar
        }
        default { return }
    }
    try {
        $task = & $script:QUICK_RUNNERS[$action] $value
        $script:quickJobs[$action] = @{ task = $task; value = $value; at = [DateTime]::UtcNow }
        $quickPoll.Start()
    } catch {
        Write-NotchLog "Configurações rápidas ($action): $_"
        if ($action -eq 'hotspot') { $script:hotspotFailure = @{ reason = 'failed'; at = [DateTime]::UtcNow } }
    }
    if ($script:quickWatching) { Send-Quick -Force }
}

function Send-HotspotPassword {
    $value = $null
    try { $value = & $script:QUICK_RUNNERS['password'] } catch { Write-NotchLog 'Hotspot (senha): não deu para ler' }
    Send-ToUi @{ type = 'hotspotPassword'; value = $(if ($value) { [string]$value } else { $null }) }
}

$quickPoll = New-Object System.Windows.Threading.DispatcherTimer
$quickPoll.Interval = [TimeSpan]::FromMilliseconds($QUICK_POLL_MS)
$quickPoll.Add_Tick({ try { Complete-QuickJobs } catch { $quickPoll.Stop(); Write-NotchLog "Configurações rápidas: $_" } })

$quickTimer = New-Object System.Windows.Threading.DispatcherTimer
$quickTimer.Interval = [TimeSpan]::FromMilliseconds($QUICK_MS)
$quickTimer.Add_Tick({ try { Send-Quick } catch { Write-NotchLog "Configurações rápidas: $_" } })

# Pouco depois de uma ação: relê para a interface mostrar o estado real
$quickSoon = New-Object System.Windows.Threading.DispatcherTimer
$quickSoon.Interval = [TimeSpan]::FromMilliseconds($QUICK_AFTER_MS)
$quickSoon.Add_Tick({ $quickSoon.Stop(); try { if ($script:quickWatching) { Send-Quick } } catch { Write-NotchLog "Configurações rápidas: $_" } })

function Set-QuickWatch([bool]$on) {
    $script:quickWatching = $on
    if (-not $on) { $quickTimer.Stop(); $quickSoon.Stop(); return }
    $script:quickSig = ''
    Send-Quick -Force
    $quickTimer.Start()
}

function Invoke-QuickAction($msg) {
    switch ([string]$msg.type) {
        'quickWatch'      { Set-QuickWatch ([bool]$msg.on) }
        'quickAction'     { Invoke-QuickChange $msg }
        'hotspotPassword' { Send-HotspotPassword }
    }
}

function Stop-QuickSettings { $quickTimer.Stop(); $quickSoon.Stop(); $quickPoll.Stop() }
if ($win) { $win.Add_Closed({ try { Stop-QuickSettings } catch { } }) }
