// Procurar e parear aparelho Bluetooth (clássico e LE) sem abrir as Configurações: WinRT Windows.Devices.Enumeration (DeviceWatcher + pareamento personalizado).
// Compilado sob demanda pelo bluetooth-pair.ps1 (CSharpCodeProvider, C# 5) com referência aos winmd do Windows. Por isso fica em winrt\ e fora do cs-bundle:
// o Add-Type recusa referência a winmd. Não usa AsTask: o resultado vem pelo op.Completed.
// Nada aqui mexe na interface: a Session guarda o estado (com trava) e o bluetooth-pair.ps1 lê num timer.
using System;
using System.Collections.Generic;
using Windows.Devices.Enumeration;
using Windows.Foundation;

namespace Notch2.BtPair {
    /// <summary>Aparelho achado na busca; Key é o id opaco que a interface usa (n1, n2...)</summary>
    public sealed class Found {
        public string Key;
        public string Name;
        /// <summary>mouse | keyboard | headset | controller | phone | other</summary>
        public string Kind;
        public bool Le;
        /// <summary>Sinal de 0 a 100 (em passos de 10); -1 = não informado</summary>
        public int Signal;
    }

    /// <summary>Estado do pareamento em andamento (ou do último resultado)</summary>
    public sealed class PairInfo {
        public string Key;
        public string Name;
        /// <summary>pairing | confirmPin | showPin | paired | failed</summary>
        public string Stage;
        public string Pin;
        /// <summary>timeout | rejected | needsPin | notReady | failed (só em failed)</summary>
        public string Reason;
    }

    /// <summary>Regras puras (sem WinRT em execução): filtro, tipo do aparelho, sinal e motivo da falha</summary>
    public static class Rules {
        public const string ProtocolClassic = "{e0cbf06c-cd8b-4647-bb8a-263b43f0f974}";
        public const string ProtocolLe = "{bb7bb05e-5972-42b5-94fc-76eaa7084d49}";
        public const int MaxDevices = 30;

        public const string KeyProtocol = "System.Devices.Aep.ProtocolId";
        public const string KeySignal = "System.Devices.Aep.SignalStrength";
        public const string KeyCanPair = "System.Devices.Aep.CanPair";
        public const string KeyCodMajor = "System.Devices.Aep.Bluetooth.Cod.Major";
        public const string KeyCodMinor = "System.Devices.Aep.Bluetooth.Cod.Minor";
        public const string KeyAppearanceCategory = "System.Devices.Aep.Bluetooth.Le.Appearance.Category";
        public const string KeyAppearanceSub = "System.Devices.Aep.Bluetooth.Le.Appearance.Subcategory";
        public const string KeyConnectable = "System.Devices.Aep.Bluetooth.Le.IsConnectable";

        /// <summary>Consulta do watcher: Bluetooth clássico ou LE, ainda não pareado</summary>
        public static string Filter() {
            return "(System.Devices.Aep.ProtocolId:=\"" + ProtocolClassic + "\" OR System.Devices.Aep.ProtocolId:=\"" + ProtocolLe + "\")"
                + " AND System.Devices.Aep.IsPaired:=System.StructuredQueryType.Boolean#False";
        }

        /// <summary>Propriedades pedidas além das básicas</summary>
        public static string[] Properties() {
            return new string[] { KeyProtocol, KeySignal, KeyCanPair, KeyCodMajor, KeyCodMinor, KeyAppearanceCategory, KeyAppearanceSub, KeyConnectable };
        }

        /// <summary>Nome que dá para mostrar: não vazio e que não seja só o endereço (AA:BB:CC:DD:EE:FF)</summary>
        public static bool IsUsableName(string name) {
            if (string.IsNullOrWhiteSpace(name)) return false;
            string n = name.Trim();
            if (n.Length == 17) {
                bool mac = true;
                for (int i = 0; i < 17 && mac; i++) {
                    char c = n[i];
                    if (i % 3 == 2) mac = c == ':' || c == '-';
                    else mac = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
                }
                if (mac) return false;
            }
            return true;
        }

