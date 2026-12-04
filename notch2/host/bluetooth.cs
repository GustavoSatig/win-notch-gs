// Conectar/desconectar fone Bluetooth sem admin: o mesmo pedido que o Windows usa no botão "Conectar" de um aparelho de som
// (propriedade KSPROPERTY_ONESHOT_RECONNECT / DISCONNECT do driver de áudio Bluetooth, pela topologia da saída de som).
// Só aparelhos de som; mouse, teclado e outros não têm jeito público sem admin (a tela abre as Configurações).
// Compila no Add-Type do PowerShell 5.1 (C# 5). O enumerador de áudio é criado pelo CLSID (o audio.cs usa o mesmo).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading.Tasks;

namespace Notch2.Bluetooth {
    [StructLayout(LayoutKind.Sequential)] struct PROPERTYKEY { public Guid Fmt; public int Pid; }

    [StructLayout(LayoutKind.Explicit)] struct PROPVARIANT {
        [FieldOffset(0)] public ushort Vt;
        [FieldOffset(8)] public IntPtr Ptr;
        [FieldOffset(16)] public IntPtr Pad;
    }

    [StructLayout(LayoutKind.Sequential)] struct KSPROPERTY { public Guid Set; public int Id; public int Flags; }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int GetAt(int index, out PROPERTYKEY key);
        [PreserveSig] int GetValue(ref PROPERTYKEY key, out PROPVARIANT value);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice {
        [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
        [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetState(out int state);
    }

    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceCollection {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int Item(int index, out IMMDevice device);
    }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator {
        [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection devices);
    }

    [ComImport, Guid("2A07407E-6497-4A18-9787-32F79BD0D98F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDeviceTopology {
        [PreserveSig] int GetConnectorCount(out int count);
        [PreserveSig] int GetConnector(int index, out IConnector connector);
    }

    [ComImport, Guid("9C2C4058-23F5-41DE-877A-DF3AF236A09E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IConnector {
        [PreserveSig] int GetType(out int type);
        [PreserveSig] int GetDataFlow(out int flow);
        [PreserveSig] int ConnectTo(IConnector other);
        [PreserveSig] int Disconnect();
        [PreserveSig] int IsConnected(out int connected);
        [PreserveSig] int GetConnectedTo(out IConnector other);
    }

    [ComImport, Guid("AE2DE0E4-5BCA-4F2D-AA46-5D13F8FDB3A9"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPart {
        [PreserveSig] int GetName(out IntPtr name);
        [PreserveSig] int GetLocalId(out int id);
        [PreserveSig] int GetGlobalId(out IntPtr id);
        [PreserveSig] int GetPartType(out int type);
        [PreserveSig] int GetSubType(out Guid sub);
        [PreserveSig] int GetControlInterfaceCount(out int count);
        [PreserveSig] int GetControlInterface(int index, out IntPtr iface);
        [PreserveSig] int EnumPartsIncoming(out IntPtr parts);
        [PreserveSig] int EnumPartsOutgoing(out IntPtr parts);
        [PreserveSig] int GetTopologyObject(out IntPtr topology);
        [PreserveSig] int Activate(int clsCtx, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
    }

    [ComImport, Guid("28F54685-06FD-11D2-B27A-00A0C9223196"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IKsControl {
        [PreserveSig] int KsProperty(ref KSPROPERTY property, int propertyLength, IntPtr data, int dataLength, out int returned);
    }

    public static class AudioLink {
        [DllImport("ole32.dll")] static extern int PropVariantClear(ref PROPVARIANT pv);

        const string ENUMERATOR_CLSID = "BCDE0395-E52F-467C-8E3D-C4579291692E";
        static readonly Guid IID_TOPOLOGY = new Guid("2A07407E-6497-4A18-9787-32F79BD0D98F");
        static readonly Guid IID_KSCONTROL = new Guid("28F54685-06FD-11D2-B27A-00A0C9223196");
        static readonly Guid KSPROPSETID_BTAUDIO = new Guid("7FA06C40-B8F6-4C7E-8556-E8C33A12E54D");
        const int ONESHOT_RECONNECT = 0, ONESHOT_DISCONNECT = 1, KSPROPERTY_TYPE_GET = 1;
        const int ALL_FLOWS = 2, ALL_STATES = 0xF, CLSCTX_ALL = 0x17, CLSCTX_INPROC = 1;
        static readonly Guid CONTAINER_FMT = new Guid("8C7ED206-3F8A-4827-B3AB-AE9E1FAEFC6C");   // PKEY_Device_ContainerId, pid 2

        static IMMDeviceEnumerator Enumerator() {
            return (IMMDeviceEnumerator)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid(ENUMERATOR_CLSID)));
        }

        // Saídas e microfones (em qualquer estado, inclusive desconectados) com o id do contêiner
        static List<KeyValuePair<string, IMMDevice>> Endpoints() {
            var list = new List<KeyValuePair<string, IMMDevice>>();
            IMMDeviceCollection all;
            if (Enumerator().EnumAudioEndpoints(ALL_FLOWS, ALL_STATES, out all) != 0) return list;
            int count; all.GetCount(out count);
            for (int i = 0; i < count; i++) {
                IMMDevice dev; if (all.Item(i, out dev) != 0) continue;
                IPropertyStore store; if (dev.OpenPropertyStore(0, out store) != 0) continue;
                var key = new PROPERTYKEY { Fmt = CONTAINER_FMT, Pid = 2 };
                PROPVARIANT pv;
                if (store.GetValue(ref key, out pv) != 0) continue;
                try {
                    if (pv.Vt == 72 && pv.Ptr != IntPtr.Zero) {   // VT_CLSID
                        var g = (Guid)Marshal.PtrToStructure(pv.Ptr, typeof(Guid));
                        list.Add(new KeyValuePair<string, IMMDevice>(g.ToString(), dev));
                    }
                } finally { PropVariantClear(ref pv); }
            }
            return list;
        }

        // Contêineres que têm saída ou microfone (o aparelho é de som: dá para conectar/desconectar por aqui)
        public static HashSet<string> AudioContainers() {
            var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            try { foreach (var e in Endpoints()) set.Add(e.Key); } catch { }
            return set;
        }

        public static Task<HashSet<string>> AudioContainersAsync() { return Task.Run(() => AudioContainers()); }

        // Controle do driver de áudio Bluetooth por trás de uma saída (null se não for Bluetooth ou não estiver disponível)
        static IKsControl KsControlOf(IMMDevice dev) {
            var iid = IID_TOPOLOGY; object o;
            if (dev.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out o) != 0 || o == null) return null;
            var topology = (IDeviceTopology)o;
            IConnector connector, other;
            if (topology.GetConnector(0, out connector) != 0 || connector.GetConnectedTo(out other) != 0 || other == null) return null;
            var part = other as IPart;
            if (part == null) return null;
            var kid = IID_KSCONTROL; object k;
            if (part.Activate(CLSCTX_INPROC, ref kid, out k) != 0 || k == null) return null;
            return k as IKsControl;
        }

        /// <summary>Quantas saídas do aparelho têm o controle do driver Bluetooth (teste de leitura: nada é enviado ao aparelho)</summary>
        public static int CountControls(string containerId) {
            int n = 0;
            foreach (var e in Endpoints()) {
                if (!string.Equals(e.Key, containerId, StringComparison.OrdinalIgnoreCase)) continue;
                try { if (KsControlOf(e.Value) != null) n++; } catch { }
            }
            return n;
        }

        /// <summary>Pede ao driver para conectar (true) ou desconectar (false) o aparelho; devolve quantas saídas aceitaram</summary>
        public static int Set(string containerId, bool connect) {
            int ok = 0;
            foreach (var e in Endpoints()) {
                if (!string.Equals(e.Key, containerId, StringComparison.OrdinalIgnoreCase)) continue;
                try {
                    var ks = KsControlOf(e.Value);
                    if (ks == null) continue;
                    var prop = new KSPROPERTY { Set = KSPROPSETID_BTAUDIO, Id = connect ? ONESHOT_RECONNECT : ONESHOT_DISCONNECT, Flags = KSPROPERTY_TYPE_GET };
                    int returned;
                    if (ks.KsProperty(ref prop, Marshal.SizeOf(prop), IntPtr.Zero, 0, out returned) >= 0) ok++;
                } catch { }
            }
            return ok;
        }

        public static Task<int> SetAsync(string containerId, bool connect) { return Task.Run(() => Set(containerId, connect)); }
    }
}
