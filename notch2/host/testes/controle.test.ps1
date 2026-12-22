# Teste da aba Controle editável (controle <-> control): lixo vira vazio, limites e formato dos ids, lista de 1 item continua lista,
# ida e volta pt -> interface -> pt e Save-NotchSettings simulado (sem o campo mantém, com o campo troca, vazio não grava a chave).
# Funções reais do host (settings-extra.ps1 e settings.ps1) com o resto falso: nada de janela nem config.json real.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\controle.test.ps1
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
# Funções de um arquivo do host pelo nome (texto; o dot-source fica no escopo do script)
function Import-HostFunctions([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $texts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text })
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}
# O controle limpo numa linha só (para comparar): grupos em ordem "grupo=a|b" e, depois, os escondidos
function Format-Control($c) {
    $groups = @(foreach ($g in $c.ordem.Keys) { "$g=$(@($c.ordem[$g]) -join '|')" })
    "$($groups -join ';') / $(@($c.escondidos) -join '|')"
}

# ----- o host, com o resto falso -----
function Write-NotchLog($msg) { }
function Send-ToUi($obj) { $script:sent.Add((ConvertTo-Json $obj -Compress -Depth 5)) }   # mesma profundidade do window.ps1
. (Join-Path $HOST_DIR 'settings-extra.ps1')
. (Join-Path $HOST_DIR 'shortcuts.ps1'); . (Join-Path $HOST_DIR 'settings.ps1')   # o settings.ps1 chama o ConvertTo-ShortcutList
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'config.ps1') @('ConvertTo-NoteJson'))) { . $fnBlock }
function Add-NotchScreens($s, $cfg) { }
function Use-NotchSettings { }
function Update-QueueDispatch { }
# O config.json salvo: o texto que o host gravaria, lido de volta
function Save-NotchSection { $script:savedText = ConvertTo-NoteJson $script:notchSettings; $script:savedSection = ConvertFrom-Json $script:savedText }
function Read-NoteConfig { $script:cfgNow }
function Read-Case([string]$sectionJson) {
    $script:cfgNow = $(if ($sectionJson) { From-Json ('{"notch":' + $sectionJson + '}') } else { $null })
    Get-NotchSettings
}
# A mensagem que a interface manda: o que o host mandou, com o `control` trocado (ou sem ele)
function Get-UiMessage {
    $script:sent.Clear()
    Send-NotchSettings
    $ui = ConvertFrom-Json $script:sent[0]
    $ui.type = 'notchConfigSave'
    $ui
}

# ---------- 1. Lixo vira vazio ----------
$VAZIO = ' / '
foreach ($raw in @('null', '5', '"x"', 'true', '[]', '[1,2]', '{}')) {
    Check "seção $raw vale vazio" (Format-Control (ConvertTo-ControlLayout (From-Json $raw))) $VAZIO
}
Check 'seção $null vale vazio' (Format-Control (ConvertTo-ControlLayout $null)) $VAZIO
Check 'ordem que não é objeto: a seção inteira vale vazio' (Format-Control (ConvertTo-ControlLayout (From-Json '{"ordem":[1],"escondidos":["snip"]}'))) $VAZIO
Check 'ordem texto: a seção inteira vale vazio' (Format-Control (ConvertTo-ControlLayout (From-Json '{"ordem":"x","escondidos":["snip"]}'))) $VAZIO
Check 'escondidos que não é lista: a seção inteira vale vazio' (Format-Control (ConvertTo-ControlLayout (From-Json '{"ordem":{"tiles":["wifi"]},"escondidos":"snip"}'))) $VAZIO
Check 'escondidos objeto: a seção inteira vale vazio' (Format-Control (ConvertTo-ControlLayout (From-Json '{"escondidos":{"a":1}}'))) $VAZIO

