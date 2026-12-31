# ---------- SONO (jogo, tela cheia e tela bloqueada ou apagada) ----------
# Quando o notch não aparece (jogo em tela cheia, vídeo em F11, PC bloqueado, tela apagada) ou só atrapalha (Modo Jogo), o host para de gastar:
#   awake  : o normal, nada muda
#   light  : Modo Jogo com o notch na tela, ou jogo em tela cheia na outra tela. Espaça ou pausa o que não aparece (FPS ao vivo segue)
#   away   : tela bloqueada ou apagada (vale mais que o light e menos que o hidden e o deep). WebView2 com IsVisible falso, sem suspender
#            e sem esconder a janela; param o que só desenha. É longe do PC que o celular é usado: com alguém olhando no celular a mídia segue
#            no ritmo normal (coluna awayPhone). Com o Modo Jogo (ou jogo na outra tela) junto, o que o light pausa continua pausado
#   hidden : tela cheia de navegador ou player (vídeo) na tela do notch. WebView2 com IsVisible falso; mídia e chips pausados
#   deep   : tela cheia na tela do notch e (Modo Jogo ligado ou o app da frente é jogo). O do hidden + TrySuspendAsync, memória
#            Low, mensagens para a interface guardadas (a última de cada tipo) e entregues ao acordar
# A tabela $SLEEP_PAUSE diz, por timer, o que fazer em cada nível: 'stop' (para) ou segundos (muda o intervalo); sem o nível = não mexe.
# Ao sair devolve o intervalo e religa só o que estava ligado antes (um módulo desligado nos Ajustes fica desligado) e roda o 'wake'.
# Sinais do away (session-watch.cs): dormir é na hora; acordar espera 1 s para juntar os sinais. Só valem com a interface pronta, e
# qualquer dúvida é acordado: sem registro, sem aviso ou com o Windows desmentindo o sinal duas vezes seguidas, o notch acorda.
# $SLEEP_KEEP é a lista branca (nunca para): conferida pelo teste. O $dockReserveTimer (reserva do dock no CS2) está nela.
# NOTCH_SLEEP=0 desliga o sono (diagnóstico). Log só com texto fixo: nada de título de janela, nome de app ou caminho.
# Em "Os dois" (modo 'ambos') os WebView2 são dois (o do notch e o do dock, dock-window.ps1): esconder, suspender, memória e wake valem para os dois
# Usa:       Test-SurfaceItemOn (settings.ps1); $win, $wv, $script:core, Write-NotchLog, Send-ToUi (window.ps1); $script:dockWin, $script:dockWv, $script:dockCore (dock-window.ps1); $script:gameOn, $script:fullscreen (notch2.ps1);
#            $script:notchFsHidden (monitors.ps1); $script:fsGame (fps.ps1); $script:phoneMirrorOn e $script:phoneMirrorLive (phone-mirror.ps1);
#            Set-PanelOpen (window.ps1); $script:SleepRestart (notch2.ps1); Notch2.SessionSignals.Watch (session-watch.cs); Notch2.StateWatch (watchers.cs)
#            os timers e as funções de acordar de cada módulo, pelo nome (tabela abaixo)
# Expõe:     Get-SleepLevel, Update-NotchSleep, Enter-UiHidden, Exit-UiHidden, Start-UiWake, Receive-UiAwake, Add-SleepQueue,
#            Get-MediaIntervalMs, Start-SleepSignals, Stop-SleepSignals, Sync-SleepDockView, $wakeTimer, $script:uiAsleep, $script:wakeAckOn, $script:sleepLight
# Mensagens: wake (H->U), awake (U->H) e wakeAck no ready; ver CONTRATOS.md §2.1

