# ---------- VPNs (Conexões › VPNs, parte 2: tela com todas as conexões) ----------
# Lista as VPNs de cliente que o notch conhece (FortiClient, OpenVPN e alguns outros), diz quais estão ligadas e lista as CONEXÕES de cada cliente.
# O notch abre o app do FortiClient (vpnOpenApp) e liga/desliga o OpenVPN pelo próprio OpenVPN GUI (vpnConnect, vpnDisconnect, vpnCancel):
#   openvpn-gui.exe --command connect|disconnect "<perfil>" | disconnect_all. O notch dispara e nunca espera nem encerra o processo; senha e OTP o GUI pede na janela dele.
#   O <perfil> sai da lista fechada do host (a interface só manda o id). Qual perfil está ligado: (A) o que o notch pediu e a placa subiu (vale 3 min) e
#   (B) o nome do arquivo --config da linha de comando do openvpn.exe (só o nome; só com a lista à mostra ou pedido em andamento; nunca no Modo Jogo nem com anti-cheat).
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
# Mensagens: vpnWatch { on }, vpnOpenApp { id }, vpnConnect { id }, vpnDisconnect { id }, vpnCancel { id } (U->H); vpn { available, reason, items, connections } e vpnNotice { count, names, reason? } (H->U). Contrato: CONTRATOS.md §2.4
# Aviso "a VPN caiu" (vigia de queda, seção no fim): FortiClient ou OpenVPN estava ligado e caiu sem o Gustavo pedir. Só com o app de um dos dois instalado; começa no ready (Reset-VpnWatch) e acaba no Stop-Vpn.
#   Sem relógio de leitura: um Notch2.NetworkWatch (watchers.cs) lê as placas só quando o endereço de alguma muda; o único relógio é o disparo de 10 s que confirma a queda (e a espera de até 120 s sem rede).
#   Test-VpnDrop (pura) decide warn | wait | silent com o motivo. Desligar pelo notch, dormir, jogo, tela cheia, trocar de rede e desligar na janela do próprio cliente ficam em silêncio.
#   Nunca lê perfil, log nem credencial das VPNs e nunca usa procCmd (só lista pids por nome e lê o pid da janela da frente). O aviso leva só o RÓTULO do cliente: vpnNotice { count, names, reason = 'dropped' }
# Contagem (Get-VpnActiveCount): dockStatus.vpn (cadeado do dock), vpnNotice (aviso ao ligar o Modo Jogo) e state.get.vpn (celular, só o número). Sem nome de perfil nem de túnel: só rótulos de cliente
# Usa: Send-ToUi, Write-NotchLog, $script:uiReady (notch2.ps1 e window.ps1), $DATA e $GAME_FLAG (device.ps1; opcionais), Notch2.Vpn.ProcCmd (vpn.cs; opcional: sem ele só vale a leitura A), Test-Capability (capabilities.ps1; opcional: sem ela vale ligada)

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
$VPN_CONNECT_MS    = 45000  # prazo para o OpenVPN ligar (inclui digitar a senha na janela do GUI)
$VPN_DISCONNECT_MS = 15000  # prazo para o OpenVPN desligar
$VPN_ATTRIB_MS     = 180000 # quanto tempo vale "o notch pediu X e a placa subiu, então X está ligado" (leitura A)
$VPN_ERROR_MS      = 15000  # quanto tempo a falha de uma conexão fica na tela
$VPN_PEND_EVERY_MS = 1000   # tique da pendência (só enquanto há pedido em andamento)
$VPN_READ_PROCS    = $true  # leitura B: o nome do arquivo --config da linha de comando do openvpn.exe (cai na leitura A se o tipo C# ou o acesso faltar)
$VPN_BLOCK_PATTERN = '^(faceit|gcac|emac|vgc|vgtray|easyanticheat|beservice)'   # processo de anti-cheat rodando: a leitura B nem lista processos de outros
$VPN_NAME_LIMIT    = 255    # tamanho máximo do nome de perfil que vai para a linha de comando do GUI
$VPN_ACTIVE_MAX_S  = 30     # a contagem de VPNs ligadas (cadeado do dock, aviso do Modo Jogo, celular) vale por 30 s, ou até a rede mudar (o dock avisa)
$VPN_NOTICE_NAMES  = 3      # rótulos de cliente no aviso do Modo Jogo
$VPN_DROP_CONFIRM_MS   = 10000   # quanto a placa fica caída antes de o notch dar a queda por certa (e o intervalo da espera sem rede)
$VPN_DROP_NONET_MS     = 120000  # sem rede (cabo e Wi-Fi sem IP): espera até aqui pela volta; passou disso, silêncio
$VPN_DROP_NOTCH_MS     = 30000   # um pedido de desligar feito pelo notch há menos que isto explica a placa caída
$VPN_DROP_SLEEP_JUMP_MS = 30000  # o tempo dormindo cresceu mais que isto entre duas leituras: o PC dormiu
$VPN_DROP_WAKE_QUIET_MS = 180000 # depois de acordar o aviso fica calado por 3 min (a VPN morre com o sono)
$VPN_DROP_LABELS       = [ordered]@{ fortinet = 'FortiClient'; openvpn = 'OpenVPN' }   # clientes que o vigia acompanha (tipo da placa -> rótulo do aviso)
if ($script:csBundled -notcontains 'vpn.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'vpn.cs'))) } catch { Write-NotchLog "VPN (compilar): $($_.Exception.GetType().Name)" } }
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
$script:vpnConnRaw     = @{}          # id da conexão -> nome cru do perfil do OpenVPN (da última lista; só na memória; é o que vai para o GUI)
$script:vpnPending     = @{}          # cliente ('openvpn') -> pedido em andamento @{ action; name; connId; baseline; at } (um por cliente)
$script:vpnAttrib      = @{}          # nome do perfil (minúsculas) -> @{ at }: "o notch pediu e a placa subiu" (leitura A)
$script:vpnConnErrors  = @{}          # nome do perfil (minúsculas) -> @{ error; until }: falha mostrada por ~15 s
$script:vpnUntracked   = @{}          # id do cliente -> placas ligadas cujo perfil o notch não sabe (da última leitura)
$script:vpnProcWarned  = $false       # o aviso "leitura do processo indisponível" já foi para o log
$script:vpnLast        = $null        # @{ salt; last = @{ openvpn; fortinet } }: última usada (E1), só hashes; lido no vpnWatch on
$script:vpnActive      = $null        # @{ count; labels } da última contagem de VPNs ligadas (só números e rótulos de cliente)
$script:vpnActiveAt    = $null        # quando a contagem foi feita
$script:vpnCountStale  = $true        # a rede mudou (o dock avisa): a próxima contagem lê as placas de novo
$script:vpnDrop        = $null        # vigia de queda (Start-VpnDropWatch); $null = desligado
$script:vpnNotchOffAt  = $null        # quando o notch pediu o último desligar do OpenVPN (explica a placa caída por 30 s)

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

# Quem manda o comando ao OpenVPN GUI (os testes trocam: nunca roda o openvpn-gui de verdade). Recebe o exe e a linha de argumentos INTEIRA numa string só
# (o -ArgumentList com lista do PowerShell 5.1 não põe aspas). App de janela: o notch dispara e nunca espera nem encerra o processo
$script:VPN_RUNNER = { param([string]$exe, [string]$arguments) Start-Process -FilePath $exe -ArgumentList $arguments | Out-Null; @{ ok = $true } }

# Leitores da leitura B e da trava (os testes trocam por falsos):
#   blocked  = $true com o Modo Jogo ligado ou com processo de anti-cheat rodando (só nomes de processo; nenhum é aberto)
#   procPids = pids dos openvpn.exe da sessão (só a lista de processos de mesmo nome)
#   procCmd  = linha de comando de UM openvpn.exe (Notch2.Vpn.ProcCmd.Read: handle só de leitura limitada, sem ler memória nem WMI); $null se não deu
$script:VPN_PROC_READERS = @{
    blocked = {
        if ($GAME_FLAG -and [IO.File]::Exists([string]$GAME_FLAG)) { return $true }
        $found = $false
        foreach ($proc in [Diagnostics.Process]::GetProcesses()) {
            try { if (-not $found -and $proc.ProcessName.ToLowerInvariant() -match $VPN_BLOCK_PATTERN) { $found = $true } } catch {} finally { $proc.Dispose() }
        }
        $found
    }
    procPids = { foreach ($proc in [Diagnostics.Process]::GetProcessesByName('openvpn')) { try { $proc.Id } finally { $proc.Dispose() } } }
    procCmd  = { param([int]$procId) [Notch2.Vpn.ProcCmd]::Read($procId) }
}

# Leitores do vigia de queda (os testes trocam por falsos). Nenhum abre processo, perfil, log nem credencial:
#   sleptMs    = milissegundos que o PC dormiu desde que ligou (vpn.cs, Uptime)
#   frontPid   = pid da janela da frente (vpn.cs, Front; sem handle)
#   fortiPids  = pids dos processos do FortiClient (só a lista de processos de mesmo nome)
#   links      = IP do cabo e do Wi-Fi: @{ cable; wifi } em texto, vazio = sem IP (Get-NetLinks, network.ps1; o Tailscale e as VPNs ficam de fora)
$script:VPN_DROP_READERS = @{
    sleptMs   = { [Notch2.Vpn.Uptime]::SleptMs() }
    frontPid  = { [Notch2.Vpn.Front]::Pid() }
    fortiPids = { foreach ($name in 'FortiClient', 'FortiTray', 'FortiSettings') { foreach ($proc in [Diagnostics.Process]::GetProcessesByName($name)) { try { $proc.Id } finally { $proc.Dispose() } } } }
    links     = {
        $info = Get-NetLinks
        $cable = ''; $wifi = ''
        if ($info.cable -and $info.cable.connected -and $info.cable.ip) { $cable = [string]$info.cable.ip }
        if ($info.wifi -and $info.wifi.connected -and $info.wifi.ip) { $wifi = [string]$info.wifi.ip }
        @{ cable = $cable; wifi = $wifi }
    }
}
# Quem cria o vigia da rede e o timer do vigia de queda (os testes trocam: nunca assinam o evento do Windows)
$script:VPN_DROP_NETWATCH = { New-Object Notch2.NetworkWatch($win.Dispatcher, [Action]{ Receive-VpnDropNetwork }) }
$script:VPN_DROP_TIMER    = { param([scriptblock]$onTick) $timer = New-Object System.Windows.Threading.DispatcherTimer; $timer.Add_Tick($onTick); $timer }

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
        $found[$dedupKey] = @{ key = "vpn|$dedupKey"; name = (Format-VpnName $label); kind = [string]$rule.kind; client = [string]$rule.label; state = $(if ($isOn) { 'on' } else { 'off' }); active = [int]$isOn }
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

# O nome do perfil pode ir para a linha de comando do OpenVPN GUI? 1 a 255 caracteres, sem aspas, sem controle, sem barra invertida no fim, sem começar com "-"
function Test-VpnProfileName([string]$name) {
    if (-not $name -or $name.Length -gt $VPN_NAME_LIMIT) { return $false }
    if ($name.Contains('"') -or $name -match '\p{Cc}') { return $false }
    if ($name.EndsWith('\') -or $name.StartsWith('-')) { return $false }
    $true
}

# Nome do perfil (sem pasta nem extensão) que está em "--config <arquivo>" na linha de comando de um openvpn.exe; $null se não tem. O resto do texto é descartado
function Get-VpnProfileFromCommandLine([string]$commandLine) {
    if (-not $commandLine) { return $null }
    $match = [regex]::Match($commandLine, '(?:^|\s)--config\s+(?:"([^"]+)"|(\S+))')
    if (-not $match.Success) { return $null }
    $path = $(if ($match.Groups[1].Success) { $match.Groups[1].Value } else { $match.Groups[2].Value })
    $file = ($path -replace '^.*[\\/]', '') -replace '\.[A-Za-z0-9]{1,10}$', ''
    if ($file) { $file } else { $null }
}

# Leitura B: quais perfis têm um openvpn.exe rodando. Devolve @{ ok; names } (nomes em minúsculas). ok = $false quando não dá para saber:
# desligada, Modo Jogo, anti-cheat rodando, tipo C# ausente ou nenhum processo legível. Nunca no Modo Jogo nem com anti-cheat; só com a lista à mostra ou pedido em andamento
function Get-VpnLiveProfiles {
    $result = @{ ok = $false; names = @() }
    if (-not $VPN_READ_PROCS) { return $result }
    if (-not ($script:vpnWatching -or $script:vpnPending.Count -gt 0)) { return $result }
    try { if (& $script:VPN_PROC_READERS.blocked) { return $result } } catch { return $result }   # sem certeza = não lê
    try {
        $pids = @(& $script:VPN_PROC_READERS.procPids)
        $names = @(); $readable = 0
        foreach ($procId in $pids) {
            $cmd = & $script:VPN_PROC_READERS.procCmd ([int]$procId)
            if ($null -eq $cmd) { continue }
            $readable++
            $name = Get-VpnProfileFromCommandLine ([string]$cmd)
            if ($name) { $names += $name.ToLowerInvariant() }
        }
        if ($readable -eq 0) {   # nenhum processo legível (ou nenhum openvpn.exe à vista): não dá para saber, vale a leitura A
            if ($pids.Count -gt 0 -and -not $script:vpnProcWarned) { $script:vpnProcWarned = $true; Write-NotchLog 'VPN: perfil ligado não identificado (leitura do processo indisponível)' }
            return $result
        }
        $result.ok = $true; $result.names = @($names)
    } catch {
        if (-not $script:vpnProcWarned) { $script:vpnProcWarned = $true; Write-NotchLog 'VPN: perfil ligado não identificado (leitura do processo indisponível)' }
        Write-VpnReaderError 'processo' $_
    }
    $result
}

# ----- última usada (E1): só HMAC-SHA256 com sal do arquivo, 16 caracteres hexadecimais; nunca o nome. Arquivo: vpn.json na pasta de dados -----

function Get-VpnLastPath { if ($DATA) { Join-Path $DATA 'vpn.json' } else { $null } }

# Lê o vpn.json (sal e hashes). Arquivo ausente, ilegível ou fora do formato: sal novo na memória (só vai para o disco depois de uma ação do Gustavo)
function Initialize-VpnLast {
    $loaded = $null
    $path = Get-VpnLastPath
    try {
        if ($path -and [IO.File]::Exists($path)) {
            $json = [IO.File]::ReadAllText($path, [Text.Encoding]::UTF8) | ConvertFrom-Json
            $saltBytes = [Convert]::FromBase64String([string]$json.salt)
            if ($json.v -eq 1 -and $saltBytes.Length -eq 16) {
                $loaded = @{ salt = [string]$json.salt; last = @{ openvpn = $null; fortinet = $null } }
                foreach ($kind in @('openvpn', 'fortinet')) { $value = [string]$json.last.$kind; if ($value -cmatch '^[0-9a-f]{16}$') { $loaded.last[$kind] = $value } }
            }
        }
    } catch { Write-VpnReaderError 'ultima' $_ }
    if (-not $loaded) {
        $bytes = New-Object byte[] 16
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($bytes); $rng.Dispose()
        $loaded = @{ salt = [Convert]::ToBase64String($bytes); last = @{ openvpn = $null; fortinet = $null } }
    }
    $script:vpnLast = $loaded
}

# HMAC do nome do perfil (16 hexadecimais) com o sal do arquivo
function Get-VpnNameHash([string]$kind, [string]$name) {
    if (-not $script:vpnLast) { Initialize-VpnLast }
    $hmac = New-Object Security.Cryptography.HMACSHA256 -ArgumentList (, [Convert]::FromBase64String([string]$script:vpnLast.salt))
    try { $bytes = $hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes("$kind|$name")) } finally { $hmac.Dispose() }
    (($bytes[0..7] | ForEach-Object { $_.ToString('x2') }) -join '')
}

# Guarda qual foi a última conexão usada do cliente (só o hash). Falha de gravação vai ao log só pelo tipo
function Save-VpnLast([string]$kind, [string]$name) {
    $path = Get-VpnLastPath
    if (-not $path) { return }
    try {
        if (-not $script:vpnLast) { Initialize-VpnLast }
        $script:vpnLast.last[$kind] = Get-VpnNameHash $kind $name
        $json = @{ v = 1; salt = [string]$script:vpnLast.salt; last = @{ openvpn = $script:vpnLast.last.openvpn; fortinet = $script:vpnLast.last.fortinet } } | ConvertTo-Json -Compress -Depth 4
        [IO.File]::WriteAllText($path, $json, (New-Object Text.UTF8Encoding($false)))
    } catch { Write-VpnReaderError 'ultima' $_ }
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
# Cada item: id, name, kind, state, control ('app' = o notch abre o app; 'toggle' = o notch liga e desliga (OpenVPN com o openvpn-gui.exe); 'none' = só mostra), error ($null), active (placas Up, até 9) e, no OpenVPN, profiles (número)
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
        } elseif ($entry.kind -eq 'openvpn') {
            $gui = $null
            try { $gui = & $script:VPN_READERS.appPath 'openvpn' } catch { Write-VpnReaderError 'app' $_ }
            if ($gui) { $control = 'toggle' }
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
        $live = $null
        if ($client.kind -eq 'openvpn') { $live = Get-VpnOpenVpnLive $client @($ordered | ForEach-Object { $_.raw }) }
        $now = & $script:VPN_NOW
        $pending = $script:vpnPending['openvpn']
        $lastHash = $null
        if ($script:vpnLast) { $lastHash = $script:vpnLast.last[[string]$client.kind] }
        foreach ($row in @($ordered | Select-Object -First $VPN_MAX_CONN_CLIENT)) {
            if ($result.Count -ge $VPN_MAX_CONN_TOTAL) { break }
            $name = Format-VpnName $row.raw
            if (-not $name) { continue }
            $lower = $row.raw.ToLowerInvariant()
            $connState = $state; $connError = $null
            if ($live) {
                # OpenVPN: o notch sabe qual perfil está ligado (leitura A ou B); sem saber, o perfil fica desligado e a placa ligada vira "fora do notch"
                $connState = $(if ($live.on.ContainsKey($lower)) { 'on' } else { 'off' })
                if ($pending -and $pending.name -and $pending.name -eq $lower) { $connState = $(if ($pending.action -eq 'connect') { 'connecting' } else { 'disconnecting' }) }
                elseif ($pending -and $pending.action -eq 'disconnectAll' -and $connState -eq 'on') { $connState = 'disconnecting' }
                $failure = $script:vpnConnErrors[$lower]
                if ($failure) { if ($failure.until -gt $now) { $connError = [string]$failure.error } else { $script:vpnConnErrors.Remove($lower) } }
            }
            $connId = Get-VpnConnId "conn|$($client.id)|$($row.type)|$lower"
            if ($client.kind -eq 'openvpn') { $script:vpnConnRaw[$connId] = [string]$row.raw }
            $conn = @{ id = $connId; client = [string]$client.id; name = $name; type = [string]$row.type; state = $connState; error = $connError }
            if ($lastHash -and (Get-VpnNameHash ([string]$client.kind) ([string]$row.raw)) -eq $lastHash) { $conn.last = $true }
            $result += $conn
        }
    }
    $result
}

# Quais perfis do OpenVPN estão ligados: @{ on = tabela com o nome em minúsculas; untracked = placas Up sem perfil conhecido }.
#   Leitura B (nome do --config dos openvpn.exe) quando dá; senão a leitura A (o que o notch pediu e a placa subiu, por até 3 min).
#   Com um perfil só e a placa Up, é ele. Placa em Down: nada ligado, e a atribuição da leitura A some (se não há pedido de ligar em andamento)
function Get-VpnOpenVpnLive($client, $names) {
    $on = @{}
    $untracked = 0
    $active = [int]$client.active
    $now = & $script:VPN_NOW
    $connecting = ($script:vpnPending['openvpn'] -and $script:vpnPending['openvpn'].action -eq 'connect')
    if ($active -gt 0) {
        $known = @{}
        foreach ($name in @($names)) { $known[([string]$name).ToLowerInvariant()] = $true }
        $source = $null
        $live = Get-VpnLiveProfiles
        if ($live.ok) { $source = @($live.names) }
        else {
            $source = @()
            foreach ($key in @($script:vpnAttrib.Keys)) {
                if (($now - $script:vpnAttrib[$key].at).TotalMilliseconds -lt $VPN_ATTRIB_MS) { $source += $key } else { $script:vpnAttrib.Remove($key) }
            }
        }
        foreach ($key in $source) { if ($known.ContainsKey($key)) { $on[$key] = $true } }
        if ($on.Count -eq 0 -and $known.Count -eq 1) { foreach ($key in $known.Keys) { $on[$key] = $true } }
        $untracked = [math]::Max(0, $active - $on.Count)
    } elseif (-not $connecting) { $script:vpnAttrib.Clear() }
    $script:vpnUntracked[[string]$client.id] = $untracked
    @{ on = $on; untracked = $untracked }
}

# ----- leitura e mensagem -----

# Lê as placas e monta o estado. Falha de leitura = available false, reason error (o tipo da exceção vai ao log, uma vez por mudança)
function Read-VpnState {
    $state = @{ available = $true; reason = $null; items = @(); connections = @() }
    try {
        $nics = @(& $script:VPN_READERS.nics)
        $state.items = @(Get-VpnItems $nics)
        Resolve-VpnPending $state.items
        $force = $script:vpnForceConn
        $script:vpnForceConn = $false
        $state.connections = @(Get-VpnConnections $state.items -Force:$force)
        # OpenVPN: placas ligadas sem perfil conhecido (untracked) e o estado do cliente enquanto há pedido em andamento
        foreach ($item in $state.items) {
            if ($item.kind -ne 'openvpn') { continue }
            $loose = [int]$script:vpnUntracked[[string]$item.id]
            if ($loose -gt 0) { $item.untracked = [int][math]::Min(9, $loose) }
            $pending = $script:vpnPending['openvpn']
            if ($pending) {
                if ($pending.action -eq 'connect') { if ([int]$item.active -eq 0) { $item.state = 'connecting' } }
                else { $item.state = 'disconnecting' }
            }
        }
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

# ----- pedidos ao OpenVPN GUI (ligar, desligar, cancelar) -----

# Resolve o pedido em andamento do OpenVPN: ligar deu certo se há mais placas Up que antes; desligar, se há menos (desligar todas: nenhuma).
# Passou o prazo (45 s ligando, 15 s desligando): vira falha (timeout, ou waitingApp se o processo do perfil existe, só com a leitura B). $items = lista de clientes da leitura
function Resolve-VpnPending($items) {
    $pending = $script:vpnPending['openvpn']
    if (-not $pending) { return }
    $up = 0
    foreach ($item in @($items)) { if ($item.kind -eq 'openvpn') { $up = [int]$item.active } }
    $now = & $script:VPN_NOW
    $elapsed = ($now - $pending.at).TotalMilliseconds
    $seconds = [int][math]::Floor($elapsed / 1000)
    $key = [string]$pending.name
    if ($pending.action -eq 'connect') {
        if ($up -gt [int]$pending.baseline) {
            $script:vpnAttrib[$key] = @{ at = $now }
            $script:vpnPending.Remove('openvpn')
            Write-NotchLog "VPN: ligar OpenVPN (notch) ok em ${seconds}s"
        } elseif ($elapsed -ge $VPN_CONNECT_MS) {
            $script:vpnPending.Remove('openvpn')
            $live = Get-VpnLiveProfiles
            $waiting = ($live.ok -and @($live.names) -contains $key)
            $script:vpnConnErrors[$key] = @{ error = $(if ($waiting) { 'waitingApp' } else { 'timeout' }); until = $now.AddMilliseconds($VPN_ERROR_MS) }
            Write-NotchLog $(if ($waiting) { 'VPN: ligar OpenVPN (notch) esperando a janela do app' } else { 'VPN: ligar OpenVPN (notch) sem resposta em 45 s' })
        }
        return
    }
    $done = $(if ($pending.action -eq 'disconnectAll') { $up -eq 0 } else { $up -lt [int]$pending.baseline })
    if ($done) {
        if ($pending.action -eq 'disconnectAll') { $script:vpnAttrib.Clear() } elseif ($key) { $script:vpnAttrib.Remove($key) }
        $script:vpnPending.Remove('openvpn')
        Write-NotchLog 'VPN: desligar (notch) ok'
    } elseif ($elapsed -ge $VPN_DISCONNECT_MS) {
        $script:vpnPending.Remove('openvpn')
        if ($key) { $script:vpnConnErrors[$key] = @{ error = 'timeout'; until = $now.AddMilliseconds($VPN_ERROR_MS) } }
        Write-NotchLog 'VPN: desligar (notch) sem resposta'
    }
}

# Tique da pendência (1 s): roda mesmo sem a tela aberta, só até resolver. Com a tela aberta a leitura normal já resolve; sem ela lê só as placas
function Update-VpnPending {
    if ($script:vpnPending.Count -eq 0) { $script:vpnPendTimer.Stop(); return }
    if ($script:vpnWatching) { Send-Vpn }
    else {
        $nics = @(& $script:VPN_READERS.nics)
        Resolve-VpnPending @(ConvertTo-VpnAdapterItems $nics | Where-Object { $_.kind -eq 'openvpn' } | ForEach-Object { @{ kind = 'openvpn'; active = $_.active } })
    }
    if ($script:vpnPending.Count -eq 0) { $script:vpnPendTimer.Stop() }
}

$script:vpnPendTimer = New-Object System.Windows.Threading.DispatcherTimer
$script:vpnPendTimer.Interval = [TimeSpan]::FromMilliseconds($VPN_PEND_EVERY_MS)
$script:vpnPendTimer.Add_Tick({ try { Update-VpnPending } catch { Write-NotchLog "VPN (pendência): $($_.Exception.GetType().Name)" } })

# Quantas placas do OpenVPN estão em Up agora (leitura das placas do .NET)
function Get-VpnOpenVpnUp {
    $up = 0
    foreach ($entry in @(ConvertTo-VpnAdapterItems @(& $script:VPN_READERS.nics))) { if ($entry.kind -eq 'openvpn') { $up = [int]$entry.active } }
    $up
}

# Pedido da interface ao OpenVPN GUI. $action = connect | disconnect | cancel; $id = conexão (c<N>) ou, no disconnect, o cliente (v<N>: desligar todas).
# Só vale id da última lista, de cliente com control toggle e nome de perfil válido; um pedido por vez (o cancel é a exceção). Log só com o motivo, nunca o nome
function Invoke-VpnOpenVpn([string]$action, [string]$id) {
    $conn = $null; $client = $null
    if ($script:vpnLastConns.ContainsKey($id)) { $conn = $script:vpnLastConns[$id]; $client = $script:vpnLastClients[[string]$conn.client] }
    elseif ($action -eq 'disconnect' -and $script:vpnLastClients.ContainsKey($id)) { $client = $script:vpnLastClients[$id] }
    if (-not $client) { Write-NotchLog 'VPN: pedido ignorado (id desconhecido)'; return }
    if ($client.control -ne 'toggle') { Write-NotchLog 'VPN: pedido ignorado (sem controle)'; return }
    $pending = $script:vpnPending['openvpn']
    $raw = $null; $lower = $null
    if ($conn) {
        $raw = [string]$script:vpnConnRaw[$id]
        $lower = $raw.ToLowerInvariant()
        if (-not (Test-VpnProfileName $raw)) {
            Write-NotchLog 'VPN: pedido ignorado (sem controle)'
            $script:vpnConnErrors[$lower] = @{ error = 'failed'; until = (& $script:VPN_NOW).AddMilliseconds($VPN_ERROR_MS) }
            if ($script:vpnWatching) { Send-Vpn -Force }
            return
        }
    }
    if ($action -eq 'cancel') {
        if (-not ($conn -and $pending -and $pending.action -eq 'connect' -and $pending.name -eq $lower)) { Write-NotchLog 'VPN: pedido ignorado (nada em andamento)'; return }
    } elseif ($pending) { Write-NotchLog 'VPN: pedido ignorado (outro em andamento)'; return }
    if ($action -eq 'disconnect' -and $conn -and $conn.state -eq 'off') { Write-NotchLog 'VPN: pedido ignorado (nada ligado)'; return }
    if ($action -eq 'disconnect' -and -not $conn -and [int]$client.active -eq 0) { Write-NotchLog 'VPN: pedido ignorado (nada ligado)'; return }
    $exe = $null
    try { $exe = & $script:VPN_READERS.appPath 'openvpn' } catch { Write-VpnReaderError 'app' $_ }
    $now = & $script:VPN_NOW
    if (-not $exe) {
        Write-NotchLog 'VPN: OpenVPN não abriu (app não encontrado)'
        if ($lower) { $script:vpnConnErrors[$lower] = @{ error = 'appMissing'; until = $now.AddMilliseconds($VPN_ERROR_MS) } }
        if ($script:vpnWatching) { Send-Vpn -Force }
        return
    }
    $arguments = $(if ($action -eq 'connect') { "--command connect `"$raw`"" } elseif ($conn) { "--command disconnect `"$raw`"" } else { '--command disconnect_all' })
    $baseline = 0
    try { $baseline = Get-VpnOpenVpnUp } catch { Write-VpnReaderError 'placas' $_ }
    try { $null = & $script:VPN_RUNNER $exe $arguments }
    catch {
        Write-NotchLog "VPN: OpenVPN não respondeu ($($_.Exception.GetType().Name))"
        if ($lower) { $script:vpnConnErrors[$lower] = @{ error = 'failed'; until = $now.AddMilliseconds($VPN_ERROR_MS) } }
        if ($script:vpnWatching) { Send-Vpn -Force }
        return
    }
    if ($lower) { $script:vpnConnErrors.Remove($lower) }
    if ($action -eq 'cancel') {
        $script:vpnPending.Remove('openvpn')
        Write-NotchLog 'VPN: cancelar'
    } else {
        $script:vpnPending['openvpn'] = @{ action = $(if ($action -eq 'connect') { 'connect' } elseif ($conn) { 'disconnect' } else { 'disconnectAll' }); name = $lower; connId = $(if ($conn) { [string]$conn.id } else { $null }); baseline = $baseline; at = $now }
        if ($action -eq 'disconnect') { $script:vpnNotchOffAt = $now }   # o vigia de queda sabe que a placa caída foi pedido do notch
        Write-NotchLog $(if ($action -eq 'connect') { 'VPN: ligar OpenVPN (notch) pedido' } else { 'VPN: desligar OpenVPN (notch) pedido' })
        if ($action -eq 'connect') { Save-VpnLast 'openvpn' $raw }
        if (-not $script:vpnPendTimer.IsEnabled) { $script:vpnPendTimer.Start() }
    }
    if ($script:vpnWatching) { Send-Vpn -Force }
}

# ----- contagem de VPNs ligadas (cadeado do dock, aviso do Modo Jogo e celular) -----

# Quantas VPNs de cliente estão ligadas agora e quais clientes são. @{ count; labels }
#   count  = soma das placas Up de cada cliente (o OpenVPN com 2 conexões tem 2 placas Up); o Tailscale nunca entra (filtro das placas)
#   labels = RÓTULOS dos clientes ligados (FortiClient, OpenVPN, WireGuard...), nunca nome de perfil nem de túnel: vão ao sino, que grava em disco
# Só as placas do .NET (nenhum handle em processo de outro; sem timer próprio). A resposta vale por 30 s, ou até a rede mudar ($script:vpnCountStale, que o dock levanta);
# com o Modo Jogo ligado não relê por tempo (só pela bandeira ou com -Force). -Force relê na hora
function Get-VpnActiveCount([switch]$Force) {
    # Pacote Trabalho desligado (capabilities.ps1): nada é lido, o cadeado do dock e o aviso somem
    if ((Get-Command Test-Capability -ErrorAction SilentlyContinue) -and -not (Test-Capability 'vpn')) { return @{ count = 0; labels = @() } }
    $now = & $script:VPN_NOW
    if (-not $Force -and $script:vpnActive -and $script:vpnActiveAt -and -not $script:vpnCountStale) {
        if ($script:gameOn -or ($now - $script:vpnActiveAt).TotalSeconds -lt $VPN_ACTIVE_MAX_S) { return $script:vpnActive }
    }
    $count = 0
    $labels = @()
    foreach ($entry in @(ConvertTo-VpnAdapterItems @(& $script:VPN_READERS.nics))) {
        if ([int]$entry.active -le 0) { continue }
        $count += [int]$entry.active
        $label = [string]$entry.client
        if ($label -and $labels -notcontains $label) { $labels += $label }
    }
    $script:vpnActive = @{ count = [int][math]::Min(99, $count); labels = @($labels) }
    $script:vpnActiveAt = $now
    $script:vpnCountStale = $false
    $script:vpnActive
}

# $was = o Modo Jogo de antes ($null = ainda não se sabia, como depois do ready), $on = o de agora. Só desligado -> ligado conta como "acabou de ligar"
function Test-VpnGameStart($was, $on) { ($was -is [bool]) -and (-not $was) -and ($on -eq $true) }

# O Modo Jogo acabou de ligar: com VPN ligada o ping pode subir, então avisa (vpnNotice, uma vez por ligada). Só contagem e rótulos de cliente
function Send-VpnGameNotice {
    $info = Get-VpnActiveCount -Force
    $count = [int]$info.count
    if ($count -lt 1) { return }
    $names = @($info.labels | Select-Object -First $VPN_NOTICE_NAMES)
    Send-ToUi @{ type = 'vpnNotice'; count = $count; names = $names }
    Write-NotchLog "VPN: aviso do Modo Jogo ($count ligadas)"
}

# ----- aviso "a VPN caiu" (vigia de queda) -----

# Decide o que fazer com uma queda em suspeita (pura: recebe os fatos, não lê nada). Devolve @{ action = 'warn' | 'wait' | 'silent'; reason }.
# Fatos ($f): client ('fortinet' | 'openvpn'), notchOff (o notch desligou o OpenVPN), wakeQuiet (o PC dormiu há pouco), quiet (jogo, tela cheia ou anti-cheat),
#   back (a contagem de placas voltou ao que era), noNet (cabo e Wi-Fi sem IP agora), waitedMs (desde a suspeita), linksChanged (IP do cabo ou do Wi-Fi diferente do de antes),
#   sawNoNet (já ficou sem rede nesta suspeita), settled (já esperou mais 10 s depois que a rede voltou), ovpnAlive (sobrou um openvpn.exe vivo tentando voltar), fortiFront (a janela da frente era do FortiClient)
# Confere de cima para baixo, na ordem da tabela do plano
function Test-VpnDrop($f) {
    if ($f.notchOff) { return @{ action = 'silent'; reason = 'notch' } }
    if ($f.wakeQuiet) { return @{ action = 'silent'; reason = 'dormiu' } }
    if ($f.quiet) { return @{ action = 'silent'; reason = 'jogo' } }
    if ($f.back) { return @{ action = 'silent'; reason = 'voltou' } }
    if ($f.noNet) {
        if ([double]$f.waitedMs -ge $VPN_DROP_NONET_MS) { return @{ action = 'silent'; reason = 'sem-rede' } }
        return @{ action = 'wait'; reason = 'sem-rede' }
    }
    if ($f.linksChanged) { return @{ action = 'silent'; reason = 'rede' } }
    if ($f.sawNoNet -and -not $f.settled) { return @{ action = 'wait'; reason = 'rede-voltou' } }   # a rede acabou de voltar: dá 10 s para o cliente religar sozinho
    if ($f.client -eq 'openvpn') {
        if (-not $f.ovpnAlive) { return @{ action = 'silent'; reason = 'desligado-no-app' } }
        return @{ action = 'warn'; reason = 'queda' }
    }
    if ($f.fortiFront) { return @{ action = 'silent'; reason = 'janela-do-cliente' } }
    @{ action = 'warn'; reason = 'queda' }
}

# Leitura de um momento: placas ligadas por cliente (soma das placas Up do tipo), IP do cabo e do Wi-Fi e tempo dormindo. $null se as placas não deram
function Read-VpnDropFacts {
    $counts = @{ fortinet = 0; openvpn = 0 }
    try {
        foreach ($entry in @(ConvertTo-VpnAdapterItems @(& $script:VPN_READERS.nics))) {
            if ($counts.ContainsKey([string]$entry.kind)) { $counts[[string]$entry.kind] += [int]$entry.active }
        }
    } catch { Write-VpnReaderError 'placas' $_; return $null }
    $links = $null
    try { $links = & $script:VPN_DROP_READERS.links } catch { Write-VpnReaderError 'rede' $_ }
    $slept = [long]0
    try { $slept = [long](& $script:VPN_DROP_READERS.sleptMs) } catch { Write-VpnReaderError 'sono' $_ }
    @{ counts = $counts; links = $links; slept = $slept }
}

# Dormiu desde a última leitura? O tempo dormindo só cresce: um salto grande = o PC dormiu, e o aviso fica calado por 3 min
function Update-VpnDropSleep($d, $now, [long]$slept) {
    if ($slept - [long]$d.sleptSeen -gt $VPN_DROP_SLEEP_JUMP_MS) { $d.wakeAt = $now }
    $d.sleptSeen = $slept
}

# Jogo, tela cheia ou anti-cheat: nesses casos o vigia só atualiza a base e nunca olha a janela da frente. Sem saber (leitor falhou) = quieto
function Test-VpnDropQuiet {
    if ($script:gameOn -or $script:fullscreen) { return $true }
    try { return [bool](& $script:VPN_PROC_READERS.blocked) } catch { return $true }
}

# A janela da frente é do FortiClient? Só o pid dela contra os pids do FortiClient (nenhum processo é aberto)
function Test-VpnForticlientFront {
    try {
        $front = [int](& $script:VPN_DROP_READERS.frontPid)
        if ($front -le 0) { return $false }
        return (@(& $script:VPN_DROP_READERS.fortiPids | ForEach-Object { [int]$_ }) -contains $front)
    } catch { Write-VpnReaderError 'janela' $_; return $false }
}

# pids dos openvpn.exe vivos (só a lista de processos de mesmo nome; nunca procCmd)
function Get-VpnOpenVpnPids {
    try { return @(& $script:VPN_PROC_READERS.procPids | ForEach-Object { [int]$_ }) } catch { Write-VpnReaderError 'processo' $_; return @() }
}

# O IP do cabo ou do Wi-Fi existe? Sem leitura (links $null) = não se sabe, nunca "sem rede"
function Test-VpnLinksHaveIp($links) { [bool]($links -and ($links.cable -or $links.wifi)) }

# Liga o vigia (idempotente: dois ready não criam dois). Só com o FortiClient ou o OpenVPN instalado
function Start-VpnDropWatch {
    if ((Get-Command Test-Capability -ErrorAction SilentlyContinue) -and -not (Test-Capability 'vpn')) { return }   # pacote Trabalho desligado
    if ($script:vpnDrop) { return }
    $installed = $false
    foreach ($client in @('openvpn', 'forticlient')) {
        try { if (& $script:VPN_READERS.appPath $client) { $installed = $true } } catch { Write-VpnReaderError 'app' $_ }
    }
    if (-not $installed) { return }
    $facts = Read-VpnDropFacts
    if (-not $facts) { return }
    $state = @{ counts = $facts.counts; links = $facts.links; pids = @(); suspects = @{}; wakeAt = $null; sleptSeen = [long]$facts.slept; watch = $null; timer = $null }
    if ([int]$state.counts.openvpn -gt 0) { $state.pids = @(Get-VpnOpenVpnPids) }
    $script:vpnDrop = $state
    try {
        $state.watch = & $script:VPN_DROP_NETWATCH
        $state.timer = & $script:VPN_DROP_TIMER { try { Invoke-VpnDropTick } catch { Write-NotchLog "VPN (queda): $($_.Exception.GetType().Name)" } }
    } catch {
        Write-NotchLog "VPN (vigia de queda): $($_.Exception.GetType().Name)"
        Stop-VpnDrop
        return
    }
    Write-NotchLog 'VPN: vigia de queda ligado'
}

# Solta tudo: o vigia da rede, o timer e o estado
function Stop-VpnDrop {
    $state = $script:vpnDrop
    $script:vpnDrop = $null
    if (-not $state) { return }
    try { if ($state.watch) { $state.watch.Dispose() } } catch {}
    try { if ($state.timer) { $state.timer.Stop() } } catch {}
}

# Acerta o disparo do timer: um só, para o prazo mais próximo (200 ms a 10 s); sem suspeita pendente ele fica parado
function Update-VpnDropTimer {
    $state = $script:vpnDrop
    if (-not $state -or -not $state.timer) { return }
    $state.timer.Stop()
    if ($state.suspects.Count -eq 0) { return }
    $now = & $script:VPN_NOW
    $next = [double]$VPN_DROP_CONFIRM_MS
    foreach ($key in @($state.suspects.Keys)) {
        $left = ($state.suspects[$key].due - $now).TotalMilliseconds
        if ($left -lt $next) { $next = $left }
    }
    $state.timer.Interval = [TimeSpan]::FromMilliseconds([math]::Max(200.0, $next))
    $state.timer.Start()
}

# A rede mudou (Notch2.NetworkWatch, ~1 s depois): lê as placas. Contagem menor que a da base = queda em suspeita (confirma em 10 s). Não decide nada aqui
function Receive-VpnDropNetwork {
    $state = $script:vpnDrop
    if (-not $state) { return }
    try {
        $now = & $script:VPN_NOW
        $facts = Read-VpnDropFacts
        if (-not $facts) { return }
        Update-VpnDropSleep $state $now $facts.slept
        $quiet = Test-VpnDropQuiet
        $dropped = $false
        foreach ($key in @($script:VPN_DROP_LABELS.Keys)) {
            if ($state.suspects.ContainsKey($key)) { continue }
            $current = [int]$facts.counts[$key]
            $base = [int]$state.counts[$key]
            if ($current -lt $base) {
                $front = $false
                if ($key -eq 'fortinet' -and -not $quiet) { $front = Test-VpnForticlientFront }   # a janela da frente é lida agora, quando a placa caiu
                $state.suspects[$key] = @{ at = $now; due = $now.AddMilliseconds($VPN_DROP_CONFIRM_MS); before = $base; links0 = $state.links; fortiFront = $front; sawNoNet = $false; settled = $false }
                $dropped = $true
            } elseif ($current -gt $base) {
                $state.counts[$key] = $current
                if ($key -eq 'openvpn') { $state.pids = @(Get-VpnOpenVpnPids) }
            }
        }
        if (-not $dropped -and $state.suspects.Count -eq 0) {
            if (Test-VpnLinksHaveIp $facts.links) { $state.links = $facts.links }   # o último IP de quando havia rede
            if ([int]$facts.counts.openvpn -gt 0) { $state.pids = @(Get-VpnOpenVpnPids) } else { $state.pids = @() }
        }
        Update-VpnDropTimer
    } catch { Write-NotchLog "VPN (queda): $($_.Exception.GetType().Name)" }
}

# O disparo do timer: confirma cada suspeita que venceu. warn = manda o aviso (um cartão só para os clientes que caíram juntos); wait = espera mais 10 s; silent = só o log
function Invoke-VpnDropTick {
    $state = $script:vpnDrop
    if (-not $state) { return }
    $now = & $script:VPN_NOW
    $facts = Read-VpnDropFacts
    if (-not $facts) { $state.timer.Stop(); foreach ($key in @($state.suspects.Keys)) { $state.suspects[$key].due = $now.AddMilliseconds($VPN_DROP_CONFIRM_MS) }; Update-VpnDropTimer; return }
    Update-VpnDropSleep $state $now $facts.slept
    $quiet = Test-VpnDropQuiet
    $wakeQuiet = [bool]($state.wakeAt -and ($now - $state.wakeAt).TotalMilliseconds -lt $VPN_DROP_WAKE_QUIET_MS)
    $pending = $script:vpnPending['openvpn']
    $notchOff = [bool](($pending -and ([string]$pending.action -eq 'disconnect' -or [string]$pending.action -eq 'disconnectAll')) -or ($script:vpnNotchOffAt -and ($now - $script:vpnNotchOffAt).TotalMilliseconds -lt $VPN_DROP_NOTCH_MS))
    $hasIp = Test-VpnLinksHaveIp $facts.links
    $noNet = [bool]($facts.links -and -not $hasIp)
    $warned = @()
    $settledAny = $false
    foreach ($key in @($script:VPN_DROP_LABELS.Keys)) {
        $suspect = $state.suspects[$key]
        if (-not $suspect -or $suspect.due -gt $now) { continue }
        $current = [int]$facts.counts[$key]
        $linksChanged = $false
        if ($facts.links -and $suspect.links0) { $linksChanged = ([string]$facts.links.cable -ne [string]$suspect.links0.cable) -or ([string]$facts.links.wifi -ne [string]$suspect.links0.wifi) }
        $ovpnAlive = $false
        if ($key -eq 'openvpn' -and -not $quiet) {
            $alive = 0
            $now_pids = @(Get-VpnOpenVpnPids)
            foreach ($procId in @($state.pids)) { if ($now_pids -contains $procId) { $alive++ } }
            $ovpnAlive = ($alive -gt $current)   # cada placa ligada tem um processo: sobrando um, ele está tentando voltar
        }
        $verdict = Test-VpnDrop @{
            client = $key; notchOff = ($notchOff -and $key -eq 'openvpn'); wakeQuiet = $wakeQuiet; quiet = $quiet; back = ($current -ge [int]$suspect.before); noNet = $noNet
            waitedMs = ($now - $suspect.at).TotalMilliseconds; linksChanged = $linksChanged; sawNoNet = [bool]$suspect.sawNoNet; settled = [bool]$suspect.settled
            ovpnAlive = $ovpnAlive; fortiFront = [bool]$suspect.fortiFront
        }
        if ($verdict.action -eq 'wait') {
            $suspect.due = $now.AddMilliseconds($VPN_DROP_CONFIRM_MS)
            if ($noNet) { $suspect.sawNoNet = $true }
            if ($verdict.reason -eq 'rede-voltou') { $suspect.settled = $true }
            continue
        }
        $state.suspects.Remove($key)
        $state.counts[$key] = $current   # a base passa a ser o que há agora: a mesma queda nunca avisa duas vezes
        $settledAny = $true
        if ($verdict.action -eq 'warn') { $warned += [string]$script:VPN_DROP_LABELS[$key] }
        else { Write-NotchLog "VPN: queda ignorada ($($verdict.reason))" }
    }
    if ($settledAny -and $state.suspects.Count -eq 0) {
        if ($hasIp) { $state.links = $facts.links }
        if ([int]$facts.counts.openvpn -gt 0) { $state.pids = @(Get-VpnOpenVpnPids) } else { $state.pids = @() }
    }
    if ($warned.Count -gt 0) {
        Send-ToUi @{ type = 'vpnNotice'; count = $warned.Count; names = @($warned); reason = 'dropped' }
        Write-NotchLog "VPN: caiu ($($warned -join ', '))"
    }
    Update-VpnDropTimer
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

# A interface recarregou (ready): os assinantes dela sumiram e ela liga de novo quando precisar. O pedido em andamento continua (o timer dele segue até resolver)
function Reset-VpnWatch {
    $script:vpnWatching = $false
    $script:vpnLastJson = ''
    $script:vpnLastClients = @{}; $script:vpnLastConns = @{}
    try { $script:vpnTimer.Stop() } catch {}
    try { Start-VpnDropWatch } catch { Write-NotchLog "VPN (vigia de queda): $($_.Exception.GetType().Name)" }   # aviso "a VPN caiu": liga uma vez só (o segundo ready não cria outro)
}

# Parar de vez (janela fechando)
function Stop-Vpn {
    $script:vpnWatching = $false
    $script:vpnPending = @{}
    $script:vpnNotchOffAt = $null
    try { $script:vpnTimer.Stop() } catch {}
    try { $script:vpnPendTimer.Stop() } catch {}
    Stop-VpnDrop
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
# vpnConnect { id } / vpnDisconnect { id } / vpnCancel { id }: liga, desliga (conexão ou cliente = todas) ou cancela um perfil do OpenVPN pelo OpenVPN GUI
function Invoke-VpnAction($msg) {
    switch ([string]$msg.type) {
        'vpnWatch' {
            if ($msg.on -isnot [bool]) { return }
            $script:vpnWatching = [bool]$msg.on
            if ($script:vpnWatching) {
                if (-not $script:vpnLast) { Initialize-VpnLast }
                $script:vpnForceConn = $true
                if (-not $script:vpnTimer.IsEnabled) { $script:vpnTimer.Start() }
                Send-Vpn -Force
            } else { $script:vpnTimer.Stop() }
        }
        'vpnOpenApp' {
            if ($msg.id -isnot [string] -or $msg.id -cnotmatch '^[vc]\d{1,4}$') { Write-NotchLog 'VPN: pedido ignorado (id desconhecido)'; return }
            Invoke-VpnOpenApp ([string]$msg.id)
        }
        { $_ -in 'vpnConnect', 'vpnDisconnect', 'vpnCancel' } {
            $pattern = $(if ([string]$msg.type -eq 'vpnDisconnect') { '^[vc]\d{1,4}$' } else { '^c\d{1,4}$' })
            if ($msg.id -isnot [string] -or $msg.id -cnotmatch $pattern) { Write-NotchLog 'VPN: pedido ignorado (id desconhecido)'; return }
            Invoke-VpnOpenVpn ([string]$msg.type).Substring(3).ToLowerInvariant() ([string]$msg.id)
        }
    }
}
