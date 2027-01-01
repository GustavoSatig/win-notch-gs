# Teste do api.ps1 (API local: comandos de fora por arquivo em api\pedidos) e dos clientes notch2\api\notch-acao.ps1 e notch-aviso.ps1.
# Sem notch, sem janela, sem rede: Invoke-UiMessage e Send-ToUi são falsos e registram o JSON; tudo numa pasta temporária ($DATA).
# Cobre: recusas (id inválido, arquivo grande, ação/valor desconhecidos, velho, limite, filtro do Modo Jogo, API desligada), a tradução de cada ação
# (inclui sound.volume com número de 0 a 100 e o state.get do celular: estado do PC, fora do limitador e do log),
# o aviso de script (notice.show: limpeza do texto, 6 por minuto, últimos 10, nada do texto no log nem na resposta), resposta gravada de uma vez, ordem e limite de arquivos por volta, limpeza das pastas, ACL (regras em memória e pasta de verdade), o vigia
# (FolderWatch com um Dispatcher de verdade) e o cliente (sem notch: código 2; com o api.ps1 de verdade noutro processo: 0 e 1).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\api.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$CLIENT = Join-Path (Split-Path $HOST_DIR -Parent) 'api\notch-acao.ps1'
$NOTICE_CLIENT = Join-Path (Split-Path $HOST_DIR -Parent) 'api\notch-aviso.ps1'
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
Add-Type -AssemblyName WindowsBase

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
$DATA = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ('notch-api-teste-' + [guid]::NewGuid().ToString('N').Substring(0, 8)))).FullName
$VERSION = '9.9.9'
$HAS_AVELL = $true
$win = $null
$script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false
$script:notchSettings = @{ api = @{ ligada = $true } }
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:ui = New-Object System.Collections.Generic.List[string]        # JSON que foi para o Invoke-UiMessage
$script:shell = New-Object System.Collections.Generic.List[string]     # JSON que foi para o Send-ToUi
$script:filesAtCall = $null                                            # arquivos em respostas\ na hora do Invoke-UiMessage
$script:modulesOff = @(); $script:blockedTypes = @(); $script:capAvell = $true; $script:gameBusy = $false; $script:fakePending = $null
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg) }
function Invoke-UiMessage($json) { $script:ui.Add($json); $script:filesAtCall = @([IO.Directory]::GetFiles($API_ANSWERS, '*.json')).Count }
function Send-ToUi($obj) { $script:shell.Add(($obj | ConvertTo-Json -Compress -Depth 5)) }
function Test-ModuleBlocked([string]$type) { $script:blockedTypes -contains $type }
function Test-ModuleOn([string]$key) { $script:modulesOff -notcontains $key }
$script:capGame = $true   # pacote Jogos (capacidade gameMode)
function Test-Capability([string]$name) { if ($name -eq 'avell') { $script:capAvell } elseif ($name -eq 'gameMode') { $script:capGame } else { $true } }
function Test-Running($proc) { $script:gameBusy }
function Get-RemotePowerPending { $script:fakePending }   # remote.ps1: contagem de energia pedida pelo celular
. (Join-Path $HOST_DIR 'api.ps1')
# as leituras de verdade do estado do PC, guardadas antes de trocar pelos falsos (testadas na seção "estado do PC")
$real = @{ AvellMode = ${function:Read-ApiAvellMode}; System = ${function:Read-ApiSystem}; Volume = ${function:Read-ApiVolume}; PowerMode = ${function:Read-ApiPowerMode} }
$AVELL_FILE = Join-Path $DATA 'avell-modo.txt'
function Get-PowerMode { 'performance' }
# leitura do estado do host: trocada pelos falsos
$script:fakeMuted = $false; $script:fakeMic = $false; $script:fakeMedia = 'spotify'
function Read-ApiMute { $script:fakeMuted }
function Read-ApiMicMute { $script:fakeMic }
function Find-ApiMediaId { $script:fakeMedia }
# leituras do estado do PC (state.get): trocadas pelos falsos; o Read-ApiState de verdade só junta o que elas devolvem
$script:fakeSys = @{ cpu = 12; ram = 48; bateria = @{ pct = 81; tomada = $true; carregando = $true } }; $script:fakeVolume = 35; $script:fakePower = 'balanced'; $script:fakeAvellMode = 'Balance'
function Read-ApiSystem { $script:fakeSys }
function Read-ApiVolume { $script:fakeVolume }
function Read-ApiPowerMode { $script:fakePower }
function Read-ApiAvellMode { $script:fakeAvellMode }
[void][IO.Directory]::CreateDirectory($API_REQUESTS); [void][IO.Directory]::CreateDirectory($API_ANSWERS)

function New-Ctx { @{ uiReady = $true; fullscreen = $false; gameOn = $false; appsOn = $true; gameBusy = $false; avell = $true; avellBusy = $false; mediaOff = $false; mediaId = 'spotify'; muted = $false; micMuted = $false; state = $null; tailscale = $true; origem = 'celular' } }
function Show-Msg($plan) { if (-not $plan.ok) { return "erro:$($plan.erro)" }; $m = $plan.message; if (-not $m) { return $plan.kind }; $plan.kind + ' ' + (($m.GetEnumerator() | Sort-Object Name | ForEach-Object { "$($_.Name)=$($_.Value)" }) -join ';') }
function Reset-Fakes { $script:ui.Clear(); $script:shell.Clear(); $script:logLines.Clear(); $script:apiStamps.Clear(); $script:apiNoticeStamps.Clear(); $script:gameOn = $false; $script:fullscreen = $false; $script:uiReady = $true
    $script:notchSettings.api.ligada = $true; $script:modulesOff = @(); $script:blockedTypes = @(); $script:gameBusy = $false; $script:capAvell = $true; $script:capGame = $true; $script:fakeMuted = $false; $script:fakeMic = $false; $script:fakeMedia = 'spotify'
    $script:fakeSys = @{ cpu = 12; ram = 48; bateria = @{ pct = 81; tomada = $true; carregando = $true } }; $script:fakeVolume = 35; $script:fakePower = 'balanced'; $script:fakeAvellMode = 'Balance' }
function Clear-Dirs { foreach ($d in $API_REQUESTS, $API_ANSWERS) { Get-ChildItem -LiteralPath $d -File | Remove-Item -Force } }
function New-Pedido([string]$id, [string]$text, [double]$ageS = 0, [string]$ext = '.json') {
    $f = Join-Path $API_REQUESTS "$id$ext"
    [IO.File]::WriteAllText($f, $text, (New-Object Text.UTF8Encoding $false))
    if ($ageS -gt 0) { [IO.File]::SetLastWriteTimeUtc($f, [DateTime]::UtcNow.AddSeconds(-$ageS)) }
    $f
}
function Req([string]$acao, $valor = $null, [string]$origem = 'teste') { (@{ formato = 1; acao = $acao; valor = $valor; origem = $origem } | ConvertTo-Json -Compress) }
function Get-Answer([string]$id) { $f = Join-Path $API_ANSWERS "$id.json"; if ([IO.File]::Exists($f)) { [IO.File]::ReadAllText($f, [Text.Encoding]::UTF8) | ConvertFrom-Json } }
function Request-Pass([string]$id, [string]$text, [double]$ageS = 0) { [void](New-Pedido $id $text $ageS); Invoke-ApiPass; Get-Answer $id }

# ----- 1. pedido: formato, ação, valor e origem -----
function Parsed([string]$text) { $r = Test-ApiRequest $text; "$($r.ok)|$($r.erro)|$($r.acao)|$($r.valor)|$($r.origem)" }
Check 'pedido: ping bom' (Parsed (Req 'ping')) 'True||ping||teste'
Check 'pedido: notch.open com valor da lista' (Parsed (Req 'notch.open' 'apps' 'kde')) 'True||notch.open|apps|kde'
Check 'pedido: JSON quebrado' (Parsed '{"formato":1,') 'False|acao|||?'
Check 'pedido: texto vazio' (Parsed '') 'False|acao|||?'
Check 'pedido: lista em vez de objeto' (Parsed '[1,2]') 'False|acao|||?'
Check 'pedido: número solto' (Parsed '5') 'False|acao|||?'
Check 'pedido: sem formato' (Parsed '{"acao":"ping"}') 'False|acao|||?'
Check 'pedido: formato 2' (Parsed '{"formato":2,"acao":"ping"}') 'False|acao|||?'
Check 'pedido: formato em texto' (Parsed '{"formato":"1","acao":"ping"}') 'False|acao|||?'
Check 'pedido: formato booleano' (Parsed '{"formato":true,"acao":"ping"}') 'False|acao|||?'
Check 'pedido: ação desconhecida' (Parsed (Req 'rm.all')) 'False|acao|||teste'
Check 'pedido: ação com maiúscula errada' (Parsed (Req 'media.playpause')) 'False|acao|||teste'
Check 'pedido: ação que não é texto' (Parsed '{"formato":1,"acao":5}') 'False|acao|||?'
Check 'pedido: ping com valor' (Parsed (Req 'ping' 'x')) 'False|valor|ping||teste'
Check 'pedido: notch.open sem valor' (Parsed (Req 'notch.open')) 'False|valor|notch.open||teste'
Check 'pedido: notch.open com valor fora da lista' (Parsed (Req 'notch.open' 'settings')) 'False|valor|notch.open||teste'
Check 'pedido: notch.open com valor que não é texto' (Parsed '{"formato":1,"acao":"notch.open","valor":1}') 'False|valor|notch.open||?'
Check 'pedido: valor da lista com maiúscula errada' (Parsed (Req 'notch.open' 'Apps')) 'False|valor|notch.open||teste'
Check 'pedido: origem com espaço e acento vira ?' (Parsed (Req 'ping' $null 'KDE Connect')) 'True||ping||?'
Check 'pedido: origem de 25 letras vira ?' (Parsed (Req 'ping' $null ('a' * 25))) 'True||ping||?'
Check 'pedido: origem de 24 letras vale' (Parsed (Req 'ping' $null ('a' * 24))) ('True||ping||' + ('a' * 24))
Check 'pedido: sem origem vira ?' (Parsed '{"formato":1,"acao":"ping"}') 'True||ping||?'
Check 'pedido: campos a mais são ignorados' (Parsed '{"formato":1,"acao":"ping","comando":"calc.exe"}') 'True||ping||?'
Check 'pedido: state.get sem valor' (Parsed (Req 'state.get')) 'True||state.get||teste'
Check 'pedido: state.get com valor' (Parsed (Req 'state.get' 1)) 'False|valor|state.get||teste'
Check 'pedido: sound.volume 40' (Parsed (Req 'sound.volume' 40)) 'True||sound.volume|40|teste'
Check 'pedido: sound.volume 0 e 100 valem' @((Parsed (Req 'sound.volume' 0)), (Parsed (Req 'sound.volume' 100))) @('True||sound.volume|0|teste', 'True||sound.volume|100|teste')
Check 'pedido: sound.volume 100.0 (inteiro escrito com fração) vale' (Parsed '{"formato":1,"acao":"sound.volume","valor":100.0,"origem":"teste"}') 'True||sound.volume|100|teste'
foreach ($bad in '-1', '101', '50.5', '"50"', 'true', 'null', '[40]', '{"a":1}', '1e3', '"cem"') {
    Check "pedido: sound.volume com $bad = valor" (Parsed ('{"formato":1,"acao":"sound.volume","valor":' + $bad + ',"origem":"teste"}')) 'False|valor|sound.volume||teste'
}
Check 'pedido: sound.volume sem valor = valor' (Parsed '{"formato":1,"acao":"sound.volume","origem":"teste"}') 'False|valor|sound.volume||teste'
Check 'pedido: valor numérico em ação que não leva (media.next 5) = valor' (Parsed (Req 'media.next' 5)) 'False|valor|media.next||teste'
Check 'pedido: ação em lista de um item não vale como texto' (Parsed '{"formato":1,"acao":["ping"]}') 'False|acao|||?'
Check 'pedido: formato em lista de um item não vale' (Parsed '{"formato":[1],"acao":"ping"}') 'False|acao|||?'
Check 'pedido: valor numérico em notch.open = valor' (Parsed (Req 'notch.open' 5)) 'False|valor|notch.open||teste'
Check 'pedido: a lista tem 42 ações' $API_ACTIONS.Count 42

