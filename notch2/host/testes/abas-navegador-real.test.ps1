# Teste REAL (só leitura) das abas do navegador: compila o browser-tabs.cs junto com TODOS os tipos do host (o bundle inteiro, por causa da lição do ComImport)
# e lê as janelas do Opera abertas agora pela UI Automation. Não ativa, não abre nem fecha nada: só o leitor de abas.
# Confere: pelo menos 1 aba, exatamente 1 ativa por janela "ok", o id interno (RuntimeId) estável entre leituras e a mediana de 10 leituras abaixo de 100 ms.
# Imprime só estados, contagens e tempos: nunca título de aba.
# PULA (sai com 0) se houver FACEIT, Gamers Club, EMAC ou CS2 rodando (antes disso nada é lido) ou se não houver nenhuma janela do Opera.
# -Anonima: com uma janela privada aberta, passa só se existir exatamente uma janela com estado "private" (e ela não devolve nenhuma aba).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\abas-navegador-real.test.ps1 [-Anonima]
param([switch]$Anonima)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

# ----- trava de segurança: só os nomes dos processos, sem abrir nenhum -----
$danger = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like 'faceit*' -or $_.ProcessName -like 'gcac*' -or $_.ProcessName -like 'emac*' -or $_.ProcessName -eq 'cs2' })
if ($danger.Count -gt 0) { Write-Host "PULADO: há anti-cheat ou CS2 rodando ($($danger.Count) processo(s)); nada foi aberto nem lido." -ForegroundColor Yellow; exit 0 }

# ----- o bundle inteiro (mesma ordem do notch2.ps1: WPF, native.cs, cs-bundle.ps1) -----
$script:logs = New-Object System.Collections.Generic.List[string]
function Write-NotchLog([string]$m) { $script:logs.Add($m) }
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'native.cs')))
. (Join-Path $HOST_DIR 'cs-bundle.ps1')
Check 'bundle inteiro compilou sem log' "$($script:logs.Count)/$(@($script:csBundled).Count -eq @($CS_BUNDLE).Count)" '0/True'
Check 'o browser-tabs.cs está no bundle e o tipo existe junto com os outros do host' @(($script:csBundled -contains 'browser-tabs.cs'), [bool]('Notch2.BrowserTabs.Reader' -as [type]), [bool]('Notch2.Dock.Identity' -as [type])) @($true, $true, $true)

# ----- as janelas de nível mais alto do Opera (só a lista; nenhuma é tocada) -----
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
namespace TesteAbas {
    public static class Win {
        delegate bool EnumProc(IntPtr h, IntPtr l);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextLength(IntPtr h);
        public static long[] Visible() {
            var list = new List<long>();
            EnumWindows(delegate (IntPtr h, IntPtr l) { if (IsWindowVisible(h) && GetWindowTextLength(h) > 0) list.Add(h.ToInt64()); return true; }, IntPtr.Zero);
            return list.ToArray();
        }
    }
}
'@
$R = [Notch2.BrowserTabs.Reader]
$ids = @([TesteAbas.Win]::Visible() | Where-Object { $R::IsBrowserWindow($_) })
if (-not $ids.Count) { Write-Host 'PULADO: nenhuma janela do Opera aberta; nada foi lido.' -ForegroundColor Yellow; exit 0 }
Write-Host "janelas do Opera: $($ids.Count)"

# ----- 10 leituras (a primeira é a fria) -----
$times = New-Object System.Collections.Generic.List[double]
$runs = New-Object System.Collections.Generic.List[object]
for ($i = 1; $i -le 10; $i++) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $r = $R::ReadAsync($i, [long[]]$ids, 60, 3000).Result
    $sw.Stop()
    $times.Add($sw.Elapsed.TotalMilliseconds)
    $runs.Add($r)
    Start-Sleep -Milliseconds 100
}
$first = $runs[0]
Check 'a leitura termina "ok" nas 10 vezes' (@($runs | Where-Object { $_.State -ne 'ok' }).Count) 0
$states = @($first.Windows | ForEach-Object { $_.State })
Write-Host ("info  estados das janelas: {0}" -f (($states | Group-Object | ForEach-Object { "$($_.Name)=$($_.Count)" }) -join ' '))
$okWins = @($first.Windows | Where-Object { $_.State -eq 'ok' })
$tabCount = 0; foreach ($w in $okWins) { $tabCount += $w.Tabs.Count }
Write-Host "info  abas lidas: $tabCount em $($okWins.Count) janela(s) normal(is)"
$sorted = @($times | Sort-Object)
$median = ($sorted[4] + $sorted[5]) / 2
Write-Host ("info  1ª leitura {0:N0} ms; mediana das 10: {1:N0} ms" -f $times[0], $median)

if ($Anonima) {
    $priv = @($first.Windows | Where-Object { $_.State -eq 'private' })
    Check 'exatamente uma janela privada reconhecida' $priv.Count 1
    Check 'a janela privada não devolve nenhuma aba' (@($priv | ForEach-Object { $_.Tabs.Count })) @(0)
} else {
    Check 'pelo menos 1 aba lida' ($tabCount -ge 1) $true
    Check 'exatamente 1 aba ativa por janela "ok"' (@($okWins | Where-Object { @($_.Tabs | Where-Object { $_.Active }).Count -ne 1 }).Count) 0
    Check 'nenhuma aba com título vazio' (@($okWins | ForEach-Object { $_.Tabs } | Where-Object { -not $_.Title }).Count) 0
    Check 'mediana de 10 leituras abaixo de 100 ms' ($median -lt 100) $true
    # o id interno (RuntimeId) é o mesmo em todas as leituras
    $same = $true
    foreach ($run in $runs) {
        foreach ($w in @($run.Windows | Where-Object { $_.State -eq 'ok' })) {
            $ref = @($okWins | Where-Object { $_.Window -eq $w.Window })[0]
            if (-not $ref -or (@($ref.Tabs | ForEach-Object { $_.Rid }) -join '|') -cne (@($w.Tabs | ForEach-Object { $_.Rid }) -join '|')) { $same = $false }
        }
    }
    Check 'RuntimeId estável nas 10 leituras' $same $true
}
Check 'o leitor ficou livre e nada foi para o log do host' @((-not $R::Busy), $script:logs.Count) @($true, 0)

if ($script:failures) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
exit 0
