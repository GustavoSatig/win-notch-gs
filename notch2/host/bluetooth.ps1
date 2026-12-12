# ---------- BLUETOOTH ----------
# Tela "Bluetooth" da aba Note: aparelhos pareados (conectados ou não), tipo e bateria pelo battery.cs (só leitura de propriedades),
# rádio liga/desliga (mensagem 'radio' de sempre) e conectar/desconectar fone pelo bluetooth.cs. Só lê com a tela aberta (btWatch).
# Carregado pelo notch2.ps1 depois do battery.cs ($LAUNCH, Initialize-Radios e Send-ToUi já existem).
if ($script:csBundled -notcontains 'bluetooth.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'bluetooth.cs'))) } catch { Write-NotchLog "Bluetooth (compilar): $_" } }
$BT_MS       = 4000   # leitura com a tela aberta
$BT_AFTER_MS = 2500   # depois de conectar/desconectar: relê (o aparelho leva uns segundos)
$LAUNCH.bluetooth = 'ms-settings:bluetooth'

$script:btTask      = $null   # leitura em andamento: @{ paired; audio }
$script:btDevices   = @{}     # id -> @{ name; container; canConnect } da última lista (só eles recebem ação)
$script:btList      = @()     # última lista mandada para a interface
$script:btBusy      = @{}     # id -> 'connect' | 'disconnect' enquanto o pedido roda
$script:btActions   = @()     # pedidos em andamento: @{ id; on; task }

function Get-BluetoothRadio {
    $radio = if ($script:radios) { $script:radios['Bluetooth'] } else { $null }
    @{ available = [bool]$radio; on = [bool]($radio -and "$($radio.State)" -eq 'On') }
}

function Send-Bluetooth {
    $list = @(foreach ($d in $script:btList) { $d.busy = $(if ($script:btBusy.ContainsKey($d.id)) { $script:btBusy[$d.id] } else { $null }); $d })
    Send-ToUi @{ type = 'bluetooth'; radio = (Get-BluetoothRadio); devices = $list }
}

function Start-BluetoothRead {
    if ($script:btTask) { return }
    try {
        $script:btTask = @{ paired = [Notch2.Battery.Reader]::PairedAsync(); audio = [Notch2.Bluetooth.AudioLink]::AudioContainersAsync() }
        $btPoll.Start()
    } catch { Write-NotchLog "Bluetooth: $_" }
}

# Resultado da leitura: lista para a interface e ids conhecidos
function Complete-BluetoothRead {
    $job = $script:btTask
    $script:btTask = $null
    if ($job.paired.IsFaulted) { Write-NotchLog "Bluetooth: $($job.paired.Exception.InnerException.Message)"; return }
    $audio = if ($job.audio.IsFaulted) { $null } else { $job.audio.Result }
    $known = @{}
    $script:btList = @(foreach ($d in $job.paired.Result) {
        $canConnect = [bool]($audio -and $d.ContainerId -and $audio.Contains($d.ContainerId))
        $known[$d.Id] = @{ name = $d.Name; container = $d.ContainerId; canConnect = $canConnect }
        @{ id = $d.Id; name = $d.Name; kind = $d.Kind; connected = $d.Connected; level = $(if ($d.Level -ge 0) { $d.Level } else { $null }); le = $d.Le; canConnect = $canConnect; busy = $null }
    })
    $script:btDevices = $known
    Send-Bluetooth
}

$btPoll = New-Object System.Windows.Threading.DispatcherTimer
$btPoll.Interval = [TimeSpan]::FromMilliseconds(250)
$btPoll.Add_Tick({
    try {
        # Pedidos de conectar/desconectar que terminaram
        $pending = @()
        foreach ($a in $script:btActions) {
            if (-not $a.task.IsCompleted) { $pending += $a; continue }
            $script:btBusy.Remove($a.id)
            $accepted = if ($a.task.IsFaulted) { 0 } else { $a.task.Result }
            if ($accepted -le 0) { Write-NotchLog "Bluetooth: o driver não aceitou $(if ($a.on) { 'conectar' } else { 'desconectar' }) $($script:btDevices[$a.id].name)" }
            $btSoon.Stop(); $btSoon.Start()
        }
        $script:btActions = $pending
        $job = $script:btTask
        if ($job -and $job.paired.IsCompleted -and $job.audio.IsCompleted) { Complete-BluetoothRead }
        if (-not $script:btTask -and -not $script:btActions.Count) { $btPoll.Stop() }
    } catch { $btPoll.Stop(); Write-NotchLog "Bluetooth: $_" }
})

$btTimer = New-Object System.Windows.Threading.DispatcherTimer
$btTimer.Interval = [TimeSpan]::FromMilliseconds($BT_MS)
$btTimer.Add_Tick({ Start-BluetoothRead })

# Pouco depois de uma ação: relê
$btSoon = New-Object System.Windows.Threading.DispatcherTimer
$btSoon.Interval = [TimeSpan]::FromMilliseconds($BT_AFTER_MS)
$btSoon.Add_Tick({ $btSoon.Stop(); Start-BluetoothRead })

function Set-BluetoothWatch([bool]$on) {
    if (-not $on) { $btTimer.Stop(); $btSoon.Stop(); Stop-BluetoothPair; return }   # tela fechada: a busca e o pareamento (bluetooth-pair.ps1) param junto
    Initialize-Radios
    if ($script:btList.Count) { Send-Bluetooth }   # mostra a última lista enquanto lê de novo
    Start-BluetoothRead
    $btTimer.Start()
}

# Conectar/desconectar: só aparelho de som da última lista e com o rádio ligado; os outros abrem as Configurações
function Set-BluetoothLink([string]$id, [bool]$on) {
    $entry = $script:btDevices[$id]
    if (-not $entry -or $script:btBusy.ContainsKey($id) -or -not (Get-BluetoothRadio).on) { return }
    if (-not $entry.canConnect) { try { Start-Process $LAUNCH.bluetooth } catch { Write-NotchLog "Bluetooth (Configurações): $_" }; return }
    try {
        $script:btActions += @{ id = $id; on = $on; task = [Notch2.Bluetooth.AudioLink]::SetAsync($entry.container, $on) }
        $script:btBusy[$id] = $(if ($on) { 'connect' } else { 'disconnect' })
        $btPoll.Start()
    } catch { Write-NotchLog "Bluetooth ($($entry.name)): $_" }
    Send-Bluetooth
}

function Invoke-BluetoothAction($msg) {
    switch ($msg.type) {
        'btWatch' { Set-BluetoothWatch ([bool]$msg.on) }
        'btLink'  { Set-BluetoothLink ([string]$msg.id) ([bool]$msg.on) }
    }
}

function Stop-BluetoothWatch { $btTimer.Stop(); $btSoon.Stop(); $btPoll.Stop(); Stop-BluetoothPair }
