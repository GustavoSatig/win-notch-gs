# Teste de "Fechar" e "Fechar de vez" do celular (remote-apps.ps1 + Snapshot.TerminateChecked do running-apps.cs): fecha o GRUPO inteiro do app (Steam + auxiliar,
# WhatsApp + WebView2), confere de novo a trava, a foto e a lista de proteção, os prazos de 5 a 120 s, "só fechar" (Docker), pid + hora de início, negado, voltou,
# registro que some com o grupo, o aviso phoneAppClose e o log sem nome nem id.
# Tudo com fechador, matador e foto falsos: nenhum processo real é lido, fechado ou morto. A parte do C# só roda os caminhos que não encerram nada
# (hora de início errada, pid que não existe, o próprio processo, processo da lista de não abrir); -MatarFilhoProprio encerra UM processo ping que o próprio teste abriu.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\celular-fechar.test.ps1 [-MatarFilhoProprio]
# Sai com código 0 se tudo passou
param([switch]$MatarFilhoProprio)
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
function Write-NotchLog([string]$m) { $script:logs.Add($m) }
function Send-ToUi($msg) { $script:sent.Add($msg) }
function Update-StartApps { }
$script:startApps = @(); $script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false; $script:phoneProc = $null
$ANTICHEATS = 'faceitclient', 'faceitservice', 'GCAC'

# Partes reais do host: tray.ps1 (proteção, nome do app da Store), dock.ps1 (família do pacote) e apps.ps1 (nome do app)
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'tray.cs')))
function Get-HostParts([string]$file, [string[]]$functions, [string[]]$variables) {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR $file), [ref]$null, [ref]$null)
    $found = $ast.FindAll({ param($n)
        ($n -is [Management.Automation.Language.FunctionDefinitionAst] -and $functions -contains $n.Name) -or
        ($n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -match '^\$(script:)?(\w+)$' -and $variables -contains $Matches[2])
    }, $true)
    if (@($found).Count -ne ($functions.Count + $variables.Count)) { throw "Trecho de $file não achado (veio $(@($found).Count) de $($functions.Count + $variables.Count))" }
    foreach ($n in $found) { [scriptblock]::Create($n.Extent.Text) }
}
foreach ($part in (Get-HostParts 'tray.ps1' @('Test-TrayCloseProtected', 'Get-TraySelfPids', 'Get-TrayFreshPids', 'Find-TrayStartApp') @('TRAY_CLOSE_PROTECTED', 'TRAY_BLOCK_EXES'))) { . $part }
foreach ($part in (Get-HostParts 'dock.ps1' @('Get-DockPackageFamily') @())) { . $part }
foreach ($part in (Get-HostParts 'apps.ps1' @('Get-ExeName') @('exeNames'))) { . $part }
. (Join-Path $HOST_DIR 'remote.ps1')
. (Join-Path $HOST_DIR 'remote-apps.ps1')   # também compila o running-apps.cs (nos testes não há bundle)

# relógio, foto, fechador e matador falsos
$script:now = 1000.0
$script:REMOTE_CLOCK = { $script:now }
$script:fakeRows = @(); $script:snapBlocked = $false; $script:snapReads = 0
$script:REMOTE_SNAPSHOT = { $script:snapReads++; @{ blocked = $script:snapBlocked; rows = $script:fakeRows } }
$script:REMOTE_TRAYEXES = { , @() }; $script:REMOTE_TRAYLIVE = { $null }
$script:anticheat = $false
$script:REMOTE_ANTICHEAT = { $script:anticheat }
$script:closed = New-Object System.Collections.Generic.List[string]
$script:REMOTE_CLOSER = { param($pids) $script:closed.Add(($pids -join '+')) }
$script:killed = New-Object System.Collections.Generic.List[string]; $script:killCodes = @{}   # pid -> código (0 ok, 5 negado, 1 sumiu ou outro); o que não está aqui dá 0
$script:REMOTE_KILLER = { param($procId, $created) $script:killed.Add("${procId}:$created"); if ($script:killCodes.ContainsKey([int]$procId)) { [int]$script:killCodes[[int]$procId] } else { 0 } }
$PROT = Read-ProtectedApps
function Get-ExeName([string]$path) { [IO.Path]::GetFileNameWithoutExtension($path) }   # o nome do arquivo (os .exe reais desta máquina teriam a descrição deles)

