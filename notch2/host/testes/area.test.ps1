# Teste do phone-transfer.ps1 (Celular › Área de transferência): ligar e desligar, mandar o texto copiado ao celular (e as recusas vazio, grande,
# sensivel, sem-aparelho, desligada), estado que volta da ponte (taken, expired), texto que chega do celular (para-pc-<id>.json), link, arquivo velho
# ou grande recusados, resposta inteira, tentativas com a área ocupada, o vigia de verdade (Dispatcher) e a sentinela no log.
# Leitor e escritor da área de transferência são falsos; a área de transferência REAL só é tocada num powershell.exe -Sta separado (seção 9),
# que guarda o texto que estava lá e o devolve (não toca se a área tem imagem ou arquivo).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\area.test.ps1   (Windows PowerShell 5.1)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
Add-Type -AssemblyName WindowsBase, PresentationCore, PresentationFramework

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
$DATA = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ('notch-area-teste-' + [guid]::NewGuid().ToString('N').Substring(0, 8)))).FullName
$ROOT = Split-Path $HOST_DIR -Parent
$win = $null
$script:uiReady = $true
$script:gameOn = $false
$script:aclProblem = $null
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:ui = New-Object System.Collections.Generic.List[string]   # JSON que foi para o Send-ToUi
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg); [IO.File]::AppendAllText((Join-Path $DATA 'notch2.log'), "$msg`n", [Text.Encoding]::UTF8) }
function Send-ToUi($obj) { $script:ui.Add(($obj | ConvertTo-Json -Compress -Depth 6)) }
function Test-Capability([string]$name) { $true }
function Find-NodeExe { 'node' }
function Test-ApiFolders([string[]]$dirs) { $script:aclProblem }   # a regra de permissão de verdade é testada no api.test.ps1
$script:notchSettings = @{ celular = @{ ligado = $true } }
. (Join-Path $HOST_DIR 'phone.ps1')
. (Join-Path $HOST_DIR 'phone-transfer.ps1')

# relógio, leitor e escritor da área de transferência falsos
$script:clockNow = [DateTime]::new(2026, 12, 12, 12, 0, 0, [DateTimeKind]::Utc)
$script:TRANSFER_CLOCK = { $script:clockNow }
$script:readText = $null; $script:readSensitive = $false; $script:readFails = 0; $script:readCalls = 0
$script:CLIP_READ = { $script:readCalls++; if ($script:readFails -gt 0) { $script:readFails--; throw 'ocupada' }; @{ text = $script:readText; sensitive = $script:readSensitive } }
$script:written = New-Object System.Collections.Generic.List[string]; $script:writeFails = 0; $script:writeCalls = 0
$script:CLIP_WRITE = { param([string]$text) $script:writeCalls++; if ($script:writeFails -gt 0) { $script:writeFails--; throw 'ocupada' }; $script:written.Add($text) }

$SEGREDO = 'SEGREDO-AREA'
function Set-BridgeState($devices, $out, $error = $null) {
    $state = @{ v = 1; updatedAt = [DateTime]::UtcNow.ToString('o'); error = $error; devices = @($devices); transfer = @{ out = $out } }
    [IO.File]::WriteAllText($PHONE_STATE, ($state | ConvertTo-Json -Compress -Depth 6))
}
$DEVICE = @{ id = 'aaaaaaaaaaaaaaaa'; name = 'Xiaomi'; createdAt = 'x'; seenAt = 'x' }
function Messages { @($script:ui | ForEach-Object { $_ | ConvertFrom-Json }) }
function Last-Message { $m = @(Messages); $m[$m.Count - 1] }
function Reset-Out { $script:ui.Clear(); $script:logLines.Clear(); if ([IO.File]::Exists($TRANSFER_OUT_FILE)) { [IO.File]::Delete($TRANSFER_OUT_FILE) } }
function Area-Files { if ([IO.Directory]::Exists($TRANSFER_DIR)) { @([IO.Directory]::GetFiles($TRANSFER_DIR) | ForEach-Object { [IO.Path]::GetFileName($_) } | Sort-Object) } else { @() } }
function Put-Request([string]$id, [string]$json, [string]$name = '') {
    if (-not $name) { $name = "para-pc-$id.json" }
    [IO.File]::WriteAllText((Join-Path $TRANSFER_DIR $name), $json, (New-Object Text.UTF8Encoding $false))
}
function Req([string]$id, [string]$text, [int]$v = 1) { (@{ v = $v; id = $id; text = $text; device = 'Xiaomi' } | ConvertTo-Json -Compress) }
function Answer([string]$id) { $f = Join-Path $TRANSFER_DIR "resposta-$id.json"; if ([IO.File]::Exists($f)) { [IO.File]::ReadAllText($f) | ConvertFrom-Json } else { $null } }
function Drop-Answers { foreach ($f in @([IO.Directory]::GetFiles($TRANSFER_DIR, 'resposta-*.json'))) { [IO.File]::Delete($f) } }

