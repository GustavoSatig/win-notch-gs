# Teste do tasks.ps1 (Notch › Lista de hoje: tarefas e hábitos): ler sem criar arquivo, gravar a lista inteira, o contrato das respostas, ida e volta de texto difícil,
# os limites (120 letras, 100 tarefas, 20 hábitos), cada campo inválido recusando tudo, o pior caso de tamanho do JSON no 5.1, arquivo quebrado (cópia antes de gravar),
# arquivo preso, .tmp abandonado, "habitos" ausente e a sentinela: o texto de uma tarefa nunca vai ao log.
# Tudo numa pasta temporária (NOTCH_DATA_DIR de mentira); nunca toca o LOCALAPPDATA de verdade. Send-ToUi e Write-NotchLog são falsos.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\tarefas.test.ps1   (Windows PowerShell 5.1)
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

$DATA = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ("notch-tarefas-$([guid]::NewGuid().ToString('N').Substring(0, 8))"))).FullName
. (Join-Path $HOST_DIR 'tasks.ps1')
$FILE = $TASKS_FILE

# ----- utilidades -----
function New-Id { -join (1..16 | ForEach-Object { '0123456789abcdef'[(Get-Random -Maximum 16)] }) }
function New-TaskRow([string]$text = 'tarefa') { [ordered]@{ id = (New-Id); text = $text; day = '2026-12-29'; time = ''; alertAt = 0; doneDay = '' } }
function New-HabitRow([string]$text = 'hábito') { [ordered]@{ id = (New-Id); text = $text; days = 127; last = ''; streak = 0; prevLast = ''; prevStreak = 0 } }
function Reset-Test { $script:sent.Clear(); $script:sentJson.Clear(); $script:logLines.Clear() }
function Restart-Tasks { $script:tasksList = @(); $script:habitsList = @(); $script:tasksLoaded = $false; $script:tasksNeedBackup = $false }   # como se o host tivesse reiniciado
function Last-Result { $script:sent[$script:sent.Count - 1] }
# monta a mensagem como o host a recebe: o JSON do celular/interface passa por ConvertFrom-Json
function New-Msg($tasks, $habits, $seq = 1) {
    $doc = [ordered]@{ type = 'tasksSave'; seq = $seq; tasks = @($tasks); habits = @($habits) }
    ConvertTo-Json -InputObject $doc -Depth 6 -Compress | ConvertFrom-Json
}
function Do-Save($tasks, $habits = @(), $seq = 1) { Reset-Test; Save-Tasks (New-Msg $tasks $habits $seq); Last-Result }
function Do-SaveJson([string]$json) { Reset-Test; Save-Tasks ($json | ConvertFrom-Json); Last-Result }
function Get-List { Reset-Test; Send-Tasks; Last-Result }
function Result-Line($r) { "$($r.ok)/$($r.reason)" }
function Disk { [IO.File]::ReadAllText($FILE) | ConvertFrom-Json }
function Clean-Folder { Get-ChildItem -LiteralPath $DATA -Force | Remove-Item -Force; Restart-Tasks; Reset-Test }
function Backups { , @(Get-ChildItem -LiteralPath $DATA -Filter 'tarefas.json.ilegivel-*' | Sort-Object Name) }
function Utf8Bytes([string]$text) { , (New-Object System.Text.UTF8Encoding $false).GetBytes($text) }
function Put-File([string]$text) { [IO.File]::WriteAllBytes($FILE, (Utf8Bytes $text)) }
function Same-Bytes($a, $b) { ([Convert]::ToBase64String($a)) -ceq ([Convert]::ToBase64String($b)) }
function Disk-Bytes { , [IO.File]::ReadAllBytes($FILE) }

