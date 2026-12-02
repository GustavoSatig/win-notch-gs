// Medidor de FPS por eventos do Windows (ETW), compilado em memória pelo host (Add-Type; C# 5, sem DLL de fora)
// Escuta "Present" dos provedores DXGI (DirectX 10/11/12) e D3D9: cada evento é um quadro apresentado pelo processo.
// Precisa de admin ou do grupo "Usuários de log de desempenho" (scripts/fps-permissao.ps1).
// Contas só do processo alvo (TargetPid): quadros no último segundo, média e 1% low (histograma de tempo de quadro).
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

namespace Notch2 {
    public sealed class FpsMeter : IDisposable {
        const string SESSION = "GustavoNotchFps";
        const uint ERROR_ALREADY_EXISTS = 183;
        const uint CONTROL_STOP = 1;
        const int PROPS_SIZE = 120 + 1024;   // EVENT_TRACE_PROPERTIES (120 bytes no x64) + espaço do nome
        const int LOGFILE_SIZE = 448;        // EVENT_TRACE_LOGFILEW no x64
        const int HIST = 10000;              // tempo de quadro em décimos de ms (até 1 s)

        static readonly Guid DXGI = new Guid("CA11C036-0102-4A2D-A6AD-F03CFED5D3C9");   // Microsoft-Windows-DXGI; Present_Start = 42
        static readonly Guid D3D9 = new Guid("783ACA0A-790E-4D7F-8451-AA850511C6B9");   // Microsoft-Windows-D3D9; Present_Start = 1

        [UnmanagedFunctionPointer(CallingConvention.StdCall)]
        delegate void EventRecordCallback(IntPtr record);

