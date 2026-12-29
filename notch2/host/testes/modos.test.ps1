# Teste dos Modos (Notch e Dock): migração da config antiga, ida e volta pt <-> interface, posição, reserva do dock
# e a barra do Windows por modo (host, manutenção e vigia). Funções reais do host com o Windows simulado:
# nada de janela, barra, timer de verdade ou config.json real (tudo numa pasta temporária).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\modos.test.ps1 [-RealConfig <cópia do config.json>]
#   -RealConfig: roda a migração também numa CÓPIA da config de alguém (só lê o arquivo; nunca passe o config.json real)
# Sai com código 0 se tudo passou
param([string]$RealConfig)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$REPO_DIR = Split-Path (Split-Path $HOST_DIR -Parent) -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-modos-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $TMP
$script:failures = 0
$script:calls = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Take-Calls { $c = $script:calls.ToArray(); $script:calls.Clear(); $c }
function Get-HostFunctionText([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text }
}
# Texto das funções (quem chama faz o dot-source no escopo do script: dentro de uma função elas sumiriam no fim dela)
function Import-HostFunctions([string]$file, [string[]]$names) {
    $texts = @(Get-HostFunctionText $file $names)
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}
function New-FakeTimer([string]$name) {
    $t = New-Object psobject -Property @{ Name = $name }
    $t | Add-Member -MemberType ScriptMethod -Name Start -Value { $script:calls.Add("$($this.Name).Start") }
    $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $script:calls.Add("$($this.Name).Stop") }
    $t
}
# JSON como o config.json lido do disco (PSCustomObject)
function From-Json([string]$json) { if ($json) { $json | ConvertFrom-Json } else { $null } }

# ----- o host, com o Windows falso -----
Add-Type -AssemblyName WindowsBase   # DispatcherTimer do placement.ps1 (só é criado, nunca roda)
$DATA = $TMP
$WINDOW_W = 900; $WINDOW_H = 420
function Write-NotchLog($msg) { $script:calls.Add("log:$msg") }
function Send-ToUi($obj) { $script:sent.Add($obj) }
. (Join-Path $HOST_DIR 'settings-extra.ps1')
. (Join-Path $HOST_DIR 'shortcuts.ps1'); . (Join-Path $HOST_DIR 'settings.ps1')   # o settings.ps1 chama o ConvertTo-ShortcutList
. (Join-Path $HOST_DIR 'placement.ps1')
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'monitors.ps1') @('ConvertTo-ScreenPlace', 'Add-NotchScreens'))) { . $fnBlock }
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'taskbar.ps1') @('Sync-TaskbarHidden'))) { . $fnBlock }
function Test-DockWindowConfirmed { $true }   # dock-window.ps1: aqui o dock sempre "abriu" (a espera do dock em "Os dois" é testada em janela-dupla.test.ps1)
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'maintenance.ps1') @('Sync-Watchdog'))) { . $fnBlock }
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'dock.ps1') @('Get-DockReservePx', 'Get-DockReserveEdge', 'Test-DockReserveHeld'))) { . $fnBlock }
$DOCK_RESERVE_EXTRA = 4

# Telas: uma principal de 1600x1000 (DIPs)
$SCREEN = @{ key = 'TELA1'; primary = $true; left = 0; top = 0; width = 1600; bottom = 1000; scale = 1.5; handle = 1; name = 'Tela 1' }
function Get-NotchMonitors { @($SCREEN) }
function Update-NotchMonitors { $script:monitor = $SCREEN }
function Get-ActiveMonitor { $SCREEN }
function Move-NotchTo([double]$cx, [double]$top, [bool]$floating) { $script:calls.Add("Move-NotchTo $cx $top $floating"); $script:place = @{ x = $cx; y = $top; floating = $floating; up = $floating }; Update-DockMetrics; $script:placeDx = 0; Send-Placement }
function Save-NotchSection([switch]$Here) { $script:calls.Add('Save-NotchSection'); $script:savedSection = ConvertFrom-Json (ConvertTo-Json $script:notchSettings -Depth 8) }
$dragTimer = New-FakeTimer 'dragTimer'
# Barra do Windows e vigia: só registram
$TASKBAR_FILE = Join-Path $TMP 'barra.json'
$script:taskbarOn = $false
function Enable-TaskbarHidden { $script:calls.Add('Enable-TaskbarHidden'); $script:taskbarOn = $true }
function Restore-Taskbar([string]$why) { $script:calls.Add("Restore-Taskbar $why"); $script:taskbarOn = $false }
$MAINT_CLOSED_FILE = Join-Path $TMP 'fechado.pedido'
$MAINT_VIGIA_OFF = Join-Path $TMP 'vigia.desligado'
$MAINT_VIGIA_PS1 = Join-Path $REPO_DIR 'scripts\vigia.ps1'
$MAINT_VIGIA_MUTEX = 'Local\teste-modos-vigia-inexistente'
function Test-MaintMutex($name) { $false }
function Start-WatchdogProcess { $script:calls.Add('Start-WatchdogProcess') }
# Resto do Use-NotchSettings: só registra
$miniSystemTimer = New-FakeTimer 'miniSystemTimer'
$miniPowerTimer = New-FakeTimer 'miniPowerTimer'
function Send-MiniPower { $script:calls.Add('Send-MiniPower') }
foreach ($fn in 'Set-NotchZoom', 'Update-FpsNeed', 'Sync-WinKey', 'Sync-KeyOsd', 'Sync-NotchModules', 'Sync-DockReserve', 'Sync-DockWindow', 'Update-QueueDispatch', 'Update-NotificationBadges', 'Sync-TraySpy') {
    Set-Item -Path "function:script:$fn" -Value ([scriptblock]::Create("`$script:calls.Add('$fn')"))
}
$script:uiReady = $true

