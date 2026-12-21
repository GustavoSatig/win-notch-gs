# Mede o que o Notch 2.0 (o host e os filhos) gasta: CPU, trocas de contexto, memória e GPU, por papel.
# O que faz: acha o host aberto (powershell.exe com notch2.ps1) e todos os descendentes, lê os contadores do Windows duas vezes
#   (início e fim da janela de -Segundos), anota os processos filhos que aparecem no meio e grava um JSON com o resultado.
# O que NÃO faz: não fecha, não reinicia, não abre e não altera nada (nem o notch, nem o config.json, nem o log). Só leitura.
#   Nunca grava linha de comando: ela é lida só na memória para descobrir o papel do processo; no JSON vai só o nome do exe e o papel.
# Custo do próprio script: as consultas WMI gastam CPU no WmiPrvSE.exe e neste powershell.exe, que ficam FORA do notch e não entram na soma.
# Unidades: cpuNucleoPct = % de UM núcleo (100 = um núcleo inteiro); trocasPorS = trocas de contexto por segundo (quantas vezes acorda);
#   gpu3dPct = soma dos motores 3D do processo (média da janela, amostra a cada 2 s); wsMb/privMb em MB.
# Uso:
#   powershell -ExecutionPolicy Bypass -File scripts\medir-notch.ps1 -Cena fechado              (60 s, notch aberto)
#   powershell -ExecutionPolicy Bypass -File scripts\medir-notch.ps1 -Cena jogo -Segundos 30 -Threads
#   powershell -ExecutionPolicy Bypass -File scripts\medir-notch.ps1 -Comparar antes.json,depois.json
# Cenas usadas nas rodadas: fechado, aberto, sem-segundos, sem-desktop, sem-espelho, telacheia-video, telacheia-jogo, jogo
param(
    [int]$Segundos = 60,                                         # tamanho da janela de medição
    [string]$Cena = 'fechado',                                   # rótulo da cena (vai no nome do arquivo e no JSON)
    [string]$Saida = (Join-Path ([IO.Path]::GetTempPath()) 'notch-medicao'),   # pasta dos JSON
    [switch]$Threads,                                            # mostra as 8 threads do host que mais gastam
    [string[]]$Comparar,                                         # dois JSON (antes, depois): só compara, não mede
    [switch]$SoFuncoes                                           # carrega só as funções (usado pelo teste)
)
$ErrorActionPreference = 'Stop'

$HOST_REGEX     = '-File\s+"?[^"]*\\notch2\.ps1'                 # a mesma do notch2.ps1: acha o host pela linha de comando
$POLL_MS        = 500                                            # verificação de filhos novos
$GPU_EVERY_S    = 2                                              # amostra da GPU
$LOG_READ_BYTES = 2MB                                            # só o fim do notch2.log é lido
$LOG_KEEP       = '^.{19} (Sono:|Tela cheia|FPS:)'               # linhas do log que entram no JSON

# ---------- funções puras (testadas em scripts\testes\medir-notch.test.ps1) ----------

# Papel do processo pelo nome do exe e pela linha de comando (a linha fica só na memória)
function Get-ProcessRole([string]$name, [string]$cmd) {
    $n = ([string]$name).ToLowerInvariant()
    $c = [string]$cmd
    if ($n -eq 'msedgewebview2.exe') {
        if ($c -notmatch '--type=([\w-]+)') { return 'webview2-browser' }
        $type = $Matches[1]
        if ($type -eq 'gpu-process') { return 'webview2-gpu' }
        if ($type -eq 'renderer') { return 'webview2-renderer' }
        if ($type -eq 'crashpad-handler') { return 'webview2-crashpad' }
        if ($type -eq 'utility') {
            $sub = 'outro'
            if ($c -match '--utility-sub-type=([\w.\-]+)') { $sub = $Matches[1] }
            return "webview2-utility:$sub"
        }
        return 'webview2-outro'
    }
    if ($n -eq 'powershell.exe' -or $n -eq 'pwsh.exe') {
        if ($c -match $HOST_REGEX) { return 'host' }
        if ($c -match 'adaptador\.ps1') { return 'trabalho' }
        return 'outro'
    }
    if ($n -eq 'node.exe' -and $c -match 'phone[\\/]server\.js') { return 'ponte' }
    if ($n -eq 'conhost.exe') { return 'conhost' }
    if ($n -eq 'claude.exe') { return 'uso' }
    if ($n -eq 'nvidia-smi.exe') { return 'nvidia-smi' }
    return 'outro'
}

