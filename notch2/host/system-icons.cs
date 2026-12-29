// Ícones do sistema no notch: unidades removíveis (pendrive, cartão SD) com ejeção segura e microfone/câmera em uso.
// Compila no Add-Type do PowerShell 5.1 (C# 5). Não depende de outro arquivo do host (WindowsBase só para o Dispatcher dos vigias).
// Texto visível ao usuário NÃO fica aqui (o .cs não tem BOM: acento em string se perde): o system-icons.ps1 monta rótulos e nomes.
// Sem admin: tudo é leitura (IOCTL com acesso 0, SetupDi, registro) e a ejeção é o pedido do próprio Windows (CM_Request_Device_Eject).
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Threading;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

namespace Notch2.SysIcons {
    /// <summary>Um volume (letra) de um disco, já lido do Windows</summary>
    public class DriveVolume {
        public string Letter = "";        // "E" (sem os dois pontos)
        public int Disk = -1;             // número do disco físico (STORAGE_DEVICE_NUMBER)
        public uint Bus;                  // STORAGE_BUS_TYPE
        public string VolumeLabel = "";   // nome do volume ("" se não tem)
        public long Size = -1;            // tamanho total em bytes (-1 = não deu para ler)
        public string InstanceId = "";    // instância do dispositivo que o Windows ejeta ("" = não achou)
    }

    /// <summary>Uma unidade removível: o disco inteiro, com todas as letras dele</summary>
    public class DriveGroup {
        public string InstanceId = "";
        public string VolumeLabel = "";   // nome do primeiro volume que tem nome ("" se nenhum)
        public string[] Letters = new string[0];   // "E", "F" em ordem
        public long Size = -1;            // soma dos volumes (-1 = nenhum tamanho lido)
        public uint Bus;
        public int Disk = -1;
    }

    /// <summary>Resposta do Windows ao pedido de ejeção: código do CONFIGRET e, se algo vetou, quem/por quê</summary>
    public class EjectResult {
        public int Code;                  // CONFIGRET (0 = CR_SUCCESS)
        public int Veto;                  // PNP_VETO_TYPE (só vale com Code = CR_REMOVE_VETOED)
        public string VetoName = "";      // nome de quem vetou (app, serviço ou driver), quando o Windows diz
        public bool Ok { get { return Drives.ReasonFor(Code, Veto) == null; } }
        /// <summary>null (pode remover) | "inUse" (algum app ou serviço usa a unidade) | "failed" (qualquer outra recusa)</summary>
        public string Reason { get { return Drives.ReasonFor(Code, Veto); } }
    }

    public static class Drives {
        // ---------- funções puras ----------

        public const int CR_SUCCESS = 0;
        public const int CR_NO_SUCH_DEVNODE = 0x0D;
        public const int CR_FAILURE = 0x13;
        public const int CR_REMOVE_VETOED = 0x17;

        /// <summary>Só USB (7), cartão SD (12) e MMC (13): nada de NVMe, SATA nem disco virtual</summary>
        public static bool IsRemovableBus(uint bus) { return bus == 7 || bus == 12 || bus == 13; }

        /// <summary>
        /// Resposta da ejeção -> motivo. null = pode remover (ejetou, ou o dispositivo já nem existe).
        /// Veto de app, serviço, arquivo aberto, fechamento pendente ou sem motivo dado = "inUse"; o resto = "failed"
        /// </summary>
        public static string ReasonFor(int code, int veto) {
            if (code == CR_SUCCESS || code == CR_NO_SUCH_DEVNODE) return null;
            if (code == CR_REMOVE_VETOED) {
                switch (veto) {
                    case 0: case 2: case 3: case 4: case 5: return "inUse";   // desconhecido, fechamento pendente, app, serviço, arquivo aberto
                }
            }
            return "failed";
        }