# 1. ligar e desligar
Check 'antes de ligar, a pasta area não existe' ([IO.Directory]::Exists($TRANSFER_DIR)) $false
Sync-PhoneTransfer
Check 'ligado: pasta criada e recurso de pé' @([IO.Directory]::Exists($TRANSFER_DIR), $script:transferOn) @($true, $true)
Check 'log de partida' (($script:logLines | Where-Object { $_ -notlike 'Envio:*' }) -join '|') 'Área: pronta'
$m = Last-Message
Check 'mensagem inicial: type phoneTransfer, sem envio e sem entrada' "$($m.type)/$($null -eq $m.out)/$(@($m.inbox).Count)" 'phoneTransfer/True/0'
Stop-PhoneTransfer
$script:aclProblem = 'a pasta aceita escrita de qualquer um'
$script:logLines.Clear()
Sync-PhoneTransfer
Check 'pasta insegura: recurso desligado e uma linha no log' @($script:transferOn, (($script:logLines -join '|') -like 'Área: desligada, a pasta não é segura*')) @($false, $true)
$script:aclProblem = $null
$script:notchSettings.celular.ligado = $false
Sync-PhoneTransfer
Check 'ajuste do celular desligado: nada de pé' $script:transferOn $false
$script:notchSettings.celular.ligado = $true
foreach ($name in 'para-celular.json', 'para-celular.json.tmp', 'para-pc-0123456789abcdef.json', 'para-pc-0123456789abcdef.json.4242.tmp', 'resposta-0123456789abcdef.json', 'outro.txt') { [IO.File]::WriteAllText((Join-Path $TRANSFER_DIR $name), 'x') }
Sync-PhoneTransfer
Check 'ao abrir, a pasta é esvaziada (só os arquivos desta fase)' (Area-Files) @('outro.txt')
Remove-Item (Join-Path $TRANSFER_DIR 'outro.txt') -Force

# 2. PC -> celular: o texto copiado vira para-celular.json
Set-BridgeState @($DEVICE) $null
$script:readText = "linha 1`r`nlinha $SEGREDO ação"
Reset-Out
Invoke-PhoneClipSend
Check 'só o para-celular.json na pasta' (Area-Files) @('para-celular.json')
$file = [IO.File]::ReadAllText($TRANSFER_OUT_FILE) | ConvertFrom-Json
Check 'arquivo: versão 1, id de 16 hex, texto com \n' "$($file.v)/$($file.id -cmatch '^[0-9a-f]{16}$')/$($file.text -ceq ("linha 1`nlinha $SEGREDO ação"))" '1/True/True'
$created = [DateTime]::Parse([string]$file.createdAt, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal)
$expires = [DateTime]::Parse([string]$file.expiresAt, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal)
Check 'arquivo: vale 2 min a partir de agora' @(($created -eq $script:clockNow), ($expires - $created).TotalSeconds) @($true, 120)
Check 'estados mandados: reading e depois waiting' ((Messages | ForEach-Object { $_.out.state }) -join ',') 'reading,waiting'
Check 'estado waiting, sem motivo e sem aparelho' "$((Last-Message).out.kind)/$((Last-Message).out.state)/$($null -eq (Last-Message).out.reason)/$($null -eq (Last-Message).out.by)" 'clip/waiting/True/True'
Check 'log: só o evento' ($script:logLines -join '|') 'Área: para o celular ok'
Check 'o texto nunca está nas mensagens da interface' (($script:ui -join "`n") -match 'SEGREDO') $false
$sentId = [string]$file.id

