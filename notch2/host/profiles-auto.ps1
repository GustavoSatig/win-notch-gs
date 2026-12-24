# ---------- PERFIS: TROCAR SOZINHO ----------
# Liga o perfil certo quando o Modo Jogo, o monitor externo ou a rede mudam (condições: campo `quando` de cada perfil; docs/planos/perfis.md §5).
# - Quem ganha: num perfil, todas as condições marcadas têm de valer. Entre perfis, Modo Jogo soma 4, rede 2 e monitor 1; a maior soma ganha e o empate segue
#   a ordem da lista. Nada casou: o `padrao`.
# - Escolha manual (`escolha { perfil; sinal }`): vale até mudar algum fato que uma condição usa (o `sinal`, um resumo deles). Fica no disco, porque ligar um
#   monitor reinicia o host. Modo Jogo é uma camada por cima, fora do sinal: ao desligar, volta a escolha de antes. Escolha feita com um perfil de jogo ligado
#   vale até o Modo Jogo desligar e vai no fim do sinal: "<sinal>+jogo:<id>" ("-" no lugar do sinal = não havia escolha antes; "?" = a rede ainda não era conhecida).
# - Só eventos: o Update-ScreenState (Modo Jogo, tela cheia), a abertura (monitores: mudar de tela reinicia o host) e o Notch2.NetworkWatch (rede; de pé só se algum
#   perfil usa rede). Os timers são de disparo único: em repouso nenhum fica ligado. Sem condição em nenhum perfil, nada disso existe.
# - Espera: Modo Jogo 2 s; rede nova 5 s; rede que sumiu 30 s; 30 s entre duas trocas sozinhas, menos as do Modo Jogo. Com o painel aberto, pedido na tela, tela
#   cheia etc. (Test-ProfileHold) a troca fica pendente e tenta de novo a cada 2 s, parada durante a tela cheia (o Update-ScreenState retoma).
# - A troca só acontece dentro de um timer (Invoke-AutoSwitch), nunca no meio do `ready` ou do Update-ScreenState.
# Rede: o id que o Windows dá a ela (NetworkItem.NetworkId), sem ler nome de Wi-Fi. O nome do perfil de conexão é só rótulo da tela.
# Log: ids de perfil, motivo e tipo de erro. Nunca nome nem id de rede, nome de monitor ou nome de perfil
# Usa:       $script:profiles, Find-Profile, ConvertTo-ProfileSection, Get-ActiveProfileId, Switch-NotchProfile, Send-Profiles (profiles.ps1); Get-ExtraProp (settings-extra.ps1);
#            Save-NoteConfigSections (config.ps1); Get-NotchMonitors (monitors.ps1); $NOT_PHYSICAL (network.ps1); $GAME_FLAG (device.ps1); $REQUESTS, $REQUEST_MAX_AGE_M (claude.ps1);
#            Notch2.NetworkWatch (watchers.cs); $win, Send-ToUi, $script:panelOpen, $script:keyboardOn (window.ps1); $script:uiReady, $script:uiAsleep, $script:uiHidden, $script:dragging,
#            $script:gameOn, $script:fullscreen, $script:fsParked, $script:displayPending, $displayTimer, $dockOpenTimer, $script:desktopAsk, $script:remotePower, $Reinicio, Write-NotchLog
# Expõe:     $PROFILE_AUTO_READY, Select-BootProfile, Sync-ProfileAuto, Stop-ProfileAuto, Set-ProfileChoice, Invoke-ProfileAutoAction
# Mensagens: profileAutoAsk, profileAuto (da interface); profileAutoState (para a interface)

$PROFILE_AUTO_READY = $true     # capacidade profilesAuto (capabilities.ps1)
$AUTO_GAME_WAIT_S    = 2        # Modo Jogo ligou ou desligou
$AUTO_NET_NEW_S      = 5        # apareceu uma rede que alguma condição usa
$AUTO_NET_GONE_S     = 30       # sumiu a rede, ou o notch abriu com ela ainda subindo
$AUTO_MIN_GAP_S      = 30       # entre duas trocas sozinhas (menos as do Modo Jogo)
$AUTO_RETRY_S        = 2        # troca pendente: tenta de novo
$AUTO_NET_FRESH_S    = 10       # leitura da rede reaproveitada pela tela Perfis
$AUTO_LATE_S         = 5        # timer que disparou mais atrasado que isso: o PC dormiu no meio, a espera recomeça

