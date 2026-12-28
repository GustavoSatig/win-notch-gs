# ---------- NOTAS RÁPIDAS ----------
# Anotações curtas do Gustavo (tela Notas, dentro da Agora, e "> nota ..." na busca). Plano: docs/planos/notas-rapidas.md; contrato: CONTRATOS.md.
# Ficam só neste PC, em <dados>\notas.json (texto legível, como a fila.json: não é lugar para senha). Nunca vão ao celular, ao log nem a ajuste algum.
# Arquivo: { "v": 1, "notas": [ { "id", "texto", "criado", "alterado" } ] }  (horas em milissegundos Unix)
# Gravação atômica: .tmp ao lado, Flush no disco e troca (File.Replace). Se a troca falhar, o arquivo antigo continua e a resposta é "io".
# A lista fica em memória e só muda depois de o disco confirmar. Arquivo preso por outro programa: não lê nem grava, e tenta ler de novo no próximo pedido.
# Arquivo ilegível (ou item torto dentro dele): vai uma cópia notas.json.ilegivel-<data> antes de qualquer gravação; sem conseguir copiar, não grava.
# Log: só "Notas (<ação>): <tipo do erro>". Nunca o texto, nem a mensagem da exceção (ela pode trazer um pedaço dele).
# Usa:       Send-ToUi, Write-NotchLog e $DATA (notch2.ps1 e window.ps1)
# Expõe:     $NOTES_READY, Send-Notes, Save-Note, Remove-Note
# Mensagens: notes, noteSave, noteDelete (para a interface: notes { ok, items } e noteResult { seq, id, ok, reason, updated })
# Na carga:  só define; não lê nem cria arquivo (a primeira leitura é no primeiro pedido da interface)
$NOTES_READY = $true                                  # capacidade notes (capabilities.ps1)
$NOTES_FILE = Join-Path $DATA 'notas.json'
$NOTES_MAX = 100                                      # notas no máximo
$NOTE_TEXT_MAX = 3000                                 # caracteres por nota (100 x 3000 x 6 do pior JSON = 1,8 milhão, abaixo do teto de 2 milhões do ConvertFrom-Json do 5.1)
$NOTES_TRIES = 5                                      # tentativas de ler e de trocar o arquivo
$NOTES_TRY_MS = 30
$NOTES_CLOCK = { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }   # os testes trocam por um relógio falso

$script:notesList = @()                               # notas em memória: @{ id; text; created; updated }
$script:notesLoaded = $false                          # false = ainda não leu (ou o arquivo estava preso)
$script:notesNeedBackup = $false                      # o arquivo no disco está torto: copiar antes da primeira gravação

# Lê o arquivo. state: ok | missing | broken | locked; torn = tinha item torto (descartado)
function Read-NotesFile {
    $result = @{ state = 'missing'; items = @(); torn = $false }
    $text = $null
    for ($i = 1; $i -le $NOTES_TRIES; $i++) {
        if (-not [IO.File]::Exists($NOTES_FILE)) { return $result }
        try { $text = [IO.File]::ReadAllText($NOTES_FILE); break }
        catch { if ($i -eq $NOTES_TRIES) { $result.state = 'locked'; return $result }; Start-Sleep -Milliseconds $NOTES_TRY_MS }
    }
    $result.state = 'broken'
    $value = $null
    try { $value = $text | ConvertFrom-Json -ErrorAction Stop } catch { return $result }
    if ($value -isnot [System.Management.Automation.PSCustomObject]) { return $result }
    $version = $value.PSObject.Properties['v']
    $list = $value.PSObject.Properties['notas']
    if (-not $version -or -not $list) { return $result }
    if ($version.Value -isnot [int] -or $version.Value -ne 1) { return $result }
    if ($list.Value -isnot [array]) { return $result }
    $items = New-Object System.Collections.ArrayList
    $seen = @{}
    foreach ($raw in $list.Value) {
        $id = $null; $body = $null
        if ($raw -is [System.Management.Automation.PSCustomObject]) { $id = $raw.id; $body = $raw.texto }
        if ($id -isnot [string] -or $id -cnotmatch '^[0-9a-f]{16}\z' -or $seen.ContainsKey($id) -or $body -isnot [string] -or [string]::IsNullOrWhiteSpace($body)) { $result.torn = $true; continue }
        $seen[$id] = $true
        $created = 0L; $updated = 0L
        try { $created = [int64]$raw.criado } catch { $created = 0L }
        try { $updated = [int64]$raw.alterado } catch { $updated = $created }
        [void]$items.Add(@{ id = $id; text = $body; created = $created; updated = $updated })
    }
    $result.state = 'ok'
    $result.items = @($items)
    $result
}