# 3. recusas: nada é gravado, a interface recebe o motivo e o log só a palavra
function Refuse-Case([string]$name, [string]$reason) {
    Check "recusa $name`: motivo $reason na interface" "$((Last-Message).out.state)/$((Last-Message).out.reason)" "refused/$reason"
    Check "recusa $name`: nada gravado e log só com o motivo" @((Area-Files).Count, ($script:logLines -join '|')) @(0, "Área: para o celular recusado $reason")
}
foreach ($case in @(@{ n = 'sem texto'; t = $null }, @{ n = 'só espaço'; t = "  `r`n `t" })) {
    $script:readText = $case.t; Reset-Out; Invoke-PhoneClipSend; Refuse-Case $case.n 'vazio'
}
$script:readText = 'a' * 20001; Reset-Out; Invoke-PhoneClipSend; Refuse-Case 'texto grande' 'grande'
$script:readText = ('a' * 19999) + "`r`n"; Reset-Out; Invoke-PhoneClipSend
Check 'no limite (o fim de linha do Windows conta como um) passa' (Area-Files) @('para-celular.json')
$script:readText = 'a' * 20000; Reset-Out; Invoke-PhoneClipSend
Check '20 000 caracteres passam' (Area-Files) @('para-celular.json')
$script:readText = 'senha do gerenciador'; $script:readSensitive = $true; Reset-Out; Invoke-PhoneClipSend; Refuse-Case 'texto sensível' 'sensivel'
Check 'sensível: o texto nem aparece no log' (([IO.File]::ReadAllText((Join-Path $DATA 'notch2.log'))) -match 'senha do gerenciador') $false
$script:readSensitive = $false
$script:readText = 'oi'
Set-BridgeState @() $null; Reset-Out; Invoke-PhoneClipSend; Refuse-Case 'nenhum aparelho' 'sem-aparelho'
Remove-Item $PHONE_STATE -Force; Reset-Out; Invoke-PhoneClipSend; Refuse-Case 'ponte sem estado' 'desligada'
Set-BridgeState @($DEVICE) $null 'porta'; Reset-Out; Invoke-PhoneClipSend; Refuse-Case 'ponte com erro' 'desligada'
Set-BridgeState @($DEVICE) $null
$script:transferOn = $false; Reset-Out; Invoke-PhoneClipSend; Refuse-Case 'recurso desligado' 'desligada'
$script:transferOn = $true
$script:gameOn = $true; Reset-Out; Invoke-PhoneClipSend
Check 'Modo Jogo: o botão não existe, nada acontece' @($script:ui.Count, $script:logLines.Count, (Area-Files).Count) @(0, 0, 0)
$script:gameOn = $false
# área de transferência ocupada: tenta de novo (3 vezes)
$script:readFails = 2; $script:readCalls = 0; Reset-Out; Invoke-PhoneClipSend
Check 'ocupada 2 vezes: na terceira lê e manda' @($script:readCalls, (Area-Files)) @(3, 'para-celular.json')
$script:readFails = 3; $script:readCalls = 0; Reset-Out; Invoke-PhoneClipSend
Check 'ocupada 3 vezes: desiste e recusa como vazio' $script:readCalls 3
Refuse-Case 'ocupada' 'vazio'
$script:readFails = 0

