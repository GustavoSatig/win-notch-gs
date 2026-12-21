# ---------- VPNs (Conexões › VPNs, parte 2: tela com todas as conexões) ----------
# Lista as VPNs de cliente que o notch conhece (FortiClient, OpenVPN e alguns outros), diz quais estão ligadas e lista as CONEXÕES de cada cliente.
# O notch só liga uma coisa aqui: abrir o app do FortiClient (vpnOpenApp). Não liga nem desliga VPN.
# Estado = só as placas de rede do .NET (System.Net.NetworkInformation.NetworkInterface, ~26 ms). Nunca Get-NetAdapter, WMI nem processo externo.
# A linha de "items" é o CLIENTE: qualquer placa do cliente em Up = ligada; as várias placas do OpenVPN viram uma linha só (active = quantas placas Up).
# Conexões ("connections"):
#   OpenVPN    = nomes dos .ovpn, com a mesma regra do OpenVPN GUI: pasta do usuário e depois a global; arquivos antes das subpastas; até 20 níveis;
#                nome repetido: o primeiro vence. Só listagem de pasta (nome do arquivo sem a extensão): nenhum arquivo é aberto.
#   FortiClient = só os NOMES das subchaves Sslvpn\Tunnels e IPSec\Tunnels (HKLM e HKCU). Nenhum valor do registro é aberto.
#   Estado da conexão: placa do cliente Down = desligada; Up com uma conexão só = ela ligada; Up com várias = unknown (o notch não sabe qual).
# O Tailscale nunca entra (ele tem a linha e a mensagem dele: tailscale.ps1).
# O nome de uma VPN ou conexão só vai à tela do PC: nunca para log, disco, celular ou espelho. O log só leva números e o TIPO das exceções.
# Sem interface assinando (vpnWatch), nada roda: sem timer, sem leitura. A interface liga na primeira tela que mostra a lista e desliga na última.
# Mensagens: vpnWatch { on }, vpnOpenApp { id } (U->H); vpn { available, reason, items, connections } (H->U). Contrato: CONTRATOS.md §2.4
# Usa: Send-ToUi, Write-NotchLog, $script:uiReady (notch2.ps1 e window.ps1)

$VPN_EVERY_MS   = 2000    # leitura das placas com a lista à mostra
$VPN_CONN_EVERY_MS = 10000 # releitura das conexões (pastas do OpenVPN e registro do FortiClient) com a lista à mostra
$VPN_MAX_ITEMS  = 20      # linhas da lista
$VPN_MAX_CONN_CLIENT = 40 # conexões por cliente
$VPN_MAX_CONN_TOTAL  = 60 # conexões no total
$VPN_MAX_DEPTH  = 20      # níveis de subpasta que o OpenVPN GUI desce
$VPN_MAX_VISITED = 500    # pastas visitadas por raiz de perfis (trava contra árvore enorme)
$VPN_OPEN_GAP_MS = 3000   # intervalo mínimo entre dois pedidos de abrir o app do mesmo cliente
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
$script:vpnForceConn   = $false       # a próxima leitura relê as conexões na hora (a tela acabou de abrir)
$script:vpnIds         = @{}          # chave interna -> id opaco (v1, v2...); só na memória, estável enquanto o host roda
$script:vpnProfileCache = @{}         # pasta raiz de perfis -> @{ stamps (pasta -> data); names (nomes na ordem do GUI) }
$script:vpnProfileScans = 0           # quantas vezes uma raiz de perfis foi varrida de verdade (os testes conferem o cache)
$script:vpnConnIds     = @{}          # chave interna da conexão -> id opaco (c1, c2...); só na memória
$script:vpnFortiCache  = $null        # @{ at; list } das conexões do FortiClient (releitura a cada 10 s)
$script:vpnLastClients = @{}          # id do cliente -> item da última lista mandada (os pedidos da interface são conferidos aqui)
$script:vpnLastConns   = @{}          # id da conexão -> @{ client } da última lista
$script:vpnOpenAt      = @{}          # id do cliente -> quando o app foi aberto pela última vez (limite de repetição)
$script:vpnErrorKinds  = @{}          # leitor -> último tipo de exceção registrado no log