# Pontos de troca (os testes põem falsos)
$script:AUTO_CLOCK    = { [Diagnostics.Stopwatch]::GetTimestamp() / [double][Diagnostics.Stopwatch]::Frequency }   # segundos; continua contando com o PC suspenso
$script:AUTO_NETWORKS = { Read-AutoNetworks }                                                                      # @{ list = @(@{ id; name }) } ou $null (não deu para ler)
$script:AUTO_TIMER    = { param([scriptblock]$onTick) $timer = New-Object System.Windows.Threading.DispatcherTimer; $timer.Add_Tick($onTick); $timer }
$script:AUTO_NETWATCH = { New-Object Notch2.NetworkWatch($win.Dispatcher, [Action]{ Receive-AutoNetwork }) }

$script:autoTimers    = @{}      # 'game' | 'net' | 'retry' -> DispatcherTimer (criado na primeira vez que precisa)
$script:autoGame      = $false   # Modo Jogo, depois da espera
$script:autoMonitors  = @()      # telas: @{ key; name; external }
$script:autoNetFacts  = $null    # redes ativas depois da espera (@{ list }); $null = ainda não se sabe (nada usa rede, ou o notch abriu com ela subindo)
$script:autoNetSeen   = $null    # redes da última leitura (@{ list })
$script:autoNetReadAt = 0.0      # quando a tela Perfis leu (relógio)
$script:autoNetWaitFor = $null   # o que a espera da rede em andamento está confirmando (Get-AutoNetSignal)
$script:autoNetDueAt  = 0.0      # quando ela devia acabar (relógio)
$script:autoNetDirty  = $false   # a rede mudou em tela cheia: lê ao sair
$script:autoNetWatch  = $null    # Notch2.NetworkWatch
$script:autoLastAt    = $null    # última troca sozinha (relógio)
$script:autoHolding   = $null    # o que segura a troca pendente
$script:autoBusy      = $false   # trocando agora
$script:autoStateSent = ''       # último profileAutoState mandado ('' = a tela ainda não pediu)

# ----- decidir (funções puras) -----

function Test-AutoCondition($when) { [bool]($when.jogo -or $when.monitor -or $when.rede) }
# Alguma condição em algum perfil? Sem nenhuma, trocar sozinho não faz nada
function Test-AutoUsed($section) {
    if ($section) { foreach ($entry in $section.lista) { if (Test-AutoCondition $entry.quando) { return $true } } }
    $false
}
function Test-AutoNetUsed($section) {
    if ($section) { foreach ($entry in $section.lista) { if ($entry.quando.rede) { return $true } } }
    $false
}

# Fatos: @{ game = booleano; monitors = @(@{ key; external }); networks = @{ list = @(@{ id }) } ou $null }
function Test-AutoMonitor($monitors, $want) {
    foreach ($m in $monitors) { if ($want -is [string]) { if ($m.external) { return $true } } elseif ($m.key -ceq $want.chave) { return $true } }
    $false
}
function Test-AutoNetwork($networks, [string]$id) {
    if ($networks) { foreach ($n in $networks.list) { if ($n.id -eq $id) { return $true } } }
    $false
}

# Soma do perfil com estes fatos: 0 = não casa (sem condição, ou alguma marcada não vale)
function Get-AutoScore($when, $facts) {
    $score = 0
    if ($when.jogo) { if (-not $facts.game) { return 0 }; $score += 4 }
    if ($when.rede) { if (-not (Test-AutoNetwork $facts.networks $when.rede.id)) { return 0 }; $score += 2 }
    if ($when.monitor) { if (-not (Test-AutoMonitor $facts.monitors $when.monitor)) { return 0 }; $score += 1 }
    $score
}

# O perfil de maior soma: @{ id; reason; game } ou $null se nenhum casa. reason: 'game', 'network' e 'monitor' juntos por '+'
function Get-AutoWinner($section, $facts) {
    $best = $null; $top = 0
    foreach ($entry in $section.lista) {
        $score = Get-AutoScore $entry.quando $facts
        if ($score -gt $top) { $top = $score; $best = $entry }
    }
    if (-not $best) { return $null }
    $why = @(if ($best.quando.jogo) { 'game' }; if ($best.quando.rede) { 'network' }; if ($best.quando.monitor) { 'monitor' })
    @{ id = $best.id; reason = ($why -join '+'); game = [bool]$best.quando.jogo }
}

# Só a parte da rede: quais das redes usadas em condições estão ativas
function Get-AutoNetSignal($section, $networks) {
    $used = @(foreach ($entry in $section.lista) { if ($entry.quando.rede) { $entry.quando.rede.id.ToLowerInvariant() } })
    (@($used | Sort-Object -Unique | ForEach-Object { "$_=$([int](Test-AutoNetwork $networks $_))" }) -join ';')
}

