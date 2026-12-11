# ---------- SELO DE NOTIFICAÇÕES DO DOCK ----------
# Número de notificações (toasts) pendentes de cada app no ícone do dock, lido do banco da Central de Notificações do Windows
# (wpndatabase.db, notifications.cs). A tabela só guarda o que continua na Central: limpou o toast, o número cai.
# Privacidade:
# - Só números: a consulta pede o id do app e COUNT(*). Nunca o conteúdo (Payload), a Tag, o Group nem texto de notificação.
# - Conexão só leitura, aberta e fechada a cada leitura (~1 ms). Nada vai para disco.
# - O log só diz números e erros genéricos, nunca nome de app nem texto.
# Quando lê: o Windows grava no arquivo wpndatabase.db-wal a cada toast; um vigia nele (Notch2.FolderWatch) chama a leitura, no máximo
#   uma a cada $NOTIF_DEBOUNCE_MS (sem polling). Também relê quando a lista do dock muda, o ajuste muda ou o Modo Jogo / tela cheia acabam.
# Notificações ocultas no notch ("Dispensar" nos Avisos, notification-feed.ps1) não entram na contagem do selo.
# Liga e desliga junto com a observação do dock (Set-DockWatch); os Avisos abertos (notification-feed.ps1, lista das notificações do Windows) também ligam o vigia,
#   mesmo com o dock fora da tela (Modo Notch). Sem a capacidade dockBadges (tipo não compilou, banco ausente ou
#   esquema mudou numa build do Windows) nada é lido e a interface esconde a opção.
# Mapa app do banco -> app do dock: o id do banco é o AUMID nos apps da Store; nos apps comuns (Spotify, Opera...) é um id que o app escolhe.
#   Casa, nesta ordem: AUMID igual, mesmo pacote (parte antes do "!"), nome do .exe como pedaço do id, nome do app dentro do id.
# Mapa manual: o app que a heurística não achou o Gustavo associa a um app do dock (ou manda esquecer) em Ajustes › Modo › "Notificações no selo".
#   Fica em notch.dock.notificacoesMapa (id do banco -> chave do app do dock; '' = esquecido) e vence a heurística. Só nome do app e número: nenhum texto
#   de notificação é lido; o nome legível vem do índice do Iniciar ou do DisplayName do registro (HKCU\Software\Classes\AppUserModelId).
# Mensagens para a interface: dockBadges (counts: { chave do app do dock: número }, só apps com número > 0; {} quando acabam)
#                             dockNotifList ({ available, full, apps, targets }: a lista "Notificações por app", só com a linha de Ajustes na tela)
# Mensagens da interface:     dockNotifWatch ({ on }: a linha de Ajustes está na tela), dockNotifMap ({ action: map | forget | reset | pin; id; key })
# Usa:   Write-NotchLog, Send-ToUi, Test-Capability (capabilities.ps1), $win, $script:dockOn, $script:dockApps, $script:dockIndex, $script:dockAumids,
#        Get-DockStartIndex, Test-DockFrameHost (dock.ps1), $script:startAppIds, Invoke-AppsAction (apps.ps1), $script:gameOn, $script:fullscreen,
#        $script:notchSettings, Save-NotchSection (monitors.ps1), $NOTIF_MAP_MAX (settings-extra.ps1), [Notch2.FolderWatch] (watchers.cs)
# Expõe: Get-NotificationsDbPath, Test-NotificationsAvailable, Test-NotificationsAllowed, Resolve-NotificationApp, ConvertTo-DockBadgeCounts,
#        Get-NotificationDockApps, Start-NotificationWatch, Stop-NotificationWatch, Update-NotificationBadges, Clear-NotificationBadges,
#        Get-NotificationAppName, ConvertTo-NotificationList, Set-NotificationMapEntry, Send-NotificationList, Reset-NotificationList,
#        Invoke-NotificationMapAction, tipo Notch2.Notifications.Db
if ($script:csBundled -notcontains 'notifications.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'notifications.cs'))) } catch { Write-NotchLog "Notificações (compilar): $_" } }

$NOTIF_DEBOUNCE_MS = 500   # espera entre o aviso do arquivo e a leitura (e intervalo mínimo entre leituras)
$NOTIF_WAL_FILE    = 'wpndatabase.db-wal'
$NOTIF_GENERIC_EXE = @('app', 'client', 'desktop', 'host', 'setup', 'update', 'launcher', 'service', 'windows')   # nomes de .exe genéricos demais para casar pelo id

$NOTIF_LIST_PENDING_MAX = 40   # no máximo tantos apps pendentes na lista da interface
$NOTIF_MAP_ACTIONS      = 'map', 'forget', 'reset', 'pin'   # ações do dockNotifMap
$NOTIF_NAME_MAX         = 60    # nome legível do app cortado neste tamanho
$NOTIF_ID_MAX           = 256   # id do banco maior que isto é recusado

$script:notifRows     = @()      # última leitura casada: @{ id; total; state; target } por app pendente
$script:notifListOn   = $false   # a linha "Notificações no selo" de Ajustes está na tela (a interface manda dockNotifWatch)
$script:notifListSig  = ''       # assinatura da última lista mandada (só manda quando muda)
$script:notifNames    = @{}      # cache do nome do registro (id em minúsculas -> nome; '' = não tem)
$script:notifOn      = $false   # vigia ligado
$script:notifWatch   = $null    # Notch2.FolderWatch no -wal
$script:notifSig     = ''       # assinatura do último mapa mandado (só manda quando muda)
$script:notifFailed  = $false   # a última leitura falhou (o log diz uma vez por sequência de falhas)
$script:notifLogged  = '0/0'    # último "pendentes/casaram" que foi para o log

# Arquivo do banco do usuário atual
function Get-NotificationsDbPath { [Notch2.Notifications.Db]::DefaultPath() }

# A leitura é possível? Tipo compilado, banco existe e o esquema confere (detector da capacidade dockBadges; roda uma vez)
function Test-NotificationsAvailable {
    if (-not ('Notch2.Notifications.Db' -as [type])) { return $false }
    $problem = [Notch2.Notifications.Db]::CheckSchema((Get-NotificationsDbPath))
    if ($problem) { Write-NotchLog "Notificações: $problem; selos de notificação desligados"; return $false }
    $true
}

# Pode haver leitura agora? (função pura)
#   $settings  Get-NotchSettings (dock.notificacoes); $dockOn: dock observando; $game: Modo Jogo; $fullscreen: app em tela cheia
function Test-NotificationsAllowed($settings, [bool]$dockOn, [bool]$game, [bool]$fullscreen) {
    if (-not $dockOn -or $game -or $fullscreen -or $null -eq $settings -or $null -eq $settings.dock) { return $false }
    $settings.dock.notificacoes -eq $true
}

# Só letras e números, minúsculo (compara "Opera GX" com "OperaSoftware.OperaGXWebBrowser.123")
function ConvertTo-NotificationToken([string]$text) { ($text.ToLowerInvariant() -replace '[^\p{L}\p{N}]', '') }

# Chave do app do dock que dono do id do banco, ou $null (função pura)
#   $id    id do app no banco (AUMID ou id escolhido pelo app)
#   $apps  @{ key; name; aumids = @(AUMID de cada janela/atalho); exes = @(caminho ou nome do .exe) }, na ordem do dock
function Resolve-NotificationApp([string]$id, $apps) {
    if (-not $id) { return $null }
    $apps = @($apps)
    # 1. AUMID igual (apps da Store e atalhos com AUMID)
    foreach ($a in $apps) { foreach ($m in @($a.aumids)) { if ($m -and $m -ieq $id) { return [string]$a.key } } }
    # 2. mesmo pacote: "Familia_editor!App" e "Familia_editor!Outro"
    $bang = $id.IndexOf('!')
    if ($bang -gt 0) {
        $family = $id.Substring(0, $bang + 1)
        foreach ($a in $apps) { foreach ($m in @($a.aumids)) { if ($m -and $m.StartsWith($family, [StringComparison]::OrdinalIgnoreCase)) { return [string]$a.key } } }
    }
    # 3. nome do .exe como pedaço do id ("Spotify.desktop.client" -> spotify.exe; "OperaSoftware..." -> opera.exe)
    $pieces = @($id.ToLowerInvariant() -split '[^\p{L}\p{N}]+' | Where-Object { $_ })
    foreach ($a in $apps) {
        foreach ($exe in @($a.exes)) {
            $base = ConvertTo-NotificationToken ([IO.Path]::GetFileNameWithoutExtension([string]$exe))
            if ($base.Length -lt 4 -or $NOTIF_GENERIC_EXE -contains $base) { continue }
            foreach ($p in $pieces) { if ($p -eq $base -or ($base.Length -ge 5 -and $p.StartsWith($base))) { return [string]$a.key } }
        }
    }
    # 4. nome do app dentro do id ("Opera GX" -> operagx em operasoftwareoperagxwebbrowser...)
    $flat = ConvertTo-NotificationToken $id
    foreach ($a in $apps) {
        $name = ConvertTo-NotificationToken ([string]$a.name)
        if ($name.Length -ge 4 -and $flat.Contains($name)) { return [string]$a.key }
    }
    $null
}

# Pares do banco -> contagem por chave do app do dock (função pura)
#   $pairs  lista de @{ id; total } (id do app no banco e quantidade de toasts)
#   $apps   como em Resolve-NotificationApp
#   $stats  (opcional) hashtable preenchida com pending (apps do banco com toast), matched (os que casaram com o dock) e
#           rows (@{ id; total; state; target } de cada app pendente; state = unmatched | auto | mapped | forgotten)
#   $manual (opcional) mapa manual { id do banco = chave do app do dock | '' }: vence a heurística. '' = esquecido (sem selo); chave que não está em
#           $apps = associado a app fora do dock agora (sem selo, e não cai na heurística)
# Devolve @{ chave = número }, só chaves com número > 0; apps do banco que casam com o mesmo app do dock somam
function ConvertTo-DockBadgeCounts($pairs, $apps, $stats = $null, $manual = $null) {
    $counts = @{}
    $pending = 0; $matched = 0
    $rows = New-Object System.Collections.Generic.List[object]
    $appKeys = @(@($apps) | ForEach-Object { [string]$_.key })
    foreach ($p in @($pairs)) {
        if ($null -eq $p) { continue }
        $n = 0
        try { $n = [int]$p.total } catch { continue }
        if ($n -le 0) { continue }
        $pending++
        $rowId = [string]$p.id
        $state = 'unmatched'; $target = $null; $key = $null
        $entry = Get-NotificationMapEntry $manual $rowId
        if ($entry) {
            if ($entry.value -eq '') { $state = 'forgotten' }
            else {
                $state = 'mapped'; $target = [string]$entry.value
                if ($appKeys -ccontains $target) { $key = $target }
            }
        } else {
            $key = Resolve-NotificationApp $rowId $apps
            if ($key) { $state = 'auto'; $target = $key }
        }
        $rows.Add(@{ id = $rowId; total = $n; state = $state; target = $target })
        if (-not $key) { continue }
        $matched++
        $counts[$key] = [int]$counts[$key] + $n
    }
    if ($stats -is [hashtable]) { $stats.pending = $pending; $stats.matched = $matched; $stats.rows = $rows.ToArray() }
    $counts
}

# Entrada do mapa manual para o id do banco (sem diferenciar maiúsculas): @{ id = chave guardada; value = valor } ou $null (função pura)
function Get-NotificationMapEntry($manual, [string]$id) {
    if ($null -eq $manual -or -not $id) { return $null }
    foreach ($k in @($manual.Keys)) { if ([string]$k -ieq $id) { return @{ id = [string]$k; value = [string]$manual[$k] } } }
    $null
}

# Apps do dock com o que o host sabe deles (AUMID das janelas e do atalho do Iniciar, .exe), na ordem da lista
function Get-NotificationDockApps {
    $idx = $null
    try { $idx = Get-DockStartIndex } catch {}
    foreach ($app in @($script:dockApps)) {
        $key = [string]$app.key
        $aumids = New-Object System.Collections.Generic.List[string]
        $exes = New-Object System.Collections.Generic.List[string]
        if ($key.StartsWith('aumid:')) { $aumids.Add($key.Substring(6)) }
        elseif ($key.StartsWith('exe:')) { $exe = ($key.Substring(4) -split '\|')[0]; if ($exe -and -not (Test-DockFrameHost $exe)) { $exes.Add($exe) } }
        $startId = $(if ($script:dockIndex.ContainsKey($key)) { $script:dockIndex[$key].startId })
        if ($startId -and $idx) {
            if ($idx.aumidOf[$startId]) { $aumids.Add([string]$idx.aumidOf[$startId]) }
            $exe = [string]$idx.exeOf[$startId]
            if ($exe -and -not (Test-DockFrameHost $exe)) { $exes.Add($exe) }
        }
        foreach ($w in @($app.windows)) {
            $aumid = $script:dockAumids[[long]$w.id]
            if ($aumid) { $aumids.Add([string]$aumid) }
        }
        @{ key = $key; name = [string]$app.name; aumids = $aumids.ToArray(); exes = $exes.ToArray() }
    }
}

# Lê o banco e devolve @{ id; total } por app (só pares; nenhum texto de notificação)
#   Sem notificações ocultas no notch a contagem vem direto do banco; com ocultas (notification-feed.ps1: "Dispensar" nos Avisos) vem dos ids
#   dos toasts pendentes menos os ocultos, e o que saiu da Central deixa de ser oculto
function Read-NotificationCounts {
    Initialize-NotificationHidden
    if ($script:notifHidden.Count -eq 0) {
        $rows = [Notch2.Notifications.Db]::CountByApp((Get-NotificationsDbPath))
        return @(foreach ($r in $rows) { @{ id = [string]$r[0]; total = [int]$r[1] } })
    }
    $pending = @{}
    foreach ($pair in @([Notch2.Notifications.Db]::PendingIds((Get-NotificationsDbPath)))) { $pending[[string]$pair[0]] = [string]$pair[1] }
    Sync-NotificationHidden $pending
    $totals = New-Object 'System.Collections.Generic.Dictionary[string,int]'
    foreach ($notifId in $pending.Keys) {
        if ($script:notifHidden.ContainsKey($notifId)) { continue }
        $appId = [string]$pending[$notifId]
        if ($totals.ContainsKey($appId)) { $totals[$appId] = $totals[$appId] + 1 } else { $totals[$appId] = 1 }
    }
    @(foreach ($appId in $totals.Keys) { @{ id = $appId; total = $totals[$appId] } })
}

# ---------- Mapa manual e lista "Notificações por app" ----------

# App do Iniciar (id do atalho) que é dono do id do banco: AUMID igual ou mesmo pacote (parte antes do "!"), ou $null (função pura)
#   $idx  índice do Iniciar (Get-DockStartIndex): byAumid (AUMID em minúsculas -> id do atalho)
function Find-NotificationStartId([string]$id, $idx) {
    if (-not $id -or -not $idx -or -not $idx.byAumid) { return $null }
    $lower = $id.ToLowerInvariant()
    if ($idx.byAumid.ContainsKey($lower)) { return [string]$idx.byAumid[$lower] }
    $bang = $lower.IndexOf('!')
    if ($bang -gt 0) {
        $family = $lower.Substring(0, $bang + 1)
        foreach ($aumidKey in @($idx.byAumid.Keys | Sort-Object)) { if ($aumidKey.StartsWith($family, [StringComparison]::Ordinal)) { return [string]$idx.byAumid[$aumidKey] } }
    }
    $null
}

# Nome legível do app do banco, ou '' (função pura). Ordem: nome no Iniciar (AUMID igual ou mesmo pacote), nome do registro,
# nome do .exe quando o id é um caminho ("{GUID}\WindowsPowerShell\v1.0\powershell.exe" -> powershell)
#   $startNames  @{ id do atalho = nome } ($script:startAppIds); $registryName  DisplayName do registro ('' se não tem)
function Get-NotificationAppName([string]$id, $idx, $startNames, [string]$registryName) {
    $text = ''
    $startId = Find-NotificationStartId $id $idx
    if ($startId -and $startNames -and $startNames.ContainsKey($startId)) { $text = [string]$startNames[$startId] }
    if (-not $text -and $registryName) { $text = $registryName }
    if (-not $text -and $id -and $id.IndexOf('\') -ge 0) { $text = [IO.Path]::GetFileNameWithoutExtension($id) }
    $text = $text.Trim()
    if ($text.Length -gt $NOTIF_NAME_MAX) { $text = $text.Substring(0, $NOTIF_NAME_MAX) }
    $text
}

# Lista que a interface mostra (função pura). Formato do dockNotifList: @{ available; full; apps; targets }
#   $rows       stats.rows da última leitura (@{ id; total; state; target })
#   $manual     mapa manual; $targets  @{ key; name; icon } dos apps do dock, sem chave com "|"; $names  @{ id = nome }
#   $available  há leitura agora (senão só as entradas do mapa, com número 0); $pinnable  @{ id = $true } dos ids que têm app no Iniciar
#   Ordem: unmatched, auto, mapped, forgotten; em cada grupo, número decrescente e depois nome. No máximo $pendingMax pendentes
function ConvertTo-NotificationList($rows, $manual, $targets, $names, [bool]$available, [int]$pendingMax, [int]$mapMax, $pinnable = $null) {
    $groupOrder = @{ unmatched = 0; auto = 1; mapped = 2; forgotten = 3 }
    $listed = New-Object System.Collections.Generic.List[object]
    $seen = @{}   # ids já na lista, sem diferenciar maiúsculas
    $nameOf = { param($appId) $n = ''; if ($names -and $names.ContainsKey($appId)) { $n = [string]$names[$appId] }; $n }
    if ($available) {
        foreach ($r in @($rows)) {
            if ($null -eq $r -or $seen.ContainsKey([string]$r.id)) { continue }
            $seen[[string]$r.id] = $true
            $app = @{ id = [string]$r.id; name = (& $nameOf ([string]$r.id)); count = [int]$r.total; state = [string]$r.state; target = $(if ($null -ne $r.target) { [string]$r.target } else { $null }) }
            if ($app.state -eq 'unmatched' -and $pinnable -and $pinnable.ContainsKey($app.id)) { $app.pinnable = $true }
            $listed.Add($app)
        }
    }
    $byOrder = @(@{ Expression = { $groupOrder[$_.state] } }, @{ Expression = { $_.count }; Descending = $true }, @{ Expression = { $(if ($_.name) { $_.name } else { $_.id }).ToLowerInvariant() } }, @{ Expression = { $_.id } })
    $apps = @(@($listed | Sort-Object $byOrder) | Select-Object -First $pendingMax)
    $seen = @{}
    foreach ($a in $apps) { $seen[$a.id] = $true }
    # entradas do mapa sem pendência (ou cortadas pelo limite): número 0, no fim do grupo delas
    $all = New-Object System.Collections.Generic.List[object]
    foreach ($a in $apps) { $all.Add($a) }
    if ($manual) {
        foreach ($k in @($manual.Keys)) {
            $mapId = [string]$k
            if ($seen.ContainsKey($mapId)) { continue }
            $value = [string]$manual[$k]
            $all.Add(@{ id = $mapId; name = (& $nameOf $mapId); count = 0; state = $(if ($value -eq '') { 'forgotten' } else { 'mapped' }); target = $(if ($value -eq '') { $null } else { $value }) })
        }
    }
    $all = @(@($all.ToArray()) | Sort-Object $byOrder)
    @{
        available = $available
        full      = [bool]($manual -and @($manual.Keys).Count -ge $mapMax)
        apps      = @($all)
        targets   = @(foreach ($t in @($targets)) { if ($t) { @{ key = [string]$t.key; name = [string]$t.name; icon = $(if ($t.icon) { [string]$t.icon } else { $null }) } } })
    }
}

# Aplica um ajuste ao mapa (função pura: copia o mapa, não lê nem salva). Devolve @{ ok; map; reason }
#   reason (quando recusa): action | id | target | full
#   $pendingIds  ids que o banco devolveu AGORA (comparação exata); $targetKeys  chaves dos apps do dock agora; $cap  tamanho máximo do mapa
#   map/forget: id pendente ou já no mapa; reset: só id que está no mapa; pin: só id pendente (o mapa não muda)
function Set-NotificationMapEntry($manual, [string]$action, [string]$id, [string]$key, $pendingIds, $targetKeys, [int]$cap) {
    $deny = { param($why) @{ ok = $false; map = $manual; reason = $why } }
    if ($NOTIF_MAP_ACTIONS -cnotcontains $action) { return (& $deny 'action') }
    if (-not $id -or $id.Length -gt $NOTIF_ID_MAX -or $id -match '[\x00-\x1f\x7f]') { return (& $deny 'id') }
    $entry = Get-NotificationMapEntry $manual $id
    $isPending = (@($pendingIds) -ccontains $id)
    if ($action -eq 'pin') { if (-not $isPending) { return (& $deny 'id') } }
    elseif ($action -eq 'reset') { if (-not $entry) { return (& $deny 'id') } }
    elseif (-not $entry -and -not $isPending) { return (& $deny 'id') }
    $value = ''
    if ($action -eq 'map') {
        if ($null -eq $key -or (@($targetKeys) -cnotcontains $key)) { return (& $deny 'target') }
        $value = $key
    }
    $next = [ordered]@{}
    if ($manual) { foreach ($k in @($manual.Keys)) { $next[[string]$k] = [string]$manual[$k] } }
    if ($action -eq 'pin') { return @{ ok = $true; map = $next; reason = '' } }
    if ($action -eq 'reset') { $next.Remove($entry.id); return @{ ok = $true; map = $next; reason = '' } }
    if (-not $entry -and $next.Count -ge $cap) { return (& $deny 'full') }
    $slot = $(if ($entry) { $entry.id } else { $id })
    $next[$slot] = $value
    @{ ok = $true; map = $next; reason = '' }
}

# Nome do app no registro (DisplayName de HKCU\Software\Classes\AppUserModelId\<id>), ou '' (guardado, inclusive o "não tem")
# Lê só esse valor; nada de notificação
function Get-NotificationRegistryName([string]$id) {
    if (-not $id -or $id.Length -gt 200 -or $id.IndexOf('\') -ge 0 -or $id.IndexOf('/') -ge 0 -or $id -match '[\x00-\x1f\x7f]') { return '' }
    $cacheKey = $id.ToLowerInvariant()
    if ($script:notifNames.ContainsKey($cacheKey)) { return [string]$script:notifNames[$cacheKey] }
    $found = ''
    $sub = $null
    try {
        $sub = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey("Software\Classes\AppUserModelId\$id")
        if ($sub) {
            $display = $sub.GetValue('DisplayName')
            if ($display -is [string] -and $display -and -not $display.StartsWith('@') -and -not $display.StartsWith('ms-resource:')) { $found = $display }
        }
    } catch {} finally { if ($sub) { $sub.Close() } }
    $script:notifNames[$cacheKey] = $found
    $found
}

# Mapa manual de agora ($script:notchSettings.dock.notificacoesMapa) ou um mapa vazio
function Get-NotificationMap {
    $saved = $null
    if ($script:notchSettings -and $script:notchSettings.dock) { $saved = $script:notchSettings.dock.notificacoesMapa }
    if ($saved) { return $saved }
    [ordered]@{}
}

# Apps do dock que podem receber um selo: @{ key; name; icon } na ordem do dock, sem a chave de janela instável (com "|")
function Get-NotificationTargets {
    @(foreach ($app in @($script:dockApps)) {
        if ($null -eq $app -or ([string]$app.key).IndexOf('|') -ge 0) { continue }
        @{ key = [string]$app.key; name = [string]$app.name; icon = $(if ($app.icon) { [string]$app.icon } else { $null }) }
    })
}

# Monta e manda a lista "Notificações por app" (só com a linha de Ajustes na tela; só quando muda, ou sempre com -Force)
function Send-NotificationList([switch]$Force) {
    if (-not $script:notifListOn) { return }
    try {
        $canRead = [bool]($script:notifOn -and (Test-NotificationsAllowed $script:notchSettings $script:dockOn $script:gameOn $script:fullscreen))
        $mapNow = Get-NotificationMap
        $listRows = $(if ($canRead) { @($script:notifRows) } else { @() })
        $startIdx = $null
        try { $startIdx = Get-DockStartIndex } catch {}
        $listIds = @(@($listRows | ForEach-Object { [string]$_.id }) + @($mapNow.Keys | ForEach-Object { [string]$_ }))
        $names = @{}; $pinnable = @{}
        foreach ($listId in $listIds) {
            if ($names.ContainsKey($listId)) { continue }
            $names[$listId] = Get-NotificationAppName $listId $startIdx $script:startAppIds (Get-NotificationRegistryName $listId)
        }
        foreach ($r in $listRows) {
            if ($r.state -ne 'unmatched') { continue }
            $startId = Find-NotificationStartId ([string]$r.id) $startIdx
            if ($startId -and $script:startAppIds -and $script:startAppIds.ContainsKey($startId)) { $pinnable[[string]$r.id] = $true }
        }
        $list = ConvertTo-NotificationList $listRows $mapNow @(Get-NotificationTargets) $names $canRead $NOTIF_LIST_PENDING_MAX $NOTIF_MAP_MAX $pinnable
        $listMsg = @{ type = 'dockNotifList'; available = $list.available; full = $list.full; apps = @($list.apps); targets = @($list.targets) }
        $listSig = ConvertTo-Json $listMsg -Compress -Depth 5
        if (-not $Force -and $listSig -eq $script:notifListSig) { return }
        $script:notifListSig = $listSig
        Send-ToUi $listMsg
    } catch {
        Write-NotchLog 'Notificações: falhou ao montar a lista de apps'
    }
}

# A linha de Ajustes saiu da tela (ou a interface recarregou): para de mandar a lista
function Reset-NotificationList {
    $script:notifListOn = $false
    $script:notifListSig = ''
    Reset-NotificationFeed   # a lista dos Avisos também zera no ready (notification-feed.ps1)
}

# Mensagens da interface: dockNotifWatch { on } e dockNotifMap { action; id; key }
function Invoke-NotificationMapAction($msg) {
    if ($msg.type -eq 'dockNotifWatch') {
        if ([bool]$msg.on) {
            $script:notifListOn = $true
            Send-NotificationList -Force
            Request-NotificationRead
        } else { Reset-NotificationList }
        return
    }
    if ($msg.type -ne 'dockNotifMap') { return }
    $wantAction = [string]$msg.action
    $wantId = [string]$msg.id
    $wantKey = $(if ($null -ne $msg.key) { [string]$msg.key } else { $null })
    $mapNow = Get-NotificationMap
    $refusal = ''
    $dbId = @()
    # id que não está no mapa (e todo "pin") só vale se o banco devolver na hora: leitura nova, e só quando há leitura permitida
    $needRead = ($wantAction -eq 'pin') -or ($wantAction -ne 'reset' -and -not (Get-NotificationMapEntry $mapNow $wantId))
    if ($needRead -and $NOTIF_MAP_ACTIONS -ccontains $wantAction -and $wantId) {
        if ($script:notifOn -and (Test-NotificationsAllowed $script:notchSettings $script:dockOn $script:gameOn $script:fullscreen)) {
            try { $dbId = @(Read-NotificationCounts | ForEach-Object { [string]$_.id }) } catch { $refusal = 'read' }
        } else { $refusal = 'read' }
    }
    $targetKeys = @(Get-NotificationTargets | ForEach-Object { $_.key })
    $result = $null
    if (-not $refusal) {
        $result = Set-NotificationMapEntry $mapNow $wantAction $wantId $wantKey $dbId $targetKeys $NOTIF_MAP_MAX
        if (-not $result.ok) { $refusal = $result.reason }
    }
    if (-not $refusal -and $wantAction -eq 'pin') {
        # fixar no dock: o app do Iniciar que é dono do id (a lista do dock muda e a leitura seguinte já casa)
        $startIdx = $null
        try { $startIdx = Get-DockStartIndex } catch {}
        $startId = Find-NotificationStartId $wantId $startIdx
        if (-not $startId -or -not $script:startAppIds -or -not $script:startAppIds.ContainsKey($startId)) { $refusal = 'id' }
        else {
            Invoke-AppsAction ([pscustomobject]@{ type = 'appPin'; id = $startId; on = $true })
            Write-NotchLog 'Notificações: app fixado no dock'
            Send-NotificationList -Force
            return
        }
    }
    if ($refusal) {
        Write-NotchLog "Notificações: ajuste do mapa recusado ($refusal)"
        Send-NotificationList -Force
        return
    }
    if ($result.map.Count) { $script:notchSettings.dock.notificacoesMapa = $result.map } else { $script:notchSettings.dock.Remove('notificacoesMapa') }
    Save-NotchSection
    Write-NotchLog 'Notificações: ajuste do mapa salvo'
    $script:notifListSig = ''
    Update-NotificationBadges   # relê com o mapa novo: manda dockBadges se o selo mudou e a lista junto
    Send-NotificationList
}

# Tira todos os selos de notificação da interface (só manda se havia algum)
function Clear-NotificationBadges {
    if ($script:notifSig -eq '') { return }
    $script:notifSig = ''
    Send-ToUi @{ type = 'dockBadges'; counts = @{} }
}

# Lê as notificações pendentes e manda os selos à interface (só quando o mapa muda)
function Update-NotificationBadges {
    if (-not $script:notifOn) { return }
    Update-NotificationFeed   # a lista dos Avisos usa a mesma leitura do vigia (notification-feed.ps1; só faz algo com os Avisos abertos)
    try {
        if (-not (Test-NotificationsAllowed $script:notchSettings $script:dockOn $script:gameOn $script:fullscreen)) { Clear-NotificationBadges; $script:notifRows = @(); Send-NotificationList; return }
        $pairs = @(Read-NotificationCounts)
        $script:notifFailed = $false
        $stats = @{}
        $counts = ConvertTo-DockBadgeCounts $pairs @(Get-NotificationDockApps) $stats (Get-NotificationMap)
        $script:notifRows = @($stats.rows)
        $seen = "$($stats.pending)/$($stats.matched)"
        if ($seen -ne $script:notifLogged) { $script:notifLogged = $seen; Write-NotchLog "Notificações: $($stats.pending) apps com pendentes, $($stats.matched) casaram com o dock" }
        $sig = (@($counts.Keys | Sort-Object | ForEach-Object { "$_=$($counts[$_])" }) -join "`n")
        if ($sig -ne $script:notifSig) {
            $script:notifSig = $sig
            Send-ToUi @{ type = 'dockBadges'; counts = $counts }
        }
        Send-NotificationList   # a lista dos Ajustes pode ter mudado mesmo com o selo igual (só quando a linha está na tela)
    } catch {
        # a leitura falhou (banco travado por um instante, por exemplo): mantém os selos e tenta no próximo aviso
        if (-not $script:notifFailed) { $script:notifFailed = $true; Write-NotchLog 'Notificações: falhou ao ler o banco' }
    }
}

# Junta os avisos do arquivo numa leitura só: o primeiro aviso arma o relógio, os seguintes esperam por ele
$notifDebounce = New-Object System.Windows.Threading.DispatcherTimer
$notifDebounce.Interval = [TimeSpan]::FromMilliseconds($NOTIF_DEBOUNCE_MS)
$notifDebounce.Add_Tick({ $notifDebounce.Stop(); Update-NotificationBadges })

function Request-NotificationRead { if ($script:notifOn -and -not $notifDebounce.IsEnabled) { $notifDebounce.Start() } }

# Liga o vigia no arquivo do Windows e faz a primeira leitura (chamada ao ligar a observação do dock)
function Start-NotificationWatch {
    if ($script:notifOn) { Request-NotificationRead; return }
    if (-not (Test-Capability 'dockBadges')) { return }   # tipo não compilou, banco ausente ou esquema mudou
    try {
        $dir = [IO.Path]::GetDirectoryName((Get-NotificationsDbPath))
        $script:notifWatch = New-Object Notch2.FolderWatch($dir, $NOTIF_WAL_FILE, $false, $win.Dispatcher, [Action]{ Request-NotificationRead })
        $script:notifOn = $true
        Request-NotificationRead
    } catch {
        $script:notifOn = $false
        Write-NotchLog 'Notificações: não ligou o vigia do banco'
    }
}

# Desliga o vigia e tira os selos (chamada ao desligar a observação do dock e ao fechar)
function Stop-NotificationWatch {
    if ($script:notifFeedOn) {
        # a lista dos Avisos (notification-feed.ps1) ainda usa o vigia: só tira o selo do dock
        try { Clear-NotificationBadges } catch {}
        $script:notifRows = @()
        Send-NotificationList
        return
    }
    $notifDebounce.Stop()
    if ($script:notifWatch) { try { $script:notifWatch.Dispose() } catch {}; $script:notifWatch = $null }
    $wasOn = $script:notifOn
    $script:notifOn = $false
    if ($wasOn) { try { Clear-NotificationBadges } catch {}; $script:notifRows = @(); Send-NotificationList }
}
