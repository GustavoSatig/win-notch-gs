# Teste dos Recentes do dock (jumplist.ps1 e jumplist.cs): candidatos a AppID, quando pode ler, a lista que vai à interface (no máximo 5, ids e ícones),
# recusa de key/id fora da última lista, nada de nome em log, ícones por tipo e o C# real (regras puras, leitura do Windows só com contagens, ícones, abrir).
# Funções reais do host; o Windows entra só pelo tipo Notch2.JumpList.Reader (leitura das listas do próprio Windows, sem escrever nada e sem abrir
# nada: o item de teste que passa pelo "abrir" não tem caminho nem PIDL, então o Open só devolve o código 6). Nenhum nome de arquivo real é impresso.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\jumplist.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:logged = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]
$script:calls = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Import-HostFunctions([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $texts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text })
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}

# ----- o host em volta (simulado): log, mensagens para a interface, modo e lista do dock -----
function Write-NotchLog($msg) { $script:logged.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function Send-Image($key, [byte[]]$bytes) { $script:calls.Add("image:${key}:$($bytes.Length):$('{0:X2}{1:X2}' -f $bytes[0], $bytes[1])") }
function Set-KeyboardMode([bool]$on, [switch]$NoRestore) { $script:calls.Add("teclado:$on") }
function Test-DockMode { if ($script:boom) { throw 'segredo-no-erro C:\Users\quem\arquivo.txt' }; [bool]$script:dockMode }
function Find-DockApp([string]$key) { foreach ($a in $script:dockApps) { if ($a.key -eq $key) { return $a } }; $null }
function Get-DockStartIndex { $script:fakeIdx }
function Reset-State {
    $script:logged.Clear(); $script:sent.Clear(); $script:calls.Clear()
    $script:jumpGen = 0; $script:jumpJob = $null; $script:jumpLast = $null; $script:jumpApps = @{}
    $script:jumpIconJobs.Clear(); $script:jumpIconWait = @{}; $script:jumpOpenJobs.Clear()
    $script:imageCache = @{}; $script:pollStarts = 0; $script:expireStarts = 0
    $script:dockMode = $true; $script:gameOn = $false; $script:fullscreen = $false; $script:boom = $false
}
function Last-List { @($script:sent | Where-Object { $_.type -eq 'dockJumpList' } | Select-Object -Last 1)[0] }

Add-Type -AssemblyName PresentationCore, WindowsBase
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'jumplist.cs')))   # o tipo real (o powershell.exe separado, mais abaixo, confere com os tipos do host)
$jumpFile = Join-Path $HOST_DIR 'jumplist.ps1'
foreach ($b in (Import-HostFunctions $jumpFile @('Resolve-JumpAppIds', 'Get-JumpStoreAumid', 'Test-JumpAllowed', 'Get-JumpIconType', 'Test-JumpReady', 'Get-JumpContext', 'Request-DockJump', 'Receive-JumpRead', 'Send-DockJumpList', 'Start-JumpIcons', 'ConvertTo-JumpIconPng', 'Receive-JumpIcons', 'Open-DockJump', 'Invoke-DockJumpAction'))) { . $b }
# as constantes do módulo (só as atribuições de topo JUMP_*)
$jumpAst = [Management.Automation.Language.Parser]::ParseFile($jumpFile, [ref]$null, [ref]$null)
foreach ($st in $jumpAst.EndBlock.Statements) { if ($st -is [Management.Automation.Language.AssignmentStatementAst] -and $st.Left.Extent.Text -match '^\$JUMP_') { Invoke-Expression $st.Extent.Text } }
$script:jumpIconJobs = New-Object System.Collections.Generic.List[object]
$script:jumpOpenJobs = New-Object System.Collections.Generic.List[object]
# os cronômetros do módulo, só contando as chamadas
$jumpPoll = [pscustomobject]@{}; $jumpPoll | Add-Member ScriptMethod Start { $script:pollStarts++ }; $jumpPoll | Add-Member ScriptMethod Stop { }
$jumpExpire = [pscustomobject]@{}; $jumpExpire | Add-Member ScriptMethod Start { $script:expireStarts++ }; $jumpExpire | Add-Member ScriptMethod Stop { }

Check 'constantes do módulo lidas (máx. 5, prazo 1500 ms, 4 candidatos)' @($JUMP_MAX, $JUMP_TIMEOUT_MS, $JUMP_CANDIDATES) @(5, 1500, 4)

