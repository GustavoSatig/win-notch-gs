// Configurações rápidas do Windows sem abrir as Configurações: modo avião e projetar a tela.
//  - Airplane: o gerenciador de rádios do sistema (IRadioManager, o mesmo do botão de avião do Windows). Liga/desliga todos os rádios de uma vez.
//  - Display:  a topologia das telas (QueryDisplayConfig lê; SetDisplayConfig aplica o mesmo que o Win+P / DisplaySwitch.exe).
// O hotspot é do WinRT e fica no quick-settings.ps1.
// Compila no Add-Type do PowerShell 5.1 (C# 5: sem ?., $"" nem out var). O gerenciador é criado pelo CLSID.
// As ações (SetAsync, ApplyAsync) rodam numa thread própria e devolvem Task<int> (0 = deu certo): a janela do notch não trava.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;

namespace Notch2.Quick {
    [ComImport, Guid("DB3AFBFB-08E6-46C6-AA70-BF9A34C30AB7"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IRadioManager {
        [PreserveSig] int IsRMSupported(out uint state);
        [PreserveSig] int GetUIRadioInstances(out IntPtr instances);
        [PreserveSig] int GetSystemRadioState(out int enabled, out int sliderPresent, out int reason);
        [PreserveSig] int Refresh();
        [PreserveSig] int OnHardwareSliderChange(int on, int sliderPresent);
        [PreserveSig] int SetSystemRadioState(int enabled);
    }

    public static class Airplane {
        const string CLSID_RADIO_MANAGER = "581333F6-28DB-41BE-BC7A-FF201F12F3F6";

        static IRadioManager Create() {
            return (IRadioManager)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid(CLSID_RADIO_MANAGER)));
        }

        /// <summary>1 = modo avião ligado, 0 = desligado, -1 = o Windows não respondeu (sem gerenciador de rádios)</summary>
        public static int Get() {
            IRadioManager manager = null;
            try {
                manager = Create();
                int enabled, slider, reason;
                if (manager.GetSystemRadioState(out enabled, out slider, out reason) != 0) return -1;
                return enabled != 0 ? 0 : 1;   // "enabled" = rádios ligados; avião = rádios desligados
            } catch { return -1; }
            finally { if (manager != null) Marshal.ReleaseComObject(manager); }
        }

        /// <summary>Liga (on = true) ou desliga o modo avião; devolve o HRESULT (0 = deu certo)</summary>
        public static int Set(bool on) {
            IRadioManager manager = null;
            try {
                manager = Create();
                return manager.SetSystemRadioState(on ? 0 : 1);
            } catch (Exception e) { return e is COMException ? ((COMException)e).ErrorCode : -1; }
            finally { if (manager != null) Marshal.ReleaseComObject(manager); }
        }

        public static Task<int> SetAsync(bool on) { return Sta.Run(delegate () { return Set(on); }); }
    }

    // Thread de apartamento único (STA) por pedido: COM do Windows sem prender a janela do notch
    static class Sta {
        public static Task<int> Run(Func<int> work) {
            var done = new TaskCompletionSource<int>();
            var thread = new Thread(delegate () {
                try { done.SetResult(work()); } catch (Exception e) { done.SetException(e); }
            });
            thread.SetApartmentState(ApartmentState.STA);
            thread.IsBackground = true;
            thread.Start();
            return done.Task;
        }
    }

    public class DisplayState {
        public int Error;           // 0 = leu; outro valor = o Windows recusou a leitura
        public int Screens;         // telas ligadas fisicamente (cada uma conta uma vez, mesmo desativada)
        public string Mode;         // internal | clone | extend | external; null = não deu para saber
        public bool Available { get { return Screens >= 2; } }   // só há o que projetar com 2 telas ou mais
    }

    public static class Display {
        // DISPLAYCONFIG_TOPOLOGY_ID
        const uint TOPOLOGY_INTERNAL = 0x1, TOPOLOGY_CLONE = 0x2, TOPOLOGY_EXTEND = 0x4, TOPOLOGY_EXTERNAL = 0x8;
        const uint QDC_ALL_PATHS = 0x1, QDC_DATABASE_CURRENT = 0x4;
        const uint SDC_APPLY = 0x80;