# Lê uma config (texto JSON da seção notch) como o host faria
function Read-Case([string]$sectionJson) {
    $script:cfgNow = $(if ($sectionJson) { From-Json ('{"notch":' + $sectionJson + '}') } else { $null })
    Get-NotchSettings
}
function Read-NoteConfig { $script:cfgNow }

# ---------- 1. Migração (tabela da seção 6.2 do plano) ----------
$BAR = '{"x":0.5,"y":1,"flutuante":true}'
$TOP = '{"x":0.3,"y":0,"flutuante":false}'
$cases = @(
    @{ name = 'barra + dock.apps + barra escondida (config do Gustavo)'; json = '{"exibicao":"fixo","esconderBarra":true,"dock":{"apps":true,"abertos":true,"reservar":true,"status":true,"data":true,"onde":"barra"},"posicao":' + $BAR + ',"telas":{"TELA1":' + $BAR + '},"tela":"TELA1"}'
       modo = 'dock'; variante = 'faixa,completo'; hide = 'False,True'; posicao = $false; telas = 0 }
    @{ name = 'posição barra sem dock.apps continua ilha no Notch'; json = '{"esconderBarra":true,"dock":{"apps":false},"posicao":' + $BAR + '}'
       modo = 'notch'; variante = 'faixa,completo'; hide = 'True,True'; posicao = $true; telas = 1 }
    @{ name = 'onde = sempre com dock.apps vira Dock (posição do topo fica para o Notch)'; json = '{"dock":{"apps":true,"onde":"sempre"},"posicao":' + $TOP + '}'
       modo = 'dock'; variante = 'faixa,completo'; hide = 'False,False'; posicao = $true; telas = 1 }
    @{ name = 'onde = sempre sem dock.apps fica Notch'; json = '{"dock":{"apps":false,"onde":"sempre"}}'
       modo = 'notch'; variante = 'faixa,completo'; hide = 'False,True'; posicao = $false; telas = 0 }
    @{ name = 'dinâmico vira Neko nos dois modos'; json = '{"exibicao":"dinamico"}'
       modo = 'notch'; variante = 'neko,neko'; hide = 'False,True'; posicao = $false; telas = 0 }
    @{ name = 'dinâmico + barra + dock.apps = Dock · Neko'; json = '{"exibicao":"dinamico","esconderBarra":false,"dock":{"apps":true},"posicao":' + $BAR + '}'
       modo = 'dock'; variante = 'neko,neko'; hide = 'False,False'; posicao = $false; telas = 0 }
    @{ name = 'config vazia (seção sem nada)'; json = '{}'
       modo = 'notch'; variante = 'faixa,completo'; hide = 'False,True'; posicao = $false; telas = 0 }
    @{ name = 'sem config.json'; json = ''
       modo = 'notch'; variante = 'faixa,completo'; hide = 'False,True'; posicao = $false; telas = 0 }
    @{ name = 'lixo nos valores'; json = '{"exibicao":5,"dock":"x","posicao":"lixo","telas":3,"variante":[1]}'
       modo = 'notch'; variante = 'faixa,completo'; hide = 'False,True'; posicao = $false; telas = 0 }
    @{ name = 'dock.apps não booleano não liga o Dock'; json = '{"dock":{"apps":"sim"},"posicao":' + $BAR + '}'
       modo = 'notch'; variante = 'faixa,completo'; hide = 'False,True'; posicao = $true; telas = 1 }
    @{ name = 'posição barra só numa tela secundária (telas) vira Dock e sai das telas'; json = '{"dock":{"apps":true},"telas":{"TELA1":' + $TOP + ',"TELA2":' + $BAR + '}}'
       modo = 'dock'; variante = 'faixa,completo'; hide = 'False,False'; posicao = $false; telas = 1 }
    @{ name = 'ilha embaixo, mas não flutuante, não é a posição barra'; json = '{"dock":{"apps":true},"posicao":{"x":0.5,"y":1,"flutuante":false}}'
       modo = 'notch'; variante = 'faixa,completo'; hide = 'False,True'; posicao = $true; telas = 1 }
    @{ name = 'formato novo: modo inválido vira Notch; variante em maiúsculas é aceita'; json = '{"modo":"lado","variante":{"notch":"x","dock":"NEKO"},"esconderBarra":"sim"}'
       modo = 'notch'; variante = 'faixa,neko'; hide = 'False,True'; posicao = $false; telas = 0 }
    @{ name = 'formato novo: Dock sem dock.esconderBarra usa o padrão (escondida)'; json = '{"modo":"dock","variante":{"notch":"neko","dock":"completo"},"esconderBarra":true,"dock":{"apps":true,"onde":"sempre"}}'
       modo = 'dock'; variante = 'neko,completo'; hide = 'True,True'; posicao = $false; telas = 0 }
    @{ name = 'formato novo não migra (posição barra num Notch salvo fica)'; json = '{"modo":"notch","esconderBarra":false,"dock":{"esconderBarra":false},"posicao":' + $BAR + '}'
       modo = 'notch'; variante = 'faixa,completo'; hide = 'False,False'; posicao = $true; telas = 1 }
)
foreach ($c in $cases) {
    $s = Read-Case $c.json
    $hide = ConvertTo-UiHideTaskbar $s
    Check "migração: $($c.name)" @($s.modo, "$($s.variante.notch),$($s.variante.dock)", "$($hide.notch),$($hide.dock)", [bool]$s.posicao, @($s.telas.Keys).Count) @($c.modo, $c.variante, $c.hide, $c.posicao, $c.telas)
}
$s = Read-Case $cases[0].json
Check 'migração: dock limpo sem apps nem onde' (@($s.dock.Keys) -join ' ') 'abertos reservar reservarNeko status data miniaturas notificacoes abertosPrimeiro bandeja menuBandeja abasNavegador esconderBarra borda'
Check 'migração: seção limpa sem exibicao' ($s.Contains('exibicao')) $false
Check 'migração: dock sem borda = base' $s.dock.borda 'base'

