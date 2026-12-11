// Bandeja do Windows no notch: ícones da área de notificação (só leitura do registro) e processos rodando.
// Compila no Add-Type do PowerShell 5.1 (C# 5). Não depende de outro arquivo do host.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;

namespace Notch2.Tray {
    /// <summary>Um ícone registrado pelo Windows para a bandeja (HKCU\Control Panel\NotifyIconSettings\&lt;id&gt;)</summary>
    public class TrayEntry {
        public string Id;         // nome da subchave
        public string Exe;        // caminho do .exe já resolvido ("" se não deu)
        public string Tooltip;    // InitialTooltip ("" se não tem)
        public byte[] Snapshot;   // IconSnapshot (PNG); null se não tem
        public bool Promoted;     // IsPromoted: aparece na barra, fora do "^"
        public long Uid = -1;     // UID do ícone (-1 se o registro não tem): casa com o ícone ao vivo da espiã quando o app tem vários
        public string IconGuid = "";   // IconGuid em minúsculas, sem chaves ("" se não tem)
    }

    public class ProcInfo {
        public int[] Pids;        // processos do mesmo .exe, na sessão do usuário
        public long MainWindow;   // primeira janela do Alt+Tab de um deles (0 = nenhuma)
    }

    /// <summary>Resultado de uma leitura: ícones do registro e processos rodando</summary>
    public class TrayData {
        public List<TrayEntry> Entries;
        public Dictionary<string, ProcInfo> Procs;   // .exe em minúsculas -> processos
        public string Sig;                           // leitura leve: assinatura do que foi lido (a lista é a mesma se a assinatura é a mesma)
        public bool Blocked;                         // leitura leve: havia um processo da lista de bloqueio (anti-cheat) e nada foi consultado
    }

    public static class Registry {
        const string KEY = @"Control Panel\NotifyIconSettings";

        [DllImport("shell32.dll")]
        static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid id, uint flags, IntPtr token, out IntPtr path);

        // Pasta conhecida pelo GUID ({6D809377-...} = Program Files, {F38BF404-...} = Windows...); "" se não existe
        static string KnownFolder(Guid id) {
            IntPtr p = IntPtr.Zero;
            try {
                if (SHGetKnownFolderPath(id, 0, IntPtr.Zero, out p) != 0 || p == IntPtr.Zero) return "";
                return Marshal.PtrToStringUni(p);
            } catch { return ""; }
            finally { if (p != IntPtr.Zero) Marshal.FreeCoTaskMem(p); }   // CoTaskMemFree
        }

        /// <summary>"{GUID}\resto\app.exe" vira o caminho completo; caminho comum só é expandido. "" se vazio.</summary>
        public static string ResolveExe(string raw) {
            if (string.IsNullOrEmpty(raw)) return "";
            raw = Environment.ExpandEnvironmentVariables(raw.Trim());
            if (raw.Length > 38 && raw[0] == '{' && raw[37] == '}' && raw[38] == '\\') {
                Guid id;
                if (Guid.TryParse(raw.Substring(0, 38), out id)) {
                    var folder = KnownFolder(id);
                    if (folder.Length > 0) return folder.TrimEnd('\\') + raw.Substring(38);
                }
            }
            return raw;
        }

        // UID do registro: DWORD (int ou uint); -1 se não tem
        static long ReadUid(object value) {
            if (value is int) return (long)(uint)(int)value;
            if (value is uint) return (long)(uint)value;
            return -1;
        }

        // IconGuid do registro ("{AF0ADBF8-...}") -> minúsculas sem chaves; "" se não tem ou não é GUID
        static string ReadGuid(object value) {
            var text = value as string;
            Guid g;
            if (string.IsNullOrEmpty(text) || !Guid.TryParse(text, out g)) return "";
            return g.ToString("D");
        }

        /// <summary>Lê os ícones da bandeja. Só leitura; sem a chave, lista vazia.</summary>
        public static List<TrayEntry> Read() { return Read(false); }

