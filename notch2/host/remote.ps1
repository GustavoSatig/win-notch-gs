# ---------- CELULAR: APPS E ENERGIA ----------
# Ações da API local (api.ps1) para o celular: abrir apps do Menu Iniciar, ver os apps abertos, fechar e forçar, e Suspender, Reiniciar,
# Desligar e Sair da conta com aviso de 15 s no notch (e Cancelar). A API só valida o pedido e chama Invoke-RemoteAction (switch fixo abaixo):
# nenhum nome de função, caminho ou comando vem do pedido.
# Ids: o celular só vê um id opaco (12 primeiros hex do SHA-256 de "app|<AUMID>" ou "run|<caminho do .exe em minúsculas>"); o mapa id -> alvo
#   da última lista fica só na memória deste processo. Nada de nome de app, título de janela ou caminho no log.
# Abertos: processos com janela do Alt+Tab, agrupados por .exe, sem o que o notch nunca fecha (Test-TrayCloseProtected, a ponte do celular, jogos).
#   Modo Jogo, tela cheia ou anti-cheat rodando: nada é lido (erro "jogo" antes de abrir qualquer processo).
# Forçar: só para quem recebeu "Fechar" há 5 a 120 s e continua vivo. Acesso negado (app de admin) = erro "negado".
# Energia: contagem de 15 s no notch (mensagem remotePower) com Cancelar; um pedido por vez; no máximo 3 em 10 min (Cancelar não conta).
#   Sem aviso visível (interface fora, Modo Jogo, tela cheia) não executa. Quem executa é o Invoke-PowerAction do device.ps1.
# Mensagens: host -> UI { type = 'remotePower'; action = 'sleep'|'restart'|'shutdown'|'signout'|$null; until (ms); origin }; UI -> host: remotePowerCancel
# Contrato: CONTRATOS.md §3.1 (ações) e §2.5 (mensagens)
# Usa: Write-NotchLog, Send-ToUi, Invoke-PowerAction (device.ps1), Update-StartApps, Get-PinnedApps, Get-ExeName, Invoke-AppsAction, $script:startApps (apps.ps1),
#      Test-TrayCloseProtected, Get-TrayFreshPids, Get-TraySelfPids, $TRAY_BLOCK_EXES (tray.ps1), [Notch2.Apps.Windows], [Notch2.Tray.Procs],
#      $script:phoneProc (phone.ps1), $script:uiReady, $script:gameOn, $script:fullscreen
# Expõe: Invoke-RemoteAction, Stop-RemotePower, Send-RemotePower, Get-RemotePowerPending, $script:remotePowerTimer

$REMOTE_ID_PATTERN     = '^[0-9a-f]{12}\z'   # id opaco de app (\z: o $ do .NET aceitaria uma quebra de linha no fim)
$REMOTE_APPS_MAX       = 500                # apps do Iniciar na lista do celular
$REMOTE_PINNED_MAX     = 24                 # fixados na lista do celular
$REMOTE_RUNNING_MAX    = 40                 # apps abertos na lista do celular
$REMOTE_NAME_MAX       = 60                 # tamanho máximo do nome mostrado no celular
$REMOTE_LIST_VALID_S   = 60                 # a última lista de abertos vale tanto para pedir "Fechar"
$REMOTE_FORCE_MIN_S    = 5                  # "Forçar" só depois deste tempo do "Fechar"...
$REMOTE_FORCE_MAX_S    = 120                # ... e só até este
$REMOTE_POWER_S        = 15                 # contagem da energia (segundos)
$REMOTE_POWER_MAX      = 3                  # pedidos de energia ...
$REMOTE_POWER_WINDOW_S = 600                # ... a cada tantos segundos
# Jogos nunca aparecem nem fecham: o .exe do CS2 e qualquer caminho de biblioteca de jogos
$REMOTE_GAME_EXES      = 'cs2'
$REMOTE_GAME_PATHS     = '\steamapps\common\', '\epic games\', '\riot games\', '\ea games\', '\ubisoft game launcher\games\'

$script:remoteApps        = @{}   # id -> AUMID da última lista do Iniciar
$script:remoteRunning     = @{}   # id -> @{ exe; at } da última lista de abertos
$script:remoteClosing     = @{}   # id -> @{ exe; at } de quem recebeu "Fechar"
$script:remotePower       = $null # contagem em andamento: @{ action; deadline; stamp; until }
$script:remotePowerStamps = New-Object System.Collections.Generic.List[double]   # instantes (s) dos pedidos de energia aceitos

# Leituras e efeitos trocáveis: os testes põem dados e gravadores falsos (nenhum processo real é lido, fechado ou morto)
$script:REMOTE_WINDOWS   = { [Notch2.Apps.Windows]::List($PID) }                 # janelas do Alt+Tab (@{ Pid; Path; Title; Handle })
$script:REMOTE_ANTICHEAT = { Test-RemoteAnticheat }                              # anti-cheat rodando? (Toolhelp, sem abrir processo)
$script:REMOTE_PIDS      = { param($exe) Get-TrayFreshPids $exe }                # processos de hoje do .exe; $null = anti-cheat rodando
$script:REMOTE_CLOSER    = { param($pids) [void][Notch2.Tray.Procs]::PostClose([int[]]$pids) }   # WM_CLOSE (como o taskkill sem /F)
$script:REMOTE_KILLER    = { param($owner) Stop-Process -Id $owner -Force -ErrorAction Stop }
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

