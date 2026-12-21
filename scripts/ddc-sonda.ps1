# Sonda DDC/CI: testa se cada monitor aceita ajuste de brilho (VCP 0x10) pelo Windows.
# Por padrão só LÊ: não grava nada em nenhum monitor.
#   -TestarEscrita  (só no terminal do Gustavo): pede confirmação, baixa o brilho do monitor externo
#                   10 pontos por 2 s e volta ao valor original. Nunca na tela interna.
# O host do notch não é tocado. Resultado também em %TEMP%\ddc-sonda.txt (sem nada pessoal).
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ddc-sonda.ps1 [-TestarEscrita]
param([switch]$TestarEscrita)
$ErrorActionPreference = 'Stop'

# Linhas do relatório (console + arquivo)
$script:linhas = New-Object System.Collections.Generic.List[string]
function Say([string]$texto) { $script:linhas.Add($texto); Write-Output $texto }

# As chamadas do dxva2 e o tipo do host só funcionam no Windows PowerShell 5.1
if ($PSVersionTable.PSEdition -ne 'Desktop') {
    Write-Output 'Rode no Windows PowerShell 5.1 (powershell.exe), não no pwsh 7.'
    exit 1
}

$raiz = Split-Path -Parent $PSScriptRoot
$monitorsCs = Join-Path $raiz 'notch2\host\monitors.cs'

# 1) dxva2.dll precisa ser a da Microsoft (assinada), senão o Smart App Control pode barrar
$dxva = Join-Path $env:SystemRoot 'System32\dxva2.dll'
$sig = Get-AuthenticodeSignature $dxva
$assinante = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject -replace ',.*', '' } else { '(sem assinante)' }
Say ('dxva2.dll: assinatura {0}, {1}' -f $sig.Status, $assinante)
Say ('Windows PowerShell {0}' -f $PSVersionTable.PSVersion)

# 2) Chamadas do DDC/CI (compila em memória). SetVCPFeature só é chamada no bloco -TestarEscrita.
$ddcCs = @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;

namespace DdcSonda {
    [StructLayout(LayoutKind.Sequential, Pack = 1, CharSet = CharSet.Unicode)]
    public struct PHYSICAL_MONITOR {
        public IntPtr hPhysicalMonitor;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string szPhysicalMonitorDescription;
    }

    public static class Dxva {
        [DllImport("dxva2.dll", SetLastError = true)] public static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, out uint count);
        [DllImport("dxva2.dll", SetLastError = true)] public static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, uint count, [Out] PHYSICAL_MONITOR[] monitors);
        [DllImport("dxva2.dll", SetLastError = true)] public static extern bool DestroyPhysicalMonitors(uint count, PHYSICAL_MONITOR[] monitors);
        [DllImport("dxva2.dll", SetLastError = true)] public static extern bool GetVCPFeatureAndVCPFeatureReply(IntPtr hMonitor, byte code, out uint type, out uint current, out uint max);
        [DllImport("dxva2.dll", SetLastError = true)] public static extern bool SetVCPFeature(IntPtr hMonitor, byte code, uint value);
        [DllImport("dxva2.dll", SetLastError = true)] public static extern bool GetMonitorCapabilities(IntPtr hMonitor, out uint caps, out uint colorTemps);
        [DllImport("dxva2.dll", SetLastError = true)] public static extern bool GetCapabilitiesStringLength(IntPtr hMonitor, out uint length);
        [DllImport("dxva2.dll", SetLastError = true, CharSet = CharSet.Ansi)] public static extern bool CapabilitiesRequestAndCapabilitiesReply(IntPtr hMonitor, StringBuilder caps, uint length);
    }

    // Resultado de uma tentativa de leitura do brilho (VCP 0x10)
    public class ReadResult {
        public bool Ok; public uint Current; public uint Max; public double Ms; public int Error;
    }

    public static class Probe {
        public static ReadResult ReadBrightness(IntPtr h) {
            var r = new ReadResult();
            uint type, cur, max;
            var sw = Stopwatch.StartNew();
            bool ok = Dxva.GetVCPFeatureAndVCPFeatureReply(h, 0x10, out type, out cur, out max);
            int err = ok ? 0 : Marshal.GetLastWin32Error();
            sw.Stop();
            r.Ok = ok; r.Current = cur; r.Max = max; r.Ms = sw.Elapsed.TotalMilliseconds; r.Error = err;
            return r;
        }

        // Mesma leitura, mas numa thread de fundo (como o host fará); espera até 5 s
        public static ReadResult ReadBrightnessBackground(IntPtr h, out bool finished) {
            var task = Task.Factory.StartNew<ReadResult>(delegate { return ReadBrightness(h); });
            finished = task.Wait(5000);
            return finished ? task.Result : null;
        }

        // Atributos do monitor: caps (bits), tempo e erro
        public static bool Capabilities(IntPtr h, out uint caps, out uint temps, out double ms, out int err) {
            var sw = Stopwatch.StartNew();
            bool ok = Dxva.GetMonitorCapabilities(h, out caps, out temps);
            err = ok ? 0 : Marshal.GetLastWin32Error();
            sw.Stop(); ms = sw.Elapsed.TotalMilliseconds;
            return ok;
        }

        // String de capacidades do MCCS (pode levar de 1 a 3 s)
        public static string CapabilitiesString(IntPtr h, out double ms, out int err) {
            var sw = Stopwatch.StartNew();
            err = 0;
            uint len;
            if (!Dxva.GetCapabilitiesStringLength(h, out len) || len == 0) {
                err = Marshal.GetLastWin32Error(); sw.Stop(); ms = sw.Elapsed.TotalMilliseconds; return null;
            }
            var sb = new StringBuilder((int)len + 1);
            bool ok = Dxva.CapabilitiesRequestAndCapabilitiesReply(h, sb, len);
            if (!ok) err = Marshal.GetLastWin32Error();
            sw.Stop(); ms = sw.Elapsed.TotalMilliseconds;
            return ok ? sb.ToString() : null;
        }
    }
}
'@
Add-Type -TypeDefinition $ddcCs -ErrorAction Stop