function Reset-Fakes {
    $script:logs.Clear(); $script:sent.Clear(); $script:closed.Clear(); $script:killed.Clear(); $script:killCodes = @{}
    $script:fakeRows = @(); $script:snapBlocked = $false; $script:snapReads = 0; $script:anticheat = $false
    $script:gameOn = $false; $script:fullscreen = $false; $script:phoneProc = $null; $script:startApps = @()
    $script:remoteRunning = @{}; $script:remoteClosing = @{}; $script:remoteKilled = @{}; $script:remoteProtection = $PROT
    $script:now = 1000.0
}
function Row([int]$procId, [int]$parent, [string]$path, [long]$created, [int]$windows = 0, [long]$ram = 10MB) {
    [pscustomobject]@{ Pid = $procId; ParentPid = $parent; Created = $created; Name = [IO.Path]::GetFileNameWithoutExtension($path); Path = $path; PrivateBytes = $ram; Windows = $windows }
}
function Get-List { (Invoke-RemoteAction 'running.list' $null).resultado }
function Get-Item2($list, [string]$nome) { @($list.apps | Where-Object { $_.nome -ceq $nome })[0] }
function Id-Of([string]$nome) { (Get-Item2 (Get-List) $nome).id }

$steamRows = @((Row 100 1 'C:\Program Files (x86)\Steam\steam.exe' 10 1 80MB), (Row 101 100 'C:\Program Files (x86)\Steam\bin\cef\cef.win7x64\steamwebhelper.exe' 11 1 120MB),
    (Row 102 101 'C:\Program Files (x86)\Steam\bin\cef\cef.win7x64\steamwebhelper.exe' 12 0 50MB))
$whats = 'C:\Program Files\WindowsApps\5319275A.WhatsAppDesktop_2.2548.1.0_x64__cv1g1gvanyjgm\WhatsApp.Root.exe'
$webview = 'C:\Program Files (x86)\Microsoft\EdgeWebView\Application\126.0.1\msedgewebview2.exe'
$waRows = @((Row 200 1 $whats 20 0 100MB), (Row 201 200 $webview 21 0 40MB), (Row 202 201 $webview 22 0 30MB), (Row 203 202 $webview 23 0 20MB))
$waApps = @(@{ id = '5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App'; name = 'WhatsApp' })
$dockRows = @((Row 750 1 'C:\Program Files\Docker\Docker\Docker Desktop.exe' 10 1), (Row 751 750 'C:\Program Files\Docker\Docker\resources\com.docker.backend.exe' 11 0))
$other = @((Row 900 1 'C:\Apps\Visivel\visivel.exe' 100 1))

# ---------- 1. Fechar manda WM_CLOSE a todos os processos do grupo ----------
Reset-Fakes; $script:fakeRows = $steamRows + $other
$id = Id-Of 'steam'
$x = Invoke-RemoteAction 'running.close' $id
Check 'Fechar a Steam: ok e WM_CLOSE nos 3 processos (o webhelper e o filho dele também)' "$($x.ok)/$($script:closed -join ';')" 'True/100+101+102'
Check 'Fechar: nada foi morto' $script:killed.Count 0
Check 'Fechar: o pedido fica guardado com a chave do grupo' "$($script:remoteClosing[$id].key)/$($script:remoteClosing[$id].at)/$($script:remoteClosing[$id].name)" 'c:\program files (x86)\steam\steam.exe/1000/steam'
Check 'Fechar: a interface do PC recebe phoneAppClose (nome e passo)' "$($script:sent.Count)/$($script:sent[0].type)/$($script:sent[0].name)/$($script:sent[0].step)" '1/phoneAppClose/steam/close'
Check 'Fechar: log só com a contagem' ($script:logs -join '|') 'Celular: fechar app (3 processos)'
Check 'Fechar só mexe no grupo pedido (uma chamada ao fechador)' $script:closed.Count 1
$script:now = 1002.0
$item = Get-Item2 (Get-List) 'steam'
Check 'a lista aos 2 s: fechando, sem forçar' "$($item.estado)/$($item.fechando)/$($item.forcar)" 'fechando/True/False'
Check 'a lista aos 2 s: o outro app não ganha estado' ((Get-Item2 (Get-List) 'visivel').estado -eq $null) $true
$script:now = 1006.0
$item = Get-Item2 (Get-List) 'steam'
Check 'a lista aos 6 s: continua, pode forçar' "$($item.estado)/$($item.fechando)/$($item.forcar)" 'continua/True/True'
$json = (Get-List | ConvertTo-Json -Depth 6 -Compress)
Check 'JSON da lista: estado vira texto ou null (nunca {})' (($json -match '"estado":"continua"') -and ($json -match '"estado":null')) $true