# awayPhone = o que vale no away com alguém olhando no celular ($null = segue no ritmo normal). A impressora não entra no away: sem ela
# o "impressão terminou" e o "aquecida e parada" deixariam de avisar com o PC bloqueado (e a impressora desligada depois não avisaria mais)
$SLEEP_PAUSE = [ordered]@{
    mediaTimer       = @{ light = 10; away = 'stop'; awayPhone = $null; hidden = 'stop'; deep = 'stop'; module = 'midia'; wake = { Reset-MediaCache; Update-Media } }
    mediaPeakTimer   = @{ light = 'stop'; away = 'stop'; hidden = 'stop'; deep = 'stop'; module = 'midia'; wake = { Stop-MediaPeak } }   # a volta não religa sozinha: a interface pede de novo (peakWatch no wake)
    miniSystemTimer  = @{ away = 'stop'; hidden = 'stop'; deep = 'stop'; wake = { if (Test-SurfaceItemOn 'system') { Send-MiniSystem } } }
    miniPowerTimer   = @{ away = 'stop'; hidden = 'stop'; deep = 'stop'; wake = { if (Test-MiniPowerNeeded) { Send-MiniPower } } }
    batteryTimer     = @{ light = 'stop'; hidden = 'stop'; deep = 'stop'; module = 'acessorios'; wake = { if (((Get-Date) - $script:batteryAt).TotalMinutes -gt $BATTERY_EVERY_MIN) { Start-BatteryRead } } }
    agendaTimer      = @{ light = 'stop'; hidden = 'stop'; deep = 'stop'; module = 'agenda'; wake = { Request-Agenda } }
    printerTimer     = @{ hidden = 'stop'; deep = 'stop'; module = 'impressora'; wake = $null }
    phoneMirrorTimer = @{ light = 'stop'; hidden = 'stop'; deep = 'stop'; wake = $null }
    dockStatusTimer  = @{ away = 'stop'; hidden = 'stop'; deep = 'stop'; wake = { if ($script:dockOn) { Send-DockStatus -Force } } }
    dockFallback     = @{ away = 'stop'; hidden = 'stop'; deep = 'stop'; wake = { if ($script:dockOn) { Update-Dock } } }
    trayTimer        = @{ away = 'stop'; hidden = 'stop'; deep = 'stop'; wake = { if ($script:trayWatching) { Start-TrayRead } } }
}
# Nunca param (o teste confere que nenhum está na tabela acima): vigia de estado e tela cheia, vigias do Claude, ponte do celular,
# API local, reserva do dock (o mouse do CS2), a espiã da bandeja e os timers do próprio sono
$SLEEP_KEEP = 'screenFsTimer', 'claudeTimer', 'phoneTimer', 'phoneMirrorIdleTimer', 'apiTimer', 'dockReserveTimer', 'traySpyRefresh', 'fpsTimer', 'gameGpuTimer', 'displayTimer', 'wakeTimer', 'signalWakeTimer', 'signalCheckTimer'
$SLEEP_QUEUE_IMAGES_MAX = 50    # imagens guardadas enquanto a interface dorme
$SLEEP_QUEUE_EVENTS_MAX = 200   # eventos (todos entregues, na ordem) guardados no sono
# Tipos que são evento, não estado: guardam todas as ocorrências em vez de só a última
$SLEEP_EVENT_TYPES = 'gameSummary', 'queueSent', 'shellOpen', 'shortcutRun', 'phoneAppClose', 'driveEjectResult', 'wifiJoinResult', 'btPairState', 'claudeFixResult', 'hotspotPassword', 'micTest', 'keyOsd', 'gameKey', 'altTab', 'trayCloseState', 'chatStream', 'noteResult', 'pong'
$SLEEP_WAKE_WAIT_S = 4          # espera do awake depois do wake
$SLEEP_SIGNAL_WAKE_MS = 1000    # tela desbloqueada ou ligada: espera isto para juntar os sinais antes de acordar
$SLEEP_SIGNAL_CHECK_S = 15      # com um sinal ligado, confere com o Windows a cada tanto
$SLEEP_SIGNAL_DOUBTS = 2        # conferências seguidas desmentindo o sinal = o aviso se perdeu: acorda
$SLEEP_SIGNAL_INPUT_S = 10      # teclado ou mouse há menos disto com a tela "apagada" desmente o sinal

