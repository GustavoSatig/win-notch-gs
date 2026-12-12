# ---------- CELULAR: ATALHOS ----------
# Atalhos configurados no PC (Ajustes › Atalhos) que viram botões no celular: cada um é uma sequência de passos de uma lista fixa (até 8 passos, até 12 atalhos).
# O celular só escolhe o id do atalho (8 letras/números); o host roda os passos, um de cada vez, sem texto livre, comando ou caminho vindo de fora.
# Passos: avell.office|balance|turbo, power.efficiency|balanced|performance, sound.volume (0 a 100), media.playPause|next|previous, app.open (AppID do Menu Iniciar),
#   game.on, game.off, windows.lock (só como último) e wait (1 a 10 s). Depois de game.on só passam media.*, sound.volume e wait (o que passa no Modo Jogo).
# Config (config.json › notch › atalhos): [ { id; nome (até 24); icone; passos: [ { acao; valor } ] } ]  <->  UI: shortcuts [ { id; name; icon; steps: [ { action; value } ] } ]
#   Item inválido sai inteiro ao ler (uma linha no log, sem o nome). Quem confere: o editor (shortcuts.ts) e o host, ao ler e ao rodar.
# Execução: cada passo passa por Get-ApiContext + ConvertTo-ApiMessage (api.ps1: mesmas recusas de módulo, Avell inexistente...) e Invoke-UiMessage, fora do limitador da API
#   (o atalho conta UMA vez: o pedido shortcut.run). Passo que recusa por "ocupado" (Avell ou Modo Jogo trocando) tenta de novo a cada 500 ms por até 20 s; outra recusa
#   para o atalho. Entre um passo da Avell/Modo Jogo e o seguinte espera o processo terminar (até 45 s). Um atalho por vez ("ocupado" se já há um rodando).
# API (api.ps1, kind "shortcut"): shortcuts.list -> { atalhos: [ { id; nome; icone; confirmar } ] } (confirmar = tem game.on ou windows.lock); shortcut.run (valor = id) ->
#   ok (começou), ocupado, falhou (id desconhecido ou atalho inválido) ou jogo (no Modo Jogo e o 1º passo não passa nele). state.get.atalho = { id; passo; total; erro; fim } (fim = já terminou; fica 5 s).
# Mensagem host -> UI: shortcutRun { name; total } (cartão de 3 s no notch). Log: "Atalho: <id> passo N/M <acao> ok|recusado <erro>"; nunca o nome nem o AppID.
# Contrato: CONTRATOS.md §3.1 e §5
# Usa: $script:notchSettings, Write-NotchLog, Send-ToUi, Invoke-UiMessage, Get-ApiContext e ConvertTo-ApiMessage (api.ps1), Test-ModuleBlocked, Test-Running, $script:avellProc,
#      $script:gameProc, $script:gameOn, $script:fullscreen, Update-StartApps e $script:startAppIds (apps.ps1), $script:REMOTE_LAUNCHER e Test-RemoteScreenBusy (remote.ps1)
# Expõe: Get-ShortcutSettings, ConvertTo-ShortcutList, ConvertTo-UiShortcuts, ConvertFrom-UiShortcuts, Test-ShortcutSteps, Invoke-ShortcutApi, Get-ShortcutState, Update-ShortcutRun

$SHORTCUT_MAX         = 12
$SHORTCUT_STEPS_MAX   = 8
$SHORTCUT_NAME_MAX    = 24
$SHORTCUT_ID_PATTERN  = '^[a-z0-9]{8}\z'
$SHORTCUT_ICONS       = 'briefcase', 'gamepad', 'moon', 'sun', 'music', 'film', 'coffee', 'code', 'headphones', 'zap', 'home', 'bed'
$SHORTCUT_APP_PATTERN = '^[^\x00-\x1f\x7f]{1,300}\z'   # AppID do Menu Iniciar (até 300, sem caractere de controle); na hora de rodar é conferido contra a lista do Iniciar
$SHORTCUT_BUSY_RETRY_S = 0.5
$SHORTCUT_BUSY_MAX_S   = 20
$SHORTCUT_SETTLE_MAX_S = 45
$SHORTCUT_END_KEEP_S   = 5

