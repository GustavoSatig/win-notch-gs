# Teste do screen-share.ps1 (Celular › Ver a tela do PC, lado do host) e das ações screen.* da API local (api.ps1).
# Relógio, contagem de telas e anti-cheat são falsos; sem capturador, sem janela e sem rede; tudo numa pasta temporária ($DATA).
# Cobre: recusas (ajuste desligado, interface não pronta, Modo Jogo, tela cheia, anti-cheat, tela inexistente, limite de 6 sessões em 10 min),
# o tela.ativa inteiro (e só ele na pasta), switch que mantém o prazo, parar por todos os motivos (prazo, jogo, tela cheia, anti-cheat a cada 5 s,
# ajuste desligado, arquivo apagado por fora, Parar no notch, celular, fechar o notch), a mensagem screenShare, o log sem dado nenhum
# e as ações screen.start/switch/stop pela API (pedido por arquivo, valor, Modo Jogo, resposta com o resultado).
# Controle (mouse e teclado): ajuste próprio desligado por padrão e só com o "ver a tela" ligado, sessão sempre começa só vendo, screen.control liga e
# desliga regravando o tela.ativa (controle true/false) sem mudar sessão nem prazo, recusa com Modo Jogo, tela cheia e anti-cheat, corte no meio
# (ajuste, jogo, tela cheia, anti-cheat, arquivo apagado) e a mensagem screenShare com control.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\tela.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
Add-Type -AssemblyName WindowsBase

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
$DATA = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ('notch-tela-host-' + [guid]::NewGuid().ToString('N').Substring(0, 8)))).FullName
$VERSION = '9.9.9'
$HAS_AVELL = $false
$ANTICHEATS = 'faceitclient', 'faceitservice', 'GCAC'
$win = $null
$script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false
$script:notchSettings = @{ api = @{ ligada = $true }; celular = @{ ligado = $true; verTela = $true; controlarTela = $false } }
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:ui = New-Object System.Collections.Generic.List[string]        # JSON que foi para o Send-ToUi
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg) }
function Send-ToUi($obj) { $script:ui.Add(($obj | ConvertTo-Json -Compress)) }
function Invoke-UiMessage($json) { }
function Test-ModuleBlocked([string]$type) { $false }
function Test-ModuleOn([string]$key) { $true }
function Test-Capability([string]$name) { $true }
function Test-Running($proc) { $false }
$script:clockNow = [DateTime]::new(2026, 12, 12, 12, 0, 0, [DateTimeKind]::Utc)    # relógio falso
$script:mono = 1000.0                                                              # tempo monotônico falso (s)
$script:screens = 2                                                                # telas "ligadas"
$script:anticheat = $false
$script:anticheatCalls = 0
. (Join-Path $HOST_DIR 'screen-share.ps1')
. (Join-Path $HOST_DIR 'api.ps1')
$script:SCREEN_CLOCK = { $script:clockNow }
$script:SCREEN_MONO = { $script:mono }
$script:SCREEN_MONITORS = { $script:screens }
$script:SCREEN_ANTICHEAT = { $script:anticheatCalls++; $script:anticheat }
# leituras do estado do PC (state.get): falsas
function Read-ApiMute { $false }
function Read-ApiMicMute { $false }
function Read-ApiSystem { @{ cpu = 1; ram = 2; bateria = $null } }
function Read-ApiVolume { 10 }
function Read-ApiPowerMode { 'balanced' }
function Read-ApiAvellMode { $null }
function Get-RemotePowerPending { $null }   # remote.ps1 (energia pedida pelo celular): não carregado aqui
[void][IO.Directory]::CreateDirectory($API_REQUESTS); [void][IO.Directory]::CreateDirectory($API_ANSWERS)
$script:apiOn = $true

function Advance([double]$seconds) { $script:clockNow = $script:clockNow.AddSeconds($seconds); $script:mono += $seconds }
function Reset-Tela {
    Stop-ScreenShare 'teste'
    $script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false; $script:anticheat = $false; $script:screens = 2
    $script:notchSettings.celular.verTela = $true; $script:notchSettings.celular.controlarTela = $false; $script:notchSettings.celular.Remove("minutosTela"); $script:notchSettings.api.ligada = $true
    $script:screenStamps.Clear(); $script:screenSent = ''; $script:screenCount = @{ n = 1; at = -1000.0 }
    $script:ui.Clear(); $script:logLines.Clear(); $script:anticheatCalls = 0
    $script:apiStamps.Clear()
}
function Read-Auth { if ([IO.File]::Exists($SCREEN_FILE)) { [IO.File]::ReadAllText($SCREEN_FILE, [Text.Encoding]::UTF8) | ConvertFrom-Json } }
# Campo de texto do tela.ativa como está no arquivo (o ConvertFrom-Json do PowerShell 5.1 pode virar data)
function Get-AuthText([string]$name) { $m = [regex]::Match([IO.File]::ReadAllText($SCREEN_FILE, [Text.Encoding]::UTF8), '"' + $name + '":"([^"]*)"'); $m.Groups[1].Value }
function ConvertTo-Utc([string]$iso) { [DateTime]::Parse($iso, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal) }
function Get-CelularFiles { @([IO.Directory]::GetFiles($SCREEN_DIR) | ForEach-Object { [IO.Path]::GetFileName($_) }) }
function Last-Ui { $m = @($script:ui | Where-Object { $_ -like '*screenShare*' }); if ($m.Count) { $m[$m.Count - 1] | ConvertFrom-Json } }