# Garante a lista em memória. $false = não deu para ler agora (preso): a interface recebe "io" ou ok:false e pode tentar de novo
function Initialize-NotesList {
    if ($script:notesLoaded) { return $true }
    $file = $null
    try { $file = Read-NotesFile } catch { Write-NotchLog "Notas (ler): $($_.Exception.GetType().Name)"; return $false }
    if ($file.state -eq 'locked') { Write-NotchLog 'Notas (ler): arquivo preso por outro programa'; return $false }
    $script:notesList = @($file.items)
    $script:notesNeedBackup = ($file.state -eq 'broken') -or $file.torn
    $script:notesLoaded = $true
    if ($script:notesNeedBackup) { Write-NotchLog 'Notas (ler): arquivo ilegível ou com item torto; a cópia sai antes da primeira gravação' }
    $true
}

# Copia o arquivo torto para notas.json.ilegivel-<data> (sem sobrescrever uma cópia anterior). $false = não copiou: então não grava
function Backup-NotesFile {
    try {
        if (-not [IO.File]::Exists($NOTES_FILE)) { return $true }
        $stamp = (Get-Date).ToString('yyyyMMdd-HHmmss')
        $dest = "$NOTES_FILE.ilegivel-$stamp"
        for ($n = 2; [IO.File]::Exists($dest); $n++) { $dest = "$NOTES_FILE.ilegivel-$stamp-$n" }
        [IO.File]::Copy($NOTES_FILE, $dest)
        $true
    } catch { Write-NotchLog "Notas (copiar): $($_.Exception.GetType().Name)"; $false }
}

