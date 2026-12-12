# Teste do phone-inbox.ps1 (Celular › Mandar link e arquivo): nome final e colisões, programas e scripts guardados sem abrir (foto.jpg.exe, sem extensão),
# marca da internet (Zone.Identifier), mover na mesma unidade, cópia em segundo plano, link conferido de novo, cartão, órfãos e log sem nome nem endereço.
# Sem ponte, sem rede, sem janela: o $DATA e o "Downloads" são pastas temporárias.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\recebidos.test.ps1   (Windows PowerShell 5.1)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
Add-Type -AssemblyName WindowsBase, PresentationCore, PresentationFramework
$TEMP = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ("notch-recebidos-teste-" + [guid]::NewGuid().ToString('N').Substring(0, 8)))).FullName
$DATA = Join-Path $TEMP 'dados'
$DOWNLOADS = Join-Path $TEMP 'Downloads'
$ROOT = Split-Path $HOST_DIR -Parent
$win = $null
$script:uiReady = $true
$script:gameOn = $false
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[string]
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg) }
function Test-Capability([string]$name) { $true }
function Find-NodeExe { 'node' }
function Send-ToUi($obj) { $script:sent.Add(($obj | ConvertTo-Json -Compress -Depth 5)) }
$script:core = $null
$script:notchSettings = @{ celular = @{ ligado = $true } }
. (Join-Path $HOST_DIR 'phone.ps1')
. (Join-Path $HOST_DIR 'phone-inbox.ps1')
$null = New-Item -ItemType Directory -Force -Path $PHONE_DIR, $INBOX_DIR, $DOWNLOADS
$script:inboxDownloadsOverride = $DOWNLOADS
$script:inboxOn = $true
Check 'compilou o C# (Notch2.PhoneInbox.Files)' ([bool]('Notch2.PhoneInbox.Files' -as [type])) $true

# ---------- nome final ----------
Check 'nome: comum fica' (Get-InboxSafeName 'foto.jpg') 'foto.jpg'
Check 'nome: tira <>:"/\|?*' (Get-InboxSafeName 'a<b>:c"d/e\f|g?h*i.jpg') 'abcdefghi.jpg'
Check 'nome: travessia ..\ vira nome simples' (Get-InboxSafeName '..\..\x.txt') '....x.txt'
Check 'nome: C: não vira unidade' (Get-InboxSafeName 'C:\Windows\x.txt') 'CWindowsx.txt'
Check 'nome: controle sai' (Get-InboxSafeName ("a`tb`nc.txt")) 'abc.txt'
Check 'nome: ponto e espaço no fim saem' (Get-InboxSafeName 'foto.jpg. . ') 'foto.jpg'
Check 'nome: só pontos = arquivo' (Get-InboxSafeName '...') 'arquivo'
Check 'nome: vazio = arquivo' (Get-InboxSafeName '') 'arquivo'
Check 'nome: CON.txt' (Get-InboxSafeName 'CON.txt') '_CON.txt'
Check 'nome: nul sem extensão' (Get-InboxSafeName 'nul') '_nul'
Check 'nome: COM3.tar.gz' (Get-InboxSafeName 'com3.tar.gz') '_com3.tar.gz'
Check 'nome: CONSOLE não é reservado' (Get-InboxSafeName 'console.txt') 'console.txt'
$long = (Get-InboxSafeName (('a' * 300) + '.mp4'))
Check 'nome: até 120 mantendo a extensão' @($long.Length, $long.EndsWith('.mp4')) @(120, $true)
Check 'nome: acento fica' (Get-InboxSafeName 'relatório ação.pdf') 'relatório ação.pdf'

# ---------- perigosos ----------
foreach ($n in @('setup.exe', 'foto.jpg.exe', 'a.BAT', 'x.ps1', 'x.lnk', 'x.msi', 'x.apk.jar', 'semextensao', 'x.', '.hta', 'a.settingcontent-ms', 'a.py')) { Check "perigoso: $n" (Test-InboxRisky (Get-InboxSafeName $n)) $true }
foreach ($n in @('foto.jpg', 'video.mp4', 'doc.pdf', 'a.exe.txt', 'musica.mp3', 'x.apk', 'x.zip')) { Check "comum: $n" (Test-InboxRisky (Get-InboxSafeName $n)) $false }

# ---------- colisões ----------
Check 'colisão: primeiro livre' (Split-Path (Get-InboxFreePath $DOWNLOADS 'a.jpg') -Leaf) 'a.jpg'
[IO.File]::WriteAllText((Join-Path $DOWNLOADS 'a.jpg'), 'x')
Check 'colisão: (2)' (Split-Path (Get-InboxFreePath $DOWNLOADS 'a.jpg') -Leaf) 'a (2).jpg'
[IO.File]::WriteAllText((Join-Path $DOWNLOADS 'a (2).jpg'), 'x')
Check 'colisão: (3)' (Split-Path (Get-InboxFreePath $DOWNLOADS 'a.jpg') -Leaf) 'a (3).jpg'
Remove-Item (Join-Path $DOWNLOADS 'a*.jpg')

