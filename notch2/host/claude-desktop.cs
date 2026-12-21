// Perguntas do app Claude Desktop (AskUserQuestion) lidas pela UI Automation, só leitura
// Só o Cowork (VM) do app não roda os hooks do ~/.claude; a aba Code roda e chega como sessão normal (origem "desktop").
// Aqui uma thread de fundo procura, de tempos em tempos, o card da pergunta na janela do app
// (botões com a classe HTML "epitaxy-answer-option", que o Chromium expõe como ClassName)
// e grava um pedido no mesmo formato do hook.js em claude\pedidos\desk-<hash>.json; o notch mostra como pergunta.
// Responder: Answer() clica (Toggle/Invoke) nas opções e no botão de enviar; só é chamado com a opção ligada nos Ajustes.
// Custo: sem janela do Claude = só EnumWindows; com janela = um FindAll de botões (~30 ms medidos) a cada intervalo.
// Intervalo adaptativo: rápido (intervalMs) até 2 min depois de achar um card de pergunta; sem card, o lento (idleIntervalMs, 6 s).
// Com a janela do Claude em primeiro plano e sem pergunta na tela, não lê: pergunta nova que você já está vendo nunca avisa.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Automation;
using System.Windows.Threading;

namespace Notch2 {
    public class DesktopOption {
        public string Label;
        public string Description;
        public AutomationElement Element;
    }

    public class DesktopQuestion {
        public string Id;
        public string Text;
        public bool Multi;
        public List<DesktopOption> Options = new List<DesktopOption>();
        public AutomationElement Submit;
        public IntPtr Window;
    }

    public class ClaudeDesktop : IDisposable {
        // Classes HTML do card de pergunta no app (bundle ion-dist)
        const string OPTION_CLASS = "epitaxy-answer-option";
        const string CARD_CLASS = "epitaxy-question-card";
        // Botão de enviar/avançar do card (o app pode estar em inglês ou português)
        static readonly Regex SUBMIT = new Regex(@"^\s*(submit|send|next|enviar|responder|pr[oó]xim)", RegexOptions.IgnoreCase);
        // Opção "Outro" (texto livre) não vira botão no notch
        static readonly Regex OTHER = new Regex(@"^\s*(other|outr[oa])\b", RegexOptions.IgnoreCase);
        const int REFRESH_MS = 5 * 60 * 1000;   // regrava o pedido (o host apaga pedido parado há 15 min)
        public const int FAST_WINDOW_MS = 2 * 60 * 1000;   // depois de achar um card, mantém o intervalo rápido por este tempo
        public const int DEFAULT_IDLE_MS = 6000;           // intervalo sem card recente

        [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc cb, IntPtr l);
        delegate bool EnumWindowsProc(IntPtr h, IntPtr l);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
        [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr p, int flags, StringBuilder sb, ref int size);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
        [DllImport("kernel32.dll")] static extern IntPtr OpenThread(uint access, bool inherit, uint tid);
        [DllImport("kernel32.dll")] static extern bool QueryThreadCycleTime(IntPtr thread, out ulong cycles);

        readonly string requestsDir, gameFlag;
        readonly int intervalMs, idleIntervalMs;
        uint loopThreadId;
        DateTime lastCard = DateTime.MinValue;   // última vez que o card de pergunta foi visto (UTC)
        readonly Dispatcher dispatcher;
        readonly Action onAnswered;
        readonly Dictionary<uint, bool> claudePids = new Dictionary<uint, bool>();
        readonly ManualResetEvent stop = new ManualResetEvent(false);
        readonly object gate = new object();
        readonly Thread thread;
        DateTime fileWritten = DateTime.MinValue;
        DateTime created = DateTime.MinValue;

        /// <summary>Pergunta na tela agora (null = nenhuma)</summary>
        public DesktopQuestion Current { get; private set; }
        /// <summary>Janela do app (para o foco); zero se o app não está aberto</summary>
        public IntPtr Window { get; private set; }
        /// <summary>Resultado do último Answer: clicado | sem-opcao | sem-botao | velho | erro: ...</summary>
        public string LastAnswer { get; private set; }
        public string LastError { get; private set; }