# ----- 1. ao carregar: nada de tela.ativa esquecido -----
Check 'carregou sem tela.ativa' ([IO.File]::Exists($SCREEN_FILE)) $false
Check 'sem sessão: Test-ScreenShareOn falso' (Test-ScreenShareOn) $false

# ----- 2. recusas -----
function Refusal($r) { "$($r.ok)|$($r.erro)" }
Reset-Tela
$script:notchSettings.celular.verTela = $false
Check 'ajuste desligado = modulo' (Refusal (Start-ScreenShare 0)) 'False|modulo'
$script:notchSettings.celular.verTela = $true
$script:notchSettings.celular.Remove('verTela')
Check 'sem a chave verTela (padrão) = modulo' (Refusal (Start-ScreenShare 0)) 'False|modulo'
$script:notchSettings.celular.verTela = $true
$script:uiReady = $false
Check 'interface não pronta = falhou' (Refusal (Start-ScreenShare 0)) 'False|falhou'
$script:uiReady = $true
$script:gameOn = $true
Check 'Modo Jogo = jogo' (Refusal (Start-ScreenShare 0)) 'False|jogo'
$script:gameOn = $false; $script:fullscreen = $true
Check 'tela cheia = jogo' (Refusal (Start-ScreenShare 0)) 'False|jogo'
$script:fullscreen = $false; $script:anticheat = $true
Check 'anti-cheat rodando = jogo' (Refusal (Start-ScreenShare 0)) 'False|jogo'
$script:anticheat = $false
Check 'tela que não existe (2 de 2) = falhou' (Refusal (Start-ScreenShare 2)) 'False|falhou'
Check 'tela negativa = falhou' (Refusal (Start-ScreenShare -1)) 'False|falhou'
Check 'recusas não deixam arquivo nem sessão' @((Test-Path $SCREEN_FILE), (Test-ScreenShareOn), $script:screenStamps.Count) @($false, $false, 0)
Check 'recusas não mandam nada à interface' $script:ui.Count 0

# ----- 3. sessão aberta -----
Reset-Tela
$r = Start-ScreenShare 1
Check 'start devolve ok e o resultado' @($r.ok, $r.erro, $r.resultado.tela, $r.resultado.telas, $r.resultado.sessao.Length) @($true, $null, 1, 2, 16)
$auth = Read-Auth
$authInicio = Get-AuthText 'inicio'; $authAte = Get-AuthText 'ate'; $authSessao = Get-AuthText 'sessao'
Check 'tela.ativa: v, sessão (16 hex), tela' @($auth.v, ($authSessao -cmatch '^[0-9a-f]{16}$'), $auth.tela, ($authSessao -ceq $r.resultado.sessao)) @(1, $true, 1, $true)
$inicio = ConvertTo-Utc $authInicio
$ate = ConvertTo-Utc $authAte
Check 'tela.ativa: início agora e fim 5 min depois' @(($inicio -eq $script:clockNow), ($ate - $inicio).TotalSeconds) @($true, 300)
Check 'resultado.ate é o mesmo do arquivo' ($r.resultado.ate -ceq $authAte) $true
Check 'a pasta celular tem só o tela.ativa (sem .tmp, sem imagem)' (Get-CelularFiles) @('tela.ativa')
Check 'sessão aberta' (Test-ScreenShareOn) $true
$msgUi = Last-Ui
Check 'interface recebe screenShare on com prazo e tela' @($msgUi.type, $msgUi.on, $msgUi.until, $msgUi.screen) @('screenShare', $true, ([DateTimeOffset][DateTime]$ate.ToUniversalTime()).ToUnixTimeMilliseconds(), 1)
Check 'log: sessão aberta, sem mais nada' ($script:logLines -join '|') 'Tela: sessão aberta (celular)'
$firstId = $r.resultado.sessao

# switch
Advance 100
$sw = Switch-ScreenShare 0
$auth2 = Read-Auth
Check 'switch: ok, mesma sessão, outra tela, mesmo prazo' @($sw.ok, ((Get-AuthText 'sessao') -ceq $firstId), $auth2.tela, ((Get-AuthText 'ate') -ceq $authAte), ((Get-AuthText 'inicio') -ceq $authInicio)) @($true, $true, 0, $true, $true)
Check 'switch: resultado com a tela nova e o mesmo prazo' @($sw.resultado.tela, ($sw.resultado.ate -ceq $authAte)) @(0, $true)
Check 'switch: só o tela.ativa na pasta' (Get-CelularFiles) @('tela.ativa')
Check 'switch para tela que não existe = falhou (e o arquivo fica como estava)' @((Refusal (Switch-ScreenShare 5)), (Read-Auth).tela) @('False|falhou', 0)
Check 'switch: a interface é avisada da tela nova' (Last-Ui).screen 0
$n = $script:ui.Count
Update-ScreenShare
Check 'uma volta sem mudança não manda mensagem repetida' $script:ui.Count $n

