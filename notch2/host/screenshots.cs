// Vigia da pasta de prints: avisa o host de cada print novo (png/jpg), ja confirmado e com uma miniatura pequena.
// Autossuficiente: nao usa os tipos dos outros .cs. Compila no Add-Type do PowerShell 5.1 (C# 5: sem ?., $"" nem out var).
// Privacidade: nada daqui escreve em log; o nome e o caminho so voltam ao host (screenshots.ps1), nunca vao para a interface.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Threading;

namespace Notch2.Screenshots {
    /// <summary>Um print confirmado: arquivo fechado, imagem valida, recente. Thumb = data:image/jpeg;base64,...</summary>
    public class Shot {
        public string Path;
        public long AtMs;
        public int W;
        public int H;
        public long Bytes;
        public string Thumb;
    }

    public static class Folder {
        [DllImport("shell32.dll")]
        static extern int SHGetKnownFolderPath(ref Guid id, uint flags, IntPtr token, out IntPtr path);

        // Pasta "Screenshots" (Imagens\Screenshots): a mesma que a Ferramenta de Captura usa
        static Guid screenshotsId = new Guid("B7BEDE81-DF94-4682-A7D8-57A52620B86F");
        const uint KF_FLAG_DONT_VERIFY = 0x4000;   // devolve o caminho mesmo se a pasta ainda nao existe (nunca a cria)

        /// <summary>A pasta dos prints, ou null (sem caminho, ou caminho de rede). Nao cria nada.</summary>
        public static string Path() {
            IntPtr ptr = IntPtr.Zero;
            try {
                Guid id = screenshotsId;
                if (SHGetKnownFolderPath(ref id, KF_FLAG_DONT_VERIFY, IntPtr.Zero, out ptr) != 0 || ptr == IntPtr.Zero) return null;
                string path = Marshal.PtrToStringUni(ptr);
                if (string.IsNullOrEmpty(path) || path.StartsWith(@"\\")) return null;
                string root = System.IO.Path.GetPathRoot(path);
                if (string.IsNullOrEmpty(root)) return null;
                if (new DriveInfo(root).DriveType == DriveType.Network) return null;
                return path;
            } catch (Exception) {
                return null;
            } finally {
                if (ptr != IntPtr.Zero) Marshal.FreeCoTaskMem(ptr);
            }
        }
    }

    public class Watch : IDisposable {
        const int TRIES = 20;            // tentativas de confirmar o arquivo
        const int TRY_WAIT_MS = 150;     // espera entre as tentativas
        const long MAX_BYTES = 50L * 1024 * 1024;
        const double MAX_AGE_S = 30;     // criacao e ultima gravacao: mais velho que isso e copia, lote ou print de antes
        const int REPEAT_S = 10;         // o mesmo caminho nao repete neste prazo
        const int FILE_ATTRIBUTE_OFFLINE = 0x1000;
        const int FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS = 0x400000;   // so na nuvem: print sincronizado de outro PC
        const int THUMB_W = 192;
        const int THUMB_H = 120;
        static readonly DateTime Epoch = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);

        readonly string folder;
        readonly Dispatcher dispatcher;
        readonly Action<Shot> onShot;
        readonly Action<string> onGone;
        readonly Action onLost;
        readonly object gate = new object();
        readonly Dictionary<string, DateTime> seen = new Dictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
        FileSystemWatcher watcher;
        FileSystemWatcher parentWatcher;
        string pending;      // a unica vaga: o print mais novo que espera confirmacao
        bool working;
        volatile bool disposed;

        /// <summary>De pe: vigiando a propria pasta. Falso = esperando a pasta nascer (vigia da pasta-mae).</summary>
        public bool Watching { get; private set; }

