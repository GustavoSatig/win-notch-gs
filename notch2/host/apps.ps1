# Usa:       Send-ToUi, Send-Image e Set-KeyboardMode (window.ps1); $script:imageCache (media.ps1); Notch2.Native; Notch2.FolderWatch (watchers.cs); $win, Write-NotchLog e $DATA (notch2.ps1); apps.cs, app-actions.cs
# Expõe:     Update-StartApps, Get-AppIconKey, Get-PinnedApps, Move-PinnedApp, Get-ExeName, Set-AppsWatch, Invoke-AppsAction, Stop-AppsExtras, $APPS_MAX_PINNED (o dock.ps1 regrava com 24 depois), $appsTimer
# Mensagens: appsWatch, appIcons, appLaunch, windowFocus, appPin, appPinMove (dock.ps1 com o dockPinMove, ou o menu da aba Apps), appInfo, appAction
# ---------- APPS ----------
# Aba Apps: apps fixados, janelas abertas (clique traz para frente) e busca nos apps do Menu Iniciar.
# Abre só apps da lista do Iniciar (shell:AppsFolder) e foca só janelas da lista enviada; fixados ficam no LOCALAPPDATA
if ($script:csBundled -notcontains 'apps.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'apps.cs'))) } catch { Write-NotchLog "Apps (compilar): $_" } }
if ($script:csBundled -notcontains 'app-actions.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'app-actions.cs'))) } catch { Write-NotchLog "Apps (ações, compilar): $_" } }
$APPS_FILE       = Join-Path $DATA 'apps.json'   # fixados: [ { id, name } ]
$APPS_SEEN_FILE  = Join-Path $DATA 'apps-vistos.json'   # apps do Iniciar já vistos: { formato: 1, ids: { <AppID>: 0 | ms da 1ª vez } } (0 = conhecido ou já aberto)
$APPS_NEW_DAYS   = 7                             # dias que o selo "Novo" fica, se o app não for aberto
$APP_ICONS_PER_TURN = 2                          # ícones codificados por volta da fila (cada um custa ~16 ms na thread da janela)
$APPS_ACTIONS    = 'admin', 'folder', 'uninstall'   # ações do menu do botão direito (lista fixa)
$APPS_WATCH_DIRS = @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('CommonPrograms'))   # pastas dos atalhos do Iniciar (usuário e todos)
$APPS_RELOAD_MS  = 2000                          # espera depois de um atalho mudar, antes de reler (o Windows demora a listar)
$APPS_MAX_PINNED = 16                            # fixados no máximo
$APPS_LIST_MIN   = 10                            # minutos que a lista do Iniciar vale antes de ler de novo
$APPS_SETTLE_S   = 20, 40, 60, 120               # segundos entre as releituras da abertura (logo após o login o Windows entrega a lista vazia ou pela metade)
$APP_ICON_PX     = 64                            # tamanho dos ícones em pixels

$script:startApps     = @()   # [ @{ id; name } ] do Get-StartApps
$script:startAppIds   = @{}   # id -> nome
$script:startAppsAt   = [datetime]::MinValue
$script:appsWatching  = $false   # aba Apps aberta: lista nova vai para a tela na hora
$script:appsEmptyLogged = $false   # já avisou no log que a lista veio vazia
$script:appsSettle    = @{ step = 0; same = 0; count = 0 }   # releituras da abertura: quantas já foram, quantas seguidas vieram iguais e o total da última
$script:iconSources   = @{}   # chave do ícone -> nome que o Windows entende (shell:AppsFolder\... ou .exe)
$script:windowIds     = @{}   # janelas da última lista (só elas podem ser focadas)
$script:windowsSig    = ''
$script:exeNames      = @{}   # .exe -> nome do app (descrição do arquivo)
$script:iconQueue     = New-Object System.Collections.Generic.Queue[string]   # ícones pedidos esperando a vez
$script:iconQueued    = @{}   # chaves que estão na fila (pedido repetido não entra de novo)
$script:seenApps      = $null   # id -> 0 | ms (apps-vistos.json); $null = ainda não há base
$script:seenLoaded    = $false
$script:appsSettled   = $false   # as releituras da abertura acabaram: só daqui em diante a base dos "Novos" é gravada
$script:appUser       = $null   # @{ name; photo } lido uma vez por execução
$script:appsFolderWatches = @()   # vigias das pastas de atalhos do Iniciar
$script:adminTasks    = New-Object System.Collections.Generic.List[object]   # "abrir como administrador" em andamento

# Apps do Menu Iniciar (os da Store também); ~0,5 s, então fica guardada por alguns minutos.
# Lista vazia nunca é guardada: fica a anterior e a próxima chamada lê de novo
function Update-StartApps([switch]$Force) {
    if (-not $Force -and ((Get-Date) - $script:startAppsAt).TotalMinutes -lt $APPS_LIST_MIN) { return }
    try {
        $list = @(Get-StartApps | Where-Object { $_.AppID -and $_.Name } | ForEach-Object { @{ id = [string]$_.AppID; name = [string]$_.Name } })
        if (-not $list.Count) {
            if (-not $script:appsEmptyLogged) { $script:appsEmptyLogged = $true; Write-NotchLog 'Apps: o Windows devolveu o Menu Iniciar vazio; tento de novo' }   # uma linha só, não uma por tentativa
            return
        }
        $script:startApps = $list
        $script:startAppIds = @{}
        foreach ($a in $script:startApps) { $script:startAppIds[$a.id] = $a.name }
        $script:startAppsAt = Get-Date
    } catch { Write-NotchLog "Apps: não deu para ler o Menu Iniciar ($_)" }
}

# Chave do ícone de um app do Iniciar ou de um .exe (a interface pede os que vai mostrar)
function Get-AppIconKey([string]$parsing) {
    $key = "app:$parsing"
    $script:iconSources[$key] = $parsing
    $key
}

# Codifica e manda um ícone (uma vez por chave)
function Send-AppIcon([string]$key) {
    $ok = $false
    try {
        $w = 0; $h = 0
        $px = [Notch2.Apps.Icons]::Pixels($script:iconSources[$key], $APP_ICON_PX, [ref]$w, [ref]$h)
        if ($px) {
            $bmp = [System.Windows.Media.Imaging.BitmapSource]::Create($w, $h, 96, 96, [System.Windows.Media.PixelFormats]::Pbgra32, $null, $px, $w * 4)
            $enc = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
            $enc.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($bmp))
            $mem = New-Object System.IO.MemoryStream
            $enc.Save($mem)
            Send-Image $key $mem.ToArray()
            $ok = $true
        }
    } catch { Write-NotchLog "Apps (ícone): $_" }
    $script:imageCache[$key] = $ok
}