# Sinais da tela (session-watch.cs). Falso até o Windows avisar
$script:sessionWatch = $null
$script:screenLocked = $false
$script:displayOff = $false
$script:lockDoubts = 0
$script:displayDoubts = 0
$script:SESSION_LOCK_QUERY = { [Notch2.SessionSignals.Watch]::QueryLocked() }   # 1 bloqueada, 0 desbloqueada, -1 sem resposta (trocados nos testes)
$script:INPUT_IDLE_QUERY = { [Notch2.StateWatch]::SecondsSinceLastInput() }     # segundos desde o último teclado ou mouse, -1 sem resposta
$script:sleepLight = $false     # o light também valeria (Modo Jogo ou jogo na outra tela): vale junto com o away
$script:sleepAux = ''           # no away: celular olhando e light, que mudam a tabela sem mudar o nível

$script:sleepLevel = 'awake'
$script:sleepSaved = @{}        # timer -> @{ enabled; interval; stopped } guardado ao sair do awake
$script:sleepDesktopWas = $false
$script:uiAsleep = $false       # interface dormindo: Send-ToUi guarda em vez de mandar
$script:uiHidden = $false       # WebView2 escondido (IsVisible falso)
$script:uiDeep = $false         # e suspenso
$script:sleepQueue = New-Object System.Collections.Specialized.OrderedDictionary
$script:sleepQueueImages = 0
$script:sleepQueueEvents = 0
$script:sleepQueueSeq = 0
$script:wakeAckOn = $false      # a interface avisou no ready que responde o wake
$script:wakeId = 0
$script:wakeAckId = 0
$script:wakeTries = 0

# Nível pelo estado. Devolve @{ level; reason }
# $gameOn = Modo Jogo; $fullscreen = algum app em tela cheia; $fsHidden = e é na tela do notch; $fsGame = o app da frente é jogo (não está em $NOT_GAMES)
# $locked = sessão bloqueada; $displayOff = tela apagada
function Get-SleepLevel([bool]$gameOn, [bool]$fullscreen, [bool]$fsHidden, [bool]$fsGame, [bool]$locked = $false, [bool]$displayOff = $false) {
    if ($fullscreen -and $fsHidden) {
        if ($fsGame) { return @{ level = 'deep'; reason = 'tela cheia jogo' } }
        if ($gameOn) { return @{ level = 'deep'; reason = 'modo jogo' } }
        return @{ level = 'hidden'; reason = 'tela cheia video' }
    }
    if ($locked) { return @{ level = 'away'; reason = 'tela bloqueada' } }
    if ($displayOff) { return @{ level = 'away'; reason = 'tela apagada' } }
    if ($gameOn) { return @{ level = 'light'; reason = 'modo jogo' } }
    if ($fullscreen -and $fsGame) { return @{ level = 'light'; reason = 'outra tela' } }
    @{ level = 'awake'; reason = '' }
}

function Test-SleepDisabled { $env:NOTCH_SLEEP -eq '0' }

# Nível de agora (o $FsHidden vem do chamador quando a tela cheia acabou de mudar e o $script:notchFsHidden ainda não foi gravado)
function Get-CurrentSleep($FsHidden = $null) {
    if (Test-SleepDisabled) { return @{ level = 'awake'; reason = '' } }
    $hidden = $(if ($null -ne $FsHidden) { [bool]$FsHidden } else { [bool]$script:notchFsHidden })
    $ready = [bool]$script:uiReady   # os sinais da tela só valem com a interface desenhada
    Get-SleepLevel ([bool]$script:gameOn) ([bool]$script:fullscreen) $hidden ([bool]$script:fsGame) ($ready -and $script:screenLocked) ($ready -and $script:displayOff)
}

# A tela está bloqueada ou apagada agora (o notch não pode voltar a desenhar, mesmo que a tela cheia tenha acabado)
function Test-SleepScreenOff { [bool]((-not (Test-SleepDisabled)) -and $script:uiReady -and ($script:screenLocked -or $script:displayOff)) }

# Alguém está olhando o notch no celular (espelho vivo)
function Test-SleepPhoneLooking { [bool]($script:phoneMirrorOn -and $script:phoneMirrorLive) }

