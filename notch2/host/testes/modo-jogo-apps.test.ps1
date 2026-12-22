# Teste do Modo Jogo "Abrir ao ligar" no host (game.ps1): lista validada ao salvar, anti-cheat barrado, gameConfig com os campos novos.
# Funções reais do host com o Windows simulado: nenhum app abre, nenhum Get-StartApps real, config.json numa pasta temporária.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\modo-jogo-apps.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-mjapps-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $TMP
$script:failures = 0
$script:sent = New-Object System.Collections.Generic.List[object]
$script:readerCalls = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function From-Json([string]$json) { $json | ConvertFrom-Json }

# ----- o host, com o Windows falso -----
$DATA = Join-Path $TMP 'dados'
$ROOT = Join-Path $TMP 'a\b'
$null = New-Item -ItemType Directory -Force -Path $DATA, $ROOT
$SCRIPTS = Join-Path $TMP 'scripts'
$HAS_AVELL = $true
function Write-NotchLog($msg) { }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function Update-FpsNeed { }
function Get-IconKey($n) { $null }
. (Join-Path $HOST_DIR 'config.ps1')   # o de verdade: ida e volta do JSON como no disco
. (Join-Path $HOST_DIR 'game.ps1')

# Iniciar falso (Update-StartApps real faz Get-StartApps: aqui só fixa a lista)
$STEAM = '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\Steam\steam.exe'
$FACEIT = 'com.faceit.desktop'
$FACEIT_AC = '{6D809377-6AF0-444B-8957-A3773F02200E}\FACEIT AC\faceitclient.exe'
$GCAC = '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\Gamers Club Anti-Cheat\GCAC.exe'
$CS2 = 'steam://rungameid/730'
$FACEIT_APP = '{AAAA}\FACEIT\FACEIT.exe'   # um app que se chama só "FACEIT": não é anti-cheat
$script:startApps = @(
    @{ id = $STEAM; name = 'Steam' }, @{ id = $FACEIT; name = 'FACEIT' }, @{ id = $FACEIT_AC; name = 'FACEIT AC' },
    @{ id = $GCAC; name = 'Gamers Club Anti-Cheat' }, @{ id = $CS2; name = 'Counter-Strike 2' }, @{ id = $FACEIT_APP; name = 'FACEIT' },
    @{ id = 'Microsoft.Notepad'; name = 'Bloco de Notas' }, @{ id = 'X.Um'; name = 'Um' }, @{ id = 'X.Dois'; name = 'Dois' },
    @{ id = 'X.Tres'; name = 'Tres' }, @{ id = 'X.Quatro'; name = 'Quatro' }, @{ id = 'X.Cinco'; name = 'Cinco' }, @{ id = 'X.Seis'; name = 'Seis' }
)
$script:startAppIds = @{}
foreach ($a in $script:startApps) { $script:startAppIds[$a.id] = $a.name }
function Update-StartApps { }

# Alvos (.exe) por AppID
$script:targets = @{
    $STEAM = 'c:\program files (x86)\steam\steam.exe'
    $FACEIT = 'c:\users\x\appdata\local\faceit\faceit-launcher.exe'
    $FACEIT_AC = 'c:\program files\faceit ac\faceitclient.exe'
    $GCAC = 'c:\program files\gamers club anti-cheat\gcac.exe'
    'Microsoft.Notepad' = 'c:\windows\system32\notepad.exe'
    'X.Um' = 'c:\apps\um\update.exe'
    'X.Dois' = 'c:\apps\dois\dois.exe'
}
$script:GAME_TARGET_READER = { param($appId) $script:readerCalls.Add($appId); if ($script:targets.ContainsKey($appId)) { @($script:targets[$appId], '') } else { @('', '') } }

function New-Msg($closeApps = @(), $openApps = $null) {
    $o = [ordered]@{ type = 'gameConfigSave'; closeApps = $closeApps; killApps = @('OneDrive'); stopWsl = $true; avellTurbo = $true; anticheatPause = $true }
    if ($null -ne $openApps) { $o.openApps = $openApps }
    From-Json (ConvertTo-Json $o -Depth 5)
}
function Get-Saved { (Read-NoteConfig).modoJogo }
function Get-Ids($list) { @($list | ForEach-Object { $_.id }) }