# Põe os ícones pedidos na fila (só chaves conhecidas; uma vez cada). A foto do usuário ('app:user') sai com a lista, não por aqui
function Send-AppIcons($keys) {
    foreach ($key in @($keys)) {
        $key = [string]$key
        if ($key -eq 'app:user' -or -not $script:iconSources.ContainsKey($key) -or $script:imageCache.ContainsKey($key) -or $script:iconQueued.ContainsKey($key)) { continue }
        $script:iconQueued[$key] = $true
        $script:iconQueue.Enqueue($key)
    }
    if ($script:iconQueue.Count) { $iconTimer.Start() }
}

# Uma volta da fila: no máximo $APP_ICONS_PER_TURN ícones, para a janela continuar respondendo; vazia, o timer para
function Step-AppIconQueue {
    $done = 0
    while ($done -lt $APP_ICONS_PER_TURN -and $script:iconQueue.Count) {
        $key = $script:iconQueue.Dequeue()
        $script:iconQueued.Remove($key)
        if ($script:imageCache.ContainsKey($key)) { continue }
        Send-AppIcon $key
        $done++
    }
    if (-not $script:iconQueue.Count) { $iconTimer.Stop() }
}

# ---------- "NOVO" ----------
# App novo = não estava na última lista vista (apps-vistos.json). A primeira leitura vira a base, sem nenhum "Novo"; id nunca sai da base
function Get-AppsNowMs { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }

# Link (http...) e desinstalador nunca ganham selo
function Test-AppCanBeNew($app) {
    -not (Test-AppIsLink ([string]$app.id)) -and [string]$app.name -notmatch 'uninstall|desinstalar'
}

function Test-AppIsLink([string]$id) { $id -match '^[a-z][a-z0-9+.\-]*://' }