        /// <summary>Tipo do aparelho. major/minor: classe do Bluetooth clássico (minor de 6 bits); category/sub: aparência do LE; -1 = não informado</summary>
        public static string Kind(bool le, int major, int minor, int category, int sub, string name) {
            string kind = null;
            if (le) { if (category >= 0) kind = FromAppearance(category, sub); }
            else if (major >= 0) kind = FromCod(major, minor);
            return kind ?? FromName(name);
        }

        static string FromCod(int major, int minor) {
            if (major == 2) return "phone";
            if (major == 4) return "headset";
            if (major == 5) {
                int low = minor & 0xF, type = (minor >> 4) & 0x3;
                if (low == 1 || low == 2) return "controller";   // joystick, gamepad
                if (type == 1 || type == 3) return "keyboard";   // teclado, teclado com mouse
                if (type == 2) return "mouse";
            }
            return null;
        }

        static string FromAppearance(int category, int sub) {
            if (category == 1) return "phone";
            if (category == 15) {   // HID genérico
                if (sub == 1) return "keyboard";
                if (sub == 2) return "mouse";
                if (sub == 3 || sub == 4) return "controller";
            }
            return null;
        }

        static string FromName(string name) {
            string low = (name ?? "").ToLowerInvariant();
            if (low.Contains("keyboard") || low.Contains("teclado") || low.Contains("keys")) return "keyboard";
            if (low.Contains("controller") || low.Contains("gamepad") || low.Contains("controle") || low.Contains("dualsense") || low.Contains("dualshock") || low.Contains("joy-con")) return "controller";
            if (low.Contains("mouse")) return "mouse";
            if (low.Contains("headphone") || low.Contains("headset") || low.Contains("fone") || low.Contains("buds") || low.Contains("airpod") || low.Contains("earbud") || low.Contains("speaker") || low.Contains("caixa de som")) return "headset";
            if (low.Contains("iphone") || low.Contains("galaxy") || low.Contains("phone") || low.Contains("celular") || low.Contains("pixel")) return "phone";
            return "other";
        }

        /// <summary>RSSI (dBm) em 0 a 100, em passos de 10 (o sinal oscila e a interface não precisa de mais); -1 = sem leitura válida</summary>
        public static int SignalPercent(int dbm) {
            if (dbm >= 0) return -1;   // 0 e 127 são "sem leitura"
            int pct = (dbm + 100) * 100 / 60;
            if (pct < 0) pct = 0;
            if (pct > 100) pct = 100;
            return (pct + 5) / 10 * 10;
        }

        /// <summary>Resultado do Windows (DevicePairingResultStatus) em motivo para a interface; null = deu certo</summary>
        public static string Reason(int status, bool needsPin, bool timedOut) {
            if (status == 0 || status == 3) return null;   // Paired, AlreadyPaired
            if (timedOut) return "timeout";
            if (needsPin || status == 16) return "needsPin";   // pediu PIN digitado (ou um tipo de pareamento que não registramos)
            switch (status) {
                case 7: return "timeout";                       // AuthenticationTimeout
                case 1: return "notReady";                      // NotReadyToPair
                case 4: case 8: case 14: case 17: return "rejected";   // ConnectionRejected, AuthenticationNotAllowed, PairingCanceled, RejectedByHandler
                default: return "failed";
            }
        }
    }

    /// <summary>Busca e pareamento. Todos os métodos podem ser chamados de qualquer thread; os eventos do Windows chegam em threads do pool</summary>
    public sealed class Session : IDisposable {
        sealed class Entry {
            public string Id, Key, Name = "", Kind = "other";
            public bool Le, Pairable = true;
            public int Signal = -1;
            public DeviceInformation Info;
            public bool Visible { get { return Pairable && Rules.IsUsableName(Name); } }
        }

