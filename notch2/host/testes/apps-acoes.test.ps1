# Teste do menu do botão direito dos apps e da fila de ícones (apps.ps1, app-actions.cs): telas de desinstalar, ids e ações recusados,
# executores trocados por gravadores (nada é aberto, o pedido de administrador nunca acontece), ícones aos poucos, vigia dos atalhos numa
# pasta temporária e os alvos de Steam, Git Bash e Calculadora lidos de verdade (só leitura).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\apps-acoes.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-acoes-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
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
function New-FakeTimer {
    $t = New-Object psobject -Property @{ Starts = 0; Stops = 0; Running = $false }
    $t | Add-Member -MemberType ScriptMethod -Name Start -Value { $this.Starts++; $this.Running = $true }
    $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $this.Stops++; $this.Running = $false }
    $t
}

# ----- o host simulado -----
$DATA = $TMP
$APPS_SEEN_FILE = Join-Path $DATA 'apps-vistos.json'
$APPS_FILE = Join-Path $DATA 'apps.json'
$APPS_ACTIONS = 'admin', 'folder', 'uninstall'
$APP_ICONS_PER_TURN = 2
$APPS_MAX_PINNED = 24
$script:logs = @(); $script:sent = @(); $script:calls = New-Object System.Collections.Generic.List[string]
function Write-NotchLog($msg) { $script:logs += $msg }
function Send-ToUi($obj) { $script:sent += $obj }
function Set-KeyboardMode($on) { $script:calls.Add('keyboard-off') }
function Send-AppList { $script:calls.Add('Send-AppList') }
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'apps.ps1') @(
            'Test-AppIsLink', 'Get-AppFile', 'Get-AppUninstallUri', 'Send-AppInfo', 'Invoke-AppMenuAction', 'Invoke-AppsAction', 'Read-SeenApps', 'Save-SeenApps', 'Get-SeenApps', 'Clear-AppNew',
            'Get-PinnedApps', 'Save-PinnedApps', 'Move-PinnedApp', 'Get-AppIconKey', 'Send-AppIcons', 'Step-AppIconQueue', 'Add-AppAdminTask', 'Complete-AppAdminTasks',
            'Request-AppsReload', 'Start-AppsFolderWatch', 'Stop-AppsExtras'))) { . $b }

# um .exe, um .msc e um atalho falsos numa pasta temporária (nada disso é aberto)
$EXE = Join-Path $TMP 'Programa.exe'; $MSC = Join-Path $TMP 'console.msc'; $TXT = Join-Path $TMP 'leia.txt'
foreach ($f in $EXE, $MSC, $TXT) { [IO.File]::WriteAllText($f, 'x') }
$script:targets = @{
    'app.exe'  = @($EXE, '--abrir'); 'app.msc' = @($MSC, ''); 'app.txt' = @($TXT, ''); 'app.sumido' = @((Join-Path $TMP 'nao.exe'), '')
    'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' = @('', ''); 'https://exemplo.org/x' = @('https://exemplo.org/x', '')
}
$script:startAppIds = @{}; foreach ($id in $script:targets.Keys) { $script:startAppIds[$id] = "Nome $id" }
$script:APP_RUNNERS = @{
    launch    = { param($id) $script:calls.Add("launch:$id") }
    target    = { param($id) $script:targets[$id] }
    admin     = { param($id) $script:calls.Add("admin:$id") }
    folder    = { param($path) $script:calls.Add("folder:$path") }
    uninstall = { param($uri) $script:calls.Add("uninstall:$uri") }
}
function Reset-Calls { $script:calls.Clear(); $script:sent = @(); $script:logs = @() }
function Act([string]$id, [string]$action) { Reset-Calls; Invoke-AppsAction ([pscustomobject]@{ type = 'appAction'; id = $id; action = $action }); $script:calls -join '+' }
function Info([string]$id) { Reset-Calls; Invoke-AppsAction ([pscustomobject]@{ type = 'appInfo'; id = $id }); $m = @($script:sent)[-1]; "$($m.type) $($m.id) $($m.admin) $($m.folder) $($m.uninstall)" }

