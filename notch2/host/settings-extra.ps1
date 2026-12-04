# Ajustes do notch: avisos de uso da IA e Neko (funções puras: só convertem e validam, sem tocar no host)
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
