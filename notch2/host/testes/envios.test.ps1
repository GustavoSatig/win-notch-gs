# Teste do phone-transfer.ps1, parte "PC -> celular: arquivo" (Celular › Mandar link e arquivo, parte 2): ligar e desligar, soltar um arquivo (AdditionalObjects falso),
# "Mandar arquivo..." (caixa falsa), as recusas (pasta, link, protegido, grande, sem-leitura, sem-aparelho, desligada, ocupado), o pedido gravado em envios\<id>.json,
# o estado que volta da ponte (downloading, taken, expired, canceled), cancelar, mensagem de outro tipo com objetos ignorada e a sentinela de nome e caminho fora do log.
# Nada abre janela nem toca a área de transferência. Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\envios.test.ps1   (Windows PowerShell 5.1)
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
$DATA = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ('notch-envio-teste-' + [guid]::NewGuid().ToString('N').Substring(0, 8)))).FullName
$ROOT = Split-Path $HOST_DIR -Parent
$win = $null
$script:uiReady = $true
$script:gameOn = $false
$script:fullscreen = $false
$script:aclProblem = $null
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:ui = New-Object System.Collections.Generic.List[string]
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg); [IO.File]::AppendAllText((Join-Path $DATA 'notch2.log'), "$msg`n", [Text.Encoding]::UTF8) }
function Send-ToUi($obj) { $script:ui.Add(($obj | ConvertTo-Json -Compress -Depth 6)) }
function Test-Capability([string]$name) { $true }
function Find-NodeExe { 'node' }
function Test-ApiFolders([string[]]$dirs) { $script:aclProblem }
$script:notchSettings = @{ celular = @{ ligado = $true } }
. (Join-Path $HOST_DIR 'phone.ps1')
. (Join-Path $HOST_DIR 'phone-transfer.ps1')

$script:clockNow = [DateTime]::new(2026, 12, 14, 12, 0, 0, [DateTimeKind]::Utc)
$script:TRANSFER_CLOCK = { $script:clockNow }
$script:OUTBOX_ANTICHEAT = { $false }
$FAKE_SSH = Join-Path ([IO.Path]::GetTempPath()) ('notch-envio-ssh-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$script:OUTBOX_PROTECTED = { @($DATA, $FAKE_SSH) }

$SEGREDO_PASTA = 'SEGREDO-PASTA'; $SEGREDO_NOME = 'SEGREDO-NOME'
$WORK = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ("notch-envio-arq-$([guid]::NewGuid().ToString('N').Substring(0, 8))\$SEGREDO_PASTA"))).FullName
function New-TestFile([string]$name, [int]$bytes = 1234) { $p = Join-Path $WORK $name; [IO.File]::WriteAllBytes($p, [byte[]](1..$bytes | ForEach-Object { $_ % 251 })); $p }

function Set-BridgeState($devices, $files = $null, $error = $null) {
    $transfer = @{ out = $null }
    if ($null -ne $files) { $transfer.files = @($files) }
    $state = @{ v = 1; updatedAt = [DateTime]::UtcNow.ToString('o'); error = $error; devices = @($devices); transfer = $transfer }
    [IO.File]::WriteAllText($PHONE_STATE, ($state | ConvertTo-Json -Compress -Depth 6))
}
$DEVICE = @{ id = 'aaaaaaaaaaaaaaaa'; name = 'Xiaomi'; createdAt = 'x'; seenAt = 'x' }
function Messages { @($script:ui | ForEach-Object { $_ | ConvertFrom-Json }) }
function Last-Message { $m = @(Messages); $m[$m.Count - 1] }
function Reset-Out { $script:ui.Clear(); $script:logLines.Clear(); $script:outboxOut = $null; $script:outboxItem = $null }
function Outbox-Files { if ([IO.Directory]::Exists($OUTBOX_DIR)) { @([IO.Directory]::GetFiles($OUTBOX_DIR) | ForEach-Object { [IO.Path]::GetFileName($_) } | Sort-Object) } else { @() } }
function Fake-Event($paths) { $objs = @(foreach ($p in $paths) { [pscustomobject]@{ Path = $p } }); [pscustomobject]@{ AdditionalObjects = $objs } }
function Drop-File([string]$path) { Invoke-PhoneSendFile (Fake-Event @($path)) }
function Refuse-Case([string]$name, [string]$reason) {
    Check "recusa $name`: motivo $reason na interface" "$((Last-Message).out.kind)/$((Last-Message).out.state)/$((Last-Message).out.reason)" "file/refused/$reason"
    Check "recusa $name`: nada gravado e log só com o motivo" @((Outbox-Files).Count, ($script:logLines -join '|')) @(0, "Envio: arquivo para o celular recusado $reason")
}

