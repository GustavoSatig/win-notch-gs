# Usa:       Read-NoteConfig (config.ps1); conversões de settings-extra.ps1; Add-NotchScreens e Save-NotchSection (monitors.ps1); Restore-NotchPlace (placement.ps1);
#            Update-FpsNeed (fps.ps1); Sync-TaskbarHidden (taskbar.ps1); Sync-DockReserve (dock.ps1); Sync-WinKey e $script:uiReady (winkey.ps1); Sync-Watchdog (maintenance.ps1);
#            Update-QueueDispatch (queue-dispatch.ps1); Sync-DockWindow (dock-window.ps1); $win, $wv, $script:zoomFactor, Send-ToUi (window.ps1); $miniSystemTimer, $miniPowerTimer, Send-MiniPower (device.ps1); $WINDOW_W, $WINDOW_H (notch2.ps1);
#            Sync-NotchPacks (modules.ps1); Test-Running e $script:gameProc (device.ps1)
# Expõe:     $script:notchSettings (aqui só começa $null: o notch2.ps1 grava o valor real no ciclo de vida), $ZOOM, Get/Send/Use/Save-NotchSettings, ConvertFrom-UiNotchSettings, Complete-NotchSettingsSave, Set-NotchZoom
# Mensagens: notchConfig, notchConfigSave
# ---------- AJUSTES DO NOTCH ----------
# Seção "notch" do config.json: tamanho (P/M/G), modo (notch/dock/ambos) e variante, o que aparece no notch fechado, barra do Windows por modo,
# avisos de uso da IA, Neko e estilo (fundo, borda e brilho). Config sem modo (de antes dos modos) migra na leitura (Resolve-LegacyLayout) e grava no formato novo no próximo salvamento

$ZOOM = @{ P = 0.85; M = 1.0; G = 1.15 }
$CLOSED_ITEMS = 'mascote', 'hora', 'segundos', 'musica', 'limite', 'sistema', 'fila', 'fps', 'uso', 'agentes', 'bateria'
$CLOSED_UI = @{ mascote = 'mascot'; hora = 'time'; segundos = 'seconds'; musica = 'media'; limite = 'limit'; sistema = 'system'; fila = 'queue'; fps = 'fps'; uso = 'usage'; agentes = 'agents'; bateria = 'battery' }
$FOCUS_MINUTES = 25, 50   # durações do foco que o celular pode escolher (phone-settings.ps1); no PC vale a faixa abaixo
$FOCUS_RANGE = @{ min = 5; max = 120; standard = 25 }   # minutos do foco
$BREAK_RANGE = @{ min = 1; max = 30; standard = 5 }     # minutos da pausa
$script:notchSettings = $null

# Minutos do foco ou da pausa: número inteiro dentro da faixa; o resto (texto, fração, fora da faixa, ausente) vale $fallback
function ConvertTo-FocusMinutes($value, [hashtable]$range, [int]$fallback) {
    if (($value -is [int] -or $value -is [long]) -and $value -ge $range.min -and $value -le $range.max) { return [int]$value }
    $fallback
}

