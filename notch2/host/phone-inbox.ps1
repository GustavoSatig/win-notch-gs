# ---------- CELULAR: MANDAR LINK E ARQUIVO (do celular para o PC) ----------
# O app do celular aparece no Compartilhar do Android. A ponte (phone\inbox.js) valida e grava em <dados>\celular\recebidos\:
#   <id>.json  { v:1, kind:'link', id, url, device }  ou  { v:1, kind:'file', id, name, size, device }   (+ <id>.part com os bytes do arquivo)
# O host confere DE NOVO e decide:
#   link    -> cartão "Abrir link do celular?" por 2 min: [Abrir] [Copiar] [Ignorar]. Nunca abre sozinho. Só http/https, sem usuário e senha.
#   arquivo -> <Downloads>\Do celular\<nome limpo>, com a marca da internet (Zone.Identifier). Programa ou script (lista fixa por extensão
#              final; sem extensão também) é guardado sem abrir: o cartão só tem [Mostrar na pasta]. Resposta à ponte em <id>.res.
# Modo Jogo recusa. Pasta insegura (ACL) = recurso desligado e uma linha no log. Log: só o evento e o motivo, nunca nome, endereço, domínio nem caminho.
# Mensagens: phoneInbox (H->U: a lista, só o que aconteceu há pouco) | phoneInboxAct { id, action: 'open' | 'copy' | 'dismiss' | 'reveal' } (U->H). Contrato: CONTRATOS.md §2.11 e §9
# Usa: $PHONE_DIR (phone.ps1), $win, $script:uiReady, $script:gameOn, Send-ToUi, Write-NotchLog, Test-PhoneEnabled, Test-ApiFolders (api.ps1),
#      Notch2.FolderWatch (watchers.cs) e Notch2.PhoneInbox.Files (phone-inbox.cs)

