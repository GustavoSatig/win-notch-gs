// Abas do navegador na prévia do dock: lê a barra de abas pela UI Automation e ativa a aba clicada (browser-tabs.ps1)
// - Só leitura da árvore de acessibilidade da janela; nunca mexe em mouse nem teclado (a aba é ativada pelo SelectionItemPattern).
// - A busca desce nível por nível só por Pane e Group e pula a área da página (PRUNE): não lê o conteúdo do site.
// - Títulos só existem na memória do chamador; este arquivo não escreve nada em lugar nenhum.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Automation;

namespace Notch2.BrowserTabs {
    // Uma aba: id interno da UI Automation (RuntimeId), título e se é a ativa
    public class TabRow { public string Rid; public string Title; public bool Active; }
    // As abas de uma janela. State: ok | none | other | hung | private
    public class WindowTabs { public long Window; public string State; public List<TabRow> Tabs = new List<TabRow>(); public int More; }
    // State: ok | busy | timeout | cancelled | error
    public class ReadResult { public string State; public List<WindowTabs> Windows = new List<WindowTabs>(); public int Ms; }

    public static class Reader {
        const int MAX_DEPTH = 20, MAX_NODES = 200, TITLE_MAX = 200;
        static readonly string[] EXES = { "opera.exe" };
        // Classes onde nunca se entra: a página, a lateral, a barra de endereço e os botões do sistema
        static readonly HashSet<string> PRUNE = new HashSet<string>(StringComparer.Ordinal) {
            "PageContainerViewGx", "SidebarContainerGx", "ToolbarViewGx", "InfoBarContainerView", "SystemButtonsGx"
        };

        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int max);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr p, int flags, StringBuilder s, ref int size);

        static int busy;
        static volatile int wanted;   // geração pedida agora; 0 = cancelada

        public static bool Busy { get { return busy != 0; } }
        public static void Cancel() { wanted = 0; }
        static bool Stopped(int gen) { return gen != 0 && wanted != gen; }   // gen 0 = não cancela (ativação)

        // Só o nome do .exe (sem diferenciar maiúsculas); "opera.exe.bak" e vazio não valem
        public static bool IsBrowserExe(string path) {
            if (string.IsNullOrEmpty(path)) return false;
            string leaf = path.Substring(path.LastIndexOf('\\') + 1);
            foreach (var e in EXES) if (string.Equals(leaf, e, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        // A classe vem antes: só janela do Chromium tem o processo aberto
        public static bool IsBrowserWindow(long id) {
            IntPtr h = new IntPtr(id);
            if (!IsWindow(h)) return false;
            var cls = new StringBuilder(64);
            GetClassName(h, cls, 64);
            if (cls.ToString() != "Chrome_WidgetWin_1") return false;
            int pid;
            GetWindowThreadProcessId(h, out pid);
            IntPtr p = OpenProcess(0x1000, false, pid);
            if (p == IntPtr.Zero) return false;
            try {
                var sb = new StringBuilder(1024); int size = sb.Capacity;
                return QueryFullProcessImageName(p, 0, sb, ref size) && IsBrowserExe(sb.ToString());
            } finally { CloseHandle(p); }
        }

        // Janela normal: o nome acessível é igual ao título. Diferente (ex.: "(privada)") ou vazio = não listar
        public static bool IsNormalWindow(string windowTitle, string rootName) {
            return !string.IsNullOrEmpty(windowTitle) && string.Equals(windowTitle, rootName, StringComparison.Ordinal);
        }

        // Troca controle por espaço e corta em 200 caracteres
        public static string CleanTitle(string s) {
            var sb = new StringBuilder();
            foreach (char c in s ?? "") { if (sb.Length >= TITLE_MAX) break; sb.Append(char.IsControl(c) ? ' ' : c); }
            return sb.ToString().Trim();
        }

        // Lê as abas das janelas $windows (até $maxTabs no total) numa thread de fundo, com prazo. Uma leitura por vez
        public static Task<ReadResult> ReadAsync(int gen, long[] windows, int maxTabs, int timeoutMs) {
            var done = new TaskCompletionSource<ReadResult>();
            if (Interlocked.CompareExchange(ref busy, 1, 0) != 0) { done.SetResult(new ReadResult { State = "busy" }); return done.Task; }
            wanted = gen;
            var clock = System.Diagnostics.Stopwatch.StartNew();
            Timer timer = null;
            timer = new Timer(delegate { if (done.TrySetResult(new ReadResult { State = "timeout", Ms = timeoutMs }) && wanted == gen) wanted = 0; }, null, timeoutMs, Timeout.Infinite);
            ThreadPool.QueueUserWorkItem(delegate {
                var r = new ReadResult { State = "ok" };
                try {
                    int left = maxTabs;
                    foreach (long id in windows) {
                        if (wanted != gen) { r.State = "cancelled"; break; }
                        var w = ReadWindow(id, gen, left);
                        left -= w.Tabs.Count;
                        r.Windows.Add(w);
                    }
                } catch (OperationCanceledException) { r.State = "cancelled"; }
                catch (Exception) { r.State = "error"; r.Windows.Clear(); }
                finally { Interlocked.Exchange(ref busy, 0); timer.Dispose(); }
                r.Ms = (int)clock.ElapsedMilliseconds;
                done.TrySetResult(r);
            });
            return done.Task;
        }

        // 0 = ativou; 1 = janela sumiu, travou ou sem barra; 2 = aba sumiu; 3 = sem o padrão; 4 = não confirmou; 9 = erro
        public static Task<int> ActivateAsync(long window, string rid) {
            return Task.Run(delegate () {
                try {
                    IntPtr h = new IntPtr(window);
                    if (!IsBrowserWindow(window) || IsHungAppWindow(h)) return 1;
                    string rootName;
                    var strip = FindStrip(h, 0, out rootName);
                    if (strip == null) return 1;
                    foreach (AutomationElement t in TabItems(strip, true)) {
                        if (Rid(t) != rid) continue;
                        object p;
                        if (!t.TryGetCachedPattern(SelectionItemPattern.Pattern, out p)) return 3;
                        ((SelectionItemPattern)p).Select();
                        for (int i = 0; i < 6; i++) {
                            Thread.Sleep(50);
                            if ((bool)t.GetCurrentPropertyValue(SelectionItemPattern.IsSelectedProperty)) return 0;
                        }
                        return 4;
                    }
                    return 2;
                } catch (Exception) { return 9; }
            });
        }

        static CacheRequest Props(params AutomationProperty[] props) {
            var cr = new CacheRequest();
            cr.TreeScope = TreeScope.Element;
            foreach (var p in props) cr.Add(p);
            return cr;
        }

        // Desce nível por nível só por Pane e Group; nunca entra na página (PRUNE)
        static AutomationElement FindStrip(IntPtr h, int gen, out string rootName) {
            rootName = null;
            var shape = Props(AutomationElement.ControlTypeProperty, AutomationElement.ClassNameProperty);
            var level = new List<AutomationElement> { AutomationElement.FromHandle(h) };
            int nodes = 0;
            for (int depth = 0; depth < MAX_DEPTH && level.Count > 0 && nodes < MAX_NODES; depth++) {
                var next = new List<AutomationElement>();
                foreach (var e in level) {
                    if (Stopped(gen)) throw new OperationCanceledException();
                    AutomationElementCollection kids;
                    using (shape.Activate()) kids = e.FindAll(TreeScope.Children, Condition.TrueCondition);
                    foreach (AutomationElement k in kids) {
                        nodes++;
                        var type = k.Cached.ControlType;
                        string cls = k.Cached.ClassName ?? "";
                        if (type == ControlType.Tab && cls == "TabBarGx") return k;
                        if (type != ControlType.Pane && type != ControlType.Group) continue;
                        if (PRUNE.Contains(cls)) continue;
                        if (cls == "RootView") rootName = k.GetUpdatedCache(Props(AutomationElement.NameProperty)).Cached.Name;
                        next.Add(k);
                    }
                }
                level = next;
            }
            return null;
        }

        static string Rid(AutomationElement e) {
            var ids = (int[])e.GetCachedPropertyValue(AutomationElement.RuntimeIdProperty);
            return string.Join(".", Array.ConvertAll(ids, delegate (int i) { return i.ToString(); }));
        }

        static AutomationElementCollection TabItems(AutomationElement strip, bool full) {
            var cr = Props(AutomationElement.NameProperty, AutomationElement.RuntimeIdProperty, SelectionItemPattern.IsSelectedProperty);
            if (full) cr.Add(SelectionItemPattern.Pattern); else cr.AutomationElementMode = AutomationElementMode.None;
            using (cr.Activate()) return strip.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TabItem));
        }

        static string WindowTitle(IntPtr h) { var sb = new StringBuilder(2048); GetWindowText(h, sb, sb.Capacity); return sb.ToString(); }

        // State: ok | none | other | hung | private
        static WindowTabs ReadWindow(long id, int gen, int max) {
            var w = new WindowTabs { Window = id, State = "none" };
            IntPtr h = new IntPtr(id);
            if (!IsBrowserWindow(id)) { w.State = "other"; return w; }
            if (IsHungAppWindow(h)) { w.State = "hung"; return w; }
            string rootName;
            AutomationElement strip = FindStrip(h, gen, out rootName);
            if (!IsNormalWindow(WindowTitle(h), rootName)) {   // o título pode ter mudado no meio: lê mais uma vez
                strip = FindStrip(h, gen, out rootName);
                if (!IsNormalWindow(WindowTitle(h), rootName)) { w.State = "private"; return w; }
            }
            if (strip == null) return w;
            foreach (AutomationElement t in TabItems(strip, false)) {
                if (w.Tabs.Count >= max) { w.More++; continue; }
                object sel = t.GetCachedPropertyValue(SelectionItemPattern.IsSelectedProperty);
                w.Tabs.Add(new TabRow { Rid = Rid(t), Title = CleanTitle(t.Cached.Name), Active = sel is bool && (bool)sel });
            }
            if (w.Tabs.Count > 0) w.State = "ok";
            return w;
        }
    }
}
