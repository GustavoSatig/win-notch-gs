# Ajustes do notch: avisos de uso da IA, Neko, abrir painel, dock, tecla Win, módulos e modos com a migração (funções puras: só convertem e validam, sem tocar no host)
# Config em português (config.json, seção notch); a interface fala inglês (ConvertTo-Ui* e ConvertFrom-Ui*)

$USAGE_LEVELS_ALLOWED = 50, 75, 90, 95      # níveis (%) que o notch sabe avisar
$USAGE_LEVELS_DEFAULT = 50, 75, 90, 95
$NEKO_MOODS = 'idle', 'working', 'waiting', 'done', 'sleepy', 'tired', 'limit'

# Lê uma propriedade de objeto do JSON ou de hashtable (null se não existir)
function Get-ExtraProp($obj, [string]$name) {
    if ($null -eq $obj) { return $null }
    # a vírgula impede o PowerShell de desembrulhar uma lista (vazia viraria null; de 1 item, o próprio item)
    if ($obj -is [System.Collections.IDictionary]) { if ($obj.Contains($name)) { return ,$obj[$name] } else { return $null } }
    $prop = $obj.PSObject.Properties[$name]
    if ($prop) { return ,$prop.Value } else { return $null }
}

# true/false de verdade; qualquer outra coisa (null, texto, número) vira o padrão
function ConvertTo-ExtraBool($value, $fallback) {
    if ($value -is [bool]) { return $value }
    $fallback
}

# Lista de níveis válidos (ordem crescente, sem repetir). Sem lista = padrão; lista só com lixo = padrão; lista vazia = vazia
function ConvertTo-UsageLevels($value) {
    if ($null -eq $value) { return @($USAGE_LEVELS_DEFAULT) }
    $items = @($value)   # 1 item vira lista de 1
    if (-not $items.Count) { return @() }
    $valid = New-Object System.Collections.ArrayList
    foreach ($item in $items) {
        if ($item -is [bool] -or $item -isnot [ValueType]) { continue }
        $n = 0
        try { $n = [int]$item } catch { continue }
        if ($n -ne [double]$item) { continue }
        if ($n -in $USAGE_LEVELS_ALLOWED -and -not $valid.Contains($n)) { [void]$valid.Add($n) }
    }
    if (-not $valid.Count) { return @($USAGE_LEVELS_DEFAULT) }
    @($valid | Sort-Object)
}

# Config (pt) -> avisosUso limpo: { ligado; niveis }
function ConvertTo-UsageAlerts($raw) {
    [ordered]@{
        ligado = ConvertTo-ExtraBool (Get-ExtraProp $raw 'ligado') $true
        niveis = @(ConvertTo-UsageLevels (Get-ExtraProp $raw 'niveis'))
    }
}

# UI (en: { on; levels }) -> avisosUso (pt) validado; recebe a mensagem inteira (campo usageAlerts)
function ConvertFrom-UiUsageAlerts($msg) {
    $ua = Get-ExtraProp $msg 'usageAlerts'
    [ordered]@{
        ligado = ConvertTo-ExtraBool (Get-ExtraProp $ua 'on') $true
        niveis = @(ConvertTo-UsageLevels (Get-ExtraProp $ua 'levels'))
    }
}

# avisosUso (pt) -> UI (en)
function ConvertTo-UiUsageAlerts($alerts) {
    $clean = ConvertTo-UsageAlerts $alerts
    @{ on = $clean.ligado; levels = @($clean.niveis) }
}

# Nomes que o Gustavo deu às contas do Claude (Ajustes › Uso da IA): chave da conta (12 hex) -> nome (até 24 caracteres), no máximo 8.
# O que não for chave válida, ou vier com nome vazio, some. A chave é o hash do organizationUuid (nunca o UUID, e-mail ou nome da conta)
$USAGE_ACCOUNTS_MAX = 8
$USAGE_ACCOUNT_LABEL_MAX = 24

# Config (pt: contasUso) ou campo da UI (usageAccounts) -> { chave = nome } limpo, em ordem de chave
function ConvertTo-UsageAccounts($raw) {
    $clean = [ordered]@{}
    if ($null -eq $raw -or $raw -is [string] -or $raw -is [ValueType]) { return $clean }
    $found = @{}
    if ($raw -is [System.Collections.IDictionary]) { foreach ($k in $raw.Keys) { $found[[string]$k] = $raw[$k] } }
    else { foreach ($prop in $raw.PSObject.Properties) { $found[[string]$prop.Name] = $prop.Value } }
    foreach ($key in @($found.Keys | Sort-Object)) {
        if ($clean.Count -ge $USAGE_ACCOUNTS_MAX) { break }
        $label = $found[$key]
        if ($key -cnotmatch '^[0-9a-f]{12}$' -or $label -isnot [string]) { continue }
        $label = ($label -replace '[\p{C}]', '').Trim()
        if ($label.Length -gt $USAGE_ACCOUNT_LABEL_MAX) { $label = $label.Substring(0, $USAGE_ACCOUNT_LABEL_MAX).TrimEnd() }
        if ($label) { $clean[$key] = $label }
    }
    $clean
}

# UI (usageAccounts) -> contasUso (pt) validado; recebe a mensagem inteira. Sem o campo (UI antiga) devolve $null: o host mantém o salvo
function ConvertFrom-UiUsageAccounts($msg) {
    $ua = Get-ExtraProp $msg 'usageAccounts'
    if ($null -eq $ua) { return $null }
    ConvertTo-UsageAccounts $ua
}

# contasUso (pt) -> UI (en: usageAccounts)
function ConvertTo-UiUsageAccounts($accounts) {
    $clean = ConvertTo-UsageAccounts $accounts
    $ui = @{}
    foreach ($k in $clean.Keys) { $ui[$k] = $clean[$k] }
    $ui
}

# Cor #RRGGBB (maiúsculas) ou null
function ConvertTo-ExtraColor($value) {
    if ($value -is [string] -and $value -match '^#[0-9A-Fa-f]{6}$') { return $value.ToUpperInvariant() }
    $null
}

$NEKO_SLOTS = 'cabeca', 'rosto', 'pescoco'   # encaixes dos enfeites (pt), na ordem da interface
$NEKO_SLOT_UI = @{ cabeca = 'head'; rosto = 'face'; pescoco = 'neck' }
$NEKO_GESTURES = @{ nenhum = 'none'; eventos = 'events'; todos = 'all' }   # gestos (pt -> en); padrão: todos

# Id de bicho ou enfeite (a-z, 0-9 e -, até 32; diferencia maiúsculas) ou null. O host não confere se existe: a interface cai no padrão
function ConvertTo-NekoId($value) {
    if ($value -is [string] -and $value -cmatch '^[a-z0-9-]{1,32}$') { return $value }
    $null
}

# Um humor limpo: { ligado; cor; brilho } (cor e brilho null = padrão do humor / segue o geral)
function ConvertTo-NekoMood($raw, [bool]$isBase) {
    $glow = Get-ExtraProp $raw 'brilho'
    [ordered]@{
        ligado = $(if ($isBase) { $true } else { ConvertTo-ExtraBool (Get-ExtraProp $raw 'ligado') $true })   # "idle" (De boa) nunca desliga
        cor    = ConvertTo-ExtraColor (Get-ExtraProp $raw 'cor')
        brilho = $(if ($glow -is [bool]) { $glow } else { $null })
    }
}

# Config (pt) -> neko limpo: { brilho; humores = { idle..limit }; bicho; acessorios = { cabeca; rosto; pescoco }; gestos }
# Humor desconhecido é ignorado; bicho inválido = 'neko'; enfeite inválido = null; gesto inválido = 'todos'
function ConvertTo-NekoSettings($raw) {
    $moods = Get-ExtraProp $raw 'humores'
    $clean = [ordered]@{}
    foreach ($m in $NEKO_MOODS) { $clean[$m] = ConvertTo-NekoMood (Get-ExtraProp $moods $m) ($m -eq 'idle') }
    $species = ConvertTo-NekoId (Get-ExtraProp $raw 'bicho')
    $rawAcc = Get-ExtraProp $raw 'acessorios'
    $acc = [ordered]@{}
    foreach ($slot in $NEKO_SLOTS) { $acc[$slot] = ConvertTo-NekoId (Get-ExtraProp $rawAcc $slot) }
    $gesture = Get-ExtraProp $raw 'gestos'
    [ordered]@{
        brilho     = ConvertTo-ExtraBool (Get-ExtraProp $raw 'brilho') $true
        humores    = $clean
        bicho      = $(if ($species) { $species } else { 'neko' })
        acessorios = $acc
        gestos     = $(if ($gesture -is [string] -and $NEKO_GESTURES.Keys -ccontains $gesture) { $gesture } else { 'todos' })
    }
}

# UI (en: { glow; moods = { id = { on; color; glow } }; species; accessories = { head; face; neck }; gestures }) -> neko (pt) validado
# Recebe a mensagem inteira (campo neko). Monta do zero: campo que não passar por aqui é apagado ao salvar
function ConvertFrom-UiNeko($msg) {
    $n = Get-ExtraProp $msg 'neko'
    $moods = Get-ExtraProp $n 'moods'
    $asPt = [ordered]@{}
    foreach ($m in $NEKO_MOODS) {
        $ui = Get-ExtraProp $moods $m
        $asPt[$m] = [ordered]@{ ligado = Get-ExtraProp $ui 'on'; cor = Get-ExtraProp $ui 'color'; brilho = Get-ExtraProp $ui 'glow' }
    }
    $uiAcc = Get-ExtraProp $n 'accessories'
    $accPt = [ordered]@{}
    foreach ($slot in $NEKO_SLOTS) { $accPt[$slot] = Get-ExtraProp $uiAcc $NEKO_SLOT_UI[$slot] }
    $uiGesture = Get-ExtraProp $n 'gestures'
    $gesturePt = $null
    foreach ($pt in $NEKO_GESTURES.Keys) { if ($uiGesture -is [string] -and $NEKO_GESTURES[$pt] -ceq $uiGesture) { $gesturePt = $pt } }
    ConvertTo-NekoSettings ([ordered]@{ brilho = Get-ExtraProp $n 'glow'; humores = $asPt; bicho = Get-ExtraProp $n 'species'; acessorios = $accPt; gestos = $gesturePt })
}

