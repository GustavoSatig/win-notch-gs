// Apps abertos para o celular (remote-apps.ps1): processos da sessão do usuário lidos de uma vez, sem abrir handle em quase nada,
// e a contagem de janelas por processo. Compila no Add-Type do PowerShell 5.1 (C# 5). Não depende de outro arquivo do host.
// Regra do anti-cheat: se algum processo da lista de trava estiver rodando, a leitura devolve vazio e blocked = true ANTES de qualquer
// OpenProcess; processos de anti-cheat e jogo (skipPatterns) nunca recebem handle. Nenhum título de janela é lido (só o tamanho).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace Notch2.RunningApps {
    /// <summary>Um processo da sessão do usuário</summary>
    public class ProcRow {
        public int Pid;
        public int ParentPid;      // processo que o criou (pode já ter saído ou o pid ter sido reaproveitado: conferir Created)
        public long Created;       // hora de início (FILETIME): um pai só vale se for mais velho que o filho
        public string Name;        // nome do arquivo sem ".exe" ("Steam", "msedgewebview2")
        public string Path;        // caminho do .exe ("" se não deu para ler ou se o nome está na lista de não abrir)
        public long PrivateBytes;  // memória privada (a coluna Memória do Gerenciador de Tarefas)
        public int Windows;        // janelas do Alt+Tab deste processo (0 = nenhuma)
    }

    public static class Snapshot {
        [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int infoClass, IntPtr buffer, int length, out int returnLength);
        [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll", SetLastError = true)] static extern bool TerminateProcess(IntPtr process, uint exitCode);
        [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr process, out uint code);
        [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr process, out long creation, out long exit, out long kernel, out long user);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder path, ref int size);
        [DllImport("kernel32.dll")] static extern bool ProcessIdToSessionId(int pid, out int session);
        [DllImport("kernel32.dll")] static extern int GetCurrentProcessId();
        delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc callback, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint cmd);
        [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
        [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr hwnd);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder text, int max);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);
        [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out int value, int size);

        // Uma linha de SYSTEM_PROCESS_INFORMATION (x64) ainda sem caminho nem janelas
        struct Raw { public int Pid; public int Parent; public long Created; public string Name; public long Private; public int Session; }

        // Janelas de sistema que nunca contam
        static readonly HashSet<string> SKIP_CLASSES = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
            "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "Windows.UI.Core.CoreWindow"
        };

        // Caminho do .exe por processo (pid + hora de início), lido uma vez; some quando o processo some
        static readonly Dictionary<string, string> paths = new Dictionary<string, string>();

        // "pid:hora de início" dos processos de anti-cheat e jogo da última leitura (skipPatterns): TerminateChecked nunca abre handle neles
        static HashSet<string> untouchable = new HashSet<string>();

        // Todos os processos de uma vez (SYSTEM_PROCESS_INFORMATION, x64), sem abrir nenhum.
        // Deslocamentos: WorkingSetPrivateSize 8, CreateTime 32, ImageName (tamanho em 56, ponteiro em 64), UniqueProcessId 80,
        // InheritedFromUniqueProcessId 88, SessionId 100
        static List<Raw> Query() {
            if (IntPtr.Size != 8) throw new NotSupportedException("só x64");
            int size = 1 << 20;
            for (int attempt = 0; attempt < 5; attempt++) {
                IntPtr buffer = Marshal.AllocHGlobal(size);
                try {
                    int needed;
                    int status = NtQuerySystemInformation(5, buffer, size, out needed);   // 5 = SystemProcessInformation
                    if (status == unchecked((int)0xC0000004)) { size = Math.Max(size * 2, needed + 65536); continue; }   // buffer pequeno
                    if (status != 0) throw new InvalidOperationException("NtQuerySystemInformation 0x" + status.ToString("X"));
                    var list = new List<Raw>();
                    long start = buffer.ToInt64();
                    int offset = 0;
                    while (true) {
                        IntPtr p = new IntPtr(start + offset);
                        var raw = new Raw {
                            Private = Marshal.ReadInt64(p, 8),
                            Created = Marshal.ReadInt64(p, 32),
                            Pid     = (int)Marshal.ReadInt64(p, 80),
                            Parent  = (int)Marshal.ReadInt64(p, 88),
                            Session = Marshal.ReadInt32(p, 100),
                            Name    = ""
                        };
                        int len = (int)(ushort)Marshal.ReadInt16(p, 56);       // UNICODE_STRING.Length (bytes)
                        IntPtr text = Marshal.ReadIntPtr(p, 64);               // UNICODE_STRING.Buffer (aponta para dentro do mesmo buffer)
                        long at = text.ToInt64();
                        if (len > 0 && text != IntPtr.Zero && at >= start && at + len <= start + size) raw.Name = Marshal.PtrToStringUni(text, len / 2);
                        if (raw.Name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) raw.Name = raw.Name.Substring(0, raw.Name.Length - 4);
                        list.Add(raw);
                        int next = Marshal.ReadInt32(p, 0);
                        if (next <= 0) break;
                        offset += next;
                        if (offset >= size) break;
                    }
                    return list;
                } finally { Marshal.FreeHGlobal(buffer); }
            }
            return new List<Raw>();
        }

        // Nome casa com algum padrão? Só o "*" vale como curinga; sem diferenciar maiúsculas
        public static bool Like(string name, string[] patterns) {
            if (patterns == null || name == null) return false;
            foreach (var pattern in patterns) if (WildMatch(name.ToLowerInvariant(), (pattern ?? "").ToLowerInvariant())) return true;
            return false;
        }

        static bool WildMatch(string text, string pattern) {
            int t = 0, p = 0, star = -1, mark = 0;
            while (t < text.Length) {
                if (p < pattern.Length && pattern[p] == '*') { star = p++; mark = t; }
                else if (p < pattern.Length && pattern[p] == text[t]) { t++; p++; }
                else if (star >= 0) { p = star + 1; t = ++mark; }
                else return false;
            }
            while (p < pattern.Length && pattern[p] == '*') p++;
            return p == pattern.Length;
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

        // Processo da CoreWindow dentro de uma janela do ApplicationFrameHost (o app da Store de verdade); 0 se não achou
        static int CoreWindowPid(IntPtr frame) {
            int found = 0;
            EnumChildWindows(frame, delegate (IntPtr child, IntPtr l) {
                var cls = new StringBuilder(64);
                GetClassName(child, cls, 64);
                if (!string.Equals(cls.ToString(), "Windows.UI.Core.CoreWindow", StringComparison.Ordinal)) return true;
                int pid;
                GetWindowThreadProcessId(child, out pid);
                found = pid;
                return false;
            }, IntPtr.Zero);
            return found;
        }

        // Janelas do Alt+Tab por processo: visível, sem dona, fora de TOOLWINDOW e NOACTIVATE, não escondida (a de outra área de trabalho
        // virtual conta) e com título; do título só se lê o TAMANHO. Janela do ApplicationFrameHost conta para o app da Store dentro dela
        static Dictionary<int, int> CountWindows() {
            var counts = new Dictionary<int, int>();
            EnumWindows(delegate (IntPtr h, IntPtr l) {
                if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
                int ex = GetWindowLong(h, -20);
                if ((ex & 0x80) != 0 && (ex & 0x40000) == 0) return true;         // TOOLWINDOW sem APPWINDOW
                if ((ex & 0x08000000) != 0 && (ex & 0x40000) == 0) return true;   // NOACTIVATE
                int cloaked;
                if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && (cloaked & ~2) != 0) return true;   // 2 = em outra área de trabalho virtual: vale
                if (GetWindowTextLength(h) == 0) return true;
                var cls = new StringBuilder(256);
                GetClassName(h, cls, 256);
                var cn = cls.ToString();
                if (SKIP_CLASSES.Contains(cn)) return true;
                int pid;
                GetWindowThreadProcessId(h, out pid);
                if (string.Equals(cn, "ApplicationFrameWindow", StringComparison.OrdinalIgnoreCase)) {
                    int inner = CoreWindowPid(h);
                    if (inner != 0) pid = inner;
                }
                int n;
                counts[pid] = counts.TryGetValue(pid, out n) ? n + 1 : 1;
                return true;
            }, IntPtr.Zero);
            return counts;
        }

        /// <summary>
        /// Processos da sessão do usuário, uma chamada só ao sistema e sem handle. blockNames (nomes sem .exe, "*" vale): se algum processo
        /// de QUALQUER sessão tiver um desses nomes, devolve vazio e blocked = true sem abrir nada. skipPatterns: nomes que nunca recebem
        /// handle (Path fica ""). O caminho dos demais vem de QueryFullProcessImageName (guardado por pid + hora de início).
        /// </summary>
        public static List<ProcRow> Read(string[] blockNames, string[] skipPatterns, out bool blocked) {
            blocked = false;
            var all = Query();
            foreach (var r in all) {
                if (r.Pid > 4 && r.Name.Length > 0 && Like(r.Name, blockNames)) { blocked = true; return new List<ProcRow>(); }
            }
            int session;
            if (!ProcessIdToSessionId(GetCurrentProcessId(), out session)) session = -1;
            var windows = CountWindows();
            var rows = new List<ProcRow>();
            var alive = new HashSet<string>();
            var skipped = new HashSet<string>();
            foreach (var r in all) {
                if (r.Pid <= 4 || r.Session != session) continue;
                string tag = r.Pid + ":" + r.Created;
                alive.Add(tag);
                string path = "";
                if (!Like(r.Name, skipPatterns)) {
                    lock (paths) {
                        if (!paths.TryGetValue(tag, out path)) { path = ProcessPath(r.Pid); paths[tag] = path; }
                    }
                } else skipped.Add(tag);
                int n;
                rows.Add(new ProcRow {
                    Pid = r.Pid, ParentPid = r.Parent, Created = r.Created, Name = r.Name, Path = path ?? "",
                    PrivateBytes = r.Private, Windows = windows.TryGetValue(r.Pid, out n) ? n : 0
                });
            }
            lock (paths) {   // esquece processos que já fecharam
                var gone = new List<string>();
                foreach (var tag in paths.Keys) if (!alive.Contains(tag)) gone.Add(tag);
                foreach (var tag in gone) paths.Remove(tag);
            }
            lock (untouchable) { untouchable = skipped; }
            return rows;
        }

        static bool StillRunning(IntPtr h) {
            uint code;
            return GetExitCodeProcess(h, out code) && code == 259;   // 259 = STILL_ACTIVE
        }

        /// <summary>
        /// Encerra UM processo se ele ainda for o mesmo da foto (pid + hora de início): confere GetProcessTimes = created antes do
        /// TerminateProcess, para nunca matar um pid reaproveitado. Devolve 0 = encerrado, 5 = negado (sem permissão, anti-cheat/jogo,
        /// o próprio notch), 1 = sumiu ou já é outro processo. Processo da lista de não abrir (skipPatterns da última leitura) nem recebe handle.
        /// </summary>
        public static int TerminateChecked(int pid, long created) {
            if (pid <= 4 || pid == GetCurrentProcessId()) return 5;
            lock (untouchable) { if (untouchable.Contains(pid + ":" + created)) return 5; }
            IntPtr h = OpenProcess(0x0001 | 0x1000, false, pid);   // PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION
            if (h == IntPtr.Zero) return Marshal.GetLastWin32Error() == 5 ? 5 : 1;
            try {
                long c, e, k, u;
                if (!GetProcessTimes(h, out c, out e, out k, out u) || c != created) return 1;   // outro processo no mesmo pid
                if (!StillRunning(h)) return 1;                                                  // já saiu (alguém ainda segura o handle, então a foto o lista)
                if (TerminateProcess(h, 1)) return 0;
                int err = Marshal.GetLastWin32Error();
                return (err == 5 && StillRunning(h)) ? 5 : 1;   // o Windows também devolve "acesso negado" para quem acabou de sair
            } finally { CloseHandle(h); }
        }

        const long TRAY_TTL_MS = 30000;
        static readonly object trayLock = new object();
        static string[] trayCache;
        static long trayAt;

        /// <summary>
        /// ExecutablePath de cada ícone de HKCU\Control Panel\NotifyIconSettings (variáveis de ambiente expandidas; o "{GUID}\..." fica
        /// para quem chama resolver). Só o caminho: as fotos dos ícones não são lidas. Guardado por 30 s.
        /// </summary>
        public static string[] TrayExes() {
            lock (trayLock) {
                long now = Environment.TickCount;
                if (trayCache != null && unchecked(now - trayAt) >= 0 && unchecked(now - trayAt) < TRAY_TTL_MS) return trayCache;
                var list = new List<string>();
                try {
                    using (var root = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Control Panel\NotifyIconSettings")) {
                        if (root != null) {
                            foreach (var name in root.GetSubKeyNames()) {
                                try {
                                    using (var k = root.OpenSubKey(name)) {
                                        if (k == null) continue;
                                        var exe = Convert.ToString(k.GetValue("ExecutablePath"));
                                        if (!string.IsNullOrEmpty(exe)) list.Add(Environment.ExpandEnvironmentVariables(exe.Trim()));
                                    }
                                } catch { }
                            }
                        }
                    }
                } catch { }
                trayCache = list.ToArray();
                trayAt = now;
                return trayCache;
            }
        }
    }
}
