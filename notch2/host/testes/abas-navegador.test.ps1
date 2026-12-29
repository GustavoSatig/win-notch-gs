# Teste das abas do navegador na prévia do dock (browser-tabs.ps1 e browser-tabs.cs), sem navegador: regras puras do C#, bloqueios, pedido, leitura simulada,
# lista que vai à interface (janelas, limites, janela privada), ativação (foco antes da aba), pausa depois de falhas, privacidade (nada de título em log)
# e o C# real compilado depois dos tipos do host. A leitura e a ativação são blocos trocados por simulações: nenhum navegador é lido nem tocado.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\abas-navegador.test.ps1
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

# ----- o host em volta (simulado): log, mensagens para a interface, dock e foco -----
function Write-NotchLog($msg) { $script:logged.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function Test-WinKeyAnticheat { [bool]$script:anticheat }
function Find-DockApp([string]$key) { if ($script:boom) { throw 'SEGREDO-no-erro C:\Users\quem\arquivo.txt' }; foreach ($a in $script:dockApps) { if ($a.key -eq $key) { return $a } }; $null }
function Invoke-DockWindow([string]$id, [string]$action) { $script:calls.Add("${action}:$id") }
function Last-List { @($script:sent | Where-Object { $_.type -eq 'dockTabsList' } | Select-Object -Last 1)[0] }
function Lists { @($script:sent | Where-Object { $_.type -eq 'dockTabsList' }).Count }

Add-Type -AssemblyName PresentationCore, WindowsBase
Add-Type -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'browser-tabs.cs')))   # o tipo real (o powershell.exe separado, mais abaixo, confere com os tipos do host)
$tabsFile = Join-Path $HOST_DIR 'browser-tabs.ps1'
foreach ($b in (Import-HostFunctions $tabsFile @('Test-BrowserTabsAllowed', 'Test-BrowserTabsNow', 'Test-BrowserTabsReady', 'Clear-BrowserTabs', 'Request-BrowserTabs', 'Start-BrowserTabsRead', 'Receive-BrowserTabs', 'Open-BrowserTab', 'Invoke-BrowserTabsAction', 'Sync-BrowserTabsPoll'))) { . $b }
# as constantes do módulo (só as atribuições de topo BTABS_ que não são blocos)
$tabsAst = [Management.Automation.Language.Parser]::ParseFile($tabsFile, [ref]$null, [ref]$null)
foreach ($st in $tabsAst.EndBlock.Statements) { if ($st -is [Management.Automation.Language.AssignmentStatementAst] -and $st.Left.Extent.Text -match '^\$BTABS_') { Invoke-Expression $st.Extent.Text } }

# os cronômetros do módulo, só contando as chamadas
$btabsPoll = [pscustomobject]@{}; $btabsPoll | Add-Member ScriptMethod Start { $script:pollStarts++ }; $btabsPoll | Add-Member ScriptMethod Stop { $script:pollStops++ }
$btabsExpire = [pscustomobject]@{}; $btabsExpire | Add-Member ScriptMethod Start { $script:expireStarts++ }; $btabsExpire | Add-Member ScriptMethod Stop { $script:expireStops++ }

# o leitor trocado por simulações: o que foi pedido fica em $script:readCalls e a resposta é uma tarefa que o teste completa
$script:BTABS_IS_BROWSER = { param($window) $script:browserIds -contains [long]$window }
$script:BTABS_READ       = { param($gen, $windows, $max, $ms) $script:readCalls.Add(@{ gen = $gen; windows = @($windows); max = $max; ms = $ms }); $script:tcs = New-Object 'Threading.Tasks.TaskCompletionSource[Notch2.BrowserTabs.ReadResult]'; $script:tcs.Task }
$script:BTABS_BUSY       = { [bool]$script:fakeBusy }
$script:BTABS_CANCEL     = { $script:calls.Add('cancel') }
$script:BTABS_ACTIVATE   = { param($window, $rid) $script:calls.Add("activate:${window}:$rid"); [Threading.Tasks.Task]::FromResult([int]$script:activateCode) }

