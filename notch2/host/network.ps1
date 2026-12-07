# Usa:       Send-ToUi (window.ps1); Initialize-Radios, $script:radios e $script:cable (device.ps1); Read-WifiProfiles, Read-WifiNearby, Resolve-WifiProfile, Test-WifiApi,
#            $script:wifiScanError e $script:wifiScanning (wifi.ps1, carregado logo depois: só em execução); Write-NotchLog (notch2.ps1)
# Expõe:     Get-NetLinks, Send-Network, Set-NetWatch, Connect-Wifi, $netTimer, $netSoon
# Mensagens: netWatch, wifiConnect (as do wifi.ps1 - wifiScan, wifiJoin, wifiForget - ficam lá)
# ---------- REDE ----------
# Tela "Rede" da aba Note: cabo, Wi-Fi, Tailscale, ping e redes Wi-Fi (só lê com a tela aberta: mensagem netWatch)
# Placas pelo .NET (NetworkInterface): o Get-NetAdapter trava por minutos nesta máquina (Hyper-V)
$NET_MS         = 3000        # leitura com a tela "Rede" aberta
$NET_LIST_EVERY = 5           # redes Wi-Fi por perto e salvas: a cada 5 leituras (15 s)
$PING_INTERNET  = '1.1.1.1'   # ping da internet (Cloudflare)
$NOT_PHYSICAL   = 'Hyper-V|Virtual|Loopback|Npcap|TAP-|VPN|WSL|Tailscale|Bluetooth|Wi-Fi Direct'

$script:netTick      = 0
$script:wifiProfiles = @()                          # nomes das redes salvas (netsh)
$script:wifiNearby   = @()                          # redes por perto: @{ ssid; signal }
$script:pingJobs     = @{ internet = $null; router = $null }   # ping em andamento: @{ ping; task }
$script:pingMs       = @{ internet = $null; router = $null }   # último resultado (ms; -1 = sem resposta)

