# ---------- DOCK ----------
# O notch fechado como barra de tarefas: apps fixados e abertos (janelas do mesmo app agrupadas), status do sistema
# e reserva de espaço na base (ou no topo, com dock.borda = 'topo') da tela: as janelas maximizadas passam a parar longe do dock.
# - Janelas: o shell avisa quando uma janela abre, fecha, ganha foco, muda de título ou pisca (dock.cs, ShellEvents);
#   o aviso espera 250 ms para juntar rajadas e só então lê a lista. Sem consulta periódica. Aviso que não muda nada
#   (título igual, janela que já está piscando, piscar causado pelo próprio notch) nem chega a ler a lista.
# - Índices do Iniciar e fixados ficam guardados: só refaz quando a lista do Iniciar, os alvos ou o apps.json mudam.
# - Foco: Notch2.Native.FocusWindow (native.cs, o mesmo do resto do notch) traz a janela sem fazer ela piscar (o piscar mostra a barra do Windows escondida).
# - Status: rede só relida quando o Windows avisa que mudou (NetWatch) ou a cada $DOCK_NET_MAX_S; volume e bateria a cada 5 s.
# - Só observa com o dock visível (a interface manda dockWatch); fechado ou no Dock · Neko em repouso, não gasta.
# - Atenção: no Modo Dock com a barra do Windows escondida, o aviso do shell fica ligado mesmo com o dock fora da tela (sem ler a
#   lista). Um app que pisca faz a barra do Windows subir (o aviso do shell chega junto com a subida: não dá para evitar) e a
#   interface recebe dockAttention: ponto âmbar no ícone e, no Dock · Neko, o dock aparece até o app ganhar foco ou fechar.
# - Reserva (AppBar): no Modo Dock, com "Reservar espaço" da variante em uso (Completo e Neko lembram cada um); com a barra do Windows visível, fica acima dela.
# Mensagens da interface: dockWatch | dockClick | dockLaunch | dockWindow | dockPin | dockPinMove
# Mensagens para a interface: dock (apps, foreground) | dockStatus (rede, volume, bateria) | dockAttention (window, on)
# Usa: Test-SurfaceItemOn (settings.ps1), $DATA, $win, $DOCK_EDGE_GAP, $DOCK_TOP_GAP, $DOCK_PILL_H, Send-ToUi, Write-NotchLog, Set-KeyboardMode, Test-DockMode, Restore-NotchPlace, $script:taskbarOn (taskbar.ps1),
#      $script:notchSettings, $script:monitor, $script:zoomFactor, e do bloco APPS: $script:startApps, $script:startAppIds, $script:startAppsAt, $APPS_FILE,
#      Update-StartApps, Get-PinnedApps, Get-AppIconKey, Get-ExeName, Invoke-AppsAction, Get-NetLinks, [Notch2.Native], [Notch2.Audio], [Notch2.Sys]
if ($script:csBundled -notcontains 'dock.cs') { try { Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'dock.cs'))) } catch { Write-NotchLog "Dock (compilar): $_" } }

$APPS_MAX_PINNED     = 24     # o dock comporta mais fixados que a aba Apps (sobrescreve o valor do bloco APPS)
$DOCK_DEBOUNCE_MS    = 250    # espera depois do último aviso do shell antes de ler as janelas
$DOCK_STATUS_S       = 5      # status do sistema (rede, volume, bateria) a cada isso, só com o dock visível
$DOCK_RESERVE_S      = 2      # confere a reserva de espaço a cada isso (só compara uma assinatura; mexe no Windows só se mudou)
$DOCK_RESERVE_EXTRA  = 4      # px de CSS a mais na reserva (folga abaixo e acima do notch)
$DOCK_PLACE_MS       = 800    # depois de reservar, espera a área útil mudar antes de reposicionar o notch
$DOCK_START_MIN      = 60     # minutos que a lista do Iniciar vale para o dock antes de ler de novo
$DOCK_NET_MAX_S      = 30     # relê a rede no máximo a cada isso, mesmo sem aviso de mudança
$DOCK_OWN_FLASH_MS   = 1500   # piscar de uma janela que o notch acabou de trazer para a frente é do próprio notch: não marca
$DOCK_ACTIONS        = 'focus', 'minimize', 'close'

$script:dockOn         = $false   # dock visível: observando as janelas
$script:dockEvents     = $null    # Notch2.Dock.ShellEvents
$script:dockApps       = @()      # última lista mandada (DockApp)
$script:dockIndex      = @{}      # chave do app -> @{ startId } (só o host sabe; não vai para a interface)
$script:dockWindowIds  = @{}      # id das janelas da última lista (só elas recebem ação)
$script:dockSig        = ''
$script:dockOrder      = @()      # chaves dos abertos não fixados, na ordem em que apareceram
$script:dockFlash      = @{}      # janela -> $true enquanto pisca
$script:dockAttention  = @{}      # janela -> $true: pediu atenção (piscou) com a barra escondida
$script:dockAumids     = @{}      # janela -> AUMID (lido uma vez por janela)
$script:dockTargets    = @{}      # id do app do Iniciar -> @{ exe; aumid }
$script:dockTargetsTask = $null   # leitura dos alvos em segundo plano
$script:dockTargetsReady = $false # já leu os alvos pelo menos uma vez
$script:dockStartTried = [datetime]::MinValue
$script:dockStatusSig  = ''
$script:dockBar        = $null    # Notch2.Dock.AppBar
$script:dockReserve    = $null    # @{ handle; px; edge } do que está reservado agora (edge = 'top' | 'bottom'; o monitors.ps1 devolve a faixa da base à tela)
$script:dockReserveSig = ''
$script:dockTitles     = @{}      # id da janela -> título da última lista (aviso de título igual não relê nada)
$script:dockIdxCache   = $null    # @{ key; idx } do New-DockStartIndex
$script:dockPinCache   = $null    # @{ key; pins } do Get-DockPinned
$script:dockTargetsFor = $null    # startAppsAt da lista do Iniciar cujos alvos já foram lidos
$script:dockNet        = $null    # rede do status (cable | wifi | none) e quando foi lida
$script:dockNetAt      = [datetime]::MinValue