# ----- sem arquivo -----
Clean-Folder
$list = Get-List
Check 'sem arquivo: listas vazias e ok' @($list.type, $list.ok, @($list.tasks).Count, @($list.habits).Count) @('tasks', $true, 0, 0)
Check 'sem arquivo: ler não cria o arquivo' ([IO.File]::Exists($FILE)) $false
Check 'sem arquivo: as listas vazias saem como [] no JSON' ($script:sentJson[0] -match '"tasks":\[\]' -and $script:sentJson[0] -match '"habits":\[\]') $true
Check 'sem arquivo: nada vira {} no JSON' ($script:sentJson[0] -notmatch '\{\}') $true

# ----- gravar e reler -----
Clean-Folder
$t1 = New-TaskRow 'comprar pão'
$r = Do-Save @($t1) @() 7
Check 'gravar: tasksResult ok, seq de volta e reason vazio' @($r.type, $r.ok, $r.reason, $r.seq) @('tasksResult', $true, '', 7)
Check 'gravar: o arquivo nasceu com v 1 e as chaves em português' (([IO.File]::ReadAllText($FILE) | ConvertFrom-Json).v -eq 1 -and @((Disk).tarefas).Count -eq 1 -and (Disk).tarefas[0].texto -ceq 'comprar pão' -and (Disk).tarefas[0].feitaDia -ceq '') $true
Check 'gravar: nenhum .tmp sobra' ([IO.File]::Exists("$FILE.tmp")) $false
Check 'gravar: o arquivo tem os campos do contrato' (((Disk).tarefas[0].PSObject.Properties.Name | Sort-Object) -join ',') 'avisarEm,dia,feitaDia,hora,id,texto'
Check 'gravar: habitos vira [] no arquivo (lista vazia, não ausente)' ([IO.File]::ReadAllText($FILE) -match '"habitos":\s*\[\s*\]') $true
$json = $script:sentJson[0]
Check 'tasksResult de sucesso não tem {}' ($json -match '"reason":""' -and $json -notmatch '\{\}') $true
$list = Get-List
Check 'uma tarefa só sai como lista no JSON' ($script:sentJson[0] -match '"tasks":\[\{') $true
Check 'a lista tem os campos da interface' (($list.tasks[0].Keys | Sort-Object) -join ',') 'alertAt,day,doneDay,id,text,time'
Check 'seq que não é número vira 0 sem derrubar' (Result-Line (Do-SaveJson ('{"type":"tasksSave","seq":"abc","tasks":[],"habits":[]}'))) 'True/'
Check '... e a resposta traz seq 0' (Last-Result).seq 0
$r = Do-Save @($t1) @() 8
$r = Do-Save @($t1) @() 9
Check 'repetir a mesma gravação não duplica' @(@((Disk).tarefas).Count) @(1)

# ----- ordem, feitas, horário e hábitos -----
Clean-Folder
$a = New-TaskRow 'primeira'; $b = New-TaskRow 'segunda'; $c = New-TaskRow 'terceira'
$b.doneDay = '2026-12-29'; $c.time = '14:30'; $c.alertAt = 1798565400000
$h = New-HabitRow 'beber água'; $h.days = 62; $h.last = '2026-12-28'; $h.streak = 5; $h.prevLast = '2026-12-27'; $h.prevStreak = 4
$null = Do-Save @($c, $a, $b) @($h)
Restart-Tasks
$list = Get-List
Check 'ida e volta: a ordem do arquivo é a da tela' @($list.tasks | ForEach-Object { $_.text }) @('terceira', 'primeira', 'segunda')
Check 'ida e volta: horário, aviso e feita' @($list.tasks[0].time, $list.tasks[0].alertAt, $list.tasks[2].doneDay) @('14:30', 1798565400000, '2026-12-29')
Check 'ida e volta: hábito com máscara, sequência e antes' @($list.habits[0].days, $list.habits[0].last, $list.habits[0].streak, $list.habits[0].prevLast, $list.habits[0].prevStreak) @(62, '2026-12-28', 5, '2026-12-27', 4)
Check 'a resposta com tarefas e hábitos não tem {}' ($script:sentJson[0] -notmatch '\{\}') $true
$null = Do-Save @($a) @()
Check 'gravar só uma tarefa e nenhum hábito esvazia o resto' @(@((Disk).tarefas).Count, @((Disk).habitos).Count) @(1, 0)

