# Teste dos pacotes Jogos e Trabalho (Ajustes › Geral, "pacotes" do config.json): leitura e gravação da chave, capacidades (e o cache delas),
# módulos e mensagens, Modo Jogo, FPS e VPN, e as proteções que não dependem de pacote (anti-cheat, processos protegidos).
# Funções reais do host com o Windows falso; config.json numa pasta temporária. Nenhum script, sessão de eventos, VPN, placa ou atalho de verdade.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\pacotes.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-pacotes-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$env:NOTCH_DATA_DIR = Join-Path $TMP 'dados'   # nunca a pasta de dados de verdade
$DATA = $env:NOTCH_DATA_DIR
$ROOT = Join-Path $TMP 'repo\notch2'
$VERSION = 'teste'
$null = New-Item -ItemType Directory -Force -Path $DATA, $ROOT
$script:failures = 0
$script:calls = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]

function Check([string]$name, $actual, $expected) {
    $got = $actual -join ','; $want = $expected -join ','
    if ($got -ceq $want) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $want`n      veio:     $got"; $script:failures++ }
}
function Take-Calls { $c = $script:calls.ToArray(); $script:calls.Clear(); $c }
function Import-HostFunctions([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $texts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text })
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}

# ----- o host, com o Windows falso -----
Add-Type -AssemblyName WindowsBase
function Write-NotchLog($msg) { $script:calls.Add("log:$msg") }
function Send-ToUi($obj) { $script:sent.Add((ConvertTo-Json $obj -Compress -Depth 6 | ConvertFrom-Json)) }
. (Join-Path $HOST_DIR 'config.ps1')
. (Join-Path $HOST_DIR 'settings-extra.ps1')
. (Join-Path $HOST_DIR 'shortcuts.ps1')
. (Join-Path $HOST_DIR 'settings.ps1')
. (Join-Path $HOST_DIR 'capabilities.ps1')
. (Join-Path $HOST_DIR 'modules.ps1')
. (Join-Path $HOST_DIR 'game.ps1')
. (Join-Path $HOST_DIR 'fps.ps1')
. (Join-Path $HOST_DIR 'vpn.ps1')
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'monitors.ps1') @('ConvertTo-ScreenPlace', 'Add-NotchScreens', 'Save-NotchSection'))) { . $fnBlock }
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'device.ps1') @('Invoke-DeviceAction', 'Test-Running'))) { . $fnBlock }

# o que o Use-NotchSettings aplica: aqui só a parte dos pacotes
foreach ($fn in 'Set-NotchZoom', 'Sync-TaskbarHidden', 'Sync-DockReserve', 'Sync-DockWindow', 'Sync-WinKey', 'Sync-KeyOsd', 'Sync-Watchdog', 'Sync-NotchModules', 'Update-QueueDispatch', 'Update-NotificationBadges', 'Sync-TraySpy') {
    Set-Item -Path "function:script:$fn" -Value { }
}
function Sync-GameKey { $script:calls.Add('Sync-GameKey') }
function Sync-GameAsk { $script:calls.Add('Sync-GameAsk') }
function Send-Controls { }
function Send-MiniPower { }
function New-FakeTimer {
    New-Object psobject | Add-Member -MemberType ScriptMethod -Name Start -Value { } -PassThru | Add-Member -MemberType ScriptMethod -Name Stop -Value { } -PassThru
}
$miniSystemTimer = New-FakeTimer; $miniPowerTimer = New-FakeTimer
$win = $null

# Modo Jogo: script e marca falsos (nada roda)
$GAME_FLAG = Join-Path $DATA 'modo-jogo.ativo'
$SCRIPTS = $null
$script:gameProc = $null
function Start-NoteScript($file, [string[]]$arguments = @()) { $script:calls.Add("script:$file"); $null }

# VPN: leitores falsos (nenhuma placa de verdade)
$script:nicReads = 0
$script:appReads = 0
$script:VPN_READERS.nics = { $script:nicReads++; @([pscustomobject]@{ Id = '{A}'; Name = 'Ethernet 2'; Description = 'Fortinet Virtual Ethernet Adapter (NDIS 6.30)'; Type = 'Ethernet'; Status = 'Up' }) }
$script:VPN_READERS.appPath = { param($client) $script:appReads++; $null }

# Detectores falsos: contam quantas vezes rodaram
$script:detects = @{}
foreach ($name in @($CAPABILITY_DETECTORS.Keys)) {
    $CAPABILITY_DETECTORS[$name] = [scriptblock]::Create("`$script:detects['$name'] = [int]`$script:detects['$name'] + 1; `$true")
}