# Árvore do notch: o(s) host(s) + todos os descendentes (e o conhost pai do host, no modo sem janela).
# $procs: itens com ProcessId, ParentProcessId, Name, CommandLine. Devolve itens { Pid, Parent, Name, Role }.
function Get-NotchProcessTree($procs) {
    $list = @($procs)
    $byId = @{}
    $kids = @{}
    foreach ($p in $list) {
        $byId[[string]$p.ProcessId] = $p
        $k = [string]$p.ParentProcessId
        if (-not $kids.ContainsKey($k)) { $kids[$k] = New-Object System.Collections.ArrayList }
        [void]$kids[$k].Add($p)
    }
    $result = New-Object System.Collections.ArrayList
    $seen = @{}
    $hosts = @($list | Where-Object { $_.Name -eq 'powershell.exe' -and $_.CommandLine -and ([string]$_.CommandLine -match $HOST_REGEX) })
    foreach ($h in $hosts) {
        $hid = [string]$h.ProcessId
        if ($seen.ContainsKey($hid)) { continue }
        $seen[$hid] = $true
        [void]$result.Add([pscustomobject]@{ Pid = [int]$h.ProcessId; Parent = [int]$h.ParentProcessId; Name = [string]$h.Name; Role = 'host' })
        $par = $byId[[string]$h.ParentProcessId]
        if ($par -and $par.Name -eq 'conhost.exe' -and -not $seen.ContainsKey([string]$par.ProcessId)) {
            $seen[[string]$par.ProcessId] = $true
            [void]$result.Add([pscustomobject]@{ Pid = [int]$par.ProcessId; Parent = [int]$par.ParentProcessId; Name = [string]$par.Name; Role = 'conhost' })
        }
        $queue = New-Object System.Collections.Queue
        $queue.Enqueue($hid)
        while ($queue.Count -gt 0) {
            $cur = [string]$queue.Dequeue()
            if (-not $kids.ContainsKey($cur)) { continue }
            foreach ($c in $kids[$cur]) {
                $cid = [string]$c.ProcessId
                if ($seen.ContainsKey($cid)) { continue }
                $seen[$cid] = $true
                [void]$result.Add([pscustomobject]@{ Pid = [int]$c.ProcessId; Parent = [int]$c.ParentProcessId; Name = [string]$c.Name; Role = (Get-ProcessRole $c.Name $c.CommandLine) })
                $queue.Enqueue($cid)
            }
        }
    }
    return @($result)
}

# (valor final - valor inicial) / segundos, nunca negativo (contador que recomeçou ou processo que sumiu vira 0)
function Measure-Delta($start, $end, [double]$seconds) {
    if ($seconds -le 0) { return 0.0 }
    $d = ([double]$end - [double]$start) / $seconds
    if ($d -lt 0) { return 0.0 }
    return $d
}

# Soma os processos por papel: { papel -> { proc, cpuNucleoPct, trocasPorS, wsMb, privMb, gpu3dPct } }
function Get-RoleSummary($processos) {
    $sum = [ordered]@{}
    foreach ($p in @($processos)) {
        $r = [string]$p.papel
        if (-not $sum.Contains($r)) { $sum[$r] = [pscustomobject]@{ proc = 0; cpuNucleoPct = 0.0; trocasPorS = 0.0; wsMb = 0.0; privMb = 0.0; gpu3dPct = 0.0 } }
        $s = $sum[$r]
        $s.proc += 1
        $s.cpuNucleoPct += [double]$p.cpuNucleoPct
        $s.trocasPorS += [double]$p.trocasPorS
        $s.wsMb += [double]$p.wsMb
        $s.privMb += [double]$p.privMb
        $s.gpu3dPct += [double]$p.gpu3dPct
    }
    return $sum
}

