// Áudio do notch (Core Audio, sem nada instalado): saídas e entradas, trocar a padrão, volume por app e microfone
// Compilado em memória pelo host (Add-Type do PowerShell 5.1 = C# 5: sem ?., $"", out var)
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace Notch2.Sound {
    [StructLayout(LayoutKind.Sequential)]
    struct PropertyKey { public Guid Fmtid; public int Pid; }

    [StructLayout(LayoutKind.Sequential)]
    struct PropVariant { public ushort Vt; public ushort R1, R2, R3; public IntPtr P; public IntPtr P2; }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore {
        int GetCount(out int count);
        int GetAt(int index, out PropertyKey key);
        int GetValue(ref PropertyKey key, out PropVariant value);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice {
        int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
        int OpenPropertyStore(int access, out IPropertyStore store);
        int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
        int GetState(out int state);
    }

    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceCollection {
        int GetCount(out int count);
        int Item(int index, out IMMDevice device);
    }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator {
        int EnumAudioEndpoints(int flow, int stateMask, out IMMDeviceCollection devices);
        int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
        int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
    }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume {
        int RegisterControlChangeNotify(IntPtr p); int UnregisterControlChangeNotify(IntPtr p); int GetChannelCount(out int c);
        int SetMasterVolumeLevel(float db, ref Guid ctx); int SetMasterVolumeLevelScalar(float level, ref Guid ctx);
        int GetMasterVolumeLevel(out float db); int GetMasterVolumeLevelScalar(out float level);
        int SetChannelVolumeLevel(uint ch, float db, ref Guid ctx); int SetChannelVolumeLevelScalar(uint ch, float level, ref Guid ctx);
        int GetChannelVolumeLevel(uint ch, out float db); int GetChannelVolumeLevelScalar(uint ch, out float level);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }

    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionManager2 {
        int GetAudioSessionControl(IntPtr guid, int flags, out IntPtr control);
        int GetSimpleAudioVolume(IntPtr guid, int flags, out IntPtr volume);
        int GetSessionEnumerator(out IAudioSessionEnumerator sessions);
    }

    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionEnumerator {
        int GetCount(out int count);
        int GetSession(int index, out IAudioSessionControl2 session);
    }

    [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionControl2 {
        int GetState(out int state);
        int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string name);
        int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string name, ref Guid ctx);
        int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string path);
        int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string path, ref Guid ctx);
        int GetGroupingParam(out Guid group);
        int SetGroupingParam(ref Guid group, ref Guid ctx);
        int RegisterAudioSessionNotification(IntPtr client);
        int UnregisterAudioSessionNotification(IntPtr client);
        int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
        int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
        int GetProcessId(out uint pid);
        [PreserveSig] int IsSystemSoundsSession();
    }

    [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISimpleAudioVolume {
        int SetMasterVolume(float level, ref Guid ctx);
        int GetMasterVolume(out float level);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx);
        int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }

    // Interface sem documentação oficial (usada pelo próprio Windows e por apps como o EarTrumpet) para trocar o dispositivo padrão
    [ComImport, Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPolicyConfig {
        int GetMixFormat(IntPtr a, IntPtr b); int GetDeviceFormat(IntPtr a, int b, IntPtr c); int ResetDeviceFormat(IntPtr a);
        int SetDeviceFormat(IntPtr a, IntPtr b, IntPtr c); int GetProcessingPeriod(IntPtr a, int b, IntPtr c, IntPtr d);
        int SetProcessingPeriod(IntPtr a, IntPtr b); int GetShareMode(IntPtr a, IntPtr b); int SetShareMode(IntPtr a, IntPtr b);
        int GetPropertyValue(IntPtr a, IntPtr b, IntPtr c); int SetPropertyValue(IntPtr a, IntPtr b, IntPtr c);
        int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
    }

    /// <summary>Saída ou entrada de áudio</summary>
    public class Endpoint {
        public string Id; public string Name; public bool IsDefault;
    }

    /// <summary>App tocando som na saída padrão (volume 0-100)</summary>
    public class AppSession {
        public uint Pid; public string Name; public int Volume; public bool Muted; public bool System;
    }

    public static class Devices {
        const int OUTPUT = 0, INPUT = 1, ACTIVE = 1, MULTIMEDIA = 1;
        static readonly Guid FRIENDLY_NAME = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0");   // PKEY_Device_FriendlyName, pid 14
        static readonly Guid SESSION_MANAGER = new Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F");
        static readonly Guid ENDPOINT_VOLUME = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
        [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVariant pv);

        // Cria pelo CLSID (o host já tem outra classe COM com o mesmo id: "new" devolveria a dela e o cast falha)
        static object Create(string clsid) { return Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid(clsid))); }
        static IMMDeviceEnumerator Enumerator() { return (IMMDeviceEnumerator)Create("BCDE0395-E52F-467C-8E3D-C4579291692E"); }

        static string NameOf(IMMDevice device) {
            IPropertyStore store;
            if (device.OpenPropertyStore(0, out store) != 0) return "";
            var key = new PropertyKey { Fmtid = FRIENDLY_NAME, Pid = 14 };
            PropVariant v;
            if (store.GetValue(ref key, out v) != 0) return "";
            string name = v.Vt == 31 ? Marshal.PtrToStringUni(v.P) : "";   // 31 = texto (LPWSTR)
            PropVariantClear(ref v);
            return name ?? "";
        }

        static string DefaultId(int flow) {
            IMMDevice d;
            if (Enumerator().GetDefaultAudioEndpoint(flow, MULTIMEDIA, out d) != 0 || d == null) return null;
            string id; d.GetId(out id);
            return id;
        }

        /// <summary>Dispositivos ativos: input = false para saídas (alto-falante, fone, monitor), true para microfones</summary>
        public static List<Endpoint> List(bool input) {
            int flow = input ? INPUT : OUTPUT;
            var result = new List<Endpoint>();
            IMMDeviceCollection all;
            if (Enumerator().EnumAudioEndpoints(flow, ACTIVE, out all) != 0) return result;
            string current = DefaultId(flow);
            int count; all.GetCount(out count);
            for (int i = 0; i < count; i++) {
                IMMDevice d; all.Item(i, out d);
                string id; d.GetId(out id);
                result.Add(new Endpoint { Id = id, Name = NameOf(d), IsDefault = id == current });
            }
            return result;
        }

        /// <summary>Vira o dispositivo padrão (para todos os usos: multimídia, comunicação e sons do sistema)</summary>
        public static void SetDefault(string id) {
            var policy = (IPolicyConfig)Create("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9");   // PolicyConfigClient
            for (int role = 0; role < 3; role++) Marshal.ThrowExceptionForHR(policy.SetDefaultEndpoint(id, role));
        }

        static IAudioEndpointVolume Volume(int flow) {
            IMMDevice d;
            Marshal.ThrowExceptionForHR(Enumerator().GetDefaultAudioEndpoint(flow, MULTIMEDIA, out d));
            var iid = ENDPOINT_VOLUME; object o;
            Marshal.ThrowExceptionForHR(d.Activate(ref iid, 23, IntPtr.Zero, out o));
            return (IAudioEndpointVolume)o;
        }

        /// <summary>Microfone padrão: [volume 0-100, mudo 1/0]; null sem microfone</summary>
        public static int[] Mic() {
            try {
                var v = Volume(INPUT); float level; bool mute;
                v.GetMasterVolumeLevelScalar(out level); v.GetMute(out mute);
                return new int[] { (int)Math.Round(level * 100), mute ? 1 : 0 };
            } catch { return null; }
        }
        public static void SetMicMute(bool mute) { var g = Guid.Empty; Volume(INPUT).SetMute(mute, ref g); }

        static IAudioSessionEnumerator Sessions() {
            IMMDevice d;
            Marshal.ThrowExceptionForHR(Enumerator().GetDefaultAudioEndpoint(OUTPUT, MULTIMEDIA, out d));
            var iid = SESSION_MANAGER; object o;
            Marshal.ThrowExceptionForHR(d.Activate(ref iid, 23, IntPtr.Zero, out o));
            IAudioSessionEnumerator list;
            Marshal.ThrowExceptionForHR(((IAudioSessionManager2)o).GetSessionEnumerator(out list));
            return list;
        }

        /// <summary>Apps com som na saída padrão (sessões expiradas ficam de fora; um app com várias sessões aparece uma vez)</summary>
        public static List<AppSession> Apps() {
            var result = new List<AppSession>();
            var seen = new HashSet<uint>();
            var list = Sessions();
            int count; list.GetCount(out count);
            for (int i = 0; i < count; i++) {
                IAudioSessionControl2 s; list.GetSession(i, out s);
                int state; s.GetState(out state);
                if (state == 2) continue;   // 2 = expirada (app já fechou o som)
                uint pid; s.GetProcessId(out pid);
                bool system = s.IsSystemSoundsSession() == 0;
                if (!system && (pid == 0 || seen.Contains(pid))) continue;
                seen.Add(pid);
                string name; s.GetDisplayName(out name);
                var vol = (ISimpleAudioVolume)s;
                float level; bool mute;
                vol.GetMasterVolume(out level); vol.GetMute(out mute);
                result.Add(new AppSession { Pid = system ? 0 : pid, Name = name ?? "", Volume = (int)Math.Round(level * 100), Muted = mute, System = system });
            }
            return result;
        }

        /// <summary>Volume (0-100) ou mudo de um app; pid 0 = sons do sistema. Vale para todas as sessões do app</summary>
        public static void SetApp(uint pid, int volume, int mute) {
            var list = Sessions();
            int count; list.GetCount(out count);
            var g = Guid.Empty;
            for (int i = 0; i < count; i++) {
                IAudioSessionControl2 s; list.GetSession(i, out s);
                uint p; s.GetProcessId(out p);
                bool system = s.IsSystemSoundsSession() == 0;
                if (pid == 0 ? !system : (p != pid || system)) continue;
                var vol = (ISimpleAudioVolume)s;
                if (volume >= 0) vol.SetMasterVolume(Math.Max(0, Math.Min(100, volume)) / 100f, ref g);
                if (mute >= 0) vol.SetMute(mute == 1, ref g);
            }
        }
    }
}
