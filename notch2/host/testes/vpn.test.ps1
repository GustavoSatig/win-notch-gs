# Teste do vpn.ps1 (Conexões › VPNs, parte 1: ver o FortiClient e o OpenVPN) com placas e pastas falsas: nunca lê o sistema de verdade.
# Confere: as seis placas reais da sonda do ThinkPad (Fortinet e cinco do OpenVPN), uma linha por cliente, o que fica de fora (Tailscale, filtros, Hyper-V, Ppp),
# ids estáveis, ordem e limites, contagem de perfis do OpenVPN só pelas subpastas (com cache pela data da pasta e arquivo trancado que ninguém pode abrir),
# vigia (sem vpnWatch o leitor nunca é chamado), só manda quando muda, o zerar do ready, leitura que falha, e que nenhum nome vai para o log.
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
$script:VPN_READERS = @{
    nics         = { $script:nicCalls++; $script:fakeNics }
    profileRoots = { $script:fakeRoots }
}
function Reset-Test {
    $script:logLines.Clear(); $script:sentJson.Clear(); $script:sent.Clear(); $script:nicCalls = 0
    $script:vpnLastJson = ''; $script:vpnCountsSeen = ''; $script:vpnErrorSeen = ''
    $script:uiReady = $true
    Reset-VpnWatch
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

# ----- 4. perfis do OpenVPN: só as subpastas, só a contagem, cache pela data da pasta -----
$userRoot = Join-Path $DATA 'user\OpenVPN\config'; $sysRoot = Join-Path $DATA 'sys\OpenVPN\config'; $missing = Join-Path $DATA 'nao-existe\config'
$null = New-Item -ItemType Directory -Force -Path (Join-Path $userRoot 'perfil-a'), (Join-Path $userRoot 'perfil-b'), (Join-Path $sysRoot 'perfil-c')
[IO.File]::WriteAllText((Join-Path $userRoot 'solto.ovpn'), "remote $SENT_SERVER 1194")                      # .ovpn solto: não conta e não é lido
$locked = [IO.File]::Open((Join-Path $userRoot 'perfil-a\config.ovpn'), [IO.FileMode]::Create, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)   # trancado: quem abrir leva erro
$bytes = [Text.Encoding]::UTF8.GetBytes("remote $SENT_SERVER 1194 $SENT_FILE"); $locked.Write($bytes, 0, $bytes.Length); $locked.Flush()
try {
    $script:fakeRoots = @($userRoot, $sysRoot, $missing)
    $script:vpnProfileCache = @{}; $script:vpnProfileScans = 0
    Check 'perfis: subpastas das duas pastas (o .ovpn solto e o arquivo de dentro não contam)' (Get-VpnProfileCount) 3
    Check 'perfis: o item do OpenVPN leva a contagem (a pasta que não existe vale 0, sem erro)' (@(Get-VpnItems (Get-Probe))[1].profiles) 3
    Check 'perfis: cada pasta foi listada uma vez só (cache)' $script:vpnProfileScans 2
    Check 'perfis: o log não leva nada' ($script:logLines -join '|') ''
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $userRoot 'perfil-d')
    [IO.Directory]::SetLastWriteTimeUtc($userRoot, [DateTime]::UtcNow.AddMinutes(5))                          # a data da pasta mudou
    Check 'perfis: pasta nova e data nova relê só aquela pasta' @((Get-VpnProfileCount), $script:vpnProfileScans) @(4, 3)
    Check 'perfis: sem mudança não lista de novo' @((Get-VpnProfileCount), $script:vpnProfileScans) @(4, 3)
    $script:fakeRoots = @($missing)
    Check 'perfis: sem pasta nenhuma, zero' (Get-VpnProfileCount) 0
} finally { $locked.Dispose() }

# ----- 5. mensagem: só nome e estado -----
Reset-Test
$script:fakeRoots = @($userRoot, $sysRoot)
$script:vpnProfileCache = @{}
$script:fakeNics = (Get-Probe 'Up') + @((New-Nic 'WireGuard Tunnel' 'Down' $SENT_TUNNEL))
$msg = (Get-VpnMessage) | ConvertTo-Json -Compress -Depth 6 | ConvertFrom-Json
Check 'mensagem: tipo, disponível e sem motivo' @($msg.type, $msg.available, ($null -eq $msg.reason)) @('vpn', $true, $true)
Check 'mensagem: três linhas, ligada primeiro' (@($msg.items | ForEach-Object { "$($_.kind):$($_.state)" })) @('fortinet:on', 'openvpn:off', 'wireguard:off')
Check 'mensagem: control sempre none e error sempre null' (@($msg.items | Where-Object { $_.control -ne 'none' -or $null -ne $_.error }).Count) 0
Check 'mensagem: campos de cada linha' ((@($msg.items)[0].PSObject.Properties.Name | Sort-Object) -join ',') 'control,error,id,kind,name,state'
Check 'mensagem: o OpenVPN leva o número de perfis (4: perfil-a, b, d e c)' (@($msg.items | Where-Object { $_.kind -eq 'openvpn' })[0].profiles) 4
$raw = (Get-VpnMessage) | ConvertTo-Json -Compress -Depth 6
Check 'mensagem: nenhum servidor, arquivo nem Tailscale' ($raw -match "$SENT_SERVER|$SENT_FILE|Tailscale|\.ovpn|perfil-") $false
Check 'mensagem sem VPN nenhuma: disponível e vazia' (& { $script:fakeNics = @(Get-Noise); $m = (Get-VpnMessage) | ConvertTo-Json -Compress -Depth 6 | ConvertFrom-Json; @($m.available, @($m.items).Count) }) @($true, 0)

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
Check 'log: só números, uma linha por mudança' ($script:logLines -join '|') 'VPN: 2 na lista, 0 ligadas|VPN: 2 na lista, 1 ligadas'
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