# Relógio (os testes trocam)
$script:VPN_NOW = { [DateTime]::UtcNow }

# Lê um valor texto do registro (só nas configurações do OpenVPN GUI); vazio se não existe
function Get-VpnRegText([Microsoft.Win32.RegistryHive]$hive, [string]$path, [string]$name) {
    $base = $null; $key = $null
    try {
        $base = [Microsoft.Win32.RegistryKey]::OpenBaseKey($hive, [Microsoft.Win32.RegistryView]::Registry64)
        $key = $base.OpenSubKey($path)
        if ($key) { $value = $key.GetValue($name); if ($value) { return [Environment]::ExpandEnvironmentVariables([string]$value) } }
    } catch {} finally { if ($key) { $key.Dispose() }; if ($base) { $base.Dispose() } }
    ''
}

# Nomes das subchaves Sslvpn\Tunnels e IPSec\Tunnels do FortiClient. SÓ os nomes (GetSubKeyNames): nenhum valor é aberto.
# $sources = lista de @{ hive; path } (padrão: HKLM e HKCU); os testes passam uma chave temporária. Devolve objetos { name; type } (type ssl | ipsec)
function Read-VpnFortiTunnelNames($sources) {
    foreach ($source in @($sources)) {
        $base = $null
        try { $base = [Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]$source.hive, [Microsoft.Win32.RegistryView]::Registry64) } catch { continue }
        try {
            foreach ($kind in @(@{ sub = 'Sslvpn'; type = 'ssl' }, @{ sub = 'IPSec'; type = 'ipsec' })) {
                $key = $null
                try {
                    $key = $base.OpenSubKey("$($source.path)\$($kind.sub)\Tunnels")
                    if ($key) { foreach ($tunnel in $key.GetSubKeyNames()) { [pscustomobject]@{ name = [string]$tunnel; type = [string]$kind.type } } }
                } catch {} finally { if ($key) { $key.Dispose() } }
            }
        } finally { $base.Dispose() }
    }
}

# Quem lê o sistema (os testes trocam por leitores falsos e contam as chamadas).
#   nics        = placas de rede como objetos { Id; Name; Description; Type; Status } (tudo texto)
#   ovpnSettings = onde o OpenVPN GUI guarda os perfis: @{ roots = pasta do usuário e depois a global; ext = extensão (padrão ovpn) }
#   ovpnList    = lista UMA pasta: @{ files = nomes de arquivo; dirs = caminhos das subpastas }. Só listagem: nunca abre arquivo
#   fortiTunnels = conexões salvas do FortiClient: objetos { name; type }
#   appPath     = caminho do app do cliente ('openvpn' | 'forticlient') ou $null se não está instalado
$script:VPN_READERS = @{
    nics = {
        foreach ($nic in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
            [pscustomobject]@{ Id = [string]$nic.Id; Name = [string]$nic.Name; Description = [string]$nic.Description; Type = "$($nic.NetworkInterfaceType)"; Status = "$($nic.OperationalStatus)" }
        }
    }
    ovpnSettings = {
        $user = Get-VpnRegText CurrentUser 'Software\OpenVPN-GUI' 'config_dir'
        if (-not $user -and $env:USERPROFILE) { $user = Join-Path $env:USERPROFILE 'OpenVPN\config' }
        $sys = Get-VpnRegText LocalMachine 'SOFTWARE\OpenVPN' 'config_dir'
        if (-not $sys -and $env:ProgramFiles) { $sys = Join-Path $env:ProgramFiles 'OpenVPN\config' }
        $ext = Get-VpnRegText CurrentUser 'Software\OpenVPN-GUI' 'config_ext'
        if (-not $ext) { $ext = Get-VpnRegText LocalMachine 'SOFTWARE\OpenVPN-GUI' 'config_ext' }
        if ($ext -notmatch '^[A-Za-z0-9]{1,10}$') { $ext = 'ovpn' }
        @{ roots = @($user, $sys); ext = $ext }
    }
    ovpnList = {
        param([string]$dir)
        @{ files = @([IO.Directory]::GetFiles($dir) | ForEach-Object { [IO.Path]::GetFileName($_) }); dirs = @([IO.Directory]::GetDirectories($dir)) }
    }
    fortiTunnels = {
        Read-VpnFortiTunnelNames @(@{ hive = 'LocalMachine'; path = 'SOFTWARE\Fortinet\FortiClient' }, @{ hive = 'CurrentUser'; path = 'Software\Fortinet\FortiClient' })
    }
    appPath = {
        param([string]$client)
        $path = $null
        if ($env:ProgramFiles) {
            if ($client -eq 'openvpn') { $path = Join-Path $env:ProgramFiles 'OpenVPN\bin\openvpn-gui.exe' }
            elseif ($client -eq 'forticlient') { $path = Join-Path $env:ProgramFiles 'Fortinet\FortiClient\FortiClient.exe' }
        }
        if ($path -and [IO.File]::Exists($path)) { $path } else { $null }
    }
}