        readonly object gate = new object();
        readonly Dictionary<string, Entry> entries = new Dictionary<string, Entry>(StringComparer.OrdinalIgnoreCase);   // pelo id do Windows
        int nextKey = 1;
        DeviceWatcher watcher;
        bool scanning;

        // pareamento
        Entry target;
        string stage, pin, reason;
        bool needsPin, timedOut, canceled;
        int gen;   // cada pareamento tem a sua geração: a conclusão atrasada de um pareamento largado não mexe no seguinte
        DeviceInformationCustomPairing custom;
        IAsyncOperation<DevicePairingResult> op;
        DevicePairingRequestedEventArgs askArgs;
        Deferral askDeferral;

        public bool Scanning { get { lock (gate) { return scanning; } } }

        static bool IsActive(string s) { return s == "pairing" || s == "confirmPin" || s == "showPin"; }

        /// <summary>Há pareamento em andamento (não conta o resultado já pronto)</summary>
        public bool Pairing { get { lock (gate) { return target != null && IsActive(stage); } } }

        // ---------- busca ----------

        /// <summary>Começa a procurar (limpa a lista anterior). False se já procura ou se há pareamento em andamento</summary>
        public bool StartScan() {
            lock (gate) {
                if (scanning || (target != null && IsActive(stage))) return false;
                ResetPairLocked();
                entries.Clear();
                try {
                    DeviceWatcher w = DeviceInformation.CreateWatcher(Rules.Filter(), Rules.Properties(), DeviceInformationKind.AssociationEndpoint);
                    w.Added += OnAdded;
                    w.Updated += OnUpdated;
                    w.Removed += OnRemoved;
                    w.Stopped += OnStopped;
                    watcher = w;
                    scanning = true;
                    w.Start();
                } catch (Exception) {
                    DropWatcherLocked();
                    return false;
                }
                return true;
            }
        }

        public void StopScan() { lock (gate) { DropWatcherLocked(); } }

        void DropWatcherLocked() {
            DeviceWatcher w = watcher;
            watcher = null;
            scanning = false;
            if (w == null) return;
            try { w.Added -= OnAdded; w.Updated -= OnUpdated; w.Removed -= OnRemoved; w.Stopped -= OnStopped; } catch (Exception) { }
            try {
                DeviceWatcherStatus s = w.Status;
                if (s == DeviceWatcherStatus.Started || s == DeviceWatcherStatus.EnumerationCompleted) w.Stop();
            } catch (Exception) { }
        }

        void OnAdded(DeviceWatcher sender, DeviceInformation info) {
            lock (gate) {
                if (!scanning) return;
                Entry e;
                if (!entries.TryGetValue(info.Id, out e)) { e = new Entry { Id = info.Id, Key = "n" + (nextKey++) }; entries[info.Id] = e; }
                e.Info = info;
                Fill(e);
            }
        }

        void OnUpdated(DeviceWatcher sender, DeviceInformationUpdate update) {
            lock (gate) {
                if (!scanning) return;
                Entry e;
                if (!entries.TryGetValue(update.Id, out e)) return;
                try { e.Info.Update(update); } catch (Exception) { }
                Fill(e);
            }
        }

        void OnRemoved(DeviceWatcher sender, DeviceInformationUpdate update) {
            lock (gate) { if (scanning) entries.Remove(update.Id); }
        }

        // O watcher parou sozinho (rádio desligado, erro): a busca acabou
        void OnStopped(DeviceWatcher sender, object args) {
            lock (gate) { if (watcher != null && scanning) { watcher = null; scanning = false; } }
        }

        static object Prop(DeviceInformation info, string key) {
            object v;
            return info.Properties.TryGetValue(key, out v) ? v : null;
        }

        static int ToInt(object v, int fallback) {
            if (v == null) return fallback;
            try { return Convert.ToInt32(v); } catch (Exception) { return fallback; }
        }

