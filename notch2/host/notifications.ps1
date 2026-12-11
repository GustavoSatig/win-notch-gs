# ---------- SELO DE NOTIFICAÇÕES DO DOCK ----------
# Número de notificações (toasts) pendentes de cada app no ícone do dock, lido do banco da Central de Notificações do Windows
# (wpndatabase.db, notifications.cs). A tabela só guarda o que continua na Central: limpou o toast, o número cai.
# Privacidade:
# - Só números: a consulta pede o id do app e COUNT(*). Nunca o conteúdo (Payload), a Tag, o Group nem texto de notificação.
# - Conexão só leitura, aberta e fechada a cada leitura (~1 ms). Nada vai para disco.
# - O log só diz números e erros genéricos, nunca nome de app nem texto.
# Quando lê: o Windows grava no arquivo wpndatabase.db-wal a cada toast; um vigia nele (Notch2.FolderWatch) chama a leitura, no máximo
#   uma a cada $NOTIF_DEBOUNCE_MS (sem polling). Também relê quando a lista do dock muda, o ajuste muda ou o Modo Jogo / tela cheia acabam.
# Liga e desliga junto com a observação do dock (Set-DockWatch). Sem a capacidade dockBadges (tipo não compilou, banco ausente ou
#   esquema mudou numa build do Windows) nada é lido e a interface esconde a opção.
# Mapa app do banco -> app do dock: o id do banco é o AUMID nos apps da Store; nos apps comuns (Spotify, Opera...) é um id que o app escolhe.
#   Casa, nesta ordem: AUMID igual, mesmo pacote (parte antes do "!"), nome do .exe como pedaço do id, nome do app dentro do id.
# Mensagens para a interface: dockBadges (counts: { chave do app do dock: número }, só apps com número > 0; {} quando acabam)
# Usa:   Write-NotchLog, Send-ToUi, Test-Capability (capabilities.ps1), $win, $script:dockOn, $script:dockApps, $script:dockIndex, $script:dockAumids,
#        Get-DockStartIndex, Test-DockFrameHost (dock.ps1), $script:gameOn, $script:fullscreen, $script:notchSettings, [Notch2.FolderWatch] (watchers.cs)
# Expõe: Get-NotificationsDbPath, Test-NotificationsAvailable, Test-NotificationsAllowed, Resolve-NotificationApp, ConvertTo-DockBadgeCounts,
#        Get-NotificationDockApps, Start-NotificationWatch, Stop-NotificationWatch, Update-NotificationBadges, Clear-NotificationBadges, tipo Notch2.Notifications.Db
if ($script:csBundled -notcontains 'notifications.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'notifications.cs'))) } catch { Write-NotchLog "Notificações (compilar): $_" } }

$NOTIF_DEBOUNCE_MS = 500   # espera entre o aviso do arquivo e a leitura (e intervalo mínimo entre leituras)
$NOTIF_WAL_FILE    = 'wpndatabase.db-wal'
$NOTIF_GENERIC_EXE = @('app', 'client', 'desktop', 'host', 'setup', 'update', 'launcher', 'service', 'windows')   # nomes de .exe genéricos demais para casar pelo id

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
#   $stats  (opcional) hashtable preenchida com pending (apps do banco com toast) e matched (os que casaram com o dock)
# Devolve @{ chave = número }, só chaves com número > 0; apps do banco que casam com o mesmo app do dock somam
function ConvertTo-DockBadgeCounts($pairs, $apps, $stats = $null) {
    $counts = @{}
    $pending = 0; $matched = 0
    foreach ($p in @($pairs)) {
        if ($null -eq $p) { continue }
        $n = 0
        try { $n = [int]$p.total } catch { continue }
        if ($n -le 0) { continue }
        $pending++
        $key = Resolve-NotificationApp ([string]$p.id) $apps
        if (-not $key) { continue }
        $matched++
        $counts[$key] = [int]$counts[$key] + $n
    }
    if ($stats -is [hashtable]) { $stats.pending = $pending; $stats.matched = $matched }
    $counts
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
function Read-NotificationCounts {
    $rows = [Notch2.Notifications.Db]::CountByApp((Get-NotificationsDbPath))
    @(foreach ($r in $rows) { @{ id = [string]$r[0]; total = [int]$r[1] } })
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
    try {
        if (-not (Test-NotificationsAllowed $script:notchSettings $script:dockOn $script:gameOn $script:fullscreen)) { Clear-NotificationBadges; return }
        $pairs = @(Read-NotificationCounts)
        $script:notifFailed = $false
        $stats = @{}
        $counts = ConvertTo-DockBadgeCounts $pairs @(Get-NotificationDockApps) $stats
        $seen = "$($stats.pending)/$($stats.matched)"
        if ($seen -ne $script:notifLogged) { $script:notifLogged = $seen; Write-NotchLog "Notificações: $($stats.pending) apps com pendentes, $($stats.matched) casaram com o dock" }
        $sig = (@($counts.Keys | Sort-Object | ForEach-Object { "$_=$($counts[$_])" }) -join "`n")
        if ($sig -eq $script:notifSig) { return }
        $script:notifSig = $sig
        Send-ToUi @{ type = 'dockBadges'; counts = $counts }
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
    $notifDebounce.Stop()
    if ($script:notifWatch) { try { $script:notifWatch.Dispose() } catch {}; $script:notifWatch = $null }
    $wasOn = $script:notifOn
    $script:notifOn = $false
    if ($wasOn) { try { Clear-NotificationBadges } catch {} }
}
