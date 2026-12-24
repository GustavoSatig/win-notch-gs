# Teste do remote.ps1 (celular: apps e energia): ids, listas do Iniciar e dos abertos, o que nunca aparece nem fecha, Modo Jogo / tela cheia / anti-cheat
# (a lista de janelas nem é lida), fechar e forçar com os prazos, a contagem de 15 s da energia (relógio falso), Cancelar, pedido pendente e o limite de 3 em 10 min.
# Tudo com leitores e executores falsos: nenhuma janela é lida, nenhum processo é fechado ou morto, nenhum shutdown.exe é iniciado.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\remoto.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
Add-Type -AssemblyName WindowsBase

# ----- o que o notch2.ps1 e os outros módulos dariam (falsos) -----
$script:logs = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]
$script:calls = New-Object System.Collections.Generic.List[string]
function Write-NotchLog([string]$m) { $script:logs.Add($m) }
function Send-ToUi($msg) { $script:sent.Add($msg) }
function Update-StartApps { $script:calls.Add('Update-StartApps') }
function Get-PinnedApps { @($script:fakePinned) }
function Invoke-AppsAction($msg) { $script:calls.Add("launch:$($msg.id)") }
function Invoke-PowerAction([string]$action, [string]$from = 'menu') { $script:calls.Add("power:$action|$from"); $true }
$script:startApps = @(); $script:fakePinned = @()
$script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false; $script:phoneProc = $null
$ANTICHEATS = 'faceitclient', 'faceitservice', 'GCAC'

# Partes reais do host: tray.ps1 (proteção e processos de hoje) e apps.ps1 (nome do app); só as funções e variáveis delas
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'tray.cs')))
function Get-HostParts([string]$file, [string[]]$functions, [string[]]$variables) {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR $file), [ref]$null, [ref]$null)
    $found = $ast.FindAll({ param($n)
        ($n -is [Management.Automation.Language.FunctionDefinitionAst] -and $functions -contains $n.Name) -or
        ($n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -match '^\$(script:)?(\w+)$' -and $variables -contains $Matches[2])
    }, $true)
    if (@($found).Count -ne ($functions.Count + $variables.Count)) { throw "Trecho de $file não achado (veio $(@($found).Count) de $($functions.Count + $variables.Count))" }
    foreach ($n in $found) { [scriptblock]::Create($n.Extent.Text) }   # quem chama carrega no escopo do script (dentro da função o ponto só vale nela)
}
foreach ($part in (Get-HostParts 'tray.ps1' @('Test-TrayCloseProtected', 'Get-TraySelfPids', 'Get-TrayFreshPids', 'Find-TrayStartApp') @('TRAY_CLOSE_PROTECTED', 'TRAY_BLOCK_EXES'))) { . $part }
foreach ($part in (Get-HostParts 'dock.ps1' @('Get-DockPackageFamily') @())) { . $part }
foreach ($part in (Get-HostParts 'apps.ps1' @('Get-ExeName') @('exeNames'))) { . $part }
. (Join-Path $HOST_DIR 'remote.ps1')
. (Join-Path $HOST_DIR 'remote-apps.ps1')

# relógio falso (segundos) e leitores falsos
$script:now = 1000.0
$script:REMOTE_CLOCK = { $script:now }
$script:wall = [DateTime]::new(2026, 12, 12, 12, 0, 0, [DateTimeKind]::Utc)
$script:REMOTE_WALL = { $script:wall }
$script:fakeWindows = @(); $script:windowReads = 0; $script:snapBlocked = $false   # fakeWindows = linhas de processo (Pid, ParentPid, Created, Name, Path, PrivateBytes, Windows)
$script:REMOTE_SNAPSHOT = { $script:windowReads++; @{ blocked = $script:snapBlocked; rows = $script:fakeWindows } }
$script:REMOTE_TRAYEXES = { @() }; $script:REMOTE_TRAYLIVE = { $null }
$script:anticheat = $false
$script:REMOTE_ANTICHEAT = { $script:anticheat }
$script:closed = New-Object System.Collections.Generic.List[string]
$script:REMOTE_CLOSER = { param($pids) $script:closed.Add(($pids -join '+')) }
$script:killed = New-Object System.Collections.Generic.List[int]; $script:killDenied = $false
$script:REMOTE_KILLER = { param($procId, $created) $script:killed.Add($procId); if ($script:killDenied) { 5 } else { 0 } }   # 0 ok, 5 negado, 1 sumiu
$script:REMOTE_LAUNCHER = { param($aumid) $script:calls.Add("aumid:$aumid") }
function Reset-Fakes {
    $script:logs.Clear(); $script:sent.Clear(); $script:calls.Clear(); $script:closed.Clear(); $script:killed.Clear()
    $script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false; $script:anticheat = $false; $script:killDenied = $false
    $script:windowReads = 0; $script:fakeWindows = @(); $script:snapBlocked = $false; $script:phoneProc = $null
    $script:remoteApps = @{}; $script:remoteRunning = @{}; $script:remoteClosing = @{}; $script:remoteKilled = @{}; $script:remotePower = $null; $script:remotePowerStamps.Clear()
    $script:now = 1000.0
}
function New-Win([int]$pid1, [string]$path, [string]$title = 'janela', [int]$windows = 1) { [pscustomobject]@{ Pid = $pid1; ParentPid = 1; Created = [long]$pid1 * 1000; Name = [IO.Path]::GetFileNameWithoutExtension($path); Path = $path; PrivateBytes = [long]5MB; Windows = $windows } }   # uma linha de processo com janela (o título nunca chega ao host)
$WIN = $env:WINDIR