# ----- 4. parar -----
Stop-ScreenShare 'celular'
Check 'parar: arquivo apagado, sem sessão' @((Test-Path $SCREEN_FILE), (Test-ScreenShareOn)) @($false, $false)
Check 'parar: a interface recebe on false' (Last-Ui).on $false
Check 'parar: log com o motivo' $script:logLines[$script:logLines.Count - 1] 'Tela: encerrada (celular)'
$before = $script:logLines.Count
Stop-ScreenShare 'celular'
Check 'parar sem sessão não loga de novo' $script:logLines.Count $before
Check 'switch sem sessão = falhou' (Refusal (Switch-ScreenShare 0)) 'False|falhou'

# ----- 5. motivos de parar na volta do timer -----
function Start-And-Check([string]$name, [scriptblock]$trigger, [string]$reason, [double]$advance = 1) {
    Reset-Tela
    $r = Start-ScreenShare 0
    $null = $r
    & $trigger
    Advance $advance
    Update-ScreenShare
    Check "$name`: sessão encerrada e arquivo apagado" @((Test-ScreenShareOn), (Test-Path $SCREEN_FILE)) @($false, $false)
    Check "$name`: motivo no log" $script:logLines[$script:logLines.Count - 1] "Tela: encerrada ($reason)"
    Check "$name`: interface recebe on false" (Last-Ui).on $false
}
Reset-Tela
[void](Start-ScreenShare 0)
Advance 299; Update-ScreenShare
Check 'aos 299 s ainda vê' (Test-ScreenShareOn) $true
Advance 1; Update-ScreenShare
Check 'aos 300 s encerra (prazo)' @((Test-ScreenShareOn), (Test-Path $SCREEN_FILE), $script:logLines[$script:logLines.Count - 1]) @($false, $false, 'Tela: encerrada (prazo)')
Start-And-Check 'Modo Jogo' { $script:gameOn = $true } 'jogo'
Start-And-Check 'tela cheia' { $script:fullscreen = $true } 'jogo'
Start-And-Check 'ajuste desligado' { $script:notchSettings.celular.verTela = $false } 'ajuste'
Start-And-Check 'tela.ativa apagado por fora' { Remove-Item -LiteralPath $SCREEN_FILE -Force } 'arquivo'
# anti-cheat: conferido a cada 5 s
Reset-Tela
[void](Start-ScreenShare 0)
$calls = $script:anticheatCalls
Advance 1; Update-ScreenShare; Advance 1; Update-ScreenShare; Advance 1; Update-ScreenShare
Check 'anti-cheat não é conferido a cada volta (1 s)' ($script:anticheatCalls -eq $calls) $true
$script:anticheat = $true
Advance 1; Update-ScreenShare
Check 'antes dos 5 s ainda não viu o anti-cheat' (Test-ScreenShareOn) $true
Advance 1; Update-ScreenShare
Check 'aos 5 s vê o anti-cheat e encerra' @((Test-ScreenShareOn), (Test-Path $SCREEN_FILE), $script:logLines[$script:logLines.Count - 1]) @($false, $false, 'Tela: encerrada (anticheat)')
# Parar no notch
Reset-Tela
[void](Start-ScreenShare 0)
Invoke-ScreenShareAction ([pscustomobject]@{ type = 'screenShareStop' })
Check 'Parar no notch: encerra e apaga' @((Test-ScreenShareOn), (Test-Path $SCREEN_FILE), $script:logLines[$script:logLines.Count - 1]) @($false, $false, 'Tela: encerrada (notch)')
Invoke-ScreenShareAction ([pscustomobject]@{ type = 'phoneWatch' })
Check 'outra mensagem não encerra nada' (Test-ScreenShareOn) $false

# ----- 6. limite de sessões e nova sessão -----
Reset-Tela
$ids = @()
foreach ($i in 1..6) { $r = Start-ScreenShare 0; $ids += $r.resultado.sessao; Advance 10 }
Check '6 sessões em 10 min passam' @($ids.Count, ($ids | Select-Object -Unique).Count) @(6, 6)
Check 'cada sessão nova é uma sessão nova (id novo no arquivo)' (Get-AuthText 'sessao') $ids[5]
Check 'a 7ª em 10 min = limite' (Refusal (Start-ScreenShare 0)) 'False|limite'
Check 'a recusa por limite não apaga a sessão aberta' @((Test-ScreenShareOn), ((Get-AuthText 'sessao') -ceq $ids[5])) @($true, $true)
Advance 600
$r = Start-ScreenShare 0
Check 'passada a janela de 10 min, abre de novo' $r.ok $true

# ----- 7. fechar o notch e interface caída -----
Reset-Tela
[void](Start-ScreenShare 0)
Stop-ScreenShare 'fechando'
Check 'fechar o notch: arquivo apagado' @((Test-Path $SCREEN_FILE), (Test-ScreenShareOn)) @($false, $false)
Reset-Tela
[void](Start-ScreenShare 0)
Stop-ScreenShare 'interface'
Check 'interface caída: arquivo apagado' (Test-Path $SCREEN_FILE) $false

