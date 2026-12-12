// Busca de arquivos pelo índice do Windows (Windows Search, tabela SYSTEMINDEX), só leitura: prefixo "/" na busca da aba Apps.
// - Words / BuildQuery: o texto digitado vira palavras só com letras e números (nada de aspas, curingas ou "--" chega ao SQL: o provedor não aceita parâmetros)
// - SearchAsync: abre a conexão local e roda a consulta fora da thread da interface; nunca devolve o texto buscado nem a mensagem de erro (ela pode trazer o SQL)
// - Exclude / Rank: tira o que é lixo de sistema (AppData, node_modules, .git, pastas com ponto, lixeira) e ordena (começa com o texto > começo de palavra > contém; empate pela data)
// - OpensAsReveal: executáveis e scripts nunca abrem pelo Enter, só são mostrados na pasta; Reveal abre o Explorer com o item selecionado
// Compila no Add-Type do PowerShell 5.1 (C# 5): sem "?.", sem "$\"\"" e sem "out var". Precisa de System.Data (OleDb).
using System;
using System.Collections.Generic;
using System.Data.OleDb;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;

namespace Notch2.Files {
    // Um arquivo ou pasta achado no índice
    public class Hit {
        public string Path;        // caminho completo (C:\Users\...)
        public string Name;        // nome do arquivo ou da pasta
        public string Folder;      // pasta onde está (caminho completo); vazio na raiz do disco
        public string Kind;        // folder | document | picture | music | video | code | archive | other
        public long ModifiedMs;    // data de modificação em ms de época (UTC); -1 = o índice não tem
    }

    // O que a consulta devolve ao host: o estado e, no "ok", até ResultsMax itens já limpos e ordenados
    public class Outcome {
        public string State;       // ok | empty | unavailable | error
        public Hit[] Items;
        public int Found;          // linhas que o índice devolveu (antes de tirar o lixo de sistema)
        public int Ms;
        public string ErrorType;   // só o nome do tipo da exceção (nunca a mensagem: ela pode conter o texto buscado)
    }

    public static class Search {
        public const int MaxWords = 4;
        public const int MaxWordLength = 30;
        public const int MinChars = 2;      // letras e números somados que a consulta precisa ter
        public const int RowsMax = 60;      // linhas pedidas ao índice
        public const int ResultsMax = 12;   // itens que vão para a interface
        const string ConnectionString = "Provider=Search.CollatorDSO;Extended Properties='Application=Windows';";
        static readonly DateTime Epoch = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);

        // Pastas que nunca entram no resultado (comparação sem diferenciar maiúsculas); qualquer pasta que comece com "." também fica de fora
        static readonly string[] ExcludedFolders = { "appdata", "node_modules", "$recycle.bin" };