# ---------- 1. ids ----------
$a1 = Get-RemoteId 'app' 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App'
Check 'id: 12 hex minúsculos' ($a1 -cmatch '^[0-9a-f]{12}$') $true
Check 'id: estável' (Get-RemoteId 'app' 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App') $a1
Check 'id: o tipo separa (app x run)' ((Get-RemoteId 'run' 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App') -ceq $a1) $false
Check 'id: alvo diferente, id diferente' ((Get-RemoteId 'app' 'outro') -ceq $a1) $false
$expected = ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes('run|c:\x\a.exe')))).Replace('-', '').ToLowerInvariant().Substring(0, 12)
Check 'id: 12 primeiros hex do SHA-256 de "run|<caminho>"' (Get-RemoteId 'run' 'c:\x\a.exe') $expected
Check 'nome: controle vira espaço e espaços se juntam' (ConvertTo-RemoteName "  Bloco`tde  `r`nNotas  ") 'Bloco de Notas'
Check 'nome: corta em 60' ((ConvertTo-RemoteName ('x' * 90)).Length) 60

# ---------- 2. lista do Iniciar ----------
$apps = @(
    @{ id = 'Z.App!App'; name = 'Zeta' }, @{ id = 'A.App!App'; name = 'Área de Trabalho' }, @{ id = 'N.App!App'; name = 'Notepad' },
    @{ id = 'B.App!App'; name = 'bússola' }, @{ id = 'Z.App!App'; name = 'Zeta repetido' }, @{ id = 'V.App!App'; name = '   ' }, @{ id = ''; name = 'Sem id' }
)
$list = ConvertTo-RemoteAppList $apps @(@{ id = 'N.App!App'; name = 'x' }, @{ id = 'Z.App!App'; name = 'x' }, @{ id = 'Some.App!App'; name = 'x' }, @{ id = 'N.App!App'; name = 'x' })
Check 'iniciar: 4 apps (duplicado, sem nome e sem id saem)' @($list.apps).Count 4
Check 'iniciar: por nome pt-BR, sem diferenciar maiúsculas e acento' (@($list.apps | ForEach-Object { $_.nome }) -join '|') 'Área de Trabalho|bússola|Notepad|Zeta'
Check 'iniciar: fixados na ordem do apps.json, sem o que não está no Iniciar nem repetido' (@($list.fixados) -join ',') ((Get-RemoteId 'app' 'N.App!App') + ',' + (Get-RemoteId 'app' 'Z.App!App'))
Check 'iniciar: o mapa leva o id ao AUMID' $list.map[(Get-RemoteId 'app' 'Z.App!App')] 'Z.App!App'
Check 'iniciar: item só tem id e nome' (@($list.apps[0].Keys | Sort-Object) -join ',') 'id,nome'
Check 'iniciar: nenhum AUMID na parte que vai ao celular' ((($list.apps | ForEach-Object { $_.id + $_.nome }) -join '') -match '!App') $false
$many = @(1..620 | ForEach-Object { @{ id = "P$_.App!App"; name = ('App {0:D4}' -f $_) } })
$manyPinned = @(1..40 | ForEach-Object { @{ id = "P$_.App!App"; name = 'x' } })
$bigList = ConvertTo-RemoteAppList $many $manyPinned
Check 'iniciar: no máximo 500 apps' @($bigList.apps).Count 500
Check 'iniciar: no máximo 24 fixados' @($bigList.fixados).Count 24
Check 'iniciar: sem apps devolve listas vazias' (@((ConvertTo-RemoteAppList @() @()).apps).Count) 0