# Janelas do Alt+Tab (@{ Pid; Path }) -> @{ items = @(@{ id; nome; janelas; fechando; forcar }); exes = id -> @{ exe; at } }
#   $selfPids processos que nunca aparecem; $closing = id -> @{ exe; at } de quem recebeu "Fechar"; $nowS = agora (s); $nameOf = nome do app a partir do .exe
function ConvertTo-RemoteRunningList($windows, [int[]]$selfPids, $closing, [double]$nowS, [scriptblock]$nameOf) {
    $groups = [ordered]@{}
    foreach ($w in @($windows)) {
        $path = [string]$w.Path
        if (-not $path) { continue }
        $key = $path.ToLowerInvariant()
        if (-not $groups.Contains($key)) { $groups[$key] = @{ exe = $path; pids = New-Object System.Collections.Generic.List[int]; windows = 0 } }
        $g = $groups[$key]
        $g.windows++
        if (-not $g.pids.Contains([int]$w.Pid)) { $g.pids.Add([int]$w.Pid) }
    }
    $items = New-Object System.Collections.Generic.List[object]
    $exes = @{}
    foreach ($key in $groups.Keys) {
        $g = $groups[$key]
        if (Test-RemoteHidden $g.exe ([int[]]$g.pids.ToArray()) $selfPids) { continue }
        $name = ConvertTo-RemoteName ([string](& $nameOf $g.exe))
        if (-not $name) { continue }
        $id = Get-RemoteId 'run' $key
        if ($exes.ContainsKey($id)) { continue }
        $exes[$id] = @{ exe = $g.exe; at = $nowS }
        $closingNow = $false; $force = $false
        $c = $closing[$id]
        if ($c) {
            $age = $nowS - [double]$c.at
            $closingNow = ($age -le $REMOTE_FORCE_MAX_S)
            $force = ($closingNow -and $age -ge $REMOTE_FORCE_MIN_S)
        }
        $items.Add(@{ id = $id; nome = $name; janelas = [int]$g.windows; fechando = $closingNow; forcar = $force })
    }
    $sorted = @(Sort-RemoteByName $items.ToArray())
    if ($sorted.Count -gt $REMOTE_RUNNING_MAX) { $sorted = @($sorted[0..($REMOTE_RUNNING_MAX - 1)]) }
    @{ items = $sorted; exes = $exes }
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

# Apps abertos agora (com janela); guarda o mapa id -> .exe da lista e esquece fechamentos velhos
function Get-RemoteRunning {
    $now = Get-RemoteNow
    foreach ($id in @($script:remoteClosing.Keys)) { if (($now - [double]$script:remoteClosing[$id].at) -gt $REMOTE_FORCE_MAX_S) { $script:remoteClosing.Remove($id) } }
    $windows = @(& $script:REMOTE_WINDOWS)
    $list = ConvertTo-RemoteRunningList $windows (Get-RemoteSelfPids) $script:remoteClosing $now { param($exe) Get-ExeName $exe }
    $script:remoteRunning = $list.exes
    @{ apps = $list.items }
}

# Fechar: WM_CLOSE em todas as janelas do app (ele pode perguntar "Salvar?" no PC); depois o celular vê "Fechando…" e, passados 5 s, "Forçar"
function Close-RemoteApp([string]$id) {
    if ($id -cnotmatch $REMOTE_ID_PATTERN) { return New-RemoteFail 'falhou' }
    if (Test-RemoteBlocked) { return New-RemoteFail 'jogo' }
    $info = $script:remoteRunning[$id]
    $now = Get-RemoteNow
    if (-not $info -or ($now - [double]$info.at) -gt $REMOTE_LIST_VALID_S) { return New-RemoteFail 'falhou' }
    $pids = & $script:REMOTE_PIDS $info.exe
    if ($null -eq $pids) { return New-RemoteFail 'jogo' }        # um anti-cheat apareceu
    $pids = @($pids)
    if ($pids.Count -eq 0) { return New-RemoteOk }               # já fechou
    if (Test-RemoteHidden $info.exe ([int[]]$pids) (Get-RemoteSelfPids)) { return New-RemoteFail 'falhou' }
    & $script:REMOTE_CLOSER ([int[]]$pids)
    $script:remoteClosing[$id] = @{ exe = $info.exe; at = $now }
    New-RemoteOk
}

# Forçar: só para quem recebeu "Fechar" há 5 a 120 s e ainda está vivo. Acesso negado = o app roda como admin
function Stop-RemoteApp([string]$id) {
    if ($id -cnotmatch $REMOTE_ID_PATTERN) { return New-RemoteFail 'falhou' }
    if (Test-RemoteBlocked) { return New-RemoteFail 'jogo' }
    $c = $script:remoteClosing[$id]
    $now = Get-RemoteNow
    if (-not $c) { return New-RemoteFail 'falhou' }
    $age = $now - [double]$c.at
    if ($age -lt $REMOTE_FORCE_MIN_S -or $age -gt $REMOTE_FORCE_MAX_S) { return New-RemoteFail 'falhou' }
    $pids = & $script:REMOTE_PIDS $c.exe
    if ($null -eq $pids) { return New-RemoteFail 'jogo' }
    $pids = @($pids)
    if ($pids.Count -eq 0) { $script:remoteClosing.Remove($id); return New-RemoteFail 'falhou' }   # já saiu: não há o que forçar
    if (Test-RemoteHidden $c.exe ([int[]]$pids) (Get-RemoteSelfPids)) { return New-RemoteFail 'falhou' }
    $denied = $false
    foreach ($owner in $pids) {
        try { & $script:REMOTE_KILLER ([int]$owner) } catch { if ($_.Exception.Message -match 'denied|negad') { $denied = $true } }
    }
    if ($denied) { return New-RemoteFail 'negado' }
    $script:remoteClosing.Remove($id)
    New-RemoteOk
}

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
        if ($p) { Send-ToUi @{ type = 'remotePower'; action = [string]$p.action; until = (ConvertTo-RemoteEpochMs ([DateTime]$p.until)); origin = 'celular' } }
        else { Send-ToUi @{ type = 'remotePower'; action = $null } }
    } catch {}
}

