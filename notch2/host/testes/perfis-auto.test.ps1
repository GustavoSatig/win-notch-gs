# Teste de Perfis > Trocar sozinho (profiles-auto.ps1): quem ganha, escolha manual (vale até um fato mudar, camada do Modo Jogo), esperas (jogo, rede nova,
# rede que some ou pisca, 30 s entre trocas), cada motivo que segura a troca, abertura (monitor novo, Wi-Fi subindo), PC que dormiu no meio da espera,
# nada ligado em repouso, a mensagem da tela, o log sem nomes e o NetworkWatch compilado depois dos tipos do host.
# Relógio, timers, redes e telas falsos; as funções do host são as de verdade e o config.json fica numa pasta temporária.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\perfis-auto.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-perfis-auto-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$env:NOTCH_DATA_DIR = Join-Path $TMP 'dados'   # nunca a pasta de dados de verdade
$DATA = $env:NOTCH_DATA_DIR
$ROOT = Join-Path $TMP 'repo\notch2'
$REQUESTS = Join-Path $TMP 'pedidos'; $REQUEST_MAX_AGE_M = 15
$GAME_FLAG = Join-Path $TMP 'modo-jogo.ativo'
$null = New-Item -ItemType Directory -Force -Path $DATA, $ROOT, $REQUESTS
$script:failures = 0
$script:logged = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $got = $actual -join ','; $want = $expected -join ','
    if ($got -ceq $want) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $want`n      veio:     $got"; $script:failures++ }
}

# ----- o host, com o Windows falso -----
function Write-NotchLog($msg) { $script:logged.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add((ConvertTo-Json $obj -Compress -Depth 5)) }   # mesma profundidade do window.ps1
foreach ($file in 'config.ps1', 'settings-extra.ps1', 'shortcuts.ps1', 'settings.ps1', 'phone-settings.ps1', 'profiles.ps1', 'profiles-auto.ps1') { . (Join-Path $HOST_DIR $file) }
$ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR 'monitors.ps1'), [ref]$null, [ref]$null)
foreach ($fn in $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -in 'ConvertTo-ScreenPlace', 'Add-NotchScreens', 'Save-NotchSection' }, $true)) { . ([scriptblock]::Create($fn.Extent.Text)) }
function Use-NotchSettings { $script:applied++ }
function Update-QueueDispatch { }
$script:monitor = $null; $script:dockFellBack = $false

# Telas
$INTERNAL = @{ key = 'NOTE'; name = 'Tela do note'; internal = $true; primary = $true }
$DELL = @{ key = 'DELL|1'; name = 'Monitor Secreto'; internal = $false; primary = $false }
$LG = @{ key = 'LG|2'; name = 'Outro Monitor'; internal = $false; primary = $false }
$script:screens = @($INTERNAL)
function Get-NotchMonitors { $script:screens }

# Redes
$HOME_NET = '11111111-1111-1111-1111-111111111111'; $WORK_NET = '22222222-2222-2222-2222-222222222222'
$script:online = @(); $script:netReads = 0; $script:netFails = $false
$script:AUTO_NETWORKS = { $script:netReads++; if ($script:netFails) { $null } else { @{ list = [object[]]@($script:online | ForEach-Object { @{ id = $_; name = "Wifi Secreto $($_[0])" } }) } } }
$script:watchers = 0
$script:AUTO_NETWATCH = { $script:watchers++; New-Object psobject | Add-Member -MemberType ScriptMethod -Name Dispose -Value { $script:watchers-- } -PassThru }

# Relógio e timers: Step anda o tempo e dispara, na ordem, o que vencer
$script:clock = 1000.0
$script:AUTO_CLOCK = { $script:clock }
$script:fakeTimers = New-Object System.Collections.ArrayList
$script:AUTO_TIMER = {
    param([scriptblock]$onTick)
    $t = New-Object psobject -Property @{ IsEnabled = $false; Interval = [TimeSpan]::Zero; Due = 0.0; Tick = $onTick }
    $t | Add-Member -MemberType ScriptMethod -Name Start -Value { $this.IsEnabled = $true; $this.Due = $script:clock + $this.Interval.TotalSeconds }
    $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $this.IsEnabled = $false }
    [void]$script:fakeTimers.Add($t)
    $t
}
function Step([double]$seconds) {
    $until = $script:clock + $seconds
    while ($true) {
        $due = @($script:fakeTimers | Where-Object { $_.IsEnabled -and $_.Due -le $until } | Sort-Object Due)
        if (-not $due.Count) { break }
        $script:clock = [math]::Max($script:clock, $due[0].Due)
        $due[0].Due += $due[0].Interval.TotalSeconds
        & $due[0].Tick
    }
    $script:clock = $until
}
# O PC dormiu $seconds: os timers vencidos só disparam ao voltar, atrasados
function Suspend-Pc([double]$seconds) {
    $script:clock += $seconds
    foreach ($t in @($script:fakeTimers | Where-Object { $_.IsEnabled -and $_.Due -le $script:clock })) { $t.Due += $seconds; & $t.Tick }
}
function Get-Running { @($script:fakeTimers | Where-Object { $_.IsEnabled }).Count }

$UTF8 = New-Object System.Text.UTF8Encoding $false
# Um perfil: id de 8 letras, nome e condições. Os ajustes são os mesmos em todos (aqui só importa qual está ligado)
function New-Entry([string]$id, [bool]$game = $false, $monitor = $null, $network = $null) {
    if ($network) { $network = @{ id = $network; nome = 'Rede Secreta' } }
    if ($monitor -and $monitor -ne 'qualquer') { $monitor = @{ chave = $monitor; nome = 'Monitor Secreto' } }
    @{ id = $id; nome = "Nome Secreto $id"; icone = 'home'; ajustes = @{ tamanho = 'M' }; quando = @{ jogo = $game; monitor = $monitor; rede = $network } }
}
function Reset-World {
    $script:uiReady = $true; $script:uiAsleep = $false; $script:uiHidden = $false; $script:panelOpen = $false; $script:keyboardOn = $false; $script:dragging = $false
    $script:fullscreen = $false; $script:fsParked = $false; $script:displayPending = $false; $script:displayTimer = $null; $script:dockOpenTimer = $null
    $script:remotePower = $null; $script:desktopAsk = $null; $script:gameOn = $false
    $script:Reinicio = $false; $script:netFails = $false
    [IO.File]::Delete($GAME_FLAG)
}
# Notch abrindo com o que está no disco (-Reinicio: o host só reiniciou)
function Start-Host([switch]$Restarted) {
    Stop-ProfileAuto
    $script:autoTimers = @{}; $script:fakeTimers.Clear(); $script:noteConfigGood = $null; $script:autoGame = $false
    $script:Reinicio = [bool]$Restarted
    $script:notchSettings = Get-NotchSettings
    Initialize-Profiles
    Select-BootProfile
    Sync-ProfileAuto
}
function Open-With($entries, [string]$active, [string]$fallback = '') {
    if (-not $fallback) { $fallback = $entries[0].id }
    Reset-World
    $script:logged.Clear(); $script:sent.Clear()
    $text = ConvertTo-Json ([ordered]@{ notch = @{ tamanho = 'M' }; perfis = @{ formato = 1; ativo = $active; padrao = $fallback; lista = @($entries) } }) -Depth 12
    [IO.File]::WriteAllText($CONFIG_FILE, $text, $UTF8)
    Start-Host
}
function Get-OnDisk { (([IO.File]::ReadAllText($CONFIG_FILE)) | ConvertFrom-Json).perfis }
function Set-Game([bool]$on) { $script:gameOn = $on; if ($on) { [IO.File]::WriteAllText($GAME_FLAG, '') } else { [IO.File]::Delete($GAME_FLAG) }; Sync-ProfileAuto }
function Set-Online($ids) { $script:online = @($ids); if ($script:autoNetWatch) { Receive-AutoNetwork } }   # como o vigia faz
function Get-Active { $script:profiles.ativo }
function Get-AutoMessage { $script:sent.Clear(); Invoke-ProfileAutoAction ([pscustomobject]@{ type = 'profileAutoAsk' }); $script:sent[-1] | ConvertFrom-Json }
function Send-When([string]$id, $when, $fallback = $false) { $script:sent.Clear(); Invoke-ProfileAutoAction (([ordered]@{ type = 'profileAuto'; id = $id; when = $when; fallback = $fallback } | ConvertTo-Json -Depth 5) | ConvertFrom-Json) }

$HOUSE = 'casa0000'; $JOB = 'trab0000'; $PLAY = 'jogo0000'; $DESK = 'mesa0000'
try {
    # ---------- 1. Quem ganha ----------
    $facts = @{ game = $true; monitors = @(@{ key = 'NOTE'; external = $false }, @{ key = 'DELL|1'; external = $true }); networks = @{ list = @(@{ id = $HOME_NET }) } }
    $none = @{ game = $false; monitors = @(@{ key = 'NOTE'; external = $false }); networks = $null }
    $cases = @(
        , @('jogo ganha de rede com monitor', @((New-Entry 'a0000000' $false 'qualquer' $HOME_NET), (New-Entry 'b0000000' $true)), $facts, 'b0000000 game')
        , @('rede ganha de monitor', @((New-Entry 'a0000000' $false 'qualquer'), (New-Entry 'b0000000' $false $null $HOME_NET)), $facts, 'b0000000 network')
        , @('rede com monitor ganha de rede', @((New-Entry 'a0000000' $false $null $HOME_NET), (New-Entry 'b0000000' $false 'DELL|1' $HOME_NET)), $facts, 'b0000000 network+monitor')
        , @('jogo com monitor ganha de jogo', @((New-Entry 'a0000000' $true), (New-Entry 'b0000000' $true 'qualquer')), $facts, 'b0000000 game+monitor')
        , @('empate: a ordem da lista', @((New-Entry 'a0000000' $false 'DELL|1'), (New-Entry 'b0000000' $false 'qualquer')), $facts, 'a0000000 monitor')
        , @('todas as condições têm de valer', @((New-Entry 'a0000000' $true $null $WORK_NET), (New-Entry 'b0000000' $false 'qualquer')), $facts, 'b0000000 monitor')
        , @('monitor certo, e não qualquer um', @((New-Entry 'a0000000' $false 'LG|2'), (New-Entry 'b0000000')), $facts, '')
        , @('tela do note não é monitor externo', @((New-Entry 'a0000000' $false 'qualquer'), (New-Entry 'b0000000')), $none, '')
        , @('rede desconhecida não casa', @((New-Entry 'a0000000' $false $null $HOME_NET), (New-Entry 'b0000000')), $none, '')
        , @('perfil sem condição nunca ganha', @((New-Entry 'a0000000'), (New-Entry 'b0000000')), $facts, '')
    )
    foreach ($case in $cases) {
        $won = Get-AutoWinner (ConvertTo-ProfileSection @{ ativo = 'a0000000'; padrao = 'a0000000'; lista = $case[1] }) $case[2]
        $text = ''; if ($won) { $text = "$($won.id) $($won.reason)" }
        Check $case[0] $text $case[3]
    }

    # ---------- 2. Sem condição, nada existe ----------
    $script:netReads = 0; $script:screens = @($INTERNAL, $DELL)
    Open-With @((New-Entry $HOUSE), (New-Entry $JOB)) $JOB
    Set-Game $true; Step 60; Set-Game $false; Step 60
    Check 'sem condição: não troca (nem para o padrão), não lê rede, sem vigia e sem timer' @((Get-Active), $script:netReads, $script:watchers, $script:fakeTimers.Count, $script:sent.Count) @($JOB, 0, 0, 0, 0)
    [void](Switch-NotchProfile $HOUSE 'manual')
    Check '... e a escolha manual não fica anotada' @((Get-Active), ($null -eq (Get-OnDisk).escolha)) @($HOUSE, $true)

    # ---------- 3. Modo Jogo ----------
    $script:screens = @($INTERNAL)
    $trio = @((New-Entry $HOUSE), (New-Entry $JOB), (New-Entry $PLAY $true))
    Open-With $trio $HOUSE
    Set-Game $true; Step 1.9; $early = Get-Active; Step 0.2
    Check 'Modo Jogo: troca depois de 2 s' @($early, (Get-Active), (Get-OnDisk).ativo) @($HOUSE, $PLAY, $PLAY)
    Set-Game $false; Step 2.1
    Check '... e volta logo ao desligar (sem os 30 s)' (Get-Active) $HOUSE
    Set-Game $true; Step 1; Set-Game $false; Step 10
    Check 'ligou e desligou em 1 s: não troca' @((Get-Active), (Get-Running)) @($HOUSE, 0)
    [void](Switch-NotchProfile $JOB 'manual'); Step 60
    Check 'escolha manual fica' @((Get-Active), (Get-AutoMessage).reason) @($JOB, 'manual')
    Set-Game $true; Step 3; $during = Get-Active; Set-Game $false; Step 3
    Check 'jogo por cima da escolha manual: volta para ela ao desligar' @($during, (Get-Active), (Get-AutoMessage).reason) @($PLAY, $JOB, 'manual')
    Set-Game $true; Step 3; [void](Switch-NotchProfile $HOUSE 'manual'); Step 60
    Check 'escolha durante o jogo vale enquanto ele durar' @((Get-Active), (Get-OnDisk).escolha.perfil) @($HOUSE, $JOB)
    Start-Host -Restarted; Step 60
    Check '... também se o host reiniciar no meio' (Get-Active) $HOUSE
    Set-Game $false; Step 3
    Check '... e ao desligar volta a de antes do jogo' @((Get-Active), (Get-OnDisk).escolha.sinal.Contains('jogo')) @($JOB, $false)
    Open-With $trio $HOUSE
    Set-Game $true; Step 3; [void](Switch-NotchProfile $JOB 'manual'); Step 5; [void](Switch-NotchProfile $PLAY 'manual'); Step 5; Set-Game $false; Step 3
    Check 'escolheu outro no jogo e voltou para o do jogo: ao desligar, o padrão, sem escolha guardada' @((Get-Active), ($null -eq (Get-OnDisk).escolha)) @($HOUSE, $true)
    Open-With $trio $HOUSE
    Set-Game $true; Step 3; Start-Host -Restarted; Step 60
    Check 'reinício no meio do jogo: continua no perfil do jogo' (Get-Active) $PLAY
    [IO.File]::Delete($GAME_FLAG); $script:gameOn = $false; Start-Host; Step 3
    Check 'Modo Jogo desligou com o notch fechado: abre no padrão' (Get-Active) $HOUSE

    # ---------- 4. Monitor (mudar de tela reinicia o host) ----------
    $pair = @((New-Entry $HOUSE), (New-Entry $JOB), (New-Entry $DESK $false 'qualquer'))
    Open-With $pair $HOUSE
    $script:applied = 0; $script:sent.Clear(); $script:screens = @($INTERNAL, $DELL); Start-Host -Restarted
    Check 'monitor novo: já abre no perfil dele, sem aplicar nem mandar nada antes de desenhar' @((Get-Active), $script:applied, $script:sent.Count, (Get-OnDisk).ativo) @($DESK, 0, 0, $DESK)
    Check '... motivo' (Get-AutoMessage).reason 'monitor'
    [void](Switch-NotchProfile $JOB 'manual'); Start-Host -Restarted; Step 60
    Check 'escolha manual com o monitor ligado: vale depois de reiniciar' (Get-Active) $JOB
    $script:screens = @($INTERNAL); Start-Host -Restarted
    Check '... até o monitor sair' @((Get-Active), ($null -eq (Get-OnDisk).escolha)) @($HOUSE, $true)
    [void](Switch-NotchProfile $DESK 'manual'); $script:screens = @($INTERNAL, $DELL); Start-Host -Restarted
    Check 'escolha vencida com o perfil certo já ligado: sai do disco mesmo sem troca' @((Get-Active), ($null -eq (Get-OnDisk).escolha)) @($DESK, $true)
    $script:screens = @(@{ key = 'principal'; name = ''; primary = $true }); Open-With $pair $HOUSE
    Check 'tela de reserva (o C# não compilou): não vale como externa' (Get-Active) $HOUSE
    $script:screens = @($INTERNAL, $LG); Open-With @((New-Entry $HOUSE), (New-Entry $DESK $false 'DELL|1')) $HOUSE
    Check 'monitor escolhido não é este' (Get-Active) $HOUSE
    $script:screens = @($INTERNAL)

    # ---------- 5. Rede ----------
    $nets = @((New-Entry $HOUSE), (New-Entry $JOB $false $null $WORK_NET), (New-Entry $DESK $false 'qualquer'))
    $script:online = @($HOME_NET)
    Open-With $nets $HOUSE
    Step 40
    Check 'com condição de rede: o vigia de pé e nenhum timer em repouso' @((Get-Active), $script:watchers, (Get-Running)) @($HOUSE, 1, 0)
    Set-Online $WORK_NET; Step 4.9; $early = Get-Active; Step 0.2
    Check 'rede nova: troca depois de 5 s' @($early, (Get-Active)) @($HOUSE, $JOB)
    Step 60; Set-Online @(); Step 10; Set-Online $WORK_NET; Step 60
    Check 'rede que pisca por 10 s não troca' @((Get-Active), (Get-Running), @($script:logged -like 'Perfil * ligado*').Count) @($JOB, 0, 1)
    Set-Online @(); Step 29; $early = Get-Active; Step 2
    Check 'rede que sumiu: troca depois de 30 s' @($early, (Get-Active)) @($JOB, $HOUSE)
    Set-Online $WORK_NET; Step 6
    Check '30 s entre duas trocas sozinhas: espera' @((Get-Active), (Get-AutoMessage).holding) @($HOUSE, 'interval')
    Step 20; $early = Get-Active; Step 6
    Check '... e troca ao completar' @($early, (Get-Active), (Get-Running)) @($HOUSE, $JOB, 0)
    Set-Online $HOME_NET; Step 60; $script:panelOpen = $true; Set-Online $WORK_NET; Step 10; $held = (Get-AutoMessage).holding; Set-Online $HOME_NET; Step 31; $script:panelOpen = $false; Step 10
    Check 'pendência que perde o sentido some' @($held, (Get-Active), (Get-Running), ($null -eq (Get-AutoMessage).holding)) @('panel', $HOUSE, 0, $true)
    Set-Online @($HOME_NET, '33333333-3333-3333-3333-333333333333')
    Check 'rede que nenhuma condição usa: nem arma timer' (Get-Running) 0

    [void](Switch-NotchProfile $DESK 'manual'); Step 60; $stays = Get-Active; Set-Online @(); Step 60
    Check 'escolha manual vale até a rede das condições mudar' @($stays, (Get-Active)) @($DESK, $DESK)
    Set-Online $WORK_NET; Step 40
    Check '... e aí troca' @((Get-Active), ($null -eq (Get-OnDisk).escolha)) @($JOB, $true)
    Set-Online $HOME_NET; Step 2; [void](Switch-NotchProfile $DESK 'manual'); Step 60
    Check 'escolha feita no meio da espera da rede vale para a rede de agora' (Get-Active) $DESK
    Set-Online $WORK_NET; Step 2; Suspend-Pc 3600; $woke = Get-Active; $script:online = @($HOME_NET); Step 31
    Check 'PC dormiu no meio da espera: recomeça e confere a rede de novo' @($woke, (Get-Active), (Get-Running)) @($DESK, $DESK, 0)

    # abertura com o Wi-Fi subindo
    $script:online = @(); Open-With $nets $JOB
    $first = Get-Active; $why = (Get-AutoMessage).holding; Step 10; Set-Online $WORK_NET; Step 60
    Check 'abriu com o Wi-Fi subindo: fica o perfil salvo' @($first, $why, (Get-Active), @($script:logged -like 'Perfil * ligado*').Count) @($JOB, 'network', $JOB, 0)
    $script:online = @(); Open-With $nets $JOB; Step 29; $early = Get-Active; Step 2
    Check '... e sem rede nenhuma, o padrão em 30 s' @($early, (Get-Active)) @($JOB, $HOUSE)
    $script:online = @(); Open-With $nets $HOUSE; [void](Switch-NotchProfile $DESK 'manual'); $mark = (Get-OnDisk).escolha.sinal; Set-Online $WORK_NET; Step 60
    Check 'escolha feita com a rede subindo: vale para a que subiu' @($mark, (Get-Active), (Get-OnDisk).escolha.sinal.StartsWith('s;')) @('?', $DESK, $true)
    $script:online = @($WORK_NET); Open-With $nets $HOUSE
    Check 'abriu já na rede: troca antes de desenhar' (Get-Active) $JOB
    $script:netFails = $true; $script:autoNetWaitFor = $null; Receive-AutoNetwork; Step 60
    Check 'Windows não deixou ler: fica o que se sabia' @((Get-Active), (Get-Running)) @($JOB, 0)
    Open-With $nets $JOB; $script:netFails = $true; Start-Host; Step 31
    Check 'nunca deu para ler: depois de 30 s as condições de rede não casam' @((Get-Active), (Get-Running)) @($HOUSE, 0)
    $script:netFails = $false

    # ---------- 6. O que segura ----------
    $script:online = @()
    $holds = [ordered]@{
        fullscreen = @({ $script:fullscreen = $true }, { $script:fullscreen = $false }); parked = @({ $script:fsParked = $true }, { $script:fsParked = $false })
        ui = @({ $script:uiReady = $false }, { $script:uiReady = $true }); sleep = @({ $script:uiAsleep = $true }, { $script:uiAsleep = $false })
        displays = @({ $script:displayPending = $true }, { $script:displayPending = $false }); panel = @({ $script:panelOpen = $true }, { $script:panelOpen = $false })
        keyboard = @({ $script:keyboardOn = $true }, { $script:keyboardOn = $false }); drag = @({ $script:dragging = $true }, { $script:dragging = $false })
        dock = @({ $script:dockOpenTimer = @{ IsEnabled = $true } }, { $script:dockOpenTimer = $null }); power = @({ $script:remotePower = @{ a = 1 } }, { $script:remotePower = $null })
        ask = @({ [IO.File]::WriteAllText("$REQUESTS\um.json", '{}') }, { [IO.File]::Delete("$REQUESTS\um.json") })
    }
    foreach ($hold in $holds.Keys) {
        Open-With $trio $HOUSE
        . $holds[$hold][0]
        Set-Game $true; Step 9
        $held = Get-Active; $why = (Get-AutoMessage).holding; $ticking = Get-Running
        . $holds[$hold][1]
        Sync-ProfileAuto; Step 2.1
        Check "segura: $hold" @($held, $why, $ticking, (Get-Active), (Get-Running)) @($HOUSE, $hold, $(if ($hold -in 'fullscreen', 'parked') { 0 } else { 1 }), $PLAY, 0)
    }
    Open-With $trio $HOUSE; $script:uiHidden = $true; Set-Game $true; Step 3
    Check 'segura: interface escondida' @((Get-Active), (Get-AutoMessage).holding) @($HOUSE, 'sleep')
    Open-With $trio $HOUSE; $script:desktopAsk = @{ Current = @{ id = 1 } }; Set-Game $true; Step 3
    Check 'segura: pergunta do Claude Desktop' @((Get-Active), (Get-AutoMessage).holding) @($HOUSE, 'ask')
    Open-With $trio $HOUSE; [IO.File]::WriteAllText("$REQUESTS\velho.json", '{}'); [IO.File]::SetLastWriteTimeUtc("$REQUESTS\velho.json", [DateTime]::UtcNow.AddMinutes(-16)); Set-Game $true; Step 3
    Check 'pedido órfão não segura' (Get-Active) $PLAY
    [IO.File]::Delete("$REQUESTS\velho.json")
    Open-With $trio $HOUSE; $script:panelOpen = $true; Set-Game $true; Step 9; Set-Game $false; Step 9; $script:panelOpen = $false; Step 9
    Check 'jogo acabou com a troca pendente: não troca' @((Get-Active), (Get-Running)) @($HOUSE, 0)
    $script:online = @($HOME_NET); Open-With $nets $HOUSE; $script:netReads = 0; $script:fullscreen = $true; Sync-ProfileAuto; Set-Online $WORK_NET; Step 60
    $quiet = @((Get-Active), (Get-Running), $script:netReads); $script:fullscreen = $false; Sync-ProfileAuto; Step 6
    Check 'rede mudou em tela cheia: nem lê; ao sair, espera e troca' @($quiet + (Get-Active)) @($HOUSE, 0, 0, $JOB)

    # ---------- 7. A tela ----------
    $script:screens = @($INTERNAL, $DELL); $script:online = @($HOME_NET)
    Open-With @((New-Entry $HOUSE), (New-Entry $JOB)) $HOUSE
    $m = Get-AutoMessage; $raw = $script:sent[-1]
    Check 'sem condição: só o que dá para escolher' @($m.monitors.Count, $m.monitors[0].key, $m.networks.Count, $m.networks[0].id, ($null -eq $m.reason), ($null -eq $m.holding), $script:watchers) @(1, 'DELL|1', 1, $HOME_NET, $true, $true, 0)
    Check '... JSON sem {} nem objeto cortado' @($raw.Contains('{}'), $raw.Contains('System.'), $raw.Contains('@{')) @($false, $false, $false)
    Send-When $JOB @{ game = $false; monitor = 'any'; network = $null }; Step 3
    Check 'condição nova que já casa: troca para o perfil dela' @((Get-Active), (Get-OnDisk).lista[1].quando.monitor) @($JOB, 'qualquer')
    Send-When $HOUSE @{ game = $false; monitor = 'DELL|1'; network = $HOME_NET }; Step 60
    Check 'chave do monitor e rede de agora viram condição guardada com o nome' @((Get-Active), (Get-OnDisk).lista[0].quando.monitor.chave, (Get-OnDisk).lista[0].quando.rede.id, $script:watchers) @($HOUSE, 'DELL|1', $HOME_NET, 1)
    $script:online = @(); $script:screens = @($INTERNAL); Start-Host -Restarted; Step 60
    Send-When $HOUSE @{ game = $true; monitor = 'DELL|1'; network = 'keep' }
    $w = (Get-OnDisk).lista[0].quando
    Check 'monitor e rede guardados ficam mesmo desligados; keep mantém a rede' @($w.jogo, $w.monitor.chave, $w.rede.id) @($true, 'DELL|1', $HOME_NET)
    Send-When $HOUSE @{ game = 'sim'; monitor = 'NAO|1'; network = 'inventada' }
    $w = (Get-OnDisk).lista[0].quando
    Check 'valor desconhecido mantém o guardado' @($w.jogo, $w.monitor.chave, $w.rede.id) @($true, 'DELL|1', $HOME_NET)
    $was = Get-Active; Send-When $was @{ game = $false; monitor = $null; network = $null }; Step 60
    Check 'mexer nas condições não tira a pessoa do perfil de agora' (Get-Active) $was
    Send-When 'naoexist' @{ game = $true; monitor = $null; network = $null }
    Check 'perfil que não existe: erro na lista' (@($script:sent | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.type -eq 'profiles' })[-1].error) 'missing'
    Send-When $HOUSE $null
    Check '... e pedido sem condições também' (@($script:sent | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.type -eq 'profiles' })[-1].error) 'missing'
    Send-When $HOUSE @{ game = $false; monitor = $null; network = $null }; Send-When $JOB @{ game = $false; monitor = $null; network = $null }; Step 60
    Check 'tirou a última condição: sem vigia, sem timer, sem escolha' @($script:watchers, (Get-Running), ($null -eq (Get-OnDisk).escolha), ($null -eq $script:autoNetFacts)) @(0, 0, $true, $true)
    Send-When $JOB @{ game = $true; monitor = $null; network = $null } $true
    Check '"usar quando nada casar" passa para o outro' (Get-OnDisk).padrao $JOB
    Send-When $JOB @{ game = $true; monitor = $null; network = $null } $false
    Check '... e desmarcar não tira: sempre há um' (Get-OnDisk).padrao $JOB

    Open-With @((New-Entry $HOUSE), (New-Entry $JOB), (New-Entry $PLAY $true), (New-Entry $DESK $false 'DELL|1')) $HOUSE
    [void](Switch-NotchProfile $JOB 'manual'); [void](Remove-NotchProfile $DESK); Step 60; Start-Host -Restarted; Step 60
    Check 'apagar outro perfil não derruba a escolha manual' (Get-Active) $JOB

    # ---------- 8. Fechar, log e arquivo ----------
    $script:online = @($HOME_NET); Open-With $nets $HOUSE; Set-Online $WORK_NET; $armed = Get-Running; Stop-ProfileAuto
    Check 'fechar o notch para timers e vigia' @($armed, (Get-Running), $script:watchers) @(1, 0, 0)
    foreach ($bad in '', 'x', '+jogo:', '-+jogo:naoexist', 's;zz', 's;=;;=1', '?+jogo:') {
        Open-With $trio $HOUSE
        $script:profiles['escolha'] = [ordered]@{ perfil = $JOB; sinal = $bad }; Save-NoteConfigSections ([ordered]@{ perfis = $script:profiles }); $script:logged.Clear()
        Start-Host; Step 60; Set-Game $true; Step 3; $played = Get-Active; Set-Game $false; Step 3
        Check "sinal estragado '$bad': segue funcionando" @($played, ((Get-Active) -in $HOUSE, $JOB), @($script:logged -like '*Exception*').Count) @($PLAY, $true, 0)
    }
    $lines = @(foreach ($case in 1) {
        Open-With @((New-Entry $HOUSE), (New-Entry $JOB $false 'DELL|1' $WORK_NET), (New-Entry $PLAY $true)) $HOUSE
        $script:screens = @($INTERNAL, $DELL); Start-Host -Restarted; Set-Online $WORK_NET; Step 6; [void](Get-AutoMessage); Set-Game $true; Step 3; [void](Switch-NotchProfile $HOUSE 'manual'); Set-Game $false; Step 3
        $script:AUTO_NETWATCH = { throw 'Wifi Secreto' }; Stop-ProfileAuto; Receive-AutoNetwork
        $script:logged
    }) -join "`n"
    Check 'log: ids de perfil e motivo; nunca nome nem id de rede, nome de monitor ou de perfil' @(($lines -match 'ligado'), ($lines -match 'Secret'), $lines.Contains($WORK_NET), $lines.Contains('DELL')) @($true, $false, $false, $false)
    $signal = Get-AutoSignal $script:profiles (Get-AutoFacts)
    Check 'o sinal guarda os fatos em resumo, sem id de rede nem chave de monitor' @(($signal -cmatch '^s(;[0-9a-f]{8}=[01]){2}\z'), $signal.Contains('2222'), $signal.Contains('DELL')) @($true, $false, $false)

    # ---------- 9. NetworkWatch, compilado depois dos tipos do host, e a leitura real das redes (só leitura) ----------
    $probe = Join-Path $TMP 'vigia.ps1'
    [IO.File]::WriteAllText($probe, @"
`$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText('$HOST_DIR\native.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\watchers.cs')) -ReferencedAssemblies WindowsBase
`$dispatcher = [Windows.Threading.Dispatcher]::CurrentDispatcher
`$script:calls = 0
`$watch = New-Object Notch2.NetworkWatch(`$dispatcher, [Action]{ `$script:calls++ })
`$notify = `$watch.GetType().GetMethod('Notify', [Reflection.BindingFlags]'NonPublic, Instance')
function Wait-Dispatcher([int]`$ms) {
    `$frame = New-Object Windows.Threading.DispatcherFrame
    `$timer = New-Object Windows.Threading.DispatcherTimer; `$timer.Interval = [TimeSpan]::FromMilliseconds(`$ms)
    `$timer.Add_Tick({ `$timer.Stop(); `$frame.Continue = `$false }.GetNewClosure()); `$timer.Start()
    [Windows.Threading.Dispatcher]::PushFrame(`$frame)
}
1..5 | ForEach-Object { [void]`$notify.Invoke(`$watch, @()) }
Wait-Dispatcher 1600
`$joined = `$script:calls
[void]`$notify.Invoke(`$watch, @()); `$watch.Dispose()
Wait-Dispatcher 1400
"`$joined `$(`$script:calls - `$joined)"
"@, (New-Object Text.UTF8Encoding $true))
    Check 'NetworkWatch: cinco avisos viram um; fechado, não avisa mais' (& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $probe) '1 0'
    $NOT_PHYSICAL = [regex]::Match([IO.File]::ReadAllText((Join-Path $HOST_DIR 'network.ps1')), "(?m)^\`$NOT_PHYSICAL\s*=\s*'([^']+)'").Groups[1].Value
    $script:logged.Clear(); $real = Read-AutoNetworks
    Check 'leitura real das redes: lista (mesmo vazia), só com id de 36 letras' @(($NOT_PHYSICAL.Length -gt 0), ($null -ne $real), @($real.list | Where-Object { $_.id.Length -ne 36 -or -not $_.name }).Count) @($true, $true, 0)
} catch {
    Write-Host "FALHA o teste parou no meio: $_`n$($_.ScriptStackTrace)"; $script:failures++
} finally {
    Remove-Item -LiteralPath $TMP -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'Tudo certo' -ForegroundColor Green
exit 0
