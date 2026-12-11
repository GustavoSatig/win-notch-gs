# Teste de reordenar os fixados do dock arrastando: Move-PinnedApp (pura), a gravação no apps.json (appPinMove) e o Move-DockPin
# (chaves do dock -> ids do apps.json, só fixados da última lista). Funções reais do host; o Windows simulado: nada de janela,
# notch nem apps.json real (tudo numa pasta temporária).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\fixados.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-fixados-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $TMP
$script:failures = 0
$script:calls = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Import-HostFunctions([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $texts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text })
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}

# ----- o Windows simulado: pasta de dados temporária e as chamadas que o dock e a aba Apps fariam -----
$DATA = $TMP
$APPS_FILE = Join-Path $DATA 'apps.json'
$script:startAppIds = @{}
function Write-NotchLog($msg) { $script:calls.Add("log:$msg") }
function Send-AppList { $script:calls.Add('Send-AppList') }
function Update-Dock { param([switch]$Force) $script:calls.Add('Update-Dock') }
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'apps.ps1') @('Get-PinnedApps', 'Save-PinnedApps', 'Move-PinnedApp', 'Invoke-AppsAction'))) { . $b }
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'dock.ps1') @('Find-DockApp', 'Move-DockPin'))) { . $b }

function Ids($list) { @($list | ForEach-Object { [string]$_.id }) -join ',' }
function New-Pins([string[]]$ids) { @($ids | ForEach-Object { [pscustomobject]@{ id = $_; name = "App $_" } }) }
$ABCD = New-Pins @('a', 'b', 'c', 'd')

# ---------- 1. Move-PinnedApp (pura) ----------
Check 'meio para antes de outro: a antes de c' (Ids (Move-PinnedApp $ABCD 'a' 'c')) 'b,a,c,d'
Check 'de trás para a frente: d antes de b' (Ids (Move-PinnedApp $ABCD 'd' 'b')) 'a,d,b,c'
Check 'para o começo: c antes de a' (Ids (Move-PinnedApp $ABCD 'c' 'a')) 'c,a,b,d'
Check 'para o fim (destino vazio): a vai para o fim' (Ids (Move-PinnedApp $ABCD 'a' '')) 'b,c,d,a'
Check 'para o fim (destino vazio): b vai para o fim' (Ids (Move-PinnedApp $ABCD 'b' '')) 'a,c,d,b'
Check 'já estava no fim: nada muda ($null)' ($null -eq (Move-PinnedApp $ABCD 'd' '')) $true
Check 'já estava antes do destino (b antes de c): nada muda' ($null -eq (Move-PinnedApp $ABCD 'b' 'c')) $true
Check 'antes de si mesmo: nada muda' ($null -eq (Move-PinnedApp $ABCD 'b' 'b')) $true
Check 'id que não está nos fixados: nada muda' ($null -eq (Move-PinnedApp $ABCD 'zzz' 'a')) $true
Check 'destino que não está nos fixados: nada muda' ($null -eq (Move-PinnedApp $ABCD 'a' 'zzz')) $true
Check 'id vazio: nada muda' ($null -eq (Move-PinnedApp $ABCD '' 'a')) $true
Check 'lista vazia: nada muda' ($null -eq (Move-PinnedApp @() 'a' 'b')) $true
Check 'um fixado só: nada muda' ($null -eq (Move-PinnedApp (New-Pins @('a')) 'a' '')) $true
Check 'dois fixados: o de trás vai para a frente' (Ids (Move-PinnedApp (New-Pins @('a', 'b')) 'b' 'a')) 'b,a'
Check 'maiúsculas contam (ids são exatos)' ($null -eq (Move-PinnedApp $ABCD 'A' 'c')) $true
Check 'a lista original não é alterada' ((Ids $ABCD) + '|' + (Ids (Move-PinnedApp $ABCD 'a' ''))) 'a,b,c,d|b,c,d,a'
$r = Move-PinnedApp $ABCD 'a' 'c'
Check 'nunca cria nem tira fixado (nomes seguem o id)' (@($r | ForEach-Object { "$($_.id)=$($_.name)" }) -join ',') 'b=App b,a=App a,c=App c,d=App d'
$FULL = New-Pins @(1..24 | ForEach-Object { "app$_" })
$r = Move-PinnedApp $FULL 'app24' 'app1'
Check 'lista cheia (24): o último vai para a frente e continuam 24' @($r.Count, $r[0].id, $r[1].id, $r[23].id) @(24, 'app24', 'app1', 'app23')
$r = Move-PinnedApp $FULL 'app1' ''
Check 'lista cheia (24): o primeiro vai para o fim e continuam 24' @($r.Count, $r[0].id, $r[23].id) @(24, 'app2', 'app1')
$r = Move-PinnedApp $FULL 'app12' 'app14'
Check 'lista cheia (24): meio, uma casa à frente' @($r.Count, $r[11].id, $r[12].id, $r[13].id) @(24, 'app13', 'app12', 'app14')