# Os fatos que alguma condição usa, sem o Modo Jogo: "s;<8 hex do fato>=<0|1>;..." (o fato em resumo: o id da rede e a chave do monitor não se repetem no arquivo)
function Get-AutoSignal($section, $facts) {
    $parts = @(foreach ($entry in $section.lista) {
        $want = $entry.quando.monitor
        if ($want -is [string]) { "$(Get-AutoFactKey 'any')=$([int](Test-AutoMonitor $facts.monitors $want))" }
        elseif ($want) { "$(Get-AutoFactKey "monitor $($want.chave)")=$([int](Test-AutoMonitor $facts.monitors $want))" }
        if ($entry.quando.rede) { "$(Get-AutoFactKey "net $($entry.quando.rede.id.ToLowerInvariant())")=$([int](Test-AutoNetwork $facts.networks $entry.quando.rede.id))" }
    })
    @(@('s') + @($parts | Sort-Object -Unique)) -join ';'
}
function Get-AutoFactKey([string]$text) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $bytes = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($text)) } finally { $sha.Dispose() }
    -join ($bytes[0..3] | ForEach-Object { $_.ToString('x2') })
}

# Nenhum fato mudou entre os dois sinais? Só contam os que estão nos dois: apagar um perfil tira fatos e não pode derrubar a escolha
function Test-AutoSignalSame([string]$saved, [string]$now) {
    if ($saved -cne 's' -and -not $saved.StartsWith('s;')) { return $false }
    $current = @{}
    foreach ($part in $now.Split(';')) { $pair = $part.Split('='); if ($pair.Count -eq 2) { $current[$pair[0]] = $pair[1] } }
    foreach ($part in $saved.Split(';')) { $pair = $part.Split('='); if ($pair.Count -eq 2 -and $current.ContainsKey($pair[0]) -and $current[$pair[0]] -cne $pair[1]) { return $false } }
    $true
}

# `escolha` -> @{ profile; base = sinal da escolha de fora do jogo ('' = não há); game = id escolhido durante o jogo ('' = não há) }
function Split-AutoChoice($choice) {
    $signal = [string](Get-ExtraProp $choice 'sinal')
    $at = $signal.IndexOf('+jogo:')
    $base = $signal; $gameId = ''
    if ($at -ge 0) { $base = $signal.Substring(0, $at); $gameId = $signal.Substring($at + 6) }
    if ($base -ceq '-') { $base = '' }
    @{ profile = [string](Get-ExtraProp $choice 'perfil'); base = $base; game = $gameId }
}

# O contrário: @{ perfil; sinal } ou $null quando não sobra escolha nenhuma
function Join-AutoChoice($parts) {
    if (-not $parts.base -and -not $parts.game) { return $null }
    $who = $parts.profile; $signal = $parts.base
    if (-not $signal) { $who = $parts.game; $signal = '-' }
    if ($parts.game) { $signal += '+jogo:' + $parts.game }
    [ordered]@{ perfil = $who; sinal = $signal }
}

function Set-AutoChoice($section, $parts) {
    $choice = Join-AutoChoice $parts
    if ($choice) { $section['escolha'] = $choice } else { $section.Remove('escolha') }
}

# A escolha manual de fora do jogo ainda vale? $seen: os fatos com a última leitura da rede (escolha feita enquanto a rede ainda está em espera)
function Test-AutoChoice($section, $parts, $facts, $seen) {
    if (-not $parts.base -or -not (Find-Profile $section $parts.profile)) { return $false }
    ($parts.base -ceq '?') -or (Test-AutoSignalSame $parts.base (Get-AutoSignal $section $facts)) -or (Test-AutoSignalSame $parts.base (Get-AutoSignal $section $seen))
}

# Que perfil devia estar ligado: @{ id; reason; game }. reason também pode ser 'manual' e 'fallback'
function Get-AutoTarget($section, $facts, $seen) {
    $parts = Split-AutoChoice $section.escolha
    $winner = Get-AutoWinner $section $facts
    if ($winner -and $winner.game) {
        if ($parts.game -and (Find-Profile $section $parts.game)) { return @{ id = $parts.game; reason = 'manual'; game = $true } }
        return $winner
    }
    if (Test-AutoChoice $section $parts $facts $seen) { return @{ id = $parts.profile; reason = 'manual'; game = $false } }
    if ($winner) { return $winner }
    @{ id = $section.padrao; reason = 'fallback'; game = $false }
}

# ----- fatos de agora -----

