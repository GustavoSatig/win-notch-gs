using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml;

namespace Notch2.Notifications {
    /// <summary>Uma notificação (toast) pendente com título e texto. Só vive na memória do host e na tela do notch</summary>
    public sealed class FeedItem {
        public long Id;        // Notification.Id
        public string App;     // id do app no banco (AUMID ou o id que o app escolheu)
        public string Title;   // "" quando o payload não tem texto ou não deu para ler
        public string Body;
        public long AtMs;      // hora de chegada em ms desde 1970; 0 = o banco não tem hora plausível
    }

    public sealed class FeedResult {
        public FeedItem[] Items;
        public bool Truncated;   // havia mais toasts do que o limite pedido
    }

    /// <summary>
    /// Lista das notificações pendentes da Central do Windows com título e texto (a seção "Windows" dos Avisos).
    /// - Só leitura: a conexão abre com SQLITE_OPEN_READONLY, consulta e fecha. Nunca escreve no wpndatabase.db.
    /// - Lê o Payload (XML do toast) só aqui, em bytes; o notifications.cs continua sem Payload. O texto só vai para a tela:
    ///   nenhuma mensagem de erro daqui carrega título nem texto, e quem chama não grava nada disso em log, arquivo ou rede.
    /// - XML sem DTD e sem resolver externo (XXE), no máximo 32 KB por payload.
    /// - Usa o winsqlite3.dll do Windows (System32, assinado pela Microsoft), P/Invoke próprio.
    /// </summary>
    public static class Feed {
        const string DLL = "winsqlite3.dll";
        const int READONLY = 1;          // SQLITE_OPEN_READONLY
        const int ROW = 100, DONE = 101;
        const int BUSY_MS = 50;          // espera máxima por trava do Windows antes de desistir desta leitura
        const int MAX_PAYLOAD = 32768;   // payload maior que isto não é lido
        const int MAX_TITLE = 120, MAX_BODY = 500, MAX_TEXTS = 4;
        const int MAX_ROWS = 500;

        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_open_v2(byte[] filename, out IntPtr db, int flags, IntPtr vfs);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_busy_timeout(IntPtr db, int ms);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_prepare_v2(IntPtr db, byte[] sql, int n, out IntPtr stmt, IntPtr tail);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_step(IntPtr stmt);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern IntPtr sqlite3_column_text(IntPtr stmt, int i);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern long sqlite3_column_int64(IntPtr stmt, int i);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern IntPtr sqlite3_column_blob(IntPtr stmt, int i);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_column_bytes(IntPtr stmt, int i);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_finalize(IntPtr stmt);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_close_v2(IntPtr db);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern IntPtr sqlite3_errmsg(IntPtr db);

        /// <summary>A única consulta com Payload: toasts pendentes, do mais novo ao mais velho (o limite entra como número no fim)</summary>
        const string ReadSql = "SELECT n.Id, h.PrimaryId, n.ArrivalTime, n.Payload FROM Notification n JOIN NotificationHandler h ON h.RecordId = n.HandlerId WHERE n.Type = 'toast' ORDER BY n.Id DESC LIMIT ";

        // Marcadores que o Windows não preencheu: "{0}", "{name}"
        static readonly Regex Placeholder = new Regex(@"^\{\w+\}$");

        static string Utf8(IntPtr p) {
            if (p == IntPtr.Zero) return "";
            int n = 0;
            while (Marshal.ReadByte(p, n) != 0) n++;
            byte[] b = new byte[n];
            Marshal.Copy(p, b, 0, n);
            return Encoding.UTF8.GetString(b);
        }
        static byte[] Z(string s) { return Encoding.UTF8.GetBytes(s + "\0"); }

        static IntPtr Open(string path) {
            IntPtr db;
            int rc = sqlite3_open_v2(Z(path), out db, READONLY, IntPtr.Zero);
            if (rc != 0) {
                if (db != IntPtr.Zero) sqlite3_close_v2(db);
                throw new InvalidOperationException("abrir rc=" + rc);
            }
            sqlite3_busy_timeout(db, BUSY_MS);
            return db;
        }

        static void Close(IntPtr db) { if (db != IntPtr.Zero) sqlite3_close_v2(db); }

        // ---------- Esquema ----------