Write-Host '--- Get-GameOpenProcesses ---'
Check 'Steam -> steam' (Get-GameOpenProcesses $STEAM) @('steam')
Check 'FACEIT (faceit-launcher.exe) -> launcher e faceit' (Get-GameOpenProcesses $FACEIT) @('faceit-launcher', 'faceit')
Check 'steam:// -> vazio, sem chamar o leitor' ((Get-GameOpenProcesses $CS2).Count) 0
Check 'exe da pasta do Windows -> vazio' ((Get-GameOpenProcesses 'Microsoft.Notepad').Count) 0
Check 'exe genérico (update.exe) -> vazio' ((Get-GameOpenProcesses 'X.Um').Count) 0
Check 'app sem alvo -> vazio' ((Get-GameOpenProcesses 'X.Tres').Count) 0
$script:GAME_TARGET_READER = { param($appId) throw 'quebrou' }
Check 'leitor que lança -> vazio, sem derrubar' ((Get-GameOpenProcesses $STEAM).Count) 0
$script:GAME_TARGET_READER = { param($appId) $script:readerCalls.Add($appId); if ($script:targets.ContainsKey($appId)) { @($script:targets[$appId], '') } else { @('', '') } }
Check 'o steam:// não chamou o leitor' (@($script:readerCalls | Where-Object { $_ -like 'steam://*' }).Count) 0

Write-Host '--- Test-GameOpenBlocked ---'
Check 'FACEIT AC (faceitclient.exe) bloqueado' (Test-GameOpenBlocked $FACEIT_AC 'FACEIT AC' @()) $true
Check 'GCAC.exe bloqueado' (Test-GameOpenBlocked $GCAC 'x' @()) $true
Check 'nome "Gamers Club Anti-Cheat" bloqueado' (Test-GameOpenBlocked 'qualquer' 'Gamers Club Anti-Cheat' @()) $true
Check 'processo vgc bloqueia' (Test-GameOpenBlocked 'x' 'x' @('vgc')) $true
Check 'EasyAntiCheat_EOS bloqueado' (Test-GameOpenBlocked 'x\EasyAntiCheat_EOS.exe' 'x' @()) $true
Check 'app "FACEIT" aceito' (Test-GameOpenBlocked $FACEIT_APP 'FACEIT' @('faceit')) $false
Check 'FACEIT (launcher) aceito' (Test-GameOpenBlocked $FACEIT 'FACEIT' @('faceit-launcher', 'faceit')) $false
Check 'Steam aceito' (Test-GameOpenBlocked $STEAM 'Steam' @('steam')) $false

