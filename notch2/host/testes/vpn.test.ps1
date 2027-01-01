# Teste do vpn.ps1 (Conexões › VPNs, partes 1 e 2: ver o FortiClient e o OpenVPN e listar as conexões de cada um) com placas, pastas e registro falsos: nunca lê o sistema de verdade.
# Confere: as seis placas reais da sonda do ThinkPad (Fortinet e cinco do OpenVPN), uma linha por cliente, o que fica de fora (Tailscale, filtros, Hyper-V, Ppp),
# ids estáveis, ordem e limites, perfis do OpenVPN pela regra do GUI (duas raízes, primeiro nome vence, arquivos antes das subpastas, só listagem: .ovpn trancado que ninguém pode abrir),
# conexões do FortiClient (só os nomes das subchaves, numa chave temporária), estado por conexão, abrir o app com um abridor falso, vigia (sem vpnWatch o leitor nunca é chamado), só manda quando muda, o zerar do ready, leitura que falha, e que nenhum nome vai para o log.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\vpn.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
Add-Type -AssemblyName WindowsBase, PresentationCore, PresentationFramework
$DATA = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ("notch-vpn-teste-" + [guid]::NewGuid().ToString('N').Substring(0, 8)))).FullName
$script:uiReady = $true
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:sentJson = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg) }
function Send-ToUi($obj) { $j = ($obj | ConvertTo-Json -Compress -Depth 6); $script:sentJson.Add($j); $script:sent.Add(($j | ConvertFrom-Json)) }
$SENT_TUNNEL = 'SENTINELA-TUNEL'; $SENT_SERVER = 'SENTINELA-SERVIDOR'; $SENT_FILE = 'SENTINELA-ARQUIVO'
. (Join-Path $HOST_DIR 'vpn.ps1')
. (Join-Path $HOST_DIR 'capabilities.ps1')

# ----- placas falsas (as seis da sonda do ThinkPad, mais o ruído que o Windows tem) -----
function New-Nic([string]$description, [string]$status = 'Down', [string]$name = 'Ethernet 9', [string]$type = 'Ethernet') {
    [pscustomobject]@{ Id = ('{' + [guid]::NewGuid().ToString().ToUpper() + '}'); Name = $name; Description = $description; Type = $type; Status = $status }
}
function Get-Noise {
    @(
        (New-Nic 'Tailscale Tunnel' 'Up' 'Tailscale' 'Unknown'),
        (New-Nic 'WAN Miniport (IKEv2)' 'Down' 'Conexão local* 1' 'Ppp'),
        (New-Nic 'WAN Miniport (IP)' 'Down' 'Conexão local* 2' 'Ppp'),
        (New-Nic 'WFP Native MAC Layer LightWeight Filter-0000' 'Up' 'Ethernet 10'),
        (New-Nic 'Hyper-V Virtual Ethernet Adapter' 'Up' 'vEthernet (WSL)'),
        (New-Nic 'Teredo Tunneling Pseudo-Interface' 'Unknown' 'Teredo Tunneling Pseudo-Interface' 'Tunnel'),
        (New-Nic 'Intel(R) Wi-Fi 6 AX201 160MHz' 'Up' 'Wi-Fi' 'Wireless80211'),
        (New-Nic 'Realtek Gaming 2.5GbE Family Controller' 'Up' 'Ethernet'),
        (New-Nic 'Software Loopback Interface 1' 'Up' 'Loopback Pseudo-Interface 1' 'Loopback'),
        (New-Nic 'Microsoft Kernel Debug Network Adapter' 'NotPresent' 'Ethernet 11'),
        (New-Nic 'Npcap Loopback Adapter' 'Up' 'Npcap Loopback Adapter')
    )
}
# A sonda: Fortinet e as cinco do OpenVPN (a interface escolhe quais sobem)
function Get-Probe([string]$fortinet = 'Down', [string]$tap = 'Down', [string]$dco = 'Down') {
    @(
        (New-Nic 'Fortinet Virtual Ethernet Adapter (NDIS 6.30)' $fortinet 'Ethernet 2'),
        (New-Nic 'TAP-Windows Adapter V9' $tap 'Ethernet 3'),
        (New-Nic 'TAP-Windows Adapter V9 for OpenVPN Connect' 'Down' 'Ethernet 4'),
        (New-Nic 'TAP-Windows Adapter V9 #2' 'Down' 'Ethernet 5'),
        (New-Nic 'OpenVPN Data Channel Offload' $dco 'Local Area Connection 6'),
        (New-Nic 'OpenVPN Data Channel Offload #2' 'Down' 'Local Area Connection 7')
    ) + (Get-Noise)
}
function Summary($items) { @($items) | ForEach-Object { "$($_.kind):$($_.name):$($_.state)" } }

# ----- leitores falsos (contam as chamadas) -----
$REAL_READERS = $script:VPN_READERS   # os leitores de verdade (a seção 11 chama o das placas: só leitura)
$script:nicCalls = 0
$script:fakeNics = @()
$script:fakeRoots = @()
$script:fakeExt = 'ovpn'
$script:fakeForti = @()
$script:fakeApps = @{}
$script:opened = New-Object System.Collections.Generic.List[string]
$script:ran = New-Object System.Collections.Generic.List[string]   # o que o executor falso do OpenVPN GUI recebeu: "exe|argumentos"
$script:VPN_READERS = @{
    nics         = { $script:nicCalls++; $script:fakeNics }
    ovpnSettings = { @{ roots = @($script:fakeRoots); ext = $script:fakeExt } }
    ovpnList     = $REAL_READERS.ovpnList        # listagem de pasta de verdade (só em pastas temporárias)
    fortiTunnels = { @($script:fakeForti) }
    appPath      = { param([string]$client) $script:fakeApps[$client] }
}
$script:VPN_OPENER = { param([string]$exe) $script:opened.Add($exe) }
$script:VPN_RUNNER = { param([string]$exe, [string]$arguments) $script:ran.Add("$exe|$arguments"); @{ ok = $true } }
$script:clock = [DateTime]::UtcNow
$script:VPN_NOW = { $script:clock }
# O vigia de queda nunca assina o evento do Windows nem usa timer de verdade: vigia da rede e timer falsos
$script:dropWatches = New-Object System.Collections.Generic.List[object]
$script:VPN_DROP_NETWATCH = { $w = [pscustomobject]@{ Disposed = $false }; $w | Add-Member -MemberType ScriptMethod -Name Dispose -Value { $this.Disposed = $true }; $script:dropWatches.Add($w); $w }
$script:VPN_DROP_TIMER = { param([scriptblock]$onTick) $t = [pscustomobject]@{ Enabled = $false; Interval = [TimeSpan]::Zero; Tick = $onTick }; $t | Add-Member -MemberType ScriptMethod -Name Start -Value { $this.Enabled = $true }; $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $this.Enabled = $false }; $t }
function Reset-Test {
    $script:logLines.Clear(); $script:sentJson.Clear(); $script:sent.Clear(); $script:nicCalls = 0
    $script:vpnLastJson = ''; $script:vpnCountsSeen = ''; $script:vpnErrorSeen = ''; $script:vpnErrorKinds = @{}
    $script:vpnFortiCache = $null; $script:vpnOpenAt = @{}; $script:opened.Clear()
    $script:vpnPending = @{}; $script:vpnAttrib = @{}; $script:vpnConnErrors = @{}; $script:vpnUntracked = @{}; $script:vpnConnRaw = @{}; $script:vpnProcWarned = $false
    $script:vpnPendTimer.Stop(); $script:ran.Clear()
    $script:uiReady = $true
    Stop-VpnDrop; $script:vpnNotchOffAt = $null
    Reset-VpnWatch
    $script:nicCalls = 0; $script:logLines.Clear()   # o vigia de queda lê as placas ao nascer (só com o app instalado)
}
function Last-Vpn { $m = @($script:sent | Where-Object { $_.type -eq 'vpn' }); $m[$m.Count - 1] }
function Set-Watch([bool]$on) { Invoke-VpnAction ([pscustomobject]@{ type = 'vpnWatch'; on = $on }) }

# ----- 1. as seis placas da sonda: duas linhas, uma por cliente -----
Check 'sonda, tudo desligado: FortiClient e OpenVPN, desligados' (Summary (ConvertTo-VpnAdapterItems (Get-Probe))) @('fortinet:FortiClient:off', 'openvpn:OpenVPN:off')
Check 'Fortinet ligado: só ele acende' (Summary (ConvertTo-VpnAdapterItems (Get-Probe 'Up'))) @('fortinet:FortiClient:on', 'openvpn:OpenVPN:off')
Check 'OpenVPN ligado pela placa TAP: uma linha ligada' (Summary (ConvertTo-VpnAdapterItems (Get-Probe 'Down' 'Up' 'Down'))) @('fortinet:FortiClient:off', 'openvpn:OpenVPN:on')
Check 'OpenVPN ligado pela placa Data Channel Offload: uma linha ligada' (Summary (ConvertTo-VpnAdapterItems (Get-Probe 'Down' 'Down' 'Up'))) @('fortinet:FortiClient:off', 'openvpn:OpenVPN:on')
Check 'as duas placas do OpenVPN em Up: continua uma linha' (Summary (ConvertTo-VpnAdapterItems (Get-Probe 'Down' 'Up' 'Up'))) @('fortinet:FortiClient:off', 'openvpn:OpenVPN:on')
Check 'sem a placa do cliente: nenhuma linha' (@(ConvertTo-VpnAdapterItems (Get-Noise)).Count) 0
Check 'sem placa nenhuma: lista vazia' (@(ConvertTo-VpnAdapterItems @()).Count) 0
Check 'o Tailscale em Up nunca entra' (@(ConvertTo-VpnAdapterItems @((New-Nic 'Tailscale Tunnel' 'Up' 'Tailscale' 'Unknown'))).Count) 0

# ----- 2. o que fica de fora e os outros clientes -----
Check 'placa Ppp com nome de cliente é ignorada' (@(ConvertTo-VpnAdapterItems @((New-Nic 'PANGP Virtual Ethernet Adapter' 'Up' 'Ethernet 8' 'Ppp'))).Count) 0
Check 'estado desconhecido, ausente ou em teste é ignorado' (@(ConvertTo-VpnAdapterItems @((New-Nic 'Fortinet Virtual Ethernet Adapter' 'Unknown'), (New-Nic 'Fortinet Virtual Ethernet Adapter' 'NotPresent'), (New-Nic 'Fortinet Virtual Ethernet Adapter' 'Testing'))).Count) 0
Check 'Dormant e LowerLayerDown valem desligada' (Summary (ConvertTo-VpnAdapterItems @((New-Nic 'Fortinet Virtual Ethernet Adapter' 'Dormant'), (New-Nic 'PANGP Virtual Ethernet Adapter' 'LowerLayerDown')))) @('fortinet:FortiClient:off', 'globalprotect:GlobalProtect:off')
Check 'WireGuard: um por túnel, com o nome do túnel' (Summary (ConvertTo-VpnAdapterItems @((New-Nic 'WireGuard Tunnel' 'Up' $SENT_TUNNEL), (New-Nic 'WireGuard Tunnel' 'Down' 'outro')))) @("wireguard:${SENT_TUNNEL}:on", 'wireguard:outro:off')
Check 'duas placas da Cisco viram uma só, valendo a que está Up' (Summary (ConvertTo-VpnAdapterItems @((New-Nic 'Cisco AnyConnect Virtual Miniport Adapter' 'Down' 'Ethernet 12'), (New-Nic 'Cisco AnyConnect Virtual Miniport Adapter' 'Up' 'Ethernet 13')))) @('cisco:Cisco Secure Client:on')
Check 'Wintun com nome genérico vira "Túnel"' (Summary (ConvertTo-VpnAdapterItems @((New-Nic 'Wintun Userspace Tunnel' 'Up' 'Ethernet 14')))) @('other:Túnel:on')
Check 'Wintun com nome próprio mostra o nome' (Summary (ConvertTo-VpnAdapterItems @((New-Nic 'Wintun Userspace Tunnel' 'Up' 'meu-tunel')))) @('other:meu-tunel:on')
Check 'outros clientes da tabela' (Summary (ConvertTo-VpnAdapterItems @((New-Nic 'PANGP Virtual Ethernet Adapter' 'Up'), (New-Nic 'NordLynx Tunnel' 'Down'), (New-Nic 'Zscaler Network Adapter 1.0.0' 'Up'), (New-Nic 'ZeroTier Virtual Port' 'Down')))) @('globalprotect:GlobalProtect:on', 'wireguard:NordVPN:off', 'other:Zscaler:on', 'other:ZeroTier:off')