# ---------- 3. o que nunca aparece nem fecha ----------
$self = [int[]]@(4242)
foreach ($p in "$WIN\System32\notepad.exe", "$WIN\explorer.exe", 'C:\notch2\Notch.exe', 'C:\Windows2\x\powershell.exe', 'C:\PS\pwsh.exe', 'C:\Program Files\Claude\claude.exe',
    'C:\Program Files (x86)\Microsoft\EdgeWebView\Application\msedgewebview2.exe', 'C:\FACEIT\faceitclient.exe', 'C:\FACEIT\faceitservice.exe', 'C:\GC\GCAC.exe', 'C:\GC\EMAC_x.exe',
    'C:\Riot\vgc.exe', 'C:\EAC\EasyAntiCheat_EOS.exe', 'C:\BE\BEService.exe', 'C:\Jogos\cs2.exe', 'D:\SteamLibrary\steamapps\common\Jogo\jogo.exe', 'C:\Program Files\Epic Games\Fortnite\f.exe',
    'C:\Riot Games\VALORANT\v.exe', 'C:\Program Files\EA Games\Apex\a.exe', 'C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games\Far Cry\fc.exe', '') {
    Check "escondido: $p" (Test-RemoteHidden $p @(1) $self) $true
}
Check 'escondido: o processo da ponte do celular (pid em selfPids)' (Test-RemoteHidden 'C:\Program Files\nodejs\node.exe' @(4242) $self) $true
Check 'escondido: o mesmo .exe sem o pid da ponte aparece' (Test-RemoteHidden 'C:\Program Files\nodejs\node.exe' @(77) $self) $false
foreach ($p in 'C:\Program Files\Notepad++\notepad++.exe', 'C:\Users\g\AppData\Local\Programs\Microsoft VS Code\Code.exe', 'C:\Program Files\Opera GX\opera.exe', 'C:\Program Files\Spotify\Spotify.exe') {
    Check "aparece: $p" (Test-RemoteHidden $p @(1) $self) $false
}

# ---------- 4. lista de abertos ----------
# Pastas "(teste)" não existem: com o app instalado na máquina, o nome viria da descrição do .exe de verdade
$closing = @{}
$wins = @(
    (New-Win 10 'C:\Program Files\Notepad++ (teste)\notepad++.exe' 'segredo.txt - Notepad++' 2),
    (New-Win 20 'C:\Program Files\Opera GX (teste)\opera.exe' 'Banco do Brasil'), (New-Win 30 "$WIN\explorer.exe" 'Pasta'), (New-Win 31 'C:\notch2\Notch.exe' 'Notch'),
    (New-Win 32 'C:\GC\GCAC.exe' 'gc'), (New-Win 33 'C:\Jogos\cs2.exe' 'CS2'), (New-Win 34 'C:\Program Files\nodejs\node.exe' 'node'), (New-Win 35 '' 'sem caminho'),
    (New-Win 36 'D:\SteamLibrary\steamapps\common\X\x.exe' 'x'), (New-Win 11 'C:\program files\notepad++ (teste)\NOTEPAD++.EXE' 'terceira')
)
$PROT = Read-ProtectedApps
$r = ConvertTo-RemoteAppGroups $wins @() $null @() ([int[]]@(34)) $PROT $closing 1000.0
Check 'abertos: só os dois apps normais (o nome vem do .exe)' (@($r.items | ForEach-Object { $_.nome }) -join '|') 'notepad++|opera'
Check 'abertos: notch, anti-cheat, jogos e o node da ponte contam como protegidos; o Windows e o sem caminho não' $r.protegidos 5
Check 'abertos: janelas por .exe (caixa do caminho não separa)' (@($r.items | ForEach-Object { $_.janelas }) -join ',') '3,1'
Check 'abertos: id é o de "run|<caminho minúsculo>"' $r.items[0].id (Get-RemoteId 'run' 'c:\program files\notepad++ (teste)\notepad++.exe')
Check 'abertos: campos do item' (@($r.items[0].Keys | Sort-Object) -join ',') 'estado,fechando,forcar,id,janelas,nome,onde,processos,ramMb,soFechar'
$json = ($r.items | ConvertTo-Json -Depth 6 -Compress)
Check 'abertos: nenhum título nem caminho vai à lista' (($json -match 'segredo|Banco do Brasil|Program Files|opera\.exe') -or ($json -match 'outro\.txt')) $false
Check 'abertos: o mapa guarda o .exe de cada id' $r.exes[$r.items[1].id].exe 'C:\Program Files\Opera GX (teste)\opera.exe'
$idN = $r.items[0].id
foreach ($case in @(@(0, $true, $false), @(4.9, $true, $false), @(5, $true, $true), @(119, $true, $true), @(120, $true, $true), @(121, $false, $false))) {
    $c = @{ $idN = @{ exe = 'x'; at = 1000.0 - $case[0] } }
    $q = ConvertTo-RemoteAppGroups $wins @() $null @() ([int[]]@(34)) $PROT $c 1000.0
    Check "fechando há $($case[0]) s: fechando/forçar" ("$($q.items[0].fechando)/$($q.items[0].forcar)") "$($case[1])/$($case[2])"
}
$wins45 = @(1..100 | ForEach-Object { New-Win (1000 + $_) ("C:\Apps\app$_.exe") })
Check 'abertos: no máximo 80' @((ConvertTo-RemoteAppGroups $wins45 @() $null @() ([int[]]@()) $PROT @{} 1000.0).items).Count 80

