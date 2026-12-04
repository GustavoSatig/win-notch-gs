// Bateria dos acessórios sem fio (receptor USB 2.4 GHz), lida direto pelo HID, só com pedidos de leitura:
// - Razer mouse/teclado: pedido de 90 bytes do protocolo Razer (classe 0x07: 0x80 = nível 0-255, 0x84 = carregando)
// - Razer fone (Barracuda X 2.4, BlackShark V2 Pro): protocolo "PA" (report 0x02, 64 bytes: 0x21 = nível 0-100, 0x2A = carregando)
// - GameSir Nova (receptor): consulta de informações do aparelho (report 0x00: 01 01; resposta byte 18 = nível, 0xFF = carregando)
// - Bluetooth de qualquer marca (fone, mouse, teclado): o nível que o próprio Windows já guarda (o mesmo de Configurações → Bluetooth)
// - Mouse USB que não informa bateria (receptor 2.4 GHz genérico, com fio): entra só como "conectado"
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
        public bool NoBattery;   // só "conectado": aparelho que não informa bateria (mouse USB genérico)
    }

    // Aparelho Bluetooth pareado (tela Bluetooth): conectado ou não, clássico ou LE
    public class PairedDevice {
        public string Id;          // "bt:<mac>"
        public string Mac;         // 12 dígitos hexadecimais, minúsculos
        public string Name;
        public string Kind;        // mouse | keyboard | headset | controller | phone | other
        public bool Connected;
        public int Level;          // 0-100; -1 = sem nível (desconectado ou não informa)
        public bool Le;            // Bluetooth LE (sem nó clássico)
        public string ContainerId; // liga o aparelho às saídas de som dele (conectar/desconectar fone)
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

        // Coleções HID cujo caminho passa no filtro (as outras nem são abertas)
        static List<Col> Collections(Func<string, bool> want) {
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
                        if (!want(low)) continue;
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
            foreach (var c in Collections(low => low.IndexOf("vid_1532") >= 0 || low.IndexOf("vid_3537") >= 0)) {   // Razer e GameSir
                Device dev = null;
                try {
                    if (c.Vid == RAZER && c.Feat == 91 && c.Page == 1 && (c.Usage == 2 || c.Usage == 6)) dev = RazerFeature(c);
                    else if (c.Vid == RAZER && c.Page == 0xFF00 && c.In == 64 && c.Out == 64 && RAZER_PA_HEADSETS.Contains(c.Pid)) dev = RazerHeadset(c);
                    else if (c.Vid == GAMESIR && c.Page == 0xFF7A && c.Out >= 3 && GAMESIR_NOVA.ContainsKey(c.Pid)) dev = GameSirNova(c);
                } catch { dev = null; }
                if (dev != null && seen.Add(dev.Id)) result.Add(dev);
            }
            try { foreach (var dev in Bluetooth()) if (seen.Add(dev.Id)) result.Add(dev); } catch { }
            try { foreach (var dev in UsbMice()) if (seen.Add(dev.Id)) result.Add(dev); } catch { }
            foreach (var d in result) { lastSeen[d.Id] = d; misses[d.Id] = 0; }
            foreach (var id in new List<string>(lastSeen.Keys)) {
                if (seen.Contains(id)) continue;
                misses[id] = misses[id] + 1;
                if (misses[id] <= MISSES_ALLOWED && !lastSeen[id].NoBattery) result.Add(lastSeen[id]);   // "só conectado" que sumiu = desplugado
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

        // ---------- Mouse USB sem leitura de bateria (receptor 2.4 GHz genérico, mouse com fio): só "conectado" ----------
        // Só aparelho pendurado no USB: touchpad (I2C) e TrackPoint (PS/2) também são "mouse" para o Windows e ficam de fora.
        // Receptor 2.4 GHz não diz se o mouse está ligado: "conectado" = receptor no USB.
        [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Locate_DevNodeW(out int devInst, string id, int flags);
        [DllImport("cfgmgr32.dll")] static extern int CM_Get_Parent(out int parent, int devInst, int flags);
        [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_IDW(int devInst, StringBuilder id, int len, int flags);

        // Caminho "\\?\hid#vid_..&mi_02#8&..#{guid}" -> o pai do aparelho HID é USB?
        static bool OnUsb(string path) {
            int start = path.IndexOf("hid#", StringComparison.OrdinalIgnoreCase), end = path.LastIndexOf("#{");
            if (start < 0 || end <= start) return false;
            string id = path.Substring(start, end - start).Replace('#', '\\');
            int node, parent;
            if (CM_Locate_DevNodeW(out node, id, 0) != 0 || CM_Get_Parent(out parent, node, 0) != 0) return false;
            var sb = new StringBuilder(400);
            return CM_Get_Device_IDW(parent, sb, sb.Capacity, 0) == 0 && sb.ToString().StartsWith(@"USB\", StringComparison.OrdinalIgnoreCase);
        }

        static List<Device> UsbMice() {
            var result = new List<Device>();
            var ids = new HashSet<string>();
            foreach (var c in Collections(low => low.IndexOf("hid#vid_") >= 0)) {
                if (c.Page != 1 || c.Usage != 2) continue;             // 1/2 = mouse
                if (c.Vid == RAZER || c.Vid == GAMESIR) continue;      // esses têm leitura própria
                if (!OnUsb(c.Path)) continue;
                string id = string.Format("usb:{0:x4}:{1:x4}:mouse", c.Vid, c.Pid);
                if (!ids.Add(id)) continue;
                string p = (c.Product ?? "").Trim(), low = p.ToLowerInvariant();
                bool wireless = low.Contains("receiver") || low.Contains("dongle") || low.Contains("2.4g") || low.Contains("wireless");
                string name = wireless ? "Mouse sem fio" : (p.Length > 0 ? p : "Mouse USB");
                result.Add(new Device { Id = id, Name = name, Kind = "mouse", Level = -1, Charging = false, NoBattery = true });
            }
            return result;
        }

        // ---------- Bluetooth: nível guardado pelo Windows (só leitura de propriedade, nada vai ao aparelho) ----------
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, EntryPoint = "SetupDiGetClassDevsW")] static extern IntPtr SetupDiGetClassDevsEnum(IntPtr g, string enumerator, IntPtr w, int f);
        [DllImport("setupapi.dll")] static extern bool SetupDiEnumDeviceInfo(IntPtr s, int i, ref SP_DEVINFO d);
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode)] static extern bool SetupDiGetDeviceInstanceId(IntPtr s, ref SP_DEVINFO d, StringBuilder id, int size, out int req);
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode)] static extern bool SetupDiGetDevicePropertyW(IntPtr s, ref SP_DEVINFO d, ref DEVPROPKEY k, out uint type, byte[] buf, int size, out int req, int flags);
        [StructLayout(LayoutKind.Sequential)] struct SP_DEVINFO { public int cbSize; public Guid Class; public int DevInst; public IntPtr Reserved; }
        [StructLayout(LayoutKind.Sequential)] struct DEVPROPKEY { public Guid Fmt; public uint Pid; public DEVPROPKEY(string g, uint p) { Fmt = new Guid(g); Pid = p; } }

        static readonly DEVPROPKEY KEY_BATTERY   = new DEVPROPKEY("104EA319-6EE2-4701-BD47-8DDBF425BBE5", 2);    // nível 0-100 (byte)
        static readonly DEVPROPKEY KEY_CONNECTED = new DEVPROPKEY("83DA6326-97A6-4088-9453-A1923F573B29", 15);   // conectado agora (bool)
        static readonly DEVPROPKEY KEY_NAME      = new DEVPROPKEY("A45C254E-DF1C-4EFD-8020-67D146A850E0", 14);   // nome amigável
        static readonly DEVPROPKEY KEY_COD       = new DEVPROPKEY("2BD67D8B-8BEB-48D5-87E0-6CDA3428040A", 10);   // classe do aparelho (Bluetooth clássico)
        static readonly DEVPROPKEY KEY_COD_OLD   = new DEVPROPKEY("2BD67D8B-8BEB-48D5-87E0-6CDA3428040A", 4);
        static readonly DEVPROPKEY KEY_CONTAINER = new DEVPROPKEY("8C7ED206-3F8A-4827-B3AB-AE9E1FAEFC6C", 2);    // id do contêiner (guid)
        const string BTH_PAIRED_KEY = @"SYSTEM\CurrentControlSet\Services\BTHPORT\Parameters\Devices";      // um subnó por MAC clássico pareado

        class BtNode { public string Id; public SP_DEVINFO Info; public IntPtr Set; }

        static byte[] Prop(BtNode n, DEVPROPKEY key) {
            uint type; int req; var buf = new byte[512];
            var info = n.Info;
            if (!SetupDiGetDevicePropertyW(n.Set, ref info, ref key, out type, buf, buf.Length, out req, 0) || req <= 0) return null;
            var r = new byte[req]; Array.Copy(buf, r, req); return r;
        }

        // Bateria dos acessórios: só os Bluetooth conectados que informam nível (fone, mouse, teclado, controle)
        static List<Device> Bluetooth() {
            var result = new List<Device>();
            foreach (var p in Enumerate(true)) {
                if (!p.Connected || p.Level < 0) continue;
                string kind = p.Kind == "phone" || p.Kind == "other" ? "headset" : p.Kind;
                result.Add(new Device { Id = p.Id, Name = p.Name, Kind = kind, Level = p.Level, Charging = false });
            }
            return result;
        }

        // Tela Bluetooth: todos os pareados (desligados ou com o rádio desligado também), só leitura de propriedades
        public static List<PairedDevice> Paired() { return Enumerate(false); }
        public static Task<List<PairedDevice>> PairedAsync() { return Task.Run(() => Paired()); }

        // MACs clássicos pareados (registro do Windows); null se não deu para ler
        static HashSet<string> PairedClassicMacs() {
            try {
                using (var key = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(BTH_PAIRED_KEY)) {
                    if (key == null) return null;
                    var set = new HashSet<string>();
                    foreach (var n in key.GetSubKeyNames()) set.Add(n.ToUpperInvariant());
                    return set;
                }
            } catch { return null; }
        }

        // Tipo pela classe do aparelho (clássico), pelos serviços e pelo nome
        static string Classify(byte[] cod, bool audio, bool hid, string name) {
            int major = -1, minor = 0, sub = 0;
            if (cod != null && cod.Length >= 4) { int v = BitConverter.ToInt32(cod, 0); major = (v >> 8) & 0x1F; minor = (v >> 6) & 0x3; sub = (v >> 2) & 0xF; }
            string low = name.ToLowerInvariant();
            bool padName = low.Contains("controller") || low.Contains("gamepad") || low.Contains("controle") || low.Contains("dualsense") || low.Contains("dualshock") || low.Contains("joy-con");
            if (major == 2) return "phone";
            if (major == 4 || audio) return "headset";
            if (major == 5 && (sub == 1 || sub == 2)) return "controller";   // joystick, gamepad
            if (major == 5 && (minor == 1 || minor == 3)) return "keyboard";  // teclado, teclado com mouse
            if (major == 5 && minor == 2) return "mouse";
            if (low.Contains("keyboard") || low.Contains("teclado") || low.Contains("keys")) return "keyboard";
            if (padName) return "controller";
            if (hid || low.Contains("mouse")) return "mouse";
            if (low.Contains("iphone") || low.Contains("galaxy") || low.Contains("phone") || low.Contains("celular")) return "phone";
            return "other";
        }

        // Aparelho: BTHENUM\DEV_<mac> (clássico) ou BTHLE\DEV_<mac> (Bluetooth LE). O nível costuma ficar num filho (Hands-Free, serviço GATT)
        // presentOnly: só nós presentes (leitura da bateria); sem ele entram os pareados desligados (o Windows mantém o nó)
        static List<PairedDevice> Enumerate(bool presentOnly) {
            var byMac = new Dictionary<string, PairedDevice>();
            var order = new List<PairedDevice>();
            var sets = new List<IntPtr>();
            var nodes = new List<BtNode>();
            var classic = presentOnly ? null : PairedClassicMacs();
            try {
                foreach (var en in new[] { "BTHENUM", "BTHLE", "BTHLEDEVICE" }) {
                    IntPtr set = SetupDiGetClassDevsEnum(IntPtr.Zero, en, IntPtr.Zero, presentOnly ? 0x6 : 0x4);   // (PRESENT |) ALLCLASSES
                    if (set == IntPtr.Zero || set == new IntPtr(-1)) continue;
                    sets.Add(set);
                    var d = new SP_DEVINFO(); d.cbSize = Marshal.SizeOf(d);
                    for (int i = 0; SetupDiEnumDeviceInfo(set, i, ref d); i++) {
                        var sb = new StringBuilder(400); int req;
                        if (SetupDiGetDeviceInstanceId(set, ref d, sb, sb.Capacity, out req)) nodes.Add(new BtNode { Id = sb.ToString().ToUpperInvariant(), Info = d, Set = set });
                    }
                }
                foreach (var dev in nodes) {
                    string mac = null; bool le = false;
                    if (dev.Id.StartsWith(@"BTHENUM\DEV_")) mac = dev.Id.Substring(12, 12);
                    else if (dev.Id.StartsWith(@"BTHLE\DEV_")) { mac = dev.Id.Substring(10, 12); le = true; }
                    if (mac == null) continue;
                    if (!le && classic != null && !classic.Contains(mac)) continue;   // nó que sobrou de um aparelho que não está mais pareado
                    var con = Prop(dev, KEY_CONNECTED);
                    bool connected = con != null && con[0] != 0;
                    int level = -1; bool audio = false, hid = false;
                    foreach (var n in nodes) {
                        if (n.Id.IndexOf(mac) < 0) continue;
                        if (connected && level < 0) { var b = Prop(n, KEY_BATTERY); if (b != null && b[0] <= 100) level = b[0]; }
                        if (n.Id.IndexOf("0000110B") >= 0 || n.Id.IndexOf("0000111E") >= 0 || n.Id.IndexOf("0000184E") >= 0) audio = true;   // A2DP, Hands-Free, áudio LE
                        if (n.Id.IndexOf("00001124") >= 0 || n.Id.IndexOf("00001812") >= 0) hid = true;                                      // HID clássico, HID sobre GATT
                    }
                    var nb = Prop(dev, KEY_NAME);
                    string name = nb != null ? Encoding.Unicode.GetString(nb).TrimEnd('\0') : "Bluetooth";
                    var cb = Prop(dev, KEY_CONTAINER);
                    string container = cb != null && cb.Length >= 16 ? new Guid(SubArray(cb, 16)).ToString() : null;
                    string key = mac.ToLowerInvariant();
                    PairedDevice p;
                    if (byMac.TryGetValue(key, out p)) {
                        // mesmo aparelho pelos dois caminhos (clássico e LE): junta
                        p.Connected = p.Connected || connected;
                        p.Level = Math.Max(p.Level, level);
                        if (p.ContainerId == null) p.ContainerId = container;
                        if (!le) { p.Le = false; p.Kind = Classify(Prop(dev, KEY_COD) ?? Prop(dev, KEY_COD_OLD), audio, hid, name); }
                        continue;
                    }
                    p = new PairedDevice {
                        Id = "bt:" + key, Mac = key, Name = name, Connected = connected, Level = level, Le = le, ContainerId = container,
                        Kind = Classify(le ? null : (Prop(dev, KEY_COD) ?? Prop(dev, KEY_COD_OLD)), audio, hid, name)
                    };
                    byMac[key] = p; order.Add(p);
                }
            } finally { foreach (var s in sets) SetupDiDestroyDeviceInfoList(s); }
            return order;
        }

        static byte[] SubArray(byte[] b, int len) { var r = new byte[len]; Array.Copy(b, r, len); return r; }
    }
}