        void Fill(Entry e) {
            DeviceInformation i = e.Info;
            e.Name = i.Name ?? "";
            object proto = Prop(i, Rules.KeyProtocol);
            e.Le = proto != null && string.Equals(proto.ToString(), Rules.ProtocolLe, StringComparison.OrdinalIgnoreCase);
            int dbm = ToInt(Prop(i, Rules.KeySignal), 0);
            e.Signal = Rules.SignalPercent(dbm);
            object canPair = Prop(i, Rules.KeyCanPair), connectable = Prop(i, Rules.KeyConnectable);
            // Sem a propriedade vale "sim"; só some o que o Windows diz que não dá (beacons LE, por exemplo)
            e.Pairable = !(canPair is bool && !(bool)canPair) && !(e.Le && connectable is bool && !(bool)connectable);
            e.Kind = Rules.Kind(e.Le, ToInt(Prop(i, Rules.KeyCodMajor), -1), ToInt(Prop(i, Rules.KeyCodMinor), 0),
                ToInt(Prop(i, Rules.KeyAppearanceCategory), -1), ToInt(Prop(i, Rules.KeyAppearanceSub), -1), e.Name);
        }

        /// <summary>Os aparelhos achados (com nome), do mais forte ao mais fraco, no máximo 30</summary>
        public Found[] Snapshot() {
            List<Found> list = new List<Found>();
            lock (gate) {
                foreach (Entry e in entries.Values) {
                    if (!e.Visible) continue;
                    list.Add(new Found { Key = e.Key, Name = e.Name.Trim(), Kind = e.Kind, Le = e.Le, Signal = e.Signal });
                }
            }
            list.Sort(delegate (Found a, Found b) {
                int c = b.Signal.CompareTo(a.Signal);   // sem sinal (-1) fica por último
                return c != 0 ? c : string.Compare(a.Name, b.Name, StringComparison.CurrentCultureIgnoreCase);
            });
            if (list.Count > Rules.MaxDevices) list.RemoveRange(Rules.MaxDevices, list.Count - Rules.MaxDevices);
            return list.ToArray();
        }

        // ---------- pareamento ----------

        /// <summary>Pareia o aparelho da última busca (a busca para). False se a chave é desconhecida ou já há pareamento</summary>
        public bool Pair(string key) {
            Entry e = null;
            int g;
            lock (gate) {
                if (target != null && IsActive(stage)) return false;
                foreach (Entry x in entries.Values) { if (x.Key == key && x.Visible && x.Info != null) { e = x; break; } }
                if (e == null) return false;
                DropWatcherLocked();
                ResetPairLocked();
                target = e;
                stage = "pairing";
                g = gen;
            }
            try {
                DeviceInformationCustomPairing c = e.Info.Pairing.Custom;
                if (e.Info.Pairing.IsPaired) { Finish(g, 0); return true; }
                lock (gate) { custom = c; }
                c.PairingRequested += OnPairingRequested;
                IAsyncOperation<DevicePairingResult> o = c.PairAsync(DevicePairingKinds.ConfirmOnly | DevicePairingKinds.DisplayPin | DevicePairingKinds.ConfirmPinMatch, DevicePairingProtectionLevel.Default);
                lock (gate) { op = o; }
                o.Completed = delegate (IAsyncOperation<DevicePairingResult> info, AsyncStatus status) { OnPairCompleted(g, info, status); };
            } catch (Exception) {
                Finish(g, 19);
            }
            return true;
        }

        // O Windows pede para confirmar: ConfirmOnly o clique em "Parear" já foi a confirmação; DisplayPin mostra o PIN para digitar no aparelho;
        // ConfirmPinMatch espera a interface; ProvidePin e senha não dá para fazer aqui (sem Accept o Windows recusa)
        void OnPairingRequested(DeviceInformationCustomPairing sender, DevicePairingRequestedEventArgs args) {
            DevicePairingKinds kind = args.PairingKind;
            if (kind == DevicePairingKinds.ConfirmOnly) { args.Accept(); return; }
            if (kind == DevicePairingKinds.DisplayPin) {
                lock (gate) { if (target == null) return; stage = "showPin"; pin = args.Pin; }
                args.Accept();
                return;
            }
            if (kind == DevicePairingKinds.ConfirmPinMatch) {
                Deferral d = args.GetDeferral();
                lock (gate) {
                    if (target == null) { d.Complete(); return; }
                    stage = "confirmPin"; pin = args.Pin; askArgs = args; askDeferral = d;
                }
                return;
            }
            lock (gate) { needsPin = true; }
        }