# O que fazer com o timer no nível: o valor da tabela; no away, a coluna do celular quando alguém olha nele e, junto com o light, o do light
function Get-SleepAction($entry, [string]$level) {
    if ($level -ne 'away') { return $entry[$level] }
    $action = $entry['away']
    if ($entry.ContainsKey('awayPhone') -and (Test-SleepPhoneLooking)) { $action = $entry['awayPhone'] }
    if ($null -eq $action -and $script:sleepLight) { $action = $entry['light'] }
    $action
}

# Intervalo da mídia em ms: painel aberto 1,5 s; fechado 3 s (10 s no light, também quando o away vale junto com ele)
function Get-MediaIntervalMs([bool]$open) {
    if ($open) { return $MEDIA_INTERVAL_MS }
    if ($script:sleepLevel -eq 'light' -or ($script:sleepLevel -eq 'away' -and $script:sleepLight)) { return 10000 }
    $MEDIA_CLOSED_MS
}

function Get-SleepTimer([string]$name) {
    $v = Get-Variable -Name $name -ErrorAction SilentlyContinue
    if ($v) { $v.Value } else { $null }
}

function Test-SleepModule($entry) {
    if (-not $entry.module) { return $true }
    if (-not (Get-Command Test-ModuleOn -ErrorAction SilentlyContinue)) { return $true }
    [bool](Test-ModuleOn $entry.module)
}

# Põe um timer no que a tabela manda para o nível. Devolve $true se ele acordou (estava parado por nós e voltou)
function Set-SleepTimer([string]$name, $entry, [string]$level) {
    $t = Get-SleepTimer $name
    if (-not $t) { return $false }
    $action = Get-SleepAction $entry $level
    $saved = $script:sleepSaved[$name]
    if ($null -eq $action) {
        if (-not $saved) { return $false }
        $script:sleepSaved.Remove($name)
        $interval = $saved.interval
        if ($name -eq 'mediaTimer') { $interval = [TimeSpan]::FromMilliseconds((Get-MediaIntervalMs ([bool]$script:panelOpen))) }
        $t.Interval = $interval
        if ($saved.enabled -and -not $t.IsEnabled -and (Test-SleepModule $entry)) { $t.Start(); return [bool]$saved.stopped }
        return $false
    }
    if (-not $saved) { $saved = @{ enabled = [bool]$t.IsEnabled; interval = $t.Interval; stopped = $false }; $script:sleepSaved[$name] = $saved }
    if ($action -eq 'stop') {
        if ($t.IsEnabled) { $t.Stop() }
        $saved.stopped = $true
        return $false
    }
    $t.Interval = [TimeSpan]::FromSeconds([double]$action)
    if ($saved.stopped) {   # estava parado (outro nível) e agora só espaça: religa se estava ligado
        $saved.stopped = $false
        if ($saved.enabled -and -not $t.IsEnabled -and (Test-SleepModule $entry)) { $t.Start(); return $true }
    }
    $false
}

# Aplica o nível à tabela, ao Claude Desktop e à interface; roda as ações de acordar no fim
function Set-SleepLevel([string]$level, [string]$reason) {
    $before = $script:sleepLevel
    $script:sleepLevel = $level
    $script:sleepLight = [bool]($script:gameOn -or ($script:fullscreen -and $script:fsGame))
    $script:sleepAux = Get-SleepAux $level
    $woke = New-Object System.Collections.Generic.List[object]
    foreach ($name in $SLEEP_PAUSE.Keys) {
        $entry = $SLEEP_PAUSE[$name]
        try { if (Set-SleepTimer $name $entry $level) { if ($entry.wake) { $woke.Add($entry.wake) } } }
        catch { Write-NotchLog "Sono: timer $name ($($_.Exception.GetType().Name))" }
    }
    # Claude Desktop: a leitura da tela do app para em todo nível; volta só se estava ligada (e o módulo continua ligado)
    try {
        if ($level -ne 'awake' -and $before -eq 'awake') { $script:sleepDesktopWas = [bool]$script:desktopAsk }
        if ($level -ne 'awake') { Stop-DesktopQuestions }
        elseif ($script:sleepDesktopWas) {
            $script:sleepDesktopWas = $false
            if ((Test-SleepModule @{ module = 'desktop' }) -and $script:uiReady) { Start-DesktopQuestions }
        }
    } catch { Write-NotchLog "Sono: Claude Desktop ($($_.Exception.GetType().Name))" }
    Sync-UiSleep $level $before
    foreach ($action in $woke) { try { & $action } catch { Write-NotchLog "Sono: acordar ($($_.Exception.GetType().Name))" } }
    if ($level -ne $before) { if ($level -eq 'awake') { Write-NotchLog 'Sono: awake' } else { Write-NotchLog "Sono: $level ($reason)" } }
}

