# Teste do phone-mirror.ps1 (Celular: notch inteiro): tee, lotes, lease e época, imagens, pedidos do celular (interface\) e ajuste desligado.
# Sem ponte, sem rede, sem janela: o $DATA é uma pasta temporária e a ponte é "encenada" gravando o espelho.ativo à mão.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\celular-espelho.test.ps1   (Windows PowerShell 5.1)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
Add-Type -AssemblyName WindowsBase, PresentationCore, PresentationFramework
$DATA = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ("notch-espelho-teste-" + [guid]::NewGuid().ToString('N').Substring(0, 8)))).FullName
$ROOT = Split-Path $HOST_DIR -Parent
$win = $null
$script:uiReady = $false
$script:gameOn = $false
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:ui = New-Object System.Collections.Generic.List[string]   # o que foi parar no Invoke-UiMessage
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg) }
function Test-Capability([string]$name) { $true }
function Find-NodeExe { 'node' }
function Invoke-UiMessage($json) { $script:ui.Add([string]$json) }
$script:core = $null
$script:notchSettings = @{ celular = @{ ligado = $true; notchInteiro = $true } }
. (Join-Path $HOST_DIR 'phone.ps1')
. (Join-Path $HOST_DIR 'phone-mirror.ps1')
$null = New-Item -ItemType Directory -Force -Path $PHONE_DIR, $PHONE_MIRROR_DIR, $PHONE_INTERFACE
$EPOCH = '0123456789abcdef'
function Lease { [IO.File]::WriteAllText($PHONE_MIRROR_LEASE, '{"v":1,"epoch":"' + $EPOCH + '","updatedAt":"x","devices":1,"watches":[]}') }
function Batches { @([IO.Directory]::GetFiles($PHONE_MIRROR_DIR, '*.json') | Sort-Object | ForEach-Object { [IO.File]::ReadAllText($_) | ConvertFrom-Json }) }
function Clear-Batches { foreach ($f in @([IO.Directory]::GetFiles($PHONE_MIRROR_DIR))) { [IO.File]::Delete($f) } }
function Tick { $script:phoneMirrorChecked = [DateTime]::MinValue; Invoke-PhoneMirrorTick }
$PNG = 'data:image/png;base64,iVBORw0KGgo='

# 1. ajuste e disponibilidade
Check 'ajuste ligado com a ponte ligada' (Test-PhoneMirrorEnabled) $true
$script:notchSettings.celular.notchInteiro = $false
Check 'ajuste desligado' (Test-PhoneMirrorEnabled) $false
$script:notchSettings.celular.notchInteiro = $true
$script:notchSettings.celular.ligado = $false
Check 'sem a ponte do celular o espelho não liga' (Test-PhoneMirrorEnabled) $false
$script:notchSettings.celular.ligado = $true

# 2. sem lease nada é gravado, mas o cache guarda
$script:phoneMirrorOn = $true
Add-PhoneMirror 'media' '{"type":"media","sessions":[]}' ''
Add-PhoneMirror 'capabilities' '{"type":"capabilities","platform":"windows"}' ''
Add-PhoneMirror 'dock' '{"type":"dock"}' ''
Add-PhoneMirror 'image' ('{"type":"image","key":"app:x","data":"' + $PNG + '"}') 'app:x'
Add-PhoneMirror 'image' ('{"type":"image","key":"media:1","data":"' + $PNG + '"}') 'media:1'
Tick
Check 'sem espelho.ativo: nenhum lote' (@(Batches).Count) 0
Check 'cache guarda só tipos da lista, sem ícone de app' (($script:phoneMirrorCache.Keys -join ',')) 'media,capabilities,image:media:1'

# 3. lease novo: lote reset com o cache na ordem capabilities, imagens, resto
Lease
Tick
$b = @(Batches)
Check 'lease novo: um lote reset' $b.Count 1
Check 'reset true e época do marcador' ("$($b[0].reset)/$($b[0].epoch)") "True/$EPOCH"
Check 'ordem do reset: capabilities, imagem, media' (($b[0].msgs | ForEach-Object { $_.type }) -join ',') 'capabilities,image,media'
Clear-Batches