# ----- 2. cada ação vira a mensagem certa -----
$c = New-Ctx
Check 'ação: ping responde sozinho com a versão' (Show-Msg (ConvertTo-ApiMessage 'ping' $null $c)) 'self'
Check 'ação: ping devolve a versão' (ConvertTo-ApiMessage 'ping' $null $c).result.versao '9.9.9'
foreach ($p in 'apps', 'notices', 'device', 'tray') { Check "ação: notch.open $p" (Show-Msg (ConvertTo-ApiMessage 'notch.open' $p $c)) "shell part=$p;type=shellOpen" }
Check 'ação: notch.reopen = maintenance restart, responde antes' @((Show-Msg (ConvertTo-ApiMessage 'notch.reopen' $null $c)), (ConvertTo-ApiMessage 'notch.reopen' $null $c).answerFirst) @('ui action=restart;type=maintenance', $true)
Check 'ação: game.on' (Show-Msg (ConvertTo-ApiMessage 'game.on' $null $c)) 'ui on=True;type=gameMode'
$cg = New-Ctx; $cg.gameOn = $true
Check 'ação: game.off com o Modo Jogo ligado' (Show-Msg (ConvertTo-ApiMessage 'game.off' $null $cg)) 'ui on=False;type=gameMode'
Check 'ação: game.off fora do Modo Jogo não faz nada' (Show-Msg (ConvertTo-ApiMessage 'game.off' $null $c)) 'none'
Check 'ação: game.toggle desligado liga' (Show-Msg (ConvertTo-ApiMessage 'game.toggle' $null $c)) 'ui on=True;type=gameMode'
Check 'ação: game.toggle ligado desliga' (Show-Msg (ConvertTo-ApiMessage 'game.toggle' $null $cg)) 'ui on=False;type=gameMode'
$cb = New-Ctx; $cb.gameBusy = $true
Check 'ação: game.* com o script anterior rodando = falhou' @((Show-Msg (ConvertTo-ApiMessage 'game.on' $null $cb)), (Show-Msg (ConvertTo-ApiMessage 'game.toggle' $null $cb))) @('erro:falhou', 'erro:falhou')
$co = New-Ctx; $co.gameOff = $true
Check 'ação: pacote Jogos desligado = game.on e o toggle que ligaria respondem modulo' @((Show-Msg (ConvertTo-ApiMessage 'game.on' $null $co)), (Show-Msg (ConvertTo-ApiMessage 'game.toggle' $null $co))) @('erro:modulo', 'erro:modulo')
$co.gameOn = $true
Check 'ação: pacote Jogos desligado com o Modo Jogo ligado por fora = game.off e o toggle que sai passam' @((Show-Msg (ConvertTo-ApiMessage 'game.off' $null $co)), (Show-Msg (ConvertTo-ApiMessage 'game.toggle' $null $co))) @('ui on=False;type=gameMode', 'ui on=False;type=gameMode')
$script:capGame = $false
Check 'contexto: a capacidade gameMode falsa vira gameOff só nas ações game.*' @((Get-ApiContext 'game.on').gameOff, (Get-ApiContext 'ping').gameOff) @($true, $false)
$script:capGame = $true
Check 'contexto: com a capacidade, gameOff falso' (Get-ApiContext 'game.on').gameOff $false
Check 'ação: media.playPause' (Show-Msg (ConvertTo-ApiMessage 'media.playPause' $null $c)) 'ui action=playpause;id=spotify;type=media'
Check 'ação: media.next' (Show-Msg (ConvertTo-ApiMessage 'media.next' $null $c)) 'ui action=next;id=spotify;type=media'
Check 'ação: media.previous' (Show-Msg (ConvertTo-ApiMessage 'media.previous' $null $c)) 'ui action=prev;id=spotify;type=media'
$cm = New-Ctx; $cm.mediaId = $null
Check 'ação: mídia sem sessão = falhou' (Show-Msg (ConvertTo-ApiMessage 'media.next' $null $cm)) 'erro:falhou'
$cm.mediaOff = $true
Check 'ação: módulo Mídia desligado = modulo' (Show-Msg (ConvertTo-ApiMessage 'media.next' $null $cm)) 'erro:modulo'
Check 'ação: sound.muteToggle liga o mudo' (Show-Msg (ConvertTo-ApiMessage 'sound.muteToggle' $null $c)) 'ui on=True;type=mute'
$cx = New-Ctx; $cx.muted = $true; $cx.micMuted = $true
Check 'ação: sound.muteToggle tira o mudo' (Show-Msg (ConvertTo-ApiMessage 'sound.muteToggle' $null $cx)) 'ui on=False;type=mute'
Check 'ação: sound.volume vira a mensagem volume' @((Show-Msg (ConvertTo-ApiMessage 'sound.volume' 40 $c)), (Show-Msg (ConvertTo-ApiMessage 'sound.volume' 0 $c))) @('ui type=volume;value=40', 'ui type=volume;value=0')
Check 'ação: sound.volume leva o valor como número' ((ConvertTo-ApiMessage 'sound.volume' 40 $c).message.value -is [int]) $true
$cs = New-Ctx; $cs.state = @{ cpu = 7 }
Check 'ação: state.get responde sozinho com o estado do contexto' @((Show-Msg (ConvertTo-ApiMessage 'state.get' $null $cs)), (ConvertTo-ApiMessage 'state.get' $null $cs).result.cpu) @('self', 7)
Check 'ação: mic.muteToggle liga o mudo' (Show-Msg (ConvertTo-ApiMessage 'mic.muteToggle' $null $c)) 'ui on=True;type=micMute'
Check 'ação: mic.muteToggle tira o mudo' (Show-Msg (ConvertTo-ApiMessage 'mic.muteToggle' $null $cx)) 'ui on=False;type=micMute'
$cn = New-Ctx; $cn.muted = $null; $cn.micMuted = $null
Check 'ação: mudo ilegível (sem microfone) = falhou' @((Show-Msg (ConvertTo-ApiMessage 'sound.muteToggle' $null $cn)), (Show-Msg (ConvertTo-ApiMessage 'mic.muteToggle' $null $cn))) @('erro:falhou', 'erro:falhou')
foreach ($m in 'efficiency', 'balanced', 'performance') { Check "ação: power.$m" (Show-Msg (ConvertTo-ApiMessage "power.$m" $null $c)) "ui mode=$m;type=powerMode" }
foreach ($m in 'Office', 'Balance', 'Turbo') { Check "ação: avell.$($m.ToLower())" (Show-Msg (ConvertTo-ApiMessage "avell.$($m.ToLower())" $null $c)) "ui mode=$m;type=avell" }
$ca = New-Ctx; $ca.avell = $false
Check 'ação: avell sem o app = modulo' (Show-Msg (ConvertTo-ApiMessage 'avell.turbo' $null $ca)) 'erro:modulo'
$ca = New-Ctx; $ca.avellBusy = $true
Check 'ação: avell com o script anterior rodando = falhou' (Show-Msg (ConvertTo-ApiMessage 'avell.turbo' $null $ca)) 'erro:falhou'
Check 'ação: windows.lock' (Show-Msg (ConvertTo-ApiMessage 'windows.lock' $null $c)) 'ui target=lock;type=launch'
Check 'ação: tailscale.down (responde antes, desliga 1,5 s depois, origem do pedido)' ((Show-Msg (ConvertTo-ApiMessage 'tailscale.down' $null $c)) + ' first=' + (ConvertTo-ApiMessage 'tailscale.down' $null $c).answerFirst) 'ui delayMs=1500;on=False;origin=celular;type=tailscaleSet first=True'
$ct = New-Ctx; $ct.tailscale = $false
Check 'ação: tailscale.down sem o exe = modulo' (Show-Msg (ConvertTo-ApiMessage 'tailscale.down' $null $ct)) 'erro:modulo'
$ct = New-Ctx; $ct.origem = $null
Check 'ação: tailscale.down sem origem conhecida = api' ((ConvertTo-ApiMessage 'tailscale.down' $null $ct).message.origin) 'api'
Check 'pedido: tailscale.down com valor = valor' (Parsed (Req 'tailscale.down' 1)) 'False|valor|tailscale.down||teste'
$cu = New-Ctx; $cu.uiReady = $false
Check 'ação: notch.open antes da interface carregar = falhou' (Show-Msg (ConvertTo-ApiMessage 'notch.open' 'apps' $cu)) 'erro:falhou'
$cf = New-Ctx; $cf.fullscreen = $true
Check 'ação: notch.open em tela cheia = jogo' (Show-Msg (ConvertTo-ApiMessage 'notch.open' 'apps' $cf)) 'erro:jogo'
$co = New-Ctx; $co.appsOn = $false
Check 'ação: notch.open apps e tray sem o módulo Apps = modulo' @((Show-Msg (ConvertTo-ApiMessage 'notch.open' 'apps' $co)), (Show-Msg (ConvertTo-ApiMessage 'notch.open' 'tray' $co)), (Show-Msg (ConvertTo-ApiMessage 'notch.open' 'notices' $co))) @('erro:modulo', 'erro:modulo', 'shell part=notices;type=shellOpen')
Check 'ação: desconhecida' (Show-Msg (ConvertTo-ApiMessage 'x.y' $null $c)) 'erro:acao'
Check 'ação: toda ação da lista é traduzida' @($API_ACTIONS.Keys | Where-Object { -not (ConvertTo-ApiMessage $_ $(if ($_ -eq 'notch.open') { 'apps' } elseif ($_ -eq 'notice.show') { @{ title = 'Pronto'; text = ''; kind = 'ok' } } else { $null }) (New-Ctx)).ok }).Count 0

# ----- 3. limitador: 10 pedidos em 10 s -----
$st = New-Object System.Collections.Generic.List[double]
$ok = 0; foreach ($i in 1..12) { if (Test-ApiRate $st 100.0) { $ok++ } }
Check 'limite: no mesmo instante passam 10 de 12' $ok 10
Check 'limite: 9,9 s depois ainda bloqueia' (Test-ApiRate $st 109.9) $false
Check 'limite: recusar não prolonga o bloqueio (10 s depois do primeiro passa)' (Test-ApiRate $st 110.1) $true
$st2 = New-Object System.Collections.Generic.List[double]
$ok = 0; foreach ($i in 0..19) { if (Test-ApiRate $st2 ([double]$i)) { $ok++ } }
Check 'limite: um por segundo nunca bloqueia' $ok 20