# O que muda a tabela dentro do away sem mudar o nível
function Get-SleepAux([string]$level) {
    if ($level -ne 'away') { return '' }
    "$(Test-SleepPhoneLooking)|$([bool]($script:gameOn -or ($script:fullscreen -and $script:fsGame)))"
}

# Chamado a cada mudança de estado (Modo Jogo, tela cheia, tela do notch, tela bloqueada ou apagada, celular olhando): só age se algo mudou
function Update-NotchSleep {
    try {
        $now = Get-CurrentSleep
        if ($now.level -eq $script:sleepLevel -and (Get-SleepAux $now.level) -eq $script:sleepAux) { return }
        Set-SleepLevel $now.level $now.reason
    } catch { Write-NotchLog "Sono: $($_.Exception.GetType().Name)" }
}

# ---------- Interface (WebView2) ----------

# Escreve na fila da interface dormindo: a última de cada tipo vai para o fim; imagens por chave (até 50); eventos todos (até 200)
function Add-SleepQueue([string]$type, [string]$json, [string]$key = '') {
    if ($type -eq 'pointer') { return }   # só vale na hora (o notch já está escondido)
    $q = $script:sleepQueue
    if ($SLEEP_EVENT_TYPES -contains $type) {
        $script:sleepQueueSeq++
        $q.Add("event|$($script:sleepQueueSeq)", $json)
        $script:sleepQueueEvents++
        while ($script:sleepQueueEvents -gt $SLEEP_QUEUE_EVENTS_MAX) {
            $oldest = $null
            foreach ($k in $q.Keys) { if (([string]$k).StartsWith('event|')) { $oldest = $k; break } }
            if ($null -eq $oldest) { break }
            $q.Remove($oldest); $script:sleepQueueEvents--
        }
        return
    }
    $k = $(if ($type -eq 'image') { "image|$key" } else { $type })
    if ($q.Contains($k)) { $q.Remove($k) } elseif ($type -eq 'image') { $script:sleepQueueImages++ }
    $q.Add($k, $json)
    while ($script:sleepQueueImages -gt $SLEEP_QUEUE_IMAGES_MAX) {
        $oldest = $null
        foreach ($qk in $q.Keys) { if (([string]$qk).StartsWith('image|')) { $oldest = $qk; break } }
        if ($null -eq $oldest) { break }
        $q.Remove($oldest); $script:sleepQueueImages--
    }
}

# Entrega a fila na ordem (já foi para o espelho do celular quando entrou; aqui vai só à interface)
function Send-SleepQueue {
    $items = @($script:sleepQueue.Values)
    $script:sleepQueue.Clear(); $script:sleepQueueImages = 0; $script:sleepQueueEvents = 0
    foreach ($json in $items) { try { $script:core.PostWebMessageAsJson([string]$json) } catch { Write-NotchLog "Sono: entrega ($($_.Exception.GetType().Name))" } }
}

# Os WebView2 que existem agora: o principal e, em "Os dois", o do dock. Cada item: @{ wv = o controle WPF; core = o CoreWebView2 }
function Get-UiWebViews {
    $list = @(@{ wv = $wv; core = $script:core })
    if ($script:dockWin -and $script:dockWv) { $list += @{ wv = $script:dockWv; core = $script:dockCore } }
    $list
}

