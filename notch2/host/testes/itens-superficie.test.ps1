# Teste dos itens de cada superfície (itens <-> surfaceItems): o padrão de Só notch, Só dock e "Os dois", as chaves de hoje que continuam valendo, a ordem salva que se completa,
# lixo, ida e volta pt -> interface -> pt, o JSON que chega à interface (profundidade 5: lista vazia, de 1 item e cheia), Save-NotchSettings simulado (sem o campo mantém,
# vazio não grava a chave), as opções do dock (esconder sozinho e ícones que crescem) e as leituras que seguem o que está à mostra.
# Funções reais do host (settings-extra.ps1, settings.ps1, tray.ps1 e dock.ps1) com o resto falso: nada de janela nem config.json real.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\itens-superficie.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:sent = New-Object System.Collections.Generic.List[object]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function From-Json([string]$json) { if ($json) { $json | ConvertFrom-Json } else { $null } }
function Import-HostFunctions([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $texts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text })
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}

# ----- o host, com o resto falso -----
function Write-NotchLog($msg) { }
function Send-ToUi($obj) { $script:sent.Add((ConvertTo-Json $obj -Compress -Depth 5)) }   # mesma profundidade do window.ps1
. (Join-Path $HOST_DIR 'settings-extra.ps1')
. (Join-Path $HOST_DIR 'shortcuts.ps1'); . (Join-Path $HOST_DIR 'settings.ps1')
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'config.ps1') @('ConvertTo-NoteJson'))) { . $fnBlock }
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'tray.ps1') @('Test-TrayPromotedAllowed'))) { . $fnBlock }
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'dock.ps1') @('Get-DockReservePx', 'Get-DockReserveEdge'))) { . $fnBlock }
$DOCK_PILL_H = 40; $DOCK_EDGE_GAP = 6; $DOCK_TOP_GAP = 0; $DOCK_RESERVE_EXTRA = 4
function Add-NotchScreens($s, $cfg) { }
function Use-NotchSettings { }
function Update-QueueDispatch { }
function Save-NotchSection { $script:savedText = ConvertTo-NoteJson $script:notchSettings; $script:savedSection = ConvertFrom-Json $script:savedText }
function Read-NoteConfig { $script:cfgNow }
function Read-Case([string]$sectionJson) {
    $script:cfgNow = $(if ($sectionJson) { From-Json ('{"notch":' + $sectionJson + '}') } else { $null })
    Get-NotchSettings
}
# A mensagem que a interface manda: o que o host mandou, como notchConfigSave
function Get-UiMessage {
    $script:sent.Clear()
    Send-NotchSettings
    $ui = ConvertFrom-Json $script:sent[0]
    $ui.type = 'notchConfigSave'
    $ui
}
# Os ids ligados (ou todos) da superfície, na ordem
function Format-On($s, [string]$surface) { (@(foreach ($st in (Get-SurfaceItemStates $s $surface)) { if ($st.on) { $st.id } })) -join ' ' }
function Format-Order($s, [string]$surface) { (@(foreach ($st in (Get-SurfaceItemStates $s $surface)) { $st.id })) -join ' ' }
# O itens limpo numa linha só: "notch:ordem=a|b;ligados=x=1|y=0 / ambos.dock:..."
function Format-Items($items) {
    $clean = ConvertTo-SurfaceItems $items
    $fmt = { param($l) "ordem=$(@($l.ordem) -join '|');ligados=$(@(foreach ($k in $l.ligados.Keys) { "$k=$([int]$l.ligados[$k])" }) -join '|')" }
    $parts = @(foreach ($k in $clean.Keys) {
        if ($k -ceq 'ambos') { foreach ($b in $clean.ambos.Keys) { "ambos.${b}:$(& $fmt $clean.ambos[$b])" } } else { "${k}:$(& $fmt $clean[$k])" }
    })
    $parts -join ' / '
}

