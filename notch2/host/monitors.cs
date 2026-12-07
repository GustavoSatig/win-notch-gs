// Monitores para o notch: lista das telas (área, área útil, DPI real, nome e chave estável),
// qual tela está num ponto/janela e se o app em primeiro plano cobre a tela do notch (tela cheia).
// Coordenadas no mesmo espaço do processo (GetCursorPos, SetWindowPos): o host é "System DPI aware",
// então o Windows já converte cada tela para a escala do sistema; dividir pela escala dá DIPs do WPF.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace Notch2.Monitors {
    public class MonitorInfo {
        public long Handle;          // HMONITOR (vale até as telas mudarem)
        public string Device;        // \\.\DISPLAY1
        public string Key;           // chave estável (fabricante + produto + instância do monitor)
        public string Name;          // nome amigável (EDID); vazio se o Windows não souber
        public bool Internal;        // tela do próprio note
        public bool Primary;
        public int Left, Top, Right, Bottom;                  // área da tela
        public int WorkLeft, WorkTop, WorkRight, WorkBottom;  // área útil (sem a barra)
        public int Dpi;              // DPI real da tela (96 = 100%)
    }

    public static class Displays {
        [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
        [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct MONITORINFOEX {
            public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szDevice;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct DISPLAY_DEVICE {
            public int cb;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceString;
            public int StateFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceID;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceKey;
        }

        // QueryDisplayConfig: liga \\.\DISPLAYn ao monitor físico (nome do EDID e caminho do dispositivo)
        [StructLayout(LayoutKind.Sequential)] struct LUID { public uint LowPart; public int HighPart; }
        [StructLayout(LayoutKind.Sequential)] struct PATH_SOURCE { public LUID adapterId; public uint id; public uint modeInfoIdx; public uint statusFlags; }
        [StructLayout(LayoutKind.Sequential)] struct RATIONAL { public uint Numerator, Denominator; }
        [StructLayout(LayoutKind.Sequential)]
        struct PATH_TARGET {
            public LUID adapterId; public uint id; public uint modeInfoIdx; public uint outputTechnology; public uint rotation;
            public uint scaling; public RATIONAL refreshRate; public uint scanLineOrdering; public int targetAvailable; public uint statusFlags;
        }
        [StructLayout(LayoutKind.Sequential)] struct PATH_INFO { public PATH_SOURCE sourceInfo; public PATH_TARGET targetInfo; public uint flags; }
        [StructLayout(LayoutKind.Sequential, Size = 64)] struct MODE_INFO { public uint infoType; }
        [StructLayout(LayoutKind.Sequential)] struct INFO_HEADER { public uint type; public uint size; public LUID adapterId; public uint id; }
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct SOURCE_NAME {
            public INFO_HEADER header;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string viewGdiDeviceName;
        }
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct TARGET_NAME {
            public INFO_HEADER header; public uint flags; public uint outputTechnology;
            public ushort edidManufactureId; public ushort edidProductCodeId; public uint connectorInstance;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string monitorFriendlyDeviceName;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string monitorDevicePath;
        }

        delegate bool MonitorEnumProc(IntPtr monitor, IntPtr hdc, ref RECT rect, IntPtr data);
        [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonitorEnumProc callback, IntPtr data);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFOEX info);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplayDevices(string device, uint index, ref DISPLAY_DEVICE info, uint flags);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(POINT p, uint flags);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
        [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
        [DllImport("user32.dll")] static extern uint GetDpiForSystem();
        [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
        [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr monitor, int type, out uint dpiX, out uint dpiY);
        [DllImport("user32.dll")] static extern int GetDisplayConfigBufferSizes(uint flags, out uint paths, out uint modes);
        [DllImport("user32.dll")] static extern int QueryDisplayConfig(uint flags, ref uint paths, [Out] PATH_INFO[] pathArray, ref uint modes, [Out] MODE_INFO[] modeArray, IntPtr topology);
        [DllImport("user32.dll")] static extern int DisplayConfigGetDeviceInfo(ref SOURCE_NAME info);
        [DllImport("user32.dll")] static extern int DisplayConfigGetDeviceInfo(ref TARGET_NAME info);

        const uint MONITOR_DEFAULTTONEAREST = 2;
        const uint MONITORINFOF_PRIMARY = 1;
        const uint QDC_ONLY_ACTIVE_PATHS = 2;
        static readonly IntPtr PER_MONITOR_AWARE_V2 = new IntPtr(-4);

        /// <summary>Quantos pixels do processo valem 1 DIP agora (1 se o processo ainda não é "DPI aware")</summary>
        public static double CoordScale() {
            try { return GetDpiForSystem() / 96.0; } catch { return 1.0; }
        }

        /// <summary>Todas as telas, da esquerda para a direita</summary>
        public static MonitorInfo[] List() {
            var names = ReadDisplayConfig();
            var list = new List<MonitorInfo>();
            MonitorEnumProc proc = delegate (IntPtr h, IntPtr hdc, ref RECT r, IntPtr d) {
                var mi = new MONITORINFOEX();
                mi.cbSize = Marshal.SizeOf(typeof(MONITORINFOEX));
                if (!GetMonitorInfo(h, ref mi)) return true;
                var m = new MonitorInfo();
                m.Handle = h.ToInt64();
                m.Device = mi.szDevice ?? "";
                m.Primary = (mi.dwFlags & MONITORINFOF_PRIMARY) != 0;
                m.Left = mi.rcMonitor.Left; m.Top = mi.rcMonitor.Top; m.Right = mi.rcMonitor.Right; m.Bottom = mi.rcMonitor.Bottom;
                m.WorkLeft = mi.rcWork.Left; m.WorkTop = mi.rcWork.Top; m.WorkRight = mi.rcWork.Right; m.WorkBottom = mi.rcWork.Bottom;
                m.Dpi = RealDpi(h);
                string[] info;
                string path = "";
                if (names.TryGetValue(m.Device, out info)) { m.Name = info[0]; path = info[1]; m.Internal = info[2] == "1"; }
                else m.Name = "";
                if (path == "") path = MonitorDeviceId(m.Device);
                m.Key = KeyFromPath(path);
                if (m.Key == "") m.Key = m.Device + "|" + (m.Right - m.Left) + "x" + (m.Bottom - m.Top);
                list.Add(m);
                return true;
            };
            EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, proc, IntPtr.Zero);
            GC.KeepAlive(proc);
            list.Sort(delegate (MonitorInfo a, MonitorInfo b) { return a.Left != b.Left ? a.Left.CompareTo(b.Left) : a.Top.CompareTo(b.Top); });
            return list.ToArray();
        }

        /// <summary>Tela que contém o ponto (ou a mais perto)</summary>
        public static long At(int x, int y) {
            var p = new POINT(); p.X = x; p.Y = y;
            return MonitorFromPoint(p, MONITOR_DEFAULTTONEAREST).ToInt64();
        }

        /// <summary>Tela onde está a maior parte da janela</summary>
        public static long OfWindow(IntPtr hwnd) {
            return MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST).ToInt64();
        }

        /// <summary>O app em primeiro plano cobre a tela inteira onde o notch está? (área de trabalho e barra não contam)</summary>
        public static bool ForegroundCovers(IntPtr notch) {
            IntPtr fg = GetForegroundWindow();
            if (fg == IntPtr.Zero || notch == IntPtr.Zero) return true;   // sem como saber: mantém o comportamento antigo (some)
            var cls = new StringBuilder(64);
            GetClassName(fg, cls, 64);
            string c = cls.ToString();
            if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd") return false;
            IntPtr monitor = MonitorFromWindow(notch, MONITOR_DEFAULTTONEAREST);
            if (MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST) != monitor) return false;
            // Janela maximizada não é tela cheia: com a barra escondida e sem reserva ela cobre a tela inteira
            if (IsZoomed(fg)) return false;
            RECT r;
            var mi = new MONITORINFOEX();
            mi.cbSize = Marshal.SizeOf(typeof(MONITORINFOEX));
            if (!GetWindowRect(fg, out r) || !GetMonitorInfo(monitor, ref mi)) return true;
            const int slack = 2;   // arredondamento da conversão de escala entre telas
            return r.Left <= mi.rcMonitor.Left + slack && r.Top <= mi.rcMonitor.Top + slack
                && r.Right >= mi.rcMonitor.Right - slack && r.Bottom >= mi.rcMonitor.Bottom - slack;
        }

        // DPI de verdade da tela (fora do modo "por monitor", o Windows devolveria a DPI do sistema)
        static int RealDpi(IntPtr monitor) {
            IntPtr old = IntPtr.Zero;
            try { old = SetThreadDpiAwarenessContext(PER_MONITOR_AWARE_V2); } catch { }
            try {
                uint x, y;
                return GetDpiForMonitor(monitor, 0, out x, out y) == 0 ? (int)x : 96;
            } catch { return 96; }
            finally { if (old != IntPtr.Zero) try { SetThreadDpiAwarenessContext(old); } catch { } }
        }

        // \\.\DISPLAYn -> { nome amigável, caminho do monitor, "1" se for a tela do note }
        static Dictionary<string, string[]> ReadDisplayConfig() {
            var result = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
            try {
                uint np, nm;
                if (GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, out np, out nm) != 0) return result;
                var paths = new PATH_INFO[np];
                var modes = new MODE_INFO[nm];
                if (QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, ref np, paths, ref nm, modes, IntPtr.Zero) != 0) return result;
                for (int i = 0; i < np; i++) {
                    var src = new SOURCE_NAME();
                    src.header.type = 1;   // GET_SOURCE_NAME
                    src.header.size = (uint)Marshal.SizeOf(typeof(SOURCE_NAME));
                    src.header.adapterId = paths[i].sourceInfo.adapterId;
                    src.header.id = paths[i].sourceInfo.id;
                    if (DisplayConfigGetDeviceInfo(ref src) != 0) continue;
                    var tgt = new TARGET_NAME();
                    tgt.header.type = 2;   // GET_TARGET_NAME
                    tgt.header.size = (uint)Marshal.SizeOf(typeof(TARGET_NAME));
                    tgt.header.adapterId = paths[i].targetInfo.adapterId;
                    tgt.header.id = paths[i].targetInfo.id;
                    if (DisplayConfigGetDeviceInfo(ref tgt) != 0) continue;
                    uint tech = tgt.outputTechnology;
                    // 0x80000000 = interna; 11 = DisplayPort embutido; 13 = UDI embutido
                    bool inside = tech == 0x80000000 || tech == 11 || tech == 13;
                    if (!result.ContainsKey(src.viewGdiDeviceName))
                        result[src.viewGdiDeviceName] = new string[] { tgt.monitorFriendlyDeviceName ?? "", tgt.monitorDevicePath ?? "", inside ? "1" : "0" };
                }
            } catch { }
            return result;
        }

        // Caminho do monitor pelo EnumDisplayDevices (reserva se o QueryDisplayConfig falhar)
        static string MonitorDeviceId(string device) {
            try {
                var dd = new DISPLAY_DEVICE();
                dd.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
                if (EnumDisplayDevices(device, 0, ref dd, 1)) return dd.DeviceID ?? "";   // 1 = EDD_GET_DEVICE_INTERFACE_NAME
            } catch { }
            return "";
        }

        // \\?\DISPLAY#BOE0A4D#4&2b0b&0&UID8388688#{guid} -> BOE0A4D#4&2b0b&0&UID8388688
        public static string KeyFromPath(string path) {
            if (string.IsNullOrEmpty(path)) return "";
            string[] parts = path.Split('#');
            if (parts.Length < 3) return path;
            return parts[1] + "#" + parts[2];
        }
    }
}
