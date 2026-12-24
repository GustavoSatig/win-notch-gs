# ---------- PRINT VIRA CARTÃO: O VIGIA ----------
# Vigia a pasta de prints do Windows (Imagens\Screenshots) por evento: print novo (png, jpg) vira um cartão curto na interface, com Copiar caminho, Celular e Abrir.
# - Quem vigia é o screenshots.cs (FileSystemWatcher, sem timer, sem listar a pasta). Ele confirma o arquivo fora da janela (fechado, imagem válida, criado há menos de 30 s,
#   não é só da nuvem) e entrega uma miniatura de até 192x120 em JPEG, só em memória. Vários prints seguidos: o mais novo vence.
# - Só fica de pé com: ajuste ligado (notch › cartaoPrint, padrão ligado), capacidade "screenshots", interface pronta, fora do Modo Jogo e com a tela cheia da tela do notch
#   desligada ($script:notchFsHidden). Fora disso o vigia é solto: print em jogo não decodifica nada nem aparece depois.
# - Guarda na memória os 3 últimos prints (id de 16 hex -> caminho, por 10 min). A interface só conhece o id; nome e caminho nunca saem do host.
# - Não trata print que só foi para a área de transferência (exigiria escutar toda cópia do PC) nem cria a pasta de prints.
# - Privacidade: o log só tem texto fixo ('Print: cartão', 'Print: caminho copiado', 'Print: falhou <tipo da exceção>'). Nunca nome, caminho nem mensagem de exceção.
# Mensagens para a interface:
#   { type = 'screenshot'; shot = @{ id; at; w; h; bytes; thumb } | $null }   $null = o print do cartão foi apagado (ou o vigia parou); thumb = data:image/jpeg;base64,...
#   { type = 'screenshotResult'; id; action = 'copyPath'|'open'|'send'; ok = $true|$false }
# Da interface: screenshotAct { id; action = 'copyPath'|'open'|'send' } (Invoke-ScreenshotAction). A mensagem screenshot não está em $PHONE_MIRROR_TYPES: nunca chega ao celular.
# Usa: $win, $script:uiReady, $script:gameOn, $script:notchFsHidden, $script:notchSettings, Send-ToUi, Write-NotchLog, Test-Capability (capabilities.ps1),
#      Send-OutboxPath e $script:outboxItem (phone-transfer.ps1), screenshots.cs (Notch2.Screenshots.*)
if ($script:csBundled -notcontains 'screenshots.cs') { try { Add-Type -ReferencedAssemblies System.Drawing, WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'screenshots.cs'))) } catch { Write-NotchLog "Print (compilar): $(([string]$_.Exception.Message -split "`n")[0])" } }

$SHOT_KEEP = 3          # prints lembrados
$SHOT_KEEP_S = 600      # por quanto tempo (10 min)
$SHOT_EXTENSIONS = @('.png', '.jpg', '.jpeg')
$SHOT_ACTIONS = @('copyPath', 'open', 'send')

# Pontos de troca (os testes põem falsos: nunca mexem na área de transferência, no Explorer nem na ponte de verdade)
$script:SHOT_FOLDER = { [Notch2.Screenshots.Folder]::Path() }
$script:SHOT_CLOCK = { [DateTime]::UtcNow }
$script:SHOT_CLIPBOARD = { param([string]$text) [System.Windows.Clipboard]::SetText($text) }
$script:SHOT_OPEN = {
    param([string]$path)
    $info = New-Object System.Diagnostics.ProcessStartInfo $path
    $info.UseShellExecute = $true
    $p = [System.Diagnostics.Process]::Start($info)
    if ($p) { $p.Dispose() }
}

$script:shotWatch = $null        # Notch2.Screenshots.Watch
$script:shotWatchFolder = $null  # a pasta que ele vigia (só para comparar; nunca vai ao log)
$script:shotRecent = New-Object System.Collections.Generic.List[object]   # @{ id; path; at } do mais velho para o mais novo
$script:shotShownId = $null      # o print que a interface está mostrando agora
$script:shotNoFolderLogged = $false

# O ajuste está ligado? (padrão ligado; valor que não é booleano = ligado)
function Test-ScreenshotsEnabled {
    $s = $script:notchSettings
    if ($s -and $s.cartaoPrint -is [bool]) { return [bool]$s.cartaoPrint }
    $true
}

# Por que o vigia não deve estar de pé agora: $null = pode; senão 'off' | 'noCapability' | 'noUi' | 'game' | 'fullscreen'
function Get-ScreenshotsPause {
    if (-not (Test-ScreenshotsEnabled)) { return 'off' }
    if (-not (Test-Capability 'screenshots')) { return 'noCapability' }
    if (-not $script:uiReady) { return 'noUi' }
    if ($script:gameOn) { return 'game' }
    if ($script:notchFsHidden) { return 'fullscreen' }
    $null
}

function Test-ShotExtension([string]$path) { $SHOT_EXTENSIONS -contains [IO.Path]::GetExtension($path).ToLowerInvariant() }

# Tira da lista o que passou de 10 min e o que passa dos 3 últimos
function Update-ShotRecent {
    $now = & $script:SHOT_CLOCK
    for ($i = $script:shotRecent.Count - 1; $i -ge 0; $i--) {
        if (($now - $script:shotRecent[$i].at).TotalSeconds -gt $SHOT_KEEP_S) { $script:shotRecent.RemoveAt($i) }
    }
    while ($script:shotRecent.Count -gt $SHOT_KEEP) { $script:shotRecent.RemoveAt(0) }
}

function Find-ShotById([string]$id) {
    Update-ShotRecent
    foreach ($e in $script:shotRecent) { if ([string]$e.id -ceq $id) { return $e } }
    $null
}

# Print novo confirmado pelo screenshots.cs (thread da janela)
function Receive-Screenshot($shot) {
    try {
        if ($null -eq $shot -or $null -ne (Get-ScreenshotsPause)) { return }   # o jogo começou no meio da confirmação: não mostra
        $id = [guid]::NewGuid().ToString('N').Substring(0, 16)
        $script:shotRecent.Add(@{ id = $id; path = [string]$shot.Path; at = (& $script:SHOT_CLOCK) })
        Update-ShotRecent
        $script:shotShownId = $id
        Write-NotchLog 'Print: cartão'
        Send-ToUi @{ type = 'screenshot'; shot = @{ id = $id; at = [int64]$shot.AtMs; w = [int]$shot.W; h = [int]$shot.H; bytes = [int64]$shot.Bytes; thumb = [string]$shot.Thumb } }
    } catch { Write-NotchLog "Print: falhou $($_.Exception.GetType().Name)" }
}

# Um print sumiu da pasta (apagado ou renomeado): sai da lista e, se era o do cartão, o cartão some
function Receive-ScreenshotGone([string]$path) {
    try {
        $gone = $null
        foreach ($e in $script:shotRecent) { if ([string]$e.path -ieq $path) { $gone = $e; break } }
        if (-not $gone) { return }
        [void]$script:shotRecent.Remove($gone)
        if ($script:shotShownId -and [string]$script:shotShownId -ceq [string]$gone.id) {
            $script:shotShownId = $null
            Send-ToUi @{ type = 'screenshot'; shot = $null }
        }
    } catch { Write-NotchLog "Print: falhou $($_.Exception.GetType().Name)" }
}

# Solta o vigia e esquece os prints (fecha o notch, jogo, tela cheia, ajuste desligado). O cartão aberto some junto
function Stop-Screenshots {
    $watch = $script:shotWatch
    $script:shotWatch = $null; $script:shotWatchFolder = $null
    if ($watch) { try { $watch.Dispose() } catch {} }
    $script:shotRecent.Clear()
    if ($script:shotShownId) {
        $script:shotShownId = $null
        if ($script:uiReady) { try { Send-ToUi @{ type = 'screenshot'; shot = $null } } catch {} }
    }
}

function Start-ScreenshotWatch([string]$folder) {
    $dispatcher = $win.Dispatcher
    $onShot = [Action[Notch2.Screenshots.Shot]]{ param($shot) Receive-Screenshot $shot }
    $onGone = [Action[string]]{ param($path) Receive-ScreenshotGone $path }
    $onLost = [Action]{ Sync-Screenshots -Force }   # a pasta nasceu, sumiu ou o vigia perdeu eventos: refaz
    $script:shotWatch = New-Object Notch2.Screenshots.Watch($folder, $dispatcher, $onShot, $onGone, $onLost)
    $script:shotWatchFolder = $folder
    Write-NotchLog $(if ($script:shotWatch.Watching) { 'Print: vigia ligado' } else { 'Print: vigia espera a pasta' })
}

# Liga, troca ou solta o vigia conforme o ajuste e o estado do notch. Sem -Force, vigia de pé na mesma pasta fica como está
function Sync-Screenshots([switch]$Force) {
    try {
        if ($null -ne (Get-ScreenshotsPause)) {
            if ($script:shotWatch -or $script:shotRecent.Count) { Stop-Screenshots; Write-NotchLog 'Print: vigia solto' }
            return
        }
        $folder = & $script:SHOT_FOLDER
        if ([string]::IsNullOrEmpty($folder)) {
            if ($script:shotWatch) { Stop-Screenshots }
            if (-not $script:shotNoFolderLogged) { $script:shotNoFolderLogged = $true; Write-NotchLog 'Print: sem pasta de prints local' }
            return
        }
        $script:shotNoFolderLogged = $false
        if ($script:shotWatch -and -not $Force -and [string]$script:shotWatchFolder -ieq [string]$folder) { return }
        $old = $script:shotWatch
        $script:shotWatch = $null
        if ($old) { try { $old.Dispose() } catch {} }
        try { Start-ScreenshotWatch $folder }
        catch {
            $inner = $_.Exception; if ($inner.InnerException) { $inner = $inner.InnerException }
            if ($inner -isnot [System.IO.DirectoryNotFoundException]) { throw }
            # nem a pasta nem a pasta-mãe existem: nada a vigiar
            $script:shotWatch = $null; $script:shotWatchFolder = $null
            if (-not $script:shotNoFolderLogged) { $script:shotNoFolderLogged = $true; Write-NotchLog 'Print: sem pasta de prints local' }
        }
    } catch {
        $script:shotWatch = $null; $script:shotWatchFolder = $null
        Write-NotchLog "Print: falhou $($_.Exception.GetType().Name)"
    }
}

# Texto que vai para a área de transferência: com aspas se o caminho tem espaço (o terminal cola como um argumento só)
function Get-ShotPathText([string]$path) {
    if ($path -match '\s') { return '"' + $path + '"' }
    $path
}

function Set-ShotClipboard([string]$text) {
    for ($i = 1; $i -le 3; $i++) {
        try { & $script:SHOT_CLIPBOARD $text; return $true } catch { if ($i -lt 3) { Start-Sleep -Milliseconds 50 } }   # a área está em uso por outro programa
    }
    $false
}

# screenshotAct: copiar caminho, abrir ou mandar ao celular. Só id conhecido e arquivo que ainda existe
function Invoke-ScreenshotAction($msg) {
    $id = ''; $action = ''
    try {
        $id = [string]$msg.id; $action = [string]$msg.action
        if ($id -cnotmatch '^[0-9a-f]{16}\z' -or $SHOT_ACTIONS -cnotcontains $action) { return }
        $entry = Find-ShotById $id
        $ok = $false
        if ($entry -and [IO.File]::Exists([string]$entry.path) -and (Test-ShotExtension ([string]$entry.path))) {
            switch ($action) {
                'copyPath' {
                    $ok = Set-ShotClipboard (Get-ShotPathText ([string]$entry.path))
                    if ($ok) { Write-NotchLog 'Print: caminho copiado' }
                }
                'open' {
                    & $script:SHOT_OPEN ([string]$entry.path)
                    $ok = $true
                    Write-NotchLog 'Print: aberto'
                }
                'send' {
                    $before = ''
                    if ($script:outboxItem) { $before = [string]$script:outboxItem.id }
                    Send-OutboxPath ([string]$entry.path)   # o estado volta pelo phoneTransfer de sempre
                    $item = $script:outboxItem
                    $ok = [bool]($item -and [string]$item.id -cne $before -and [string]$item.state -ceq 'waiting')
                    if ($ok) { Write-NotchLog 'Print: enviado ao celular' }
                }
            }
        } elseif ($entry) {
            Receive-ScreenshotGone ([string]$entry.path)   # o arquivo sumiu sem o vigia avisar: tira o cartão
        }
        Send-ToUi @{ type = 'screenshotResult'; id = $id; action = $action; ok = $ok }
    } catch {
        Write-NotchLog "Print: falhou $($_.Exception.GetType().Name)"
        if ($id -cmatch '^[0-9a-f]{16}\z' -and $SHOT_ACTIONS -ccontains $action) { try { Send-ToUi @{ type = 'screenshotResult'; id = $id; action = $action; ok = $false } } catch {} }
    }
}