# neko (pt) -> UI (en)
function ConvertTo-UiNeko($neko) {
    $clean = ConvertTo-NekoSettings $neko
    $moods = @{}
    foreach ($m in $NEKO_MOODS) {
        $h = $clean.humores[$m]
        $moods[$m] = @{ on = $h.ligado; color = $h.cor; glow = $h.brilho }
    }
    $acc = @{}
    foreach ($slot in $NEKO_SLOTS) { $acc[$NEKO_SLOT_UI[$slot]] = $clean.acessorios[$slot] }
    @{ glow = $clean.brilho; moods = $moods; species = $clean.bicho; accessories = $acc; gestures = $NEKO_GESTURES[$clean.gestos] }
}

# ---------- Abrir painel, dock e módulos ----------
# dock.esconderBarra = barra do Windows no Modo Dock (a interface recebe em hideTaskbar.dock, não dentro de dock)
# Config (pt) <-> interface (en). Valor inválido ou chave que falta = padrão; chave desconhecida é descartada

# dock.borda = onde o dock fica na tela: 'base' (padrão) ou 'topo' (a interface recebe em dock.edge: 'bottom' | 'top'; capacidade dockTop)
# dock.reservar = reserva de espaço no Dock · Completo; dock.reservarNeko = no Dock · Neko (padrão desligado: o dock fica por cima dos apps)
# dock.miniaturas = miniaturas ao vivo das janelas na prévia do dock (padrão ligado; só na memória, nada vai para disco; capacidade dockThumbs)
# dock.abertosPrimeiro = apps com janela aberta vêm antes dos fechados na barra (padrão ligado); desligado, os fixados ficam parados na ordem do apps.json (arrastar muda essa ordem)
# dock.notificacoes = número de notificações pendentes de cada app no selo do ícone (padrão ligado; só o número, lido do banco da Central; capacidade dockBadges)
# dock.bandeja = ícones promovidos da bandeja do Windows à vista no dock, antes do "^" (padrão: ver $DOCK_DEFAULTS; lê só o registro e os processos deles, a cada 5 s com o dock à mostra; capacidade tray)
# dock.menuBandeja = menu nativo dos apps da bandeja e "Fechar" pelo notch (padrão ligado; liga a espiã Shell_TrayWnd do tray-spy.cs; desligado a espiã é destruída; capacidade tray)
# dock.abasNavegador = abas do Opera GX ao lado da prévia do dock (padrão ligado; lê só os títulos das abas, só na memória e só ao abrir a prévia; global: não entra nos perfis nem no arquivo de levar ajustes; capacidade browserTabs)
$DOCK_FLAGS = 'abertos', 'reservar', 'reservarNeko', 'status', 'data', 'miniaturas', 'notificacoes', 'abertosPrimeiro', 'bandeja', 'menuBandeja', 'abasNavegador'   # chaves liga/desliga do dock (pt) que a interface vê dentro de dock
$DOCK_DEFAULTS = @{ abertos = $true; reservar = $true; reservarNeko = $false; status = $true; data = $true; miniaturas = $true; notificacoes = $true; abertosPrimeiro = $true; bandeja = $false; menuBandeja = $true; abasNavegador = $true; esconderBarra = $true }
$DOCK_FLAG_UI = @{ abertos = 'openApps'; reservar = 'reserve'; reservarNeko = 'reserveNeko'; status = 'status'; data = 'date'; miniaturas = 'thumbnails'; notificacoes = 'notifications'; abertosPrimeiro = 'openFirst'; bandeja = 'tray'; menuBandeja = 'trayMenu'; abasNavegador = 'browserTabs' }
# Opções do dock que só existem no config.json ligadas (desligada é o padrão: a chave nem entra, como notificacoesMapa). A interface vê em dock.autoHide e dock.magnify
$DOCK_OPTIONAL_FLAGS = 'esconderSozinho', 'ampliar'
$DOCK_OPTIONAL_UI = @{ esconderSozinho = 'autoHide'; ampliar = 'magnify' }
$MODULE_KEYS = 'claude', 'desktop', 'midia', 'agenda', 'apps', 'acessorios', 'docker', 'agentes', 'uso', 'fila', 'ia', 'trabalho', 'impressora'   # módulos (pt)
$MODULE_UI = @{ claude = 'claude'; desktop = 'claudeDesktop'; midia = 'media'; agenda = 'agenda'; apps = 'apps'; acessorios = 'accessories'; docker = 'docker'; agentes = 'agents'; uso = 'usage'; fila = 'queue'; ia = 'chat'; trabalho = 'work'; impressora = 'printer' }
$PACK_KEYS = 'jogos', 'trabalho'   # pacotes (pt): para que o note serve
$PACK_UI = @{ jogos = 'games'; trabalho = 'work' }

# abrirPainel: 'passar' (ao parar o mouse) ou 'clicar'; qualquer outra coisa = passar
function ConvertTo-OpenPanel($value) {
    if ($value -is [string] -and $value -eq 'clicar') { return 'clicar' }
    'passar'
}

# UI ('hover' | 'click') -> abrirPainel (pt); recebe a mensagem inteira (campo openPanel)
function ConvertFrom-UiOpenPanel($msg) {
    if ((Get-ExtraProp $msg 'openPanel') -eq 'click') { return 'clicar' }
    'passar'
}

# abrirPainel (pt) -> UI
function ConvertTo-UiOpenPanel($value) {
    if ((ConvertTo-OpenPanel $value) -eq 'clicar') { return 'click' }
    'hover'
}

# Config (pt) -> dock limpo: { abertos; reservar; reservarNeko; status; data; miniaturas; notificacoes; abertosPrimeiro; bandeja; menuBandeja; abasNavegador; esconderBarra; borda }
# esconderBarra = barra do Windows no Modo Dock; borda = 'base' (padrão) | 'topo' (só minúsculas; qualquer outra coisa = 'base')
function ConvertTo-DockSettings($raw) {
    $dock = [ordered]@{}
    foreach ($k in $DOCK_FLAGS) { $dock[$k] = ConvertTo-ExtraBool (Get-ExtraProp $raw $k) $DOCK_DEFAULTS[$k] }
    $dock['esconderBarra'] = ConvertTo-ExtraBool (Get-ExtraProp $raw 'esconderBarra') $DOCK_DEFAULTS.esconderBarra
    $edgeRaw = Get-ExtraProp $raw 'borda'
    $dock['borda'] = $(if ($edgeRaw -is [string] -and $edgeRaw -ceq 'topo') { 'topo' } else { 'base' })
    foreach ($k in $DOCK_OPTIONAL_FLAGS) { if ((Get-ExtraProp $raw $k) -is [bool] -and (Get-ExtraProp $raw $k)) { $dock[$k] = $true } }
    $dock
}

# UI (en: dock = { openApps; reserve; reserveNeko; status; date; thumbnails; notifications; openFirst; tray; trayMenu; browserTabs; autoHide; magnify; edge }, hideTaskbar.dock) -> dock (pt) validado; recebe a mensagem inteira
# edge: 'bottom' | 'top' (qualquer outra coisa = base). autoHide e magnify sem o campo na mensagem (UI antiga): mantêm o valor de $kept (o dock salvo)
function ConvertFrom-UiDock($msg, $kept = $null) {
    $ui = Get-ExtraProp $msg 'dock'
    $asPt = [ordered]@{}
    foreach ($k in $DOCK_FLAGS) { $asPt[$k] = Get-ExtraProp $ui $DOCK_FLAG_UI[$k] }
    foreach ($k in $DOCK_OPTIONAL_FLAGS) {
        $v = Get-ExtraProp $ui $DOCK_OPTIONAL_UI[$k]
        $asPt[$k] = $(if ($null -eq $v) { Get-ExtraProp $kept $k } else { $v })
    }
    $asPt['esconderBarra'] = Get-ExtraProp (Get-ExtraProp $msg 'hideTaskbar') 'dock'
    $uiEdge = Get-ExtraProp $ui 'edge'
    $asPt['borda'] = $(if ($uiEdge -is [string] -and $uiEdge -ceq 'top') { 'topo' } else { 'base' })
    ConvertTo-DockSettings $asPt
}

# dock (pt) -> UI (en); a barra do Windows vai em hideTaskbar (ConvertTo-UiHideTaskbar)
function ConvertTo-UiDock($dock) {
    $clean = ConvertTo-DockSettings $dock
    $ui = @{}
    foreach ($k in $DOCK_FLAGS) { $ui[$DOCK_FLAG_UI[$k]] = $clean[$k] }
    $ui['edge'] = $(if ($clean['borda'] -ceq 'topo') { 'top' } else { 'bottom' })
    foreach ($k in $DOCK_OPTIONAL_FLAGS) { $ui[$DOCK_OPTIONAL_UI[$k]] = [bool]$clean[$k] }
    $ui
}

# dock.notificacoesMapa = id do app no banco da Central -> chave do app do dock ('' = esquecido); só do host, não vai para a interface
$NOTIF_MAP_MAX = 50   # máximo de ajustes do mapa

