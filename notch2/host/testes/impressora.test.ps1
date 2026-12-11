# Teste do printer.ps1 / printer.cs (módulo Impressora 3D): config, leitura das respostas, avisos, HTTP de verdade contra o
# OctoPrint falso (testes\fakes\octoprint-falso.js, em 127.0.0.1), reserva, esfriar, módulo desligado e vazamento da chave.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\impressora.test.ps1
# Precisa do node no PATH. Tudo numa pasta temporária ($DATA); NUNCA toca no octoprint.json real nem na impressora de verdade.
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$FAKE = Join-Path $PSScriptRoot 'fakes\octoprint-falso.js'
$KEY = 'CHAVE-FALSA-TESTE-0123456789abcdef'      # a chave que o servidor falso aceita
$WRONG_KEY = 'OUTRA-CHAVE-ERRADA-9876543210zyxwv'
$script:failures = 0
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]
$script:sentJson = New-Object System.Collections.Generic.List[string]
$script:clipboard = $null
$script:server = $null

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Host 'FALHA: o node não está no PATH (o servidor falso precisa dele)'; exit 1 }
[System.Net.WebRequest]::DefaultWebProxy = $null   # as chamadas de controle do teste vão direto ao 127.0.0.1

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
Add-Type -AssemblyName WindowsBase, PresentationCore, PresentationFramework
$DATA = Join-Path ([IO.Path]::GetTempPath()) ("notch-impressora-teste-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
$DATA = (New-Item -ItemType Directory -Force -Path $DATA).FullName
$LOG = Join-Path $DATA 'notch2.log'
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg); [IO.File]::AppendAllText($LOG, "$msg`n", [Text.Encoding]::UTF8) }
# Igual ao Send-ToUi do window.ps1: a mensagem passa pelo mesmo JSON (-Depth 5) e volta como objeto
function Send-ToUi($obj) { $j = ($obj | ConvertTo-Json -Compress -Depth 5); $script:sentJson.Add($j); $script:sent.Add(($j | ConvertFrom-Json)) }
$env:NOTCH_PRINTER_TIMEOUT_MS = '800'
. (Join-Path $HOST_DIR 'printer.ps1')
$script:fakeOnline = $true
function Test-PrinterOnline { $script:fakeOnline }
function Set-PrinterClipboard([string]$text) { $script:clipboard = $text }   # não mexe na área de transferência de verdade

function Get-Sent { @($script:sent | Where-Object { $_.type -eq 'printer' }) }
function Get-LastPrinter { $s = Get-Sent; $s[$s.Count - 1] }
function Wait-Printer([int]$maxMs = 15000) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($script:printerJob -and $sw.ElapsedMilliseconds -lt $maxMs) { Step-PrinterPoll; Start-Sleep -Milliseconds 30 }
    $sw.ElapsedMilliseconds
}
function Write-Cfg($obj) {
    [IO.File]::WriteAllText($PRINTER_CONFIG, (ConvertTo-Json -InputObject $obj -Depth 4), (New-Object Text.UTF8Encoding $false))
    [void](Update-PrinterConfig -Force)
}
function Write-GoodCfg([string]$url, $extra = @{}) {
    $cfg = [ordered]@{ url = $url; apiKey = $KEY; nome = 'Ender 3 V3 SE'; avisoMin = 15 }
    foreach ($k in $extra.Keys) { $cfg[$k] = $extra[$k] }
    Write-Cfg $cfg
}
function Invoke-Fake([string]$method, [string]$path, $body = $null) {
    $args2 = @{ Method = $method; Uri = "$($script:base)$path"; UseBasicParsing = $true }
    if ($null -ne $body) { $args2.Body = ($body | ConvertTo-Json -Compress); $args2.ContentType = 'application/json' }
    Invoke-RestMethod @args2
}
function Set-Scenario([string]$name) { [void](Invoke-Fake 'POST' '/__falso/cenario' @{ cenario = $name }) }
# O Invoke-RestMethod do 5.1 devolve um JSON de lista como um objeto só: o foreach desenrola
function Get-Registry { $raw = Invoke-Fake 'GET' '/__falso/registro'; @(foreach ($item in $raw) { $item }) }
function Clear-Registry { [void](Invoke-Fake 'POST' '/__falso/limpar') }
function Read-Now { Invoke-PrinterTick; [void](Wait-Printer) }   # um ciclo completo
function Send-Ui([hashtable]$msg) { Invoke-PrinterAction ([pscustomobject]$msg) }
function New-Reply([int]$status, $body = $null, $error2 = $null) { [pscustomobject]@{ Status = $status; Body = $body; Error = $error2; Ms = 1 } }
function ConvertTo-BodyJson($obj) { ConvertTo-Json -InputObject $obj -Depth 6 -Compress }
$utc = [DateTime]::UtcNow