        /// <summary>
        /// onShot: print confirmado; onGone: caminho de um print que sumiu (apagado ou renomeado); onLost: a pasta apareceu, sumiu ou o vigia
        /// perdeu eventos (o host refaz o vigia). Os tres rodam na thread do dispatcher.
        /// </summary>
        public Watch(string folder, Dispatcher dispatcher, Action<Shot> onShot, Action<string> onGone, Action onLost) {
            this.folder = folder;
            this.dispatcher = dispatcher;
            this.onShot = onShot;
            this.onGone = onGone;
            this.onLost = onLost;
            if (Directory.Exists(folder)) {
                watcher = new FileSystemWatcher(folder);
                watcher.IncludeSubdirectories = false;
                watcher.NotifyFilter = NotifyFilters.FileName;
                watcher.Created += OnCreated;
                watcher.Renamed += OnRenamed;
                watcher.Deleted += OnDeleted;
                watcher.Error += OnError;
                watcher.EnableRaisingEvents = true;
                Watching = true;
            } else {
                string parent = System.IO.Path.GetDirectoryName(folder.TrimEnd('\\'));
                if (string.IsNullOrEmpty(parent) || !Directory.Exists(parent)) throw new DirectoryNotFoundException();
                parentWatcher = new FileSystemWatcher(parent);
                parentWatcher.IncludeSubdirectories = false;
                parentWatcher.NotifyFilter = NotifyFilters.DirectoryName;
                parentWatcher.Created += OnParentChanged;
                parentWatcher.Renamed += OnParentChanged;
                parentWatcher.Error += OnError;
                parentWatcher.EnableRaisingEvents = true;
            }
        }

        static bool IsImage(string path) {
            string ext = System.IO.Path.GetExtension(path);
            return string.Equals(ext, ".png", StringComparison.OrdinalIgnoreCase)
                || string.Equals(ext, ".jpg", StringComparison.OrdinalIgnoreCase)
                || string.Equals(ext, ".jpeg", StringComparison.OrdinalIgnoreCase);
        }

        void Post(Action action) {
            if (disposed) return;
            try { dispatcher.BeginInvoke(action); } catch (Exception) { }
        }

        void OnParentChanged(object sender, FileSystemEventArgs e) {
            string leaf = System.IO.Path.GetFileName(folder.TrimEnd('\\'));
            if (!string.Equals(e.Name, leaf, StringComparison.OrdinalIgnoreCase)) return;
            Post(onLost);
        }

        void OnError(object sender, ErrorEventArgs e) { Post(onLost); }

        void OnDeleted(object sender, FileSystemEventArgs e) {
            if (!IsImage(e.FullPath)) return;
            string path = e.FullPath;
            Post(delegate { onGone(path); });
        }

        void OnRenamed(object sender, RenamedEventArgs e) {
            if (IsImage(e.OldFullPath)) {
                string old = e.OldFullPath;
                Post(delegate { onGone(old); });
            }
            Consider(e.FullPath);
        }

        void OnCreated(object sender, FileSystemEventArgs e) { Consider(e.FullPath); }

        // Filtro barato (so a extensao e o prazo de 10 s); a confirmacao pesada roda fora da thread da janela
        void Consider(string path) {
            if (disposed || !IsImage(path)) return;
            DateTime now = DateTime.UtcNow;
            lock (gate) {
                DateTime last;
                if (seen.TryGetValue(path, out last) && (now - last).TotalSeconds < REPEAT_S) return;
                if (seen.Count > 64) {
                    List<string> old = new List<string>();
                    foreach (KeyValuePair<string, DateTime> pair in seen) if ((now - pair.Value).TotalSeconds >= REPEAT_S) old.Add(pair.Key);
                    foreach (string key in old) seen.Remove(key);
                }
                seen[path] = now;
                pending = path;   // o mais novo vence
                if (working) return;
                working = true;
            }
            Thread worker = new Thread(Work);
            worker.IsBackground = true;
            worker.Start();
        }

        void Work() {
            while (!disposed) {
                string path;
                lock (gate) {
                    path = pending;
                    pending = null;
                    if (path == null) { working = false; return; }
                }
                Shot shot = null;
                try { shot = Confirm(path, delegate { return disposed || pending != null; }); } catch (Exception) { shot = null; }
                if (shot == null) continue;
                bool newer;
                lock (gate) { newer = pending != null; }
                if (newer || disposed) continue;   // chegou outro depois: so o mais novo aparece
                Shot result = shot;
                Post(delegate { onShot(result); });
            }
            lock (gate) { working = false; }
        }

        /// <summary>Confirma o print e faz a miniatura. Null = desistiu (sumiu, antigo, so na nuvem, grande demais, imagem que nao abre).</summary>
        public static Shot Confirm(string path) { return Confirm(path, null); }