# ---------- 2. a trava e a lista de proteção valem de novo na hora de fechar ----------
Reset-Fakes; $script:fakeRows = $steamRows + $other
$id = Id-Of 'steam'
$script:snapReads = 0; $script:anticheat = $true
$x = Invoke-RemoteAction 'running.close' $id
Check 'anti-cheat rodando: jogo, sem foto, sem WM_CLOSE, sem aviso' "$($x.erro)/$($script:snapReads)/$($script:closed.Count)/$($script:sent.Count)" 'jogo/0/0/0'
$script:anticheat = $false; $script:gameOn = $true
$x = Invoke-RemoteAction 'running.close' $id
Check 'Modo Jogo: jogo, sem foto' "$($x.erro)/$($script:snapReads)/$($script:closed.Count)" 'jogo/0/0'
$script:gameOn = $false; $script:fullscreen = $true
Check 'tela cheia: jogo, sem foto' "$((Invoke-RemoteAction 'running.close' $id).erro)/$($script:snapReads)" 'jogo/0'
$script:fullscreen = $false; $script:snapBlocked = $true
$x = Invoke-RemoteAction 'running.close' $id
Check 'anti-cheat que apareceu depois da lista (a foto nova achou): jogo, sem WM_CLOSE' "$($x.erro)/$($script:closed.Count)/$($script:sent.Count)/$($script:remoteClosing.Count)" 'jogo/0/0/0'
$script:snapBlocked = $false
$script:remoteProtection = Read-ProtectedApps (Join-Path $HOST_DIR 'protected-apps.json')
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('notch-fechar-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    $f = Join-Path $tmp 'p.json'
    [IO.File]::WriteAllText($f, '{"versao":1,"protegidos":[{"padrao":"steam*","motivo":"x"}],"pacotes":[],"soFechar":[]}')
    $script:remoteProtection = Read-ProtectedApps $f
} finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
$x = Invoke-RemoteAction 'running.close' $id
Check 'virou protegido depois da lista: falhou, sem WM_CLOSE, sem aviso' "$($x.erro)/$($script:closed.Count)/$($script:sent.Count)/$($script:remoteClosing.Count)" 'falhou/0/0/0'
$script:remoteProtection = $PROT
$script:phoneProc = [pscustomobject]@{ Id = 100; HasExited = $false }
Check 'processo do próprio notch no grupo: falhou' "$((Invoke-RemoteAction 'running.close' $id).erro)/$($script:closed.Count)" 'falhou/0'
$script:phoneProc = $null
$script:fakeRows = $other
$x = Invoke-RemoteAction 'running.close' $id
Check 'app que já saiu: ok, sem WM_CLOSE, sem aviso, sem registro' "$($x.ok)/$($script:closed.Count)/$($script:sent.Count)/$($script:remoteClosing.Count)" 'True/0/0/0'
Check 'id fora do padrão = falhou' (Invoke-RemoteAction 'running.close' 'ABC').erro 'falhou'
Check 'id que não está na última lista = falhou' (Invoke-RemoteAction 'running.close' 'aaaaaaaaaaaa').erro 'falhou'
$script:now = 1000.0 + 61.0
$script:fakeRows = $steamRows
Check 'lista de mais de 60 s = falhou' (Invoke-RemoteAction 'running.close' $id).erro 'falhou'