# Base atualizada com os apps de agora (id -> 0 | ms), ou $null quando nada muda. $seen = $null: não há base. Pura
function Update-SeenApps($seen, $apps, [long]$nowMs) {
    $list = @($apps)
    if (-not $list.Count) { return $null }
    $first = ($null -eq $seen)
    $next = @{}
    if (-not $first) { foreach ($entry in $seen.GetEnumerator()) { $next[$entry.Key] = $entry.Value } }
    $changed = $first
    foreach ($a in $list) {
        $id = [string]$a.id
        if (-not $id -or $next.ContainsKey($id)) { continue }
        $value = [long]0
        if (-not $first -and (Test-AppCanBeNew $a)) { $value = $nowMs }
        $next[$id] = $value
        $changed = $true
    }
    if ($changed) { return $next }
    $null
}

function Test-AppIsNew($seen, $app, [long]$nowMs) {
    if ($null -eq $seen) { return $false }
    $at = [long]$seen[[string]$app.id]   # fora da base = 0
    $at -gt 0 -and ($nowMs - $at) -lt ($APPS_NEW_DAYS * 86400000) -and (Test-AppCanBeNew $app)
}

# Arquivo ausente, vazio ou corrompido = $null (começa uma base nova)
function Read-SeenApps {
    try {
        if (-not (Test-Path -LiteralPath $APPS_SEEN_FILE)) { return $null }
        $data = [IO.File]::ReadAllText($APPS_SEEN_FILE) | ConvertFrom-Json
        if ([int]$data.formato -ne 1 -or $data.ids -isnot [Management.Automation.PSCustomObject]) { return $null }
        $seen = @{}
        foreach ($p in $data.ids.PSObject.Properties) { $seen[$p.Name] = [long]$p.Value }
        if ($seen.get_Count()) { return $seen }
    } catch { Write-NotchLog "Apps (vistos): arquivo ilegível, começo uma base nova ($_)" }
    $null
}

function Save-SeenApps($seen) {
    try {
        $null = New-Item -ItemType Directory -Force -Path $DATA
        [IO.File]::WriteAllText($APPS_SEEN_FILE, (ConvertTo-Json @{ formato = 1; ids = $seen } -Compress), (New-Object Text.UTF8Encoding $false))
    } catch { Write-NotchLog "Apps (vistos): não gravou ($_)" }
}

function Get-SeenApps {
    if (-not $script:seenLoaded) { $script:seenApps = Read-SeenApps; $script:seenLoaded = $true }
    $script:seenApps
}

# Registra na base os apps que apareceram. Só depois das releituras da abertura (logo após o login a lista vem pela metade).
# $true = a base mudou
function Sync-SeenApps {
    if (-not $script:appsSettled -or -not $script:startApps.Count) { return $false }
    $next = Update-SeenApps (Get-SeenApps) $script:startApps (Get-AppsNowMs)
    if ($null -eq $next) { return $false }
    $script:seenApps = $next
    Save-SeenApps $next
    $true
}

# Abriu o app pelo notch: tira o selo. Sem base ainda, não cria uma (ficaria pela metade)
function Clear-AppNew([string]$id) {
    $seen = Get-SeenApps
    if ($null -eq $seen -or ($seen.ContainsKey($id) -and [long]$seen[$id] -eq 0)) { return }
    $seen[$id] = [long]0
    Save-SeenApps $seen
}

# ---------- USUÁRIO ----------
# Nome completo (senão o nome de login) e foto da conta: só leitura, uma vez por execução, e só vão para a interface deste PC
function Get-AppUser {
    if ($null -ne $script:appUser) { return $script:appUser }
    $name = ''; $photo = ''; $sid = ''
    try {
        $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        $name = [string](& $script:APP_RUNNERS.fullName $sid)
    } catch { Write-NotchLog "Apps (nome do usuário): $_" }
    if ([string]::IsNullOrWhiteSpace($name)) { $name = [Environment]::UserName }
    try { if ($sid) { $photo = [string](& $script:APP_RUNNERS.photo $sid) } } catch { Write-NotchLog "Apps (foto do usuário): $_" }
    $script:appUser = @{ name = $name.Trim(); photo = $photo }
    $script:appUser
}

# O { name; picture } do appList; a foto vai antes, pela mensagem image, com a chave 'app:user' (o espelho do celular não leva 'app:*')
function Get-AppUserCard {
    $user = Get-AppUser
    if ($user.photo -and -not $script:imageCache.ContainsKey('app:user')) {
        $ok = $false
        try {
            if ([IO.File]::Exists($user.photo) -and (New-Object IO.FileInfo($user.photo)).Length -lt 1MB) { Send-Image 'app:user' ([IO.File]::ReadAllBytes($user.photo)); $ok = $true }
        } catch { Write-NotchLog "Apps (foto do usuário): $_" }
        $script:imageCache['app:user'] = $ok
    }
    $picture = $null
    if ($script:imageCache['app:user']) { $picture = 'app:user' }
    @{ name = $user.name; picture = $picture }
}