function Reset-State {
    $script:logged.Clear(); $script:sent.Clear(); $script:calls.Clear()
    $script:readCalls = New-Object System.Collections.Generic.List[object]
    $script:btabsReqId = 0; $script:btabsGen = 0; $script:btabsReq = $null; $script:btabsJob = $null; $script:btabsLast = $null
    $script:btabsFails = 0; $script:btabsPauseUntil = [datetime]::MinValue
    $script:btabsOpenJobs = New-Object System.Collections.Generic.List[object]
    $script:pollStarts = 0; $script:pollStops = 0; $script:expireStarts = 0; $script:expireStops = 0
    $script:tcs = $null; $script:fakeBusy = $false; $script:activateCode = 0; $script:boom = $false
    $script:notchSettings = @{ dock = @{ abasNavegador = $true } }
    $script:dockOn = $true; $script:gameOn = $false; $script:fullscreen = $false; $script:fsParked = $false; $script:anticheat = $false
    $script:browserIds = @(1001, 1002, 1003, 1004, 1005, 1006)
}
function New-App([string]$key, $ids) { @{ key = $key; name = 'App de teste'; windows = @(@($ids) | ForEach-Object { @{ id = [string]$_; title = 'janela'; minimized = $false; flashing = $false } }) } }
function New-WinTabs([long]$id, [string]$state, [string[]]$titles, [int]$active = 0, [int]$more = 0) {
    $w = New-Object Notch2.BrowserTabs.WindowTabs; $w.Window = $id; $w.State = $state; $w.More = $more
    for ($i = 0; $i -lt $titles.Count; $i++) { $t = New-Object Notch2.BrowserTabs.TabRow; $t.Rid = "42.$id.$i"; $t.Title = $titles[$i]; $t.Active = ($i -eq $active); $w.Tabs.Add($t) }
    $w
}
function New-ReadResult([string]$state, $windows = @(), [int]$ms = 10) { $r = New-Object Notch2.BrowserTabs.ReadResult; $r.State = $state; $r.Ms = $ms; foreach ($w in @($windows)) { $r.Windows.Add($w) }; $r }
# o que o pulso do cronômetro faz: entrega a leitura pronta
function Pump-Read { $job = $script:btabsJob; if ($job -and $job.task.IsCompleted) { $script:btabsJob = $null; Receive-BrowserTabs $job } }
function Finish-Read($result) { $script:tcs.SetResult($result); Pump-Read }
$script:dockApps = @((New-App 'exe:c:\opera\opera.exe' @(1001, 1002)), (New-App 'exe:c:\outro\bloco.exe' @(2001)), (New-App 'exe:c:\opera\um.exe' @(1003)))

Check 'constantes do módulo lidas (prazo 600 ms, 60 abas, 4 janelas, validade 120 s, 3 falhas, pausa 300 s)' @($BTABS_TIMEOUT_MS, $BTABS_MAX, $BTABS_WINDOWS_MAX, $BTABS_LAST_TTL_S, $BTABS_FAILS, $BTABS_PAUSE_S) @(600, 60, 4, 120, 3, 300)

# ---------- 1. Regras puras do C# ----------
$R = [Notch2.BrowserTabs.Reader]
foreach ($c in @(@('C:\Program Files\Opera GX\opera.exe', $true), @('c:\x\OPERA.EXE', $true), @('opera.exe', $true), @('C:\x\opera.exe.bak', $false), @('C:\x\chrome.exe', $false), @('C:\x\notopera.exe', $false), @('', $false), @($null, $false))) {
    Check "IsBrowserExe '$($c[0])'" ($R::IsBrowserExe($c[0])) $c[1]
}
foreach ($c in @(@('Página - Opera', 'Página - Opera', $true), @('Página - Opera', 'Página - Opera (privada)', $false), @('', '', $false), @($null, $null, $false), @('Página', 'página', $false), @('Página', $null, $false))) {
    Check "IsNormalWindow '$($c[0])' x '$($c[1])'" ($R::IsNormalWindow($c[0], $c[1])) $c[2]
}
Check 'CleanTitle: caractere de controle vira espaço' ($R::CleanTitle("a`tb`nc")) 'a b c'
Check 'CleanTitle: corta em 200 caracteres' ($R::CleanTitle('x' * 500)).Length 200
Check 'CleanTitle: nulo vira vazio e as pontas são aparadas' @($R::CleanTitle($null), $R::CleanTitle('  oi  ')) @('', 'oi')
$read = $R::ReadAsync(1, [long[]]@(0, 0), 60, 600).Result
Check 'ReadAsync com ids 0: ok, as duas janelas "other" e sem abas' @($read.State, $read.Windows.Count, $read.Windows[0].State, $read.Windows[1].State, $read.Windows[0].Tabs.Count) @('ok', 2, 'other', 'other', 0)
Check 'depois da leitura o leitor fica livre' $R::Busy $false
Check 'ActivateAsync de janela que não existe devolve 1' $R::ActivateAsync(0, 'x').Result 1
$R::Cancel()

