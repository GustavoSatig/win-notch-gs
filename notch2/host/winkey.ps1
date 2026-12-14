# ---------- TECLA WIN ----------
# O notch abre partes de si (Apps, Avisos, Note, Segundo plano) quando a Win é tocada, no lugar do Menu Iniciar do Windows.
# - Gancho de teclado (winkey.cs): decide em microssegundos; só a ação (abrir a parte) chega aqui, pelo Dispatcher.
# - Win sozinha abre Apps; Win+S Apps, Win+N Avisos, Win+A aba Note, Win+B Apps › Segundo plano (os que estiverem ligados). Win+outra tecla é do Windows.
# - Win+1..9 (opção "numeros", só no Modo Dock e só com a vaga à vista) abrem o app N do dock, na ordem em que aparece. A interface conta as vagas
#   à vista (mensagem dockSlots) e o gancho só engole o dígito se essa vaga existe; senão o dígito passa para o Windows.
# - Win+Tab (opção "tarefas", com a capacidade windowsView) abre a visão de tarefas do próprio notch (windows-view.ps1), na hora do Tab.
# - Alt+Tab do notch (opção "altTab", desligada por padrão, com a capacidade windowsView): o mesmo gancho acompanha o Alt; o primeiro Tab abre a faixa de janelas
#   (windows-view.ps1, ações 21..26 do gancho). Pode ficar ligado mesmo com a tecla Win desligada: então só o Alt+Tab é mapeado.
# - Só fica ligado com: tecla ligada nos Ajustes (ou o Alt+Tab ligado), interface pronta, fora do Modo Jogo e da tela cheia e (se a opção estiver ligada) sem anti-cheat aberto.
#   O Alt+Tab do notch pausa SEMPRE com anti-cheat aberto (não depende da opção "pausar"): no jogo em janela o Alt+Tab tem de ser o do Windows.
# - Sem resposta da interface (shellAck) em 1 s: a Win passa a abrir o Iniciar do Windows (Passthrough) até a interface responder.
#   Idem para o Alt+Tab (altTabAck em 1 s): ele passa a ser o do Windows até a interface responder (AltPassthrough; a Win não é afetada).
# - Privacidade: nenhuma tecla vai para log, arquivo ou interface. O log só diz "Alt+Tab: captura ligada" ou "Alt+Tab: captura solta (<motivo>)".
# Config: seção notch › teclaWin (ligado, pesquisar, avisos, controles, bandeja, numeros, tarefas, altTab, pausarAnticheat); lida em Get-NotchSettings.
# Estado mandado à interface: { type = 'winKeyState'; state = 'off'|'on'|'paused'|'error'; reason = 'game'|'fullscreen'|'anticheat'|'noUi'|$null }
# Pedido de abrir uma parte: { type = 'shellOpen'; part = 'apps'|'notices'|'device'|'tray'|'windows' } ou { type = 'shellOpen'; part = 'slot'; index = 1..9 }; a interface responde com shellAck (Receive-ShellAck)
# Usa: $DATA, $win, $ANTICHEATS, $script:gameOn, $script:fullscreen, $script:notchSettings, Send-ToUi, Write-NotchLog
if ($script:csBundled -notcontains 'winkey.cs') { try { Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'winkey.cs'))) } catch { Write-NotchLog "Tecla Win (compilar): $_" } }

$WINKEY_BYPASS      = 'mstsc', 'msrdc', 'vmconnect', 'vmware', 'vmware-vmx', 'VirtualBoxVM', 'parsecd', 'moonlight'   # programas em que a Win passa direto
$WINKEY_TEST_FLAG   = Join-Path $DATA 'tecla-win-teste.ativo'   # existe ao ligar o gancho: aceita teclas de teste (nunca existe no uso normal)
$WINKEY_ACK_MS      = 1000     # tempo para a interface confirmar o pedido de abrir
$WINKEY_PARTS       = @{ 1 = 'apps'; 2 = 'notices'; 3 = 'device'; 4 = 'tray'; 5 = 'windows' }   # ação do gancho -> parte do notch
$WINKEY_SLOT_BASE   = 10       # ação do gancho 11..19 = Win+1..9 (vaga 1..9 do dock); igual a Decider.SLOT_BASE
$WINKEY_ALT_FIRST   = 21       # ações do gancho 21..26 = Alt+Tab do notch (windows-view.ps1, Receive-AltTab); iguais a Decider.ACTION_ALT_*
$WINKEY_ALT_LAST    = 26