# Nível de memória do WebView2 em todos os WebView2 (Low no sono profundo, Normal no resto)
function Set-UiMemoryLevel([string]$level) {
    foreach ($ui in (Get-UiWebViews)) {
        try { $ui.core.MemoryUsageTargetLevel = [Microsoft.Web.WebView2.Core.CoreWebView2MemoryUsageTargetLevel]::$level } catch {}
    }
}

# Esconde o WebView2 (antes do ShowWindow 0). $deep: suspende e guarda as mensagens
function Enter-UiHidden([bool]$deep = $false) {
    if (Test-SleepDisabled) { return }
    if (-not $script:uiHidden) {
        try { Set-PanelOpen $false } catch {}
        foreach ($ui in (Get-UiWebViews)) { try { $ui.wv.Visibility = 'Hidden' } catch { Write-NotchLog "Sono: esconder ($($_.Exception.GetType().Name))" } }
        $script:uiHidden = $true
    }
    if ($deep -and -not $script:uiDeep) {
        $script:uiDeep = $true
        $script:uiAsleep = $true
        Set-UiMemoryLevel 'Low'
        foreach ($ui in (Get-UiWebViews)) {
            try {
                [void]$ui.core.TrySuspendAsync()   # sem esperar; o resultado é conferido abaixo
                $script:suspendCheck.Stop(); $script:suspendCheck.Start()
            } catch { Write-NotchLog 'Sono: WebView2 não suspendeu' }
        }
    }
}

# Sai do deep sem mostrar o WebView2: volta a aceitar mensagens e entrega o que ficou guardado
function Stop-UiDeep {
    if (-not $script:uiDeep) { return }
    $script:uiDeep = $false; $script:uiAsleep = $false
    $script:suspendCheck.Stop()
    Set-UiMemoryLevel 'Normal'
    foreach ($ui in (Get-UiWebViews)) { try { $ui.core.Resume() } catch {} }
    Send-SleepQueue
}

# Mostra o WebView2 (antes do ShowWindow 4). Devolve $true se estava dormindo (o chamador manda o wake depois de mostrar a janela)
function Exit-UiHidden {
    if (-not $script:uiHidden) { return $false }
    # Tela bloqueada ou apagada: a tela cheia acabou, mas o desenho continua parado (nível away)
    if (Test-SleepScreenOff) { Stop-UiDeep; return $false }
    $script:uiHidden = $false
    $script:suspendCheck.Stop()
    foreach ($ui in (Get-UiWebViews)) { try { $ui.wv.Visibility = 'Visible' } catch { Write-NotchLog "Sono: mostrar ($($_.Exception.GetType().Name))" } }
    if ($script:uiDeep) {
        $script:uiDeep = $false
        Set-UiMemoryLevel 'Normal'
    }
    $script:uiAsleep = $false
    Send-SleepQueue
    $true
}

# Deixa a interface no que o nível pede (o hidden vira deep e o deep volta a hidden sem o ShowWindow no meio)
function Sync-UiSleep([string]$level, [string]$before = '') {
    if ($level -eq 'deep') { if ($script:uiHidden) { Enter-UiHidden $true } }
    elseif ($level -eq 'hidden') {
        if ($script:uiDeep) {   # saiu do deep sem sair da tela cheia: volta a aceitar mensagens
            $script:uiDeep = $false; $script:uiAsleep = $false
            $script:suspendCheck.Stop()
            Set-UiMemoryLevel 'Normal'
            Send-SleepQueue
        }
    }
    elseif ($level -eq 'away') { Enter-UiAway }
    elseif ($before -eq 'away') { Exit-UiAway }
}

# Tela bloqueada ou apagada: só o WebView2 escondido (sem suspender e sem ShowWindow 0)
function Enter-UiAway {
    if (Test-SleepDisabled) { return }
    Stop-UiDeep
    if ($script:uiHidden) { Sync-SleepDockView; return }
    Send-ToUi @{ type = 'pointer'; inside = $false }   # recolhe o painel, como na tela cheia
    if ($script:dockWin) { Send-ToUi @{ type = 'pointer'; inside = $false; surface = 'dock' } }
    Enter-UiHidden $false
}

