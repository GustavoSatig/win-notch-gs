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
# dock.esconderBarra = barra do Windows no Modo Dock (a interface recebe em hideTaskbar.dock, não dentro de dock)
# Config (pt) <-> interface (en). Valor inválido ou chave que falta = padrão; chave desconhecida é descartada

$DOCK_FLAGS = 'abertos', 'reservar', 'status', 'data'   # chaves liga/desliga do dock (pt) que a interface vê dentro de dock
$DOCK_DEFAULTS = @{ abertos = $true; reservar = $true; status = $true; data = $true; esconderBarra = $true }
$DOCK_FLAG_UI = @{ abertos = 'openApps'; reservar = 'reserve'; status = 'status'; data = 'date' }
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

# Config (pt) -> dock limpo: { abertos; reservar; status; data; esconderBarra } (esconderBarra = barra do Windows no Modo Dock)
function ConvertTo-DockSettings($raw) {
    $dock = [ordered]@{}
    foreach ($k in $DOCK_FLAGS) { $dock[$k] = ConvertTo-ExtraBool (Get-ExtraProp $raw $k) $DOCK_DEFAULTS[$k] }
    $dock['esconderBarra'] = ConvertTo-ExtraBool (Get-ExtraProp $raw 'esconderBarra') $DOCK_DEFAULTS.esconderBarra
    $dock
}

# UI (en: dock = { openApps; reserve; status; date }, hideTaskbar.dock) -> dock (pt) validado; recebe a mensagem inteira
function ConvertFrom-UiDock($msg) {
    $ui = Get-ExtraProp $msg 'dock'
    $asPt = [ordered]@{}
    foreach ($k in $DOCK_FLAGS) { $asPt[$k] = Get-ExtraProp $ui $DOCK_FLAG_UI[$k] }
    $asPt['esconderBarra'] = Get-ExtraProp (Get-ExtraProp $msg 'hideTaskbar') 'dock'
    ConvertTo-DockSettings $asPt
}

# dock (pt) -> UI (en); a barra do Windows vai em hideTaskbar (ConvertTo-UiHideTaskbar)
function ConvertTo-UiDock($dock) {
    $clean = ConvertTo-DockSettings $dock
    $ui = @{}
    foreach ($k in $DOCK_FLAGS) { $ui[$DOCK_FLAG_UI[$k]] = $clean[$k] }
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

# ---------- Modos (Notch e Dock) ----------
# modo: 'notch' (topo ou ilha) | 'dock' (base da tela, centralizado). variante.notch: 'neko' | 'faixa'; variante.dock: 'neko' | 'completo'
# Barra do Windows por modo: esconderBarra (raiz da seção) vale no Modo Notch; dock.esconderBarra vale no Modo Dock
$LAYOUTS = 'notch', 'dock'
$NOTCH_VARIANTS = 'neko', 'faixa'
$DOCK_VARIANTS = 'neko', 'completo'
$VARIANT_TO_UI = @{ neko = 'neko'; faixa = 'strip'; completo = 'full' }
$HIDE_TASKBAR_DEFAULTS = @{ notch = $false; dock = $true }      # modo nunca configurado: no Dock a barra do Windows some
$BAR_PLACE = [ordered]@{ x = 0.5; y = 1.0; flutuante = $true }   # posição "barra" de antes dos modos: ilha no meio da base da tela

# modo (pt ou en, o valor é o mesmo) -> 'notch' | 'dock'; qualquer outra coisa = notch
function ConvertTo-Layout($value) {
    if ($value -is [string] -and $value -eq 'dock') { return 'dock' }
    'notch'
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
    if ((ConvertTo-Layout $mode) -eq 'dock') { return [bool](ConvertTo-DockSettings (Get-ExtraProp $section 'dock')).esconderBarra }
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
