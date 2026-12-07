// Uso do limite da IA lido do cache que o próprio Claude Code guarda em ~/.claude.json (chave cachedUsageUtilization)
// Qualquer Claude Code (app Desktop, painel do VS Code, terminal) grava o cache ao consultar o uso, no máximo 1 vez por minuto.
// Só leitura: abre o arquivo compartilhando leitura, gravação e exclusão, para nunca atrapalhar o Claude Code (que grava e renomeia).
// O arquivo tem centenas de KB e chaves que só diferem na caixa (c:/x e C:/x): por isso não usa um parser de JSON no arquivo todo,
// só varre o texto (respeitando strings e escapes) e extrai os dois objetos que interessam: cachedUsageUtilization e oauthAccount.
// Saída no formato de uso\<fonte>.json do notch, com "via":"cache".
using System;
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

        private static JavaScriptSerializer NewSerializer() {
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

        private static string WindowJson(string id, string label, double value, object resetsAt) {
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

        private static DateTime FromEpochMs(long ms) {
            return new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddMilliseconds(ms);
        }

        private static string Iso(DateTime utc) { return utc.ToUniversalTime().ToString(IsoFormat, CultureInfo.InvariantCulture); }

        private static object Get(Dictionary<string, object> d, string key) {
            object v;
            return d != null && d.TryGetValue(key, out v) ? v : null;
        }

        private static string AsString(object v) { return v as string; }

        private static bool AsNumber(object v, out double n) {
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

        private static DateTime Updated(string json) {
            try {
                Dictionary<string, object> d = NewSerializer().DeserializeObject(json) as Dictionary<string, object>;
                string s = AsString(Get(d, "atualizado"));
                DateTimeOffset dto;
                if (s != null && DateTimeOffset.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out dto)) return dto.UtcDateTime;
            } catch (Exception) { }
            return DateTime.MinValue;
        }
    }
}
