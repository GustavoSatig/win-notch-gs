# ---------- FILA DIRECIONADA ----------
# Cada item da fila pode ter uma sessão de destino (campo "sessao" no fila.json; vazio = qualquer sessão)
# Oferecer ao terminar: para cada sessão com item, o host grava claude\<sessao>.proximo ({ id, texto, sessao }) com o primeiro item dela.
# O hook.js, no Stop da sessão, renomeia .proximo -> .perguntando e pergunta no notch (pedido tipo "fila"):
#   Sim -> .enviado e o Claude continua com o item; Não/sem resposta -> volta para .proximo e a sessão para normal.
# Aqui o host vê o .enviado, tira o item da fila, avisa a interface e prepara o próximo.
# Itens "qualquer sessão" só entram quando há exatamente uma sessão aberta (valem como dela); com várias, ficam no "Copiar e ir".
# Usa: $CLAUDE (claude.ps1), $DATA (notch2.ps1), Get-PromptQueue, Save-PromptQueue, Send-PromptQueue, Send-ToUi, Write-NotchLog
$QUEUE_NEXT_EXT  = '.proximo'
$QUEUE_ASK_EXT   = '.perguntando'
$QUEUE_SENT_EXT  = '.enviado'
$QUEUE_ASK_STALE_SEC = 150   # .perguntando mais velho que isso = hook morreu no meio da pergunta (ela dura até 90 s)

$script:queueSessionsKey = $null
$script:queueSentWatch = $null

# Ids das sessões que existem (claude\<sessao>.json)
function Get-QueueSessionIds {
    $ids = @{}
    foreach ($f in [IO.Directory]::GetFiles($CLAUDE, '*.json')) { $ids[[IO.Path]::GetFileNameWithoutExtension($f)] = $true }
    $ids
}

# "Oferecer a fila quando a sessão termina" ligado nos Ajustes (padrão ligado)
function Test-QueueAutoSend {
    $s = $script:notchSettings
    -not $s -or $null -eq $s.filaAuto -or [bool]$s.filaAuto
}

# Muda o destino de um item ($session vazio = qualquer sessão)
function Set-PromptQueueTarget([string]$id, [string]$session) {
    if ($session -and $session -notmatch '^[\w-]+$') { return }
    $entries = @(Get-PromptQueue)
    foreach ($e in $entries) {
        if ($e.id -eq $id) { $e | Add-Member -NotePropertyName sessao -NotePropertyValue $session -Force }
    }
    Save-PromptQueue $entries
}

# Lê e apaga os .enviado; devolve [{ id, texto, sessao }]
function Receive-QueueSent {
    foreach ($f in [IO.Directory]::GetFiles($CLAUDE, "*$QUEUE_SENT_EXT")) {
        $session = [IO.Path]::GetFileNameWithoutExtension($f)
        $sent = $null
        try { $sent = [IO.File]::ReadAllText($f) | ConvertFrom-Json } catch {}
        Remove-Item -LiteralPath $f -ErrorAction SilentlyContinue
        if ($sent -and $sent.id) { [pscustomobject]@{ id = [string]$sent.id; texto = [string]$sent.texto; sessao = $session } }
    }
}

# Tira o .proximo ou o .perguntando da sessão (rename atômico)
# .proximo: se o hook já levou, o rename falha. .perguntando: o hook percebe que sumiu e não envia
function Remove-QueueNext([string]$path) {
    $gone = "$path.$PID.retirado"
    try { [IO.File]::Move($path, $gone); Remove-Item -LiteralPath $gone -ErrorAction SilentlyContinue } catch {}
}

# Grava o .proximo (tmp + rename: o hook nunca lê pela metade; se já existir um, o Move falha e fica o que está lá)
function Write-QueueNext([string]$path, $entry, [string]$session) {
    $tmp = "$path.$PID.tmp"
    $json = ConvertTo-Json -Compress -InputObject ([ordered]@{ id = [string]$entry.id; texto = [string]$entry.texto; sessao = $session })
    [IO.File]::WriteAllText($tmp, $json, (New-Object Text.UTF8Encoding $false))
    try { [IO.File]::Move($tmp, $path) } catch { Remove-Item -LiteralPath $tmp -ErrorAction SilentlyContinue }
}

