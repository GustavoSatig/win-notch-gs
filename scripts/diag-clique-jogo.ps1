# Gravador passivo para achar por que o clique do mouse sai deslocado no CS2 (resolução 4:3 esticada).
# O que faz: a cada 250 ms olha o estado do Windows e, quando algo muda (telas, trava do cursor, janela da frente,
#   janelas "sempre por cima", notch, processos do jogo), grava uma linha em %LOCALAPPDATA%\gustavo-notch\diag-cs.log.
#   Além disso grava a posição do cursor a cada 2 s com o jogo aberto (10 s sem ele).
# O que NÃO faz: não injeta nada, não abre o processo do jogo, não lê teclas nem cliques e não grava título de janela
#   (só nome do processo e classe da janela).
# Termina sozinho: AfterGameSeconds depois do cs2 fechar, MaxSeconds no máximo, ou ao criar o arquivo diag-cs.parar na mesma pasta.
# Uso: powershell -ExecutionPolicy Bypass -File scripts\diag-clique-jogo.ps1   (-Test: roda 6 s e grava em diag-cs-teste.log)
param([int]$MaxSeconds = 14400, [int]$AfterGameSeconds = 60, [switch]$Test)

$ErrorActionPreference = 'Stop'
if ($Test) { $MaxSeconds = 6 }

$DATA  = Join-Path $env:LOCALAPPDATA 'gustavo-notch'
$LOG   = Join-Path $DATA $(if ($Test) { 'diag-cs-teste.log' } else { 'diag-cs.log' })
$STOP  = Join-Path $DATA 'diag-cs.parar'
$TICK_MS    = 250     # intervalo da conferência
$CURSOR_GAME_S = 2    # cursor com o jogo aberto, a cada isso
$CURSOR_IDLE_S = 10   # cursor sem o jogo
$WATCH_NAMES = 'cs2', 'faceitclient', 'faceitservice', 'FACEIT', 'GCAC', 'steam'   # processos que importam (só os nomes entram no log)
$UTF8 = New-Object Text.UTF8Encoding($false)

if (-not (Test-Path $DATA)) { New-Item -ItemType Directory -Path $DATA | Out-Null }

# Uma cópia só
$mutex = New-Object System.Threading.Mutex($false, $(if ($Test) { 'Local\gustavo-notch-diag-cs-teste' } else { 'Local\gustavo-notch-diag-cs' }))
if (-not $mutex.WaitOne(0)) { exit 0 }

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

// Leituras do Windows (nenhuma escreve nada nem mexe em outro processo)
public static class Probe {
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct MONITORINFOEX { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szDevice; }
    delegate bool MonProc(IntPtr h, IntPtr dc, ref RECT r, IntPtr d);
    delegate bool WinProc(IntPtr h, IntPtr l);