        static Shot Confirm(string path, Func<bool> cancelled) {
            for (int attempt = 0; attempt < TRIES; attempt++) {
                // Espera antes de cada tentativa, tambem da primeira: o Windows grava a data de um arquivo copiado so no fim da copia
                Thread.Sleep(TRY_WAIT_MS);
                if (cancelled != null && cancelled()) return null;
                try {
                    FileInfo info = new FileInfo(path);
                    if (!info.Exists) return null;
                    int attrs = (int)info.Attributes;
                    if ((attrs & (FILE_ATTRIBUTE_OFFLINE | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS)) != 0) return null;
                    DateTime now = DateTime.UtcNow;
                    if ((now - info.CreationTimeUtc).TotalSeconds > MAX_AGE_S || (now - info.LastWriteTimeUtc).TotalSeconds > MAX_AGE_S) return null;
                    byte[] data;
                    using (FileStream stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete)) {
                        long length = stream.Length;
                        if (length <= 0) continue;
                        if (length > MAX_BYTES) return null;
                        data = new byte[(int)length];
                        int done = 0;
                        while (done < data.Length) {
                            int read = stream.Read(data, done, data.Length - done);
                            if (read <= 0) break;
                            done += read;
                        }
                        if (done != data.Length) continue;
                    }
                    Shot shot = Thumbnail(data);
                    if (shot == null) continue;
                    shot.Path = path;
                    shot.Bytes = data.Length;
                    shot.AtMs = (long)(DateTime.UtcNow - Epoch).TotalMilliseconds;
                    return shot;
                } catch (FileNotFoundException) {
                    return null;
                } catch (DirectoryNotFoundException) {
                    return null;
                } catch (Exception) {
                    // arquivo ainda aberto por quem grava (IOException), sem permissao agora ou imagem pela metade: tenta de novo
                }
            }
            return null;
        }

        // PNG termina em IEND e JPEG em FFD9: o GDI+ desenha sem reclamar uma imagem cortada no meio (arquivo ainda sendo gravado)
        static bool IsComplete(byte[] data) {
            int n = data.Length;
            int from = Math.Max(0, n - 64);
            if (n > 8 && data[0] == 0x89 && data[1] == 0x50 && data[2] == 0x4E && data[3] == 0x47) {
                for (int i = from; i + 3 < n; i++) {
                    if (data[i] == 0x49 && data[i + 1] == 0x45 && data[i + 2] == 0x4E && data[i + 3] == 0x44) return true;
                }
                return false;
            }
            if (n > 4 && data[0] == 0xFF && data[1] == 0xD8) {
                for (int i = from; i + 1 < n; i++) {
                    if (data[i] == 0xFF && data[i + 1] == 0xD9) return true;
                }
                return false;
            }
            return true;
        }

        // Miniatura em JPEG dentro de 192x120, so na memoria; null se a imagem nao abre inteira
        static Shot Thumbnail(byte[] data) {
            try {
                if (!IsComplete(data)) return null;
                using (MemoryStream source = new MemoryStream(data, false))
                using (Image image = Image.FromStream(source, false, true)) {
                    int w = image.Width;
                    int h = image.Height;
                    if (w <= 0 || h <= 0) return null;
                    double scale = Math.Min(1.0, Math.Min((double)THUMB_W / w, (double)THUMB_H / h));
                    int tw = Math.Max(1, (int)Math.Round(w * scale));
                    int th = Math.Max(1, (int)Math.Round(h * scale));
                    using (Bitmap thumb = new Bitmap(tw, th, PixelFormat.Format24bppRgb)) {
                        using (Graphics g = Graphics.FromImage(thumb)) {
                            g.Clear(Color.Black);
                            g.InterpolationMode = InterpolationMode.HighQualityBilinear;
                            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                            g.DrawImage(image, new Rectangle(0, 0, tw, th), 0, 0, w, h, GraphicsUnit.Pixel);
                        }
                        ImageCodecInfo jpeg = null;
                        foreach (ImageCodecInfo codec in ImageCodecInfo.GetImageEncoders()) {
                            if (codec.FormatID == ImageFormat.Jpeg.Guid) { jpeg = codec; break; }
                        }
                        if (jpeg == null) return null;
                        using (EncoderParameters parameters = new EncoderParameters(1))
                        using (MemoryStream output = new MemoryStream()) {
                            parameters.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 70L);
                            thumb.Save(output, jpeg, parameters);
                            Shot shot = new Shot();
                            shot.W = w;
                            shot.H = h;
                            shot.Thumb = "data:image/jpeg;base64," + Convert.ToBase64String(output.ToArray());
                            return shot;
                        }
                    }
                }
            } catch (Exception) {
                return null;
            }
        }

        public void Dispose() {
            disposed = true;
            FileSystemWatcher a = watcher;
            FileSystemWatcher b = parentWatcher;
            watcher = null;
            parentWatcher = null;
            try { if (a != null) a.Dispose(); } catch (Exception) { }
            try { if (b != null) b.Dispose(); } catch (Exception) { }
        }
    }
}
