# ---------- VPNs (Conexões › VPNs, parte 1: só ver) ----------
# Lista as VPNs de cliente que o notch conhece (FortiClient, OpenVPN e alguns outros) e diz quais estão ligadas.
# O notch NÃO liga, NÃO desliga e NÃO abre nada aqui: só mostra o estado.
# Estado = só as placas de rede do .NET (System.Net.NetworkInformation.NetworkInterface, ~26 ms). Nunca Get-NetAdapter, WMI nem processo externo.
# A linha da lista é o CLIENTE, não o perfil: qualquer placa do cliente em Up = ligada; as várias placas do OpenVPN viram uma linha só.
# Perfis do OpenVPN: só a CONTAGEM das subpastas de %USERPROFILE%\OpenVPN\config e %ProgramFiles%\OpenVPN\config (com cache pela data da pasta).
# Nenhum arquivo é aberto (nem os .ovpn, nem o que há dentro das subpastas): servidor, usuário, chave e certificado nunca são lidos.
# O Tailscale nunca entra (ele tem a linha e a mensagem dele: tailscale.ps1).
# O nome de uma VPN (túnel do WireGuard, por exemplo) só vai à tela do PC: nunca para log, disco, celular ou espelho. O log só leva números.
# Sem interface assinando (vpnWatch), nada roda: sem timer, sem leitura. A interface liga na primeira tela que mostra a lista e desliga na última.
# Mensagens: vpnWatch { on } (U->H); vpn { available, reason, items } (H->U). Contrato: CONTRATOS.md §2.4
# Usa: Send-ToUi, Write-NotchLog, $script:uiReady (notch2.ps1 e window.ps1)

$VPN_EVERY_MS   = 2000    # leitura com a lista à mostra
$VPN_MAX_ITEMS  = 20      # linhas da lista
$VPN_NAME_MAX   = 60      # caracteres do nome mostrado
$VPN_ID_MAX     = 9999    # ids opacos: v1 a v9999 (a interface aceita até 4 dígitos)
# Descrição de placa que nunca é VPN (filtros do Windows, pseudo-placas, máquinas virtuais, o Tailscale). Termina em "-0000" = filtro do Windows
$VPN_ADAPTER_SKIP  = 'Tailscale|WAN Miniport|Teredo|IP-HTTPS|6to4|Hyper-V|Loopback|Npcap|WSL|VirtualBox|VMware|Bluetooth|Wi-Fi Direct|Kernel Debug|-\d{4}$'
$VPN_SKIP_TYPES    = @('Ppp', 'Loopback')                       # tipo de placa que fica de fora
$VPN_SKIP_STATUS   = @('Unknown', 'NotPresent', 'Testing')      # estado da placa que fica de fora
$VPN_GENERIC_NAME  = '^(Ethernet|Conexão local|Local Area Connection)( \d+)?$'   # nome de placa que não diz nada ("Ethernet 3")

# Clientes conhecidos, na ordem em que valem (o primeiro que casar com a descrição da placa ganha):
#   match    = regex na descrição da placa
#   kind     = tipo mostrado (wireguard | openvpn | cisco | globalprotect | fortinet | other)
#   label    = nome na tela
#   fromName = 'always': usa o Name da placa (nome do túnel) quando ele existe; 'unlessGeneric': usa o Name se não for genérico; '': sempre o label
$VPN_ADAPTERS = @(
    @{ match = 'WireGuard Tunnel';                                         kind = 'wireguard';     label = 'WireGuard';           fromName = 'always' },
    @{ match = 'NordLynx';                                                 kind = 'wireguard';     label = 'NordVPN';             fromName = '' },
    @{ match = 'Cisco AnyConnect|Cisco Secure Client';                     kind = 'cisco';         label = 'Cisco Secure Client'; fromName = '' },
    @{ match = 'PANGP';                                                    kind = 'globalprotect'; label = 'GlobalProtect';       fromName = '' },
    @{ match = 'Fortinet';                                                 kind = 'fortinet';      label = 'FortiClient';         fromName = '' },
    @{ match = 'Juniper Networks Virtual Adapter|Pulse Secure|Ivanti';     kind = 'other';         label = 'Ivanti Secure Access'; fromName = '' },
    @{ match = 'Check Point Virtual Network Adapter';                      kind = 'other';         label = 'Check Point';         fromName = '' },
    @{ match = 'SonicWALL|NetExtender';                                    kind = 'other';         label = 'SonicWall';           fromName = '' },
    @{ match = 'Zscaler';                                                  kind = 'other';         label = 'Zscaler';             fromName = '' },
    @{ match = 'Cloudflare WARP';                                          kind = 'other';         label = 'Cloudflare WARP';     fromName = '' },
    @{ match = 'ZeroTier';                                                 kind = 'other';         label = 'ZeroTier';            fromName = '' },
    @{ match = 'TAP-Windows|OpenVPN|ovpn-dco|Data Channel Offload';        kind = 'openvpn';       label = 'OpenVPN';             fromName = '' },
    @{ match = 'Wintun';                                                   kind = 'other';         label = 'Túnel';               fromName = 'unlessGeneric' }
)