    [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll")] static extern bool GetClipCursor(out RECT r);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder sb, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder sb, int n);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32.dll")] static extern bool EnumWindows(WinProc p, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonProc p, IntPtr d);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr h, ref MONITORINFOEX mi);
    [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr h, int type, out uint x, out uint y);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindowDpiAwarenessContext(IntPtr h);
    [DllImport("user32.dll")] static extern int GetAwarenessFromDpiAwarenessContext(IntPtr v);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);

    /// <summary>Pixels físicos em todas as telas (o mesmo que o notch usa)</summary>
    public static void Init() { try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { } }

    static string Rc(RECT r) { return "(" + r.L + "," + r.T + "," + r.R + "," + r.B + ")"; }

    // Nome do processo dono da janela (a lista de processos do sistema; nenhum handle do processo é aberto)
    static string Proc(IntPtr h) {
        try {
            uint pid; GetWindowThreadProcessId(h, out pid);
            if (pid == 0) return "?";
            using (Process p = Process.GetProcessById((int)pid)) return p.ProcessName;
        } catch { return "?"; }
    }

    static string Cls(IntPtr h) { StringBuilder sb = new StringBuilder(64); GetClassName(h, sb, 64); return sb.ToString(); }

    /// <summary>Cada tela: posição, tamanho, área útil, escala (* = principal)</summary>
    public static string Monitors() {
        StringBuilder sb = new StringBuilder();
        int i = 0;
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate (IntPtr h, IntPtr dc, ref RECT r, IntPtr d) {
            MONITORINFOEX mi = new MONITORINFOEX();
            mi.cbSize = Marshal.SizeOf(typeof(MONITORINFOEX));
            GetMonitorInfo(h, ref mi);
            uint dx = 0, dy = 0;
            try { GetDpiForMonitor(h, 0, out dx, out dy); } catch { }
            if (i > 0) sb.Append(" ; ");
            sb.Append("tela" + i + (((mi.dwFlags & 1) != 0) ? "*" : "") + " " + Rc(mi.rcMonitor) + " " + (mi.rcMonitor.R - mi.rcMonitor.L) + "x" + (mi.rcMonitor.B - mi.rcMonitor.T) + " util=" + Rc(mi.rcWork) + " dpi=" + dx);
            i++;
            return true;
        }, IntPtr.Zero);
        return sb.ToString();
    }

    /// <summary>Área em que o cursor pode andar: livre = o desktop inteiro; PRESO = alguém travou o cursor (o jogo costuma fazer)</summary>
    public static string Clip() {
        RECT c; GetClipCursor(out c);
        int vl = GetSystemMetrics(76), vt = GetSystemMetrics(77), vw = GetSystemMetrics(78), vh = GetSystemMetrics(79);
        bool free = c.L <= vl && c.T <= vt && c.R >= vl + vw && c.B >= vt + vh;
        return "trava=" + Rc(c) + (free ? " livre" : " PRESO");
    }

    public static string Cursor() { POINT p; GetCursorPos(out p); return "cursor=" + p.X + "," + p.Y; }

    /// <summary>Janela da frente: processo, classe, posição, estilos e como ela lida com a escala (0 = ignora, 1 = sistema, 2 = por tela)</summary>
    public static string Foreground() {
        IntPtr h = GetForegroundWindow();
        if (h == IntPtr.Zero) return "frente=nenhuma";
        RECT r; GetWindowRect(h, out r);
        string dpi = "?", aw = "?";
        try { dpi = GetDpiForWindow(h).ToString(); } catch { }
        try { aw = GetAwarenessFromDpiAwarenessContext(GetWindowDpiAwarenessContext(h)).ToString(); } catch { }
        return "frente=" + Proc(h) + "/" + Cls(h) + " " + Rc(r) + " " + (r.R - r.L) + "x" + (r.B - r.T)
            + " estilo=0x" + GetWindowLong(h, -16).ToString("x") + " ex=0x" + GetWindowLong(h, -20).ToString("x") + " dpiJanela=" + dpi + " escala=" + aw;
    }

    /// <summary>Janelas visíveis "sempre por cima" (as de 1 px ficam de fora): quem pode estar na frente do jogo</summary>
    public static string Topmost() {
        List<string> list = new List<string>();
        EnumWindows(delegate (IntPtr h, IntPtr l) {
            if (!IsWindowVisible(h)) return true;
            if ((GetWindowLong(h, -20) & 0x8) == 0) return true;   // WS_EX_TOPMOST
            RECT r; GetWindowRect(h, out r);
            if (r.R - r.L <= 1 || r.B - r.T <= 1) return true;
            list.Add(Proc(h) + "/" + Cls(h) + " " + Rc(r));
            return true;
        }, IntPtr.Zero);
        list.Sort();
        return list.Count == 0 ? "nenhuma" : string.Join(" ; ", list.ToArray());
    }

    /// <summary>Janela principal do notch: WPF (classe HwndWrapper[...]) com o título exato. Só o título casaria com uma pasta "notch" no Explorer (o título não é gravado, só comparado)</summary>
    static IntPtr FindNotch() {
        IntPtr found = IntPtr.Zero;
        EnumWindows(delegate (IntPtr h, IntPtr l) {
            if (!Cls(h).StartsWith("HwndWrapper[", StringComparison.Ordinal)) return true;
            StringBuilder t = new StringBuilder(64);
            GetWindowText(h, t, 64);
            if (t.ToString() != "Notch") return true;
            found = h; return false;
        }, IntPtr.Zero);
        return found;
    }

    /// <summary>O notch: janela principal e janela da reserva de espaço (AppBar) existem?</summary>
    public static string Notch() {
        IntPtr main = FindNotch();
        string a = main == IntPtr.Zero ? "sem janela" : (IsWindowVisible(main) ? "janela visivel" : "janela escondida");
        if (main != IntPtr.Zero) { RECT r; GetWindowRect(main, out r); a += " " + Rc(r); }
        string bar = FindWindow("Notch2DockAppBar", null) != IntPtr.Zero ? "reserva=sim" : "reserva=nao";
        return "notch=" + a + " " + bar;
    }
}
'@

