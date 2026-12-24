# Teste dos ajustes do notch pelo celular (host): notchConfigPatch validado de novo, junção chave por chave em cima do salvo (Merge-PhoneSettings),
# Complete-NotchSettingsSave, recusa no Modo Jogo e na tela cheia, log sem valores. Funções reais do host com o Windows simulado: nada de janela,
# ponte ou config.json de verdade (tudo numa pasta temporária).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\celular-ajustes.test.ps1   (Windows PowerShell 5.1)
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-ajustes-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $TMP
$script:failures = 0
$script:calls = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]
$script:logLines = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Get-HostFunctionText([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text }
}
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
function From-Json([string]$json) { if ($json) { $json | ConvertFrom-Json } else { $null } }
function Json($o) { ConvertTo-Json $o -Depth 10 -Compress }

# ----- o host, com o Windows falso -----
Add-Type -AssemblyName WindowsBase
$DATA = $TMP
$ROOT = Split-Path $HOST_DIR -Parent
$WINDOW_W = 900; $WINDOW_H = 420
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function Test-Capability([string]$name) { $true }
function Find-NodeExe { 'node' }
$win = $null
. (Join-Path $HOST_DIR 'settings-extra.ps1')
. (Join-Path $HOST_DIR 'shortcuts.ps1'); . (Join-Path $HOST_DIR 'settings.ps1')
. (Join-Path $HOST_DIR 'placement.ps1')
. (Join-Path $HOST_DIR 'phone.ps1')
. (Join-Path $HOST_DIR 'phone-mirror.ps1')
. (Join-Path $HOST_DIR 'phone-settings.ps1')
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'monitors.ps1') @('ConvertTo-ScreenPlace', 'Add-NotchScreens'))) { . $fnBlock }
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'dock.ps1') @('Get-DockReservePx', 'Get-DockReserveEdge'))) { . $fnBlock }
$DOCK_RESERVE_EXTRA = 4

$SCREEN = @{ key = 'TELA1'; primary = $true; left = 0; top = 0; width = 1600; bottom = 1000; scale = 1.5; handle = 1; name = 'Tela 1' }
function Get-NotchMonitors { @($SCREEN) }
function Update-NotchMonitors { $script:monitor = $SCREEN }
function Get-ActiveMonitor { $SCREEN }
function Save-NotchSection([switch]$Here) { $script:saves++; $script:savedSection = ConvertFrom-Json (ConvertTo-Json $script:notchSettings -Depth 10) }
$miniSystemTimer = New-FakeTimer 'miniSystemTimer'
$miniPowerTimer = New-FakeTimer 'miniPowerTimer'
function Send-MiniPower { $script:calls.Add('Send-MiniPower') }
foreach ($fn in 'Set-NotchZoom', 'Update-FpsNeed', 'Sync-TaskbarHidden', 'Sync-DockReserve', 'Sync-DockWindow', 'Sync-WinKey', 'Sync-KeyOsd', 'Sync-Watchdog', 'Sync-NotchModules', 'Update-QueueDispatch', 'Update-NotificationBadges', 'Sync-TraySpy') {
    Set-Item -Path "function:script:$fn" -Value ([scriptblock]::Create("`$script:calls.Add('$fn')"))
}
$script:uiReady = $true
$script:apiProblem = $null
$script:saves = 0
$script:gameOn = $false
$script:fullscreen = $false
$script:phoneUiWhy = ''
function Test-ApiFolders($paths) { $script:apiProblem }
function Invoke-UiMessage($json) { $script:calls.Add('Invoke-UiMessage'); $script:uiMsgs.Add([string]$json) }
$script:uiMsgs = New-Object System.Collections.Generic.List[string]

function Read-Case([string]$sectionJson) {
    $script:cfgNow = $(if ($sectionJson) { From-Json ('{"notch":' + $sectionJson + '}') } else { $null })
    Get-NotchSettings
}
function Read-NoteConfig { $script:cfgNow }
function Patch([string]$json) { From-Json $json }

# Um config cheio: o que o celular não pode tocar tem valores fora do padrão
$FULL = '{"modo":"notch","tamanho":"M","fino":false,"som":true,"foco":25,"reunioes":true,"filaAuto":true,"abrirPainel":"passar",
 "celular":{"ligado":true,"notchInteiro":true},"api":{"ligada":true},"teclaWin":{"ligado":true,"altTab":true},
 "dock":{"esconderBarra":true,"reservar":false,"reservarNeko":true,"borda":"topo"},"esconderBarra":true,"avisoTeclas":false,"atalhoPedido":false,"desktopClique":true,"usoAoVivo":false,
 "contasUso":{"0123456789ab":"Pessoal"},"controle":{"ordem":["wifi","volume"],"ocultos":[]},
 "modulos":{"claude":true,"ia":true,"trabalho":true,"docker":true}}'
