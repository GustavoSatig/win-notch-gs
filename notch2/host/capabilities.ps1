# ---------- CAPACIDADES ----------
# Conta à interface o que este host sabe fazer nesta máquina (mensagem capabilities, mandada no ready).
# A interface esconde o que não existe; chave ausente em caps vale "sim" (um host antigo continua funcionando).
# Cada detector é barato e roda uma vez: nada de WMI, Get-NetAdapter, Get-PnpDeviceProperty nem processo externo.
# Detector que dá erro não entra em caps (= disponível) e vai para o log.
# Usa: $VERSION, Send-ToUi, Write-NotchLog; o resto vem do notch2.ps1 e dos módulos já carregados
#      ($HAS_AVELL, $NVIDIA_SMI, $SCRIPTS, $PER_MONITOR_DPI, $script:radios, $script:fpsDenied, $script:notchSettings.pacotes) e os tipos Notch2.* compilados (taskbar.cs, dock.cs, winkey.cs, tray.cs...)
# Os testes passam detectores falsos: Get-HostCapabilities -Detectors @{ nome = { $false } }

# Pasta do app da Store ou do instalador antigo do Claude Desktop
function Test-ClaudeDesktopInstalled {
    $local = $env:LOCALAPPDATA
    if (-not $local) { return $false }
    if ([IO.Directory]::Exists((Join-Path $local 'AnthropicClaude'))) { return $true }
    $packages = Join-Path $local 'Packages'
    [IO.Directory]::Exists($packages) -and @([IO.Directory]::GetDirectories($packages, 'Claude_*')).Count -gt 0
}

# docker.exe na pasta padrão do Docker Desktop ou no PATH (sem Get-Command)
function Test-DockerInstalled {
    if ($env:ProgramFiles -and [IO.File]::Exists((Join-Path $env:ProgramFiles 'Docker\Docker\resources\bin\docker.exe'))) { return $true }
    foreach ($dir in ($env:PATH -split ';')) {
        $dir = $dir.Trim().Trim('"')
        if ($dir -and [IO.File]::Exists((Join-Path $dir 'docker.exe'))) { return $true }
    }
    $false
}

# Rádio Bluetooth: com o Windows já consultado, o que ele achou; antes disso, a classe Bluetooth do registro (adaptador instalado)
function Test-BluetoothRadio {
    if ($script:radios -and $script:radios.Count) { return [bool]$script:radios.ContainsKey('Bluetooth') }
    $class = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SYSTEM\CurrentControlSet\Control\Class\{e0cbf06c-cd8b-4647-bb8a-263b43f0f974}')
    if (-not $class) { return $false }
    try { foreach ($name in $class.GetSubKeyNames()) { if ($name -match '^\d{4}$') { return $true } } } finally { $class.Close() }
    $false
}

# FPS por eventos do Windows: precisa de admin ou do grupo "Usuários de log de desempenho" (scripts\fps-permissao.ps1)
function Test-FpsPermission {
    if ($script:fpsDenied -or -not ('Notch2.FpsMeter' -as [type])) { return $false }
    $me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
    $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -or $me.IsInRole([Security.Principal.SecurityIdentifier]'S-1-5-32-559')
}

# Placa Wi-Fi com a wlanapi respondendo (rede nova com senha)
function Test-WifiJoin {
    if (-not ('Notch2.Wifi.Wlan' -as [type])) { return $false }
    [bool][Notch2.Wifi.Wlan]::Description()
}

# Config do módulo Trabalho nesta máquina: trabalho\config.json e trabalho\adaptador.ps1 na pasta de dados (work.ps1)
function Test-WorkConfigured {
    if (-not $DATA) { return $false }
    [IO.File]::Exists((Join-Path $DATA 'trabalho\config.json')) -and [IO.File]::Exists((Join-Path $DATA 'trabalho\adaptador.ps1'))
}

# Celular: node achado e interface do celular buildada (ui\dist\phone); phone.ps1 define Test-PhoneAvailable
function Test-PhoneCapability { if (-not (Get-Command Test-PhoneAvailable -ErrorAction SilentlyContinue)) { return $false }; Test-PhoneAvailable }