        /// <summary>Quantas vezes a janela do app foi lida (FindAll de botões); só para testes e medição</summary>
        public int Scans { get; private set; }
        /// <summary>Quantas vezes a leitura foi pulada por a janela estar em primeiro plano sem pergunta; só para testes</summary>
        public int Skips { get; private set; }

        public ClaudeDesktop(string requestsDir, string gameFlag, int intervalMs, Dispatcher dispatcher, Action onAnswered)
            : this(requestsDir, gameFlag, intervalMs, DEFAULT_IDLE_MS, dispatcher, onAnswered) { }

        public ClaudeDesktop(string requestsDir, string gameFlag, int intervalMs, int idleIntervalMs, Dispatcher dispatcher, Action onAnswered) {
            this.requestsDir = requestsDir; this.gameFlag = gameFlag; this.intervalMs = intervalMs;
            this.idleIntervalMs = Math.Max(intervalMs, idleIntervalMs);
            this.dispatcher = dispatcher; this.onAnswered = onAnswered;
            thread = new Thread(Loop);
            thread.IsBackground = true;
            thread.SetApartmentState(ApartmentState.MTA);   // cliente UIA fora da thread da janela
            thread.Start();
        }

        void Loop() {
            loopThreadId = GetCurrentThreadId();
            while (!stop.WaitOne(NextWaitMs(lastCard, DateTime.UtcNow, intervalMs, idleIntervalMs))) {
                try { Tick(); } catch (Exception e) { LastError = e.Message; }
            }
        }

        /// <summary>Espera até a próxima leitura: o intervalo rápido por 2 min depois do último card visto, senão o lento</summary>
        public static int NextWaitMs(DateTime lastCard, DateTime now, int fastMs, int idleMs) {
            if (lastCard != DateTime.MinValue && (now - lastCard).TotalMilliseconds < FAST_WINDOW_MS) return fastMs;
            return Math.Max(fastMs, idleMs);
        }

        /// <summary>Pula a leitura quando a janela está em primeiro plano e não há pergunta na tela: pergunta nova que você já vê nunca avisa</summary>
        public static bool ShouldSkipRead(bool foreground, bool hasCurrent) {
            return foreground && !hasCurrent;
        }

        /// <summary>Ciclos de CPU gastos até agora pela thread da leitura (0 se ainda não começou); só para testes e medição</summary>
        public ulong ThreadCycles() {
            uint tid = loopThreadId;
            if (tid == 0) return 0;
            IntPtr h = OpenThread(0x0800, false, tid);   // THREAD_QUERY_LIMITED_INFORMATION
            if (h == IntPtr.Zero) return 0;
            try { ulong c; return QueryThreadCycleTime(h, out c) ? c : 0; } finally { CloseHandle(h); }
        }

        void Tick() {
            // Modo Jogo: não lê nada (o notch também não mostra pedidos)
            if (File.Exists(gameFlag)) { Clear(); return; }
            var windows = FindClaudeWindows();
            Window = windows.Count > 0 ? windows[0] : IntPtr.Zero;
            DesktopQuestion found = null;
            IntPtr fore = GetForegroundWindow();
            bool hasCurrent;
            lock (gate) hasCurrent = Current != null;
            foreach (var h in windows) {
                if (ShouldSkipRead(h == fore, hasCurrent)) { Skips++; continue; }
                Scans++;
                found = ReadQuestion(h);
                if (found != null) break;
            }
            if (found != null) lastCard = DateTime.UtcNow;
            lock (gate) {
                if (found == null) { Clear(); return; }
                Window = found.Window;
                bool same = Current != null && Current.Id == found.Id;
                // Pergunta nova com o app em primeiro plano: você já está vendo, não avisa
                if (!same && GetForegroundWindow() == found.Window) { Clear(); return; }
                if (!same) { RemoveFile(); created = DateTime.UtcNow; }
                Current = found;
                string file = RequestFile(found.Id);
                if (!same || !File.Exists(file) || (DateTime.UtcNow - fileWritten).TotalMilliseconds > REFRESH_MS) WriteRequest(found, file);
            }
        }

        void Clear() {
            lock (gate) { RemoveFile(); Current = null; }
        }

