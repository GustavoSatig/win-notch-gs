# ---------- ATALHOS DO CARTÃO DO CLAUDE ----------
# Com o cartão de permissão na tela, Ctrl+Alt+Enter permite e Ctrl+Alt+Backspace nega. Não usam letra porque Ctrl+Alt é o mesmo que AltGr no teclado com AltGr.
# - O host só REGISTRA a tecla e AVISA ("askKey"). Quem decide é a interface (hooks/use-ask-keys.ts), que confere de novo o que está na tela, o tempo parado e a trava de clique.
# - Atalho: o mesmo RegisterHotKey do mudo do microfone (mic-key.cs, uma janela de mensagens por combinação). NÃO é gancho de teclado: o Windows só avisa estas duas combinações.
# - Só fica registrado quando TUDO é verdade: ajuste ligado (notch › atalhoPedido), interface pronta, fora do Modo Jogo e da tela cheia, sem anti-cheat aberto (mesmas pausas do
#   Get-MicKeyPause), um pedido em pé (claude\pedidos\<id>.json existe) e a interface pediu (askKeys com o id). Fora disso as duas teclas voltam ao Windows e aos outros programas.
# - "Negar" liga com o pedido; "Permitir" só com allow = true (a interface só diz true com o comando inteiro à vista, sem perigo e com o cartão parado há 1,5 s).
# - Cada combinação é registrada sozinha: uma tecla ocupada por outro programa (conflict) não impede a outra. O conflito fica anotado até um registro dar certo ou o ajuste desligar.
# - O pedido sumiu do disco (respondido no terminal, hook caiu): solta na hora, mesmo sem a interface pedir. Aperto repetido em menos de 400 ms vale um só.
# - Privacidade: nenhuma outra tecla é lida; o log diz ligado, solto e o motivo, nunca o pedido nem o que foi apertado.
# Config: notch › atalhoPedido (booleano, padrão ligado) <-> interface askKeys (settings-extra/settings.ps1). Capacidade: askKeys.
# Mensagens: askKeys (U->H) { id: texto | null; allow: booleano }: o pedido que está na tela e se permitir vale; null solta tudo. Para a interface:
#   { type = 'askKey'; id = '<pedido>'; action = 'allow'|'deny' }                                  a tecla foi apertada (a interface confere e decide)
#   { type = 'askKeysState'; state = 'off'|'idle'|'on'|'paused'|'conflict'; reason = ... }          estado (Ajustes › Teclado); reason: motivo da pausa (game|fullscreen|anticheat|noUi) ou a tecla em conflito (allow|deny|both)
# Usa: $win, $REQUESTS (claude.ps1), $script:gameOn, $script:fullscreen, $script:uiReady, $script:notchSettings, Send-ToUi, Write-NotchLog, Test-WinKeyAnticheat (winkey.ps1), Test-ModuleOn (modules.ps1), Notch2.MicKey.Hotkey (mic-key.cs, carregado pelo mic.ps1)

$ASK_KEY_COMBO = @{ allow = 'ctrlAltEnter'; deny = 'ctrlAltBackspace' }
$ASK_KEY_ID = '^[A-Za-z0-9_-]{1,128}\z'   # o mesmo formato dos arquivos de pedido do hook
$ASK_KEY_DEBOUNCE_MS = 400

$script:askHooks    = @{ allow = $null; deny = $null }       # Notch2.MicKey.Hotkey de cada tecla (null = solta)
$script:askWant     = @{ id = $null; allow = $false }         # o que a interface pediu por último
$script:askConflict = @{ allow = $false; deny = $false }      # a combinação foi recusada pelo Windows na última tentativa
$script:askKeysState = $null                                  # último estado mandado: @{ state; reason }
$script:askLoggedMode = ''                                    # 'both' | 'deny' | 'allow' já escrito no log (evita repetir)
$script:askKeyLastAt = [DateTime]::MinValue