# ---------- 2. Quando pode ler ----------
Reset-State
$ok = @{ dock = @{ abasNavegador = $true } }
Check 'permitido: tudo livre' (Test-BrowserTabsAllowed $ok $true $false $false $false $false) $true
foreach ($c in @(@('dock não observando', $ok, $false, $false, $false, $false, $false), @('Modo Jogo', $ok, $true, $true, $false, $false, $false), @('tela cheia', $ok, $true, $false, $true, $false, $false),
        @('jogo minimizado', $ok, $true, $false, $false, $true, $false), @('anti-cheat aberto', $ok, $true, $false, $false, $false, $true),
        @('ajuste desligado', @{ dock = @{ abasNavegador = $false } }, $true, $false, $false, $false, $false), @('ajuste ausente', @{ dock = @{} }, $true, $false, $false, $false, $false),
        @('ajuste com texto', @{ dock = @{ abasNavegador = 'true' } }, $true, $false, $false, $false, $false), @('sem ajustes', $null, $true, $false, $false, $false, $false), @('ajustes sem dock', @{}, $true, $false, $false, $false, $false))) {
    Check "bloqueado: $($c[0])" (Test-BrowserTabsAllowed $c[1] $c[2] $c[3] $c[4] $c[5] $c[6]) $false
}
Check 'Test-BrowserTabsNow: tudo livre' (Test-BrowserTabsNow) $true
$script:anticheat = $true
Check 'Test-BrowserTabsNow lê o anti-cheat do host' (Test-BrowserTabsNow) $false
$script:anticheat = $false
$script:fsParked = $true
Check 'Test-BrowserTabsNow lê o jogo minimizado do host' (Test-BrowserTabsNow) $false
Reset-State
Check 'Test-BrowserTabsReady: com o tipo carregado' (Test-BrowserTabsReady) $true

# ---------- 3. Pedido: quando nem lê ----------
foreach ($c in @(@('app que não é navegador', 'exe:c:\outro\bloco.exe', @{}), @('app que não está na lista do dock', 'exe:c:\nao\esta.exe', @{}), @('chave vazia', '', @{}),
        @('Modo Jogo', 'exe:c:\opera\opera.exe', @{ gameOn = $true }), @('tela cheia', 'exe:c:\opera\opera.exe', @{ fullscreen = $true }), @('jogo minimizado', 'exe:c:\opera\opera.exe', @{ fsParked = $true }),
        @('anti-cheat', 'exe:c:\opera\opera.exe', @{ anticheat = $true }), @('dock fora', 'exe:c:\opera\opera.exe', @{ dockOn = $false }), @('ajuste desligado', 'exe:c:\opera\opera.exe', @{ notchSettings = @{ dock = @{ abasNavegador = $false } } }))) {
    Reset-State
    foreach ($k in $c[2].Keys) { Set-Variable -Scope Script -Name $k -Value $c[2][$k] }
    $script:browserIds = @(1001, 1002, 1003, 1004, 1005, 1006)
    if ($c[1] -eq 'exe:c:\outro\bloco.exe') { $script:browserIds = @() }
    Request-BrowserTabs $c[1] 1
    Check "pedido em $($c[0]): nenhuma leitura e nenhuma resposta" @($script:readCalls.Count, (Lists), [bool]$script:btabsReq, [bool]$script:btabsJob) @(0, 0, $false, $false)
}

# ---------- 4. Pedido aceito e a lista que vai à interface ----------
Reset-State
Request-BrowserTabs 'exe:c:\opera\opera.exe' 7
$call = $script:readCalls[0]
Check 'pedido aceito: uma leitura (geração 1) das duas janelas, no máximo 60 abas, dentro do prazo' @($script:readCalls.Count, $call.gen, ($call.windows -join '+'), $call.max, ($call.ms -le 600 -and $call.ms -ge 50)) @(1, 1, '1001+1002', 60, $true)
Check 'pedido aceito: leitura em andamento e o cronômetro ligado' @([bool]$script:btabsJob, [bool]$script:btabsReq, ($script:pollStarts -ge 1)) @($true, $false, $true)
Check 'pedido aceito: antes da leitura terminar, nada vai à interface' (Lists) 0
Finish-Read (New-ReadResult 'ok' @((New-WinTabs 1001 'ok' @('Primeira', 'Segunda', 'Terceira') 1), (New-WinTabs 1002 'ok' @('Outra'))))
$msg = Last-List
Check 'lista: mensagem dockTabsList com a chave e o seq do pedido' @($msg.type, $msg.key, $msg.seq) @('dockTabsList', 'exe:c:\opera\opera.exe', 7)
Check 'lista: duas janelas, com o id da janela do dock, na ordem pedida' @($msg.windows.Count, $msg.windows[0].id, $msg.windows[1].id) @(2, '1001', '1002')
Check 'lista: ids opacos b<geração>-<n> contando as abas todas' ((@($msg.windows | ForEach-Object { $_.tabs | ForEach-Object { $_.id } })) -join ' ') 'b1-1 b1-2 b1-3 b1-4'
Check 'lista: título e aba ativa' @($msg.windows[0].tabs[1].title, $msg.windows[0].tabs[1].active, $msg.windows[0].tabs[0].active, $msg.windows[1].tabs[0].active) @('Segunda', $true, $false, $true)
Check 'lista: o formato da janela e da aba é só o do contrato' @((@($msg.windows[0].Keys | Sort-Object) -join ','), (@($msg.windows[0].tabs[0].Keys | Sort-Object) -join ',')) @('id,more,tabs', 'active,id,title')
Check 'lista: guardada na memória (4 abas) e o prazo de expirar foi armado' @($script:btabsLast.tabs.Count, $script:expireStarts) @(4, 1)
Check 'lista: a guardada só leva janela e id interno, nunca o título' (@($script:btabsLast.tabs['b1-2'].Keys | Sort-Object) -join ',') 'rid,window'

