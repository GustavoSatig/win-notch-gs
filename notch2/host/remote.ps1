# ---------- CELULAR: APPS E ENERGIA ----------
# Ações da API local (api.ps1) para o celular: abrir apps do Menu Iniciar, ver os apps abertos, fechar e forçar, e Suspender, Reiniciar,
# Desligar e Sair da conta com aviso de 15 s no notch (e Cancelar). A API só valida o pedido e chama Invoke-RemoteAction (switch fixo abaixo):
# nenhum nome de função, caminho ou comando vem do pedido.
# Ids: o celular só vê um id opaco (12 primeiros hex do SHA-256 de "app|<AUMID>" ou "run|<caminho do .exe em minúsculas>"); o mapa id -> alvo
#   da última lista fica só na memória deste processo. Nada de nome de app, título de janela ou caminho no log.
# Abertos: tudo o que roda na sessão (janela, bandeja e segundo plano) agrupado por app, sem o que o notch nunca fecha (lista em protected-apps.json,
#   a ponte do celular, jogos). A lista e o agrupamento ficam em remote-apps.ps1 (carregado logo depois deste arquivo).
#   Modo Jogo, tela cheia ou anti-cheat rodando: nada é lido (erro "jogo" antes de abrir qualquer processo).
# Ícone (running.icon): PNG de 32 px de um id da última lista, depois da mesma trava (jogo/anti-cheat: nada é aberto); Get-RemoteAppIcon, em remote-apps.ps1.
# Fechar: WM_CLOSE em todos os processos do grupo do app (também o da bandeja); o celular vê "Fechando…" e, passados 5 s, "Continua aberto".
# Fechar de vez: só para quem recebeu "Fechar" há 5 a 120 s e fora da lista "só fechar" (Docker); encerra o grupo todo (TerminateChecked: pid + hora de início).
#   Acesso negado (app de admin) = erro "negado". Os dois avisam a interface do PC (phoneAppClose { name; step: 'close'|'kill' }).
# Energia: contagem no notch (mensagem remotePower) com Cancelar; um pedido por vez. Origem 'celular': 15 s, no máximo 3 em 10 min (Cancelar não conta),
#   sem aviso visível (interface fora, Modo Jogo, tela cheia) não executa. Origem 'notch' (menu do próprio notch, só reiniciar, desligar e sair): 10 s, sem limite,
#   com "Agora"; vale no Modo Jogo, mas não em tela cheia (interface fora também não). Quem executa é o Invoke-PowerAction do device.ps1.
# Mensagens: host -> UI { type = 'remotePower'; action = 'sleep'|'restart'|'shutdown'|'signout'|$null; until (ms); origin = 'celular'|'notch' };
#            UI -> host: remotePowerCancel (qualquer origem), powerAsk { action = 'restart'|'shutdown'|'signout' } e powerNow {} (só origem notch)
# Contrato: CONTRATOS.md §3.1 (ações) e §2.5 (mensagens)
# Usa: Write-NotchLog, Send-ToUi, Invoke-PowerAction (device.ps1), Update-StartApps, Get-PinnedApps, Get-ExeName, Invoke-AppsAction, $script:startApps (apps.ps1),
#      Test-TrayCloseProtected, Get-TrayFreshPids, Get-TraySelfPids, $TRAY_BLOCK_EXES (tray.ps1), [Notch2.Tray.Procs],
#      $script:phoneProc (phone.ps1), $script:uiReady, $script:gameOn, $script:fullscreen
# Expõe: Invoke-RemoteAction, Start-RemotePower, Stop-RemotePower, Invoke-PowerNow, Send-RemotePower, Get-RemotePowerPending, $script:remotePowerTimer