# ---------- 2. Formato dos ids e dos grupos ----------
$c = ConvertTo-ControlLayout (From-Json '{"ordem":{"tiles":["gameMode","wifi","wifi",3,null,"a b","x1","","bluetooth"],"Grupo":["wifi"],"g1":["wifi"],"vazio":[],"texto":"wifi","windows":["lock"]},"escondidos":["snip","snip",7,"@x","display"]}')
Check 'ids válidos em ordem, sem repetir; inválidos saem' (Format-Control $c) 'tiles=gameMode|wifi|bluetooth;windows=lock / snip|display'
Check 'ids são sensíveis a maiúsculas na repetição' (Format-Control (ConvertTo-ControlLayout (From-Json '{"escondidos":["wifi","Wifi"]}'))) ' / wifi|Wifi'
$longId = 'a' * 25
Check 'id com 25 letras sai; com 24 fica' (Format-Control (ConvertTo-ControlLayout (From-Json "{`"escondidos`":[`"$longId`",`"$('b' * 24)`"]}"))) " / $('b' * 24)"
$ids13 = (1..13 | ForEach-Object { 'i' + [char](96 + $_) }) -join '","'
Check 'grupo corta em 12 ids' (@((ConvertTo-ControlLayout (From-Json "{`"ordem`":{`"g`":[`"$ids13`"]}}")).ordem.g).Count) 12
$hid = (1..60 | ForEach-Object { 'h' + [char](96 + (($_ - 1) % 26 + 1)) + [char](96 + [int][math]::Floor(($_ - 1) / 26) + 1) }) -join '","'
Check 'escondidos corta em 48' (@((ConvertTo-ControlLayout (From-Json "{`"escondidos`":[`"$hid`"]}")).escondidos).Count) 48
$groups10 = (1..10 | ForEach-Object { '"g' + [char](96 + $_) + '":["wifi"]' }) -join ','
Check 'no máximo 8 grupos' (@((ConvertTo-ControlLayout (From-Json "{`"ordem`":{$groups10}}")).ordem.Keys).Count) 8
Check 'nome de grupo com mais de 16 letras sai' (Format-Control (ConvertTo-ControlLayout (From-Json '{"ordem":{"abcdefghijklmnopq":["wifi"],"abcdefghijklmnop":["wifi"]}}'))) 'abcdefghijklmnop=wifi / '

# ---------- 3. Lista de 1 item continua lista (PowerShell 5.1) ----------
$c = ConvertTo-ControlLayout (From-Json '{"ordem":{"tiles":["wifi"]},"escondidos":["snip"]}')
Check 'lista de 1 item: tipo no ordem' $c.ordem.tiles.GetType().Name 'Object[]'
Check 'lista de 1 item: tipo nos escondidos' $c.escondidos.GetType().Name 'Object[]'
$script:notchSettings = Read-Case '{"controle":{"ordem":{"tiles":["wifi"]},"escondidos":["snip"]}}'
$script:sent.Clear(); Send-NotchSettings
Check 'JSON da interface: hidden de 1 item' ($script:sent[0] -match '"hidden":\["snip"\]') $true
Check 'JSON da interface: order.tiles de 1 item' ($script:sent[0] -match '"tiles":\["wifi"\]') $true

# ---------- 4. Vazio sai como { order: {}, hidden: [] } ----------
foreach ($json in @('{}', '{"controle":5}', '{"controle":{"ordem":{},"escondidos":[]}}')) {
    $script:notchSettings = Read-Case $json
    $script:sent.Clear(); Send-NotchSettings
    Check "vazio ($json): control com os três campos (order, hidden, sizes), {} e [] de verdade" ($script:sent[0] -match '"order":\{\}' -and $script:sent[0] -match '"hidden":\[\]' -and $script:sent[0] -match '"sizes":\{\}') $true
    Check "vazio ($json): a chave não entra em notchSettings" $script:notchSettings.Contains('controle') $false
}
$script:notchSettings = Read-Case ''
$script:sent.Clear(); Send-NotchSettings
Check 'sem config.json: control vazio' ($script:sent[0] -match '"hidden":\[\]') $true

# ---------- 5. Ida e volta pt -> interface -> pt ----------
$cases = @(
    '{"controle":{"ordem":{"connections":["tailscale","vpn","hotspot","airplane","display"],"windows":["lock","settings","taskmgr","snip","avell"]},"escondidos":["brightness","display","snip"]}}',
    '{"controle":{"escondidos":["wifi"]}}',
    '{"controle":{"ordem":{"tiles":["gameMode"]}}}'
)
foreach ($json in $cases) {
    $before = Read-Case $json
    $script:notchSettings = $before
    $ui = Get-UiMessage
    Save-NotchSettings $ui
    Check "ida e volta: $json" (Format-Control $script:notchSettings.controle) (Format-Control $before.controle)
    Check "ida e volta (config gravado): $json" (Format-Control (ConvertTo-ControlLayout $script:savedSection.controle)) (Format-Control $before.controle)
}
$script:notchSettings = Read-Case $cases[0]
$ui = Get-UiMessage
Check 'interface: nomes em inglês' (@($ui.control.order.PSObject.Properties.Name | Sort-Object) -join ',') 'connections,windows'
Check 'interface: hidden' ($ui.control.hidden -join ',') 'brightness,display,snip'
Check 'interface: order.windows' ($ui.control.order.windows -join ',') 'lock,settings,taskmgr,snip,avell'

# ---------- 6. Save-NotchSettings simulado ----------
$script:notchSettings = Read-Case $cases[0]
$ui = Get-UiMessage
$ui.PSObject.Properties.Remove('control')
Save-NotchSettings $ui
Check 'save sem control mantém o salvo' (Format-Control (ConvertTo-ControlLayout $script:savedSection.controle)) (Format-Control (Read-Case $cases[0]).controle)

$script:notchSettings = Read-Case $cases[0]
$ui = Get-UiMessage
$ui.control = From-Json '{"order":{"screens":["phone","docker"]},"hidden":["lock"]}'
Save-NotchSettings $ui
Check 'save com control troca' (Format-Control (ConvertTo-ControlLayout $script:savedSection.controle)) 'screens=phone|docker / lock'

$script:notchSettings = Read-Case $cases[0]
$ui = Get-UiMessage
$ui.control = From-Json '{"order":{},"hidden":[]}'
Save-NotchSettings $ui
Check 'save com control vazio não escreve a chave (o Padrão)' ($script:savedText -match '"controle"') $false
Check 'save com control vazio: nem na seção em memória' $script:notchSettings.Contains('controle') $false

$script:notchSettings = Read-Case '{}'
$ui = Get-UiMessage
$ui.control = From-Json '{"order":{"tiles":["wifi","wifi",3]},"hidden":["a b","snip"],"extra":1}'
Save-NotchSettings $ui
Check 'save com lixo da interface limpa' (Format-Control (ConvertTo-ControlLayout $script:savedSection.controle)) 'tiles=wifi / snip'

$script:notchSettings = Read-Case '{}'
$ui = Get-UiMessage
$ui.control = From-Json '{"order":3,"hidden":["snip"]}'
Save-NotchSettings $ui
Check 'save com ordem inválida: a seção inteira vale vazio' ($script:savedText -match '"controle"') $false

# Config gravada: lista de 1 item continua lista no arquivo
$script:notchSettings = Read-Case '{}'
$ui = Get-UiMessage
$ui.control = From-Json '{"order":{"tiles":["wifi"]},"hidden":["snip"]}'
Save-NotchSettings $ui
Check 'arquivo: escondidos de 1 item é lista' ($script:savedText -match '"escondidos":\s*\[\s*"snip"\s*\]') $true
Check 'arquivo: ordem de 1 item é lista' ($script:savedText -match '"tiles":\s*\[\s*"wifi"\s*\]') $true

# Os outros ajustes continuam como estavam (o controle não leva nada junto)
$script:notchSettings = Read-Case '{"tamanho":"G","controle":{"escondidos":["wifi"]}}'
$ui = Get-UiMessage
Save-NotchSettings $ui
Check 'tamanho continua' $script:savedSection.tamanho 'G'

# ---------- 7. Tamanhos dos blocos (CC3): { <id> = 2 } (comparados por ordem alfabética dos ids: a ordem dos tamanhos não importa) ----------
function Format-Sizes($c) { (@(foreach ($k in @($c.tamanhos.Keys | Sort-Object)) { "$k=$($c.tamanhos[$k])" }) -join ',') }
Check 'tamanhos: só o valor 2 fica; 1, 3, texto, bool, nulo e objeto saem' (Format-Sizes (ConvertTo-ControlLayout (From-Json '{"tamanhos":{"wifi":2,"bluetooth":1,"gameMode":3,"hotspot":"2","vpn":true,"airplane":null,"display":{"a":1}}}'))) 'wifi=2'
Check 'tamanhos: 2.0 vale 2' (Format-Sizes (ConvertTo-ControlLayout (From-Json '{"tamanhos":{"wifi":2.0}}'))) 'wifi=2'
Check 'tamanhos: id inválido sai (espaço, número, 25 letras)' (Format-Sizes (ConvertTo-ControlLayout (From-Json ('{"tamanhos":{"a b":2,"x1":2,"' + ('c' * 25) + '":2,"' + ('d' * 24) + '":2}}')))) ('d' * 24 + '=2')
$sz13 = (1..13 | ForEach-Object { '"s' + [char](96 + $_) + '":2' }) -join ','
Check 'tamanhos: corta em 12' (@((ConvertTo-ControlLayout (From-Json "{`"tamanhos`":{$sz13}}")).tamanhos.Keys).Count) 12
foreach ($raw in @('5', '"x"', 'true', '[1,2]')) {
    Check "tamanhos $raw (não é objeto): a seção inteira vale vazio" (Format-Control (ConvertTo-ControlLayout (From-Json "{`"tamanhos`":$raw,`"escondidos`":[`"snip`"]}"))) $VAZIO
}
Check 'tamanhos objeto vazio: continua vazio' (Format-Sizes (ConvertTo-ControlLayout (From-Json '{"tamanhos":{}}'))) ''
Check 'tamanhos não pesa no que a interface não manda (seção só com ordem)' (Format-Sizes (ConvertTo-ControlLayout (From-Json '{"ordem":{"tiles":["wifi"]}}'))) ''
Check 'Test-ControlLayoutSet: só tamanhos já é fora do padrão' (Test-ControlLayoutSet (From-Json '{"tamanhos":{"wifi":2}}')) $true
Check 'Test-ControlLayoutSet: tamanhos lixo é padrão' (Test-ControlLayoutSet (From-Json '{"tamanhos":{"wifi":1}}')) $false

# interface: sizes sempre presente, {} de verdade no padrão e objeto com o id quando há
foreach ($json in @('{}', '{"controle":{"escondidos":["snip"]}}')) {
    $script:notchSettings = Read-Case $json
    $script:sent.Clear(); Send-NotchSettings
    Check "interface ($json): sizes é {} de verdade" ($script:sent[0] -match '"sizes":\{\}') $true
}
$script:notchSettings = Read-Case '{"controle":{"tamanhos":{"wifi":2}}}'
$script:sent.Clear(); Send-NotchSettings
Check 'interface: sizes com 1 item é objeto' ($script:sent[0] -match '"sizes":\{"wifi":2\}') $true
Check 'interface: só tamanhos mantém order {} e hidden []' ($script:sent[0] -match '"hidden":\[\]') $true

# ida e volta e Save-NotchSettings com tamanhos
$before = Read-Case '{"controle":{"ordem":{"tiles":["gameMode","wifi"]},"escondidos":["display"],"tamanhos":{"wifi":2,"tailscale":2}}}'
$script:notchSettings = $before
$ui = Get-UiMessage
Check 'interface: sizes (ida)' (@($ui.control.sizes.PSObject.Properties | ForEach-Object { "$($_.Name)=$($_.Value)" } | Sort-Object) -join ',') 'tailscale=2,wifi=2'
Save-NotchSettings $ui
Check 'ida e volta com tamanhos' (Format-Sizes $script:notchSettings.controle) (Format-Sizes $before.controle)
Check 'ida e volta com tamanhos (arquivo)' ((@(ConvertTo-ControlLayout $script:savedSection.controle).tamanhos.Keys | Sort-Object) -join ',') 'tailscale,wifi'
Check 'arquivo: tamanhos é um objeto com o valor 2' ($script:savedText -match '"tamanhos":\s*\{[^}]*"wifi":\s*2') $true

$script:notchSettings = Read-Case '{"controle":{"tamanhos":{"wifi":2}}}'
$ui = Get-UiMessage
$ui.PSObject.Properties.Remove('control')
Save-NotchSettings $ui
Check 'save sem control mantém os tamanhos salvos' (Format-Sizes (ConvertTo-ControlLayout $script:savedSection.controle)) 'wifi=2'

$script:notchSettings = Read-Case '{"controle":{"tamanhos":{"wifi":2}}}'
$ui = Get-UiMessage
$ui.control = From-Json '{"order":{},"hidden":[],"sizes":{"gameMode":2,"x y":2,"vpn":1}}'
Save-NotchSettings $ui
Check 'save com sizes troca e limpa o lixo' (Format-Sizes (ConvertTo-ControlLayout $script:savedSection.controle)) 'gameMode=2'

$script:notchSettings = Read-Case '{"controle":{"tamanhos":{"wifi":2}}}'
$ui = Get-UiMessage
$ui.control = From-Json '{"order":{},"hidden":[],"sizes":{}}'
Save-NotchSettings $ui
Check 'o Padrão (sizes {}) não escreve a chave controle' ($script:savedText -match '"controle"') $false

$script:notchSettings = Read-Case '{"controle":{"tamanhos":{"wifi":2}}}'
$ui = Get-UiMessage
$ui.control = From-Json '{"order":{},"hidden":[],"sizes":"wifi"}'
Save-NotchSettings $ui
Check 'sizes que não é objeto: a seção inteira vale vazio' ($script:savedText -match '"controle"') $false

# UI antiga (control sem sizes) não apaga o que há de tamanhos nem estraga a ordem
$script:notchSettings = Read-Case '{"controle":{"tamanhos":{"wifi":2}}}'
$ui = Get-UiMessage
$ui.control = From-Json '{"order":{"tiles":["gameMode"]},"hidden":["snip"]}'
Save-NotchSettings $ui
Check 'control sem sizes (UI antiga) vale sem tamanhos e mantém o resto' ((Format-Control (ConvertTo-ControlLayout $script:savedSection.controle)) + '|' + (Format-Sizes (ConvertTo-ControlLayout $script:savedSection.controle))) 'tiles=gameMode / snip|'

if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo" -ForegroundColor Green
exit 0
