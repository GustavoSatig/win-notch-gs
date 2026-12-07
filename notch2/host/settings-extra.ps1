# Ajustes do notch: avisos de uso da IA, Neko, abrir painel, dock, tecla Win e módulos (funções puras: só convertem e validam, sem tocar no host)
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

# Cor #RRGGBB (maiúsculas) ou null
function ConvertTo-ExtraColor($value) {
    if ($value -is [string] -and $value -match '^#[0-9A-Fa-f]{6}$') { return $value.ToUpperInvariant() }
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

# Config (pt) -> neko limpo: { brilho; humores = { idle..limit } }; humor desconhecido é ignorado
function ConvertTo-NekoSettings($raw) {
    $moods = Get-ExtraProp $raw 'humores'
    $clean = [ordered]@{}
    foreach ($m in $NEKO_MOODS) { $clean[$m] = ConvertTo-NekoMood (Get-ExtraProp $moods $m) ($m -eq 'idle') }
    [ordered]@{
        brilho  = ConvertTo-ExtraBool (Get-ExtraProp $raw 'brilho') $true
        humores = $clean
    }
}

# UI (en: { glow; moods = { id = { on; color; glow } } }) -> neko (pt) validado; recebe a mensagem inteira (campo neko)
function ConvertFrom-UiNeko($msg) {
    $n = Get-ExtraProp $msg 'neko'
    $moods = Get-ExtraProp $n 'moods'
    $asPt = [ordered]@{}
    foreach ($m in $NEKO_MOODS) {
        $ui = Get-ExtraProp $moods $m
        $asPt[$m] = [ordered]@{ ligado = Get-ExtraProp $ui 'on'; cor = Get-ExtraProp $ui 'color'; brilho = Get-ExtraProp $ui 'glow' }
    }
    ConvertTo-NekoSettings ([ordered]@{ brilho = Get-ExtraProp $n 'glow'; humores = $asPt })
}

# neko (pt) -> UI (en)
function ConvertTo-UiNeko($neko) {
    $clean = ConvertTo-NekoSettings $neko
    $moods = @{}
    foreach ($m in $NEKO_MOODS) {
        $h = $clean.humores[$m]
        $moods[$m] = @{ on = $h.ligado; color = $h.cor; glow = $h.brilho }
    }
    @{ glow = $clean.brilho; moods = $moods }
}

# ---------- Abrir painel, dock e módulos ----------
# Config (pt) <-> interface (en). Valor inválido ou chave que falta = padrão; chave desconhecida é descartada

$DOCK_FLAGS = 'apps', 'abertos', 'reservar', 'status', 'data'   # chaves liga/desliga do dock (pt)
$DOCK_DEFAULTS = @{ apps = $false; abertos = $true; reservar = $true; status = $true; data = $true }
$DOCK_FLAG_UI = @{ apps = 'apps'; abertos = 'openApps'; reservar = 'reserve'; status = 'status'; data = 'date' }
$MODULE_KEYS = 'claude', 'desktop', 'midia', 'agenda', 'apps', 'acessorios', 'docker', 'agentes', 'uso', 'fila'   # módulos (pt)
$MODULE_UI = @{ claude = 'claude'; desktop = 'claudeDesktop'; midia = 'media'; agenda = 'agenda'; apps = 'apps'; acessorios = 'accessories'; docker = 'docker'; agentes = 'agents'; uso = 'usage'; fila = 'queue' }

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

# Config (pt) -> dock limpo: { apps; abertos; reservar; status; data; onde = 'barra' | 'sempre' }
function ConvertTo-DockSettings($raw) {
    $dock = [ordered]@{}
    foreach ($k in $DOCK_FLAGS) { $dock[$k] = ConvertTo-ExtraBool (Get-ExtraProp $raw $k) $DOCK_DEFAULTS[$k] }
    $where = Get-ExtraProp $raw 'onde'
    $dock['onde'] = $(if ($where -is [string] -and $where -eq 'sempre') { 'sempre' } else { 'barra' })
    $dock
}

# UI (en: { apps; openApps; reserve; status; date; where = 'bar' | 'always' }) -> dock (pt) validado; recebe a mensagem inteira (campo dock)
function ConvertFrom-UiDock($msg) {
    $ui = Get-ExtraProp $msg 'dock'
    $asPt = [ordered]@{}
    foreach ($k in $DOCK_FLAGS) { $asPt[$k] = Get-ExtraProp $ui $DOCK_FLAG_UI[$k] }
    $asPt['onde'] = $(if ((Get-ExtraProp $ui 'where') -eq 'always') { 'sempre' } else { 'barra' })
    ConvertTo-DockSettings $asPt
}

# dock (pt) -> UI (en)
function ConvertTo-UiDock($dock) {
    $clean = ConvertTo-DockSettings $dock
    $ui = @{}
    foreach ($k in $DOCK_FLAGS) { $ui[$DOCK_FLAG_UI[$k]] = $clean[$k] }
    $ui['where'] = $(if ($clean.onde -eq 'sempre') { 'always' } else { 'bar' })
    $ui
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

# ---------- Tecla Win ----------
# teclaWin (pt) <-> winKey (UI). Padrão: tecla desligada e os atalhos todos ligados; valor que não é booleano = padrão; chave desconhecida é descartada
$WINKEY_FLAGS = 'ligado', 'pesquisar', 'avisos', 'controles', 'bandeja', 'pausarAnticheat'   # chaves liga/desliga (pt)
$WINKEY_DEFAULTS = @{ ligado = $false; pesquisar = $true; avisos = $true; controles = $true; bandeja = $true; pausarAnticheat = $true }
$WINKEY_UI = @{ ligado = 'enabled'; pesquisar = 'search'; avisos = 'notices'; controles = 'quick'; bandeja = 'tray'; pausarAnticheat = 'pauseAnticheat' }

# Config (pt) -> teclaWin limpo: { ligado; pesquisar; avisos; controles; bandeja; pausarAnticheat }
function ConvertTo-WinKeySettings($raw) {
    $clean = [ordered]@{}
    foreach ($k in $WINKEY_FLAGS) { $clean[$k] = ConvertTo-ExtraBool (Get-ExtraProp $raw $k) $WINKEY_DEFAULTS[$k] }
    $clean
}

# UI (en: { enabled; search; notices; quick; tray; pauseAnticheat }) -> teclaWin (pt) validado; recebe a mensagem inteira (campo winKey)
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

# Modo dock: dock ligado e (na posição barra ou com onde = 'sempre')
function Test-DockModeFor($dock, [bool]$isBarPlace) {
    $clean = ConvertTo-DockSettings $dock
    [bool]($clean.apps -and ($isBarPlace -or $clean.onde -eq 'sempre'))
}