# ---------- 2. Ida e volta pt <-> interface ----------
function Send-AndSave($s) {
    $script:notchSettings = $s
    $script:sent.Clear()
    Send-NotchSettings
    $ui = ConvertFrom-Json (ConvertTo-Json $script:sent[0] -Depth 8)   # como a interface recebe e devolve
    $ui.type = 'notchConfigSave'
    Save-NotchSettings $ui
    $ui
}
$s = Read-Case $cases[0].json
$ui = Send-AndSave $s
Check 'interface: layout, variant e hideTaskbar por modo' @($ui.layout, $ui.variant.notch, $ui.variant.dock, $ui.hideTaskbar.notch, $ui.hideTaskbar.dock) @('dock', 'strip', 'full', $false, $true)
Check 'interface: dock sem apps, where nem esconderBarra' (@($ui.dock.PSObject.Properties.Name | Sort-Object) -join ' ') 'autoHide browserTabs date edge magnify notifications openApps openFirst reserve reserveNeko status thumbnails tray trayMenu'
Check 'interface: reserveNeko desligado na config antiga' $ui.dock.reserveNeko $false
Check 'interface: sem display' ([bool]$ui.PSObject.Properties['display']) $false
$saved = $script:savedSection
Check 'gravação: modo e variante (pt) entram' @($saved.modo, $saved.variante.notch, $saved.variante.dock) @('dock', 'faixa', 'completo')
Check 'gravação: barra por modo (raiz = Notch, dock.esconderBarra = Dock)' @($saved.esconderBarra, $saved.dock.esconderBarra) @($false, $true)
Check 'gravação: exibicao, dock.apps e dock.onde saem' @([bool]$saved.PSObject.Properties['exibicao'], [bool]$saved.dock.PSObject.Properties['apps'], [bool]$saved.dock.PSObject.Properties['onde']) @($false, $false, $false)
Check 'gravação: posições barra saíram de posicao e telas' @([bool]$saved.PSObject.Properties['posicao'], @($saved.telas.PSObject.Properties).Count, $saved.tela) @($false, 0, 'TELA1')
# Reler o que foi gravado dá o mesmo (não migra de novo)
$again = Read-Case (ConvertTo-Json $saved -Depth 8)
Check 'releitura do gravado: igual' @($again.modo, $again.variante.notch, $again.variante.dock, $again.esconderBarra, $again.dock.esconderBarra) @('dock', 'faixa', 'completo', $false, $true)
# Interface manda lixo: padrões
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"lado","variant":{"notch":"full","dock":"strip"},"hideTaskbar":"sim","dock":{"openApps":1}}')
$ns = $script:notchSettings
Check 'interface com lixo: padrões' @($ns.modo, $ns.variante.notch, $ns.variante.dock, $ns.esconderBarra, $ns.dock.esconderBarra, $ns.dock.abertos) @('notch', 'faixa', 'completo', $false, $true, $true)
# Reserva do Neko: ida e volta (interface -> dock.reservarNeko gravado -> relido -> interface) e lixo vira desligado
$script:notchSettings = Read-Case $cases[0].json
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","variant":{"notch":"strip","dock":"neko"},"hideTaskbar":{"notch":false,"dock":true},"dock":{"openApps":true,"reserve":true,"reserveNeko":true,"status":true,"date":true}}')
Check 'reserveNeko: gravado em dock.reservarNeko' @($script:savedSection.dock.reservarNeko, $script:savedSection.dock.reservar) @($true, $true)
$again = Read-Case (ConvertTo-Json $script:savedSection -Depth 8)
Check 'reserveNeko: relido ligado e volta para a interface' @($again.dock.reservarNeko, (ConvertTo-UiDock $again.dock).reserveNeko) @($true, $true)
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"reserveNeko":"sim"}}')
Check 'reserveNeko com lixo ("sim"): desligado' @($script:notchSettings.dock.reservarNeko, $script:savedSection.dock.reservarNeko) @($false, $false)
# Miniaturas das janelas na prévia do dock: padrão ligado; ida e volta; lixo vira o padrão (ligado)
Check 'miniaturas: ligadas na config antiga (sem a chave)' @((Read-Case '{"dock":{"abertos":true}}').dock.miniaturas, (ConvertTo-UiDock (Read-Case '{}').dock).thumbnails) @($true, $true)
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"openApps":true,"reserve":true,"thumbnails":false}}')
Check 'miniaturas: desligadas na interface viram dock.miniaturas = false' @($script:notchSettings.dock.miniaturas, $script:savedSection.dock.miniaturas) @($false, $false)
$again = Read-Case (ConvertTo-Json $script:savedSection -Depth 8)
Check 'miniaturas: relidas desligadas e voltam para a interface' @($again.dock.miniaturas, (ConvertTo-UiDock $again.dock).thumbnails) @($false, $false)
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"thumbnails":"sim"}}')
Check 'miniaturas com lixo ("sim"): padrão (ligadas)' @($script:notchSettings.dock.miniaturas, $script:savedSection.dock.miniaturas) @($true, $true)
# Notificações no selo do dock: padrão ligado; ida e volta; lixo vira o padrão (ligado); independe das miniaturas
Check 'notificações: ligadas na config antiga (sem a chave)' @((Read-Case '{"dock":{"abertos":true}}').dock.notificacoes, (ConvertTo-UiDock (Read-Case '{}').dock).notifications) @($true, $true)
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"openApps":true,"reserve":true,"thumbnails":true,"notifications":false}}')
Check 'notificações: desligadas na interface viram dock.notificacoes = false (miniaturas intactas)' @($script:notchSettings.dock.notificacoes, $script:savedSection.dock.notificacoes, $script:notchSettings.dock.miniaturas) @($false, $false, $true)
Check 'notificações: salvar atualiza os selos (Update-NotificationBadges)' ([bool](@(Take-Calls) -contains 'Update-NotificationBadges')) $true
$again = Read-Case (ConvertTo-Json $script:savedSection -Depth 8)
Check 'notificações: relidas desligadas e voltam para a interface' @($again.dock.notificacoes, (ConvertTo-UiDock $again.dock).notifications) @($false, $false)
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"notifications":"sim"}}')
Check 'notificações com lixo ("sim"): padrão (ligadas)' @($script:notchSettings.dock.notificacoes, $script:savedSection.dock.notificacoes) @($true, $true)
# "Abertos primeiro" (dock.abertosPrimeiro <-> openFirst): padrão ligado; ida e volta; lixo vira o padrão (ligado); independe das outras chaves
Check 'abertos primeiro: ligado na config antiga (sem a chave)' @((Read-Case '{"dock":{"abertos":true}}').dock.abertosPrimeiro, (ConvertTo-UiDock (Read-Case '{}').dock).openFirst) @($true, $true)
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"openApps":true,"reserve":true,"notifications":true,"openFirst":false}}')
Check 'abertos primeiro: desligado na interface vira dock.abertosPrimeiro = false (notificações intactas)' @($script:notchSettings.dock.abertosPrimeiro, $script:savedSection.dock.abertosPrimeiro, $script:notchSettings.dock.notificacoes) @($false, $false, $true)
$again = Read-Case (ConvertTo-Json $script:savedSection -Depth 8)
Check 'abertos primeiro: relido desligado e volta para a interface' @($again.dock.abertosPrimeiro, (ConvertTo-UiDock $again.dock).openFirst) @($false, $false)
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"openFirst":"nao"}}')
Check 'abertos primeiro com lixo ("nao"): padrão (ligado)' @($script:notchSettings.dock.abertosPrimeiro, $script:savedSection.dock.abertosPrimeiro) @($true, $true)
# Ícones da bandeja à vista (dock.bandeja <-> tray): padrão = BANDEJA_PADRAO; ida e volta; lixo vira o padrão; independe das outras chaves
$BANDEJA_PADRAO = $false
Check 'bandeja: padrão na config antiga (sem a chave)' @((Read-Case '{"dock":{"abertos":true}}').dock.bandeja, (ConvertTo-UiDock (Read-Case '{}').dock).tray) @($BANDEJA_PADRAO, $BANDEJA_PADRAO)
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json ('{"type":"notchConfigSave","layout":"dock","dock":{"openApps":true,"reserve":true,"notifications":true,"tray":' + (-not $BANDEJA_PADRAO).ToString().ToLower() + '}}'))
Check 'bandeja: o contrário do padrão na interface vai para dock.bandeja (notificações intactas)' @($script:notchSettings.dock.bandeja, $script:savedSection.dock.bandeja, $script:notchSettings.dock.notificacoes) @((-not $BANDEJA_PADRAO), (-not $BANDEJA_PADRAO), $true)
$again = Read-Case (ConvertTo-Json $script:savedSection -Depth 8)
Check 'bandeja: relida e volta para a interface' @($again.dock.bandeja, (ConvertTo-UiDock $again.dock).tray) @((-not $BANDEJA_PADRAO), (-not $BANDEJA_PADRAO))
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"tray":"sim"}}')
Check 'bandeja com lixo ("sim"): padrão' @($script:notchSettings.dock.bandeja, $script:savedSection.dock.bandeja) @($BANDEJA_PADRAO, $BANDEJA_PADRAO)
# Menu dos apps da bandeja (dock.menuBandeja <-> trayMenu): padrão ligado; ida e volta; lixo vira o padrão; independe da bandeja à vista
Check 'menu da bandeja: padrão ligado na config antiga (sem a chave)' @((Read-Case '{"dock":{"abertos":true}}').dock.menuBandeja, (ConvertTo-UiDock (Read-Case '{}').dock).trayMenu) @($true, $true)
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"openApps":true,"tray":true,"trayMenu":false}}')
Check 'menu da bandeja: desligado na interface vai para dock.menuBandeja (bandeja à vista intacta)' @($script:notchSettings.dock.menuBandeja, $script:savedSection.dock.menuBandeja, $script:notchSettings.dock.bandeja) @($false, $false, $true)
$again = Read-Case (ConvertTo-Json $script:savedSection -Depth 8)
Check 'menu da bandeja: relido desligado e volta para a interface' @($again.dock.menuBandeja, (ConvertTo-UiDock $again.dock).trayMenu) @($false, $false)
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"trayMenu":"nao"}}')
Check 'menu da bandeja com lixo ("nao"): padrão (ligado)' @($script:notchSettings.dock.menuBandeja, $script:savedSection.dock.menuBandeja) @($true, $true)
# Abas do navegador na prévia do dock (dock.abasNavegador <-> browserTabs): padrão ligado; ida e volta; lixo vira o padrão; independe das miniaturas
Check 'abas do navegador: ligadas na config antiga (sem a chave)' @((Read-Case '{"dock":{"abertos":true}}').dock.abasNavegador, (ConvertTo-UiDock (Read-Case '{}').dock).browserTabs) @($true, $true)
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"openApps":true,"thumbnails":true,"browserTabs":false}}')
Check 'abas do navegador: desligadas na interface vão para dock.abasNavegador (miniaturas intactas)' @($script:notchSettings.dock.abasNavegador, $script:savedSection.dock.abasNavegador, $script:notchSettings.dock.miniaturas) @($false, $false, $true)
$again = Read-Case (ConvertTo-Json $script:savedSection -Depth 8)
Check 'abas do navegador: relidas desligadas e voltam para a interface' @($again.dock.abasNavegador, (ConvertTo-UiDock $again.dock).browserTabs) @($false, $false)
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"browserTabs":"nao"}}')
Check 'abas do navegador com lixo ("nao"): padrão (ligadas)' @($script:notchSettings.dock.abasNavegador, $script:savedSection.dock.abasNavegador) @($true, $true)
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"openApps":true}}')
Check 'abas do navegador: UI antiga sem o campo volta ao padrão (ligadas)' @($script:notchSettings.dock.abasNavegador) @($true)
# Posição do dock (dock.borda): base (padrão) ou topo; ida e volta pela interface (dock.edge); qualquer outra coisa vira base
foreach ($b in @(@('topo', 'topo'), @('base', 'base'), @('"TOPO"', 'base'), @('5', 'base'), @('null', 'base'), @('"top"', 'base'))) {
    Check "borda $($b[0]) na config" (Read-Case ('{"modo":"dock","dock":{"borda":' + $(if ($b[0] -in 'topo', 'base') { '"' + $b[0] + '"' } else { $b[0] }) + '}}')).dock.borda $b[1]
}
Check 'borda: ausente na config = base' (Read-Case '{"modo":"dock","dock":{"abertos":true}}').dock.borda 'base'
Check 'borda: vai para a interface como edge (top | bottom)' @((ConvertTo-UiDock ([ordered]@{ borda = 'topo' })).edge, (ConvertTo-UiDock ([ordered]@{ borda = 'base' })).edge, (ConvertTo-UiDock $null).edge) @('top', 'bottom', 'bottom')
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"openApps":true,"reserve":true,"edge":"top"}}')
Check 'borda: edge top da interface grava dock.borda = topo' @($script:notchSettings.dock.borda, $script:savedSection.dock.borda) @('topo', 'topo')
$again = Read-Case (ConvertTo-Json $script:savedSection -Depth 8)
Check 'borda: relida e volta para a interface como top' @($again.dock.borda, (ConvertTo-UiDock $again.dock).edge) @('topo', 'top')
$script:notchSettings = Read-Case '{}'
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"edge":"left"}}')
Check 'borda: edge inválido ("left") grava base' @($script:notchSettings.dock.borda, $script:savedSection.dock.borda) @('base', 'base')
Save-NotchSettings (From-Json '{"type":"notchConfigSave","layout":"dock","dock":{"edge":"TOP"}}')
Check 'borda: edge "TOP" (maiúsculas) grava base' $script:notchSettings.dock.borda 'base'
# Cada valor de variante da interface vira o de pt
foreach ($pair in @(@('neko', 'neko', 'neko', 'neko'), @('strip', 'full', 'faixa', 'completo'))) {
    $v = ConvertFrom-UiVariants (From-Json ('{"variant":{"notch":"' + $pair[0] + '","dock":"' + $pair[1] + '"}}'))
    Check "variante da interface $($pair[0])/$($pair[1])" @($v.notch, $v.dock) @($pair[2], $pair[3])
}

