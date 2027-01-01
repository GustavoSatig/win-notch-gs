# ---------- MÓDULOS ----------
# Ajustes › Módulos (chave "modulos" do config.json): liga e desliga partes inteiras do notch.
# Módulo ligado = o módulo está ligado nos Ajustes E a capacidade de que ele depende existe nesta máquina (capabilities.ps1).
# Desligado: o host para o vigia ou o timer dele, para de ler os arquivos e a interface esconde as telas.
# Tudo ligado = o mesmo comportamento de antes dos módulos.
# $script:uiReady (a interface mandou ready) é declarado em winkey.ps1
# Usa: $script:notchSettings, $MODULE_KEYS (settings-extra.ps1), $MODULE_CAPABILITY, Test-Capability, Test-PackOn e Send-Capabilities (capabilities.ps1), Send-ToUi
#      e os timers e vigias de cada parte (claude, mídia, agenda, apps, bateria, docker, agentes, uso, fila, chat, trabalho, impressora)
# Pacotes: Invoke-DeviceAction e $GAME_FLAG (device.ps1), Sync-GameKey, Sync-GameAsk, Stop-Vpn, Start-VpnDropWatch e $script:vpnCountStale (vpn.ps1)

# Mensagem da interface -> módulo dono dela. Com o módulo desligado o host ignora a mensagem (veja Invoke-UiMessage).
# Ficam de fora de propósito: appIcons (o dock também usa), claudeHealth/claudeFix/vscodeTerminal (a tela Claude corrige a integração
# mesmo com o módulo desligado) e permission/focus (só chegam com pedido na tela)
$MODULE_MESSAGES = @{
    media = 'midia'; mediaFocus = 'midia'; peakWatch = 'midia'
    agenda = 'agenda'; agendaAdd = 'agenda'; agendaEdit = 'agenda'; agendaRemove = 'agenda'; agendaRefresh = 'agenda'; meetingOpen = 'agenda'
    fileSearch = 'apps'; fileOpen = 'apps'
    appsWatch = 'apps'; appLaunch = 'apps'; windowFocus = 'apps'; appPin = 'apps'; appPinMove = 'apps'; appInfo = 'apps'; appAction = 'apps'   # appPinMove do dock chama Invoke-AppsAction direto (não passa aqui)
    battery = 'acessorios'; btWatch = 'acessorios'; btLink = 'acessorios'
    btScan = 'acessorios'; btPair = 'acessorios'; btPairAnswer = 'acessorios'; btPairCancel = 'acessorios'
    dockerCheck = 'docker'; dockerWatch = 'docker'; dockerAction = 'docker'; dockerLogs = 'docker'; dockerOpen = 'docker'; dockerProject = 'docker'
    queue = 'fila'; queueAdd = 'fila'; queuePaste = 'fila'; queueTarget = 'fila'; queueRemove = 'fila'; queueUp = 'fila'; queueUse = 'fila'
    usageStatus = 'uso'; usageInstall = 'uso'; usageRefresh = 'uso'
    chat = 'ia'; chatSend = 'ia'; chatCancel = 'ia'; chatNew = 'ia'; chatOpen = 'ia'; chatDelete = 'ia'; chatCopy = 'ia'
    workWatch = 'trabalho'; workRefresh = 'trabalho'; workOpen = 'trabalho'; workCopy = 'trabalho'; workMark = 'trabalho'
    printerWatch = 'impressora'; printerAction = 'impressora'
}

$script:modulesReady   = $false   # a janela carregou (Loaded): daqui para a frente o Sync liga e desliga de verdade
$script:moduleApplied  = @{}      # chave -> último estado aplicado ($true/$false); o Sync só mexe no que mudou
$script:packsApplied   = $null    # pacotes aplicados da última vez (Sync-NotchPacks)

