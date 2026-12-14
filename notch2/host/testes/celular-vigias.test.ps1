# Teste dos vigias e dos pedidos da aba Note do celular (phone-mirror.ps1): vigia da interface OU do celular, Modo Jogo e tela cheia ignoram o celular,
# som "quieto" (sem medidor de pico), painel do PC fechado, validação de cada pedido, confirmação, lista leve e recusa no jogo.
# Sem ponte, sem rede, sem janela: os leitores (Set-DeviceWatch, Set-AudioWatch...) são substituídos por funções que só anotam a chamada.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\celular-vigias.test.ps1   (Windows PowerShell 5.1)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
Add-Type -AssemblyName WindowsBase, PresentationCore, PresentationFramework
$DATA = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ("notch-vigias-teste-" + [guid]::NewGuid().ToString('N').Substring(0, 8)))).FullName
$ROOT = Split-Path $HOST_DIR -Parent
$win = $null
$script:uiReady = $false
$script:gameOn = $false
$script:fullscreen = $false
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:ui = New-Object System.Collections.Generic.List[string]      # o que foi parar no Invoke-UiMessage
$script:calls = New-Object System.Collections.Generic.List[string]   # o que os leitores receberam
$script:blocked = @{}                                                 # módulos desligados (Test-ModuleBlocked)
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg) }
function Test-Capability([string]$name) { $true }
function Find-NodeExe { 'node' }
function Invoke-UiMessage($json) { $script:ui.Add([string]$json) }
function Test-ModuleBlocked([string]$type) { [bool]$script:blocked[$type] }
function Set-DeviceWatch([bool]$on) { $script:calls.Add("device:$on") }
function Set-AudioWatch([bool]$on, [switch]$NoPeaks) { $script:calls.Add("audio:$on/quiet:$([bool]$NoPeaks)") }
function Set-BluetoothWatch([bool]$on) { $script:calls.Add("bt:$on") }
function Set-DockerWatch([bool]$on) { $script:calls.Add("docker:$on") }
function Invoke-PrinterAction($msg) { $script:calls.Add("printer:$($msg.on)") }
function Stop-PeakMeter { $script:calls.Add('stopPeak') }
function Set-MicTest([bool]$on) { $script:calls.Add("mic:$on") }
$deviceTimer = [pscustomobject]@{ Stops = 0 }
Add-Member -InputObject $deviceTimer -MemberType ScriptMethod -Name Stop -Value { $this.Stops++ }
$audioTimer = [pscustomobject]@{ Stops = 0 }
Add-Member -InputObject $audioTimer -MemberType ScriptMethod -Name Stop -Value { $this.Stops++ }
$script:core = $null
$script:notchSettings = @{ celular = @{ ligado = $true; notchInteiro = $true } }
. (Join-Path $HOST_DIR 'phone.ps1')
. (Join-Path $HOST_DIR 'phone-mirror.ps1')
$null = New-Item -ItemType Directory -Force -Path $PHONE_DIR, $PHONE_MIRROR_DIR, $PHONE_INTERFACE
$NAMES = @('deviceWatch', 'audioWatch', 'btWatch', 'dockerWatch', 'printerWatch')
function Reset-Watch {
    $script:watchUi = @{}; $script:phoneWatchRaw = @{}; $script:phoneHold = @{}
    foreach ($n in $NAMES) { $script:watchMode[$n] = 'off' }
    $script:audioQuiet = $false; $script:gameOn = $false; $script:fullscreen = $false
    $script:phoneMirrorOn = $true; $script:phoneMirrorLive = $true
    $script:blocked = @{}; $script:calls.Clear(); $deviceTimer.Stops = 0; $audioTimer.Stops = 0
}
function Calls { $script:calls -join '|' }

