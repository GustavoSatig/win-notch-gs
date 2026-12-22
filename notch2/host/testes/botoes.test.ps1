# Teste do app de cada botão (Central): botoes <-> buttonApps, Save-NotchSettings simulado e o ramo 'launch' do device.ps1 (Invoke-ButtonApp).
# Funções reais do host (settings-extra.ps1, settings.ps1 e device.ps1) com o resto falso: nenhum app abre de verdade, nada de janela nem config.json real.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\botoes.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:sent = New-Object System.Collections.Generic.List[object]
$script:logs = New-Object System.Collections.Generic.List[string]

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
# Os botões limpos numa linha só: "alvo=tipo:id:nome;..." (na ordem do host)
function Format-Buttons($b) { (@(foreach ($k in $b.Keys) { "$k=$($b[$k].tipo):$($b[$k].id):$($b[$k].nome)" })) -join ';' }
$ID_OK = '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\ShareX\ShareX.exe'
$ID_JSON = $ID_OK.Replace('\', '\\')

# ----- o host, com o resto falso -----
function Write-NotchLog($msg) { $script:logs.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add((ConvertTo-Json $obj -Compress -Depth 5)) }   # mesma profundidade do window.ps1
. (Join-Path $HOST_DIR 'settings-extra.ps1')
. (Join-Path $HOST_DIR 'shortcuts.ps1'); . (Join-Path $HOST_DIR 'settings.ps1')   # o settings.ps1 chama o ConvertTo-ShortcutList
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'config.ps1') @('ConvertTo-NoteJson'))) { . $fnBlock }
function Add-NotchScreens($s, $cfg) { }
function Use-NotchSettings { }
function Update-QueueDispatch { }
function Save-NotchSection { $script:savedText = ConvertTo-NoteJson $script:notchSettings; $script:savedSection = ConvertFrom-Json $script:savedText }
function Read-NoteConfig { $script:cfgNow }
function Read-Case([string]$sectionJson) {
    $script:cfgNow = $(if ($sectionJson) { From-Json ('{"notch":' + $sectionJson + '}') } else { $null })
    Get-NotchSettings
}
# A mensagem que a interface manda: o que o host mandou, com o `buttonApps` trocado (ou sem ele)
function Get-UiMessage {
    $script:sent.Clear()
    Send-NotchSettings
    $ui = ConvertFrom-Json $script:sent[0]
    $ui.type = 'notchConfigSave'
    $ui
}

# ---------- 1. Lixo vira vazio ----------
foreach ($raw in @('null', '5', '"x"', 'true', '[]', '[1,2]', '{}')) {
    Check "seção $raw vale vazio" (Format-Buttons (ConvertTo-ButtonApps (From-Json $raw))) ''
}
Check 'seção $null vale vazio' (Format-Buttons (ConvertTo-ButtonApps $null)) ''
Check 'entradas que não são objeto saem' (Format-Buttons (ConvertTo-ButtonApps (From-Json '{"snip":"x","taskmgr":5,"settings":[1]}'))) ''