# Antes, depois e diferença por papel (mais o TOTAL). $a e $b são medições já lidas do JSON.
function Compare-Measurement($a, $b) {
    $sa = Get-RoleSummary $a.processos
    $sb = Get-RoleSummary $b.processos
    $roles = New-Object System.Collections.ArrayList
    foreach ($k in $sa.Keys) { [void]$roles.Add($k) }
    foreach ($k in $sb.Keys) { if (-not $roles.Contains($k)) { [void]$roles.Add($k) } }
    $rows = New-Object System.Collections.ArrayList
    $zero = [pscustomobject]@{ proc = 0; cpuNucleoPct = 0.0; trocasPorS = 0.0; wsMb = 0.0; privMb = 0.0; gpu3dPct = 0.0 }
    foreach ($r in $roles) {
        $x = $zero; if ($sa.Contains($r)) { $x = $sa[$r] }
        $y = $zero; if ($sb.Contains($r)) { $y = $sb[$r] }
        [void]$rows.Add([pscustomobject]@{
            papel = $r
            cpuA = [math]::Round($x.cpuNucleoPct, 2); cpuB = [math]::Round($y.cpuNucleoPct, 2); cpuDif = [math]::Round($y.cpuNucleoPct - $x.cpuNucleoPct, 2)
            trocasA = [math]::Round($x.trocasPorS, 1); trocasB = [math]::Round($y.trocasPorS, 1); trocasDif = [math]::Round($y.trocasPorS - $x.trocasPorS, 1)
            wsA = [math]::Round($x.wsMb, 0); wsB = [math]::Round($y.wsMb, 0); wsDif = [math]::Round($y.wsMb - $x.wsMb, 0)
        })
    }
    $ta = $a.total; $tb = $b.total
    [void]$rows.Add([pscustomobject]@{
        papel = 'TOTAL'
        cpuA = [math]::Round([double]$ta.cpuNucleoPct, 2); cpuB = [math]::Round([double]$tb.cpuNucleoPct, 2); cpuDif = [math]::Round([double]$tb.cpuNucleoPct - [double]$ta.cpuNucleoPct, 2)
        trocasA = [math]::Round([double]$ta.trocasPorS, 1); trocasB = [math]::Round([double]$tb.trocasPorS, 1); trocasDif = [math]::Round([double]$tb.trocasPorS - [double]$ta.trocasPorS, 1)
        wsA = [math]::Round([double]$ta.wsMb, 0); wsB = [math]::Round([double]$tb.wsMb, 0); wsDif = [math]::Round([double]$tb.wsMb - [double]$ta.wsMb, 0)
    })
    return @($rows)
}