        /// <summary>Junta os volumes por disco (uma unidade por disco, com as letras juntas e o tamanho somado). Fica só barramento removível e quem tem como ejetar</summary>
        public static DriveGroup[] Merge(List<DriveVolume> volumes) {
            var byDisk = new Dictionary<int, List<DriveVolume>>();
            var order = new List<int>();
            if (volumes != null) {
                foreach (DriveVolume v in volumes) {
                    if (v == null || !IsRemovableBus(v.Bus) || string.IsNullOrEmpty(v.InstanceId) || string.IsNullOrEmpty(v.Letter)) continue;
                    List<DriveVolume> list;
                    if (!byDisk.TryGetValue(v.Disk, out list)) { list = new List<DriveVolume>(); byDisk[v.Disk] = list; order.Add(v.Disk); }
                    list.Add(v);
                }
            }
            order.Sort();
            var groups = new List<DriveGroup>();
            foreach (int disk in order) {
                List<DriveVolume> list = byDisk[disk];
                list.Sort(delegate(DriveVolume a, DriveVolume b) { return string.CompareOrdinal(a.Letter.ToUpperInvariant(), b.Letter.ToUpperInvariant()); });
                var g = new DriveGroup();
                g.Disk = disk; g.Bus = list[0].Bus; g.InstanceId = list[0].InstanceId;
                var letters = new List<string>();
                foreach (DriveVolume v in list) {
                    string letter = v.Letter.ToUpperInvariant();
                    if (letters.Contains(letter)) continue;
                    letters.Add(letter);
                    if (g.VolumeLabel.Length == 0 && !string.IsNullOrEmpty(v.VolumeLabel)) g.VolumeLabel = v.VolumeLabel;
                    if (v.Size >= 0) g.Size = (g.Size < 0 ? 0 : g.Size) + v.Size;
                }
                g.Letters = letters.ToArray();
                groups.Add(g);
            }
            return groups.ToArray();
        }

        // ---------- Windows ----------

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool DeviceIoControl(SafeFileHandle device, uint code, byte[] input, int inSize, byte[] output, int outSize, out int returned, IntPtr overlapped);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern uint GetDriveType(string root);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool GetVolumeInformation(string root, StringBuilder volume, int volumeSize, out uint serial, out uint maxComponent, out uint flags, StringBuilder fsName, int fsSize);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool GetDiskFreeSpaceEx(string root, out ulong available, out ulong total, out ulong free);
        [DllImport("kernel32.dll")] static extern bool SetThreadErrorMode(uint mode, out uint old);

