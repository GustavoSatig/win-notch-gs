// Arquivo recebido do celular: copia em segundo plano (entre unidades) e a marca da internet (Zone.Identifier, ZoneId=3).
// Autossuficiente: nao usa os tipos dos outros .cs. Compila no Add-Type do PowerShell 5.1 (C# 5: sem ?., $"" nem out var).
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using Microsoft.Win32.SafeHandles;

namespace Notch2.PhoneInbox {
    /// <summary>Uma copia em andamento: o host olha Done e Error a cada 250 ms (nada trava a janela).</summary>
    public class CopyJob {
        public volatile bool Done;
        public volatile string Error;
        public string Source;
        public string Target;
    }

    public static class Files {
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);

        const uint GENERIC_WRITE = 0x40000000;
        const uint CREATE_ALWAYS = 2;
        const uint FILE_ATTRIBUTE_NORMAL = 0x80;

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct WIN32_FIND_DATA {
            public uint dwFileAttributes;
            public long ftCreationTime;
            public long ftLastAccessTime;
            public long ftLastWriteTime;
            public uint nFileSizeHigh;
            public uint nFileSizeLow;
            public uint dwReserved0;   // com ponto de reanalise: a etiqueta do tipo (IO_REPARSE_TAG_*)
            public uint dwReserved1;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string cFileName;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 14)] public string cAlternateFileName;
        }

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern IntPtr FindFirstFileW(string name, out WIN32_FIND_DATA data);

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool FindClose(IntPtr handle);

        const uint ATTR_REPARSE_POINT = 0x400;
        const uint ATTR_OFFLINE = 0x1000;
        const uint ATTR_RECALL_ON_DATA_ACCESS = 0x400000;

        /// <summary>Etiqueta e atributos de um arquivo da nuvem (OneDrive, IO_REPARSE_TAG_CLOUD_*) que ja esta baixado neste PC? Puro: so olha os dois numeros.</summary>
        public static bool IsLocalCloudTag(uint attributes, uint tag) {
            if ((attributes & ATTR_REPARSE_POINT) == 0) return false;
            if ((attributes & (ATTR_OFFLINE | ATTR_RECALL_ON_DATA_ACCESS)) != 0) return false;   // so na nuvem: continua recusado
            return (tag & 0xFFFF0FFF) == 0x9000001A;   // 0x9000?01A: a familia IO_REPARSE_TAG_CLOUD; link simbolico, juncao e o resto nao entram
        }

        /// <summary>Arquivo do OneDrive ja baixado (tem ponto de reanalise, mas abre como arquivo normal)? Qualquer erro = false.</summary>
        public static bool IsLocalCloudFile(string path) {
            try {
                WIN32_FIND_DATA data;
                IntPtr handle = FindFirstFileW(path, out data);
                if (handle == IntPtr.Zero || handle == new IntPtr(-1)) return false;
                FindClose(handle);
                return IsLocalCloudTag(data.dwFileAttributes, data.dwReserved0);
            } catch (Exception) {
                return false;
            }
        }

        /// <summary>Grava o fluxo alternativo Zone.Identifier: SmartScreen e Smart App Control passam a tratar o arquivo como baixado.</summary>
        public static bool MarkInternet(string path) {
            try {
                using (SafeFileHandle handle = CreateFileW(path + ":Zone.Identifier", GENERIC_WRITE, 0, IntPtr.Zero, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, IntPtr.Zero)) {
                    if (handle.IsInvalid) return false;
                    byte[] text = new UTF8Encoding(false).GetBytes("[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=about:internet\r\n");
                    using (FileStream stream = new FileStream(handle, FileAccess.Write)) {
                        stream.Write(text, 0, text.Length);
                    }
                }
                return true;
            } catch (Exception) {
                return false;
            }
        }

        /// <summary>Copia source para target (que nao pode existir) e apaga o source. Termina em Done = true; Error vazio = deu certo.</summary>
        public static CopyJob StartCopy(string source, string target) {
            CopyJob job = new CopyJob();
            job.Source = source;
            job.Target = target;
            Task.Factory.StartNew(delegate {
                bool created = false;
                try {
                    using (FileStream from = new FileStream(source, FileMode.Open, FileAccess.Read, FileShare.Read, 81920))
                    using (FileStream to = new FileStream(target, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920)) {
                        created = true;
                        from.CopyTo(to, 81920);
                    }
                    File.Delete(source);
                } catch (Exception ex) {
                    job.Error = ex.GetType().Name;
                    try { if (created && File.Exists(target)) File.Delete(target); } catch (Exception) { }
                }
                job.Done = true;
            }, TaskCreationOptions.LongRunning);
            return job;
        }
    }
}
