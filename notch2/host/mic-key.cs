// Atalho global (mudo do microfone: Ctrl+Alt+M ou Pause; cartão do Claude: Ctrl+Alt+Enter e Ctrl+Alt+Backspace) pelo RegisterHotKey, numa janela de mensagens própria (molde do dock.cs).
// NÃO é gancho de teclado: o Windows só avisa esta combinação, nenhuma outra tecla passa por aqui. Nada vai para log, arquivo ou interface além do "apertou".
// Autossuficiente: não usa os tipos dos outros .cs do host. Compila no Add-Type do PowerShell 5.1 (C# 5: sem ?., $"" nem out var). Referencia WindowsBase (Dispatcher).
// Usar só na thread da janela do host (as mensagens chegam pelo laço dela).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Windows.Threading;

namespace Notch2.MicKey {
    /// <summary>Combinação de teclas do atalho: o texto do config (ctrlAltM, pause) vira modificadores e tecla virtual. Sem Windows nenhum (testável)</summary>
    public static class Spec {
        public const uint MOD_ALT = 0x1, MOD_CONTROL = 0x2, MOD_NOREPEAT = 0x4000;   // NOREPEAT: segurar a tecla não fica ligando e desligando o mudo
        public const uint VK_M = 0x4D, VK_PAUSE = 0x13, VK_RETURN = 0x0D, VK_BACK = 0x08;

        /// <summary>Valores aceitos (os de Ajustes; "off" = sem atalho)</summary>
        public static readonly string[] Names = new string[] { "off", "ctrlAltM", "pause" };

        /// <summary>
        /// Atalhos do cartão de permissão do Claude (ask-keys.ps1): Ctrl+Alt+Enter permite, Ctrl+Alt+Backspace nega. NÃO fazem parte de Names (não são opções do microfone)
        /// e só entram por TryParse. Não usam letra porque Ctrl+Alt é o mesmo que AltGr em teclado com AltGr
        /// </summary>
        public const string AskAllow = "ctrlAltEnter", AskDeny = "ctrlAltBackspace";

        /// <summary>modifiers e tecla do atalho; false para "off" e para qualquer texto desconhecido</summary>
        public static bool TryParse(string name, out uint modifiers, out uint vk) {
            modifiers = 0; vk = 0;
            if (name == "ctrlAltM") { modifiers = MOD_CONTROL | MOD_ALT | MOD_NOREPEAT; vk = VK_M; return true; }
            if (name == "pause") { modifiers = MOD_NOREPEAT; vk = VK_PAUSE; return true; }
            if (name == AskAllow) { modifiers = MOD_CONTROL | MOD_ALT | MOD_NOREPEAT; vk = VK_RETURN; return true; }
            if (name == AskDeny) { modifiers = MOD_CONTROL | MOD_ALT | MOD_NOREPEAT; vk = VK_BACK; return true; }
            return false;
        }
    }