# ----- ida e volta (texto difícil) -----
Clean-Folder
$hard = @(
    'acentuação: ção ã ê ü ñ',
    "emoji: $([char]::ConvertFromUtf32(0x1F600)) e $([char]::ConvertFromUtf32(0x1F4DD))",
    'aspas "duplas" e ''simples'' e `crase`',
    'tags <b>&amp;</b> e a&b e 5 > 3 < 9',
    'barra \ e \\ e \n literal e \u0041 literal',
    '/Date(1700000000000)/ e \/Date(0)\/',
    '  espaços nas pontas  ',
    '{ "json": [1, 2, null] }'
)
$rows = @($hard | ForEach-Object { New-TaskRow $_ })
$r = Do-Save $rows @()
Check 'ida e volta: a gravação passa' (Result-Line $r) 'True/'
Restart-Tasks
$list = Get-List
Check 'ida e volta: voltam todas depois de recarregar do disco' @($list.ok, @($list.tasks).Count) @($true, $hard.Count)
$bad = 0; for ($i = 0; $i -lt $hard.Count; $i++) { if ($list.tasks[$i].text -cne $hard[$i]) { $bad++ } }
Check 'ida e volta: cada texto volta idêntico, na mesma ordem' $bad 0

# ----- campos inválidos recusam tudo e o disco fica intacto -----
Clean-Folder
$null = Do-Save @((New-TaskRow 'a')) @((New-HabitRow 'h'))
$good = Disk-Bytes
function Check-Invalid([string]$name, $tasks, $habits) {
    $r = Do-Save $tasks $habits
    Check "inválido ($name): recusa com invalid e o disco fica intacto" @((Result-Line $r), (Same-Bytes $good (Disk-Bytes))) @('False/invalid', $true)
}
function Mut($row, [string]$key, $value) { $copy = [ordered]@{}; foreach ($k in $row.Keys) { $copy[$k] = $row[$k] }; $copy[$key] = $value; $copy }
$ok1 = New-TaskRow 'boa'
Check-Invalid 'id curto' @((Mut $ok1 'id' 'abc')) @()
Check-Invalid 'id maiúsculo' @((Mut $ok1 'id' '9F2C41D07BE8A635')) @()
Check-Invalid 'id com quebra no fim' @((Mut $ok1 'id' "9f2c41d07be8a635`n")) @()
Check-Invalid 'id com 17 caracteres' @((Mut $ok1 'id' '9f2c41d07be8a6350')) @()
Check-Invalid 'id número' @((Mut $ok1 'id' 12)) @()
Check-Invalid 'texto vazio' @((Mut $ok1 'text' '')) @()
Check-Invalid 'texto só espaços' @((Mut $ok1 'text' '   ')) @()
Check-Invalid 'texto de 121 letras' @((Mut $ok1 'text' ('a' * 121))) @()
Check-Invalid 'texto com quebra de linha' @((Mut $ok1 'text' "duas`nlinhas")) @()
Check-Invalid 'texto número' @((Mut $ok1 'text' 5)) @()
Check-Invalid 'dia mal formado' @((Mut $ok1 'day' '29/12/2026')) @()
Check-Invalid 'dia com quebra no fim' @((Mut $ok1 'day' "2026-12-29`n")) @()
Check-Invalid 'dia vazio' @((Mut $ok1 'day' '')) @()
Check-Invalid 'hora 25:00' @((Mut $ok1 'time' '25:00')) @()
Check-Invalid 'hora 9:00 sem zero' @((Mut $ok1 'time' '9:00')) @()
Check-Invalid 'hora 14:60' @((Mut $ok1 'time' '14:60')) @()
Check-Invalid 'avisarEm negativo' @((Mut $ok1 'alertAt' -1)) @()
Check-Invalid 'avisarEm texto' @((Mut $ok1 'alertAt' '1798565400000')) @()
Check-Invalid 'avisarEm fracionado' @((Mut $ok1 'alertAt' 1.5)) @()
Check-Invalid 'doneDay mal formado' @((Mut $ok1 'doneDay' 'ontem')) @()
$okH = New-HabitRow 'boa'
Check-Invalid 'hábito: máscara 0' @() @((Mut $okH 'days' 0))
Check-Invalid 'hábito: máscara 128' @() @((Mut $okH 'days' 128))
Check-Invalid 'hábito: máscara texto' @() @((Mut $okH 'days' '127'))
Check-Invalid 'hábito: sequência negativa' @() @((Mut $okH 'streak' -1))
Check-Invalid 'hábito: último mal formado' @() @((Mut $okH 'last' 'x'))
Check-Invalid 'hábito: antes do último mal formado' @() @((Mut $okH 'prevLast' '2026-1-1'))
Check-Invalid 'hábito: texto vazio' @() @((Mut $okH 'text' ''))
Check-Invalid 'um item ruim entre bons recusa tudo' @((New-TaskRow 'bom'), (Mut $ok1 'id' 'x'), (New-TaskRow 'bom 2')) @()
$dup = New-TaskRow 'repetida'
Check-Invalid 'id repetido entre tarefas' @($dup, $dup) @()
$shared = New-Id
Check-Invalid 'id repetido entre tarefa e hábito' @((Mut $ok1 'id' $shared)) @((Mut $okH 'id' $shared))
# tasks/habits que não são lista
foreach ($case in @(
    @('tasks ausente', '{"type":"tasksSave","seq":1,"habits":[]}'),
    @('habits ausente', '{"type":"tasksSave","seq":1,"tasks":[]}'),
    @('tasks texto', '{"type":"tasksSave","seq":1,"tasks":"x","habits":[]}'),
    @('tasks nulo', '{"type":"tasksSave","seq":1,"tasks":null,"habits":[]}'),
    @('habits objeto', '{"type":"tasksSave","seq":1,"tasks":[],"habits":{"a":1}}'),
    @('item nulo na lista', '{"type":"tasksSave","seq":1,"tasks":[null],"habits":[]}'),
    @('item texto na lista', '{"type":"tasksSave","seq":1,"tasks":["x"],"habits":[]}')
)) {
    $r = Do-SaveJson $case[1]
    Check "inválido ($($case[0])): recusa com invalid e o disco fica intacto" @((Result-Line $r), (Same-Bytes $good (Disk-Bytes))) @('False/invalid', $true)
}
Check 'a resposta de falha não tem {} e traz invalid' ($script:sentJson[0] -notmatch '\{\}' -and $script:sentJson[0] -match '"reason":"invalid"') $true
Check 'depois de tudo isso a lista do host continua a mesma' @((Get-List).tasks.Count, (Get-List).habits.Count) @(1, 1)