$script:vpnWatching    = $false       # a interface está com a lista à mostra
$script:vpnLastJson    = ''           # última mensagem mandada (só manda de novo se mudou)
$script:vpnCountsSeen  = ''           # "N|K" do último log
$script:vpnErrorSeen   = ''           # tipo da última exceção de leitura registrada no log
$script:vpnIds         = @{}          # chave interna -> id opaco (v1, v2...); só na memória, estável enquanto o host roda
$script:vpnProfileCache = @{}         # pasta de perfis -> @{ stamp; count }
$script:vpnProfileScans = 0           # quantas vezes uma pasta de perfis foi listada de verdade (os testes conferem o cache)

# Quem lê o sistema (os testes trocam por leitores falsos e contam as chamadas).
#   nics         = placas de rede como objetos { Id; Name; Description; Type; Status } (tudo texto)
#   profileRoots = pastas de perfis do OpenVPN
$script:VPN_READERS = @{
    nics = {
        foreach ($nic in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
            [pscustomobject]@{ Id = [string]$nic.Id; Name = [string]$nic.Name; Description = [string]$nic.Description; Type = "$($nic.NetworkInterfaceType)"; Status = "$($nic.OperationalStatus)" }
        }
    }
    profileRoots = {
        $roots = @()
        if ($env:USERPROFILE)  { $roots += (Join-Path $env:USERPROFILE 'OpenVPN\config') }
        if ($env:ProgramFiles) { $roots += (Join-Path $env:ProgramFiles 'OpenVPN\config') }
        $roots
    }
}

# ----- funções puras (testáveis com dados falsos) -----

# Nome para a tela: sem caractere de controle, sem espaço nas pontas, até 60 caracteres
function Format-VpnName([string]$text) {
    $clean = [regex]::Replace([string]$text, '\p{Cc}', '').Trim()
    if ($clean.Length -gt $VPN_NAME_MAX) { $clean = $clean.Substring(0, $VPN_NAME_MAX).TrimEnd() }
    $clean
}

# Id opaco da lista (v1, v2...) para uma chave interna. Só vale o da última lista; a tabela fica só na memória
function Get-VpnId([string]$key) {
    if (-not $script:vpnIds.ContainsKey($key)) {
        if ($script:vpnIds.Count -ge $VPN_ID_MAX) { $script:vpnIds = @{} }
        $script:vpnIds[$key] = 'v' + ($script:vpnIds.Count + 1)
    }
    $script:vpnIds[$key]
}

# Placas -> um registro por cliente: @{ key; name; kind; state }. Entrada: objetos { Id; Name; Description; Type; Status } (texto)
#   Up = on; Down, Dormant e LowerLayerDown = off; placa de filtro, virtual, Ppp, Loopback ou com estado desconhecido fica de fora.
#   O mesmo cliente só aparece uma vez: vale o estado "on" se qualquer placa dele estiver Up.
function ConvertTo-VpnAdapterItems($nics) {
    $found = [ordered]@{}
    foreach ($nic in @($nics)) {
        if ($null -eq $nic) { continue }
        $desc = [string]$nic.Description
        $nicName = [string]$nic.Name
        $nicStatus = [string]$nic.Status
        if ($desc -match $VPN_ADAPTER_SKIP) { continue }
        if ($VPN_SKIP_TYPES -contains [string]$nic.Type) { continue }
        if ($VPN_SKIP_STATUS -contains $nicStatus) { continue }
        $rule = $null
        foreach ($candidate in $VPN_ADAPTERS) { if ($desc -match $candidate.match) { $rule = $candidate; break } }
        if (-not $rule) { continue }
        $label = [string]$rule.label
        $named = $nicName.Trim()
        if ($named -and ($rule.fromName -eq 'always' -or ($rule.fromName -eq 'unlessGeneric' -and $named -notmatch $VPN_GENERIC_NAME))) { $label = $named }
        $dedupKey = "$($rule.kind)|$($label.ToLowerInvariant())"
        $isOn = ($nicStatus -eq 'Up')
        if ($found.Contains($dedupKey)) {
            if ($isOn) { $found[$dedupKey].state = 'on' }
            continue
        }
        $found[$dedupKey] = @{ key = "vpn|$dedupKey"; name = (Format-VpnName $label); kind = [string]$rule.kind; state = $(if ($isOn) { 'on' } else { 'off' }) }
    }
    $found.Values
}