# ----- 4. pedido inteiro (Resolve-ApiRequest) -----
Reset-Fakes
$st3 = New-Object System.Collections.Generic.List[double]
function Invoke-Resolve([string]$text, [double]$age = 1) { Resolve-ApiRequest $text $age $st3 (Get-ApiNow) }
$r = Invoke-Resolve (Req 'ping')
Check 'pedido inteiro: ping ok com a versão' @($r.ok, $r.erro, $r.resultado.versao) @($true, '', '9.9.9')
$script:notchSettings.api.ligada = $false
$r = Invoke-Resolve (Req 'ping')
Check 'pedido inteiro: API desligada nos Ajustes = desligada' @($r.ok, $r.erro) @($false, 'desligada')
$r = Invoke-Resolve 'lixo'
Check 'pedido inteiro: desligada vale até para lixo' $r.erro 'desligada'
$script:notchSettings.api.ligada = $true
$r = Invoke-Resolve (Req 'ping') 31
Check 'pedido inteiro: com 31 s = velho' $r.erro 'velho'
$r = Invoke-Resolve (Req 'ping') 29
Check 'pedido inteiro: com 29 s passa' $r.ok $true
$st3.Clear()
$script:gameOn = $true
foreach ($a in 'notch.open', 'notch.reopen', 'game.on', 'power.efficiency', 'power.balanced', 'power.performance', 'avell.office', 'avell.balance', 'avell.turbo', 'windows.lock', 'tailscale.down') {
    $r = Invoke-Resolve (Req $a $(if ($a -eq 'notch.open') { 'apps' } else { $null })); $st3.Clear()
    Check "Modo Jogo: $a = jogo" @($r.ok, $r.erro) @($false, 'jogo')
}
foreach ($a in 'ping', 'state.get', 'game.off', 'game.toggle', 'media.playPause', 'media.next', 'media.previous', 'sound.muteToggle', 'mic.muteToggle') {
    $r = Invoke-Resolve (Req $a); $st3.Clear()
    Check "Modo Jogo: $a passa" $r.ok $true
}
$r = Invoke-Resolve (Req 'sound.volume' 55); $st3.Clear()
Check 'Modo Jogo: sound.volume passa' $r.ok $true
$script:gameOn = $false
$r = Invoke-Resolve '{"formato":1,"acao":"nada.disso"}'
Check 'pedido inteiro: ação desconhecida = acao' $r.erro 'acao'
$script:blockedTypes = @('media')
$r = Invoke-Resolve (Req 'media.next'); $st3.Clear()
Check 'pedido inteiro: mensagem de módulo bloqueado (Test-ModuleBlocked) = modulo' $r.erro 'modulo'
$script:blockedTypes = @()
# o que roda de verdade só roda quando o chamador manda: Resolve não tem efeito colateral
Check 'pedido inteiro: Resolve não executa nada' @($script:ui.Count, $script:shell.Count) @(0, 0)
# state.get: consulta, fora do limitador e do log; as outras ações continuam limitadas
$st3.Clear()
$okState = 0; foreach ($i in 1..30) { if ((Invoke-Resolve (Req 'state.get')).ok) { $okState++ } }
Check 'pedido inteiro: 30 state.get seguidos passam (fora do limitador)' $okState 30
Check 'pedido inteiro: state.get não gasta o limitador' $st3.Count 0
$r = Invoke-Resolve (Req 'state.get')
Check 'pedido inteiro: state.get devolve o estado em resultado e é quiet' @($r.ok, $r.quiet, $r.resultado.cpu, $r.resultado.ram, $r.resultado.volume, $r.resultado.mudo, $r.resultado.energia, $r.resultado.avell.modo, $r.resultado.bateria.pct) @($true, $true, 12, 48, 35, $false, 'balanced', 'Balance', 81)
# VPNs ligadas (vpn.ps1): sem a função = null; com ela, só o número de ativas (nunca nome); leitura que falha = null
Check 'state.get: sem a leitura de VPN (vpn.ps1 não carregado) o campo vpn é null' $r.resultado.vpn $null
$script:capGame = $false
$noGames = (Invoke-Resolve (Req 'state.get')).resultado.podeJogar
$script:capGame = $true
Check 'state.get: podeJogar = capacidade gameMode' @($noGames, (Invoke-Resolve (Req 'state.get')).resultado.podeJogar) @($false, $true)
function Get-VpnActiveCount { @{ count = 2; labels = @('SENTINELA-CLIENTE', 'OpenVPN') } }
$r = Invoke-Resolve (Req 'state.get')
Check 'state.get: vpn = só { ativas }, sem rótulo de cliente nem nome' @($r.resultado.vpn.ativas, @($r.resultado.vpn.Keys).Count, (($r.resultado | ConvertTo-Json -Compress -Depth 5) -match 'SENTINELA|OpenVPN')) @(2, 1, $false)
function Get-VpnActiveCount { throw [System.InvalidOperationException]::new('falhou') }
$r = Invoke-Resolve (Req 'state.get')
Check 'state.get: leitura de VPN que falha = vpn null, o resto do estado segue' @($r.ok, $r.resultado.vpn, $r.resultado.cpu) @($true, $null, 12)
Remove-Item Function:\Get-VpnActiveCount
$okRest = 0; foreach ($i in 1..12) { if ((Invoke-Resolve (Req 'media.next')).ok) { $okRest++ } }
Check 'pedido inteiro: depois de 30 state.get, as outras ações ainda têm os seus 10 por 10 s' $okRest 10
$st3.Clear()
$script:notchSettings.api.ligada = $false
$r = Invoke-Resolve (Req 'state.get')
Check 'pedido inteiro: state.get com a API desligada = desligada' @($r.ok, $r.erro) @($false, 'desligada')
$script:notchSettings.api.ligada = $true
$r = Invoke-Resolve (Req 'state.get') 31
Check 'pedido inteiro: state.get com 31 s = velho' $r.erro 'velho'
$r = Invoke-Resolve (Req 'sound.volume' 101); $st3.Clear()
Check 'pedido inteiro: sound.volume 101 = valor' $r.erro 'valor'
$r = Invoke-Resolve (Req 'sound.volume' 40); $st3.Clear()
$ui0 = $script:ui.Count
& $r.run
Check 'pedido inteiro: sound.volume manda volume ao Invoke-UiMessage' ($script:ui[$ui0] | ConvertFrom-Json | ForEach-Object { "$($_.type)/$($_.value)" }) 'volume/40'
$r = Invoke-Resolve (Req 'windows.lock'); $st3.Clear()
& $r.run
Check 'pedido inteiro: run manda a mensagem ao Invoke-UiMessage' ($script:ui[$script:ui.Count - 1] | ConvertFrom-Json | ForEach-Object { "$($_.type)/$($_.target)" }) 'launch/lock'
$r = Invoke-Resolve (Req 'notch.open' 'tray'); $st3.Clear()
& $r.run
Check 'pedido inteiro: shellOpen vai para a interface (Send-ToUi)' ($script:shell[0] | ConvertFrom-Json | ForEach-Object { "$($_.type)/$($_.part)" }) 'shellOpen/tray'

# ----- 5. arquivos: uma volta inteira -----
Reset-Fakes; Clear-Dirs; $script:apiOn = $true
$a = Request-Pass 'ping-0001' (Req 'ping')
Check 'arquivo: pedido apagado na hora' ([IO.File]::Exists((Join-Path $API_REQUESTS 'ping-0001.json'))) $false
Check 'arquivo: resposta do ping' @($a.formato, $a.id, $a.ok, $a.erro, $a.resultado.versao) @(1, 'ping-0001', $true, '', '9.9.9')
Check 'arquivo: resposta sem arquivo temporário sobrando' @(Get-ChildItem -LiteralPath $API_ANSWERS -Filter '*.tmp').Count 0
Check 'arquivo: log do ping' ($script:logLines -join '|') 'API: ping (teste) ok'
$raw = [IO.File]::ReadAllText((Join-Path $API_ANSWERS 'ping-0001.json'), [Text.Encoding]::UTF8)
Check 'arquivo: resposta é JSON de uma linha sem BOM' @(($raw -notmatch "`n"), ([int][char]$raw[0] -eq 123)) @($true, $true)

Reset-Fakes
$a = Request-Pass 'bad-ação1' (Req 'ping')   # id com acento: nome inválido, sem resposta
Check 'arquivo: id fora do padrão = apagado, sem resposta' @([IO.File]::Exists((Join-Path $API_REQUESTS 'bad-ação1.json')), @(Get-ChildItem -LiteralPath $API_ANSWERS -Filter 'bad*').Count) @($false, 0)
Check 'arquivo: id fora do padrão no log' ($script:logLines -join '|') 'API: ? (?) recusado acao'
foreach ($bad in 'curto', 'UPPERCASE-ID', ('a' * 65), 'com espaco', 'a.b.c-ponto') {
    Reset-Fakes; Clear-Dirs
    $f = New-Pedido $bad (Req 'ping') 0
    Invoke-ApiPass
    Check "arquivo: id '$($bad.Substring(0, [math]::Min(12, $bad.Length)))' recusado e apagado" @([IO.File]::Exists($f), @(Get-ChildItem -LiteralPath $API_ANSWERS -File).Count) @($false, 0)
}
Reset-Fakes
Check 'arquivo: id de 8 e de 64 caracteres valem' @((Request-Pass 'abcdefgh' (Req 'ping')).ok, (Request-Pass ('a' * 64) (Req 'ping')).ok) @($true, $true)

Reset-Fakes
$big = '{"formato":1,"acao":"ping","origem":"' + ('x' * 3000) + '"}'
$a = Request-Pass 'grande-001' $big
Check 'arquivo: pedido de mais de 2 KB = acao' @($a.ok, $a.erro) @($false, 'acao')
Check 'arquivo: pedido grande apagado' ([IO.File]::Exists((Join-Path $API_REQUESTS 'grande-001.json'))) $false
$exact = Req 'ping' $null 'a'
$exact = $exact.Substring(0, $exact.Length - 1) + (' ' * (2048 - $exact.Length)) + '}'
Check 'arquivo: pedido de exatamente 2048 bytes passa' @($exact.Length, (Request-Pass 'limite-48' $exact).ok) @(2048, $true)
Reset-Fakes
Check 'arquivo: lixo = acao' (Request-Pass 'lixo-0001' 'isto nao e json').erro 'acao'
Check 'arquivo: BOM no começo é aceito' (Request-Pass 'com-bom-1' ([string][char]0xFEFF + (Req 'ping'))).ok $true
Check 'arquivo: ação desconhecida = acao' (Request-Pass 'acao-0001' (Req 'format.c')).erro 'acao'
Check 'arquivo: valor desconhecido = valor' (Request-Pass 'valor-001' (Req 'notch.open' 'calc')).erro 'valor'
Check 'arquivo: com 40 s = velho' (Request-Pass 'velho-001' (Req 'ping') 40).erro 'velho'
$script:notchSettings.api.ligada = $false
Check 'arquivo: API desligada = desligada' (Request-Pass 'deslig-01' (Req 'ping')).erro 'desligada'
$script:notchSettings.api.ligada = $true

# limite pelos arquivos: 12 pedidos de uma vez
Reset-Fakes; Clear-Dirs
foreach ($i in 1..12) { [void](New-Pedido ('lote-{0:d4}' -f $i) (Req 'ping')) }
Invoke-ApiPass
$answers = @(1..12 | ForEach-Object { Get-Answer ('lote-{0:d4}' -f $_) })
Check 'limite: 10 passam e 2 recebem limite' @(@($answers | Where-Object ok).Count, @($answers | Where-Object { $_.erro -eq 'limite' }).Count) @(10, 2)
Check 'limite: nenhum pedido sobra' @(Get-ChildItem -LiteralPath $API_REQUESTS -File).Count 0

