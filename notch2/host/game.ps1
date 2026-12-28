# Usa:       Read-NoteConfig e Save-NoteConfigSection (config.ps1); Update-FpsNeed e $script:anticheatPause (fps.ps1); Get-IconKey (media.ps1); $HAS_AVELL e $SCRIPTS (device.ps1); Send-ToUi (window.ps1); Update-StartApps, $script:startApps e $script:startAppIds (apps.ps1); [Notch2.Dock.Identity]::StartAppTarget (dock.cs)
# Expõe:     $PROTECTED, $BACKGROUND, Test-Protected (o background.ps1 também usa), Send-GameConfig, Save-GameConfig
# Mensagens: gameConfig, gameConfigSave
# Atalho do Modo Jogo (game-key.ps1): config modoJogo › atalho (booleano, ausente = ligado) <-> gameConfig › hotkey { on, taken } (ausente = sem atalho neste host) e gameConfigSave › hotkey (ausente = mantém)
# Cartão "Vai jogar?" (game-ask.ps1): config modoJogo › perguntarFaceit (booleano, ausente = ligado) <-> gameConfig › askFaceit (booleano; ausente = sem o cartão neste host) e gameConfigSave › askFaceit (ausente = mantém)
# ---------- MODO JOGO E TELA CHEIA ----------
# Config do Modo Jogo (config.json, seção modoJogo) editada pela interface
# Tela cheia (jogo, vídeo): o notch some e volta quando sai da tela cheia
# Modo Jogo ativo: a interface não mostra avisos (o hook.js também não espera clique no notch)
# "Abrir ao ligar" (abrirApps): AppIDs do Iniciar que o scripts\modo-jogo.ps1 abre depois do Turbo. Anti-cheat nunca entra

# Nunca fechados no Modo Jogo (regra do Gustavo): jogo, plataformas, anti-cheats, música, periféricos, Avell, Windows, terminais
$PROTECTED = @(
    'steam*', 'cs2', 'discord*', '*faceit*', '*gamersclub*', 'GCAC*', 'vgc*', 'EasyAntiCheat*', 'BEService*', 'Spotify*',
    'Razer*', 'nvidia*', 'NVDisplay*', 'ControlCenter*', 'explorer', 'WindowsTerminal', 'OpenConsole', 'powershell',
    'pwsh', 'cmd', 'conhost', 'ApplicationFrameHost', 'TextInputHost', 'ShellExperienceHost', 'StartMenuExperienceHost',
    'SearchHost', 'LockApp', 'SystemSettings', 'msedgewebview2'
)
# Apps de segundo plano (sem janela) que valem a pena encerrar para jogar: processo -> nome mostrado
$BACKGROUND = [ordered]@{
    'Docker Desktop'    = 'Docker Desktop'
    'OneDrive'          = 'OneDrive'
    'ms-teams'          = 'Microsoft Teams'
    'EpicGamesLauncher' = 'Epic Games'
    'browser_assistant' = 'Opera GX Assistant'
}

function Test-Protected([string]$name) { foreach ($p in $PROTECTED) { if ($name -like $p) { return $true } }; $false }

# ----- Abrir ao ligar -----
$GAME_OPEN_MAX = 6                                            # até quantos apps o Modo Jogo abre
$GAME_OPEN_ID_PATTERN = '^[^\x00-\x1f\x7f]{1,300}\z'          # AppID: 1 a 300 caracteres, sem caractere de controle
$GAME_OPEN_PROCESS_PATTERN = '^[\w .\-]{1,64}\z'              # nome de processo guardado em "processos"
# Anti-cheat: nunca entra na lista. Igual ao scripts\modo-jogo.ps1 (o teste modo-jogo.test.ps1 confere)
# Nomes de processo / folha do AppID (sem .exe); "faceit*" NÃO entra aqui: pegaria o app da FACEIT
$GAME_OPEN_BLOCK = @('faceitclient', 'faceitservice', 'gcac*', 'emac*', 'vgc*', 'vgtray', 'easyanticheat*', 'beservice*', 'battleye*')
# Nomes do Iniciar
$GAME_OPEN_BLOCK_NAMES = @('*anti-cheat*', '*anticheat*', 'faceit ac')
# Lê o alvo de um app do Iniciar: [.exe em minúsculas, AUMID]. Trocável nos testes
$script:GAME_TARGET_READER = { param($appId) [Notch2.Dock.Identity]::StartAppTarget($appId) }

