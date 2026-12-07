public delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);
[DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hwnd, System.Text.StringBuilder text, int max);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hwnd, int cmd);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
[DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd, int cmd);
[DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr hwnd);
[DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
[DllImport("user32.dll")] static extern uint SendInput(uint count, FOCUS_INPUT[] inputs, int size);
[DllImport("user32.dll")] static extern bool FlashWindowEx(ref FLASHWINFO info);
[DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SHDefExtractIcon(string file, int index, uint flags, out IntPtr large, out IntPtr small, uint size);
[DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr icon);

// Primeira janela visível cujo título contém "part"; prefere a que também contém "prefer"
public static IntPtr FindWindowContaining(string part, string prefer) {
    IntPtr best = IntPtr.Zero, fallback = IntPtr.Zero;
    EnumWindows(delegate (IntPtr h, IntPtr l) {
        if (!IsWindowVisible(h)) return true;
        var sb = new System.Text.StringBuilder(512);
        GetWindowText(h, sb, 512);
        string t = sb.ToString();
        if (t.IndexOf(part, StringComparison.OrdinalIgnoreCase) < 0) return true;
        if (!string.IsNullOrEmpty(prefer) && t.IndexOf(prefer, StringComparison.OrdinalIgnoreCase) >= 0) { best = h; return false; }
        if (fallback == IntPtr.Zero) fallback = h;
        return true;
    }, IntPtr.Zero);
    return best != IntPtr.Zero ? best : fallback;
}

// ---------- Foco: trazer uma janela para a frente sem piscar ----------
// O piscar (botão laranja) mostra a barra do Windows escondida. Todo clique do notch que traz uma janela usa FocusWindow.
[StructLayout(LayoutKind.Sequential)] struct FOCUS_MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }
[StructLayout(LayoutKind.Sequential)] struct FOCUS_KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr dwExtraInfo; }
[StructLayout(LayoutKind.Explicit)] struct FOCUS_UNION { [FieldOffset(0)] public FOCUS_MOUSEINPUT mi; [FieldOffset(0)] public FOCUS_KEYBDINPUT ki; }
[StructLayout(LayoutKind.Sequential)] struct FOCUS_INPUT { public uint type; public FOCUS_UNION u; }
[StructLayout(LayoutKind.Sequential)] struct FLASHWINFO { public int cbSize; public IntPtr hwnd; public int dwFlags; public int uCount; public int dwTimeout; }

const int FOCUS_VK_MENU = 0x12, FOCUS_VK_NONE = 0xE8;   // Alt; 0xE8 = tecla sem função (Alt seguido dela não abre o menu do app)
const int FOCUS_ALT_WAIT_MS = 50;                       // espera o Windows processar o Alt injetado antes de pedir a frente
static readonly IntPtr FOCUS_SELF_MAGIC = new IntPtr(0x4E57534B);   // marca das teclas injetadas pelo notch (o gancho da tecla Win ignora)
static readonly System.Collections.Generic.Dictionary<long, long> focusRequested = new System.Collections.Generic.Dictionary<long, long>();   // janela -> quando o notch pediu a frente (ticks UTC)

// Janela da frente é esta (ou um diálogo dela)?
static bool IsFront(IntPtr h) {
    IntPtr f = GetForegroundWindow();
    if (f == IntPtr.Zero) return false;
    return f == h || GetAncestor(f, 3) == h;   // 3 = GA_ROOTOWNER
}

static void FocusKeys(params int[] keys) {
    FOCUS_INPUT[] inputs = new FOCUS_INPUT[keys.Length];
    for (int i = 0; i < keys.Length; i++) {
        inputs[i].type = 1;   // INPUT_KEYBOARD
        inputs[i].u.ki.wVk = (ushort)(keys[i] & 0xFF);
        inputs[i].u.ki.dwFlags = keys[i] > 0xFF ? 2u : 0u;   // 2 = KEYEVENTF_KEYUP (código | 0x100 = soltar)
        inputs[i].u.ki.dwExtraInfo = FOCUS_SELF_MAGIC;
    }
    SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(FOCUS_INPUT)));
}

// Anota o pedido (o dock ignora o piscar que vier dele logo depois); esquece pedidos com mais de 10 s
static void MarkFocusRequest(long hwnd) {
    long now = DateTime.UtcNow.Ticks;
    var old = new System.Collections.Generic.List<long>();
    foreach (var kv in focusRequested) if (now - kv.Value > 100000000) old.Add(kv.Key);
    foreach (long k in old) focusRequested.Remove(k);
    focusRequested[hwnd] = now;
}

// Quando o notch pediu a frente para esta janela pela última vez (ticks UTC); 0 = nos últimos 10 s, não pediu
public static long FocusRequestedTicks(long hwnd) {
    long at;
    return focusRequested.TryGetValue(hwnd, out at) ? at : 0;
}