# Redes ativas de placa de verdade (cabo e Wi-Fi), sem VPN nem placa virtual: @{ list = @(@{ id; name }) } ou $null se o Windows não deixou ler (~0,15 s)
function Read-AutoNetworks {
    try {
        $null = [Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType = WindowsRuntime]
        $physical = @{}
        foreach ($nic in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) { if ($nic.Description -notmatch $NOT_PHYSICAL) { $physical[$nic.Id.Trim('{}')] = $true } }
        $found = New-Object System.Collections.ArrayList
        $known = @{}
        foreach ($link in [Windows.Networking.Connectivity.NetworkInformation]::GetConnectionProfiles()) {
            if ("$($link.GetNetworkConnectivityLevel())" -eq 'None') { continue }
            $adapter = $link.NetworkAdapter
            if (-not $adapter -or $adapter.IanaInterfaceType -notin 6, 71 -or -not $physical.ContainsKey("$($adapter.NetworkAdapterId)")) { continue }   # 6 = cabo, 71 = Wi-Fi
            $id = "$($adapter.NetworkItem.NetworkId)".ToLowerInvariant()
            if ($id.Length -ne 36 -or $known.ContainsKey($id)) { continue }
            $known[$id] = $true
            $label = ''
            try { $label = ([string]$link.ProfileName -replace '\p{Cc}', '').Trim() } catch {}
            if (-not $label) { $label = "Rede $($found.Count + 1)" }
            if ($label.Length -gt 80) { $label = $label.Substring(0, 80) }
            [void]$found.Add(@{ id = $id; name = $label })
        }
        @{ list = [object[]]$found.ToArray() }
    } catch {
        Write-NotchLog "Perfis: não deu para ler as redes ($($_.Exception.GetType().Name))"
        $null
    }
}

# 'principal' é a tela de reserva do Get-NotchMonitors quando o C# não compila: não dá para saber se é externa
function Update-AutoMonitors {
    $script:autoMonitors = @(foreach ($m in @(Get-NotchMonitors)) { @{ key = [string]$m.key; name = [string]$m.name; external = (-not $m.internal -and $m.key -cne 'principal') } })
}

function Get-AutoFacts { @{ game = [bool]$script:autoGame; monitors = $script:autoMonitors; networks = $script:autoNetFacts } }
function Get-AutoSeen {
    $networks = $script:autoNetSeen
    if ($null -eq $networks) { $networks = $script:autoNetFacts }
    @{ game = [bool]$script:gameOn; monitors = $script:autoMonitors; networks = $networks }
}

# Alguma condição usa rede e ainda não se sabe em qual o PC está
function Test-AutoNetUnknown { ($null -eq $script:autoNetFacts) -and (Test-AutoNetUsed $script:profiles) }

# ----- timers e vigia -----

function Start-AutoTimer([string]$name, [double]$seconds) {
    if (-not $script:autoTimers[$name]) {
        $onTick = switch ($name) { 'game' { { Complete-AutoGame } } 'net' { { Complete-AutoNetwork } } default { { Invoke-AutoSwitch } } }
        $script:autoTimers[$name] = & $script:AUTO_TIMER $onTick
    }
    $timer = $script:autoTimers[$name]
    $timer.Stop(); $timer.Interval = [TimeSpan]::FromSeconds($seconds); $timer.Start()
}
function Stop-AutoTimer([string]$name) { if ($script:autoTimers[$name]) { $script:autoTimers[$name].Stop() } }
function Test-AutoTimer([string]$name) { [bool]($script:autoTimers[$name] -and $script:autoTimers[$name].IsEnabled) }

# O vigia da rede fica de pé só enquanto alguma condição usa rede
function Sync-AutoNetWatch {
    if (Test-AutoNetUsed $script:profiles) {
        if (-not $script:autoNetWatch) { try { $script:autoNetWatch = & $script:AUTO_NETWATCH } catch { Write-NotchLog "Perfis: vigia da rede ($($_.Exception.GetType().Name))" } }
        return
    }
    $watch = $script:autoNetWatch
    $script:autoNetWatch = $null; $script:autoNetFacts = $null; $script:autoNetWaitFor = $null; $script:autoNetDirty = $false
    Stop-AutoTimer 'net'
    if ($watch) { try { $watch.Dispose() } catch {} }
}

function Start-AutoNetWait([string]$signal, [double]$seconds) {
    $script:autoNetWaitFor = $signal
    $script:autoNetDueAt = (& $script:AUTO_CLOCK) + $seconds
    Start-AutoTimer 'net' $seconds
}

# A rede mudou (vigia, saída da tela cheia ou leitura da tela Perfis, que já traz $Seen): começa, mantém ou cancela a espera
function Receive-AutoNetwork($Seen = $null) {
    try {
        Sync-AutoNetWatch
        if (-not $script:autoNetWatch -and -not (Test-AutoNetUsed $script:profiles)) { return }
        if (-not $Seen) {
            if ($script:fullscreen) { $script:autoNetDirty = $true; return }
            $Seen = & $script:AUTO_NETWORKS
            if (-not $Seen) { return }   # não deu para ler: fica o que se sabia
        }
        $script:autoNetDirty = $false
        $script:autoNetSeen = $Seen
        $signal = Get-AutoNetSignal $script:profiles $Seen
        if ($null -ne $script:autoNetFacts -and $signal -ceq (Get-AutoNetSignal $script:profiles $script:autoNetFacts)) {   # nada que importe mudou, ou a rede piscou e voltou
            $script:autoNetFacts = $Seen; $script:autoNetWaitFor = $null
            Stop-AutoTimer 'net'
            return
        }
        if ((Test-AutoTimer 'net') -and $signal -ceq $script:autoNetWaitFor) { return }
        $isNew = $false
        foreach ($entry in $script:profiles.lista) {
            if ($entry.quando.rede -and (Test-AutoNetwork $Seen $entry.quando.rede.id) -and -not (Test-AutoNetwork $script:autoNetFacts $entry.quando.rede.id)) { $isNew = $true }
        }
        Start-AutoNetWait $signal $(if ($isNew) { $AUTO_NET_NEW_S } else { $AUTO_NET_GONE_S })
    } catch { Write-NotchLog "Perfis: rede ($($_.Exception.GetType().Name))" }
}