# ----- 3. lista final: ids estáveis, ordem, limite, nome limpo -----
$script:fakeRoots = @()
$a = @(Get-VpnItems (Get-Probe 'Up'))
$b = @(Get-VpnItems (Get-Probe 'Up'))
Check 'ids: formato v<número>' (($a | Where-Object { $_.id -cmatch '^v\d{1,4}$' }).Count) 2
Check 'ids: iguais entre duas leituras' (($a | ForEach-Object { $_.id }) -join ',') (($b | ForEach-Object { $_.id }) -join ',')
Check 'ids: um por cliente' (@($a | ForEach-Object { $_.id } | Select-Object -Unique).Count) 2
Check 'ordem: ligadas primeiro, depois por nome' (Summary (Get-VpnItems @((New-Nic 'WireGuard Tunnel' 'Down' 'zeta'), (New-Nic 'WireGuard Tunnel' 'Down' 'Alfa'), (New-Nic 'WireGuard Tunnel' 'Up' 'meio'), (New-Nic 'Fortinet Virtual Ethernet Adapter' 'Up')))) @('fortinet:FortiClient:on', 'wireguard:meio:on', 'wireguard:Alfa:off', 'wireguard:zeta:off')
$many = 1..25 | ForEach-Object { New-Nic 'WireGuard Tunnel' 'Down' ('tunel{0:00}' -f $_) }
Check 'limite de 20 linhas' (@(Get-VpnItems $many).Count) 20
$ugly = "  nome`tcom`r`ncontrole " + ('x' * 80)
$cleaned = @(Get-VpnItems @((New-Nic 'WireGuard Tunnel' 'Up' $ugly)))[0].name
Check 'nome: sem controle e até 60 caracteres' @(($cleaned -cmatch '\p{Cc}'), ($cleaned.Length -le 60), $cleaned.StartsWith('nomecomcontrole')) @($false, $true, $true)
Check 'perfis só no OpenVPN' ((@(Get-VpnItems (Get-Probe)) | Where-Object { $_.ContainsKey('profiles') } | ForEach-Object { $_.kind }) -join ',') 'openvpn'
Check 'active: quantas placas do cliente estão Up (OpenVPN com TAP e DCO ligadas = 2)' ((@(Get-VpnItems (Get-Probe 'Down' 'Up' 'Up')) | ForEach-Object { "$($_.kind):$($_.active)" }) -join ',') 'openvpn:2,fortinet:0'
Check 'control: none sem o app do FortiClient; app com o FortiClient.exe presente' @((@(Get-VpnItems (Get-Probe))[0].control), (& { $script:fakeApps = @{ forticlient = 'C:\falso\FortiClient.exe' }; $r = @(Get-VpnItems (Get-Probe))[0].control; $script:fakeApps = @{}; $r })) @('none', 'app')
Check 'cliente com o app instalado aparece sem placa (OpenVPN e FortiClient)' (& { $script:fakeApps = @{ openvpn = 'C:\falso\openvpn-gui.exe'; forticlient = 'C:\falso\FortiClient.exe' }; $r = Summary (Get-VpnItems (Get-Noise)); $script:fakeApps = @{}; $r }) @('fortinet:FortiClient:off', 'openvpn:OpenVPN:off')

# ----- 4. perfis do OpenVPN: regra do GUI (duas raízes, primeiro nome vence, arquivos antes das subpastas), só listagem -----
$userRoot = Join-Path $DATA 'user\OpenVPN\config'; $sysRoot = Join-Path $DATA 'sys\OpenVPN\config'; $missing = Join-Path $DATA 'nao-existe\config'
$null = New-Item -ItemType Directory -Force -Path (Join-Path $userRoot 'SENTINELA-A'), (Join-Path $userRoot 'B'), (Join-Path $userRoot 'C'), (Join-Path $userRoot 'n1\n2\n3'), (Join-Path $sysRoot 'D')
function Put([string]$path, [string]$text = "remote $SENT_SERVER 1194") { [IO.File]::WriteAllText($path, $text) }
Put (Join-Path $userRoot 'solto.ovpn')                                   # .ovpn solto na raiz
Put (Join-Path $userRoot 'SENTINELA-A\SENTINELA-A.ovpn')                 # o nome é o do arquivo, não o da pasta
Put (Join-Path $userRoot 'B\client.ovpn'); Put (Join-Path $userRoot 'C\client.ovpn')   # nome repetido: o primeiro vence
Put (Join-Path $userRoot 'n1\n2\n3\fundo.ovpn')                         # 3 níveis
Put (Join-Path $userRoot 'leia-me.txt')                                  # não é .ovpn
Put (Join-Path $userRoot 'MAIUSCULA.OVPN')                               # a extensão não diferencia maiúscula
Put (Join-Path $sysRoot 'D\global.ovpn'); Put (Join-Path $sysRoot 'solto.ovpn')            # global; "solto" repete o do usuário (vence o do usuário)
Put (Join-Path $sysRoot 'gaveta.conf')                                   # só vale com ext = conf
$lockedPath = Join-Path $userRoot 'trancado.ovpn'
$locked = [IO.File]::Open($lockedPath, [IO.FileMode]::Create, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)   # trancado: quem abrir leva erro
$bytes = [Text.Encoding]::UTF8.GetBytes("remote $SENT_SERVER 1194 $SENT_FILE"); $locked.Write($bytes, 0, $bytes.Length); $locked.Flush()
try {
    $script:fakeRoots = @($userRoot, $sysRoot, $missing)
    $script:vpnProfileCache = @{}; $script:vpnProfileScans = 0
    $prof = Get-VpnOpenVpnProfiles
    Check 'perfis: usuário primeiro (arquivos antes das subpastas), depois a global; repetido some; .txt não conta; trancado listado sem abrir' (@($prof.names) -join '|') 'MAIUSCULA|solto|trancado|client|fundo|SENTINELA-A|global'
    Check 'perfis: nomes repetidos que ficaram de fora (client da C e solto da global)' $prof.dups 2
    Check 'perfis: a contagem do item do OpenVPN = nomes distintos' (@(Get-VpnItems (Get-Probe))[1].profiles) 7
    Check 'perfis: cada raiz existente foi varrida uma vez só (cache pela data das pastas)' $script:vpnProfileScans 3
    Check 'perfis: o log não leva nada' ($script:logLines -join '|') ''
    $null = Get-VpnOpenVpnProfiles
    Check 'perfis: sem mudança não varre de novo' $script:vpnProfileScans 3
    Put (Join-Path $userRoot 'n1\n2\n3\novo.ovpn')
    [IO.Directory]::SetLastWriteTimeUtc((Join-Path $userRoot 'n1\n2\n3'), [DateTime]::UtcNow.AddMinutes(5))   # a data de uma pasta de 3 níveis mudou
    Check 'perfis: mudou a data de uma subpasta funda: relê só aquela raiz e acha o perfil novo' @((Get-VpnOpenVpnProfiles).names.Count, $script:vpnProfileScans) @(8, 4)
    $script:fakeExt = 'conf'
    Check 'perfis: ext conf (config_ext) usa só os .conf' (@((Get-VpnOpenVpnProfiles).names) -join '|') 'gaveta'
    $script:fakeExt = 'ovpn'
    $script:fakeRoots = @($missing)
    Check 'perfis: sem pasta nenhuma, zero e sem erro' @((Get-VpnOpenVpnProfiles).names.Count) 0
    # limites: 20 níveis e 500 pastas
    $deep = $userRoot; 1..22 | ForEach-Object { $deep = Join-Path $deep "p$_" }
    $null = New-Item -ItemType Directory -Force -Path $deep
    $at = $userRoot; 1..22 | ForEach-Object { $at = Join-Path $at "p$_"; Put (Join-Path $at "nivel$_.ovpn") }
    $script:fakeRoots = @($userRoot); $script:vpnProfileCache = @{}
    $names = @((Get-VpnOpenVpnProfiles).names)
    Check 'perfis: desce até 20 níveis (o 20 entra, o 21 não)' @(($names -contains 'nivel20'), ($names -contains 'nivel21')) @($true, $false)
} finally { $locked.Dispose() }

# ----- 4b. conexões do FortiClient: só os nomes das subchaves, numa chave temporária -----
$fortiBase = "Software\notch-vpn-teste-" + [guid]::NewGuid().ToString('N').Substring(0, 8)
try {
    $hk = [Microsoft.Win32.Registry]::CurrentUser
    $ssl = $hk.CreateSubKey("$fortiBase\FortiClient\Sslvpn\Tunnels\SENTINELA-SSL"); $ssl.SetValue('Server', $SENT_SERVER); $ssl.SetValue('Username', 'SENTINELA-USUARIO'); $ssl.Dispose()
    $ipsec = $hk.CreateSubKey("$fortiBase\FortiClient\IPSec\Tunnels\SENTINELA-IPSEC"); $ipsec.SetValue('Server', $SENT_SERVER); $ipsec.Dispose()
    $read = @(Read-VpnFortiTunnelNames @(@{ hive = 'CurrentUser'; path = "$fortiBase\FortiClient" }, @{ hive = 'LocalMachine'; path = "SOFTWARE\notch-vpn-nao-existe-$([guid]::NewGuid().ToString('N'))" }))
    Check 'FortiClient: lê só os nomes das subchaves SSL e IPsec (chave inexistente não dá erro)' (@($read | ForEach-Object { "$($_.type):$($_.name)" } | Sort-Object) -join '|') 'ipsec:SENTINELA-IPSEC|ssl:SENTINELA-SSL'
    Check 'FortiClient: nenhum valor (servidor, usuário) chega ao resultado' (($read | ConvertTo-Json -Compress) -match "$SENT_SERVER|SENTINELA-USUARIO") $false
} finally { [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKeyTree($fortiBase, $false) }
Check 'FortiClient: a chave temporária foi apagada' ($null -eq [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($fortiBase)) $true
$ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR 'vpn.ps1'), [ref]$null, [ref]$null)
$fortiFn = $ast.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Read-VpnFortiTunnelNames' }, $true).Extent.Text
Check 'FortiClient: a função dos túneis não tem GetValue nem Get-ItemProperty' ($fortiFn -match 'GetValue|Get-ItemProperty|ItemProperty') $false
Check 'FortiClient: só GetSubKeyNames' ($fortiFn -match 'GetSubKeyNames') $true

