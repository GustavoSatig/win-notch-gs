# ---------- BANDEJA ----------
# Bandeja do Windows no notch: lista os ícones da bandeja que têm app rodando, em Apps › Segundo plano e no menu do "^" do dock.
# Lê só o registro (HKCU\Control Panel\NotifyIconSettings) e os processos (tray.cs); não mexe em nada do Windows.
# A leitura só roda com a interface mostrando a lista (trayWatch): a cada 3 s, numa thread de fundo; só manda quando a lista muda.
# Mensagens: host -> UI { type = 'tray'; items = @(...) } (ver ui\src\lib\tray.ts); UI -> host: trayWatch (liga/desliga a leitura) | trayOpen (clicou num item)
# Usa: Write-NotchLog, Send-ToUi, Send-Image, Get-AppIconKey, Set-KeyboardMode, Update-StartApps, Get-DockPackageFamily,
#      $script:startApps, $script:imageCache, [Notch2.Native] (do notch2.ps1 e do dock.ps1)
if ($script:csBundled -notcontains 'tray.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'tray.cs'))) } catch { Write-NotchLog "Bandeja (compilar): $_" } }

$TRAY_EVERY_S = 3   # leitura da bandeja enquanto a lista está à mostra

# O que o clique faz com apps que precisam de tratamento próprio (nome do .exe em minúsculas)
$TRAY_OPEN = @{
    'tailscale-ipn.exe' = @{ action = 'note' }                                      # leva à aba Note (o Tailscale mora lá)
    'steam.exe'         = @{ action = 'url'; url = 'steam://open/main' }            # traz a janela da Steam (ela abre por um processo auxiliar)
    'spotify.exe'       = @{ action = 'url'; url = 'spotify:' }
}
# Apps comuns que abrem a janela de novo quando o .exe roda outra vez (nome do .exe sem extensão, minúsculas)
$TRAY_RELAUNCH = 'discord', 'docker desktop', 'notion', 'epicgameslauncher', 'faceit', 'teamspeak', 'razerappengine', 'onedrive'

$script:trayWatching = $false
$script:trayTask     = $null    # leitura em segundo plano (Task<TrayData>)
$script:traySig      = $null   # assinatura da última lista mandada
$script:trayIndex    = @{}      # id -> plano de abertura da última lista (só o host sabe; só esses ids são aceitos)
$script:trayShots    = @{}      # id -> @{ hash; n }: versão da foto do ícone (muda quando o Windows troca a foto)
$script:trayNames    = @{}      # .exe -> descrição do arquivo ('' se não tem)

# ---------- Funções puras (recebem os dados e devolvem o resultado) ----------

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

# Ícones da bandeja (registro) + processos rodando -> itens da lista, em ordem de nome.
#   $entries   Notch2.Tray.TrayEntry (ou igual): Id, Exe, Tooltip, Snapshot, Promoted
#   $procs     .exe em minúsculas -> @{ Pids; MainWindow }
#   $startApps apps do Menu Iniciar @{ id; name } (acha o app de quem vem da Store)
# Fica só quem tem .exe rodando, fora da pasta do Windows e do notch/PowerShell; um item por .exe (o registro guarda um por versão)
function ConvertTo-TrayItems($entries, $procs, $startApps) {
    $windowsDir = ([string]$env:WINDIR).TrimEnd('\').ToLowerInvariant() + '\'
    $best = @{}   # .exe em minúsculas -> @{ entry; score }
    foreach ($e in @($entries) | Sort-Object { [string]$_.Id }) {
        $exe = [string]$e.Exe
        if (-not $exe -or $exe -notmatch '\.exe$') { continue }
        $key = $exe.ToLowerInvariant()
        if ($key.StartsWith($windowsDir) -or (Test-TraySelf $exe) -or -not $procs.ContainsKey($key)) { continue }
        # entre as versões do mesmo .exe, a que tem dica e foto
        $score = $(if ($e.Tooltip) { 4 } else { 0 }) + $(if ($e.Snapshot) { 2 } else { 0 }) + $(if ($e.Promoted) { 1 } else { 0 })
        if (-not $best.ContainsKey($key) -or $score -gt $best[$key].score) { $best[$key] = @{ entry = $e; score = $score } }
    }
    $items = @(foreach ($key in $best.Keys) {
        $e = $best[$key].entry
        $exe = [string]$e.Exe
        $window = [long]$procs[$key].MainWindow
        $tip = (([string]$e.Tooltip) -replace '\s*[\r\n]+\s*', ' · ').Trim()
        $store = Find-TrayStartApp $exe $startApps
        # nome: o do Menu Iniciar (app da Store: a descrição do .exe costuma ser o nome do arquivo, "WhatsApp.Root");
        # senão a descrição do .exe; depois a dica; por fim o nome do .exe
        $name = $(if ($store) { [string]$store.name } else { $null })
        if (-not $name) { $name = Get-TrayExeLabel $exe }
        if (-not $name) { $name = $tip }
        if (-not $name) { $name = [IO.Path]::GetFileNameWithoutExtension($exe) }
        @{ id = [string]$e.Id; name = $name; tooltip = $tip; exe = $exe; snapshot = $e.Snapshot; hasWindow = ($window -ne 0); window = $window; aumid = $(if ($store) { [string]$store.id } else { $null }) }
    })
    @($items | Sort-Object { $_.name.ToLowerInvariant() }, { $_.id })
}

# O que o clique no item faz: @{ action = window | launch | url | note | none; window; url; aumid; exe }
# Ordem: tabela dos casos especiais; app com janela (traz à frente); app da Store (abre pelo Menu Iniciar); apps que abrem de novo pelo .exe; senão nada
function Get-TrayOpenPlan($item) {
    $exe = [string]$item.exe
    $file = [IO.Path]::GetFileName($exe).ToLowerInvariant()
    if ($TRAY_OPEN.ContainsKey($file)) {
        $special = $TRAY_OPEN[$file]
        return @{ action = $special.action; url = $special.url }
    }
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
function Send-TrayItems($items) {
    $index = @{}
    $list = @(foreach ($item in $items) {
        $plan = Get-TrayOpenPlan $item
        $index[$item.id] = $plan
        @{ id = $item.id; name = $item.name; tooltip = $(if ($item.tooltip) { $item.tooltip } else { $null }); icon = (Get-TrayIconKey $item); open = $plan.action; hasWindow = [bool]$item.hasWindow }
    })
    $script:trayIndex = $index
    $sig = (@($list | ForEach-Object { "$($_.id)|$($_.name)|$($_.tooltip)|$($_.icon)|$($_.open)|$($_.hasWindow)" }) -join "`n")
    if ($null -ne $script:traySig -and $sig -eq $script:traySig) { return }
    $script:traySig = $sig
    Send-ToUi @{ type = 'tray'; items = $list }
}

# ---------- Leitura em segundo plano ----------

function Start-TrayRead {
    if ($script:trayTask -or -not ('Notch2.Tray.Procs' -as [type])) { return }
    try { $script:trayTask = [Notch2.Tray.Procs]::ReadAsync(); $trayPoll.Start() } catch { Write-NotchLog "Bandeja (ler): $_" }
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
    if (-not $script:trayWatching) { return }
    try {
        $data = $task.Result
        Send-TrayItems @(ConvertTo-TrayItems $data.Entries $data.Procs $script:startApps)
    } catch { Write-NotchLog "Bandeja: $_" }
})

$trayTimer = New-Object System.Windows.Threading.DispatcherTimer
$trayTimer.Interval = [TimeSpan]::FromSeconds($TRAY_EVERY_S)
$trayTimer.Add_Tick({ Start-TrayRead })

# Liga ou desliga a leitura (a interface manda trayWatch conforme a lista está à mostra)
function Set-TrayWatch([bool]$on) {
    $script:trayWatching = $on
    if (-not $on) {
        $trayTimer.Stop(); $trayPoll.Stop()
        $script:trayTask = $null
        return
    }
    $script:traySig = $null   # a interface acabou de abrir a lista: manda de novo mesmo sem mudança
    Update-StartApps       # para achar o app de quem vem da Store (lista guardada por alguns minutos)
    Start-TrayRead
    $trayTimer.Start()
}

# ---------- Abrir ----------

# Clique num item: só vale um id da última lista. Janela vem à frente; o resto abre pelo plano (nunca por texto vindo da interface)
function Invoke-TrayOpen([string]$id) {
    $plan = $script:trayIndex[$id]
    if (-not $plan) { Write-NotchLog 'Bandeja: item fora da última lista'; return }
    Set-KeyboardMode $false -NoRestore
    try {
        switch ($plan.action) {
            'window' { [void][Notch2.Native]::FocusWindow([IntPtr][long]$plan.window) }
            'url'    { Start-Process -FilePath $plan.url }
            'launch' {
                if ($plan.aumid) { Start-Process -FilePath 'explorer.exe' -ArgumentList "`"shell:AppsFolder\$($plan.aumid)`"" }
                elseif ($plan.exe) { Start-Process -FilePath $plan.exe }
            }
        }   # note (a interface leva à aba Note) e none: nada a fazer aqui
    } catch { Write-NotchLog "Bandeja: não abriu ($($plan.action)): $_" }
}

# Mensagens da interface: trayWatch | trayOpen
function Invoke-TrayAction($msg) {
    switch ([string]$msg.type) {
        'trayWatch' { Set-TrayWatch ([bool]$msg.on) }
        'trayOpen'  { Invoke-TrayOpen ([string]$msg.id) }
    }
}

# Desliga a leitura da bandeja (ao fechar o notch)
function Stop-TrayWatch { Set-TrayWatch $false }
