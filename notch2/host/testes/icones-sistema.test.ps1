# Teste dos ícones do sistema (system-icons.cs e system-icons.ps1): unidades removíveis com ejeção segura e microfone/câmera em uso.
# - C# compilado junto com os tipos do host (cs-bundle), puras com dados inventados (barramento, junção de letras, veto -> motivo, ConsentStore -> lista)
# - Leitura de verdade, SÓ LEITURA: Drives.List() e o ConsentStore do registro desta máquina
# - O módulo (.ps1) com ejetor, lista e leitura de privacidade FALSOS: este teste nunca chama CM_Request_Device_Eject e nunca escreve no registro
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\icones-sistema.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:sent = New-Object System.Collections.Generic.List[object]
$script:logs = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog($msg) { $script:logs.Add([string]$msg) }
function Send-ToUi($msg) { $script:sent.Add($msg) }
function Get-AppIconKey([string]$parsing) { "app:$parsing" }
# Mensagens do tipo (a vírgula mantém a lista mesmo com uma só: sem ela o .Count seria o de chaves da tabela)
function Sent([string]$type) { , @($script:sent | Where-Object { $_.type -eq $type }) }
function Reset-Sent { $script:sent.Clear() }

# ----- os tipos do host de verdade (mesma ordem do notch2.ps1: WPF, native.cs, cs-bundle.ps1) -----
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'native.cs')))
. (Join-Path $HOST_DIR 'cs-bundle.ps1')
Check 'compilação junta sem nada no log' @($script:logs).Count 0
Check 'system-icons.cs entrou na compilação junta' ($script:csBundled -contains 'system-icons.cs') $true
foreach ($t in 'Notch2.SysIcons.Drives', 'Notch2.SysIcons.DriveWatch', 'Notch2.SysIcons.ConsentWatch', 'Notch2.SysIcons.Consent', 'Notch2.SysIcons.EjectResult') {
    Check "tipo $t existe" ([bool]($t -as [type])) $true
}

# ---------- 1. Puras do C# ----------
$D = [Notch2.SysIcons.Drives]
Check 'barramento: USB, SD e MMC entram' @($D::IsRemovableBus(7), $D::IsRemovableBus(12), $D::IsRemovableBus(13)) @($true, $true, $true)
Check 'barramento: NVMe (17), SATA (11), SCSI (1), virtual (14) e desconhecido ficam de fora' @($D::IsRemovableBus(17), $D::IsRemovableBus(11), $D::IsRemovableBus(1), $D::IsRemovableBus(14), $D::IsRemovableBus(0)) @($false, $false, $false, $false, $false)
Check 'veto: ejetou ou o dispositivo já não existe = pode remover (null)' @([string]$D::ReasonFor(0, 0), [string]$D::ReasonFor(0x0D, 0)) @('', '')
Check 'veto: app, serviço, arquivo aberto, fechamento pendente e sem motivo = em uso' @($D::ReasonFor(0x17, 3), $D::ReasonFor(0x17, 4), $D::ReasonFor(0x17, 5), $D::ReasonFor(0x17, 2), $D::ReasonFor(0x17, 0)) @('inUse', 'inUse', 'inUse', 'inUse', 'inUse')
Check 'veto: driver, dispositivo, direitos insuficientes e outros vetos = falhou' @($D::ReasonFor(0x17, 7), $D::ReasonFor(0x17, 6), $D::ReasonFor(0x17, 12), $D::ReasonFor(0x17, 9)) @('failed', 'failed', 'failed', 'failed')
Check 'veto: qualquer outro código de erro = falhou' @($D::ReasonFor(0x13, 0), $D::ReasonFor(0x33, 0)) @('failed', 'failed')