# ---------- link ----------
Check 'link: https vale' (ConvertTo-InboxLink 'https://www.youtube.com/watch?v=1').host 'www.youtube.com'
foreach ($ruim in @('javascript:alert(1)', 'file:///C:/x.exe', 'ms-settings:display', 'http://user:pass@exemplo.com/', ('https://a.com/' + [char]1), 'https://a b.com', 'ftp://a.com/x', 'texto', ('https://a.com/' + ('b' * 2040)))) { Check "link recusado: $($ruim.Substring(0, [Math]::Min(25, $ruim.Length)))" ($null -eq (ConvertTo-InboxLink $ruim)) $true }

function New-Request([string]$id, $obj) { [IO.File]::WriteAllText((Join-Path $INBOX_DIR "$id.json"), ($obj | ConvertTo-Json -Compress)) }
$id1 = 'aaaaaaaaaaaaaaaa'
New-Request $id1 @{ v = 1; kind = 'link'; id = $id1; url = 'https://exemplo.com/SEGREDO-LINK?q=1'; device = 'x' }
Invoke-InboxPass
$msg = $script:sent[$script:sent.Count - 1] | ConvertFrom-Json
Check 'link: vira item asking com domínio e endereço' @($msg.type, $msg.items[0].kind, $msg.items[0].state, $msg.items[0].host, $msg.items[0].url) @('phoneInbox', 'link', 'asking', 'exemplo.com', 'https://exemplo.com/SEGREDO-LINK?q=1')
Check 'link: o .json foi apagado' ([IO.File]::Exists((Join-Path $INBOX_DIR "$id1.json"))) $false
Invoke-PhoneInboxAction @{ type = 'phoneInboxAct'; id = $id1; action = 'dismiss' }
$msg = $script:sent[$script:sent.Count - 1] | ConvertFrom-Json
Check 'link: ignorar' $msg.items[0].state 'dismissed'
Invoke-PhoneInboxAction @{ type = 'phoneInboxAct'; id = $id1; action = 'open' }
Check 'link: depois de ignorado, abrir não faz nada' (($script:sent[$script:sent.Count - 1] | ConvertFrom-Json).items[0].state) 'dismissed'
$id2 = 'bbbbbbbbbbbbbbbb'
New-Request $id2 @{ v = 1; kind = 'link'; id = $id2; url = 'javascript:alert(1)'; device = 'x' }
$before = $script:sent.Count
Invoke-InboxPass
Check 'link ruim: nada vai à interface' $script:sent.Count $before
$script:gameOn = $true
$id3 = 'cccccccccccccccc'
New-Request $id3 @{ v = 1; kind = 'link'; id = $id3; url = 'https://a.com/'; device = 'x' }
Invoke-InboxPass
Check 'jogo: link ignorado' $script:sent.Count $before
$script:gameOn = $false

# ---------- arquivo ----------
function New-Upload([string]$id, [string]$name, [byte[]]$bytes, [int64]$declared = -1) {
    [IO.File]::WriteAllBytes((Join-Path $INBOX_DIR "$id.part"), $bytes)
    $size = $(if ($declared -ge 0) { $declared } else { $bytes.Length })
    New-Request $id @{ v = 1; kind = 'file'; id = $id; name = $name; size = $size; device = 'x' }
}
function Get-Res([string]$id) { $f = Join-Path $INBOX_DIR "$id.res"; if ([IO.File]::Exists($f)) { [IO.File]::ReadAllText($f) | ConvertFrom-Json } else { $null } }
$pastaFinal = Join-Path $DOWNLOADS 'Do celular'
$f1 = 'd1d1d1d1d1d1d1d1'
New-Upload $f1 'foto SEGREDO-NOME.jpg' ([Text.Encoding]::UTF8.GetBytes('imagem'))
Invoke-InboxPass
$res = Get-Res $f1
Check 'arquivo: resposta saved, não risky' @($res.saved, $res.risky) @($true, $false)
$final = Join-Path $pastaFinal 'foto SEGREDO-NOME.jpg'
Check 'arquivo: foi para Downloads\Do celular' ([IO.File]::ReadAllText($final)) 'imagem'
Check 'arquivo: o .part sumiu' ([IO.File]::Exists((Join-Path $INBOX_DIR "$f1.part"))) $false
$zone = Get-Content -LiteralPath $final -Stream Zone.Identifier -Raw
Check 'arquivo: Zone.Identifier ZoneId=3' ($zone -match 'ZoneId=3') $true
Check 'arquivo: Zone.Identifier HostUrl' ($zone -match 'HostUrl=about:internet') $true
$msg = $script:sent[$script:sent.Count - 1] | ConvertFrom-Json
$item = @($msg.items | Where-Object { $_.id -eq $f1 })[0]
Check 'arquivo: item saved com nome e tamanho' @($item.state, $item.name, $item.size, $item.risky) @('saved', 'foto SEGREDO-NOME.jpg', 6, $false)