# O ajuste está ligado? (config antiga sem a chave = ligado)
function Get-AskKeysOn {
    $s = $script:notchSettings
    if ($s -and $s.atalhoPedido -is [bool]) { return [bool]$s.atalhoPedido }
    $true
}

# Os atalhos devem estar ativos agora? ($null = sim; senão o motivo da pausa: 'off' | 'noUi' | 'game' | 'fullscreen' | 'anticheat'). Mesmas condições do Get-MicKeyPause
function Get-AskKeysPause {
    if (-not (Get-AskKeysOn)) { return 'off' }
    if ((Get-Command Test-ModuleOn -ErrorAction SilentlyContinue) -and -not (Test-ModuleOn 'claude')) { return 'off' }   # módulo Claude desligado: não há cartão
    if (-not $script:uiReady) { return 'noUi' }
    if ($script:gameOn) { return 'game' }
    if ($script:fullscreen) { return 'fullscreen' }
    if (Test-WinKeyAnticheat) { return 'anticheat' }
    $null
}

# O pedido ainda existe? (o hook apaga o arquivo quando é respondido ou desiste)
function Test-AskRequest([string]$id) {
    if ($id -cnotmatch $ASK_KEY_ID) { return $false }
    [IO.File]::Exists((Join-Path $REQUESTS "$id.json"))
}

# Cria a tecla (separado para os testes trocarem por um registro falso). $action: 'allow' | 'deny'
function New-AskKeyHook([string]$name, [string]$action) {
    if ($action -ceq 'allow') { return (New-Object Notch2.MicKey.Hotkey($win.Dispatcher, [Action]{ Receive-AskKey 'allow' }, $name)) }
    New-Object Notch2.MicKey.Hotkey($win.Dispatcher, [Action]{ Receive-AskKey 'deny' }, $name)
}

function Send-AskKeysState([string]$state, $reason, [switch]$Force) {
    $why = $null
    if ($reason) { $why = [string]$reason }
    $cur = $script:askKeysState
    if (-not $Force -and $cur -and $cur.state -ceq $state -and [string]$cur.reason -ceq [string]$why) { return }
    $script:askKeysState = @{ state = $state; reason = $why }
    try { Send-ToUi @{ type = 'askKeysState'; state = $state; reason = $why } } catch { Write-NotchLog "Atalho do pedido (estado): $_" }
}

# Solta uma tecla
function Stop-AskHook([string]$action) {
    $hook = $script:askHooks[$action]
    $script:askHooks[$action] = $null
    if ($hook) { try { $hook.Dispose() } catch { Write-NotchLog "Atalho do pedido (soltar): $_" } }
}

function Stop-AskHooks {
    Stop-AskHook 'allow'
    Stop-AskHook 'deny'
}

# Liga ($want) ou solta uma tecla; uma recusa do Windows vira conflito só dela
function Sync-AskHook([string]$action, [bool]$want) {
    if (-not $want) { Stop-AskHook $action; return }
    if ($script:askHooks[$action]) { return }
    $hook = $null
    try { $hook = New-AskKeyHook $ASK_KEY_COMBO[$action] $action } catch { Write-NotchLog "Atalho do pedido (ligar): $_" }
    if ($hook -and $hook.Registered) {
        $script:askHooks[$action] = $hook
        $script:askConflict[$action] = $false
        return
    }
    $code = 0
    if ($hook) { $code = [int]$hook.Error; try { $hook.Dispose() } catch {} }
    if (-not $script:askConflict[$action]) { Write-NotchLog "Atalho do pedido: o Windows recusou a tecla de $action (erro $code; 1409 = outro programa já usa)" }
    $script:askConflict[$action] = $true
}

