# Teste do selo "Novo" e da conta do usuário na aba Apps (apps.ps1): base só depois das releituras, lista pela metade não vira "Novo",
# app novo ganha selo, some em 7 dias e ao abrir, arquivo corrompido, foto e nome. Funções reais do host, relógio e Windows falsos:
# tudo numa pasta temporária, sem janela, sem notch e sem abrir app.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\apps-vistos.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-vistos-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $TMP
$script:failures = 0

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

# ----- o host simulado -----
$DATA = $TMP
$APPS_FILE = Join-Path $DATA 'apps.json'
$APPS_SEEN_FILE = Join-Path $DATA 'apps-vistos.json'
$APPS_NEW_DAYS = 7
$DAY = 86400000
$script:now = [long]1800000000000
$script:logs = @()
$script:sent = @()
$script:images = @()
function Write-NotchLog($msg) { $script:logs += $msg }
function Send-ToUi($obj) { $script:sent += $obj }
function Send-Image($key, [byte[]]$bytes) { $script:images += "$key/$($bytes.Length)" }
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'apps.ps1') @(
            'Get-AppsNowMs', 'Test-AppCanBeNew', 'Test-AppIsLink', 'Update-SeenApps', 'Test-AppIsNew', 'Read-SeenApps', 'Save-SeenApps', 'Get-SeenApps',
            'Sync-SeenApps', 'Clear-AppNew', 'Get-AppUser', 'Get-AppUserCard', 'Get-AppIconKey', 'Get-PinnedApps', 'Save-PinnedApps', 'Send-AppList', 'Invoke-AppsSettleTick'))) { . $b }
function Get-AppsNowMs { $script:now }   # relógio falso (por cima do real)

$PHOTO_FILE = Join-Path $TMP 'foto.jpg'
[IO.File]::WriteAllBytes($PHOTO_FILE, [byte[]](0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3, 4))
$script:APP_RUNNERS = @{ fullName = { param($sid) 'Maria Teste' }; photo = { param($sid) $PHOTO_FILE } }

$ids = 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', 'com.exemplo.um', 'com.exemplo.dois', 'com.exemplo.tres', 'com.exemplo.quatro'
function New-Apps([string[]]$list) { @($list | ForEach-Object { @{ id = $_; name = "Nome $_" } }) }
function Set-Apps([object[]]$list) { $script:startApps = @($list); $script:startAppIds = @{}; foreach ($a in $script:startApps) { $script:startAppIds[$a.id] = $a.name } }
# Como o notch acabando de abrir: nada em memória; o arquivo fica
function Reset-Host([switch]$KeepFile) {
    if (-not $KeepFile) { Remove-Item $APPS_SEEN_FILE -ErrorAction SilentlyContinue }
    $script:seenApps = $null; $script:seenLoaded = $false; $script:appsSettled = $false; $script:appsWatching = $false
    $script:appUser = $null; $script:imageCache = @{}; $script:iconSources = @{}; $script:sent = @(); $script:images = @(); $script:logs = @()
}
function Read-Disk { if (Test-Path $APPS_SEEN_FILE) { [IO.File]::ReadAllText($APPS_SEEN_FILE) | ConvertFrom-Json } }
function Disk-Ids { $d = Read-Disk; if ($d) { @($d.ids.PSObject.Properties.Name | Sort-Object) } }
function Disk-Value([string]$id) { (Read-Disk).ids.$id }
function New-Ids { @((@($script:sent)[-1]).apps | Where-Object { $_.isNew } | ForEach-Object { $_.id }) }

# tick das releituras com o Step-AppsSettle e o timer falsos
$script:stepResult = 40
$script:stepThrow = $false
function Step-AppsSettle { if ($script:stepThrow) { throw 'releitura quebrada' }; $script:stepResult }
$appsSettleTimer = New-Object psobject -Property @{ Interval = $null; Stopped = $false }
$appsSettleTimer | Add-Member -MemberType ScriptMethod -Name Stop -Value { $this.Stopped = $true }
function Start-AppsFolderWatch { }

