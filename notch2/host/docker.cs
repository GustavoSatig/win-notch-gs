// Docker pelo docker.exe (assinado pela Docker Inc), sempre em segundo plano e com tempo máximo:
// com o engine desligado ou iniciando, o docker pode travar. Sem janela (CreateNoWindow).
// Compila no Add-Type do PowerShell 5.1 (C# 5).
using System;
using System.Diagnostics;
using System.Text;
using System.Threading.Tasks;

namespace Notch2.Docker {
    public class Result {
        public int Code = -1;
        public string Out = "";
        public string Err = "";
        public bool TimedOut;
    }

    // Uma leitura da tela Docker: engine, containers e (às vezes) imagens, em linhas JSON
    public class Snapshot {
        public bool Running;      // engine respondeu
        public bool TimedOut;     // docker não respondeu no tempo (engine iniciando ou travado)
        public string Error = ""; // mensagem do docker quando o engine não responde
        public string Version;    // versão do engine (só quando pedida)
        public string Containers = "";
        public string Images;     // null = não leu desta vez
    }

    public static class Cli {
        public static Result Run(string exe, string args, int timeoutMs) {
            var r = new Result();
            var psi = new ProcessStartInfo(exe, args) {
                UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardOutput = true, RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
            };
            using (var p = Process.Start(psi)) {
                var o = p.StandardOutput.ReadToEndAsync();
                var e = p.StandardError.ReadToEndAsync();
                if (!p.WaitForExit(timeoutMs)) {
                    r.TimedOut = true;
                    try { p.Kill(); } catch { }
                    return r;
                }
                p.WaitForExit();
                r.Code = p.ExitCode;
                r.Out = o.Wait(1000) ? o.Result : "";
                r.Err = e.Wait(1000) ? e.Result : "";
            }
            return r;
        }

        public static Task<Result> RunAsync(string exe, string args, int timeoutMs) { return Task.Run(() => Run(exe, args, timeoutMs)); }

        // Containers (todos) e, se pedido, imagens e versão do engine; o primeiro comando que falhar diz que o engine está parado
        public static Snapshot Read(string exe, bool images, bool version, int timeoutMs) {
            var s = new Snapshot();
            var ps = Run(exe, "ps -a --no-trunc --format \"{{json .}}\"", timeoutMs);
            if (ps.TimedOut) { s.TimedOut = true; return s; }
            if (ps.Code != 0) { s.Error = (ps.Err ?? "").Trim(); return s; }
            s.Running = true;
            s.Containers = ps.Out;
            if (images) {
                var im = Run(exe, "images --format \"{{json .}}\"", timeoutMs);
                if (!im.TimedOut && im.Code == 0) s.Images = im.Out;
            }
            if (version) {
                var v = Run(exe, "version --format \"{{.Server.Version}}\"", timeoutMs);
                if (!v.TimedOut && v.Code == 0) s.Version = v.Out.Trim();
            }
            return s;
        }

        public static Task<Snapshot> ReadAsync(string exe, bool images, bool version, int timeoutMs) {
            return Task.Run(() => Read(exe, images, version, timeoutMs));
        }
    }
}