        string RequestFile(string id) { return Path.Combine(requestsDir, id + ".json"); }

        void RemoveFile() {
            if (Current == null) return;
            try { File.Delete(RequestFile(Current.Id)); } catch { }
        }

        // Janelas visíveis do app Claude (Chromium), pelo caminho do exe: pacote da Store ou instalação antiga
        List<IntPtr> FindClaudeWindows() {
            var list = new List<IntPtr>();
            EnumWindows(delegate (IntPtr h, IntPtr l) {
                if (!IsWindowVisible(h) || GetWindowTextLength(h) == 0) return true;
                var cls = new StringBuilder(64);
                GetClassName(h, cls, 64);
                if (cls.ToString() != "Chrome_WidgetWin_1") return true;
                uint pid;
                GetWindowThreadProcessId(h, out pid);
                if (IsClaudeProcess(pid)) list.Add(h);
                return true;
            }, IntPtr.Zero);
            return list;
        }

        // Com cache por processo: só para a thread de fundo
        bool IsClaudeProcess(uint pid) {
            bool known;
            if (claudePids.TryGetValue(pid, out known)) return known;
            if (claudePids.Count > 200) claudePids.Clear();
            bool yes = IsClaudePath(ImagePath(pid));
            claudePids[pid] = yes;
            return yes;
        }

        static string ImagePath(uint pid) {
            string path = "";
            IntPtr p = OpenProcess(0x1000, false, pid);   // PROCESS_QUERY_LIMITED_INFORMATION
            if (p != IntPtr.Zero) {
                var sb = new StringBuilder(1024);
                int size = sb.Capacity;
                if (QueryFullProcessImageName(p, 0, sb, ref size)) path = sb.ToString();
                CloseHandle(p);
            }
            return path;
        }

        // Exe do app Claude: pacote da Store (WindowsApps\Claude_...) ou instalação antiga (AnthropicClaude)
        static bool IsClaudePath(string path) {
            return path.EndsWith("\\claude.exe", StringComparison.OrdinalIgnoreCase) &&
                (path.IndexOf("\\WindowsApps\\Claude_", StringComparison.OrdinalIgnoreCase) >= 0 || path.IndexOf("\\AnthropicClaude\\", StringComparison.OrdinalIgnoreCase) >= 0);
        }

        /// <summary>Janela do app Claude procurada na hora (sem cache nem thread de fundo); zero se não há. Só leitura</summary>
        public static IntPtr FindWindowNow() {
            IntPtr found = IntPtr.Zero;
            EnumWindows(delegate (IntPtr h, IntPtr l) {
                if (!IsWindowVisible(h) || GetWindowTextLength(h) == 0) return true;
                var cls = new StringBuilder(64);
                GetClassName(h, cls, 64);
                if (cls.ToString() != "Chrome_WidgetWin_1") return true;
                uint pid;
                GetWindowThreadProcessId(h, out pid);
                if (!IsClaudePath(ImagePath(pid))) return true;
                found = h;
                return false;
            }, IntPtr.Zero);
            return found;
        }

        static CacheRequest NewCache(TreeScope scope) {
            var cr = new CacheRequest();
            cr.Add(AutomationElement.NameProperty);
            cr.Add(AutomationElement.ClassNameProperty);
            cr.Add(AutomationElement.ControlTypeProperty);
            cr.Add(AutomationElement.HelpTextProperty);
            cr.Add(TogglePattern.ToggleStateProperty);
            cr.TreeScope = scope;
            return cr;
        }

        static bool HasClass(AutomationElement e, string cls) {
            try { return (" " + e.Cached.ClassName + " ").IndexOf(" " + cls + " ", StringComparison.Ordinal) >= 0; } catch { return false; }
        }

        /// <summary>Lê a pergunta na janela (null se não tem card de pergunta). Só leitura</summary>
        public static DesktopQuestion ReadQuestion(IntPtr hwnd) {
            AutomationElement root = AutomationElement.FromHandle(hwnd);
            var cond = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button);
            AutomationElementCollection buttons;
            using (NewCache(TreeScope.Element).Activate()) buttons = root.FindAll(TreeScope.Descendants, cond);
            AutomationElement first = null;
            foreach (AutomationElement b in buttons) { if (HasClass(b, OPTION_CLASS)) { first = b; break; } }
            if (first == null) return null;