# ---------- 2. Gravação: appPinMove no apps.json ----------
function Read-Disk { Ids (Get-PinnedApps) }
Save-PinnedApps $ABCD
Check 'grava e relê o apps.json (ids e nomes)' @((Read-Disk), (@(Get-PinnedApps)[1].name)) @('a,b,c,d', 'App b')
$script:calls.Clear()
Invoke-AppsAction ([pscustomobject]@{ type = 'appPinMove'; id = 'd'; before = 'a' })
Check 'appPinMove: grava a ordem nova e manda appList' @((Read-Disk), ($script:calls -join '+')) @('d,a,b,c', 'Send-AppList')
Invoke-AppsAction ([pscustomobject]@{ type = 'appPinMove'; id = 'd'; before = '' })
Check 'appPinMove para o fim (before vazio)' (Read-Disk) 'a,b,c,d'
Invoke-AppsAction ([pscustomobject]@{ type = 'appPinMove'; id = 'd'; before = $null })
Check 'appPinMove com before nulo (fim): continua igual' (Read-Disk) 'a,b,c,d'
$stamp = (Get-Item $APPS_FILE).LastWriteTimeUtc.Ticks
Start-Sleep -Milliseconds 40
Invoke-AppsAction ([pscustomobject]@{ type = 'appPinMove'; id = 'zzz'; before = 'a' })
Check 'appPinMove com id desconhecido: apps.json intacto (nem regravou)' @((Read-Disk), ((Get-Item $APPS_FILE).LastWriteTimeUtc.Ticks -eq $stamp)) @('a,b,c,d', $true)
Invoke-AppsAction ([pscustomobject]@{ type = 'appPinMove'; id = 'a'; before = 'zzz' })
Check 'appPinMove com destino desconhecido: apps.json intacto' (Read-Disk) 'a,b,c,d'
Check 'appPinMove manda appList mesmo sem mudar (a interface volta ao estado do host)' (@($script:calls | Where-Object { $_ -eq 'Send-AppList' }).Count) 5
[IO.File]::WriteAllText($APPS_FILE, '[{"id":"a","name":"A"}', (New-Object Text.UTF8Encoding $false))
Invoke-AppsAction ([pscustomobject]@{ type = 'appPinMove'; id = 'a'; before = '' })
Check 'apps.json quebrado: não grava lixo por cima' ((Get-Content $APPS_FILE -Raw) -like '*"id":"a","name":"A"}*' -and (@(Get-PinnedApps).Count -eq 0)) $true
Save-PinnedApps $ABCD

# ---------- 3. Move-DockPin: chaves do dock -> ids do apps.json ----------
$script:dockApps = @(
    @{ key = 'exe:c:\a.exe'; name = 'A'; pinned = $true; pinId = 'a'; windows = @() },
    @{ key = 'aumid:B!App'; name = 'B'; pinned = $true; pinId = 'b'; windows = @(@{ id = '1' }) },
    @{ key = 'exe:c:\c.exe'; name = 'C'; pinned = $true; pinId = 'c'; windows = @() },
    @{ key = 'exe:c:\d.exe'; name = 'D'; pinned = $true; pinId = 'd'; windows = @() },
    @{ key = 'exe:c:\aberto.exe'; name = 'Aberto'; pinned = $false; pinId = $null; windows = @(@{ id = '2' }) }
)
function Run-Move([string]$key, $before) {
    $script:calls.Clear()
    Move-DockPin $key $before
    ($script:calls -join '+')
}
Check 'dock: arrasta C para antes de A: grava, manda appList e a lista do dock' @((Run-Move 'exe:c:\c.exe' 'exe:c:\a.exe'), (Read-Disk)) @('Send-AppList+Update-Dock', 'c,a,b,d')
Check 'dock: arrasta A para o fim (before nulo)' @((Run-Move 'exe:c:\a.exe' $null), (Read-Disk)) @('Send-AppList+Update-Dock', 'c,b,d,a')
Check 'dock: arrasta D para o fim (before vazio)' @((Run-Move 'exe:c:\d.exe' ''), (Read-Disk)) @('Send-AppList+Update-Dock', 'c,b,a,d')
Save-PinnedApps $ABCD
Check 'dock: chave que não está na lista: nada acontece' @((Run-Move 'exe:c:\fantasma.exe' 'exe:c:\a.exe'), (Read-Disk)) @('', 'a,b,c,d')
Check 'dock: destino que não está na lista: nada acontece' @((Run-Move 'exe:c:\a.exe' 'exe:c:\fantasma.exe'), (Read-Disk)) @('', 'a,b,c,d')
Check 'dock: app aberto não fixado não arrasta' @((Run-Move 'exe:c:\aberto.exe' 'exe:c:\a.exe'), (Read-Disk)) @('', 'a,b,c,d')
Check 'dock: não fixado também não serve de destino' @((Run-Move 'exe:c:\a.exe' 'exe:c:\aberto.exe'), (Read-Disk)) @('', 'a,b,c,d')
Check 'dock: antes de si mesmo: grava nada, mas manda o appList e a lista' @((Run-Move 'exe:c:\a.exe' 'exe:c:\a.exe'), (Read-Disk)) @('Send-AppList+Update-Dock', 'a,b,c,d')

Remove-Item $TMP -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures) { Write-Host "`n$script:failures falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo." -ForegroundColor Green
