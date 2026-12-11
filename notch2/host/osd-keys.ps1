# ---------- AVISO PRÓPRIO DAS TECLAS DE VOLUME ----------
# As teclas de volume e mudo mostram a barra do notch no lugar do aviso do Windows.
# - Gancho de teclado (osd-keys.cs): engole a tecla, muda o volume pelo Core Audio (um passo igual ao do Windows) e conta o resultado.
#   Mudar o volume por aqui não abre o aviso do Windows; a tecla engolida também não. Brilho fica fora (a tecla não passa pelo gancho).
# - Só fica ligado com: ajuste ligado (notch › avisoTeclas), interface pronta, fora do Modo Jogo e da tela cheia e sem anti-cheat aberto.
#   Fora disso as teclas voltam ao Windows (o gancho é solto). Se o Core Audio falhar, a própria tecla é devolvida ao Windows.
# - Privacidade: só as teclas de volume e mudo são lidas; nada vai para log, arquivo ou interface além do resultado (volume e mudo).
# Config: seção notch › avisoTeclas (booleano, padrão ligado) <-> interface keyOsd; lida em Get-NotchSettings.
# Mandado à interface: { type = 'keyOsd'; kind = 'volume'|'mute'; value = 0..100; muted = $true|$false }
# Usa: $DATA, $win, $ANTICHEATS, $script:gameOn, $script:fullscreen, $script:uiReady, $script:notchSettings, Send-ToUi, Send-Controls, Write-NotchLog, Test-WinKeyAnticheat (winkey.ps1)
if ($script:csBundled -notcontains 'osd-keys.cs') { try { Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'osd-keys.cs'))) } catch { Write-NotchLog "Aviso das teclas (compilar): $_" } }

$KEYOSD_TEST_FLAG = Join-Path $DATA 'aviso-teclas-teste.ativo'   # existe ao ligar o gancho: aceita teclas de teste (nunca existe no uso normal)
$KEYOSD_WATCH_S   = 5      # confere o anti-cheat a cada isso, só com o aviso ligado

$script:keyOsdHook = $null   # Notch2.KeyOsd.Hook

# Confere o anti-cheat enquanto o aviso está ligado (o Modo Jogo e a tela cheia já chamam o Sync na hora)
$script:keyOsdWatch = New-Object System.Windows.Threading.DispatcherTimer
$script:keyOsdWatch.Interval = [TimeSpan]::FromSeconds($KEYOSD_WATCH_S)
$script:keyOsdWatch.Add_Tick({ Sync-KeyOsd })

# Cria o gancho (separado para os testes trocarem por um falso)
function New-KeyOsdHook {
    New-Object Notch2.KeyOsd.Hook($win.Dispatcher, [Action[bool, int, bool]]{ param($mute, $percent, $muted) Receive-KeyOsd $mute $percent $muted })
}

# O aviso deve estar ligado agora? ($null = sim; senão o motivo da pausa: 'off' | 'noUi' | 'game' | 'fullscreen' | 'anticheat')
function Get-KeyOsdPause {
    $on = if ($script:notchSettings -and $null -ne $script:notchSettings.avisoTeclas) { [bool]$script:notchSettings.avisoTeclas } else { $true }
    if (-not $on) { return 'off' }
    if (-not $script:uiReady) { return 'noUi' }
    if ($script:gameOn) { return 'game' }
    if ($script:fullscreen) { return 'fullscreen' }
    if (Test-WinKeyAnticheat) { return 'anticheat' }
    $null
}

# Liga ou solta o gancho conforme os Ajustes e o estado do sistema
function Sync-KeyOsd {
    try {
        $pause = Get-KeyOsdPause
        if (-not $pause) {
            if (-not $script:keyOsdHook) {
                $hook = $null
                try { $hook = New-KeyOsdHook } catch { Write-NotchLog "Aviso das teclas (ligar): $_" }
                if ($hook -and $hook.Installed) {
                    $hook.Decider.AcceptTestInjected = [bool](Test-Path $KEYOSD_TEST_FLAG)
                    $script:keyOsdHook = $hook
                    Write-NotchLog 'Aviso das teclas de volume: ligado'
                } else {
                    if ($hook) { try { $hook.Dispose() } catch {} }
                    Write-NotchLog 'Aviso das teclas de volume: não conseguiu instalar o gancho'
                }
            }
        } elseif ($script:keyOsdHook) {
            Write-NotchLog "Aviso das teclas de volume: solto ($pause)"
            Stop-KeyOsdHook
        }
        # O vigia só faz sentido com o ajuste ligado (anti-cheat pode abrir a qualquer hora)
        $watch = $pause -ne 'off'
        if ($watch -and -not $script:keyOsdWatch.IsEnabled) { $script:keyOsdWatch.Start() }
        elseif (-not $watch -and $script:keyOsdWatch.IsEnabled) { $script:keyOsdWatch.Stop() }
    } catch { Write-NotchLog "Aviso das teclas (sincronizar): $_" }
}

function Stop-KeyOsdHook {
    $hook = $script:keyOsdHook
    $script:keyOsdHook = $null
    if ($hook) { try { $hook.Dispose() } catch { Write-NotchLog "Aviso das teclas (soltar): $_" } }
}

# Solta o aviso de vez (ao fechar o notch ou se o WebView2 cair)
function Stop-KeyOsd {
    Stop-KeyOsdHook
    $script:keyOsdWatch.Stop()
}

# O gancho mudou o volume: conta à interface (barra do notch) e atualiza o volume mostrado nos controles
function Receive-KeyOsd([bool]$mute, [int]$percent, [bool]$muted) {
    try { Send-ToUi @{ type = 'keyOsd'; kind = $(if ($mute) { 'mute' } else { 'volume' }); value = $percent; muted = $muted } } catch { Write-NotchLog "Aviso das teclas (mandar): $_" }
    try { Send-Controls } catch { Write-NotchLog "Aviso das teclas (controles): $_" }
}
