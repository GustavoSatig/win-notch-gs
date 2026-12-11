using System;
using System.IO;
using System.Threading;
using System.Runtime.InteropServices;
using System.Windows.Threading;
namespace Notch2 {
    public class FolderWatch : IDisposable {
        private readonly FileSystemWatcher watcher;
        private readonly Dispatcher dispatcher;
        private readonly Action onChange;
        private int pending;
        public FolderWatch(string path, string filter, bool subfolders, Dispatcher dispatcher, Action onChange) {
            this.dispatcher = dispatcher;
            this.onChange = onChange;
            watcher = new FileSystemWatcher(path, filter);
            watcher.IncludeSubdirectories = subfolders;
            watcher.NotifyFilter = NotifyFilters.FileName | NotifyFilters.LastWrite;
            watcher.Created += (s, e) => Notify(); watcher.Changed += (s, e) => Notify(); watcher.Deleted += (s, e) => Notify();
            watcher.Renamed += (s, e) => Notify();
            watcher.Error += (s, e) => Notify();   // estourou o buffer: relê tudo
            watcher.EnableRaisingEvents = true;
        }
        // Vários avisos seguidos (gravar .tmp + renomear) viram uma chamada só, ~80 ms depois do primeiro
        private void Notify() {
            if (Interlocked.Exchange(ref pending, 1) == 1) return;
            ThreadPool.QueueUserWorkItem(_ => {
                Thread.Sleep(80);
                Interlocked.Exchange(ref pending, 0);
                dispatcher.BeginInvoke(onChange);
            });
        }
        public void Dispose() { watcher.Dispose(); }
    }

