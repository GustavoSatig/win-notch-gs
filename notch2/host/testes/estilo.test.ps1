# Teste do Estilo (fundo, borda e brilho do notch e do dock): migração do brilho antigo do Neko, lixo vira padrão,
# ida e volta pt -> interface -> pt e Save-NotchSettings simulado sem perder o estilo nem o neko.
# Funções reais do host (settings-extra.ps1 e settings.ps1) com o resto falso: nada de janela nem config.json real.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\estilo.test.ps1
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
# Um lado do estilo numa linha só (para comparar)
function Format-Side($side) {
    "$($side.fundo.cor)|$($side.fundo.topo)|$($side.fundo.humor)|$($side.borda.ligada)|$($side.borda.cor)|$($side.borda.largura)|$($side.brilho.ligado)|$($side.brilho.cor)|$($side.brilho.forca)"
}
function Format-Style($style) { "$($style.dockIgual) N:$(Format-Side $style.notch) D:$(Format-Side $style.dock)" }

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
function Save-NotchSection { $script:savedSection = ConvertFrom-Json (ConvertTo-NoteJson $script:notchSettings) }
function Read-NoteConfig { $script:cfgNow }
function Read-Case([string]$sectionJson) {
    $script:cfgNow = $(if ($sectionJson) { From-Json ('{"notch":' + $sectionJson + '}') } else { $null })
    Get-NotchSettings
}

$PADRAO = '#191923|#060609|True|True|humor|1|True|humor|medio'
$PADRAO_SEM_BRILHO = '#191923|#060609|True|True|humor|1|False|humor|medio'

# ---------- 1. Migração ----------
$s = Read-Case '{"neko":{"brilho":false}}'
Check 'migração: sem estilo e neko.brilho false = brilho desligado nos dois lados' (Format-Style $s.estilo) "True N:$PADRAO_SEM_BRILHO D:$PADRAO_SEM_BRILHO"
Check 'migração: neko.brilho continua guardado' $s.neko.brilho $false
$s = Read-Case '{}'
Check 'migração: sem estilo e sem neko = Padrão' (Format-Style $s.estilo) "True N:$PADRAO D:$PADRAO"
$s = Read-Case ''
Check 'migração: sem config.json = Padrão' (Format-Style $s.estilo) "True N:$PADRAO D:$PADRAO"
Check 'migração: limite do Claude na borda ligado' $s.estilo.limiteNaBorda $true
$s = Read-Case '{"neko":{"brilho":false},"estilo":{"notch":{"brilho":{"ligado":true}}}}'
Check 'com estilo, o neko.brilho antigo não manda mais' (Format-Style $s.estilo) "True N:$PADRAO D:$PADRAO"

# ---------- 2. Lixo ----------
$s = Read-Case '{"estilo":{"dockIgual":"sim","notch":{"fundo":{"cor":"red","topo":5,"humor":"x"},"borda":{"ligada":1,"cor":"azul","largura":3},"brilho":{"ligado":null,"cor":"neutra","forca":7}},"dock":[],"limiteNaBorda":"sim"}}'
Check 'lixo: valores inválidos viram o padrão' (Format-Style $s.estilo) "True N:$PADRAO D:$PADRAO"
Check 'lixo: limiteNaBorda inválido = ligado' $s.estilo.limiteNaBorda $true
$s = Read-Case '{"estilo":5}'
Check 'lixo: estilo que não é objeto migra' (Format-Style $s.estilo) "True N:$PADRAO D:$PADRAO"
$s = Read-Case '{"estilo":{"notch":"x","dock":{"fundo":[],"borda":"y","brilho":3}}}'
Check 'lixo: lados que não são objeto' (Format-Style $s.estilo) "True N:$PADRAO D:$PADRAO"
$s = Read-Case '{"estilo":{"notch":{"fundo":{"cor":"#abcdef","topo":null,"humor":false,"extra":1},"borda":{"ligada":false,"cor":"neutra","largura":2},"brilho":{"ligado":false,"cor":"#38bdf8","forca":"forte"},"x":1},"y":2}}'
Check 'válido: passa (hex em maiúsculas, topo null = sólido)' (Format-Side $s.estilo.notch) '#ABCDEF||False|False|neutra|2|False|#38BDF8|forte'
Check 'válido: chave desconhecida é descartada' (@($s.estilo.Keys) -join ' ') 'dockIgual notch dock limiteNaBorda'
Check 'válido: chave desconhecida do lado é descartada' (@($s.estilo.notch.Keys) -join ' ') 'fundo borda brilho'
Check 'dockIgual ausente = true' $s.estilo.dockIgual $true
$s = Read-Case '{"estilo":{"dockIgual":false,"notch":{},"dock":{"fundo":{"cor":"#22152A"}}}}'
Check 'dockIgual false e dock próprio' (Format-Style $s.estilo) "False N:$PADRAO D:#22152A|#060609|True|True|humor|1|True|humor|medio"
Check 'forca em maiúsculas não vale' (Format-Side (ConvertTo-SurfaceStyle (From-Json '{"brilho":{"forca":"FORTE"}}'))) $PADRAO

