# Teste do capturador da tela do celular (phone\tela.ps1 + tela.cs) com o capturador DE VERDADE, numa pasta de dados temporária.
# Captura a tela real do PC (só em memória: confere o JPEG lá mesmo), mas não grava nenhuma imagem, não abre janela e não mexe no sistema.
# Confere: quadro JPEG (FFD8..FFD9, lado <= 1600, não preto), "igual", pedidos ruins, tela não autorizada, parada ao apagar o tela.ativa,
# ao vencer, com outra sessão, com modo-jogo.ativo, com o pai morto e com o stdin fechado (< 2 s), e que nada novo ficou no %TEMP% nem na pasta de dados.
# Recorte (zoom nítido, `f 0 1280 55 x y w h`): cabeçalho JPGR de 8 bytes, tamanho, proporção, o "igual" do recorte e os pedidos de recorte inválidos (ERRO).
# Imprime os ms por quadro (pior caso: todo quadro é novo) e a CPU do capturador a 2 quadros por segundo.
# Controle (mouse e teclado): SÓ o `m` mexe de verdade (o ponteiro vai ao ponto certo, conferido com GetCursorPos, e é devolvido ao fim); clique, roda,
# texto e tecla só são testados nas RECUSAS (sem controle, pedido ruim, anti-cheat fingido, jogo), então nada é clicado nem digitado. Confere também a pausa
# por input local (o teste mexe o ponteiro por fora), o limite de 30 por segundo, a ordem das respostas e o tamanho das estruturas do SendInput.
# NÃO mexa no mouse durante o teste (uns 15 s): o capturador entende como input local e pausa.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\phone\testes\capturador-real.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
Add-Type -AssemblyName System.Drawing
$TELA_PS1 = Join-Path (Split-Path $PSScriptRoot -Parent) 'tela.ps1'
$POWERSHELL = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$IMAGE_RE = '\.(jpe?g|png|bmp|gif|webp)$'
$script:failures = 0

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