        /// <summary>A tabela Notification tem as colunas que a lista usa (Id, HandlerId, Type, ArrivalTime, Payload)? Devolve "" se sim, senão o motivo (sem texto de notificação)</summary>
        public static string CheckSchema(string path) {
            if (string.IsNullOrEmpty(path) || !File.Exists(path)) return "banco de notificações não encontrado";
            IntPtr db = IntPtr.Zero;
            IntPtr stmt = IntPtr.Zero;
            try {
                db = Open(path);
                int rc = sqlite3_prepare_v2(db, Z("PRAGMA table_info(Notification)"), -1, out stmt, IntPtr.Zero);
                if (rc != 0) return "esquema: não leu as colunas";
                List<string> cols = new List<string>();
                int guard = 0;
                while (guard++ < 200) {
                    rc = sqlite3_step(stmt);
                    if (rc != ROW) break;
                    cols.Add(Utf8(sqlite3_column_text(stmt, 1)));
                }
                if (cols.Count == 0) return "esquema: tabela Notification não existe";
                foreach (string need in new string[] { "Id", "HandlerId", "Type", "ArrivalTime", "Payload" }) {
                    bool found = false;
                    foreach (string c in cols) { if (string.Equals(c, need, StringComparison.OrdinalIgnoreCase)) { found = true; break; } }
                    if (!found) return "esquema: Notification sem a coluna " + need;
                }
                return "";
            } catch (Exception) {
                return "esquema: não abriu o banco";
            } finally {
                if (stmt != IntPtr.Zero) sqlite3_finalize(stmt);
                Close(db);
            }
        }

        // ---------- Leitura ----------

        /// <summary>FILETIME do Windows (100 ns desde 1601) → ms desde 1970; 0 quando o valor não é plausível (entre 1981 e 2049)</summary>
        public static long FileTimeToMs(long ft) {
            if (ft < 120000000000000000L || ft > 250000000000000000L) return 0;
            return (ft - 116444736000000000L) / 10000L;
        }

        /// <summary>Os toasts pendentes mais novos (até max, no máximo 500) com título e texto. Abre, lê e fecha. Falha de leitura lança sem texto de notificação</summary>
        public static FeedResult Read(string path, int max) {
            if (max < 1) max = 1;
            if (max > MAX_ROWS) max = MAX_ROWS;
            IntPtr db = Open(path);
            IntPtr stmt = IntPtr.Zero;
            try {
                int rc = sqlite3_prepare_v2(db, Z(ReadSql + (max + 1).ToString()), -1, out stmt, IntPtr.Zero);
                if (rc != 0) throw new InvalidOperationException("preparar rc=" + rc);
                List<FeedItem> items = new List<FeedItem>();
                bool truncated = false;
                while (true) {
                    rc = sqlite3_step(stmt);
                    if (rc == DONE) break;
                    if (rc != ROW) throw new InvalidOperationException("ler rc=" + rc);
                    if (items.Count >= max) { truncated = true; break; }
                    FeedItem it = new FeedItem();
                    it.Id = sqlite3_column_int64(stmt, 0);
                    it.App = Utf8(sqlite3_column_text(stmt, 1));
                    it.AtMs = FileTimeToMs(sqlite3_column_int64(stmt, 2));
                    byte[] blob = null;
                    IntPtr p = sqlite3_column_blob(stmt, 3);
                    int n = sqlite3_column_bytes(stmt, 3);   // sempre depois do column_blob
                    if (p != IntPtr.Zero && n > 0 && n <= MAX_PAYLOAD) {
                        blob = new byte[n];
                        Marshal.Copy(p, blob, 0, n);
                    }
                    string[] tb = Parse(blob);
                    it.Title = tb[0];
                    it.Body = tb[1];
                    items.Add(it);
                }
                FeedResult res = new FeedResult();
                res.Items = items.ToArray();
                res.Truncated = truncated;
                return res;
            } finally {
                if (stmt != IntPtr.Zero) sqlite3_finalize(stmt);
                Close(db);
            }
        }

        // ---------- Payload (XML do toast) ----------

