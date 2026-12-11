// Espiã da bandeja do Windows: uma janela da classe Shell_TrayWnd que fica por cima da barra real, escuta o que os apps mandam
// para a bandeja (Shell_NotifyIcon) e repassa tudo à bandeja real. Assim o notch sabe, de cada ícone, a janela do app, o id,
// a mensagem de retorno e a versão, e consegue mandar o clique do mouse ao app (abre o menu nativo dele).
// Só P/Invoke: nada de DLL, injeção ou gancho. Compila no Add-Type do PowerShell 5.1 (C# 5). Não depende de outro arquivo do host.
//
// Regras:
// - O repasse é sempre completo: o que a espiã não entende vai igual à bandeja real (SendMessageTimeout, 3 s) e a resposta dela volta ao app.
//   Sem bandeja real (Explorer reiniciando) a resposta é 1 (sucesso).
// - A janela de mensagens roda numa thread própria e o WndProc nunca chama PowerShell nem trava esperando o notch.
// - Dica (tooltip) e caminho de quem quer que seja ficam só na memória desta classe; nada vai para log.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Threading;

namespace Notch2.TraySpy {
    /// <summary>Um ícone que um app registrou na bandeja (visto pela espiã)</summary>
    public class LiveIcon {
        public long Hwnd;              // janela do app que recebe as mensagens do ícone
        public uint Uid;               // id do ícone dentro da janela
        public uint CallbackMessage;   // mensagem que o app recebe nos cliques (0 = o app não pediu)
        public int Version;            // NIM_SETVERSION (0 = antigo, 3, 4)
        public string Guid;            // "" se o ícone não foi registrado por GUID
        public int Pid;                // processo dono da janela
        public string Tooltip;         // dica do ícone ("" se não tem)
        public string Key;             // identidade: "g:<guid>" ou "h:<hwnd>:<uid>"
        public bool Hidden;            // NIS_HIDDEN: o app escondeu o ícone (fora do Snapshot)
    }

