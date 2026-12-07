# Usa:       $DATA, $ROOT e Write-NotchLog (notch2.ps1)
# Expõe:     $CONFIG_FILE, Read-NoteConfig, ConvertTo-NoteJson, Save-NoteConfigSection
# Mensagens: nenhuma
# Na carga: copia o config antigo do repositório, se for o caso. Carregar antes do fps.ps1, que lê o config na carga
# Config do notch (Ajustes e Modo Jogo): fica só nesta máquina, fora do repositório
$CONFIG_FILE = Join-Path $DATA 'config.json'
$OLD_CONFIG  = Join-Path (Split-Path $ROOT -Parent) 'notch-config.json'   # onde ficava antes (no repositório)
if (-not (Test-Path $CONFIG_FILE) -and (Test-Path $OLD_CONFIG)) {
    try { $null = New-Item -ItemType Directory -Force -Path $DATA; Copy-Item $OLD_CONFIG $CONFIG_FILE; Write-NotchLog 'Config copiada do repositório para o LOCALAPPDATA' } catch { Write-NotchLog "Config (copiar): $_" }
}

function Read-NoteConfig {
    try { Get-Content $CONFIG_FILE -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json } catch { $null }
}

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

# Troca uma seção do config.json e mantém as outras
function Save-NoteConfigSection([string]$name, $section) {
    $configRoot = [ordered]@{}
    $current = Read-NoteConfig
    if ($current) { foreach ($p in $current.PSObject.Properties) { $configRoot[$p.Name] = $p.Value } }
    $configRoot[$name] = $section
    $null = New-Item -ItemType Directory -Force -Path $DATA
    try { [IO.File]::WriteAllText($CONFIG_FILE, (ConvertTo-NoteJson $configRoot) + "`n", (New-Object System.Text.UTF8Encoding $false)) }
    catch { Write-NotchLog "Config ($name): $_" }
}
