# Teste de capabilities.ps1 e modules.ps1 com detectores e funções falsos (só lê e simula: nada de timer, vigia ou arquivo de verdade)
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\capacidades-modulos.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:calls = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Take-Calls { $c = $script:calls.ToArray(); $script:calls.Clear(); $c }

# ----- o que o notch2.ps1 daria de pronto (falsos) -----
$VERSION = 'teste'
$HAS_AVELL = $false; $NVIDIA_SMI = $null; $SCRIPTS = $null; $PER_MONITOR_DPI = $true
$HEARTBEAT = Join-Path ([IO.Path]::GetTempPath()) 'notch-teste-vivo-inexistente'
function Write-NotchLog($msg) { $script:calls.Add("log:$msg") }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function New-FakeTimer([string]$name) {
    $t = New-Object psobject -Property @{ Name = $name }
    $t | Add-Member -MemberType ScriptMethod -Name Start -Value { $script:calls.Add("$($this.Name).Start") }
    $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $script:calls.Add("$($this.Name).Stop") }
    $t
}
$claudeTimer = New-FakeTimer 'claudeTimer'; $mediaTimer = New-FakeTimer 'mediaTimer'; $mediaSoon = New-FakeTimer 'mediaSoon'
$agendaTimer = New-FakeTimer 'agendaTimer'; $agendaPoll = New-FakeTimer 'agendaPoll'; $appsTimer = New-FakeTimer 'appsTimer'
$batteryTimer = New-FakeTimer 'batteryTimer'; $batteryPoll = New-FakeTimer 'batteryPoll'
$script:stateWatch = New-Object psobject -Property @{ BeatOn = $true }
foreach ($fn in 'Update-Claude', 'Start-DesktopQuestions', 'Stop-DesktopQuestions', 'Reset-MediaCache', 'Update-Media',
    'Start-AgendaFetch', 'Start-BatteryRead', 'Stop-BluetoothWatch', 'Stop-DockerWatch', 'Send-DockerInstalled', 'Start-AgentsWatch', 'Stop-AgentsWatch',
    'Start-UsageWatch', 'Stop-UsageWatch', 'Start-QueueDispatch', 'Stop-QueueDispatch', 'Stop-ChatTurn', 'Start-WorkSchedule', 'Stop-Work', 'Send-Work', 'Start-PrinterSchedule', 'Stop-Printer', 'Send-Printer') {
    Set-Item -Path "function:script:$fn" -Value ([scriptblock]::Create("`$script:calls.Add('$fn')"))
}

