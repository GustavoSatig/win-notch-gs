# Teste da vigia em C# do anti-cheat (StateWatch.AnticheatOn) e do aviso de "Explorer reiniciou" da espiã (Spy.SetRestartCallback).
# O "anti-cheat" é um processo falso (cópia do powershell.exe com nome próprio, nome injetado em Anticheats) e a pasta de dados é temporária.
# Confere: o callback roda pelo dispatcher só quando o valor muda (não a cada volta), em até ~5 s, e AnticheatOn sai certo.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\vigia-anticheat.test.ps1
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
function Write-NotchLog($msg) { }
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
# C# do host: depois dos tipos que os arquivos usam (mesma ordem do notch2.ps1)
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'native.cs')))
. (Join-Path $HOST_DIR 'cs-bundle.ps1')

$dir = Join-Path ([IO.Path]::GetTempPath()) ('vigia-anticheat-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $dir | Out-Null
$disp = [System.Windows.Threading.Dispatcher]::CurrentDispatcher
# Deixa o dispatcher processar o que está na fila por $ms
function Pump([int]$ms) {
    $end = [DateTime]::UtcNow.AddMilliseconds($ms)
    while ([DateTime]::UtcNow -lt $end) {
        $f = New-Object System.Windows.Threading.DispatcherFrame
        [void]$disp.BeginInvoke([System.Windows.Threading.DispatcherPriority]::Background, [Action]{ $f.Continue = $false })
        [System.Windows.Threading.Dispatcher]::PushFrame($f)
        Start-Sleep -Milliseconds 50
    }
}
try {
    # ----- StateWatch -----
    $script:calls = 0
    $script:open = $false
    $sw = New-Object Notch2.StateWatch((Join-Path $dir 'modo-jogo.ativo'), (Join-Path $dir 'batimento'), $disp, [Action]{ $script:calls++ })
    try {
        Check 'lista padrão de anti-cheats' ($sw.Anticheats -join ',') 'faceitclient,faceitservice,GCAC'
        Check 'sem anti-cheat aberto: AnticheatOn falso' $sw.AnticheatOn $false
        $sw.Anticheats = [string[]]@('notch-teste-que-nao-existe')
        Pump 6500
        Check 'nome que não existe: nenhum aviso em 6,5 s parado' @($script:calls, $sw.AnticheatOn) @(0, $false)
        # Processo falso: copia do powershell.exe com nome próprio
        $fake = Join-Path $dir 'ac-falso-notch.exe'
        Copy-Item "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" $fake
        $proc = Start-Process $fake -ArgumentList '-NoProfile', '-Command', 'Start-Sleep 120' -WindowStyle Hidden -PassThru
        try {
            Start-Sleep -Milliseconds 800
            $sw.Anticheats = [string[]]@('ac-falso-notch')
            $t0 = [DateTime]::UtcNow
            while ($script:calls -eq 0 -and ([DateTime]::UtcNow - $t0).TotalSeconds -lt 8) { Pump 200 }
            $lat = ([DateTime]::UtcNow - $t0).TotalSeconds
            Check 'anti-cheat abriu: callback e AnticheatOn em até 5 s' @($script:calls, $sw.AnticheatOn, ($lat -le 6)) @(1, $true, $true)
            Pump 6500
            Check 'anti-cheat segue aberto: nenhum callback a mais' $script:calls 1
        } finally { try { $proc.Kill() } catch {} ; Start-Sleep -Milliseconds 300 }
        $t0 = [DateTime]::UtcNow
        while ($script:calls -lt 2 -and ([DateTime]::UtcNow - $t0).TotalSeconds -lt 8) { Pump 200 }
        Check 'anti-cheat fechou: callback e AnticheatOn falso' @($script:calls, $sw.AnticheatOn) @(2, $false)
    } finally { $sw.Dispose() }

    # ----- Espiã: callback do TaskbarCreated pelo dispatcher -----
    $spy = [Notch2.TraySpy.Spy]
    Add-Type -Namespace T -Name Msg -MemberDefinition '[System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] public static extern uint RegisterWindowMessage(string s); [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool PostMessage(System.IntPtr h, uint m, System.IntPtr w, System.IntPtr l);'
    $script:restarts = 0
    $script:cbThread = $null
    # Classe própria: a espiã de teste não é a Shell_TrayWnd de verdade; mensagem registrada igual à de produção ("TaskbarCreated") só chega a ela por PostMessage direto
    if ($spy::Start('Notch2TestTray', 'Notch2TestRealTray', $false)) {
        try {
            $spy::SetRestartCallback($disp, [Action]{ $script:restarts++; $script:cbThread = [Threading.Thread]::CurrentThread.ManagedThreadId })
            $msg = [T.Msg]::RegisterWindowMessage('TaskbarCreated')
            $h = [IntPtr]$spy::Handle()
            [void][T.Msg]::PostMessage($h, $msg, [IntPtr]::Zero, [IntPtr]::Zero)
            Pump 500
            Check 'TaskbarCreated: callback pelo dispatcher, na thread da interface' @($script:restarts, ($script:cbThread -eq [Threading.Thread]::CurrentThread.ManagedThreadId)) @(1, $true)
            $spy::SetRestartCallback($null, $null)
            [void][T.Msg]::PostMessage($h, $msg, [IntPtr]::Zero, [IntPtr]::Zero)
            Pump 500
            Check 'callback removido: nada mais chega' $script:restarts 1
        } finally { $spy::Stop() }
    } else { Write-Host 'FALHA a espiã de teste não ligou'; $script:failures++ }
} finally { Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue }

if ($script:failures) { Write-Host "`n$($script:failures) FALHA(S)" -ForegroundColor Red; exit 1 }
Write-Host "`ntudo ok" -ForegroundColor Green