    delegate IntPtr MicWndProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);

    /// <summary>
    /// Registra o atalho e avisa o Dispatcher a cada aperto. Registered = false quando o Windows recusou (Error = 1409: outro programa já usa a combinação).
    /// Dispose solta o atalho e destrói a janela; nunca mexe no microfone.
    /// </summary>
    public sealed class Hotkey : IDisposable {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct WNDCLASSEX {
            public int cbSize; public uint style; public MicWndProc lpfnWndProc; public int cbClsExtra; public int cbWndExtra;
            public IntPtr hInstance; public IntPtr hIcon; public IntPtr hCursor; public IntPtr hbrBackground;
            public string lpszMenuName; public string lpszClassName; public IntPtr hIconSm;
        }
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern ushort RegisterClassEx(ref WNDCLASSEX wc);
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern IntPtr CreateWindowEx(int exStyle, string cls, string title, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr param);
        [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr hwnd);
        [DllImport("user32.dll")] static extern IntPtr DefWindowProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll", SetLastError = true)] static extern bool RegisterHotKey(IntPtr hwnd, int id, uint modifiers, uint vk);
        [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hwnd, int id);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);

        const uint WM_HOTKEY = 0x312, WS_POPUP = 0x80000000;
        const int EX_STYLE = 0x80 | 0x08000000;   // TOOLWINDOW | NOACTIVATE: janela que ninguém vê nem ativa
        const int HOTKEY_ID = 0x4D31;
        const string CLASS_NAME = "Notch2MicKeyWnd";

        static bool registered;
        static MicWndProc proc;   // guardado em campo: o coletor de lixo não pode soltar o delegate da classe
        static readonly Dictionary<IntPtr, Hotkey> instances = new Dictionary<IntPtr, Hotkey>();

        readonly Dispatcher dispatcher;
        readonly Action onPress;
        IntPtr hwnd;
        bool hotkeyOn;

        /// <summary>Combinação pedida (ctrlAltM, pause; no cartão do Claude, ctrlAltEnter e ctrlAltBackspace)</summary>
        public readonly string Name;
        /// <summary>O Windows aceitou a combinação</summary>
        public bool Registered { get { return hotkeyOn && hwnd != IntPtr.Zero; } }
        /// <summary>0 = ok; senão o código do Windows (1409 = combinação já usada por outro programa)</summary>
        public int Error;
        /// <summary>Quantos apertos viraram aviso (testes e diagnóstico)</summary>
        public volatile int Presses;

        public Hotkey(Dispatcher dispatcher, Action onPress, string name) {
            this.dispatcher = dispatcher;
            this.onPress = onPress;
            Name = name;
            uint mods, vk;
            if (!Spec.TryParse(name, out mods, out vk)) throw new ArgumentException("atalho desconhecido");
            if (!registered) {
                proc = WndProc;
                WNDCLASSEX wc = new WNDCLASSEX();
                wc.cbSize = Marshal.SizeOf(typeof(WNDCLASSEX));
                wc.lpfnWndProc = proc;
                wc.hInstance = GetModuleHandle(null);
                wc.lpszClassName = CLASS_NAME;
                // 1410 = classe já registrada (outra instância do host na mesma sessão de teste)
                if (RegisterClassEx(ref wc) == 0 && Marshal.GetLastWin32Error() != 1410) throw new InvalidOperationException("RegisterClassEx: " + Marshal.GetLastWin32Error());
                registered = true;
            }
            hwnd = CreateWindowEx(EX_STYLE, CLASS_NAME, "", WS_POPUP, 0, 0, 1, 1, IntPtr.Zero, IntPtr.Zero, GetModuleHandle(null), IntPtr.Zero);
            if (hwnd == IntPtr.Zero) throw new InvalidOperationException("CreateWindowEx: " + Marshal.GetLastWin32Error());
            lock (instances) { instances[hwnd] = this; }
            hotkeyOn = RegisterHotKey(hwnd, HOTKEY_ID, mods, vk);
            if (!hotkeyOn) Error = Marshal.GetLastWin32Error();
        }

        static IntPtr WndProc(IntPtr h, uint msg, IntPtr wParam, IntPtr lParam) {
            if (msg == WM_HOTKEY && wParam.ToInt64() == HOTKEY_ID) {
                Hotkey self;
                lock (instances) { instances.TryGetValue(h, out self); }
                if (self != null) self.Raise();
                return IntPtr.Zero;
            }
            return DefWindowProc(h, msg, wParam, lParam);
        }

        void Raise() {
            Presses++;
            if (onPress != null) dispatcher.BeginInvoke(onPress);
        }

        public void Dispose() {
            if (hwnd == IntPtr.Zero) return;
            lock (instances) { instances.Remove(hwnd); }
            if (hotkeyOn) { UnregisterHotKey(hwnd, HOTKEY_ID); hotkeyOn = false; }
            DestroyWindow(hwnd);
            hwnd = IntPtr.Zero;
        }
    }
}