# ---------- 1. Tela de desinstalar ----------
Check 'Store: abre a tela do app (PFN antes do !)' (Get-AppUninstallUri 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App') 'ms-settings:appsfeatures-app?Microsoft.WindowsCalculator_8wekyb3d8bbwe'
Check 'app comum: a lista de apps' (Get-AppUninstallUri 'com.electron.notion') 'ms-settings:appsfeatures'
Check 'caminho com pasta conhecida: lista' (Get-AppUninstallUri '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\Steam\steam.exe') 'ms-settings:appsfeatures'
foreach ($bad in 'x&calc!App', 'Nome_ABCDEFGHJKLMN!App', 'Nome_8wekyb3d8bbw!App', 'Nome_8wekyb3d8bbwee!App', "Nome_8wekyb3d8bbwe`n!App", 'Nome_8wekyb3d8bbwe', 'a b_8wekyb3d8bbwe!App') {
    Check "PFN fora do formato vira a lista: $($bad -replace '\s', ' ')" (Get-AppUninstallUri $bad) 'ms-settings:appsfeatures'
}

# ---------- 2. appInfo: só booleanos, nunca o caminho ----------
Check '.exe: administrador, local e desinstalar' (Info 'app.exe') 'appInfo app.exe True True True'
Check '.msc: administrador' (Info 'app.msc') 'appInfo app.msc True True True'
Check 'arquivo comum: sem administrador' (Info 'app.txt') 'appInfo app.txt False True True'
Check 'programa sumido: sem administrador nem local' (Info 'app.sumido') 'appInfo app.sumido False False True'
Check 'Store: só desinstalar' (Info 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App') 'appInfo Microsoft.WindowsCalculator_8wekyb3d8bbwe!App False False True'
Check 'link: nada' (Info 'https://exemplo.org/x') 'appInfo https://exemplo.org/x False False False'
Check 'id fora da lista: nada' (Info 'nao.existe') 'appInfo nao.existe False False False'
$null = Info 'app.exe'
Check 'a resposta não leva caminho nem argumentos' ((ConvertTo-Json @($script:sent)[-1] -Compress) -match 'Programa|abrir|notch-acoes') $false

# ---------- 3. appAction ----------
Check '.exe como administrador: solta o teclado antes' (Act 'app.exe' 'admin') 'keyboard-off+admin:app.exe'
Check '.msc como administrador' (Act 'app.msc' 'admin') 'keyboard-off+admin:app.msc'
Check 'administrador em arquivo comum: recusado' (Act 'app.txt' 'admin') ''
Check 'administrador em app da Store: recusado' (Act 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' 'admin') ''
Check 'local do arquivo' (Act 'app.exe' 'folder') "keyboard-off+folder:$EXE"
Check 'local de programa sumido: recusado' (Act 'app.sumido' 'folder') ''
Check 'desinstalar Store: só abre a tela' (Act 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' 'uninstall') 'keyboard-off+uninstall:ms-settings:appsfeatures-app?Microsoft.WindowsCalculator_8wekyb3d8bbwe'
Check 'desinstalar comum: a lista' (Act 'app.exe' 'uninstall') 'keyboard-off+uninstall:ms-settings:appsfeatures'
Check 'desinstalar link: recusado' (Act 'https://exemplo.org/x' 'uninstall') ''
Check 'id fora da lista: recusado' (Act 'nao.existe' 'folder') ''
Check 'id fora da lista fica no log' ((@($script:logs) -join ' ') -like '*fora da lista*') $true
Check 'ação desconhecida: recusada' (Act 'app.exe' 'delete') ''
Check 'ação com maiúsculas: recusada' (Act 'app.exe' 'Folder') ''
Check 'ação vazia: recusada' (Act 'app.exe' '') ''
Check 'runner que estoura: só vai para o log' (& { $old = $script:APP_RUNNERS.folder; $script:APP_RUNNERS.folder = { throw 'nao deu' }; $r = Act 'app.exe' 'folder'; $script:APP_RUNNERS.folder = $old; "$r/$((@($script:logs) -join ' ') -like '*nao deu*')" }) 'keyboard-off/True'

# ---------- 4. appLaunch tira o "Novo"; appPinMove da interface ----------
[IO.File]::WriteAllText($APPS_SEEN_FILE, '{"formato":1,"ids":{"app.exe":1800000000000,"app.msc":0}}')
$script:seenLoaded = $false; Reset-Calls
Invoke-AppsAction ([pscustomobject]@{ type = 'appLaunch'; id = 'app.exe' })
Check 'appLaunch: abre pelo executor' ($script:calls -join '+') 'keyboard-off+launch:app.exe'
Check 'appLaunch: o selo "Novo" sai' ((Read-SeenApps)['app.exe']) 0
Reset-Calls; Invoke-AppsAction ([pscustomobject]@{ type = 'appLaunch'; id = 'nao.existe' })
Check 'appLaunch fora da lista: não abre' ($script:calls -join '+') ''
Save-PinnedApps @([pscustomobject]@{ id = 'a'; name = 'A' }, [pscustomobject]@{ id = 'b'; name = 'B' }, [pscustomobject]@{ id = 'c'; name = 'C' })
Reset-Calls; Invoke-AppsAction ([pscustomobject]@{ type = 'appPinMove'; id = 'c'; before = 'a' })
Check 'appPinMove "para o começo": grava e devolve a lista' @((@(Get-PinnedApps | ForEach-Object { $_.id }) -join ','), ($script:calls -join '+')) @('c,a,b', 'Send-AppList')

# ---------- 5. Roteamento, módulo e celular ----------
$notch = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1'))
$line = [regex]::Match($notch, "\{ \`$_ -in [^}]*'appIcons'[^}]*\} \{ Invoke-AppsAction \`$msg \}").Value
Check 'notch2.ps1 manda appPinMove, appInfo e appAction para o apps.ps1' @('appPinMove', 'appInfo', 'appAction' | ForEach-Object { $line.Contains("'$_'") }) @($true, $true, $true)
Check 'notch2.ps1 solta tudo ao fechar' ($notch.Contains('Stop-AppsExtras')) $true
. (Join-Path $HOST_DIR 'modules.ps1')
Check 'módulo Apps desligado ignora as mensagens do menu' @('appInfo', 'appAction', 'appPinMove' | ForEach-Object { $MODULE_MESSAGES[$_] }) @('apps', 'apps', 'apps')
Check 'appIcons continua de fora (o dock usa)' ($MODULE_MESSAGES.ContainsKey('appIcons')) $false
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'phone-mirror.ps1') @('ConvertTo-PhoneUiMessage'))) { . $b }
foreach ($type in 'appInfo', 'appAction', 'appPinMove') {
    $r = ConvertTo-PhoneUiMessage ([pscustomobject]@{ type = $type; id = 'app.exe'; action = 'admin' })
    Check "o celular não consegue mandar $type" @(($null -eq $r), $script:phoneUiWhy) @($true, 'tipo')
}
$device = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'device.ps1'))
Check 'launch account abre "Sua conta"' ($device -match "(?m)^\s+account\s+= 'ms-settings:yourinfo'") $true