$REMOTE_ID_PATTERN     = '^[0-9a-f]{12}\z'   # id opaco de app (\z: o $ do .NET aceitaria uma quebra de linha no fim)
$REMOTE_APPS_MAX       = 500                # apps do Iniciar na lista do celular
$REMOTE_PINNED_MAX     = 24                 # fixados na lista do celular
$REMOTE_RUNNING_MAX    = 80                 # apps abertos na lista do celular (o mesmo limite da ponte)
$REMOTE_NAME_MAX       = 60                 # tamanho máximo do nome mostrado no celular
$REMOTE_LIST_VALID_S   = 60                 # a última lista de abertos vale tanto para pedir "Fechar"
$REMOTE_FORCE_MIN_S    = 5                  # "Forçar" só depois deste tempo do "Fechar"...
$REMOTE_FORCE_MAX_S    = 120                # ... e só até este
$REMOTE_REOPEN_S       = 15                 # app que abre de novo até tanto tempo depois do "Fechar de vez" = "voltou"
$REMOTE_POWER_S        = 15                 # contagem da energia pedida pelo celular (segundos)
$LOCAL_POWER_S         = 10                 # contagem da energia pedida pelo próprio notch (segundos)
$LOCAL_POWER_ACTIONS   = 'restart', 'shutdown', 'signout'   # o que o notch pede com contagem (sleep, hibernate e lock são na hora)
$REMOTE_POWER_MAX      = 3                  # pedidos de energia ...
$REMOTE_POWER_WINDOW_S = 600                # ... a cada tantos segundos
# Jogos nunca aparecem nem fecham: o .exe do CS2 e qualquer caminho de biblioteca de jogos
$REMOTE_GAME_EXES      = 'cs2'
$REMOTE_GAME_PATHS     = '\steamapps\common\', '\epic games\', '\riot games\', '\ea games\', '\ubisoft game launcher\games\'

$script:remoteApps        = @{}   # id -> AUMID da última lista do Iniciar
$script:remoteRunning     = @{}   # id -> @{ exe; at; key; nome; protectedPids } da última lista de abertos
$script:remoteClosing     = @{}   # id -> @{ key; at; name; exe } de quem recebeu "Fechar"
$script:remoteKilled      = @{}   # id -> @{ key; at; denied; maxCreated } de quem recebeu "Fechar de vez"
$script:remotePower       = $null # contagem em andamento: @{ action; origin; deadline; stamp; until }
$script:remotePowerStamps = New-Object System.Collections.Generic.List[double]   # instantes (s) dos pedidos de energia aceitos

# Leituras e efeitos trocáveis: os testes põem dados e gravadores falsos (nenhum processo real é lido, fechado ou morto)
$script:REMOTE_SNAPSHOT  = { Read-RemoteSnapshot }                               # processos da sessão sem handle (remote-apps.ps1): @{ blocked; rows = @(Pid, ParentPid, Created, Name, Path, PrivateBytes, Windows) }
$script:REMOTE_TRAYEXES  = { Get-RemoteTrayExes }                                # .exe com ícone registrado na bandeja (minúsculas, sem ler as fotos)
$script:REMOTE_TRAYLIVE  = { Get-RemoteTrayLivePids }                            # pids com ícone ao vivo na bandeja; $null = espiã desligada
$script:REMOTE_ANTICHEAT = { Test-RemoteAnticheat }                              # anti-cheat rodando? (Toolhelp, sem abrir processo)
$script:REMOTE_CLOSER    = { param($pids) [void][Notch2.Tray.Procs]::PostClose([int[]]$pids) }   # WM_CLOSE em todas as janelas (pede para fechar, como o X)
$script:REMOTE_KILLER    = { param($procId, $created) [Notch2.RunningApps.Snapshot]::TerminateChecked([int]$procId, [long]$created) }   # encerra se ainda for o mesmo processo: 0 ok, 5 negado, 1 sumiu ou outro
$script:REMOTE_ICON      = { param($source) Get-RemoteIconPng $source }          # PNG (bytes) do ícone de shell:AppsFolder\<AUMID> ou de um .exe; $null se não deu
$script:REMOTE_LAUNCHER  = { param($aumid) Invoke-AppsAction ([pscustomobject]@{ type = 'appLaunch'; id = $aumid }) }
$script:REMOTE_CLOCK     = { [Diagnostics.Stopwatch]::GetTimestamp() / [double][Diagnostics.Stopwatch]::Frequency }   # segundos desde um ponto qualquer
$script:REMOTE_WALL      = { [DateTime]::UtcNow }                                # hora de parede (só para o "até" mostrado)

