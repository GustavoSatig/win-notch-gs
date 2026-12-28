# Teste do cartão "Vai jogar?" (game-ask.ps1 e as leituras novas do StateWatch em watchers.cs): o passo puro (pergunta uma vez por abertura da FACEIT, rearma só
# depois que ela some, as pausas seguram sem gastar a vez, pausa com o cartão na tela manda show=false), o ajuste no config.json (game.ps1 › askFaceit),
# a fiação no notch2.ps1 e a vigia em C# (LauncherOn com duas leituras, LauncherFront, GameExeOn, anti-cheat sem sair no primeiro achado).
# Tudo com leituras falsas e processos FALSOS (cópia do powershell.exe com nome próprio, nome injetado no StateWatch), numa pasta temporária:
# este teste nunca abre a FACEIT, nunca cria o modo-jogo.ativo, nunca roda o modo-jogo.ps1 ou o modo-normal.ps1 e nunca escreve no config.json de verdade.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\modo-jogo-perguntar.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-mjperguntar-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $TMP
$script:failures = 0
$script:sent = New-Object System.Collections.Generic.List[object]
$script:logs = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Get-FileText([string]$name) { [IO.File]::ReadAllText((Join-Path $HOST_DIR $name)) }
function Reset-Sent { $script:sent.Clear() }
function Asks-Sent { (@($script:sent | Where-Object { $_.type -eq 'gameAsk' } | ForEach-Object { "$($_.show):$($_.apps)" }) -join '|') }   # "True:3|False:0"; vazio = nada mandado

