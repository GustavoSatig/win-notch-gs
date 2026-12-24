# Teste dos botões e atalhos da barra (T2): teclas dos atalhos do Windows (Win+X, Win+P, Win+K, Win+Tab...), a lista que o host aceita
# igual à da interface, o gancho da tecla Win deixando passar as teclas injetadas, os alvos novos de "launch", o indicador de teclado
# no status do dock e o reenvio do status depois de volume e layout. Funções reais do host; nenhuma tecla é injetada de verdade,
# nenhuma janela, timer ou config.json real. Tudo em memória.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\barra.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$UI_DIR = Join-Path (Split-Path $HOST_DIR -Parent) 'ui'
$script:failures = 0
$script:calls = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]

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
function New-FakeTimer([string]$name) {
    $t = New-Object psobject -Property @{ Name = $name }
    $t | Add-Member -MemberType ScriptMethod -Name Start -Value { $script:calls.Add("$($this.Name).Start") }
    $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $script:calls.Add("$($this.Name).Stop") }
    $t
}
function Take-Calls { $c = $script:calls.ToArray(); $script:calls.Clear(); $c }

# ----- tipos reais (C# 5, depois do que o host carrega antes) -----
Add-Type -AssemblyName WindowsBase
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'native.cs')))
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'taskbar.cs')))
Add-Type -ReferencedAssemblies WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'winkey.cs')))

# ---------- 1. Teclas de cada atalho (ShortcutKeys é pura) ----------
$WIN_KEYS = [ordered]@{
    start = '0,0'; notifications = '78,0'; quick = '65,0'; tray = '66,13'; desktop = '68,0'; search = '83,0'; taskview = '9,0'
    powerMenu = '88,0'   # Win+X
    project   = '80,0'   # Win+P
    cast      = '75,0'   # Win+K
}
foreach ($k in $WIN_KEYS.Keys) { Check "ShortcutKeys $k" ([Notch2.Taskbar.Bars]::ShortcutKeys($k)) ($WIN_KEYS[$k] -split ',') }
foreach ($bad in 'format', 'Start', 'POWERMENU', '', 'x') { Check "ShortcutKeys '$bad' não existe" ([Notch2.Taskbar.Bars]::ShortcutKeys($bad) -eq $null) $true }

# ---------- 2. A lista do host, a do C# e a da interface são a mesma ----------
$ps1Text = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'taskbar.ps1'))
$m = [regex]::Match($ps1Text, '\$TASKBAR_SHORTCUTS\s*=\s*([^\r\n]+)')
$hostList = @([regex]::Matches($m.Groups[1].Value, "'([^']+)'") | ForEach-Object { $_.Groups[1].Value })
$tsText = [IO.File]::ReadAllText((Join-Path $UI_DIR 'src\lib\taskbar.ts'))
$mt = [regex]::Match($tsText, 'TASKBAR_KEYS\s*=\s*\[([^\]]+)\]')
$uiList = @([regex]::Matches($mt.Groups[1].Value, "'([^']+)'") | ForEach-Object { $_.Groups[1].Value })
Check 'lista do host = lista da interface (ordem e tudo)' $hostList $uiList
Check 'lista do host tem as 10 chaves' $hostList.Count 10
Check 'toda chave do host tem teclas no C#' (@($hostList | Where-Object { $null -eq [Notch2.Taskbar.Bars]::ShortcutKeys($_) }).Count) 0
Check 'toda chave testada aqui está na lista do host' (@($WIN_KEYS.Keys | Where-Object { $hostList -notcontains $_ }).Count) 0

# ---------- 3. Chave fora da lista é ignorada antes de qualquer tecla ----------
foreach ($fn in (Import-HostFunctions (Join-Path $HOST_DIR 'taskbar.ps1') @('Invoke-TaskbarShortcut'))) { . $fn }
$TASKBAR_SHORTCUTS = $hostList
function Set-KeyboardMode { param($on, [switch]$NoRestore) $script:calls.Add("Set-KeyboardMode $on") }
function Write-NotchLog($msg) { $script:calls.Add("log:$msg") }
[void](Take-Calls)
Invoke-TaskbarShortcut 'format'
Invoke-TaskbarShortcut 'format c:'
Invoke-TaskbarShortcut ''
Check 'atalho fora da lista não faz nada (nem tira o foco do teclado)' (Take-Calls) @()

