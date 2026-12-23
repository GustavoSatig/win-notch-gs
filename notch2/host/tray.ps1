# ---------- BANDEJA ----------
# Bandeja do Windows no notch: lista os ícones da bandeja que têm app rodando, em Apps › Segundo plano e no menu do "^" do dock.
# Lê só o registro (HKCU\Control Panel\NotifyIconSettings) e os processos (tray.cs); não mexe em nada do Windows.
# A leitura só roda com a interface mostrando a lista (trayWatch): a cada 3 s, numa thread de fundo; só manda quando a lista muda.
# Com só o dock à mostra (trayWatch full = false) a leitura é leve: a cada 5 s, só os ícones promovidos (IsPromoted) e só os processos deles.
# Menu e fechar: a espiã (tray-spy.cs) é uma janela Shell_TrayWnd do notch que vê o que os apps mandam à bandeja e repassa tudo à bandeja real.
# Com ela o notch sabe, de cada ícone, a janela e a mensagem de retorno do app: o botão direito manda o clique ao app (abre o menu nativo dele)
# e o "Fechar" pede para o app fechar (WM_CLOSE) e, se ele não fechar, "Forçar" encerra o processo. Ajuste: dock.menuBandeja (desligado = a espiã some).
# Mensagens: host -> UI { type = 'tray'; items = @(...); full } (ver ui\src\lib\tray.ts), { type = 'trayCloseState'; id; state }
#            UI -> host: trayWatch (on, full: liga/desliga a leitura) | trayOpen (clicou num item; mode = 'app' abre o app em vez de clicar no ícone) | trayMenu | trayClose | trayKill
# Usa: Test-SurfaceItemOnFor (settings-extra.ps1), Write-NotchLog, Send-ToUi, Send-Image, Get-AppIconKey, Set-KeyboardMode, Update-StartApps, Get-DockPackageFamily, Send-Capabilities, $script:capsCache,
#      $script:startApps, $script:imageCache, $script:uiReady, $script:core, [Notch2.Native] (do notch2.ps1 e do dock.ps1)
if ($script:csBundled -notcontains 'tray.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'tray.cs'))) } catch { Write-NotchLog "Bandeja (compilar): $_" } }
if ($script:csBundled -notcontains 'tray-spy.cs') { try { Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'tray-spy.cs'))) } catch { Write-NotchLog "Bandeja (espião, compilar): $_" } }

$TRAY_EVERY_S = 3            # leitura completa da bandeja enquanto a lista está à mostra
$TRAY_PROMOTED_EVERY_S = 5   # leitura leve (só os ícones promovidos) enquanto só o dock os mostra

# O que o clique faz com apps que precisam de tratamento próprio (nome do .exe em minúsculas)
$TRAY_OPEN = @{
    'tailscale-ipn.exe' = @{ action = 'note' }                                      # leva à aba Note (o Tailscale mora lá)
    'steam.exe'         = @{ action = 'url'; url = 'steam://open/main' }            # traz a janela da Steam (ela abre por um processo auxiliar)
    'spotify.exe'       = @{ action = 'url'; url = 'spotify:' }
}
# Apps comuns que abrem a janela de novo quando o .exe roda outra vez (nome do .exe sem extensão, minúsculas)
$TRAY_RELAUNCH = 'discord', 'docker desktop', 'notion', 'epicgameslauncher', 'faceit', 'teamspeak', 'razerappengine', 'onedrive'

$TRAY_BLOCK_EXES = @($ANTICHEATS | ForEach-Object { ([string]$_).ToLowerInvariant() + '.exe' })   # com algum destes rodando, a leitura leve nem consulta processos (anti-cheat)

# Apps que o notch nunca fecha (nome do .exe sem extensão, minúsculas, com curinga): o próprio notch e o PowerShell dele, o Explorer, o WebView2, anti-cheats.
# Programas da pasta do Windows e os processos do notch (este e o do WebView2) também ficam de fora (Test-TrayCloseProtected)
$TRAY_CLOSE_PROTECTED = 'notch*', 'powershell*', 'pwsh*', 'explorer', 'claude', 'msedgewebview2', 'faceit*', 'gcac*', 'emac*', 'vgc*', 'easyanticheat*', 'beservice*'
$TRAY_SPY_REFRESH_MS = 300      # depois de ligar a espiã, os apps registram os ícones de novo (mensagem TaskbarCreated)
$TRAY_SPY_RESTART_MS = 1500     # Explorer reiniciou: espera a barra nova subir e os apps registrarem de novo
$TRAY_PID_REFRESH_MS = 60000    # app rodando sem ícone ao vivo: pede o registro só a ele, no máximo uma vez por minuto
$TRAY_CLOSE_WAIT_MS = 5000      # fechar: sem o app sair neste tempo, o estado vira "stuck" (Não fechou. Forçar?)
$TRAY_KILL_VALID_MS = 60000     # "Forçar" só vale até esse tempo depois do "stuck"
$TRAY_CURSOR_PAD = 2            # âncora do ícone para o Shell_NotifyIconGetRect: o cursor ± isto (px)