$ORDER_NOTCH = 'neko agents fps queue system battery usage limit media status date time bell'
$ORDER_DOCK = 'neko windows apps agents fps queue system battery usage limit media trayIcons tray status date time bell desktop'

# ---------- 1. O padrão, sem `itens` ----------
$s = Read-Case '{"modo":"notch"}'
Check 'Só notch: ordem padrão' (Format-Order $s 'notch') $ORDER_NOTCH
Check 'Só notch: o que aparece hoje (tudo menos CPU e RAM, data, status e sino)' (Format-On $s 'notch') 'neko agents fps queue battery usage limit media time'
$s = Read-Case '{"modo":"dock"}'
Check 'Só dock: ordem padrão' (Format-Order $s 'dock') $ORDER_DOCK
Check 'Só dock: o que aparece hoje (sem ⊞ e sem ícones da bandeja)' (Format-On $s 'dock') 'neko apps agents fps queue battery usage limit media tray status date time bell desktop'
$s = Read-Case '{"modo":"ambos"}'
Check 'Os dois, notch: hora, data, status, música e Claude em cima; sem Neko e sem CPU/RAM' (Format-On $s 'notch') 'agents fps queue battery usage limit media status date time bell'
Check 'Os dois, dock: ⊞, apps, bandeja e Neko' (Format-On $s 'dock') 'neko windows apps trayIcons tray'
$both = @(((Format-On $s 'notch') -split ' ') + ((Format-On $s 'dock') -split ' '))
Check 'Os dois: nada repetido no padrão' (@($both | Group-Object | Where-Object { $_.Count -gt 1 }).Count) 0
Check 'sem modo no config: Só notch' (Format-On (Read-Case '{}') 'notch') 'neko agents fps queue battery usage limit media time'
Check 'sem config.json: Só notch' (Format-On (Read-Case '') 'notch') 'neko agents fps queue battery usage limit media time'
Check 'sem itens: a chave não entra' (Read-Case '{"modo":"ambos"}').Contains('itens') $false
Check 'itens vazios ou lixo: a chave não entra' (@('{"itens":{"notch":{"ordem":[],"ligados":{}}}}', '{"itens":5}', '{"itens":"x"}', '{"itens":[1]}', '{"itens":{"notch":7}}') | ForEach-Object { (Read-Case $_).Contains('itens') }) @($false, $false, $false, $false, $false)

# ---------- 2. As chaves de hoje continuam valendo em Só notch e Só dock ----------
$s = Read-Case '{"modo":"notch","fechado":{"mascote":false,"fila":false,"sistema":true,"hora":false},"itens":{"notch":{"ligados":{"neko":true,"time":true,"queue":true,"date":true}}}}'
Check 'Só notch: closed.* manda e `ligados` não conta; data, status e sino vêm de `ligados`' (Format-On $s 'notch') 'agents fps system battery usage limit media date'
$s = Read-Case '{"modo":"dock","dock":{"status":false,"data":false,"bandeja":true},"fechado":{"agentes":false},"itens":{"dock":{"ligados":{"status":true,"date":true,"trayIcons":false,"agents":true,"neko":false,"windows":true}}}}'
Check 'Só dock: dock.status, dock.data, dock.bandeja e closed.* mandam; Neko e ⊞ vêm de `ligados`' (Format-On $s 'dock') 'windows apps fps queue battery usage limit media trayIcons tray time bell desktop'
$s = Read-Case '{"modo":"dock","itens":{"dock":{"ligados":{"apps":false,"tray":false,"bell":false,"desktop":false}}}}'
Check 'Só dock: apps, bandeja, sino e canto da área de trabalho saem por `ligados`' (Format-On $s 'dock') 'neko agents fps queue battery usage limit media status date time'