# 4. duas mensagens de mídia em 250 ms viram um lote com a última
Add-PhoneMirror 'media' '{"type":"media","sessions":[{"id":"a"}]}' ''
Add-PhoneMirror 'media' '{"type":"media","sessions":[{"id":"b"}]}' ''
Add-PhoneMirror 'game' '{"type":"game","on":true}' ''
Tick
$b = @(Batches)
Check 'coalescência: 1 lote' $b.Count 1
Check 'coalescência: media (a última) e game' (($b[0].msgs | ForEach-Object { if ($_.type -eq 'media') { "media:$($_.sessions[0].id)" } else { $_.type } }) -join ',') 'media:b,game'
Check 'seq cresce e reset falso' "$($b[0].seq)/$($b[0].reset)" '2/False'
Clear-Batches

# 5. mensagem grande fica fora
Add-PhoneMirror 'claude' ('{"type":"claude","x":"' + ('a' * 950000) + '"}') ''
Tick
Check 'mensagem acima de 900 KB não entra' (@(Batches).Count) 0

# 6. imagens: LRU de 32
for ($i = 1; $i -le 40; $i++) { Add-PhoneMirror 'image' ('{"type":"image","key":"k' + $i + '","data":"' + $PNG + '"}') "k$i" }
Check 'só 32 imagens guardadas (+ a media:1 já saiu)' (@($script:phoneMirrorCache.Keys | Where-Object { ([string]$_).StartsWith('image:') }).Count) 32
Check 'as mais velhas saíram' ($script:phoneMirrorCache.Contains('image:k1')) $false
Clear-Batches; $script:phoneMirrorPending.Clear()

# 7. época nova (ponte reiniciou ou voltou a olhar) = lote reset de novo
$EPOCH = 'fedcba9876543210'
Lease
Tick
$b = @(Batches)
Check 'época nova: lote reset com a época nova' "$($b.Count)/$($b[0].reset)/$($b[0].epoch)" "1/True/$EPOCH"
Clear-Batches

# 8. lease velho (> 30 s) para de gravar
[IO.File]::SetLastWriteTimeUtc($PHONE_MIRROR_LEASE, [DateTime]::UtcNow.AddSeconds(-40))
Add-PhoneMirror 'game' '{"type":"game","on":false}' ''
Tick
Check 'lease velho: não grava' (@(Batches).Count) 0
Check 'lease velho: host não está mais vivo' $script:phoneMirrorLive $false

# 9. pedidos do celular
function Put-Ui([string]$name, [string]$text) { [IO.File]::WriteAllText((Join-Path $PHONE_INTERFACE $name), $text) }
$script:ui.Clear(); $script:logLines.Clear()
Put-Ui 'a.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"media","id":"spotify|1","action":"next","lixo":"SEGREDO"}}'
Put-Ui 'b.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"permission","id":"x","decision":"permitir"}}'
Put-Ui 'c.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"media","id":"a b","action":"next"}}'
Put-Ui 'd.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"notchConfig"}}'
Put-Ui 'e.json' ('{"v":1,"message":{"type":"media","id":"' + ('a' * 20000) + '","action":"next"}}')
Put-Ui 'f.json' 'isto não é json'
Invoke-PhoneUiPass
Check 'só media válida e notchConfig chegam ao Invoke-UiMessage' (($script:ui | ForEach-Object { ($_ | ConvertFrom-Json).type }) | Sort-Object) @('media', 'notchConfig')
$media = ($script:ui | ConvertFrom-Json | Where-Object { $_.type -eq 'media' })
Check 'media remontada com id e ação, sem campo extra' "$($media.id)/$($media.action)/$(@($media.PSObject.Properties).Count)" 'spotify|1/next/3'
Check 'arquivos do celular apagados' (@([IO.Directory]::GetFiles($PHONE_INTERFACE)).Count) 0
Check 'recusas no log só com tipo e motivo' (($script:logLines | Where-Object { $_ -match 'recusad' }).Count -ge 4) $true
Check 'log sem conteúdo do pedido' (($script:logLines -join "`n") -match 'SEGREDO|spotify') $false
# velho
Put-Ui 'g.json' '{"v":1,"message":{"type":"notchConfig"}}'
[IO.File]::SetLastWriteTimeUtc((Join-Path $PHONE_INTERFACE 'g.json'), [DateTime]::UtcNow.AddSeconds(-30))
$script:ui.Clear(); Invoke-PhoneUiPass
Check 'pedido velho (> 10 s) é descartado' $script:ui.Count 0
# ajuste desligado: nada passa
$script:phoneMirrorOn = $false
Put-Ui 'h.json' '{"v":1,"message":{"type":"notchConfig"}}'
Invoke-PhoneUiPass
Check 'com o espelho desligado nada passa' $script:ui.Count 0
Remove-Item (Join-Path $PHONE_INTERFACE 'h.json') -Force

