# Teste dos ícones da bandeja à vista no dock (T7): o "promovido" na lista (ConvertTo-TrayItems), o que vai para a interface (Send-TrayItems),
# a leitura leve (Procs.ReadPromotedAsync / SnapshotNamed, com o bloqueio do anti-cheat), quando ela pode rodar (Test-TrayPromotedAllowed)
# e as mensagens trayWatch (completa ou leve). Funções reais do host; o Windows simulado: nada de janela nem notch, só o registro e os processos em leitura.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\bandeja.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:sent = New-Object System.Collections.Generic.List[object]
$script:calls = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

# ----- o Windows simulado -----
Add-Type -AssemblyName PresentationFramework, WindowsBase
function Write-NotchLog($msg) { $script:calls.Add("log:$msg") }
function Send-ToUi($msg) { $script:sent.Add($msg) }
function Send-Image($key, $bytes) { }
function Get-AppIconKey($exe) { 'app:exe:' + [IO.Path]::GetFileName($exe).ToLowerInvariant() }
function Set-KeyboardMode { }
function Update-StartApps { $script:calls.Add('Update-StartApps') }
$script:startApps = @(); $script:imageCache = @{}
$script:notchSettings = $null; $script:gameOn = $false; $script:fullscreen = $false
$ANTICHEATS = 'faceitclient', 'faceitservice', 'GCAC'
$ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR 'dock.ps1'), [ref]$null, [ref]$null)
$fn = $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-DockPackageFamily' }, $true)[0]
. ([scriptblock]::Create($fn.Extent.Text))
. (Join-Path $HOST_DIR 'tray.ps1')

function New-Entry([string]$id, [string]$exe, [bool]$promoted, [string]$tip = '') {
    $e = New-Object Notch2.Tray.TrayEntry
    $e.Id = $id; $e.Exe = $exe; $e.Tooltip = $tip; $e.Promoted = $promoted
    $e
}
function New-Proc([long]$window = 0) { New-Object Notch2.Tray.ProcInfo -Property @{ Pids = [int[]]@(100); MainWindow = $window } }
$U = 'C:\Users\teste\AppData\Local'

# ---------- 1. ConvertTo-TrayItems: 3 promovidos e 2 que não ----------
$entries = @(
    (New-Entry 'a1' "$U\Discord\Discord.exe" $true 'Discord')
    (New-Entry 'a2' "$U\Spotify\Spotify.exe" $true)
    (New-Entry 'a3' "$U\Notion\Notion.exe" $true)
    (New-Entry 'b1' "$U\Steam\steam.exe" $false 'Steam')
    (New-Entry 'b2' "$U\Docker\Docker Desktop.exe" $false)
    (New-Entry 'c1' "$U\Parado\Parado.exe" $true)   # promovido, mas sem processo rodando: fora da lista
)
$procs = @{}
foreach ($e in $entries[0..4]) { $procs[([string]$e.Exe).ToLowerInvariant()] = (New-Proc 0) }
$items = @(ConvertTo-TrayItems $entries $procs @())
Check 'completa: 5 itens (só os com processo)' $items.Count 5
Check 'completa: o promovido vem marcado' (@($items | Where-Object { $_.promoted } | ForEach-Object { $_.id } | Sort-Object)) @('a1', 'a2', 'a3')
Check 'completa: os outros dois não são promovidos' (@($items | Where-Object { -not $_.promoted } | ForEach-Object { $_.id } | Sort-Object)) @('b1', 'b2')
# o mesmo .exe com duas versões no registro: basta uma estar promovida
$twice = @((New-Entry 'z1' "$U\Notion\Notion.exe" $false 'Notion com dica'), (New-Entry 'z2' "$U\Notion\Notion.exe" $true))
$procsZ = @{ "$U\Notion\Notion.exe".ToLowerInvariant() = (New-Proc 0) }
$z = @(ConvertTo-TrayItems $twice $procsZ @())
Check 'duas versões do mesmo .exe: um item só, promovido' @($z.Count, $z[0].promoted) @(1, $true)
# leitura leve: só as promovidas entram na conversão e saem todas promovidas
$light = @(ConvertTo-TrayItems @($entries | Where-Object { $_.Promoted }) $procs @())
Check 'leve: só os 3 promovidos' (@($light | ForEach-Object { $_.id } | Sort-Object)) @('a1', 'a2', 'a3')
Check 'leve: todos marcados promovidos' (@($light | ForEach-Object { $_.promoted } | Select-Object -Unique)) @($true)

