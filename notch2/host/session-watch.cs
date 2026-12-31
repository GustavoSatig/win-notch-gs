// Sinais de "ninguém está vendo a tela": sessão bloqueada (WTSRegisterSessionNotification) e tela apagada (GUID_CONSOLE_DISPLAY_STATE),
// numa janela de mensagens própria (oculta, nunca mostrada; molde do mic-key.cs). Só avisa quando um dos dois muda; quem decide o que fazer é o sleep.ps1.
// NÃO é gancho de teclado nem de mouse, e nada vai para log, arquivo ou interface.
// Locked e DisplayOff começam falsos: o Windows não manda o estado do bloqueio ao registrar (notch aberto com a tela já bloqueada fica acordado);
// o estado da tela ele manda uma vez, logo depois do registro.
// Autossuficiente: não usa os tipos dos outros .cs do host. Compila no Add-Type do PowerShell 5.1 (C# 5: sem ?., $"" nem out var). Referencia WindowsBase (Dispatcher).
// Usar só na thread da janela do host (as mensagens chegam pelo laço dela).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Windows.Threading;

namespace Notch2.SessionSignals {
    delegate IntPtr SessionWndProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);

    /// <summary>
    /// Avisa o Dispatcher quando Locked ou DisplayOff mudam. LockRegistered e DisplayRegistered = falso quando o Windows recusou aquele aviso
    /// (o sinal dele nunca chega: o notch segue acordado). Dispose desfaz os registros e destrói a janela
    /// </summary>
    public sealed class Watch : IDisposable {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct WNDCLASSEX {
            public int cbSize; public uint style; public SessionWndProc lpfnWndProc; public int cbClsExtra; public int cbWndExtra;
            public IntPtr hInstance; public IntPtr hIcon; public IntPtr hCursor; public IntPtr hbrBackground;
            public string lpszMenuName; public string lpszClassName; public IntPtr hIconSm;
        }
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern ushort RegisterClassEx(ref WNDCLASSEX wc);
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern IntPtr CreateWindowEx(int exStyle, string cls, string title, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr param);
        [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr hwnd);
        [DllImport("user32.dll")] static extern IntPtr DefWindowProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);
        [DllImport("wtsapi32.dll", SetLastError = true)] static extern bool WTSRegisterSessionNotification(IntPtr hwnd, int flags);
        [DllImport("wtsapi32.dll")] static extern bool WTSUnRegisterSessionNotification(IntPtr hwnd);
        [DllImport("wtsapi32.dll", EntryPoint = "WTSQuerySessionInformationW", SetLastError = true)]
        static extern bool WTSQuerySessionInformation(IntPtr server, int sessionId, int infoClass, out IntPtr buffer, out int bytes);
        [DllImport("wtsapi32.dll")] static extern void WTSFreeMemory(IntPtr buffer);
        [DllImport("user32.dll", SetLastError = true)] static extern IntPtr RegisterPowerSettingNotification(IntPtr recipient, ref Guid setting, int flags);
        [DllImport("user32.dll")] static extern bool UnregisterPowerSettingNotification(IntPtr handle);

        const uint WM_POWERBROADCAST = 0x218, WM_WTSSESSION_CHANGE = 0x2B1, WS_POPUP = 0x80000000;
        const int PBT_POWERSETTINGCHANGE = 0x8013;
        const int WTS_SESSION_LOCK = 7, WTS_SESSION_UNLOCK = 8;
        const int NOTIFY_FOR_THIS_SESSION = 0;
        const int DEVICE_NOTIFY_WINDOW_HANDLE = 0;
        const int WTS_CURRENT_SESSION = -1, WTS_SESSION_INFO_EX = 25;
        const int EX_STYLE = 0x80 | 0x08000000;   // TOOLWINDOW | NOACTIVATE: janela que ninguém vê nem ativa
        const string CLASS_NAME = "Notch2SessionSignalsWnd";
        static readonly Guid DISPLAY_STATE = new Guid("6fe69556-704a-47a0-8f24-c28d936fda47");   // GUID_CONSOLE_DISPLAY_STATE: 0 apagada, 1 ligada, 2 escurecida

        static bool classRegistered;
        static SessionWndProc proc;   // guardado em campo: o coletor de lixo não pode soltar o delegate da classe
        static readonly Dictionary<IntPtr, Watch> instances = new Dictionary<IntPtr, Watch>();

        readonly Dispatcher dispatcher;
        readonly Action onChange;
        IntPtr hwnd;
        IntPtr powerHandle;
        bool lockOn;

        /// <summary>Sessão bloqueada (Win+L)</summary>
        public bool Locked { get; private set; }
        /// <summary>Tela apagada pelo Windows. Escurecida conta como ligada</summary>
        public bool DisplayOff { get; private set; }
        public bool LockRegistered { get { return lockOn; } }
        public bool DisplayRegistered { get { return powerHandle != IntPtr.Zero; } }
        /// <summary>Janela de mensagens (testes: sinais falsos mandados a ela)</summary>
        public IntPtr Handle { get { return hwnd; } }

        public Watch(Dispatcher dispatcher, Action onChange) {
            this.dispatcher = dispatcher;
            this.onChange = onChange;
            if (!classRegistered) {
                proc = WndProc;
                WNDCLASSEX wc = new WNDCLASSEX();
                wc.cbSize = Marshal.SizeOf(typeof(WNDCLASSEX));
                wc.lpfnWndProc = proc;
                wc.hInstance = GetModuleHandle(null);
                wc.lpszClassName = CLASS_NAME;
                // 1410 = classe já registrada (outra instância do host na mesma sessão de teste)
                if (RegisterClassEx(ref wc) == 0 && Marshal.GetLastWin32Error() != 1410) throw new InvalidOperationException("RegisterClassEx: " + Marshal.GetLastWin32Error());
                classRegistered = true;
            }
            hwnd = CreateWindowEx(EX_STYLE, CLASS_NAME, "", WS_POPUP, 0, 0, 1, 1, IntPtr.Zero, IntPtr.Zero, GetModuleHandle(null), IntPtr.Zero);
            if (hwnd == IntPtr.Zero) throw new InvalidOperationException("CreateWindowEx: " + Marshal.GetLastWin32Error());
            lock (instances) { instances[hwnd] = this; }
            try { lockOn = WTSRegisterSessionNotification(hwnd, NOTIFY_FOR_THIS_SESSION); } catch { lockOn = false; }
            try { Guid setting = DISPLAY_STATE; powerHandle = RegisterPowerSettingNotification(hwnd, ref setting, DEVICE_NOTIFY_WINDOW_HANDLE); } catch { powerHandle = IntPtr.Zero; }
        }

        /// <summary>Põe os dois sinais nestes valores sem avisar (o sleep.ps1 usa quando a conferência desmente um sinal)</summary>
        public void Reset(bool locked, bool displayOff) { Locked = locked; DisplayOff = displayOff; }

        /// <summary>Estado do bloqueio perguntado na hora ao Windows: 1 bloqueada, 0 desbloqueada, -1 não respondeu</summary>
        public static int QueryLocked() {
            IntPtr buffer = IntPtr.Zero;
            try {
                int bytes;
                if (!WTSQuerySessionInformation(IntPtr.Zero, WTS_CURRENT_SESSION, WTS_SESSION_INFO_EX, out buffer, out bytes)) return -1;
                // WTSINFOEXW: Level (0), depois WTSINFOEX_LEVEL1_W alinhado em 8: SessionId (8), SessionState (12), SessionFlags (16)
                if (bytes < 20 || Marshal.ReadInt32(buffer, 0) != 1) return -1;
                int flags = Marshal.ReadInt32(buffer, 16);
                if (flags == 0) return 1;   // WTS_SESSIONSTATE_LOCK
                if (flags == 1) return 0;   // WTS_SESSIONSTATE_UNLOCK
                return -1;
            } catch { return -1; }
            finally { if (buffer != IntPtr.Zero) WTSFreeMemory(buffer); }
        }

        static IntPtr WndProc(IntPtr h, uint msg, IntPtr wParam, IntPtr lParam) {
            if (msg == WM_WTSSESSION_CHANGE || msg == WM_POWERBROADCAST) {
                Watch self;
                lock (instances) { instances.TryGetValue(h, out self); }
                if (self != null) {
                    try {
                        if (msg == WM_WTSSESSION_CHANGE) self.OnSession(wParam.ToInt64());
                        else if (wParam.ToInt64() == PBT_POWERSETTINGCHANGE && lParam != IntPtr.Zero) self.OnPower(lParam);
                    } catch { }   // exceção nunca pode voltar para o Windows
                }
                if (msg == WM_POWERBROADCAST) return new IntPtr(1);
                return IntPtr.Zero;
            }
            return DefWindowProc(h, msg, wParam, lParam);
        }

        void OnSession(long what) {
            if (what == WTS_SESSION_LOCK) Set(true, DisplayOff);
            else if (what == WTS_SESSION_UNLOCK) Set(false, DisplayOff);
        }

        // POWERBROADCAST_SETTING: GUID (0), DataLength (16), Data (20)
        void OnPower(IntPtr setting) {
            Guid id = (Guid)Marshal.PtrToStructure(setting, typeof(Guid));
            if (id != DISPLAY_STATE || Marshal.ReadInt32(setting, 16) < 4) return;
            Set(Locked, Marshal.ReadInt32(setting, 20) == 0);
        }

        void Set(bool locked, bool displayOff) {
            if (locked == Locked && displayOff == DisplayOff) return;
            Locked = locked; DisplayOff = displayOff;
            if (onChange != null) dispatcher.BeginInvoke(onChange);
        }

        public void Dispose() {
            if (hwnd == IntPtr.Zero) return;
            lock (instances) { instances.Remove(hwnd); }
            if (lockOn) { WTSUnRegisterSessionNotification(hwnd); lockOn = false; }
            if (powerHandle != IntPtr.Zero) { UnregisterPowerSettingNotification(powerHandle); powerHandle = IntPtr.Zero; }
            DestroyWindow(hwnd);
            hwnd = IntPtr.Zero;
        }
    }
}