# ---------- 3. Fechar de vez: prazos ----------
foreach ($case in @(@(0.0, 'falhou'), @(4.9, 'falhou'), @(5.0, 'ok'), @(60.0, 'ok'), @(120.0, 'ok'), @(120.5, 'falhou'))) {
    Reset-Fakes; $script:fakeRows = $steamRows
    $id = Id-Of 'steam'
    [void](Invoke-RemoteAction 'running.close' $id)
    $script:killed.Clear()
    $script:now = 1000.0 + $case[0]
    $x = Invoke-RemoteAction 'running.kill' $id
    $got = if ($x.ok) { 'ok' } else { $x.erro }
    Check "Fechar de vez $($case[0]) s depois do Fechar = $($case[1])" "$got/$($script:killed.Count -gt 0)" "$($case[1])/$($case[1] -eq 'ok')"
}
Reset-Fakes; $script:fakeRows = $steamRows
$id = Id-Of 'steam'
$script:now = 1010.0
Check 'Fechar de vez sem ter pedido para fechar = falhou, nada morto' "$((Invoke-RemoteAction 'running.kill' $id).erro)/$($script:killed.Count)" 'falhou/0'
Check 'Fechar de vez com id fora do padrão = falhou' (Invoke-RemoteAction 'running.kill' 'ABC').erro 'falhou'

# trava e proteção valem também na hora de matar
Reset-Fakes; $script:fakeRows = $steamRows
$id = Id-Of 'steam'; [void](Invoke-RemoteAction 'running.close' $id)
$script:now = 1010.0; $script:snapReads = 0; $script:anticheat = $true
Check 'Fechar de vez com anti-cheat rodando: jogo, sem foto, nada morto' "$((Invoke-RemoteAction 'running.kill' $id).erro)/$($script:snapReads)/$($script:killed.Count)" 'jogo/0/0'
$script:anticheat = $false; $script:snapBlocked = $true
Check 'Fechar de vez com anti-cheat achado pela foto: jogo, nada morto' "$((Invoke-RemoteAction 'running.kill' $id).erro)/$($script:killed.Count)" 'jogo/0'
$script:snapBlocked = $false; $script:gameOn = $true
Check 'Fechar de vez no Modo Jogo: jogo, nada morto' "$((Invoke-RemoteAction 'running.kill' $id).erro)/$($script:killed.Count)" 'jogo/0'
$script:gameOn = $false; $script:phoneProc = [pscustomobject]@{ Id = 101; HasExited = $false }
Check 'Fechar de vez com processo do próprio notch no grupo: falhou, nada morto' "$((Invoke-RemoteAction 'running.kill' $id).erro)/$($script:killed.Count)" 'falhou/0'
$script:phoneProc = $null
$script:fakeRows = $other
Check 'Fechar de vez de um grupo que já saiu: falhou e o pedido de fechar é apagado' "$((Invoke-RemoteAction 'running.kill' $id).erro)/$($script:remoteClosing.Count)/$($script:killed.Count)" 'falhou/0/0'

# ---------- 4. só fechar (Docker) ----------
Reset-Fakes; $script:fakeRows = $dockRows
$id = Id-Of 'Docker Desktop'
$x = Invoke-RemoteAction 'running.close' $id
Check 'Docker: Fechar manda WM_CLOSE só ao que a lista não protege (o filho com.docker.* fica de fora)' "$($x.ok)/$($script:closed -join ';')" 'True/750'
$script:now = 1010.0
$item = Get-Item2 (Get-List) 'Docker Desktop'
Check 'Docker: depois de 10 s continua, mas sem forçar' "$($item.estado)/$($item.forcar)/$($item.soFechar)" 'continua/False/True'
$x = Invoke-RemoteAction 'running.kill' $id
Check 'Docker: Fechar de vez = falhou e nada morto' "$($x.erro)/$($script:killed.Count)" 'falhou/0'

