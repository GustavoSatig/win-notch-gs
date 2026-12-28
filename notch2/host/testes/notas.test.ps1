# Teste do notes.ps1 (Notch › Notas rápidas): ler sem criar arquivo, criar, editar, apagar, o contrato das respostas, ida e volta de texto difícil,
# os limites (3000 caracteres, 100 notas), o pior caso de tamanho do JSON no 5.1, arquivo quebrado (cópia antes de gravar), arquivo preso, .tmp abandonado
# e a sentinela: o texto de uma nota nunca vai ao log.
# Tudo numa pasta temporária (NOTCH_DATA_DIR de mentira); nunca toca o LOCALAPPDATA de verdade. Send-ToUi e Write-NotchLog são falsos.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\notas.test.ps1   (Windows PowerShell 5.1)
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

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
$script:logLines = New-Object System.Collections.Generic.List[string]
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg) }
$script:sent = New-Object System.Collections.Generic.List[object]
$script:sentJson = New-Object System.Collections.Generic.List[string]
function Send-ToUi($obj) { $json = ($obj | ConvertTo-Json -Compress -Depth 5); $script:sent.Add($obj); $script:sentJson.Add($json) }

$DATA = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ("notch-notas-$([guid]::NewGuid().ToString('N').Substring(0, 8))"))).FullName
. (Join-Path $HOST_DIR 'notes.ps1')
$FILE = $NOTES_FILE
$script:clock = 1798387200000
$NOTES_CLOCK = { $script:clock += 60000; $script:clock }   # cada gravação anda 1 minuto

# ----- utilidades -----
function New-NoteId { -join (1..16 | ForEach-Object { '0123456789abcdef'[(Get-Random -Maximum 16)] }) }
function Reset-Test { $script:sent.Clear(); $script:sentJson.Clear(); $script:logLines.Clear() }
function Restart-Notes { $script:notesList = @(); $script:notesLoaded = $false; $script:notesNeedBackup = $false }   # como se o host tivesse reiniciado
function Last-Result { $script:sent[$script:sent.Count - 1] }
function Do-Save([string]$id, [string]$text, [int]$seq = 1) { Reset-Test; Save-Note $id $text $seq; Last-Result }
function Do-Delete([string]$id, [int]$seq = 1) { Reset-Test; Remove-Note $id $seq; Last-Result }
function Get-List { Reset-Test; Send-Notes; Last-Result }
function Result-Line($r) { "$($r.ok)/$($r.reason)" }
function Disk-Notes { $v = [IO.File]::ReadAllText($FILE) | ConvertFrom-Json; $v.notas }
function Clean-Folder { Get-ChildItem -LiteralPath $DATA -Force | Remove-Item -Force; Restart-Notes; Reset-Test }
function Backups { , @(Get-ChildItem -LiteralPath $DATA -Filter 'notas.json.ilegivel-*' | Sort-Object Name) }
function Utf8Bytes([string]$text) { , (New-Object System.Text.UTF8Encoding $false).GetBytes($text) }
function Put-File([string]$text) { [IO.File]::WriteAllBytes($FILE, (Utf8Bytes $text)) }
function Same-Bytes($a, $b) { ([Convert]::ToBase64String($a)) -ceq ([Convert]::ToBase64String($b)) }

# ----- sem arquivo -----
Clean-Folder
$list = Get-List
Check 'sem arquivo: lista vazia e ok' @($list.type, $list.ok, @($list.items).Count) @('notes', $true, 0)
Check 'sem arquivo: ler não cria o arquivo' ([IO.File]::Exists($FILE)) $false
Check 'sem arquivo: a lista vazia sai como [] no JSON' ($script:sentJson[0] -match '"items":\[\]') $true
$r = Do-Delete (New-NoteId)
Check 'sem arquivo: apagar o que não existe responde ok' (Result-Line $r) 'True/'
Check 'sem arquivo: apagar o que não existe não cria o arquivo' ([IO.File]::Exists($FILE)) $false