# Lê a seção (com padrões para o que faltar)
function Get-NotchSettings {
    $cfg = (Read-NoteConfig).notch
    $size = if ($cfg.tamanho -in $ZOOM.Keys) { [string]$cfg.tamanho } else { 'M' }
    $dock = ConvertTo-DockSettings $cfg.dock        # dock: abertos, reservar espaço, status, data e a barra do Windows no Modo Dock
    $notifMapRead = ConvertTo-NotificationMap (Get-ExtraProp $cfg.dock 'notificacoesMapa')   # mapa de notificações: só do host, sem mapa a chave nem existe
    if ($notifMapRead.Count) { $dock.notificacoesMapa = $notifMapRead }
    # Modo e variante; config de antes dos modos (sem modo) migra (settings-extra.ps1). Grava na próxima vez que a seção for salva
    $legacy = $null
    if ($null -eq (Get-ExtraProp $cfg 'modo')) {
        $legacy = Resolve-LegacyLayout $cfg
        $layout = $legacy.modo; $variants = $legacy.variante
        $hideNotch = [bool]$legacy.esconderBarra.notch
        $dock.esconderBarra = [bool]$legacy.esconderBarra.dock
    } else {
        $layout = ConvertTo-Layout $cfg.modo
        $variants = ConvertTo-Variants $cfg.variante
        $hideNotch = [bool](ConvertTo-ExtraBool $cfg.esconderBarra $HIDE_TASKBAR_DEFAULTS.notch)
    }
    $closed = [ordered]@{}
    foreach ($k in $CLOSED_ITEMS) {
        $v = $cfg.fechado.$k
        $closed[$k] = if ($null -eq $v) { $k -ne 'sistema' } else { [bool]$v }   # padrão: tudo ligado menos o sistema
    }
    $neko = ConvertTo-NekoSettings $cfg.neko   # antes do estilo: sem estilo, a migração usa o brilho geral do Neko
    $s = [ordered]@{
        tamanho  = $size
        modo     = $layout     # 'notch' (topo ou ilha), 'dock' (base da tela) ou 'ambos' (notch no topo e dock na base, duas janelas)
        variante = $variants   # em repouso: notch = 'neko' | 'faixa'; dock = 'neko' | 'completo'
        fino     = ConvertTo-ThinSetting (Get-ExtraProp $cfg 'fino')   # Modo fino: só a linha em repouso (padrão: desligado; só manual)
        fechado  = $closed
        som      = $(if ($null -eq $cfg.som) { $true } else { [bool]$cfg.som })   # som quando o Claude termina ou pede algo
        foco     = ConvertTo-FocusMinutes (Get-ExtraProp $cfg 'foco') $FOCUS_RANGE $FOCUS_RANGE.standard   # minutos do foco
        focoPausa = ConvertTo-FocusMinutes (Get-ExtraProp $cfg 'focoPausa') $BREAK_RANGE $BREAK_RANGE.standard   # minutos da pausa que vem depois
        silencio = [ordered]@{ focoWindows = ConvertTo-ExtraBool (Get-ExtraProp (Get-ExtraProp $cfg 'silencio') 'focoWindows') $true }   # o Foco do Windows silencia o notch (padrão ligado; quem decide é a interface)
        esconderBarra = $hideNotch   # Modo Notch: esconde a barra do Windows enquanto o notch está aberto (padrão: desligado; no Dock vale dock.esconderBarra)
        desktopClique = [bool]$cfg.desktopClique   # responder a pergunta do Claude Desktop clicando no app (padrão: desligado)
        reunioes = $(if ($null -eq $cfg.reunioes) { $true } else { [bool]$cfg.reunioes })   # aviso 10 e 2 min antes dos eventos da agenda
        filaAuto = $(if ($null -eq $cfg.filaAuto) { $true } else { [bool]$cfg.filaAuto })   # hook Stop pergunta se roda o próximo item da sessão
        usoAoVivo = $(if ($cfg.usoAoVivo -is [bool]) { [bool]$cfg.usoAoVivo } else { $true })   # o host pede o número do uso ao claude -p /usage sozinho (usage-refresh.ps1); valor inválido = ligado
        avisosUso = ConvertTo-UsageAlerts $cfg.avisosUso   # avisos do uso da IA: ligado e níveis (%)
        contasUso = ConvertTo-UsageAccounts (Get-ExtraProp $cfg 'contasUso')   # nomes que o Gustavo deu às contas do Claude (chave da conta -> nome)
        neko     = $neko                                   # brilho geral (antigo, só guardado) e, por humor: ligado, cor e brilho
        estilo   = ConvertTo-StyleSettings (Get-ExtraProp $cfg 'estilo') $neko   # fundo, borda e brilho do notch e do dock
        abrirPainel = ConvertTo-OpenPanel $cfg.abrirPainel # 'passar' (ao parar o mouse) ou 'clicar'
        dock     = $dock
        avisoTeclas = $(if ($null -eq $cfg.avisoTeclas) { $true } else { [bool]$cfg.avisoTeclas })   # aviso do notch nas teclas de volume e mudo (osd-keys.ps1)
        rodaVolume = ConvertTo-ExtraBool (Get-ExtraProp $cfg 'rodaVolume') $true   # roda do mouse em cima do notch muda o volume (device.ps1; padrão ligado)
        atalhoPedido = ConvertTo-ExtraBool (Get-ExtraProp $cfg 'atalhoPedido') $true   # Ctrl+Alt+Enter permite e Ctrl+Alt+Backspace nega o cartão do Claude (ask-keys.ps1; padrão ligado)
        cartaoPrint = ConvertTo-ExtraBool (Get-ExtraProp $cfg 'cartaoPrint') $true   # print novo vira cartão com Copiar caminho, Celular e Abrir (screenshots.ps1; padrão ligado)
        teclaWin = ConvertTo-WinKeySettings $cfg.teclaWin  # tecla Win: ligada (padrão: não) e quais atalhos
        microfone = ConvertTo-MicSettings (Get-ExtraProp $cfg 'microfone')   # atalho do mudo do microfone (mic.ps1; padrão: Ctrl+Alt+M)
        visual   = ConvertTo-VisualSettings (Get-ExtraProp $cfg 'visual')   # movimento, abas, cor de destaque e vidro fosco (Ajustes › Aparência › Estilo; padrão: automático, ícones, branco, vidro não)
        modulos  = ConvertTo-ModuleSettings $cfg.modulos   # partes do notch ligadas
        pacotes  = ConvertTo-PackSettings (Get-ExtraProp $cfg 'pacotes')   # para que o note serve: Jogos e Trabalho (Ajustes › Geral; padrão: os dois ligados)
        celular  = ConvertTo-PhoneSettings $cfg.celular    # ponte do celular (padrão: desligada)
        api      = ConvertTo-ApiSettings $cfg.api          # API local, comandos de fora (padrão: desligada)
        atalhos  = ConvertTo-ShortcutList (Get-ExtraProp $cfg 'atalhos')   # atalhos do celular: sequências de ações (shortcuts.ps1)
    }
    # controle: aba Controle editável (o que fica escondido e a ordem dos itens). Só existe fora do padrão: vazio a chave nem entra
    $control = ConvertTo-ControlLayout (Get-ExtraProp $cfg 'controle')
    if (Test-ControlLayoutSet $control) { $s.controle = $control }
    # itens: o que aparece no notch e no dock, e em que ordem (só existe fora do padrão: vazio a chave nem entra)
    $items = ConvertTo-SurfaceItems (Get-ExtraProp $cfg 'itens')
    if (Test-SurfaceItemsSet $items) { $s.itens = $items }
    # botoes: app que Config., Tarefas e Captura abrem (fora de controle: o "Padrão" do desenho não apaga). Só existe com escolha: vazio a chave nem entra
    $buttons = ConvertTo-ButtonApps (Get-ExtraProp $cfg 'botoes')
    if ($buttons.Count) { $s.botoes = $buttons }
    # posicao: centro x e topo em fração da tela (0 a 1: vale em qualquer monitor) e se é ilha flutuante; sem ela = centralizado no topo
    # Só vale no Modo Notch (o Dock vai sempre para o centro da base da tela escolhida)
    $p = $cfg.posicao
    if ($p -and $p.x -is [ValueType] -and $p.y -is [ValueType] -and [double]$p.x -le 1 -and [double]$p.y -le 1) {
        $s.posicao = [ordered]@{ x = [double]$p.x; y = [double]$p.y; flutuante = [bool]$p.flutuante }
    }
    Add-NotchScreens $s $cfg   # posição por tela (monitors.ps1)
    if ($legacy -and $legacy.tirarBarra) { Remove-BarPlaces $s }   # migrou para Dock: a posição "barra" não volta no Notch
    $s
}