# ---------- 5. Fechar de vez: o grupo inteiro, pid + hora de início ----------
Reset-Fakes; $script:fakeRows = $waRows + $other; $script:startApps = $waApps
$id = Id-Of 'WhatsApp'
$x = Invoke-RemoteAction 'running.close' $id
Check 'WhatsApp: Fechar manda WM_CLOSE ao pacote e aos 3 WebView2 (4 processos)' "$($x.ok)/$($script:closed -join ';')" 'True/200+201+202+203'
$script:now = 1006.0; $script:sent.Clear(); $script:logs.Clear()
$x = Invoke-RemoteAction 'running.kill' $id
Check 'WhatsApp: Fechar de vez ok' $x.ok $true
Check 'WhatsApp: o matador recebe pid e hora de início de cada um dos 4 (pacote + filhos)' ($script:killed -join ',') '200:20,201:21,202:22,203:23'
Check 'WhatsApp: guarda o fechar de vez com a hora de início do mais novo' "$($script:remoteKilled[$id].denied)/$($script:remoteKilled[$id].maxCreated)/$($script:remoteKilled[$id].at)" 'False/23/1006'
Check 'WhatsApp: a interface do PC recebe phoneAppClose kill com o nome' "$($script:sent.Count)/$($script:sent[0].type)/$($script:sent[0].name)/$($script:sent[0].step)" '1/phoneAppClose/WhatsApp/kill'
Check 'WhatsApp: log só com a contagem' ($script:logs -join '|') 'Celular: fechar de vez (4 processos)'
Check 'WhatsApp: os processos do outro app não foram tocados' (($script:killed | Where-Object { $_ -like '900:*' }).Count) 0
# os processos ainda aparecem na foto (o Windows leva um instante): continua, pode tentar de novo
$item = Get-Item2 (Get-List) 'WhatsApp'
Check 'logo depois, com os processos antigos ainda vivos: continua e pode forçar de novo' "$($item.estado)/$($item.forcar)" 'continua/True'
# pid reaproveitado (o matador devolve 1 para o 202): é pulado; os outros morrem; sem erro
Reset-Fakes; $script:fakeRows = $waRows; $script:startApps = $waApps
$id = Id-Of 'WhatsApp'; [void](Invoke-RemoteAction 'running.close' $id); $script:now = 1006.0
$script:killCodes[202] = 1; $script:sent.Clear()
$x = Invoke-RemoteAction 'running.kill' $id
Check 'pid reaproveitado (devolveu 1): é pulado, o resto é encerrado e dá ok' "$($x.ok)/$($script:killed.Count)/$($script:remoteKilled[$id].denied)" 'True/4/False'
# tudo "sumiu ou outro": nada encerrado, nada a avisar no PC
Reset-Fakes; $script:fakeRows = $waRows; $script:startApps = $waApps
$id = Id-Of 'WhatsApp'; [void](Invoke-RemoteAction 'running.close' $id); $script:now = 1006.0
foreach ($p in 200, 201, 202, 203) { $script:killCodes[$p] = 1 }
$script:sent.Clear()
$x = Invoke-RemoteAction 'running.kill' $id
Check 'nenhum processo era mais o mesmo: ok e nenhum aviso no PC' "$($x.ok)/$($script:sent.Count)" 'True/0'

# ---------- 6. negado ----------
Reset-Fakes; $script:fakeRows = $waRows; $script:startApps = $waApps
$id = Id-Of 'WhatsApp'; [void](Invoke-RemoteAction 'running.close' $id); $script:now = 1006.0
$script:killCodes[201] = 5; $script:sent.Clear(); $script:logs.Clear()
$x = Invoke-RemoteAction 'running.kill' $id
Check 'algum processo negado = negado (os outros foram tentados)' "$($x.ok)/$($x.erro)/$($script:killed.Count)" 'False/negado/4'
Check 'negado: log com "negado" e sem nome' ($script:logs -join '|') 'Celular: fechar de vez (4 processos, negado)'
Check 'negado: os que morreram avisam o PC' "$($script:sent.Count)/$($script:sent[0].step)" '1/kill'
$item = Get-Item2 (Get-List) 'WhatsApp'
Check 'negado: a lista mostra negado e deixa tentar de novo' "$($item.estado)/$($item.fechando)/$($item.forcar)" 'negado/True/True'
$script:killCodes = @{}; $script:killed.Clear()
$x = Invoke-RemoteAction 'running.kill' $id
Check 'depois de liberado, tentar de novo funciona' "$($x.ok)/$($script:killed.Count)/$($script:remoteKilled[$id].denied)" 'True/4/False'
# tudo negado: nada morreu, nenhum aviso no PC
Reset-Fakes; $script:fakeRows = $waRows; $script:startApps = $waApps
$id = Id-Of 'WhatsApp'; [void](Invoke-RemoteAction 'running.close' $id); $script:now = 1006.0
foreach ($p in 200, 201, 202, 203) { $script:killCodes[$p] = 5 }
$script:sent.Clear()
$x = Invoke-RemoteAction 'running.kill' $id
Check 'tudo negado (app de administrador): negado e nenhum aviso no PC' "$($x.erro)/$($script:sent.Count)" 'negado/0'
# o matador que lança vira "sumiu": nunca derruba a ação
Reset-Fakes; $script:fakeRows = $waRows; $script:startApps = $waApps
$id = Id-Of 'WhatsApp'; [void](Invoke-RemoteAction 'running.close' $id); $script:now = 1006.0
$script:REMOTE_KILLER = { param($procId, $created) throw 'erro do matador' }
$x = Invoke-RemoteAction 'running.kill' $id
Check 'matador que lança: ok (conta como sumiu) e sem derrubar a ação' $x.ok $true
$script:REMOTE_KILLER = { param($procId, $created) $script:killed.Add("${procId}:$created"); if ($script:killCodes.ContainsKey([int]$procId)) { [int]$script:killCodes[[int]$procId] } else { 0 } }

