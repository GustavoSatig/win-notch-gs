// Tecla Win no notch: decide o que fazer com cada tecla (Decider, puro e testável) e instala o gancho de teclado (Hook).
// Autossuficiente: não usa os tipos dos outros .cs do host.
// Compila no Add-Type do PowerShell 5.1 (C# 5: sem ?., $"" nem out var). Referencia WindowsBase (Dispatcher).
// PRIVACIDADE: nenhuma tecla vai para log, arquivo ou interface. Só existem contadores (Presses, Reinstalls).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Threading;

namespace Notch2.WinKey {
    /// <summary>Resposta do Decider a uma tecla</summary>
    public class Decision {
        public bool Swallow;      // true = o Windows não recebe esta tecla
        public int[] Inject;      // teclas a injetar, em ordem: código virtual (| Decider.UP quando é "soltar"); null = nada
        public int Action;        // 0 nenhuma | 1 apps | 2 notices | 3 device | 4 tray | 5 visão de tarefas | 11..19 vaga 1..9 do dock (Decider.SLOT_BASE + dígito) | 21..26 Alt+Tab do notch (Decider.ACTION_ALT_*)
    }

    /// <summary>
    /// Regras da tecla Win, sem Windows nenhum (testável): recebe cada evento de teclado e diz se passa, se é engolido,
    /// o que injetar e qual ação disparar. Só toque limpo na Win (sem outra tecla no meio) vira ação.
    /// </summary>
    public class Decider {
        public const int VK_LWIN = 0x5B, VK_RWIN = 0x5C, VK_MASK = 0xE8;   // 0xE8 = tecla sem função: cancela o Iniciar do Windows
        public const int VK_A = 0x41, VK_B = 0x42, VK_N = 0x4E, VK_S = 0x53;
        public const int VK_1 = 0x31, VK_9 = 0x39;      // dígitos da fileira de cima (o teclado numérico não entra)
        public const int VK_TAB = 0x09, VK_CONTROL = 0x11;
        public const int VK_ESCAPE = 0x1B, VK_LEFT = 0x25, VK_UP = 0x26, VK_RIGHT = 0x27, VK_DOWN = 0x28;
        public const int VK_LMENU = 0xA4, VK_RMENU = 0xA5, VK_MENU = 0x12;   // Alt esquerdo, direito e genérico
        public const int ACTION_ALT_FIRST = 21;         // Alt+Tab do notch: primeiro Tab (para frente); 22 = com Shift (para trás)
        public const int ACTION_ALT_FIRST_BACK = 22;
        public const int ACTION_ALT_NEXT = 23;          // Tab ou seta para a direita/baixo com a faixa ativa; 24 = Shift+Tab ou seta para a esquerda/cima
        public const int ACTION_ALT_PREV = 24;
        public const int ACTION_ALT_CANCEL = 25;        // Esc (ou outra tecla) com a faixa ativa: fecha sem trocar
        public const int ACTION_ALT_COMMIT = 26;        // soltou o Alt com a faixa ativa: troca para a janela escolhida
        const int ALT_STALE_MS = 1000;                  // Alt "apertado" há mais que isso sem evento, e chega outro Alt apertado = o soltar se perdeu
        public const int ACTION_TASKS = 5;              // Decision.Action de Win+Tab (visão de tarefas do notch)
        public const int SLOT_BASE = 10;                // Decision.Action de Win+1..9 = SLOT_BASE + dígito (11..19)
        public const int UP = 0x10000;                  // somado ao código em Decision.Inject: soltar a tecla
        public const long TEST_MAGIC = 0x4E54434B;      // extraInfo que o teste usa para valer como tecla física (com AcceptTestInjected)
        public const long SELF_MAGIC = 0x4E57534B;      // extraInfo das teclas que o próprio gancho injeta: sempre ignoradas
        const int REPEAT_GAP_MS = 1000;                 // Win apertada há mais que isso sem evento = o soltar se perdeu (ex.: Win+L)

