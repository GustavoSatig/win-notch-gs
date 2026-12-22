# ---------- MUDO DO MICROFONE ----------
# Ctrl+Alt+M (ou Pause) liga e desliga o mudo do microfone padrão do sistema inteiro, com aviso do notch. O mesmo pelo comando "Silenciar o microfone" do launcher.
# - Atalho: RegisterHotKey numa janela de mensagens própria (mic-key.cs). NÃO é gancho de teclado: o Windows só avisa esta combinação.
# - Só fica ligado com: atalho escolhido nos Ajustes (notch › microfone › atalho), interface pronta, fora do Modo Jogo e da tela cheia e sem anti-cheat aberto
#   (as mesmas pausas do aviso das teclas de volume, osd-keys.ps1). Fora disso o atalho é solto e volta ao Windows e aos outros programas.
# - Combinação que outro programa já usa: o Windows recusa; vai para o log e a interface mostra "Outro programa já usa este atalho" (micKey, state conflict).
# - Set-MicToggle lê, inverte, RELÊ e manda o estado de verdade (se a releitura não bater, o aviso mostra o que o sistema tem).
# - O notch NUNCA liga o microfone sozinho: nem ao fechar, nem ao soltar o atalho. Só muda o mudo quando o Gustavo pede.
# - O estado também é lido no ciclo de 5 s do aviso de privacidade (system-icons.ps1) e só quando algum app usa o microfone: sem uso, nenhuma leitura e nenhum relógio novo.
# - Privacidade: nenhuma tecla é lida além da própria combinação; nada vai para log, arquivo ou interface além do estado (mudo ou não).
# Config: seção notch › microfone › atalho ('nenhum' | 'ctrlAltM' | 'pause'; padrão ctrlAltM) <-> interface mic.hotkey ('off' | 'ctrlAltM' | 'pause'); settings-extra.ps1
# Mensagens: micToggle (U->H, inverte o mudo). Para a interface:
#   { type = 'micState'; muted = $true|$false|$null; source = 'key'|'command'|'system' }   $null = sem microfone; key e command mostram o aviso, system só atualiza o chip
#   { type = 'micKey'; state = 'off'|'on'|'paused'|'conflict'; reason = 'game'|'fullscreen'|'anticheat'|'noUi'|$null }   estado do atalho (Ajustes › Teclado)
# Usa: $win, $script:gameOn, $script:fullscreen, $script:uiReady, $script:notchSettings, Send-ToUi, Write-NotchLog, Test-WinKeyAnticheat (winkey.ps1), ConvertTo-MicSettings (settings-extra.ps1), audio.cs (Notch2.Sound.Devices)
if ($script:csBundled -notcontains 'mic-key.cs') { try { Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'mic-key.cs'))) } catch { Write-NotchLog "Mudo do microfone (compilar): $_" } }

# Leitura e escrita do mudo (separadas para os testes trocarem por um microfone falso: o teste nunca mexe no microfone de verdade)
$script:MIC_READER = { try { $m = [Notch2.Sound.Devices]::Mic(); if ($m) { [bool]$m[1] } else { $null } } catch { $null } }   # $true mudo, $false ligado, $null sem microfone
$script:MIC_WRITER = { param([bool]$mute) [Notch2.Sound.Devices]::SetMicMute($mute) }

$script:micKeyHook  = $null     # Notch2.MicKey.Hotkey
$script:micKeyState = $null     # último estado mandado: @{ state; reason }
$script:micLast     = 'none'    # último mudo mandado à interface ($true | $false | $null); 'none' = nada mandado ainda

# Atalho escolhido: 'ctrlAltM' | 'pause' | $null (sem atalho)
function Get-MicKeyName {
    $raw = $null
    if ($script:notchSettings) { $raw = $script:notchSettings.microfone }
    $name = [string](ConvertTo-MicSettings $raw).atalho
    if ($name -ceq 'ctrlAltM' -or $name -ceq 'pause') { $name } else { $null }
}

# O atalho deve estar ligado agora? ($null = sim; senão o motivo da pausa: 'off' | 'noUi' | 'game' | 'fullscreen' | 'anticheat'). Mesmas condições do Get-KeyOsdPause
function Get-MicKeyPause {
    if (-not (Get-MicKeyName)) { return 'off' }
    if (-not $script:uiReady) { return 'noUi' }
    if ($script:gameOn) { return 'game' }
    if ($script:fullscreen) { return 'fullscreen' }
    if (Test-WinKeyAnticheat) { return 'anticheat' }
    $null
}

# Cria o atalho (separado para os testes trocarem por um registro falso)
function New-MicKeyHook([string]$name) {
    New-Object Notch2.MicKey.Hotkey($win.Dispatcher, [Action]{ Receive-MicKey }, $name)
}