# Monta o objeto da medição (o que vira JSON). Nenhum campo recebe linha de comando.
function New-Measurement($cena, $inicio, $segundos, $cpuName, $logical, $notchState, $processos, $filhos, $threadsHost, $logLines) {
    $procs = @($processos)
    $tot = [pscustomobject]@{ cpuNucleoPct = 0.0; cpuMaquinaPct = 0.0; trocasPorS = 0.0; wsMb = 0.0; privMb = 0.0; threads = 0; handles = 0; gpu3dPct = 0.0; gpuDedMb = 0.0; gpuCompMb = 0.0 }
    foreach ($p in $procs) {
        $tot.cpuNucleoPct += [double]$p.cpuNucleoPct; $tot.trocasPorS += [double]$p.trocasPorS
        $tot.wsMb += [double]$p.wsMb; $tot.privMb += [double]$p.privMb
        $tot.threads += [int]$p.threads; $tot.handles += [int]$p.handles
        $tot.gpu3dPct += [double]$p.gpu3dPct; $tot.gpuDedMb += [double]$p.gpuDedMb; $tot.gpuCompMb += [double]$p.gpuCompMb
    }
    if ($logical -gt 0) { $tot.cpuMaquinaPct = $tot.cpuNucleoPct / $logical }
    $tot.cpuNucleoPct = [math]::Round($tot.cpuNucleoPct, 2); $tot.cpuMaquinaPct = [math]::Round($tot.cpuMaquinaPct, 3)
    $tot.trocasPorS = [math]::Round($tot.trocasPorS, 1); $tot.wsMb = [math]::Round($tot.wsMb, 1); $tot.privMb = [math]::Round($tot.privMb, 1)
    $tot.gpu3dPct = [math]::Round($tot.gpu3dPct, 2); $tot.gpuDedMb = [math]::Round($tot.gpuDedMb, 1); $tot.gpuCompMb = [math]::Round($tot.gpuCompMb, 1)
    return [ordered]@{
        formato = 1
        cena = [string]$cena
        inicio = ([datetime]$inicio).ToString('yyyy-MM-ddTHH:mm:ss')
        segundos = [int]$segundos
        maquina = [string]$cpuName
        notch = $notchState
        processos = $procs
        total = $tot
        filhos = @($filhos)
        threadsHost = @($threadsHost)
        log = @($logLines)
    }
}

# ---------- leitura (só leitura, nada é alterado) ----------

function Get-ProcessList {
    return @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name, CommandLine)
}

function Get-DataDir {
    if ($env:NOTCH_DATA_DIR) { return $env:NOTCH_DATA_DIR }
    return (Join-Path $env:LOCALAPPDATA 'gustavo-notch')
}

