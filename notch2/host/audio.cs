// Áudio do notch (Core Audio, sem nada instalado): saídas e entradas, trocar a padrão, volume por app e microfone
// Compilado em memória pelo host (Add-Type do PowerShell 5.1 = C# 5: sem ?., $"", out var)
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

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

    // Medidor de pico (0 a 1): o aparelho de saída e cada sessão de app respondem a este QueryInterface
    [ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioMeterInformation {
        int GetPeakValue(out float peak);
        int GetMeteringChannelCount(out int count);
        int GetChannelsPeakValues(int count, IntPtr peaks);
        int QueryHardwareSupport(out int mask);
    }

    [ComImport, Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioClient {
        int Initialize(int shareMode, int streamFlags, long bufferDuration, long periodicity, IntPtr format, IntPtr sessionGuid);
        int GetBufferSize(out uint frames);
        int GetStreamLatency(out long latency);
        int GetCurrentPadding(out uint padding);
        int IsFormatSupported(int shareMode, IntPtr format, out IntPtr closest);
        int GetMixFormat(out IntPtr format);
        int GetDevicePeriod(out long defaultPeriod, out long minimumPeriod);
        int Start(); int Stop(); int Reset();
        int SetEventHandle(IntPtr handle);
        int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object service);
    }

    [ComImport, Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioCaptureClient {
        int GetBuffer(out IntPtr data, out uint frames, out uint flags, out ulong devicePosition, out ulong qpcPosition);
        int ReleaseBuffer(uint frames);
        int GetNextPacketSize(out uint frames);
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
        public const int OUTPUT = 0, INPUT = 1;   // sentido do aparelho (DefaultId)
        const int ACTIVE = 1;
        internal const int MULTIMEDIA = 1;
        static readonly Guid FRIENDLY_NAME = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0");   // PKEY_Device_FriendlyName, pid 14
        internal static readonly Guid SESSION_MANAGER = new Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F");
        static readonly Guid ENDPOINT_VOLUME = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
        [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVariant pv);

        // Cria pelo CLSID (o host já tem outra classe COM com o mesmo id: "new" devolveria a dela e o cast falha)
        static object Create(string clsid) { return Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid(clsid))); }
        internal static IMMDeviceEnumerator Enumerator() { return (IMMDeviceEnumerator)Create("BCDE0395-E52F-467C-8E3D-C4579291692E"); }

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

        /// <summary>Id do aparelho padrão (multimídia): flow = OUTPUT ou INPUT; null sem aparelho</summary>
        public static string DefaultId(int flow) {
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

        /// <summary>Vira o dispositivo padrão (para todos os usos: multimídia, comunicação e sons do sistema) e confere:
        /// true se, depois da troca, o padrão de saída ou de entrada é o id pedido. Erro do Windows na troca lança</summary>
        public static bool SetDefault(string id) {
            var policy = (IPolicyConfig)Create("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9");   // PolicyConfigClient
            for (int role = 0; role < 3; role++) Marshal.ThrowExceptionForHR(policy.SetDefaultEndpoint(id, role));
            for (int attempt = 0; attempt < 5; attempt++) {   // o Windows pode demorar um instante para mostrar o novo padrão
                if (string.Equals(DefaultId(OUTPUT), id, StringComparison.OrdinalIgnoreCase) || string.Equals(DefaultId(INPUT), id, StringComparison.OrdinalIgnoreCase)) return true;
                Thread.Sleep(40);
            }
            return false;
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

    /// <summary>Medidor de pico ao vivo da saída padrão: o aparelho e cada app com som.
    /// Guarda os objetos do Windows entre as chamadas (perguntar o aparelho padrão custa ~4 ms, cada leitura de pico ~1 ms no total):
    /// o aparelho é conferido a cada ~3 s, a lista de sessões é relida a cada ~1 s e, ao parar o medidor, Reset solta tudo</summary>
    public static class Meters {
        static readonly Guid METER = new Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064");
        const int REFRESH_EVERY = 10;        // chamadas entre uma releitura da lista de sessões e a próxima (o timer chama a cada 100 ms)
        const int DEVICE_CHECK_EVERY = 30;   // chamadas entre uma conferência do aparelho padrão e a próxima
        static readonly object gate = new object();

        class Entry { public uint Key; public IAudioSessionControl2 Control; public IAudioMeterInformation Meter; }

        static IMMDeviceEnumerator enumerator;
        static string deviceId;
        static IMMDevice device;
        static IAudioMeterInformation deviceMeter;
        static IAudioSessionManager2 manager;
        static List<Entry> entries = new List<Entry>();
        static int untilRefresh, untilDeviceCheck;

        // Pico linear (0 a 1) na escala do teste do microfone: -60 dB a 0 dB vira 0 a 100
        static int Scale(float peak) {
            if (peak <= 0.001f) return 0;
            return (int)Math.Round(Math.Max(0, Math.Min(100, (20 * Math.Log10(peak) + 60) / 60 * 100)));
        }

        static void Release(object o) {
            try { if (o != null && Marshal.IsComObject(o)) Marshal.ReleaseComObject(o); } catch { }
        }

        static void ReleaseEntries() {
            foreach (var e in entries) { Release(e.Control); }   // o medidor é o mesmo objeto da sessão: um Release só
            entries = new List<Entry>();
        }

        /// <summary>Solta os objetos guardados (ao fechar a tela Som); a próxima Json() recomeça do zero</summary>
        public static void Reset() {
            lock (gate) {
                ReleaseEntries();
                Release(manager); Release(deviceMeter); Release(device); Release(enumerator);
                manager = null; deviceMeter = null; device = null; enumerator = null; deviceId = null; untilRefresh = 0; untilDeviceCheck = 0;
            }
        }

        // Confere o aparelho padrão de tempos em tempos (a pergunta é cara); devolve false sem aparelho de saída.
        // sessions = false: só o medidor do aparelho (mediaPeak), sem o gerenciador de sessões; sessions = true também guarda o gerenciador
        static bool Attach(bool sessions) {
            if (device != null && (!sessions || manager != null) && untilDeviceCheck-- > 0) return true;
            untilDeviceCheck = DEVICE_CHECK_EVERY;
            if (enumerator == null) enumerator = Devices.Enumerator();
            IMMDevice current;
            if (enumerator.GetDefaultAudioEndpoint(Devices.OUTPUT, Devices.MULTIMEDIA, out current) != 0 || current == null) return false;
            string id; current.GetId(out id);
            object o;
            if (id == deviceId && device != null) {   // continua o mesmo aparelho
                Release(current);
                if (sessions && manager == null) return AttachManager();
                return true;
            }

            ReleaseEntries();
            Release(manager); Release(deviceMeter); Release(device);
            manager = null; deviceMeter = null; device = current; deviceId = id; untilRefresh = 0;
            var meterIid = METER;
            if (device.Activate(ref meterIid, 23, IntPtr.Zero, out o) == 0 && o != null) deviceMeter = (IAudioMeterInformation)o;   // sem medidor: master null
            return sessions ? AttachManager() : true;
        }

        static bool AttachManager() {
            object o;
            var managerIid = Devices.SESSION_MANAGER;
            if (device.Activate(ref managerIid, 23, IntPtr.Zero, out o) != 0 || o == null) return false;
            manager = (IAudioSessionManager2)o;
            untilRefresh = 0;
            return true;
        }

        // Lista as sessões de app (expiradas e sem pid ficam de fora)
        static void Refresh() {
            ReleaseEntries();
            IAudioSessionEnumerator list;
            if (manager.GetSessionEnumerator(out list) != 0 || list == null) return;
            int count; list.GetCount(out count);
            for (int i = 0; i < count; i++) {
                IAudioSessionControl2 s;
                if (list.GetSession(i, out s) != 0 || s == null) continue;
                bool keep = false;
                try {
                    int state; s.GetState(out state);
                    if (state == 2) continue;   // 2 = expirada
                    uint pid; s.GetProcessId(out pid);
                    bool system = s.IsSystemSoundsSession() == 0;
                    if (!system && pid == 0) continue;
                    entries.Add(new Entry { Key = system ? 0 : pid, Control = s, Meter = (IAudioMeterInformation)s });
                    keep = true;
                } catch { } finally { if (!keep) Release(s); }
            }
            Release(list);
        }

        /// <summary>Pico geral da saída padrão (0 a 100, mesma escala do Json) para a música que responde (mediaPeak). Só o medidor do aparelho:
        /// não lista sessões de app. Divide o aparelho guardado com o Json; quem para por último chama Reset. -1 = sem aparelho ou sem medidor. Nunca lança</summary>
        public static int Level() {
            lock (gate) {
                try {
                    if (!Attach(false) || deviceMeter == null) return -1;
                    float peak;
                    if (deviceMeter.GetPeakValue(out peak) != 0) return -1;
                    return Scale(peak);
                } catch { Reset(); return -1; }
            }
        }

        /// <summary>JSON pronto da mensagem audioPeaks: {"type":"audioPeaks","master":0-100|null,"apps":[{"pid":N,"peak":0-100}]}.
        /// pid 0 = sons do sistema; sessões do mesmo app viram uma, com o maior pico. Nunca lança: qualquer erro devolve null</summary>
        public static string Json() {
            lock (gate) {
                try {
                    if (!Attach(true)) return null;
                    if (untilRefresh-- <= 0) { Refresh(); untilRefresh = REFRESH_EVERY; }

                    string master = "null";
                    float peak;
                    if (deviceMeter != null && deviceMeter.GetPeakValue(out peak) == 0) master = Scale(peak).ToString();

                    var peaks = new SortedDictionary<uint, int>();
                    foreach (var e in entries) {
                        int value, old;
                        try { if (e.Meter.GetPeakValue(out peak) != 0) continue; value = Scale(peak); } catch { continue; }
                        if (!peaks.TryGetValue(e.Key, out old) || value > old) peaks[e.Key] = value;
                    }

                    var sb = new StringBuilder("{\"type\":\"audioPeaks\",\"master\":");
                    sb.Append(master).Append(",\"apps\":[");
                    bool first = true;
                    foreach (var kv in peaks) {
                        if (!first) sb.Append(',');
                        first = false;
                        sb.Append("{\"pid\":").Append(kv.Key).Append(",\"peak\":").Append(kv.Value).Append('}');
                    }
                    return sb.Append("]}").ToString();
                } catch { Reset(); return null; }
            }
        }
    }

    /// <summary>Teste de som: tom na saída padrão (esquerda e depois direita) e microfone padrão com medidor e gravação curta</summary>
    public static class Tester {
        const int TONE_RATE = 44100;
        const double NOTE_S = 0.55, GAP_S = 0.15;   // cada nota do tom de teste e o silêncio entre elas
        static readonly object gate = new object();
        static System.Media.SoundPlayer player;      // guardado para não ser coletado enquanto toca
        static volatile bool micRun;
        static volatile int generation;              // cada abertura do microfone ganha um número: a thread antiga não mexe na nova
        static volatile float level;                 // pico recente do microfone (0 a 1)
        static volatile string micError;
        static int micRate;                          // amostras por segundo do microfone (0 = ainda não abriu)
        static int recordLeft;                       // amostras que faltam gravar
        static List<short> recording;
        static DateTime playingUntil = DateTime.MinValue;
        /// <summary>Formato do microfone e contagem de pacotes (diagnóstico no log)</summary>
        public static string Info = "";
        static int packets, silentPackets;
        static float rawPeak;
        public static string Diagnostics { get { return Info + ", pacotes " + packets + " (silêncio " + silentPackets + "), pico " + rawPeak.ToString("0.0000"); } }

        /// <summary>Duração do tom de teste em ms (a interface mostra "esquerda" e "direita" no tempo certo)</summary>
        public static int ToneMs { get { return (int)((NOTE_S * 2 + GAP_S) * 1000); } }

        /// <summary>Toca o tom de teste: nota no lado esquerdo, depois no direito</summary>
        public static void PlayTone() {
            int note = (int)(TONE_RATE * NOTE_S), gap = (int)(TONE_RATE * GAP_S);
            var samples = new short[(note * 2 + gap) * 2];   // estéreo intercalado (esquerda, direita)
            for (int i = 0; i < note; i++) {
                double t = (double)i / TONE_RATE;
                double env = Math.Min(1, i / 400.0) * Math.Exp(-3.2 * t);   // ataque curto e decaimento (som de "plim")
                double left = Math.Sin(2 * Math.PI * 784 * t) + 0.3 * Math.Sin(2 * Math.PI * 1568 * t);
                double right = Math.Sin(2 * Math.PI * 988 * t) + 0.3 * Math.Sin(2 * Math.PI * 1976 * t);
                samples[i * 2] = (short)(left * env * 9000);
                samples[(note + gap + i) * 2 + 1] = (short)(right * env * 9000);
            }
            Play(Wav(samples, 2, TONE_RATE));
        }

        static void Play(byte[] wav) {
            var p = new System.Media.SoundPlayer(new MemoryStream(wav));
            p.Load();
            lock (gate) { player = p; }
            p.Play();   // não espera terminar
        }

        // WAV PCM 16 bits
        static byte[] Wav(short[] samples, int channels, int rate) {
            var ms = new MemoryStream();
            var w = new BinaryWriter(ms);
            int bytes = samples.Length * 2;
            w.Write(Encoding.ASCII.GetBytes("RIFF")); w.Write(36 + bytes); w.Write(Encoding.ASCII.GetBytes("WAVE"));
            w.Write(Encoding.ASCII.GetBytes("fmt ")); w.Write(16); w.Write((short)1); w.Write((short)channels);
            w.Write(rate); w.Write(rate * channels * 2); w.Write((short)(channels * 2)); w.Write((short)16);
            w.Write(Encoding.ASCII.GetBytes("data")); w.Write(bytes);
            foreach (var s in samples) w.Write(s);
            w.Flush();
            return ms.ToArray();
        }

        /// <summary>Abre o microfone padrão (o Windows mostra o ícone de microfone em uso enquanto estiver aberto)</summary>
        public static void StartMic() {
            if (micRun) return;
            micRun = true; micError = null; level = 0;
            lock (gate) { micRate = 0; recordLeft = 0; }
            int gen = ++generation;
            var thread = new Thread(() => MicLoop(gen));
            thread.IsBackground = true;
            thread.SetApartmentState(ApartmentState.MTA);
            thread.Start();
        }
        public static void StopMic() { micRun = false; lock (gate) { recordLeft = 0; } }

        /// <summary>Grava alguns segundos do microfone e toca a gravação em seguida</summary>
        public static void Record(int seconds) {
            lock (gate) {
                if (micRate == 0 || recordLeft > 0) return;
                recording = new List<short>(micRate * seconds);
                recordLeft = micRate * seconds;
            }
        }

        /// <summary>[nível 0-100, gravando 1/0, tocando a gravação 1/0, microfone aberto 1/0]</summary>
        public static int[] MicState() {
            float l = level;
            int pct = l <= 0.001f ? 0 : (int)Math.Round(Math.Max(0, Math.Min(100, (20 * Math.Log10(l) + 60) / 60 * 100)));   // -60 dB a 0 dB
            lock (gate) {
                return new int[] { pct, recordLeft > 0 ? 1 : 0, DateTime.Now < playingUntil ? 1 : 0, micRun && micRate > 0 ? 1 : 0 };
            }
        }

        /// <summary>null = sem erro; "denied" = o Windows bloqueou o microfone para apps; outro texto = erro</summary>
        public static string MicError { get { return micError; } }

        static void MicLoop(int gen) {
            IAudioClient client = null;
            try {
                var en = (IMMDeviceEnumerator)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")));
                IMMDevice device;
                Marshal.ThrowExceptionForHR(en.GetDefaultAudioEndpoint(1, 1, out device));   // 1 = entrada, 1 = multimídia
                var iid = new Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"); object o;
                Marshal.ThrowExceptionForHR(device.Activate(ref iid, 23, IntPtr.Zero, out o));
                client = (IAudioClient)o;

                // Formato do mixer do Windows (quase sempre float de 32 bits)
                IntPtr fmt;
                Marshal.ThrowExceptionForHR(client.GetMixFormat(out fmt));
                int tag = Marshal.ReadInt16(fmt, 0) & 0xFFFF, channels = Marshal.ReadInt16(fmt, 2), rate = Marshal.ReadInt32(fmt, 4), bits = Marshal.ReadInt16(fmt, 14);
                bool isFloat = tag == 3 || (tag == 0xFFFE && Marshal.ReadInt32(fmt, 24) == 3);   // 0xFFFE: tipo no SubFormat
                int hr = client.Initialize(0, 0, 2000000, 0, fmt, IntPtr.Zero);   // compartilhado, buffer de 200 ms
                Marshal.FreeCoTaskMem(fmt);
                Marshal.ThrowExceptionForHR(hr);

                var cid = new Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"); object co;
                Marshal.ThrowExceptionForHR(client.GetService(ref cid, out co));
                var capture = (IAudioCaptureClient)co;
                Info = rate + " Hz, " + channels + " canal(is), " + bits + " bits" + (isFloat ? " float" : "") + " (tag " + tag + ")";
                packets = 0; silentPackets = 0; rawPeak = 0;
                lock (gate) { micRate = rate; }
                Marshal.ThrowExceptionForHR(client.Start());

                var samples = new float[0];
                while (micRun && gen == generation) {
                    Thread.Sleep(15);
                    float peak = 0;
                    uint packet;
                    Marshal.ThrowExceptionForHR(capture.GetNextPacketSize(out packet));
                    while (packet > 0) {
                        IntPtr data; uint frames, flags; ulong p1, p2;
                        Marshal.ThrowExceptionForHR(capture.GetBuffer(out data, out frames, out flags, out p1, out p2));
                        int count = (int)frames * channels;
                        if (samples.Length < count) samples = new float[count];
                        packets++; if ((flags & 2) != 0) silentPackets++;
                        if ((flags & 2) != 0) Array.Clear(samples, 0, count);   // 2 = silêncio (ex.: microfone mudo)
                        else Read(data, samples, count, isFloat, bits);
                        capture.ReleaseBuffer(frames);

                        lock (gate) {
                            for (int f = 0; f < frames; f++) {
                                float mono = 0;
                                for (int c = 0; c < channels; c++) mono += samples[f * channels + c];
                                mono /= channels;
                                float a = Math.Abs(mono);
                                if (a > peak) peak = a;
                                if (recordLeft > 0) {
                                    recording.Add((short)(Math.Max(-1, Math.Min(1, mono)) * 32767));
                                    if (--recordLeft == 0) {
                                        playingUntil = DateTime.Now.AddMilliseconds(recording.Count * 1000.0 / micRate + 300);
                                        var wav = Wav(recording.ToArray(), 1, micRate);
                                        ThreadPool.QueueUserWorkItem(delegate { try { Play(wav); } catch { } });
                                    }
                                }
                            }
                        }
                        Marshal.ThrowExceptionForHR(capture.GetNextPacketSize(out packet));
                    }
                    if (peak > rawPeak) rawPeak = peak;
                    level = Math.Max(peak, level * 0.82f);   // cai devagar (o medidor não pisca)
                }
            } catch (Exception e) {
                if (gen == generation) micError = e.HResult == unchecked((int)0x80070005) ? "denied" : e.Message;
            } finally {
                if (gen == generation) { micRun = false; level = 0; }
                if (client != null) { try { client.Stop(); } catch { } Marshal.ReleaseComObject(client); }
            }
        }

        // Amostras do buffer para float (-1 a 1): float 32, inteiro 16 ou 32 bits
        static void Read(IntPtr data, float[] samples, int count, bool isFloat, int bits) {
            if (isFloat && bits == 32) { Marshal.Copy(data, samples, 0, count); return; }
            if (bits == 16) {
                var s = new short[count]; Marshal.Copy(data, s, 0, count);
                for (int i = 0; i < count; i++) samples[i] = s[i] / 32768f;
                return;
            }
            if (bits == 32) {
                var s = new int[count]; Marshal.Copy(data, s, 0, count);
                for (int i = 0; i < count; i++) samples[i] = s[i] / 2147483648f;
                return;
            }
            Array.Clear(samples, 0, count);   // formato raro (24 bits): medidor parado
        }
    }
}
