# Usa:       Read-NoteConfig e Save-NoteConfigSection (config.ps1); Update-FpsNeed e $script:anticheatPause (fps.ps1); Get-IconKey (media.ps1); $HAS_AVELL (device.ps1); Send-ToUi (window.ps1)
# Expõe:     $PROTECTED, $BACKGROUND, Test-Protected (o background.ps1 também usa), Send-GameConfig, Save-GameConfig
# Mensagens: gameConfig, gameConfigSave
# ---------- MODO JOGO E TELA CHEIA ----------
# Config do Modo Jogo (config.json, seção modoJogo) editada pela interface
# Tela cheia (jogo, vídeo): o notch some e volta quando sai da tela cheia
# Modo Jogo ativo: a interface não mostra avisos (o hook.js também não espera clique no notch)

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
    Send-ToUi @{
        type       = 'gameConfig'
        closeApps  = $close
        killApps   = $kill
        stopWsl    = [bool]$cfg.desligarWSL
        avellTurbo = [bool]$cfg.avellTurbo
        hasAvell   = $HAS_AVELL
        anticheatPause = [bool]$cfg.pausarFpsComAnticheat
        apps       = @($apps.Values)
    }
}

# Grava a seção modoJogo (mantém o resto do arquivo); só nomes de processo válidos e nunca os protegidos
function Save-GameConfig($msg) {
    $clean = {
        param($list)
        @($list | Where-Object { $_ -is [string] -and $_ -match '^[\w .\-]{1,64}$' -and -not (Test-Protected $_) } | Select-Object -Unique -First 50)
    }
    Save-NoteConfigSection 'modoJogo' ([ordered]@{
        fecharApps           = @(& $clean $msg.closeApps)
        encerrarSegundoPlano = @(& $clean $msg.killApps)
        desligarWSL          = [bool]$msg.stopWsl
        avellTurbo           = [bool]$msg.avellTurbo
        pausarFpsComAnticheat = [bool]$msg.anticheatPause
    })
    $script:anticheatPause = [bool]$msg.anticheatPause
    Update-FpsNeed
}