# Quem abre o app (os testes trocam: nunca abre nada de verdade). Recebe o caminho do exe; app de janela, o notch não espera nem fecha
$script:VPN_OPENER = { param([string]$exe) Start-Process -FilePath $exe | Out-Null }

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
            if ($isOn) { $found[$dedupKey].state = 'on'; $found[$dedupKey].active = [int]$found[$dedupKey].active + 1 }
            continue
        }
        $found[$dedupKey] = @{ key = "vpn|$dedupKey"; name = (Format-VpnName $label); kind = [string]$rule.kind; state = $(if ($isOn) { 'on' } else { 'off' }); active = [int]$isOn }
    }
    $found.Values
}

# Id opaco da conexão (c1, c2...) para uma chave interna. Só vale o da última lista; a tabela fica só na memória
function Get-VpnConnId([string]$key) {
    if (-not $script:vpnConnIds.ContainsKey($key)) {
        if ($script:vpnConnIds.Count -ge $VPN_ID_MAX) { $script:vpnConnIds = @{} }
        $script:vpnConnIds[$key] = 'c' + ($script:vpnConnIds.Count + 1)
    }
    $script:vpnConnIds[$key]
}

# Registra no log (uma vez por mudança) o TIPO da exceção de um leitor; nunca a mensagem, que pode ter nome
function Write-VpnReaderError([string]$reader, $err) {
    $kind = $err.Exception.GetType().Name
    if ($script:vpnErrorKinds[$reader] -ne $kind) { $script:vpnErrorKinds[$reader] = $kind; Write-NotchLog "VPN: leitor $reader falhou ($kind)" }
}