# ---------- 1. Candidatos a AppID ----------
function Ids($key, $wins, $startId, $aumidOf, $max = 4) { @(Resolve-JumpAppIds $key ([string[]]$wins) $startId $aumidOf $max) -join ' | ' }
Check 'candidatos: chave aumid vem primeiro' (Ids 'aumid:Microsoft.VisualStudioCode' @() 'Microsoft.VisualStudioCode' @{ 'Microsoft.VisualStudioCode' = 'Microsoft.VisualStudioCode' }) 'Microsoft.VisualStudioCode'
Check 'candidatos: AUMID da janela depois da chave, sem repetir (maiúsculas não contam)' (Ids 'aumid:App.Um' @('app.um', 'App.Dois') 'x' @{}) 'App.Um | App.Dois'
Check 'candidatos: AUMID da janela de um app exe (Opera: o AUMID explícito)' (Ids 'exe:c:\opera\opera.exe' @('Opera.Explicito') 'op' @{}) 'Opera.Explicito | c:\opera\opera.exe'
Check 'candidatos: AUMID do app do Iniciar (aumidOf pelo startId)' (Ids 'exe:c:\a\a.exe' @() 'id-do-iniciar' @{ 'id-do-iniciar' = 'Editora.App' }) 'Editora.App | c:\a\a.exe'
Check 'candidatos: startId com barra ({KNOWNFOLDER}\...) entra antes do .exe' (Ids 'exe:c:\pf\notepad++\notepad++.exe' @() '{6D809377-6AF0-444B-8957-A3773F02200E}\Notepad++\notepad++.exe' @{ '{6D809377-6AF0-444B-8957-A3773F02200E}\Notepad++\notepad++.exe' = '' }) '{6D809377-6AF0-444B-8957-A3773F02200E}\Notepad++\notepad++.exe | c:\pf\notepad++\notepad++.exe'
Check 'candidatos: aumidOf igual ao startId com barra não repete' (Ids 'aumid:{F}\A\a.exe' @() '{F}\A\a.exe' @{ '{F}\A\a.exe' = '{F}\A\a.exe' }) '{F}\A\a.exe'
Check 'candidatos: no máximo 4 (a ordem decide quais ficam)' (Ids 'aumid:A' @('B', 'C') 'st\x' @{ 'st\x' = 'D' }) 'A | B | C | D'
Check 'candidatos: o limite vale também para menos de 4' (Ids 'aumid:A' @('B', 'C') 'st' @{} 2) 'A | B'
Check 'candidatos: chave exe de janela sem app do Iniciar perde o "|id da janela"' (Ids 'exe:c:\jogo\jogo.exe|66012' @() '' @{}) 'c:\jogo\jogo.exe'
Check 'candidatos: sem nada, lista vazia (e não devolve $null)' (@(Resolve-JumpAppIds 'exe:' $null $null $null 4).Count) 0
Check 'candidatos: AUMID vazio e gigante (> 520) ficam de fora' (Ids 'aumid:Ok' @('', ('x' * 521)) '' @{}) 'Ok'
Check 'candidatos: startId desconhecido no aumidOf não quebra' (Ids 'aumid:Ok' @() 'nao-esta' @{ outro = 'x' }) 'Ok'