# ---------- 3. "Os dois": `ligados` vale para todos, a ordem se completa ----------
$ambos = '{"modo":"ambos","fechado":{"fila":false},"itens":{"ambos":{"notch":{"ordem":["time","neko"],"ligados":{"date":false,"neko":true,"queue":true,"windows":true}},"dock":{"ligados":{"time":true,"neko":false,"windows":false,"status":true}}}}}'
$s = Read-Case $ambos
Check 'Os dois, notch: id de outro lugar (⊞) é descartado; o Neko fica no começo mesmo salvo depois' (Format-Order $s 'notch') 'neko agents fps queue system battery usage limit media status date time bell'
Check 'Os dois, notch: o que aparece' (Format-On $s 'notch') 'neko agents fps queue battery usage limit media status time bell'
Check 'Os dois, dock: o que aparece' (Format-On $s 'dock') 'apps trayIcons tray status time'
$s = Read-Case '{"modo":"ambos","fechado":{"fila":false,"fps":false},"itens":{"notch":{"ligados":{"queue":true}},"dock":{"ligados":{"neko":false}}}}'
Check 'Os dois segue closed.* enquanto não mexerem, e as listas de Só notch e Só dock não contam' (Format-On $s 'notch') 'agents battery usage limit media status date time bell'
Check 'Os dois: o dock de Só dock não vaza' (Format-On $s 'dock') 'neko windows apps trayIcons tray'
Check 'ordem em Só notch vale também fora de "Os dois"' (Format-Order (Read-Case '{"modo":"notch","itens":{"notch":{"ordem":["bell","neko","usage"]}}}') 'notch') 'neko agents fps queue system battery bell usage limit media status date time'
Check 'ordem: item que falta entra logo depois do vizinho de antes que já está na lista' ((Get-SurfaceItemOrder 'dock' @('tray', 'neko')) -join ' ') 'neko windows apps agents fps queue system battery usage limit media trayIcons tray status date time bell desktop'

# ---------- 4. Lixo ----------
Check 'lixo: id desconhecido, repetido, de outro lugar e sem ser texto sai; valor que não é booleano sai' (Format-Items (From-Json '{"notch":{"ordem":["neko","neko","windows","zzz",3,null],"ligados":{"neko":"sim","apps":true,"bell":true,"date":1}}}')) 'notch:ordem=neko;ligados=bell=1'
Check 'lixo: ordem que não é lista vale vazia, `ligados` que não é objeto vale vazio' (Format-Items (From-Json '{"notch":{"ordem":"neko","ligados":[true]},"dock":{"ordem":{"a":1},"ligados":"x"}}')) ''
Check 'lixo: `ambos` que não é objeto vale vazio' (Format-Items (From-Json '{"ambos":5}')) ''
Check 'lixo: lista de 1 item continua lista' ((ConvertTo-SurfaceItems (From-Json '{"dock":{"ordem":["tray"]}}')).dock.ordem.GetType().Name) 'Object[]'
Check 'lixo: ordem e ligados com tudo' (Format-Items (From-Json '{"ambos":{"dock":{"ordem":["tray","neko"],"ligados":{"windows":false,"neko":true}}}}')) 'ambos.dock:ordem=tray|neko;ligados=neko=1|windows=0'
Check 'itens $null vale vazio' (Format-Items $null) ''

# ---------- 5. Ida e volta pt -> interface -> pt ----------
$cases = @(
    '{"modo":"notch","itens":{"notch":{"ordem":["time","neko"],"ligados":{"bell":true,"date":true}}}}',
    '{"modo":"dock","itens":{"dock":{"ordem":["tray"],"ligados":{"windows":true,"neko":false}}}}',
    $ambos,
    '{"modo":"ambos","itens":{"ambos":{"notch":{"ligados":{"status":false}}}}}'
)
foreach ($json in $cases) {
    $before = Read-Case $json
    $script:notchSettings = $before
    $ui = Get-UiMessage
    Save-NotchSettings $ui
    Check "ida e volta: $json" (Format-Items $script:notchSettings.itens) (Format-Items $before.itens)
    Check "ida e volta (config gravado): $json" (Format-Items $script:savedSection.itens) (Format-Items $before.itens)
}
$script:notchSettings = Read-Case $ambos
$ui = Get-UiMessage
Check 'interface: as quatro listas' (@($ui.surfaceItems.PSObject.Properties.Name | Sort-Object) -join ',') 'both,dock,notch'
Check 'interface: both.notch.order' ($ui.surfaceItems.both.notch.order -join ',') 'time,neko'
Check 'interface: both.notch.on' (($ui.surfaceItems.both.notch.on.PSObject.Properties | Sort-Object Name | ForEach-Object { "$($_.Name)=$($_.Value)" }) -join ',') 'date=False,neko=True,queue=True'
Check 'interface: both.dock.on' (($ui.surfaceItems.both.dock.on.PSObject.Properties | Sort-Object Name | ForEach-Object { "$($_.Name)=$($_.Value)" }) -join ',') 'neko=False,status=True,time=True,windows=False'

