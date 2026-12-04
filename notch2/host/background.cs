// Tela "Segundo plano" do notch: o que abre com o Windows (ler; ligar/desligar só o que não precisa de admin)
// e os apps rodando agora (RAM e CPU). Compila no Add-Type do PowerShell 5.1 (C# 5).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;

namespace Notch2.Background {
    public class StartupItem {
        public string Id;         // editáveis: "run|<valor>", "folder|<arquivo>", "store|<pacote>|<tarefa>"; só leitura: "ro|<origem>|<nome>"
        public string Name;
        public string Source;     // run | folder | store | machineRun | machineRun32 | machineFolder | service
        public string Path;       // .exe ou atalho, para o ícone ("" se não deu)
        public string Package;    // família do pacote (Store)
        public bool Enabled;
        public bool Editable;     // dá para mudar sem admin
        public bool Locked;       // o próprio notch: nunca desliga por aqui
        public int State;         // Store: valor State do registro
    }

    public static class Startup {
        const string RUN      = @"Software\Microsoft\Windows\CurrentVersion\Run";
        const string RUN32    = @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run";
        const string APPROVED = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\";
        const string STORE    = @"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\SystemAppData";

        /// <summary>Base das chaves do usuário dentro do HKCU ("" = as do Windows; teste: "Software\gustavo-notch-teste").</summary>
        public static string UserBase = "";
        /// <summary>Pasta Inicializar do usuário (null = a do Windows).</summary>
        public static string UserFolder = null;
        /// <summary>Lê também o que é da máquina (HKLM, Inicializar de todos, serviços).</summary>
        public static bool IncludeMachine = true;

        [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
        static extern int SHLoadIndirectString(string source, StringBuilder output, int size, IntPtr reserved);

        static string U(string path) { return string.IsNullOrEmpty(UserBase) ? path : UserBase + "\\" + path; }

        public static Task<List<StartupItem>> ReadAsync() { return Task.Run(() => Read()); }

        public static List<StartupItem> Read() {
            var list = new List<StartupItem>();
            var hkcu = Registry.CurrentUser;
            ReadRun(list, hkcu, U(RUN), U(APPROVED + "Run"), "run", true);
            ReadFolder(list, UserFolder ?? Environment.GetFolderPath(Environment.SpecialFolder.Startup), hkcu, U(APPROVED + "StartupFolder"), "folder", true);
            ReadStore(list, hkcu);
            if (IncludeMachine) {
                using (var hklm = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)) {
                    ReadRun(list, hklm, RUN, APPROVED + "Run", "machineRun", false);
                    ReadRun(list, hklm, RUN32, APPROVED + "Run32", "machineRun32", false);
                    ReadFolder(list, Environment.GetFolderPath(Environment.SpecialFolder.CommonStartup), hklm, APPROVED + "StartupFolder", "machineFolder", false);
                    ReadServices(list, hklm);
                }
            }
            return list;
        }

        // Valor do StartupApproved (o mesmo do Gerenciador de Tarefas): 1º byte par = ligado, ímpar = desligado; sem valor = ligado
        static bool Approved(RegistryKey approved, string name) {
            if (approved == null) return true;
            var bytes = approved.GetValue(name) as byte[];
            return bytes == null || bytes.Length == 0 || (bytes[0] & 1) == 0;
        }

        static void ReadRun(List<StartupItem> list, RegistryKey root, string runPath, string approvedPath, string source, bool editable) {
            using (var run = root.OpenSubKey(runPath))
            using (var approved = root.OpenSubKey(approvedPath)) {
                if (run == null) return;
                foreach (var name in run.GetValueNames()) {
                    if (string.IsNullOrEmpty(name)) continue;
                    var command = Convert.ToString(run.GetValue(name));
                    var exe = ExeFromCommand(command);
                    bool locked = IsNotch(name, command);
                    list.Add(new StartupItem {
                        Id = editable ? "run|" + name : "ro|" + source + "|" + name,
                        Name = FriendlyName(exe, name), Source = source, Path = exe,
                        Enabled = Approved(approved, name), Editable = editable && !locked, Locked = locked
                    });
                }
            }
        }

