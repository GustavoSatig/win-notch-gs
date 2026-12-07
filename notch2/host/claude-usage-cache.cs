// Uso do limite da IA lido do cache que o próprio Claude Code guarda em ~/.claude.json (chave cachedUsageUtilization)
// Qualquer Claude Code (app Desktop, painel do VS Code, terminal) grava o cache ao consultar o uso, no máximo 1 vez por minuto.
// Só leitura: abre o arquivo compartilhando leitura, gravação e exclusão, para nunca atrapalhar o Claude Code (que grava e renomeia).
// O arquivo tem centenas de KB e chaves que só diferem na caixa (c:/x e C:/x): por isso não usa um parser de JSON no arquivo todo,
// só varre o texto (respeitando strings e escapes) e extrai os dois objetos que interessam: cachedUsageUtilization e oauthAccount.
// Saída no formato de uso\<fonte>.json do notch, com "via":"cache".
// A classe ClaudeUsageDesktop (no fim do arquivo) faz o mesmo com o histórico do Claude Desktop, com "via":"desktop".
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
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
        private const int MaxChars = 32 * 1024 * 1024;   // arquivo maior que isso não é lido
        private const string IsoFormat = "yyyy-MM-dd'T'HH:mm:ss.fff'Z'";

        /// <summary>Quando o Claude Code buscou o uso (ms desde 1970) na última leitura boa; 0 = sem leitura</summary>
        public static long LastFetchedAtMs { get { lock (gate) { return lastFetched; } } }

        /// <summary>Motivo da última falha de leitura (sem conteúdo do arquivo); null = última leitura sem erro</summary>
        public static string LastError { get { lock (gate) { return lastError; } } }

        /// <summary>JSON do uso (formato uso\claude.json, via cache) ou null; nunca lança</summary>
        public static string Read(string claudeJsonPath) {
            lock (gate) {
                try { return ReadLocked(claudeJsonPath); }
                catch (Exception ex) { lastError = "erro ao ler: " + ex.GetType().Name; return lastResult; }
            }
        }

        private static string ReadLocked(string path) {
            if (string.IsNullOrEmpty(path)) { lastError = "caminho vazio"; return lastResult; }
            if (!string.Equals(path, lastPath, StringComparison.OrdinalIgnoreCase)) {
                lastPath = path; lastTicks = -1; lastLength = -1; lastResult = null; lastFetched = 0; lastError = null;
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
            return "{\"versao\":1,\"fonte\":\"claude\",\"nome\":\"Claude\",\"atualizado\":\"" + Iso(FromEpochMs(fetched)) + "\",\"via\":\"cache\",\"janelas\":[" + string.Join(",", windows.ToArray()) + "]}";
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
    // fh = janela de 5 h, sd = semana. Não traz o horário de volta: herda o do cache do Claude Code quando ainda vale para a amostra.
    // O Desktop só grava a cada 15 min e só se o menu da bandeja do Claude foi aberto nas últimas 24 h.
    // Só leitura, só desse arquivo (nada mais da pasta Claude-Data é aberto). Saída no formato de uso\<fonte>.json, com "via":"desktop".
    public static class ClaudeUsageDesktop {
        private const string FileName = "plan-usage-history.json";
        private const long MaxBytes = 8L * 1024 * 1024;       // arquivo maior que isso não é lido
        private const long FutureSlackMs = 10L * 60 * 1000;   // amostra mais à frente que isso (relógio errado) é ignorada
        private static readonly object gate = new object();
        private static string lastPath;
        private static long lastTicks = -1;
        private static long lastLength = -1;
        private static long lastSampleMs;                     // 0 = sem amostra
        private static double lastFive = double.NaN;          // % da janela de 5 h da última amostra (NaN = sem)
        private static double lastWeek = double.NaN;          // % da semana
        private static string lastError;

        /// <summary>Quando foi a amostra usada (ms desde 1970) na última leitura boa; 0 = sem amostra</summary>
        public static long LastSampleAtMs { get { lock (gate) { return lastSampleMs; } } }

        /// <summary>Motivo da última falha (sem conteúdo do arquivo); null = última leitura sem erro</summary>
        public static string LastError { get { lock (gate) { return lastError; } } }

        /// <summary>Caminho do plan-usage-history.json de LastWriteTime mais novo em dataDir\*\ ou null; nunca lança</summary>
        public static string FindFile(string dataDir) {
            try {
                if (string.IsNullOrEmpty(dataDir) || !Directory.Exists(dataDir)) return null;
                string best = null;
                DateTime bestTime = DateTime.MinValue;
                foreach (string dir in Directory.GetDirectories(dataDir)) {
                    string file = Path.Combine(dir, FileName);
                    FileInfo fi = new FileInfo(file);
                    if (!fi.Exists) continue;
                    DateTime written = fi.LastWriteTimeUtc;
                    if (best == null || written > bestTime) { best = file; bestTime = written; }
                }
                return best;
            } catch (Exception) { return null; }
        }

        /// <summary>JSON do uso (formato uso\claude.json, via desktop) da amostra mais recente ou null; nunca lança.
        /// cacheJson = leitura do cache do Claude Code (ou null): dela vem o horário de volta, se ainda for futuro em relação à amostra</summary>
        public static string Read(string dataDir, string cacheJson) {
            lock (gate) {
                try { Refresh(dataDir); }
                catch (Exception ex) { lastError = "erro ao ler: " + ex.GetType().Name; }
                try { return Build(cacheJson); }
                catch (Exception ex) { lastError = "histórico inválido: " + ex.GetType().Name; return null; }
            }
        }

        private static void Refresh(string dataDir) {
            string path = FindFile(dataDir);
            if (path == null) { lastError = "histórico não encontrado"; return; }
            if (!string.Equals(path, lastPath, StringComparison.OrdinalIgnoreCase)) {
                lastPath = path; lastTicks = -1; lastLength = -1; lastSampleMs = 0; lastFive = double.NaN; lastWeek = double.NaN; lastError = null;
            }
            FileInfo info = new FileInfo(path);
            if (!info.Exists) { lastError = "histórico não encontrado"; return; }
            long ticks = info.LastWriteTimeUtc.Ticks;
            long length = info.Length;
            // Sem mudança desde a última leitura: não abre o arquivo
            if (ticks == lastTicks && length == lastLength) return;
            if (length > MaxBytes) { lastError = "arquivo grande demais"; return; }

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
            if (text == null) { lastError = "arquivo ocupado ou sem acesso"; return; }

            long sampleMs; double five, week; string problem;
            if (!Parse(text, out sampleMs, out five, out week, out problem)) { lastError = problem; return; }
            lastTicks = ticks; lastLength = length;
            if (sampleMs <= 0) { lastError = "sem amostras"; return; }   // arquivo válido sem amostra usável: segue com a última boa
            lastSampleMs = sampleMs; lastFive = five; lastWeek = week; lastError = null;
        }

        // Acha a amostra mais recente (maior t; empate: a mais adiante). false = texto vazio, incompleto ou de outro formato
        // Com true e sampleMs = 0 não havia amostra usável
        private static bool Parse(string text, out long sampleMs, out double five, out double week, out string problem) {
            sampleMs = 0; five = double.NaN; week = double.NaN; problem = null;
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
                if (t <= 0 || t > limit || t < sampleMs) continue;
                double fh, sd;
                bool hasFive = ClaudeUsageCache.AsNumber(ClaudeUsageCache.Get(u, "fh"), out fh);
                bool hasWeek = ClaudeUsageCache.AsNumber(ClaudeUsageCache.Get(u, "sd"), out sd);
                if (!hasFive && !hasWeek) continue;
                sampleMs = t;
                five = hasFive ? Clamp(fh) : double.NaN;
                week = hasWeek ? Clamp(sd) : double.NaN;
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

        // Monta o JSON de saída a partir da última amostra boa (null = nenhuma)
        private static string Build(string cacheJson) {
            if (lastSampleMs <= 0) return null;
            DateTime sample = ClaudeUsageCache.FromEpochMs(lastSampleMs);
            Dictionary<string, object> cache = null;
            if (!string.IsNullOrEmpty(cacheJson)) {
                try { cache = ClaudeUsageCache.NewSerializer().DeserializeObject(cacheJson) as Dictionary<string, object>; }
                catch (Exception) { cache = null; }
            }
            List<string> windows = new List<string>();
            if (!double.IsNaN(lastFive)) windows.Add(ClaudeUsageCache.WindowJson("5h", "5 h", lastFive, InheritedReturn(cache, "5h", sample)));
            if (!double.IsNaN(lastWeek)) windows.Add(ClaudeUsageCache.WindowJson("semana", "Semana", lastWeek, InheritedReturn(cache, "semana", sample)));
            if (windows.Count == 0) return null;
            return "{\"versao\":1,\"fonte\":\"claude\",\"nome\":\"Claude\",\"atualizado\":\"" + ClaudeUsageCache.Iso(sample) + "\",\"via\":\"desktop\",\"janelas\":[" + string.Join(",", windows.ToArray()) + "]}";
        }

        // "volta" da janela id na leitura do cache, só se ainda for futuro em relação à amostra (senão a janela já recomeçou: null)
        private static object InheritedReturn(Dictionary<string, object> cache, string id, DateTime sample) {
            IEnumerable list = ClaudeUsageCache.Get(cache, "janelas") as IEnumerable;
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