. (Join-Path $HOST_DIR 'settings-extra.ps1')
. (Join-Path $HOST_DIR 'capabilities.ps1')
# notifications.ps1 compila o C# ao ser carregado: só as duas funções do detector entram (o tipo é compilado mais abaixo, de propósito)
$notifAst = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR 'notifications.ps1'), [ref]$null, [ref]$null)
foreach ($fnAst in $notifAst.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -in 'Get-NotificationsDbPath', 'Test-NotificationsAvailable' }, $true)) { . ([scriptblock]::Create($fnAst.Extent.Text)) }
# o mesmo para o detector da lista dos Avisos (notification-feed.ps1 compila o C# ao ser carregado)
$feedAst = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR 'notification-feed.ps1'), [ref]$null, [ref]$null)
foreach ($fnAst in $feedAst.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Test-NotificationFeedAvailable' }, $true)) { . ([scriptblock]::Create($fnAst.Extent.Text)) }
. (Join-Path $HOST_DIR 'modules.ps1')
# vigias do Claude: o modules.ps1 define as de verdade; aqui entram as falsas por cima
foreach ($fn in 'Start-ClaudeWatchers', 'Stop-ClaudeWatchers') { Set-Item -Path "function:script:$fn" -Value ([scriptblock]::Create("`$script:calls.Add('$fn')")) }

# ----- capacidades -----
$allFalse = @{}
foreach ($k in $CAPABILITY_DETECTORS.Keys) { $allFalse[$k] = { $false } }
$caps = Get-HostCapabilities -Detectors $allFalse
Check 'capacidades: as 53 chaves existem' $caps.Count 53
Check 'capacidades: browserTabs (abas do navegador) tem detector e, sem o tipo carregado, vale falso' @($caps.Contains('browserTabs'), (Get-OneCapability 'browserTabs')) @($true, $false)
Check 'capacidades: appActions (menu do app) tem detector e, sem o app-actions.cs compilado, vale falso' @($caps.Contains('appActions'), (Get-OneCapability 'appActions')) @($true, $false)
Check 'capacidades: volumeStep (roda do mouse no volume) tem detector' $caps.Contains('volumeStep') $true
Check 'capacidades: screenshots (print vira cartão) tem detector' $caps.Contains('screenshots') $true
Check 'capacidades: dockWindow tem detector' $caps.Contains('dockWindow') $true
Check 'capacidades: wallpaper (vidro fosco) tem detector' $caps.Contains('wallpaper') $true
# sem o wallpaper.ps1 carregado (aqui só as capacidades) a capacidade real é falsa; com detector falso verdadeiro vale só ela
$realWp = Get-HostCapabilities
Check 'capacidades reais: wallpaper sem o módulo carregado = falso' $realWp.wallpaper $false
# perfis: sem os módulos carregados as três são falsas (e não somem); a de guardar e trocar vale com o profiles.ps1, as outras com a marca de cada módulo
Check 'capacidades: profiles, profilesAuto e settingsTransfer têm detector' (@($caps.Keys | Where-Object { $_ -in 'profiles', 'profilesAuto', 'settingsTransfer' }).Count) 3
Check 'capacidades reais: perfis sem os módulos carregados = falsas' @($realWp.profiles, $realWp.profilesAuto, $realWp.settingsTransfer) @($false, $false, $false)
Check 'capacidades: quickSettings tem detector' $caps.Contains('quickSettings') $true
Check 'capacidades: dockTop tem detector' $caps.Contains('dockTop') $true
Check 'capacidades: notes (notas rápidas) tem detector e, sem o notes.ps1 carregado, vale falso' @($caps.Contains('notes'), $realWp.notes) @($true, $false)
Check 'capacidades: tasks (lista de hoje) tem detector e, sem o tasks.ps1 carregado, vale falso' @($caps.Contains('tasks'), $realWp.tasks) @($true, $false)
Check 'capacidades: virtualDesktops (áreas de trabalho) tem detector e, sem o virtual-desktops.ps1 carregado, vale falso (sem virar erro)' @($caps.Contains('virtualDesktops'), $realWp.virtualDesktops) @($true, $false)
# btPair (parear aparelho novo): sem o bluetooth-pair.ps1 carregado = falso (sem a função não vira erro); com detector falso = verdadeiro, e só ele
Check 'capacidades: btPair tem detector' $caps.Contains('btPair') $true
Check 'capacidades reais: btPair sem o bluetooth-pair.ps1 carregado = falso' (Get-OneCapability 'btPair') $false
$script:capsCache = @{}
$btPairTrue = $allFalse.Clone(); $btPairTrue.btPair = { $true }
Check 'capacidades: btPair verdadeiro com detector falso (e só ele)' @((Get-HostCapabilities -Detectors $btPairTrue).btPair, (Get-HostCapabilities -Detectors $btPairTrue).bluetooth) @($true, $false)
Check 'capacidades: winKey e tray têm detector' (@($caps.Keys | Where-Object { $_ -in 'winKey', 'tray' }).Count) 2
Check 'capacidades: todas falsas com detectores falsos' (@($caps.Values | Where-Object { $_ }).Count) 0
$mixed = $allFalse.Clone(); $mixed.avell = { $true }; $mixed.docker = { throw 'detector quebrado' }
$caps = Get-HostCapabilities -Detectors $mixed
Check 'capacidades: avell verdadeiro' $caps.avell $true
Check 'capacidades: detector que dá erro fica de fora' $caps.Contains('docker') $false
Check 'capacidades: o log registra o erro' (@(Take-Calls | Where-Object { $_ -like 'log:Capacidade (docker)*' }).Count) 1
$real = Get-HostCapabilities
Check 'capacidades reais: winKey e tray sem os tipos compilados = falso' @($real.winKey, $real.tray) @($false, $false)
Check 'capacidades reais: api sem o api.ps1 carregado = falso' $real.api $false
$mixed2 = $allFalse.Clone(); $mixed2.winKey = { $true }; $mixed2.tray = { $true }
$caps2 = Get-HostCapabilities -Detectors $mixed2
Check 'capacidades: winKey e tray verdadeiros com detectores falsos' @($caps2.winKey, $caps2.tray) @($true, $true)
Check 'capacidades reais: nenhuma explode com os globais vazios' ($real.Count -ge 1) $true
Check 'capacidades reais: perMonitorDpi acompanha o global' $real.perMonitorDpi $true
Check 'capacidades reais: avell falso sem $HAS_AVELL' $real.avell $false
Check 'capacidades reais: dockThumbs sem o tipo compilado = falso' $real.dockThumbs $false
$mixed3 = $allFalse.Clone(); $mixed3.dockThumbs = { $true }
Check 'capacidades: dockThumbs verdadeiro com detector falso' (Get-HostCapabilities -Detectors $mixed3).dockThumbs $true
# dockJump (Recentes no menu dos apps): sem o tipo do jumplist.cs compilado = falso; com detector falso = verdadeiro (e só ele)
Check 'capacidades reais: dockJump sem o tipo compilado = falso' $real.dockJump $false
$mixedJump = $allFalse.Clone(); $mixedJump.dockJump = { $true }
Check 'capacidades: dockJump verdadeiro com detector falso (e só ele)' @((Get-HostCapabilities -Detectors $mixedJump).dockJump, (Get-HostCapabilities -Detectors $mixedJump).dockThumbs) @($true, $false)
# powerCountdown e hibernate (Energia): sem remote.ps1/device.ps1 carregados = falso; com detector falso = verdadeiro (e só ele)
Check 'capacidades reais: powerCountdown sem o remote.ps1 carregado = falso' $real.powerCountdown $false
Check 'capacidades reais: hibernate sem o device.ps1 carregado = falso' $real.hibernate $false
$mixedPower = $allFalse.Clone(); $mixedPower.powerCountdown = { $true }
Check 'capacidades: powerCountdown verdadeiro com detector falso (e só ele)' @((Get-HostCapabilities -Detectors $mixedPower).powerCountdown, (Get-HostCapabilities -Detectors $mixedPower).hibernate) @($true, $false)
$mixedHib = $allFalse.Clone(); $mixedHib.hibernate = { $true }
Check 'capacidades: hibernate verdadeiro com detector falso (e só ele)' @((Get-HostCapabilities -Detectors $mixedHib).hibernate, (Get-HostCapabilities -Detectors $mixedHib).powerCountdown) @($true, $false)
# dockTop (dock no topo): sem os tipos do dock compilados = falso; com detector falso = verdadeiro
Check 'capacidades reais: dockTop sem os tipos do dock = falso' (Get-OneCapability 'dockTop') $false
$mixedTop = $allFalse.Clone(); $mixedTop.dockTop = { $true }
Check 'capacidades: dockTop verdadeiro com detector falso (e só ele)' @((Get-HostCapabilities -Detectors $mixedTop).dockTop, (Get-HostCapabilities -Detectors $mixedTop).appBar) @($true, $false)
# O detector de verdade, com dock-thumbs.cs compilado (só os tipos novos; nenhuma janela): vale o que o DWM diz da composição
$script:capsCache = @{}
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'dock-thumbs.cs')))
Check 'capacidades reais: dockThumbs com o tipo compilado acompanha a composição do DWM' (Get-OneCapability 'dockThumbs') ([Notch2.DockThumbs.Live]::CompositionOn())
# dockTop de verdade, com dock.cs compilado (só os tipos; nenhuma janela nem barra é criada)
$script:capsCache = @{}
Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'dock.cs')))
Check 'capacidades reais: dockTop, dock e appBar verdadeiros com dock.cs compilado' @((Get-OneCapability 'dockTop'), (Get-OneCapability 'dock'), (Get-OneCapability 'appBar')) @($true, $true, $true)
# dockBadges (selo de notificações): sem o tipo compilado = falso (e nem chega a abrir o banco); com detector falso = verdadeiro
$script:capsCache = @{}
Check 'capacidades reais: dockBadges sem o tipo compilado = falso' (Get-OneCapability 'dockBadges') $false
$mixed4 = $allFalse.Clone(); $mixed4.dockBadges = { $true }
Check 'capacidades: dockBadges verdadeiro com detector falso' (Get-HostCapabilities -Detectors $mixed4).dockBadges $true
# O detector de verdade, com notifications.cs compilado e LOCALAPPDATA trocado por uma pasta vazia (o banco real nunca é aberto)
$script:capsCache = @{}
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'notifications.cs')))
$realLocal = $env:LOCALAPPDATA
$env:LOCALAPPDATA = Join-Path ([IO.Path]::GetTempPath()) ('notch-caps-sem-banco-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
try {
    $script:calls.Clear()
    Check 'capacidades reais: dockBadges com o tipo mas sem o banco = falso' (Get-OneCapability 'dockBadges') $false
    Check 'capacidades reais: dockBadges sem banco registra uma linha de log' (@(Take-Calls | Where-Object { $_ -like 'log:Notificações: banco*' }).Count) 1
} finally { $env:LOCALAPPDATA = $realLocal }
# notifList (lista das notificações do Windows nos Avisos): sem o selo ou sem o tipo Feed = falso; com detector falso = verdadeiro; o esquema (colunas da lista) tem teste próprio em notificacoes-lista.test.ps1
$script:capsCache = @{}
Check 'capacidades reais: notifList sem o tipo da lista compilado = falso' (Get-OneCapability 'notifList') $false
$mixed5 = $allFalse.Clone(); $mixed5.notifList = { $true }
Check 'capacidades: notifList verdadeiro com detector falso (e só ele)' @((Get-HostCapabilities -Detectors $mixed5).notifList, (Get-HostCapabilities -Detectors $mixed5).dockBadges) @($true, $false)
$script:capsCache = @{}
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'notification-feed.cs'))) -ReferencedAssemblies System.Xml
$env:LOCALAPPDATA = Join-Path ([IO.Path]::GetTempPath()) ('notch-caps-sem-banco-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
try {
    $script:calls.Clear()
    Check 'capacidades reais: notifList com os tipos mas sem o banco (selo falso) = falso' (Get-OneCapability 'notifList') $false
    Check 'capacidades reais: notifList sem o selo não abre o banco nem registra log da lista' (@(Take-Calls | Where-Object { $_ -like 'log:Notificações: o banco não tem as colunas*' }).Count) 0
} finally { $env:LOCALAPPDATA = $realLocal }
$script:capsCache = @{}
$script:sent.Clear()
Send-Capabilities
$msg = $script:sent[0]
Check 'mensagem capabilities: tipo' $msg.type 'capabilities'
Check 'mensagem capabilities: plataforma e shell' @($msg.platform, $msg.shell, $msg.hostVersion) @('windows', 'wpf-webview2', 'teste')
Check 'mensagem capabilities: só booleanos' (@($msg.caps.Values | Where-Object { $_ -isnot [bool] }).Count) 0

# ----- módulo ligado = ajuste ligado E capacidade existente -----
$script:notchSettings = $null
Check 'módulo: sem ajustes lidos vale ligado' (Test-ModuleOn 'claude') $true
$script:notchSettings = [ordered]@{ modulos = ConvertTo-ModuleSettings $null }
Check 'módulo: tudo ligado por padrão (claude)' (Test-ModuleOn 'claude') $true
$script:capsCache = @{ docker = $false; claudeDesktop = $true }
Check 'módulo: docker ligado mas sem docker.exe = desligado' (Test-ModuleOn 'docker') $false
Check 'módulo: desktop com o app instalado = ligado' (Test-ModuleOn 'desktop') $true
$script:capsCache = @{ docker = $true; claudeDesktop = $false }
Check 'módulo: docker com docker.exe = ligado' (Test-ModuleOn 'docker') $true
Check 'módulo: desktop sem o app = desligado' (Test-ModuleOn 'desktop') $false
$script:notchSettings.modulos.docker = $false
Check 'módulo: docker desligado nos Ajustes mesmo com docker.exe' (Test-ModuleOn 'docker') $false
$script:notchSettings.modulos.midia = $false
Check 'mensagem: media é bloqueada com midia desligado' (Test-ModuleBlocked 'media') $true
Check 'mensagem: appIcons nunca é bloqueada (o dock usa)' (Test-ModuleBlocked 'appIcons') $false
Check 'mensagem: claudeHealth nunca é bloqueada' (Test-ModuleBlocked 'claudeHealth') $false
Check 'mensagem: dockerWatch bloqueada com docker desligado' (Test-ModuleBlocked 'dockerWatch') $true
Check 'mensagem: queueAdd liberada com fila ligada' (Test-ModuleBlocked 'queueAdd') $false
# busca de arquivos (prefixo "/" da aba Apps): as mensagens são do módulo apps; a capacidade fileSearch é o tipo compilado
Check 'capacidades reais: fileSearch sem o tipo compilado = falso' (Get-OneCapability 'fileSearch') $false
$mixedFiles = $allFalse.Clone(); $mixedFiles.fileSearch = { $true }
Check 'capacidades: fileSearch verdadeiro com detector falso (e só ele)' @((Get-HostCapabilities -Detectors $mixedFiles).fileSearch, (Get-HostCapabilities -Detectors $mixedFiles).perMonitorDpi) @($true, $false)
foreach ($t in 'fileSearch', 'fileOpen') { Check "mensagem: $t liberada com o módulo apps ligado" (Test-ModuleBlocked $t) $false }
$script:notchSettings.modulos.apps = $false
foreach ($t in 'fileSearch', 'fileOpen') { Check "mensagem: $t ignorada com o módulo apps desligado" (Test-ModuleBlocked $t) $true }
$script:notchSettings.modulos.apps = $true
$script:notchSettings.modulos.midia = $true; $script:notchSettings.modulos.docker = $true
# parear Bluetooth pertence ao módulo de acessórios, como btWatch e btLink
foreach ($t in 'btScan', 'btPair', 'btPairAnswer', 'btPairCancel') { Check "mensagem: $t liberada com acessórios ligado" (Test-ModuleBlocked $t) $false }
$script:notchSettings.modulos.acessorios = $false
foreach ($t in 'btWatch', 'btLink', 'btScan', 'btPair', 'btPairAnswer', 'btPairCancel') { Check "mensagem: $t ignorada com acessórios desligado" (Test-ModuleBlocked $t) $true }
$script:notchSettings.modulos.acessorios = $true

# ----- chat (módulo ia, capacidade aiChat) -----
Check 'módulo: ia está na lista de módulos e vira chat na interface' @(($MODULE_KEYS -contains 'ia'), $MODULE_UI.ia, $MODULE_CAPABILITY.ia) @($true, 'chat', 'aiChat')
$script:capsCache = @{ docker = $true; claudeDesktop = $true; aiChat = $false }
Check 'módulo: ia sem claude.exe = desligado' (Test-ModuleOn 'ia') $false
Check 'mensagem: chatSend bloqueada sem claude.exe' (Test-ModuleBlocked 'chatSend') $true
$script:capsCache.aiChat = $true
Check 'módulo: ia com claude.exe = ligado' (Test-ModuleOn 'ia') $true
Check 'mensagem: chatSend liberada com ia ligado' (Test-ModuleBlocked 'chatSend') $false
$script:notchSettings.modulos.ia = $false
foreach ($t in 'chat', 'chatSend', 'chatCancel', 'chatNew', 'chatOpen', 'chatDelete', 'chatCopy') { Check "mensagem: $t ignorada com ia desligado" (Test-ModuleBlocked $t) $true }
$script:notchSettings.modulos.ia = $true
Check 'config: modulos.ia <-> modules.chat' @((ConvertTo-UiModules ([ordered]@{ ia = $false })).chat, (ConvertFrom-UiModules @{ modules = @{ chat = $false } }).ia, (ConvertTo-ModuleSettings $null).ia) @($false, $false, $true)

# ----- trabalho (módulo trabalho, capacidade work) -----
Check 'módulo: trabalho está na lista de módulos e vira work na interface' @(($MODULE_KEYS -contains 'trabalho'), $MODULE_UI.trabalho, $MODULE_CAPABILITY.trabalho) @($true, 'work', 'work')
$workTrue = $allFalse.Clone(); $workTrue.work = { $true }
Check 'capacidades: work com detector falso' @((Get-HostCapabilities -Detectors $workTrue).work, (Get-HostCapabilities -Detectors $allFalse).work) @($true, $false)
$savedData = $DATA
$DATA = Join-Path ([IO.Path]::GetTempPath()) ('notch-caps-teste-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
[void][IO.Directory]::CreateDirectory((Join-Path $DATA 'trabalho'))
Check 'Test-WorkConfigured: sem arquivos = falso' (Test-WorkConfigured) $false
[IO.File]::WriteAllText((Join-Path $DATA 'trabalho\config.json'), '{}')
Check 'Test-WorkConfigured: só o config = falso' (Test-WorkConfigured) $false
[IO.File]::WriteAllText((Join-Path $DATA 'trabalho\adaptador.ps1'), '')
Check 'Test-WorkConfigured: config e adaptador = verdadeiro' (Test-WorkConfigured) $true
Remove-Item -Recurse -Force $DATA
$DATA = $null
Check 'Test-WorkConfigured: sem pasta de dados = falso' (Test-WorkConfigured) $false
$DATA = $savedData
$script:capsCache = @{ docker = $true; claudeDesktop = $true; aiChat = $true; work = $false }
Check 'módulo: trabalho sem config na máquina = desligado' (Test-ModuleOn 'trabalho') $false
Check 'mensagem: workMark bloqueada sem config' (Test-ModuleBlocked 'workMark') $true
$script:capsCache.work = $true
Check 'módulo: trabalho com config = ligado' (Test-ModuleOn 'trabalho') $true
$script:notchSettings.modulos.trabalho = $false
foreach ($t in 'workWatch', 'workRefresh', 'workOpen', 'workCopy', 'workMark') { Check "mensagem: $t ignorada com trabalho desligado" (Test-ModuleBlocked $t) $true }
$script:notchSettings.modulos.trabalho = $true
Check 'config: modulos.trabalho <-> modules.work' @((ConvertTo-UiModules ([ordered]@{ trabalho = $false })).work, (ConvertFrom-UiModules @{ modules = @{ work = $false } }).trabalho, (ConvertTo-ModuleSettings $null).trabalho) @($false, $false, $true)

# ----- impressora (módulo impressora, capacidade printer) -----
Check 'módulo: impressora está na lista de módulos e vira printer na interface' @(($MODULE_KEYS -contains 'impressora'), $MODULE_UI.impressora, $MODULE_CAPABILITY.impressora) @($true, 'printer', 'printer')
$printerTrue = $allFalse.Clone(); $printerTrue.printer = { $true }
Check 'capacidades: printer com detector falso' @((Get-HostCapabilities -Detectors $printerTrue).printer, (Get-HostCapabilities -Detectors $allFalse).printer) @($true, $false)
$script:capsCache = @{ docker = $true; claudeDesktop = $true; aiChat = $true; work = $true; printer = $false }
Check 'módulo: impressora sem o tipo compilado = desligado' (Test-ModuleOn 'impressora') $false
Check 'mensagem: printerAction bloqueada sem a capacidade' (Test-ModuleBlocked 'printerAction') $true
$script:capsCache.printer = $true
Check 'módulo: impressora com a capacidade = ligado (mesmo sem octoprint.json)' (Test-ModuleOn 'impressora') $true
$script:notchSettings.modulos.impressora = $false
foreach ($t in 'printerWatch', 'printerAction') { Check "mensagem: $t ignorada com impressora desligada" (Test-ModuleBlocked $t) $true }
$script:notchSettings.modulos.impressora = $true
foreach ($t in 'printerWatch', 'printerAction') { Check "mensagem: $t liberada com impressora ligada" (Test-ModuleBlocked $t) $false }
Check 'config: modulos.impressora <-> modules.printer' @((ConvertTo-UiModules ([ordered]@{ impressora = $false })).printer, (ConvertFrom-UiModules @{ modules = @{ printer = $false } }).impressora, (ConvertTo-ModuleSettings $null).impressora) @($false, $false, $true)

# ----- Sync-NotchModules -----
$script:capsCache = @{ docker = $true; claudeDesktop = $true; work = $true; printer = $true }
[void](Take-Calls)
Sync-NotchModules
Check 'sync: antes da janela carregar não faz nada' (Take-Calls) @()
$script:modulesReady = $true
Sync-NotchModules
$first = Take-Calls
Check 'sync: tudo ligado e interface ainda não pronta liga timers e vigias (o claudeTimer é do Loaded)' (($first -contains 'Start-ClaudeWatchers') -and ($first -contains 'mediaTimer.Start') -and ($first -notcontains 'claudeTimer.Start')) $true
Check 'sync: nada de Stop com tudo ligado' (@($first | Where-Object { $_ -like '*Stop*' }).Count) 0
Check 'sync: sem ready não liga as leituras da interface' (@($first | Where-Object { $_ -in 'Start-UsageWatch', 'Start-AgentsWatch', 'Start-DesktopQuestions' }).Count) 0
Sync-NotchModules
Check 'sync: sem mudança não faz nada' (Take-Calls) @()
$script:uiReady = $true
Sync-NotchModules -Force
$forced = Take-Calls
Check 'sync -Force no ready: liga uso, agentes e desktop' (@($forced | Where-Object { $_ -in 'Start-UsageWatch', 'Start-AgentsWatch', 'Start-DesktopQuestions' }).Count) 3
Check 'sync -Force no ready: trabalho liga a agenda e manda o estado' (@($forced | Where-Object { $_ -in 'Start-WorkSchedule', 'Send-Work' }).Count) 2
Check 'sync -Force no ready: impressora liga a agenda e manda o estado' (@($forced | Where-Object { $_ -in 'Start-PrinterSchedule', 'Send-Printer' }).Count) 2

$script:notchSettings.modulos.docker = $false
Sync-NotchModules
Check 'sync: desligar docker para o vigia e avisa a interface' (Take-Calls) @('Stop-DockerWatch', 'Send-DockerInstalled')
$script:notchSettings.modulos.docker = $true
Sync-NotchModules
Check 'sync: ligar docker de novo só reenvia dockerInstalled' (Take-Calls) @('Send-DockerInstalled')

$script:sent.Clear()
$script:notchSettings.modulos.claude = $false
Sync-NotchModules
$claudeOff = Take-Calls
Check 'sync: desligar claude para só os vigias' $claudeOff @('Stop-ClaudeWatchers')
Check 'sync: desligar claude NÃO para o claudeTimer (ele também chama Update-Usage e Update-QueueDispatch)' (@($claudeOff | Where-Object { $_ -like 'claudeTimer.*' }).Count) 0
Check 'sync: desligar claude para o batimento do hook' $script:stateWatch.BeatOn $false
Check 'sync: desligar claude manda sessões vazias' (@($script:sent | Where-Object { $_.type -eq 'claude' -and @($_.sessions).Count -eq 0 }).Count) 1
$script:notchSettings.modulos.claude = $true
Sync-NotchModules
Check 'sync: ligar claude volta a ler sem mexer no claudeTimer' (Take-Calls) @('Start-ClaudeWatchers', 'Update-Claude')
Check 'sync: ligar claude volta o batimento' $script:stateWatch.BeatOn $true

foreach ($k in 'midia', 'agenda', 'apps', 'acessorios', 'agentes', 'uso', 'fila', 'desktop', 'ia', 'trabalho', 'impressora') { $script:notchSettings.modulos[$k] = $false }
Sync-NotchModules
$off = Take-Calls
$wantedStops = 'mediaTimer.Stop', 'mediaSoon.Stop', 'agendaTimer.Stop', 'agendaPoll.Stop', 'appsTimer.Stop', 'batteryTimer.Stop', 'batteryPoll.Stop', 'Stop-BluetoothWatch', 'Stop-AgentsWatch', 'Stop-UsageWatch', 'Stop-QueueDispatch', 'Stop-DesktopQuestions', 'Stop-ChatTurn', 'Stop-Work', 'Stop-Printer'
foreach ($w in $wantedStops) { Check "sync: tudo desligado chama $w" ($off -contains $w) $true }
Check 'sync: desligar não liga nada' (@($off | Where-Object { $_ -like '*Start*' }).Count) 0

# ----- uso desligado bloqueia a leitura do cache (usage.ps1: funções reais, tipos falsos) -----
function Get-HostFunctionText([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR $file), [ref]$null, [ref]$null)
    $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text }
}
Add-Type -TypeDefinition @'
namespace Notch2 {
    public static class ClaudeUsageCache { public static int Calls; public static string LastError; public static long LastFetchedAtMs; public static string Read(string path) { Calls++; return null; } }
    public static class ClaudeUsageDesktop { public static int Calls; public static string LastError; public static long LastSampleAtMs; public static string[] Read(string dir, System.Collections.Generic.IDictionary<string, string> known) { Calls++; return new string[0]; } }
}
'@
foreach ($text in (Get-HostFunctionText 'usage.ps1' @('Test-UsageModuleOn', 'Read-UsageCache', 'Read-UsageDesktop'))) { . ([scriptblock]::Create($text)) }
$script:usageCacheOk = $true; $CLAUDE_JSON = 'x'; $CLAUDE_DATA_DIR = 'x'
$script:capsCache = @{ docker = $true; claudeDesktop = $true }
$script:notchSettings = [ordered]@{ modulos = ConvertTo-ModuleSettings $null }
[void](Read-UsageCache); [void](Read-UsageDesktop $null)
Check 'uso ligado: lê o cache do Claude Code e o histórico do Desktop' @([Notch2.ClaudeUsageCache]::Calls, [Notch2.ClaudeUsageDesktop]::Calls) @(1, 1)
$script:notchSettings.modulos.uso = $false
Check 'uso desligado: Test-UsageModuleOn acompanha Test-ModuleOn' (Test-UsageModuleOn) $false
[void](Read-UsageCache); [void](Read-UsageDesktop $null)
Check 'uso desligado: o cache e o histórico não são lidos (contadores não sobem)' @([Notch2.ClaudeUsageCache]::Calls, [Notch2.ClaudeUsageDesktop]::Calls) @(1, 1)
$script:notchSettings.modulos.uso = $true

