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

    /// <summary>Avisa a janela quando o endereço de alguma placa muda (cabo, Wi-Fi, VPN). Vários avisos seguidos viram um, ~1 s depois do primeiro.
    /// Só avisa: quem lê as redes é o profiles-auto.ps1</summary>
    public class NetworkWatch : IDisposable {
        private readonly Dispatcher dispatcher;
        private readonly Action onChange;
        private readonly System.Net.NetworkInformation.NetworkAddressChangedEventHandler handler;
        private volatile bool stopped;
        private int pending;
        public NetworkWatch(Dispatcher dispatcher, Action onChange) {
            this.dispatcher = dispatcher; this.onChange = onChange;
            handler = (s, e) => Notify();
            System.Net.NetworkInformation.NetworkChange.NetworkAddressChanged += handler;
        }
        private void Notify() {
            if (stopped || Interlocked.Exchange(ref pending, 1) == 1) return;
            ThreadPool.QueueUserWorkItem(_ => {
                Thread.Sleep(1000);
                Interlocked.Exchange(ref pending, 0);
                if (!stopped) dispatcher.BeginInvoke(onChange);
            });
        }
        public void Dispose() { stopped = true; System.Net.NetworkInformation.NetworkChange.NetworkAddressChanged -= handler; }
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
        // Painéis do próprio Windows (Iniciar, busca, configurações rápidas, calendário): enquanto estão na frente o Windows também responde "tela cheia"
        private static readonly string[] ShellPanels = { "shellhost", "shellexperiencehost", "startmenuexperiencehost", "searchhost" };
        /// <summary>O processo (sem .exe) é dono de um painel do Windows?</summary>
        public static bool IsShellPanelName(string name) { return name != null && Array.IndexOf(ShellPanels, name.ToLowerInvariant()) >= 0; }
        private static bool IsShellPanel(IntPtr hwnd) {
            try {
                uint pid;
                GetWindowThreadProcessId(hwnd, out pid);
                if (pid == 0) return false;
                using (var p = System.Diagnostics.Process.GetProcessById((int)pid)) return IsShellPanelName(p.ProcessName);
            } catch { return false; }
        }
        /// <summary>Tela cheia depois de descontar o painel do Windows na frente: ele não muda nada (com um jogo atrás continua tela cheia; sem jogo, continua sem)</summary>
        public static bool FullscreenBehindPanel(bool now, bool before, bool panelInFront) { return now && panelInFront ? before : now; }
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
        /// <summary>Nomes de processo (sem .exe) dos anti-cheats vigiados; o host pode trocar a lista antes de a vigia rodar</summary>
        public volatile string[] Anticheats = { "faceitclient", "faceitservice", "GCAC" };
        /// <summary>Verdadeiro enquanto algum anti-cheat está aberto. Conferido a cada 5 s na thread da vigia; o host só é chamado quando muda</summary>
        public bool AnticheatOn { get; private set; }
        private const int ANTICHEAT_EVERY_S = 5;
        /// <summary>Nome do processo (sem .exe) do app da FACEIT; comparação exata. O host de teste pode trocar. `faceitclient` e `faceitservice` (anti-cheat) e `FACEIT-launcher` não contam</summary>
        public volatile string LauncherName = "faceit";
        /// <summary>Nome do processo (sem .exe) do jogo; comparação exata</summary>
        public volatile string GameExeName = "cs2";
        /// <summary>Verdadeiro enquanto o app da FACEIT está na lista de processos. Só vira falso depois de sumir em duas leituras seguidas (10 s): o app que reinicia sozinho não conta como fechado</summary>
        public bool LauncherOn { get; private set; }
        /// <summary>Verdadeiro quando a janela em primeiro plano (na última leitura de 5 s) é de um processo do app da FACEIT. Só pid e nome do exe pelo snapshot: sem handle no processo, sem título de janela</summary>
        public bool LauncherFront { get; private set; }
        /// <summary>Verdadeiro enquanto o jogo (cs2) está na lista de processos</summary>
        public bool GameExeOn { get; private set; }
        private int launcherMisses;   // leituras seguidas sem o app da FACEIT na lista
        // Lista de processos pelo snapshot do toolhelp (só nome do exe): bem mais leve que Process.GetProcesses, que lê também threads e memória
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct PROCESSENTRY32 {
            public uint dwSize, cntUsage, th32ProcessID; public IntPtr th32DefaultHeapID; public uint th32ModuleID, cntThreads, th32ParentProcessID;
            public int pcPriClassBase; public uint dwFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szExeFile;
        }
        [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr snap, ref PROCESSENTRY32 e);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr snap, ref PROCESSENTRY32 e);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
        // Um snapshot só para tudo (anti-cheat, app da FACEIT, janela da frente é da FACEIT, jogo): lê só o nome do exe e o pid de cada processo.
        // Nenhum handle em processo de jogo, da FACEIT ou de anti-cheat: nada de OpenProcess, Process.GetProcessById ou MainModule.
        // false = o snapshot falhou (as leituras novas ficam como estavam; o anti-cheat vale falso, como sempre valeu)
        private bool ReadProcesses(out bool anticheat, out bool launcher, out bool launcherFront, out bool gameExe) {
            anticheat = false; launcher = false; launcherFront = false; gameExe = false;
            uint frontPid = 0;
            try { GetWindowThreadProcessId(GetForegroundWindow(), out frontPid); } catch { frontPid = 0; }
            string[] names = Anticheats;
            string launcherName = LauncherName, gameName = GameExeName;
            IntPtr snap = CreateToolhelp32Snapshot(2, 0);   // 2 = TH32CS_SNAPPROCESS
            if (snap == IntPtr.Zero || snap == new IntPtr(-1)) return false;
            try {
                PROCESSENTRY32 e = new PROCESSENTRY32();
                e.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32));
                for (bool ok = Process32FirstW(snap, ref e); ok; ok = Process32NextW(snap, ref e)) {
                    string exe = e.szExeFile;
                    if (exe == null) continue;
                    if (exe.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) exe = exe.Substring(0, exe.Length - 4);
                    if (!anticheat && names != null) foreach (string n in names) if (string.Equals(exe, n, StringComparison.OrdinalIgnoreCase)) { anticheat = true; break; }
                    if (string.Equals(exe, launcherName, StringComparison.OrdinalIgnoreCase)) { launcher = true; if (frontPid != 0 && e.th32ProcessID == frontPid) launcherFront = true; }
                    else if (string.Equals(exe, gameName, StringComparison.OrdinalIgnoreCase)) gameExe = true;
                }
            } catch { } finally { CloseHandle(snap); }
            return true;
        }
        // Lê e aplica as leituras novas. O anti-cheat sai como sempre; o app da FACEIT só some depois de duas leituras seguidas sem ele
        private bool ReadProcessState() {
            bool anticheat, launcher, front, gameExe;
            bool ok = ReadProcesses(out anticheat, out launcher, out front, out gameExe);
            if (ok) {
                if (launcher) launcherMisses = 0; else if (launcherMisses < 2) launcherMisses++;
                bool launcherOn = launcher || (launcherMisses < 2 && LauncherOn);
                nextLauncherOn = launcherOn; nextLauncherFront = front && launcher; nextGameExeOn = gameExe;
            } else { nextLauncherOn = LauncherOn; nextLauncherFront = LauncherFront; nextGameExeOn = GameExeOn; }
            return anticheat;
        }
        private bool nextLauncherOn, nextLauncherFront, nextGameExeOn;   // a leitura mais nova, ainda não publicada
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
        // ---------- Ociosidade: o Gustavo está longe do PC? (celular\ausente.ativo, phone.ps1) ----------
        // Contador que o Windows já mantém (GetLastInputInfo): só leitura, nada de gancho de teclado nem de entrada simulada
        [StructLayout(LayoutKind.Sequential)] private struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
        [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO info);
        /// <summary>Segundos desde o último teclado ou mouse; -1 se o Windows não respondeu.
        /// Os dois contadores são de 32 bits em milissegundos e dão a volta juntos (a cada ~49 dias): a conta sem sinal acerta a diferença</summary>
        public static double SecondsSinceLastInput() {
            LASTINPUTINFO info = new LASTINPUTINFO();
            info.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
            if (!GetLastInputInfo(ref info)) return -1;
            return unchecked((uint)Environment.TickCount - info.dwTime) / 1000.0;
        }
        /// <summary>Sem teclado nem mouse há tantos segundos = longe do PC</summary>
        public volatile int AwayAfterS = 120;
        /// <summary>Enquanto longe, a data do marcador é regravada a cada tantos segundos (a ponte e o hook ignoram marcador sem renovação há 30 s)</summary>
        public volatile int AwayRenewS = 10;
        private volatile bool away;
        /// <summary>Verdadeiro enquanto o PC está sem teclado nem mouse há AwayAfterS. Sem leitura = falso (perto)</summary>
        public bool Away { get { return away; } }
        /// <summary>Chamada na thread da janela só quando Away muda</summary>
        public volatile Action AwayChanged;
        private readonly object awayLock = new object();
        private string awayMarker = "";
        private DateTime awayRenewed;
        /// <summary>Marcador que a vigia renova enquanto Away; vazio = nada. O host só entrega o caminho depois de criar o arquivo e esvazia antes de apagar.
        /// A escrita espera a renovação em andamento acabar: a renovação abre o arquivo sem deixar apagar</summary>
        public string AwayMarker {
            get { lock (awayLock) return awayMarker; }
            set { lock (awayLock) { awayMarker = value ?? ""; awayRenewed = DateTime.UtcNow; } }
        }
        // Erro aqui não pode derrubar o resto da vigia (batimento, tela cheia, anti-cheat): tudo dentro do próprio try
        private void TickAway() {
            try {
                double idle = SecondsSinceLastInput();
                bool now = idle >= 0 && idle >= AwayAfterS;
                if (now != away) {
                    away = now;
                    Action changed = AwayChanged;
                    if (changed != null) dispatcher.BeginInvoke(changed);
                }
                if (!now) return;
                lock (awayLock) {
                    if (awayMarker.Length == 0 || Math.Abs((DateTime.UtcNow - awayRenewed).TotalSeconds) < AwayRenewS) return;
                    awayRenewed = DateTime.UtcNow;
                    File.SetLastWriteTimeUtc(awayMarker, DateTime.UtcNow);   // só muda a data: arquivo apagado dá erro, nunca é recriado
                }
            } catch { }
        }
        public StateWatch(string gameFlag, string heartbeat, Dispatcher dispatcher, Action onChange) {
            this.gameFlag = gameFlag; this.heartbeat = heartbeat; this.dispatcher = dispatcher; this.onChange = onChange;
            GameOn = File.Exists(gameFlag);
            DisplayKey = ReadDisplayKey();
            AnticheatOn = ReadProcessState();
            LauncherOn = nextLauncherOn; LauncherFront = nextLauncherFront; GameExeOn = nextGameExeOn;
            Beat();
            timer = new Timer(_ => Tick(), null, 1000, 1000);
        }
        private volatile bool stopped;
        private void Beat() { if (stopped) return; try { File.WriteAllText(heartbeat, DateTime.Now.ToString("o")); } catch { } }
        private void Tick() {
            if (++ticks % 5 == 0 && BeatOn) Beat();
            TickAway();   // antes da saída cedo abaixo: tem aviso próprio (AwayChanged)
            int s;
            // 2 = app em tela cheia, 3 = jogo Direct3D em tela cheia exclusiva, 4 = modo apresentação
            bool fs = SHQueryUserNotificationState(out s) == 0 && (s == 2 || s == 3 || s == 4);
            // Com a barra escondida o Windows dá 2 para qualquer janela maximizada: maximizada não é tela cheia
            if (fs && s == 2 && IsZoomed(GetForegroundWindow())) fs = false;
            // Recorte de tela (Win+Shift+S): a camada cobre a tela, mas o notch não pode sumir nem devolver o espaço do dock
            if (fs && IsCaptureTool(GetForegroundWindow())) fs = false;
            fs = FullscreenBehindPanel(fs, Fullscreen, fs && IsShellPanel(GetForegroundWindow()));
            bool game = File.Exists(gameFlag);
            string display = ReadDisplayKey();
            bool parked = UpdatePark(fs);
            bool anticheat = AnticheatOn;
            bool launcherOn = LauncherOn, launcherFront = LauncherFront, gameExeOn = GameExeOn;
            if (ticks % ANTICHEAT_EVERY_S == 0) {
                anticheat = ReadProcessState();
                launcherOn = nextLauncherOn; launcherFront = nextLauncherFront; gameExeOn = nextGameExeOn;
            }
            if (fs == Fullscreen && game == GameOn && display == DisplayKey && parked == Parked && anticheat == AnticheatOn
                && launcherOn == LauncherOn && launcherFront == LauncherFront && gameExeOn == GameExeOn) return;
            Fullscreen = fs; GameOn = game; DisplayKey = display; Parked = parked; AnticheatOn = anticheat;
            LauncherOn = launcherOn; LauncherFront = launcherFront; GameExeOn = gameExeOn;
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