# Perfis do OpenVPN, com a mesma regra do OpenVPN GUI: pasta do usuário e depois a global; dentro de cada pasta, arquivos antes das subpastas;
# desce até 20 níveis; só vale o arquivo com a extensão do GUI (padrão ovpn); nome repetido (só o nome do arquivo conta): o primeiro vence.
# Só LISTA pastas (nome do arquivo sem a extensão): nenhum arquivo é aberto. Cada raiz só é varrida de novo se a data de alguma pasta visitada mudou.
# Devolve @{ names = nomes distintos na ordem do GUI; dups = quantos nomes repetidos ficaram de fora }
function Get-VpnOpenVpnProfiles {
    $names = New-Object System.Collections.Generic.List[string]
    $seen = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    $dups = 0
    $settings = $null
    try { $settings = & $script:VPN_READERS.ovpnSettings } catch { Write-VpnReaderError 'perfis' $_ }
    if ($settings) {
        $ext = ('.' + [string]$settings.ext)
        foreach ($root in @($settings.roots)) {
            $dir = [string]$root
            if (-not $dir) { continue }
            $hit = $script:vpnProfileCache[$dir]
            $fresh = $false
            if ($hit) {
                $fresh = $true
                foreach ($visited in @($hit.stamps.Keys)) {
                    $stamp = $null
                    try { if ([IO.Directory]::Exists($visited)) { $stamp = [IO.Directory]::GetLastWriteTimeUtc($visited).Ticks } } catch {}
                    if ($stamp -ne $hit.stamps[$visited] -or $hit.ext -ne $ext) { $fresh = $false; break }
                }
            }
            if (-not $fresh) {
                $found = New-Object System.Collections.Generic.List[string]
                $stamps = @{}
                # Percurso em profundidade com pilha explícita, arquivos antes das subpastas (como o GUI): ordem = ordem de visita
                $stack = New-Object System.Collections.Generic.Stack[object]
                $stack.Push(@{ dir = $dir; depth = 0 })
                $visitedCount = 0
                while ($stack.Count -gt 0) {
                    $node = $stack.Pop()
                    if ($visitedCount -ge $VPN_MAX_VISITED) { break }
                    $visitedCount++
                    $stampNow = $null
                    try { if ([IO.Directory]::Exists($node.dir)) { $stampNow = [IO.Directory]::GetLastWriteTimeUtc($node.dir).Ticks } } catch {}
                    if ($null -eq $stampNow) { $stamps[[string]$node.dir] = $null; continue }
                    $stamps[[string]$node.dir] = $stampNow
                    try {
                        $listing = & $script:VPN_READERS.ovpnList ([string]$node.dir)
                        foreach ($file in @($listing.files)) {
                            if ([string]$file -and ([string]$file).EndsWith($ext, [StringComparison]::OrdinalIgnoreCase) -and ([string]$file).Length -gt $ext.Length) {
                                $found.Add(([string]$file).Substring(0, ([string]$file).Length - $ext.Length))
                            }
                        }
                        if ($node.depth -lt $VPN_MAX_DEPTH) {
                            $subs = @($listing.dirs | ForEach-Object { [string]$_ } | Sort-Object { $_.ToLowerInvariant() } -Descending)   # a pilha inverte: a primeira subpasta sai primeiro
                            foreach ($sub in $subs) { $stack.Push(@{ dir = $sub; depth = ([int]$node.depth + 1) }) }
                        }
                    } catch { Write-NotchLog "VPN: pasta de perfis ilegível ($($_.Exception.GetType().Name))" }
                }
                $script:vpnProfileScans++
                $hit = @{ stamps = $stamps; names = @($found); ext = $ext }
                $script:vpnProfileCache[$dir] = $hit
            }
            foreach ($name in @($hit.names)) {
                if ($seen.Add([string]$name)) { $names.Add([string]$name) } else { $dups++ }
            }
        }
    }
    @{ names = @($names); dups = $dups }
}

# Conexões salvas do FortiClient (nomes de SSL VPN e IPsec; o mesmo nome e tipo em HKLM e HKCU vira um só). Relidas a cada 10 s (-Force: agora)
function Get-VpnFortiTunnels([switch]$Force) {
    $now = & $script:VPN_NOW
    if (-not $Force -and $script:vpnFortiCache -and ($now - $script:vpnFortiCache.at).TotalMilliseconds -lt $VPN_CONN_EVERY_MS) { return @($script:vpnFortiCache.list) }
    $list = @()
    try {
        $seen = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
        foreach ($tunnel in @(& $script:VPN_READERS.fortiTunnels)) {
            $name = [string]$tunnel.name
            if (-not $name.Trim()) { continue }
            if ($seen.Add("$($tunnel.type)|$name")) { $list += @{ name = $name; type = [string]$tunnel.type } }
        }
    } catch { Write-VpnReaderError 'forticlient' $_ }
    $script:vpnFortiCache = @{ at = $now; list = $list }
    @($list)
}