# O valor do mapa é válido? '' (esquecido) ou chave do dock ("exe:..." / "aumid:..."), sem "|" (chave de janela instável), até 1024 caracteres (função pura)
function Test-NotificationMapValue($value) {
    if ($value -isnot [string]) { return $false }
    if ($value -eq '') { return $true }
    $value.Length -le 1024 -and $value.IndexOf('|') -lt 0 -and ($value.StartsWith('exe:', [StringComparison]::Ordinal) -or $value.StartsWith('aumid:', [StringComparison]::Ordinal)) -and $value -notmatch '[\x00-\x1f\x7f]'
}

# Config (JSON lido ou hashtable) -> mapa limpo [ordered]@{ id = valor }; descarta o inválido, tira duplicata sem diferenciar maiúsculas e corta em $NOTIF_MAP_MAX (função pura)
function ConvertTo-NotificationMap($raw) {
    $map = [ordered]@{}
    $pairs = @()
    if ($raw -is [System.Collections.IDictionary]) { foreach ($k in $raw.Keys) { $pairs += , @($k, $raw[$k]) } }
    elseif ($raw -is [pscustomobject]) { foreach ($p in $raw.PSObject.Properties) { $pairs += , @($p.Name, $p.Value) } }
    $seenIds = @{}   # @{} não diferencia maiúsculas: serve para achar o id repetido
    foreach ($pair in $pairs) {
        if ($map.Count -ge $NOTIF_MAP_MAX) { break }
        $mapId = [string]$pair[0]
        if ($mapId.Length -eq 0 -or $mapId.Length -gt 256 -or $mapId -match '[\x00-\x1f\x7f]') { continue }
        if (-not (Test-NotificationMapValue $pair[1])) { continue }
        if ($seenIds.ContainsKey($mapId)) { continue }
        $seenIds[$mapId] = $true
        $map[$mapId] = [string]$pair[1]
    }
    $map
}

# Config (pt) -> módulos limpos: todos os conhecidos, ligados por padrão
function ConvertTo-ModuleSettings($raw) {
    $modules = [ordered]@{}
    foreach ($k in $MODULE_KEYS) { $modules[$k] = ConvertTo-ExtraBool (Get-ExtraProp $raw $k) $true }
    $modules
}

# UI (en: { claude; claudeDesktop; media; ... }) -> módulos (pt) validados; recebe a mensagem inteira (campo modules)
function ConvertFrom-UiModules($msg) {
    $ui = Get-ExtraProp $msg 'modules'
    $asPt = [ordered]@{}
    foreach ($k in $MODULE_KEYS) { $asPt[$k] = Get-ExtraProp $ui $MODULE_UI[$k] }
    ConvertTo-ModuleSettings $asPt
}

# módulos (pt) -> UI (en)
function ConvertTo-UiModules($modules) {
    $clean = ConvertTo-ModuleSettings $modules
    $ui = @{}
    foreach ($k in $MODULE_KEYS) { $ui[$MODULE_UI[$k]] = $clean[$k] }
    $ui
}

# ---------- Pacotes ----------
# pacotes (pt) <-> packs (UI): { jogos; trabalho } <-> { games; work }. Os dois ligados por padrão; só o booleano $false desliga

# Config (pt) -> pacotes limpos
function ConvertTo-PackSettings($raw) {
    $packs = [ordered]@{}
    foreach ($k in $PACK_KEYS) { $packs[$k] = ConvertTo-ExtraBool (Get-ExtraProp $raw $k) $true }
    $packs
}

# UI (en: { games; work }) -> pacotes (pt); recebe a mensagem inteira (campo packs). Sem o campo, ou com valor inválido, mantém o de $kept (os pacotes salvos)
function ConvertFrom-UiPacks($msg, $kept = $null) {
    $ui = Get-ExtraProp $msg 'packs'
    $saved = ConvertTo-PackSettings $kept
    $packs = [ordered]@{}
    foreach ($k in $PACK_KEYS) { $packs[$k] = ConvertTo-ExtraBool (Get-ExtraProp $ui $PACK_UI[$k]) $saved[$k] }
    $packs
}

# pacotes (pt) -> UI (en)
function ConvertTo-UiPacks($packs) {
    $clean = ConvertTo-PackSettings $packs
    $ui = @{}
    foreach ($k in $PACK_KEYS) { $ui[$PACK_UI[$k]] = $clean[$k] }
    $ui
}

# ---------- Tecla Win ----------
# teclaWin (pt) <-> winKey (UI). Padrão: tecla desligada e os atalhos todos ligados; valor que não é booleano = padrão; chave desconhecida é descartada
$WINKEY_FLAGS = 'ligado', 'pesquisar', 'avisos', 'controles', 'bandeja', 'numeros', 'tarefas', 'altTab', 'pausarAnticheat'   # chaves liga/desliga (pt)
$WINKEY_DEFAULTS = @{ ligado = $false; pesquisar = $true; avisos = $true; controles = $true; bandeja = $true; numeros = $true; tarefas = $true; altTab = $false; pausarAnticheat = $true }   # altTab (Alt+Tab do notch) troca um hábito: nasce desligado
$WINKEY_UI = @{ ligado = 'enabled'; pesquisar = 'search'; avisos = 'notices'; controles = 'quick'; bandeja = 'tray'; numeros = 'digits'; tarefas = 'tasks'; altTab = 'altTab'; pausarAnticheat = 'pauseAnticheat' }

# Config (pt) -> teclaWin limpo: { ligado; pesquisar; avisos; controles; bandeja; numeros; tarefas; altTab; pausarAnticheat }
function ConvertTo-WinKeySettings($raw) {
    $clean = [ordered]@{}
    foreach ($k in $WINKEY_FLAGS) { $clean[$k] = ConvertTo-ExtraBool (Get-ExtraProp $raw $k) $WINKEY_DEFAULTS[$k] }
    $clean
}

# UI (en: { enabled; search; notices; quick; tray; digits; tasks; altTab; pauseAnticheat }) -> teclaWin (pt) validado; recebe a mensagem inteira (campo winKey)
function ConvertFrom-UiWinKey($msg) {
    $ui = Get-ExtraProp $msg 'winKey'
    $asPt = [ordered]@{}
    foreach ($k in $WINKEY_FLAGS) { $asPt[$k] = Get-ExtraProp $ui $WINKEY_UI[$k] }
    ConvertTo-WinKeySettings $asPt
}

# teclaWin (pt) -> UI (en)
function ConvertTo-UiWinKey($winKey) {
    $clean = ConvertTo-WinKeySettings $winKey
    $ui = @{}
    foreach ($k in $WINKEY_FLAGS) { $ui[$WINKEY_UI[$k]] = $clean[$k] }
    $ui
}

# ---------- Microfone ----------
# microfone (pt) <-> mic (UI): { atalho } <-> { hotkey }. 'nenhum' <-> 'off', 'ctrlAltM' e 'pause' iguais. Padrão ctrlAltM; valor desconhecido = padrão
$MIC_HOTKEYS = 'nenhum', 'ctrlAltM', 'pause'   # valores do config (pt); a interface usa 'off' no lugar de 'nenhum'
$MIC_HOTKEY_DEFAULT = 'ctrlAltM'

# Config (pt) -> microfone limpo: @{ atalho }
function ConvertTo-MicSettings($raw) {
    $key = Get-ExtraProp $raw 'atalho'
    $name = $MIC_HOTKEY_DEFAULT
    if ($key -is [string] -and $MIC_HOTKEYS -ccontains $key) { $name = [string]$key }
    [ordered]@{ atalho = $name }
}

# A mensagem da interface traz o campo mic? (sem ele, o salvamento mantém o que está salvo)
function Test-UiMic($msg) {
    $ui = Get-ExtraProp $msg 'mic'
    ($null -ne $ui) -and ($null -ne (Get-ExtraProp $ui 'hotkey'))
}

# UI (en: { hotkey: 'off' | 'ctrlAltM' | 'pause' }) -> microfone (pt) validado; recebe a mensagem inteira (campo mic)
function ConvertFrom-UiMic($msg) {
    $hotkey = Get-ExtraProp (Get-ExtraProp $msg 'mic') 'hotkey'
    $asPt = @{ atalho = $null }
    if ($hotkey -is [string]) { $asPt.atalho = $(if ($hotkey -ceq 'off') { 'nenhum' } else { [string]$hotkey }) }
    ConvertTo-MicSettings $asPt
}

# microfone (pt) -> UI (en)
function ConvertTo-UiMic($mic) {
    $clean = ConvertTo-MicSettings $mic
    @{ hotkey = $(if ($clean.atalho -ceq 'nenhum') { 'off' } else { [string]$clean.atalho }) }
}

# ---------- Aparência: movimento, abas e destaque ----------
# visual (pt) <-> look (UI): { movimento, abas, destaque, vidro } <-> { motion, tabs, accent, glass }. Padrão: automático, ícones, branco, vidro desligado; valor inválido = padrão, campo a campo
# movimento: automatico | fluido | equilibrado | economia <-> auto | fluid | balanced | economy; abas: icones | texto <-> icons | text
# destaque: branco | humor | capa | #RRGGBB <-> white | mood | cover | #RRGGBB; vidro (papel de parede desfocado atrás do fundo; wallpaper.ps1): nao | suave | forte <-> off | soft | strong
$VISUAL_MOTION_UI = @{ automatico = 'auto'; fluido = 'fluid'; equilibrado = 'balanced'; economia = 'economy' }
$VISUAL_TABS_UI = @{ icones = 'icons'; texto = 'text' }
$VISUAL_ACCENT_UI = @{ branco = 'white'; humor = 'mood'; capa = 'cover' }
$VISUAL_GLASS_UI = @{ nao = 'off'; suave = 'soft'; forte = 'strong' }