$INBOX_DIR         = Join-Path $PHONE_DIR 'recebidos'
$INBOX_LINK_TTL_S  = 120          # o cartão do link vale 2 min
$INBOX_FILE_CARD_S = 5            # o cartão de arquivo recebido fica 5 s
$INBOX_MIN_FREE    = 1GB          # sobrar pelo menos isto na unidade de Downloads
$INBOX_MAX_BYTES   = 100MB
$INBOX_ITEMS_MAX   = 10           # itens na lista que vai à interface
$INBOX_REQ_MAX     = 4096         # tamanho máximo do <id>.json
$INBOX_REQ_AGE_S   = 60           # <id>.json mais velho que isto é descartado
$INBOX_URL_MAX     = 2048
# Extensões de programa ou script: guardadas sem abrir (a extensão FINAL decide: foto.jpg.exe = exe)
$INBOX_RISKY_EXT = @('exe', 'com', 'scr', 'pif', 'msi', 'msix', 'msixbundle', 'appx', 'appxbundle', 'bat', 'cmd', 'ps1', 'psm1', 'psd1', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh', 'hta', 'cpl', 'lnk', 'url', 'reg', 'inf', 'dll', 'sys', 'jar', 'iso', 'img', 'vhd', 'vhdx', 'chm', 'application', 'gadget', 'msc', 'scf', 'settingcontent-ms', 'library-ms', 'appref-ms', 'py', 'pyw')

$script:inboxOn      = $false
$script:inboxWatch   = $null
$script:inboxItems   = New-Object System.Collections.ArrayList   # @{ id; kind; at; ... }, o mais novo no fim
$script:inboxJobs    = New-Object System.Collections.ArrayList   # cópias em segundo plano (Notch2.PhoneInbox.CopyJob)
$script:inboxLastJson = ''
$script:inboxDownloadsOverride = $null   # só os testes
$script:inboxFreeOverride      = $null   # só os testes: bytes livres

function Get-InboxNowMs { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }

# Pasta Downloads do usuário (o Gustavo pode ter mudado de lugar): registro User Shell Folders, com as variáveis expandidas
function Get-InboxDownloadsDir {
    if ($script:inboxDownloadsOverride) { return [string]$script:inboxDownloadsOverride }
    $dir = $null
    try {
        $raw = (Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders' -Name '{374DE290-123F-4565-9164-39C4925E467B}' -ErrorAction Stop).'{374DE290-123F-4565-9164-39C4925E467B}'
        if ($raw) { $dir = [Environment]::ExpandEnvironmentVariables([string]$raw) }
    } catch {}
    if (-not $dir -or -not [IO.Path]::IsPathRooted($dir)) { $dir = Join-Path $env:USERPROFILE 'Downloads' }
    $dir
}

# Nome final: sem <>:"/\|?* nem controle, sem ponto ou espaço no fim, sem nome reservado do Windows, até 120 caracteres mantendo a extensão
function Get-InboxSafeName([string]$name) {
    $n = [regex]::Replace([string]$name, '[\x00-\x1f\x7f<>:"/\\|?*]', '')
    $n = $n.Trim().TrimEnd('.', ' ').TrimStart(' ')
    if ($n.Length -eq 0 -or $n -match '^\.+$') { return 'arquivo' }
    $ext = [IO.Path]::GetExtension($n)
    if ($ext.Length -gt 30) { $ext = $ext.Substring(0, 30) }
    $stem = $n.Substring(0, $n.Length - [IO.Path]::GetExtension($n).Length)
    if ($stem.Length -eq 0) { $stem = 'arquivo' }
    $stem = $stem.TrimEnd('.', ' ')
    if ($stem.Length -eq 0) { $stem = 'arquivo' }
    if ($stem -imatch '^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$') { $stem = '_' + $stem }
    $room = 120 - $ext.Length
    if ($stem.Length -gt $room) { $stem = $stem.Substring(0, [Math]::Max(1, $room)).TrimEnd('.', ' ') }
    $stem + $ext
}

# Programa ou script? (extensão final na lista; sem extensão = sim)
function Test-InboxRisky([string]$fileName) {
    $ext = [IO.Path]::GetExtension($fileName)
    if ([string]::IsNullOrEmpty($ext) -or $ext -eq '.') { return $true }
    $INBOX_RISKY_EXT -contains $ext.TrimStart('.').ToLowerInvariant()
}

# Caminho livre na pasta: repetido vira "nome (2).ext"
function Get-InboxFreePath([string]$dir, [string]$fileName) {
    $path = Join-Path $dir $fileName
    if (-not [IO.File]::Exists($path) -and -not [IO.Directory]::Exists($path)) { return $path }
    $stem = [IO.Path]::GetFileNameWithoutExtension($fileName); $ext = [IO.Path]::GetExtension($fileName)
    for ($i = 2; $i -lt 1000; $i++) {
        $path = Join-Path $dir "$stem ($i)$ext"
        if (-not [IO.File]::Exists($path) -and -not [IO.Directory]::Exists($path)) { return $path }
    }
    $null
}

# Endereço do link conferido de novo com [Uri]: devolve @{ url; host } ou $null
function ConvertTo-InboxLink([string]$text) {
    $t = ([string]$text).Trim()
    if ($t.Length -eq 0 -or $t.Length -gt $INBOX_URL_MAX -or $t -match '[\x00-\x20\x7f]') { return $null }
    $uri = $null
    if (-not [Uri]::TryCreate($t, [UriKind]::Absolute, [ref]$uri)) { return $null }
    if ($uri.Scheme -ne 'http' -and $uri.Scheme -ne 'https') { return $null }
    if ($uri.UserInfo.Length -gt 0 -or $uri.Host.Length -eq 0) { return $null }
    @{ url = $t; host = $uri.Host }
}

function Get-InboxFreeBytes([string]$dir) {
    if ($null -ne $script:inboxFreeOverride) { return [int64]$script:inboxFreeOverride }
    try {
        $root = [IO.Path]::GetPathRoot($dir)
        if ($root.StartsWith('\\')) { return [int64]::MaxValue }   # pasta de rede: quem manda é a gravação
        return ([IO.DriveInfo]$root).AvailableFreeSpace
    } catch { return [int64]::MaxValue }
}

function Test-InboxReparse([string]$path) {
    try { [bool]([int][IO.File]::GetAttributes($path) -band [int][IO.FileAttributes]::ReparsePoint) } catch { $true }
}

# A lista que vai à interface: os links ainda esperando e os arquivos recentes (a interface mostra o cartão do que mudou)
function Get-InboxMessage {
    $items = @(foreach ($i in $script:inboxItems) {
        if ($i.kind -eq 'link') { @{ id = $i.id; kind = 'link'; at = $i.at; host = $i.host; url = $i.url; state = $i.state } }
        else { @{ id = $i.id; kind = 'file'; at = $i.at; name = $i.name; size = $i.size; risky = [bool]$i.risky; state = $i.state } }
    })
    @{ type = 'phoneInbox'; items = $items }
}

function Send-PhoneInbox([switch]$Force) {
    if (-not $script:uiReady) { return }
    $message = Get-InboxMessage
    $json = $message | ConvertTo-Json -Compress -Depth 5
    if (-not $Force -and $json -eq $script:inboxLastJson) { return }
    $script:inboxLastJson = $json
    Send-ToUi $message
}

function Add-InboxItem($item) {
    [void]$script:inboxItems.Add($item)
    while ($script:inboxItems.Count -gt $INBOX_ITEMS_MAX) { $script:inboxItems.RemoveAt(0) }
}

function Write-InboxResult([string]$id, [bool]$saved, [bool]$risky, [string]$reason) {
    try {
        $body = $(if ($saved) { '{"saved":true,"risky":' + $risky.ToString().ToLowerInvariant() + '}' } else { '{"saved":false,"reason":"' + $reason + '"}' })
        $tmp = Join-Path $INBOX_DIR "$id.tmp"
        [IO.File]::WriteAllText($tmp, $body, (New-Object Text.UTF8Encoding $false))
        [IO.File]::Move($tmp, (Join-Path $INBOX_DIR "$id.res"))
    } catch { Write-NotchLog "Recebido: resposta à ponte falhou ($($_.Exception.GetType().Name))" }
}

function Remove-InboxFile([string]$path) { try { if ([IO.File]::Exists($path)) { [IO.File]::Delete($path) } } catch {} }

# Termina um arquivo: marca da internet, item na lista, resposta à ponte
function Complete-InboxFile($job, [bool]$ok, [string]$reason) {
    $item = $job.item
    if ($ok) {
        [void][Notch2.PhoneInbox.Files]::MarkInternet($job.target)
        $item.state = 'saved'; $item.path = $job.target
        Write-NotchLog 'Recebido: arquivo (celular) ok'
        Write-InboxResult $job.id $true ([bool]$item.risky) ''
    } else {
        $item.state = 'failed'
        Write-NotchLog "Recebido: arquivo (celular) falhou $reason"
        Write-InboxResult $job.id $false $false $reason
    }
    $item.at = Get-InboxNowMs
    Send-PhoneInbox
}

# Um <id>.json de arquivo: confere o .part, escolhe o nome e move (mesma unidade) ou copia em segundo plano (outra unidade)
function Receive-InboxFile($req, [string]$id) {
    $name = [string]$req.name; $size = [int64]0
    try { $size = [int64]$req.size } catch {}
    $part = Join-Path $INBOX_DIR "$id.part"
    $fail = {
        param([string]$reason)
        Remove-InboxFile $part
        Write-NotchLog "Recebido: arquivo (celular) falhou $reason"
        Write-InboxResult $id $false $false $reason
    }
    if ($script:gameOn) { & $fail 'jogo'; return }
    if ($name.Length -eq 0 -or $name.Length -gt 255 -or $size -lt 0 -or $size -gt $INBOX_MAX_BYTES) { & $fail 'pedido'; return }
    if (-not [IO.File]::Exists($part) -or (Test-InboxReparse $part) -or ([IO.FileInfo]$part).Length -ne $size) { & $fail 'arquivo'; return }
    $safe = Get-InboxSafeName $name
    $risky = Test-InboxRisky $safe
    $dir = Join-Path (Get-InboxDownloadsDir) 'Do celular'
    try { [void][IO.Directory]::CreateDirectory($dir) } catch { & $fail 'pasta'; return }
    if ((Get-InboxFreeBytes $dir) - $size -lt $INBOX_MIN_FREE) { & $fail 'espaco'; return }
    $target = Get-InboxFreePath $dir $safe
    if (-not $target) { & $fail 'pasta'; return }
    $item = @{ id = $id; kind = 'file'; at = (Get-InboxNowMs); name = (Split-Path $target -Leaf); size = $size; risky = $risky; state = 'receiving'; path = $null }
    Add-InboxItem $item
    $job = @{ id = $id; target = $target; item = $item; copy = $null }
    $sameDrive = ([IO.Path]::GetPathRoot($part)).Equals([IO.Path]::GetPathRoot($target), [StringComparison]::OrdinalIgnoreCase)
    if ($sameDrive) {
        try { [IO.File]::Move($part, $target) } catch { $script:inboxItems.Remove($item); & $fail 'mover'; return }
        Complete-InboxFile $job $true ''
    } else {
        $job.copy = [Notch2.PhoneInbox.Files]::StartCopy($part, $target)
        [void]$script:inboxJobs.Add($job)
        $script:inboxTimer.Start()
    }
}

# Um <id>.json de link: vira um cartão por 2 min (nunca abre sozinho)
function Receive-InboxLink($req, [string]$id) {
    if ($script:gameOn) { Write-NotchLog 'Recebido: link (celular) ignorado jogo'; return }
    $link = ConvertTo-InboxLink ([string]$req.url)
    if (-not $link) { Write-NotchLog 'Recebido: link (celular) ignorado url'; return }
    Add-InboxItem @{ id = $id; kind = 'link'; at = (Get-InboxNowMs); host = $link.host; url = $link.url; state = 'asking' }
    $script:inboxTimer.Start()
    Write-NotchLog 'Recebido: link (celular) mostrado'
    Send-PhoneInbox
}

function Invoke-InboxPass {
    if (-not $script:inboxOn) { return }
    try {
        foreach ($file in @([IO.Directory]::GetFiles($INBOX_DIR, '*.json') | Sort-Object | Select-Object -First 20)) {
            $leaf = [IO.Path]::GetFileNameWithoutExtension($file)
            $age = ([DateTime]::UtcNow - [IO.File]::GetLastWriteTimeUtc($file)).TotalSeconds
            $size = 0; try { $size = ([IO.FileInfo]$file).Length } catch {}
            $text = $null
            if ($leaf -match '^[0-9a-f]{16,32}$' -and $size -le $INBOX_REQ_MAX -and $age -le $INBOX_REQ_AGE_S -and -not (Test-InboxReparse $file)) { try { $text = [IO.File]::ReadAllText($file) } catch {} }
            Remove-InboxFile $file
            if ($null -eq $text) { Write-NotchLog 'Recebido: pedido recusado (velho, grande ou link)'; Remove-InboxFile (Join-Path $INBOX_DIR "$leaf.part"); continue }
            $req = $null; try { $req = $text | ConvertFrom-Json } catch {}
            if (-not $req -or [int]$req.v -ne 1 -or [string]$req.id -ne $leaf) { Write-NotchLog 'Recebido: pedido recusado (formato)'; Remove-InboxFile (Join-Path $INBOX_DIR "$leaf.part"); continue }
            if ([string]$req.kind -eq 'link') { Receive-InboxLink $req $leaf }
            elseif ([string]$req.kind -eq 'file') { Receive-InboxFile $req $leaf }
            else { Write-NotchLog 'Recebido: pedido recusado (tipo)' }
        }
    } catch { Write-NotchLog "Recebido: $($_.Exception.GetType().Name)" }
}

# A cada 250 ms: cópias terminadas, link vencido e arquivo que já passou do cartão
function Invoke-InboxTick {
    try {
        $now = Get-InboxNowMs; $changed = $false
        foreach ($job in @($script:inboxJobs)) {
            if ($job.copy.Done) {
                $script:inboxJobs.Remove($job)
                if ([string]$job.copy.Error) { $script:inboxItems.Remove($job.item); Complete-InboxFile $job $false 'copia' } else { Complete-InboxFile $job $true '' }
            }
        }
        foreach ($i in @($script:inboxItems)) {
            if ($i.kind -eq 'link' -and $i.state -eq 'asking' -and ($now - $i.at) -gt ($INBOX_LINK_TTL_S * 1000)) { $i.state = 'dismissed'; $i.at = $now; $changed = $true; Write-NotchLog 'Recebido: link (celular) ignorado (venceu)' }
        }
        if ($changed) { Send-PhoneInbox }
        $busy = $script:inboxJobs.Count -gt 0 -or @($script:inboxItems | Where-Object { $_.state -eq 'asking' }).Count -gt 0
        if (-not $busy) { $script:inboxTimer.Stop() }
    } catch { Write-NotchLog "Recebido (tick): $($_.Exception.GetType().Name)" }
}

# phoneInboxAct { id, action }: só o id da última lista; nada de texto da interface vira caminho ou endereço
function Invoke-PhoneInboxAction($msg) {
    try {
        $id = [string]$msg.id; $action = [string]$msg.action
        $item = $script:inboxItems | Where-Object { $_.id -eq $id } | Select-Object -First 1
        if (-not $item -or @('open', 'copy', 'dismiss', 'reveal') -notcontains $action) { return }
        if ($item.kind -eq 'link') {
            if ($item.state -ne 'asking') { return }
            $link = ConvertTo-InboxLink ([string]$item.url)
            if (-not $link) { return }
            switch ($action) {
                'open'    { $item.state = 'opened'; [void][Diagnostics.Process]::Start((New-Object Diagnostics.ProcessStartInfo $link.url -Property @{ UseShellExecute = $true })); Write-NotchLog 'Recebido: link (celular) aberto' }
                'copy'    { $item.state = 'dismissed'; [System.Windows.Clipboard]::SetText($link.url); Write-NotchLog 'Recebido: link (celular) copiado' }
                'dismiss' { $item.state = 'dismissed'; Write-NotchLog 'Recebido: link (celular) ignorado' }
            }
        } else {
            $path = [string]$item.path
            if ($item.state -ne 'saved' -or -not $path -or -not [IO.File]::Exists($path)) { return }
            switch ($action) {
                'open'    { if ($item.risky) { return }; [void][Diagnostics.Process]::Start((New-Object Diagnostics.ProcessStartInfo $path -Property @{ UseShellExecute = $true })) }
                'reveal'  { [void][Diagnostics.Process]::Start('explorer.exe', ('/select,"' + $path + '"')) }
                'dismiss' { $item.state = 'seen' }
            }
        }
        $item.at = Get-InboxNowMs
        Send-PhoneInbox
    } catch { Write-NotchLog "Recebido (ação): $($_.Exception.GetType().Name)" }
}

# Liga com o Celular: cria a pasta, confere a ACL, esvazia e vigia. Pasta insegura = desligado
function Sync-PhoneInbox {
    $want = Test-PhoneEnabled
    if ($want -and -not $script:inboxOn) {
        try {
            [void][IO.Directory]::CreateDirectory($INBOX_DIR)
            if (Get-Command Test-ApiFolders -ErrorAction SilentlyContinue) {
                $problem = Test-ApiFolders @($INBOX_DIR)
                if ($problem) { Write-NotchLog "Recebido: desligado, a pasta não é segura ($problem)"; return }
            }
            foreach ($f in @([IO.Directory]::GetFiles($INBOX_DIR))) { Remove-InboxFile $f }
            if ($win -and ('Notch2.FolderWatch' -as [type])) { $script:inboxWatch = New-Object Notch2.FolderWatch($INBOX_DIR, '*.json', $false, $win.Dispatcher, [Action]{ Invoke-InboxPass }) }
            $script:inboxOn = $true
        } catch { Write-NotchLog "Recebido (ligar): $($_.Exception.GetType().Name)" }
    } elseif (-not $want -and $script:inboxOn) { Stop-PhoneInbox }
    if ($script:inboxOn) { Send-PhoneInbox -Force }
}

function Stop-PhoneInbox {
    $script:inboxOn = $false
    try { $script:inboxTimer.Stop() } catch {}
    if ($script:inboxWatch) { try { $script:inboxWatch.Dispose() } catch {}; $script:inboxWatch = $null }
    $script:inboxItems.Clear(); $script:inboxJobs.Clear()
    try { if ([IO.Directory]::Exists($INBOX_DIR)) { foreach ($f in @([IO.Directory]::GetFiles($INBOX_DIR))) { Remove-InboxFile $f } } } catch {}
}

$script:inboxTimer = New-Object System.Windows.Threading.DispatcherTimer
$script:inboxTimer.Interval = [TimeSpan]::FromMilliseconds(250)
$script:inboxTimer.Add_Tick({ Invoke-InboxTick })
if ($script:csBundled -notcontains 'phone-inbox.cs') { try { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'phone-inbox.cs'))) } catch { Write-NotchLog "Recebido (compilar): $_" } }