        [StructLayout(LayoutKind.Sequential)] struct LUID { public uint LowPart; public int HighPart; }
        [StructLayout(LayoutKind.Sequential)] struct PATH_SOURCE { public LUID adapterId; public uint id; public uint modeInfoIdx; public uint statusFlags; }
        [StructLayout(LayoutKind.Sequential)] struct RATIONAL { public uint Numerator, Denominator; }
        [StructLayout(LayoutKind.Sequential)]
        struct PATH_TARGET {
            public LUID adapterId; public uint id; public uint modeInfoIdx; public uint outputTechnology; public uint rotation;
            public uint scaling; public RATIONAL refreshRate; public uint scanLineOrdering; public int targetAvailable; public uint statusFlags;
        }
        [StructLayout(LayoutKind.Sequential)] struct PATH_INFO { public PATH_SOURCE sourceInfo; public PATH_TARGET targetInfo; public uint flags; }
        [StructLayout(LayoutKind.Sequential, Size = 64)] struct MODE_INFO { public uint infoType; }

        [DllImport("user32.dll")] static extern int GetDisplayConfigBufferSizes(uint flags, out uint paths, out uint modes);
        [DllImport("user32.dll", EntryPoint = "QueryDisplayConfig")] static extern int QueryTopology(uint flags, ref uint paths, [Out] PATH_INFO[] pathArray, ref uint modes, [Out] MODE_INFO[] modeArray, out uint topology);
        [DllImport("user32.dll", EntryPoint = "QueryDisplayConfig")] static extern int QueryPaths(uint flags, ref uint paths, [Out] PATH_INFO[] pathArray, ref uint modes, [Out] MODE_INFO[] modeArray, IntPtr topology);
        [DllImport("user32.dll")] static extern int SetDisplayConfig(uint paths, IntPtr pathArray, uint modes, IntPtr modeArray, uint flags);

        /// <summary>Nome do modo de uma topologia do Windows (1, 2, 4 ou 8); outro valor = null</summary>
        public static string ModeName(uint topology) {
            switch (topology) {
                case TOPOLOGY_INTERNAL: return "internal";
                case TOPOLOGY_CLONE: return "clone";
                case TOPOLOGY_EXTEND: return "extend";
                case TOPOLOGY_EXTERNAL: return "external";
                default: return null;
            }
        }

        /// <summary>Topologia de um nome de modo (a lista é fixa); nome fora da lista = 0</summary>
        public static uint TopologyOf(string mode) {
            switch (mode) {
                case "internal": return TOPOLOGY_INTERNAL;
                case "clone": return TOPOLOGY_CLONE;
                case "extend": return TOPOLOGY_EXTEND;
                case "external": return TOPOLOGY_EXTERNAL;
                default: return 0;
            }
        }

        /// <summary>Modo atual (topologia gravada para as telas de agora) e quantas telas estão ligadas</summary>
        public static DisplayState Read() {
            var state = new DisplayState();
            try {
                uint paths, modes;
                int err = GetDisplayConfigBufferSizes(QDC_DATABASE_CURRENT, out paths, out modes);
                if (err == 0) {
                    var pathArray = new PATH_INFO[paths];
                    var modeArray = new MODE_INFO[modes];
                    uint topology;
                    err = QueryTopology(QDC_DATABASE_CURRENT, ref paths, pathArray, ref modes, modeArray, out topology);
                    if (err == 0) state.Mode = ModeName(topology);
                }
                state.Error = err;
                state.Screens = CountScreens();
            } catch (Exception) { state.Error = -1; }
            return state;
        }

        // Telas ligadas fisicamente: saídas distintas (placa de vídeo + número) marcadas como disponíveis, ativas ou não
        static int CountScreens() {
            uint paths, modes;
            if (GetDisplayConfigBufferSizes(QDC_ALL_PATHS, out paths, out modes) != 0) return 0;
            var pathArray = new PATH_INFO[paths];
            var modeArray = new MODE_INFO[modes];
            if (QueryPaths(QDC_ALL_PATHS, ref paths, pathArray, ref modes, modeArray, IntPtr.Zero) != 0) return 0;
            var seen = new HashSet<string>();
            for (int i = 0; i < paths; i++) {
                PATH_TARGET t = pathArray[i].targetInfo;
                if (t.targetAvailable != 0) seen.Add(t.adapterId.HighPart + ":" + t.adapterId.LowPart + ":" + t.id);
            }
            return seen.Count;
        }

        /// <summary>Aplica o modo (a lista é fixa; nome fora dela devolve -1); devolve o código do Windows (0 = deu certo)</summary>
        public static int Apply(string mode) {
            uint topology = TopologyOf(mode);
            if (topology == 0) return -1;
            try { return SetDisplayConfig(0, IntPtr.Zero, 0, IntPtr.Zero, SDC_APPLY | topology); } catch (Exception) { return -1; }
        }

        public static Task<int> ApplyAsync(string mode) { return Sta.Run(delegate () { return Apply(mode); }); }
    }
}