# ---------- 3. Barra do Windows por modo: host (Sync-TaskbarHidden), troca de modo e manutenção (Sync-Watchdog) ----------
function Use-Mode([string]$layout, [bool]$hideNotch, [bool]$hideDock) {
    $msg = From-Json (ConvertTo-Json @{ type = 'notchConfigSave'; size = 'M'; layout = $layout; variant = @{ notch = 'strip'; dock = 'full' }; hideTaskbar = @{ notch = $hideNotch; dock = $hideDock }; dock = @{ openApps = $true; reserve = $true; status = $true; date = $true } } -Depth 5)
    [void](Take-Calls)
    Save-NotchSettings $msg
    @(Take-Calls | Where-Object { $_ -match '^(Enable-TaskbarHidden|Restore-Taskbar|Start-WatchdogProcess|Move-NotchTo)' })
}
$script:notchSettings = Read-Case '{}'; $script:taskbarOn = $false
Check 'Notch sem barra escondida: nada' (Use-Mode 'notch' $false $true | Where-Object { $_ -notlike 'Move-*' }) @()
Check 'virar Dock (Dock lembra escondida): esconde e liga o vigia' (Use-Mode 'dock' $false $true | Where-Object { $_ -notlike 'Move-*' }) @('Enable-TaskbarHidden', 'Start-WatchdogProcess')
Check 'virar Notch (Notch lembra visível): devolve a barra, vigia não liga' (Use-Mode 'notch' $false $true | Where-Object { $_ -notlike 'Move-*' }) @('Restore-Taskbar ajuste desligado')
Check 'Notch com a barra escondida: esconde' (Use-Mode 'notch' $true $false | Where-Object { $_ -notlike 'Move-*' }) @('Enable-TaskbarHidden', 'Start-WatchdogProcess')
Check 'virar Dock (Dock lembra visível): devolve' (Use-Mode 'dock' $true $false | Where-Object { $_ -notlike 'Move-*' }) @('Restore-Taskbar ajuste desligado')
Check 'Dock: as duas escolhas ficam gravadas' @($script:savedSection.esconderBarra, $script:savedSection.dock.esconderBarra) @($true, $false)
# Sobrou barra.json de uma queda e o modo atual não esconde: devolve
$script:taskbarOn = $false; [IO.File]::WriteAllText($TASKBAR_FILE, '{"estado":0}')
Check 'sobra de uma queda com o modo sem barra escondida: devolve' (Use-Mode 'dock' $true $false | Where-Object { $_ -notlike 'Move-*' }) @('Restore-Taskbar sobrou de uma queda')
Remove-Item $TASKBAR_FILE
# Test-HideTaskbarFor (host, manutenção e vigia usam a mesma)
$hideCases = @(
    @('{"modo":"dock","esconderBarra":false,"dock":{"esconderBarra":true}}', $true),
    @('{"modo":"dock","esconderBarra":true,"dock":{"esconderBarra":false}}', $false),
    @('{"modo":"notch","esconderBarra":true,"dock":{"esconderBarra":false}}', $true),
    @('{"modo":"notch","esconderBarra":false,"dock":{"esconderBarra":true}}', $false),
    @('{"modo":"dock"}', $true),
    @('{"modo":"notch"}', $false),
    @('{"esconderBarra":true}', $true),
    @('{"esconderBarra":false,"dock":{"esconderBarra":true}}', $false),
    @('{}', $false)
)
foreach ($h in $hideCases) { Check "Test-HideTaskbarFor $($h[0])" (Test-HideTaskbarFor (From-Json $h[0])) $h[1] }
Check 'Test-HideTaskbarFor sem seção' (Test-HideTaskbarFor $null) $false
# Seção limpa do host: segue o modo
$script:notchSettings = Read-Case $cases[0].json
Check 'seção limpa (Gustavo): Dock esconde, Notch não' @((Test-HideTaskbarFor $script:notchSettings), (Test-HideTaskbarFor ([ordered]@{ modo = 'notch'; esconderBarra = $script:notchSettings.esconderBarra; dock = $script:notchSettings.dock }))) @($true, $false)