# ---------- 2. Só o que vale fica ----------
$ok = ConvertTo-ButtonApps (From-Json ('{"snip":{"tipo":"app","id":"' + $ID_JSON + '","nome":"ShareX"},"taskmgr":{"tipo":"app","id":"Microsoft.WindowsTerminal_8wekyb3d8bbwe!App","nome":"  Terminal  "}}'))
Check 'válidos ficam (nome aparado, ordem fixa settings/taskmgr/snip)' (Format-Buttons $ok) "taskmgr=app:Microsoft.WindowsTerminal_8wekyb3d8bbwe!App:Terminal;snip=app:${ID_OK}:ShareX"
Check 'tipo desconhecido sai' (Format-Buttons (ConvertTo-ButtonApps (From-Json '{"snip":{"tipo":"cmd","id":"x","nome":"X"}}'))) ''
Check 'tipo em outra caixa (App) sai' (Format-Buttons (ConvertTo-ButtonApps (From-Json '{"snip":{"tipo":"App","id":"x","nome":"X"}}'))) ''
Check 'tipo ausente sai' (Format-Buttons (ConvertTo-ButtonApps (From-Json '{"snip":{"id":"x","nome":"X"}}'))) ''
foreach ($t in @('lock', 'avell', 'wifi', 'terminal', 'constructor')) {
    Check "alvo fora da lista sai: $t" (Format-Buttons (ConvertTo-ButtonApps (From-Json ('{"' + $t + '":{"tipo":"app","id":"x","nome":"X"}}')))) ''
}
Check 'id com quebra de linha sai' (Format-Buttons (ConvertTo-ButtonApps (From-Json '{"snip":{"tipo":"app","id":"a\nb","nome":"X"}}'))) ''
Check 'id com tab sai' (Format-Buttons (ConvertTo-ButtonApps (From-Json '{"snip":{"tipo":"app","id":"a\tb","nome":"X"}}'))) ''
Check 'id com NUL sai' (Format-Buttons (ConvertTo-ButtonApps (From-Json '{"snip":{"tipo":"app","id":"a\u0000b","nome":"X"}}'))) ''
Check 'id com DEL sai' (Format-Buttons (ConvertTo-ButtonApps (From-Json '{"snip":{"tipo":"app","id":"a\u007fb","nome":"X"}}'))) ''
Check 'id vazio sai' (Format-Buttons (ConvertTo-ButtonApps (From-Json '{"snip":{"tipo":"app","id":"","nome":"X"}}'))) ''
Check 'id que não é texto sai' (Format-Buttons (ConvertTo-ButtonApps (From-Json '{"snip":{"tipo":"app","id":5,"nome":"X"}}'))) ''
Check 'id com 301 caracteres sai' (Format-Buttons (ConvertTo-ButtonApps (From-Json ('{"snip":{"tipo":"app","id":"' + ('a' * 301) + '","nome":"X"}}')))) ''
Check 'id com 300 caracteres fica' (@((ConvertTo-ButtonApps (From-Json ('{"snip":{"tipo":"app","id":"' + ('a' * 300) + '","nome":"X"}}'))).Keys).Count) 1
Check 'nome com 81 caracteres sai' (Format-Buttons (ConvertTo-ButtonApps (From-Json ('{"snip":{"tipo":"app","id":"x","nome":"' + ('n' * 81) + '"}}')))) ''
Check 'nome com 80 caracteres fica' (@((ConvertTo-ButtonApps (From-Json ('{"snip":{"tipo":"app","id":"x","nome":"' + ('n' * 80) + '"}}'))).Keys).Count) 1
Check 'nome só com espaços sai' (Format-Buttons (ConvertTo-ButtonApps (From-Json '{"snip":{"tipo":"app","id":"x","nome":"   "}}'))) ''
Check 'nome com caractere de controle sai' (Format-Buttons (ConvertTo-ButtonApps (From-Json '{"snip":{"tipo":"app","id":"x","nome":"a\tb"}}'))) ''
Check 'nome que não é texto sai' (Format-Buttons (ConvertTo-ButtonApps (From-Json '{"snip":{"tipo":"app","id":"x","nome":7}}'))) ''
Check 'uma entrada ruim não leva as boas junto' (Format-Buttons (ConvertTo-ButtonApps (From-Json '{"settings":{"tipo":"zzz","id":"x","nome":"X"},"snip":{"tipo":"app","id":"y","nome":"Y"}}'))) 'snip=app:y:Y'

# ---------- 3. Config -> interface: sempre um objeto de verdade ----------
foreach ($json in @('{}', '{"botoes":5}', '{"botoes":{}}', '{"botoes":{"snip":{"tipo":"cmd","id":"x","nome":"X"}}}')) {
    $script:notchSettings = Read-Case $json
    $script:sent.Clear(); Send-NotchSettings
    Check "vazio ($json): buttonApps é {} de verdade (não null nem [])" ($script:sent[0] -match '"buttonApps":\{\}') $true
    Check "vazio ($json): a chave botoes não entra em notchSettings" $script:notchSettings.Contains('botoes') $false
}
$script:notchSettings = Read-Case ''
$script:sent.Clear(); Send-NotchSettings
Check 'sem config.json: buttonApps {}' ($script:sent[0] -match '"buttonApps":\{\}') $true
$cfg = '{"botoes":{"snip":{"tipo":"app","id":"' + $ID_JSON + '","nome":"ShareX"}}}'
$script:notchSettings = Read-Case $cfg
$ui = Get-UiMessage
Check 'interface: kind, id e name em inglês' "$($ui.buttonApps.snip.kind)|$($ui.buttonApps.snip.id)|$($ui.buttonApps.snip.name)" "app|$ID_OK|ShareX"
Check 'interface: só o alvo escolhido' (@($ui.buttonApps.PSObject.Properties.Name) -join ',') 'snip'
Check 'a escolha não vai dentro de control' ($script:sent[0] -match '"control":\{[^}]*snip[^}]*\}') $false