# 1. sem celular segurando nada, o resultado é sempre o que a interface pediu (o PC não muda)
Reset-Watch
foreach ($n in $NAMES) {
    Check "PC sem celular: $n ligado devolve true" (Resolve-WatchFlag $n 'ui' $true) $true
    Check "PC sem celular: $n desligado devolve false" (Resolve-WatchFlag $n 'ui' $false) $false
}
Check 'PC sem celular: som nunca fica quieto' $script:audioQuiet $false
Sync-PhoneWatches
Check 'PC sem celular: o ciclo de 1 s não aplica nada' (Calls) ''
Check 'PC sem celular: nada segurado' $script:phoneHold.Count 0

# 2. celular segura: o leitor liga só com ele, o som sobe "quieto" e nada se repete a cada segundo
Reset-Watch
$script:phoneWatchRaw = @{ audioWatch = $true; dockerWatch = $true; printerWatch = $true }
Sync-PhoneWatches
Check 'celular liga som (quieto), docker e impressora' (Calls) 'audio:True/quiet:True|docker:True|printer:True'
Check 'modo aplicado: som quieto' $script:watchMode['audioWatch'] 'quiet'
Check 'som quieto marcado para o audio.ps1' $script:audioQuiet $true
$script:calls.Clear(); Sync-PhoneWatches
Check 'segundo ciclo igual: nada a aplicar' (Calls) ''
$script:phoneWatchRaw = @{ dockerWatch = $true }
Sync-PhoneWatches
Check 'celular soltou o som e a impressora' (Calls) 'audio:False/quiet:False|printer:False'
Check 'som deixa de ser quieto' $script:audioQuiet $false

# 3. interface OU celular
Reset-Watch
$script:phoneWatchRaw = @{ audioWatch = $true }
Sync-PhoneWatches; $script:calls.Clear()
Check 'PC pede o som com o celular já olhando: vale e com medidor' (Resolve-WatchFlag 'audioWatch' 'ui' $true) $true
Check 'PC no som: não é mais quieto' $script:audioQuiet $false
Check 'PC solta o som, o celular segura: continua ligado' (Resolve-WatchFlag 'audioWatch' 'ui' $false) $true
Check 'só o celular: volta a ser quieto' $script:audioQuiet $true
$script:phoneWatchRaw = @{}
Sync-PhoneWatches
Check 'celular soltou, PC não pede: desliga' (Calls) 'audio:False/quiet:False'
# a interface pediu, o celular também: soltar o do celular não desliga o do PC
Reset-Watch
$null = Resolve-WatchFlag 'deviceWatch' 'ui' $true
$script:phoneWatchRaw = @{ deviceWatch = $true }
Sync-PhoneWatches
Check 'PC e celular pedindo: nada a aplicar' (Calls) ''
$script:phoneWatchRaw = @{}
Sync-PhoneWatches
Check 'celular solta, o PC continua pedindo: continua ligado' (Calls) ''
Check 'modo do controle segue ligado' $script:watchMode['deviceWatch'] 'on'

# 4. Modo Jogo e tela cheia: o vigia do celular é ignorado (a leitura que o PC pediu continua)
Reset-Watch
$script:phoneWatchRaw = @{ deviceWatch = $true; btWatch = $true }
Sync-PhoneWatches
Check 'antes do jogo: celular segura controles e Bluetooth' (Calls) 'device:True|bt:True'
$script:calls.Clear(); $script:gameOn = $true
Sync-PhoneWatches
Check 'Modo Jogo ligou: vigias do celular soltos' (Calls) 'device:False|bt:False'
Check 'Modo Jogo: nada segurado pelo celular' $script:phoneHold.Count 0
$script:calls.Clear(); $script:gameOn = $false
Sync-PhoneWatches
Check 'Modo Jogo acabou: o celular volta a valer' (Calls) 'device:True|bt:True'
$script:calls.Clear(); $script:fullscreen = $true
Sync-PhoneWatches
Check 'tela cheia: vigias do celular soltos' (Calls) 'device:False|bt:False'
$script:fullscreen = $false; Sync-PhoneWatches
# o que a interface do PC pediu não é cortado pelo jogo
Reset-Watch
$null = Resolve-WatchFlag 'deviceWatch' 'ui' $true
$script:gameOn = $true; $script:phoneWatchRaw = @{ deviceWatch = $true }
Sync-PhoneWatches
Check 'jogo: a leitura que o PC pediu continua' $script:watchMode['deviceWatch'] 'on'
Check 'jogo: o celular não conta' $script:phoneHold.Count 0
# espelho desligado ou sem ponte viva: celular ignorado
Reset-Watch
$script:phoneWatchRaw = @{ btWatch = $true }; $script:phoneMirrorLive = $false
Sync-PhoneWatches
Check 'ponte sem consultar (marcador velho): celular ignorado' (Calls) ''
$script:phoneMirrorLive = $true; $script:phoneMirrorOn = $false
Sync-PhoneWatches
Check 'espelho desligado: celular ignorado' (Calls) ''

