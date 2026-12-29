# Teste das áreas de trabalho virtuais (virtual-desktops.ps1, Hook.DesktopStepKeys e ConsentWatch com caminho próprio).
# - Puras com dados inventados (IDs, nome); o C# vem compilado junto com os tipos do host (cs-bundle)
# - O módulo roda com leitura, injetor e procura de anti-cheat FALSOS: este teste NUNCA chama StepDesktop (nenhuma tecla é injetada) e NUNCA escreve no registro
# - ConsentWatch só com caminho que não existe (nada é vigiado de verdade)
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\areas.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:sent = New-Object System.Collections.Generic.List[object]
$script:logs = New-Object System.Collections.Generic.List[string]
$script:calls = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog($msg) { $script:logs.Add([string]$msg) }
function Send-ToUi($msg) { $script:sent.Add($msg) }
function Sent([string]$type) { , @($script:sent | Where-Object { $_.type -eq $type }) }
function Reset-Sent { $script:sent.Clear() }
# Cenário do host falso
$script:fakeBlock = $null
function Get-WindowsViewBlockNow { $script:fakeBlock }
function Request-WindowsView { $script:calls.Add('Request-WindowsView') }
function Set-KeyboardMode([bool]$on, [switch]$NoRestore) { $script:calls.Add("Set-KeyboardMode:$on") }

# ----- os tipos do host de verdade (mesma ordem do notch2.ps1: WPF, native.cs, cs-bundle.ps1) -----
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'native.cs')))
. (Join-Path $HOST_DIR 'cs-bundle.ps1')
Check 'compilação junta sem nada no log' @($script:logs).Count 0
foreach ($t in 'Notch2.WinKey.Hook', 'Notch2.WinKey.Decider', 'Notch2.SysIcons.ConsentWatch') { Check "tipo $t existe" ([bool]($t -as [type])) $true }
$ANTICHEATS = 'faceitclient', 'faceitservice', 'GCAC'
$script:uiReady = $true
$script:capsCache = @{}
$win = $null   # sem janela: o módulo não liga o vigia nem registra Closed
. (Join-Path $HOST_DIR 'virtual-desktops.ps1')
Check 'carregar o módulo não compilou nada e não logou nada' @($script:logs).Count 0

# ---------- 1. Puras ----------
function Bytes([int[]]$firsts) {
    # uma área = 16 bytes; o primeiro byte distingue as áreas (o resto é fixo)
    $out = New-Object byte[] ($firsts.Count * 16)
    for ($i = 0; $i -lt $firsts.Count; $i++) { $out[$i * 16] = [byte]$firsts[$i]; for ($j = 1; $j -lt 16; $j++) { $out[$i * 16 + $j] = [byte](0xA0 + $j) } }
    , $out
}
function Area([int]$first) { , (Bytes @($first)) }
function Show($r) { "$($r.index)/$($r.count)/$(if ($null -eq $r.guid) { '-' } else { 'guid' })" }

Check 'ids: vazio = 0/0' (Show (ConvertFrom-DesktopIds ([byte[]]@()) (Area 1))) '0/0/-'
Check 'ids: nulo = 0/0' (Show (ConvertFrom-DesktopIds $null $null)) '0/0/-'
Check 'ids: atual nula = 0/0' (Show (ConvertFrom-DesktopIds (Bytes @(1, 2)) $null)) '0/0/-'
Check 'ids: uma área só = 0/0 (uma área não mostra nada)' (Show (ConvertFrom-DesktopIds (Bytes @(1)) (Area 1))) '0/0/-'
Check 'ids: duas áreas, a primeira atual' (Show (ConvertFrom-DesktopIds (Bytes @(1, 2)) (Area 1))) '1/2/guid'
Check 'ids: duas áreas, a última atual' (Show (ConvertFrom-DesktopIds (Bytes @(1, 2)) (Area 2))) '2/2/guid'
$twelve = 1..12
Check 'ids: 12 áreas, a 7ª atual' (Show (ConvertFrom-DesktopIds (Bytes $twelve) (Area 7))) '7/12/guid'
Check 'ids: 12 áreas, a última atual' (Show (ConvertFrom-DesktopIds (Bytes $twelve) (Area 12))) '12/12/guid'
$seventeen = New-Object byte[] 17
Check 'ids: 17 bytes (não é múltiplo de 16) = 0/0' (Show (ConvertFrom-DesktopIds $seventeen (Area 1))) '0/0/-'
$shortCurrent = New-Object byte[] 15
Check 'ids: atual de 15 bytes = 0/0' (Show (ConvertFrom-DesktopIds (Bytes @(1, 2)) $shortCurrent)) '0/0/-'
Check 'ids: atual fora da lista = 0/0' (Show (ConvertFrom-DesktopIds (Bytes @(1, 2)) (Area 9))) '0/0/-'
$g = (ConvertFrom-DesktopIds (Bytes @(1, 2)) (Area 2)).guid
Check 'ids: o GUID sai no formato {…} e volta aos mesmos bytes' @(($g -match '^\{[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\}$'), ([BitConverter]::ToString(([guid]$g).ToByteArray()) -ceq [BitConverter]::ToString((Area 2)))) @($true, $true)

