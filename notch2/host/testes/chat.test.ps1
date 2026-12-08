# Teste do chat.ps1: funções puras, histórico e o runner com um claude falso (testes\fakes\claude-falso.js, rodado com node.exe)
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\chat.test.ps1
# Tudo numa pasta temporária (NOTCH_DATA_DIR); não abre janela nem toca no claude de verdade. Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$FAKE = Join-Path $PSScriptRoot 'fakes\claude-falso.js'
$NODE = (Get-Command node.exe -ErrorAction Stop).Source
$script:failures = 0
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]
$script:pids = New-Object System.Collections.Generic.List[int]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
Add-Type -AssemblyName WindowsBase, PresentationCore, PresentationFramework
$DATA = Join-Path ([IO.Path]::GetTempPath()) ("notch-chat-teste-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
[void][IO.Directory]::CreateDirectory($DATA)
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg) }
# Igual ao Send-ToUi do window.ps1: a mensagem passa pelo mesmo JSON (-Depth 5) e volta como objeto
function Send-ToUi($obj) { $script:sent.Add(($obj | ConvertTo-Json -Compress -Depth 5 | ConvertFrom-Json)) }
$env:NOTCH_CHAT_IDLE_S = '2'
$env:NOTCH_CHAT_EXE = $NODE
$env:FAKE_CLAUDE_LOG = Join-Path $DATA 'falso.json'
$env:CLAUDECODE = '1'   # o filho não pode herdar
$env:CLAUDE_CODE_ENTRYPOINT = 'cli'
. (Join-Path $HOST_DIR 'chat.ps1')
$env:NOTCH_CHAT_EXE_ARGS = ConvertTo-ChatArg $FAKE
$script:clipboard = $null
function Set-ChatClipboard([string]$text) { $script:clipboard = $text }   # não mexe na área de transferência de verdade

function Read-Fake { [IO.File]::ReadAllText($env:FAKE_CLAUDE_LOG, [Text.Encoding]::UTF8) | ConvertFrom-Json }
function Get-Sent([string]$type) { @($script:sent | Where-Object { $_.type -eq $type }) }
function Get-LastState { $s = Get-Sent 'chatState'; $s[$s.Count - 1] }
# Roda os tiques até o turno acabar (ou o tempo estourar); devolve os ms
function Wait-Turn([int]$maxMs = 15000) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($script:chatTurn -and $sw.ElapsedMilliseconds -lt $maxMs) {
        if ($script:chatTurn.proc) { try { if (-not $script:pids.Contains($script:chatTurn.proc.Id)) { $script:pids.Add($script:chatTurn.proc.Id) } } catch {} }
        Step-ChatTurn
        Start-Sleep -Milliseconds 30
    }
    $sw.ElapsedMilliseconds
}
function Send-Chat([string]$text, [string]$context = '', [string]$hash = '', [string]$model = 'haiku') {
    Invoke-ChatAction ([pscustomobject]@{ type = 'chatSend'; text = $text; context = $context; contextHash = $hash; model = $model })
}
function Test-Alive([int]$id) { [bool](Get-Process -Id $id -ErrorAction SilentlyContinue) }