Write-Host '--- ConvertTo-GameOpenList ---'
$r = ConvertTo-GameOpenList @($STEAM, $FACEIT) @() $script:startAppIds
Check 'Steam e FACEIT entram na ordem' (Get-Ids $r) @($STEAM, $FACEIT)
Check 'Steam: processos' ($r[0].processos) @('steam')
Check 'FACEIT: processos' ($r[1].processos) @('faceit-launcher', 'faceit')
Check 'nome vem do Iniciar' ($r | ForEach-Object { $_.nome }) @('Steam', 'FACEIT')
$r = ConvertTo-GameOpenList @($FACEIT_AC, $GCAC, $FACEIT_APP, $CS2) @() $script:startAppIds
Check 'anti-cheat recusado, app FACEIT e CS2 aceitos' (Get-Ids $r) @($FACEIT_APP, $CS2)
Check 'CS2 com processos vazio' (@($r[1].processos).Count) 0
$r = ConvertTo-GameOpenList @('nao.existe') @() $script:startAppIds
Check 'id fora do Iniciar recusado' (@($r).Count) 0
$saved = @([pscustomobject]@{ id = 'sumiu.app'; nome = 'Sumiu'; processos = @('sumiu') })
$r = ConvertTo-GameOpenList @('sumiu.app') $saved $script:startAppIds
Check 'id fora do Iniciar mas já salvo é mantido' (Get-Ids $r) @('sumiu.app')
Check '... com o nome e os processos salvos' (@($r[0].nome) + @($r[0].processos)) @('Sumiu', 'sumiu')
$r = ConvertTo-GameOpenList @('X.Um', 'X.Dois', 'X.Tres', 'X.Quatro', 'X.Cinco', 'X.Seis', $STEAM) @() $script:startAppIds
Check 'mais de 6 corta no sexto' (Get-Ids $r) @('X.Um', 'X.Dois', 'X.Tres', 'X.Quatro', 'X.Cinco', 'X.Seis')
$r = ConvertTo-GameOpenList @($STEAM, $STEAM, 'x.um', 'X.UM') @() $script:startAppIds
Check 'repetido sai' (Get-Ids $r) @($STEAM, 'x.um')
$r = ConvertTo-GameOpenList @("X.Um`n", "X.`tDois", ('A' * 301), '', $null, 5) @() $script:startAppIds
Check 'id com \n, com tab, de 301 caracteres, vazio, nulo ou número sai' (@($r).Count) 0
$r = ConvertTo-GameOpenList @($STEAM) @() $script:startAppIds
Check 'lista de 1 item continua lista' (($r -is [array]) -and @($r).Count -eq 1) $true
$r = ConvertTo-GameOpenList @() @() $script:startAppIds
Check 'vazio devolve lista vazia' (($r -is [array]) -and @($r).Count -eq 0) $true
$script:readerCalls.Clear()
$saved = @([pscustomobject]@{ id = $STEAM; nome = 'Steam'; processos = @('steam') })
$null = ConvertTo-GameOpenList @($STEAM) $saved $script:startAppIds
Check 'id já salvo não relê o alvo' ($script:readerCalls.Count) 0
$saved = @([pscustomobject]@{ id = $FACEIT_AC; nome = 'FACEIT AC'; processos = @() })
$r = ConvertTo-GameOpenList @($FACEIT_AC) $saved $script:startAppIds
Check 'anti-cheat já salvo (config editada à mão) também sai' (@($r).Count) 0
$r = ConvertTo-GameOpenList @($STEAM) @() $script:startAppIds { param($i) @('Steam.EXE', 'bad/name', 'a', 'b', 'c', 'd', 'a') }
Check 'processos do leitor: minúsculas, sem .exe, válidos, sem repetir, até 4' ($r[0].processos) @('steam', 'a', 'b', 'c')
$long = @{ 'id.longo' = ('N' * 100) }
$r = ConvertTo-GameOpenList @('id.longo') @() $long { param($i) @() }
Check 'nome corta em 64' ($r[0].nome.Length) 64