# ---------- funções puras ----------

function Get-RemoteNow { [double](& $script:REMOTE_CLOCK) }

# Id opaco de um alvo: 12 primeiros hex do SHA-256 de "<tipo>|<chave>"
function Get-RemoteId([string]$kind, [string]$key) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $hash = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes("$kind|$key")) } finally { $sha.Dispose() }
    -join ($hash[0..5] | ForEach-Object { $_.ToString('x2') })
}

# Nome para o celular: sem caracteres de controle, espaços juntos, até $REMOTE_NAME_MAX
function ConvertTo-RemoteName([string]$text) {
    $clean = (($text -replace '[\x00-\x1f\x7f-\x9f]', ' ') -replace '\s{2,}', ' ').Trim()
    if ($clean.Length -gt $REMOTE_NAME_MAX) { $clean = $clean.Substring(0, $REMOTE_NAME_MAX).TrimEnd() }
    $clean
}

# Ordena a lista pelo nome (pt-BR, sem diferenciar maiúsculas) sem mudar os objetos; $items = lista de @{ nome; ... }
function Sort-RemoteByName($items) {
    $arr = @($items)
    if ($arr.Count -lt 2) { return $arr }
    $names = New-Object string[] $arr.Count
    for ($i = 0; $i -lt $arr.Count; $i++) { $names[$i] = [string]$arr[$i].nome }
    $keys = [object[]]$arr.Clone()
    $comparer = [Collections.IComparer][StringComparer]::Create([Globalization.CultureInfo]::GetCultureInfo('pt-BR'), $true)
    [Array]::Sort([string[]]$names, [object[]]$keys, $comparer)   # as conversões escolhem a versão que reordena os dois vetores
    $keys
}

# Apps do Iniciar ($startApps = @{ id; name }) e fixados ($pinned = apps.json) -> @{ fixados = @(id); apps = @(@{ id; nome }); map = id -> AUMID }
function ConvertTo-RemoteAppList($startApps, $pinned) {
    $map = @{}
    $items = New-Object System.Collections.Generic.List[object]
    foreach ($a in @($startApps)) {
        $aumid = [string]$a.id
        $name = ConvertTo-RemoteName ([string]$a.name)
        if (-not $aumid -or -not $name) { continue }
        $id = Get-RemoteId 'app' $aumid
        if ($map.ContainsKey($id)) { continue }
        $map[$id] = $aumid
        $items.Add(@{ id = $id; nome = $name })
    }
    $sorted = @(Sort-RemoteByName $items.ToArray())
    if ($sorted.Count -gt $REMOTE_APPS_MAX) { $sorted = @($sorted[0..($REMOTE_APPS_MAX - 1)]) }
    $fixed = New-Object System.Collections.Generic.List[string]
    foreach ($p in @($pinned)) {
        $aumid = [string]$p.id
        if (-not $aumid) { continue }
        $id = Get-RemoteId 'app' $aumid
        if ($map.ContainsKey($id) -and -not $fixed.Contains($id) -and $fixed.Count -lt $REMOTE_PINNED_MAX) { $fixed.Add($id) }
    }
    @{ fixados = $fixed.ToArray(); apps = $sorted; map = $map }
}

