# ---------- TECLA WIN ----------
# O notch abre partes de si (Apps, Avisos, Note, Segundo plano) quando a Win é tocada, no lugar do Menu Iniciar do Windows.
# - Gancho de teclado (winkey.cs): decide em microssegundos; só a ação (abrir a parte) chega aqui, pelo Dispatcher.
# - Win sozinha abre Apps; Win+S Apps, Win+N Avisos, Win+A aba Note, Win+B Apps › Segundo plano (os que estiverem ligados). Win+outra tecla é do Windows.
# - Só fica ligado com: tecla ligada nos Ajustes, interface pronta, fora do Modo Jogo e da tela cheia e (se a opção estiver ligada) sem anti-cheat aberto.
# - Sem resposta da interface (shellAck) em 1 s: a Win passa a abrir o Iniciar do Windows (Passthrough) até a interface responder.
# - Privacidade: nenhuma tecla vai para log, arquivo ou interface.
# Config: seção notch › teclaWin (ligado, pesquisar, avisos, controles, bandeja, pausarAnticheat); lida em Get-NotchSettings.
# Estado mandado à interface: { type = 'winKeyState'; state = 'off'|'on'|'paused'|'error'; reason = 'game'|'fullscreen'|'anticheat'|'noUi'|$null }
# Pedido de abrir uma parte: { type = 'shellOpen'; part = 'apps'|'notices'|'device'|'tray' }; a interface responde com shellAck (Receive-ShellAck)
# Usa: $DATA, $win, $ANTICHEATS, $script:gameOn, $script:fullscreen, $script:notchSettings, Send-ToUi, Write-NotchLog
if ($script:csBundled -notcontains 'winkey.cs') { try { Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'winkey.cs'))) } catch { Write-NotchLog "Tecla Win (compilar): $_" } }

$WINKEY_BYPASS      = 'mstsc', 'msrdc', 'vmconnect', 'vmware', 'vmware-vmx', 'VirtualBoxVM', 'parsecd', 'moonlight'   # programas em que a Win passa direto
$WINKEY_TEST_FLAG   = Join-Path $DATA 'tecla-win-teste.ativo'   # existe ao ligar o gancho: aceita teclas de teste (nunca existe no uso normal)
$WINKEY_ACK_MS      = 1000     # tempo para a interface confirmar o pedido de abrir
$WINKEY_WATCH_S     = 5        # confere o anti-cheat a cada isso, só com a tecla ligada e a opção ligada
$WINKEY_PARTS       = @{ 1 = 'apps'; 2 = 'notices'; 3 = 'device'; 4 = 'tray' }   # ação do gancho -> parte do notch

$script:uiReady        = $false   # a interface já mandou 'ready' (sem ela não dá para abrir nada: a captura fica pausada)
$script:winKeyHook     = $null    # Notch2.WinKey.Hook
$script:winKeyNoAck    = $false   # o último pedido ficou sem resposta (Passthrough ligado)
$script:winKeyWaiting  = $false   # pedido enviado, esperando o shellAck
$script:winKeyCur      = @{ state = 'off'; reason = $null }   # estado atual
$script:winKeySent     = $null    # o que a interface já sabe ("state|reason")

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

# Confere o anti-cheat com a tecla ligada
$script:winKeyWatch = New-Object System.Windows.Threading.DispatcherTimer
$script:winKeyWatch.Interval = [TimeSpan]::FromSeconds($WINKEY_WATCH_S)
$script:winKeyWatch.Add_Tick({ Sync-WinKey })

# Algum anti-cheat aberto? (mesma lista do FPS)
function Test-WinKeyAnticheat { [bool](Get-Process -Name $ANTICHEATS -ErrorAction SilentlyContinue) }

# Cria o gancho de teclado (separado para os testes trocarem por um falso)
function New-WinKeyHook {
    New-Object Notch2.WinKey.Hook($win.Dispatcher, [Action[int]]{ param($code) Receive-WinKey $code })
}

# Estado que a tecla deve ter agora: @{ state; reason }
function Get-WinKeyWant {
    $cfg = if ($script:notchSettings) { $script:notchSettings.teclaWin } else { $null }
    if (-not $cfg -or -not $cfg.ligado) { return @{ state = 'off'; reason = $null } }
    # Módulo Apps desligado: a Win, Win+S e Win+B são do Windows; só Win+N e Win+A (se ligados) seguem no notch
    if (-not (Test-ModuleOn 'apps') -and -not ($cfg.avisos -or $cfg.controles)) { return @{ state = 'off'; reason = $null } }
    if (-not $script:uiReady) { return @{ state = 'paused'; reason = 'noUi' } }
    if ($script:gameOn) { return @{ state = 'paused'; reason = 'game' } }
    if ($script:fullscreen) { return @{ state = 'paused'; reason = 'fullscreen' } }
    if ($cfg.pausarAnticheat -and (Test-WinKeyAnticheat)) { return @{ state = 'paused'; reason = 'anticheat' } }
    @{ state = 'on'; reason = $null }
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
                $d.MapWin = $appsOn
                $d.MapS = $appsOn -and [bool]$cfg.pesquisar; $d.MapN = [bool]$cfg.avisos; $d.MapA = [bool]$cfg.controles; $d.MapB = $appsOn -and [bool]$cfg.bandeja
                $d.Passthrough = $script:winKeyNoAck
                if ($script:winKeyNoAck) { $cur = @{ state = 'error'; reason = 'noUi' } }
            }
        } else {
            if ($script:winKeyHook) { Write-NotchLog "Tecla Win: captura solta ($($want.state))" }
            Stop-WinKeyHook
        }
        $watch = $cfg -and $cfg.ligado -and $cfg.pausarAnticheat
        if ($watch -and -not $script:winKeyWatch.IsEnabled) { $script:winKeyWatch.Start() }
        elseif (-not $watch -and $script:winKeyWatch.IsEnabled) { $script:winKeyWatch.Stop() }
        $script:winKeyCur = $cur
        Send-WinKeyState
    } catch { Write-NotchLog "Tecla Win (sincronizar): $_" }
}

# Solta o gancho e cancela a espera (sem mexer no estado mostrado)
function Stop-WinKeyHook {
    $script:winKeyAckTimer.Stop()
    $script:winKeyWaiting = $false
    $script:winKeyNoAck = $false
    $hook = $script:winKeyHook
    $script:winKeyHook = $null
    if ($hook) { try { $hook.Dispose() } catch { Write-NotchLog "Tecla Win (soltar): $_" } }
}

# Solta a tecla Win de vez (ao fechar o notch ou se o WebView2 cair)
function Stop-WinKey {
    Stop-WinKeyHook
    $script:winKeyWatch.Stop()
    $script:winKeyCur = @{ state = 'off'; reason = $null }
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
    $part = $WINKEY_PARTS[$code]
    if (-not $part) { return }
    $script:winKeyWaiting = $true
    $script:winKeyAckTimer.Stop()
    $script:winKeyAckTimer.Start()
    try { Send-ToUi @{ type = 'shellOpen'; part = $part } } catch { Write-NotchLog "Tecla Win (pedir): $_"; $script:winKeyAckTimer.Stop(); Set-WinKeyNoAck }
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