# ordem: do mais velho ao mais novo (e não pelo nome)
Reset-Fakes; Clear-Dirs
[void](New-Pedido 'ordem-aaaa' (Req 'ping' $null 'terceiro') 5)
[void](New-Pedido 'ordem-zzzz' (Req 'ping' $null 'primeiro') 20)
[void](New-Pedido 'ordem-mmmm' (Req 'ping' $null 'segundo') 10)
Invoke-ApiPass
Check 'ordem: do mais velho ao mais novo' ($script:logLines | ForEach-Object { ($_ -split '[()]')[1] }) @('primeiro', 'segundo', 'terceiro')

# 25 arquivos: 20 por volta (API desligada nos Ajustes: responde "desligada" sem pesar no limite)
Reset-Fakes; Clear-Dirs
$script:notchSettings.api.ligada = $false
foreach ($i in 1..25) { [void](New-Pedido ('volta-{0:d4}' -f $i) (Req 'ping')) }
Invoke-ApiPass
Check 'volta: lê no máximo 20 arquivos' @(Get-ChildItem -LiteralPath $API_REQUESTS -File).Count 5
Invoke-ApiPass
Check 'volta: a segunda volta leva o resto' @(@(Get-ChildItem -LiteralPath $API_REQUESTS -File).Count, @(Get-ChildItem -LiteralPath $API_ANSWERS -File).Count) @(0, 25)
$script:notchSettings.api.ligada = $true

# lixo e respostas antigas
Reset-Fakes; Clear-Dirs
[void](New-Pedido 'resto-velho' 'x' 40 '.tmp'); [void](New-Pedido 'resto-novo1' 'x' 0 '.tmp'); [void](New-Pedido 'nota-velha1' 'x' 40 '.txt')
$oldAnswer = Join-Path $API_ANSWERS 'resp-velha.json'; $newAnswer = Join-Path $API_ANSWERS 'resp-nova1.json'
[IO.File]::WriteAllText($oldAnswer, '{}'); [IO.File]::SetLastWriteTimeUtc($oldAnswer, [DateTime]::UtcNow.AddSeconds(-61))
[IO.File]::WriteAllText($newAnswer, '{}'); [IO.File]::SetLastWriteTimeUtc($newAnswer, [DateTime]::UtcNow.AddSeconds(-59))
Invoke-ApiPass
Check 'lixo: .tmp e outros arquivos com mais de 30 s somem; o novo fica' @((Test-Path (Join-Path $API_REQUESTS 'resto-velho.tmp')), (Test-Path (Join-Path $API_REQUESTS 'nota-velha1.txt')), (Test-Path (Join-Path $API_REQUESTS 'resto-novo1.tmp'))) @($false, $false, $true)
Check 'lixo: resposta com mais de 60 s some; a de 59 s fica' @((Test-Path $oldAnswer), (Test-Path $newAnswer)) @($false, $true)

# o notch.reopen responde antes de reiniciar
Reset-Fakes; Clear-Dirs
$a = Request-Pass 'reabrir-01' (Req 'notch.reopen')
Check 'notch.reopen: a resposta já estava gravada quando o reinício foi pedido' $script:filesAtCall 1
Check 'notch.reopen: manda maintenance restart' ($script:ui[0] | ConvertFrom-Json | ForEach-Object { "$($_.type)/$($_.action)" }) 'maintenance/restart'
Check 'notch.reopen: resposta ok' $a.ok $true

# efeito antes da resposta e erro do efeito vira "falhou"
Reset-Fakes; Clear-Dirs
$script:filesAtCall = -1
$a = Request-Pass 'sound-0001' (Req 'sound.muteToggle')
Check 'efeito: a ação roda antes da resposta (o erro dela ainda pode virar "falhou")' $script:filesAtCall 0
Check 'efeito: sound.muteToggle com mudo desligado manda mute on' ($script:ui[0] | ConvertFrom-Json | ForEach-Object { "$($_.type)/$($_.on)" }) 'mute/True'
function Invoke-UiMessage($json) { throw 'quebrou' }
$a = Request-Pass 'quebra-001' (Req 'windows.lock')
Check 'efeito: ação que dá erro responde falhou' @($a.ok, $a.erro) @($false, 'falhou')
function Invoke-UiMessage($json) { $script:ui.Add($json); $script:filesAtCall = @([IO.Directory]::GetFiles($API_ANSWERS, '*.json')).Count }

# estado lido do host nos pedidos de verdade
Reset-Fakes; Clear-Dirs
$script:fakeMuted = $true
[void](Request-Pass 'estado-001' (Req 'sound.muteToggle')); [void](Request-Pass 'estado-002' (Req 'mic.muteToggle'))
Check 'estado: mudo ligado vira desligar; microfone desligado vira ligar' ($script:ui | ForEach-Object { $m = $_ | ConvertFrom-Json; "$($m.type)/$($m.on)" }) @('mute/False', 'micMute/True')
Reset-Fakes; Clear-Dirs
$script:fakeMedia = $null
Check 'estado: sem sessão de mídia = falhou' (Request-Pass 'estado-003' (Req 'media.playPause')).erro 'falhou'
$script:fakeMedia = 'Spotify.exe'
[void](Request-Pass 'estado-004' (Req 'media.playPause'))
Check 'estado: play/pause vai para a sessão achada' ($script:ui | ForEach-Object { $m = $_ | ConvertFrom-Json; "$($m.type)/$($m.id)/$($m.action)" }) 'media/Spotify.exe/playpause'
Reset-Fakes; Clear-Dirs
$script:modulesOff = @('midia')
Check 'estado: com o módulo Mídia desligado = modulo' (Request-Pass 'estado-005' (Req 'media.next')).erro 'modulo'
Reset-Fakes; Clear-Dirs
$script:capAvell = $false
Check 'estado: sem a capacidade avell = modulo' (Request-Pass 'estado-006' (Req 'avell.turbo')).erro 'modulo'
$script:capAvell = $true
Check 'estado: com a capacidade avell passa' (Request-Pass 'estado-007' (Req 'avell.office')).ok $true
$script:gameBusy = $true
Check 'estado: script do Modo Jogo ainda rodando = falhou' (Request-Pass 'estado-008' (Req 'game.toggle')).erro 'falhou'
$script:gameBusy = $false
$script:gameOn = $true
Check 'estado: no Modo Jogo, game.toggle manda desligar' @((Request-Pass 'estado-009' (Req 'game.toggle')).ok, ($script:ui[$script:ui.Count - 1] | ConvertFrom-Json).on) @($true, $false)
Check 'estado: no Modo Jogo, notch.open = jogo' (Request-Pass 'estado-010' (Req 'notch.open' 'apps')).erro 'jogo'
Reset-Fakes; Clear-Dirs
$script:fullscreen = $true
Check 'estado: em tela cheia, notch.open = jogo' (Request-Pass 'estado-011' (Req 'notch.open' 'apps')).erro 'jogo'
$script:fullscreen = $false; $script:uiReady = $false
Check 'estado: interface não pronta, notch.open = falhou' (Request-Pass 'estado-012' (Req 'notch.open' 'device')).erro 'falhou'

# state.get pelos arquivos: resposta com o estado, sem linha no log, sem gastar o limitador; volume pelos arquivos
Reset-Fakes; Clear-Dirs
$a = Request-Pass 'estado-ps01' (Req 'state.get' $null 'celular')
Check 'estado do PC: resposta ok com cada campo' @($a.ok, $a.erro, $a.resultado.cpu, $a.resultado.ram, $a.resultado.bateria.pct, $a.resultado.bateria.tomada, $a.resultado.bateria.carregando, $a.resultado.volume, $a.resultado.mudo, $a.resultado.microfoneMudo, $a.resultado.energia, $a.resultado.avell.modo, $a.resultado.avell.ocupado, $a.resultado.jogoOcupado) @($true, '', 12, 48, 81, $true, $true, 35, $false, $false, 'balanced', 'Balance', $false, $false)
Check 'estado do PC: nenhuma linha no log' $script:logLines.Count 0
Check 'estado do PC: pedido apagado e sem .tmp' @((Test-Path (Join-Path $API_REQUESTS 'estado-ps01.json')), @(Get-ChildItem -LiteralPath $API_ANSWERS -Filter '*.tmp').Count) @($false, 0)
foreach ($i in 1..15) { [void](Request-Pass ('estado-q{0:d2}' -f $i) (Req 'state.get' $null 'celular')) }
Check 'estado do PC: 15 consultas seguidas, todas respondidas ok (fora do limitador)' @(1..15 | ForEach-Object { (Get-Answer ('estado-q{0:d2}' -f $_)).ok } | Where-Object { $_ }).Count 15
Check 'estado do PC: o limitador ficou vazio' $script:apiStamps.Count 0
# as leituras de verdade (sem o tipo Notch2.Sys carregado, cada uma devolve null em vez de quebrar)
$sysReal = & $real.System
Check 'leitura real: CPU, RAM e bateria sem o tipo do host = null (não quebra)' @(($null -eq $sysReal.cpu), ($null -eq $sysReal.ram), ($null -eq $sysReal.bateria)) @($true, $true, $true)
Check 'leitura real: volume sem o tipo do host = null' ($null -eq (& $real.Volume)) $true
[IO.File]::WriteAllText($AVELL_FILE, "Turbo`r`n", (New-Object Text.UTF8Encoding $true))
Check 'leitura real: perfil Avell da primeira linha do arquivo (com BOM e fim de linha)' (& $real.AvellMode) 'Turbo'
[IO.File]::WriteAllText($AVELL_FILE, "Hack`n")
Check 'leitura real: perfil que não é da lista = null' ($null -eq (& $real.AvellMode)) $true
Remove-Item -LiteralPath $AVELL_FILE -Force
Check 'leitura real: sem o arquivo = null' ($null -eq (& $real.AvellMode)) $true
Check 'leitura real: modo de energia = null na Avell (lá valem os perfis da Avell)' ($null -eq (& $real.PowerMode)) $true
$HAS_AVELL = $false
Check 'leitura real: modo de energia fora da Avell vem do Windows' (& $real.PowerMode) 'performance'
$HAS_AVELL = $true
Reset-Fakes; Clear-Dirs
$script:notchSettings.api.ligada = $false
Check 'estado do PC: API desligada = desligada, sem log' @((Request-Pass 'estado-ps02' (Req 'state.get')).erro, $script:logLines.Count) @('desligada', 0)
$script:notchSettings.api.ligada = $true
$script:gameOn = $true
Check 'estado do PC: no Modo Jogo passa' (Request-Pass 'estado-ps03' (Req 'state.get')).ok $true
$script:gameOn = $false
$script:fakeSys = @{ cpu = $null; ram = $null; bateria = $null }; $script:fakeVolume = $null; $script:fakeMuted = $null; $script:fakeMic = $null; $script:fakePower = $null; $script:fakeAvellMode = $null; $script:capAvell = $false
$a = Request-Pass 'estado-ps04' (Req 'state.get')
Check 'estado do PC: o que não deu para ler vem null (sem Avell: avell null)' @($a.ok, ($null -eq $a.resultado.cpu), ($null -eq $a.resultado.bateria), ($null -eq $a.resultado.volume), ($null -eq $a.resultado.mudo), ($null -eq $a.resultado.microfoneMudo), ($null -eq $a.resultado.energia), ($null -eq $a.resultado.avell), $a.resultado.jogoOcupado) @($true, $true, $true, $true, $true, $true, $true, $true, $false)
$raw = [IO.File]::ReadAllText((Join-Path $API_ANSWERS 'estado-ps04.json'), [Text.Encoding]::UTF8)
Check 'estado do PC: JSON com as chaves null explícitas (a ponte confere campo a campo)' @(($raw -match '"cpu":null'), ($raw -match '"bateria":null'), ($raw -match '"avell":null')) @($true, $true, $true)
Reset-Fakes; Clear-Dirs
$script:gameBusy = $true
Check 'estado do PC: script do Modo Jogo rodando vira jogoOcupado' (Request-Pass 'estado-ps05' (Req 'state.get')).resultado.jogoOcupado $true
$script:gameBusy = $false
Reset-Fakes; Clear-Dirs
[void](Request-Pass 'volume-0001' (Req 'sound.volume' 0 'celular')); [void](Request-Pass 'volume-0002' (Req 'sound.volume' 70 'celular')); [void](Request-Pass 'volume-0003' (Req 'sound.volume' 120 'celular'))
Check 'volume: 0 e 70 viram a mensagem volume; 120 é recusado' @($script:ui | ForEach-Object { $m = $_ | ConvertFrom-Json; "$($m.type)/$($m.value)" }) @('volume/0', 'volume/70')
Check 'volume: log com o valor (0 também) e a recusa' $script:logLines @('API: sound.volume=0 (celular) ok', 'API: sound.volume=70 (celular) ok', 'API: sound.volume (celular) recusado valor')