# nome -> scriptblock que devolve $true/$false
$CAPABILITY_DETECTORS = [ordered]@{
    avell         = { [bool]$HAS_AVELL }
    gpu           = { if (Get-Command Test-GpuPresent -ErrorAction SilentlyContinue) { [bool](Test-GpuPresent) } else { [bool]$NVIDIA_SMI } }   # nvidia-smi ou nvml.dll válido (device.ps1)
    docker        = { Test-DockerInstalled }
    bluetooth     = { Test-BluetoothRadio }
    btPair        = { [bool](Get-Command Test-BluetoothPairAvailable -ErrorAction SilentlyContinue) -and [bool](Test-BluetoothPairAvailable) }   # parear aparelho novo: winmd do Windows presentes e a compilação sob demanda não falhou (bluetooth-pair.ps1)
    fps           = { Test-FpsPermission }
    claudeDesktop = { Test-ClaudeDesktopInstalled }
    taskbar       = { [bool]('Notch2.Taskbar.Bars' -as [type]) }
    dock          = { [bool]('Notch2.Dock.Identity' -as [type]) }
    appBar        = { [bool]('Notch2.Dock.AppBar' -as [type]) }
    dockTop       = { [bool]('Notch2.Dock.Identity' -as [type]) -and [bool]('Notch2.Dock.AppBar' -as [type]) }   # dock no topo da tela: precisa do dock e da reserva (AppBar)
    dockWindow    = { [bool](Get-Command Sync-DockWindow -ErrorAction SilentlyContinue) -and [bool]('Notch2.Native' -as [type]) }   # modo "Os dois": segunda janela WPF com WebView2 para o dock (dock-window.ps1); sem ela a opção some dos Ajustes
    dockThumbs    = { [bool]('Notch2.DockThumbs.Live' -as [type]) -and [Notch2.DockThumbs.Live]::CompositionOn() }   # miniaturas ao vivo das janelas na prévia do dock (DWM)
    dockBadges    = { Test-NotificationsAvailable }   # selo de notificações por app: tipo carregado, banco existe e o esquema confere (lê 2 tabelas, ~2 ms)
    notifList     = { Test-NotificationFeedAvailable }   # lista das notificações do Windows nos Avisos: precisa do selo (dockBadges) e das colunas Id, ArrivalTime e Payload da tabela (notification-feed.ps1)
    windowsView   = { Test-WindowsViewAvailable }   # visão de tarefas do notch (Win+Tab e botão do dock): lista de janelas e identidade dos apps compilados (windows-view.ps1)
    dockJump      = { [bool]('Notch2.JumpList.Reader' -as [type]) }   # "Recentes" no menu dos apps do dock (jump list; jumplist.cs): sem o tipo, a seção não aparece
    browserTabs   = { [bool]('Notch2.BrowserTabs.Reader' -as [type]) }   # abas do Opera GX na prévia do dock (browser-tabs.cs); chave ausente na interface = false (Linux não muda)
    startup       = { [bool]('Notch2.Background.Startup' -as [type]) }
    background    = { [bool]('Notch2.Background.Running' -as [type]) }
    gameMode      = { [bool]$SCRIPTS -and [IO.File]::Exists((Join-Path $SCRIPTS 'modo-jogo.ps1')) }
    quickSettings = { [bool]('Notch2.Quick.Airplane' -as [type]) -and [bool]('Notch2.Quick.Display' -as [type]) }   # fileira Avião, Hotspot e Projetar da aba Note (quick-settings.cs)
    wifiJoin      = { Test-WifiJoin }
    perMonitorDpi = { [bool]$PER_MONITOR_DPI }
    fileSearch    = { [bool]('Notch2.Files.Search' -as [type]) }   # busca de arquivos (prefixo "/" da aba Apps): o file-search.cs compilou; com o serviço Windows Search parado a própria busca responde "unavailable"
    winKey        = { [bool]('Notch2.WinKey.Hook' -as [type]) }
    micKey        = { [bool]('Notch2.MicKey.Hotkey' -as [type]) -and [bool]('Notch2.Sound.Devices' -as [type]) }   # mudo do microfone: atalho (mic-key.cs) e leitura do mudo (audio.cs); sem eles somem o atalho, o chip "Mudo" e o comando do launcher
    askKeys       = { [bool]('Notch2.MicKey.Hotkey' -as [type]) -and [bool]('Notch2.MicKey.Spec' -as [type]) -and [bool](('Notch2.MicKey.Spec' -as [type]).GetField('AskAllow')) }   # atalhos do cartão do Claude: Ctrl+Alt+Enter e Ctrl+Alt+Backspace (ask-keys.ps1 sobre o mic-key.cs)
    keyOsd        = { [bool]('Notch2.KeyOsd.Hook' -as [type]) }   # aviso próprio das teclas de volume (osd-keys.cs); sem o tipo, a opção some dos Ajustes
    volumeStep    = { [bool]('Notch2.Audio' -as [type]) }   # roda do mouse no volume (Invoke-VolumeStep, device.ps1)
    tray          = { [bool]('Notch2.Tray.Registry' -as [type]) }
    trayMenu      = { [bool]('Notch2.TraySpy.Spy' -as [type]) -and [Notch2.TraySpy.Spy]::Running -and [Notch2.TraySpy.Spy]::IsOnTop() }   # espiã da bandeja ligada e é a primeira Shell_TrayWnd (menu do app e Fechar na bandeja); muda ao ligar/desligar o ajuste (tray.ps1 refaz)
    drives        = { [bool]('Notch2.SysIcons.Drives' -as [type]) }   # ejetar unidades removíveis com segurança (system-icons.cs)
    privacyUse    = { [bool]('Notch2.SysIcons.ConsentWatch' -as [type]) }   # chip de microfone/câmera em uso (system-icons.cs)
    appActions    = { [bool]('Notch2.AppActions' -as [type]) }   # botão direito nos apps: abrir como administrador, local do arquivo e desinstalar (app-actions.cs); chave ausente na interface = false
    aiChat        = { [bool](Find-ClaudeCli) }   # claude.exe nativo achado (chat.ps1); sem rodar nada
    work          = { Test-WorkConfigured }      # config do módulo Trabalho nesta máquina
    phone         = { Test-PhoneCapability }   # Conexões › Celular: node e dist\phone (a ponte e o Tailscale são vistos pela própria tela)
    tailscale     = { [bool](Get-Command Test-TailscaleAvailable -ErrorAction SilentlyContinue) -and [bool](Test-TailscaleAvailable) }   # chave do Tailscale (Configurações rápidas e Ajustes › Celular): tailscale.exe no PATH ou na pasta padrão (tailscale.ps1); sem ele a chave não aparece
    vpn           = { $true }   # lista de VPNs (vpn.ps1): no Windows é fixo, porque a leitura é só NetworkInterface (não há tipo C# para carregar); sem cliente de VPN na máquina a lista vem vazia (a pílula da aba Note não aparece)
    printer       = { [bool]('Notch2.Printer.Http' -as [type]) }   # HTTP do OctoPrint compilado (não depende do octoprint.json: sem o arquivo a tela mostra "Configurar")
    shortcuts     = { [bool](Get-Command Test-ShortcutsAvailable -ErrorAction SilentlyContinue) }   # atalhos do celular (shortcuts.ps1): Ajustes › Atalhos
    powerCountdown = { [bool](Get-Command Start-RemotePower -ErrorAction SilentlyContinue) }   # Reiniciar, Desligar e Sair com contagem de 10 s no próprio notch (powerAsk/powerNow, remote.ps1); sem ela a interface volta aos dois cliques e manda launch
    hibernate     = { [bool](Get-Command Test-PowerHibernate -ErrorAction SilentlyContinue) -and [bool](Test-PowerHibernate) }   # Hibernar no menu de energia: S4 e arquivo de hibernação (GetPwrCapabilities, device.ps1)
    wallpaper     = { [bool]('Notch2.Wallpaper.Source' -as [type]) -and [bool](Get-Command Update-Wallpaper -ErrorAction SilentlyContinue) }   # vidro fosco: o wallpaper.cs compilou e o módulo carregou; sem eles o ajuste Vidro some (chave ausente na interface = false)
    screenshots   = { [bool]('Notch2.Screenshots.Watch' -as [type]) -and [bool]('Notch2.Screenshots.Folder' -as [type]) -and [bool][Notch2.Screenshots.Folder]::Path() }   # print vira cartão: o screenshots.cs compilou e a pasta de prints do Windows é local (screenshots.ps1); sem ela o ajuste some (chave ausente na interface = false)
    api           = { [bool](Get-Command Test-ApiAvailable -ErrorAction SilentlyContinue) -and (Test-ApiAvailable) }   # API local: api.ps1 carregou e a pasta api\ é segura (vigia de pé); sem a capacidade some a chave em Ajustes › Sobre
    # Perfis (as três: chave ausente na interface = false)
    profiles      = { [bool](Get-Command Switch-NotchProfile -ErrorAction SilentlyContinue) }   # guardar e trocar conjuntos de ajustes (profiles.ps1)
    profilesAuto  = { [bool]$PROFILE_AUTO_READY }        # trocar de perfil sozinho (profiles-auto.ps1)
    settingsTransfer = { [bool]$SETTINGS_TRANSFER_READY }   # levar os ajustes para outro PC num arquivo (settings-transfer.ps1)
    virtualDesktops = { [bool](Get-Command Test-VirtualDesktopsAvailable -ErrorAction SilentlyContinue) -and [bool](Test-VirtualDesktopsAvailable) }   # áreas de trabalho virtuais (virtual-desktops.ps1): o tipo de teclado com StepDesktop, o vigia de registro e a chave; chave ausente na interface = false
    notes         = { [bool]$NOTES_READY }   # notas rápidas (notes.ps1): tela Notas e "> nota ..." na busca; chave ausente na interface = false
    tasks         = { [bool]$TASKS_READY }   # lista de hoje (tasks.ps1): tela Hoje, "> tarefa ..." na busca e contador no cartão; chave ausente na interface = false
}