# ----- 9. nenhum nome no log, nada de arquivo, processo ou WMI no código -----
$script:fakeNics = (Get-Probe 'Up') + @((New-Nic 'WireGuard Tunnel' 'Up' $SENT_TUNNEL))
Reset-Test
Set-Watch $true; Update-Vpn
$script:fakeNics = Get-Probe
Update-Vpn
Stop-Vpn
Check 'log: só linhas de números (nenhum nome)' (@($script:logLines | Where-Object { $_ -cnotmatch '^VPN: \d+ na lista, \d+ ligadas$' }).Count) 0
Check 'log: o nome do túnel nunca aparece' (($script:logLines -join "`n") -match [regex]::Escape($SENT_TUNNEL)) $false
$code = (Get-Content -LiteralPath (Join-Path $HOST_DIR 'vpn.ps1') -Encoding UTF8 | Where-Object { $_.Trim() -notmatch '^#' } | ForEach-Object { ($_ -split '\s#\s')[0] }) -join "`n"
Check 'código sem leitura de arquivo, processo, WMI nem Get-NetAdapter' ([regex]::IsMatch($code, 'ReadAll|Get-Content|StreamReader|OpenRead|File\]::Open|GetFiles|EnumerateFiles|Get-ChildItem|Select-String|ConvertFrom-Json|Start-Process|Process\]::Start|ProcessStartInfo|Get-NetAdapter|Get-CimInstance|Get-WmiObject|Win32_|Invoke-Expression|\biex\b|rasdial|rasphone|Get-VpnConnection|Registry')) $false
Check 'código lê placas pelo .NET' ($code -match 'NetworkInterface\]::GetAllNetworkInterfaces') $true
$head = [IO.File]::ReadAllBytes((Join-Path $HOST_DIR 'vpn.ps1'))[0..2]
Check 'vpn.ps1 tem BOM UTF-8' (($head | ForEach-Object { '{0:X2}' -f $_ }) -join '') 'EFBBBF'
Check 'sem C# novo: cs-bundle.ps1 não conhece o vpn' ((Get-Content -LiteralPath (Join-Path $HOST_DIR 'cs-bundle.ps1') -Raw) -match 'vpn') $false
Check 'sem C# novo: não existe vpn.cs' (Test-Path -LiteralPath (Join-Path $HOST_DIR 'vpn.cs')) $false

# ----- 10. capacidade e ligação no host -----
Check 'capacidade vpn: fixa em true no Windows' (Get-OneCapability 'vpn') $true
$main = Get-Content -LiteralPath (Join-Path $HOST_DIR 'notch2.ps1') -Raw
Check 'notch2.ps1: carrega o vpn.ps1, trata vpnWatch, zera no ready e para ao fechar' @(($main -match "'vpn\.ps1'"), ($main -match "'vpnWatch'\s+\{ Invoke-VpnAction"), ($main -match "'ready'\s+\{ Reset-VpnWatch"), ($main -match 'Stop-Tailscale; Stop-Vpn')) @($true, $true, $true, $true)

# ----- 11. leitores de verdade (só leitura das placas do .NET, ~26 ms; nada é ligado, aberto nem gravado) -----
$real = @(& $REAL_READERS.nics)
Check 'leitor real de placas: devolve placas com os cinco campos, tudo texto' @(($real.Count -gt 0), ((@($real[0].PSObject.Properties.Name) -join ',') -ceq 'Id,Name,Description,Type,Status'), ($real[0].Description -is [string])) @($true, $true, $true)
Check 'leitor real de placas: o Tailscale nunca vira linha' (@(ConvertTo-VpnAdapterItems $real | Where-Object { $_.name -match 'Tailscale' }).Count) 0
Check 'leitor real de pastas: as duas pastas do OpenVPN' ((@(& $REAL_READERS.profileRoots) | ForEach-Object { $_ -replace '^.*\\(OpenVPN\\config)$', '$1' }) -join ',') 'OpenVPN\config,OpenVPN\config'

Remove-Item -Recurse -Force $DATA -ErrorAction SilentlyContinue
if ($script:failures -gt 0) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo" -ForegroundColor Green