        /// <summary>Resposta ao "o PIN confere?". False se não há pergunta esperando</summary>
        public bool Answer(bool accept) {
            DevicePairingRequestedEventArgs a;
            Deferral d;
            lock (gate) {
                if (stage != "confirmPin" || askArgs == null) return false;
                a = askArgs; d = askDeferral;
                askArgs = null; askDeferral = null;
                stage = "pairing"; pin = null;
            }
            try { if (accept) a.Accept(); } catch (Exception) { }
            try { d.Complete(); } catch (Exception) { }
            return true;
        }

        /// <summary>Cancela o pareamento em andamento. expired = o tempo acabou (o resultado vira "timeout"); senão a interface só volta à lista</summary>
        public void Cancel(bool expired) {
            Deferral d;
            IAsyncOperation<DevicePairingResult> o;
            lock (gate) {
                if (target == null || !IsActive(stage)) return;
                canceled = !expired;
                timedOut = expired;
                d = askDeferral; o = op;
                askArgs = null; askDeferral = null;
            }
            if (d != null) { try { d.Complete(); } catch (Exception) { } }   // sem Accept: o Windows recusa
            if (o != null) { try { o.Cancel(); } catch (Exception) { } }
        }

        void OnPairCompleted(int g, IAsyncOperation<DevicePairingResult> info, AsyncStatus status) {
            int code = 19;
            try {
                if (status == AsyncStatus.Completed) code = (int)info.GetResults().Status;
                else if (status == AsyncStatus.Canceled) code = 14;
            } catch (Exception) { code = 19; }
            Finish(g, code);
        }

        // Guarda o resultado do Windows (status numérico) e solta os ganchos; ignora conclusão de um pareamento que já foi largado (geração g)
        void Finish(int g, int code) {
            lock (gate) {
                if (g != gen || target == null || !IsActive(stage)) return;
                UnhookLocked();
                string r = Rules.Reason(code, needsPin, timedOut);
                if (r != null && canceled && !timedOut) { ClearPairLocked(); return; }   // a interface cancelou: volta à lista, sem erro
                stage = r == null ? "paired" : "failed";
                reason = r;
                pin = null;
            }
        }

        /// <summary>Estado do pareamento (em andamento ou o último resultado); null = nada</summary>
        public PairInfo State() {
            lock (gate) {
                if (target == null) return null;
                return new PairInfo { Key = target.Key, Name = target.Name.Trim(), Stage = stage, Pin = pin, Reason = reason };
            }
        }

        /// <summary>Esquece o pareamento (resultado ou travado): solta os ganchos e libera uma pergunta pendente</summary>
        public void Reset() {
            Deferral d;
            lock (gate) {
                d = askDeferral;
                askArgs = null; askDeferral = null;
                ResetPairLocked();
            }
            if (d != null) { try { d.Complete(); } catch (Exception) { } }
        }

        void UnhookLocked() {
            DeviceInformationCustomPairing c = custom;
            custom = null;
            op = null;
            if (c != null) { try { c.PairingRequested -= OnPairingRequested; } catch (Exception) { } }
        }

        void ClearPairLocked() {
            target = null; stage = null; pin = null; reason = null;
            needsPin = false; timedOut = false; canceled = false;
        }

        void ResetPairLocked() {
            gen++;
            UnhookLocked();
            ClearPairLocked();
        }

        public void Dispose() {
            Cancel(false);
            Reset();
            StopScan();
        }
    }
}