# ----- 8. contagem de telas -----
Reset-Tela
$script:screens = 9
Check 'contagem de telas limitada a 4' (Get-ScreenCount) 4
$script:screens = 0
Advance 11
Check 'contagem nunca abaixo de 1' (Get-ScreenCount) 1
$script:screens = 3
Advance 1
Check 'contagem vale 10 s (não relê a cada pedido)' (Get-ScreenCount) 1
Advance 10
Check 'depois de 10 s relê' (Get-ScreenCount) 3
$script:SCREEN_MONITORS = { throw 'sem monitores' }
Advance 11
Check 'leitura que falha = 1 tela' (Get-ScreenCount) 1
$script:SCREEN_MONITORS = { $script:screens }

# ----- 9. API local: screen.start / screen.switch / screen.stop -----
function Clear-Dirs { foreach ($d in $API_REQUESTS, $API_ANSWERS) { Get-ChildItem -LiteralPath $d -File | Remove-Item -Force } }
function Req([string]$acao, $valor = $null, [string]$origem = 'celular') { (@{ formato = 1; acao = $acao; valor = $valor; origem = $origem } | ConvertTo-Json -Compress) }
function Get-Answer([string]$id) { $f = Join-Path $API_ANSWERS "$id.json"; if ([IO.File]::Exists($f)) { [IO.File]::ReadAllText($f, [Text.Encoding]::UTF8) | ConvertFrom-Json } }
function Request-Pass([string]$id, [string]$text) {
    [IO.File]::WriteAllText((Join-Path $API_REQUESTS "$id.json"), $text, (New-Object Text.UTF8Encoding $false))
    Invoke-ApiPass
    Get-Answer $id
}
Reset-Tela; Clear-Dirs
$a = Request-Pass 'tela-api-01' (Req 'screen.start' 0)
Check 'API screen.start: ok com sessao, ate, telas e tela' @($a.ok, $a.erro, ([string]$a.resultado.sessao).Length, (([string]$a.resultado.ate).Length -gt 10), $a.resultado.telas, $a.resultado.tela) @($true, '', 16, $true, 2, 0)
Check 'API screen.start: o tela.ativa existe e bate com a resposta' ((Get-AuthText 'sessao') -ceq [string]$a.resultado.sessao) $true
Check 'API screen.start: log com ação e origem, sem a sessão' ($script:logLines | Where-Object { $_ -like 'API:*' }) 'API: screen.start=0 (celular) ok'
$a = Request-Pass 'tela-api-02' (Req 'screen.switch' 1)
Check 'API screen.switch: ok e a tela nova' @($a.ok, $a.resultado.tela) @($true, 1)
$a = Request-Pass 'tela-api-03' (Req 'screen.switch' 7)
Check 'API screen.switch com valor fora de 0 a 3 = valor' @($a.ok, $a.erro) @($false, 'valor')
$a = Request-Pass 'tela-api-04' (Req 'screen.switch' 3)
Check 'API screen.switch para tela que não existe = falhou' @($a.ok, $a.erro) @($false, 'falhou')
$a = Request-Pass 'tela-api-05' (Req 'screen.start' 'a')
Check 'API screen.start com texto = valor' @($a.ok, $a.erro) @($false, 'valor')
$a = Request-Pass 'tela-api-06' (Req 'screen.start')
Check 'API screen.start sem valor = valor (a ponte sempre manda a tela)' @($a.ok, $a.erro) @($false, 'valor')
$a = Request-Pass 'tela-api-07' (Req 'screen.stop')
Check 'API screen.stop: ok e para' @($a.ok, (Test-ScreenShareOn), (Test-Path $SCREEN_FILE)) @($true, $false, $false)
$a = Request-Pass 'tela-api-08' (Req 'screen.stop' 1)
Check 'API screen.stop com valor = valor' @($a.ok, $a.erro) @($false, 'valor')

# recusas pela API
Reset-Tela; Clear-Dirs
$script:notchSettings.celular.verTela = $false
$a = Request-Pass 'tela-api-10' (Req 'screen.start' 0)
Check 'API: ajuste desligado = modulo' @($a.ok, $a.erro) @($false, 'modulo')
Check 'API: e o log diz que foi recusado' ($script:logLines | Where-Object { $_ -like 'API:*' }) 'API: screen.start=0 (celular) recusado modulo'
$script:notchSettings.celular.verTela = $true
$script:gameOn = $true
$a = Request-Pass 'tela-api-11' (Req 'screen.start' 0)
Check 'API: Modo Jogo = jogo (filtro da própria API)' @($a.ok, $a.erro) @($false, 'jogo')
$script:gameOn = $false; $script:fullscreen = $true
$a = Request-Pass 'tela-api-12' (Req 'screen.start' 0)
Check 'API: tela cheia = jogo' @($a.ok, $a.erro) @($false, 'jogo')
$script:fullscreen = $false; $script:anticheat = $true
$a = Request-Pass 'tela-api-13' (Req 'screen.start' 0)
Check 'API: anti-cheat = jogo' @($a.ok, $a.erro) @($false, 'jogo')
$script:anticheat = $false
[void](Start-ScreenShare 0)
$script:gameOn = $true
$a = Request-Pass 'tela-api-14' (Req 'screen.stop')
Check 'API: screen.stop passa no Modo Jogo' @($a.ok, (Test-ScreenShareOn)) @($true, $false)
$script:gameOn = $false
$script:notchSettings.api.ligada = $false
$a = Request-Pass 'tela-api-15' (Req 'screen.start' 0)
Check 'API desligada = desligada (nada de sessão)' @($a.erro, (Test-ScreenShareOn)) @('desligada', $false)
$script:notchSettings.api.ligada = $true
# o limitador da API (10 em 10 s) vale para as ações da tela
Reset-Tela; Clear-Dirs
$erros = @(); foreach ($i in 1..12) { $a = Request-Pass ("tela-api-2{0:d2}" -f $i) (Req 'screen.switch' 0); $erros += [string]$a.erro }
Check 'API: o limitador de 10 pedidos em 10 s também vale (sem sessão: 10 falhou e 2 limite)' (($erros | Group-Object | Sort-Object Name | ForEach-Object { "$($_.Name)=$($_.Count)" }) -join ',') 'falhou=10,limite=2'