$OUTSIDE = 'celular', 'api', 'teclaWin', 'dock', 'atalhos', 'contasUso', 'controle', 'esconderBarra', 'avisoTeclas', 'rodaVolume', 'atalhoPedido', 'desktopClique', 'usoAoVivo', 'posicao', 'telas', 'tela'
function Outside($s) { ($OUTSIDE | ForEach-Object { "$_=" + (Json $s[$_]) }) -join '|' }

# ---------- 1. {thin:true}: só o fino muda, o resto de fora fica idêntico ----------
$s = Read-Case $FULL
$s.celular.ligado = $true; $s.celular.notchInteiro = $true
$script:notchSettings = $s
$before = Outside $script:notchSettings
$beforeAll = Json $script:notchSettings
$script:saves = 0; $script:calls.Clear(); $script:sent.Clear(); $script:logLines.Clear()
$msg = ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch","patch":{"thin":true}}') $false
Check 'patch válido vira mensagem com type e patch' @($msg.type, $msg.patch.thin) @('notchConfigPatch', $true)
Merge-PhoneSettings $msg.patch
Check 'thin: fino ligado' $script:notchSettings.fino $true
Check 'thin: celular, api, teclaWin, dock, atalhos, contasUso, controle, esconderBarra... idênticos' (Outside $script:notchSettings) $before
Check 'thin: celular.ligado e notchInteiro continuam ligados' @($script:notchSettings.celular.ligado, $script:notchSettings.celular.notchInteiro) @($true, $true)
Check 'thin: o conjunto só difere em fino' ((Json $script:notchSettings) -replace '"fino":true', '"fino":false') $beforeAll
Check 'fim do salvamento: grava, aplica, manda a interface e reavalia a fila' @($script:saves, ($script:calls -contains 'Update-QueueDispatch'), ($script:calls -contains 'Sync-NotchModules'), @($script:sent | Where-Object { $_.type -eq 'notchConfig' }).Count) @(1, $true, $true, 1)
Check 'interface recebe thin ligado' @($script:sent | Where-Object { $_.type -eq 'notchConfig' })[0].thin $true