# Manda para a interface (nomes em inglês do lado dela)
function Send-NotchSettings {
    $s = $script:notchSettings
    $c = $s.fechado
    $profileId = ''   # perfil ligado (profiles.ps1): volta no notchConfigSave, e o id de outro perfil recusa o salvamento
    if (Get-Command Get-ActiveProfileId -ErrorAction SilentlyContinue) { $profileId = [string](Get-ActiveProfileId) }
    Send-ToUi @{
        type    = 'notchConfig'
        profile = $profileId
        size    = $s.tamanho
        layout  = ConvertTo-UiLayout $s.modo   # 'notch' | 'dock' | 'both'
        variant = ConvertTo-UiVariants $s.variante
        thin    = ConvertTo-UiThin $s.fino
        closed  = $(
            $ui = @{}
            foreach ($k in $CLOSED_ITEMS) { $ui[$CLOSED_UI[$k]] = $c[$k] }
            $ui
        )
        sound        = [bool]$s.som
        focusMinutes = [int]$s.foco
        focusBreak   = ConvertTo-FocusMinutes $s.focoPausa $BREAK_RANGE $BREAK_RANGE.standard
        quiet        = @{ windowsFocus = ConvertTo-ExtraBool $s.silencio.focoWindows $true }
        hideTaskbar  = ConvertTo-UiHideTaskbar $s   # { notch; dock }: cada modo lembra a sua escolha
        desktopClick = [bool]$s.desktopClique
        meetingAlerts = [bool]$s.reunioes
        autoQueue    = [bool]$s.filaAuto
        usageAutoRefresh = $(if ($s.usoAoVivo -is [bool]) { [bool]$s.usoAoVivo } else { $true })
        usageAlerts  = ConvertTo-UiUsageAlerts $s.avisosUso
        usageAccounts = ConvertTo-UiUsageAccounts $s.contasUso
        neko         = ConvertTo-UiNeko $s.neko
        style        = ConvertTo-UiStyle $s.estilo
        openPanel    = ConvertTo-UiOpenPanel $s.abrirPainel
        dock         = ConvertTo-UiDock $s.dock
        keyOsd       = [bool]$s.avisoTeclas
        wheelVolume  = ConvertTo-ExtraBool $s.rodaVolume $true
        askKeys      = ConvertTo-ExtraBool $s.atalhoPedido $true
        screenshotCard = ConvertTo-ExtraBool $s.cartaoPrint $true
        winKey       = ConvertTo-UiWinKey $s.teclaWin
        mic          = ConvertTo-UiMic $s.microfone
        look         = ConvertTo-UiVisual $s.visual
        modules      = ConvertTo-UiModules $s.modulos
        packs        = ConvertTo-UiPacks $s.pacotes
        phone        = ConvertTo-UiPhone $s.celular
        api          = ConvertTo-UiApi $s.api
        shortcuts    = ConvertTo-UiShortcuts $s.atalhos
        control      = ConvertTo-UiControlLayout $s.controle   # sempre com order e hidden (vazios no padrão)
        buttonApps   = ConvertTo-UiButtonApps $s.botoes        # sempre um objeto: {} sem escolha
        surfaceItems = ConvertTo-UiSurfaceItems $s.itens       # sempre as quatro listas, com order e on (vazios no padrão)
    }
}