# 1. ligar e desligar
Check 'antes de ligar, a pasta envios não existe' ([IO.Directory]::Exists($OUTBOX_DIR)) $false
Sync-PhoneTransfer
Check 'ligado: pasta criada e recurso de pé' @([IO.Directory]::Exists($OUTBOX_DIR), $script:outboxOn) @($true, $true)
Check 'log de partida do envio' (($script:logLines | Where-Object { $_ -like 'Envio:*' }) -join '|') 'Envio: pronto'
Stop-PhoneTransfer
Check 'desligado: recurso parado' $script:outboxOn $false
$script:aclProblem = 'a pasta aceita escrita de qualquer um'
$script:logLines.Clear()
Sync-PhoneTransfer
Check 'pasta insegura: envio desligado e uma linha no log' @($script:outboxOn, (((($script:logLines | Where-Object { $_ -like 'Envio:*' }) -join '|') -like 'Envio: desligado, a pasta não é segura*'))) @($false, $true)
$script:aclProblem = $null
foreach ($name in 'abc.json', "$('a' * 32).json", "cancelar-$('b' * 32).json", "$('c' * 32).json.tmp", 'outro.txt') { [IO.File]::WriteAllText((Join-Path $OUTBOX_DIR $name), 'x') }
Sync-PhoneTransfer
Check 'ao abrir, a pasta é esvaziada (só os arquivos desta função)' (Outbox-Files) @('abc.json', 'outro.txt')
Remove-Item (Join-Path $OUTBOX_DIR 'abc.json'), (Join-Path $OUTBOX_DIR 'outro.txt') -Force

# 2. soltar um arquivo: o pedido para a ponte
Set-BridgeState @($DEVICE)
Reset-Out
$file = New-TestFile "$SEGREDO_NOME.pdf" 4321
Drop-File $file
$names = @(Outbox-Files)
Check 'só o <id>.json na pasta (id de 32 hex)' @($names.Count, ($names[0] -cmatch '^[0-9a-f]{32}\.json$')) @(1, $true)
$req = [IO.File]::ReadAllText((Join-Path $OUTBOX_DIR $names[0])) | ConvertFrom-Json
Check 'pedido: versão 1, id igual ao nome, caminho, nome e tamanho' "$($req.v)/$($req.id + '.json' -ceq $names[0])/$($req.path -ceq $file)/$($req.name)/$($req.size)" "1/True/True/$SEGREDO_NOME.pdf/4321"
$expectedMtime = [DateTimeOffset]::new((Get-Item $file).LastWriteTimeUtc, [TimeSpan]::Zero).ToUnixTimeMilliseconds()
Check 'pedido: data do arquivo em ms' ([int64]$req.mtimeMs) $expectedMtime
$expires = [DateTime]::Parse([string]$req.expiresAt, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal)
Check 'pedido: vale 10 min a partir de agora' ($expires - $script:clockNow).TotalSeconds 600
$m = Last-Message
Check 'interface: phoneTransfer com out file waiting, nome e tamanho' "$($m.type)/$($m.out.kind)/$($m.out.state)/$($m.out.name)/$($m.out.size)" "phoneTransfer/file/waiting/$SEGREDO_NOME.pdf/4321"
Check 'log: só o evento' ($script:logLines -join '|') 'Envio: arquivo para o celular ok'
Check 'a mensagem da interface não tem o caminho' (($script:ui -join "`n") -like "*$SEGREDO_PASTA*") $false
$sentId = [string]$req.id
Check 'nome e caminho nunca no log do arquivo' ((Get-Content (Join-Path $DATA 'notch2.log') -Raw) -match "$SEGREDO_PASTA|$SEGREDO_NOME") $false