# Manda o estado do atalho à interface (só quando muda; -Force manda sempre, ao abrir a interface)
function Send-MicKeyState([string]$state, $reason, [switch]$Force) {
    $why = $null
    if ($reason) { $why = [string]$reason }
    $cur = $script:micKeyState
    if (-not $Force -and $cur -and $cur.state -ceq $state -and [string]$cur.reason -ceq [string]$why) { return }
    $script:micKeyState = @{ state = $state; reason = $why }
    try { Send-ToUi @{ type = 'micKey'; state = $state; reason = $why } } catch { Write-NotchLog "Mudo do microfone (estado do atalho): $_" }
}

# Liga, troca ou solta o atalho conforme os Ajustes e o estado do sistema
function Sync-MicKey([switch]$Force) {
    try {
        $pause = Get-MicKeyPause
        $name = Get-MicKeyName
        if ($pause) {
            if ($script:micKeyHook) { Write-NotchLog "Mudo do microfone: atalho solto ($pause)"; Stop-MicKeyHook }
            if ($pause -ceq 'off') { Send-MicKeyState 'off' $null -Force:$Force } else { Send-MicKeyState 'paused' $pause -Force:$Force }
            return
        }
        if ($script:micKeyHook -and $script:micKeyHook.Name -cne $name) { Stop-MicKeyHook }   # trocou a combinação nos Ajustes
        if (-not $script:micKeyHook) {
            $hook = $null
            try { $hook = New-MicKeyHook $name } catch { Write-NotchLog "Mudo do microfone (ligar): $_" }
            if ($hook -and $hook.Registered) {
                $script:micKeyHook = $hook
                Write-NotchLog "Mudo do microfone: atalho $name ligado"
            } else {
                $code = 0
                if ($hook) { $code = [int]$hook.Error; try { $hook.Dispose() } catch {} }
                if (-not ($script:micKeyState -and $script:micKeyState.state -ceq 'conflict')) { Write-NotchLog "Mudo do microfone: o Windows recusou o atalho $name (erro $code; 1409 = outro programa já usa)" }
                Send-MicKeyState 'conflict' $null -Force:$Force
                return
            }
        }
        Send-MicKeyState 'on' $null -Force:$Force
    } catch { Write-NotchLog "Mudo do microfone (sincronizar): $_" }
}

function Stop-MicKeyHook {
    $hook = $script:micKeyHook
    $script:micKeyHook = $null
    if ($hook) { try { $hook.Dispose() } catch { Write-NotchLog "Mudo do microfone (soltar): $_" } }
}

# Solta o atalho de vez (ao fechar o notch ou se o WebView2 cair). Não mexe no microfone
function Stop-MicKey {
    Stop-MicKeyHook
    $script:micKeyState = $null
}

# Manda o estado do mudo à interface. $muted: $true | $false | $null (sem microfone); $source: 'key' | 'command' | 'system'
function Send-MicState($muted, [string]$source) {
    $m = $null
    if ($null -ne $muted) { $m = [bool]$muted }
    $script:micLast = $m
    try { Send-ToUi @{ type = 'micState'; muted = $m; source = $source } } catch { Write-NotchLog "Mudo do microfone (mandar): $_" }
}

# Relê o mudo e manda se mudou desde a última vez (ciclo de 5 s com algum app no microfone, ou depois do mudo pela tela Som)
function Read-MicState([string]$source = 'system') {
    try {
        $now = & $script:MIC_READER
        $last = $script:micLast
        $same = ($last -isnot [string]) -and (($null -eq $last -and $null -eq $now) -or ($null -ne $last -and $null -ne $now -and [bool]$last -eq [bool]$now))
        if (-not $same) { Send-MicState $now $source }
    } catch { Write-NotchLog "Mudo do microfone (ler): $_" }
}

# Inverte o mudo, relê e conta o que o sistema tem de verdade. $source: 'key' (atalho) | 'command' (launcher)
function Set-MicToggle([string]$source) {
    try {
        $before = & $script:MIC_READER
        if ($null -eq $before) { Write-NotchLog 'Mudo do microfone: sem microfone'; Send-MicState $null $source; return }
        $want = -not [bool]$before
        try { & $script:MIC_WRITER $want } catch { Write-NotchLog "Mudo do microfone (gravar): $_" }
        $after = & $script:MIC_READER
        if ($null -eq $after -or [bool]$after -ne $want) { Write-NotchLog 'Mudo do microfone: a releitura não bateu com o pedido; o aviso mostra o estado real' }
        Send-MicState $after $source
    } catch { Write-NotchLog "Mudo do microfone (inverter): $_" }
}

# O atalho foi apertado
function Receive-MicKey { Set-MicToggle 'key' }

# Mensagem da interface: micToggle (comando do launcher e o chip "Mudo")
function Invoke-MicAction($msg) {
    if ([string]$msg.type -ceq 'micToggle') { Set-MicToggle 'command' }
}