# ---------- 4. Posição: Dock no centro da base, sem arrasto e sem "voltar pro centro" ----------
$script:notchSettings = Read-Case $cases[0].json
[void](Take-Calls); $script:sent.Clear(); $script:placeSent = ''
Restore-NotchPlace
Check 'Dock: Restore-NotchPlace vai para o centro da base' (@(Take-Calls | Where-Object { $_ -like 'Move-*' })) @('Move-NotchTo 800 1000 True')
$pl = @($script:sent | Where-Object { $_.type -eq 'placement' })[-1]
Check 'Dock: placement com layout dock, moved false, edgeGap 6, sem bar' @($pl.layout, $pl.moved, $pl.edgeGap, $pl.ContainsKey('bar')) @('dock', $false, 6, $false)
Check 'Dock na base: placement com edge bottom' $pl.edge 'bottom'
# Dock no topo: centro do topo, sem flutuar, colado na borda (edgeGap 0) e edge top
$script:notchSettings = Read-Case '{"modo":"dock","variante":{"dock":"completo"},"dock":{"esconderBarra":true,"reservar":true,"borda":"topo"}}'
Check 'Dock no topo: Test-DockTop' @((Test-DockTop), (Test-DockMode)) @($true, $true)
[void](Take-Calls); $script:sent.Clear(); $script:placeSent = ''
Restore-NotchPlace
Check 'Dock no topo: Restore-NotchPlace vai para o centro do topo, sem flutuar' (@(Take-Calls | Where-Object { $_ -like 'Move-*' })) @('Move-NotchTo 800 0 False')
$pl = @($script:sent | Where-Object { $_.type -eq 'placement' })[-1]
Check 'Dock no topo: placement com edge top, layout dock, floating false, up false, edgeGap 0' @($pl.edge, $pl.layout, $pl.floating, $pl.up, $pl.edgeGap) @('top', 'dock', $false, $false, 0)
# Mudar só a borda manda placement de novo (a assinatura leva o edge)
$script:notchSettings.dock.borda = 'base'
$script:sent.Clear()
Send-Placement
Check 'Send-Placement: trocar a borda reenvia o placement (edge bottom)' @((@($script:sent | Where-Object { $_.type -eq 'placement' })).Count, $script:sent[$script:sent.Count - 1].edge) @(1, 'bottom')
Send-Placement
Check 'Send-Placement: nada mudou, nada reenviado' (@($script:sent | Where-Object { $_.type -eq 'placement' })).Count 1
# Modo Notch com dock.borda = topo guardado: nunca é topo (edge bottom)
$script:notchSettings = Read-Case '{"modo":"notch","dock":{"borda":"topo"}}'
Check 'Modo Notch ignora dock.borda' @((Test-DockTop), (Test-DockMode)) @($false, $false)
$script:sent.Clear(); $script:placeSent = ''
Send-Placement
Check 'Modo Notch: placement com edge bottom' $script:sent[$script:sent.Count - 1].edge 'bottom'
$script:notchSettings = Read-Case $cases[0].json
[void](Take-Calls)
$script:dragging = $false
Start-NotchDrag
Check 'Dock: Start-NotchDrag não arrasta' @($script:dragging, @(Take-Calls | Where-Object { $_ -like 'dragTimer*' }).Count) @($false, 0)
Reset-NotchPlace
Check 'Dock: Reset-NotchPlace não faz nada' (@(Take-Calls).Count) 0
$script:notchSettings = Read-Case ('{"modo":"notch","posicao":' + $TOP + '}')
$script:sent.Clear(); $script:placeSent = ''
Restore-NotchPlace
$pl = @($script:sent | Where-Object { $_.type -eq 'placement' })[-1]
Check 'Notch: posição salva e placement notch com moved' @(((Take-Calls | Where-Object { $_ -like 'Move-*' }) -join ';'), $pl.layout, $pl.moved, $pl.edgeGap) @('Move-NotchTo 480 0 False', 'notch', $true, 30)
Start-NotchDrag
Check 'Notch: Start-NotchDrag arrasta' @($script:dragging, ((Take-Calls | Where-Object { $_ -like 'dragTimer*' }) -join ';')) @($true, 'dragTimer.Start')
$script:dragging = $false