# Passos permitidos: valor (range inteiro ou pattern; sem nenhum dos dois não leva valor), game = passa no Modo Jogo, afterGame = pode vir depois de game.on
$SHORTCUT_STEPS = [ordered]@{
    'avell.office'      = @{ game = $false; afterGame = $false }
    'avell.balance'     = @{ game = $false; afterGame = $false }
    'avell.turbo'       = @{ game = $false; afterGame = $false }
    'power.efficiency'  = @{ game = $false; afterGame = $false }
    'power.balanced'    = @{ game = $false; afterGame = $false }
    'power.performance' = @{ game = $false; afterGame = $false }
    'sound.volume'      = @{ game = $true; afterGame = $true; range = @(0, 100) }
    'media.playPause'   = @{ game = $true; afterGame = $true }
    'media.next'        = @{ game = $true; afterGame = $true }
    'media.previous'    = @{ game = $true; afterGame = $true }
    'app.open'          = @{ game = $false; afterGame = $false; pattern = $SHORTCUT_APP_PATTERN }
    'game.on'           = @{ game = $false; afterGame = $false }
    'game.off'          = @{ game = $true; afterGame = $false }
    'windows.lock'      = @{ game = $false; afterGame = $false }
    'wait'              = @{ game = $true; afterGame = $true; range = @(1, 10) }
}

$script:SHORTCUT_CLOCK = { [Diagnostics.Stopwatch]::GetTimestamp() / [double][Diagnostics.Stopwatch]::Frequency }   # segundos desde um ponto qualquer (os testes trocam)
$script:shortcutRun    = $null    # atalho rodando: @{ id; steps; total; index; waitUntil; retryAt; busySince; settle; settleSince; name }
$script:shortcutEnd    = $null    # o último que terminou: @{ id; passo; total; erro; at } (fica SHORTCUT_END_KEEP_S segundos no state.get)
$script:shortcutTimer  = $null

# ---------- funções puras ----------

function Get-ShortcutProp($obj, [string]$name) {
    if ($null -eq $obj) { return $null }
    if ($obj -is [System.Collections.IDictionary]) { if ($obj.Contains($name)) { return ,$obj[$name] }; return $null }
    $prop = $obj.PSObject.Properties[$name]
    if ($prop) { return ,$prop.Value }
    $null
}

# Propriedade que é lista, sempre como lista (ausente = lista vazia). Não usar @(Get-ShortcutProp ...): o @() aninharia a lista do ,$valor
function Get-ShortcutArray($obj, [string]$name) {
    $v = Get-ShortcutProp $obj $name
    if ($null -eq $v) { return ,@() }
    return ,@($v)
}

# Um passo { acao; valor } -> $null se vale, ou 'acao' / 'valor'
function Test-ShortcutStep($step) {
    $action = Get-ShortcutProp $step 'acao'
    if ($action -isnot [string] -or $SHORTCUT_STEPS.Keys -cnotcontains $action) { return 'acao' }
    $spec = $SHORTCUT_STEPS[$action]
    $value = Get-ShortcutProp $step 'valor'
    if ($spec.range) {
        $isNumber = $value -is [int] -or $value -is [long] -or $value -is [double] -or $value -is [decimal]
        if (-not $isNumber -or [double]$value -ne [math]::Floor([double]$value) -or [double]$value -lt $spec.range[0] -or [double]$value -gt $spec.range[1]) { return 'valor' }
    } elseif ($spec.pattern) {
        if ($value -isnot [string] -or $value -cnotmatch $spec.pattern) { return 'valor' }
    } elseif ($null -ne $value) { return 'valor' }
    $null
}

# Lista de passos -> $null se vale, ou o motivo: 'vazio' | 'muitos' | 'acao' | 'valor' | 'jogo' (depois de game.on só passa o que passa no Modo Jogo) | 'bloqueio' (windows.lock só como último)
function Test-ShortcutSteps($steps) {
    $list = @($steps)
    if ($list.Count -eq 0) { return 'vazio' }
    if ($list.Count -gt $SHORTCUT_STEPS_MAX) { return 'muitos' }
    $afterGame = $false
    for ($i = 0; $i -lt $list.Count; $i++) {
        $bad = Test-ShortcutStep $list[$i]
        if ($bad) { return $bad }
        $action = [string](Get-ShortcutProp $list[$i] 'acao')
        if ($action -ceq 'windows.lock' -and $i -ne $list.Count - 1) { return 'bloqueio' }
        if ($afterGame -and -not $SHORTCUT_STEPS[$action].afterGame) { return 'jogo' }
        if ($action -ceq 'game.on') { $afterGame = $true }
    }
    $null
}