# ---------- 7. voltou, e o registro que some com o grupo ----------
Reset-Fakes; $script:fakeRows = $waRows; $script:startApps = $waApps
$id = Id-Of 'WhatsApp'; [void](Invoke-RemoteAction 'running.close' $id); $script:now = 1006.0
[void](Invoke-RemoteAction 'running.kill' $id)
$newRows = @((Row 300 1 $whats 50 0 100MB), (Row 301 300 $webview 51 0 40MB))
$script:fakeRows = $newRows; $script:now = 1009.0
$item = Get-Item2 (Get-List) 'WhatsApp'
Check 'abriu de novo 3 s depois (processos criados depois): voltou, sem forçar' "$($item.estado)/$($item.fechando)/$($item.forcar)" 'voltou/True/False'
$script:now = 1022.0
$item = Get-Item2 (Get-List) 'WhatsApp'
Check 'mais de 15 s depois, o app novo é só um app aberto (sem estado)' ($null -eq $item.estado) $true
Check 'e o fechar de vez velho é esquecido' $script:remoteKilled.Count 0

Reset-Fakes; $script:fakeRows = $waRows + $other; $script:startApps = $waApps
$id = Id-Of 'WhatsApp'; [void](Invoke-RemoteAction 'running.close' $id)
$script:fakeRows = $other; $script:now = 1003.0
[void](Get-List)
Check 'o grupo sumiu depois do Fechar: o pedido de fechar é apagado' $script:remoteClosing.Count 0
Reset-Fakes; $script:fakeRows = $waRows + $other; $script:startApps = $waApps
$id = Id-Of 'WhatsApp'; [void](Invoke-RemoteAction 'running.close' $id); $script:now = 1006.0
[void](Invoke-RemoteAction 'running.kill' $id)
$script:fakeRows = $other; $script:now = 1008.0; [void](Get-List)
Check 'sumiu depois do Fechar de vez: o pedido de fechar sai e o de matar fica 15 s (para o "voltou")' "$($script:remoteClosing.Count)/$($script:remoteKilled.Count)" '0/1'
$script:now = 1030.0; [void](Get-List)
Check 'passados 15 s sem o app voltar, o registro do fechar de vez também sai' $script:remoteKilled.Count 0
Reset-Fakes; $script:fakeRows = $other
$script:remoteClosing[(Get-RemoteId 'run' 'x')] = @{ key = 'c:\apps\visivel\visivel.exe'; at = 1000.0 }
$script:now = 1130.0; [void](Get-List)
Check 'pedido de fechar com mais de 120 s é esquecido' $script:remoteClosing.Count 0

