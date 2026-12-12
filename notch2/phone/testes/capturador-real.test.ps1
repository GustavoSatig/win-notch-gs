# Teste do capturador da tela do celular (phone\tela.ps1 + tela.cs) com o capturador DE VERDADE, numa pasta de dados temporária.
# Captura a tela real do PC (só em memória: confere o JPEG lá mesmo), mas não grava nenhuma imagem, não abre janela e não mexe no sistema.
# Confere: quadro JPEG (FFD8..FFD9, lado <= 1600, não preto), "igual", pedidos ruins, tela não autorizada, parada ao apagar o tela.ativa,
# ao vencer, com outra sessão, com modo-jogo.ativo, com o pai morto e com o stdin fechado (< 2 s), e que nada novo ficou no %TEMP% nem na pasta de dados.
# Imprime os ms por quadro (pior caso: todo quadro é novo) e a CPU do capturador a 2 quadros por segundo.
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
function Write-Auth([string]$session, [int]$screen = 0, [int]$seconds = 60) {
    $until = [DateTime]::UtcNow.AddSeconds($seconds).ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'")
    $json = @{ v = 1; sessao = $session; tela = $screen; inicio = [DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'"); ate = $until } | ConvertTo-Json -Compress
    $tmp = "$AUTH.tmp"
    [IO.File]::WriteAllText($tmp, $json, (New-Object Text.UTF8Encoding $false))
    Move-Item -LiteralPath $tmp -Destination $AUTH -Force
}

# Abre o capturador como a ponte abre: janela escondida, stdin e stdout em pipe, stderr descartado
function Start-Capturer([string]$session, [int]$parentPid) {
    $psi = New-Object Diagnostics.ProcessStartInfo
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

$caps = New-Object System.Collections.Generic.List[object]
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
    # lados menores: o custo é quase todo da leitura da tela (não muda com o lado), e o JPEG sai menor
    foreach ($side in 1280, 960) {
        $t = @(); $sizes = @()
        $c0 = $cap.proc.TotalProcessorTime; $w0 = [Diagnostics.Stopwatch]::StartNew()
        for ($i = 0; $i -lt 12; $i++) {
            $f = Get-Frame $cap ("f 0 $side " + (55 + ($i % 2)))
            if ($f -and $f.tag -eq 'JPEG') { $t += $f.ms; $sizes += $f.len }
            $wait = 500 - [int]$f.ms; if ($wait -gt 0) { Start-Sleep -Milliseconds $wait }
        }
        $w0.Stop(); $c1 = $cap.proc.TotalProcessorTime
        if ($t.Count) { Write-Host ("info  lado {0}: média {1:N0} ms por quadro, JPEG médio {2:N0} KB, CPU {3:N1}% de um núcleo ({4} amostras)" -f $side, ($t | Measure-Object -Average).Average, (($sizes | Measure-Object -Average).Average / 1KB), (100 * ($c1 - $c0).TotalMilliseconds / $w0.Elapsed.TotalMilliseconds), $t.Count) }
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

    # ----- 2. pedidos ruins e tela não autorizada -----
    foreach ($bad in 'x', 'f', 'f a b c', 'f 0 1600', 'f -1 1600 55', 'f 99 1600 55', 'f 0 1600 55 9', ('f ' + ('9' * 200))) {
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
