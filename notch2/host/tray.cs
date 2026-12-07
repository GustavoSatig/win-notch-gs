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
    }

    public class ProcInfo {
        public int[] Pids;        // processos do mesmo .exe, na sessão do usuário
        public long MainWindow;   // primeira janela do Alt+Tab de um deles (0 = nenhuma)
    }

    /// <summary>Resultado de uma leitura: ícones do registro e processos rodando</summary>
    public class TrayData {
        public List<TrayEntry> Entries;
        public Dictionary<string, ProcInfo> Procs;   // .exe em minúsculas -> processos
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

        /// <summary>Lê os ícones da bandeja. Só leitura; sem a chave, lista vazia.</summary>
        public static List<TrayEntry> Read() {
            var list = new List<TrayEntry>();
            try {
                using (var root = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(KEY)) {
                    if (root == null) return list;
                    foreach (var name in root.GetSubKeyNames()) {
                        try {
                            using (var k = root.OpenSubKey(name)) {
                                if (k == null) continue;
                                var promoted = k.GetValue("IsPromoted");
                                var snapshot = k.GetValue("IconSnapshot") as byte[];
                                list.Add(new TrayEntry {
                                    Id = name,
                                    Exe = ResolveExe(Convert.ToString(k.GetValue("ExecutablePath"))),
                                    Tooltip = (Convert.ToString(k.GetValue("InitialTooltip")) ?? "").Trim(),
                                    Snapshot = snapshot != null && snapshot.Length > 0 ? snapshot : null,
                                    Promoted = promoted is int && (int)promoted == 1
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
        static Dictionary<int, long> MainWindows() {
            var map = new Dictionary<int, long>();
            EnumWindows(delegate (IntPtr h, IntPtr l) {
                if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
                int ex = GetWindowLong(h, -20);
                if ((ex & 0x80) != 0 && (ex & 0x40000) == 0) return true;   // TOOLWINDOW sem APPWINDOW
                int cloaked;
                if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
                if (GetWindowTextLength(h) == 0) return true;
                int pid;
                GetWindowThreadProcessId(h, out pid);
                if (!map.ContainsKey(pid)) map[pid] = h.ToInt64();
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
                    int session;
                    if (mySession >= 0 && ProcessIdToSessionId(pid, out session) && session != mySession) continue;
                    var path = ProcessPath(pid);
                    if (path.Length == 0) continue;
                    var key = path.ToLowerInvariant();
                    List<int> pids;
                    if (!groups.TryGetValue(key, out pids)) { pids = new List<int>(); groups[key] = pids; }
                    pids.Add(pid);
                } catch { } finally { p.Dispose(); }
            }
            var windows = MainWindows();
            var result = new Dictionary<string, ProcInfo>();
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

        /// <summary>Lê o registro e os processos numa thread de fundo (a interface não trava).</summary>
        public static Task<TrayData> ReadAsync() {
            return Task.Run(() => new TrayData { Entries = Registry.Read(), Procs = Snapshot() });
        }
    }
}