# ---------- 6. O JSON que chega à interface (profundidade 5) ----------
# Texto do JSON e leitura dele: o `order` mais fundo (surfaceItems.both.notch.order) chega a 5 níveis
$script:notchSettings = Read-Case '{"modo":"ambos"}'
$script:sent.Clear(); Send-NotchSettings
$json = $script:sent[0]
Check 'padrão: surfaceItems com as quatro listas, `order` [] e `on` {} de verdade' (([regex]::Matches($json, '"order":\[\]')).Count + (([regex]::Matches($json, '"on":\{\}')).Count * 10)) 44
$script:notchSettings = Read-Case '{"modo":"ambos","itens":{"ambos":{"notch":{"ordem":["time"]}}}}'
$script:sent.Clear(); Send-NotchSettings
Check 'lista de 1 item continua lista no JSON' ($script:sent[0] -match '"order":\["time"\]') $true
$full = '{"modo":"ambos","itens":{"ambos":{"notch":{"ordem":["time","bell","neko","agents","fps","queue","system","battery","usage","limit","media","status","date"],"ligados":{"date":false}},"dock":{"ordem":["tray","neko","windows","apps","agents","fps","queue","system","battery","usage","limit","media","trayIcons","status","date","time","bell","desktop"]}}}}'
$script:notchSettings = Read-Case $full
$script:sent.Clear(); Send-NotchSettings
Check 'lista cheia no limite da profundidade: chega como lista de 13' ($script:sent[0] -match '"order":\["time","bell","neko","agents","fps","queue","system","battery","usage","limit","media","status","date"\]') $true
$parsed = ConvertFrom-Json $script:sent[0]
Check 'lista cheia: 13 no notch e 18 no dock de "Os dois"' @(@($parsed.surfaceItems.both.notch.order).Count, @($parsed.surfaceItems.both.dock.order).Count) @(13, 18)
Check 'lista cheia: `on` junto' ($parsed.surfaceItems.both.notch.on.date) $false

# ---------- 7. Save-NotchSettings simulado ----------
$script:notchSettings = Read-Case $ambos
$ui = Get-UiMessage
$ui.PSObject.Properties.Remove('surfaceItems')
Save-NotchSettings $ui
Check 'save sem surfaceItems mantém o salvo' (Format-Items $script:savedSection.itens) (Format-Items (Read-Case $ambos).itens)
$script:notchSettings = Read-Case $ambos
$ui = Get-UiMessage
$ui.surfaceItems = From-Json '{"notch":{"order":["bell"],"on":{"date":true}},"dock":{"order":[],"on":{}},"both":{"notch":{"order":[],"on":{}},"dock":{"order":["tray"],"on":{"windows":true,"zzz":true}}}}'
Save-NotchSettings $ui
Check 'save com surfaceItems troca e limpa o lixo' (Format-Items $script:savedSection.itens) 'notch:ordem=bell;ligados=date=1 / ambos.dock:ordem=tray;ligados=windows=1'
$script:notchSettings = Read-Case $ambos
$ui = Get-UiMessage
$ui.surfaceItems = From-Json '{"notch":{"order":[],"on":{}},"dock":{"order":[],"on":{}},"both":{"notch":{"order":[],"on":{}},"dock":{"order":[],"on":{}}}}'
Save-NotchSettings $ui
Check 'save com tudo vazio (o "Padrão"): a chave some' $script:notchSettings.Contains('itens') $false
Check 'save com tudo vazio: o config.json gravado não tem `itens`' ($script:savedText -match '"itens"') $false
$script:notchSettings = Read-Case $ambos
$ui = Get-UiMessage
$ui.surfaceItems = From-Json '{"notch":5,"both":"x"}'
Save-NotchSettings $ui
Check 'save com lixo no campo: vazio (a interface pediu o padrão)' $script:notchSettings.Contains('itens') $false

