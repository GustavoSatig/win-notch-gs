# Teste do menu e do "Fechar" da bandeja: a espiã (tray-spy.cs), os ícones ao vivo na lista (tray.ps1) e o fechar/forçar com um app falso.
# Nunca usa a classe Shell_TrayWnd nem a mensagem TaskbarCreated: a espiã roda com as classes Notch2TestTray (a espiã) e Notch2TestRealTray (a "bandeja real"
# falsa, que grava os bytes e devolve 7) e avisa os apps com Notch2TestTaskbarCreated. Nenhuma tecla de verdade é apertada (grant desligado).
# O "Fechar" usa uma cópia do powershell.exe com nome próprio rodando fakes\app-bandeja.ps1 (janela escondida que obedece ou ignora o WM_CLOSE).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\bandeja-menu.test.ps1 [-SemCpu]
#        -SemCpu  pula a medida de CPU parada (60 s)
# Sai com código 0 se tudo passou
param([switch]$SemCpu)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:sent = New-Object System.Collections.Generic.List[object]
$script:logs = New-Object System.Collections.Generic.List[string]
$script:calls = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
# Espera a condição (até $ms) e devolve o valor dela
function Wait-For([scriptblock]$cond, [int]$ms = 3000) {
    $until = [Environment]::TickCount + $ms
    do { $v = & $cond; if ($v) { return $v }; Start-Sleep -Milliseconds 25 } while ([Environment]::TickCount -lt $until)
    & $cond
}

# ----- o Windows simulado -----
Add-Type -AssemblyName PresentationFramework, WindowsBase
function Write-NotchLog($msg) { $script:logs.Add([string]$msg) }
function Send-ToUi($msg) { $script:sent.Add($msg) }
function Send-Image($key, $bytes) { }
function Get-AppIconKey($exe) { 'app:exe:' + [IO.Path]::GetFileName($exe).ToLowerInvariant() }
function Set-KeyboardMode { }
function Update-StartApps { }
function Send-Capabilities { $script:calls.Add('Send-Capabilities') }
$script:startApps = @(); $script:imageCache = @{}
$script:notchSettings = $null; $script:gameOn = $false; $script:fullscreen = $false; $script:uiReady = $false; $script:core = $null
$ANTICHEATS = 'faceitclient', 'faceitservice', 'GCAC'
$ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR 'dock.ps1'), [ref]$null, [ref]$null)
$fn = $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-DockPackageFamily' }, $true)[0]
. ([scriptblock]::Create($fn.Extent.Text))
. (Join-Path $HOST_DIR 'tray.ps1')
. (Join-Path $HOST_DIR 'capabilities.ps1')
function Send-Capabilities { $script:calls.Add('Send-Capabilities') }   # depois do capabilities.ps1, que tem a de verdade
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'taskbar.cs')))
# A espiã dos testes: outra classe e outra mensagem; a "bandeja real" é a janela Notch2TestRealTray
$script:traySpyClass = 'Notch2TestTray'; $script:traySpyReal = 'Notch2TestRealTray'; $script:traySpyProduction = $false; $script:trayRefreshMsg = 'Notch2TestTaskbarCreated'
$script:trayGrant = $false
$TRAY_CLOSE_WAIT_MS = 1500

