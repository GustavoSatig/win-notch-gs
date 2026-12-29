# Dock › Abas do navegador na prévia (parte única)

> **Estado (28/12/2026): parcial.** Leitura, janela privada e troca de aba aprovadas no Opera GX (§9.1); em desenvolvimento.

Caminhos a partir de `C:\Projetos\Pessoal\note-setup\`. Âncoras conferidas na main em `36e6c10`. Se outra fase entrar antes, procure pelo nome, não pelo número.

**Para o orquestrador**
- Nome sugerido: `C:\Projetos\Pessoal\note-setup\docs\planos\abas-do-navegador.md`. O `docs.test.mjs` exige que o plano "parcial" seja citado em `docs/quadro.md`. Trocar também a frase "A que veio de um plano ainda aberto" do quadro (:91) e a linha Estado de `docs/planos/proximas-melhorias.md`.
- Antes de abrir a executora, fazer o S0 (§9.1). Leva cerca de 2 minutos com o Gustavo.

## 1. Resultado da sonda

Ambiente: Opera GX 142.0.6098.52, 1 janela, 6 abas, 43 processos, sem jogo e sem a flag de acessibilidade. Nada foi ativado, aberto ou fechado. Nenhum título foi impresso, e os scripts temporários foram apagados.

**Recomendação: fazer.** A leitura é rápida e o navegador não mostrou peso.

| Medida | Resultado |
| :--- | :--- |
| Abas achadas | 6 de 6 (`TabItem`, classe `TabViewGx`, dentro de `Tab`/`TabBarGx`), 1 ativa, nenhuma sem nome |
| Leitor proposto (§5.1), compilado depois dos 35 `.cs` do host | 1ª leitura 83 a 93 ms; seguintes 9 a 12 ms |
| CPU do nosso processo por leitura | 4,1 ms (média de 50) |
| Memória do nosso processo | cerca de +2 MB |
| Cancelamento | responde em 1 a 4 ms |
| Segunda leitura ao mesmo tempo | recusada (`busy`) |
| Identificador da aba (`RuntimeId`) | os mesmos 6 em 10 leituras seguidas |
| Nome da aba ativa | é o começo do título da janela, sem o " - Opera" |
| Padrões da aba | `SelectionItem` e `ScrollItem` (não há `Invoke`) |

**Peso no Opera (20 s cada):**

| Fase | CPU do processo principal | CPU dos outros processos |
| :--- | :--- | :--- |
| Parado A | 0,22 s | 2,06 s |
| Lendo 1x/s | 0,84 s | inválido (um processo saiu no meio) |
| Parado B | 0,27 s | 2,53 s |
| Lendo 1x/s | 0,19 s | 0,92 s |
| Parado C | 0,45 s | 3,44 s |

- A memória privada ficou entre 6.596 e 6.630 MB, sem subida.
- **Ressalva:** a única amostra de antes de qualquer leitura foi curta (0,5 s de CPU em 10 s). As fases paradas depois deram 1,1 a 1,9 s em 10 s, e uma fase lendo deu 0,55 s. Parece ruído do uso normal, mas a sonda não prova. Por isso o §9.3 mede de novo com o Opera recém-aberto.

**Dá para limitar a leitura à barra de abas?** Sim. A busca desce nível por nível, só por `Pane` e `Group`, e pula `PageContainerViewGx` (onde fica a página), a lateral e a barra de endereço. São 17 chamadas e 22 nós. O `FindFirst(Descendants)` direto foi mais rápido (5 ms), mas desceria na página inteira se a janela não tivesse barra de abas. **Não usar.**

**Não verificado:**
- janela privada (§2, decisão 5);
- ativar a aba (era proibido na sonda);
- janela minimizada, mais de uma janela, abas fixadas, ilhas de abas e espaços de trabalho do GX;
- se o Chromium ligou a acessibilidade também na página.

## 2. Objetivo, limites e decisões

**Objetivo:** parar o mouse no Opera GX no dock mostra a prévia de hoje e, ao lado, a lista de abas. Clicar numa aba traz a janela para a frente e ativa a aba.

**Fora:**
- outros navegadores (só `opera.exe` foi medido);
- ícone do site, som tocando, fechar ou mover aba, busca de abas;
- prévia da aba Apps, visão de tarefas e Alt+Tab;
- celular, API local e Linux.

**Decisões:**
1. **Uma leitura por abertura da prévia.** Sem relógio, sem evento da UI Automation e sem atualizar com o cartão aberto.
2. **Coluna à direita** das miniaturas (ou da lista), 232 px, na mesma altura dos blocos (149 px). O cartão só alarga e as miniaturas ficam onde estão.
   - Com mais de uma janela, as abas vêm agrupadas por janela ("Janela 1", na ordem da prévia). Nada depende do mouse sobre um bloco: no caminho até a coluna ele passaria por cima de outra janela.
   - Sem espaço na largura (4 blocos em M, 3 ou mais em G), a prévia fica como hoje.
3. **O host decide o que é navegador** e só responde quando há abas. Falha, demora, bloqueio ou outro app: nenhuma resposta, prévia igual à de hoje.
4. **Prazo de 600 ms**, fora da thread da interface. Uma leitura por vez. Três falhas seguidas pausam a leitura por 5 minutos.
5. **Janela privada:** o Opera tem o texto "$1 (privada)" / "$1 (Private)" nos recursos, e na janela normal o nome do `RootView` é idêntico ao título da janela. Regra que não depende de idioma: **se os dois diferem, a janela não é listada**. É uma dedução, não um fato testado; o S0 confirma.
6. **Em chamada** (`quiet.discreet`): nem pede nem mostra. Hoje "modo discreto" no código é só a chamada; silêncio manual e Foco não escondem texto.
7. **Bloqueio no host:** dock não observando, ajuste desligado, Modo Jogo, tela cheia, jogo minimizado ou anti-cheat aberto. Conferido ao pedir, ao responder e ao ativar.
8. **Ajuste novo**, ligado por padrão, em Ajustes › Dock, logo abaixo de "Miniaturas das janelas": `dock.abasNavegador` no config e `dock.browserTabs` na interface.
   - É **global**: não entra nos perfis (um perfil antigo religaria sozinho uma opção de privacidade) nem no arquivo de levar ajustes.
9. **Capacidade `browserTabs`**, em que ausente vale falso (`ONLY_IF_SAID`). Assim o Linux não precisa mudar.

## 3. Contratos

### 3.1 Mensagens

| Tipo | Sentido | Formato |
| :--- | :--- | :--- |
| `dockTabs` | interface → host | `{ key: string; seq: number }`. A prévia do app `key` abriu. `key: ''` = fechou: cancela a leitura e o host esquece a lista |
| `dockTabsList` | host → interface | `{ key: string; seq: number; windows: { id: string; tabs: { id: string; title: string; active: boolean }[]; more: number }[] }`. Só janelas com pelo menos 1 aba. No máximo 4 janelas e 60 abas no total; `more` = abas cortadas daquela janela. Não vem quando não há o que mostrar |
| `dockTabOpen` | interface → host | `{ key: string; id: string }`. Só vale com `key` e `id` da última lista |

- `id` da aba é opaco: `b<geração>-<n>`. O `RuntimeId` e a janela ficam só no host.
- `title`: até 200 caracteres, sem caracteres de controle. Vazio vira "Sem título" **na interface**.
- A interface descarta lista com `key` ou `seq` diferente do pedido atual.

### 3.2 Privacidade
- Título só em memória. O host esquece em `key: ''`, em pedido novo e depois de 2 minutos.
- Log: só o tipo da exceção, o código e o tempo. Nunca título, chave de aba, `$_` ou mensagem de erro.
- Celular: `$PHONE_MIRROR_TYPES` (`host/phone-mirror.ps1:15`) é uma lista do que passa. Não acrescentar nada lá.
- Em `ui/src/lib/remote.ts`: `dockTabsList: 'skip'` (`MIRROR_KIND`), `dockTabs: 'drop'` e `dockTabOpen: 'drop'` (`RELAY_KIND`), `browserTabs: 'off'` (`REMOTE_CAPS`).

### 3.3 Config
`notch.dock.abasNavegador` (booleano, padrão `true`; o que não é booleano vale `true`) ↔ `dock.browserTabs`.

## 4. Arquivos

**Novos (exclusivos desta fase):**

| Arquivo | O que é |
| :--- | :--- |
| `notch2/host/browser-tabs.cs` | Leitor e ativador (§5.1) |
| `notch2/host/browser-tabs.ps1` | Módulo, com BOM; molde: `host/jumplist.ps1` |
| `notch2/host/testes/abas-navegador.test.ps1` | Teste sem navegador, BOM; molde: `testes/jumplist.test.ps1` |
| `notch2/host/testes/abas-navegador-real.test.ps1` | Teste só leitura no Opera aberto, BOM |
| `notch2/ui/src/lib/dock-tabs.ts` | Puro: validação e agrupamento |
| `notch2/ui/src/hooks/use-dock-tabs.ts` | Pedido, resposta e limpeza; molde: `hooks/use-dock-jump.ts` |
| `notch2/ui/src/components/dock-peek-tabs.tsx` | A coluna |
| `notch2/ui/tools/testes/dock-abas.test.mjs` | Testes da interface |
| `notch2/ui/tools/scenes/dock-abas.mjs` | Cenas |

**Alterados** (\* = compartilhado com notas rápidas ou áreas de trabalho; na junção, manter os dois lados):

| Arquivo | Mudança |
| :--- | :--- |
| `host/cs-bundle.ps1:29` | Depois da linha do `wallpaper.cs`/`vpn.cs`: `$CS_BUNDLE += 'browser-tabs.cs'`. As referências de UI Automation já estão em :22 |
| `host/notch2.ps1` \* | Carga depois do `jumplist.ps1`; linha no comentário das mensagens (:282); caso ao lado do `dockJump` (:358) |
| `host/capabilities.ps1` \* | Detector depois de `dockJump` |
| `host/settings-extra.ps1:185-192, 217, 229` | Comentários, `$DOCK_FLAGS` (no **fim**, depois de `menuBandeja`), `$DOCK_DEFAULTS` e `$DOCK_FLAG_UI` |
| `host/settings-transfer.ps1:37` | `$SETTINGS_FILE_DOCK_NEVER = 'notificacoesMapa', 'abasNavegador'` |
| `host/testes/capacidades-modulos.test.ps1:55` \* | Contagem 48 + 1 (na junção, somar as outras fases) |
| `host/testes/modos.test.ps1:135, 152` | Listas de chaves; casos do ajuste no molde de :178-186 |
| `host/testes/notificacoes.test.ps1:690-692` | Listas: 13 chaves e `browserTabs` |
| `ui/src/contracts/messages.ts:141, 398` \* | As três mensagens |
| `ui/src/lib/remote.ts` \* | §3.2 |
| `ui/src/lib/capabilities.ts:19, 67` \* | `'browserTabs'` no tipo e em `ONLY_IF_SAID` |
| `ui/src/lib/settings.ts:104, 292, 385` | Tipo; padrão `browserTabs: true` no **fim** do `dock`; normalização `typeof … === 'boolean'` |
| `ui/src/lib/settings-pages.ts:77` | `'dock.browserTabs'` depois de `dock.thumbnails` |
| `ui/src/lib/settings-index.ts:49` | `label: 'Abas do navegador'`, palavras "abas guias navegador opera gx previa dock privacidade titulo", `caps: ['dock', 'browserTabs']` |
| `ui/src/components/settings-dock.tsx:61` | Linha nova depois das miniaturas |
| `ui/src/lib/dock.ts:329-395` | Constantes, `peekTabsFit`, `dockPeekSize` |
| `ui/src/components/dock-peek.tsx` | Duas props opcionais e a coluna |
| `ui/src/components/notch.tsx` \* | :101, :560, :631, :1122-1135 |
| `ui/tools/testes/ajustes.test.mjs:169, 198` | Listas de ids e chaves |
| `ui/tools/scenes/ajustes-arrumar.mjs:108-110, 198-200` e `organizar-ajustes.mjs:244-276` | Ordem das linhas, `DOCK_ALL` e as capacidades simuladas |
| `notch2/CONTRATOS.md` \* | Mensagens após :156, config em :636, capacidade após :748, "não existe no Linux" após :914 |

**Não tocar:** `dock.ps1`, `dock.cs`, `dock-thumbs.*`, `windows-view.ps1`, `dock-bar.tsx`, `apps-tab.tsx`, `phone-mirror.ps1`, `host/profiles.ps1`, `ui/src/lib/profiles.ts`, `notch2/linux/**`, `LOG.md`, `NOTCH2.md`, `CLAUDE.md`, `README.md`, `docs/**`. O plano das áreas de trabalho supõe que esta fase mexe em `dock-bar.tsx`; não mexe.

## 5. Host

### 5.1 `browser-tabs.cs`
Compilado e medido na sonda, depois dos tipos do host. Copiar assim e acrescentar comentários curtos em português. C# 5.

```csharp
// Abas do navegador na prévia do dock: lê a barra de abas pela UI Automation e ativa a aba clicada (browser-tabs.ps1)
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Automation;

namespace Notch2.BrowserTabs {
    public class TabRow { public string Rid; public string Title; public bool Active; }
    public class WindowTabs { public long Window; public string State; public List<TabRow> Tabs = new List<TabRow>(); public int More; }
    public class ReadResult { public string State; public List<WindowTabs> Windows = new List<WindowTabs>(); public int Ms; }

    public static class Reader {
        const int MAX_DEPTH = 20, MAX_NODES = 200, TITLE_MAX = 200;
        static readonly string[] EXES = { "opera.exe" };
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

        public static string CleanTitle(string s) {
            var sb = new StringBuilder();
            foreach (char c in s ?? "") { if (sb.Length >= TITLE_MAX) break; sb.Append(char.IsControl(c) ? ' ' : c); }
            return sb.ToString().Trim();
        }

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
```

### 5.2 `browser-tabs.ps1`
Cabeçalho "Mensagens / Usa / Expõe" como o do `jumplist.ps1`. Linha de compilação (uma só, exigida pelo `cs-bundle.test.ps1`):

```powershell
if ($script:csBundled -notcontains 'browser-tabs.cs') { try { Add-Type -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'browser-tabs.cs'))) } catch { Write-NotchLog "Abas (compilar): $_" } }
```

Constantes: `$BTABS_TIMEOUT_MS = 600`, `$BTABS_MAX = 60`, `$BTABS_WINDOWS_MAX = 4`, `$BTABS_LAST_TTL_S = 120`, `$BTABS_FAILS = 3`, `$BTABS_PAUSE_S = 300`.

Blocos trocáveis no teste: `$script:BTABS_IS_BROWSER`, `$script:BTABS_READ`, `$script:BTABS_BUSY`, `$script:BTABS_CANCEL` e `$script:BTABS_ACTIVATE`, cada um chamando o método do `Reader`.

| Função | Regra |
| :--- | :--- |
| `Test-BrowserTabsAllowed($settings, [bool]$dockOn, [bool]$game, [bool]$fullscreen, [bool]$parked, [bool]$anticheat)` | Pura. Falso com qualquer bloqueio, sem ajustes, ou com `dock.abasNavegador` diferente de `$true` |
| `Test-BrowserTabsNow` | Chama a pura com `$script:notchSettings`, `$script:dockOn`, `$script:gameOn`, `$script:fullscreen`, `$script:fsParked` e `Test-WinKeyAnticheat` (`winkey.ps1:57`) |
| `Clear-BrowserTabs` | Cancela, zera pedido, leitura e lista, para o cronômetro de validade. **Não** mexe na ativação em andamento |
| `Request-BrowserTabs([string]$key, [int]$seq)` | 1) `Clear-BrowserTabs`; 2) sai se a chave é vazia, em pausa, bloqueado ou sem o app (`Find-DockApp`); 3) ids das janelas do app que são de navegador, até 4; nenhuma = sai; 4) guarda o pedido com prazo de 600 ms e tenta começar |
| `Start-BrowserTabsRead` | Leitor ocupado: o pedido espera o próximo tique; passou do prazo, desiste. Livre: soma a geração (nunca 0) e lê |
| `Receive-BrowserTabs($job)` | Ignora geração velha. `timeout` ou `error` soma falha (3 seguidas = pausa de 5 min, uma linha no log); `ok` zera. Confere o bloqueio de novo. Só janelas `ok` viram lista; nenhuma = não manda |
| `Open-BrowserTab([string]$key, [string]$id)` | Recusa fora da última lista, vencida ou bloqueada. Primeiro `Invoke-DockWindow $id_da_janela 'focus'` (`dock.ps1:546`), depois `ActivateAsync`. Código diferente de 0 vai ao log só como número; a janela já está na frente |
| `Invoke-BrowserTabsAction($msg)` | `dockTabs` e `dockTabOpen`, com `try/catch` que loga só `$_.Exception.GetType().Name` |

- Cronômetro `$btabsPoll` de 20 ms, parado quando não há pedido, leitura nem ativação. `$btabsExpire` de 120 s.
- Cuidado com `$key`/`$id` repetindo nome de variável de topo em outra caixa: o `host-lint` barra.
- O `Send-ToUi` usa `-Depth 5` (`window.ps1:122`), suficiente para a lista. O teste confere pelo JSON.
- Detector: `browserTabs = { [bool]('Notch2.BrowserTabs.Reader' -as [type]) }`.

## 6. Interface

**`lib/dock-tabs.ts`** (sem import de `bridge`):
- `interface DockTab { id: string; title: string; active: boolean }` e `interface DockTabsWindow { id: string; tabs: DockTab[]; more: number }`.
- `parseDockTabs(value: unknown): DockTabsWindow[]`: mesmos cuidados do `parseDockJumpItems` (`lib/dock.ts:180`). Até 4 janelas e 60 abas; id até 64 caracteres, sem repetir; título não texto = descarta a aba; título vazio = "Sem título"; `more` inválido = 0; só os campos do contrato.
- `tabsForApp(app: DockApp, windows: DockTabsWindow[]): DockTabsWindow[]`: na ordem de `app.windows`, sem janelas que já fecharam.

**`hooks/use-dock-tabs.ts`:** `useDockTabs(key: string | null): { windows: DockTabsWindow[]; open: (id: string) => void }`.
- Com chave: soma `seq` e manda `dockTabs`. Na limpeza do efeito, manda `key: ''` e apaga o estado.
- Só aceita resposta com a chave e o `seq` atuais; `hello` apaga.
- Sem chave devolve uma constante vazia, sempre a mesma.

**`lib/dock.ts`:**
```ts
export const PEEK_TABS_W = 232
export const PEEK_TAB_ROW_H = 24
const PEEK_TABS_MIN_H = PEEK_PAD + PEEK_TILE_HEAD_H + PEEK_GAP + PEEK_THUMB_H // 149
export function peekTabsFit(app: DockApp, thumbs: boolean, view: { w: number; h: number }): boolean
export function dockPeekSize(app, thumbs, view, withTabs = false)
```
- `peekTabsFit`: largura da prévia **sem o teto** + 8 + 232 ≤ `view.w - 60`. Em M (900) cabem 1 a 3 blocos; em G (782), 1 e 2; a lista (320) cabe nos dois.
- Com `withTabs` e espaço: `w = base + 240`, `h = max(base, 149)`. Sem `withTabs`, resultado idêntico ao de hoje.

**`dock-peek.tsx`:** props opcionais `tabs?: DockTabsWindow[]` e `onTab?: (id: string) => void`. Sem abas ou sem espaço, o desenho é exatamente o de hoje. Com abas, o `div` raiz (que guarda o `ref` e os eventos de mouse) vira linha: à esquerda o conteúdo atual com largura fixa, à direita `<DockPeekTabs>`. As caixas `data-thumb-slot` continuam dentro do `ref`.

**`dock-peek-tabs.tsx`:**
- `div` com `data-peek-tabs`, `notch-scroll`, `overflow-y-auto`, `min-h-0`, largura de `PEEK_TABS_W`.
- Cada aba é um `button` de linha inteira, 24 px, título cortado com reticências, `title` com o texto e `aria-current` na ativa (ponto e texto mais claros).
- Com 2 ou mais janelas, rótulo "Janela N · X abas" antes de cada grupo ("1 aba" no singular).
- `more > 0`: "e mais N abas".
- Ao abrir, rola a **própria coluna** (por `scrollTop`) até a aba ativa. Não usar `scrollIntoView`.
- Botão do meio não faz nada: cancelar o `mousedown` do meio, como em `middleClose`.

**`notch.tsx`**, logo depois do `peekApp` (:560):
```tsx
const tabsOn = (docked || both) && settings.dock.browserTabs && can(capabilities, 'browserTabs') && !game && !quiet.discreet
const dockTabs = useDockTabs(tabsOn && peekApp ? peekApp.key : null)
const peekTabs = peekApp ? tabsForApp(peekApp, dockTabs.windows) : []
```
- :631: passar `peekTabs.length > 0` ao `dockPeekSize`. O `peekShape` já leva o tamanho: quando as abas chegam, as miniaturas saem e voltam com o cartão parado.
- :1123: `tabs={peekTabs}` e `onTab={(id) => { dockTabs.open(id); leaveForApp() }}`. **Nesta ordem:** o `leaveForApp` fecha a prévia, e a limpeza faz o host esquecer a lista.

**Ajustes:** `OptionRow` com `snug`, rótulo "Abas do navegador", detalhe "Opera GX: na prévia, só na tela", `settingId="dock.browserTabs"`, só com `useCan('browserTabs')`. É a 6ª linha do cartão da esquerda. Se o `pageCheck` acusar corte em G na junção, usar `compact` só nesta linha.

## 7. Passos, na ordem
1. `browser-tabs.cs`, `cs-bundle.ps1`, `browser-tabs.ps1` e o teste do host.
2. Ajuste (`settings-extra.ps1`, `settings-transfer.ps1`), capacidade, `notch2.ps1` e os testes de listas.
3. `messages.ts`, `remote.ts`, `capabilities.ts`, `settings*.ts` (o `tsc` acusa o que faltar).
4. `dock-tabs.ts`, `dock.ts`, hook, coluna, `dock-peek.tsx`, `notch.tsx`, linha dos Ajustes.
5. Testes da interface, cenas e `CONTRATOS.md`.
6. Teste real só leitura.

## 8. Testes

**8.1 `abas-navegador.test.ps1`** (sem navegador):
- `IsBrowserExe` (caminho, maiúsculas, `opera.exe.bak`, vazio); `IsNormalWindow` (igual, com " (privada)", vazio, nulo); `CleanTitle` (controle, 200 caracteres).
- `ReadAsync` com ids 0: janelas `other`, sem abas. `ActivateAsync(0, 'x')` = 1.
- `Test-BrowserTabsAllowed`: tudo certo = sim; cada bloqueio sozinho = não.
- Com blocos falsos: app sem navegador não manda nada; lista com 2 janelas; janela `private` fora; só privadas = nenhuma mensagem; limite de 60 e `more`; resposta velha descartada; `key: ''` cancela e esquece; ocupado espera e depois lê; ocupado além do prazo desiste; 3 falhas pausam; bloqueio que entra durante a leitura não manda.
- `dockTabOpen`: id ou chave fora da lista, vencida e bloqueada = nada; válido = foco **antes** da ativação.
- Formato pelo `ConvertTo-Json -Depth 5`: `windows` e `tabs` são listas mesmo com 1 item.
- Título `SEGREDO` e exceção com `SEGREDO`: nunca no log.
- `phone-mirror.ps1`: `$PHONE_MIRROR_TYPES` não tem `dockTabsList`.
- Texto do `.cs`: não contém `FindFirst`, `AddAutomationEventHandler` nem `mouse_event`/`SendInput`.

**8.2 `abas-navegador-real.test.ps1`** (só leitura):
- Pula com código 0 se houver jogo, anti-cheat ou nenhum Opera. Molde da trava: `celular-abertos-real.test.ps1`.
- Compila com o bundle do host. Imprime só estados, contagens e tempos.
- Confere: pelo menos 1 aba, 1 ativa por janela `ok`, mediana de 10 leituras abaixo de 100 ms, `RuntimeId` estável.
- `-Anonima`: passa só se existir exatamente uma janela com estado `private`.
- Não ativa nada.

**8.3 `dock-abas.test.mjs`:** `parseDockTabs` com lixo, limites e campos a mais; `tabsForApp`; `dockPeekSize` igual ao de hoje sem abas, para 1 a 10 janelas em P, M e G; com abas nunca passa de `view.w - 60` nem do teto de altura; `peekTabsFit` nos casos do §6; ajuste padrão, lixo e desligado; capacidade ausente = falso; tabelas do `remote.ts`; a ordem `dockTabs.open` antes de `leaveForApp` no `notch.tsx`.

**8.4 Comandos do executor:**
- Em `notch2/ui`: `npx tsc -b --noEmit`, `npm run lint`, `node --test` de `dock-abas`, `dock-peek`, `dock-miniaturas`, `dock-recentes`, `ajustes`, `perfis`, `itens-tela`, `last-pane`, `phone` e `notch-remoto`.
- Host: parser dos `.ps1` mexidos; `abas-navegador`, `cs-bundle`, `capacidades-modulos`, `modos`, `notificacoes`, `perfis`, `levar-ajustes`, `jumplist`, `miniaturas` e `sono`; `host-lint.ps1`; o teste real, se o Opera estiver aberto.
- `git ls-files --eol` nos arquivos mexidos.

**8.5 Cenas (`dock-abas.mjs`; a orquestradora roda):**

| Cena | Confere |
| :--- | :--- |
| `dock-abas-uma` | 1 janela, 6 abas, M e G: coluna à direita, nada cortado, cartão dentro da região, um `dockTabs` só |
| `dock-abas-muitas` | 30 abas: rola, a ativa fica visível, "e mais N abas" |
| `dock-abas-duas-janelas` | Grupos na ordem; em G cabe com 2 e some com 3 |
| `dock-abas-lista` | Miniaturas desligadas: lista à esquerda, coluna à direita |
| `dock-abas-chegam-tarde` | Resposta 400 ms depois: `dockThumbs` manda `[]` antes de as caixas novas saírem |
| `dock-abas-clique` | Um `dockTabOpen`, a prévia fecha, `key: ''` depois |
| `dock-abas-nada` | Sem resposta, `seq` velho, ajuste desligado, capacidade ausente, Modo Jogo e em chamada: idêntico a hoje; nos quatro últimos, nenhum `dockTabs` com chave |
| `dock-abas-topo-e-dois` | Dock no topo e "Os dois" |
| `dock-abas-ajustes` | Linha nova em M e G sem corte; salva só `browserTabs` |

## 9. Notch real

**9.1 S0, antes da executora (orquestrador com o Gustavo):** script temporário com o leitor do §5.1.
1. Gustavo abre uma janela privada numa página neutra. O estado dela tem de ser `private` e o da normal `ok`.
2. Com duas abas neutras numa janela normal, ativar a de trás. O código tem de ser 0. Repetir com a janela minimizada.
**Resultado (28/12, no Avell): aprovado.** Janela normal `ok` com 2 de 2 abas (102 ms); privada `private` em 3 de 3 leituras, sem devolver aba; ativar deu código 0 e a aba certa, também minimizada.
   - Minimizada, a ativação troca a aba mas **não** restaura a janela: quem traz para a frente é o foco do host.
   - Aviso do Opera ("Fechar esta janela?") é uma janela à parte, com dono e classe do Chromium: sai como `private`, sem abas. Não pode virar um grupo na lista.
   - Janela com 46 abas em vários espaços de trabalho mostrou só as 6 do espaço atual, como esperado. O ajuste nasce **ligado**.
3. Se **1 falhar**: não há reconhecimento confiável. O ajuste nasce **desligado** e o detalhe vira "Inclui janelas privadas".
4. Se **2 falhar** (código 3 ou 4): **não fazer a fase**. Simular clique de mouse não é alternativa.

**9.2 Orquestrador:** avisar o que vai aparecer, copiar o `config.json`, buildar, reabrir pelo `conhost.exe --headless … -Reabrir`. Nos prints, só abas neutras.

**9.3 Gustavo:**
1. Parar o mouse no Opera: a prévia abre como hoje e as abas aparecem junto, sem solavanco.
2. Clicar numa aba: a janela vem para a frente nela. Repetir minimizada e com duas janelas.
3. Com ilhas, aba fixada e outro espaço de trabalho: dizer o que aparece. O esperado é só o espaço atual.
4. Abrir uma janela privada: nenhuma aba dela na lista.
5. Entrar numa chamada: sem abas. Sair: voltam.
6. Desligar em Ajustes › Dock: a prévia de hoje.
7. Modo Jogo ligado e FACEIT aberta: sem abas.
8. **Peso:** fechar e abrir o Opera, anotar CPU e memória parado por 1 minuto, abrir a prévia 20 vezes, anotar de novo por 1 minuto. Subida clara e que não volta = nasce desligado ou a fase sai.
9. Passar rápido por vários ícones: nenhuma miniatura solta e nenhuma aba no cartão de outro app.

## 10. Riscos

| Risco | O que fazemos |
| :--- | :--- |
| Janela privada não reconhecida | S0; na dúvida (nome diferente do título), não lista |
| `Select()` não troca a aba | S0; no uso, a janela já veio para a frente e o log guarda só o código |
| Atualização do Opera muda os nomes internos (`TabBarGx`) | A lista não vem e a prévia fica como hoje. O teste real mostra na hora |
| Mudar o nome da área da página faz a busca descer nela | Limite de 200 nós, 20 níveis e só `Pane`/`Group`; o prazo corta |
| Opera travado: uma chamada da UI Automation não tem prazo próprio e pode segurar a thread de fundo | `IsHungAppWindow` antes, uma leitura por vez, prazo de 600 ms para a interface. A thread presa não trava o notch; até ela soltar, não há abas |
| Acessibilidade do Chromium deixa o Opera mais pesado | Só ao abrir a prévia, sem eventos; medição do §9.3 |
| Título velho com o cartão aberto | Aceito: relê na próxima abertura |
| Títulos aparecem em "Ver a tela" no celular e em gravação de tela | Igual a tudo que está na tela; em chamada, ficam escondidos |
| Conflitos com as duas fases em paralelo | Arquivos marcados com \*; `notch.tsx` só com notas rápidas |

## 11. Perguntas ao Gustavo
Nenhuma trava. Padrões adotados se ele não disser nada:
1. Ajuste **ligado** de fábrica, se o S0 passar.
2. Só Opera GX. Outro navegador exige repetir a sonda nele.
