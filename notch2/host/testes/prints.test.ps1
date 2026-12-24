# Teste do screenshots.cs e do screenshots.ps1 (Entradas › Print vira cartão: o vigia, parte 1): a pasta conhecida, o vigia por evento, a confirmação do arquivo
# (gravado aos poucos, criado e renomeado, apagado no meio, vazio, imagem quebrada, data antiga, cópia antiga, só na nuvem), a miniatura, 5 prints seguidos (chega o último),
# pasta que nasce depois, Modo Jogo e tela cheia, id desconhecido, as três ações (área de transferência, abrir e envio FALSOS) e a sentinela: nome e caminho nunca vão ao log nem à interface.
# Tudo numa pasta temporária com imagens geradas aqui; nunca lê a pasta de prints de verdade (só pergunta ao Windows qual é o caminho). Nada abre janela nem toca a área de transferência.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\prints.test.ps1   (Windows PowerShell 5.1)
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
Add-Type -AssemblyName WindowsBase, PresentationCore, PresentationFramework, System.Drawing

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]
$script:sentJson = New-Object System.Collections.Generic.List[string]
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg) }
$script:allJson = New-Object System.Collections.Generic.List[string]   # tudo o que foi para a interface, nunca zerado
function Send-ToUi($obj) { $json = ($obj | ConvertTo-Json -Compress -Depth 6); $script:sent.Add($obj); $script:sentJson.Add($json); $script:allJson.Add($json) }
function Test-Capability([string]$name) { $script:capOn }
$script:capOn = $true
$script:uiReady = $true; $script:gameOn = $false; $script:notchFsHidden = $false
$script:notchSettings = @{ cartaoPrint = $true }
$script:outboxItem = $null
$script:sendCalls = New-Object System.Collections.Generic.List[string]
function Send-OutboxPath([string]$path) {   # o de verdade fica no phone-transfer.ps1 (envios.test.ps1); aqui só o contrato: um pedido novo em 'waiting'
    $script:sendCalls.Add($path)
    if ($script:sendRefuse) { return }
    $script:outboxItem = @{ id = [guid]::NewGuid().ToString('N'); state = 'waiting'; name = 'x'; size = 1 }
}
$script:sendRefuse = $false
$DISP = [System.Windows.Threading.Dispatcher]::CurrentDispatcher
$win = [pscustomobject]@{ Dispatcher = $DISP }

$SEGREDO_PASTA = 'SEGREDO-PASTA'; $SEGREDO_NOME = 'SEGREDO-NOME'
$BASE = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ("notch-prints-$([guid]::NewGuid().ToString('N').Substring(0, 8))\$SEGREDO_PASTA"))).FullName
$FOLDER = Join-Path $BASE 'Screenshots'
$null = New-Item -ItemType Directory -Force -Path $FOLDER
$script:testFolder = $FOLDER

# o módulo compila o screenshots.cs sozinho (fora do notch2.ps1 não há $script:csBundled)
. (Join-Path $HOST_DIR 'screenshots.ps1')
$script:SHOT_FOLDER = { $script:testFolder }
$script:clipboard = New-Object System.Collections.Generic.List[string]
$script:clipboardFails = 0
$script:SHOT_CLIPBOARD = { param([string]$text) if ($script:clipboardFails -gt 0) { $script:clipboardFails--; throw 'área ocupada' }; $script:clipboard.Add($text) }
$script:opened = New-Object System.Collections.Generic.List[string]
$script:SHOT_OPEN = { param([string]$path) $script:opened.Add($path) }
Check 'o módulo compilou o screenshots.cs sem erro no log' @(@($script:logLines | Where-Object { $_ -like 'Print (compilar)*' }).Count, [bool]('Notch2.Screenshots.Watch' -as [type])) @(0, $true)