# ----- ferramentas dos testes (C# 5): bandeja real falsa, janela que recebe os cliques, montagem de mensagens -----
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace Notch2Test {
    public static class Rig {
        delegate IntPtr WndProcFn(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct WNDCLASSEX {
            public int cbSize; public uint style; public WndProcFn lpfnWndProc; public int cbClsExtra; public int cbWndExtra;
            public IntPtr hInstance; public IntPtr hIcon; public IntPtr hCursor; public IntPtr hbrBackground;
            public string lpszMenuName; public string lpszClassName; public IntPtr hIconSm;
        }
        [StructLayout(LayoutKind.Sequential)] struct COPYDATA { public IntPtr dwData; public int cbData; public IntPtr lpData; }
        [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam; public IntPtr lParam; public uint time; public int ptX; public int ptY; }
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern ushort RegisterClassEx(ref WNDCLASSEX wc);
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern IntPtr CreateWindowEx(int exStyle, string cls, string title, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr param);
        [DllImport("user32.dll")] static extern IntPtr DefWindowProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] static extern int GetMessage(out MSG msg, IntPtr hwnd, uint min, uint max);
        [DllImport("user32.dll")] static extern bool TranslateMessage(ref MSG msg);
        [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG msg);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool PostThreadMessage(uint thread, uint msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] static extern void PostQuitMessage(int code);
        [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr hwnd);
        [DllImport("user32.dll", SetLastError = true)]
        static extern IntPtr SendMessageTimeout(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam, uint flags, uint timeout, out IntPtr result);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);
        [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterWindowMessage(string name);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);
        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
        [DllImport("kernel32.dll")] static extern IntPtr GetCurrentThread();
        [DllImport("kernel32.dll")] static extern bool QueryThreadCycleTime(IntPtr thread, out ulong cycles);

        /// <summary>Ciclos de CPU por milissegundo desta máquina (a thread gira 300 ms e se mede em ciclos); para pôr os ciclos da espiã em milissegundos</summary>
        public static double CyclesPerMs() {
            var watch = System.Diagnostics.Stopwatch.StartNew();
            ulong a, b;
            QueryThreadCycleTime(GetCurrentThread(), out a);
            double sink = 0;
            while (watch.ElapsedMilliseconds < 300) sink += Math.Sqrt(watch.ElapsedTicks + sink);
            QueryThreadCycleTime(GetCurrentThread(), out b);
            return (b - a) / (double)watch.ElapsedMilliseconds;
        }

        static readonly object sync = new object();
        static WndProcFn proc;
        static readonly HashSet<string> registered = new HashSet<string>();
        static readonly List<byte[]> realCopies = new List<byte[]>();
        static readonly List<long> realKinds = new List<long>();
        static readonly List<string> recvLog = new List<string>();
        static readonly Dictionary<IntPtr, string> roles = new Dictionary<IntPtr, string>();   // janela -> "real" | "recv" | "other"

        static void EnsureClass(string name) {
            lock (sync) {
                if (registered.Contains(name)) return;
                if (proc == null) proc = WndProc;
                var wc = new WNDCLASSEX();
                wc.cbSize = Marshal.SizeOf(typeof(WNDCLASSEX));
                wc.lpfnWndProc = proc;
                wc.hInstance = GetModuleHandle(null);
                wc.lpszClassName = name;
                if (RegisterClassEx(ref wc) == 0 && Marshal.GetLastWin32Error() != 1410) throw new InvalidOperationException("RegisterClassEx " + Marshal.GetLastWin32Error());
                registered.Add(name);
            }
        }

        static IntPtr WndProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam) {
            string role;
            lock (sync) { roles.TryGetValue(hwnd, out role); }
            if (role == "real") {
                if (msg == 0x4A) {   // WM_COPYDATA: grava dwData e os bytes; devolve 7
                    var cd = (COPYDATA)Marshal.PtrToStructure(lParam, typeof(COPYDATA));
                    var bytes = new byte[Math.Max(0, cd.cbData)];
                    if (cd.cbData > 0 && cd.lpData != IntPtr.Zero) Marshal.Copy(cd.lpData, bytes, 0, cd.cbData);
                    lock (sync) { realCopies.Add(bytes); realKinds.Add(cd.dwData.ToInt64()); }
                    return new IntPtr(7);
                }
                if (msg == 0x111 || msg >= 0x400) { lock (sync) { realKinds.Add(-(long)msg); realCopies.Add(new byte[0]); } return new IntPtr(7); }
            } else if (role == "recv") {
                if (msg >= 0x400) lock (sync) { recvLog.Add(msg + ":" + wParam.ToInt64() + ":" + lParam.ToInt64()); }
            }
            return DefWindowProc(hwnd, msg, wParam, lParam);
        }

        // Cria uma janela de topo (WS_POPUP, escondida) numa thread própria com laço de mensagens; devolve o handle
        static long Spawn(string cls, string role, bool topmost) {
            IntPtr result = IntPtr.Zero;
            var ready = new ManualResetEvent(false);
            var t = new Thread(delegate () {
                EnsureClass(cls);
                IntPtr h = CreateWindowEx(topmost ? 0x8 | 0x80 | 0x08000000 : 0x80, cls, "", 0x80000000, 0, 0, 10, 10, IntPtr.Zero, IntPtr.Zero, GetModuleHandle(null), IntPtr.Zero);
                lock (sync) { roles[h] = role; }
                if (topmost) SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x1 | 0x2 | 0x10);
                result = h;
                ready.Set();
                MSG m;
                while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { TranslateMessage(ref m); DispatchMessage(ref m); }
            });
            t.IsBackground = true;
            t.Start();
            ready.WaitOne(3000);
            return result.ToInt64();
        }

        public static long StartReal(string cls) { return Spawn(cls, "real", false); }
        public static long StartRecv() { return Spawn("Notch2TestRecv", "recv", false); }
        public static long TopmostOf(string cls) { return Spawn(cls, "other", true); }   // outra janela da mesma classe, por cima
        public static void Close(long hwnd) { PostMessage((IntPtr)hwnd, 0x10, IntPtr.Zero, IntPtr.Zero); }

        public static long Find(string cls) { return FindWindow(cls, null).ToInt64(); }
        public static long ShellWindow() { return GetShellWindow().ToInt64(); }
        public static long Reg(string name) { return RegisterWindowMessage(name); }

        // O que a "bandeja real" recebeu: quantidade, dwData e bytes (em base64)
        public static int RealCount() { lock (sync) { return realCopies.Count; } }
        public static long RealKind(int i) { lock (sync) { return realKinds[i]; } }
        public static string RealBytes(int i) { lock (sync) { return Convert.ToBase64String(realCopies[i]); } }
        public static void RealClear() { lock (sync) { realCopies.Clear(); realKinds.Clear(); } }

        // O que a janela de teste recebeu de mensagens >= WM_USER ("msg:wParam:lParam")
        public static string[] RecvTake() { lock (sync) { var a = recvLog.ToArray(); recvLog.Clear(); return a; } }
        public static int RecvCount() { lock (sync) { return recvLog.Count; } }

        // Manda um WM_COPYDATA como o Shell_NotifyIcon faz (do mesmo processo, para a janela); devolve a resposta (-1 se não respondeu)
        public static long SendCopyData(long to, long dwData, byte[] bytes, bool nullData) {
            IntPtr mem = IntPtr.Zero, cdp = IntPtr.Zero;
            try {
                if (!nullData && bytes.Length > 0) { mem = Marshal.AllocHGlobal(bytes.Length); Marshal.Copy(bytes, 0, mem, bytes.Length); }
                var cd = new COPYDATA { dwData = (IntPtr)dwData, cbData = nullData ? 0 : bytes.Length, lpData = mem };
                cdp = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(COPYDATA)));
                Marshal.StructureToPtr(cd, cdp, false);
                IntPtr result;
                IntPtr ok = SendMessageTimeout((IntPtr)to, 0x4A, IntPtr.Zero, cdp, 0x2, 5000, out result);
                return ok == IntPtr.Zero ? -1 : result.ToInt64();
            } finally {
                if (mem != IntPtr.Zero) Marshal.FreeHGlobal(mem);
                if (cdp != IntPtr.Zero) Marshal.FreeHGlobal(cdp);
            }
        }

        static void W(byte[] b, int off, uint v) { BitConverter.GetBytes(v).CopyTo(b, off); }

        // SHELLTRAYDATA do Shell_NotifyIcon (handles de 32 bits): assinatura@0, mensagem@4, cbSize@8, hWnd@12, uID@16, flags@20, callback@24, dica@32,
        // estado@288, máscara@292, versão@808, GUID@944; 964 bytes
        public static byte[] Nim(uint message, long hwnd, uint uid, uint flags, uint callback, string tip, uint state, uint mask, uint version, Guid guid, uint signature) {
            var b = new byte[964];
            W(b, 0, signature); W(b, 4, message); W(b, 8, 964); W(b, 12, unchecked((uint)(int)hwnd)); W(b, 16, uid); W(b, 20, flags); W(b, 24, callback);
            var t = Encoding.Unicode.GetBytes(tip ?? "");
            Array.Copy(t, 0, b, 32, Math.Min(t.Length, 254));
            W(b, 288, state); W(b, 292, mask); W(b, 808, version);
            guid.ToByteArray().CopyTo(b, 944);
            return b;
        }

        // Pedido do Shell_NotifyIconGetRect (dwData = 3): assinatura@0, mensagem@4 (1 ou 2), tamanho@8, hWnd@16, uID@20, GUID@24; 40 bytes
        public static byte[] GetRect(uint which, long hwnd, uint uid) {
            var b = new byte[40];
            W(b, 0, 0x34753423); W(b, 4, which); W(b, 8, 32); W(b, 16, unchecked((uint)(int)hwnd)); W(b, 20, uid);
            return b;
        }
    }
}
'@

