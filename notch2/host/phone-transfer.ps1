# ---------- CELULAR: ÁREA DE TRANSFERÊNCIA (só texto, só por botão) ----------
# PC -> celular: o botão "Mandar o texto copiado" (Note > Celular) lê o texto da área de transferência e grava <dados>\celular\area\para-celular.json
#   ({ v, id, text, createdAt, expiresAt }, .tmp e rename); a ponte guarda só na memória (2 min, uso único), apaga o arquivo e avisa o celular por push.
#   O estado volta no estado.json da ponte (transfer.out: waiting | taken | expired) e o host repassa à interface.
#   Recusas (nada é gravado): vazio, grande (> 20 000 caracteres), sensivel (formato ExcludeClipboardContentFromMonitorProcessing, o que os
#   gerenciadores de senha usam [S]), sem-aparelho (nenhum celular pareado), desligada (a ponte não está ok).
# Celular -> PC: o celular manda por POST /api/clipboard; a ponte grava para-pc-<id>.json; o host lê (até 96 KB, nunca link, até 10 s de idade),
#   apaga, põe o texto na área de transferência SEM entrar no histórico do Windows (Win+V) nem na nuvem (CanIncludeInClipboardHistory e
#   CanUploadToCloudClipboard = 0) e responde resposta-<id>.json ({ v, id, ok, erro: null | 'falhou' | 'fechado' }). Até 3 tentativas de 50 ms se
#   o Windows disser que a área de transferência está ocupada. O notch mostra "Texto do celular copiado · N caracteres" (nunca o conteúdo).
# A pasta area\ tem a mesma regra de permissão da API local (Test-ApiFolders): insegura = recurso desligado e uma linha no log. O host a esvazia ao abrir e ao fechar.
# Mensagens: phoneClipSend {} (U->H); phoneTransfer { out, inbox } (H->U, só quando muda). Contrato: CONTRATOS.md §2.11, §3 e §9.
# Arquivo do PC para o celular (seção "PC -> celular: arquivo", no fim deste arquivo): phoneSendFile (soltar no notch) | phoneSendPick ("Mandar arquivo...") | phoneSendCancel.
# Log: "Área: para o celular ok" | "Área: para o celular recusado <motivo>" | "Área: do celular ok"; nunca o texto, o tamanho nem o nome do aparelho.
# Leitor e escritor da área de transferência são trocáveis ($script:CLIP_READ e $script:CLIP_WRITE: os testes passam falsos).
# Usa: $PHONE_DIR (phone.ps1), $win, $script:uiReady, $script:gameOn, Send-ToUi, Write-NotchLog, Test-PhoneEnabled e Read-PhoneState (phone.ps1),
#      Test-ApiFolders (api.ps1), Notch2.FolderWatch (watchers.cs)

$TRANSFER_DIR       = Join-Path $PHONE_DIR 'area'
$TRANSFER_OUT_FILE  = Join-Path $TRANSFER_DIR 'para-celular.json'
$TRANSFER_TEXT_MAX  = 20000        # caracteres (UTF-16), o mesmo limite da ponte
$TRANSFER_FILE_MAX  = 98304        # 96 KB: o que a ponte aceita no corpo
$TRANSFER_TTL_S     = 120          # quanto o texto do PC espera o celular
$TRANSFER_IN_AGE_S  = 10           # pedido do celular mais velho que isto é descartado (a ponte espera 3 s)
$TRANSFER_PICKUP_S  = 8            # a ponte não mostrou o texto no estado.json em tantos segundos = perdeu (caiu ou reiniciou)
$TRANSFER_INBOX_MAX = 10           # últimos textos que chegaram do celular (só na memória, sem o texto)
$TRANSFER_TRIES     = 3            # tentativas na área de transferência ocupada
$TRANSFER_TRY_MS    = 50
$TRANSFER_OWN_FILE  = '^(para-celular|para-pc-[0-9a-f]{16}|resposta-[0-9a-f]{16})\.(json(\.(\d+\.)?tmp)?|tmp)$'   # o arquivo final e os temporários (.tmp do host, .json.<pid>.tmp da ponte)

$script:transferOn    = $false     # pasta segura e vigia de pé
$script:transferWatch = $null      # Notch2.FolderWatch de area\para-pc-*.json
$script:transferOut   = $null      # @{ id; state: reading | waiting | taken | expired | refused; reason; by; sentAt (DateTime UTC) } ou $null
$script:transferInbox = New-Object System.Collections.Generic.List[object]   # @{ id; at; length }, o mais novo primeiro
$script:transferSent  = ''         # última mensagem mandada à interface (só manda quando muda)