# ----- utilidades -----
function Pump([int]$ms) { $end = [DateTime]::UtcNow.AddMilliseconds($ms); do { [void]$DISP.Invoke([System.Windows.Threading.DispatcherPriority]::Background, [Action]{}); Start-Sleep -Milliseconds 20 } while ([DateTime]::UtcNow -lt $end) }
function PumpUntil([scriptblock]$cond, [int]$ms = 5000) { $end = [DateTime]::UtcNow.AddMilliseconds($ms); do { [void]$DISP.Invoke([System.Windows.Threading.DispatcherPriority]::Background, [Action]{}); if (& $cond) { return $true }; Start-Sleep -Milliseconds 20 } while ([DateTime]::UtcNow -lt $end); [bool](& $cond) }
function Shots { , @($script:sent | Where-Object { $_.type -eq 'screenshot' -and $null -ne $_.shot }) }
function Nulls { , @($script:sent | Where-Object { $_.type -eq 'screenshot' -and $null -eq $_.shot }) }
function Results { , @($script:sent | Where-Object { $_.type -eq 'screenshotResult' }) }
function Reset-Test { $script:sent.Clear(); $script:sentJson.Clear(); $script:clipboard.Clear(); $script:opened.Clear(); $script:sendCalls.Clear(); $script:clipboardFails = 0 }
function New-PngBytes([int]$w, [int]$h) {
    $bmp = New-Object System.Drawing.Bitmap $w, $h
    $g = [System.Drawing.Graphics]::FromImage($bmp); $g.Clear([System.Drawing.Color]::SteelBlue)
    $rnd = New-Object System.Random 7
    for ($i = 0; $i -lt 150; $i++) { $g.FillRectangle((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb($rnd.Next(256), $rnd.Next(256), $rnd.Next(256)))), $rnd.Next($w), $rnd.Next($h), $rnd.Next(5, 90), $rnd.Next(5, 90)) }
    $g.Dispose()
    $ms = New-Object IO.MemoryStream; $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
    , $ms.ToArray()
}
$PNG_BIG = New-PngBytes 1200 700
function Put-Png([string]$name, [byte[]]$bytes = $PNG_BIG) { $p = Join-Path $script:testFolder $name; [IO.File]::WriteAllBytes($p, $bytes); $p }
function Last-Entry { if ($script:shotRecent.Count) { $script:shotRecent[$script:shotRecent.Count - 1] } else { $null } }
function Decode-Thumb([string]$thumb) {
    $b64 = $thumb.Substring('data:image/jpeg;base64,'.Length)
    $ms = New-Object IO.MemoryStream (, [Convert]::FromBase64String($b64))
    $img = [System.Drawing.Image]::FromStream($ms)
    $r = @($img.Width, $img.Height, ($img.RawFormat.Guid -eq [System.Drawing.Imaging.ImageFormat]::Jpeg.Guid))
    $img.Dispose(); $ms.Dispose(); $r
}

# ---------- 1. A pasta conhecida ----------
$known = [Notch2.Screenshots.Folder]::Path()
Check 'Folder.Path: devolve um caminho local do Windows (mesmo sem a pasta existir) e nunca cria nada' @([bool]$known, ([string]$known).StartsWith('\\')) @($true, $false)
$capsText = Get-Content (Join-Path $HOST_DIR 'capabilities.ps1') -Raw
Check 'o detector da capacidade "screenshots" existe e olha o tipo e a pasta local' @(($capsText -match "screenshots\s+= \{ \[bool\]\('Notch2\.Screenshots\.Watch' -as \[type\]\)"), ($capsText -match 'Notch2\.Screenshots\.Folder\]::Path\(\)')) @($true, $true)

# ---------- 2. Sem vigia nada acontece; com ajuste desligado, jogo e tela cheia o vigia é solto ----------
Sync-Screenshots
Check 'Sync com tudo liberado: o vigia sobe na pasta' @([bool]$script:shotWatch, $script:shotWatch.Watching, ($script:logLines -contains 'Print: vigia ligado')) @($true, $true, $true)
$first = $script:shotWatch
Sync-Screenshots
Check 'Sync de novo na mesma pasta não troca o vigia' ([object]::ReferenceEquals($first, $script:shotWatch)) $true