# ----- limites -----
Clean-Folder
$t120 = New-TaskRow ('a' * 120)
Check '120 letras passam' (Result-Line (Do-Save @($t120) @())) 'True/'
$rows = @(1..100 | ForEach-Object { New-TaskRow "tarefa $_" })
Check '100 tarefas cabem' (Result-Line (Do-Save $rows @())) 'True/'
Check '100 tarefas estão no disco' @(@((Disk).tarefas).Count) @(100)
$rows101 = @(1..101 | ForEach-Object { New-TaskRow "tarefa $_" })
Check '101 tarefas recusam e o disco fica com as 100' @((Result-Line (Do-Save $rows101 @())), @((Disk).tarefas).Count) @('False/invalid', 100)
$hab20 = @(1..20 | ForEach-Object { New-HabitRow "hábito $_" })
Check '20 hábitos passam' (Result-Line (Do-Save @() $hab20)) 'True/'
$hab21 = @(1..21 | ForEach-Object { New-HabitRow "hábito $_" })
Check '21 hábitos recusam e o disco fica com os 20' @((Result-Line (Do-Save @() $hab21)), @((Disk).habitos).Count) @('False/invalid', 20)
Check '100 tarefas e 20 hábitos juntos passam' (Result-Line (Do-Save $rows $hab20)) 'True/'