# ---------- 1. Base só depois das releituras ----------
Reset-Host
Set-Apps (New-Apps $ids[0..1])   # lista pela metade, logo após o login
$script:stepResult = 40
Invoke-AppsSettleTick
Check 'releitura em andamento: não grava base' @((Test-Path $APPS_SEEN_FILE), $appsSettleTimer.Stopped) @($false, $false)
Check 'Sync antes do fim das releituras não faz nada' (Sync-SeenApps) $false
$script:appsWatching = $true; Send-AppList
Check 'aba aberta antes da base: nenhum "Novo"' (@(New-Ids).Count) 0
Set-Apps (New-Apps $ids)
$script:stepResult = 0
Invoke-AppsSettleTick
Check 'releituras acabaram: grava a base e para o timer' @((@(Disk-Ids).Count), $appsSettleTimer.Stopped) @(5, $true)
Check 'base: todos 0 (nenhum "Novo")' (@($ids | Where-Object { (Disk-Value $_) -eq 0 }).Count) 5
Send-AppList
Check 'lista completa depois da metade: nada vira "Novo"' (@(New-Ids).Count) 0
Check 'formato do arquivo' (Read-Disk).formato 1

# releitura que estoura: não conta como fim
Reset-Host
Set-Apps (New-Apps $ids)
$script:stepThrow = $true; $appsSettleTimer.Stopped = $false
Invoke-AppsSettleTick
$script:stepThrow = $false
Check 'releitura com erro: para o timer e não grava base' @($appsSettleTimer.Stopped, (Test-Path $APPS_SEEN_FILE), $script:appsSettled) @($true, $false, $false)

# lista vazia nunca vira base
Reset-Host; $script:appsSettled = $true; Set-Apps @()
Check 'lista vazia: não grava base' @((Sync-SeenApps), (Test-Path $APPS_SEEN_FILE)) @($false, $false)

# ---------- 2. App novo, link e desinstalador ----------
Reset-Host; $script:appsSettled = $true; Set-Apps (New-Apps $ids)
[void](Sync-SeenApps)
$extra = @(@{ id = 'com.novo.jogo'; name = 'Jogo Novo' }, @{ id = 'https://exemplo.org/ajuda'; name = 'Ajuda' },
    @{ id = 'com.x.remover'; name = 'Uninstall Jogo' }, @{ id = 'com.x.desfazer'; name = 'Desinstalar Coisa' })
Set-Apps ((New-Apps $ids) + $extra)
Check 'app novo: a base muda' (Sync-SeenApps) $true
Send-AppList
Check 'só o app de verdade ganha selo' (@(New-Ids)) 'com.novo.jogo'
Check 'link e desinstaladores guardados como 0' @((Disk-Value 'https://exemplo.org/ajuda'), (Disk-Value 'com.x.remover'), (Disk-Value 'com.x.desfazer')) @(0, 0, 0)
Check 'o novo guarda a hora da primeira vez' (Disk-Value 'com.novo.jogo') $script:now
Check 'nada novo: Sync não regrava' (Sync-SeenApps) $false

# sobrevive a reiniciar o notch
Reset-Host -KeepFile; $script:appsSettled = $true; Set-Apps ((New-Apps $ids) + $extra); Send-AppList
Check 'reabriu: o selo continua' (@(New-Ids)) 'com.novo.jogo'

# ---------- 3. Some em 7 dias ----------
$start = $script:now
$script:now = $start + 7 * $DAY - 1000; Send-AppList
Check 'quase 7 dias: ainda é novo' (@(New-Ids)) 'com.novo.jogo'
$script:now = $start + 7 * $DAY; Send-AppList
Check '7 dias: o selo some' (@(New-Ids).Count) 0
$script:now = $start

# ---------- 4. Abrir tira o selo ----------
Send-AppList
Clear-AppNew 'com.novo.jogo'
Send-AppList
Check 'abriu pelo notch: o selo some e fica 0' @((@(New-Ids).Count), (Disk-Value 'com.novo.jogo')) @(0, 0)
Set-Apps ((New-Apps $ids) + $extra + @(@{ id = 'com.tardio'; name = 'Tardio' }))
Clear-AppNew 'com.tardio'   # aberto antes de a base ver: não volta como novo
[void](Sync-SeenApps); Send-AppList
Check 'aberto antes do registro: não vira "Novo"' (@(New-Ids).Count) 0

# ---------- 5. Id nunca sai da base ----------
Set-Apps (New-Apps $ids[0..2]); [void](Sync-SeenApps)
Check 'app sumiu: o id fica guardado' (@(Disk-Ids) -contains 'com.novo.jogo') $true
Set-Apps ((New-Apps $ids[0..2]) + @(@{ id = 'com.novo.jogo'; name = 'Jogo Novo' })); [void](Sync-SeenApps); Send-AppList
Check 'voltou a instalar: não é "Novo" de novo' (@(New-Ids).Count) 0