# 5. módulo desligado: o vigia do celular não liga o leitor
Reset-Watch
$script:blocked['dockerWatch'] = $true
$script:phoneWatchRaw = @{ dockerWatch = $true; btWatch = $true }
Sync-PhoneWatches
Check 'Docker desligado nos módulos: só o Bluetooth liga' (Calls) 'bt:True'

# 6. desligar o espelho solta o que só o celular segurava
Reset-Watch
[IO.File]::WriteAllText($PHONE_MIRROR_ON, '')
$script:phoneWatchRaw = @{ deviceWatch = $true; audioWatch = $true }
Sync-PhoneWatches; $script:calls.Clear()
Stop-PhoneMirror
Check 'Stop-PhoneMirror solta os vigias do celular' (Calls) 'device:False|audio:False/quiet:False'
Check 'Stop-PhoneMirror zera o que o celular segurava' $script:phoneWatchRaw.Count 0

# 7. painel do PC fechou: a interface não vigia controles nem som; o celular continua
Reset-Watch
$null = Resolve-WatchFlag 'deviceWatch' 'ui' $true
$null = Resolve-WatchFlag 'audioWatch' 'ui' $true
$null = Resolve-WatchFlag 'btWatch' 'ui' $true
Suspend-UiWatches
Check 'painel fechou sem celular: para os dois relógios' "$($deviceTimer.Stops)/$($audioTimer.Stops)" '1/1'
Check 'painel fechou sem celular: teste do microfone parado (como antes)' (Calls) 'mic:False'
Check 'painel fechou: Bluetooth da interface não é mexido' ([bool]$script:watchUi['btWatch']) $true
Reset-Watch
$null = Resolve-WatchFlag 'deviceWatch' 'ui' $true
$null = Resolve-WatchFlag 'audioWatch' 'ui' $true
$script:phoneWatchRaw = @{ deviceWatch = $true }
Sync-PhoneWatches; $script:calls.Clear()
Suspend-UiWatches
Check 'painel fechou, celular nos controles: o relógio dos controles não para, o do som sim' "$($deviceTimer.Stops)/$($audioTimer.Stops)" '0/1'
Check 'controles seguem ligados pelo celular' $script:watchMode['deviceWatch'] 'on'
Check 'som da interface foi embora' $script:watchMode['audioWatch'] 'off'
# o celular segura o som depois que o painel fechou: o relógio do som volta (sem medidor)
$script:phoneWatchRaw = @{ deviceWatch = $true; audioWatch = $true }
$script:calls.Clear(); Sync-PhoneWatches
Check 'celular liga o som com o painel do PC fechado' (Calls) 'audio:True/quiet:True'