# ---------- 4. Save-NotchSettings simulado ----------
# sem o campo na mensagem: mantém o salvo
$script:notchSettings = Read-Case $cfg
$ui = Get-UiMessage
$ui.PSObject.Properties.Remove('buttonApps')
Save-NotchSettings $ui
Check 'save sem buttonApps mantém o salvo' (Format-Buttons (ConvertTo-ButtonApps $script:savedSection.botoes)) "snip=app:${ID_OK}:ShareX"
# com o campo: troca
$script:notchSettings = Read-Case $cfg
$ui = Get-UiMessage
$ui.buttonApps = From-Json '{"taskmgr":{"kind":"app","id":"A!B","name":"Monitor"}}'
Save-NotchSettings $ui
Check 'save com buttonApps troca (a antiga sai)' (Format-Buttons (ConvertTo-ButtonApps $script:savedSection.botoes)) 'taskmgr=app:A!B:Monitor'
Check 'save: o config guarda em português (tipo, nome)' (($script:savedText -match '"tipo":\s*"app"') -and ($script:savedText -match '"nome":\s*"Monitor"')) $true
# vazio: não grava a chave
$script:notchSettings = Read-Case $cfg
$ui = Get-UiMessage
$ui.buttonApps = From-Json '{}'
Save-NotchSettings $ui
Check 'save com buttonApps vazio não escreve botoes' ($script:savedText -match '"botoes"') $false
Check 'save com buttonApps vazio: nem na seção em memória' $script:notchSettings.Contains('botoes') $false
# no Windows só vale kind app (o known é do Linux); lixo sai
$script:notchSettings = Read-Case '{}'
$ui = Get-UiMessage
$ui.buttonApps = From-Json '{"snip":{"kind":"known","id":"flameshot","name":"Flameshot"},"settings":{"kind":"app","id":"a\nb","name":"X"},"lock":{"kind":"app","id":"x","name":"X"},"taskmgr":{"kind":"app","id":"ok","name":"Ok"}}'
Save-NotchSettings $ui
Check 'save: known, id com controle e alvo lock saem' (Format-Buttons (ConvertTo-ButtonApps $script:savedSection.botoes)) 'taskmgr=app:ok:Ok'
# buttonApps que não é objeto: vale vazio
$script:notchSettings = Read-Case $cfg
$ui = Get-UiMessage
$ui.buttonApps = 'x'
Save-NotchSettings $ui
Check 'save com buttonApps texto vale vazio' ($script:savedText -match '"botoes"') $false
# ida e volta
$script:notchSettings = Read-Case $cfg
$ui = Get-UiMessage
Save-NotchSettings $ui
Check 'ida e volta' (Format-Buttons (ConvertTo-ButtonApps $script:savedSection.botoes)) "snip=app:${ID_OK}:ShareX"
# o "Padrão" do desenho (control vazio) não apaga a escolha de app
$script:notchSettings = Read-Case ('{"controle":{"escondidos":["wifi"]},"botoes":{"snip":{"tipo":"app","id":"x","nome":"X"}}}')
$ui = Get-UiMessage
$ui.control = From-Json '{"order":{},"hidden":[]}'
Save-NotchSettings $ui
Check 'Padrão do desenho: controle some' ($script:savedText -match '"controle"') $false
Check 'Padrão do desenho: a escolha de app continua' (Format-Buttons (ConvertTo-ButtonApps $script:savedSection.botoes)) 'snip=app:x:X'
# os outros ajustes continuam
$script:notchSettings = Read-Case ('{"tamanho":"G","botoes":{"snip":{"tipo":"app","id":"x","nome":"X"}}}')
$ui = Get-UiMessage
Save-NotchSettings $ui
Check 'tamanho continua' $script:savedSection.tamanho 'G'