try {
    # ----- argumentos -----
    $sid = '11111111-2222-4333-8444-555555555555'
    $first = Get-ChatArgs 'sonnet' $sid $false
    $next = Get-ChatArgs 'sonnet' $sid $true
    Check 'args: 1ª pergunta usa --session-id' ($first[-2..-1] -join ' ') "--session-id $sid"
    Check 'args: a seguinte usa --resume' ($next[-2..-1] -join ' ') "--resume $sid"
    $toolsAt = [array]::IndexOf($first, '--tools')
    Check 'args: --tools seguido de vazio' @(($toolsAt -ge 0), $first[$toolsAt + 1]) @($true, '')
    foreach ($flag in '-p', '--safe-mode', '--strict-mcp-config', '--disable-slash-commands', '--include-partial-messages') { Check "args: tem $flag" ($first -contains $flag) $true }
    Check 'args: modo dontAsk e sem pedidos de permissão' @($first[[array]::IndexOf($first, '--permission-mode') + 1], $first[[array]::IndexOf($first, '--permission-prompts') + 1]) @('dontAsk', 'none')
    Check 'args: sonnet com esforço low, opus com medium' @((Get-ChatArgs 'sonnet' $sid $false)[[array]::IndexOf($first, '--effort') + 1], (Get-ChatArgs 'opus' $sid $false)[[array]::IndexOf($first, '--effort') + 1]) @('low', 'medium')
    Check 'args: modelo fora da lista recusado' @(($null -eq (Get-ChatArgs 'gpt' $sid $false)), ($null -eq (Get-ChatArgs 'Sonnet' $sid $false)), ($null -eq (Get-ChatArgs 'sonnet --x' $sid $false))) @($true, $true, $true)
    Check 'args: sessão inválida recusada' ($null -eq (Get-ChatArgs 'haiku' 'abc' $false)) $true
    Check 'aspas: vazio, espaço, aspas e barra no fim' @((ConvertTo-ChatArg ''), (ConvertTo-ChatArg 'a b'), (ConvertTo-ChatArg 'a"b'), (ConvertTo-ChatArg 'C:\x y\'), (ConvertTo-ChatArg 'C:\x')) @('""', '"a b"', '"a\"b"', '"C:\x y\\"', 'C:\x')

    # ----- entrada padrão -----
    $when = [datetime]'2026-12-08T14:05:00'
    $p1 = Join-ChatPrompt 'Como está meu dia?' "Agenda de hoje:`n- 10:00 · Reunião" 'aaaaaaaa' $null $when
    Check 'prompt: linha agora (terça)' ($p1 -split "`n")[0] '(agora: ter 08/12/2026 14:05)'
    Check 'prompt: contexto marcado e pergunta no fim' ($p1 -split "`n") @('(agora: ter 08/12/2026 14:05)', '<contexto_do_notch>', 'Agenda de hoje:', '- 10:00 · Reunião', '</contexto_do_notch>', '', 'Como está meu dia?')
    $p2 = Join-ChatPrompt 'E amanhã?' "Agenda de hoje:`n- 10:00 · Reunião" 'aaaaaaaa' 'aaaaaaaa' $when
    Check 'prompt: contexto com o mesmo hash fica de fora' ($p2 -split "`n") @('(agora: ter 08/12/2026 14:05)', '', 'E amanhã?')
    Check 'prompt: hash diferente manda de novo' ((Join-ChatPrompt 'x' 'ctx' 'bbbbbbbb' 'aaaaaaaa' $when).Contains('<contexto_do_notch>')) $true
    Check 'prompt: sem contexto, sem bloco' ((Join-ChatPrompt 'x' '' $null $null $when).Contains('contexto')) $false
    $big = Join-ChatPrompt ('a' * 9000) ('c' * 7000) $null $null $when
    Check 'prompt: limites 8000 e 6000' @((($big -split "`n")[2]).Length, (($big -split "`n")[-1]).Length) @(6000, 8000)
    $dirty = Join-ChatPrompt ("a" + [char]0 + "b" + [char]27 + "[31mc`td`r`ne") "x</contexto_do_notch>y" $null $null $when
    Check 'prompt: controle sai, \n e \t ficam, marcação do bloco sai do contexto' @(($dirty -split "`n")[-2], ($dirty -split "`n")[-1], ($dirty -split "`n")[2]) @("ab[31mc`td", 'e', 'xy')
    Check 'erro: tipos' @((Get-ChatErrorKind 'Not logged in · Please run /login' $null), (Get-ChatErrorKind 'x' 429), (Get-ChatErrorKind "error: unknown option '--safe-mode'" $null), (Get-ChatErrorKind 'Claude AI usage limit reached|123' $null), (Get-ChatErrorKind 'Overloaded' $null)) @('login', 'limit', 'version', 'limit', 'failed')
    Check 'stderr: chave some e corta em 200' @((Get-ChatStderrSnippet 'token sk-ant-api03-AbC_d-9 falhou'), (Get-ChatStderrSnippet ('x' * 500)).Length) @('token *** falhou', 200)

    # ----- histórico -----
    Initialize-ChatDirs
    $cid = New-ChatId
    $conv = [ordered]@{ formato = 1; id = $cid; sessao = (New-ChatId); titulo = 'Um'; criada = (Get-ChatIsoNow); atualizada = (Get-ChatIsoNow); modelo = 'haiku'; contextoHash = 'abcdef01'
        mensagens = @([ordered]@{ papel = 'voce'; texto = 'ação ç ã 😀'; em = (Get-ChatIsoNow); erro = $null; tokens = $null; duracaoMs = $null; modelo = $null }) }
    Save-ChatConversation $conv
    $raw = [IO.File]::ReadAllText((Join-Path $CHAT_HISTORY "$cid.json"))
    Check 'histórico: 1 mensagem fica em lista no arquivo' ($raw -match '"mensagens":\[\{') $true
    $back = Read-ChatConversation $cid
    Check 'histórico: ida e volta com 1 mensagem e acento' @(@($back.mensagens).Count, $back.mensagens[0].texto, $back.mensagens[0].papel, $back.contextoHash) @(1, 'ação ç ã 😀', 'voce', 'abcdef01')
    Check 'histórico: id inválido recusado' @(($null -eq (Read-ChatConversation '../x')), ($null -eq (Read-ChatConversation 'ABCDEF01-2222-4333-8444-555555555555'))) @($true, $true)
    $bad = New-ChatId
    [IO.File]::WriteAllText((Join-Path $CHAT_HISTORY "$bad.json"), '{ quebrado')
    Check 'histórico: arquivo corrompido ignorado' ($null -eq (Read-ChatConversation $bad)) $true
    Check 'histórico: corrompido vai para o log' (@($script:logLines | Where-Object { $_ -like "Chat: conversa $bad ilegível*" }).Count) 1
    [IO.File]::Delete((Join-Path $CHAT_HISTORY "$bad.json"))
    $ui = ConvertTo-ChatUi $back
    Check 'interface: papel e campos em inglês' @($ui.messages[0].role, $ui.messages[0].text, $ui.model, ($ui.createdAt -gt 0)) @('user', 'ação ç ã 😀', 'haiku', $true)

    # 31 conversas: a mais velha sai (a aberta nunca)
    $script:chatIndex = @{}
    $script:chatCurrent = $null
    $oldest = $null
    for ($i = 0; $i -lt 31; $i++) {
        $id = New-ChatId
        if ($i -eq 0) { $oldest = $id }
        $stamp = [DateTimeOffset]::Now.AddMinutes(-100 + $i).ToString('o')
        Save-ChatConversation ([ordered]@{ formato = 1; id = $id; sessao = (New-ChatId); titulo = "C$i"; criada = $stamp; atualizada = $stamp; modelo = 'haiku'; contextoHash = $null; mensagens = @() })
        Remove-OldChats
    }
    Check 'histórico: 31ª conversa apaga a mais velha' @($script:chatIndex.Count, $script:chatIndex.ContainsKey($oldest), [IO.File]::Exists((Join-Path $CHAT_HISTORY "$oldest.json"))) @(30, $false, $false)
    Check 'histórico: o log registra' (@($script:logLines | Where-Object { $_ -like 'Chat: mais de 30*' }).Count) 1
    # índice relido do disco
    foreach ($f in [IO.Directory]::GetFiles($CHAT_HISTORY, '*.json')) { [IO.File]::Delete($f) }
    $script:chatIndex = @{}; $script:chatLoaded = $false; $script:chatCurrent = $null

    # ----- recusas -----
    $script:sent.Clear()
    Send-Chat '   '
    Check 'recusa: vazio' (Get-LastState).error.kind 'empty'
    Send-Chat ('x' * 8001)
    Check 'recusa: mais de 8000' (Get-LastState).error.kind 'tooLong'
    Send-Chat 'oi' '' '' 'gpt'
    Check 'recusa: modelo fora da lista' (Get-LastState).error.kind 'failed'
    $env:NOTCH_CHAT_EXE = Join-Path $DATA 'nao-existe.exe'
    Send-Chat 'oi'
    Check 'recusa: sem claude.exe' @((Get-LastState).error.kind, (Get-LastState).available) @('missing', $false)
    $env:NOTCH_CHAT_EXE = $NODE
    Check 'recusas não criam conversa' @(($null -eq $script:chatCurrent), $script:chatIndex.Count) @($true, 0)

    # ----- turno normal (acento de ida e volta) -----
    $script:sent.Clear()
    Invoke-ChatAction ([pscustomobject]@{ type = 'chat' })
    Check 'estado: disponível, sem conversa' @((Get-LastState).available, ($null -eq (Get-LastState).conversation)) @($true, $true)
    $script:sent.Clear()
    Send-Chat 'Repita: ação, ç, ã, 😀' "Agenda de hoje:`n- 10:00 · Reunião" 'abcdef12'
    $running = Get-LastState
    Check 'turno: estado com running e a pergunta já gravada' @(($null -ne $running.running), @($running.conversation.messages).Count, $running.conversation.messages[0].role) @($true, 1, 'user')
    $ms = Wait-Turn
    $streams = Get-Sent 'chatStream'
    $final = Get-LastState
    $fake = Read-Fake
    Check 'turno: acabou' ($null -eq $script:chatTurn) $true
    Check 'turno: chatStream em lotes com o mesmo turno' @(($streams.Count -ge 2), (@($streams | ForEach-Object { $_.turn } | Select-Object -Unique).Count)) @($true, 1)
    Check 'turno: as 13 linhas da amostra chegaram' (@($streams | ForEach-Object { $_.lines }).Count) 13
    Check 'turno: chatState final sem running e com 2 mensagens' @(($null -eq $final.running), @($final.conversation.messages).Count) @($true, 2)
    $answer = $final.conversation.messages[1]
    Check 'turno: resposta = eco da entrada (acento e emoji de ida e volta)' @($answer.role, $answer.error, $answer.text.Contains('Repita: ação, ç, ã, 😀')) @('assistant', $null, $true)
    Check 'turno: a entrada não começa com BOM' ($fake.head.StartsWith('efbbbf')) $false
    Check 'turno: contexto marcado na entrada' ($fake.stdin.Contains("<contexto_do_notch>`nAgenda de hoje:")) $true
    Check 'turno: tokens, duração e modelo' @($answer.tokens.output, $answer.tokens.cacheWrite, ($answer.durationMs -gt 0), $answer.model) @(14, 852, $true, 'claude-haiku-5-5')
    Check 'turno: apiKeySource do init' $final.apiKeySource 'none'
    Check 'turno: NOTCH_CHAT=1 e sem CLAUDECODE no filho' @($fake.notchChat, $fake.claudeCode) @('1', $null)
    Check 'turno: pasta de trabalho = chat\pasta' $fake.cwd $CHAT_WORK
    $firstSession = $script:chatCurrent.sessao
    Check 'turno: argumentos chegam iguais (1ª = --session-id)' ($fake.argv -join '|') ((Get-ChatArgs 'haiku' $firstSession $false) -join '|')
    Check 'turno: nenhum texto do usuário nos argumentos' (@($fake.argv | Where-Object { $_ -clike '*Repita*' -or $_ -clike '*Agenda de hoje*' }).Count) 0
    Check 'turno: contexto gravado' $script:chatCurrent.contextoHash 'abcdef12'
    Check 'turno: em menos de 10 s' ($ms -lt 10000) $true

    # ----- 2ª pergunta: --resume e contexto igual omitido -----
    $script:sent.Clear()
    Send-Chat 'E vezes 3?' "Agenda de hoje:`n- 10:00 · Reunião" 'abcdef12'
    [void](Wait-Turn)
    $fake = Read-Fake
    Check '2º turno: --resume com a mesma sessão' ($fake.argv[-2..-1] -join ' ') "--resume $firstSession"
    Check '2º turno: contexto com o mesmo hash não vai' ($fake.stdin.Contains('contexto_do_notch')) $false
    Check '2º turno: 4 mensagens' @((Get-LastState).conversation.messages).Count 4

    # ----- histórico volta depois de "reiniciar" -----
    $keep = $script:chatCurrent.id
    $script:chatLoaded = $false; $script:chatCurrent = $null; $script:chatIndex = @{}
    $script:sent.Clear()
    Invoke-ChatAction ([pscustomobject]@{ type = 'chat' })
    Check 'reinício: a conversa aberta volta' @((Get-LastState).conversation.id, @((Get-LastState).conversation.messages).Count, @((Get-LastState).list).Count) @($keep, 4, 1)

    # ----- linha gigante e linhas soltas -----
    $script:sent.Clear()
    Send-Chat 'LINHA_GIGANTE e NAO_JSON'
    [void](Wait-Turn)
    $last = Get-LastState
    Check 'gigante: descartada e registrada' (@($script:logLines | Where-Object { $_ -like 'Chat: linha de * caracteres descartada' }).Count) 1
    Check 'gigante e soltas: a resposta chega igual' @($last.conversation.messages[-1].error, $last.conversation.messages[-1].text.Contains('LINHA_GIGANTE')) @($null, $true)
    Check 'soltas: nenhuma linha sem { vai para a interface' (@((Get-Sent 'chatStream') | ForEach-Object { $_.lines } | Where-Object { -not $_.StartsWith('{') }).Count) 0

    # ----- erro de login -----
    $script:sent.Clear()
    Send-Chat 'ERRO_LOGIN'
    [void](Wait-Turn)
    Check 'login: erro login gravado' (Get-LastState).conversation.messages[-1].error 'login'
    Check 'login: log com o tipo e o código' (@($script:logLines | Where-Object { $_ -like 'Chat: erro login*código 1*' }).Count) 1

    # ----- opção desconhecida (claude antigo) -----
    Send-Chat 'OPCAO'
    [void](Wait-Turn)
    Check 'versão: erro version' (Get-LastState).conversation.messages[-1].error 'version'
    Check 'versão: stderr no log' (@($script:logLines | Where-Object { $_ -like "*erro version*unknown option*" }).Count) 1

    # ----- tempo: TRAVAR com NOTCH_CHAT_IDLE_S=2 -----
    $script:sent.Clear()
    Send-Chat 'TRAVAR'
    $hungPid = $script:chatTurn.proc.Id
    $ms = Wait-Turn 10000
    Check 'tempo: erro timeout' (Get-LastState).conversation.messages[-1].error 'timeout'
    Check 'tempo: depois de ~2 s' (($ms -ge 1800) -and ($ms -lt 6000)) $true
    Start-Sleep -Milliseconds 300
    Check 'tempo: processo morto' (Test-Alive $hungPid) $false

    # ----- ocupado e Parar -----
    $script:sent.Clear()
    Send-Chat 'TRAVAR de novo'
    $busyPid = $script:chatTurn.proc.Id
    $script:pids.Add($busyPid)
    for ($i = 0; $i -lt 5; $i++) { Step-ChatTurn; Start-Sleep -Milliseconds 40 }
    Send-Chat 'outra'
    Check 'ocupado: recusa busy' (Get-LastState).error.kind 'busy'
    Check 'ocupado: o turno segue' ($null -ne $script:chatTurn) $true
    $sw = [Diagnostics.Stopwatch]::StartNew()
    Invoke-ChatAction ([pscustomobject]@{ type = 'chatCancel' })
    $stopMs = $sw.ElapsedMilliseconds
    Check 'parar: erro cancelled' (Get-LastState).conversation.messages[-1].error 'cancelled'
    Check 'parar: em menos de 1 s' ($stopMs -lt 1000) $true
    Start-Sleep -Milliseconds 200
    Check 'parar: processo morto' (Test-Alive $busyPid) $false
    Check 'parar: sem turno' ($null -eq $script:chatTurn) $true

    # ----- nova, abrir, apagar, copiar -----
    $openId = $script:chatCurrent.id
    Invoke-ChatAction ([pscustomobject]@{ type = 'chatNew' })
    Check 'nova: conversa vazia' ($null -eq (Get-LastState).conversation) $true
    Invoke-ChatAction ([pscustomobject]@{ type = 'chatOpen'; id = 'nada' })
    Check 'abrir: id inválido não muda nada' ($null -eq (Get-LastState).conversation) $true
    Invoke-ChatAction ([pscustomobject]@{ type = 'chatOpen'; id = $openId })
    Check 'abrir: volta a conversa' (Get-LastState).conversation.id $openId
    Invoke-ChatAction ([pscustomobject]@{ type = 'chatCopy'; id = $openId; index = 1 })
    Check 'copiar: texto da mensagem na área de transferência' ([string]$script:clipboard).Contains('Repita: ação') $true
    $script:clipboard = $null
    Invoke-ChatAction ([pscustomobject]@{ type = 'chatCopy'; id = $openId; index = 99 })
    Check 'copiar: índice fora da conversa não copia' ($null -eq $script:clipboard) $true
    Invoke-ChatAction ([pscustomobject]@{ type = 'chatDelete'; id = $openId })
    Check 'apagar: arquivo some e a conversa aberta vira nova' @([IO.File]::Exists((Join-Path $CHAT_HISTORY "$openId.json")), ($null -eq (Get-LastState).conversation), @((Get-LastState).list).Count) @($false, $true, 0)

    # ----- reabrir a aba no meio: running.lines reconstrói o texto -----
    Send-Chat 'TRAVAR outra vez'
    $script:pids.Add($script:chatTurn.proc.Id)
    for ($i = 0; $i -lt 100 -and $script:chatTurn.lines.Count -lt 1; $i++) { Step-ChatTurn; Start-Sleep -Milliseconds 40 }
    $script:sent.Clear()
    Invoke-ChatAction ([pscustomobject]@{ type = 'chat' })
    Check 'reabrir: running com as linhas do turno' @((Get-LastState).running.lines).Count 1
    Stop-ChatTurn -Reason 'closed'
    Check 'fechando: não manda estado' (@(Get-Sent 'chatState').Count) 1

    # ----- log sem texto de pergunta ou resposta; nenhum processo sobra -----
    Check 'log: sem texto de pergunta ou de resposta' (@($script:logLines | Where-Object { $_ -match 'Repita|vezes 3|ação|Agenda|TRAVAR' }).Count) 0
    Start-Sleep -Milliseconds 300
    Check 'processos: nenhum claude falso sobrou' (@($script:pids | Where-Object { Test-Alive $_ }).Count) 0
} finally {
    if ($script:chatTurn) { Stop-ChatProcess $script:chatTurn.proc }
    Remove-Item -Recurse -Force $DATA -ErrorAction SilentlyContinue
}

Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) FALHA(S)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