# Desbloqueou ou a tela ligou: mostra e cobra o desenho (a janela não foi escondida; na tela cheia quem mostra é o Update-FullscreenHide)
function Exit-UiAway {
    if ($script:notchFsHidden) { return }
    if (Exit-UiHidden) { Start-UiWake }
}

# "Os dois": a janela do dock aberta durante o sono também fica sem desenhar
function Sync-SleepDockView {
    if (-not $script:uiHidden -or -not $script:dockWin -or -not $script:dockWv) { return }
    try { $script:dockWv.Visibility = 'Hidden' } catch { Write-NotchLog "Sono: esconder ($($_.Exception.GetType().Name))" }
}

# 2 s depois do TrySuspendAsync: confere e registra se não suspendeu
$suspendCheckSeconds = 2
$script:suspendCheck = New-Object System.Windows.Threading.DispatcherTimer
$script:suspendCheck.Interval = [TimeSpan]::FromSeconds($suspendCheckSeconds)
$script:suspendCheck.Add_Tick({
    $script:suspendCheck.Stop()
    try { foreach ($ui in (Get-UiWebViews)) { if ($script:uiDeep -and -not $ui.core.IsSuspended) { Write-NotchLog 'Sono: WebView2 não suspendeu' } } } catch {}
})

# ---------- Acordar: wake / awake ----------

# A interface voltou a ser mostrada: manda o wake e, se ela sabe responder (wakeAck no ready), espera o awake
function Start-UiWake {
    $script:wakeId++
    $script:wakeTries = 0
    Send-ToUi @{ type = 'wake'; id = $script:wakeId }
    if ($script:wakeAckOn) { $wakeTimer.Stop(); $wakeTimer.Start() }
}

# awake { id } da interface: o primeiro quadro depois do wake foi desenhado
function Receive-UiAwake([int]$id) {
    $script:wakeAckId = $id
    if ($id -eq $script:wakeId) { $wakeTimer.Stop() }
}

# Sem awake em 4 s (Invoke-WakeCheck, chamada pelo $wakeTimer): esconde e mostra de novo (1ª vez) e, se continuar sem resposta fora de tela cheia, reinicia o host
function Invoke-WakeCheck {
    $wakeTimer.Stop()
    if ($script:wakeAckId -eq $script:wakeId) { return }
    if ($script:uiHidden -or $script:notchFsHidden) { return }   # voltou a dormir: o próximo acordar cobra de novo
    if ($script:wakeTries -eq 0) {
        $script:wakeTries = 1
        Write-NotchLog 'Sono: sem resposta ao acordar, refazendo'
        foreach ($ui in (Get-UiWebViews)) { try { $ui.wv.Visibility = 'Hidden'; $ui.wv.Visibility = 'Visible' } catch {} }
        $script:wakeId++
        Send-ToUi @{ type = 'wake'; id = $script:wakeId }
        $wakeTimer.Start()
    } else {
        Write-NotchLog 'Sono: sem resposta de novo, reiniciando'
        if ($script:SleepRestart) { & $script:SleepRestart }
    }
}
$wakeTimer = New-Object System.Windows.Threading.DispatcherTimer
$wakeTimer.Interval = [TimeSpan]::FromSeconds($SLEEP_WAKE_WAIT_S)
$wakeTimer.Add_Tick({ Invoke-WakeCheck })

# ---------- Sinais: tela bloqueada e tela apagada ----------

# Guarda os sinais e aplica o nível; com um deles ligado, a conferência fica rodando
function Set-SleepSignal([bool]$locked, [bool]$displayOff) {
    $script:screenLocked = $locked; $script:displayOff = $displayOff
    $script:lockDoubts = 0; $script:displayDoubts = 0
    if ($locked -or $displayOff) { if (-not $signalCheckTimer.IsEnabled) { $signalCheckTimer.Start() } } else { $signalCheckTimer.Stop() }
    Update-NotchSleep
}