            // Sobe até o card (ou até 6 níveis) e lê a subárvore inteira de uma vez
            var walker = TreeWalker.RawViewWalker;
            AutomationElement card = first, up = first;
            for (int i = 0; i < 5; i++) {
                up = walker.GetParent(up, NewCache(TreeScope.Element));
                if (up == null) break;
                card = up;
                if (HasClass(up, CARD_CLASS)) break;
            }
            AutomationElement tree;
            using (NewCache(TreeScope.Subtree).Activate()) tree = card.GetUpdatedCache(NewCache(TreeScope.Subtree));

            var q = new DesktopQuestion();
            q.Window = hwnd;
            var before = new List<string>();
            Collect(tree, q, before);
            q.Options.RemoveAll(o => string.IsNullOrEmpty(o.Label) || OTHER.IsMatch(o.Label));
            if (q.Options.Count == 0) return null;
            // Pergunta: o último texto antes da 1ª opção que parece frase (o resto é cabeçalho, contador de páginas etc.)
            foreach (var t in before) if (t.Length >= 12 || t.Contains("?")) q.Text = t;
            if (string.IsNullOrEmpty(q.Text) && before.Count > 0) q.Text = before[before.Count - 1];
            if (string.IsNullOrEmpty(q.Text)) q.Text = "Claude perguntou";
            var key = new StringBuilder(q.Text);
            foreach (var o in q.Options) key.Append('|').Append(o.Label);
            q.Id = "desk-" + Hash(key.ToString());
            return q;
        }

        // Percorre a subárvore em ordem: textos antes da 1ª opção, opções (rótulo = 1º texto, descrição = o resto) e o botão de enviar
        static void Collect(AutomationElement e, DesktopQuestion q, List<string> before) {
            AutomationElementCollection kids;
            try { kids = e.CachedChildren; } catch { return; }
            foreach (AutomationElement c in kids) {
                ControlType type;
                string name;
                try { type = c.Cached.ControlType; name = Clean(c.Cached.Name); } catch { continue; }
                if (type == ControlType.Button && HasClass(c, OPTION_CLASS)) {
                    var texts = new List<string>();
                    bool check = false;
                    Texts(c, texts, ref check);
                    if (check) q.Multi = true;
                    var o = new DesktopOption { Element = c };
                    o.Label = texts.Count > 0 ? texts[0] : name;
                    o.Description = texts.Count > 1 ? string.Join(" ", texts.GetRange(1, texts.Count - 1)) : "";
                    // Botão sem filhos de texto (o Chromium junta tudo no nome): separa a descrição pelo HelpText
                    string help = "";
                    try { help = Clean(c.Cached.HelpText); } catch { }
                    if (texts.Count == 0 && help.Length > 0 && o.Label.Length > help.Length && o.Label.EndsWith(help)) {
                        o.Label = o.Label.Substring(0, o.Label.Length - help.Length).Trim();
                        o.Description = help;
                    }
                    q.Options.Add(o);
                    continue;
                }
                if (type == ControlType.Button) {
                    if (q.Submit == null && SUBMIT.IsMatch(name)) q.Submit = c;
                    continue;
                }
                if (type == ControlType.Text && q.Options.Count == 0 && name.Length > 0) before.Add(name);
                Collect(c, q, before);
            }
        }

        static void Texts(AutomationElement e, List<string> into, ref bool check) {
            AutomationElementCollection kids;
            try { kids = e.CachedChildren; } catch { return; }
            foreach (AutomationElement c in kids) {
                try {
                    var type = c.Cached.ControlType;
                    if (type == ControlType.CheckBox) check = true;
                    string n = Clean(c.Cached.Name);
                    if (type == ControlType.Text && n.Length > 0) into.Add(n);
                } catch { }
                Texts(c, into, ref check);
            }
        }

        static string Clean(string s) { return Regex.Replace(s ?? "", @"\s+", " ").Trim(); }

        static string Hash(string s) {
            uint h = 2166136261;
            foreach (char ch in s) { h ^= ch; h *= 16777619; }
            return h.ToString("x8");
        }