        public bool MapS, MapN, MapA, MapB;             // atalhos ligados (Win+S, Win+N, Win+A, Win+B)
        public bool MapTab;                             // Win+Tab abre a visão de tarefas do notch (sem Shift, Ctrl nem Alt)
        public bool MapDigits;                          // Win+1..9 abrem a vaga do dock (só no Modo Dock, com a opção ligada)
        public volatile int DigitSlots;                 // quantas vagas do dock estão à vista (a interface conta); Win+N só vale com N <= isto
        public bool MapWin = true;                      // false = a Win sozinha é do Windows (módulo Apps desligado)
        public bool Passthrough;                        // true = a interface não responde: tudo passa para o Windows
        public bool MapAltTab;                          // Alt+Tab do notch ligado (opção teclaWin.altTab, sem anti-cheat, Modo Jogo nem tela cheia)
        public volatile bool AltPassthrough;            // true = a interface não respondeu à faixa do Alt+Tab: o Alt+Tab passa para o Windows (a Win não é afetada)
        public bool AcceptTestInjected;                 // testes: evento injetado com TEST_MAGIC vale como físico

        int altMask;                                    // Alt apertado agora: bit 1 = esquerdo (ou genérico), bit 2 = direito
        bool altBypass;                                 // este toque no Alt é do Windows (janela elevada ou da lista, Ctrl ou Win já apertados, interface sem resposta)
        bool altSession;                                // o Alt+Tab do notch está ativo: Tab, setas e Esc são engolidos
        bool altTouched;                                // algo foi engolido neste toque no Alt: ao soltar, o app não pode abrir o menu dele
        volatile bool altAbort;                         // o host encerrou a sessão (15 s, interface sem resposta, clique num cartão): vale no próximo evento
        uint lastAltTime;
        readonly HashSet<int> altSwallowed = new HashSet<int>();   // teclas cujo "apertar" foi engolido: o "soltar" também é

        bool winDown;
        int winVk;
        uint lastWinTime;
        bool passed;                                    // outra tecla entrou no toque: é um atalho do Windows
        int pending;                                    // ação do atalho engolido (S, N, A, B)
        bool digitUsed;                                 // um Win+dígito já virou ação neste toque (a Win ao soltar não abre o Iniciar)
        bool bypass;
        readonly HashSet<int> swallowed = new HashSet<int>();

        static readonly Decision Pass = new Decision();

        /// <summary>A Win está apertada agora (o Hook usa para ler os modificadores só quando precisa)</summary>
        public bool WinDown { get { return winDown; } }

        /// <summary>O Alt está apertado agora (o Hook usa para ler os modificadores só quando precisa)</summary>
        public bool AltDown { get { return altMask != 0; } }

        /// <summary>O Alt+Tab do notch está ativo (o próximo Tab não é o primeiro): o Hook só confere a janela da frente no primeiro Tab</summary>
        public bool AltSession { get { return altSession; } }

        /// <summary>O host encerrou a sessão do Alt+Tab (a faixa já fechou): o gancho para de engolir Tab e setas; ao soltar o Alt ainda cancela o menu do app</summary>
        public void AbortAlt() { altAbort = true; }

        static int AltBit(int vk) { return vk == VK_LMENU || vk == VK_MENU ? 1 : vk == VK_RMENU ? 2 : 0; }

        // Modificadores (Shift, Ctrl, Alt, as duas Win): apertá-los durante o Alt+Tab não cancela a faixa
        static bool IsModifier(int vk) { return (vk >= 0x10 && vk <= 0x12) || (vk >= 0xA0 && vk <= 0xA5) || vk == VK_LWIN || vk == VK_RWIN; }

        static bool IsWin(int vk) { return vk == VK_LWIN || vk == VK_RWIN; }

        int ActionFor(int vk) {
            if (vk == VK_S && MapS) return 1;
            if (vk == VK_N && MapN) return 2;
            if (vk == VK_A && MapA) return 3;
            if (vk == VK_B && MapB) return 4;
            return 0;
        }

        // Dígito 1..9 mapeado e com vaga à vista (0 = a tecla não é do notch)
        int DigitFor(int vk) {
            if (!MapDigits || vk < VK_1 || vk > VK_9) return 0;
            int digit = vk - VK_1 + 1;
            return digit <= DigitSlots ? digit : 0;
        }