# Valor de um mapa pt -> en: devolve o nome pt se o valor é um deles (diferencia maiúsculas), senão o padrão
function ConvertTo-VisualChoice($value, $map, [string]$fallback) {
    if ($value -is [string] -and @($map.Keys) -ccontains $value) { return [string]$value }   # hashtable ignora maiúsculas: a conferência é pelas chaves
    $fallback
}

# Config (pt) -> visual limpo: @{ movimento; abas; destaque; vidro }
function ConvertTo-VisualSettings($raw) {
    $accent = Get-ExtraProp $raw 'destaque'
    $name = 'branco'
    if ($accent -is [string] -and @($VISUAL_ACCENT_UI.Keys) -ccontains $accent) { $name = [string]$accent }
    else { $hex = ConvertTo-ExtraColor $accent; if ($hex) { $name = $hex } }
    [ordered]@{
        movimento = ConvertTo-VisualChoice (Get-ExtraProp $raw 'movimento') $VISUAL_MOTION_UI 'automatico'
        abas      = ConvertTo-VisualChoice (Get-ExtraProp $raw 'abas') $VISUAL_TABS_UI 'icones'
        destaque  = $name
        vidro     = ConvertTo-VisualChoice (Get-ExtraProp $raw 'vidro') $VISUAL_GLASS_UI 'nao'
    }
}

# A mensagem da interface traz o campo look? (sem ele, o salvamento mantém o que está salvo)
function Test-UiVisual($msg) {
    $ui = Get-ExtraProp $msg 'look'
    Test-StyleObject $ui
}

# UI (en) -> visual (pt) validado; recebe a mensagem inteira (campo look). Campo que falta ou não vale = padrão
function ConvertFrom-UiVisual($msg) {
    $ui = Get-ExtraProp $msg 'look'
    $motion = Get-ExtraProp $ui 'motion'
    $tabs = Get-ExtraProp $ui 'tabs'
    $accent = Get-ExtraProp $ui 'accent'
    $glass = Get-ExtraProp $ui 'glass'
    $asPt = [ordered]@{ movimento = $null; abas = $null; destaque = $null; vidro = $null }
    foreach ($pt in $VISUAL_MOTION_UI.Keys) { if ($motion -is [string] -and $VISUAL_MOTION_UI[$pt] -ceq $motion) { $asPt.movimento = $pt } }
    foreach ($pt in $VISUAL_TABS_UI.Keys) { if ($tabs -is [string] -and $VISUAL_TABS_UI[$pt] -ceq $tabs) { $asPt.abas = $pt } }
    foreach ($pt in $VISUAL_ACCENT_UI.Keys) { if ($accent -is [string] -and $VISUAL_ACCENT_UI[$pt] -ceq $accent) { $asPt.destaque = $pt } }
    foreach ($pt in $VISUAL_GLASS_UI.Keys) { if ($glass -is [string] -and $VISUAL_GLASS_UI[$pt] -ceq $glass) { $asPt.vidro = $pt } }
    if ($null -eq $asPt.destaque) { $asPt.destaque = $accent }   # #RRGGBB passa (validado em ConvertTo-VisualSettings)
    ConvertTo-VisualSettings $asPt
}

# visual (pt) -> UI (en)
function ConvertTo-UiVisual($visual) {
    $clean = ConvertTo-VisualSettings $visual
    $accent = $clean.destaque
    if (@($VISUAL_ACCENT_UI.Keys) -ccontains $accent) { $accent = $VISUAL_ACCENT_UI[$accent] }
    @{ motion = $VISUAL_MOTION_UI[$clean.movimento]; tabs = $VISUAL_TABS_UI[$clean.abas]; accent = $accent; glass = $VISUAL_GLASS_UI[$clean.vidro] }
}

# ---------- Celular ----------
# celular (pt) <-> phone (UI): { ligado, verTela, notchInteiro, controlarTela, touchpad, minutosTela } <-> { enabled, screen, mirror, control, touchpad, screenMinutes }. Padrão: tudo desligado; valor que não é booleano = padrão; chave desconhecida é descartada
# verTela = "Deixar o celular ver a tela do PC"; controlarTela = "Deixar o celular controlar a tela" (mouse e teclado; só vale com verTela ligado) (screen-share.ps1); notchInteiro = "Notch inteiro no celular" (phone-mirror.ps1); touchpad = "Usar o celular como touchpad e teclado" (sem ver a tela; input-share.ps1)
# minutosTela = "Cada sessão da tela dura": 5, 15 ou 30 minutos (screen-share.ps1); ausente, texto ou outro número = 5
function ConvertTo-PhoneScreenMinutes($v) {
    if ($null -eq $v -or $v -is [bool] -or $v -is [string]) { return 5 }
    $n = 0
    try { $n = [int]$v } catch { return 5 }
    if ([double]$v -ne [double]$n) { return 5 }
    if ($n -in 5, 15, 30) { return $n }
    5
}

function ConvertTo-PhoneSettings($raw) {
    [ordered]@{
        ligado        = (ConvertTo-ExtraBool (Get-ExtraProp $raw 'ligado') $false)
        verTela       = (ConvertTo-ExtraBool (Get-ExtraProp $raw 'verTela') $false)
        notchInteiro  = (ConvertTo-ExtraBool (Get-ExtraProp $raw 'notchInteiro') $false)
        controlarTela = (ConvertTo-ExtraBool (Get-ExtraProp $raw 'controlarTela') $false)
        touchpad      = (ConvertTo-ExtraBool (Get-ExtraProp $raw 'touchpad') $false)
        minutosTela   = (ConvertTo-PhoneScreenMinutes (Get-ExtraProp $raw 'minutosTela'))
    }
}

# UI (en: { enabled, screen, mirror, control, touchpad }) -> celular (pt) validado; recebe a mensagem inteira (campo phone)
function ConvertFrom-UiPhone($msg) {
    $phoneUi = Get-ExtraProp $msg 'phone'
    ConvertTo-PhoneSettings @{ ligado = (Get-ExtraProp $phoneUi 'enabled'); verTela = (Get-ExtraProp $phoneUi 'screen'); notchInteiro = (Get-ExtraProp $phoneUi 'mirror'); controlarTela = (Get-ExtraProp $phoneUi 'control'); touchpad = (Get-ExtraProp $phoneUi 'touchpad'); minutosTela = (Get-ExtraProp $phoneUi 'screenMinutes') }
}

# celular (pt) -> UI (en)
function ConvertTo-UiPhone($phone) {
    $clean = ConvertTo-PhoneSettings $phone
    @{ enabled = [bool]$clean.ligado; screen = [bool]$clean.verTela; mirror = [bool]$clean.notchInteiro; control = [bool]$clean.controlarTela; touchpad = [bool]$clean.touchpad; screenMinutes = [int]$clean.minutosTela }
}

# ---------- API local ----------
# api (pt) <-> api (UI): { ligada } <-> { enabled }. Padrão: desligada; valor que não é booleano = padrão; chave desconhecida é descartada
function ConvertTo-ApiSettings($raw) {
    [ordered]@{ ligada = (ConvertTo-ExtraBool (Get-ExtraProp $raw 'ligada') $false) }
}

# UI (en: { enabled }) -> api (pt) validado; recebe a mensagem inteira (campo api)
function ConvertFrom-UiApi($msg) {
    ConvertTo-ApiSettings @{ ligada = (Get-ExtraProp (Get-ExtraProp $msg 'api') 'enabled') }
}

# api (pt) -> UI (en)
function ConvertTo-UiApi($api) {
    @{ enabled = [bool](ConvertTo-ApiSettings $api).ligada }
}

# ---------- Modos (Notch e Dock) ----------
# modo: 'notch' (topo ou ilha) | 'dock' (base da tela, centralizado). variante.notch: 'neko' | 'faixa'; variante.dock: 'neko' | 'completo'
# Barra do Windows por modo: esconderBarra (raiz da seção) vale no Modo Notch; dock.esconderBarra vale no Modo Dock
$LAYOUTS = 'notch', 'dock'              # as duas superfícies (percorre variante e barra do Windows); não leva 'ambos'
$MODES = 'notch', 'dock', 'ambos'       # os modos do config: 'ambos' = notch no topo e dock na base, duas janelas (dock-window.ps1)
$NOTCH_VARIANTS = 'neko', 'faixa'
$DOCK_VARIANTS = 'neko', 'completo'
$VARIANT_TO_UI = @{ neko = 'neko'; faixa = 'strip'; completo = 'full' }
$HIDE_TASKBAR_DEFAULTS = @{ notch = $false; dock = $true }      # modo nunca configurado: no Dock a barra do Windows some
$BAR_PLACE = [ordered]@{ x = 0.5; y = 1.0; flutuante = $true }   # posição "barra" de antes dos modos: ilha no meio da base da tela

# modo (pt ou en: 'dock' é igual nos dois; 'ambos' = 'both' da interface) -> 'notch' | 'dock' | 'ambos'; qualquer outra coisa = notch
function ConvertTo-Layout($value) {
    if ($value -is [string] -and $value -in $MODES) { return $value.ToLowerInvariant() }
    if ($value -is [string] -and $value -eq 'both') { return 'ambos' }
    'notch'
}

# modo (pt) -> o `layout` da interface: 'notch' | 'dock' | 'both'
function ConvertTo-UiLayout($value) {
    $mode = ConvertTo-Layout $value
    if ($mode -eq 'ambos') { return 'both' }
    $mode
}

# Config (pt) -> variante limpa: { notch = 'neko' | 'faixa'; dock = 'neko' | 'completo' }
function ConvertTo-Variants($raw) {
    $n = Get-ExtraProp $raw 'notch'
    $d = Get-ExtraProp $raw 'dock'
    [ordered]@{
        notch = $(if ($n -is [string] -and $n -in $NOTCH_VARIANTS) { $n.ToLowerInvariant() } else { 'faixa' })
        dock  = $(if ($d -is [string] -and $d -in $DOCK_VARIANTS) { $d.ToLowerInvariant() } else { 'completo' })
    }
}