Check 'nome: nulo, número e vazio = null' @(($null -eq (ConvertTo-DesktopName $null)), ($null -eq (ConvertTo-DesktopName 5)), ($null -eq (ConvertTo-DesktopName '')), ($null -eq (ConvertTo-DesktopName "  `t  "))) @($true, $true, $true, $true)
Check 'nome: caracteres de controle saem' (ConvertTo-DesktopName "Tra`0bal`nho`r`t!") 'Trabalho!'
Check 'nome: acento e espaço do meio ficam' (ConvertTo-DesktopName '  Área de Estudo  ') 'Área de Estudo'
Check 'nome: corta em 40' ((ConvertTo-DesktopName ('x' * 100)).Length) 40
Check 'nome: 40 exatos ficam inteiros' ((ConvertTo-DesktopName ('y' * 40)).Length) 40
$emoji = ('a' * 39) + [char]::ConvertFromUtf32(0x1F600) + 'zzz'   # o par substituto começa no caractere 40
Check 'nome: não parte um par substituto ao meio' ((ConvertTo-DesktopName $emoji) -ceq ('a' * 39)) $true

# ---------- 2. O estado e o JSON ----------
$script:VDESK_READER = { @{ index = 0; count = 0; name = $null } }
Reset-Sent; $script:vdeskSig = $null; $script:vdeskIndex = -1; $script:vdeskCount = -1
Send-VirtualDesktops -Force
$json = (Sent 'virtualDesktops')[0] | ConvertTo-Json -Compress
Check 'JSON com uma área: name e blocked são null (nunca {})' ($json -match '"name":null' -and $json -match '"blocked":null' -and $json -match '"index":0' -and $json -match '"count":0') $true

$script:VDESK_READER = { @{ index = 2; count = 3; name = "Trab`0alho" } }
Reset-Sent; $script:calls.Clear()
Send-VirtualDesktops
Check 'com três áreas: manda 2/3 com o nome limpo' @((Sent 'virtualDesktops').Count, (Sent 'virtualDesktops')[0].index, (Sent 'virtualDesktops')[0].count, (Sent 'virtualDesktops')[0].name, ($null -eq (Sent 'virtualDesktops')[0].blocked)) @(1, 2, 3, 'Trabalho', $true)
Check 'mudou de área: a grade de janelas relê' @($script:calls | Where-Object { $_ -eq 'Request-WindowsView' }).Count 1
Send-VirtualDesktops; Send-VirtualDesktops
Check 'o mesmo estado não se repete' (Sent 'virtualDesktops').Count 1
Send-VirtualDesktops -Force
Check '-Force repete' (Sent 'virtualDesktops').Count 2
Check 'repetir sem mudar de área não relê a grade' @($script:calls | Where-Object { $_ -eq 'Request-WindowsView' }).Count 1
$script:fakeBlock = 'game'
Send-VirtualDesktops
Check 'mudar só o bloqueio manda de novo, com o motivo' @((Sent 'virtualDesktops').Count, (Sent 'virtualDesktops')[2].blocked) @(3, 'game')
Check 'mudar só o bloqueio não relê a grade' @($script:calls | Where-Object { $_ -eq 'Request-WindowsView' }).Count 1
$script:fakeBlock = $null
$script:VDESK_READER = { @{ index = 3; count = 3; name = $null } }
Send-VirtualDesktops
Check 'trocar de área manda de novo e relê a grade' @((Sent 'virtualDesktops')[3].index, @($script:calls | Where-Object { $_ -eq 'Request-WindowsView' }).Count) @(3, 2)
# leituras incoerentes viram "sem controle"
foreach ($case in @(@(5, 3), @(0, 3), @(1, 1), @(-1, 3), @(2, 0))) {
    $script:caseIndex = $case[0]; $script:caseCount = $case[1]
    $script:VDESK_READER = { @{ index = $script:caseIndex; count = $script:caseCount; name = 'Nome' } }
    $script:vdeskSig = $null
    Reset-Sent; Send-VirtualDesktops
    Check "leitura incoerente ($($case[0])/$($case[1])) = 0/0 sem nome" @((Sent 'virtualDesktops')[0].index, (Sent 'virtualDesktops')[0].count, ($null -eq (Sent 'virtualDesktops')[0].name)) @(0, 0, $true)
}
$script:VDESK_READER = { throw [InvalidOperationException]'SEGREDO-GUID' }
$script:vdeskSig = $null; Reset-Sent; $script:logs.Clear()
Send-VirtualDesktops; Send-VirtualDesktops
Check 'leitura com erro = 0/0 e o log tem só o tipo da exceção, uma vez' @((Sent 'virtualDesktops')[0].count, @($script:logs).Count, ($script:logs -join '|')) @(0, 1, 'Áreas de trabalho (ler): InvalidOperationException')
Reset-Sent; $script:uiReady = $false; $script:vdeskSig = $null
Send-VirtualDesktops
Check 'antes da interface pronta nada é mandado (só com -Force)' (Sent 'virtualDesktops').Count 0
$script:VDESK_READER = { @{ index = 1; count = 2; name = $null } }
$script:vdeskSig = $null; Reset-Sent
Sync-VirtualDesktops
Check 'Sync sem a interface pronta não manda nada' (Sent 'virtualDesktops').Count 0
$script:uiReady = $true
Sync-VirtualDesktops; Sync-VirtualDesktops
Check 'Sync com a interface pronta manda uma vez (sem janela, sem vigia)' @((Sent 'virtualDesktops').Count, (Sent 'virtualDesktops')[0].index, (Sent 'virtualDesktops')[0].count) @(1, 1, 2)