# Lista final dos clientes: ligadas primeiro, depois por nome; até 20. Um cliente com o app instalado aparece mesmo sem placa
# Cada item: id, name, kind, state, control ('app' = o notch abre o app; 'none' = só mostra), error ($null), active (placas Up, até 9) e, no OpenVPN, profiles (número)
function Get-VpnItems($nics) {
    $entries = @(ConvertTo-VpnAdapterItems $nics)
    foreach ($app in @(@{ kind = 'openvpn'; label = 'OpenVPN'; client = 'openvpn' }, @{ kind = 'fortinet'; label = 'FortiClient'; client = 'forticlient' })) {
        if (@($entries | Where-Object { $_.kind -eq $app.kind }).Count -gt 0) { continue }
        $path = $null
        try { $path = & $script:VPN_READERS.appPath $app.client } catch { Write-VpnReaderError 'app' $_ }
        if ($path) { $entries += @{ key = "vpn|$($app.kind)|$($app.label.ToLowerInvariant())"; name = $app.label; kind = $app.kind; state = 'off'; active = 0 } }
    }
    $items = @()
    foreach ($entry in $entries) {
        $control = 'none'
        if ($entry.kind -eq 'fortinet') {
            $forti = $null
            try { $forti = & $script:VPN_READERS.appPath 'forticlient' } catch { Write-VpnReaderError 'app' $_ }
            if ($forti) { $control = 'app' }
        }
        $item = @{ id = (Get-VpnId ([string]$entry.key)); name = [string]$entry.name; kind = [string]$entry.kind; state = [string]$entry.state; control = $control; error = $null; active = [int][math]::Min(9, [int]$entry.active) }
        if ($entry.kind -eq 'openvpn') { $item.profiles = [int]@((Get-VpnOpenVpnProfiles).names).Count }
        $items += $item
    }
    $sorted = @($items | Sort-Object @{ Expression = { if ($_.state -eq 'on') { 0 } else { 1 } } }, @{ Expression = { $_.name.ToLowerInvariant() } })
    $sorted | Select-Object -First $VPN_MAX_ITEMS
}

# Conexões de cada cliente que tem lista (OpenVPN e FortiClient): id c<N>, client (id do item), name, type (ovpn | ssl | ipsec), state, error.
#   Estado: placa do cliente Down = off; Up com uma conexão só = on; Up com várias = unknown (o notch ainda não sabe qual está ligada).
#   Até 40 por cliente (por nome, sem diferença de maiúscula) e 60 no total.
function Get-VpnConnections($items, [switch]$Force) {
    $result = @()
    foreach ($client in @($items)) {
        $rows = @()
        if ($client.kind -eq 'openvpn') {
            foreach ($name in @((Get-VpnOpenVpnProfiles).names)) { $rows += @{ raw = [string]$name; type = 'ovpn' } }
        } elseif ($client.kind -eq 'fortinet') {
            foreach ($tunnel in @(Get-VpnFortiTunnels -Force:$Force)) { $rows += @{ raw = [string]$tunnel.name; type = [string]$tunnel.type } }
        } else { continue }
        if ($rows.Count -eq 0) { continue }
        $ordered = New-Object "System.Collections.Generic.List[object]"
        $ordered.AddRange([object[]]@($rows))
        $ordered.Sort([Comparison[object]]{ param($x, $y) $c = [string]::CompareOrdinal($x.raw.ToLowerInvariant(), $y.raw.ToLowerInvariant()); if ($c -eq 0) { $c = [string]::CompareOrdinal($x.type, $y.type) }; $c })
        $state = 'off'
        if ([int]$client.active -gt 0) { $state = $(if ($rows.Count -eq 1) { 'on' } else { 'unknown' }) }
        foreach ($row in @($ordered | Select-Object -First $VPN_MAX_CONN_CLIENT)) {
            if ($result.Count -ge $VPN_MAX_CONN_TOTAL) { break }
            $name = Format-VpnName $row.raw
            if (-not $name) { continue }
            $result += @{ id = (Get-VpnConnId "conn|$($client.id)|$($row.type)|$($row.raw.ToLowerInvariant())"); client = [string]$client.id; name = $name; type = [string]$row.type; state = $state; error = $null }
        }
    }
    $result
}

# ----- leitura e mensagem -----