# 4. o estado que volta da ponte
$script:readText = 'para o celular'; Reset-Out; Invoke-PhoneClipSend
$id1 = [string]($script:transferOut.id)
$script:ui.Clear()
Update-PhoneTransferState $null
Check 'sem estado da ponte, dentro de 8 s: continua esperando' $script:transferOut.state 'waiting'
Update-PhoneTransferState ([pscustomobject]@{ transfer = [pscustomobject]@{ out = [pscustomobject]@{ id = $id1; kind = 'clip'; state = 'waiting'; by = $null } } })
Check 'ponte diz waiting: nada muda, nada é mandado' @($script:transferOut.state, $script:ui.Count) @('waiting', 0)
Update-PhoneTransferState ([pscustomobject]@{ transfer = [pscustomobject]@{ out = [pscustomobject]@{ id = 'ffffffffffffffff'; kind = 'clip'; state = 'taken'; by = 'Outro' } } })
Check 'estado de outro id é ignorado' $script:transferOut.state 'waiting'
Update-PhoneTransferState ([pscustomobject]@{ transfer = [pscustomobject]@{ out = [pscustomobject]@{ id = $id1; kind = 'clip'; state = 'taken'; by = 'Xiaomi' } } })
$m = Last-Message
Check 'ponte diz taken: a interface recebe taken com o nome do aparelho' "$($m.out.state)/$($m.out.by)" 'taken/Xiaomi'
Update-PhoneTransferState ([pscustomobject]@{ transfer = [pscustomobject]@{ out = [pscustomobject]@{ id = $id1; kind = 'clip'; state = 'expired'; by = $null } } })
Check 'depois de taken, expired não muda mais nada' $script:transferOut.state 'taken'
# vence: a ponte diz expired
Reset-Out; Invoke-PhoneClipSend; $id2 = [string]($script:transferOut.id)
Update-PhoneTransferState ([pscustomobject]@{ transfer = [pscustomobject]@{ out = [pscustomobject]@{ id = $id2; kind = 'clip'; state = 'expired'; by = $null } } })
Check 'ponte diz expired: interface recebe expired' (Last-Message).out.state 'expired'
# a ponte nunca mostrou o texto (caiu ou reiniciou): perde em 8 s
Reset-Out; Invoke-PhoneClipSend
$script:clockNow = $script:clockNow.AddSeconds(5); Update-PhoneTransferState $null
Check 'sem a ponte mostrar o texto, aos 5 s ainda espera' $script:transferOut.state 'waiting'
$script:clockNow = $script:clockNow.AddSeconds(4); Update-PhoneTransferState $null
Check 'aos 9 s sem a ponte mostrar o texto: venceu' (Last-Message).out.state 'expired'
# a ponte mostra waiting mas o prazo (2 min + 8 s) passou
Reset-Out; Invoke-PhoneClipSend; $id3 = [string]($script:transferOut.id)
$waiting = [pscustomobject]@{ transfer = [pscustomobject]@{ out = [pscustomobject]@{ id = $id3; kind = 'clip'; state = 'waiting'; by = $null } } }
$script:clockNow = $script:clockNow.AddSeconds(125); Update-PhoneTransferState $waiting
Check 'aos 125 s ainda esperando (a ponte decide)' $script:transferOut.state 'waiting'
$script:clockNow = $script:clockNow.AddSeconds(5); Update-PhoneTransferState $waiting
Check 'passou de 2 min e 8 s: venceu mesmo sem a ponte dizer' (Last-Message).out.state 'expired'
# um envio novo troca o antigo
Reset-Out; Invoke-PhoneClipSend
Check 'novo envio volta a waiting' (Last-Message).out.state 'waiting'

# 5. celular -> PC
$script:written.Clear(); Reset-Out; Drop-Answers
$id = '0123456789abcdef'
Put-Request $id (Req $id "texto do celular`r`ncom $SEGREDO e ação")
Invoke-PhoneTransferPass
Check 'o texto chegou à área de transferência com \n' @($script:written.Count, $script:written[0]) @(1, "texto do celular`ncom $SEGREDO e ação")
Check 'pedido apagado na hora; só a resposta fica' (Area-Files) @("resposta-$id.json")
$a = Answer $id
Check 'resposta inteira: v 1, id, ok true, sem erro' "$($a.v)/$($a.id)/$($a.ok)/$($null -eq $a.erro)" "1/$id/True/True"
$m = Last-Message
Check 'a interface recebe a entrada (id, tipo, tamanho) sem o texto' "$($m.inbox[0].id)/$($m.inbox[0].kind)/$($m.inbox[0].length)/$(($script:ui -join "`n") -match 'SEGREDO')" "$id/clip/$(("texto do celular`ncom $SEGREDO e ação").Length)/False"
Check 'log: só o evento' ($script:logLines -join '|') 'Área: do celular ok'
Drop-Answers

