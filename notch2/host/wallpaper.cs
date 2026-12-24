// Papel de parede de uma tela (vidro fosco do notch): só LÊ o caminho do arquivo, nunca muda o papel de parede.
// IDesktopWallpaper (shobjidl_core) criado pelo CLSID (Activator.CreateInstance(Type.GetTypeFromCLSID(...))), sem classe [ComImport] própria:
// duas classes com o mesmo CLSID no mesmo processo quebram o `new` (lição do CLAUDE.md). Reserva: HKCU\Control Panel\Desktop\WallPaper.
// Autossuficiente: não usa os tipos dos outros .cs do host. Compila no Add-Type do PowerShell 5.1 (C# 5: sem ?., $"" nem out var).
// Usar na thread da janela do host (STA); o objeto COM é solto em cada chamada (nada fica preso entre uma leitura e outra).
using System;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace Notch2.Wallpaper {
    [StructLayout(LayoutKind.Sequential)]
    public struct WpRect { public int Left, Top, Right, Bottom; }

    // Todos os métodos, na ordem da vtable (a ordem é o contrato com o Windows; os que não usamos ficam declarados só para manter a posição)
    [ComImport, Guid("B92B56A9-8B55-4E14-9A89-0199BBB6F93B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDesktopWallpaper {
        void SetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string monitorId, [MarshalAs(UnmanagedType.LPWStr)] string wallpaper);
        void GetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string monitorId, [MarshalAs(UnmanagedType.LPWStr)] out string wallpaper);
        void GetMonitorDevicePathAt(uint monitorIndex, [MarshalAs(UnmanagedType.LPWStr)] out string monitorId);
        void GetMonitorDevicePathCount(out uint count);
        void GetMonitorRECT([MarshalAs(UnmanagedType.LPWStr)] string monitorId, out WpRect rect);
        void SetBackgroundColor(uint color);
        void GetBackgroundColor(out uint color);
        void SetPosition(int position);
        void GetPosition(out int position);
        void SetSlideshow(IntPtr items);
        void GetSlideshow(out IntPtr items);
        void SetSlideshowOptions(uint options, uint slideshowTick);
        void GetSlideshowOptions(out uint options, out uint slideshowTick);
        void AdvanceSlideshow([MarshalAs(UnmanagedType.LPWStr)] string monitorId, int direction);
        void GetStatus(out int state);
        void Enable([MarshalAs(UnmanagedType.Bool)] bool enable);
    }

    public static class Source {
        const string CLSID_DesktopWallpaper = "C2CF3110-460E-4FC1-B9D0-8A1C0C9CC4BD";

        /// <summary>Arquivo do papel de parede da tela que tem este retângulo (pixels da área de trabalho virtual); a tela mais parecida vence. null = sem arquivo (cor sólida, nada achado)</summary>
        public static string PathFor(int left, int top, int right, int bottom) {
            string found = null;
            bool failed = false;
            object com = null;
            try {
                com = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid(CLSID_DesktopWallpaper)));
                IDesktopWallpaper wp = (IDesktopWallpaper)com;
                uint count; wp.GetMonitorDevicePathCount(out count);
                long bestDistance = long.MaxValue; string bestId = null;
                for (uint i = 0; i < count; i++) {
                    string id; wp.GetMonitorDevicePathAt(i, out id);
                    if (String.IsNullOrEmpty(id)) continue;
                    WpRect r; wp.GetMonitorRECT(id, out r);
                    long d = Math.Abs((long)r.Left - left) + Math.Abs((long)r.Top - top) + Math.Abs((long)r.Right - right) + Math.Abs((long)r.Bottom - bottom);
                    if (d < bestDistance) { bestDistance = d; bestId = id; }
                }
                if (bestId != null) { string path; wp.GetWallpaper(bestId, out path); if (!String.IsNullOrEmpty(path) && File.Exists(path)) found = path; }
            } catch (Exception) {
                failed = true;
            } finally {
                if (com != null) { try { Marshal.ReleaseComObject(com); } catch (Exception) { } }
            }
            // o COM respondeu e a tela não tem arquivo (cor sólida): sem arquivo. O registro só serve se o COM falhou (ele guarda o papel da tela principal, errado nas outras)
            return (found != null || !failed) ? found : RegistryPath();
        }

        /// <summary>Caminho gravado em HKCU\Control Panel\Desktop\WallPaper (o último que o Windows aplicou); null se vazio ou o arquivo não existe</summary>
        public static string RegistryPath() {
            try {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(@"Control Panel\Desktop")) {
                    if (k == null) return null;
                    string v = k.GetValue("WallPaper") as string;
                    if (!String.IsNullOrEmpty(v) && File.Exists(v)) return v;
                }
            } catch (Exception) { }
            return null;
        }
    }
}