# UI (campo layout) -> modo (pt); recebe a mensagem inteira
function ConvertFrom-UiLayout($msg) { ConvertTo-Layout (Get-ExtraProp $msg 'layout') }

# UI (en: variant = { notch: 'neko' | 'strip'; dock: 'neko' | 'full' }) -> variante (pt) validada; recebe a mensagem inteira
function ConvertFrom-UiVariants($msg) {
    $ui = Get-ExtraProp $msg 'variant'
    $asPt = @{}
    foreach ($k in $LAYOUTS) {
        $v = Get-ExtraProp $ui $k
        $asPt[$k] = $(foreach ($pt in $VARIANT_TO_UI.Keys) { if ($v -is [string] -and $VARIANT_TO_UI[$pt] -ceq $v) { $pt } })
    }
    ConvertTo-Variants $asPt
}

# variante (pt) -> UI (en)
function ConvertTo-UiVariants($variants) {
    $clean = ConvertTo-Variants $variants
    @{ notch = $VARIANT_TO_UI[$clean.notch]; dock = $VARIANT_TO_UI[$clean.dock] }
}

# ---------- Modo fino ----------
# fino (pt) <-> thin (UI): booleano, padrão desligado (valor que não é booleano = padrão). Só manual (menu do botão direito e Ajustes › Fechado):
# em repouso o notch vira uma linha no topo (no Modo Dock, só o Neko sentado) e os avisos de baixa prioridade somem. Com ele ligado e a ponte do celular de pé,
# o host cria celular\fino.ativo (phone.ps1) e a ponte manda "Claude terminou" como push
function ConvertTo-ThinSetting($value) { [bool](ConvertTo-ExtraBool $value $false) }

# UI (thin) -> fino (pt) validado; recebe a mensagem inteira
function ConvertFrom-UiThin($msg) { ConvertTo-ThinSetting (Get-ExtraProp $msg 'thin') }

# fino (pt) -> UI (en)
function ConvertTo-UiThin($thin) { ConvertTo-ThinSetting $thin }

# Barra do Windows por modo (pt) -> UI (en: hideTaskbar = { notch; dock }); recebe a seção limpa
function ConvertTo-UiHideTaskbar($s) {
    @{
        notch = [bool](ConvertTo-ExtraBool (Get-ExtraProp $s 'esconderBarra') $HIDE_TASKBAR_DEFAULTS.notch)
        dock  = [bool](ConvertTo-DockSettings (Get-ExtraProp $s 'dock')).esconderBarra
    }
}

# UI (hideTaskbar.notch) -> esconderBarra do Modo Notch (pt); o do Dock vem em ConvertFrom-UiDock
function ConvertFrom-UiHideTaskbar($msg) {
    ConvertTo-ExtraBool (Get-ExtraProp (Get-ExtraProp $msg 'hideTaskbar') 'notch') $HIDE_TASKBAR_DEFAULTS.notch
}

# A barra do Windows deve ficar escondida no modo atual? Recebe a seção notch crua do config.json ou a limpa do host.
# Sem modo (config de antes dos modos): vale o esconderBarra antigo, que a migração leva para o modo em uso.
# Usada pelo host (Sync-TaskbarHidden), pela manutenção (Sync-Watchdog, Sobre) e pelo vigia (scripts\vigia.ps1)
function Test-HideTaskbarFor($section) {
    $mode = Get-ExtraProp $section 'modo'
    if ($null -eq $mode) { return [bool](Get-ExtraProp $section 'esconderBarra') }
    if ((ConvertTo-Layout $mode) -in 'dock', 'ambos') { return [bool](ConvertTo-DockSettings (Get-ExtraProp $section 'dock')).esconderBarra }   # em 'ambos' vale a regra do dock
    [bool](ConvertTo-ExtraBool (Get-ExtraProp $section 'esconderBarra') $HIDE_TASKBAR_DEFAULTS.notch)
}

# Valores de um objeto do JSON ou de hashtable (lista vazia para o resto)
function Get-ExtraValues($obj) {
    if ($null -eq $obj -or $obj -is [string] -or $obj -is [ValueType]) { return @() }
    if ($obj -is [System.Collections.IDictionary]) { return @($obj.Values) }
    @($obj.PSObject.Properties | ForEach-Object { $_.Value })
}

# Posição igual à posição "barra" de antes dos modos ({ x 0.5, y 1, flutuante })
function Test-BarPlace($place) {
    $x = Get-ExtraProp $place 'x'
    $y = Get-ExtraProp $place 'y'
    [bool]($x -is [ValueType] -and $x -isnot [bool] -and $y -is [ValueType] -and $y -isnot [bool] -and [bool](Get-ExtraProp $place 'flutuante') -and
        [double]$x -eq $BAR_PLACE.x -and [double]$y -eq $BAR_PLACE.y)
}

# Migração da config de antes dos modos (só quando a seção não tem modo). Devolve { modo; variante; esconderBarra = { notch; dock }; tirarBarra }
# - dock ligado e (posição barra em posicao ou em alguma tela, ou onde = sempre) = Dock; o resto = Notch (a posição barra sem dock continua ilha)
# - exibição dinâmica = Neko nos dois modos; fixa ou ausente = Faixa e Completo
# - o esconderBarra antigo vai para o modo em uso; o outro modo fica no padrão
# - tirarBarra: deu Dock, então as posições barra saem de posicao e telas (Remove-BarPlaces, depois de montar as telas)
function Resolve-LegacyLayout($cfg) {
    $dockRaw = Get-ExtraProp $cfg 'dock'
    $apps = ConvertTo-ExtraBool (Get-ExtraProp $dockRaw 'apps') $false
    $where = Get-ExtraProp $dockRaw 'onde'
    $always = $where -is [string] -and $where -eq 'sempre'
    $barPlace = Test-BarPlace (Get-ExtraProp $cfg 'posicao')
    foreach ($p in (Get-ExtraValues (Get-ExtraProp $cfg 'telas'))) { if (Test-BarPlace $p) { $barPlace = $true } }
    $layout = $(if ($apps -and ($barPlace -or $always)) { 'dock' } else { 'notch' })
    $display = Get-ExtraProp $cfg 'exibicao'
    $dynamic = $display -is [string] -and $display -eq 'dinamico'
    $hide = [bool](Get-ExtraProp $cfg 'esconderBarra')
    [ordered]@{
        modo = $layout
        variante = [ordered]@{ notch = $(if ($dynamic) { 'neko' } else { 'faixa' }); dock = $(if ($dynamic) { 'neko' } else { 'completo' }) }
        esconderBarra = [ordered]@{
            notch = $(if ($layout -eq 'notch') { $hide } else { $HIDE_TASKBAR_DEFAULTS.notch })
            dock  = $(if ($layout -eq 'dock') { $hide } else { $HIDE_TASKBAR_DEFAULTS.dock })
        }
        tirarBarra = ($layout -eq 'dock')
    }
}

# Tira as posições barra da seção limpa (posicao e telas): no Modo Dock elas não valem e voltariam o Notch para a base
function Remove-BarPlaces($s) {
    if (Test-BarPlace (Get-ExtraProp $s 'posicao')) { $s.Remove('posicao') }
    $screens = Get-ExtraProp $s 'telas'
    if ($screens -is [System.Collections.IDictionary]) {
        foreach ($k in @($screens.Keys)) { if (Test-BarPlace $screens[$k]) { $screens.Remove($k) } }
    }
}

# ---------- Estilo ----------
# estilo (pt): { dockIgual; notch; dock; limiteNaBorda }; cada lado { fundo = { cor; topo; humor }; borda = { ligada; cor; largura }; brilho = { ligado; cor; forca } }
# limiteNaBorda: a linha de baixo da faixa e do dock mostra o limite do Claude (padrão ligado)
# Interface (en): style = { dockSameAsNotch; notch; dock; limitOnEdge }; cada lado { background = { color; top; moodTint }; border = { on; color; width }; glow = { on; color; strength } }
# Cores #RRGGBB; borda.cor também 'humor' | 'neutra'; brilho.cor também 'humor'; fundo.topo null = fundo sólido; largura 1 | 2.
# Valor inválido = Padrão (o visual de antes do Estilo); chave desconhecida é descartada
$STYLE_STRENGTHS = 'suave', 'medio', 'forte'                               # força do brilho (pt)
$STYLE_STRENGTH_UI = @{ suave = 'soft'; medio = 'medium'; forte = 'strong' }
$STYLE_ACCENT_UI = @{ humor = 'mood'; neutra = 'neutral' }                 # cores que não são hex (pt -> en)
$STYLE_BG_DEFAULTS = @{ cor = '#191923'; topo = '#060609' }                # fundo do Padrão (cor de baixo e de cima)

# Objeto do JSON ou hashtable (lista, texto e número não contam)
function Test-StyleObject($value) {
    $value -is [System.Collections.IDictionary] -or $value -is [System.Management.Automation.PSCustomObject]
}

# A chave existe (mesmo com valor null)? Separa "topo": null (fundo sólido) de topo ausente (padrão)
function Test-StyleKey($obj, [string]$name) {
    if ($obj -is [System.Collections.IDictionary]) { return $obj.Contains($name) }
    if ($obj -is [System.Management.Automation.PSCustomObject]) { return $null -ne $obj.PSObject.Properties[$name] }
    $false
}