# state.get
Reset-Tela; Clear-Dirs
$a = Request-Pass 'tela-api-30' (Req 'state.get')
Check 'state.get: telas e verTela' @($a.resultado.telas, $a.resultado.verTela) @(2, $true)
$script:notchSettings.celular.verTela = $false
Advance 11
$a = Request-Pass 'tela-api-31' (Req 'state.get')
Check 'state.get com o ajuste desligado: verTela falso' $a.resultado.verTela $false

# ----- 9b. controle (mouse e teclado) -----
Reset-Tela; Clear-Dirs
Check 'controle: ajuste desligado por padrão' (Test-ScreenControlEnabled) $false
$r = Start-ScreenShare 0
Check 'sessão começa só vendo: controle falso no arquivo, no resultado e no estado' @((Read-Auth).controle, $r.resultado.controle, (Test-ScreenControlOn)) @($false, $false, $false)
Check 'a interface recebe control falso' (Last-Ui).control $false
Check 'ligar com o ajuste desligado = controle (e o arquivo fica como estava)' @((Refusal (Set-ScreenControl $true)), (Read-Auth).controle) @('False|controle', $false)
$script:notchSettings.celular.Remove('controlarTela')
Check 'sem a chave controlarTela (padrão) = controle' (Refusal (Set-ScreenControl $true)) 'False|controle'
$script:notchSettings.celular.controlarTela = $true
$script:notchSettings.celular.verTela = $false
Check 'controlarTela sem verTela não vale' (Test-ScreenControlEnabled) $false
$script:notchSettings.celular.verTela = $true
Check 'com os dois ajustes, vale' (Test-ScreenControlEnabled) $true
$idBefore = Get-AuthText 'sessao'; $ateBefore = Get-AuthText 'ate'; $inicioBefore = Get-AuthText 'inicio'
$script:ui.Clear(); $script:logLines.Clear()
$c = Set-ScreenControl $true
Check 'ligar: ok, controle true e a mesma sessão, o mesmo prazo' @($c.ok, $c.resultado.controle, ((Get-AuthText 'sessao') -ceq $idBefore), ((Get-AuthText 'ate') -ceq $ateBefore), ((Get-AuthText 'inicio') -ceq $inicioBefore), $c.resultado.ate.Equals($ateBefore)) @($true, $true, $true, $true, $true, $true)
Check 'ligar: tela.ativa com controle true' @((Read-Auth).controle, (Read-Auth).v, (Read-Auth).tela) @($true, 1, 0)
Check 'ligar: o estado diz controlada' (Test-ScreenControlOn) $true
Check 'ligar: a interface recebe control true' @((Last-Ui).on, (Last-Ui).control) @($true, $true)
Check 'ligar: log só diz que ligou' ($script:logLines -join '|') 'Tela: controle ligado'
Check 'ligar: só o tela.ativa na pasta' (Get-CelularFiles) @('tela.ativa')
$script:logLines.Clear()
[void](Set-ScreenControl $true)
Check 'ligar de novo não loga de novo' $script:logLines.Count 0
$sw = Switch-ScreenShare 1
Check 'switch mantém o controle (arquivo e resultado)' @($sw.resultado.controle, (Read-Auth).controle, (Read-Auth).tela, ((Get-AuthText 'ate') -ceq $ateBefore)) @($true, $true, 1, $true)
$script:logLines.Clear()
$c = Set-ScreenControl $false
Check 'desligar: ok, controle false, sessão e prazo iguais' @($c.ok, $c.resultado.controle, (Read-Auth).controle, ((Get-AuthText 'sessao') -ceq $idBefore), ((Get-AuthText 'ate') -ceq $ateBefore), (Test-ScreenShareOn)) @($true, $false, $false, $true, $true, $true)
Check 'desligar: log com o motivo' ($script:logLines -join '|') 'Tela: controle desligado (celular)'
Check 'desligar: a interface recebe control falso' (Last-Ui).control $false
# recusas ao ligar: Modo Jogo, tela cheia e anti-cheat (o controle nunca liga nem de relance)
foreach ($case in @(@('Modo Jogo', { $script:gameOn = $true }, { $script:gameOn = $false }), @('tela cheia', { $script:fullscreen = $true }, { $script:fullscreen = $false }), @('anti-cheat', { $script:anticheat = $true }, { $script:anticheat = $false }))) {
    & $case[1]
    Check "ligar com $($case[0]) = jogo (arquivo fica sem controle)" @((Refusal (Set-ScreenControl $true)), (Read-Auth).controle, (Test-ScreenControlOn)) @('False|jogo', $false, $false)
    & $case[2]
}
Stop-ScreenShare 'celular'
Check 'sem sessão: ligar = falhou e desligar também' @((Refusal (Set-ScreenControl $true)), (Refusal (Set-ScreenControl $false))) @('False|falhou', 'False|falhou')
Check 'sem sessão não sobra tela.ativa' (Test-Path $SCREEN_FILE) $false
# cortes no meio da sessão controlada
function Start-Controlled {
    Reset-Tela
    $script:notchSettings.celular.controlarTela = $true
    [void](Start-ScreenShare 0)
    [void](Set-ScreenControl $true)
    $script:logLines.Clear(); $script:ui.Clear()
}
Start-Controlled
$script:notchSettings.celular.controlarTela = $false
Advance 1; Update-ScreenShare
Check 'ajuste de controle desligado no meio: só o controle acaba, a visão continua' @((Test-ScreenShareOn), (Test-ScreenControlOn), (Read-Auth).controle, (Last-Ui).on, (Last-Ui).control, $script:logLines[$script:logLines.Count - 1]) @($true, $false, $false, $true, $false, 'Tela: controle desligado (ajuste)')
Start-Controlled
$script:notchSettings.celular.verTela = $false
Advance 1; Update-ScreenShare
Check 'ajuste de ver a tela desligado: acaba tudo' @((Test-ScreenShareOn), (Test-Path $SCREEN_FILE), (Last-Ui).on) @($false, $false, $false)
Start-Controlled
$script:gameOn = $true
Advance 1; Update-ScreenShare
Check 'Modo Jogo no meio do controle: acaba tudo e apaga o arquivo' @((Test-ScreenShareOn), (Test-Path $SCREEN_FILE), $script:logLines[$script:logLines.Count - 1]) @($false, $false, 'Tela: encerrada (jogo)')
Start-Controlled
$script:fullscreen = $true
Advance 1; Update-ScreenShare
Check 'tela cheia no meio do controle: acaba tudo' @((Test-ScreenShareOn), (Test-Path $SCREEN_FILE)) @($false, $false)
Start-Controlled
$script:anticheat = $true
Advance 5; Update-ScreenShare
Check 'anti-cheat no meio do controle: acaba tudo (na conferência de 5 s)' @((Test-ScreenShareOn), (Test-Path $SCREEN_FILE), $script:logLines[$script:logLines.Count - 1]) @($false, $false, 'Tela: encerrada (anticheat)')
Start-Controlled
Remove-Item -LiteralPath $SCREEN_FILE -Force   # o capturador apaga o arquivo no Esc do teclado físico
Advance 1; Update-ScreenShare
Check 'Esc no PC (arquivo apagado pelo capturador): acaba tudo' @((Test-ScreenShareOn), (Test-ScreenControlOn), $script:logLines[$script:logLines.Count - 1]) @($false, $false, 'Tela: encerrada (arquivo)')
Start-Controlled
Advance 300; Update-ScreenShare
Check 'o controle acaba junto com a sessão (5 min)' @((Test-ScreenShareOn), (Test-ScreenControlOn), (Test-Path $SCREEN_FILE)) @($false, $false, $false)
Start-Controlled
Invoke-ScreenShareAction ([pscustomobject]@{ type = 'screenShareStop' })
Check 'Parar no notch tira a visão e o controle' @((Test-ScreenShareOn), (Test-ScreenControlOn), (Test-Path $SCREEN_FILE), (Last-Ui).on) @($false, $false, $false, $false)
$script:notchSettings.celular.controlarTela = $true
[void](Start-ScreenShare 0)
Check 'sessão nova depois de uma controlada começa só vendo' @((Read-Auth).controle, (Test-ScreenControlOn), (Last-Ui).control) @($false, $false, $false)
Stop-ScreenShare 'celular'