        static void ReadFolder(List<StartupItem> list, string folder, RegistryKey root, string approvedPath, string source, bool editable) {
            if (string.IsNullOrEmpty(folder) || !Directory.Exists(folder)) return;
            using (var approved = root.OpenSubKey(approvedPath)) {
                foreach (var file in Directory.GetFiles(folder)) {
                    var name = System.IO.Path.GetFileName(file);
                    if (name.Equals("desktop.ini", StringComparison.OrdinalIgnoreCase)) continue;
                    bool locked = IsNotch(name, "");
                    list.Add(new StartupItem {
                        Id = editable ? "folder|" + name : "ro|" + source + "|" + name,
                        Name = System.IO.Path.GetFileNameWithoutExtension(name), Source = source, Path = file,
                        Enabled = Approved(approved, name), Editable = editable && !locked, Locked = locked
                    });
                }
            }
        }

        // Tarefas de inicialização da Store: State 0 = desligada (padrão do app), 1 = desligada pelo usuário,
        // 2 = ligada, 3 = desligada por política, 4 = ligada por política (3 e 4 só leitura)
        static void ReadStore(List<StartupItem> list, RegistryKey hkcu) {
            using (var store = hkcu.OpenSubKey(U(STORE))) {
                if (store == null) return;
                foreach (var package in store.GetSubKeyNames()) {
                    using (var pkg = store.OpenSubKey(package)) {
                        if (pkg == null) continue;
                        foreach (var task in pkg.GetSubKeyNames()) {
                            using (var t = pkg.OpenSubKey(task)) {
                                if (t == null) continue;
                                var value = t.GetValue("State");
                                if (!(value is int)) continue;
                                int state = (int)value;
                                list.Add(new StartupItem {
                                    Id = "store|" + package + "|" + task, Name = task, Source = "store", Path = "", Package = package,
                                    Enabled = state == 2 || state == 4, Editable = state <= 2, State = state
                                });
                            }
                        }
                    }
                }
            }
        }

