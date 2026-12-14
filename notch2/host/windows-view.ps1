# ---------- VISÃO DE TAREFAS DO NOTCH ----------
# Win+Tab (e o botão "Visão de tarefas" do dock) abrem no notch uma grade com as janelas abertas: miniatura ao vivo, ícone, título, busca e fechar.
# - A lista vem do mesmo lugar do dock (Get-DockWindowList, Alt+Tab do Windows, mais recente primeiro); nome e ícone do app saem do .exe (ou do AUMID, nos apps da Store).
# - Só observa enquanto a visão está aberta (a interface manda windowsWatch on/off): usa os avisos do shell do dock (Receive-DockEvent) e, sem eles, confere de 2 em 2 s.
# - Bloqueada com anti-cheat aberto, no Modo Jogo e com app em tela cheia (a lista abre um handle limitado em cada processo): responde available = false e o motivo.
# - Privacidade: o título da janela só vai para a tela (nunca para o log); o log diz só quantas janelas há. Nenhum pixel passa pelo host (miniatura do DWM, dock-thumbs.ps1).
# - No fim do arquivo: o Alt+Tab do notch (faixa de janelas, opção teclaWin.altTab), que usa a mesma lista.
# Mensagens da interface:   windowsWatch { on }                    liga e desliga a observação
#                           windowThumbs { items: { id, x, y, w, h }[] }   caixas das miniaturas em px de CSS (máx. 8; [] tira todas) -> Set-DockThumbs -Source windows
#                           windowAction { id, action: 'focus' | 'close' | 'minimize' }   só vale com id da última lista
# Mensagens para a interface: windowsView { items: [{ id, title, app, icon, minimized, screen }], available, reason? }   (reason: 'anticheat' | 'game' | 'fullscreen')
#                             windowThumbsShown { ids }            (dock-thumbs.ps1)
# Usa:   Get-DockWindowList, Set-DockWindowFocus, Close-DockWindow, Set-DockWindowMinimized, Test-DockFrameHost, Test-DockOwnFlash (dock.ps1), Get-ExeName, Get-AppIconKey (apps.ps1),
#        Test-WinKeyAnticheat (winkey.ps1), Set-KeyboardMode, Send-ToUi, Write-NotchLog, $script:gameOn, $script:fullscreen, tipo Notch2.Monitors.Displays (monitors.cs)
# Expõe: Test-WindowsViewAvailable, Get-WindowsViewBlock, ConvertTo-WindowsViewItems, Set-WindowsWatch, Invoke-WindowAction, Update-WindowsView, $script:windowsViewOn, $script:windowViewIds

$WINDOWS_VIEW_MAX     = 48                                   # janelas na lista (a interface mostra 8 por página)
$WINDOWS_VIEW_TITLE   = 120                                  # caracteres do título que vão para a interface
$WINDOWS_VIEW_ACTIONS = 'focus', 'minimize', 'close'
$WINDOWS_VIEW_DEBOUNCE_MS = 200                              # junta rajadas de avisos do shell numa leitura só

$script:windowsViewOn  = $false   # visão aberta: observando as janelas
$script:windowViewIds  = @{}      # id das janelas da última lista (só elas recebem ação ou miniatura)
$script:windowViewSig  = ''       # assinatura da última lista mandada

# A visão de tarefas existe nesta máquina? (lista de janelas e identidade dos apps compilados)
function Test-WindowsViewAvailable {
    [bool]('Notch2.Apps.Windows' -as [type]) -and [bool]('Notch2.Dock.Identity' -as [type])
}

# Por que a visão não pode abrir agora: 'anticheat' | 'game' | 'fullscreen' | $null (função pura)
function Get-WindowsViewBlock([bool]$anticheat, [bool]$game, [bool]$fullscreen) {
    if ($anticheat) { return 'anticheat' }
    if ($game) { return 'game' }
    if ($fullscreen) { return 'fullscreen' }
    $null
}

# "Tela N" da janela, só com 2 ou mais telas (função pura).
#   $monitor: handle da tela da janela; $handles: handles das telas na ordem da esquerda para a direita
function Get-WindowScreenLabel([long]$monitor, $handles) {
    $list = @($handles)
    if ($list.Count -lt 2) { return $null }
    for ($i = 0; $i -lt $list.Count; $i++) { if ([long]$list[$i] -eq $monitor) { return "Tela $($i + 1)" } }
    $null
}

