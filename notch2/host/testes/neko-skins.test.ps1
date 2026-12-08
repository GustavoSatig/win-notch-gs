# Teste dos pacotes do Neko (neko-skins.ps1): leitura da pasta neko\ com limites, JSON quebrado sem derrubar o resto,
# bicho x enfeite pelo campo slot, saída sempre em JSON estrito e a vigia mandando de novo quando um arquivo chega.
# Pasta de dados temporária (nada do notch real); a vigia usa o Notch2.FolderWatch de verdade (watchers.cs) com um Dispatcher deste processo.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\neko-skins.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:log = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-Utf8([string]$path, [string]$text) { [IO.File]::WriteAllText($path, $text, (New-Object Text.UTF8Encoding $false)) }
# Mensagem como a interface recebe (o JSON do host lido de volta)
function Read-Message([string]$json) { $json | ConvertFrom-Json }

# ----- o host, com o resto falso -----
$DATA = Join-Path ([IO.Path]::GetTempPath()) ('neko-skins-teste-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
function Write-NotchLog($msg) { $script:log.Add([string]$msg) }
. (Join-Path $HOST_DIR 'neko-skins.ps1')
$dir = $NEKO_SKINS_DIR

$SKIN = '{ "format": 1, "id": "gato-azul", "name": "Gato azul", "gradient": ["#3B82F6", "#1E3A8A"], "anchors": { "eyes": [32, 37], "head": [32, 12], "neck": [32, 52], "hand": [53.5, 55.5] }, "body": [ { "el": "rect", "x": 10, "y": 14, "w": 44, "h": 42, "rx": 17, "fill": "body", "stroke": "mood", "sw": 2.5 } ] }'
$ACC = '{ "format": 1, "id": "flor", "name": "Flor", "slot": "head", "shapes": [ { "el": "circle", "cx": 32, "cy": 8, "r": 4, "fill": "#F472B6" } ] }'

try {
    # 1. Sem a pasta: listas vazias, sem erro
    $m = Read-Message (Get-NekoSkinsJson)
    Check 'sem pasta: tipo' $m.type 'nekoSkins'
    Check 'sem pasta: vazio' @(@($m.skins).Count, @($m.accessories).Count, @($m.errors).Count) @(0, 0, 0)
    New-Item -ItemType Directory -Force -Path $dir | Out-Null

    # 2. Um bicho e um enfeite válidos (o enfeite tem "slot"); arquivo com BOM também vale
    Write-Utf8 (Join-Path $dir 'gato-azul.json') $SKIN
    [IO.File]::WriteAllText((Join-Path $dir 'flor.json'), $ACC, (New-Object Text.UTF8Encoding $true))
    $json = Get-NekoSkinsJson
    $m = Read-Message $json
    Check 'válidos: 1 bicho, 1 enfeite, 0 erro' @(@($m.skins).Count, @($m.accessories).Count, @($m.errors).Count) @(1, 1, 0)
    Check 'válidos: nome do arquivo do bicho' $m.skins[0].file 'gato-azul.json'
    Check 'válidos: dados do bicho' @($m.skins[0].data.id, $m.skins[0].data.body[0].el) @('gato-azul', 'rect')
    Check 'válidos: número com fração em JSON' ($json.Contains('"hand":[53.5,55.5]')) $true
    Check 'válidos: enfeite com BOM' @($m.accessories[0].file, $m.accessories[0].data.slot) @('flor.json', 'head')

    # 3. JSON quebrado: vira erro com o nome do arquivo e os outros continuam
    Write-Utf8 (Join-Path $dir 'quebrado.json') '{ "format": 1, "id": '
    $m = Read-Message (Get-NekoSkinsJson)
    Check 'quebrado: os outros continuam' @(@($m.skins).Count, @($m.accessories).Count) @(1, 1)
    Check 'quebrado: erro' @($m.errors[0].file, $m.errors[0].message) @('quebrado.json', 'não é um JSON válido')
    Remove-Item (Join-Path $dir 'quebrado.json')

    # 4. Arquivo de 1 MB: ignorado com aviso, sem ler
    Write-Utf8 (Join-Path $dir 'grande.json') ('{ "format": 1, "id": "grande", "x": "' + ('a' * 1MB) + '" }')
    $m = Read-Message (Get-NekoSkinsJson)
    Check 'grande: ignorado' @(@($m.skins).Count, $m.errors[0].file, $m.errors[0].message) @(1, 'grande.json', 'ignorado: arquivo com mais de 64 KB')
    Remove-Item (Join-Path $dir 'grande.json')

    # 5. Não é objeto (lista, número, null): erro
    Write-Utf8 (Join-Path $dir 'lista.json') '[1, 2]'
    Write-Utf8 (Join-Path $dir 'numero.json') '5'
    Write-Utf8 (Join-Path $dir 'nulo.json') 'null'
    $m = Read-Message (Get-NekoSkinsJson)
    Check 'não objeto: 3 erros' @($m.errors | ForEach-Object { $_.file }) @('lista.json', 'nulo.json', 'numero.json')
    Check 'não objeto: mensagem' $m.errors[0].message 'não é um bicho nem um enfeite (esperado um objeto { ... })'
    Remove-Item (Join-Path $dir 'lista.json'), (Join-Path $dir 'numero.json'), (Join-Path $dir 'nulo.json')

    # 6. Saída em JSON estrito mesmo com entrada frouxa (chave sem aspas, aspas simples) e sem "<script>" cru no texto
    Write-Utf8 (Join-Path $dir 'frouxo.json') "{ format: 1, id: 'frouxo', name: '<script>alert(1)</script>', body: [ { el: 'path', d: 'M10 10 L20 20 onload=x' } ] }"
    $json = Get-NekoSkinsJson
    Check 'frouxo: chaves com aspas duplas' ($json.Contains('"id":"frouxo"')) $true
    Check 'frouxo: sem <script> cru' ($json.Contains('<script>')) $false
    $m = Read-Message $json
    $frouxo = @($m.skins | Where-Object { $_.file -eq 'frouxo.json' })[0]
    Check 'frouxo: texto preservado (a interface recusa)' @($frouxo.data.name, $frouxo.data.body[0].d) @('<script>alert(1)</script>', 'M10 10 L20 20 onload=x')
    Remove-Item (Join-Path $dir 'frouxo.json')

    # 7. Mais de 32 arquivos: só os 32 primeiros (por nome), o resto com aviso
    for ($i = 1; $i -le 33; $i++) { Write-Utf8 (Join-Path $dir ('z{0:D2}.json' -f $i)) ('{ "format": 1, "id": "z' + $i + '", "slot": "neck", "shapes": [] }') }
    $m = Read-Message (Get-NekoSkinsJson)
    Check 'limite: 32 lidos (2 + 30)' (@($m.skins).Count + @($m.accessories).Count) 32
    Check 'limite: avisos dos que sobraram' @($m.errors | ForEach-Object { $_.file }) @('z31.json', 'z32.json', 'z33.json')
    Check 'limite: mensagem' $m.errors[0].message 'ignorado: só os 32 primeiros arquivos são lidos'
    Get-ChildItem $dir -Filter 'z*.json' | Remove-Item

    # 8. Lista de 1 item continua lista (o ConvertTo-Json do 5.1 estragaria)
    $json = Get-NekoSkinsJson
    Check '1 item: skins é lista' ($json -match '"skins":\[\{') $true
    Check '1 item: errors vazio é lista' ($json -match '"errors":\[\]') $true

    # 9. Vigia: arquivo novo na pasta manda de novo sem reiniciar (FolderWatch real + Dispatcher deste processo)
    Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'watchers.cs')))
    Add-Type -AssemblyName WindowsBase
    $win = [pscustomobject]@{ Dispatcher = [System.Windows.Threading.Dispatcher]::CurrentDispatcher }
    $script:posted = New-Object System.Collections.Generic.List[string]
    $script:core = New-Object psobject
    $script:core | Add-Member -MemberType ScriptMethod -Name PostWebMessageAsJson -Value { param($j) $script:posted.Add($j) }
    function Wait-Dispatcher([int]$ms) {
        $until = [DateTime]::UtcNow.AddMilliseconds($ms)
        while ([DateTime]::UtcNow -lt $until) {
            $frame = New-Object System.Windows.Threading.DispatcherFrame
            $timer = New-Object System.Windows.Threading.DispatcherTimer
            $timer.Interval = [TimeSpan]::FromMilliseconds(50)
            $timer.Add_Tick({ $frame.Continue = $false; $timer.Stop() }.GetNewClosure())
            $timer.Start()
            [System.Windows.Threading.Dispatcher]::PushFrame($frame)
        }
    }
    Invoke-NekoSkinsAction ([pscustomobject]@{ type = 'nekoSkins' })
    Check 'vigia: pedido manda na hora' $script:posted.Count 1
    Check 'vigia: ligada' ($null -ne $script:nekoSkinsWatch) $true
    Write-Utf8 (Join-Path $dir 'raposa-azul.json') ($SKIN -replace 'gato-azul', 'raposa-azul')
    Wait-Dispatcher 800
    Check 'vigia: arquivo novo chegou sozinho' ($script:posted.Count -ge 2) $true
    $m = Read-Message $script:posted[$script:posted.Count - 1]
    Check 'vigia: bicho novo na lista' @($m.skins | ForEach-Object { $_.file }) @('gato-azul.json', 'raposa-azul.json')
    Stop-NekoSkinsWatch
    Check 'vigia: desligada' ($null -eq $script:nekoSkinsWatch) $true
    Check 'nada no log' $script:log.Count 0
} finally {
    Stop-NekoSkinsWatch
    Remove-Item -Recurse -Force $DATA -ErrorAction SilentlyContinue
}

if ($script:failures) { Write-Host "$script:failures falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'Tudo passou' -ForegroundColor Green
exit 0