# ---------- 2. AUMID de app da Store ----------
Check 'Store: o AUMID com "!" é o da Store' (Get-JumpStoreAumid @('Microsoft.VisualStudioCode', 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App')) 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App'
Check 'Store: caminho com "!" não vale' (Get-JumpStoreAumid @('c:\a!b\app.exe', '{F}\Pasta!\app.exe')) ''
Check 'Store: sem "!" ou lista vazia = nenhum' @((Get-JumpStoreAumid @('Microsoft.VisualStudioCode')), (Get-JumpStoreAumid @()), (Get-JumpStoreAumid $null)) @('', '', '')

# ---------- 3. Quando pode ler ----------
foreach ($c in @(@('Modo Dock, tudo livre', $true, $false, $false, $true, $true), @('Modo Notch', $false, $false, $false, $true, $false), @('Modo Jogo', $true, $true, $false, $true, $false),
        @('tela cheia', $true, $false, $true, $true, $false), @('sem o tipo carregado', $true, $false, $false, $false, $false))) {
    Check "pode ler: $($c[0])" (Test-JumpAllowed $c[1] $c[2] $c[3] $c[4]) $c[5]
}

# ---------- 4. Tipo do ícone ----------
foreach ($c in @(@('txt', 'txt'), @('pasta', 'pasta'), @('item', 'item'), @('a1b2c3d4', 'a1b2c3d4'), @('TXT', 'item'), @('a1b2c3d4e', 'item'), @('a b', 'item'), @('a.b', 'item'), @('', 'item'), @('..\x', 'item'), @('C:\Users\quem\a.txt', 'item'))) {
    Check "tipo do ícone aceito: '$($c[0])'" (Get-JumpIconType $c[0]) $c[1]
}
Check 'tipo do ícone: $null vira item' (Get-JumpIconType $null) 'item'

# ---------- 5. Pedido: quando nem lê ----------
function New-App([string]$key) { @{ key = $key; name = 'App de teste'; windows = @() } }
$script:dockApps = @((New-App 'aumid:Fake.App.Que.Nao.Existe'), (New-App 'exe:c:\teste\app.exe'))
$script:dockIndex = @{ 'aumid:Fake.App.Que.Nao.Existe' = @{ startId = 'Fake.App.Que.Nao.Existe' }; 'exe:c:\teste\app.exe' = @{ startId = $null } }
$script:dockAumids = @{}; $script:dockTargets = @{}
$script:fakeIdx = @{ aumidOf = @{ 'Fake.App.Que.Nao.Existe' = 'Fake.App.Que.Nao.Existe' } }

foreach ($c in @(@('Modo Jogo', @{ gameOn = $true }), @('tela cheia', @{ fullscreen = $true }), @('Modo Notch', @{ dockMode = $false }))) {
    Reset-State
    foreach ($k in $c[1].Keys) { Set-Variable -Scope Script -Name $k -Value $c[1][$k] }
    Request-DockJump 'aumid:Fake.App.Que.Nao.Existe'
    Check "pedido em $($c[0]): lista vazia à interface, sem leitura" @((Last-List).items.Count, [bool]$script:jumpJob, $script:pollStarts, (Last-List).key) @(0, $false, 0, 'aumid:Fake.App.Que.Nao.Existe')
}
Reset-State
Request-DockJump 'aumid:que-nao-esta-no-dock'
Check 'pedido de app que não está na última lista: vazia, sem leitura' @((Last-List).items.Count, [bool]$script:jumpJob) @(0, $false)
Reset-State
$script:jumpLast = @{ key = 'aumid:outro'; at = (Get-Date); ctx = @{}; items = @{ 'j1-1' = (New-Object Notch2.JumpList.JumpItem) } }
Request-DockJump 'aumid:que-nao-esta-no-dock'
Check 'novo pedido de outro app solta a lista guardada do anterior' ([bool]$script:jumpLast) $false

# ---------- 6. Pedido de verdade (o Windows responde que o app falso não tem lista) e o cache ----------
Reset-State
Request-DockJump 'aumid:Fake.App.Que.Nao.Existe'
Check 'pedido aceito: leitura em andamento (geração 1) e o acompanhamento ligado' @([bool]$script:jumpJob, $script:jumpJob.gen, $script:pollStarts) @($true, 1, 1)
Check 'pedido aceito: candidato único (a chave e o aumidOf são o mesmo AppID)' (@($script:jumpJob.ctx.candidates) -join '|') 'Fake.App.Que.Nao.Existe'
$job = $script:jumpJob
[void]$job.task.Wait(5000)
$script:jumpJob = $null
Receive-JumpRead $job
$cache = $script:jumpApps['aumid:Fake.App.Que.Nao.Existe']
Check 'resposta sem itens: lista vazia para a chave certa' @((Last-List).key, (Last-List).items.Count, [bool]$script:jumpLast) @('aumid:Fake.App.Que.Nao.Existe', 0, $false)
Check '"nenhum" fica guardado por 20 s (e não é erro)' @($cache.none, $cache.ttl) @($true, 20)
Request-DockJump 'aumid:Fake.App.Que.Nao.Existe'
Check 'com "nenhum" guardado, o próximo pedido responde na hora, sem ler' @([bool]$script:jumpJob, @($script:sent | Where-Object { $_.type -eq 'dockJumpList' }).Count) @($false, 2)
Check 'app sem lista não deixa rastro no log' $script:logged.Count 0

# ---------- 7. A lista que vai à interface (resultado simulado, nomes inventados) ----------
function New-Item2([string]$name, [string]$type, [string]$kind = 'file') { $i = New-Object Notch2.JumpList.JumpItem; $i.Name = $name; $i.IconType = $type; $i.Kind = $kind; $i }
function New-Job($gen, $key, $items, [bool]$timedOut = $false) {
    $r = New-Object Notch2.JumpList.JumpResult
    $r.Items = [Notch2.JumpList.JumpItem[]]@($items); $r.TimedOut = $timedOut; $r.AppId = 'App.Id.De.Teste'; $r.Tried = 1
    @{ gen = $gen; key = $key; ctx = @{ key = $key; candidates = @('App.Id.De.Teste'); aumid = ''; exe = 'c:\teste\app.exe' }; task = [Threading.Tasks.Task]::FromResult($r) }
}
$NAMES = @('relatorio-secreto-1.txt', 'relatorio-secreto-2.md', 'pasta-secreta', 'planilha-secreta.xlsx', 'foto-secreta.png', 'sexto-item-secreto.txt', 'setimo-item-secreto.txt')
$items7 = @(New-Item2 $NAMES[0] 'txt'; New-Item2 $NAMES[1] 'md'; New-Item2 $NAMES[2] 'pasta' 'folder'; New-Item2 $NAMES[3] 'xlsx'; New-Item2 $NAMES[4] 'png'; New-Item2 $NAMES[5] 'txt'; New-Item2 $NAMES[6] 'txt')
Reset-State
$script:jumpGen = 3
Receive-JumpRead (New-Job 3 'exe:c:\teste\app.exe' $items7)
$msg = Last-List
Check 'lista: no máximo 5 itens (de 7)' $msg.items.Count 5
Check 'lista: mensagem dockJumpList com a chave do app' @($msg.type, $msg.key) @('dockJumpList', 'exe:c:\teste\app.exe')
Check 'lista: ids opacos j<geração>-<n>' (@($msg.items | ForEach-Object { $_.id }) -join ' ') 'j3-1 j3-2 j3-3 j3-4 j3-5'
Check 'lista: nomes na ordem do Windows' (@($msg.items | ForEach-Object { $_.name }) -join ' ') (($NAMES[0..4]) -join ' ')
Check 'lista: o ícone é a chave app:jump:<tipo> (nunca leva nome)' (@($msg.items | ForEach-Object { $_.icon }) -join ' ') 'app:jump:txt app:jump:md app:jump:pasta app:jump:xlsx app:jump:png'
Check 'lista: o formato é só id, name e icon' (@($msg.items[0].Keys | Sort-Object) -join ',') 'icon,id,name'
Check 'lista: guardada na memória só com os 5 ids' (@($script:jumpLast.items.Keys | Sort-Object) -join ',') 'j3-1,j3-2,j3-3,j3-4,j3-5'
Check 'lista: o AppID que funcionou fica guardado por 10 min' @($script:jumpApps['exe:c:\teste\app.exe'].appId, $script:jumpApps['exe:c:\teste\app.exe'].ttl, $script:jumpApps['exe:c:\teste\app.exe'].none) @('App.Id.De.Teste', 600, $false)
Check 'lista: o prazo de expirar a lista guardada foi armado' $script:expireStarts 1
Check 'lista: uma leitura de ícones com os 5 tipos' @($script:jumpIconJobs.Count, @($script:jumpIconJobs[0].types).Count) @(1, 5)

# pedido velho: o resultado de uma geração antiga é descartado
$before = @($script:sent | Where-Object { $_.type -eq 'dockJumpList' }).Count
Receive-JumpRead (New-Job 2 'exe:c:\teste\app.exe' $items7)
Check 'resposta de pedido velho (geração 2, a atual é 3) é descartada' (@($script:sent | Where-Object { $_.type -eq 'dockJumpList' }).Count) $before

# leitura que passou do prazo: lista vazia, uma linha de log (sem nome), nada de cache de "nenhum"
Reset-State
$script:jumpGen = 1
Receive-JumpRead (New-Job 1 'exe:c:\teste\app.exe' @() $true)
Check 'passou de 1,5 s: lista vazia e nada guardado' @((Last-List).items.Count, $script:jumpApps.ContainsKey('exe:c:\teste\app.exe'), [bool]$script:jumpLast) @(0, $false, $false)
Check 'passou de 1,5 s: uma linha de log, só com o app e o prazo' ($script:logged -join '|') @('Recentes: a leitura passou de 1500 ms (exe:c:\teste\app.exe)')

# erro do Windows em todos os candidatos: uma linha com o hr, uma vez só por app
Reset-State
$script:jumpGen = 1
function New-FailJob($gen) { $j = New-Job $gen 'exe:c:\teste\app.exe' @(); $r = $j.task.Result; $r.Tried = 4; $r.Failed = 4; $r.Hr = [int]0x80030002; $j }
Receive-JumpRead (New-FailJob 1); $script:jumpGen = 2; Receive-JumpRead (New-FailJob 2)
Check 'erro em todos os candidatos: uma linha só (hr em hexadecimal), mesmo repetindo' ($script:logged -join '|') @('Recentes: o Windows não leu a lista (hr=0x80030002, 4 AppIDs) de exe:c:\teste\app.exe')
Check 'erro em todos os candidatos: guarda "nenhum" por 20 s' @($script:jumpApps['exe:c:\teste\app.exe'].none, $script:jumpApps['exe:c:\teste\app.exe'].ttl) @($true, 20)

# ---------- 8. Ícones por tipo ----------
Reset-State
$script:jumpGen = 1
Receive-JumpRead (New-Job 1 'exe:c:\teste\app.exe' @((New-Item2 'a.txt' 'txt'), (New-Item2 'b.txt' 'txt'), (New-Item2 'c' 'pasta' 'folder')))
Check 'ícones: um tipo por vez, sem repetir (txt, pasta)' (@($script:jumpIconJobs[0].types) -join ',') 'txt,pasta'
$iconJob = $script:jumpIconJobs[0]
[void]$iconJob.task.Wait(15000)
$script:jumpIconJobs.Remove($iconJob) | Out-Null
Receive-JumpIcons $iconJob
Check 'ícones: uma imagem PNG por tipo, com a chave app:jump:<tipo>' (@($script:calls | Where-Object { $_ -like 'image:*' } | ForEach-Object { ($_ -split ':')[1..3] -join ':' }) -join ' ') 'app:jump:txt app:jump:pasta'
Check 'ícones: são PNG (89 50) e têm bytes' (@($script:calls | Where-Object { $_ -like 'image:*' } | ForEach-Object { $p = $_ -split ':'; "$($p[5])/$([int]$p[4] -gt 100)" }) -join ' ') '8950/True 8950/True'
Check 'ícones: tipo mandado fica marcado e não é lido de novo' @($script:imageCache['app:jump:txt'], $script:imageCache['app:jump:pasta'], $script:jumpIconWait.Count) @($true, $true, 0)
$jobsBefore = $script:jumpIconJobs.Count
Receive-JumpRead (New-Job 1 'exe:c:\teste\app.exe' @((New-Item2 'd.txt' 'txt')))
Check 'ícones: tipo que já foi mandado não gera nova leitura' $script:jumpIconJobs.Count $jobsBefore
# tipo sem ícone: marcado como falho, e a próxima lista manda icon = $null (a interface usa o quadradinho)
$empty = [Notch2.JumpList.JumpIcon[]]@()
Receive-JumpIcons @{ types = @('semicone'); task = [Threading.Tasks.Task]::FromResult($empty) }
Check 'ícones: tipo que o Windows não deu fica marcado como falho' $script:imageCache['app:jump:semicone'] $false
Receive-JumpRead (New-Job 1 'exe:c:\teste\app.exe' @((New-Item2 'e.semicone' 'semicone')))
Check 'ícones: item de tipo falho vai com icon nulo' ($null -eq (Last-List).items[0].icon) $true

# ---------- 9. Abrir: só o que está na última lista ----------
Reset-State
$script:jumpGen = 5
Receive-JumpRead (New-Job 5 'exe:c:\teste\app.exe' @((New-Item2 'um.txt' 'txt'), (New-Item2 'dois.txt' 'txt')))
$script:jumpIconJobs.Clear(); $script:calls.Clear(); $script:logged.Clear()
foreach ($c in @(@('chave de outro app', 'exe:c:\outro\app.exe', 'j5-1'), @('chave com outra caixa (a chave é exata)', 'EXE:C:\TESTE\APP.EXE', 'j5-1'), @('id que não está na lista', 'exe:c:\teste\app.exe', 'j5-9'),
        @('id de uma lista antiga', 'exe:c:\teste\app.exe', 'j4-1'), @('id vazio', 'exe:c:\teste\app.exe', ''), @('caminho no lugar do id', 'exe:c:\teste\app.exe', 'C:\Windows\System32\cmd.exe'))) {
    $script:logged.Clear(); $script:jumpOpenJobs.Clear(); $script:calls.Clear()
    Open-DockJump $c[1] $c[2]
    Check "abrir recusado: $($c[0])" @($script:jumpOpenJobs.Count, @($script:calls | Where-Object { $_ -like 'teclado:*' }).Count, ($script:logged -join '|')) @(0, 0, 'Recentes: pedido de abrir recusado (fora da última lista)')
}
$script:logged.Clear(); $script:jumpOpenJobs.Clear(); $script:calls.Clear()
$script:jumpLast.at = (Get-Date).AddSeconds(-($JUMP_LAST_TTL_S + 5))
Open-DockJump 'exe:c:\teste\app.exe' 'j5-1'
Check 'abrir recusado: lista guardada há mais de 10 min' @($script:jumpOpenJobs.Count, $script:logged.Count) @(0, 1)
$script:jumpLast.at = Get-Date
foreach ($c in @(@('Modo Jogo', @{ gameOn = $true }), @('tela cheia', @{ fullscreen = $true }), @('Modo Notch', @{ dockMode = $false }))) {
    $script:jumpOpenJobs.Clear(); $script:calls.Clear(); $script:gameOn = $false; $script:fullscreen = $false; $script:dockMode = $true
    foreach ($k in $c[1].Keys) { Set-Variable -Scope Script -Name $k -Value $c[1][$k] }
    Open-DockJump 'exe:c:\teste\app.exe' 'j5-1'
    Check "abrir recusado em $($c[0]): nada abre" @($script:jumpOpenJobs.Count, $script:calls.Count) @(0, 0)
}
$script:gameOn = $false; $script:fullscreen = $false; $script:dockMode = $true
$script:logged.Clear(); $script:jumpOpenJobs.Clear(); $script:calls.Clear(); $script:pollStarts = 0
Open-DockJump 'exe:c:\teste\app.exe' 'j5-2'
Check 'abrir aceito (item da lista): tira o modo teclado e dispara a abertura em segundo plano' @($script:jumpOpenJobs.Count, ($script:calls -join ','), $script:pollStarts) @(1, 'teclado:False', 1)
[void]$script:jumpOpenJobs[0].task.Wait(5000)
Check 'abrir: o item de teste não tem caminho nem PIDL, então nada é aberto (código 6)' $script:jumpOpenJobs[0].task.Result 6

# ---------- 10. Mensagens da interface e privacidade ----------
Reset-State
Invoke-DockJumpAction ([pscustomobject]@{ type = 'dockJump'; key = 'aumid:que-nao-esta-no-dock' })
Check 'mensagem dockJump chega ao pedido' (Last-List).key 'aumid:que-nao-esta-no-dock'
$script:sent.Clear(); $script:logged.Clear()
Invoke-DockJumpAction ([pscustomobject]@{ type = 'dockJumpOpen'; key = $null; id = $null })
Invoke-DockJumpAction ([pscustomobject]@{ type = 'dockJump' })
Invoke-DockJumpAction ([pscustomobject]@{ type = 'outra' })
Check 'mensagem sem key/id ou de outro tipo não quebra (dockJump sem key responde vazia; dockJumpOpen sem id é recusada)' @($script:sent.Count, $script:logged.Count) @(1, 1)
Reset-State
$script:boom = $true
Invoke-DockJumpAction ([pscustomobject]@{ type = 'dockJump'; key = 'aumid:Fake.App.Que.Nao.Existe' })
Check 'erro dentro do pedido: o log leva só o tipo da exceção, nunca a mensagem (que poderia ter caminho)' ($script:logged -join '|') @('Recentes: RuntimeException')

# Nenhum nome ou caminho dos itens de teste apareceu em log, e a leitura de ícones não mandou nome
Reset-State
$script:jumpGen = 1
$secret = @(New-Item2 'dossie-confidencial.docx' 'docx'; New-Item2 'contrato-privado.pdf' 'pdf')
$secret[1].Path = 'C:\Users\quem\Documents\contrato-privado.pdf'
Receive-JumpRead (New-Job 1 'exe:c:\teste\app.exe' $secret)
Open-DockJump 'exe:c:\teste\app.exe' 'j9-9'
while ($script:jumpIconJobs.Count -gt 0) {   # sem @($lista): no PowerShell 5.1 a conversão da List[object] falha
    $j = $script:jumpIconJobs[0]; $script:jumpIconJobs.RemoveAt(0)
    [void]$j.task.Wait(15000); Receive-JumpIcons $j
}
$everything = (($script:logged -join "`n") + "`n" + ($script:calls -join "`n"))
Check 'privacidade: nenhum nome nem caminho no log nem nas chamadas de ícone' ($everything -match 'dossie|contrato|Users') $false
Check 'privacidade: os nomes só aparecem na mensagem para a tela' (((Last-List).items | ForEach-Object { $_.name }) -join ' | ') 'dossie-confidencial.docx | contrato-privado.pdf'
$jumpText = [IO.File]::ReadAllText($jumpFile)
$csText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'jumplist.cs'))
Check 'privacidade: o .cs não escreve em disco nem em log' ([regex]::IsMatch($csText, 'File\.(Write|Append|Create)|StreamWriter|Console\.|Trace\.|Debug\.|EventLog')) $false
Check 'privacidade: o .ps1 nunca põe nome ou caminho de item em Write-NotchLog' ([regex]::IsMatch($jumpText, 'Write-NotchLog[^\r\n]*\$(item|it|r|last|job)\.(Name|Path|LinkPath|LinkArgs)')) $false