# API: screen.control
Reset-Tela; Clear-Dirs
$script:notchSettings.celular.controlarTela = $true
$a = Request-Pass 'tela-ctl-01' (Req 'screen.control' 1)
Check 'API screen.control sem sessão = falhou' @($a.ok, $a.erro) @($false, 'falhou')
[void](Start-ScreenShare 0)
foreach ($bad in @(2, -1, 'a', '1', 1.5, $true)) {
    $a = Request-Pass ('tela-ctl-b' + [guid]::NewGuid().ToString('N').Substring(0, 6)) (Req 'screen.control' $bad)
    Check "API screen.control com valor ruim ($bad) = valor" @($a.ok, $a.erro) @($false, 'valor')
}
Reset-Tela; Clear-Dirs
$script:notchSettings.celular.controlarTela = $true
[void](Start-ScreenShare 0)
$a = Request-Pass 'tela-ctl-02' (Req 'screen.control' 1)
Check 'API screen.control 1: ok, resultado com controle true, arquivo regravado' @($a.ok, $a.resultado.controle, $a.resultado.tela, $a.resultado.telas, (Read-Auth).controle, ([string]$a.resultado.sessao).Length) @($true, $true, 0, 2, $true, 16)
Check 'API screen.control: log com ação, valor e origem, sem a sessão' ($script:logLines | Where-Object { $_ -like 'API:*' }) 'API: screen.control=1 (celular) ok'
$a = Request-Pass 'tela-ctl-03' (Req 'screen.control' 0)
Check 'API screen.control 0: ok e o arquivo sem controle' @($a.ok, $a.resultado.controle, (Read-Auth).controle) @($true, $false, $false)
$script:notchSettings.celular.controlarTela = $false
$a = Request-Pass 'tela-ctl-04' (Req 'screen.control' 1)
Check 'API screen.control 1 com o ajuste desligado = controle' @($a.ok, $a.erro, (Read-Auth).controle) @($false, 'controle', $false)
$script:notchSettings.celular.controlarTela = $true
$script:gameOn = $true
$a = Request-Pass 'tela-ctl-05' (Req 'screen.control' 1)
Check 'API screen.control no Modo Jogo = jogo (filtro da própria API)' @($a.ok, $a.erro) @($false, 'jogo')
$script:gameOn = $false; $script:anticheat = $true
$a = Request-Pass 'tela-ctl-06' (Req 'screen.control' 1)
Check 'API screen.control com anti-cheat = jogo' @($a.ok, $a.erro, (Read-Auth).controle) @($false, 'jogo', $false)
$script:anticheat = $false
$script:notchSettings.api.ligada = $false
$a = Request-Pass 'tela-ctl-07' (Req 'screen.control' 1)
Check 'API desligada: screen.control = desligada' $a.erro 'desligada'
$script:notchSettings.api.ligada = $true
# state.get: o ajuste de controle (só vale com o de ver a tela)
Reset-Tela; Clear-Dirs
$script:notchSettings.celular.controlarTela = $true
$a = Request-Pass 'tela-ctl-10' (Req 'state.get')
Check 'state.get: controlarTela true com os dois ajustes' @($a.resultado.verTela, $a.resultado.controlarTela) @($true, $true)
$script:notchSettings.celular.controlarTela = $false
Advance 11
$a = Request-Pass 'tela-ctl-11' (Req 'state.get')
Check 'state.get: controlarTela falso por padrão' $a.resultado.controlarTela $false
$script:notchSettings.celular.controlarTela = $true; $script:notchSettings.celular.verTela = $false
Advance 11
$a = Request-Pass 'tela-ctl-12' (Req 'state.get')
Check 'state.get: controlarTela sem verTela = falso' @($a.resultado.verTela, $a.resultado.controlarTela) @($false, $false)

