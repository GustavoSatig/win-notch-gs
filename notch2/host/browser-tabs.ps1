# ---------- ABAS DO NAVEGADOR NA PRÉVIA DO DOCK ----------
# Parar o mouse no Opera GX no dock mostra a prévia de sempre e, ao lado, a lista de abas. Clicar numa aba traz a janela para a frente e ativa a aba.
# - Uma leitura por abertura da prévia, pela UI Automation (browser-tabs.cs), numa thread própria: sem relógio, sem eventos e sem atualizar com o cartão aberto.
#   A prévia não espera: a lista chega quando a leitura termina (até $BTABS_TIMEOUT_MS). Falha, demora, bloqueio ou outro app: nenhuma resposta.
# - Janela privada nunca é listada (o nome acessível dela é diferente do título). Só o espaço de trabalho atual do Opera aparece.
# - Bloqueio: dock não observando, ajuste (dock.abasNavegador) desligado, Modo Jogo, tela cheia, jogo minimizado ou anti-cheat aberto.
#   Conferido ao pedir, ao responder e ao ativar. Três leituras seguidas com falha pausam a leitura por $BTABS_PAUSE_S.
# - Privacidade: título só em memória, para a tela. O host esquece em "key vazia", em pedido novo e depois de $BTABS_LAST_TTL_S.
#   Log: só tipo de exceção, código e tempo; nunca título, id de aba nem mensagem de erro.
# - A interface nunca manda janela nem id de aba da UI Automation: só a chave do app e o id opaco (b<geração>-<n>) da última lista.
# Mensagens da interface: dockTabs (key, seq; key vazia = fechou a prévia) | dockTabOpen (key, id)
# Mensagens para a interface: dockTabsList (key, seq, windows: { id (a janela do dock), tabs: { id, title, active }[], more }[])
# Usa:   Write-NotchLog, Send-ToUi, Set-KeyboardMode, Find-DockApp, Invoke-DockWindow (dock.ps1), Test-WinKeyAnticheat (winkey.ps1),
#        $script:notchSettings, $script:dockOn, $script:gameOn, $script:fullscreen, $script:fsParked
# Expõe: Test-BrowserTabsAllowed, Test-BrowserTabsNow, Test-BrowserTabsReady, Clear-BrowserTabs, Request-BrowserTabs, Open-BrowserTab, Invoke-BrowserTabsAction, tipo Notch2.BrowserTabs.Reader
if ($script:csBundled -notcontains 'browser-tabs.cs') { try { Add-Type -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'browser-tabs.cs'))) } catch { Write-NotchLog "Abas (compilar): $_" } }

$BTABS_TIMEOUT_MS = 600    # a leitura inteira (da abertura da prévia à lista); passou disso, nenhuma resposta
$BTABS_MAX        = 60     # abas no total
$BTABS_WINDOWS_MAX = 4     # janelas do navegador lidas
$BTABS_LAST_TTL_S = 120    # a última lista só deixa ativar aba por isso
$BTABS_FAILS      = 3      # falhas seguidas que pausam a leitura
$BTABS_PAUSE_S    = 300    # pausa depois das falhas

$script:btabsReqId  = 0        # número do pedido mais novo (resposta de pedido velho é descartada)
$script:btabsGen    = 0        # geração da leitura no leitor C# (nunca 0)
$script:btabsReq    = $null    # pedido esperando o leitor: @{ id; key; seq; windows; deadline }
$script:btabsJob    = $null    # leitura em andamento: @{ id; key; seq; task; started }
$script:btabsLast   = $null    # a última lista mandada: @{ key; at; tabs = id da aba -> @{ window; rid } }
$script:btabsFails  = 0
$script:btabsPauseUntil = [datetime]::MinValue
$script:btabsOpenJobs = New-Object System.Collections.Generic.List[object]   # ativações em andamento (só para logar o código)

# Blocos que chamam o leitor (os testes trocam por simulações)
$script:BTABS_IS_BROWSER = { param($window) [Notch2.BrowserTabs.Reader]::IsBrowserWindow([long]$window) }
$script:BTABS_READ       = { param($gen, $windows, $max, $ms) [Notch2.BrowserTabs.Reader]::ReadAsync([int]$gen, [long[]]$windows, [int]$max, [int]$ms) }
$script:BTABS_BUSY       = { [Notch2.BrowserTabs.Reader]::Busy }
$script:BTABS_CANCEL     = { [Notch2.BrowserTabs.Reader]::Cancel() }
$script:BTABS_ACTIVATE   = { param($window, $rid) [Notch2.BrowserTabs.Reader]::ActivateAsync([long]$window, [string]$rid) }

# ---------- Regras puras ----------