# Relógio e área de transferência trocáveis (os testes passam falsos)
$script:TRANSFER_CLOCK = { [DateTime]::UtcNow }
# Devolve @{ text; sensitive }: texto copiado (ou $null) e se o app marcou como sensível. Sensível: o texto nem é lido
$script:CLIP_READ = {
    $r = @{ text = $null; sensitive = $false }
    if ([System.Windows.Clipboard]::ContainsData('ExcludeClipboardContentFromMonitorProcessing')) { $r.sensitive = $true; return $r }
    if ([System.Windows.Clipboard]::ContainsText()) { $r.text = [System.Windows.Clipboard]::GetText() }
    $r
}
# Põe o texto (param) na área de transferência, fora do histórico do Windows e da nuvem
$script:CLIP_WRITE = {
    param([string]$text)
    $data = New-Object System.Windows.DataObject
    $data.SetText($text)
    foreach ($format in 'CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard') { $data.SetData($format, [IO.MemoryStream]::new([byte[]]@(0, 0, 0, 0))) }   # DWORD 0
    [System.Windows.Clipboard]::SetDataObject($data, $true)
}

# ---------- funções puras ----------

function Format-PhoneTransferTime([DateTime]$utc) { $utc.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", [Globalization.CultureInfo]::InvariantCulture) }

# O fim de linha do Windows vira \n (o mesmo que a ponte faz)
function ConvertTo-PhoneTransferText([string]$text) { $text.Replace("`r`n", "`n") }

# O texto serve? $null = sim; senão o motivo: vazio (nada, só espaço ou tem NUL) | grande
function Get-PhoneTransferTextProblem([string]$text) {
    if ([string]::IsNullOrWhiteSpace($text) -or $text.Contains([string][char]0)) { return 'vazio' }
    if ($text.Length -gt $TRANSFER_TEXT_MAX) { return 'grande' }
    $null
}

# Roda a operação até $TRANSFER_TRIES vezes (a área de transferência do Windows fica ocupada por instantes); a última falha sobe
function Invoke-PhoneClipRetry([scriptblock]$operation) {
    for ($i = 1; $i -le $TRANSFER_TRIES; $i++) {
        try { return (& $operation) }
        catch {
            if ($i -ge $TRANSFER_TRIES) { throw }
            Start-Sleep -Milliseconds $TRANSFER_TRY_MS
        }
    }
}

# Grava o arquivo inteiro de uma vez (.tmp e rename: o outro lado nunca lê pela metade)
function Write-PhoneTransferFile([string]$path, [string]$json) {
    $tmp = "$path.tmp"
    [IO.File]::WriteAllText($tmp, $json, (New-Object Text.UTF8Encoding $false))
    if ([IO.File]::Exists($path)) { [IO.File]::Delete($path) }
    [IO.File]::Move($tmp, $path)
}

# A mensagem phoneTransfer para a interface: o estado do envio ao celular e o que chegou do celular (sem texto)
function Get-PhoneTransferMessage {
    $out = $null
    $o = $script:transferOut
    if ($o) {
        $out = @{ kind = 'clip'; state = [string]$o.state }
        if ($o.reason) { $out.reason = [string]$o.reason }
        if ($o.by) { $out.by = [string]$o.by }
    }
    # Arquivo do PC para o celular (mais abaixo): vale o envio mais recente, texto ou arquivo
    $f = $script:outboxOut
    if ($f -and (-not $o -or $f.sentAt -gt $o.sentAt)) { $out = Get-OutboxOutMessage $f }
    $inbox = @(foreach ($item in $script:transferInbox) { @{ id = [string]$item.id; kind = 'clip'; at = [string]$item.at; length = [int]$item.length } })
    @{ type = 'phoneTransfer'; out = $out; inbox = $inbox }
}

# Manda a mensagem (só quando mudou, ou com -Force)
function Send-PhoneTransfer([switch]$Force) {
    if (-not $script:uiReady) { return }
    $message = Get-PhoneTransferMessage
    $json = $message | ConvertTo-Json -Compress -Depth 5
    if (-not $Force -and $json -eq $script:transferSent) { return }
    $script:transferSent = $json
    Send-ToUi $message
}

# ---------- PC -> celular ----------

function Set-PhoneTransferRefused([string]$reason) {
    $script:transferOut = @{ id = ''; state = 'refused'; reason = $reason; by = $null; sentAt = (& $script:TRANSFER_CLOCK) }
    Write-NotchLog "Área: para o celular recusado $reason"
    Send-PhoneTransfer -Force   # cada recusa reinicia o aviso na interface, mesmo igual à anterior
}

# phoneClipSend: lê o texto copiado no PC e deixa para o celular pegar
function Invoke-PhoneClipSend {
    try {
        if ($script:gameOn) { return }   # o botão não existe no Modo Jogo (o notch fica escondido)
        if (-not $script:transferOn -or -not (Test-PhoneEnabled)) { return Set-PhoneTransferRefused 'desligada' }
        $state = Read-PhoneState
        if (-not $state -or $state.error) { return Set-PhoneTransferRefused 'desligada' }
        if (@($state.devices).Count -eq 0) { return Set-PhoneTransferRefused 'sem-aparelho' }
        $script:transferOut = @{ id = ''; state = 'reading'; sentAt = (& $script:TRANSFER_CLOCK) }
        Send-PhoneTransfer
        $read = $null
        try { $read = Invoke-PhoneClipRetry { & $script:CLIP_READ } } catch { $read = $null }
        if ($read -and $read.sensitive) { return Set-PhoneTransferRefused 'sensivel' }
        $text = $(if ($read -and $read.text) { ConvertTo-PhoneTransferText ([string]$read.text) } else { '' })
        $problem = Get-PhoneTransferTextProblem $text
        if ($problem) { return Set-PhoneTransferRefused $problem }
        $now = & $script:TRANSFER_CLOCK
        $id = [guid]::NewGuid().ToString('N').Substring(0, 16)
        $json = @{ v = 1; id = $id; text = $text; createdAt = (Format-PhoneTransferTime $now); expiresAt = (Format-PhoneTransferTime $now.AddSeconds($TRANSFER_TTL_S)) } | ConvertTo-Json -Compress
        Write-PhoneTransferFile $TRANSFER_OUT_FILE $json
        $script:transferOut = @{ id = $id; state = 'waiting'; sentAt = $now }
        Write-NotchLog 'Área: para o celular ok'
        Send-PhoneTransfer -Force
    } catch {
        $script:transferOut = $null
        Write-NotchLog "Área (enviar): $($_.Exception.GetType().Name)"
        try { Set-PhoneTransferRefused 'desligada' } catch {}
    }
}

# Atualiza o estado do texto que está esperando o celular com o que a ponte conta no estado.json (taken, expired) e com o prazo
function Update-PhoneTransferState($phoneState) {
    $o = $script:transferOut
    if (-not $o -or [string]$o.state -ne 'waiting') { return }
    $seen = $null
    if ($phoneState -and $phoneState.transfer -and $phoneState.transfer.out -and [string]$phoneState.transfer.out.id -ceq [string]$o.id) { $seen = $phoneState.transfer.out }
    $age = ((& $script:TRANSFER_CLOCK) - $o.sentAt).TotalSeconds
    if ($seen -and [string]$seen.state -eq 'taken') {
        $by = [string]$seen.by
        $script:transferOut = @{ id = $o.id; state = 'taken'; by = $(if ($by.Length -gt 40) { $by.Substring(0, 40) } else { $by }); sentAt = $o.sentAt }
    }
    elseif (($seen -and [string]$seen.state -eq 'expired') -or (-not $seen -and $age -gt $TRANSFER_PICKUP_S) -or $age -gt ($TRANSFER_TTL_S + $TRANSFER_PICKUP_S)) {
        $script:transferOut = @{ id = $o.id; state = 'expired'; sentAt = $o.sentAt }
    }
    else { return }
    Send-PhoneTransfer
}

# ---------- celular -> PC ----------

function Write-PhoneTransferAnswer([string]$id, [bool]$ok, [string]$error) {
    try {
        $answer = @{ v = 1; id = $id; ok = $ok; erro = $(if ($error) { $error } else { $null }) } | ConvertTo-Json -Compress
        Write-PhoneTransferFile (Join-Path $TRANSFER_DIR "resposta-$id.json") $answer
    } catch { Write-NotchLog "Área (resposta): $($_.Exception.GetType().Name)" }
}

# Lê os pedidos do celular (para-pc-<id>.json), apaga cada um, põe o texto na área de transferência e responde
function Invoke-PhoneTransferPass {
    if (-not $script:transferOn) { return }
    try {
        $files = @([IO.Directory]::GetFiles($TRANSFER_DIR, 'para-pc-*.json') | Sort-Object | Select-Object -First 5)
        foreach ($file in $files) {
            $name = [IO.Path]::GetFileName($file)
            $id = ''
            if ($name -cmatch '^para-pc-([0-9a-f]{16})\.json$') { $id = $Matches[1] }
            $age = ([DateTime]::UtcNow - [IO.File]::GetLastWriteTimeUtc($file)).TotalSeconds
            $size = 0; try { $size = ([IO.FileInfo]$file).Length } catch {}
            $attrs = 0; try { $attrs = [int][IO.File]::GetAttributes($file) } catch {}
            $text = $null
            if ($id -and $size -le $TRANSFER_FILE_MAX -and $age -le $TRANSFER_IN_AGE_S -and -not ($attrs -band [int][IO.FileAttributes]::ReparsePoint)) { try { $text = [IO.File]::ReadAllText($file) } catch {} }
            try { [IO.File]::Delete($file) } catch {}
            if (-not $id) { Write-NotchLog 'Área: pedido do celular recusado (nome)'; continue }
            if ($null -eq $text) { Write-NotchLog 'Área: pedido do celular recusado (velho, grande ou link)'; Write-PhoneTransferAnswer $id $false 'falhou'; continue }
            $req = $null; try { $req = $text | ConvertFrom-Json } catch {}
            $clip = $null
            if ($req -and [int]$req.v -eq 1 -and [string]$req.id -ceq $id -and $req.text -is [string]) {
                $candidate = ConvertTo-PhoneTransferText ([string]$req.text)
                if (-not (Get-PhoneTransferTextProblem $candidate)) { $clip = $candidate }
            }
            if ($null -eq $clip) { Write-NotchLog 'Área: pedido do celular recusado (formato)'; Write-PhoneTransferAnswer $id $false 'falhou'; continue }
            $ok = $false
            try { $null = Invoke-PhoneClipRetry { & $script:CLIP_WRITE $clip }; $ok = $true } catch { Write-NotchLog "Área (copiar): $($_.Exception.GetType().Name)" }
            if ($ok) {
                $script:transferInbox.Insert(0, @{ id = $id; at = (Format-PhoneTransferTime (& $script:TRANSFER_CLOCK)); length = $clip.Length })
                while ($script:transferInbox.Count -gt $TRANSFER_INBOX_MAX) { $script:transferInbox.RemoveAt($script:transferInbox.Count - 1) }
                Write-NotchLog 'Área: do celular ok'
                Write-PhoneTransferAnswer $id $true ''
                Send-PhoneTransfer -Force
            } else { Write-PhoneTransferAnswer $id $false 'falhou' }
        }
    } catch { Write-NotchLog "Área (celular): $($_.Exception.GetType().Name)" }
}

# ---------- liga e desliga ----------

# Esvazia só os arquivos desta fase na pasta area\ (nunca entra em pasta nem apaga outra coisa)
function Clear-PhoneTransferFolder {
    try {
        foreach ($f in @([IO.Directory]::GetFiles($TRANSFER_DIR))) {
            if ([IO.Path]::GetFileName($f) -cmatch $TRANSFER_OWN_FILE) { try { [IO.File]::Delete($f) } catch {} }
        }
    } catch {}
}

function Start-PhoneTransfer {
    try {
        [void][IO.Directory]::CreateDirectory($TRANSFER_DIR)
        if (Get-Command Test-ApiFolders -ErrorAction SilentlyContinue) {
            $problem = Test-ApiFolders @($TRANSFER_DIR)   # mesma regra da API local: só o usuário escreve
            if ($problem) { Write-NotchLog "Área: desligada, a pasta não é segura ($problem)"; return }
        }
        Clear-PhoneTransferFolder
        if ($win -and ('Notch2.FolderWatch' -as [type])) {
            $script:transferWatch = New-Object Notch2.FolderWatch($TRANSFER_DIR, 'para-pc-*.json', $false, $win.Dispatcher, [Action]{ Invoke-PhoneTransferPass })
        }
        $script:transferOn = $true
        Write-NotchLog 'Área: pronta'
    } catch { Write-NotchLog "Área (iniciar): $($_.Exception.GetType().Name)" }
}

function Stop-PhoneTransfer {
    Stop-PhoneOutbox
    $was = $script:transferOn
    $script:transferOn = $false
    if ($script:transferWatch) { try { $script:transferWatch.Dispose() } catch {}; $script:transferWatch = $null }
    if ([IO.Directory]::Exists($TRANSFER_DIR)) { Clear-PhoneTransferFolder }
    $script:transferOut = $null
    $script:transferInbox.Clear()
    if ($was) { Write-NotchLog 'Área: desligada' }
}

# Fica de pé com o ajuste do celular (a área de transferência vale enquanto a ponte do celular estiver ligada) e manda o estado à interface
function Sync-PhoneTransfer {
    $want = Test-PhoneEnabled
    if ($want -and -not $script:transferOn) { Start-PhoneTransfer }
    elseif (-not $want -and ($script:transferOn -or [IO.Directory]::Exists($TRANSFER_DIR))) { Stop-PhoneTransfer }
    Sync-PhoneOutbox   # o envio de arquivo segue o mesmo ajuste
    Send-PhoneTransfer -Force
}

# Chamada pelo Update-Phone (a cada mudança do estado.json e a cada 5 s): estado do texto esperando e pedidos que o vigia deixou passar
function Update-PhoneTransfer($phoneState) {
    Update-PhoneOutboxState $phoneState   # estado do arquivo mandado ao celular (não depende da pasta area\)
    if (-not $script:transferOn) { return }
    Update-PhoneTransferState $phoneState
    Invoke-PhoneTransferPass
}

# ---------- PC -> celular: arquivo ----------
# Dois jeitos, sempre por gesto do dono: soltar um arquivo no notch (a interface manda phoneSendFile com o arquivo como objeto adicional do WebView2:
# o host lê o Path do PRIMEIRO CoreWebView2File; a interface nunca vê nem manda caminho) ou "Mandar arquivo..." (phoneSendPick: caixa de escolher arquivo do WPF).
# O host confere o arquivo e grava <dados>\celular\envios\<id>.json ({ v, id, path, name, size, mtimeMs, expiresAt }, id de 128 bits, .tmp e rename);
# a ponte guarda na memória (10 min, uso único), apaga o arquivo e avisa o celular por push { t: 'file' } (nunca nome nem caminho).
# O celular baixa com o Bearer de um aparelho pareado (GET /api/outbox/<id>); a ponte confere o arquivo de novo antes de cada download.
# Recusas (nada é gravado), reason: grande (> 100 MB), pasta, link (link simbólico, junção, arquivo só na nuvem do OneDrive, ou .lnk; arquivo do OneDrive já baixado vai),
#   protegido (dentro da pasta de dados do notch ou de %USERPROFILE%\.ssh), sem-leitura (sumiu, sem permissão, caminho de rede), sem-aparelho,
#   desligada (celular ou ponte desligados, tela cheia, anti-cheat), ocupado (já há um arquivo esperando ou sendo baixado: um por vez no notch).
# Modo Jogo: o notch está escondido e a mensagem é ignorada. Nada é aberto em outro processo: só leitura do próprio arquivo e uma janela do próprio notch.
# O estado volta no estado.json da ponte (transfer.files: waiting | downloading | taken | expired | canceled; só id, estado e aparelho) e vai à interface em
#   phoneTransfer.out ({ kind: 'file', state, name, size, reason?, by? }). Log: "Envio: arquivo para o celular ok|recusado <motivo>", "Envio: baixado pelo celular",
#   "Envio: cancelado"; nunca nome nem caminho do arquivo.
# Trocáveis nos testes: $script:OUTBOX_PATH_FROM_EVENT (lê o caminho do evento), $script:OUTBOX_PICKER (caixa de escolher), $script:OUTBOX_PROTECTED, $script:OUTBOX_ANTICHEAT.

$OUTBOX_DIR        = Join-Path $PHONE_DIR 'envios'
$OUTBOX_MAX_BYTES  = 100MB
$OUTBOX_TTL_S      = 600       # quanto o arquivo espera o celular (10 min)
$OUTBOX_PICKUP_S   = 8         # a ponte não mostrou o arquivo no estado.json em tantos segundos = perdeu (caiu, reiniciou ou recusou)
$OUTBOX_PATH_MAX   = 1000
$OUTBOX_OWN_FILE   = '^(cancelar-)?[0-9a-f]{32}\.json(\.tmp)?$'

$script:outboxOn      = $false
$script:outboxOut     = $null   # o que a interface mostra: @{ id; state: waiting | downloading | taken | expired | canceled | refused; name; size; reason; by; sentAt (DateTime UTC) } ou $null
$script:outboxItem    = $null   # o arquivo que o host acompanha (a recusa nunca o troca): o mesmo formato, sem refused
$script:outboxPicking = $false  # a caixa de escolher arquivo está aberta

# Pastas onde nenhum arquivo pode ser mandado: os dados do notch (aparelhos.json, vapid.json...) e as chaves SSH
$script:OUTBOX_PROTECTED = { @($DATA, (Join-Path $env:USERPROFILE '.ssh')) }
# Arquivo do OneDrive já baixado neste PC (ponto de reanálise de nuvem, sem a marca de "só na nuvem"): abre como arquivo normal e pode ir (phone-inbox.cs)
$script:OUTBOX_IS_CLOUD_LOCAL = { param([string]$path) [bool]('Notch2.PhoneInbox.Files' -as [type]) -and [Notch2.PhoneInbox.Files]::IsLocalCloudFile($path) }
# Anti-cheat rodando? (o vigia do notch já sabe; sem ele, a lista de processos)
$script:OUTBOX_ANTICHEAT = { if ($script:stateWatch) { [bool]$script:stateWatch.AnticheatOn } else { [bool](Get-Process -Name $ANTICHEATS -ErrorAction SilentlyContinue) } }
# Caminho do PRIMEIRO arquivo do evento do WebView2 (AdditionalObjects: CoreWebView2File), ou $null. Lido aqui, dentro do tratador: o objeto só vale nele
$script:OUTBOX_PATH_FROM_EVENT = {
    param($eventArgs)
    $objects = $null
    try { $objects = $eventArgs.AdditionalObjects } catch { return $null }
    if ($null -eq $objects -or $objects.Count -lt 1) { return $null }
    $first = $objects[0]
    if ($null -eq $first -or -not $first.PSObject.Properties['Path']) { return $null }
    [string]$first.Path
}
# "Mandar arquivo...": caixa de escolher arquivo do WPF. A janela auxiliar (sem borda, transparente, por cima, no lugar do notch) é a dona da caixa: sem ela
# a caixa pode abrir atrás do notch, que fica por cima de tudo. Não segue atalhos (.lnk volta como .lnk e é recusado). Devolve o caminho ou $null
$script:OUTBOX_PICKER = {
    $owner = $null
    try {
        $owner = New-Object System.Windows.Window
        $owner.WindowStyle = 'None'; $owner.AllowsTransparency = $true; $owner.Opacity = 0; $owner.ShowInTaskbar = $false; $owner.Topmost = $true
        $owner.Width = 1; $owner.Height = 1; $owner.ShowActivated = $true
        $owner.WindowStartupLocation = 'Manual'
        if ($win) { $owner.Left = $win.Left + ($win.ActualWidth / 2); $owner.Top = $win.Top + 40 } else { $owner.Left = 200; $owner.Top = 200 }
        $owner.Show()
        $dialog = New-Object Microsoft.Win32.OpenFileDialog
        $dialog.Title = 'Escolha o arquivo para mandar ao celular'
        $dialog.CheckFileExists = $true; $dialog.Multiselect = $false; $dialog.DereferenceLinks = $false; $dialog.RestoreDirectory = $true
        if ($dialog.ShowDialog($owner)) { return [string]$dialog.FileName }
    } finally { if ($owner) { try { $owner.Close() } catch {} } }
    $null
}

# Nome mostrado no notch: sem controle, até 120 caracteres (nunca vai a log)
function Get-OutboxDisplayName([string]$name) {
    $n = [regex]::Replace([string]$name, '[\x00-\x1f\x7f]', '').Trim()
    if ($n.Length -gt 120) { $n = $n.Substring(0, 120) }
    $n
}

function Test-OutboxInside([string]$full, [string]$root) {
    if ([string]::IsNullOrWhiteSpace($root)) { return $false }
    try { $prefix = [IO.Path]::GetFullPath($root).TrimEnd('\') + '\' } catch { return $false }
    $full.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)
}

# O arquivo pode ir? Devolve @{ ok; reason; full; name; size; mtimeMs }. Só lê atributos e abre o arquivo para leitura (na hora, e fecha)
function Test-OutboxFile([string]$path) {
    $r = @{ ok = $false; reason = 'sem-leitura'; full = $null; name = ''; size = [int64]0; mtimeMs = [int64]0 }
    try {
        if ([string]::IsNullOrWhiteSpace($path) -or $path.Contains([string][char]0) -or $path.Length -gt $OUTBOX_PATH_MAX) { return $r }
        if ($path.StartsWith('\\') -or -not [IO.Path]::IsPathRooted($path)) { return $r }   # caminho de rede ou relativo
        $full = [IO.Path]::GetFullPath($path)
        if ($full.StartsWith('\\')) { return $r }
        $r.name = Get-OutboxDisplayName ([IO.Path]::GetFileName($full))
        if ([IO.Directory]::Exists($full)) { $r.reason = 'pasta'; return $r }
        if (-not [IO.File]::Exists($full)) { return $r }
        $attrs = [int][IO.File]::GetAttributes($full)
        if (($attrs -band [int][IO.FileAttributes]::ReparsePoint) -and -not (& $script:OUTBOX_IS_CLOUD_LOCAL $full)) { $r.reason = 'link'; return $r }   # link simbólico e junção; o arquivo do OneDrive já baixado também tem ponto de reanálise e vai
        if ([IO.Path]::GetExtension($full) -ieq '.lnk') { $r.reason = 'link'; return $r }
        foreach ($root in @(& $script:OUTBOX_PROTECTED)) { if (Test-OutboxInside $full ([string]$root)) { $r.reason = 'protegido'; return $r } }
        $info = New-Object IO.FileInfo $full
        $r.size = [int64]$info.Length
        if ($info.Length -gt $OUTBOX_MAX_BYTES) { $r.reason = 'grande'; return $r }
        $stream = [IO.File]::Open($full, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
        $stream.Dispose()
        $r.mtimeMs = [DateTimeOffset]::new($info.LastWriteTimeUtc, [TimeSpan]::Zero).ToUnixTimeMilliseconds()
        $r.full = $full; $r.ok = $true; $r.reason = $null
    } catch { $r.ok = $false; $r.reason = 'sem-leitura' }
    $r
}

function Get-OutboxOutMessage($f) {
    $m = @{ kind = 'file'; state = [string]$f.state; name = [string]$f.name; size = [int64]$f.size }
    if ($f.reason) { $m.reason = [string]$f.reason }
    if ($f.by) { $m.by = [string]$f.by }
    $m
}

function Set-OutboxRefused([string]$reason, $check) {
    $name = ''; $size = [int64]0
    if ($check) { $name = [string]$check.name; $size = [int64]$check.size }
    $script:outboxOut = @{ id = ''; state = 'refused'; name = $name; size = $size; reason = $reason; by = $null; sentAt = (& $script:TRANSFER_CLOCK) }
    Write-NotchLog "Envio: arquivo para o celular recusado $reason"
    Send-PhoneTransfer -Force   # cada recusa reinicia o aviso na interface
}

# Por que não dá para mandar agora: $null = pode; '' = ignora em silêncio (Modo Jogo: o notch está escondido); senão o motivo da recusa
function Get-OutboxBlock {
    if ($script:gameOn) { return '' }
    if ($script:fullscreen -or [bool](& $script:OUTBOX_ANTICHEAT)) { return 'desligada' }
    if (-not $script:outboxOn -or -not (Test-PhoneEnabled)) { return 'desligada' }
    $state = Read-PhoneState
    if (-not $state -or $state.error) { return 'desligada' }
    if (@($state.devices).Count -eq 0) { return 'sem-aparelho' }
    $o = $script:outboxItem
    if ($o -and @('waiting', 'downloading') -contains [string]$o.state) { return 'ocupado' }
    $null
}

# Troca o arquivo acompanhado (e o que a interface mostra)
function Set-OutboxItem($item) { $script:outboxItem = $item; $script:outboxOut = $item }

# Confere o arquivo e deixa o pedido para a ponte (envios\<id>.json)
function Send-OutboxPath([string]$path) {
    try {
        $block = Get-OutboxBlock
        if ($null -ne $block) { if ($block -ne '') { Set-OutboxRefused $block $null }; return }
        $check = Test-OutboxFile $path
        if (-not $check.ok) { return Set-OutboxRefused $check.reason $check }
        $now = & $script:TRANSFER_CLOCK
        $id = [guid]::NewGuid().ToString('N')   # 32 hex = 128 bits
        $json = @{ v = 1; id = $id; path = $check.full; name = $check.name; size = $check.size; mtimeMs = $check.mtimeMs; expiresAt = (Format-PhoneTransferTime $now.AddSeconds($OUTBOX_TTL_S)) } | ConvertTo-Json -Compress
        Write-PhoneTransferFile (Join-Path $OUTBOX_DIR "$id.json") $json
        Set-OutboxItem @{ id = $id; state = 'waiting'; name = $check.name; size = $check.size; reason = $null; by = $null; sentAt = $now }
        Write-NotchLog 'Envio: arquivo para o celular ok'
        Send-PhoneTransfer -Force
    } catch {
        Write-NotchLog "Envio (arquivo): $($_.Exception.GetType().Name)"
        try { Set-OutboxRefused 'desligada' $null } catch {}
    }
}

# phoneSendFile: o arquivo solto no notch. $eventArgs = os argumentos do WebMessageReceived (só aqui o AdditionalObjects é lido)
function Invoke-PhoneSendFile($eventArgs) {
    try {
        $path = & $script:OUTBOX_PATH_FROM_EVENT $eventArgs
        if ([string]::IsNullOrEmpty($path)) { return }
        Send-OutboxPath ([string]$path)
    } catch { Write-NotchLog "Envio (soltar): $($_.Exception.GetType().Name)" }
}

function Show-OutboxPicker {
    if ($script:outboxPicking) { return }
    $script:outboxPicking = $true
    try {
        $path = & $script:OUTBOX_PICKER
        if ($path) { Send-OutboxPath ([string]$path) }
    } catch { Write-NotchLog "Envio (escolher): $($_.Exception.GetType().Name)" }
    finally { $script:outboxPicking = $false }
}

# phoneSendPick: "Mandar arquivo...". Só abre a caixa se dá para mandar; ela roda fora do tratador da mensagem (a janela do notch segue viva)
function Invoke-PhoneSendPick {
    try {
        if ($script:outboxPicking) { return }
        $block = Get-OutboxBlock
        if ($null -ne $block) { if ($block -ne '') { Set-OutboxRefused $block $null }; return }
        if ($win -and $win.Dispatcher) { [void]$win.Dispatcher.BeginInvoke([Action]{ Show-OutboxPicker }, [System.Windows.Threading.DispatcherPriority]::Background) }
        else { Show-OutboxPicker }
    } catch { Write-NotchLog "Envio (escolher): $($_.Exception.GetType().Name)" }
}

# phoneSendCancel: [Cancelar] no notch. A ponte derruba o link (e corta o download, se houver)
function Invoke-PhoneSendCancel {
    try {
        $o = $script:outboxItem
        if (-not $o -or @('waiting', 'downloading') -notcontains [string]$o.state -or [string]$o.id -cnotmatch '^[0-9a-f]{32}$') { return }
        if ($script:outboxOn) { Write-PhoneTransferFile (Join-Path $OUTBOX_DIR "cancelar-$($o.id).json") '{"v":1}' }
        Set-OutboxItem @{ id = $o.id; state = 'canceled'; name = $o.name; size = $o.size; reason = $null; by = $null; sentAt = $o.sentAt }
        Write-NotchLog 'Envio: cancelado'
        Send-PhoneTransfer -Force
    } catch { Write-NotchLog "Envio (cancelar): $($_.Exception.GetType().Name)" }
}

# Chamada pelo Update-PhoneTransfer (a cada mudança do estado.json e a cada 5 s): o que a ponte conta do arquivo que espera o celular
function Update-PhoneOutboxState($phoneState) {
    $o = $script:outboxItem
    if (-not $script:outboxOn -or -not $o -or @('waiting', 'downloading') -notcontains [string]$o.state) { return }
    $seen = $null
    if ($phoneState -and $phoneState.transfer) { $seen = @($phoneState.transfer.files) | Where-Object { $_ -and [string]$_.id -ceq [string]$o.id } | Select-Object -First 1 }
    $age = ((& $script:TRANSFER_CLOCK) - $o.sentAt).TotalSeconds
    $state = $null; $by = $null
    if ($seen) {
        $s = [string]$seen.state
        if (@('waiting', 'downloading', 'taken', 'expired', 'canceled') -contains $s) { $state = $s }
        $b = [string]$seen.by
        if ($b) { $by = $(if ($b.Length -gt 40) { $b.Substring(0, 40) } else { $b }) }
    }
    elseif ($age -gt $OUTBOX_PICKUP_S) { $state = 'expired' }   # a ponte nunca guardou (caiu, reiniciou ou recusou o pedido) ou já esqueceu
    if (-not $state -or ($state -eq [string]$o.state -and [string]$by -eq [string]$o.by)) { return }
    Set-OutboxItem @{ id = $o.id; state = $state; name = $o.name; size = $o.size; reason = $null; by = $by; sentAt = $o.sentAt }
    if ($state -eq 'taken') { Write-NotchLog 'Envio: baixado pelo celular' }
    Send-PhoneTransfer
}

# Esvazia só os arquivos desta função na pasta envios\ (nunca entra em pasta nem apaga outra coisa)
function Clear-PhoneOutboxFolder {
    try {
        foreach ($f in @([IO.Directory]::GetFiles($OUTBOX_DIR))) {
            if ([IO.Path]::GetFileName($f) -cmatch $OUTBOX_OWN_FILE) { try { [IO.File]::Delete($f) } catch {} }
        }
    } catch {}
}

function Start-PhoneOutbox {
    try {
        [void][IO.Directory]::CreateDirectory($OUTBOX_DIR)
        if (Get-Command Test-ApiFolders -ErrorAction SilentlyContinue) {
            $problem = Test-ApiFolders @($OUTBOX_DIR)   # mesma regra da API local: só o usuário escreve
            if ($problem) { Write-NotchLog "Envio: desligado, a pasta não é segura ($problem)"; return }
        }
        Clear-PhoneOutboxFolder
        $script:outboxOn = $true
        Write-NotchLog 'Envio: pronto'
    } catch { Write-NotchLog "Envio (iniciar): $($_.Exception.GetType().Name)" }
}

function Stop-PhoneOutbox {
    $was = $script:outboxOn
    $script:outboxOn = $false
    if ([IO.Directory]::Exists($OUTBOX_DIR)) { Clear-PhoneOutboxFolder }
    $script:outboxOut = $null; $script:outboxItem = $null
    if ($was) { Write-NotchLog 'Envio: desligado' }
}

# Fica de pé com o ajuste do celular (chamada pelo Sync-PhoneTransfer)
function Sync-PhoneOutbox {
    $want = Test-PhoneEnabled
    if ($want -and -not $script:outboxOn) { Start-PhoneOutbox }
    elseif (-not $want -and ($script:outboxOn -or [IO.Directory]::Exists($OUTBOX_DIR))) { Stop-PhoneOutbox }
}
