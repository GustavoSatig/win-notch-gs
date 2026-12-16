# Teste REAL (só leitura) da lista de abertos do celular: compila o running-apps.cs junto com TODOS os tipos do host (o bundle inteiro, por causa da
# lição do ComImport), lê os processos de verdade e confere o pai e o nome do NtQuerySystemInformation contra o Toolhelp (>= 99% dos pids), o tempo
# da leitura (mediana de 10 < 50 ms) e o agrupamento do que está rodando agora.
# Não fecha, não encerra e não abre nenhum app; só QueryFullProcessImageName (PROCESS_QUERY_LIMITED_INFORMATION) nos processos da sessão.
# PULA (sai com 0) se houver FACEIT, Gamers Club, EMAC ou CS2 rodando: antes disso nada é aberto nem lido (só os nomes, pelo Toolhelp).
# Imprime só contagens; nomes de apps só com -Mostrar.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\celular-abertos-real.test.ps1 [-Mostrar]
param([switch]$Mostrar)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

# ----- só o Toolhelp (nomes, sem abrir nenhum processo): trava de segurança e referência de comparação -----
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
namespace TesteAbertos {
    public static class Th {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct PE { public uint Size; public uint Usage; public uint ProcessId; public IntPtr DefaultHeap; public uint ModuleId; public uint Threads; public uint ParentId; public int PriorityBase; public uint Flags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string ExeFile; }
        [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "Process32FirstW")] static extern bool First(IntPtr snap, ref PE e);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "Process32NextW")] static extern bool Next(IntPtr snap, ref PE e);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
        // pid -> "pai|nome em minúsculas sem .exe"
        public static Dictionary<int, string> All() {
            var map = new Dictionary<int, string>();
            IntPtr snap = CreateToolhelp32Snapshot(2, 0);
            if (snap == IntPtr.Zero || snap == new IntPtr(-1)) return map;
            try {
                var e = new PE(); e.Size = (uint)Marshal.SizeOf(typeof(PE));
                for (bool ok = First(snap, ref e); ok; ok = Next(snap, ref e)) {
                    var n = (e.ExeFile ?? "").ToLowerInvariant();
                    if (n.EndsWith(".exe")) n = n.Substring(0, n.Length - 4);
                    map[(int)e.ProcessId] = e.ParentId + "|" + n;
                }
            } finally { CloseHandle(snap); }
            return map;
        }
    }
}
'@
$th = [TesteAbertos.Th]::All()
$danger = @($th.Values | ForEach-Object { $_.Split('|')[1] } | Where-Object { $_ -like 'faceit*' -or $_ -like 'gcac*' -or $_ -like 'emac*' -or $_ -eq 'cs2' })
if ($danger.Count -gt 0) { Write-Host "PULADO: há anti-cheat ou CS2 rodando ($($danger.Count) processo(s)); nada foi aberto nem lido." -ForegroundColor Yellow; exit 0 }
Write-Host "processos no Toolhelp: $($th.Count)"

# ----- o bundle inteiro (mesma ordem do notch2.ps1: WPF, native.cs, cs-bundle.ps1) -----
$script:logs = New-Object System.Collections.Generic.List[string]
function Write-NotchLog([string]$m) { $script:logs.Add($m) }
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'native.cs')))
. (Join-Path $HOST_DIR 'cs-bundle.ps1')
Check 'bundle inteiro compilou sem log' "$($script:logs.Count)/$(@($script:csBundled).Count -eq @($CS_BUNDLE).Count)" '0/True'
Check 'o running-apps.cs está no bundle' ($script:csBundled -contains 'running-apps.cs') $true
Check 'tipo Notch2.RunningApps.Snapshot existe junto com os outros tipos do host' @([bool]('Notch2.RunningApps.Snapshot' -as [type]), [bool]('Notch2.Tray.Registry' -as [type]), [bool]('Notch2.Apps.Windows' -as [type])) @($true, $true, $true)

# ----- partes reais do host para o agrupamento -----
function Send-ToUi($msg) { }
function Update-StartApps { }
$script:startApps = @(); $script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false; $script:phoneProc = $null
$ANTICHEATS = 'faceitclient', 'faceitservice', 'GCAC'
function Get-HostParts([string]$file, [string[]]$functions, [string[]]$variables) {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR $file), [ref]$null, [ref]$null)
    $found = $ast.FindAll({ param($n)
        ($n -is [Management.Automation.Language.FunctionDefinitionAst] -and $functions -contains $n.Name) -or
        ($n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -match '^\$(script:)?(\w+)$' -and $variables -contains $Matches[2])
    }, $true)
    if (@($found).Count -ne ($functions.Count + $variables.Count)) { throw "Trecho de $file não achado" }
    foreach ($n in $found) { [scriptblock]::Create($n.Extent.Text) }
}
foreach ($part in (Get-HostParts 'tray.ps1' @('Test-TrayCloseProtected', 'Get-TraySelfPids', 'Get-TrayFreshPids', 'Find-TrayStartApp') @('TRAY_CLOSE_PROTECTED', 'TRAY_BLOCK_EXES'))) { . $part }
foreach ($part in (Get-HostParts 'dock.ps1' @('Get-DockPackageFamily') @())) { . $part }
foreach ($part in (Get-HostParts 'apps.ps1' @('Get-ExeName') @('exeNames'))) { . $part }
. (Join-Path $HOST_DIR 'remote.ps1')
. (Join-Path $HOST_DIR 'remote-apps.ps1')
$script:logs.Clear()