# Quantos perfis o OpenVPN tem: subpastas (só os nomes) de cada pasta de perfis. Nunca abre arquivo.
# Cada pasta só é listada de novo se a data de modificação dela mudou
function Get-VpnProfileCount {
    $total = 0
    foreach ($root in @(& $script:VPN_READERS.profileRoots)) {
        $dir = [string]$root
        if (-not $dir) { continue }
        $stamp = $null
        try { if ([IO.Directory]::Exists($dir)) { $stamp = [IO.Directory]::GetLastWriteTimeUtc($dir).Ticks } } catch {}
        if ($null -eq $stamp) { $script:vpnProfileCache.Remove($dir); continue }
        $hit = $script:vpnProfileCache[$dir]
        if (-not $hit -or $hit.stamp -ne $stamp) {
            $count = 0
            try { $count = @([IO.Directory]::GetDirectories($dir)).Count } catch { Write-NotchLog "VPN: pasta de perfis ilegível ($($_.Exception.GetType().Name))" }
            $script:vpnProfileScans++
            $hit = @{ stamp = $stamp; count = $count }
            $script:vpnProfileCache[$dir] = $hit
        }
        $total += [int]$hit.count
    }
    $total
}

# Lista final da tela: ligadas primeiro, depois por nome; até 20.
# Cada item: id, name, kind, state, control ('none': só mostra), error ($null) e, no OpenVPN, profiles (número)
function Get-VpnItems($nics) {
    $items = @()
    foreach ($entry in @(ConvertTo-VpnAdapterItems $nics)) {
        $item = @{ id = (Get-VpnId ([string]$entry.key)); name = [string]$entry.name; kind = [string]$entry.kind; state = [string]$entry.state; control = 'none'; error = $null }
        if ($entry.kind -eq 'openvpn') { $item.profiles = [int](Get-VpnProfileCount) }
        $items += $item
    }
    $sorted = @($items | Sort-Object @{ Expression = { if ($_.state -eq 'on') { 0 } else { 1 } } }, @{ Expression = { $_.name.ToLowerInvariant() } })
    $sorted | Select-Object -First $VPN_MAX_ITEMS
}

# ----- leitura e mensagem -----

# Lê as placas e monta o estado. Falha de leitura = available false, reason error (o tipo da exceção vai ao log, uma vez por mudança)
function Read-VpnState {
    $state = @{ available = $true; reason = $null; items = @() }
    try {
        $nics = @(& $script:VPN_READERS.nics)
        $state.items = @(Get-VpnItems $nics)
        $script:vpnErrorSeen = ''
        $on = @($state.items | Where-Object { $_.state -eq 'on' }).Count
        $counts = "$($state.items.Count)|$on"
        if ($counts -ne $script:vpnCountsSeen) { $script:vpnCountsSeen = $counts; Write-NotchLog "VPN: $($state.items.Count) na lista, $on ligadas" }
    } catch {
        $state.available = $false
        $state.reason = 'error'
        $state.items = @()
        $kind = $_.Exception.GetType().Name
        if ($kind -ne $script:vpnErrorSeen) { $script:vpnErrorSeen = $kind; Write-NotchLog "VPN: leitura falhou ($kind)" }
    }
    $state
}

# Mensagem vpn para a interface
function Get-VpnMessage {
    $state = Read-VpnState
    @{ type = 'vpn'; available = [bool]$state.available; reason = $state.reason; items = @($state.items) }
}

# Lê e manda (só quando mudou, ou com -Force). Sem interface pronta não lê nada
function Send-Vpn([switch]$Force) {
    if (-not $script:uiReady) { return }
    $message = Get-VpnMessage
    $json = $message | ConvertTo-Json -Compress -Depth 6
    if (-not $Force -and $json -eq $script:vpnLastJson) { return }
    $script:vpnLastJson = $json
    Send-ToUi $message
}

# ----- vigia -----

# Um tique do vigia: sem assinante, não lê nada
function Update-Vpn {
    if (-not $script:vpnWatching) { return }
    Send-Vpn
}

$script:vpnTimer = New-Object System.Windows.Threading.DispatcherTimer
$script:vpnTimer.Interval = [TimeSpan]::FromMilliseconds($VPN_EVERY_MS)
$script:vpnTimer.Add_Tick({ try { Update-Vpn } catch { Write-NotchLog "VPN (ler): $($_.Exception.GetType().Name)" } })

# A interface recarregou (ready): os assinantes dela sumiram e ela liga de novo quando precisar
function Reset-VpnWatch {
    $script:vpnWatching = $false
    $script:vpnLastJson = ''
    try { $script:vpnTimer.Stop() } catch {}
}

# Parar de vez (janela fechando)
function Stop-Vpn {
    $script:vpnWatching = $false
    try { $script:vpnTimer.Stop() } catch {}
}

# vpnWatch { on }: a lista de VPNs está na tela (a interface conta os assinantes; o primeiro liga, o último desliga)
function Invoke-VpnAction($msg) {
    switch ([string]$msg.type) {
        'vpnWatch' {
            if ($msg.on -isnot [bool]) { return }
            $script:vpnWatching = [bool]$msg.on
            if ($script:vpnWatching) {
                if (-not $script:vpnTimer.IsEnabled) { $script:vpnTimer.Start() }
                Send-Vpn -Force
            } else { $script:vpnTimer.Stop() }
        }
    }
}