        // Alt+Tab do notch. Devolve null quando a tecla não é assunto dele (segue para as regras da Win).
        // O Alt em si nunca é engolido: o app vê o Alt apertado como sempre. Só Tab, setas e Esc (com a faixa ativa) são engolidos; ao soltar o Alt o
        // gancho engole o "soltar" e injeta a tecla sem função (0xE8) antes dele, para o app não abrir o menu com o "Alt sozinho"
        Decision OnAltKey(int vk, bool up, uint time, bool shift, bool ctrl, bool altPressed, bool bypassFg) {
            if (altAbort) { altAbort = false; altSession = false; }
            if (altSession && (!MapAltTab || Passthrough || AltPassthrough)) altSession = false;   // desligado no meio da sessão: o host fecha a faixa

            int bit = AltBit(vk);
            if (bit != 0) {
                if (!up) {
                    bool stale = altMask != 0 && unchecked((uint)(time - lastAltTime)) > ALT_STALE_MS;
                    lastAltTime = time;
                    if (altMask == 0 || stale) {
                        altMask = bit;
                        altBypass = !MapAltTab || Passthrough || AltPassthrough || ctrl || winDown;   // a janela da frente só é conferida no primeiro Tab (bypassFg)
                        altSession = false;
                        altTouched = false;
                    } else {
                        altMask |= bit;   // repetição da tecla ou o outro Alt
                    }
                    return null;
                }
                if (altMask == 0) return null;   // Alt solto que o gancho não viu apertar
                altMask &= ~bit;
                if (altMask != 0) return null;   // o outro Alt continua apertado
                bool touched = altTouched, active = altSession;
                altTouched = false;
                altSession = false;
                if (!touched || altBypass) return null;
                Decision release = new Decision();
                release.Swallow = true;
                release.Inject = new int[] { VK_MASK, VK_MASK | UP, vk | UP };
                release.Action = active ? ACTION_ALT_COMMIT : 0;
                return release;
            }

            if (up) {
                if (altSwallowed.Remove(vk)) { Decision s = new Decision(); s.Swallow = true; return s; }
                return null;
            }
            if (altMask == 0) { altSwallowed.Remove(vk); return null; }
            if (!altPressed) {   // o Alt já foi solto e o gancho não viu: o toque no Alt acabou
                altMask = 0; altSession = false; altTouched = false;
                altSwallowed.Remove(vk);
                return null;
            }
            if (winDown) return null;   // Win+Alt+...: combinação do Windows
            lastAltTime = time;

            if (vk == VK_TAB) {
                bool first = !altSession;
                if (first && bypassFg) altBypass = true;   // janela da frente elevada ou da lista (desktop remoto, máquina virtual): o Alt+Tab inteiro é do Windows
                if (first && (altBypass || ctrl || !MapAltTab || Passthrough || AltPassthrough)) { altSwallowed.Remove(vk); return null; }   // Ctrl+Alt+Tab, janela elevada, remoto...: do Windows
                altSession = true;
                altTouched = true;
                altSwallowed.Add(vk);
                Decision t = new Decision();
                t.Swallow = true;
                t.Action = first ? (shift ? ACTION_ALT_FIRST_BACK : ACTION_ALT_FIRST) : (shift ? ACTION_ALT_PREV : ACTION_ALT_NEXT);
                return t;
            }

            if (!altSession) { altSwallowed.Remove(vk); return null; }
            int act = vk == VK_RIGHT || vk == VK_DOWN ? ACTION_ALT_NEXT : vk == VK_LEFT || vk == VK_UP ? ACTION_ALT_PREV : vk == VK_ESCAPE ? ACTION_ALT_CANCEL : 0;
            if (act != 0) {
                altSwallowed.Add(vk);
                if (act == ACTION_ALT_CANCEL) altSession = false;
                Decision a = new Decision();
                a.Swallow = true;
                a.Action = act;
                return a;
            }
            if (IsModifier(vk)) return null;   // Shift ou Ctrl durante a faixa: ela continua
            altSession = false;                // outra tecla (ex.: F4): a faixa fecha e a tecla segue para o Windows
            Decision other = new Decision();
            other.Action = ACTION_ALT_CANCEL;
            return other;
        }