# Módulo (chave em português do config) -> capacidade de que ele depende; módulo sem entrada não depende de nada (modules.ps1)
$MODULE_CAPABILITY = @{ desktop = 'claudeDesktop'; docker = 'docker'; ia = 'aiChat'; trabalho = 'work'; impressora = 'printer' }

$script:capsCache = @{}   # nome -> resultado já detectado

# Capacidade -> pacote (Ajustes › Geral, "pacotes" do config.json) que a segura: pacote desligado = capacidade falsa.
# Tela cheia, sono em jogo, pausa da captura com anti-cheat e processos protegidos não dependem de pacote nenhum
$PACK_CAPABILITY = @{ gameMode = 'jogos'; fps = 'jogos'; docker = 'trabalho'; work = 'trabalho'; vpn = 'trabalho' }

# O pacote está ligado? (sem ajustes lidos ainda = ligado)
function Test-PackOn([string]$key) {
    $s = $script:notchSettings
    if (-not $s -or -not $s.pacotes -or -not $s.pacotes.Contains($key)) { return $true }
    [bool]$s.pacotes[$key]
}

# A capacidade está falsa só porque o pacote dela está desligado, e a máquina tem o recurso? (settings-transfer.ps1 não diz "não existe neste PC")
function Test-PackHides([string]$name) {
    $pack = $PACK_CAPABILITY[$name]
    if (-not $pack -or (Test-PackOn $pack)) { return $false }
    $value = Get-DetectedCapability $name
    $null -eq $value -or $value
}

