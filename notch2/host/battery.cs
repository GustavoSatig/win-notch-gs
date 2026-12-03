// Bateria dos acessórios sem fio (receptor USB 2.4 GHz), lida direto pelo HID, só com pedidos de leitura:
// - Razer mouse/teclado: pedido de 90 bytes do protocolo Razer (classe 0x07: 0x80 = nível 0-255, 0x84 = carregando)
// - Razer fone (Barracuda X 2.4, BlackShark V2 Pro): protocolo "PA" (report 0x02, 64 bytes: 0x21 = nível 0-100, 0x2A = carregando)
// - GameSir Nova (receptor): consulta de informações do aparelho (report 0x00: 01 01; resposta byte 18 = nível, 0xFF = carregando)
// Aparelho desligado ou sem resposta não entra na lista. Compila no Add-Type do PowerShell 5.1 (C# 5).
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32.SafeHandles;

namespace Notch2.Battery {
    public class Device {
        public string Id;
        public string Name;
        public string Kind;      // mouse | keyboard | headset | controller
        public int Level;        // 0-100; -1 = carregando sem nível conhecido
        public bool Charging;
    }

    public static class Reader {
        [DllImport("hid.dll")] static extern void HidD_GetHidGuid(out Guid g);
        [DllImport("hid.dll")] static extern bool HidD_GetAttributes(SafeFileHandle h, ref ATTR a);
        [DllImport("hid.dll")] static extern bool HidD_GetPreparsedData(SafeFileHandle h, out IntPtr p);
        [DllImport("hid.dll")] static extern bool HidD_FreePreparsedData(IntPtr p);
        [DllImport("hid.dll")] static extern int HidP_GetCaps(IntPtr p, out CAPS c);
        [DllImport("hid.dll")] static extern bool HidD_SetFeature(SafeFileHandle h, byte[] b, int len);
        [DllImport("hid.dll")] static extern bool HidD_GetFeature(SafeFileHandle h, byte[] b, int len);
        [DllImport("hid.dll", CharSet = CharSet.Unicode)] static extern bool HidD_GetProductString(SafeFileHandle h, StringBuilder s, int len);
        [DllImport("setupapi.dll")] static extern IntPtr SetupDiGetClassDevs(ref Guid g, IntPtr e, IntPtr w, int f);
        [DllImport("setupapi.dll")] static extern bool SetupDiEnumDeviceInterfaces(IntPtr s, IntPtr d, ref Guid g, int i, ref SP_DID data);
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode)] static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr s, ref SP_DID data, IntPtr detail, int size, out int req, IntPtr di);
        [DllImport("setupapi.dll")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr s);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern SafeFileHandle CreateFile(string n, uint a, uint s, IntPtr sa, uint c, uint f, IntPtr t);
        [StructLayout(LayoutKind.Sequential)] struct SP_DID { public int cbSize; public Guid g; public int f; public IntPtr r; }
        [StructLayout(LayoutKind.Sequential)] struct ATTR { public int Size; public ushort Vid, Pid, Ver; }
        [StructLayout(LayoutKind.Sequential)] struct CAPS {
            public ushort Usage, UsagePage, InLen, OutLen, FeatLen;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 17)] public ushort[] Reserved;
            public ushort a, b, c, d, e, f, g, h, i, j;
        }

        const ushort RAZER = 0x1532, GAMESIR = 0x3537;
        static readonly HashSet<ushort> RAZER_PA_HEADSETS = new HashSet<ushort> { 0x0550, 0x0555, 0x0556 };   // Barracuda X 2.4, BlackShark V2 Pro
        static readonly Dictionary<ushort, string> GAMESIR_NOVA = new Dictionary<ushort, string> {
            { 0x1098, "GameSir Nova" },          // receptor com o controle ligado (desligado, o receptor muda de id)
            { 0x100F, "GameSir Nova 2 Lite" },   // no cabo
            { 0x1040, "GameSir Nova Lite 2" },
        };
        static readonly Dictionary<string, int> lastLevel = new Dictionary<string, int>();   // GameSir carregando não manda o nível
        // Aparelho que não respondeu uma vez (mouse parado "dormindo", rádio ocupado) continua com o último valor por mais uma leitura
        const int MISSES_ALLOWED = 1;
        static readonly Dictionary<string, Device> lastSeen = new Dictionary<string, Device>();
        static readonly Dictionary<string, int> misses = new Dictionary<string, int>();

        class Col { public string Path, Product; public ushort Vid, Pid, Page, Usage, In, Out, Feat; }

        // Coleções HID da Razer e da GameSir (as outras nem são abertas)
        static List<Col> Collections() {
            var list = new List<Col>();
            Guid g; HidD_GetHidGuid(out g);
            IntPtr set = SetupDiGetClassDevs(ref g, IntPtr.Zero, IntPtr.Zero, 0x12);   // PRESENT | DEVICEINTERFACE
            try {
                var d = new SP_DID(); d.cbSize = Marshal.SizeOf(d);
                for (int i = 0; SetupDiEnumDeviceInterfaces(set, IntPtr.Zero, ref g, i, ref d); i++) {
                    int req; SetupDiGetDeviceInterfaceDetail(set, ref d, IntPtr.Zero, 0, out req, IntPtr.Zero);
                    IntPtr buf = Marshal.AllocHGlobal(req);
                    try {
                        Marshal.WriteInt32(buf, IntPtr.Size == 8 ? 8 : 6);
                        if (!SetupDiGetDeviceInterfaceDetail(set, ref d, buf, req, out req, IntPtr.Zero)) continue;
                        string path = Marshal.PtrToStringUni(new IntPtr(buf.ToInt64() + 4));
                        string low = path.ToLowerInvariant();
                        if (low.IndexOf("vid_1532") < 0 && low.IndexOf("vid_3537") < 0) continue;
                        using (var h = CreateFile(path, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero)) {
                            if (h.IsInvalid) continue;
                            var a = new ATTR(); a.Size = Marshal.SizeOf(a);
                            if (!HidD_GetAttributes(h, ref a)) continue;
                            IntPtr pp; var c = new CAPS();
                            if (!HidD_GetPreparsedData(h, out pp)) continue;
                            HidP_GetCaps(pp, out c); HidD_FreePreparsedData(pp);
                            var s = new StringBuilder(256); HidD_GetProductString(h, s, 512);
                            list.Add(new Col { Path = path, Product = s.ToString(), Vid = a.Vid, Pid = a.Pid, Page = c.UsagePage, Usage = c.Usage, In = c.InLen, Out = c.OutLen, Feat = c.FeatLen });
                        }
                    } finally { Marshal.FreeHGlobal(buf); }
                }
            } finally { SetupDiDestroyDeviceInfoList(set); }
            return list;
        }

        public static List<Device> ReadAll() {
            var result = new List<Device>();
            var seen = new HashSet<string>();
            foreach (var c in Collections()) {
                Device dev = null;
                try {
                    if (c.Vid == RAZER && c.Feat == 91 && c.Page == 1 && (c.Usage == 2 || c.Usage == 6)) dev = RazerFeature(c);
                    else if (c.Vid == RAZER && c.Page == 0xFF00 && c.In == 64 && c.Out == 64 && RAZER_PA_HEADSETS.Contains(c.Pid)) dev = RazerHeadset(c);
                    else if (c.Vid == GAMESIR && c.Page == 0xFF7A && c.Out >= 3 && GAMESIR_NOVA.ContainsKey(c.Pid)) dev = GameSirNova(c);
                } catch { dev = null; }
                if (dev != null && seen.Add(dev.Id)) result.Add(dev);
            }
            foreach (var d in result) { lastSeen[d.Id] = d; misses[d.Id] = 0; }
            foreach (var id in new List<string>(lastSeen.Keys)) {
                if (seen.Contains(id)) continue;
                misses[id] = misses[id] + 1;
                if (misses[id] <= MISSES_ALLOWED) result.Add(lastSeen[id]);
                else { lastSeen.Remove(id); misses.Remove(id); }
            }
            return result;
        }

        public static Task<List<Device>> ReadAsync() { return Task.Run(() => ReadAll()); }

        // Nome sem o sufixo do receptor ("Razer Viper Ultimate Dongle" -> "Razer Viper Ultimate")
        static string CleanName(string product, string fallback) {
            string n = (product ?? "").Trim();
            foreach (var tail in new[] { " Dongle", " Receiver", " 2.4", " Wireless" })
                if (n.EndsWith(tail, StringComparison.OrdinalIgnoreCase)) n = n.Substring(0, n.Length - tail.Length).Trim();
            return n.Length > 0 ? n : fallback;
        }

        // ---------- Razer (mouse/teclado): relatório de 90 bytes (+ id 0) ----------
        static byte[] RazerQuery(SafeFileHandle h, byte tid, byte id) {
            var b = new byte[91];
            b[2] = tid; b[6] = 0x02; b[7] = 0x07; b[8] = id;   // 2 bytes de resposta, classe 0x07 (energia)
            byte crc = 0; for (int i = 3; i < 89; i++) crc ^= b[i];
            b[89] = crc;
            if (!HidD_SetFeature(h, b, 91)) return null;
            for (int attempt = 0; attempt < 4; attempt++) {
                Thread.Sleep(40);
                var r = new byte[91];
                if (!HidD_GetFeature(h, r, 91)) return null;
                if (r[1] == 0x01) continue;                  // 0x01 = ocupado (o Synapse também pergunta): lê de novo
                return r[1] == 0x02 && r[8] == id ? r : null; // 0x02 = ok; 0x04 desligado, 0x05 sem suporte (dock)
            }
            return null;
        }

        static Device RazerFeature(Col c) {
            var h = CreateFile(c.Path, 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
            if (h.IsInvalid) h = CreateFile(c.Path, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);   // mouse: o Windows não deixa abrir para escrita; relatório de recurso funciona sem
            using (h) {
                if (h.IsInvalid) return null;
                foreach (byte tid in new byte[] { 0x1F, 0x3F, 0xFF }) {
                    var level = RazerQuery(h, tid, 0x80);
                    if (level == null) continue;
                    var charging = RazerQuery(h, tid, 0x84);
                    string kind = c.Usage == 6 ? "keyboard" : "mouse";
                    return new Device {
                        Id = string.Format("razer:{0:x4}:{1}", c.Pid, kind), Name = CleanName(c.Product, "Razer"), Kind = kind,
                        Level = (int)Math.Round(level[10] * 100 / 255.0), Charging = charging != null && charging[10] != 0
                    };
                }
            }
            return null;
        }

        // ---------- Leitura/escrita com tempo máximo (relatórios de entrada/saída) ----------
        class Channel : IDisposable {
            readonly FileStream fs;
            readonly int len;
            Task<int> pending;
            byte[] buf;
            public Channel(string path, int len) {
                this.len = len;
                var h = CreateFile(path, 0xC0000000, 3, IntPtr.Zero, 3, 0x40000000, IntPtr.Zero);   // leitura+escrita, OVERLAPPED
                if (h.IsInvalid) throw new IOException("não abriu");
                fs = new FileStream(h, FileAccess.ReadWrite, len, true);
            }
            public void Write(byte[] b) { fs.Write(b, 0, b.Length); fs.Flush(); }
            public byte[] Read(int ms) {
                if (pending == null) { buf = new byte[len]; pending = fs.ReadAsync(buf, 0, len); }
                if (!pending.Wait(ms)) return null;
                pending = null;
                return buf;
            }
            // Descarta o que já estava na fila
            public void Drain() { for (int i = 0; i < 32 && Read(5) != null; i++) { } }
            public void Dispose() { try { fs.Dispose(); } catch { } }
        }

        // ---------- Razer fone: protocolo "PA" ----------
        static byte[] PaFrame(byte type, byte cmd, byte arg, bool remote) {
            var b = new byte[64];
            b[0] = 0x02; b[1] = 0x80; b[2] = (byte)(remote ? 0x07 : 0x08);
            b[5] = 0x50; b[6] = 0x41;                 // "PA"
            b[7] = (byte)(remote ? 0x0E : 0x08);
            b[9] = type; b[10] = cmd; b[11] = arg;
            return b;
        }

        static int PaQuery(Channel ch, byte cmd) {
            for (int attempt = 0; attempt < 3; attempt++) {
                ch.Write(PaFrame(0x03, cmd, 0, false));
                DateTime end = DateTime.UtcNow.AddMilliseconds(250);
                while (DateTime.UtcNow < end) {
                    var r = ch.Read(Math.Max(1, (int)(end - DateTime.UtcNow).TotalMilliseconds));
                    if (r == null) break;
                    if (r[0] == 0x02 && r[12] == cmd && r[13] == 0x01 && r[14] >= 1) return r[15];
                }
            }
            return -1;
        }

        static Device RazerHeadset(Col c) {
            using (var ch = new Channel(c.Path, 64)) {
                ch.Drain();
                int level = -1, charging = -1;
                // O rádio do fone cochila parado: liga o modo de consulta (acorda) e tenta de novo com mais espera
                for (int attempt = 0; attempt < 3 && level < 0; attempt++) {
                    ch.Write(PaFrame(0x02, 0xE1, 1, true));
                    Thread.Sleep(150 * (attempt + 1));
                    ch.Drain();
                    level = PaQuery(ch, 0x21);
                }
                if (level >= 0) charging = PaQuery(ch, 0x2A);
                ch.Write(PaFrame(0x02, 0xE1, 0, true));   // modo de consulta desligado
                if (level < 0 || level > 100) return null;   // fone desligado: o receptor não responde a bateria
                return new Device { Id = string.Format("razer:{0:x4}:headset", c.Pid), Name = CleanName(c.Product, "Fone Razer"), Kind = "headset", Level = level, Charging = charging > 0 };
            }
        }

        // ---------- GameSir Nova: consulta de informações do receptor ----------
        static Device GameSirNova(Col c) {
            using (var ch = new Channel(c.Path, c.Out)) {
                ch.Drain();
                for (int attempt = 0; attempt < 2; attempt++) {
                    var req = new byte[c.Out];
                    req[1] = 0x01; req[2] = 0x01;
                    ch.Write(req);
                    DateTime end = DateTime.UtcNow.AddMilliseconds(800);
                    while (DateTime.UtcNow < end) {
                        var r = ch.Read(Math.Max(1, (int)(end - DateTime.UtcNow).TotalMilliseconds));
                        if (r == null) break;
                        if (r.Length < 20 || r[1] != 0x01) continue;   // outros avisos do receptor
                        int raw = r[19];
                        if (raw > 100 && raw != 0xFF) return null;
                        string id = string.Format("gamesir:{0:x4}", c.Pid);
                        bool charging = raw == 0xFF;
                        int level;
                        if (charging) level = lastLevel.ContainsKey(id) ? lastLevel[id] : -1;
                        else { level = raw; lastLevel[id] = raw; }
                        return new Device { Id = id, Name = GAMESIR_NOVA[c.Pid], Kind = "controller", Level = level, Charging = charging };
                    }
                }
            }
            return null;
        }
    }
}