$script:uiReady        = $false   # a interface já mandou 'ready' (sem ela não dá para abrir nada: a captura fica pausada)
$script:winKeyHook     = $null    # Notch2.WinKey.Hook
$script:winKeyNoAck    = $false   # o último pedido ficou sem resposta (Passthrough ligado)
$script:winKeyWaiting  = $false   # pedido enviado, esperando o shellAck
$script:winKeyCur      = @{ state = 'off'; reason = $null }   # estado atual
$script:winKeySent     = $null    # o que a interface já sabe ("state|reason")
$script:winKeySlots    = 0        # vagas do dock à vista (a interface conta; 0 = dock fora da tela)
$script:altTabCapture  = 'off'    # estado do Alt+Tab do notch para o log: 'on' ou 'off'/'game'/'fullscreen'/'anticheat'/'noUi'/'error' (só as mudanças de/para 'on' vão ao log)

# Espera pelo shellAck: sem resposta, a Win volta para o Windows
$script:winKeyAckTimer = New-Object System.Windows.Threading.DispatcherTimer
$script:winKeyAckTimer.Interval = [TimeSpan]::FromMilliseconds($WINKEY_ACK_MS)
$script:winKeyAckTimer.Add_Tick({
    $script:winKeyAckTimer.Stop()
    if ($script:winKeyWaiting) { Set-WinKeyNoAck }
})

# A interface não respondeu ao pedido: a Win passa a abrir o Iniciar do Windows até ela voltar
function Set-WinKeyNoAck {
    $script:winKeyWaiting = $false
    $script:winKeyNoAck = $true
    if ($script:winKeyHook) { $script:winKeyHook.Decider.Passthrough = $true }
    Write-NotchLog 'Tecla Win: a interface não respondeu; a Win abre o Iniciar do Windows até ela voltar'
    Sync-WinKey
}

# Algum anti-cheat aberto? (mesma lista do FPS). Quem confere é a vigia em C# (StateWatch, a cada 5 s, sem acordar o PowerShell):
# ela chama Update-ScreenState só quando muda, e ali o Sync-WinKey lê este valor
function Test-WinKeyAnticheat {
    if ($script:stateWatch) { return [bool]$script:stateWatch.AnticheatOn }
    [bool](Get-Process -Name $ANTICHEATS -ErrorAction SilentlyContinue)
}

# Cria o gancho de teclado (separado para os testes trocarem por um falso)
function New-WinKeyHook {
    New-Object Notch2.WinKey.Hook($win.Dispatcher, [Action[int]]{ param($code) Receive-WinKey $code })
}

# O Alt+Tab do notch está ligado nos Ajustes e existe neste host? (precisa da lista de janelas da visão de tarefas)
function Test-AltTabWanted($cfg) {
    [bool]($cfg -and $cfg.altTab -and (Test-WindowsViewAvailable))
}

# Estado que a tecla deve ter agora: @{ state; reason }
function Get-WinKeyWant {
    $cfg = if ($script:notchSettings) { $script:notchSettings.teclaWin } else { $null }
    $winOn = [bool]($cfg -and $cfg.ligado)
    # Módulo Apps desligado: a Win, Win+S e Win+B são do Windows; só Win+N, Win+A e Win+1..9 (se ligados) seguem no notch
    if ($winOn -and -not (Test-ModuleOn 'apps') -and -not ($cfg.avisos -or $cfg.controles -or ($cfg.tarefas -and (Test-WindowsViewAvailable)) -or ($cfg.numeros -and (Test-DockMode)))) { $winOn = $false }
    if (-not $winOn -and -not (Test-AltTabWanted $cfg)) { return @{ state = 'off'; reason = $null } }
    if (-not $script:uiReady) { return @{ state = 'paused'; reason = 'noUi' } }
    if ($script:gameOn) { return @{ state = 'paused'; reason = 'game' } }
    if ($script:fullscreen) { return @{ state = 'paused'; reason = 'fullscreen' } }
    # Com anti-cheat aberto o Alt+Tab do notch pausa sempre; a Win só com a opção "pausar" (então, sem a Win, o gancho inteiro é solto)
    if ((-not $winOn -or $cfg.pausarAnticheat) -and (Test-WinKeyAnticheat)) { return @{ state = 'paused'; reason = 'anticheat' } }
    @{ state = 'on'; reason = $null }
}