# Só para nome e "interna" das telas (o mesmo código do host)
if (-not (Test-Path $monitorsCs)) { Write-Output "Não achei $monitorsCs"; exit 1 }
Add-Type -TypeDefinition ([IO.File]::ReadAllText($monitorsCs, [Text.Encoding]::UTF8)) -ErrorAction Stop

# Pega de dentro de "vcp(...)" só os códigos do nível de cima e diz se o 10 está entre eles
function Get-VcpHas10([string]$caps) {
    $i = $caps.IndexOf('vcp(')
    if ($i -lt 0) { return $null }
    $depth = 0; $top = New-Object System.Text.StringBuilder
    for ($k = $i + 3; $k -lt $caps.Length; $k++) {
        $c = $caps[$k]
        if ($c -eq '(') { $depth++; if ($depth -gt 1) { [void]$top.Append(' ') } ; continue }
        if ($c -eq ')') { $depth--; if ($depth -le 0) { break } ; continue }
        if ($depth -eq 1) { [void]$top.Append($c) } else { [void]$top.Append(' ') }
    }
    $codes = @($top.ToString() -split '\s+' | Where-Object { $_ })
    return ($codes -contains '10')
}

function Get-CapsModel([string]$caps) {
    if ($caps -match 'model\(([^)]*)\)') { return $Matches[1] }
    return $null
}

function Format-Stats($vals) {
    $a = @($vals)
    if ($a.Count -eq 0) { return 'sem leituras' }
    $m = $a | Measure-Object -Minimum -Maximum -Average
    return ('mín {0:N0} / méd {1:N0} / máx {2:N0} ms' -f $m.Minimum, $m.Average, $m.Maximum)
}