# O módulo (chave em português do config) está ligado e a capacidade dele existe?
# Sem ajustes lidos ainda (começo da execução) vale ligado
function Test-ModuleOn([string]$key) {
    $s = $script:notchSettings
    if ($s -and $s.modulos -and $s.modulos.Contains($key) -and -not [bool]$s.modulos[$key]) { return $false }
    $capability = $MODULE_CAPABILITY[$key]
    if ($capability -and -not (Test-Capability $capability)) { return $false }
    $true
}

# A mensagem da interface pertence a um módulo desligado? (as vpn* são do pacote Trabalho, sem módulo)
function Test-ModuleBlocked([string]$type) {
    if ($type -clike 'vpn*' -and -not (Test-Capability 'vpn')) { return $true }
    $key = $MODULE_MESSAGES[$type]
    [bool]($key -and -not (Test-ModuleOn $key))
}

# Vigias da pasta claude\ (sessões, pedidos e aviso de limite)
function Start-ClaudeWatchers {
    if ($script:claudeWatch -or -not $win) { return }
    try {
        $script:claudeWatch = New-Object Notch2.FolderWatch($CLAUDE, '*.json', $true, $win.Dispatcher, [Action]{ Update-Claude })
        $script:limitWatch  = New-Object Notch2.FolderWatch($DATA, 'claude-*.json', $false, $win.Dispatcher, [Action]{ Update-Claude })
    } catch { Write-NotchLog "Vigias do Claude: $_" }
}

function Stop-ClaudeWatchers {
    foreach ($w in $script:claudeWatch, $script:limitWatch) { if ($w) { try { $w.Dispose() } catch {} } }
    $script:claudeWatch = $null
    $script:limitWatch = $null
}

# Batimento (notch2.vivo): enquanto existe, o hook.js espera o clique do notch nos pedidos. Sem o módulo Claude o notch não responde,
# então o batimento para e o arquivo some (o hook volta a perguntar no terminal)
function Set-ClaudeHeartbeat([bool]$on) {
    if ($script:stateWatch) { $script:stateWatch.BeatOn = $on }
    if (-not $on) { Remove-Item $HEARTBEAT -ErrorAction SilentlyContinue }
}

# Liga ou desliga um módulo (idempotente). O que precisa da interface pronta só liga depois do ready
function Set-NotchModule([string]$key, [bool]$on) {
    switch ($key) {
        'claude' {
            # O $claudeTimer não para: ele também chama Update-Usage (cache do uso) e Update-QueueDispatch, que têm a guarda própria
            if ($on) {
                Start-ClaudeWatchers; Set-ClaudeHeartbeat $true
                if ($script:uiReady) { Update-Claude -Force }
            } else {
                Stop-ClaudeWatchers; Set-ClaudeHeartbeat $false
                Send-ToUi @{ type = 'claude'; sessions = @(); requests = @(); limit = $null }
            }
        }
        'desktop' {
            if ($on) { if ($script:uiReady) { Start-DesktopQuestions } } else { Stop-DesktopQuestions }
        }
        'midia' {
            if ($on) { $mediaTimer.Start(); if ($script:uiReady) { Reset-MediaCache; Update-Media } }
            else { $mediaTimer.Stop(); $mediaSoon.Stop(); Send-ToUi @{ type = 'media'; sessions = @() } }
        }
        'agenda' {
            if ($on) { $agendaTimer.Start(); if ($script:uiReady) { Start-AgendaFetch } } else { $agendaTimer.Stop(); $agendaPoll.Stop() }
        }
        'apps' {
            if (-not $on) { $appsTimer.Stop() }
            Sync-WinKey   # sem o módulo, a Win, Win+S e Win+B voltam para o Windows (winkey.ps1)
        }
        'acessorios' {
            if ($on) { $batteryTimer.Start(); if ($script:uiReady) { Start-BatteryRead } }
            else { $batteryTimer.Stop(); $batteryPoll.Stop(); Stop-BluetoothWatch; Send-ToUi @{ type = 'battery'; devices = @() } }
        }
        'docker' {
            if (-not $on) { Stop-DockerWatch }
            if ($script:uiReady) { Send-DockerInstalled }
        }
        'agentes' {
            if ($on) { if ($script:uiReady) { Start-AgentsWatch } }
            else { Stop-AgentsWatch; Send-ToUi @{ type = 'agents'; sessions = @() } }
        }
        'uso' {
            if ($on) { if ($script:uiReady) { Start-UsageWatch } }
            else { Stop-UsageWatch; Send-ToUi @{ type = 'usage'; sources = @() } }
        }
        'fila' {
            if ($on) { if (-not $script:queueSentWatch) { Start-QueueDispatch } }
            else { Stop-QueueDispatch; $script:queueSentWatch = $null }
        }
        'ia' {
            # Desligado: para a resposta em andamento (as mensagens chat* já são ignoradas pelo Test-ModuleBlocked)
            if (-not $on) { Stop-ChatTurn -Reason 'module' }
        }
        'trabalho' {
            # Desligado (ou sem config do trabalho nesta máquina): para os timers e o adaptador em andamento; a interface tira a aba
            if ($on) { Start-WorkSchedule; if ($script:uiReady) { Send-Work -Force } }
            else { Stop-Work; if ($script:uiReady) { Send-Work -Force } }
        }
        'impressora' {
            # Desligado: para os timers, o vigia do octoprint.json e a leitura em andamento; a interface tira o botão e a tela
            if ($on) { Start-PrinterSchedule; if ($script:uiReady) { Send-Printer -Force } }
            else { Stop-Printer; if ($script:uiReady) { Send-Printer -Force } }
        }
    }
}