// Para o piscar da janela (e o botão laranja na barra do Windows)
static void StopFlash(IntPtr h) {
    var f = new FLASHWINFO();
    f.cbSize = Marshal.SizeOf(typeof(FLASHWINFO));
    f.hwnd = h;
    f.dwFlags = 0;   // FLASHW_STOP
    FlashWindowEx(ref f);
}

// Traz a janela para a frente sem fazer ela piscar. Devolve true se ficou na frente.
// O notch é NOACTIVATE e roda em segundo plano: não tem direito de pôr outra janela na frente.
// 1. minimizada: SW_RESTORE já ativa (o Windows deixa restaurar sem esse direito); nada de SetForegroundWindow antes,
//    que negado faz a janela piscar;
// 2. atrás de outra: Alt injetado pelo notch e apertado enquanto pede a frente (a última entrada passa a ser do notch,
//    o que libera o pedido), esperando o Windows processar o Alt (sem a espera o pedido pode chegar antes e ser negado);
//    0xE8 antes de soltar o Alt, para nenhum app ver um "Alt sozinho" (que abre o menu dele);
// 3. negado mesmo assim: para o piscar na hora.
// App travado: só restaura sem esperar (ShowWindow esperaria o app responder).
public static bool FocusWindow(IntPtr h) {
    if (h == IntPtr.Zero) return false;
    if (IsFront(h)) return true;
    MarkFocusRequest(h.ToInt64());
    if (IsHungAppWindow(h)) { if (IsIconic(h)) ShowWindowAsync(h, 9); return false; }
    if (IsIconic(h)) {
        ShowWindow(h, 9);   // 9 = SW_RESTORE
        if (IsFront(h)) return true;
    }
    bool altWasDown = (GetAsyncKeyState(FOCUS_VK_MENU) & 0x8000) != 0;
    if (!altWasDown) {
        FocusKeys(FOCUS_VK_MENU);
        for (int waited = 0; waited < FOCUS_ALT_WAIT_MS && (GetAsyncKeyState(FOCUS_VK_MENU) & 0x8000) == 0; waited++) System.Threading.Thread.Sleep(1);
    }
    bool ok = SetForegroundWindow(h);
    if (!altWasDown) FocusKeys(FOCUS_VK_NONE, FOCUS_VK_NONE | 0x100, FOCUS_VK_MENU | 0x100);
    if (ok || IsFront(h)) return true;
    StopFlash(h);
    return false;
}
[StructLayout(LayoutKind.Sequential)] public struct BLURBEHIND { public int Flags; public bool Enable; public IntPtr Region; public bool TransitionOnMaximized; }
[DllImport("dwmapi.dll")] public static extern int DwmEnableBlurBehindWindow(IntPtr hwnd, ref BLURBEHIND bb);
[DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);
[DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hwnd, int index);
[DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr hwnd, int index, int value);
[DllImport("gdi32.dll")] public static extern IntPtr CreateRectRgn(int x1, int y1, int x2, int y2);
[DllImport("user32.dll")] public static extern int SetWindowRgn(IntPtr hwnd, IntPtr region, bool redraw);
[StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
[StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
[DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out RECT r);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
[DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);

// Posição do cursor em pixels físicos
public static int[] Cursor() {
    POINT p;
    GetCursorPos(out p);
    return new int[] { p.X, p.Y };
}

// Botão principal do mouse/touchpad apertado? (com os botões trocados, o principal é o direito físico)
public static bool PrimaryButtonDown() {
    int key = GetSystemMetrics(23) != 0 ? 0x02 : 0x01;   // 23 = SM_SWAPBUTTON; 0x01 = esquerdo, 0x02 = direito
    return (GetAsyncKeyState(key) & 0x8000) != 0;
}

// Move a janela (pixels físicos) sem mudar tamanho, ordem nem foco
public static void MoveTo(IntPtr hwnd, int x, int y) {
    SetWindowPos(hwnd, IntPtr.Zero, x, y, 0, 0, 0x0001 | 0x0004 | 0x0010);   // NOSIZE | NOZORDER | NOACTIVATE
}

// Devolve ao Windows a memória que o processo não está usando (working set; volta sob demanda)
[DllImport("kernel32.dll")] public static extern IntPtr GetCurrentProcess();
[DllImport("kernel32.dll")] public static extern bool SetProcessWorkingSetSize(IntPtr process, IntPtr min, IntPtr max);
public static void TrimMemory() {
    GC.Collect(); GC.WaitForPendingFinalizers(); GC.Collect();
    SetProcessWorkingSetSize(GetCurrentProcess(), (IntPtr)(-1), (IntPtr)(-1));
}

// Cursor dentro do retângulo (l,t,r,b) em pixels físicos relativos à janela?
public static bool CursorInside(IntPtr hwnd, int l, int t, int r, int b) {
    POINT p; RECT w;
    if (!GetCursorPos(out p) || !GetWindowRect(hwnd, out w)) return true;
    int x = p.X - w.Left, y = p.Y - w.Top;
    return x >= l && x < r && y >= t && y < b;
}