# 9b. fila de prompts: 5 tipos leves, regras com \z, Modo Jogo, cache e log sem o texto
function Conv($hash) { ConvertTo-PhoneUiMessage ($hash | ConvertTo-Json -Compress | ConvertFrom-Json) }
function Fields($m) { if (-not $m) { return 'null:' + $script:phoneUiWhy }; (@($m.Keys | Sort-Object | ForEach-Object { "$_=$($m[$_])" })) -join ';' }
Check 'queue: sem campos' (Fields (Conv @{ type = 'queue'; lixo = 'x' })) 'type=queue'
foreach ($vpnType in 'vpnWatch', 'vpnOpenApp', 'vpnConnect', 'vpnDisconnect', 'vpnCancel') {
    Check "VPN: $vpnType do celular é recusado (a VPN só se liga no PC)" ($null -eq (Conv @{ type = $vpnType; id = 'c1'; on = $true })) $true
}
Check 'queueAdd: só type, text e session' (Fields (Conv @{ type = 'queueAdd'; text = 'SEGREDO-FILA'; session = 'abc-1'; lixo = 'x' })) 'session=abc-1;text=SEGREDO-FILA;type=queueAdd'
Check 'queueAdd: session vazia = qualquer sessão' (Fields (Conv @{ type = 'queueAdd'; text = 'oi'; session = '' })) 'session=;text=oi;type=queueAdd'
Check 'queueAdd: quebra de linha e tab passam' ((Conv @{ type = 'queueAdd'; text = "linha 1`nlinha 2`tok"; session = '' }).text) "linha 1`nlinha 2`tok"
Check 'queueAdd: 2000 caracteres passam' ((Conv @{ type = 'queueAdd'; text = ('x' * 2000); session = '' }).text.Length) 2000
Check 'queueAdd: 2001 caracteres recusados' (Fields (Conv @{ type = 'queueAdd'; text = ('x' * 2001); session = '' })) 'null:campo'
Check 'queueAdd: controle recusado' (Fields (Conv @{ type = 'queueAdd'; text = "a`a" + 'b'; session = '' })) 'null:campo'
Check 'queueAdd: \r recusado (a interface troca por \n)' (Fields (Conv @{ type = 'queueAdd'; text = "a`r`nb"; session = '' })) 'null:campo'
Check 'queueAdd: só espaços recusado' (Fields (Conv @{ type = 'queueAdd'; text = "  `n`t "; session = '' })) 'null:campo'
Check 'queueAdd: texto que não é string recusado' (Fields (Conv @{ type = 'queueAdd'; text = 12345; session = '' })) 'null:campo'
Check 'queueAdd: sem session recusado' (Fields (Conv @{ type = 'queueAdd'; text = 'oi' })) 'null:campo'
Check 'queueAdd: session com / recusada' (Fields (Conv @{ type = 'queueAdd'; text = 'oi'; session = 'a/b' })) 'null:campo'
Check 'queueAdd: session com 65 caracteres recusada' (Fields (Conv @{ type = 'queueAdd'; text = 'oi'; session = ('a' * 65) })) 'null:campo'
Check 'queueAdd: session com \n no fim recusada (\z e não $)' (Fields (Conv @{ type = 'queueAdd'; text = 'oi'; session = "abc`n" })) 'null:campo'
Check 'queueAdd: session que não é string recusada' (Fields (Conv @{ type = 'queueAdd'; text = 'oi'; session = 7 })) 'null:campo'
Check 'queueRemove: só type e id' (Fields (Conv @{ type = 'queueRemove'; id = 'a1b2c3d4e5f6'; lixo = 1 })) 'id=a1b2c3d4e5f6;type=queueRemove'
Check 'queueUp: só type e id' (Fields (Conv @{ type = 'queueUp'; id = 'a1b2c3d4e5f6' })) 'id=a1b2c3d4e5f6;type=queueUp'
foreach ($bad in @('', 'a b', 'a/b', "abc`n", ('a' * 65))) { Check "queueRemove: id inválido recusado ($($bad.Length))" (Fields (Conv @{ type = 'queueRemove'; id = $bad })) 'null:campo' }
Check 'queueUp: id que não é string recusado' (Fields (Conv @{ type = 'queueUp'; id = 5 })) 'null:campo'
Check 'queueTarget: type, id e session' (Fields (Conv @{ type = 'queueTarget'; id = 'a1b2c3d4e5f6'; session = 'sessao-1'; lixo = 1 })) 'id=a1b2c3d4e5f6;session=sessao-1;type=queueTarget'
Check 'queueTarget: session vazia vale' (Fields (Conv @{ type = 'queueTarget'; id = 'abc'; session = '' })) 'id=abc;session=;type=queueTarget'
Check 'queueTarget: session com \n no fim recusada' (Fields (Conv @{ type = 'queueTarget'; id = 'abc'; session = "x`n" })) 'null:campo'
Check 'queueTarget: id com \n no fim recusado' (Fields (Conv @{ type = 'queueTarget'; id = "abc`n"; session = '' })) 'null:campo'
Check 'queueTarget: sem session recusado' (Fields (Conv @{ type = 'queueTarget'; id = 'abc' })) 'null:campo'
Check 'queuePaste e queueUse nunca vêm do celular' ((Fields (Conv @{ type = 'queuePaste'; session = '' })) + '/' + (Fields (Conv @{ type = 'queueUse'; id = 'abc'; project = 'x' }))) 'null:tipo/null:tipo'
foreach ($type in @('queue', 'queueAdd', 'queueRemove', 'queueUp', 'queueTarget')) { Check "Test-PhoneUiLight: $type vale no Modo Jogo" (Test-PhoneUiLight ([pscustomobject]@{ type = $type })) $true }
Check 'Test-PhoneUiLight: queueUse e queuePaste não' ((Test-PhoneUiLight ([pscustomobject]@{ type = 'queueUse' })) -or (Test-PhoneUiLight ([pscustomobject]@{ type = 'queuePaste' }))) $false
Check 'ligar o espelho reenvia a fila ao cache (Send-PromptQueue no Sync-PhoneMirror)' ((Get-Command Sync-PhoneMirror).ScriptBlock.ToString() -match 'Send-PromptQueue') $true
# Modo Jogo ligado: a fila passa (só mexe no fila.json); o brilho o host recusa
$script:phoneMirrorOn = $true
$script:gameOn = $true
$script:ui.Clear(); $script:logLines.Clear()
Put-Ui 'q1.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"queueAdd","text":"SEGREDO-FILA","session":"","lixo":"SEGREDO-FILA"}}'
Put-Ui 'q2.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"brightness","value":10}}'
Put-Ui 'q3.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"queueAdd","text":"SEGREDO-FILA\u0007","session":""}}'
Invoke-PhoneUiPass
$script:gameOn = $false
Check 'Modo Jogo: queueAdd chega ao Invoke-UiMessage, brilho e texto inválido não' (($script:ui | ForEach-Object { ($_ | ConvertFrom-Json).type }) -join ',') 'queueAdd'
Check 'Modo Jogo: queueAdd chega só com os 3 campos' (($script:ui | ConvertFrom-Json).PSObject.Properties.Name | Sort-Object) @('session', 'text', 'type')
# a fila entra no cache e vai no lote reset
$EPOCH = '1111222233334444'
Add-PhoneMirror 'queue' '{"type":"queue","items":[{"id":"a1b2c3d4e5f6","text":"SEGREDO-FILA","session":""}]}' ''
Add-PhoneMirror 'queueSent' '{"type":"queueSent","id":"a","session":"","text":"SEGREDO-FILA"}' ''
Check 'queue entra no cache e queueSent (aviso do hook) fica de fora' ($script:phoneMirrorCache.Contains('queue') -and -not $script:phoneMirrorCache.Contains('queueSent')) $true
Clear-Batches; Lease; Tick
$b = @(Batches)
Check 'a fila vai no lote reset' (($b | ForEach-Object { $_.msgs | ForEach-Object { $_.type } }) -contains 'queue') $true
Clear-Batches
Check 'o log do host nunca leva o texto da fila' (($script:logLines -join "`n") -match 'SEGREDO-FILA') $false
foreach ($f in @([IO.Directory]::GetFiles($PHONE_INTERFACE))) { [IO.File]::Delete($f) }