# Tamanho: zoom do WebView2 e janela proporcional (o painel aberto continua cabendo), no lugar salvo
function Set-NotchZoom([string]$size) {
    $z = $ZOOM[$size]
    if (-not $z) { $z = 1.0 }
    $script:zoomFactor = $z
    $win.Width = $WINDOW_W * $z
    $win.Height = $WINDOW_H * $z
    Restore-NotchPlace
    try { $wv.ZoomFactor = $z } catch { Write-NotchLog "Zoom: $_" }
}

# O item (id de lib/surface-items.ts) está ligado em alguma superfície que aparece agora? As leituras (CPU e RAM, bateria, status, FPS, bandeja) só rodam se alguém mostra
function Test-SurfaceItemOn([string]$id) { Test-SurfaceItemOnFor $script:notchSettings $id }

# Alguém usa a leitura da bateria? O chip da bateria, ou o relógio com segundos (que somem fora da tomada)
function Test-MiniPowerNeeded { (Test-SurfaceItemOn 'battery') -or ([bool]$script:notchSettings.fechado.segundos -and (Test-SurfaceItemOn 'time')) }

# Aplica tudo: zoom e o leitor de CPU/RAM para o notch fechado
function Use-NotchSettings {
    Set-NotchZoom $script:notchSettings.tamanho
    Sync-DockWindow   # 'ambos' cria a janela do dock; qualquer outro modo a destrói (dock-window.ps1)
    if (Test-SurfaceItemOn 'system') { [void][Notch2.Sys]::CpuPercent(); $miniSystemTimer.Start() } else { $miniSystemTimer.Stop() }
    # Bateria do notch fechado e dos segundos do relógio: liga o timer (a cada 30 s) e já manda a leitura; desligada, o timer para
    if (Test-MiniPowerNeeded) { $miniPowerTimer.Start(); if ($script:uiReady) { Send-MiniPower } } else { $miniPowerTimer.Stop() }
    Update-FpsNeed
    Sync-TaskbarHidden   # barra do Windows conforme a escolha do modo atual (trocar de modo aplica a do modo novo)
    if ($script:uiReady) { Sync-DockReserve }   # reserva só no Dock · Completo (dock.ps1); ao abrir, quem aplica é o Start-DockWatch do ready
    Sync-WinKey     # liga/desliga a captura da tecla Win conforme os Ajustes (winkey.ps1)
    Sync-KeyOsd     # liga/desliga o aviso das teclas de volume (osd-keys.ps1)
    if (Get-Command Sync-MicKey -ErrorAction SilentlyContinue) { Sync-MicKey }   # liga, troca ou solta o atalho do mudo do microfone (mic.ps1)
    if (Get-Command Sync-AskKeys -ErrorAction SilentlyContinue) { Sync-AskKeys }   # liga ou solta os atalhos do cartão do Claude conforme o ajuste (ask-keys.ps1)
    if (Get-Command Sync-Screenshots -ErrorAction SilentlyContinue) { Sync-Screenshots }   # liga ou solta o vigia dos prints conforme o ajuste (screenshots.ps1)
    Sync-Watchdog   # vigia que reabre o notch se cair com a barra escondida (maintenance.ps1)
    if (Get-Command Sync-NotchPacks -ErrorAction SilentlyContinue) { Sync-NotchPacks }   # pacote Jogos ou Trabalho que mudou (modules.ps1); antes dos módulos, que consultam a capacidade
    Sync-NotchModules   # liga e desliga os módulos que mudaram (modules.ps1)
    if (Get-Command Sync-Phone -ErrorAction SilentlyContinue) { Sync-Phone }   # liga e desliga a ponte do celular (phone.ps1)
    if (Get-Command Sync-UsageRefresh -ErrorAction SilentlyContinue) { Sync-UsageRefresh }   # "Consultar o uso sozinho" ligou ou desligou: reavalia e manda o estado (usage-refresh.ps1)
    Update-NotificationBadges   # "Notificações no selo" ligou ou desligou (notifications.ps1; sem o vigia ligado não faz nada)
    if ($script:uiReady) { Sync-TraySpy }   # "Menu dos apps da bandeja" ligou ou desligou (tray.ps1); ao abrir, quem liga é o ready
}