# Pacotes Jogos e Trabalho (Ajustes › Geral): aplica o que mudou. Os módulos Docker e Trabalho param e voltam pelo Sync-NotchModules (consultam a capacidade).
# A primeira chamada só guarda o estado: abrir o host nunca mexe no Modo Jogo nem em VPN
function Sync-NotchPacks {
    $now = @{ jogos = (Test-PackOn 'jogos'); trabalho = (Test-PackOn 'trabalho') }
    $was = $script:packsApplied
    $script:packsApplied = $now
    if ($null -eq $was) { return }
    $gamesChanged = $was.jogos -ne $now.jogos
    $workChanged = $was.trabalho -ne $now.trabalho
    if (-not $gamesChanged -and -not $workChanged) { return }
    try {
        if ($gamesChanged) {
            # Jogos desligado com o Modo Jogo ativo: sai pelo mesmo caminho do botão (modo-normal.ps1)
            if (-not $now.jogos -and $GAME_FLAG -and [IO.File]::Exists($GAME_FLAG)) { Invoke-DeviceAction @{ type = 'gameMode'; on = $false } }
            if (Get-Command Sync-GameKey -ErrorAction SilentlyContinue) { Sync-GameKey }
            if (Get-Command Sync-GameAsk -ErrorAction SilentlyContinue) { Sync-GameAsk }
        }
        if ($workChanged) {
            # Desligar não desconecta VPN nenhuma: só para de ler e de avisar
            if (-not $now.trabalho) { Stop-Vpn }
            elseif ($script:uiReady) { $script:vpnCountStale = $true; Start-VpnDropWatch }
        }
    } catch { Write-NotchLog "Pacotes: $_" }
    if ($script:uiReady) { Send-Capabilities }
}

# Põe cada módulo no estado dos Ajustes. Só mexe no que mudou, a não ser com -Force (o ready reaplica tudo para a interface recarregada).
# Antes da janela carregar não faz nada: o Loaded e o ready ligam o que estiver ligado do jeito de sempre
function Sync-NotchModules([switch]$Force) {
    if (-not $script:modulesReady) { return }
    foreach ($key in $MODULE_KEYS) {
        $on = Test-ModuleOn $key
        if (-not $Force -and $script:moduleApplied[$key] -eq $on) { continue }
        $script:moduleApplied[$key] = $on
        try { Set-NotchModule $key $on } catch { Write-NotchLog "Módulo $key ($on): $_" }
    }
}