# Cor de borda ou brilho (pt): 'humor', 'neutra' (só na borda) ou #RRGGBB; o resto = humor
function ConvertTo-StyleAccent($value, [bool]$allowNeutral) {
    if ($value -is [string] -and ($value -ceq 'humor' -or ($allowNeutral -and $value -ceq 'neutra'))) { return $value }
    $color = ConvertTo-ExtraColor $value
    if ($color) { return $color }
    'humor'
}

# Config (pt) -> um lado limpo (notch ou dock)
function ConvertTo-SurfaceStyle($raw) {
    if (-not (Test-StyleObject $raw)) { $raw = $null }
    $bg = Get-ExtraProp $raw 'fundo'
    $line = Get-ExtraProp $raw 'borda'
    $glow = Get-ExtraProp $raw 'brilho'
    $color = ConvertTo-ExtraColor (Get-ExtraProp $bg 'cor')
    if (-not $color) { $color = $STYLE_BG_DEFAULTS.cor }
    $top = $STYLE_BG_DEFAULTS.topo
    if (Test-StyleKey $bg 'topo') {
        $rawTop = Get-ExtraProp $bg 'topo'
        if ($null -eq $rawTop) { $top = $null } else { $parsed = ConvertTo-ExtraColor $rawTop; if ($parsed) { $top = $parsed } }
    }
    $width = Get-ExtraProp $line 'largura'
    $strength = Get-ExtraProp $glow 'forca'
    [ordered]@{
        fundo  = [ordered]@{ cor = $color; topo = $top; humor = ConvertTo-ExtraBool (Get-ExtraProp $bg 'humor') $true }
        borda  = [ordered]@{
            ligada  = ConvertTo-ExtraBool (Get-ExtraProp $line 'ligada') $true
            cor     = ConvertTo-StyleAccent (Get-ExtraProp $line 'cor') $true
            largura = $(if ($width -is [ValueType] -and $width -isnot [bool] -and [double]$width -eq 2) { 2 } else { 1 })
        }
        brilho = [ordered]@{
            ligado = ConvertTo-ExtraBool (Get-ExtraProp $glow 'ligado') $true
            cor    = ConvertTo-StyleAccent (Get-ExtraProp $glow 'cor') $false
            forca  = $(if ($strength -is [string] -and $strength -cin $STYLE_STRENGTHS) { $strength } else { 'medio' })
        }
    }
}

# Config (pt) -> estilo limpo. Sem estilo (config de antes do Estilo): Padrão nos dois lados com o brilho geral antigo do Neko (neko.brilho)
function ConvertTo-StyleSettings($raw, $neko) {
    if (-not (Test-StyleObject $raw)) {
        $glowOn = ConvertTo-ExtraBool (Get-ExtraProp $neko 'brilho') $true
        $notchSide = ConvertTo-SurfaceStyle $null
        $dockSide = ConvertTo-SurfaceStyle $null
        $notchSide.brilho.ligado = $glowOn
        $dockSide.brilho.ligado = $glowOn
        return [ordered]@{ dockIgual = $true; notch = $notchSide; dock = $dockSide; limiteNaBorda = $true }
    }
    [ordered]@{
        dockIgual     = ConvertTo-ExtraBool (Get-ExtraProp $raw 'dockIgual') $true   # o dock usa o estilo do notch
        notch         = ConvertTo-SurfaceStyle (Get-ExtraProp $raw 'notch')
        dock          = ConvertTo-SurfaceStyle (Get-ExtraProp $raw 'dock')
        limiteNaBorda = ConvertTo-ExtraBool (Get-ExtraProp $raw 'limiteNaBorda') $true
    }
}

# Cor da interface (en) -> pt: 'mood' -> 'humor', 'neutral' -> 'neutra'; hex passa (validado depois)
function ConvertFrom-UiAccent($value) {
    foreach ($pt in $STYLE_ACCENT_UI.Keys) { if ($value -is [string] -and $STYLE_ACCENT_UI[$pt] -ceq $value) { return $pt } }
    $value
}

# Um lado da interface (en) -> pt validado
function ConvertFrom-UiSurface($ui) {
    $bg = Get-ExtraProp $ui 'background'
    $line = Get-ExtraProp $ui 'border'
    $glow = Get-ExtraProp $ui 'glow'
    $fundo = [ordered]@{ cor = Get-ExtraProp $bg 'color'; humor = Get-ExtraProp $bg 'moodTint' }
    if (Test-StyleKey $bg 'top') { $fundo.topo = Get-ExtraProp $bg 'top' }
    $strength = Get-ExtraProp $glow 'strength'
    ConvertTo-SurfaceStyle ([ordered]@{
        fundo  = $fundo
        borda  = [ordered]@{ ligada = Get-ExtraProp $line 'on'; cor = ConvertFrom-UiAccent (Get-ExtraProp $line 'color'); largura = Get-ExtraProp $line 'width' }
        brilho = [ordered]@{
            ligado = Get-ExtraProp $glow 'on'
            cor    = ConvertFrom-UiAccent (Get-ExtraProp $glow 'color')
            forca  = $(foreach ($pt in $STYLE_STRENGTHS) { if ($strength -is [string] -and $STYLE_STRENGTH_UI[$pt] -ceq $strength) { $pt } })
        }
    })
}

# UI (en: style) -> estilo (pt) validado; recebe a mensagem inteira. Sem style na mensagem: mantém o estilo atual ($current)
function ConvertFrom-UiStyle($msg, $current) {
    $ui = Get-ExtraProp $msg 'style'
    if (-not (Test-StyleObject $ui)) { return (ConvertTo-StyleSettings $current $null) }
    [ordered]@{
        dockIgual     = ConvertTo-ExtraBool (Get-ExtraProp $ui 'dockSameAsNotch') $true
        notch         = ConvertFrom-UiSurface (Get-ExtraProp $ui 'notch')
        dock          = ConvertFrom-UiSurface (Get-ExtraProp $ui 'dock')
        limiteNaBorda = ConvertTo-ExtraBool (Get-ExtraProp $ui 'limitOnEdge') $true
    }
}

# Um lado limpo (pt) -> interface (en)
function ConvertTo-UiSurface($side) {
    $accent = { param($c) if ($STYLE_ACCENT_UI.Contains($c)) { $STYLE_ACCENT_UI[$c] } else { $c } }
    @{
        background = @{ color = $side.fundo.cor; top = $side.fundo.topo; moodTint = $side.fundo.humor }
        border     = @{ on = $side.borda.ligada; color = (& $accent $side.borda.cor); width = $side.borda.largura }
        glow       = @{ on = $side.brilho.ligado; color = (& $accent $side.brilho.cor); strength = $STYLE_STRENGTH_UI[$side.brilho.forca] }
    }
}

# estilo (pt) -> interface (en)
function ConvertTo-UiStyle($style) {
    $clean = ConvertTo-StyleSettings $style $null
    @{ dockSameAsNotch = $clean.dockIgual; notch = ConvertTo-UiSurface $clean.notch; dock = ConvertTo-UiSurface $clean.dock; limitOnEdge = $clean.limiteNaBorda }
}

# ---------- Aba Controle editável ----------
# controle (pt) <-> control (UI): { ordem = { <grupo> = [ids] }; escondidos = [ids]; tamanhos = { <id> = 2 } } <-> { order; hidden; sizes }. O host só confere o formato: quem sabe quais grupos e itens existem é a interface.
# Grupo: 1 a 16 letras minúsculas, até 8; id: 1 a 24 letras, até 12 por grupo e até 48 em escondidos; sem repetição. Tamanhos: id de 1 a 24 letras, até 12, valor só 2 (bloco largo; 1 é o padrão e não se grava).
# Entrada inválida sai; seção que não é um objeto, ou com ordem/escondidos/tamanhos do tipo errado, vale vazio
$CONTROL_GROUP_MAX = 8
$CONTROL_IDS_PER_GROUP = 12
$CONTROL_HIDDEN_MAX = 48
$CONTROL_SIZES_MAX = 12

# Lista de ids válidos (letras, sem repetir, em ordem), cortada em $max. Devolve $null se o valor não é uma lista (texto solto, objeto, número)
function ConvertTo-ControlIdList($value, [int]$max) {
    if ($null -eq $value -or $value -is [string] -or $value -is [ValueType] -or $value -is [System.Collections.IDictionary] -or $value -is [pscustomobject] -or $value -isnot [System.Collections.IEnumerable]) { return $null }
    $ids = New-Object System.Collections.ArrayList
    foreach ($item in $value) {
        if ($ids.Count -ge $max) { break }
        if ($item -isnot [string] -or $item -cnotmatch '^[A-Za-z]{1,24}$' -or $ids.Contains($item)) { continue }
        [void]$ids.Add($item)
    }
    return ,([object[]]$ids.ToArray())
}