    public class StateWatch : IDisposable {
        [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
        // Ferramentas de recorte de tela: a camada delas cobre a tela toda, mas não é tela cheia de verdade
        private static readonly string[] CaptureTools = { "snippingtool", "screenclippinghost", "screensketch", "lightshot" };
        private static bool IsCaptureTool(IntPtr hwnd) {
            try {
                uint pid;
                GetWindowThreadProcessId(hwnd, out pid);
                if (pid == 0) return false;
                using (var p = System.Diagnostics.Process.GetProcessById((int)pid)) return Array.IndexOf(CaptureTools, p.ProcessName.ToLowerInvariant()) >= 0;
            } catch { return false; }
        }
        // Apps comuns em tela cheia (F11, maximizar sem borda): minimizar eles não é "jogo esperando a volta"
        private static readonly string[] OrdinaryApps = { "windowsterminal", "openconsole", "conhost", "code", "chrome", "msedge", "opera", "firefox", "brave",
            "explorer", "claude", "ms-teams", "teams", "discord", "spotify", "notion", "vlc", "mpc-hc64", "obs64", "powerpnt", "winword", "excel" };
        private static bool IsOrdinaryApp(IntPtr hwnd) {
            try {
                uint pid;
                GetWindowThreadProcessId(hwnd, out pid);
                if (pid == 0) return false;
                using (var p = System.Diagnostics.Process.GetProcessById((int)pid)) return Array.IndexOf(OrdinaryApps, p.ProcessName.ToLowerInvariant()) >= 0;
            } catch { return false; }
        }
        private readonly Timer timer;
        private readonly Dispatcher dispatcher;
        private readonly Action onChange;
        private readonly string gameFlag, heartbeat;
        private int ticks;
        /// <summary>Falso = não grava o batimento (módulo Claude desligado: o hook volta a perguntar no terminal)</summary>
        public volatile bool BeatOn = true;
        public bool Fullscreen { get; private set; }
        public bool GameOn { get; private set; }
        /// <summary>Verdadeiro enquanto o app que estava em tela cheia (jogo) saiu pelo alt-tab e está minimizado esperando a volta.
        /// O notch não devolve a reserva do dock nesse tempo: com ela ativa na hora em que o jogo volta e troca a resolução,
        /// a janela dele fica maior que a tela e o mouse sai deslocado</summary>
        public bool Parked { get; private set; }
        private IntPtr fsWindow;       // janela que estava em tela cheia
        private int leftTicks;         // segundos desde que saiu da tela cheia
        private int restoredTicks;     // segundos seguidos com a janela restaurada, depois de ter ficado minimizada
        private bool wasIconic;        // a janela ficou minimizada depois de sair da tela cheia
        private const int PARK_GRACE_S = 3;      // logo ao sair, a janela ainda pode minimizar
        private const int PARK_RESTORED_S = 6;
        private const int PARK_MAX_S = 600;      // minimizado há mais de 10 min: a reserva do dock volta mesmo assim   // restaurada e sem tela cheia por tanto tempo = virou janela comum
        /// <summary>Muda quando um monitor entra/sai, a resolução muda ou a tela principal troca</summary>
        public string DisplayKey { get; private set; }
        [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
        // 76-79 = área de todas as telas, 80 = quantos monitores, 0/1 = tamanho da principal
        private static string ReadDisplayKey() {
            return GetSystemMetrics(76) + "," + GetSystemMetrics(77) + "," + GetSystemMetrics(78) + "," + GetSystemMetrics(79) + "," + GetSystemMetrics(80) + "," + GetSystemMetrics(0) + "x" + GetSystemMetrics(1);
        }
        public StateWatch(string gameFlag, string heartbeat, Dispatcher dispatcher, Action onChange) {
            this.gameFlag = gameFlag; this.heartbeat = heartbeat; this.dispatcher = dispatcher; this.onChange = onChange;
            GameOn = File.Exists(gameFlag);
            DisplayKey = ReadDisplayKey();
            Beat();
            timer = new Timer(_ => Tick(), null, 1000, 1000);
        }
        private volatile bool stopped;
        private void Beat() { if (stopped) return; try { File.WriteAllText(heartbeat, DateTime.Now.ToString("o")); } catch { } }
        private void Tick() {
            if (++ticks % 5 == 0 && BeatOn) Beat();
            int s;
            // 2 = app em tela cheia, 3 = jogo Direct3D em tela cheia exclusiva, 4 = modo apresentação
            bool fs = SHQueryUserNotificationState(out s) == 0 && (s == 2 || s == 3 || s == 4);
            // Com a barra escondida o Windows dá 2 para qualquer janela maximizada: maximizada não é tela cheia
            if (fs && s == 2 && IsZoomed(GetForegroundWindow())) fs = false;
            // Recorte de tela (Win+Shift+S): a camada cobre a tela, mas o notch não pode sumir nem devolver o espaço do dock
            if (fs && IsCaptureTool(GetForegroundWindow())) fs = false;
            bool game = File.Exists(gameFlag);
            string display = ReadDisplayKey();
            bool parked = UpdatePark(fs);
            if (fs == Fullscreen && game == GameOn && display == DisplayKey && parked == Parked) return;
            Fullscreen = fs; GameOn = game; DisplayKey = display; Parked = parked;
            dispatcher.BeginInvoke(onChange);
        }
        // Decide se o app que estava em tela cheia está "estacionado" (minimizado esperando a volta). Chamada a cada 1 s,
        // antes de gravar o novo estado: aqui Fullscreen ainda é o valor da volta anterior
        private bool UpdatePark(bool fs) {
            if (fs) {
                if (!Fullscreen) {                                    // entrou agora: o app da frente é o jogo
                    fsWindow = GetForegroundWindow();
                    if (IsOrdinaryApp(fsWindow)) fsWindow = IntPtr.Zero;   // terminal, navegador, editor: não espera a volta
                }
                leftTicks = 0; restoredTicks = 0; wasIconic = false;
                return false;
            }
            if (fsWindow == IntPtr.Zero) return false;
            leftTicks++;
            if (!IsWindow(fsWindow)) { fsWindow = IntPtr.Zero; return false; }   // o app fechou
            if (leftTicks > PARK_MAX_S) { fsWindow = IntPtr.Zero; wasIconic = false; return false; }
            if (IsIconic(fsWindow)) { wasIconic = true; restoredTicks = 0; return true; }
            if (!wasIconic) {
                if (leftTicks <= PARK_GRACE_S) return true;
                fsWindow = IntPtr.Zero; return false;                           // saiu sem minimizar (Esc, janela comum)
            }
            if (++restoredTicks < PARK_RESTORED_S) return true;                 // está voltando: espera a tela cheia ser detectada de novo
            fsWindow = IntPtr.Zero; wasIconic = false;
            return false;
        }
        // Para o timer e espera a volta que estiver rodando (para o batimento não ser regravado depois de apagado)
        public void Dispose() {
            stopped = true;
            using (var done = new ManualResetEvent(false)) { if (timer.Dispose(done)) done.WaitOne(500); }
        }
    }
}
