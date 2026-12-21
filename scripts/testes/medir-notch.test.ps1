# Teste do scripts\medir-notch.ps1: só as funções puras, com listas falsas de processos (não mede nada, não abre nada, não toca no notch).
# Cobre: árvore do notch, papéis, delta, soma por papel, comparação, formato do JSON e a garantia de que nenhuma linha de comando vai para o JSON.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\testes\medir-notch.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
$SCRIPT = Join-Path (Split-Path $PSScriptRoot -Parent) 'medir-notch.ps1'
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Assert([string]$name, [bool]$cond, [string]$detail = '') {
    if ($cond) { Write-Host "ok    $name" } else { Write-Host "FALHA $name$(if ($detail) { "`n      $detail" })"; $script:failures++ }
}

# ---------- o arquivo ----------
$bytes = [IO.File]::ReadAllBytes($SCRIPT)
Assert 'script tem BOM UTF-8' ($bytes.Length -gt 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF)
$errs = $null; $tokens = $null
[void][Management.Automation.Language.Parser]::ParseFile($SCRIPT, [ref]$tokens, [ref]$errs)
Check 'parser sem erros' @($errs).Count 0
$src = [IO.File]::ReadAllText($SCRIPT, [Text.Encoding]::UTF8)
# só leitura: nada que pare, apague, abra ou escreva fora do JSON de saída
foreach ($bad in @('Stop-Process', 'Start-Process', 'Remove-Item', 'Set-Content', 'Add-Content', 'Out-File', 'Restart-', '\.Kill\(', '\.CloseMainWindow', 'New-Item', 'Set-ItemProperty')) {
    Assert "script não usa $bad" ($src -notmatch $bad)
}
Check 'só uma escrita de arquivo (o JSON)' @([regex]::Matches($src, 'WriteAllText')).Count 1

. $SCRIPT -SoFuncoes

# ---------- papéis ----------
$hostCmd = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:\Users\x\AppData\Local\Programs\gustavo-notch\notch2\host\notch2.ps1"'
Check 'papel: host' (Get-ProcessRole 'powershell.exe' $hostCmd) 'host'
Check 'papel: powershell qualquer' (Get-ProcessRole 'powershell.exe' 'powershell.exe -File C:\x\outro.ps1') 'outro'
Check 'papel: adaptador do Trabalho' (Get-ProcessRole 'powershell.exe' 'powershell.exe -File "C:\t\adaptador.ps1" status 3') 'trabalho'
Check 'papel: webview2 browser' (Get-ProcessRole 'msedgewebview2.exe' '"msedgewebview2.exe" --embedded-browser-webview=1') 'webview2-browser'
Check 'papel: webview2 gpu' (Get-ProcessRole 'msedgewebview2.exe' '"msedgewebview2.exe" --type=gpu-process --x=1') 'webview2-gpu'
Check 'papel: webview2 renderer' (Get-ProcessRole 'msedgewebview2.exe' '"msedgewebview2.exe" --type=renderer --lang=pt-BR') 'webview2-renderer'
Check 'papel: webview2 crashpad' (Get-ProcessRole 'msedgewebview2.exe' '"msedgewebview2.exe" --type=crashpad-handler /prefetch:7') 'webview2-crashpad'
Check 'papel: webview2 utility network' (Get-ProcessRole 'msedgewebview2.exe' '"msedgewebview2.exe" --type=utility --utility-sub-type=network.mojom.NetworkService') 'webview2-utility:network.mojom.NetworkService'
Check 'papel: webview2 utility storage' (Get-ProcessRole 'msedgewebview2.exe' '"msedgewebview2.exe" --type=utility --utility-sub-type=storage.mojom.StorageService') 'webview2-utility:storage.mojom.StorageService'
Check 'papel: webview2 utility sem sub-tipo' (Get-ProcessRole 'msedgewebview2.exe' '"msedgewebview2.exe" --type=utility') 'webview2-utility:outro'
Check 'papel: webview2 tipo desconhecido' (Get-ProcessRole 'msedgewebview2.exe' '"msedgewebview2.exe" --type=zygote') 'webview2-outro'
Check 'papel: ponte do celular' (Get-ProcessRole 'node.exe' '"node.exe" C:\x\notch2\phone\server.js') 'ponte'
Check 'papel: node qualquer' (Get-ProcessRole 'node.exe' '"node.exe" outro.js') 'outro'
Check 'papel: conhost' (Get-ProcessRole 'conhost.exe' '\??\C:\Windows\system32\conhost.exe 0x4') 'conhost'
Check 'papel: claude /usage' (Get-ProcessRole 'claude.exe' 'claude.exe -p /usage') 'uso'
Check 'papel: nvidia-smi' (Get-ProcessRole 'nvidia-smi.exe' 'nvidia-smi --query-gpu=temperature.gpu') 'nvidia-smi'
Check 'papel: sem nome nem linha' (Get-ProcessRole '' $null) 'outro'

# ---------- árvore ----------
function P($id, $parent, $name, $cmd) { [pscustomobject]@{ ProcessId = $id; ParentProcessId = $parent; Name = $name; CommandLine = $cmd } }
$fake = @(
    (P 4 0 'System' $null),
    (P 90 4 'conhost.exe' '\??\conhost.exe --headless'),
    (P 100 90 'powershell.exe' $hostCmd),
    (P 101 100 'msedgewebview2.exe' '"msedgewebview2.exe" --embedded-browser-webview=1'),
    (P 102 101 'msedgewebview2.exe' '"msedgewebview2.exe" --type=gpu-process'),
    (P 103 101 'msedgewebview2.exe' '"msedgewebview2.exe" --type=renderer'),
    (P 104 101 'msedgewebview2.exe' '"msedgewebview2.exe" --type=utility --utility-sub-type=network.mojom.NetworkService'),
    (P 105 101 'msedgewebview2.exe' '"msedgewebview2.exe" --type=crashpad-handler'),
    (P 106 100 'node.exe' '"node.exe" C:\x\phone\server.js'),
    (P 107 106 'conhost.exe' 'conhost.exe 0x4'),
    (P 200 4 'powershell.exe' 'powershell.exe -File C:\outro\medir-notch.ps1 -Cena fechado'),
    (P 201 200 'conhost.exe' 'conhost.exe 0x4'),
    (P 300 4 'msedgewebview2.exe' '"msedgewebview2.exe" --type=renderer')
)
$tree = @(Get-NotchProcessTree $fake)
Check 'árvore: pids do notch' (@($tree | ForEach-Object { $_.Pid } | Sort-Object)) @(90, 100, 101, 102, 103, 104, 105, 106, 107)
$byPid = @{}; foreach ($t in $tree) { $byPid[[string]$t.Pid] = $t.Role }
Check 'árvore: host' $byPid['100'] 'host'
Check 'árvore: conhost pai do host' $byPid['90'] 'conhost'
Check 'árvore: gpu' $byPid['102'] 'webview2-gpu'
Check 'árvore: renderer' $byPid['103'] 'webview2-renderer'
Check 'árvore: utility' $byPid['104'] 'webview2-utility:network.mojom.NetworkService'
Check 'árvore: crashpad' $byPid['105'] 'webview2-crashpad'
Check 'árvore: ponte' $byPid['106'] 'ponte'
Check 'árvore: conhost da ponte' $byPid['107'] 'conhost'
Assert 'árvore: o próprio medidor (200) e o webview solto (300) ficam de fora' (-not $byPid.ContainsKey('200') -and -not $byPid.ContainsKey('201') -and -not $byPid.ContainsKey('300'))
Check 'árvore: sem notch aberto' @(Get-NotchProcessTree @((P 200 4 'powershell.exe' 'powershell.exe -File x.ps1'))).Count 0
Check 'árvore: ciclo de pids não trava' @(Get-NotchProcessTree @((P 100 101 'powershell.exe' $hostCmd), (P 101 100 'msedgewebview2.exe' '"msedgewebview2.exe"'))).Count 2

# ---------- delta ----------
Check 'delta: 10 em 2 s' (Measure-Delta 0 10 2) 5
Check 'delta: contador que recomeçou vira 0' (Measure-Delta 100 5 2) 0
Check 'delta: tempo zero' (Measure-Delta 0 10 0) 0
Check 'delta: fração' ([math]::Round((Measure-Delta 1.0 1.5 10), 3)) 0.05

# ---------- soma por papel e comparação ----------
function Proc($papel, $id, $cpu, $tr, $ws, $priv, $gpu) { [pscustomobject]@{ papel = $papel; pid = $id; cpuNucleoPct = $cpu; trocasPorS = $tr; wsMb = $ws; privMb = $priv; threads = 10; handles = 100; gpu3dPct = $gpu; gpuDedMb = 0; gpuCompMb = 0 }
}
$logL = @('2026-12-21 10:00:01 Sono: deep (tela cheia jogo)')
$st = [ordered]@{ modoJogo = $false; modo = 'notch'; segundos = $true }
$antes = New-Measurement 'fechado' ([datetime]'2026-12-21T10:00:00') 60 'CPU Falsa' 24 $st @(
    (Proc 'host' 100 3.0 200 150 240 0),
    (Proc 'webview2-gpu' 102 1.0 90 150 170 0.3),
    (Proc 'webview2-renderer' 103 0.8 56 120 66 0),
    (Proc 'webview2-utility:network.mojom.NetworkService' 104 0.0 1 30 10 0),
    (Proc 'webview2-utility:network.mojom.NetworkService' 108 0.1 1 3 2 0)
) @() @() $logL
$depois = New-Measurement 'fechado' ([datetime]'2026-12-21T10:30:00') 60 'CPU Falsa' 24 $st @(
    (Proc 'host' 100 0.6 50 150 240 0),
    (Proc 'webview2-gpu' 102 0.5 40 150 170 0.1),
    (Proc 'ponte' 106 0.2 2 60 40 0)
) @() @() @()
Check 'total antes: cpu' $antes.total.cpuNucleoPct 4.9
Check 'total antes: trocas' $antes.total.trocasPorS 348
Check 'total antes: cpu da máquina (24 threads)' $antes.total.cpuMaquinaPct 0.204
Check 'total antes: ws' $antes.total.wsMb 453
$rs = Get-RoleSummary $antes.processos
Check 'soma por papel: dois utility iguais viram um' $rs['webview2-utility:network.mojom.NetworkService'].proc 2
Check 'soma por papel: cpu do utility' ([math]::Round($rs['webview2-utility:network.mojom.NetworkService'].cpuNucleoPct, 2)) 0.1
$cmp = @(Compare-Measurement ([pscustomobject]$antes) ([pscustomobject]$depois))
$cm = @{}; foreach ($r in $cmp) { $cm[$r.papel] = $r }
Check 'comparar: papéis (união + TOTAL)' (@($cmp | ForEach-Object { $_.papel })) @('host', 'webview2-gpu', 'webview2-renderer', 'webview2-utility:network.mojom.NetworkService', 'ponte', 'TOTAL')
Check 'comparar: host antes' $cm['host'].cpuA 3
Check 'comparar: host depois' $cm['host'].cpuB 0.6
Check 'comparar: host diferença' $cm['host'].cpuDif -2.4
Check 'comparar: papel que sumiu fica 0 depois' $cm['webview2-renderer'].cpuB 0
Check 'comparar: papel novo fica 0 antes' $cm['ponte'].cpuA 0
Check 'comparar: trocas do host' $cm['host'].trocasDif -150
Check 'comparar: total cpu diferença' $cm['TOTAL'].cpuDif -3.6

# ---------- JSON ----------
$m = New-Measurement 'fechado' ([datetime]'2026-12-21T10:00:00') 60 'CPU Falsa' 24 $st @(
    (Proc 'host' 100 3.0 200 150 240 0)
) @([ordered]@{ hora = '10:00:05'; nome = 'nvidia-smi.exe'; papel = 'nvidia-smi' }) @([ordered]@{ tid = 5; inicio = '10:00:00'; cpuNucleoPct = 1.2; trocasPorS = 90 }) $logL
$m['logicalCount'] = 24
$json = ConvertTo-Json -InputObject $m -Depth 6
$back = $json | ConvertFrom-Json
Check 'json: formato' $back.formato 1
Check 'json: cena' $back.cena 'fechado'
Check 'json: início' $back.inicio '2026-12-21T10:00:00'
Check 'json: máquina só o nome da CPU' $back.maquina 'CPU Falsa'
Check 'json: notch.modo' $back.notch.modo 'notch'
Check 'json: notch.segundos' $back.notch.segundos $true
Check 'json: notch.modoJogo' $back.notch.modoJogo $false
Check 'json: um processo' @($back.processos).Count 1
Check 'json: campos do processo' (@($back.processos[0].PSObject.Properties.Name) -join ',') 'papel,pid,cpuNucleoPct,trocasPorS,wsMb,privMb,threads,handles,gpu3dPct,gpuDedMb,gpuCompMb'
Check 'json: filho com hora, nome e papel' (@($back.filhos[0].PSObject.Properties.Name) -join ',') 'hora,nome,papel'
Check 'json: thread do host' $back.threadsHost[0].tid 5
Check 'json: log' $back.log[0] $logL[0]
$topKeys = @($back.PSObject.Properties.Name) -join ','
Check 'json: chaves de cima' $topKeys 'formato,cena,inicio,segundos,maquina,notch,processos,total,filhos,threadsHost,log,logicalCount'
# nenhuma linha de comando no JSON (nem pedaço dela)
foreach ($frag in @('--type=', '--utility-sub-type', 'server.js', 'notch2.ps1', '-File', 'ExecutionPolicy', 'embedded-browser', 'adaptador.ps1', 'AppData', 'C:\\Users')) {
    Assert "json não tem '$frag'" ($json.IndexOf($frag, [StringComparison]::OrdinalIgnoreCase) -lt 0)
}
Assert 'json: nenhum campo chamado CommandLine/cmd' ($json -notmatch '(?i)commandline|"cmd"')

if ($script:failures -eq 0) { Write-Host "`nTudo certo."; exit 0 } else { Write-Host "`n$($script:failures) falha(s)."; exit 1 }