# ---------- MENU DO BOTÃO DIREITO ----------
# Programa do app no disco ('' = não há: app da Store, link ou atalho de algo que sumiu). O caminho nunca vai para a interface
function Get-AppFile([string]$id) {
    $path = ''
    try { $path = [string](& $script:APP_RUNNERS.target $id)[0] } catch { Write-NotchLog "Apps (alvo): $_" }
    if ($path -and [IO.File]::Exists($path)) { return $path }
    ''
}

# Tela de desinstalar do Windows: a do app, se for da Store (PFN = o que vem antes do "!"), senão a lista
function Get-AppUninstallUri([string]$id) {
    $family = ($id -split '!')[0]
    if ($id.Contains('!') -and $family -cmatch '^[A-Za-z0-9.\-]+_[a-z0-9]{13}\z') { return "ms-settings:appsfeatures-app?$family" }
    'ms-settings:appsfeatures'
}

# Que linhas o menu do app mostra (responde o appInfo; id fora da lista = nenhuma)
function Send-AppInfo([string]$id) {
    $admin = $false; $folder = $false; $uninstall = $false
    if ($script:startAppIds.ContainsKey($id)) {
        $file = Get-AppFile $id
        $folder = [bool]$file
        $admin = [bool]($file -match '\.(exe|msc)\z')
        $uninstall = -not (Test-AppIsLink $id)
    }
    Send-ToUi @{ type = 'appInfo'; id = $id; admin = $admin; folder = $folder; uninstall = $uninstall }
}

# Ação do menu: só as de $APPS_ACTIONS e só em app da lista do Iniciar. Desinstalar apenas abre a tela do Windows
function Invoke-AppMenuAction([string]$id, [string]$action) {
    if ($APPS_ACTIONS -cnotcontains $action) { Write-NotchLog 'Apps: ação desconhecida'; return }
    if (-not $script:startAppIds.ContainsKey($id)) { Write-NotchLog 'Apps: app fora da lista do Iniciar'; return }
    $argument = $null
    switch -CaseSensitive ($action) {
        'admin'     { if ((Get-AppFile $id) -match '\.(exe|msc)\z') { $argument = $id } }
        'folder'    { $file = Get-AppFile $id; if ($file) { $argument = $file } }
        'uninstall' { if (-not (Test-AppIsLink $id)) { $argument = Get-AppUninstallUri $id } }
    }
    if ($null -eq $argument) { Write-NotchLog "Apps: $action não vale para $($script:startAppIds[$id])"; return }
    Set-KeyboardMode $false -NoRestore   # antes do pedido do Windows: o notch solta o teclado
    try { & $script:APP_RUNNERS[$action] $argument } catch { Write-NotchLog "Apps ($action): $_" }
}