# ----- fila: precisa dos módulos fila e claude (queue-dispatch.ps1) -----
foreach ($text in (Get-HostFunctionText 'queue-dispatch.ps1' @('Update-QueueDispatch'))) { . ([scriptblock]::Create($text)) }
function Get-QueueSessionIds { $script:calls.Add('Get-QueueSessionIds'); @{} }
[void](Take-Calls)
$script:notchSettings.modulos.claude = $false
Update-QueueDispatch
Check 'fila: com o claude desligado o despacho sai antes de ler as sessões' (Take-Calls) @()
$script:notchSettings.modulos.claude = $true; $script:notchSettings.modulos.fila = $false
Update-QueueDispatch
Check 'fila: com a fila desligada o despacho sai antes de ler as sessões' (Take-Calls) @()
$script:notchSettings.modulos.fila = $true

# ----- tecla Win com o módulo Apps desligado (D4): winkey.ps1 + Decider de verdade (compilado só em memória, sem gancho) -----
foreach ($text in (Get-HostFunctionText 'winkey.ps1' @('Get-WinKeyWant', 'Test-AltTabWanted'))) { . ([scriptblock]::Create($text)) }
$script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false
$script:notchSettings.teclaWin = @{ ligado = $true; pesquisar = $true; avisos = $true; controles = $true; bandeja = $true; pausarAnticheat = $false }
Check 'winkey: tudo ligado = ativa' (Get-WinKeyWant).state 'on'
$script:notchSettings.modulos.apps = $false
Check 'winkey: apps desligado mas com Win+N e Win+A ligados = ainda ativa' (Get-WinKeyWant).state 'on'
$script:notchSettings.teclaWin.avisos = $false; $script:notchSettings.teclaWin.controles = $false
Check 'winkey: apps desligado e sem Win+N nem Win+A = captura desligada (Win é do Windows)' (Get-WinKeyWant).state 'off'
$script:notchSettings.modulos.apps = $true
Check 'winkey: apps ligado de novo = ativa' (Get-WinKeyWant).state 'on'
Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'winkey.cs')))
function Press-Win($decider, [int]$withKey) {
    $t = [uint32]1000
    [void]$decider.OnKey(0x5B, $false, $false, 0, $t, $false, $false, $false, $false)
    if ($withKey) {
        [void]$decider.OnKey($withKey, $false, $false, 0, $t + 10, $false, $false, $false, $false)
        [void]$decider.OnKey($withKey, $true, $false, 0, $t + 20, $false, $false, $false, $false)
    }
    $decider.OnKey(0x5B, $true, $false, 0, $t + 30, $false, $false, $false, $false)
}
$d = New-Object Notch2.WinKey.Decider
$d.MapS = $true; $d.MapN = $true; $d.MapA = $true; $d.MapB = $true
Check 'decider: Win sozinha abre Apps (MapWin padrão)' (Press-Win $d 0).Action 1
$d.MapWin = $false; $d.MapS = $false; $d.MapB = $false
$r = Press-Win $d 0
Check 'decider: sem MapWin a Win sozinha passa para o Windows' @($r.Action, $r.Swallow) @(0, $false)
$r = Press-Win $d 0x53
Check 'decider: sem MapS o Win+S passa para o Windows' @($r.Action, $r.Swallow) @(0, $false)
$r = Press-Win $d 0x42
Check 'decider: sem MapB o Win+B passa para o Windows' @($r.Action, $r.Swallow) @(0, $false)
Check 'decider: Win+N segue no notch com o módulo Apps desligado' (Press-Win $d 0x4E).Action 2
Check 'decider: Win+A segue no notch com o módulo Apps desligado' (Press-Win $d 0x41).Action 3

Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) FALHA(S)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