# modo-jogo.ativo, notch.modo e notch.fechado.segundos
function Get-NotchState([string]$dataDir) {
    $gameOn = [IO.File]::Exists((Join-Path $dataDir 'modo-jogo.ativo'))
    $modo = $null
    $segs = $null
    try {
        $cfgPath = Join-Path $dataDir 'config.json'
        if ([IO.File]::Exists($cfgPath)) {
            $cfg = [IO.File]::ReadAllText($cfgPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
            if ($cfg.notch) {
                if ($null -ne $cfg.notch.modo) { $modo = [string]$cfg.notch.modo }
                if ($cfg.notch.fechado -and $null -ne $cfg.notch.fechado.segundos) { $segs = [bool]$cfg.notch.fechado.segundos }
            }
        }
    } catch { }
    return [ordered]@{ modoJogo = $gameOn; modo = $modo; segundos = $segs }
}

# Linhas do notch2.log do período que começam com "Sono:", "Tela cheia" ou "FPS:" (lê só o fim do arquivo)
function Get-NotchLogLines([string]$logPath, [datetime]$since) {
    $out = New-Object System.Collections.ArrayList
    if (-not [IO.File]::Exists($logPath)) { return @() }
    $fs = $null
    try {
        $fs = [IO.File]::Open($logPath, 'Open', 'Read', 'ReadWrite')
        $from = [math]::Max(0L, $fs.Length - [long]$LOG_READ_BYTES)
        [void]$fs.Seek($from, 'Begin')
        $sr = New-Object IO.StreamReader($fs, [Text.Encoding]::UTF8)
        $text = $sr.ReadToEnd()
    } catch { return @() } finally { if ($fs) { $fs.Dispose() } }
    foreach ($line in ($text -split "`r?`n")) {
        if ($line.Length -lt 20 -or $line -notmatch $LOG_KEEP) { continue }
        $dt = [datetime]::MinValue
        if ([datetime]::TryParseExact($line.Substring(0, 19), 'yyyy-MM-dd HH:mm:ss', [Globalization.CultureInfo]::InvariantCulture, 'None', [ref]$dt) -and $dt -ge $since) {
            [void]$out.Add($line)
        }
    }
    return @($out)
}

# Contadores por processo (CPU acumulada, memória, threads, handles) para os pids dados
function Read-ProcSnapshot($pids) {
    $snap = @{}
    foreach ($id in $pids) {
        try {
            $p = [Diagnostics.Process]::GetProcessById([int]$id)
            $snap[[string]$id] = @{ cpu = $p.TotalProcessorTime.TotalSeconds; ws = $p.WorkingSet64; priv = $p.PrivateMemorySize64; threads = $p.Threads.Count; handles = $p.HandleCount }
            $p.Dispose()
        } catch { }
    }
    return $snap
}

# Threads dos processos: trocas de contexto (acumuladas) e CPU (100 ns), com a hora de cada leitura
function Read-ThreadSnapshot($pids) {
    $filter = (@($pids) | ForEach-Object { "IDProcess=$_" }) -join ' OR '
    $rows = @(Get-CimInstance Win32_PerfRawData_PerfProc_Thread -Filter $filter -Property IDProcess, IDThread, ContextSwitchesPersec, PercentProcessorTime, Timestamp_Sys100NS, ElapsedTime)
    $snap = @{}
    foreach ($r in $rows) {
        $snap["$($r.IDProcess):$($r.IDThread)"] = @{ pid = [int]$r.IDProcess; tid = [int]$r.IDThread; cs = [double]$r.ContextSwitchesPersec; cpu = [double]$r.PercentProcessorTime; ts = [double]$r.Timestamp_Sys100NS; start = [double]$r.ElapsedTime }
    }
    return $snap
}

# Motores 3D da GPU: tempo ocupado acumulado (100 ns) por instância, e a hora da leitura
function Read-Gpu3dSnapshot {
    $snap = @{}
    try {
        foreach ($r in @(Get-CimInstance Win32_PerfRawData_GPUPerformanceCounters_GPUEngine -Filter "Name LIKE '%engtype_3D'" -Property Name, UtilizationPercentage, Timestamp_Sys100NS)) {
            if ($r.Name -match '^pid_(\d+)_') { $snap[[string]$r.Name] = @{ pid = [int]$Matches[1]; busy = [double]$r.UtilizationPercentage; ts = [double]$r.Timestamp_Sys100NS } }
        }
    } catch { }
    return $snap
}

# Memória da GPU por processo (bytes -> MB), somando os adaptadores
function Read-GpuMemory {
    $mem = @{}
    try {
        foreach ($r in @(Get-CimInstance Win32_PerfRawData_GPUPerformanceCounters_GPUProcessMemory -Property Name, DedicatedUsage, SharedUsage)) {
            if ($r.Name -match '^pid_(\d+)_') {
                $k = [string]$Matches[1]
                if (-not $mem.ContainsKey($k)) { $mem[$k] = @{ ded = 0.0; comp = 0.0 } }
                $mem[$k].ded += [double]$r.DedicatedUsage / 1MB
                $mem[$k].comp += [double]$r.SharedUsage / 1MB
            }
        }
    } catch { }
    return $mem
}

# ---------- apresentação ----------

function Show-Summary($m) {
    $sum = Get-RoleSummary $m.processos
    Write-Host ''
    Write-Host ("{0,-34} {1,4} {2,10} {3,9} {4,8} {5,8} {6,8}" -f 'Papel', 'Proc', 'CPU %nucl', 'Trocas/s', 'WS MB', 'Priv MB', 'GPU 3D %')
    foreach ($k in $sum.Keys) {
        $s = $sum[$k]
        Write-Host ("{0,-34} {1,4} {2,10:N2} {3,9:N0} {4,8:N0} {5,8:N0} {6,8:N2}" -f $k, $s.proc, $s.cpuNucleoPct, $s.trocasPorS, $s.wsMb, $s.privMb, $s.gpu3dPct)
    }
    $t = $m.total
    Write-Host ("{0,-34} {1,4} {2,10:N2} {3,9:N0} {4,8:N0} {5,8:N0} {6,8:N2}" -f 'TOTAL', @($m.processos).Count, $t.cpuNucleoPct, $t.trocasPorS, $t.wsMb, $t.privMb, $t.gpu3dPct)
    Write-Host ("CPU da máquina: {0:N3} % ({1} threads lógicas) | GPU: dedicada {2:N0} MB, compartilhada {3:N0} MB | threads {4}, handles {5}" -f $t.cpuMaquinaPct, $m.logicalCount, $t.gpuDedMb, $t.gpuCompMb, $t.threads, $t.handles)
}

function Show-Comparison($a, $b) {
    Write-Host ("Antes : cena {0}, {1}, {2} s" -f $a.cena, $a.inicio, $a.segundos)
    Write-Host ("Depois: cena {0}, {1}, {2} s" -f $b.cena, $b.inicio, $b.segundos)
    Write-Host ''
    Write-Host ("{0,-34} | {1,7} {2,7} {3,7} | {4,7} {5,7} {6,7} | {7,6} {8,6} {9,6}" -f 'Papel', 'CPU a', 'CPU d', 'dif', 'tr/s a', 'tr/s d', 'dif', 'MB a', 'MB d', 'dif')
    foreach ($r in (Compare-Measurement $a $b)) {
        Write-Host ("{0,-34} | {1,7:N2} {2,7:N2} {3,7:N2} | {4,7:N0} {5,7:N0} {6,7:N0} | {7,6:N0} {8,6:N0} {9,6:N0}" -f $r.papel, $r.cpuA, $r.cpuB, $r.cpuDif, $r.trocasA, $r.trocasB, $r.trocasDif, $r.wsA, $r.wsB, $r.wsDif)
    }
    Write-Host '(CPU em % de um núcleo; tr/s = trocas de contexto por segundo; MB = memória de trabalho)'
}

function Read-Measurement([string]$path) {
    return ([IO.File]::ReadAllText($path, [Text.Encoding]::UTF8) | ConvertFrom-Json)
}

if ($SoFuncoes) { return }

# ---------- execução ----------

if ($Comparar) {
    $Comparar = @($Comparar | ForEach-Object { $_ -split ',' } | Where-Object { $_.Trim() } | ForEach-Object { $_.Trim() })   # com -File o PowerShell 5.1 entrega "a,b" como uma string só
    if (@($Comparar).Count -ne 2) { Write-Host 'Use -Comparar antes.json,depois.json'; exit 2 }
    foreach ($f in $Comparar) { if (-not [IO.File]::Exists($f)) { Write-Host "Arquivo não encontrado: $f"; exit 2 } }
    Show-Comparison (Read-Measurement $Comparar[0]) (Read-Measurement $Comparar[1])
    exit 0
}

if ($Segundos -lt 2) { $Segundos = 2 }
$cenaSafe = ($Cena.ToLowerInvariant() -replace '[^a-z0-9\-]', '-').Trim('-')
if (-not $cenaSafe) { $cenaSafe = 'cena' }

Write-Host "medir-notch: cena '$cenaSafe', $Segundos s (só leitura; a consulta WMI gasta CPU no WmiPrvSE, fora do notch)"
$tree = @(Get-NotchProcessTree (Get-ProcessList))
if (-not @($tree | Where-Object { $_.Role -eq 'host' })) { Write-Host 'O Notch 2.0 não está aberto (host não encontrado). Nada medido.'; exit 1 }
$pids = @($tree | ForEach-Object { $_.Pid })
$roleOf = @{}; foreach ($t in $tree) { $roleOf[[string]$t.Pid] = $t }
$hostPid = [int](@($tree | Where-Object { $_.Role -eq 'host' })[0].Pid)

$dataDir = Get-DataDir
$startTime = Get-Date
$sw = [Diagnostics.Stopwatch]::StartNew()
$p0 = Read-ProcSnapshot $pids
$t0 = Read-ThreadSnapshot $pids
$gpuPrev = Read-Gpu3dSnapshot
$gpuAcc = @{}          # pid -> tempo ocupado somado (100 ns) dos motores 3D
$gpuSpan = 0.0         # tempo coberto pelas amostras (100 ns)
$lastGpu = $sw.Elapsed.TotalSeconds
$known = @{}; foreach ($id in $pids) { $known[[string]$id] = $true }
$filhos = New-Object System.Collections.ArrayList
$swStart = $sw.Elapsed.TotalSeconds

while (($sw.Elapsed.TotalSeconds - $swStart) -lt $Segundos) {
    Start-Sleep -Milliseconds $POLL_MS
    # filhos novos: descendentes que ainda não vimos (nome do exe e papel; a linha de comando só serve para o papel)
    try {
        $light = @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name)
        $parentOf = @{}; $nameOf = @{}
        foreach ($r in $light) { $parentOf[[string]$r.ProcessId] = [string]$r.ParentProcessId; $nameOf[[string]$r.ProcessId] = [string]$r.Name }
        foreach ($r in $light) {
            $id = [string]$r.ProcessId
            if ($known.ContainsKey($id)) { continue }
            $cur = [string]$r.ParentProcessId; $hops = 0; $desc = $false
            while ($cur -and $hops -lt 12) {
                if ($known.ContainsKey($cur) -and $roleOf.ContainsKey($cur)) { $desc = $true; break }
                if (-not $parentOf.ContainsKey($cur)) { break }
                $cur = $parentOf[$cur]; $hops++
            }
            if (-not $desc) { continue }
            $known[$id] = $true
            $cmd = ''
            try { $one = Get-CimInstance Win32_Process -Filter "ProcessId=$id" -Property CommandLine; if ($one) { $cmd = [string]$one.CommandLine } } catch { }
            $role = Get-ProcessRole $r.Name $cmd
            $roleOf[$id] = [pscustomobject]@{ Pid = [int]$id; Parent = [int]$r.ParentProcessId; Name = [string]$r.Name; Role = $role }
            [void]$filhos.Add([ordered]@{ hora = (Get-Date).ToString('HH:mm:ss'); nome = [string]$r.Name; papel = $role })
        }
    } catch { }
    # GPU 3D: delta entre amostras vizinhas, por instância (instância nova ou que recomeçou conta zero)
    if (($sw.Elapsed.TotalSeconds - $lastGpu) -ge $GPU_EVERY_S) {
        $lastGpu = $sw.Elapsed.TotalSeconds
        $cur = Read-Gpu3dSnapshot
        $dtMax = 0.0
        foreach ($k in $cur.Keys) {
            if (-not $gpuPrev.ContainsKey($k)) { continue }
            $d = $cur[$k].busy - $gpuPrev[$k].busy
            if ($d -lt 0) { $d = 0.0 }
            $key = [string]$cur[$k].pid
            if (-not $gpuAcc.ContainsKey($key)) { $gpuAcc[$key] = 0.0 }
            $gpuAcc[$key] += $d
            $dt = $cur[$k].ts - $gpuPrev[$k].ts
            if ($dt -gt $dtMax) { $dtMax = $dt }
        }
        $gpuSpan += $dtMax
        $gpuPrev = $cur
    }
}

