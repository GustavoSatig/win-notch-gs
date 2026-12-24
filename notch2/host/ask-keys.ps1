# ---------- ATALHOS DO CARTÃO DO CLAUDE ----------
# Com o cartão de permissão na tela, Ctrl+Alt+Enter permite e Ctrl+Alt+Backspace nega. Não usam letra porque Ctrl+Alt é o mesmo que AltGr no teclado com AltGr.
# - O host só REGISTRA a tecla e AVISA ("askKey"). Quem decide é a interface (hooks/use-ask-keys.ts), que confere de novo o que está na tela, o tempo parado e a trava de clique.
# - Atalho: o mesmo RegisterHotKey do mudo do microfone (mic-key.cs, uma janela de mensagens por combinação). NÃO é gancho de teclado: o Windows só avisa estas duas combinações.
# - Só fica registrado quando TUDO é verdade: ajuste ligado (notch › atalhoPedido), interface pronta, fora do Modo Jogo e da tela cheia, sem anti-cheat aberto (mesmas pausas do
#   Get-MicKeyPause), um pedido em pé (claude\pedidos\<id>.json existe) e a interface pediu (askKeys com o id). Fora disso as duas teclas voltam ao Windows e aos outros programas.
# - "Negar" liga com o pedido; "Permitir" só com allow = true (a interface só diz true com o comando inteiro à vista, sem perigo e com o cartão parado há 1,5 s).
# - Cada combinação é registrada sozinha: uma tecla ocupada por outro programa (conflict) não impede a outra. O conflito fica anotado até um registro dar certo ou o ajuste desligar.
# - O pedido sumiu do disco (respondido no terminal, hook caiu): solta na hora, mesmo sem a interface pedir. Aperto repetido em menos de 400 ms vale um só.
# - Pergunta do Claude na tela (options de 1 a 6): Ctrl+Alt+1 a 6 escolhem a opção e Ctrl+Alt+Enter envia a de várias escolhas (allow); o negar não é registrado.
#   Só vale com o Alt da ESQUERDA: AltGr+2 também chega como Ctrl+Alt+2. Veio do Alt da direita: solta tudo até a interface mostrar outro pedido (paused, altgr), e o AltGr volta a digitar ².
#   Sem Alt nenhum no instante da mensagem (atrasada, janela de administrador na frente): ignora.
# - Privacidade: nenhuma outra tecla é lida (só o lado do Alt, no instante do aperto); o log diz ligado, solto e o motivo, nunca o pedido nem o que foi apertado.
# Config: notch › atalhoPedido (booleano, padrão ligado) <-> interface askKeys (settings-extra/settings.ps1). Capacidade: askKeys.
# Mensagens: askKeys (U->H) { id: texto | null; allow: booleano; options?: 0 a 6 }: o pedido que está na tela e se permitir (na pergunta, enviar) vale; null solta tudo. Para a interface:
#   { type = 'askKey'; id = '<pedido>'; action = 'allow'|'deny'|'option'; option = 1 a 6 }          a tecla foi apertada (a interface confere e decide)
#   { type = 'askKeysState'; state = 'off'|'idle'|'on'|'paused'|'conflict'; reason = ... }          estado (Ajustes › Teclado); reason: motivo da pausa (game|fullscreen|anticheat|noUi|altgr) ou a tecla em conflito (allow|deny|options|both); taken = os números em conflito
# Usa: $win, $REQUESTS (claude.ps1), $script:gameOn, $script:fullscreen, $script:uiReady, $script:notchSettings, Send-ToUi, Write-NotchLog, Test-WinKeyAnticheat (winkey.ps1), Test-ModuleOn (modules.ps1), Notch2.MicKey.Hotkey (mic-key.cs, carregado pelo mic.ps1)

$ASK_KEY_COMBO = @{ allow = 'ctrlAltEnter'; deny = 'ctrlAltBackspace'; option1 = 'ctrlAlt1'; option2 = 'ctrlAlt2'; option3 = 'ctrlAlt3'; option4 = 'ctrlAlt4'; option5 = 'ctrlAlt5'; option6 = 'ctrlAlt6' }
$ASK_KEY_OPTIONS = 6                      # números de 1 até aqui (a grade do cartão da pergunta)
$ASK_KEY_ID = '^[A-Za-z0-9_-]{1,128}\z'   # o mesmo formato dos arquivos de pedido do hook
$ASK_KEY_DEBOUNCE_MS = 400
$ASK_KEY_ALT_LEFT = 1; $ASK_KEY_ALT_RIGHT = 2   # Notch2.MicKey.Spec: ALT_LEFT e ALT_RIGHT

