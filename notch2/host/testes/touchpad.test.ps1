# Teste do input-share.ps1 (Celular › Touchpad e teclado, lado do host) e das ações input.* da API local (api.ps1).
# Relógio e anti-cheat são falsos; sem injetor, sem janela e sem rede; tudo numa pasta temporária ($DATA).
# Cobre: recusas (ajuste desligado, interface não pronta, Modo Jogo, anti-cheat, limite de 6 sessões em 10 min), tela cheia que VALE, o entrada.ativa inteiro
# (modo touchpad, e só ele na pasta), parar por todos os motivos (prazo, jogo, anti-cheat a cada 5 s, ajuste desligado, arquivo apagado pelo injetor,
# Parar no notch, celular, fechar o notch), a mensagem inputShare, o log sem dado nenhum e as ações input.start/stop pela API (Modo Jogo, resposta com o resultado).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\touchpad.test.ps1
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

$DATA = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ('notch-toque-host-' + [guid]::NewGuid().ToString('N').Substring(0, 8)))).FullName
$VERSION = '9.9.9'
$HAS_AVELL = $false
$ANTICHEATS = 'faceitclient', 'faceitservice', 'GCAC'
$win = $null
$script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false
$script:notchSettings = @{ api = @{ ligada = $true }; celular = @{ ligado = $true; verTela = $false; touchpad = $true } }
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:ui = New-Object System.Collections.Generic.List[string]
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg) }
function Send-ToUi($obj) { $script:ui.Add(($obj | ConvertTo-Json -Compress)) }
function Invoke-UiMessage($json) { }
function Test-ModuleBlocked([string]$type) { $false }
function Test-ModuleOn([string]$key) { $true }
function Test-Capability([string]$name) { $true }
function Test-Running($proc) { $false }
$script:clockNow = [DateTime]::new(2026, 12, 12, 12, 0, 0, [DateTimeKind]::Utc)
$script:mono = 1000.0
$script:anticheat = $false
$script:anticheatCalls = 0
. (Join-Path $HOST_DIR 'input-share.ps1')
. (Join-Path $HOST_DIR 'api.ps1')
$script:INPUT_CLOCK = { $script:clockNow }
$script:INPUT_MONO = { $script:mono }
$script:INPUT_ANTICHEAT = { $script:anticheatCalls++; $script:anticheat }
function Read-ApiMute { $false }
function Read-ApiMicMute { $false }
function Read-ApiSystem { @{ cpu = 1; ram = 2; bateria = $null } }
function Read-ApiVolume { 10 }
function Read-ApiPowerMode { 'balanced' }
function Read-ApiAvellMode { $null }
function Get-RemotePowerPending { $null }
[void][IO.Directory]::CreateDirectory($API_REQUESTS); [void][IO.Directory]::CreateDirectory($API_ANSWERS)
$script:apiOn = $true

function Advance([double]$seconds) { $script:clockNow = $script:clockNow.AddSeconds($seconds); $script:mono += $seconds }
function Reset-Toque {
    Stop-InputShare 'teste'
    $script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false; $script:anticheat = $false
    $script:notchSettings.celular.touchpad = $true; $script:notchSettings.api.ligada = $true
    $script:inputStamps.Clear(); $script:inputSent = ''
    $script:ui.Clear(); $script:logLines.Clear(); $script:anticheatCalls = 0
    $script:apiStamps.Clear()
}
function Read-Auth { if ([IO.File]::Exists($INPUT_FILE)) { [IO.File]::ReadAllText($INPUT_FILE, [Text.Encoding]::UTF8) | ConvertFrom-Json } }
function Get-AuthText([string]$name) { $m = [regex]::Match([IO.File]::ReadAllText($INPUT_FILE, [Text.Encoding]::UTF8), '"' + $name + '":"([^"]*)"'); $m.Groups[1].Value }
function Last-Ui { $m = @($script:ui | Where-Object { $_ -like '*inputShare*' }); if ($m.Count) { $m[$m.Count - 1] | ConvertFrom-Json } }
function Refusal($r) { "$($r.ok)|$($r.erro)" }

# ----- padrão e recusas -----
Reset-Toque
Check 'ajuste ligado' (Test-InputShareEnabled) $true
$script:notchSettings.celular.Remove('touchpad')
Check 'sem a chave touchpad = desligado' (Test-InputShareEnabled) $false
Check 'sem a chave: modulo' (Refusal (Start-InputShare)) 'False|modulo'
$script:notchSettings.celular.touchpad = $true
$script:uiReady = $false
Check 'sem interface: falhou' (Refusal (Start-InputShare)) 'False|falhou'
$script:uiReady = $true; $script:gameOn = $true
Check 'Modo Jogo: jogo' (Refusal (Start-InputShare)) 'False|jogo'
$script:gameOn = $false; $script:anticheat = $true
Check 'anti-cheat: jogo' (Refusal (Start-InputShare)) 'False|jogo'
Check 'nada gravado nas recusas' ([IO.File]::Exists($INPUT_FILE)) $false
$script:anticheat = $false

