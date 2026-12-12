// Uso do limite da IA lido do cache que o próprio Claude Code guarda em ~/.claude.json (chave cachedUsageUtilization)
// Qualquer Claude Code (app Desktop, painel do VS Code, terminal) grava o cache ao consultar o uso, no máximo 1 vez por minuto.
// Só leitura: abre o arquivo compartilhando leitura, gravação e exclusão, para nunca atrapalhar o Claude Code (que grava e renomeia).
// O arquivo tem centenas de KB e chaves que só diferem na caixa (c:/x e C:/x): por isso não usa um parser de JSON no arquivo todo,
// só varre o texto (respeitando strings e escapes) e extrai os dois objetos que interessam: cachedUsageUtilization e oauthAccount.
// Saída no formato de uso\<fonte>.json do notch, com "via":"cache".
// A classe ClaudeUsageDesktop (no fim do arquivo) faz o mesmo com o histórico do Claude Desktop, com "via":"desktop".
// Conta: cada leitura é de uma conta, identificada pela chave = 12 primeiros hex do SHA-256 do organizationUuid em minúsculas (AccountKey).
// Só o hash sai daqui: o UUID, o e-mail e o nome da conta nunca vão para um arquivo, log ou mensagem. fonte = "claude-<chave>" (sem conta legível: "claude").
// MergeByAccount junta status line, cache e Desktop e devolve uma leitura por conta (a mais nova de cada).
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace Notch2 {
    public static class ClaudeUsageCache {
        private static readonly object gate = new object();
        private static string lastPath;
        private static long lastTicks = -1;
        private static long lastLength = -1;
        private static string lastResult;
        private static long lastFetched;
        private static string lastError;
        private static string currentKey;    // chave da conta logada (oauthAccount do ~/.claude.json); null = sem conta legível
        private static string currentPlan;   // planDisplayName dela (rótulo padrão); null = sem
        private const int MaxChars = 32 * 1024 * 1024;   // arquivo maior que isso não é lido
        private const string IsoFormat = "yyyy-MM-dd'T'HH:mm:ss.fff'Z'";

        /// <summary>Quando o Claude Code buscou o uso (ms desde 1970) na última leitura boa; 0 = sem leitura</summary>
        public static long LastFetchedAtMs { get { lock (gate) { return lastFetched; } } }

        /// <summary>Motivo da última falha de leitura (sem conteúdo do arquivo); null = última leitura sem erro</summary>
        public static string LastError { get { lock (gate) { return lastError; } } }

        /// <summary>Chave da conta logada no Claude Code (lida do oauthAccount, mesmo sem o cache de uso); null = sem conta legível</summary>
        public static string CurrentKey { get { lock (gate) { return currentKey; } } }

        /// <summary>Nome do plano da conta logada (planDisplayName); null = sem</summary>
        public static string CurrentPlan { get { lock (gate) { return currentPlan; } } }

        /// <summary>Chave da conta: 12 primeiros hex do SHA-256 do organizationUuid em minúsculas; null se o texto não parecer um UUID. Igual à de statusline.js</summary>
        public static string AccountKey(string organizationUuid) {
            if (string.IsNullOrEmpty(organizationUuid)) return null;
            string org = organizationUuid.Trim().ToLowerInvariant();
            if (org.Length < 16 || org.Length > 64) return null;
            foreach (char c in org) {
                if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || c == '-')) return null;
            }
            using (SHA256 sha = SHA256.Create()) {
                byte[] hash = sha.ComputeHash(Encoding.UTF8.GetBytes(org));
                StringBuilder sb = new StringBuilder();
                for (int i = 0; i < 6; i++) sb.Append(hash[i].ToString("x2", CultureInfo.InvariantCulture));
                return sb.ToString();
            }
        }

        /// <summary>true se for uma chave de conta válida (12 hex minúsculos)</summary>
        public static bool IsAccountKey(string key) {
            if (key == null || key.Length != 12) return false;
            foreach (char c in key) {
                if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
            }
            return true;
        }

        // Nome do plano como rótulo curto (1 a 24 caracteres: letras, números, espaço, ponto, + e -); null se for outra coisa (e-mail e afins nunca passam)
        internal static string PlanName(object value) {
            string s = value as string;
            if (s == null) return null;
            s = s.Trim();
            if (s.Length < 1 || s.Length > 24 || !char.IsLetterOrDigit(s[0])) return null;
            foreach (char c in s) {
                if (!(char.IsLetterOrDigit(c) || c == ' ' || c == '.' || c == '+' || c == '-')) return null;
            }
            return s;
        }

        // Chave e plano do oauthAccount (texto do objeto); só organizationUuid e planDisplayName são lidos. Nunca lança
        private static void ParseAccount(string accountObj, out string key, out string plan) {
            key = null; plan = null;
            if (accountObj == null) return;
            try {
                Dictionary<string, object> account = NewSerializer().DeserializeObject(accountObj) as Dictionary<string, object>;
                if (account == null) return;
                key = AccountKey(AsString(Get(account, "organizationUuid")));
                if (key != null) plan = PlanName(Get(account, "planDisplayName"));
            } catch (Exception) { key = null; plan = null; }
        }

        /// <summary>JSON do uso (formato uso\claude-&lt;chave&gt;.json, via cache) ou null; nunca lança</summary>
        public static string Read(string claudeJsonPath) {
            lock (gate) {
                try { return ReadLocked(claudeJsonPath); }
                catch (Exception ex) { lastError = "erro ao ler: " + ex.GetType().Name; return lastResult; }
            }
        }

        private static string ReadLocked(string path) {
            if (string.IsNullOrEmpty(path)) { lastError = "caminho vazio"; return lastResult; }
            if (!string.Equals(path, lastPath, StringComparison.OrdinalIgnoreCase)) {
                lastPath = path; lastTicks = -1; lastLength = -1; lastResult = null; lastFetched = 0; lastError = null; currentKey = null; currentPlan = null;
            }
            FileInfo info = new FileInfo(path);
            if (!info.Exists) { lastError = "arquivo não encontrado"; return lastResult; }
            long ticks = info.LastWriteTimeUtc.Ticks;
            long length = info.Length;
            // Sem mudança desde a última leitura: devolve o que já tinha, sem abrir o arquivo
            if (ticks == lastTicks && length == lastLength) return lastResult;
            if (length > MaxChars) { lastError = "arquivo grande demais"; return lastResult; }

            string text = null;
            for (int attempt = 0; attempt < 3 && text == null; attempt++) {
                try {
                    using (FileStream fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 65536))
                    using (StreamReader sr = new StreamReader(fs, new UTF8Encoding(false), true, 65536)) {
                        text = sr.ReadToEnd();
                    }
                } catch (IOException) {
                    if (attempt < 2) Thread.Sleep(30);
                } catch (UnauthorizedAccessException) {
                    if (attempt < 2) Thread.Sleep(30);
                }
            }
            if (text == null) { lastError = "arquivo ocupado ou sem acesso"; return lastResult; }

            string cacheObj, accountObj;
            bool complete = Scan(text, out cacheObj, out accountObj);
            if (!complete) { lastError = "arquivo incompleto"; return lastResult; }

            // A conta logada vale mesmo sem o cachedUsageUtilization (a chave dela é a das leituras do Desktop e da status line)
            ParseAccount(accountObj, out currentKey, out currentPlan);

            string result;
            long fetched;
            try { result = Build(cacheObj, accountObj, out fetched); }
            catch (Exception ex) { lastError = "cache inválido: " + ex.GetType().Name; return lastResult; }

            lastTicks = ticks; lastLength = length;
            lastResult = result; lastFetched = (result == null) ? 0 : fetched; lastError = null;
            return result;
        }

        // Varre o texto uma vez. Acha as chaves cachedUsageUtilization e oauthAccount (a de menor profundidade) e devolve o texto do objeto
        // false = texto incompleto (chaves ou aspas abertas no fim, ou nada de objeto)
        private static bool Scan(string t, out string cacheObj, out string accountObj) {
            cacheObj = null; accountObj = null;
            int cacheDepth = int.MaxValue, accountDepth = int.MaxValue;
            int depth = 0, n = t.Length, i = 0;
            bool sawObject = false;
            char bs = (char)92;
            while (i < n) {
                char c = t[i];
                if (c == '{' || c == '[') { depth++; if (c == '{') sawObject = true; i++; continue; }
                if (c == '}' || c == ']') { depth--; i++; continue; }
                if (c != '"') { i++; continue; }
                int end = SkipString(t, i, bs);
                if (end < 0) return false;                   // aspas sem fechar
                int j = end + 1;
                while (j < n && char.IsWhiteSpace(t[j])) j++;
                if (j < n && t[j] == ':') {                 // era uma chave
                    string key = t.Substring(i + 1, end - i - 1);
                    bool isCache = key == "cachedUsageUtilization" && depth < cacheDepth;
                    bool isAccount = key == "oauthAccount" && depth < accountDepth;
                    if (isCache || isAccount) {
                        int k = j + 1;
                        while (k < n && char.IsWhiteSpace(t[k])) k++;
                        if (k < n && t[k] == '{') {
                            int close = SkipObject(t, k, bs);
                            if (close < 0) return false;     // objeto cortado
                            string body = t.Substring(k, close - k + 1);
                            if (isCache) { cacheObj = body; cacheDepth = depth; } else { accountObj = body; accountDepth = depth; }
                            i = close + 1;
                            continue;
                        }
                    }
                }
                i = end + 1;
            }
            return sawObject && depth == 0;
        }

        // Índice da aspa que fecha a string que abre em start (-1 = não fecha)
        private static int SkipString(string t, int start, char bs) {
            int i = start + 1, n = t.Length;
            while (i < n) {
                char c = t[i];
                if (c == bs) { i += 2; continue; }
                if (c == '"') return i;
                i++;
            }
            return -1;
        }

        // Índice da chave que fecha o objeto que abre em start (-1 = não fecha)
        private static int SkipObject(string t, int start, char bs) {
            int depth = 0, i = start, n = t.Length;
            while (i < n) {
                char c = t[i];
                if (c == '"') { int e = SkipString(t, i, bs); if (e < 0) return -1; i = e + 1; continue; }
                if (c == '{') depth++;
                else if (c == '}') { depth--; if (depth == 0) return i; }
                i++;
            }
            return -1;
        }

        internal static JavaScriptSerializer NewSerializer() {
            JavaScriptSerializer js = new JavaScriptSerializer();
            js.MaxJsonLength = int.MaxValue;
            js.RecursionLimit = 64;
            return js;
        }

        // Monta o JSON de saída (null = conta diferente, sem fetchedAtMs ou sem janela)
        private static string Build(string cacheObj, string accountObj, out long fetched) {
            fetched = 0;
            if (cacheObj == null) return null;
            JavaScriptSerializer js = NewSerializer();
            Dictionary<string, object> cache = js.DeserializeObject(cacheObj) as Dictionary<string, object>;
            if (cache == null) return null;
            // Conta: só descarta se as duas existem e são diferentes
            string cacheAccount = AsString(Get(cache, "accountUuid"));
            if (!string.IsNullOrEmpty(cacheAccount) && accountObj != null) {
                Dictionary<string, object> account = js.DeserializeObject(accountObj) as Dictionary<string, object>;
                string current = account == null ? null : AsString(Get(account, "accountUuid"));
                if (!string.IsNullOrEmpty(current) && !string.Equals(current, cacheAccount, StringComparison.OrdinalIgnoreCase)) return null;
            }
            double fetchedMs;
            if (!AsNumber(Get(cache, "fetchedAtMs"), out fetchedMs) || fetchedMs <= 0) return null;
            fetched = (long)fetchedMs;
            Dictionary<string, object> usage = Get(cache, "utilization") as Dictionary<string, object>;
            if (usage == null) return null;

            List<string> windows = new List<string>();
            AddWindow(windows, "5h", "5 h", Get(usage, "five_hour") as Dictionary<string, object>);
            AddWindow(windows, "semana", "Semana", Get(usage, "seven_day") as Dictionary<string, object>);
            Dictionary<string, object> extra = Get(usage, "extra_usage") as Dictionary<string, object>;
            if (extra != null && Get(extra, "is_enabled") is bool && (bool)Get(extra, "is_enabled")) {
                double spent;
                if (AsNumber(Get(extra, "utilization"), out spent)) {
                    windows.Add(WindowJson("gasto", "Gasto", spent, Get(extra, "resets_at")));
                }
            }
            if (windows.Count == 0) return null;
            return "{\"versao\":1" + SourceFields(currentKey, currentPlan) + ",\"nome\":\"Claude\",\"atualizado\":\"" + Iso(FromEpochMs(fetched)) + "\",\"via\":\"cache\",\"janelas\":[" + string.Join(",", windows.ToArray()) + "]}";
        }

        // ,"fonte":"claude-<chave>","conta":"<chave>","plano":"..." (sem conta: só ,"fonte":"claude"). O plano já passou por PlanName
        internal static string SourceFields(string key, string plan) {
            if (!IsAccountKey(key)) return ",\"fonte\":\"claude\"";
            return ",\"fonte\":\"claude-" + key + "\",\"conta\":\"" + key + "\"" + (plan == null ? "" : ",\"plano\":\"" + plan + "\"");
        }

        private static void AddWindow(List<string> list, string id, string label, Dictionary<string, object> w) {
            if (w == null) return;
            double value;
            if (!AsNumber(Get(w, "utilization_precise"), out value) && !AsNumber(Get(w, "utilization"), out value)) return;
            list.Add(WindowJson(id, label, value, Get(w, "resets_at")));
        }

        internal static string WindowJson(string id, string label, double value, object resetsAt) {
            string back = ResetIso(resetsAt);
            return "{\"id\":\"" + id + "\",\"rotulo\":\"" + label + "\",\"uso\":" + Math.Round(value, 1).ToString("0.0", CultureInfo.InvariantCulture)
                + ",\"volta\":" + (back == null ? "null" : "\"" + back + "\"") + "}";
        }

        // resets_at em ISO UTC (aceita texto ISO ou número em segundos/milissegundos); null se não der
        private static string ResetIso(object v) {
            if (v == null) return null;
            string s = v as string;
            if (s != null) {
                DateTimeOffset dto;
                if (DateTimeOffset.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out dto)) return Iso(dto.UtcDateTime);
                return null;
            }
            double num;
            if (AsNumber(v, out num) && num > 0) return Iso(FromEpochMs(num < 100000000000.0 ? (long)(num * 1000) : (long)num));
            return null;
        }

        internal static DateTime FromEpochMs(long ms) {
            return new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddMilliseconds(ms);
        }

        internal static string Iso(DateTime utc) { return utc.ToUniversalTime().ToString(IsoFormat, CultureInfo.InvariantCulture); }

        internal static object Get(Dictionary<string, object> d, string key) {
            object v;
            return d != null && d.TryGetValue(key, out v) ? v : null;
        }

        internal static string AsString(object v) { return v as string; }

        internal static bool AsNumber(object v, out double n) {
            n = 0;
            if (v == null || v is bool || v is string) return false;
            try { n = Convert.ToDouble(v, CultureInfo.InvariantCulture); } catch (Exception) { return false; }
            return !double.IsNaN(n) && !double.IsInfinity(n);
        }

        /// <summary>Entre o uso da status line (uso\claude.json) e o do cache, devolve o de "atualizado" mais novo (empate: o da status line). Aceita null nos dois</summary>
        public static string Merge(string claudeFileJson, string cacheJson) {
            if (string.IsNullOrEmpty(cacheJson)) return string.IsNullOrEmpty(claudeFileJson) ? null : claudeFileJson;
            if (string.IsNullOrEmpty(claudeFileJson)) return cacheJson;
            DateTime file = Updated(claudeFileJson), cache = Updated(cacheJson);
            return cache > file ? cacheJson : claudeFileJson;
        }

        /// <summary>Entre status line, cache e histórico do Claude Desktop, devolve o de "atualizado" mais novo (empate: status line, depois cache, depois Desktop). Aceita null</summary>
        public static string Merge(string claudeFileJson, string cacheJson, string desktopJson) {
            string known = Merge(claudeFileJson, cacheJson);
            if (string.IsNullOrEmpty(desktopJson)) return known;
            if (string.IsNullOrEmpty(known)) return desktopJson;
            return Updated(desktopJson) > Updated(known) ? desktopJson : known;
        }

        // Uma leitura de uma fonte (status line, cache ou Desktop) já com a conta a que pertence
        private sealed class Reading {
            public string Key;       // chave da conta; "" = leitura de conta desconhecida
            public string Plan;      // plano (ou null)
            public DateTime Updated;
            public string Json;
            public int Rank;         // desempate: 0 status line, 1 cache, 2 Desktop
            public int Order;        // desempate final: ordem em que chegou
        }

        // Chave da conta de uma leitura: o campo "conta"; senão o sufixo de "fonte" (claude-<chave>); senão (uso\claude.json de antes, sem conta) a conta logada agora
        private static string KeyOfReading(Dictionary<string, object> d, string current) {
            string key = AsString(Get(d, "conta"));
            if (IsAccountKey(key)) return key;
            string source = AsString(Get(d, "fonte"));
            if (source != null && source.Length == 19 && source.StartsWith("claude-", StringComparison.Ordinal) && IsAccountKey(source.Substring(7))) return source.Substring(7);
            return current ?? "";
        }

        private static void AddReading(List<Reading> list, string json, int rank, string current) {
            if (string.IsNullOrEmpty(json)) return;
            try {
                Dictionary<string, object> d = NewSerializer().DeserializeObject(json) as Dictionary<string, object>;
                if (d == null) return;
                Reading r = new Reading();
                r.Key = KeyOfReading(d, current);
                r.Plan = PlanName(Get(d, "plano"));
                r.Updated = Updated(json);
                r.Json = json.Trim();
                r.Rank = rank;
                r.Order = list.Count;
                list.Add(r);
            } catch (Exception) { }
        }

        // Melhor leitura: a de "atualizado" mais novo (empate: status line, cache, Desktop, ordem de chegada)
        private static bool Better(Reading a, Reading b) {
            if (a.Updated != b.Updated) return a.Updated > b.Updated;
            if (a.Rank != b.Rank) return a.Rank < b.Rank;
            return a.Order < b.Order;
        }

        // Dá à leitura a fonte "claude-<chave>", a conta e o plano (leitura que já está assim passa direto)
        private static string Retag(string json, string key, string plan) {
            Dictionary<string, object> d = NewSerializer().DeserializeObject(json) as Dictionary<string, object>;
            if (d == null) return json;
            string wanted = "claude-" + key;
            if (AsString(Get(d, "fonte")) == wanted && AsString(Get(d, "conta")) == key && (plan == null || AsString(Get(d, "plano")) == plan)) return json;
            d["fonte"] = wanted;
            d["conta"] = key;
            if (plan != null) d["plano"] = plan;
            return NewSerializer().Serialize(d);
        }

        /// <summary>A leitura mais nova de cada conta entre as da status line (uso\claude*.json), do cache (só da conta logada) e do Claude Desktop.
        /// Devolve no máximo max leituras (as mais novas primeiro), uma por conta, já com fonte "claude-&lt;chave&gt;", conta e plano; leitura de conta
        /// desconhecida (sem conta logada legível) fica como "claude". Aceita null e nunca lança</summary>
        public static string[] MergeByAccount(IEnumerable<string> fileJsons, string cacheJson, IEnumerable<string> desktopJsons, int max) {
            List<string> result = new List<string>();
            try {
                string current = CurrentKey;
                string currentPlanName = CurrentPlan;   // o plano da conta logada vem do oauthAccount (o mais novo); das outras, das leituras
                List<Reading> all = new List<Reading>();
                if (fileJsons != null) { foreach (string j in fileJsons) AddReading(all, j, 0, current); }
                AddReading(all, cacheJson, 1, current);
                if (desktopJsons != null) { foreach (string j in desktopJsons) AddReading(all, j, 2, current); }

                Dictionary<string, Reading> best = new Dictionary<string, Reading>();
                Dictionary<string, Reading> planFrom = new Dictionary<string, Reading>();   // leitura mais nova que traz o plano
                foreach (Reading r in all) {
                    Reading b;
                    if (!best.TryGetValue(r.Key, out b) || Better(r, b)) best[r.Key] = r;
                    Reading p;
                    if (r.Plan != null && (!planFrom.TryGetValue(r.Key, out p) || r.Updated > p.Updated)) planFrom[r.Key] = r;
                }
                List<Reading> ordered = new List<Reading>(best.Values);
                ordered.Sort(delegate(Reading a, Reading b) {
                    int byTime = b.Updated.CompareTo(a.Updated);
                    return byTime != 0 ? byTime : string.CompareOrdinal(a.Key, b.Key);
                });
                foreach (Reading r in ordered) {
                    if (result.Count >= max) break;
                    Reading withPlan;
                    string plan = planFrom.TryGetValue(r.Key, out withPlan) ? withPlan.Plan : null;
                    if (current != null && r.Key == current && currentPlanName != null) plan = currentPlanName;
                    result.Add(r.Key.Length == 0 ? r.Json : Retag(r.Json, r.Key, plan));
                }
            } catch (Exception) { }
            return result.ToArray();
        }

        /// <summary>Por conta, a leitura mais nova entre a status line e o cache (de onde o Desktop herda o horário de volta). Chave "" = conta desconhecida</summary>
        public static Dictionary<string, string> KnownByAccount(IEnumerable<string> fileJsons, string cacheJson) {
            Dictionary<string, string> known = new Dictionary<string, string>();
            try {
                string current = CurrentKey;
                List<Reading> all = new List<Reading>();
                if (fileJsons != null) { foreach (string j in fileJsons) AddReading(all, j, 0, current); }
                AddReading(all, cacheJson, 1, current);
                Dictionary<string, Reading> best = new Dictionary<string, Reading>();
                foreach (Reading r in all) {
                    Reading b;
                    if (!best.TryGetValue(r.Key, out b) || Better(r, b)) best[r.Key] = r;
                }
                foreach (KeyValuePair<string, Reading> kv in best) known[kv.Key] = kv.Value.Json;
            } catch (Exception) { }
            return known;
        }

        internal static DateTime Updated(string json) {
            try {
                Dictionary<string, object> d = NewSerializer().DeserializeObject(json) as Dictionary<string, object>;
                string s = AsString(Get(d, "atualizado"));
                DateTimeOffset dto;
                if (s != null && DateTimeOffset.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out dto)) return dto.UtcDateTime;
            } catch (Exception) { }
            return DateTime.MinValue;
        }
    }

    // Uso do limite lido do histórico do Claude Desktop: %LOCALAPPDATA%\Claude-Data\<pasta>\plan-usage-history.json
    // Formato: {"version":2,"samples":[{"t":<ms desde 1970>,"org":"...","u":{"fh":<0 a 100>,"sd":<0 a 100>}}]}
    // fh = janela de 5 h, sd = semana. org = organizationUuid da conta (o mesmo do oauthAccount do Claude Code): vira a chave da conta (AccountKey)
    // e o UUID nunca sai desta classe. Vale a última amostra de cada org, em todas as pastas (até 4 arquivos); amostra sem org vale para a conta logada.
    // Não traz o horário de volta: herda o da leitura (status line ou cache) da mesma conta, quando ainda vale para a amostra.
    // O Desktop só grava a cada 15 min e só se o menu da bandeja do Claude foi aberto nas últimas 24 h.
    // Só leitura, só desse arquivo (nada mais da pasta Claude-Data é aberto). Saída no formato de uso\<fonte>.json, com "via":"desktop", uma por conta.
    public static class ClaudeUsageDesktop {
        private const string FileName = "plan-usage-history.json";
        private const int MaxFiles = 4;                       // pastas lidas (as de gravação mais nova) e contas devolvidas
        private const long MaxBytes = 8L * 1024 * 1024;       // arquivo maior que isso não é lido
        private const long FutureSlackMs = 10L * 60 * 1000;   // amostra mais à frente que isso (relógio errado) é ignorada
        private static readonly object gate = new object();

        // Última amostra de uma conta
        private sealed class Sample {
            public long T;                                    // ms desde 1970
            public double Five = double.NaN;                  // % da janela de 5 h (NaN = sem)
            public double Week = double.NaN;                  // % da semana
        }

        // O que se sabe de um arquivo: só relê quando a data ou o tamanho mudam
        private sealed class FileState {
            public long Ticks = -1;
            public long Length = -1;
            public Dictionary<string, Sample> ByKey = new Dictionary<string, Sample>();   // chave da conta ("" = amostra sem org) -> última amostra
            public string Problem;                            // motivo da última leitura que falhou (a última boa continua valendo)
        }

        private static readonly Dictionary<string, FileState> states = new Dictionary<string, FileState>(StringComparer.OrdinalIgnoreCase);
        private static long lastSampleMs;                     // 0 = sem amostra
        private static string lastError;

        /// <summary>Quando foi a amostra mais nova (ms desde 1970) na última leitura boa; 0 = sem amostra</summary>
        public static long LastSampleAtMs { get { lock (gate) { return lastSampleMs; } } }

        /// <summary>Motivo da última falha (sem conteúdo do arquivo); null = última leitura sem erro</summary>
        public static string LastError { get { lock (gate) { return lastError; } } }

        /// <summary>Caminhos dos plan-usage-history.json em dataDir\*\, o de LastWriteTime mais novo primeiro (no máximo 4); vazio se não houver; nunca lança</summary>
        public static string[] FindFiles(string dataDir) {
            List<string> found = new List<string>();
            try {
                if (string.IsNullOrEmpty(dataDir) || !Directory.Exists(dataDir)) return found.ToArray();
                List<KeyValuePair<DateTime, string>> list = new List<KeyValuePair<DateTime, string>>();
                foreach (string dir in Directory.GetDirectories(dataDir)) {
                    string file = Path.Combine(dir, FileName);
                    FileInfo fi = new FileInfo(file);
                    if (fi.Exists) list.Add(new KeyValuePair<DateTime, string>(fi.LastWriteTimeUtc, file));
                }
                list.Sort(delegate(KeyValuePair<DateTime, string> a, KeyValuePair<DateTime, string> b) {
                    int byTime = b.Key.CompareTo(a.Key);
                    return byTime != 0 ? byTime : string.Compare(a.Value, b.Value, StringComparison.OrdinalIgnoreCase);
                });
                for (int i = 0; i < list.Count && i < MaxFiles; i++) found.Add(list[i].Value);
            } catch (Exception) { }
            return found.ToArray();
        }

        /// <summary>Caminho do plan-usage-history.json de LastWriteTime mais novo em dataDir\*\ ou null; nunca lança</summary>
        public static string FindFile(string dataDir) {
            string[] files = FindFiles(dataDir);
            return files.Length == 0 ? null : files[0];
        }

        /// <summary>JSONs do uso (formato uso\claude-&lt;chave&gt;.json, via desktop), um por conta, as mais novas primeiro (no máximo 4); nunca lança.
        /// known = leitura mais nova (status line ou cache) de cada conta, por chave (KnownByAccount): dela vem o horário de volta, se ainda for futuro em relação à amostra</summary>
        public static string[] Read(string dataDir, IDictionary<string, string> known) {
            lock (gate) {
                try { Refresh(dataDir); }
                catch (Exception ex) { lastError = "erro ao ler: " + ex.GetType().Name; }
                try { return Build(known); }
                catch (Exception ex) { lastError = "histórico inválido: " + ex.GetType().Name; return new string[0]; }
            }
        }

        private static void Refresh(string dataDir) {
            string[] paths = FindFiles(dataDir);
            if (paths.Length == 0) { states.Clear(); lastSampleMs = 0; lastError = "histórico não encontrado"; return; }
            // Arquivo que saiu da lista (ou das 4 mais novas) deixa de valer
            List<string> gone = new List<string>();
            foreach (string known in states.Keys) {
                bool still = false;
                foreach (string p in paths) { if (string.Equals(p, known, StringComparison.OrdinalIgnoreCase)) still = true; }
                if (!still) gone.Add(known);
            }
            foreach (string g in gone) states.Remove(g);

            foreach (string path in paths) {
                FileState st;
                if (!states.TryGetValue(path, out st)) { st = new FileState(); states[path] = st; }
                FileInfo info = new FileInfo(path);
                if (!info.Exists) { st.Problem = "histórico não encontrado"; continue; }
                long ticks = info.LastWriteTimeUtc.Ticks;
                long length = info.Length;
                // Sem mudança desde a última leitura: não abre o arquivo
                if (ticks == st.Ticks && length == st.Length) continue;
                if (length > MaxBytes) { st.Problem = "arquivo grande demais"; continue; }

                string text = null;
                for (int attempt = 0; attempt < 3 && text == null; attempt++) {
                    try {
                        using (FileStream fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 65536))
                        using (StreamReader sr = new StreamReader(fs, new UTF8Encoding(false), true, 65536)) {
                            text = sr.ReadToEnd();
                        }
                    } catch (IOException) {
                        if (attempt < 2) Thread.Sleep(30);
                    } catch (UnauthorizedAccessException) {
                        if (attempt < 2) Thread.Sleep(30);
                    }
                }
                if (text == null) { st.Problem = "arquivo ocupado ou sem acesso"; continue; }

                Dictionary<string, Sample> byKey; string problem;
                if (!Parse(text, out byKey, out problem)) { st.Problem = problem; continue; }
                st.Ticks = ticks; st.Length = length;
                st.ByKey = byKey;                       // arquivo válido sem amostra usável fica com a lista vazia: segue com as outras pastas
                st.Problem = byKey.Count == 0 ? "sem amostras" : null;
            }

            long newest = 0; string error = null; int total = 0;
            foreach (FileState st in states.Values) {
                if (st.Problem != null) error = st.Problem;
                foreach (Sample s in st.ByKey.Values) { total++; if (s.T > newest) newest = s.T; }
            }
            // "sem amostras" só conta como erro quando nenhuma pasta tem amostra
            if (total > 0 && error == "sem amostras") error = null;
            lastSampleMs = newest;
            lastError = error;
        }

        // Última amostra de cada org (maior t; empate: a mais adiante). false = texto vazio, incompleto ou de outro formato
        // Com true e byKey vazio não havia amostra usável
        private static bool Parse(string text, out Dictionary<string, Sample> byKey, out string problem) {
            byKey = new Dictionary<string, Sample>(); problem = null;
            if (text.Trim().Length == 0) { problem = "arquivo vazio"; return false; }
            object root;
            try { root = ClaudeUsageCache.NewSerializer().DeserializeObject(text); }
            catch (Exception) { problem = "arquivo incompleto"; return false; }
            Dictionary<string, object> doc = root as Dictionary<string, object>;
            if (doc == null) { problem = "formato inesperado"; return false; }
            object rawList = ClaudeUsageCache.Get(doc, "samples");
            IEnumerable list = rawList as IEnumerable;
            if (list == null || rawList is string) return true;

            long limit = EpochMs(DateTime.UtcNow) + FutureSlackMs;
            foreach (object item in list) {
                Dictionary<string, object> sample = item as Dictionary<string, object>;
                Dictionary<string, object> u = ClaudeUsageCache.Get(sample, "u") as Dictionary<string, object>;
                if (u == null) continue;
                long t = ParseTime(ClaudeUsageCache.Get(sample, "t"));
                if (t <= 0 || t > limit) continue;
                double fh, sd;
                bool hasFive = ClaudeUsageCache.AsNumber(ClaudeUsageCache.Get(u, "fh"), out fh);
                bool hasWeek = ClaudeUsageCache.AsNumber(ClaudeUsageCache.Get(u, "sd"), out sd);
                if (!hasFive && !hasWeek) continue;
                string key = ClaudeUsageCache.AccountKey(ClaudeUsageCache.AsString(ClaudeUsageCache.Get(sample, "org"))) ?? "";
                Sample previous;
                if (byKey.TryGetValue(key, out previous) && t < previous.T) continue;
                Sample s = new Sample();
                s.T = t;
                s.Five = hasFive ? Clamp(fh) : double.NaN;
                s.Week = hasWeek ? Clamp(sd) : double.NaN;
                byKey[key] = s;
            }
            return true;
        }

        private static double Clamp(double v) { return Math.Min(100.0, Math.Max(0.0, v)); }

        private static long EpochMs(DateTime utc) {
            return (long)(utc.ToUniversalTime() - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
        }

        // t em ms desde 1970 (o formato real); aceita também segundos e texto ISO. 0 = inválido
        private static long ParseTime(object v) {
            string s = v as string;
            if (s != null) {
                DateTimeOffset dto;
                if (DateTimeOffset.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out dto)) return EpochMs(dto.UtcDateTime);
                return 0;
            }
            double n;
            if (!ClaudeUsageCache.AsNumber(v, out n) || n <= 0) return 0;
            return n < 100000000000.0 ? (long)(n * 1000) : (long)n;
        }

        // Monta os JSONs de saída: a amostra mais nova de cada conta, nas pastas lidas (amostra sem org vale para a conta logada)
        private static string[] Build(IDictionary<string, string> known) {
            string current = ClaudeUsageCache.CurrentKey;
            Dictionary<string, Sample> best = new Dictionary<string, Sample>();
            foreach (FileState st in states.Values) {
                foreach (KeyValuePair<string, Sample> kv in st.ByKey) {
                    string key = kv.Key.Length == 0 ? (current ?? "") : kv.Key;
                    Sample b;
                    if (!best.TryGetValue(key, out b) || kv.Value.T > b.T) best[key] = kv.Value;
                }
            }
            List<KeyValuePair<string, Sample>> ordered = new List<KeyValuePair<string, Sample>>(best);
            ordered.Sort(delegate(KeyValuePair<string, Sample> a, KeyValuePair<string, Sample> b) {
                int byTime = b.Value.T.CompareTo(a.Value.T);
                return byTime != 0 ? byTime : string.CompareOrdinal(a.Key, b.Key);
            });
            List<string> result = new List<string>();
            foreach (KeyValuePair<string, Sample> kv in ordered) {
                if (result.Count >= MaxFiles) break;
                string json = BuildOne(kv.Key, kv.Value, known);
                if (json != null) result.Add(json);
            }
            return result.ToArray();
        }

        private static string BuildOne(string key, Sample s, IDictionary<string, string> known) {
            DateTime sample = ClaudeUsageCache.FromEpochMs(s.T);
            Dictionary<string, object> reading = null;
            string knownJson;
            if (known != null && known.TryGetValue(key, out knownJson) && !string.IsNullOrEmpty(knownJson)) {
                try { reading = ClaudeUsageCache.NewSerializer().DeserializeObject(knownJson) as Dictionary<string, object>; }
                catch (Exception) { reading = null; }
            }
            List<string> windows = new List<string>();
            if (!double.IsNaN(s.Five)) windows.Add(ClaudeUsageCache.WindowJson("5h", "5 h", s.Five, InheritedReturn(reading, "5h", sample)));
            if (!double.IsNaN(s.Week)) windows.Add(ClaudeUsageCache.WindowJson("semana", "Semana", s.Week, InheritedReturn(reading, "semana", sample)));
            if (windows.Count == 0) return null;
            return "{\"versao\":1" + ClaudeUsageCache.SourceFields(key, null) + ",\"nome\":\"Claude\",\"atualizado\":\"" + ClaudeUsageCache.Iso(sample) + "\",\"via\":\"desktop\",\"janelas\":[" + string.Join(",", windows.ToArray()) + "]}";
        }

        // "volta" da janela id na leitura da mesma conta, só se ainda for futuro em relação à amostra (senão a janela já recomeçou: null)
        private static object InheritedReturn(Dictionary<string, object> reading, string id, DateTime sample) {
            IEnumerable list = ClaudeUsageCache.Get(reading, "janelas") as IEnumerable;
            if (list == null) return null;
            foreach (object item in list) {
                Dictionary<string, object> w = item as Dictionary<string, object>;
                if (w == null || ClaudeUsageCache.AsString(ClaudeUsageCache.Get(w, "id")) != id) continue;
                string back = ClaudeUsageCache.AsString(ClaudeUsageCache.Get(w, "volta"));
                DateTimeOffset dto;
                if (back != null && DateTimeOffset.TryParse(back, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out dto) && dto.UtcDateTime > sample) return ClaudeUsageCache.Iso(dto.UtcDateTime);
                return null;
            }
            return null;
        }
    }
}