# ---------- Identidade e agrupamento (funções puras: recebem os dados e devolvem o resultado) ----------

# Janela do ApplicationFrameHost: o app da Store roda dentro dele e só o AUMID diz qual é
function Test-DockFrameHost([string]$exe) { [bool]($exe -match '(^|\\)applicationframehost\.exe$') }

# AUMID de um app do Iniciar: o da propriedade ou, para app da Store, o próprio id (que é o AUMID)
function Get-DockStartAumid([string]$id, $target) {
    if ($target -and $target.aumid) { return [string]$target.aumid }
    if ($id -notmatch '[\\/{}]') { return $id }
    ''
}

# Chave estável de um app do Iniciar: o .exe (apps comuns) ou o AUMID (apps da Store, sem .exe)
function Get-DockPinKey($pin) {
    if ($pin.exe -and -not (Test-DockFrameHost $pin.exe)) { return "exe:$($pin.exe)" }
    if ($pin.aumid) { return "aumid:$($pin.aumid)" }
    "aumid:$($pin.id)"
}

# Família do pacote de um .exe da Store (pasta WindowsApps\<Nome>_<versão>_<arq>__<editor>) ou $null
# Apps empacotados (ex.: Claude) podem não dar AUMID à janela: o app do Iniciar é achado pelo prefixo "<família>!" do AUMID
function Get-DockPackageFamily([string]$exe) {
    if ($exe -match '\\windowsapps\\([^\\_]+)_[^\\]*__([^\\]+)\\') { return ("{0}_{1}!" -f $Matches[1], $Matches[2]).ToLowerInvariant() }
    $null
}

# Fixado de uma janela: pelo AUMID, pelo .exe (o ApplicationFrameHost nunca casa pelo .exe), pelo .exe do pai ou pelo pacote
function Select-DockPin($w, $pins) {
    if ($w.aumid) { foreach ($p in $pins) { if ($p.aumid -and $p.aumid -ieq $w.aumid) { return $p } } }
    if ($w.exe -and -not (Test-DockFrameHost $w.exe)) { foreach ($p in $pins) { if ($p.exe -and $p.exe -eq $w.exe) { return $p } } }
    # Jogo da Steam fixado pelo atalho steam://: casa pelo título da janela (o .exe do jogo não é o da Steam)
    if ($w.title) { foreach ($p in $pins) { if ($p.id -like 'steam://*' -and $p.name -ieq $w.title) { return $p } } }
    # Só processo auxiliar (steamwebhelper.exe) entra no app do pai: um jogo aberto pela Steam não vira janela da Steam
    if ($w.parentExe -and $w.exe -match 'helper[^\\]*$') { foreach ($p in $pins) { if ($p.exe -and $p.exe -eq $w.parentExe) { return $p } } }
    $fam = Get-DockPackageFamily $w.exe
    if ($fam) { foreach ($p in $pins) { if ($p.aumid -and $p.aumid.ToLowerInvariant().StartsWith($fam)) { return $p } } }
    $null
}

# Índices do Iniciar para achar o app de uma janela que não está fixada: por AUMID e por .exe (e o inverso, id -> .exe/AUMID)
function New-DockStartIndex($startApps, $targets) {
    $byAumid = @{}; $byExe = @{}; $exeOf = @{}; $aumidOf = @{}
    foreach ($a in $startApps) {
        $t = $targets[$a.id]
        $aumid = Get-DockStartAumid $a.id $t
        $aumidOf[$a.id] = $aumid
        if ($t) { $exeOf[$a.id] = [string]$t.exe }
        if ($aumid -and -not $byAumid.ContainsKey($aumid.ToLowerInvariant())) { $byAumid[$aumid.ToLowerInvariant()] = $a.id }
        if ($t -and $t.exe -and -not $byExe.ContainsKey($t.exe)) { $byExe[$t.exe] = $a.id }
    }
    @{ byAumid = $byAumid; byExe = $byExe; exeOf = $exeOf; aumidOf = $aumidOf }
}

# App do Iniciar de uma janela (id) ou $null
function Find-DockStartId($w, $idx, $startApps) {
    if ($w.aumid -and $idx.byAumid.ContainsKey($w.aumid.ToLowerInvariant())) { return $idx.byAumid[$w.aumid.ToLowerInvariant()] }
    if ($w.exe -and -not (Test-DockFrameHost $w.exe) -and $idx.byExe.ContainsKey($w.exe)) { return $idx.byExe[$w.exe] }
    if ($w.parentExe -and $w.exe -match 'helper[^\\]*$' -and $idx.byExe.ContainsKey($w.parentExe)) { return $idx.byExe[$w.parentExe] }
    $fam = Get-DockPackageFamily $w.exe
    if ($fam) { foreach ($k in $idx.byAumid.Keys) { if ($k.StartsWith($fam)) { return $idx.byAumid[$k] } } }
    if (Test-DockFrameHost $w.exe) {
        # Sem AUMID: acha o app da Store pelo título da janela, como a aba Apps
        $match = $startApps | Where-Object { $w.title -eq $_.name -or $w.title.EndsWith("- $($_.name)") } | Sort-Object { $_.name.Length } -Descending | Select-Object -First 1
        if ($match) { return $match.id }
    }
    $null
}