# ---------- 5. Modo Jogo, tela cheia e anti-cheat: a lista de janelas nem é lida ----------
foreach ($mode in 'gameOn', 'fullscreen', 'anticheat') {
    Reset-Fakes
    $script:fakeWindows = $wins
    if ($mode -eq 'anticheat') { $script:anticheat = $true } elseif ($mode -eq 'gameOn') { $script:gameOn = $true } else { $script:fullscreen = $true }
    $x = Invoke-RemoteAction 'running.list' $null
    Check "running.list com $mode = jogo" "$($x.ok)/$($x.erro)" 'False/jogo'
    Check "running.list com $mode não lê os processos" $script:windowReads 0
    $x = Invoke-RemoteAction 'running.close' $idN
    Check "running.close com $mode = jogo, sem ler processos" "$($x.erro)/$($script:windowReads)/$($script:closed.Count)" 'jogo/0/0'
    $x = Invoke-RemoteAction 'running.kill' $idN
    Check "running.kill com $mode = jogo, sem ler processos" "$($x.erro)/$($script:windowReads)/$($script:killed.Count)" 'jogo/0/0'
}
Reset-Fakes
$script:fullscreen = $true
$x = Invoke-RemoteAction 'apps.launch' $a1
Check 'apps.launch em tela cheia = jogo' "$($x.erro)/$($script:calls.Count)" 'jogo/0'

# ---------- 6. fechar e fechar de vez ----------
Reset-Fakes
$script:fakeWindows = $wins; $script:startApps = @()
$script:phoneProc = [pscustomobject]@{ Id = 34; HasExited = $false }   # a ponte do celular (node) nunca aparece
$x = Invoke-RemoteAction 'running.list' $null
Check 'running.list: ok com 2 apps' "$($x.ok)/$(@($x.resultado.apps).Count)" 'True/2'
$idN = ($x.resultado.apps | Where-Object { $_.nome -like 'notepad*' }).id
$idO = ($x.resultado.apps | Where-Object { $_.nome -like 'opera*' }).id
Check 'running.close: id fora da última lista = falhou' (Invoke-RemoteAction 'running.close' 'aaaaaaaaaaaa').erro 'falhou'
Check 'running.close: id fora do padrão = falhou' (Invoke-RemoteAction 'running.close' 'ABC').erro 'falhou'
$x = Invoke-RemoteAction 'running.close' $idN
Check 'running.close: ok e WM_CLOSE em todos os processos do grupo' "$($x.ok)/$($script:closed -join ';')" 'True/10+11'
Check 'running.close: a interface do PC recebe phoneAppClose com o nome e o passo' "$($script:sent[-1].type)/$($script:sent[-1].name)/$($script:sent[-1].step)" 'phoneAppClose/notepad++/close'
$script:now = 1002.0
Check 'running.list logo depois: fechando, ainda sem forçar' ((Invoke-RemoteAction 'running.list' $null).resultado.apps | Where-Object { $_.id -ceq $idN } | ForEach-Object { "$($_.estado)/$($_.fechando)/$($_.forcar)" }) 'fechando/True/False'
Check 'running.kill aos 2 s = falhou (cedo)' (Invoke-RemoteAction 'running.kill' $idN).erro 'falhou'
Check 'running.kill: nada foi morto cedo' $script:killed.Count 0
$script:now = 1006.0
Check 'running.list aos 6 s: continua e pode forçar' ((Invoke-RemoteAction 'running.list' $null).resultado.apps | Where-Object { $_.id -ceq $idN } | ForEach-Object { "$($_.estado)/$($_.fechando)/$($_.forcar)" }) 'continua/True/True'
Check 'running.kill: um app que nunca recebeu "Fechar" = falhou' (Invoke-RemoteAction 'running.kill' $idO).erro 'falhou'
$script:killDenied = $true
Check 'running.kill: acesso negado = negado' (Invoke-RemoteAction 'running.kill' $idN).erro 'negado'
Check 'running.kill negado: o estado do item é negado e ainda pode tentar' ((Invoke-RemoteAction 'running.list' $null).resultado.apps | Where-Object { $_.id -ceq $idN } | ForEach-Object { "$($_.estado)/$($_.forcar)" }) 'negado/True'
$script:killDenied = $false; $script:killed.Clear(); $script:sent.Clear()
$x = Invoke-RemoteAction 'running.kill' $idN
Check 'running.kill aos 6 s: ok, encerra os dois processos do grupo' "$($x.ok)/$($script:killed -join ',')" 'True/10,11'
Check 'running.kill: a interface do PC recebe phoneAppClose kill' "$($script:sent[-1].type)/$($script:sent[-1].name)/$($script:sent[-1].step)" 'phoneAppClose/notepad++/kill'
$script:fakeWindows = @($wins | Where-Object { $_.Pid -notin 10, 11 })
$x = Invoke-RemoteAction 'running.kill' $idN
Check 'running.kill depois que o grupo já saiu = falhou (nada a forçar)' "$($x.erro)/$($script:remoteClosing.ContainsKey($idN))" 'falhou/False'
$script:now = 1500.0
$script:fakeWindows = $wins
Check 'running.close com a lista de 8 min atrás = falhou' (Invoke-RemoteAction 'running.close' $idO).erro 'falhou'
[void](Invoke-RemoteAction 'running.list' $null)
$script:fakeWindows = @($wins | Where-Object { $_.Pid -ne 20 }); $script:closed.Clear()
Check 'running.close de app que já saiu: ok sem fechar nada' "$((Invoke-RemoteAction 'running.close' $idO).ok)/$($script:closed.Count)" 'True/0'
$script:fakeWindows = $wins; $script:snapBlocked = $true
Check 'running.close com anti-cheat que apareceu depois da lista = jogo' "$((Invoke-RemoteAction 'running.close' $idO).erro)/$($script:closed.Count)" 'jogo/0'
$script:snapBlocked = $false; $script:phoneProc = [pscustomobject]@{ Id = 20; HasExited = $false }
Check 'running.close de processo do próprio notch (pid da ponte) = falhou' "$((Invoke-RemoteAction 'running.close' $idO).erro)/$($script:closed.Count)" 'falhou/0'
$script:phoneProc = [pscustomobject]@{ Id = 34; HasExited = $false }
[void](Invoke-RemoteAction 'running.close' $idO)
$script:now = 1503.0
Check 'running.kill aos 3 s = falhou' ((Invoke-RemoteAction 'running.kill' $idO).erro) 'falhou'
$script:now = 1500.0 + 125.0
Check 'running.kill depois de 120 s = falhou' (Invoke-RemoteAction 'running.kill' $idO).erro 'falhou'