        /// <summary>Igual ao Read; com promotedOnly, os ícones não promovidos nem têm a foto lida.</summary>
        public static List<TrayEntry> Read(bool promotedOnly) {
            var list = new List<TrayEntry>();
            try {
                using (var root = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(KEY)) {
                    if (root == null) return list;
                    foreach (var name in root.GetSubKeyNames()) {
                        try {
                            using (var k = root.OpenSubKey(name)) {
                                if (k == null) continue;
                                var promoted = k.GetValue("IsPromoted");
                                if (promotedOnly && !(promoted is int && (int)promoted == 1)) continue;
                                var snapshot = k.GetValue("IconSnapshot") as byte[];
                                list.Add(new TrayEntry {
                                    Id = name,
                                    Exe = ResolveExe(Convert.ToString(k.GetValue("ExecutablePath"))),
                                    Tooltip = (Convert.ToString(k.GetValue("InitialTooltip")) ?? "").Trim(),
                                    Snapshot = snapshot != null && snapshot.Length > 0 ? snapshot : null,
                                    Promoted = promoted is int && (int)promoted == 1,
                                    Uid = ReadUid(k.GetValue("UID")),
                                    IconGuid = ReadGuid(k.GetValue("IconGuid"))
                                });
                            }
                        } catch { }
                    }
                }
            } catch { }
            return list;
        }
    }

    public static class Procs {
        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder path, ref int size);
        [DllImport("kernel32.dll")] static extern int GetCurrentProcessId();
        [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr process, out int code);
        [DllImport("kernel32.dll")] static extern bool ProcessIdToSessionId(int pid, out int session);
        delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint cmd);
        [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
        [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr hwnd);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);
        [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out int value, int size);

        static string ProcessPath(int pid) {
            IntPtr h = OpenProcess(0x1000, false, pid);   // 0x1000 = PROCESS_QUERY_LIMITED_INFORMATION
            if (h == IntPtr.Zero) return "";
            try {
                var sb = new StringBuilder(1024);
                int size = sb.Capacity;
                return QueryFullProcessImageName(h, 0, sb, ref size) ? sb.ToString() : "";
            } finally { CloseHandle(h); }
        }

        // Primeira janela do Alt+Tab de cada processo (a de cima na ordem Z): visível, sem dono, fora de TOOLWINDOW, não escondida, com título
        static Dictionary<int, long> MainWindows(HashSet<int> onlyPids) {
            var map = new Dictionary<int, long>();
            EnumWindows(delegate (IntPtr h, IntPtr l) {
                int owner;
                GetWindowThreadProcessId(h, out owner);
                if (onlyPids != null && !onlyPids.Contains(owner)) return true;   // janela de processo que não interessa: sem mais consultas
                if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
                int ex = GetWindowLong(h, -20);
                if ((ex & 0x80) != 0 && (ex & 0x40000) == 0) return true;   // TOOLWINDOW sem APPWINDOW
                int cloaked;
                if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
                if (GetWindowTextLength(h) == 0) return true;
                if (!map.ContainsKey(owner)) map[owner] = h.ToInt64();
                return true;
            }, IntPtr.Zero);
            return map;
        }

        /// <summary>Processos da sessão do usuário agrupados pelo .exe (minúsculas), com a janela principal de cada grupo.</summary>
        public static Dictionary<string, ProcInfo> Snapshot() {
            var groups = new Dictionary<string, List<int>>();
            int mySession;
            if (!ProcessIdToSessionId(System.Diagnostics.Process.GetCurrentProcess().Id, out mySession)) mySession = -1;
            foreach (var p in System.Diagnostics.Process.GetProcesses()) {
                try {
                    int pid = p.Id;
                    if (pid <= 4) continue;
                    AddProcess(groups, pid, mySession);
                } catch { } finally { p.Dispose(); }
            }
            return Group(groups);
        }

        // Soma o processo ao grupo do .exe dele (só da sessão do usuário; sem caminho legível, fica de fora)
        static void AddProcess(Dictionary<string, List<int>> groups, int pid, int mySession) {
            int session;
            if (mySession >= 0 && ProcessIdToSessionId(pid, out session) && session != mySession) return;
            var path = ProcessPath(pid);
            if (path.Length == 0) return;
            var key = path.ToLowerInvariant();
            List<int> pids;
            if (!groups.TryGetValue(key, out pids)) { pids = new List<int>(); groups[key] = pids; }
            pids.Add(pid);
        }

        // Grupos de processos -> .exe com a janela principal de cada um
        static Dictionary<string, ProcInfo> Group(Dictionary<string, List<int>> groups) {
            var result = new Dictionary<string, ProcInfo>();
            if (groups.Count == 0) return result;
            var wanted = new HashSet<int>();
            foreach (var kv in groups) foreach (var pid in kv.Value) wanted.Add(pid);
            var windows = MainWindows(wanted);
            foreach (var kv in groups) {
                long main = 0;
                foreach (var pid in kv.Value) {
                    long w;
                    if (windows.TryGetValue(pid, out w)) { main = w; break; }
                }
                result[kv.Key] = new ProcInfo { Pids = kv.Value.ToArray(), MainWindow = main };
            }
            return result;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct ProcessEntry {
            public uint Size; public uint Usage; public uint ProcessId; public IntPtr DefaultHeap; public uint ModuleId;
            public uint Threads; public uint ParentId; public int PriorityBase; public uint Flags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string ExeFile;
        }
        [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "Process32FirstW")] static extern bool Process32First(IntPtr snap, ref ProcessEntry entry);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "Process32NextW")] static extern bool Process32Next(IntPtr snap, ref ProcessEntry entry);

        /// <summary>Igual ao Snapshot, mas só dos processos cujo nome de arquivo (minúsculas, com .exe) foi pedido.
        /// Lista os processos pelo Toolhelp (leve); o caminho só é consultado nos que têm o nome pedido, nenhum handle é aberto nos outros.
        /// Se algum processo da lista de bloqueio (nomes de arquivo em minúsculas) estiver rodando, devolve vazio e blocked = true, sem abrir handle algum.</summary>
        public static Dictionary<string, ProcInfo> SnapshotNamed(HashSet<string> fileNames, HashSet<string> blockNames, out bool blocked) {
            return Group(NamedGroups(fileNames, blockNames, out blocked));
        }

        const long KNOWN_TTL_MS = 30000;   // a lista de processos é refeita por inteiro a cada 30 s; entre uma e outra só se confere os pids já conhecidos
        static readonly object knownLock = new object();
        static Dictionary<string, List<int>> knownGroups;
        static string knownKey;
        static long knownAt;

        /// <summary>Esquece a lista de processos guardada: a próxima leitura leve varre tudo de novo.</summary>
        public static void ForgetKnown() {
            lock (knownLock) { knownGroups = null; knownKey = null; }
        }

        // Pid ainda vivo e ainda do mesmo .exe (caminho completo em minúsculas)?
        static bool StillRunning(int pid, string pathKey) {
            IntPtr h = OpenProcess(0x1000, false, pid);   // 0x1000 = PROCESS_QUERY_LIMITED_INFORMATION
            if (h == IntPtr.Zero) return false;
            try {
                int code;
                if (!GetExitCodeProcess(h, out code) || code != 259) return false;   // 259 = STILL_ACTIVE
                var sb = new StringBuilder(1024);
                int size = sb.Capacity;
                return QueryFullProcessImageName(h, 0, sb, ref size) && string.Equals(sb.ToString(), pathKey, StringComparison.OrdinalIgnoreCase);
            } finally { CloseHandle(h); }
        }

        /// <summary>Leitura leve dos processos: varredura completa (Toolhelp) a cada 30 s ou quando os nomes pedidos mudam;
        /// nas leituras de 5 s entre elas só confere se os pids já conhecidos continuam vivos. Apps abertos nesse meio tempo aparecem na varredura seguinte (até 30 s).
        /// Nunca abre handle em processo que não seja um dos .exe pedidos; a lista de bloqueio vale sempre que há varredura completa.</summary>
        public static Dictionary<string, ProcInfo> SnapshotNamedCached(HashSet<string> fileNames, HashSet<string> blockNames, out bool blocked) {
            blocked = false;
            var names = new List<string>(fileNames);
            names.Sort(StringComparer.Ordinal);
            string key = string.Join("|", names);
            Dictionary<string, List<int>> groups = null;
            lock (knownLock) {
                long now = Environment.TickCount;
                if (knownGroups != null && knownKey == key && unchecked(now - knownAt) >= 0 && unchecked(now - knownAt) < KNOWN_TTL_MS) {
                    groups = new Dictionary<string, List<int>>();
                    foreach (var kv in knownGroups) {
                        var alive = new List<int>();
                        foreach (var pid in kv.Value) if (StillRunning(pid, kv.Key)) alive.Add(pid);
                        if (alive.Count > 0) groups[kv.Key] = alive;
                    }
                    knownGroups = groups;
                }
            }
            if (groups == null) {
                groups = NamedGroups(fileNames, blockNames, out blocked);
                lock (knownLock) {
                    if (blocked) { knownGroups = null; knownKey = null; }
                    else { knownGroups = groups; knownKey = key; knownAt = Environment.TickCount; }
                }
                if (blocked) return new Dictionary<string, ProcInfo>();
            }
            return Group(groups);
        }

        static Dictionary<string, List<int>> NamedGroups(HashSet<string> fileNames, HashSet<string> blockNames, out bool blocked) {
            blocked = false;
            var groups = new Dictionary<string, List<int>>();
            var matches = new List<int>();
            int mySession;
            if (!ProcessIdToSessionId(GetCurrentProcessId(), out mySession)) mySession = -1;
            IntPtr snap = CreateToolhelp32Snapshot(2, 0);   // 2 = TH32CS_SNAPPROCESS
            if (snap == IntPtr.Zero || snap == new IntPtr(-1)) return groups;
            try {
                var entry = new ProcessEntry();
                entry.Size = (uint)Marshal.SizeOf(typeof(ProcessEntry));
                for (bool ok = Process32First(snap, ref entry); ok; ok = Process32Next(snap, ref entry)) {
                    int pid = (int)entry.ProcessId;
                    if (pid <= 4 || entry.ExeFile == null) continue;
                    var file = entry.ExeFile.ToLowerInvariant();
                    if (blockNames != null && blockNames.Contains(file)) { blocked = true; return new Dictionary<string, List<int>>(); }
                    if (fileNames.Contains(file)) matches.Add(pid);
                }
            } finally { CloseHandle(snap); }
            foreach (var pid in matches) { try { AddProcess(groups, pid, mySession); } catch { } }   // só depois de conferir que nada bloqueia
            return groups;
        }

        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);

        /// <summary>Pede para fechar: WM_CLOSE em todas as janelas de topo (também as escondidas) dos processos, como o taskkill sem /F.
        /// Devolve quantas janelas receberam o pedido.</summary>
        public static int PostClose(int[] pids) {
            var wanted = new HashSet<int>(pids ?? new int[0]);
            int sent = 0;
            if (wanted.Count == 0) return 0;
            EnumWindows(delegate (IntPtr h, IntPtr l) {
                int owner;
                GetWindowThreadProcessId(h, out owner);
                if (wanted.Contains(owner) && PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero)) sent++;   // 0x10 = WM_CLOSE
                return true;
            }, IntPtr.Zero);
            return sent;
        }

        /// <summary>Dos pids, os que ainda estão vivos e continuam sendo do mesmo .exe (caminho completo)</summary>
        public static int[] Alive(int[] pids, string exePath) {
            var alive = new List<int>();
            foreach (var pid in pids ?? new int[0]) if (StillRunning(pid, exePath)) alive.Add(pid);
            return alive.ToArray();
        }

        /// <summary>Lê o registro e os processos numa thread de fundo (a interface não trava).</summary>
        public static Task<TrayData> ReadAsync() {
            return Task.Run(() => new TrayData { Entries = Registry.Read(), Procs = Snapshot() });
        }

        /// <summary>Assinatura de uma leitura leve: ícones (id, caminho, dica, foto) e janela principal de cada um. Igual = a lista que a interface já tem continua valendo.</summary>
        public static string Signature(List<TrayEntry> entries, Dictionary<string, ProcInfo> procs) {
            var parts = new List<string>();
            foreach (var e in entries) {
                uint hash = 2166136261;   // FNV-1a da foto
                if (e.Snapshot != null) foreach (var b in e.Snapshot) hash = (hash ^ b) * 16777619;
                ProcInfo p;
                string live = procs.TryGetValue(e.Exe.ToLowerInvariant(), out p) ? "@" + p.MainWindow : "-";
                parts.Add(e.Id + "|" + e.Exe + "|" + e.Tooltip + "|" + hash + "|" + live);
            }
            parts.Sort(StringComparer.Ordinal);
            return string.Join("\n", parts);
        }

        const long PROMOTED_TTL_MS = 30000;   // o registro dos promovidos muda raramente: a leitura leve o relê só a cada 30 s
        static readonly object promotedLock = new object();
        static List<TrayEntry> promotedCache;
        static long promotedAt;

        // Ícones promovidos com .exe fora da pasta do Windows (o Explorer e afins nunca aparecem na lista), do registro ou da última leitura (até 30 s)
        static List<TrayEntry> PromotedCandidates() {
            lock (promotedLock) {
                long now = Environment.TickCount;
                if (promotedCache != null && unchecked(now - promotedAt) >= 0 && unchecked(now - promotedAt) < PROMOTED_TTL_MS) return promotedCache;
                string windowsDir = Environment.GetFolderPath(Environment.SpecialFolder.Windows).TrimEnd('\\') + "\\";
                promotedCache = Registry.Read(true).FindAll(delegate (TrayEntry e) {
                    return !string.IsNullOrEmpty(e.Exe) && e.Exe.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)
                        && !e.Exe.StartsWith(windowsDir, StringComparison.OrdinalIgnoreCase);
                });
                promotedAt = now;
                return promotedCache;
            }
        }

        /// <summary>Leitura leve: só os ícones promovidos (à vista na barra) que têm o .exe rodando, e só os processos deles.
        /// blockExeNames: .exe de anti-cheat; com um deles rodando nada é consultado (Blocked).</summary>
        public static Task<TrayData> ReadPromotedAsync(string[] blockExeNames) {
            return Task.Run(() => {
                var candidates = PromotedCandidates();
                var names = new HashSet<string>();
                foreach (var e in candidates) names.Add(System.IO.Path.GetFileName(e.Exe).ToLowerInvariant());
                var block = new HashSet<string>();
                if (blockExeNames != null) foreach (var b in blockExeNames) block.Add(b.ToLowerInvariant());
                bool blocked = false;
                var procs = names.Count == 0 ? new Dictionary<string, ProcInfo>() : SnapshotNamedCached(names, block, out blocked);
                if (blocked) return new TrayData { Entries = new List<TrayEntry>(), Procs = procs, Blocked = true };
                var running = candidates.FindAll(delegate (TrayEntry e) { return procs.ContainsKey(e.Exe.ToLowerInvariant()); });
                return new TrayData { Entries = running, Procs = procs, Sig = Signature(running, procs) };
            });
        }
    }
}