$UTF8 = New-Object System.Text.UTF8Encoding $false
function Set-ConfigText([string]$text) { [IO.File]::WriteAllText($CONFIG_FILE, $text, $UTF8); $script:noteConfigGood = $null }
function Get-Saved { [IO.File]::ReadAllText($CONFIG_FILE) | ConvertFrom-Json }
# Abre o host com esse config: lê os ajustes e aplica uma vez, como o notch2.ps1
function Open-Notch([string]$text) {
    if ($null -eq $text -or $text -eq '') { Remove-Item -LiteralPath $CONFIG_FILE -ErrorAction SilentlyContinue; $script:noteConfigGood = $null } else { Set-ConfigText $text }
    $script:capsCache = @{}; $script:packsApplied = $null; $script:gameProc = $null; $script:gameOn = $false; $script:fullscreen = $false; $script:uiReady = $true
    $script:notchSettings = Get-NotchSettings
    Use-NotchSettings
    $script:calls.Clear(); $script:sent.Clear()
}
# O que a interface mandaria de volta, com os pacotes trocados
function Get-Echo { $script:sent.Clear(); Send-NotchSettings; $echo = @($script:sent | Where-Object { $_.type -eq 'notchConfig' })[-1]; $script:sent.Clear(); $echo }
function Save-Packs([bool]$games, [bool]$work) { $echo = Get-Echo; $echo.packs.games = $games; $echo.packs.work = $work; Save-NotchSettings $echo }
function Get-Packs { @($script:notchSettings.pacotes.jogos, $script:notchSettings.pacotes.trabalho) }
function Get-Flat($settings) { $copy = [ordered]@{}; foreach ($e in $settings.GetEnumerator()) { if ($e.Key -ne 'pacotes') { $copy[$e.Key] = $e.Value } }; ConvertTo-Json $copy -Compress -Depth 8 }