# formato no JSON do host (-Depth 5, como o Send-ToUi): janelas e abas são listas mesmo com 1 item
Reset-State
Request-BrowserTabs 'exe:c:\opera\opera.exe' 1
Finish-Read (New-ReadResult 'ok' @((New-WinTabs 1001 'ok' @('Só uma'))))
$json = ConvertTo-Json (Last-List) -Compress -Depth 5
Check 'JSON: windows e tabs continuam listas com 1 item' @(($json -match '"windows":\[\{'), ($json -match '"tabs":\[\{')) @($true, $true)
$back = ConvertFrom-Json $json
Check 'JSON: volta com o mesmo conteúdo' @($back.windows[0].tabs[0].title, $back.windows[0].tabs[0].active, $back.windows[0].more) @('Só uma', $true, 0)

# janela privada, sem barra ou travada fica de fora; só privadas = nenhuma mensagem
Reset-State
Request-BrowserTabs 'exe:c:\opera\opera.exe' 2
Finish-Read (New-ReadResult 'ok' @((New-WinTabs 1001 'private' @()), (New-WinTabs 1002 'ok' @('Normal'))))
Check 'janela privada fica fora da lista' @((Last-List).windows.Count, (Last-List).windows[0].id) @(1, '1002')
foreach ($state in 'private', 'none', 'hung', 'other') {
    Reset-State
    Request-BrowserTabs 'exe:c:\opera\opera.exe' 2
    Finish-Read (New-ReadResult 'ok' @((New-WinTabs 1001 $state @()), (New-WinTabs 1002 $state @())))
    Check "só janelas '$state': nenhuma mensagem e nada guardado" @((Lists), [bool]$script:btabsLast) @(0, $false)
}
# limite de 4 janelas no pedido e de 60 abas na lista
Reset-State
$script:dockApps += (New-App 'exe:c:\opera\seis.exe' @(1001, 1002, 1003, 1004, 1005, 1006))
Request-BrowserTabs 'exe:c:\opera\seis.exe' 3
Check 'pedido: no máximo 4 janelas' ($script:readCalls[0].windows -join '+') '1001+1002+1003+1004'
Finish-Read (New-ReadResult 'ok' @((New-WinTabs 1001 'ok' @(1..70 | ForEach-Object { "Aba $_" }) 0 3)))
Check 'lista: no máximo 60 abas, e "more" soma o que o leitor cortou (3) e o que o host cortou (10)' @((Last-List).windows[0].tabs.Count, (Last-List).windows[0].more) @(60, 13)
# mensagens com janela vazia (leitor devolveu ok sem aba) não viram grupo
Reset-State
Request-BrowserTabs 'exe:c:\opera\opera.exe' 4
$empty = New-WinTabs 1001 'ok' @();
Finish-Read (New-ReadResult 'ok' @($empty, (New-WinTabs 1002 'ok' @('x'))))
Check 'janela "ok" sem abas não vira grupo' @((Last-List).windows.Count, (Last-List).windows[0].id) @(1, '1002')