$rig = [Notch2Test.Rig]
$spyApi = [Notch2.TraySpy.Spy]
$NIF_MESSAGE = 1; $NIF_TIP = 4; $NIF_STATE = 8; $NIF_GUID = 0x20
$SENTINEL = 'ZQX-SENTINELA-91'
$SIG = [uint32]0x34753423
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('notch2-teste-bandeja-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Path $tmp
$fakePids = New-Object System.Collections.Generic.List[int]

function Send-Nim([long]$to, [uint32]$message, [long]$hwnd, [uint32]$uid, [uint32]$flags, [uint32]$callback = 0, [string]$tip = '', [uint32]$state = 0, [uint32]$mask = 0, [uint32]$version = 0, [Guid]$guid = [Guid]::Empty, [uint32]$signature = $SIG) {
    $bytes = $rig::Nim($message, $hwnd, $uid, $flags, $callback, $tip, $state, $mask, $version, $guid, $signature)
    [pscustomobject]@{ Bytes = $bytes; Result = $rig::SendCopyData($to, 1, $bytes, $false) }
}
function Convert-Base64([byte[]]$b) { [Convert]::ToBase64String($b) }
# Espera chegarem $count mensagens na janela de recepção (até $ms) e devolve as que chegaram, tirando-as da fila
function Take-Recv([int]$count, [int]$ms = 1500) { $null = Wait-For { $rig::RecvCount() -ge $count } $ms; @($rig::RecvTake()) }

try {
    # ---------- 1. A espiã (API de C#): ligar, ficar por cima, registrar, repassar ----------
    $realH = $rig::StartReal('Notch2TestRealTray')
    $recvH = $rig::StartRecv()
    Check 'bandeja real falsa e janela de recepção criadas' @(($realH -ne 0), ($recvH -ne 0)) @($true, $true)
    Check 'espiã desligada: nada com a classe de teste de topo' ($rig::Find('Notch2TestTray')) 0
    Check 'espiã desligada: Running falso, IsOnTop falso' @($spyApi::Running, $spyApi::IsOnTop()) @($false, $false)
    $ok = $spyApi::Start('Notch2TestTray', 'Notch2TestRealTray', $false)
    $spyH = $spyApi::Handle()
    Check 'Start liga a espiã' @($ok, $spyApi::Running, ($spyH -ne 0)) @($true, $true, $true)
    Check 'o FindWindow da classe devolve a espiã' ($rig::Find('Notch2TestTray')) $spyH
    Check 'IsOnTop verdadeiro' $spyApi::IsOnTop() $true
    Check 'Start de novo com ela ligada: continua uma só' @($spyApi::Start('Notch2TestTray', 'Notch2TestRealTray', $false), ($spyApi::Handle() -eq $spyH)) @($true, $true)

    # NIM_ADD com mensagem e dica: guardado e repassado igual, devolvendo a resposta da real
    $rev0 = $spyApi::Revision
    $r = Send-Nim $spyH 0 $recvH 7 ($NIF_MESSAGE -bor $NIF_TIP) 0x8005 "dica $SENTINEL"
    Check 'NIM_ADD: devolve a resposta da bandeja real (7)' $r.Result 7
    $snap = @($spyApi::Snapshot())
    Check 'NIM_ADD: um ícone com janela, id, mensagem de retorno, dono e chave' @($snap.Count, $snap[0].Hwnd, $snap[0].Uid, $snap[0].CallbackMessage, $snap[0].Pid, $snap[0].Key) @(1, $recvH, 7, 0x8005, $PID, "h:${recvH}:7")
    Check 'NIM_ADD: a dica ficou na memória (a espiã não a apaga)' $snap[0].Tooltip "dica $SENTINEL"
    Check 'NIM_ADD: a revisão mudou' ($spyApi::Revision -ne $rev0) $true
    Check 'NIM_ADD: a bandeja real recebeu dwData 1 e os mesmos bytes' @($rig::RealCount(), $rig::RealKind(0), ((Convert-Base64 $r.Bytes) -ceq $rig::RealBytes(0))) @(1, 1, $true)

    # NIM_SETVERSION 4
    $r = Send-Nim $spyH 4 $recvH 7 0 -version 4
    Check 'NIM_SETVERSION: versão 4 guardada, repassada' @(@($spyApi::Snapshot())[0].Version, $r.Result, $rig::RealCount()) @(4, 7, 2)

    # NIM_MODIFY só com dica: a mensagem de retorno continua (o campo vem sujo, mas a flag não está ligada)
    $r = Send-Nim $spyH 1 $recvH 7 $NIF_TIP 0x1234 'dica nova'
    $i0 = @($spyApi::Snapshot())[0]
    Check 'NIM_MODIFY só com dica: troca a dica e não mexe na mensagem' @($i0.Tooltip, $i0.CallbackMessage, $i0.Version, $r.Result) @('dica nova', 0x8005, 4, 7)
    $r = Send-Nim $spyH 1 $recvH 7 $NIF_MESSAGE 0x8006 'lixo sem flag'
    $i0 = @($spyApi::Snapshot())[0]
    Check 'NIM_MODIFY só com mensagem: troca a mensagem e não a dica' @($i0.CallbackMessage, $i0.Tooltip) @(0x8006, 'dica nova')
    $null = Send-Nim $spyH 1 $recvH 7 $NIF_MESSAGE 0x8005

    # NIM_MODIFY de ícone que a espiã não conhecia (o app registrou antes dela): entra na lista
    $null = Send-Nim $spyH 1 $recvH 9 ($NIF_MESSAGE -bor $NIF_TIP) 0x8007 'ícone anterior à espiã'
    Check 'NIM_MODIFY de ícone desconhecido entra na lista' (@($spyApi::Snapshot() | Where-Object { $_.Uid -eq 9 }).Count) 1
    $null = Send-Nim $spyH 2 $recvH 9 0

    # Estado escondido (NIS_HIDDEN com máscara): fora do Snapshot; ao mostrar, volta
    $null = Send-Nim $spyH 1 $recvH 7 $NIF_STATE 0 '' 1 1
    Check 'NIS_HIDDEN: fora da lista' @($spyApi::Snapshot()).Count 0
    $null = Send-Nim $spyH 1 $recvH 7 $NIF_STATE 0 '' 0 1
    Check 'sem NIS_HIDDEN: volta com os dados de antes' @(@($spyApi::Snapshot())[0].CallbackMessage, @($spyApi::Snapshot())[0].Version) @(0x8005, 4)

    # Ícone por GUID
    $g = [Guid]'af0adbf8-4b35-4ffd-b1db-18de16abb0f4'
    $null = Send-Nim $spyH 0 $recvH 0 ($NIF_MESSAGE -bor $NIF_GUID) 0x8010 '' 0 0 0 $g
    $byGuid = @($spyApi::Snapshot() | Where-Object { $_.Guid -eq $g.ToString('D') })
    Check 'ícone com GUID: chave g:<guid>' @($byGuid.Count, $byGuid[0].Key) @(1, ('g:' + $g.ToString('D')))
    $null = Send-Nim $spyH 4 $recvH 0 $NIF_GUID 0 '' 0 0 4 $g
    Check 'SETVERSION achando pelo GUID' @($spyApi::Snapshot() | Where-Object { $_.Guid -eq $g.ToString('D') } | ForEach-Object { $_.Version }) @(4)
    $null = Send-Nim $spyH 2 $recvH 0 $NIF_GUID 0 '' 0 0 0 $g
    Check 'NIM_DELETE por GUID: some' @($spyApi::Snapshot() | Where-Object { $_.Guid }).Count 0

    # Lixo: nada quebra, tudo repassado byte a byte devolvendo 7, a lista não muda
    $before = @($spyApi::Snapshot()).Count; $copies = $rig::RealCount(); $others = $spyApi::Stats()[4]
    $bad = Send-Nim $spyH 0 $recvH 33 $NIF_MESSAGE 0x8001 '' 0 0 0 ([Guid]::Empty) ([uint32]3735928559)
    $short = [byte[]]$bad.Bytes[0..19]; $shortR = $rig::SendCopyData($spyH, 1, $short, $false)
    $junk = New-Object byte[] 700; (New-Object Random 5).NextBytes($junk); $junkR = $rig::SendCopyData($spyH, 1, $junk, $false)
    $unknownMsg = Send-Nim $spyH 77 $recvH 34 $NIF_MESSAGE 0x8001
    $other = $rig::SendCopyData($spyH, 99, [byte[]](1..40), $false)
    $appbar = $rig::SendCopyData($spyH, 0, ([byte[]](0..63)), $false)
    $empty = $rig::SendCopyData($spyH, 1, (New-Object byte[] 0), $true)
    Check 'lixo (assinatura errada, curto, aleatório, mensagem 77, dwData 99, AppBar, vazio): todos devolvem 7' @($bad.Result, $shortR, $junkR, $unknownMsg.Result, $other, $appbar, $empty) @(7, 7, 7, 7, 7, 7, 7)
    Check 'lixo: a bandeja real recebeu os 7 pedidos' ($rig::RealCount() - $copies) 7
    Check 'lixo: o curto chegou com 20 bytes e o AppBar com 64, byte a byte' @((@([Convert]::FromBase64String($rig::RealBytes($copies + 1))).Length), (@([Convert]::FromBase64String($rig::RealBytes($copies + 5))).Length), ($rig::RealBytes($copies + 4) -ceq (Convert-Base64 ([byte[]](1..40))))) @(20, 64, $true)
    Check 'lixo: a lista não mudou e as contagens de "outras" subiram' @(@($spyApi::Snapshot()).Count, ($spyApi::Stats()[4] -gt $others)) @($before, $true)

    # NIM_DELETE
    $null = Send-Nim $spyH 2 $recvH 7 0
    Check 'NIM_DELETE: a lista fica vazia' @($spyApi::Snapshot()).Count 0
    $st = $spyApi::Stats()
    Check 'contagens (só números): add 2, modify 6, delete 3, versões 2 ou mais' @(($st[0] -ge 2), ($st[1] -ge 6), ($st[2] -ge 3), ($st[3] -ge 2)) @($true, $true, $true, $true)

    # ---------- 2. Cliques ao app: ordem e parâmetros ----------
    $null = $rig::RecvTake()
    $null = Send-Nim $spyH 0 $recvH 7 $NIF_MESSAGE 0x8005
    $cases = @(
        @{ n = 'v4 direito'; v = 4; kind = 'right'; ev = @(0x204, 0x205, 0x7B) }
        @{ n = 'v4 esquerdo'; v = 4; kind = 'left'; ev = @(0x201, 0x202, 0x400) }
        @{ n = 'v0 direito'; v = 0; kind = 'right'; ev = @(0x204, 0x205) }
        @{ n = 'v0 esquerdo'; v = 0; kind = 'left'; ev = @(0x201, 0x202) }
    )
    foreach ($c in $cases) {
        $sentOk = $spyApi::SendClick($recvH, 7, 0x8005, $c.v, $c.kind, 100, 200, $false)
        $got = Take-Recv $c.ev.Count
        $expected = @(foreach ($e in $c.ev) { if ($c.v -ge 4) { '32773:' + (100 + 200 * 65536) + ':' + ($e + 7 * 65536) } else { '32773:7:' + $e } })
        Check "clique $($c.n): ordem e parâmetros (wParam, lParam)" @($sentOk, ($got -join '|')) @($true, ($expected -join '|'))
    }
    $pure = $spyApi::ClickMessages(0x8005, 7, 4, 'right', 100, 200)
    Check 'ClickMessages (pura): 3 mensagens da versão 4 com posição no wParam' @($pure.Count, $pure[0][0], $pure[0][1], $pure[2][2]) @(3, 0x8005, (100 + 200 * 65536), (0x7B + 7 * 65536))
    Check 'SendClick sem mensagem de retorno ou para janela que não existe: falso' @($spyApi::SendClick($recvH, 7, 0, 4, 'right', 1, 1, $false), $spyApi::SendClick(0x7FFF0, 7, 0x8005, 4, 'right', 1, 1, $false)) @($false, $false)
    Check 'clique para quem não existe não deixou mensagem sobrando' $rig::RecvCount() 0

    # ---------- 3. Âncora do Shell_NotifyIconGetRect ----------
    $rig::RealClear()
    $a1 = $rig::SendCopyData($spyH, 3, $rig::GetRect(1, $recvH, 7), $false)
    Check 'GetRect sem âncora: repassa à bandeja real (7)' @($a1, $rig::RealCount(), $rig::RealKind(0)) @(7, 1, 3)
    $spyApi::SetAnchor($recvH, 7, 100, 200, 140, 260)
    $rig::RealClear()
    $m1 = $rig::SendCopyData($spyH, 3, $rig::GetRect(1, $recvH, 7), $false)
    $m2 = $rig::SendCopyData($spyH, 3, $rig::GetRect(2, $recvH, 7), $false)
    Check 'GetRect com âncora: mensagem 1 = (esquerda, topo), mensagem 2 = (largura, altura); a real nem é consultada' @($m1, $m2, $rig::RealCount()) @((100 + 200 * 65536), (40 + 60 * 65536), 0)
    $other = $rig::SendCopyData($spyH, 3, $rig::GetRect(1, $recvH, 8), $false)
    Check 'GetRect de outro ícone: repassa' $other 7
    Start-Sleep -Milliseconds 5300
    $late = $rig::SendCopyData($spyH, 3, $rig::GetRect(1, $recvH, 7), $false)
    Check 'GetRect depois de 5 s: a âncora vence, repassa' $late 7

    # ---------- 4. Ficar por cima, avisar apps, sumir ----------
    $extra = $rig::TopmostOf('Notch2TestTray')
    $firstAfter = $rig::Find('Notch2TestTray')
    $back = Wait-For { $spyApi::IsOnTop() } 600
    Check 'outra janela da mesma classe por cima: a espiã volta ao topo em até 300 ms (medido com folga)' @(($extra -ne 0), ($firstAfter -ne $spyH), $back) @($true, $true, $true)
    $rig::Close($extra)

    $null = $rig::RecvTake()
    $n = $spyApi::Refresh('Notch2TestTaskbarCreated', 0)
    $msgId = $rig::Reg('Notch2TestTaskbarCreated')
    $got = Take-Recv 1 2000
    Check 'Refresh avisa as janelas de topo: a de recepção recebeu a mensagem registrada' @(($n -ge 1), ($got -contains "${msgId}:0:0")) @($true, $true)
    $none = $spyApi::Refresh('Notch2TestTaskbarCreated', 4)
    Check 'Refresh só de um processo (pid 4, sem janelas): ninguém' $none 0
    $mine = $spyApi::Refresh('Notch2TestTaskbarCreated', $PID)
    Check 'Refresh só do processo do teste: avisa as janelas dele' ($mine -ge 1) $true
    $null = $rig::RecvTake()

    # Parar: some do FindWindow; ligar de novo funciona
    $spyApi::Stop()
    Check 'Stop: o FindWindow da classe devolve 0 e Running é falso' @($rig::Find('Notch2TestTray'), $spyApi::Running) @(0, $false)
    Check 'Stop de novo não dá erro' ($spyApi::Stop()) $null
    Check 'ligar de novo depois de parar' @($spyApi::Start('Notch2TestTray', 'Notch2TestRealTray', $false), ($rig::Find('Notch2TestTray') -eq $spyApi::Handle())) @($true, $true)
    Check 'a lista começa vazia depois de ligar de novo' @($spyApi::Snapshot()).Count 0
    $spyApi::Stop()

    # ---------- 5. Barra do Windows: a espiã não é uma barra ----------
    $spyApi::Start('Notch2TestTray', 'Notch2TestRealTray', $false) | Out-Null
    $bars = [Notch2.Taskbar.Bars]
    Check 'taskbar.cs: a janela do processo do shell é a barra de verdade' $bars::IsRealTray([IntPtr]($rig::ShellWindow())) $true
    Check 'taskbar.cs: janela do próprio processo (como a espiã) não é' $bars::IsRealTray([IntPtr]($spyApi::Handle())) $false
    $spyApi::Stop()

    # ---------- 6. tray.ps1 com a espiã de teste ----------
    $script:capsCache = @{}
    $script:uiReady = $true
    Check 'capacidade trayMenu falsa com a espiã desligada' (Get-OneCapability 'trayMenu') $false
    $script:notchSettings = @{ dock = @{ menuBandeja = $true } }
    Check 'ajuste ligado quer a espiã' (Test-TraySpyWanted $script:notchSettings) $true
    Check 'ajuste desligado não quer a espiã' (Test-TraySpyWanted @{ dock = @{ menuBandeja = $false } }) $false
    Check 'sem o ajuste na config: quer (padrão ligado)' (Test-TraySpyWanted @{ dock = @{} }) $true
    $script:calls.Clear()
    Sync-TraySpy
    Check 'Sync-TraySpy liga a espiã de teste' @((Test-TraySpyRunning), $script:traySpyOn, ($rig::Find('Notch2TestTray') -ne 0)) @($true, $true, $true)
    Check 'ligar a espiã refaz a capacidade e conta à interface' @((Get-OneCapability 'trayMenu'), ($script:calls -contains 'Send-Capabilities')) @($true, $true)
    Invoke-TraySpyRefresh
    Check 'o aviso aos apps loga só texto fixo e número' @($script:logs | Where-Object { $_ -match '^Bandeja: espião ligado, \d+ janelas avisadas$' }).Count 1
    $spyH = $spyApi::Handle()

    # itens: ícone ao vivo casado pelo processo; dica ao vivo vence; UID/IconGuid escolhem entre vários
    $null = Send-Nim $spyH 0 $recvH 7 ($NIF_MESSAGE -bor $NIF_TIP) 0x8005 "ao vivo $SENTINEL"
    $null = Send-Nim $spyH 0 $recvH 11 $NIF_MESSAGE 0x8011
    $guidA = [Guid]'11111111-2222-3333-4444-555555555555'
    $null = Send-Nim $spyH 0 $recvH 0 ($NIF_MESSAGE -bor $NIF_GUID) 0x8012 '' 0 0 0 $guidA
    $null = Send-Nim $spyH 0 $recvH 13 $NIF_TIP 0 'sem mensagem'   # sem NIF_MESSAGE: não dá para clicar
    $U = 'C:\Users\teste\AppData\Local'
    function New-Entry([string]$id, [string]$exe, [bool]$promoted = $false, [string]$tip = '', [long]$uid = -1, [string]$guid = '') {
        $e = New-Object Notch2.Tray.TrayEntry
        $e.Id = $id; $e.Exe = $exe; $e.Tooltip = $tip; $e.Promoted = $promoted; $e.Uid = $uid; $e.IconGuid = $guid
        $e
    }
    function New-Proc([int[]]$pids, [long]$window = 0) { New-Object Notch2.Tray.ProcInfo -Property @{ Pids = $pids; MainWindow = $window } }
    $live = @($spyApi::Snapshot())
    Check 'espiã viu 4 ícones deste processo' $live.Count 4
    $mineProc = New-Proc @($PID)
    $e1 = New-Entry 'e1' "$U\Alpha\alpha.exe" $true 'dica do registro' 7
    $items = @(ConvertTo-TrayItems @($e1) @{ "$U\Alpha\alpha.exe".ToLowerInvariant() = $mineProc } @() $live @())
    Check 'item com ícone ao vivo (UID 7): menu, close e dica ao vivo no lugar da do registro' @($items[0].menu, $items[0].close, $items[0].tooltip, [long]$items[0].live.Uid) @($true, $true, "ao vivo $SENTINEL", 7)
    $e2 = New-Entry 'e2' "$U\Beta\beta.exe" $false '' 11
    $e3 = New-Entry 'e3' "$U\Gama\gama.exe" $false '' -1 '11111111-2222-3333-4444-555555555555'
    $e4 = New-Entry 'e4' "$U\Delta\delta.exe" $false '' 13
    $e5 = New-Entry 'e5' "$U\Epsilon\epsilon.exe" $false
    $procs = @{}
    foreach ($e in $e2, $e3, $e4, $e5) { $procs[([string]$e.Exe).ToLowerInvariant()] = $mineProc }
    $byUid = @(ConvertTo-TrayItems @($e2) $procs @() $live @())
    $byGuidItem = @(ConvertTo-TrayItems @($e3) $procs @() $live @())
    $noCb = @(ConvertTo-TrayItems @($e4) $procs @() @($live | Where-Object { $_.Uid -eq 13 }) @())
    Check 'vários ícones do mesmo processo: o UID do registro escolhe o certo' @([long]$byUid[0].live.Uid, [long]$byUid[0].live.CallbackMessage) @(11, 0x8011)
    Check 'vários ícones: o IconGuid do registro escolhe o certo' @($byGuidItem[0].live.Guid, [long]$byGuidItem[0].live.CallbackMessage) @($guidA.ToString('D'), 0x8012)
    Check 'ícone sem mensagem de retorno: sem menu' @($noCb[0].menu, $noCb[0].live) @($false, $null)
    $semEspia = @(ConvertTo-TrayItems @($e1) @{ "$U\Alpha\alpha.exe".ToLowerInvariant() = $mineProc } @())
    Check 'sem lista ao vivo (espiã desligada): sem menu e com a dica do registro' @($semEspia[0].menu, $semEspia[0].tooltip) @($false, 'dica do registro')
    $semDados = @(ConvertTo-TrayItems @($e5) $procs @() $live @())
    Check 'registro sem UID nem GUID: vale o primeiro ícone do processo com mensagem de retorno' @($semDados[0].menu, [long]$semDados[0].live.CallbackMessage) @($true, 0x8005)
    $foreign = @(ConvertTo-TrayItems @($e5) @{ "$U\Epsilon\epsilon.exe".ToLowerInvariant() = (New-Proc @(1)) } @() $live @())
    Check 'ícones de outro processo não valem para o app' $foreign[0].menu $false

    # Quem pode ser fechado (tabela)
    $W = $env:WINDIR
    # "N|caminho" = pode fechar; "S|caminho" = protegido
    $table = @(
        'N|C:\Program Files\Docker\Docker\Docker Desktop.exe'
        'N|C:\Program Files\Microsoft Teams\ms-teams.exe'
        'N|C:\Users\x\AppData\Local\Programs\Lightshot\Lightshot.exe'
        'N|C:\Program Files\Fortinet\FortiClient\FortiTray.exe'
        'S|C:\x\notch.exe'
        'S|C:\x\Notch2.exe'
        'S|C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
        'S|C:\Program Files\PowerShell\7\pwsh.exe'
        'S|C:\Windows\explorer.exe'
        'S|C:\Windows\System32\msedgewebview2.exe'
        'S|C:\Program Files (x86)\Microsoft\EdgeWebView\Application\msedgewebview2.exe'
        'S|C:\Program Files\FACEIT AC\faceitclient.exe'
        'S|C:\Program Files\FACEIT\FACEIT.exe'
        'S|C:\x\faceitservice.exe'
        'S|C:\Program Files\GCAC\GCAC.exe'
        'S|C:\Program Files\GC\EMAC.exe'
        'S|C:\x\EMACService.exe'
        'S|C:\Program Files\Riot Vanguard\vgc.exe'
        'S|C:\x\EasyAntiCheat_EOS.exe'
        'S|C:\x\BEService.exe'
        "S|$W\System32\SecurityHealthSystray.exe"
    )
    foreach ($row in $table) { $path = $row.Substring(2); Check "protegido? $path" (Test-TrayCloseProtected $path) ($row[0] -eq 'S') }
    Check 'processo do próprio notch ou do WebView2 nunca se fecha' @((Test-TrayCloseProtected 'C:\x\app.exe' @(10, 20) @(20, 99)), (Test-TrayCloseProtected 'C:\x\app.exe' @(10) @(20))) @($true, $false)

    # Plano de abertura: ícone ao vivo clica; tabela dos casos especiais ganha; -Open ignora o ao vivo
    $itemLive = @{ exe = "$U\Alpha\alpha.exe"; hasWindow = $true; window = 100; live = $live[0] }
    Check 'plano com ícone ao vivo: click' (Get-TrayOpenPlan $itemLive).action 'click'
    Check 'plano -Open ignora o ao vivo (janela)' (Get-TrayOpenPlan $itemLive -Open).action 'window'
    Check 'plano sem ícone ao vivo: o de antes (janela)' (Get-TrayOpenPlan @{ exe = "$U\Alpha\alpha.exe"; hasWindow = $true; window = 100 }).action 'window'
    Check 'plano da tabela de casos especiais ganha do ao vivo (Steam abre por URL)' (Get-TrayOpenPlan @{ exe = "$U\Steam\steam.exe"; hasWindow = $true; window = 5; live = $live[0] }).action 'url'
    Check 'plano de app sem janela e sem ícone ao vivo: nada' (Get-TrayOpenPlan @{ exe = "$U\Alpha\alpha.exe"; hasWindow = $false }).action 'none'

    # Lista mandada à interface: menu e close, só ids da última lista
    $script:sent.Clear(); $script:traySig = $null
    $listItems = @($items) + @($byUid) + @($semEspia)
    $listItems[2] = $semEspia[0].Clone(); $listItems[2].id = 'e1-sem'
    Send-TrayItems $listItems $true
    $msg = $script:sent[0]
    $m0 = $msg.items | Where-Object { $_.id -eq 'e1' }
    Check 'mensagem tray: item ao vivo leva menu, close e open click' @($m0.menu, $m0.close, $m0.open) @($true, $true, 'click')
    $m2 = $msg.items | Where-Object { $_.id -eq 'e1-sem' }
    Check 'mensagem tray: item sem espiã leva menu falso' @($m2.menu, $m2.open) @($false, 'none')
    Check 'mensagem tray: nenhum campo interno (pids, live, exe) vai para a interface' (@($msg.items[0].Keys | Where-Object { $_ -in 'pids', 'live', 'exe', 'hwnd', 'liveKey' }).Count) 0
    $script:sent.Clear()
    Send-TrayItems $listItems $true
    Check 'mesma lista de novo: nada é mandado' $script:sent.Count 0
    $toggled = @($listItems | ForEach-Object { $c = $_.Clone(); $c.menu = $false; $c })
    Send-TrayItems $toggled $true
    Check 'o menu mudou: a lista é mandada de novo' $script:sent.Count 1

    # Botão direito: manda o clique com a posição do mouse e deixa a âncora
    function Get-TrayCursor { [pscustomobject]@{ X = 400; Y = 500 } }
    $script:sent.Clear(); $script:traySig = $null
    Send-TrayItems $listItems $true
    $null = $rig::RecvTake(); $script:logs.Clear()
    Invoke-TrayMenu 'e1'
    $got = Take-Recv 2
    Check 'Invoke-TrayMenu (ícone sem versão 4): o app recebe o botão direito' ($got[0]) '32773:7:516'
    $rect = $rig::SendCopyData($spyApi::Handle(), 3, $rig::GetRect(1, $recvH, 7), $false)
    Check 'Invoke-TrayMenu deixa a âncora na posição do mouse (esquerda e topo, folga de 2 px)' $rect (398 + 498 * 65536)
    $null = $rig::RecvTake(); $script:logs.Clear()
    Invoke-TrayMenu 'e1-sem'
    Invoke-TrayMenu 'nao-existe'
    Start-Sleep -Milliseconds 200
    Check 'menu em item sem ao vivo ou fora da lista: nada é mandado, só um aviso no log' @($rig::RecvCount(), ($script:logs | Where-Object { $_ -like 'Bandeja: item*' }).Count) @(0, 2)
    Invoke-TrayOpen 'e1'
    $got = Take-Recv 2
    Check 'Invoke-TrayOpen (plano click): o app recebe o clique esquerdo' @($got[0], $got[1]) @('32773:7:513', '32773:7:514')
    $null = $rig::RecvTake()
    $script:trayInfo['e1'].openPlan = @{ action = 'note' }   # um plano que não faz nada neste teste (sem janela nem abertura de verdade)
    Invoke-TrayOpen 'e1' 'app'
    Start-Sleep -Milliseconds 200
    Check 'Invoke-TrayOpen com mode app e um jeito de abrir o app: não clica no ícone' $rig::RecvCount() 0
    $script:trayInfo['e1'].openPlan = @{ action = 'none' }
    Invoke-TrayOpen 'e1' 'app'
    $got = Take-Recv 2
    Check 'Invoke-TrayOpen com mode app e sem como abrir o app: cai no clique do ícone' @($got[0], $got[1]) @('32773:7:513', '32773:7:514')

    # ---------- 7. Fechar e forçar, com apps falsos ----------
    $psExe = Join-Path $PSHOME 'powershell.exe'
    $conhost = Join-Path $env:WINDIR 'System32\conhost.exe'
    function Start-FakeApp([string]$mode) {
        $name = "fakeband-$mode-" + [Guid]::NewGuid().ToString('N').Substring(0, 6)
        $copy = Join-Path $tmp "$name.exe"
        Copy-Item $psExe $copy
        $ready = Join-Path $tmp "$name.pronto"
        $args2 = @('--headless', "`"$copy`"", '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'fakes\app-bandeja.ps1')`"", '-Modo', $mode, '-Pronto', "`"$ready`"")
        [void](Start-Process -FilePath $conhost -ArgumentList $args2 -WindowStyle Hidden)
        $file = Wait-For { if (Test-Path $ready) { Get-Content $ready -Raw } } 15000
        if (-not $file) { throw "o app falso ($mode) não ficou pronto" }
        $parts = $file.Trim() -split ' '
        $fakePids.Add([int]$parts[0])
        [pscustomobject]@{ Exe = $copy; Pid = [int]$parts[0]; Hwnd = [long]$parts[1] }
    }
    function Set-Info([string]$id, $fake, [bool]$close = $true) { $script:trayInfo[$id] = @{ exe = $fake.Exe; pids = [int[]]@($fake.Pid); liveKey = $null; menu = $false; close = $close; openPlan = @{ action = 'none' } } }
    function Pump-Closing([int]$ms = 6000) { $until = [Environment]::TickCount + $ms; while ([Environment]::TickCount -lt $until) { if (-not (Update-TrayClosing)) { break }; Start-Sleep -Milliseconds 100 } }
    function States([string]$id) { @($script:sent | Where-Object { $_.type -eq 'trayCloseState' -and $_.id -eq $id } | ForEach-Object { $_.state }) }

    $obey = Start-FakeApp 'obedecer'
    $ignore = Start-FakeApp 'ignorar'
    Check 'apps falsos rodando (nomes de .exe próprios, com janela)' @(($null -ne (Get-Process -Id $obey.Pid -ErrorAction SilentlyContinue)), ($null -ne (Get-Process -Id $ignore.Pid -ErrorAction SilentlyContinue))) @($true, $true)
    $fresh = Get-TrayFreshPids $obey.Exe
    Check 'processos de hoje do .exe: só o do app falso (e nunca os do notch)' @($fresh) @($obey.Pid)

    $script:sent.Clear(); $script:trayClosing = @{}
    Set-Info 'obey' $obey; Set-Info 'ignore' $ignore
    Start-TrayClose 'obey'
    Pump-Closing
    Check 'fechar app que obedece: closing e depois closed' (States 'obey') @('closing', 'closed')
    Check 'o app que obedeceu saiu' (Wait-For { $null -eq (Get-Process -Id $obey.Pid -ErrorAction SilentlyContinue) } 3000) $true

    $script:sent.Clear()
    Start-TrayClose 'ignore'
    Pump-Closing 5000
    Check 'fechar app que ignora o WM_CLOSE: closing e, passada a espera, stuck' (States 'ignore') @('closing', 'stuck')
    Check 'o app que ignorou continua rodando' ($null -ne (Get-Process -Id $ignore.Pid -ErrorAction SilentlyContinue)) $true
    $script:sent.Clear()
    Start-TrayKill 'ignore'
    Pump-Closing
    Check 'forçar depois do stuck: closing e closed' (States 'ignore') @('closing', 'closed')
    Check 'o app foi encerrado' (Wait-For { $null -eq (Get-Process -Id $ignore.Pid -ErrorAction SilentlyContinue) } 3000) $true

    # Recusas
    $guard = Start-FakeApp 'ignorar'
    $script:sent.Clear(); $script:trayClosing = @{}
    Set-Info 'guard' $guard
    Start-TrayKill 'guard'
    Check 'forçar sem ter ficado stuck: recusado, o app continua' @((States 'guard'), ($null -ne (Get-Process -Id $guard.Pid -ErrorAction SilentlyContinue))) @('refused', $true)
    $script:sent.Clear()
    Start-TrayClose 'guard'
    Pump-Closing 5000
    $script:trayClosing['guard'].stuckAt = [Environment]::TickCount - 61000
    $script:sent.Clear()
    Start-TrayKill 'guard'
    Check 'forçar depois de mais de 60 s do stuck: recusado' @((States 'guard'), ($null -ne (Get-Process -Id $guard.Pid -ErrorAction SilentlyContinue))) @('refused', $true)
    $script:sent.Clear(); $script:trayClosing = @{}
    Set-Info 'protegido' $guard $false
    Start-TrayClose 'protegido'
    Start-TrayKill 'protegido'
    Check 'item protegido (close falso): fechar e forçar recusados e o app continua' (@(States 'protegido') + @($null -ne (Get-Process -Id $guard.Pid -ErrorAction SilentlyContinue))) @('refused', 'refused', $true)
    $script:sent.Clear(); $script:logs.Clear()
    Start-TrayClose 'fora-da-lista'
    Start-TrayKill 'fora-da-lista'
    Check 'id fora da última lista (fechar e forçar): nada é mandado, só um aviso no log de cada' @($script:sent.Count, @($script:logs | Where-Object { $_ -like 'Bandeja: item fora da última lista' }).Count) @(0, 2)
    Stop-Process -Id $guard.Pid -Force -ErrorAction SilentlyContinue

    # A mensagem que a interface manda chega às funções
    $script:sent.Clear(); $script:trayClosing = @{}
    $obey2 = Start-FakeApp 'obedecer'
    Set-Info 'viaMsg' $obey2
    Invoke-TrayAction ([pscustomobject]@{ type = 'trayClose'; id = 'viaMsg' })
    Pump-Closing
    Check 'Invoke-TrayAction trayClose fecha o app' (States 'viaMsg') @('closing', 'closed')

    # ---------- 8. Desligar ----------
    $script:calls.Clear()
    $script:notchSettings = @{ dock = @{ menuBandeja = $false } }
    Sync-TraySpy
    Check 'ajuste desligado: a espiã é destruída e a capacidade some' @((Test-TraySpyRunning), ($rig::Find('Notch2TestTray')), (Get-OneCapability 'trayMenu'), ($script:calls -contains 'Send-Capabilities')) @($false, 0, $false, $true)
    Check 'sem espiã não há lista ao vivo nem revisão' @(@(Get-TrayLive).Count, (Get-TrayLiveRevision)) @(0, -1)
    Sync-TraySpy; $script:notchSettings = @{ dock = @{ menuBandeja = $true } }; Sync-TraySpy
    Check 'ligar de novo pelo ajuste' (Test-TraySpyRunning) $true
    Stop-TrayWatch
    Check 'Stop-TrayWatch (fechar o notch) também desliga a espiã' @((Test-TraySpyRunning), ($rig::Find('Notch2TestTray'))) @($false, 0)

    # Privacidade: a dica de teste nunca vai para o log
    Check 'a dica sentinela nunca aparece no log' (@($script:logs | Where-Object { $_ -like "*$SENTINEL*" }).Count) 0
    Check 'o log só tem textos fixos da bandeja' (@($script:logs | Where-Object { $_ -notmatch '^Bandeja' }).Count) 0

    # ---------- 9. CPU com a espiã parada ----------
    # Mede só a thread da espiã (ciclos de CPU dela, em ms pela calibração da máquina): o resto do processo do teste tem o consumo dele
    # Parada ela gasta perto de 30 ms por minuto; o limite é o dobro, para a variação da máquina não reprovar
    if (-not $SemCpu) {
        $perMs = $rig::CyclesPerMs()
        $spyApi::Start('Notch2TestTray', 'Notch2TestRealTray', $false) | Out-Null
        Start-Sleep -Seconds 1
        $c0 = $spyApi::ThreadCycles()
        Start-Sleep -Seconds 60
        $used = ($spyApi::ThreadCycles() - $c0) / $perMs
        $spyApi::Stop()
        Check "CPU parada por 60 s: a thread da espiã usa no máximo 0,1% de um núcleo (60 ms; usou $([math]::Round($used, 1)) ms)" ($used -le 60) $true
    }
} finally {
    try { $spyApi::Stop() } catch {}
    foreach ($fakePid in $fakePids) { Stop-Process -Id $fakePid -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 300
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

if ($script:failures -gt 0) { Write-Host "`n$($script:failures) FALHA(S)" -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo."