# O notch nunca mostra nem fecha este app? $exe = caminho do .exe, $pids = processos dele, $selfPids = processos que nunca se fecham
function Test-RemoteHidden([string]$exe, [int[]]$pids = @(), [int[]]$selfPids = @()) {
    if (-not $exe -or -not $exe.Trim()) { return $true }
    if (Test-TrayCloseProtected $exe $pids $selfPids) { return $true }
    $low = $exe.ToLowerInvariant()
    if ($REMOTE_GAME_EXES -contains [IO.Path]::GetFileNameWithoutExtension($low)) { return $true }
    foreach ($part in $REMOTE_GAME_PATHS) { if ($low.Contains($part)) { return $true } }
    $false
}

# Resposta de erro das ações do celular (erro da lista do contrato: jogo, modulo, falhou, ocupado, limite, negado)
function New-RemoteFail([string]$erro) { @{ ok = $false; erro = $erro; resultado = $null } }
function New-RemoteOk($resultado = $null) { @{ ok = $true; erro = $null; resultado = $resultado } }

# ---------- leituras do Windows ----------

# Anti-cheat rodando? Lista os processos pelo Toolhelp e confere só o nome do arquivo: nenhum processo é aberto. Sem conseguir ler: trata como rodando
function Test-RemoteAnticheat {
    try {
        $want = New-Object 'System.Collections.Generic.HashSet[string]'
        $block = New-Object 'System.Collections.Generic.HashSet[string]'
        foreach ($b in $TRAY_BLOCK_EXES) { [void]$block.Add([string]$b) }
        $blocked = $false
        [void][Notch2.Tray.Procs]::SnapshotNamed($want, $block, [ref]$blocked)
        [bool]$blocked
    } catch { $true }
}

# Modo Jogo ou tela cheia (o notch está escondido ou o jogo manda): nada de aviso, nada de abrir
function Test-RemoteScreenBusy { [bool]($script:gameOn -or $script:fullscreen) }

# Modo Jogo, tela cheia ou anti-cheat: nenhuma lista de processos é lida
function Test-RemoteBlocked { (Test-RemoteScreenBusy) -or [bool](& $script:REMOTE_ANTICHEAT) }

# Processos que o "Fechar" nunca toca: o notch, o WebView2 dele e a ponte do celular (node)
function Get-RemoteSelfPids {
    $mine = New-Object System.Collections.Generic.List[int]
    foreach ($p in @(Get-TraySelfPids)) { $mine.Add([int]$p) }
    try { if ($script:phoneProc -and -not $script:phoneProc.HasExited) { $mine.Add([int]$script:phoneProc.Id) } } catch {}
    [int[]]$mine.ToArray()
}

# ---------- apps do Iniciar ----------

# Lista do Iniciar e fixados para o celular; refaz o mapa id -> AUMID
function Get-RemoteAppList {
    Update-StartApps
    $list = ConvertTo-RemoteAppList $script:startApps (Get-PinnedApps)
    $script:remoteApps = $list.map
    @{ fixados = $list.fixados; apps = $list.apps }
}

function Start-RemoteApp([string]$id) {
    if ($id -cnotmatch $REMOTE_ID_PATTERN) { return New-RemoteFail 'falhou' }
    if (Test-RemoteScreenBusy) { return New-RemoteFail 'jogo' }
    if (-not $script:remoteApps.ContainsKey($id)) { [void](Get-RemoteAppList) }   # mapa velho ou vazio: refaz
    $aumid = $script:remoteApps[$id]
    if (-not $aumid) { return New-RemoteFail 'falhou' }
    try { & $script:REMOTE_LAUNCHER $aumid } catch { Write-NotchLog "Celular (abrir app): $($_.Exception.GetType().Name)"; return New-RemoteFail 'falhou' }
    New-RemoteOk
}

# ---------- apps abertos ----------

# Apps abertos agora (janela, bandeja e segundo plano, agrupados por app): Get-RemoteRunning, em remote-apps.ps1

# Fechar e Fechar de vez (o grupo inteiro do app, com a trava e a foto nova de antes): Close-RemoteAppGroup e Stop-RemoteAppGroup, em remote-apps.ps1

# ---------- energia com contagem ----------