# Monta a lista do dock.
#   $pins    fixados resolvidos: @{ id; name; exe; aumid; launchable }, na ordem do apps.json
#   $wins    janelas, a mais recente primeiro: @{ id; title; exe; path; aumid; minimized }
#   $order   chaves dos abertos não fixados na ordem em que apareceram
# Devolve @{ apps; order; index }: fixados primeiro; depois os abertos; janelas do mesmo app agrupadas
function ConvertTo-DockApps($pins, $wins, $idx, $startApps, $startNames, $order, $flash, [bool]$showOpen) {
    $groups = [ordered]@{}
    $index = @{}
    $pinKey = @{}     # id do fixado -> chave
    foreach ($p in $pins) {
        $key = Get-DockPinKey $p
        if ($groups.Contains($key)) { $key = "aumid:$($p.id)" }
        $pinKey[$p.id] = $key
        $groups[$key] = @{ key = $key; name = [string]$p.name; icon = (Get-AppIconKey "shell:AppsFolder\$($p.id)"); pinned = $true; pinId = [string]$p.id; launchable = [bool]$p.launchable; windows = @() }
        $index[$key] = @{ startId = [string]$p.id }
    }
    foreach ($w in $wins) {
        $pin = Select-DockPin $w $pins
        $key = $null
        if ($pin) { $key = $pinKey[$pin.id] }
        else {
            if (-not $showOpen) { continue }
            $startId = Find-DockStartId $w $idx $startApps
            if ($startId) {
                $t = @{ id = $startId; exe = $idx.exeOf[$startId]; aumid = $idx.aumidOf[$startId] }
                $key = Get-DockPinKey $t
                if (-not $groups.Contains($key)) {
                    $groups[$key] = @{ key = $key; name = [string]$startNames[$startId]; icon = (Get-AppIconKey "shell:AppsFolder\$startId"); pinned = $false; pinId = $null; launchable = $true; windows = @() }
                    $index[$key] = @{ startId = $startId }
                }
            } else {
                if ($w.aumid) { $key = "aumid:$($w.aumid)" }
                elseif ($w.exe -and -not (Test-DockFrameHost $w.exe)) { $key = "exe:$($w.exe)" }
                else { $key = "exe:$($w.exe)|$($w.id)" }
                if (-not $groups.Contains($key)) {
                    $name = $(if (Test-DockFrameHost $w.exe) { [string]$w.title } else { Get-ExeName $w.path })
                    if (-not $name) { $name = [string]$w.title }
                    $icon = $(if ($w.path -and -not (Test-DockFrameHost $w.exe)) { Get-AppIconKey $w.path } else { $null })
                    $groups[$key] = @{ key = $key; name = $name; icon = $icon; pinned = $false; pinId = $null; launchable = $false; windows = @() }
                    $index[$key] = @{ startId = $null }
                }
            }
        }
        $groups[$key].windows += @(@{ id = [string]$w.id; title = [string]$w.title; minimized = [bool]$w.minimized; flashing = [bool]$flash[$w.id] })
    }
    # Abertos não fixados: a ordem em que apareceram (os que fecharam saem da lista, os novos entram no fim)
    $open = @($groups.Keys | Where-Object { -not $groups[$_].pinned })
    $newOrder = @(@($order | Where-Object { $open -contains $_ }) + @($open | Where-Object { $order -notcontains $_ }))
    $apps = @(@($groups.Values | Where-Object { $_.pinned }) + @($newOrder | ForEach-Object { $groups[$_] }))
    @{ apps = $apps; order = $newOrder; index = $index }
}

# O que o clique no app faz, dados o app e a janela da frente: @{ action = launch | minimize | focus; id }
#   sem janela: abre; app na frente: minimiza (1 janela) ou passa para a próxima (ordem fixa pelo id, para alternar entre todas);
#   senão: traz a mais recente
function Get-DockClickPlan($app, [long]$foreground) {
    $wins = @($app.windows)
    if (-not $wins.Count) { return @{ action = 'launch'; id = $null } }
    $ids = @($wins | ForEach-Object { [long]$_.id } | Sort-Object)
    $at = [array]::IndexOf($ids, $foreground)
    if ($at -lt 0) { return @{ action = 'focus'; id = [string]$wins[0].id } }
    if ($ids.Count -eq 1) { return @{ action = 'minimize'; id = [string]$ids[0] } }
    @{ action = 'focus'; id = [string]$ids[($at + 1) % $ids.Count] }
}

# Altura reservada na base ou no topo, em pixels (0 = não reserva): no Modo Dock (e em 'ambos', onde há dock na tela), quando a variante em uso tem "Reservar espaço" ligado
# (dock.reservar no Completo, dock.reservarNeko no Neko), com a barra do Windows escondida ou não. A altura é a do dock nas duas
function Get-DockReservePx($settings, [bool]$dockMode, [double]$zoom, [double]$scale) {
    if (-not $settings -or -not $dockMode) { return 0 }
    # Os dois (modo 'ambos'): o dock é sempre o completo, na base; vale dock.reservar, sem olhar variante nem Modo fino (o fino afina só o notch)
    # Modo fino: em repouso só o Neko sentado (como no Dock · Neko), então vale a reserva do Neko
    $both = ($settings.modo -eq 'ambos')
    $nekoOnly = (-not $both -and ($settings.variante.dock -eq 'neko' -or $settings.fino -eq $true))
    # Esconder sozinho (só no dock completo): o dock desce e some, então não reserva espaço
    if (-not $nekoOnly -and $settings.dock.esconderSozinho -eq $true) { return 0 }
    $wanted = $(if ($nekoOnly) { $settings.dock.reservarNeko } else { $settings.dock.reservar })
    if (-not $wanted) { return 0 }
    # Folga até a borda: 6 px de CSS na base, nenhuma no topo (a barra fica colada)
    $gap = $(if ((Get-DockReserveEdge $settings) -eq 'top') { $DOCK_TOP_GAP } else { $DOCK_EDGE_GAP })
    [int][math]::Ceiling(($DOCK_PILL_H + $gap + $DOCK_RESERVE_EXTRA) * $zoom * $scale)
}

# Borda da tela onde o dock reserva espaço: 'top' (dock.borda = 'topo', fora do modo 'ambos') ou 'bottom' (qualquer outra coisa). Pura
function Get-DockReserveEdge($settings) {
    if ($settings -and $settings.modo -eq 'ambos') { return 'bottom' }   # os dois: o topo é do notch, o dock fica sempre na base (dock.borda conta como base, sem apagar a escolha)
    if ($settings -and $settings.dock -and $settings.dock.borda -ceq 'topo') { return 'top' }
    'bottom'
}

# Rede ativa a partir de Get-NetLinks: o cabo tem preferência (o Windows usa o de menor custo)
function Resolve-DockNet($links) {
    if ($links -and $links.cable -and $links.cable.connected) { return 'cable' }
    if ($links -and $links.wifi -and $links.wifi.connected) { return 'wifi' }
    'none'
}

# ---------- Leituras do Windows ----------

