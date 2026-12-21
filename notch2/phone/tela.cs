// Capturador da tela do celular (CONTRATOS §9, "Ver a tela do PC"). Roda num processo à parte (tela.ps1, Windows PowerShell 5.1),
// aberto pela ponte; os quadros saem pelo stdout, NADA vai para o disco (nem imagem, nem log).
// Captura por GDI: StretchBlt HALFTONE + CAPTUREBLT da tela escolhida para uma DIB de 24 bits, o ponteiro desenhado por cima, JPEG em memória.
// Quem autoriza é o host: o arquivo <dados>\celular\tela.ativa ({ v: 1, sessao, tela, inicio, ate }) precisa existir, ser desta sessão e
// não ter vencido. O capturador confere a cada quadro e a cada 300 ms; sem ele (ou com modo-jogo.ativo, pai morto, 10 min de vida)
// responde STOP e sai.
// stdin  (texto ASCII, uma linha por pedido):  f <tela> <lado maior> <qualidade JPEG> [<x> <y> <w> <h>]   |   q (sair)
//   x y w h (opcionais, inteiros de 0 a 10000 = fração da tela; w e h >= 500; x+w e y+h <= 10000) pedem só esse pedaço, reduzido para caber em <lado maior> (zoom nítido)
//   Controle (CONTRATOS §9, "Controlar a tela do PC"; só com "controle": true no tela.ativa, o ajuste do PC ligado e nada de jogo nem anti-cheat):
//     m <x> <y>        move o ponteiro; x e y de 0 a 10000 = fração do quadro da tela autorizada (0 = canto, 10000 = último pixel)
//     c l|r            clique esquerdo ou direito onde o ponteiro está          w <dy>  roda a roda (-1200 a 1200; 120 = um dente; negativo = para baixo)
//     t <base64 utf8>  digita o texto como Unicode (KEYEVENTF_UNICODE; até 1000 unidades, sem caractere de controle)
//     k <nome> [n]     tecla da lista fixa (enter backspace tab esc up down left right win delete home end pageup pagedown space f5 f11), n vezes (1 a 30)
//     k <combo>        combinação da lista fixa, um SendInput só com o modificador solto no fim (shift+tab alt+tab alt+f4 ctrl+a c v x z y f s w t l); não repete
//   Cada linha de controle tem UMA resposta de controle (etiquetas abaixo), na ordem em que chegaram.
// stdout (cada resposta): etiqueta ASCII de 4 bytes + tamanho de 4 bytes (big-endian) + dados
//   JPEG = quadro novo (dados = o JPEG)      SAME = igual ao anterior do mesmo tipo (inteiro ou recorte; sem dados)       LOCK = PC bloqueado (sem dados)
//   JPGR = quadro novo de um recorte (dados = x, y, w, h em uint16 big-endian, 8 bytes, e depois o JPEG)
//   STOP = autorização acabou, vou sair      ERRO = pedido ruim ou falha de captura
//   resposta ao controle:  OKAY = feito      NEGA = recusado (dados = motivo ASCII: controle, anticheat, pedido, falhou)
//   PAUS = você mexeu no mouse ou no teclado do PC: pausado por 3 s (dados = ms que faltam)      LIMI = mais de 30 eventos por segundo
//   TRAV = PC bloqueado ou tela segura (UAC, Ctrl+Alt+Del): sem controle
// Cortes só do controle: Esc no teclado físico (com o controle ligado) apaga o tela.ativa e encerra tudo (STOP); input local (mouse mexido ou tecla no PC)
// pausa o controle por 3 s. Nada de gancho nem de injeção em processo: só SetCursorPos e SendInput, e o texto digitado nunca vai a log nem a disco.
// Telas: índice 0 = a principal; as outras da esquerda para a direita (e de cima para baixo).
// C# 5 (Add-Type do PowerShell 5.1): sem ?., $"" e out var.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace Notch2.ScreenShare {
    public static class Capturer {
        [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
        [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
        [StructLayout(LayoutKind.Sequential)] struct CURSORINFO { public int cbSize; public int flags; public IntPtr hCursor; public POINT pt; }
        [StructLayout(LayoutKind.Sequential)] struct ICONINFO { public int fIcon; public int xHotspot; public int yHotspot; public IntPtr hbmMask; public IntPtr hbmColor; }
        [StructLayout(LayoutKind.Sequential)]
        struct BITMAPINFOHEADER {
            public int biSize; public int biWidth; public int biHeight; public short biPlanes; public short biBitCount;
            public int biCompression; public int biSizeImage; public int biXPelsPerMeter; public int biYPelsPerMeter; public int biClrUsed; public int biClrImportant;
        }
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct MONITORINFOEX {
            public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szDevice;
        }
        delegate bool MonitorEnumProc(IntPtr monitor, IntPtr hdc, ref RECT rect, IntPtr data);
        [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
        [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Explicit)] struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
        [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public INPUTUNION u; }

        [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
        [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonitorEnumProc callback, IntPtr data);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFOEX info);
        [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr hwnd);
        [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr hwnd, IntPtr dc);
        [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CURSORINFO info);
        [DllImport("user32.dll")] static extern bool DrawIconEx(IntPtr hdc, int x, int y, IntPtr icon, int cx, int cy, int step, IntPtr brush, int flags);
        [DllImport("user32.dll")] static extern bool GetIconInfo(IntPtr icon, out ICONINFO info);
        [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
        [DllImport("user32.dll", SetLastError = true)] static extern IntPtr OpenInputDesktop(int flags, bool inherit, int access);
        [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool GetUserObjectInformation(IntPtr obj, int index, StringBuilder buffer, int length, out int needed);
        [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
        [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
        [DllImport("gdi32.dll")] static extern IntPtr CreateDIBSection(IntPtr dc, ref BITMAPINFOHEADER info, uint usage, out IntPtr bits, IntPtr section, uint offset);
        [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr obj);
        [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
        [DllImport("gdi32.dll")] static extern int SetStretchBltMode(IntPtr dc, int mode);
        [DllImport("gdi32.dll")] static extern bool SetBrushOrgEx(IntPtr dc, int x, int y, IntPtr old);
        [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
        [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr process, uint code);
        [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint count, INPUT[] inputs, int size);
        [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT point);
        [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
        [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO info);
        [DllImport("user32.dll")] static extern uint MapVirtualKey(uint code, uint mapType);
        [DllImport("gdi32.dll")] static extern bool StretchBlt(IntPtr dst, int dx, int dy, int dw, int dh, IntPtr src, int sx, int sy, int sw, int sh, int rop);

        const int SRCCOPY = 0x00CC0020;
        const int CAPTUREBLT = 0x40000000;
        const int HALFTONE = 4;
        const int CURSOR_SHOWING = 1;
        const int DI_NORMAL = 3;
        const int SM_CXCURSOR = 13;
        const int DESKTOP_READOBJECTS = 1;
        const int UOI_NAME = 2;
        const uint MONITORINFOF_PRIMARY = 1;

        const int LIFE_MAX_S = 2100;      // vida máxima do processo: 35 min (a sessão do celular é de 5, 15 ou 30 min)
        const int WATCH_MS = 300;         // a cada quanto confere a autorização, mesmo sem pedido de quadro
        const int SAME_MAX = 20;          // depois de tantos "igual" seguidos manda um JPEG de qualquer jeito (a amostra pode não ver uma mudança pequena)
        const int SIDE_MIN = 320, SIDE_MAX = 3840, QUALITY_MIN = 20, QUALITY_MAX = 90;
        const int LINE_MAX = 3200;        // o maior pedido é o texto: 500 caracteres em UTF-8 viram até 2668 em base64

        // controle (mouse e teclado)
        const int INPUT_MOUSE = 0, INPUT_KEYBOARD = 1;
        const uint MOUSEEVENTF_LEFTDOWN = 0x0002, MOUSEEVENTF_LEFTUP = 0x0004, MOUSEEVENTF_RIGHTDOWN = 0x0008, MOUSEEVENTF_RIGHTUP = 0x0010, MOUSEEVENTF_WHEEL = 0x0800;
        const uint KEYEVENTF_EXTENDEDKEY = 0x0001, KEYEVENTF_KEYUP = 0x0002, KEYEVENTF_UNICODE = 0x0004;
        const int VK_ESCAPE = 0x1B;
        const ushort VK_SHIFT = 0x10, VK_CONTROL = 0x11, VK_MENU = 0x12;
        static ushort pendingMod;         // modificador apertado e ainda não solto (só dura o tempo de um SendInput; solto ao sair se sobrar)
        const int RATE_MAX = 30;          // eventos por segundo (cada tecla repetida conta uma vez)
        const int RATE_WINDOW_MS = 1000;
        const int PAUSE_MS = 3000;        // input local (mouse ou teclado do PC) pausa o controle remoto por tanto tempo
        const int GUARD_MS = 25;          // de quanto em quanto confere Esc e input local
        const int POS_TOLERANCE = 2;      // pixels de diferença que ainda contam como "o ponteiro está onde eu deixei"
        const int ANTI_TTL_MS = 500;      // vale a última conferência de anti-cheat (clique, texto e tecla sempre conferem de novo)
        const int FRACTION_MAX = 10000;
        const int REGION_MIN = 500;       // menor pedaço pedido: 5% da tela em cada lado
        // CAPTUREBLT inclui janelas em camadas, mas pode fazer o ponteiro piscar no PC. Só para teste: NOTCH_TELA_SEM_CAPTUREBLT=1 captura sem ele (o padrão não muda)
        static readonly int CAPTURE_ROP = SRCCOPY | (Environment.GetEnvironmentVariable("NOTCH_TELA_SEM_CAPTUREBLT") == "1" ? 0 : CAPTUREBLT);
        const int WHEEL_MAX = 1200;
        const int TEXT_UNITS_MAX = 1000;  // unidades UTF-16 (500 caracteres, mesmo com emoji)
        const int TEXT_CHUNK = 40;        // eventos enviados por SendInput; entre um pedaço e outro confere Esc e input local
        const int KEY_REPEAT_MAX = 30;

        static readonly object outLock = new object();
        static Stream stdout;
        static string session, authFile, gameFlag;
        static Process parent;
        static Stopwatch life;
        static int stopped;
        static ImageCodecInfo jpeg;
        static MonitorEnumProc monitorProc;

        // DIB reaproveitada enquanto o tamanho não muda
        static IntPtr memDc = IntPtr.Zero, dib = IntPtr.Zero, oldBitmap = IntPtr.Zero, bits = IntPtr.Zero;
        static int dibW, dibH, dibStride;
        // "igual ao anterior": um para o quadro inteiro e outro para o recorte (se alternam na corrente com zoom, e cada um só vale contra o pedido anterior dele)
        class SameState { public string Key = ""; public uint Hash; public int Count; }
        static readonly SameState sameFull = new SameState(), sameRegion = new SameState();

        /// <summary>Roda o capturador até acabar. Devolve o código de saída (0 = saiu pelo motivo normal).</summary>
        public static int Run(string sessionId, string dataDir, int parentPid) {
            try { return RunLoop(sessionId, dataDir, parentPid); }
            finally { if (pendingMod != 0) { try { ReleaseModifier(pendingMod); } catch (Exception) { } } }   // nunca sai com Ctrl, Alt ou Shift preso
        }

        static int RunLoop(string sessionId, string dataDir, int parentPid) {
            // primeira coisa: coordenadas em pixels físicos de cada tela (sem isso o Windows entrega pixels virtualizados)
            try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (Exception) { try { SetProcessDPIAware(); } catch (Exception) { } }
            session = sessionId;
            authFile = Path.Combine(Path.Combine(dataDir, "celular"), "tela.ativa");
            gameFlag = Path.Combine(dataDir, "modo-jogo.ativo");
            life = Stopwatch.StartNew();
            if (parentPid > 0) { try { parent = Process.GetProcessById(parentPid); } catch (Exception) { return 0; } }
            foreach (ImageCodecInfo c in ImageCodecInfo.GetImageEncoders()) { if (c.MimeType == "image/jpeg") jpeg = c; }
            if (jpeg == null) return 1;
            stdout = Console.OpenStandardOutput();
            Stream stdin = Console.OpenStandardInput();

            Thread watch = new Thread(Watch);
            watch.IsBackground = true;
            watch.Start();
            Thread guard = new Thread(Guard);
            guard.IsBackground = true;
            guard.Start();

            int errors = 0;
            while (true) {
                string line = ReadLine(stdin);
                if (line == null) return 0;                  // o pai fechou o stdin
                line = line.Trim();
                if (line == "q") return 0;
                if (IsInputLine(line)) {
                    byte[] reply;
                    string tag = Input(line, out reply);
                    if (tag == "STOP") { StopNow(); return 0; }
                    if (!Send(tag, reply)) return 0;
                    continue;
                }
                int screen, side, quality;
                int[] region;
                if (!ParseFrameRequest(line, out screen, out side, out quality, out region)) { if (!Send("ERRO", null)) return 0; continue; }
                string answer;
                byte[] data;
                try { answer = Frame(screen, side, quality, region, out data); errors = 0; }
                catch (Exception) { answer = "ERRO"; data = null; errors++; }
                if (answer == "STOP") { StopNow(); return 0; }
                if (!Send(answer, data)) return 0;           // pipe quebrado = o pai se foi
                if (errors >= 5) return 1;                   // falhando sempre: sai (a ponte pode abrir outro)
            }
        }

        // ---------- pedido ----------

        /// <summary>`f tela lado qualidade` (quadro inteiro; region = null) ou `f tela lado qualidade x y w h` (só um pedaço; region = {x, y, w, h}, frações de 0 a 10000 da tela)</summary>
        static bool ParseFrameRequest(string line, out int screen, out int side, out int quality, out int[] region) {
            screen = 0; side = 0; quality = 0; region = null;
            string[] p = line.Split(' ');
            if ((p.Length != 4 && p.Length != 8) || p[0] != "f") return false;
            if (!int.TryParse(p[1], NumberStyles.None, CultureInfo.InvariantCulture, out screen) || screen > 7) return false;
            if (!int.TryParse(p[2], NumberStyles.None, CultureInfo.InvariantCulture, out side)) return false;
            if (!int.TryParse(p[3], NumberStyles.None, CultureInfo.InvariantCulture, out quality)) return false;
            side = Math.Max(SIDE_MIN, Math.Min(SIDE_MAX, side));
            quality = Math.Max(QUALITY_MIN, Math.Min(QUALITY_MAX, quality));
            if (p.Length == 8) {
                int[] r = new int[4];
                for (int i = 0; i < 4; i++) {
                    if (!int.TryParse(p[4 + i], NumberStyles.None, CultureInfo.InvariantCulture, out r[i]) || r[i] > FRACTION_MAX) return false;
                }
                if (r[2] < REGION_MIN || r[3] < REGION_MIN || r[0] + r[2] > FRACTION_MAX || r[1] + r[3] > FRACTION_MAX) return false;
                region = r;
            }
            return true;
        }

        /// <summary>Linha de texto do stdin (até LINE_MAX bytes; linha maior vira "!" depois de descartada). null = fim do stdin.</summary>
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

        /// <summary>null = pode capturar; senão o motivo de parar (só para depuração). `screen` = tela que o host autorizou; `control` = o host também autorizou mouse e teclado.</summary>
        static string Authorized(out int screen, out bool control) {
            screen = 0;
            control = false;
            string why = AuthorizedFile(out screen, out control);
            NoteControl(why == null && control);
            return why;
        }

        static string AuthorizedFile(out int screen, out bool control) {
            screen = 0;
            control = false;
            if (life.Elapsed.TotalSeconds > LIFE_MAX_S) return "vida";
            if (parent != null) { try { if (parent.HasExited) return "pai"; } catch (Exception) { return "pai"; } }
            if (File.Exists(gameFlag)) return "jogo";
            string text;
            try {
                using (FileStream fs = new FileStream(authFile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) {
                    if (fs.Length > 2048) return "arquivo";
                    byte[] buf = new byte[fs.Length];
                    int n = 0;
                    while (n < buf.Length) { int r = fs.Read(buf, n, buf.Length - n); if (r <= 0) break; n += r; }
                    text = new UTF8Encoding(false).GetString(buf, 0, n).TrimStart('﻿');
                }
            } catch (Exception) { return "sumiu"; }
            Dictionary<string, object> obj;
            try { obj = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(text); } catch (Exception) { return "arquivo"; }
            if (obj == null) return "arquivo";
            object v, s, t, until;
            if (!obj.TryGetValue("v", out v) || !(v is int) || (int)v != 1) return "arquivo";
            if (!obj.TryGetValue("sessao", out s) || !(s is string) || (string)s != session) return "outra-sessao";
            if (!obj.TryGetValue("tela", out t) || !(t is int) || (int)t < 0 || (int)t > 7) return "arquivo";
            DateTime end;
            if (!obj.TryGetValue("ate", out until) || !(until is string) ||
                !DateTime.TryParse((string)until, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out end)) return "arquivo";
            if (DateTime.UtcNow >= end) return "vencida";
            screen = (int)t;
            object c;
            control = obj.TryGetValue("controle", out c) && c is bool && (bool)c;   // sem o campo (arquivo antigo) = só ver
            return null;
        }

        static void Watch() {
            while (true) {
                Thread.Sleep(WATCH_MS);
                int screen;
                bool control;
                if (Authorized(out screen, out control) != null) { StopNow(); return; }
            }
        }

        /// <summary>Avisa (se o pipe ainda existir) e encerra o processo na hora. Só roda uma vez.
        /// TerminateProcess em vez de Environment.Exit: o PowerShell, ao sair, espera a thread principal (parada na leitura do stdin) por alguns segundos.</summary>
        static void StopNow() {
            if (Interlocked.Exchange(ref stopped, 1) != 0) return;
            try { Send("STOP", null); } catch (Exception) { }
            TerminateProcess(GetCurrentProcess(), 0);
            Environment.Exit(0);
        }

        // ---------- saída ----------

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

        // ---------- controle (mouse e teclado) ----------

        static readonly Stopwatch clock = Stopwatch.StartNew();
        static readonly object inputLock = new object();          // injeção, conferência de input local e linha de base: um de cada vez
        static volatile bool controlActive;                       // o tela.ativa pede controle (visto na última conferência)
        static volatile bool cut;                                 // Esc físico: nada mais é injetado
        static bool baselined;
        static POINT expectedPos;                                 // onde o ponteiro deve estar (o que injetei por último)
        static uint expectedInput;                                // o "último input do sistema" (GetLastInputInfo) logo depois da minha última injeção
        static long pausedUntil;                                  // ms do relógio: até quando o input local pausa o controle
        static long escGuardUntil;                                // ms do relógio: até quando o Esc é meu (Interlocked)
        static readonly Queue<long> rate = new Queue<long>();     // instantes (ms) dos eventos da última janela
        static long antiAt = -100000;
        static bool antiOn;

        /// <summary>Liga e desliga o vigia do controle conforme o que o tela.ativa diz</summary>
        static void NoteControl(bool on) {
            if (on == controlActive) return;
            if (on) GetAsyncKeyState(VK_ESCAPE);                  // joga fora o "apertada desde a última consulta" de antes de o controle ligar
            else lock (inputLock) { baselined = false; }
            controlActive = on;
        }

        static bool IsInputLine(string line) {
            if (line.Length == 0) return false;
            char c = line[0];
            return (c == 'm' || c == 'c' || c == 'w' || c == 't' || c == 'k') && (line.Length == 1 || line[1] == ' ');
        }

        /// <summary>Mouse ou teclado do PC mexeram desde a minha última injeção? Chamar com inputLock. Quem mexeu pausa o controle por PAUSE_MS</summary>
        static bool CheckLocal() {
            LASTINPUTINFO li = new LASTINPUTINFO();
            li.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
            POINT p;
            if (!GetLastInputInfo(ref li) || !GetCursorPos(out p)) return false;
            if (!baselined) { expectedInput = li.dwTime; expectedPos = p; baselined = true; return false; }
            bool moved = Math.Abs(p.X - expectedPos.X) > POS_TOLERANCE || Math.Abs(p.Y - expectedPos.Y) > POS_TOLERANCE;
            if (li.dwTime == expectedInput && !moved) return false;
            pausedUntil = clock.ElapsedMilliseconds + PAUSE_MS;
            expectedInput = li.dwTime;
            expectedPos = p;
            return true;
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

        /// <summary>Vigia de 25 ms enquanto o controle está ligado: Esc no teclado físico corta tudo na hora; mouse ou teclado do PC pausam o controle</summary>
        static void Guard() {
            while (true) {
                Thread.Sleep(GUARD_MS);
                short esc = GetAsyncKeyState(VK_ESCAPE);          // sempre consulta (limpa o "apertada desde...")
                if (!controlActive) continue;
                if ((esc & 0x8001) != 0 && clock.ElapsedMilliseconds >= Interlocked.Read(ref escGuardUntil)) { CutEsc(); return; }
                lock (inputLock) { CheckLocal(); }
            }
        }

        /// <summary>Esc físico: apaga o tela.ativa (o host e a ponte veem o corte) e encerra o capturador</summary>
        static void CutEsc() {
            cut = true;
            try { File.Delete(authFile); } catch (Exception) { }
            StopNow();
        }

        /// <summary>FACEIT ou Gamers Club rodando? (nunca injeta com anti-cheat). `fresh` ignora a conferência dos últimos 500 ms</summary>
        static bool AntiCheatRunning(bool fresh) {
            // só para teste: com NOTCH_TELA_ANTICHEAT_FALSO=1 finge anti-cheat rodando (só pode fazer RECUSAR; nunca libera nada)
            if (Environment.GetEnvironmentVariable("NOTCH_TELA_ANTICHEAT_FALSO") == "1") return true;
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

        /// <summary>No máximo RATE_MAX eventos por segundo; `weight` = quantos eventos o pedido conta. Aceitar grava, recusar não grava</summary>
        static bool RateOk(int weight) {
            long now = clock.ElapsedMilliseconds;
            while (rate.Count > 0 && now - rate.Peek() >= RATE_WINDOW_MS) rate.Dequeue();
            if (rate.Count + weight > RATE_MAX) return false;
            for (int i = 0; i < weight; i++) rate.Enqueue(now);
            return true;
        }

        static string Deny(out byte[] data, string reason) { data = Encoding.ASCII.GetBytes(reason); return "NEGA"; }

        /// <summary>Teclas aceitas (lista fixa): nome -> código virtual. As setas e a Win são teclas "estendidas"</summary>
        static bool TryKey(string name, out ushort vk, out bool extended) {
            vk = 0; extended = false;
            switch (name) {
                case "enter": vk = 0x0D; return true;
                case "backspace": vk = 0x08; return true;
                case "tab": vk = 0x09; return true;
                case "esc": vk = 0x1B; return true;
                case "left": vk = 0x25; extended = true; return true;
                case "up": vk = 0x26; extended = true; return true;
                case "right": vk = 0x27; extended = true; return true;
                case "down": vk = 0x28; extended = true; return true;
                case "win": vk = 0x5B; extended = true; return true;
                case "delete": vk = 0x2E; extended = true; return true;
                case "home": vk = 0x24; extended = true; return true;
                case "end": vk = 0x23; extended = true; return true;
                case "pageup": vk = 0x21; extended = true; return true;
                case "pagedown": vk = 0x22; extended = true; return true;
                case "space": vk = 0x20; return true;
                case "f5": vk = 0x74; return true;
                case "f11": vk = 0x7A; return true;
            }
            return false;
        }

        /// <summary>Combinações aceitas (lista fixa): nome -> modificador + tecla. Sem Win+qualquer coisa e sem Ctrl+Alt+Del</summary>
        static bool TryCombo(string name, out ushort mod, out ushort vk) {
            mod = 0; vk = 0;
            switch (name) {
                case "shift+tab": mod = VK_SHIFT; vk = 0x09; return true;
                case "alt+tab": mod = VK_MENU; vk = 0x09; return true;
                case "alt+f4": mod = VK_MENU; vk = 0x73; return true;
                case "ctrl+a": mod = VK_CONTROL; vk = 0x41; return true;
                case "ctrl+c": mod = VK_CONTROL; vk = 0x43; return true;
                case "ctrl+v": mod = VK_CONTROL; vk = 0x56; return true;
                case "ctrl+x": mod = VK_CONTROL; vk = 0x58; return true;
                case "ctrl+z": mod = VK_CONTROL; vk = 0x5A; return true;
                case "ctrl+y": mod = VK_CONTROL; vk = 0x59; return true;
                case "ctrl+f": mod = VK_CONTROL; vk = 0x46; return true;
                case "ctrl+s": mod = VK_CONTROL; vk = 0x53; return true;
                case "ctrl+w": mod = VK_CONTROL; vk = 0x57; return true;
                case "ctrl+t": mod = VK_CONTROL; vk = 0x54; return true;
                case "ctrl+l": mod = VK_CONTROL; vk = 0x4C; return true;
            }
            return false;
        }

        /// <summary>Solta um modificador (usado se o SendInput da combinação falhar no meio, e ao sair)</summary>
        static void ReleaseModifier(ushort mod) {
            Inject(new INPUT[] { KeyEvent(mod, (ushort)MapVirtualKey(mod, 0), KEYEVENTF_KEYUP) });
        }

        /// <summary>Combinação = UM SendInput (modificador, tecla, tecla solta, modificador solto); `pendingMod` guarda o modificador até a sequência fechar</summary>
        static bool InjectCombo(ushort mod, ushort vk) {
            ushort modScan = (ushort)MapVirtualKey(mod, 0);
            ushort scan = (ushort)MapVirtualKey(vk, 0);
            pendingMod = mod;
            bool ok = Inject(new INPUT[] { KeyEvent(mod, modScan, 0), KeyEvent(vk, scan, 0), KeyEvent(vk, scan, KEYEVENTF_KEYUP), KeyEvent(mod, modScan, KEYEVENTF_KEYUP) });
            if (!ok) ReleaseModifier(mod);
            pendingMod = 0;
            return ok;
        }

        static INPUT MouseEvent(uint flags, uint data) {
            INPUT i = new INPUT();
            i.type = INPUT_MOUSE;
            i.u.mi.dwFlags = flags;
            i.u.mi.mouseData = data;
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

        static bool ParseInt(string text, bool signed, out int value) {
            return int.TryParse(text, signed ? NumberStyles.AllowLeadingSign : NumberStyles.None, CultureInfo.InvariantCulture, out value);
        }

        /// <summary>Texto -> eventos Unicode (uma tecla apertada e solta por unidade UTF-16). null = texto não aceito (grande, com caractere de controle ou UTF-8 ruim)</summary>
        static string DecodeText(string base64) {
            try {
                byte[] raw = Convert.FromBase64String(base64);
                if (raw.Length == 0 || raw.Length > TEXT_UNITS_MAX * 4) return null;
                string text = new UTF8Encoding(false, true).GetString(raw);
                if (text.Length == 0 || text.Length > TEXT_UNITS_MAX) return null;
                foreach (char ch in text) { if (ch < 0x20 || (ch >= 0x7f && ch <= 0x9f)) return null; }
                return text;
            } catch (Exception) { return null; }
        }

        /// <summary>Uma linha de controle -> etiqueta de resposta (OKAY, NEGA, PAUS, LIMI, TRAV ou STOP) e dados. Só mexe no PC com tudo autorizado</summary>
        static string Input(string line, out byte[] data) {
            data = null;
            int screen;
            bool control;
            if (Authorized(out screen, out control) != null) return "STOP";   // jogo, arquivo sumido, vencido, outra sessão...
            if (!control || cut) return Deny(out data, "controle");
            string[] p = line.Split(' ');
            char cmd = p[0][0];
            if (AntiCheatRunning(cmd != 'm' && cmd != 'w')) return Deny(out data, "anticheat");
            if (IsLocked()) return "TRAV";

            // confere o pedido inteiro antes de mexer em qualquer coisa
            int x = 0, y = 0, dy = 0, count = 1;
            ushort vk = 0, mod = 0;
            bool extended = false, right = false;
            string text = null;
            switch (cmd) {
                case 'm':
                    if (p.Length != 3 || !ParseInt(p[1], false, out x) || !ParseInt(p[2], false, out y) || x > FRACTION_MAX || y > FRACTION_MAX) return Deny(out data, "pedido");
                    break;
                case 'c':
                    if (p.Length != 2 || (p[1] != "l" && p[1] != "r")) return Deny(out data, "pedido");
                    right = p[1] == "r";
                    break;
                case 'w':
                    if (p.Length != 2 || !ParseInt(p[1], true, out dy) || dy == 0 || dy < -WHEEL_MAX || dy > WHEEL_MAX) return Deny(out data, "pedido");
                    break;
                case 't':
                    if (p.Length != 2) return Deny(out data, "pedido");
                    text = DecodeText(p[1]);
                    if (text == null) return Deny(out data, "pedido");
                    break;
                case 'k':
                    if (p.Length < 2 || p.Length > 3) return Deny(out data, "pedido");
                    if (p[1].IndexOf('+') >= 0) {
                        if (p.Length != 2 || !TryCombo(p[1], out mod, out vk)) return Deny(out data, "pedido");   // combinação não repete
                        break;
                    }
                    if (!TryKey(p[1], out vk, out extended)) return Deny(out data, "pedido");
                    if (p.Length == 3 && (!ParseInt(p[2], false, out count) || count < 1 || count > KEY_REPEAT_MAX)) return Deny(out data, "pedido");
                    break;
            }

            lock (inputLock) {
                CheckLocal();                                      // quem mexeu no PC agora pausa já
                long now = clock.ElapsedMilliseconds;
                if (now < pausedUntil) { data = Encoding.ASCII.GetBytes((pausedUntil - now).ToString(CultureInfo.InvariantCulture)); return "PAUS"; }
                if (!RateOk(cmd == 'k' ? count : 1)) return "LIMI";
                switch (cmd) {
                    case 'm': {
                        List<Mon> mons = ListMonitors();
                        if (screen >= mons.Count) return Deny(out data, "falhou");
                        RECT r = mons[screen].R;
                        int px = r.Left + (int)Math.Round(x / (double)FRACTION_MAX * (r.Right - r.Left - 1));
                        int py = r.Top + (int)Math.Round(y / (double)FRACTION_MAX * (r.Bottom - r.Top - 1));
                        if (!SetCursorPos(px, py)) return Deny(out data, "falhou");
                        break;
                    }
                    case 'c':
                        if (!Inject(new INPUT[] { MouseEvent(right ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_LEFTDOWN, 0) })) return Deny(out data, "falhou");
                        Thread.Sleep(20);
                        Inject(new INPUT[] { MouseEvent(right ? MOUSEEVENTF_RIGHTUP : MOUSEEVENTF_LEFTUP, 0) });
                        break;
                    case 'w':
                        if (!Inject(new INPUT[] { MouseEvent(MOUSEEVENTF_WHEEL, unchecked((uint)dy)) })) return Deny(out data, "falhou");
                        break;
                    case 'k': {
                        if (vk == VK_ESCAPE) Interlocked.Exchange(ref escGuardUntil, now + 250);   // este Esc é do celular, não corta
                        if (mod != 0) {
                            if (!InjectCombo(mod, vk)) return Deny(out data, "falhou");
                            break;
                        }
                        ushort scan = (ushort)MapVirtualKey(vk, 0);
                        uint ext = extended ? KEYEVENTF_EXTENDEDKEY : 0;
                        for (int i = 0; i < count; i++) {
                            if (!Inject(new INPUT[] { KeyEvent(vk, scan, ext), KeyEvent(vk, scan, ext | KEYEVENTF_KEYUP) })) return Deny(out data, "falhou");
                        }
                        break;
                    }
                }
                Rebase();
            }
            if (cmd != 't') return "OKAY";

            // texto: em pedaços, soltando o inputLock entre eles; Esc físico ou input local no meio do texto interrompe (o que já foi digitado fica)
            int pos = 0;
            while (pos < text.Length) {
                int n = Math.Min(TEXT_CHUNK / 2, text.Length - pos);
                INPUT[] events = new INPUT[n * 2];
                for (int i = 0; i < n; i++) {
                    events[i * 2] = KeyEvent(0, text[pos + i], KEYEVENTF_UNICODE);
                    events[i * 2 + 1] = KeyEvent(0, text[pos + i], KEYEVENTF_UNICODE | KEYEVENTF_KEYUP);
                }
                lock (inputLock) {
                    if (cut) return Deny(out data, "controle");
                    if (pos > 0 && CheckLocal()) { data = Encoding.ASCII.GetBytes(PAUSE_MS.ToString(CultureInfo.InvariantCulture)); return "PAUS"; }
                    if (!Inject(events)) return Deny(out data, "falhou");
                    Rebase();
                }
                pos += n;
            }
            return "OKAY";
        }

        // ---------- captura ----------

        class Mon { public RECT R; public bool Primary; }

        /// <summary>Telas: a principal primeiro, as outras da esquerda para a direita</summary>
        static List<Mon> ListMonitors() {
            List<Mon> list = new List<Mon>();
            monitorProc = delegate (IntPtr h, IntPtr hdc, ref RECT r, IntPtr d) {
                MONITORINFOEX mi = new MONITORINFOEX();
                mi.cbSize = Marshal.SizeOf(typeof(MONITORINFOEX));
                if (!GetMonitorInfo(h, ref mi)) return true;
                Mon m = new Mon();
                m.R = mi.rcMonitor;
                m.Primary = (mi.dwFlags & MONITORINFOF_PRIMARY) != 0;
                list.Add(m);
                return true;
            };
            EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, monitorProc, IntPtr.Zero);
            GC.KeepAlive(monitorProc);
            list.Sort(delegate (Mon a, Mon b) {
                if (a.Primary != b.Primary) return a.Primary ? -1 : 1;
                return a.R.Left != b.R.Left ? a.R.Left.CompareTo(b.R.Left) : a.R.Top.CompareTo(b.R.Top);
            });
            return list;
        }

        /// <summary>A mesa que recebe o teclado não é a "Default" (tela de bloqueio, UAC, protetor de tela) ou nem dá para abrir</summary>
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

        static void EnsureDib(IntPtr screenDc, int w, int h) {
            if (memDc != IntPtr.Zero && dibW == w && dibH == h) return;
            if (memDc != IntPtr.Zero) {
                SelectObject(memDc, oldBitmap);
                DeleteObject(dib);
                DeleteDC(memDc);
                memDc = IntPtr.Zero; dib = IntPtr.Zero; bits = IntPtr.Zero;
            }
            BITMAPINFOHEADER bi = new BITMAPINFOHEADER();
            bi.biSize = Marshal.SizeOf(typeof(BITMAPINFOHEADER));
            bi.biWidth = w; bi.biHeight = -h;   // altura negativa = de cima para baixo
            bi.biPlanes = 1; bi.biBitCount = 24; bi.biCompression = 0;
            IntPtr b;
            IntPtr bmp = CreateDIBSection(screenDc, ref bi, 0, out b, IntPtr.Zero, 0);
            if (bmp == IntPtr.Zero || b == IntPtr.Zero) throw new InvalidOperationException("dib");
            IntPtr dc = CreateCompatibleDC(screenDc);
            if (dc == IntPtr.Zero) { DeleteObject(bmp); throw new InvalidOperationException("dc"); }
            oldBitmap = SelectObject(dc, bmp);
            memDc = dc; dib = bmp; bits = b; dibW = w; dibH = h; dibStride = ((w * 3 + 3) / 4) * 4;
        }

        /// <summary>Desenha o ponteiro do mouse (a captura por GDI não o traz)</summary>
        static void DrawCursor(RECT src, double scale) {
            CURSORINFO ci = new CURSORINFO();
            ci.cbSize = Marshal.SizeOf(typeof(CURSORINFO));
            if (!GetCursorInfo(ref ci) || (ci.flags & CURSOR_SHOWING) == 0 || ci.hCursor == IntPtr.Zero) return;
            if (ci.pt.X < src.Left || ci.pt.X >= src.Right || ci.pt.Y < src.Top || ci.pt.Y >= src.Bottom) return;
            int hotX = 0, hotY = 0;
            ICONINFO ii;
            if (GetIconInfo(ci.hCursor, out ii)) {
                hotX = ii.xHotspot; hotY = ii.yHotspot;
                if (ii.hbmMask != IntPtr.Zero) DeleteObject(ii.hbmMask);
                if (ii.hbmColor != IntPtr.Zero) DeleteObject(ii.hbmColor);
            }
            int native = GetSystemMetrics(SM_CXCURSOR);
            if (native <= 0) native = 32;
            int size = Math.Max(12, (int)Math.Round(native * scale));
            int x = (int)Math.Round((ci.pt.X - src.Left - hotX) * scale);
            int y = (int)Math.Round((ci.pt.Y - src.Top - hotY) * scale);
            DrawIconEx(memDc, x, y, ci.hCursor, size, size, 0, IntPtr.Zero, DI_NORMAL);
        }

        /// <summary>FNV-1a de 1 byte a cada 64 da imagem (é o "igual ao anterior": barato e basta para ver a tela parada)</summary>
        static uint SampleHash(int length) {
            uint h = 2166136261;
            for (int i = 0; i < length; i += 64) h = (h ^ Marshal.ReadByte(bits, i)) * 16777619;
            return h;
        }

        /// <summary>Um quadro: devolve a etiqueta (JPEG, JPGR, SAME, LOCK, STOP ou ERRO) e os dados.
        /// `region` (x, y, w, h de 0 a 10000 da tela) pede só o pedaço, reduzido para caber em `side`: a etiqueta é JPGR e os dados = 8 bytes (x, y, w, h em uint16 big-endian) + o JPEG</summary>
        static string Frame(int screen, int side, int quality, int[] region, out byte[] data) {
            data = null;
            int authScreen;
            bool authControl;
            if (Authorized(out authScreen, out authControl) != null) return "STOP";
            if (screen != authScreen) return "ERRO";          // o host autorizou outra tela
            if (IsLocked()) return "LOCK";
            List<Mon> mons = ListMonitors();
            if (screen >= mons.Count) return "ERRO";
            RECT r = mons[screen].R;
            int sw = r.Right - r.Left, sh = r.Bottom - r.Top;
            if (sw <= 0 || sh <= 0) return "ERRO";
            // pedaço da tela que vai para a imagem (em pixels da tela): ela toda ou só o recorte
            RECT src = r;
            int srcW = sw, srcH = sh;
            string regionKey = "";
            if (region != null) {
                int left = (int)Math.Round((double)sw * region[0] / FRACTION_MAX), top = (int)Math.Round((double)sh * region[1] / FRACTION_MAX);
                srcW = Math.Max(1, (int)Math.Round((double)sw * region[2] / FRACTION_MAX));
                srcH = Math.Max(1, (int)Math.Round((double)sh * region[3] / FRACTION_MAX));
                left = Math.Max(0, Math.Min(sw - srcW, left));
                top = Math.Max(0, Math.Min(sh - srcH, top));
                src.Left = r.Left + left; src.Top = r.Top + top; src.Right = src.Left + srcW; src.Bottom = src.Top + srcH;
                regionKey = "|" + region[0] + "," + region[1] + "," + region[2] + "," + region[3];
            }
            double scale = Math.Min(1.0, (double)side / Math.Max(srcW, srcH));
            int dw = Math.Max(1, (int)Math.Round(srcW * scale)), dh = Math.Max(1, (int)Math.Round(srcH * scale));
            IntPtr screenDc = GetDC(IntPtr.Zero);
            if (screenDc == IntPtr.Zero) return "ERRO";
            try {
                EnsureDib(screenDc, dw, dh);
                SetStretchBltMode(memDc, HALFTONE);
                SetBrushOrgEx(memDc, 0, 0, IntPtr.Zero);
                if (!StretchBlt(memDc, 0, 0, dw, dh, screenDc, src.Left, src.Top, srcW, srcH, CAPTURE_ROP)) return IsLocked() ? "LOCK" : "ERRO";
            } finally { ReleaseDC(IntPtr.Zero, screenDc); }
            DrawCursor(src, scale);

            string key = screen + "|" + dw + "x" + dh + "|" + quality + regionKey;
            uint hash = SampleHash(dibStride * dh);
            SameState same = region != null ? sameRegion : sameFull;
            if (key == same.Key && hash == same.Hash && same.Count < SAME_MAX) { same.Count++; return "SAME"; }
            same.Key = key; same.Hash = hash; same.Count = 0;

            using (Bitmap bmp = new Bitmap(dw, dh, dibStride, PixelFormat.Format24bppRgb, bits))
            using (MemoryStream ms = new MemoryStream(128 * 1024))
            using (EncoderParameters ep = new EncoderParameters(1)) {
                if (region != null) {
                    for (int i = 0; i < 4; i++) { ms.WriteByte((byte)(region[i] >> 8)); ms.WriteByte((byte)region[i]); }
                }
                ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)quality);
                bmp.Save(ms, jpeg, ep);
                data = ms.ToArray();
            }
            return region != null ? "JPGR" : "JPEG";
        }
    }
}