Write-Host '--- Save-GameConfig ---'
# config já com campos desconhecidos e com outras seções
[IO.File]::WriteAllText($CONFIG_FILE, '{ "notch": { "x": 1 }, "modoJogo": { "fecharApps": ["opera"], "encerrarSegundoPlano": [], "desligarWSL": false, "avellTurbo": false, "pausarFpsComAnticheat": false, "campoNovo": { "a": [1, 2] }, "abrirApps": [ { "id": "' + $STEAM.Replace('\', '\\') + '", "nome": "Steam", "processos": ["steam"] } ] } }', (New-Object Text.UTF8Encoding $false))
Save-GameConfig (New-Msg @('opera', 'Code'))
$j = Get-Saved
Check 'sem openApps na mensagem: mantém a lista salva' (Get-Ids $j.abrirApps) @($STEAM)
Check '... e o item inteiro (nome e processos)' (@($j.abrirApps[0].nome) + @($j.abrirApps[0].processos)) @('Steam', 'steam')
Check 'fecharApps gravado' (@($j.fecharApps)) @('opera', 'Code')
Check 'encerrarSegundoPlano gravado' (@($j.encerrarSegundoPlano)) @('OneDrive')
Check 'desligarWSL, avellTurbo e pausarFps gravados' (@($j.desligarWSL, $j.avellTurbo, $j.pausarFpsComAnticheat)) @($true, $true, $true)
Check 'campo desconhecido não some' ((ConvertTo-Json $j.campoNovo -Compress)) '{"a":[1,2]}'
Check 'outra seção do arquivo não some' ((Read-NoteConfig).notch.x) 1

Save-GameConfig (New-Msg @() @($STEAM, $FACEIT, $FACEIT_AC, 'nao.existe'))
$j = Get-Saved
Check 'com openApps: só o que vale, na ordem' (Get-Ids $j.abrirApps) @($STEAM, $FACEIT)
Check 'FACEIT gravado com os dois processos' (@($j.abrirApps[1].processos)) @('faceit-launcher', 'faceit')
Check 'o campo desconhecido continua' ((ConvertTo-Json $j.campoNovo -Compress)) '{"a":[1,2]}'
$raw = Get-Content $CONFIG_FILE -Raw -Encoding UTF8
Check 'abrirApps de 1 item sai como lista no arquivo' ($raw -match '"abrirApps": \[\{') $true
Save-GameConfig (New-Msg @() @($STEAM))
Check 'lista de 1 item volta como lista' (@((Get-Saved).abrirApps).Count) 1
Check '... e no JSON do arquivo (colchete)' ((Get-Content $CONFIG_FILE -Raw -Encoding UTF8) -match '"abrirApps": \[') $true

Save-GameConfig (New-Msg @() @())
Check 'openApps vazio esvazia a lista' (@((Get-Saved).abrirApps).Count) 0
Check '... e grava [] no arquivo' ((Get-Content $CONFIG_FILE -Raw -Encoding UTF8) -match '"abrirApps": \[\]') $true
Save-GameConfig (New-Msg @())
Check 'sem openApps depois de esvaziar continua vazio' (@((Get-Saved).abrirApps).Count) 0

# config sem a seção (sistema novo) e sem o arquivo
Remove-Item $CONFIG_FILE -Force
Save-GameConfig (New-Msg @() @($STEAM))
Check 'sem config.json: cria com a lista' (Get-Ids (Get-Saved).abrirApps) @($STEAM)
Remove-Item $CONFIG_FILE -Force
Save-GameConfig (New-Msg @())
Check 'sem config.json e sem openApps: lista vazia' (@((Get-Saved).abrirApps).Count) 0

Write-Host '--- Send-GameConfig ---'
$null = New-Item -ItemType Directory -Force -Path $SCRIPTS
[IO.File]::WriteAllText((Join-Path $SCRIPTS 'modo-jogo.ps1'), '# falso')
Save-GameConfig (New-Msg @() @($STEAM, $FACEIT))
$script:startApps = @($script:startApps | Where-Object { $_.id -ne $FACEIT })   # a FACEIT "sumiu" do Iniciar
$script:startAppIds.Remove($FACEIT)
$script:sent.Clear()
Send-GameConfig
$m = $script:sent | Where-Object { $_.type -eq 'gameConfig' } | Select-Object -First 1
$json = ConvertTo-Json $m -Compress -Depth 5
$back = From-Json $json
Check 'openApps: ids na ordem' (@($back.openApps | ForEach-Object { $_.id })) @($STEAM, $FACEIT)
Check 'openApps: nomes' (@($back.openApps | ForEach-Object { $_.name })) @('Steam', 'FACEIT')
Check 'openApps: missing só no que sumiu' (@($back.openApps | ForEach-Object { $_.missing })) @($false, $true)
Check 'openBlocked: os anti-cheat do Iniciar' (@($back.openBlocked | Sort-Object)) (@($FACEIT_AC, $GCAC) | Sort-Object)
Check 'canOpenApps true com o script' ($back.canOpenApps) $true
Check 'campos antigos continuam (closeApps, hasAvell)' (@($back.hasAvell, @($back.closeApps).Count)) @($true, 0)

Save-GameConfig (New-Msg @() @($STEAM))
$script:sent.Clear(); Send-GameConfig
$json = ConvertTo-Json ($script:sent | Where-Object { $_.type -eq 'gameConfig' } | Select-Object -First 1) -Compress -Depth 5
Check 'openApps de 1 item é lista no JSON' ($json -match '"openApps":\[\{') $true
Save-GameConfig (New-Msg @() @())
$script:startApps = @(@{ id = 'X.Um'; name = 'Um' }); $script:startAppIds = @{ 'X.Um' = 'Um' }
$script:sent.Clear(); Send-GameConfig
$json = ConvertTo-Json ($script:sent | Where-Object { $_.type -eq 'gameConfig' } | Select-Object -First 1) -Compress -Depth 5
Check 'openApps vazio é [] (nunca {} nem null)' ($json -match '"openApps":\[\]') $true
Check 'openBlocked vazio é [] (nunca {} nem null)' ($json -match '"openBlocked":\[\]') $true
Remove-Item (Join-Path $SCRIPTS 'modo-jogo.ps1')
$script:sent.Clear(); Send-GameConfig
$json = ConvertTo-Json ($script:sent | Where-Object { $_.type -eq 'gameConfig' } | Select-Object -First 1) -Compress -Depth 5
Check 'canOpenApps false sem o script' ($json -match '"canOpenApps":false') $true

Remove-Item $TMP -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures) { Write-Host "`n$($script:failures) falha(s)." -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo." -ForegroundColor Green