# Pode ler ou ativar aba agora? Só com o dock observando, o ajuste ligado e fora de jogo (Modo Jogo, tela cheia, jogo minimizado, anti-cheat)
function Test-BrowserTabsAllowed($settings, [bool]$dockOn, [bool]$game, [bool]$fullscreen, [bool]$parked, [bool]$anticheat) {
    if (-not $dockOn -or $game -or $fullscreen -or $parked -or $anticheat) { return $false }
    if ($null -eq $settings -or $null -eq $settings.dock) { return $false }
    $on = $settings.dock.abasNavegador
    ($on -is [bool]) -and $on   # só o booleano ligado vale ("true" em texto, não)
}

function Test-BrowserTabsNow {
    Test-BrowserTabsAllowed $script:notchSettings ([bool]$script:dockOn) ([bool]$script:gameOn) ([bool]$script:fullscreen) ([bool]$script:fsParked) ([bool](Test-WinKeyAnticheat))
}

function Test-BrowserTabsReady { [bool]('Notch2.BrowserTabs.Reader' -as [type]) }

# ---------- Pedido e leitura ----------

# Cancela a leitura e esquece pedido, resposta e lista. Não mexe na ativação em andamento (ela já foi pedida pelo usuário)
function Clear-BrowserTabs {
    $script:btabsReqId++
    $script:btabsReq = $null
    $script:btabsJob = $null
    $script:btabsLast = $null
    $btabsExpire.Stop()
    try { & $script:BTABS_CANCEL } catch { Write-NotchLog "Abas: $($_.Exception.GetType().Name)" }
    Sync-BrowserTabsPoll
}

# A interface abriu a prévia do app $key (ou fechou: key vazia). Responde com dockTabsList só se houver o que mostrar
function Request-BrowserTabs([string]$appKey, [int]$seq) {
    Clear-BrowserTabs
    if (-not $appKey) { return }
    if ((Get-Date) -lt $script:btabsPauseUntil) { return }
    if (-not (Test-BrowserTabsNow)) { return }
    $app = Find-DockApp $appKey
    if (-not $app) { return }
    $ids = New-Object System.Collections.Generic.List[long]
    foreach ($w in @($app.windows)) {
        if ($ids.Count -ge $BTABS_WINDOWS_MAX) { break }
        if (& $script:BTABS_IS_BROWSER ([long]$w.id)) { $ids.Add([long]$w.id) }
    }
    if (-not $ids.Count) { return }
    $script:btabsReq = @{ id = $script:btabsReqId; key = $appKey; seq = $seq; windows = $ids.ToArray(); deadline = (Get-Date).AddMilliseconds($BTABS_TIMEOUT_MS) }
    Start-BrowserTabsRead
    Sync-BrowserTabsPoll
}

# Leitor ocupado: o pedido espera o próximo tique; passou do prazo, desiste. Livre: começa a leitura
function Start-BrowserTabsRead {
    $req = $script:btabsReq
    if (-not $req) { return }
    $left = [int]([math]::Floor(($req.deadline - (Get-Date)).TotalMilliseconds))
    if ($left -lt 50) { $script:btabsReq = $null; return }
    if (& $script:BTABS_BUSY) { return }
    $script:btabsReq = $null
    $script:btabsGen++
    if ($script:btabsGen -ge [int]::MaxValue) { $script:btabsGen = 1 }
    $task = & $script:BTABS_READ $script:btabsGen $req.windows $BTABS_MAX $left
    $script:btabsJob = @{ id = $req.id; key = $req.key; seq = $req.seq; gen = $script:btabsGen; task = $task; windows = $req.windows }
}