# 9c. o timer de 250 ms só roda com o marcador vivo (e fora do sono); sem celular olhando só a reserva de 30 s e o vigia do marcador
function New-FakeTimer {
    $t = New-Object psobject -Property @{ IsEnabled = $false; Starts = 0; Stops = 0 }
    $t | Add-Member -MemberType ScriptMethod -Name Start -Value { $this.IsEnabled = $true; $this.Starts++ }
    $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $this.IsEnabled = $false; $this.Stops++ }
    $t
}
$realTimer = $script:phoneMirrorTimer
Check 'reserva sem ninguém olhando: 30 s' $script:phoneMirrorIdleTimer.Interval.TotalSeconds 30
Check 'timer do espelho: 250 ms' $realTimer.Interval.TotalMilliseconds 250
$script:phoneMirrorTimer = New-FakeTimer
$script:phoneMirrorOn = $true
$script:sleepLevel = 'awake'
foreach ($f in @([IO.Directory]::GetFiles($PHONE_MIRROR_DIR)) + @($PHONE_MIRROR_LEASE | Where-Object { [IO.File]::Exists($_) })) { [IO.File]::Delete($f) }
$script:phoneMirrorLive = $false; $script:phoneMirrorEpoch = ''
Update-PhoneMirrorState
Check 'sem marcador: o timer de 250 ms continua parado' @($script:phoneMirrorTimer.IsEnabled, $script:phoneMirrorTimer.Starts) @($false, 0)
Invoke-PhoneMirrorTick
Check 'tique sem marcador não liga nada' $script:phoneMirrorTimer.IsEnabled $false
Lease
Update-PhoneMirrorState
Check 'marcador vivo (o vigia ou a reserva chamaram): liga o timer' @($script:phoneMirrorLive, $script:phoneMirrorTimer.IsEnabled) @($true, $true)
Update-PhoneMirrorState
Check 'chamar de novo não reinicia o timer' $script:phoneMirrorTimer.Starts 1
Clear-Batches
Tick
Check 'com o timer ligado o lote reset sai no próximo tique' (@(Batches).Count) 1
Clear-Batches
[IO.File]::SetLastWriteTimeUtc($PHONE_MIRROR_LEASE, [DateTime]::UtcNow.AddSeconds(-40))
Tick
Check 'marcador velho (30 s sem renovar): o próprio tique para o timer' @($script:phoneMirrorLive, $script:phoneMirrorTimer.IsEnabled) @($false, $false)
Lease
Update-PhoneMirrorState
Check 'marcador volta: liga de novo' $script:phoneMirrorTimer.IsEnabled $true
foreach ($level in 'light', 'hidden', 'deep') {
    $script:phoneMirrorTimer.Stop(); $script:sleepLevel = $level
    Update-PhoneMirrorState
    Check "sono $level com marcador vivo: não liga o timer de 250 ms" $script:phoneMirrorTimer.IsEnabled $false
}
# Tela bloqueada ou apagada (away): é longe do PC que o celular é usado, então o espelho segue; só com o Modo Jogo junto ele para
$script:phoneMirrorTimer.Stop(); $script:sleepLevel = 'away'; $script:sleepLight = $false
Update-PhoneMirrorState
Check 'away com marcador vivo: o timer de 250 ms liga' $script:phoneMirrorTimer.IsEnabled $true
$script:phoneMirrorTimer.Stop(); $script:sleepLight = $true
Update-PhoneMirrorState
Check 'away com Modo Jogo junto: não liga' $script:phoneMirrorTimer.IsEnabled $false
$script:sleepLight = $false
# Começar e parar de olhar avisa o sono (a mídia do away depende disso); repetido não avisa
$script:sleepAsks = 0
function Update-NotchSleep { $script:sleepAsks++ }
$script:phoneMirrorSeen = $false
Update-PhoneMirrorState; Update-PhoneMirrorState
Check 'começou a olhar: o sono é avisado uma vez só' $script:sleepAsks 1
[IO.File]::SetLastWriteTimeUtc($PHONE_MIRROR_LEASE, [DateTime]::UtcNow.AddSeconds(-40))
Update-PhoneMirrorState; Update-PhoneMirrorState
Check 'parou de olhar: avisa de novo, uma vez' @($script:phoneMirrorLive, $script:sleepAsks) @($false, 2)
Remove-Item function:Update-NotchSleep
Lease
$script:sleepLevel = 'awake'
Update-PhoneMirrorState
Check 'acordou: a reserva religa o timer' $script:phoneMirrorTimer.IsEnabled $true
$script:phoneMirrorOn = $false
$script:phoneMirrorTimer.Stop()
Update-PhoneMirrorState
Check 'espelho desligado: não liga nada' $script:phoneMirrorTimer.IsEnabled $false
$script:phoneMirrorOn = $true
$text = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'phone-mirror.ps1'))
Check 'ligar o espelho cria o vigia do marcador e a reserva; o timer de 250 ms só liga num lugar (Sync-PhoneMirrorTimer)' @(($text -match "FolderWatch\(\`$PHONE_DIR, 'espelho\.ativo'"), ($text -match 'phoneMirrorIdleTimer\.Start\(\)'), ([regex]::Matches($text, 'phoneMirrorTimer\.Start\(\)').Count)) @($true, $true, 1)
Check 'desligar solta o vigia do marcador e para a reserva' @(($text -match 'phoneMirrorLeaseWatch\.Dispose\(\)'), ($text -match 'phoneMirrorIdleTimer\.Stop\(\)')) @($true, $true)
$script:phoneMirrorTimer = $realTimer
$script:phoneMirrorLive = $false; $script:phoneMirrorEpoch = ''
foreach ($f in @([IO.Directory]::GetFiles($PHONE_MIRROR_DIR))) { [IO.File]::Delete($f) }
if ([IO.File]::Exists($PHONE_MIRROR_LEASE)) { [IO.File]::Delete($PHONE_MIRROR_LEASE) }

# 10. desligar esvazia tudo
$script:phoneMirrorOn = $true
[IO.File]::WriteAllText($PHONE_MIRROR_ON, '')
Lease; Add-PhoneMirror 'game' '{"type":"game","on":true}' ''
Stop-PhoneMirror
Check 'desligar apaga os marcadores' (([IO.File]::Exists($PHONE_MIRROR_ON)) -or ([IO.File]::Exists($PHONE_MIRROR_LEASE))) $false
Check 'desligar esvazia o cache' $script:phoneMirrorCache.Count 0
Check 'desligar: Send-ToUi não alimenta mais o espelho' $script:phoneMirrorOn $false

Remove-Item $DATA -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures -gt 0) { Write-Host "`n$script:failures falha(s)"; exit 1 }
Write-Host "`ntudo certo"