# Registra no log quando a captura do Alt+Tab liga ou solta (só o estado e o motivo; nenhuma tecla, nenhum título)
function Set-AltTabCaptureLog([string]$state) {
    if ($state -eq $script:altTabCapture) { return }
    $before = $script:altTabCapture
    $script:altTabCapture = $state
    if ($state -eq 'on') { Write-NotchLog 'Alt+Tab: captura ligada' }
    elseif ($before -eq 'on') { Write-NotchLog "Alt+Tab: captura solta ($state)" }
}

# Liga, pausa ou desliga a captura conforme os Ajustes e o estado do sistema (Modo Jogo, tela cheia, anti-cheat, interface)
function Sync-WinKey {
    try {
        $want = Get-WinKeyWant
        $cfg = if ($script:notchSettings) { $script:notchSettings.teclaWin } else { $null }
        $cur = $want
        if ($want.state -eq 'on') {
            if (-not $script:winKeyHook) {
                $hook = $null
                try { $hook = New-WinKeyHook } catch { Write-NotchLog "Tecla Win (ligar): $_" }
                if ($hook -and $hook.Installed) {
                    $hook.BypassExes = [string[]]$WINKEY_BYPASS
                    $hook.Decider.AcceptTestInjected = [bool](Test-Path $WINKEY_TEST_FLAG)
                    $script:winKeyHook = $hook
                    Write-NotchLog 'Tecla Win: captura ligada'
                } else {
                    if ($hook) { try { $hook.Dispose() } catch {} }
                    Write-NotchLog 'Tecla Win: não conseguiu instalar o gancho de teclado'
                    $cur = @{ state = 'error'; reason = 'noUi' }
                }
            }
            if ($script:winKeyHook) {
                $d = $script:winKeyHook.Decider
                $appsOn = Test-ModuleOn 'apps'   # sem o módulo Apps a Win, Win+S e Win+B voltam para o Windows
                $winCfg = [bool]$cfg.ligado      # só o Alt+Tab ligado: o gancho existe, mas nenhum atalho da Win é mapeado
                $d.MapWin = $winCfg -and $appsOn
                $d.MapS = $winCfg -and $appsOn -and [bool]$cfg.pesquisar; $d.MapN = $winCfg -and [bool]$cfg.avisos; $d.MapA = $winCfg -and [bool]$cfg.controles; $d.MapB = $winCfg -and $appsOn -and [bool]$cfg.bandeja
                $d.MapTab = [bool]($winCfg -and $cfg.tarefas -and (Test-WindowsViewAvailable))   # Win+Tab abre a visão de tarefas do notch
                $d.MapDigits = [bool]($winCfg -and $cfg.numeros -and (Test-DockMode))   # Win+1..9 só no Modo Dock
                $d.DigitSlots = $script:winKeySlots
                $d.Passthrough = $script:winKeyNoAck
                # Alt+Tab do notch: sempre fora com anti-cheat aberto (mesmo com a Win seguindo ligada por escolha do usuário)
                $altOn = (Test-AltTabWanted $cfg) -and -not (Test-WinKeyAnticheat)
                $d.MapAltTab = $altOn
                $d.AltPassthrough = [bool]$script:altTabNoAck
                if (-not $altOn -and (Get-Command Stop-AltTab -ErrorAction SilentlyContinue)) { Stop-AltTab }   # a faixa não fica na tela sem o gancho
                Set-AltTabCaptureLog $(if ($altOn) { 'on' } elseif (-not (Test-AltTabWanted $cfg)) { 'off' } else { 'anticheat' })
                if ($script:winKeyNoAck) { $cur = @{ state = 'error'; reason = 'noUi' } }
            }
        } else {
            if ($script:winKeyHook) { Write-NotchLog "Tecla Win: captura solta ($($want.state))" }
            Set-AltTabCaptureLog $(if ($want.state -eq 'off') { 'off' } else { [string]$want.reason })
            Stop-WinKeyHook
        }
        $script:winKeyCur = $cur
        Send-WinKeyState
    } catch { Write-NotchLog "Tecla Win (sincronizar): $_" }
}