function New-Volume([string]$letter, [int]$disk, [uint32]$bus, [string]$label, [long]$size, [string]$instance) {
    $v = New-Object Notch2.SysIcons.DriveVolume
    $v.Letter = $letter; $v.Disk = $disk; $v.Bus = $bus; $v.VolumeLabel = $label; $v.Size = $size; $v.InstanceId = $instance
    $v
}
$vols = New-Object 'System.Collections.Generic.List[Notch2.SysIcons.DriveVolume]'
foreach ($v in @(
    (New-Volume 'F' 3 7 '' 8000000000 'USBSTOR\DISK&VEN_KING\111&0'),            # 2º volume do mesmo disco (sem nome)
    (New-Volume 'E' 3 7 'Kingston' 8000000000 'USBSTOR\DISK&VEN_KING\111&0'),     # 1º volume (com nome): vence o nome
    (New-Volume 'G' 5 12 '' 31914983424 'SD\DISK&VEN_SD\222&0'),                  # cartão SD
    (New-Volume 'D' 1 17 'Dados' 500000000000 'NVME\X&0'),                        # NVMe: nunca
    (New-Volume 'H' 7 7 'Sem instancia' 1000 '')                                  # USB sem dispositivo para ejetar: fora
)) { $vols.Add($v) }
$groups = @($D::Merge($vols))
Check 'junção: 2 unidades (o NVMe e o USB sem instância saem)' $groups.Count 2
Check 'junção: as letras do mesmo disco ficam juntas e em ordem' ($groups[0].Letters -join ',') 'E,F'
Check 'junção: o nome do primeiro volume que tem nome' $groups[0].VolumeLabel 'Kingston'
Check 'junção: o tamanho soma os volumes' $groups[0].Size 16000000000
Check 'junção: ordem pelo número do disco; o cartão SD é a segunda' @(($groups[1].Letters -join ','), $groups[1].Bus, $groups[1].Size) @('G', 12, 31914983424)
Check 'junção: lista vazia não devolve unidade' (@($D::Merge((New-Object 'System.Collections.Generic.List[Notch2.SysIcons.DriveVolume]'))).Count) 0
$one = New-Object 'System.Collections.Generic.List[Notch2.SysIcons.DriveVolume]'; $one.Add((New-Volume 'K' 9 7 '' -1 'USBSTOR\X&0'))
Check 'junção: tamanho desconhecido (-1) continua -1' (@($D::Merge($one))[0].Size) -1

$R = [Notch2.SysIcons.EjectResult]
$r1 = New-Object Notch2.SysIcons.EjectResult; $r2 = New-Object Notch2.SysIcons.EjectResult; $r2.Code = 0x17; $r2.Veto = 5; $r3 = New-Object Notch2.SysIcons.EjectResult; $r3.Code = 0x17; $r3.Veto = 7
Check 'EjectResult: Ok e Reason' @($r1.Ok, [string]$r1.Reason, $r2.Ok, $r2.Reason, $r3.Ok, $r3.Reason) @($true, '', $false, 'inUse', $false, 'failed')

# ConsentStore -> lista (dados inventados)
$C = [Notch2.SysIcons.Consent]
Check 'consent: em uso = começou e não parou' @($C::InUse(1, 0), $C::InUse(0, 0), $C::InUse(5, 9), $C::InUse(0, 9)) @($true, $false, $false, $false)
Check 'consent: # vira \ no caminho' $C::DecodePath('C:#Program Files#Discord#app-1.0#Discord.exe') 'C:\Program Files\Discord\app-1.0\Discord.exe'
function New-Raw([string]$key, [bool]$np, [long]$start, [long]$stop) {
    $r = New-Object 'Notch2.SysIcons.Consent+Raw'
    $r.Key = $key; $r.NonPackaged = $np; $r.Start = $start; $r.Stop = $stop
    $r
}
$raw = New-Object 'System.Collections.Generic.List[Notch2.SysIcons.Consent+Raw]'
foreach ($r in @(
    (New-Raw 'Microsoft.WindowsSoundRecorder_8wekyb3d8bbwe' $false 100 0),   # app da Store em uso
    (New-Raw 'Microsoft.WindowsCamera_8wekyb3d8bbwe' $false 100 200),        # Store, já parou
    (New-Raw 'C:#Apps#Discord#Discord.exe' $true 100 0),                     # comum, em uso e rodando
    (New-Raw 'C:#Apps#Caiu#Caiu.exe' $true 100 0),                           # comum, Stop = 0 velho: o processo não existe mais
    (New-Raw 'C:#Apps#Zoom#Zoom.exe' $true 0 0),                             # comum, nunca usou
    (New-Raw '' $true 100 0)                                                 # chave sem nome
)) { $raw.Add($r) }
$running = [Func[string, bool]]{ param($exe) $exe -eq 'C:\Apps\Discord\Discord.exe' }
$picked = @($C::Pick($raw, $running))
Check 'consent: em uso, o app comum só se o processo existe; ordem pelo nome' ($picked | ForEach-Object { $_.Key }) @('C:#Apps#Discord#Discord.exe', 'Microsoft.WindowsSoundRecorder_8wekyb3d8bbwe')
Check 'consent: app comum traz o .exe e nenhum pacote; o da Store, o contrário' @($picked[0].Exe, $picked[0].Package, $picked[1].Exe, $picked[1].Package) @('C:\Apps\Discord\Discord.exe', '', '', 'Microsoft.WindowsSoundRecorder_8wekyb3d8bbwe')
Check 'consent: sem conferência de processo, o app comum vale' (@($C::Pick($raw, $null)).Count) 3