# Janelas do Dock (Get-DockWindowList) -> itens da visão, na mesma ordem (a mais recente primeiro) (função quase pura: só pede nome e ícone)
#   $wins: @{ id; title; exe; path; aumid; minimized } | $monitors: id da janela -> handle da tela (ou vazio) | $handles: handles das telas | $max: limite
function ConvertTo-WindowsViewItems($wins, $monitors, $handles, [int]$max) {
    $out = New-Object System.Collections.Generic.List[object]
    foreach ($w in @($wins)) {
        if ($out.Count -ge $max) { break }
        $frame = Test-DockFrameHost ([string]$w.exe)
        $title = [string]$w.title
        $app = ''
        $icon = $null
        if ($frame) {
            $app = $title   # app da Store: o ApplicationFrameHost não diz qual é; o AUMID dá o ícone
            if ($w.aumid) { $icon = Get-AppIconKey "shell:AppsFolder\$($w.aumid)" }
        } elseif ($w.path) {
            $app = Get-ExeName ([string]$w.path)
            $icon = Get-AppIconKey ([string]$w.path)
        }
        if (-not $app) { $app = $title }
        if ($title.Length -gt $WINDOWS_VIEW_TITLE) { $title = $title.Substring(0, $WINDOWS_VIEW_TITLE) }
        if ($app.Length -gt $WINDOWS_VIEW_TITLE) { $app = $app.Substring(0, $WINDOWS_VIEW_TITLE) }
        $screen = $null
        if ($monitors -and $monitors.ContainsKey([string]$w.id)) { $screen = Get-WindowScreenLabel ([long]$monitors[[string]$w.id]) $handles }
        $out.Add(@{ id = [string]$w.id; title = $title; app = [string]$app; icon = $icon; minimized = [bool]$w.minimized; screen = $screen })
    }
    $out.ToArray()
}

# Tela de cada janela (id -> handle) e os handles das telas, da esquerda para a direita; sem o tipo, nada (sem etiqueta de tela)
function Get-WindowsViewScreens($wins) {
    $monitors = @{}
    $handles = @()
    try {
        $handles = @([Notch2.Monitors.Displays]::List() | ForEach-Object { [long]$_.Handle })
        if ($handles.Count -ge 2) { foreach ($w in @($wins)) { $monitors[[string]$w.id] = [Notch2.Monitors.Displays]::OfWindow([IntPtr][long]$w.id) } }
    } catch { $handles = @() }
    @{ monitors = $monitors; handles = $handles }
}

# Motivo de bloqueio agora ($null = pode listar)
function Get-WindowsViewBlockNow {
    Get-WindowsViewBlock ([bool](Test-WinKeyAnticheat)) ([bool]$script:gameOn) ([bool]$script:fullscreen)
}

# Lê as janelas e manda a lista à interface (só quando muda; -Force manda de novo)
function Update-WindowsView([switch]$Force) {
    if (-not $script:windowsViewOn) { return }
    try {
        $block = Get-WindowsViewBlockNow
        if ($block) {
            $script:windowViewIds = @{}
            $sig = "blocked|$block"
            if (-not $Force -and $sig -eq $script:windowViewSig) { return }
            $script:windowViewSig = $sig
            Send-ToUi @{ type = 'windowsView'; items = @(); available = $false; reason = $block }
            return
        }
        $wins = @(Get-DockWindowList)
        $screens = Get-WindowsViewScreens $wins
        $items = @(ConvertTo-WindowsViewItems $wins $screens.monitors $screens.handles $WINDOWS_VIEW_MAX)
        $script:windowViewIds = @{}
        foreach ($it in $items) { $script:windowViewIds[$it.id] = $true }
        $sig = (@($items | ForEach-Object { "$($_.id),$($_.title),$($_.minimized),$($_.screen)" }) -join "`n")
        if (-not $Force -and $sig -eq $script:windowViewSig) { return }
        $script:windowViewSig = $sig
        Send-ToUi @{ type = 'windowsView'; items = $items; available = $true }
    } catch { Write-NotchLog "Janelas: $_" }
}

# Junta rajadas de avisos do shell numa leitura só
$windowsViewDebounce = New-Object System.Windows.Threading.DispatcherTimer
$windowsViewDebounce.Interval = [TimeSpan]::FromMilliseconds($WINDOWS_VIEW_DEBOUNCE_MS)
$windowsViewDebounce.Add_Tick({ $windowsViewDebounce.Stop(); Update-WindowsView })

# Sem os avisos do shell, confere de 2 em 2 s enquanto a visão está aberta
$windowsViewFallback = New-Object System.Windows.Threading.DispatcherTimer
$windowsViewFallback.Interval = [TimeSpan]::FromSeconds(2)
$windowsViewFallback.Add_Tick({ Update-WindowsView })

