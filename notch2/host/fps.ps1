# Usa:       Read-NoteConfig (config.ps1, na carga: config antes); Update-Gpu e $script:gpu (device.ps1); $script:notchSettings (settings.ps1); $script:gameOn e $script:fullscreen (notch2.ps1); Send-ToUi (window.ps1); fps.cs
# Expõe:     Update-FpsNeed, Start-GameRun, Stop-GameRun, Stop-FpsMeter, Test-AnticheatBlock, $ANTICHEATS, $script:anticheatPause, $fpsTimer, $gameGpuTimer
# Mensagens: nenhuma (quem chama é o estado da tela, no notch2.ps1)
# ---------- FPS ----------
# Medidor por eventos do Windows (fps.cs). Só fica ligado quando precisa:
# - jogo em tela cheia (resumo ao sair: FPS médio, 1% low, temperatura máxima da GPU)
# - Modo Jogo com o jogo em janela (FPS ao vivo no notch fechado, item "fps" dos Ajustes)
if ($script:csBundled -notcontains 'fps.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'fps.cs'))) } catch { Write-NotchLog "FPS (compilar): $_" } }
# Apps que ficam em tela cheia mas não são jogo (sem resumo)
$NOT_GAMES = 'opera', 'chrome', 'msedge', 'firefox', 'brave', 'vivaldi', 'vlc', 'mpc-hc64', 'mpc-be64', 'PotPlayerMini64', 'wmplayer',
    'Video.UI', 'Microsoft.Media.Player', 'Spotify', 'Discord', 'Code', 'explorer', 'ApplicationFrameHost', 'msedgewebview2', 'POWERPNT', 'Notion'
$SUMMARY_MIN_S = 60     # partida mais curta que isso não gera resumo
$script:fpsMeter = $null
$script:fpsDenied = $false   # sem permissão: não tenta de novo até reiniciar o host
$script:fpsRun = $null       # partida em tela cheia sendo medida
$script:fpsSent = -1
# Anti-cheats (processos que só rodam com o anti-cheat ativo): FACEIT AC e Gamers Club AC
$ANTICHEATS = 'faceitclient', 'faceitservice', 'GCAC'
$script:anticheatPause = [bool](Read-NoteConfig).modoJogo.pausarFpsComAnticheat   # Modo Jogo: "Pausar FPS com anti-cheat"
$script:fpsTicks = 0

# Opção ligada e algum anti-cheat aberto: o notch não abre sessão de eventos (nenhuma leitura de FPS)
function Test-AnticheatBlock {
    $script:anticheatPause -and [bool](Get-Process -Name $ANTICHEATS -ErrorAction SilentlyContinue)
}

# Abre a sessão de eventos (devolve $true se está aberta)
function Start-FpsMeter {
    if ($script:fpsMeter) { return $true }
    if ($script:fpsDenied -or -not ('Notch2.FpsMeter' -as [type])) { return $false }
    try { $script:fpsMeter = New-Object Notch2.FpsMeter; return $true }
    catch {
        if ($_.Exception.InnerException.NativeErrorCode -eq 5) {
            $script:fpsDenied = $true
            Write-NotchLog 'FPS: sem permissão (rode scripts\fps-permissao.ps1 como admin e saia/entre no Windows)'
        } else { Write-NotchLog "FPS: $_" }
        return $false
    }
}

function Stop-FpsMeter {
    if (-not $script:fpsMeter) { return }
    try { $script:fpsMeter.Dispose() } catch { Write-NotchLog "FPS (fechar): $_" }
    $script:fpsMeter = $null
}

# Liga/desliga o FPS ao vivo e fecha a sessão quando ninguém usa
function Update-FpsNeed {
    $live = $script:gameOn -and $script:notchSettings.fechado.fps -and -not $script:fullscreen -and -not (Test-AnticheatBlock)
    if ($live -and (Start-FpsMeter)) { $fpsTimer.Start() }
    else {
        $fpsTimer.Stop()
        if ($script:fpsSent -ne -1) { $script:fpsSent = -1; Send-ToUi @{ type = 'fps'; fps = $null } }
    }
    if (-not $live -and -not $script:fpsRun) { Stop-FpsMeter }
}

# FPS ao vivo do app em primeiro plano (a cada 1 s; manda só quando muda)
$fpsTimer = New-Object System.Windows.Threading.DispatcherTimer
$fpsTimer.Interval = [TimeSpan]::FromSeconds(1)
$fpsTimer.Add_Tick({
    try {
        # a cada 5 s confere se um anti-cheat abriu (com a opção ligada, desliga o FPS ao vivo)
        if ((++$script:fpsTicks % 5) -eq 0 -and (Test-AnticheatBlock)) { Write-NotchLog 'FPS: anti-cheat aberto, pausado'; Update-FpsNeed; return }
        $fg = [Notch2.FpsMeter]::ForegroundPid()
        $fps = 0
        if ($fg -ne $script:fpsMeter.TargetPid) { $script:fpsMeter.TargetPid = $fg } else { $fps = $script:fpsMeter.LiveFps() }
        if ($fps -ne $script:fpsSent) {
            $script:fpsSent = $fps
            Send-ToUi @{ type = 'fps'; fps = $(if ($fps -gt 0) { $fps } else { $null }) }
        }
    } catch { Write-NotchLog "FPS ao vivo: $_" }
})

# Temperatura máxima da GPU durante a partida (nvidia-smi a cada 10 s)
$gameGpuTimer = New-Object System.Windows.Threading.DispatcherTimer
$gameGpuTimer.Interval = [TimeSpan]::FromSeconds(10)
$gameGpuTimer.Add_Tick({
    Update-Gpu
    $temp = $script:gpu.temp
    if ($script:fpsRun -and $null -ne $temp -and ($null -eq $script:fpsRun.gpuMax -or $temp -gt $script:fpsRun.gpuMax)) { $script:fpsRun.gpuMax = $temp }
})

# Entrou em tela cheia: começa a medir o app da frente (se for jogo)
function Start-GameRun {
    try {
        $gamePid = [Notch2.FpsMeter]::ForegroundPid()
        $proc = Get-Process -Id $gamePid -ErrorAction SilentlyContinue
        if (-not $proc -or $proc.ProcessName -in $NOT_GAMES) { return }
        if (Test-AnticheatBlock) { Write-NotchLog "FPS: anti-cheat aberto, sem medir $($proc.ProcessName)"; return }
        if (-not (Start-FpsMeter)) { return }
        $title = $proc.ProcessName
        try { if ($proc.MainModule.FileVersionInfo.FileDescription) { $title = $proc.MainModule.FileVersionInfo.FileDescription } } catch {}
        $script:fpsMeter.TargetPid = 0           # zera mesmo se já media este processo
        $script:fpsMeter.TargetPid = $gamePid
        $script:fpsRun = @{ app = $title; gpuMax = $null }
        $gameGpuTimer.Start()
        Write-NotchLog "FPS: medindo $title ($gamePid)"
    } catch { Write-NotchLog "FPS (início): $_" }
}

# Saiu da tela cheia: manda o resumo (se durou o suficiente)
function Stop-GameRun {
    $run = $script:fpsRun
    if ($run) {
        $gameGpuTimer.Stop()
        $script:fpsRun = $null
        try {
            $s = $script:fpsMeter.Summary()
            Write-NotchLog ("FPS: {0} {1:N0} s, média {2:N0}, 1% low {3:N0}" -f $run.app, $s[1], $s[2], $s[3])
            if ($s[1] -ge $SUMMARY_MIN_S) {
                Send-ToUi @{ type = 'gameSummary'; app = $run.app; seconds = [int]$s[1]; avg = [int][math]::Round($s[2]); low = [int][math]::Round($s[3]); gpuMax = $run.gpuMax }
            }
        } catch { Write-NotchLog "FPS (resumo): $_" }
    }
    Update-FpsNeed
}
