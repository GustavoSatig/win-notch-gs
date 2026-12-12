# Teste da busca de arquivos (file-search.cs e file-search.ps1): as partes puras (palavras, SQL, caminho, tipo, exclusão, nota), a consulta real ao índice
# do Windows (SÓ LEITURA, com uma palavra comum), o host com o Windows simulado (seq, ids, abridor falso) e a PRIVACIDADE: o texto buscado nunca vai para o log.
# NUNCA abre arquivo de verdade: o abridor é trocado por um que só anota, e o Reveal (Explorer) não é chamado em lugar nenhum.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\busca-arquivos.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:logged = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]
$script:opened = New-Object System.Collections.Generic.List[string]
$script:calls = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog($msg) { $script:logged.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function Set-KeyboardMode([bool]$on, [switch]$NoRestore) { $script:calls.Add("Set-KeyboardMode:$on") }
function Import-HostFunctions([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $texts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text })
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}

# ---------- 0. O C# compila (C# 5 do powershell.exe) ----------
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'file-search.cs'))) -ReferencedAssemblies System.Data
$S = [Notch2.Files.Search]
Check 'constantes: 4 palavras de até 30, mínimo 2, 60 linhas, 12 itens' @($S::MaxWords, $S::MaxWordLength, $S::MinChars, $S::RowsMax, $S::ResultsMax) @(4, 30, 2, 60, 12)

# ---------- 1. Words e BuildQuery: o texto nunca vira SQL ----------
function Words([string]$t) { @($S::Words($t)) }
Check 'palavras: duas palavras simples' (Words 'relatorio mensal') @('relatorio', 'mensal')
Check 'palavras: acento e maiúscula ficam' (Words 'Relatório  MAIO') @('Relatório', 'MAIO')
Check 'palavras: pontuação separa (relatorio-2024.final)' (Words 'relatorio-2024.final') @('relatorio', '2024', 'final')
Check 'palavras: vazio, espaços e só símbolos não dão palavra' @((Words '').Count, (Words '   ').Count, (Words "';--%_[]""").Count, @($S::Words($null)).Count) @(0, 0, 0, 0)
Check 'palavras: no máximo 4' (Words 'a1 b2 c3 d4 e5 f6') @('a1', 'b2', 'c3', 'd4')
Check 'palavras: até 30 caracteres cada (a de 40 é cortada)' (@(Words ('x' * 40))[0].Length) 30
Check 'palavras: CharCount soma letras e números' @($S::CharCount([string[]]@('ab', 'cde')), $S::CharCount($null), $S::CharCount([string[]]@())) @(5, 0, 0)

