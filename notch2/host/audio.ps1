# Usa:       Send-ToUi (window.ps1); Send-Controls (device.ps1); Get-IconKey (media.ps1); $script:notchSettings (settings.ps1); $script:gameOn e Write-NotchLog (notch2.ps1); audio.cs
# Expõe:     Set-MicTest, Set-AudioWatch, Stop-PeakMeter, Set-MediaPeak, Stop-MediaPeak, $mediaPeakTimer, Set-AudioDefault, Invoke-AudioAction, Invoke-NotchSound, $SOUNDS, $audioTimer, $peakTimer, $micTestTimer
# Mensagens: audioWatch, audioDefault, audioApp, micMute, soundTest, micTest, micRecord, sound (U->H); peakWatch (U->H, liga o medidor leve da música); audioPeaks e mediaPeak (H->U, medidor de pico e nível geral da música). Contrato: CONTRATOS.md §2.4
# ---------- SOM ----------
# Tela "Som" da aba Note (audio.cs): saídas e microfones, trocar o padrão, microfone mudo, volume por app e medidor de pico
# Só lê enquanto a tela está aberta (mensagem audioWatch)
if ($script:csBundled -notcontains 'audio.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'audio.cs'))) } catch { Write-NotchLog "Som (compilar): $_" } }
$AUDIO_MS = 1500   # leitura com a tela "Som" aberta

$script:audioApps = @{}   # pid -> @{ name; process } (nome e processo de cada app com som)
$script:audioIds  = @()   # ids dos dispositivos listados (a interface só pode escolher um destes)

# Nome amigável do app: o da sessão de áudio, ou a descrição do exe (ex.: "Spotify"), ou o nome do processo
function Get-AudioApp([uint32]$appPid, [string]$sessionName) {
    if ($script:audioApps.ContainsKey($appPid)) { return $script:audioApps[$appPid] }
    $proc = Get-Process -Id $appPid -ErrorAction SilentlyContinue
    if (-not $proc) { return $null }
    $name = if ($appPid -eq $PID) { 'Notch' }   # os sons de aviso do próprio notch
            elseif ($sessionName -and -not $sessionName.StartsWith('@')) { $sessionName }
            elseif ($proc.Description) { $proc.Description } else { $proc.ProcessName }
    $script:audioApps[$appPid] = @{ name = $name; process = $proc.ProcessName }
    $script:audioApps[$appPid]
}

function Send-Audio {
    $outputs = @([Notch2.Sound.Devices]::List($false))
    $inputs  = @([Notch2.Sound.Devices]::List($true))
    $script:audioIds = @($outputs + $inputs | ForEach-Object { $_.Id })
    $mic = [Notch2.Sound.Devices]::Mic()
    $apps = @(); $system = $null
    foreach ($s in [Notch2.Sound.Devices]::Apps()) {
        if ($s.System) { $system = @{ pid = 0; name = 'Sons do sistema'; volume = $s.Volume; muted = $s.Muted; system = $true; icon = $null }; continue }
        $app = Get-AudioApp $s.Pid $s.Name
        if ($app) { $apps += @{ pid = [int]$s.Pid; name = $app.name; volume = $s.Volume; muted = $s.Muted; system = $false; icon = (Get-IconKey $app.process) } }
    }
    if ($system) { $apps += $system }   # sons do sistema por último
    $device = { param($d) @{ id = $d.Id; name = $d.Name; default = $d.IsDefault } }
    $micOut = $null   # sem microfone = null (um $(if ...) sem valor dentro da tabela vira {} no JSON do PowerShell 5.1)
    if ($mic) { $micOut = @{ volume = $mic[0]; muted = [bool]$mic[1] } }
    Send-ToUi @{
        type    = 'audio'
        outputs = @($outputs | ForEach-Object { & $device $_ })
        inputs  = @($inputs | ForEach-Object { & $device $_ })
        mic     = $micOut
        apps    = $apps
    }
}

$audioTimer = New-Object System.Windows.Threading.DispatcherTimer
$audioTimer.Interval = [TimeSpan]::FromMilliseconds($AUDIO_MS)
$audioTimer.Add_Tick({ try { Send-Audio } catch { Write-NotchLog "Som: $_" } })

# Medidor de pico (audioPeaks): o JSON sai pronto do C# e só vai para a interface quando muda (silêncio repetido não manda nada).
# Para quando a tela fecha: quem fecha o painel (Set-PanelOpen) só para o $audioTimer, então este se desliga junto no próximo tick
$PEAK_MS = 100
$script:peaksSent = $null
$peakTimer = New-Object System.Windows.Threading.DispatcherTimer
$peakTimer.Interval = [TimeSpan]::FromMilliseconds($PEAK_MS)
$peakTimer.Add_Tick({
    try {
        if (-not $audioTimer.IsEnabled) { Stop-PeakMeter; return }
        $json = [Notch2.Sound.Meters]::Json()
        if ($json -and $json -cne $script:peaksSent) {
            $script:peaksSent = $json
            if ($script:core) { $script:core.PostWebMessageAsJson($json) }
        }
    } catch { Stop-PeakMeter; Write-NotchLog "Medidor de pico: $_" }
})

# Para o medidor e solta os objetos do Windows que ele guardava entre as leituras (se o medidor da música ainda está ligado, eles ficam: os dois dividem os mesmos)
function Stop-PeakMeter {
    $peakTimer.Stop()
    $script:peaksSent = $null
    if ($mediaPeakTimer.IsEnabled) { return }
    try { [Notch2.Sound.Meters]::Reset() } catch {}
}

# Música que responde (mediaPeak): um nível só (0 a 100, ou null) do som da saída, 10 leituras/s, só quando muda.
# Timer próprio, sem audioWatch (que também relê todos os aparelhos). A interface liga (peakWatch) com o painel aberto, Agora ou Música à vista, tocando e no nível fluido.
# Em "Os dois" cada janela liga e desliga a sua: o timer só para quando nenhuma pede. O fechamento do painel (Set-PanelOpen) desliga a janela dele
$MEDIA_PEAK_MS = 100
$script:mediaPeakSurfaces = @{}   # janela ('notch' | 'dock') -> $true
$script:mediaPeakSent = -2        # último nível mandado (-1 = sem medidor); -2 = nada mandado ainda
$mediaPeakTimer = New-Object System.Windows.Threading.DispatcherTimer
$mediaPeakTimer.Interval = [TimeSpan]::FromMilliseconds($MEDIA_PEAK_MS)
# Uma leitura: manda o nível só se mudou desde a última mensagem
function Send-MediaPeak {
    $level = [int][Notch2.Sound.Meters]::Level()
    if ($level -eq $script:mediaPeakSent) { return }
    $script:mediaPeakSent = $level
    $shown = $null   # -1 (sem medidor) vira null: um $(if ...) sem valor dentro da tabela viraria {} no JSON do PowerShell 5.1
    if ($level -ge 0) { $shown = $level }
    Send-ToUi @{ type = 'mediaPeak'; level = $shown }
}
$mediaPeakTimer.Add_Tick({
    try {
        if ($script:gameOn) { Stop-MediaPeak; return }
        Send-MediaPeak
    } catch { Stop-MediaPeak; Write-NotchLog "Música (medidor): $($_.Exception.GetType().Name)" }
})

# Para o medidor da música de todas as janelas; solta os objetos do Windows só se o medidor da tela Som também está parado
function Stop-MediaPeak {
    $mediaPeakTimer.Stop()
    $script:mediaPeakSurfaces.Clear()
    $script:mediaPeakSent = -2
    if ($peakTimer.IsEnabled) { return }
    try { [Notch2.Sound.Meters]::Reset() } catch {}
}

# peakWatch da interface: liga ou desliga o pedido de UMA janela ($Surface: 'dock' = a segunda janela de "Os dois"; o resto é a principal)
function Set-MediaPeak([bool]$on, [string]$Surface = 'notch') {
    $key = if ($Surface -ceq 'dock') { 'dock' } else { 'notch' }
    if ($on -and $script:gameOn) { $on = $false }   # Modo Jogo não mede (o pedido do painel pode chegar antes do aviso "painel aberto": por isso o painel não é conferido aqui)
    if ($on) { $script:mediaPeakSurfaces[$key] = $true } else { [void]$script:mediaPeakSurfaces.Remove($key) }
    if ($script:mediaPeakSurfaces.Count -eq 0) { if ($mediaPeakTimer.IsEnabled) { Stop-MediaPeak }; return }
    $script:mediaPeakSent = -2   # a janela que entrou agora recebe o nível atual no próximo tick
    if (-not $mediaPeakTimer.IsEnabled) { $mediaPeakTimer.Start() }
}

# Teste de microfone: medidor ao vivo (~12 leituras/s) enquanto o painel de teste está aberto; desliga sozinho
$MIC_TEST_MS    = 80
$MIC_TEST_MAX_S = 60   # microfone aberto no máximo 1 min por teste
$MIC_RECORD_S   = 3    # "Gravar e ouvir"
$script:micTestSince = $null
$micTestTimer = New-Object System.Windows.Threading.DispatcherTimer
$micTestTimer.Interval = [TimeSpan]::FromMilliseconds($MIC_TEST_MS)
$micTestTimer.Add_Tick({
    try {
        $state = [Notch2.Sound.Tester]::MicState()
        $failed = [Notch2.Sound.Tester]::MicError
        Send-ToUi @{ type = 'micTest'; on = [bool]$state[3]; level = $state[0]; recording = [bool]$state[1]; playing = [bool]$state[2]; error = $failed }
        if ($failed -or ((Get-Date) - $script:micTestSince).TotalSeconds -gt $MIC_TEST_MAX_S) { Set-MicTest $false }
    } catch { Write-NotchLog "Teste do microfone: $_"; Set-MicTest $false }
})

function Set-MicTest([bool]$on) {
    if ($on) {
        try { [Notch2.Sound.Tester]::StartMic() } catch { Write-NotchLog "Teste do microfone: $_"; return }
        $script:micTestSince = Get-Date
        $micTestTimer.Start()
        return
    }
    if (-not $micTestTimer.IsEnabled) { return }
    $micTestTimer.Stop()
    try {
        [Notch2.Sound.Tester]::StopMic()
        $failed = [Notch2.Sound.Tester]::MicError
        if ($failed) { Write-NotchLog "Teste do microfone: $failed ($([Notch2.Sound.Tester]::Diagnostics))" }
        Send-ToUi @{ type = 'micTest'; on = $false; level = 0; recording = $false; playing = $false; error = $failed }
    } catch {}
}

# -NoPeaks (ou $script:audioQuiet, declarado e ligado por phone-mirror.ps1): só o celular olha o som, então sem medidor de pico nem teste de microfone
function Set-AudioWatch([bool]$on, [switch]$NoPeaks) {
    if (-not $on) { $audioTimer.Stop(); Stop-PeakMeter; Set-MicTest $false; return }
    $script:audioApps = @{}   # pids podem ter sido reaproveitados
    try { Send-Audio } catch { Write-NotchLog "Som: $_" }
    $audioTimer.Start()
    if ($NoPeaks -or $script:audioQuiet) { Stop-PeakMeter; Set-MicTest $false; return }
    $script:peaksSent = $null
    $peakTimer.Start()
}

# Troca a saída ou o microfone padrão e confere se pegou. Plano B (erro do Windows ou o padrão não virou o id pedido):
# registra no log e abre a página de som do Windows; o Send-Audio de quem chama desfaz o que a interface já mostrava
function Set-AudioDefault([string]$id) {
    $done = $false
    try { $done = [Notch2.Sound.Devices]::SetDefault($id) } catch { Write-NotchLog "Som (trocar aparelho): $_" }
    try { [Notch2.Sound.Meters]::Reset() } catch {}   # o medidor passa a olhar o aparelho novo na próxima leitura
    if ($done) { return }
    Write-NotchLog "Som (trocar aparelho): o Windows não trocou para $id; abrindo a página de som"
    try { Start-Process 'ms-settings:sound' } catch { Write-NotchLog "Som (página de som do Windows): $_" }
}

# Ações da tela "Som" (id do dispositivo conferido na lista; volume -1 / mudo -1 = não mexe)
function Invoke-AudioAction($msg) {
    try {
        switch ($msg.type) {
            'audioDefault' { $id = [string]$msg.id; if ($script:audioIds -contains $id) { Set-AudioDefault $id } }
            'audioApp' {
                $volume = if ($null -ne $msg.volume) { [int]$msg.volume } else { -1 }
                $muted  = if ($null -ne $msg.muted) { [int][bool]$msg.muted } else { -1 }
                [Notch2.Sound.Devices]::SetApp([uint32]$msg.pid, $volume, $muted)
            }
            'micMute'   { [Notch2.Sound.Devices]::SetMicMute([bool]$msg.on); if (Get-Command Read-MicState -ErrorAction SilentlyContinue) { Read-MicState 'system' } }   # o chip "Mudo" acompanha o botão da tela Som (mic.ps1)
            'soundTest' { [Notch2.Sound.Tester]::PlayTone(); return }
            'micTest'   { Set-MicTest ([bool]$msg.on); return }
            'micRecord' { [Notch2.Sound.Tester]::Record($MIC_RECORD_S); return }
        }
        if ($msg.type -ne 'audioApp') { Send-Audio; Send-Controls }   # arrastar o volume do app manda muitos valores: a leitura normal confirma
    } catch { Write-NotchLog "Som ($($msg.type)): $_" }
}

# ---------- SOM ----------
# Sons do próprio Windows: Claude terminou, Claude pede algo, foco acabou (só com "som" ligado nos Ajustes e fora do Modo Jogo)
$SOUNDS = @{
    done      = Join-Path $env:WINDIR 'Media\Windows Notify System Generic.wav'
    attention = Join-Path $env:WINDIR 'Media\Windows Notify Messaging.wav'
    focus     = Join-Path $env:WINDIR 'Media\Windows Proximity Notification.wav'
}
function Invoke-NotchSound([string]$kind) {
    if (-not $script:notchSettings.som -or $script:gameOn) { return }
    $file = $SOUNDS[$kind]
    if (-not $file -or -not (Test-Path $file)) { return }
    try { $script:soundPlayer = New-Object System.Media.SoundPlayer $file; $script:soundPlayer.Play() } catch { Write-NotchLog "Som: $_" }   # guardado: tocando em segundo plano
}