# ---------- 8. Get-RemoteAppState (função pura) ----------
$cl = @{ at = 1000.0; maxCreated = 23L }; $ki = @{ at = 1000.0; denied = $false; maxCreated = 23L }; $kd = @{ at = 1000.0; denied = $true; maxCreated = 23L }
foreach ($case in @(
    @('sem pedido', $null, $null, @(1L), 1001.0, ''),
    @('fechar há 0 s', $cl, $null, @(1L), 1000.0, 'fechando'),
    @('fechar há 4,9 s', $cl, $null, @(1L), 1004.9, 'fechando'),
    @('fechar há 5 s', $cl, $null, @(1L), 1005.0, 'continua'),
    @('fechar há 120 s', $cl, $null, @(1L), 1120.0, 'continua'),
    @('fechar há 121 s', $cl, $null, @(1L), 1121.0, ''),
    @('morto há 3 s, processo antigo vivo', $cl, $ki, @(20L, 23L), 1003.0, 'continua'),
    @('morto há 3 s, negado, antigo vivo', $cl, $kd, @(20L), 1003.0, 'negado'),
    @('morto há 3 s, só processo novo', $cl, $ki, @(50L), 1003.0, 'voltou'),
    @('morto há 15 s, só processo novo', $cl, $ki, @(50L), 1015.0, 'voltou'),
    @('morto há 16 s, só processo novo', $cl, $ki, @(50L), 1016.0, ''),
    @('morto há 3 s, grupo sem processo (lista vazia)', $cl, $ki, @(), 1003.0, 'fechando'),
    @('morto há 130 s, antigo vivo, sem pedido de fechar', $null, $ki, @(20L), 1130.0, ''),
    @('fechar há 10 s, só processo criado depois (app aberto de novo)', @{ at = 1000.0; maxCreated = 23L }, $null, @(50L), 1010.0, ''),
    @('fechar há 10 s, processo antigo ainda vivo', @{ at = 1000.0; maxCreated = 23L }, $null, @(20L, 50L), 1010.0, 'continua')
)) {
    $got = Get-RemoteAppState $case[1] $case[2] ([long[]]$case[3]) ([double]$case[4])
    Check "estado: $($case[0])" ([string]$got) $case[5]
}

# ---------- 9. o nome do aviso e o log ----------
Reset-Fakes
$long = 'N' * 55
$script:fakeRows = @((Row 910 1 "C:\Apps\Longo\$long.exe" 10 1), (Row 911 1 'C:\Apps\AppSecreto\AppSecreto.exe' 11 1))
$idLong = Id-Of $long; $idSec = Id-Of 'AppSecreto'
[void](Invoke-RemoteAction 'running.close' $idLong)
Check 'phoneAppClose: nome de 55 caracteres vai cortado em 40' "$($script:sent[0].name.Length)/$($script:sent[0].step)" '40/close'
$script:sent.Clear(); $script:logs.Clear()
[void](Invoke-RemoteAction 'running.close' $idSec); $script:now = 1010.0
[void](Invoke-RemoteAction 'running.kill' $idSec)
Check 'phoneAppClose: mensagens com só type, name e step' (@($script:sent | ForEach-Object { ($_.Keys | Sort-Object) -join '/' }) -join '|') 'name/step/type|name/step/type'
Check 'log: só as duas linhas de contagem, sem nome nem id' ($script:logs -join '|') 'Celular: fechar app (1 processos)|Celular: fechar de vez (1 processos)'
Check 'log: nenhum nome de app nem id' (($script:logs -join '|') -match 'AppSecreto|NNNN|[0-9a-f]{12}') $false
Check 'a interface que cai (Send-ToUi lança) não derruba o fechar' ((& { function Send-ToUi($m) { throw 'sem interface' }; Reset-Fakes; $script:fakeRows = $steamRows; $i2 = Id-Of 'steam'; (Invoke-RemoteAction 'running.close' $i2).ok })) $true