# ---------- 3. A troca, com injetor falso ----------
$script:stepCalls = New-Object System.Collections.Generic.List[string]
$script:stepResult = $true
$script:VDESK_STEPPER = { param([bool]$right) $script:calls.Add('stepper'); $script:stepCalls.Add($(if ($right) { 'next' } else { 'prev' })); $script:stepResult }
$script:anticheatOpen = $false
$script:VDESK_ANTICHEAT = { $script:anticheatOpen }
function Reset-Step {
    $script:calls.Clear(); $script:stepCalls.Clear(); $script:logs.Clear(); Reset-Sent
    $script:fakeBlock = $null; $script:anticheatOpen = $false; $script:stepResult = $true
    $script:VDESK_READER = { @{ index = 2; count = 3; name = $null } }
}
Reset-Step
Invoke-VirtualDesktopStep 'prev'
Check 'prev no meio: um passo para trás' @($script:stepCalls) @('prev')
Reset-Step
Invoke-VirtualDesktopStep 'next'
Check 'next no meio: um passo para a frente' @($script:stepCalls) @('next')
Check 'Set-KeyboardMode $false vem antes do injetor' @($script:calls) @('Set-KeyboardMode:False', 'stepper')

Reset-Step; $script:VDESK_READER = { @{ index = 1; count = 3; name = $null } }
Invoke-VirtualDesktopStep 'prev'
Check 'prev na primeira área: não injeta' @($script:stepCalls).Count 0
Invoke-VirtualDesktopStep 'next'
Check 'next na primeira área: injeta' @($script:stepCalls) @('next')
Reset-Step; $script:VDESK_READER = { @{ index = 3; count = 3; name = $null } }
Invoke-VirtualDesktopStep 'next'
Check 'next na última área: não injeta' @($script:stepCalls).Count 0
Reset-Step; $script:VDESK_READER = { @{ index = 0; count = 0; name = $null } }
Invoke-VirtualDesktopStep 'next'; Invoke-VirtualDesktopStep 'prev'
Check 'uma área só: não injeta' @($script:stepCalls).Count 0
Reset-Step; $script:VDESK_READER = { throw 'leitura quebrada' }
Invoke-VirtualDesktopStep 'next'
Check 'leitura com erro: não injeta' @($script:stepCalls).Count 0
Reset-Step
foreach ($bad in 'up', 'NEXT', 'Prev', '', 'next;', ' next') { Invoke-VirtualDesktopStep $bad }
Invoke-VirtualDesktopStep $null
Check 'dir inválido (outro valor, maiúscula, vazio, nulo): não injeta nem mexe no teclado' @(@($script:stepCalls).Count, @($script:calls).Count) @(0, 0)

