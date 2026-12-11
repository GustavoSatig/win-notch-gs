# ---------- WI-FI ----------
# Buscar redes, conectar com senha (ou rede aberta/oculta) e esquecer redes salvas (mensagens wifiScan, wifiJoin, wifiForget).
# Tudo pela wlanapi (wifi.cs): sem admin e sem depender do idioma do Windows. Sem wifi.cs, o bloco REDE cai no netsh.
# A senha digitada vai do XML do perfil (só em memória) direto para o Windows: nunca para log, disco ou mensagem de volta.
# Carregado logo depois do network.ps1. Usa: Send-ToUi, Write-NotchLog, Send-Network, $netSoon, $LAUNCH
if ($script:csBundled -notcontains 'wifi.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'wifi.cs'))) } catch { Write-NotchLog "Wi-Fi (compilar): $_" } }
$LAUNCH.location = 'ms-settings:privacy-location'   # botão "Abrir ajustes de localização" da tela Rede

$WIFI_ERR_ACCESS    = 5            # Windows recusa a leitura: Localização desligada
$WIFI_ERR_RADIO_OFF = -2144067582  # 0x80342002: rádio do Wi-Fi desligado
$WIFI_JOIN_MS       = 15000        # tempo máximo para a rede nova entrar
$WIFI_JOIN_FAIL_MS  = 6000         # sem sinal de tentativa depois disso e desconectado = falhou
$WIFI_SCAN_TICKS    = 3            # leituras depois de pedir a busca (2 s cada)
$WIFI_SECURITIES    = @('open', 'wpa2', 'wpa3')

$script:wifiScanError = $null      # 'location' quando o Windows nega a busca
$script:wifiScanning  = $false
$script:wifiScanTick  = 0
$script:wifiJoin      = $null      # entrada em andamento: @{ ssid; profile; created; hidden; start; sawProgress }

function Test-WifiApi { [bool]('Notch2.Wifi.Wlan' -as [type]) }

# Redes por perto como tabelas (ssid, signal, security, connectable, profile). $null = a API não respondeu (usa o netsh)
function Read-WifiNearby {
    $script:wifiScanError = $null
    if (-not (Test-WifiApi)) { return $null }
    try { $r = [Notch2.Wifi.Wlan]::Networks() } catch { Write-NotchLog "Wi-Fi (ler redes): $($_.Exception.GetType().Name)"; return $null }
    # a vírgula antes do array vazio mantém "lista vazia" (sem ela o PowerShell devolve $null e o netsh assumiria)
    if ($r.Error -eq $WIFI_ERR_ACCESS) { $script:wifiScanError = 'location'; return ,@() }
    if ($r.Error -eq $WIFI_ERR_RADIO_OFF -or $r.Error -eq [Notch2.Wifi.Wlan]::NoInterface) { return ,@() }
    if ($r.Error -ne 0) { Write-NotchLog "Wi-Fi (ler redes): erro $($r.Error)"; return $null }
    , @($r.Items | ForEach-Object { @{ ssid = $_.Ssid; signal = $_.Signal; security = $_.Security; connectable = $_.Connectable; profile = $_.Profile } })
}

# Nomes das redes salvas pela API; $null = usa o netsh
function Read-WifiProfiles {
    if (-not (Test-WifiApi)) { return $null }
    try { $names = [Notch2.Wifi.Wlan]::Profiles(); if ($null -ne $names) { return ,@($names) } } catch { Write-NotchLog "Wi-Fi (ler perfis): $($_.Exception.GetType().Name)" }
    $null
}

# Nome do perfil de uma rede: o próprio nome, se estiver salvo, ou o perfil da rede por perto com esse nome; $null = não existe
function Resolve-WifiProfile([string]$name) {
    if (-not $name) { return $null }
    if ($script:wifiProfiles -contains $name) { return $name }
    $near = $script:wifiNearby | Where-Object { $_.ssid -eq $name -and $_.profile } | Select-Object -First 1
    if ($near) { return [string]$near.profile }
    $null
}

# Relê redes e perfis e deixa para a interface
function Update-WifiLists {
    $script:wifiProfiles = Get-WifiProfiles
    $script:wifiNearby = Get-WifiNearby
}

function Send-WifiJoinResult([string]$ssid, [bool]$ok, $reason) {
    Send-ToUi @{ type = 'wifiJoinResult'; ssid = $ssid; ok = $ok; reason = $reason }
}

# ---- buscar agora ----
$wifiScanTimer = New-Object System.Windows.Threading.DispatcherTimer
$wifiScanTimer.Interval = [TimeSpan]::FromSeconds(2)
$wifiScanTimer.Add_Tick({
    try {
        $script:wifiScanTick++
        if ($script:wifiScanTick -ge $WIFI_SCAN_TICKS) { $script:wifiScanning = $false; $wifiScanTimer.Stop() }
        Update-WifiLists
        Send-Network
    } catch { $script:wifiScanning = $false; $wifiScanTimer.Stop(); Write-NotchLog "Wi-Fi (buscar): $($_.Exception.GetType().Name)" }
})

# O Windows limita as buscas (cerca de 1 a cada 4 s) e entrega o resultado em alguns segundos
function Start-WifiScan {
    if ($script:wifiScanning -or -not (Test-WifiApi)) { return }
    try { $code = [Notch2.Wifi.Wlan]::Scan() } catch { Write-NotchLog "Wi-Fi (buscar): $($_.Exception.GetType().Name)"; return }
    if ($code -eq $WIFI_ERR_ACCESS) { $script:wifiScanError = 'location'; Send-Network; return }
    if ($code -ne 0) { Update-WifiLists; Send-Network; return }
    $script:wifiScanning = $true
    $script:wifiScanTick = 0
    Send-Network
    $wifiScanTimer.Stop(); $wifiScanTimer.Start()
}

# ---- entrar numa rede ----
# Confere o estado da placa a cada 0,5 s: conectada no perfil = deu certo; voltou a desconectada depois de tentar = falhou
$wifiJoinTimer = New-Object System.Windows.Threading.DispatcherTimer
$wifiJoinTimer.Interval = [TimeSpan]::FromMilliseconds(500)

function Complete-WifiJoin([bool]$ok, $reason) {
    $j = $script:wifiJoin
    $script:wifiJoin = $null
    $wifiJoinTimer.Stop()
    if (-not $j) { return }
    if (-not $ok -and $j.created) { try { [void][Notch2.Wifi.Wlan]::Delete($j.profile) } catch { Write-NotchLog "Wi-Fi (apagar perfil novo): $($_.Exception.GetType().Name)" } }   # só o perfil criado agora
    Send-WifiJoinResult $j.ssid $ok $(if ($ok) { $null } else { $reason })
    try { Update-WifiLists; Send-Network } catch {}
}

$wifiJoinTimer.Add_Tick({
    try {
        $j = $script:wifiJoin
        if (-not $j) { $wifiJoinTimer.Stop(); return }
        $st = [Notch2.Wifi.Wlan]::Status()
        $elapsed = ((Get-Date) - $j.start).TotalMilliseconds
        if ($st.State -ge 5 -and $st.State -le 7) { $j.sawProgress = $true }   # associando, procurando ou autenticando
        if ($st.State -eq 1 -and $st.Profile -eq $j.profile) { Complete-WifiJoin $true $null }
        elseif ($st.State -eq 4 -and ($j.sawProgress -or $elapsed -gt $WIFI_JOIN_FAIL_MS)) { Complete-WifiJoin $false $(if ($j.secured) { 'wrong-password' } else { 'connect-failed' }) }
        elseif ($elapsed -gt $WIFI_JOIN_MS) { Complete-WifiJoin $false 'timeout' }
    } catch { Write-NotchLog "Wi-Fi (entrar): $($_.Exception.GetType().Name)"; Complete-WifiJoin $false 'connect-failed' }
})

# wifiJoin: rede da última busca (ou oculta), senha conferida, perfil só em memória; o Windows é quem entra na rede
function Start-WifiJoin($msg) {
    $ssid = [string]$msg.ssid
    $security = [string]$msg.security
    $hidden = [bool]$msg.hidden
    $password = $(if ($null -ne $msg.password) { [string]$msg.password } else { '' })
    $xml = $null
    try {
        if (-not (Test-WifiApi)) { Send-WifiJoinResult $ssid $false 'unavailable'; return }
        if ($script:wifiJoin) { Send-WifiJoinResult $ssid $false 'busy'; return }
        $bad = [Notch2.Wifi.Profile]::CheckSsid($ssid)
        if ($bad) { Send-WifiJoinResult $ssid $false $bad; return }
        if ($security -notin $WIFI_SECURITIES) { Send-WifiJoinResult $ssid $false 'security'; return }

        $saved = Read-WifiProfiles
        $created = $false
        if ($null -ne $saved -and $saved -contains $ssid) {
            # já tem perfil com esse nome: só conecta, sem mexer nele
            $secured = $security -ne 'open'
        } else {
            if (-not $hidden) {
                # vale o que o Windows leu da rede, não o que a interface mandou
                $near = $script:wifiNearby | Where-Object { $_.ssid -eq $ssid } | Select-Object -First 1
                if (-not $near) { Send-WifiJoinResult $ssid $false 'not-found'; return }
                if (-not $near.connectable) { Send-WifiJoinResult $ssid $false 'security'; return }
                $security = [string]$near.security
            }
            $bad = [Notch2.Wifi.Profile]::CheckPassword($security, $password)
            if ($bad) { Send-WifiJoinResult $ssid $false $bad; return }
            $secured = $security -ne 'open'
            $xml = [Notch2.Wifi.Profile]::Build($ssid, $security, $password, $hidden)
            $r = [Notch2.Wifi.Wlan]::SetProfile($xml, $false)   # só do usuário; se o Windows recusar, tenta para todos
            if ($r.Error -ne 0) { $r = [Notch2.Wifi.Wlan]::SetProfile($xml, $true) }
            if ($r.Error -ne 0) {
                Write-NotchLog "Wi-Fi: perfil recusado (erro $($r.Error), motivo $($r.Reason))"
                Send-WifiJoinResult $ssid $false $(if ($r.Error -eq $WIFI_ERR_ACCESS) { 'profile-denied' } else { 'profile-invalid' })
                return
            }
            $created = $true
        }
        $code = [Notch2.Wifi.Wlan]::Connect($ssid, $hidden)
        if ($code -ne 0) {
            Write-NotchLog "Wi-Fi: o Windows não aceitou conectar (erro $code)"
            if ($created) { [void][Notch2.Wifi.Wlan]::Delete($ssid) }
            Send-WifiJoinResult $ssid $false 'connect-failed'
            return
        }
        $script:wifiJoin = @{ ssid = $ssid; profile = $ssid; created = $created; secured = $secured; hidden = $hidden; start = (Get-Date); sawProgress = $false }
        $wifiJoinTimer.Start()
    } catch {
        Write-NotchLog "Wi-Fi (entrar): $($_.Exception.GetType().Name)"   # só o tipo: nada que possa carregar a senha
        Send-WifiJoinResult $ssid $false 'connect-failed'
    } finally {
        $password = $null; $xml = $null
    }
}

# wifiForget: só rede que o Windows tem salva
function Remove-WifiProfile([string]$name) {
    $profileName = Resolve-WifiProfile $name
    if (-not $profileName -or -not (Test-WifiApi)) { return }
    try {
        $code = [Notch2.Wifi.Wlan]::Delete($profileName)
        if ($code -ne 0) { Write-NotchLog "Wi-Fi: não esqueceu a rede (erro $code)" }
    } catch { Write-NotchLog "Wi-Fi (esquecer): $($_.Exception.GetType().Name)" }
    Update-WifiLists
    Send-Network
}

# Mensagens da interface: wifiScan | wifiJoin | wifiForget
function Invoke-WifiAction($msg) {
    switch ($msg.type) {
        'wifiScan'   { Start-WifiScan }
        'wifiJoin'   { Start-WifiJoin $msg }
        'wifiForget' { Remove-WifiProfile ([string]$msg.ssid) }
    }
}