# ----- 4c. conexões: estado, ids, ordem e limites -----
Reset-Test
$script:fakeForti = @(@{ name = 'zeta'; type = 'ssl' }, @{ name = 'Alfa'; type = 'ipsec' }, @{ name = 'Alfa'; type = 'ipsec' }, @{ name = 'alfa'; type = 'ssl' })
$script:fakeRoots = @($userRoot); $script:vpnProfileCache = @{}
$script:fakeApps = @{ forticlient = 'C:\falso\FortiClient.exe' }
$items = @(Get-VpnItems (Get-Probe))
$conns = @(Get-VpnConnections $items)
$fortiId = ($items | Where-Object { $_.kind -eq 'fortinet' }).id
$fortiConns = @($conns | Where-Object { $_.client -eq $fortiId })
Check 'conexões do FortiClient: repetido por tipo+nome some (o mesmo nome em SSL e IPsec fica), ordem por nome' (($fortiConns | ForEach-Object { "$($_.type):$($_.name)" }) -join '|') 'ipsec:Alfa|ssl:alfa|ssl:zeta'
Check 'conexões: ids c<N>, únicos e iguais entre duas leituras' @((($conns | Where-Object { $_.id -cmatch '^c\d{1,4}$' }).Count -eq $conns.Count), (@($conns | ForEach-Object { $_.id } | Select-Object -Unique).Count -eq $conns.Count), (((@(Get-VpnConnections $items) | ForEach-Object { $_.id }) -join ',') -eq (($conns | ForEach-Object { $_.id }) -join ','))) @($true, $true, $true)
Check 'conexões: campos de cada uma' ((@($conns)[0].Keys | Sort-Object) -join ',') 'client,error,id,name,state,type'
Check 'conexões: todas desligadas com as placas Down' (@($conns | Where-Object { $_.state -ne 'off' }).Count) 0
Check 'conexões: FortiClient Up com várias = unknown; o OpenVPN continua off' ((@(Get-VpnConnections @(Get-VpnItems (Get-Probe 'Up'))) | ForEach-Object { $_.state } | Select-Object -Unique) -join ',') 'unknown,off'
$script:fakeForti = @(@{ name = 'unica'; type = 'ssl' })
$script:vpnFortiCache = $null
Check 'conexões: Up com uma conexão só = on' ((@(Get-VpnConnections @(Get-VpnItems (Get-Probe 'Up')) | Where-Object { $_.type -eq 'ssl' }) | ForEach-Object { $_.state }) -join ',') 'on'
Check 'conexões: o OpenVPN lista os nomes dos .ovpn (tipo ovpn)' ((@($conns | Where-Object { $_.type -eq 'ovpn' }) | Select-Object -First 2 | ForEach-Object { $_.name }) -join '|') 'client|fundo'
# cache do registro: 10 s
$script:fakeForti = @(@{ name = 'nova'; type = 'ssl' })
Check 'FortiClient: dentro de 10 s usa o cache; -Force ou 10 s depois relê' @((@(Get-VpnFortiTunnels).Count), (@(Get-VpnFortiTunnels -Force)[0].name), (& { $script:clock = $script:clock.AddSeconds(11); $script:fakeForti = @(@{ name = 'a'; type = 'ssl' }, @{ name = 'b'; type = 'ssl' }); @(Get-VpnFortiTunnels).Count })) @(1, 'nova', 2)
# limites: 40 por cliente, 60 no total, nome limpo
$script:fakeForti = 1..50 | ForEach-Object { @{ name = ('f{0:00}' -f $_); type = 'ssl' } }
$script:vpnFortiCache = $null
$script:fakeRoots = @($userRoot); $script:vpnProfileCache = @{}
$big = @(Get-VpnConnections @(Get-VpnItems (Get-Probe)) -Force)
Check 'limite: até 40 conexões por cliente' (@($big | Where-Object { $_.client -eq $fortiId }).Count) 40
Check 'limite: até 60 no total' ($big.Count -le 60) $true
$script:fakeForti = @(@{ name = "  feio`tcom`r`ncontrole " + ('x' * 80); type = 'ssl' }); $script:vpnFortiCache = $null
$ugly = @(Get-VpnConnections @(Get-VpnItems (Get-Probe)) -Force | Where-Object { $_.type -eq 'ssl' })[0].name
Check 'nome da conexão: sem controle e até 60 caracteres' @(($ugly -cmatch '\p{Cc}'), ($ugly.Length -le 60), $ugly.StartsWith('feio')) @($false, $true, $true)
$script:fakeForti = @(); $script:fakeApps = @{}; $script:fakeRoots = @(); $script:vpnFortiCache = $null; $script:vpnProfileCache = @{}

# ----- 5. mensagem: só nome e estado -----
Reset-Test
$cleanRoot = Join-Path $DATA 'limpa\OpenVPN\config'
$null = New-Item -ItemType Directory -Force -Path $cleanRoot
Put (Join-Path $cleanRoot 'um.ovpn'); Put (Join-Path $cleanRoot 'dois.ovpn')
$script:fakeRoots = @($cleanRoot)
$script:fakeForti = @(@{ name = 'trabalho'; type = 'ssl' }, @{ name = 'filial'; type = 'ipsec' })
$script:fakeApps = @{ forticlient = 'C:\falso\FortiClient.exe' }
$script:vpnProfileCache = @{}; $script:vpnFortiCache = $null
$script:fakeNics = (Get-Probe 'Up') + @((New-Nic 'WireGuard Tunnel' 'Down' $SENT_TUNNEL))
$msg = (Get-VpnMessage) | ConvertTo-Json -Compress -Depth 6 | ConvertFrom-Json
Check 'mensagem: tipo, disponível e sem motivo' @($msg.type, $msg.available, ($null -eq $msg.reason)) @('vpn', $true, $true)
Check 'mensagem: três linhas, ligada primeiro' (@($msg.items | ForEach-Object { "$($_.kind):$($_.state)" })) @('fortinet:on', 'openvpn:off', 'wireguard:off')
Check 'mensagem: control app só no FortiClient (com o app) e error sempre null' (@($msg.items | ForEach-Object { "$($_.kind):$($_.control):$($_.error)" })) @('fortinet:app:', 'openvpn:none:', 'wireguard:none:')
Check 'mensagem: campos de cada linha' ((@($msg.items)[0].PSObject.Properties.Name | Sort-Object) -join ',') 'active,control,error,id,kind,name,state'
Check 'mensagem: o OpenVPN leva o número de perfis (2) e o WireGuard não leva' @((@($msg.items | Where-Object { $_.kind -eq 'openvpn' })[0].profiles), (@($msg.items | Where-Object { $_.kind -eq 'wireguard' })[0].PSObject.Properties.Name -contains 'profiles')) @(2, $false)
Check 'mensagem: as 4 conexões (2 do FortiClient e 2 do OpenVPN), cada uma com o id do cliente dela' ((@($msg.connections) | ForEach-Object { $c = $_; "$(@($msg.items | Where-Object { $_.id -eq $c.client })[0].kind):$($c.type):$($c.name):$($c.state)" } | Sort-Object) -join '|') 'fortinet:ipsec:filial:unknown|fortinet:ssl:trabalho:unknown|openvpn:ovpn:dois:off|openvpn:ovpn:um:off'
Check 'mensagem: campos de cada conexão' ((@($msg.connections)[0].PSObject.Properties.Name | Sort-Object) -join ',') 'client,error,id,name,state,type'
$raw = (Get-VpnMessage) | ConvertTo-Json -Compress -Depth 6
Check 'mensagem: nenhum servidor, arquivo nem Tailscale, nem caminho' ($raw -match "$SENT_SERVER|$SENT_FILE|Tailscale|\.ovpn|\\|[A-Za-z]:/|notch-vpn-teste") $false
Check 'mensagem sem VPN nenhuma: disponível e vazia' (& { $script:fakeNics = @(Get-Noise); $script:fakeApps = @{}; $m = (Get-VpnMessage) | ConvertTo-Json -Compress -Depth 6 | ConvertFrom-Json; @($m.available, @($m.items).Count, @($m.connections).Count) }) @($true, 0, 0)
Check 'mensagem em JSON: connections sempre é lista (vazia vira [])' ((Get-VpnMessage | ConvertTo-Json -Compress -Depth 6) -match '"connections":\[\]') $true
$script:fakeApps = @{ forticlient = 'C:\falso\FortiClient.exe' }

# ----- 6. vigia: sem vpnWatch nada é lido -----
Reset-Test
$script:fakeNics = Get-Probe
Update-Vpn; Update-Vpn; Update-Vpn
Send-Vpn -Force
Check 'sem vpnWatch: o tique do timer não lê' $script:nicCalls 1   # só o Send-Vpn explícito acima; Update-Vpn nunca leu
Reset-Test
Update-Vpn; Update-Vpn
Check 'sem vpnWatch: nenhum leitor chamado, nenhuma mensagem' @($script:nicCalls, $script:sent.Count, $script:vpnTimer.IsEnabled) @(0, 0, $false)
Set-Watch $true
Check 'vpnWatch on: lê na hora e manda' @($script:nicCalls, $script:sent.Count, $script:vpnTimer.IsEnabled) @(1, 1, $true)
Check 'vpnWatch on: timer de 2 s' $script:vpnTimer.Interval.TotalMilliseconds 2000
Update-Vpn
Check 'tique sem mudança: lê mas não manda de novo' @($script:nicCalls, $script:sent.Count) @(2, 1)
$script:fakeNics = Get-Probe 'Up'
Update-Vpn
Check 'tique com mudança: manda' @($script:nicCalls, $script:sent.Count, (Last-Vpn).items[0].state) @(3, 2, 'on')
Check 'log: só números, uma linha por mudança' ($script:logLines -join '|') 'VPN: 2 na lista, 0 ligadas, 4 conexões|VPN: 2 na lista, 1 ligadas, 4 conexões'
Set-Watch $false
Check 'vpnWatch off: timer parado' $script:vpnTimer.IsEnabled $false
$calls = $script:nicCalls
Update-Vpn; Update-Vpn
Check 'vpnWatch off: nada é lido' $script:nicCalls $calls
Set-Watch $true
Check 'vpnWatch on de novo: manda mesmo igual (a tela acabou de abrir)' ($script:sent.Count) 3
Invoke-VpnAction ([pscustomobject]@{ type = 'vpnWatch' })
Invoke-VpnAction ([pscustomobject]@{ type = 'vpnWatch'; on = 'sim' })
Check 'on que não é booleano: ignorado (continua ligado)' @($script:vpnWatching, $script:vpnTimer.IsEnabled) @($true, $true)

# ----- 7. ready zera o vigia; interface não pronta não lê -----
Reset-VpnWatch
Check 'ready: vigia zerado e timer parado' @($script:vpnWatching, $script:vpnTimer.IsEnabled) @($false, $false)
$calls = $script:nicCalls
Update-Vpn
Check 'depois do ready, sem assinante, nada é lido' $script:nicCalls $calls
Set-Watch $true
$script:uiReady = $false
$calls = $script:nicCalls; $before = $script:sent.Count
Update-Vpn
Check 'interface não pronta: não lê nem manda' @($script:nicCalls, $script:sent.Count) @($calls, $before)
$script:uiReady = $true
Stop-Vpn
Check 'Stop-Vpn: para tudo' @($script:vpnWatching, $script:vpnTimer.IsEnabled) @($false, $false)

# ----- 8. leitura que falha -----
Reset-Test
$script:VPN_READERS.nics = { $script:nicCalls++; throw [System.InvalidOperationException]::new("falhou $SENT_TUNNEL") }
Set-Watch $true; Update-Vpn; Update-Vpn
Check 'leitura falhou: disponível false, motivo error, lista vazia' @((Last-Vpn).available, (Last-Vpn).reason, @((Last-Vpn).items).Count) @($false, 'error', 0)
Check 'leitura falhou: só o tipo da exceção no log, uma vez' ($script:logLines -join '|') 'VPN: leitura falhou (InvalidOperationException)'
Check 'leitura falhou: repetida não manda de novo' $script:sent.Count 1
$script:VPN_READERS.nics = { $script:nicCalls++; $script:fakeNics }
$script:fakeNics = Get-Probe
Update-Vpn
Check 'voltou a ler: disponível de novo' @((Last-Vpn).available, @((Last-Vpn).items).Count) @($true, 2)
Stop-Vpn

# ----- 8b. vpnOpenApp: abre o app do FortiClient com um abridor falso -----
Reset-Test
$script:fakeNics = Get-Probe 'Down'
$script:fakeForti = @(@{ name = $SENT_TUNNEL; type = 'ssl' })
$script:fakeApps = @{ forticlient = 'C:\falso\FortiClient.exe' }
$script:fakeRoots = @($cleanRoot); $script:vpnProfileCache = @{}
Set-Watch $true
$last = Last-Vpn
$fcId = @($last.items | Where-Object { $_.kind -eq 'fortinet' })[0].id
$ovId = @($last.items | Where-Object { $_.kind -eq 'openvpn' })[0].id
$fcConn = @($last.connections | Where-Object { $_.client -eq $fcId })[0].id
$ovConn = @($last.connections | Where-Object { $_.client -eq $ovId })[0].id
function Open-App($id) { Invoke-VpnAction ([pscustomobject]@{ type = 'vpnOpenApp'; id = $id }) }
Open-App $fcId
Check 'vpnOpenApp com o id do cliente: abre o exe do FortiClient' @($script:opened.Count, $script:opened[0]) @(1, 'C:\falso\FortiClient.exe')
Check 'vpnOpenApp: o log só diz que abriu' ($script:logLines | Where-Object { $_ -like 'VPN: Forti*' }) 'VPN: FortiClient aberto (notch)'
Open-App $fcConn
Check 'vpnOpenApp repetido em menos de 3 s: ignorado' @($script:opened.Count, ($script:logLines -contains 'VPN: pedido ignorado (outro em andamento)')) @(1, $true)
$script:clock = $script:clock.AddSeconds(4)
Open-App $fcConn
Check 'vpnOpenApp com o id de uma conexão do FortiClient (depois de 3 s): abre' $script:opened.Count 2
$script:clock = $script:clock.AddSeconds(4)
Open-App $ovId; Open-App $ovConn
Check 'vpnOpenApp no OpenVPN (sem controle app), cliente ou conexão: ignorado' @($script:opened.Count, @($script:logLines | Where-Object { $_ -eq 'VPN: pedido ignorado (sem controle)' }).Count) @(2, 2)
Open-App 'v999'; Open-App 'c999'; Open-App 'x1'; Open-App 'v1; calc'; Open-App ''
Invoke-VpnAction ([pscustomobject]@{ type = 'vpnOpenApp' })
Invoke-VpnAction ([pscustomobject]@{ type = 'vpnOpenApp'; id = 7 })
Check 'vpnOpenApp com id desconhecido ou fora do formato (ou sem id, ou número): ignorado' @($script:opened.Count, @($script:logLines | Where-Object { $_ -eq 'VPN: pedido ignorado (id desconhecido)' }).Count) @(2, 7)
$script:clock = $script:clock.AddSeconds(4)
$script:VPN_OPENER = { param([string]$exe) throw [System.InvalidOperationException]::new("falhou $SENT_TUNNEL em $exe") }
Open-App $fcId
Check 'abridor que falha: só o tipo da exceção no log' ($script:logLines | Where-Object { $_ -like 'VPN: FortiClient não abriu*' }) 'VPN: FortiClient não abriu (InvalidOperationException)'
$script:VPN_OPENER = { param([string]$exe) $script:opened.Add($exe) }
$script:clock = $script:clock.AddSeconds(4)
$script:fakeApps = @{}
Open-App $fcId
Check 'app que sumiu depois da lista: não abre e o log diz' @($script:opened.Count, ($script:logLines -contains 'VPN: FortiClient não abriu (app não encontrado)')) @(2, $true)
Check 'log do abrir: nunca o nome da conexão' (($script:logLines -join "`n") -match [regex]::Escape($SENT_TUNNEL)) $false
Reset-VpnWatch
Open-App $fcId
Check 'depois do ready (lista zerada) o pedido antigo é ignorado' $script:opened.Count 2
Check 'sem vpnWatch não abre nada de verdade (o abridor é o falso)' @($script:vpnWatching) @($false)
Stop-Vpn
$script:fakeForti = @(); $script:fakeApps = @{}; $script:fakeRoots = @()