        // Setup API / Configuration Manager
        [StructLayout(LayoutKind.Sequential)]
        struct SP_DEVICE_INTERFACE_DATA { public uint cbSize; public Guid InterfaceClassGuid; public uint Flags; public IntPtr Reserved; }
        [StructLayout(LayoutKind.Sequential)]
        struct SP_DEVINFO_DATA { public uint cbSize; public Guid ClassGuid; public uint DevInst; public IntPtr Reserved; }
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern IntPtr SetupDiGetClassDevs(ref Guid classGuid, IntPtr enumerator, IntPtr parent, uint flags);
        [DllImport("setupapi.dll", SetLastError = true)]
        static extern bool SetupDiEnumDeviceInterfaces(IntPtr set, IntPtr devInfo, ref Guid interfaceClass, uint index, ref SP_DEVICE_INTERFACE_DATA data);
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr set, ref SP_DEVICE_INTERFACE_DATA data, IntPtr detail, uint size, out uint required, ref SP_DEVINFO_DATA devInfo);
        [DllImport("setupapi.dll")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr set);
        [DllImport("cfgmgr32.dll")] static extern uint CM_Get_Parent(out uint parent, uint devInst, uint flags);
        [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)]
        static extern uint CM_Get_DevNode_Registry_PropertyW(uint devInst, uint property, IntPtr regDataType, ref uint buffer, ref uint length, uint flags);
        [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)]
        static extern uint CM_Get_Device_IDW(uint devInst, StringBuilder buffer, uint length, uint flags);
        [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)]
        static extern uint CM_Locate_DevNodeW(out uint devInst, string deviceId, uint flags);
        [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)]
        static extern uint CM_Request_Device_EjectW(uint devInst, out int vetoType, StringBuilder vetoName, uint nameLength, uint flags);

        static readonly Guid DISK_INTERFACE = new Guid("53f56307-b6bf-11d0-94f2-00a0c91efb8b");   // GUID_DEVINTERFACE_DISK
        const uint IOCTL_STORAGE_GET_DEVICE_NUMBER = 0x002D1080;
        const uint IOCTL_STORAGE_QUERY_PROPERTY = 0x002D1400;
        const uint DRIVE_REMOVABLE = 2, DRIVE_FIXED = 3;
        const uint CM_DRP_CAPABILITIES = 0x0F;
        const uint CM_DEVCAP_REMOVABLE = 0x04;
        const uint SEM_FAILCRITICALERRORS = 1;

        // Instâncias que a última lista devolveu: o pedido de ejeção só vale para uma delas (id inventado nunca chega ao Windows)
        static readonly object sync = new object();
        static readonly HashSet<string> known = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        // Abre o disco/volume só para perguntar (acesso 0: não precisa de admin e não bloqueia nada)
        static SafeFileHandle OpenForQuery(string path) {
            return CreateFile(path, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);   // share leitura+escrita, OPEN_EXISTING
        }

        // STORAGE_DEVICE_NUMBER -> número do disco (-1 se não é disco)
        static int DiskNumberOf(SafeFileHandle handle) {
            var output = new byte[12];
            int returned;
            if (!DeviceIoControl(handle, IOCTL_STORAGE_GET_DEVICE_NUMBER, null, 0, output, output.Length, out returned, IntPtr.Zero) || returned < 12) return -1;
            if (BitConverter.ToUInt32(output, 0) != 7) return -1;   // FILE_DEVICE_DISK
            return BitConverter.ToInt32(output, 4);
        }

        // STORAGE_DEVICE_DESCRIPTOR.BusType (deslocamento 28); 0xFFFFFFFF = não deu
        static uint BusOfHandle(SafeFileHandle handle) {
            var query = new byte[12];   // STORAGE_PROPERTY_QUERY: StorageDeviceProperty (0), PropertyStandardQuery (0)
            var output = new byte[1024];
            int returned;
            if (!DeviceIoControl(handle, IOCTL_STORAGE_QUERY_PROPERTY, query, query.Length, output, output.Length, out returned, IntPtr.Zero) || returned < 36) return 0xFFFFFFFF;
            return BitConverter.ToUInt32(output, 28);
        }

        /// <summary>Barramento do disco da letra ("C" -> 17 NVMe, 7 USB...); -1 se não deu. Só leitura: serve de conferência</summary>
        public static long BusOf(string letter) {
            if (string.IsNullOrEmpty(letter)) return -1;
            uint old; SetThreadErrorMode(SEM_FAILCRITICALERRORS, out old);
            try {
                using (SafeFileHandle h = OpenForQuery("\\\\.\\" + letter.Substring(0, 1).ToUpperInvariant() + ":")) {
                    if (h.IsInvalid) return -1;
                    uint bus = BusOfHandle(h);
                    return bus == 0xFFFFFFFF ? -1 : (long)bus;
                }
            } finally { uint ignored; SetThreadErrorMode(old, out ignored); }
        }

        // Volume pronto (com mídia) de uma letra: nome, tamanho e se existe; null se a letra não serve
        static DriveVolume ReadVolume(string letter) {
            string root = letter + ":\\";
            uint type = GetDriveType(root);
            if (type != DRIVE_REMOVABLE && type != DRIVE_FIXED) return null;   // disco USB externo se anuncia como "fixo"
            var label = new StringBuilder(261); var fs = new StringBuilder(261);
            uint serial, maxComponent, flags;
            if (!GetVolumeInformation(root, label, label.Capacity, out serial, out maxComponent, out flags, fs, fs.Capacity)) return null;   // leitor sem cartão: não aparece
            var v = new DriveVolume();
            v.Letter = letter; v.VolumeLabel = label.ToString().Trim();
            ulong available, total, free;
            if (GetDiskFreeSpaceEx(root, out available, out total, out free)) v.Size = (long)total;
            using (SafeFileHandle h = OpenForQuery("\\\\.\\" + letter + ":")) {
                if (h.IsInvalid) return null;
                v.Disk = DiskNumberOf(h);
                if (v.Disk < 0) return null;
                v.Bus = BusOfHandle(h);
            }
            return v;
        }

        // Dispositivo removível que o Windows ejeta: o do disco ou o primeiro acima dele que tem a capacidade "removível" (até 6 níveis)
        static string RemovableInstance(uint diskDevInst) {
            uint node = diskDevInst;
            for (int level = 0; level < 6; level++) {
                uint caps = 0, size = 4;
                if (CM_Get_DevNode_Registry_PropertyW(node, CM_DRP_CAPABILITIES, IntPtr.Zero, ref caps, ref size, 0) == 0 && (caps & CM_DEVCAP_REMOVABLE) != 0) {
                    var id = new StringBuilder(260);
                    return CM_Get_Device_IDW(node, id, (uint)id.Capacity, 0) == 0 ? id.ToString() : "";
                }
                uint parent;
                if (CM_Get_Parent(out parent, node, 0) != 0) return "";
                node = parent;
            }
            return "";
        }

        // Número do disco -> instância removível dele, para todos os discos presentes
        static Dictionary<int, string> InstancesByDisk() {
            var map = new Dictionary<int, string>();
            Guid disk = DISK_INTERFACE;
            IntPtr set = SetupDiGetClassDevs(ref disk, IntPtr.Zero, IntPtr.Zero, 0x12);   // DIGCF_PRESENT | DIGCF_DEVICEINTERFACE
            if (set == IntPtr.Zero || set == new IntPtr(-1)) return map;
            try {
                for (uint index = 0; index < 256; index++) {
                    var data = new SP_DEVICE_INTERFACE_DATA();
                    data.cbSize = (uint)Marshal.SizeOf(typeof(SP_DEVICE_INTERFACE_DATA));
                    if (!SetupDiEnumDeviceInterfaces(set, IntPtr.Zero, ref disk, index, ref data)) break;
                    var info = new SP_DEVINFO_DATA();
                    info.cbSize = (uint)Marshal.SizeOf(typeof(SP_DEVINFO_DATA));
                    uint required;
                    SetupDiGetDeviceInterfaceDetail(set, ref data, IntPtr.Zero, 0, out required, ref info);   // 1ª chamada: só o tamanho
                    if (required == 0) continue;
                    IntPtr detail = Marshal.AllocHGlobal((int)required);
                    try {
                        Marshal.WriteInt32(detail, IntPtr.Size == 8 ? 8 : 6);   // cbSize da estrutura de detalhe (fixo por plataforma)
                        if (!SetupDiGetDeviceInterfaceDetail(set, ref data, detail, required, out required, ref info)) continue;
                        string path = Marshal.PtrToStringUni(new IntPtr(detail.ToInt64() + 4));
                        if (string.IsNullOrEmpty(path)) continue;
                        int number;
                        using (SafeFileHandle h = OpenForQuery(path)) { if (h.IsInvalid) continue; number = DiskNumberOf(h); }
                        if (number < 0 || map.ContainsKey(number)) continue;
                        string instance = RemovableInstance(info.DevInst);
                        if (instance.Length > 0) map[number] = instance;
                    } finally { Marshal.FreeHGlobal(detail); }
                }
            } finally { SetupDiDestroyDeviceInfoList(set); }
            return map;
        }

        /// <summary>As unidades removíveis agora (USB, cartão SD/MMC), uma por disco. Só leitura, sem admin; lista vazia se não há ou se algo falhou</summary>
        public static DriveGroup[] List() {
            var volumes = new List<DriveVolume>();
            uint old; SetThreadErrorMode(SEM_FAILCRITICALERRORS, out old);   // leitor sem cartão não abre janela de erro
            try {
                string system = "";
                try { system = Path.GetPathRoot(Environment.SystemDirectory).Substring(0, 1).ToUpperInvariant(); } catch { }
                foreach (string root in Environment.GetLogicalDrives()) {
                    if (string.IsNullOrEmpty(root)) continue;
                    string letter = root.Substring(0, 1).ToUpperInvariant();
                    if (letter == system) continue;   // o disco do Windows nunca entra
                    try {
                        DriveVolume v = ReadVolume(letter);
                        if (v != null && IsRemovableBus(v.Bus)) volumes.Add(v);
                    } catch { }
                }
                if (volumes.Count > 0) {
                    Dictionary<int, string> instances = InstancesByDisk();
                    foreach (DriveVolume v in volumes) { string id; if (instances.TryGetValue(v.Disk, out id)) v.InstanceId = id; }
                }
            } finally { uint ignored; SetThreadErrorMode(old, out ignored); }
            DriveGroup[] groups = Merge(volumes);
            lock (sync) {
                known.Clear();
                foreach (DriveGroup g in groups) known.Add(g.InstanceId);
            }
            return groups;
        }

        public static Task<DriveGroup[]> ListAsync() { return Task.Factory.StartNew(() => List()); }

        /// <summary>Pede ao Windows para ejetar (o mesmo do "Remover hardware com segurança"). Só vale para uma instância da última lista. BLOQUEIA até a resposta: use EjectAsync</summary>
        public static EjectResult Eject(string instanceId) {
            var result = new EjectResult();
            bool allowed;
            lock (sync) { allowed = !string.IsNullOrEmpty(instanceId) && known.Contains(instanceId); }
            if (!allowed) { result.Code = CR_FAILURE; return result; }
            uint dev;
            uint code = CM_Locate_DevNodeW(out dev, instanceId, 0);
            if (code != 0) { result.Code = (int)code; return result; }
            var name = new StringBuilder(260);
            int veto;
            code = CM_Request_Device_EjectW(dev, out veto, name, (uint)name.Capacity, 0);
            result.Code = (int)code; result.Veto = veto; result.VetoName = name.ToString();
            return result;
        }

        public static Task<EjectResult> EjectAsync(string instanceId) { return Task.Factory.StartNew(() => Eject(instanceId)); }
    }

    /// <summary>
    /// Avisa (na thread da janela) quando as unidades mudam: letras que entram e saem e cartão que entra ou sai de um leitor.
    /// Confere a cada 2 s só a máscara de letras e o número de série dos volumes "removíveis" (chamadas baratas, sem abrir disco)
    /// </summary>
    public class DriveWatch : IDisposable {
        [DllImport("kernel32.dll")] static extern uint GetLogicalDrives();
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern uint GetDriveType(string root);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool GetVolumeInformation(string root, StringBuilder volume, int volumeSize, out uint serial, out uint maxComponent, out uint flags, StringBuilder fsName, int fsSize);
        [DllImport("kernel32.dll")] static extern bool SetThreadErrorMode(uint mode, out uint old);

        private readonly Timer timer;
        private readonly Dispatcher dispatcher;
        private readonly Action onChange;
        private string last;
        private volatile bool stopped;

        public DriveWatch(Dispatcher dispatcher, Action onChange) {
            this.dispatcher = dispatcher; this.onChange = onChange;
            last = Signature();
            timer = new Timer(delegate(object state) { Tick(); }, null, 2000, 2000);
        }

        /// <summary>Máscara das letras + série de cada volume "removível" que tem mídia (muda quando um cartão entra ou sai do leitor)</summary>
        public static string Signature() {
            uint old; SetThreadErrorMode(1, out old);   // SEM_FAILCRITICALERRORS
            try {
                uint mask = GetLogicalDrives();
                var text = new StringBuilder(mask.ToString());
                for (int i = 0; i < 26; i++) {
                    if ((mask & (1u << i)) == 0) continue;
                    string root = ((char)('A' + i)).ToString() + ":\\";
                    if (GetDriveType(root) != 2) continue;   // DRIVE_REMOVABLE
                    var label = new StringBuilder(261); var fs = new StringBuilder(261);
                    uint serial, maxComponent, flags;
                    bool ready = GetVolumeInformation(root, label, label.Capacity, out serial, out maxComponent, out flags, fs, fs.Capacity);
                    text.Append('|').Append(i).Append(ready ? serial.ToString() : "-");
                }
                return text.ToString();
            } finally { uint ignored; SetThreadErrorMode(old, out ignored); }
        }

        private void Tick() {
            if (stopped) return;
            string now;
            try { now = Signature(); } catch { return; }
            if (now == last) return;
            last = now;
            if (!stopped) dispatcher.BeginInvoke(onChange);
        }

        public void Dispose() {
            stopped = true;
            timer.Dispose();
        }
    }

    /// <summary>Um app usando o microfone ou a câmera agora</summary>
    public class ConsentUse {
        public string Key = "";            // nome da subchave no registro (família do pacote, ou o caminho do .exe com # no lugar de \)
        public string Exe = "";            // caminho do .exe (só app comum; "" em app da Store)
        public string Package = "";        // família do pacote, ex. Microsoft.WindowsSoundRecorder_8wekyb3d8bbwe (só app da Store)
    }

    public class ConsentState {
        public ConsentUse[] Mic = new ConsentUse[0];
        public ConsentUse[] Cam = new ConsentUse[0];
    }

    /// <summary>Quem está usando o microfone e a câmera: HKCU\...\CapabilityAccessManager\ConsentStore\{microphone,webcam} (só leitura)</summary>
    public static class Consent {
        public const string STORE = @"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\";

        /// <summary>Em uso = começou a usar e ainda não parou (LastUsedTimeStop = 0)</summary>
        public static bool InUse(long start, long stop) { return start > 0 && stop == 0; }

        /// <summary>"C:#Program Files#Discord#Discord.exe" -> "C:\Program Files\Discord\Discord.exe"</summary>
        public static string DecodePath(string key) { return string.IsNullOrEmpty(key) ? "" : key.Replace('#', '\\'); }

        /// <summary>Uma subchave do registro já lida</summary>
        public class Raw {
            public string Key = "";
            public bool NonPackaged;
            public long Start;
            public long Stop;
        }

        /// <summary>Fica só quem está em uso; app comum só se o processo dele ainda existe (Stop = 0 velho de um app que caiu); app da Store vale como está no registro</summary>
        public static ConsentUse[] Pick(List<Raw> raw, Func<string, bool> exeRunning) {
            var uses = new List<ConsentUse>();
            if (raw == null) return uses.ToArray();
            foreach (Raw r in raw) {
                if (r == null || string.IsNullOrEmpty(r.Key) || !InUse(r.Start, r.Stop)) continue;
                var use = new ConsentUse();
                use.Key = r.Key;
                if (r.NonPackaged) {
                    use.Exe = DecodePath(r.Key);
                    if (exeRunning != null && !exeRunning(use.Exe)) continue;
                } else {
                    use.Package = r.Key;
                }
                uses.Add(use);
            }
            uses.Sort(delegate(ConsentUse a, ConsentUse b) { return string.Compare(a.Key, b.Key, StringComparison.OrdinalIgnoreCase); });
            return uses.ToArray();
        }

        static long ReadQword(RegistryKey key, string name) {
            object v = key.GetValue(name);
            if (v is long) return (long)v;
            if (v is int) return (long)(int)v;
            return 0;
        }

        static void ReadInto(RegistryKey parent, string name, bool nonPackaged, List<Raw> into) {
            using (RegistryKey app = parent.OpenSubKey(name, false)) {
                if (app == null) return;
                var r = new Raw();
                r.Key = name; r.NonPackaged = nonPackaged;
                r.Start = ReadQword(app, "LastUsedTimeStart");
                r.Stop = ReadQword(app, "LastUsedTimeStop");
                into.Add(r);
            }
        }

        /// <summary>Lê todas as subchaves de uma capacidade ("microphone" ou "webcam"); lista vazia se a chave não existe</summary>
        public static List<Raw> ReadRaw(string capability) {
            var raw = new List<Raw>();
            try {
                using (RegistryKey root = Registry.CurrentUser.OpenSubKey(STORE + capability, false)) {
                    if (root == null) return raw;
                    foreach (string name in root.GetSubKeyNames()) {
                        if (string.Equals(name, "NonPackaged", StringComparison.OrdinalIgnoreCase)) {
                            using (RegistryKey comum = root.OpenSubKey(name, false)) {
                                if (comum == null) continue;
                                foreach (string app in comum.GetSubKeyNames()) ReadInto(comum, app, true, raw);
                            }
                        } else ReadInto(root, name, false, raw);
                    }
                }
            } catch { }
            return raw;
        }

        /// <summary>Microfone e câmera em uso agora. blockExes = nomes de .exe (minúsculas) de anti-cheat: com algum rodando, nenhum processo é aberto (vale o registro)</summary>
        public static ConsentState Read(string[] blockExes) {
            List<Raw> mic = ReadRaw("microphone"), cam = ReadRaw("webcam");
            var state = new ConsentState();
            var checker = new ProcessCheck(blockExes);
            state.Mic = Pick(mic, delegate(string exe) { return checker.Running(exe); });
            state.Cam = Pick(cam, delegate(string exe) { return checker.Running(exe); });
            return state;
        }

        /// <summary>O processo do .exe existe? Lista de processos por snapshot (só nomes, sem abrir ninguém); só abre os do mesmo nome para conferir o caminho</summary>
        class ProcessCheck {
            [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
            struct PROCESSENTRY32 {
                public uint dwSize, cntUsage, th32ProcessID; public IntPtr th32DefaultHeapID; public uint th32ModuleID, cntThreads, th32ParentProcessID;
                public int pcPriClassBase; public uint dwFlags;
                [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szExeFile;
            }
            [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
            [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr snap, ref PROCESSENTRY32 e);
            [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr snap, ref PROCESSENTRY32 e);
            [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
            [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
            [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
            static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder name, ref uint size);

            private readonly string[] block;
            private Dictionary<string, List<uint>> byName;   // nome do .exe (minúsculas) -> pids; null = ainda não leu
            private bool blocked;

            public ProcessCheck(string[] blockExes) { block = blockExes ?? new string[0]; }

            private void Load() {
                byName = new Dictionary<string, List<uint>>();
                IntPtr snap = CreateToolhelp32Snapshot(2, 0);   // TH32CS_SNAPPROCESS
                if (snap == IntPtr.Zero || snap == new IntPtr(-1)) { blocked = true; return; }   // sem lista: confia no registro
                try {
                    var e = new PROCESSENTRY32();
                    e.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32));
                    for (bool ok = Process32FirstW(snap, ref e); ok; ok = Process32NextW(snap, ref e)) {
                        string exe = (e.szExeFile ?? "").ToLowerInvariant();
                        if (Array.IndexOf(block, exe) >= 0) blocked = true;
                        List<uint> pids;
                        if (!byName.TryGetValue(exe, out pids)) { pids = new List<uint>(); byName[exe] = pids; }
                        pids.Add(e.th32ProcessID);
                    }
                } catch { blocked = true; } finally { CloseHandle(snap); }
            }

            public bool Running(string exePath) {
                if (byName == null) Load();
                if (blocked) return true;   // anti-cheat aberto: nenhum processo é aberto; o registro basta
                List<uint> pids;
                string file = Path.GetFileName(exePath ?? "").ToLowerInvariant();
                if (file.Length == 0 || !byName.TryGetValue(file, out pids)) return false;
                foreach (uint pid in pids) {
                    IntPtr h = OpenProcess(0x1000, false, pid);   // PROCESS_QUERY_LIMITED_INFORMATION
                    if (h == IntPtr.Zero) return true;            // não deu para abrir (de outro usuário, elevado): existe, vale
                    try {
                        var path = new StringBuilder(1024); uint size = (uint)path.Capacity;
                        if (!QueryFullProcessImageName(h, 0, path, ref size)) return true;
                        if (string.Equals(path.ToString(), exePath, StringComparison.OrdinalIgnoreCase)) return true;
                    } finally { CloseHandle(h); }
                }
                return false;
            }
        }
    }

    /// <summary>
    /// Avisa (na thread da janela) quando algo muda numa chave do registro: por padrão o microfone e a câmera (um app começa ou para de usar);
    /// também serve para outras chaves de HKCU (ex.: as áreas de trabalho virtuais).
    /// RegNotifyChangeKeyValue com a subárvore inteira; o aviso é agrupado (~150 ms) e a chave é armada de novo depois de cada aviso
    /// </summary>
    public class ConsentWatch : IDisposable {
        [DllImport("advapi32.dll")]
        static extern int RegNotifyChangeKeyValue(IntPtr key, bool subtree, uint filter, IntPtr eventHandle, bool async);

        private readonly Dispatcher dispatcher;
        private readonly Action onChange;
        private readonly ManualResetEvent stop = new ManualResetEvent(false);
        private readonly List<RegistryKey> keys = new List<RegistryKey>();
        private readonly List<AutoResetEvent> events = new List<AutoResetEvent>();
        private readonly Thread thread;

        /// <summary>false = nenhuma das chaves existe neste Windows (nada a vigiar)</summary>
        public bool Watching { get { return events.Count > 0; } }

        /// <summary>Vigia o microfone e a câmera (caminho padrão do consentimento de privacidade)</summary>
        public ConsentWatch(Dispatcher dispatcher, Action onChange)
            : this(dispatcher, onChange, new string[] { Consent.STORE + "microphone", Consent.STORE + "webcam" }) { }

        /// <summary>Vigia as chaves dadas (caminhos dentro de HKCU, sem o prefixo); as que não existem são ignoradas</summary>
        public ConsentWatch(Dispatcher dispatcher, Action onChange, string[] paths) {
            this.dispatcher = dispatcher; this.onChange = onChange;
            foreach (string path in paths) {
                try {
                    RegistryKey key = Registry.CurrentUser.OpenSubKey(path, false);   // KEY_READ inclui KEY_NOTIFY
                    if (key == null) continue;
                    keys.Add(key); events.Add(new AutoResetEvent(false));
                } catch { }
            }
            if (events.Count == 0) return;
            Arm();
            thread = new Thread(Run);
            thread.IsBackground = true; thread.Name = "Notch2.ConsentWatch";
            thread.Start();
        }

        // 0x1 = nome de subchave, 0x4 = valor; 0x10000000 = vale para qualquer thread (Windows 8+)
        private void Arm() {
            for (int i = 0; i < keys.Count; i++) {
                try { RegNotifyChangeKeyValue(keys[i].Handle.DangerousGetHandle(), true, 0x1 | 0x4 | 0x10000000, events[i].SafeWaitHandle.DangerousGetHandle(), true); } catch { }
            }
        }

        private void Run() {
            var handles = new WaitHandle[events.Count + 1];
            handles[0] = stop;
            for (int i = 0; i < events.Count; i++) handles[i + 1] = events[i];
            while (true) {
                int which;
                try { which = WaitHandle.WaitAny(handles); } catch { return; }
                if (which == 0) return;
                if (stop.WaitOne(150)) return;   // agrupa a rajada de gravações do Windows
                Arm();
                if (!stop.WaitOne(0)) dispatcher.BeginInvoke(onChange);
            }
        }

        public void Dispose() {
            stop.Set();
            if (thread != null) thread.Join(500);
            foreach (RegistryKey key in keys) { try { key.Close(); } catch { } }
        }
    }
}