# Teste de escrita: só com o switch, só em tela OK e externa, com confirmação no terminal
function Invoke-WriteTest($handle, $nome, [uint32]$atual, [uint32]$maximo) {
    $alvo = if ($atual -ge 10) { $atual - 10 } else { $atual + 10 }
    if ($alvo -gt $maximo) { Say '  Escrita: sem espaço para variar 10 pontos; pulei.'; return }
    Write-Output ''
    Write-Output ('ATENÇÃO: o monitor "{0}" vai mudar o brilho de {1} para {2} por 2 s e voltar para {1}.' -f $nome, $atual, $alvo)
    $resp = Read-Host 'Continuar? (S/N)'
    if ($resp -notmatch '^[sS]') { Say '  Escrita: cancelada pelo usuário.'; return }
    $okSet = [DdcSonda.Dxva]::SetVCPFeature($handle, 0x10, $alvo)
    $err1 = if ($okSet) { 0 } else { [Runtime.InteropServices.Marshal]::GetLastWin32Error() }
    Start-Sleep -Milliseconds 300
    $meio = [DdcSonda.Probe]::ReadBrightness($handle)
    Start-Sleep -Seconds 2
    $okBack = [DdcSonda.Dxva]::SetVCPFeature($handle, 0x10, $atual)
    $err2 = if ($okBack) { 0 } else { [Runtime.InteropServices.Marshal]::GetLastWin32Error() }
    Start-Sleep -Milliseconds 300
    $fim = [DdcSonda.Probe]::ReadBrightness($handle)
    Say ('  Escrita: gravou {0}: {1} (erro {2}); releitura {3}' -f $alvo, $okSet, $err1, $(if ($meio.Ok) { $meio.Current } else { 'falhou' }))
    Say ('  Escrita: voltou a {0}: {1} (erro {2}); releitura {3}' -f $atual, $okBack, $err2, $(if ($fim.Ok) { $fim.Current } else { 'falhou' }))
    if ($okSet -and $okBack -and $meio.Ok -and $meio.Current -eq $alvo -and $fim.Ok -and $fim.Current -eq $atual) {
        Say '  Escrita: OK (valor mudou e voltou). Confirme olhando se o monitor escureceu e voltou.'
    } else {
        Say '  Escrita: NÃO confirmada pela releitura. Veja se o monitor mexeu de fato.'
    }
}