# Janelas visíveis do Alt+Tab, a mais recente primeiro, com .exe, AUMID e se está minimizada
# .exe do processo pai em minúsculas, para janelas de processos auxiliares (ex.: steamwebhelper.exe abre a janela da Steam)
# Pais do sistema (pasta do Windows, como o explorer) não contam: senão todo app aberto pelo Explorer cairia nele
$script:dockParents = @{}
function Get-DockParentExe([int]$procId) {
    $p = try { [string][Notch2.Dock.Identity]::ParentPath($procId) } catch { "" }
    if (-not $p -or $p.StartsWith($env:WINDIR, [StringComparison]::OrdinalIgnoreCase)) { return "" }
    $p.ToLowerInvariant()
}

function Get-DockWindowList {
    $list = try { @([Notch2.Apps.Windows]::List($PID)) } catch { @() }
    $alive = @{}
    $out = @(foreach ($w in $list) {
        $h = [long]$w.Handle
        $alive[$h] = $true
        if (-not $script:dockAumids.ContainsKey($h)) { $script:dockAumids[$h] = [Notch2.Dock.Identity]::WindowAumid($h) }
        if (-not $script:dockParents.ContainsKey($h)) { $script:dockParents[$h] = Get-DockParentExe ([int]$w.Pid) }
        @{ id = [string]$h; title = [string]$w.Title; exe = ([string]$w.Path).ToLowerInvariant(); path = [string]$w.Path; aumid = [string]$script:dockAumids[$h]; parentExe = [string]$script:dockParents[$h]; minimized = [Notch2.Dock.Identity]::IsMinimized($h) }
    })
    foreach ($h in @($script:dockAumids.Keys)) { if (-not $alive.ContainsKey($h)) { $script:dockAumids.Remove($h) } }
    foreach ($h in @($script:dockParents.Keys)) { if (-not $alive.ContainsKey($h)) { $script:dockParents.Remove($h) } }
    $out
}

# Lista do Iniciar para o dock: lê uma vez e de novo depois de uma hora (a leitura leva ~0,3 s)
function Update-DockStartApps {
    $stale = ((Get-Date) - $script:startAppsAt).TotalMinutes -gt $DOCK_START_MIN
    if ($script:startApps.Count -and -not $stale) { return }
    if (((Get-Date) - $script:dockStartTried).TotalSeconds -lt 60) { return }   # falhou há pouco: não insiste
    $script:dockStartTried = Get-Date
    Update-StartApps -Force
}

# Alvos (.exe e AUMID) dos apps do Iniciar que ainda não foram lidos: numa thread de fundo, o resultado entra pelo $dockTargetsPoll
# Só procura o que falta quando a lista do Iniciar mudou (comparar ~200 apps a cada leitura das janelas custa caro)
function Start-DockTargetsRead {
    if ($script:dockTargetsTask -or $script:dockTargetsFor -eq $script:startAppsAt) { return }
    $missing = @(foreach ($a in $script:startApps) { if (-not $script:dockTargets.ContainsKey($a.id)) { $a.id } })
    if (-not $missing.Count) { $script:dockTargetsReady = $true; $script:dockTargetsFor = $script:startAppsAt; return }
    try {
        $script:dockTargetsTask = [Notch2.Dock.Identity]::StartAppTargetsAsync([string[]]$missing)
        $script:dockTargetsIds = $missing
        $script:dockTargetsAt = $script:startAppsAt
        $dockTargetsPoll.Start()
    } catch { Write-NotchLog "Dock (alvos): $_"; $script:dockTargetsReady = $true; $script:dockTargetsFor = $script:startAppsAt }
}

# Fixados de apps.json com o alvo de cada um (.exe e AUMID). Guardado até o apps.json, a lista do Iniciar ou os alvos mudarem
function Get-DockPinned {
    $stamp = try { [IO.File]::GetLastWriteTimeUtc($APPS_FILE).Ticks } catch { 0 }
    $key = "$stamp|$($script:startAppsAt.Ticks)|$($script:dockTargets.Count)"
    if ($script:dockPinCache -and $script:dockPinCache.key -eq $key) { return $script:dockPinCache.pins }
    $pins = @(foreach ($p in (Get-PinnedApps)) {
        $id = [string]$p.id
        $t = $script:dockTargets[$id]
        @{ id = $id; name = [string]$p.name; exe = $(if ($t) { [string]$t.exe } else { '' }); aumid = (Get-DockStartAumid $id $t); launchable = $script:startAppIds.ContainsKey($id) }
    })
    $script:dockPinCache = @{ key = $key; pins = $pins }
    $pins
}

# Índices do Iniciar (New-DockStartIndex), guardados até a lista do Iniciar ou os alvos mudarem (montar leva ~70 ms)
function Get-DockStartIndex {
    $key = "$($script:startAppsAt.Ticks)|$($script:dockTargets.Count)"
    if ($script:dockIdxCache -and $script:dockIdxCache.key -eq $key) { return $script:dockIdxCache.idx }
    $idx = New-DockStartIndex $script:startApps $script:dockTargets
    $script:dockIdxCache = @{ key = $key; idx = $idx }
    $idx
}