# ---------- 8. Opções do dock: esconder sozinho e ícones que crescem ----------
$s = Read-Case '{"modo":"dock"}'
Check 'padrão: as chaves nem existem' @($s.dock.Contains('esconderSozinho'), $s.dock.Contains('ampliar')) @($false, $false)
$script:notchSettings = $s
$script:sent.Clear(); Send-NotchSettings
Check 'interface: autoHide e magnify desligados' ($script:sent[0] -match '"autoHide":false' -and $script:sent[0] -match '"magnify":false') $true
$s = Read-Case '{"modo":"dock","dock":{"esconderSozinho":true,"ampliar":true}}'
Check 'config ligado: as duas chaves existem' @($s.dock.esconderSozinho, $s.dock.ampliar) @($true, $true)
Check 'valor que não é booleano vale desligado' (Read-Case '{"dock":{"esconderSozinho":"sim","ampliar":1}}').dock.Contains('esconderSozinho') $false
$script:notchSettings = $s
$ui = Get-UiMessage
Check 'interface: autoHide e magnify ligados' @($ui.dock.autoHide, $ui.dock.magnify) @($true, $true)
Save-NotchSettings $ui
Check 'ida e volta: continuam ligados' @($script:notchSettings.dock.esconderSozinho, $script:notchSettings.dock.ampliar) @($true, $true)
$ui.dock.PSObject.Properties.Remove('autoHide'); $ui.dock.PSObject.Properties.Remove('magnify')
Save-NotchSettings $ui
Check 'save sem os campos (interface antiga): mantém o salvo' @($script:notchSettings.dock.esconderSozinho, $script:notchSettings.dock.ampliar) @($true, $true)
$ui.dock | Add-Member -NotePropertyName autoHide -NotePropertyValue $false; $ui.dock | Add-Member -NotePropertyName magnify -NotePropertyValue $true
Save-NotchSettings $ui
Check 'save com autoHide desligado: a chave some; magnify continua' @($script:notchSettings.dock.Contains('esconderSozinho'), $script:notchSettings.dock.ampliar) @($false, $true)
# reserva: com "esconder sozinho" o dock completo não reserva espaço
$full = Read-Case '{"modo":"dock","variante":{"dock":"completo"},"dock":{"reservar":true,"reservarNeko":true}}'
$hiding = Read-Case '{"modo":"dock","variante":{"dock":"completo"},"dock":{"reservar":true,"reservarNeko":true,"esconderSozinho":true}}'
Check 'reserva do dock completo: > 0' ((Get-DockReservePx $full $true 1.0 1.0) -gt 0) $true
Check 'reserva do dock completo com esconder sozinho: 0' (Get-DockReservePx $hiding $true 1.0 1.0) 0
$nekoHide = Read-Case '{"modo":"dock","variante":{"dock":"neko"},"dock":{"reservar":true,"reservarNeko":true,"esconderSozinho":true}}'
Check 'reserva do Dock · Neko com esconder sozinho: vale a do Neko' ((Get-DockReservePx $nekoHide $true 1.0 1.0) -gt 0) $true
$bothHide = Read-Case '{"modo":"ambos","dock":{"reservar":true,"esconderSozinho":true}}'
Check 'Os dois com esconder sozinho: 0' (Get-DockReservePx $bothHide $true 1.0 1.0) 0