# Config (pt) ou campo da UI já em pt -> { ordem; escondidos; tamanhos } limpo. Os três sempre existem (vazios no padrão)
function ConvertTo-ControlLayout($raw) {
    $clean = [ordered]@{ ordem = [ordered]@{}; escondidos = [object[]]@(); tamanhos = [ordered]@{} }
    if ($null -eq $raw -or $raw -is [string] -or $raw -is [ValueType] -or ($raw -isnot [System.Collections.IDictionary] -and $raw -isnot [pscustomobject])) { return $clean }
    $order = Get-ExtraProp $raw 'ordem'
    $hidden = Get-ExtraProp $raw 'escondidos'
    $sizesRaw = Get-ExtraProp $raw 'tamanhos'
    $hiddenIds = [object[]]@()
    if ($null -ne $hidden) {
        $list = ConvertTo-ControlIdList $hidden $CONTROL_HIDDEN_MAX
        if ($null -eq $list) { return $clean }
        $hiddenIds = [object[]]$list
    }
    $groups = [ordered]@{}
    if ($null -ne $order) {
        if ($order -is [string] -or $order -is [ValueType] -or ($order -isnot [System.Collections.IDictionary] -and $order -isnot [pscustomobject])) { return $clean }
        $found = @{}
        if ($order -is [System.Collections.IDictionary]) { foreach ($k in $order.Keys) { $found[[string]$k] = $order[$k] } }
        else { foreach ($prop in $order.PSObject.Properties) { $found[[string]$prop.Name] = $prop.Value } }
        foreach ($group in @($found.Keys | Sort-Object)) {
            if ($groups.Count -ge $CONTROL_GROUP_MAX) { break }
            if ($group -cnotmatch '^[a-z]{1,16}$') { continue }
            $ids = ConvertTo-ControlIdList $found[$group] $CONTROL_IDS_PER_GROUP
            if ($null -eq $ids -or -not $ids.Count) { continue }
            $groups[$group] = [object[]]$ids
        }
    }
    # tamanhos: { <id> = 2 }; valor diferente de 2 sai; o que não é objeto zera a seção
    $sizes = [ordered]@{}
    if ($null -ne $sizesRaw) {
        if ($sizesRaw -is [string] -or $sizesRaw -is [ValueType] -or ($sizesRaw -isnot [System.Collections.IDictionary] -and $sizesRaw -isnot [pscustomobject])) { return $clean }
        $pairs = New-Object System.Collections.ArrayList
        if ($sizesRaw -is [System.Collections.IDictionary]) { foreach ($k in $sizesRaw.Keys) { [void]$pairs.Add(@([string]$k, $sizesRaw[$k])) } }
        else { foreach ($prop in $sizesRaw.PSObject.Properties) { [void]$pairs.Add(@([string]$prop.Name, $prop.Value)) } }
        foreach ($pair in $pairs) {
            if ($sizes.Count -ge $CONTROL_SIZES_MAX) { break }
            $key = $pair[0]
            $value = $pair[1]
            if ($key -cnotmatch '^[A-Za-z]{1,24}$' -or $sizes.Contains($key)) { continue }
            if (($value -is [int] -or $value -is [long] -or $value -is [double] -or $value -is [decimal]) -and $value -eq 2) { $sizes[$key] = 2 }
        }
    }
    $clean.ordem = $groups
    $clean.escondidos = $hiddenIds
    $clean.tamanhos = $sizes
    $clean
}

# controle (pt) tem algo fora do padrão? Vazio não se grava no config.json
function Test-ControlLayoutSet($layout) {
    $clean = ConvertTo-ControlLayout $layout
    [bool]($clean.ordem.Count -or $clean.escondidos.Count -or $clean.tamanhos.Count)
}

# UI (en: control = { order; hidden; sizes }) -> controle (pt) validado; recebe a mensagem inteira. Sem o campo (UI antiga) devolve $null: o host mantém o salvo
function ConvertFrom-UiControlLayout($msg) {
    $ui = Get-ExtraProp $msg 'control'
    if ($null -eq $ui) { return $null }
    ConvertTo-ControlLayout ([ordered]@{ ordem = (Get-ExtraProp $ui 'order'); escondidos = (Get-ExtraProp $ui 'hidden'); tamanhos = (Get-ExtraProp $ui 'sizes') })
}

# controle (pt) -> UI (en: control). Sempre com os três campos: { order = {}; hidden = []; sizes = {} } no padrão
function ConvertTo-UiControlLayout($layout) {
    $clean = ConvertTo-ControlLayout $layout
    $order = @{}
    foreach ($group in $clean.ordem.Keys) { $order[$group] = [object[]]$clean.ordem[$group] }
    $sizes = @{}
    foreach ($id in $clean.tamanhos.Keys) { $sizes[$id] = 2 }
    @{ order = $order; hidden = [object[]]$clean.escondidos; sizes = $sizes }
}

# ---------- App de cada botão (Central) ----------
# botoes (pt) <-> buttonApps (UI): { <alvo> = { tipo = 'app'; id; nome } } <-> { <target> = { kind = 'app'; id; name } }.
# O host só confere o formato: alvo é settings, taskmgr ou snip; id é um AppID do Menu Iniciar (o mesmo critério dos atalhos do celular);
# na hora de abrir, o id é conferido contra a lista do Iniciar (device.ps1). Entrada inválida sai; seção que não é um objeto vale vazio
$BUTTON_TARGETS = 'settings', 'taskmgr', 'snip'
$BUTTON_ID_PATTERN = '^[^\x00-\x1f\x7f]{1,300}\z'
$BUTTON_NAME_MAX = 80

# Config (pt) ou campo da UI já em pt -> { <alvo> = { tipo; id; nome } } limpo. Vazio = tabela vazia
function ConvertTo-ButtonApps($raw) {
    $clean = [ordered]@{}
    if ($null -eq $raw -or $raw -is [string] -or $raw -is [ValueType] -or ($raw -isnot [System.Collections.IDictionary] -and $raw -isnot [pscustomobject])) { return $clean }
    foreach ($target in $BUTTON_TARGETS) {
        $entry = Get-ExtraProp $raw $target
        if ($null -eq $entry -or $entry -is [string] -or $entry -is [ValueType] -or ($entry -isnot [System.Collections.IDictionary] -and $entry -isnot [pscustomobject])) { continue }
        $kind = Get-ExtraProp $entry 'tipo'
        $id = Get-ExtraProp $entry 'id'
        $name = Get-ExtraProp $entry 'nome'
        if ($kind -isnot [string] -or $kind -cne 'app') { continue }
        if ($id -isnot [string] -or $id -cnotmatch $BUTTON_ID_PATTERN) { continue }
        if ($name -isnot [string] -or $name -cmatch '[\x00-\x1f\x7f]') { continue }
        $name = $name.Trim()
        if ($name.Length -lt 1 -or $name.Length -gt $BUTTON_NAME_MAX) { continue }
        $clean[$target] = [ordered]@{ tipo = 'app'; id = $id; nome = $name }
    }
    $clean
}

# botoes (pt) tem algo? Vazio não se grava no config.json
function Test-ButtonAppsSet($buttons) { [bool](ConvertTo-ButtonApps $buttons).Count }

# UI (en: buttonApps = { <target> = { kind; id; name } }) -> botoes (pt) validado; recebe a mensagem inteira.
# Sem o campo (UI antiga) devolve $null: o host mantém o salvo. No Windows só vale kind 'app' (o 'known' é do Linux)
function ConvertFrom-UiButtonApps($msg) {
    $ui = Get-ExtraProp $msg 'buttonApps'
    if ($null -eq $ui) { return $null }
    $pt = [ordered]@{}
    if ($ui -is [string] -or $ui -is [ValueType] -or ($ui -isnot [System.Collections.IDictionary] -and $ui -isnot [pscustomobject])) { return ConvertTo-ButtonApps $pt }
    foreach ($target in $BUTTON_TARGETS) {
        $entry = Get-ExtraProp $ui $target
        if ($null -eq $entry -or $entry -is [string] -or $entry -is [ValueType] -or ($entry -isnot [System.Collections.IDictionary] -and $entry -isnot [pscustomobject])) { continue }
        $pt[$target] = [ordered]@{ tipo = (Get-ExtraProp $entry 'kind'); id = (Get-ExtraProp $entry 'id'); nome = (Get-ExtraProp $entry 'name') }
    }
    ConvertTo-ButtonApps $pt
}

# botoes (pt) -> UI (en: buttonApps). Sempre uma tabela de verdade: {} no padrão
function ConvertTo-UiButtonApps($buttons) {
    $clean = ConvertTo-ButtonApps $buttons
    $ui = @{}
    foreach ($target in $clean.Keys) { $ui[$target] = @{ kind = $clean[$target].tipo; id = $clean[$target].id; name = $clean[$target].nome } }
    $ui
}

# ---------- Itens de cada superfície (notch e dock) ----------
# itens (config.json › notch) só guarda o que foge do padrão: { notch; dock; ambos = { notch; dock } }, cada um { ordem = [ids]; ligados = { id = bool } }.
# A interface recebe em surfaceItems (en): { notch; dock; both = { notch; dock } }, cada um { order; on }. Os ids são os mesmos nos dois lados.
# Em Só notch e Só dock, o item que já tem chave própria (fechado.*, dock.bandeja, dock.status, dock.data) continua nela e `ligados` não conta
# (o Neko do dock é a exceção: usa `ligados`). Em "Os dois" (ambos), `ligados` vale para todos. Espelho de notch2\ui\src\lib\surface-items.ts
$SURFACE_NOTCH_ITEMS = 'neko', 'agents', 'fps', 'queue', 'system', 'battery', 'usage', 'limit', 'media', 'status', 'date', 'time', 'bell'   # ordem padrão do notch
$SURFACE_DOCK_ITEMS = 'neko', 'windows', 'apps', 'agents', 'fps', 'queue', 'system', 'battery', 'usage', 'limit', 'media', 'trayIcons', 'tray', 'status', 'date', 'time', 'bell', 'desktop'   # ordem padrão do dock
$SURFACE_ITEM_CLOSED = @{ neko = 'mascote'; time = 'hora'; media = 'musica'; usage = 'uso'; limit = 'limite'; agents = 'agentes'; queue = 'fila'; fps = 'fps'; system = 'sistema'; battery = 'bateria' }   # id -> chave de fechado

# Ids que existem na superfície ('notch' ou 'dock'), na ordem padrão
function Get-SurfaceItemIds([string]$surface) {
    if ($surface -ceq 'notch') { return $SURFACE_NOTCH_ITEMS }
    $SURFACE_DOCK_ITEMS
}