# recusas do celular: cada uma apaga o pedido, responde falhou e não toca na área de transferência
function Refuse-Request([string]$name, [string]$id, [scriptblock]$put) {
    $script:written.Clear(); $script:logLines.Clear(); Drop-Answers
    & $put
    Invoke-PhoneTransferPass
    $a = Answer $id
    Check "pedido recusado ($name): nada copiado, pedido apagado, resposta falhou" @($script:written.Count, @(Area-Files | Where-Object { $_ -like 'para-pc-*' }).Count, "$($a.ok)/$($a.erro)") @(0, 0, 'False/falhou')
    Drop-Answers
}
$id = '1111111111111111'
Refuse-Request 'versão 2' $id { Put-Request $id (Req $id 'x' 2) }
Refuse-Request 'id diferente do nome' $id { Put-Request $id (Req 'ffffffffffffffff' 'x') }
Refuse-Request 'texto vazio' $id { Put-Request $id (Req $id '   ') }
Refuse-Request 'texto grande' $id { Put-Request $id (Req $id ('a' * 20001)) }
Refuse-Request 'texto com NUL' $id { Put-Request $id (Req $id "a$([char]0)b") }
Refuse-Request 'não é JSON' $id { Put-Request $id 'isto não é json' }
Refuse-Request 'texto que não é string' $id { Put-Request $id '{"v":1,"id":"1111111111111111","text":42}' }
Refuse-Request 'arquivo de mais de 96 KB' $id { Put-Request $id ('x' * (98304 + 10)) }
Refuse-Request 'arquivo velho (mais de 10 s)' $id { Put-Request $id (Req $id 'x'); [IO.File]::SetLastWriteTimeUtc((Join-Path $TRANSFER_DIR "para-pc-$id.json"), [DateTime]::UtcNow.AddSeconds(-30)) }
Check 'recusas só com a causa no log, nunca o texto' (([IO.File]::ReadAllText((Join-Path $DATA 'notch2.log'))) -match 'SEGREDO') $false
# nome fora do padrão: apaga sem responder (não há id para responder)
$script:logLines.Clear()
[IO.File]::WriteAllText((Join-Path $TRANSFER_DIR 'para-pc-ZZ.json'), (Req '1111111111111111' 'x'))
Invoke-PhoneTransferPass
Check 'nome fora do padrão: apagado, sem resposta' @((Area-Files).Count, ($script:logLines -join '|')) @(0, 'Área: pedido do celular recusado (nome)')
# link (reparse point): recusado e apagado sem ler
$target = Join-Path $DATA 'alvo-link.json'
[IO.File]::WriteAllText($target, (Req '2222222222222222' "texto do link $SEGREDO"))
$linked = $false
try { $null = New-Item -ItemType SymbolicLink -Path (Join-Path $TRANSFER_DIR 'para-pc-2222222222222222.json') -Target $target -ErrorAction Stop; $linked = $true } catch { Write-Host 'pulou: sem permissão para criar link simbólico (o teste do link precisa de Modo de Desenvolvedor ou admin)' }
if ($linked) {
    $script:written.Clear(); Drop-Answers
    Invoke-PhoneTransferPass
    $a = Answer '2222222222222222'
    Check 'link simbólico: nada copiado, o link some, o alvo fica, resposta falhou' @($script:written.Count, [IO.File]::Exists((Join-Path $TRANSFER_DIR 'para-pc-2222222222222222.json')), [IO.File]::Exists($target), "$($a.ok)/$($a.erro)") @(0, $false, $true, 'False/falhou')
    Drop-Answers
}
# a área de transferência ocupada
$id = '3333333333333333'
$script:written.Clear(); $script:writeFails = 2; $script:writeCalls = 0; Drop-Answers
Put-Request $id (Req $id 'ocupada duas vezes'); Invoke-PhoneTransferPass
Check 'escrita ocupada 2 vezes: na terceira copia e responde ok' @($script:writeCalls, $script:written.Count, (Answer $id).ok) @(3, 1, $true)
Drop-Answers
$id = '4444444444444444'
$script:written.Clear(); $script:writeFails = 3; $script:writeCalls = 0
Put-Request $id (Req $id 'ocupada sempre'); Invoke-PhoneTransferPass
$a = Answer $id
Check 'escrita ocupada 3 vezes: desiste, responde falhou e não vira entrada' @($script:writeCalls, $script:written.Count, "$($a.ok)/$($a.erro)", @((Last-Message).inbox | Where-Object { $_.id -eq $id }).Count) @(3, 0, 'False/falhou', 0)
$script:writeFails = 0
Drop-Answers
# até 5 pedidos por volta, e só as 10 últimas entradas ficam
$script:written.Clear()
foreach ($i in 1..7) { $rid = ('{0:x16}' -f (5000 + $i)); Put-Request $rid (Req $rid "texto $i") }
Invoke-PhoneTransferPass
Check 'uma volta atende no máximo 5 pedidos' @($script:written.Count, @(Area-Files | Where-Object { $_ -like 'para-pc-*' }).Count) @(5, 2)
Invoke-PhoneTransferPass
Check 'a volta seguinte atende o resto' $script:written.Count 7
Drop-Answers
foreach ($i in 1..8) { $rid = ('{0:x16}' -f (6000 + $i)); Put-Request $rid (Req $rid "texto $i"); Invoke-PhoneTransferPass; Drop-Answers }
Check 'só as 10 últimas entradas, a mais nova primeiro' @(@((Last-Message).inbox).Count, (Last-Message).inbox[0].id) @(10, ('{0:x16}' -f 6008))
# desligado: o pedido não é lido
$script:transferOn = $false
$script:written.Clear()
$id = '7777777777777777'; Put-Request $id (Req $id 'fora'); Invoke-PhoneTransferPass
Check 'recurso desligado: o pedido não é lido' @($script:written.Count, (Area-Files)) @(0, "para-pc-$id.json")
Remove-Item (Join-Path $TRANSFER_DIR "para-pc-$id.json") -Force
$script:transferOn = $true