# 3. ocupado: um por vez
$script:logLines.Clear()
Drop-File (New-TestFile 'segundo.txt')
Check 'segundo arquivo com o primeiro esperando: ocupado' "$((Last-Message).out.state)/$((Last-Message).out.reason)" 'refused/ocupado'
Check 'ocupado: nada novo gravado' (Outbox-Files).Count 1

# 4. estado que volta da ponte
Set-BridgeState @($DEVICE) @(@{ id = $sentId; kind = 'file'; state = 'downloading'; by = 'Xiaomi' })
$script:ui.Clear()
Update-PhoneTransfer (Read-PhoneState)
Check 'ponte: downloading, com o nome do aparelho' "$((Last-Message).out.state)/$((Last-Message).out.by)/$((Last-Message).out.name)" "downloading/Xiaomi/$SEGREDO_NOME.pdf"
Set-BridgeState @($DEVICE) @(@{ id = $sentId; kind = 'file'; state = 'waiting'; by = 'Xiaomi' })
Update-PhoneTransfer (Read-PhoneState)
Check 'ponte: download interrompido volta a waiting' (Last-Message).out.state 'waiting'
Set-BridgeState @($DEVICE) @(@{ id = $sentId; kind = 'file'; state = 'taken'; by = 'Xiaomi' })
$script:logLines.Clear()
Update-PhoneTransfer (Read-PhoneState)
Check 'ponte: taken' "$((Last-Message).out.state)/$((Last-Message).out.by)" 'taken/Xiaomi'
Check 'log: baixado pelo celular (sem nome)' ($script:logLines -join '|') 'Envio: baixado pelo celular'
$script:ui.Clear()
Update-PhoneTransfer (Read-PhoneState)
Check 'estado final não manda de novo' $script:ui.Count 0

# estado de outro id não mexe; sumiu da ponte vira expired depois de 8 s
Reset-Out
Drop-File (New-TestFile 'terceiro.txt')
$thirdId = [string]$script:outboxOut.id
Set-BridgeState @($DEVICE) @(@{ id = ('f' * 32); kind = 'file'; state = 'taken'; by = 'Pixel' })
Update-PhoneTransfer (Read-PhoneState)
Check 'id de outro envio: continua waiting' (Last-Message).out.state 'waiting'
$script:clockNow = $script:clockNow.AddSeconds($OUTBOX_PICKUP_S + 1)
Update-PhoneTransfer (Read-PhoneState)
Check 'a ponte não guardou (8 s sem aparecer): expired' (Last-Message).out.state 'expired'
$script:clockNow = [DateTime]::new(2026, 12, 14, 12, 0, 0, [DateTimeKind]::Utc)

# 5. cancelar
Reset-Out
foreach ($f in @([IO.Directory]::GetFiles($OUTBOX_DIR))) { [IO.File]::Delete($f) }
Set-BridgeState @($DEVICE)
Drop-File (New-TestFile 'cancelar.txt')
$cancelId = [string]$script:outboxOut.id
Remove-Item (Join-Path $OUTBOX_DIR "$cancelId.json") -Force   # a ponte já leu e apagou
$script:logLines.Clear()
Invoke-PhoneSendCancel
Check 'cancelar: grava cancelar-<id>.json' (Outbox-Files) @("cancelar-$cancelId.json")
Check 'cancelar: interface recebe canceled e o log só a palavra' "$((Last-Message).out.state)/$($script:logLines -join '|')" 'canceled/Envio: cancelado'
Invoke-PhoneSendCancel
Check 'cancelar de novo (já cancelado) não grava outro' (Outbox-Files).Count 1
Remove-Item (Join-Path $OUTBOX_DIR "cancelar-$cancelId.json") -Force