# ----- criar, editar, apagar -----
Clean-Folder
$id1 = New-NoteId; $id2 = New-NoteId
$r = Do-Save $id1 'comprar pão' 7
Check 'criar: noteResult ok, seq e id de volta, hora dada pelo host' @($r.type, $r.ok, $r.reason, $r.seq, $r.id, ($r.updated -gt 0)) @('noteResult', $true, '', 7, $id1, $true)
$created = $script:clock
Check 'criar: o arquivo nasceu com v 1' ([IO.File]::Exists($FILE) -and ([IO.File]::ReadAllText($FILE) | ConvertFrom-Json).v -eq 1) $true
Check 'criar: nenhum .tmp sobra' ([IO.File]::Exists("$FILE.tmp")) $false
$r = Do-Save $id1 'comprar pão e leite' 8
Check 'editar: o mesmo id troca o texto e não duplica' @($r.ok, @(Disk-Notes).Count, @(Disk-Notes)[0].texto) @($true, 1, 'comprar pão e leite')
Check 'editar: criado não muda e alterado muda' @(@(Disk-Notes)[0].criado, (@(Disk-Notes)[0].alterado -gt @(Disk-Notes)[0].criado)) @($created, $true)
$r = Do-Save $id1 'comprar pão e leite' 8
Check 'repetir o mesmo noteSave não duplica' @(@(Disk-Notes).Count) @(1)
$r = Do-Save $id2 'segunda' 9
$list = Get-List
Check 'lista: a última alterada vem primeiro' @($list.items | ForEach-Object { $_.text }) @('segunda', 'comprar pão e leite')
$r = Do-Save $id1 'comprar pão, leite e ovos' 10
$list = Get-List
Check 'lista: editar a mais antiga a põe na frente' @($list.items | ForEach-Object { $_.text }) @('comprar pão, leite e ovos', 'segunda')
Check 'lista: cada item tem id, text, created e updated' (($list.items[0].Keys | Sort-Object) -join ',') 'created,id,text,updated'
$r = Do-Delete $id2 11
Check 'apagar: ok, seq de volta e updated 0' @((Result-Line $r), $r.seq, $r.updated) @('True/', 11, 0)
Check 'apagar: sai do disco e a outra fica' @(@(Disk-Notes).Count, @(Disk-Notes)[0].id) @(1, $id1)
$r = Do-Delete $id2 12
Check 'apagar de novo (id que não existe) responde ok' (Result-Line $r) 'True/'
$r = Do-Delete $id1 13
Check 'apagar a última deixa a lista vazia no arquivo' @(@(Disk-Notes).Count, (Get-List).ok, @((Get-List).items).Count) @(0, $true, 0)

# ----- uma nota só e campos das respostas -----
Clean-Folder
$one = New-NoteId
$null = Do-Save $one 'só uma' 1
$list = Get-List
Check 'uma nota só sai como lista no JSON' ($script:sentJson[0] -match '"items":\[\{') $true
$r = Do-Save $one 'só uma, editada' 2
$json = $script:sentJson[0]
Check 'noteResult tem todos os campos' (($r.Keys | Sort-Object) -join ',') 'id,ok,reason,seq,type,updated'
Check 'noteResult de sucesso: reason é "" e não {}' ($json -match '"reason":""' -and $json -notmatch '\{\}') $true
$r = Do-Save 'curto' 'x' 3
Check 'noteResult de falha: nenhum campo vira {}' ($script:sentJson[0] -notmatch '\{\}' -and $script:sentJson[0] -match '"reason":"invalid"' -and $script:sentJson[0] -match '"updated":0') $true
Check 'seq que não é número vira 0 sem derrubar' (Result-Line (& { Reset-Test; Save-Note (New-NoteId) 'ok' 'abc'; Last-Result })) 'True/'
Check '... e a resposta traz seq 0' (Last-Result).seq 0

# ----- ida e volta (texto difícil) -----
Clean-Folder
$hard = @(
    'acentuação: ção ã ê ü ñ',
    "emoji: $([char]::ConvertFromUtf32(0x1F600)) e $([char]::ConvertFromUtf32(0x1F4DD))",
    'aspas "duplas" e ''simples'' e `crase`',
    'tags <b>&amp;</b> e a&b e 5 > 3 < 9',
    "tab`there e quebra`nde linha e CRLF`r`nfim",
    'barra \ e \\ e \n literal e \u0041 literal',
    '/Date(1700000000000)/ e \/Date(0)\/',
    '  espaços nas pontas  ',
    '{ "json": [1, 2, null] }'
)
$ids = @{}
foreach ($t in $hard) { $i = New-NoteId; $ids[$i] = $t; $r = Do-Save $i $t 1; if (-not $r.ok) { Write-Host "FALHA gravar '$t': $(Result-Line $r)"; $script:failures++ } }
Restart-Notes
$list = Get-List
Check 'ida e volta: voltam todas depois de recarregar do disco' @($list.ok, @($list.items).Count) @($true, $hard.Count)
$bad = @($list.items | Where-Object { -not ($ids.ContainsKey($_.id) -and $_.text -ceq $ids[$_.id]) }).Count
Check 'ida e volta: cada texto volta idêntico (acento, emoji, aspas, <>&'', tab, quebra, barras, datas, espaços)' $bad 0
Check 'ida e volta: o texto não é aparado' (@($list.items | Where-Object { $_.text -ceq '  espaços nas pontas  ' }).Count) 1