# ---------- 2. Send-TrayItems: o que vai para a interface ----------
$script:sent.Clear()
Send-TrayItems $items $true
$msg = $script:sent[0]
Check 'mensagem tray completa: full verdadeiro e 5 itens' @($msg.type, $msg.full, $msg.items.Count) @('tray', $true, 5)
Check 'mensagem tray: cada item leva promoted' (@($msg.items | Where-Object { $_.promoted } | ForEach-Object { $_.id } | Sort-Object)) @('a1', 'a2', 'a3')
$script:sent.Clear()
Send-TrayItems $items $true
Check 'mesma lista de novo: nada é mandado' $script:sent.Count 0
Send-TrayItems $light $false
Check 'mesma lista em modo leve: manda (o modo faz parte da assinatura)' @($script:sent.Count, $script:sent[0].full, $script:sent[0].items.Count) @(1, $false, 3)
Check 'leve: o plano de abertura da lista completa anterior continua valendo (b1, fora da leve)' ($script:trayIndex.ContainsKey('b1')) $true
Send-TrayItems $items $true
Check 'completa depois da leve: o índice volta a ser só o da lista' @($script:trayIndex.Count) @(5)
$script:sent.Clear()
Send-TrayItems @() $false
Check 'leve vazia: manda lista vazia (some tudo do dock)' @($script:sent.Count, $script:sent[0].items.Count, $script:sent[0].full) @(1, 0, $false)

# ---------- 3. Test-TrayPromotedAllowed ----------
function Cfg($v) { @{ dock = @{ bandeja = $v } } }
Check 'permitida: opção ligada, sem jogo nem tela cheia' (Test-TrayPromotedAllowed (Cfg $true) $false $false) $true
Check 'negada: opção desligada' (Test-TrayPromotedAllowed (Cfg $false) $false $false) $false
Check 'negada: Modo Jogo' (Test-TrayPromotedAllowed (Cfg $true) $true $false) $false
Check 'negada: tela cheia' (Test-TrayPromotedAllowed (Cfg $true) $false $true) $false
Check 'negada: sem configuração' (Test-TrayPromotedAllowed $null $false $false) $false
Check 'negada: valor que não é booleano ("sim")' (Test-TrayPromotedAllowed (Cfg 'sim') $false $false) $false