# ---------- 6. Fila de ícones: no máximo 2 por volta, para quando esvazia ----------
$iconTimer = New-FakeTimer
$script:iconQueue = New-Object System.Collections.Generic.Queue[string]; $script:iconQueued = @{}; $script:iconSources = @{}; $script:imageCache = @{}
$script:iconsSent = New-Object System.Collections.Generic.List[string]
function Send-AppIcon([string]$key) { $script:iconsSent.Add($key); $script:imageCache[$key] = $true }
$keys = @(1..5 | ForEach-Object { Get-AppIconKey "shell:AppsFolder\a$_" })
Send-AppIcons ($keys + $keys[0] + 'app:user' + 'app:desconhecida')
Check 'pede: entra na fila sem repetir, sem a foto nem chave desconhecida, e nada é codificado na hora' @($script:iconQueue.Count, $script:iconsSent.Count, $iconTimer.Running) @(5, 0, $true)
Send-AppIcons $keys
Check 'pedido repetido não duplica a fila' $script:iconQueue.Count 5
Step-AppIconQueue
Check '1ª volta: 2 ícones' @($script:iconsSent.Count, $script:iconQueue.Count, $iconTimer.Running) @(2, 3, $true)
Step-AppIconQueue
Check '2ª volta: mais 2' @($script:iconsSent.Count, $script:iconQueue.Count, $iconTimer.Running) @(4, 1, $true)
Step-AppIconQueue
Check '3ª volta: o último e o timer para' @($script:iconsSent.Count, $script:iconQueue.Count, $iconTimer.Running) @(5, 0, $false)
Check 'cada um uma vez, na ordem pedida' ($script:iconsSent -join ',') ($keys -join ',')
Send-AppIcons $keys
Check 'já mandados não voltam à fila (timer parado)' @($script:iconQueue.Count, $iconTimer.Running) @(0, $false)
$script:iconsSent.Clear(); $script:imageCache = @{}
Send-AppIcons $keys[0..2]; $script:imageCache[$keys[1]] = $true
Step-AppIconQueue
Check 'o que já chegou por outro caminho é pulado sem gastar a vez' ($script:iconsSent -join ',') (($keys[0], $keys[2]) -join ',')

# ---------- 7. Administrador: só confere o resultado (a tarefa é falsa) ----------
$adminTimer = New-FakeTimer
$script:adminTasks = New-Object System.Collections.Generic.List[object]
function New-Task($done, $result, $faulted) { New-Object psobject -Property @{ IsCompleted = $done; Result = $result; IsFaulted = $faulted; Exception = (New-Object psobject -Property @{ InnerException = (New-Object Exception 'quebrou') }) } }
$pending = New-Task $false 0 $false
Reset-Calls
Add-AppAdminTask (New-Task $true 0 $false); Add-AppAdminTask (New-Task $true 1223 $false); Add-AppAdminTask (New-Task $true 5 $false); Add-AppAdminTask (New-Task $true 0 $true); Add-AppAdminTask $pending
Complete-AppAdminTasks
Check 'terminadas saem; a pendente fica e o timer continua' @($script:adminTasks.Count, $adminTimer.Running) @(1, $true)
Check 'só erro de verdade vai ao log (cancelar não é erro)' @($script:logs.Count, ((@($script:logs) -join ' ') -like '*erro 5*'), ((@($script:logs) -join ' ') -like '*quebrou*')) @(2, $true, $true)
$pending.IsCompleted = $true; Complete-AppAdminTasks
Check 'acabou tudo: o timer para' @($script:adminTasks.Count, $adminTimer.Running) @(0, $false)