# Grava a lista inteira por um arquivo ao lado (.tmp) e uma troca: o PC pode cair no meio e sobra o arquivo velho ou o novo, nunca um pela metade.
# $false = não gravou; o arquivo antigo fica como estava e o .tmp é apagado
function Write-NotesFile($items) {
    $tmpFile = "$NOTES_FILE.tmp"
    try {
        $null = New-Item -ItemType Directory -Force -Path $DATA
        $rows = @($items | ForEach-Object { [ordered]@{ id = [string]$_.id; texto = [string]$_.text; criado = [int64]$_.created; alterado = [int64]$_.updated } })
        $doc = [ordered]@{ v = 1; notas = $rows }
        $bytes = (New-Object System.Text.UTF8Encoding $false).GetBytes((ConvertTo-Json -InputObject $doc -Depth 5))
        $stream = New-Object System.IO.FileStream($tmpFile, [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::None)
        try { $stream.Write($bytes, 0, $bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }   # $true: espera chegar ao disco antes da troca
        $lastError = ''
        for ($i = 1; $i -le $NOTES_TRIES; $i++) {
            try {
                if ([IO.File]::Exists($NOTES_FILE)) { [IO.File]::Replace($tmpFile, $NOTES_FILE, [NullString]::Value) }   # NullString: o 5.1 troca $null por texto vazio, que dá erro
                else { [IO.File]::Move($tmpFile, $NOTES_FILE) }
                return $true
            } catch { $lastError = $_.Exception.GetType().Name; Start-Sleep -Milliseconds $NOTES_TRY_MS }
        }
        Write-NotchLog "Notas (gravar): $lastError"
    } catch { Write-NotchLog "Notas (gravar): $($_.Exception.GetType().Name)" }
    try { if ([IO.File]::Exists($tmpFile)) { [IO.File]::Delete($tmpFile) } } catch { }
    $false
}

# Troca a lista no disco; só então a memória muda. $false = não gravou (cópia do arquivo torto falhou ou a troca falhou)
function Save-NotesList($items) {
    if ($script:notesNeedBackup) {
        if (-not (Backup-NotesFile)) { return $false }
        $script:notesNeedBackup = $false
    }
    if (-not (Write-NotesFile $items)) { return $false }
    $script:notesList = @($items)
    $true
}

function ConvertTo-NoteSeq($seq) {
    $value = 0L
    try { $value = [int64]$seq } catch { $value = 0L }
    $value
}

function Send-NoteResult([int64]$seq, [string]$id, [bool]$ok, [string]$reason, [int64]$updated) {
    if ($id.Length -gt 64) { $id = $id.Substring(0, 64) }
    Send-ToUi @{ type = 'noteResult'; seq = $seq; id = $id; ok = $ok; reason = $reason; updated = $updated }
}

# Lista para a interface: mais recente primeiro. ok:false = arquivo preso (a tela mostra "Não deu para ler", não o vazio)
function Send-Notes {
    if (-not (Initialize-NotesList)) { Send-ToUi @{ type = 'notes'; ok = $false; items = @() }; return }
    $sorted = @($script:notesList | Sort-Object -Property @{ Expression = { $_.updated }; Descending = $true })
    $items = @($sorted | ForEach-Object { @{ id = [string]$_.id; text = [string]$_.text; created = [int64]$_.created; updated = [int64]$_.updated } })
    Send-ToUi @{ type = 'notes'; ok = $true; items = $items }
}

# Cria ou troca o texto da nota <id> (mesmo id = mesma nota). Responde só com noteResult
function Save-Note([string]$id, [string]$text, $seqRaw) {
    $seq = ConvertTo-NoteSeq $seqRaw
    $reason = ''; $updated = 0L
    try {
        if ($id -cnotmatch '^[0-9a-f]{16}\z') { $reason = 'invalid' }
        elseif ([string]::IsNullOrWhiteSpace($text)) { $reason = 'empty' }
        elseif ($text.Length -gt $NOTE_TEXT_MAX) { $reason = 'long' }
        elseif (-not (Initialize-NotesList)) { $reason = 'io' }
        else {
            $current = @($script:notesList | Where-Object { $_.id -ceq $id })
            if (-not $current.Count -and $script:notesList.Count -ge $NOTES_MAX) { $reason = 'full' }
            else {
                $now = [int64](& $NOTES_CLOCK)
                $next = @(foreach ($note in $script:notesList) {
                    if ($note.id -ceq $id) { @{ id = $id; text = $text; created = $note.created; updated = $now } } else { $note }
                })
                if (-not $current.Count) { $next += @{ id = $id; text = $text; created = $now; updated = $now } }
                if (Save-NotesList $next) { $updated = $now } else { $reason = 'io' }
            }
        }
    } catch { Write-NotchLog "Notas (guardar): $($_.Exception.GetType().Name)"; $reason = 'io'; $updated = 0L }
    Send-NoteResult $seq $id ($reason -eq '') $reason $updated
}

# Apaga a nota <id>. Id que não existe responde ok (nada a fazer). Responde só com noteResult
function Remove-Note([string]$id, $seqRaw) {
    $seq = ConvertTo-NoteSeq $seqRaw
    $reason = ''
    try {
        if ($id -cnotmatch '^[0-9a-f]{16}\z') { $reason = 'invalid' }
        elseif (-not (Initialize-NotesList)) { $reason = 'io' }
        elseif (@($script:notesList | Where-Object { $_.id -ceq $id }).Count) {
            $next = @($script:notesList | Where-Object { $_.id -cne $id })
            if (-not (Save-NotesList $next)) { $reason = 'io' }
        }
    } catch { Write-NotchLog "Notas (apagar): $($_.Exception.GetType().Name)"; $reason = 'io' }
    Send-NoteResult $seq $id ($reason -eq '') $reason 0L
}