# ---------- 7. abrir app ----------
Reset-Fakes
$script:startApps = @(@{ id = 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App'; name = 'Bloco de Notas' }, @{ id = 'Spotify.App'; name = 'Spotify' })
$script:fakePinned = @(@{ id = 'Spotify.App'; name = 'Spotify' })
$x = Invoke-RemoteAction 'apps.list' $null
Check 'apps.list: ok, 2 apps e 1 fixado' "$($x.ok)/$(@($x.resultado.apps).Count)/$(@($x.resultado.fixados).Count)" 'True/2/1'
Check 'apps.list: os ids são os de app|AUMID' (@($x.resultado.apps | ForEach-Object { $_.id }) -contains $a1) $true
Check 'apps.list: chaves do resultado' (@($x.resultado.Keys | Sort-Object) -join ',') 'apps,fixados'
$script:calls.Clear()
$x = Invoke-RemoteAction 'apps.launch' $a1
Check 'apps.launch: abre o AUMID certo' "$($x.ok)/$($script:calls -join ';')" 'True/aumid:Microsoft.WindowsNotepad_8wekyb3d8bbwe!App'
$script:calls.Clear(); $script:remoteApps = @{}
$x = Invoke-RemoteAction 'apps.launch' $a1
Check 'apps.launch: sem mapa, refaz a lista e abre' "$($x.ok)/$($script:calls -join ';')" 'True/Update-StartApps;aumid:Microsoft.WindowsNotepad_8wekyb3d8bbwe!App'
$script:calls.Clear()
$x = Invoke-RemoteAction 'apps.launch' 'aaaaaaaaaaaa'
Check 'apps.launch: id desconhecido = falhou (depois de refazer o mapa)' "$($x.erro)/$(@($script:calls | Where-Object { $_ -like 'aumid:*' }).Count)" 'falhou/0'
Check 'apps.launch: id com maiúscula = falhou' (Invoke-RemoteAction 'apps.launch' 'AAAAAAAAAAAA').erro 'falhou'
Check 'apps.launch: id com quebra de linha no fim = falhou' (Invoke-RemoteAction 'apps.launch' ($a1 + "`n")).erro 'falhou'
Check 'running.close: id com quebra de linha no fim = falhou' (Invoke-RemoteAction 'running.close' ($a1 + "`n")).erro 'falhou'
$script:REMOTE_LAUNCHER = { param($aumid) throw 'nao abriu' }
Check 'apps.launch: o lançador falhou = falhou' (Invoke-RemoteAction 'apps.launch' $a1).erro 'falhou'
$script:REMOTE_LAUNCHER = { param($aumid) $script:calls.Add("aumid:$aumid") }

# ---------- 8. energia: contagem de 15 s ----------
Reset-Fakes
$x = Invoke-RemoteAction 'pc.shutdown' $null
Check 'pc.shutdown: ok e a interface recebe a contagem' "$($x.ok)/$($script:sent[0].type)/$($script:sent[0].action)/$($script:sent[0].origin)" 'True/remotePower/shutdown/celular'
Check 'pc.shutdown: o "até" é daqui a 15 s (ms desde 1970)' $script:sent[0].until (ConvertTo-RemoteEpochMs ($script:wall.AddSeconds(15)))
Check 'pc.shutdown: nada executou ainda' $script:calls.Count 0
$pend = Get-RemotePowerPending
Check 'pendente: ação e hora ISO em UTC' "$($pend.acao)/$($pend.ate)" 'shutdown/2026-12-12T12:00:15.000Z'
Check 'pc.restart durante a contagem = ocupado' (Invoke-RemoteAction 'pc.restart' $null).erro 'ocupado'
$script:now = 1014.9; Update-RemotePower
Check 'aos 14,9 s não executa' $script:calls.Count 0
$script:now = 1015.0; Update-RemotePower
Check 'aos 15 s executa uma vez, pelo Invoke-PowerAction, com origem celular' ($script:calls -join ';') 'power:shutdown|celular'
Check 'depois de executar não há pendente e o cartão some' "$($null -eq (Get-RemotePowerPending))/$($script:sent[-1].action)" 'True/'
$script:now = 1100.0; Update-RemotePower
Check 'não executa de novo' $script:calls.Count 1

# cada ação vira o nome certo
foreach ($pair in @(@('pc.sleep', 'sleep'), @('pc.restart', 'restart'), @('pc.signout', 'signout'))) {
    Reset-Fakes
    [void](Invoke-RemoteAction $pair[0] $null)
    $script:now = 1015.0; Update-RemotePower
    Check "$($pair[0]) executa $($pair[1])" ($script:calls -join ';') "power:$($pair[1])|celular"
}

# cancelamentos: Cancelar no notch, pc.cancel, notch fechando, interface caindo, Modo Jogo e tela cheia; nenhum executa
foreach ($way in 'notch', 'pc.cancel', 'fechando', 'interface', 'jogo', 'cheia', 'semUi') {
    Reset-Fakes
    [void](Invoke-RemoteAction 'pc.restart' $null)
    $script:now = 1005.0
    switch ($way) {
        'notch'     { Stop-RemotePower 'notch' }
        'pc.cancel' { [void](Invoke-RemoteAction 'pc.cancel' $null) }
        'fechando'  { Stop-RemotePower 'notch fechando' }
        'interface' { $script:uiReady = $false; Stop-RemotePower 'interface caiu' }
        'jogo'      { $script:gameOn = $true; Update-RemotePower }
        'cheia'     { $script:fullscreen = $true; Update-RemotePower }
        'semUi'     { $script:uiReady = $false; Update-RemotePower }
    }
    $script:now = 1020.0; $script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false; Update-RemotePower
    Check "cancelar ($way): nada executa, sem pendente e o cartão some" "$($script:calls.Count)/$($null -eq (Get-RemotePowerPending))/$($script:sent[-1].action)" '0/True/'
}
Reset-Fakes
Check 'pc.cancel sem contagem = ok' "$((Invoke-RemoteAction 'pc.cancel' $null).ok)/$($script:sent.Count)" 'True/0'
Reset-Fakes; $script:uiReady = $false
Check 'energia sem interface = falhou (sem aviso não executa)' "$((Invoke-RemoteAction 'pc.sleep' $null).erro)/$($script:sent.Count)" 'falhou/0'
Reset-Fakes; $script:fullscreen = $true
Check 'energia em tela cheia = jogo' (Invoke-RemoteAction 'pc.sleep' $null).erro 'jogo'
Reset-Fakes; $script:gameOn = $true
Check 'energia no Modo Jogo = jogo' (Invoke-RemoteAction 'pc.sleep' $null).erro 'jogo'

# limite de 3 em 10 min; cancelar não conta
Reset-Fakes
foreach ($i in 1..3) { $script:now = 1000.0 + $i * 20; Check "limite: pedido $i passa" (Invoke-RemoteAction 'pc.restart' $null).ok $true; $script:now += 15; Update-RemotePower }
$script:now = 1100.0
Check 'limite: o 4º em 10 min = limite' (Invoke-RemoteAction 'pc.restart' $null).erro 'limite'
Check 'limite: recusar não deixa contagem nem aviso' "$($null -eq (Get-RemotePowerPending))" 'True'
$script:now = 1000.0 + 20 + 601
Check 'limite: passados 10 min do primeiro, volta a passar' (Invoke-RemoteAction 'pc.restart' $null).ok $true
Reset-Fakes
foreach ($i in 1..5) { $script:now = 1000.0 + $i; [void](Invoke-RemoteAction 'pc.restart' $null); Stop-RemotePower 'notch' }
Check 'limite: 5 cancelamentos seguidos não contam' (Invoke-RemoteAction 'pc.restart' $null).ok $true

# ---------- 8b. energia pedida pelo próprio notch (origem notch): 10 s, sem limite, Agora ----------
Reset-Fakes
$x = Start-RemotePower 'shutdown' 'notch'
Check 'notch: ok e a interface recebe origem notch' "$($x.ok)/$($script:sent[0].type)/$($script:sent[0].action)/$($script:sent[0].origin)" 'True/remotePower/shutdown/notch'
Check 'notch: o "até" é daqui a 10 s' $script:sent[0].until (ConvertTo-RemoteEpochMs ($script:wall.AddSeconds(10)))
Check 'notch: o log diz 10 s (notch)' ($script:logs -join '|') 'Energia: shutdown em 10 s (notch)'
$script:now = 1009.9; Update-RemotePower
Check 'notch: aos 9,9 s não executa' $script:calls.Count 0
$script:now = 1010.0; Update-RemotePower
Check 'notch: aos 10 s executa uma vez com origem notch' ($script:calls -join ';') 'power:shutdown|notch'
Check 'notch: depois de executar o cartão some' "$($null -eq $script:remotePower)/$($script:sent[-1].action)" 'True/'
# só as três ações da contagem; o resto é recusado sem começar nada
Reset-Fakes
foreach ($bad in 'sleep', 'hibernate', 'lock', 'Shutdown', '') { Check "notch: '$bad' recusado" "$((Start-RemotePower $bad 'notch').ok)/$($null -eq $script:remotePower)/$($script:sent.Count)" 'False/True/0' }
# sem limite: 5 pedidos seguidos (cada um executado) passam
Reset-Fakes
foreach ($i in 1..5) { $script:now = 1000.0 + $i * 11; Check "notch: pedido $i sem limite" (Start-RemotePower 'restart' 'notch').ok $true; $script:now += 10; Update-RemotePower }
Check 'notch: os pedidos não entram na conta do celular' $script:remotePowerStamps.Count 0
$script:now = 2000.0
Check 'notch: depois de 5 pedidos o celular ainda passa' (Invoke-RemoteAction 'pc.restart' $null).ok $true
# um pedido por vez, de qualquer origem
Reset-Fakes
[void](Start-RemotePower 'shutdown' 'notch'); $script:logs.Clear()
Check 'notch: segundo pedido durante a contagem = ocupado, ignorado e logado' "$((Start-RemotePower 'restart' 'notch').erro)/$($script:remotePower.action)/$($script:logs -join '|')" 'ocupado/shutdown/Energia: restart ignorada (notch): já há contagem'
Check 'celular durante a contagem do notch = ocupado' (Invoke-RemoteAction 'pc.sleep' $null).erro 'ocupado'
# Agora
Reset-Fakes
[void](Start-RemotePower 'signout' 'notch'); $script:now = 1002.0
Check 'powerNow executa já, uma vez, com origem notch' "$(Invoke-PowerNow)/$($script:calls -join ';')" 'True/power:signout|notch'
Check 'powerNow: o cartão some e o log diz "agora"' "$($null -eq $script:remotePower)/$($script:sent[-1].action)/$($script:logs[-1] -eq 'Energia: signout agora (notch)' -or $script:logs[-2] -eq 'Energia: signout agora (notch)')" 'True//True'
$script:now = 1100.0; Update-RemotePower
Check 'powerNow: o tempo vencendo depois não executa de novo' $script:calls.Count 1
Check 'powerNow sem contagem = falso' (Invoke-PowerNow) $false
# a contagem do celular não aceita powerNow
Reset-Fakes
[void](Invoke-RemoteAction 'pc.shutdown' $null); $script:logs.Clear()
Check 'powerNow na contagem do celular: ignorado e a contagem segue' "$(Invoke-PowerNow)/$($script:calls.Count)/$($script:remotePower.action)/$($script:logs -join '|')" 'False/0/shutdown/Energia: agora ignorado (shutdown): contagem do celular'
Check 'celular: continua 15 s e origem celular' "$($script:remotePower.origin)/$([int]($script:remotePower.deadline - $script:remotePower.stamp))" 'celular/15'
# Modo Jogo: a do notch segue, a do celular cancela; tela cheia cancela as duas e não deixa começar
Reset-Fakes
[void](Start-RemotePower 'restart' 'notch'); $script:gameOn = $true
Stop-RemotePower 'Modo Jogo' 'celular'
Check 'Modo Jogo: Stop com origem celular não cancela a do notch' $script:remotePower.action 'restart'
$script:now = 1005.0; Update-RemotePower
Check 'Modo Jogo: Update não cancela a do notch' $script:remotePower.action 'restart'
$script:now = 1010.0; Update-RemotePower
Check 'Modo Jogo: a do notch executa no fim' ($script:calls -join ';') 'power:restart|notch'
Reset-Fakes; $script:gameOn = $true
Check 'Modo Jogo: o notch pode começar' (Start-RemotePower 'shutdown' 'notch').ok $true
Reset-Fakes; [void](Invoke-RemoteAction 'pc.restart' $null); $script:gameOn = $true
Stop-RemotePower 'Modo Jogo' 'celular'
Check 'Modo Jogo: Stop com origem celular cancela a do celular' "$($null -eq $script:remotePower)/$($script:calls.Count)" 'True/0'
Reset-Fakes
[void](Start-RemotePower 'shutdown' 'notch'); $script:fullscreen = $true; $script:now = 1003.0; Update-RemotePower
Check 'tela cheia cancela a do notch' "$($null -eq $script:remotePower)/$($script:calls.Count)" 'True/0'
Reset-Fakes; [void](Start-RemotePower 'shutdown' 'notch'); $script:fullscreen = $true
Stop-RemotePower 'tela cheia'
Check 'Stop sem origem (tela cheia) cancela a do notch' ($null -eq $script:remotePower) $true
Reset-Fakes; $script:fullscreen = $true
Check 'tela cheia: o notch não começa' "$((Start-RemotePower 'shutdown' 'notch').erro)/$($script:sent.Count)" 'jogo/0'
Reset-Fakes; [void](Start-RemotePower 'shutdown' 'notch'); $script:fullscreen = $true
Check 'tela cheia: powerNow não executa' "$(Invoke-PowerNow)/$($script:calls.Count)/$($null -eq $script:remotePower)" 'False/0/True'
Reset-Fakes; $script:uiReady = $false
Check 'sem interface: o notch não começa' "$((Start-RemotePower 'shutdown' 'notch').erro)/$($script:sent.Count)" 'falhou/0'
# Cancelar e notch fechando valem para as duas origens
Reset-Fakes; [void](Start-RemotePower 'shutdown' 'notch'); Stop-RemotePower 'notch'
Check 'Cancelar cancela a do notch, sem executar' "$($null -eq $script:remotePower)/$($script:calls.Count)/$($script:sent[-1].action)" 'True/0/'
Reset-Fakes; [void](Start-RemotePower 'shutdown' 'notch'); Stop-RemotePower 'notch fechando'
Check 'notch fechando cancela a do notch' ($null -eq $script:remotePower) $true
Reset-Fakes
Check 'origem desconhecida vira celular' (Start-RemotePower 'restart' 'outra').ok $true
Check 'origem desconhecida: 15 s e origem celular' "$($script:remotePower.origin)/$([int]($script:remotePower.deadline - $script:remotePower.stamp))" 'celular/15'
Check 'pc.hibernate continua fora da lista do celular' (Invoke-RemoteAction 'pc.hibernate' $null).erro 'acao'

# ---------- 9. resposta, erros e log ----------
Reset-Fakes
Check 'ação fora da lista = acao' (Invoke-RemoteAction 'pc.hibernate' $null).erro 'acao'
Check 'ação em outra caixa = acao' (Invoke-RemoteAction 'PC.SHUTDOWN' $null).erro 'acao'
$script:fakeWindows = $wins; [void](Invoke-RemoteAction 'running.list' $null)
$script:REMOTE_SNAPSHOT = { throw 'falha de leitura' }
Check 'leitura que falha = falhou (nunca lança)' (Invoke-RemoteAction 'running.list' $null).erro 'falhou'
$script:REMOTE_SNAPSHOT = { $script:windowReads++; @{ blocked = $script:snapBlocked; rows = $script:fakeWindows } }
$logText = $script:logs -join "`n"
Check 'log sem nome de app, título, caminho nem id' ($logText -match 'Notepad|Opera|segredo|Banco|Program Files|[0-9a-f]{12}') $false
Reset-Fakes; [void](Invoke-RemoteAction 'pc.shutdown' $null); Stop-RemotePower 'notch'
Check 'log da energia: só ação e motivo' ($script:logs -join '|') 'Energia: shutdown em 15 s (celular)|Energia: shutdown cancelada (notch)'

# ---------- 10. o arquivo ----------
$path = Join-Path $HOST_DIR 'remote.ps1'
$text = [IO.File]::ReadAllText($path)
Check 'remote.ps1 não executa energia por conta própria (só o Invoke-PowerAction do device.ps1)' ($text -match 'shutdown\.exe|Stop-Computer|Restart-Computer|rundll32|SetSuspendState|Start-Process') $false
Check 'remote.ps1 só fecha e mata pelos executores trocáveis (nenhum Stop-Process nem TerminateProcess direto)' ((@([regex]::Matches($text, 'Stop-Process|TerminateProcess|taskkill')).Count)) 0
$errs = $null
[void][Management.Automation.Language.Parser]::ParseFile($path, [ref]$null, [ref]$errs)
Check 'remote.ps1 sem erro de parser' $errs.Count 0
Check 'remote.ps1 tem BOM UTF-8' ([IO.File]::ReadAllBytes($path)[0..2] -join ',') '239,187,191'
Check 'o notch2.ps1 carrega o remote.ps1 antes do api.ps1' (([IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1')) -replace '(?s).*?(remote\.ps1).*?(api\.ps1).*', '$1 $2')) 'remote.ps1 api.ps1'

# ---------- 11. leituras reais, sem efeito ----------
$real = [bool](Test-RemoteAnticheat)
Check 'Test-RemoteAnticheat de verdade devolve verdadeiro/falso' ($real -is [bool]) $true
$freshPids = & { Get-TrayFreshPids 'C:\nao\existe\zzz-remoto.exe' }
Check 'Get-TrayFreshPids de um .exe que não existe devolve lista vazia (ou $null com anti-cheat rodando)' ($(if ($null -eq $freshPids) { $real } else { @($freshPids).Count -eq 0 })) $true

if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo." -ForegroundColor Green