# ---------- 5. Resposta velha, fechar e cancelar ----------
Reset-State
Request-BrowserTabs 'exe:c:\opera\opera.exe' 1
$oldJob = $script:btabsJob; $oldTcs = $script:tcs
Request-BrowserTabs 'exe:c:\opera\opera.exe' 2
Check 'pedido novo cancela a leitura anterior' (@($script:calls | Where-Object { $_ -eq 'cancel' }).Count -ge 1) $true
$oldTcs.SetResult((New-ReadResult 'ok' @((New-WinTabs 1001 'ok' @('Velha')))))
Receive-BrowserTabs $oldJob
Check 'resposta de pedido velho é descartada' (Lists) 0
Finish-Read (New-ReadResult 'ok' @((New-WinTabs 1001 'ok' @('Nova'))))
Check 'a resposta do pedido novo chega com o seq novo' @((Lists), (Last-List).seq, (Last-List).windows[0].tabs[0].title) @(1, 2, 'Nova')
$script:calls.Clear()
Request-BrowserTabs '' 3
Check 'key vazia: cancela a leitura, esquece a lista e para o prazo de validade' @(($script:calls -contains 'cancel'), [bool]$script:btabsLast, [bool]$script:btabsJob, ($script:expireStops -ge 1)) @($true, $false, $false, $true)
$lastId = (Last-List).windows[0].tabs[0].id
$script:calls.Clear(); $script:logged.Clear()
Open-BrowserTab 'exe:c:\opera\opera.exe' $lastId
Check 'depois de fechar a prévia, ativar aba é recusado' @($script:calls.Count, $script:logged.Count) @(0, 1)

# leitura que termina depois do cancelamento (key vazia no meio): descartada
Reset-State
Request-BrowserTabs 'exe:c:\opera\opera.exe' 1
$job = $script:btabsJob; $t = $script:tcs
Request-BrowserTabs '' 2
$t.SetResult((New-ReadResult 'ok' @((New-WinTabs 1001 'ok' @('Tarde')))))
Receive-BrowserTabs $job
Check 'leitura que termina depois de key vazia não manda nada' @((Lists), [bool]$script:btabsLast) @(0, $false)

# ---------- 6. Leitor ocupado ----------
Reset-State
$script:fakeBusy = $true
Request-BrowserTabs 'exe:c:\opera\opera.exe' 1
Check 'leitor ocupado: o pedido espera (sem leitura) e o cronômetro fica ligado' @($script:readCalls.Count, [bool]$script:btabsReq, [bool]$script:btabsJob, ($script:pollStarts -ge 1)) @(0, $true, $false, $true)
$script:fakeBusy = $false
Start-BrowserTabsRead
Check 'leitor livre no tique seguinte: lê' @($script:readCalls.Count, [bool]$script:btabsReq, [bool]$script:btabsJob) @(1, $false, $true)
Finish-Read (New-ReadResult 'ok' @((New-WinTabs 1001 'ok' @('Depois'))))
Check 'ocupado e depois livre: a lista chega' (Last-List).windows[0].tabs[0].title 'Depois'
Reset-State
$script:fakeBusy = $true
Request-BrowserTabs 'exe:c:\opera\opera.exe' 1
$script:btabsReq.deadline = (Get-Date).AddMilliseconds(-5)
Start-BrowserTabsRead
Check 'ocupado além do prazo: desiste (sem leitura, sem pedido, sem resposta)' @($script:readCalls.Count, [bool]$script:btabsReq, [bool]$script:btabsJob, (Lists)) @(0, $false, $false, 0)
Sync-BrowserTabsPoll
Check 'sem pedido, leitura nem ativação o cronômetro para' ($script:pollStops -ge 1) $true

# ---------- 7. Falhas seguidas pausam a leitura ----------
function Fail-Once([string]$state, [string]$app = 'exe:c:\opera\opera.exe') { Request-BrowserTabs $app 1; if ($script:tcs) { Finish-Read (New-ReadResult $state @() 600) } }
Reset-State
Fail-Once 'timeout'; Fail-Once 'error'
Check 'duas falhas seguidas ainda não pausam' @($script:btabsFails, ($script:btabsPauseUntil -gt (Get-Date)), $script:logged.Count) @(2, $false, 0)
$script:tcs = $null; Fail-Once 'ok'
Check 'uma leitura boa zera a contagem' $script:btabsFails 0
Fail-Once 'timeout'; Fail-Once 'timeout'
$script:tcs = $null; Request-BrowserTabs 'exe:c:\opera\opera.exe' 1
Fail-Once 'cancelled'; Fail-Once 'busy'
Check 'cancelada e ocupada não contam como falha' $script:btabsFails 2
Fail-Once 'timeout'
Check 'a terceira falha seguida pausa por 5 minutos, com uma linha de log só com o estado e o tempo' @($script:btabsFails, ($script:btabsPauseUntil -gt (Get-Date).AddSeconds(290)), $script:logged.Count, $script:logged[0]) @(0, $true, 1, 'Abas: 3 falhas seguidas (timeout, 600 ms); leitura em pausa por 5 min')
$before = $script:readCalls.Count
Request-BrowserTabs 'exe:c:\opera\opera.exe' 9
Check 'em pausa: o pedido nem lê' @($script:readCalls.Count, (Lists)) @($before, 0)
$script:btabsPauseUntil = (Get-Date).AddSeconds(-1)
Request-BrowserTabs 'exe:c:\opera\opera.exe' 10
Check 'depois da pausa volta a ler' ($script:readCalls.Count -gt $before) $true