# Um aviso do shell chegou (dock.ps1, Receive-DockEvent): relê a lista em instantes
function Request-WindowsView {
    if (-not $script:windowsViewOn) { return }
    $windowsViewDebounce.Stop(); $windowsViewDebounce.Start()
}

# Liga ou desliga a observação (a interface manda windowsWatch conforme a visão está aberta)
function Set-WindowsWatch([bool]$on) {
    if (-not $on) {
        $script:windowsViewOn = $false
        $windowsViewDebounce.Stop(); $windowsViewFallback.Stop()
        $script:windowViewIds = @{}
        $script:windowViewSig = ''
        Clear-DockThumbs   # o DWM não recorta pela região: nenhuma miniatura fica solta
        if (Get-Command Sync-DockShellEvents -ErrorAction SilentlyContinue) { Sync-DockShellEvents }
        return
    }
    if (-not (Test-WindowsViewAvailable)) { Send-ToUi @{ type = 'windowsView'; items = @(); available = $false }; return }
    $script:windowsViewOn = $true
    $script:windowViewSig = ''
    if (Get-Command Sync-DockShellEvents -ErrorAction SilentlyContinue) { Sync-DockShellEvents }
    if (-not $script:dockEvents) { $windowsViewFallback.Start() }
    Clear-DockThumbs   # a visão assume o desenho das miniaturas (um registro só)
    Update-WindowsView -Force
    Write-NotchLog "Janelas: visão aberta ($($script:windowViewIds.Count))"
}

# Ação sobre uma janela da última lista: traz à frente, minimiza ou pede para fechar (WM_CLOSE: o app pode perguntar "Salvar?")
function Invoke-WindowAction($msg) {
    $id = [string]$msg.id
    $action = [string]$msg.action
    if (-not $script:windowViewIds.ContainsKey($id) -or $action -notin $WINDOWS_VIEW_ACTIONS -or $id -notmatch '^\d{1,20}$') { return }
    if ($action -eq 'focus') { Clear-DockThumbs }   # a janela vai para a frente e o notch some: a miniatura não pode ficar
    Set-KeyboardMode $false -NoRestore
    switch ($action) {
        'focus'    { Set-DockWindowFocus ([long]$id) }
        'minimize' { Set-DockWindowMinimized ([long]$id) }
        'close'    { Close-DockWindow ([long]$id) }
    }
    Request-WindowsView
}

# ---------- ALT+TAB DO NOTCH ----------
# Com a opção teclaWin.altTab ligada, o gancho de teclado (winkey.cs) engole o Alt+Tab e avisa o host (ações 21..26, Receive-AltTab):
#   21/22 primeiro Tab (22 = com Shift)  23/24 próximo/anterior (Tab, Shift+Tab, setas)  25 Esc  26 soltou o Alt (troca para a janela escolhida)
# - O HOST manda na lista e no índice (a interface só desenha): lê as janelas ao primeiro Tab, começa no índice 1 (a janela anterior; com Shift, a última)
#   e anda com volta. Soltar o Alt traz a janela do índice por Set-DockWindowFocus; não depende da interface (toque rápido troca sem mostrar nada).
# - A interface desenha a faixa só depois de 120 ms com o Alt apertado e responde altTabAck na hora; sem resposta em 1 s o Alt+Tab volta ao
#   Windows (AltPassthrough) até a interface voltar a responder. Sem o Alt solto em 15 s, a faixa fecha sozinha.
# - Bloqueado como a visão de tarefas (anti-cheat aberto, Modo Jogo, tela cheia): o gancho já fica solto nesses casos; se o bloqueio chegar entre o Alt+Tab e a
#   vigia, o Tab engolido é devolvido ao Windows (ReplayAltTab).
# - Privacidade: o título da janela só vai para a tela; o log nunca recebe tecla nem título (só "Alt+Tab: captura ligada|solta (<motivo>)", em winkey.ps1).
# Mensagens da interface:   altTabAck {}                   a interface recebeu a faixa
#                           altTabPick { index }           clique num cartão: troca para esse
# Mensagens para a interface: altTab { open: true, items: [mesmo formato de windowsView], index }   abre (lista e índice do host)
#                             altTab { index }                                                      mudou a seleção
#                             altTab { open: false }                                                fechou (trocou, cancelou, 15 s ou sem gancho)
# Usa:   Get-DockWindowList, Set-DockWindowFocus (dock.ps1), Set-KeyboardMode, Clear-DockThumbs (dock-thumbs.ps1), Get-WindowsViewBlockNow, Get-WindowsViewScreens,
#        ConvertTo-WindowsViewItems (acima), Sync-WinKey, $script:winKeyHook (winkey.ps1), Send-ToUi, Write-NotchLog, tipo Notch2.WinKey.Hook (winkey.cs)
#        As miniaturas da faixa usam o mesmo desenho da visão (fonte 'windows', ids de $script:altTabIds): ver Set-DockThumbs em dock-thumbs.ps1
# Expõe: Receive-AltTab, Stop-AltTab, Reset-AltTab, Receive-AltTabAck, Receive-AltTabPick, $script:altTabOn, $script:altTabIds