$elapsed = $sw.Elapsed.TotalSeconds - $swStart
$p1 = Read-ProcSnapshot $pids
$t1 = Read-ThreadSnapshot $pids
$gpuMem = Read-GpuMemory
$ncores = [Environment]::ProcessorCount
$cpuName = 'desconhecida'
try { $cpuName = [string](@(Get-CimInstance Win32_Processor -Property Name)[0].Name).Trim() } catch { }

# trocas de contexto por processo (soma das threads que existem nas duas leituras) e CPU/trocas por thread
$csByPid = @{}
$threadRows = New-Object System.Collections.ArrayList
foreach ($k in $t1.Keys) {
    if (-not $t0.ContainsKey($k)) { continue }
    $a = $t0[$k]; $b = $t1[$k]
    $dt = ($b.ts - $a.ts) / 1e7
    $cs = Measure-Delta $a.cs $b.cs $dt
    $cpu = (Measure-Delta $a.cpu $b.cpu $dt) * 100 / 1e7     # (100 ns de CPU)/s -> fração de um núcleo -> %
    $key = [string]$b.pid
    if (-not $csByPid.ContainsKey($key)) { $csByPid[$key] = 0.0 }
    $csByPid[$key] += $cs
    if ($b.pid -eq $hostPid) {
        $startText = ''
        try { $startText = [datetime]::FromFileTime([long]$b.start).ToString('HH:mm:ss') } catch { }
        [void]$threadRows.Add([ordered]@{ tid = $b.tid; inicio = $startText; cpuNucleoPct = [math]::Round($cpu, 2); trocasPorS = [math]::Round($cs, 1) })
    }
}
$threadsHost = @($threadRows | Sort-Object { $_.cpuNucleoPct } -Descending | Select-Object -First 8)