# Entradas de injeção: nada além de letras e números sobrevive; o SQL tem só as aspas e os % do modelo
$evil = @(
    "x'; DROP TABLE SYSTEMINDEX; --",
    "a' OR '1'='1",
    "100% _ a_b %%",
    'a" OR "b"="b',
    "a--b",
    "[a-z]*",
    "x') UNION SELECT System.ItemUrl FROM SYSTEMINDEX WHERE ('1'='1",
    "a\b/c:d",
    "a`0b",
    "a`nb;c"
)
foreach ($t in $evil) {
    $w = [string[]]@($S::Words($t))
    $q = $S::BuildQuery($w)
    $label = ($t -replace "`0", '\0' -replace "`n", '\n')
    if ($w.Count -eq 0) { Check "injeção [$label]: sem palavra, sem consulta" ($null -eq $q) $true; continue }
    $operands = @([regex]::Matches($q, "LIKE '%([^'%]*)%'") | ForEach-Object { $_.Groups[1].Value })
    Check "injeção [$label]: cada operando do LIKE é uma palavra só de letras e números" (@($operands | Where-Object { $_ -match '^[\p{L}\p{N}]+$' }).Count) $w.Count
    Check "injeção [$label]: aspas = 2 do SCOPE + 2 por palavra" ([regex]::Matches($q, "'").Count) (2 + 2 * $w.Count)
    Check "injeção [$label]: % = 2 por palavra" ([regex]::Matches($q, '%').Count) (2 * $w.Count)
    Check "injeção [$label]: sem --, ponto e vírgula, aspas duplas, colchete nem _ no SQL" ($q -match '--|;|"|\[|\]|_') $false
}
$q = $S::BuildQuery([string[]]@('relat', 'mensal'))
Check 'SQL: o modelo do plano (TOP 60, SCOPE file:, FileName LIKE, ordem pela data)' $q "SELECT TOP 60 System.ItemUrl, System.ItemName, System.Kind, System.DateModified FROM SYSTEMINDEX WHERE SCOPE='file:' AND System.FileName LIKE '%relat%' AND System.FileName LIKE '%mensal%' ORDER BY System.DateModified DESC"
Check 'SQL: nunca System.ItemPathDisplay (vem traduzido)' ($q -match 'ItemPathDisplay') $false
Check 'BuildQuery recusa o que não passou por Words (aspas, espaço, curinga, vazio, 5 palavras, palavra grande)' @(
    ($null -eq $S::BuildQuery([string[]]@("a'b"))), ($null -eq $S::BuildQuery([string[]]@('a b'))), ($null -eq $S::BuildQuery([string[]]@('a%'))), ($null -eq $S::BuildQuery([string[]]@('a_b'))),
    ($null -eq $S::BuildQuery([string[]]@(''))), ($null -eq $S::BuildQuery([string[]]@())), ($null -eq $S::BuildQuery($null)),
    ($null -eq $S::BuildQuery([string[]]@('a', 'b', 'c', 'd', 'e'))), ($null -eq $S::BuildQuery([string[]]@('x' * 31)))) @($true, $true, $true, $true, $true, $true, $true, $true, $true)

# ---------- 2. UrlToPath ----------
Check 'caminho: file:C:/... com espaço e # vira caminho do Windows' ($S::UrlToPath('file:C:/Users/Ana Maria/Meu arquivo #1.txt')) 'C:\Users\Ana Maria\Meu arquivo #1.txt'
Check 'caminho: file:///C:/... (três barras)' ($S::UrlToPath('file:///C:/x/y.txt')) 'C:\x\y.txt'
Check 'caminho: pasta de rede' ($S::UrlToPath('file://srv/share/a b.txt')) '\\srv\share\a b.txt'
Check 'caminho: maiúscula no esquema' ($S::UrlToPath('FILE:D:/dados/z.md')) 'D:\dados\z.md'
Check 'caminho: o que não é caminho de arquivo vira vazio' @($S::UrlToPath(''), $S::UrlToPath($null), $S::UrlToPath('http://x/y'), $S::UrlToPath('file:relativo/x'), $S::UrlToPath('file:C:/a|b'), $S::UrlToPath('mapi://x')) @('', '', '', '', '', '')

# ---------- 3. KindOf e ToMs ----------
function Kind($kinds, [string]$path) { $S::KindOf($kinds, $path) }
Check 'tipo: pasta (System.Kind = folder, sem extensão de arquivo)' (Kind ([string[]]@('folder')) 'C:\Users\x\Downloads') 'folder'
Check 'tipo: .zip e .7z que o índice chama de folder são archive' @((Kind ([string[]]@('folder')) 'C:\a\x.zip'), (Kind ([string[]]@('folder')) 'C:\a\x.7z')) @('archive', 'archive')
Check 'tipo: código por extensão (.ps1, .ts, .json) mesmo com Kind document' @((Kind ([string[]]@('document')) 'C:\a\x.ps1'), (Kind ([DBNull]::Value) 'C:\a\x.ts'), (Kind ([DBNull]::Value) 'C:\a\x.json')) @('code', 'code', 'code')
Check 'tipo: .md sem System.Kind (DBNull) é document pela extensão' (Kind ([DBNull]::Value) 'C:\a\leia.md') 'document'
Check 'tipo: imagem, música e vídeo pelo Kind e pela extensão' @((Kind ([string[]]@('picture')) 'C:\a\x'), (Kind ([DBNull]::Value) 'C:\a\x.PNG'), (Kind ([string[]]@('music')) 'C:\a\x'), (Kind ([DBNull]::Value) 'C:\a\x.flac'), (Kind ([string[]]@('video')) 'C:\a\x'), (Kind ([DBNull]::Value) 'C:\a\x.mkv')) @('picture', 'picture', 'music', 'music', 'video', 'video')
Check 'tipo: programa e desconhecido são other; Kind nulo sem extensão conhecida também' @((Kind ([string[]]@('program')) 'C:\a\x.exe'), (Kind ([DBNull]::Value) 'C:\a\x.zzz'), (Kind $null 'C:\a\x')) @('other', 'other', 'other')
Check 'tipo: caminho com caractere inválido não lança erro' (Kind ([DBNull]::Value) 'C:\a\<x>|.txt') 'document'
$ms = [DateTimeOffset]::new(2026, 9, 14, 17, 33, 9, [TimeSpan]::Zero).ToUnixTimeMilliseconds()
Check 'data: o índice guarda UTC (17:33:09 sem fuso = 17:33:09Z)' ($S::ToMs((New-Object DateTime 2026, 9, 14, 17, 33, 9))) $ms
Check 'data: sem data = -1' @($S::ToMs([DBNull]::Value), $S::ToMs($null)) @(-1, -1)

