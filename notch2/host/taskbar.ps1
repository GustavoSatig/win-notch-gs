# ---------- BARRA DO WINDOWS ----------
# Ajuste "Esconder a barra do Windows", um por modo (config.json, seção notch: esconderBarra no Modo Notch, dock.esconderBarra no Modo Dock;
# Test-HideTaskbarFor do settings-extra.ps1 escolhe o do modo atual). Ligado no modo atual e com o notch aberto, a barra fica em "ocultar automaticamente" (o espaço volta para os apps),
# a janela dela fica escondida (senão app piscando, como o Teams, faz ela subir) e uma faixa invisível na borda impede que ela suba quando o mouse encosta.
# Desligado ou notch fechado: volta como era.
# O estado original fica em barra.json (no LOCALAPPDATA) até ser devolvido: se o notch cair, o próximo início devolve.
# Usa: $DATA, Write-NotchLog, $script:notchSettings, $script:fullscreen, Restore-NotchPlace (do placement.ps1), Test-HideTaskbarFor (settings-extra.ps1), Test-DockWindowConfirmed e Get-SurfaceWindow (dock-window.ps1)
if ($script:csBundled -notcontains 'taskbar.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'taskbar.cs'))) } catch { Write-NotchLog "Barra (compilar): $_" } }
$TASKBAR_FILE     = Join-Path $DATA 'barra.json'   # estado original da barra enquanto ela está escondida pelo notch
$TASKBAR_GUARD    = 4                              # espessura da faixa de proteção (px lógicos)
$TASKBAR_EVERY_S  = 2                              # reafirma a faixa por cima a cada isso (só com o ajuste ligado)
$TASKBAR_PLACE_MS = 800                            # espera a área útil mudar antes de reposicionar o notch

$script:taskbarOn       = $false   # barra escondida por este notch agora
$script:taskbarOriginal = $null    # estado de antes (ABM_GETSTATE)
$script:taskbarGuard    = $null    # Notch2.Taskbar.Guard
$script:taskbarMain     = 0        # janela da barra principal (muda se o Explorer reiniciar)

# Chamadas ao Windows num lugar só (o teste troca estas três funções por simulações)
function Get-TaskbarState { [Notch2.Taskbar.Bars]::GetState() }
function Set-TaskbarState([int]$state) { [Notch2.Taskbar.Bars]::SetState($state) }
function New-TaskbarGuard { New-Object Notch2.Taskbar.Guard($TASKBAR_GUARD) }
# A janela que tem o dock agora (a faixa fica logo abaixo dela, senão o mouse no fim da tela não chega ao dock); Zero = sem dock
function Get-TaskbarGuardBelow {
    if ((Get-Command Test-DockMode -ErrorAction SilentlyContinue) -and (Test-DockMode)) { return [IntPtr](Get-SurfaceWindow 'dock').hwnd }
    [IntPtr]::Zero
}
function Set-TaskbarWindowsHidden([bool]$hide) { [Notch2.Taskbar.Bars]::SetHidden($hide) }
# Lê o estado original salvo; $null sem arquivo. Arquivo estragado: assume "sempre visível" (0)
function Read-TaskbarBackup {
    if (-not (Test-Path $TASKBAR_FILE)) { return $null }
    try {
        $saved = Get-Content $TASKBAR_FILE -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($saved.estado -is [ValueType]) { return [int]$saved.estado }
    } catch {}
    Write-NotchLog 'Barra: barra.json ilegível, volta para sempre visível'
    0
}

function Save-TaskbarBackup([int]$state) {
    $null = New-Item -ItemType Directory -Force -Path $DATA
    $json = ConvertTo-Json @{ estado = $state; desde = (Get-Date).ToString('s'); pid = $PID } -Compress
    [IO.File]::WriteAllText($TASKBAR_FILE, $json, (New-Object Text.UTF8Encoding $false))
}

# Reafirma a faixa e a barra escondida, e reaplica se o Explorer reiniciou (barra nova). Parado em tela cheia (faixas escondidas)
$taskbarTimer = New-Object System.Windows.Threading.DispatcherTimer
$taskbarTimer.Interval = [TimeSpan]::FromSeconds($TASKBAR_EVERY_S)
$taskbarTimer.Add_Tick({
    if (-not $script:taskbarOn -or $script:fullscreen) { return }
    try {
        $main = [Notch2.Taskbar.Bars]::MainHandle()
        if ([Notch2.Taskbar.Guard]::TakeExplorerRestarted() -or ($main -ne 0 -and $main -ne $script:taskbarMain)) {
            Write-NotchLog 'Barra: Explorer reiniciou, escondendo de novo'
            $script:taskbarMain = $main
            Set-TaskbarState (($script:taskbarOriginal -bor [Notch2.Taskbar.Bars]::ABS_AUTOHIDE))
            $taskbarPlace.Stop(); $taskbarPlace.Start()
        }
        $null = Set-TaskbarWindowsHidden $true
        $script:taskbarGuard.Below = Get-TaskbarGuardBelow
        $script:taskbarGuard.Sync()
    } catch { Write-NotchLog "Barra (faixa): $_" }
})

# A área útil muda um pouco depois: aí o notch (ex.: o dock na base) volta para o lugar certo
$taskbarPlace = New-Object System.Windows.Threading.DispatcherTimer
$taskbarPlace.Interval = [TimeSpan]::FromMilliseconds($TASKBAR_PLACE_MS)
$taskbarPlace.Add_Tick({ $taskbarPlace.Stop(); try { Restore-NotchPlace } catch { Write-NotchLog "Barra (posição): $_" } })

# Esconde: grava o original (se ainda não tem arquivo: depois de uma queda, o arquivo já tem o original certo),
# liga o ocultar automaticamente e põe as faixas
function Enable-TaskbarHidden {
    if ($script:taskbarOn) { return }
    try {
        $saved = Read-TaskbarBackup
        if ($null -eq $saved) {
            $saved = Get-TaskbarState
            Save-TaskbarBackup $saved
        }
        $script:taskbarOriginal = [int]$saved
        $script:taskbarMain = [Notch2.Taskbar.Bars]::MainHandle()
        Set-TaskbarState (($script:taskbarOriginal -bor [Notch2.Taskbar.Bars]::ABS_AUTOHIDE))
        $null = Set-TaskbarWindowsHidden $true
        $script:taskbarGuard = New-TaskbarGuard
        $script:taskbarGuard.Below = Get-TaskbarGuardBelow
        $script:taskbarGuard.Visible = -not $script:fullscreen
        $script:taskbarOn = $true
        $taskbarTimer.Start()
        $taskbarPlace.Stop(); $taskbarPlace.Start()
        Write-NotchLog "Barra: escondida (original $($script:taskbarOriginal), $($script:taskbarGuard.Count) faixa(s) de $($script:taskbarGuard.Thickness) px)"
    } catch { Write-NotchLog "Barra (esconder): $_"; Restore-Taskbar 'erro ao esconder' }
}

# Devolve a barra como era (pelo barra.json) e tira as faixas; sem arquivo e sem nada aplicado, não faz nada
function Restore-Taskbar([string]$why) {
    $taskbarTimer.Stop()
    if ($script:taskbarGuard) { try { $script:taskbarGuard.Dispose() } catch {}; $script:taskbarGuard = $null }
    try { $null = Set-TaskbarWindowsHidden $false } catch { Write-NotchLog "Barra (mostrar): $_" }
    $saved = Read-TaskbarBackup
    if ($null -eq $saved) { $saved = $script:taskbarOriginal }
    $wasOn = $script:taskbarOn
    $script:taskbarOn = $false
    if ($null -eq $saved) { return }
    try {
        Set-TaskbarState ([int]$saved)
        Remove-Item $TASKBAR_FILE -ErrorAction SilentlyContinue
        $script:taskbarOriginal = $null
        Write-NotchLog "Barra: devolvida ($why, estado $saved)"
    } catch { Write-NotchLog "Barra (devolver): $_" }
    if ($wasOn) { $taskbarPlace.Stop(); $taskbarPlace.Start() }
}

# Segue o ajuste do modo atual: ligado esconde; desligado devolve (inclusive o que ficou de uma queda). Trocar de modo aplica a escolha do modo novo
# Em "Os dois" a barra só some depois de o dock estar na tela (dockWindowOpened ok; dock-window.ps1): sem isso não ficaria nada embaixo
function Sync-TaskbarHidden {
    if ((Test-HideTaskbarFor $script:notchSettings) -and -not (Test-DockWindowConfirmed)) { return }   # espera o dock aparecer (se a barra já estava escondida, fica como está)
    if (Test-HideTaskbarFor $script:notchSettings) { Enable-TaskbarHidden }
    elseif ($script:taskbarOn -or (Test-Path $TASKBAR_FILE)) { Restore-Taskbar $(if ($script:taskbarOn) { 'ajuste desligado' } else { 'sobrou de uma queda' }) }
}

# Tela cheia/jogo: as faixas somem junto com o notch e voltam depois
function Set-TaskbarGuardVisible([bool]$show) {
    if (-not $script:taskbarGuard) { return }
    try { $script:taskbarGuard.Below = Get-TaskbarGuardBelow; $script:taskbarGuard.Visible = $show } catch { Write-NotchLog "Barra (faixa visível): $_" }
}

# Atalhos permitidos (a interface manda a chave; qualquer outra é ignorada): Iniciar, Notificações, Configurações rápidas,
# ícones escondidos da bandeja ("^"), Mostrar área de trabalho, Pesquisar, Visão de tarefas, menu Win+X (powerMenu), Projetar (project)
# e Transmitir (cast); funcionam com a barra escondida. A lista é a mesma de TaskbarKey (ui/src/lib/taskbar.ts) e de ShortcutKeys (taskbar.cs)
$TASKBAR_SHORTCUTS = 'start', 'notifications', 'quick', 'tray', 'desktop', 'search', 'taskview', 'powerMenu', 'project', 'cast'

$script:shellApp = $null   # Shell.Application (COM), criado na primeira vez que precisa

# Mostrar a área de trabalho pelo próprio shell (ToggleDesktop): não depende de tecla nem de foco. $false se não deu
function Invoke-ToggleDesktop {
    try {
        if (-not $script:shellApp) { $script:shellApp = New-Object -ComObject Shell.Application }
        $script:shellApp.ToggleDesktop()
        $true
    } catch {
        Write-NotchLog "Barra (área de trabalho): $_"
        $script:shellApp = $null   # tenta criar de novo da próxima vez (o Explorer pode ter reiniciado)
        $false
    }
}

function Invoke-TaskbarShortcut([string]$which) {
    if ($which -notin $TASKBAR_SHORTCUTS) { return }
    Set-KeyboardMode $false -NoRestore
    if ($which -eq 'desktop' -and (Invoke-ToggleDesktop)) { return }
    try { [void][Notch2.Taskbar.Bars]::Shortcut($which) } catch { Write-NotchLog "Barra (atalho $which): $_" }
}