        // Executáveis e scripts: o Enter nunca roda programa do índice, só mostra na pasta
        static readonly HashSet<string> RunnableExt = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
            ".exe", ".msi", ".lnk", ".bat", ".cmd", ".ps1", ".vbs", ".js", ".wsf", ".hta", ".reg", ".scr", ".com",
            ".vbe", ".jse", ".wsh", ".pif", ".cpl", ".jar", ".msp", ".url"
        };
        static readonly HashSet<string> CodeExt = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
            ".cs", ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".py", ".ps1", ".psm1", ".java", ".kt", ".c", ".cpp", ".h", ".hpp", ".go", ".rs",
            ".php", ".rb", ".sql", ".json", ".xml", ".yml", ".yaml", ".toml", ".html", ".htm", ".css", ".scss", ".sh", ".bat", ".cmd", ".vue", ".svelte", ".lua"
        };
        static readonly HashSet<string> ArchiveExt = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
            ".zip", ".rar", ".7z", ".tar", ".gz", ".tgz", ".bz2", ".xz", ".cab", ".iso", ".jar"
        };
        static readonly HashSet<string> PictureExt = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
            ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".webp", ".svg", ".heic", ".ico", ".tif", ".tiff"
        };
        static readonly HashSet<string> MusicExt = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
            ".mp3", ".wav", ".flac", ".ogg", ".m4a", ".aac", ".wma", ".opus"
        };
        static readonly HashSet<string> VideoExt = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
            ".mp4", ".mkv", ".avi", ".mov", ".wmv", ".webm", ".m4v"
        };
        static readonly HashSet<string> DocumentExt = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
            ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".txt", ".rtf", ".odt", ".ods", ".md", ".csv"
        };

        // ---------- texto -> consulta ----------

        // Palavras do texto: só sequências de letras e números (o resto separa), até MaxWords palavras de até MaxWordLength caracteres
        public static string[] Words(string text) {
            List<string> list = new List<string>();
            if (string.IsNullOrEmpty(text)) return list.ToArray();
            StringBuilder word = new StringBuilder();
            for (int i = 0; i <= text.Length; i++) {
                char c = i < text.Length ? text[i] : ' ';
                if (char.IsLetterOrDigit(c)) { word.Append(c); continue; }
                if (word.Length == 0) continue;
                string w = word.ToString();
                if (w.Length > MaxWordLength) w = w.Substring(0, MaxWordLength);
                list.Add(w);
                word.Length = 0;
                if (list.Count == MaxWords) break;
            }
            return list.ToArray();
        }

        // Letras e números somados das palavras (a interface e o host pedem MinChars)
        public static int CharCount(string[] words) {
            int n = 0;
            if (words == null) return 0;
            foreach (string w in words) n += w == null ? 0 : w.Length;
            return n;
        }

        // A consulta SQL do índice, ou null se as palavras não forem seguras (fora de Words, com caractere que não é letra nem número, demais ou grandes demais).
        // Cada palavra entra entre aspas e % uma única vez; nunca há outro lugar por onde o texto chegue ao SQL
        public static string BuildQuery(string[] words) {
            if (words == null || words.Length == 0 || words.Length > MaxWords) return null;
            StringBuilder sql = new StringBuilder("SELECT TOP " + RowsMax + " System.ItemUrl, System.ItemName, System.Kind, System.DateModified FROM SYSTEMINDEX WHERE SCOPE='file:'");
            foreach (string w in words) {
                if (string.IsNullOrEmpty(w) || w.Length > MaxWordLength) return null;
                foreach (char c in w) { if (!char.IsLetterOrDigit(c)) return null; }
                sql.Append(" AND System.FileName LIKE '%").Append(w).Append("%'");
            }
            sql.Append(" ORDER BY System.DateModified DESC");
            return sql.ToString();
        }

        // ---------- linha do índice -> item ----------

        // System.ItemUrl ("file:C:/Users/Ana/Meu arquivo.txt", sem codificação) vira o caminho do Windows; vazio se não for um caminho de arquivo.
        // Nunca System.ItemPathDisplay: ele vem traduzido ("C:\Usuários\...")
        public static string UrlToPath(string url) {
            if (string.IsNullOrEmpty(url) || !url.StartsWith("file:", StringComparison.OrdinalIgnoreCase)) return "";
            string rest = url.Substring(5).Replace('/', '\\');
            if (rest.StartsWith("\\\\\\")) rest = rest.Substring(3);   // file:///C:/x (três barras) = caminho local
            bool drive = rest.Length >= 3 && char.IsLetter(rest[0]) && rest[1] == ':' && rest[2] == '\\';
            bool unc = rest.Length > 2 && rest[0] == '\\' && rest[1] == '\\' && rest[2] != '\\';
            if (!drive && !unc) return "";
            if (rest.IndexOfAny(System.IO.Path.GetInvalidPathChars()) >= 0) return "";
            return rest;
        }

        // Nome e pasta na mão (Path.GetFileName/GetDirectoryName lançam erro com caractere inválido ou caminho longo, e um erro derrubaria a busca inteira)
        static string NameOf(string path) {
            if (string.IsNullOrEmpty(path)) return "";
            int cut = path.LastIndexOf('\\');
            return cut < 0 ? path : path.Substring(cut + 1);
        }

        static string FolderOf(string path) {
            if (string.IsNullOrEmpty(path)) return "";
            int cut = path.LastIndexOf('\\');
            if (cut <= 0) return "";
            string folder = path.Substring(0, cut);
            return folder.Length == 2 && folder[1] == ':' ? folder + "\\" : folder;   // "C:\x" fica em "C:\"
        }

        static string ExtensionOf(string name) {
            if (string.IsNullOrEmpty(name)) return "";
            string n = name.TrimEnd('.', ' ');   // o Windows ignora ponto e espaço no fim do nome: "a.exe." roda como "a.exe"
            int dot = n.LastIndexOf('.');
            return dot < 0 ? "" : n.Substring(dot);
        }

        // O tipo para o ícone. A extensão vale antes do System.Kind (o índice chama .zip e .7z de "folder"); sem nada que case, "other"
        public static string KindOf(object kinds, string path) {
            string ext = ExtensionOf(NameOf(path));
            if (ArchiveExt.Contains(ext)) return "archive";
            if (CodeExt.Contains(ext)) return "code";
            string first = "";
            Array arr = kinds as Array;
            if (arr != null) { foreach (object k in arr) { if (k != null) { first = k.ToString().ToLowerInvariant(); break; } } }
            else if (kinds is string) first = ((string)kinds).ToLowerInvariant();
            if (first == "folder") return "folder";
            if (first == "picture" || PictureExt.Contains(ext)) return "picture";
            if (first == "music" || MusicExt.Contains(ext)) return "music";
            if (first == "video" || VideoExt.Contains(ext)) return "video";
            if (first == "document" || DocumentExt.Contains(ext)) return "document";
            return "other";
        }

        // O índice guarda a data em UTC (conferido contra LastWriteTimeUtc); -1 quando não tem
        public static long ToMs(object value) {
            if (!(value is DateTime)) return -1;
            DateTime utc = DateTime.SpecifyKind((DateTime)value, DateTimeKind.Utc);
            return (long)(utc - Epoch).TotalMilliseconds;
        }

        // Lixo de sistema fora do resultado: AppData, node_modules, lixeira e qualquer pasta que comece com "." (.git, .config...).
        // O nome do próprio arquivo nunca exclui (".gitignore" pode ser procurado); uma pasta achada conta pelo próprio nome também
        public static bool Exclude(Hit hit) {
            if (hit == null || string.IsNullOrEmpty(hit.Path)) return true;
            string[] parts = hit.Path.Split('\\');
            int last = parts.Length - 1;
            bool folder = hit.Kind == "folder";
            for (int i = 0; i <= last; i++) {
                string p = parts[i];
                if (p.Length == 0 || (i == last && !folder)) continue;
                if (p[0] == '.') return true;
                foreach (string bad in ExcludedFolders) { if (string.Equals(p, bad, StringComparison.OrdinalIgnoreCase)) return true; }
            }
            return false;
        }

        // Minúsculas e sem acento, para comparar "relatorio" com "Relatório"
        static string Fold(string s) {
            if (string.IsNullOrEmpty(s)) return "";
            string d = s.ToLowerInvariant().Normalize(NormalizationForm.FormD);
            StringBuilder sb = new StringBuilder(d.Length);
            foreach (char c in d) { if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) sb.Append(c); }
            return sb.ToString();
        }

        // Nota de uma palavra no nome: começa com ela 3, começa uma palavra do nome 2, só contém 1
        static int WordScore(string foldedName, string foldedWord) {
            if (foldedWord.Length == 0) return 1;
            int best = 1;
            int at = foldedName.IndexOf(foldedWord, StringComparison.Ordinal);
            while (at >= 0) {
                if (at == 0) return 3;
                if (!char.IsLetterOrDigit(foldedName[at - 1])) best = 2;
                at = foldedName.IndexOf(foldedWord, at + 1, StringComparison.Ordinal);
            }
            return best;
        }

        public static int Score(string name, string[] words) {
            string n = Fold(name);
            int total = 0;
            if (words != null) { foreach (string w in words) total += WordScore(n, Fold(w)); }
            return total;
        }

        class Scored { public Hit Hit; public int Score; public int Index; }

        // Maior nota primeiro; empate pela data (mais nova antes) e, por último, pela ordem em que o índice devolveu. Devolve no máximo `max` itens
        public static Hit[] Rank(IList<Hit> hits, string[] words, int max) {
            List<Scored> list = new List<Scored>();
            if (hits != null) { for (int i = 0; i < hits.Count; i++) list.Add(new Scored { Hit = hits[i], Score = Score(hits[i].Name, words), Index = i }); }
            list.Sort(delegate (Scored a, Scored b) {
                int c = b.Score.CompareTo(a.Score);
                if (c != 0) return c;
                c = b.Hit.ModifiedMs.CompareTo(a.Hit.ModifiedMs);
                return c != 0 ? c : a.Index.CompareTo(b.Index);
            });
            int n = Math.Min(max, list.Count);
            Hit[] result = new Hit[n];
            for (int i = 0; i < n; i++) result[i] = list[i].Hit;
            return result;
        }

        // A pasta para mostrar na tela: a pasta do usuário vira "~" (C:\Users\Ana\Downloads -> ~\Downloads)
        public static string ShortFolder(string folder, string home) {
            if (string.IsNullOrEmpty(folder) || string.IsNullOrEmpty(home)) return folder ?? "";
            string h = home.TrimEnd('\\');
            if (string.Equals(folder, h, StringComparison.OrdinalIgnoreCase)) return "~";
            if (folder.Length > h.Length && folder[h.Length] == '\\' && folder.StartsWith(h, StringComparison.OrdinalIgnoreCase)) return "~" + folder.Substring(h.Length);
            return folder;
        }

        // Programa ou script: o Enter só mostra na pasta (nunca roda o que veio do índice)
        public static bool OpensAsReveal(string path) {
            return RunnableExt.Contains(ExtensionOf(NameOf(path)));
        }

        // ---------- consulta ----------

        // Abre a conexão uma vez (o provedor carrega na 1ª vez: ~1,7 s; as próximas consultas levam 80 a 300 ms). Sem erro: se o serviço estiver parado, a busca de verdade avisa
        public static Task WarmAsync() {
            return Task.Run(delegate () {
                try { using (OleDbConnection cn = new OleDbConnection(ConnectionString)) { cn.Open(); } }
                catch (Exception) { }
            });
        }

        public static Task<Outcome> SearchAsync(string[] words) {
            return Task.Run(delegate () { return Run(words); });
        }

        static Outcome Run(string[] words) {
            Stopwatch sw = Stopwatch.StartNew();
            Outcome outcome = new Outcome { State = "empty", Items = new Hit[0], Found = 0, Ms = 0, ErrorType = null };
            string sql = BuildQuery(words);
            if (sql == null || CharCount(words) < MinChars) return outcome;
            try {
                List<Hit> rows = new List<Hit>();
                using (OleDbConnection cn = new OleDbConnection(ConnectionString)) {
                    try { cn.Open(); }
                    catch (Exception e) { outcome.State = "unavailable"; outcome.ErrorType = e.GetType().Name; outcome.Ms = (int)sw.ElapsedMilliseconds; return outcome; }
                    using (OleDbCommand cmd = cn.CreateCommand()) {
                        cmd.CommandText = sql;
                        using (OleDbDataReader r = cmd.ExecuteReader()) {
                            while (rows.Count < RowsMax && r.Read()) {
                                string path = r.IsDBNull(0) ? "" : UrlToPath(Convert.ToString(r.GetValue(0)));
                                if (path.Length == 0) continue;
                                Hit hit = new Hit();
                                hit.Path = path;
                                hit.Name = NameOf(path);
                                if (string.IsNullOrEmpty(hit.Name)) hit.Name = path;   // raiz do disco
                                hit.Folder = FolderOf(path);
                                hit.Kind = KindOf(r.IsDBNull(2) ? null : r.GetValue(2), path);
                                hit.ModifiedMs = r.IsDBNull(3) ? -1 : ToMs(r.GetValue(3));
                                rows.Add(hit);
                            }
                        }
                    }
                }
                outcome.Found = rows.Count;
                List<Hit> kept = new List<Hit>();
                foreach (Hit h in rows) { if (!Exclude(h)) kept.Add(h); }
                outcome.Items = Rank(kept, words, ResultsMax);
                outcome.State = outcome.Items.Length > 0 ? "ok" : "empty";
            } catch (Exception e) {
                outcome.State = "error";
                outcome.ErrorType = e.GetType().Name;
                outcome.Items = new Hit[0];
            }
            outcome.Ms = (int)sw.ElapsedMilliseconds;
            return outcome;
        }

        // ---------- mostrar na pasta ----------

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern IntPtr ILCreateFromPathW(string path);
        [DllImport("shell32.dll")] static extern void ILFree(IntPtr pidl);
        [DllImport("shell32.dll")] static extern int SHOpenFolderAndSelectItems(IntPtr pidlFolder, uint cidl, IntPtr[] apidl, uint flags);

        // Abre o Explorer na pasta do item, com ele selecionado (com cidl = 0, o primeiro parâmetro é o próprio item)
        public static bool Reveal(string path) {
            IntPtr pidl = IntPtr.Zero;
            try {
                pidl = ILCreateFromPathW(path);
                if (pidl == IntPtr.Zero) return false;
                return SHOpenFolderAndSelectItems(pidl, 0, null, 0) == 0;
            } catch (Exception) {
                return false;
            } finally {
                if (pidl != IntPtr.Zero) ILFree(pidl);
            }
        }
    }
}