# ---------- 8. Bloqueio que entra durante a leitura ----------
foreach ($c in @(@('Modo Jogo', { $script:gameOn = $true }), @('tela cheia', { $script:fullscreen = $true }), @('jogo minimizado', { $script:fsParked = $true }), @('anti-cheat', { $script:anticheat = $true }),
        @('ajuste desligado', { $script:notchSettings = @{ dock = @{ abasNavegador = $false } } }), @('dock fora', { $script:dockOn = $false }))) {
    Reset-State
    Request-BrowserTabs 'exe:c:\opera\opera.exe' 1
    & $c[1]
    Finish-Read (New-ReadResult 'ok' @((New-WinTabs 1001 'ok' @('Aba'))))
    Check "$($c[0]) entra durante a leitura: nada é mandado nem guardado" @((Lists), [bool]$script:btabsLast) @(0, $false)
}

# ---------- 9. Ativar a aba: só o que está na última lista, com o foco antes ----------
Reset-State
Request-BrowserTabs 'exe:c:\opera\opera.exe' 5
Finish-Read (New-ReadResult 'ok' @((New-WinTabs 1001 'ok' @('Um', 'Dois')), (New-WinTabs 1002 'ok' @('Tres'))))
$script:calls.Clear(); $script:logged.Clear()
foreach ($c in @(@('chave de outro app', 'exe:c:\outro\bloco.exe', 'b1-1'), @('chave com outra caixa (a chave é exata)', 'EXE:C:\OPERA\OPERA.EXE', 'b1-1'), @('id que não está na lista', 'exe:c:\opera\opera.exe', 'b1-9'),
        @('id de uma lista antiga', 'exe:c:\opera\opera.exe', 'b0-1'), @('id vazio', 'exe:c:\opera\opera.exe', ''), @('id da UI Automation no lugar do id', 'exe:c:\opera\opera.exe', '42.1001.0'))) {
    $script:logged.Clear(); $script:calls.Clear(); $script:btabsOpenJobs.Clear()
    Open-BrowserTab $c[1] $c[2]
    Check "ativar recusado: $($c[0])" @($script:calls.Count, $script:btabsOpenJobs.Count, ($script:logged -join '|')) @(0, 0, 'Abas: pedido de abrir recusado (fora da última lista)')
}
$script:logged.Clear(); $script:calls.Clear()
$script:btabsLast.at = (Get-Date).AddSeconds(-($BTABS_LAST_TTL_S + 5))
Open-BrowserTab 'exe:c:\opera\opera.exe' 'b1-1'
Check 'ativar recusado: lista guardada há mais de 2 minutos' @($script:calls.Count, $script:logged.Count) @(0, 1)
$script:btabsLast.at = Get-Date
foreach ($c in @(@('Modo Jogo', { $script:gameOn = $true }), @('tela cheia', { $script:fullscreen = $true }), @('anti-cheat', { $script:anticheat = $true }), @('ajuste desligado', { $script:notchSettings = @{ dock = @{ abasNavegador = $false } } }), @('dock fora', { $script:dockOn = $false }))) {
    $script:calls.Clear(); $script:btabsOpenJobs.Clear()
    $script:gameOn = $false; $script:fullscreen = $false; $script:anticheat = $false; $script:dockOn = $true; $script:notchSettings = @{ dock = @{ abasNavegador = $true } }
    & $c[1]
    Open-BrowserTab 'exe:c:\opera\opera.exe' 'b1-1'
    Check "ativar recusado em $($c[0]): nem foco nem aba" @($script:calls.Count, $script:btabsOpenJobs.Count) @(0, 0)
}
$script:gameOn = $false; $script:fullscreen = $false; $script:anticheat = $false; $script:dockOn = $true; $script:notchSettings = @{ dock = @{ abasNavegador = $true } }
$script:calls.Clear(); $script:logged.Clear(); $script:btabsOpenJobs.Clear(); $script:pollStarts = 0
Open-BrowserTab 'exe:c:\opera\opera.exe' 'b1-3'
Check 'ativar aceito: o foco da janela dela vem ANTES da ativação, com o id interno da aba' ($script:calls -join ',') 'focus:1002,activate:1002:42.1002.0'
Check 'ativar aceito: uma ativação em andamento e o cronômetro ligado' @($script:btabsOpenJobs.Count, $script:pollStarts) @(1, 1)
$script:calls.Clear()
Open-BrowserTab 'exe:c:\opera\opera.exe' 'b1-2'
Check 'ativar outra aba da outra janela' ($script:calls -join ',') 'focus:1001,activate:1001:42.1001.1'
# a ativação não é cancelada por fechar a prévia (o clique fecha a prévia logo em seguida)
$script:btabsOpenJobs.Clear(); $script:calls.Clear()
Open-BrowserTab 'exe:c:\opera\opera.exe' 'b1-1'
Request-BrowserTabs '' 6
Check 'fechar a prévia não mexe na ativação já pedida' @($script:btabsOpenJobs.Count, (@($script:calls | Where-Object { $_ -like 'activate:*' }).Count)) @(1, 1)

