// Aba Apps do notch: janelas abertas (para trazer para frente) e ícones de apps/arquivos em PNG.
// Compila no Add-Type do PowerShell 5.1 (C# 5).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace Notch2.Apps {
    public class WindowInfo {
        public long Handle;
        public string Title;
        public int Pid;
        public string Path;   // .exe do processo ("" se não deu para ler)
    }

    public static class Windows {
        delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder text, int max);
        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint cmd);
        [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);
        [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out int value, int size);
        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder path, ref int size);

        // Janelas de sistema que nunca entram na lista
        static readonly HashSet<string> SKIP_CLASSES = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
            "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "Windows.UI.Core.CoreWindow"
        };

        static string ProcessPath(int pid) {
            IntPtr h = OpenProcess(0x1000, false, pid);   // 0x1000 = PROCESS_QUERY_LIMITED_INFORMATION
            if (h == IntPtr.Zero) return "";
            try {
                var sb = new StringBuilder(1024);
                int size = sb.Capacity;
                return QueryFullProcessImageName(h, 0, sb, ref size) ? sb.ToString() : "";
            } finally { CloseHandle(h); }
        }

        // Janelas do Alt+Tab, da mais recente (em cima) para a mais antiga; ignora as do próprio processo
        public static List<WindowInfo> List(int ownPid) {
            var list = new List<WindowInfo>();
            var paths = new Dictionary<int, string>();
            EnumWindows(delegate (IntPtr h, IntPtr l) {
                if (!IsWindowVisible(h)) return true;
                if (GetWindow(h, 4) != IntPtr.Zero) return true;                 // 4 = GW_OWNER: janela filha de outra (diálogo)
                int ex = GetWindowLong(h, -20);                                   // -20 = estilos estendidos
                if ((ex & 0x80) != 0 && (ex & 0x40000) == 0) return true;        // TOOLWINDOW sem APPWINDOW: fora do Alt+Tab
                if ((ex & 0x08000000) != 0 && (ex & 0x40000) == 0) return true;  // NOACTIVATE (barras, notch...)
                int cloaked;
                if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;   // 14 = DWMWA_CLOAKED: escondida
                var cls = new StringBuilder(256);
                GetClassName(h, cls, 256);
                if (SKIP_CLASSES.Contains(cls.ToString())) return true;
                var title = new StringBuilder(512);
                GetWindowText(h, title, 512);
                if (title.Length == 0) return true;
                int pid;
                GetWindowThreadProcessId(h, out pid);
                if (pid == ownPid) return true;
                string path;
                if (!paths.TryGetValue(pid, out path)) { path = ProcessPath(pid); paths[pid] = path; }
                list.Add(new WindowInfo { Handle = h.ToInt64(), Title = title.ToString(), Pid = pid, Path = path });
                return true;
            }, IntPtr.Zero);
            return list;
        }
    }

    public static class Icons {
        [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IShellItemImageFactory {
            [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr bitmap);
        }
        [StructLayout(LayoutKind.Sequential)] struct SIZE { public int cx, cy; }
        [StructLayout(LayoutKind.Sequential)] struct BITMAP { public int bmType, bmWidth, bmHeight, bmWidthBytes; public ushort bmPlanes, bmBitsPixel; public IntPtr bmBits; }
        [StructLayout(LayoutKind.Sequential)] struct BITMAPINFOHEADER {
            public int biSize, biWidth, biHeight; public short biPlanes, biBitCount;
            public int biCompression, biSizeImage, biXPelsPerMeter, biYPelsPerMeter, biClrUsed, biClrImportant;
        }
        [StructLayout(LayoutKind.Sequential)] struct DIBSECTION {
            public BITMAP dsBm; public BITMAPINFOHEADER dsBmih;
            public int dsBitfields0, dsBitfields1, dsBitfields2; public IntPtr dshSection; public int dsOffset;
        }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
        static extern void SHCreateItemFromParsingName(string path, IntPtr bindCtx, [MarshalAs(UnmanagedType.LPStruct)] Guid iid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory item);
        [DllImport("gdi32.dll")] static extern int GetObject(IntPtr obj, int size, ref DIBSECTION section);
        [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);

        /// <summary>
        /// Ícone de um app ou arquivo ("shell:AppsFolder\&lt;AppID&gt;" ou caminho de .exe) em pixels BGRA pré-multiplicados,
        /// linha a linha de cima para baixo. null se não deu.
        /// </summary>
        public static byte[] Pixels(string parsingName, int size, out int width, out int height) {
            width = 0; height = 0;
            IShellItemImageFactory factory = null;
            IntPtr bmp = IntPtr.Zero;
            try {
                SHCreateItemFromParsingName(parsingName, IntPtr.Zero, typeof(IShellItemImageFactory).GUID, out factory);
                // 0x1 = BIGGERSIZEOK, 0x4 = ICONONLY (ícone, não miniatura do conteúdo)
                if (factory.GetImage(new SIZE { cx = size, cy = size }, 0x1 | 0x4, out bmp) != 0 || bmp == IntPtr.Zero) return null;
                var ds = new DIBSECTION();
                if (GetObject(bmp, Marshal.SizeOf(typeof(DIBSECTION)), ref ds) == 0 || ds.dsBm.bmBits == IntPtr.Zero || ds.dsBm.bmBitsPixel != 32) return null;
                width = ds.dsBm.bmWidth;
                height = ds.dsBm.bmHeight;
                int stride = ds.dsBm.bmWidthBytes;
                var raw = new byte[stride * height];
                Marshal.Copy(ds.dsBm.bmBits, raw, 0, raw.Length);
                if (ds.dsBmih.biHeight < 0) return raw;   // já de cima para baixo
                var flipped = new byte[raw.Length];       // DIB de baixo para cima: inverte as linhas
                for (int y = 0; y < height; y++) Buffer.BlockCopy(raw, (height - 1 - y) * stride, flipped, y * stride, stride);
                return flipped;
            } catch {
                return null;
            } finally {
                if (bmp != IntPtr.Zero) DeleteObject(bmp);
                if (factory != null) Marshal.ReleaseComObject(factory);
            }
        }
    }
}