# 3) Por tela
$telas = [Notch2.Monitors.Displays]::List()
Say ('Telas encontradas: {0}' -f $telas.Count)
$n = 0
$veredictos = @()
foreach ($t in $telas) {
    $n++
    Say ''
    $res = [Math]::Abs($t.Right - $t.Left).ToString() + 'x' + [Math]::Abs($t.Bottom - $t.Top).ToString()
    $nome = if ($t.Name) { $t.Name } else { '(sem nome)' }
    Say ('=== Tela {0}: {1}, {2}, {3}, DPI {4}, {5}' -f $n, $t.Device, $res, $nome, $t.Dpi, $(if ($t.Internal) { 'INTERNA' } else { 'externa' }))

    $h = [IntPtr]$t.Handle
    $count = [uint32]0
    if (-not [DdcSonda.Dxva]::GetNumberOfPhysicalMonitorsFromHMONITOR($h, [ref]$count) -or $count -eq 0) {
        $e = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
        Say ('  Monitores físicos: nenhum (contagem {0}, erro {1})' -f $count, $e)
        Say '  Veredito: SEM DDC'
        $veredictos += ('Tela {0} ({1}): SEM DDC' -f $n, $nome)
        continue
    }
    $fis = New-Object 'DdcSonda.PHYSICAL_MONITOR[]' $count
    if (-not [DdcSonda.Dxva]::GetPhysicalMonitorsFromHMONITOR($h, $count, $fis)) {
        $e = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
        Say ('  GetPhysicalMonitorsFromHMONITOR falhou (erro {0})' -f $e)
        Say '  Veredito: SEM DDC'
        $veredictos += ('Tela {0} ({1}): SEM DDC' -f $n, $nome)
        continue
    }
    try {
        Say ('  Monitores físicos: {0}; usando o primeiro: "{1}"' -f $count, $fis[0].szPhysicalMonitorDescription)
        $p = $fis[0].hPhysicalMonitor

        # 5 leituras cronometradas
        $tempos = @(); $temposTodos = @(); $falhas = 0; $ultimo = $null; $erros = @()
        for ($i = 1; $i -le 5; $i++) {
            $r = [DdcSonda.Probe]::ReadBrightness($p)
            $temposTodos += $r.Ms
            if ($r.Ok) { $tempos += $r.Ms; $ultimo = $r } else { $falhas++; $erros += $r.Error }
            Start-Sleep -Milliseconds 60
        }
        if ($falhas -lt 5) {
            Say ('  Leitura 0x10: atual {0} / máximo {1} ({2} de 5 ok); {3}' -f $ultimo.Current, $ultimo.Max, (5 - $falhas), (Format-Stats $tempos))
        } else {
            Say ('  Leitura 0x10: FALHOU nas 5 (erros Win32: {0}); {1}' -f (($erros | Select-Object -Unique) -join ','), (Format-Stats $temposTodos))
        }
        if ($falhas -gt 0 -and $falhas -lt 5) { Say ('  Falhas: {0} (erros Win32: {1})' -f $falhas, (($erros | Select-Object -Unique) -join ',')) }

        # 1 leitura numa thread de fundo
        $fin = $false
        $bg = [DdcSonda.Probe]::ReadBrightnessBackground($p, [ref]$fin)
        if (-not $fin) { Say '  Leitura em thread de fundo: NÃO terminou em 5 s'; $bgOk = $false }
        elseif ($bg.Ok) { Say ('  Leitura em thread de fundo: ok ({0:N0} ms, valor {1})' -f $bg.Ms, $bg.Current); $bgOk = $true }
        else { Say ('  Leitura em thread de fundo: falhou (erro {0}, {1:N0} ms)' -f $bg.Error, $bg.Ms); $bgOk = $false }

        # Capacidades (informativo: o veredito não depende disto)
        $caps = [uint32]0; $temps = [uint32]0; $msC = 0.0; $errC = 0
        if ([DdcSonda.Probe]::Capabilities($p, [ref]$caps, [ref]$temps, [ref]$msC, [ref]$errC)) {
            Say ('  GetMonitorCapabilities: ok ({0:N0} ms), bits 0x{1:X}, brilho (bit 0x2): {2}' -f $msC, $caps, $(if ($caps -band 2) { 'sim' } else { 'não' }))
        } else {
            Say ('  GetMonitorCapabilities: falhou (erro {0}, {1:N0} ms)' -f $errC, $msC)
        }
        $msS = 0.0; $errS = 0
        $str = [DdcSonda.Probe]::CapabilitiesString($p, [ref]$msS, [ref]$errS)
        if ($str) {
            $modelo = Get-CapsModel $str
            $tem10 = Get-VcpHas10 $str
            Say ('  String de capacidades: ok ({0:N0} ms), model({1}), vcp com 10: {2}' -f $msS, $(if ($modelo) { $modelo } else { '?' }), $(if ($null -eq $tem10) { 'sem vcp()' } elseif ($tem10) { 'sim' } else { 'não' }))
        } else {
            Say ('  String de capacidades: falhou (erro {0}, {1:N0} ms)' -f $errS, $msS)
        }

        # Veredito: 0x10 lido, máximo > 0, média < 150 ms, leitura de fundo ok
        $media = if ($tempos.Count -gt 0) { ($tempos | Measure-Object -Average).Average } else { 0 }
        if ($falhas -eq 5 -or -not $ultimo -or $ultimo.Max -le 0) { $v = 'SEM DDC' }
        elseif ($media -ge 150) { $v = 'LENTO' }
        elseif (-not $bgOk) { $v = 'SEM DDC (leitura de fundo falhou)' }
        else { $v = 'OK' }
        if ($t.Internal) { $v = $v + ' (tela interna: o notch usa o WMI nela)' }
        Say ('  Veredito: {0}' -f $v)
        $veredictos += ('Tela {0} ({1}): {2}' -f $n, $nome, $v)

        if ($TestarEscrita -and $v -eq 'OK' -and -not $t.Internal) {
            Invoke-WriteTest $p $nome ([uint32]$ultimo.Current) ([uint32]$ultimo.Max)
        }
    } finally {
        [void][DdcSonda.Dxva]::DestroyPhysicalMonitors($count, $fis)
    }
}

Say ''
Say '--- Resumo ---'
foreach ($v in $veredictos) { Say $v }
if (-not $TestarEscrita) { Say 'Escrita: não testada (rode com -TestarEscrita para confirmar que o monitor muda de brilho).' }

# Relatório em arquivo
$saida = Join-Path $env:TEMP 'ddc-sonda.txt'
[IO.File]::WriteAllLines($saida, $script:linhas.ToArray(), (New-Object Text.UTF8Encoding($true)))
Write-Output ''
Write-Output ('Relatório salvo em {0}' -f $saida)