# o mesmo nome de novo = (2)
$f2 = 'e2e2e2e2e2e2e2e2'
New-Upload $f2 'foto SEGREDO-NOME.jpg' ([Text.Encoding]::UTF8.GetBytes('outra'))
Invoke-InboxPass
Check 'arquivo: nome repetido vira (2)' ([IO.File]::ReadAllText((Join-Path $pastaFinal 'foto SEGREDO-NOME (2).jpg'))) 'outra'

# perigosos: guardados, marcados, com risky e sem abrir
foreach ($pair in @(@('f3f3f3f3f3f3f3f3', 'foto.jpg.exe'), @('f4f4f4f4f4f4f4f4', 'script.bat'), @('f5f5f5f5f5f5f5f5', 'semextensao'))) {
    New-Upload $pair[0] $pair[1] ([byte[]](1, 2, 3))
    Invoke-InboxPass
    $r = Get-Res $pair[0]
    Check "perigoso guardado: $($pair[1])" @($r.saved, $r.risky) @($true, $true)
    $p = Join-Path $pastaFinal $pair[1]
    Check "perigoso com marca da internet: $($pair[1])" ((Get-Content -LiteralPath $p -Stream Zone.Identifier -Raw) -match 'ZoneId=3') $true
}
$before = $script:sent.Count
Invoke-PhoneInboxAction @{ type = 'phoneInboxAct'; id = 'f3f3f3f3f3f3f3f3'; action = 'open' }
Check 'perigoso: abrir é recusado (nada muda)' $script:sent.Count ($before + 0)

# travessia no nome: fica dentro da pasta
$f6 = 'a6a6a6a6a6a6a6a6'
New-Upload $f6 '..\..\fora.txt' ([byte[]](1))
Invoke-InboxPass
Check 'travessia: gravou dentro de Do celular' ([IO.File]::Exists((Join-Path $pastaFinal '....fora.txt'))) $true
Check 'travessia: nada fora' ([IO.File]::Exists((Join-Path $TEMP 'fora.txt'))) $false

# recusas: tamanho diferente, sem .part, grande, espaço, jogo
$f7 = 'a7a7a7a7a7a7a7a7'
New-Upload $f7 'x.txt' ([byte[]](1, 2, 3)) 10
Invoke-InboxPass
Check 'tamanho diferente: recusa' @((Get-Res $f7).saved, (Get-Res $f7).reason) @($false, 'arquivo')
Check 'tamanho diferente: .part apagado' ([IO.File]::Exists((Join-Path $INBOX_DIR "$f7.part"))) $false
$f8 = 'a8a8a8a8a8a8a8a8'
New-Request $f8 @{ v = 1; kind = 'file'; id = $f8; name = 'x.txt'; size = 3; device = 'x' }
Invoke-InboxPass
Check 'sem .part: recusa' (Get-Res $f8).reason 'arquivo'
$f9 = 'a9a9a9a9a9a9a9a9'
New-Upload $f9 'x.txt' ([byte[]](1, 2, 3)) 3
$script:inboxFreeOverride = 500MB
Invoke-InboxPass
Check 'menos de 1 GB livre: espaco' (Get-Res $f9).reason 'espaco'
$script:inboxFreeOverride = $null
$fa = 'b1b1b1b1b1b1b1b1'
New-Upload $fa 'x.txt' ([byte[]](1, 2, 3))
$script:gameOn = $true
Invoke-InboxPass
Check 'Modo Jogo: recusa' (Get-Res $fa).reason 'jogo'
$script:gameOn = $false
$fb = 'b2b2b2b2b2b2b2b2'
New-Upload $fb 'x.txt' ([byte[]](1)) 1
New-Request $fb @{ v = 1; kind = 'file'; id = $fb; name = 'x.txt'; size = 200MB; device = 'x' }
Invoke-InboxPass
Check 'acima de 100 MB: recusa' (Get-Res $fb).reason 'pedido'
$fc = 'b3b3b3b3b3b3b3b3'
[IO.File]::WriteAllText((Join-Path $INBOX_DIR "$fc.json"), '{"v":1,"kind":"file","id":"outro","name":"x","size":1}')
Invoke-InboxPass
Check 'id diferente do nome do arquivo: recusa e apaga' ([IO.File]::Exists((Join-Path $INBOX_DIR "$fc.json"))) $false