# Um { ordem; ligados } limpo. ordem = só ids da superfície, sem repetir; ligados = só booleanos de ids da superfície (na ordem padrão). O que não é lista ou objeto vale vazio
function ConvertTo-SurfaceItemList($raw, [string]$surface) {
    $valid = Get-SurfaceItemIds $surface
    $order = New-Object System.Collections.ArrayList
    $rawOrder = Get-ExtraProp $raw 'ordem'
    if ($null -ne $rawOrder -and $rawOrder -isnot [string] -and $rawOrder -isnot [ValueType] -and $rawOrder -isnot [System.Collections.IDictionary] -and $rawOrder -isnot [pscustomobject] -and $rawOrder -is [System.Collections.IEnumerable]) {
        foreach ($id in $rawOrder) { if ($id -is [string] -and $valid -ccontains $id -and -not $order.Contains($id)) { [void]$order.Add($id) } }
    }
    $on = [ordered]@{}
    $rawOn = Get-ExtraProp $raw 'ligados'
    if ($rawOn -is [System.Collections.IDictionary] -or $rawOn -is [pscustomobject]) {
        foreach ($id in $valid) { $v = Get-ExtraProp $rawOn $id; if ($v -is [bool]) { $on[$id] = $v } }
    }
    [ordered]@{ ordem = [object[]]$order.ToArray(); ligados = $on }
}

# Config (pt) ou campo da UI já em pt -> itens limpo e compacto: só as listas com algo fora do padrão (vazio = tabela vazia, a chave não se grava)
function ConvertTo-SurfaceItems($raw) {
    $out = [ordered]@{}
    if ($null -eq $raw -or $raw -is [string] -or $raw -is [ValueType] -or ($raw -isnot [System.Collections.IDictionary] -and $raw -isnot [pscustomobject])) { return $out }
    foreach ($surface in 'notch', 'dock') {
        $list = ConvertTo-SurfaceItemList (Get-ExtraProp $raw $surface) $surface
        if ($list.ordem.Count -or $list.ligados.Count) { $out[$surface] = $list }
    }
    $both = Get-ExtraProp $raw 'ambos'
    $bothOut = [ordered]@{}
    foreach ($surface in 'notch', 'dock') {
        $list = ConvertTo-SurfaceItemList (Get-ExtraProp $both $surface) $surface
        if ($list.ordem.Count -or $list.ligados.Count) { $bothOut[$surface] = $list }
    }
    if ($bothOut.Count) { $out['ambos'] = $bothOut }
    $out
}

# itens (pt) tem algo fora do padrão? Vazio não se grava no config.json
function Test-SurfaceItemsSet($items) { [bool](ConvertTo-SurfaceItems $items).Count }

# UI (en: surfaceItems = { notch; dock; both = { notch; dock } }, cada um { order; on }) -> itens (pt) validado; recebe a mensagem inteira.
# Sem o campo (UI antiga) devolve $null: o host mantém o salvo
function ConvertFrom-UiSurfaceItems($msg) {
    $ui = Get-ExtraProp $msg 'surfaceItems'
    if ($null -eq $ui) { return $null }
    $toPt = { param($list) [ordered]@{ ordem = (Get-ExtraProp $list 'order'); ligados = (Get-ExtraProp $list 'on') } }
    $both = Get-ExtraProp $ui 'both'
    ConvertTo-SurfaceItems ([ordered]@{
        notch = (& $toPt (Get-ExtraProp $ui 'notch'))
        dock  = (& $toPt (Get-ExtraProp $ui 'dock'))
        ambos = [ordered]@{ notch = (& $toPt (Get-ExtraProp $both 'notch')); dock = (& $toPt (Get-ExtraProp $both 'dock')) }
    })
}

# itens (pt) -> UI (en: surfaceItems). Sempre as quatro listas, com order e on (vazios no padrão)
function ConvertTo-UiSurfaceItems($items) {
    $clean = ConvertTo-SurfaceItems $items
    $toUi = {
        param($list)
        $on = @{}
        $order = [object[]]@()
        if ($list) {
            foreach ($k in $list.ligados.Keys) { $on[$k] = [bool]$list.ligados[$k] }
            $order = [object[]]$list.ordem
        }
        @{ order = $order; on = $on }
    }
    @{
        notch = (& $toUi $clean.notch)
        dock  = (& $toUi $clean.dock)
        both  = @{ notch = (& $toUi $clean.ambos.notch); dock = (& $toUi $clean.ambos.dock) }
    }
}

# Liga/desliga de fábrica de um item (função pura). $s = a seção notch limpa (fechado e dock); $mode = 'notch' | 'dock' | 'ambos'; $surface = 'notch' | 'dock'.
# Devolve { keyed; on }: keyed = o valor vem de uma chave própria e `ligados` não conta (Só notch e Só dock)
function Get-SurfaceItemBase($s, [string]$mode, [string]$surface, [string]$id) {
    $closedOn = $false
    if ($SURFACE_ITEM_CLOSED.ContainsKey($id)) {
        $closedKey = $SURFACE_ITEM_CLOSED[$id]
        $closedOn = [bool](ConvertTo-ExtraBool (Get-ExtraProp (Get-ExtraProp $s 'fechado') $closedKey) ($closedKey -ne 'sistema'))   # padrão: tudo ligado menos o sistema
    }
    $dock = Get-ExtraProp $s 'dock'
    $keyed = $false
    $on = $false
    if ($mode -ceq 'ambos') {
        if ($surface -ceq 'notch') {
            # notch: segue fechado.* enquanto não mexerem; o Neko mora no dock; data, status e sino ligados
            if ($id -ceq 'neko') { $on = $false } elseif ($SURFACE_ITEM_CLOSED.ContainsKey($id)) { $on = $closedOn } else { $on = $true }
        } else {
            $on = $id -cin 'neko', 'windows', 'apps', 'trayIcons', 'tray'   # dock: ⊞, apps, bandeja e Neko
        }
    } elseif ($surface -ceq 'notch') {
        if ($SURFACE_ITEM_CLOSED.ContainsKey($id)) { $keyed = $true; $on = $closedOn }   # data, status e sino: desligados, `ligados` liga
    } else {
        if ($id -cne 'neko' -and $SURFACE_ITEM_CLOSED.ContainsKey($id)) { $keyed = $true; $on = $closedOn }
        elseif ($id -ceq 'trayIcons') { $keyed = $true; $on = [bool](ConvertTo-ExtraBool (Get-ExtraProp $dock 'bandeja') $DOCK_DEFAULTS.bandeja) }
        elseif ($id -ceq 'status') { $keyed = $true; $on = [bool](ConvertTo-ExtraBool (Get-ExtraProp $dock 'status') $DOCK_DEFAULTS.status) }
        elseif ($id -ceq 'date') { $keyed = $true; $on = [bool](ConvertTo-ExtraBool (Get-ExtraProp $dock 'data') $DOCK_DEFAULTS.data) }
        else { $on = $id -cin 'neko', 'apps', 'tray', 'bell', 'desktop' }   # o ⊞ (windows) fica desligado
    }
    @{ keyed = $keyed; on = [bool]$on }
}

# Ordem inteira da superfície: a salva (só ids dela) e, no lugar padrão relativo, os que faltam (molde: mergeOrder da interface)
function Get-SurfaceItemOrder([string]$surface, $stored) {
    $defaults = @(Get-SurfaceItemIds $surface)
    $out = New-Object System.Collections.ArrayList
    [void]$out.Add('neko')   # o Neko é sempre o primeiro
    foreach ($id in @($stored)) { if ($defaults -ccontains $id -and -not $out.Contains($id)) { [void]$out.Add($id) } }
    for ($i = 0; $i -lt $defaults.Count; $i++) {
        if ($out.Contains($defaults[$i])) { continue }
        $at = 0
        for ($j = $i - 1; $j -ge 0; $j--) {
            $k = $out.IndexOf($defaults[$j])
            if ($k -ge 0) { $at = $k + 1; break }
        }
        $out.Insert($at, $defaults[$i])
    }
    ,[object[]]$out.ToArray()
}

# Os itens da superfície, na ordem, cada um { id; on }. $s = seção notch limpa (modo, fechado, dock, itens)
function Get-SurfaceItemStates($s, [string]$surface) {
    $mode = ConvertTo-Layout (Get-ExtraProp $s 'modo')
    $items = Get-ExtraProp $s 'itens'
    $holder = $null
    if ($mode -ceq 'ambos') { $holder = Get-ExtraProp (Get-ExtraProp $items 'ambos') $surface } else { $holder = Get-ExtraProp $items $surface }
    $list = ConvertTo-SurfaceItemList $holder $surface
    $out = New-Object System.Collections.ArrayList
    foreach ($id in (Get-SurfaceItemOrder $surface $list.ordem)) {
        $base = Get-SurfaceItemBase $s $mode $surface $id
        $on = $base.on
        if (-not $base.keyed -and $list.ligados.Contains($id)) { $on = [bool]$list.ligados[$id] }
        [void]$out.Add(@{ id = $id; on = $on })
    }
    ,$out.ToArray()
}

# O item está ligado em alguma superfície que aparece no modo atual? (função pura; as leituras do host seguem o que está à mostra)
function Test-SurfaceItemOnFor($s, [string]$id) {
    $mode = ConvertTo-Layout (Get-ExtraProp $s 'modo')
    $surfaces = $(if ($mode -ceq 'notch') { @('notch') } elseif ($mode -ceq 'dock') { @('dock') } else { @('notch', 'dock') })
    foreach ($surface in $surfaces) {
        if ((Get-SurfaceItemIds $surface) -cnotcontains $id) { continue }
        foreach ($state in (Get-SurfaceItemStates $s $surface)) { if ($state.id -ceq $id -and $state.on) { return $true } }
    }
    $false
}
