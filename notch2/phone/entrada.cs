// Injetor do touchpad e teclado do celular (CONTRATOS §9, "Touchpad e teclado"). Roda num processo à parte (entrada.ps1, Windows PowerShell 5.1),
// aberto pela ponte; sem captura de tela, sem GDI, sem disco. Só SendInput (nada de gancho nem de injeção em processo).
// Quem autoriza é o host: <dados>\celular\entrada.ativa ({ v: 1, sessao, inicio, ate, modo: "touchpad" }) precisa existir, ser desta sessão e não ter
// vencido. O injetor confere a cada comando e a cada 300 ms; sem ele (ou com modo-jogo.ativo, pai morto, 10 min de vida, 60 s sem comando) responde STOP e sai.
// stdin (texto ASCII, uma linha por comando):
//   m <dx> <dy>      move o ponteiro (relativo, -400 a 400 em cada eixo)      c l|r|m   clique (esquerdo, direito, do meio)
//   d l  /  u l      aperta / solta o botão esquerdo (arrastar)               w <dy>    roda vertical (-1200 a 1200; 120 = um dente)
//   h <dx>           roda horizontal (-1200 a 1200)
//   t <base64 utf8>  digita o texto como Unicode (KEYEVENTF_UNICODE; até 200 unidades; \n vira Enter, \t vira Tab, outro controle é recusado)
//   k <nome>         tecla da lista fixa (esc tab enter backspace delete up down left right home end pageup pagedown space f5 f11 alt+tab alt+f4)
//   q                sai
// stdout (cada resposta): etiqueta ASCII de 4 bytes + tamanho de 4 bytes (big-endian) + dados (o mesmo enquadramento do capturador da tela)
//   OKAY = feito   NEGA = recusado (dados = motivo ASCII: pedido, anticheat, falhou)   LIMI = ritmo alto demais   TRAV = PC bloqueado
//   STOP = autorização acabou ou o mouse/teclado do PC mexeram (dados = motivo ASCII), vou sair
// Cortes: o mouse ou o teclado FÍSICOS do PC mexendo (mais de 20 px de deslocamento do ponteiro, ou qualquer input do sistema que não foi meu) encerram a
// sessão na hora, soltando o botão que estiver apertado. Nunca injeta com anti-cheat (FACEIT, Gamers Club) nem em Modo Jogo. O texto digitado nunca vai a log nem a disco.
// Limites do Windows: não injeta em janela elevada (UIPI) nem na tela de UAC ou de bloqueio.
// C# 5 (Add-Type do PowerShell 5.1): sem ?., $"" e out var.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace Notch2.InputShare {
    public static class Injector {
        [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
        [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
        [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Explicit)] struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
        [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public INPUTUNION u; }

        [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint count, INPUT[] inputs, int size);
        [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT point);
        [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO info);
        [DllImport("user32.dll")] static extern uint MapVirtualKey(uint code, uint mapType);
        [DllImport("user32.dll", SetLastError = true)] static extern IntPtr OpenInputDesktop(int flags, bool inherit, int access);
        [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool GetUserObjectInformation(IntPtr obj, int index, StringBuilder buffer, int length, out int needed);
        [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
        [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr process, uint code);

        const int DESKTOP_READOBJECTS = 0x0001, UOI_NAME = 2;
        const int INPUT_MOUSE = 0, INPUT_KEYBOARD = 1;
        const uint MOUSEEVENTF_MOVE = 0x0001, MOUSEEVENTF_LEFTDOWN = 0x0002, MOUSEEVENTF_LEFTUP = 0x0004, MOUSEEVENTF_RIGHTDOWN = 0x0008, MOUSEEVENTF_RIGHTUP = 0x0010,
                   MOUSEEVENTF_MIDDLEDOWN = 0x0020, MOUSEEVENTF_MIDDLEUP = 0x0040, MOUSEEVENTF_WHEEL = 0x0800, MOUSEEVENTF_HWHEEL = 0x1000;
        const uint KEYEVENTF_EXTENDEDKEY = 0x0001, KEYEVENTF_KEYUP = 0x0002, KEYEVENTF_UNICODE = 0x0004;
        const int VK_MENU = 0x12;

        const int LIFE_MAX_S = 600;       // 10 min de vida do processo
        const int IDLE_MAX_S = 60;        // sem comando por tanto tempo, acaba
        const int WATCH_MS = 300;         // confere a autorização mesmo sem comando
        const int GUARD_MS = 25;          // confere input físico
        const int POS_TOLERANCE = 20;     // pixels de deslocamento do ponteiro que ainda contam como "é meu"
        const int ANTI_TTL_MS = 500;
        const int MOVE_MAX = 400, WHEEL_MAX = 1200, TEXT_UNITS_MAX = 200;
        const int RATE_MAX = 250, RATE_WINDOW_MS = 1000;
        const int LINE_MAX = 900;         // 200 unidades UTF-16 (até 600 bytes UTF-8) viram até 800 em base64
        const int TEXT_CHUNK = 40;

        static readonly object outLock = new object();
        static readonly object inputLock = new object();
        static readonly Stopwatch clock = Stopwatch.StartNew();
        static readonly Queue<long> rate = new Queue<long>();
        static Stream stdout;
        static string session, authFile, gameFlag;
        static Process parent;
        static Stopwatch life;
        static int stopped;
        static bool baselined, leftDown;
        static POINT expectedPos;
        static uint expectedInput;
        static long lastCommand;
        static long antiAt = -100000;
        static bool antiOn;

        /// <summary>Roda o injetor até acabar. Devolve o código de saída (0 = motivo normal).</summary>
        public static int Run(string sessionId, string dataDir, int parentPid) {
            session = sessionId;
            authFile = Path.Combine(Path.Combine(dataDir, "celular"), "entrada.ativa");
            gameFlag = Path.Combine(dataDir, "modo-jogo.ativo");
            life = Stopwatch.StartNew();
            lastCommand = clock.ElapsedMilliseconds;
            if (parentPid > 0) { try { parent = Process.GetProcessById(parentPid); } catch (Exception) { return 0; } }
            stdout = Console.OpenStandardOutput();
            Stream stdin = Console.OpenStandardInput();

            Thread watch = new Thread(Watch);
            watch.IsBackground = true;
            watch.Start();
            Thread guard = new Thread(Guard);
            guard.IsBackground = true;
            guard.Start();

            while (true) {
                string line = ReadLine(stdin);
                if (line == null) { Release(); return 0; }          // o pai fechou o stdin
                line = line.Trim();
                if (line == "q") { Release(); return 0; }
                byte[] reply;
                string tag = Command(line, out reply);
                if (tag == "STOP") { StopNow(reply == null ? "fim" : Encoding.ASCII.GetString(reply)); return 0; }
                if (!Send(tag, reply)) { Release(); return 0; }
            }
        }

        static string ReadLine(Stream input) {
            StringBuilder sb = new StringBuilder();
            bool tooLong = false;
            while (true) {
                int b = input.ReadByte();
                if (b < 0) return null;
                if (b == '\n') return tooLong ? "!" : sb.ToString();
                if (b == '\r') continue;
                if (sb.Length >= LINE_MAX) { tooLong = true; continue; }
                sb.Append((char)(b & 0x7f));
            }
        }

        // ---------- autorização ----------

        /// <summary>null = pode injetar; senão o motivo de parar</summary>
        static string Authorized() {
            if (life.Elapsed.TotalSeconds > LIFE_MAX_S) return "vida";
            if ((clock.ElapsedMilliseconds - Interlocked.Read(ref lastCommand)) > IDLE_MAX_S * 1000L) return "ocioso";
            if (parent != null) { try { if (parent.HasExited) return "pai"; } catch (Exception) { return "pai"; } }
            if (File.Exists(gameFlag)) return "jogo";
            string text;
            try {
                using (FileStream fs = new FileStream(authFile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) {
                    if (fs.Length > 1024) return "arquivo";
                    byte[] buf = new byte[fs.Length];
                    int n = 0;
                    while (n < buf.Length) { int r = fs.Read(buf, n, buf.Length - n); if (r <= 0) break; n += r; }
                    text = new UTF8Encoding(false).GetString(buf, 0, n).TrimStart('﻿');
                }
            } catch (Exception) { return "sumiu"; }
            Dictionary<string, object> obj;
            try { obj = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(text); } catch (Exception) { return "arquivo"; }
            if (obj == null) return "arquivo";
            object v, s, until, mode;
            if (!obj.TryGetValue("v", out v) || !(v is int) || (int)v != 1) return "arquivo";
            if (!obj.TryGetValue("sessao", out s) || !(s is string) || (string)s != session) return "outra-sessao";
            if (!obj.TryGetValue("modo", out mode) || !(mode is string) || (string)mode != "touchpad") return "arquivo";
            DateTime end;
            if (!obj.TryGetValue("ate", out until) || !(until is string) ||
                !DateTime.TryParse((string)until, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out end)) return "arquivo";
            if (DateTime.UtcNow >= end) return "vencida";
            return null;
        }

        static void Watch() {
            while (true) {
                Thread.Sleep(WATCH_MS);
                string why = Authorized();
                if (why != null) { StopNow(why); return; }
            }
        }

        /// <summary>Solta o botão apertado, avisa (se o pipe ainda existir) e encerra o processo. Só roda uma vez.
        /// TerminateProcess: o PowerShell, ao sair, espera a thread principal (parada na leitura do stdin) por alguns segundos.</summary>
        static void StopNow(string why) {
            if (Interlocked.Exchange(ref stopped, 1) != 0) return;
            Release();
            try { Send("STOP", Encoding.ASCII.GetBytes(why)); } catch (Exception) { }
            TerminateProcess(GetCurrentProcess(), 0);
            Environment.Exit(0);
        }

        /// <summary>Solta o botão esquerdo se um arrasto ficou aberto (nunca deixa o botão preso no PC)</summary>
        static void Release() {
            lock (inputLock) {
                if (!leftDown) return;
                leftDown = false;
                try { Inject(new INPUT[] { MouseEvent(MOUSEEVENTF_LEFTUP, 0) }); } catch (Exception) { }
            }
        }

        static bool Send(string tag, byte[] data) {
            lock (outLock) {
                try {
                    int len = data == null ? 0 : data.Length;
                    byte[] head = new byte[8];
                    for (int i = 0; i < 4; i++) head[i] = (byte)tag[i];
                    head[4] = (byte)(len >> 24); head[5] = (byte)(len >> 16); head[6] = (byte)(len >> 8); head[7] = (byte)len;
                    stdout.Write(head, 0, 8);
                    if (len > 0) stdout.Write(data, 0, len);
                    stdout.Flush();
                    return true;
                } catch (Exception) { return false; }
            }
        }

        // ---------- input físico ----------

        /// <summary>Mouse ou teclado do PC mexeram desde a minha última injeção? Chamar com inputLock</summary>
        static bool PhysicalMoved() {
            LASTINPUTINFO li = new LASTINPUTINFO();
            li.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
            POINT p;
            if (!GetLastInputInfo(ref li) || !GetCursorPos(out p)) return false;
            if (!baselined) { expectedInput = li.dwTime; expectedPos = p; baselined = true; return false; }
            bool moved = Math.Abs(p.X - expectedPos.X) > POS_TOLERANCE || Math.Abs(p.Y - expectedPos.Y) > POS_TOLERANCE;
            return moved || li.dwTime != expectedInput;
        }

        /// <summary>Depois de uma injeção: o input do sistema e o ponteiro de agora são "meus". Chamar com inputLock</summary>
        static void Rebase() {
            LASTINPUTINFO li = new LASTINPUTINFO();
            li.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
            POINT p;
            if (GetLastInputInfo(ref li)) expectedInput = li.dwTime;
            if (GetCursorPos(out p)) expectedPos = p;
            baselined = true;
        }

        static void Guard() {
            while (true) {
                Thread.Sleep(GUARD_MS);
                bool moved;
                lock (inputLock) { moved = PhysicalMoved(); }
                if (moved) { try { File.Delete(authFile); } catch (Exception) { } StopNow("fisico"); return; }
            }
        }

        // ---------- cortes e limites ----------

        static bool AntiCheatRunning(bool fresh) {
            // só para teste: com NOTCH_ENTRADA_ANTICHEAT_FALSO=1 finge anti-cheat rodando (só pode fazer RECUSAR; nunca libera nada)
            if (Environment.GetEnvironmentVariable("NOTCH_ENTRADA_ANTICHEAT_FALSO") == "1") return true;
            long now = clock.ElapsedMilliseconds;
            if (!fresh && now - antiAt < ANTI_TTL_MS) return antiOn;
            antiAt = now;
            bool on = false;
            Process[] all = null;
            try { all = Process.GetProcesses(); } catch (Exception) { return antiOn; }
            foreach (Process p in all) {
                try {
                    if (!on) {
                        string name = p.ProcessName;
                        if (name.StartsWith("faceit", StringComparison.OrdinalIgnoreCase) || name.StartsWith("gcac", StringComparison.OrdinalIgnoreCase)) on = true;
                    }
                } catch (Exception) { } finally { p.Dispose(); }
            }
            antiOn = on;
            return on;
        }

        static bool RateOk() {
            long now = clock.ElapsedMilliseconds;
            while (rate.Count > 0 && now - rate.Peek() >= RATE_WINDOW_MS) rate.Dequeue();
            if (rate.Count + 1 > RATE_MAX) return false;
            rate.Enqueue(now);
            return true;
        }

        static bool IsLocked() {
            IntPtr desk = OpenInputDesktop(0, false, DESKTOP_READOBJECTS);
            if (desk == IntPtr.Zero) return true;
            try {
                StringBuilder name = new StringBuilder(64);
                int needed;
                if (!GetUserObjectInformation(desk, UOI_NAME, name, name.Capacity * 2, out needed)) return true;
                return !string.Equals(name.ToString(), "Default", StringComparison.OrdinalIgnoreCase);
            } finally { CloseDesktop(desk); }
        }

        // ---------- injeção ----------

        static string Deny(out byte[] data, string reason) { data = Encoding.ASCII.GetBytes(reason); return "NEGA"; }

        /// <summary>Teclas aceitas (lista fixa): nome -> código virtual. Setas, Home, End, PageUp, PageDown e Delete são "estendidas"</summary>
        static bool TryKey(string name, out ushort vk, out bool extended) {
            vk = 0; extended = false;
            switch (name) {
                case "esc": vk = 0x1B; return true;
                case "tab": vk = 0x09; return true;
                case "enter": vk = 0x0D; return true;
                case "backspace": vk = 0x08; return true;
                case "space": vk = 0x20; return true;
                case "f5": vk = 0x74; return true;
                case "f11": vk = 0x7A; return true;
                case "delete": vk = 0x2E; extended = true; return true;
                case "left": vk = 0x25; extended = true; return true;
                case "up": vk = 0x26; extended = true; return true;
                case "right": vk = 0x27; extended = true; return true;
                case "down": vk = 0x28; extended = true; return true;
                case "home": vk = 0x24; extended = true; return true;
                case "end": vk = 0x23; extended = true; return true;
                case "pageup": vk = 0x21; extended = true; return true;
                case "pagedown": vk = 0x22; extended = true; return true;
            }
            return false;
        }

        static INPUT MouseEvent(uint flags, uint data) {
            INPUT i = new INPUT();
            i.type = INPUT_MOUSE;
            i.u.mi.dwFlags = flags;
            i.u.mi.mouseData = data;
            return i;
        }

        static INPUT MoveEvent(int dx, int dy) {
            INPUT i = MouseEvent(MOUSEEVENTF_MOVE, 0);
            i.u.mi.dx = dx;
            i.u.mi.dy = dy;
            return i;
        }

        static INPUT KeyEvent(ushort vk, ushort scan, uint flags) {
            INPUT i = new INPUT();
            i.type = INPUT_KEYBOARD;
            i.u.ki.wVk = vk;
            i.u.ki.wScan = scan;
            i.u.ki.dwFlags = flags;
            return i;
        }

        static bool Inject(INPUT[] events) {
            return SendInput((uint)events.Length, events, Marshal.SizeOf(typeof(INPUT))) == (uint)events.Length;
        }

        static bool ParseInt(string text, out int value) {
            return int.TryParse(text, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out value);
        }

        /// <summary>Texto -> unidades a digitar. \n vira Enter e \t vira Tab (marcados com '\n' e '\t'); outro controle, UTF-8 ruim ou texto grande = null</summary>
        static string DecodeText(string base64) {
            try {
                byte[] raw = Convert.FromBase64String(base64);
                if (raw.Length == 0 || raw.Length > TEXT_UNITS_MAX * 4) return null;
                string text = new UTF8Encoding(false, true).GetString(raw);
                if (text.Length == 0 || text.Length > TEXT_UNITS_MAX) return null;
                foreach (char ch in text) {
                    if (ch == '\n' || ch == '\t') continue;
                    if (ch < 0x20 || (ch >= 0x7f && ch <= 0x9f)) return null;
                }
                return text;
            } catch (Exception) { return null; }
        }

        /// <summary>Uma linha de comando -> etiqueta de resposta (OKAY, NEGA, LIMI, TRAV ou STOP) e dados</summary>
        static string Command(string line, out byte[] data) {
            data = null;
            string why = Authorized();
            if (why != null) { data = Encoding.ASCII.GetBytes(why); return "STOP"; }
            if (line.Length == 0 || line == "!") return Deny(out data, "pedido");
            string[] p = line.Split(' ');
            if (p[0].Length != 1 || "mcduwhtk".IndexOf(p[0][0]) < 0) return Deny(out data, "pedido");
            char cmd = p[0][0];
            // soltar o arrasto sempre pode (nunca deixa o botão preso), mesmo com anti-cheat ou bloqueio
            bool releasing = cmd == 'u';
            if (!releasing && AntiCheatRunning(cmd != 'm' && cmd != 'w' && cmd != 'h')) return Deny(out data, "anticheat");
            if (!releasing && IsLocked()) return "TRAV";

            int a = 0, b = 0;
            ushort vk = 0;
            bool extended = false, alt = false;
            string text = null;
            uint down = 0, up = 0;
            switch (cmd) {
                case 'm':
                    if (p.Length != 3 || !ParseInt(p[1], out a) || !ParseInt(p[2], out b) || Math.Abs(a) > MOVE_MAX || Math.Abs(b) > MOVE_MAX || (a == 0 && b == 0)) return Deny(out data, "pedido");
                    break;
                case 'c':
                    if (p.Length != 2) return Deny(out data, "pedido");
                    if (p[1] == "l") { down = MOUSEEVENTF_LEFTDOWN; up = MOUSEEVENTF_LEFTUP; }
                    else if (p[1] == "r") { down = MOUSEEVENTF_RIGHTDOWN; up = MOUSEEVENTF_RIGHTUP; }
                    else if (p[1] == "m") { down = MOUSEEVENTF_MIDDLEDOWN; up = MOUSEEVENTF_MIDDLEUP; }
                    else return Deny(out data, "pedido");
                    break;
                case 'd':
                case 'u':
                    if (p.Length != 2 || p[1] != "l") return Deny(out data, "pedido");
                    break;
                case 'w':
                case 'h':
                    if (p.Length != 2 || !ParseInt(p[1], out a) || a == 0 || Math.Abs(a) > WHEEL_MAX) return Deny(out data, "pedido");
                    break;
                case 't':
                    if (p.Length != 2) return Deny(out data, "pedido");
                    text = DecodeText(p[1]);
                    if (text == null) return Deny(out data, "pedido");
                    break;
                case 'k':
                    if (p.Length != 2) return Deny(out data, "pedido");
                    string key = p[1];
                    if (key == "alt+tab") { alt = true; key = "tab"; }
                    else if (key == "alt+f4") { alt = true; key = "f4"; }
                    if (key == "f4") { vk = 0x73; extended = false; }
                    else if (!TryKey(key, out vk, out extended)) return Deny(out data, "pedido");
                    break;
            }

            Interlocked.Exchange(ref lastCommand, clock.ElapsedMilliseconds);
            lock (inputLock) {
                if (PhysicalMoved()) { data = Encoding.ASCII.GetBytes("fisico"); return "STOP"; }   // o PC foi mexido: não injeta por cima
                if (!RateOk()) return "LIMI";
                switch (cmd) {
                    case 'm':
                        if (!Inject(new INPUT[] { MoveEvent(a, b) })) return Deny(out data, "falhou");
                        break;
                    case 'c':
                        if (!Inject(new INPUT[] { MouseEvent(down, 0) })) return Deny(out data, "falhou");
                        Thread.Sleep(20);
                        Inject(new INPUT[] { MouseEvent(up, 0) });
                        break;
                    case 'd':
                        if (!leftDown) {
                            if (!Inject(new INPUT[] { MouseEvent(MOUSEEVENTF_LEFTDOWN, 0) })) return Deny(out data, "falhou");
                            leftDown = true;
                        }
                        break;
                    case 'u':
                        if (leftDown) {
                            leftDown = false;
                            Inject(new INPUT[] { MouseEvent(MOUSEEVENTF_LEFTUP, 0) });
                        }
                        break;
                    case 'w':
                        if (!Inject(new INPUT[] { MouseEvent(MOUSEEVENTF_WHEEL, unchecked((uint)a)) })) return Deny(out data, "falhou");
                        break;
                    case 'h':
                        if (!Inject(new INPUT[] { MouseEvent(MOUSEEVENTF_HWHEEL, unchecked((uint)a)) })) return Deny(out data, "falhou");
                        break;
                    case 'k': {
                        ushort scan = (ushort)MapVirtualKey(vk, 0);
                        uint ext = extended ? KEYEVENTF_EXTENDEDKEY : 0;
                        ushort altScan = (ushort)MapVirtualKey(VK_MENU, 0);
                        List<INPUT> keys = new List<INPUT>();
                        if (alt) keys.Add(KeyEvent(VK_MENU, altScan, 0));
                        keys.Add(KeyEvent(vk, scan, ext));
                        keys.Add(KeyEvent(vk, scan, ext | KEYEVENTF_KEYUP));
                        if (alt) keys.Add(KeyEvent(VK_MENU, altScan, KEYEVENTF_KEYUP));
                        if (!Inject(keys.ToArray())) return Deny(out data, "falhou");
                        break;
                    }
                }
                Rebase();
            }
            if (cmd != 't') return "OKAY";

            // texto: em pedaços, soltando o inputLock entre eles; input físico no meio do texto interrompe (o que já foi digitado fica)
            int pos = 0;
            while (pos < text.Length) {
                int n = Math.Min(TEXT_CHUNK / 2, text.Length - pos);
                List<INPUT> events = new List<INPUT>();
                for (int i = 0; i < n; i++) {
                    char ch = text[pos + i];
                    if (ch == '\n' || ch == '\t') {
                        ushort tvk = (ushort)(ch == '\n' ? 0x0D : 0x09);
                        ushort tscan = (ushort)MapVirtualKey(tvk, 0);
                        events.Add(KeyEvent(tvk, tscan, 0));
                        events.Add(KeyEvent(tvk, tscan, KEYEVENTF_KEYUP));
                    } else {
                        events.Add(KeyEvent(0, ch, KEYEVENTF_UNICODE));
                        events.Add(KeyEvent(0, ch, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP));
                    }
                }
                lock (inputLock) {
                    if (pos > 0 && PhysicalMoved()) { data = Encoding.ASCII.GetBytes("fisico"); return "STOP"; }
                    if (!Inject(events.ToArray())) return Deny(out data, "falhou");
                    Rebase();
                }
                pos += n;
            }
            return "OKAY";
        }
    }
}