# 6. recusas
Reset-Out
Drop-File $WORK
Refuse-Case 'pasta' 'pasta'
Reset-Out
Drop-File (Join-Path $WORK 'nao-existe.txt')
Refuse-Case 'arquivo que não existe' 'sem-leitura'
Reset-Out
Drop-File '\\servidor\pasta\arquivo.txt'
Refuse-Case 'caminho de rede' 'sem-leitura'
Reset-Out
Drop-File 'relativo\arquivo.txt'
Refuse-Case 'caminho relativo' 'sem-leitura'
Reset-Out
$lnk = Join-Path $WORK 'atalho.lnk'; [IO.File]::WriteAllText($lnk, 'x')
Drop-File $lnk
Refuse-Case 'atalho .lnk' 'link'
Reset-Out
$real = New-TestFile 'real.txt'
$link = Join-Path $WORK 'link-simbolico.txt'
$linked = $true
try { New-Item -ItemType SymbolicLink -Path $link -Target $real -ErrorAction Stop | Out-Null } catch { $linked = $false }
if ($linked) { Drop-File $link; Refuse-Case 'link simbólico' 'link' } else { Write-Host 'pulou recusa de link simbólico (o Windows não deixou criar sem modo desenvolvedor)' }
# 6b. arquivo do OneDrive já baixado (print em Imagens\Screenshots com o OneDrive ligado): tem ponto de reanálise, mas abre como arquivo normal
# O C# puro: etiqueta + atributos. Cloud = 0x9000?01A (o do Avell vem como 0x9000601A); só na nuvem (0x400000 ou 0x1000), link simbólico e junção seguem recusados
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'phone-inbox.cs')))
function Cloud([long]$attrs, [long]$tag) { [Notch2.PhoneInbox.Files]::IsLocalCloudTag([uint32]$attrs, [uint32]$tag) }
Check 'nuvem baixada: reanálise (0x420) com etiqueta 0x9000601A é local' (Cloud 0x420 0x9000601AL) $true
Check 'nuvem baixada: as outras etiquetas da família (0x9000001A, 0x9000F01A) também' @((Cloud 0x420 0x9000001AL), (Cloud 0x420 0x9000F01AL)) @($true, $true)
Check 'só na nuvem (RECALL_ON_DATA_ACCESS 0x400000) segue recusado' (Cloud (0x420 + 0x400000) 0x9000601AL) $false
Check 'só na nuvem (OFFLINE 0x1000) segue recusado' (Cloud (0x420 + 0x1000) 0x9000601AL) $false
Check 'link simbólico (0xA000000C) e junção (0xA0000003) seguem recusados' @((Cloud 0x420 0xA000000CL), (Cloud 0x420 0xA0000003L)) @($false, $false)
Check 'sem ponto de reanálise nem se olha a etiqueta' (Cloud 0x20 0x9000601AL) $false
Check 'IsLocalCloudFile: arquivo comum, pasta e caminho que não existe dão falso' @([Notch2.PhoneInbox.Files]::IsLocalCloudFile((New-TestFile 'comum.txt')), [Notch2.PhoneInbox.Files]::IsLocalCloudFile($WORK), [Notch2.PhoneInbox.Files]::IsLocalCloudFile((Join-Path $WORK 'nao-existe.txt')), [Notch2.PhoneInbox.Files]::IsLocalCloudFile($null)) @($false, $false, $false, $false)
if ($linked) {
    Check 'IsLocalCloudFile: link simbólico de verdade dá falso' ([Notch2.PhoneInbox.Files]::IsLocalCloudFile($link)) $false
    $keepCloud = $script:OUTBOX_IS_CLOUD_LOCAL
    $script:OUTBOX_IS_CLOUD_LOCAL = { param([string]$path) $true }   # o Windows de verdade diria isto de um arquivo do OneDrive baixado
    Check 'Test-OutboxFile: arquivo com reanálise que o Windows diz ser nuvem baixada é aceito' @((Test-OutboxFile $link).ok, (Test-OutboxFile $link).reason) @($true, '')
    $script:OUTBOX_IS_CLOUD_LOCAL = $keepCloud
    Check 'Test-OutboxFile: sem ser nuvem baixada o link simbólico continua recusado' @((Test-OutboxFile $link).ok, (Test-OutboxFile $link).reason) @($false, 'link')
} else { Write-Host 'pulou o aceite do arquivo de nuvem baixada (precisa de um ponto de reanálise de arquivo; o Windows não deixou criar o link simbólico)' }
Reset-Out
Reset-Out
$inData = Join-Path $DATA 'celular\aparelhos.json'; [IO.Directory]::CreateDirectory((Split-Path $inData)) | Out-Null; [IO.File]::WriteAllText($inData, '{}')
Drop-File $inData
Refuse-Case 'pasta de dados do notch' 'protegido'
Reset-Out
[IO.Directory]::CreateDirectory($FAKE_SSH) | Out-Null; $key = Join-Path $FAKE_SSH 'id_ed25519'; [IO.File]::WriteAllText($key, 'chave')
Drop-File $key
Refuse-Case '.ssh' 'protegido'
Reset-Out
Drop-File ($key.ToUpperInvariant())
Check 'maiúsculas e minúsculas não escapam da pasta protegida' ((Last-Message).out.reason) 'protegido'
Reset-Out
$big = Join-Path $WORK 'grande.bin'
$fs = [IO.File]::Create($big); $fs.SetLength(100MB + 1); $fs.Dispose()
Drop-File $big
Refuse-Case 'mais de 100 MB' 'grande'
Reset-Out
$exact = Join-Path $WORK 'exato.bin'
$fs = [IO.File]::Create($exact); $fs.SetLength(100MB); $fs.Dispose()
Drop-File $exact
Check 'exatamente 100 MB passa' @((Outbox-Files).Count, (Last-Message).out.state) @(1, 'waiting')
foreach ($f in @([IO.Directory]::GetFiles($OUTBOX_DIR))) { [IO.File]::Delete($f) }
Reset-Out
$locked = New-TestFile 'travado.txt'
$lockStream = [IO.File]::Open($locked, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
Drop-File $locked
$lockStream.Dispose()
Refuse-Case 'arquivo sem leitura (travado)' 'sem-leitura'
Reset-Out
Set-BridgeState @()
Drop-File (New-TestFile 'x.txt')
Refuse-Case 'nenhum celular pareado' 'sem-aparelho'
Set-BridgeState @($DEVICE) $null 'porta'
Reset-Out
Drop-File (New-TestFile 'y.txt')
Refuse-Case 'ponte com erro' 'desligada'
Set-BridgeState @($DEVICE)
Reset-Out
$script:OUTBOX_ANTICHEAT = { $true }
Drop-File (New-TestFile 'z.txt')
Refuse-Case 'anti-cheat rodando' 'desligada'
$script:OUTBOX_ANTICHEAT = { $false }
Reset-Out
$script:fullscreen = $true
Drop-File (New-TestFile 'w.txt')
Refuse-Case 'tela cheia' 'desligada'
$script:fullscreen = $false
Reset-Out
$script:gameOn = $true
Drop-File (New-TestFile 'v.txt')
Check 'Modo Jogo: ignora em silêncio (nada gravado, nada na interface, nada no log)' @((Outbox-Files).Count, $script:ui.Count, $script:logLines.Count) @(0, 0, 0)
$script:gameOn = $false
Reset-Out
Stop-PhoneOutbox
Drop-File (New-TestFile 'u.txt')
Check 'envio desligado: recusa desligada' "$((Last-Message).out.state)/$((Last-Message).out.reason)" 'refused/desligada'
Sync-PhoneTransfer

# 7. o evento do WebView2: sem objeto, sem Path, vários objetos (vale o primeiro)
Reset-Out
Invoke-PhoneSendFile $null
Invoke-PhoneSendFile ([pscustomobject]@{ AdditionalObjects = @() })
Invoke-PhoneSendFile ([pscustomobject]@{ AdditionalObjects = @([pscustomobject]@{ Nome = 'sem Path' }) })
Invoke-PhoneSendFile ([pscustomobject]@{ AdditionalObjects = $null })
Check 'evento sem arquivo utilizável: nada acontece' @((Outbox-Files).Count, $script:ui.Count, $script:logLines.Count) @(0, 0, 0)
$first = New-TestFile 'primeiro.txt'; $second = New-TestFile 'segundo-objeto.txt'
Invoke-PhoneSendFile (Fake-Event @($first, $second))
$req = [IO.File]::ReadAllText((Join-Path $OUTBOX_DIR @(Outbox-Files)[0])) | ConvertFrom-Json
Check 'vários arquivos: vale só o primeiro' ([string]$req.path) $first
foreach ($f in @([IO.Directory]::GetFiles($OUTBOX_DIR))) { [IO.File]::Delete($f) }

# 8. Invoke-UiMessage (notch2.ps1): só o case phoneSendFile lê o $eventArgs; o resto ignora os objetos
$tokens = $null; $errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR 'notch2.ps1'), [ref]$tokens, [ref]$errors)
$fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Invoke-UiMessage' }, $true)
$uses = @($fn.Body.FindAll({ param($n) $n -is [Management.Automation.Language.VariableExpressionAst] -and $n.VariablePath.UserPath -eq 'eventArgs' }, $true))
Check 'Invoke-UiMessage: o eventArgs é usado em um lugar só' $uses.Count 1
$case = $fn.Body.FindAll({ param($n) $n -is [Management.Automation.Language.StringConstantExpressionAst] -and $n.Value -eq 'phoneSendFile' }, $true) | Select-Object -First 1
Check 'Invoke-UiMessage: esse uso está no case phoneSendFile' (($uses[0].Parent.Parent.Parent.Extent.Text -like '*Invoke-PhoneSendFile*') -or ($uses[0].Extent.StartOffset -gt $case.Extent.StartOffset -and $uses[0].Extent.StartOffset -lt ($case.Extent.EndOffset + 200))) $true
$handler = Select-String -Path (Join-Path $HOST_DIR 'notch2.ps1') -Pattern 'add_WebMessageReceived' -SimpleMatch | Select-Object -First 1
Check 'o tratador do WebView2 passa o evento' ($handler.Line -like '*Invoke-UiMessage $ev.WebMessageAsJson $ev*') $true

