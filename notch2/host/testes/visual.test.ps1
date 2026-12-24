# Teste da Aparência (movimento, abas e destaque): padrão, lixo vira padrão campo a campo, ida e volta pt -> interface -> pt,
# Save-NotchSettings simulado sem perder o `visual` quando a mensagem não traz `look` (celular, interface antiga) e mensagem que muda.
# Funções reais do host (settings-extra.ps1 e settings.ps1) com o resto falso: nada de janela nem config.json real.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\visual.test.ps1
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

function Fmt($v) { "$($v.movimento)|$($v.abas)|$($v.destaque)" }
function Send-AndSave($s, $patch) {
    $script:notchSettings = $s
    $script:sent.Clear()
    Send-NotchSettings
    $ui = ConvertFrom-Json $script:sent[0]   # como a interface recebe e devolve (JSON)
    $ui.type = 'notchConfigSave'
    & $patch $ui
    Save-NotchSettings $ui
    $ui
}

# ---------- 1. Leitura do config ----------
$s = Read-Case ''
Check 'sem config.json: automático, ícones, branco' (Fmt $s.visual) 'automatico|icones|branco'
$s = Read-Case '{}'
Check 'config sem a chave visual: padrão' (Fmt $s.visual) 'automatico|icones|branco'
$s = Read-Case '{"visual":{"movimento":"fluido","abas":"texto","destaque":"#5eead4"}}'
Check 'config válido: vale (cor em maiúsculas)' (Fmt $s.visual) 'fluido|texto|#5EEAD4'
$s = Read-Case '{"visual":{"movimento":"humor","abas":"Texto","destaque":"vermelho"}}'
Check 'lixo (palavra de outro campo, maiúscula errada, cor sem #) vira o padrão' (Fmt $s.visual) 'automatico|icones|branco'
$s = Read-Case '{"visual":{"movimento":3,"abas":true,"destaque":"#12345"}}'
Check 'lixo (número, booleano, hex curto) vira o padrão' (Fmt $s.visual) 'automatico|icones|branco'
$s = Read-Case '{"visual":{"movimento":"economia"}}'
Check 'só um campo: os outros ficam no padrão' (Fmt $s.visual) 'economia|icones|branco'
$s = Read-Case '{"visual":"fluido"}'
Check 'visual que não é objeto: padrão' (Fmt $s.visual) 'automatico|icones|branco'
foreach ($c in 'branco', 'humor', 'capa') {
    $s = Read-Case ('{"visual":{"destaque":"' + $c + '"}}')
    Check "destaque $c vale" $s.visual.destaque $c
}

# ---------- 2. Para a interface (nomes em inglês) ----------
$s = Read-Case '{"visual":{"movimento":"equilibrado","abas":"texto","destaque":"capa"}}'
$script:notchSettings = $s; $script:sent.Clear(); Send-NotchSettings
$ui = ConvertFrom-Json $script:sent[0]
Check 'interface: look' @($ui.look.motion, $ui.look.tabs, $ui.look.accent) @('balanced', 'text', 'cover')
$s = Read-Case '{"visual":{"destaque":"#FDBA74"}}'
$script:notchSettings = $s; $script:sent.Clear(); Send-NotchSettings
$ui = ConvertFrom-Json $script:sent[0]
Check 'interface: padrão e cor fixa' @($ui.look.motion, $ui.look.tabs, $ui.look.accent) @('auto', 'icons', '#FDBA74')

# ---------- 3. Ida e volta (config -> interface -> config) ----------
foreach ($json in '{}', '{"visual":{"movimento":"fluido","abas":"texto","destaque":"humor"}}', '{"visual":{"movimento":"economia","abas":"icones","destaque":"#7DD3FC"}}', '{"visual":{"movimento":"equilibrado","abas":"texto","destaque":"capa"}}') {
    $before = Read-Case $json
    $null = Send-AndSave $before { param($ui) }
    Check "ida e volta: $json" (Fmt $script:savedSection.visual) (Fmt $before.visual)
}

# ---------- 4. A interface muda os campos ----------
$s = Read-Case '{}'
$null = Send-AndSave $s { param($ui) $ui.look.motion = 'fluid'; $ui.look.tabs = 'text'; $ui.look.accent = '#c4b5fd' }
Check 'save: muda tudo (cor vira maiúscula)' (Fmt $script:savedSection.visual) 'fluido|texto|#C4B5FD'
$null = Send-AndSave $s { param($ui) $ui.look.accent = 'mood' }
Check 'save: destaque humor' (Fmt $script:savedSection.visual) 'automatico|icones|humor'
$null = Send-AndSave $s { param($ui) $ui.look = [pscustomobject]@{ motion = 'x'; tabs = 5; accent = $null } }
Check 'save: look com lixo = padrão' (Fmt $script:savedSection.visual) 'automatico|icones|branco'