# ---------- 3. Um print gravado de uma vez ----------
Reset-Test
$p1 = Put-Png "Captura de tela $SEGREDO_NOME 1.png"
Check 'print novo vira um cartão' (PumpUntil { (Shots).Count -ge 1 }) $true
$shot = (Shots)[0].shot
Check 'o cartão traz id (16 hex), w, h, bytes e thumb; e só isso' @(($shot.id -cmatch '^[0-9a-f]{16}$'), $shot.w, $shot.h, ($shot.bytes -eq $PNG_BIG.Length), (($shot.Keys | Sort-Object) -join '+')) @($true, 1200, 700, $true, 'at+bytes+h+id+thumb+w')
Check 'a miniatura é um JPEG de 192x120 no máximo, com a proporção do print (192x112)' @((Decode-Thumb $shot.thumb)) @(192, 112, $true)
Check 'a miniatura vem em data:image/jpeg;base64 e é pequena' @($shot.thumb.StartsWith('data:image/jpeg;base64,'), ($shot.thumb.Length -lt 40000)) @($true, $true)
Check 'um print só dá um cartão (e um registro no log, sem nome)' @((Shots).Count, @($script:logLines | Where-Object { $_ -eq 'Print: cartão' }).Count) @(1, 1)
Check 'sem nome e sem caminho na mensagem' @((($script:sentJson -join '') -match 'SEGREDO|Captura|Screenshots|:/')) @($false)

# ---------- 4. O mesmo caminho não repete em 10 s ----------
Reset-Test
Remove-Item $p1 -Force
Check 'apagar o print do cartão tira o cartão (shot null)' (PumpUntil { (Nulls).Count -ge 1 }) $true
Reset-Test
$null = Put-Png "Captura de tela $SEGREDO_NOME 1.png"   # o mesmo nome de novo, dentro de 10 s
Pump 1500
Check 'o mesmo caminho de novo em menos de 10 s é ignorado' (Shots).Count 0