# Acerta tudo: consome os enviados, solta destinos de sessões que sumiram e deixa um .proximo por sessão com item
# -IfSessionsChanged: só faz algo se a lista de sessões mudou (chamado a cada mudança nos arquivos do Claude)
function Update-QueueDispatch([switch]$IfSessionsChanged) {
    if (-not (Test-ModuleOn 'fila') -or -not (Test-ModuleOn 'claude')) { return }
    try {
        $sessionIds = Get-QueueSessionIds
        $key = ($sessionIds.Keys | Sort-Object) -join ','
        $hasSent = [IO.Directory]::GetFiles($CLAUDE, "*$QUEUE_SENT_EXT").Count -gt 0
        if ($IfSessionsChanged -and $key -eq $script:queueSessionsKey -and -not $hasSent) { return }
        $script:queueSessionsKey = $key

        $entries = @(Get-PromptQueue)
        $changed = $false

        # 1. Enviados pelo hook (Sim no notch): saem da fila e a interface avisa
        foreach ($sent in @(Receive-QueueSent)) {
            $before = $entries.Count
            $entries = @($entries | Where-Object { $_.id -ne $sent.id })
            if ($entries.Count -ne $before) { $changed = $true }
            $text = if ($sent.texto) { $sent.texto } else { '' }
            Send-ToUi @{ type = 'queueSent'; id = $sent.id; session = $sent.sessao; text = $text }
            Write-NotchLog "Fila: enviado $($sent.id) para $($sent.sessao)"
        }

        # 2. Sessão de destino fechada: o item volta para "qualquer sessão"
        foreach ($e in $entries) {
            if ($e.sessao -and -not $sessionIds.ContainsKey([string]$e.sessao)) {
                $e | Add-Member -NotePropertyName sessao -NotePropertyValue '' -Force
                $changed = $true
            }
        }
        if ($changed) { Save-PromptQueue $entries }

        # 3. Próximo de cada sessão: o primeiro item dela na ordem da fila
        #    Uma sessão aberta só: os itens de "qualquer sessão" também contam como dela. Ajuste desligado = nenhum
        $wanted = @{}
        if (Test-QueueAutoSend) {
            $only = if ($sessionIds.Count -eq 1) { @($sessionIds.Keys)[0] } else { $null }
            foreach ($e in $entries) {
                $dest = if ($e.sessao) { [string]$e.sessao } elseif ($only) { [string]$only } else { $null }
                if ($dest -and -not $wanted.ContainsKey($dest)) { $wanted[$dest] = $e }
            }
        }

        # 4. .proximo/.perguntando que não serve mais (item usado, removido, mudou de ordem ou de destino): retira
        #    .perguntando abandonado (hook morreu): apaga
        $now = [DateTime]::UtcNow
        foreach ($f in @([IO.Directory]::GetFiles($CLAUDE, "*$QUEUE_NEXT_EXT")) + @([IO.Directory]::GetFiles($CLAUDE, "*$QUEUE_ASK_EXT"))) {
            $session = [IO.Path]::GetFileNameWithoutExtension($f)
            if ($f.EndsWith($QUEUE_ASK_EXT) -and ($now - [IO.File]::GetLastWriteTimeUtc($f)).TotalSeconds -gt $QUEUE_ASK_STALE_SEC) {
                Remove-Item -LiteralPath $f -ErrorAction SilentlyContinue
                continue
            }
            $current = $null
            try { $current = [IO.File]::ReadAllText($f) | ConvertFrom-Json } catch {}
            $want = $wanted[$session]
            if ($want -and $current -and $current.id -ceq $want.id -and $current.texto -ceq $want.texto) { continue }
            Remove-QueueNext $f
        }

        # 5. Grava o que falta. Confere .proximo, depois .perguntando, depois .enviado (a ordem em que o hook renomeia)
        foreach ($session in $wanted.Keys) {
            $next = Join-Path $CLAUDE "$session$QUEUE_NEXT_EXT"
            if ([IO.File]::Exists($next)) { continue }
            if ([IO.File]::Exists((Join-Path $CLAUDE "$session$QUEUE_ASK_EXT"))) { continue }    # pergunta na tela
            if ([IO.File]::Exists((Join-Path $CLAUDE "$session$QUEUE_SENT_EXT"))) { continue }   # enviado ainda não consumido: próxima volta
            Write-QueueNext $next $wanted[$session] $session
        }

        # Marcador de cadeia do hook de sessões que não existem mais
        foreach ($f in [IO.Directory]::GetFiles($CLAUDE, '*.cadeia')) {
            if (-not $sessionIds.ContainsKey([IO.Path]::GetFileNameWithoutExtension($f))) { Remove-Item -LiteralPath $f -ErrorAction SilentlyContinue }
        }

        if ($changed) { Send-PromptQueue }
    } catch { Write-NotchLog "Fila (envio): $($_.Exception.GetType().Name)" }   # só o tipo do erro: a mensagem pode trazer um pedaço do texto da fila
}

# Vigia os .enviado (Sim no notch: o hook acabou de mandar um item); chamado no Loaded
function Start-QueueDispatch {
    try {
        $script:queueSentWatch = New-Object Notch2.FolderWatch($CLAUDE, "*$QUEUE_SENT_EXT", $false, $win.Dispatcher, [Action]{ Update-QueueDispatch })
    } catch { Write-NotchLog "Fila (vigia): $_" }
    Update-QueueDispatch
}

# Notch fechando: tira os .proximo e cancela as perguntas abertas (o hook também não pergunta com o notch fechado)
function Stop-QueueDispatch {
    if ($script:queueSentWatch) { try { $script:queueSentWatch.Dispose() } catch {} }
    try { foreach ($f in @([IO.Directory]::GetFiles($CLAUDE, "*$QUEUE_NEXT_EXT")) + @([IO.Directory]::GetFiles($CLAUDE, "*$QUEUE_ASK_EXT"))) { Remove-QueueNext $f } } catch {}
}