# ----- pior caso: 100 tarefas de 120 "<" e 20 hábitos de 120 "<" (cada um vira \u003c no JSON) -----
Clean-Folder
$worst = @(1..100 | ForEach-Object { New-TaskRow ('<' * 120) })
$worstH = @(1..20 | ForEach-Object { New-HabitRow ('<' * 120) })
Check 'pior caso: grava' (Result-Line (Do-Save $worst $worstH)) 'True/'
$size = ([IO.FileInfo]$FILE).Length
Check "pior caso: o arquivo ($size bytes) fica abaixo do teto de 2 milhões do ConvertFrom-Json do 5.1" ($size -lt 2000000) $true
Restart-Tasks
$list = Get-List
Check 'pior caso: relê tudo' @($list.ok, @($list.tasks).Count, @($list.habits).Count, @($list.tasks | Where-Object { $_.text -ceq ('<' * 120) }).Count) @($true, 100, 20, 100)
Check 'pior caso: nenhuma cópia .ilegivel foi feita' @((Backups).Count) @(0)

# ----- "habitos" ausente no arquivo -----
Clean-Folder
$only = New-Id
Put-File ('{ "v": 1, "tarefas": [ { "id": "' + $only + '", "texto": "sem hábitos no arquivo", "dia": "2026-12-29", "hora": "", "avisarEm": 0, "feitaDia": "" } ] }')
$list = Get-List
Check 'sem habitos no arquivo: lê as tarefas e os hábitos vêm vazios' @($list.ok, @($list.tasks).Count, @($list.habits).Count) @($true, 1, 0)
$null = Do-Save @((New-TaskRow 'nova')) @()
Check 'sem habitos no arquivo: não é arquivo torto (nenhuma cópia ao gravar)' @((Backups).Count) @(0)
Check 'sem habitos no arquivo: a gravação já escreve habitos' @(([IO.File]::ReadAllText($FILE) -match '"habitos"')) @($true)