# ---------- 4. Exclude ----------
function New-Hit([string]$path, [string]$kind = 'document', [long]$ms = 0, [string]$name = $null) {
    $h = New-Object Notch2.Files.Hit
    $h.Path = $path; $h.Kind = $kind; $h.ModifiedMs = $ms
    $h.Name = if ($name) { $name } else { $path.Substring($path.LastIndexOf('\') + 1) }
    $h.Folder = $path.Substring(0, [Math]::Max(0, $path.LastIndexOf('\')))
    $h
}
$excluded = @(
    @('C:\Users\ana\AppData\Local\Temp\a.txt', 'document', $true), @('C:\Users\ana\appdata\x.txt', 'document', $true), @('C:\Users\ana\AppData', 'folder', $true),
    @('C:\dev\app\node_modules\pkg\index.js', 'code', $true), @('C:\dev\app\.git\config', 'document', $true), @('C:\dev\.cp\themes\a.css', 'code', $true),
    @('C:\Users\ana\.config', 'folder', $true), @('C:\$Recycle.Bin\S-1\x.txt', 'document', $true), @('D:\$RECYCLE.BIN\S-1\x.txt', 'document', $true),
    @('C:\Users\ana\Documents\relatorio.docx', 'document', $false), @('C:\dev\.gitignore', 'code', $false), @('C:\Users\ana\Downloads', 'folder', $false),
    @('C:\Users\ana\Documents\app.data\x.txt', 'document', $false), @('C:\Users\ana\Documents\appdata2\x.txt', 'document', $false)
)
foreach ($e in $excluded) { Check "excluir: $($e[0]) ($($e[1]))" ($S::Exclude((New-Hit $e[0] $e[1]))) $e[2] }
Check 'excluir: nulo e sem caminho' @($S::Exclude($null), $S::Exclude((New-Object Notch2.Files.Hit))) @($true, $true)

# ---------- 5. Rank ----------
function Rank([Notch2.Files.Hit[]]$hits, [string[]]$words, [int]$max = 12) { @($S::Rank($hits, $words, $max) | ForEach-Object { $_.Name }) }
$h1 = New-Hit 'C:\a\xrelat.txt' 'document' 900      # só contém (1), a mais nova
$h2 = New-Hit 'C:\a\meu relat.txt' 'document' 500   # começo de palavra (2)
$h3 = New-Hit 'C:\a\relatorio.md' 'document' 100    # começa com o texto (3), a mais velha
$h4 = New-Hit 'C:\a\relat final.md' 'document' 300  # começa com o texto (3), mais nova que a h3
Check 'ordem: começa com o texto > começo de palavra > contém; empate pela data (nova antes)' (Rank @($h1, $h2, $h3, $h4) @('relat')) @('relat final.md', 'relatorio.md', 'meu relat.txt', 'xrelat.txt')
Check 'ordem: sem diferenciar acento nem maiúscula' (Rank @((New-Hit 'C:\a\XRelatório.txt' 'document' 9), (New-Hit 'C:\a\Relatório.txt' 'document' 1)) @('relatorio')) @('Relatório.txt', 'XRelatório.txt')
Check 'ordem: duas palavras somam as notas' (Rank @((New-Hit 'C:\a\mensal relat.txt' 'document' 1), (New-Hit 'C:\a\relat mensal.txt' 'document' 2), (New-Hit 'C:\a\zrelat zmensal.txt' 'document' 9)) @('relat', 'mensal')) @('relat mensal.txt', 'mensal relat.txt', 'zrelat zmensal.txt')
Check 'ordem: empate total fica na ordem do índice' (Rank @((New-Hit 'C:\a\b relat.txt' 'document' 5), (New-Hit 'C:\z\a relat.txt' 'document' 5)) @('relat')) @('b relat.txt', 'a relat.txt')
$many = @(1..30 | ForEach-Object { New-Hit "C:\a\relat$_.txt" 'document' $_ })
Check 'ordem: devolve no máximo `max` itens (12 por padrão)' @((Rank $many @('relat')).Count, (Rank $many @('relat') 5).Count) @(12, 5)
Check 'ordem: lista vazia' ((Rank @() @('relat')).Count) 0

# ---------- 6. ShortFolder e OpensAsReveal ----------
Check 'pasta com ~' @($S::ShortFolder('C:\Users\ana\Downloads\x', 'C:\Users\ana'), $S::ShortFolder('c:\users\ANA', 'C:\Users\ana\'), $S::ShortFolder('C:\Users\anabela\x', 'C:\Users\ana'), $S::ShortFolder('D:\dados', 'C:\Users\ana'), $S::ShortFolder('', 'C:\Users\ana'), $S::ShortFolder('C:\a', '')) @('~\Downloads\x', '~', 'C:\Users\anabela\x', 'D:\dados', '', 'C:\a')
$run = @('a.exe', 'a.msi', 'a.lnk', 'a.bat', 'a.cmd', 'a.ps1', 'a.vbs', 'a.js', 'a.wsf', 'a.hta', 'a.reg', 'a.scr', 'a.com', 'A.EXE', 'a.exe.', 'a.ps1 ', 'a.jar', 'a.url', 'a.cpl')
foreach ($n in $run) { Check "programa/script só mostra na pasta: [$n]" ($S::OpensAsReveal("C:\x\$n")) $true }
foreach ($n in @('a.pdf', 'a.docx', 'a.md', 'a.txt', 'a.png', 'exe', 'a.exe.pdf', 'a', 'a.jsx')) { Check "abre normalmente: [$n]" ($S::OpensAsReveal("C:\x\$n")) $false }

# ---------- 7. Consulta real ao índice (só leitura, palavra comum; sem WSearch o teste avisa e pula) ----------
$wsearch = Get-Service WSearch -ErrorAction SilentlyContinue
$realOk = $false
if ($wsearch -and $wsearch.Status -eq 'Running') {
    $words = [string[]]@($S::Words('relat'))
    $t0 = [Diagnostics.Stopwatch]::StartNew()
    $task = $S::SearchAsync($words)
    Check 'consulta real: termina em até 30 s (a 1ª leva ~2 s: carrega o provedor)' ($task.Wait(30000)) $true
    $first = $t0.ElapsedMilliseconds
    $o = $task.Result
    Check 'consulta real: estado ok ou empty (nunca erro)' ($o.State -in 'ok', 'empty') $true
    Check 'consulta real: sem tipo de erro' ([string]$o.ErrorType) ''
    Check 'consulta real: no máximo 12 itens' ($o.Items.Count -le 12) $true
    Check 'consulta real: Found não passa de 60' ($o.Found -le 60) $true
    $good = @($o.Items | Where-Object { ($_.Path -match '^([A-Za-z]:\\|\\\\)') -and $_.Name -and ($_.Kind -in 'folder', 'document', 'picture', 'music', 'video', 'code', 'archive', 'other') -and -not $S::Exclude($_) })
    Check 'consulta real: todo item tem caminho completo, nome, tipo válido e não é lixo de sistema' $good.Count $o.Items.Count
    Check 'consulta real: o nome de cada item contém a palavra (sem diferenciar maiúscula)' (@($o.Items | Where-Object { ($_.Name.Normalize('FormD') -replace '\p{Mn}', '') -like '*relat*' }).Count) $o.Items.Count
    $t1 = [Diagnostics.Stopwatch]::StartNew()
    $o2 = $S::SearchAsync($words).Result
    Write-Host "      (1ª consulta $first ms; a 2ª $($t1.ElapsedMilliseconds) ms com $($o2.Items.Count) itens)"
    Check 'consulta real: a 2ª, com a conexão já quente, leva menos de 5 s' ($t1.ElapsedMilliseconds -lt 5000) $true
    $evilOut = $S::SearchAsync([string[]]@($S::Words("zqx' OR 1=1 --"))).Result
    Check "consulta real: texto de injeção não dá erro (só ok ou vazio)" ($evilOut.State -in 'ok', 'empty') $true
    $realOk = $true
} else { Write-Host 'pulado: serviço Windows Search parado nesta máquina (consulta real)' -ForegroundColor Yellow }
$short = $S::SearchAsync([string[]]@('a')).Result
Check 'consulta: menos de 2 caracteres não consulta (empty, sem tipo de erro)' @($short.State, [string]$short.ErrorType, $short.Items.Count) @('empty', '', 0)

# ---------- 8. O host com o Windows simulado (nada abre de verdade) ----------
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'file-search.ps1') @('Send-FileResults', 'Start-FileSearch', 'Complete-FileSearch', 'Open-FileResult', 'Open-FileItem', 'Invoke-FileSearchAction'))) { . $b }
$FILE_TEXT_MAX = 80
$script:fileTask = $null; $script:fileItems = @{}; $script:fileLastState = ''
$script:fileOpener = { param([string]$path, [string]$action) $script:opened.Add("$action|$path") }   # nunca abre: só anota
$fileTimer = New-Object psobject
$fileTimer | Add-Member -MemberType ScriptMethod -Name Start -Value { $script:calls.Add('fileTimer.Start') }
$fileTimer | Add-Member -MemberType ScriptMethod -Name Stop -Value { $script:calls.Add('fileTimer.Stop') }
function Reset-Fakes { $script:logged.Clear(); $script:sent.Clear(); $script:opened.Clear(); $script:calls.Clear() }
function New-DoneTask($outcome) {
    $tcs = New-Object 'System.Threading.Tasks.TaskCompletionSource[Notch2.Files.Outcome]'
    $tcs.SetResult($outcome)
    $tcs.Task
}
function New-Outcome([string]$state, $hits, [int]$found = 0) {
    $o = New-Object Notch2.Files.Outcome
    $o.State = $state; $o.Items = [Notch2.Files.Hit[]]@($hits); $o.Found = $found; $o.Ms = 42
    $o
}
$realProfile = $env:USERPROFILE
$env:USERPROFILE = 'C:\Users\Teste'
try {
    # 8.1 vazio cancela e esquenta; 1 letra responde vazio sem consultar; seq ruim é ignorado
    Reset-Fakes
    $script:fileItems = @{ velho = @{ path = 'C:\x'; kind = 'document' } }
    Invoke-FileSearchAction ([pscustomobject]@{ type = 'fileSearch'; seq = 1; text = '' })
    Check 'texto vazio: cancela (para o timer, esquece os ids) e não responde nada' @(($script:calls -join ','), $script:sent.Count, $script:fileItems.Count, ($null -eq $script:fileTask)) @('fileTimer.Stop', 0, 0, $true)
    Reset-Fakes
    Invoke-FileSearchAction ([pscustomobject]@{ type = 'fileSearch'; seq = 2; text = 'a' })
    $m = $script:sent[0]
    Check '1 letra: responde empty com o mesmo seq e sem consultar' @($m.type, $m.seq, $m.state, @($m.items).Count, ($null -eq $script:fileTask)) @('fileResults', 2, 'empty', 0, $true)
    Reset-Fakes
    Invoke-FileSearchAction ([pscustomobject]@{ type = 'fileSearch'; seq = 'abc'; text = 'relat' })
    Invoke-FileSearchAction ([pscustomobject]@{ type = 'fileSearch'; seq = $null; text = 'relat' })
    Check 'seq que não é número: ignorado' @($script:sent.Count, ($null -eq $script:fileTask), $script:logged.Count) @(0, $true, 0)

    # 8.2 resultado: ids, pasta com ~, campos exatos, JSON
    Reset-Fakes
    $hits = @(
        (New-Hit 'C:\Users\Teste\Downloads\relatorio.pdf' 'document' 1000),
        (New-Hit 'C:\Users\Teste\Downloads\setup relat.exe' 'other' 900),
        (New-Hit 'D:\dados\relat.ps1' 'code' -1),
        (New-Hit 'C:\Users\Teste\Documents\relatorios' 'folder' 800)
    )
    $script:fileTask = @{ seq = 7; task = (New-DoneTask (New-Outcome 'ok' $hits 9)) }
    Complete-FileSearch $script:fileTask
    $m = $script:sent[0]
    Check 'resultado: tipo, seq, estado e 4 itens' @($m.type, $m.seq, $m.state, @($m.items).Count) @('fileResults', 7, 'ok', 4)
    Check 'resultado: ids f<seq>-<n> na ordem' (@($m.items | ForEach-Object { $_.id }) -join ',') 'f7-0,f7-1,f7-2,f7-3'
    Check 'resultado: campos exatos (id, name, folder, kind, modified)' (@($m.items[0].Keys | Sort-Object) -join ',') 'folder,id,kind,modified,name'
    Check 'resultado: pasta com ~ só dentro do perfil' @($m.items[0].folder, $m.items[2].folder, $m.items[3].folder) @('~\Downloads', 'D:\dados', '~\Documents')
    Check 'resultado: sem data = null; com data = ms' @(($null -eq $m.items[2].modified), $m.items[0].modified) @($true, 1000)
    Check 'resultado: o cache de ids guarda caminho e tipo' @($script:fileItems['f7-1'].path, $script:fileItems['f7-1'].kind) @('C:\Users\Teste\Downloads\setup relat.exe', 'other')
    $json = $m | ConvertTo-Json -Compress -Depth 5
    $back = $json | ConvertFrom-Json
    Check 'resultado: vai para JSON e volta (4 itens, modified null no 3º)' @(@($back.items).Count, ($null -eq $back.items[2].modified)) @(4, $true)
    Check 'resultado: o log tem só quantidade e tempo' ($script:logged -join '|') 'Arquivos: 4 de 9 em 42 ms'
    $one = $hits[0..0]
    Reset-Fakes
    Complete-FileSearch @{ seq = 8; task = (New-DoneTask (New-Outcome 'ok' $one 1)) }
    Check 'resultado com 1 item continua sendo lista no JSON' ((($script:sent[0] | ConvertTo-Json -Compress -Depth 5) -match '"items":\[\{')) $true

    # 8.3 abrir: só ids do último resultado; programa e script viram "mostrar na pasta"
    Reset-Fakes
    Complete-FileSearch @{ seq = 9; task = (New-DoneTask (New-Outcome 'ok' $hits 4)) }
    Reset-Fakes
    Invoke-FileSearchAction ([pscustomobject]@{ type = 'fileOpen'; id = 'f9-0'; action = 'open' })
    Invoke-FileSearchAction ([pscustomobject]@{ type = 'fileOpen'; id = 'f9-0'; action = 'reveal' })
    Invoke-FileSearchAction ([pscustomobject]@{ type = 'fileOpen'; id = 'f9-1'; action = 'open' })
    Invoke-FileSearchAction ([pscustomobject]@{ type = 'fileOpen'; id = 'f9-2'; action = 'open' })
    Invoke-FileSearchAction ([pscustomobject]@{ type = 'fileOpen'; id = 'f9-3'; action = 'open' })
    Check 'abrir: pdf abre; reveal mostra; .exe e .ps1 só mostram na pasta; pasta abre' ($script:opened -join ';') 'open|C:\Users\Teste\Downloads\relatorio.pdf;reveal|C:\Users\Teste\Downloads\relatorio.pdf;reveal|C:\Users\Teste\Downloads\setup relat.exe;reveal|D:\dados\relat.ps1;open|C:\Users\Teste\Documents\relatorios'
    Check 'abrir: tira o teclado do notch antes (5 vezes)' (@($script:calls | Where-Object { $_ -eq 'Set-KeyboardMode:False' }).Count) 5
    Reset-Fakes
    foreach ($bad in @(@('f9-99', 'open'), @('', 'open'), @('../x', 'open'), @('f9-0', 'delete'), @('f9-0', ''), @('f9-0', 'OPEN'), @('f8-0', 'open'), @('C:\Windows\notepad.exe', 'open'))) {
        Invoke-FileSearchAction ([pscustomobject]@{ type = 'fileOpen'; id = $bad[0]; action = $bad[1] })
    }
    Check 'abrir: id desconhecido, vazio, de resultado velho, caminho solto ou ação ruim = nada abre' @($script:opened.Count, $script:calls.Count) @(0, 0)
    Check 'abrir: cada recusa deixa só uma linha genérica no log' (@($script:logged | Where-Object { $_ -eq 'Arquivos: pedido de abrir recusado' }).Count) 8
    # um resultado novo troca os ids: o id do resultado anterior deixa de abrir
    Complete-FileSearch @{ seq = 10; task = (New-DoneTask (New-Outcome 'ok' @($hits[0]) 1)) }
    Reset-Fakes
    Invoke-FileSearchAction ([pscustomobject]@{ type = 'fileOpen'; id = 'f9-0'; action = 'open' })
    Invoke-FileSearchAction ([pscustomobject]@{ type = 'fileOpen'; id = 'f10-0'; action = 'open' })
    Check 'abrir: depois de um resultado novo só valem os ids dele' ($script:opened -join ';') 'open|C:\Users\Teste\Downloads\relatorio.pdf'

    # 8.4 pergunta nova troca a velha (seq velho nunca é respondido)
    Reset-Fakes
    $real = New-DoneTask (New-Outcome 'empty' @() 0)
    $script:fileTask = @{ seq = 11; task = $real }
    Invoke-FileSearchAction ([pscustomobject]@{ type = 'fileSearch'; seq = 12; text = 'relatorio' })
    Check 'pergunta nova: só a mais nova fica pendente (seq 12) e o timer liga' @($script:fileTask.seq, ($script:calls -contains 'fileTimer.Start')) @(12, $true)
    [void]$script:fileTask.task.Wait(30000)
    $script:fileTask = $null

    # 8.5 estados de falha: unavailable e error (com o tipo da exceção, nunca a mensagem)
    Reset-Fakes
    $un = New-Outcome 'unavailable' @() 0; $un.ErrorType = 'OleDbException'
    Complete-FileSearch @{ seq = 13; task = (New-DoneTask $un) }
    Complete-FileSearch @{ seq = 14; task = (New-DoneTask $un) }
    Check 'unavailable: manda o estado, sem itens' @($script:sent[0].state, @($script:sent[0].items).Count, $script:sent[0].seq) @('unavailable', 0, 13)
    Check 'unavailable repetido: uma linha de log só (mudança de estado)' (@($script:logged | Where-Object { $_ -like 'Arquivos: busca unavailable*' }).Count) 1
    Reset-Fakes
    $MARK = 'zqxsentinela91'
    $tcs = New-Object 'System.Threading.Tasks.TaskCompletionSource[Notch2.Files.Outcome]'
    $tcs.SetException((New-Object InvalidOperationException "falhou procurando $MARK"))
    Complete-FileSearch @{ seq = 15; task = $tcs.Task }
    Check 'consulta que falha: estado error sem itens' @($script:sent[0].state, @($script:sent[0].items).Count) @('error', 0)
    Check 'consulta que falha: o log tem o TIPO da exceção, nunca a mensagem' ($script:logged -join '|') 'Arquivos: busca error (InvalidOperationException)'

    # 8.6 privacidade: o texto buscado não aparece no log em nenhum caminho (consulta real, vazio, curta, injeção)
    Reset-Fakes
    foreach ($text in @($MARK, "$MARK' OR 1=1 --", "x $MARK", 'a')) {
        Invoke-FileSearchAction ([pscustomobject]@{ type = 'fileSearch'; seq = 20; text = $text })
        if ($script:fileTask) { [void]$script:fileTask.task.Wait(30000); Complete-FileSearch $script:fileTask; $script:fileTask = $null }
    }
    Check 'privacidade: o texto buscado não está em nenhuma linha do log' (@($script:logged | Where-Object { $_ -match $MARK }).Count) 0
    if ($realOk) { Check 'privacidade: a consulta real de um texto que não existe volta empty' (@($script:sent | Where-Object { $_.state -eq 'empty' }).Count) ($script:sent.Count) }
    Check 'privacidade: o texto buscado não está no que vai para a interface' (@($script:sent | Where-Object { ($_ | ConvertTo-Json -Compress -Depth 5) -match $MARK }).Count) 0

    # 8.7 consulta real de ponta a ponta pelo host (só leitura; o abridor continua falso)
    if ($realOk) {
        Reset-Fakes
        Invoke-FileSearchAction ([pscustomobject]@{ type = 'fileSearch'; seq = 30; text = 'relat' })
        Check 'host real: a pergunta vira tarefa pendente e liga o timer' @($script:fileTask.seq, ($script:calls -contains 'fileTimer.Start')) @(30, $true)
        [void]$script:fileTask.task.Wait(30000)
        Complete-FileSearch $script:fileTask
        $script:fileTask = $null
        $m = $script:sent[0]
        Check 'host real: respondeu fileResults seq 30 ok/empty' @($m.type, $m.seq, ($m.state -in 'ok', 'empty')) @('fileResults', 30, $true)
        Check 'host real: cada item tem id do cache e kind válido' (@($m.items | Where-Object { $script:fileItems.ContainsKey($_.id) -and $_.kind -in 'folder', 'document', 'picture', 'music', 'video', 'code', 'archive', 'other' }).Count) (@($m.items).Count)
        Check 'host real: nenhuma linha de log tem o texto' (@($script:logged | Where-Object { $_ -match 'relat' }).Count) 0
    }
} finally { $env:USERPROFILE = $realProfile }

# ---------- 9. Ligação (texto): a lista do bundle, o módulo dono das mensagens, a capacidade e o despacho ----------
$notchText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1'))
Check 'notch2.ps1 carrega o file-search.ps1 depois do apps.ps1' ($notchText.IndexOf("'apps.ps1'") -ge 0 -and $notchText.IndexOf("'file-search.ps1'") -gt $notchText.IndexOf("'apps.ps1'")) $true
Check 'notch2.ps1 despacha fileSearch e fileOpen para Invoke-FileSearchAction' ($notchText -match "\{ \`$_ -in 'fileSearch', 'fileOpen' \} \{ Invoke-FileSearchAction \`$msg \}") $true
$bundleText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'cs-bundle.ps1'))
Check 'cs-bundle.ps1 compila o file-search.cs junto e pede System.Data' @(($bundleText -match "'file-search\.cs'"), ($bundleText -match "\`$CS_BUNDLE_REFS \+= 'System\.Data'")) @($true, $true)
$modulesText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'modules.ps1'))
Check 'modules.ps1: fileSearch e fileOpen são do módulo apps' @(($modulesText -match "fileSearch = 'apps'"), ($modulesText -match "fileOpen = 'apps'")) @($true, $true)
$capsText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'capabilities.ps1'))
Check 'capabilities.ps1: detector fileSearch pelo tipo Notch2.Files.Search' ($capsText -match "fileSearch\s+=\s+\{ \[bool\]\('Notch2\.Files\.Search' -as \[type\]\)") $true

Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) FALHA(S)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
exit 0
