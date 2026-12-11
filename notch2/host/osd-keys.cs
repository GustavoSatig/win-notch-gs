// Teclas de volume e mudo no notch: o gancho de teclado engole a tecla (o Windows não mostra o aviso dele) e o próprio host muda o volume
// pelo Core Audio (mudança por aqui não abre o aviso do Windows). Depois conta o resultado para a interface mostrar a barra do notch.
// Autossuficiente: não usa os tipos dos outros .cs do host (nomes COM próprios; o Core Audio é criado pelo CLSID).
// Compila no Add-Type do PowerShell 5.1 (C# 5: sem ?., $"" nem out var). Referencia WindowsBase (Dispatcher).
// PRIVACIDADE: só as teclas de volume/mudo são lidas; nenhuma tecla vai para log, arquivo ou interface.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Threading;

namespace Notch2.KeyOsd {
    /// <summary>Resposta do Decider a uma tecla</summary>
    public class Decision {
        public bool Swallow;   // true = o Windows não recebe esta tecla
        public int Action;     // 0 nenhuma | Decider.UP | Decider.DOWN | Decider.MUTE
    }

    /// <summary>
    /// Regras das teclas de volume, sem Windows nenhum (testável): diz se a tecla é engolida e qual ação o Worker deve fazer.
    /// Tecla injetada (inclusive a que o próprio gancho reinjeta com SELF_MAGIC) sempre passa. Pausado (Enabled = false) tudo passa.
    /// </summary>
    public class Decider {
        public const int VK_MUTE = 0xAD, VK_DOWN = 0xAE, VK_UP = 0xAF;
        public const int UP = 1, DOWN = 2, MUTE = 3;     // Decision.Action e Worker.Enqueue
        public const long TEST_MAGIC = 0x4E54564F;       // extraInfo que o teste usa para valer como tecla física (com AcceptTestInjected)
        public const long SELF_MAGIC = 0x4E53564F;       // extraInfo das teclas que o próprio host reinjeta: sempre ignoradas

        public volatile bool Enabled = true;             // false = pausado: as teclas voltam para o Windows
        public bool AcceptTestInjected;                  // testes: evento injetado com TEST_MAGIC vale como físico

        readonly HashSet<int> swallowed = new HashSet<int>();   // teclas cujo "apertar" foi engolido (o "soltar" também é)
        static readonly Decision Pass = new Decision();

        public static bool IsVolumeKey(int vk) { return vk == VK_MUTE || vk == VK_DOWN || vk == VK_UP; }

        public Decision OnKey(int vk, bool up, bool injected, long extraInfo) {
            if (!IsVolumeKey(vk)) return Pass;
            if (extraInfo == SELF_MAGIC) return Pass;
            if (injected && !(AcceptTestInjected && extraInfo == TEST_MAGIC)) return Pass;
            if (up) {
                // O "soltar" segue o "apertar": engolido junto, senão o Windows veria um soltar sem apertar
                if (swallowed.Remove(vk)) { Decision s = new Decision(); s.Swallow = true; return s; }
                return Pass;
            }
            if (!Enabled) return Pass;
            Decision d = new Decision();
            d.Swallow = true;
            bool first = swallowed.Add(vk);
            // Repetição da tecla: volume segue de passo em passo; o mudo só vale no primeiro apertar (segurar não fica ligando e desligando)
            if (vk == VK_UP) d.Action = UP;
            else if (vk == VK_DOWN) d.Action = DOWN;
            else if (first) d.Action = MUTE;
            return d;
        }
    }

    /// <summary>Volume e mudo da saída padrão</summary>
    public interface IAudio {
        void StepUp();                              // um passo para cima (mesmo passo do Windows) e tira do mudo
        void StepDown();                            // um passo para baixo e tira do mudo
        void ToggleMute();
        void Read(out int percent, out bool muted); // volume 0-100 e mudo de agora
    }

    /// <summary>Volume na memória (testes): cada passo é de 2 pontos</summary>
    public class MemoryAudio : IAudio {
        public int Level = 40;
        public bool Muted;
        public bool Fail;                           // true = toda chamada lança (sem aparelho de áudio)
        public int Calls;
        void Check() { Calls++; if (Fail) throw new InvalidOperationException("sem áudio"); }
        public void StepUp() { Check(); Muted = false; Level = Math.Min(100, Level + 2); }
        public void StepDown() { Check(); Muted = false; Level = Math.Max(0, Level - 2); }
        public void ToggleMute() { Check(); Muted = !Muted; }
        public void Read(out int percent, out bool muted) { Check(); percent = Level; muted = Muted; }
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IKoDevice {
        int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
    }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IKoEnumerator {
        int EnumAudioEndpoints(int flow, int stateMask, out IntPtr devices);
        int GetDefaultAudioEndpoint(int flow, int role, out IKoDevice device);
    }