# valor no log só se for da lista; origem nunca solta
Reset-Fakes; Clear-Dirs
[void](Request-Pass 'log-0001' (Req 'notch.open' 'apps' 'kde')); [void](Request-Pass 'log-0002' (Req 'notch.open' '<script>' 'kde')); [void](Request-Pass 'log-0003' (Req 'ping' $null 'quem; quer'))
Check 'log: valor só da lista, origem validada, recusa com o motivo' $script:logLines @('API: notch.open=apps (kde) ok', 'API: notch.open (kde) recusado valor', 'API: ping (?) ok')
Check 'log: nada do texto do pedido aparece' (($script:logLines -join '') -match 'script|quem') $false

# link simbólico no lugar do pedido (precisa de privilégio: sem ele, a checagem é pulada)
Reset-Fakes; Clear-Dirs
$target = Join-Path $DATA 'alvo.json'; [IO.File]::WriteAllText($target, (Req 'ping'))
$linkOk = $false
try { [void](New-Item -ItemType SymbolicLink -Path (Join-Path $API_REQUESTS 'link-0001.json') -Target $target); $linkOk = $true } catch {}
if ($linkOk) {
    Invoke-ApiPass
    Check 'link: não segue o destino (acao) e apaga o link, não o alvo' @((Get-Answer 'link-0001').erro, (Test-Path (Join-Path $API_REQUESTS 'link-0001.json')), (Test-Path $target)) @('acao', $false, $true)
} else { Write-Host 'pulou link simbólico (sem privilégio para criar)' }

# ----- 5b. apps e energia pelo celular (remote.ps1: kind "host", valor com "pattern") -----
# o Invoke-RemoteAction de verdade é testado em remoto.test.ps1; aqui ele é um falso que grava o que a API pediu
$script:remoteCalls = New-Object System.Collections.Generic.List[string]; $script:remoteAnswer = $null
function Invoke-RemoteAction([string]$acao, $valor) { $script:remoteCalls.Add("$acao|$valor"); $script:remoteAnswer }
$ID1 = '0123456789ab'
Check 'pedido: apps.launch com id de 12 hex' (Parsed (Req 'apps.launch' $ID1)) "True||apps.launch|$ID1|teste"
Check 'pedido: running.close e running.kill com id' @((Parsed (Req 'running.close' $ID1)), (Parsed (Req 'running.kill' $ID1))) @("True||running.close|$ID1|teste", "True||running.kill|$ID1|teste")
foreach ($bad in '"0123456789AB"', '"0123456789a"', '"0123456789abc"', '"0123456789ag"', '" 0123456789ab"', '"0123456789ab\n"', '""', '12', 'true', 'null', '["0123456789ab"]', '{"id":"0123456789ab"}') {
    Check "pedido: apps.launch com $bad = valor" (Parsed ('{"formato":1,"acao":"apps.launch","valor":' + $bad + ',"origem":"teste"}')) 'False|valor|apps.launch||teste'
}
Check 'pedido: apps.launch sem valor = valor' (Parsed (Req 'apps.launch')) 'False|valor|apps.launch||teste'
Check 'pedido: apps.list e running.list sem valor' @((Parsed (Req 'apps.list')), (Parsed (Req 'running.list'))) @('True||apps.list||teste', 'True||running.list||teste')
Check 'pedido: apps.list com valor = valor' (Parsed (Req 'apps.list' $ID1)) 'False|valor|apps.list||teste'
foreach ($a in 'pc.sleep', 'pc.restart', 'pc.shutdown', 'pc.signout', 'pc.cancel') {
    Check "pedido: $a sem valor vale" (Parsed (Req $a)) "True||$a||teste"
    Check "pedido: $a com valor = valor" (Parsed (Req $a 'agora')) "False|valor|$a||teste"
}
Check 'pedido: pc.hibernate pela API = acao (hibernar só pelo menu do notch)' (Parsed (Req 'pc.hibernate')) 'False|acao|||teste'
Check 'pedido: maiúscula na ação (PC.Shutdown) = acao' (Parsed (Req 'PC.Shutdown')) 'False|acao|||teste'
Check 'pedido: running.icon com id' (Parsed (Req 'running.icon' $ID1)) "True||running.icon|$ID1|teste"
foreach ($bad in '"0123456789AB"', '"0123456789a"', '"0123456789abc"', '"0123456789ab\n"', '12', 'null', '["0123456789ab"]') {
    Check "pedido: running.icon com $bad = valor" (Parsed ('{"formato":1,"acao":"running.icon","valor":' + $bad + ',"origem":"teste"}')) 'False|valor|running.icon||teste'
}
Check 'pedido: running.icon sem valor = valor' (Parsed (Req 'running.icon')) 'False|valor|running.icon||teste'
foreach ($a in 'apps.list', 'apps.launch', 'running.list', 'running.icon', 'running.close', 'running.kill', 'pc.sleep', 'pc.restart', 'pc.shutdown', 'pc.signout') { Check "lista branca: $a fora do Modo Jogo" $API_ACTIONS[$a].game $false }
Check 'lista branca: pc.cancel passa no Modo Jogo' $API_ACTIONS['pc.cancel'].game $true
Check 'lista branca: as listas e o ícone são consultas (quiet)' @($API_ACTIONS['apps.list'].quiet, $API_ACTIONS['running.list'].quiet, $API_ACTIONS['running.icon'].quiet, [bool]$API_ACTIONS['apps.launch'].quiet, [bool]$API_ACTIONS['running.close'].quiet, [bool]$API_ACTIONS['pc.shutdown'].quiet) @($true, $true, $true, $false, $false, $false)
Check 'lista branca: só as ações com id têm pattern' (@($API_ACTIONS.Keys | Where-Object { $API_ACTIONS[$_].pattern }) -join ',') 'apps.launch,running.icon,running.close,running.kill,shortcut.run'
Check 'lista branca: 42 ações' $API_ACTIONS.Count 42

$c = New-Ctx
foreach ($a in 'apps.list', 'running.list', 'pc.sleep', 'pc.restart', 'pc.shutdown', 'pc.signout', 'pc.cancel') { Check "ação: $a vira kind host" (Show-Msg (ConvertTo-ApiMessage $a $null $c)) 'host' }
foreach ($a in 'apps.launch', 'running.icon', 'running.close', 'running.kill') { Check "ação: $a vira kind host" (Show-Msg (ConvertTo-ApiMessage $a $ID1 $c)) 'host' }
$co = New-Ctx; $co.appsOn = $false
foreach ($a in 'apps.list', 'running.list') { Check "ação: $a sem o módulo Apps = modulo" (Show-Msg (ConvertTo-ApiMessage $a $null $co)) 'erro:modulo' }
foreach ($a in 'apps.launch', 'running.icon', 'running.close', 'running.kill') { Check "ação: $a sem o módulo Apps = modulo" (Show-Msg (ConvertTo-ApiMessage $a $ID1 $co)) 'erro:modulo' }
Check 'ação: energia não depende do módulo Apps' (Show-Msg (ConvertTo-ApiMessage 'pc.shutdown' $null $co)) 'host'

# pedido inteiro: o resultado do remote.ps1 volta inteiro, o limitador e o log
Reset-Fakes; $st3.Clear(); $script:remoteCalls.Clear()
$listResult = @{ fixados = @($ID1); apps = @(@{ id = $ID1; nome = 'Bloco de Notas' }) }
$script:remoteAnswer = @{ ok = $true; erro = $null; resultado = $listResult }
$r = Invoke-Resolve (Req 'apps.list'); $st3.Clear()
Check 'pedido inteiro: apps.list é quiet e planeja host' @($r.ok, $r.quiet, $r.hostRun, [bool]$r.run) @($true, $true, $true, $true)
$okList = 0; foreach ($i in 1..30) { if ((Invoke-Resolve (Req 'apps.list')).ok -and (Invoke-Resolve (Req 'running.list')).ok) { $okList++ } }
Check 'pedido inteiro: 30 apps.list e 30 running.list seguidos passam (fora do limitador)' @($okList, $st3.Count) @(30, 0)
$st3.Clear()
Check 'pedido inteiro: Resolve não chamou o remote.ps1' $script:remoteCalls.Count 0
$okIcon = 0; foreach ($i in 1..30) { $ri = Invoke-Resolve (Req 'running.icon' $ID1); if ($ri.ok -and $ri.quiet -and $ri.hostRun) { $okIcon++ } }
Check 'pedido inteiro: 30 running.icon seguidos passam (quiet, fora do limitador e do log)' @($okIcon, $st3.Count) @(30, 0)
$st3.Clear()
$script:gameOn = $true
foreach ($a in 'apps.list', 'running.list', 'pc.sleep', 'pc.restart', 'pc.shutdown', 'pc.signout') { $r = Invoke-Resolve (Req $a); $st3.Clear(); Check "Modo Jogo: $a = jogo" @($r.ok, $r.erro) @($false, 'jogo') }
foreach ($a in 'apps.launch', 'running.icon', 'running.close', 'running.kill') { $r = Invoke-Resolve (Req $a $ID1); $st3.Clear(); Check "Modo Jogo: $a = jogo" @($r.ok, $r.erro) @($false, 'jogo') }
$r = Invoke-Resolve (Req 'pc.cancel'); $st3.Clear()
Check 'Modo Jogo: pc.cancel passa' $r.ok $true
$script:gameOn = $false
foreach ($i in 1..10) { [void](Invoke-Resolve (Req 'pc.cancel')) }
Check 'pedido inteiro: pc.cancel conta no limitador (10 em 10 s)' (Invoke-Resolve (Req 'pc.cancel')).erro 'limite'
$st3.Clear()