# Interface (en, no formato do notchConfigSave) -> seção notch (pt), só com valores conhecidos.
# $kept = os ajustes de agora: de lá vem o que a mensagem não traz
function ConvertFrom-UiNotchSettings($msg, $kept) {
    $closed = [ordered]@{}
    foreach ($k in $CLOSED_ITEMS) { $closed[$k] = [bool]$msg.closed.($CLOSED_UI[$k]) }
    $place = $kept.posicao   # a posição não vem da interface: mantém a salva
    $screenPlaces = $kept.telas; $screenKey = $kept.tela
    $keptNotifMap = $kept.dock.notificacoesMapa   # o mapa de notificações não vem da interface: mantém o salvo
    $control = ConvertFrom-UiControlLayout $msg   # sem o campo na mensagem: mantém o salvo
    if ($null -eq $control) { $control = ConvertTo-ControlLayout $kept.controle }
    $buttons = ConvertFrom-UiButtonApps $msg   # sem o campo na mensagem: mantém o salvo
    if ($null -eq $buttons) { $buttons = ConvertTo-ButtonApps $kept.botoes }
    $items = ConvertFrom-UiSurfaceItems $msg   # sem o campo na mensagem: mantém o salvo
    if ($null -eq $items) { $items = ConvertTo-SurfaceItems $kept.itens }
    $next = [ordered]@{
        tamanho  = $(if ([string]$msg.size -in $ZOOM.Keys) { [string]$msg.size } else { 'M' })
        modo     = ConvertFrom-UiLayout $msg
        variante = ConvertFrom-UiVariants $msg
        fino     = ConvertFrom-UiThin $msg
        fechado  = $closed
        som      = [bool]$msg.sound
        foco     = ConvertTo-FocusMinutes $msg.focusMinutes $FOCUS_RANGE (ConvertTo-FocusMinutes $kept.foco $FOCUS_RANGE $FOCUS_RANGE.standard)   # sem o campo na mensagem: mantém o salvo (os dois de baixo também)
        focoPausa = ConvertTo-FocusMinutes $msg.focusBreak $BREAK_RANGE (ConvertTo-FocusMinutes $kept.focoPausa $BREAK_RANGE $BREAK_RANGE.standard)
        silencio = [ordered]@{ focoWindows = ConvertTo-ExtraBool $msg.quiet.windowsFocus (ConvertTo-ExtraBool $kept.silencio.focoWindows $true) }
        esconderBarra = ConvertFrom-UiHideTaskbar $msg   # Modo Notch (o do Dock vai em dock.esconderBarra)
        desktopClique = [bool]$msg.desktopClick
        reunioes = [bool]$msg.meetingAlerts
        filaAuto = [bool]$msg.autoQueue
        usoAoVivo = $(if ($msg.usageAutoRefresh -is [bool]) { [bool]$msg.usageAutoRefresh } elseif ($kept.usoAoVivo -is [bool]) { [bool]$kept.usoAoVivo } else { $true })   # sem o campo na mensagem: mantém o salvo
        avisosUso = ConvertFrom-UiUsageAlerts $msg
        contasUso = $(if ($null -ne ($ua = ConvertFrom-UiUsageAccounts $msg)) { $ua } else { ConvertTo-UsageAccounts $kept.contasUso })   # sem o campo na mensagem: mantém o salvo
        neko     = ConvertFrom-UiNeko $msg
        estilo   = ConvertFrom-UiStyle $msg $kept.estilo   # sem style na mensagem: mantém o salvo
        abrirPainel = ConvertFrom-UiOpenPanel $msg
        dock     = ConvertFrom-UiDock $msg $kept.dock   # esconder sozinho e ícones que crescem sem o campo: mantém o salvo
        avisoTeclas = $(if ($null -eq $msg.keyOsd) { $true } else { [bool]$msg.keyOsd })
        rodaVolume = ConvertTo-ExtraBool $msg.wheelVolume (ConvertTo-ExtraBool $kept.rodaVolume $true)   # sem o campo na mensagem: mantém o salvo
        atalhoPedido = ConvertTo-ExtraBool $msg.askKeys (ConvertTo-ExtraBool $kept.atalhoPedido $true)   # sem o campo na mensagem: mantém o salvo
        cartaoPrint = ConvertTo-ExtraBool $msg.screenshotCard (ConvertTo-ExtraBool $kept.cartaoPrint $true)   # sem o campo na mensagem: mantém o salvo
        teclaWin = ConvertFrom-UiWinKey $msg
        microfone = $(if (Test-UiMic $msg) { ConvertFrom-UiMic $msg } else { ConvertTo-MicSettings $kept.microfone })   # sem o campo na mensagem: mantém o salvo
        visual   = $(if (Test-UiVisual $msg) { ConvertFrom-UiVisual $msg } else { ConvertTo-VisualSettings $kept.visual })   # sem look na mensagem: mantém o salvo
        modulos  = ConvertFrom-UiModules $msg
        pacotes  = ConvertFrom-UiPacks $msg $kept.pacotes   # sem o campo na mensagem: mantém o salvo
        celular  = ConvertFrom-UiPhone $msg
        api      = ConvertFrom-UiApi $msg
        atalhos  = $(if (Test-UiShortcuts $msg) { ConvertFrom-UiShortcuts $msg } else { ConvertTo-ShortcutList $kept.atalhos })   # sem o campo na mensagem: mantém os salvos
    }
    if ($place) { $next.posicao = $place }
    if (Test-ControlLayoutSet $control) { $next.controle = $control }   # vazio (o "Padrão") não grava: a chave some do config.json
    if ($buttons.Count) { $next.botoes = $buttons }   # vazio não grava `botoes`
    if (Test-SurfaceItemsSet $items) { $next.itens = $items }   # vazio (o "Padrão") não grava: a chave some do config.json
    if ($keptNotifMap -and $keptNotifMap.Count) { $next.dock.notificacoesMapa = $keptNotifMap }
    if ($screenPlaces) { $next.telas = $screenPlaces }
    if ($screenKey) { $next.tela = $screenKey }
    $next
}