$script:askHooks    = @{}                                     # tecla (chave de $ASK_KEY_COMBO) -> Notch2.MicKey.Hotkey (sem a chave = solta)
$script:askWant     = @{ id = $null; allow = $false; options = 0 }   # o que a interface pediu por último (options > 0 = pergunta)
$script:askConflict = @{}                                     # tecla -> $true: a combinação foi recusada pelo Windows na última tentativa
$script:askAltGr    = $null                                   # pergunta em que o AltGr foi usado: fica sem teclas até a interface mostrar outro pedido
$script:askKeysState = $null                                  # último estado mandado: @{ state; reason; taken }
$script:askLoggedMode = ''                                    # 'both' | 'deny' | 'allow' | 'options' já escrito no log (evita repetir)
$script:askKeyLastAt = @{}                                    # tecla -> hora do último aperto avisado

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

# Cria a tecla (separado para os testes trocarem por um registro falso). $action: uma chave de $ASK_KEY_COMBO.
# Um bloco escrito por tecla: GetNewClosure() trocaria o escopo de $script: dentro do Receive-AskKey
function New-AskKeyHook([string]$name, [string]$action) {
    $press = $null
    switch -CaseSensitive ($action) {
        'allow'   { $press = [Action]{ Receive-AskKey 'allow' } }
        'deny'    { $press = [Action]{ Receive-AskKey 'deny' } }
        'option1' { $press = [Action]{ Receive-AskKey 'option1' } }
        'option2' { $press = [Action]{ Receive-AskKey 'option2' } }
        'option3' { $press = [Action]{ Receive-AskKey 'option3' } }
        'option4' { $press = [Action]{ Receive-AskKey 'option4' } }
        'option5' { $press = [Action]{ Receive-AskKey 'option5' } }
        'option6' { $press = [Action]{ Receive-AskKey 'option6' } }
    }
    if (-not $press) { throw "tecla desconhecida: $action" }
    New-Object Notch2.MicKey.Hotkey($win.Dispatcher, $press, $name)
}

# As teclas que o pedido da tela usa: pergunta = os números até a quantidade de opções e o enviar (com allow); permissão = negar e, com allow, permitir
function Get-AskWanted {
    $want = $script:askWant
    if ($want.options -gt 0) { for ($n = 1; $n -le $want.options; $n++) { "option$n" } } else { 'deny' }
    if ($want.allow) { 'allow' }
}

function Send-AskKeysState([string]$state, $reason, [switch]$Force) {
    $why = $null
    if ($reason) { $why = [string]$reason }
    [int[]]$taken = @()
    if ($state -ceq 'conflict') { $taken = @(Get-AskTaken) }
    $cur = $script:askKeysState
    if (-not $Force -and $cur -and $cur.state -ceq $state -and [string]$cur.reason -ceq [string]$why -and ($cur.taken -join ',') -ceq ($taken -join ',')) { return }
    $script:askKeysState = @{ state = $state; reason = $why; taken = $taken }
    $message = @{ type = 'askKeysState'; state = $state; reason = $why }
    if ($taken.Count) { $message.taken = $taken }
    try { Send-ToUi $message } catch { Write-NotchLog "Atalho do pedido (estado): $_" }
}

# Solta uma tecla
function Stop-AskHook([string]$action) {
    $hook = $script:askHooks[$action]
    $script:askHooks.Remove($action)
    if ($hook) { try { $hook.Dispose() } catch { Write-NotchLog "Atalho do pedido (soltar): $_" } }
}

function Stop-AskHooks {
    foreach ($action in @($script:askHooks.Keys)) { Stop-AskHook $action }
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
        if ($id -and -not (Test-AskRequest $id)) { $script:askWant = @{ id = $null; allow = $false; options = 0 }; $id = $null }   # o pedido sumiu: solta já
        $pause = Get-AskKeysPause
        if (-not $pause -and $id -and $script:askAltGr -ceq $id) { $pause = 'altgr' }
        if ($pause -or -not $id) {
            if ($script:askHooks.Count) {
                $why = 'sem pedido'
                if ($pause) { $why = [string]$pause }
                Write-NotchLog "Atalho do pedido: solto ($why)"
            }
            Stop-AskHooks
            $script:askLoggedMode = ''
            if ($pause -ceq 'off') {
                $script:askConflict = @{}
                Send-AskKeysState 'off' $null -Force:$Force
            } elseif ($pause) {
                Send-AskKeysState 'paused' $pause -Force:$Force
            } else {
                $which = Get-AskConflictReason
                if ($which) { Send-AskKeysState 'conflict' $which -Force:$Force } else { Send-AskKeysState 'idle' $null -Force:$Force }
            }
            return
        }
        $wanted = @(Get-AskWanted)
        foreach ($action in @($script:askHooks.Keys)) { if ($wanted -cnotcontains $action) { Stop-AskHook $action } }   # trocou de pedido: primeiro solta o que não serve mais
        foreach ($action in $wanted) { Sync-AskHook $action $true }
        $mode = ''
        if ($script:askWant.options -gt 0) { if ($script:askHooks.Count) { $mode = 'options' } }
        elseif ($script:askHooks.allow -and $script:askHooks.deny) { $mode = 'both' } elseif ($script:askHooks.deny) { $mode = 'deny' } elseif ($script:askHooks.allow) { $mode = 'allow' }
        if ($mode -cne $script:askLoggedMode) {
            $script:askLoggedMode = $mode
            if ($mode) { Write-NotchLog "Atalho do pedido: ligado ($mode)" }
        }
        $which = Get-AskConflictReason
        if ($which) { Send-AskKeysState 'conflict' $which -Force:$Force }
        else { Send-AskKeysState 'on' $null -Force:$Force }
    } catch { Write-NotchLog "Atalho do pedido (sincronizar): $_" }
}