# Texto limpo: sem caractere de controle, espaços juntos e aparado
function ConvertTo-ShortcutName($value) {
    if ($value -isnot [string]) { return '' }
    ([regex]::Replace($value, '[\u0000-\u001f\u007f-\u009f]', ' ') -replace '\s{2,}', ' ').Trim()
}

# Config (pt) -> lista limpa [ordered]@{ id; nome; icone; passos = @([ordered]@{ acao; valor }) }. Item inválido sai inteiro (uma linha no log, sem o nome)
function ConvertTo-ShortcutList($raw) {
    $out = New-Object System.Collections.ArrayList
    $seen = @{}
    foreach ($item in @($raw)) {
        if ($null -eq $item) { continue }
        if ($out.Count -ge $SHORTCUT_MAX) { Write-NotchLog "Atalhos: passou de $SHORTCUT_MAX, o resto saiu"; break }
        $id = Get-ShortcutProp $item 'id'
        $name = ConvertTo-ShortcutName (Get-ShortcutProp $item 'nome')
        $icon = Get-ShortcutProp $item 'icone'
        $steps = Get-ShortcutArray $item 'passos'
        $why = $null
        if ($id -isnot [string] -or $id -cnotmatch $SHORTCUT_ID_PATTERN) { $why = 'id' }
        elseif ($seen.ContainsKey($id)) { $why = 'id repetido' }
        elseif ($name.Length -lt 1 -or $name.Length -gt $SHORTCUT_NAME_MAX) { $why = 'nome' }
        elseif ($icon -isnot [string] -or $SHORTCUT_ICONS -cnotcontains $icon) { $why = 'icone' }
        else { $why = Test-ShortcutSteps $steps }
        if ($why) { Write-NotchLog "Atalhos: item descartado ($why)"; continue }
        $seen[$id] = $true
        $clean = @(foreach ($s in $steps) {
            $v = Get-ShortcutProp $s 'valor'
            [ordered]@{ acao = [string](Get-ShortcutProp $s 'acao'); valor = $(if ($null -eq $v) { $null } elseif ($v -is [string]) { $v } else { [int]$v }) }
        })
        [void]$out.Add([ordered]@{ id = [string]$id; nome = $name; icone = [string]$icon; passos = $clean })
    }
    , @($out.ToArray())
}

# Lista limpa (pt) -> UI (en): [ { id; name; icon; steps: [ { action; value } ] } ]
function ConvertTo-UiShortcuts($list) {
    , @(foreach ($a in @($list)) {
        @{ id = $a.id; name = $a.nome; icon = $a.icone; steps = @(foreach ($s in @($a.passos)) { @{ action = $s.acao; value = $s.valor } }) }
    })
}

# A mensagem da interface traz o campo shortcuts? Sem ele quem salva mantém os atalhos que já tem (nunca apaga por falta do campo)
function Test-UiShortcuts($msg) { [bool]($msg -and $msg.PSObject.Properties['shortcuts']) }

# UI (en) -> lista limpa (pt); recebe a mensagem inteira (campo shortcuts); sem o campo vale lista vazia: confira antes com Test-UiShortcuts
function ConvertFrom-UiShortcuts($msg) {
    $ui = Get-ShortcutProp $msg 'shortcuts'
    $asPt = @(foreach ($a in @($ui)) {
        @{ id = (Get-ShortcutProp $a 'id'); nome = (Get-ShortcutProp $a 'name'); icone = (Get-ShortcutProp $a 'icon')
           passos = @(foreach ($s in (Get-ShortcutArray $a 'steps')) { @{ acao = (Get-ShortcutProp $s 'action'); valor = (Get-ShortcutProp $s 'value') } }) }
    })
    ConvertTo-ShortcutList $asPt
}

# Atalhos de agora (da seção notch já limpa)
function Get-ShortcutSettings { , @(@($script:notchSettings.atalhos)) }

# Pede confirmação no celular: tem game.on (fecha apps) ou windows.lock
function Test-ShortcutNeedsConfirm($shortcut) {
    foreach ($s in @($shortcut.passos)) { if ($s.acao -ceq 'game.on' -or $s.acao -ceq 'windows.lock') { return $true } }
    $false
}

# ---------- execução ----------

function Get-ShortcutNow { [double](& $script:SHORTCUT_CLOCK) }

function New-ShortcutFail([string]$erro) { @{ ok = $false; erro = $erro; resultado = $null } }
function New-ShortcutOk($resultado = $null) { @{ ok = $true; erro = $null; resultado = $resultado } }