        // Serviços automáticos que não são da Microsoft (pelo CompanyName do .exe)
        static void ReadServices(List<StartupItem> list, RegistryKey hklm) {
            using (var services = hklm.OpenSubKey(@"SYSTEM\CurrentControlSet\Services")) {
                if (services == null) return;
                foreach (var name in services.GetSubKeyNames()) {
                    try {
                        using (var s = services.OpenSubKey(name)) {
                            if (s == null) continue;
                            var start = s.GetValue("Start");
                            var type = s.GetValue("Type");
                            var image = Convert.ToString(s.GetValue("ImagePath"));
                            if (!(start is int) || (int)start != 2) continue;          // 2 = automático
                            if (!(type is int) || ((int)type & 0x30) == 0) continue;    // 0x10/0x20 = serviço Win32 (não driver)
                            if (string.IsNullOrEmpty(image)) continue;
                            var exe = ExeFromCommand(image);
                            var company = "";
                            try { company = FileVersionInfo.GetVersionInfo(exe).CompanyName ?? ""; } catch { }
                            if (company.IndexOf("Microsoft", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                            if (company.Length == 0 && exe.StartsWith(Environment.GetFolderPath(Environment.SpecialFolder.Windows), StringComparison.OrdinalIgnoreCase)) continue;
                            list.Add(new StartupItem {
                                Id = "ro|service|" + name, Name = DisplayName(Convert.ToString(s.GetValue("DisplayName")), name),
                                Source = "service", Path = exe, Enabled = true, Editable = false
                            });
                        }
                    } catch { }
                }
            }
        }

        // "@oem48.inf,%Nome%;Texto" ou "@arquivo.dll,-101": texto do recurso; sem recurso, o que vem depois do ";"
        static string DisplayName(string raw, string fallback) {
            if (string.IsNullOrEmpty(raw)) return fallback;
            if (!raw.StartsWith("@")) return raw;
            var sb = new StringBuilder(512);
            if (SHLoadIndirectString(raw, sb, sb.Capacity, IntPtr.Zero) == 0 && sb.Length > 0) return sb.ToString();
            int semi = raw.LastIndexOf(';');
            return semi >= 0 && semi < raw.Length - 1 ? raw.Substring(semi + 1) : fallback;
        }

        // .exe de uma linha de comando ("C:\x\a.exe" -arg ou C:\x\a.exe -arg); "" se não achou
        public static string ExeFromCommand(string command) {
            if (string.IsNullOrEmpty(command)) return "";
            var c = Environment.ExpandEnvironmentVariables(command.Trim());
            string exe;
            if (c.StartsWith("\"")) {
                int end = c.IndexOf('"', 1);
                exe = end > 1 ? c.Substring(1, end - 1) : c.Trim('"');
            } else {
                int dot = c.IndexOf(".exe", StringComparison.OrdinalIgnoreCase);
                exe = dot > 0 ? c.Substring(0, dot + 4) : c.Split(' ')[0];
            }
            if (exe.StartsWith(@"\??\")) exe = exe.Substring(4);
            if (exe.StartsWith(@"\SystemRoot\", StringComparison.OrdinalIgnoreCase))
                exe = Environment.GetFolderPath(Environment.SpecialFolder.Windows) + exe.Substring(11);
            if (exe.StartsWith(@"system32\", StringComparison.OrdinalIgnoreCase))
                exe = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), exe);
            return exe;
        }

        // Nome do app: descrição do .exe ("Steam"); sem descrição, o nome do registro
        static string FriendlyName(string exe, string fallback) {
            var name = Names.FromExe(exe);
            return string.IsNullOrEmpty(name) ? fallback : name;
        }

        /// <summary>O próprio notch (atalho Notch.lnk ou comando do notch2.ps1).</summary>
        public static bool IsNotch(string name, string command) {
            var n = (name ?? "").ToLowerInvariant();
            var c = (command ?? "").ToLowerInvariant();
            return n == "notch" || n.StartsWith("notch.") || c.Contains("notch2") || c.Contains("gustavo-notch");
        }

        /// <summary>
        /// Liga/desliga um item editável (como o Gerenciador de Tarefas). false se o item não existe, é só leitura ou é o notch.
        /// </summary>
        public static bool SetEnabled(string id, bool on) {
            if (string.IsNullOrEmpty(id)) return false;
            var parts = id.Split('|');
            var hkcu = Registry.CurrentUser;
            if ((parts[0] == "run" || parts[0] == "folder") && parts.Length == 2) {
                var name = parts[1];
                if (parts[0] == "run") {
                    using (var run = hkcu.OpenSubKey(U(RUN))) {
                        if (run == null || run.GetValue(name) == null) return false;
                        if (IsNotch(name, Convert.ToString(run.GetValue(name)))) return false;
                    }
                } else {
                    var folder = UserFolder ?? Environment.GetFolderPath(Environment.SpecialFolder.Startup);
                    if (name.IndexOfAny(new[] { '\\', '/' }) >= 0 || !File.Exists(System.IO.Path.Combine(folder, name))) return false;
                    if (IsNotch(name, "")) return false;
                }
                var value = new byte[12];
                if (on) value[0] = 2;
                else {
                    value[0] = 3;
                    Buffer.BlockCopy(BitConverter.GetBytes(DateTime.UtcNow.ToFileTimeUtc()), 0, value, 4, 8);
                }
                using (var approved = hkcu.CreateSubKey(U(APPROVED + (parts[0] == "run" ? "Run" : "StartupFolder")))) {
                    approved.SetValue(name, value, RegistryValueKind.Binary);
                }
                return true;
            }
            if (parts[0] == "store" && parts.Length == 3) {
                using (var task = hkcu.OpenSubKey(U(STORE) + "\\" + parts[1] + "\\" + parts[2], true)) {
                    if (task == null) return false;
                    var state = task.GetValue("State");
                    if (!(state is int) || (int)state > 2) return false;   // por política: não mexe
                    task.SetValue("State", on ? 2 : 1, RegistryValueKind.DWord);
                    if (!on) task.SetValue("LastDisabledTime", (long)(DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalSeconds, RegistryValueKind.QWord);
                }
                return true;
            }
            return false;
        }
    }

    public static class Names {
        static readonly Dictionary<string, string> cache = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        /// <summary>Descrição do .exe ("Opera GX Internet Browser" vira "Opera GX"); "" se não deu.</summary>
        public static string FromExe(string exe) {
            if (string.IsNullOrEmpty(exe)) return "";
            lock (cache) {
                string name;
                if (cache.TryGetValue(exe, out name)) return name;
                name = "";
                try { if (File.Exists(exe)) name = FileVersionInfo.GetVersionInfo(exe).FileDescription ?? ""; } catch { }
                name = name.Trim();
                if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) name = name.Substring(0, name.Length - 4);
                if (name.EndsWith(" Internet Browser")) name = name.Substring(0, name.Length - 17);
                else if (name.EndsWith(" Host")) name = name.Substring(0, name.Length - 5);
                cache[exe] = name.Trim();
                return cache[exe];
            }
        }
    }

    public class RunningApp {
        public string Key;        // caminho do .exe em minúsculas
        public string Name;
        public string Path;
        public int[] Pids;
        public double RamMb;      // memória privada (como a coluna Memória do Gerenciador de Tarefas)
        public double Cpu;        // % do processador inteiro
        public bool HasWindow;    // tem janela no Alt+Tab
    }

    public static class Running {
        [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int infoClass, IntPtr buffer, int length, out int returnLength);
        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder path, ref int size);
        [DllImport("kernel32.dll")] static extern bool ProcessIdToSessionId(int pid, out int session);
        delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint cmd);
        [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
        [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr hwnd);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);
        [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out int value, int size);

        // Componentes do Windows fora da pasta do Windows (widgets, Iniciar, Defender, teclado virtual): escondidos
        static readonly string[] SYSTEM_PARTS = {
            @"\windowsapps\microsoftwindows.", @"\windowsapps\microsoft.windows", @"\windowsapps\microsoft.widgetsplatformruntime",
            @"\windowsapps\microsoft.startexperiencesapp", @"\common files\microsoft shared\", @"\microsoft\windows defender\"
        };

        static bool IsSystemPath(string lower) {
            foreach (var part in SYSTEM_PARTS) if (lower.Contains(part)) return true;
            return false;
        }

        struct Sample { public int Pid; public int Session; public long Cpu; public long Private; public long Created; }

        // Caminho do .exe por processo (pid + hora de início), lido uma vez
        static readonly Dictionary<string, string> paths = new Dictionary<string, string>();

        // Todos os processos de uma vez (SYSTEM_PROCESS_INFORMATION, x64): tempo de CPU (UserTime + KernelTime,
        // o mesmo do TotalProcessorTime), memória privada e sessão, sem abrir cada processo
        static List<Sample> Snapshot() {
            int size = 1 << 20;
            for (int attempt = 0; attempt < 5; attempt++) {
                IntPtr buffer = Marshal.AllocHGlobal(size);
                try {
                    int needed;
                    int status = NtQuerySystemInformation(5, buffer, size, out needed);   // 5 = SystemProcessInformation
                    if (status == unchecked((int)0xC0000004)) { size = Math.Max(size * 2, needed + 65536); continue; }   // buffer pequeno
                    if (status != 0) throw new InvalidOperationException("NtQuerySystemInformation 0x" + status.ToString("X"));
                    var list = new List<Sample>();
                    int offset = 0;
                    while (true) {
                        IntPtr p = new IntPtr(buffer.ToInt64() + offset);
                        list.Add(new Sample {
                            Private = Marshal.ReadInt64(p, 8),
                            Created = Marshal.ReadInt64(p, 32),
                            Cpu     = Marshal.ReadInt64(p, 40) + Marshal.ReadInt64(p, 48),
                            Pid     = (int)Marshal.ReadInt64(p, 80),
                            Session = Marshal.ReadInt32(p, 100)
                        });
                        int next = Marshal.ReadInt32(p, 0);
                        if (next == 0) break;
                        offset += next;
                    }
                    return list;
                } finally { Marshal.FreeHGlobal(buffer); }
            }
            return new List<Sample>();
        }

        static string ProcessPath(int pid) {
            IntPtr h = OpenProcess(0x1000, false, pid);   // 0x1000 = PROCESS_QUERY_LIMITED_INFORMATION
            if (h == IntPtr.Zero) return "";
            try {
                var sb = new StringBuilder(1024);
                int size = sb.Capacity;
                return QueryFullProcessImageName(h, 0, sb, ref size) ? sb.ToString() : "";
            } finally { CloseHandle(h); }
        }

        // Processos com janela no Alt+Tab (visível, sem dono, não escondida, com título)
        static HashSet<int> WindowPids() {
            var set = new HashSet<int>();
            EnumWindows(delegate (IntPtr h, IntPtr l) {
                if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
                int ex = GetWindowLong(h, -20);
                if ((ex & 0x80) != 0 && (ex & 0x40000) == 0) return true;   // TOOLWINDOW sem APPWINDOW
                int cloaked;
                if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
                if (GetWindowTextLength(h) == 0) return true;
                int pid;
                GetWindowThreadProcessId(h, out pid);
                set.Add(pid);
                return true;
            }, IntPtr.Zero);
            return set;
        }

        public static Task<List<RunningApp>> SampleAsync(int sampleMs, int[] skipPids) {
            return Task.Run(() => Sample2(sampleMs, skipPids));
        }

        /// <summary>
        /// Apps da sessão do usuário agrupados por .exe, sem os do Windows (pasta do Windows) e sem skipPids.
        /// CPU = diferença entre duas amostras separadas por sampleMs.
        /// </summary>
        public static List<RunningApp> Sample2(int sampleMs, int[] skipPids) {
            int session;
            if (!ProcessIdToSessionId(Process.GetCurrentProcess().Id, out session)) session = -1;
            var skip = new HashSet<int>(skipPids ?? new int[0]);
            var windows = Environment.GetFolderPath(Environment.SpecialFolder.Windows).TrimEnd('\\') + "\\";

            var first = new Dictionary<int, Sample>();
            foreach (var s in Snapshot()) first[s.Pid] = s;
            var clock = Stopwatch.StartNew();
            Thread.Sleep(Math.Max(100, sampleMs));
            var second = Snapshot();
            double elapsed = clock.Elapsed.TotalMilliseconds * 10000.0 * Environment.ProcessorCount;   // em unidades de 100 ns
            var withWindow = WindowPids();

            var groups = new Dictionary<string, RunningApp>();
            var pids = new Dictionary<string, List<int>>();
            var alive = new HashSet<string>();
            foreach (var s in second) {
                if (s.Pid <= 4 || s.Session != session || skip.Contains(s.Pid)) continue;
                string tag = s.Pid + ":" + s.Created;
                alive.Add(tag);
                string path;
                lock (paths) {
                    if (!paths.TryGetValue(tag, out path)) { path = ProcessPath(s.Pid); paths[tag] = path; }
                }
                if (string.IsNullOrEmpty(path) || path.StartsWith(windows, StringComparison.OrdinalIgnoreCase)) continue;
                Sample before;
                long cpu = first.TryGetValue(s.Pid, out before) && before.Created == s.Created ? Math.Max(0, s.Cpu - before.Cpu) : 0;
                var key = path.ToLowerInvariant();
                if (IsSystemPath(key)) continue;
                RunningApp app;
                if (!groups.TryGetValue(key, out app)) {
                    var name = Names.FromExe(path);
                    if (string.IsNullOrEmpty(name)) name = System.IO.Path.GetFileNameWithoutExtension(path);
                    app = new RunningApp { Key = key, Name = name, Path = path };
                    groups[key] = app;
                    pids[key] = new List<int>();
                }
                pids[key].Add(s.Pid);
                app.RamMb += s.Private / 1048576.0;
                app.Cpu += elapsed > 0 ? cpu * 100.0 / elapsed : 0;
                if (withWindow.Contains(s.Pid)) app.HasWindow = true;
            }
            lock (paths) {   // esquece processos que já fecharam
                var gone = new List<string>();
                foreach (var tag in paths.Keys) if (!alive.Contains(tag)) gone.Add(tag);
                foreach (var tag in gone) paths.Remove(tag);
            }
            var list = new List<RunningApp>(groups.Values);
            foreach (var app in list) {
                app.Pids = pids[app.Key].ToArray();
                app.RamMb = Math.Round(app.RamMb, 1);
                app.Cpu = Math.Round(Math.Min(100, app.Cpu), 1);
            }
            list.Sort((a, b) => b.RamMb.CompareTo(a.RamMb));
            return list;
        }
    }
}