# ---------- 2. chave proibida, maiúscula, vazio ----------
foreach ($bad in '{"phone":{"on":true}}', '{"Phone":{}}', '{"api":{"on":true}}', '{"winKey":{}}', '{"dock":{}}', '{"shortcuts":[]}', '{"hideTaskbar":{}}', '{"usageAccounts":{}}', '{"control":{}}', '{"__proto__":{"x":1}}', '{"Thin":true}', '{}', '{"thin":true,"phone":{}}') {
    $script:phoneUiWhy = ''
    $r = ConvertTo-PhoneUiMessage (Patch ('{"type":"notchConfigPatch","patch":' + $bad + '}')) $true
    Check "recusa $bad" @(($null -eq $r), $script:phoneUiWhy) @($true, 'campo')
}
$script:phoneUiWhy = ''
Check 'patch que não é objeto é recusado' @(($null -eq (ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch","patch":[1]}') $true)), $script:phoneUiWhy) @($true, 'campo')
Check 'sem patch é recusado' ($null -eq (ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch"}') $true)) $true
Check 'nada mudou depois das recusas' (Outside $script:notchSettings) $before

# ---------- 3. módulos: chat e work nunca mudam ----------
$script:notchSettings = Read-Case $FULL
$m = ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch","patch":{"modules":{"claude":false,"docker":false}}}') $false
Merge-PhoneSettings $m.patch
Check 'módulos: claude e docker desligam' @($script:notchSettings.modulos.claude, $script:notchSettings.modulos.docker) @($false, $false)
Check 'módulos: chat e trabalho continuam como estavam' @($script:notchSettings.modulos.ia, $script:notchSettings.modulos.trabalho) @($true, $true)
$script:phoneUiWhy = ''
Check 'módulos com chat é recusado inteiro' @(($null -eq (ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch","patch":{"modules":{"chat":false}}}') $true)), $script:phoneUiWhy) @($true, 'campo')
Check 'módulos com work é recusado' ($null -eq (ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch","patch":{"modules":{"work":false}}}') $true)) $true
Check 'módulo com valor que não é booleano é recusado' ($null -eq (ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch","patch":{"modules":{"claude":"nao"}}}') $true)) $true
# direto no Merge (defesa em profundidade): chat e work ignorados
$script:notchSettings = Read-Case $FULL
Merge-PhoneSettings (Patch '{"modules":{"claude":false,"chat":false,"work":false}}')
Check 'Merge direto: só o claude muda' @($script:notchSettings.modulos.claude, $script:notchSettings.modulos.ia, $script:notchSettings.modulos.trabalho) @($false, $true, $true)

# ---------- 4. layout só com confirmação ----------
$script:notchSettings = Read-Case $FULL
$script:phoneUiWhy = ''
$r = ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch","patch":{"layout":"dock"}}') $false
Check 'layout sem confirmação: confirmacao' @(($null -eq $r), $script:phoneUiWhy) @($true, 'confirmacao')
$r = ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch","patch":{"layout":"dock"}}') $true
Merge-PhoneSettings $r.patch
Check 'layout com confirmação: modo dock' $script:notchSettings.modo 'dock'
Check 'layout lixo é recusado' ($null -eq (ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch","patch":{"layout":"janela"}}') $true)) $true
# Os dois (both): a mesma confirmação; vira modo 'ambos' no config; 'ambos' (pt) e 'Both' não passam pelo celular
$script:phoneUiWhy = ''
$r = ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch","patch":{"layout":"both"}}') $false
Check 'both sem confirmação: confirmacao' @(($null -eq $r), $script:phoneUiWhy) @($true, 'confirmacao')
$r = ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch","patch":{"layout":"both"}}') $true
Merge-PhoneSettings $r.patch
Check 'both com confirmação: modo ambos' $script:notchSettings.modo 'ambos'
foreach ($bad in 'ambos', 'Both', 'BOTH') {
    $script:phoneUiWhy = ''
    $r = ConvertTo-PhoneUiMessage (Patch ('{"type":"notchConfigPatch","patch":{"layout":"' + $bad + '"}}')) $true
    Check "layout $bad é recusado (campo)" @(($null -eq $r), $script:phoneUiWhy) @($true, 'campo')
}
Merge-PhoneSettings ((ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch","patch":{"layout":"notch"}}') $true).patch)
Check 'de volta ao notch' $script:notchSettings.modo 'notch'

# ---------- 5. Modo Jogo e tela cheia: o pedido nem chega ao Merge ----------
$null = New-Item -ItemType Directory -Force -Path $PHONE_DIR, $PHONE_INTERFACE
$script:phoneMirrorOn = $true
function Put-Ui([string]$name, [string]$text) { [IO.File]::WriteAllText((Join-Path $PHONE_INTERFACE $name), $text) }
$REQ = '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"notchConfigPatch","patch":{"thin":true}}}'
$script:notchSettings = Read-Case $FULL
$script:saves = 0; $script:logLines.Clear()
$script:gameOn = $true
Put-Ui 'a.json' $REQ; Invoke-PhoneUiPass
Check 'Modo Jogo: recusado, nada gravado, fino igual' @($script:saves, $script:notchSettings.fino, (($script:logLines -join "`n") -match 'notchConfigPatch recusado \(jogo\)')) @(0, $false, $true)
$script:gameOn = $false; $script:fullscreen = $true
Put-Ui 'b.json' $REQ; Invoke-PhoneUiPass
Check 'tela cheia: recusado, nada gravado' @($script:saves, $script:notchSettings.fino) @(0, $false)
$script:fullscreen = $false
$script:logLines.Clear(); $script:sent.Clear()
Put-Ui 'c.json' $REQ; Invoke-PhoneUiPass
Check 'fluxo inteiro por arquivo: grava uma vez, fino ligado, Invoke-UiMessage não é chamado' @($script:saves, $script:notchSettings.fino, $script:uiMsgs.Count, @($script:sent | Where-Object { $_.type -eq 'notchConfig' }).Count) @(1, $true, 0, 1)
Check 'arquivo do celular apagado' (@([IO.Directory]::GetFiles($PHONE_INTERFACE)).Count) 0
Put-Ui 'd.json' '{"v":1,"confirm":false,"message":{"type":"notchConfigPatch","patch":{"layout":"dock"}}}'
$script:saves = 0; $script:logLines.Clear(); Invoke-PhoneUiPass
Check 'layout sem confirm por arquivo: recusado (confirmacao)' @($script:saves, (($script:logLines -join "`n") -match 'recusado \(confirmacao\)')) @(0, $true)
Check 'notchConfigPatch não vale no Modo Jogo (Test-PhoneUiLight)' (Test-PhoneUiLight @{ type = 'notchConfigPatch' }) $false

# ---------- 6. valores fora do formato ----------
foreach ($bad in '{"size":"X"}', '{"size":"m"}', '{"focusMinutes":30}', '{"focusMinutes":"25"}', '{"thin":"sim"}', '{"sound":1}', '{"variant":{"notch":"full","dock":"neko"}}', '{"variant":{"notch":"neko"}}', '{"openPanel":"toque"}',
                 '{"usageAlerts":{"on":true,"levels":[60]}}', '{"usageAlerts":{"on":true,"levels":[90,90]}}', '{"usageAlerts":{"on":true}}', '{"closed":{"foo":true}}', '{"closed":{"time":"sim"}}',
                 '{"neko":{"lixo":1}}', '{"neko":"x"}', '{"style":{"lixo":1}}', '{"style":[]}') {
    $script:phoneUiWhy = ''
    $r = ConvertTo-PhoneUiMessage (Patch ('{"type":"notchConfigPatch","patch":' + $bad + '}')) $true
    Check "formato inválido $bad" @(($null -eq $r), $script:phoneUiWhy) @($true, 'campo')
}
foreach ($ok in '{"size":"G"}', '{"focusMinutes":50}', '{"variant":{"notch":"strip","dock":"full"}}', '{"openPanel":"click"}', '{"closed":{"time":false,"fps":true}}', '{"autoQueue":false}', '{"meetingAlerts":false}', '{"sound":false}') {
    Check "formato válido $ok" ($null -ne (ConvertTo-PhoneUiMessage (Patch ('{"type":"notchConfigPatch","patch":' + $ok + '}')) $true)) $true
}
# aplicação de cada chave
$script:notchSettings = Read-Case $FULL
Merge-PhoneSettings (ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch","patch":{"size":"G","focusMinutes":50,"openPanel":"click","sound":false,"meetingAlerts":false,"autoQueue":false,"variant":{"notch":"strip","dock":"full"},"closed":{"time":false}}}') $false).patch
Check 'aplica size, foco, painel, som, reuniões, fila, variante' @($script:notchSettings.tamanho, $script:notchSettings.foco, $script:notchSettings.abrirPainel, $script:notchSettings.som, $script:notchSettings.reunioes, $script:notchSettings.filaAuto, $script:notchSettings.variante.notch, $script:notchSettings.variante.dock) @('G', 50, 'clicar', $false, $false, $false, 'faixa', 'completo')
Check 'closed: só o item enviado muda' @($script:notchSettings.fechado.hora, $script:notchSettings.fechado.mascote) @($false, $true)

# ---------- 7. style com lixo mantém ----------
$script:notchSettings = Read-Case $FULL
$styleBefore = Json $script:notchSettings.estilo
Merge-PhoneSettings (Patch '{"style":{"notch":"SEGREDO-AJUSTE","limitOnEdge":"xx"}}')
Check 'style com lixo: estilo igual' (Json $script:notchSettings.estilo) $styleBefore
Merge-PhoneSettings (Patch '{"style":{"dockSameAsNotch":false}}')
Check 'style válido muda' $script:notchSettings.estilo.dockIgual $false

# ---------- 8. usageAlerts: lista de 1 item continua lista ----------
$script:notchSettings = Read-Case $FULL
$m = ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch","patch":{"usageAlerts":{"on":true,"levels":[90]}}}') $false
Merge-PhoneSettings $m.patch
Check 'usageAlerts [90]: grava lista de 1 item' @($script:notchSettings.avisosUso.ligado, ($script:notchSettings.avisosUso.niveis -is [array]), @($script:notchSettings.avisosUso.niveis).Count, @($script:notchSettings.avisosUso.niveis)[0]) @($true, $true, 1, 90)
Check 'usageAlerts no json gravado é lista' ((Json $script:notchSettings.avisosUso) -match '"niveis":\[90\]') $true
Merge-PhoneSettings (ConvertTo-PhoneUiMessage (Patch '{"type":"notchConfigPatch","patch":{"usageAlerts":{"on":false,"levels":[]}}}') $false).patch
Check 'usageAlerts vazio: lista vazia' @($script:notchSettings.avisosUso.ligado, @($script:notchSettings.avisosUso.niveis).Count) @($false, 0)

# ---------- 9. log: só as chaves, nunca valores ----------
$script:notchSettings = Read-Case $FULL
$script:logLines.Clear()
Merge-PhoneSettings (Patch '{"thin":true,"style":{"notch":"SEGREDO-AJUSTE"}}')
$log = $script:logLines -join "`n"
Check 'log traz as chaves mudadas' ($log -match 'ajustes mudados \(thin,style\)') $true
Check 'log sem valores nem SEGREDO-AJUSTE' ($log -match 'SEGREDO|true') $false

# ---------- 10. sem config na memória: não faz nada ----------
$script:notchSettings = $null; $script:saves = 0
Merge-PhoneSettings (Patch '{"thin":true}')
Check 'sem configuração carregada: nada é gravado' $script:saves 0

# ---------- 11. o Invoke-UiMessage ignora tipo desconhecido (notchConfigPatch vindo da interface do PC) ----------
$src = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1'))
Check 'Invoke-UiMessage não tem tratador de notchConfigPatch' ($src -match "'notchConfigPatch'\s*\{") $false

# ---------- 12. atalhoPedido (ask-keys.ps1): lido com padrão ligado, mandado à interface como askKeys; o celular nunca mexe ----------
Check 'atalhoPedido: sem a chave vale ligado; false desliga; lixo vale o padrão' @((Read-Case '{}').atalhoPedido, (Read-Case '{"atalhoPedido":false}').atalhoPedido, (Read-Case '{"atalhoPedido":"nao"}').atalhoPedido, (Read-Case '{"atalhoPedido":0}').atalhoPedido) @($true, $false, $true, $true)
$script:notchSettings = Read-Case '{"atalhoPedido":false}'; $script:sent.Clear()
Send-NotchSettings
Check 'atalhoPedido: a interface recebe askKeys com o valor salvo' @(@($script:sent | Where-Object { $_.type -eq 'notchConfig' })[0].askKeys) @($false)
$script:notchSettings = Read-Case ''; $script:sent.Clear()
Send-NotchSettings
Check 'atalhoPedido: sem config na máquina a interface recebe askKeys ligado' @(@($script:sent | Where-Object { $_.type -eq 'notchConfig' })[0].askKeys) @($true)
Check 'atalhoPedido: o patch do celular não tem a chave (nem askKeys)' @(((Get-Content (Join-Path $HOST_DIR 'phone-settings.ps1') -Raw) -match 'atalhoPedido|askKeys')) @($false)

# ---------- 13. cartaoPrint (screenshots.ps1): lido com padrão ligado, mandado à interface como screenshotCard, salvo sem o campo mantém; o celular nunca mexe ----------
Check 'cartaoPrint: sem a chave vale ligado; false desliga; lixo vale o padrão' @((Read-Case '{}').cartaoPrint, (Read-Case '{"cartaoPrint":false}').cartaoPrint, (Read-Case '{"cartaoPrint":"nao"}').cartaoPrint, (Read-Case '{"cartaoPrint":0}').cartaoPrint) @($true, $false, $true, $true)
$script:notchSettings = Read-Case '{"cartaoPrint":false}'; $script:sent.Clear()
Send-NotchSettings
Check 'cartaoPrint: a interface recebe screenshotCard com o valor salvo' @(@($script:sent | Where-Object { $_.type -eq 'notchConfig' })[0].screenshotCard) @($false)
$script:notchSettings = Read-Case ''; $script:sent.Clear()
Send-NotchSettings
Check 'cartaoPrint: sem config na máquina a interface recebe screenshotCard ligado' @(@($script:sent | Where-Object { $_.type -eq 'notchConfig' })[0].screenshotCard) @($true)
Check 'cartaoPrint: o patch do celular não tem a chave (nem screenshotCard)' @(((Get-Content (Join-Path $HOST_DIR 'phone-settings.ps1') -Raw) -match 'cartaoPrint|screenshotCard')) @($false)

Remove-Item -Recurse -Force $TMP -ErrorAction SilentlyContinue
if ($script:failures -gt 0) { Write-Host "`n$($script:failures) falha(s)." -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo." -ForegroundColor Green