# 9. "Mandar arquivo...": caixa falsa
Reset-Out
Set-BridgeState @($DEVICE)
$picked = New-TestFile 'escolhido.txt'
$script:pickerCalls = 0; $script:pickerResult = $picked
$script:OUTBOX_PICKER = { $script:pickerCalls++; $script:pickerResult }
Invoke-PhoneSendPick
Check 'escolher: a caixa abriu uma vez e o arquivo foi mandado' @($script:pickerCalls, (Outbox-Files).Count, (Last-Message).out.state, (Last-Message).out.name) @(1, 1, 'waiting', 'escolhido.txt')
foreach ($f in @([IO.Directory]::GetFiles($OUTBOX_DIR))) { [IO.File]::Delete($f) }
Reset-Out
$script:pickerResult = $null
Invoke-PhoneSendPick
Check 'escolher e cancelar a caixa: nada acontece' @($script:pickerCalls, (Outbox-Files).Count, $script:ui.Count) @(2, 0, 0)
$script:pickerResult = $picked
Set-BridgeState @()
Invoke-PhoneSendPick
Check 'sem aparelho: a caixa nem abre, a interface recebe o motivo' @($script:pickerCalls, (Last-Message).out.reason) @(2, 'sem-aparelho')
Set-BridgeState @($DEVICE)
$script:outboxPicking = $true
Invoke-PhoneSendPick
$script:outboxPicking = $false
Check 'clique duplo com a caixa aberta: ignora' $script:pickerCalls 2
$script:gameOn = $true
Invoke-PhoneSendPick
$script:gameOn = $false
Check 'Modo Jogo: a caixa não abre' $script:pickerCalls 2
$script:pickerResult = $lnk
Reset-Out
Invoke-PhoneSendPick
Check 'caixa devolveu um atalho .lnk: recusado como link' "$($script:pickerCalls)/$((Last-Message).out.reason)" '3/link'

# 10. a sentinela do nome e do caminho nunca chega ao log do host
$log = Get-Content (Join-Path $DATA 'notch2.log') -Raw
Check 'log do host sem nome nem caminho de arquivo' ($log -match "$SEGREDO_PASTA|$SEGREDO_NOME|escolhido|terceiro|aparelhos\.json|id_ed25519") $false

Stop-PhoneTransfer
Remove-Item $DATA, $FAKE_SSH -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item (Split-Path $WORK) -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures -gt 0) { Write-Host "`n$($script:failures) falha(s)"; exit 1 }
Write-Host "`ntudo certo"