# ---------- 5. O ramo 'launch' do device.ps1 (Invoke-DeviceAction) com substitutos ----------
$devPath = Join-Path $HOST_DIR 'device.ps1'
$errs = $null
$devAst = [Management.Automation.Language.Parser]::ParseFile($devPath, [ref]$null, [ref]$errs)
Check 'device.ps1 sem erro de parser' $errs.Count 0
$launchAssign = $devAst.FindAll({ param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$LAUNCH' }, $true)[0]
. ([scriptblock]::Create($launchAssign.Extent.Text))
$powerAssign = $devAst.FindAll({ param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$POWER_ACTIONS' }, $true)[0]
. ([scriptblock]::Create($powerAssign.Extent.Text))
foreach ($fnBlock in (Import-HostFunctions $devPath @('Invoke-ButtonApp', 'Invoke-DeviceAction'))) { . $fnBlock }
$script:BUTTON_APP_LAUNCHER = { param($id) $script:ran.Add("app:$id") }
$script:ran = New-Object System.Collections.Generic.List[string]
$script:startAppIds = @{}
function Update-StartApps { $script:updated++ }
function Start-Process { param($FilePath, $ArgumentList) $script:ran.Add("proc:$FilePath") }
function Invoke-PowerAction { param($action) $script:ran.Add("power:$action"); $true }
function Reset-Run { $script:ran.Clear(); $script:sent.Clear(); $script:logs.Clear(); $script:updated = 0 }
function Sent-Types { @($script:sent | ForEach-Object { $j = $_ | ConvertFrom-Json; "$($j.type):$($j.target):$($j.reason):$($j.app):$($j.fallback)" }) }

# sem escolha: igual a hoje
$script:notchSettings = [ordered]@{}
Reset-Run; Invoke-DeviceAction ([pscustomobject]@{ type = 'launch'; target = 'snip' })
Check 'sem escolha: abre o padrão (ms-screenclip:)' ($script:ran -join '|') 'proc:ms-screenclip:'
Check 'sem escolha: não olha a lista do Iniciar nem avisa' "$($script:updated)/$($script:sent.Count)" '0/0'
Reset-Run; Invoke-DeviceAction ([pscustomobject]@{ type = 'launch'; target = 'taskmgr' })
Check 'sem escolha: taskmgr abre taskmgr.exe' ($script:ran -join '|') 'proc:taskmgr.exe'
Reset-Run; Invoke-DeviceAction ([pscustomobject]@{ type = 'launch'; target = 'settings' })
Check 'sem escolha: settings abre ms-settings:' ($script:ran -join '|') 'proc:ms-settings:'

# escolhido e presente na lista: abre o app e não o padrão
$script:notchSettings = [ordered]@{ botoes = (ConvertTo-ButtonApps (From-Json ('{"snip":{"tipo":"app","id":"' + $ID_JSON + '","nome":"ShareX"},"taskmgr":{"tipo":"app","id":"Mon!App","nome":"Monitor"}}'))) }
$script:startAppIds = @{ $ID_OK = 'ShareX'; 'Mon!App' = 'Monitor' }
Reset-Run; Invoke-DeviceAction ([pscustomobject]@{ type = 'launch'; target = 'snip' })
Check 'escolhido presente: abre o app pelo id' ($script:ran -join '|') "app:$ID_OK"
Check 'escolhido presente: lê a lista do Iniciar e não avisa' "$($script:updated)/$($script:sent.Count)" '1/0'
Reset-Run; Invoke-DeviceAction ([pscustomobject]@{ type = 'launch'; target = 'taskmgr' })
Check 'escolhido presente: o menu do ⊞ (taskmgr) abre o mesmo app' ($script:ran -join '|') 'app:Mon!App'
# botão sem escolha continua no padrão mesmo com outros escolhidos
Reset-Run; Invoke-DeviceAction ([pscustomobject]@{ type = 'launch'; target = 'settings' })
Check 'settings sem escolha abre o padrão' ($script:ran -join '|') 'proc:ms-settings:'

# escolhido e ausente da lista: avisa e abre o padrão
$script:startAppIds = @{ 'Mon!App' = 'Monitor' }
Reset-Run; Invoke-DeviceAction ([pscustomobject]@{ type = 'launch'; target = 'snip' })
Check 'escolhido ausente: abre o padrão' ($script:ran -join '|') 'proc:ms-screenclip:'
Check 'escolhido ausente: launchResult missing com o nome e fallback' (Sent-Types) 'launchResult:snip:missing:ShareX:True'
$msg = $script:sent[0] | ConvertFrom-Json
Check 'launchResult: ok false' $msg.ok $false
Check 'launchResult: só os campos do contrato' (@($msg.PSObject.Properties.Name | Sort-Object) -join ',') 'app,fallback,ok,reason,target,type'

# o app está na lista mas o launcher falha: failed + padrão
$script:startAppIds = @{ $ID_OK = 'ShareX' }
$script:BUTTON_APP_LAUNCHER = { param($id) throw 'nao abriu' }
Reset-Run; Invoke-DeviceAction ([pscustomobject]@{ type = 'launch'; target = 'snip' })
Check 'não abriu: abre o padrão' ($script:ran -join '|') 'proc:ms-screenclip:'
Check 'não abriu: launchResult failed' (Sent-Types) 'launchResult:snip:failed:ShareX:True'
Check 'não abriu: o motivo vai para o log' ($script:logs.Count -ge 1) $true
$script:BUTTON_APP_LAUNCHER = { param($id) $script:ran.Add("app:$id") }

# a lista do Iniciar falha ao atualizar: usa a que já tinha
function Update-StartApps { throw 'sem lista' }
Reset-Run; Invoke-DeviceAction ([pscustomobject]@{ type = 'launch'; target = 'snip' })
Check 'lista do Iniciar com erro: abre o app que estava na lista antiga' ($script:ran -join '|') "app:$ID_OK"
function Update-StartApps { $script:updated++ }

# bloquear e energia ficam iguais (e nunca olham a escolha)
$script:notchSettings = [ordered]@{ botoes = [ordered]@{ lock = [ordered]@{ tipo = 'app'; id = 'x'; nome = 'X' } } }
Reset-Run; Invoke-DeviceAction ([pscustomobject]@{ type = 'launch'; target = 'sleep' })
Check 'energia: só Invoke-PowerAction' ($script:ran -join '|') 'power:sleep'
Reset-Run; Invoke-DeviceAction ([pscustomobject]@{ type = 'launch'; target = 'devmgmt' })
Check 'outros atalhos do LAUNCH continuam' ($script:ran -join '|') 'proc:devmgmt.msc'
Check 'Invoke-ButtonApp: lock não aceita escolha' (Invoke-ButtonApp 'lock') $false
Check 'Invoke-ButtonApp: alvo desconhecido' (Invoke-ButtonApp 'constructor') $false
$devText = [IO.File]::ReadAllText($devPath)
Check "'launch': lock e energia vêm antes da escolha de app" (($devText.IndexOf("'lock'") -lt $devText.IndexOf('Invoke-ButtonApp ([string]$msg.target)')) -and ($devText.IndexOf('Invoke-PowerAction ([string]$msg.target)') -lt $devText.IndexOf('Invoke-ButtonApp ([string]$msg.target)')) -and ($devText.IndexOf('Invoke-ButtonApp ([string]$msg.target)') -lt $devText.IndexOf('$LAUNCH[[string]$msg.target]'))) $true

# ---------- 6. Arquivos ----------
foreach ($f in @('settings-extra.ps1', 'settings.ps1', 'device.ps1', 'testes\botoes.test.ps1')) {
    $p = Join-Path $HOST_DIR $f
    $e = $null
    [void][Management.Automation.Language.Parser]::ParseFile($p, [ref]$null, [ref]$e)
    Check "$f sem erro de parser" $e.Count 0
    Check "$f tem BOM UTF-8" ([IO.File]::ReadAllBytes($p)[0..2] -join ',') '239,187,191'
}

if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo" -ForegroundColor Green
exit 0
