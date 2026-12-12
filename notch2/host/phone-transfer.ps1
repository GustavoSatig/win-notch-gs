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
    Send-PhoneTransfer -Force
}

# Chamada pelo Update-Phone (a cada mudança do estado.json e a cada 5 s): estado do texto esperando e pedidos que o vigia deixou passar
function Update-PhoneTransfer($phoneState) {
    if (-not $script:transferOn) { return }
    Update-PhoneTransferState $phoneState
    Invoke-PhoneTransferPass
}