# ----- limites -----
Clean-Folder
$i3000 = New-NoteId
Check '3000 caracteres passam' (Result-Line (Do-Save $i3000 ('a' * 3000))) 'True/'
Check '3001 caracteres recusam com long' (Result-Line (Do-Save (New-NoteId) ('a' * 3001))) 'False/long'
Check '3001 em nota existente recusa e o disco fica como estava' @((Result-Line (Do-Save $i3000 ('b' * 3001))), @(Disk-Notes)[0].texto.Length) @('False/long', 3000)
Check 'vazio recusa com empty' (Result-Line (Do-Save (New-NoteId) '')) 'False/empty'
Check 'só espaços e quebras recusam com empty' (Result-Line (Do-Save (New-NoteId) "  `n `t ")) 'False/empty'
Check 'id curto recusa com invalid' (Result-Line (Do-Save 'abc123' 'x')) 'False/invalid'
Check 'id maiúsculo recusa com invalid' (Result-Line (Do-Save '9F2C41D07BE8A635' 'x')) 'False/invalid'
Check 'id com quebra no fim recusa com invalid' (Result-Line (Do-Save "9f2c41d07be8a635`n" 'x')) 'False/invalid'
Check 'id com 17 caracteres recusa com invalid' (Result-Line (Do-Save '9f2c41d07be8a6350' 'x')) 'False/invalid'
Check 'apagar com id inválido recusa com invalid' (Result-Line (Do-Delete 'zzzz')) 'False/invalid'
Check 'nada disso gravou nota nova' @(@(Disk-Notes).Count) @(1)
Clean-Folder
$all = New-Object System.Collections.ArrayList
for ($n = 1; $n -le 100; $n++) { $i = New-NoteId; [void]$all.Add($i); $r = Do-Save $i "nota $n"; if (-not $r.ok) { Write-Host "FALHA nota $n : $(Result-Line $r)"; $script:failures++ } }
Check '100 notas cabem' @(@(Disk-Notes).Count) @(100)
Check 'a 101ª recusa com full' (Result-Line (Do-Save (New-NoteId) 'a 101')) 'False/full'
Check 'a 101ª não entrou no disco' @(@(Disk-Notes).Count) @(100)
Check 'editar uma das 100 passa' (Result-Line (Do-Save $all[40] 'nota 41 editada')) 'True/'
Check 'apagar uma abre vaga' @((Result-Line (Do-Delete $all[0])), (Result-Line (Do-Save (New-NoteId) 'agora cabe'))) @('True/', 'True/')

# ----- pior caso: 100 notas de 3000 "<" (cada um vira \u003c no JSON) -----
Clean-Folder
for ($n = 1; $n -le 100; $n++) { $r = Do-Save (New-NoteId) ('<' * 3000); if (-not $r.ok) { Write-Host "FALHA pior caso nota $n : $(Result-Line $r)"; $script:failures++; break } }
$size = ([IO.FileInfo]$FILE).Length
Check "pior caso: o arquivo ($size bytes) fica abaixo do teto de 2 milhões do ConvertFrom-Json do 5.1" ($size -lt 2000000) $true
Restart-Notes
$list = Get-List
Check 'pior caso: relê as 100 notas de 3000 caracteres' @($list.ok, @($list.items).Count, @($list.items | Where-Object { $_.text -ceq ('<' * 3000) }).Count) @($true, 100, 100)
Check 'pior caso: nenhuma cópia .ilegivel foi feita' @((Backups).Count) @(0)