# ----- arquivo quebrado -----
Clean-Folder
$brokenText = '{ "v": 1, "tarefas": [ { "id": "SEGREDO-quebrado'
Put-File $brokenText
$brokenBytes = Disk-Bytes
$list = Get-List
Check 'quebrado: segue com as listas vazias' @($list.ok, @($list.tasks).Count, @($list.habits).Count) @($true, 0, 0)
Check 'quebrado: ler não faz cópia nem mexe no arquivo' @((Backups).Count, (Same-Bytes $brokenBytes (Disk-Bytes))) @(0, $true)
$id = New-Id
$r = Do-Save @((Mut (New-TaskRow 'nova depois do estrago') 'id' $id)) @()
Check 'quebrado: a primeira gravação passa' (Result-Line $r) 'True/'
$bk = Backups
Check 'quebrado: sai uma cópia .ilegivel-* idêntica byte a byte, antes da gravação' @($bk.Count, (Same-Bytes $brokenBytes ([IO.File]::ReadAllBytes($bk[0].FullName)))) @(1, $true)
Check 'quebrado: o arquivo novo é bom e só tem a tarefa nova' @(@((Disk).tarefas).Count, (Disk).tarefas[0].id) @(1, $id)
$null = Do-Save @((New-TaskRow 'mais uma')) @()
Check 'quebrado: gravar de novo não faz outra cópia' @((Backups).Count) @(1)
Put-File '{ "outro estrago"'
$secondBytes = Disk-Bytes
$firstBackup = $bk[0].FullName; $firstBytes = [IO.File]::ReadAllBytes($firstBackup)
Restart-Tasks
$null = Get-List
$null = Do-Save @((New-TaskRow 'depois do segundo estrago')) @()
$bk = Backups
Check 'segundo estrago: duas cópias, a primeira intacta e a segunda idêntica ao arquivo estragado' @($bk.Count, (Same-Bytes $firstBytes ([IO.File]::ReadAllBytes($firstBackup))), (Same-Bytes $secondBytes ([IO.File]::ReadAllBytes(@($bk | Where-Object { $_.FullName -ne $firstBackup })[0].FullName)))) @(2, $true, $true)
foreach ($case in @(
    @('sem tarefas', '{ "v": 1 }'),
    @('v maior que 1', '{ "v": 2, "tarefas": [] }'),
    @('sem v', '{ "tarefas": [] }'),
    @('tarefas que não é lista', '{ "v": 1, "tarefas": "x" }'),
    @('habitos que não é lista', '{ "v": 1, "tarefas": [], "habitos": "x" }'),
    @('raiz que é lista', '[ 1, 2 ]'),
    @('vazio', '')
)) {
    Clean-Folder
    Put-File $case[1]
    $null = Get-List
    $null = Do-Save @((New-TaskRow 'x')) @()
    Check "ilegível ($($case[0])): copia e segue" @((Backups).Count, @((Disk).tarefas).Count) @(1, 1)
}
# item torto dentro de arquivo bom
Clean-Folder
$goodId = New-Id
Put-File ("{ `"v`": 1, `"tarefas`": [ { `"id`": `"$goodId`", `"texto`": `"fica`", `"dia`": `"2026-12-29`", `"hora`": `"`", `"avisarEm`": 0, `"feitaDia`": `"`" }, { `"id`": `"ABC`", `"texto`": `"torta`", `"dia`": `"2026-12-29`", `"hora`": `"`", `"avisarEm`": 0, `"feitaDia`": `"`" }, { `"id`": `"$(New-Id)`", `"texto`": `"`", `"dia`": `"2026-12-29`", `"hora`": `"`", `"avisarEm`": 0, `"feitaDia`": `"`" } ], `"habitos`": [ { `"id`": `"$(New-Id)`", `"texto`": `"hábito torto`", `"dias`": 0, `"ultimo`": `"`", `"seguidos`": 0, `"antesUltimo`": `"`", `"antesSeguidos`": 0 } ] }")
$tornBytes = Disk-Bytes
$list = Get-List
Check 'item torto: lista só os bons' @($list.ok, @($list.tasks).Count, @($list.habits).Count, $list.tasks[0].text) @($true, 1, 0, 'fica')
$null = Do-Save @((New-TaskRow 'nova')) @()
$bk = Backups
Check 'item torto: a cópia do arquivo original sai antes da primeira gravação' @($bk.Count, (Same-Bytes $tornBytes ([IO.File]::ReadAllBytes($bk[0].FullName)))) @(1, $true)
# se a cópia falhar, não grava
Clean-Folder
Put-File '{ quebrado'
$null = Get-List
$brokenBytes = Disk-Bytes
$holder = [IO.File]::Open($FILE, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)   # preso: a cópia não consegue ler
try { $r = Do-Save @((New-TaskRow 'x')) @() } finally { $holder.Dispose() }
Check 'cópia que falha: não grava e responde io' @((Result-Line $r), (Same-Bytes $brokenBytes (Disk-Bytes)), (Backups).Count) @('False/io', $true, 0)

