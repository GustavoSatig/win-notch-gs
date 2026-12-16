# ---------- CELULAR: APPS ABERTOS (A LISTA CERTA) ----------
# Tudo o que roda na sessão do usuário (com janela, só na bandeja ou em segundo plano) agrupado por APP, para a lista "Abertos" do celular.
# Lê os processos de uma vez, sem abrir handle (running-apps.cs); a lista de anti-cheat trava a leitura inteira. Não lê título de janela nem manda
# caminho ao celular. O agrupamento é função pura (ConvertTo-RemoteAppGroups): linhas falsas nos testes, nenhum processo real.
# Regras do grupo (plano docs\planos\celular-fechar-apps.md §2.2):
#   - o que é do Windows (pasta do Windows, pacotes do sistema) nunca aparece e corta a cadeia de pais;
#   - o filho entra no grupo do pai (pai mais velho que o filho) se os dois são do mesmo pacote da Store, se o filho é um auxiliar compartilhado
#     (WebView2, crashpad) ou se os dois estão na mesma pasta de instalação; jogo nunca entra em grupo;
#   - auxiliar compartilhado nunca vira app sozinho; grupo protegido (protected-apps.json), do próprio notch ou de jogo fica escondido e conta em "protegidos".
# Onde está: janela (algum processo do grupo tem janela) > bandeja (ícone ao vivo da espiã, ou .exe registrado na bandeja sem espiã) > fundo.
# Ordem: janela (A-Z), bandeja (A-Z), fundo (RAM, maior primeiro); até $REMOTE_RUNNING_MAX itens (remote.ps1).
# Fechar (Close-RemoteAppGroup): WM_CLOSE em todos os processos do grupo; Fechar de vez (Stop-RemoteAppGroup): só 5 a 120 s depois do Fechar e fora da lista "só fechar",
#   encerra o grupo todo conferindo pid + hora de início (Snapshot.TerminateChecked). Os dois repetem a trava e a foto antes de agir e avisam a interface do PC (phoneAppClose).
# Estado de cada item (Get-RemoteAppState): fechando, continua, negado, voltou.
# Ícone (Get-RemoteAppIcon, ação running.icon): PNG de 32 px (até 24 KB) só de um id da última lista (60 s); app da Store pelo shell:AppsFolder\<AUMID>, senão o .exe do grupo.
#   Depois da trava (Modo Jogo, tela cheia, anti-cheat) e nunca para nome da lista de "não abrir" (anti-cheat, jogo). Nunca devolve caminho; guardado por id.
# Usa: Write-NotchLog, Send-ToUi, Get-RemoteId, ConvertTo-RemoteName, Sort-RemoteByName, Get-RemoteNow, Get-RemoteSelfPids, Test-RemoteBlocked, New-RemoteOk/Fail,
#      $REMOTE_GAME_EXES, $REMOTE_GAME_PATHS, $REMOTE_ID_PATTERN, $REMOTE_RUNNING_MAX, $REMOTE_LIST_VALID_S, $REMOTE_FORCE_MIN_S, $REMOTE_FORCE_MAX_S, $REMOTE_REOPEN_S,
#      $script:REMOTE_SNAPSHOT/TRAYEXES/TRAYLIVE/CLOSER/KILLER, $script:remoteClosing/remoteKilled/remoteRunning (remote.ps1),
#      Find-TrayStartApp, Test-TraySpyRunning, Get-TrayLive (tray.ps1), Get-ExeName, Update-StartApps, $script:startApps (apps.ps1), [Notch2.Tray.Registry] (tray.cs)
# Expõe: Get-RemoteRunning, Close-RemoteAppGroup, Stop-RemoteAppGroup, Get-RemoteAppIcon, Get-RemoteIconPng, Get-RemoteAppState, ConvertTo-RemoteAppGroups, Read-ProtectedApps, Read-RemoteSnapshot, Get-RemoteTrayExes, Get-RemoteTrayLivePids
# Contrato: CONTRATOS.md §3.1 (running.*) e §2.5 (phoneAppClose)
if ($script:csBundled -notcontains 'running-apps.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'running-apps.cs'))) } catch { Write-NotchLog "Celular (abertos, compilar): $_" } }

# Se algum destes nomes (sem .exe, "*" vale) estiver rodando em qualquer sessão: a leitura devolve vazio sem abrir handle (anti-cheat e CS2)
$REMOTE_BLOCK_NAMES    = 'faceitclient', 'faceitservice', 'gcac', 'emac*', 'cs2'
# Nomes que NUNCA recebem OpenProcess (anti-cheat e jogo): o caminho deles fica vazio
$REMOTE_SKIP_NAMES     = 'faceit*', 'gcac*', 'emac*', 'vgc*', 'vgtray', 'easyanticheat*', 'beservice*', 'cs2'
# Auxiliares que vários apps usam: entram no grupo do pai e nunca viram app sozinhos
$REMOTE_SHARED_HELPERS = 'msedgewebview2', '*crashpad*', 'cefsharp.browsersubprocess'
# Pastas de fabricante: a pasta de instalação é o 2º nível depois da base (Program Files, AppData...)
$REMOTE_VENDOR_DIRS    = 'microsoft', 'google', 'nvidia corporation', 'razer', 'jetbrains', 'intel', 'common files'
# Componentes do Windows fora da pasta do Windows (com ponto depois de "microsoft.windows": o Bloco de Notas e a Calculadora aparecem)
$REMOTE_SYSTEM_PARTS   = '\windowsapps\microsoftwindows.', '\windowsapps\microsoft.windows.', '\windowsapps\microsoft.widgetsplatformruntime',
    '\windowsapps\microsoft.startexperiencesapp', '\common files\microsoft shared\', '\microsoft\windows defender\'
$REMOTE_PROTECTED_FILE = Join-Path $PSScriptRoot 'protected-apps.json'
# Lista mínima, usada se o protected-apps.json não puder ser lido (nunca "nada protegido")
$REMOTE_PROTECTED_MIN  = @{
    protegidos = @('notch*', 'powershell*', 'pwsh*', 'conhost', 'explorer', 'applicationframehost', 'faceit*', 'gcac*', 'emac*', 'vgc*', 'vgtray', 'easyanticheat*', 'beservice*', 'cs2',
        'windowsterminal', 'openconsole', 'wt', 'cmd', 'bash', 'sh', 'mintty', 'claude*', 'msedgewebview2')
    pacotes    = @('Microsoft.WindowsTerminal*', 'Claude*')
    soFechar   = @()
}

# Ícone do app na lista do celular (running.icon)
$REMOTE_ICON_PX        = 32          # lado do ícone em pixels
$REMOTE_ICON_MAX_BYTES = 24 * 1024   # tamanho máximo do PNG
$REMOTE_ICON_CACHE_MAX = 120         # ícones guardados (id -> PNG em base64)

$script:remoteProtection = $null   # lista de proteção lida (Read-ProtectedApps); lida na primeira lista
$script:remoteClassCache = @{}; $script:remoteClassProtection = $null   # Get-RemoteNodeClass: classe por .exe, guardada

# ---------- funções puras ----------

# Padrões de nome (minúsculas; "*" e "?" valem) -> @{ exact = HashSet; wild = padrões com curinga }; o nome exato é uma consulta rápida
function New-RemotePatternSet($patterns) {
    $exact = New-Object 'System.Collections.Generic.HashSet[string]'
    $wild = New-Object System.Collections.Generic.List[string]
    foreach ($p in @($patterns)) {
        $text = ([string]$p).Trim().ToLowerInvariant()
        if (-not $text) { continue }
        if ($text.IndexOfAny([char[]]'*?[') -ge 0) { $wild.Add($text) } else { [void]$exact.Add($text) }
    }
    @{ exact = $exact; wild = $wild.ToArray() }
}

function Test-RemotePattern($set, [string]$name) {
    if (-not $name) { return $false }
    $low = $name.ToLowerInvariant()
    if ($set.exact.Contains($low)) { return $true }
    foreach ($w in $set.wild) { if ($low -like $w) { return $true } }
    $false
}

$script:remoteHelperSet = New-RemotePatternSet $REMOTE_SHARED_HELPERS
$script:remoteSkipSet = New-RemotePatternSet $REMOTE_SKIP_NAMES   # nomes que nunca são abertos (nem para pegar o ícone)
$script:remoteIcons = @{}                                         # id -> PNG de 32 px em base64 (só de ids da última lista)

# Lê o protected-apps.json: @{ names; packages; only (conjuntos de padrões); count }. Arquivo ilegível ou fora do formato = lista mínima e uma linha no log
function Read-ProtectedApps([string]$path = $REMOTE_PROTECTED_FILE) {
    $names = $null; $pkgs = $null; $only = $null; $minimal = $false
    try {
        $json = [IO.File]::ReadAllText($path, [Text.Encoding]::UTF8) | ConvertFrom-Json
        if ($json.versao -ne 1) { throw 'versao' }
        $names = @(@($json.protegidos) | ForEach-Object { [string]$_.padrao } | Where-Object { $_ })
        $pkgs = @(@($json.pacotes) | ForEach-Object { [string]$_.padrao } | Where-Object { $_ })
        $only = @(@($json.soFechar) | ForEach-Object { [string]$_.padrao } | Where-Object { $_ })
        if ($names.Count -eq 0) { throw 'vazia' }
    } catch {
        Write-NotchLog "Celular (abertos): protected-apps.json ilegível ($($_.Exception.GetType().Name)); usando a lista mínima"
        $names = @($REMOTE_PROTECTED_MIN.protegidos); $pkgs = @($REMOTE_PROTECTED_MIN.pacotes); $only = @($REMOTE_PROTECTED_MIN.soFechar); $minimal = $true
    }
    @{ names = (New-RemotePatternSet $names); packages = (New-RemotePatternSet $pkgs); only = (New-RemotePatternSet $only); count = $names.Count + $pkgs.Count; minimal = $minimal }
}

# Pacote da Store de um caminho em minúsculas (...\windowsapps\<nome>_<versão>_<arquitetura>_<recurso>_<editor>\...): @{ name; key } ou $null
function Get-RemotePackage([string]$lowerPath) {
    $m = [regex]::Match($lowerPath, '\\windowsapps\\([^\\]+)\\')
    if (-not $m.Success) { return $null }
    $parts = $m.Groups[1].Value.Split('_')
    if ($parts.Count -lt 3) { return $null }
    $name = $parts[0]; $publisher = $parts[$parts.Count - 1]
    @{ name = $name; key = "pkg:${name}_$publisher" }
}

# Pasta de instalação de um .exe (caminho em minúsculas): o 1º nível depois de Program Files, AppData\Local, AppData\Local\Programs ou AppData\Roaming
# (o 2º se o 1º for pasta de fabricante); fora dessas bases, a pasta do próprio .exe
function Get-RemoteInstallDir([string]$lowerPath) {
    $m = [regex]::Match($lowerPath, '^(.*?\\(?:program files(?: \(x86\))?|appdata\\local\\programs|appdata\\local|appdata\\roaming)\\)(.+)$')
    if (-not $m.Success) { return [IO.Path]::GetDirectoryName($lowerPath) }
    $base = $m.Groups[1].Value
    $segs = $m.Groups[2].Value.Split('\')
    if ($segs.Count -le 1) { return $base.TrimEnd('\') }   # o .exe mora direto na base
    $depth = 1
    if (($REMOTE_VENDOR_DIRS -contains $segs[0]) -and $segs.Count -gt 2) { $depth = 2 }
    $base + (($segs[0..($depth - 1)]) -join '\')
}

function Test-RemoteSystemPath([string]$lowerPath) {
    $win = ([string]$env:WINDIR).TrimEnd('\').ToLowerInvariant() + '\'
    if ($win.Length -gt 1 -and $lowerPath.StartsWith($win)) { return $true }
    foreach ($part in $REMOTE_SYSTEM_PARTS) { if ($lowerPath.Contains($part)) { return $true } }
    $false
}

function Test-RemoteGameNode([string]$name, [string]$lowerPath) {
    if ($REMOTE_GAME_EXES -contains $name.ToLowerInvariant()) { return $true }
    foreach ($part in $REMOTE_GAME_PATHS) { if ($lowerPath.Contains($part)) { return $true } }
    $false
}

# Classe de um processo pelo caminho (minúsculas) e nome: sistema, jogo, auxiliar, protegido pela lista, pacote e pasta de instalação.
# Guardada por caminho + nome (a lista dos mesmos apps se repete a cada consulta); some se a lista de proteção for trocada ou passar de 3000
function Get-RemoteNodeClass([string]$low, [string]$name, $protection) {
    if (-not [object]::ReferenceEquals($script:remoteClassProtection, $protection) -or $script:remoteClassCache.Count -gt 3000) {
        $script:remoteClassCache = @{}; $script:remoteClassProtection = $protection
    }
    $key = "$low|$name"
    $c = $script:remoteClassCache[$key]
    if ($c) { return $c }
    $byName = Test-RemotePattern $protection.names $name
    $c = @{ system = $false; ignore = $false; pkg = $null; dir = ''; game = $false; helper = $false; protected = $false }
    if ($low) {
        if (Test-RemoteSystemPath $low) { $c.system = $true }
        else {
            $c.pkg = Get-RemotePackage $low
            if (-not $c.pkg) { $c.dir = Get-RemoteInstallDir $low }   # app da Store só junta por pacote (a pasta WindowsApps é de todos)
            $c.game = Test-RemoteGameNode $name $low
            $c.helper = Test-RemotePattern $script:remoteHelperSet $name
            $c.protected = [bool]($byName -or ($c.pkg -and (Test-RemotePattern $protection.packages $c.pkg.name)))
        }
    } elseif ($byName) { $c.protected = $true }   # sem caminho mas com nome protegido (ex.: anti-cheat, que nunca é aberto): só conta
    else { $c.ignore = $true }                     # sem caminho e sem nome conhecido (ex.: rodando como administrador): não dá para saber o que é
    $script:remoteClassCache[$key] = $c
    $c
}

# Processos (@{ Pid; ParentPid; Created; Name; Path; PrivateBytes; Windows }) -> a lista do celular
#   $trayExes   .exe com ícone registrado na bandeja (minúsculas); $trayLivePids pids com ícone ao vivo ($null = sem espiã: vale o registro)
#   $startApps  apps do Menu Iniciar @{ id; name } (nome dos apps da Store); $selfPids processos do próprio notch; $protection = Read-ProtectedApps
#   $closing    id -> @{ at } de quem recebeu "Fechar"; $killed id -> @{ at; denied; maxCreated } de quem recebeu "Fechar de vez"; $nowS agora (s)
# Devolve @{ items = @(@{ id; nome; janelas; fechando; forcar; onde; processos; ramMb; estado; soFechar }); exes = id -> @{ exe; at; key; nome; protectedPids };
#   groups = chave -> @{ key; hidden; onlyClose; members = @(@{ pid; created; protected }) } (todos os grupos, até os escondidos); protegidos }
function ConvertTo-RemoteAppGroups($rows, $trayExes, $trayLivePids, $startApps, [int[]]$selfPids, $protection, $closing = @{}, [double]$nowS = 0.0, $killed = @{}) {
    $selfSet = New-Object 'System.Collections.Generic.HashSet[int]'
    foreach ($s in @($selfPids)) { [void]$selfSet.Add([int]$s) }
    $traySet = New-Object 'System.Collections.Generic.HashSet[string]'
    foreach ($t in @($trayExes)) { if ($t) { [void]$traySet.Add(([string]$t).ToLowerInvariant()) } }
    $liveSet = $null
    if ($null -ne $trayLivePids) { $liveSet = New-Object 'System.Collections.Generic.HashSet[int]'; foreach ($p in @($trayLivePids)) { [void]$liveSet.Add([int]$p) } }


    # 1. um nó por processo, já classificado
    $nodes = New-Object System.Collections.Generic.List[object]
    $byPid = @{}
    foreach ($r in @($rows)) {
        $low = ([string]$r.Path).ToLowerInvariant()
        $name = [string]$r.Name
        if (-not $name -and $low) { $name = [IO.Path]::GetFileNameWithoutExtension($low) }
        $c = Get-RemoteNodeClass $low $name $protection
        $n = @{ pid = [int]$r.Pid; parent = [int]$r.ParentPid; created = [long]$r.Created; name = $name; low = $low; path = [string]$r.Path
            windows = [int]$r.Windows; ram = [long]$r.PrivateBytes; pkg = $c.pkg; dir = $c.dir; system = $c.system; ignore = $c.ignore
            game = $c.game; protected = $c.protected; self = $selfSet.Contains([int]$r.Pid); helper = $c.helper; root = $null }
        $nodes.Add($n)
        $byPid[$n.pid] = $n
    }

    # 2. cada processo sobe até o dono do grupo, enquanto o pai for mais velho e a regra de junção valer
    foreach ($n in $nodes) {
        if ($n.system -or $n.ignore) { continue }
        $cur = $n
        for ($depth = 0; $depth -lt 64; $depth++) {
            if ($cur.game -or -not $byPid.ContainsKey($cur.parent)) { break }
            $p = $byPid[$cur.parent]
            if ($p.system -or $p.ignore -or $p.pid -eq $cur.pid -or $p.created -ge $cur.created) { break }
            $join = $cur.helper
            if (-not $join -and $cur.pkg -and $p.pkg) { $join = ($cur.pkg.key -ceq $p.pkg.key) }
            if (-not $join -and $cur.dir -and $p.dir) { $join = ($cur.dir -ceq $p.dir) }
            if (-not $join) { break }
            $cur = $p
        }
        $n.root = $cur
    }

    # 3. grupos pela chave do dono: pacote da Store ou caminho do .exe
    $groups = [ordered]@{}
    foreach ($n in $nodes) {
        if ($n.system -or $n.ignore) { continue }
        $root = $n.root
        if ($root.pkg) { $key = $root.pkg.key } elseif ($root.low) { $key = $root.low } else { $key = 'name:' + $root.name.ToLowerInvariant() }
        if (-not $groups.Contains($key)) {
            $groups[$key] = @{ key = $key; root = $root; pids = New-Object System.Collections.Generic.List[int]; windows = 0; ram = 0L
                helperRoot = $root.helper; rootProtected = $false; memberProtected = $false; self = $false; game = $false; onlyClose = $false
                inTrayExes = $false; live = $false; windowNode = $null; protectedPids = New-Object System.Collections.Generic.List[int]
                created = New-Object System.Collections.Generic.List[long]; members = New-Object System.Collections.Generic.List[object] }
        }
        $g = $groups[$key]
        if ($root.created -lt $g.root.created) { $g.root = $root }   # o dono é o processo mais velho
        $g.pids.Add($n.pid)
        $g.created.Add($n.created)
        $g.members.Add(@{ pid = $n.pid; created = $n.created; protected = [bool]$n.protected })
        $g.windows += $n.windows
        $g.ram += $n.ram
        if ($n.windows -gt 0 -and -not $n.helper -and (-not $g.windowNode -or $n.created -lt $g.windowNode.created)) { $g.windowNode = $n }   # quem tem janela dá o nome (Discord: Update.exe é o dono, Discord.exe tem a janela)
        if ($n.self) { $g.self = $true }
        if ($n.game) { $g.game = $true }
        if ($n.protected) { $g.memberProtected = $true; $g.protectedPids.Add($n.pid) }
        if ($n -eq $root -and $n.protected) { $g.rootProtected = $true }
        if ($n.name -and (Test-RemotePattern $protection.only $n.name)) { $g.onlyClose = $true }
        if ($n.low -and $traySet.Contains($n.low)) { $g.inTrayExes = $true }
        if ($null -ne $liveSet -and $liveSet.Contains($n.pid)) { $g.live = $true }
    }

    # 4. o que aparece, o que só conta como protegido e o que some (auxiliar sozinho)
    $protectedCount = 0
    $visible = New-Object System.Collections.Generic.List[object]
    foreach ($key in $groups.Keys) {
        $g = $groups[$key]
        if ($g.helperRoot) { continue }
        # grupo "só fechar" (Docker) continua à mostra mesmo com filhos protegidos; protegido na raiz, do notch ou jogo nunca
        if ($g.self -or $g.game -or $g.rootProtected -or ($g.memberProtected -and -not $g.onlyClose)) { $protectedCount++; continue }
        $visible.Add($g)
    }

    # 5. um item por grupo
    $janela = New-Object System.Collections.Generic.List[object]
    $bandeja = New-Object System.Collections.Generic.List[object]
    $fundo = New-Object System.Collections.Generic.List[object]
    $byId = @{}
    foreach ($g in $visible) {
        $root = $g.root
        $named = $root
        if ($root.windows -eq 0 -and $g.windowNode) { $named = $g.windowNode }   # o .exe que dá o nome (e é fechado pela lista antiga) é o da janela
        $nome = ''
        if ($named.pkg) { $nome = [string](& { try { (Find-TrayStartApp $named.path $startApps).name } catch { '' } }) }
        if (-not $nome) { $nome = [string](& { try { Get-ExeName $named.path } catch { '' } }) }
        if (-not $nome -and $named.path) { $nome = [IO.Path]::GetFileNameWithoutExtension($named.path) }
        $nome = ConvertTo-RemoteName $nome
        if (-not $nome) { continue }
        $id = Get-RemoteId 'run' $g.key
        if ($byId.ContainsKey($id)) { continue }
        if ($g.windows -gt 0) { $onde = 'janela' }
        elseif ($null -ne $liveSet) { if ($g.live) { $onde = 'bandeja' } else { $onde = 'fundo' } }
        elseif ($g.inTrayExes) { $onde = 'bandeja' }
        else { $onde = 'fundo' }
        $estado = Get-RemoteAppState $closing[$id] $killed[$id] ([long[]]$g.created.ToArray()) $nowS
        $ram = [int][math]::Min(999999, [math]::Max(0, [math]::Round($g.ram / 1MB)))
        $item = @{ id = $id; nome = $nome; janelas = [int][math]::Min(999, $g.windows); fechando = ($null -ne $estado)
            forcar = ((($estado -eq 'continua') -or ($estado -eq 'negado')) -and -not $g.onlyClose); onde = $onde
            processos = [int][math]::Min(999, [math]::Max(1, $g.pids.Count)); ramMb = $ram; estado = $estado; soFechar = [bool]$g.onlyClose }
        $byId[$id] = @{ group = $g; exe = $named.path; nome = $nome }
        if ($onde -eq 'janela') { $janela.Add($item) } elseif ($onde -eq 'bandeja') { $bandeja.Add($item) } else { $fundo.Add($item) }
    }
    $ordered = New-Object System.Collections.Generic.List[object]
    foreach ($i in @(Sort-RemoteByName $janela.ToArray())) { $ordered.Add($i) }
    foreach ($i in @(Sort-RemoteByName $bandeja.ToArray())) { $ordered.Add($i) }
    foreach ($i in @($fundo.ToArray() | Sort-Object -Property @{ Expression = { $_.ramMb }; Descending = $true }, @{ Expression = { $_.nome } })) { $ordered.Add($i) }
    $items = @($ordered.ToArray())
    if ($items.Count -gt $REMOTE_RUNNING_MAX) { $items = @($items[0..($REMOTE_RUNNING_MAX - 1)]) }
    $exes = @{}
    foreach ($i in $items) { $exes[$i.id] = @{ exe = $byId[$i.id].exe; at = $nowS; key = $byId[$i.id].group.key; nome = $byId[$i.id].nome; protectedPids = [int[]]$byId[$i.id].group.protectedPids.ToArray() } }
    # todos os grupos pela chave (inclusive os escondidos): é daqui que o Fechar confere de novo se o app virou protegido
    $all = @{}
    foreach ($key in $groups.Keys) {
        $g = $groups[$key]
        $all[$key] = @{ key = $key; hidden = [bool]($g.helperRoot -or $g.self -or $g.game -or $g.rootProtected -or ($g.memberProtected -and -not $g.onlyClose))
            onlyClose = [bool]$g.onlyClose; members = @($g.members.ToArray()) }
    }
    @{ items = $items; exes = $exes; groups = $all; protegidos = [int][math]::Min(999, $protectedCount) }
}

# Estado de um item da lista (função pura). $closeRec = @{ at } do "Fechar", $killRec = @{ at; denied; maxCreated } do "Fechar de vez" (ou $null),
# $created = hora de início de cada processo do grupo agora, $nowS = agora (s).
#   voltou   morto há até 15 s e o grupo tem processo criado depois do que foi morto
#   negado   morto e ainda há processo antigo vivo, e algum recusou o encerramento
#   continua morto (ou "Fechar" há 5 s ou mais) e ainda há processo antigo vivo
#   fechando pedido de fechar há menos de 5 s
function Get-RemoteAppState($closeRec, $killRec, [long[]]$created, [double]$nowS) {
    if ($killRec) {
        $age = $nowS - [double]$killRec.at
        if ($age -ge 0 -and $age -le $REMOTE_FORCE_MAX_S) {
            $max = [long]$killRec.maxCreated
            $newer = $false; $old = $false
            foreach ($c in @($created)) { if ($c -gt $max) { $newer = $true } else { $old = $true } }
            if ($newer -and $age -le $REMOTE_REOPEN_S) { return 'voltou' }
            if ($old) { if ($killRec.denied) { return 'negado' } else { return 'continua' } }
        }
    }
    if ($closeRec) {
        $age = $nowS - [double]$closeRec.at
        # o pedido só vale para os processos que existiam nele: se só há processo criado depois, o app foi aberto de novo (não é "continua")
        $applies = $true
        if ($null -ne $closeRec.maxCreated -and @($created).Count -gt 0) {
            $applies = $false
            foreach ($c in @($created)) { if ($c -le [long]$closeRec.maxCreated) { $applies = $true } }
        }
        if ($applies -and $age -ge 0 -and $age -le $REMOTE_FORCE_MAX_S) { if ($age -lt $REMOTE_FORCE_MIN_S) { return 'fechando' } else { return 'continua' } }
    }
    $null
}

# ---------- leituras do Windows ----------

# Processos da sessão sem abrir handle (running-apps.cs): @{ blocked; rows }. blocked = anti-cheat ou CS2 rodando (nenhum processo foi aberto)
function Read-RemoteSnapshot {
    $blocked = $false
    $rows = [Notch2.RunningApps.Snapshot]::Read([string[]]$REMOTE_BLOCK_NAMES, [string[]]$REMOTE_SKIP_NAMES, [ref]$blocked)
    @{ blocked = [bool]$blocked; rows = @($rows) }
}

# .exe registrados na bandeja (HKCU, sem ler as fotos), em minúsculas
function Get-RemoteTrayExes {
    $list = New-Object System.Collections.Generic.List[string]
    foreach ($raw in @([Notch2.RunningApps.Snapshot]::TrayExes())) {
        $exe = try { [Notch2.Tray.Registry]::ResolveExe([string]$raw) } catch { [string]$raw }
        if ($exe) { $list.Add($exe.ToLowerInvariant()) }
    }
    $list.ToArray()
}

# Pids com ícone ao vivo na bandeja (a espiã); $null = sem espiã
function Get-RemoteTrayLivePids {
    if (-not (Test-TraySpyRunning)) { return $null }
    , @(Get-TrayLive | ForEach-Object { [int]$_.Pid })
}

# ---------- apps abertos ----------

# Apps abertos agora (janela, bandeja e segundo plano); guarda o mapa id -> .exe da lista e esquece fechamentos velhos.
# $null = anti-cheat ou jogo rodando (a leitura nem abriu processo): quem chama devolve o erro "jogo"
function Get-RemoteRunning {
    $now = Get-RemoteNow
    Clear-RemoteClosingRecords $now $null
    $snap = & $script:REMOTE_SNAPSHOT
    if ($snap.blocked) { return $null }
    if (-not $script:remoteProtection) { $script:remoteProtection = Read-ProtectedApps }
    Update-StartApps
    $live = & $script:REMOTE_TRAYLIVE
    $list = ConvertTo-RemoteAppGroups @($snap.rows) @(& $script:REMOTE_TRAYEXES) $live $script:startApps (Get-RemoteSelfPids) $script:remoteProtection $script:remoteClosing $now $script:remoteKilled
    Clear-RemoteClosingRecords $now $list.groups
    $script:remoteRunning = $list.exes
    foreach ($iconId in @($script:remoteIcons.Keys)) { if (-not $list.exes.ContainsKey($iconId)) { $script:remoteIcons.Remove($iconId) } }   # ícone de app que saiu da lista
    @{ apps = $list.items; protegidos = $list.protegidos }
}

# ---------- ícone do app ----------

# PNG de 32 px do ícone de $source (shell:AppsFolder\<AUMID> ou caminho de .exe), em bytes; $null se o Windows não deu o ícone.
# É o que o $script:REMOTE_ICON faz de verdade (os testes trocam por um falso). Pixels (apps.cs) já devolve pré-multiplicado; ícone de outro tamanho é redimensionado
function Get-RemoteIconPng([string]$source) {
    $w = 0; $h = 0
    $px = [Notch2.Apps.Icons]::Pixels($source, $REMOTE_ICON_PX, [ref]$w, [ref]$h)
    if (-not $px -or $w -le 0 -or $h -le 0) { return $null }
    $bmp = [System.Windows.Media.Imaging.BitmapSource]::Create($w, $h, 96, 96, [System.Windows.Media.PixelFormats]::Pbgra32, $null, $px, $w * 4)
    if ($w -ne $REMOTE_ICON_PX -or $h -ne $REMOTE_ICON_PX) {
        $scale = New-Object System.Windows.Media.ScaleTransform(([double]$REMOTE_ICON_PX / $w), ([double]$REMOTE_ICON_PX / $h))
        $bmp = New-Object System.Windows.Media.Imaging.TransformedBitmap($bmp, $scale)
    }
    $enc = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
    $enc.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($bmp))
    $mem = New-Object System.IO.MemoryStream
    try { $enc.Save($mem); , $mem.ToArray() } finally { $mem.Dispose() }
}

# running.icon: ícone de um app da última lista (até 60 s). Ordem: id válido > trava (Modo Jogo, tela cheia, anti-cheat: nada é aberto) > id na última lista >
# nome fora da lista de "não abrir" e fora de jogo > ícone guardado > extração. Falha = "falhou" (nunca caminho, nunca nome no log)
function Get-RemoteAppIcon([string]$id) {
    if ($id -cnotmatch $REMOTE_ID_PATTERN) { return New-RemoteFail 'falhou' }
    if (Test-RemoteBlocked) { return New-RemoteFail 'jogo' }
    $info = $script:remoteRunning[$id]
    $now = Get-RemoteNow
    if (-not $info -or ($now - [double]$info.at) -gt $REMOTE_LIST_VALID_S) { return New-RemoteFail 'falhou' }
    $exe = [string]$info.exe
    if (-not $exe -or -not $exe.Trim()) { return New-RemoteFail 'falhou' }
    $name = [IO.Path]::GetFileNameWithoutExtension($exe)
    if ((Test-RemotePattern $script:remoteSkipSet $name) -or (Test-RemoteGameNode $name $exe.ToLowerInvariant())) { return New-RemoteFail 'falhou' }   # anti-cheat e jogo nunca são abertos
    $cached = $script:remoteIcons[$id]
    if ($cached) { return New-RemoteOk @{ png = [string]$cached } }
    $source = $exe
    if ([string]$info.key -like 'pkg:*') {   # app da Store: o ícone do Iniciar (AUMID); sem ele, tenta o .exe
        Update-StartApps
        $app = Find-TrayStartApp $exe $script:startApps
        if ($app) { $source = 'shell:AppsFolder\' + [string]$app.id }
    }
    $png = $null
    try { $png = & $script:REMOTE_ICON $source } catch { Write-NotchLog "Celular (ícone): $($_.Exception.GetType().Name)" }
    if ($null -eq $png -or $png.Length -eq 0 -or $png.Length -gt $REMOTE_ICON_MAX_BYTES) { return New-RemoteFail 'falhou' }
    $text = [Convert]::ToBase64String([byte[]]$png)
    if ($script:remoteIcons.Count -ge $REMOTE_ICON_CACHE_MAX) { $script:remoteIcons = @{} }
    $script:remoteIcons[$id] = $text
    New-RemoteOk @{ png = $text }
}

# ---------- fechar e fechar de vez ----------

# Esquece pedidos velhos: "Fechar" e "Fechar de vez" valem 120 s. Com $groups (a foto nova): "Fechar" de grupo que sumiu é apagado; "Fechar de vez"
# fica mais 15 s (para dar "voltou" se o app reabrir sozinho) e depois só enquanto ainda há processo antigo vivo (continua/negado)
function Clear-RemoteClosingRecords([double]$now, $groups) {
    foreach ($id in @($script:remoteClosing.Keys)) {
        $c = $script:remoteClosing[$id]
        if (($now - [double]$c.at) -gt $REMOTE_FORCE_MAX_S -or ($null -ne $groups -and -not $groups.ContainsKey([string]$c.key))) { $script:remoteClosing.Remove($id) }
    }
    foreach ($id in @($script:remoteKilled.Keys)) {
        $k = $script:remoteKilled[$id]
        $age = $now - [double]$k.at
        $drop = ($age -gt $REMOTE_FORCE_MAX_S)
        if (-not $drop -and $null -ne $groups -and $age -gt $REMOTE_REOPEN_S) {
            $g = $groups[[string]$k.key]
            $old = $false
            if ($g) { foreach ($m in @($g.members)) { if ([long]$m.created -le [long]$k.maxCreated) { $old = $true } } }
            if (-not $old) { $drop = $true }   # o grupo sumiu ou só tem processo novo: não há mais o que mostrar
        }
        if ($drop) { $script:remoteKilled.Remove($id) }
    }
}

# Foto nova do grupo de um id da última lista: @{ blocked }, ou @{ group = $null | @{ hidden; onlyClose; members }; nome }. Ordem: trava (leitura inteira) >
# reagrupa com a lista de proteção atual. Nenhum processo é aberto aqui
function Get-RemoteGroupNow($info, [string]$id) {
    $snap = & $script:REMOTE_SNAPSHOT
    if ($snap.blocked) { return @{ blocked = $true } }
    if (-not $script:remoteProtection) { $script:remoteProtection = Read-ProtectedApps }
    Update-StartApps
    $list = ConvertTo-RemoteAppGroups @($snap.rows) @(& $script:REMOTE_TRAYEXES) (& $script:REMOTE_TRAYLIVE) $script:startApps (Get-RemoteSelfPids) $script:remoteProtection @{} (Get-RemoteNow) @{}
    $nome = [string]$info.nome
    if (-not $nome) { $nome = [string]$info.name }
    foreach ($i in $list.items) { if ($i.id -ceq $id) { $nome = [string]$i.nome } }
    @{ blocked = $false; group = $list.groups[[string]$info.key]; nome = $nome }
}

# Aviso para a interface do PC (cartão de 3 s): só o nome (até 40 caracteres) e o passo; nunca derruba o pedido
function Send-RemotePhoneClose([string]$nome, [string]$step) {
    $short = ConvertTo-RemoteName $nome
    if ($short.Length -gt 40) { $short = $short.Substring(0, 40).TrimEnd() }
    try { Send-ToUi @{ type = 'phoneAppClose'; name = $short; step = $step } } catch {}
}

# Fechar: WM_CLOSE em todas as janelas de TODOS os processos do app (o grupo inteiro, também o da bandeja). Ele pode perguntar "Salvar?" no PC.
# Ordem: id da última lista (até 60 s) > trava (Modo Jogo, tela cheia, anti-cheat) > foto nova (com a trava) > reagrupa > protegido de novo = falhou
function Close-RemoteAppGroup([string]$id) {
    if ($id -cnotmatch $REMOTE_ID_PATTERN) { return New-RemoteFail 'falhou' }
    if (Test-RemoteBlocked) { return New-RemoteFail 'jogo' }
    $info = $script:remoteRunning[$id]
    $now = Get-RemoteNow
    if (-not $info -or ($now - [double]$info.at) -gt $REMOTE_LIST_VALID_S -or -not $info.key) { return New-RemoteFail 'falhou' }
    $fresh = Get-RemoteGroupNow $info $id
    if ($fresh.blocked) { return New-RemoteFail 'jogo' }
    $g = $fresh.group
    if (-not $g) { return New-RemoteOk }                                   # já fechou
    if ($g.hidden) { return New-RemoteFail 'falhou' }                      # virou protegido, do notch ou de jogo desde a lista
    $pids = New-Object System.Collections.Generic.List[int]
    foreach ($m in @($g.members)) { if (-not $m.protected) { $pids.Add([int]$m.pid) } }   # o que a lista protege (filho do Docker) nunca recebe WM_CLOSE
    if ($pids.Count -eq 0) { return New-RemoteFail 'falhou' }
    $maxCreated = 0L
    foreach ($m in @($g.members)) { if ([long]$m.created -gt $maxCreated) { $maxCreated = [long]$m.created } }
    & $script:REMOTE_CLOSER ([int[]]$pids.ToArray())
    $script:remoteClosing[$id] = @{ key = [string]$info.key; at = $now; name = $fresh.nome; exe = [string]$info.exe; maxCreated = $maxCreated }
    Write-NotchLog "Celular: fechar app ($($pids.Count) processos)"
    Send-RemotePhoneClose $fresh.nome 'close'
    New-RemoteOk
}

# Fechar de vez: só para quem recebeu "Fechar" há 5 a 120 s, fora da lista "só fechar" (Docker). Encerra o app inteiro (pacote e filhos) conferindo
# pid + hora de início de cada um. Acesso negado em algum = "negado" (app de administrador)
function Stop-RemoteAppGroup([string]$id) {
    if ($id -cnotmatch $REMOTE_ID_PATTERN) { return New-RemoteFail 'falhou' }
    if (Test-RemoteBlocked) { return New-RemoteFail 'jogo' }
    $c = $script:remoteClosing[$id]
    $now = Get-RemoteNow
    if (-not $c) { return New-RemoteFail 'falhou' }
    $age = $now - [double]$c.at
    if ($age -lt $REMOTE_FORCE_MIN_S -or $age -gt $REMOTE_FORCE_MAX_S) { return New-RemoteFail 'falhou' }
    $fresh = Get-RemoteGroupNow $c $id
    if ($fresh.blocked) { return New-RemoteFail 'jogo' }
    $g = $fresh.group
    if (-not $g) { $script:remoteClosing.Remove($id); return New-RemoteFail 'falhou' }   # já saiu: não há o que forçar
    if ($g.hidden -or $g.onlyClose) { return New-RemoteFail 'falhou' }
    $maxOld = [long]::MaxValue
    if ($null -ne $c.maxCreated) { $maxOld = [long]$c.maxCreated }
    $targets = @(@($g.members) | Where-Object { -not $_.protected -and [long]$_.created -le $maxOld })   # só quem já existia no "Fechar": app aberto de novo não é morto
    if ($targets.Count -eq 0) { return New-RemoteFail 'falhou' }
    $denied = $false; $killedAny = $false; $maxCreated = 0L
    foreach ($m in @($g.members)) { if ([long]$m.created -gt $maxCreated) { $maxCreated = [long]$m.created } }
    foreach ($m in $targets) {
        $code = 1
        try { $code = [int](& $script:REMOTE_KILLER ([int]$m.pid) ([long]$m.created)) } catch { $code = 1 }
        if ($code -eq 5) { $denied = $true } elseif ($code -eq 0) { $killedAny = $true }
    }
    $script:remoteKilled[$id] = @{ key = [string]$c.key; at = $now; denied = $denied; maxCreated = $maxCreated }
    if ($denied) { Write-NotchLog "Celular: fechar de vez ($($targets.Count) processos, negado)" } else { Write-NotchLog "Celular: fechar de vez ($($targets.Count) processos)" }
    if ($killedAny) { Send-RemotePhoneClose $fresh.nome 'kill' }   # nada encerrado (tudo negado) = nada a avisar no PC
    if ($denied) { return New-RemoteFail 'negado' }
    New-RemoteOk
}