# ----- 9b. sessão mais longa (celular.minutosTela) e screen.renew (o "Continuar" do celular) -----
Reset-Tela
$script:notchSettings.celular.Remove('minutosTela')
$r = Start-ScreenShare 0
Check 'sem minutosTela: a sessão dura 5 min' (((ConvertTo-Utc (Get-AuthText 'ate')) - (ConvertTo-Utc (Get-AuthText 'inicio'))).TotalSeconds) 300
foreach ($case in @(@(5, 300), @(15, 900), @(30, 1800), @(7, 300), @(0, 300), @('15', 300), @($true, 300), @($null, 300), @(60, 300))) {
    Reset-Tela
    $script:notchSettings.celular.minutosTela = $case[0]
    [void](Start-ScreenShare 0)
    Check "minutosTela $($case[0]): a sessão dura $($case[1]) s" (((ConvertTo-Utc (Get-AuthText 'ate')) - (ConvertTo-Utc (Get-AuthText 'inicio'))).TotalSeconds) $case[1]
}
Reset-Tela
Check 'renovar sem sessão = falhou' (Refusal (Update-ScreenShareDeadline)) 'False|falhou'
$script:notchSettings.celular.minutosTela = 15
$script:notchSettings.celular.controlarTela = $true
$r = Start-ScreenShare 1
[void](Set-ScreenControl $true)
$id = (Read-Auth).sessao
Advance 870
$script:logLines.Clear(); $script:ui.Clear()
$n = Update-ScreenShareDeadline
Check 'renovar aos 14:30: ok, mesma sessão, mesma tela, controle mantido' @($n.ok, $n.resultado.sessao, $n.resultado.tela, $n.resultado.controle) @($true, $id, 1, $true)
Check 'renovar: arquivo com o prazo novo (15 min a partir de agora) e sem trocar nada mais' @((Get-AuthText 'sessao'), (Read-Auth).tela, (Read-Auth).controle, (((ConvertTo-Utc (Get-AuthText 'ate')) - $script:clockNow).TotalSeconds)) @($id, 1, $true, 900)
Check 'renovar: o início da sessão não muda' ((ConvertTo-Utc (Get-AuthText 'inicio')) -eq $script:clockNow.AddSeconds(-870)) $true
Check 'renovar: a interface recebe screenShare de novo com o prazo novo' @((Last-Ui).on, (Last-Ui).screen, (Last-Ui).control, ([long](Last-Ui).until -eq (ConvertTo-ScreenMs $script:clockNow.AddSeconds(900)))) @($true, 1, $true, $true)
Check 'renovar: log só com a palavra e a origem' @($script:logLines) @('Tela: sessão renovada (celular)')
Advance 100; Update-ScreenShare
Check 'depois do prazo antigo a sessão continua (o timer usa o prazo novo)' @((Test-ScreenShareOn), (Test-Path $SCREEN_FILE)) @($true, $true)
Advance 800; Update-ScreenShare
Check 'no prazo novo a sessão acaba' @((Test-ScreenShareOn), (Test-Path $SCREEN_FILE)) @($false, $false)
# renovar conta no limite de 6 sessões em 10 min
Reset-Tela
$script:notchSettings.celular.minutosTela = 30
[void](Start-ScreenShare 0)
foreach ($i in 1..5) { [void](Update-ScreenShareDeadline) }
Check 'renovar conta no limite: a sexta marca passou' $script:screenStamps.Count 6
$stamp = (Read-Auth).ate
Check 'renovar acima do limite = limite, e o prazo fica como estava' @((Refusal (Update-ScreenShareDeadline)), (Read-Auth).ate, (Test-ScreenShareOn)) @('False|limite', $stamp, $true)
Advance 601
Check 'passada a janela de 10 min, renovar volta a valer' (Refusal (Update-ScreenShareDeadline)) 'True|'
# recusas: jogo, tela cheia, anti-cheat, ajuste desligado, vencida
foreach ($case in @(
    @('Modo Jogo', { $script:gameOn = $true }, { $script:gameOn = $false }),
    @('tela cheia', { $script:fullscreen = $true }, { $script:fullscreen = $false }),
    @('anti-cheat', { $script:anticheat = $true }, { $script:anticheat = $false }))) {
    Reset-Tela
    [void](Start-ScreenShare 0)
    $before = (Read-Auth).ate
    & $case[1]
    Check "renovar com $($case[0]) = jogo (prazo intacto)" @((Refusal (Update-ScreenShareDeadline)), (Read-Auth).ate) @('False|jogo', $before)
    & $case[2]
}
Reset-Tela
[void](Start-ScreenShare 0)
$script:notchSettings.celular.verTela = $false
Check 'renovar com o ajuste de ver a tela desligado = modulo' (Refusal (Update-ScreenShareDeadline)) 'False|modulo'
$script:notchSettings.celular.verTela = $true
Advance 301
Check 'renovar depois do prazo = falhou (não ressuscita)' (Refusal (Update-ScreenShareDeadline)) 'False|falhou'
Reset-Tela
# pela API
Clear-Dirs
[void](Start-ScreenShare 0)
$a = Request-Pass 'tela-renew-01' (Req 'screen.renew')
Check 'API screen.renew: ok, mesma sessão' @($a.ok, ([string]$a.resultado.sessao).Length, ([string]$a.resultado.sessao -ceq (Get-AuthText 'sessao'))) @($true, 16, $true)
Check 'API screen.renew: log com a ação e a origem' ($script:logLines | Where-Object { $_ -like 'API:*' }) 'API: screen.renew (celular) ok'
$script:gameOn = $true
$a = Request-Pass 'tela-renew-02' (Req 'screen.renew')
Check 'API screen.renew no Modo Jogo = jogo (não passa)' @($a.ok, $a.erro) @($false, 'jogo')
$script:gameOn = $false
Reset-Tela