# Lê as placas e monta o estado. Falha de leitura = available false, reason error (o tipo da exceção vai ao log, uma vez por mudança)
function Read-VpnState {
    $state = @{ available = $true; reason = $null; items = @(); connections = @() }
    try {
        $nics = @(& $script:VPN_READERS.nics)
        $state.items = @(Get-VpnItems $nics)
        $force = $script:vpnForceConn
        $script:vpnForceConn = $false
        $state.connections = @(Get-VpnConnections $state.items -Force:$force)
        $script:vpnErrorSeen = ''
        # O que a interface pode pedir: só ids da última lista mandada (a mesma que ela está vendo)
        $script:vpnLastClients = @{}
        foreach ($item in $state.items) { $script:vpnLastClients[[string]$item.id] = $item }
        $script:vpnLastConns = @{}
        foreach ($conn in $state.connections) { $script:vpnLastConns[[string]$conn.id] = $conn }
        $on = @($state.items | Where-Object { $_.state -eq 'on' }).Count
        $counts = "$($state.items.Count)|$on|$($state.connections.Count)"
        if ($counts -ne $script:vpnCountsSeen) { $script:vpnCountsSeen = $counts; Write-NotchLog "VPN: $($state.items.Count) na lista, $on ligadas, $($state.connections.Count) conexões" }
    } catch {
        $state.available = $false
        $state.reason = 'error'
        $state.items = @()
        $state.connections = @()
        $kind = $_.Exception.GetType().Name
        if ($kind -ne $script:vpnErrorSeen) { $script:vpnErrorSeen = $kind; Write-NotchLog "VPN: leitura falhou ($kind)" }
    }
    $state
}

# Mensagem vpn para a interface
function Get-VpnMessage {
    $state = Read-VpnState
    @{ type = 'vpn'; available = [bool]$state.available; reason = $state.reason; items = @($state.items); connections = @($state.connections) }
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
    $script:vpnLastClients = @{}; $script:vpnLastConns = @{}
    try { $script:vpnTimer.Stop() } catch {}
}

# Parar de vez (janela fechando)
function Stop-Vpn {
    $script:vpnWatching = $false
    try { $script:vpnTimer.Stop() } catch {}
}

# Abre o app do cliente (hoje só o FortiClient). $id = id de um cliente com control 'app' ou de uma conexão dele (da última lista).
# Id desconhecido, de cliente sem controle ou repetido em menos de 3 s: ignorado, e o log só diz o motivo (nunca o nome)
function Invoke-VpnOpenApp([string]$id) {
    $client = $null
    if ($script:vpnLastConns.ContainsKey($id)) { $client = $script:vpnLastClients[[string]$script:vpnLastConns[$id].client] }
    elseif ($script:vpnLastClients.ContainsKey($id)) { $client = $script:vpnLastClients[$id] }
    if (-not $client) { Write-NotchLog 'VPN: pedido ignorado (id desconhecido)'; return }
    if ($client.control -ne 'app') { Write-NotchLog 'VPN: pedido ignorado (sem controle)'; return }
    $now = & $script:VPN_NOW
    $last = $script:vpnOpenAt[[string]$client.id]
    if ($last -and ($now - $last).TotalMilliseconds -lt $VPN_OPEN_GAP_MS) { Write-NotchLog 'VPN: pedido ignorado (outro em andamento)'; return }
    $script:vpnOpenAt[[string]$client.id] = $now
    $exe = $null
    try { $exe = & $script:VPN_READERS.appPath 'forticlient' } catch { Write-VpnReaderError 'app' $_ }
    if (-not $exe) { Write-NotchLog 'VPN: FortiClient não abriu (app não encontrado)'; return }
    try {
        & $script:VPN_OPENER $exe
        Write-NotchLog 'VPN: FortiClient aberto (notch)'
    } catch { Write-NotchLog "VPN: FortiClient não abriu ($($_.Exception.GetType().Name))" }
}

# vpnWatch { on }: a lista de VPNs está na tela (a interface conta os assinantes; o primeiro liga, o último desliga)
# vpnOpenApp { id }: abre o app do FortiClient (cliente com control app, ou uma conexão dele)
function Invoke-VpnAction($msg) {
    switch ([string]$msg.type) {
        'vpnWatch' {
            if ($msg.on -isnot [bool]) { return }
            $script:vpnWatching = [bool]$msg.on
            if ($script:vpnWatching) {
                $script:vpnForceConn = $true
                if (-not $script:vpnTimer.IsEnabled) { $script:vpnTimer.Start() }
                Send-Vpn -Force
            } else { $script:vpnTimer.Stop() }
        }
        'vpnOpenApp' {
            if ($msg.id -isnot [string] -or $msg.id -cnotmatch '^[vc]\d{1,4}$') { Write-NotchLog 'VPN: pedido ignorado (id desconhecido)'; return }
            Invoke-VpnOpenApp ([string]$msg.id)
        }
    }
}
