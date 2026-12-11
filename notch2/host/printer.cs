using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
namespace Notch2.Printer {
    // Uma requisição da rodada (caminho começa com /api/...; Body só nos POST)
    public sealed class Call {
        public string Method;
        public string Path;
        public string Body;
    }

    // Resposta de uma requisição. Status 0 = sem resposta.
    // Error: null | timeout | dns | refused | tls | redirect | tooLarge | network | skipped
    // Nunca leva texto de exceção: a mensagem do WebException pode trazer o endereço.
    public sealed class Reply {
        public int Status;
        public string Body;
        public string Error;
        public long Ms;
    }

    // Rodada em andamento numa thread de fundo
    public sealed class Job {
        public System.Threading.Tasks.Task<Reply[]> Task;
        public DateTime StartedUtc;
        internal volatile HttpWebRequest Current;
        internal volatile bool Aborted;
        // Aborta a requisição corrente e pula as seguintes (um DNS preso pode não soltar na hora)
        public void Abort() {
            Aborted = true;
            HttpWebRequest req = Current;
            if (req != null) { try { req.Abort(); } catch (Exception) { } }
        }
    }

    // HTTP simples para o OctoPrint. O DNS é resolvido na thread de fundo (no .NET Framework o HttpWebRequest
    // resolve o nome na thread que chama; o octoprint.local fora de casa levaria segundos).
    public static class Http {
        public const int MaxBytes = 262144;

        public static Job Start(string baseUrl, string apiKey, Call[] calls, int timeoutMs) {
            Job job = new Job();
            job.StartedUtc = DateTime.UtcNow;
            string url = baseUrl;
            string key = apiKey;
            Call[] list = calls;
            int ms = timeoutMs;
            job.Task = Task.Factory.StartNew<Reply[]>(delegate () { return Run(job, url, key, list, ms); },
                CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
            return job;
        }

        private static Reply[] Run(Job job, string baseUrl, string apiKey, Call[] calls, int timeoutMs) {
            Reply[] replies = new Reply[calls.Length];
            bool stop = false;
            for (int i = 0; i < calls.Length; i++) {
                Reply r = new Reply();
                if (stop || job.Aborted) {
                    r.Error = "skipped";
                } else {
                    try { r = Send(job, baseUrl, apiKey, calls[i], timeoutMs); }
                    catch (Exception) { r = new Reply(); r.Error = "network"; }
                    // Sem resposta, chave recusada, redirecionamento ou corpo grande demais: as próximas não vão
                    if (r.Status == 0 || r.Status == 401 || r.Status == 403 || r.Error != null) stop = true;
                }
                replies[i] = r;
            }
            return replies;
        }

        private static Reply Send(Job job, string baseUrl, string apiKey, Call call, int timeoutMs) {
            Stopwatch sw = Stopwatch.StartNew();
            Reply r = new Reply();
            HttpWebRequest req = null;
            try {
                req = (HttpWebRequest)WebRequest.Create(baseUrl + call.Path);
                job.Current = req;
                if (job.Aborted) { req.Abort(); }
                req.Method = call.Method;
                req.Timeout = timeoutMs;
                req.ReadWriteTimeout = timeoutMs;
                req.Proxy = null;                     // sem atraso de WPAD
                req.AllowAutoRedirect = false;        // a chave nunca vai para outro endereço
                req.KeepAlive = false;
                req.ServicePoint.Expect100Continue = false;
                req.UserAgent = "gustavo-notch";
                req.Accept = "application/json";
                req.Headers["X-Api-Key"] = apiKey;
                if (call.Body != null) {
                    byte[] data = Encoding.UTF8.GetBytes(call.Body);
                    req.ContentType = "application/json";
                    req.ContentLength = data.Length;
                    using (Stream s = req.GetRequestStream()) { s.Write(data, 0, data.Length); }
                }
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse()) { Fill(r, resp); }
            } catch (WebException ex) {
                HttpWebResponse resp = ex.Response as HttpWebResponse;
                if (resp != null) {
                    try { Fill(r, resp); } catch (Exception) { r.Error = "network"; }
                    resp.Close();
                } else {
                    r.Status = 0;
                    r.Error = Map(ex.Status);
                }
            } catch (IOException ex) {
                // Estourou o tempo no meio do corpo, ou a conexão caiu
                SocketException sock = ex.InnerException as SocketException;
                r.Status = 0;
                r.Error = (sock != null && sock.SocketErrorCode == SocketError.TimedOut) ? "timeout" : "network";
            } catch (Exception) {
                r.Status = 0;
                r.Error = "network";
            } finally {
                job.Current = null;
            }
            sw.Stop();
            r.Ms = sw.ElapsedMilliseconds;
            return r;
        }

        private static string Map(WebExceptionStatus status) {
            switch (status) {
                case WebExceptionStatus.NameResolutionFailure: return "dns";
                case WebExceptionStatus.ConnectFailure: return "refused";
                case WebExceptionStatus.Timeout:
                case WebExceptionStatus.RequestCanceled: return "timeout";
                case WebExceptionStatus.TrustFailure:
                case WebExceptionStatus.SecureChannelFailure: return "tls";
                default: return "network";
            }
        }

        // Status, redirecionamento e corpo (até MaxBytes)
        private static void Fill(Reply r, HttpWebResponse resp) {
            r.Status = (int)resp.StatusCode;
            if (r.Status >= 300 && r.Status < 400) { r.Error = "redirect"; return; }
            if (resp.ContentLength > MaxBytes) { r.Error = "tooLarge"; return; }
            using (Stream s = resp.GetResponseStream())
            using (MemoryStream ms = new MemoryStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = s.Read(buf, 0, buf.Length)) > 0) {
                    ms.Write(buf, 0, n);
                    if (ms.Length > MaxBytes) { r.Error = "tooLarge"; return; }
                }
                r.Body = Encoding.UTF8.GetString(ms.ToArray());
            }
        }
    }
}
