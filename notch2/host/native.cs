public delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);
[DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hwnd, System.Text.StringBuilder text, int max);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hwnd, int cmd);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
[DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, int flags, IntPtr extra);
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

// Traz a janela para frente (o toque de Alt libera o SetForegroundWindow para um processo em segundo plano)
public static bool FocusWindow(IntPtr h) {
    if (h == IntPtr.Zero) return false;
    if (IsIconic(h)) ShowWindow(h, 9);
    keybd_event(0x12, 0, 0, IntPtr.Zero);
    keybd_event(0x12, 0, 2, IntPtr.Zero);
    return SetForegroundWindow(h);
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