# ---------- 10. Mensagens da interface e privacidade ----------
Reset-State
Invoke-BrowserTabsAction ([pscustomobject]@{ type = 'dockTabs'; key = 'exe:c:\opera\opera.exe'; seq = 11 })
Check 'mensagem dockTabs chega ao pedido (seq e chave)' @($script:readCalls.Count, $script:btabsJob.seq, $script:btabsJob.key) @(1, 11, 'exe:c:\opera\opera.exe')
Finish-Read (New-ReadResult 'ok' @((New-WinTabs 1001 'ok' @('Aba'))))
$script:calls.Clear()
Invoke-BrowserTabsAction ([pscustomobject]@{ type = 'dockTabOpen'; key = 'exe:c:\opera\opera.exe'; id = 'b1-1' })
Check 'mensagem dockTabOpen chega à ativação' ($script:calls -join ',') 'focus:1001,activate:1001:42.1001.0'
$script:sent.Clear(); $script:logged.Clear()
Invoke-BrowserTabsAction ([pscustomobject]@{ type = 'dockTabs' })
Invoke-BrowserTabsAction ([pscustomobject]@{ type = 'dockTabOpen'; key = $null; id = $null })
Invoke-BrowserTabsAction ([pscustomobject]@{ type = 'outra' })
Check 'mensagem sem key/id ou de outro tipo não quebra' @($script:sent.Count, $script:logged.Count) @(0, 1)

Reset-State
$script:boom = $true
Invoke-BrowserTabsAction ([pscustomobject]@{ type = 'dockTabs'; key = 'exe:c:\opera\opera.exe'; seq = 1 })
Check 'erro dentro do pedido: o log leva só o tipo da exceção, nunca a mensagem' ($script:logged -join '|') 'Abas: RuntimeException'

# título secreto nunca no log, nem na recusa, nem com exceção na leitura
Reset-State
Request-BrowserTabs 'exe:c:\opera\opera.exe' 1
Finish-Read (New-ReadResult 'ok' @((New-WinTabs 1001 'ok' @('SEGREDO banco', 'SEGREDO email'))))
Open-BrowserTab 'exe:c:\opera\opera.exe' 'b1-9'
Open-BrowserTab 'exe:c:\opera\opera.exe' 'b1-1'
$script:BTABS_READ = { param($gen, $windows, $max, $ms) throw 'SEGREDO na leitura' }
Invoke-BrowserTabsAction ([pscustomobject]@{ type = 'dockTabs'; key = 'exe:c:\opera\opera.exe'; seq = 2 })
$script:BTABS_READ = { param($gen, $windows, $max, $ms) $script:readCalls.Add(@{ gen = $gen; windows = @($windows); max = $max; ms = $ms }); $script:tcs = New-Object 'Threading.Tasks.TaskCompletionSource[Notch2.BrowserTabs.ReadResult]'; $script:tcs.Task }
Request-BrowserTabs 'exe:c:\opera\opera.exe' 3
Finish-Read (New-ReadResult 'timeout' @() 600)
$everything = (($script:logged -join "`n") + "`n" + ($script:calls -join "`n"))
Check 'privacidade: título e erro com SEGREDO nunca vão ao log nem às chamadas ao Windows' ($everything -match 'SEGREDO') $false
$script:sent.Clear()
Request-BrowserTabs 'exe:c:\opera\opera.exe' 4
Finish-Read (New-ReadResult 'ok' @((New-WinTabs 1001 'ok' @('SEGREDO banco'))))
Check 'privacidade: o título aparece na mensagem para a tela' (Last-List).windows[0].tabs[0].title 'SEGREDO banco'