# ---------- 10. Snapshot.TerminateChecked de verdade, só os caminhos que não encerram nada ----------
$blockedNow = $false
$rows = [Notch2.RunningApps.Snapshot]::Read([string[]]$REMOTE_BLOCK_NAMES, [string[]]@('ping'), [ref]$blockedNow)
if ($blockedNow) {
    Write-Host 'pulado: anti-cheat ou CS2 rodando (a leitura real não abre nada)'
} else {
    $me = [Diagnostics.Process]::GetCurrentProcess()
    $myRow = @($rows | Where-Object { $_.Pid -eq $me.Id })[0]
    Check 'a hora de início da leitura (NtQuery) é a mesma do GetProcessTimes (FILETIME)' ([long]$myRow.Created) ($me.StartTime.ToFileTime())
    Check 'o próprio processo nunca é encerrado (5), mesmo com a hora certa' ([Notch2.RunningApps.Snapshot]::TerminateChecked($me.Id, [long]$myRow.Created)) 5
    Check 'pid que não existe = 1 (sumiu)' ([Notch2.RunningApps.Snapshot]::TerminateChecked(2147483000, 1L)) 1
    Check 'pid 0 e pid 4 (sistema) = 5, sem tentar' "$([Notch2.RunningApps.Snapshot]::TerminateChecked(0, 0L))/$([Notch2.RunningApps.Snapshot]::TerminateChecked(4, 0L))" '5/5'
    # um processo ping aberto pelo próprio teste: hora errada = 1 e continua vivo; nome na lista de não abrir = 5 sem handle
    $child = [Diagnostics.Process]::Start((New-Object Diagnostics.ProcessStartInfo -Property @{ FileName = "$env:WINDIR\System32\ping.exe"; Arguments = '-n 20 127.0.0.1'; UseShellExecute = $false; CreateNoWindow = $true; RedirectStandardOutput = $true }))
    try {
        $real = $child.StartTime.ToFileTime()
        Check 'hora de início diferente (pid reaproveitado) = 1 e o processo continua vivo' "$([Notch2.RunningApps.Snapshot]::TerminateChecked($child.Id, $real + 1))/$($child.HasExited)" '1/False'
        $rows = [Notch2.RunningApps.Snapshot]::Read([string[]]$REMOTE_BLOCK_NAMES, [string[]]@('ping'), [ref]$blockedNow)
        if (-not $blockedNow) {
            Check 'o ping lido como "nome na lista de não abrir": sem caminho' (@($rows | Where-Object { $_.Pid -eq $child.Id })[0].Path) ''
            Check 'processo da lista de não abrir = 5 e continua vivo (nenhum handle aberto)' "$([Notch2.RunningApps.Snapshot]::TerminateChecked($child.Id, $real))/$($child.HasExited)" '5/False'
        }
        $rows = [Notch2.RunningApps.Snapshot]::Read([string[]]$REMOTE_BLOCK_NAMES, [string[]]@('faceit*'), [ref]$blockedNow)   # a lista de não abrir volta ao normal
        if ($MatarFilhoProprio -and -not $blockedNow) {
            Check 'hora de início certa: encerra o ping do próprio teste (0)' "$([Notch2.RunningApps.Snapshot]::TerminateChecked($child.Id, $real))" '0'
            Start-Sleep -Milliseconds 300; $child.Refresh()
            Check 'o ping saiu' $child.HasExited $true
            Check 'de novo no mesmo pid = 1 (sumiu)' ([Notch2.RunningApps.Snapshot]::TerminateChecked($child.Id, $real)) 1
        } else { Write-Host 'pulado: encerrar o ping do teste (use -MatarFilhoProprio)' }
    } finally { try { if (-not $child.HasExited) { $child.Kill() } } catch {}; $child.Dispose() }
}

# ---------- 11. o arquivo ----------
$apps = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'remote-apps.ps1'))
$remote = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'remote.ps1'))
$cs = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'running-apps.cs'))
Check 'remote-apps.ps1 não encerra nem abre processo por conta própria' ($apps -match 'Stop-Process|taskkill|CloseMainWindow|Get-Process|Start-Process|TerminateProcess') $false
Check 'remote.ps1 não encerra processo por conta própria' ($remote -match 'Stop-Process|taskkill|TerminateProcess') $false
Check 'remote.ps1: running.close e running.kill apontam para as funções do grupo' (($remote -match "'running.close' \{ return Close-RemoteAppGroup") -and ($remote -match "'running.kill'  \{ return Stop-RemoteAppGroup")) $true
Check 'remote.ps1 não tem mais o leitor de processos por .exe nem as funções antigas' ($remote -match 'REMOTE_PIDS|function Close-RemoteApp\b|function Stop-RemoteApp\b') $false
Check 'running-apps.cs: TerminateChecked confere a lista de não abrir antes de abrir o processo' ($cs.IndexOf('untouchable.Contains') -lt $cs.IndexOf('OpenProcess(0x0001')) $true
Check 'running-apps.cs: TerminateChecked confere a hora de início antes do TerminateProcess' ($cs.IndexOf('c != created') -lt $cs.IndexOf('TerminateProcess(h, 1)')) $true
Check 'running-apps.cs: nunca lê título de janela (só o tamanho)' ($cs -match 'GetWindowText\(') $false
$errs = $null; [void][Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR 'remote-apps.ps1'), [ref]$null, [ref]$errs)
Check 'remote-apps.ps1 sem erro de parser e com BOM' "$($errs.Count)/$([IO.File]::ReadAllBytes((Join-Path $HOST_DIR 'remote-apps.ps1'))[0..2] -join ',')" '0/239,187,191'

if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo." -ForegroundColor Green
