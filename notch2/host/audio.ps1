# Usa:       Send-ToUi (window.ps1); Send-Controls (device.ps1); Get-IconKey (media.ps1); $script:notchSettings (settings.ps1); $script:gameOn e Write-NotchLog (notch2.ps1); audio.cs
# Expõe:     Set-MicTest, Set-AudioWatch, Invoke-AudioAction, Invoke-NotchSound, $SOUNDS, $audioTimer, $micTestTimer
# Mensagens: audioWatch, audioDefault, audioApp, micMute, soundTest, micTest, micRecord, sound
# ---------- SOM ----------
# Tela "Som" da aba Note (audio.cs): saídas e microfones, trocar o padrão, microfone mudo e volume por app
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
    Send-ToUi @{
        type    = 'audio'
        outputs = @($outputs | ForEach-Object { & $device $_ })
        inputs  = @($inputs | ForEach-Object { & $device $_ })
        mic     = $(if ($mic) { @{ volume = $mic[0]; muted = [bool]$mic[1] } })
        apps    = $apps
    }
}

$audioTimer = New-Object System.Windows.Threading.DispatcherTimer
$audioTimer.Interval = [TimeSpan]::FromMilliseconds($AUDIO_MS)
$audioTimer.Add_Tick({ try { Send-Audio } catch { Write-NotchLog "Som: $_" } })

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

function Set-AudioWatch([bool]$on) {
    if (-not $on) { $audioTimer.Stop(); Set-MicTest $false; return }
    $script:audioApps = @{}   # pids podem ter sido reaproveitados
    try { Send-Audio } catch { Write-NotchLog "Som: $_" }
    $audioTimer.Start()
}

# Ações da tela "Som" (id do dispositivo conferido na lista; volume -1 / mudo -1 = não mexe)
function Invoke-AudioAction($msg) {
    try {
        switch ($msg.type) {
            'audioDefault' { $id = [string]$msg.id; if ($script:audioIds -contains $id) { [Notch2.Sound.Devices]::SetDefault($id) } }
            'audioApp' {
                $volume = if ($null -ne $msg.volume) { [int]$msg.volume } else { -1 }
                $muted  = if ($null -ne $msg.muted) { [int][bool]$msg.muted } else { -1 }
                [Notch2.Sound.Devices]::SetApp([uint32]$msg.pid, $volume, $muted)
            }
            'micMute'   { [Notch2.Sound.Devices]::SetMicMute([bool]$msg.on) }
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