try {
    # ================= funções puras =================
    # ----- URL e chave -----
    Check 'url: barra final sai' (ConvertTo-PrinterUrl 'http://octoprint.local:5000/') 'http://octoprint.local:5000'
    Check 'url: caminho de proxy é permitido' (ConvertTo-PrinterUrl 'https://h.exemplo/octo/') 'https://h.exemplo/octo'
    Check 'url: sem esquema vale nada' ($null -eq (ConvertTo-PrinterUrl 'octoprint.local:5000')) $true
    Check 'url: usuário na URL vale nada' ($null -eq (ConvertTo-PrinterUrl 'http://u:p@h:5000')) $true
    Check 'url: com ? vale nada' ($null -eq (ConvertTo-PrinterUrl 'http://h:5000?x=1')) $true
    Check 'url: com # vale nada' ($null -eq (ConvertTo-PrinterUrl 'http://h:5000/#a')) $true
    Check 'url: ftp vale nada' ($null -eq (ConvertTo-PrinterUrl 'ftp://h')) $true
    Check 'url: com espaço vale nada' ($null -eq (ConvertTo-PrinterUrl 'http://h :5000')) $true
    Check 'url: acima de 200 vale nada' ($null -eq (ConvertTo-PrinterUrl ('http://h/' + ('a' * 200)))) $true
    Check 'url: número não vale' ($null -eq (ConvertTo-PrinterUrl 5)) $true
    Check 'chave: válida' (Test-PrinterKey $KEY) $KEY
    Check 'chave: espaços nas pontas saem' (Test-PrinterKey "  $KEY ") $KEY
    Check 'chave: vazia' ($null -eq (Test-PrinterKey '')) $true
    Check 'chave: curta' ($null -eq (Test-PrinterKey 'curta-123')) $true
    Check 'chave: com espaço no meio' ($null -eq (Test-PrinterKey 'tem espaco dentro 1234567890')) $true
    Check 'chave: placeholder COLE_ não vale' ($null -eq (Test-PrinterKey 'COLE_SUA_CHAVE_AQUI_123456')) $true
    Check 'chave: número não vale' ($null -eq (Test-PrinterKey 1234567890123456)) $true

    # ----- config em arquivo -----
    Check 'config: sem arquivo = missing' (Read-PrinterConfig).state 'missing'
    [IO.File]::WriteAllText($PRINTER_CONFIG, (ConvertTo-Json @{ url = 'http://h:5000'; apiKey = $KEY; nome = 'Minha'; avisoMin = 7; outra = 1 }), (New-Object Text.UTF8Encoding $true))
    $c = Read-PrinterConfig
    Check 'config: com BOM e chaves extras lê' @($c.state, $c.urls[0], $c.name, $c.hotMinutes, $c.hasKey, $c.hasFallback) @('ok', 'http://h:5000', 'Minha', 7, $true, $false)
    [IO.File]::WriteAllText($PRINTER_CONFIG, '{ "apiKey": "' + $KEY + '", quebrado }')
    $Error.Clear()
    $c = Read-PrinterConfig
    Check 'config: JSON ruim = invalid json, sem chave' @($c.state, $c.error, $c.hasKey, ($null -eq $c.key)) @('invalid', 'json', $false, $true)
    Check 'config: JSON ruim não deixa a chave no $Error' (@($Error | Where-Object { "$_" -like "*CHAVE-FALSA*" }).Count) 0
    [IO.File]::WriteAllText($PRINTER_CONFIG, ('{ "url": "http://h:5000", "apiKey": "' + $KEY + '", "x": "' + ('a' * 5000) + '" }'))
    $c = Read-PrinterConfig
    Check 'config: arquivo de 5 KB = tooBig' @($c.state, $c.error) @('invalid', 'tooBig')
    Write-Cfg @{ url = 'octoprint.local:5000'; apiKey = $KEY }
    Check 'config: url sem esquema = erro url' (Read-PrinterConfig).error 'url'
    Write-Cfg @{ url = 'http://h:5000'; urlReserva = 'ftp://x'; apiKey = $KEY }
    Check 'config: urlReserva inválida = erro url' (Read-PrinterConfig).error 'url'
    Write-Cfg @{ url = 'http://h:5000'; urlReserva = ''; apiKey = $KEY }
    Check 'config: urlReserva vazia = sem reserva' @((Read-PrinterConfig).state, (Read-PrinterConfig).hasFallback) @('ok', $false)
    Write-Cfg @{ url = 'http://h:5000'; urlReserva = 'http://100.1.2.3:5000'; apiKey = $KEY }
    Check 'config: com reserva' @((Read-PrinterConfig).urls.Count, (Read-PrinterConfig).hasFallback) @(2, $true)
    Write-Cfg @{ url = 'http://h:5000' }
    $c = Read-PrinterConfig
    Check 'config: sem apiKey = erro key' @($c.error, $c.hasKey) @('key', $false)
    Write-Cfg @{ url = 'http://h:5000'; apiKey = 'COLE_SUA_CHAVE_AQUI_123456' }
    Check 'config: placeholder COLE_ = erro key' (Read-PrinterConfig).error 'key'
    Write-Cfg @{ url = 'http://h:5000'; apiKey = 'curta' }
    Check 'config: chave curta = erro key' (Read-PrinterConfig).error 'key'
    Write-GoodCfg 'http://h:5000' @{ nome = ('N' * 40) }
    Check 'config: nome com 40 fica com 30' (Read-PrinterConfig).name ('N' * 30)
    Write-GoodCfg 'http://h:5000' @{ nome = '' }
    Check 'config: nome vazio = Impressora 3D' (Read-PrinterConfig).name 'Impressora 3D'
    foreach ($case in @(@(0, 1), @(999, 240), @('x', 15), @(15.4, 15), @($true, 15))) {
        Write-GoodCfg 'http://h:5000' @{ avisoMin = $case[0] }
        Check "config: avisoMin $($case[0]) -> $($case[1])" (Read-PrinterConfig).hotMinutes $case[1]
    }
    Remove-Item $PRINTER_CONFIG -Force

    # ----- fases -----
    Check 'fase: operational' (Get-PrinterPhase @{ operational = $true; ready = $true }) 'operational'
    Check 'fase: printing vence operational' (Get-PrinterPhase @{ operational = $true; printing = $true }) 'printing'
    Check 'fase: paused' (Get-PrinterPhase @{ operational = $true; paused = $true }) 'paused'
    Check 'fase: pausing = paused' (Get-PrinterPhase @{ operational = $true; printing = $true; pausing = $true }) 'paused'
    Check 'fase: cancelling = printing' (Get-PrinterPhase @{ operational = $true; cancelling = $true }) 'printing'
    Check 'fase: finishing = printing' (Get-PrinterPhase @{ operational = $true; finishing = $true }) 'printing'
    Check 'fase: error' (Get-PrinterPhase @{ error = $true; operational = $true }) 'error'
    Check 'fase: closedOrError sem operational = error' (Get-PrinterPhase @{ closedOrError = $true }) 'error'
    Check 'fase: sem flags conhecidos = other' (Get-PrinterPhase @{ sdReady = $true }) 'other'
    Check 'fase: sem flags = other' (Get-PrinterPhase $null) 'other'

    # ----- respostas -----
    $okPrinter = ConvertTo-BodyJson @{ state = @{ text = "Operational$([char]27)[31m"; flags = @{ operational = $true; ready = $true } }; temperature = @{ tool0 = @{ actual = 209.84; target = 210 }; bed = @{ actual = 59.9; target = 'NaN' } } }
    $okJob = ConvertTo-BodyJson @{ job = @{ file = @{ name = 'a.gcode'; display = "Peça $([char]7)ção.gcode" } }; progress = @{ completion = 42.54; printTimeLeft = 3720; printTime = 1800 }; state = 'Printing' }
    $okVersion = ConvertTo-BodyJson @{ api = '0.1'; server = '2.0.1'; text = 'OctoPrint 2.0.1' }
    $r = ConvertFrom-PrinterReplies @((New-Reply 200 $okVersion), (New-Reply 200 $okPrinter), (New-Reply 200 $okJob)) $true
    Check 'respostas: ok completa' @($r.status, $r.version, $r.phase, $r.progress, $r.timeLeft, $r.printTime, $r.file) @('ok', '2.0.1', 'operational', 42.5, 3720, 1800, 'Peça ção.gcode')
    Check 'respostas: temperatura arredonda a 1 casa; texto "NaN" vira nulo' @($r.tool.actual, $r.tool.target, $r.bed.actual, ($null -eq $r.bed.target)) @(209.8, 210, 59.9, $true)
    Check 'respostas: texto sem caractere de controle' $r.stateText 'Operational[31m'
    $r = ConvertFrom-PrinterReplies @((New-Reply 200 $okPrinter), (New-Reply 200 $okJob)) $false
    Check 'respostas: sem versão' @($r.status, ($null -eq $r.version)) @('ok', $true)
    $r = ConvertFrom-PrinterReplies @((New-Reply 200 (ConvertTo-BodyJson @{ state = @{ text = 'Operational'; flags = @{ operational = $true } }; temperature = @{ bed = @{ actual = 20; target = 0 } } })), (New-Reply 409 'x')) $false
    Check 'respostas: tool0 ausente = nulos e /api/job sem corpo não quebra' @($r.status, ($null -eq $r.tool.actual), ($null -eq $r.tool.target), $r.bed.actual, ($null -eq $r.progress)) @('ok', $true, $true, 20, $true)
    $r = ConvertFrom-PrinterReplies @((New-Reply 409 'Printer is not operational'), (New-Reply 200 (ConvertTo-BodyJson @{ state = 'Offline' }))) $false
    Check 'respostas: 409 = disconnected com o texto do job' @($r.status, $r.code, $r.stateText) @('disconnected', 409, 'Offline')
    $r = ConvertFrom-PrinterReplies @((New-Reply 403 'x'), (New-Reply 0 $null 'skipped'), (New-Reply 0 $null 'skipped')) $true
    Check 'respostas: 403 = auth' @($r.status, $r.code) @('auth', 403)
    $r = ConvertFrom-PrinterReplies @((New-Reply 401 'x'), (New-Reply 0 $null 'skipped')) $false
    Check 'respostas: 401 = auth' @($r.status, $r.code) @('auth', 401)
    $r = ConvertFrom-PrinterReplies @((New-Reply 302 $null 'redirect'), (New-Reply 0 $null 'skipped')) $false
    Check 'respostas: redirect' @($r.status, $r.netError) @('unreachable', 'redirect')
    $r = ConvertFrom-PrinterReplies @((New-Reply 0 $null 'dns'), (New-Reply 0 $null 'skipped')) $false
    Check 'respostas: dns' @($r.status, $r.netError) @('unreachable', 'dns')
    $r = ConvertFrom-PrinterReplies @((New-Reply 200 $null 'tooLarge'), (New-Reply 0 $null 'skipped')) $false
    Check 'respostas: tooLarge' @($r.status, $r.netError) @('unreachable', 'tooLarge')
    $r = ConvertFrom-PrinterReplies @((New-Reply 200 '<html>oi</html>'), (New-Reply 200 '<html>oi</html>')) $false
    Check 'respostas: HTML = badResponse' @($r.status, $r.netError) @('unreachable', 'badResponse')
    $r = ConvertFrom-PrinterReplies @((New-Reply 200 '[1,2]'), (New-Reply 200 '{}')) $false
    Check 'respostas: JSON que não é objeto = badResponse' $r.netError 'badResponse'
    $r = ConvertFrom-PrinterReplies @((New-Reply 404 'x'), (New-Reply 200 $okPrinter), (New-Reply 200 $okJob)) $true
    Check 'respostas: /api/version que não é 200 = badResponse' $r.netError 'badResponse'
    $r = ConvertFrom-PrinterReplies $null $false
    Check 'respostas: tarefa que falhou = network' $r.netError 'network'
    $r = ConvertFrom-PrinterReplies @((New-Reply 500 'x'), (New-Reply 200 '{}')) $false
    Check 'respostas: 500 = badResponse' $r.netError 'badResponse'
    $r = ConvertFrom-PrinterReplies @((New-Reply 200 (ConvertTo-BodyJson @{ state = @{ text = 'x'; flags = @{ operational = $true } }; temperature = @{ tool0 = @{ actual = 99999; target = -500 } } })), (New-Reply 200 (ConvertTo-BodyJson @{ progress = @{ completion = 150 } }))) $false
    Check 'respostas: números fora do intervalo viram nulo' @(($null -eq $r.tool.actual), ($null -eq $r.tool.target), ($null -eq $r.progress)) @($true, $true, $true)

    # ----- tracker -----
    function New-Read([string]$phase, $tool = 0, $bed = 0, $progress = $null, $printTime = $null, [string]$status = 'ok') {
        @{ status = $status; phase = $phase; tool = @{ actual = 20; target = $tool }; bed = @{ actual = 20; target = $bed }; progress = $progress; printTime = $printTime }
    }
    $t0 = [DateTime]::new(2026, 12, 10, 12, 0, 0, [DateTimeKind]::Utc)
    $tr = @{ hotSince = $null; hotNotified = $false; lastPhase = $null }
    $s = Step-PrinterTracker $tr (New-Read 'operational' 210 60) $t0 15
    Check 'tracker: primeira leitura quente abre o episódio sem aviso' @(($null -ne $s.tracker.hotSince), ($null -eq $s.notice)) @($true, $true)
    $s = Step-PrinterTracker $s.tracker (New-Read 'operational' 210 60) $t0.AddMinutes(14) 15
    Check 'tracker: 14 min sem aviso' ($null -eq $s.notice) $true
    $s = Step-PrinterTracker $s.tracker (New-Read 'operational' 210 60) $t0.AddMinutes(15) 15
    Check 'tracker: 15 min com aviso' @($s.notice.kind, $s.notice.paused, $s.notice.minutes, $s.notice.tool, $s.notice.bed, $s.notice.id) @('hotIdle', $false, 15, 210, 60, "hotIdle:$($t0.ToString('o'))")
    $s = Step-PrinterTracker $s.tracker (New-Read 'operational' 210 60) $t0.AddMinutes(16) 15
    Check 'tracker: 16 min não repete' ($null -eq $s.notice) $true
    $s = Step-PrinterTracker @{ hotSince = $t0; hotNotified = $true; lastPhase = 'operational' } @{ status = 'unreachable' } $t0.AddMinutes(30) 15
    Check 'tracker: sem resposta mantém o episódio' @(($s.tracker.hotSince -eq $t0), $s.tracker.hotNotified, ($null -eq $s.notice)) @($true, $true, $true)
    $s = Step-PrinterTracker @{ hotSince = $t0; hotNotified = $true; lastPhase = 'operational' } (New-Read 'operational' 0 0) $t0.AddMinutes(31) 15
    Check 'tracker: esfriar zera o episódio' @(($null -eq $s.tracker.hotSince), $s.tracker.hotNotified) @($true, $false)
    $s = Step-PrinterTracker $s.tracker (New-Read 'operational' 0 60) $t0.AddMinutes(40) 15
    $s = Step-PrinterTracker $s.tracker (New-Read 'operational' 0 60) $t0.AddMinutes(55) 15
    Check 'tracker: novo episódio com id novo' $s.notice.id "hotIdle:$($t0.AddMinutes(40).ToString('o'))"
    $s = Step-PrinterTracker @{ hotSince = $t0; hotNotified = $false; lastPhase = 'operational' } @{ status = 'disconnected' } $t0.AddMinutes(20) 15
    Check 'tracker: 409 zera o episódio sem aviso' @(($null -eq $s.tracker.hotSince), ($null -eq $s.notice)) @($true, $true)
    $s = Step-PrinterTracker @{ hotSince = $t0; hotNotified = $false; lastPhase = 'paused' } (New-Read 'paused' 210 60) $t0.AddMinutes(15) 15
    Check 'tracker: pausada e quente avisa com paused' @($s.notice.kind, $s.notice.paused) @('hotIdle', $true)
    $s = Step-PrinterTracker @{ hotSince = $t0; hotNotified = $false; lastPhase = 'operational' } (New-Read 'printing' 210 60 10) $t0.AddMinutes(15) 15
    Check 'tracker: imprimindo encerra o episódio sem aviso' @(($null -eq $s.tracker.hotSince), ($null -eq $s.notice)) @($true, $true)
    $s = Step-PrinterTracker @{ hotSince = $null; hotNotified = $false; lastPhase = 'printing' } (New-Read 'operational' 0 0 100 8040) $t0 15
    Check 'tracker: printing -> operational a 100% = terminou' @($s.notice.kind, $s.notice.printTime, $s.notice.id) @('finished', 8040, "finished:$($t0.ToString('o'))")
    $s = Step-PrinterTracker @{ hotSince = $null; hotNotified = $false; lastPhase = 'paused' } (New-Read 'operational' 0 0 99.5 100) $t0 15
    Check 'tracker: pausada -> operational a 99,5% = terminou' $s.notice.kind 'finished'
    $s = Step-PrinterTracker @{ hotSince = $null; hotNotified = $false; lastPhase = 'printing' } (New-Read 'operational' 0 0 37) $t0 15
    Check 'tracker: a 37% (cancelada) não avisa' ($null -eq $s.notice) $true
    $s = Step-PrinterTracker @{ hotSince = $null; hotNotified = $false; lastPhase = $null } (New-Read 'operational' 0 0 100 8040) $t0 15
    Check 'tracker: primeira leitura a 100% não avisa' ($null -eq $s.notice) $true
    Check 'intervalo: tela aberta e ok = 5 s' @((Get-PrinterInterval 'ok' $true), (Get-PrinterInterval 'disconnected' $true), (Get-PrinterInterval 'connecting' $true)) @(5, 5, 5)
    Check 'intervalo: chave recusada, sem resposta, sem config e tela fechada = 60 s' @((Get-PrinterInterval 'auth' $true), (Get-PrinterInterval 'unreachable' $true), (Get-PrinterInterval 'unconfigured' $true), (Get-PrinterInterval 'ok' $false)) @(60, 60, 60, 60)

    # ================= HTTP de verdade contra o falso =================
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = (Get-Command node).Source
    $psi.Arguments = "`"$FAKE`""
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true
    $script:server = [System.Diagnostics.Process]::Start($psi)
    $firstLine = $script:server.StandardOutput.ReadLineAsync()
    if (-not $firstLine.Wait(8000)) { throw 'o servidor falso não subiu' }
    $port = [int](ConvertFrom-Json $firstLine.Result).port
    $script:base = "http://127.0.0.1:$port"
    Check 'falso: sobe em 127.0.0.1 com porta' ($port -gt 0) $true

    # ----- sem arquivo: nenhuma chamada de rede -----
    Clear-Registry
    Start-PrinterSchedule
    Invoke-PrinterTick; Invoke-PrinterTick; Invoke-PrinterTick
    $m = Get-LastPrinter
    Check 'sem arquivo: unconfigured com modelo, sem erro' @($m.status, $m.configError, [bool]$m.template, $m.hasKey, $m.configPath) @('unconfigured', $null, $true, $false, $PRINTER_CONFIG)
    Check 'sem arquivo: 3 ciclos = 0 requisições' @(Get-Registry).Count 0
    Check 'sem arquivo: o modelo não tem chave nem endereço de verdade' @(($m.template -match 'apiKey": ""'), ($m.template -match '100\.x\.y\.z'), ($m.template -match 'octoprint\.local')) @($true, $true, $false)
    Send-Ui @{ type = 'printerAction'; action = 'copyTemplate' }
    Check 'copyTemplate: copia o modelo' $script:clipboard $PRINTER_TEMPLATE
    Check 'copyTemplate: o modelo é um JSON válido' ((ConvertFrom-Json $PRINTER_TEMPLATE).nome) 'Ender 3 V3 SE'
    $count = Get-Sent
    Send-Printer
    Check 'mensagem: só manda se mudou' (Get-Sent).Count $count.Count
    $script:logLines.Clear()
    Write-Cfg @{ url = 'octoprint.local:5000'; apiKey = $KEY }
    Invoke-PrinterTick
    $m = Get-LastPrinter
    Check 'arquivo com url ruim: unconfigured com configError url, 0 requisições' @($m.status, $m.configError, @(Get-Registry).Count) @('unconfigured', 'url', 0)
    Check 'arquivo com url ruim: log só com o tipo do erro' (@($script:logLines | Where-Object { $_ -eq 'Impressora: config inválida (url)' }).Count) 1
    Write-Cfg @{ url = 'http://h:5000' }
    Invoke-PrinterTick
    $m = Get-LastPrinter
    Check 'arquivo sem chave: configError key, hasKey falso, 0 requisições' @($m.status, $m.configError, $m.hasKey, @(Get-Registry).Count) @('unconfigured', 'key', $false, 0)

    # ----- leitura: operational -----
    $script:logLines.Clear()
    Set-Scenario 'operational'
    Clear-Registry
    Write-GoodCfg $script:base
    Send-Printer
    Check 'config válida: connecting até a primeira leitura' (Get-LastPrinter).status 'connecting'
    Invoke-PrinterTick
    Check 'leitura: job vivo logo depois de começar' ([bool]$script:printerJob) $true
    Check 'leitura: não empilha (segunda tentativa não começa)' (Start-PrinterRead) $false
    [void](Wait-Printer)
    $m = Get-LastPrinter
    Check 'operational: estado' @($m.status, $m.phase, $m.version, $m.endpoint, $m.name, $m.hasKey, $m.checking) @('ok', 'operational', '2.0.1', 'primary', 'Ender 3 V3 SE', $true, $false)
    Check 'operational: temperaturas' @($m.tool.actual, $m.tool.target, $m.bed.actual, $m.bed.target) @(24.1, 0, 23.5, 0)
    Check 'operational: sem % nem arquivo' @(($null -eq $m.progress), ($null -eq $m.file), ($null -eq $m.template)) @($true, $true, $true)
    $reg = @(Get-Registry)
    Check 'operational: primeira rodada = version, printer e job, todas com chave certa' @((($reg | ForEach-Object { $_.path }) -join ' '), (@($reg | Where-Object { -not $_.keyOk }).Count)) @('/api/version /api/printer?exclude=sd /api/job', 0)
    Check 'operational: log de conectada com a versão' (@($script:logLines | Where-Object { $_ -eq 'Impressora: conectada (OctoPrint 2.0.1, endereço principal)' }).Count) 1
    Clear-Registry
    Read-Now
    Check 'operational: segunda rodada não pede a versão' ((Get-Registry | ForEach-Object { $_.path }) -join ' ') '/api/printer?exclude=sd /api/job'
    Check 'operational: sem mudança não repete o log' (@($script:logLines | Where-Object { $_ -like 'Impressora: conectada*' }).Count) 1

    # ----- printing -----
    Set-Scenario 'printing'
    Read-Now
    $m = Get-LastPrinter
    Check 'printing: fase, %, tempo, arquivo e alvos' @($m.phase, $m.progress, $m.timeLeft, $m.printTime, $m.file, $m.tool.target, $m.bed.target) @('printing', 42.5, 3720, 1800, 'Peça de teste ção.gcode', 210, 60)
    Check 'printing: log da troca de fase' (@($script:logLines | Where-Object { $_ -eq 'Impressora: operational -> printing' }).Count) 1
    Check 'printing: sem episódio de aquecida (está imprimindo)' ($null -eq $m.hotSince) $true

    # ----- cool: recusas (zero POST) -----
    Clear-Registry
    Send-Ui @{ type = 'printerAction'; action = 'cool'; confirm = $true }
    $m = Get-LastPrinter
    Check 'cool imprimindo: recusado com printing' @($m.action.state, $m.action.error) @('error', 'printing')
    Send-Ui @{ type = 'printerAction'; action = 'cool' }
    Check 'cool sem confirm: recusado' @((Get-LastPrinter).action.state, (Get-LastPrinter).action.error) @('error', 'refused')
    Send-Ui @{ type = 'printerAction'; action = 'cool'; confirm = 'true' }
    Check 'cool com confirm em texto: recusado' (Get-LastPrinter).action.error 'refused'
    Send-Ui @{ type = 'printerAction'; action = 'cool'; confirm = 1 }
    Check 'cool com confirm numérico: recusado' (Get-LastPrinter).action.error 'refused'
    Send-Ui @{ type = 'printerAction'; action = 'gcode'; confirm = $true }
    Send-Ui @{ type = 'printerAction'; action = 'COOL'; confirm = $true }
    Send-Ui @{ type = 'printerAction' }
    Check 'ações fora da lista: ignoradas (nem o maiúsculo vale)' ((Get-LastPrinter).action.error) 'refused'
    Check 'cool recusado: nenhuma requisição' @(Get-Registry).Count 0

    # ----- hot-idle, esfriar, aviso -----
    Set-Scenario 'hot-idle'
    Read-Now
    $m = Get-LastPrinter
    Check 'hot-idle: operational com alvos' @($m.phase, $m.tool.target, $m.bed.target, ($null -ne $m.hotSince), ($null -eq $m.notice)) @('operational', 210, 60, $true, $true)
    # Finge que a impressora está quente e parada há 20 min (o avisoMin é 15)
    $script:printerTracker.hotSince = [DateTime]::UtcNow.AddMinutes(-20)
    $script:logLines.Clear()
    Read-Now
    $m = Get-LastPrinter
    Check 'hot-idle: aviso depois de 15 min' @($m.notice.kind, $m.notice.paused, $m.notice.minutes, $m.notice.tool, $m.notice.bed) @('hotIdle', $false, 20, 210, 60)
    $noticeId = $m.notice.id
    Check 'hot-idle: log do aviso' (@($script:logLines | Where-Object { $_ -eq 'Impressora: aviso aquecida e parada (20 min)' }).Count) 1
    Read-Now
    Check 'hot-idle: o mesmo aviso fica na mensagem sem repetir (mesmo id)' @((Get-LastPrinter).notice.id, (@($script:logLines | Where-Object { $_ -like 'Impressora: aviso*' }).Count)) @($noticeId, 1)
    Clear-Registry
    Send-Ui @{ type = 'printerAction'; action = 'cool'; confirm = $true }
    Check 'cool: começa (running) com job de esfriar' @((Get-LastPrinter).action.state, $script:printerJob.kind) @('running', 'cool')
    Send-Ui @{ type = 'printerAction'; action = 'cool'; confirm = $true }
    Check 'cool: segundo pedido com o primeiro rodando = busy' (Get-LastPrinter).action.error 'busy'
    [void](Wait-Printer)
    [void](Wait-Printer)
    $reg = @(Get-Registry)
    $posts = @($reg | Where-Object { $_.method -eq 'POST' })
    Check 'cool: os dois corpos exatos, nessa ordem' @($posts.Count, $posts[0].path, $posts[0].body, $posts[1].path, $posts[1].body) @(2, '/api/printer/tool', '{"command":"target","targets":{"tool0":0}}', '/api/printer/bed', '{"command":"target","target":0}')
    Check 'cool: com chave certa' (@($posts | Where-Object { -not $_.keyOk }).Count) 0
    Check 'cool: ação ok e releitura na hora com alvos zerados' @((Get-LastPrinter).action.state, (Get-LastPrinter).tool.target, (Get-LastPrinter).bed.target, ($null -eq (Get-LastPrinter).hotSince)) @('ok', 0, 0, $true)
    Check 'cool: log com os dois 204' (@($script:logLines | Where-Object { $_ -eq 'Impressora: esfriar tudo ok (204/204)' }).Count) 1
    Check 'cool: o aviso antigo continua (a interface guarda o id visto)' (Get-LastPrinter).notice.id $noticeId

    # ----- cool com leitura em andamento (pendente) -----
    Set-Scenario 'hot-idle'
    Read-Now
    Clear-Registry
    Invoke-PrinterTick
    Send-Ui @{ type = 'printerAction'; action = 'cool'; confirm = $true }
    Check 'cool com leitura rodando: fica pendente sem POST ainda' @($script:printerCoolPending, (Get-LastPrinter).action.state, @(Get-Registry | Where-Object { $_.method -eq 'POST' }).Count) @($true, 'running', 0)
    [void](Wait-Printer); [void](Wait-Printer); [void](Wait-Printer)
    Check 'cool pendente: saiu depois da leitura' @(@(Get-Registry | Where-Object { $_.method -eq 'POST' }).Count, (Get-LastPrinter).action.state, $script:printerCoolPending) @(2, 'ok', $false)

    # ----- pausada, erro, desconectada -----
    Set-Scenario 'paused'
    Read-Now
    $m = Get-LastPrinter
    Check 'paused: fase e alvos' @($m.phase, $m.tool.target, $m.progress) @('paused', 210, 42.5)
    Clear-Registry
    Send-Ui @{ type = 'printerAction'; action = 'cool'; confirm = $true }
    [void](Wait-Printer); [void](Wait-Printer)
    Check 'cool pausada: pode (com aviso na tela), 2 POST' @(@(Get-Registry | Where-Object { $_.method -eq 'POST' }).Count, (Get-LastPrinter).action.state) @(2, 'ok')
    Set-Scenario 'error'
    Read-Now
    Check 'error: fase error' @((Get-LastPrinter).status, (Get-LastPrinter).phase, (Get-LastPrinter).stateText) @('ok', 'error', 'Error: Printer reported a fault')
    Set-Scenario 'off'
    $script:logLines.Clear()
    Read-Now
    $m = Get-LastPrinter
    Check 'off: 409 = disconnected (OctoPrint respondeu)' @($m.status, $m.netError, $m.stateText) @('disconnected', $null, 'Offline')
    Check 'off: log com 409' (@($script:logLines | Where-Object { $_ -eq 'Impressora: impressora desligada ou sem conexão (409)' }).Count) 1
    Clear-Registry
    Send-Ui @{ type = 'printerAction'; action = 'cool'; confirm = $true }
    Check 'cool desligada: offline e nenhum POST' @((Get-LastPrinter).action.error, @(Get-Registry | Where-Object { $_.method -eq 'POST' }).Count) @('offline', 0)

    # ----- terminou -----
    Set-Scenario 'printing'
    Read-Now
    Set-Scenario 'finished'
    $script:logLines.Clear()
    Read-Now
    $m = Get-LastPrinter
    Check 'finished: aviso de impressão terminou com a duração' @($m.notice.kind, $m.notice.printTime, $m.progress, $m.phase) @('finished', 8040, 100, 'operational')
    Check 'finished: log' (@($script:logLines | Where-Object { $_ -eq 'Impressora: aviso impressão terminou' }).Count) 1

    # ----- chave recusada -----
    Set-Scenario 'operational'
    Write-Cfg @{ url = $script:base; apiKey = $WRONG_KEY }
    Clear-Registry
    $script:logLines.Clear()
    Invoke-PrinterTick; [void](Wait-Printer)
    $m = Get-LastPrinter
    $reg = @(Get-Registry)
    Check 'chave errada: auth, e só a primeira chamada saiu (nada de /api/printer)' @($m.status, $reg.Count, @($reg | Where-Object { $_.path -like '/api/printer*' }).Count) @('auth', 1, 0)
    Check 'chave errada: log com o 403' (@($script:logLines | Where-Object { $_ -eq 'Impressora: chave recusada (403)' }).Count) 1
    Write-GoodCfg $script:base
    Invoke-PrinterTick; [void](Wait-Printer)
    Check 'chave corrigida: lê de novo e volta a ok' (Get-LastPrinter).status 'ok'
    Set-Scenario 'auth-401'
    Read-Now
    Check 'auth-401: auth' (Get-LastPrinter).status 'auth'
    Set-Scenario 'operational'

    # ----- sem resposta: tempo, redirect, grande demais, HTML -----
    Set-Scenario 'slow'
    $script:logLines.Clear()
    Invoke-PrinterTick
    $ms = Wait-Printer
    $m = Get-LastPrinter
    Check 'slow: timeout em até 2,5 s' @($m.status, $m.netError, ($ms -le 2500)) @('unreachable', 'timeout', $true)
    Check 'slow: mostra a última leitura boa (o que veio antes)' @(($null -ne $m.updatedAt), $m.version) @($true, '2.0.1')
    for ($i = 0; $i -lt 4; $i++) { Read-Now }
    Check 'slow: 5 ciclos sem resposta = uma linha de log' (@($script:logLines | Where-Object { $_ -like 'Impressora: sem resposta*' }).Count) 1
    Clear-Registry
    Set-Scenario 'redirect'
    Read-Now
    Check 'redirect: não segue (uma requisição) e informa' @((Get-LastPrinter).netError, @(Get-Registry).Count, @(Get-Registry | Where-Object { $_.path -like '*outro*' }).Count) @('redirect', 1, 0)
    Set-Scenario 'huge'
    Read-Now
    Check 'huge: tooLarge' (Get-LastPrinter).netError 'tooLarge'
    Set-Scenario 'bad-json'
    Read-Now
    Check 'bad-json: badResponse' (Get-LastPrinter).netError 'badResponse'
    Set-Scenario 'operational'
    Read-Now
    Check 'volta ao normal: ok e versão lida de novo' @((Get-LastPrinter).status, (Get-LastPrinter).version) @('ok', '2.0.1')

    # ----- vigia: leitura presa vira sem resposta e não deixa outra começar -----
    $tcs = New-Object 'System.Threading.Tasks.TaskCompletionSource[object]'
    $fakeJob = New-Object psobject -Property @{ Task = $tcs.Task; StartedUtc = [DateTime]::UtcNow.AddSeconds(-30); Aborted = $false }
    $fakeJob | Add-Member -MemberType ScriptMethod -Name Abort -Value { $this.Aborted = $true }
    $script:printerJob = @{ job = $fakeJob; kind = 'read'; count = 2; timeoutMs = 800; withVersion = $false; abandoned = $false; gen = $script:printerGen }
    Step-PrinterPoll
    Check 'vigia: leitura presa vira timeout e é abortada' @((Get-LastPrinter).netError, $fakeJob.Aborted, $script:printerJob.abandoned) @('timeout', $true, $true)
    Check 'vigia: com a presa viva, o ciclo seguinte é pulado' (Start-PrinterRead) $false
    $tcs.SetResult($null)
    Step-PrinterPoll
    Check 'vigia: quando a presa solta, o caminho fica livre' ($null -eq $script:printerJob) $true

    # ----- reserva -----
    $script:logLines.Clear()
    Write-GoodCfg 'http://127.0.0.1:1' @{ urlReserva = $script:base }
    Invoke-PrinterTick; [void](Wait-Printer)
    $m = Get-LastPrinter
    # Porta fechada: o Windows pode demorar a recusar e estourar o tempo de 800 ms antes; os dois valem
    Check 'reserva: principal sem resposta, troca para a reserva' @($m.status, ($m.netError -in 'refused', 'timeout'), $m.endpoint, $m.hasFallback) @('unreachable', $true, 'fallback', $true)
    Invoke-PrinterTick; [void](Wait-Printer)
    $m = Get-LastPrinter
    Check 'reserva: a leitura seguinte vai pela reserva e funciona' @($m.status, $m.endpoint) @('ok', 'fallback')
    Check 'reserva: uma linha de log da troca' (@($script:logLines | Where-Object { $_ -eq 'Impressora: usando o endereço reserva' }).Count) 1
    Invoke-PrinterTick; [void](Wait-Printer)
    Check 'reserva: fica no endereço que respondeu' (Get-LastPrinter).endpoint 'fallback'

    # ----- tela aberta, atualizar, módulo desligado -----
    Write-GoodCfg $script:base
    Read-Now
    Send-Ui @{ type = 'printerWatch'; on = $true }
    [void](Wait-Printer)
    Check 'printerWatch on: o ritmo passa a 5 s' @($script:printerWatched, (Get-PrinterNextSeconds)) @($true, 5)
    Clear-Registry
    Send-Ui @{ type = 'printerAction'; action = 'refresh' }
    Check 'refresh logo depois de ler (menos de 2 s): ignorado' @(Get-Registry).Count 0
    $script:printerReadAt = [DateTime]::UtcNow.AddSeconds(-10)
    Send-Ui @{ type = 'printerAction'; action = 'refresh' }
    [void](Wait-Printer)
    Check 'refresh depois de 2 s: lê' (@(Get-Registry | Where-Object { $_.path -like '/api/printer*' }).Count) 1
    Send-Ui @{ type = 'printerWatch'; on = $false }
    Check 'printerWatch off: volta aos 60 s' @($script:printerWatched, (Get-PrinterNextSeconds)) @($false, 60)
    $script:fakeOnline = $false
    Clear-Registry
    Invoke-PrinterTick
    Check 'sem rede: unreachable offline e nenhuma requisição' @((Get-LastPrinter).status, (Get-LastPrinter).netError, @(Get-Registry).Count) @('unreachable', 'offline', 0)
    $script:fakeOnline = $true
    Stop-Printer
    Clear-Registry
    Invoke-PrinterTick; Invoke-PrinterTick; Invoke-PrinterTick
    Send-Ui @{ type = 'printerAction'; action = 'cool'; confirm = $true }
    Send-Ui @{ type = 'printerWatch'; on = $true }
    Send-Printer -Force
    Check 'módulo desligado: 3 ciclos e ações = 0 requisições' @(Get-Registry).Count 0
    Check 'módulo desligado: manda status off, sem botão nem dados' @((Get-LastPrinter).status, (Get-LastPrinter).hasKey, ($null -eq (Get-LastPrinter).updatedAt), ($null -eq (Get-LastPrinter).template), [bool]$script:printerJob) @('off', $false, $true, $true, $false)
    Start-PrinterSchedule
    Invoke-PrinterTick; [void](Wait-Printer)
    Check 'módulo ligado de novo: lê e fica ok' (Get-LastPrinter).status 'ok'
    Stop-Printer

    # ================= vazamento da chave =================
    $texts = @($script:sentJson) + @($script:logLines) + @([IO.File]::ReadAllText($LOG)) + @($Error | ForEach-Object { "$_" })
    $big = $texts -join "`n"
    $leaks = New-Object System.Collections.Generic.List[string]
    foreach ($secret in $KEY, $WRONG_KEY) {
        for ($i = 0; $i -le $secret.Length - 6; $i++) {
            $w = $secret.Substring($i, 6)
            if ($w -cmatch '^[0-9-]+$') { continue }   # só números: pode aparecer por acaso em horários
            if ($big.Contains($w)) { $leaks.Add("$w") }
        }
    }
    Check 'vazamento: nenhuma janela de 6 caracteres das chaves nas mensagens, no log e no $Error' (($leaks | Select-Object -First 3) -join ',') ''
    $badNames = New-Object System.Collections.Generic.List[string]
    foreach ($msg in $script:sent) {
        foreach ($p in $msg.PSObject.Properties) { if ($p.Name -match '(?i)^(apikey|key|token|secret|authorization|x-api-key)$') { $badNames.Add($p.Name) } }
    }
    Check 'vazamento: nenhum campo da mensagem chama-se key, apiKey, token...' (($badNames | Select-Object -Unique) -join ',') ''
    Check 'vazamento: o log não leva endereço nem porta do servidor' (@($script:logLines | Where-Object { $_ -match '127\.0\.0\.1|http|:' + $port + '|gcode' }).Count) 0
    Check 'vazamento: hasKey é só um booleano nas mensagens' (@($script:sent | Where-Object { $_.type -eq 'printer' -and $_.hasKey -isnot [bool] }).Count) 0
} finally {
    if ($script:server) { try { if (-not $script:server.HasExited) { $script:server.Kill() } } catch {}; $script:server.Dispose() }
    Stop-Printer
    Remove-Item Env:\NOTCH_PRINTER_TIMEOUT_MS -ErrorAction SilentlyContinue
    Remove-Item -Recurse -Force $DATA -ErrorAction SilentlyContinue
}

Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) FALHA(S)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