# Contagem em andamento para o state.get: @{ acao; ate = ISO UTC } ou $null
function Get-RemotePowerPending {
    $p = $script:remotePower
    if (-not $p) { return $null }
    @{ acao = [string]$p.action; ate = ([DateTime]$p.until).ToString('yyyy-MM-ddTHH:mm:ss.fffZ', [Globalization.CultureInfo]::InvariantCulture) }
}

# Milissegundos desde 1970 (UTC), o "até" que a interface usa para contar os segundos
function ConvertTo-RemoteEpochMs([DateTime]$utc) {
    $epoch = New-Object DateTime 1970, 1, 1, 0, 0, 0, ([DateTimeKind]::Utc)
    [long][math]::Floor(($utc - $epoch).TotalMilliseconds)
}

# Manda o estado da contagem à interface (a interface mostra o cartão; sem contagem manda action nulo e o cartão some)
function Send-RemotePower {
    $p = $script:remotePower
    try {
        if ($p) { Send-ToUi @{ type = 'remotePower'; action = [string]$p.action; until = (ConvertTo-RemoteEpochMs ([DateTime]$p.until)); origin = [string]$p.origin } }
        else { Send-ToUi @{ type = 'remotePower'; action = $null } }
    } catch {}
}

# Esta contagem não pode ser vista (e por isso não pode seguir)? Celular: Modo Jogo ou tela cheia; notch: só tela cheia (no Modo Jogo o cartão continua à vista)
function Test-RemotePowerBlocked($p) {
    if ([string]$p.origin -ceq 'notch') { return [bool]$script:fullscreen }
    Test-RemoteScreenBusy
}

# Começa a contagem de uma ação de energia ($origin 'celular' = 15 s com limite; 'notch' = 10 s, sem limite, só reiniciar/desligar/sair). Sem aviso visível não executa
function Start-RemotePower([string]$action, [string]$origin = 'celular') {
    if ($origin -cne 'notch') { $origin = 'celular' }
    if ($origin -ceq 'notch' -and $LOCAL_POWER_ACTIONS -cnotcontains $action) { Write-NotchLog 'Energia: pedido do notch recusado (ação)'; return New-RemoteFail 'acao' }
    if (-not $script:uiReady) { return New-RemoteFail 'falhou' }
    if ($origin -ceq 'notch') { if ($script:fullscreen) { return New-RemoteFail 'jogo' } } elseif (Test-RemoteScreenBusy) { return New-RemoteFail 'jogo' }
    if ($script:remotePower) { if ($origin -ceq 'notch') { Write-NotchLog "Energia: $action ignorada ($origin): já há contagem" }; return New-RemoteFail 'ocupado' }
    $now = Get-RemoteNow
    if ($origin -ceq 'celular') {
        while ($script:remotePowerStamps.Count -gt 0 -and $script:remotePowerStamps[0] -le ($now - $REMOTE_POWER_WINDOW_S)) { $script:remotePowerStamps.RemoveAt(0) }
        if ($script:remotePowerStamps.Count -ge $REMOTE_POWER_MAX) { return New-RemoteFail 'limite' }
        $script:remotePowerStamps.Add($now)
    }
    $secs = if ($origin -ceq 'notch') { $LOCAL_POWER_S } else { $REMOTE_POWER_S }
    $until = ([DateTime](& $script:REMOTE_WALL)).AddSeconds($secs)
    $script:remotePower = @{ action = $action; origin = $origin; deadline = $now + $secs; stamp = $now; until = $until }
    Send-RemotePower
    try { $script:remotePowerTimer.Start() } catch {}
    Write-NotchLog "Energia: $action em $secs s ($origin)"
    New-RemoteOk
}

