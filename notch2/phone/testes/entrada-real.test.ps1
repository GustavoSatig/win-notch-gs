# Teste do injetor do touchpad do celular (phone\entrada.ps1 + entrada.cs) com o injetor DE VERDADE, numa pasta de dados temporária.
# SÓ o `m` mexe de verdade (o ponteiro anda um pouco e é devolvido ao fim); clique, roda, texto e tecla só são testados nas RECUSAS (pedido ruim, anti-cheat
# fingido), então nada é clicado nem digitado. Confere: autorização pelo entrada.ativa (sessão, modo, prazo), corte ao apagar o arquivo, com modo-jogo.ativo,
# com o pai morto, com o stdin fechado (< 2 s) e o corte por mouse físico (o teste mexe o ponteiro por fora e o injetor responde STOP "fisico" e apaga o arquivo).
# NÃO mexa no mouse nem no teclado durante o teste (uns 15 s): o injetor entende como input físico e corta.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\phone\testes\entrada-real.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$ENTRADA_PS1 = Join-Path (Split-Path $PSScriptRoot -Parent) 'entrada.ps1'
$POWERSHELL = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

$DATA = Join-Path ([IO.Path]::GetTempPath()) ('notch-toque-teste-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
[void](New-Item -ItemType Directory -Path (Join-Path $DATA 'celular'))
$AUTH = Join-Path $DATA 'celular\entrada.ativa'
$GAME = Join-Path $DATA 'modo-jogo.ativo'

Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public static class TestCursor {
    [StructLayout(LayoutKind.Sequential)] struct PT { public int X, Y; }
    [DllImport("user32.dll")] static extern bool GetCursorPos(out PT point);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    public static int[] Get() { PT p; GetCursorPos(out p); return new int[] { p.X, p.Y }; }
    public static void Set(int x, int y) { SetCursorPos(x, y); }
}
'@

function New-SessionId { [guid]::NewGuid().ToString('n').Substring(0, 16) }
function Write-Auth([string]$session, [int]$seconds = 60, [string]$mode = 'touchpad') {
    $f = 'yyyy-MM-dd''T''HH:mm:ss.fff''Z'''
    $json = @{ v = 1; sessao = $session; inicio = [DateTime]::UtcNow.ToString($f); ate = [DateTime]::UtcNow.AddSeconds($seconds).ToString($f); modo = $mode } | ConvertTo-Json -Compress
    [IO.File]::WriteAllText("$AUTH.tmp", $json, (New-Object Text.UTF8Encoding $false))
    Move-Item -LiteralPath "$AUTH.tmp" -Destination $AUTH -Force
}
function Start-Injector([string]$session, [int]$parentPid, [hashtable]$environment = @{}) {
    $psi = New-Object Diagnostics.ProcessStartInfo
    foreach ($k in $environment.Keys) { $psi.EnvironmentVariables[$k] = [string]$environment[$k] }
    $psi.FileName = $POWERSHELL
    $psi.Arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$ENTRADA_PS1`" -Sessao $session -Dados `"$DATA`" -Pai $parentPid"
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.WindowStyle = 'Hidden'
    $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $proc = [Diagnostics.Process]::Start($psi)
    $null = $proc.StandardError.BaseStream.CopyToAsync([IO.Stream]::Null)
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
function Read-Reply($cap, [int]$timeoutMs = 10000) {
    $head = Read-Exact $cap.stdout 8 $timeoutMs
    if (-not $head) { return $null }
    $len = ([int]$head[4] -shl 24) -bor ([int]$head[5] -shl 16) -bor ([int]$head[6] -shl 8) -bor [int]$head[7]
    $data = if ($len -gt 0) { Read-Exact $cap.stdout $len $timeoutMs } else { New-Object byte[] 0 }
    @{ tag = [Text.Encoding]::ASCII.GetString($head, 0, 4); text = $(if ($data) { [Text.Encoding]::ASCII.GetString($data) } else { '' }) }
}
function Send-Line($cap, [string]$line) {
    $bytes = [Text.Encoding]::ASCII.GetBytes($line + "`n")
    $cap.stdin.Write($bytes, 0, $bytes.Length); $cap.stdin.Flush()
}
function Ask($cap, [string]$line) { Send-Line $cap $line; Read-Reply $cap }
function Tag($r) { if ($r) { "$($r.tag)$(if ($r.text) { ':' + $r.text })" } else { 'sem resposta' } }
function Stop-Injector($cap) { try { if (-not $cap.proc.HasExited) { $cap.proc.Kill() } } catch {}; try { $cap.proc.Dispose() } catch {} }
function Wait-Exit($cap, [int]$ms) { $cap.proc.WaitForExit($ms) }
function Wait-Cursor([int]$ms = 400) { Start-Sleep -Milliseconds $ms }

try {
    $me = $PID
    $session = New-SessionId
    $orig = [TestCursor]::Get()

    # ----- autorizado: mexe o ponteiro um pouco e recusa o que está fora do formato -----
    Write-Auth $session
    $cap = Start-Injector $session $me
    Start-Sleep -Milliseconds 800
    $r = Ask $cap 'm 12 0'
    Check 'm 12 0 -> OKAY' (Tag $r) 'OKAY'
    $after = [TestCursor]::Get()
    Check 'o ponteiro andou para a direita' ($after[0] -gt $orig[0]) $true
    foreach ($bad in 'm 0 0', 'm 401 0', 'm 1', 'c x', 'c', 'd r', 'u x', 'w 0', 'w 1201', 'h', 'k win', 'k ctrl+alt+del', 'k', 't', 't !!!', 'z 1', 'm a b') {
        Check "recusa '$bad'" (Tag (Ask $cap $bad)) 'NEGA:pedido'
    }
    Check 'texto com caractere de controle recusado' (Tag (Ask $cap ('t ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("a" + [char]7 + "b"))))) 'NEGA:pedido'
    Check 'texto grande demais recusado' (Tag (Ask $cap ('t ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(('a' * 201)))))) 'NEGA:pedido'
    Check 'o ponteiro não mexeu nas recusas' ([TestCursor]::Get() -join ',') ($after -join ',')

    # ----- mouse físico (aqui simulado: o teste mexe o ponteiro por fora) corta -----
    [TestCursor]::Set($after[0] + 120, $after[1])   # mais que os 20 px de tolerância
    $r = Read-Reply $cap 3000
    Check 'ponteiro mexido por fora -> STOP fisico' (Tag $r) 'STOP:fisico'
    Check 'o injetor saiu' (Wait-Exit $cap 3000) $true
    Check 'e apagou o entrada.ativa' ([IO.File]::Exists($AUTH)) $false
    Stop-Injector $cap

    # ----- anti-cheat fingido: recusa sem mexer -----
    Write-Auth $session
    $cap = Start-Injector $session $me @{ NOTCH_ENTRADA_ANTICHEAT_FALSO = '1' }
    Start-Sleep -Milliseconds 800
    $before = [TestCursor]::Get()
    Check 'anti-cheat: m recusa' (Tag (Ask $cap 'm 12 0')) 'NEGA:anticheat'
    Check 'anti-cheat: clique recusa' (Tag (Ask $cap 'c l')) 'NEGA:anticheat'
    Check 'anti-cheat: tecla recusa' (Tag (Ask $cap 'k enter')) 'NEGA:anticheat'
    Check 'anti-cheat: nada mexeu' ([TestCursor]::Get() -join ',') ($before -join ',')
    Stop-Injector $cap

    # ----- autorização: arquivo apagado, sessão, modo, vencido, jogo -----
    Write-Auth $session
    $cap = Start-Injector $session $me
    Start-Sleep -Milliseconds 800
    [IO.File]::Delete($AUTH)
    Check 'arquivo apagado: STOP' ((Tag (Read-Reply $cap 3000)) -like 'STOP*') $true
    Check 'arquivo apagado: sai' (Wait-Exit $cap 3000) $true
    Stop-Injector $cap

    Write-Auth (New-SessionId)
    $cap = Start-Injector $session $me
    Check 'outra sessão: STOP' ((Tag (Ask $cap 'm 5 0')) -like 'STOP*') $true
    Stop-Injector $cap

    Write-Auth $session 60 'tela'
    $cap = Start-Injector $session $me
    Check 'modo diferente de touchpad: STOP' ((Tag (Ask $cap 'm 5 0')) -like 'STOP*') $true
    Stop-Injector $cap

    Write-Auth $session -5
    $cap = Start-Injector $session $me
    Check 'vencido: STOP' ((Tag (Ask $cap 'm 5 0')) -like 'STOP*') $true
    Stop-Injector $cap

    Write-Auth $session
    [IO.File]::WriteAllText($GAME, '')
    $cap = Start-Injector $session $me
    Check 'modo-jogo.ativo: STOP' ((Tag (Ask $cap 'm 5 0')) -like 'STOP*') $true
    Stop-Injector $cap
    [IO.File]::Delete($GAME)

    # ----- stdin fechado, pai morto -----
    Write-Auth $session
    $cap = Start-Injector $session $me
    Start-Sleep -Milliseconds 800
    $cap.stdin.Close()
    $sw = [Diagnostics.Stopwatch]::StartNew()
    Check 'stdin fechado: sai' (Wait-Exit $cap 4000) $true
    Check 'em menos de 2 s' ($sw.Elapsed.TotalSeconds -lt 2) $true
    Stop-Injector $cap

    $dummy = Start-Process -FilePath $POWERSHELL -ArgumentList '-NoProfile', '-Command', 'Start-Sleep 60' -WindowStyle Hidden -PassThru
    Write-Auth $session
    $cap = Start-Injector $session $dummy.Id
    Start-Sleep -Milliseconds 800
    $dummy.Kill(); $dummy.WaitForExit(2000) | Out-Null
    Check 'pai morto: o injetor sai' (Wait-Exit $cap 4000) $true
    Stop-Injector $cap

    # ----- nada ficou -----
    Check 'nenhum arquivo de imagem na pasta de dados' (@(Get-ChildItem -Recurse -File $DATA | Where-Object { $_.Extension -match 'jpe?g|png|bmp' }).Count) 0
} finally {
    [TestCursor]::Set($orig[0], $orig[1])
    Remove-Item -LiteralPath $DATA -Recurse -Force -ErrorAction SilentlyContinue
}
if ($script:failures -gt 0) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo certo' -ForegroundColor Green