$script:trayGrant = $true       # o clique ao app injeta o Alt e libera o primeiro plano (os testes desligam: nenhuma tecla de verdade)
# A espiã de verdade é a Shell_TrayWnd e avisa os apps com TaskbarCreated; os testes trocam por classes e mensagem próprias
$script:traySpyClass = 'Shell_TrayWnd'; $script:traySpyReal = 'Shell_TrayWnd'; $script:traySpyProduction = $true; $script:trayRefreshMsg = 'TaskbarCreated'

$script:trayWatching = $false
$script:trayFull     = $true    # leitura completa (a lista está à mostra) ou leve (só o dock, com os promovidos)
$script:trayTaskFull = $true    # modo da leitura em andamento
$script:trayRawSig   = $null    # assinatura da última leitura leve convertida (igual = a lista da interface continua valendo, sem converter de novo)
$script:trayTask     = $null    # leitura em segundo plano (Task<TrayData>)
$script:traySig      = $null   # assinatura da última lista mandada
$script:trayIndex    = @{}      # id -> plano de abertura da última lista (só o host sabe; só esses ids são aceitos)
$script:trayShots    = @{}      # id -> @{ hash; n }: versão da foto do ícone (muda quando o Windows troca a foto)
$script:trayNames    = @{}      # .exe -> descrição do arquivo ('' se não tem)
$script:trayInfo     = @{}      # id -> @{ exe; pids; liveKey; menu; close; openPlan } da última lista (só o host sabe; Fechar e menu só valem para esses ids)
$script:trayLiveRev  = -1       # revisão da espiã usada na última conversão (mudou com a lista à mostra: lê de novo)
$script:trayRefreshAt = @{}     # .exe -> quando pediu o registro dos ícones só a esse app (ticks)
$script:traySpyOn    = $false   # espiã ligada por este notch
$script:trayClosing  = @{}      # id -> @{ exe; pids; since; state; stuckAt } (fechar em andamento ou que não fechou)

# ---------- Funções puras (recebem os dados e devolvem o resultado) ----------

# Pode haver leitura leve (ícones promovidos no dock) agora? Não em Modo Jogo nem com app em tela cheia; nem com a opção desligada
#   $settings  Get-NotchSettings (dock.bandeja); $game: Modo Jogo; $fullscreen: app em tela cheia
function Test-TrayPromotedAllowed($settings, [bool]$game, [bool]$fullscreen) {
    if ($game -or $fullscreen -or $null -eq $settings -or $null -eq $settings.dock) { return $false }
    # Em "Os dois" os ícones são um item do dock (ligado por padrão); nos outros modos vale dock.bandeja
    if ($settings.modo -ceq 'ambos') { return (Test-SurfaceItemOnFor $settings 'trayIcons') }
    $settings.dock.bandeja -eq $true
}

# Descrição do .exe (FileVersionInfo), guardada; $null se não tem
function Get-TrayExeLabel([string]$exe) {
    if (-not $script:trayNames.ContainsKey($exe)) {
        $text = try { [string][Diagnostics.FileVersionInfo]::GetVersionInfo($exe).FileDescription } catch { '' }
        $text = ($text -replace ' (Internet Browser|Host)$', '').Trim()
        if ($text -match '\.exe$') { $text = $text.Substring(0, $text.Length - 4) }
        $script:trayNames[$exe] = $text
    }
    if ($script:trayNames[$exe]) { $script:trayNames[$exe] } else { $null }
}

# App do Menu Iniciar de um .exe da Store (pasta WindowsApps\<pacote>): o da mesma família (@{ id; name }), ou $null
function Find-TrayStartApp([string]$exe, $startApps) {
    $family = Get-DockPackageFamily $exe
    if (-not $family) { return $null }
    foreach ($app in @($startApps)) {
        if (([string]$app.id).ToLowerInvariant().StartsWith($family)) { return $app }
    }
    $null
}

# Id (AUMID) do app do Iniciar de um .exe da Store, ou $null
function Find-TrayAumid([string]$exe, $startApps) {
    $app = Find-TrayStartApp $exe $startApps
    if ($app) { [string]$app.id } else { $null }
}

# Fora da lista: o próprio notch (roda no PowerShell) e o próprio PowerShell
function Test-TraySelf([string]$exe) {
    $base = [IO.Path]::GetFileNameWithoutExtension($exe).ToLowerInvariant()
    $base -in 'powershell', 'pwsh', 'powershell_ise' -or $base -like 'notch*'
}