# 8. o ajuste do vigia de um aparelho com a ponte velha: nomes de fora da lista fecham
Reset-Watch
$lease = '{"v":1,"epoch":"0123456789abcdef","updatedAt":"x","devices":1,"watches":["audioWatch","rm -rf","btWatch",5,null,"AUDIOWATCH"]}'
[IO.File]::WriteAllText($PHONE_MIRROR_LEASE, $lease)
Update-PhoneMirrorLease
Check 'marcador: só nomes da lista fechada (maiúsculas contam)' (($script:phoneWatchRaw.Keys | Sort-Object) -join ',') 'audioWatch,btWatch'
[IO.File]::SetLastWriteTimeUtc($PHONE_MIRROR_LEASE, [DateTime]::UtcNow.AddSeconds(-40))
Update-PhoneMirrorLease
Check 'marcador velho: nenhum vigia' $script:phoneWatchRaw.Count 0
[IO.File]::WriteAllText($PHONE_MIRROR_LEASE, 'isto não é json')
Update-PhoneMirrorLease
Check 'marcador ilegível: nenhum vigia e host não vivo' "$($script:phoneWatchRaw.Count)/$($script:phoneMirrorLive)" '0/False'
Remove-Item $PHONE_MIRROR_LEASE -Force

# 9. cada pedido é validado de novo e remontado só com os campos conhecidos
function Conv([string]$json, [bool]$confirm = $false) {
    $r = ConvertTo-PhoneUiMessage ($json | ConvertFrom-Json) $confirm
    if ($null -eq $r) { return "null:$script:phoneUiWhy" }
    (($r.GetEnumerator() | Sort-Object Name | ForEach-Object { "$($_.Name)=$($_.Value)" }) -join ';')
}
Check 'volume ok sem campo extra' (Conv '{"type":"volume","value":40,"extra":"SEGREDO"}') 'type=volume;value=40'
Check 'volume fracionado recusado' (Conv '{"type":"volume","value":40.5}') 'null:campo'
Check 'volume acima de 100 recusado' (Conv '{"type":"volume","value":101}') 'null:campo'
Check 'volume em texto recusado' (Conv '{"type":"volume","value":"alto"}') 'null:campo'
Check 'brilho ok' (Conv '{"type":"brightness","value":100}') 'type=brightness;value=100'
Check 'mudo precisa de booleano' (Conv '{"type":"mute","on":"sim"}') 'null:campo'
Check 'microfone mudo ok' (Conv '{"type":"micMute","on":true}') 'on=True;type=micMute'
Check 'Wi-Fi ligar ok' (Conv '{"type":"radio","kind":"wifi","on":true}') 'kind=wifi;on=True;type=radio'
Check 'Wi-Fi desligar recusado (cortaria a volta)' (Conv '{"type":"radio","kind":"wifi","on":false}') 'null:campo'
Check 'Bluetooth desligar ok' (Conv '{"type":"radio","kind":"bluetooth","on":false}') 'kind=bluetooth;on=False;type=radio'
Check 'modo avião não é do celular' (Conv '{"type":"radio","kind":"airplane","on":true}') 'null:campo'
Check 'ligar o Modo Jogo sem confirmar' (Conv '{"type":"gameMode","on":true}') 'null:confirmacao'
Check 'ligar o Modo Jogo confirmado' (Conv '{"type":"gameMode","on":true}' $true) 'on=True;type=gameMode'
Check 'desligar o Modo Jogo não pede' (Conv '{"type":"gameMode","on":false}') 'on=False;type=gameMode'
Check 'perfil da Avell só os três' (Conv '{"type":"avell","mode":"Turbo"}') 'mode=Turbo;type=avell'
Check 'perfil da Avell fora da lista' (Conv '{"type":"avell","mode":"turbo"}') 'null:campo'
Check 'energia fora da lista' (Conv '{"type":"powerMode","mode":"x"}') 'null:campo'
Check 'atalho: bloquear a tela' (Conv '{"type":"launch","target":"lock"}') 'target=lock;type=launch'
foreach ($target in 'taskmgr', 'settings', 'snip', 'avell', 'bluetooth') { Check "atalho $target não sai do celular" (Conv ('{"type":"launch","target":"' + $target + '"}')) 'null:campo' }
Check 'saída de áudio por id' (Conv '{"type":"audioDefault","id":"render:{0.0.0.00000000}.abc"}') 'id=render:{0.0.0.00000000}.abc;type=audioDefault'
Check 'saída de áudio com caractere de caminho' (Conv '{"type":"audioDefault","id":"a/b"}') 'null:campo'
Check 'volume do app' (Conv '{"type":"audioApp","pid":4242,"volume":30}') 'pid=4242;type=audioApp;volume=30'
Check 'mudo do app' (Conv '{"type":"audioApp","pid":4242,"muted":true}') 'muted=True;pid=4242;type=audioApp'
Check 'app sem volume nem mudo recusado' (Conv '{"type":"audioApp","pid":4242}') 'null:campo'
Check 'pid negativo recusado' (Conv '{"type":"audioApp","pid":-1,"volume":3}') 'null:campo'
Check 'pid em texto recusado' (Conv '{"type":"audioApp","pid":"4242","volume":3}') 'null:campo'
Check 'Bluetooth: id com bt:' (Conv '{"type":"btLink","id":"bt:aa:bb","on":true}') 'id=bt:aa:bb;on=True;type=btLink'
Check 'Bluetooth: id sem bt:' (Conv '{"type":"btLink","id":"aa:bb","on":true}') 'null:campo'
Check 'bateria e conferir o Docker sem campos' (Conv '{"type":"battery","x":1}') 'type=battery'
Check 'dockerCheck' (Conv '{"type":"dockerCheck"}') 'type=dockerCheck'
Check 'container: id e ação' (Conv '{"type":"dockerAction","id":"abcdef012345","action":"restart"}') 'action=restart;id=abcdef012345;type=dockerAction'
Check 'container: id curto' (Conv '{"type":"dockerAction","id":"abc","action":"restart"}') 'null:campo'
Check 'container: id em maiúsculas' (Conv '{"type":"dockerAction","id":"ABCDEF012345","action":"stop"}') 'null:campo'
Check 'container: ação fora da lista' (Conv '{"type":"dockerAction","id":"abcdef012345","action":"rm"}') 'null:campo'
Check 'projeto compose' (Conv '{"type":"dockerProject","project":"meu-app","action":"stop"}') 'action=stop;project=meu-app;type=dockerProject'
Check 'projeto com caminho' (Conv '{"type":"dockerProject","project":"../x","action":"stop"}') 'null:campo'
Check 'impressora: atualizar' (Conv '{"type":"printerAction","action":"refresh"}') 'action=refresh;type=printerAction'
Check 'impressora: esfriar sem confirmar' (Conv '{"type":"printerAction","action":"cool"}') 'null:confirmacao'
Check 'impressora: esfriar confirmado leva confirm' (Conv '{"type":"printerAction","action":"cool"}' $true) 'action=cool;confirm=True;type=printerAction'
Check 'impressora: copiar modelo fica no PC' (Conv '{"type":"printerAction","action":"copyTemplate"}' $true) 'null:campo'
Check 'teclado não é do celular' (Conv '{"type":"kbLayout","id":"x"}') 'null:tipo'
Check 'permissão não passa por aqui' (Conv '{"type":"permission","id":"x","decision":"permitir"}') 'null:tipo'
Check 'manutenção (abrir pasta) não passa' (Conv '{"type":"maintenance","action":"openData"}') 'null:tipo'
Check 'vigia não é pedido (vai pelo marcador)' (Conv '{"type":"audioWatch","on":true}') 'null:tipo'

