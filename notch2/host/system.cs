using System;
using System.Runtime.InteropServices;
namespace Notch2 {
    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume {
        int RegisterControlChangeNotify(IntPtr p); int UnregisterControlChangeNotify(IntPtr p); int GetChannelCount(out int c);
        int SetMasterVolumeLevel(float db, ref Guid ctx); int SetMasterVolumeLevelScalar(float level, ref Guid ctx);
        int GetMasterVolumeLevel(out float db); int GetMasterVolumeLevelScalar(out float level);
        int SetChannelVolumeLevel(uint ch, float db, ref Guid ctx); int SetChannelVolumeLevelScalar(uint ch, float level, ref Guid ctx);
        int GetChannelVolumeLevel(uint ch, out float db); int GetChannelVolumeLevelScalar(uint ch, out float level);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice { int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator { int NotImpl1(); int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice dev); }

    // Volume da saída de áudio padrão (pega o dispositivo a cada chamada: fone/caixa podem trocar)
    public static class Audio {
        static IAudioEndpointVolume Endpoint() {
            // Pelo CLSID, como audio.cs, osd-keys.cs e bluetooth.cs: com classe COM própria, "new" pode devolver o objeto de outra classe do host e o cast falha
            var en = (IMMDeviceEnumerator)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")));
            IMMDevice dev;
            Marshal.ThrowExceptionForHR(en.GetDefaultAudioEndpoint(0, 1, out dev));   // 0 = saída, 1 = multimídia
            var iid = typeof(IAudioEndpointVolume).GUID;
            object o;
            Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out o));
            return (IAudioEndpointVolume)o;
        }
        public static int GetVolume() { float v; Endpoint().GetMasterVolumeLevelScalar(out v); return (int)Math.Round(v * 100); }
        public static bool GetMute() { bool m; Endpoint().GetMute(out m); return m; }
        public static void SetVolume(int pct) { var g = Guid.Empty; Endpoint().SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, pct)) / 100f, ref g); }
        public static void SetMute(bool mute) { var g = Guid.Empty; Endpoint().SetMute(mute, ref g); }
    }

    public static class Sys {
        [DllImport("kernel32.dll")] static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
        static long lastIdle, lastTotal;
        // Uso de CPU (%) desde a chamada anterior (kernel já inclui o tempo ocioso)
        public static int CpuPercent() {
            long idle, kernel, user;
            if (!GetSystemTimes(out idle, out kernel, out user)) return -1;
            long total = kernel + user, dIdle = idle - lastIdle, dTotal = total - lastTotal;
            lastIdle = idle; lastTotal = total;
            if (dTotal <= 0) return 0;
            return (int)Math.Round(Math.Max(0, Math.Min(100, (dTotal - dIdle) * 100.0 / dTotal)));
        }

        [StructLayout(LayoutKind.Sequential)]
        struct MEMORYSTATUSEX { public uint dwLength, dwMemoryLoad; public ulong ullTotalPhys, ullAvailPhys, ullTotalPageFile, ullAvailPageFile, ullTotalVirtual, ullAvailVirtual, ullAvailExtendedVirtual; }
        [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX m);
        // [usada, total] em bytes
        public static ulong[] Memory() {
            var m = new MEMORYSTATUSEX();
            m.dwLength = (uint)Marshal.SizeOf(m);
            GlobalMemoryStatusEx(ref m);
            return new ulong[] { m.ullTotalPhys - m.ullAvailPhys, m.ullTotalPhys };
        }

        [StructLayout(LayoutKind.Sequential)]
        struct SYSTEM_POWER_STATUS { public byte ACLineStatus, BatteryFlag, BatteryLifePercent, SystemStatusFlag; public int BatteryLifeTime, BatteryFullLifeTime; }
        [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out SYSTEM_POWER_STATUS s);
        // [% (255 = sem bateria), na tomada (1/0), carregando (1/0)]
        public static int[] Power() {
            SYSTEM_POWER_STATUS s;
            GetSystemPowerStatus(out s);
            return new int[] { s.BatteryLifePercent, s.ACLineStatus == 1 ? 1 : 0, (s.BatteryFlag & 8) != 0 ? 1 : 0 };
        }

    }

    // Idioma do teclado (US / ABNT): o da janela em primeiro plano (o notch nunca pega o foco, então é o app em que você digita)
    public static class KeyboardLayouts {
        [DllImport("user32.dll")] static extern int GetKeyboardLayoutList(int count, IntPtr[] list);
        [DllImport("user32.dll")] static extern IntPtr GetKeyboardLayout(uint threadId);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
        const uint WM_INPUTLANGCHANGEREQUEST = 0x50;

        // Layouts instalados, um por idioma (o padrão do idioma primeiro: variantes que o Windows carrega sozinho ficam de fora)
        public static long[] List() {
            int n = GetKeyboardLayoutList(0, null);
            var all = new IntPtr[n];
            GetKeyboardLayoutList(n, all);
            var byLang = new System.Collections.Generic.Dictionary<int, long>();
            var order = new System.Collections.Generic.List<int>();
            foreach (var h in all) {
                long v = h.ToInt64();
                int lang = (int)(v & 0xFFFF);
                bool standard = ((v >> 16) & 0xFFFF) == lang;
                if (!byLang.ContainsKey(lang)) { byLang[lang] = v; order.Add(lang); }
                else if (standard) byLang[lang] = v;
            }
            var result = new long[order.Count];
            for (int i = 0; i < order.Count; i++) result[i] = byLang[order[i]];
            return result;
        }

        /// <summary>Layout da janela em primeiro plano</summary>
        public static long Current() {
            uint pid;
            uint tid = GetWindowThreadProcessId(GetForegroundWindow(), out pid);
            return GetKeyboardLayout(tid).ToInt64();
        }

        /// <summary>Pede à janela em primeiro plano para trocar de layout (o mesmo que o Win+Espaço faz)</summary>
        public static bool Switch(long layout) {
            return PostMessage(GetForegroundWindow(), WM_INPUTLANGCHANGEREQUEST, IntPtr.Zero, new IntPtr(layout));
        }
    }
}
