# Usa:       Send-ToUi e $script:core (window.ps1); Update-QueueDispatch (queue-dispatch.ps1); Update-Usage (usage.ps1); Sync-WindowsFocus (windows-focus.ps1); Write-NotchLog e $DATA (notch2.ps1); Notch2.Native
# Expõe:     $CLAUDE, $REQUESTS, $ANSWERS, $LIMIT, $HEARTBEAT, Notch2.FolderWatch e Notch2.StateWatch (vigias em C#), Update-Claude, Send-PermissionAnswer, Set-ProjectFocus, $claudeTimer
# Mensagens: permission, focus (o claude-desktop.ps1, carregado logo depois, completa as do Claude Desktop)
# ---------- CLAUDE CODE ----------
# notch\claude\hook.js grava: claude\<sessao>.json (estado da sessão) e claude\pedidos\<id>.json (pedido de permissão)
# O host lê quando algo muda e manda tudo para a interface; a resposta do pedido vai para claude\respostas\<id>.json
$CLAUDE     = Join-Path $DATA 'claude'
$REQUESTS   = Join-Path $CLAUDE 'pedidos'
$ANSWERS    = Join-Path $CLAUDE 'respostas'
$LIMIT      = Join-Path $DATA 'claude-limite.json'   # limite de uso do Claude atingido (gravado pelo hook no StopFailure)
$HEARTBEAT  = Join-Path $DATA 'notch2.vivo'   # o hook só espera clique no notch se este arquivo estiver recente
$SESSION_MAX_AGE_H = 6                        # sessão sem atualização há mais que isso = esquecida (apaga)
$REQUEST_MAX_AGE_M = 15                       # pedido órfão (hook morreu) = apaga
New-Item -ItemType Directory -Force -Path $REQUESTS, $ANSWERS | Out-Null

# Assinatura da pasta: nomes + horário de gravação. Só lê os arquivos quando ela muda
function Get-ClaudeSignature {
    $files = @([IO.Directory]::GetFiles($CLAUDE, '*.json')) + @([IO.Directory]::GetFiles($REQUESTS, '*.json')) + @(if ([IO.File]::Exists($LIMIT)) { $LIMIT })
    ($files | ForEach-Object { "$_|$([IO.File]::GetLastWriteTimeUtc($_).Ticks)" }) -join ';'
}

# Lê os .json válidos de uma pasta (texto cru, já conferido); apaga os velhos demais
function Read-JsonFiles($folder, [double]$maxAgeHours) {
    $now = [DateTime]::UtcNow
    foreach ($f in [IO.Directory]::GetFiles($folder, '*.json')) {
        try {
            if (($now - [IO.File]::GetLastWriteTimeUtc($f)).TotalHours -gt $maxAgeHours) { Remove-Item $f -ErrorAction SilentlyContinue; continue }
            $text = [IO.File]::ReadAllText($f)
            $null = $text | ConvertFrom-Json   # descarta JSON inválido
            $text
        } catch {}
    }
}

$script:claudeSignature = ''
function Update-Claude([switch]$Force) {
    if (-not (Test-ModuleOn 'claude')) { return }
    try {
        $sig = Get-ClaudeSignature
        if (-not $Force -and $sig -eq $script:claudeSignature) { return }
        $script:claudeSignature = $sig
        $sessions = @(Read-JsonFiles $CLAUDE $SESSION_MAX_AGE_H)
        $requestList = @(Read-JsonFiles $REQUESTS ($REQUEST_MAX_AGE_M / 60))
        # JSON montado com o texto cru dos arquivos (ConvertTo-Json do PS 5.1 estraga listas de 1 item)
        # (PowerShell não diferencia maiúsculas: não usar $limit aqui, é o mesmo que $LIMIT)
        $limitJson = 'null'
        try { if ([IO.File]::Exists($LIMIT)) { $t = [IO.File]::ReadAllText($LIMIT); $null = $t | ConvertFrom-Json; $limitJson = $t } } catch {}
        $json = '{"type":"claude","sessions":[' + ($sessions -join ',') + '],"requests":[' + ($requestList -join ',') + '],"limit":' + $limitJson + '}'
        Send-ToUiJson $json 'claude'
        Update-QueueDispatch -IfSessionsChanged   # sessão abriu/fechou: destinos da fila
        if (Get-Command Sync-AskKeys -ErrorAction SilentlyContinue) { Sync-AskKeys }   # o pedido sumiu do disco: solta Ctrl+Alt+Enter e Ctrl+Alt+Backspace na hora (ask-keys.ps1)
    } catch { Write-NotchLog "Claude: $_" }
}