# Lê as janelas e manda a lista ao notch (só quando muda)
function Update-Dock([switch]$Force) {
    if (-not $script:dockOn -and -not $Force) { return }
    if (-not ('Notch2.Dock.Identity' -as [type])) { return }   # dock.cs não compilou: o dock fica parado
    try {
        Update-DockStartApps
        Start-DockTargetsRead
        if (-not $script:dockTargetsReady) { return }   # os alvos chegam em instantes e chamam de novo
        $pins = @(Get-DockPinned)
        $wins = @(Get-DockWindowList)
        $idx = Get-DockStartIndex
        $flash = @{}
        foreach ($k in $script:dockFlash.Keys) { $flash[[string]$k] = $true }
        foreach ($k in $script:dockAttention.Keys) { $flash[[string]$k] = $true }   # ponto âmbar também depois de o dock sair e voltar
        $r = ConvertTo-DockApps $pins $wins $idx $script:startApps $script:startAppIds $script:dockOrder $flash ([bool]$script:notchSettings.dock.abertos)
        $script:dockOrder = @($r.order)
        $script:dockIndex = $r.index
        $script:dockWindowIds = @{}
        $script:dockTitles = @{}
        foreach ($w in $wins) { $script:dockTitles[[long]$w.id] = [string]$w.title }
        foreach ($app in $r.apps) { foreach ($w in $app.windows) { $script:dockWindowIds[$w.id] = $true } }
        $fg = Get-DockForeground
        $fgKey = $null
        foreach ($app in $r.apps) { foreach ($w in $app.windows) { if ([long]$w.id -eq $fg) { $fgKey = $app.key } } }
        $sig = (@($r.apps | ForEach-Object { "$($_.key)|$($_.name)|$($_.icon)|$($_.pinned)|" + ((@($_.windows) | ForEach-Object { "$($_.id),$($_.title),$($_.minimized),$($_.flashing)" }) -join ';') }) -join "`n") + "`nfg=$fgKey"
        if (-not $Force -and $sig -eq $script:dockSig) { return }
        $script:dockSig = $sig
        $script:dockApps = @($r.apps)
        Send-ToUi @{ type = 'dock'; apps = @($r.apps); foreground = $fgKey }
        Request-NotificationRead   # a lista mudou: o mapa app do banco -> app do dock é refeito (notifications.ps1)
    } catch { Write-NotchLog "Dock: $_" }
}

# ---------- Observação das janelas ----------

# Junta rajadas de avisos do shell numa leitura só
$dockDebounce = New-Object System.Windows.Threading.DispatcherTimer
$dockDebounce.Interval = [TimeSpan]::FromMilliseconds($DOCK_DEBOUNCE_MS)
$dockDebounce.Add_Tick({ $dockDebounce.Stop(); Update-Dock })

# Sem os avisos do shell (não registrou), confere de 2 em 2 s enquanto o dock está visível
$dockFallback = New-Object System.Windows.Threading.DispatcherTimer
$dockFallback.Interval = [TimeSpan]::FromSeconds(2)
$dockFallback.Add_Tick({ Update-Dock })

# Alvos lidos em segundo plano: guarda e refaz a lista
$dockTargetsPoll = New-Object System.Windows.Threading.DispatcherTimer
$dockTargetsPoll.Interval = [TimeSpan]::FromMilliseconds(150)
$dockTargetsPoll.Add_Tick({
    $task = $script:dockTargetsTask
    if (-not $task -or -not $task.IsCompleted) { return }
    $dockTargetsPoll.Stop()
    $script:dockTargetsTask = $null
    try {
        if ($task.IsFaulted) { throw $task.Exception.InnerException }
        $ids = @($script:dockTargetsIds)
        $res = $task.Result
        for ($i = 0; $i -lt $ids.Count; $i++) { $script:dockTargets[$ids[$i]] = @{ exe = [string]$res[$i][0]; aumid = [string]$res[$i][1] } }
    } catch { Write-NotchLog "Dock (alvos): $_" }
    $script:dockTargetsReady = $true
    $script:dockTargetsFor = $script:dockTargetsAt   # a lista do Iniciar mudou durante a leitura: a próxima leitura das janelas procura de novo
    Update-Dock -Force
})

# Piscar de uma janela que o notch acabou de trazer para a frente (dock, aba Apps, card do Claude...): é do próprio notch
function Test-DockOwnFlash([long]$window) {
    $at = [Notch2.Native]::FocusRequestedTicks($window)
    $at -and ([datetime]::UtcNow.Ticks - $at) -lt ($DOCK_OWN_FLASH_MS * 10000)
}

# Aviso do shell (na thread da janela): criada 1, destruída 2, ativada 4 e 0x8004, título 6, piscando 0x8006
# Enquanto pisca, o shell repete 6 e 0x8006 (~1 por segundo): só o primeiro 0x8006 muda a lista; o 6 de título igual não lê nada.
# O 6 não tira a marca de "piscando": só ganhar o foco (4, 0x8004) ou fechar (2) tiram (igual ao botão laranja da barra do Windows)
function Receive-DockEvent([int]$code, [long]$window) {
    if ($code -eq 0x8006) {
        if (Test-DockOwnFlash $window) { return }
        if (Test-DockAttentionMode) { Set-DockAttention $window }
        if ($script:dockFlash.ContainsKey($window)) { return }
        $script:dockFlash[$window] = $true
    } elseif ($code -in 4, 0x8004, 2) {
        $script:dockFlash.Remove($window)
        Clear-DockAttention $window
    } elseif ($code -eq 6 -and $script:dockTitles.ContainsKey($window)) {
        $title = try { [Notch2.Dock.WindowOps]::Title($window) } catch { $null }
        if ($null -ne $title -and $title -eq $script:dockTitles[$window]) { return }
    }
    if ($script:windowsViewOn) { Request-WindowsView }   # a visão de tarefas do notch (windows-view.ps1) também relê a lista
    if (-not $script:dockOn) { return }   # aviso ligado só pela atenção (dock fora da tela): não lê a lista
    $dockDebounce.Stop(); $dockDebounce.Start()
}

# ---------- Atenção (Modo Dock com a barra do Windows escondida) ----------

# A barra está escondida pelo notch no Modo Dock: o piscar de um app faz ela subir e o dock avisa qual app
function Test-DockAttentionMode { (Test-DockMode) -and [bool]$script:taskbarOn }

# Um app pediu atenção: avisa a interface uma vez (o piscar continua; apagar não baixa a barra)
function Set-DockAttention([long]$window) {
    if ($script:dockAttention.ContainsKey($window)) { return }
    $script:dockAttention[$window] = $true
    Send-ToUi @{ type = 'dockAttention'; window = [string]$window; on = $true }
}

# O app ganhou foco ou fechou (ou a atenção deixou de valer): avisa a interface
function Clear-DockAttention([long]$window) {
    if (-not $script:dockAttention.ContainsKey($window)) { return }
    $script:dockAttention.Remove($window)
    Send-ToUi @{ type = 'dockAttention'; window = [string]$window; on = $false }
}