# 10. lista leve: o que continua valendo no Modo Jogo
foreach ($t in 'media', 'notchConfig', 'volume', 'mute', 'micMute') { Check "leve: $t" (Test-PhoneUiLight @{ type = $t }) $true }
Check 'leve: desligar o Modo Jogo' (Test-PhoneUiLight @{ type = 'gameMode'; on = $false }) $true
Check 'pesado: ligar o Modo Jogo' (Test-PhoneUiLight @{ type = 'gameMode'; on = $true }) $false
foreach ($t in 'brightness', 'radio', 'avell', 'powerMode', 'launch', 'audioDefault', 'audioApp', 'btLink', 'battery', 'dockerCheck', 'dockerAction', 'dockerProject', 'printerAction') { Check "pesado: $t" (Test-PhoneUiLight @{ type = $t }) $false }

# 11. pedidos do celular em arquivo: com confirmação, fora do jogo e no jogo
function Put-Ui([string]$name, [string]$text) { [IO.File]::WriteAllText((Join-Path $PHONE_INTERFACE $name), $text) }
function Types { @($script:ui | ForEach-Object { $m = $_ | ConvertFrom-Json; if ($m.type -eq 'gameMode') { "gameMode:$($m.on)" } else { $m.type } }) | Sort-Object }
function Fill-Ui {
    Put-Ui 'a.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"volume","value":30}}'
    Put-Ui 'b.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"brightness","value":30}}'
    Put-Ui 'c.json' '{"v":1,"at":"x","device":"d","confirm":true,"message":{"type":"gameMode","on":true}}'
    Put-Ui 'd.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"gameMode","on":true}}'
    Put-Ui 'e.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"gameMode","on":false}}'
    Put-Ui 'f.json' '{"v":1,"at":"x","device":"d","confirm":"sim","message":{"type":"printerAction","action":"cool"}}'
    Put-Ui 'g.json' '{"v":1,"at":"x","device":"d","confirm":true,"message":{"type":"printerAction","action":"cool"}}'
    Put-Ui 'h.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"mute","on":true}}'
}
Reset-Watch
$script:ui.Clear(); $script:logLines.Clear(); Fill-Ui
Invoke-PhoneUiPass
Check 'fora do jogo: passa o confirmado e o que não pede confirmação' (Types) @('brightness', 'gameMode:False', 'gameMode:True', 'mute', 'printerAction', 'volume')
$cool = $script:ui | ConvertFrom-Json | Where-Object { $_.type -eq 'printerAction' }
Check 'esfriar chega com confirm true' $cool.confirm $true
Check 'sem confirmação o Modo Jogo não liga (log só com tipo e motivo)' (($script:logLines | Where-Object { $_ -match 'gameMode recusado \(confirmacao\)' }).Count) 1
Check 'confirm em texto vale como falso' (($script:logLines | Where-Object { $_ -match 'printerAction recusado \(confirmacao\)' }).Count) 1
Check 'arquivos consumidos' (@([IO.Directory]::GetFiles($PHONE_INTERFACE)).Count) 0
$script:gameOn = $true
$script:ui.Clear(); $script:logLines.Clear(); Fill-Ui
Invoke-PhoneUiPass
Check 'no Modo Jogo: só volume, mudo e desligar o Modo Jogo' (Types) @('gameMode:False', 'mute', 'volume')
Check 'no Modo Jogo: o resto é recusado com o motivo "jogo"' (($script:logLines | Where-Object { $_ -match 'recusado \(jogo\)' }).Count) 3
$script:gameOn = $false; $script:fullscreen = $true
$script:ui.Clear(); $script:logLines.Clear(); Fill-Ui
Invoke-PhoneUiPass
Check 'em tela cheia: mesma regra do jogo' (Types) @('gameMode:False', 'mute', 'volume')
$script:fullscreen = $false

# 12. a linha única do Invoke-UiMessage e a do painel fechado estão no lugar
$notch = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1'))
Check 'Invoke-UiMessage passa o vigia por Resolve-WatchFlag' ($notch.Contains("if (`$msg.type -in `$PHONE_WATCH_TYPES -and `$msg.on -is [bool]) { `$msg.on = Resolve-WatchFlag ([string]`$msg.type) 'ui' `$msg.on }")) $true
$window = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'window.ps1'))
Check 'painel fechado chama Suspend-UiWatches' ($window.Contains('Suspend-UiWatches;')) $true

Remove-Item $DATA -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures -gt 0) { Write-Host "`n$script:failures falha(s)"; exit 1 }
Write-Host "`ntudo certo"