# pelos arquivos: a resposta leva ok, erro e resultado do remote.ps1; o id nunca vai ao log
Reset-Fakes; Clear-Dirs; $script:remoteCalls.Clear()
$script:remoteAnswer = @{ ok = $true; erro = $null; resultado = $listResult }
$a = Request-Pass 'apps-list-1' (Req 'apps.list' $null 'celular')
Check 'arquivo: apps.list devolve fixados e apps inteiros' @($a.ok, $a.erro, @($a.resultado.fixados).Count, $a.resultado.fixados[0], @($a.resultado.apps).Count, $a.resultado.apps[0].id, $a.resultado.apps[0].nome) @($true, '', 1, $ID1, 1, $ID1, 'Bloco de Notas')
Check 'arquivo: apps.list sem linha no log' $script:logLines.Count 0
Check 'arquivo: o remote.ps1 foi chamado uma vez, sem valor' ($script:remoteCalls -join ';') 'apps.list|'
$script:remoteAnswer = @{ ok = $true; erro = $null; resultado = @{ apps = @(@{ id = $ID1; nome = 'App'; janelas = 2; fechando = $false; forcar = $false }) } }
$a = Request-Pass 'running-l01' (Req 'running.list' $null 'celular')
Check 'arquivo: running.list devolve o item inteiro' @($a.ok, $a.resultado.apps[0].janelas, $a.resultado.apps[0].fechando, $a.resultado.apps[0].forcar) @($true, 2, $false, $false)
$script:remoteCalls.Clear(); $script:logLines.Clear()
$script:remoteAnswer = @{ ok = $true; erro = $null; resultado = $null }
$a = Request-Pass 'launch-0001' (Req 'apps.launch' $ID1 'celular')
Check 'arquivo: apps.launch chama o remote.ps1 com o id' ($script:remoteCalls -join ';') "apps.launch|$ID1"
Check 'arquivo: apps.launch ok e log só com a ação e a origem' @($a.ok, ($script:logLines -join '|')) @($true, 'API: apps.launch (celular) ok')
$script:logLines.Clear()
$script:remoteAnswer = @{ ok = $false; erro = 'negado'; resultado = $null }
$a = Request-Pass 'kill-00001' (Req 'running.kill' $ID1 'celular')
Check 'arquivo: erro do remote.ps1 chega na resposta (negado) e o log não leva o id' @($a.ok, $a.erro, ($script:logLines -join '|')) @($false, 'negado', 'API: running.kill (celular) recusado negado')
$script:logLines.Clear()
$script:remoteAnswer = @{ ok = $false; erro = 'ocupado'; resultado = $null }
$a = Request-Pass 'power-0001' (Req 'pc.shutdown' $null 'celular')
Check 'arquivo: pc.shutdown ocupado' @($a.ok, $a.erro, ($script:logLines -join '|')) @($false, 'ocupado', 'API: pc.shutdown (celular) recusado ocupado')
$script:remoteAnswer = @{ ok = $true; erro = $null; resultado = $null }
$script:logLines.Clear()
$a = Request-Pass 'power-0002' (Req 'pc.shutdown' $null 'celular')
Check 'arquivo: pc.shutdown ok e log' @($a.ok, ($script:logLines -join '|')) @($true, 'API: pc.shutdown (celular) ok')
$script:remoteAnswer = $null
$a = Request-Pass 'vazio-0001' (Req 'pc.cancel' $null 'celular')
Check 'arquivo: remote.ps1 sem resposta utilizável = falhou' @($a.ok, $a.erro) @($false, 'falhou')
function Invoke-RemoteAction([string]$acao, $valor) { throw 'quebrou' }
$a = Request-Pass 'quebra-002' (Req 'pc.cancel' $null 'celular')
Check 'arquivo: remote.ps1 que lança = falhou' @($a.ok, $a.erro) @($false, 'falhou')
function Invoke-RemoteAction([string]$acao, $valor) { $script:remoteCalls.Add("$acao|$valor"); $script:remoteAnswer }
Reset-Fakes; Clear-Dirs
$script:remoteAnswer = @{ ok = $true; erro = $null; resultado = $null }
Check 'arquivo: sem o módulo Apps, apps.launch = modulo e o remote.ps1 nem é chamado' @((& { $script:modulesOff = @('apps'); $script:remoteCalls.Clear(); $x = Request-Pass 'modulo-001' (Req 'apps.launch' $ID1); $script:modulesOff = @(); $x.erro }), $script:remoteCalls.Count) @('modulo', 0)

# state.get leva a contagem de energia pendente (energiaPendente) ou null
Reset-Fakes; Clear-Dirs
$a = Request-Pass 'pendente-01' (Req 'state.get' $null 'celular')
Check 'estado do PC: sem contagem, energiaPendente é null' ($null -eq $a.resultado.energiaPendente) $true
$script:fakePending = @{ acao = 'shutdown'; ate = '2026-12-12T12:00:15.000Z' }
$a = Request-Pass 'pendente-02' (Req 'state.get' $null 'celular')
Check 'estado do PC: com contagem, energiaPendente leva a ação e a hora' @($a.resultado.energiaPendente.acao, $a.resultado.energiaPendente.ate) @('shutdown', '2026-12-12T12:00:15.000Z')
$script:fakePending = $null

# ----- 5c. aviso de script (notice.show) -----
Reset-Fakes; Clear-Dirs; $script:apiNotices.Clear()
function NoticeReq([string]$valorJson, [string]$origem = 'npm') { '{"formato":1,"acao":"notice.show","valor":' + $valorJson + ',"origem":"' + $origem + '"}' }
function Notice([string]$valorJson) { $r = Test-ApiRequest (NoticeReq $valorJson); if ($r.ok) { "$($r.valor.title)|$($r.valor.text)|$($r.valor.kind)" } else { "erro:$($r.erro)" } }
Check 'aviso: título, texto e tipo' (Notice '{"titulo":"Build terminou","texto":"win-notch-gs, 42 s","tipo":"ok"}') 'Build terminou|win-notch-gs, 42 s|ok'
Check 'aviso: só o título = info, sem texto' @((Notice '{"titulo":"Oi"}'), (Notice '{"titulo":"Oi","texto":null,"tipo":null}')) @('Oi||info', 'Oi||info')
Check 'aviso: acento, & e aspas passam como texto' (Notice '{"titulo":"Compilação & \"testes\"","tipo":"erro"}') 'Compilação & "testes"||erro'
Check 'aviso: título de 60 e texto de 160 valem' (Notice ('{"titulo":"' + ('t' * 60) + '","texto":"' + ('x' * 160) + '"}')) (('t' * 60) + '|' + ('x' * 160) + '|info')
foreach ($bad in @{ n = 'título de 61'; v = '{"titulo":"' + ('t' * 61) + '"}' }, @{ n = 'texto de 161'; v = '{"titulo":"a","texto":"' + ('x' * 161) + '"}' }, @{ n = 'sem título'; v = '{"texto":"a"}' }, @{ n = 'título vazio'; v = '{"titulo":""}' },
    @{ n = 'título só de espaço'; v = '{"titulo":"  \n "}' }, @{ n = 'título só de invisíveis'; v = '{"titulo":"\u200b\u202e\u0007"}' }, @{ n = 'título número'; v = '{"titulo":5}' }, @{ n = 'título em lista'; v = '{"titulo":["a"]}' },
    @{ n = 'texto objeto'; v = '{"titulo":"a","texto":{"b":1}}' }, @{ n = 'tipo fora da lista'; v = '{"titulo":"a","tipo":"aviso"}' }, @{ n = 'tipo com maiúscula'; v = '{"titulo":"a","tipo":"OK"}' }, @{ n = 'chave a mais'; v = '{"titulo":"a","url":"https://x"}' },
    @{ n = 'chave com maiúscula'; v = '{"Titulo":"a"}' }, @{ n = 'texto solto'; v = '"a"' }, @{ n = 'null'; v = 'null' }, @{ n = 'número'; v = '5' }, @{ n = 'lista de um objeto'; v = '[{"titulo":"a"}]' }, @{ n = 'objeto vazio'; v = '{}' }) {
    Check "aviso: $($bad.n) = valor" (Notice $bad.v) 'erro:valor'
}
Check 'aviso: quebra de linha, tabulação e separadores viram um espaço só' (Notice '{"titulo":"a\r\n\tb\u2028c\u2029d   e"}') 'a b c d e||info'
Check 'aviso: controle, texto invertido, largura zero e etiqueta invisível saem' (Notice '{"titulo":"a\u0007b\u202ec\u200bd\u2066e\udb40\udc41f"}') 'abcdef||info'
Check 'aviso: metade solta de emoji sai; o emoji inteiro fica' (Notice '{"titulo":"a\ud83d b\ude00 \ud83d\ude00"}') ('a b ' + [char]::ConvertFromUtf32(0x1F600) + '||info')
$cn = New-Ctx; $cn.uiReady = $false
Check 'aviso: interface não pronta = falhou' (Show-Msg (ConvertTo-ApiMessage 'notice.show' @{ title = 'a'; text = ''; kind = 'ok' } $cn)) 'erro:falhou'
Check 'aviso: fora do Modo Jogo só a interface decide (a lista deixa passar)' $API_ACTIONS['notice.show'].game $true