# A leitura terminou: conta falhas, confere o bloqueio de novo e manda a lista (só janelas com abas)
function Receive-BrowserTabs($job) {
    if ($job.id -ne $script:btabsReqId) { return }
    $r = $job.task.Result
    $state = [string]$r.State
    if ($state -eq 'timeout' -or $state -eq 'error') {
        $script:btabsFails++
        if ($script:btabsFails -ge $BTABS_FAILS) {
            $script:btabsFails = 0
            $script:btabsPauseUntil = (Get-Date).AddSeconds($BTABS_PAUSE_S)
            Write-NotchLog "Abas: $BTABS_FAILS falhas seguidas ($state, $([int]$r.Ms) ms); leitura em pausa por $([int]($BTABS_PAUSE_S / 60)) min"
        }
        return
    }
    if ($state -ne 'ok') { return }   # busy e cancelled: não é falha do navegador
    $script:btabsFails = 0
    if (-not (Test-BrowserTabsNow)) { return }
    $byId = @{}
    $windows = New-Object System.Collections.Generic.List[object]
    $n = 0
    foreach ($w in @($r.Windows)) {
        if ([string]$w.State -ne 'ok' -or -not $w.Tabs.Count) { continue }
        if ($windows.Count -ge $BTABS_WINDOWS_MAX) { break }
        $tabs = New-Object System.Collections.Generic.List[object]
        foreach ($t in $w.Tabs) {
            if ($n -ge $BTABS_MAX) { break }
            $n++
            $tid = 'b{0}-{1}' -f $job.gen, $n
            $byId[$tid] = @{ window = [long]$w.Window; rid = [string]$t.Rid }
            $tabs.Add(@{ id = $tid; title = [string]$t.Title; active = [bool]$t.Active })
        }
        if (-not $tabs.Count) { continue }
        $windows.Add(@{ id = [string][long]$w.Window; tabs = $tabs.ToArray(); more = ([int]$w.More + [math]::Max(0, $w.Tabs.Count - $tabs.Count)) })
    }
    if (-not $windows.Count) { return }
    $script:btabsLast = @{ key = $job.key; at = (Get-Date); tabs = $byId }
    $btabsExpire.Stop(); $btabsExpire.Start()
    Send-ToUi @{ type = 'dockTabsList'; key = $job.key; seq = $job.seq; windows = $windows.ToArray() }
}

# ---------- Ativar ----------

# A interface pediu a aba $tabId da lista do app $appKey: só vale se for da última lista mandada, ainda válida e sem bloqueio
function Open-BrowserTab([string]$appKey, [string]$tabId) {
    $last = $script:btabsLast
    if (-not $last -or $last.key -cne $appKey -or -not $tabId -or -not $last.tabs.ContainsKey($tabId) -or ((Get-Date) - $last.at).TotalSeconds -gt $BTABS_LAST_TTL_S) {
        Write-NotchLog 'Abas: pedido de abrir recusado (fora da última lista)'
        return
    }
    if (-not (Test-BrowserTabsNow)) { return }
    $tab = $last.tabs[$tabId]
    Invoke-DockWindow ([string]$tab.window) 'focus'   # a janela vem para a frente primeiro (minimizada, só o foco restaura)
    $script:btabsOpenJobs.Add(@{ task = (& $script:BTABS_ACTIVATE $tab.window $tab.rid) })
    Sync-BrowserTabsPoll
}

# Mensagens da interface: dockTabs | dockTabOpen
function Invoke-BrowserTabsAction($msg) {
    try {
        switch ([string]$msg.type) {
            'dockTabs'    { Request-BrowserTabs ([string]$msg.key) ([int]$msg.seq) }
            'dockTabOpen' { Open-BrowserTab ([string]$msg.key) ([string]$msg.id) }
        }
    } catch { Write-NotchLog "Abas: $($_.Exception.GetType().Name)" }   # nunca a mensagem: ela poderia ter título
}

# ---------- Acompanhamento ----------

# O cronômetro roda só enquanto há pedido, leitura ou ativação
function Sync-BrowserTabsPoll {
    if ($script:btabsReq -or $script:btabsJob -or $script:btabsOpenJobs.Count) { $btabsPoll.Start() } else { $btabsPoll.Stop() }
}

$btabsPoll = New-Object System.Windows.Threading.DispatcherTimer
$btabsPoll.Interval = [TimeSpan]::FromMilliseconds(20)
$btabsPoll.Add_Tick({
    try {
        if ($script:btabsReq) { Start-BrowserTabsRead }
        $job = $script:btabsJob
        if ($job -and $job.task.IsCompleted) { $script:btabsJob = $null; Receive-BrowserTabs $job }
        # percorre de trás para frente (sem @($lista): no PowerShell 5.1 a conversão da List[object] falha)
        for ($i = $script:btabsOpenJobs.Count - 1; $i -ge 0; $i--) {
            $j = $script:btabsOpenJobs[$i]
            if (-not $j.task.IsCompleted) { continue }
            $script:btabsOpenJobs.RemoveAt($i)
            if ($j.task.Result -ne 0) { Write-NotchLog "Abas: não ativou a aba (código $($j.task.Result))" }
        }
    } catch { Write-NotchLog "Abas: $($_.Exception.GetType().Name)" }
    Sync-BrowserTabsPoll
})

# A lista guardada (para ativar) some depois de $BTABS_LAST_TTL_S
$btabsExpire = New-Object System.Windows.Threading.DispatcherTimer
$btabsExpire.Interval = [TimeSpan]::FromSeconds($BTABS_LAST_TTL_S)
$btabsExpire.Add_Tick({ $btabsExpire.Stop(); $script:btabsLast = $null })
