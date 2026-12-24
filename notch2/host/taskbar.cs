// Barra de tarefas do Windows: estado (ocultar automaticamente), barras de cada monitor, faixas de proteção e atalhos
// (Win, Win+N, Win+A, Win+B, Win+D, Win+S, Win+Tab, Win+X, Win+P, Win+K).
// Compila no Add-Type do PowerShell 5.1 (C# 5).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace Notch2.Taskbar {
    public class BarInfo {
        public long Handle;
        public bool Main;          // true = Shell_TrayWnd (tela principal); false = Shell_SecondaryTrayWnd
        public bool Visible;
        public string Edge;        // bottom | top | left | right
        public int Left, Top, Right, Bottom;                       // retângulo da barra
        public int MonLeft, MonTop, MonRight, MonBottom;           // retângulo do monitor dela
    }

    public static class Bars {
        [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
        [StructLayout(LayoutKind.Sequential)] struct APPBARDATA { public int cbSize; public IntPtr hWnd; public uint uCallbackMessage; public uint uEdge; public RECT rc; public IntPtr lParam; }
        [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public int dwFlags; }
        delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);
        [DllImport("shell32.dll")] static extern IntPtr SHAppBarMessage(uint msg, ref APPBARDATA data);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr lParam);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder text, int max);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT r);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
        [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFO info);
        [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint action, uint param, ref RECT r, uint flags);
        [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int cmd);
        [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);
        [DllImport("kernel32.dll")] static extern int GetCurrentProcessId();

        const uint ABM_GETSTATE = 4, ABM_SETSTATE = 10;

        /// <summary>Esta Shell_TrayWnd é a barra de verdade? A espiã da bandeja (tray-spy.cs) usa a mesma classe no processo do notch:
        /// só vale a janela do processo do shell (Explorer); sem janela do shell, vale qualquer uma que não seja deste processo.</summary>
        public static bool IsRealTray(IntPtr hwnd) {
            int pid;
            GetWindowThreadProcessId(hwnd, out pid);
            IntPtr shell = GetShellWindow();
            if (shell != IntPtr.Zero) {
                int shellPid;
                GetWindowThreadProcessId(shell, out shellPid);
                return pid == shellPid;
            }
            return pid != GetCurrentProcessId();
        }

        // Primeira Shell_TrayWnd de verdade da ordem Z (0 se não há)
        static IntPtr FindRealTray() {
            IntPtr found = IntPtr.Zero;
            EnumWindows(delegate (IntPtr h, IntPtr l) {
                var sb = new StringBuilder(64);
                GetClassName(h, sb, 64);
                if (sb.ToString() != "Shell_TrayWnd" || !IsRealTray(h)) return true;
                found = h;
                return false;
            }, IntPtr.Zero);
            return found;
        }
        public const int ABS_AUTOHIDE = 1;

        /// <summary>Estado da barra principal (ABM_GETSTATE): 1 = ocultar automaticamente, 2 = sempre visível por cima</summary>
        public static int GetState() {
            var d = new APPBARDATA();
            d.cbSize = Marshal.SizeOf(d);
            return (int)SHAppBarMessage(ABM_GETSTATE, ref d);
        }

        /// <summary>Troca o estado (vale para todas as barras e fica gravado pelo Windows)</summary>
        public static void SetState(int state) {
            var d = new APPBARDATA();
            d.cbSize = Marshal.SizeOf(d);
            d.hWnd = FindRealTray();
            d.lParam = (IntPtr)state;
            SHAppBarMessage(ABM_SETSTATE, ref d);
        }

        public static long MainHandle() { return FindRealTray().ToInt64(); }

        /// <summary>
        /// Esconde (SW_HIDE) ou mostra (SW_SHOWNA) a janela de todas as barras. Só o "ocultar automaticamente" não basta:
        /// app pedindo atenção (botão piscando, ex.: mensagem do Teams) faz a barra auto-ocultada subir e ficar até o app ganhar o foco.
        /// Escondida, ela não sobe; Win, Win+N, Win+A e Win+B continuam abrindo. Devolve quantas barras mudaram.
        /// </summary>
        public static int SetHidden(bool hide) {
            int changed = 0;
            foreach (var b in List()) {
                if (b.Visible != hide) continue;
                ShowWindow((IntPtr)b.Handle, hide ? 0 : 8);   // 0 = SW_HIDE; 8 = SW_SHOWNA (mostra sem tirar o foco de ninguém)
                changed++;
            }
            return changed;
        }

        /// <summary>Área útil da tela principal (left, top, right, bottom)</summary>
        public static int[] WorkArea() {
            var r = new RECT();
            SystemParametersInfo(0x30, 0, ref r, 0);   // 0x30 = SPI_GETWORKAREA
            return new int[] { r.Left, r.Top, r.Right, r.Bottom };
        }

        /// <summary>Barra principal e as dos outros monitores, com a borda onde cada uma fica</summary>
        public static List<BarInfo> List() {
            var list = new List<BarInfo>();
            EnumWindows(delegate (IntPtr h, IntPtr l) {
                var sb = new StringBuilder(64);
                GetClassName(h, sb, 64);
                string cls = sb.ToString();
                bool main = cls == "Shell_TrayWnd";
                if (!main && cls != "Shell_SecondaryTrayWnd") return true;
                if (main && !IsRealTray(h)) return true;   // a espiã da bandeja não é uma barra
                RECT r;
                if (!GetWindowRect(h, out r)) return true;
                var mi = new MONITORINFO();
                mi.cbSize = Marshal.SizeOf(mi);
                if (!GetMonitorInfo(MonitorFromWindow(h, 2), ref mi)) return true;   // 2 = monitor mais próximo
                var m = mi.rcMonitor;
                list.Add(new BarInfo {
                    Handle = h.ToInt64(), Main = main, Visible = IsWindowVisible(h), Edge = EdgeOf(r, m),
                    Left = r.Left, Top = r.Top, Right = r.Right, Bottom = r.Bottom,
                    MonLeft = m.Left, MonTop = m.Top, MonRight = m.Right, MonBottom = m.Bottom
                });
                return true;
            }, IntPtr.Zero);
            return list;
        }

        // Barra deitada: em cima ou embaixo conforme o centro; em pé: esquerda ou direita (vale também escondida, quase fora da tela)
        static string EdgeOf(RECT r, RECT m) {
            int w = r.Right - r.Left, h = r.Bottom - r.Top;
            if (w >= h) return (r.Top + r.Bottom) / 2 < (m.Top + m.Bottom) / 2 ? "top" : "bottom";
            return (r.Left + r.Right) / 2 < (m.Left + m.Right) / 2 ? "left" : "right";
        }

        /// <summary>
        /// Teclas de cada atalho: [tecla com o Win apertado (0 = só o Win), tecla depois de soltar o Win (0 = nenhuma)].
        /// null se o atalho não existe. Pura (testável).
        /// </summary>
        public static int[] ShortcutKeys(string which) {
            switch (which) {
                case "start": return new int[] { 0, 0 };            // Win
                case "notifications": return new int[] { 0x4E, 0 }; // Win+N
                case "quick": return new int[] { 0x41, 0 };         // Win+A
                case "tray": return new int[] { 0x42, 0x0D };       // Win+B e, logo depois, Enter: abre o "^" dos ícones escondidos
                case "desktop": return new int[] { 0x44, 0 };       // Win+D
                case "search": return new int[] { 0x53, 0 };        // Win+S
                case "taskview": return new int[] { 0x09, 0 };      // Win+Tab
                case "powerMenu": return new int[] { 0x58, 0 };     // Win+X: menu de energia, Dispositivos, Terminal
                case "project": return new int[] { 0x50, 0 };       // Win+P: projetar
                case "cast": return new int[] { 0x4B, 0 };          // Win+K: transmitir
                default: return null;
            }
        }

        const int TRAY_ENTER_DELAY_MS = 150;   // Win+B leva a vez ao "^"; o Enter vem depois disso

        /// <summary>Atalho do Windows: start, notifications, quick, tray, desktop, search, taskview, powerMenu, project ou cast (ver ShortcutKeys)</summary>
        public static bool Shortcut(string which) {
            int[] keys = ShortcutKeys(which);
            if (keys == null) return false;
            byte key = (byte)keys[0];
            keybd_event(0x5B, 0, 0, UIntPtr.Zero);           // 0x5B = Win esquerdo
            if (key != 0) { keybd_event(key, 0, 0, UIntPtr.Zero); keybd_event(key, 0, 2, UIntPtr.Zero); }
            keybd_event(0x5B, 0, 2, UIntPtr.Zero);           // 2 = soltar
            if (keys[1] != 0) {
                byte follow = (byte)keys[1];
                // Fora da thread da janela: o Enter espera sem travar o notch (keybd_event vale para qualquer thread)
                System.Threading.ThreadPool.QueueUserWorkItem(delegate (object state) {
                    System.Threading.Thread.Sleep(TRAY_ENTER_DELAY_MS);
                    keybd_event(follow, 0, 0, UIntPtr.Zero);
                    keybd_event(follow, 0, 2, UIntPtr.Zero);
                });
            }
            return true;
        }
    }

    /// <summary>
    /// Faixas quase invisíveis (sempre por cima, sem foco, fora do Alt+Tab) na borda de cada barra escondida:
    /// o mouse encosta nelas e não na tirinha da barra, que então não sobe. Também ouve o "TaskbarCreated" (Explorer reiniciou).
    /// Usar só na thread da janela (as mensagens chegam pelo laço dela).
    /// </summary>
    public class Guard : IDisposable {
        delegate IntPtr WndProcFn(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct WNDCLASSEX {
            public int cbSize; public uint style; public WndProcFn lpfnWndProc; public int cbClsExtra; public int cbWndExtra;
            public IntPtr hInstance; public IntPtr hIcon; public IntPtr hCursor; public IntPtr hbrBackground;
            public string lpszMenuName; public string lpszClassName; public IntPtr hIconSm;
        }
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern ushort RegisterClassEx(ref WNDCLASSEX wc);
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern IntPtr CreateWindowEx(int exStyle, string cls, string title, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr param);
        [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr hwnd);
        [DllImport("user32.dll")] static extern IntPtr DefWindowProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int cmd);
        [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr hwnd, uint key, byte alpha, uint flags);
        [DllImport("user32.dll")] static extern IntPtr LoadCursor(IntPtr instance, IntPtr name);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterWindowMessage(string name);
        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")] static extern uint GetDpiForSystem();
        [DllImport("gdi32.dll")] static extern IntPtr GetStockObject(int obj);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);

        const string CLASS_NAME = "Notch2TaskbarGuard";
        const int EX_STYLE = 0x8 | 0x80 | 0x08000000 | 0x80000;   // TOPMOST | TOOLWINDOW | NOACTIVATE | LAYERED
        const uint WS_POPUP = 0x80000000;
        const uint SWP_NOACTIVATE = 0x10, SWP_SHOWWINDOW = 0x40, SWP_HIDEWINDOW = 0x80;
        static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        static WndProcFn proc;          // guardado: o coletor de lixo não pode levar o callback
        static bool registered;
        static uint taskbarCreated;
        static volatile bool explorerRestarted;

        readonly Dictionary<long, IntPtr> windows = new Dictionary<long, IntPtr>();   // barra -> faixa
        readonly int thickness;
        bool visible = true;

        /// <summary>Espessura em px lógicos (96 dpi); vira pixels pela escala do sistema</summary>
        public Guard(int thicknessDip) {
            uint dpi = 96;
            try { dpi = GetDpiForSystem(); } catch { }
            thickness = Math.Max(1, (int)Math.Ceiling(thicknessDip * dpi / 96.0));
            EnsureClass();
        }

        /// <summary>
        /// Janela do dock (Zero = nenhuma): a faixa fica logo abaixo dela, para o mouse encostado na borda da tela chegar ao dock (inclusive escondido, que acorda por ali).
        /// Fora da região do dock a faixa continua recebendo o mouse. Escondida ou fechada: a faixa volta a ficar por cima de tudo
        /// </summary>
        public IntPtr Below = IntPtr.Zero;

        public int Thickness { get { return thickness; } }
        public int Count { get { return windows.Count; } }

        /// <summary>true uma vez depois que o Explorer reiniciou (barra nova)</summary>
        public static bool TakeExplorerRestarted() { bool r = explorerRestarted; explorerRestarted = false; return r; }

        static void EnsureClass() {
            if (registered) return;
            taskbarCreated = RegisterWindowMessage("TaskbarCreated");
            proc = WndProc;
            var wc = new WNDCLASSEX();
            wc.cbSize = Marshal.SizeOf(typeof(WNDCLASSEX));
            wc.lpfnWndProc = proc;
            wc.hInstance = GetModuleHandle(null);
            wc.hCursor = LoadCursor(IntPtr.Zero, new IntPtr(32512));   // seta comum
            wc.hbrBackground = GetStockObject(4);                     // 4 = pincel preto
            wc.lpszClassName = CLASS_NAME;
            if (RegisterClassEx(ref wc) == 0 && Marshal.GetLastWin32Error() != 1410) throw new InvalidOperationException("RegisterClassEx: " + Marshal.GetLastWin32Error());   // 1410 = já registrada
            registered = true;
        }

        static IntPtr WndProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam) {
            if (msg == 0x21) return new IntPtr(3);                   // WM_MOUSEACTIVATE -> MA_NOACTIVATE
            if (taskbarCreated != 0 && msg == taskbarCreated) explorerRestarted = true;
            return DefWindowProc(hwnd, msg, wParam, lParam);
        }

        /// <summary>Retângulo (x, y, w, h) da faixa de uma barra: a borda do monitor onde ela fica</summary>
        public static int[] StripFor(BarInfo b, int t) {
            int w = b.MonRight - b.MonLeft, h = b.MonBottom - b.MonTop;
            switch (b.Edge) {
                case "top": return new int[] { b.MonLeft, b.MonTop, w, t };
                case "left": return new int[] { b.MonLeft, b.MonTop, t, h };
                case "right": return new int[] { b.MonRight - t, b.MonTop, t, h };
                default: return new int[] { b.MonLeft, b.MonBottom - t, w, t };
            }
        }

        /// <summary>Uma faixa por barra (cria, move, apaga as de barras que sumiram) e reafirma "sempre por cima" (com o dock na tela, logo abaixo dele: ver Below)</summary>
        public void Sync() {
            var seen = new HashSet<long>();
            IntPtr after = Below != IntPtr.Zero && IsWindow(Below) && IsWindowVisible(Below) ? Below : HWND_TOPMOST;
            foreach (var b in Bars.List()) {
                seen.Add(b.Handle);
                IntPtr g;
                if (!windows.TryGetValue(b.Handle, out g) || !IsWindow(g)) {
                    g = CreateWindowEx(EX_STYLE, CLASS_NAME, "", WS_POPUP, 0, 0, 1, 1, IntPtr.Zero, IntPtr.Zero, GetModuleHandle(null), IntPtr.Zero);
                    if (g == IntPtr.Zero) continue;
                    SetLayeredWindowAttributes(g, 0, 2, 2);          // alfa 2 de 255 (invisível, mas recebe o mouse); 2 = LWA_ALPHA
                    windows[b.Handle] = g;
                }
                var s = StripFor(b, thickness);
                SetWindowPos(g, after, s[0], s[1], s[2], s[3], SWP_NOACTIVATE | (visible ? SWP_SHOWWINDOW : SWP_HIDEWINDOW));
            }
            foreach (var key in new List<long>(windows.Keys)) {
                if (seen.Contains(key)) continue;
                DestroyWindow(windows[key]);
                windows.Remove(key);
            }
        }

        /// <summary>Esconde as faixas (tela cheia/jogo) ou mostra de novo</summary>
        public bool Visible {
            get { return visible; }
            set {
                visible = value;
                if (value) Sync();
                else foreach (var g in windows.Values) ShowWindow(g, 0);
            }
        }

        /// <summary>Retângulos atuais das faixas (para log e teste)</summary>
        public List<int[]> Strips() {
            var list = new List<int[]>();
            foreach (var b in Bars.List()) list.Add(StripFor(b, thickness));
            return list;
        }

        public void Dispose() {
            foreach (var g in windows.Values) DestroyWindow(g);
            windows.Clear();
        }
    }
}