# ---------- 4. Gancho da tecla Win: as teclas que o notch injeta (Win+X, Win+P, Win+K, Win+Tab) passam ----------
function New-Decider {
    $d = New-Object Notch2.WinKey.Decider
    $d.MapWin = $true; $d.MapS = $true; $d.MapN = $true; $d.MapA = $true; $d.MapB = $true   # captura ligada (tudo mapeado)
    $d
}
# Cada atalho vira keybd_event: Win desce, tecla desce e sobe, Win sobe; todos com a marca de injetado (flags & 0x10)
foreach ($k in 'powerMenu', 'project', 'cast', 'taskview', 'desktop') {
    $keys = [Notch2.Taskbar.Bars]::ShortcutKeys($k)
    $d = New-Decider
    [uint32]$t = 1000
    $seq = @(@(0x5B, $false), @($keys[0], $false), @($keys[0], $true), @(0x5B, $true))
    $moves = @()
    foreach ($e in $seq) {
        $t += 10
        $r = $d.OnKey([int]$e[0], [bool]$e[1], $true, 0, $t, $false, $false, $false, $false)
        $moves += "$($r.Swallow)/$($r.Action)/$(if ($null -ne $r.Inject) { 'inj' } else { '-' })"
    }
    Check "gancho deixa passar o atalho injetado $k (nada engolido, nenhuma ação, nada injetado)" ($moves -join ' ') ((1..4 | ForEach-Object { 'False/0/-' }) -join ' ')
    Check "gancho: depois do atalho injetado $k a Win não ficou 'apertada'" $d.WinDown $false
}
# A mesma sequência vinda do teclado de verdade (não injetada): Win+X também passa (X não é mapeada) e não vira ação do notch
$d = New-Decider
[uint32]$t = 5000
$moves = @()
foreach ($e in @(@(0x5B, $false), @(0x58, $false), @(0x58, $true), @(0x5B, $true))) {
    $t += 10
    $r = $d.OnKey([int]$e[0], [bool]$e[1], $false, 0, $t, $false, $false, $false, $false)
    $moves += "$($r.Swallow)/$($r.Action)"
}
Check 'Win+X do teclado físico passa para o Windows (o notch só mapeia S, N, A e B)' ($moves -join ' ') 'False/0 False/0 False/0 False/0'

# ---------- 5. Telas de Configurações: $LAUNCH ----------
$devText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'device.ps1'))
$lm = [regex]::Match($devText, '(?s)\$LAUNCH\s*=\s*@\{(.*?)\r?\n\}')
$launch = @{}
foreach ($line in ($lm.Groups[1].Value -split "\r?\n")) {
    $x = [regex]::Match($line, "^\s*(\w+)\s*=\s*'([^']+)'")
    if ($x.Success) { $launch[$x.Groups[1].Value] = $x.Groups[2].Value }
}
Check 'LAUNCH: airplane' $launch['airplane'] 'ms-settings:network-airplanemode'
Check 'LAUNCH: nightlight' $launch['nightlight'] 'ms-settings:nightlight'
Check 'LAUNCH: hotspot' $launch['hotspot'] 'ms-settings:network-mobilehotspot'
Check 'LAUNCH: access' $launch['access'] 'ms-settings:easeofaccess'
Check 'LAUNCH: o que já existia continua (taskmgr)' $launch['taskmgr'] 'taskmgr.exe'
$devTs = [IO.File]::ReadAllText((Join-Path $UI_DIR 'src\lib\device.ts'))
$lt = [regex]::Match($devTs, 'export type LaunchTarget = ([^\r\n]+)')
$uiTargets = @([regex]::Matches($lt.Groups[1].Value, "'([^']+)'") | ForEach-Object { $_.Groups[1].Value })
foreach ($k in 'airplane', 'nightlight', 'hotspot', 'access', 'taskmgr') { Check "LaunchTarget da interface tem $k" ($uiTargets -contains $k) $true }

# ---------- 6. Teclado no status do dock ----------
foreach ($fn in (Import-HostFunctions (Join-Path $HOST_DIR 'dock.ps1') @('Get-DockKeyboard', 'Send-DockStatus', 'Request-DockStatus'))) { . $fn }
. (Join-Path $HOST_DIR 'settings-extra.ps1')   # Test-SurfaceItemOnFor
function Test-SurfaceItemOn([string]$id) { Test-SurfaceItemOnFor $script:notchSettings $id }   # o do settings.ps1
$ONE = @{ current = '4160416'; layouts = @(@{ id = '4160416'; label = 'ABNT'; name = 'Português' }) }
$TWO = @{ current = '4160416'; layouts = @(@{ id = '4160416'; label = 'ABNT'; name = 'Português' }, @{ id = '4090409'; label = 'US'; name = 'Inglês' }) }
$script:fakeKb = $ONE
function Get-KeyboardState { if ($script:fakeKb -is [string]) { throw $script:fakeKb }; $script:fakeKb }
Check 'um layout só: sem indicador' ((Get-DockKeyboard) -eq $null) $true
$script:fakeKb = $TWO
Check 'dois layouts: manda os dois e o atual' ((Get-DockKeyboard).layouts.Count, (Get-DockKeyboard).current) @(2, '4160416')
$script:fakeKb = 'sem teclado'
Check 'erro ao ler o teclado: sem indicador (e sem derrubar o status)' ((Get-DockKeyboard) -eq $null) $true

