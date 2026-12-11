using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

namespace Notch2.Notifications {
    /// <summary>
    /// Contagem de notificações pendentes por app, lida do banco da Central de Notificações do Windows (wpndatabase.db).
    /// - Só leitura: a conexão abre com SQLITE_OPEN_READONLY, consulta e fecha. Nunca fica aberta e nunca escreve.
    /// - Só números: a consulta pede o id do app e COUNT(*). Nunca lê o conteúdo da notificação (Payload), a Tag nem o Group;
    ///   Query recusa qualquer SQL que cite essas colunas.
    /// - Usa o winsqlite3.dll do Windows (System32, assinado pela Microsoft): nada novo no disco, sem COM.
    /// </summary>
    public static class Db {
        const string DLL = "winsqlite3.dll";
        const int READONLY = 1;        // SQLITE_OPEN_READONLY
        const int ROW = 100, DONE = 101;
        const int BUSY_MS = 50;        // espera máxima por trava do Windows antes de desistir desta leitura

        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_open_v2(byte[] filename, out IntPtr db, int flags, IntPtr vfs);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_busy_timeout(IntPtr db, int ms);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_prepare_v2(IntPtr db, byte[] sql, int n, out IntPtr stmt, IntPtr tail);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_step(IntPtr stmt);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_column_count(IntPtr stmt);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern IntPtr sqlite3_column_text(IntPtr stmt, int i);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_finalize(IntPtr stmt);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern int sqlite3_close_v2(IntPtr db);
        [DllImport(DLL, CallingConvention = CallingConvention.Cdecl)] static extern IntPtr sqlite3_errmsg(IntPtr db);

        /// <summary>A única consulta que o notch faz: toasts pendentes por app (id do app = AUMID ou id que o app escolheu)</summary>
        public const string CountSql = "SELECT h.PrimaryId, COUNT(*) FROM Notification n JOIN NotificationHandler h ON h.RecordId = n.HandlerId WHERE n.Type = 'toast' GROUP BY h.PrimaryId";

        /// <summary>Id e app de cada toast pendente (só números e o id do app; o texto da notificação fica de fora): a contagem menos as ocultas do notch</summary>
        public const string PendingSql = "SELECT n.Id, h.PrimaryId FROM Notification n JOIN NotificationHandler h ON h.RecordId = n.HandlerId WHERE n.Type = 'toast'";

        /// <summary>Pasta e arquivo do banco do usuário atual</summary>
        public static string DefaultPath() {
            string local = Environment.GetEnvironmentVariable("LOCALAPPDATA");
            if (string.IsNullOrEmpty(local)) return "";
            return Path.Combine(local, @"Microsoft\Windows\Notifications\wpndatabase.db");
        }

        static string Utf8(IntPtr p) {
            if (p == IntPtr.Zero) return "";
            int n = 0;
            while (Marshal.ReadByte(p, n) != 0) n++;
            byte[] b = new byte[n];
            Marshal.Copy(p, b, 0, n);
            return Encoding.UTF8.GetString(b);
        }
        static byte[] Z(string s) { return Encoding.UTF8.GetBytes(s + "\0"); }

        /// <summary>Abre o banco só para leitura (o arquivo precisa existir: nunca cria nada)</summary>
        public static IntPtr Open(string path) {
            IntPtr db;
            int rc = sqlite3_open_v2(Z(path), out db, READONLY, IntPtr.Zero);
            if (rc != 0) {
                string msg = db == IntPtr.Zero ? "sem handle" : Utf8(sqlite3_errmsg(db));
                if (db != IntPtr.Zero) sqlite3_close_v2(db);
                throw new InvalidOperationException("abrir rc=" + rc + " " + msg);
            }
            sqlite3_busy_timeout(db, BUSY_MS);
            return db;
        }

        public static void Close(IntPtr db) { if (db != IntPtr.Zero) sqlite3_close_v2(db); }

        // Colunas e palavras que o notch nunca consulta: o conteúdo da notificação, a Tag e o Group (GROUP BY de agrupar não conta)
        static readonly Regex Banned = new Regex(@"\b(payload|tag)\b|\bgroup\b(?!\s+by\b)", RegexOptions.IgnoreCase);

        /// <summary>O SQL cita uma coluna proibida (Payload, Tag ou Group)?</summary>
        public static bool IsForbidden(string sql) { return string.IsNullOrEmpty(sql) || Banned.IsMatch(sql); }

        /// <summary>Roda um SELECT/PRAGMA e devolve as linhas como texto (sem o cabeçalho), no máximo maxRows</summary>
        public static List<string[]> Query(IntPtr db, string sql, int maxRows) {
            if (IsForbidden(sql)) throw new ArgumentException("consulta recusada");
            IntPtr stmt;
            int rc = sqlite3_prepare_v2(db, Z(sql), -1, out stmt, IntPtr.Zero);
            if (rc != 0) throw new InvalidOperationException("preparar rc=" + rc + " " + Utf8(sqlite3_errmsg(db)));
            List<string[]> rows = new List<string[]>();
            try {
                int cols = sqlite3_column_count(stmt);
                while (rows.Count < maxRows) {
                    rc = sqlite3_step(stmt);
                    if (rc == DONE) break;
                    if (rc != ROW) throw new InvalidOperationException("ler rc=" + rc + " " + Utf8(sqlite3_errmsg(db)));
                    string[] r = new string[cols];
                    for (int i = 0; i < cols; i++) r[i] = Utf8(sqlite3_column_text(stmt, i));
                    rows.Add(r);
                }
            } finally { sqlite3_finalize(stmt); }
            return rows;
        }

        // Falta alguma destas colunas na tabela? Devolve o motivo ou null
        static string Missing(IntPtr db, string table, params string[] columns) {
            List<string[]> info = Query(db, "PRAGMA table_info(" + table + ")", 200);
            if (info.Count == 0) return "esquema mudou: tabela " + table + " não existe";
            foreach (string col in columns) {
                bool found = false;
                foreach (string[] r in info) { if (r.Length > 1 && string.Equals(r[1], col, StringComparison.OrdinalIgnoreCase)) { found = true; break; } }
                if (!found) return "esquema mudou: " + table + " sem a coluna " + col;
            }
            return null;
        }

        /// <summary>Confere se as tabelas e colunas da consulta existem. Devolve "" se está tudo certo, senão o motivo (sem nomes de app)</summary>
        public static string CheckSchema(string path) {
            if (string.IsNullOrEmpty(path) || !File.Exists(path)) return "banco de notificações não encontrado";
            IntPtr db = IntPtr.Zero;
            try {
                db = Open(path);
                string problem = Missing(db, "Notification", "HandlerId", "Type");
                if (problem == null) problem = Missing(db, "NotificationHandler", "RecordId", "PrimaryId");
                return problem ?? "";
            } catch (Exception e) {
                return "não abriu o banco (" + e.Message + ")";
            } finally { Close(db); }
        }

        /// <summary>Toasts pendentes por app: pares { id do app, quantidade } (só apps com ao menos um toast). Abre, lê e fecha</summary>
        public static string[][] CountByApp(string path) {
            IntPtr db = Open(path);
            try { return Query(db, CountSql, 500).ToArray(); }
            finally { Close(db); }
        }

        /// <summary>Todos os toasts pendentes: pares { Notification.Id, id do app } (no máximo 5000). Abre, lê e fecha</summary>
        public static string[][] PendingIds(string path) {
            IntPtr db = Open(path);
            try { return Query(db, PendingSql, 5000).ToArray(); }
            finally { Close(db); }
        }
    }
}