    // Vtable completa até VolumeStepDown (a ordem dos métodos é o contrato)
    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IKoVolume {
        int RegisterControlChangeNotify(IntPtr p); int UnregisterControlChangeNotify(IntPtr p); int GetChannelCount(out int c);
        int SetMasterVolumeLevel(float db, ref Guid ctx); int SetMasterVolumeLevelScalar(float level, ref Guid ctx);
        int GetMasterVolumeLevel(out float db); int GetMasterVolumeLevelScalar(out float level);
        int SetChannelVolumeLevel(uint ch, float db, ref Guid ctx); int SetChannelVolumeLevelScalar(uint ch, float level, ref Guid ctx);
        int GetChannelVolumeLevel(uint ch, out float db); int GetChannelVolumeLevelScalar(uint ch, out float level);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
        int GetVolumeStepInfo(out uint step, out uint count); int VolumeStepUp(ref Guid ctx); int VolumeStepDown(ref Guid ctx);
    }

    /// <summary>Core Audio de verdade: pega a saída padrão a cada chamada (fone, caixa e HDMI podem trocar)</summary>
    public class EndpointAudio : IAudio {
        static IKoVolume Endpoint() {
            // Pelo CLSID: o host tem outras classes COM do enumerador (new devolveria a delas e o cast falharia)
            IKoEnumerator en = (IKoEnumerator)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")));
            IKoDevice dev;
            Marshal.ThrowExceptionForHR(en.GetDefaultAudioEndpoint(0, 1, out dev));   // 0 = saída, 1 = multimídia
            Guid iid = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
            object o;
            Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out o));   // 23 = CLSCTX_ALL
            return (IKoVolume)o;
        }
        static void Unmute(IKoVolume v) {
            bool muted; Guid g = Guid.Empty;
            Marshal.ThrowExceptionForHR(v.GetMute(out muted));
            if (muted) Marshal.ThrowExceptionForHR(v.SetMute(false, ref g));
        }
        public void StepUp() { IKoVolume v = Endpoint(); Guid g = Guid.Empty; Unmute(v); Marshal.ThrowExceptionForHR(v.VolumeStepUp(ref g)); }
        public void StepDown() { IKoVolume v = Endpoint(); Guid g = Guid.Empty; Unmute(v); Marshal.ThrowExceptionForHR(v.VolumeStepDown(ref g)); }
        public void ToggleMute() {
            IKoVolume v = Endpoint(); bool muted; Guid g = Guid.Empty;
            Marshal.ThrowExceptionForHR(v.GetMute(out muted));
            Marshal.ThrowExceptionForHR(v.SetMute(!muted, ref g));
        }
        public void Read(out int percent, out bool muted) {
            IKoVolume v = Endpoint(); float level;
            Marshal.ThrowExceptionForHR(v.GetMasterVolumeLevelScalar(out level));
            Marshal.ThrowExceptionForHR(v.GetMute(out muted));
            percent = (int)Math.Round(level * 100);
        }
    }

    /// <summary>Resultado mandado à interface depois de uma ou mais teclas</summary>
    public class Notice {
        public bool Mute;      // true = a última tecla foi o mudo (a interface mostra "Mudo"/"Som ligado"); false = volume
        public int Percent;    // volume 0-100
        public bool Muted;
    }

    /// <summary>
    /// Fila única de ações das teclas, numa thread própria (o gancho nunca espera o Core Audio). Segurar a tecla enfileira vários passos:
    /// todos são feitos e só o resultado final é mandado. Se o áudio falha, a tecla é devolvida ao Windows (reinject) para ele tratar.
    /// </summary>
    public sealed class Worker : IDisposable {
        readonly IAudio audio;
        readonly Action<Notice> notify;
        readonly Action<int> reinject;
        readonly Queue<int> queue = new Queue<int>();
        readonly object gate = new object();
        readonly List<Notice> notices = new List<Notice>();
        readonly List<int> reinjected = new List<int>();
        readonly Thread thread;
        bool busy;
        volatile bool disposed;

        /// <summary>notify: chamado na thread do Worker (o Hook leva ao Dispatcher); reinject: recebe o código virtual da tecla a devolver ao Windows. Ambos podem ser null (testes)</summary>
        public Worker(IAudio audio, Action<Notice> notify, Action<int> reinject) {
            this.audio = audio;
            this.notify = notify;
            this.reinject = reinject;
            thread = new Thread(Run);
            thread.IsBackground = true;
            thread.Name = "notch-keyosd";
            thread.Start();
        }

        public bool Alive { get { return !disposed && thread.IsAlive; } }

        public void Enqueue(int action) {
            lock (gate) {
                if (queue.Count > 200) return;   // tecla travada: não acumula
                queue.Enqueue(action);
                Monitor.Pulse(gate);
            }
        }

        /// <summary>Avisos já mandados (cópia; testes)</summary>
        public Notice[] Notices() { lock (gate) { return notices.ToArray(); } }
        /// <summary>Teclas devolvidas ao Windows (cópia; testes)</summary>
        public int[] Reinjected() { lock (gate) { return reinjected.ToArray(); } }

        /// <summary>Espera a fila esvaziar (testes)</summary>
        public bool Drain(int ms) {
            int waited = 0;
            while (waited <= ms) {
                lock (gate) { if (queue.Count == 0 && !busy) return true; }
                Thread.Sleep(5);
                waited += 5;
            }
            return false;
        }

        static int KeyFor(int action) {
            return action == Decider.UP ? Decider.VK_UP : action == Decider.DOWN ? Decider.VK_DOWN : Decider.VK_MUTE;
        }

        void Run() {
            while (true) {
                List<int> batch = new List<int>();
                lock (gate) {
                    while (queue.Count == 0 && !disposed) Monitor.Wait(gate);
                    if (disposed) return;
                    while (queue.Count > 0) batch.Add(queue.Dequeue());
                    busy = true;
                }
                try { Handle(batch); } catch (Exception) { }
                lock (gate) { busy = false; }
            }
        }

        void Handle(List<int> batch) {
            bool lastMute = false, any = false;
            for (int i = 0; i < batch.Count; i++) {
                int action = batch[i];
                try {
                    if (action == Decider.UP) audio.StepUp();
                    else if (action == Decider.DOWN) audio.StepDown();
                    else audio.ToggleMute();
                    lastMute = action == Decider.MUTE;
                    any = true;
                } catch (Exception) {
                    // Sem áudio (aparelho sumiu, Core Audio falhou): o Windows trata a tecla como se o notch não existisse
                    lock (gate) { reinjected.Add(KeyFor(action)); }
                    if (reinject != null) { try { reinject(KeyFor(action)); } catch (Exception) { } }
                }
            }
            if (!any) return;
            int percent; bool muted;
            try { audio.Read(out percent, out muted); } catch (Exception) { return; }
            Notice n = new Notice();
            n.Mute = lastMute; n.Percent = percent; n.Muted = muted;
            lock (gate) { notices.Add(n); if (notices.Count > 100) notices.RemoveAt(0); }
            if (notify != null) { try { notify(n); } catch (Exception) { } }
        }

        public void Dispose() {
            lock (gate) { disposed = true; Monitor.PulseAll(gate); }
        }
    }

    /// <summary>
    /// Gancho global de teclado (WH_KEYBOARD_LL) numa thread própria. O callback só consulta o Decider e enfileira a ação no Worker:
    /// nunca espera o PowerShell nem o Core Audio. O resultado vai para o Dispatcher.
    /// </summary>
    public sealed class Hook : IDisposable {
        const int WH_KEYBOARD_LL = 13;
        const int WM_KEYUP = 0x101, WM_SYSKEYUP = 0x105, WM_QUIT = 0x12, WM_TIMER = 0x113;
        const int REINSTALL_MS = 5 * 60 * 1000;

        delegate IntPtr HookProc(int code, IntPtr wParam, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
        [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam, lParam; public uint time; public POINT pt; }
        [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Explicit)] struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
        [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public InputUnion u; }

        [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, HookProc proc, IntPtr module, uint thread);
        [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr hook);
        [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] static extern int GetMessage(out MSG msg, IntPtr hwnd, uint min, uint max);
        [DllImport("user32.dll")] static extern bool PeekMessage(out MSG msg, IntPtr hwnd, uint min, uint max, uint remove);
        [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG msg);
        [DllImport("user32.dll")] static extern bool PostThreadMessage(uint thread, uint msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] static extern UIntPtr SetTimer(IntPtr hwnd, UIntPtr id, uint elapse, IntPtr proc);
        [DllImport("user32.dll")] static extern bool KillTimer(IntPtr hwnd, UIntPtr id);
        [DllImport("user32.dll")] static extern uint SendInput(uint count, INPUT[] inputs, int size);
        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);

        readonly Dispatcher dispatcher;
        readonly Action<bool, int, bool> onOsd;        // (mudo, volume 0-100, mudo ligado) no Dispatcher
        readonly HookProc proc;                        // guardado em campo: o coletor de lixo não pode soltar o delegate do gancho
        readonly ManualResetEvent ready = new ManualResetEvent(false);
        readonly Worker worker;
        Thread thread;
        uint threadId;
        IntPtr hook;
        volatile bool disposed;

        /// <summary>Regras (o host liga a pausa e o modo de teste aqui)</summary>
        public readonly Decider Decider = new Decider();
        public volatile int Presses;                   // quantas teclas viraram ação
        public volatile int Reinstalls;                // quantas vezes o gancho foi reinstalado
        public volatile int InstallError;              // 0 = ok; senão o código de erro do Windows
        public bool Installed { get { return hook != IntPtr.Zero && !disposed; } }

        public Hook(Dispatcher dispatcher, Action<bool, int, bool> onOsd) : this(dispatcher, onOsd, new EndpointAudio()) { }

        public Hook(Dispatcher dispatcher, Action<bool, int, bool> onOsd, IAudio audio) {
            this.dispatcher = dispatcher;
            this.onOsd = onOsd;
            worker = new Worker(audio, Deliver, ReinjectKey);
            proc = Callback;
            thread = new Thread(Run);
            thread.IsBackground = true;
            thread.Name = "notch-keyosd-hook";
            thread.Start();
            ready.WaitOne(3000);
        }

        void Deliver(Notice n) {
            if (disposed || onOsd == null) return;
            try { dispatcher.BeginInvoke(DispatcherPriority.Normal, onOsd, n.Mute, n.Percent, n.Muted); } catch (Exception) { }
        }

        bool Install() {
            IntPtr fresh = SetWindowsHookEx(WH_KEYBOARD_LL, proc, GetModuleHandle(null), 0);
            if (fresh == IntPtr.Zero) { InstallError = Marshal.GetLastWin32Error(); return false; }
            IntPtr old = hook;
            hook = fresh;
            if (old != IntPtr.Zero) UnhookWindowsHookEx(old);
            return true;
        }

        void Run() {
            MSG msg;
            PeekMessage(out msg, IntPtr.Zero, 0, 0, 0);   // cria a fila de mensagens da thread (PostThreadMessage precisa dela)
            threadId = GetCurrentThreadId();
            Install();
            UIntPtr timer = SetTimer(IntPtr.Zero, UIntPtr.Zero, REINSTALL_MS, IntPtr.Zero);   // reinstala o gancho de tempos em tempos (o Windows solta o que demora)
            ready.Set();
            while (!disposed && GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) {
                if (msg.message == WM_TIMER && msg.hwnd == IntPtr.Zero) {
                    if (Install()) Reinstalls++;
                    continue;
                }
                DispatchMessage(ref msg);
            }
            if (timer != UIntPtr.Zero) KillTimer(IntPtr.Zero, timer);
            IntPtr last = hook;
            hook = IntPtr.Zero;
            if (last != IntPtr.Zero) UnhookWindowsHookEx(last);
        }

        IntPtr Callback(int code, IntPtr wParam, IntPtr lParam) {
            if (code < 0 || disposed) return CallNextHookEx(IntPtr.Zero, code, wParam, lParam);
            try {
                int vk = Marshal.ReadInt32(lParam, 0);
                if (Decider.IsVolumeKey(vk)) {
                    uint flags = (uint)Marshal.ReadInt32(lParam, 8);
                    long extra = Marshal.ReadIntPtr(lParam, 16).ToInt64();
                    int msg = (int)wParam;
                    bool up = msg == WM_KEYUP || msg == WM_SYSKEYUP;
                    // Sem o Worker vivo ninguém muda o volume: a tecla segue para o Windows
                    if (worker.Alive) {
                        Decision d = Decider.OnKey(vk, up, (flags & 0x10) != 0, extra);
                        if (d.Action != 0) { Presses++; worker.Enqueue(d.Action); }
                        if (d.Swallow) return (IntPtr)1;
                    }
                }
            } catch (Exception) { }
            return CallNextHookEx(IntPtr.Zero, code, wParam, lParam);
        }

        // Devolve a tecla ao Windows (apertar e soltar), marcada para o gancho não engolir de novo
        static void ReinjectKey(int vk) {
            INPUT[] inputs = new INPUT[2];
            for (int i = 0; i < 2; i++) {
                inputs[i].type = 1;   // INPUT_KEYBOARD
                inputs[i].u.ki.wVk = (ushort)vk;
                inputs[i].u.ki.dwFlags = i == 1 ? 2u : 0u;   // 2 = soltar
                inputs[i].u.ki.dwExtraInfo = (IntPtr)Decider.SELF_MAGIC;
            }
            SendInput(2, inputs, Marshal.SizeOf(typeof(INPUT)));
        }

        public void Dispose() {
            if (disposed) return;
            disposed = true;
            worker.Dispose();
            if (threadId != 0) PostThreadMessage(threadId, WM_QUIT, IntPtr.Zero, IntPtr.Zero);
            if (thread != null) thread.Join(500);
            IntPtr last = hook;
            hook = IntPtr.Zero;
            if (last != IntPtr.Zero) UnhookWindowsHookEx(last);   // a thread já soltou, ou não conseguiu a tempo
        }
    }
}