# ----- 9. nenhum nome no log, nada de arquivo, processo ou WMI no código -----
$script:fakeNics = (Get-Probe 'Up') + @((New-Nic 'WireGuard Tunnel' 'Up' $SENT_TUNNEL))
Reset-Test
Set-Watch $true; Update-Vpn
$script:fakeNics = Get-Probe
Update-Vpn
Stop-Vpn
Check 'log: só linhas de números (nenhum nome)' (@($script:logLines | Where-Object { $_ -cnotmatch '^VPN: \d+ na lista, \d+ ligadas, \d+ conexões$' }).Count) 0
Check 'log: o nome do túnel nunca aparece' (($script:logLines -join "`n") -match [regex]::Escape($SENT_TUNNEL)) $false
$lastFns = @('Initialize-VpnLast', 'Save-VpnLast') | ForEach-Object { $name = $_; $ast.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true).Extent.Text }   # a "última usada" (E1) lê e grava o vpn.json: só ela
$code = (Get-Content -LiteralPath (Join-Path $HOST_DIR 'vpn.ps1') -Encoding UTF8 | Where-Object { $_.Trim() -notmatch '^#' } | ForEach-Object { ($_ -split '\s#\s')[0] }) -join "`n"
$code = ($code -split "`n" | Where-Object { $_ -notmatch 'Add-Type -TypeDefinition' }) -join "`n"   # a linha que compila o vpn.cs lê o arquivo C# do próprio notch
foreach ($fn in $lastFns) { $code = $code.Replace((($fn.Replace("`r", '') -split "`n") | Where-Object { $_.Trim() -notmatch '^#' } | ForEach-Object { ($_ -split '\s#\s')[0] }) -join "`n", '') }
Check 'código sem leitura de conteúdo de arquivo, WMI, Get-NetAdapter nem processo externo (fora o abridor)' ([regex]::IsMatch($code, 'ReadAll|Get-Content|StreamReader|OpenRead|File\]::Open|Select-String|ConvertFrom-Json|Get-ChildItem|Process\]::Start|ProcessStartInfo|Get-NetAdapter|Get-CimInstance|Get-WmiObject|Win32_|Invoke-Expression|\biex\b|rasdial|rasphone|Get-VpnConnection\b|Get-ItemProperty')) $false
Check 'código: Start-Process só no abridor e no executor do OpenVPN GUI (uma vez cada)' ([regex]::Matches($code, 'Start-Process').Count) 2
Check 'código: a última usada (E1) só mexe no vpn.json da pasta de dados e nunca grava o nome' @(([regex]::Matches(($lastFns -join ''), 'ReadAllText|WriteAllText').Count), (($lastFns -join '') -match 'Get-VpnLastPath'), (($lastFns -join '') -match 'v = 1;.*\$name')) @(2, $true, $false)
Check 'código: GetFiles e GetDirectories só na listagem de pasta (o nome do arquivo, nunca o conteúdo)' @(([regex]::Matches($code, 'GetFiles').Count), ([regex]::Matches($code, 'GetDirectories').Count)) @(1, 1)
$regFn = $ast.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-VpnRegText' }, $true).Extent.Text
Check 'código: GetValue só em Get-VpnRegText (configuração do OpenVPN GUI), nunca no FortiClient' @(([regex]::Matches($code, 'GetValue').Count), ([regex]::Matches($regFn, 'GetValue').Count)) @(1, 1)
Check 'código lê placas pelo .NET' ($code -match 'NetworkInterface\]::GetAllNetworkInterfaces') $true
$head = [IO.File]::ReadAllBytes((Join-Path $HOST_DIR 'vpn.ps1'))[0..2]
Check 'vpn.ps1 tem BOM UTF-8' (($head | ForEach-Object { '{0:X2}' -f $_ }) -join '') 'EFBBBF'
Check 'C# da leitura B: vpn.cs existe, está no cs-bundle e o vpn.ps1 só compila se não veio no bundle' @((Test-Path -LiteralPath (Join-Path $HOST_DIR 'vpn.cs')), ((Get-Content -LiteralPath (Join-Path $HOST_DIR 'cs-bundle.ps1') -Raw) -match "'vpn\.cs'"), ((Get-Content -LiteralPath (Join-Path $HOST_DIR 'vpn.ps1') -Raw) -match "csBundled -notcontains 'vpn\.cs'")) @($true, $true, $true)

# ----- 10. capacidade e ligação no host -----
Check 'capacidade vpn: fixa em true no Windows' (Get-OneCapability 'vpn') $true
$main = Get-Content -LiteralPath (Join-Path $HOST_DIR 'notch2.ps1') -Raw
Check 'notch2.ps1: trata vpnConnect, vpnDisconnect e vpnCancel' ($main -match "'vpnConnect', 'vpnDisconnect', 'vpnCancel' \} \{ Invoke-VpnAction") $true
Check 'notch2.ps1: carrega o vpn.ps1, trata vpnWatch, zera no ready e para ao fechar' @(($main -match "'vpn\.ps1'"), ($main -match "'vpnWatch'\s+\{ Invoke-VpnAction"), ($main -match "'ready'\s+\{ Reset-VpnWatch"), ($main -match 'Stop-Tailscale; Stop-Vpn')) @($true, $true, $true, $true)

# ----- 11. leitores de verdade (só leitura das placas do .NET, ~26 ms; nada é ligado, aberto nem gravado) -----
$real = @(& $REAL_READERS.nics)
Check 'leitor real de placas: devolve placas com os cinco campos, tudo texto' @(($real.Count -gt 0), ((@($real[0].PSObject.Properties.Name) -join ',') -ceq 'Id,Name,Description,Type,Status'), ($real[0].Description -is [string])) @($true, $true, $true)
Check 'leitor real de placas: o Tailscale nunca vira linha' (@(ConvertTo-VpnAdapterItems $real | Where-Object { $_.name -match 'Tailscale' }).Count) 0
$realSettings = & $REAL_READERS.ovpnSettings
Check 'leitor real do OpenVPN GUI: duas pastas e uma extensão válida' @(@($realSettings.roots).Count, ([string]$realSettings.ext -match '^[A-Za-z0-9]{1,10}$')) @(2, $true)
$realApp = & $REAL_READERS.appPath 'forticlient'
Check 'leitor real do app: caminho do .exe ou nada (só olha se o arquivo existe)' (($null -eq $realApp) -or ([string]$realApp -match 'FortiClient\.exe$')) $true
$realForti = @(& $REAL_READERS.fortiTunnels)
Check 'leitor real do FortiClient: não dá erro (só nomes de subchaves)' ($realForti.Count -ge 0) $true