# ---------- pasta de dados temporária e fotografia do que já existe ----------
$DATA = Join-Path ([IO.Path]::GetTempPath()) ('notch-tela-teste-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
[void](New-Item -ItemType Directory -Path (Join-Path $DATA 'celular'))
$AUTH = Join-Path $DATA 'celular\tela.ativa'
$GAME = Join-Path $DATA 'modo-jogo.ativo'
$REAL_DATA = Join-Path $env:LOCALAPPDATA 'gustavo-notch'
# O %TEMP% desta máquina tem milhares de itens: só o primeiro nível (é onde o Add-Type deixaria o que cria)
function Get-TopLevel([string]$dir) { if ([IO.Directory]::Exists($dir)) { @([IO.Directory]::GetFileSystemEntries($dir)) } else { @() } }
# Na pasta de dados do notch de verdade (que o notch real também usa), só as imagens
function Get-Images([string]$dir) {
    if (-not [IO.Directory]::Exists($dir)) { return @() }
    @([IO.Directory]::EnumerateFiles($dir, '*', [IO.SearchOption]::AllDirectories) | Where-Object { $_ -match $IMAGE_RE })
}
$tempBefore = Get-TopLevel ([IO.Path]::GetTempPath())
$realImagesBefore = Get-Images $REAL_DATA

function New-SessionId { [guid]::NewGuid().ToString('n').Substring(0, 16) }
function Write-Auth([string]$session, [int]$screen = 0, [int]$seconds = 60, [bool]$control = $false) {
    $until = [DateTime]::UtcNow.AddSeconds($seconds).ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'")
    $json = @{ v = 1; sessao = $session; tela = $screen; inicio = [DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'"); ate = $until; controle = $control } | ConvertTo-Json -Compress
    $tmp = "$AUTH.tmp"
    [IO.File]::WriteAllText($tmp, $json, (New-Object Text.UTF8Encoding $false))
    Move-Item -LiteralPath $tmp -Destination $AUTH -Force
}

# Abre o capturador como a ponte abre: janela escondida, stdin e stdout em pipe, stderr descartado
function Start-Capturer([string]$session, [int]$parentPid, [hashtable]$environment = @{}) {
    $psi = New-Object Diagnostics.ProcessStartInfo
    foreach ($k in $environment.Keys) { $psi.EnvironmentVariables[$k] = [string]$environment[$k] }
    $psi.FileName = $POWERSHELL
    $psi.Arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$TELA_PS1`" -Sessao $session -Dados `"$DATA`" -Pai $parentPid"
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.WindowStyle = 'Hidden'
    $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $proc = [Diagnostics.Process]::Start($psi)
    $null = $proc.StandardError.BaseStream.CopyToAsync([IO.Stream]::Null)   # descarta o stderr sem travar o filho
    @{ proc = $proc; stdin = $proc.StandardInput.BaseStream; stdout = $proc.StandardOutput.BaseStream }
}

function Read-Exact($stream, [int]$count, [int]$timeoutMs) {
    $buf = New-Object byte[] $count
    $off = 0
    while ($off -lt $count) {
        $task = $stream.ReadAsync($buf, $off, $count - $off)
        if (-not $task.Wait($timeoutMs)) { return $null }
        if ($task.Result -le 0) { return $null }
        $off += $task.Result
    }
    , $buf
}
# Uma resposta: @{ tag; data; len }, ou $null se não veio em $timeoutMs
function Read-Reply($cap, [int]$timeoutMs = 10000) {
    $head = Read-Exact $cap.stdout 8 $timeoutMs
    if (-not $head) { return $null }
    $len = ([int]$head[4] -shl 24) -bor ([int]$head[5] -shl 16) -bor ([int]$head[6] -shl 8) -bor [int]$head[7]
    $data = if ($len -gt 0) { Read-Exact $cap.stdout $len $timeoutMs } else { New-Object byte[] 0 }
    @{ tag = [Text.Encoding]::ASCII.GetString($head, 0, 4); data = $data; len = $len; ms = 0.0 }
}
function Send-Line($cap, [string]$line) {
    $bytes = [Text.Encoding]::ASCII.GetBytes($line + "`n")
    $cap.stdin.Write($bytes, 0, $bytes.Length); $cap.stdin.Flush()
}
# Pede um quadro e mede o tempo até a resposta inteira
function Get-Frame($cap, [string]$request, [int]$timeoutMs = 10000) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    Send-Line $cap $request
    $r = Read-Reply $cap $timeoutMs
    $sw.Stop()
    if ($r) { $r.ms = $sw.Elapsed.TotalMilliseconds }
    $r
}
function Get-Tag($r) { if ($r) { $r.tag } else { 'sem resposta' } }
function Stop-Capturer($cap) { try { if (-not $cap.proc.HasExited) { $cap.proc.Kill() } } catch {}; try { $cap.proc.Dispose() } catch {} }
function Wait-Exit($cap, [int]$ms) { $cap.proc.WaitForExit($ms) }

# Largura e altura de um JPEG (marcador SOFn); $null se não achar
function Get-JpegSize([byte[]]$b) {
    $i = 2
    while ($i + 9 -lt $b.Length) {
        if ($b[$i] -ne 0xFF) { return $null }
        $m = $b[$i + 1]
        if ($m -ge 0xC0 -and $m -le 0xCF -and $m -ne 0xC4 -and $m -ne 0xC8 -and $m -ne 0xCC) {
            return @{ h = ([int]$b[$i + 5] -shl 8) -bor $b[$i + 6]; w = ([int]$b[$i + 7] -shl 8) -bor $b[$i + 8] }
        }
        $i += 2 + (([int]$b[$i + 2] -shl 8) -bor $b[$i + 3])
    }
    $null
}
# Decodifica na memória e mede o brilho de uma amostra de pixels (preto total = GDI preto)
function Get-JpegBrightness([byte[]]$b) {
    $ms = New-Object IO.MemoryStream (, $b)
    $img = New-Object Drawing.Bitmap $ms
    try {
        $sum = 0.0; $sum2 = 0.0; $n = 0
        $stepY = [math]::Max(1, [int]($img.Height / 24)); $stepX = [math]::Max(1, [int]($img.Width / 40))
        for ($y = 0; $y -lt $img.Height; $y += $stepY) {
            for ($x = 0; $x -lt $img.Width; $x += $stepX) {
                $c = $img.GetPixel($x, $y); $v = 0.299 * $c.R + 0.587 * $c.G + 0.114 * $c.B
                $sum += $v; $sum2 += $v * $v; $n++
            }
        }
        $mean = $sum / $n
        @{ mean = $mean; sd = [math]::Sqrt([math]::Max(0.0, $sum2 / $n - $mean * $mean)) }
    } finally { $img.Dispose(); $ms.Dispose() }
}

# Ponteiro e tamanho da tela principal em pixels FÍSICOS (o processo do teste também precisa ser "per-monitor v2", como o capturador)
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TestCursor {
    [StructLayout(LayoutKind.Sequential)] public struct PT { public int X; public int Y; }
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out PT point);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
    public static void Aware() { try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (Exception) { } }
    public static int[] Get() { PT p; GetCursorPos(out p); return new int[] { p.X, p.Y }; }
    public static void Set(int x, int y) { SetCursorPos(x, y); }
    public static int[] Primary() { return new int[] { GetSystemMetrics(0), GetSystemMetrics(1) }; }
}
'@
[TestCursor]::Aware()
function Get-Cursor { $c = [TestCursor]::Get(); @{ x = $c[0]; y = $c[1] } }
function Test-Near($actual, [int]$expectedX, [int]$expectedY, [int]$tolerance = 1) { [math]::Abs($actual.x - $expectedX) -le $tolerance -and [math]::Abs($actual.y - $expectedY) -le $tolerance }
# Uma linha de controle e a sua resposta: @{ tag; text } (os dados em ASCII)
function Send-Input($cap, [string]$line, [int]$timeoutMs = 5000) {
    Send-Line $cap $line
    $r = Read-Reply $cap $timeoutMs
    if (-not $r) { return @{ tag = 'sem resposta'; text = '' } }
    @{ tag = $r.tag; text = [Text.Encoding]::ASCII.GetString([byte[]]$r.data) }
}

$caps = New-Object System.Collections.Generic.List[object]
$cursorStart = Get-Cursor
try {
    # ----- 1. quadros -----
    $session = New-SessionId
    Write-Auth $session 0 120
    $cap = Start-Capturer $session $PID; $caps.Add($cap)
    $first = Get-Frame $cap 'f 0 1600 55' 20000
    Check 'primeiro quadro: veio JPEG' (Get-Tag $first) 'JPEG'
    if ($first -and $first.tag -eq 'JPEG') {
        $d = [byte[]]$first.data
        Check 'JPEG começa com FFD8 e termina com FFD9' ('{0:X2}{1:X2}-{2:X2}{3:X2}' -f $d[0], $d[1], $d[$d.Length - 2], $d[$d.Length - 1]) 'FFD8-FFD9'
        $size = Get-JpegSize $d
        Check 'JPEG: lado maior <= 1600' ($size -and [math]::Max($size.w, $size.h) -le 1600) $true
        Check 'JPEG: lado maior >= 800 (a tela do PC é grande)' ($size -and [math]::Max($size.w, $size.h) -ge 800) $true
        $br = Get-JpegBrightness $d
        Write-Host ("info  quadro 1: {0}x{1}, {2:N0} KB, brilho médio {3:N0}, desvio {4:N0}" -f $size.w, $size.h, ($d.Length / 1KB), $br.mean, $br.sd)
        Check 'JPEG não é preto (o GDI não devolveu tela vazia)' ($br.mean -gt 0 -or $br.sd -gt 0) $true
    }
    Write-Host ("info  primeiro quadro (capturador recém-aberto, com a partida do PowerShell já feita): {0:N0} ms" -f $(if ($first) { $first.ms } else { -1 }))

    $same = Get-Frame $cap 'f 0 1600 55'
    Check 'segundo pedido igual: JPEG ou SAME (a tela pode ter mudado)' ($same -and @('JPEG', 'SAME') -contains $same.tag) $true

    # pior caso: cada quadro é novo (a qualidade alterna, então nunca é "igual")
    $ms = @()
    $cpu0 = $cap.proc.TotalProcessorTime; $t0 = [Diagnostics.Stopwatch]::StartNew()
    for ($i = 0; $i -lt 20; $i++) {
        $q = 56 - ($i % 2)   # começa em 56: o pedido anterior foi com 55 e repetir a chave devolveria SAME
        $f = Get-Frame $cap "f 0 1600 $q"
        if (-not $f -or $f.tag -ne 'JPEG') { Write-Host ("info  quadro {0} do pior caso veio como {1}" -f ($i + 1), (Get-Tag $f)); $ms = $null; break }
        $ms += $f.ms
        $wait = 500 - [int]$f.ms; if ($wait -gt 0) { Start-Sleep -Milliseconds $wait }   # 2 quadros por segundo, como a ponte
    }
    $t0.Stop(); $cpu1 = $cap.proc.TotalProcessorTime
    Check 'pior caso: 20 quadros seguidos, todos JPEG' ($null -ne $ms) $true
    if ($ms) {
        $sorted = @($ms | Sort-Object)
        Write-Host ("info  ms por quadro (pior caso, 1600 px, qualidade 55): média {0:N0} · mediana {1:N0} · máximo {2:N0}" -f ($ms | Measure-Object -Average).Average, $sorted[[int]($sorted.Count / 2)], $sorted[-1])
        $cpuOne = 100 * ($cpu1 - $cpu0).TotalMilliseconds / $t0.Elapsed.TotalMilliseconds
        $cpuAll = $cpuOne / [Environment]::ProcessorCount
        Write-Host ("info  CPU do capturador a 2 quadros/s (pior caso, 1600 px): {0:N1}% de um núcleo ({1:N2}% da máquina); alvo do plano: abaixo de 5%, medido no Avell" -f $cpuOne, $cpuAll)
        Check 'CPU do capturador abaixo de 15% de um núcleo (sanidade; o alvo de 5% se mede no Avell)' ($cpuOne -lt 15) $true
    }
    # os dois degraus de cima da escada da corrente de quadros (CONTRATOS §9, screen-pace.js): 1280×55 e 960×45. O pedido exato (f 0 1280 55 e f 0 960 45) é o que se mede;
    # o pedido vizinho (qualidade + 1) só existe para o seguinte nunca ser "igual". O custo é quase todo da leitura da tela (não muda com o lado), e o JPEG sai menor
    foreach ($step in @(@{ side = 1280; q = 55 }, @{ side = 960; q = 45 })) {
        $t = @(); $sizes = @(); $request = ('f 0 {0} {1}' -f $step.side, $step.q)
        $c0 = $cap.proc.TotalProcessorTime; $w0 = [Diagnostics.Stopwatch]::StartNew()
        for ($i = 0; $i -lt 24; $i++) {
            $exact = (($i % 2) -eq 0)
            $f = Get-Frame $cap ('f 0 {0} {1}' -f $step.side, ($step.q + [int](-not $exact)))
            if ($exact -and $f -and $f.tag -eq 'JPEG') { $t += $f.ms; $sizes += $f.len }
            $wait = 250 - [int]$f.ms; if ($wait -gt 0) { Start-Sleep -Milliseconds $wait }   # ~4 pedidos/s, perto dos 5 quadros/s da corrente
        }
        $w0.Stop(); $c1 = $cap.proc.TotalProcessorTime
        if ($t.Count) {
            $sortedT = @($t | Sort-Object)
            Write-Host ("info  ms por quadro em '{0}': média {1:N0} · mediana {2:N0} · máximo {3:N0} ({4} amostras), JPEG médio {5:N0} KB, CPU do capturador {6:N1}% de um núcleo a ~4 pedidos/s" -f $request, ($t | Measure-Object -Average).Average, $sortedT[[int]($sortedT.Count / 2)], $sortedT[-1], $t.Count, (($sizes | Measure-Object -Average).Average / 1KB), (100 * ($c1 - $c0).TotalMilliseconds / $w0.Elapsed.TotalMilliseconds))
            Check ("'{0}': os quadros exatos vieram como JPEG" -f $request) $t.Count 12
        } else { Check ("'{0}': os quadros exatos vieram como JPEG" -f $request) 0 12 }
    }
    # tela parada: o "igual" não gasta JPEG
    # (a tela do PC pode estar mexendo; o que não pode é vir JPEG idêntico ao anterior em vez de SAME)
    $null = Get-Frame $cap 'f 0 1600 60'
    $sameMs = @(); $tags = @(); $lastJpeg = $null; $dupes = 0
    for ($i = 0; $i -lt 20; $i++) {
        $f = Get-Frame $cap 'f 0 1600 60'
        if (-not $f) { break }
        $tags += $f.tag; $sameMs += $f.ms
        if ($f.tag -eq 'JPEG') {
            $h = [Convert]::ToBase64String([Security.Cryptography.SHA256]::Create().ComputeHash([byte[]]$f.data))
            if ($lastJpeg -and $lastJpeg -ceq $h) { $dupes++ }
            $lastJpeg = $h
        } elseif ($f.tag -eq 'SAME') { $lastJpeg = $null }
    }
    Write-Host ("info  20 pedidos repetidos: {0} SAME, {1} JPEG (média {2:N0} ms)" -f @($tags | Where-Object { $_ -eq 'SAME' }).Count, @($tags | Where-Object { $_ -eq 'JPEG' }).Count, ($sameMs | Measure-Object -Average).Average)
    Check 'pedido repetido só devolve SAME ou JPEG' (@($tags | Where-Object { $_ -ne 'SAME' -and $_ -ne 'JPEG' }).Count) 0
    Check 'nenhum JPEG idêntico ao anterior (o igual tem que vir como SAME)' $dupes 0

    # ----- 1b. recorte (zoom nítido): f <tela> <lado> <q> <x> <y> <w> <h>, frações de 0 a 10000 -----
    $r = Get-Frame $cap "f 0 1280 55 2500 2500 5000 5000"
    Check "recorte: veio JPGR" (Get-Tag $r) "JPGR"
    if ($r -and $r.tag -eq "JPGR") {
        $d = [byte[]]$r.data
        $head = @(0, 2, 4, 6 | ForEach-Object { ([int]$d[$_] -shl 8) -bor $d[$_ + 1] })
        Check "recorte: cabeçalho de 8 bytes = x, y, w, h pedidos (uint16 big-endian)" $head @(2500, 2500, 5000, 5000)
        Check "recorte: o JPEG depois do cabeçalho começa com FFD8 e termina com FFD9" ("{0:X2}{1:X2}-{2:X2}{3:X2}" -f $d[8], $d[9], $d[$d.Length - 2], $d[$d.Length - 1]) "FFD8-FFD9"
        $jpg = New-Object byte[] ($d.Length - 8); [Array]::Copy($d, 8, $jpg, 0, $jpg.Length)
        $rs = Get-JpegSize $jpg; $ps = [TestCursor]::Primary()
        Check "recorte: lado maior <= 1280" ($rs -and [math]::Max($rs.w, $rs.h) -le 1280) $true
        Check "recorte quadrado da tela (50% x 50%) sai com proporção da tela" ($rs -and [math]::Abs(($rs.w / $rs.h) - ($ps[0] / $ps[1])) -lt 0.05) $true
        $br = Get-JpegBrightness $jpg
        Check "recorte não é preto" ($br.mean -gt 0 -or $br.sd -gt 0) $true
        Write-Host ("info  recorte 50%: {0}x{1}, {2:N0} KB, {3:N0} ms" -f $rs.w, $rs.h, ($d.Length / 1KB), $r.ms)
    }
    $r = Get-Frame $cap "f 0 1280 55 2500 2500 5000 5000"
    Check "recorte repetido: JPGR ou SAME" ($r -and @("JPGR", "SAME") -contains $r.tag) $true
    $r = Get-Frame $cap "f 0 640 40"
    Check "quadro inteiro pequeno no meio do zoom: JPEG ou SAME" ($r -and @("JPEG", "SAME") -contains $r.tag) $true
    $r = Get-Frame $cap "f 0 1280 55 2500 2500 5000 5000"
    Check "recorte depois do inteiro: o igual do recorte continua (JPGR ou SAME)" ($r -and @("JPGR", "SAME") -contains $r.tag) $true
    $r = Get-Frame $cap "f 0 1280 55 0 0 10000 10000"
    Check "recorte da tela toda (0 0 10000 10000): JPGR" (Get-Tag $r) "JPGR"
    $r = Get-Frame $cap "f 0 1280 55 9500 9500 500 500"
    Check "recorte no canto, no tamanho mínimo (500): JPGR" (Get-Tag $r) "JPGR"
    $t = @()
    for ($i = 0; $i -lt 12; $i++) { $f = Get-Frame $cap ("f 0 1280 {0} 2500 2500 5000 5000" -f (30 + ($i % 2) * 5 + ($i % 3) * 11)); if ($f -and $f.tag -eq "JPGR") { $t += $f.ms } ; $w = 250 - [int]$f.ms; if ($w -gt 0) { Start-Sleep -Milliseconds $w } }
    if ($t.Count) { $st = @($t | Sort-Object); Write-Host ("info  ms por recorte (1280 px, 50% da tela): mediana {0:N0} · máximo {1:N0} ({2} amostras)" -f $st[[int]($st.Count / 2)], $st[-1], $t.Count) }

    # ----- 2. pedidos ruins e tela não autorizada -----
    foreach ($bad in 'x', 'f', 'f a b c', 'f 0 1600', 'f -1 1600 55', 'f 99 1600 55', 'f 0 1600 55 9', 'f 0 1280 55 0 0 10000', 'f 0 1280 55 0 0 499 5000', 'f 0 1280 55 0 0 5000 499', 'f 0 1280 55 6000 0 5000 5000', 'f 0 1280 55 0 6000 5000 5000', 'f 0 1280 55 0 0 10001 5000', 'f 0 1280 55 0 0 5000 5000 1', 'f 0 1280 55 -1 0 5000 5000', 'f 0 1280 55 a 0 5000 5000', ('f ' + ('9' * 200))) {
        $r = Get-Frame $cap $bad
        Check ("pedido ruim '{0}' = ERRO" -f $(if ($bad.Length -gt 20) { $bad.Substring(0, 6) + '...' } else { $bad })) (Get-Tag $r) 'ERRO'
    }
    $r = Get-Frame $cap 'f 1 1600 55'
    Check 'tela diferente da que o host autorizou = ERRO' (Get-Tag $r) 'ERRO'
    $r = Get-Frame $cap 'f 0 99999 99'
    Check 'lado e qualidade fora da faixa são ajustados (ainda JPEG)' (Get-Tag $r) 'JPEG'

    # ----- 3. apagar o tela.ativa: STOP e sai -----
    $sw = [Diagnostics.Stopwatch]::StartNew()
    Remove-Item -LiteralPath $AUTH -Force
    $r = Read-Reply $cap 5000
    Check 'tela.ativa apagado: o capturador avisa STOP sozinho' (Get-Tag $r) 'STOP'
    Check 'e sai em menos de 2 s' ((Wait-Exit $cap 2000) -and $sw.Elapsed.TotalSeconds -lt 2) $true
    Write-Host ("info  STOP depois de apagar o tela.ativa: {0:N0} ms" -f $sw.Elapsed.TotalMilliseconds)
    Stop-Capturer $cap

    # ----- 4. quadro pedido logo depois de apagar o tela.ativa = STOP -----
    $session = New-SessionId
    Write-Auth $session 0 120
    $cap = Start-Capturer $session $PID; $caps.Add($cap)
    $f = Get-Frame $cap 'f 0 1600 55' 20000
    Check 'abriu de novo com tela.ativa novo: JPEG' (Get-Tag $f) 'JPEG'
    Remove-Item -LiteralPath $AUTH -Force
    $r = $null
    try { Send-Line $cap 'f 0 1600 55'; $r = Read-Reply $cap 5000 } catch {}
    Check 'pedido depois de apagar também recebe STOP (ou o pipe já fechou)' ($null -eq $r -or $r.tag -eq 'STOP') $true
    Check 'e sai' (Wait-Exit $cap 3000) $true
    Stop-Capturer $cap

    # ----- 5. tela.ativa de outra sessão, vencido ou com lixo -----
    foreach ($case in @(
            @{ name = 'tela.ativa de outra sessão'; write = { Write-Auth (New-SessionId) 0 60 } },
            @{ name = 'tela.ativa vencido'; write = { Write-Auth $session 0 -5 } },
            @{ name = 'tela.ativa com lixo'; write = { [IO.File]::WriteAllText($AUTH, 'não é json') } },
            @{ name = 'tela.ativa com versão 2'; write = { [IO.File]::WriteAllText($AUTH, ('{{"v":2,"sessao":"{0}","tela":0,"ate":"2999-01-01T00:00:00Z"}}' -f $session)) } })) {
        $session = New-SessionId
        Remove-Item -LiteralPath $AUTH -Force -ErrorAction SilentlyContinue
        & $case.write
        $cap = Start-Capturer $session $PID; $caps.Add($cap)
        $r = Read-Reply $cap 20000
        Check "$($case.name): STOP" (Get-Tag $r) 'STOP'
        Check "$($case.name): sai" (Wait-Exit $cap 3000) $true
        Stop-Capturer $cap
    }

    # ----- 6. Modo Jogo -----
    $session = New-SessionId
    Write-Auth $session 0 120
    $cap = Start-Capturer $session $PID; $caps.Add($cap)
    $f = Get-Frame $cap 'f 0 1600 55' 20000
    Check 'antes do Modo Jogo: JPEG' (Get-Tag $f) 'JPEG'
    [IO.File]::WriteAllText($GAME, '')
    $r = Read-Reply $cap 5000
    Check 'modo-jogo.ativo: STOP' (Get-Tag $r) 'STOP'
    Check 'modo-jogo.ativo: sai' (Wait-Exit $cap 3000) $true
    Stop-Capturer $cap
    $cap = Start-Capturer $session $PID; $caps.Add($cap)
    $r = Read-Reply $cap 20000
    Check 'abrir com modo-jogo.ativo já existindo: STOP sem nenhum quadro' (Get-Tag $r) 'STOP'
    Stop-Capturer $cap
    Remove-Item -LiteralPath $GAME -Force

    # ----- 7. stdin fechado -----
    Write-Auth $session 0 120
    $cap = Start-Capturer $session $PID; $caps.Add($cap)
    $f = Get-Frame $cap 'f 0 1600 55' 20000
    Check 'abriu para fechar o stdin: JPEG' (Get-Tag $f) 'JPEG'
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $cap.stdin.Close()
    $exited = Wait-Exit $cap 3000
    Check 'fechar o stdin encerra em menos de 2 s' ($exited -and $sw.Elapsed.TotalSeconds -lt 2) $true
    Write-Host ("info  saída depois de fechar o stdin: {0:N0} ms" -f $sw.Elapsed.TotalMilliseconds)
    Stop-Capturer $cap

    # ----- 8. "q" -----
    $cap = Start-Capturer $session $PID; $caps.Add($cap)
    $f = Get-Frame $cap 'f 0 1600 55' 20000
    Send-Line $cap 'q'
    Check '"q" encerra' (Wait-Exit $cap 3000) $true
    Stop-Capturer $cap

    # ----- 9. pai morto -----
    $fake = Start-Process -FilePath $POWERSHELL -ArgumentList '-NoProfile', '-Command', 'Start-Sleep 60' -WindowStyle Hidden -PassThru
    $cap = Start-Capturer $session $fake.Id; $caps.Add($cap)
    $f = Get-Frame $cap 'f 0 1600 55' 20000
    Check 'com o pai vivo: JPEG' (Get-Tag $f) 'JPEG'
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $fake.Kill()
    Check 'pai morto: o capturador sai sozinho em menos de 2 s' ((Wait-Exit $cap 3000) -and $sw.Elapsed.TotalSeconds -lt 2) $true
    Stop-Capturer $cap
    try { $fake.Dispose() } catch {}
    $cap = Start-Capturer $session 999999; $caps.Add($cap)   # pai que já não existe na abertura
    Check 'pai inexistente: sai sem capturar' (Wait-Exit $cap 20000) $true
    Stop-Capturer $cap

    # ----- 11. controle (mouse e teclado) -----
    $screenSize = [TestCursor]::Primary(); $cx = $screenSize[0]; $cy = $screenSize[1]
    Write-Host "info  tela principal (pixels físicos): ${cx}x${cy}; ponteiro ao começar: $($cursorStart.x),$($cursorStart.y)"
    $b64 = { param([string]$t) [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($t)) }

    # 11.1 só vendo (controle false): tudo recusado, nada se mexe
    $session = New-SessionId
    Write-Auth $session 0 120 $false
    $cap = Start-Capturer $session $PID; $caps.Add($cap)
    $f = Get-Frame $cap 'f 0 1280 55' 20000
    Check 'controle: só vendo, o quadro vem normal' (Get-Tag $f) 'JPEG'
    foreach ($line in 'm 5000 5000', 'c l', 'c r', 'w -120', ('t ' + (& $b64 'oi')), 'k enter', 'k win') {
        $r = Send-Input $cap $line
        Check ("controle: só vendo recusa '{0}'" -f $line.Split(' ')[0]) @($r.tag, $r.text) @('NEGA', 'controle')
    }
    Check 'controle: só vendo não mexeu no ponteiro' (Test-Near (Get-Cursor) $cursorStart.x $cursorStart.y 0) $true
    # sem o campo `controle` (arquivo antigo) também é só ver
    $until = [DateTime]::UtcNow.AddSeconds(60).ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'")
    [IO.File]::WriteAllText($AUTH, ('{{"v":1,"sessao":"{0}","tela":0,"inicio":"{1}","ate":"{2}"}}' -f $session, $until, $until))
    $r = Send-Input $cap 'm 5000 5000'
    Check 'controle: arquivo sem o campo controle = só ver' @($r.tag, $r.text) @('NEGA', 'controle')
    foreach ($weird in '"controle":"true"', '"controle":1', '"controle":null') {
        [IO.File]::WriteAllText($AUTH, ('{{"v":1,"sessao":"{0}","tela":0,"inicio":"{1}","ate":"{2}",{3}}}' -f $session, $until, $until, $weird))
        $r = Send-Input $cap 'm 5000 5000'
        Check "controle: $weird não conta como ligado" $r.tag 'NEGA'
    }
    Check 'controle: nenhuma dessas recusas mexeu no ponteiro' (Test-Near (Get-Cursor) $cursorStart.x $cursorStart.y 0) $true

    # 11.2 controle ligado: o `m` leva o ponteiro ao ponto certo da tela autorizada
    Write-Auth $session 0 120 $true
    Start-Sleep -Milliseconds 400   # o vigia (300 ms) vê o controle ligado e faz a linha de base do input local
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $r = Send-Input $cap 'm 5000 5000'
    $sw.Stop()
    Check 'controle: m 5000 5000 = OKAY' $r.tag 'OKAY'
    Write-Host ("info  m: {0:N0} ms até a resposta" -f $sw.Elapsed.TotalMilliseconds)
    $expectX = [int][math]::Round(0.5 * ($cx - 1)); $expectY = [int][math]::Round(0.5 * ($cy - 1))
    $now = Get-Cursor
    Check "controle: o ponteiro foi para o meio da tela ($expectX,$expectY ±1)" (Test-Near $now $expectX $expectY) $true
    if (-not (Test-Near $now $expectX $expectY)) { Write-Host "      ponteiro está em $($now.x),$($now.y)" }
    foreach ($case in @(@(0, 0, 0, 0), @(10000, 10000, ($cx - 1), ($cy - 1)), @(2500, 7500, [int][math]::Round(0.25 * ($cx - 1)), [int][math]::Round(0.75 * ($cy - 1))), @(10000, 0, ($cx - 1), 0), @(0, 10000, 0, ($cy - 1)))) {
        Start-Sleep -Milliseconds 40
        $r = Send-Input $cap ("m {0} {1}" -f $case[0], $case[1])
        $now = Get-Cursor
        Check ("controle: m {0} {1} leva o ponteiro a {2},{3}" -f $case[0], $case[1], $case[2], $case[3]) @($r.tag, (Test-Near $now $case[2] $case[3])) @('OKAY', $true)
    }

    # pedidos ruins: NEGA "pedido" e o ponteiro não sai do lugar (nenhum deles pode injetar nada)
    $keep = Get-Cursor
    $badLines = @('m', 'm 1', 'm 1 2 3', 'm -1 0', 'm 0 -1', 'm 10001 0', 'm 0 10001', 'm a b', 'm 1.5 2', 'c', 'c x', 'c lr', 'c l l', 'w', 'w 0', 'w 1201', 'w -1201', 'w abc', 'w 1 2', 't', 't ###', 't a b', ('t ' + (& $b64 "a`nb")), ('t ' + (& $b64 "a$([char]1)b")), ('t ' + (& $b64 ('x' * 1001))), 'k', 'k ctrl', 'k tab 0', 'k tab 31', 'k tab x', 'k tab 1 2', 'k Enter', 'k f4', 'k delete')
    $sleepBetween = 0
    $answers = @()
    foreach ($line in $badLines) {
        Start-Sleep -Milliseconds 40   # só para não bater no limite de 30 por segundo
        $r = Send-Input $cap $line
        $answers += ("{0}={1}" -f $(if ($line.Length -gt 12) { $line.Substring(0, 6) + '…' } else { $line }), $r.tag)
        if ($r.tag -ne 'NEGA' -or $r.text -ne 'pedido') { Write-Host ("FALHA  pedido ruim '{0}' veio {1} {2}" -f $(if ($line.Length -gt 30) { $line.Substring(0, 30) + '…' } else { $line }), $r.tag, $r.text); $script:failures++ }
    }
    Write-Host "ok    controle: $($badLines.Count) pedidos ruins conferidos (cada um com NEGA pedido ou FALHA acima)"
    Check 'controle: pedido ruim não mexe no ponteiro' (Test-Near (Get-Cursor) $keep.x $keep.y 0) $true
    $r = Send-Input $cap 'z 1'
    Check "controle: letra de comando que não existe cai como pedido de quadro ruim (ERRO)" $r.tag 'ERRO'

    # limite de 30 eventos por segundo (31 movimentos de uma vez: 30 passam e os outros recebem LIMI)
    Start-Sleep -Milliseconds 1200
    $ok = 0; $lim = 0; $other = 0
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $payload = [Text.Encoding]::ASCII.GetBytes(((1..36 | ForEach-Object { 'm 5000 5000' }) -join "`n") + "`n")
    $cap.stdin.Write($payload, 0, $payload.Length); $cap.stdin.Flush()
    for ($i = 0; $i -lt 36; $i++) {
        $r = Read-Reply $cap 5000
        switch (Get-Tag $r) { 'OKAY' { $ok++ } 'LIMI' { $lim++ } default { $other++ } }
    }
    $sw.Stop()
    Write-Host ("info  36 movimentos de uma vez: {0} OKAY, {1} LIMI, {2} outros, em {3:N0} ms" -f $ok, $lim, $other, $sw.Elapsed.TotalMilliseconds)
    Check 'controle: no máximo 30 passam por segundo e os outros recebem LIMI' @(($ok -le 30), ($ok -ge 25), ($lim -ge 1), $other) @($true, $true, $true, 0)
    Start-Sleep -Milliseconds 1200
    $r = Send-Input $cap 'm 5000 5000'
    Check 'controle: depois de 1 s o limite passa' $r.tag 'OKAY'

    # quadro e controle na mesma fila: respostas na ordem, cada uma com a sua etiqueta
    $payload = [Text.Encoding]::ASCII.GetBytes("f 0 1280 61`nm 5000 5000`nf 0 1280 62`n")
    $cap.stdin.Write($payload, 0, $payload.Length); $cap.stdin.Flush()
    $tags = @(1..3 | ForEach-Object { Get-Tag (Read-Reply $cap 10000) })
    Check 'controle: quadro, controle e quadro voltam na ordem' @((@('JPEG', 'SAME') -contains $tags[0]), $tags[1], (@('JPEG', 'SAME') -contains $tags[2])) @($true, 'OKAY', $true)

    # input local: o teste mexe o ponteiro por fora (como o mouse do PC) e o controle pausa por 3 s
    Start-Sleep -Milliseconds 100
    [TestCursor]::Set(120, 130)
    Start-Sleep -Milliseconds 150
    $r = Send-Input $cap 'm 5000 5000'
    Check 'controle: ponteiro mexido por fora = PAUS' $r.tag 'PAUS'
    $left = 0; [void][int]::TryParse($r.text, [ref]$left)
    Check 'controle: PAUS diz quantos ms faltam (de 1 a 3000)' ($left -ge 1 -and $left -le 3000) $true
    Check 'controle: em pausa o ponteiro não é movido pelo celular' (Test-Near (Get-Cursor) 120 130 0) $true
    Start-Sleep -Milliseconds 1000
    $r = Send-Input $cap 'm 5000 5000'
    Check 'controle: 1 s depois ainda está em pausa' $r.tag 'PAUS'
    Check 'controle: e o ponteiro continua onde o usuário deixou' (Test-Near (Get-Cursor) 120 130 0) $true
    Start-Sleep -Milliseconds 3300
    $r = Send-Input $cap 'm 5000 5000'
    Check 'controle: passados 3 s sem input local volta a obedecer' $r.tag 'OKAY'
    Check 'controle: e o ponteiro foi ao meio da tela' (Test-Near (Get-Cursor) $expectX $expectY) $true

    # o host desliga e liga o controle (regrava o tela.ativa)
    Write-Auth $session 0 120 $false
    $r = Send-Input $cap 'm 100 100'
    Check 'controle: o host desligou o controle = NEGA controle' @($r.tag, $r.text) @('NEGA', 'controle')
    Check 'controle: e o ponteiro não saiu do lugar' (Test-Near (Get-Cursor) $expectX $expectY) $true
    Write-Auth $session 0 120 $true
    Start-Sleep -Milliseconds 400
    $r = Send-Input $cap 'm 100 100'
    Check 'controle: o host ligou de novo = OKAY' $r.tag 'OKAY'

    # tela autorizada diferente da principal que não existe: o `m` falha sem mexer
    $before = Get-Cursor
    Write-Auth $session 7 120 $true
    Start-Sleep -Milliseconds 400
    $r = Send-Input $cap 'm 5000 5000'
    Check 'controle: tela autorizada que não existe = NEGA falhou' @($r.tag, $r.text) @('NEGA', 'falhou')
    Check 'controle: e o ponteiro fica' (Test-Near (Get-Cursor) $before.x $before.y) $true
    Write-Auth $session 0 120 $true

    # Modo Jogo corta o controle como corta o quadro
    Start-Sleep -Milliseconds 400
    [IO.File]::WriteAllText($GAME, '')
    $r = Send-Input $cap 'm 5000 5000'
    Check 'controle: modo-jogo.ativo = STOP' $r.tag 'STOP'
    Check 'controle: e sai' (Wait-Exit $cap 3000) $true
    Stop-Capturer $cap
    Remove-Item -LiteralPath $GAME -Force
    Check 'controle: o STOP do Modo Jogo não moveu o ponteiro' (Test-Near (Get-Cursor) $before.x $before.y) $true

    # tela.ativa apagado: STOP também para o controle
    Write-Auth $session 0 120 $true
    $cap = Start-Capturer $session $PID; $caps.Add($cap)
    $f = Get-Frame $cap 'f 0 1280 55' 20000
    Remove-Item -LiteralPath $AUTH -Force
    $r = Send-Input $cap 'm 5000 5000'
    Check 'controle: tela.ativa apagado = STOP' $r.tag 'STOP'
    Stop-Capturer $cap

    # anti-cheat (fingido pela variável de teste, que só faz recusar): nada de injetar nem de mover
    Write-Auth $session 0 120 $true
    $cap = Start-Capturer $session $PID @{ NOTCH_TELA_ANTICHEAT_FALSO = '1' }; $caps.Add($cap)
    $f = Get-Frame $cap 'f 0 1280 55' 20000
    Check 'controle: com anti-cheat o quadro continua (quem corta a visão é o host)' (Get-Tag $f) 'JPEG'
    Start-Sleep -Milliseconds 400
    $before = Get-Cursor
    foreach ($line in 'm 5000 5000', 'm 0 0', 'w -120') {
        $r = Send-Input $cap $line
        Check ("controle: com anti-cheat recusa '{0}'" -f $line.Split(' ')[0]) @($r.tag, $r.text) @('NEGA', 'anticheat')
    }
    Check 'controle: com anti-cheat o ponteiro não se mexe' (Test-Near (Get-Cursor) $before.x $before.y 0) $true
    Stop-Capturer $cap

    # estruturas do SendInput (o tamanho errado faria o Windows recusar toda injeção): conferidas por reflexão, sem injetar nada
    Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path (Split-Path $TELA_PS1 -Parent) 'tela.cs'))) -ReferencedAssemblies 'System.Drawing', 'System.Web.Extensions'
    $nonPublic = [Reflection.BindingFlags]'NonPublic,Public,Static,Instance'
    $cap_t = [Notch2.ScreenShare.Capturer]
    $tInput = $cap_t.GetNestedType('INPUT', $nonPublic); $tMouse = $cap_t.GetNestedType('MOUSEINPUT', $nonPublic); $tKey = $cap_t.GetNestedType('KEYBDINPUT', $nonPublic); $tLast = $cap_t.GetNestedType('LASTINPUTINFO', $nonPublic)
    $m = [Runtime.InteropServices.Marshal]
    if ([IntPtr]::Size -eq 8) {
        Check 'SendInput: INPUT tem 40 bytes (x64), MOUSEINPUT 32, KEYBDINPUT 24, a união começa no byte 8' @($m::SizeOf([Type]$tInput), $m::SizeOf([Type]$tMouse), $m::SizeOf([Type]$tKey), [int]$m::OffsetOf([Type]$tInput, 'u')) @(40, 32, 24, 8)
    } else {
        Check 'SendInput: INPUT tem 28 bytes (x86), MOUSEINPUT 24, KEYBDINPUT 16, a união começa no byte 4' @($m::SizeOf([Type]$tInput), $m::SizeOf([Type]$tMouse), $m::SizeOf([Type]$tKey), [int]$m::OffsetOf([Type]$tInput, 'u')) @(28, 24, 16, 4)
    }
    Check 'GetLastInputInfo: LASTINPUTINFO tem 8 bytes' $m::SizeOf([Type]$tLast) 8

    # ----- 10. argumentos ruins -----
    $psi = New-Object Diagnostics.ProcessStartInfo
    $psi.FileName = $POWERSHELL
    $psi.Arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$TELA_PS1`" -Sessao ../../x -Dados `"$DATA`""
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true; $psi.RedirectStandardInput = $true
    $p = [Diagnostics.Process]::Start($psi)
    $null = $p.StandardError.BaseStream.CopyToAsync([IO.Stream]::Null)
    $null = $p.WaitForExit(15000)
    Check 'sessão fora do padrão (16 hex) não abre' $(if ($p.HasExited) { $p.ExitCode } else { 'ainda vivo' }) 2
    if (-not $p.HasExited) { $p.Kill() }
    $p.Dispose()
} finally {
    foreach ($c in $caps) { Stop-Capturer $c }
    [TestCursor]::Set($cursorStart.x, $cursorStart.y)   # devolve o ponteiro de onde estava
    Remove-Item -LiteralPath $GAME -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 300
}