# Estado para o state.get: @{ id; passo; total; erro } rodando ou por SHORTCUT_END_KEEP_S segundos depois do fim; senão $null
function Get-ShortcutState {
    $run = $script:shortcutRun
    if ($run) { return @{ id = [string]$run.id; passo = [int]([math]::Min($run.index + 1, $run.total)); total = [int]$run.total; erro = $null; fim = $false } }
    $end = $script:shortcutEnd
    if ($end -and ((Get-ShortcutNow) - $end.at) -lt $SHORTCUT_END_KEEP_S) { return @{ id = $end.id; passo = $end.passo; total = $end.total; erro = $end.erro; fim = $true } }
    $null
}

# Liga o relógio do atalho (os testes trocam por nada e chamam Update-ShortcutRun na mão)
function Start-ShortcutTimer {
    if (-not $script:shortcutTimer) {
        $script:shortcutTimer = New-Object System.Windows.Threading.DispatcherTimer
        $script:shortcutTimer.Interval = [TimeSpan]::FromMilliseconds(250)
        $script:shortcutTimer.Add_Tick({ Update-ShortcutRun })
    }
    $script:shortcutTimer.Start()
}
function Stop-ShortcutTimer { if ($script:shortcutTimer) { $script:shortcutTimer.Stop() } }

# Termina o atalho: guarda o resultado por alguns segundos e para o relógio
function Complete-ShortcutRun([string]$erro) {
    $run = $script:shortcutRun
    $script:shortcutRun = $null
    if ($run) {
        $passo = if ($erro) { [int]([math]::Min($run.index + 1, $run.total)) } else { [int]$run.total }
        $script:shortcutEnd = @{ id = [string]$run.id; passo = $passo; total = [int]$run.total; erro = $(if ($erro) { $erro } else { $null }); at = (Get-ShortcutNow) }
    }
    Stop-ShortcutTimer
}

function Write-ShortcutLog($run, [string]$action, [string]$end) {
    Write-NotchLog "Atalho: $($run.id) passo $($run.index + 1)/$($run.total) $action $end"
}

# Faz UM passo. Devolve @{ ok; erro; busy } (busy = recusou por ocupado: vale tentar de novo)
function Invoke-ShortcutStep($step) {
    $action = [string]$step.acao
    $value = $step.valor
    if ($action -ceq 'app.open') {
        if (Test-RemoteScreenBusy) { return @{ ok = $false; erro = 'jogo'; busy = $false } }
        Update-StartApps
        if (-not $script:startAppIds -or -not $script:startAppIds.ContainsKey([string]$value)) { return @{ ok = $false; erro = 'falhou'; busy = $false } }   # app desinstalado ou AppID que mudou
        try { & $script:REMOTE_LAUNCHER ([string]$value) } catch { return @{ ok = $false; erro = 'falhou'; busy = $false } }
        return @{ ok = $true; erro = $null; busy = $false }
    }
    $ctx = Get-ApiContext $action
    $plan = ConvertTo-ApiMessage $action $value $ctx
    if (-not $plan.ok) {
        $busy = $plan.erro -ceq 'falhou' -and (($action -like 'avell.*' -and $ctx.avellBusy) -or ($action -like 'game.*' -and $ctx.gameBusy))
        return @{ ok = $false; erro = [string]$plan.erro; busy = [bool]$busy }
    }
    switch ($plan.kind) {
        'ui' {
            if (Test-ModuleBlocked ([string]$plan.message.type)) { return @{ ok = $false; erro = 'modulo'; busy = $false } }
            Invoke-UiMessage ($plan.message | ConvertTo-Json -Compress -Depth 4)
        }
        'shell' { Send-ToUi $plan.message }
    }
    @{ ok = $true; erro = $null; busy = $false }
}

# O processo do passo anterior (Avell ou Modo Jogo) ainda está trabalhando?
function Test-ShortcutSettling([string]$kind) {
    if ($kind -ceq 'avell') { return [bool](Test-Running $script:avellProc) }
    if ($kind -ceq 'game') { return [bool](Test-Running $script:gameProc) }
    $false
}