# ---------- 11. O C# real (num powershell.exe separado, depois dos tipos do host) ----------
$child = @"
`$ErrorActionPreference = 'Stop'
`$logged = New-Object System.Collections.Generic.List[string]
function Write-NotchLog(`$msg) { `$logged.Add([string]`$msg) }
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path '$HOST_DIR' 'native.cs')))
. (Join-Path '$HOST_DIR' 'cs-bundle.ps1')
'tipo=' + [bool]('Notch2.JumpList.Reader' -as [type])
'no-bundle=' + (@(`$script:csBundled) -contains 'jumplist.cs')
'logs=' + `$logged.Count
`$R = [Notch2.JumpList.Reader]
'ext-txt=' + `$R::IconType('C:\x\Arq.TXT', 'Arq.TXT', `$false)
'ext-sem-caminho=' + `$R::IconType('', 'nota.md', `$false)
'ext-sem-extensao=' + `$R::IconType('C:\x\LEIAME', 'LEIAME', `$false)
'ext-longa=' + `$R::IconType('C:\x\a.muitolongaext', 'a', `$false)
'ext-estranha=' + `$R::IconType('C:\x\a.t-x', 'a', `$false)
'ext-pasta=' + `$R::IconType('C:\x\pasta.txt', 'pasta.txt', `$true)
'ext-nunca-o-nome=' + ((`$R::IconType('C:\x\segredo.docx', 'segredo.docx', `$false)) -notmatch 'segredo')
'pula-sem-nome=' + `$R::IsSkipped('', 'C:\a', `$false)
'pula-rede=' + `$R::IsSkipped('a', '\\servidor\pasta\a', `$false)
'pula-unidade-de-rede=' + `$R::IsSkipped('a', 'Z:\a', `$true)
'pula-normal=' + `$R::IsSkipped('a', 'C:\a', `$false)
'aspas-arquivo=' + `$R::Quote('C:\a b\c.txt')
'aspas-pasta=' + `$R::Quote('C:\a b\')
'aspas-raiz=' + `$R::Quote('C:\')
`$lido = `$R::ReadAsync([string[]]@('Microsoft.Windows.Explorer'), 5, 1500).Result
'explorer-ms=' + [int]`$lido.Ms
'explorer-prazo=' + (-not `$lido.TimedOut)
'explorer-erro=' + (`$lido.Failed -ne 0)
'explorer-n=' + `$lido.Items.Count
'explorer-max5=' + (`$lido.Items.Count -le 5)
`$ok = `$true
foreach (`$i in `$lido.Items) {
    if (-not `$i.Name -or `$i.Path.StartsWith('\\') -or (`$i.Kind -notin 'file', 'folder', 'link') -or (`$i.IconType -cnotmatch '^([a-z0-9]{1,8}|pasta|item)$') -or -not `$i.Pidl) { `$ok = `$false }
    if (`$i.Kind -eq 'folder' -and `$i.IconType -ne 'pasta') { `$ok = `$false }
}
'explorer-itens-validos=' + `$ok
'explorer-appid=' + `$(if (`$lido.Items.Count) { `$lido.AppId } else { 'nenhum' })
`$g = `$R::ReadAsync([string[]]@('Nao.Existe.Este.App'), 5, 1500).Result
'inexistente-n=' + `$g.Items.Count
'inexistente-erro=' + (`$g.Failed -ne 0)
'inexistente-prazo=' + (-not `$g.TimedOut)
`$v = `$R::ReadAsync([string[]]@(), 5, 1500).Result
'sem-candidatos=' + `$v.Items.Count + '/' + `$v.Tried
`$t = `$R::ReadAsync([string[]]@('Microsoft.Windows.Explorer'), 5, 1)
'prazo-curto-termina=' + `$t.Wait(3000)
`$ic = `$R::IconsAsync([string[]]@('pasta', 'txt', 'pasta', '')).Result
'icones-n=' + @(`$ic).Count
'icones-tipos=' + ((@(`$ic) | ForEach-Object { `$_.Type }) -join ',')
`$icOk = `$true
foreach (`$i in `$ic) {
    `$alpha = 0; for (`$p = 3; `$p -lt `$i.Pixels.Length; `$p += 4) { if (`$i.Pixels[`$p] -ne 0) { `$alpha++ } }
    if (`$i.Width -lt 16 -or `$i.Width -gt 256 -or `$i.Height -ne `$i.Width -or `$i.Pixels.Length -ne (`$i.Width * `$i.Height * 4) -or `$alpha -lt 10) { `$icOk = `$false }
}
'icones-validos=' + `$icOk
'icones-teto-12=' + (@(`$R::IconsAsync([string[]]@(1..20 | ForEach-Object { 'e' + `$_ })).Result).Count -le 12)
'abrir-nulo=' + `$R::Open(`$null, '', '')
`$vazio = New-Object Notch2.JumpList.JumpItem
'abrir-sem-caminho-nem-pidl=' + `$R::Open(`$vazio, '', 'C:\Windows\explorer.exe')
'abrir-store-sem-pidl=' + `$R::Open(`$vazio, 'Pacote_abc!App', '')
'abrir-async=' + `$R::OpenAsync(`$vazio, '', '').Result
'logs-no-fim=' + `$logged.Count
"@
$childFile = Join-Path ([IO.Path]::GetTempPath()) ('notch-jumplist-' + [guid]::NewGuid().ToString('n').Substring(0, 8) + '.ps1')
[IO.File]::WriteAllText($childFile, $child, (New-Object Text.UTF8Encoding($true)))
$ErrorActionPreference = 'Continue'
try {
    $out = & "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $childFile 2>&1 | ForEach-Object { [string]$_ }
} finally { Remove-Item $childFile -ErrorAction SilentlyContinue; $ErrorActionPreference = 'Stop' }
foreach ($l in @($out | Where-Object { $_ -notmatch '^[a-z0-9-]+=' -and $_.Trim() })) { Write-Host "info  filho: $l" }
function ChildValue([string]$name) { $line = @($out | Where-Object { $_ -like "$name=*" })[0]; if ($null -eq $line) { return '(sem linha)' }; $line.Substring($name.Length + 1) }

Check 'C# com os tipos do host: o tipo compila na compilação junta, sem nada no log' @((ChildValue 'tipo'), (ChildValue 'no-bundle'), (ChildValue 'logs')) @('True', 'True', '0')
Check 'C# IconType: extensão em minúsculas' (ChildValue 'ext-txt') 'txt'
Check 'C# IconType: sem caminho usa o nome' (ChildValue 'ext-sem-caminho') 'md'
Check 'C# IconType: sem extensão, longa demais (> 8) ou com caractere estranho = item' @((ChildValue 'ext-sem-extensao'), (ChildValue 'ext-longa'), (ChildValue 'ext-estranha')) @('item', 'item', 'item')
Check 'C# IconType: pasta vence a extensão' (ChildValue 'ext-pasta') 'pasta'
Check 'C# IconType: nunca leva o nome do arquivo' (ChildValue 'ext-nunca-o-nome') 'True'
Check 'C# pula: sem nome, \\servidor e unidade de rede; o normal passa' @((ChildValue 'pula-sem-nome'), (ChildValue 'pula-rede'), (ChildValue 'pula-unidade-de-rede'), (ChildValue 'pula-normal')) @('True', 'True', 'True', 'False')
Check 'C# aspas: arquivo, pasta (barra dobrada) e raiz' @((ChildValue 'aspas-arquivo'), (ChildValue 'aspas-pasta'), (ChildValue 'aspas-raiz')) @('"C:\a b\c.txt"', '"C:\a b\\"', '"C:\\"')
Check 'C# leitura real (Explorador): dentro do prazo, sem erro e no máximo 5 itens' @((ChildValue 'explorer-prazo'), (ChildValue 'explorer-erro'), (ChildValue 'explorer-max5')) @('True', 'False', 'True')
Check 'C# leitura real: todo item tem nome, não é de rede, tem tipo válido e PIDL; pasta tem tipo pasta' (ChildValue 'explorer-itens-validos') 'True'
Write-Host ("info  leitura real do Explorador: {0} itens em {1} ms, AppID {2}" -f (ChildValue 'explorer-n'), (ChildValue 'explorer-ms'), (ChildValue 'explorer-appid'))
Check 'C# leitura real: AppID que não existe = zero itens, sem erro e sem estourar o prazo' @((ChildValue 'inexistente-n'), (ChildValue 'inexistente-erro'), (ChildValue 'inexistente-prazo')) @('0', 'False', 'True')
Check 'C# sem candidatos: resultado vazio sem tentar nada' (ChildValue 'sem-candidatos') '0/0'
Check 'C# prazo curto (1 ms): a tarefa sempre termina' (ChildValue 'prazo-curto-termina') 'True'
Check 'C# ícones: um por tipo pedido (sem repetir e sem vazio), 16 a 256 px, quadrados e com alfa' @((ChildValue 'icones-n'), (ChildValue 'icones-tipos'), (ChildValue 'icones-validos')) @('2', 'pasta,txt', 'True')
Check 'C# ícones: no máximo 12 por chamada' (ChildValue 'icones-teto-12') 'True'
Check 'C# abrir: nulo = 1; sem caminho nem PIDL = 6 (nada é aberto), com ou sem AUMID de Store' @((ChildValue 'abrir-nulo'), (ChildValue 'abrir-sem-caminho-nem-pidl'), (ChildValue 'abrir-store-sem-pidl'), (ChildValue 'abrir-async')) @('1', '6', '6', '6')
Check 'C# nada no log do host' (ChildValue 'logs-no-fim') '0'

if ($script:failures) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
exit 0