# ----- arquivo preso -----
Clean-Folder
$ta = New-TaskRow 'antiga um'
$null = Do-Save @($ta, (New-TaskRow 'antiga dois')) @()
$beforeBytes = Disk-Bytes
$holder = [IO.File]::Open($FILE, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
try {
    $r = Do-Save @((New-TaskRow 'tentativa com o arquivo preso')) @()
    $resultLine = Result-Line $r
    $tmpLeft = [IO.File]::Exists("$FILE.tmp")
} finally { $holder.Dispose() }
Check 'preso (lista já em memória): gravar responde io, sem .tmp sobrando' @($resultLine, $tmpLeft) @('False/io', $false)
Check 'preso: o disco ficou intacto e a memória não mudou' @((Same-Bytes $beforeBytes (Disk-Bytes)), @($script:tasksList).Count) @($true, 2)
$r = Do-Save @($ta, (New-TaskRow 'agora solto')) @()
Check 'depois de solto: grava' @((Result-Line $r), @((Disk).tarefas).Count) @('True/', 2)
# preso antes da primeira leitura
Restart-Tasks
$holder = [IO.File]::Open($FILE, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
try {
    $list = Get-List
    $listOk = @($list.type, $list.ok, @($list.tasks).Count, @($list.habits).Count)
    $saveLine = Result-Line (Do-Save @((New-TaskRow 'x')) @())
} finally { $holder.Dispose() }
Check 'preso antes de ler: tasks vem com ok false e listas vazias (não é o vazio de verdade)' $listOk @('tasks', $false, 0, 0)
Check 'preso antes de ler: gravar responde io' $saveLine 'False/io'
$list = Get-List
Check 'solto: o próximo pedido lê de novo, com a lista de antes' @($list.ok, @($list.tasks).Count) @($true, 2)

# ----- .tmp abandonado -----
Clean-Folder
$null = Do-Save @((New-TaskRow 'primeira')) @()
[IO.File]::WriteAllText("$FILE.tmp", 'lixo de uma queda de energia')
$r = Do-Save @((New-TaskRow 'segunda')) @()
Check '.tmp abandonado não atrapalha' @((Result-Line $r), @((Disk).tarefas).Count, [IO.File]::Exists("$FILE.tmp")) @('True/', 1, $false)
Clean-Folder
[IO.File]::WriteAllText("$FILE.tmp", 'lixo sem o arquivo principal')
$r = Do-Save @((New-TaskRow 'sem principal')) @()
Check '.tmp abandonado sem o arquivo principal também não atrapalha' @((Result-Line $r), @((Disk).tarefas).Count) @('True/', 1)

# ----- sentinela: o texto nunca vai ao log -----
Clean-Folder
$logAll = New-Object System.Collections.Generic.List[string]
$null = Do-Save @((New-TaskRow 'SEGREDO-TAREFA-1 <b>')) @((New-HabitRow 'SEGREDO-HABITO'));    $logAll.AddRange($script:logLines)
$null = Do-Save @((New-TaskRow ('SEGREDO-LONGA ' + ('a' * 121)))) @();                          $logAll.AddRange($script:logLines)
$null = Do-Save @((Mut (New-TaskRow 'SEGREDO-ID') 'id' 'SEGREDO-ID')) @();                     $logAll.AddRange($script:logLines)
$null = Do-SaveJson '{"type":"tasksSave","seq":1,"tasks":"SEGREDO-NAO-E-LISTA","habits":[]}';  $logAll.AddRange($script:logLines)
Restart-Tasks
Put-File '{ "v": 1, "tarefas": [ { "id": "SEGREDO-ARQUIVO-QUEBRADO'
$null = Get-List;                                                                               $logAll.AddRange($script:logLines)
$null = Do-Save @((New-TaskRow 'SEGREDO-TAREFA-3')) @();                                        $logAll.AddRange($script:logLines)
$holder = [IO.File]::Open($FILE, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
try { $null = Do-Save @((New-TaskRow 'SEGREDO-TAREFA-PRESA')) @(); $logAll.AddRange($script:logLines); Restart-Tasks; $null = Get-List; $logAll.AddRange($script:logLines) } finally { $holder.Dispose() }
Check 'sentinela: nenhuma palavra SEGREDO no log (tarefa, hábito, id, erro, arquivo quebrado, arquivo preso)' (@($logAll | Where-Object { $_ -match 'SEGREDO' }).Count) 0
Check 'sentinela: o log registrou os eventos (não é um log vazio)' ($logAll.Count -gt 0) $true
Check 'sentinela: o log só traz o tipo do erro ou texto fixo' (@($logAll | Where-Object { $_ -notmatch '^Tarefas \((ler|copiar|gravar|guardar)\): ' }).Count) 0

Remove-Item -LiteralPath $DATA -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures -gt 0) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo" -ForegroundColor Green
exit 0
