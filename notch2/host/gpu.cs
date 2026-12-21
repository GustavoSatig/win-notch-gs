// GPU NVIDIA lida direto pela biblioteca do driver (nvml.dll, a mesma que o nvidia-smi usa), sem abrir processo a cada leitura.
// Só leitura: uso (%), temperatura (°C) e memória (MiB). A leitura roda em segundo plano (Start/Take), a janela nunca espera.
// O host confere a assinatura do nvml.dll antes de chamar Load; aqui a biblioteca é carregada pelo caminho completo.
// Compila no Add-Type do PowerShell 5.1 (C# 5).
using System;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;

namespace Notch2.Gpu {
    public static class Nvml {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr LoadLibraryW(string path);
        [DllImport("kernel32.dll", SetLastError = true)] static extern bool FreeLibrary(IntPtr lib);
        [DllImport("kernel32.dll", CharSet = CharSet.Ansi, ExactSpelling = true)] static extern IntPtr GetProcAddress(IntPtr lib, string name);

        [StructLayout(LayoutKind.Sequential)] struct Utilization { public uint Gpu; public uint Memory; }
        [StructLayout(LayoutKind.Sequential)] struct MemoryInfo { public ulong Total; public ulong Free; public ulong Used; }

        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int InitFn();
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int ShutdownFn();
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int HandleFn(uint index, out IntPtr device);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int UtilFn(IntPtr device, out Utilization util);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int TempFn(IntPtr device, int sensor, out uint temp);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int MemFn(IntPtr device, out MemoryInfo mem);

        public const int FailLimit = 3;   // leituras seguidas com erro: o host volta ao nvidia-smi

        static readonly object sync = new object();
        static IntPtr lib = IntPtr.Zero;
        static InitFn init;
        static ShutdownFn shutdown;
        static HandleFn handleByIndex;
        static UtilFn utilization;
        static TempFn temperature;
        static MemFn memory;
        static int busy;                 // 1 enquanto uma leitura roda
        static int[] pending;            // resultado pronto ainda não pego pelo host
        static int failures;             // leituras seguidas com erro
        static string lastError = "";

        public static bool Loaded { get { return lib != IntPtr.Zero; } }
        public static bool Busy { get { return Thread.VolatileRead(ref busy) == 1; } }
        public static int Failures { get { return failures; } }
        public static string LastError { get { return lastError; } }

        static T Fn<T>(string name) where T : class {
            IntPtr p = GetProcAddress(lib, name);
            if (p == IntPtr.Zero) throw new EntryPointNotFoundException(name);
            return (T)(object)Marshal.GetDelegateForFunctionPointer(p, typeof(T));
        }

        // Carrega o nvml.dll pelo caminho completo e confere que as funções existem. Devolve false (e guarda o motivo) se algo falhar
        public static bool Load(string path) {
            lock (sync) {
                if (lib != IntPtr.Zero) return true;
                try {
                    IntPtr h = LoadLibraryW(path);
                    if (h == IntPtr.Zero) { lastError = "LoadLibrary falhou (" + Marshal.GetLastWin32Error() + ")"; return false; }
                    lib = h;
                    init = Fn<InitFn>("nvmlInit_v2");
                    shutdown = Fn<ShutdownFn>("nvmlShutdown");
                    handleByIndex = Fn<HandleFn>("nvmlDeviceGetHandleByIndex_v2");
                    utilization = Fn<UtilFn>("nvmlDeviceGetUtilizationRates");
                    temperature = Fn<TempFn>("nvmlDeviceGetTemperature");
                    memory = Fn<MemFn>("nvmlDeviceGetMemoryInfo");
                    failures = 0; pending = null; lastError = "";
                    return true;
                } catch (Exception e) {
                    lastError = e.GetType().Name + ": " + e.Message;
                    Unload();
                    return false;
                }
            }
        }

        // Solta a biblioteca (só com nenhuma leitura em andamento)
        public static void Unload() {
            lock (sync) {
                if (Busy) return;
                if (lib != IntPtr.Zero) { try { FreeLibrary(lib); } catch { } }
                lib = IntPtr.Zero; init = null; shutdown = null; handleByIndex = null; utilization = null; temperature = null; memory = null;
                pending = null;
            }
        }

        // Dispara uma leitura em segundo plano; false se não há NVML carregado ou se já tem uma rodando
        public static bool Start() {
            if (lib == IntPtr.Zero) return false;
            if (Interlocked.CompareExchange(ref busy, 1, 0) != 0) return false;
            Task.Factory.StartNew(new Action(ReadOnce));
            return true;
        }

        // Pega o resultado pronto, { uso %, temperatura °C, memória usada MiB, memória total MiB }, ou null se não há leitura nova
        public static int[] Take() {
            lock (sync) { int[] r = pending; pending = null; return r; }
        }

        // Espera a leitura em andamento (para a 1ª leitura ao abrir a aba); true se terminou
        public static bool Wait(int ms) {
            int waited = 0;
            while (Busy && waited < ms) { Thread.Sleep(5); waited += 5; }
            return !Busy;
        }

        static void ReadOnce() {
            bool started = false;
            try {
                lock (sync) {
                    if (lib == IntPtr.Zero) return;
                    int rc = init();
                    if (rc != 0) throw new InvalidOperationException("nvmlInit_v2 = " + rc);
                    started = true;
                    IntPtr dev;
                    rc = handleByIndex(0, out dev);
                    if (rc != 0) throw new InvalidOperationException("nvmlDeviceGetHandleByIndex_v2 = " + rc);
                    Utilization u;
                    rc = utilization(dev, out u);
                    if (rc != 0) throw new InvalidOperationException("nvmlDeviceGetUtilizationRates = " + rc);
                    uint t;
                    rc = temperature(dev, 0, out t);   // 0 = sensor da GPU
                    if (rc != 0) throw new InvalidOperationException("nvmlDeviceGetTemperature = " + rc);
                    MemoryInfo m;
                    rc = memory(dev, out m);
                    if (rc != 0) throw new InvalidOperationException("nvmlDeviceGetMemoryInfo = " + rc);
                    pending = new int[] { (int)u.Gpu, (int)t, (int)(m.Used / 1048576UL), (int)(m.Total / 1048576UL) };
                    failures = 0;
                }
            } catch (Exception e) {
                failures++;
                lastError = e.GetType().Name + ": " + e.Message;
            } finally {
                // nvmlShutdown a cada leitura: sem cliente aberto no driver entre uma leitura e outra (a GPU do Optimus pode dormir)
                if (started) { try { lock (sync) { if (shutdown != null) shutdown(); } } catch { } }
                Thread.VolatileWrite(ref busy, 0);
            }
        }
    }
}