# ---------- 5. Reserva do dock (Get-DockReservePx) ----------
$res = @(
    @('Dock · Completo, barra escondida no Dock, reservar', '{"modo":"dock","variante":{"dock":"completo"},"dock":{"esconderBarra":true,"reservar":true}}', $true, 75),
    @('Dock · Completo com a barra do Windows visível também reserva (acima dela)', '{"modo":"dock","variante":{"dock":"completo"},"esconderBarra":true,"dock":{"esconderBarra":false,"reservar":true}}', $true, 75),
    @('Dock · Completo usa só reservar (reservarNeko não conta)', '{"modo":"dock","variante":{"dock":"completo"},"dock":{"esconderBarra":true,"reservar":false,"reservarNeko":true}}', $true, 0),
    @('Dock · Neko sem reservarNeko não reserva', '{"modo":"dock","variante":{"dock":"neko"},"dock":{"esconderBarra":true,"reservar":true}}', $true, 0),
    @('Dock · Neko com reservarNeko reserva a altura do dock', '{"modo":"dock","variante":{"dock":"neko"},"dock":{"esconderBarra":true,"reservar":false,"reservarNeko":true}}', $true, 75),
    @('Dock · Neko com reservarNeko lixo ("sim") não reserva', '{"modo":"dock","variante":{"dock":"neko"},"dock":{"reservarNeko":"sim"}}', $true, 0),
    @('config antiga (sem reservarNeko) no Dock · Neko não reserva', ('{"exibicao":"dinamico","esconderBarra":true,"dock":{"apps":true,"reservar":true,"onde":"barra"},"posicao":' + $BAR + '}'), $true, 0),
    @('Modo Notch nunca reserva', '{"modo":"notch","esconderBarra":true,"variante":{"dock":"neko"},"dock":{"esconderBarra":true,"reservar":true,"reservarNeko":true}}', $false, 0)
)
foreach ($r in $res) {
    $s = Read-Case $r[1]
    Check "reserva: $($r[0])" (Get-DockReservePx $s ([bool]$r[2]) 1.0 1.5) $r[3]
}
Check 'reserva: segue o zoom (G = 1,15)' (Get-DockReservePx (Read-Case $cases[0].json) $true 1.15 1.5) 87
Check 'reserva: Dock · Neko segue o zoom (G = 1,15)' (Get-DockReservePx (Read-Case '{"modo":"dock","variante":{"dock":"neko"},"dock":{"reservarNeko":true}}') $true 1.15 1.5) 87
# No topo a barra fica colada na borda: (40 + 0 + 4) x zoom x escala
$top = Read-Case '{"modo":"dock","variante":{"dock":"completo"},"dock":{"esconderBarra":true,"reservar":true,"borda":"topo"}}'
Check 'reserva no topo: M (1,0 x 1,5) = 66 px' (Get-DockReservePx $top $true 1.0 1.5) 66
Check 'reserva no topo: G (1,15 x 1,5) = 76 px' (Get-DockReservePx $top $true 1.15 1.5) 76
Check 'reserva na base continua 75 px (M)' (Get-DockReservePx (Read-Case $cases[0].json) $true 1.0 1.5) 75
Check 'reserva no topo: Dock · Neko com reservarNeko = 66 px' (Get-DockReservePx (Read-Case '{"modo":"dock","variante":{"dock":"neko"},"dock":{"reservarNeko":true,"borda":"topo"}}') $true 1.0 1.5) 66
# O espaço fica devolvido com tela cheia, jogo minimizado, Modo Jogo ligado ou anti-cheat aberto (a reserva não pode mudar a área útil quando o jogo troca a resolução)
Check 'espaço devolvido: nada por perto, reserva ativa' (Test-DockReserveHeld $false $false $false $false) $false
Check 'espaço devolvido: tela cheia' (Test-DockReserveHeld $true $false $false $false) $true
Check 'espaço devolvido: jogo minimizado pelo alt-tab' (Test-DockReserveHeld $false $true $false $false) $true
Check 'espaço devolvido: Modo Jogo ligado, antes do jogo abrir' (Test-DockReserveHeld $false $false $true $false) $true
Check 'espaço devolvido: anti-cheat aberto, antes do jogo abrir' (Test-DockReserveHeld $false $false $false $true) $true
$syncText = (Get-HostFunctionText (Join-Path $HOST_DIR 'dock.ps1') @('Sync-DockReserve')) -join "`n"
Check 'Sync-DockReserve usa Test-DockReserveHeld com Modo Jogo e anti-cheat' ($syncText -match 'Test-DockReserveHeld.*script:gameOn.*AnticheatOn') $true
Check 'reserva no topo: reservar desligado = 0' (Get-DockReservePx (Read-Case '{"modo":"dock","dock":{"reservar":false,"borda":"topo"}}') $true 1.0 1.5) 0
Check 'reserva no topo: Modo Notch nunca reserva' (Get-DockReservePx $top $false 1.0 1.5) 0
Check 'Get-DockReserveEdge: topo, base, lixo, ausente, sem config' @((Get-DockReserveEdge $top), (Get-DockReserveEdge (Read-Case $cases[0].json)), (Get-DockReserveEdge (Read-Case '{"dock":{"borda":"TOPO"}}')), (Get-DockReserveEdge (Read-Case '{}')), (Get-DockReserveEdge $null)) @('top', 'bottom', 'bottom', 'bottom', 'bottom')