# ---------- 5. Mensagem sem look mantém o salvo ----------
$s = Read-Case '{"visual":{"movimento":"fluido","abas":"texto","destaque":"#5EEAD4"}}'
$null = Send-AndSave $s { param($ui) $ui.PSObject.Properties.Remove('look') }
Check 'save sem look (celular, interface antiga) mantém o visual' (Fmt $script:savedSection.visual) 'fluido|texto|#5EEAD4'
$null = Send-AndSave $s { param($ui) $ui.look = $null }
Check 'save com look null mantém o visual' (Fmt $script:savedSection.visual) 'fluido|texto|#5EEAD4'
$null = Send-AndSave $s { param($ui) $ui.look = 'fluid' }
Check 'save com look que não é objeto mantém o visual' (Fmt $script:savedSection.visual) 'fluido|texto|#5EEAD4'
Check 'o estilo e o resto continuam no config gravado' @(($null -ne $script:savedSection.estilo), ($null -ne $script:savedSection.microfone)) @($true, $true)

# ---------- 6. O celular não leva o visual ----------
$phone = Get-Content (Join-Path $HOST_DIR 'phone-settings.ps1') -Raw -Encoding UTF8
Check 'phone-settings.ps1 não lista look (vale o padrão no celular)' ($phone -match "PHONE_SETTINGS_KEYS\s*=[^\r\n]*'look'") $false

# ---------- 7. Vidro (visual.vidro <-> look.glass; Visual › Vidro fosco) ----------
$s = Read-Case '{"visual":{"vidro":"forte"}}'
Check 'vidro: lê da config' $s.visual.vidro 'forte'
$s = Read-Case '{"visual":{"vidro":"transparente"}}'
Check 'vidro: valor inválido vira nao' $s.visual.vidro 'nao'
$s = Read-Case '{}'
Check 'vidro: sem a chave = nao' $s.visual.vidro 'nao'
foreach ($g in 'nao', 'suave', 'forte') {
    $before = Read-Case ('{"visual":{"vidro":"' + $g + '"}}')
    $ui = Send-AndSave $before { param($u) }
    Check "vidro: ida e volta $g" $script:savedSection.visual.vidro $g
}
$s = Read-Case '{}'
$ui = Send-AndSave $s { param($u) $u.look.glass = 'soft' }
Check 'vidro: a interface liga o suave' $script:savedSection.visual.vidro 'suave'
$s = Read-Case '{"visual":{"vidro":"forte"}}'
$null = Send-AndSave $s { param($u) $u.PSObject.Properties.Remove('look') }
Check 'vidro: save sem look (celular) mantém o vidro' $script:savedSection.visual.vidro 'forte'
$null = Send-AndSave $s { param($u) $u.look = $null }
Check 'vidro: save com look null mantém o vidro' $script:savedSection.visual.vidro 'forte'
$null = Send-AndSave $s { param($u) $u.look.glass = 'xyz' }
Check 'vidro: glass inválido na mensagem = nao (campo a campo)' $script:savedSection.visual.vidro 'nao'

# ---------- 3. cartaoPrint (print vira cartão, screenshots.ps1): vai e volta; mensagem sem o campo mantém o salvo ----------
$s = Read-Case '{"cartaoPrint":false}'
$null = Send-AndSave $s { param($u) }
Check 'cartaoPrint: a interface devolve o que recebeu (desligado) e o config guarda' $script:savedSection.cartaoPrint $false
$null = Send-AndSave $s { param($u) $u.screenshotCard = $true }
Check 'cartaoPrint: a interface liga e o config guarda' $script:savedSection.cartaoPrint $true
$null = Send-AndSave $s { param($u) $u.PSObject.Properties.Remove('screenshotCard') }
Check 'cartaoPrint: mensagem sem o campo (celular, interface antiga) mantém o salvo (desligado)' $script:savedSection.cartaoPrint $false
$s = Read-Case '{}'
$null = Send-AndSave $s { param($u) $u.PSObject.Properties.Remove('screenshotCard') }
Check 'cartaoPrint: sem nada salvo e sem o campo na mensagem vale ligado' $script:savedSection.cartaoPrint $true

if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo" -ForegroundColor Green
exit 0