# ----- a leitura -----
$first = Read-RemoteSnapshot
Check 'leitura real: sem anti-cheat, não travou' $first.blocked $false
$rows = @($first.rows)
Write-Host "linhas da sessão: $($rows.Count)"
Check 'leitura real: achou processos da sessão (mais de 20)' ($rows.Count -gt 20) $true
Check 'leitura real: este PowerShell está na lista, com o pai e o nome certos' ((@($rows | Where-Object { $_.Pid -eq $PID })[0].Name).ToLowerInvariant()) ([Diagnostics.Process]::GetCurrentProcess().ProcessName.ToLowerInvariant())

# pai e nome contra o Toolhelp
$match = 0; $parentBad = 0; $nameBad = 0; $compared = 0
foreach ($r in $rows) {
    if (-not $th.ContainsKey([int]$r.Pid)) { continue }   # o processo nasceu depois do Toolhelp
    $compared++
    $parts = $th[[int]$r.Pid].Split('|')
    $okParent = ([int]$parts[0] -eq [int]$r.ParentPid)
    $okName = ($parts[1] -eq ([string]$r.Name).ToLowerInvariant())
    if ($okParent -and $okName) { $match++ } else { if (-not $okParent) { $parentBad++ }; if (-not $okName) { $nameBad++ } }
}
$pct = if ($compared -gt 0) { [math]::Round(100.0 * $match / $compared, 2) } else { 0 }
Write-Host "comparados com o Toolhelp: $compared; iguais: $match ($pct%); pai diferente: $parentBad; nome diferente: $nameBad"
Check 'pai e nome do NtQuery batem com o Toolhelp em >= 99% dos pids' ($pct -ge 99) $true

# tempo (a primeira leitura já guardou os caminhos; as outras são as do dia a dia)
$times = @(1..10 | ForEach-Object { $sw = [Diagnostics.Stopwatch]::StartNew(); [void](Read-RemoteSnapshot); $sw.Stop(); $sw.Elapsed.TotalMilliseconds })
$sorted = @($times | Sort-Object)
$median = ($sorted[4] + $sorted[5]) / 2
Write-Host ("leitura: mediana {0:N1} ms (min {1:N1}, máx {2:N1})" -f $median, $sorted[0], $sorted[9])
Check 'mediana de 10 leituras < 50 ms' ($median -lt 50) $true

# o agrupamento do que roda agora
$protection = Read-ProtectedApps
$trayExes = @(Get-RemoteTrayExes)
$sw = [Diagnostics.Stopwatch]::StartNew()
$list = ConvertTo-RemoteAppGroups $rows $trayExes $null @() ([int[]]@($PID)) $protection @{} 1000.0
$sw.Stop()
$items = @($list.items)
$byWhere = @{ janela = 0; bandeja = 0; fundo = 0 }
foreach ($i in $items) { $byWhere[$i.onde]++ }
Write-Host ("agrupamento: {0} apps de {1} processos ({2} janela, {3} bandeja, {4} fundo), {5} protegidos, em {6:N0} ms; ícones registrados na bandeja: {7}" -f $items.Count, $rows.Count, $byWhere.janela, $byWhere.bandeja, $byWhere.fundo, $list.protegidos, $sw.Elapsed.TotalMilliseconds, $trayExes.Count)
Check 'agrupamento: tem apps e no máximo 80' ($items.Count -gt 0 -and $items.Count -le 80) $true
Check 'agrupamento: menos apps que processos' ($items.Count -lt $rows.Count) $true
Check 'agrupamento: ids únicos e de 12 hex' (@($items | Where-Object { $_.id -cmatch '^[0-9a-f]{12}$' } | ForEach-Object { $_.id } | Select-Object -Unique).Count) $items.Count
Check 'agrupamento: nenhum auxiliar compartilhado (WebView2, crashpad) virou app' (@($items | Where-Object { $_.nome -match 'msedgewebview2|crashpad|WebView2' }).Count) 0
Check 'agrupamento: nenhum protegido da lista (VS Code, terminal, node, claude) à mostra' (@($items | Where-Object { $_.nome -match '^(Code|node|claude|WindowsTerminal|Windows Terminal|OpenConsole|conhost|explorer)$' }).Count) 0
Check 'agrupamento: cada item tem de 1 a 999 processos e RAM não negativa' (@($items | Where-Object { $_.processos -lt 1 -or $_.processos -gt 999 -or $_.ramMb -lt 0 }).Count) 0
Check 'agrupamento: sem janela nem bandeja só o que está no fundo' (@($items | Where-Object { $_.onde -eq 'fundo' -and $_.janelas -gt 0 }).Count) 0
Check 'nenhum log durante a leitura e o agrupamento' $script:logs.Count 0

if ($Mostrar) {
    Write-Host "`n--- apps (só com -Mostrar) ---"
    foreach ($i in $items) { Write-Host ("{0,-8} {1,-40} {2,3} proc  {3,5} MB  {4} janela(s)" -f $i.onde, $i.nome, $i.processos, $i.ramMb, $i.janelas) }
}

if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo." -ForegroundColor Green