# Aviso do shell ligado com o dock na tela ou no Modo Dock com a barra escondida; desligado nos outros casos.
# Chamado ao ligar/desligar a observação e na conferência da reserva (a cada $DOCK_RESERVE_S: troca de modo ou da barra)
function Sync-DockShellEvents {
    $attention = Test-DockAttentionMode
    if (-not $attention) { foreach ($w in @($script:dockAttention.Keys)) { Clear-DockAttention $w } }
    $want = $script:dockOn -or $attention -or $script:windowsViewOn   # a visão de tarefas do notch também usa os avisos
    if ($want -and -not $script:dockEvents) {
        try { $script:dockEvents = New-Object Notch2.Dock.ShellEvents($win.Dispatcher, [Action[int, long]]{ param($code, $window) Receive-DockEvent $code $window }) }
        catch { Write-NotchLog "Dock (avisos do shell): $_"; $script:dockEvents = $null }
    } elseif (-not $want -and $script:dockEvents) {
        try { $script:dockEvents.Dispose() } catch { Write-NotchLog "Dock (fechar avisos): $_" }
        $script:dockEvents = $null
    }
}

# Liga ou desliga a observação (a interface manda dockWatch conforme o dock está visível)
function Set-DockWatch([bool]$on) {
    if (-not $on) {
        $script:dockOn = $false
        $dockDebounce.Stop(); $dockFallback.Stop(); $dockStatusTimer.Stop()
        Sync-DockShellEvents   # fica ligado só no Modo Dock com a barra escondida (atenção)
        $script:dockFlash.Clear()
        Stop-NotificationWatch   # selos de notificação (notifications.ps1)
        return
    }
    $script:dockOn = $true
    $script:dockSig = ''   # quem pediu pode ter acabado de recarregar e não ter a lista: a primeira leitura vai mesmo sem nada mudar
    Start-NotificationWatch
    Sync-DockShellEvents
    if (-not $script:dockEvents) { $dockFallback.Start() }
    try { [Notch2.Dock.NetWatch]::Start() } catch { Write-NotchLog "Dock (aviso de rede): $_" }
    $dockStatusTimer.Start()
    $dockDebounce.Stop(); $dockDebounce.Start()   # primeira leitura fora do ready, para não atrasar a abertura
    Send-DockStatus -Force
}

# ---------- Status do sistema ----------

# Rede do status: relê as placas só quando o Windows avisou que a rede mudou (NetWatch) ou a cada $DOCK_NET_MAX_S
function Get-DockNet {
    $changed = try { [Notch2.Dock.NetWatch]::TakeChanged() } catch { $true }
    if ($changed) { $script:vpnCountStale = $true }   # a rede mudou: a contagem de VPNs ligadas (vpn.ps1) relê as placas
    $now = [datetime]::UtcNow
    if ($changed -or $null -eq $script:dockNet -or ($now - $script:dockNetAt).TotalSeconds -ge $DOCK_NET_MAX_S) {
        $script:dockNet = try { Resolve-DockNet (Get-NetLinks) } catch { 'none' }
        $script:dockNetAt = $now
    }
    $script:dockNet
}

# Rede, volume e bateria. Sem netsh: placas pelo .NET, Core Audio e GetSystemPowerStatus
function Get-DockStatus {
    $net = Get-DockNet
    $volume = $null; $muted = $false
    try { $volume = [Notch2.Audio]::GetVolume(); $muted = [bool][Notch2.Audio]::GetMute() } catch {}
    $battery = $null; $charging = $false
    try {
        $p = [Notch2.Sys]::Power()   # [%, na tomada, carregando]; 255 = sem bateria
        if ($p[0] -le 100) { $battery = [int]$p[0]; $charging = ($p[2] -eq 1) }
    } catch {}
    $s = @{ type = 'dockStatus'; net = $net; volume = $volume; muted = $muted; battery = $battery; charging = $charging }
    $kb = Get-DockKeyboard
    if ($kb) { $s.kb = $kb }   # sem a chave quando só há um layout (nada a trocar)
    $vpn = Get-DockVpn
    if ($vpn -gt 0) { $s.vpn = $vpn }   # sem a chave sem VPN ligada: o cadeado do dock só existe com ela
    $s
}

# Quantas VPNs de cliente estão ligadas (cadeado no canto do ícone de rede). Pega carona na leitura de rede: vpn.ps1 só relê as placas quando a rede mudou ou a cada 30 s (nunca por tempo no Modo Jogo)
function Get-DockVpn {
    try { return [int](Get-VpnActiveCount).count } catch { return 0 }
}

# Layouts do teclado ({ current, layouts }, formato de Get-KeyboardState em device.ps1); $null com menos de dois layouts instalados
function Get-DockKeyboard {
    try {
        $k = Get-KeyboardState
        if (@($k.layouts).Count -gt 1) { return $k }
    } catch {}
    $null
}

function Send-DockStatus([switch]$Force) {
    if (-not $script:dockOn -or -not (Test-SurfaceItemOn 'status')) { return }   # o status só é lido se o notch ou o dock o mostram
    $s = Get-DockStatus
    $sig = "$($s.net)|$($s.volume)|$($s.muted)|$($s.battery)|$($s.charging)|$($s.kb.current)|$(@($s.kb.layouts).Count)|$($s.vpn)"
    if ($Force -or $sig -ne $script:dockStatusSig) { $script:dockStatusSig = $sig; Send-ToUi $s }
}

# Volume e layout mudam por ação da interface: reenvia o status logo depois (junta várias chamadas seguidas, como a roda do mouse)
$DOCK_STATUS_SOON_MS = 500
$dockStatusSoon = New-Object System.Windows.Threading.DispatcherTimer
$dockStatusSoon.Interval = [TimeSpan]::FromMilliseconds($DOCK_STATUS_SOON_MS)
$dockStatusSoon.Add_Tick({ $dockStatusSoon.Stop(); try { Send-DockStatus -Force } catch { Write-NotchLog "Dock (status): $_" } })
function Request-DockStatus {
    if (-not $script:dockOn) { return }
    $dockStatusSoon.Stop(); $dockStatusSoon.Start()
}

$dockStatusTimer = New-Object System.Windows.Threading.DispatcherTimer
$dockStatusTimer.Interval = [TimeSpan]::FromSeconds($DOCK_STATUS_S)
$dockStatusTimer.Add_Tick({ try { Send-DockStatus } catch { Write-NotchLog "Dock (status): $_" } })