# ----- arquivo quebrado -----
Clean-Folder
$brokenText = '{ "v": 1, "notas": [ { "id": "SEGREDO-quebrado'
Put-File $brokenText
$brokenBytes = [IO.File]::ReadAllBytes($FILE)
$list = Get-List
Check 'quebrado: segue com a lista vazia' @($list.ok, @($list.items).Count) @($true, 0)
Check 'quebrado: ler não faz cópia nem mexe no arquivo' @((Backups).Count, (Same-Bytes $brokenBytes ([IO.File]::ReadAllBytes($FILE)))) @(0, $true)
$id = New-NoteId
$r = Do-Save $id 'nota nova depois do estrago' 1
Check 'quebrado: a primeira gravação passa' (Result-Line $r) 'True/'
$bk = Backups
Check 'quebrado: sai uma cópia .ilegivel-* idêntica byte a byte, antes da gravação' @($bk.Count, (Same-Bytes $brokenBytes ([IO.File]::ReadAllBytes($bk[0].FullName)))) @(1, $true)
Check 'quebrado: o arquivo novo é bom e só tem a nota nova' @(@(Disk-Notes).Count, @(Disk-Notes)[0].id) @(1, $id)
$null = Do-Save (New-NoteId) 'mais uma' 2
Check 'quebrado: gravar de novo não faz outra cópia' @((Backups).Count) @(1)
# segundo estrago (host reiniciado): a primeira cópia fica
Put-File '{ "outro estrago"'
$secondBytes = [IO.File]::ReadAllBytes($FILE)
$firstBackup = $bk[0].FullName; $firstBytes = [IO.File]::ReadAllBytes($firstBackup)
Restart-Notes
$null = Get-List
$null = Do-Save (New-NoteId) 'depois do segundo estrago' 3
$bk = Backups
Check 'segundo estrago: duas cópias, a primeira intacta e a segunda idêntica ao arquivo estragado' @($bk.Count, (Same-Bytes $firstBytes ([IO.File]::ReadAllBytes($firstBackup))), (Same-Bytes $secondBytes ([IO.File]::ReadAllBytes(@($bk | Where-Object { $_.FullName -ne $firstBackup })[0].FullName)))) @(2, $true, $true)
# formas de "quebrado"
foreach ($case in @(
    @('sem notas', '{ "v": 1 }'),
    @('v maior que 1', '{ "v": 2, "notas": [] }'),
    @('sem v', '{ "notas": [] }'),
    @('notas que não é lista', '{ "v": 1, "notas": "x" }'),
    @('raiz que é lista', '[ 1, 2 ]'),
    @('vazio', '')
)) {
    Clean-Folder
    Put-File $case[1]
    $null = Get-List
    $null = Do-Save (New-NoteId) 'x' 1
    Check "ilegível ($($case[0])): copia e segue" @((Backups).Count, @(Disk-Notes).Count) @(1, 1)
}
# item torto dentro de arquivo bom
Clean-Folder
$good = New-NoteId
Put-File ("{ `"v`": 1, `"notas`": [ { `"id`": `"$good`", `"texto`": `"fica`", `"criado`": 1, `"alterado`": 2 }, { `"id`": `"ABC`", `"texto`": `"torto`", `"criado`": 1, `"alterado`": 2 }, { `"id`": `"$(New-NoteId)`", `"texto`": `"`", `"criado`": 1, `"alterado`": 2 } ] }")
$tornBytes = [IO.File]::ReadAllBytes($FILE)
$list = Get-List
Check 'item torto: lista só os bons' @($list.ok, @($list.items).Count, $list.items[0].text) @($true, 1, 'fica')
$null = Do-Save (New-NoteId) 'nova' 1
$bk = Backups
Check 'item torto: a cópia do arquivo original sai antes da primeira gravação' @($bk.Count, (Same-Bytes $tornBytes ([IO.File]::ReadAllBytes($bk[0].FullName)))) @(1, $true)
Check 'item torto: o arquivo novo só tem os bons mais a nota nova' @(@(Disk-Notes).Count) @(2)
# se a cópia falhar, não grava
Clean-Folder
Put-File '{ quebrado'
$null = Get-List
$brokenBytes = [IO.File]::ReadAllBytes($FILE)
$holder = [IO.File]::Open($FILE, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)   # preso: a cópia não consegue ler
try { $r = Do-Save (New-NoteId) 'x' 1 } finally { $holder.Dispose() }
Check 'cópia que falha: não grava e responde io' @((Result-Line $r), (Same-Bytes $brokenBytes ([IO.File]::ReadAllBytes($FILE))), (Backups).Count) @('False/io', $true, 0)