# O notch NÃO pode fechar este app? (true = protegido: nada de "Fechar" para ele)
#   $exe      caminho do .exe; $pids processos do app; $selfPids processos que nunca se fecham (este notch e o WebView2 dele)
# Protegidos: o notch e o PowerShell, o Explorer, o WebView2, os anti-cheats ($ANTICHEATS e os da lista), programas da pasta do Windows e os $selfPids.
# O Docker não é protegido de propósito (o Gustavo quer fechar; "Sair" no menu do app é o jeito limpo)
function Test-TrayCloseProtected([string]$exe, [int[]]$pids = @(), [int[]]$selfPids = @()) {
    $base = [IO.Path]::GetFileNameWithoutExtension($exe).ToLowerInvariant()
    if (-not $base) { return $true }
    foreach ($pattern in $TRAY_CLOSE_PROTECTED) { if ($base -like $pattern) { return $true } }
    foreach ($name in $ANTICHEATS) { if ($base -eq ([string]$name).ToLowerInvariant()) { return $true } }
    $windowsDir = ([string]$env:WINDIR).TrimEnd('\').ToLowerInvariant() + '\'
    if ($windowsDir.Length -gt 1 -and $exe.ToLowerInvariant().StartsWith($windowsDir)) { return $true }
    foreach ($other in @($pids)) { if (@($selfPids) -contains $other) { return $true } }
    $false
}

# Ícone ao vivo (visto pela espiã) de um item: entre os ícones de processos do app, o que bate com o IconGuid ou o UID do registro;
# senão o primeiro com mensagem de retorno; $null se o app não registrou nenhum (ou só sem mensagem de retorno: não dá para mandar clique)
#   $entry  TrayEntry (Uid, IconGuid); $pids processos do app; $live Notch2.TraySpy.LiveIcon (Hwnd, Uid, CallbackMessage, Version, Guid, Pid, Tooltip, Key)
function Find-TrayLiveIcon($entry, [int[]]$pids, $live) {
    $mine = @(@($live) | Where-Object { $_ -and (@($pids) -contains [int]$_.Pid) })
    if ($mine.Count -eq 0) { return $null }
    $guid = ([string]$entry.IconGuid).ToLowerInvariant()
    $found = $null
    if ($guid) { $found = $mine | Where-Object { ([string]$_.Guid).ToLowerInvariant() -eq $guid } | Select-Object -First 1 }
    if (-not $found -and [long]$entry.Uid -ge 0) { $found = $mine | Where-Object { -not $_.Guid -and [long]$_.Uid -eq [long]$entry.Uid } | Select-Object -First 1 }
    if (-not $found) { $found = $mine | Where-Object { [long]$_.CallbackMessage -ne 0 } | Select-Object -First 1 }
    if ($found -and [long]$found.CallbackMessage -ne 0) { return $found }
    $null
}

# Ícones da bandeja (registro) + processos rodando -> itens da lista, em ordem de nome.
#   $entries   Notch2.Tray.TrayEntry (ou igual): Id, Exe, Tooltip, Snapshot, Promoted, Uid, IconGuid
#   $procs     .exe em minúsculas -> @{ Pids; MainWindow }
#   $startApps apps do Menu Iniciar @{ id; name } (acha o app de quem vem da Store)
#   $live      ícones ao vivo da espiã (Notch2.TraySpy.LiveIcon); vazio = sem espiã (item sem menu do app)
#   $selfPids  processos que nunca se fecham (este notch e o WebView2 dele)
# Fica só quem tem .exe rodando, fora da pasta do Windows e do notch/PowerShell; um item por .exe (o registro guarda um por versão)
# Cada item leva, só para o host: pids, live (o ícone ao vivo ou $null), menu (tem ícone ao vivo com mensagem de retorno) e close (pode ser fechado)
function ConvertTo-TrayItems($entries, $procs, $startApps, $live = @(), [int[]]$selfPids = @()) {
    $windowsDir = ([string]$env:WINDIR).TrimEnd('\').ToLowerInvariant() + '\'
    $best = @{}   # .exe em minúsculas -> @{ entry; score }
    $promotedKeys = @{}   # .exe em minúsculas com ícone promovido (à vista na barra do Windows)
    foreach ($e in @($entries) | Sort-Object { [string]$_.Id }) {
        $exe = [string]$e.Exe
        if (-not $exe -or $exe -notmatch '\.exe$') { continue }
        $key = $exe.ToLowerInvariant()
        if ($key.StartsWith($windowsDir) -or (Test-TraySelf $exe) -or -not $procs.ContainsKey($key)) { continue }
        if ($e.Promoted) { $promotedKeys[$key] = $true }   # basta uma versão do .exe estar promovida
        # entre as versões do mesmo .exe, a que tem dica e foto
        $score = $(if ($e.Tooltip) { 4 } else { 0 }) + $(if ($e.Snapshot) { 2 } else { 0 }) + $(if ($e.Promoted) { 1 } else { 0 })
        if (-not $best.ContainsKey($key) -or $score -gt $best[$key].score) { $best[$key] = @{ entry = $e; score = $score } }
    }
    $items = @(foreach ($key in $best.Keys) {
        $e = $best[$key].entry
        $exe = [string]$e.Exe
        $window = [long]$procs[$key].MainWindow
        $pids = [int[]]@($procs[$key].Pids)
        $liveIcon = Find-TrayLiveIcon $e $pids $live
        $tipRaw = $(if ($liveIcon -and [string]$liveIcon.Tooltip) { [string]$liveIcon.Tooltip } else { [string]$e.Tooltip })   # a dica ao vivo vence a do registro
        $tip = ($tipRaw -replace '\s*[\r\n]+\s*', ' · ').Trim()
        $store = Find-TrayStartApp $exe $startApps
        # nome: o do Menu Iniciar (app da Store: a descrição do .exe costuma ser o nome do arquivo, "WhatsApp.Root");
        # senão a descrição do .exe; depois a dica; por fim o nome do .exe
        $name = $(if ($store) { [string]$store.name } else { $null })
        if (-not $name) { $name = Get-TrayExeLabel $exe }
        if (-not $name) { $name = $tip }
        if (-not $name) { $name = [IO.Path]::GetFileNameWithoutExtension($exe) }
        @{ id = [string]$e.Id; name = $name; tooltip = $tip; exe = $exe; snapshot = $e.Snapshot; hasWindow = ($window -ne 0); window = $window; promoted = $promotedKeys.ContainsKey($key); aumid = $(if ($store) { [string]$store.id } else { $null })
           pids = $pids; live = $liveIcon; menu = [bool]$liveIcon; close = (-not (Test-TrayCloseProtected $exe $pids $selfPids)) }
    })
    @($items | Sort-Object { $_.name.ToLowerInvariant() }, { $_.id })
}

# O que o clique no item faz: @{ action = click | window | launch | url | note | none; window; url; aumid; exe }
# Ordem: tabela dos casos especiais; ícone ao vivo (click: manda o clique esquerdo ao próprio app, como o Windows faz; só sem -Open);
# app com janela (traz à frente); app da Store (abre pelo Menu Iniciar); apps que abrem de novo pelo .exe; senão nada
# -Open: ignora o ícone ao vivo (o "Abrir" do minimenu traz a janela ou abre o app em vez de clicar no ícone)
function Get-TrayOpenPlan($item, [switch]$Open) {
    $exe = [string]$item.exe
    $file = [IO.Path]::GetFileName($exe).ToLowerInvariant()
    if ($TRAY_OPEN.ContainsKey($file)) {
        $special = $TRAY_OPEN[$file]
        return @{ action = $special.action; url = $special.url }
    }
    if (-not $Open -and $item.live) { return @{ action = 'click' } }
    if ($item.hasWindow) { return @{ action = 'window'; window = [long]$item.window } }
    if ($exe -match '\\windowsapps\\') {
        $aumid = $(if ($item.aumid) { [string]$item.aumid } else { Find-TrayAumid $exe $script:startApps })
        if ($aumid) { return @{ action = 'launch'; aumid = $aumid } }
        return @{ action = 'none' }   # app da Store sem entrada no Menu Iniciar: não dá para abrir daqui
    }
    if ($TRAY_RELAUNCH -contains [IO.Path]::GetFileNameWithoutExtension($exe).ToLowerInvariant()) { return @{ action = 'launch'; exe = $exe } }
    @{ action = 'none' }
}

# ---------- Mandar a lista ----------

function Get-TrayHash([byte[]]$bytes) {
    $sha = [Security.Cryptography.SHA1]::Create()
    try { [BitConverter]::ToString($sha.ComputeHash($bytes)) } finally { $sha.Dispose() }
}

# Chave do ícone: a foto do registro (PNG, mandada uma vez por versão) ou, sem foto, o ícone do .exe (a interface pede)
function Get-TrayIconKey($item) {
    $shot = $item.snapshot
    if ($shot -and $shot.Length -gt 8 -and $shot[0] -eq 0x89 -and $shot[1] -eq 0x50) {
        $hash = Get-TrayHash $shot
        $version = $script:trayShots[$item.id]
        if (-not $version) { $version = @{ hash = ''; n = 0 } }
        if ($version.hash -ne $hash) { $version = @{ hash = $hash; n = $version.n + 1 }; $script:trayShots[$item.id] = $version }
        $key = "app:tray:$($item.id):$($version.n)"
        if (-not $script:imageCache.ContainsKey($key)) { Send-Image $key $shot; $script:imageCache[$key] = $true }
        return $key
    }
    Get-AppIconKey $item.exe
}

# Guarda os planos de abertura e manda a lista à interface, só se mudou desde a última vez
# $full: a lista é a completa (false = só os promovidos, da leitura leve do dock)
function Send-TrayItems($items, [bool]$full = $true) {
    $index = $(if ($full) { @{} } else { $script:trayIndex.Clone() })   # leitura leve: o plano dos itens da lista completa anterior continua valendo até a próxima completa
    $info = $(if ($full) { @{} } else { $script:trayInfo.Clone() })
    $list = @(foreach ($item in $items) {
        $plan = Get-TrayOpenPlan $item
        $index[$item.id] = $plan
        $info[$item.id] = @{ exe = [string]$item.exe; pids = [int[]]@($item.pids); liveKey = $(if ($item.live) { [string]$item.live.Key } else { $null }); menu = [bool]$item.menu; close = [bool]$item.close; openPlan = (Get-TrayOpenPlan $item -Open) }
        @{ id = $item.id; name = $item.name; tooltip = $(if ($item.tooltip) { $item.tooltip } else { $null }); icon = (Get-TrayIconKey $item); open = $plan.action; hasWindow = [bool]$item.hasWindow; promoted = [bool]$item.promoted; menu = [bool]$item.menu; close = [bool]$item.close }
    })
    $script:trayIndex = $index
    $script:trayInfo = $info
    $sig = "$full`n" + (@($list | ForEach-Object { "$($_.id)|$($_.name)|$($_.tooltip)|$($_.icon)|$($_.open)|$($_.hasWindow)|$($_.promoted)|$($_.menu)|$($_.close)" }) -join "`n")
    if ($null -ne $script:traySig -and $sig -eq $script:traySig) { return }
    $script:traySig = $sig
    Send-ToUi @{ type = 'tray'; items = $list; full = $full }
}

# ---------- Leitura em segundo plano ----------

function Start-TrayRead {
    if ($script:trayTask -or -not ('Notch2.Tray.Procs' -as [type])) { return }
    $script:trayTaskFull = $script:trayFull
    if (-not $script:trayFull -and -not (Test-TrayPromotedAllowed $script:notchSettings $script:gameOn $script:fullscreen)) { return }   # leitura leve parada: a interface esconde os ícones nesses casos
    try {
        $script:trayTask = $(if ($script:trayTaskFull) { [Notch2.Tray.Procs]::ReadAsync() } else { [Notch2.Tray.Procs]::ReadPromotedAsync($TRAY_BLOCK_EXES) })
        $trayPoll.Start()
    } catch { Write-NotchLog "Bandeja (ler): $_" }
}

# Busca o resultado sem travar a interface
$trayPoll = New-Object System.Windows.Threading.DispatcherTimer
$trayPoll.Interval = [TimeSpan]::FromMilliseconds(150)
$trayPoll.Add_Tick({
    $task = $script:trayTask
    if (-not $task -or -not $task.IsCompleted) { return }
    $trayPoll.Stop()
    $script:trayTask = $null
    if ($task.IsFaulted) { Write-NotchLog "Bandeja (ler): $($task.Exception.InnerException.Message)"; return }
    if (-not $script:trayWatching -or $script:trayTaskFull -ne $script:trayFull) { return }   # a leitura é de um modo que já não vale
    try {
        $data = $task.Result
        $rev = Get-TrayLiveRevision
        if (-not $script:trayTaskFull -and $data.Sig -and $data.Sig -ceq $script:trayRawSig -and $rev -eq $script:trayLiveRev) { return }   # leitura leve igual à anterior (e a espiã sem novidade): nada a converter nem mandar
        $script:trayRawSig = $(if ($script:trayTaskFull) { $null } else { $data.Sig })
        $script:trayLiveRev = $rev
        $items = @(ConvertTo-TrayItems $data.Entries $data.Procs $script:startApps (Get-TrayLive) (Get-TraySelfPids))
        Request-TrayLive $items
        Send-TrayItems $items $script:trayTaskFull
    } catch { Write-NotchLog "Bandeja: $_" }
})

$trayTimer = New-Object System.Windows.Threading.DispatcherTimer
$trayTimer.Interval = [TimeSpan]::FromSeconds($TRAY_PROMOTED_EVERY_S)
$trayTimer.Add_Tick({ Start-TrayRead })

# Liga ou desliga a leitura (a interface manda trayWatch conforme a lista está à mostra)
# $full: a lista completa está à mostra (a cada 3 s, tudo); false = só o dock, que mostra os promovidos (a cada 5 s, leitura leve)
function Set-TrayWatch([bool]$on, [bool]$full = $true) {
    $script:trayWatching = $on
    if (-not $on) {
        $trayTimer.Stop(); $trayPoll.Stop()
        $script:trayTask = $null
        return
    }
    $script:trayFull = $full
    $trayTimer.Interval = [TimeSpan]::FromSeconds($(if ($full) { $TRAY_EVERY_S } else { $TRAY_PROMOTED_EVERY_S }))
    $trayPoll.Stop()
    $script:trayTask = $null   # leitura em andamento de outro modo: descartada (a próxima já sai no modo certo)
    $script:traySig = $null    # a interface acabou de pedir: manda de novo mesmo sem mudança
    $script:trayRawSig = $null
    if ('Notch2.Tray.Procs' -as [type]) { [Notch2.Tray.Procs]::ForgetKnown() }   # ao ligar, a primeira leitura varre os processos por inteiro
    Update-StartApps           # para achar o app de quem vem da Store (lista guardada por alguns minutos)
    Start-TrayRead
    $trayTimer.Start()
}

# ---------- Abrir ----------

# Clique num item: só vale um id da última lista. Janela vem à frente; o resto abre pelo plano (nunca por texto vindo da interface)
# $mode 'app' = o "Abrir" do minimenu: traz a janela ou abre o app (plano sem o ícone ao vivo); senão o plano da lista (click manda o clique esquerdo ao app)
function Invoke-TrayOpen([string]$id, [string]$mode = '') {
    $plan = $script:trayIndex[$id]
    if (-not $plan) { Write-NotchLog 'Bandeja: item fora da última lista'; return }
    if ($mode -ceq 'app' -and $plan.action -eq 'click') {
        $info = $script:trayInfo[$id]
        if ($info -and $info.openPlan -and $info.openPlan.action -ne 'none') { $plan = $info.openPlan }   # sem janela nem como abrir o app, o clique no ícone é o jeito
    }
    Set-KeyboardMode $false -NoRestore
    try {
        switch ($plan.action) {
            'click'  { if (-not (Send-TrayClick $id 'left')) { Write-NotchLog 'Bandeja: o app não recebeu o clique' } }
            'window' { [void][Notch2.Native]::FocusWindow([IntPtr][long]$plan.window) }
            'url'    { Start-Process -FilePath $plan.url }
            'launch' {
                if ($plan.aumid) { Start-Process -FilePath 'explorer.exe' -ArgumentList "`"shell:AppsFolder\$($plan.aumid)`"" }
                elseif ($plan.exe) { Start-Process -FilePath $plan.exe }
            }
        }   # note (a interface leva à aba Note) e none: nada a fazer aqui
    } catch { Write-NotchLog "Bandeja: não abriu ($($plan.action)): $_" }
}

# ---------- Espiã: ícones ao vivo ----------

# Processos que o "Fechar" nunca toca: este notch e o do WebView2 dele
function Get-TraySelfPids {
    $mine = @($PID)
    try { if ($script:core -and $script:core.BrowserProcessId) { $mine += [int]$script:core.BrowserProcessId } } catch {}
    [int[]]$mine
}

function Test-TraySpyRunning { ('Notch2.TraySpy.Spy' -as [type]) -and [Notch2.TraySpy.Spy]::Running }

# Ícones ao vivo da espiã agora (vazio sem espiã)
function Get-TrayLive { if (Test-TraySpyRunning) { @([Notch2.TraySpy.Spy]::Snapshot()) } else { @() } }

# Revisão da lista de ícones ao vivo (-1 sem espiã): mudou com a lista à mostra = ler de novo
function Get-TrayLiveRevision { if (Test-TraySpyRunning) { [int][Notch2.TraySpy.Spy]::Revision } else { -1 } }

# App rodando sem ícone ao vivo: pede o registro só a ele (TaskbarCreated para os processos dele), no máximo uma vez por minuto
function Request-TrayLive($items) {
    if (-not (Test-TraySpyRunning)) { return }
    $now = [Environment]::TickCount
    foreach ($item in @($items)) {
        if ($item.live) { continue }
        $key = ([string]$item.exe).ToLowerInvariant()
        $last = $script:trayRefreshAt[$key]
        if ($null -ne $last -and ($now - $last) -lt $TRAY_PID_REFRESH_MS -and ($now - $last) -ge 0) { continue }
        $script:trayRefreshAt[$key] = $now
        foreach ($owner in @($item.pids)) { [void][Notch2.TraySpy.Spy]::Refresh($script:trayRefreshMsg, [int]$owner) }
    }
}

# A espiã deve estar ligada? Ajuste dock.menuBandeja (padrão ligado) e o tipo carregado
function Test-TraySpyWanted($settings) {
    if (-not ('Notch2.TraySpy.Spy' -as [type])) { return $false }
    if ($null -eq $settings -or $null -eq $settings.dock) { return $true }
    $settings.dock.menuBandeja -ne $false
}

# Pede aos apps que registrem os ícones de novo (depois de ligar a espiã e quando o Explorer reinicia)
function Invoke-TraySpyRefresh {
    try {
        if (-not (Test-TraySpyRunning)) { return }
        $sent = [Notch2.TraySpy.Spy]::Refresh($script:trayRefreshMsg, 0)
        Write-NotchLog "Bandeja: espião ligado, $sent janelas avisadas"
    } catch { Write-NotchLog "Bandeja (espião, avisar): $_" }
}
$traySpyRefresh = New-Object System.Windows.Threading.DispatcherTimer
$traySpyRefresh.Add_Tick({ $traySpyRefresh.Stop(); Invoke-TraySpyRefresh })

# Explorer reiniciou (TaskbarCreated): a espiã avisa pelo dispatcher (sem timer); ela esquece os ícones e os apps registram de novo
function Invoke-TraySpyWatch {
    try {
        if (-not (Test-TraySpyRunning)) { return }
        if ([Notch2.TraySpy.Spy]::TakeExplorerRestarted()) {
            [Notch2.TraySpy.Spy]::Clear()
            Write-NotchLog 'Bandeja: Explorer reiniciou, pedindo os ícones de novo'
            $traySpyRefresh.Interval = [TimeSpan]::FromMilliseconds($TRAY_SPY_RESTART_MS); $traySpyRefresh.Stop(); $traySpyRefresh.Start()
        }
    } catch { Write-NotchLog "Bandeja (espião, vigia): $_" }
}

# A capacidade trayMenu mudou (espiã ligou ou desligou): refaz o resultado guardado e conta à interface
function Update-TrayMenuCapability {
    if ($script:capsCache) { [void]$script:capsCache.Remove('trayMenu') }
    if ($script:uiReady) { try { Send-Capabilities } catch { Write-NotchLog "Bandeja (capacidade): $_" } }
}

function Start-TraySpy {
    if (-not ('Notch2.TraySpy.Spy' -as [type]) -or (Test-TraySpyRunning)) { return }
    try {
        if (-not [Notch2.TraySpy.Spy]::Start($script:traySpyClass, $script:traySpyReal, [bool]$script:traySpyProduction)) { Write-NotchLog 'Bandeja: o espião não ligou'; return }
        $script:traySpyOn = $true
        $script:trayLiveRev = -1
        $script:trayRefreshAt = @{}
        $traySpyRefresh.Interval = [TimeSpan]::FromMilliseconds($TRAY_SPY_REFRESH_MS); $traySpyRefresh.Stop(); $traySpyRefresh.Start()
        [Notch2.TraySpy.Spy]::SetRestartCallback($win.Dispatcher, [Action]{ Invoke-TraySpyWatch })
        Update-TrayMenuCapability
    } catch { Write-NotchLog "Bandeja (espião, ligar): $_" }
}

function Stop-TraySpy {
    $traySpyRefresh.Stop()
    if (-not ('Notch2.TraySpy.Spy' -as [type])) { return }
    $wasOn = Test-TraySpyRunning
    try { [Notch2.TraySpy.Spy]::Stop() } catch { Write-NotchLog "Bandeja (espião, desligar): $_" }
    $script:traySpyOn = $false
    $script:trayLiveRev = -1
    if ($wasOn) { Write-NotchLog 'Bandeja: espião desligado'; Update-TrayMenuCapability }
}

# Liga ou desliga a espiã conforme o ajuste (ao abrir o notch e ao mudar o ajuste); a lista sem ela não tem menu do app
function Sync-TraySpy {
    if (Test-TraySpyWanted $script:notchSettings) { Start-TraySpy } else { Stop-TraySpy }
}

# ---------- Menu do app e clique ----------

# Posição do cursor em pixels da tela (o notch é por monitor: o mesmo sistema de coordenadas do Windows)
function Get-TrayCursor {
    $point = New-Object Notch2.Native+POINT
    [void][Notch2.Native]::GetCursorPos([ref]$point)
    [pscustomobject]@{ X = [int]$point.X; Y = [int]$point.Y }
}

# Manda o clique do mouse ($kind 'left' | 'right') ao app do item, na posição do cursor; false se o app não pode receber
function Send-TrayClick([string]$id, [string]$kind) {
    $info = $script:trayInfo[$id]
    if (-not $info -or -not $info.liveKey -or -not (Test-TraySpyRunning)) { return $false }
    $icon = @(Get-TrayLive | Where-Object { $_.Key -ceq $info.liveKey }) | Select-Object -First 1   # o ícone mais novo (a janela do app pode ter mudado)
    if (-not $icon -or [long]$icon.CallbackMessage -eq 0) { Write-NotchLog 'Bandeja: o ícone não tem mensagem de retorno'; return $false }
    $at = Get-TrayCursor
    [Notch2.TraySpy.Spy]::SetAnchor([long]$icon.Hwnd, [uint32]$icon.Uid, $at.X - $TRAY_CURSOR_PAD, $at.Y - $TRAY_CURSOR_PAD, $at.X + $TRAY_CURSOR_PAD, $at.Y + $TRAY_CURSOR_PAD)
    [Notch2.TraySpy.Spy]::SendClick([long]$icon.Hwnd, [uint32]$icon.Uid, [uint32]$icon.CallbackMessage, [int]$icon.Version, $kind, $at.X, $at.Y, [bool]$script:trayGrant)
}

# Botão direito num item: abre o menu nativo do app junto do mouse (só id da última lista, com ícone ao vivo)
function Invoke-TrayMenu([string]$id) {
    $info = $script:trayInfo[$id]
    if (-not $info) { Write-NotchLog 'Bandeja: item fora da última lista'; return }
    if (-not $info.menu) { Write-NotchLog 'Bandeja: item sem menu do app'; return }
    Set-KeyboardMode $false -NoRestore
    try { if (-not (Send-TrayClick $id 'right')) { Write-NotchLog 'Bandeja: o app não recebeu o clique direito' } } catch { Write-NotchLog "Bandeja (menu): $_" }
}

# ---------- Fechar ----------

function Send-TrayCloseState([string]$id, [string]$state) { Send-ToUi @{ type = 'trayCloseState'; id = $id; state = $state } }

# Processos de hoje do .exe (lista fresca, só deste .exe), sem os do notch; $null se há anti-cheat rodando (nada é consultado)
function Get-TrayFreshPids([string]$exe) {
    $file = [IO.Path]::GetFileName($exe).ToLowerInvariant()
    $want = New-Object 'System.Collections.Generic.HashSet[string]'; [void]$want.Add($file)
    $block = New-Object 'System.Collections.Generic.HashSet[string]'; foreach ($b in $TRAY_BLOCK_EXES) { [void]$block.Add($b) }
    $blocked = $false
    $groups = [Notch2.Tray.Procs]::SnapshotNamed($want, $block, [ref]$blocked)
    if ($blocked) { return $null }
    $mine = Get-TraySelfPids
    $info = $groups[$exe.ToLowerInvariant()]
    if (-not $info) { return , ([int[]]@()) }   # a vírgula mantém a lista (vazia ou de um só) como lista; $null é só "anti-cheat rodando"
    , ([int[]]@($info.Pids | Where-Object { $mine -notcontains $_ }))
}

# Fechar: pede a cada janela do app que feche (WM_CLOSE, como o taskkill sem /F). Quem responde: trayCloseState closing -> closed | stuck
function Start-TrayClose([string]$id) {
    $info = $script:trayInfo[$id]
    if (-not $info) { Write-NotchLog 'Bandeja: item fora da última lista'; return }
    if (-not $info.close) { Send-TrayCloseState $id 'refused'; return }
    $pids = Get-TrayFreshPids $info.exe
    if ($null -eq $pids) { Send-TrayCloseState $id 'refused'; return }
    if ($pids.Count -eq 0) { Send-TrayCloseState $id 'closed'; return }
    [void][Notch2.Tray.Procs]::PostClose($pids)
    $script:trayClosing[$id] = @{ exe = $info.exe; pids = $pids; since = [Environment]::TickCount; state = 'closing'; stuckAt = 0 }
    Send-TrayCloseState $id 'closing'
    $trayCloseTimer.Start()
    Write-NotchLog "Bandeja: pedido para fechar ($($pids.Count) processos)"
}

# Forçar: só para quem ficou "stuck" há menos de 60 s (nunca um app que a interface inventou). Acesso negado = precisa de admin
function Start-TrayKill([string]$id) {
    $state = $script:trayClosing[$id]
    $info = $script:trayInfo[$id]
    if (-not $info) { Write-NotchLog 'Bandeja: item fora da última lista'; return }
    if (-not $info.close -or -not $state -or $state.state -ne 'stuck' -or ([Environment]::TickCount - $state.stuckAt) -gt $TRAY_KILL_VALID_MS) {
        Write-NotchLog 'Bandeja: forçar recusado'
        Send-TrayCloseState $id 'refused'
        return
    }
    $pids = Get-TrayFreshPids $info.exe
    if ($null -eq $pids) { Send-TrayCloseState $id 'refused'; return }
    $denied = $false
    foreach ($owner in $pids) {
        try { Stop-Process -Id $owner -Force -ErrorAction Stop } catch { if ($_.Exception.Message -match 'denied|negad') { $denied = $true } }
    }
    $script:trayClosing[$id] = @{ exe = $info.exe; pids = $pids; since = [Environment]::TickCount; state = $(if ($denied) { 'denied' } else { 'closing' }); stuckAt = 0 }
    if ($denied) { Send-TrayCloseState $id 'denied'; Write-NotchLog 'Bandeja: forçar negado (precisa de admin)'; return }
    Send-TrayCloseState $id 'closing'
    $trayCloseTimer.Start()
    Write-NotchLog "Bandeja: forçando ($($pids.Count) processos)"
}

# Acompanha os fechamentos (a cada 500 ms): closed quando todos os processos saíram; stuck se passou o tempo. Devolve true se ainda há algum em andamento
function Update-TrayClosing {
    $waiting = $false
    try {
        foreach ($id in @($script:trayClosing.Keys)) {
            $c = $script:trayClosing[$id]
            if ($c.state -ne 'closing') { continue }
            $alive = [Notch2.Tray.Procs]::Alive([int[]]$c.pids, [string]$c.exe)
            if (@($alive).Count -eq 0) { $c.state = 'closed'; Send-TrayCloseState $id 'closed'; $script:traySig = $null; continue }
            if (([Environment]::TickCount - $c.since) -ge $TRAY_CLOSE_WAIT_MS) { $c.state = 'stuck'; $c.stuckAt = [Environment]::TickCount; Send-TrayCloseState $id 'stuck'; continue }
            $waiting = $true
        }
    } catch { Write-NotchLog "Bandeja (fechar): $_" }
    $waiting
}
$trayCloseTimer = New-Object System.Windows.Threading.DispatcherTimer
$trayCloseTimer.Interval = [TimeSpan]::FromMilliseconds(500)
$trayCloseTimer.Add_Tick({ if (-not (Update-TrayClosing)) { $trayCloseTimer.Stop() } })

# Mensagens da interface: trayWatch | trayOpen | trayMenu | trayClose | trayKill
function Invoke-TrayAction($msg) {
    switch ([string]$msg.type) {
        'trayWatch' { Set-TrayWatch ([bool]$msg.on) ($null -eq $msg.full -or [bool]$msg.full) }   # sem "full" = completa (como antes)
        'trayOpen'  { Invoke-TrayOpen ([string]$msg.id) ([string]$msg.mode) }
        'trayMenu'  { Invoke-TrayMenu ([string]$msg.id) }
        'trayClose' { Start-TrayClose ([string]$msg.id) }
        'trayKill'  { Start-TrayKill ([string]$msg.id) }
    }
}

# Desliga a leitura da bandeja e a espiã (ao fechar o notch)
function Stop-TrayWatch { Set-TrayWatch $false; $trayCloseTimer.Stop(); Stop-TraySpy }