# ---------- 5b. Faixa do AppBar (dock.cs, função pura Rect; nada de ABM_* de verdade) ----------
# O dock.cs carrega depois dos tipos do host (native.cs e apps.cs), como no notch2.ps1; só a função pura é chamada
try {
    Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
    if (-not ('Notch2.Native' -as [type])) { Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'native.cs'))) }
    if (-not ('Notch2.Apps.Windows' -as [type])) { Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'apps.cs'))) }
    if (-not ('Notch2.Dock.AppBar' -as [type])) { Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'dock.cs'))) }
    Check 'AppBar.Rect no topo: 0, 0, 2560, 66' ([Notch2.Dock.AppBar]::Rect(0, 0, 2560, 1600, 66, $true)) @(0, 0, 2560, 66)
    Check 'AppBar.Rect na base: 0, 1534, 2560, 1600' ([Notch2.Dock.AppBar]::Rect(0, 0, 2560, 1600, 66, $false)) @(0, 1534, 2560, 1600)
    Check 'AppBar.Rect antigo (5 argumentos) = base' ([Notch2.Dock.AppBar]::Rect(0, 0, 2560, 1600, 75)) @(0, 1525, 2560, 1600)
    Check 'AppBar.Rect: monitor com origem deslocada (topo)' ([Notch2.Dock.AppBar]::Rect(2560, 100, 4480, 1180, 40, $true)) @(2560, 100, 4480, 140)
    Check 'AppBar.Rect: altura fora dos limites (0 e maior que a tela)' @(([Notch2.Dock.AppBar]::Rect(0, 0, 100, 50, 0, $true))[3], ([Notch2.Dock.AppBar]::Rect(0, 0, 100, 50, 999, $true))[3], ([Notch2.Dock.AppBar]::Rect(0, 0, 100, 50, 999, $false))[1]) @(1, 50, 0)
} catch { Write-Host "FALHA AppBar.Rect: $_"; $script:failures++ }

