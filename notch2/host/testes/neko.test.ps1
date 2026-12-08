# Teste da config do Neko (settings-extra.ps1): bicho, enfeites e gestos na ida e volta pt <-> interface, config antiga e lixo.
# Só as funções puras do settings-extra.ps1: nada de janela nem config.json real.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\neko.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
# JSON como o config.json lido do disco (PSCustomObject)
function From-Json([string]$text) { $text | ConvertFrom-Json }
# Mensagem da interface como chega do WebView2 (JSON -> PSCustomObject)
function From-Ui($neko) { (@{ type = 'notchConfigSave'; neko = $neko } | ConvertTo-Json -Depth 8 -Compress) | ConvertFrom-Json }
function Get-Look($n) { @($n.bicho, $n.acessorios.cabeca, $n.acessorios.rosto, $n.acessorios.pescoco, $n.gestos) }
function Get-UiLook($u) { @($u.species, $u.accessories.head, $u.accessories.face, $u.accessories.neck, $u.gestures) }

. (Join-Path $HOST_DIR 'settings-extra.ps1')

# 1. Config sem neko (ou de antes da N1, só brilho e humores): padrões
$n = ConvertTo-NekoSettings $null
Check 'sem neko: bicho, enfeites, gestos' (Get-Look $n) @('neko', $null, $null, $null, 'eventos')
Check 'sem neko: brilho ligado' $n.brilho $true
Check 'sem neko: De boa ligado' $n.humores.idle.ligado $true
$old = From-Json '{ "brilho": false, "humores": { "working": { "ligado": false, "cor": "#38bdf8", "brilho": true } } }'
$n = ConvertTo-NekoSettings $old
Check 'config antiga: padrões novos' (Get-Look $n) @('neko', $null, $null, $null, 'eventos')
Check 'config antiga: brilho preservado' $n.brilho $false
Check 'config antiga: humor preservado' @($n.humores.working.ligado, $n.humores.working.cor, $n.humores.working.brilho) @($false, '#38BDF8', $true)
Check 'config antiga: chaves na ordem' (@($n.Keys) -join ',') 'brilho,humores,bicho,acessorios,gestos'

# 2. Lixo: padrão sem erro
$n = ConvertTo-NekoSettings (From-Json '{ "bicho": "../x", "acessorios": 5, "gestos": "pular" }')
Check 'lixo: bicho ../x, acessorios 5, gestos pular' (Get-Look $n) @('neko', $null, $null, $null, 'eventos')
$n = ConvertTo-NekoSettings (From-Json '{ "bicho": "Raposa", "acessorios": { "cabeca": "gorro", "rosto": "../oculos", "pescoco": 3, "rabo": "laco" }, "gestos": "TODOS" }')
Check 'lixo: maiúscula, caminho, número e encaixe desconhecido' (Get-Look $n) @('neko', 'gorro', $null, $null, 'eventos')
Check 'lixo: encaixe desconhecido descartado' (@($n.acessorios.Keys) -join ',') 'cabeca,rosto,pescoco'
$n = ConvertTo-NekoSettings (From-Json ('{ "bicho": "' + ('a' * 33) + '", "acessorios": [ "gorro" ], "gestos": null }'))
Check 'lixo: id com 33 letras, lista no lugar dos enfeites, gestos null' (Get-Look $n) @('neko', $null, $null, $null, 'eventos')
$n = ConvertTo-NekoSettings (From-Json '{ "bicho": true, "acessorios": { "cabeca": "" }, "gestos": 2 }')
Check 'lixo: bicho true, enfeite vazio, gestos número' (Get-Look $n) @('neko', $null, $null, $null, 'eventos')
$n = ConvertTo-NekoSettings (From-Json '{ "bicho": "neko-retro", "acessorios": { "cabeca": "coroa", "rosto": "oculos-escuros", "pescoco": "cachecol" }, "gestos": "todos" }')
Check 'válido: tudo preservado' (Get-Look $n) @('neko-retro', 'coroa', 'oculos-escuros', 'cachecol', 'todos')
Check 'válido: gestos nenhum' (ConvertTo-NekoSettings (From-Json '{ "gestos": "nenhum" }')).gestos 'nenhum'