$ALTTAB_MAX    = 20      # janelas na faixa (a interface mostra 7 por vez e anda a janela de 7 junto com a seleção)
$ALTTAB_ACK_MS = 1000    # prazo para a interface confirmar a faixa
$ALTTAB_HOLD_S = 15      # com o Alt apertado por mais que isto a faixa fecha sozinha

$script:altTabOn      = $false   # sessão do Alt+Tab ativa (a faixa pode estar na tela)
$script:altTabItems   = @()      # itens da sessão (mesmo formato de windowsView)
$script:altTabIds     = @{}      # ids da sessão (só eles recebem miniatura)
$script:altTabIndex   = 0
$script:altTabWaiting = $false   # faixa enviada, esperando o altTabAck
$script:altTabNoAck   = $false   # a interface não respondeu: o Alt+Tab fica com o Windows

# Prazo do altTabAck: sem resposta, o Alt+Tab volta ao Windows
$altTabAckTimer = New-Object System.Windows.Threading.DispatcherTimer
$altTabAckTimer.Interval = [TimeSpan]::FromMilliseconds($ALTTAB_ACK_MS)
$altTabAckTimer.Add_Tick({ $altTabAckTimer.Stop(); if ($script:altTabWaiting) { Set-AltTabNoAck } })

# Alt apertado há mais de 15 s: fecha a faixa (o gancho para de engolir Tab e setas; ao soltar o Alt, só cancela o menu do app)
$altTabHoldTimer = New-Object System.Windows.Threading.DispatcherTimer
$altTabHoldTimer.Interval = [TimeSpan]::FromSeconds($ALTTAB_HOLD_S)
$altTabHoldTimer.Add_Tick({
    $altTabHoldTimer.Stop()
    if (-not $script:altTabOn) { return }
    Write-NotchLog "Alt+Tab: faixa fechada ($ALTTAB_HOLD_S s sem soltar o Alt)"
    if ($script:winKeyHook) { $script:winKeyHook.Decider.AbortAlt() }
    Stop-AltTab
})

# Índice em que a faixa começa (função pura): como no Windows, a janela anterior (índice 1); com Shift, a última. Com menos de 2 janelas, 0
function Get-AltTabStartIndex([int]$count, [bool]$reverse) {
    if ($count -lt 2) { return 0 }
    if ($reverse) { return ($count - 1) }
    1
}

# Índice depois de andar $delta janelas, com volta do último para o primeiro e vice-versa (função pura)
function Step-AltTabIndex([int]$index, [int]$count, [int]$delta) {
    if ($count -le 0) { return 0 }
    ((($index + $delta) % $count) + $count) % $count
}

# Não dá para mostrar a faixa agora (anti-cheat, Modo Jogo ou tela cheia chegaram antes da vigia): devolve o Tab engolido ao Windows e solta o gancho do Alt+Tab
function Resume-AltTabToWindows {
    try { [void][Notch2.WinKey.Hook]::ReplayAltTab() } catch { Write-NotchLog 'Alt+Tab: não deu para devolver o Tab ao Windows' }
    if ($script:winKeyHook) { $script:winKeyHook.Decider.AbortAlt() }
    Sync-WinKey
}

# Abre a faixa: lê as janelas (a mais recente primeiro), escolhe o índice inicial e manda à interface
function Start-AltTab([bool]$reverse) {
    if ($script:altTabOn) { Step-AltTab $(if ($reverse) { -1 } else { 1 }); return }
    if (-not (Test-WindowsViewAvailable) -or (Get-WindowsViewBlockNow)) { Resume-AltTabToWindows; return }
    $items = @()
    try {
        $wins = @(Get-DockWindowList)
        $screens = Get-WindowsViewScreens $wins
        $items = @(ConvertTo-WindowsViewItems $wins $screens.monitors $screens.handles $ALTTAB_MAX)
    } catch { Write-NotchLog "Alt+Tab (listar): $_"; Resume-AltTabToWindows; return }
    if ($items.Count -eq 0) { return }
    $script:altTabItems = $items
    $script:altTabIds = @{}
    foreach ($it in $items) { $script:altTabIds[$it.id] = $true }
    $script:altTabIndex = Get-AltTabStartIndex $items.Count $reverse
    $script:altTabOn = $true
    Clear-DockThumbs   # o desenho das miniaturas tem um registro só: a faixa assume
    $script:altTabWaiting = $true
    $altTabAckTimer.Stop(); $altTabAckTimer.Start()
    $altTabHoldTimer.Stop(); $altTabHoldTimer.Start()
    Send-ToUi @{ type = 'altTab'; open = $true; items = $items; index = $script:altTabIndex }
}