# Resultado de um detector, com o pacote desligado valendo falso; $null = o detector deu erro. -Detectors troca os padrões (testes; sem cache)
function Get-OneCapability([string]$name, [hashtable]$Detectors = @{}) {
    $pack = $PACK_CAPABILITY[$name]
    if ($pack -and -not (Test-PackOn $pack)) { return $false }   # antes do cache, sem gravar nele: religar devolve na hora o que já foi detectado
    Get-DetectedCapability $name $Detectors
}

# O que o detector achou nesta máquina, sem olhar pacote (detecta na primeira vez)
function Get-DetectedCapability([string]$name, [hashtable]$Detectors = @{}) {
    $custom = $Detectors.Count -gt 0
    if (-not $custom -and $script:capsCache.ContainsKey($name)) { return $script:capsCache[$name] }
    $detector = if ($Detectors.ContainsKey($name)) { $Detectors[$name] } else { $CAPABILITY_DETECTORS[$name] }
    $result = $null
    try { $result = [bool](& $detector) } catch { Write-NotchLog "Capacidade ($name): $_" }
    if (-not $custom) { $script:capsCache[$name] = $result }
    $result
}

# Roda todos os detectores e devolve @{ nome = $true/$false } (só os que responderam)
function Get-HostCapabilities([hashtable]$Detectors = @{}) {
    $caps = [ordered]@{}
    foreach ($name in $CAPABILITY_DETECTORS.Keys) {
        $value = Get-OneCapability $name $Detectors
        if ($null -ne $value) { $caps[$name] = $value }
    }
    $caps
}

# Esta capacidade existe? (sem resposta do detector = sim)
function Test-Capability([string]$name) {
    $value = Get-OneCapability $name
    $null -eq $value -or $value
}

# Manda a mensagem capabilities (chamada no ready)
function Send-Capabilities {
    Send-ToUi @{ type = 'capabilities'; platform = 'windows'; shell = 'wpf-webview2'; hostVersion = $VERSION; caps = (Get-HostCapabilities) }
}