# Aviso da janela de mensagens: dormir é na hora; acordar espera 1 s para juntar o desbloqueio e a tela que ligou
function Receive-SleepSignal {
    $w = $script:sessionWatch
    if (-not $w) { return }
    try {
        $locked = [bool]$w.Locked; $off = [bool]$w.DisplayOff
        if ($locked -or $off) { $signalWakeTimer.Stop(); Set-SleepSignal $locked $off }
        elseif ($script:screenLocked -or $script:displayOff) { $signalWakeTimer.Stop(); $signalWakeTimer.Start() }
    } catch { Write-NotchLog "Sono: sinal da tela ($($_.Exception.GetType().Name))" }
}

function Complete-SleepSignal {
    $signalWakeTimer.Stop()
    $w = $script:sessionWatch
    Set-SleepSignal ([bool]($w -and $w.Locked)) ([bool]($w -and $w.DisplayOff))
}

# A cada 15 s com um sinal ligado: se o Windows desmentir duas vezes seguidas (desbloqueada, ou alguém no teclado), o aviso se perdeu
function Test-SleepSignal {
    try {
        if ($script:screenLocked) { if ((& $script:SESSION_LOCK_QUERY) -eq 0) { $script:lockDoubts++ } else { $script:lockDoubts = 0 } }
        if ($script:displayOff) {
            $idle = & $script:INPUT_IDLE_QUERY
            if ($idle -ge 0 -and $idle -lt $SLEEP_SIGNAL_INPUT_S) { $script:displayDoubts++ } else { $script:displayDoubts = 0 }
        }
        $lockLost = $script:screenLocked -and $script:lockDoubts -ge $SLEEP_SIGNAL_DOUBTS
        $displayLost = $script:displayOff -and $script:displayDoubts -ge $SLEEP_SIGNAL_DOUBTS
        if (-not $lockLost -and -not $displayLost) { return }
        $locked = $script:screenLocked -and -not $lockLost
        $off = $script:displayOff -and -not $displayLost
        Write-NotchLog 'Sono: aviso da tela perdido, acordando'
        if ($script:sessionWatch) { $script:sessionWatch.Reset($locked, $off) }
        Set-SleepSignal $locked $off
    } catch { Write-NotchLog "Sono: conferir a tela ($($_.Exception.GetType().Name))" }
}

$signalWakeTimer = New-Object System.Windows.Threading.DispatcherTimer
$signalWakeTimer.Interval = [TimeSpan]::FromMilliseconds($SLEEP_SIGNAL_WAKE_MS)
$signalWakeTimer.Add_Tick({ Complete-SleepSignal })
$signalCheckTimer = New-Object System.Windows.Threading.DispatcherTimer
$signalCheckTimer.Interval = [TimeSpan]::FromSeconds($SLEEP_SIGNAL_CHECK_S)
$signalCheckTimer.Add_Tick({ Test-SleepSignal })

try { if ($script:csBundled -notcontains 'session-watch.cs') { Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'session-watch.cs'))) } }
catch { Write-NotchLog "Sono: sinais da tela (compilar, $($_.Exception.GetType().Name))" }

# Registra os dois avisos (uma vez, na thread da janela). Falhou: o notch segue acordado como sempre
function Start-SleepSignals {
    if ((Test-SleepDisabled) -or $script:sessionWatch) { return }
    try {
        $script:sessionWatch = New-Object Notch2.SessionSignals.Watch($win.Dispatcher, [Action]{ Receive-SleepSignal })
        if (-not $script:sessionWatch.LockRegistered) { Write-NotchLog 'Sono: sem o aviso de tela bloqueada' }
        if (-not $script:sessionWatch.DisplayRegistered) { Write-NotchLog 'Sono: sem o aviso de tela apagada' }
    } catch { Write-NotchLog "Sono: sinais da tela ($($_.Exception.GetType().Name))" }
}

# Desfaz os registros e fecha a janela de mensagens (notch fechando)
function Stop-SleepSignals {
    $signalWakeTimer.Stop(); $signalCheckTimer.Stop()
    if ($script:sessionWatch) { try { $script:sessionWatch.Dispose() } catch {}; $script:sessionWatch = $null }
    $script:screenLocked = $false; $script:displayOff = $false
}
