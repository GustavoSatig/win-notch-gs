// Dock do notch: identidade dos apps (AUMID e alvo do Iniciar), eventos de janela do shell, reserva de espaço
// na base da tela (AppBar), aviso de rede mudou e ações sobre janelas. Autossuficiente: não usa os tipos de apps.cs.
// Compila no Add-Type do PowerShell 5.1 (C# 5: sem ?., $"" nem out var). Referencia WindowsBase (Dispatcher).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Threading;

namespace Notch2.Dock {
    delegate IntPtr WndProcFn(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    struct PropKey { public Guid Fmtid; public uint Pid; }

    [StructLayout(LayoutKind.Sequential)]
    struct PropVar { public ushort Vt; public ushort R1, R2, R3; public IntPtr P; public IntPtr P2; }

    // As interfaces COM abaixo são declaradas pelo IID (sem classe [ComImport]: dois CLSIDs iguais no mesmo processo quebram)
    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDockPropStore {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int GetAt(int index, out PropKey key);
        [PreserveSig] int GetValue(ref PropKey key, out PropVar value);
    }

    [ComImport, Guid("7E9FB0D3-919F-4307-AB2E-9B1860310C93"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDockShellItem2 {
        // IShellItem
        [PreserveSig] int BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);
        [PreserveSig] int GetParent(out IntPtr ppsi);
        [PreserveSig] int GetDisplayName(uint sigdn, out IntPtr name);
        [PreserveSig] int GetAttributes(uint mask, out uint attrs);
        [PreserveSig] int Compare(IntPtr psi, uint hint, out int order);
        // IShellItem2
        [PreserveSig] int GetPropertyStore(int flags, ref Guid riid, out IntPtr ppv);
        [PreserveSig] int GetPropertyStoreWithCreateObject(int flags, IntPtr punk, ref Guid riid, out IntPtr ppv);
        [PreserveSig] int GetPropertyStoreForKeys(IntPtr keys, uint count, int flags, ref Guid riid, out IntPtr ppv);
        [PreserveSig] int GetPropertyDescriptionList(ref PropKey key, ref Guid riid, out IntPtr ppv);
        [PreserveSig] int Update(IntPtr pbc);
        [PreserveSig] int GetProperty(ref PropKey key, out PropVar value);
        [PreserveSig] int GetCLSID(ref PropKey key, out Guid clsid);
        [PreserveSig] int GetFileTime(ref PropKey key, out long time);
        [PreserveSig] int GetInt32(ref PropKey key, out int value);
        [PreserveSig] int GetString(ref PropKey key, [MarshalAs(UnmanagedType.LPWStr)] out string value);
    }

    /// <summary>Janela oculta de verdade (nível superior, nunca mostrada) com procedimento de mensagens próprio</summary>
    static class Wnd {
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
        [DllImport("user32.dll")] public static extern IntPtr DefWindowProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);

        const uint WS_POPUP = 0x80000000;

        // 1410 = classe já registrada (outra instância do host na mesma sessão de teste)
        public static void Register(string cls, WndProcFn proc) {
            var wc = new WNDCLASSEX();
            wc.cbSize = Marshal.SizeOf(typeof(WNDCLASSEX));
            wc.lpfnWndProc = proc;
            wc.hInstance = GetModuleHandle(null);
            wc.lpszClassName = cls;
            if (RegisterClassEx(ref wc) == 0 && Marshal.GetLastWin32Error() != 1410) throw new InvalidOperationException("RegisterClassEx: " + Marshal.GetLastWin32Error());
        }

        public static IntPtr Create(string cls, int exStyle) {
            return CreateWindowEx(exStyle, cls, "", WS_POPUP, 0, 0, 1, 1, IntPtr.Zero, IntPtr.Zero, GetModuleHandle(null), IntPtr.Zero);
        }

        public static void Destroy(IntPtr h) { if (h != IntPtr.Zero) DestroyWindow(h); }
    }

    /// <summary>Quem é o app de uma janela e do Iniciar</summary>
    public static class Identity {
        static readonly Guid AUMID_FMT = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3");     // PKEY_AppUserModel_ID, pid 5
        static readonly Guid TARGET_FMT = new Guid("B9B4B3FC-2B51-4A42-B5D8-324146AFCF25");    // PKEY_Link_TargetParsingPath, pid 2
        [DllImport("shell32.dll")]
        static extern int SHGetPropertyStoreForWindow(IntPtr hwnd, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out IDockPropStore store);
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        static extern int SHCreateItemFromParsingName(string path, IntPtr bindCtx, [MarshalAs(UnmanagedType.LPStruct)] Guid iid, [MarshalAs(UnmanagedType.Interface)] out IDockShellItem2 item);
        [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVar pv);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);

        /// <summary>AUMID da janela (os apps da Store, que rodam no ApplicationFrameHost, só se distinguem por ele); "" se não tem</summary>
        public static string WindowAumid(long hwnd) {
            IDockPropStore store = null;
            try {
                Guid iid = typeof(IDockPropStore).GUID;
                if (SHGetPropertyStoreForWindow(new IntPtr(hwnd), ref iid, out store) != 0 || store == null) return "";
                var key = new PropKey { Fmtid = AUMID_FMT, Pid = 5 };
                PropVar v;
                if (store.GetValue(ref key, out v) != 0) return "";
                string s = v.Vt == 31 ? Marshal.PtrToStringUni(v.P) : "";   // 31 = texto (LPWSTR)
                PropVariantClear(ref v);
                return s ?? "";
            } catch { return ""; } finally { if (store != null) Marshal.ReleaseComObject(store); }
        }

        /// <summary>De um app do Iniciar (id do Get-StartApps): [.exe em minúsculas, AUMID]; "" no que não existir (app da Store não tem .exe)</summary>
        public static string[] StartAppTarget(string appId) {
            IDockShellItem2 item = null;
            string exe = "", aumid = "";
            try {
                if (SHCreateItemFromParsingName("shell:AppsFolder\\" + appId, IntPtr.Zero, typeof(IDockShellItem2).GUID, out item) != 0 || item == null) return new string[] { "", "" };
                string s;
                var targetKey = new PropKey { Fmtid = TARGET_FMT, Pid = 2 };
                if (item.GetString(ref targetKey, out s) == 0 && !String.IsNullOrEmpty(s)) exe = s.ToLowerInvariant();
                var aumidKey = new PropKey { Fmtid = AUMID_FMT, Pid = 5 };
                if (item.GetString(ref aumidKey, out s) == 0 && !String.IsNullOrEmpty(s)) aumid = s;
            } catch { } finally { if (item != null) Marshal.ReleaseComObject(item); }
            return new string[] { exe, aumid };
        }

        /// <summary>
        /// StartAppTarget de vários apps numa thread de fundo (~3 ms cada: a lista do Iniciar inteira leva ~0,4 s).
        /// O resultado vem na mesma ordem de ids.
        /// </summary>
        public static System.Threading.Tasks.Task<string[][]> StartAppTargetsAsync(string[] ids) {
            var done = new System.Threading.Tasks.TaskCompletionSource<string[][]>();
            var worker = new System.Threading.Thread(delegate () {
                try {
                    var result = new string[ids.Length][];
                    for (int i = 0; i < ids.Length; i++) result[i] = StartAppTarget(ids[i]);
                    done.SetResult(result);
                } catch (Exception e) { done.SetException(e); }
            });
            worker.IsBackground = true;
            worker.SetApartmentState(System.Threading.ApartmentState.STA);   // objetos do shell preferem STA
            worker.Start();
            return done.Task;
        }

        public static bool IsMinimized(long hwnd) { return IsIconic(new IntPtr(hwnd)); }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct ProcEntry {
            public uint Size, Usage, Pid; public IntPtr HeapId; public uint ModuleId, Threads, ParentPid; public int PriBase; public uint Flags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Exe;
        }
        [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr snap, ref ProcEntry e);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr snap, ref ProcEntry e);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(IntPtr h, int flags, StringBuilder path, ref int size);