# ---------- 3. Ida e volta pt -> interface -> pt ----------
function Send-AndSave($s) {
    $script:notchSettings = $s
    $script:sent.Clear()
    Send-NotchSettings
    $ui = ConvertFrom-Json $script:sent[0]   # como a interface recebe e devolve (JSON)
    $ui.type = 'notchConfigSave'
    Save-NotchSettings $ui
    $ui
}
$cases = @(
    '{}',
    '{"neko":{"brilho":false}}',
    '{"estilo":{"dockIgual":false,"notch":{"fundo":{"cor":"#0B0B0D","topo":null,"humor":false},"borda":{"ligada":false,"cor":"neutra","largura":1},"brilho":{"ligado":false,"cor":"humor","forca":"medio"}},"dock":{"fundo":{"cor":"#050507","topo":null,"humor":false},"borda":{"ligada":true,"cor":"#8B7CFF","largura":2},"brilho":{"ligado":true,"cor":"#F472B6","forca":"forte"}},"limiteNaBorda":false}}',
    '{"estilo":{"notch":{"brilho":{"forca":"suave"},"borda":{"cor":"neutra"}}}}'
)
foreach ($json in $cases) {
    $before = Read-Case $json
    $ui = Send-AndSave $before
    $after = $script:notchSettings
    Check "ida e volta: $json" (Format-Style $after.estilo) (Format-Style $before.estilo)
    Check "ida e volta (config gravado): $json" (Format-Style $script:savedSection.estilo) (Format-Style $before.estilo)
    Check "ida e volta mantém neko.brilho: $json" $script:savedSection.neko.brilho $before.neko.brilho
    Check "ida e volta do limiteNaBorda: $json" $script:savedSection.estilo.limiteNaBorda $before.estilo.limiteNaBorda
}
# Nomes da interface
$s = Read-Case $cases[2]
$ui = Send-AndSave $s
Check 'interface: dockSameAsNotch' $ui.style.dockSameAsNotch $false
Check 'interface: limitOnEdge' $ui.style.limitOnEdge $false
Check 'interface: notch' @($ui.style.notch.background.color, [string]$ui.style.notch.background.top, $ui.style.notch.background.moodTint, $ui.style.notch.border.on, $ui.style.notch.border.color, $ui.style.notch.border.width, $ui.style.notch.glow.on, $ui.style.notch.glow.color, $ui.style.notch.glow.strength) @('#0B0B0D', '', $false, $false, 'neutral', 1, $false, 'mood', 'medium')
Check 'interface: dock' @($ui.style.dock.border.color, $ui.style.dock.border.width, $ui.style.dock.glow.color, $ui.style.dock.glow.strength) @('#8B7CFF', 2, '#F472B6', 'strong')
Check 'interface: topo null chega como null' ($null -eq $ui.style.notch.background.top) $true

# ---------- 4. Save sem style (interface antiga) não apaga o estilo ----------
$s = Read-Case $cases[2]
$script:notchSettings = $s
$script:sent.Clear()
Send-NotchSettings
$ui = ConvertFrom-Json $script:sent[0]
$ui.PSObject.Properties.Remove('style')
Save-NotchSettings $ui
Check 'save sem style mantém o estilo salvo' (Format-Style $script:savedSection.estilo) (Format-Style $s.estilo)
Check 'save sem style mantém o limiteNaBorda' $script:savedSection.estilo.limiteNaBorda $false
Check 'save sem style mantém o neko' $script:savedSection.neko.humores.idle.ligado $true
# Lixo vindo da interface
$s = Read-Case '{}'
$script:notchSettings = $s
$ui = From-Json '{"type":"notchConfigSave","style":{"dockSameAsNotch":3,"notch":{"background":{"color":"x","top":7},"border":{"on":"s","color":"azul","width":9},"glow":{"on":1,"color":"mood","strength":"huge"}},"dock":5,"limitOnEdge":"x"}}'
Save-NotchSettings $ui
Check 'save com lixo da interface = Padrão' (Format-Style $script:savedSection.estilo) "True N:$PADRAO D:$PADRAO"
Check 'save com lixo da interface: limite ligado' $script:savedSection.estilo.limiteNaBorda $true

if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo" -ForegroundColor Green
exit 0