# 6. Update-PhoneTransfer (o que o Update-Phone chama): estado e pedidos que o vigia deixou passar
$script:written.Clear(); Drop-Answers
$id = '8888888888888888'; Put-Request $id (Req $id 'pelo timer')
Update-PhoneTransfer $null
Check 'Update-PhoneTransfer lê o pedido que o vigia não viu' @($script:written.Count, (Answer $id).ok) @(1, $true)
Drop-Answers

# 7. o vigia de verdade (Dispatcher) e o Stop
Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'watchers.cs')))
function Pump([int]$ms) {
    $script:pumpFrame = New-Object System.Windows.Threading.DispatcherFrame
    $script:pumpTimer = New-Object System.Windows.Threading.DispatcherTimer
    $script:pumpTimer.Interval = [TimeSpan]::FromMilliseconds($ms)
    $script:pumpTimer.Add_Tick({ $script:pumpTimer.Stop(); $script:pumpFrame.Continue = $false })
    $script:pumpTimer.Start()
    [System.Windows.Threading.Dispatcher]::PushFrame($script:pumpFrame)
}
$win = [pscustomobject]@{ Dispatcher = [System.Windows.Threading.Dispatcher]::CurrentDispatcher }
Stop-PhoneTransfer
Sync-PhoneTransfer
Check 'vigia de pé' ($null -ne $script:transferWatch) $true
$script:written.Clear(); Drop-Answers
$id = '9999999999999999'
$tmp = Join-Path $TRANSFER_DIR "para-pc-$id.json.tmp"
[IO.File]::WriteAllText($tmp, (Req $id 'pelo vigia'))
[IO.File]::Move($tmp, (Join-Path $TRANSFER_DIR "para-pc-$id.json"))   # como a ponte faz: grava .tmp e renomeia
Pump 900
Check 'vigia: o pedido renomeado é copiado e respondido sozinho' @($script:written.Count, (Answer $id).ok, [IO.File]::Exists((Join-Path $TRANSFER_DIR "para-pc-$id.json"))) @(1, $true, $false)
Drop-Answers
Stop-PhoneTransfer
Check 'Stop: desligado e vigia solto' @($script:transferOn, ($null -eq $script:transferWatch)) @($false, $true)
$id = 'aaaaaaaaaaaaaaa1'
[IO.File]::WriteAllText((Join-Path $TRANSFER_DIR "para-pc-$id.json"), (Req $id 'depois de parar'))
Pump 500
Check 'depois de parar, o pedido novo não é lido' @($script:written.Count, [IO.File]::Exists((Join-Path $TRANSFER_DIR "para-pc-$id.json"))) @(1, $true)
Stop-PhoneTransfer
Check 'parar de novo esvazia a pasta' (Area-Files) @()

# 8. o log inteiro: nenhuma linha com texto, tamanho ou nome de aparelho
$log = [IO.File]::ReadAllText((Join-Path $DATA 'notch2.log'))
Check 'log sem texto, sem SEGREDO e sem o nome do aparelho' ($log -match 'SEGREDO|ação|Xiaomi|texto do celular') $false
$bad = @($log -split "`n" | Where-Object { $_ -and $_ -notmatch '^(Área|Celular|Envio)' })
Check 'toda linha do log é da área' $bad.Count 0