# o espelho do celular não recebe a lista, e o .cs não usa o que não deve
$mirrorText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'phone-mirror.ps1'))
$mirrorLine = @($mirrorText -split "`n" | Where-Object { $_ -match '^\$PHONE_MIRROR_TYPES' })[0]
Check 'celular: $PHONE_MIRROR_TYPES não tem dockTabsList' @(($mirrorLine -match 'dockTabsList'), ($mirrorLine -match 'dockTabs')) @($false, $false)
$tabsText = [IO.File]::ReadAllText($tabsFile)
$csText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'browser-tabs.cs'))
Check 'o .cs não usa FindFirst, evento de UI Automation, mouse nem teclado simulados' ([regex]::IsMatch($csText, 'FindFirst|AddAutomationEventHandler|AddAutomationPropertyChangedEventHandler|mouse_event|SendInput|keybd_event|SetCursorPos')) $false
Check 'o .cs não escreve em disco nem em log' ([regex]::IsMatch($csText, 'File\.(Write|Append|Create)|StreamWriter|Console\.|Trace\.|Debug\.|EventLog')) $false
Check 'o .ps1 nunca põe título, janela ou id interno em Write-NotchLog' ([regex]::IsMatch($tabsText, 'Write-NotchLog[^\r\n]*\$(t|w|tab|tabs|title|tid|rid|r)\.(Title|Rid|Tabs|Window)')) $false
Check 'o .ps1 só põe $_ no log com o tipo da exceção' ([regex]::IsMatch(($tabsText -split "`n" | Where-Object { $_ -match 'Write-NotchLog' -and $_ -match '\$_' } | Where-Object { $_ -notmatch 'GetType\(\)\.Name|Abas \(compilar\)' }) -join "`n", '\$_')) $false

# ---------- 11. O C# real (num powershell.exe separado, depois dos tipos do host) ----------
$child = @"
`$ErrorActionPreference = 'Stop'
`$logged = New-Object System.Collections.Generic.List[string]
function Write-NotchLog(`$msg) { `$logged.Add([string]`$msg) }
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path '$HOST_DIR' 'native.cs')))
. (Join-Path '$HOST_DIR' 'cs-bundle.ps1')
'tipo=' + [bool]('Notch2.BrowserTabs.Reader' -as [type])
'no-bundle=' + (@(`$script:csBundled) -contains 'browser-tabs.cs')
'logs=' + `$logged.Count
`$R = [Notch2.BrowserTabs.Reader]
'exe-opera=' + `$R::IsBrowserExe('C:\x\Opera.exe')
'exe-bak=' + `$R::IsBrowserExe('C:\x\opera.exe.bak')
'normal=' + `$R::IsNormalWindow('A - Opera', 'A - Opera')
'privada=' + `$R::IsNormalWindow('A - Opera', 'A - Opera (privada)')
'janela-zero=' + `$R::IsBrowserWindow(0)
`$lido = `$R::ReadAsync(1, [long[]]@(0), 60, 600).Result
'leitura=' + `$lido.State + '/' + `$lido.Windows[0].State
'ativar-zero=' + `$R::ActivateAsync(0, 'x').Result
'livre=' + (-not `$R::Busy)
`$R::Cancel()
'logs-no-fim=' + `$logged.Count
"@
$childFile = Join-Path ([IO.Path]::GetTempPath()) ('notch-abas-' + [guid]::NewGuid().ToString('n').Substring(0, 8) + '.ps1')
[IO.File]::WriteAllText($childFile, $child, (New-Object Text.UTF8Encoding($true)))
$ErrorActionPreference = 'Continue'
try {
    $out = & "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $childFile 2>&1 | ForEach-Object { [string]$_ }
} finally { Remove-Item $childFile -ErrorAction SilentlyContinue; $ErrorActionPreference = 'Stop' }
foreach ($l in @($out | Where-Object { $_ -notmatch '^[a-z0-9-]+=' -and $_.Trim() })) { Write-Host "info  filho: $l" }
function ChildValue([string]$name) { $line = @($out | Where-Object { $_ -like "$name=*" })[0]; if ($null -eq $line) { return '(sem linha)' }; $line.Substring($name.Length + 1) }
Check 'C# com os tipos do host: o tipo compila na compilação junta, sem nada no log' @((ChildValue 'tipo'), (ChildValue 'no-bundle'), (ChildValue 'logs')) @('True', 'True', '0')
Check 'C# no bundle: regras puras' @((ChildValue 'exe-opera'), (ChildValue 'exe-bak'), (ChildValue 'normal'), (ChildValue 'privada'), (ChildValue 'janela-zero')) @('True', 'False', 'True', 'False', 'False')
Check 'C# no bundle: leitura de janela que não existe = ok com "other"; ativar = 1; leitor livre' @((ChildValue 'leitura'), (ChildValue 'ativar-zero'), (ChildValue 'livre')) @('ok/other', '1', 'True')
Check 'C# nada no log do host' (ChildValue 'logs-no-fim') '0'

if ($script:failures) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
exit 0