# Send-DockStatus: o layout que muda reenvia; o mesmo estado não repete
$script:dockOn = $true
$script:dockStatusSig = ''
$script:notchSettings = [pscustomobject]@{ modo = 'dock'; dock = [pscustomobject]@{ status = $true } }
function Test-DockMode { $true }
function Send-ToUi($obj) { $script:sent.Add($obj) }
$script:fakeStatus = @{ type = 'dockStatus'; net = 'wifi'; volume = 40; muted = $false; battery = 80; charging = $false; kb = $TWO }
function Get-DockStatus { $script:fakeStatus }
[void](Take-Calls); $script:sent.Clear()
Send-DockStatus
Send-DockStatus
Check 'status igual não repete' $script:sent.Count 1
Check 'o status leva o kb' $script:sent[0].kb.layouts.Count 2
$script:fakeStatus = @{ type = 'dockStatus'; net = 'wifi'; volume = 40; muted = $false; battery = 80; charging = $false; kb = @{ current = '4090409'; layouts = $TWO.layouts } }
Send-DockStatus
Check 'trocar o layout atual reenvia o status' $script:sent.Count 2
$script:fakeStatus = @{ type = 'dockStatus'; net = 'wifi'; volume = 40; muted = $false; battery = 80; charging = $false }
Send-DockStatus
Check 'ficar com um layout só (kb some) reenvia e a mensagem vai sem kb' @($script:sent.Count, ($script:sent[2].ContainsKey('kb'))) @(3, 'False')
Send-DockStatus -Force
Check '-Force reenvia mesmo igual' $script:sent.Count 4

# Request-DockStatus: reenvia em instantes (timer), só com o dock à mostra; várias chamadas seguidas juntam num reinício do timer
$dockStatusSoon = New-FakeTimer 'dockStatusSoon'
$script:dockOn = $true
Request-DockStatus; Request-DockStatus
Check 'pedidos seguidos reiniciam o mesmo timer' (Take-Calls) @('dockStatusSoon.Stop', 'dockStatusSoon.Start', 'dockStatusSoon.Stop', 'dockStatusSoon.Start')
$script:dockOn = $false
Request-DockStatus
Check 'dock fora da tela: não agenda nada' (Take-Calls) @()

# device.ps1 chama o dock por um invólucro que não quebra se o dock não foi carregado
foreach ($fn in (Import-HostFunctions (Join-Path $HOST_DIR 'device.ps1') @('Request-DockStatusSafe'))) { . $fn }
Remove-Item function:Request-DockStatus
$threw = $false
try { Request-DockStatusSafe } catch { $threw = $true }
Check 'Request-DockStatusSafe sem o dock carregado não lança' $threw $false

# ---------- Interface recarregada: a lista de apps volta a ser mandada mesmo sem nada ter mudado ----------
foreach ($fn in (Import-HostFunctions (Join-Path $HOST_DIR 'dock.ps1') @('Set-DockWatch'))) { . $fn }
$dockDebounce = New-FakeTimer 'debounce'; $dockFallback = New-FakeTimer 'fallback'; $dockStatusTimer = New-FakeTimer 'status'
function Start-NotificationWatch {}; function Sync-DockShellEvents {}; function Send-DockStatus([switch]$Force) {}; function Write-NotchLog([string]$m) {}
$script:dockEvents = $true; $script:dockOn = $true; $script:dockSig = 'a lista já mandada'
Set-DockWatch $true
Check 'ligar de novo esquece a última lista mandada e agenda a leitura' @($script:dockSig, ((Take-Calls) -contains 'debounce.Start')) @('', 'True')

# ---------- Faixa de proteção logo abaixo do dock (senão o mouse no último pixel da tela não chega nele) ----------
foreach ($fn in (Import-HostFunctions (Join-Path $HOST_DIR 'taskbar.ps1') @('Get-TaskbarGuardBelow', 'Set-TaskbarGuardVisible'))) { . $fn }
$script:fakeDock = $true
function Test-DockMode { $script:fakeDock }
function Get-SurfaceWindow([string]$surface) { @{ surface = $surface; hwnd = [IntPtr]4242 } }
function Write-NotchLog([string]$m) { $script:calls.Add("log $m") }
Check 'com dock na tela: a faixa fica abaixo da janela dele' ([long](Get-TaskbarGuardBelow)) 4242
$script:taskbarGuard = New-Object psobject -Property @{ Below = [IntPtr]::Zero; Visible = $false }
Set-TaskbarGuardVisible $true
Check 'ao mostrar as faixas, a janela do dock vai junto' @([long]$script:taskbarGuard.Below, $script:taskbarGuard.Visible) @(4242, 'True')
$script:fakeDock = $false
Check 'sem dock (Só notch): por cima de tudo' ([long](Get-TaskbarGuardBelow)) 0
Check 'a faixa de verdade tem o campo Below' ($null -ne [Notch2.Taskbar.Guard].GetField('Below')) $true
Check 'nada foi ao log' (Take-Calls) @()

Write-Host ''
if ($script:failures -eq 0) { Write-Host 'Tudo certo.' -ForegroundColor Green; exit 0 }
Write-Host "$($script:failures) falha(s)." -ForegroundColor Red
exit 1