# 3. pt -> interface
$u = ConvertTo-UiNeko (From-Json '{ "bicho": "raposa", "acessorios": { "rosto": "oculos-escuros" }, "gestos": "nenhum" }')
Check 'pt -> UI: species, accessories, gestures' (Get-UiLook $u) @('raposa', $null, 'oculos-escuros', $null, 'none')
Check 'pt -> UI: encaixes em inglês' ((@($u.accessories.Keys) | Sort-Object) -join ',') 'face,head,neck'
$u = ConvertTo-UiNeko $null
Check 'pt -> UI sem neko: padrões' (Get-UiLook $u) @('neko', $null, $null, $null, 'events')
Check 'pt -> UI sem neko: glow' $u.glow $true

# 4. Interface -> pt -> interface preservando tudo (salvar pela interface não apaga bicho, enfeites nem gestos)
$ui = @{
    glow = $false
    moods = @{ idle = @{ on = $false; color = '#F472B6'; glow = $null }; done = @{ on = $false; color = $null; glow = $true } }
    species = 'urso'
    accessories = @{ head = 'gorro'; face = $null; neck = 'laco' }
    gestures = 'all'
}
$pt = ConvertFrom-UiNeko (From-Ui $ui)
Check 'UI -> pt: bicho, enfeites, gestos' (Get-Look $pt) @('urso', 'gorro', $null, 'laco', 'todos')
Check 'UI -> pt: brilho preservado' $pt.brilho $false
Check 'UI -> pt: De boa sempre ligado' $pt.humores.idle.ligado $true
Check 'UI -> pt: cor do De boa preservada' $pt.humores.idle.cor '#F472B6'
Check 'UI -> pt: humor desligado preservado' @($pt.humores.done.ligado, $pt.humores.done.brilho) @($false, $true)
# gravado no disco e lido de novo (Save-NotchSettings grava em JSON; Get-NotchSettings lê o PSCustomObject)
$disk = From-Json ($pt | ConvertTo-Json -Depth 8)
$back = ConvertTo-UiNeko (ConvertTo-NekoSettings $disk)
Check 'UI -> pt -> disco -> UI: aparência' (Get-UiLook $back) @('urso', 'gorro', $null, 'laco', 'all')
Check 'UI -> pt -> disco -> UI: brilho' $back.glow $false
Check 'UI -> pt -> disco -> UI: humores' @($back.moods.idle.on, $back.moods.idle.color, $back.moods.done.on, $back.moods.done.glow, $back.moods.working.on) @($true, '#F472B6', $false, $true, $true)
$again = ConvertFrom-UiNeko (From-Ui $back)
Check 'segunda ida e volta igual' ($again | ConvertTo-Json -Depth 8 -Compress) ($pt | ConvertTo-Json -Depth 8 -Compress)

# 5. Interface com lixo: padrão sem erro
$pt = ConvertFrom-UiNeko (From-Ui @{ species = '<script>'; accessories = 'gorro'; gestures = 'todos' })
Check 'UI lixo: species, accessories texto, gestures em pt' (Get-Look $pt) @('neko', $null, $null, $null, 'eventos')
$pt = ConvertFrom-UiNeko (From-Ui @{ accessories = @{ head = 'gorro'; cabeca = 'coroa' }; gestures = 'None' })
Check 'UI lixo: chave pt dentro de accessories, gestures com maiúscula' (Get-Look $pt) @('neko', 'gorro', $null, $null, 'eventos')
$pt = ConvertFrom-UiNeko (From-Ui $null)
Check 'UI sem neko: padrões' (Get-Look $pt) @('neko', $null, $null, $null, 'eventos')
Check 'UI sem neko: brilho ligado' $pt.brilho $true

Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'Tudo certo' -ForegroundColor Green
exit 0