# O que mexe no Windows, num lugar só (os testes trocam por gravadores)
$script:APP_RUNNERS = @{
    launch    = { param($id) Start-Process -FilePath 'explorer.exe' -ArgumentList "`"shell:AppsFolder\$id`"" }
    target    = { param($id) [Notch2.AppActions]::Target($id) }   # [caminho, argumentos]
    admin     = { param($id) Add-AppAdminTask ([Notch2.AppActions]::RunAsAdminAsync($id)) }
    folder    = { param($path) [void][Diagnostics.Process]::Start('explorer.exe', ('/select,"' + $path + '"')) }
    uninstall = { param($uri) Start-Process -FilePath $uri }
    fullName  = { param($sid) (Get-CimInstance Win32_UserAccount -Filter "LocalAccount=True AND SID='$sid'" -OperationTimeoutSec 3).FullName }
    photo     = {
        param($sid)
        $key = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey("SOFTWARE\Microsoft\Windows\CurrentVersion\AccountPicture\Users\$sid")
        if ($key) { try { [string]$key.GetValue('Image96') } finally { $key.Close() } }
    }
}

# O pedido de administrador roda numa thread própria; aqui só se confere o resultado depois (1223 = o usuário cancelou, não é erro)
function Add-AppAdminTask($task) {
    $script:adminTasks.Add($task)
    $adminTimer.Start()
}

function Complete-AppAdminTasks {
    for ($i = $script:adminTasks.Count - 1; $i -ge 0; $i--) {
        $task = $script:adminTasks[$i]
        if (-not $task.IsCompleted) { continue }
        if ($task.IsFaulted) { Write-NotchLog "Apps (administrador): $($task.Exception.InnerException.Message)" }
        elseif ($task.Result -ne 0 -and $task.Result -ne 1223) { Write-NotchLog "Apps: não abriu como administrador (erro $($task.Result))" }
        $script:adminTasks.RemoveAt($i)
    }
    if (-not $script:adminTasks.Count) { $adminTimer.Stop() }
}

# ---------- ATALHOS DO INICIAR MUDARAM ----------
# App instalado ou removido: a lista guardada deixa de valer; com a aba aberta, relê em 2 s (app da Store segue os $APPS_LIST_MIN)
function Request-AppsReload {
    $script:startAppsAt = [datetime]::MinValue
    if ($script:appsWatching) { $appsReloadTimer.Stop(); $appsReloadTimer.Start() }
}

function Start-AppsFolderWatch {
    if ($script:appsFolderWatches.Count -or -not $win -or -not ('Notch2.FolderWatch' -as [type])) { return }
    $script:appsFolderWatches = @(foreach ($dir in $APPS_WATCH_DIRS) {
        if (-not $dir -or -not [IO.Directory]::Exists($dir)) { continue }
        try { New-Object Notch2.FolderWatch($dir, '*.lnk', $true, $win.Dispatcher, [Action]{ Request-AppsReload }) } catch { Write-NotchLog "Apps (vigia dos atalhos): $_" }
    })
}

# Notch fechando: para a fila, os timers e as vigias
function Stop-AppsExtras {
    $iconTimer.Stop(); $appsReloadTimer.Stop(); $adminTimer.Stop()
    $script:iconQueue.Clear(); $script:iconQueued = @{}
    foreach ($w in $script:appsFolderWatches) { try { $w.Dispose() } catch {} }
    $script:appsFolderWatches = @()
}

function Get-PinnedApps {
    try {
        if (Test-Path $APPS_FILE) {
            $data = Get-Content $APPS_FILE -Raw -Encoding UTF8 | ConvertFrom-Json   # na variável: o PowerShell 5.1 não desmonta o array no pipe
            return @($data | Where-Object { $_.id })
        }
    } catch {}
    @()
}

function Save-PinnedApps($pinned) {
    $null = New-Item -ItemType Directory -Force -Path $DATA
    [IO.File]::WriteAllText($APPS_FILE, (ConvertTo-Json @($pinned) -Compress), (New-Object Text.UTF8Encoding $false))
}

# Muda a ordem dos fixados: o app $id vai para antes do app $beforeId ('' = vai para o fim). Pura: recebe a lista de apps.json e devolve a lista nova,
# ou $null quando nada muda (id ou destino fora da lista, destino igual ao próprio app, já estava nessa posição). Nunca cria nem tira fixado
function Move-PinnedApp($pinned, [string]$id, [string]$beforeId) {
    $items = @($pinned)
    $ids = @($items | ForEach-Object { [string]$_.id })
    $from = -1; $target = -1
    for ($i = 0; $i -lt $ids.Count; $i++) {
        if ($from -lt 0 -and $ids[$i] -ceq $id) { $from = $i }
        if ($target -lt 0 -and $beforeId -and $ids[$i] -ceq $beforeId) { $target = $i }
    }
    if ($from -lt 0 -or $target -eq $from) { return $null }
    if ($beforeId -and $target -lt 0) { return $null }
    $rest = New-Object System.Collections.Generic.List[object]
    for ($i = 0; $i -lt $items.Count; $i++) { if ($i -ne $from) { $rest.Add($items[$i]) } }
    $at = $(if ($beforeId) { $target - $(if ($target -gt $from) { 1 } else { 0 }) } else { $rest.Count })   # posição do destino depois de tirar o app
    $rest.Insert($at, $items[$from])
    if ($at -eq $from) { return $null }
    return , $rest.ToArray()
}

# Uma releitura da abertura. Devolve os segundos até a próxima, ou 0 quando acabou: duas leituras seguidas iguais, ou todas feitas.
# Vazia até o fim: continua no último intervalo. Em jogo ou tela cheia não lê, só espera
function Step-AppsSettle {
    $s = $script:appsSettle
    $last = $APPS_SETTLE_S[$APPS_SETTLE_S.Count - 1]
    if ($script:gameOn -or $script:fullscreen) { return $last }
    Update-StartApps -Force
    $count = $script:startApps.Count
    $s.step++
    if ($count -and $count -eq $s.count) { $s.same++ } else {
        $s.same = 0
        if ($count) { Write-NotchLog "Apps: $count no Menu Iniciar" }
        if ($count -and $script:appsWatching) { Send-AppList }
    }
    $s.count = $count
    if ($count -and ($s.same -ge 2 -or $s.step -ge $APPS_SETTLE_S.Count)) { return 0 }
    $APPS_SETTLE_S[[math]::Min($s.step, $APPS_SETTLE_S.Count - 1)]
}

function Send-AppList {
    $seen = Get-SeenApps
    $now = Get-AppsNowMs
    $apps = @(foreach ($a in $script:startApps) { @{ id = $a.id; name = $a.name; icon = (Get-AppIconKey "shell:AppsFolder\$($a.id)"); isNew = [bool](Test-AppIsNew $seen $a $now) } })
    $pinned = @(foreach ($p in Get-PinnedApps) {
        @{ id = [string]$p.id; name = [string]$p.name; icon = (Get-AppIconKey "shell:AppsFolder\$($p.id)"); missing = -not $script:startAppIds.ContainsKey([string]$p.id) }
    })
    $user = Get-AppUserCard
    Send-ToUi @{ type = 'appList'; apps = $apps; pinned = $pinned; user = $user }
}

# Nome do app de uma janela: a descrição do .exe (ex.: "Visual Studio Code"); sem descrição, o nome do arquivo
function Get-ExeName([string]$path) {
    if (-not $path) { return '' }
    if (-not $script:exeNames.ContainsKey($path)) {
        $name = try { [Diagnostics.FileVersionInfo]::GetVersionInfo($path).FileDescription } catch { $null }
        if (-not $name) { $name = [IO.Path]::GetFileNameWithoutExtension($path) }
        $name = "$name" -replace ' (Internet Browser|Host)$', ''   # "Opera GX Internet Browser" -> "Opera GX"
        $script:exeNames[$path] = "$name".Trim()
    }
    $script:exeNames[$path]
}

# Janelas abertas (mais recente primeiro); só manda quando muda
function Send-Windows([switch]$Force) {
    $list = try { [Notch2.Apps.Windows]::List($PID) } catch { @() }
    $windows = @(foreach ($w in $list) {
        $app = Get-ExeName $w.Path
        $source = $w.Path
        # Apps da Store rodam dentro do ApplicationFrameHost: acha o app do Iniciar pelo título da janela
        if ($w.Path -match '\\ApplicationFrameHost\.exe$') {
            $match = $script:startApps | Where-Object { $w.Title -eq $_.name -or $w.Title.EndsWith("- $($_.name)") } | Sort-Object { $_.name.Length } -Descending | Select-Object -First 1
            if ($match) { $app = $match.name; $source = "shell:AppsFolder\$($match.id)" }
        }
        @{ id = [string]$w.Handle; title = $w.Title; app = $app; icon = $(if ($source) { Get-AppIconKey $source } else { $null }) }
    })
    $sig = ($windows | ForEach-Object { "$($_.id)|$($_.title)" }) -join "`n"
    if (-not $Force -and $sig -eq $script:windowsSig) { return }
    $script:windowsSig = $sig
    $script:windowIds = @{}
    foreach ($w in $windows) { $script:windowIds[$w.id] = $true }
    Send-ToUi @{ type = 'windows'; windows = $windows }
}

$appsTimer = New-Object System.Windows.Threading.DispatcherTimer
$appsTimer.Interval = [TimeSpan]::FromSeconds(1.5)
$appsTimer.Add_Tick({
    if (-not $script:startApps.Count) { Update-StartApps; if ($script:startApps.Count) { Send-AppList } }   # aba aberta e ainda sem lista: tenta até vir
    Send-Windows
})

# Fila de ícones: prioridade de segundo plano, para pintar e cliques passarem na frente
$iconTimer = New-Object System.Windows.Threading.DispatcherTimer -ArgumentList ([System.Windows.Threading.DispatcherPriority]::Background)
$iconTimer.Interval = [TimeSpan]::FromMilliseconds(15)
$iconTimer.Add_Tick({ try { Step-AppIconQueue } catch { $iconTimer.Stop(); Write-NotchLog "Apps (ícones): $_" } })

# Releitura depois que um atalho mudou (uma vez)
$appsReloadTimer = New-Object System.Windows.Threading.DispatcherTimer
$appsReloadTimer.Interval = [TimeSpan]::FromMilliseconds($APPS_RELOAD_MS)
$appsReloadTimer.Add_Tick({
    $appsReloadTimer.Stop()
    if (-not $script:appsWatching) { return }
    try { Update-StartApps; [void](Sync-SeenApps); Send-AppList } catch { Write-NotchLog "Apps (atalhos mudaram): $_" }
})

# Resultado do "abrir como administrador"
$adminTimer = New-Object System.Windows.Threading.DispatcherTimer
$adminTimer.Interval = [TimeSpan]::FromMilliseconds(500)
$adminTimer.Add_Tick({ try { Complete-AppAdminTasks } catch { $adminTimer.Stop(); Write-NotchLog "Apps (administrador): $_" } })

# Uma volta das releituras da abertura. Quando elas acabam (0), a base dos "Novos" passa a valer
function Invoke-AppsSettleTick {
    $next = 0; $done = $false
    try { $next = Step-AppsSettle; $done = ($next -eq 0) } catch { Write-NotchLog "Apps (releitura): $_" }
    if ($next -gt 0) { $appsSettleTimer.Interval = [TimeSpan]::FromSeconds($next) } else { $appsSettleTimer.Stop() }
    if ($done) { $script:appsSettled = $true }
    try {
        Start-AppsFolderWatch
        if ((Sync-SeenApps) -and $script:appsWatching) { Send-AppList }
    } catch { Write-NotchLog "Apps (novos): $_" }
}

# Releituras da abertura ($APPS_SETTLE_S)
$appsSettleTimer = New-Object System.Windows.Threading.DispatcherTimer
$appsSettleTimer.Interval = [TimeSpan]::FromSeconds($APPS_SETTLE_S[0])
$appsSettleTimer.Add_Tick({ Invoke-AppsSettleTick })
$appsSettleTimer.Start()

# Aba Apps aberta: lista do Iniciar, fixados e janelas; fechada: para de ler
function Set-AppsWatch([bool]$on) {
    $script:appsWatching = $on
    if ($on) { Start-AppsFolderWatch; Update-StartApps; [void](Sync-SeenApps); Send-AppList; Send-Windows -Force; $appsTimer.Start() }
    else { $appsTimer.Stop() }
}

function Invoke-AppsAction($msg) {
    switch ($msg.type) {
        'appIcons' { Send-AppIcons $msg.keys }
        'appLaunch' {
            $id = [string]$msg.id
            if (-not $script:startAppIds.ContainsKey($id)) { Write-NotchLog 'Apps: app fora da lista do Iniciar'; return }
            Set-KeyboardMode $false -NoRestore
            try { & $script:APP_RUNNERS.launch $id } catch { Write-NotchLog "Apps: não abriu $($script:startAppIds[$id]) ($_)" }
            Clear-AppNew $id
        }
        'appInfo' { Send-AppInfo ([string]$msg.id) }
        'appAction' { Invoke-AppMenuAction ([string]$msg.id) ([string]$msg.action) }
        'windowFocus' {
            $id = [string]$msg.id
            if (-not $script:windowIds.ContainsKey($id)) { return }
            Set-KeyboardMode $false -NoRestore
            [void][Notch2.Native]::FocusWindow([IntPtr][long]$id)
        }
        'appPin' {
            $id = [string]$msg.id
            $pinned = @(Get-PinnedApps | Where-Object { [string]$_.id -ne $id })
            if ($msg.on) {
                if (-not $script:startAppIds.ContainsKey($id) -or $pinned.Count -ge $APPS_MAX_PINNED) { Send-AppList; return }
                $pinned += [pscustomobject]@{ id = $id; name = $script:startAppIds[$id] }
            }
            Save-PinnedApps $pinned
            Send-AppList
        }
        'appPinMove' {
            # Do dock (dockPinMove) ou do menu da aba Apps ("Mover para o começo"): só reordena fixados que já estão no apps.json
            $moved = Move-PinnedApp @(Get-PinnedApps) ([string]$msg.id) ([string]$msg.before)
            if ($null -ne $moved) { Save-PinnedApps $moved }
            Send-AppList
        }
    }
}