# ----- arquivo preso -----
Clean-Folder
$a = New-NoteId; $b = New-NoteId
$null = Do-Save $a 'antiga um' 1
$null = Do-Save $b 'antiga dois' 2
$beforeBytes = [IO.File]::ReadAllBytes($FILE)
$holder = [IO.File]::Open($FILE, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
try {
    $r = Do-Save $a 'tentativa com o arquivo preso' 3
    $resultLine = Result-Line $r
    $tmpLeft = [IO.File]::Exists("$FILE.tmp")
} finally { $holder.Dispose() }
Check 'preso (lista já em memória): gravar responde io, sem .tmp sobrando' @($resultLine, $tmpLeft) @('False/io', $false)
Check 'preso: o disco ficou intacto e a memória não mudou' @((Same-Bytes $beforeBytes ([IO.File]::ReadAllBytes($FILE))), (@($script:notesList | Where-Object { $_.id -ceq $a })[0].text)) @($true, 'antiga um')
$r = Do-Save $a 'agora solto' 4
Check 'depois de solto: grava e as notas antigas continuam' @((Result-Line $r), @(Disk-Notes).Count, @(Disk-Notes | Where-Object { $_.texto -ceq 'antiga dois' }).Count) @('True/', 2, 1)
# preso antes da primeira leitura
Restart-Notes
$holder = [IO.File]::Open($FILE, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
try {
    $list = Get-List
    $listOk = @($list.type, $list.ok, @($list.items).Count)
    $r = Do-Save (New-NoteId) 'x' 5
    $saveLine = Result-Line $r
    $deleteLine = Result-Line (Do-Delete $a 6)
} finally { $holder.Dispose() }
Check 'preso antes de ler: notes vem com ok false e lista vazia (não é o vazio de verdade)' $listOk @('notes', $false, 0)
Check 'preso antes de ler: gravar e apagar respondem io' @($saveLine, $deleteLine) @('False/io', 'False/io')
$list = Get-List
Check 'solto: o próximo pedido lê de novo, com as notas de antes' @($list.ok, @($list.items).Count) @($true, 2)

# ----- .tmp abandonado -----
Clean-Folder
$null = Do-Save (New-NoteId) 'primeira' 1
[IO.File]::WriteAllText("$FILE.tmp", 'lixo de uma queda de energia')
$r = Do-Save (New-NoteId) 'segunda' 2
Check '.tmp abandonado não atrapalha' @((Result-Line $r), @(Disk-Notes).Count, [IO.File]::Exists("$FILE.tmp")) @('True/', 2, $false)
Clean-Folder
[IO.File]::WriteAllText("$FILE.tmp", 'lixo sem o arquivo principal')
$r = Do-Save (New-NoteId) 'sem principal' 1
Check '.tmp abandonado sem o arquivo principal também não atrapalha' @((Result-Line $r), @(Disk-Notes).Count) @('True/', 1)

# ----- sentinela: o texto nunca vai ao log -----
Clean-Folder
$logAll = New-Object System.Collections.Generic.List[string]
$null = Do-Save (New-NoteId) 'SEGREDO-NOTA-1 <b>' 1;                         $logAll.AddRange($script:logLines)
$null = Do-Save (New-NoteId) ('SEGREDO-LONGA ' + ('a' * 3001)) 2;            $logAll.AddRange($script:logLines)
$null = Do-Save 'SEGREDO-ID' 'SEGREDO-NOTA-2' 3;                             $logAll.AddRange($script:logLines)
Restart-Notes
Put-File '{ "v": 1, "notas": [ { "id": "SEGREDO-ARQUIVO-QUEBRADO'
$null = Get-List;                                                            $logAll.AddRange($script:logLines)
$null = Do-Save (New-NoteId) 'SEGREDO-NOTA-3' 4;                             $logAll.AddRange($script:logLines)
$holder = [IO.File]::Open($FILE, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
try { $null = Do-Save (New-NoteId) 'SEGREDO-NOTA-PRESA' 5; $logAll.AddRange($script:logLines); Restart-Notes; $null = Get-List; $logAll.AddRange($script:logLines) } finally { $holder.Dispose() }
Check 'sentinela: nenhuma palavra SEGREDO no log (nota, id, erro, arquivo quebrado, arquivo preso)' (@($logAll | Where-Object { $_ -match 'SEGREDO' }).Count) 0
Check 'sentinela: o log registrou os eventos (não é um log vazio)' ($logAll.Count -gt 0) $true
Check 'sentinela: o log só traz o tipo do erro ou texto fixo' (@($logAll | Where-Object { $_ -notmatch '^Notas \((ler|copiar|gravar|guardar|apagar)\): ' }).Count) 0

Remove-Item -LiteralPath $DATA -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures -gt 0) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo" -ForegroundColor Green
exit 0
