# ---------- ATALHO DO MODO JOGO ----------
# Ctrl+Alt+J, DOIS apertos, liga o Modo Jogo (o mesmo pedido do botão do notch: modo-jogo.ps1, que fecha apps e encerra os de segundo plano).
# - O 1º aperto só avisa ("Aperte de novo para ligar o Modo Jogo", com o número de apps que fecha). O 2º, de 400 ms a 5 s depois, liga.
#   Menos de 400 ms (tecla que quica) não conta; passou de 5 s, o 2º aperto vira um 1º. Segurar a tecla não repete (MOD_NOREPEAT).
# - Só vale com o Alt da ESQUERDA: AltGr chega como Ctrl+Alt (mic-key.cs: Hotkey.Alt). AltGr ou sem Alt nenhum no instante do aperto = ignora.
# - SÓ LIGA. Desligar continua pelo notch: com o Modo Jogo ativo o atalho é solto (a tecla volta ao Windows e aos jogos), como nas outras teclas.
# - Atalho: RegisterHotKey numa janela de mensagens própria (mic-key.cs). NÃO é gancho de teclado: o Windows só avisa esta combinação.
# - Só fica registrado com: ajuste ligado (config.json › modoJogo › atalho, padrão ligado), script do Modo Jogo presente (capacidade gameMode),
#   interface pronta, fora do Modo Jogo e da tela cheia e sem anti-cheat aberto (as mesmas pausas do mic.ps1). Fora disso a tecla volta ao Windows.
# - O 2º aperto confere tudo de novo: pausas, capacidade gameMode e se o modo-jogo.ps1 já não está rodando ($script:gameProc). Com o script rodando, nem o 1º aperto pergunta.
# - Combinação que outro programa já usa: o Windows recusa (1409); vai para o log e a tela do ajuste mostra "Outro programa já usa Ctrl+Alt+J" (gameConfig › hotkey.taken).
# - Privacidade: nenhuma outra tecla é lida (só o lado do Alt, no instante do aperto); o log diz ligado, solto e o motivo, nunca o que foi apertado.
# Config: modoJogo › atalho (booleano; ausente ou de outro tipo = ligado) <-> interface gameConfig › hotkey { on, taken } e gameConfigSave › hotkey (game.ps1)
# Mensagem para a interface: { type = 'gameKey'; phase = 'ask'|'start'; apps = <quantos apps fecha: soma de fecharApps e encerrarSegundoPlano> }
# Usa: $win, $script:gameOn, $script:fullscreen, $script:uiReady, $script:gameProc (device.ps1), Read-NoteConfig (config.ps1), Send-ToUi, Write-NotchLog,
#      Test-WinKeyAnticheat (winkey.ps1), Test-Capability (capabilities.ps1), Test-Running e Invoke-DeviceAction (device.ps1), Notch2.MicKey.Hotkey (mic-key.cs, carregado pelo mic.ps1)

$GAME_KEY_COMBO = 'ctrlAltJ'
$GAME_KEY_MIN_MS = 400      # menos que isto entre os dois apertos = tecla que quicou
$GAME_KEY_MAX_MS = 5000     # mais que isto = o 2º aperto vira um 1º
$GAME_KEY_ALT_LEFT = 1      # Notch2.MicKey.Spec.ALT_LEFT

$script:gameKeyHook  = $null    # Notch2.MicKey.Hotkey
$script:gameKeyAskAt = $null    # hora (UTC) do 1º aperto que ainda espera o 2º
$script:gameKeyTaken = $false   # o Windows recusou a combinação na última tentativa (outro programa já usa)

# Relógio e ligação trocáveis nos testes: o teste nunca liga o Modo Jogo de verdade
$script:GAME_KEY_CLOCK = { [DateTime]::UtcNow }
$script:GAME_KEY_START = { Invoke-DeviceAction @{ type = 'gameMode'; on = $true } }

# O ajuste está ligado? (config sem a chave, ou com outro tipo = ligado)
function Get-GameKeyOn {
    $cfg = $null
    try { $cfg = (Read-NoteConfig).modoJogo } catch { $cfg = $null }
    if ($cfg -and $cfg.atalho -is [bool]) { return [bool]$cfg.atalho }
    $true
}

# Este host tem o atalho? (tipo compilado e o script do Modo Jogo existe). Sem isto a linha do ajuste some (gameConfig sem hotkey)
function Test-GameKeyCapable {
    if (-not [bool]('Notch2.MicKey.Hotkey' -as [type])) { return $false }
    if (Get-Command Test-Capability -ErrorAction SilentlyContinue) { return [bool](Test-Capability 'gameMode') }
    $true
}

