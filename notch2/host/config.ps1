# Usa:       $DATA, $ROOT e Write-NotchLog (notch2.ps1)
# Expõe:     $CONFIG_FILE, Read-NoteConfig, ConvertTo-NoteJson, Save-NoteConfigSection, Save-NoteConfigSections
# Mensagens: nenhuma
# Na carga: copia o config antigo do repositório, se for o caso. Carregar antes do fps.ps1, que lê o config na carga
# Config do notch (Ajustes e Modo Jogo): fica só nesta máquina, fora do repositório
$CONFIG_FILE = Join-Path $DATA 'config.json'
$OLD_CONFIG  = Join-Path (Split-Path $ROOT -Parent) 'notch-config.json'   # onde ficava antes (no repositório)
if (-not (Test-Path $CONFIG_FILE) -and (Test-Path $OLD_CONFIG)) {
    try { $null = New-Item -ItemType Directory -Force -Path $DATA; Copy-Item $OLD_CONFIG $CONFIG_FILE; Write-NotchLog 'Config copiada do repositório para o LOCALAPPDATA' } catch { Write-NotchLog "Config (copiar): $_" }
}

$CONFIG_TRIES = 5                    # tentativas de ler ou trocar o arquivo quando outro programa o segura
$CONFIG_TRY_MS = 30                  # espera entre elas
$script:noteConfigGood = $null       # texto da última leitura ou gravação boa: se o arquivo estragar com o notch aberto, as outras seções saem daqui

# Lê o arquivo: state = 'ok' | 'missing' (não existe) | 'broken' (existe e não é um objeto JSON) | 'locked' (outro programa segura); value = o objeto ou $null
function Read-NoteConfigFile {
    $text = $null
    for ($i = 1; $i -le $CONFIG_TRIES; $i++) {
        if (-not [IO.File]::Exists($CONFIG_FILE)) { return @{ state = 'missing'; value = $null } }
        try { $text = [IO.File]::ReadAllText($CONFIG_FILE); break }
        catch { if ($i -eq $CONFIG_TRIES) { return @{ state = 'locked'; value = $null } }; Start-Sleep -Milliseconds $CONFIG_TRY_MS }
    }
    $value = $null
    try { $value = $text | ConvertFrom-Json -ErrorAction Stop } catch { $value = $null }
    if ($value -isnot [System.Management.Automation.PSCustomObject]) { return @{ state = 'broken'; value = $null } }
    $script:noteConfigGood = $text
    @{ state = 'ok'; value = $value }
}

function Read-NoteConfig { (Read-NoteConfigFile).value }

# JSON com indentação de 2 espaços e listas simples numa linha (o ConvertTo-Json do PS 5.1 indenta torto e suja o diff)
function ConvertTo-NoteJson($value, [int]$level = 0) {
    $pad = '  ' * ($level + 1)
    if ($null -eq $value) { return 'null' }
    if ($value -is [bool]) { return $(if ($value) { 'true' } else { 'false' }) }
    if ($value -is [string]) { return (ConvertTo-Json $value) }
    if ($value -is [ValueType]) { return ([Convert]::ToString($value, [Globalization.CultureInfo]::InvariantCulture)) }
    if ($value -is [System.Collections.IDictionary] -or $value -is [PSCustomObject]) {
        # pares numa lista (com uma chave só, o "if" desembrulhava o par e o JSON saía quebrado)
        $pairs = New-Object System.Collections.ArrayList
        if ($value -is [System.Collections.IDictionary]) { foreach ($entry in $value.GetEnumerator()) { [void]$pairs.Add(@($entry.Key, $entry.Value)) } }
        else { foreach ($prop in $value.PSObject.Properties) { [void]$pairs.Add(@($prop.Name, $prop.Value)) } }
        $items = @(foreach ($pair in $pairs) { "$pad$(ConvertTo-Json ([string]$pair[0])): $(ConvertTo-NoteJson $pair[1] ($level + 1))" })
        if (-not $items.Count) { return '{}' }
        return "{`n" + ($items -join ",`n") + "`n" + ('  ' * $level) + '}'
    }
    if ($value -is [System.Collections.IEnumerable]) {
        return '[' + (@($value | ForEach-Object { ConvertTo-NoteJson $_ ($level + 1) }) -join ', ') + ']'
    }
    ConvertTo-Json ([string]$value)
}

# Grava o texto inteiro por um arquivo ao lado (.tmp) e uma troca: se o PC cair no meio, fica o arquivo velho ou o novo, nunca um pela metade
function Write-NoteConfigFile([string]$text) {
    $tmpFile = "$CONFIG_FILE.tmp"
    $bytes = (New-Object System.Text.UTF8Encoding $false).GetBytes($text)
    $stream = New-Object System.IO.FileStream($tmpFile, [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::None)
    try { $stream.Write($bytes, 0, $bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }   # $true: espera chegar ao disco antes da troca
    for ($i = 1; $i -le $CONFIG_TRIES; $i++) {
        try {
            if ([IO.File]::Exists($CONFIG_FILE)) { [IO.File]::Replace($tmpFile, $CONFIG_FILE, [NullString]::Value) }   # NullString: o 5.1 troca $null por texto vazio, que dá erro
            else { [IO.File]::Move($tmpFile, $CONFIG_FILE) }
            return
        } catch { Start-Sleep -Milliseconds $CONFIG_TRY_MS }
    }
    # Alguém lendo o arquivo impede a troca, mas não a gravação direta
    try { [IO.File]::WriteAllBytes($CONFIG_FILE, $bytes) } finally { Remove-Item -LiteralPath $tmpFile -ErrorAction SilentlyContinue }
}

# Troca várias seções do config.json numa gravação só e mantém as outras; seção com $null sai do arquivo.
# Arquivo que existe e não lê: vai uma cópia para config.json.ilegivel antes, e as outras seções vêm da última leitura boa.
# Sem conseguir ler (preso por outro programa) nem copiar, não grava: perderia as outras seções
function Save-NoteConfigSections([System.Collections.IDictionary]$sections) {
    $names = @($sections.Keys) -join ', '
    try {
        $null = New-Item -ItemType Directory -Force -Path $DATA
        $file = Read-NoteConfigFile
        if ($file.state -eq 'locked') { Write-NotchLog "Config ($names): arquivo preso por outro programa, não gravei"; return }
        $current = $file.value
        if ($file.state -eq 'broken') {
            [IO.File]::Copy($CONFIG_FILE, "$CONFIG_FILE.ilegivel", $true)
            Write-NotchLog 'Config: o arquivo estava ilegível; copiado para config.json.ilegivel'
            if ($script:noteConfigGood) { $current = $script:noteConfigGood | ConvertFrom-Json }
        }
        $configRoot = [ordered]@{}
        if ($current) { foreach ($p in $current.PSObject.Properties) { $configRoot[$p.Name] = $p.Value } }
        foreach ($name in @($sections.Keys)) {
            if ($null -eq $sections[$name]) { $configRoot.Remove($name) } else { $configRoot[$name] = $sections[$name] }
        }
        $text = (ConvertTo-NoteJson $configRoot) + "`n"
        Write-NoteConfigFile $text
        $script:noteConfigGood = $text
    } catch { Write-NotchLog "Config ($names): $_" }
}

# Troca uma seção do config.json e mantém as outras
function Save-NoteConfigSection([string]$name, $section) { Save-NoteConfigSections ([ordered]@{ $name = $section }) }