# pelos arquivos: a mensagem, a resposta e o log
$a = Request-Pass 'aviso-0001' (NoticeReq '{"titulo":"SENTINELA-T","texto":"SENTINELA-X","tipo":"ok"}')
$m = $script:shell[0] | ConvertFrom-Json
Check 'aviso: vira scriptNotice com um item' @($m.type, ($m.items -is [array]), @($m.items).Count, $m.items[0].title, $m.items[0].text, $m.items[0].kind, $m.items[0].origin, ($m.items[0].id -cmatch '^[0-9a-f]{16}$')) @('scriptNotice', $true, 1, 'SENTINELA-T', 'SENTINELA-X', 'ok', 'npm', $true)
Check 'aviso: at é a hora de agora em ms' ([math]::Abs($m.items[0].at - [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) -lt 10000) $true
Check 'aviso: resposta ok sem resultado' @($a.ok, $a.erro, ($null -eq $a.resultado)) @($true, '', $true)
[void](Request-Pass 'aviso-0002' (NoticeReq '{"titulo":"SENTINELA-T","tipo":"SENTINELA-K"}'))
$raw = [IO.File]::ReadAllText((Join-Path $API_ANSWERS 'aviso-0001.json')) + [IO.File]::ReadAllText((Join-Path $API_ANSWERS 'aviso-0002.json'))
Check 'aviso: log só com a ação e a origem' $script:logLines @('API: notice.show (npm) ok', 'API: notice.show (npm) recusado valor')
Check 'aviso: o texto não aparece no log nem na resposta' ((($script:logLines -join '') + $raw) -match 'SENTINELA') $false
$script:gameOn = $true
Check 'aviso: no Modo Jogo passa' (Request-Pass 'aviso-0003' (NoticeReq '{"titulo":"no jogo"}')).ok $true
$script:gameOn = $false
$script:uiReady = $false
Check 'aviso: interface não pronta = falhou (pelos arquivos)' (Request-Pass 'aviso-0004' (NoticeReq '{"titulo":"a"}')).erro 'falhou'
$script:uiReady = $true
$script:notchSettings.api.ligada = $false
Check 'aviso: API desligada = desligada' (Request-Pass 'aviso-0005' (NoticeReq '{"titulo":"a"}')).erro 'desligada'
$script:notchSettings.api.ligada = $true
# erro ao mandar: falhou, e o log leva só o tipo da exceção
$script:logLines.Clear()
$sendOk = ${function:Send-ToUi}
function Send-ToUi($obj) { throw "quebrou com $($obj.items[0].title)" }
Check 'aviso: erro ao mandar = falhou' (Request-Pass 'aviso-0006' (NoticeReq '{"titulo":"SENTINELA-E"}')).erro 'falhou'
Check 'aviso: o erro no log não leva o texto' (($script:logLines -join '') -match 'SENTINELA') $false
${function:Send-ToUi} = $sendOk

# limite próprio: 6 por minuto (o geral continua valendo)
Reset-Fakes; $st3.Clear()
$now = 1000.0
$got = foreach ($i in 1..7) { (Resolve-ApiRequest (NoticeReq '{"titulo":"a"}') 1 $st3 ($now + $i * 2)).erro }
Check 'aviso: 6 em um minuto passam e o 7º = limite' @($got | ForEach-Object { "[$_]" }) @('[]', '[]', '[]', '[]', '[]', '[]', '[limite]')
Check 'aviso: com o limite de avisos cheio, as outras ações seguem' (Resolve-ApiRequest (Req 'ping') 1 $st3 ($now + 30)).ok $true
Check 'aviso: aviso recusado por valor não gasta o limite de avisos' @((Resolve-ApiRequest (NoticeReq '{}') 1 $st3 ($now + 40)).erro, $script:apiNoticeStamps.Count) @('valor', 6)
Check 'aviso: um minuto depois do primeiro volta a passar' (Resolve-ApiRequest (NoticeReq '{"titulo":"a"}') 1 $st3 ($now + 62.5)).ok $true

# os últimos 10, com "at" sempre crescente (mesmo com o relógio parado ou voltando)
Reset-Fakes; $script:apiNotices.Clear()
$script:apiNoticeAt = [long]4000000000000
foreach ($i in 1..13) { Send-ApiNotice @{ title = "n$i"; text = ''; kind = 'info' } 'git' }
$items = @(($script:shell[$script:shell.Count - 1] | ConvertFrom-Json).items)
Check 'aviso: a mensagem leva os últimos 10, do mais velho ao mais novo' ($items | ForEach-Object title) @(4..13 | ForEach-Object { "n$_" })
Check 'aviso: at sempre cresce' @($items[0].at, $items[9].at, @($items | ForEach-Object at | Select-Object -Unique).Count) @(4000000000004, 4000000000013, 10)
$script:apiNoticeAt = [long]0; $script:apiNotices.Clear(); $script:shell.Clear()

# ----- 6. limpeza ao abrir e fechar -----
Reset-Fakes; Clear-Dirs
[void](New-Pedido 'limpa-0001' (Req 'ping') 0); [void](New-Pedido 'limpa-0002' 'x' 0 '.tmp')
$a1 = Join-Path $API_ANSWERS 'limpa-0001.json'; $a2 = Join-Path $API_ANSWERS 'limpa-0002.json'
[IO.File]::WriteAllText($a1, '{}'); [IO.File]::SetLastWriteTimeUtc($a1, [DateTime]::UtcNow.AddSeconds(-10))
[IO.File]::WriteAllText($a2, '{}'); [IO.File]::SetLastWriteTimeUtc($a2, [DateTime]::UtcNow.AddSeconds(-2))
Clear-ApiFolders
Check 'limpeza: pedidos todos saem; resposta de 10 s sai; a de 2 s fica (é de quem pediu agora)' @(@(Get-ChildItem -LiteralPath $API_REQUESTS -File).Count, (Test-Path $a1), (Test-Path $a2)) @(0, $false, $true)

# ----- 7. permissões da pasta -----
function Rule([string]$sid, [string]$rights, [string]$type = 'Allow') { New-Object Security.AccessControl.FileSystemAccessRule((New-Object Security.Principal.SecurityIdentifier $sid), $rights, 'ContainerInherit,ObjectInherit', 'None', $type) }
Check 'acl: só o usuário e os administradores = segura' (Get-ApiAclProblem @((Rule 'S-1-5-21-1-2-3-1001' 'FullControl'), (Rule 'S-1-5-18' 'FullControl'), (Rule 'S-1-5-32-544' 'FullControl'))) $null
Check 'acl: Todos com escrita = insegura' (Get-ApiAclProblem @((Rule 'S-1-1-0' 'Modify'))) 'escrita liberada para S-1-1-0'
Check 'acl: Usuários com escrita = insegura' (Get-ApiAclProblem @((Rule 'S-1-5-32-545' 'Write'))) 'escrita liberada para S-1-5-32-545'
Check 'acl: Usuários Autenticados com controle total = insegura' (Get-ApiAclProblem @((Rule 'S-1-5-11' 'FullControl'))) 'escrita liberada para S-1-5-11'
Check 'acl: criar arquivos (WriteData) para Todos = insegura' (Get-ApiAclProblem @((Rule 'S-1-1-0' 'CreateFiles'))) 'escrita liberada para S-1-1-0'
Check 'acl: apagar para Usuários = insegura' (Get-ApiAclProblem @((Rule 'S-1-5-32-545' 'Delete'))) 'escrita liberada para S-1-5-32-545'
Check 'acl: trocar permissões para Usuários = insegura' (Get-ApiAclProblem @((Rule 'S-1-5-32-545' 'ChangePermissions'))) 'escrita liberada para S-1-5-32-545'
Check 'acl: Todos só com leitura = segura' (Get-ApiAclProblem @((Rule 'S-1-1-0' 'ReadAndExecute'))) $null
Check 'acl: Usuários só com leitura e listagem = segura' (Get-ApiAclProblem @((Rule 'S-1-5-32-545' 'ListDirectory, ReadAttributes'))) $null
Check 'acl: regra "negar" para Todos não conta (mas também não desfaz um "permitir")' (Get-ApiAclProblem @((Rule 'S-1-1-0' 'Write' 'Deny'))) $null
Check 'acl: sem regras = segura' (Get-ApiAclProblem @()) $null
$aclBase = (New-Item -ItemType Directory -Force -Path (Join-Path $DATA 'acl-teste')).FullName
$baseline = Test-ApiFolders @($aclBase)
if ($baseline) { Write-Host "pulou o ACL de verdade: a pasta temporária desta máquina já nasce insegura ($baseline)" }
else {
    Check 'acl: pasta temporária comum = segura' $baseline $null
    $acl = [IO.Directory]::GetAccessControl($aclBase)
    $acl.AddAccessRule((Rule 'S-1-1-0' 'Modify'))
    [IO.Directory]::SetAccessControl($aclBase, $acl)
    Check 'acl: pasta de verdade com Todos escrevendo = insegura e diz o motivo' ([string](Test-ApiFolders @($aclBase)) -like '*S-1-1-0*') $true
    $acl = [IO.Directory]::GetAccessControl($aclBase)
    $acl.RemoveAccessRule((Rule 'S-1-1-0' 'Modify')) | Out-Null
    [IO.Directory]::SetAccessControl($aclBase, $acl)
    Check 'acl: tirando a regra, volta a ser segura' (Test-ApiFolders @($aclBase)) $null
}
Check 'acl: pasta que não existe = não deu para ler (não liga)' ([string](Test-ApiFolders @((Join-Path $DATA 'nao-existe'))) -like 'não deu para ler*') $true

# ----- 8. o vigia de verdade (Start-Api / Stop-Api com um Dispatcher) -----
Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'watchers.cs')))
$script:pumpFrame = $null
function Pump([int]$ms) {
    $script:pumpFrame = New-Object System.Windows.Threading.DispatcherFrame
    $script:pumpTimer = New-Object System.Windows.Threading.DispatcherTimer
    $script:pumpTimer.Interval = [TimeSpan]::FromMilliseconds($ms)
    $script:pumpTimer.Add_Tick({ $script:pumpTimer.Stop(); $script:pumpFrame.Continue = $false })
    $script:pumpTimer.Start()
    [System.Windows.Threading.Dispatcher]::PushFrame($script:pumpFrame)
}
$script:apiOn = $false
Remove-Item -LiteralPath $API_DIR -Recurse -Force
$win = [pscustomobject]@{ Dispatcher = [System.Windows.Threading.Dispatcher]::CurrentDispatcher }
Reset-Fakes
Check 'vigia: antes de ligar, a capacidade api é falsa' (Test-ApiAvailable) $false
Start-Api
Check 'vigia: Start-Api cria as pastas e liga' @((Test-Path $API_REQUESTS), (Test-Path $API_ANSWERS), (Test-ApiAvailable)) @($true, $true, $true)
Check 'vigia: log de partida' ($script:logLines -join '|') 'API: pronta (ligada)'
$tmp = Join-Path $API_REQUESTS 'vigia-0001.tmp'
[IO.File]::WriteAllText($tmp, (Req 'ping' $null 'vigia'))
[IO.File]::Move($tmp, (Join-Path $API_REQUESTS 'vigia-0001.json'))   # como o cliente faz: grava .tmp e renomeia
Pump 900
$a = Get-Answer 'vigia-0001'
Check 'vigia: o pedido renomeado é lido e respondido sozinho' @($a.ok, $a.resultado.versao, (Test-Path (Join-Path $API_REQUESTS 'vigia-0001.json'))) @($true, '9.9.9', $false)
$tmp2 = Join-Path $API_REQUESTS 'vigia-0002.tmp'
[IO.File]::WriteAllText($tmp2, (Req 'windows.lock' $null 'vigia'))
[IO.File]::Move($tmp2, (Join-Path $API_REQUESTS 'vigia-0002.json'))
Pump 900
Check 'vigia: outro pedido depois também' @((Get-Answer 'vigia-0002').ok, $script:ui.Count) @($true, 1)
# sobrou arquivo: a volta seguinte vem do timer de 250 ms, sem novo aviso do vigia
$script:notchSettings.api.ligada = $false
foreach ($i in 1..30) { [IO.File]::WriteAllText((Join-Path $API_REQUESTS ('rajada-{0:d4}.json' -f $i)), (Req 'ping')) }
Pump 1500
Check 'vigia: uma rajada de 30 arquivos é toda respondida (20 por volta + timer)' @(@(Get-ChildItem -LiteralPath $API_REQUESTS -File).Count, @(Get-ChildItem -LiteralPath $API_ANSWERS -Filter 'rajada*').Count) @(0, 30)
$script:notchSettings.api.ligada = $true
[IO.File]::WriteAllText((Join-Path $API_REQUESTS 'fecha-0001.json'), (Req 'ping'))
[IO.File]::WriteAllText((Join-Path $API_REQUESTS 'fecha-0002.tmp'), 'x')
Stop-Api
Check 'vigia: Stop-Api desliga e esvazia pedidos' @((Test-ApiAvailable), @(Get-ChildItem -LiteralPath $API_REQUESTS -File).Count) @($false, 0)
[IO.File]::WriteAllText((Join-Path $API_REQUESTS 'fora-0001.json'), (Req 'ping'))
Pump 500
Check 'vigia: depois de parar, pedido novo não é lido' @((Test-Path (Join-Path $API_REQUESTS 'fora-0001.json')), (Test-Path (Join-Path $API_ANSWERS 'fora-0001.json'))) @($true, $false)
[IO.File]::WriteAllText((Join-Path $API_REQUESTS 'sobra-0001.json'), (Req 'ping'))
Start-Api
Check 'vigia: ao abrir de novo, pedido de antes é descartado sem rodar' @((Test-Path (Join-Path $API_REQUESTS 'sobra-0001.json')), (Test-Path (Join-Path $API_REQUESTS 'fora-0001.json'))) @($false, $false)
Stop-Api