        [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern uint StartTrace(out ulong handle, string name, IntPtr props);
        [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern uint ControlTrace(ulong handle, string name, IntPtr props, uint code);
        [DllImport("advapi32.dll")] static extern uint EnableTraceEx2(ulong handle, ref Guid provider, uint code, byte level, ulong any, ulong all, uint timeout, IntPtr parameters);
        [DllImport("advapi32.dll", EntryPoint = "OpenTraceW", SetLastError = true)] static extern ulong OpenTrace(IntPtr logfile);
        [DllImport("advapi32.dll")] static extern uint ProcessTrace(ulong[] handles, uint count, IntPtr start, IntPtr end);
        [DllImport("advapi32.dll")] static extern uint CloseTrace(ulong handle);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);

        readonly object gate = new object();
        readonly EventRecordCallback callback;   // guardado: o Windows chama por ponteiro
        readonly IntPtr props;
        readonly IntPtr logfile;
        readonly IntPtr loggerName;
        readonly Thread reader;
        ulong session;
        ulong trace;
        bool disposed;

        int target;
        long frames, windowFrames, first, last;
        readonly long[] hist = new long[HIST];
        readonly Stopwatch window = Stopwatch.StartNew();

        public FpsMeter() {
            props = Marshal.AllocHGlobal(PROPS_SIZE);
            logfile = Marshal.AllocHGlobal(LOGFILE_SIZE);
            loggerName = Marshal.StringToHGlobalUni(SESSION);
            callback = OnEvent;
            try {
                uint err = StartTrace(out session, SESSION, ResetProps());
                if (err == ERROR_ALREADY_EXISTS) {   // sobrou de um host que caiu: para e cria de novo
                    ControlTrace(0, SESSION, ResetProps(), CONTROL_STOP);
                    err = StartTrace(out session, SESSION, ResetProps());
                }
                if (err != 0) throw new Win32Exception((int)err);
                Guid dxgi = DXGI, d3d9 = D3D9;
                EnableTraceEx2(session, ref dxgi, 1, 5, ulong.MaxValue, 0, 0, IntPtr.Zero);
                EnableTraceEx2(session, ref d3d9, 1, 5, ulong.MaxValue, 0, 0, IntPtr.Zero);

                Zero(logfile, LOGFILE_SIZE);
                Marshal.WriteIntPtr(logfile, 8, loggerName);                                      // LoggerName
                Marshal.WriteInt32(logfile, 28, 0x100 | 0x10000000);                              // tempo real + EVENT_RECORD
                Marshal.WriteIntPtr(logfile, 424, Marshal.GetFunctionPointerForDelegate(callback)); // EventRecordCallback
                trace = OpenTrace(logfile);
                if (trace == ulong.MaxValue) throw new Win32Exception(Marshal.GetLastWin32Error());
            } catch {
                Stop();
                Free();
                throw;
            }
            ulong t = trace;
            reader = new Thread(delegate () { ProcessTrace(new ulong[] { t }, 1, IntPtr.Zero, IntPtr.Zero); });
            reader.IsBackground = true;
            reader.Name = "notch-fps";
            reader.Start();
        }

        // EVENT_TRACE_PROPERTIES zerado: tempo real, relógio QPC, nome logo depois da estrutura
        IntPtr ResetProps() {
            Zero(props, PROPS_SIZE);
            Marshal.WriteInt32(props, 0, PROPS_SIZE);       // Wnode.BufferSize
            Marshal.WriteInt32(props, 40, 1);               // Wnode.ClientContext = QPC
            Marshal.WriteInt32(props, 44, 0x00020000);      // Wnode.Flags = TRACED_GUID
            Marshal.WriteInt32(props, 64, 0x100);           // LogFileMode = REAL_TIME
            Marshal.WriteInt32(props, 68, 1);               // FlushTimer = 1 s
            Marshal.WriteInt32(props, 116, 120);            // LoggerNameOffset
            return props;
        }

        static void Zero(IntPtr p, int size) {
            for (int i = 0; i < size; i += 8) Marshal.WriteInt64(p, i, 0);
        }

        // Um evento por quadro: só conta se for Present do processo alvo
        void OnEvent(IntPtr rec) {
            int pid = Marshal.ReadInt32(rec, 12);
            if (pid != target || pid == 0) return;
            short id = Marshal.ReadInt16(rec, 40);
            Guid provider = (Guid)Marshal.PtrToStructure(IntPtr.Add(rec, 24), typeof(Guid));
            if (!((id == 42 && provider == DXGI) || (id == 1 && provider == D3D9))) return;
            long ts = Marshal.ReadInt64(rec, 16);
            lock (gate) {
                if (pid != target) return;
                if (last != 0) {
                    double ms = (ts - last) * 1000.0 / Stopwatch.Frequency;
                    if (ms > 0) hist[Math.Min((int)(ms * 10), HIST - 1)]++;
                } else {
                    first = ts;
                }
                last = ts;
                frames++;
                windowFrames++;
            }
        }

        /// Processo medido; trocar zera as contas
        public int TargetPid {
            get { return target; }
            set {
                lock (gate) {
                    if (value == target) return;
                    target = value;
                    frames = windowFrames = first = last = 0;
                    Array.Clear(hist, 0, HIST);
                    window.Restart();
                }
            }
        }

        /// FPS desde a última chamada
        public int LiveFps() {
            lock (gate) {
                double s = window.Elapsed.TotalSeconds;
                int fps = s > 0 ? (int)Math.Round(windowFrames / s) : 0;
                windowFrames = 0;
                window.Restart();
                return fps;
            }
        }

        /// Resumo desde que o alvo foi escolhido: { quadros, segundos, FPS médio, FPS do 1% low }
        public double[] Summary() {
            lock (gate) {
                if (frames < 2) return new double[] { frames, 0, 0, 0 };
                double seconds = (last - first) / (double)Stopwatch.Frequency;
                double avg = seconds > 0 ? (frames - 1) / seconds : 0;
                long total = 0;
                for (int i = 0; i < HIST; i++) total += hist[i];
                long need = Math.Max(1, total / 100), seen = 0;
                double low = 0;
                for (int i = HIST - 1; i >= 0; i--) {   // do quadro mais lento para o mais rápido até juntar 1%
                    seen += hist[i];
                    if (seen >= need) { low = 1000.0 / ((i + 0.5) / 10.0); break; }
                }
                return new double[] { frames, seconds, avg, low };
            }
        }

        /// Processo da janela em primeiro plano
        public static int ForegroundPid() {
            int pid;
            GetWindowThreadProcessId(GetForegroundWindow(), out pid);
            return pid;
        }

        // Encerra a sessão: o ProcessTrace da thread de leitura retorna
        void Stop() {
            ControlTrace(0, SESSION, ResetProps(), CONTROL_STOP);
            if (trace != 0 && trace != ulong.MaxValue) CloseTrace(trace);
        }

        void Free() {
            Marshal.FreeHGlobal(props);
            Marshal.FreeHGlobal(logfile);
            Marshal.FreeHGlobal(loggerName);
        }

        public void Dispose() {
            if (disposed) return;
            disposed = true;
            Stop();
            if (reader != null) reader.Join(2000);
            Free();
        }
    }
}