$processos = New-Object System.Collections.ArrayList
$sumiram = 0
foreach ($id in $pids) {
    $k = [string]$id
    if (-not ($p0.ContainsKey($k) -and $p1.ContainsKey($k))) { $sumiram++; continue }
    $a = $p0[$k]; $b = $p1[$k]
    $gpuPct = 0.0
    if ($gpuAcc.ContainsKey($k) -and $gpuSpan -gt 0) { $gpuPct = $gpuAcc[$k] / $gpuSpan * 100 }
    $ded = 0.0; $comp = 0.0
    if ($gpuMem.ContainsKey($k)) { $ded = $gpuMem[$k].ded; $comp = $gpuMem[$k].comp }
    $tcs = 0.0; if ($csByPid.ContainsKey($k)) { $tcs = $csByPid[$k] }
    [void]$processos.Add([ordered]@{
        papel = $roleOf[$k].Role
        pid = [int]$id
        cpuNucleoPct = [math]::Round((Measure-Delta $a.cpu $b.cpu $elapsed) * 100, 2)
        trocasPorS = [math]::Round($tcs, 1)
        wsMb = [math]::Round($b.ws / 1MB, 1)
        privMb = [math]::Round($b.priv / 1MB, 1)
        threads = [int]$b.threads
        handles = [int]$b.handles
        gpu3dPct = [math]::Round($gpuPct, 2)
        gpuDedMb = [math]::Round($ded, 1)
        gpuCompMb = [math]::Round($comp, 1)
    })
}