try {
    # ---------- 1. Leitura: só o booleano false desliga ----------
    foreach ($case in @(
        @('ausente', $null), @('null', (ConvertFrom-Json '{"jogos":null,"trabalho":null}')), @('texto "não"', (ConvertFrom-Json '{"jogos":"não","trabalho":"não"}')),
        @('número 1', (ConvertFrom-Json '{"jogos":1,"trabalho":0}')), @('lista vazia', (ConvertFrom-Json '{"jogos":[],"trabalho":[]}')), @('seção que não é objeto', 'x'))) {
        $p = ConvertTo-PackSettings $case[1]
        Check "leitura: $($case[0]) = os dois ligados" @($p.jogos, $p.trabalho) @($true, $true)
    }
    $p = ConvertTo-PackSettings (ConvertFrom-Json '{"jogos":false,"trabalho":false}')
    Check 'leitura: false desliga' @($p.jogos, $p.trabalho) @($false, $false)
    Open-Notch '{ "notch": { "pacotes": { "jogos": false } } }'
    Check 'config: pacotes lido do arquivo' (Get-Packs) @($false, $true)
    Check 'interface: packs { games, work }' @((Get-Echo).packs.games, (Get-Echo).packs.work) @($false, $true)
    # config mínimo, como o instalador grava: o resto fica igual a config inexistente
    $minimal = Get-Flat $script:notchSettings
    Open-Notch ''
    Check 'config só com pacotes lê igual a config inexistente em todo o resto' $minimal (Get-Flat $script:notchSettings)
    Check 'sem config: os dois ligados' (Get-Packs) @($true, $true)

    # ---------- 2. notchConfigSave sem packs (ou inválido) mantém o salvo ----------
    Open-Notch '{ "notch": { "modo": "notch", "pacotes": { "jogos": false, "trabalho": false } } }'
    $echo = Get-Echo; $echo.PSObject.Properties.Remove('packs'); Save-NotchSettings $echo
    Check 'notchConfigSave sem packs: mantém o salvo' (Get-Packs) @($false, $false)
    $echo = Get-Echo; $echo.packs = [pscustomobject]@{ games = 'sim'; work = 1 }; Save-NotchSettings $echo
    Check 'notchConfigSave com valor inválido: mantém o salvo' (Get-Packs) @($false, $false)
    Save-Packs $true $false
    Check 'notchConfigSave com booleanos: grava' @((Get-Saved).notch.pacotes.jogos, (Get-Saved).notch.pacotes.trabalho) @($true, $false)

    # ---------- 3. Capacidades: a camada do pacote e o cache ----------
    Open-Notch '{ "notch": { "modo": "notch", "modulos": { "docker": false } } }'
    $script:detects = @{}
    Check 'ligados: gameMode, fps, docker, work e vpn verdadeiros' @((Test-Capability 'gameMode'), (Test-Capability 'fps'), (Test-Capability 'docker'), (Test-Capability 'work'), (Test-Capability 'vpn')) @($true, $true, $true, $true, $true)
    Check 'detectores rodaram uma vez' @($script:detects['docker'], $script:detects['vpn']) @(1, 1)
    Save-Packs $false $true
    $caps = Get-HostCapabilities
    Check 'Jogos desligado: gameMode e fps falsos; Trabalho como antes' @($caps.gameMode, $caps.fps, $caps.docker, $caps.work, $caps.vpn) @($false, $false, $true, $true, $true)
    Save-Packs $true $false
    $caps = Get-HostCapabilities
    Check 'Trabalho desligado: work, docker e vpn falsos; Jogos como antes' @($caps.gameMode, $caps.fps, $caps.docker, $caps.work, $caps.vpn) @($true, $true, $false, $false, $false)
    Check 'o false do pacote não entra no cache' @($script:capsCache['docker'], $script:capsCache['vpn']) @($true, $true)
    Check 'capacidade que não é de pacote não muda' @((Test-Capability 'bluetooth'), (Test-Capability 'printer')) @($true, $true)
    Save-Packs $true $true
    Check 'religar devolve o valor detectado sem rodar o detector de novo' @((Test-Capability 'docker'), (Test-Capability 'work'), (Test-Capability 'vpn'), $script:detects['docker'], $script:detects['vpn']) @($true, $true, $true, 1, 1)
    Check 'modulos.docker desligado e modulos.trabalho ligado: iguais depois de desligar e religar' @((Get-Saved).notch.modulos.docker, (Get-Saved).notch.modulos.trabalho, (Test-ModuleOn 'docker'), (Test-ModuleOn 'trabalho')) @($false, $true, $false, $true)
    Save-Packs $false $false
    Check 'os dois desligados: nenhuma capacidade de pacote' @(@($PACK_CAPABILITY.Keys | Where-Object { Test-Capability $_ }).Count) 0

    # ---------- 4. Mensagens da interface ----------
    $work = 'vpnWatch', 'vpnOpenApp', 'vpnConnect', 'vpnDisconnect', 'vpnCancel', 'dockerWatch', 'dockerAction', 'dockerCheck', 'workWatch', 'workRefresh', 'workOpen'
    Save-Packs $true $false
    $script:notchSettings.modulos.docker = $true
    Check 'Trabalho desligado: vpn*, docker* e work* ignoradas' (@($work | Where-Object { -not (Test-ModuleBlocked $_) }).Count) 0
    Check '... as outras passam' @((Test-ModuleBlocked 'media'), (Test-ModuleBlocked 'appsWatch'), (Test-ModuleBlocked 'tailscaleSet')) @($false, $false, $false)
    Save-Packs $true $true
    Check 'Trabalho ligado: aceitas de novo' (@($work | Where-Object { Test-ModuleBlocked $_ }).Count) 0

    # ---------- 5. Modo Jogo ----------
    Open-Notch '{ "notch": { "modo": "notch" } }'
    [IO.File]::WriteAllText($GAME_FLAG, '')
    Save-Packs $false $true
    Check 'desligar Jogos com o Modo Jogo ativo: roda o modo-normal.ps1 uma vez' @($script:calls | Where-Object { $_ -like 'script:*' }) @('script:modo-normal.ps1')
    Check '... e reavalia o atalho e o cartão "Vai jogar?"' @(($script:calls -contains 'Sync-GameKey'), ($script:calls -contains 'Sync-GameAsk')) @($true, $true)
    Check '... e reenvia as capacidades (gameMode falso)' @(@($script:sent | Where-Object { $_.type -eq 'capabilities' }).Count, @($script:sent | Where-Object { $_.type -eq 'capabilities' })[-1].caps.gameMode) @(1, $false)
    $script:calls.Clear(); $script:sent.Clear()
    Use-NotchSettings
    Check 'aplicar de novo sem mudança: nada roda' @(@($script:calls | Where-Object { $_ -like 'script:*' -or $_ -like 'Sync-*' }).Count, @($script:sent | Where-Object { $_.type -eq 'capabilities' }).Count) @(0, 0)
    $script:calls.Clear()
    Invoke-DeviceAction ([pscustomobject]@{ type = 'gameMode'; on = $true })
    Check 'Jogos desligado: ligar o Modo Jogo é recusado' @($script:calls | Where-Object { $_ -like 'script:*' }).Count 0
    Invoke-DeviceAction ([pscustomobject]@{ type = 'gameMode'; on = $false })
    Check '... sair continua valendo (Modo Jogo ligado por fora)' @($script:calls | Where-Object { $_ -like 'script:*' }) @('script:modo-normal.ps1')

    Remove-Item -LiteralPath $GAME_FLAG
    Open-Notch '{ "notch": { "modo": "notch" } }'
    Save-Packs $false $true
    Check 'desligar Jogos sem a marca: nenhum script' @($script:calls | Where-Object { $_ -like 'script:*' }).Count 0

    [IO.File]::WriteAllText($GAME_FLAG, '')
    Open-Notch '{ "notch": { "modo": "notch", "pacotes": { "jogos": false } } }'
    $script:calls.Clear(); $script:packsApplied = $null; Use-NotchSettings
    Check 'abrir o host com Jogos desligado e a marca: nenhum script' @($script:calls | Where-Object { $_ -like 'script:*' }).Count 0

    Open-Notch '{ "notch": { "modo": "notch" } }'
    $script:gameProc = [pscustomobject]@{ HasExited = $false }
    Save-Packs $false $true
    Check 'script do Modo Jogo rodando: o pacote Jogos continua ligado' @((Get-Packs)[0], (Get-Saved).notch.pacotes.jogos) @($true, $true)
    Check '... a chave volta ligada na tela' @(@($script:sent | Where-Object { $_.type -eq 'notchConfig' })[-1].packs.games) @($true)
    Check '... com o motivo no log e sem outro script' @(($script:calls -contains 'log:Pacote Jogos: Modo Jogo mudando agora, continua ligado'), @($script:calls | Where-Object { $_ -like 'script:*' }).Count) @($true, 0)
    Save-Packs $true $false
    Check 'script rodando não segura o pacote Trabalho' (Get-Packs) @($true, $false)
    $script:gameProc = $null
    Remove-Item -LiteralPath $GAME_FLAG

    # ---------- 6. VPN ----------
    Open-Notch '{ "notch": { "modo": "notch", "pacotes": { "trabalho": false } } }'
    $script:nicReads = 0; $script:appReads = 0; $script:vpnActive = $null
    $count = Get-VpnActiveCount -Force
    Check 'Trabalho desligado: contagem 0 sem ler as placas' @($count.count, @($count.labels).Count, $script:nicReads) @(0, 0, 0)
    Start-VpnDropWatch
    Check '... e o vigia de queda nem procura o app' @($script:appReads, ($null -eq $script:vpnDrop)) @(0, $true)
    $script:vpnWatching = $true
    Save-Packs $true $true
    $count = Get-VpnActiveCount
    Check 'religar: relê as placas e procura os apps para o vigia' @($count.count, ($script:nicReads -gt 0), ($script:appReads -gt 0)) @(1, $true, $true)
    $script:vpnWatching = $true; $script:vpnPending = @{ openvpn = @{ action = 'connect' } }
    Save-Packs $true $false
    Check 'desligar Trabalho: a lista para de ser lida e nenhum pedido fica pendente' @($script:vpnWatching, $script:vpnPending.Count) @($false, 0)

    # ---------- 7. FPS: o pacote não mexe no que o sono e a tela cheia usam ----------
    $NOT_GAMES = @()
    $script:fpsDenied = $false; $script:anticheatPause = $false; $script:stateWatch = $null
    function script:New-Object {
        param([Parameter(Position = 0)][string]$TypeName, [Parameter(ValueFromRemainingArguments = $true)]$Rest)
        if ($TypeName -eq 'Notch2.FpsMeter') { $script:calls.Add('new:FpsMeter'); return [pscustomobject]@{ TargetPid = 0 } }
        Microsoft.PowerShell.Utility\New-Object -TypeName $TypeName -ArgumentList $Rest
    }
    try {
        Open-Notch '{ "notch": { "modo": "notch", "pacotes": { "jogos": false } } }'
        $script:fpsMeter = $null; $script:fpsRun = $null; $script:fsGame = $false
        Start-GameRun
        Check 'Jogos desligado: a tela cheia ainda marca o jogo, sem medidor' @($script:fsGame, ($null -eq $script:fpsMeter), ($null -eq $script:fpsRun), @($script:calls | Where-Object { $_ -eq 'new:FpsMeter' }).Count) @($true, $true, $true, 0)
        Check '... e Start-FpsMeter devolve falso' (Start-FpsMeter) $false
        Open-Notch '{ "notch": { "modo": "notch" } }'
        $script:fpsMeter = $null; $script:fsGame = $false
        Start-GameRun
        Check 'Jogos ligado: mede como antes' @($script:fsGame, ($null -ne $script:fpsRun), @($script:calls | Where-Object { $_ -eq 'new:FpsMeter' }).Count) @($true, $true, 1)
        $script:notchSettings.pacotes.jogos = $false
        Update-FpsNeed
        Check 'desligar no meio de uma partida: larga a medição e o medidor; fsGame fica' @(($null -eq $script:fpsRun), ($null -eq $script:fpsMeter), $script:fsGame) @($true, $true, $true)
    } finally { Remove-Item function:New-Object }

    # ---------- 8. Proteções não dependem de pacote ----------
    $script:anticheatPause = $true
    $script:stateWatch = [pscustomobject]@{ AnticheatOn = $true }
    $names = 'cs2', 'faceitclient', 'GCAC', 'steam', 'opera'
    Open-Notch '{ "notch": { "modo": "notch" } }'
    $before = @((Test-AnticheatBlock), ($PROTECTED -join ' '), ($ANTICHEATS -join ' ')) + @($names | ForEach-Object { Test-Protected $_ })
    Save-Packs $false $false
    $after = @((Test-AnticheatBlock), ($PROTECTED -join ' '), ($ANTICHEATS -join ' ')) + @($names | ForEach-Object { Test-Protected $_ })
    Check 'anti-cheat e processos protegidos iguais com os dois pacotes desligados' $after $before
    Check '... e a pausa por anti-cheat continua valendo' (Test-AnticheatBlock) $true
    $script:stateWatch = $null
    $users = @(Get-ChildItem -Path $HOST_DIR -Filter *.ps1 | Where-Object { [IO.File]::ReadAllText($_.FullName) -match 'Test-PackOn|Test-PackHides|PACK_CAPABILITY' } | ForEach-Object { $_.Name } | Sort-Object)
    Check 'só estes arquivos do host consultam o pacote (tela cheia, sono e anti-cheat ficam de fora)' $users @('capabilities.ps1', 'fps.ps1', 'modules.ps1', 'settings-transfer.ps1')
} finally {
    Remove-Item -Recurse -Force $TMP -ErrorAction SilentlyContinue
}

if ($script:failures -gt 0) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo" -ForegroundColor Green