# Fim da espera da rede: lê de novo e, se continua como estava, passa a valer
function Complete-AutoNetwork {
    Stop-AutoTimer 'net'
    try {
        if (-not (Test-AutoNetUsed $script:profiles)) { Sync-AutoNetWatch; return }
        if ($script:fullscreen) { $script:autoNetWaitFor = $null; $script:autoNetDirty = $true; return }
        if ((& $script:AUTO_CLOCK) -gt $script:autoNetDueAt + $AUTO_LATE_S) { Start-AutoNetWait $script:autoNetWaitFor $AUTO_NET_GONE_S; return }   # o PC dormiu no meio: a rede pode estar voltando
        $Seen = & $script:AUTO_NETWORKS
        if (-not $Seen) {
            if ($null -ne $script:autoNetFacts) { $script:autoNetWaitFor = $null; return }
            $Seen = @{ list = @() }   # aberto há 30 s e o Windows não deixa ler: as condições de rede não casam, as outras seguem
        }
        if ((Get-AutoNetSignal $script:profiles $Seen) -cne $script:autoNetWaitFor) { $script:autoNetWaitFor = $null; Receive-AutoNetwork $Seen; return }
        $script:autoNetSeen = $Seen; $script:autoNetFacts = $Seen; $script:autoNetWaitFor = $null
        Update-AutoChoice
        Invoke-AutoSwitch
    } catch { Write-NotchLog "Perfis: rede ($($_.Exception.GetType().Name))" }
}

# Fim da espera do Modo Jogo
function Complete-AutoGame {
    Stop-AutoTimer 'game'
    try {
        $script:autoGame = [bool]$script:gameOn
        if (-not (Test-AutoUsed $script:profiles)) { return }
        Update-AutoChoice
        Invoke-AutoSwitch
    } catch { Write-NotchLog "Perfis: Modo Jogo ($($_.Exception.GetType().Name))" }
}

# ----- escolha manual -----

# Tira a escolha que venceu (os fatos mudaram, ou o Modo Jogo desligou) e assina a que foi feita antes de a rede ser conhecida.
# -NoSave: só na memória (na abertura, quando a troca que vem logo depois já grava)
function Update-AutoChoice([switch]$NoSave) {
    if (-not $script:profiles -or -not $script:profiles['escolha'] -or (Test-AutoNetUnknown)) { return }
    $before = $script:profiles['escolha']
    $parts = Split-AutoChoice $before
    $facts = Get-AutoFacts
    if (-not $script:autoGame -and -not $script:gameOn) { $parts.game = '' }
    if ($parts.base -ceq '?') { $parts.base = Get-AutoSignal $script:profiles $facts }
    if (-not (Test-AutoChoice $script:profiles $parts $facts (Get-AutoSeen))) { $parts.base = '' }
    $after = Join-AutoChoice $parts
    if ($after -and $after.perfil -ceq $before.perfil -and $after.sinal -ceq $before.sinal) { return }
    Set-AutoChoice $script:profiles $parts
    if (-not $NoSave) { Save-NoteConfigSections ([ordered]@{ perfis = $script:profiles }) }
}

# Escolha manual do perfil $id: anota em $section (cópia de "perfis" que será gravada logo em seguida) o campo `escolha`
function Set-ProfileChoice($section, [string]$id) {
    if (-not (Test-AutoUsed $section)) { $section.Remove('escolha'); return }
    $seen = Get-AutoSeen
    $winner = Get-AutoWinner $section $seen
    if ($winner -and $winner.game) {   # camada do jogo: a escolha de antes fica guardada embaixo
        $parts = Split-AutoChoice $section['escolha']
        $parts.game = $(if ($id -ceq $winner.id) { '' } else { $id })
        Set-AutoChoice $section $parts
        return
    }
    $signal = '?'
    if ($null -ne $script:autoNetFacts -or -not (Test-AutoNetUsed $section)) { $signal = Get-AutoSignal $section $seen }
    Set-AutoChoice $section @{ profile = $id; base = $signal; game = '' }
}