        // BOM UTF-8, UTF-16 (BOM ou zeros alternados, texto latino) ou UTF-8; byte inválido vira U+FFFD, sem exceção
        static string Decode(byte[] b) {
            if (b.Length >= 3 && b[0] == 0xEF && b[1] == 0xBB && b[2] == 0xBF) return Encoding.UTF8.GetString(b, 3, b.Length - 3);
            if (b.Length >= 2 && b[0] == 0xFF && b[1] == 0xFE) return Encoding.Unicode.GetString(b, 2, b.Length - 2);
            if (b.Length >= 2 && b[0] == 0xFE && b[1] == 0xFF) return Encoding.BigEndianUnicode.GetString(b, 2, b.Length - 2);
            if (b.Length >= 4 && b[0] != 0 && b[1] == 0 && b[2] != 0 && b[3] == 0) return Encoding.Unicode.GetString(b);
            if (b.Length >= 4 && b[0] == 0 && b[1] != 0 && b[2] == 0 && b[3] != 0) return Encoding.BigEndianUnicode.GetString(b);
            return new UTF8Encoding(false, false).GetString(b);
        }

        // Sem caractere de controle (tab e quebra de linha viram espaço) e sem as quebras Unicode de linha e parágrafo
        static string Clean(string s) {
            if (s == null) return "";
            StringBuilder sb = new StringBuilder(s.Length);
            foreach (char c in s) {
                if (c == '\r' || c == '\n' || c == '\t' || (int)c == 0x2028 || (int)c == 0x2029) sb.Append(' ');
                else if (!char.IsControl(c)) sb.Append(c);
            }
            return sb.ToString().Trim();
        }

        static string Cut(string s, int max) {
            if (s.Length <= max) return s;
            int n = max;
            if (char.IsHighSurrogate(s[n - 1])) n--;   // não parte um par substituto no meio
            return s.Substring(0, n);
        }

        /// <summary>
        /// Título e texto do XML do toast: { título, texto }. Binding ToastGeneric (senão o primeiro); todos os &lt;text&gt; descendentes na ordem,
        /// sem os de atribuição, vazios e marcadores "{x}"; o primeiro é o título e o resto (até 4 no total) vira o texto, um por linha.
        /// Qualquer problema (nulo, grande demais, XML malformado, DTD) devolve { "", "" }, sem mensagem.
        /// </summary>
        public static string[] Parse(byte[] payload) {
            string[] empty = new string[] { "", "" };
            try {
                if (payload == null || payload.Length == 0 || payload.Length > MAX_PAYLOAD) return empty;
                string xml = Decode(payload).TrimEnd('\0').TrimStart('﻿');
                XmlReaderSettings st = new XmlReaderSettings();
                st.DtdProcessing = DtdProcessing.Prohibit;   // DOCTYPE recusado: sem entidades nem leitura de arquivo (XXE)
                st.XmlResolver = null;
                st.MaxCharactersInDocument = 65536;
                st.IgnoreComments = true;
                st.IgnoreProcessingInstructions = true;
                XmlDocument doc = new XmlDocument();
                doc.XmlResolver = null;
                using (StringReader sr = new StringReader(xml))
                using (XmlReader r = XmlReader.Create(sr, st)) { doc.Load(r); }

                XmlNode binding = null;
                foreach (XmlNode n in doc.SelectNodes("//binding")) {
                    if (binding == null) binding = n;
                    XmlAttribute t = n.Attributes == null ? null : n.Attributes["template"];
                    if (t != null && string.Equals(t.Value, "ToastGeneric", StringComparison.OrdinalIgnoreCase)) { binding = n; break; }
                }
                if (binding == null) return empty;

                List<string> texts = new List<string>();
                foreach (XmlNode n in binding.SelectNodes(".//text")) {
                    XmlAttribute pl = n.Attributes == null ? null : n.Attributes["placement"];
                    if (pl != null && string.Equals(pl.Value, "attribution", StringComparison.OrdinalIgnoreCase)) continue;
                    string s = Clean(n.InnerText);
                    if (s.Length == 0 || Placeholder.IsMatch(s)) continue;
                    texts.Add(s);
                    if (texts.Count >= MAX_TEXTS) break;
                }
                if (texts.Count == 0) return empty;
                string title = Cut(texts[0], MAX_TITLE);
                string body = "";
                if (texts.Count > 1) body = Cut(string.Join("\n", texts.GetRange(1, texts.Count - 1).ToArray()), MAX_BODY);
                return new string[] { title, body };
            } catch (Exception) {
                return empty;
            }
        }
    }
}