    public static class Spy {
        delegate IntPtr WndProcFn(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
        delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct WNDCLASSEX {
            public int cbSize; public uint style; public WndProcFn lpfnWndProc; public int cbClsExtra; public int cbWndExtra;
            public IntPtr hInstance; public IntPtr hIcon; public IntPtr hCursor; public IntPtr hbrBackground;
            public string lpszMenuName; public string lpszClassName; public IntPtr hIconSm;
        }
        [StructLayout(LayoutKind.Sequential)] struct COPYDATA { public IntPtr dwData; public int cbData; public IntPtr lpData; }
        [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam; public IntPtr lParam; public uint time; public int ptX; public int ptY; }
        [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
        [StructLayout(LayoutKind.Sequential)] struct FOCUS_MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Sequential)] struct FOCUS_KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Explicit)] struct FOCUS_UNION { [FieldOffset(0)] public FOCUS_MOUSEINPUT mi; [FieldOffset(0)] public FOCUS_KEYBDINPUT ki; }
        [StructLayout(LayoutKind.Sequential)] struct FOCUS_INPUT { public uint type; public FOCUS_UNION u; }

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern ushort RegisterClassEx(ref WNDCLASSEX wc);
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern IntPtr CreateWindowEx(int exStyle, string cls, string title, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr param);
        [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr hwnd);
        [DllImport("user32.dll")] static extern IntPtr DefWindowProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] static extern int GetMessage(out MSG msg, IntPtr hwnd, uint min, uint max);
        [DllImport("user32.dll")] static extern bool TranslateMessage(ref MSG msg);
        [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG msg);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool SendNotifyMessage(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll", SetLastError = true)]
        static extern IntPtr SendMessageTimeout(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam, uint flags, uint timeout, out IntPtr result);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT r);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr lParam);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder text, int max);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);
        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
        [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
        [DllImport("user32.dll")] static extern IntPtr SetTimer(IntPtr hwnd, IntPtr id, uint ms, IntPtr proc);
        [DllImport("user32.dll")] static extern bool InSendMessage();
        [DllImport("user32.dll")] static extern bool KillTimer(IntPtr hwnd, IntPtr id);
        [DllImport("user32.dll")] static extern IntPtr LoadCursor(IntPtr instance, IntPtr name);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterWindowMessage(string name);
        [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
        [DllImport("user32.dll")] static extern uint SendInput(uint count, FOCUS_INPUT[] inputs, int size);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);
        [DllImport("kernel32.dll")] static extern int GetCurrentProcessId();
        [DllImport("kernel32.dll")] static extern int GetCurrentThreadId();
        [DllImport("kernel32.dll")] static extern IntPtr OpenThread(uint access, bool inherit, int threadId);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll")] static extern bool QueryThreadCycleTime(IntPtr thread, out ulong cycles);

        const uint WM_CREATE = 0x01, WM_DESTROY = 0x02, WM_WINDOWPOSCHANGING = 0x46, WM_COPYDATA = 0x4A, WM_MOUSEACTIVATE = 0x21,
                   WM_COMMAND = 0x111, WM_TIMER = 0x113, WM_ACTIVATEAPP = 0x1C, WM_CLOSE = 0x10, WM_USER = 0x400, WM_CONTEXTMENU = 0x7B,
                   WM_LBUTTONDOWN = 0x201, WM_LBUTTONUP = 0x202, WM_RBUTTONDOWN = 0x204, WM_RBUTTONUP = 0x205, NIN_SELECT = 0x400;
        const uint WM_USER_PRIVATE_POST = WM_USER + 372;   // o Explorer usa esta; vai por PostMessage (SendMessage esperaria a resposta)
        const int EX_STYLE = 0x8 | 0x80 | 0x08000000;      // TOPMOST | TOOLWINDOW | NOACTIVATE
        const uint WS_POPUP = 0x80000000, WS_CHILD = 0x40000000, WS_CLIPSIBLINGS = 0x04000000;
        const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOACTIVATE = 0x10, SWP_SHOWWINDOW = 0x40;
        const uint SMTO_ABORTIFHUNG = 0x2;
        const uint SIGNATURE = 0x34753423;                 // assinatura do SHELLTRAYDATA
        const uint NIM_ADD = 0, NIM_MODIFY = 1, NIM_DELETE = 2, NIM_SETVERSION = 4;
        const uint NIF_MESSAGE = 0x1, NIF_TIP = 0x4, NIF_STATE = 0x8, NIF_GUID = 0x20;
        const uint NIS_HIDDEN = 0x1;
        const int OFF_HWND = 12, OFF_UID = 16, OFF_FLAGS = 20, OFF_CALLBACK = 24, OFF_TIP = 32, OFF_STATE = 288, OFF_VERSION = 808, OFF_GUID = 944;   // dentro do SHELLTRAYDATA (handles de 32 bits)
        const int TIP_CHARS = 128, MIN_NIM_BYTES = 28;
        const int FORWARD_TIMEOUT_MS = 3000, TIMER_MS = 250, CLEAN_EVERY_TICKS = 20, ANCHOR_TTL_MS = 5000, MAX_ICONS = 512, REAL_RETRY_MS = 1000, MAX_SAME_CLASS = 64;
        static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        static readonly IntPtr HWND_BOTTOM = new IntPtr(1);
        static volatile bool yielding;   // o próprio notch está falando com a barra real (reserva do dock): a espiã sai da frente
        static readonly IntPtr FOCUS_SELF_MAGIC = new IntPtr(0x4E57534B);   // marca das teclas injetadas pelo notch (o gancho da tecla Win ignora)
        const int FOCUS_VK_MENU = 0x12, FOCUS_VK_NONE = 0xE8, FOCUS_ALT_WAIT_MS = 50;

        static readonly object sync = new object();
        static readonly List<LiveIcon> icons = new List<LiveIcon>();
        static WndProcFn proc;                  // guardado: o coletor de lixo não pode levar o callback
        static bool classesRegistered;
        static Thread thread;
        static ManualResetEvent ready;
        static IntPtr spyWnd, notifyWnd, realCache;
        static string spyClass = "", realClass = "", notifyClass = "";
        static bool production;                 // true = Shell_TrayWnd de verdade (a bandeja real é a do processo do Explorer)
        static volatile int revision;
        static volatile bool running;
        static volatile bool explorerRestarted;
        static uint taskbarCreated;
        static RECT lastRect;
        static int ticks, realSearchAt;
        static IntPtr threadHandle;
        static long anchorHwnd, anchorAt;
        static uint anchorUid;
        static int[] anchorRect;
        static int statAdd, statModify, statDelete, statVersion, statOther, statForwardFail;
        static readonly List<string> trace = new List<string>();
        /// <summary>Só testes: guarda (só números) o que chega em dwData = 3 e 0 para conferir o formato</summary>
        public static bool Trace;

        /// <summary>true enquanto a janela espiã existe</summary>
        public static bool Running { get { return running; } }

        /// <summary>Muda a cada alteração da lista de ícones</summary>
        public static int Revision { get { return revision; } }

        /// <summary>true uma vez depois que a bandeja real avisou "TaskbarCreated" (Explorer reiniciou)</summary>
        public static bool TakeExplorerRestarted() { bool r = explorerRestarted; explorerRestarted = false; return r; }

        static Dispatcher restartDispatcher;
        static Action restartCallback;
        /// <summary>Quem avisa quando o Explorer reinicia (TaskbarCreated): o callback roda sempre pelo dispatcher, nunca na thread da espiã.
        /// Sem polling: o host não precisa perguntar de tempos em tempos. null desliga o aviso</summary>
        public static void SetRestartCallback(Dispatcher dispatcher, Action callback) {
            lock (sync) { restartDispatcher = callback == null ? null : dispatcher; restartCallback = callback; }
        }
        static void NotifyRestarted() {
            Dispatcher d; Action cb;
            lock (sync) { d = restartDispatcher; cb = restartCallback; }
            if (d != null && cb != null) { try { d.BeginInvoke(cb); } catch { } }
        }

        /// <summary>Contagens (só números): adicionados, modificados, apagados, versões, outras mensagens, repasses sem resposta</summary>
        public static int[] Stats() { return new int[] { statAdd, statModify, statDelete, statVersion, statOther, statForwardFail }; }

        /// <summary>Só testes: linhas de diagnóstico guardadas (esvazia a lista)</summary>
        public static string[] TakeTrace() {
            lock (sync) { var a = trace.ToArray(); trace.Clear(); return a; }
        }

        /// <summary>Liga a espiã como a Shell_TrayWnd de verdade (a bandeja real é a do processo do Explorer)</summary>
        public static bool Start() { return Start("Shell_TrayWnd", "Shell_TrayWnd", true); }

        /// <summary>Liga a espiã com classe e bandeja real escolhidas (testes usam classes próprias). production: a real é só a do Explorer</summary>
        public static bool Start(string className, string realClassName, bool isProduction) {
            lock (sync) {
                if (running) return true;
                spyClass = className; realClass = realClassName; production = isProduction;
                notifyClass = className == "Shell_TrayWnd" ? "TrayNotifyWnd" : className + "Notify";
                realCache = IntPtr.Zero;
                realSearchAt = Environment.TickCount - REAL_RETRY_MS;
                icons.Clear();
                revision++;
            }
            ready = new ManualResetEvent(false);
            thread = new Thread(Loop);
            thread.IsBackground = true;
            thread.SetApartmentState(ApartmentState.STA);
            thread.Start();
            if (!ready.WaitOne(3000)) return false;
            return running;
        }

        /// <summary>Desliga: destrói a janela (o FindWindow volta a achar só a bandeja real)</summary>
        public static void Stop() {
            Thread t;
            IntPtr w;
            lock (sync) { t = thread; w = spyWnd; }
            if (!running || t == null) return;
            PostMessage(w, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
            if (!t.Join(3000)) { try { t.Abort(); } catch { } }
            running = false;
        }

        /// <summary>A espiã é a primeira Shell_TrayWnd da ordem Z (é a que o Shell_NotifyIcon acha)?</summary>
        /// <summary>Sai da frente (on = true) enquanto o notch chama SHAppBarMessage: a reserva do dock vai direto ao Explorer,
        /// que não aceita o pedido repassado pela espiã. on = false volta ao topo.</summary>
        public static void Yield(bool on) {
            IntPtr me = spyWnd;
            yielding = on;
            if (me == IntPtr.Zero) return;
            SetWindowPos(me, on ? HWND_BOTTOM : HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        }
        public static bool IsOnTop() {
            return running && FindWindow(spyClass, null) == spyWnd;
        }

        /// <summary>Só testes: ciclos de CPU gastos até agora pela thread da espiã (0 = desligada)</summary>
        public static ulong ThreadCycles() {
            IntPtr h = threadHandle;
            ulong cycles;
            return running && h != IntPtr.Zero && QueryThreadCycleTime(h, out cycles) ? cycles : 0;
        }

        /// <summary>Janela da própria espiã (0 = desligada)</summary>
        public static long Handle() { return running ? spyWnd.ToInt64() : 0; }

        /// <summary>Cópia dos ícones vistos até agora (sem os escondidos)</summary>
        public static LiveIcon[] Snapshot() {
            lock (sync) {
                var list = new List<LiveIcon>();
                foreach (var i in icons) if (!i.Hidden) list.Add(Copy(i));
                return list.ToArray();
            }
        }

        static LiveIcon Copy(LiveIcon i) {
            return new LiveIcon { Hwnd = i.Hwnd, Uid = i.Uid, CallbackMessage = i.CallbackMessage, Version = i.Version, Guid = i.Guid, Pid = i.Pid, Tooltip = i.Tooltip, Key = i.Key, Hidden = i.Hidden };
        }

        /// <summary>Apaga tudo que a espiã sabe dos ícones (depois do Explorer reiniciar, os apps registram de novo)</summary>
        public static void Clear() {
            lock (sync) { if (icons.Count > 0) { icons.Clear(); revision++; } }
        }

        // ---------- Thread da janela ----------

        static void EnsureClasses() {
            if (classesRegistered) return;
            proc = WndProc;
            taskbarCreated = RegisterWindowMessage("TaskbarCreated");
            classesRegistered = true;
        }

        static void RegisterOne(string name) {
            var wc = new WNDCLASSEX();
            wc.cbSize = Marshal.SizeOf(typeof(WNDCLASSEX));
            wc.lpfnWndProc = proc;
            wc.hInstance = GetModuleHandle(null);
            wc.hCursor = LoadCursor(IntPtr.Zero, new IntPtr(32512));   // seta comum
            wc.lpszClassName = name;
            if (RegisterClassEx(ref wc) == 0 && Marshal.GetLastWin32Error() != 1410) throw new InvalidOperationException("RegisterClassEx: " + Marshal.GetLastWin32Error());   // 1410 = já registrada
        }

        static void Loop() {
            try {
                EnsureClasses();
                RegisterOne(spyClass);
                RegisterOne(notifyClass);
                IntPtr inst = GetModuleHandle(null);
                RECT r = new RECT();
                IntPtr real = FindReal();
                if (real != IntPtr.Zero) GetWindowRect(real, out r);
                if (r.Right <= r.Left || r.Bottom <= r.Top) { r.Left = 0; r.Top = 0; r.Right = 1; r.Bottom = 1; }
                lastRect = r;
                IntPtr w = CreateWindowEx(EX_STYLE, spyClass, "", WS_POPUP, r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top, IntPtr.Zero, IntPtr.Zero, inst, IntPtr.Zero);
                if (w == IntPtr.Zero) throw new InvalidOperationException("CreateWindowEx: " + Marshal.GetLastWin32Error());
                spyWnd = w;
                notifyWnd = CreateWindowEx(0, notifyClass, "", WS_CHILD | WS_CLIPSIBLINGS, 0, 0, r.Right - r.Left, r.Bottom - r.Top, w, IntPtr.Zero, inst, IntPtr.Zero);
                SetWindowPos(w, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
                SetTimer(w, new IntPtr(1), TIMER_MS, IntPtr.Zero);
                threadHandle = OpenThread(0x0800, false, GetCurrentThreadId());   // 0x0800 = THREAD_QUERY_LIMITED_INFORMATION
                running = true;
                ready.Set();
                MSG m;
                while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { TranslateMessage(ref m); DispatchMessage(ref m); }
            } catch { } finally {
                running = false;
                IntPtr h = threadHandle;
                threadHandle = IntPtr.Zero;
                if (h != IntPtr.Zero) CloseHandle(h);
                ready.Set();
            }
        }

        // ---------- Bandeja real ----------

        static string ClassOf(IntPtr h) {
            var sb = new StringBuilder(64);
            GetClassName(h, sb, 64);
            return sb.ToString();
        }

        static int PidOf(IntPtr h) {
            int pid;
            GetWindowThreadProcessId(h, out pid);
            return pid;
        }

        static int ShellPid() {
            IntPtr shell = GetShellWindow();
            return shell == IntPtr.Zero ? 0 : PidOf(shell);
        }

        // Bandeja real: outra janela da mesma classe (na produção: a do processo do Explorer). Guarda o resultado até a janela sumir
        // throttled (o timer): sem bandeja real (Explorer parado), procura só a cada REAL_RETRY_MS; a busca de um repasse nunca espera
        static IntPtr FindReal() { return FindReal(false); }

        static IntPtr FindReal(bool throttled) {
            IntPtr cached = realCache;
            if (cached != IntPtr.Zero && IsWindow(cached) && cached != spyWnd) return cached;
            if (throttled && unchecked(Environment.TickCount - realSearchAt) < REAL_RETRY_MS) return IntPtr.Zero;
            int shellPid = production ? ShellPid() : 0;
            IntPtr found = IntPtr.Zero;
            IntPtr me = spyWnd;
            IntPtr h = IntPtr.Zero;
            for (int n = 0; n < MAX_SAME_CLASS; n++) {   // só as janelas da classe (a comparação é do sistema, sem varrer e nomear todas)
                h = FindWindowEx(IntPtr.Zero, h, realClass, null);
                if (h == IntPtr.Zero) break;
                if (h == me) continue;
                if (production && (shellPid == 0 || PidOf(h) != shellPid)) continue;
                found = h;
                break;
            }
            realCache = found;
            if (found == IntPtr.Zero) realSearchAt = Environment.TickCount;
            return found;
        }

        // Manda a mensagem igual à bandeja real e devolve a resposta dela; sem bandeja real, 1
        static IntPtr Forward(uint msg, IntPtr wParam, IntPtr lParam) {
            IntPtr real = FindReal();
            if (real == IntPtr.Zero) return new IntPtr(1);
            IntPtr result;
            IntPtr ok = SendMessageTimeout(real, msg, wParam, lParam, SMTO_ABORTIFHUNG, FORWARD_TIMEOUT_MS, out result);
            if (ok == IntPtr.Zero) { statForwardFail++; return IntPtr.Zero; }
            return result;
        }

        // ---------- Mensagens ----------

        static IntPtr WndProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam) {
            try {
                if (hwnd == notifyWnd || hwnd != spyWnd || spyWnd == IntPtr.Zero) return DefWindowProc(hwnd, msg, wParam, lParam);
                switch (msg) {
                    case WM_COPYDATA: return OnCopyData(wParam, lParam);
                    case WM_MOUSEACTIVATE: return new IntPtr(3);   // MA_NOACTIVATE
                    case WM_WINDOWPOSCHANGING: {
                        int flagsAt = IntPtr.Size * 2 + 16;        // WINDOWPOS: hwnd, hwndInsertAfter, x, y, cx, cy, flags
                        int flags = Marshal.ReadInt32(lParam, flagsAt);
                        if ((flags & SWP_SHOWWINDOW) != 0) Marshal.WriteInt32(lParam, flagsAt, flags & ~(int)SWP_SHOWWINDOW);   // nunca aparece
                        return DefWindowProc(hwnd, msg, wParam, lParam);
                    }
                    case WM_TIMER: OnTimer(); return IntPtr.Zero;
                    case WM_CLOSE: DestroyWindow(hwnd); return IntPtr.Zero;
                    case WM_DESTROY: KillTimer(hwnd, new IntPtr(1)); spyWnd = IntPtr.Zero; PostQuitMessage(); return IntPtr.Zero;
                    case WM_COMMAND:
                    case WM_ACTIVATEAPP: return InSendMessage() ? Forward(msg, wParam, lParam) : DefWindowProc(hwnd, msg, wParam, lParam);   // só o que outro processo mandou
                }
                if (taskbarCreated != 0 && msg == taskbarCreated) { explorerRestarted = true; realCache = IntPtr.Zero; NotifyRestarted(); return IntPtr.Zero; }   // não é repassado
                if (msg == WM_USER_PRIVATE_POST) {
                    IntPtr real = FindReal();
                    if (real != IntPtr.Zero) PostMessage(real, msg, wParam, lParam);
                    return IntPtr.Zero;
                }
                if (msg > WM_USER && msg < 0xC000) return Forward(msg, wParam, lParam);   // mensagens privadas do Shell
            } catch { }
            return DefWindowProc(hwnd, msg, wParam, lParam);
        }

        [DllImport("user32.dll")] static extern void PostQuitMessage(int code);
        static void PostQuitMessage() { PostQuitMessage(0); }

        static IntPtr OnCopyData(IntPtr wParam, IntPtr lParam) {
            long kind = -1;
            try {
                COPYDATA cd = (COPYDATA)Marshal.PtrToStructure(lParam, typeof(COPYDATA));
                kind = cd.dwData.ToInt64();
                if (kind == 1) { try { Learn(cd); } catch { } }
                else if (kind == 3) {
                    IntPtr answer;
                    if (TryAnswerRect(cd, out answer)) return answer;
                    statOther++;
                    if (Trace) TraceRaw(kind, cd);
                } else {
                    statOther++;
                    if (Trace) TraceRaw(kind, cd);
                }
            } catch { statOther++; }
            IntPtr result = Forward(WM_COPYDATA, wParam, lParam);
            if (Trace && kind == 3) lock (sync) { if (trace.Count < 200) trace.Add("rect result=" + result.ToInt64()); }
            return result;
        }

        static void TraceRaw(long kind, COPYDATA cd) {
            var sb = new StringBuilder();
            sb.Append("dwData=").Append(kind).Append(" cb=").Append(cd.cbData).Append(" ints:");
            int n = Math.Min(cd.cbData / 4, 16);
            for (int i = 0; i < n; i++) sb.Append(' ').Append(Marshal.ReadInt32(cd.lpData, i * 4));
            lock (sync) { if (trace.Count < 200) trace.Add(sb.ToString()); }
        }

        static int ReadInt(COPYDATA cd, int off) {
            return off + 4 <= cd.cbData ? Marshal.ReadInt32(cd.lpData, off) : 0;
        }

        // Handle de 32 bits do SHELLTRAYDATA -> 64 bits com extensão de sinal
        static long ReadHandle(COPYDATA cd, int off) { return (long)ReadInt(cd, off); }

        static string ReadTip(COPYDATA cd) {
            int max = Math.Min(TIP_CHARS, (cd.cbData - OFF_TIP) / 2);
            if (max <= 0) return "";
            var chars = new char[max];
            int n = 0;
            for (; n < max; n++) {
                char c = (char)Marshal.ReadInt16(cd.lpData, OFF_TIP + n * 2);
                if (c == '\0') break;
                chars[n] = c;
            }
            return new string(chars, 0, n);
        }

        static string ReadGuid(COPYDATA cd) {
            if (cd.cbData < OFF_GUID + 16) return "";
            var bytes = new byte[16];
            Marshal.Copy(new IntPtr(cd.lpData.ToInt64() + OFF_GUID), bytes, 0, 16);
            var g = new Guid(bytes);
            return g == Guid.Empty ? "" : g.ToString("D");
        }

        static string KeyOf(long hwnd, uint uid, string guid) {
            return guid.Length > 0 ? "g:" + guid : "h:" + hwnd + ":" + uid;
        }

        static LiveIcon Find(long hwnd, uint uid, string guid) {
            if (guid.Length > 0) foreach (var i in icons) if (i.Guid == guid) return i;
            foreach (var i in icons) if (i.Hwnd == hwnd && i.Uid == uid) return i;
            return null;
        }

        // dwData = 1: Shell_NotifyIcon. Só lê; o repasse é feito pelo chamador
        static void Learn(COPYDATA cd) {
            if (cd.cbData < MIN_NIM_BYTES || (uint)ReadInt(cd, 0) != SIGNATURE) { statOther++; return; }
            uint message = (uint)ReadInt(cd, 4);
            long hwnd = ReadHandle(cd, OFF_HWND);
            uint uid = (uint)ReadInt(cd, OFF_UID);
            uint flags = (uint)ReadInt(cd, OFF_FLAGS);
            string guid = (flags & NIF_GUID) != 0 ? ReadGuid(cd) : "";
            lock (sync) {
                LiveIcon icon = Find(hwnd, uid, guid);
                switch (message) {
                    case NIM_ADD:
                    case NIM_MODIFY:
                        if (message == NIM_ADD) statAdd++; else statModify++;
                        if (icon == null) {
                            if (icons.Count >= MAX_ICONS) return;
                            icon = new LiveIcon { Hwnd = hwnd, Uid = uid, Guid = guid, Tooltip = "", Pid = PidOf((IntPtr)hwnd) };
                            icons.Add(icon);
                        }
                        icon.Hwnd = hwnd; icon.Uid = uid;
                        if (guid.Length > 0) icon.Guid = guid;
                        icon.Key = KeyOf(icon.Hwnd, icon.Uid, icon.Guid ?? "");
                        icon.Pid = PidOf((IntPtr)hwnd);
                        if ((flags & NIF_MESSAGE) != 0) icon.CallbackMessage = (uint)ReadInt(cd, OFF_CALLBACK);
                        if ((flags & NIF_TIP) != 0) icon.Tooltip = ReadTip(cd);
                        if ((flags & NIF_STATE) != 0 && ((uint)ReadInt(cd, OFF_STATE + 4) & NIS_HIDDEN) != 0) icon.Hidden = ((uint)ReadInt(cd, OFF_STATE) & NIS_HIDDEN) != 0;   // dwStateMask diz se o bit vale
                        revision++;
                        break;
                    case NIM_DELETE:
                        statDelete++;
                        if (icon != null) { icons.Remove(icon); revision++; }
                        break;
                    case NIM_SETVERSION:
                        statVersion++;
                        if (icon != null) { icon.Version = ReadInt(cd, OFF_VERSION); revision++; }
                        break;
                    default:
                        statOther++;
                        break;
                }
            }
        }

        // dwData = 3: Shell_NotifyIconGetRect (conferido no Windows 11 26300): assinatura@0, mensagem@4 (1 ou 2), tamanho@8, hWnd@16, uID@20, GUID@24.
        // A resposta vem no retorno: mensagem 1 = MAKELONG(esquerda, topo); mensagem 2 = MAKELONG(largura, altura).
        // Com âncora recente do ícone (clique do notch) responde com ela, para o menu do app abrir junto do mouse; senão repassa à bandeja real
        static bool TryAnswerRect(COPYDATA cd, out IntPtr answer) {
            answer = IntPtr.Zero;
            if (cd.cbData < 24 || (uint)ReadInt(cd, 0) != SIGNATURE) return false;
            int which = ReadInt(cd, 4);
            long hwnd = ReadHandle(cd, 16);
            uint uid = (uint)ReadInt(cd, 20);
            lock (sync) {
                if (anchorRect == null || anchorHwnd != hwnd || anchorUid != uid || unchecked(Environment.TickCount - anchorAt) > ANCHOR_TTL_MS) return false;
                if (which == 1) answer = MakeLong(anchorRect[0], anchorRect[1]);
                else if (which == 2) answer = MakeLong(anchorRect[2] - anchorRect[0], anchorRect[3] - anchorRect[1]);
                else return false;
                return true;
            }
        }

        static void OnTimer() {
            ticks++;
            IntPtr me = spyWnd;
            if (me == IntPtr.Zero) return;
            if (yielding) return;
            if (FindWindow(spyClass, null) != me) SetWindowPos(me, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            IntPtr real = FindReal(true);
            RECT r;
            if (real != IntPtr.Zero && GetWindowRect(real, out r) && r.Right > r.Left && r.Bottom > r.Top
                && (r.Left != lastRect.Left || r.Top != lastRect.Top || r.Right != lastRect.Right || r.Bottom != lastRect.Bottom)) {
                lastRect = r;
                SetWindowPos(me, HWND_TOPMOST, r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top, SWP_NOACTIVATE);
            }
            if (ticks % CLEAN_EVERY_TICKS == 0) {
                lock (sync) {
                    int before = icons.Count;
                    icons.RemoveAll(delegate (LiveIcon i) { return !IsWindow((IntPtr)i.Hwnd); });
                    if (icons.Count != before) revision++;
                }
            }
        }

        // ---------- Do notch para os apps ----------

        /// <summary>Manda a mensagem registrada (ex.: "TaskbarCreated") às janelas de topo de outros processos, menos o Explorer e o próprio notch.
        /// pid = 0: todas; senão só as do processo. Assim os apps registram os ícones de novo (e a espiã os vê). Devolve quantas janelas receberam.</summary>
        public static int Refresh(string messageName, int pid) {
            uint msg = RegisterWindowMessage(messageName);
            if (msg == 0) return 0;
            int self = GetCurrentProcessId();
            int shell = production ? ShellPid() : 0;
            IntPtr me = spyWnd, real = FindReal();
            int sent = 0;
            EnumWindows(delegate (IntPtr h, IntPtr l) {
                if (h == me || h == real) return true;
                int owner = PidOf(h);
                if (pid != 0 && owner != pid) return true;
                if (production && (owner == self || owner == shell)) return true;
                if (SendNotifyMessage(h, msg, IntPtr.Zero, IntPtr.Zero)) sent++;
                return true;
            }, IntPtr.Zero);
            return sent;
        }

        static IntPtr MakeLong(int low, int high) {
            return new IntPtr((long)(((uint)(ushort)low) | ((uint)(ushort)high << 16)));   // sem extensão de sinal, como o MAKELPARAM do Explorer
        }

        // Alt injetado (a última entrada passa a ser do notch) + permissão do processo do app + a janela do app já na frente:
        // o menu do app só fecha com Esc ou clique fora se a janela dona dele for a da frente (como é quando o Explorer manda o clique)
        static void Grant(IntPtr app, int pid) {
            bool altWasDown = (GetAsyncKeyState(FOCUS_VK_MENU) & 0x8000) != 0;
            if (!altWasDown) {
                Keys(FOCUS_VK_MENU);
                for (int waited = 0; waited < FOCUS_ALT_WAIT_MS && (GetAsyncKeyState(FOCUS_VK_MENU) & 0x8000) == 0; waited++) Thread.Sleep(1);
            }
            AllowSetForegroundWindow(pid);
            SetForegroundWindow(app);   // pode falhar (janela de mensagens, app elevado): o clique segue assim mesmo
            if (!altWasDown) Keys(FOCUS_VK_NONE, FOCUS_VK_NONE | 0x100, FOCUS_VK_MENU | 0x100);   // 0xE8 antes de soltar o Alt: nenhum app vê "Alt sozinho"
        }

        static void Keys(params int[] keys) {
            FOCUS_INPUT[] inputs = new FOCUS_INPUT[keys.Length];
            for (int i = 0; i < keys.Length; i++) {
                inputs[i].type = 1;   // INPUT_KEYBOARD
                inputs[i].u.ki.wVk = (ushort)(keys[i] & 0xFF);
                inputs[i].u.ki.dwFlags = keys[i] > 0xFF ? 2u : 0u;   // 2 = KEYEVENTF_KEYUP (código | 0x100 = soltar)
                inputs[i].u.ki.dwExtraInfo = FOCUS_SELF_MAGIC;
            }
            SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(FOCUS_INPUT)));
        }

        /// <summary>Mensagens de um clique no ícone, na ordem em que o Explorer manda: kind = "right" | "left".
        /// Versão 4: wParam = posição na tela (x, y), lParam = (mensagem, id). Antes: wParam = id, lParam = mensagem. Pura (testável).</summary>
        public static long[][] ClickMessages(uint callback, uint uid, int version, string kind, int x, int y) {
            uint[] events;
            if (kind == "right") events = version >= 3 ? new uint[] { WM_RBUTTONDOWN, WM_RBUTTONUP, WM_CONTEXTMENU } : new uint[] { WM_RBUTTONDOWN, WM_RBUTTONUP };
            else events = version >= 3 ? new uint[] { WM_LBUTTONDOWN, WM_LBUTTONUP, NIN_SELECT } : new uint[] { WM_LBUTTONDOWN, WM_LBUTTONUP };
            var list = new List<long[]>();
            foreach (uint ev in events) {
                IntPtr w, l;
                if (version >= 4) { w = MakeLong(x, y); l = MakeLong((int)ev, (int)uid); }
                else { w = new IntPtr((long)uid); l = new IntPtr((long)ev); }
                list.Add(new long[] { callback, w.ToInt64(), l.ToInt64() });
            }
            return list.ToArray();
        }

        /// <summary>Manda o clique ao app do ícone, como o Explorer faria. Falso se a janela do app não existe mais.
        /// grant: antes disso injeta o Alt e libera o primeiro plano ao processo (o menu do app precisa passar à frente).</summary>
        public static bool SendClick(long hwnd, uint uid, uint callback, int version, string kind, int x, int y, bool grant) {
            IntPtr h = (IntPtr)hwnd;
            if (callback == 0 || !IsWindow(h)) return false;
            if (grant) Grant(h, PidOf(h));
            foreach (var m in ClickMessages(callback, uid, version, kind, x, y)) SendNotifyMessage(h, (uint)m[0], new IntPtr(m[1]), new IntPtr(m[2]));
            return true;
        }

        /// <summary>Guarda onde o ícone está na tela (retângulo) para responder ao Shell_NotifyIconGetRect do app por ~5 s</summary>
        public static void SetAnchor(long hwnd, uint uid, int left, int top, int right, int bottom) {
            lock (sync) {
                anchorHwnd = hwnd; anchorUid = uid; anchorRect = new int[] { left, top, right, bottom }; anchorAt = Environment.TickCount;
            }
        }
    }
}