# ---------- 9. As leituras seguem o que está à mostra ----------
Check 'CPU e RAM: Só notch desligado por padrão' (Test-SurfaceItemOnFor (Read-Case '{"modo":"notch"}') 'system') $false
Check 'CPU e RAM: Só notch com closed.sistema' (Test-SurfaceItemOnFor (Read-Case '{"modo":"notch","fechado":{"sistema":true}}') 'system') $true
Check 'CPU e RAM: Só dock com closed.sistema' (Test-SurfaceItemOnFor (Read-Case '{"modo":"dock","fechado":{"sistema":true}}') 'system') $true
Check 'CPU e RAM: Os dois, ligado só no dock por `ligados`' (Test-SurfaceItemOnFor (Read-Case '{"modo":"ambos","itens":{"ambos":{"dock":{"ligados":{"system":true}}}}}') 'system') $true
Check 'CPU e RAM: Os dois, desligado no notch por `ligados`, com closed.sistema ligado' (Test-SurfaceItemOnFor (Read-Case '{"modo":"ambos","fechado":{"sistema":true},"itens":{"ambos":{"notch":{"ligados":{"system":false}}}}}') 'system') $false
Check 'bateria: Só dock tem por padrão' (Test-SurfaceItemOnFor (Read-Case '{"modo":"dock"}') 'battery') $true
Check 'bateria: nada ligado em lugar nenhum' (Test-SurfaceItemOnFor (Read-Case '{"modo":"ambos","fechado":{"bateria":false}}') 'battery') $false
Check 'status: Só dock tem por padrão' (Test-SurfaceItemOnFor (Read-Case '{"modo":"dock"}') 'status') $true
Check 'status: Só dock com dock.status desligado' (Test-SurfaceItemOnFor (Read-Case '{"modo":"dock","dock":{"status":false}}') 'status') $false
Check 'status: Só notch desligado, `ligados` liga' @((Test-SurfaceItemOnFor (Read-Case '{"modo":"notch"}') 'status'), (Test-SurfaceItemOnFor (Read-Case '{"modo":"notch","itens":{"notch":{"ligados":{"status":true}}}}') 'status')) @($false, $true)
Check 'status: Os dois liga no notch' (Test-SurfaceItemOnFor (Read-Case '{"modo":"ambos"}') 'status') $true
Check 'ícones da bandeja no Só notch: item do dock, não existe' (Test-SurfaceItemOnFor (Read-Case '{"modo":"notch","dock":{"bandeja":true}}') 'trayIcons') $false
Check 'bandeja: Os dois lê por padrão' (Test-TrayPromotedAllowed (Read-Case '{"modo":"ambos"}') $false $false) $true
Check 'bandeja: Os dois sem o item' (Test-TrayPromotedAllowed (Read-Case '{"modo":"ambos","itens":{"ambos":{"dock":{"ligados":{"trayIcons":false}}}}}') $false $false) $false
Check 'bandeja: Os dois em Modo Jogo não lê' (Test-TrayPromotedAllowed (Read-Case '{"modo":"ambos"}') $true $false) $false
Check 'bandeja: Só dock segue dock.bandeja' @((Test-TrayPromotedAllowed (Read-Case '{"modo":"dock"}') $false $false), (Test-TrayPromotedAllowed (Read-Case '{"modo":"dock","dock":{"bandeja":true}}') $false $false)) @($false, $true)
Check 'bandeja: configuração só com dock.bandeja (sem modo) continua valendo' (Test-TrayPromotedAllowed @{ dock = @{ bandeja = $true } } $false $false) $true
$script:notchSettings = Read-Case '{"modo":"ambos"}'
Check 'Test-SurfaceItemOn usa o que está salvo' @((Test-SurfaceItemOn 'status'), (Test-SurfaceItemOn 'system')) @($true, $false)

Write-Host ''
if ($script:failures -gt 0) { Write-Host "$($script:failures) falha(s)." -ForegroundColor Red; exit 1 }
Write-Host 'Tudo certo.' -ForegroundColor Green