# ---------- 4. Leitura leve de verdade (registro e processos desta máquina; nenhum handle fora do que é pedido) ----------
$me = [Diagnostics.Process]::GetCurrentProcess()
$myFile = [IO.Path]::GetFileName($me.MainModule.FileName).ToLowerInvariant()
$names = New-Object 'Collections.Generic.HashSet[string]'; [void]$names.Add($myFile)
$blk = $false
$snap = [Notch2.Tray.Procs]::SnapshotNamed($names, (New-Object 'Collections.Generic.HashSet[string]'), [ref]$blk)
$mine = $me.MainModule.FileName.ToLowerInvariant()
Check 'SnapshotNamed: acha este processo pelo nome do arquivo' @($snap.ContainsKey($mine), (@($snap[$mine].Pids) -contains $PID), $blk) @($true, $true, $false)
Check 'SnapshotNamed: só o pedido (1 .exe)' (@($snap.Keys | Where-Object { [IO.Path]::GetFileName($_) -ne $myFile }).Count) 0
$block = New-Object 'Collections.Generic.HashSet[string]'; [void]$block.Add($myFile)
$snapB = [Notch2.Tray.Procs]::SnapshotNamed($names, $block, [ref]$blk)
Check 'SnapshotNamed: com processo da lista de bloqueio rodando devolve vazio e blocked' @($snapB.Count, $blk) @(0, $true)
$none = New-Object 'Collections.Generic.HashSet[string]'; [void]$none.Add('nao-existe-xyz.exe')
$snapN = [Notch2.Tray.Procs]::SnapshotNamed($none, (New-Object 'Collections.Generic.HashSet[string]'), [ref]$blk)
Check 'SnapshotNamed: nome que não roda = vazio, sem bloqueio' @($snapN.Count, $blk) @(0, $false)
$data = [Notch2.Tray.Procs]::ReadPromotedAsync($TRAY_BLOCK_EXES).Result
Check 'ReadPromotedAsync: só ícones promovidos e com processo' @(@($data.Entries | Where-Object { -not $_.Promoted }).Count, @($data.Entries | Where-Object { -not $data.Procs.ContainsKey(([string]$_.Exe).ToLowerInvariant()) }).Count, $data.Blocked) @(0, 0, $false)
Check 'ReadPromotedAsync: nada da pasta do Windows' (@($data.Entries | Where-Object { ([string]$_.Exe).ToLowerInvariant().StartsWith($env:WINDIR.ToLowerInvariant() + '\') }).Count) 0
[Notch2.Tray.Procs]::ForgetKnown()   # o bloqueio vale a cada varredura completa
$blocked = [Notch2.Tray.Procs]::ReadPromotedAsync([string[]]@($myFile)).Result
Check 'ReadPromotedAsync com anti-cheat rodando: nada é consultado' @($blocked.Entries.Count, $blocked.Procs.Count, $blocked.Blocked) @(0, 0, $true)

# Leitura leve com cache: varredura completa uma vez, depois só confere os pids conhecidos
[Notch2.Tray.Procs]::ForgetKnown()
$nobl = New-Object 'Collections.Generic.HashSet[string]'
$child = Start-Process -FilePath (Get-Process -Id $PID).Path -ArgumentList '-NoProfile','-Command','Start-Sleep -Seconds 120' -WindowStyle Hidden -PassThru
try {
    $c1 = [Notch2.Tray.Procs]::SnapshotNamedCached($names, $nobl, [ref]$blk)
    Check 'cache: 1ª leitura acha este processo e o filho' @((@($c1[$mine].Pids) -contains $PID), (@($c1[$mine].Pids) -contains $child.Id)) @($true, $true)
    Stop-Process -Id $child.Id -Force; $child.WaitForExit(5000) | Out-Null
    $c2 = [Notch2.Tray.Procs]::SnapshotNamedCached($names, $nobl, [ref]$blk)
    Check 'cache: filho encerrado some na conferência dos pids, este processo fica' @((@($c2[$mine].Pids) -contains $PID), (@($c2[$mine].Pids) -contains $child.Id)) @($true, $false)
    [Notch2.Tray.Procs]::ForgetKnown()
    $c3 = [Notch2.Tray.Procs]::SnapshotNamedCached($names, $block, [ref]$blk)
    Check 'cache: depois de ForgetKnown a varredura confere o bloqueio' @($c3.Count, $blk) @(0, $true)
} finally { if (-not $child.HasExited) { Stop-Process -Id $child.Id -Force } }
Write-Host "      (leitura real: $(@($data.Entries).Count) promovido(s) rodando agora; $(@([Notch2.Tray.Registry]::Read($true)).Count) promovido(s) no registro)"
Check 'lista de bloqueio do host: nomes do ANTICHEATS com .exe' ($TRAY_BLOCK_EXES -join ',') 'faceitclient.exe,faceitservice.exe,gcac.exe'

# ---------- 5. Mensagens trayWatch ----------
function Msg($json) { $json | ConvertFrom-Json }
Invoke-TrayAction (Msg '{"type":"trayWatch","on":true,"full":false}')
Check 'trayWatch leve: observando, modo leve, intervalo de 5 s' @($script:trayWatching, $script:trayFull, $trayTimer.Interval.TotalSeconds) @($true, $false, 5)
Invoke-TrayAction (Msg '{"type":"trayWatch","on":true,"full":true}')
Check 'trayWatch completo: modo completo, intervalo de 3 s' @($script:trayWatching, $script:trayFull, $trayTimer.Interval.TotalSeconds) @($true, $true, 3)
Invoke-TrayAction (Msg '{"type":"trayWatch","on":true}')
Check 'trayWatch sem "full": completo (como antes)' @($script:trayFull, $trayTimer.Interval.TotalSeconds) @($true, 3)
Invoke-TrayAction (Msg '{"type":"trayWatch","on":false}')
Check 'trayWatch desligado: parou, sem leitura em andamento' @($script:trayWatching, $trayTimer.IsEnabled, ($null -eq $script:trayTask)) @($false, $false, $true)
Invoke-TrayAction (Msg '{"type":"trayWatch","on":true,"full":false}')
$script:notchSettings = @{ dock = @{ bandeja = $true } }; $script:gameOn = $true
$script:trayTask = $null; Start-TrayRead
Check 'leitura leve em Modo Jogo: nem começa' ($null -eq $script:trayTask) $true
$script:gameOn = $false; $script:fullscreen = $true; Start-TrayRead
Check 'leitura leve com app em tela cheia: nem começa' ($null -eq $script:trayTask) $true
$script:fullscreen = $false; $script:notchSettings = @{ dock = @{ bandeja = $false } }; Start-TrayRead
Check 'leitura leve com a opção desligada: nem começa' ($null -eq $script:trayTask) $true
Stop-TrayWatch

Write-Host ''
if ($script:failures -gt 0) { Write-Host "$($script:failures) falha(s)." -ForegroundColor Red; exit 1 }
Write-Host 'Tudo certo.' -ForegroundColor Green
exit 0