        // Caminho do .exe do processo pai (ex.: steamwebhelper.exe -> steam.exe); "" se não achar
        public static string ParentPath(int pid) {
            IntPtr snap = CreateToolhelp32Snapshot(2, 0);   // 2 = TH32CS_SNAPPROCESS
            if (snap == new IntPtr(-1)) return "";
            int parent = 0;
            try {
                ProcEntry e = new ProcEntry(); e.Size = (uint)Marshal.SizeOf(typeof(ProcEntry));
                if (Process32FirstW(snap, ref e)) {
                    do { if (e.Pid == (uint)pid) { parent = (int)e.ParentPid; break; } } while (Process32NextW(snap, ref e));
                }
            } finally { CloseHandle(snap); }
            if (parent <= 4) return "";
            IntPtr h = OpenProcess(0x1000, false, parent);   // 0x1000 = PROCESS_QUERY_LIMITED_INFORMATION
            if (h == IntPtr.Zero) return "";
            try {
                StringBuilder sb = new StringBuilder(1024); int n = sb.Capacity;
                return QueryFullProcessImageNameW(h, 0, sb, ref n) ? sb.ToString() : "";
            } finally { CloseHandle(h); }
        }
    }

    /// <summary>
    /// Avisos do shell sobre janelas (sem consulta periódica): criada (1), destruída (2), ativada (4 e 0x8004),
    /// título mudou (6) e piscando (0x8006). Cada aviso chega pelo Dispatcher na thread da janela.
    /// Usar só na thread da janela do host (as mensagens chegam pelo laço dela).
    /// </summary>
    public class ShellEvents : IDisposable {
        [DllImport("user32.dll")] static extern bool RegisterShellHookWindow(IntPtr hwnd);
        [DllImport("user32.dll")] static extern bool DeregisterShellHookWindow(IntPtr hwnd);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterWindowMessage(string name);

        const string CLASS_NAME = "Notch2DockShellHook";
        const int EX_STYLE = 0x80 | 0x08000000;   // TOOLWINDOW | NOACTIVATE
        static WndProcFn proc;                    // guardado: o coletor de lixo não pode levar o callback
        static bool registered;
        static uint shellHookMsg;
        static readonly Dictionary<IntPtr, ShellEvents> instances = new Dictionary<IntPtr, ShellEvents>();

        readonly Dispatcher dispatcher;
        readonly Action<int, long> onEvent;
        IntPtr hwnd;
        bool hooked;

        public ShellEvents(Dispatcher dispatcher, Action<int, long> onEvent) {
            this.dispatcher = dispatcher;
            this.onEvent = onEvent;
            if (!registered) {
                shellHookMsg = RegisterWindowMessage("SHELLHOOK");
                proc = WndProc;
                Wnd.Register(CLASS_NAME, proc);
                registered = true;
            }
            hwnd = Wnd.Create(CLASS_NAME, EX_STYLE);
            if (hwnd == IntPtr.Zero) throw new InvalidOperationException("CreateWindowEx: " + Marshal.GetLastWin32Error());
            lock (instances) { instances[hwnd] = this; }
            hooked = RegisterShellHookWindow(hwnd);
            if (!hooked) { Dispose(); throw new InvalidOperationException("RegisterShellHookWindow falhou"); }
        }

        static IntPtr WndProc(IntPtr h, uint msg, IntPtr wParam, IntPtr lParam) {
            if (shellHookMsg != 0 && msg == shellHookMsg) {
                ShellEvents self;
                lock (instances) { instances.TryGetValue(h, out self); }
                if (self != null) self.Raise((int)wParam.ToInt64(), lParam.ToInt64());
                return IntPtr.Zero;
            }
            return Wnd.DefWindowProc(h, msg, wParam, lParam);
        }

        void Raise(int code, long window) {
            // Só os códigos que importam: o resto (teclado, barra de tarefas...) nem sai do WndProc
            if (code != 1 && code != 2 && code != 4 && code != 6 && code != 0x8004 && code != 0x8006) return;
            dispatcher.BeginInvoke(onEvent, new object[] { code, window });
        }

        public bool Active { get { return hwnd != IntPtr.Zero && hooked; } }

        public void Dispose() {
            if (hwnd == IntPtr.Zero) return;
            lock (instances) { instances.Remove(hwnd); }
            if (hooked) { DeregisterShellHookWindow(hwnd); hooked = false; }
            Wnd.Destroy(hwnd);
            hwnd = IntPtr.Zero;
        }
    }

    /// <summary>
    /// Reserva uma faixa na borda de baixo do monitor (AppBar): as janelas maximizadas passam a parar acima dela.
    /// A janela do AppBar tem 1 px, é transparente ao mouse e não pega foco.
    /// Usar só na thread da janela do host (as mensagens chegam pelo laço dela).
    /// </summary>
    public class AppBar : IDisposable {
        [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
        [StructLayout(LayoutKind.Sequential)]
        struct APPBARDATA { public int cbSize; public IntPtr hWnd; public uint uCallbackMessage; public uint uEdge; public RECT rc; public IntPtr lParam; }
        [DllImport("shell32.dll")] static extern IntPtr SHAppBarMessage(uint msg, ref APPBARDATA data);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);
        [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr hwnd, uint key, byte alpha, uint flags);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterWindowMessage(string name);

        const uint ABM_NEW = 0, ABM_REMOVE = 1, ABM_QUERYPOS = 2, ABM_SETPOS = 3;
        const uint ABE_BOTTOM = 3;
        const int ABN_POSCHANGED = 1;
        const string CLASS_NAME = "Notch2DockAppBar";
        const int EX_STYLE = 0x8 | 0x20 | 0x80 | 0x08000000 | 0x80000;   // TOPMOST | TRANSPARENT | TOOLWINDOW | NOACTIVATE | LAYERED
        const uint SWP_NOACTIVATE = 0x10, SWP_SHOWWINDOW = 0x40;
        static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        static WndProcFn proc;
        static bool classRegistered;
        static uint callbackMsg, taskbarCreated;
        static volatile bool changed;      // o Windows pediu para reaplicar (posição mudou) ou o Explorer reiniciou
        static volatile bool explorerRestarted;

        IntPtr hwnd;
        bool registered;
        int[] current;                      // última faixa aplicada (left, top, right, bottom)

        public AppBar() {
            if (!classRegistered) {
                callbackMsg = RegisterWindowMessage("Notch2DockAppBarMsg");
                taskbarCreated = RegisterWindowMessage("TaskbarCreated");
                proc = WndProc;
                Wnd.Register(CLASS_NAME, proc);
                classRegistered = true;
            }
        }

        static IntPtr WndProc(IntPtr h, uint msg, IntPtr wParam, IntPtr lParam) {
            if (msg == 0x21) return new IntPtr(3);                                   // WM_MOUSEACTIVATE -> MA_NOACTIVATE
            if (callbackMsg != 0 && msg == callbackMsg && wParam.ToInt64() == ABN_POSCHANGED) changed = true;
            if (taskbarCreated != 0 && msg == taskbarCreated) { explorerRestarted = true; changed = true; }
            return Wnd.DefWindowProc(h, msg, wParam, lParam);
        }

        /// <summary>
        /// Faixa de altura h na base do retângulo (l, t, r, b), com h entre 1 e a altura do retângulo.
        /// Devolve [left, top, right, bottom]. Pura (testável).
        /// </summary>
        public static int[] Rect(int l, int t, int r, int b, int h) {
            h = Math.Max(1, Math.Min(h, b - t));
            return new int[] { l, b - h, r, b };
        }

        public bool Registered { get { return registered; } }

        /// <summary>Faixa aplicada agora ([left, top, right, bottom]); null se não há</summary>
        public int[] Current { get { return current == null ? null : (int[])current.Clone(); } }

        /// <summary>true uma vez depois que o Windows pediu para reaplicar ou o Explorer reiniciou</summary>
        public static bool TakeChanged() { bool c = changed; changed = false; return c; }

        static APPBARDATA Data(IntPtr h) {
            var d = new APPBARDATA();
            d.cbSize = Marshal.SizeOf(typeof(APPBARDATA));
            d.hWnd = h;
            return d;
        }

        /// <summary>Reserva (ou reaplica) h pixels na base do monitor (l, t, r, b em pixels do processo). false se o Windows recusou</summary>
        public bool Apply(int l, int t, int r, int b, int h) {
            if (hwnd == IntPtr.Zero || !IsWindowAlive()) {
                hwnd = Wnd.Create(CLASS_NAME, EX_STYLE);
                if (hwnd == IntPtr.Zero) return false;
                SetLayeredWindowAttributes(hwnd, 0, 1, 2);   // alfa 1 de 255; 2 = LWA_ALPHA
                registered = false;
            }
            if (explorerRestarted) { explorerRestarted = false; registered = false; }
            if (!registered) {
                var nd = Data(hwnd);
                nd.uCallbackMessage = callbackMsg;
                if (SHAppBarMessage(ABM_NEW, ref nd) == IntPtr.Zero) return false;
                registered = true;
            }
            int[] want = Rect(l, t, r, b, h);
            var d = Data(hwnd);
            d.uEdge = ABE_BOTTOM;
            d.rc.Left = want[0]; d.rc.Top = want[1]; d.rc.Right = want[2]; d.rc.Bottom = want[3];
            SHAppBarMessage(ABM_QUERYPOS, ref d);               // o Windows ajusta se outra barra ocupa a borda
            d.rc.Top = d.rc.Bottom - (want[3] - want[1]);       // mantém a altura pedida
            SHAppBarMessage(ABM_SETPOS, ref d);                 // aqui a área útil dos outros apps encolhe
            current = new int[] { d.rc.Left, d.rc.Top, d.rc.Right, d.rc.Bottom };
            SetWindowPos(hwnd, HWND_TOPMOST, d.rc.Left, d.rc.Top, 1, 1, SWP_NOACTIVATE | SWP_SHOWWINDOW);
            return true;
        }

        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
        bool IsWindowAlive() { return IsWindow(hwnd); }

        /// <summary>Devolve o espaço (ABM_REMOVE) e apaga a janela</summary>
        public void Remove() {
            if (hwnd != IntPtr.Zero && registered) {
                var d = Data(hwnd);
                SHAppBarMessage(ABM_REMOVE, ref d);
            }
            registered = false;
            current = null;
            Wnd.Destroy(hwnd);
            hwnd = IntPtr.Zero;
        }

        public void Dispose() { Remove(); }
    }

    /// <summary>
    /// Rede mudou (endereço ou disponibilidade)? Os avisos do .NET chegam numa thread de fundo e só marcam a mudança;
    /// o status do dock relê as placas só quando ela aconteceu (ler as placas leva ~20-40 ms)
    /// </summary>
    public static class NetWatch {
        static volatile bool changed = true;
        static bool hooked;

        public static void Start() {
            if (hooked) return;
            hooked = true;
            System.Net.NetworkInformation.NetworkChange.NetworkAddressChanged += delegate (object s, EventArgs e) { changed = true; };
            System.Net.NetworkInformation.NetworkChange.NetworkAvailabilityChanged += delegate (object s, System.Net.NetworkInformation.NetworkAvailabilityEventArgs e) { changed = true; };
        }

        /// <summary>true uma vez depois de cada mudança (e na primeira consulta)</summary>
        public static bool TakeChanged() { bool c = changed; changed = false; return c; }
    }

    /// <summary>Ações sobre uma janela de outro app e a janela da frente</summary>
    public static class WindowOps {
        [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd, int cmd);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int cmd);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
        [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
        [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr hwnd);
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
        [DllImport("user32.dll")] static extern uint SendInput(uint count, INPUT[] inputs, int size);
        [DllImport("user32.dll")] static extern bool FlashWindowEx(ref FLASHWINFO info);

        [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Explicit)] struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
        [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public InputUnion u; }
        [StructLayout(LayoutKind.Sequential)] struct FLASHWINFO { public int cbSize; public IntPtr hwnd; public int dwFlags; public int uCount; public int dwTimeout; }

        const int VK_MENU = 0x12, VK_NONE = 0xE8;   // Alt; 0xE8 = tecla sem função (Alt seguido dela não abre o menu do app)
        const int ALT_WAIT_MS = 50;                 // espera o Windows processar o Alt injetado antes de pedir a frente
        static readonly IntPtr SELF_MAGIC = new IntPtr(0x4E57534B);   // marca das teclas injetadas pelo notch (o gancho da tecla Win ignora)

        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);

        /// <summary>Minimiza sem esperar o app responder (SW_MINIMIZE)</summary>
        public static void Minimize(long hwnd) { ShowWindowAsync(new IntPtr(hwnd), 6); }

        /// <summary>Título da janela, lido como na lista de janelas (até 512 caracteres)</summary>
        public static string Title(long hwnd) {
            var sb = new StringBuilder(512);
            GetWindowText(new IntPtr(hwnd), sb, 512);
            return sb.ToString();
        }

        static bool IsFront(IntPtr h) { return Foreground() == h.ToInt64(); }

        static void Keys(params int[] keys) {
            INPUT[] inputs = new INPUT[keys.Length];
            for (int i = 0; i < keys.Length; i++) {
                inputs[i].type = 1;   // INPUT_KEYBOARD
                inputs[i].u.ki.wVk = (ushort)(keys[i] & 0xFF);
                inputs[i].u.ki.dwFlags = keys[i] > 0xFF ? 2u : 0u;   // 2 = KEYEVENTF_KEYUP (código | 0x100 = soltar)
                inputs[i].u.ki.dwExtraInfo = SELF_MAGIC;
            }
            SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
        }

        /// <summary>
        /// Traz a janela para a frente sem fazer ela piscar (o piscar mostra a barra do Windows escondida). Devolve true se ficou na frente.
        /// O notch nunca recebe o clique (quem recebe é o WebView2) e não tem direito de pôr outra janela na frente:
        /// 1. minimizada: SW_RESTORE já ativa (o Windows deixa restaurar sem esse direito); nada de SetForegroundWindow antes,
        ///    que negado faz a janela piscar;
        /// 2. atrás de outra: Alt injetado pelo notch e apertado enquanto pede a frente (a última entrada passa a ser do notch,
        ///    o que libera o pedido), esperando o Windows processar o Alt (sem a espera o pedido pode chegar antes e ser negado);
        ///    0xE8 antes de soltar o Alt, para nenhum app ver um "Alt sozinho" (que abre o menu dele);
        /// 3. negado mesmo assim: para o piscar na hora.
        /// App travado: só restaura sem esperar (ShowWindow esperaria o app responder).
        /// </summary>
        public static bool Activate(long hwnd) {
            IntPtr h = new IntPtr(hwnd);
            if (IsFront(h)) return true;
            if (IsHungAppWindow(h)) { if (IsIconic(h)) ShowWindowAsync(h, 9); return false; }
            if (IsIconic(h)) {
                ShowWindow(h, 9);   // 9 = SW_RESTORE
                if (IsFront(h)) return true;
            }
            bool altWasDown = (GetAsyncKeyState(VK_MENU) & 0x8000) != 0;
            if (!altWasDown) {
                Keys(VK_MENU);
                for (int waited = 0; waited < ALT_WAIT_MS && (GetAsyncKeyState(VK_MENU) & 0x8000) == 0; waited++) System.Threading.Thread.Sleep(1);
            }
            bool ok = SetForegroundWindow(h);
            if (!altWasDown) Keys(VK_NONE, VK_NONE | 0x100, VK_MENU | 0x100);
            if (ok || IsFront(h)) return true;
            StopFlash(h);
            return false;
        }

        /// <summary>Para o piscar da janela (e o botão laranja na barra do Windows)</summary>
        public static void StopFlash(long hwnd) { StopFlash(new IntPtr(hwnd)); }
        static void StopFlash(IntPtr h) {
            var f = new FLASHWINFO();
            f.cbSize = Marshal.SizeOf(typeof(FLASHWINFO));
            f.hwnd = h;
            f.dwFlags = 0;   // FLASHW_STOP
            FlashWindowEx(ref f);
        }

        /// <summary>Pede para a janela fechar (WM_CLOSE): o app decide se pergunta antes</summary>
        public static void Close(long hwnd) { PostMessage(new IntPtr(hwnd), 0x10, IntPtr.Zero, IntPtr.Zero); }

        /// <summary>Janela da frente; diálogo ou janela filha vira a janela principal dona dela. 0 se não há</summary>
        public static long Foreground() {
            IntPtr h = GetForegroundWindow();
            if (h == IntPtr.Zero) return 0;
            IntPtr root = GetAncestor(h, 3);   // 3 = GA_ROOTOWNER
            return (root != IntPtr.Zero ? root : h).ToInt64();
        }
    }
}