# ---------- 5. Gravado aos poucos: o arquivo aberto por quem grava não vira cartão até fechar ----------
Reset-Test
$p2 = Join-Path $FOLDER "lento $SEGREDO_NOME.png"
$fs = [IO.File]::Open($p2, [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::None)
$half = [int]($PNG_BIG.Length / 2)
$fs.Write($PNG_BIG, 0, $half); $fs.Flush()
Pump 600
Check 'arquivo ainda aberto para gravar: sem cartão' (Shots).Count 0
$fs.Write($PNG_BIG, $half, $PNG_BIG.Length - $half); $fs.Dispose()
Check 'fechou: o cartão aparece' (PumpUntil { (Shots).Count -ge 1 }) $true
Check 'e traz o tamanho inteiro' (Shots)[0].shot.bytes $PNG_BIG.Length

# ---------- 6. Criado como .tmp e renomeado ----------
Reset-Test
$tmp = Join-Path $FOLDER "gravando $SEGREDO_NOME.tmp"
[IO.File]::WriteAllBytes($tmp, $PNG_BIG)
Pump 500
Check '.tmp não vira cartão' (Shots).Count 0
Move-Item $tmp (Join-Path $FOLDER "renomeado $SEGREDO_NOME.png")
Check 'renomeado para .png: um cartão' (PumpUntil { (Shots).Count -ge 1 }) $true
Check 'e um só' (Shots).Count 1
Reset-Test
Move-Item (Join-Path $FOLDER "renomeado $SEGREDO_NOME.png") (Join-Path $FOLDER "renomeado $SEGREDO_NOME.txt")
Check 'o .png do cartão renomeado para outra coisa: o cartão some' (PumpUntil { (Nulls).Count -ge 1 }) $true
Remove-Item (Join-Path $FOLDER "renomeado $SEGREDO_NOME.txt") -Force

# ---------- 7. Apagado no meio da confirmação ----------
Reset-Test
$p3 = Join-Path $FOLDER "efemero $SEGREDO_NOME.png"
$fs = [IO.File]::Open($p3, [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::None)
$fs.Write($PNG_BIG, 0, 100); $fs.Flush()
Pump 300
$fs.Dispose(); Remove-Item $p3 -Force
Pump 1200
Check 'sumiu no meio: desiste calado, sem cartão' @((Shots).Count, @($script:logLines | Where-Object { $_ -like 'Print: falhou*' }).Count) @(0, 0)

# ---------- 8. Vazio, quebrado, antigo, grande, só na nuvem (Confirm direto onde o vigia esperaria 3 s) ----------
Reset-Test
$AUX = (New-Item -ItemType Directory -Force -Path (Join-Path $BASE 'aux')).FullName   # fora da pasta vigiada: aqui os arquivos não geram evento
$pEmpty = Join-Path $AUX "vazio $SEGREDO_NOME.png"; [IO.File]::WriteAllBytes($pEmpty, [byte[]]@())
$t0 = [DateTime]::UtcNow
$r = [Notch2.Screenshots.Watch]::Confirm($pEmpty)
Check 'arquivo vazio: desiste depois de ~3 s de tentativas' @(($null -eq $r), (([DateTime]::UtcNow - $t0).TotalSeconds -ge 2.5)) @($true, $true)
$pBad = Join-Path $AUX "quebrado $SEGREDO_NOME.png"; [IO.File]::WriteAllBytes($pBad, [byte[]](1..4000 | ForEach-Object { $_ % 251 }))
Check 'imagem quebrada (bytes que não são PNG): sem cartão' ($null -eq [Notch2.Screenshots.Watch]::Confirm($pBad)) $true
$pTrunc = Join-Path $AUX "cortado $SEGREDO_NOME.png"; [IO.File]::WriteAllBytes($pTrunc, [byte[]]($PNG_BIG[0..([int]($PNG_BIG.Length / 3))]))
Check 'PNG cortado no meio: sem cartão' ($null -eq [Notch2.Screenshots.Watch]::Confirm($pTrunc)) $true
$pOld = Join-Path $AUX "antigo $SEGREDO_NOME.png"; [IO.File]::WriteAllBytes($pOld, $PNG_BIG)
(Get-Item $pOld).CreationTimeUtc = [DateTime]::UtcNow.AddMinutes(-2); (Get-Item $pOld).LastWriteTimeUtc = [DateTime]::UtcNow.AddMinutes(-2)
Check 'criado há 2 min: sem cartão (e rápido, sem tentar de novo)' @(($null -eq [Notch2.Screenshots.Watch]::Confirm($pOld))) @($true)
$pOld2 = Join-Path $AUX "antigo2 $SEGREDO_NOME.png"; [IO.File]::WriteAllBytes($pOld2, $PNG_BIG)
(Get-Item $pOld2).LastWriteTimeUtc = [DateTime]::UtcNow.AddMinutes(-2)
Check 'criado agora mas gravado há 2 min (cópia): sem cartão' ($null -eq [Notch2.Screenshots.Watch]::Confirm($pOld2)) $true
$pNew = Join-Path $AUX "novo $SEGREDO_NOME.png"; [IO.File]::WriteAllBytes($pNew, $PNG_BIG)
Check 'e um print de agora passa pelo mesmo Confirm' (($null -ne [Notch2.Screenshots.Watch]::Confirm($pNew))) $true
Check 'caminho que não existe: sem cartão' ($null -eq [Notch2.Screenshots.Watch]::Confirm((Join-Path $AUX 'nao-existe.png'))) $true
$pHuge = Join-Path $AUX "grande $SEGREDO_NOME.png"
$fsHuge = [IO.File]::Open($pHuge, [IO.FileMode]::Create); $fsHuge.SetLength(51MB); $fsHuge.Dispose()
Check 'maior que 50 MB: sem cartão' ($null -eq [Notch2.Screenshots.Watch]::Confirm($pHuge)) $true
# atributos "só na nuvem": FILE_ATTRIBUTE_OFFLINE (0x1000) é gravável em arquivo normal
$pCloud = Join-Path $AUX "nuvem $SEGREDO_NOME.png"; [IO.File]::WriteAllBytes($pCloud, $PNG_BIG)
[IO.File]::SetAttributes($pCloud, ([IO.File]::GetAttributes($pCloud) -bor [IO.FileAttributes]::Offline))
Check 'marcado só na nuvem (offline): sem cartão, é print de outro PC' ($null -eq [Notch2.Screenshots.Watch]::Confirm($pCloud)) $true
[IO.File]::SetAttributes($pCloud, [IO.FileAttributes]::Normal)
foreach ($f in $pEmpty, $pBad, $pTrunc, $pOld, $pOld2, $pNew, $pHuge, $pCloud) { Remove-Item $f -Force -ErrorAction SilentlyContinue }

# ---------- 9. Cópia antiga e lote passam direto pelo vigia ----------
Reset-Test
$srcOld = Join-Path $BASE "origem $SEGREDO_NOME.png"; [IO.File]::WriteAllBytes($srcOld, $PNG_BIG)
(Get-Item $srcOld).LastWriteTimeUtc = [DateTime]::UtcNow.AddHours(-3)
Copy-Item $srcOld (Join-Path $FOLDER "copiado $SEGREDO_NOME.png")
Pump 1200
Check 'cópia de um arquivo antigo para a pasta: sem cartão' @((Shots).Count, $(if ((Shots).Count) { Split-Path $script:shotRecent[$script:shotRecent.Count - 1].path -Leaf } else { '-' })) @(0, '-')
Remove-Item (Join-Path $FOLDER "copiado $SEGREDO_NOME.png") -Force
Pump 600

# ---------- 10. Cinco seguidos: chega o último ----------
Reset-Test
$names = 1..5 | ForEach-Object { "seguido $SEGREDO_NOME $_.png" }
foreach ($n in $names) { $null = Put-Png $n }
Check 'cinco prints seguidos: o cartão do último chega' (PumpUntil { (Shots).Count -ge 1 -and [string](Split-Path (Last-Entry).path -Leaf) -eq $names[4] }) $true
Pump 800
$lastShown = $script:shotShownId
Check 'depois do último não chega mais nenhum, e o cartão em tela é o do último' @((Split-Path (Last-Entry).path -Leaf), (Last-Entry).id, ((Shots)[-1].shot.id)) @($names[4], $lastShown, $lastShown)
Check 'chegou no máximo um cartão por print (a vaga é uma só)' ((Shots).Count -le 5) $true
Check 'a memória guarda no máximo 3 prints' ($script:shotRecent.Count -le 3) $true
foreach ($n in $names) { Remove-Item (Join-Path $FOLDER $n) -Force -ErrorAction SilentlyContinue }
Pump 400

# ---------- 11. Ações: copiar caminho, abrir e mandar ao celular ----------
Reset-Test
$script:shotRecent.Clear(); $script:shotShownId = $null
$pSp = Put-Png "com espaco $SEGREDO_NOME.png"
Check 'print com espaço no nome vira cartão' (PumpUntil { (Shots).Count -ge 1 }) $true
$id = (Shots)[-1].shot.id
Invoke-ScreenshotAction ([pscustomobject]@{ type = 'screenshotAct'; id = $id; action = 'copyPath' })
Check 'copyPath: o caminho vai entre aspas (tem espaço)' @($script:clipboard.Count, $script:clipboard[0]) @(1, ('"' + $pSp + '"'))
Check 'copyPath: o resultado volta ok' @((Results)[-1].id, (Results)[-1].action, (Results)[-1].ok) @($id, 'copyPath', $true)
Check 'copyPath: o log só diz o texto fixo' (@($script:logLines | Where-Object { $_ -eq 'Print: caminho copiado' }).Count) 1
Reset-Test
$script:clipboardFails = 2
Invoke-ScreenshotAction ([pscustomobject]@{ id = $id; action = 'copyPath' })
Check 'copyPath: área de transferência ocupada duas vezes, na terceira passa' @($script:clipboard.Count, (Results)[-1].ok) @(1, $true)
Reset-Test
$script:clipboardFails = 5
Invoke-ScreenshotAction ([pscustomobject]@{ id = $id; action = 'copyPath' })
Check 'copyPath: ocupada nas 3 tentativas: ok falso' @($script:clipboard.Count, (Results)[-1].ok) @(0, $false)
Reset-Test
Invoke-ScreenshotAction ([pscustomobject]@{ id = $id; action = 'open' })
Check 'open: abre o arquivo pelo Windows (falso aqui) e responde ok' @($script:opened.Count, $script:opened[0], (Results)[-1].ok) @(1, $pSp, $true)
Reset-Test
Invoke-ScreenshotAction ([pscustomobject]@{ id = $id; action = 'send' })
Check 'send: chama o envio ao celular com o caminho e responde ok' @($script:sendCalls.Count, $script:sendCalls[0], (Results)[-1].ok) @(1, $pSp, $true)
Reset-Test
$script:sendRefuse = $true
Invoke-ScreenshotAction ([pscustomobject]@{ id = $id; action = 'send' })
Check 'send recusado (ocupado, sem aparelho...): ok falso' (Results)[-1].ok $false
$script:sendRefuse = $false
# id e ação inválidos ou desconhecidos
Reset-Test
Invoke-ScreenshotAction ([pscustomobject]@{ id = 'ffffffffffffffff'; action = 'open' })
Check 'id bem formado mas desconhecido: nada é aberto e o resultado é ok falso' @($script:opened.Count, (Results).Count, (Results)[-1].ok) @(0, 1, $false)
Reset-Test
foreach ($bad in @($null, '', 'abc', '../../x', 'FFFFFFFFFFFFFFFF', ('a' * 17), "$id`n")) { Invoke-ScreenshotAction ([pscustomobject]@{ id = $bad; action = 'open' }) }
Invoke-ScreenshotAction ([pscustomobject]@{ id = $id; action = 'delete' })
Invoke-ScreenshotAction ([pscustomobject]@{ id = $id; action = $null })
Invoke-ScreenshotAction $null
Check 'id mal formado ou ação desconhecida: ignora calado (sem resultado, sem abrir)' @((Results).Count, $script:opened.Count, $script:clipboard.Count) @(0, 0, 0)
# extensão trocada por baixo (o arquivo existe, mas já não é imagem): não abre
$ent = Find-ShotById $id; $realPath = $ent.path
$ent.path = Join-Path $AUX 'script.bat'; [IO.File]::WriteAllText($ent.path, 'echo oi')
Reset-Test
Invoke-ScreenshotAction ([pscustomobject]@{ id = $id; action = 'open' })
Check 'a extensão é conferida de novo: .bat nunca abre' @($script:opened.Count, (Results)[-1].ok) @(0, $false)
$ent.path = $realPath
# arquivo que sumiu entre o cartão e o clique
Reset-Test
Remove-Item $pSp -Force
Invoke-ScreenshotAction ([pscustomobject]@{ id = $id; action = 'open' })
Check 'arquivo apagado antes do clique: não abre, resultado ok falso' @($script:opened.Count, (Results)[-1].ok) @(0, $false)
# print sem espaço: sem aspas
Check 'o texto do caminho só leva aspas quando há espaço' @((Get-ShotPathText 'C:\a\b.png'), (Get-ShotPathText 'C:\a b\c.png')) @('C:\a\b.png', '"C:\a b\c.png"')

# ---------- 12. A memória: 3 prints e 10 min ----------
$script:shotRecent.Clear()
$clock = [DateTime]::new(2026, 12, 24, 12, 0, 0, [DateTimeKind]::Utc)
$script:SHOT_CLOCK = { $clock }
foreach ($i in 1..5) { $script:shotRecent.Add(@{ id = ('{0:x16}' -f $i); path = "C:\x\$i.png"; at = $clock }) }
Update-ShotRecent
Check 'a memória guarda só os 3 últimos' @($script:shotRecent.Count, $script:shotRecent[0].id) @(3, '0000000000000003')
$clock = $clock.AddMinutes(11)
Check 'passou de 10 min: o id é esquecido' ($null -eq (Find-ShotById '0000000000000005')) $true
$script:SHOT_CLOCK = { [DateTime]::UtcNow }
$script:shotRecent.Clear()

# ---------- 13. Modo Jogo, tela cheia, ajuste desligado e interface fora ----------
Reset-Test
$script:testFolder = $FOLDER
Sync-Screenshots -Force
Check 'vigia de pé de novo na pasta' @($script:shotWatch.Watching) @($true)
$script:gameOn = $true
Sync-Screenshots
Check 'Modo Jogo: o vigia é solto' @(($null -eq $script:shotWatch), ($script:logLines -contains 'Print: vigia solto'), (Get-ScreenshotsPause)) @($true, $true, 'game')
$null = Put-Png "no jogo $SEGREDO_NOME.png"
Pump 1500
Check 'print em jogo: nada é decodificado nem aparece' @((Shots).Count, $script:shotRecent.Count) @(0, 0)
$script:gameOn = $false
Sync-Screenshots
Pump 800
Check 'jogo acabou: o vigia volta' @($null -ne $script:shotWatch) @($true)
Reset-Test
Check 'e o print de dentro do jogo não aparece depois (ninguém lê a pasta de volta)' (Shots).Count 0
$script:notchFsHidden = $true
Sync-Screenshots
Check 'tela cheia na tela do notch: solto' @(($null -eq $script:shotWatch), (Get-ScreenshotsPause)) @($true, 'fullscreen')
$script:notchFsHidden = $false
$script:notchSettings = @{ cartaoPrint = $false }
Sync-Screenshots
Check 'ajuste desligado: solto' @(($null -eq $script:shotWatch), (Get-ScreenshotsPause)) @($true, 'off')
$script:notchSettings = @{}
Check 'sem a chave no ajuste vale ligado' (Test-ScreenshotsEnabled) $true
$script:notchSettings = @{ cartaoPrint = 'sim' }
Check 'valor que não é booleano vale ligado' (Test-ScreenshotsEnabled) $true
$script:notchSettings = @{ cartaoPrint = $true }
$script:uiReady = $false
Sync-Screenshots
Check 'interface não pronta: solto' @(($null -eq $script:shotWatch), (Get-ScreenshotsPause)) @($true, 'noUi')
$script:uiReady = $true
$script:capOn = $false
Sync-Screenshots
Check 'sem a capacidade: solto' @(($null -eq $script:shotWatch), (Get-ScreenshotsPause)) @($true, 'noCapability')
$script:capOn = $true
Sync-Screenshots
Check 'tudo liberado: de pé' @(($null -ne $script:shotWatch), ($null -eq (Get-ScreenshotsPause))) @($true, $true)

# ---------- 14. Soltar com o cartão na tela manda shot null; um print que chega com o jogo ligado é ignorado ----------
Reset-Test
$null = Put-Png "cartao $SEGREDO_NOME.png"
Check 'cartão na tela' (PumpUntil { (Shots).Count -ge 1 }) $true
$shownBefore = $script:shotShownId
Reset-Test
$script:gameOn = $true
Sync-Screenshots
Check 'jogo ligou com o cartão aberto: o cartão some (shot null) e a memória esvazia' @((Nulls).Count, $script:shotRecent.Count, ($null -eq $script:shotShownId), [bool]$shownBefore) @(1, 0, $true, $true)
Reset-Test
Receive-Screenshot ([pscustomobject]@{ Path = 'C:\x\a.png'; AtMs = 1; W = 1; H = 1; Bytes = 1; Thumb = 'data:image/jpeg;base64,AA==' })
Check 'print que chega do vigia depois de o jogo ligar é ignorado' @((Shots).Count, $script:shotRecent.Count) @(0, 0)
$script:gameOn = $false
Sync-Screenshots

# ---------- 15. Pasta que nasce depois ----------
Stop-Screenshots
Reset-Test
$late = Join-Path $BASE 'nasce\Screenshots'
$null = New-Item -ItemType Directory -Force -Path (Split-Path $late -Parent)
$script:testFolder = $late
Sync-Screenshots -Force
Check 'pasta ausente: o vigia espera na pasta-mãe e a pasta não é criada' @($script:shotWatch.Watching, (Test-Path $late), ($script:logLines -contains 'Print: vigia espera a pasta')) @($false, $false, $true)
$null = New-Item -ItemType Directory -Force -Path $late
Check 'a pasta nasceu: o vigia passa a vigiar a pasta' (PumpUntil { $script:shotWatch -and $script:shotWatch.Watching }) $true
$null = Put-Png "tarde $SEGREDO_NOME.png"
Check 'e o primeiro print dela vira cartão' (PumpUntil { (Shots).Count -ge 1 }) $true
Remove-Item $late -Recurse -Force
Check 'pasta apagada com o vigia de pé: vigia refeito esperando a pasta-mãe, sem erro' (PumpUntil { $script:shotWatch -and -not $script:shotWatch.Watching } 4000) $true
$script:testFolder = (Join-Path $BASE 'sem-mae\Screenshots')
Sync-Screenshots -Force
Check 'sem a pasta e sem a mãe: sem vigia, sem erro, log sem caminho' @(($null -eq $script:shotWatch), @($script:logLines | Where-Object { $_ -like 'Print: falhou*' }).Count) @($true, 0)
$script:testFolder = $FOLDER
$script:SHOT_FOLDER = { $null }
Sync-Screenshots -Force
Check 'sem pasta local (rede ou sem valor): sem vigia, uma linha fixa no log' @(($null -eq $script:shotWatch), @($script:logLines | Where-Object { $_ -eq 'Print: sem pasta de prints local' }).Count) @($true, 1)
$script:SHOT_FOLDER = { $script:testFolder }

# ---------- 16. Fechar ----------
Sync-Screenshots -Force
Stop-Screenshots
Check 'Stop-Screenshots solta o vigia e esvazia a memória' @(($null -eq $script:shotWatch), $script:shotRecent.Count) @($true, 0)

# ---------- 17. Sentinela: nome e caminho nunca no log nem na interface; espelho do celular fora ----------
$allLog = $script:logLines -join "`n"
Check 'o log não tem nome nem pasta do print' @(($allLog -match 'SEGREDO'), ($allLog -match [regex]::Escape($BASE)), ($allLog -match 'Captura')) @($false, $false, $false)
Check 'o log só tem as linhas fixas do módulo' @(@($script:logLines | Where-Object { $_ -notmatch '^Print: (cartão|caminho copiado|aberto|enviado ao celular|vigia ligado|vigia solto|vigia espera a pasta|sem pasta de prints local|falhou \w+)$' -and $_ -notlike 'Print (compilar)*' }).Count) @(0)
$allUi = $script:allJson -join "`n"
Check 'nada que foi para a interface tem nome nem pasta' @(($allUi -match 'SEGREDO'), ($allUi -match [regex]::Escape(($BASE -replace '\\', '\\\\'))), ($allUi -match 'Captura')) @($false, $false, $false)
Check 'a interface recebeu cartões de verdade (a sentinela olhou algo)' ($script:allJson.Count -gt 10) $true
$mirror = Get-Content (Join-Path $HOST_DIR 'phone-mirror.ps1') -Raw
Check 'o espelho do celular não repassa screenshot nem screenshotResult' @(($mirror -match 'screenshot')) @($false)

# ---------- 18. O host não mexe no sistema por aqui ----------
$ps = Get-Content (Join-Path $HOST_DIR 'screenshots.ps1') -Raw
$cs = Get-Content (Join-Path $HOST_DIR 'screenshots.cs') -Raw
Check 'só vigia por evento: sem timer, sem listar a pasta e sem criar pasta' @(($ps -match 'DispatcherTimer|Start-Sleep -Seconds'), ($cs -match 'GetFiles|EnumerateFiles|CreateDirectory'), ($ps -match 'CreateDirectory|New-Item')) @($false, $false, $false)
Check 'o cs não escreve em log nem console' @(($cs -match 'Console\.|Debug\.|Trace\.')) @($false)

Remove-Item (Split-Path $BASE -Parent) -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures -gt 0) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`ntudo ok"
exit 0
