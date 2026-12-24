# ---------- MONITORES ----------
# O notch pode ficar em qualquer tela. A posição é salva por tela (config.json, seção notch):
#   tela  = chave da tela escolhida (sem ela: a principal)
#   telas = { chave: { x, y, flutuante } } posição em fração da tela; sem a chave = centralizado no topo
#   posicao = cópia da posição da tela atual (o resto do host lê daqui)
# Tela escolhida desconectada: o notch vai para a principal (no lugar salvo dela) e volta quando a tela reconecta
# (trocar as telas reinicia o host, ver StateWatch.DisplayKey).
# Escala: o host é "Per-Monitor V2" (notch2.ps1). Cada tela tem o próprio espaço de DIPs (pixels / escala dela);
# as contas de posição são sempre dentro da tela atual e viram pixels pela escala dela.
# Tela cheia: o notch só some se o app em tela cheia está na tela dele (em "Os dois", o dock some e volta junto).
# Usa: $script:notchSettings, $script:hwnd, $script:dragging, $script:fullscreen, Save-NoteConfigSection, Test-DockBoth (placement.ps1), Set-DockWindowShown (dock-window.ps1),
#      Restore-NotchPlace, Send-Placement (placement.ps1), Send-ToUi (window.ps1), Write-NotchLog (notch2.ps1)
if ($script:csBundled -notcontains 'monitors.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'monitors.cs'))) } catch { Write-NotchLog "Monitores (compilar): $_" } }
$SCREEN_FS_CHECK_MS = 1000   # com algum app em tela cheia, confere a cada isso se ele está na tela do notch

$script:monitors      = @()    # telas em DIPs (Get-NotchMonitors)
$script:monitor       = $null  # tela onde o notch está agora
$script:screensSent   = ''
$script:notchFsHidden = $false # notch escondido por tela cheia na tela dele

# Nome mostrado: tela do note, nome do monitor (EDID) ou "Tela N"; nomes repetidos ganham o número
function Get-MonitorLabel($m, [int]$index, $all) {
    $label = if ($m.Internal) { 'Tela do note' } elseif ($m.Name) { [string]$m.Name } else { "Tela $index" }
    $same = @($all | Where-Object { $_.Name -eq $m.Name -and $_.Internal -eq $m.Internal })
    if ($same.Count -gt 1) { $label = "$label ($index)" }
    $label
}

# Telas em DIPs de cada uma (left/top/width/height da tela, bottom = base da área útil, scale = DPI/96), da esquerda para a direita
# Sem o C#: só a principal, pelo WPF
function Get-NotchMonitors {
    try {
        $list = @([Notch2.Monitors.Displays]::List())
        $out = @()
        for ($i = 0; $i -lt $list.Count; $i++) {
            $m = $list[$i]
            $k = $(if ($PER_MONITOR_DPI -and $m.Dpi -gt 0) { $m.Dpi / 96.0 } else { [Notch2.Monitors.Displays]::CoordScale() })
            # Espaço que o próprio dock reserva na base (dock.ps1): o notch fica dentro dessa faixa, então a base conta como a da tela.
            # Só devolve o que a área útil já perdeu (logo depois de reservar, ela ainda pode não ter encolhido)
            # Reserva no topo não conta: o top da tela já é o físico e o notch fica dentro da faixa reservada
            $dockPx = $(if ($script:dockReserve -and $script:dockReserve.edge -ne 'top' -and $script:dockReserve.handle -eq [long]$m.Handle) { [math]::Min([int]$script:dockReserve.px, [math]::Max(0, [int]($m.Bottom - $m.WorkBottom))) } else { 0 })
            # Os dois: a faixa reservada é do dock (dockBottom), não volta para o notch (bottom): o notch solto embaixo para acima dela
            $notchPx = $(if (Test-DockBoth) { 0 } else { $dockPx })
            $out += @{
                key = [string]$m.Key; handle = [long]$m.Handle; name = (Get-MonitorLabel $m ($i + 1) $list)
                primary = [bool]$m.Primary; internal = [bool]$m.Internal; dpi = [int]$m.Dpi
                left = $m.Left / $k; top = $m.Top / $k; width = ($m.Right - $m.Left) / $k; height = ($m.Bottom - $m.Top) / $k
                bottom = ($m.WorkBottom + $notchPx) / $k; dockBottom = ($m.WorkBottom + $dockPx) / $k; scale = $k
            }
        }
        if ($out.Count) { return $out }
    } catch { Write-NotchLog "Monitores (listar): $_" }
    @{
        key = 'principal'; handle = [long]0; name = 'Tela principal'; primary = $true; internal = $false; dpi = 96
        left = 0.0; top = 0.0; width = [System.Windows.SystemParameters]::PrimaryScreenWidth
        height = [System.Windows.SystemParameters]::PrimaryScreenHeight; bottom = [System.Windows.SystemParameters]::WorkArea.Bottom
        dockBottom = [System.Windows.SystemParameters]::WorkArea.Bottom
        scale = $script:scale
    }
}

# Posição válida do config (x e y de 0 a 1) ou $null
function ConvertTo-ScreenPlace($p) {
    if ($p -and $p.x -is [ValueType] -and $p.y -is [ValueType] -and [double]$p.x -ge 0 -and [double]$p.x -le 1 -and [double]$p.y -ge 0 -and [double]$p.y -le 1) {
        return [ordered]@{ x = [double]$p.x; y = [double]$p.y; flutuante = [bool]$p.flutuante }
    }
    $null
}

# Lê "tela" e "telas" do config para os ajustes $s (config antigo, só com "posicao": vira a posição da principal)
function Add-NotchScreens($s, $cfg) {
    $places = [ordered]@{}
    if ($cfg.telas) {
        foreach ($p in $cfg.telas.PSObject.Properties) {
            $v = ConvertTo-ScreenPlace $p.Value
            if ($v) { $places[[string]$p.Name] = $v }
        }
    } elseif ($s.posicao) {
        $all = @(Get-NotchMonitors)
        $primary = $all | Where-Object { $_.primary } | Select-Object -First 1
        if ($primary) { $places[$primary.key] = $s.posicao }
    }
    $s.telas = $places
    if ($cfg.tela -is [string] -and $cfg.tela) { $s.tela = [string]$cfg.tela }
}

# Muda a tela atual; trocou de tela: a posição passa a ser a salva da nova
function Set-ActiveMonitor($m) {
    $changed = -not $script:monitor -or $script:monitor.key -ne $m.key
    $script:monitor = $m
    if ($changed) {
        $p = $null
        if ($script:notchSettings.telas) { $p = $script:notchSettings.telas[$m.key] }
        if ($p) { $script:notchSettings.posicao = $p } else { $script:notchSettings.Remove('posicao') }
    }
    Send-Screens
}

# Relê as telas e escolhe a do notch: arrastando = a atual; senão a escolhida ou, se não existe, a principal
function Update-NotchMonitors {
    $script:monitors = @(Get-NotchMonitors)
    $want = if ($script:dragging -and $script:monitor) { $script:monitor.key } else { [string]$script:notchSettings.tela }
    $m = $script:monitors | Where-Object { $_.key -eq $want } | Select-Object -First 1
    if (-not $m) { $m = $script:monitors | Where-Object { $_.primary } | Select-Object -First 1 }
    if (-not $m) { $m = $script:monitors[0] }
    Set-ActiveMonitor $m
}

function Get-ActiveMonitor {
    if (-not $script:monitor) { Update-NotchMonitors }
    $script:monitor
}

# Arrastando: o notch passa para a tela onde está o cursor (x, y em pixels do processo)
function Select-MonitorAt([int]$x, [int]$y) {
    try {
        $h = [Notch2.Monitors.Displays]::At($x, $y)
        if ($script:monitor -and $h -eq $script:monitor.handle) { return }
        $m = $script:monitors | Where-Object { $_.handle -eq $h } | Select-Object -First 1
        if (-not $m) { $script:monitors = @(Get-NotchMonitors); $m = $script:monitors | Where-Object { $_.handle -eq $h } | Select-Object -First 1 }
        if ($m) { Set-ActiveMonitor $m }
    } catch { Write-NotchLog "Monitores (cursor): $_" }
}

# Grava a seção notch com a posição da tela atual em "telas"; -Here também escolhe esta tela
# (sem -Here, a escolha fica: notch na principal porque a outra desconectou volta para ela quando reconectar)
# -Extra: outras seções do config.json para gravar junto, na mesma gravação (os perfis, profiles.ps1)
function Save-NotchSection([switch]$Here, [System.Collections.IDictionary]$Extra = $null) {
    $m = $script:monitor
    if ($m) {
        if (-not $script:notchSettings.telas) { $script:notchSettings.telas = [ordered]@{} }
        $p = $script:notchSettings.posicao
        if ($p) { $script:notchSettings.telas[$m.key] = $p } else { $script:notchSettings.telas.Remove($m.key) }
        if ($Here) { $script:notchSettings.tela = $m.key }
    }
    # O dock de "Os dois" não abriu (dock-window.ps1): a volta para Notch vale só na memória, o arquivo continua com a escolha dele
    $keepBoth = $script:dockFellBack -and $script:notchSettings.modo -eq 'notch'
    try {
        if ($keepBoth) { $script:notchSettings.modo = 'ambos' }
        if ($Extra) {
            $sections = [ordered]@{ notch = $script:notchSettings }
            foreach ($name in $Extra.Keys) { $sections[$name] = $Extra[$name] }
            Save-NoteConfigSections $sections
        } else { Save-NoteConfigSection 'notch' $script:notchSettings }
    } finally { if ($keepBoth) { $script:notchSettings.modo = 'notch' } }
}

# Menu "Outra tela": vai para a tela da chave (sem chave: a próxima da lista), no lugar salvo dela
function Move-NotchToScreen([string]$key) {
    if ($script:dragging) { return }
    $script:monitors = @(Get-NotchMonitors)
    $list = @($script:monitors)
    if ($list.Count -lt 2) { return }
    $target = $null
    if ($key) { $target = $list | Where-Object { $_.key -eq $key } | Select-Object -First 1 }
    else {
        $i = 0
        for ($j = 0; $j -lt $list.Count; $j++) { if ($script:monitor -and $list[$j].key -eq $script:monitor.key) { $i = $j } }
        $target = $list[($i + 1) % $list.Count]
    }
    if (-not $target) { return }
    Set-ActiveMonitor $target
    Save-NotchSection -Here
    Restore-NotchPlace
    Send-Placement -Force
    Write-NotchLog "Notch movido para a tela $($target.name) ($($target.key))"
}

# Conta para a interface as telas, a atual e a próxima (só quando muda)
function Send-Screens([switch]$Force) {
    $list = @($script:monitors)
    $m = $script:monitor
    if (-not $m) { return }
    $i = 0
    for ($j = 0; $j -lt $list.Count; $j++) { if ($list[$j].key -eq $m.key) { $i = $j } }
    $next = if ($list.Count -gt 1) { $list[($i + 1) % $list.Count] } else { $null }
    $screens = @($list | ForEach-Object { @{ key = $_.key; name = $_.name; current = ($_.key -eq $m.key); scale = [int][math]::Round($_.dpi * 100 / 96) } })
    $msg = @{ type = 'screens'; screens = $screens; next = $(if ($next) { $next.key } else { $null }) }
    $sig = (($screens | ForEach-Object { "$($_.key)=$($_.name)=$($_.current)=$($_.scale)" }) -join '|')
    if ($Force -or $sig -ne $script:screensSent) { $script:screensSent = $sig; Send-ToUi $msg }
}

# Tela cheia: StateWatch diz se há app em tela cheia; aqui decide se é na tela do notch
# Enquanto houver, confere de novo a cada 1 s (o foco pode passar de uma tela para a outra sem o estado mudar)
$screenFsTimer = New-Object System.Windows.Threading.DispatcherTimer
$screenFsTimer.Interval = [TimeSpan]::FromMilliseconds($SCREEN_FS_CHECK_MS)
$screenFsTimer.Add_Tick({ Update-FullscreenHide })

function Test-FullscreenHere {
    try { [Notch2.Monitors.Displays]::ForegroundCovers($script:hwnd) } catch { $true }
}

function Update-FullscreenHide {
    if ($script:fullscreen) { if (-not $screenFsTimer.IsEnabled) { $screenFsTimer.Start() } } else { $screenFsTimer.Stop() }
    $hide = [bool]($script:fullscreen -and (Test-FullscreenHere))
    if ($hide -eq $script:notchFsHidden) { return }
    $script:notchFsHidden = $hide
    if ($hide) {
        Send-ToUi @{ type = 'pointer'; inside = $false }       # recolhe o painel se estiver aberto
        Enter-UiHidden ((Get-CurrentSleep $true).level -eq 'deep')   # sono (sleep.ps1): WebView2 escondido e, se for jogo, suspenso
        [void][Notch2.Native]::ShowWindow($script:hwnd, 0)    # 0 = esconde
        Set-DockWindowShown $false                             # os dois: somem juntos (dock-window.ps1)
    } else {
        $woke = Exit-UiHidden                                  # sono: WebView2 de volta antes de a janela aparecer
        [void][Notch2.Native]::ShowWindow($script:hwnd, 4)    # 4 = mostra sem roubar o foco
        Set-DockWindowShown $true                              # ... e voltam juntos
        if ($woke) { Start-UiWake }                            # manda o wake e cobra o awake
    }
    Write-NotchLog "Tela cheia na tela do notch: $hide"
    Update-NotchSleep                                          # timers pausados ou espaçados pelo nível novo (sleep.ps1)
}