# Solta o gancho e cancela a espera (sem mexer no estado mostrado)
function Stop-WinKeyHook {
    $script:winKeyAckTimer.Stop()
    $script:winKeyWaiting = $false
    $script:winKeyNoAck = $false
    if (Get-Command Reset-AltTab -ErrorAction SilentlyContinue) { Reset-AltTab }   # sem gancho não há Alt+Tab do notch: a faixa fecha e a espera da interface acaba
    $hook = $script:winKeyHook
    $script:winKeyHook = $null
    if ($hook) { try { $hook.Dispose() } catch { Write-NotchLog "Tecla Win (soltar): $_" } }
}

# Solta a tecla Win de vez (ao fechar o notch ou se o WebView2 cair)
function Stop-WinKey {
    Stop-WinKeyHook
    $script:winKeyCur = @{ state = 'off'; reason = $null }
    $script:winKeySlots = 0
}

# A interface contou as vagas do dock à vista (0 = dock fora da tela, interface recarregando): Win+N só vale com N dentro da conta
function Set-WinKeyDigitSlots([int]$count) {
    $script:winKeySlots = [math]::Min(9, [math]::Max(0, $count))
    if ($script:winKeyHook) { $script:winKeyHook.Decider.DigitSlots = $script:winKeySlots }
}

# Conta à interface o estado da tecla Win (só quando muda; -Force manda de novo, para uma interface recém-aberta)
function Send-WinKeyState([switch]$Force) {
    $sig = "$($script:winKeyCur.state)|$($script:winKeyCur.reason)"
    if (-not $Force -and $sig -eq $script:winKeySent) { return }
    $script:winKeySent = $sig
    try { Send-ToUi @{ type = 'winKeyState'; state = $script:winKeyCur.state; reason = $script:winKeyCur.reason } } catch { Write-NotchLog "Tecla Win (estado): $_" }
}

# O gancho viu a Win tocada: pede à interface que abra a parte e espera a confirmação
function Receive-WinKey([int]$code) {
    if ($code -ge $WINKEY_ALT_FIRST -and $code -le $WINKEY_ALT_LAST) { Receive-AltTab $code; return }   # Alt+Tab do notch (windows-view.ps1)
    $msg = $null
    if ($code -gt $WINKEY_SLOT_BASE -and $code -le ($WINKEY_SLOT_BASE + 9)) { $msg = @{ type = 'shellOpen'; part = 'slot'; index = ($code - $WINKEY_SLOT_BASE) } }
    elseif ($WINKEY_PARTS[$code]) { $msg = @{ type = 'shellOpen'; part = $WINKEY_PARTS[$code] } }
    if (-not $msg) { return }
    $script:winKeyWaiting = $true
    $script:winKeyAckTimer.Stop()
    $script:winKeyAckTimer.Start()
    try { Send-ToUi $msg } catch { Write-NotchLog "Tecla Win (pedir): $_"; $script:winKeyAckTimer.Stop(); Set-WinKeyNoAck }
}

# A interface abriu a parte pedida por shellAck: encerra a espera da confirmação
function Receive-ShellAck([string]$part) {
    $script:winKeyWaiting = $false
    $script:winKeyAckTimer.Stop()
    if ($script:winKeyNoAck) {
        $script:winKeyNoAck = $false
        Write-NotchLog 'Tecla Win: a interface voltou a responder'
        Sync-WinKey
    }
}