foreach ($reason in 'anticheat', 'game', 'fullscreen') {
    Reset-Step; $script:fakeBlock = $reason
    Invoke-VirtualDesktopStep 'next'
    Check "bloqueio ${reason}: não injeta, não mexe no teclado, recusa no log e reenvia o estado" @(@($script:stepCalls).Count, ($script:calls -contains 'Set-KeyboardMode:False'), ($script:logs -join '|'), (Sent 'virtualDesktops').Count, (Sent 'virtualDesktops')[0].blocked) @(0, $false, "Áreas de trabalho: troca recusada ($reason)", 1, $reason)
}
Reset-Step; $script:anticheatOpen = $true   # a vigia em C# ainda diz "sem anti-cheat" (só olha a cada 5 s), mas o processo já existe
Invoke-VirtualDesktopStep 'prev'
Check 'vigia diz sem anti-cheat e o processo está lá: não injeta' @(@($script:stepCalls).Count, ($script:logs -join '|')) @(0, 'Áreas de trabalho: troca recusada (anticheat)')
Reset-Step; $script:VDESK_ANTICHEAT = { throw 'não deu para olhar' }
Invoke-VirtualDesktopStep 'prev'
Check 'não conseguir procurar o anti-cheat = trata como aberto, não injeta' @($script:stepCalls).Count 0
$script:VDESK_ANTICHEAT = { $script:anticheatOpen }
Reset-Step; $script:stepResult = $false
Invoke-VirtualDesktopStep 'next'
Check 'o Windows não aceitou: texto fixo no log' @($script:logs) @('Áreas de trabalho: o Windows não aceitou a troca')
Reset-Step; $script:VDESK_STEPPER = { throw [InvalidOperationException]'SEGREDO-AREA' }
Invoke-VirtualDesktopStep 'next'
Check 'injetor que dá erro: só o tipo da exceção no log' @($script:logs) @('Áreas de trabalho (trocar): InvalidOperationException')
$script:VDESK_STEPPER = { param([bool]$right) $script:calls.Add('stepper'); $script:stepCalls.Add($(if ($right) { 'next' } else { 'prev' })); $script:stepResult }

# ---------- 4. Log sem nome nem GUID ----------
Reset-Step
$script:VDESK_READER = { @{ index = 2; count = 3; name = 'SEGREDO-AREA' } }
$script:vdeskSig = $null
Send-VirtualDesktops -Force
$script:fakeBlock = 'game'; Invoke-VirtualDesktopStep 'next'; $script:fakeBlock = $null
$script:stepResult = $false; Invoke-VirtualDesktopStep 'prev'
$script:VDESK_READER = { throw [InvalidOperationException]'SEGREDO-AREA' }; $script:vdeskReadErr = ''; Send-VirtualDesktops -Force
$logText = $script:logs -join "`n"
Check 'log: nenhuma linha tem o nome da área, GUID nem a quantidade' @(($logText -match 'SEGREDO'), ($logText -match '[0-9a-f]{8}-[0-9a-f]{4}'), ($logText -match '\d+/\d+'), (@($script:logs).Count -gt 0)) @($false, $false, $false, $true)

# ---------- 5. C#: as teclas ----------
$H = [Notch2.WinKey.Hook]
$D = [Notch2.WinKey.Decider]
$UP = $D::UP
function Hex($keys) { (@($keys | ForEach-Object { '{0:X}' -f $_ }) -join '+') }
Check 'DesktopStepKeys esquerda: Ctrl↓, Win↓, ←↓, ←↑, Win↑, Ctrl↑' (Hex $H::DesktopStepKeys($false)) '11+5B+25+10025+1005B+10011'
Check 'DesktopStepKeys direita: Ctrl↓, Win↓, →↓, →↑, Win↑, Ctrl↑' (Hex $H::DesktopStepKeys($true)) '11+5B+27+10027+1005B+10011'
foreach ($right in $false, $true) {
    $keys = @($H::DesktopStepKeys($right))
    $pressed = @($keys | Where-Object { ($_ -band $UP) -eq 0 } | ForEach-Object { $_ -band 0xFF } | Sort-Object)
    $released = @($keys | Where-Object { ($_ -band $UP) -ne 0 } | ForEach-Object { $_ -band 0xFF } | Sort-Object)
    Check "tudo que aperta solta (right=$right)" @($pressed) @($released)
    Check "solta na ordem inversa de apertar (right=$right)" @(($keys[3..5] | ForEach-Object { $_ -band 0xFF })) @(($keys[2..0] | ForEach-Object { $_ -band 0xFF }))
    # cada tecla, vinda do próprio notch (SELF_MAGIC), passa sem ação
    $dec = New-Object Notch2.WinKey.Decider
    $dec.AcceptTestInjected = $true; $dec.MapWin = $true; $dec.MapS = $true; $dec.MapN = $true; $dec.MapA = $true; $dec.MapB = $true; $dec.MapTab = $true; $dec.MapAltTab = $true
    $clock = [uint32]5000
    $all = @()
    foreach ($k in $keys) {
        $clock += 10
        $r = $dec.OnKey(($k -band 0xFF), (($k -band $UP) -ne 0), $true, $D::SELF_MAGIC, $clock, $false, $false, $false, $false)
        $all += "$($r.Swallow)/$($r.Action)/$($null -eq $r.Inject)"
    }
    Check "o gancho ignora as seis teclas injetadas (right=$right)" @($all | Select-Object -Unique) @('False/0/True')
    Check 'depois delas a tecla Win do Decider não ficou apertada' $dec.WinDown $false
}