# Resposta ao pedido de permissão: permitir | negar | terminal | responder (pergunta do Claude, com as opções escolhidas)
# $choices: { "<pergunta>": "<rótulo>" }; o hook confere se batem com as opções do pedido
# $message: motivo ao negar (texto de 1 a 2000 caracteres; só com 'negar'; em plano, o que mudar)
# $free: perguntas cuja resposta em $choices é texto livre (só com 'responder'; cada uma de 1 a 2000 caracteres)
# $always: "Sempre" (só `$true` literal e só com 'permitir'): o hook grava, só nesta sessão, as regras que ele mesmo guardou ao montar o pedido; a regra nunca passa por aqui
# O hook só aceita os dois com o pedido de formato 2. Tipo errado ou texto grande demais: não grava nada. O texto nunca vai para o log
# (não usar $answers aqui: é o mesmo nome que a constante $ANSWERS)
function Send-PermissionAnswer($id, $decision, $choices, $message = $null, $free = $null, $always = $null) {
    $textMax = 2000   # o hook confere de novo
    if ($id -notmatch '^[\w-]+$' -or $decision -notin 'permitir', 'negar', 'terminal', 'responder') { return }
    $reply = @{ decisao = $decision }
    if ($null -ne $message) {
        if ($decision -ne 'negar' -or $message -isnot [string] -or $message.Trim().Length -lt 1 -or $message.Length -gt $textMax) { Write-NotchLog 'Resposta de permissão recusada: motivo inválido'; return }
        $reply.mensagem = $message
    }
    if ($null -ne $always) {
        if ($always -isnot [bool] -or -not $always -or $decision -ne 'permitir') { Write-NotchLog 'Resposta de permissão recusada: sempre inválido'; return }
        $reply.sempre = $true
    }
    if ($decision -eq 'responder') {
        if (-not $choices) { return }
        $map = @{}
        foreach ($p in $choices.PSObject.Properties) { if ($p.Value -is [string]) { $map[$p.Name] = $p.Value } }
        if (-not $map.Count) { return }
        $reply.respostas = $map
        if ($null -ne $free) {
            $freeList = New-Object System.Collections.Generic.List[string]
            foreach ($q in @($free)) {
                if ($q -isnot [string] -or -not $map.ContainsKey($q) -or $freeList.Contains($q) -or $map[$q].Trim().Length -lt 1 -or $map[$q].Length -gt $textMax) { Write-NotchLog 'Resposta de permissão recusada: texto livre inválido'; return }
                $freeList.Add($q)
            }
            # lista tipada: o PowerShell 5.1 estraga listas de 1 item quando elas passam pelo pipeline; dentro da tabela ela sai como lista
            if ($freeList.Count) { $reply.livres = [string[]]$freeList.ToArray() }
        }
    } elseif ($null -ne $free) { Write-NotchLog 'Resposta de permissão recusada: texto livre sem pergunta'; return }
    try { [IO.File]::WriteAllText((Join-Path $ANSWERS "$id.json"), ($reply | ConvertTo-Json -Compress -Depth 3)) }
    catch { Write-NotchLog "Resposta de permissão: $_" }
}

# Traz para frente a janela do projeto (VS Code primeiro)
function Set-ProjectFocus($project) {
    if (-not $project) { return }
    $h = [Notch2.Native]::FindWindowContaining($project, 'Visual Studio Code')
    if (-not [Notch2.Native]::FocusWindow($h)) { Write-NotchLog "Foco: janela de '$project' não encontrada" }
}

# Vigias em C# (custam microssegundos e não acordam o PowerShell à toa):
# - FolderWatch: o Windows avisa quando um arquivo muda; chama o PowerShell uma vez (junta avisos seguidos)
# - StateWatch: thread de fundo que confere tela cheia e o arquivo do Modo Jogo a cada 1 s e grava o batimento
#   a cada 5 s; só chama o PowerShell quando tela cheia ou Modo Jogo mudam
# Os avisos chegam em outra thread: Dispatcher.BeginInvoke leva a chamada para a thread da janela (onde o PowerShell roda)
if ($script:csBundled -notcontains 'watchers.cs') { Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'watchers.cs'))) }

# Relê ao mudar algo em claude\ (sessões, pedidos) ou no aviso de limite
# A cada 15 s relê mesmo assim (apaga sessões e pedidos velhos, que somem sem gravar nada)
$claudeTimer = New-Object System.Windows.Threading.DispatcherTimer
$claudeTimer.Interval = [TimeSpan]::FromSeconds(15)
$claudeTimer.Add_Tick({ Update-Claude; Update-QueueDispatch; Update-Usage; Sync-WindowsFocus })   # Sync-WindowsFocus: o Foco do Windows ligou ou desligou (windows-focus.ps1)

#   (o batimento que avisa ao hook.js que o notch está aberto é gravado pelo StateWatch a cada 5 s)
