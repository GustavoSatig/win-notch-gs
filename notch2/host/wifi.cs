// Wi-Fi pela wlanapi.dll (API do próprio Windows, sem admin e sem depender do idioma do sistema):
// buscar, listar redes e redes salvas, conectar, criar perfil (rede nova, aberta ou oculta) e esquecer.
// Compila no Add-Type do PowerShell 5.1 (C# 5). Cada chamada abre e fecha o próprio handle.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace Notch2.Wifi {
    // Rede por perto (uma por nome, com o melhor sinal)
    public class Network {
        public string Ssid;
        public int Signal;          // 0 a 100
        public string Security;     // open | wpa2 | wpa3 | enterprise | other
        public bool Connectable;    // dá para entrar com um formulário simples (aberta, WPA2 ou WPA3)
        public string Profile;      // nome do perfil salvo no Windows ("" = rede nova)
    }

    public class NetworkList {
        public int Error;           // 0 = ok; 5 = acesso negado (Localização desligada); -1 = sem placa Wi-Fi
        public Network[] Items = new Network[0];
    }

    public class ProfileResult {
        public int Error;
        public int Reason;          // WLAN_REASON_CODE quando o perfil é recusado
    }

    public class LinkStatus {
        public int Error;
        public int State;           // 0 sem placa, 1 conectado, 3 desconectando, 4 desconectado, 5 associando, 6 procurando, 7 autenticando
        public string Profile = "";
        public string Ssid = "";
        public int Signal;
    }

    // Perfil do Windows (XML) montado em memória. Funções puras: nada de arquivo, nada de log.
    public static class Profile {
        // Nome da rede: 1 a 32 bytes em UTF-8, sem caractere de controle. Devolve null se estiver certo, ou o motivo.
        public static string CheckSsid(string ssid) {
            if (string.IsNullOrEmpty(ssid)) return "ssid";
            int bytes = Encoding.UTF8.GetByteCount(ssid);
            if (bytes < 1 || bytes > 32) return "ssid";
            foreach (char c in ssid) if (c < 0x20 || c == 0x7f) return "ssid";
            return null;
        }

        static bool IsHex64(string text) {
            if (text.Length != 64) return false;
            foreach (char c in text) {
                bool ok = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
                if (!ok) return false;
            }
            return true;
        }

        // Senha: 8 a 63 caracteres (bytes em UTF-8), ou 64 em hexadecimal (só WPA2). Rede aberta não tem senha.
        // Devolve null se estiver certa, ou o motivo: password-length | password-chars | security.
        public static string CheckPassword(string security, string password) {
            if (security == "open") return null;
            if (security != "wpa2" && security != "wpa3") return "security";
            if (password == null) password = "";
            foreach (char c in password) if (c < 0x20 || c == 0x7f) return "password-chars";
            if (IsHex64(password)) return security == "wpa2" ? null : "password-length";
            int bytes = Encoding.UTF8.GetByteCount(password);
            if (bytes < 8 || bytes > 63) return "password-length";
            return null;
        }

        public static string Hex(string ssid) {
            byte[] raw = Encoding.UTF8.GetBytes(ssid);
            var sb = new StringBuilder(raw.Length * 2);
            foreach (byte b in raw) sb.Append(b.ToString("X2"));
            return sb.ToString();
        }

        // Escapa o texto para dentro de um elemento XML (& < > " ')
        public static string Esc(string text) {
            var sb = new StringBuilder(text.Length + 8);
            foreach (char c in text) {
                switch (c) {
                    case '&': sb.Append("&amp;"); break;
                    case '<': sb.Append("&lt;"); break;
                    case '>': sb.Append("&gt;"); break;
                    case '"': sb.Append("&quot;"); break;
                    case '\'': sb.Append("&apos;"); break;
                    default: sb.Append(c); break;
                }
            }
            return sb.ToString();
        }

        // XML do perfil: nome do perfil = nome da rede; WPA2-PSK/AES, WPA3-SAE/AES ou aberta; hidden = nonBroadcast.
        // Joga ArgumentException se o nome, a segurança ou a senha não passam na validação.
        public static string Build(string ssid, string security, string password, bool hidden) {
            if (CheckSsid(ssid) != null) throw new ArgumentException("ssid");
            string bad = CheckPassword(security, password);
            if (bad != null) throw new ArgumentException(bad);

            var x = new StringBuilder();
            x.Append("<?xml version=\"1.0\"?>");
            x.Append("<WLANProfile xmlns=\"http://www.microsoft.com/networking/WLAN/profile/v1\">");
            x.Append("<name>").Append(Esc(ssid)).Append("</name>");
            x.Append("<SSIDConfig><SSID><hex>").Append(Hex(ssid)).Append("</hex><name>").Append(Esc(ssid)).Append("</name></SSID>");
            if (hidden) x.Append("<nonBroadcast>true</nonBroadcast>");
            x.Append("</SSIDConfig>");
            x.Append("<connectionType>ESS</connectionType><connectionMode>auto</connectionMode>");
            x.Append("<MSM><security><authEncryption>");
            if (security == "open") {
                x.Append("<authentication>open</authentication><encryption>none</encryption><useOneX>false</useOneX></authEncryption>");
            } else {
                x.Append("<authentication>").Append(security == "wpa3" ? "WPA3SAE" : "WPA2PSK").Append("</authentication>");
                x.Append("<encryption>AES</encryption><useOneX>false</useOneX></authEncryption>");
                x.Append("<sharedKey><keyType>").Append(IsHex64(password) ? "networkKey" : "passPhrase").Append("</keyType>");
                x.Append("<protected>false</protected><keyMaterial>").Append(Esc(password)).Append("</keyMaterial></sharedKey>");
            }
            x.Append("</security></MSM></WLANProfile>");
            return x.ToString();
        }
    }

    public static class Wlan {
        const int ERROR_ACCESS_DENIED = 5;
        public const int NoInterface = -1;

        [DllImport("wlanapi.dll")] static extern int WlanOpenHandle(uint clientVersion, IntPtr reserved, out uint negotiated, out IntPtr handle);
        [DllImport("wlanapi.dll")] static extern int WlanCloseHandle(IntPtr handle, IntPtr reserved);
        [DllImport("wlanapi.dll")] static extern void WlanFreeMemory(IntPtr memory);
        [DllImport("wlanapi.dll")] static extern int WlanEnumInterfaces(IntPtr handle, IntPtr reserved, out IntPtr list);
        [DllImport("wlanapi.dll")] static extern int WlanScan(IntPtr handle, ref Guid iface, IntPtr ssid, IntPtr ie, IntPtr reserved);
        [DllImport("wlanapi.dll")] static extern int WlanGetAvailableNetworkList(IntPtr handle, ref Guid iface, uint flags, IntPtr reserved, out IntPtr list);
        [DllImport("wlanapi.dll")] static extern int WlanGetProfileList(IntPtr handle, ref Guid iface, IntPtr reserved, out IntPtr list);
        [DllImport("wlanapi.dll", CharSet = CharSet.Unicode)] static extern int WlanSetProfile(IntPtr handle, ref Guid iface, uint flags, string xml, string sddl, bool overwrite, IntPtr reserved, out uint reason);
        [DllImport("wlanapi.dll", CharSet = CharSet.Unicode)] static extern int WlanDeleteProfile(IntPtr handle, ref Guid iface, string name, IntPtr reserved);
        [DllImport("wlanapi.dll")] static extern int WlanConnect(IntPtr handle, ref Guid iface, ref ConnectParams p, IntPtr reserved);
        [DllImport("wlanapi.dll")] static extern int WlanQueryInterface(IntPtr handle, ref Guid iface, int opcode, IntPtr reserved, out int size, out IntPtr data, IntPtr type);

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct InterfaceInfo {
            public Guid Id;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string Description;
            public int State;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct AvailableNetwork {
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string ProfileName;
            public uint SsidLength;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 32)] public byte[] Ssid;
            public int BssType;
            public uint BssidCount;
            public int Connectable;
            public uint NotConnectableReason;
            public uint PhyCount;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 8)] public int[] PhyTypes;
            public int MorePhyTypes;
            public uint Quality;
            public int SecurityEnabled;
            public int Auth;
            public int Cipher;
            public uint Flags;
            public uint Reserved;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct ProfileInfo {
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string Name;
            public uint Flags;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct ConnectionAttributes {
            public int State;
            public int Mode;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string ProfileName;
            public uint SsidLength;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 32)] public byte[] Ssid;
            public int BssType;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 6)] public byte[] Bssid;
            public int PhyType;
            public uint PhyIndex;
            public uint Quality;
            public uint RxRate;
            public uint TxRate;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct ConnectParams {
            public int Mode;   // 0 = por perfil
            [MarshalAs(UnmanagedType.LPWStr)] public string Profile;
            public IntPtr Ssid;
            public IntPtr BssidList;
            public int BssType;   // 1 = infraestrutura
            public uint Flags;    // 1 = rede oculta
        }

        // Tamanhos das estruturas nativas (conferência: 532, 628, 516)
        public static int[] StructSizes() {
            return new int[] { Marshal.SizeOf(typeof(InterfaceInfo)), Marshal.SizeOf(typeof(AvailableNetwork)), Marshal.SizeOf(typeof(ProfileInfo)) };
        }

        // Sessão: handle aberto mais a primeira placa Wi-Fi física
        class Session : IDisposable {
            public IntPtr Handle;
            public Guid Iface;
            public string Description = "";
            public int Error;

            public static Session Open() {
                var s = new Session();
                uint negotiated;
                s.Error = WlanOpenHandle(2, IntPtr.Zero, out negotiated, out s.Handle);
                if (s.Error != 0) { s.Handle = IntPtr.Zero; return s; }
                IntPtr list;
                s.Error = WlanEnumInterfaces(s.Handle, IntPtr.Zero, out list);
                if (s.Error != 0) return s;
                try {
                    InterfaceInfo[] all = ReadItems<InterfaceInfo>(list);
                    int pick = -1;
                    for (int i = 0; i < all.Length && pick < 0; i++) {
                        string d = all[i].Description ?? "";
                        if (d.IndexOf("Virtual", StringComparison.OrdinalIgnoreCase) < 0 && d.IndexOf("Direct", StringComparison.OrdinalIgnoreCase) < 0) pick = i;
                    }
                    if (pick < 0 && all.Length > 0) pick = 0;
                    if (pick < 0) { s.Error = NoInterface; return s; }
                    s.Iface = all[pick].Id;
                    s.Description = all[pick].Description ?? "";
                } finally { WlanFreeMemory(list); }
                return s;
            }

            public void Dispose() {
                if (Handle != IntPtr.Zero) { WlanCloseHandle(Handle, IntPtr.Zero); Handle = IntPtr.Zero; }
            }
        }

        // Lista nativa: contagem (4 bytes), índice (4 bytes) e os itens em seguida
        static T[] ReadItems<T>(IntPtr list) where T : struct {
            int count = Marshal.ReadInt32(list);
            int size = Marshal.SizeOf(typeof(T));
            var items = new T[count];
            for (int i = 0; i < count; i++) items[i] = (T)Marshal.PtrToStructure(new IntPtr(list.ToInt64() + 8 + (long)i * size), typeof(T));
            return items;
        }

        // open | wpa2 | wpa3 | enterprise | other, pelo algoritmo de autenticação do Windows
        // (1 aberta, 2 compartilhada/WEP, 3 WPA, 4 WPA-PSK, 6 WPA2 corporativa, 7 WPA2-PSK, 8 WPA3 corporativa, 9 WPA3-SAE, 10 OWE, 11 WPA3 corporativa)
        public static string Classify(bool secured, int auth, int cipher) {
            if (!secured) return "open";
            if (auth == 7) return "wpa2";
            if (auth == 9) return "wpa3";
            if (auth == 3 || auth == 6 || auth == 8 || auth == 11) return "enterprise";
            return "other";
        }

        static string SsidText(byte[] bytes, uint length) {
            if (bytes == null || length == 0) return "";
            int n = (int)Math.Min(length, (uint)bytes.Length);
            return Encoding.UTF8.GetString(bytes, 0, n);
        }

        public static string Description() {
            using (Session s = Session.Open()) return s.Error == 0 ? s.Description : "";
        }

        // Dispara uma busca (o resultado chega em alguns segundos). 0 = ok; 5 = Localização desligada no Windows
        public static int Scan() {
            using (Session s = Session.Open()) {
                if (s.Error != 0) return s.Error;
                Guid id = s.Iface;
                return WlanScan(s.Handle, ref id, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
            }
        }

        // Redes por perto (a busca mais recente do Windows), uma por nome, melhor sinal primeiro
        public static NetworkList Networks() {
            var result = new NetworkList();
            using (Session s = Session.Open()) {
                if (s.Error != 0) { result.Error = s.Error; return result; }
                Guid id = s.Iface;
                IntPtr list;
                int err = WlanGetAvailableNetworkList(s.Handle, ref id, 0, IntPtr.Zero, out list);
                if (err != 0) { result.Error = err; return result; }
                try { result.Items = ParseNetworks(list); } finally { WlanFreeMemory(list); }
            }
            return result;
        }

        // Lista nativa de redes (WLAN_AVAILABLE_NETWORK_LIST) para a lista da interface; público para teste com memória montada
        public static Network[] ParseNetworks(IntPtr list) {
            var byName = new Dictionary<string, Network>();
            var order = new List<Network>();
            foreach (AvailableNetwork n in ReadItems<AvailableNetwork>(list)) {
                string ssid = SsidText(n.Ssid, n.SsidLength);
                if (ssid.Length == 0) continue;   // rede oculta sem perfil: sem nome para mostrar
                string security = Classify(n.SecurityEnabled != 0, n.Auth, n.Cipher);
                bool connectable = n.Connectable != 0 && (security == "open" || security == "wpa2" || security == "wpa3");
                string profile = n.ProfileName ?? "";
                Network known;
                if (byName.TryGetValue(ssid, out known)) {
                    if (profile.Length > 0 && known.Profile.Length == 0) known.Profile = profile;
                    if ((int)n.Quality > known.Signal) { known.Signal = (int)n.Quality; known.Security = security; known.Connectable = connectable; }
                    continue;
                }
                known = new Network { Ssid = ssid, Signal = (int)n.Quality, Security = security, Connectable = connectable, Profile = profile };
                byName[ssid] = known;
                order.Add(known);
            }
            order.Sort(delegate(Network a, Network b) { return b.Signal.CompareTo(a.Signal); });
            return order.ToArray();
        }

        // Nomes dos perfis salvos (do usuário e de todos os usuários); null se não deu para ler
        public static string[] Profiles() {
            using (Session s = Session.Open()) {
                if (s.Error != 0) return null;
                Guid id = s.Iface;
                IntPtr list;
                if (WlanGetProfileList(s.Handle, ref id, IntPtr.Zero, out list) != 0) return null;
                try {
                    var names = new List<string>();
                    foreach (ProfileInfo p in ReadItems<ProfileInfo>(list)) if (!string.IsNullOrEmpty(p.Name)) names.Add(p.Name);
                    return names.ToArray();
                } finally { WlanFreeMemory(list); }
            }
        }

        // Grava o perfil (XML na memória, direto para o Windows). allUsers = false grava só para o usuário.
        // Não substitui um perfil que já existe.
        public static ProfileResult SetProfile(string xml, bool allUsers) {
            var r = new ProfileResult();
            using (Session s = Session.Open()) {
                if (s.Error != 0) { r.Error = s.Error; return r; }
                Guid id = s.Iface;
                uint reason;
                r.Error = WlanSetProfile(s.Handle, ref id, allUsers ? 0u : 2u, xml, null, false, IntPtr.Zero, out reason);
                r.Reason = (int)reason;
            }
            return r;
        }

        // Conecta por perfil salvo. 0 = pedido aceito (a conexão acontece depois)
        public static int Connect(string profile, bool hidden) {
            using (Session s = Session.Open()) {
                if (s.Error != 0) return s.Error;
                Guid id = s.Iface;
                var p = new ConnectParams();
                p.Mode = 0; p.Profile = profile; p.Ssid = IntPtr.Zero; p.BssidList = IntPtr.Zero; p.BssType = 1; p.Flags = hidden ? 1u : 0u;
                return WlanConnect(s.Handle, ref id, ref p, IntPtr.Zero);
            }
        }

        // Apaga um perfil salvo (do usuário ou de todos, o Windows acha)
        public static int Delete(string profile) {
            using (Session s = Session.Open()) {
                if (s.Error != 0) return s.Error;
                Guid id = s.Iface;
                return WlanDeleteProfile(s.Handle, ref id, profile, IntPtr.Zero);
            }
        }

        // Estado da placa (e, conectado, o perfil, o nome e o sinal da rede atual)
        public static LinkStatus Status() {
            var r = new LinkStatus();
            using (Session s = Session.Open()) {
                if (s.Error != 0) { r.Error = s.Error; return r; }
                Guid id = s.Iface;
                int size; IntPtr data;
                int err = WlanQueryInterface(s.Handle, ref id, 6, IntPtr.Zero, out size, out data, IntPtr.Zero);   // 6 = estado da placa
                if (err != 0) { r.Error = err; return r; }
                try { r.State = Marshal.ReadInt32(data); } finally { WlanFreeMemory(data); }
                if (r.State != 1) return r;
                err = WlanQueryInterface(s.Handle, ref id, 7, IntPtr.Zero, out size, out data, IntPtr.Zero);   // 7 = conexão atual
                if (err != 0) return r;
                try {
                    var c = (ConnectionAttributes)Marshal.PtrToStructure(data, typeof(ConnectionAttributes));
                    r.Profile = c.ProfileName ?? "";
                    r.Ssid = SsidText(c.Ssid, c.SsidLength);
                    r.Signal = (int)c.Quality;
                } finally { WlanFreeMemory(data); }
            }
            return r;
        }
    }
}