# Uma volta do relógio: avança o atalho em andamento (um passo por volta, esperas sem travar a interface)
function Update-ShortcutRun {
    $run = $script:shortcutRun
    if (-not $run) { Stop-ShortcutTimer; return }
    $now = Get-ShortcutNow
    if ($run.waitUntil -gt $now -or $run.retryAt -gt $now) { return }
    if ($run.settle) {
        if (Test-ShortcutSettling $run.settle) {
            if (($now - $run.settleSince) -gt $SHORTCUT_SETTLE_MAX_S) { Write-ShortcutLog $run 'espera' 'recusado falhou'; Complete-ShortcutRun 'falhou' }
            return
        }
        $run.settle = $null
    }
    if ($run.index -ge $run.total) { Complete-ShortcutRun $null; return }
    $step = $run.steps[$run.index]
    $action = [string]$step.acao
    if ($script:gameOn -and -not $SHORTCUT_STEPS[$action].game) { Write-ShortcutLog $run $action 'recusado jogo'; Complete-ShortcutRun 'jogo'; return }
    if ($action -ceq 'wait') {
        $run.waitUntil = $now + [double]$step.valor
        Write-ShortcutLog $run $action 'ok'
        $run.index++
        return
    }
    $r = $null
    try { $r = Invoke-ShortcutStep $step } catch { $r = @{ ok = $false; erro = 'falhou'; busy = $false } }
    if ($r.ok) {
        Write-ShortcutLog $run $action 'ok'
        $run.busySince = $null
        if ($action -like 'avell.*') { $run.settle = 'avell'; $run.settleSince = $now } elseif ($action -like 'game.*') { $run.settle = 'game'; $run.settleSince = $now }
        $run.index++
        if ($run.index -ge $run.total -and -not $run.settle) { Complete-ShortcutRun $null }   # com o último da Avell/Modo Jogo, termina na volta em que o processo acabar
        return
    }
    if ($r.busy) {
        if ($null -eq $run.busySince) { $run.busySince = $now }
        if (($now - $run.busySince) -le $SHORTCUT_BUSY_MAX_S) { $run.retryAt = $now + $SHORTCUT_BUSY_RETRY_S; return }
    }
    Write-ShortcutLog $run $action "recusado $($r.erro)"
    Complete-ShortcutRun $(if ($r.erro -ceq 'jogo' -or $r.erro -ceq 'modulo') { [string]$r.erro } else { 'falhou' })
}

# Começa o atalho `id`. Devolve @{ ok; erro; resultado }: ok = começou; erro ocupado | falhou | jogo
function Start-ShortcutRun([string]$id) {
    if ($script:shortcutRun) { return (New-ShortcutFail 'ocupado') }
    $found = $null
    foreach ($a in (Get-ShortcutSettings)) { if ($a.id -ceq $id) { $found = $a; break } }
    if (-not $found) { return (New-ShortcutFail 'falhou') }
    if (Test-ShortcutSteps $found.passos) { return (New-ShortcutFail 'falhou') }
    if (($script:gameOn -or $script:fullscreen) -and -not $SHORTCUT_STEPS[[string]$found.passos[0].acao].game) { return (New-ShortcutFail 'jogo') }
    $steps = @($found.passos)
    $script:shortcutEnd = $null
    $script:shortcutRun = @{ id = $found.id; name = $found.nome; steps = $steps; total = $steps.Count; index = 0; waitUntil = 0.0; retryAt = 0.0; busySince = $null; settle = $null; settleSince = 0.0 }
    Write-NotchLog "Atalho: $($found.id) começou ($($steps.Count) passos)"
    try { Send-ToUi @{ type = 'shortcutRun'; name = [string]$found.nome; total = [int]$steps.Count } } catch {}
    Start-ShortcutTimer
    New-ShortcutOk
}

# Ponto de entrada da API (api.ps1, kind "shortcut"): ação + valor já validados -> @{ ok; erro; resultado }; nunca lança
function Invoke-ShortcutApi([string]$acao, $valor) {
    try {
        switch -CaseSensitive ($acao) {
            'shortcuts.list' {
                return (New-ShortcutOk @{ atalhos = @(foreach ($a in (Get-ShortcutSettings)) { @{ id = $a.id; nome = $a.nome; icone = $a.icone; confirmar = (Test-ShortcutNeedsConfirm $a) } }) })
            }
            'shortcut.run' { return (Start-ShortcutRun ([string]$valor)) }
            default { return (New-ShortcutFail 'acao') }
        }
    } catch {
        Write-NotchLog "Atalho ($acao): $($_.Exception.GetType().Name)"
        New-ShortcutFail 'falhou'
    }
}

# A capacidade "shortcuts": este arquivo carregou (os atalhos rodam pela API local do Windows)
function Test-ShortcutsAvailable { $true }
