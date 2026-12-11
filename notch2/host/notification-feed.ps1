# ---------- CENTRAL DE NOTIFICAÇÕES DO WINDOWS NOS AVISOS ----------
# Seção "Windows" dos Avisos (sino): os toasts pendentes na Central do Windows com ícone e nome do app, título, texto e hora,
# lidos do wpndatabase.db (notification-feed.cs). O selo do dock (notifications.ps1) só conta; aqui o texto vai para a tela.
# Privacidade (decisão do Gustavo, 11/12): título e texto SÓ para a tela do notch.
# - O host não guarda título nem texto: lê, monta a mensagem notifFeed, manda e solta (nada fica em variável do script).
# - Nada de texto em log, arquivo, disco ou rede. O log só diz texto fixo e números (proibido $_ e variável de texto no Write-NotchLog).
# - O único arquivo é notificacoes-ocultas.json (pasta de dados): só números (Notification.Id), até 500, e a cada leitura boa fica só o
#   que ainda está pendente. Nenhum id de app, nenhum texto.
# - Só lê o Payload com os Avisos abertos na tela (notifFeedWatch on), o ajuste dock.notificacoes ligado, fora do Modo Jogo e da tela cheia:
#   nesses casos o banco nem abre (available: false, com o motivo).
# - "Dispensar" só esconde no notch: nada é escrito no wpndatabase.db (a Central do Windows continua com o toast).
# O vigia do arquivo -wal é o de notifications.ps1: liga se o dock OU a lista precisar. Vale nos dois modos (o selo continua só no Modo Dock).
# Mensagens para a interface: notifFeed ({ available; reason?: off | game | fullscreen | error; items; apps; truncated; hidden })
#   item = { id, app, title, body, at }   app = { id, name, key (chave do dock ou null), startId (app do Iniciar ou null), icon (chave 'app:...' ou null), count }
# Mensagens da interface:     notifFeedWatch ({ on }), notifHide ({ action: hide | restore; ids?; app? }), notifOpen ({ app })
# Usa:   Write-NotchLog, Send-ToUi, Test-Capability (capabilities.ps1), $DATA, $script:notifOn, $script:dockOn, $script:gameOn, $script:fullscreen, $script:uiReady,
#        $script:notchSettings, funções de notifications.ps1 (Get-NotificationsDbPath, Get-NotificationMap, Get-NotificationMapEntry, Get-NotificationDockApps,
#        Resolve-NotificationApp, Find-NotificationStartId, Get-NotificationAppName, Get-NotificationRegistryName, Start/Stop-NotificationWatch, Update-NotificationBadges),
#        Get-DockStartIndex, Find-DockApp, Set-DockWindowFocus (dock.ps1), Set-KeyboardMode (window.ps1), Invoke-AppsAction, Get-AppIconKey (apps.ps1), $script:startAppIds
# Expõe: Get-NotificationFeedBlock, Test-NotificationFeedAllowed, Test-NotificationFeedAvailable, ConvertTo-NotificationFeed, Set-NotificationHidden,
#        ConvertFrom-NotificationHiddenText, ConvertTo-NotificationHiddenText, Update-NotificationFeed, Set-NotificationFeedWatch, Reset-NotificationFeed,
#        Invoke-NotificationFeedAction, tipo Notch2.Notifications.Feed
if ($script:csBundled -notcontains 'notification-feed.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'notification-feed.cs'))) -ReferencedAssemblies System.Xml } catch { Write-NotchLog 'Notificações (compilar a lista): falhou' } }

$NOTIF_FEED_MAX       = 100                          # itens mais novos que a lista carrega
$NOTIF_HIDDEN_MAX     = 500                          # ids ocultos guardados no arquivo
$NOTIF_HIDE_BATCH_MAX = 100                          # ids por mensagem notifHide
$NOTIF_HIDDEN_FILE    = 'notificacoes-ocultas.json'  # na pasta de dados; só números
$NOTIF_FEED_ACTIONS   = 'hide', 'restore'            # ações do notifHide
$NOTIF_FEED_APP_MAX   = 256                          # id de app maior que isto é recusado

$script:notifFeedOn       = $false   # os Avisos estão abertos na tela (a interface manda notifFeedWatch)
$script:notifFeedSig      = ''       # assinatura da última mensagem mandada (só manda quando muda)
$script:notifFeedFailed   = $false   # a última leitura falhou (o log diz uma vez por sequência de falhas)
$script:notifFeedPending  = @{}      # Notification.Id (texto) -> id do app, de TODOS os toasts pendentes da última leitura (só ids; sem texto)
$script:notifFeedAppKeys  = @{}      # id do app -> chave do dock da última lista (para o notifOpen)
$script:notifSeen         = @{}      # Notification.Id -> ms em que o host o viu pela primeira vez (só quando o banco não tem hora; só memória)
$script:notifHidden       = @{}      # ids ocultos (texto de dígitos -> $true)
$script:notifHiddenLoaded = $false   # o arquivo de ocultas já foi lido

# A lista pode ser lida agora? Devolve '' (pode) ou o motivo: off (ajuste desligado ou vigia parado), game ou fullscreen (função pura)
#   $settings  Get-NotchSettings (dock.notificacoes); $watchOn  vigia do banco ligado; $game  Modo Jogo; $fullscreen  app em tela cheia
function Get-NotificationFeedBlock($settings, [bool]$watchOn, [bool]$game, [bool]$fullscreen) {
    if ($null -eq $settings -or $null -eq $settings.dock -or -not ($settings.dock.notificacoes -eq $true)) { return 'off' }
    if ($game) { return 'game' }
    if ($fullscreen) { return 'fullscreen' }
    if (-not $watchOn) { return 'off' }
    ''
}

function Test-NotificationFeedAllowed($settings, [bool]$watchOn, [bool]$game, [bool]$fullscreen) {
    (Get-NotificationFeedBlock $settings $watchOn $game $fullscreen) -eq ''
}

# Detector da capacidade notifList: o selo (dockBadges) funciona e a tabela Notification tem Id, ArrivalTime e Payload (roda uma vez)
function Test-NotificationFeedAvailable {
    if (-not [bool](Get-OneCapability 'dockBadges')) { return $false }
    if (-not ('Notch2.Notifications.Feed' -as [type])) { return $false }
    $problem = [Notch2.Notifications.Feed]::CheckSchema((Get-NotificationsDbPath))
    if ($problem) { Write-NotchLog 'Notificações: o banco não tem as colunas da lista; lista dos Avisos desligada'; return $false }
    $true
}

# ---------- Ocultas (só números) ----------

# Texto do arquivo -> ids (texto de dígitos, sem repetir, até $max). Só aceita "[1,2,3]"; qualquer outra coisa vale "nenhuma" (função pura)
function ConvertFrom-NotificationHiddenText([string]$text, [int]$max) {
    if (-not $text -or $text -notmatch '^\s*\[[\d,\s]*\]\s*$') { return @() }
    $seen = @{}
    $ids = New-Object System.Collections.Generic.List[string]
    foreach ($piece in ($text -split '[^\d]+')) {
        if (-not $piece -or $piece.Length -gt 19 -or $seen.ContainsKey($piece)) { continue }
        $seen[$piece] = $true
        $ids.Add($piece)
        if ($ids.Count -ge $max) { break }
    }
    $ids.ToArray()
}

# Ids -> texto do arquivo ("[1,2,3]", em ordem crescente de tamanho e valor) (função pura)
function ConvertTo-NotificationHiddenText($ids) {
    $sorted = @(@($ids) | Where-Object { $_ } | Sort-Object { $_.Length }, { $_ })
    '[' + ($sorted -join ',') + ']'
}

function Get-NotificationHiddenPath { Join-Path $DATA $NOTIF_HIDDEN_FILE }

# Lê o arquivo de ocultas uma vez (as ocultas ficam em $script:notifHidden)
function Initialize-NotificationHidden {
    if ($script:notifHiddenLoaded) { return }
    $script:notifHiddenLoaded = $true
    $script:notifHidden = @{}
    try {
        $file = Get-NotificationHiddenPath
        if ([IO.File]::Exists($file)) { foreach ($id in @(ConvertFrom-NotificationHiddenText ([IO.File]::ReadAllText($file)) $NOTIF_HIDDEN_MAX)) { $script:notifHidden[[string]$id] = $true } }
    } catch { Write-NotchLog 'Notificações: não leu o arquivo de ocultas' }
}

# Grava as ocultas (só números); sem nenhuma, apaga o arquivo
function Save-NotificationHidden {
    try {
        $file = Get-NotificationHiddenPath
        if ($script:notifHidden.Count -eq 0) { if ([IO.File]::Exists($file)) { [IO.File]::Delete($file) }; return }
        $dir = [IO.Path]::GetDirectoryName($file)
        if (-not [IO.Directory]::Exists($dir)) { [void][IO.Directory]::CreateDirectory($dir) }
        $temp = $file + '.tmp'
        [IO.File]::WriteAllText($temp, (ConvertTo-NotificationHiddenText @($script:notifHidden.Keys)), (New-Object System.Text.UTF8Encoding($false)))
        if ([IO.File]::Exists($file)) { [IO.File]::Delete($file) }
        [IO.File]::Move($temp, $file)
    } catch { Write-NotchLog 'Notificações: não gravou o arquivo de ocultas' }
}

# Depois de uma leitura boa fica oculto só o que ainda está pendente (limpou na Central: sai do arquivo)
#   $pending  @{ Notification.Id = id do app } de todos os toasts pendentes
function Sync-NotificationHidden($pending) {
    Initialize-NotificationHidden
    $gone = @(@($script:notifHidden.Keys) | Where-Object { -not $pending.ContainsKey($_) })
    if ($gone.Count -eq 0) { return }
    foreach ($id in $gone) { $script:notifHidden.Remove($id) }
    Save-NotificationHidden
}

# Aplica hide ou restore às ocultas (função pura: copia o mapa, não lê nem salva). Devolve @{ ok; hidden; reason }
#   reason (quando recusa): action | ids | id | app | full
#   $hidden   ocultas de agora; $ids  ids do pedido (null = não veio); $app  id do app do pedido ('' = não veio)
#   $pending  @{ Notification.Id = id do app } do que o banco devolveu na última leitura (valida tudo contra ele)
#   hide: por ids (até $batchMax, todos pendentes) ou por app (todos os pendentes dele); restore: devolve todas
function Set-NotificationHidden($hidden, [string]$action, $ids, [string]$app, $pending, [int]$cap, [int]$batchMax) {
    $deny = { param($why) @{ ok = $false; hidden = $hidden; reason = $why } }
    if ($NOTIF_FEED_ACTIONS -cnotcontains $action) { return (& $deny 'action') }
    if ($action -eq 'restore') { return @{ ok = $true; hidden = @{}; reason = '' } }
    $want = New-Object System.Collections.Generic.List[string]
    if ($null -ne $ids) {
        $list = @($ids)
        if ($list.Count -eq 0 -or $list.Count -gt $batchMax) { return (& $deny 'ids') }
        foreach ($raw in $list) {
            $id = [string]$raw
            if ($id -notmatch '^\d{1,19}$' -or -not $pending.ContainsKey($id)) { return (& $deny 'id') }
            $want.Add($id)
        }
    } elseif ($app) {
        if ($app.Length -gt $NOTIF_FEED_APP_MAX -or $app -match '[\x00-\x1f\x7f]') { return (& $deny 'app') }
        foreach ($id in @($pending.Keys)) { if ([string]$pending[$id] -ceq $app) { $want.Add([string]$id) } }
        if ($want.Count -eq 0) { return (& $deny 'app') }
    } else { return (& $deny 'ids') }
    $next = @{}
    foreach ($id in @($hidden.Keys)) { $next[[string]$id] = $true }
    foreach ($id in $want) { $next[$id] = $true }
    if ($next.Count -gt $cap) { return (& $deny 'full') }
    @{ ok = $true; hidden = $next; reason = '' }
}

# ---------- Montagem da lista ----------

# Chave do app do dock dono do id do banco, ou $null: o mapa manual vence a heurística; '' (esquecido) e alvo fora do dock = sem chave (função pura)
function Resolve-NotificationFeedKey([string]$appId, $dockApps, $manual) {
    $entry = Get-NotificationMapEntry $manual $appId
    if ($entry) {
        if ($entry.value -eq '') { return $null }
        $keys = @(@($dockApps) | ForEach-Object { [string]$_.key })
        if ($keys -ccontains $entry.value) { return [string]$entry.value }
        return $null
    }
    Resolve-NotificationApp $appId $dockApps
}

# Itens lidos do banco -> mensagem notifFeed (função pura)
#   $items       @{ id (texto); app; title; body; at (ms ou $null) } do mais novo ao mais velho
#   $hidden      ocultas; $dockApps  como em Resolve-NotificationApp; $manual  mapa manual; $names  @{ id do app = nome }; $startIds  @{ id do app = app do Iniciar }
#   $hiddenTotal quantas ocultas ainda estão pendentes (a interface mostra "Mostrar ocultas" com ela)
# Itens ocultos saem; os apps vêm na ordem do item mais novo de cada um, com a quantidade de itens visíveis
function ConvertTo-NotificationFeed($items, $hidden, $dockApps, $manual, $names, $startIds, [bool]$truncated, [int]$hiddenTotal) {
    $visible = New-Object System.Collections.Generic.List[object]
    $order = New-Object System.Collections.Generic.List[string]
    $counts = New-Object 'System.Collections.Generic.Dictionary[string,int]'
    foreach ($it in @($items)) {
        if ($null -eq $it) { continue }
        $id = [string]$it.id
        if ($hidden -and $hidden.ContainsKey($id)) { continue }
        $appId = [string]$it.app
        $at = $null
        if ($null -ne $it.at) { $ms = [long]$it.at; if ($ms -gt 0) { $at = $ms } }
        $visible.Add(@{ id = $id; app = $appId; title = [string]$it.title; body = [string]$it.body; at = $at })
        if (-not $counts.ContainsKey($appId)) { $order.Add($appId); $counts[$appId] = 0 }
        $counts[$appId] = $counts[$appId] + 1
    }
    $apps = @(foreach ($appId in $order) {
        $name = ''; if ($names -and $names.ContainsKey($appId)) { $name = [string]$names[$appId] }
        $start = $null; if ($startIds -and $startIds.ContainsKey($appId) -and $startIds[$appId]) { $start = [string]$startIds[$appId] }
        @{ id = $appId; name = $name; key = (Resolve-NotificationFeedKey $appId $dockApps $manual); startId = $start; icon = $null; count = $counts[$appId] }
    })
    @{ items = @($visible.ToArray()); apps = $apps; truncated = $truncated; hidden = $hiddenTotal }
}

# Chave do ícone do app da lista ('app:...', do cache de ícones dos Apps), ou $null: o ícone do app no dock; senão o do app do Iniciar.
# O Get-AppIconKey também deixa o host pronto para mandar esse ícone, mesmo com a aba Apps nunca aberta
function Get-NotificationFeedIcon($app) {
    if ($app.key) { $dockApp = Find-DockApp ([string]$app.key); if ($dockApp -and $dockApp.icon) { return [string]$dockApp.icon } }
    if ($app.startId) { return [string](Get-AppIconKey ('shell:AppsFolder\' + [string]$app.startId)) }
    $null
}

# Assinatura barata do que a interface mostra (ids, app e contagem; nenhum texto): só manda de novo quando muda
function Get-NotificationFeedSig($msg) {
    $ids = (@($msg.items | ForEach-Object { $_.id }) -join ',')
    $apps = (@($msg.apps | ForEach-Object { "$($_.id)=$($_.name)=$($_.key)=$($_.startId)=$($_.icon)=$($_.count)" }) -join ';')
    "$($msg.available)|$($msg.reason)|$($msg.truncated)|$($msg.hidden)|$ids|$apps"
}

function Send-NotificationFeed($msg, [switch]$Force) {
    $sig = Get-NotificationFeedSig $msg
    if (-not $Force -and $sig -eq $script:notifFeedSig) { return }
    Send-ToUi $msg
    $script:notifFeedSig = $sig   # só depois de mandar: se o envio falhar, a próxima leitura manda de novo
}

# Lista que a interface mostra quando não há leitura (available: false, sem itens)
function New-NotificationFeedOff([string]$reason) {
    @{ type = 'notifFeed'; available = $false; reason = $reason; items = @(); apps = @(); truncated = $false; hidden = 0 }
}

# ---------- Leitura ----------

# Lê o banco (ids de todos os toasts pendentes e os 100 mais novos com texto) e manda a lista à interface (só quando muda, ou sempre com -Force).
# Só com os Avisos abertos. O texto vive só nas variáveis locais desta função
function Update-NotificationFeed([switch]$Force) {
    if (-not $script:notifFeedOn) { return }
    if ($script:uiReady -eq $false) { Reset-NotificationFeed; return }   # a interface caiu: não lê para ninguém
    try {
        $block = Get-NotificationFeedBlock $script:notchSettings $script:notifOn $script:gameOn $script:fullscreen
        if ($block) {
            $script:notifFeedPending = @{}; $script:notifFeedAppKeys = @{}; $script:notifSeen = @{}
            Send-NotificationFeed (New-NotificationFeedOff $block) -Force:$Force
            return
        }
        $path = Get-NotificationsDbPath
        # todos os pendentes (só ids): valida os pedidos de ocultar e limpa do arquivo o que saiu da Central
        $pending = @{}
        foreach ($pair in @([Notch2.Notifications.Db]::PendingIds($path))) { $pending[[string]$pair[0]] = [string]$pair[1] }
        Sync-NotificationHidden $pending
        $read = [Notch2.Notifications.Feed]::Read($path, $NOTIF_FEED_MAX)
        $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
        $seen = @{}
        $items = New-Object System.Collections.Generic.List[object]
        foreach ($r in $read.Items) {
            $id = [string]$r.Id
            $at = [long]$r.AtMs
            if ($at -le 0) {   # o banco não tem hora plausível: vale a hora em que o host viu o id pela primeira vez
                $first = $nowMs; if ($script:notifSeen.ContainsKey($id)) { $first = [long]$script:notifSeen[$id] }
                $seen[$id] = $first; $at = $first
            }
            $items.Add(@{ id = $id; app = [string]$r.App; title = [string]$r.Title; body = [string]$r.Body; at = $at })
        }
        $script:notifSeen = $seen
        $startIdx = $null
        try { $startIdx = Get-DockStartIndex } catch {}
        $names = @{}; $startIds = @{}
        foreach ($appId in @($items | ForEach-Object { $_.app } | Select-Object -Unique)) {
            $names[$appId] = Get-NotificationAppName $appId $startIdx $script:startAppIds (Get-NotificationRegistryName $appId)
            $startId = Find-NotificationStartId $appId $startIdx
            if ($startId -and $script:startAppIds -and $script:startAppIds.ContainsKey($startId)) { $startIds[$appId] = $startId }
        }
        $feed = ConvertTo-NotificationFeed $items.ToArray() $script:notifHidden @(Get-NotificationDockApps) (Get-NotificationMap) $names $startIds ([bool]$read.Truncated) ([int]$script:notifHidden.Count)
        $script:notifFeedPending = $pending
        $script:notifFeedAppKeys = @{}
        foreach ($a in $feed.apps) {
            $script:notifFeedAppKeys[[string]$a.id] = $a.key
            $a.icon = Get-NotificationFeedIcon $a
        }
        Send-NotificationFeed @{ type = 'notifFeed'; available = $true; items = @($feed.items); apps = @($feed.apps); truncated = $feed.truncated; hidden = $feed.hidden } -Force:$Force
        $script:notifFeedFailed = $false   # só depois de mandar: envio que falha sempre não enche o log
    } catch {
        # a leitura falhou (banco travado por um instante, por exemplo): mantém a lista e tenta no próximo aviso; sem lista nenhuma, avisa o erro
        if (-not $script:notifFeedFailed) { $script:notifFeedFailed = $true; Write-NotchLog 'Notificações: falhou ao ler a lista do banco' }
        if ($script:notifFeedSig -eq '') { try { Send-NotificationFeed (New-NotificationFeedOff 'error') } catch {} }
    }
}

# Os Avisos abriram (on) ou fecharam (off). O vigia do banco liga se precisar e desliga se ninguém mais o usa
function Set-NotificationFeedWatch([bool]$on) {
    if (-not $on) { Reset-NotificationFeed; return }
    $script:notifFeedOn = $true
    Start-NotificationWatch   # sem efeito se já está ligado (o dock também usa)
    Update-NotificationFeed -Force
}

# Para de mandar a lista e esquece o que sabia (a interface recarregou, a seção saiu da tela ou a interface caiu)
function Reset-NotificationFeed {
    $was = $script:notifFeedOn
    $script:notifFeedOn = $false
    $script:notifFeedSig = ''
    $script:notifFeedFailed = $false
    $script:notifFeedPending = @{}
    $script:notifFeedAppKeys = @{}
    $script:notifSeen = @{}
    if ($was -and -not $script:dockOn) { Stop-NotificationWatch }   # o dock não precisa do vigia
}

# ---------- Ações da interface ----------

# Traz o app para a frente: com janela no dock, foca a mais recente; senão abre pelo Menu Iniciar; sem achar, nada
function Open-NotificationApp([string]$appId) {
    $key = $script:notifFeedAppKeys[$appId]
    $dockApp = $null
    if ($key) { $dockApp = Find-DockApp ([string]$key) }
    $windows = @(); if ($dockApp) { $windows = @($dockApp.windows) }
    if ($windows.Count -gt 0) {
        Set-KeyboardMode $false -NoRestore
        Set-DockWindowFocus ([long]$windows[0].id)
        return
    }
    $startIdx = $null
    try { $startIdx = Get-DockStartIndex } catch {}
    $startId = Find-NotificationStartId $appId $startIdx
    if ($startId -and $script:startAppIds -and $script:startAppIds.ContainsKey($startId)) {
        Invoke-AppsAction ([pscustomobject]@{ type = 'appLaunch'; id = [string]$startId })
    }
}

# Mensagens da interface: notifFeedWatch { on }, notifHide { action; ids?; app? } e notifOpen { app }
function Invoke-NotificationFeedAction($msg) {
    if (-not (Test-Capability 'notifList')) { return }
    switch ([string]$msg.type) {
        'notifFeedWatch' { Set-NotificationFeedWatch ([bool]$msg.on) }
        'notifHide' {
            Initialize-NotificationHidden
            $ids = $null; if ($null -ne $msg.ids) { $ids = @($msg.ids) }
            $app = ''; if ($null -ne $msg.app) { $app = [string]$msg.app }
            $result = Set-NotificationHidden $script:notifHidden ([string]$msg.action) $ids $app $script:notifFeedPending $NOTIF_HIDDEN_MAX $NOTIF_HIDE_BATCH_MAX
            if (-not $result.ok) {
                Write-NotchLog 'Notificações: pedido de ocultar recusado'
                Update-NotificationFeed -Force   # a interface se acerta com a lista de agora
                return
            }
            $script:notifHidden = $result.hidden
            Save-NotificationHidden
            $hiddenNow = [int]$script:notifHidden.Count
            Write-NotchLog ('Notificações: ' + $hiddenNow + ' ocultas')
            $script:notifFeedSig = ''
            Update-NotificationBadges   # relê: manda dockBadges (menos as ocultas) e a lista
            if (-not $script:notifOn) { Update-NotificationFeed -Force }
        }
        'notifOpen' {
            $appId = [string]$msg.app
            if (-not $appId -or $appId.Length -gt $NOTIF_FEED_APP_MAX -or $appId -match '[\x00-\x1f\x7f]') { return }
            if (@($script:notifFeedPending.Values) -cnotcontains $appId) { return }   # só app que o banco devolveu na última leitura
            Open-NotificationApp $appId
        }
    }
}