# ----- 12. VP3: ligar e desligar o OpenVPN pelo OpenVPN GUI (executor, processos e trava falsos: nunca roda o openvpn-gui nem lê processo de verdade) -----
Check 'Test-VpnProfileName: nomes bons' @((Test-VpnProfileName 'trabalho'), (Test-VpnProfileName 'Filial São Paulo 2'), (Test-VpnProfileName ('x' * 255))) @($true, $true, $true)
Check 'Test-VpnProfileName: vazio, aspas, controle, barra no fim, começa com "-" e 256 caracteres' @((Test-VpnProfileName ''), (Test-VpnProfileName 'a"b'), (Test-VpnProfileName "a`tb"), (Test-VpnProfileName 'abc\'), (Test-VpnProfileName '-x'), (Test-VpnProfileName ('x' * 256))) @($false, $false, $false, $false, $false, $false)
Check 'linha de comando: --config entre aspas, caminho e extensão saem' (Get-VpnProfileFromCommandLine '"C:\Program Files\OpenVPN\bin\openvpn.exe" --config "C:\Users\g\OpenVPN\config\Filial SP\filial sp.ovpn" --service x 0') 'filial sp'
Check 'linha de comando: --config sem aspas e com barra normal' (Get-VpnProfileFromCommandLine 'openvpn.exe --config C:/cfg/um.ovpn --verb 3') 'um'
Check 'linha de comando: sem --config ou vazia = nada' @((Get-VpnProfileFromCommandLine 'openvpn.exe --version'), (Get-VpnProfileFromCommandLine ''), (Get-VpnProfileFromCommandLine $null)) @($null, $null, $null)

Reset-Test
$vp3Root = Join-Path $DATA 'vp3\OpenVPN\config'
$null = New-Item -ItemType Directory -Force -Path $vp3Root
Put (Join-Path $vp3Root 'um.ovpn'); Put (Join-Path $vp3Root 'dois.ovpn'); Put (Join-Path $vp3Root '-inicio.ovpn')
$script:fakeRoots = @($vp3Root); $script:vpnProfileCache = @{}
$script:fakeForti = @(@{ name = 'trabalho'; type = 'ssl' }); $script:vpnFortiCache = $null
$GUI = 'C:\falso\OpenVPN\bin\openvpn-gui.exe'
$script:fakeApps = @{ openvpn = $GUI; forticlient = 'C:\falso\FortiClient.exe' }
$script:fakeNics = Get-Probe
# trava e processos falsos (a leitura B)
$REAL_PROC = $script:VPN_PROC_READERS
$script:procBlocked = $false; $script:procList = @{}; $script:procCalls = 0
$script:VPN_PROC_READERS = @{
    blocked  = { $script:procBlocked }
    procPids = { @($script:procList.Keys) }
    procCmd  = { param([int]$procId) $script:procCalls++; $script:procList[$procId] }
}
function Req([string]$type, [string]$id) { Invoke-VpnAction ([pscustomobject]@{ type = $type; id = $id }) }
function Conn([string]$name) { @((Last-Vpn).connections | Where-Object { $_.name -ceq $name })[0] }
function OvItem { @((Last-Vpn).items | Where-Object { $_.kind -eq 'openvpn' })[0] }
function Tick-Seconds([int]$s) { $script:clock = $script:clock.AddSeconds($s) }

Set-Watch $true
Check 'control: toggle no OpenVPN com o openvpn-gui.exe; app no FortiClient' (((Last-Vpn).items | ForEach-Object { "$($_.kind):$($_.control)" }) -join ',') 'fortinet:app,openvpn:toggle'
Check 'sem o openvpn-gui.exe: o OpenVPN fica none' (& { $script:fakeApps = @{}; $r = (@(Get-VpnItems (Get-Probe)) | Where-Object { $_.kind -eq 'openvpn' }).control; $script:fakeApps = @{ openvpn = $GUI; forticlient = 'C:\falso\FortiClient.exe' }; $r }) 'none'
$um = (Conn 'um').id; $dois = (Conn 'dois').id; $ovId = (OvItem).id; $fcConn = @((Last-Vpn).connections | Where-Object { $_.type -eq 'ssl' })[0].id

# ligar: pedido, "conectando", placa sobe, "ligada" (leitura A)
Req 'vpnConnect' $um
Check 'ligar: o executor recebe exatamente --command connect "um" e o exe do GUI' ($script:ran -join '|') "$GUI|--command connect `"um`""
Check 'ligar: a conexão e o cliente ficam conectando na hora; a mensagem manda só ids' @((Conn 'um').state, (OvItem).state, $script:vpnPendTimer.IsEnabled, $script:vpnPendTimer.Interval.TotalMilliseconds) @('connecting', 'connecting', $true, 1000)
Check 'ligar: a outra conexão continua desligada' (Conn 'dois').state 'off'
$script:fakeNics = Get-Probe 'Down' 'Up'
Tick-Seconds 7; Update-Vpn
Check 'ligar: placa subiu = a conexão pedida está ligada, a outra não, nada fora do notch' @((Conn 'um').state, (Conn 'dois').state, (OvItem).state, ($null -eq (OvItem).untracked), $script:vpnPending.Count) @('on', 'off', 'on', $true, 0)
Check 'ligar: o log diz o pedido e o resultado em segundos, sem nome' (($script:logLines | Where-Object { $_ -like 'VPN: ligar*' }) -join '|') 'VPN: ligar OpenVPN (notch) pedido|VPN: ligar OpenVPN (notch) ok em 7s'
Update-VpnPending
Check 'pendência resolvida: o timer de 1 s para sozinho' $script:vpnPendTimer.IsEnabled $false

# um pedido por vez e ids que não valem
$script:ran.Clear()
Req 'vpnConnect' $dois
Req 'vpnConnect' $um
Check 'durante um pedido, o outro é ignorado' @($script:ran.Count, ($script:logLines -contains 'VPN: pedido ignorado (outro em andamento)')) @(1, $true)
Req 'vpnCancel' $um
Check 'cancelar conexão que não está conectando: ignorado' ($script:logLines -contains 'VPN: pedido ignorado (nada em andamento)') $true
$script:ran.Clear(); $script:vpnPending = @{}
Req 'vpnConnect' 'c9999'; Req 'vpnConnect' $ovId; Req 'vpnConnect' 'x1'; Req 'vpnConnect' 'v1; calc'; Req 'vpnConnect' ''; Req 'vpnDisconnect' 'x1'
Invoke-VpnAction ([pscustomobject]@{ type = 'vpnConnect' }); Invoke-VpnAction ([pscustomobject]@{ type = 'vpnConnect'; id = 7 })
Check 'id desconhecido, de cliente (no ligar), fora do formato, sem id ou número: nada roda' @($script:ran.Count, @($script:logLines | Where-Object { $_ -eq 'VPN: pedido ignorado (id desconhecido)' }).Count) @(0, 8)
Req 'vpnConnect' $fcConn
Check 'ligar numa conexão do FortiClient: sem controle, nada roda' @($script:ran.Count, ($script:logLines -contains 'VPN: pedido ignorado (sem controle)')) @(0, $true)
Check 'o nome "-inicio" (começa com hífen) não vai para o GUI: ignorado e a linha mostra falha' (& { $id = (Conn '-inicio').id; Req 'vpnConnect' $id; @($script:ran.Count, (Conn '-inicio').error) }) @(0, 'failed')
$script:vpnConnRaw[$um] = 'a"b'; Req 'vpnConnect' $um
Check 'nome com aspas (na memória) não vai para o GUI' $script:ran.Count 0
$script:vpnConnRaw[$um] = 'um'

# desligar uma conexão e todas
$script:ran.Clear(); Tick-Seconds 1
Req 'vpnDisconnect' $um
Check 'desligar: --command disconnect "um"; a conexão fica desconectando' @(($script:ran -join '|'), (Conn 'um').state, (OvItem).state) @("$GUI|--command disconnect `"um`"", 'disconnecting', 'disconnecting')
$script:fakeNics = Get-Probe 'Down' 'Down'
Tick-Seconds 3; Update-Vpn
Check 'desligar: placa caiu = desligada e a atribuição sumiu' @((Conn 'um').state, (OvItem).state, $script:vpnAttrib.Count, $script:vpnPending.Count) @('off', 'off', 0, 0)
Req 'vpnDisconnect' $um
Check 'desligar o que não está ligado: ignorado' ($script:logLines -contains 'VPN: pedido ignorado (nada ligado)') $true
Req 'vpnDisconnect' $ovId
Check 'desligar todas sem nada ligado: ignorado e nada roda' $script:ran.Count 1
Req 'vpnConnect' $um; $script:fakeNics = Get-Probe 'Down' 'Up'; Tick-Seconds 2; Update-Vpn
$script:ran.Clear()
Req 'vpnDisconnect' $ovId
Check 'desligar todas (id do cliente): --command disconnect_all' ($script:ran -join '|') "$GUI|--command disconnect_all"
$script:fakeNics = Get-Probe 'Down' 'Down'; Tick-Seconds 2; Update-Vpn
Check 'desligar todas: tudo desligado' @((Conn 'um').state, (OvItem).state, $script:vpnPending.Count) @('off', 'off', 0)

# cancelar quem está conectando
$script:ran.Clear(); Tick-Seconds 1
Req 'vpnConnect' $dois; Req 'vpnCancel' $dois
Check 'cancelar: manda disconnect do mesmo perfil e encerra a espera' @(($script:ran -join '|'), $script:vpnPending.Count, (Conn 'dois').state, ($script:logLines -contains 'VPN: cancelar')) @("$GUI|--command connect `"dois`"|$GUI|--command disconnect `"dois`"", 0, 'off', $true)

# prazos: 45 s ligando (timeout, ou esperando a janela com a leitura B), 15 s desligando
Tick-Seconds 1; $script:ran.Clear()
Req 'vpnConnect' $um
Tick-Seconds 44; Update-Vpn
Check 'ligar: aos 44 s ainda conectando' (Conn 'um').state 'connecting'
Tick-Seconds 2; Update-Vpn
Check 'ligar: passou de 45 s sem placa e sem processo: timeout na conexão, o cliente volta a desligado' @((Conn 'um').state, (Conn 'um').error, (OvItem).state, $script:vpnPending.Count, ($script:logLines -contains 'VPN: ligar OpenVPN (notch) sem resposta em 45 s')) @('off', 'timeout', 'off', 0, $true)
Tick-Seconds 16; Update-Vpn
Check 'a falha some depois de ~15 s' ($null -eq (Conn 'um').error) $true
Req 'vpnConnect' $um
$script:procList = @{ 4242 = '"C:\Program Files\OpenVPN\bin\openvpn.exe" --config "C:\x\um.ovpn"' }
Tick-Seconds 46; Update-Vpn
Check 'ligar: passou de 45 s com o openvpn.exe do perfil vivo: waitingApp (o GUI espera a senha)' @((Conn 'um').error, ($script:logLines -contains 'VPN: ligar OpenVPN (notch) esperando a janela do app')) @('waitingApp', $true)
$script:procList = @{}; Tick-Seconds 16; Update-Vpn
# desligar sem resposta
$script:fakeNics = Get-Probe; Req 'vpnConnect' $um; $script:fakeNics = Get-Probe 'Down' 'Up'; Tick-Seconds 2; Update-Vpn
Req 'vpnDisconnect' $um
Tick-Seconds 16; Update-Vpn
Check 'desligar: passou de 15 s com a placa ainda Up: timeout' @((Conn 'um').error, ($script:logLines -contains 'VPN: desligar (notch) sem resposta'), $script:vpnPending.Count) @('timeout', $true, 0)

# sem a tela aberta o timer de pendência resolve sozinho, lendo só as placas
Set-Watch $false; Reset-Test
$script:fakeNics = Get-Probe; $script:fakeRoots = @($vp3Root); $script:vpnProfileCache = @{}
Set-Watch $true; $um = (Conn 'um').id; Set-Watch $false
$script:vpnLastClients = @{}; Set-Watch $true; $um = (Conn 'um').id; $ovId = (OvItem).id
Req 'vpnConnect' $um
Set-Watch $false
$before = $script:sent.Count
$script:fakeNics = Get-Probe 'Down' 'Up'; Tick-Seconds 5
Update-VpnPending
Check 'sem a tela aberta: o tique da pendência resolve, o timer para e nada é mandado à interface' @($script:vpnPending.Count, $script:vpnPendTimer.IsEnabled, ($script:sent.Count -eq $before), $script:vpnAttrib.ContainsKey('um')) @(0, $false, $true, $true)
Set-Watch $true
Check 'ao reabrir a tela: o perfil ligado pelo notch continua ligado' (Conn 'um').state 'on'

# atribuição vale 3 min; depois vira "fora do notch" (2 perfis, sem leitura B)
Tick-Seconds 170; Update-Vpn
Check 'atribuição: aos 170 s ainda vale' (Conn 'um').state 'on'
Tick-Seconds 20; Send-Vpn -Force
Check 'atribuição: passou de 3 min: nenhum perfil ligado e 1 placa fora do notch' @((Conn 'um').state, (Conn 'dois').state, (OvItem).untracked, (OvItem).state) @('off', 'off', 1, 'on')
$script:fakeNics = Get-Probe; Send-Vpn -Force
Check 'placa desligada: fora do notch some' ($null -eq (OvItem).untracked) $true
Check 'ligado por fora, com 2 perfis e sem leitura B (sem processos): 1 fora do notch' (& { $script:fakeNics = Get-Probe 'Down' 'Up'; Send-Vpn -Force; $r = (OvItem).untracked; $script:fakeNics = Get-Probe; $r }) 1
Check 'ligado por fora, perfil único: é ele' (& { $script:fakeRoots = @($cleanRoot); $script:vpnProfileCache = @{}; $script:fakeNics = Get-Probe 'Down' 'Up'; $one = Join-Path $DATA 'um-so'; $null = New-Item -ItemType Directory -Force -Path $one; Put (Join-Path $one 'unico.ovpn'); $script:fakeRoots = @($one); $script:vpnProfileCache = @{}; Send-Vpn -Force; $r = (Conn 'unico').state; $script:fakeRoots = @($vp3Root); $script:vpnProfileCache = @{}; $script:fakeNics = Get-Probe; $r }) 'on'

# leitura B
$script:fakeNics = Get-Probe 'Down' 'Up'; Reset-Test
$script:procList = @{ 4242 = '"C:\Program Files\OpenVPN\bin\openvpn.exe" --config "C:\Users\g\OpenVPN\config\dois.ovpn" --service x 0' }
Set-Watch $true
Check 'leitura B: o perfil do --config do openvpn.exe é o ligado, sem pedido do notch' @((Conn 'dois').state, (Conn 'um').state, ($null -eq (OvItem).untracked)) @('on', 'off', $true)
$script:procCalls = 0; $script:procBlocked = $true; Send-Vpn -Force
Check 'Modo Jogo ou anti-cheat: a leitura B nem chama o leitor de processo e cai na leitura A (fora do notch)' @($script:procCalls, (OvItem).untracked) @(0, 1)
$script:procBlocked = $false
$script:procList = @{ 4242 = $null }; $script:procCalls = 0; Send-Vpn -Force
Check 'processo ilegível: cai na leitura A e o log avisa uma vez só' @((OvItem).untracked, @($script:logLines | Where-Object { $_ -eq 'VPN: perfil ligado não identificado (leitura do processo indisponível)' }).Count) @(1, 1)
Send-Vpn -Force
Check 'o aviso de processo ilegível não repete' @($script:logLines | Where-Object { $_ -like 'VPN: perfil ligado*' }).Count 1
$script:procList = @{}; $script:procCalls = 0
Set-Watch $false; Reset-VpnWatch
Check 'sem a tela e sem pedido: Get-VpnLiveProfiles não lê processo algum' @((Get-VpnLiveProfiles).ok, $script:procCalls) @($false, 0)
$script:procList = @{ 1 = 'openvpn.exe --config a.ovpn' }
Check 'sem a tela e sem pedido, mesmo com processo: continua sem ler' @((Get-VpnLiveProfiles).ok, $script:procCalls) @($false, 0)
$script:procList = @{}
$VPN_READ_PROCS_OLD = $VPN_READ_PROCS; $VPN_READ_PROCS = $false; $script:vpnWatching = $true
Check 'leitura B desligada pela constante: não lê' (Get-VpnLiveProfiles).ok $false
$VPN_READ_PROCS = $VPN_READ_PROCS_OLD; $script:vpnWatching = $false
Check 'o leitor de processo de verdade falha sem o tipo carregado e a leitura cai no caminho seguro (sem exceção)' (& { $script:VPN_PROC_READERS = @{ blocked = { $false }; procPids = { @(4242) }; procCmd = { param([int]$procId) throw [System.InvalidOperationException]::new('sem tipo SENTINELA-PROC') } }; $script:vpnWatching = $true; $script:vpnProcWarned = $false; $r = (Get-VpnLiveProfiles).ok; $script:vpnWatching = $false; $r }) $false
Check 'exceção do leitor de processo: o log leva só o tipo' (($script:logLines -join "`n") -match 'SENTINELA-PROC') $false

# última usada (E1)
Reset-Test
$script:VPN_PROC_READERS = @{ blocked = { $script:procBlocked }; procPids = { @($script:procList.Keys) }; procCmd = { param([int]$procId) $script:procCalls++; $script:procList[$procId] } }
$script:fakeNics = Get-Probe; $script:fakeRoots = @($vp3Root); $script:vpnProfileCache = @{}; $script:vpnLast = $null
Remove-Item -LiteralPath (Join-Path $DATA 'vpn.json') -ErrorAction SilentlyContinue
Set-Watch $true
Check 'E1: sem ação do Gustavo o vpn.json não existe e nenhuma conexão tem "última"' @((Test-Path -LiteralPath (Join-Path $DATA 'vpn.json')), @((Last-Vpn).connections | Where-Object { $_.PSObject.Properties.Name -contains 'last' }).Count) @($false, 0)
$um = (Conn 'um').id
Req 'vpnConnect' $um
$vpnJson = Join-Path $DATA 'vpn.json'
$text = [IO.File]::ReadAllText($vpnJson)
$obj = $text | ConvertFrom-Json
Check 'E1: vpn.json = versão, sal e dois hashes de 16 hexadecimais (o do FortiClient vazio)' @($obj.v, ([Convert]::FromBase64String($obj.salt).Length), ($obj.last.openvpn -cmatch '^[0-9a-f]{16}$'), ($null -eq $obj.last.fortinet)) @(1, 16, $true, $true)
Check 'E1: o arquivo nunca tem o nome do perfil, nem o caminho' (($text -match 'ovpn|inicio|SENTINELA|dois|\\') -or ($obj.last.openvpn -eq 'um')) $false
Check 'E1: a conexão usada ganha last: true e só ela' ((@((Last-Vpn).connections | Where-Object { $_.last -eq $true } | ForEach-Object { $_.name })) -join ',') 'um'
$h1 = Get-VpnNameHash 'openvpn' 'um'
$script:vpnLast = $null; Initialize-VpnLast
Check 'E1: relido do arquivo, o mesmo sal dá o mesmo hash, e o hash de outro nome é outro' @((Get-VpnNameHash 'openvpn' 'um'), ((Get-VpnNameHash 'openvpn' 'dois') -ne $h1), ($h1 -eq $obj.last.openvpn)) @($h1, $true, $true)
[IO.File]::WriteAllText($vpnJson, 'lixo{'); $script:vpnLast = $null; Initialize-VpnLast
Check 'E1: arquivo estragado vira sal novo na memória, sem exceção' ([Convert]::FromBase64String($script:vpnLast.salt).Length) 16

# privacidade e prazos no log
Reset-Test
$script:VPN_RUNNER = { param([string]$exe, [string]$arguments) throw [System.InvalidOperationException]::new("falhou $arguments") }
$script:fakeNics = Get-Probe; Set-Watch $true
Req 'vpnConnect' (Conn 'um').id
Check 'executor que falha: só o tipo no log, a conexão mostra falha e não fica pendente' @(($script:logLines | Where-Object { $_ -like 'VPN: OpenVPN não respondeu*' }), (Conn 'um').error, $script:vpnPending.Count) @('VPN: OpenVPN não respondeu (InvalidOperationException)', 'failed', 0)
$script:VPN_RUNNER = { param([string]$exe, [string]$arguments) $script:ran.Add("$exe|$arguments"); @{ ok = $true } }
$script:fakeApps = @{ forticlient = 'C:\falso\FortiClient.exe' }
Check 'app do OpenVPN sumiu depois da lista: não roda e mostra appMissing' (& { Tick-Seconds 20; Send-Vpn -Force; $script:vpnLastClients[(OvItem).id].control = 'toggle'; Req 'vpnConnect' (Conn 'dois').id; @($script:ran.Count, (Conn 'dois').error) }) @(0, 'appMissing')
$raw = (Get-VpnMessage) | ConvertTo-Json -Compress -Depth 6
Check 'mensagem: nenhum argumento de linha de comando, caminho do GUI nem processo' ($raw -match '--command|--config|openvpn-gui|openvpn\.exe|\\') $false
Check 'log inteiro dos pedidos: nenhum nome de perfil' (($script:logLines -join "`n") -match '\bum\b|\bdois\b|inicio') $false
Stop-Vpn
Check 'Stop-Vpn: zera o pedido e para os dois timers' @($script:vpnPending.Count, $script:vpnTimer.IsEnabled, $script:vpnPendTimer.IsEnabled) @(0, $false, $false)
$script:VPN_PROC_READERS = $REAL_PROC
$script:fakeApps = @{}; $script:fakeRoots = @(); $script:fakeForti = @()

# ----- VP5: contagem de VPNs ligadas (cadeado do dock, aviso do Modo Jogo, celular) -----
function Reset-Count { $script:vpnActive = $null; $script:vpnActiveAt = $null; $script:vpnCountStale = $true; $script:nicCalls = 0; $script:gameOn = $null; $script:logLines.Clear(); $script:sent.Clear(); $script:sentJson.Clear() }
$script:VPN_READERS.nics = { $script:nicCalls++; $script:fakeNics }
Reset-Count
$script:fakeNics = Get-Probe 'Up' 'Up' 'Up'
$c = Get-VpnActiveCount
Check 'contagem: soma as placas Up por cliente (FortiClient 1 + OpenVPN 2), o Tailscale e o ruído não entram' @($c.count, ($c.labels -join '+')) @(3, 'FortiClient+OpenVPN')
$script:fakeNics = Get-Probe; $c = Get-VpnActiveCount -Force
Check 'contagem: tudo desligado = 0, sem rótulos' @($c.count, @($c.labels).Count) @(0, 0)
$script:fakeNics = @((New-Nic 'WireGuard Tunnel' 'Up' $SENT_TUNNEL 'Unknown'), (New-Nic 'Cisco AnyConnect Secure Mobility Client Virtual Miniport Adapter' 'Up' 'Ethernet 8'), (New-Nic 'Tailscale Tunnel' 'Up' 'Tailscale' 'Unknown')) + (Get-Noise)
$c = Get-VpnActiveCount -Force
Check 'rótulos são do CLIENTE (WireGuard, Cisco Secure Client), nunca o nome do túnel' @($c.count, ($c.labels -join '+'), (($c | ConvertTo-Json -Compress) -match $SENT_TUNNEL)) @(2, 'WireGuard+Cisco Secure Client', $false)
$script:fakeNics = Get-Probe 'Up'
Reset-Count; $null = Get-VpnActiveCount; $null = Get-VpnActiveCount; $null = Get-VpnActiveCount
Check 'cache: três chamadas seguidas leem as placas uma vez só' $script:nicCalls 1
Tick-Seconds 20; $null = Get-VpnActiveCount
Check 'cache: 20 s depois ainda vale' $script:nicCalls 1
Tick-Seconds 11; $null = Get-VpnActiveCount
Check 'cache: passou de 30 s, relê' $script:nicCalls 2
$script:vpnCountStale = $true; $null = Get-VpnActiveCount
Check 'bandeira da rede (o dock levanta): relê na hora e a abaixa' @($script:nicCalls, $script:vpnCountStale) @(3, $false)
$null = Get-VpnActiveCount -Force
Check '-Force: relê mesmo com o cache fresco' $script:nicCalls 4
$script:gameOn = $true; Tick-Seconds 120; $null = Get-VpnActiveCount
Check 'Modo Jogo ligado: nunca relê por tempo (nada roda no fundo)' $script:nicCalls 4
$script:vpnCountStale = $true; $null = Get-VpnActiveCount
Check 'Modo Jogo ligado: a mudança de rede ainda relê' $script:nicCalls 5
$script:gameOn = $null
$script:VPN_READERS.nics = { $script:nicCalls++; throw [System.InvalidOperationException]::new("falhou $SENT_TUNNEL") }
Reset-Count
Check 'leitor que falha: a contagem lança (o dock e a API pegam e mostram 0 / null), sem nome no log' @((& { try { Get-VpnActiveCount; 'sem erro' } catch { $_.Exception.GetType().Name } }), (($script:logLines -join "`n") -match 'SENTINELA')) @('InvalidOperationException', $false)
$script:VPN_READERS.nics = { $script:nicCalls++; $script:fakeNics }

# quando avisar: só desligado -> ligado (o ready zera para $null: não repete)
Check 'Test-VpnGameStart: $false -> $true avisa; $null -> $true, $true -> $true e desligar não' @((Test-VpnGameStart $false $true), (Test-VpnGameStart $null $true), (Test-VpnGameStart $true $true), (Test-VpnGameStart $true $false), (Test-VpnGameStart $false $false)) @($true, $false, $false, $false, $false)

# o aviso em si
Reset-Count; $script:fakeNics = Get-Probe 'Up' 'Up' 'Up'; Send-VpnGameNotice
$n = @($script:sent | Where-Object { $_.type -eq 'vpnNotice' })
Check 'aviso do Modo Jogo: uma mensagem vpnNotice com a contagem e os rótulos de cliente' @($n.Count, $n[0].count, (@($n[0].names) -join '+')) @(1, 3, 'FortiClient+OpenVPN')
Check 'aviso: log só com o número' @($script:logLines -join '|') 'VPN: aviso do Modo Jogo (3 ligadas)'
Reset-Count; $script:fakeNics = Get-Probe; Send-VpnGameNotice
Check 'sem VPN ligada: nada é mandado nem logado' @($script:sent.Count, $script:logLines.Count) @(0, 0)
Reset-Count; $script:fakeNics = @((New-Nic 'Tailscale Tunnel' 'Up' 'Tailscale' 'Unknown')) + (Get-Noise); Send-VpnGameNotice
Check 'só com o Tailscale ligado: não avisa' $script:sent.Count 0
Reset-Count; $script:fakeNics = @((New-Nic 'WireGuard Tunnel' 'Up' $SENT_TUNNEL 'Unknown'), (New-Nic 'Zscaler Network Adapter' 'Up' 'Ethernet 8'), (New-Nic 'Cloudflare WARP Virtual Adapter' 'Up' 'Ethernet 9'), (New-Nic 'ZeroTier Virtual Port' 'Up' 'Ethernet 10')) + (Get-Noise); Send-VpnGameNotice
$n = @($script:sent | Where-Object { $_.type -eq 'vpnNotice' })
Check 'aviso: até 3 rótulos, e nunca o nome do túnel' @($n[0].count, @($n[0].names).Count, ($script:sentJson -join '' -match $SENT_TUNNEL), ($script:logLines -join '' -match $SENT_TUNNEL)) @(4, 3, $false, $false)
Reset-Count; $script:fakeNics = Get-Probe 'Up'; Send-VpnGameNotice
Check 'um rótulo só: names continua uma lista (JSON com colchetes)' ($script:sentJson -join '' -match '"names":\["FortiClient"\]') $true

# ligação com o notch2.ps1 e o dock (texto: esses arquivos não carregam sozinhos)
$notchSrc = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1'))
Check 'Update-ScreenState: guarda o valor de antes e só chama o aviso quando o Modo Jogo liga' ($notchSrc -match '\$gameWasOff = \$script:gameOn' -and $notchSrc -match 'if \(Test-VpnGameStart \$gameWasOff \$on\) \{ try \{ Send-VpnGameNotice \}') $true
$dockSrc = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'dock.ps1'))
Check 'dock: a mudança de rede levanta a bandeira e o status leva vpn só quando é maior que 0' ($dockSrc -match 'if \(\$changed\) \{ \$script:vpnCountStale = \$true \}' -and $dockSrc -match 'if \(\$vpn -gt 0\) \{ \$s\.vpn = \$vpn \}' -and $dockSrc -match '\$\(\$s\.vpn\)"') $true
$countSrc = (([IO.File]::ReadAllText((Join-Path $HOST_DIR 'vpn.ps1')) -split 'function Get-VpnActiveCount')[1] -split 'function Send-VpnGameNotice')[0]
Check 'vpn.ps1: a contagem não abre processo de outro (só placas do .NET)' ($countSrc -match 'GetProcess|ProcCmd|procPids|procCmd') $false
$script:fakeNics = @(); Reset-Count

# pacote Trabalho desligado (capabilities.ps1): nada é lido
$script:notchSettings = [ordered]@{ pacotes = [ordered]@{ jogos = $true; trabalho = $false } }
Reset-Count; $script:fakeNics = Get-Probe 'Up'
$c = Get-VpnActiveCount -Force
Check 'pacote Trabalho desligado: contagem 0 sem ler as placas' @($c.count, @($c.labels).Count, $script:nicCalls) @(0, 0, 0)
Send-VpnGameNotice
Check '... e o aviso do Modo Jogo não sai' $script:sent.Count 0
$script:notchSettings = $null; $script:fakeNics = @(); Reset-Count

# C# real (só leitura do próprio processo): a mesma chamada que o notch faz no openvpn.exe
$ownCmd = [Notch2.Vpn.ProcCmd]::Read($PID)
Check 'ProcCmd.Read no próprio processo: devolve a linha de comando dele' @(($ownCmd -is [string]), ($ownCmd -match 'powershell')) @($true, $true)
Check 'ProcCmd.Read: pid inválido ou inexistente = nulo, sem exceção' @(([Notch2.Vpn.ProcCmd]::Read(0) -eq $null), ([Notch2.Vpn.ProcCmd]::Read(-5) -eq $null), ([Notch2.Vpn.ProcCmd]::Read(2147483000) -eq $null)) @($true, $true, $true)
Check 'leitor real de processos: lista pids de openvpn.exe (nenhum aqui) e a trava consulta só nomes' @((@(& $REAL_PROC.procPids).Count), ((& $REAL_PROC.blocked) -is [bool])) @(0, $true)

# ----- AD1: aviso "a VPN caiu" (vigia de queda) com placas, relógio, sono, janela, processos e rede falsos: nunca toca VPN, cliente nem placa de verdade -----
$script:procCmdCalls = 0
$script:fakeSlept = [long]100000
$script:fakeFront = 0
$script:fakeFortiPids = @()
$script:fakeOvpnPids = @()
$script:fakeBlocked = $false
$script:fakeLinks = @{ cable = ''; wifi = '192.168.0.10' }
$script:VPN_DROP_READERS = @{ sleptMs = { $script:fakeSlept }; frontPid = { $script:fakeFront }; fortiPids = { @($script:fakeFortiPids) }; links = { $script:fakeLinks } }
$script:VPN_PROC_READERS = @{ blocked = { $script:fakeBlocked }; procPids = { @($script:fakeOvpnPids) }; procCmd = { param([int]$procId) $script:procCmdCalls++; 'openvpn --config SENTINELA-PERFIL.ovpn' } }
$script:gameOn = $false; $script:fullscreen = $false
function Get-Notices { @($script:sent | Where-Object { $_.type -eq 'vpnNotice' }) }
function Get-NoticeCount { @(Get-Notices).Count }
function Advance([double]$seconds) { $script:clock = $script:clock.AddSeconds($seconds) }
function Reset-Quiet { $script:gameOn = $false; $script:fullscreen = $false; $script:fakeBlocked = $false; $script:fakeFront = 0; $script:fakeFortiPids = @(); $script:fakeOvpnPids = @(); $script:fakeSlept = [long]100000; $script:fakeLinks = @{ cable = ''; wifi = '192.168.0.10' } }
# Liga o vigia com o FortiClient e/ou o OpenVPN ligados (a sonda do ThinkPad); $ovpnPids = os openvpn.exe vivos de antes
function New-Drop([string]$fortinet = 'Up', [string]$tap = 'Down', [string]$dco = 'Down', $ovpnPids = @()) {
    $script:fakeApps = @{}
    Reset-Quiet
    Reset-Test
    $script:fakeOvpnPids = @($ovpnPids)
    $script:fakeApps = @{ forticlient = 'C:\falso\FortiClient.exe'; openvpn = 'C:\falso\openvpn-gui.exe' }
    $script:fakeNics = Get-Probe $fortinet $tap $dco
    Start-VpnDropWatch
    $script:logLines.Clear(); $script:sent.Clear(); $script:sentJson.Clear()
}
# Um evento de rede: as placas passam a ser estas; roda o que o NetworkWatch dispararia
function Send-NetEvent($nics) { $script:fakeNics = $nics; Receive-VpnDropNetwork }
function Tick-After([double]$seconds) { Advance $seconds; Invoke-VpnDropTick }

# a regra pura: uma linha da tabela do plano por verificação
function Drop-Facts($over) {
    $f = @{ client = 'fortinet'; notchOff = $false; wakeQuiet = $false; quiet = $false; back = $false; noNet = $false; waitedMs = 10000; linksChanged = $false; sawNoNet = $false; settled = $false; ovpnAlive = $false; fortiFront = $false }
    foreach ($key in $over.Keys) { $f[$key] = $over[$key] }
    $v = Test-VpnDrop $f; "$($v.action):$($v.reason)"
}
Check 'Test-VpnDrop: desligada pelo notch = silêncio' (Drop-Facts @{ notchOff = $true; client = 'openvpn'; ovpnAlive = $true }) 'silent:notch'
Check 'Test-VpnDrop: o PC dormiu = silêncio' (Drop-Facts @{ wakeQuiet = $true }) 'silent:dormiu'
Check 'Test-VpnDrop: jogo, tela cheia ou anti-cheat = silêncio' (Drop-Facts @{ quiet = $true }) 'silent:jogo'
Check 'Test-VpnDrop: voltou sozinha = silêncio' (Drop-Facts @{ back = $true }) 'silent:voltou'
Check 'Test-VpnDrop: sem rede agora = espera' (Drop-Facts @{ noNet = $true; waitedMs = 10000 }) 'wait:sem-rede'
Check 'Test-VpnDrop: sem rede por 120 s = silêncio' (Drop-Facts @{ noNet = $true; waitedMs = 120000 }) 'silent:sem-rede'
Check 'Test-VpnDrop: rede trocada = silêncio' (Drop-Facts @{ linksChanged = $true }) 'silent:rede'
Check 'Test-VpnDrop: a rede acabou de voltar = mais uma espera; depois avisa' @((Drop-Facts @{ sawNoNet = $true }), (Drop-Facts @{ sawNoNet = $true; settled = $true })) @('wait:rede-voltou', 'warn:queda')
Check 'Test-VpnDrop: OpenVPN sem processo vivo = desligado no app = silêncio' (Drop-Facts @{ client = 'openvpn'; ovpnAlive = $false }) 'silent:desligado-no-app'
Check 'Test-VpnDrop: OpenVPN com processo vivo = caiu = avisa' (Drop-Facts @{ client = 'openvpn'; ovpnAlive = $true }) 'warn:queda'
Check 'Test-VpnDrop: FortiClient com a janela dele na frente = silêncio' (Drop-Facts @{ fortiFront = $true }) 'silent:janela-do-cliente'
Check 'Test-VpnDrop: FortiClient, qualquer outro caso = avisa' (Drop-Facts @{}) 'warn:queda'
Check 'Test-VpnDrop: a ordem da tabela (notch vence dormir, dormir vence jogo, jogo vence voltou)' @((Drop-Facts @{ notchOff = $true; wakeQuiet = $true; client = 'openvpn' }), (Drop-Facts @{ wakeQuiet = $true; quiet = $true }), (Drop-Facts @{ quiet = $true; back = $true })) @('silent:notch', 'silent:dormiu', 'silent:jogo')

# quem nasce e quem não nasce
New-Drop
$script:fakeApps = @{}; Stop-VpnDrop; Reset-VpnWatch; $script:nicCalls = 0; Reset-VpnWatch
Check 'sem FortiClient nem OpenVPN instalado o vigia não nasce (e não lê placa)' @(($null -eq $script:vpnDrop), $script:nicCalls, $script:dropWatches.Count) @($true, 0, $script:dropWatches.Count)
$script:fakeApps = @{ openvpn = 'C:\falso\openvpn-gui.exe' }; $before = $script:dropWatches.Count; Reset-VpnWatch
Check 'só o OpenVPN instalado: o vigia nasce' @(($null -ne $script:vpnDrop), ($script:dropWatches.Count - $before)) @($true, 1)
$before = $script:dropWatches.Count; Reset-VpnWatch; Reset-VpnWatch
Check 'dois ready seguidos não criam outro vigia da rede' ($script:dropWatches.Count - $before) 0
$first = $script:dropWatches[$script:dropWatches.Count - 1]
Stop-Vpn
Check 'Stop-Vpn solta tudo: vigia da rede descartado, timer parado, estado zerado' @($first.Disposed, ($null -eq $script:vpnDrop)) @($true, $true)
Stop-Vpn
Check 'Stop-Vpn de novo, sem vigia: não dá erro' ($null -eq $script:vpnDrop) $true

# sem queda: nada acontece e o timer fica parado
New-Drop 'Up' 'Up'
$timer = $script:vpnDrop.timer
Send-NetEvent (Get-Probe 'Up' 'Up')
Check 'rede mudou e as placas seguem iguais: sem suspeita, timer parado, nada mandado' @($script:vpnDrop.suspects.Count, $timer.Enabled, (Get-NoticeCount)) @(0, $false, 0)
Send-NetEvent (Get-Probe 'Up' 'Up' 'Up')
Check 'uma placa a mais (ligou): a base sobe, sem suspeita' @($script:vpnDrop.suspects.Count, $script:vpnDrop.counts.openvpn, (Get-NoticeCount)) @(0, 2, 0)

# FortiClient caiu (qualquer outro caso): confirma em 10 s e avisa
New-Drop
$timer = $script:vpnDrop.timer
Send-NetEvent (Get-Probe 'Down')
Check 'queda do FortiClient: vira suspeita e o timer arma ~10 s; nada mandado ainda' @($script:vpnDrop.suspects.Count, $timer.Enabled, [int]$timer.Interval.TotalSeconds, (Get-NoticeCount)) @(1, $true, 10, 0)
Tick-After 4
Check 'o disparo antes dos 10 s não decide nada' @($script:vpnDrop.suspects.Count, (Get-NoticeCount)) @(1, 0)
Tick-After 7
$n = @(Get-Notices)
Check 'aos 10 s sem motivo: um aviso "dropped" só com o rótulo do cliente' @($n.Count, $n[0].count, (@($n[0].names) -join '+'), $n[0].reason) @(1, 1, 'FortiClient', 'dropped')
Check 'JSON do aviso: names continua lista' ($script:sentJson -join '' -match '"names":\["FortiClient"\]') $true
Check 'log: só "caiu" com o cliente' @($script:logLines -join '|') 'VPN: caiu (FortiClient)'
Check 'suspeita resolvida: nenhuma sobra e o timer para' @($script:vpnDrop.suspects.Count, $timer.Enabled) @(0, $false)
Send-NetEvent (Get-Probe 'Down'); Tick-After 12
Check 'a mesma queda nunca avisa duas vezes (a base passou a ser o que há)' (Get-NoticeCount) 1

# voltou sozinha
New-Drop
Send-NetEvent (Get-Probe 'Down')
$script:fakeNics = Get-Probe 'Up'
Tick-After 10
Check 'voltou sozinha antes dos 10 s: silêncio, e o log diz o motivo' @((Get-NoticeCount), ($script:logLines -join '|')) @(0, 'VPN: queda ignorada (voltou)')

# desligada pelo notch
New-Drop 'Down' 'Up' 'Down' @(100)
$script:fakeOvpnPids = @(100); $script:vpnPending['openvpn'] = @{ action = 'disconnect'; name = 'x'; baseline = 1; at = $script:clock }
Send-NetEvent (Get-Probe 'Down' 'Down'); Tick-After 10
Check 'OpenVPN desligado pelo notch (pedido em andamento): silêncio' @((Get-NoticeCount), ($script:logLines -join '|')) @(0, 'VPN: queda ignorada (notch)')
New-Drop 'Down' 'Up' 'Down' @(100)
$script:vpnNotchOffAt = $script:clock.AddSeconds(-5); $script:vpnPending = @{}
Send-NetEvent (Get-Probe 'Down' 'Down'); Tick-After 10
Check 'OpenVPN desligado pelo notch há 15 s (pedido já resolvido): silêncio' (Get-NoticeCount) 0
New-Drop 'Down' 'Up' 'Down' @(100)
$script:vpnNotchOffAt = $script:clock.AddSeconds(-60); $script:vpnPending = @{}
Send-NetEvent (Get-Probe 'Down' 'Down'); Tick-After 10
Check 'desligar pelo notch há 70 s não explica mais: avisa' (Get-NoticeCount) 1
New-Drop 'Up'
$script:vpnPending['openvpn'] = @{ action = 'disconnectAll'; name = ''; baseline = 1; at = $script:clock }
Send-NetEvent (Get-Probe 'Down'); Tick-After 10
Check 'desligar o OpenVPN pelo notch não cala a queda do FortiClient' (Get-NoticeCount) 1

# dormiu
New-Drop
$script:fakeSlept = [long]100000 + 90000
Send-NetEvent (Get-Probe 'Down'); Tick-After 10
Check 'o PC dormiu (tempo dormindo cresceu 90 s): silêncio' @((Get-NoticeCount), ($script:logLines -join '|')) @(0, 'VPN: queda ignorada (dormiu)')
Send-NetEvent (Get-Probe 'Up'); Tick-After 60
Send-NetEvent (Get-Probe 'Down'); Tick-After 10
Check 'ainda dentro dos 3 min depois de acordar: segue calado' (Get-NoticeCount) 0
Send-NetEvent (Get-Probe 'Up'); Tick-After 200
Send-NetEvent (Get-Probe 'Down'); Tick-After 10
Check 'passados os 3 min: a queda volta a avisar' (Get-NoticeCount) 1
New-Drop
$script:fakeSlept = [long]100000 + 20000
Send-NetEvent (Get-Probe 'Down'); Tick-After 10
Check 'só 20 s de sono (menos que 30 s): não conta como dormiu' (Get-NoticeCount) 1

# jogo, tela cheia, anti-cheat
foreach ($case in @(@{ n = 'Modo Jogo'; set = { $script:gameOn = $true } }, @{ n = 'tela cheia'; set = { $script:fullscreen = $true } }, @{ n = 'anti-cheat rodando'; set = { $script:fakeBlocked = $true } })) {
    New-Drop
    & $case.set
    $script:fakeFront = 777; $script:fakeFortiPids = @(777)
    Send-NetEvent (Get-Probe 'Down'); Tick-After 10
    Check "$($case.n): silêncio, e só atualiza a base" @((Get-NoticeCount), $script:vpnDrop.counts.fortinet, ($script:logLines -join '|')) @(0, 0, 'VPN: queda ignorada (jogo)')
}
New-Drop; $script:fullscreen = $true; $script:fakeFront = 777; $script:fakeFortiPids = @(777); $script:fakeBlocked = $false
$script:frontReads = 0; $realDrop = $script:VPN_DROP_READERS; $script:VPN_DROP_READERS = @{ sleptMs = $realDrop.sleptMs; frontPid = { $script:frontReads++; $script:fakeFront }; fortiPids = $realDrop.fortiPids; links = $realDrop.links }
Send-NetEvent (Get-Probe 'Down'); Tick-After 10
$script:VPN_DROP_READERS = $realDrop
Check 'em tela cheia a janela da frente nem é lida' $script:frontReads 0
Reset-Quiet

# rede trocada e sem rede
New-Drop
$script:fakeLinks = @{ cable = ''; wifi = '10.1.1.7' }
Send-NetEvent (Get-Probe 'Down'); Tick-After 10
Check 'IP do Wi-Fi diferente do de antes: rede trocada, silêncio' @((Get-NoticeCount), ($script:logLines -join '|')) @(0, 'VPN: queda ignorada (rede)')
New-Drop
$script:fakeLinks = @{ cable = ''; wifi = '' }
Send-NetEvent (Get-Probe 'Down'); Tick-After 10
Check 'sem rede agora: espera (nada mandado, suspeita continua)' @((Get-NoticeCount), $script:vpnDrop.suspects.Count, $script:logLines.Count) @(0, 1, 0)
Tick-After 60
Check 'ainda sem rede aos 70 s: segue esperando' @((Get-NoticeCount), $script:vpnDrop.suspects.Count) @(0, 1)
Tick-After 55
Check 'sem rede por mais de 120 s: silêncio' @((Get-NoticeCount), ($script:logLines -join '|')) @(0, 'VPN: queda ignorada (sem-rede)')
New-Drop
$script:fakeLinks = @{ cable = ''; wifi = '' }
Send-NetEvent (Get-Probe 'Down'); Tick-After 10
$script:fakeLinks = @{ cable = ''; wifi = '192.168.0.10' }
Tick-After 10
Check 'a rede voltou com o mesmo IP: espera mais 10 s para o cliente religar sozinho' @((Get-NoticeCount), $script:vpnDrop.suspects.Count) @(0, 1)
Tick-After 10
Check 'ainda sem a VPN depois disso: avisa' @((Get-NoticeCount), ((Get-Notices)[0].names -join '+')) @(1, 'FortiClient')
New-Drop
$script:fakeLinks = @{ cable = ''; wifi = '' }
Send-NetEvent (Get-Probe 'Down'); Tick-After 10
$script:fakeLinks = @{ cable = ''; wifi = '172.16.0.4' }
Tick-After 10
Check 'a rede voltou com outro IP: silêncio' @((Get-NoticeCount), ($script:logLines -join '|')) @(0, 'VPN: queda ignorada (rede)')
New-Drop
$script:fakeLinks = @{ cable = ''; wifi = '' }
Send-NetEvent (Get-Probe 'Down'); Tick-After 10
$script:fakeNics = Get-Probe 'Up'; Tick-After 10
Check 'sem rede e a VPN voltou sozinha: silêncio' @((Get-NoticeCount), ($script:logLines -join '|')) @(0, 'VPN: queda ignorada (voltou)')

# OpenVPN
New-Drop 'Down' 'Up' 'Down' @(100)
Send-NetEvent (Get-Probe 'Down' 'Down'); $script:fakeOvpnPids = @(100); Tick-After 10
$n = @(Get-Notices)
Check 'OpenVPN caiu (placa caiu, o openvpn.exe continua vivo tentando voltar): avisa só "OpenVPN"' @($n.Count, (@($n[0].names) -join '+'), $n[0].reason, ($script:logLines -join '|')) @(1, 'OpenVPN', 'dropped', 'VPN: caiu (OpenVPN)')
New-Drop 'Down' 'Up' 'Down' @(100)
Send-NetEvent (Get-Probe 'Down' 'Down'); $script:fakeOvpnPids = @(); Tick-After 10
Check 'OpenVPN desligado no app dele (o openvpn.exe encerrou): silêncio' @((Get-NoticeCount), ($script:logLines -join '|')) @(0, 'VPN: queda ignorada (desligado-no-app)')
New-Drop 'Down' 'Up' 'Up' @(100, 101)
Send-NetEvent (Get-Probe 'Down' 'Up' 'Down'); $script:fakeOvpnPids = @(100, 101); Tick-After 10
Check 'duas placas, uma caiu e os dois processos seguem vivos (um tentando voltar): avisa' @((Get-NoticeCount), $script:vpnDrop.counts.openvpn) @(1, 1)
New-Drop 'Down' 'Up' 'Up' @(100, 101)
Send-NetEvent (Get-Probe 'Down' 'Up' 'Down'); $script:fakeOvpnPids = @(100); Tick-After 10
Check 'duas placas, uma conexão desligada no app (um processo saiu): silêncio' (Get-NoticeCount) 0
New-Drop 'Down' 'Up' 'Down' @()
Send-NetEvent (Get-Probe 'Down' 'Down'); Tick-After 10
Check 'sem nenhum pid guardado de antes: não dá para provar a queda, silêncio' (Get-NoticeCount) 0

# FortiClient: janela dele na frente
New-Drop
$script:fakeFront = 4321; $script:fakeFortiPids = @(4000, 4321)
Send-NetEvent (Get-Probe 'Down'); $script:fakeFront = 9; Tick-After 10
Check 'FortiClient desligado na janela dele (a janela da frente era dele quando a placa caiu): silêncio' @((Get-NoticeCount), ($script:logLines -join '|')) @(0, 'VPN: queda ignorada (janela-do-cliente)')
New-Drop
$script:fakeFront = 9; $script:fakeFortiPids = @(4000, 4321)
Send-NetEvent (Get-Probe 'Down'); $script:fakeFront = 4321; Tick-After 10
Check 'a janela do FortiClient só veio para a frente depois da queda: avisa' (Get-NoticeCount) 1

# duas quedas juntas = um cartão só
New-Drop 'Up' 'Up' 'Down' @(100)
Send-NetEvent (Get-Probe 'Down' 'Down'); $script:fakeOvpnPids = @(100); Tick-After 10
$n = @(Get-Notices)
Check 'FortiClient e OpenVPN caem juntos: uma mensagem só com os dois' @($n.Count, $n[0].count, (@($n[0].names) -join '+'), ($script:logLines -join '|')) @(1, 2, 'FortiClient+OpenVPN', 'VPN: caiu (FortiClient, OpenVPN)')

# privacidade: nenhum nome de perfil, túnel ou servidor no log nem na mensagem; procCmd nunca
New-Drop 'Up' 'Up' 'Down' @(100)
$script:fakeNics = @((New-Nic 'Fortinet Virtual Ethernet Adapter (NDIS 6.30)' 'Up' $SENT_TUNNEL), (New-Nic 'TAP-Windows Adapter V9' 'Up' $SENT_SERVER)) + (Get-Noise)
$script:vpnDrop.counts.fortinet = 1; $script:vpnDrop.counts.openvpn = 1
Send-NetEvent @((New-Nic 'Fortinet Virtual Ethernet Adapter (NDIS 6.30)' 'Down' $SENT_TUNNEL), (New-Nic 'TAP-Windows Adapter V9' 'Down' $SENT_SERVER)) ; $script:fakeOvpnPids = @(100); Tick-After 10
Check 'nenhum nome de túnel, perfil ou servidor no log nem na mensagem (SENTINELA)' @((($script:logLines -join "`n") -match 'SENTINELA'), (($script:sentJson -join "`n") -match 'SENTINELA')) @($false, $false)
Check 'o vigia de queda nunca chama procCmd (nem lê linha de comando)' $script:procCmdCalls 0
$dropSrc = (([IO.File]::ReadAllText((Join-Path $HOST_DIR 'vpn.ps1')) -split '# ----- aviso "a VPN caiu"')[1] -split '# ----- vigia -----')[0]
$dropCode = (($dropSrc -split "`n") | Where-Object { $_ -notmatch '^\s*#' } | ForEach-Object { $_ -replace '\s#\s.*$', '' }) -join "`n"
Check 'o trecho novo não usa procCmd, ProcCmd, Get-NetAdapter, WMI nem OpenProcess' ($dropCode -match 'procCmd|ProcCmd|Get-NetAdapter|Get-CimInstance|Get-WmiObject|OpenProcess') $false
Check 'o trecho novo não lê arquivo, registro nem log de VPN' ($dropCode -match 'ReadAllText|Get-Content|OpenSubKey|Get-VpnRegText|Get-WinEvent') $false
Check 'ligação: Reset-VpnWatch liga o vigia e Stop-Vpn solta' (([IO.File]::ReadAllText((Join-Path $HOST_DIR 'vpn.ps1')) -match 'Start-VpnDropWatch \} catch') -and (([IO.File]::ReadAllText((Join-Path $HOST_DIR 'vpn.ps1')) -split 'function Stop-Vpn \{')[1] -split '\n\}')[0] -match 'Stop-VpnDrop') $true
Check 'ligação: o notch2.ps1 não precisa mudar (ready já chama Reset-VpnWatch, o fim já chama Stop-Vpn)' (($notchSrc -match "'ready'\s+\{ Reset-VpnWatch \}") -and ($notchSrc -match 'Stop-Tailscale; Stop-Vpn')) $true
Reset-Quiet; $script:fakeApps = @{}; Stop-VpnDrop

Remove-Item -Recurse -Force $DATA -ErrorAction SilentlyContinue
if ($script:failures -gt 0) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo" -ForegroundColor Green