# ----- trocar -----

# Por que não dá para trocar agora ($null = dá): trocar pode recriar a janela do dock, mudar a área útil e recolher o que está na tela.
# Só estado do próprio host e a pasta de pedidos: não abre outro processo
function Test-ProfileHold {
    if ($script:fullscreen) { return 'fullscreen' }
    if ($script:fsParked) { return 'parked' }        # jogo minimizado: mexer na reserva do dock desloca o mouse dele
    if (-not $script:uiReady) { return 'ui' }
    if ($script:uiAsleep -or $script:uiHidden) { return 'sleep' }
    if ($script:displayPending -or ($displayTimer -and $displayTimer.IsEnabled)) { return 'displays' }   # as telas mudaram: o host vai reiniciar e decide ao abrir
    if ($script:panelOpen) { return 'panel' }
    if ($script:keyboardOn) { return 'keyboard' }
    if ($script:dragging) { return 'drag' }
    if ($dockOpenTimer -and $dockOpenTimer.IsEnabled) { return 'dock' }                                  # o dock de "Os dois" ainda está abrindo
    if ($script:remotePower) { return 'power' }
    if ($script:desktopAsk -and $script:desktopAsk.Current) { return 'ask' }
    if ($REQUESTS -and [IO.Directory]::Exists($REQUESTS)) {
        $oldest = [DateTime]::UtcNow.AddMinutes(-$REQUEST_MAX_AGE_M)   # pedido órfão não segura
        foreach ($file in [IO.Directory]::GetFiles($REQUESTS, '*.json')) { if ([IO.File]::GetLastWriteTimeUtc($file) -gt $oldest) { return 'ask' } }
    }
    $null
}

# Confere o perfil que devia estar ligado e troca, ou deixa pendente. É o único lugar que troca sozinho, e só é chamado por timer
function Invoke-AutoSwitch {
    if ($script:autoBusy) { return }
    $script:autoBusy = $true
    try {
        Stop-AutoTimer 'retry'
        $script:autoHolding = $null
        if (-not (Test-AutoUsed $script:profiles) -or (Test-AutoNetUnknown)) { return }
        $target = Get-AutoTarget $script:profiles (Get-AutoFacts) (Get-AutoSeen)
        $active = Find-Profile $script:profiles $script:profiles.ativo
        if ($target.id -ceq $active.id) { return }
        $hold = Test-ProfileHold
        $wait = $AUTO_RETRY_S
        if (-not $hold -and -not $target.game -and -not $active.quando.jogo -and $null -ne $script:autoLastAt) {
            $left = $script:autoLastAt + $AUTO_MIN_GAP_S - (& $script:AUTO_CLOCK)
            if ($left -gt 0) { $hold = 'interval'; $wait = $left }
        }
        if ($hold) {
            $script:autoHolding = $hold
            if ($hold -cnotin 'fullscreen', 'parked', 'ui') { Start-AutoTimer 'retry' $wait }   # estes três acabam num Update-ScreenState, que retoma
            return
        }
        $startedAt = & $script:AUTO_CLOCK
        $script:autoLastAt = $startedAt
        [void](Switch-NotchProfile $target.id $target.reason)
        Write-NotchLog ('Perfis: troca sozinha em {0} ms' -f [int](((& $script:AUTO_CLOCK) - $startedAt) * 1000))
    } catch { Write-NotchLog "Perfis: trocar sozinho ($($_.Exception.GetType().Name))" }
    finally { $script:autoBusy = $false; Send-ProfileAutoState }
}

# Fim de Update-ScreenState: Modo Jogo, tela cheia ou telas mudaram. Só arma timers (roda também no meio do `ready`)
function Sync-ProfileAuto {
    try {
        if (-not (Test-AutoUsed $script:profiles)) {
            $script:autoGame = [bool]$script:gameOn; $script:autoHolding = $null
            foreach ($name in @($script:autoTimers.Keys)) { Stop-AutoTimer $name }
            Sync-AutoNetWatch
            return
        }
        if ([bool]$script:gameOn -eq $script:autoGame) { Stop-AutoTimer 'game' } elseif (-not (Test-AutoTimer 'game')) { Start-AutoTimer 'game' $AUTO_GAME_WAIT_S }
        if ($script:autoNetDirty -and -not $script:fullscreen) { Receive-AutoNetwork }
        if ($script:fullscreen -or $script:fsParked) { Stop-AutoTimer 'retry'; return }
        if ((Test-AutoTimer 'retry') -or (Test-AutoNetUnknown)) { return }
        if ((Get-AutoTarget $script:profiles (Get-AutoFacts) (Get-AutoSeen)).id -cne $script:profiles.ativo) { Start-AutoTimer 'retry' $AUTO_RETRY_S }
    } catch { Write-NotchLog "Perfis: trocar sozinho ($($_.Exception.GetType().Name))" }
}