# Os números recusados pelo Windows que interessam agora: na pergunta, só os das opções dela; na permissão, nenhum; sem pedido, todos os anotados
function Get-AskTaken {
    $last = $ASK_KEY_OPTIONS
    if ($script:askWant.id) { $last = [int]$script:askWant.options }
    for ($n = 1; $n -le $last; $n++) { if ($script:askConflict["option$n"]) { $n } }
}

# Qual tecla foi recusada pelo Windows: 'allow' | 'deny' | 'options' (um ou mais números) | 'both' (mais de um tipo) | $null
function Get-AskConflictReason {
    $kinds = @()
    if ($script:askConflict.allow) { $kinds += 'allow' }
    if ($script:askConflict.deny -and -not ($script:askWant.id -and $script:askWant.options -gt 0)) { $kinds += 'deny' }   # a pergunta não usa o negar
    if (@(Get-AskTaken).Count) { $kinds += 'options' }
    if ($kinds.Count -gt 1) { return 'both' }
    if ($kinds.Count) { return $kinds[0] }
    $null
}

# Solta tudo de vez (ao fechar o notch ou se o WebView2 cair)
function Stop-AskKeys {
    Stop-AskHooks
    $script:askWant = @{ id = $null; allow = $false; options = 0 }
    $script:askAltGr = $null
    $script:askLoggedMode = ''
    $script:askKeysState = $null
}

# Uma das teclas foi apertada: confere o pedido e avisa a interface (que decide)
function Receive-AskKey([string]$action) {
    try {
        $id = $script:askWant.id
        if (-not $id -or @(Get-AskWanted) -cnotcontains $action) { return }   # não é tecla deste pedido (aperto atrasado de outro)
        if (-not (Test-AskRequest $id) -or (Get-AskKeysPause)) { Sync-AskKeys; return }   # pedido sumiu ou pausa: solta em vez de avisar
        if ($script:askWant.options -gt 0) {
            $side = 0
            $hook = $script:askHooks[$action]
            if ($hook) { $side = [int]$hook.Alt }
            if ($side -eq $ASK_KEY_ALT_RIGHT) { $script:askAltGr = $id; Sync-AskKeys; return }   # AltGr: a pessoa está digitando, não respondendo
            if ($side -ne $ASK_KEY_ALT_LEFT) { return }
        }
        $now = [DateTime]::UtcNow
        $before = $script:askKeyLastAt[$action]
        if ($before -and ($now - $before).TotalMilliseconds -lt $ASK_KEY_DEBOUNCE_MS) { return }
        $script:askKeyLastAt[$action] = $now
        if ($action -clike 'option*') { Send-ToUi @{ type = 'askKey'; id = $id; action = 'option'; option = [int]$action.Substring(6) } }
        else { Send-ToUi @{ type = 'askKey'; id = $id; action = $action } }
    } catch { Write-NotchLog "Atalho do pedido (apertar): $_" }
}

# Mensagem da interface: askKeys. Id fora do formato ou allow que não é true de verdade = sem pedido / só negar.
# options ausente ou 0 = permissão; de 1 a 6 = pergunta; qualquer outra coisa = sem pedido (nunca vira permissão por engano)
function Invoke-AskKeysAction($msg) {
    $id = $null
    $allow = $false
    $options = 0
    $valid = $true
    if ($null -ne $msg.options) {
        $valid = ($msg.options -is [int] -or $msg.options -is [long]) -and $msg.options -ge 0 -and $msg.options -le $ASK_KEY_OPTIONS
        if ($valid) { $options = [int]$msg.options }
    }
    if ($valid -and $msg.id -is [string] -and $msg.id -cmatch $ASK_KEY_ID) {
        $id = [string]$msg.id
        $allow = ($msg.allow -is [bool]) -and [bool]$msg.allow
    }
    if ($id -and $script:askAltGr -and $script:askAltGr -cne $id) { $script:askAltGr = $null }   # outro pedido na tela: os números voltam a valer
    $script:askWant = @{ id = $id; allow = $allow; options = $options }
    Sync-AskKeys
}