        public Decision OnKey(int vk, bool up, bool injected, long extraInfo, uint time, bool shift, bool ctrl, bool alt, bool bypassFg) {
            if (extraInfo == SELF_MAGIC) return Pass;
            if (injected && !(AcceptTestInjected && extraInfo == TEST_MAGIC)) return Pass;

            Decision altResult = OnAltKey(vk, up, time, shift, ctrl, alt, bypassFg);
            if (altResult != null) return altResult;

            if (IsWin(vk)) {
                if (!up) {
                    bool stale = winDown && unchecked((uint)(time - lastWinTime)) > REPEAT_GAP_MS;
                    if (!winDown || stale) {
                        winDown = true;
                        winVk = vk;
                        passed = false;
                        pending = 0;
                        digitUsed = false;
                        swallowed.Clear();
                        bypass = bypassFg || Passthrough || shift || ctrl || alt;
                    } else if (vk != winVk) {
                        passed = true;   // as duas Win juntas: combinação do Windows
                    }
                    lastWinTime = time;
                    return Pass;
                }
                if (!winDown || vk != winVk) return Pass;
                // Depois de um Win+dígito do notch a Win ao soltar não faz mais nada (só cancela o Iniciar do Windows)
                int action = pending != 0 ? pending : (digitUsed ? 0 : (MapWin ? 1 : 0));
                bool act = !bypass && !passed && (action != 0 || digitUsed);
                winDown = false;
                pending = 0;
                digitUsed = false;
                if (!act) return Pass;
                Decision d = new Decision();
                d.Swallow = true;
                d.Inject = new int[] { VK_MASK, VK_MASK | UP, vk | UP };
                d.Action = action;
                return d;
            }

            if (up) {
                if (swallowed.Remove(vk)) { Decision s = new Decision(); s.Swallow = true; return s; }
                return Pass;
            }

            if (!winDown) { swallowed.Remove(vk); return Pass; }

            // Win+1..9: abre a vaga na hora (a Win continua apertada: dá para apertar outro dígito). Repetição da tecla só é engolida
            int digit = DigitFor(vk);
            if (digit != 0 && !bypass && !shift && !ctrl && !alt) {
                bool first = swallowed.Add(vk);
                digitUsed = true;
                pending = 0;
                Decision n = new Decision();
                n.Swallow = true;
                if (first) n.Action = SLOT_BASE + digit;
                return n;
            }

            // Win+Tab: abre a visão de tarefas na hora (como os dígitos: a Win continua apertada e ao soltar só cancela o Iniciar)
            if (vk == VK_TAB && MapTab && !bypass && !shift && !ctrl && !alt) {
                bool firstTab = swallowed.Add(vk);
                digitUsed = true;
                pending = 0;
                Decision t = new Decision();
                t.Swallow = true;
                if (firstTab) t.Action = ACTION_TASKS;
                return t;
            }

            int mapped = ActionFor(vk);
            if (mapped != 0 && !bypass && !shift && !ctrl && !alt) {
                swallowed.Add(vk);
                pending = mapped;
                Decision s = new Decision();
                s.Swallow = true;
                return s;
            }
            passed = true;
            return Pass;
        }
    }

    /// <summary>
    /// Gancho global de teclado (WH_KEYBOARD_LL) numa thread própria. O callback só consulta o Decider e, no máximo, injeta
    /// 3 teclas: nunca espera o PowerShell. A ação (abrir a parte do notch) vai para o Dispatcher.
    /// </summary>
    public sealed class Hook : IDisposable {
        const int WH_KEYBOARD_LL = 13;
        const int WM_KEYUP = 0x101, WM_SYSKEYUP = 0x105, WM_QUIT = 0x12, WM_TIMER = 0x113;
        const uint KEYEVENTF_EXTENDEDKEY = 1, KEYEVENTF_KEYUP = 2;
        const int REINSTALL_MS = 5 * 60 * 1000;
        const int CACHE_MS = 30000;

        delegate IntPtr HookProc(int code, IntPtr wParam, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
        [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam, lParam; public uint time; public POINT pt; }
        [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Explicit)] struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
        [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public InputUnion u; }