# Anti-cheat? Confere a folha do AppID (depois da última \, sem .exe), os nomes de processo e o nome do Iniciar
function Test-GameOpenBlocked([string]$appId, [string]$name, $processes) {
    $names = New-Object System.Collections.Generic.List[string]
    $leaf = $appId.Substring($appId.LastIndexOf('\') + 1) -replace '(?i)\.exe$', ''
    if ($leaf) { $names.Add($leaf) }
    foreach ($p in @($processes)) { if ($p -is [string] -and $p) { $names.Add(($p -replace '(?i)\.exe$', '')) } }
    foreach ($n in $names) { foreach ($b in $GAME_OPEN_BLOCK) { if ($n -like $b) { return $true } } }
    foreach ($b in $GAME_OPEN_BLOCK_NAMES) { if ($name -like $b) { return $true } }
    $false
}

# Nomes de processo válidos: minúsculas, sem .exe, sem repetir, até 4
function ConvertTo-GameOpenProcessList($list) {
    $out = New-Object System.Collections.Generic.List[string]
    foreach ($p in @($list)) {
        if ($p -isnot [string]) { continue }
        $n = ($p.Trim() -replace '(?i)\.exe$', '').ToLowerInvariant()
        if ($n -match $GAME_OPEN_PROCESS_PATTERN -and -not $out.Contains($n) -and $out.Count -lt 4) { $out.Add($n) }
    }
    , $out.ToArray()
}

# Nomes de processo de um app do Iniciar (para "só abre se não estiver aberto"). Vazio = abre sempre
# (app da Store, steam://, ou .exe genérico que não diz nada sobre o app)
function Get-GameOpenProcesses([string]$appId) {
    $generic = @('update', 'explorer', 'cmd', 'powershell', 'rundll32', 'msiexec', 'squirrel')
    try {
        if ($appId -match '^[A-Za-z][A-Za-z0-9+.\-]*://') { return , @() }
        $target = @(& $script:GAME_TARGET_READER $appId)
        $exe = if ($target.Count -ge 1 -and $target[0] -is [string]) { $target[0] } else { '' }
        if (-not $exe -or -not $exe.EndsWith('.exe')) { return , @() }
        $windows = [Environment]::GetFolderPath('Windows')
        if ($windows -and $exe.StartsWith($windows.ToLowerInvariant() + '\')) { return , @() }
        $base = [IO.Path]::GetFileNameWithoutExtension($exe)
        if (-not $base -or $generic -contains $base) { return , @() }
        $found = New-Object System.Collections.Generic.List[string]
        $found.Add($base)
        # "faceit-launcher" também abre o app "faceit": vale os dois nomes
        $short = $base -replace '(?i)[-_ ]?launcher$', ''
        if ($short -and $short -ne $base) { $found.Add($short) }
        return , (ConvertTo-GameOpenProcessList $found)
    } catch { return , @() }
}

# Lista final de "Abrir ao ligar" (pura): $ids = o que a interface mandou; $saved = o que já estava na config;
# $startIds = Hashtable id -> nome do Iniciar; $procReader = scriptblock(id) -> nomes de processo (padrão: Get-GameOpenProcesses)
# Cada id: texto válido, sem anti-cheat, no Iniciar OU já salvo; sem repetir; até $GAME_OPEN_MAX. Os processos só são lidos para ids novos
function ConvertTo-GameOpenList($ids, $saved, $startIds, [scriptblock]$procReader) {
    if (-not $procReader) { $procReader = { param($i) Get-GameOpenProcesses $i } }
    $savedById = @{}
    foreach ($s in @($saved)) { if ($s -and $s.id -is [string] -and $s.id) { $savedById[$s.id] = $s } }
    $out = New-Object System.Collections.Generic.List[object]
    $seen = @{}
    foreach ($appId in @($ids)) {
        if ($out.Count -ge $GAME_OPEN_MAX) { break }
        if ($appId -isnot [string] -or $appId -notmatch $GAME_OPEN_ID_PATTERN -or $seen.ContainsKey($appId)) { continue }
        $old = $savedById[$appId]
        $name = $null
        $procs = @()
        if ($old) {
            $name = [string]$old.nome
            $procs = ConvertTo-GameOpenProcessList $old.processos
        } elseif ($startIds -and $startIds.ContainsKey($appId)) {
            $name = [string]$startIds[$appId]
            $procs = ConvertTo-GameOpenProcessList (& $procReader $appId)
        } else { continue }
        $name = ($name -replace '[\x00-\x1f\x7f]', '').Trim()
        if (-not $name) { $name = $appId.Substring($appId.LastIndexOf('\') + 1) -replace '(?i)\.exe$', '' }
        if ($name.Length -gt 64) { $name = $name.Substring(0, 64) }
        if (Test-GameOpenBlocked $appId $name $procs) { continue }
        $seen[$appId] = $true
        $out.Add([ordered]@{ id = $appId; nome = $name; processos = @($procs) })
    }
    , $out.ToArray()
}

# Manda a config + apps para marcar: abertos com janela, de segundo plano rodando e os já marcados (mesmo fechados)
function Send-GameConfig {
    $cfg = (Read-NoteConfig).modoJogo
    $close = @($cfg.fecharApps | Where-Object { $_ })
    $kill = @($cfg.encerrarSegundoPlano | Where-Object { $_ })
    $apps = [ordered]@{}
    foreach ($p in Get-Process | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero -and $_.MainWindowTitle }) {
        $n = $p.ProcessName
        if ($apps.Contains($n) -or (Test-Protected $n) -or $p.Id -eq $PID) { continue }
        # Nome: descrição do exe; sem ela (apps da Store), o título da janela se for curto; senão o processo
        $label = $p.Description
        if (-not $label -or $label -eq $n) { $label = if ($p.MainWindowTitle.Length -le 30) { $p.MainWindowTitle } else { $n } }
        $apps[$n] = [ordered]@{ process = $n; name = $label; kind = 'window'; running = $true; icon = (Get-IconKey $n) }
    }
    foreach ($n in $BACKGROUND.Keys) {
        if (-not $apps.Contains($n) -and (Get-Process -Name $n -ErrorAction SilentlyContinue)) {
            $apps[$n] = [ordered]@{ process = $n; name = $BACKGROUND[$n]; kind = 'background'; running = $true; icon = (Get-IconKey $n) }
        }
    }
    foreach ($n in $close) { if (-not $apps.Contains($n)) { $apps[$n] = [ordered]@{ process = $n; name = $n; kind = 'window'; running = $false; icon = $null } } }
    foreach ($n in $kill) {
        if (-not $apps.Contains($n)) {
            $label = if ($BACKGROUND.Contains($n)) { $BACKGROUND[$n] } else { $n }
            $apps[$n] = [ordered]@{ process = $n; name = $label; kind = 'background'; running = $false; icon = $null }
        }
    }
    # Abrir ao ligar: a lista salva (missing = sumiu do Iniciar) e os AppIDs do Iniciar que são anti-cheat (a tela não oferece)
    Update-StartApps
    $openApps = @(foreach ($o in @($cfg.abrirApps)) {
        if ($o -and $o.id -is [string] -and $o.id) { [ordered]@{ id = $o.id; name = [string]$o.nome; missing = (-not $script:startAppIds.ContainsKey($o.id)) } }
    })
    $openBlocked = @(foreach ($a in $script:startApps) { if (Test-GameOpenBlocked $a.id $a.name @()) { $a.id } })
    $canOpen = [bool]($SCRIPTS -and (Test-Path (Join-Path $SCRIPTS 'modo-jogo.ps1')))
    $message = @{
        type       = 'gameConfig'
        closeApps  = $close
        killApps   = $kill
        stopWsl    = [bool]$cfg.desligarWSL
        avellTurbo = [bool]$cfg.avellTurbo
        hasAvell   = $HAS_AVELL
        anticheatPause = [bool]$cfg.pausarFpsComAnticheat
        apps       = @($apps.Values)
        openApps    = $openApps
        openBlocked = $openBlocked
        canOpenApps = $canOpen
    }
    # Atalho Ctrl+Alt+J (game-key.ps1): ausente = este host não tem o atalho e a tela esconde a linha
    $hotkey = $null
    if (Get-Command Get-GameKeyInfo -ErrorAction SilentlyContinue) { $hotkey = Get-GameKeyInfo }
    if ($hotkey) { $message.hotkey = $hotkey }
    # Cartão "Vai jogar?" (game-ask.ps1): ausente = este host não tem o cartão e a tela esconde a linha
    if (Get-Command Get-GameAskInfo -ErrorAction SilentlyContinue) {
        $askFaceit = Get-GameAskInfo
        if ($null -ne $askFaceit) { $message.askFaceit = [bool]$askFaceit }
    }
    Send-ToUi $message
}

# Grava a seção modoJogo (mantém o resto do arquivo); só nomes de processo válidos e nunca os protegidos
function Save-GameConfig($msg) {
    $clean = {
        param($list)
        @($list | Where-Object { $_ -is [string] -and $_ -match '^[\w .\-]{1,64}$' -and -not (Test-Protected $_) } | Select-Object -Unique -First 50)
    }
    # "Abrir ao ligar": sem openApps na mensagem, mantém a lista salva (a regravação da seção não pode apagá-la)
    Update-StartApps
    $cfg = (Read-NoteConfig).modoJogo
    $open = @($cfg.abrirApps | Where-Object { $_ })
    if ($null -ne $msg.openApps) { $open = ConvertTo-GameOpenList @($msg.openApps) $cfg.abrirApps $script:startAppIds }
    $section = [ordered]@{
        fecharApps           = @(& $clean $msg.closeApps)
        encerrarSegundoPlano = @(& $clean $msg.killApps)
        desligarWSL          = [bool]$msg.stopWsl
        avellTurbo           = [bool]$msg.avellTurbo
        pausarFpsComAnticheat = [bool]$msg.anticheatPause
        abrirApps            = @($open)
    }
    # Atalho Ctrl+Alt+J: sem hotkey (booleano) na mensagem, mantém o salvo (ausente = ligado); a passagem direta abaixo leva a chave
    if ($msg.hotkey -is [bool]) { $section['atalho'] = [bool]$msg.hotkey }
    # Cartão "Vai jogar?": sem askFaceit (booleano) na mensagem, mantém o salvo (ausente = ligado)
    if ($msg.askFaceit -is [bool]) { $section['perguntarFaceit'] = [bool]$msg.askFaceit }
    # Campo que este código não conhece (versão nova, edição à mão) passa direto
    if ($cfg) { foreach ($p in $cfg.PSObject.Properties) { if (-not $section.Contains($p.Name)) { $section[$p.Name] = $p.Value } } }
    Save-NoteConfigSection 'modoJogo' $section
    $script:anticheatPause = [bool]$msg.anticheatPause
    Update-FpsNeed
    if (Get-Command Sync-GameKey -ErrorAction SilentlyContinue) { Sync-GameKey }   # liga ou solta o atalho conforme o ajuste (game-key.ps1)
    if (Get-Command Sync-GameAsk -ErrorAction SilentlyContinue) { Sync-GameAsk }   # desligar o ajuste tira o cartão da tela (game-ask.ps1)
}