        static string Json(string s) {
            var sb = new StringBuilder("\"");
            foreach (char ch in s ?? "") {
                if (ch == '"' || ch == '\\') sb.Append('\\').Append(ch);
                else if (ch < 0x20) sb.Append("\\u").Append(((int)ch).ToString("x4"));
                else sb.Append(ch);
            }
            return sb.Append('"').ToString();
        }

        static string Cut(string s, int max) { return s.Length > max ? s.Substring(0, max - 1) + "…" : s; }

        // Mesmo formato do pedido do hook.js (AskUserQuestion), com origem "desktop"
        void WriteRequest(DesktopQuestion q, string file) {
            var opts = new List<string>();
            foreach (var o in q.Options) opts.Add("{\"rotulo\":" + Json(o.Label) + ",\"descricao\":" + Json(Cut(o.Description, 200)) + "}");
            string json = "{\"id\":" + Json(q.Id) + ",\"sessao\":\"claude-desktop\",\"projeto\":\"Claude Desktop\",\"conversa\":\"\"," +
                "\"ferramenta\":\"AskUserQuestion\",\"titulo\":\"Claude perguntou\",\"alvo\":" + Json(Cut(q.Text, 200)) + ",\"tipo\":\"pergunta\",\"origem\":\"desktop\"," +
                "\"perguntas\":[{\"pergunta\":" + Json(q.Text) + ",\"cabecalho\":\"Pergunta\",\"multipla\":" + (q.Multi ? "true" : "false") + ",\"opcoes\":[" + string.Join(",", opts) + "]}]," +
                "\"criado\":" + Json(created.ToString("o")) + "}";
            Directory.CreateDirectory(requestsDir);
            string tmp = file + ".tmp";
            File.WriteAllText(tmp, json, new UTF8Encoding(false));
            if (File.Exists(file)) File.Delete(file);
            File.Move(tmp, file);
            fileWritten = DateTime.UtcNow;
        }

        /// <summary>Responde a pergunta clicando nas opções e no enviar (em segundo plano); avisa onAnswered no fim</summary>
        public void Answer(string id, string[] labels) {
            ThreadPool.QueueUserWorkItem(_ => {
                string result;
                try { result = Click(id, labels); } catch (Exception e) { result = "erro: " + e.Message; }
                LastAnswer = result;
                if (dispatcher != null && onAnswered != null) dispatcher.BeginInvoke(onAnswered);
            });
        }

        string Click(string id, string[] labels) {
            DesktopQuestion cur;
            lock (gate) cur = Current;
            if (cur == null || cur.Id != id) return "velho";
            return Respond(cur.Window, id, labels);
        }

        /// <summary>Relê o card da janela e, se ainda for a pergunta "id", marca as opções "labels" e clica em enviar</summary>
        public static string Respond(IntPtr hwnd, string id, string[] labels) {
            var q = ReadQuestion(hwnd);   // relê: os elementos podem ter mudado
            if (q == null || q.Id != id) return "velho";
            var wanted = new HashSet<string>(labels ?? new string[0]);
            bool any = false;
            foreach (var o in q.Options) {
                bool want = wanted.Contains(o.Label);
                any |= want;
                bool on = false;
                try { on = (ToggleState)o.Element.GetCachedPropertyValue(TogglePattern.ToggleStateProperty) == ToggleState.On; } catch { }
                if (want == on || (!want && !q.Multi)) continue;   // única: escolher outra já troca a marcada
                Press(o.Element);
            }
            if (!any) return "sem-opcao";
            if (q.Submit == null) return "sem-botao";
            Press(q.Submit);
            return "clicado";
        }

        static void Press(AutomationElement e) {
            object p;
            if (e.TryGetCurrentPattern(TogglePattern.Pattern, out p)) { ((TogglePattern)p).Toggle(); return; }
            if (e.TryGetCurrentPattern(InvokePattern.Pattern, out p)) { ((InvokePattern)p).Invoke(); return; }
            throw new InvalidOperationException("botão sem Toggle/Invoke");
        }

        public void Dispose() {
            stop.Set();
            thread.Join(2000);
            Clear();
        }
    }
}