# ---------- Ações da interface ----------

# Chamadas ao Windows num lugar só (o teste troca estas funções por simulações)
function Get-DockForeground { [Notch2.Dock.WindowOps]::Foreground() }
# Traz a janela para a frente sem piscar (restaura se estiver minimizada); o piscar que vier dela logo depois é do próprio notch
function Set-DockWindowFocus([long]$id) {
    if (-not [Notch2.Native]::FocusWindow([IntPtr]$id)) { Write-NotchLog 'Dock: o Windows não deixou trazer a janela para a frente' }
}
function Set-DockWindowMinimized([long]$id) { [Notch2.Dock.WindowOps]::Minimize($id) }
function Close-DockWindow([long]$id) { [Notch2.Dock.WindowOps]::Close($id) }

function Find-DockApp([string]$key) {
    foreach ($a in $script:dockApps) { if ($a.key -eq $key) { return $a } }
    $null
}

# Abre o app (ou outra instância dele) pelo Menu Iniciar; só apps da lista do Iniciar
function Start-DockApp([string]$key) {
    $app = Find-DockApp $key
    $startId = $(if ($script:dockIndex.ContainsKey($key)) { $script:dockIndex[$key].startId })
    if (-not $app -or -not $startId -or -not $script:startAppIds.ContainsKey($startId)) { Write-NotchLog 'Dock: app fora da lista do Iniciar'; return }
    Set-KeyboardMode $false -NoRestore
    try { Start-Process -FilePath 'explorer.exe' -ArgumentList "`"shell:AppsFolder\$startId`"" } catch { Write-NotchLog "Dock: não abriu $($app.name) ($_)" }
}

function Invoke-DockClick([string]$key) {
    $app = Find-DockApp $key
    if (-not $app) { return }
    $plan = Get-DockClickPlan $app (Get-DockForeground)
    Set-KeyboardMode $false -NoRestore
    switch ($plan.action) {
        'launch'   { Start-DockApp $key }
        'minimize' { Set-DockWindowMinimized ([long]$plan.id) }
        'focus'    { Set-DockWindowFocus ([long]$plan.id) }
    }
    $dockDebounce.Stop(); $dockDebounce.Start()
}

function Invoke-DockWindow([string]$id, [string]$action) {
    if (-not $script:dockWindowIds.ContainsKey($id) -or $action -notin $DOCK_ACTIONS) { return }
    Set-KeyboardMode $false -NoRestore
    switch ($action) {
        'focus'    { Set-DockWindowFocus ([long]$id) }
        'minimize' { Set-DockWindowMinimized ([long]$id) }
        'close'    { Close-DockWindow ([long]$id) }
    }
    $dockDebounce.Stop(); $dockDebounce.Start()
}

# Fixa (acha o app do Iniciar pelo alvo; sem par, não fixa) ou desafixa pelo id do apps.json
function Set-DockPin([string]$key, [bool]$on) {
    $app = Find-DockApp $key
    if (-not $app) { return }
    $id = $(if ($on) { if ($script:dockIndex.ContainsKey($key)) { $script:dockIndex[$key].startId } } else { $app.pinId })
    if (-not $id) { Write-NotchLog "Dock: '$($app.name)' não tem par no Menu Iniciar, não dá para fixar"; return }
    Invoke-AppsAction ([pscustomobject]@{ type = 'appPin'; id = [string]$id; on = $on })
    Update-Dock -Force
}

# Reordena fixados arrastando: o app $key vai para antes do app $beforeKey ('' = fim). As duas chaves têm que ser de fixados da última lista mandada
function Move-DockPin([string]$key, [string]$beforeKey) {
    $app = Find-DockApp $key
    if (-not $app -or -not $app.pinned -or -not $app.pinId) { return }
    $beforeId = ''
    if ($beforeKey) {
        $target = Find-DockApp $beforeKey
        if (-not $target -or -not $target.pinned -or -not $target.pinId) { return }
        $beforeId = [string]$target.pinId
    }
    Invoke-AppsAction ([pscustomobject]@{ type = 'appPinMove'; id = [string]$app.pinId; before = $beforeId })   # grava o apps.json e manda appList
    Update-Dock -Force
}

# Mensagens da interface: dockWatch | dockClick | dockLaunch | dockWindow | dockPin | dockPinMove
function Invoke-DockAction($msg) {
    switch ([string]$msg.type) {
        'dockWatch'  { Set-DockWatch ([bool]$msg.on) }
        'dockClick'  { Invoke-DockClick ([string]$msg.key) }
        'dockLaunch' { Start-DockApp ([string]$msg.key) }
        'dockWindow' { Invoke-DockWindow ([string]$msg.id) ([string]$msg.action) }
        'dockPin'    { Set-DockPin ([string]$msg.key) ([bool]$msg.on) }
        'dockPinMove' { Move-DockPin ([string]$msg.key) ([string]$msg.before) }
    }
}

# ---------- Reserva de espaço na base ou no topo (AppBar) ----------

# Depois de reservar ou devolver, a área útil muda um pouco depois: aí o notch volta para o lugar certo
$dockPlace = New-Object System.Windows.Threading.DispatcherTimer
$dockPlace.Interval = [TimeSpan]::FromMilliseconds($DOCK_PLACE_MS)
$dockPlace.Add_Tick({ $dockPlace.Stop(); try { Restore-NotchPlace } catch { Write-NotchLog "Dock (posição): $_" } })

# Chamadas ao Windows num lugar só (o teste troca estas funções por simulações)
function New-DockBar { New-Object Notch2.Dock.AppBar }
function Get-DockMonitorRect([long]$handle) {
    foreach ($m in [Notch2.Monitors.Displays]::List()) { if ([long]$m.Handle -eq $handle) { return @{ left = $m.Left; top = $m.Top; right = $m.Right; bottom = $m.Bottom } } }
    $null
}

function Remove-DockReserve {
    $was = $script:dockReserve
    $script:dockReserve = $null
    $script:dockReserveSig = ''
    if ($script:dockBar) {
        Set-TraySpyYield $true
        try { $script:dockBar.Dispose() } catch { Write-NotchLog "Dock (devolver espaço): $_" }
        Set-TraySpyYield $false
        $script:dockBar = $null
    }
    if ($was) { Write-NotchLog 'Dock: espaço devolvido'; $dockPlace.Stop(); $dockPlace.Start() }
}

# A espiã da bandeja (tray-spy.cs) tem a classe Shell_TrayWnd e fica na frente: o SHAppBarMessage do dock iria para ela,
# e o Explorer não aceita a reserva repassada. Enquanto o dock fala com a barra, a espiã sai da frente
function Set-TraySpyYield([bool]$on) {
    if (-not ('Notch2.TraySpy.Spy' -as [type])) { return }
    try { if ([Notch2.TraySpy.Spy]::Running) { [Notch2.TraySpy.Spy]::Yield($on) } } catch { Write-NotchLog "Bandeja (espiã de lado): $_" }
}

# O espaço do dock fica devolvido enquanto houver jogo por perto: tela cheia, jogo minimizado pelo alt-tab, Modo Jogo ligado ou anti-cheat aberto.
# Modo Jogo e anti-cheat vêm ANTES do jogo abrir: se o espaço só voltasse quando a tela cheia é detectada, a mudança da área útil cairia
# na hora em que o jogo troca a resolução e o mouse sairia deslocado (CS2 em 4:3 esticado, 14/12). Pura
function Test-DockReserveHeld([bool]$fullscreen, [bool]$parked, [bool]$game, [bool]$anticheat) {
    [bool]($fullscreen -or $parked -or $game -or $anticheat)
}

# Reserva (ou devolve) o espaço do dock na base (ou no topo) da tela, conforme os ajustes. Só mexe no Windows quando algo mudou
# (ajuste, tela, tamanho do notch ou pedido do Windows/Explorer); o resto é só comparar uma assinatura
function Sync-DockReserve {
    if (-not ('Notch2.Dock.AppBar' -as [type])) { return }   # dock.cs não compilou: sem reserva
    try {
        $m = $script:monitor
        # Tela cheia: devolve o espaço (a reserva de 50 px na base muda a área útil e pode desalinhar o mouse em jogo com resolução trocada)
        # Jogo minimizado pelo alt-tab também: se a reserva voltar antes dele, a janela dele volta maior que a tela e o mouse sai deslocado
        # Modo Jogo ligado ou anti-cheat aberto também devolvem, antes de o jogo abrir (ver Test-DockReserveHeld)
        $held = Test-DockReserveHeld ([bool]$script:fullscreen) ([bool]$script:fsParked) ([bool]$script:gameOn) ([bool]($script:stateWatch -and $script:stateWatch.AnticheatOn))
        $px = $(if ($m -and -not $held) { Get-DockReservePx $script:notchSettings (Test-DockMode) $script:zoomFactor $m.scale } else { 0 })
        $edge = Get-DockReserveEdge $script:notchSettings   # 'top' ou 'bottom'
        $asked = [Notch2.Dock.AppBar]::TakeChanged()   # o Windows pediu para reaplicar (posição mudou, Explorer reiniciou)
        $sig = $(if ($px -gt 0) { "$($m.handle)|$px|$edge" } else { '' })
        if (-not $asked -and $sig -eq $script:dockReserveSig) { return }
        if ($px -le 0) { Remove-DockReserve; return }
        $rect = Get-DockMonitorRect $m.handle
        if (-not $rect) { return }
        if ($script:dockReserve -and ($script:dockReserve.handle -ne $m.handle -or $script:dockReserve.edge -ne $edge)) { Remove-DockReserve }   # mudou de tela ou de borda
        if (-not $script:dockBar) { $script:dockBar = New-DockBar }
        $script:dockReserveSig = $sig
        $before = $script:dockReserve
        Set-TraySpyYield $true
        try { $applied = $script:dockBar.Apply($rect.left, $rect.top, $rect.right, $rect.bottom, $px, ($edge -eq 'top')) } finally { Set-TraySpyYield $false }
        if ($applied) {
            $cur = $script:dockBar.Current
            $script:dockReserve = @{ handle = [long]$m.handle; px = [int]($cur[3] - $cur[1]); edge = $edge }
            # Reaplicar a mesma faixa (pedido do Windows) não reposiciona o notch nem enche o log
            if (-not $before -or $before.px -ne $script:dockReserve.px -or $before.handle -ne $script:dockReserve.handle -or $before.edge -ne $script:dockReserve.edge) {
                Write-NotchLog "Dock: reservando $($script:dockReserve.px) px $(if ($edge -eq 'top') { 'no topo' } else { 'na base' }) da tela $($m.name)"
                $dockPlace.Stop(); $dockPlace.Start()
            }
        } else {
            Write-NotchLog 'Dock: o Windows recusou a reserva de espaço'
        }
    } catch { Write-NotchLog "Dock (reservar espaço): $_" }
}

$dockReserveTimer = New-Object System.Windows.Threading.DispatcherTimer
$dockReserveTimer.Interval = [TimeSpan]::FromSeconds($DOCK_RESERVE_S)
$dockReserveTimer.Add_Tick({ Sync-DockReserve; Sync-DockShellEvents })

# ---------- Início e fim (chamados pelo notch2.ps1) ----------

# Liga a observação das janelas (chamada no ready; só observa com o dock visível) e a conferência da reserva
function Start-DockWatch {
    $dockReserveTimer.Start()
    Sync-DockReserve
    if (Test-DockMode) { Set-DockWatch $true }
    Sync-DockShellEvents
    foreach ($w in @($script:dockAttention.Keys)) { Send-ToUi @{ type = 'dockAttention'; window = [string]$w; on = $true } }   # interface recarregada
}

# Desliga a observação e devolve o espaço reservado (chamada ao fechar)
function Stop-DockWatch {
    $dockReserveTimer.Stop(); $dockTargetsPoll.Stop()
    Set-DockWatch $false
    $script:dockAttention.Clear()
    if ($script:dockEvents) { try { $script:dockEvents.Dispose() } catch {}; $script:dockEvents = $null }
    Remove-DockReserve
    $dockPlace.Stop()
}