# ----- nada novo no disco -----
$leftInData = @(Get-Images $DATA)
Check 'pasta de dados temporária: nenhuma imagem' $leftInData.Count 0
$leftFiles = @([IO.Directory]::EnumerateFiles($DATA, '*', [IO.SearchOption]::AllDirectories) | Where-Object { $_ -ne $AUTH })
Check 'pasta de dados temporária: só o tela.ativa do próprio teste (o capturador não gravou nada)' $leftFiles.Count 0
Remove-Item -LiteralPath $DATA -Recurse -Force -ErrorAction SilentlyContinue
$tempAfter = Get-TopLevel ([IO.Path]::GetTempPath())
$newTemp = @($tempAfter | Where-Object { $tempBefore -notcontains $_ })
Write-Host "info  itens novos no primeiro nível do %TEMP%: $($newTemp.Count)"
foreach ($n in ($newTemp | Select-Object -First 8)) { Write-Host "      $n" }
Check 'nenhuma imagem nova no %TEMP%' @($newTemp | Where-Object { $_ -match $IMAGE_RE }).Count 0
Check 'nenhum resto do Add-Type no %TEMP% (.cs, .dll, .pdb, .cmdline, .out, .err)' @($newTemp | Where-Object { $_ -match '\.(cs|dll|pdb|cmdline|out|err)$' }).Count 0
$realImagesAfter = Get-Images $REAL_DATA
Check 'nenhuma imagem nova em %LOCALAPPDATA%\gustavo-notch' @($realImagesAfter | Where-Object { $realImagesBefore -notcontains $_ }).Count 0

if ($script:failures -eq 0) { Write-Host "`nTudo certo." -ForegroundColor Green; exit 0 }
Write-Host "`n$($script:failures) falha(s)." -ForegroundColor Red
exit 1