# O atalho deve estar ligado agora? ($null = sim; senão o motivo da pausa: 'off' | 'noUi' | 'game' | 'fullscreen' | 'anticheat')
function Get-GameKeyPause {
    if (-not (Test-GameKeyCapable) -or -not (Get-GameKeyOn)) { return 'off' }
    if (-not $script:uiReady) { return 'noUi' }
    if ($script:gameOn) { return 'game' }
    if ($script:fullscreen) { return 'fullscreen' }
    if (Test-WinKeyAnticheat) { return 'anticheat' }
    $null
}

# Para o aviso do 1º aperto: quantos apps o Modo Jogo fecha (as duas listas salvas; o número é um "até": app que não está aberto não conta como fechado)
function Get-GameKeyApps {
    $cfg = $null
    try { $cfg = (Read-NoteConfig).modoJogo } catch { $cfg = $null }
    if (-not $cfg) { return 0 }
    @($cfg.fecharApps | Where-Object { $_ }).Count + @($cfg.encerrarSegundoPlano | Where-Object { $_ }).Count
}

# Para a tela do ajuste (gameConfig › hotkey). $null = este host não tem o atalho (a linha some)
function Get-GameKeyInfo {
    if (-not (Test-GameKeyCapable)) { return $null }
    @{ on = [bool](Get-GameKeyOn); taken = [bool]$script:gameKeyTaken }
}

# Cria o atalho (separado para os testes trocarem por um registro falso)
function New-GameKeyHook {
    New-Object Notch2.MicKey.Hotkey($win.Dispatcher, [Action]{ Receive-GameKey }, $GAME_KEY_COMBO)
}

function Stop-GameKeyHook {
    $hook = $script:gameKeyHook
    $script:gameKeyHook = $null
    $script:gameKeyAskAt = $null
    if ($hook) { try { $hook.Dispose() } catch { Write-NotchLog "Atalho do Modo Jogo (soltar): $_" } }
}

# Liga ou solta o atalho conforme o ajuste e o estado do sistema
function Sync-GameKey {
    try {
        $pause = Get-GameKeyPause
        if ($pause) {
            if ($script:gameKeyHook) { Write-NotchLog "Atalho do Modo Jogo: solto ($pause)" }
            Stop-GameKeyHook
            $script:gameKeyTaken = $false   # solto, não há o que recusar
            return
        }
        if ($script:gameKeyHook) { return }
        $hook = $null
        try { $hook = New-GameKeyHook } catch { Write-NotchLog "Atalho do Modo Jogo (ligar): $_" }
        if ($hook -and $hook.Registered) {
            $script:gameKeyHook = $hook
            $script:gameKeyTaken = $false
            Write-NotchLog 'Atalho do Modo Jogo: ligado'
            return
        }
        $code = 0
        if ($hook) { $code = [int]$hook.Error; try { $hook.Dispose() } catch {} }
        if (-not $script:gameKeyTaken) { Write-NotchLog "Atalho do Modo Jogo: o Windows recusou a combinação (erro $code; 1409 = outro programa já usa)" }
        $script:gameKeyTaken = $true
    } catch { Write-NotchLog "Atalho do Modo Jogo (sincronizar): $_" }
}

# Solta o atalho de vez (ao fechar o notch ou se o WebView2 cair). Não liga nem desliga o Modo Jogo
function Stop-GameKey {
    Stop-GameKeyHook
    $script:gameKeyTaken = $false
}

# O atalho foi apertado
function Receive-GameKey {
    try {
        $hook = $script:gameKeyHook
        if (-not $hook) { return }                                   # aperto atrasado de um atalho que já foi solto
        if ([int]$hook.Alt -ne $GAME_KEY_ALT_LEFT) { return }        # AltGr (ou Alt de uma janela de administrador): não é a pessoa chamando o Modo Jogo
        if (Get-GameKeyPause) { Sync-GameKey; return }               # pausa entre os dois apertos: solta e esquece o 1º
        if (Test-Running $script:gameProc) { $script:gameKeyAskAt = $null; return }   # o modo-jogo.ps1 (ou o modo-normal.ps1) já está rodando: nem pergunta, nem liga de novo
        $now = & $script:GAME_KEY_CLOCK
        $first = $script:gameKeyAskAt
        if ($first) {
            $gap = ($now - $first).TotalMilliseconds
            if ($gap -lt $GAME_KEY_MIN_MS) { return }                # tecla que quicou: o 1º segue valendo
            if ($gap -le $GAME_KEY_MAX_MS) {
                $script:gameKeyAskAt = $null
                Write-NotchLog 'Atalho do Modo Jogo: ligando'
                Send-ToUi @{ type = 'gameKey'; phase = 'start'; apps = (Get-GameKeyApps) }
                & $script:GAME_KEY_START
                return
            }
        }
        $script:gameKeyAskAt = $now                                  # 1º aperto (ou o 2º chegou tarde demais: recomeça)
        Send-ToUi @{ type = 'gameKey'; phase = 'ask'; apps = (Get-GameKeyApps) }
    } catch { Write-NotchLog "Atalho do Modo Jogo (apertar): $_" }
}