# ---------- 6. Arquivo corrompido, formato errado, sem base ----------
foreach ($case in @(@('lixo', '{abc'), @('formato 2', '{"formato":2,"ids":{"a":0}}'), @('ids vazio', '{"formato":1,"ids":{}}'),
        @('ids não é objeto', '{"formato":1,"ids":5}'), @('valor que não é número', '{"formato":1,"ids":{"a":"x"}}'))) {
    Reset-Host
    [IO.File]::WriteAllText($APPS_SEEN_FILE, $case[1])
    Check "$($case[0]): lê como sem base" ($null -eq (Read-SeenApps)) $true
    $script:appsSettled = $true; Set-Apps (New-Apps $ids)
    [void](Sync-SeenApps); Send-AppList
    Check "$($case[0]): base nova, sem nenhum `"Novo`"" @((@(Disk-Ids).Count), (@(New-Ids).Count)) @(5, 0)
}
Reset-Host; Clear-AppNew 'com.exemplo.um'
Check 'sem base, abrir um app não cria uma pela metade' (Test-Path $APPS_SEEN_FILE) $false

# ---------- 7. Conta do usuário ----------
Reset-Host; Set-Apps (New-Apps $ids); Send-AppList
$msg = @($script:sent)[-1]
Check 'appList leva o nome e a chave da foto' @($msg.user.name, $msg.user.picture) @('Maria Teste', 'app:user')
Check 'a foto vai pela mensagem image, uma vez' @($script:images.Count, $script:images[0]) @(1, 'app:user/8')
Send-AppList
Check 'segunda lista: não manda a foto de novo' $script:images.Count 1
$script:imageCache = @{}; Send-AppList
Check 'interface recarregada (cache limpo): manda a foto de novo' $script:images.Count 2

Reset-Host; Set-Apps (New-Apps $ids)
$script:APP_RUNNERS = @{ fullName = { param($sid) '' }; photo = { param($sid) '' } }
Send-AppList
$msg = @($script:sent)[-1]
Check 'sem nome completo: usa o de login' ($msg.user.name) ([Environment]::UserName)
Check 'sem foto: picture é null no JSON, não {}' ((ConvertTo-Json $msg -Depth 6 -Compress) -match '"picture":null') $true

Reset-Host; Set-Apps (New-Apps $ids)
$script:APP_RUNNERS = @{ fullName = { param($sid) throw 'sem WMI' }; photo = { param($sid) Join-Path $TMP 'nao-existe.jpg' } }
Send-AppList
$msg = @($script:sent)[-1]
Check 'erro no nome e foto sumida: lista sai assim mesmo' @($msg.user.name, ($null -eq $msg.user.picture), $script:images.Count) @([Environment]::UserName, $true, 0)
Check 'isNew é booleano em todos os apps' (@($msg.apps | Where-Object { $_.isNew -is [bool] }).Count) 5

# leitura de verdade da conta (só leitura; nada é impresso)
$ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR 'apps.ps1'), [ref]$null, [ref]$null)
$real = $ast.Find({ param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$script:APP_RUNNERS' }, $true)
. ([scriptblock]::Create($real.Extent.Text))
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$realName = [string](& $script:APP_RUNNERS.fullName $sid)
$realPhoto = [string](& $script:APP_RUNNERS.photo $sid)
Check 'runner real do nome responde (vazio = conta sem nome completo)' ($realName -is [string]) $true
Check 'runner real da foto: caminho que existe, ou vazio (sem foto)' (-not $realPhoto -or [IO.File]::Exists($realPhoto)) $true

# ---------- 8. A foto nunca vai ao celular ----------
$PHONE_MIRROR_TYPES = @('image', 'appList')
$PHONE_MIRROR_MSG_MAX = 900000
$script:phoneMirrorCache = New-Object System.Collections.Specialized.OrderedDictionary
$script:phoneMirrorLive = $false
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'phone-mirror.ps1') @('Add-PhoneMirror'))) { . $b }
Add-PhoneMirror 'image' '{"type":"image","key":"app:user","data":"x"}' 'app:user'
Check 'espelho do celular recusa a imagem app:user' $script:phoneMirrorCache.Count 0
$mirrorText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'phone-mirror.ps1'))
$typesLine = [string]($mirrorText -split "`n" | Where-Object { $_.StartsWith('$PHONE_MIRROR_TYPES') } | Select-Object -First 1)
Check 'appList não é um tipo do espelho' @([bool]$typesLine, $typesLine.Contains("'appList'")) @($true, $false)

Remove-Item $TMP -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'Tudo certo' -ForegroundColor Green
exit 0
