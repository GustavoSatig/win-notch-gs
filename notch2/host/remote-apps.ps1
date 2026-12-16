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
# Usa: Write-NotchLog, Get-RemoteId, ConvertTo-RemoteName, Sort-RemoteByName, Get-RemoteNow, Get-RemoteSelfPids, $REMOTE_GAME_EXES, $REMOTE_GAME_PATHS,
#      $REMOTE_RUNNING_MAX, $REMOTE_FORCE_MIN_S, $REMOTE_FORCE_MAX_S, $script:REMOTE_SNAPSHOT/TRAYEXES/TRAYLIVE, $script:remoteClosing, $script:remoteRunning (remote.ps1),
#      Find-TrayStartApp, Test-TraySpyRunning, Get-TrayLive (tray.ps1), Get-ExeName, Update-StartApps, $script:startApps (apps.ps1), [Notch2.Tray.Registry] (tray.cs)
# Expõe: Get-RemoteRunning, ConvertTo-RemoteAppGroups, Read-ProtectedApps, Read-RemoteSnapshot, Get-RemoteTrayExes, Get-RemoteTrayLivePids
# Contrato: CONTRATOS.md §3.1 (running.list)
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
#   $closing    id -> @{ exe; at } de quem recebeu "Fechar"; $nowS agora (s)
# Devolve @{ items = @(@{ id; nome; janelas; fechando; forcar; onde; processos; ramMb; estado; soFechar }); exes = id -> @{ exe; at; protectedPids }; protegidos }
function ConvertTo-RemoteAppGroups($rows, $trayExes, $trayLivePids, $startApps, [int[]]$selfPids, $protection, $closing = @{}, [double]$nowS = 0.0) {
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
                inTrayExes = $false; live = $false; windowNode = $null; protectedPids = New-Object System.Collections.Generic.List[int] }
        }
        $g = $groups[$key]
        if ($root.created -lt $g.root.created) { $g.root = $root }   # o dono é o processo mais velho
        $g.pids.Add($n.pid)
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
        $estado = $null
        $c = $closing[$id]
        if ($c) {
            $age = $nowS - [double]$c.at
            if ($age -ge 0 -and $age -le $REMOTE_FORCE_MAX_S) { if ($age -lt $REMOTE_FORCE_MIN_S) { $estado = 'fechando' } else { $estado = 'continua' } }
        }
        $ram = [int][math]::Min(999999, [math]::Max(0, [math]::Round($g.ram / 1MB)))
        $item = @{ id = $id; nome = $nome; janelas = [int][math]::Min(999, $g.windows); fechando = ($null -ne $estado)
            forcar = ((($estado -eq 'continua') -or ($estado -eq 'negado')) -and -not $g.onlyClose); onde = $onde
            processos = [int][math]::Min(999, [math]::Max(1, $g.pids.Count)); ramMb = $ram; estado = $estado; soFechar = [bool]$g.onlyClose }
        $byId[$id] = @{ group = $g; exe = $named.path }
        if ($onde -eq 'janela') { $janela.Add($item) } elseif ($onde -eq 'bandeja') { $bandeja.Add($item) } else { $fundo.Add($item) }
    }
    $ordered = New-Object System.Collections.Generic.List[object]
    foreach ($i in @(Sort-RemoteByName $janela.ToArray())) { $ordered.Add($i) }
    foreach ($i in @(Sort-RemoteByName $bandeja.ToArray())) { $ordered.Add($i) }
    foreach ($i in @($fundo.ToArray() | Sort-Object -Property @{ Expression = { $_.ramMb }; Descending = $true }, @{ Expression = { $_.nome } })) { $ordered.Add($i) }
    $items = @($ordered.ToArray())
    if ($items.Count -gt $REMOTE_RUNNING_MAX) { $items = @($items[0..($REMOTE_RUNNING_MAX - 1)]) }
    $exes = @{}
    foreach ($i in $items) { $exes[$i.id] = @{ exe = $byId[$i.id].exe; at = $nowS; protectedPids = [int[]]$byId[$i.id].group.protectedPids.ToArray() } }
    @{ items = $items; exes = $exes; protegidos = [int][math]::Min(999, $protectedCount) }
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
    foreach ($id in @($script:remoteClosing.Keys)) { if (($now - [double]$script:remoteClosing[$id].at) -gt $REMOTE_FORCE_MAX_S) { $script:remoteClosing.Remove($id) } }
    $snap = & $script:REMOTE_SNAPSHOT
    if ($snap.blocked) { return $null }
    if (-not $script:remoteProtection) { $script:remoteProtection = Read-ProtectedApps }
    Update-StartApps
    $live = & $script:REMOTE_TRAYLIVE
    $list = ConvertTo-RemoteAppGroups @($snap.rows) @(& $script:REMOTE_TRAYEXES) $live $script:startApps (Get-RemoteSelfPids) $script:remoteProtection $script:remoteClosing $now
    $script:remoteRunning = $list.exes
    @{ apps = $list.items; protegidos = $list.protegidos }
}
