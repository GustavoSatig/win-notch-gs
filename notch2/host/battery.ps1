# Usa:       Send-ToUi (window.ps1); Write-NotchLog (notch2.ps1); battery.cs (o bluetooth.cs, carregado depois, depende dele)
# Expõe:     Send-Battery, Start-BatteryRead, Request-Battery, $batteryTimer, $batteryPoll
# Mensagens: battery
# Na carga: liga o $batteryTimer e já dispara a primeira leitura (Start-BatteryRead)
# ---------- BATERIA DOS ACESSÓRIOS ----------
# Mouse, fone e controle sem fio (receptor USB pelo HID; Bluetooth pelo nível que o Windows guarda): lido em segundo plano (battery.cs), só leitura
if ($script:csBundled -notcontains 'battery.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'battery.cs'))) } catch { Write-NotchLog "Bateria (compilar): $_" } }
$BATTERY_EVERY_MIN = 2    # minutos entre leituras
$BATTERY_FRESH_S   = 30   # aba Note aberta: lê de novo se a última leitura tem mais que isso

$script:batteryTask    = $null
$script:batteryDevices = @()
$script:batteryAt      = [datetime]::MinValue

function Send-Battery { Send-ToUi @{ type = 'battery'; devices = @($script:batteryDevices) } }

function Start-BatteryRead {
    if ($script:batteryTask -or -not (Test-ModuleOn 'acessorios')) { return }
    try {
        $script:batteryTask = [Notch2.Battery.Reader]::ReadAsync()
        $batteryPoll.Start()
    } catch { Write-NotchLog "Bateria: $_" }
}

$batteryPoll = New-Object System.Windows.Threading.DispatcherTimer
$batteryPoll.Interval = [TimeSpan]::FromMilliseconds(300)
$batteryPoll.Add_Tick({
    $task = $script:batteryTask
    if (-not $task -or -not $task.IsCompleted) { return }
    $batteryPoll.Stop()
    $script:batteryTask = $null
    if ($task.IsFaulted) { Write-NotchLog "Bateria: $($task.Exception.InnerException.Message)"; return }
    $script:batteryAt = Get-Date
    $script:batteryDevices = @(foreach ($d in $task.Result) {
        @{ id = $d.Id; name = $d.Name; kind = $d.Kind; level = $(if ($d.Level -ge 0) { $d.Level } else { $null }); charging = $d.Charging; hasBattery = -not $d.NoBattery }
    })
    Send-Battery
})

$batteryTimer = New-Object System.Windows.Threading.DispatcherTimer
$batteryTimer.Interval = [TimeSpan]::FromMinutes($BATTERY_EVERY_MIN)
$batteryTimer.Add_Tick({ Start-BatteryRead })
$batteryTimer.Start()

# Aba Note aberta: manda o que tem e lê de novo se estiver velho
function Request-Battery {
    Send-Battery
    if (((Get-Date) - $script:batteryAt).TotalSeconds -gt $BATTERY_FRESH_S) { Start-BatteryRead }
}

Start-BatteryRead