# Na abertura, entre a leitura dos ajustes e a hora de aplicá-los: decide o perfil antes de desenhar
function Select-BootProfile {
    $script:autoNetFacts = $null; $script:autoNetSeen = $null; $script:autoNetWaitFor = $null; $script:autoNetDirty = $false
    $script:autoLastAt = $null; $script:autoHolding = $null; $script:autoStateSent = ''
    try {
        $script:autoGame = [bool]($GAME_FLAG -and [IO.File]::Exists($GAME_FLAG))
        if (-not (Test-AutoUsed $script:profiles)) { return }
        Update-AutoMonitors
        if (Test-AutoNetUsed $script:profiles) {
            Sync-AutoNetWatch
            $script:autoNetSeen = & $script:AUTO_NETWORKS
            # Vale já: uma rede das condições está de pé, ou o host só reiniciou e há rede. Senão ela pode estar subindo: fica o perfil salvo por até 30 s
            $active = 0
            if ($script:autoNetSeen) { $active = @($script:autoNetSeen.list).Count }
            $signal = Get-AutoNetSignal $script:profiles $script:autoNetSeen
            if ($signal -match '=1(;|$)' -or ($Reinicio -and $active)) { $script:autoNetFacts = $script:autoNetSeen }
            else { Start-AutoNetWait $signal $AUTO_NET_GONE_S; return }
        }
        $was = $script:profiles['escolha']
        Update-AutoChoice -NoSave
        $target = Get-AutoTarget $script:profiles (Get-AutoFacts) (Get-AutoSeen)
        if ($target.id -ceq $script:profiles.ativo) {
            if (-not [object]::ReferenceEquals($was, $script:profiles['escolha'])) { Save-NoteConfigSections ([ordered]@{ perfis = $script:profiles }) }
            return
        }
        if (Switch-NotchProfile $target.id $target.reason -Boot) { $script:autoLastAt = & $script:AUTO_CLOCK }
    } catch { Write-NotchLog "Perfis: escolher na abertura ($($_.Exception.GetType().Name))" }
}

# Notch fechando: para timers e vigia
function Stop-ProfileAuto {
    foreach ($name in @($script:autoTimers.Keys)) { Stop-AutoTimer $name }
    $watch = $script:autoNetWatch
    $script:autoNetWatch = $null
    if ($watch) { try { $watch.Dispose() } catch {} }
}

# ----- a tela -----

# profileAutoState: o que dá para escolher agora, por que o perfil atual está ligado e o que segura a troca pendente. Depois do primeiro pedido da tela, vai quando muda
function Send-ProfileAutoState([switch]$Force) {
    if (-not $Force -and -not $script:autoStateSent) { return }
    try {
        $reason = $null; $holding = $null
        if (Test-AutoUsed $script:profiles) {
            if (Test-AutoNetUnknown) { $holding = 'network' }
            else {
                $target = Get-AutoTarget $script:profiles (Get-AutoFacts) (Get-AutoSeen)
                if ($target.id -ceq $script:profiles.ativo) { $reason = $target.reason }
                else { $holding = Test-ProfileHold; if (-not $holding) { $holding = $script:autoHolding } }
            }
        }
        $monitors = New-Object System.Collections.ArrayList
        foreach ($m in $script:autoMonitors) { if ($m.external) { [void]$monitors.Add(@{ key = $m.key; name = $m.name }) } }
        $networks = New-Object System.Collections.ArrayList
        if ($script:autoNetSeen) { foreach ($n in $script:autoNetSeen.list) { [void]$networks.Add(@{ id = $n.id; name = $n.name }) } }
        $signature = "$reason|$holding|$(@($monitors | ForEach-Object { $_.key + '=' + $_.name }) -join ';')|$(@($networks | ForEach-Object { $_.id + '=' + $_.name }) -join ';')"
        if (-not $Force -and $signature -ceq $script:autoStateSent) { return }
        $script:autoStateSent = $signature
        Send-ToUi @{ type = 'profileAutoState'; monitors = [object[]]$monitors.ToArray(); networks = [object[]]$networks.ToArray(); reason = $reason; holding = $holding }
    } catch { Write-NotchLog "Perfis: estado da troca ($($_.Exception.GetType().Name))" }
}

# Telas e redes de agora, para a tela Perfis. Com o vigia de pé a última leitura está em dia; sem ele, relê se tem mais de 10 s
function Update-AutoSeen {
    Update-AutoMonitors
    $now = & $script:AUTO_CLOCK
    if ($script:autoNetSeen -and (($script:autoNetWatch -and -not $script:autoNetDirty) -or $now -lt $script:autoNetReadAt + $AUTO_NET_FRESH_S)) { return }
    $Seen = & $script:AUTO_NETWORKS
    if (-not $Seen) { return }
    $script:autoNetReadAt = $now
    if (Test-AutoNetUsed $script:profiles) { Receive-AutoNetwork $Seen } else { $script:autoNetSeen = $Seen }
}

