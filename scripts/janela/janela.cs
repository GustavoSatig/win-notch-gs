// Janela de instalação do Notch (WPF). Um arquivo só, dois jeitos de rodar:
//   - Instalar-Notch.exe (compilado com o csc do Windows, scripts\janela\montar-janela.ps1);
//   - janela.ps1 (o mesmo código, compilado em memória pelo Add-Type do PowerShell 5.1).
// A janela NÃO instala nada sozinha: roda o instalar.ps1 (-Sim) e mostra o andamento (docs/planos/instalador-janela.md, notch2/CONTRATOS.md §10.12).
// C# 5 (o Add-Type do 5.1 e o csc do Windows): sem "?.", sem "$"...", sem "out var", sem "nameof".
// Acentos só em string normal (nunca em @"..."): o montador troca cada caractere acima de ASCII por \uXXXX.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace NotchSetup
{
    // Funções do Windows
    internal static class Native
    {
        [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
        [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
        [DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
        [DllImport("kernel32.dll")] public static extern uint GetConsoleProcessList(uint[] list, uint count);
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hwnd, int cmd);
        [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
        [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);

        // Nítida em tela com escala (150%): tem de rodar antes de qualquer janela do processo. Falhar não atrapalha.
        public static void MakeDpiAware()
        {
            try { if (SetProcessDpiAwarenessContext(new IntPtr(-4))) return; } catch (Exception) { }
            try { SetProcessDPIAware(); } catch (Exception) { }
        }

        // Minimiza o console de quem abriu pelo Win+R, só se ele foi aberto só para nós (um processo no console).
        // Nunca antes da janela aparecer e nunca no terminal de quem já estava usando um.
        public static void MinimizeOwnConsole()
        {
            try
            {
                IntPtr con = GetConsoleWindow();
                if (con == IntPtr.Zero) return;
                uint[] list = new uint[8];
                if (GetConsoleProcessList(list, 8) != 1) return;
                IntPtr alvo = GetAncestor(con, 3);
                if (alvo == IntPtr.Zero) alvo = con;
                ShowWindow(alvo, 6);
            }
            catch (Exception) { }
        }
    }

    // Uma linha do arquivo de progresso: tipo, id e texto separados por TAB (notch2/CONTRATOS.md §10.11)
    public class ProgressLine
    {
        public string Kind;
        public string Id;
        public string Text;

        public static ProgressLine Parse(string line)
        {
            if (line == null) return null;
            line = line.TrimEnd('\r', '\n');
            if (line.Length == 0) return null;
            string[] p = line.Split(new char[] { '\t' }, 3);
            string kind = p[0].Trim().ToLowerInvariant();
            if (kind != "etapa" && kind != "aviso" && kind != "nota" && kind != "erro") return null;
            ProgressLine r = new ProgressLine();
            r.Kind = kind;
            r.Id = p.Length > 1 ? p[1].Trim() : "";
            r.Text = p.Length > 2 ? p[2] : "";
            return r;
        }

        // Linha da tela 2 (0 a 4) a que a etapa pertence; -1 se não conhece
        public static int RowOf(string id)
        {
            switch (id)
            {
                case "verificar": case "baixar": return 0;
                case "conferir": case "requisitos": case "pacote": case "webview2": return 1;
                case "clone": case "ativar": return 2;
                case "node": case "claude": return 3;
                case "atalhos": case "registro": case "aplicativos": case "limpeza": case "abrir": return 4;
            }
            return -1;
        }
    }

    // O que a janela precisa saber deste PC (só leitura). Respeita as variáveis de teste do instalador.
    public class MachineState
    {
        public bool Test;
        public string DataDir;
        public string InstallDir;
        public string InstalledVersion;   // da junção "atual" (pacote.json); null se não há
        public bool HasInfo;              // existe instalacao.json
        public string CloneRoot;          // pasta do clone que o notch usa hoje; null se não usa clone
        public bool? OptIniciar;          // escolha lembrada (null = nunca escolheu)
        public bool? OptClaude;
        public string ClaudeHooks;
        public bool ClaudePresent;
        public bool NodeOk;               // Node 20.19+ achado (sistema ou portátil)
        public bool NotchOpen;
        public bool Elevated;
        public bool StartupLink;
        public bool SemAbrirEnv;

        static string Env(string nome)
        {
            string v = Environment.GetEnvironmentVariable(nome);
            return string.IsNullOrEmpty(v) ? null : v;
        }

        // Variáveis de isolamento que o NOTCH_TESTE=1 exige (as mesmas do instalar.ps1). Lista vazia = pode seguir.
        public static List<string> IsolationProblems()
        {
            List<string> faltam = new List<string>();
            string[] nomes = new string[] { "NOTCH_DATA_DIR", "NOTCH_INSTALL_DIR", "NOTCH_STARTUP_DIR", "NOTCH_PROGRAMS_DIR", "NOTCH_CLAUDE_SETTINGS", "NOTCH_FAKE_REGISTRY", "NOTCH_TASK_NAME", "NOTCH_MUTEX_NAME" };
            foreach (string n in nomes) { if (Env(n) == null) faltam.Add(n); }
            if (Env("NOTCH_SEM_ABRIR") != "1" && Env("NOTCH_TESTE_ABRIR") != "1") faltam.Add("NOTCH_SEM_ABRIR=1");
            string real = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs\\Notch");
            string inst = Env("NOTCH_INSTALL_DIR");
            if (inst != null && SamePath(inst, real)) faltam.Add("NOTCH_INSTALL_DIR nao pode ser a pasta real");
            return faltam;
        }

        static bool SamePath(string a, string b)
        {
            try { return string.Equals(Path.GetFullPath(a).TrimEnd('\\'), Path.GetFullPath(b).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase); }
            catch (Exception) { return false; }
        }

        public static Dictionary<string, object> ReadJson(string path)
        {
            try
            {
                if (!File.Exists(path)) return null;
                JavaScriptSerializer js = new JavaScriptSerializer();
                return js.DeserializeObject(File.ReadAllText(path, Encoding.UTF8)) as Dictionary<string, object>;
            }
            catch (Exception) { return null; }
        }

        public static object Get(Dictionary<string, object> d, string chave)
        {
            object v;
            if (d != null && d.TryGetValue(chave, out v)) return v;
            return null;
        }

        public static string AsString(object o)
        {
            if (o == null) return null;
            string s = Convert.ToString(o, CultureInfo.InvariantCulture);
            return string.IsNullOrEmpty(s) ? null : s;
        }

        public static bool? AsBool(object o)
        {
            if (o is bool) return (bool)o;
            return null;
        }

        // Versão do node.exe pelo arquivo (sem executar). null se não der para ler.
        static Version NodeFileVersion(string exe)
        {
            try
            {
                if (!File.Exists(exe)) return null;
                FileVersionInfo fi = FileVersionInfo.GetVersionInfo(exe);
                return new Version(fi.FileMajorPart, fi.FileMinorPart, fi.FileBuildPart);
            }
            catch (Exception) { return null; }
        }

        static bool NodeServe(string exe)
        {
            Version v = NodeFileVersion(exe);
            return v != null && v >= new Version(20, 19, 0);
        }

        // Node 20.19+: o do sistema (PATH, Program Files, Programs\nodejs) e o portátil de <instalação>\node
        bool FindNode()
        {
            if (Env("NOTCH_SEM_NODE") != "1")
            {
                string path = Environment.GetEnvironmentVariable("PATH") ?? "";
                foreach (string d in path.Split(';'))
                {
                    string dir = d.Trim().Trim('"');
                    if (dir.Length == 0) continue;
                    try { if (NodeServe(Path.Combine(dir, "node.exe"))) return true; } catch (Exception) { }
                }
                string pf = Environment.GetEnvironmentVariable("ProgramFiles");
                if (pf != null && NodeServe(Path.Combine(pf, "nodejs\\node.exe"))) return true;
                string la = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                if (NodeServe(Path.Combine(la, "Programs\\nodejs\\node.exe"))) return true;
            }
            return NodeServe(Path.Combine(InstallDir, "node\\node.exe"));
        }

        // O notch está aberto? (o mutex do host existe)
        public static bool IsNotchOpen()
        {
            string mutexName = Env("NOTCH_MUTEX_NAME") ?? "Local\\gustavo-notch2";
            try
            {
                Mutex m;
                if (Mutex.TryOpenExisting(mutexName, out m)) { m.Dispose(); return true; }
            }
            catch (Exception) { }
            return false;
        }

        public static MachineState Read()
        {
            MachineState s = new MachineState();
            s.Test = Env("NOTCH_TESTE") == "1";
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            s.DataDir = Env("NOTCH_DATA_DIR") ?? Path.Combine(local, "gustavo-notch");
            s.InstallDir = Env("NOTCH_INSTALL_DIR") ?? Path.Combine(local, "Programs\\Notch");
            s.SemAbrirEnv = Env("NOTCH_SEM_ABRIR") == "1";

            Dictionary<string, object> pk = ReadJson(Path.Combine(s.InstallDir, "atual\\pacote.json"));
            if (pk != null) s.InstalledVersion = AsString(Get(pk, "versao"));

            Dictionary<string, object> info = ReadJson(Path.Combine(s.DataDir, "instalacao.json"));
            if (info != null)
            {
                s.HasInfo = true;
                string tipo = AsString(Get(info, "tipo"));
                string raiz = AsString(Get(info, "raiz"));
                if ((tipo == null || tipo == "clone") && raiz != null) s.CloneRoot = raiz;
                Dictionary<string, object> op = Get(info, "opcoes") as Dictionary<string, object>;
                if (op != null) { s.OptIniciar = AsBool(Get(op, "iniciar")); s.OptClaude = AsBool(Get(op, "claude")); }
                Dictionary<string, object> cl = Get(info, "claude") as Dictionary<string, object>;
                if (cl != null) s.ClaudeHooks = AsString(Get(cl, "hooks"));
                // arquivo antigo, sem "opcoes": hooks recusados contam como "claude desligado"
                if (s.OptClaude == null && s.ClaudeHooks == "recusado") s.OptClaude = false;
            }

            string settings = Env("NOTCH_CLAUDE_SETTINGS");
            if (settings != null) s.ClaudePresent = File.Exists(settings);
            else
            {
                string home = Environment.GetEnvironmentVariable("USERPROFILE");
                s.ClaudePresent = home != null && Directory.Exists(Path.Combine(home, ".claude"));
            }

            s.NodeOk = s.FindNode();

            s.NotchOpen = IsNotchOpen();

            try { s.Elevated = new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator); }
            catch (Exception) { }

            string startup = Env("NOTCH_STARTUP_DIR") ?? Environment.GetFolderPath(Environment.SpecialFolder.Startup);
            try { s.StartupLink = File.Exists(Path.Combine(startup, "Notch.lnk")); } catch (Exception) { }
            return s;
        }

        // "Abrir junto com o Windows": a escolha lembrada; sem ela, o atalho que existe hoje; primeira instalação: ligado
        public bool DefaultIniciar()
        {
            if (OptIniciar.HasValue) return OptIniciar.Value;
            if (HasInfo) return StartupLink;
            return true;
        }

        // "Mostrar o Claude Code": sem ~/.claude fica desligado e travado; senão a escolha lembrada; primeira instalação: ligado
        public bool DefaultClaude()
        {
            if (!ClaudePresent) return false;
            if (OptClaude.HasValue) return OptClaude.Value;
            if (HasInfo) return ClaudeHooks != "recusado";
            return true;
        }

        public string ProgramsLink()
        {
            string programs = Env("NOTCH_PROGRAMS_DIR") ?? Environment.GetFolderPath(Environment.SpecialFolder.Programs);
            return Path.Combine(programs, "Notch.lnk");
        }
    }

    // Uma execução do instalar.ps1 em outro processo, sem janela de console. A janela só lê o arquivo de progresso.
    public class InstallerRun
    {
        Process proc;
        string progressFile;
        long offset;
        List<byte> pending = new List<byte>();
        List<string> outTail = new List<string>();
        readonly object tailLock = new object();
        DateTime exitSeen = DateTime.MinValue;
        public DateTime Started;
        public int ExitCode = -1;

        public string ProgressFile { get { return progressFile; } }

        public static string QuoteArg(string a)
        {
            if (a.Length > 0 && a.IndexOfAny(new char[] { ' ', '\t', '"' }) < 0) return a;
            return "\"" + a.Replace("\"", "\\\"") + "\"";
        }

        static string PowerShellExe()
        {
            string win = Environment.GetEnvironmentVariable("WINDIR") ?? "C:\\Windows";
            string sub = (Environment.Is64BitOperatingSystem && !Environment.Is64BitProcess) ? "Sysnative" : "System32";
            return Path.Combine(win, sub + "\\WindowsPowerShell\\v1.0\\powershell.exe");
        }

        public void Start(string script, string[] scriptArgs, string progressFile, Dictionary<string, string> env)
        {
            this.progressFile = progressFile;
            if (progressFile != null) File.WriteAllText(progressFile, "", new UTF8Encoding(false));
            List<string> a = new List<string>();
            a.Add("-NoProfile"); a.Add("-ExecutionPolicy"); a.Add("Bypass"); a.Add("-File"); a.Add(script);
            a.AddRange(scriptArgs);
            StringBuilder line = new StringBuilder();
            foreach (string x in a) { if (line.Length > 0) line.Append(' '); line.Append(QuoteArg(x)); }

            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = PowerShellExe();
            psi.Arguments = line.ToString();
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardInput = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            // o 5.1 aberto de um processo do pwsh 7 herdaria o PSModulePath dele e não acharia os módulos
            if (psi.EnvironmentVariables.ContainsKey("PSModulePath")) psi.EnvironmentVariables.Remove("PSModulePath");
            foreach (KeyValuePair<string, string> kv in env) psi.EnvironmentVariables[kv.Key] = kv.Value;

            proc = new Process();
            proc.StartInfo = psi;
            proc.OutputDataReceived += delegate(object s, DataReceivedEventArgs e) { Remember(e.Data); };
            proc.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e) { Remember(e.Data); };
            Started = DateTime.UtcNow;
            proc.Start();
            // esvaziar a saída sempre: com a saída cheia e ninguém lendo, o processo trava
            proc.BeginOutputReadLine();
            proc.BeginErrorReadLine();
            try { proc.StandardInput.Close(); } catch (Exception) { }
        }

        void Remember(string data)
        {
            if (data == null) return;
            lock (tailLock)
            {
                outTail.Add(data.Length > 400 ? data.Substring(0, 400) : data);
                if (outTail.Count > 40) outTail.RemoveAt(0);
            }
        }

        // Última linha "[FALHA] ..." que o instalador imprimiu (para quando ele não mandou o "erro" no arquivo)
        public string LastFailureLine()
        {
            lock (tailLock)
            {
                for (int i = outTail.Count - 1; i >= 0; i--)
                {
                    int p = outTail[i].IndexOf("[FALHA]", StringComparison.Ordinal);
                    if (p >= 0) return outTail[i].Substring(p + 7).Trim();
                }
            }
            return null;
        }

        // Última linha de saída que parece um objeto JSON (a resposta do -SoVerificar)
        public string LastJsonLine()
        {
            lock (tailLock)
            {
                for (int i = outTail.Count - 1; i >= 0; i--)
                {
                    string t = outTail[i].Trim();
                    if (t.StartsWith("{", StringComparison.Ordinal) && t.EndsWith("}", StringComparison.Ordinal)) return t;
                }
            }
            return null;
        }

        // Linhas novas do arquivo de progresso desde a última leitura (só as completas)
        public List<string> ReadNew()
        {
            List<string> lines = new List<string>();
            if (progressFile == null) return lines;
            try
            {
                using (FileStream fs = new FileStream(progressFile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                {
                    if (fs.Length < offset) { offset = 0; pending.Clear(); }
                    if (fs.Length == offset) return lines;
                    fs.Seek(offset, SeekOrigin.Begin);
                    byte[] buf = new byte[(int)Math.Min(fs.Length - offset, 1048576)];
                    int n = fs.Read(buf, 0, buf.Length);
                    offset += n;
                    for (int i = 0; i < n; i++) pending.Add(buf[i]);
                }
            }
            catch (Exception) { return lines; }
            int last = pending.LastIndexOf((byte)10);
            if (last < 0) return lines;
            byte[] done = pending.GetRange(0, last + 1).ToArray();
            pending.RemoveRange(0, last + 1);
            string text = new UTF8Encoding(false).GetString(done);
            foreach (string l in text.Split('\n')) { if (l.Trim().Length > 0) lines.Add(l); }
            return lines;
        }

        // Terminou? Espera uns 400 ms depois da saída, para as últimas linhas de texto chegarem
        public bool Finished()
        {
            if (proc == null) return true;
            if (!proc.HasExited) return false;
            if (exitSeen == DateTime.MinValue) { exitSeen = DateTime.UtcNow; return false; }
            if ((DateTime.UtcNow - exitSeen).TotalMilliseconds < 400) return false;
            try { ExitCode = proc.ExitCode; } catch (Exception) { ExitCode = 1; }
            return true;
        }

        // Encerra o processo e tudo o que ele abriu (limite de tempo)
        public void KillTree()
        {
            if (proc == null) return;
            try
            {
                ProcessStartInfo k = new ProcessStartInfo("taskkill.exe", "/PID " + proc.Id + " /T /F");
                k.UseShellExecute = false; k.CreateNoWindow = true;
                Process kp = Process.Start(k);
                if (kp != null) kp.WaitForExit(5000);
            }
            catch (Exception) { }
            try { if (!proc.HasExited) proc.Kill(); } catch (Exception) { }
        }
    }

    // A janela: quatro telas e o que liga uma à outra
    public class SetupWindow
    {
        const string AccentHex = "#FF6CB6FF";
        static readonly string[] RowIds = new string[] { "1", "2", "3", "4", "5" };

        Window win;
        FrameworkElement root;
        MachineState st;
        string installerScript;     // caminho do instalar.ps1 que roda
        string workDir;             // %TEMP%\notch-janela-<guid>
        string logFile;
        string testDir;             // --teste <pasta>: sem janela, grava PNG e resultado.json
        bool test;
        int screen = 1;
        int exitCode;

        // tela 1
        string versionNova;
        bool checkDone;
        bool temNova;
        string checkError;
        string installedAtStart;
        bool reabrir;               // o notch estava aberto: o instalador reabre no fim

        // execução
        InstallerRun run;
        DispatcherTimer timer;
        int activeRow = -1;
        bool finished;
        bool timedOut;
        string errCode;
        string errText;
        List<string> avisos = new List<string>();
        List<string> etapas = new List<string>();
        bool notaApps;
        bool optIniciar;
        bool optClaude;
        string claudeEnv;
        bool semAbrir;
        int limitSeconds = 900;

        // teste
        bool shot1, shot2;
        double maiorPausaMs;
        DateTime ultimaPausa;
        DispatcherTimer pausaTimer;
        DispatcherTimer aberturaTimer;    // acompanha o notch abrindo, depois do clique em "Abrir o Notch"
        DateTime aberturaInicio;
        long aberturaLogPos;              // tamanho do notch2.log na hora do clique: só vale o que vier depois

        public int Result { get { return exitCode; } }

        public SetupWindow(string xaml, string installerScript, string workDir, string testDir)
        {
            this.installerScript = installerScript;
            this.workDir = workDir;
            this.testDir = testDir;
            this.test = testDir != null;
            st = MachineState.Read();
            installedAtStart = st.InstalledVersion;
            logFile = Path.Combine(st.DataDir, "instalar.log");
            reabrir = st.NotchOpen;
            if (st.Test)
            {
                string lim = Environment.GetEnvironmentVariable("NOTCH_JANELA_LIMITE_S");
                int n;
                if (lim != null && int.TryParse(lim, out n) && n > 0) limitSeconds = n;
            }

            win = (Window)XamlReader.Parse(xaml);
            root = (FrameworkElement)win.Content;
            foreach (string nome in new string[] { "Barra", "BtnX", "Tela1", "Tela2", "Tela3", "Tela4", "LinhaVersao", "AvisoClone", "TextoClone", "AvisoAdmin", "OpIniciar", "OpClaude", "DicaClaude", "BtnInstalar",
                "TituloInstalando", "Trilho", "Enchimento", "Lin1", "Lin2", "Lin3", "Lin4", "Lin5", "Ic1", "Ic2", "Ic3", "Ic4", "Ic5", "Lb1", "Lb2", "Lb3", "Lb4", "Lb5",
                "TituloPronto", "SubPronto", "NotaApps", "NotaAvisos", "NotaClone", "BtnPronto", "BtnFecharPronto", "TextoErro", "DetalheErro", "BtnTentar", "BtnLog" })
            {
                if (win.FindName(nome) == null) throw new InvalidOperationException("A janela nao tem o controle " + nome);
            }
            try { win.Icon = BuildIcon(); } catch (Exception) { }

            AsButton(ByName("BtnX")).Click += delegate { win.Close(); };
            ByName("Barra").MouseLeftButtonDown += delegate(object s, MouseButtonEventArgs e) { try { win.DragMove(); } catch (Exception) { } };
            AsButton(ByName("BtnInstalar")).Click += delegate { StartInstall(); };
            AsButton(ByName("BtnTentar")).Click += delegate { StartInstall(); };
            AsButton(ByName("BtnLog")).Click += delegate { OpenLog(); };
            AsButton(ByName("BtnPronto")).Click += delegate { PrimaryDone(); };
            AsButton(ByName("BtnFecharPronto")).Click += delegate { win.Close(); };
            AsCheck(ByName("OpClaude")).Click += delegate { UpdateClaudeHint(); };
            win.PreviewKeyDown += OnKey;
            win.Closing += OnClosing;
            win.Closed += delegate { Cleanup(); try { Dispatcher.CurrentDispatcher.BeginInvokeShutdown(DispatcherPriority.Normal); } catch (Exception) { } };

            FillScreen1();
        }

        FrameworkElement ByName(string n) { return (FrameworkElement)win.FindName(n); }
        TextBlock Text(string n) { return (TextBlock)win.FindName(n); }
        Button AsButton(FrameworkElement e) { return (Button)e; }
        CheckBox AsCheck(FrameworkElement e) { return (CheckBox)e; }

        static Brush Pincel(string hex) { return (Brush)new BrushConverter().ConvertFromString(hex); }

        // Ícone da barra de tarefas, desenhado aqui (sem arquivo)
        static BitmapSource BuildIcon()
        {
            DrawingVisual dv = new DrawingVisual();
            using (DrawingContext dc = dv.RenderOpen())
            {
                dc.DrawRoundedRectangle(Pincel("#FF131317"), null, new Rect(0, 0, 64, 64), 14, 14);
                dc.DrawRoundedRectangle(Pincel("#FF000000"), new Pen(Pincel("#FF3A3A43"), 2), new Rect(8, 22, 48, 20), 10, 10);
                dc.DrawEllipse(Pincel(AccentHex), null, new Point(46, 32), 3.5, 3.5);
            }
            RenderTargetBitmap rtb = new RenderTargetBitmap(64, 64, 96, 96, PixelFormats.Pbgra32);
            rtb.Render(dv);
            rtb.Freeze();
            return rtb;
        }

        // ---------------- telas ----------------

        void SetScreen(int n)
        {
            screen = n;
            ByName("Tela1").Visibility = n == 1 ? Visibility.Visible : Visibility.Collapsed;
            ByName("Tela2").Visibility = n == 2 ? Visibility.Visible : Visibility.Collapsed;
            ByName("Tela3").Visibility = n == 3 ? Visibility.Visible : Visibility.Collapsed;
            ByName("Tela4").Visibility = n == 4 ? Visibility.Visible : Visibility.Collapsed;
            ByName("BtnX").Visibility = n == 2 ? Visibility.Hidden : Visibility.Visible;
        }

        void FillScreen1()
        {
            SetScreen(1);
            if (st.Elevated) ByName("AvisoAdmin").Visibility = Visibility.Visible;
            if (st.CloneRoot != null)
            {
                Text("TextoClone").Text = "Este PC usa o Notch da pasta " + st.CloneRoot + ". Instalar troca os atalhos e o Claude Code para a vers\u00e3o instalada. A pasta n\u00e3o \u00e9 alterada.";
                ByName("AvisoClone").Visibility = Visibility.Visible;
                AsButton(ByName("BtnInstalar")).Content = "Instalar e trocar";
            }
            AsCheck(ByName("OpIniciar")).IsChecked = st.DefaultIniciar();
            CheckBox c = AsCheck(ByName("OpClaude"));
            c.IsChecked = st.DefaultClaude();
            if (!st.ClaudePresent)
            {
                c.IsEnabled = false;
                c.IsChecked = false;
            }
            UpdateClaudeHint();
            UpdateVersionLine();
        }

        void UpdateClaudeHint()
        {
            CheckBox c = AsCheck(ByName("OpClaude"));
            TextBlock dica = Text("DicaClaude");
            if (!st.ClaudePresent)
            {
                dica.Text = "O Claude Code n\u00e3o est\u00e1 neste PC.";
                dica.Visibility = Visibility.Visible;
            }
            else if (c.IsChecked == true && !st.NodeOk)
            {
                dica.Text = "Baixa tamb\u00e9m o Node.js oficial, cerca de 35 MB.";
                dica.Visibility = Visibility.Visible;
            }
            else dica.Visibility = Visibility.Collapsed;
        }

        void UpdateVersionLine()
        {
            TextBlock t = Text("LinhaVersao");
            Button b = AsButton(ByName("BtnInstalar"));
            string atual = st.InstalledVersion;
            if (!checkDone) { t.Text = atual != null ? "Voc\u00ea tem a " + atual + ". Procurando a vers\u00e3o nova\u2026" : "Procurando a vers\u00e3o\u2026"; return; }
            if (atual != null)
            {
                if (checkError != null) { t.Text = "Voc\u00ea tem a " + atual + ". N\u00e3o consegui procurar a vers\u00e3o nova."; b.Content = "Reinstalar"; }
                else if (temNova) { t.Text = "Voc\u00ea tem a " + atual + ". Nova: " + versionNova + "."; b.Content = "Atualizar"; }
                else { t.Text = "J\u00e1 est\u00e1 na \u00faltima vers\u00e3o (" + atual + ")."; b.Content = "Reinstalar"; }
            }
            else
            {
                if (checkError != null) t.Text = "N\u00e3o consegui procurar a vers\u00e3o. Confira a internet.";
                else if (!temNova && versionNova != null) t.Text = "A vers\u00e3o " + versionNova + " ainda est\u00e1 sendo publicada.";
                else t.Text = "Vers\u00e3o " + (versionNova ?? "?");
            }
            if (st.CloneRoot != null) b.Content = "Instalar e trocar";
        }

        // ---------------- verificar a versão (tela 1) ----------------

        void StartCheck()
        {
            string script = installerScript;
            Dispatcher disp = win.Dispatcher;
            ThreadPool.QueueUserWorkItem(delegate
            {
                string json = null; string erro = null;
                try
                {
                    InstallerRun r = new InstallerRun();
                    r.Start(script, new string[] { "-SoVerificar", "-SemAbrir" }, null, new Dictionary<string, string>());
                    DateTime t0 = DateTime.UtcNow;
                    while (!r.Finished())
                    {
                        if ((DateTime.UtcNow - t0).TotalSeconds > 90) { r.KillTree(); erro = "demorou demais"; break; }
                        Thread.Sleep(100);
                    }
                    if (erro == null) json = r.LastJsonLine();
                }
                catch (Exception ex) { erro = ex.Message; }
                disp.BeginInvoke(new Action(delegate { OnCheckResult(json, erro); }));
            });
        }

        void OnCheckResult(string json, string erro)
        {
            checkDone = true;
            try
            {
                if (json != null)
                {
                    Dictionary<string, object> d = new JavaScriptSerializer().DeserializeObject(json) as Dictionary<string, object>;
                    if (d != null)
                    {
                        versionNova = MachineState.AsString(MachineState.Get(d, "nova"));
                        temNova = MachineState.AsBool(MachineState.Get(d, "temNova")) == true;
                        checkError = MachineState.AsString(MachineState.Get(d, "erro"));
                    }
                    else checkError = "resposta inesperada";
                }
                else checkError = erro ?? "sem resposta";
            }
            catch (Exception ex) { checkError = ex.Message; }
            UpdateVersionLine();
            if (test) TestAfterCheck();
        }

        // ---------------- instalar (telas 2 a 4) ----------------

        void StartInstall()
        {
            optIniciar = AsCheck(ByName("OpIniciar")).IsChecked == true;
            optClaude = AsCheck(ByName("OpClaude")).IsChecked == true;
            claudeEnv = st.ClaudePresent ? (optClaude ? "sim" : "nao") : "auto";
            // com o notch aberto o instalador reabre no fim; com ele fechado não abre (o botão da tela 3 abre)
            st.NotchOpen = MachineState.IsNotchOpen();
            reabrir = st.NotchOpen;
            semAbrir = !st.NotchOpen || st.SemAbrirEnv;
            finished = false; timedOut = false; errCode = null; errText = null; notaApps = false;
            avisos.Clear(); etapas.Clear(); activeRow = -1;
            ByName("Lin4").Visibility = (st.ClaudePresent && optClaude) ? Visibility.Visible : Visibility.Collapsed;
            Text("TituloInstalando").Text = installedAtStart != null ? (temNova ? "Atualizando\u2026" : "Reinstalando\u2026") : "Instalando\u2026";
            RenderRows();
            SetScreen(2);

            try
            {
                Directory.CreateDirectory(st.DataDir);
                List<string> a = new List<string>();
                a.Add("-Sim");
                if (semAbrir) a.Add("-SemAbrir");
                a.Add("-Log"); a.Add(logFile);
                Dictionary<string, string> env = new Dictionary<string, string>();
                env["NOTCH_PROGRESSO"] = Path.Combine(workDir, "progresso.txt");
                env["NOTCH_OPCAO_INICIAR"] = optIniciar ? "sim" : "nao";
                env["NOTCH_OPCAO_CLAUDE"] = claudeEnv;
                run = new InstallerRun();
                run.Start(installerScript, a.ToArray(), env["NOTCH_PROGRESSO"], env);
            }
            catch (Exception ex)
            {
                run = null;
                errCode = "geral"; errText = "N\u00e3o consegui iniciar o instalador: " + ex.Message;
                ShowError();
                return;
            }
            if (timer == null)
            {
                timer = new DispatcherTimer();
                timer.Interval = TimeSpan.FromMilliseconds(200);
                timer.Tick += OnTick;
            }
            timer.Start();
        }

        void OnTick(object sender, EventArgs e)
        {
            if (run == null) return;
            foreach (string l in run.ReadNew()) ApplyLine(ProgressLine.Parse(l));
            if (!timedOut && (DateTime.UtcNow - run.Started).TotalSeconds > limitSeconds)
            {
                timedOut = true;
                run.KillTree();
            }
            if (run.Finished())
            {
                foreach (string l in run.ReadNew()) ApplyLine(ProgressLine.Parse(l));
                timer.Stop();
                Finish();
            }
        }

        void ApplyLine(ProgressLine p)
        {
            if (p == null) return;
            if (p.Kind == "etapa")
            {
                etapas.Add(p.Id);
                int row = ProgressLine.RowOf(p.Id);
                if (row == 3 && ByName("Lin4").Visibility != Visibility.Visible) return;
                if (row > activeRow) { activeRow = row; RenderRows(); }
                if (test && !shot2 && activeRow == 2) { shot2 = true; Snapshot("tela-2.png"); }
            }
            else if (p.Kind == "aviso") avisos.Add(p.Id + (p.Text.Length > 0 ? ": " + p.Text : ""));
            else if (p.Kind == "nota") { if (p.Id == "reabrir-apps") notaApps = true; }
            else if (p.Kind == "erro") { errCode = p.Id; errText = p.Text; }
        }

        void RenderRows()
        {
            int visiveis = 0; int feitas = 0;
            for (int i = 0; i < 5; i++)
            {
                FrameworkElement lin = ByName("Lin" + RowIds[i]);
                if (lin.Visibility != Visibility.Visible) continue;
                visiveis++;
                TextBlock ic = Text("Ic" + RowIds[i]);
                TextBlock lb = Text("Lb" + RowIds[i]);
                bool done = finished && errCode == null && !timedOut ? true : i < activeRow;
                bool active = !done && i == activeRow;
                if (done) { ic.Text = "\u2713"; ic.Foreground = Pincel("#FF5BD18B"); lb.Foreground = Pincel("#FFA3A3AD"); feitas++; }
                else if (active) { ic.Text = "\u25cf"; ic.Foreground = Pincel(AccentHex); lb.Foreground = Pincel("#FFF2F2F5"); }
                else { ic.Text = "\u25cb"; ic.Foreground = Pincel("#FF55555F"); lb.Foreground = Pincel("#FF70707A"); }
            }
            double frac = visiveis == 0 ? 0 : (feitas + (activeRow >= 0 && feitas < visiveis ? 0.5 : 0)) / visiveis;
            if (frac > 1) frac = 1;
            double w = ByName("Trilho").Width * frac;
            Border fill = (Border)ByName("Enchimento");
            if (test) fill.Width = w;
            else fill.BeginAnimation(FrameworkElement.WidthProperty, new DoubleAnimation(w, TimeSpan.FromMilliseconds(250)));
        }

        void Finish()
        {
            finished = true;
            int code = run.ExitCode;
            bool ok = code == 0 && !timedOut;
            if (timedOut) { errCode = "geral"; errText = "A instala\u00e7\u00e3o passou de " + (limitSeconds >= 60 ? (limitSeconds / 60) + " minutos" : limitSeconds + " segundos") + " e foi encerrada."; }
            else if (!ok && errCode == null)
            {
                errCode = "geral";
                errText = run.LastFailureLine() ?? ("O instalador terminou com o c\u00f3digo " + code + ".");
            }
            if (ok) { errCode = null; errText = null; }
            RenderRows();
            if (ok) ShowDone(); else ShowError();
            if (test) TestEnd(code);
        }

        static string ErrorMessage(string code, string original)
        {
            switch (code)
            {
                case "github": return "N\u00e3o consegui falar com o GitHub. Confira a internet e tente de novo.";
                case "montando": return "A vers\u00e3o nova ainda est\u00e1 sendo publicada. Tente em alguns minutos.";
                case "hash": return "O arquivo baixado n\u00e3o bate com o da vers\u00e3o publicada, ent\u00e3o nada foi instalado. Tente de novo; se repetir, avise quem publicou a vers\u00e3o.";
                case "pacote": return "O pacote baixado est\u00e1 incompleto ou com problema. Nada foi instalado. Tente de novo.";
                case "sistema": return "Este Windows n\u00e3o atende ao que o Notch precisa (Windows 64 bits).";
                case "politica": return "A pol\u00edtica deste PC bloqueia o PowerShell. Fale com o TI.";
                case "webview2": return "Falta o WebView2 Runtime da Microsoft, que j\u00e1 vem no Windows 11. No Windows 10: winget install --id Microsoft.EdgeWebView2Runtime -e";
                case "em-uso": return "H\u00e1 arquivos do Notch em uso. Feche o Notch e tente de novo.";
            }
            return original != null && original.Trim().Length > 0 ? original.Trim() : "A instala\u00e7\u00e3o n\u00e3o terminou.";
        }

        void ShowError()
        {
            Text("TextoErro").Text = ErrorMessage(errCode, errText);
            TextBlock d = Text("DetalheErro");
            bool detalhe = errCode != "geral" && errText != null && errText.Trim().Length > 0;
            d.Text = detalhe ? "Detalhe: " + errText.Trim() : "";
            d.Visibility = detalhe ? Visibility.Visible : Visibility.Collapsed;
            SetScreen(4);
        }

        // Texto sobre a pasta do clone: nunca sugere apagar (a função de mesmo texto no notch-pacote.ps1 é a do console)
        static string CloneNote(string raiz)
        {
            bool git = false;
            try { git = Directory.Exists(Path.Combine(raiz, ".git")) || File.Exists(Path.Combine(raiz, ".git")); } catch (Exception) { }
            if (git) return "A pasta do clone (" + raiz + ") n\u00e3o \u00e9 mais usada pelo notch. Ela \u00e9 um reposit\u00f3rio git: o instalador n\u00e3o mexeu nela, continue usando para desenvolver.";
            return "A pasta antiga (" + raiz + ") n\u00e3o \u00e9 mais usada pelo notch. O instalador n\u00e3o mexeu nela.";
        }

        void ShowDone()
        {
            MachineState depois = MachineState.Read();
            string v = depois.InstalledVersion ?? versionNova ?? "";
            string verbo = installedAtStart == null ? "instalado" : (installedAtStart == v ? "reinstalado" : "atualizado");
            Text("TituloPronto").Text = "Notch " + verbo;
            string versaoTexto = v.Length > 0 ? "Vers\u00e3o " + v + ". " : "";
            if (reabrir)
            {
                Text("SubPronto").Text = versaoTexto + "O notch est\u00e1 reabrindo na vers\u00e3o nova. Pode demorar um pouco.";
                ByName("BtnFecharPronto").Visibility = Visibility.Collapsed;
                AsButton(ByName("BtnPronto")).Content = "Fechar";
            }
            else
            {
                Text("SubPronto").Text = versaoTexto + "Instalado s\u00f3 para o seu usu\u00e1rio.";
                ByName("BtnFecharPronto").Visibility = Visibility.Visible;
                AsButton(ByName("BtnPronto")).Content = "Abrir o Notch";
            }
            TextBlock apps = Text("NotaApps");
            if (notaApps) { apps.Text = "Feche e abra de novo o VS Code, os terminais e o Claude Desktop (o PATH mudou)."; apps.Visibility = Visibility.Visible; }
            else apps.Visibility = Visibility.Collapsed;
            TextBlock av = Text("NotaAvisos");
            if (avisos.Count > 0)
            {
                StringBuilder sb = new StringBuilder();
                for (int i = 0; i < avisos.Count && i < 3; i++)
                {
                    if (i > 0) sb.Append('\n');
                    string a = avisos[i];
                    sb.Append("\u2022 ").Append(a.Length > 110 ? a.Substring(0, 107) + "\u2026" : a);
                }
                if (avisos.Count > 3) sb.Append("\n\u2022 e mais ").Append(avisos.Count - 3).Append(" (veja o log)");
                av.Text = sb.ToString(); av.Visibility = Visibility.Visible;
            }
            else av.Visibility = Visibility.Collapsed;
            TextBlock cl = Text("NotaClone");
            if (st.CloneRoot != null) { cl.Text = CloneNote(st.CloneRoot); cl.Visibility = Visibility.Visible; }
            else cl.Visibility = Visibility.Collapsed;
            SetScreen(3);
        }

        void PrimaryDone()
        {
            if (reabrir || st.Test) { win.Close(); return; }
            if (aberturaTimer != null) return;   // já está abrindo
            BeginOpening();
            try { Process.Start(new ProcessStartInfo(st.ProgramsLink()) { UseShellExecute = true }); }
            catch (Exception) { OpeningFailed(); return; }
            aberturaTimer = new DispatcherTimer();
            aberturaTimer.Interval = TimeSpan.FromMilliseconds(500);
            aberturaTimer.Tick += delegate { OpeningTick(); };
            aberturaTimer.Start();
        }

        // ---------------- abrindo o notch: a janela fica até ele aparecer ----------------

        const int OpeningSlowSeconds = 20;     // passou disso: avisa que o PC está demorando
        const int OpeningLimitSeconds = 300;   // passou disso: desiste de esperar

        string NotchLog() { return Path.Combine(st.DataDir, "notch2.log"); }

        void BeginOpening()
        {
            aberturaInicio = DateTime.UtcNow;
            aberturaLogPos = 0;
            try { FileInfo f = new FileInfo(NotchLog()); if (f.Exists) aberturaLogPos = f.Length; } catch (Exception) { }
            AsButton(ByName("BtnPronto")).IsEnabled = false;
            AsButton(ByName("BtnPronto")).Content = "Abrindo\u2026";
            RenderOpening(0);
        }

        void RenderOpening(double segundos)
        {
            Text("TituloPronto").Text = "Abrindo o Notch\u2026";
            Text("SubPronto").Text = segundos < OpeningSlowSeconds
                ? "Pode demorar um pouco na primeira vez. Ele aparece no topo da tela."
                : "Ainda abrindo. Num PC ocupado pode levar alguns minutos. Se quiser, feche esta janela: o notch aparece sozinho.";
        }

        // O host escreve "Iniciado v..." no log quando a interface dele entra no ar
        bool NotchStarted()
        {
            try
            {
                using (FileStream fs = new FileStream(NotchLog(), FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                {
                    if (fs.Length > aberturaLogPos) fs.Seek(aberturaLogPos, SeekOrigin.Begin);
                    else if (fs.Length == aberturaLogPos) return false;   // menor que antes = o log foi encurtado: lê do começo
                    using (StreamReader sr = new StreamReader(fs, Encoding.UTF8)) return sr.ReadToEnd().Contains(" Iniciado v");
                }
            }
            catch (Exception) { return false; }
        }

        void OpeningTick()
        {
            double segundos = (DateTime.UtcNow - aberturaInicio).TotalSeconds;
            if (NotchStarted())
            {
                aberturaTimer.Stop();
                ShowOpened();
                if (notaApps || avisos.Count > 0) return;   // há recado na tela: quem fecha é a pessoa
                DispatcherTimer t = new DispatcherTimer();
                t.Interval = TimeSpan.FromSeconds(3);
                t.Tick += delegate { t.Stop(); win.Close(); };
                t.Start();
            }
            else if (segundos > OpeningLimitSeconds) OpeningFailed();
            else RenderOpening(segundos);
        }

        void ShowOpened()
        {
            Text("TituloPronto").Text = "Notch aberto";
            Text("SubPronto").Text = "Ele est\u00e1 no topo da tela.";
            AsButton(ByName("BtnPronto")).Visibility = Visibility.Collapsed;
        }

        void OpeningFailed()
        {
            if (aberturaTimer != null) { aberturaTimer.Stop(); aberturaTimer = null; }
            Text("TituloPronto").Text = "O Notch ainda n\u00e3o abriu";
            Text("SubPronto").Text = "A instala\u00e7\u00e3o est\u00e1 certa. Tente de novo aqui ou procure por Notch no Menu Iniciar.";
            AsButton(ByName("BtnPronto")).IsEnabled = true;
            AsButton(ByName("BtnPronto")).Content = "Tentar abrir de novo";
        }

        // Teste: passa pelos textos da abertura sem abrir nada; o log é o da pasta de dados do teste
        Dictionary<string, object> TestOpening()
        {
            Dictionary<string, object> a = new Dictionary<string, object>();
            File.WriteAllText(NotchLog(), "2026-01-01 00:00:00 Iniciado v0.0.1\r\n", new UTF8Encoding(false));
            BeginOpening();
            a["abrindo"] = Text("TituloPronto").Text + " " + Text("SubPronto").Text;
            a["botao"] = Convert.ToString(AsButton(ByName("BtnPronto")).Content);
            a["botaoLigado"] = AsButton(ByName("BtnPronto")).IsEnabled;
            Snapshot("tela-3-abrindo.png");
            RenderOpening(OpeningSlowSeconds + 1);
            a["demorando"] = Text("SubPronto").Text;
            Snapshot("tela-3-demorando.png");
            a["logAntigo"] = NotchStarted();
            File.AppendAllText(NotchLog(), "2026-01-01 00:01:00 API: pronta\r\n");
            a["logOutraLinha"] = NotchStarted();
            File.AppendAllText(NotchLog(), "2026-01-01 00:01:01 Iniciado v0.0.2\r\n");
            a["logNovo"] = NotchStarted();
            File.WriteAllText(NotchLog(), "x Iniciado v0.0.3\r\n", new UTF8Encoding(false));
            a["logEncurtado"] = NotchStarted();
            OpeningFailed();
            a["falhou"] = Text("TituloPronto").Text;
            a["falhouBotao"] = AsButton(ByName("BtnPronto")).IsEnabled;
            Snapshot("tela-3-falhou.png");
            ShowOpened();
            a["aberto"] = Text("TituloPronto").Text;
            Snapshot("tela-3-aberto.png");
            return a;
        }

        void OpenLog()
        {
            if (st.Test) return;
            try
            {
                if (File.Exists(logFile)) Process.Start(new ProcessStartInfo("notepad.exe", InstallerRun.QuoteArg(logFile)) { UseShellExecute = true });
            }
            catch (Exception) { }
        }

        // ---------------- teclas e fechar ----------------

        void OnKey(object sender, KeyEventArgs e)
        {
            if (e.Key == Key.Escape && screen != 2) { e.Handled = true; win.Close(); }
            else if (e.Key == Key.Enter)
            {
                if (screen == 1) { e.Handled = true; StartInstall(); }
                else if (screen == 3) { e.Handled = true; PrimaryDone(); }
                else if (screen == 4) { e.Handled = true; StartInstall(); }
            }
        }

        void OnClosing(object sender, System.ComponentModel.CancelEventArgs e)
        {
            // durante a instalação a janela não fecha: interromper no meio deixaria o PC pela metade
            if (screen == 2 && !test) { e.Cancel = true; return; }
            exitCode = screen == 4 ? 1 : 0;
        }

        void Cleanup()
        {
            try { if (timer != null) timer.Stop(); } catch (Exception) { }
            try { if (pausaTimer != null) pausaTimer.Stop(); } catch (Exception) { }
            try { if (aberturaTimer != null) aberturaTimer.Stop(); } catch (Exception) { }
            try { if (workDir != null && Directory.Exists(workDir) && Path.GetFileName(workDir).StartsWith("notch-janela-", StringComparison.Ordinal)) Directory.Delete(workDir, true); } catch (Exception) { }
        }

        // ---------------- execução ----------------

        public void Show()
        {
            if (test) { RunTest(); return; }
            win.ContentRendered += delegate
            {
                // quem abre pelo Win+R pode ficar com a janela atrás: sobe por um instante
                win.Topmost = true;
                win.Activate();
                DispatcherTimer t = new DispatcherTimer();
                t.Interval = TimeSpan.FromMilliseconds(500);
                t.Tick += delegate { t.Stop(); win.Topmost = false; };
                t.Start();
                // o console do Win+R só some depois que a janela está na tela
                Native.MinimizeOwnConsole();
            };
            win.Show();
            StartCheck();
            Dispatcher.Run();
        }

        // ---------------- modo de teste: sem janela, PNG e resultado.json ----------------

        void RunTest()
        {
            Directory.CreateDirectory(testDir);
            pausaTimer = new DispatcherTimer();
            pausaTimer.Interval = TimeSpan.FromMilliseconds(50);
            ultimaPausa = DateTime.UtcNow;
            pausaTimer.Tick += delegate
            {
                DateTime agora = DateTime.UtcNow;
                double ms = (agora - ultimaPausa).TotalMilliseconds;
                if (ms > maiorPausaMs) maiorPausaMs = ms;
                ultimaPausa = agora;
            };
            pausaTimer.Start();
            StartCheck();
            Dispatcher.Run();
        }

        void TestAfterCheck()
        {
            if (!shot1) { shot1 = true; Snapshot("tela-1.png"); }
            StartInstall();
        }

        void Snapshot(string nome)
        {
            try
            {
                root.Measure(new Size(win.Width, win.Height));
                root.Arrange(new Rect(0, 0, win.Width, win.Height));
                root.UpdateLayout();
                double scale = 2;
                RenderTargetBitmap rtb = new RenderTargetBitmap((int)(win.Width * scale), (int)(win.Height * scale), 96 * scale, 96 * scale, PixelFormats.Pbgra32);
                rtb.Render(root);
                PngBitmapEncoder enc = new PngBitmapEncoder();
                enc.Frames.Add(BitmapFrame.Create(rtb));
                using (FileStream fs = new FileStream(Path.Combine(testDir, nome), FileMode.Create, FileAccess.Write)) { enc.Save(fs); }
            }
            catch (Exception ex) { File.AppendAllText(Path.Combine(testDir, "erros.txt"), nome + ": " + ex + "\r\n"); }
            ultimaPausa = DateTime.UtcNow;   // o tempo de desenhar o PNG é do teste, não da interface
        }

        void TestEnd(int installerCode)
        {
            Snapshot(screen == 3 ? "tela-3.png" : "tela-4.png");
            Dictionary<string, object> r = new Dictionary<string, object>();
            r["tela"] = screen;
            r["etapas"] = etapas.ToArray();
            r["avisos"] = avisos.ToArray();
            r["erro"] = errCode;
            r["erroTexto"] = errText;
            r["codigo"] = installerCode;
            r["maiorPausaMs"] = Math.Round(maiorPausaMs);
            r["reabriu"] = reabrir && screen == 3;
            r["notaApps"] = notaApps;
            r["textoPrincipal"] = screen == 3 ? Text("TituloPronto").Text : Text("TextoErro").Text;
            r["subPronto"] = screen == 3 ? Text("SubPronto").Text : null;
            r["botao"] = screen == 3 ? Convert.ToString(AsButton(ByName("BtnPronto")).Content) : Convert.ToString(AsButton(ByName("BtnTentar")).Content);
            r["botaoInstalar"] = Convert.ToString(AsButton(ByName("BtnInstalar")).Content);
            r["linhaVersao"] = Text("LinhaVersao").Text;
            r["avisoClone"] = ByName("AvisoClone").Visibility == Visibility.Visible ? Text("TextoClone").Text : null;
            r["notaClone"] = screen == 3 && ByName("NotaClone").Visibility == Visibility.Visible ? Text("NotaClone").Text : null;
            r["claudeLigado"] = optClaude;
            r["claudeTravado"] = !AsCheck(ByName("OpClaude")).IsEnabled;
            r["dicaClaude"] = Text("DicaClaude").Visibility == Visibility.Visible ? Text("DicaClaude").Text : null;
            r["linhaClaudeVisivel"] = ByName("Lin4").Visibility == Visibility.Visible;
            r["opcoes"] = new Dictionary<string, object> { { "iniciar", optIniciar }, { "claude", claudeEnv }, { "semAbrir", semAbrir } };
            if (screen == 3 && !reabrir) r["abertura"] = TestOpening();
            File.WriteAllText(Path.Combine(testDir, "resultado.json"), new JavaScriptSerializer().Serialize(r), new UTF8Encoding(false));
            exitCode = screen == 4 ? 1 : 0;
            Dispatcher.CurrentDispatcher.BeginInvokeShutdown(DispatcherPriority.Normal);
        }
    }

    public static class App
    {
        const string Title = "Notch - Instalador";

        static void WriteError(string texto, bool abrir)
        {
            try
            {
                string f = Path.Combine(Path.GetTempPath(), "notch-instalador-erro.txt");
                File.WriteAllText(f, "O instalador do Notch n\u00e3o conseguiu abrir a janela.\r\n\r\n" + texto + "\r\n\r\nComo instalar pelo console: notch2\\INSTALAR.md\r\n", new UTF8Encoding(true));
                if (abrir) Process.Start(new ProcessStartInfo("notepad.exe", "\"" + f + "\"") { UseShellExecute = true });
            }
            catch (Exception) { }
        }

        // 0 = instalou (ou fechou sem instalar), 1 = terminou em erro, 3 = NOTCH_TESTE=1 sem isolamento
        public static int Run(string xaml, string installerScript, string[] args)
        {
            bool teste = Environment.GetEnvironmentVariable("NOTCH_TESTE") == "1";
            string testDir = null;
            if (args != null)
            {
                for (int i = 0; i < args.Length - 1; i++) { if (args[i] == "--teste") testDir = args[i + 1]; }
            }
            if (testDir != null && !teste) testDir = null;
            if (teste)
            {
                List<string> faltam = MachineState.IsolationProblems();
                if (faltam.Count > 0)
                {
                    Console.Error.WriteLine("[FALHA] NOTCH_TESTE=1 sem isolamento: " + string.Join(", ", faltam.ToArray()) + ". Nada foi criado.");
                    return 3;
                }
            }

            // uma janela só: a segunda traz a primeira para a frente e sai
            string mutexName = "Local\\notch-instalador";
            if (teste) mutexName = Environment.GetEnvironmentVariable("NOTCH_MUTEX_NAME") + "-instalador";
            bool dono;
            Mutex mutex = null;
            try { mutex = new Mutex(true, mutexName, out dono); }
            catch (Exception) { dono = true; }
            if (!dono)
            {
                if (!teste)
                {
                    IntPtr h = Native.FindWindow(null, Title);
                    if (h != IntPtr.Zero)
                    {
                        if (Native.IsIconic(h)) Native.ShowWindow(h, 9);
                        Native.SetForegroundWindow(h);
                    }
                }
                return 0;
            }

            string work = null;
            try
            {
                if (testDir == null) Native.MakeDpiAware();
                work = Path.Combine(Path.GetTempPath(), "notch-janela-" + Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(work);
                string script = Path.Combine(work, "instalar.ps1");
                string custom = Environment.GetEnvironmentVariable("NOTCH_JANELA_SCRIPT");
                if (teste && custom != null && File.Exists(custom)) script = custom;
                else File.WriteAllText(script, installerScript, new UTF8Encoding(false));

                SetupWindow w = new SetupWindow(xaml, script, work, testDir);
                w.Show();
                return w.Result;
            }
            catch (Exception ex)
            {
                WriteError(ex.ToString(), !teste);
                try { if (work != null && Directory.Exists(work)) Directory.Delete(work, true); } catch (Exception) { }
                return 1;
            }
            finally
            {
                // a pasta de trabalho some sempre (a janela fechou, deu erro ou foi só o --teste)
                try { if (work != null && Directory.Exists(work) && Path.GetFileName(work).StartsWith("notch-janela-", StringComparison.Ordinal)) Directory.Delete(work, true); } catch (Exception) { }
                if (mutex != null) { try { mutex.ReleaseMutex(); } catch (Exception) { } mutex.Dispose(); }
            }
        }
    }
}