# Começa a contagem de uma ação de energia. Sem aviso visível (interface fora, Modo Jogo, tela cheia) não executa
function Start-RemotePower([string]$action) {
    if (-not $script:uiReady) { return New-RemoteFail 'falhou' }
    if (Test-RemoteScreenBusy) { return New-RemoteFail 'jogo' }
    if ($script:remotePower) { return New-RemoteFail 'ocupado' }
    $now = Get-RemoteNow
    while ($script:remotePowerStamps.Count -gt 0 -and $script:remotePowerStamps[0] -le ($now - $REMOTE_POWER_WINDOW_S)) { $script:remotePowerStamps.RemoveAt(0) }
    if ($script:remotePowerStamps.Count -ge $REMOTE_POWER_MAX) { return New-RemoteFail 'limite' }
    $script:remotePowerStamps.Add($now)
    $until = ([DateTime](& $script:REMOTE_WALL)).AddSeconds($REMOTE_POWER_S)
    $script:remotePower = @{ action = $action; deadline = $now + $REMOTE_POWER_S; stamp = $now; until = $until }
    Send-RemotePower
    try { $script:remotePowerTimer.Start() } catch {}
    Write-NotchLog "Energia: $action em $REMOTE_POWER_S s (celular)"
    New-RemoteOk
}

# Cancela a contagem (Cancelar no notch, pc.cancel, notch fechando, interface caindo, tela cheia, Modo Jogo). Cancelar não conta no limite de 3 em 10 min
function Stop-RemotePower([string]$reason = '') {
    try { $script:remotePowerTimer.Stop() } catch {}
    $p = $script:remotePower
    if (-not $p) { return }
    $script:remotePower = $null
    [void]$script:remotePowerStamps.Remove([double]$p.stamp)
    Send-RemotePower
    Write-NotchLog "Energia: $($p.action) cancelada ($reason)"
}

# A cada 250 ms enquanto há contagem: tempo acabou = executa; aviso impossível de ver = cancela
function Update-RemotePower {
    $p = $script:remotePower
    if (-not $p) { try { $script:remotePowerTimer.Stop() } catch {}; return }
    if (-not $script:uiReady -or (Test-RemoteScreenBusy)) { Stop-RemotePower 'sem aviso'; return }
    if ((Get-RemoteNow) -lt [double]$p.deadline) { return }
    $script:remotePower = $null
    try { $script:remotePowerTimer.Stop() } catch {}
    Send-RemotePower
    [void](Invoke-PowerAction ([string]$p.action) 'celular')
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
            'running.list'  { if (Test-RemoteBlocked) { return New-RemoteFail 'jogo' }; return New-RemoteOk (Get-RemoteRunning) }
            'running.close' { return Close-RemoteApp ([string]$valor) }
            'running.kill'  { return Stop-RemoteApp ([string]$valor) }
            'pc.cancel'     { Stop-RemotePower 'celular'; return New-RemoteOk }
            { $_ -cin 'pc.sleep', 'pc.restart', 'pc.shutdown', 'pc.signout' } { return Start-RemotePower $acao.Substring(3) }   # sleep | restart | shutdown | signout (o que o Get-PowerCommand entende)
            default { return New-RemoteFail 'acao' }
        }
    } catch {
        Write-NotchLog "Celular ($acao): $($_.Exception.GetType().Name)"
        return New-RemoteFail 'falhou'
    }
}