# ----- o host, com o Windows falso -----
$DATA = Join-Path $TMP 'dados'
$ROOT = Join-Path $TMP 'a\b'
$null = New-Item -ItemType Directory -Force -Path $DATA, $ROOT
$SCRIPTS = Join-Path $TMP 'scripts'
$HAS_AVELL = $true
function Write-NotchLog($msg) { $script:logs.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function Update-FpsNeed { }
function Get-IconKey($n) { $null }
function Update-StartApps { }
$script:startAppIds = @{}; $script:startApps = @()
$script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false; $script:fsParked = $false; $script:capable = $true
function Test-Capability([string]$name) { if ($name -ceq 'gameMode') { $script:capable } else { $true } }
function Test-Running($proc) { $proc -and -not $proc.HasExited }
# Armadilha: se algo chamar a ligação de verdade, o teste falha em vez de fechar os apps do Gustavo
function Invoke-DeviceAction($msg) { throw 'LIGOU O MODO JOGO DE VERDADE' }
function Start-NoteScript { throw 'RODOU UM SCRIPT DE VERDADE' }
$script:gameProc = $null

# A vigia em C# de verdade (só o tipo; nada roda até alguém criar o StateWatch)
Add-Type -AssemblyName WindowsBase
Add-Type -Path (Join-Path $HOST_DIR 'watchers.cs') -ReferencedAssemblies WindowsBase
Check 'watchers.cs compilou e o StateWatch tem as leituras novas' @([bool]('Notch2.StateWatch' -as [type]), [bool][Notch2.StateWatch].GetProperty('LauncherOn'), [bool][Notch2.StateWatch].GetProperty('LauncherFront'), [bool][Notch2.StateWatch].GetProperty('GameExeOn')) @($true, $true, $true, $true)

Add-Type -AssemblyName System.Web.Extensions
. (Join-Path $HOST_DIR 'config.ps1')   # o de verdade: ida e volta do JSON como no disco, na pasta temporária
. (Join-Path $HOST_DIR 'game.ps1')
. (Join-Path $HOST_DIR 'game-key.ps1')
. (Join-Path $HOST_DIR 'game-ask.ps1')

# ---------- 1. O passo puro ----------
Write-Host '--- passo puro (Step-GameAsk) ---'
function Read-Of([bool]$launcher, [bool]$front, $pause = $null) { @{ launcher = $launcher; front = $front; pause = $pause } }
function Run-Steps($state, $reads) {
    $out = New-Object System.Collections.Generic.List[string]
    foreach ($r in $reads) {
        $step = Step-GameAsk $state $r
        $state = $step.state
        $out.Add([string]$step.action)
    }
    [pscustomobject]@{ actions = ($out -join ','); state = $state }
}
$fresh = New-GameAskState $false
$r = Run-Steps $fresh @((Read-Of $true $true))
Check 'FACEIT na frente (nasceu sem estar na frente): pergunta' $r.actions 'show'
$r = Run-Steps $fresh @((Read-Of $true $true), (Read-Of $true $true), (Read-Of $true $true))
Check 'e uma vez só, mesmo com a FACEIT ainda na frente' $r.actions 'show,,'
$r = Run-Steps $fresh @((Read-Of $true $true), (Read-Of $true $false), (Read-Of $true $true), (Read-Of $true $false), (Read-Of $true $true))
Check 'ir e voltar da FACEIT (processo continua aberto): não pergunta de novo' $r.actions 'show,,,,'
$r = Run-Steps $fresh @((Read-Of $true $false), (Read-Of $true $false))
Check 'FACEIT aberta mas não na frente (a bandeja depois de ligar o PC): não pergunta' $r.actions ','
$r = Run-Steps $fresh @((Read-Of $false $false), (Read-Of $true $false), (Read-Of $true $true))
Check 'abriu na bandeja e depois veio para a frente: pergunta' $r.actions ',,show'
$r = Run-Steps $fresh @((Read-Of $true $true), (Read-Of $false $false), (Read-Of $true $true))
Check 'fechou (o C# já esperou duas leituras) e abriu de novo: pergunta de novo' $r.actions 'show,,show'
$r = Run-Steps $fresh @((Read-Of $true $true), (Read-Of $true $false), (Read-Of $true $true), (Read-Of $false $false), (Read-Of $true $false), (Read-Of $true $true))
Check 'rearma só depois de sumir: ida e volta não conta, sumir e voltar conta' $r.actions 'show,,,,,show'
$started = New-GameAskState $true
Check 'já na frente quando o notch abriu: nasce com a vez gasta' @($started.spent, $started.shown) @($true, $false)
$r = Run-Steps $started @((Read-Of $true $true), (Read-Of $true $true))
Check 'FACEIT já na frente ao iniciar (ou reiniciar o notch): não pergunta' $r.actions ','
$r = Run-Steps $started @((Read-Of $true $true), (Read-Of $false $false), (Read-Of $true $true))
Check '... e a abertura seguinte pergunta' $r.actions ',,show'

Write-Host '--- pausas ---'
foreach ($why in 'off', 'noUi', 'game', 'busy', 'anticheat', 'cs2', 'fullscreen', 'parked') {
    $r = Run-Steps $fresh @((Read-Of $true $true $why), (Read-Of $true $true $why))
    $held = ($r.actions -eq ',') -and (-not $r.state.spent) -and (-not $r.state.shown)
    $r2 = Run-Steps $r.state @((Read-Of $true $true $null))
    Check "pausa $why segura sem gastar a vez; passou com a FACEIT ainda na frente: pergunta" @($held, $r2.actions) @($true, 'show')
}
$r = Run-Steps $fresh @((Read-Of $true $true), (Read-Of $true $true 'anticheat'), (Read-Of $true $true 'anticheat'), (Read-Of $true $true $null))
Check 'pausa com o cartão na tela: manda hide uma vez; depois da pausa não pergunta de novo (a vez já foi)' $r.actions 'show,hide,,'
Check '... e o cartão já não conta como na tela' $r.state.shown $false
$r = Run-Steps $fresh @((Read-Of $true $true), (Read-Of $true $true 'cs2'), (Read-Of $false $false), (Read-Of $true $true))
Check 'a FACEIT fecha durante a pausa e abre de novo: pergunta' $r.actions 'show,hide,,show'
$r = Run-Steps $fresh @((Read-Of $true $true), (Read-Of $true $true 'off'))
Check 'ajuste desligado com o cartão na tela: some' $r.actions 'show,hide'
$r = Run-Steps $fresh @((Read-Of $true $true 'off'), (Read-Of $true $true 'off'), (Read-Of $true $false 'off'))
Check 'ajuste desligado: nunca pergunta' $r.actions ',,'
$r = Run-Steps $fresh @((Read-Of $true $true), (Read-Of $true $false), (Read-Of $true $false 'game'))
Check 'o cartão segue "na tela" até uma pausa: a pausa depois do tempo dele manda um hide inofensivo' $r.actions 'show,,hide'

# ---------- 2. O ajuste (config.json, seção modoJogo › perguntarFaceit) ----------
Write-Host '--- ajuste ---'
function Set-Config([string]$json) { [IO.File]::WriteAllText($CONFIG_FILE, $json, (New-Object Text.UTF8Encoding($false))) }
function Get-Saved { (Read-NoteConfig).modoJogo }
Check 'sem config.json: ligado' (Get-GameAskOn) $true
Set-Config '{ "modoJogo": { "fecharApps": ["opera"] } }'
Check 'config sem a chave: ligado' (Get-GameAskOn) $true
Set-Config '{ "modoJogo": { "perguntarFaceit": false } }'
Check 'perguntarFaceit false: desligado' (Get-GameAskOn) $false
Set-Config '{ "modoJogo": { "perguntarFaceit": true } }'
Check 'perguntarFaceit true: ligado' (Get-GameAskOn) $true
foreach ($bad in '"nao"', '0', '1', 'null', '[]', '{}') {
    Set-Config ('{ "modoJogo": { "perguntarFaceit": ' + $bad + ' } }')
    Check "perguntarFaceit com outro tipo ($bad): ligado" (Get-GameAskOn) $true
}
Set-Config '{ "modoJogo": { "fecharApps": ["opera", "obs64"], "encerrarSegundoPlano": ["OneDrive"], "atalho": true } }'
Check 'o ajuste e o atalho são chaves diferentes: o atalho desligado não desliga o cartão' @($(Set-Config '{ "modoJogo": { "atalho": false } }'; Get-GameAskOn)) @($true)
Set-Config '{ "modoJogo": { "fecharApps": ["opera", "obs64"], "encerrarSegundoPlano": ["OneDrive"], "atalho": true } }'

# ---------- 3. As pausas do host (Get-GameAskPause) com a vigia falsa ----------
Write-Host '--- Get-GameAskPause ---'
$script:stateWatch = New-Object psobject -Property @{ AnticheatOn = $false; GameExeOn = $false; LauncherOn = $true; LauncherFront = $false }
function Pause-Now { [string](Get-GameAskPause) }
Check 'tudo normal: sem pausa' (Pause-Now) ''
$script:capable = $false;  Check 'host sem o script do Modo Jogo (capacidade gameMode): off' (Pause-Now) 'off'; $script:capable = $true
Set-Config '{ "modoJogo": { "perguntarFaceit": false } }'; Check 'ajuste desligado: off' (Pause-Now) 'off'
Set-Config '{ "modoJogo": { "perguntarFaceit": true } }'
$script:uiReady = $false;  Check 'interface não pronta: noUi' (Pause-Now) 'noUi'; $script:uiReady = $true
$script:gameOn = $true;    Check 'Modo Jogo ligado: game' (Pause-Now) 'game'; $script:gameOn = $false
$running = New-Object psobject -Property @{ HasExited = $false }
$script:gameProc = $running; Check 'modo-jogo.ps1 / modo-normal.ps1 rodando: busy' (Pause-Now) 'busy'
$running.HasExited = $true; Check 'o script terminou: sem pausa' (Pause-Now) ''; $script:gameProc = $null
$script:stateWatch.AnticheatOn = $true; Check 'anti-cheat aberto: anticheat' (Pause-Now) 'anticheat'; $script:stateWatch.AnticheatOn = $false
$script:stateWatch.GameExeOn = $true;   Check 'cs2 rodando: cs2' (Pause-Now) 'cs2'; $script:stateWatch.GameExeOn = $false
$script:fullscreen = $true; Check 'tela cheia: fullscreen' (Pause-Now) 'fullscreen'; $script:fullscreen = $false
$script:fsParked = $true;   Check 'jogo minimizado: parked' (Pause-Now) 'parked'; $script:fsParked = $false
$script:gameOn = $true; $script:stateWatch.AnticheatOn = $true; $script:fullscreen = $true
Check 'várias pausas: vale a primeira da lista (ajuste/ui/jogo antes do resto)' (Pause-Now) 'game'
$script:gameOn = $false; $script:stateWatch.AnticheatOn = $false; $script:fullscreen = $false

# ---------- 4. Sync-GameAsk: o que vai para a interface ----------
Write-Host '--- Sync-GameAsk ---'
Set-Config '{ "modoJogo": { "fecharApps": ["opera", "obs64"], "encerrarSegundoPlano": ["OneDrive"], "atalho": true } }'
function Front-Now([bool]$on) { $script:stateWatch.LauncherFront = $on }
$script:stateWatch.LauncherOn = $true
$script:gameAskState = New-GameAskState $false
Reset-Sent; $script:logs.Clear()
Sync-GameAsk
Check 'FACEIT fora da frente: nada' (Asks-Sent) ''
Front-Now $true; Sync-GameAsk
Check 'FACEIT na frente: gameAsk show com a conta do Ctrl+Alt+J (2 + 1 = 3)' (Asks-Sent) 'True:3'
Check 'o log diz uma linha, sem título de janela' @($script:logs | Where-Object { $_ -like '*perguntou*' }) @('Modo Jogo: perguntou (FACEIT na frente)')
Sync-GameAsk; Sync-GameAsk
Check 'chamar de novo com a FACEIT ainda na frente não repete' (Asks-Sent) 'True:3'
$script:stateWatch.AnticheatOn = $true; Sync-GameAsk
Check 'anti-cheat abriu (clicou em Jogar): o cartão some (show false)' (Asks-Sent) 'True:3|False:0'
$script:stateWatch.AnticheatOn = $false; Sync-GameAsk
Check 'anti-cheat fechou com a FACEIT na frente: não pergunta de novo' (Asks-Sent) 'True:3|False:0'
Check 'o log tem uma pergunta só' @($script:logs | Where-Object { $_ -like '*perguntou*' }).Count 1
# Pausa antes da FACEIT vir para a frente: segura; ao acabar a pausa, pergunta
$script:gameAskState = New-GameAskState $false; Front-Now $false; Reset-Sent
$script:fullscreen = $true; Front-Now $true; Sync-GameAsk
Check 'FACEIT na frente em tela cheia: nada' (Asks-Sent) ''
$script:fullscreen = $false; Sync-GameAsk
Check 'saiu da tela cheia com a FACEIT ainda na frente: pergunta (a pausa não gastou a vez)' (Asks-Sent) 'True:3'
# Ajuste desligado pelo salvar: tira o cartão
Set-Config '{ "modoJogo": { "fecharApps": ["opera", "obs64"], "encerrarSegundoPlano": ["OneDrive"], "perguntarFaceit": false } }'
Sync-GameAsk
Check 'ajuste desligado com o cartão na tela: some' (Asks-Sent) 'True:3|False:0'
# Sem fecharApps nem encerrarSegundoPlano, o cartão diz 0 apps
Set-Config '{ "modoJogo": { "perguntarFaceit": true } }'
$script:gameAskState = New-GameAskState $false; Reset-Sent; Sync-GameAsk
Check 'nada marcado para fechar: apps 0' (Asks-Sent) 'True:0'
# Sem a vigia (host antigo): não faz nada
$sw = $script:stateWatch; $script:stateWatch = $null; Reset-Sent
Sync-GameAsk
Check 'sem StateWatch: nada e nenhum erro no log' @((Asks-Sent), @($script:logs | Where-Object { $_ -like '*Modo Jogo (perguntar)*' }).Count) @('', 0)
$script:stateWatch = $sw
# Initialize-GameAsk: a FACEIT que já está na frente agora não pergunta
$script:stateWatch.LauncherFront = $true; Initialize-GameAsk; Reset-Sent; Sync-GameAsk
Check 'Initialize-GameAsk com a FACEIT na frente: não pergunta' (Asks-Sent) ''
$script:stateWatch.LauncherFront = $false; Initialize-GameAsk; Front-Now $true; Sync-GameAsk
Check 'Initialize-GameAsk sem ela na frente: pergunta quando vier' (Asks-Sent) 'True:0'

# ---------- 5. Salvar e mandar (game.ps1) ----------
Write-Host '--- gameConfigSave e gameConfig ---'
function New-Msg([hashtable]$extra = @{}) {
    $o = [ordered]@{ type = 'gameConfigSave'; closeApps = @('opera'); killApps = @('OneDrive'); stopWsl = $true; avellTurbo = $true; anticheatPause = $true }
    foreach ($k in $extra.Keys) { $o[$k] = $extra[$k] }
    (ConvertTo-Json $o -Depth 5) | ConvertFrom-Json
}
Set-Config '{ "modoJogo": { "fecharApps": ["a"], "campoNovo": 7 } }'
Save-GameConfig (New-Msg)
Check 'salvar sem askFaceit: a chave não é criada e o campo desconhecido passa' @(($null -eq (Get-Saved).perguntarFaceit), (Get-Saved).campoNovo, (Get-Saved).fecharApps[0]) @($true, 7, 'opera')
Set-Config '{ "modoJogo": { "perguntarFaceit": false } }'
Save-GameConfig (New-Msg)
Check 'salvar sem askFaceit mantém o desligado que estava salvo' (Get-Saved).perguntarFaceit $false
Save-GameConfig (New-Msg @{ askFaceit = $true })
Check 'salvar com askFaceit true liga' (Get-Saved).perguntarFaceit $true
Save-GameConfig (New-Msg @{ askFaceit = $false })
Check 'salvar com askFaceit false desliga' (Get-Saved).perguntarFaceit $false
foreach ($bad in 'sim', 1, 0) {
    Save-GameConfig (New-Msg @{ askFaceit = $bad })
    Check "askFaceit que não é booleano ($bad) é ignorado: mantém o salvo" (Get-Saved).perguntarFaceit $false
}
Save-GameConfig (New-Msg @{ askFaceit = $true; hotkey = $false; openApps = @() })
Check 'salvar junto com atalho e "Abrir ao ligar": as duas chaves e a lista passam' @((Get-Saved).perguntarFaceit, (Get-Saved).atalho, @((Get-Saved).abrirApps).Count) @($true, $false, 0)
Set-Config '{ "modoJogo": { "perguntarFaceit": false, "atalho": false, "campoNovo": 7 } }'
Save-GameConfig (New-Msg @{ stopWsl = $false })
Check 'regravar a seção (outra linha) preserva perguntarFaceit, atalho e o campo desconhecido' @((Get-Saved).perguntarFaceit, (Get-Saved).atalho, (Get-Saved).campoNovo) @($false, $false, 7)
Set-Config '{ "modoJogo": { "perguntarFaceit": true } }'
$script:gameAskState = New-GameAskState $false; Front-Now $true; Reset-Sent; Sync-GameAsk
Check 'cartão na tela antes de salvar' (Asks-Sent) 'True:0'
Save-GameConfig (New-Msg @{ askFaceit = $false })
Check 'salvar com askFaceit false tira o cartão da tela (show false)' (Asks-Sent) 'True:0|False:0'
Save-GameConfig (New-Msg @{ askFaceit = $true })

Reset-Sent
Send-GameConfig
$cfg = @($script:sent | Where-Object { $_.type -eq 'gameConfig' })[0]
Check 'gameConfig leva askFaceit booleano' @($cfg.askFaceit, ($cfg.askFaceit -is [bool])) @($true, $true)
Set-Config '{ "modoJogo": { "perguntarFaceit": false } }'
Reset-Sent; Send-GameConfig
$cfg = @($script:sent | Where-Object { $_.type -eq 'gameConfig' })[0]
Check 'gameConfig com o ajuste desligado leva askFaceit false' $cfg.askFaceit $false
$script:capable = $false
Reset-Sent; Send-GameConfig
$cfg = @($script:sent | Where-Object { $_.type -eq 'gameConfig' })[0]
Check 'sem a capacidade gameMode: gameConfig sai sem askFaceit (a linha some)' @($cfg.ContainsKey('askFaceit'), $cfg.canOpenApps) @($false, $false)
$script:capable = $true

# ---------- 6. Fiação e segurança (texto dos arquivos) ----------
Write-Host '--- fiação e segurança ---'
$notch = Get-FileText 'notch2.ps1'
Check 'notch2.ps1 carrega o game-ask.ps1 uma vez, depois do game-key.ps1' @(
    ([regex]::Matches($notch, 'Join-Path \$PSScriptRoot .game-ask\.ps1.')).Count, ($notch.IndexOf('game-ask.ps1') -gt $notch.IndexOf('game-key.ps1'))
) @(1, $true)
Check 'Sync-GameAsk: no Update-ScreenState e no ready; Initialize-GameAsk logo depois de criar o StateWatch' @(
    ([regex]::Matches($notch, 'Sync-GameAsk')).Count, ([regex]::Matches($notch, 'Initialize-GameAsk')).Count, ($notch -match '(?s)New-Object Notch2\.StateWatch[^\r\n]*\r?\n\s*Initialize-GameAsk')
) @(2, 1, $true)
$ps = Get-FileText 'game-ask.ps1'
Check 'o game-ask.ps1 não liga nada nem toca em processo de jogo, da FACEIT ou de anti-cheat' @(
    ($ps -match 'Invoke-DeviceAction|Start-NoteScript|Start-Process|New-Item|GAME_FLAG'),
    ($ps -match 'Get-Process|GetProcessById|OpenProcess|MainModule|MainWindowTitle|Stop-Process|\.Kill\(')
) @($false, $false)
$cs = Get-FileText 'watchers.cs'
$readBody = $cs.Substring($cs.IndexOf('private bool ReadProcesses('), $cs.IndexOf('private bool ReadProcessState(') - $cs.IndexOf('private bool ReadProcesses('))
Check 'ReadProcesses (snapshot do toolhelp): sem OpenProcess, GetProcessById, MainModule, título de janela nem Process.Get*' ($readBody -match 'OpenProcess|GetProcessById|MainModule|GetWindowText|MainWindowTitle|Process\.Get') $false
Check 'o snapshot é um só para tudo (um CreateToolhelp32Snapshot no StateWatch)' ([regex]::Matches($cs, 'CreateToolhelp32Snapshot\(2, 0\)')).Count 1
$sleep = Get-FileText 'sleep.ps1'
Check 'gameAsk não é evento do sono (em pausa o cartão não é mandado; é estado, não ocorrência)' ($sleep -match "'gameAsk'") $false
Check 'nenhum timer novo no host (o Sync vem do onChange do StateWatch)' ($ps -match 'DispatcherTimer|System\.Timers|New-Object System\.Threading\.Timer') $false

# ---------- 7. A vigia em C# (processos falsos) ----------
Write-Host '--- StateWatch (processo falso, ~40 s) ---'
$dir = Join-Path $TMP 'vigia'
$null = New-Item -ItemType Directory -Force -Path $dir
$disp = [System.Windows.Threading.Dispatcher]::CurrentDispatcher
function Pump([int]$ms) {
    $end = [DateTime]::UtcNow.AddMilliseconds($ms)
    while ([DateTime]::UtcNow -lt $end) {
        $f = New-Object System.Windows.Threading.DispatcherFrame
        [void]$disp.BeginInvoke([System.Windows.Threading.DispatcherPriority]::Background, [Action]{ $f.Continue = $false })
        [System.Windows.Threading.Dispatcher]::PushFrame($f)
        Start-Sleep -Milliseconds 50
    }
}
function Start-Fake([string]$name) {
    $exe = Join-Path $dir ($name + '.exe')
    Copy-Item "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" $exe
    Start-Process $exe -ArgumentList '-NoProfile', '-Command', 'Start-Sleep 180' -WindowStyle Hidden -PassThru
}
$fakes = @()
$script:calls = 0
$sw = $null
try {
    $sw = New-Object Notch2.StateWatch((Join-Path $dir 'modo-jogo.ativo'), (Join-Path $dir 'batimento'), $disp, [Action]{ $script:calls++ })
    Check 'nomes padrão: faceit e cs2 (comparação exata)' @($sw.LauncherName, $sw.GameExeName) @('faceit', 'cs2')
    Check 'sem nada aberto: as três leituras falsas' @($sw.LauncherOn, $sw.LauncherFront, $sw.GameExeOn) @($false, $false, $false)
    $sw.LauncherName = 'faceit-fake-notch'; $sw.GameExeName = 'cs2-fake-notch'
    $sw.Anticheats = [string[]]@('notch-teste-que-nao-existe')
    # Parecidos não contam: FACEIT-launcher, faceitclient e o nome com sufixo
    $fakes += Start-Fake 'faceit-fake-notch-launcher'
    Start-Sleep -Milliseconds 800
    Pump 6500
    Check 'processo com nome parecido (sufixo) não conta: nada muda e nenhum aviso' @($sw.LauncherOn, $sw.GameExeOn, $script:calls) @($false, $false, 0)
    $fakes[0].Kill(); Start-Sleep -Milliseconds 300
    # O app da FACEIT e o jogo abrem; o anti-cheat falso tem o MESMO nome do app (a lista inteira é lida, sem sair no primeiro achado)
    $fakes += Start-Fake 'faceit-fake-notch'
    $fakes += Start-Fake 'cs2-fake-notch'
    Start-Sleep -Milliseconds 800
    $sw.Anticheats = [string[]]@('faceit-fake-notch')
    $t0 = [DateTime]::UtcNow
    while ($script:calls -eq 0 -and ([DateTime]::UtcNow - $t0).TotalSeconds -lt 8) { Pump 200 }
    Check 'abriram: aviso em até ~6 s e as leituras certas (anti-cheat achado não esconde as outras)' @(($script:calls -ge 1), $sw.LauncherOn, $sw.GameExeOn, $sw.AnticheatOn, $sw.LauncherFront, (([DateTime]::UtcNow - $t0).TotalSeconds -le 6)) @($true, $true, $true, $true, $false, $true)
    $callsBefore = $script:calls
    Pump 6500
    Check 'tudo aberto e parado: nenhum aviso a mais' $script:calls $callsBefore
    # O jogo fecha: some na hora (sem espera de duas leituras)
    $fakes[2].Kill()
    $t0 = [DateTime]::UtcNow
    while ($sw.GameExeOn -and ([DateTime]::UtcNow - $t0).TotalSeconds -lt 8) { Pump 200 }
    Pump 300   # a leitura muda na thread da vigia; o aviso chega logo depois pelo dispatcher
    Check 'cs2 fechou: GameExeOn falso em até ~6 s e o app da FACEIT segue' @($sw.GameExeOn, $sw.LauncherOn, ($script:calls -gt $callsBefore)) @($false, $true, $true)
    # O app da FACEIT fecha: só some na segunda leitura sem ele (entre 5 e 10 s)
    $callsBefore = $script:calls
    $fakes[1].Kill()
    $t0 = [DateTime]::UtcNow
    Pump 4000
    Check 'app da FACEIT fechou: 4 s depois (menos de uma leitura de 5 s) ainda conta como aberto' @($sw.LauncherOn, $script:calls) @($true, $callsBefore)
    while ($sw.LauncherOn -and ([DateTime]::UtcNow - $t0).TotalSeconds -lt 14) { Pump 200 }
    Pump 300   # a leitura muda na thread da vigia; o aviso chega logo depois pelo dispatcher
    $gone = ([DateTime]::UtcNow - $t0).TotalSeconds
    Check 'e some só na segunda leitura seguida sem ele (de 5 a 11 s depois), com um aviso' @($sw.LauncherOn, ($gone -ge 5), ($gone -le 11), ($script:calls -gt $callsBefore)) @($false, $true, $true, $true)
    # LauncherFront: a janela da frente é de um processo com o nome vigiado (usa o próprio processo da frente agora; só pid e nome, sem handle)
    $fgNames = Add-Type -PassThru -Name FgProbe -Namespace NotchTeste -MemberDefinition '[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow(); [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint pid);'
    $pid0 = [uint32]0
    [void]$fgNames::GetWindowThreadProcessId($fgNames::GetForegroundWindow(), [ref]$pid0)
    if ($pid0 -eq 0) {
        Write-Host 'pulou LauncherFront: nenhuma janela em primeiro plano nesta sessão'
    } else {
        $name = (Get-Process -Id $pid0 -ErrorAction SilentlyContinue).ProcessName
        $sw2 = New-Object Notch2.StateWatch((Join-Path $dir 'modo-jogo2.ativo'), (Join-Path $dir 'batimento2'), $disp, [Action]{ })
        try {
            $sw2.Anticheats = [string[]]@('notch-teste-que-nao-existe'); $sw2.GameExeName = 'cs2-fake-notch'
            $sw2.LauncherName = 'janela-que-nao-esta-na-frente-notch'
            Pump 6500
            Check 'LauncherFront falso quando o processo da frente não é o vigiado' @($sw2.LauncherOn, $sw2.LauncherFront) @($false, $false)
            # A janela da frente pode mudar durante o teste: a cada 0,4 s confere de quem ela é e vigia esse nome; vale se a leitura de 5 s pegar uma volta estável
            $seen = New-Object System.Collections.Generic.HashSet[string]
            $t0 = [DateTime]::UtcNow
            while (-not $sw2.LauncherFront -and ([DateTime]::UtcNow - $t0).TotalSeconds -lt 30) {
                $p0 = [uint32]0
                [void]$fgNames::GetWindowThreadProcessId($fgNames::GetForegroundWindow(), [ref]$p0)
                $n0 = if ($p0 -ne 0) { (Get-Process -Id $p0 -ErrorAction SilentlyContinue).ProcessName } else { $null }
                if ($n0) { [void]$seen.Add($n0); $sw2.LauncherName = $n0 }
                Pump 400
            }
            if ($sw2.LauncherFront) { Check 'LauncherFront verdadeiro quando a janela da frente é do processo vigiado' @($sw2.LauncherOn, $sw2.LauncherFront) @($true, $true) }
            elseif ($seen.Count -gt 1) { Write-Host 'pulou LauncherFront verdadeiro: a janela da frente mudou durante o teste' }
            else { Check 'LauncherFront verdadeiro quando a janela da frente é do processo vigiado' @($sw2.LauncherOn, $sw2.LauncherFront) @($true, $true) }
        } finally { $sw2.Dispose() }
    }
} finally {
    if ($sw) { $sw.Dispose() }
    foreach ($p in $fakes) { try { if (-not $p.HasExited) { $p.Kill() } } catch {} }
}

# ---------- fim ----------
Start-Sleep -Milliseconds 300
Remove-Item -LiteralPath $TMP -Recurse -Force -ErrorAction SilentlyContinue
if (@($script:logs | Where-Object { $_ -like '*DE VERDADE*' }).Count) { Write-Host 'FALHA: algo chamou a ligação de verdade'; $script:failures++ }
if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`ntudo certo" -ForegroundColor Green