# ---------- 8. Vigia das pastas de atalhos ----------
Add-Type -AssemblyName WindowsBase
Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'watchers.cs')))
$dir = Join-Path $TMP 'Programs'; $null = New-Item -ItemType Directory -Path $dir
$APPS_WATCH_DIRS = @($dir, (Join-Path $TMP 'nao-existe'), '')
$win = New-Object psobject -Property @{ Dispatcher = [Windows.Threading.Dispatcher]::CurrentDispatcher }
$script:appsFolderWatches = @()
$appsReloadTimer = New-FakeTimer
$script:appsWatching = $false; $script:startAppsAt = Get-Date
Start-AppsFolderWatch; Start-AppsFolderWatch
Check 'uma vigia por pasta que existe, uma vez só' $script:appsFolderWatches.Count 1
function Wait-Dispatcher([int]$ms = 2000) {
    $frame = New-Object Windows.Threading.DispatcherFrame
    $until = (Get-Date).AddMilliseconds($ms)
    $t = New-Object Windows.Threading.DispatcherTimer; $t.Interval = [TimeSpan]::FromMilliseconds(50)
    $t.Add_Tick({ if ($script:startAppsAt -eq [datetime]::MinValue -or (Get-Date) -gt $until) { $t.Stop(); $frame.Continue = $false } }.GetNewClosure())
    $t.Start(); [Windows.Threading.Dispatcher]::PushFrame($frame)
}
$sub = Join-Path $dir 'Jogo'; $null = New-Item -ItemType Directory -Path $sub
Start-Sleep -Milliseconds 100
[IO.File]::WriteAllText((Join-Path $sub 'Jogo.lnk'), 'x')
Wait-Dispatcher
Check 'atalho novo numa subpasta: a lista guardada deixa de valer' ($script:startAppsAt -eq [datetime]::MinValue) $true
Check 'aba fechada: não agenda releitura' $appsReloadTimer.Starts 0
$script:appsWatching = $true; $script:startAppsAt = Get-Date
Request-AppsReload
Check 'aba aberta: agenda a releitura' @(($script:startAppsAt -eq [datetime]::MinValue), $appsReloadTimer.Running) @($true, $true)
$iconTimer = New-FakeTimer; $adminTimer = New-FakeTimer
Send-AppIcons @(Get-AppIconKey 'shell:AppsFolder\fechando')
Stop-AppsExtras
Check 'fechar o notch: vigias, fila e timers parados' @($script:appsFolderWatches.Count, $script:iconQueue.Count, $appsReloadTimer.Running, $iconTimer.Running, $adminTimer.Running) @(0, 0, $false, $false, $false)

# ---------- 9. Alvos de verdade (só leitura; nada é aberto) ----------
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'app-actions.cs')))
$start = @(Get-StartApps)
function Find-Target([string]$name) { $a = $start | Where-Object { $_.Name -eq $name } | Select-Object -First 1; if ($a) { [Notch2.AppActions]::Target($a.AppID) } }
$t = Find-Target 'Steam'
if ($t) { Check 'Steam: o .exe com o nome certo' @([IO.Path]::GetFileName($t[0]), [IO.File]::Exists($t[0])) @('steam.exe', $true) } else { Write-Host 'pulado  Steam não está no Menu Iniciar' }
$t = Find-Target 'Git Bash'
if ($t) { Check 'Git Bash: o .exe com as maiúsculas e os argumentos do atalho' @(($t[0] -cmatch '\\Git\\git-bash\.exe$'), [IO.File]::Exists($t[0]), $t[1]) @($true, $true, '--cd-to-home') } else { Write-Host 'pulado  Git Bash não está no Menu Iniciar' }
$calc = $start | Where-Object { $_.AppID -like 'Microsoft.WindowsCalculator_*!App' } | Select-Object -First 1
if ($calc) { $t = [Notch2.AppActions]::Target($calc.AppID); Check 'Calculadora (Store): sem programa nem argumentos' @($t.Count, $t[0], $t[1]) @(2, '', '') } else { Write-Host 'pulado  Calculadora não está no Menu Iniciar' }
$t = [Notch2.AppActions]::Target('id.que.nao.existe.no.iniciar')
Check 'id inexistente: vazio, sem erro' @($t.Count, $t[0], $t[1]) @(2, '', '')

Remove-Item $TMP -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'Tudo certo' -ForegroundColor Green
exit 0