# ---------- 2. Leitura de verdade (só leitura) ----------
$sw = [Diagnostics.Stopwatch]::StartNew()
$list = @($D::List())
Check 'List(): não quebra e devolve uma lista (vazia sem pendrive)' ($list.Count -ge 0) $true
Check "List(): leve ($($sw.ElapsedMilliseconds) ms < 3000)" ($sw.ElapsedMilliseconds -lt 3000) $true
$systemLetter = ([IO.Path]::GetPathRoot($env:WINDIR)).Substring(0, 1)
Check 'List(): o disco do Windows nunca aparece' (@($list | Where-Object { $_.Letters -contains $systemLetter }).Count) 0
Check 'List(): cada unidade tem instância, barramento removível e ao menos uma letra' (@($list | Where-Object { -not $_.InstanceId -or -not $D::IsRemovableBus($_.Bus) -or $_.Letters.Count -eq 0 }).Count) 0
$busSystem = $D::BusOf($systemLetter)
Check "BusOf: o disco do Windows responde ($busSystem) e não é removível" @(($busSystem -ge 0), (-not $D::IsRemovableBus([uint32]$busSystem))) @($true, $true)
$unused = @('Z', 'Y', 'X', 'W', 'V', 'U' | Where-Object { -not [IO.Directory]::Exists("$($_):\") })[0]
Check "BusOf: letra que não existe ($unused) devolve -1" $D::BusOf($unused) -1
$sigA = [Notch2.SysIcons.DriveWatch]::Signature(); $sigB = [Notch2.SysIcons.DriveWatch]::Signature()
Check 'assinatura das unidades: estável entre duas leituras seguidas' @(($sigA -eq $sigB), ($sigA.Length -gt 0)) @($true, $true)
$state = $C::Read([string[]]@('faceitclient.exe', 'faceitservice.exe', 'gcac.exe'))
Check 'ConsentStore de verdade: lê microfone e câmera sem quebrar' @(($null -ne $state), ($null -ne $state.Mic), ($null -ne $state.Cam)) @($true, $true, $true)
Check 'ConsentStore de verdade: todo uso traz chave e (.exe ou pacote)' (@(@($state.Mic) + @($state.Cam) | Where-Object { -not $_.Key -or (-not $_.Exe -and -not $_.Package) }).Count) 0
Check 'ConsentStore de verdade: ReadRaw devolve lista' ($null -ne $C::ReadRaw('microphone')) $true
Check 'ConsentStore de verdade: capacidade que não existe devolve lista vazia' (@($C::ReadRaw('naoexiste')).Count) 0
# Ejeção de uma instância fora da última lista: o C# recusa ANTES de falar com o Windows (nunca chega ao CM_Request_Device_Eject)
$fake = $D::Eject('USBSTOR\DISK&VEN_NOTCH_TESTE&PROD_NADA\0&0')
Check 'Eject de instância fora da última lista é recusado sem tocar no Windows' @($fake.Code, $fake.Reason) @(0x13, 'failed')
$none = $D::Eject('')
Check 'Eject de instância vazia é recusado' $none.Reason 'failed'

# ---------- 3. O módulo (.ps1) ----------
Add-Type -AssemblyName PresentationFramework, WindowsBase
$ANTICHEATS = 'faceitclient', 'faceitservice', 'GCAC'
$script:startApps = @(
    @{ id = 'Microsoft.WindowsSoundRecorder_8wekyb3d8bbwe!App'; name = 'Gravador de Voz' }
    @{ id = 'Outro_abc!App'; name = 'Outro' }
)
$script:capsCache = @{}
$win = $null   # sem janela: o módulo não liga os vigias nem registra Loaded/Closed
. (Join-Path $HOST_DIR 'system-icons.ps1')
Check 'carregar o módulo não compilou o C# de novo (já veio do bundle) e não logou nada' @($script:logs).Count 0

$disp = [System.Windows.Threading.Dispatcher]::CurrentDispatcher
function Pump([int]$ms) {
    $end = [DateTime]::UtcNow.AddMilliseconds($ms)
    while ([DateTime]::UtcNow -lt $end) {
        $f = New-Object System.Windows.Threading.DispatcherFrame
        [void]$disp.BeginInvoke([System.Windows.Threading.DispatcherPriority]::Background, [Action]{ $f.Continue = $false })
        [System.Windows.Threading.Dispatcher]::PushFrame($f)
        Start-Sleep -Milliseconds 30
    }
}
function New-Group([string]$instance, [string]$label, [string[]]$letters, [long]$size, [uint32]$bus = 7) {
    $g = New-Object Notch2.SysIcons.DriveGroup
    $g.InstanceId = $instance; $g.VolumeLabel = $label; $g.Letters = $letters; $g.Size = $size; $g.Bus = $bus
    $g
}
function New-Done($value) {
    $tcs = New-Object ('System.Threading.Tasks.TaskCompletionSource[' + $value.GetType().FullName + ']')
    $tcs.SetResult($value)
    $tcs.Task
}

# Nomes
Check 'nome: o do volume' (Get-DriveName 'Kingston' 7) 'Kingston'
Check 'nome: sem nome, USB = Disco removível' (Get-DriveName '' 7) 'Disco removível'
Check 'nome: sem nome, SD e MMC = Cartão de memória' @((Get-DriveName '  ' 12), (Get-DriveName '' 13)) @('Cartão de memória', 'Cartão de memória')
Check 'rótulo: uma letra' (Format-DriveLabel 'Kingston' @('e')) 'Kingston (E:)'
Check 'rótulo: duas letras do mesmo disco' (Format-DriveLabel 'Kingston' @('E', 'F')) 'Kingston (E:, F:)'
Check 'rótulo: nome do pacote da Store sem entrada no Iniciar' @((Get-PackageDisplayName 'Microsoft.WindowsSoundRecorder_8wekyb3d8bbwe'), (Get-PackageDisplayName 'Discord_xyz')) @('Windows Sound Recorder', 'Discord')

# Itens da mensagem drives
$items = [object[]](ConvertTo-DriveItems @((New-Group 'USBSTOR\A\1' 'Kingston' @('E', 'F') 15999000000), (New-Group 'SD\B\2' '' @('G') -1 12), $null, (New-Group '' 'sem instância' @('H') 5)))
Check 'itens: 2 unidades (a sem instância e a nula saem)' $items.Count 2
Check 'itens: id opaco d1, d2 e rótulo com as letras' @($items[0].id, $items[0].label, $items[1].id, $items[1].label) @('d1', 'Kingston (E:, F:)', 'd2', 'Cartão de memória (G:)')
Check 'itens: tamanho desconhecido vira null' @($items[0].size, ($null -eq $items[1].size)) @(15999000000, $true)
$again = [object[]](ConvertTo-DriveItems @((New-Group 'SD\B\2' '' @('G') 100 12)))
Check 'itens: o mesmo dispositivo mantém o id depois de outra leitura' $again[0].id 'd2'
Check 'itens: só o id da última leitura recebe ejeção' @($script:driveInfo.Keys.Count, $script:driveInfo.ContainsKey('d2'), $script:driveInfo.ContainsKey('d1')) @(1, $true, $false)

# Mensagem drives: só quando muda (ou com -Force); letters sempre lista, mesmo com uma letra
$script:driveItems = [object[]](ConvertTo-DriveItems @((New-Group 'USBSTOR\A\1' 'Kingston' @('E') 15999000000)))
$script:sysIconsOn = $true
Reset-Sent; $script:driveSig = $null
Send-Drives; Send-Drives
Check 'drives: a mesma lista duas vezes manda uma vez' (Sent 'drives').Count 1
Send-Drives -Force
Check 'drives: -Force manda de novo' (Sent 'drives').Count 2
$json = (Sent 'drives')[0] | ConvertTo-Json -Compress -Depth 5
Check 'drives: JSON com letters em lista e busy falso' ($json -match '"letters":\["E"\]' -and $json -match '"busy":false' -and $json -match '"label":"Kingston \(E:\)"') $true
$script:sysIconsOn = $false; Reset-Sent; $script:driveSig = $null; Send-Drives
Check 'drives: antes de a interface pedir (sysIcons) nada é mandado' (Sent 'drives').Count 0
$script:sysIconsOn = $true

# Ejeção com o ejetor FALSO (nunca ejeta de verdade)
$script:ejectCalls = New-Object System.Collections.Generic.List[string]
function New-Ejector($code, $veto) {
    $r = New-Object Notch2.SysIcons.EjectResult; $r.Code = $code; $r.Veto = $veto
    $script:fakeResult = New-Done $r
    $script:DRIVE_EJECTOR = { param([string]$instance) $script:ejectCalls.Add($instance); $script:fakeResult }
}
New-Ejector 0x17 5
$script:DRIVE_LISTER = { $script:listCalls++; New-Done ([Notch2.SysIcons.DriveGroup[]]@()) }
$script:listCalls = 0
Reset-Sent
Invoke-DriveEject 'd1'
Check 'ejetar: o ejetor falso recebeu a instância do id' ($script:ejectCalls -join ',') 'USBSTOR\A\1'
Check 'ejetar: enquanto roda, a lista mostra busy' ((Sent 'drives')[-1].items[0].busy) $true
Invoke-DriveEject 'd1'
Check 'ejetar: o mesmo id duas vezes não repete o pedido' $script:ejectCalls.Count 1
[void](Update-DriveEjects)
$res = Sent 'driveEjectResult'
Check 'ejetar: veto de arquivo aberto = em uso (ok falso)' @($res.Count, $res[0].id, $res[0].ok, $res[0].reason, $res[0].label) @(1, 'd1', $false, 'inUse', 'Kingston (E:)')
Check 'ejetar: terminou, busy some' ((Sent 'drives')[-1].items[0].busy) $false
Check 'ejetar: em uso não relê a lista (a unidade continua lá)' $script:listCalls 0

New-Ejector 0 0; Reset-Sent; $script:ejectCalls.Clear()
Invoke-DriveEject 'd1'
[void](Update-DriveEjects)
$res = Sent 'driveEjectResult'
Check 'ejetar: sucesso = pode remover (ok, reason null)' @($res[0].ok, ($null -eq $res[0].reason)) @($true, $true)
Check 'ejetar: sucesso relê a lista (a unidade já saiu)' $script:listCalls 1
Pump 400   # a leitura da lista falsa termina e o relógio entrega o resultado
Check 'ejetar: depois da leitura a lista vem sem a unidade' ((Sent 'drives')[-1].items.Count) 0

New-Ejector 0x17 7; Reset-Sent
$script:driveItems = [object[]](ConvertTo-DriveItems @((New-Group 'USBSTOR\A\1' 'Kingston' @('E') 15999000000)))
Invoke-DriveEject 'd1'; [void](Update-DriveEjects)
Check 'ejetar: veto de driver = falhou' (Sent 'driveEjectResult')[0].reason 'failed'

# Tarefa com erro, id inventado e tempo esgotado
$script:DRIVE_EJECTOR = { param([string]$instance) $tcs = New-Object 'System.Threading.Tasks.TaskCompletionSource[Notch2.SysIcons.EjectResult]'; $tcs.SetException((New-Object InvalidOperationException 'boom')); $tcs.Task }
Reset-Sent; Invoke-DriveEject 'd1'; [void](Update-DriveEjects)
Check 'ejetar: tarefa com erro = falhou' (Sent 'driveEjectResult')[0].reason 'failed'
New-Ejector 0 0; $script:ejectCalls.Clear(); Reset-Sent; Invoke-DriveEject 'd999'
Check 'ejetar: id fora da última lista é recusado (e nunca chega ao ejetor)' @((Sent 'driveEjectResult')[0].reason, $script:ejectCalls.Count) @('failed', 0)
$script:DRIVE_EJECTOR = { param([string]$instance) (New-Object 'System.Threading.Tasks.TaskCompletionSource[Notch2.SysIcons.EjectResult]').Task }   # nunca responde
$DRIVE_EJECT_TIMEOUT_MS = 100
Reset-Sent; Invoke-DriveEject 'd1'
Check 'ejetar: sem resposta ainda espera' (Update-DriveEjects) $true
Start-Sleep -Milliseconds 150
Check 'ejetar: passou o tempo: falhou e não espera mais' @((Update-DriveEjects), (Sent 'driveEjectResult')[0].reason) @($false, 'failed')
$driveEjectTimer.Stop()

# Leitura em segundo plano (lista falsa)
$script:DRIVE_LISTER = { $script:listCalls++; New-Done ([Notch2.SysIcons.DriveGroup[]]@((New-Group 'USBSTOR\Z\9' 'Novo' @('K') 2000000000))) }
$script:listCalls = 0; $script:driveSig = $null; Reset-Sent
Start-DriveRead; Start-DriveRead
Pump 500
Check 'leitura: dois pedidos seguidos viram duas leituras (a segunda ao fim da primeira)' $script:listCalls 2
Check 'leitura: a lista nova chega à interface uma vez' @((Sent 'drives').Count, (Sent 'drives')[0].items[0].label) @(1, 'Novo (K:)')

# Privacidade
function New-Use([string]$exe, [string]$package) { $u = New-Object Notch2.SysIcons.ConsentUse; $u.Exe = $exe; $u.Package = $package; $u.Key = "$exe$package"; $u }
$uses = ConvertTo-PrivacyUses @((New-Use '' 'Microsoft.WindowsSoundRecorder_8wekyb3d8bbwe'), (New-Use "$env:WINDIR\System32\notepad.exe" ''), (New-Use 'C:\Nao\Existe\Zoom.exe' ''), (New-Use 'C:\Outra\pasta\Zoom.exe' '')) $script:startApps
$uses = [object[]]$uses
Check 'privacidade: app da Store pelo nome do Menu Iniciar, com o ícone do Iniciar' @($uses[0].name, $uses[0].icon) @('Gravador de Voz', 'app:shell:AppsFolder\Microsoft.WindowsSoundRecorder_8wekyb3d8bbwe!App')
Check 'privacidade: .exe comum pela descrição do arquivo (ou o nome dele)' @(($uses[1].name.Length -gt 0), ($uses[1].icon -like 'app:*notepad.exe')) @($true, $true)
Check 'privacidade: .exe que não existe usa o nome do arquivo; o mesmo nome não repete' @($uses[2].name, $uses.Count) @('Zoom', 3)
Check 'privacidade: pacote sem entrada no Iniciar usa o nome do pacote, sem ícone' @((ConvertTo-PrivacyUses @((New-Use '' 'Outra.CoisaBoa_zzz')) @())[0].name, ($null -eq (ConvertTo-PrivacyUses @((New-Use '' 'Outra.CoisaBoa_zzz')) @())[0].icon)) @('Coisa Boa', $true)

$script:privacyState = New-Object Notch2.SysIcons.ConsentState
$script:PRIVACY_READER = { $script:privacyState }
$script:privacySig = $null; Reset-Sent
Send-Privacy -Force
$emptyJson = ConvertTo-Json (Sent 'privacy')[0] -Compress -Depth 5
Check 'privacidade: nada em uso manda mic e cam vazios (listas)' @((Sent 'privacy').Count, ($emptyJson -match '"mic":\[\]'), ($emptyJson -match '"cam":\[\]')) @(1, $true, $true)
Check 'privacidade: nada em uso, o relógio de releitura está parado' $privacyTimer.IsEnabled $false
$script:privacyState.Mic = [Notch2.SysIcons.ConsentUse[]]@((New-Use '' 'Microsoft.WindowsSoundRecorder_8wekyb3d8bbwe'))
Reset-Sent; Send-Privacy; Send-Privacy
Check 'privacidade: começou a usar o microfone: uma mensagem só, com o app' @((Sent 'privacy').Count, (Sent 'privacy')[0].mic[0].name, (Sent 'privacy')[0].cam.Count) @(1, 'Gravador de Voz', 0)
Check 'privacidade: com algo em uso o relógio de releitura roda' $privacyTimer.IsEnabled $true
$script:privacyState.Cam = [Notch2.SysIcons.ConsentUse[]]@((New-Use 'C:\Nao\Existe\Zoom.exe' ''))
Reset-Sent; Send-Privacy
Check 'privacidade: câmera entra junto, mic continua' @((Sent 'privacy').Count, (Sent 'privacy')[0].mic.Count, (Sent 'privacy')[0].cam[0].name) @(1, 1, 'Zoom')
$script:privacyState = New-Object Notch2.SysIcons.ConsentState
Reset-Sent; Send-Privacy
Check 'privacidade: parou de usar: lista vazia e relógio parado' @((Sent 'privacy')[0].mic.Count, (Sent 'privacy')[0].cam.Count, $privacyTimer.IsEnabled) @(0, 0, $false)
$script:PRIVACY_READER = { throw 'registro quebrou' }
Reset-Sent; $script:logs.Clear(); Send-Privacy -Force
Check 'privacidade: leitura que dá erro vai para o log e não manda nada' @((Sent 'privacy').Count, (@($script:logs | Where-Object { $_ -like 'Privacidade (ler):*' }).Count)) @(0, 1)

# Mensagens da interface
$script:PRIVACY_READER = { $script:privacyState }
$script:sysIconsOn = $false; $script:driveSig = $null; $script:privacySig = $null; Reset-Sent
$script:DRIVE_LISTER = { $script:listCalls++; New-Done ([Notch2.SysIcons.DriveGroup[]]@()) }
Invoke-SysIconsAction ([pscustomobject]@{ type = 'sysIcons' })
Check 'sysIcons: manda drives e privacy na hora e liga o envio por mudança' @((Sent 'drives').Count, (Sent 'privacy').Count, $script:sysIconsOn) @(1, 1, $true)
Pump 300
Check 'sysIcons: relê as unidades (o cache pode estar velho)' ($script:listCalls -ge 1) $true
$script:DRIVE_EJECTOR = { param([string]$instance) throw 'não pode ejetar de verdade no teste' }
$script:ejectCalls.Clear(); Reset-Sent
Invoke-SysIconsAction ([pscustomobject]@{ type = 'driveEject'; id = 'nao-existe' })
Check 'driveEject: id desconhecido nunca chega ao ejetor' @((Sent 'driveEjectResult')[0].reason, $script:ejectCalls.Count) @('failed', 0)
Stop-SystemIcons
Check 'Stop-SystemIcons: relógios parados' @($drivePoll.IsEnabled, $driveEjectTimer.IsEnabled, $privacyTimer.IsEnabled) @($false, $false, $false)

# ---------- 4. Capacidades e ligação no notch2.ps1 ----------
. (Join-Path $HOST_DIR 'capabilities.ps1')
Check 'capacidades: drives e privacyUse existem nos detectores, depois de trayMenu' @($CAPABILITY_DETECTORS.Contains('drives'), $CAPABILITY_DETECTORS.Contains('privacyUse'), (@($CAPABILITY_DETECTORS.Keys).IndexOf('drives') -gt @($CAPABILITY_DETECTORS.Keys).IndexOf('trayMenu'))) @($true, $true, $true)
$script:capsCache = @{}
Check 'capacidades: com o tipo compilado, drives e privacyUse = verdadeiras' @((Get-OneCapability 'drives'), (Get-OneCapability 'privacyUse')) @($true, $true)
Check 'capacidades: detectores falsos mandam' ((Get-HostCapabilities -Detectors @{ drives = { $false } }).drives) $false
$main = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1'))
Check 'notch2.ps1: carrega o módulo depois do tray.ps1' ($main.IndexOf("'system-icons.ps1'") -gt $main.IndexOf("'tray.ps1'")) $true
Check 'notch2.ps1: sysIcons e driveEject vão para Invoke-SysIconsAction' ($main -match "'sysIcons', 'driveEject' \} \{ Invoke-SysIconsAction") $true

Write-Host ''
if ($script:failures -eq 0) { Write-Host 'Tudo certo.' -ForegroundColor Green; exit 0 }
Write-Host "$($script:failures) falha(s)." -ForegroundColor Red; exit 1