[Probe]::Init()

function Write-Diag([string]$text) {
    [IO.File]::AppendAllText($LOG, ('{0:yyyy-MM-dd HH:mm:ss.fff} {1}{2}' -f (Get-Date), $text, "`r`n"), $UTF8)
}

# "cs2 x1, steam x1": só nomes e quantidades, na lista de processos do sistema
function Get-WatchedProcesses {
    $found = New-Object System.Collections.Generic.List[string]
    foreach ($name in $WATCH_NAMES) {
        $list = [Diagnostics.Process]::GetProcessesByName($name)
        if ($list.Count -gt 0) { $found.Add("$name x$($list.Count)") }
        foreach ($p in $list) { $p.Dispose() }
    }
    if ($found.Count -eq 0) { return 'nenhum' }
    $found -join ', '
}

$os = [Environment]::OSVersion.Version
Write-Diag "INICIO pid=$PID windows=$($os.Major).$($os.Minor).$($os.Build) max=${MaxSeconds}s aposJogo=${AfterGameSeconds}s"

$start = Get-Date
$last = ''
$sawGame = $false
$gameSeenAt = $null
$nextCursor = Get-Date
$reason = 'tempo máximo'

try {
    while ($true) {
        $now = Get-Date
        if (($now - $start).TotalSeconds -ge $MaxSeconds) { $reason = 'tempo máximo'; break }
        if (Test-Path $STOP) { Remove-Item $STOP -ErrorAction SilentlyContinue; $reason = 'arquivo diag-cs.parar'; break }

        $procs = Get-WatchedProcesses
        $gameOn = $procs -match 'cs2'
        if ($gameOn) { $sawGame = $true; $gameSeenAt = $now }
        elseif ($sawGame -and (($now - $gameSeenAt).TotalSeconds -ge $AfterGameSeconds)) { $reason = 'cs2 fechou'; break }

        $state = "$([Probe]::Monitors()) | $([Probe]::Clip()) | $([Probe]::Foreground()) | $([Probe]::Notch()) | processos: $procs | por cima: $([Probe]::Topmost())"
        if ($state -ne $last) {
            Write-Diag "MUDOU $([Probe]::Cursor()) | $state"
            $last = $state
            $nextCursor = $now.AddSeconds($(if ($gameOn) { $CURSOR_GAME_S } else { $CURSOR_IDLE_S }))
        } elseif ($now -ge $nextCursor) {
            Write-Diag $([Probe]::Cursor())
            $nextCursor = $now.AddSeconds($(if ($gameOn) { $CURSOR_GAME_S } else { $CURSOR_IDLE_S }))
        }
        Start-Sleep -Milliseconds $TICK_MS
    }
} catch {
    $reason = "erro: $_"
}
Write-Diag "FIM ($reason)"
$mutex.ReleaseMutex()