# ---------- 6. ConsentWatch ----------
$fired = New-Object System.Collections.Generic.List[string]
$disp = [System.Windows.Threading.Dispatcher]::CurrentDispatcher
$none = New-Object Notch2.SysIcons.ConsentWatch($disp, [Action]{ $fired.Add('x') }, [string[]]@('Software\NotchTesteNaoExiste\Areas'))
Check 'ConsentWatch com caminho que não existe: Watching falso' $none.Watching $false
$disposed = $true
try { $none.Dispose() } catch { $disposed = $false }
Check 'ConsentWatch sem chave: Dispose sem erro' $disposed $true
$old = New-Object Notch2.SysIcons.ConsentWatch($disp, [Action]{ $fired.Add('y') })
Check 'construtor antigo (dois argumentos) segue funcionando' ($old -is [Notch2.SysIcons.ConsentWatch]) $true
$old.Dispose()
$empty = New-Object Notch2.SysIcons.ConsentWatch($disp, [Action]{ }, [string[]]@())
Check 'ConsentWatch sem caminhos: nada a vigiar' $empty.Watching $false
$empty.Dispose()

# ---------- 7. Disponibilidade, capacidade e ligação no notch2.ps1 ----------
Check 'Test-VirtualDesktopsAvailable: devolve verdadeiro ou falso (sem erro)' ((Test-VirtualDesktopsAvailable) -is [bool]) $true
Check 'StepDesktop existe no Hook' ([bool]$H.GetMethod('StepDesktop')) $true
. (Join-Path $HOST_DIR 'capabilities.ps1')
Check 'capacidade virtualDesktops existe no detector' $CAPABILITY_DETECTORS.Contains('virtualDesktops') $true
Check 'capacidade: detector falso manda' ((Get-HostCapabilities -Detectors @{ virtualDesktops = { $false } }).virtualDesktops) $false
$main = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1'))
Check 'notch2.ps1: carrega o módulo depois do system-icons.ps1' ($main.IndexOf("'virtual-desktops.ps1'") -gt $main.IndexOf("'system-icons.ps1'")) $true
Check 'notch2.ps1: o passo vai para Invoke-VirtualDesktopStep' ($main -match "'virtualDesktopStep' \{ Invoke-VirtualDesktopStep \(\[string\]\`$msg\.dir\) \}") $true
Check 'notch2.ps1: o ready sincroniza e manda com -Force' ($main -match "'ready'\s+\{ Sync-VirtualDesktops; Send-VirtualDesktops -Force \}") $true
Check 'notch2.ps1: o Update-ScreenState sincroniza' ($main -match '(?m)^\s+Sync-VirtualDesktops\s+#') $true
Check 'capabilities.ps1: a capacidade vem depois de settingsTransfer' ((Get-Content -Raw -Encoding UTF8 (Join-Path $HOST_DIR 'capabilities.ps1')) -match '(?s)settingsTransfer\s*=.*virtualDesktops\s*=') $true
Stop-VirtualDesktops
Check 'Stop-VirtualDesktops sem vigia não dá erro' ($null -eq $script:vdeskWatch) $true

Write-Host ''
if ($script:failures -eq 0) { Write-Host 'Tudo certo.' -ForegroundColor Green; exit 0 }
Write-Host "$($script:failures) falha(s)." -ForegroundColor Red; exit 1