# ----- 10. nenhum dado sensível no log nem na interface -----
Reset-Tela; Clear-Dirs
$script:notchSettings.celular.verTela = $true
$r = Start-ScreenShare 0
[void](Switch-ScreenShare 1)
Stop-ScreenShare 'celular'
$all = ($script:logLines + $script:ui) -join "`n"
Check 'a sessão nunca vai ao log nem à interface' ($all -like "*$($r.resultado.sessao)*") $false
Check 'nada de jpg, png, bmp nem caminho de imagem no log' ($all -match '\.(jpe?g|png|bmp)') $false
Check 'a pasta de dados não tem nenhuma imagem' @([IO.Directory]::GetFiles($DATA, '*', [IO.SearchOption]::AllDirectories) | Where-Object { $_ -match '\.(jpe?g|png|bmp|gif|webp)$' }).Count 0

# ----- 11. o módulo não carrega nada fora da lista (varredura do arquivo) -----
$text = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'screen-share.ps1'))
Check 'screen-share.ps1 não grava imagem (nada de Save, jpg, png, bmp)' ($text -match '\.Save\(|\.(jpe?g|png|bmp)\b') $false
Check 'screen-share.ps1 não abre porta nem usa rede' ($text -match 'TcpListener|HttpListener|WebClient|Invoke-WebRequest|Invoke-RestMethod') $false
Check 'screen-share.ps1 não injeta nada (quem injeta é o capturador)' ($text -match 'SendInput|keybd_event|mouse_event|SetCursorPos|SendKeys|SetWindowsHookEx|WriteProcessMemory|CreateRemoteThread') $false
Check 'screen-share.ps1 não guarda nem mostra texto digitado' ($text -match 'Write-NotchLog[^\r\n]*\$(text|texto|input|entrada)') $false

Remove-Item -LiteralPath $DATA -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures -eq 0) { Write-Host "`nTudo certo." -ForegroundColor Green; exit 0 }
Write-Host "`n$($script:failures) falha(s)." -ForegroundColor Red
exit 1