# ----- sessão aberta, tela cheia vale -----
Reset-Toque
$script:fullscreen = $true
$r = Start-InputShare 'celular'
Check 'tela cheia NÃO impede (vídeo)' $r.ok $true
$a = Read-Auth
Check 'entrada.ativa: v, modo, sessão' @($a.v, $a.modo, ($a.sessao -match '^[0-9a-f]{16}$')) @(1, 'touchpad', $true)
Check 'resultado traz sessao e ate (10 min)' @(($r.resultado.sessao -eq $a.sessao), $r.resultado.ate) @($true, (Get-AuthText 'ate'))
Check 'duração de 10 min' (([DateTime]::Parse((Get-AuthText 'ate'), [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal) - $script:clockNow).TotalSeconds) 600
Check 'só o entrada.ativa na pasta celular' (@([IO.Directory]::GetFiles($INPUT_DIR) | ForEach-Object { [IO.Path]::GetFileName($_) }) -join ',') 'entrada.ativa'
Check 'mensagem inputShare on' ((Last-Ui).on) $true
Check 'log sem dado' ($script:logLines -join '|') 'Toque: sessão aberta (celular)'

# ----- cortes -----
Advance 5; Update-InputShare
Check 'antes do prazo continua' (Test-InputShareOn) $true
Advance 600; Update-InputShare
Check 'prazo: encerra e apaga' @((Test-InputShareOn), [IO.File]::Exists($INPUT_FILE)) @($false, $false)
Check 'prazo no log' ($script:logLines -contains 'Toque: encerrada (prazo)') $true
Check 'inputShare off' ((Last-Ui).on) $false

Reset-Toque; [void](Start-InputShare); $script:gameOn = $true; Update-InputShare
Check 'Modo Jogo corta' @((Test-InputShareOn), [IO.File]::Exists($INPUT_FILE)) @($false, $false)

Reset-Toque; [void](Start-InputShare); $script:notchSettings.celular.touchpad = $false; Update-InputShare
Check 'ajuste desligado corta' (Test-InputShareOn) $false

Reset-Toque; [void](Start-InputShare); [IO.File]::Delete($INPUT_FILE); Update-InputShare
Check 'arquivo apagado pelo injetor (mouse do PC) corta' (Test-InputShareOn) $false
Check 'motivo no log' ($script:logLines -contains 'Toque: encerrada (mouse ou teclado do PC)') $true

Reset-Toque; [void](Start-InputShare); $script:anticheat = $true
$before = $script:anticheatCalls
Advance 2; Update-InputShare
Check 'anti-cheat só a cada 5 s' @((Test-InputShareOn), $script:anticheatCalls) @($true, $before)
Advance 4; Update-InputShare
Check 'anti-cheat corta' (Test-InputShareOn) $false

Reset-Toque; [void](Start-InputShare); Invoke-InputShareAction ([pscustomobject]@{ type = 'inputShareStop' })
Check 'Parar no notch' @((Test-InputShareOn), [IO.File]::Exists($INPUT_FILE)) @($false, $false)
Check 'motivo notch' ($script:logLines -contains 'Toque: encerrada (notch)') $true

# ----- limite -----
Reset-Toque
$res = @(1..7 | ForEach-Object { $x = Start-InputShare; Refusal $x })
Check '6 sessões em 10 min, a 7ª recusa' ($res -join ',') ((1..6 | ForEach-Object { 'True|' }) + 'False|limite' -join ',')
Advance 601
Check 'passada a janela abre de novo' (Start-InputShare).ok $true

# ----- API -----
Reset-Toque
$p = ConvertTo-ApiMessage 'input.start' $null @{ gameOn = $false; fullscreen = $true; uiReady = $true; appsOn = $true; state = @{} }
Check 'input.start vira kind input' @($p.ok, $p.kind, $p.acao) @($true, 'input', 'input.start')
Check 'input.start recusa no Modo Jogo (lista da API)' $API_ACTIONS['input.start'].game $false
Check 'input.stop passa no Modo Jogo' $API_ACTIONS['input.stop'].game $true
$out = Invoke-InputApi 'input.start'
Check 'Invoke-InputApi start' @($out.ok, ($out.resultado.sessao -match '^[0-9a-f]{16}$')) @($true, $true)
$out = Invoke-InputApi 'input.stop'
Check 'Invoke-InputApi stop' @($out.ok, (Test-InputShareOn)) @($true, $false)
Check 'ação desconhecida' (Refusal (Invoke-InputApi 'input.xis')) 'False|acao'

# ----- fechar o notch -----
Reset-Toque; [void](Start-InputShare); Stop-InputShare 'notch fechando'
Check 'fechar o notch apaga' ([IO.File]::Exists($INPUT_FILE)) $false

# ----- configurações -----
. (Join-Path $HOST_DIR 'settings-extra.ps1')
Check 'config: touchpad desligado por padrão' @((ConvertTo-PhoneSettings $null).touchpad, (ConvertTo-PhoneSettings @{ touchpad = 'sim' }).touchpad, (ConvertTo-PhoneSettings @{ touchpad = 1 }).touchpad) @($false, $false, $false)
Check 'config: touchpad ligado sem mexer nos outros' @((ConvertTo-PhoneSettings @{ touchpad = $true }).touchpad, (ConvertTo-PhoneSettings @{ touchpad = $true }).verTela) @($true, $false)
Check 'config: UI -> pt' @((ConvertFrom-UiPhone ([pscustomobject]@{ phone = [pscustomobject]@{ touchpad = $true } })).touchpad, (ConvertFrom-UiPhone ([pscustomobject]@{})).touchpad) @($true, $false)
Check 'config: pt -> UI' @((ConvertTo-UiPhone @{ touchpad = $true }).touchpad, (ConvertTo-UiPhone $null).touchpad) @($true, $false)

Remove-Item -LiteralPath $DATA -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures -gt 0) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo certo' -ForegroundColor Green