# Condições vindas da tela -> `quando`. Só entra monitor ligado agora (ou o que já estava guardado) e rede ativa agora; valor desconhecido mantém o guardado
function ConvertFrom-UiProfileWhen($raw, $kept) {
    $next = [ordered]@{ jogo = $kept.jogo; monitor = $kept.monitor; rede = $kept.rede }
    $game = Get-ExtraProp $raw 'game'
    if ($game -is [bool]) { $next.jogo = $game }
    $monitor = Get-ExtraProp $raw 'monitor'
    if ($null -eq $monitor) { $next.monitor = $null }
    elseif ($monitor -is [string] -and $monitor -ceq 'any') { $next.monitor = 'qualquer' }
    elseif ($monitor -is [string]) { foreach ($m in $script:autoMonitors) { if ($m.external -and $m.key -ceq $monitor) { $next.monitor = [ordered]@{ chave = $m.key; nome = $m.name } } } }
    $network = Get-ExtraProp $raw 'network'
    if ($null -eq $network) { $next.rede = $null }
    elseif ($network -is [string] -and $script:autoNetSeen) { foreach ($n in $script:autoNetSeen.list) { if ($n.id -eq $network) { $next.rede = [ordered]@{ id = $n.id; nome = $n.name } } } }
    $next
}

# Grava as condições do perfil. Mudar uma condição não pode trocar o perfil da pessoa por acaso: o de agora vira a escolha manual, menos quando
# foi o próprio pedido que mandou trocar (as condições novas deste perfil já casam, ou ele acabou de virar o padrão). Devolve o motivo da recusa ou ''
function Save-ProfileAuto([string]$id, $rawWhen, $asFallback) {
    $current = Find-Profile $script:profiles $id
    if (-not $current -or -not ($rawWhen -is [System.Management.Automation.PSCustomObject])) { return 'missing' }
    $choice = Split-AutoChoice $script:profiles['escolha']
    $hadChoice = Test-AutoChoice $script:profiles $choice (Get-AutoFacts) (Get-AutoSeen)
    $before = ConvertTo-NoteJson $current.quando
    $next = ConvertTo-ProfileSection $script:profiles
    $entry = Find-Profile $next $id
    $entry.quando = ConvertFrom-UiProfileWhen $rawWhen $entry.quando
    $newFallback = $asFallback -is [bool] -and $asFallback -and $next.padrao -cne $id
    if ($newFallback) { $next.padrao = $id }
    $script:profiles = $next
    if ((Test-AutoNetUsed $next) -and $null -eq $script:autoNetFacts -and $script:autoNetSeen -and -not (Test-AutoTimer 'net')) { $script:autoNetFacts = $script:autoNetSeen }   # primeira condição de rede: a de agora já vale
    Sync-AutoNetWatch
    if ($script:autoNetSeen) { Receive-AutoNetwork $script:autoNetSeen }

    $next.Remove('escolha')
    if (Test-AutoUsed $next) {
        $facts = Get-AutoSeen
        $winner = Get-AutoWinner $next $facts
        $inGame = [bool]($winner -and $winner.game)
        $changed = (ConvertTo-NoteJson $entry.quando) -cne $before
        $takesOver = ($changed -and $winner -and $winner.id -ceq $id) -or ($newFallback -and -not $winner)
        $parts = @{ profile = $choice.profile; base = ''; game = $choice.game }
        if ($takesOver -and $inGame) { $parts.game = '' }
        if (-not $hadChoice -and -not $inGame -and (Get-AutoTarget $next $facts $facts).id -cne $next.ativo) { $parts.profile = $next.ativo; $hadChoice = $true }
        if ($hadChoice -and ($inGame -or -not $takesOver)) {
            $parts.base = '?'
            if (-not (Test-AutoNetUnknown)) { $parts.base = Get-AutoSignal $next $facts }
        }
        Set-AutoChoice $next $parts
    }
    Save-NoteConfigSections ([ordered]@{ perfis = $next })
    Sync-ProfileAuto
    ''
}

function Invoke-ProfileAutoAction($msg) {
    if ([string]$msg.type -ceq 'profileAutoAsk') { Update-AutoSeen; Sync-ProfileAuto; Send-ProfileAutoState -Force; return }
    if ([string]$msg.type -cne 'profileAuto') { return }
    Update-AutoSeen
    Send-Profiles (Save-ProfileAuto ([string]$msg.id) $msg.when $msg.fallback)
    Send-ProfileAutoState -Force
}