# Liga, troca ou solta as teclas conforme o ajuste, o estado do sistema, o pedido que a interface mostra e o que ainda existe em claude\pedidos
function Sync-AskKeys([switch]$Force) {
    try {
        $id = $script:askWant.id
        if ($id -and -not (Test-AskRequest $id)) { $script:askWant = @{ id = $null; allow = $false }; $id = $null }   # o pedido sumiu: solta já
        $pause = Get-AskKeysPause
        if ($pause -or -not $id) {
            if ($script:askHooks.allow -or $script:askHooks.deny) {
                $why = 'sem pedido'
                if ($pause) { $why = [string]$pause }
                Write-NotchLog "Atalho do pedido: solto ($why)"
            }
            Stop-AskHooks
            $script:askLoggedMode = ''
            if ($pause -ceq 'off') {
                $script:askConflict = @{ allow = $false; deny = $false }
                Send-AskKeysState 'off' $null -Force:$Force
            } elseif ($pause) {
                Send-AskKeysState 'paused' $pause -Force:$Force
            } else {
                $which = Get-AskConflictReason
                if ($which) { Send-AskKeysState 'conflict' $which -Force:$Force } else { Send-AskKeysState 'idle' $null -Force:$Force }
            }
            return
        }
        Sync-AskHook 'deny' $true
        Sync-AskHook 'allow' ([bool]$script:askWant.allow)
        $mode = ''
        if ($script:askHooks.allow -and $script:askHooks.deny) { $mode = 'both' } elseif ($script:askHooks.deny) { $mode = 'deny' } elseif ($script:askHooks.allow) { $mode = 'allow' }
        if ($mode -cne $script:askLoggedMode) {
            $script:askLoggedMode = $mode
            if ($mode) { Write-NotchLog "Atalho do pedido: ligado ($mode)" }
        }
        $which = Get-AskConflictReason
        if ($which) { Send-AskKeysState 'conflict' $which -Force:$Force }
        else { Send-AskKeysState 'on' $null -Force:$Force }
    } catch { Write-NotchLog "Atalho do pedido (sincronizar): $_" }
}

# Qual tecla foi recusada pelo Windows: 'allow' | 'deny' | 'both' | $null
function Get-AskConflictReason {
    if ($script:askConflict.allow -and $script:askConflict.deny) { return 'both' }
    if ($script:askConflict.allow) { return 'allow' }
    if ($script:askConflict.deny) { return 'deny' }
    $null
}

# Solta tudo de vez (ao fechar o notch ou se o WebView2 cair)
function Stop-AskKeys {
    Stop-AskHooks
    $script:askWant = @{ id = $null; allow = $false }
    $script:askLoggedMode = ''
    $script:askKeysState = $null
}

# Uma das teclas foi apertada: confere o pedido e avisa a interface (que decide)
function Receive-AskKey([string]$action) {
    try {
        $id = $script:askWant.id
        if (-not $id -or $action -cnotin 'allow', 'deny') { return }
        if ($action -ceq 'allow' -and -not $script:askWant.allow) { return }
        if (-not (Test-AskRequest $id) -or (Get-AskKeysPause)) { Sync-AskKeys; return }   # pedido sumiu ou pausa: solta em vez de avisar
        $now = [DateTime]::UtcNow
        if (($now - $script:askKeyLastAt).TotalMilliseconds -lt $ASK_KEY_DEBOUNCE_MS) { return }
        $script:askKeyLastAt = $now
        Send-ToUi @{ type = 'askKey'; id = $id; action = $action }
    } catch { Write-NotchLog "Atalho do pedido (apertar): $_" }
}

# Mensagem da interface: askKeys. Id fora do formato ou allow que não é true de verdade = sem pedido / só negar
function Invoke-AskKeysAction($msg) {
    $id = $null
    $allow = $false
    if ($msg.id -is [string] -and $msg.id -cmatch $ASK_KEY_ID) {
        $id = [string]$msg.id
        $allow = ($msg.allow -is [bool]) -and [bool]$msg.allow
    }
    $script:askWant = @{ id = $id; allow = $allow }
    Sync-AskKeys
}
