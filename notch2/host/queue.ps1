# Usa:       Send-ToUi e Set-KeyboardMode (window.ps1); Show-ClaudeDesktop (claude-desktop.ps1); Notch2.Native; Write-NotchLog e $DATA (notch2.ps1)
# Expõe:     Get-PromptQueue, Save-PromptQueue, Send-PromptQueue, Add-PromptQueue, Remove-PromptQueue, Move-PromptQueueUp, Use-PromptQueue, Add-PromptQueueFromClipboard
# Mensagens: queue, queueAdd, queuePaste, queueRemove, queueUp, queueUse (queueTarget fica no queue-dispatch.ps1)
# ---------- FILA DE PROMPTS ----------
# Prompts anotados para mandar ao Claude depois. Ficam só nesta máquina (fila.json no LOCALAPPDATA, fora do repositório)
$QUEUE_FILE = Join-Path $DATA 'fila.json'
$QUEUE_MAX = 50          # itens no máximo
$QUEUE_TEXT_MAX = 8000   # caracteres por prompt

function Get-PromptQueue {
    if (-not (Test-Path $QUEUE_FILE)) { return @() }
    try { @(Get-Content $QUEUE_FILE -Raw -Encoding UTF8 | ConvertFrom-Json | ForEach-Object { $_ } | Where-Object { $_.id -and $_.texto }) }
    catch { Write-NotchLog "Fila: $($_.Exception.GetType().Name)"; @() }   # só o tipo do erro: a mensagem pode trazer um pedaço do texto da fila
}

function Save-PromptQueue($entries) {
    # sessao: sessão de destino do Claude Code (vazio = qualquer uma; veja queue-dispatch.ps1)
    $clean = @($entries | ForEach-Object { [ordered]@{ id = [string]$_.id; texto = [string]$_.texto; criado = [string]$_.criado; sessao = [string]$_.sessao } })
    [IO.File]::WriteAllText($QUEUE_FILE, (ConvertTo-Json -InputObject $clean -Depth 3), (New-Object Text.UTF8Encoding $false))
}

function Send-PromptQueue {
    Send-ToUi @{ type = 'queue'; items = @(Get-PromptQueue | ForEach-Object { @{ id = $_.id; text = $_.texto; session = [string]$_.sessao } }) }
}

function Add-PromptQueue([string]$text, [string]$session) {
    $text = $text.Trim()
    if (-not $text) { return }
    if ($text.Length -gt $QUEUE_TEXT_MAX) { $text = $text.Substring(0, $QUEUE_TEXT_MAX) }
    if ($session -notmatch '^[\w-]+$') { $session = '' }
    $entry = [ordered]@{ id = [guid]::NewGuid().ToString('n').Substring(0, 12); texto = $text; criado = (Get-Date).ToString('s'); sessao = $session }
    Save-PromptQueue (@(Get-PromptQueue) + $entry | Select-Object -Last $QUEUE_MAX)
}

function Remove-PromptQueue([string]$id) {
    Save-PromptQueue @(Get-PromptQueue | Where-Object { $_.id -ne $id })
}

# Sobe um item uma posição dentro da seção dele (troca com o item anterior do mesmo destino)
function Move-PromptQueueUp([string]$id) {
    $entries = [System.Collections.ArrayList]@(Get-PromptQueue)
    for ($i = 1; $i -lt $entries.Count; $i++) {
        if ($entries[$i].id -ne $id) { continue }
        for ($j = $i - 1; $j -ge 0; $j--) {
            if ([string]$entries[$j].sessao -ceq [string]$entries[$i].sessao) { $tmp = $entries[$j]; $entries[$j] = $entries[$i]; $entries[$i] = $tmp; break }
        }
        break
    }
    Save-PromptQueue $entries
}

# Usar: copia o prompt, tira da fila e traz o VS Code (do projeto, se souber qual) para frente;
# sessão do Claude Desktop (origin = desktop): traz o app Claude
function Use-PromptQueue([string]$id, [string]$project, [string]$origin) {
    $entry = Get-PromptQueue | Where-Object { $_.id -eq $id } | Select-Object -First 1
    if (-not $entry) { return }
    try { [System.Windows.Clipboard]::SetText([string]$entry.texto) } catch { Write-NotchLog "Fila (copiar): $_"; return }
    Remove-PromptQueue $id
    Set-KeyboardMode $false -NoRestore
    if ($origin -eq 'desktop') { Show-ClaudeDesktop; return }
    $h = [IntPtr]::Zero
    if ($project) { $h = [Notch2.Native]::FindWindowContaining($project, 'Visual Studio Code') }
    if ($h -eq [IntPtr]::Zero) { $h = [Notch2.Native]::FindWindowContaining('Visual Studio Code', $null) }
    if (-not [Notch2.Native]::FocusWindow($h)) { Write-NotchLog "Fila: VS Code não encontrado" }
}

# Colar: o que estiver copiado vira um item da fila
function Add-PromptQueueFromClipboard([string]$session) {
    try { Add-PromptQueue ([System.Windows.Clipboard]::GetText()) $session } catch { Write-NotchLog "Fila (colar): $_" }
}