# 9. a área de transferência de verdade (powershell.exe -Sta separado; guarda e devolve o texto que estava lá)
$child = Join-Path ([IO.Path]::GetTempPath()) ('area-real-' + [guid]::NewGuid().ToString('N').Substring(0, 8) + '.ps1')
@"
`$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore, WindowsBase
`$PHONE_DIR = '$DATA\filho'
. '$HOST_DIR\phone-transfer.ps1'
`$saved = `$null
if ([Windows.Clipboard]::ContainsText()) { `$saved = [Windows.Clipboard]::GetText() }
elseif (@([Windows.Clipboard]::GetDataObject().GetFormats()).Count -gt 0) { Write-Output 'PULOU'; exit 0 }
try {
    & `$script:CLIP_WRITE "linha 1`r`nlinha 2"
    `$r = & `$script:CLIP_READ
    Write-Output ('text=' + (`$r.text -replace "`r`n", '|'))
    Write-Output ('sensitive=' + `$r.sensitive)
    Write-Output ('history=' + [Windows.Clipboard]::ContainsData('CanIncludeInClipboardHistory') + '/' + [Windows.Clipboard]::ContainsData('CanUploadToCloudClipboard'))
    `$bytes = @()
    foreach (`$f in 'CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard') { `$s = [Windows.Clipboard]::GetData(`$f); `$b = New-Object byte[] 4; if (`$s -is [IO.Stream]) { `$null = `$s.Read(`$b, 0, 4) } else { `$b = [byte[]](9, 9, 9, 9) }; `$bytes += (`$b -join '') }
    Write-Output ('bytes=' + (`$bytes -join ','))
    `$d = New-Object Windows.DataObject
    `$d.SetText('senha')
    `$d.SetData('ExcludeClipboardContentFromMonitorProcessing', [IO.MemoryStream]::new([byte[]]@(1, 0, 0, 0)))
    [Windows.Clipboard]::SetDataObject(`$d, `$true)
    `$r2 = & `$script:CLIP_READ
    Write-Output ('sensitive2=' + `$r2.sensitive + ' semTexto=' + (`$null -eq `$r2.text))
} finally {
    if (`$null -ne `$saved) { [Windows.Clipboard]::SetText(`$saved) } else { [Windows.Clipboard]::Clear() }
}
"@ | Set-Content -LiteralPath $child -Encoding UTF8
$pinfo = New-Object Diagnostics.ProcessStartInfo
$pinfo.FileName = (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe')
$pinfo.Arguments = "-Sta -NoProfile -ExecutionPolicy Bypass -File `"$child`""
$pinfo.UseShellExecute = $false; $pinfo.RedirectStandardOutput = $true; $pinfo.RedirectStandardError = $true; $pinfo.CreateNoWindow = $true
$proc = [Diagnostics.Process]::Start($pinfo)
$stdout = $proc.StandardOutput.ReadToEnd(); $stderr = $proc.StandardError.ReadToEnd()
$null = $proc.WaitForExit(30000)
Remove-Item -LiteralPath $child -Force -ErrorAction SilentlyContinue
$lines = @($stdout -split "`r?`n" | Where-Object { $_ })
if ($lines -contains 'PULOU') { Write-Host 'pulou: a área de transferência tem imagem ou arquivo; o teste real não a mexe' }
else {
    Check 'real: o texto escrito volta igual, sem sensível' (($lines | Where-Object { $_ -like 'text=*' -or $_ -like 'sensitive=*' }) -join ';') 'text=linha 1|linha 2;sensitive=False'
    Check 'real: os dois formatos de exclusão do histórico e da nuvem estão lá' ($lines | Where-Object { $_ -like 'history=*' }) 'history=True/True'
    Check 'real: os dois formatos valem DWORD 0' ($lines | Where-Object { $_ -like 'bytes=*' }) 'bytes=0000,0000'
    Check 'real: formato de senha = sensível e o texto nem é lido' ($lines | Where-Object { $_ -like 'sensitive2=*' }) 'sensitive2=True semTexto=True'
    if ($stderr.Trim()) { Write-Host "stderr do filho: $($stderr.Trim())" }
}

Remove-Item $DATA -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures -gt 0) { Write-Host "`n$script:failures falha(s)"; exit 1 }
Write-Host "`ntudo certo"
