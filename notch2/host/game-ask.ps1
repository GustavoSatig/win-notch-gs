# ---------- CARTÃO "VAI JOGAR?" (FACEIT NA FRENTE) ----------
# Quando a janela da FACEIT vem para a frente e o Modo Jogo está desligado, a interface mostra o cartão "Vai jogar?" com [Ligar Modo Jogo] e ×.
# NUNCA liga sozinho: o botão manda o mesmo pedido do botão da aba Controle (gameMode on); este arquivo não liga nada.
# - Gatilho = a janela da FACEIT em primeiro plano (o app só abrir não conta: ele inicia com o Windows). A leitura vem do StateWatch (watchers.cs),
#   no snapshot de processos que já roda a cada 5 s: LauncherOn (app da FACEIT na lista, só some depois de duas leituras seguidas sem ele),
#   LauncherFront (a janela da frente é de um processo dele) e GameExeOn (cs2 aberto). Nenhum handle em processo da FACEIT, do jogo ou de anti-cheat;
#   nenhum título de janela é lido, mandado ou registrado.
# - Uma vez por abertura da FACEIT: depois de perguntar (ou de já estar na frente quando o notch abriu), só volta a perguntar quando o app fecha e abre de novo.
# - Pausas (não pergunta, e o cartão que estiver na tela some com gameAsk show=false): ajuste desligado ou host sem o Modo Jogo, interface não pronta,
#   Modo Jogo ligado, modo-jogo.ps1 / modo-normal.ps1 rodando, anti-cheat aberto, cs2 aberto, tela cheia ou jogo minimizado. Pausa NÃO gasta a vez:
#   se passar com a FACEIT ainda na frente, pergunta.
# - Quem chama o Sync-GameAsk: o Update-ScreenState (o StateWatch avisa quando as leituras mudam), o ready da interface e o salvar do ajuste. Sem timer novo.
# Config: modoJogo › perguntarFaceit (booleano; ausente ou de outro tipo = ligado) <-> interface gameConfig › askFaceit e gameConfigSave › askFaceit (game.ps1)
# Mensagem para a interface: { type = 'gameAsk'; show = $true|$false; apps = <quantos apps o Modo Jogo fecha, a mesma conta do Ctrl+Alt+J> }
# Usa:       $script:stateWatch (Notch2.StateWatch), $script:uiReady, $script:gameOn, $script:fullscreen, $script:fsParked, $script:gameProc (device.ps1), Read-NoteConfig (config.ps1),
#            Get-GameKeyApps (game-key.ps1), Test-Capability (capabilities.ps1), Test-Running (device.ps1), Send-ToUi, Write-NotchLog
# Expõe:     Get-GameAskOn, Test-GameAskCapable, Get-GameAskInfo, Get-GameAskPause, New-GameAskState, Step-GameAsk, Initialize-GameAsk, Sync-GameAsk
# Mensagens: gameAsk (H->U)

$script:gameAskState = @{ spent = $false; shown = $false }   # spent = esta abertura da FACEIT já teve a vez; shown = o cartão foi mandado e nenhuma pausa o tirou

# O ajuste está ligado? (config sem a chave, ou com outro tipo = ligado)
function Get-GameAskOn {
    $cfg = $null
    try { $cfg = (Read-NoteConfig).modoJogo } catch { $cfg = $null }
    if ($cfg -and $cfg.perguntarFaceit -is [bool]) { return [bool]$cfg.perguntarFaceit }
    $true
}

# Este host tem o cartão? (vigia em C# com as leituras novas e o script do Modo Jogo presente). Sem isto a linha do ajuste some (gameConfig sem askFaceit)
function Test-GameAskCapable {
    if (-not [bool]('Notch2.StateWatch' -as [type])) { return $false }
    if (Get-Command Test-Capability -ErrorAction SilentlyContinue) { return [bool](Test-Capability 'gameMode') }
    $true
}

# Para a tela do ajuste (gameConfig › askFaceit). $null = este host não tem o cartão (a linha some)
function Get-GameAskInfo {
    if (-not (Test-GameAskCapable)) { return $null }
    [bool](Get-GameAskOn)
}

# O cartão pode aparecer agora? ($null = sim; senão o motivo da pausa)
function Get-GameAskPause {
    if (-not (Test-GameAskCapable) -or -not (Get-GameAskOn)) { return 'off' }
    if (-not $script:uiReady) { return 'noUi' }
    if ($script:gameOn) { return 'game' }
    if (Test-Running $script:gameProc) { return 'busy' }     # modo-jogo.ps1 ou modo-normal.ps1 rodando
    $sw = $script:stateWatch
    if ($sw -and $sw.AnticheatOn) { return 'anticheat' }
    if ($sw -and $sw.GameExeOn) { return 'cs2' }
    if ($script:fullscreen) { return 'fullscreen' }
    if ($script:fsParked) { return 'parked' }
    $null
}

# Estado de partida. A FACEIT que já estava na frente quando o notch abriu (ou reiniciou) não pergunta: nasce com a vez gasta
function New-GameAskState([bool]$frontAtStart) {
    @{ spent = [bool]$frontAtStart; shown = $false }
}

# Um passo (puro). $state = @{ spent; shown }; $read = @{ launcher; front; pause } (pause = $null ou o motivo).
# Devolve @{ state; action } com action $null, 'show' ou 'hide'.
function Step-GameAsk($state, $read) {
    $spent = [bool]$state.spent
    $shown = [bool]$state.shown
    $action = $null
    if (-not $read.launcher) { $spent = $false }              # o app fechou (o C# já esperou duas leituras): a próxima abertura volta a perguntar
    if ($read.pause) {
        if ($shown) { $action = 'hide'; $shown = $false }     # pausa com o cartão na tela: some. Pausa não gasta a vez
    } elseif ($read.front -and $read.launcher -and -not $spent) {
        $action = 'show'; $spent = $true; $shown = $true
    }
    @{ state = @{ spent = $spent; shown = $shown }; action = $action }
}

# Logo depois de criar o StateWatch: a FACEIT que já está na frente agora não pergunta
function Initialize-GameAsk {
    $front = $false
    try { if ($script:stateWatch) { $front = [bool]$script:stateWatch.LauncherFront } } catch { $front = $false }
    $script:gameAskState = New-GameAskState $front
}

# Lê o StateWatch e o resto do estado, dá um passo e manda o que ele pediu
function Sync-GameAsk {
    try {
        $sw = $script:stateWatch
        if (-not $sw) { return }
        $read = @{ launcher = [bool]$sw.LauncherOn; front = [bool]$sw.LauncherFront; pause = (Get-GameAskPause) }
        $step = Step-GameAsk $script:gameAskState $read
        $script:gameAskState = $step.state
        if ($step.action -eq 'show') {
            Write-NotchLog 'Modo Jogo: perguntou (FACEIT na frente)'
            Send-ToUi @{ type = 'gameAsk'; show = $true; apps = (Get-GameKeyApps) }
        } elseif ($step.action -eq 'hide') {
            Send-ToUi @{ type = 'gameAsk'; show = $false; apps = 0 }
        }
    } catch { Write-NotchLog "Modo Jogo (perguntar): $_" }
}