# Salva o que veio da interface. Mensagem de outro perfil (a interface mandou antes de saber da troca): não grava e manda os ajustes de novo
function Save-NotchSettings($msg) {
    if ((Get-Command Test-ProfileStale -ErrorAction SilentlyContinue) -and (Test-ProfileStale $msg)) { Send-NotchSettings; return }
    $next = ConvertFrom-UiNotchSettings $msg $script:notchSettings
    # Pacote Jogos: com o modo-jogo.ps1 ou o modo-normal.ps1 rodando ele não desliga (a chave volta na tela; é só tentar de novo quando terminar)
    $hadGames = (ConvertTo-PackSettings $script:notchSettings.pacotes).jogos
    if ($hadGames -and -not $next.pacotes.jogos -and (Test-Running $script:gameProc)) {
        $next.pacotes.jogos = $true
        Write-NotchLog 'Pacote Jogos: Modo Jogo mudando agora, continua ligado'
    }
    $script:dockFellBack = $false   # salvou pelos Ajustes: vale o modo que a interface mandou
    $script:notchSettings = $next
    Complete-NotchSettingsSave
}

# Fim de todo salvamento (o da interface do PC e o do celular, phone-settings.ps1): grava o config.json, aplica, manda a interface e reavalia a fila
# $Extra: outras seções do config.json para gravar junto (troca de perfil, profiles.ps1)
function Complete-NotchSettingsSave([System.Collections.IDictionary]$Extra = $null) {
    if ($Extra) { Save-NotchSection -Extra $Extra } else { Save-NotchSection }
    Use-NotchSettings
    Send-NotchSettings
    Update-QueueDispatch   # oferecer a fila ligou/desligou
    if (Get-Command Sync-ProfilesChanged -ErrorAction SilentlyContinue) { Sync-ProfilesChanged }   # o perfil ligado passou a "mudado" ou voltou (profiles.ps1)
}