# Anda a seleção (Tab, Shift+Tab, setas) e avisa só o índice
function Step-AltTab([int]$delta) {
    if (-not $script:altTabOn) { return }
    $script:altTabIndex = Step-AltTabIndex $script:altTabIndex $script:altTabItems.Count $delta
    Send-ToUi @{ type = 'altTab'; index = $script:altTabIndex }
}

# Fecha a faixa; com -Commit traz à frente a janela escolhida (o Alt já foi solto, então o FocusWindow injeta o próprio Alt, caminho que já funciona)
function Stop-AltTab([switch]$Commit) {
    $altTabAckTimer.Stop(); $altTabHoldTimer.Stop()
    $script:altTabWaiting = $false
    if (-not $script:altTabOn) { return }
    $id = $null
    $items = @($script:altTabItems)
    if ($script:altTabIndex -ge 0 -and $script:altTabIndex -lt $items.Count) { $id = [string]$items[$script:altTabIndex].id }
    $script:altTabOn = $false
    $script:altTabItems = @()
    $script:altTabIds = @{}
    Clear-DockThumbs   # a janela vai para a frente e a faixa some: a miniatura não pode ficar
    Send-ToUi @{ type = 'altTab'; open = $false }
    if ($Commit -and $id -and $id -match '^\d{1,20}$') {
        Set-KeyboardMode $false -NoRestore
        Set-DockWindowFocus ([long]$id)
    }
}

# A interface não confirmou a faixa em 1 s: o Alt+Tab passa a ser o do Windows até ela voltar a responder
function Set-AltTabNoAck {
    $script:altTabWaiting = $false
    $script:altTabNoAck = $true
    if ($script:winKeyHook) { $script:winKeyHook.Decider.AltPassthrough = $true; $script:winKeyHook.Decider.AbortAlt() }
    Stop-AltTab
    Write-NotchLog 'Alt+Tab: a interface não respondeu; o Alt+Tab fica com o Windows até ela voltar'
}

# A interface recebeu a faixa (altTabAck): encerra a espera; resposta atrasada também conta como "voltou a responder"
function Receive-AltTabAck {
    $script:altTabWaiting = $false
    $altTabAckTimer.Stop()
    if ($script:altTabNoAck) {
        $script:altTabNoAck = $false
        if ($script:winKeyHook) { $script:winKeyHook.Decider.AltPassthrough = $false }
        Write-NotchLog 'Alt+Tab: a interface voltou a responder'
    }
}

# Clique num cartão da faixa (altTabPick): troca para essa janela. Só vale com a faixa aberta e índice da lista
function Receive-AltTabPick($msg) {
    if (-not $script:altTabOn) { return }
    $n = 0
    if (-not [int]::TryParse([string]$msg.index, [ref]$n) -or $n -lt 0 -or $n -ge @($script:altTabItems).Count) { return }
    $script:altTabIndex = $n
    if ($script:winKeyHook) { $script:winKeyHook.Decider.AbortAlt() }   # o Alt pode continuar apertado: o gancho deixa o Tab passar
    Stop-AltTab -Commit
}

# O gancho viu uma ação do Alt+Tab (21..26): ver o cabeçalho
function Receive-AltTab([int]$code) {
    try {
        switch ($code) {
            21 { Start-AltTab $false }
            22 { Start-AltTab $true }
            23 { if ($script:altTabOn) { Step-AltTab 1 } else { Start-AltTab $false } }
            24 { if ($script:altTabOn) { Step-AltTab -1 } else { Start-AltTab $true } }
            25 { Stop-AltTab }
            26 { Stop-AltTab -Commit }
        }
    } catch { Write-NotchLog "Alt+Tab: $_" }
}

# Esquece tudo (interface recarregou, gancho solto ou notch fechando): fecha a faixa e acaba a espera da interface
function Reset-AltTab {
    Stop-AltTab
    $script:altTabNoAck = $false
    if ($script:winKeyHook) { $script:winKeyHook.Decider.AltPassthrough = $false }
}
