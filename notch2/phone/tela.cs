// Capturador da tela do celular (CONTRATOS §9, "Ver a tela do PC"). Roda num processo à parte (tela.ps1, Windows PowerShell 5.1),
// aberto pela ponte; os quadros saem pelo stdout, NADA vai para o disco (nem imagem, nem log).
// Captura por GDI: StretchBlt HALFTONE + CAPTUREBLT da tela escolhida para uma DIB de 24 bits, o ponteiro desenhado por cima, JPEG em memória.
// Quem autoriza é o host: o arquivo <dados>\celular\tela.ativa ({ v: 1, sessao, tela, inicio, ate }) precisa existir, ser desta sessão e
// não ter vencido. O capturador confere a cada quadro e a cada 300 ms; sem ele (ou com modo-jogo.ativo, pai morto, 10 min de vida)
// responde STOP e sai.
// stdin  (texto ASCII, uma linha por pedido):  f <tela> <lado maior> <qualidade JPEG>   |   q (sair)
// stdout (cada resposta): etiqueta ASCII de 4 bytes + tamanho de 4 bytes (big-endian) + dados
//   JPEG = quadro novo (dados = o JPEG)      SAME = igual ao anterior (sem dados)       LOCK = PC bloqueado (sem dados)
//   STOP = autorização acabou, vou sair      ERRO = pedido ruim ou falha de captura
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

        const int LIFE_MAX_S = 600;       // vida máxima do processo (a sessão do celular é de 5 min)
        const int WATCH_MS = 300;         // a cada quanto confere a autorização, mesmo sem pedido de quadro
        const int SAME_MAX = 20;          // depois de tantos "igual" seguidos manda um JPEG de qualquer jeito (a amostra pode não ver uma mudança pequena)
        const int SIDE_MIN = 320, SIDE_MAX = 3840, QUALITY_MIN = 20, QUALITY_MAX = 90;
        const int LINE_MAX = 80;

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
        // "igual ao anterior"
        static uint lastHash;
        static string lastKey = "";
        static int sameCount;

        /// <summary>Roda o capturador até acabar. Devolve o código de saída (0 = saiu pelo motivo normal).</summary>
        public static int Run(string sessionId, string dataDir, int parentPid) {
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

            int errors = 0;
            while (true) {
                string line = ReadLine(stdin);
                if (line == null) return 0;                  // o pai fechou o stdin
                line = line.Trim();
                if (line == "q") return 0;
                int screen, side, quality;
                if (!ParseFrameRequest(line, out screen, out side, out quality)) { if (!Send("ERRO", null)) return 0; continue; }
                string answer;
                byte[] data;
                try { answer = Frame(screen, side, quality, out data); errors = 0; }
                catch (Exception) { answer = "ERRO"; data = null; errors++; }
                if (answer == "STOP") { StopNow(); return 0; }
                if (!Send(answer, data)) return 0;           // pipe quebrado = o pai se foi
                if (errors >= 5) return 1;                   // falhando sempre: sai (a ponte pode abrir outro)
            }
        }

        // ---------- pedido ----------

        static bool ParseFrameRequest(string line, out int screen, out int side, out int quality) {
            screen = 0; side = 0; quality = 0;
            string[] p = line.Split(' ');
            if (p.Length != 4 || p[0] != "f") return false;
            if (!int.TryParse(p[1], NumberStyles.None, CultureInfo.InvariantCulture, out screen) || screen > 7) return false;
            if (!int.TryParse(p[2], NumberStyles.None, CultureInfo.InvariantCulture, out side)) return false;
            if (!int.TryParse(p[3], NumberStyles.None, CultureInfo.InvariantCulture, out quality)) return false;
            side = Math.Max(SIDE_MIN, Math.Min(SIDE_MAX, side));
            quality = Math.Max(QUALITY_MIN, Math.Min(QUALITY_MAX, quality));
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

        /// <summary>null = pode capturar; senão o motivo de parar (só para depuração). `screen` = tela que o host autorizou.</summary>
        static string Authorized(out int screen) {
            screen = 0;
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
            return null;
        }

        static void Watch() {
            while (true) {
                Thread.Sleep(WATCH_MS);
                int screen;
                if (Authorized(out screen) != null) { StopNow(); return; }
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

        /// <summary>Um quadro: devolve a etiqueta (JPEG, SAME, LOCK, STOP ou ERRO) e os dados</summary>
        static string Frame(int screen, int side, int quality, out byte[] data) {
            data = null;
            int authScreen;
            if (Authorized(out authScreen) != null) return "STOP";
            if (screen != authScreen) return "ERRO";          // o host autorizou outra tela
            if (IsLocked()) return "LOCK";
            List<Mon> mons = ListMonitors();
            if (screen >= mons.Count) return "ERRO";
            RECT r = mons[screen].R;
            int sw = r.Right - r.Left, sh = r.Bottom - r.Top;
            if (sw <= 0 || sh <= 0) return "ERRO";
            double scale = Math.Min(1.0, (double)side / Math.Max(sw, sh));
            int dw = Math.Max(1, (int)Math.Round(sw * scale)), dh = Math.Max(1, (int)Math.Round(sh * scale));
            IntPtr screenDc = GetDC(IntPtr.Zero);
            if (screenDc == IntPtr.Zero) return "ERRO";
            try {
                EnsureDib(screenDc, dw, dh);
                SetStretchBltMode(memDc, HALFTONE);
                SetBrushOrgEx(memDc, 0, 0, IntPtr.Zero);
                if (!StretchBlt(memDc, 0, 0, dw, dh, screenDc, r.Left, r.Top, sw, sh, SRCCOPY | CAPTUREBLT)) return IsLocked() ? "LOCK" : "ERRO";
            } finally { ReleaseDC(IntPtr.Zero, screenDc); }
            DrawCursor(r, scale);

            string key = screen + "|" + dw + "x" + dh + "|" + quality;
            uint hash = SampleHash(dibStride * dh);
            if (key == lastKey && hash == lastHash && sameCount < SAME_MAX) { sameCount++; return "SAME"; }
            lastKey = key; lastHash = hash; sameCount = 0;

            using (Bitmap bmp = new Bitmap(dw, dh, dibStride, PixelFormat.Format24bppRgb, bits))
            using (MemoryStream ms = new MemoryStream(128 * 1024))
            using (EncoderParameters ep = new EncoderParameters(1)) {
                ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)quality);
                bmp.Save(ms, jpeg, ep);
                data = ms.ToArray();
            }
            return "JPEG";
        }
    }
}