# ---------- cópia em segundo plano (outra unidade: aqui testo o helper direto) ----------
$src = Join-Path $TEMP 'origem.bin'; $dst = Join-Path $TEMP 'destino.bin'
[IO.File]::WriteAllBytes($src, (New-Object byte[] 300000))
$job = [Notch2.PhoneInbox.Files]::StartCopy($src, $dst)
$t = [Diagnostics.Stopwatch]::StartNew(); while (-not $job.Done -and $t.ElapsedMilliseconds -lt 5000) { Start-Sleep -Milliseconds 20 }
Check 'cópia: terminou sem erro' @($job.Done, [string]$job.Error) @($true, '')
Check 'cópia: destino com o tamanho e origem apagada' @(([IO.FileInfo]$dst).Length, [IO.File]::Exists($src)) @(300000, $false)
[IO.File]::WriteAllBytes($src, (New-Object byte[] 10))
$job = [Notch2.PhoneInbox.Files]::StartCopy($src, $dst)   # o destino já existe: CreateNew falha
$t = [Diagnostics.Stopwatch]::StartNew(); while (-not $job.Done -and $t.ElapsedMilliseconds -lt 5000) { Start-Sleep -Milliseconds 20 }
Check 'cópia: não sobrescreve' @($job.Done, ([string]$job.Error -ne ''), ([IO.FileInfo]$dst).Length) @($true, $true, 300000)

# ---------- fluxo da cópia pelo host (unidade "diferente" simulada: o job entra na fila e o tick conclui) ----------
$fd = 'c4c4c4c4c4c4c4c4'
$tgt = Join-Path $pastaFinal 'copiado.dat'
$item = @{ id = $fd; kind = 'file'; at = 0; name = 'copiado.dat'; size = 5; risky = $false; state = 'receiving'; path = $null }
Add-InboxItem $item
[IO.File]::WriteAllBytes((Join-Path $INBOX_DIR "$fd.part"), [byte[]](1, 2, 3, 4, 5))
[void]$script:inboxJobs.Add(@{ id = $fd; target = $tgt; item = $item; copy = [Notch2.PhoneInbox.Files]::StartCopy((Join-Path $INBOX_DIR "$fd.part"), $tgt) })
$t = [Diagnostics.Stopwatch]::StartNew(); while ($script:inboxJobs.Count -gt 0 -and $t.ElapsedMilliseconds -lt 5000) { Start-Sleep -Milliseconds 30; Invoke-InboxTick }
Check 'cópia pelo host: item saved, marca e resposta' @($item.state, ((Get-Content -LiteralPath $tgt -Stream Zone.Identifier -Raw) -match 'ZoneId=3'), (Get-Res $fd).saved) @('saved', $true, $true)

# ---------- link vence em 2 min ----------
$ide = 'd5d5d5d5d5d5d5d5'
New-Request $ide @{ v = 1; kind = 'link'; id = $ide; url = 'https://a.com/'; device = 'x' }
Invoke-InboxPass
$li = @($script:inboxItems | Where-Object { $_.id -eq $ide })[0]
$li.at = (Get-InboxNowMs) - 121000
Invoke-InboxTick
Check 'link: venceu em 2 min' $li.state 'dismissed'

# ---------- pedido velho ou link simbólico ----------
$idf = 'e6e6e6e6e6e6e6e6'
New-Request $idf @{ v = 1; kind = 'link'; id = $idf; url = 'https://a.com/velho'; device = 'x' }
(Get-Item (Join-Path $INBOX_DIR "$idf.json")).LastWriteTimeUtc = [DateTime]::UtcNow.AddMinutes(-5)
$before = $script:sent.Count
Invoke-InboxPass
Check 'pedido velho: descartado' $script:sent.Count $before

# ---------- log: só evento e motivo ----------
$log = $script:logLines -join "`n"
Check 'log: sem nome de arquivo' ($log -match 'SEGREDO-NOME') $false
Check 'log: sem endereço nem domínio' ($log -match 'SEGREDO-LINK|exemplo\.com|youtube') $false
Check 'log: sem caminho' ($log -match [regex]::Escape($TEMP)) $false
Check 'log: registrou o arquivo recebido' ($log -match 'Recebido: arquivo \(celular\) ok') $true
Check 'log: registrou o link' ($log -match 'Recebido: link \(celular\) mostrado') $true

# ---------- Stop esvazia ----------
Stop-PhoneInbox
Check 'Stop: pasta esvaziada e lista vazia' @(@([IO.Directory]::GetFiles($INBOX_DIR)).Count, $script:inboxItems.Count) @(0, 0)

Remove-Item -Recurse -Force $TEMP -ErrorAction SilentlyContinue
if ($script:failures -gt 0) { Write-Host "`n$($script:failures) falha(s)"; exit 1 }
Write-Host "`ntudo certo"