# pasta insegura: a API não liga
Remove-Item -LiteralPath $API_DIR -Recurse -Force
[void][IO.Directory]::CreateDirectory($API_REQUESTS)
if (-not $baseline) {
    $acl = [IO.Directory]::GetAccessControl($API_REQUESTS)
    $acl.AddAccessRule((Rule 'S-1-5-11' 'Modify'))
    [IO.Directory]::SetAccessControl($API_REQUESTS, $acl)
    $script:logLines.Clear()
    Start-Api
    Check 'vigia: pasta com escrita para Usuários Autenticados = API não liga' (Test-ApiAvailable) $false
    Check 'vigia: o log diz por quê' ([string]($script:logLines -join '|') -match 'API: desligada, a pasta não é segura \(.*S-1-5-11') $true
    [IO.File]::WriteAllText((Join-Path $API_REQUESTS 'insegur-01.json'), (Req 'ping'))
    Pump 500
    Check 'vigia: e ninguém lê os pedidos dela' (Test-Path (Join-Path $API_REQUESTS 'insegur-01.json')) $true
}
$script:apiOn = $false

# ----- 9. o cliente notch-acao.ps1 -----
$PS51 = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
$CLIENT_DATA = (New-Item -ItemType Directory -Force -Path (Join-Path $DATA 'cliente')).FullName
function Invoke-Client([string[]]$ClientArgs, [string]$Script = $CLIENT) {
    $psi = New-Object Diagnostics.ProcessStartInfo
    $psi.FileName = $PS51
    $psi.Arguments = '-NoProfile -ExecutionPolicy Bypass -File "' + $Script + '" ' + ($ClientArgs -join ' ')
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
    $psi.EnvironmentVariables['NOTCH_DATA_DIR'] = $CLIENT_DATA
    $psi.EnvironmentVariables.Remove('PSModulePath')
    if ($script:beat) { [IO.File]::SetLastWriteTimeUtc($heartbeat, [DateTime]::UtcNow) }   # o notch de mentira "bate" a cada chamada
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $p = [Diagnostics.Process]::Start($psi)
    $out = $p.StandardOutput.ReadToEnd().Trim(); $err = $p.StandardError.ReadToEnd().Trim()
    $p.WaitForExit()
    [pscustomobject]@{ Code = $p.ExitCode; Out = $out; Err = $err; Seconds = $sw.Elapsed.TotalSeconds }
}
$heartbeat = Join-Path $CLIENT_DATA 'notch2.vivo'
$cli = Invoke-Client @('-Acao', 'ping', '-Esperar', '1')
Check 'cliente: sem batimento do notch = código 2 na hora' @($cli.Code, $cli.Out, ($cli.Seconds -lt 2.5)) @(2, 'o notch não respondeu', $true)
[IO.File]::WriteAllText($heartbeat, [DateTime]::Now.ToString('o'))
[IO.File]::SetLastWriteTimeUtc($heartbeat, [DateTime]::UtcNow.AddSeconds(-20))
$cli = Invoke-Client @('-Acao', 'ping', '-Esperar', '1')
Check 'cliente: batimento com 20 s = código 2' $cli.Code 2
[IO.File]::SetLastWriteTimeUtc($heartbeat, [DateTime]::UtcNow)
$cli = Invoke-Client @('-Acao', 'ping', '-Esperar', '1')
Check 'cliente: batimento fresco mas sem a pasta api\pedidos (API não pronta) = código 2' $cli.Code 2
[void][IO.Directory]::CreateDirectory((Join-Path $CLIENT_DATA 'api\pedidos')); [void][IO.Directory]::CreateDirectory((Join-Path $CLIENT_DATA 'api\respostas'))
$cli = Invoke-Client @('-Acao', 'ping', '-Esperar', '1')
Check 'cliente: ninguém atende = código 2 depois de ~1 s, sem deixar o pedido' @($cli.Code, $cli.Out, ($cli.Seconds -ge 0.9), @(Get-ChildItem -LiteralPath (Join-Path $CLIENT_DATA 'api\pedidos') -File).Count) @(2, 'o notch não respondeu', $true, 0)
$cli = Invoke-Client @()
Check 'cliente: sem -Acao = código 1' @($cli.Code, $cli.Out) @(1, 'falta -Acao')
$cli = Invoke-Client @('"Build terminou"') $NOTICE_CLIENT
Check 'aviso (cliente): ninguém atende = código 0, motivo no stderr, em ~2 s e sem deixar o pedido' @($cli.Code, $cli.Out, $cli.Err, ($cli.Seconds -ge 1.9), @(Get-ChildItem -LiteralPath (Join-Path $CLIENT_DATA 'api\pedidos') -File).Count) @(0, '', 'notch-aviso: notch fechado ou sem resposta', $true, 0)
$cli = Invoke-Client @('"Build terminou"', '-Estrito') $NOTICE_CLIENT
Check 'aviso (cliente): ninguém atende com -Estrito = código 2' $cli.Code 2
$cli = Invoke-Client @('-Estrito') $NOTICE_CLIENT
Check 'aviso (cliente): sem título com -Estrito = código 1' @($cli.Code, $cli.Err) @(1, 'notch-aviso: falta dizer o que avisar')
$cli = Invoke-Client @() $NOTICE_CLIENT
Check 'aviso (cliente): sem título = código 0 (não quebra o build)' $cli.Code 0

# com o api.ps1 de verdade noutro processo (sem janela): ping, ação boa e recusas
$responder = Start-Job -FilePath (Join-Path $PSScriptRoot 'fakes\api-respondedor.ps1') -ArgumentList $HOST_DIR, $CLIENT_DATA, 60
Start-Sleep -Milliseconds 1500
$script:beat = $true
$cli = Invoke-Client @('-Acao', 'ping', '-Origem', 'teste-cli')
Check 'cliente: ping com resposta = código 0 e a versão' @($cli.Code, $cli.Out) @(0, 'ok 9.9.9')
Check 'cliente: apagou a resposta depois de ler' @(Get-ChildItem -LiteralPath (Join-Path $CLIENT_DATA 'api\respostas') -File).Count 0
$cli = Invoke-Client @('-Acao', 'windows.lock', '-Origem', 'kde')
Check 'cliente: ação boa = código 0' @($cli.Code, $cli.Out) @(0, 'ok')
$cli = Invoke-Client @('-Acao', 'notch.open', '-Valor', 'tray')
Check 'cliente: notch.open com valor = código 0' $cli.Code 0
$cli = Invoke-Client @('-Acao', 'notch.open', '-Valor', 'config')
Check 'cliente: valor fora da lista = código 1 e o motivo' @($cli.Code, $cli.Out) @(1, 'valor')
$cli = Invoke-Client @('-Acao', 'apagar.tudo')
Check 'cliente: ação fora da lista = código 1 e o motivo' @($cli.Code, $cli.Out) @(1, 'acao')
$cli = Invoke-Client @('-Acao', 'ping', '-Origem', '"Meu Atalho"')
Check 'cliente: origem fora do padrão vira "script" e o ping segue' $cli.Code 0
$cli = Invoke-Client @('"Merge & \"fim\" %PATH% ação"', "`"$('x' * 200)`"", '-Tipo', 'ok', '-Origem', 'git') $NOTICE_CLIENT
Check 'aviso (cliente): com resposta = código 0, sem nada na tela' @($cli.Code, $cli.Out, $cli.Err) @(0, '', '')
$cli = Invoke-Client @("`"$('a' * 59)$([char]::ConvertFromUtf32(0x1F600))`"", '-Tipo', 'nada', '-Origem', '"Meu Script"', '-Estrito') $NOTICE_CLIENT
Check 'aviso (cliente): título comprido com emoji no corte e -Estrito = 0' @($cli.Code, $cli.Err) @(0, '')
Check 'aviso (cliente): apagou as respostas' @(Get-ChildItem -LiteralPath (Join-Path $CLIENT_DATA 'api\respostas') -File).Count 0
$sent = @(Get-Content -LiteralPath (Join-Path $CLIENT_DATA 'mensagens.log') -Encoding UTF8 | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object type -eq 'scriptNotice')
$first = $sent[0].items[0]; $second = $sent[1].items[1]
Check 'aviso (cliente): &, aspas, % e acento chegam literais; o texto é cortado em 160' @($first.title, $first.text.Length, $first.kind, $first.origin) @('Merge & "fim" %PATH% ação', 160, 'ok', 'git')
Check 'aviso (cliente): o corte não parte o emoji; tipo e origem fora do padrão viram info e script' @($second.title, $second.kind, $second.origin) @(('a' * 59), 'info', 'script')
$msgs = if (Test-Path (Join-Path $CLIENT_DATA 'mensagens.log')) { @(Get-Content -LiteralPath (Join-Path $CLIENT_DATA 'mensagens.log') -Encoding UTF8) } else { @() }
Check 'cliente: o host recebeu só as duas ações boas' @($msgs | Where-Object { $_ -notmatch 'scriptNotice' } | ForEach-Object { $m = $_ | ConvertFrom-Json; "$($m.type)/$(if ($m.target) { $m.target } else { $m.part })" }) @('launch/lock', 'shellOpen/tray')
$rlog = if (Test-Path (Join-Path $CLIENT_DATA 'respondedor.log')) { @(Get-Content -LiteralPath (Join-Path $CLIENT_DATA 'respondedor.log') -Encoding UTF8) } else { @() }
Check 'cliente: log do host leva a origem do cliente' ($rlog -contains 'API: ping (teste-cli) ok') $true
[IO.File]::WriteAllText((Join-Path $CLIENT_DATA 'respondedor.parar'), '')
[void](Wait-Job $responder -Timeout 10)
if ($responder.State -eq 'Failed') { Write-Host "respondedor falhou: $($responder.ChildJobs[0].JobStateInfo.Reason.Message)" }
Remove-Job $responder -Force -ErrorAction SilentlyContinue

# ----- 10. configuração (api pt <-> UI en, em settings-extra.ps1) -----
. (Join-Path $HOST_DIR 'settings-extra.ps1')
Check 'config: padrão desligada' (ConvertTo-ApiSettings $null).ligada $false
Check 'config: chave ausente = desligada' (ConvertTo-ApiSettings @{}).ligada $false
Check 'config: lixo vira padrão' @((ConvertTo-ApiSettings @{ ligada = 'sim' }).ligada, (ConvertTo-ApiSettings @{ ligada = 1 }).ligada, (ConvertTo-ApiSettings 'x').ligada) @($false, $false, $false)
Check 'config: ligada' (ConvertTo-ApiSettings @{ ligada = $true }).ligada $true
Check 'config: só a chave ligada sai (o resto é descartado)' (@((ConvertTo-ApiSettings @{ ligada = $true; extra = 1 }).Keys) -join ',') 'ligada'
Check 'config: UI -> pt' (ConvertFrom-UiApi ([pscustomobject]@{ api = [pscustomobject]@{ enabled = $true } })).ligada $true
Check 'config: UI sem api -> desligada' (ConvertFrom-UiApi ([pscustomobject]@{})).ligada $false
Check 'config: UI com lixo -> desligada' (ConvertFrom-UiApi ([pscustomobject]@{ api = [pscustomobject]@{ enabled = 'true' } })).ligada $false
Check 'config: pt -> UI' @((ConvertTo-UiApi @{ ligada = $true }).enabled, (ConvertTo-UiApi $null).enabled) @($true, $false)

# ----- fim -----
try { Remove-Item -LiteralPath $DATA -Recurse -Force -ErrorAction Stop } catch { Write-Host "(não consegui apagar $DATA)" }
if ($script:failures) { Write-Host "`n$($script:failures) falha(s)"; exit 1 }
Write-Host "`ntudo certo"