# Estado de uma placa: conectada, IPv4, roteador, velocidade do link (Mb/s) e nome
function Get-LinkInfo($nic) {
    if (-not $nic) { return $null }
    $props = $nic.GetIPProperties()
    $ip = ($props.UnicastAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' } | Select-Object -First 1).Address
    $gw = ($props.GatewayAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' } | Select-Object -First 1).Address
    $up = "$($nic.OperationalStatus)" -eq 'Up' -and $ip -and "$ip" -notlike '169.254.*'   # 169.254 = sem endereço de verdade
    @{ connected = [bool]$up; ip = $(if ($up) { "$ip" } else { $null }); gateway = $(if ($up -and $gw) { "$gw" } else { $null }); speed = $(if ($up) { [int][math]::Round($nic.Speed / 1e6) } else { $null }); name = $nic.Description }
}

# Cabo, Wi-Fi e Tailscale (placas físicas primeiro; virtuais ficam de fora)
function Get-NetLinks {
    $all = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()
    $cable = $all | Where-Object { "$($_.NetworkInterfaceType)" -eq 'Ethernet' -and $_.Description -notmatch $NOT_PHYSICAL } |
        Sort-Object { "$($_.OperationalStatus)" -ne 'Up' } | Select-Object -First 1
    $wlan = $all | Where-Object { "$($_.NetworkInterfaceType)" -eq 'Wireless80211' -and $_.Description -notmatch $NOT_PHYSICAL } | Select-Object -First 1
    $tail = $all | Where-Object { $_.Description -match 'Tailscale' } | Select-Object -First 1
    @{ cable = (Get-LinkInfo $cable); wifi = (Get-LinkInfo $wlan); tailscale = (Get-LinkInfo $tail) }
}

# Wi-Fi conectado pelo netsh: nome, sinal (%) e faixa (2,4 / 5 / 6 GHz)
function Get-WifiDetails {
    $fields = @{}
    foreach ($line in (netsh wlan show interfaces)) {
        if ($line -match '^\s+(.+?)\s+:\s(.*)$' -and -not $fields.ContainsKey($matches[1].Trim())) { $fields[$matches[1].Trim()] = $matches[2].Trim() }
    }
    $signal = $fields.Values | Where-Object { $_ -match '^\d+%$' } | Select-Object -First 1   # "Sinal"/"Signal": acha pelo formato
    $band   = $fields.Values | Where-Object { $_ -match '^\d+(\.\d+)? GHz$' } | Select-Object -First 1
    @{ ssid = $fields['SSID']; signal = $(if ($signal) { [int]$signal.TrimEnd('%') } else { $null }); band = $band }
}

# Redes salvas no Windows: pela API (wifi.ps1); o netsh fica de reserva
function Get-WifiProfiles {
    $names = Read-WifiProfiles
    if ($null -ne $names) { return ,@($names) }
    @(netsh wlan show profiles | ForEach-Object { if ($_ -match '^\s{4}\S.*?\s+:\s(.+)$') { $matches[1].Trim() } })
}

# Redes por perto (última busca do Windows), com o melhor sinal e a segurança de cada uma; redes ocultas ficam de fora.
# Pela API (wifi.ps1); o netsh fica de reserva (sem segurança: só as salvas conectam, as novas abrem a lista do Windows)
function Get-WifiNearby {
    $found = Read-WifiNearby
    if ($null -ne $found) { return ,@($found) }
    $list = @(); $current = $null
    foreach ($line in (netsh wlan show networks mode=bssid)) {
        if ($line -match '^SSID \d+ : (.*)$') {
            $current = @{ ssid = $matches[1].Trim(); signal = 0; security = 'other'; connectable = $false; profile = $null }
            if ($current.ssid) { $list += $current }
        } elseif ($current -and $line -match ':\s(\d+)%\s*$') {
            $current.signal = [math]::Max($current.signal, [int]$matches[1])
        }
    }
    @($list | Sort-Object { -$_.signal })
}

# Ping sem travar a janela: lê o resultado do ping anterior (se terminou) e dispara o próximo
function Update-Ping($router) {
    foreach ($kind in @('internet', 'router')) {
        $job = $script:pingJobs[$kind]
        if ($job -and $job.task.IsCompleted) {
            $ms = -1
            try { $reply = $job.task.Result; if ("$($reply.Status)" -eq 'Success') { $ms = [int]$reply.RoundtripTime } } catch {}
            $script:pingMs[$kind] = $ms
            $job.ping.Dispose(); $job = $null; $script:pingJobs[$kind] = $null
        }
        if ($job) { continue }
        $target = if ($kind -eq 'internet') { $PING_INTERNET } else { $router }
        if (-not $target) { $script:pingMs[$kind] = $null; continue }
        $pinger = New-Object System.Net.NetworkInformation.Ping
        $script:pingJobs[$kind] = @{ ping = $pinger; task = $pinger.SendPingAsync($target, 1500) }
    }
}

function Send-Network([switch]$Lists) {
    $links = Get-NetLinks
    $wifi = $links.wifi
    $details = if ($wifi -and $wifi.connected) { Get-WifiDetails }
    $router = if ($links.cable -and $links.cable.gateway) { $links.cable.gateway } elseif ($wifi) { $wifi.gateway }
    Update-Ping $router
    if ($Lists) { $script:wifiProfiles = Get-WifiProfiles; $script:wifiNearby = Get-WifiNearby }
    $radio = if ($script:radios) { $script:radios['WiFi'] }
    $ts = $links.tailscale
    Send-ToUi @{
        type      = 'network'
        cable     = $(if ($links.cable) { @{ connected = $links.cable.connected; ip = $links.cable.ip; speed = $links.cable.speed; name = $links.cable.name } } else { $null })
        wifi      = @{
            available = [bool]$wifi
            on        = [bool]($radio -and "$($radio.State)" -eq 'On')
            connected = [bool]($wifi -and $wifi.connected)
            ssid      = $(if ($details) { $details.ssid } else { $null })
            signal    = $(if ($details) { $details.signal } else { $null })
            band      = $(if ($details) { $details.band } else { $null })
            ip        = $(if ($wifi) { $wifi.ip } else { $null })
            speed     = $(if ($wifi) { $wifi.speed } else { $null })
        }
        tailscale = @{ installed = [bool]$ts; connected = [bool]($ts -and $ts.connected -and $ts.ip -like '100.*'); ip = $(if ($ts -and $ts.ip -like '100.*') { $ts.ip } else { $null }) }
        ping      = @{ internet = $script:pingMs.internet; router = $script:pingMs.router }
        nearby    = @($script:wifiNearby | ForEach-Object { @{ ssid = $_.ssid; signal = $_.signal; saved = [bool]($_.profile -or ($script:wifiProfiles -contains $_.ssid)); security = $_.security; connectable = [bool]$_.connectable } })
        saved     = @($script:wifiProfiles)
        scanError = $script:wifiScanError
        scanning  = [bool]$script:wifiScanning
    }
}

$netTimer = New-Object System.Windows.Threading.DispatcherTimer
$netTimer.Interval = [TimeSpan]::FromMilliseconds($NET_MS)
$netTimer.Add_Tick({
    try { $script:netTick++; Send-Network -Lists:($script:netTick % $NET_LIST_EVERY -eq 0) } catch { Write-NotchLog "Rede: $_" }
})

# Logo depois de abrir ou de conectar: relê (o ping e o Wi-Fi novo chegam em menos de 1 s)
$netSoon = New-Object System.Windows.Threading.DispatcherTimer
$netSoon.Interval = [TimeSpan]::FromMilliseconds(900)
$netSoon.Add_Tick({ $netSoon.Stop(); try { Send-Network } catch { Write-NotchLog "Rede: $_" } })

function Set-NetWatch([bool]$on) {
    if (-not $on) { $netTimer.Stop(); $netSoon.Stop(); return }
    Initialize-Radios
    try { Send-Network -Lists } catch { Write-NotchLog "Rede: $_" }
    $script:netTick = 0
    $netTimer.Start(); $netSoon.Start()
}

# Conectar numa rede salva (o nome tem que estar na lista do Windows; nada de comando livre).
# Pela API (wifi.ps1); se ela recusar, o netsh tenta
function Connect-Wifi([string]$name) {
    $saved = Resolve-WifiProfile $name
    if (-not $saved) { return }
    $done = $false
    if (Test-WifiApi) {
        try { $done = ([Notch2.Wifi.Wlan]::Connect($saved, $false) -eq 0) } catch { Write-NotchLog "Wi-Fi (conectar): $($_.Exception.GetType().Name)" }
    }
    if (-not $done -and -not $saved.Contains('"')) {
        try {
            $psi = New-Object System.Diagnostics.ProcessStartInfo 'netsh.exe', "wlan connect name=`"$saved`""
            $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
            [void][System.Diagnostics.Process]::Start($psi)
        } catch { Write-NotchLog "Wi-Fi ($saved): $_" }
    }
    $netSoon.Interval = [TimeSpan]::FromSeconds(3); $netSoon.Stop(); $netSoon.Start()
}