# Cancela a contagem (Cancelar no notch, pc.cancel, notch fechando, interface caindo, tela cheia, Modo Jogo). Cancelar não conta no limite de 3 em 10 min.
# $onlyOrigin ('celular') = só cancela se a contagem for dessa origem (o Modo Jogo não cancela a do notch)
function Stop-RemotePower([string]$reason = '', [string]$onlyOrigin = '') {
    $p = $script:remotePower
    if ($p -and $onlyOrigin -and [string]$p.origin -cne $onlyOrigin) { return }
    try { $script:remotePowerTimer.Stop() } catch {}
    if (-not $p) { return }
    $script:remotePower = $null
    [void]$script:remotePowerStamps.Remove([double]$p.stamp)
    Send-RemotePower
    Write-NotchLog "Energia: $($p.action) cancelada ($reason)"
}

# "Agora" do cartão: executa já a contagem em andamento, só se for do notch (a do celular é ignorada)
function Invoke-PowerNow {
    $p = $script:remotePower
    if (-not $p) { return $false }
    if ([string]$p.origin -cne 'notch') { Write-NotchLog "Energia: agora ignorado ($($p.action)): contagem do celular"; return $false }
    if (-not $script:uiReady -or (Test-RemotePowerBlocked $p)) { Stop-RemotePower 'sem aviso'; return $false }
    $script:remotePower = $null
    try { $script:remotePowerTimer.Stop() } catch {}
    Send-RemotePower
    Write-NotchLog "Energia: $($p.action) agora (notch)"
    [void](Invoke-PowerAction ([string]$p.action) 'notch')
    $true
}

# A cada 250 ms enquanto há contagem: tempo acabou = executa; aviso impossível de ver = cancela
function Update-RemotePower {
    $p = $script:remotePower
    if (-not $p) { try { $script:remotePowerTimer.Stop() } catch {}; return }
    if (-not $script:uiReady -or (Test-RemotePowerBlocked $p)) { Stop-RemotePower 'sem aviso'; return }
    if ((Get-RemoteNow) -lt [double]$p.deadline) { return }
    $script:remotePower = $null
    try { $script:remotePowerTimer.Stop() } catch {}
    Send-RemotePower
    [void](Invoke-PowerAction ([string]$p.action) ([string]$p.origin))
}

$script:remotePowerTimer = New-Object System.Windows.Threading.DispatcherTimer
$script:remotePowerTimer.Interval = [TimeSpan]::FromMilliseconds(250)
$script:remotePowerTimer.Add_Tick({ Update-RemotePower })

# ---------- ponto de entrada da API ----------

# A API chama aqui com a ação já validada (lista branca e padrão do valor). Devolve @{ ok; erro; resultado }; nunca lança
function Invoke-RemoteAction([string]$acao, $valor) {
    try {
        switch -CaseSensitive ($acao) {
            'apps.list'     { return New-RemoteOk (Get-RemoteAppList) }
            'apps.launch'   { return Start-RemoteApp ([string]$valor) }
            'running.list'  { if (Test-RemoteBlocked) { return New-RemoteFail 'jogo' }; $running = Get-RemoteRunning; if ($null -eq $running) { return New-RemoteFail 'jogo' }; return New-RemoteOk $running }   # $null = a leitura achou anti-cheat ou jogo rodando
            'running.close' { return Close-RemoteAppGroup ([string]$valor) }
            'running.kill'  { return Stop-RemoteAppGroup ([string]$valor) }
            'running.icon'  { return Get-RemoteAppIcon ([string]$valor) }   # { png: base64 } de um id da última lista; nunca caminho
            'pc.cancel'     { Stop-RemotePower 'celular'; return New-RemoteOk }
            { $_ -cin 'pc.sleep', 'pc.restart', 'pc.shutdown', 'pc.signout' } { return Start-RemotePower $acao.Substring(3) }   # sleep | restart | shutdown | signout (o que o Get-PowerCommand entende)
            default { return New-RemoteFail 'acao' }
        }
    } catch {
        Write-NotchLog "Celular ($acao): $($_.Exception.GetType().Name)"
        return New-RemoteFail 'falhou'
    }
}