# ---------- 6. Vigia: Test-BarraEscondida lê a escolha do modo atual ----------
$vigiaPath = Join-Path $REPO_DIR 'scripts\vigia.ps1'
$ARQ_BARRA = Join-Path $TMP 'barra.json'
$ARQ_CONFIG = Join-Path $TMP 'config.json'
foreach ($fnBlock in (Import-HostFunctions $vigiaPath @('Test-BarraEscondida'))) { . $fnBlock }
function Set-VigiaConfig([string]$sectionJson) { [IO.File]::WriteAllText($ARQ_CONFIG, '{"notch":' + $sectionJson + '}', (New-Object Text.UTF8Encoding $false)) }
foreach ($h in $hideCases) { Set-VigiaConfig $h[0]; Check "vigia: $($h[0])" (Test-BarraEscondida) $h[1] }
Set-VigiaConfig '{"modo":"notch","esconderBarra":false}'; [IO.File]::WriteAllText($ARQ_BARRA, '{"estado":0}')
Check 'vigia: barra.json existe = escondida (vale mais que a config)' (Test-BarraEscondida) $true
Remove-Item $ARQ_BARRA
Remove-Item $ARQ_CONFIG
Check 'vigia: sem config = não escondida' (Test-BarraEscondida) $false

# O vigia de verdade (simulado): carrega o settings-extra.ps1 e encerra quando o modo atual não esconde a barra
function Invoke-Vigia([string]$sectionJson, [int]$waitS) {
    $dir = Join-Path $TMP ('vigia-' + [guid]::NewGuid().ToString('n').Substring(0, 6))
    $null = New-Item -ItemType Directory -Force -Path $dir
    [IO.File]::WriteAllText((Join-Path $dir 'config.json'), '{"notch":' + $sectionJson + '}', (New-Object Text.UTF8Encoding $false))
    $hostMutexName = 'Local\teste-modos-host-' + [guid]::NewGuid().ToString('n').Substring(0, 6)
    $hostMutex = New-Object Threading.Mutex($true, $hostMutexName)   # o "host" está aberto: o vigia não tenta reabrir
    $env:NOTCH_DATA_DIR = $dir; $env:NOTCH_MUTEX_NAME = $hostMutexName; $env:NOTCH_VIGIA_MUTEX = 'Local\teste-modos-vigia-' + [guid]::NewGuid().ToString('n').Substring(0, 6)
    try {
        # conhost --headless: sem janela nenhuma (com o Windows Terminal padrão, -WindowStyle Hidden ainda abre uma); sai junto com o filho
        $ps51 = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
        $p = Start-Process -FilePath "$env:WINDIR\System32\conhost.exe" -ArgumentList @('--headless', "`"$ps51`"", '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$vigiaPath`"", '-IntervaloS', '1', '-Simular') -PassThru
        $exited = $p.WaitForExit($waitS * 1000)
        if (-not $exited) {
            [IO.File]::WriteAllText((Join-Path $dir 'vigia.desligado'), '')   # ainda vigiando: encerra pelo marcador (como o Ajustes › Sobre)
            if (-not $p.WaitForExit(8000)) { $p.Kill() }
        }
    } finally {
        Remove-Item Env:NOTCH_DATA_DIR, Env:NOTCH_MUTEX_NAME, Env:NOTCH_VIGIA_MUTEX -ErrorAction SilentlyContinue
        $hostMutex.ReleaseMutex(); $hostMutex.Dispose()
    }
    $log = $(if (Test-Path (Join-Path $dir 'vigia.log')) { Get-Content (Join-Path $dir 'vigia.log') -Raw -Encoding UTF8 } else { '' })
    @{ exited = $exited; log = $log }
}
$r = Invoke-Vigia '{"modo":"notch","esconderBarra":false,"dock":{"esconderBarra":true}}' 8
Check 'vigia real: Notch sem barra escondida (Dock lembra escondida) encerra' @($r.exited, ($r.log -match 'não está escondida'), ($r.log -match 'settings-extra')) @($true, $true, $false)
$r = Invoke-Vigia '{"modo":"dock","esconderBarra":false,"dock":{"esconderBarra":true}}' 4
Check 'vigia real: Dock com a barra escondida continua vigiando' @($r.exited, ($r.log -match 'não está escondida'), ($r.log -match 'settings-extra')) @($false, $false, $false)

# ---------- 7. Cópia da config real (opcional) ----------
if ($RealConfig) {
    $raw = From-Json ([IO.File]::ReadAllText($RealConfig))
    $script:cfgNow = $raw
    $s = Get-NotchSettings
    $script:notchSettings = $s
    $hide = ConvertTo-UiHideTaskbar $s
    Write-Host ''
    Write-Host "config real (cópia): modo=$($s.modo) variante=$($s.variante.notch)/$($s.variante.dock) barra notch=$($hide.notch) dock=$($hide.dock) posicao=$([bool]$s.posicao) telas=$(@($s.telas.Keys).Count) tela=$($s.tela)"
    Write-Host "                     reserva (M, escala 1,5)=$(Get-DockReservePx $s (Test-DockMode) 1.0 1.5) px; dock=$((@($s.dock.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" })) -join ' ')"
    Check 'config real (cópia): Dock · Completo com a barra escondida no Dock e reserva' @($s.modo, $s.variante.dock, $hide.dock, ((Get-DockReservePx $s (Test-DockMode) 1.0 1.5) -gt 0)) @('dock', 'completo', $true, $true)
}

Remove-Item $TMP -Recurse -Force -ErrorAction SilentlyContinue
Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) FALHA(S)" -ForegroundColor Red; exit 1 }
Write-Host 'Tudo certo' -ForegroundColor Green
exit 0