$state = Get-NotchState $dataDir
$logLines = Get-NotchLogLines (Join-Path $dataDir 'notch2.log') $startTime
$m = New-Measurement $cenaSafe $startTime ([math]::Round($elapsed)) $cpuName $ncores $state @($processos | ForEach-Object { [pscustomobject]$_ }) @($filhos) $threadsHost @($logLines)
$m['logicalCount'] = $ncores

[void][IO.Directory]::CreateDirectory($Saida)
$file = Join-Path $Saida ("medicao-{0}-{1}.json" -f $cenaSafe, $startTime.ToString('yyyyMMdd-HHmmss'))
[IO.File]::WriteAllText($file, (ConvertTo-Json -InputObject $m -Depth 6), (New-Object Text.UTF8Encoding $false))

Show-Summary ([pscustomobject]$m)
if ($sumiram -gt 0) { Write-Host "(aviso: $sumiram processo(s) fecharam durante a medição e ficaram de fora)" }
Write-Host ("Filhos novos na janela: {0}" -f @($filhos).Count)
foreach ($f in $filhos) { Write-Host ("  {0}  {1}  ({2})" -f $f.hora, $f.nome, $f.papel) }
if ($Threads -and $threadsHost.Count -gt 0) {
    Write-Host ''
    Write-Host 'Threads do host que mais gastam:'
    Write-Host ("{0,8} {1,9} {2,10} {3,9}" -f 'tid', 'início', 'CPU %nucl', 'Trocas/s')
    foreach ($t in $threadsHost) { Write-Host ("{0,8} {1,9} {2,10:N2} {3,9:N0}" -f $t.tid, $t.inicio, $t.cpuNucleoPct, $t.trocasPorS) }
}
if (@($logLines).Count -gt 0) { Write-Host ''; Write-Host 'Log do período:'; foreach ($l in $logLines) { Write-Host "  $l" } }
Write-Host ''
Write-Host "Salvo em $file"