        [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, HookProc proc, IntPtr module, uint thread);
        [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr hook);
        [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] static extern int GetMessage(out MSG msg, IntPtr hwnd, uint min, uint max);
        [DllImport("user32.dll")] static extern bool PeekMessage(out MSG msg, IntPtr hwnd, uint min, uint max, uint remove);
        [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG msg);
        [DllImport("user32.dll")] static extern bool PostThreadMessage(uint thread, uint msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] static extern UIntPtr SetTimer(IntPtr hwnd, UIntPtr id, uint elapse, IntPtr proc);
        [DllImport("user32.dll")] static extern bool KillTimer(IntPtr hwnd, UIntPtr id);
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
        [DllImport("user32.dll")] static extern uint SendInput(uint count, INPUT[] inputs, int size);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);
        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder name, ref uint size);
        [DllImport("advapi32.dll", SetLastError = true)] static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
        [DllImport("advapi32.dll", SetLastError = true)] static extern bool GetTokenInformation(IntPtr token, int cls, out int info, int length, out int returned);

        readonly Dispatcher dispatcher;
        readonly Action<int> onAction;
        readonly HookProc proc;                        // guardado em campo: o coletor de lixo não pode soltar o delegate do gancho
        readonly ManualResetEvent ready = new ManualResetEvent(false);
        readonly Dictionary<uint, long> bypassCache = new Dictionary<uint, long>();   // pid -> (tick << 1) | contornar
        readonly object cacheLock = new object();
        Thread thread;
        uint threadId;
        IntPtr hook;
        volatile bool disposed;

        /// <summary>Regras (o host liga os atalhos e o Passthrough aqui)</summary>
        public readonly Decider Decider = new Decider();
        /// <summary>Programas (sem .exe) em que a Win passa direto: desktop remoto, máquina virtual, streaming</summary>
        public string[] BypassExes = new string[0];
        public volatile int Presses;                   // quantas vezes a Win virou ação
        public volatile int Reinstalls;                // quantas vezes o gancho foi reinstalado
        public volatile int InstallError;              // 0 = ok; senão o código de erro do Windows
        public bool Installed { get { return hook != IntPtr.Zero && !disposed; } }

        public Hook(Dispatcher dispatcher, Action<int> onAction) {
            this.dispatcher = dispatcher;
            this.onAction = onAction;
            proc = Callback;
            thread = new Thread(Run);
            thread.IsBackground = true;
            thread.Name = "notch-winkey";
            thread.Start();
            ready.WaitOne(3000);
        }

        bool Install() {
            IntPtr fresh = SetWindowsHookEx(WH_KEYBOARD_LL, proc, GetModuleHandle(null), 0);
            if (fresh == IntPtr.Zero) { InstallError = Marshal.GetLastWin32Error(); return false; }
            IntPtr old = hook;
            hook = fresh;
            if (old != IntPtr.Zero) UnhookWindowsHookEx(old);
            return true;
        }

        void Run() {
            MSG msg;
            PeekMessage(out msg, IntPtr.Zero, 0, 0, 0);   // cria a fila de mensagens da thread (PostThreadMessage precisa dela)
            threadId = GetCurrentThreadId();
            Install();
            UIntPtr timer = SetTimer(IntPtr.Zero, UIntPtr.Zero, REINSTALL_MS, IntPtr.Zero);   // reinstala o gancho de tempos em tempos
            ready.Set();
            while (!disposed && GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) {
                if (msg.message == WM_TIMER && msg.hwnd == IntPtr.Zero) {
                    if (Install()) Reinstalls++;
                    continue;
                }
                DispatchMessage(ref msg);
            }
            if (timer != UIntPtr.Zero) KillTimer(IntPtr.Zero, timer);
            IntPtr last = hook;
            hook = IntPtr.Zero;
            if (last != IntPtr.Zero) UnhookWindowsHookEx(last);
        }

        IntPtr Callback(int code, IntPtr wParam, IntPtr lParam) {
            if (code < 0 || disposed) return CallNextHookEx(IntPtr.Zero, code, wParam, lParam);
            try {
                int vk = Marshal.ReadInt32(lParam, 0);
                uint flags = (uint)Marshal.ReadInt32(lParam, 8);
                uint time = (uint)Marshal.ReadInt32(lParam, 12);
                long extra = Marshal.ReadIntPtr(lParam, 16).ToInt64();
                int msg = (int)wParam;
                bool up = msg == WM_KEYUP || msg == WM_SYSKEYUP;
                bool win = vk == Decider.VK_LWIN || vk == Decider.VK_RWIN;
                bool altKey = vk == Decider.VK_LMENU || vk == Decider.VK_RMENU || vk == Decider.VK_MENU;

                // Os modificadores só são lidos quando a tecla pode virar atalho: com a Win ou o Alt apertados, ou no Tab (que inicia o Alt+Tab)
                bool shift = false, ctrl = false, alt = false, bypassFg = false;
                if (win || altKey || vk == Decider.VK_TAB || Decider.WinDown || Decider.AltDown) {
                    shift = (GetAsyncKeyState(0x10) & 0x8000) != 0;
                    ctrl = (GetAsyncKeyState(0x11) & 0x8000) != 0;
                    alt = (GetAsyncKeyState(0x12) & 0x8000) != 0;
                }
                if (win && !up && !Decider.WinDown) bypassFg = ForegroundBypass();
                else if (vk == Decider.VK_TAB && !up && Decider.MapAltTab && alt && Decider.AltDown && !Decider.AltSession && !ctrl && !Decider.WinDown) bypassFg = ForegroundBypass();   // só no primeiro Tab de um Alt+Tab: nenhum handle é aberto nas outras teclas

                Decision d = Decider.OnKey(vk, up, (flags & 0x10) != 0, extra, time, shift, ctrl, alt, bypassFg);

                bool altAction = d.Action >= Decider.ACTION_ALT_FIRST && d.Action <= Decider.ACTION_ALT_COMMIT;
                if (d.Inject != null) {
                    if (!SendKeys(d.Inject)) {
                        // Não deu para injetar: a tecla passa como sempre. O Alt+Tab ainda é avisado (soltar o Alt troca de janela)
                        if (altAction) Dispatch(d.Action);
                        return CallNextHookEx(IntPtr.Zero, code, wParam, lParam);
                    }
                }
                if (d.Action != 0) {
                    Presses++;
                    Dispatch(d.Action);
                }
                if (d.Swallow) return (IntPtr)1;
            } catch (Exception) { }
            return CallNextHookEx(IntPtr.Zero, code, wParam, lParam);
        }

        // A ação vai para a thread da janela (a mesma ordem em que o gancho viu as teclas)
        void Dispatch(int action) {
            try { dispatcher.BeginInvoke(DispatcherPriority.Normal, onAction, action); } catch (Exception) { }
        }

        /// <summary>
        /// Devolve o Alt+Tab ao Windows: injeta só o Tab (marcado como do notch, o gancho o ignora). O Alt continua apertado de verdade, então o Windows
        /// abre o Alt+Tab dele. Para o raro caso de o host descobrir, depois de engolir o Tab, que o notch não pode mostrar a faixa (anti-cheat ou Modo Jogo que acabou de abrir).
        /// </summary>
        public static bool ReplayAltTab() {
            return SendKeys(new int[] { Decider.VK_TAB, Decider.VK_TAB | Decider.UP });
        }

        /// <summary>Teclas do Ctrl+Win+seta (troca de área de trabalho): tudo que aperta é solto no fim, na ordem inversa</summary>
        public static int[] DesktopStepKeys(bool right) {
            int arrow = right ? Decider.VK_RIGHT : Decider.VK_LEFT;
            return new int[] {
                Decider.VK_CONTROL, Decider.VK_LWIN, arrow,
                arrow | Decider.UP, Decider.VK_LWIN | Decider.UP, Decider.VK_CONTROL | Decider.UP
            };
        }

        /// <summary>
        /// Troca para a área de trabalho anterior (false) ou próxima (true) com Ctrl+Win+seta, marcado como do notch (o gancho ignora).
        /// false = havia Shift, Ctrl, Alt ou Win apertado de verdade (não vira outro atalho) ou o Windows não aceitou tudo (nesse caso solta seta, Win e Ctrl)
        /// </summary>
        public static bool StepDesktop(bool right) {
            foreach (int vk in new int[] { 0x10, 0x11, 0x12, Decider.VK_LWIN, Decider.VK_RWIN }) {
                if ((GetAsyncKeyState(vk) & 0x8000) != 0) return false;
            }
            if (SendKeys(DesktopStepKeys(right))) return true;
            int arrow = right ? Decider.VK_RIGHT : Decider.VK_LEFT;
            SendKeys(new int[] { arrow | Decider.UP, Decider.VK_LWIN | Decider.UP, Decider.VK_CONTROL | Decider.UP });
            return false;
        }

        // Injeta as teclas de uma vez; false se o Windows não aceitou todas
        static bool SendKeys(int[] keys) {
            INPUT[] inputs = new INPUT[keys.Length];
            for (int i = 0; i < keys.Length; i++) {
                int vk = keys[i] & 0xFF;
                bool release = (keys[i] & Decider.UP) != 0;
                inputs[i].type = 1;   // INPUT_KEYBOARD
                inputs[i].u.ki.wVk = (ushort)vk;
                inputs[i].u.ki.dwFlags = (release ? KEYEVENTF_KEYUP : 0) | (vk == Decider.VK_LWIN || vk == Decider.VK_RWIN || vk == Decider.VK_RMENU || (vk >= Decider.VK_LEFT && vk <= Decider.VK_DOWN) ? KEYEVENTF_EXTENDEDKEY : 0);
                inputs[i].u.ki.dwExtraInfo = (IntPtr)Decider.SELF_MAGIC;
            }
            return SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT))) == (uint)inputs.Length;
        }

        // A janela da frente é de processo elevado (o Windows não deixa injetar nela) ou de um dos programas da lista?
        bool ForegroundBypass() {
            IntPtr fg = GetForegroundWindow();
            if (fg == IntPtr.Zero) return false;
            uint pid;
            GetWindowThreadProcessId(fg, out pid);
            if (pid == 0) return false;
            long now = Environment.TickCount;
            lock (cacheLock) {
                long cached;
                if (bypassCache.TryGetValue(pid, out cached) && now - (cached >> 1) < CACHE_MS) return (cached & 1) != 0;
            }
            bool result = Inspect(pid);
            lock (cacheLock) {
                if (bypassCache.Count > 64) bypassCache.Clear();
                bypassCache[pid] = (now << 1) | (result ? 1L : 0L);
            }
            return result;
        }

        bool Inspect(uint pid) {
            IntPtr process = OpenProcess(0x1000, false, pid);   // PROCESS_QUERY_LIMITED_INFORMATION
            if (process == IntPtr.Zero) return true;            // sem acesso: conta como elevado
            try {
                IntPtr token;
                if (!OpenProcessToken(process, 8, out token)) return true;   // TOKEN_QUERY
                try {
                    int elevated, returned;
                    if (!GetTokenInformation(token, 20, out elevated, 4, out returned)) return true;   // 20 = TokenElevation
                    if (elevated != 0) return true;
                } finally { CloseHandle(token); }
                string[] list = BypassExes;
                if (list != null && list.Length > 0) {
                    StringBuilder name = new StringBuilder(520);
                    uint size = 520;
                    if (QueryFullProcessImageName(process, 0, name, ref size)) {
                        string exe = System.IO.Path.GetFileNameWithoutExtension(name.ToString());
                        for (int i = 0; i < list.Length; i++) {
                            if (string.Equals(list[i], exe, StringComparison.OrdinalIgnoreCase)) return true;
                        }
                    }
                }
                return false;
            } finally { CloseHandle(process); }
        }

        public void Dispose() {
            if (disposed) return;
            disposed = true;
            if (threadId != 0) PostThreadMessage(threadId, WM_QUIT, IntPtr.Zero, IntPtr.Zero);
            if (thread != null) thread.Join(500);
            IntPtr last = hook;
            hook = IntPtr.Zero;
            if (last != IntPtr.Zero) UnhookWindowsHookEx(last);   // a thread já soltou, ou não conseguiu a tempo
        }
    }
}
