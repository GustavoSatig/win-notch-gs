// Ações de um app do Menu Iniciar (menu do botão direito da aba Apps): onde está o programa e abrir como administrador.
// Target só lê o item de shell:AppsFolder; a única ação é o "runas", que o Windows confirma na tela dele.
// Compila no Add-Type do PowerShell 5.1 (C# 5: sem ?., $"" nem out var).
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;

namespace Notch2 {
    public static class AppActions {
        [StructLayout(LayoutKind.Sequential)]
        struct PropKey { public Guid Fmtid; public uint Pid; }

        // Só pelo IID (sem classe [ComImport]: dois CLSIDs iguais no mesmo processo quebram). Só o GetString é usado;
        // os outros métodos existem para manter a ordem da tabela do IShellItem2
        [ComImport, Guid("7E9FB0D3-919F-4307-AB2E-9B1860310C93"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IActionShellItem2 {
            [PreserveSig] int BindToHandler();
            [PreserveSig] int GetParent();
            [PreserveSig] int GetDisplayName();
            [PreserveSig] int GetAttributes();
            [PreserveSig] int Compare();
            [PreserveSig] int GetPropertyStore();
            [PreserveSig] int GetPropertyStoreWithCreateObject();
            [PreserveSig] int GetPropertyStoreForKeys();
            [PreserveSig] int GetPropertyDescriptionList();
            [PreserveSig] int Update();
            [PreserveSig] int GetProperty();
            [PreserveSig] int GetCLSID();
            [PreserveSig] int GetFileTime();
            [PreserveSig] int GetInt32();
            [PreserveSig] int GetString(ref PropKey key, [MarshalAs(UnmanagedType.LPWStr)] out string value);
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct SHELLEXECUTEINFO {
            public int cbSize; public uint fMask; public IntPtr hwnd;
            public string lpVerb; public string lpFile; public string lpParameters; public string lpDirectory;
            public int nShow; public IntPtr hInstApp; public IntPtr lpIDList; public string lpClass;
            public IntPtr hkeyClass; public uint dwHotKey; public IntPtr hIcon; public IntPtr hProcess;
        }

        const uint SEE_MASK_INVOKEIDLIST = 0x0000000C;   // usa o menu do próprio item (é o que acha o "runas" de um item do shell)
        const uint SEE_MASK_NOASYNC = 0x00000100;        // a thread termina logo depois: espera o Windows começar
        const uint SEE_MASK_FLAG_NO_UI = 0x00000400;     // sem caixa de erro na tela (o pedido de administrador continua)
        const int ERROR_CANCELLED = 1223;                // o usuário disse "não" no pedido do Windows

        static readonly Guid TARGET_FMT = new Guid("B9B4B3FC-2B51-4A42-B5D8-324146AFCF25");      // PKEY_Link_TargetParsingPath, pid 2
        static readonly Guid ARGUMENTS_FMT = new Guid("436F2667-14E2-4FEB-B30A-146C53B5B674");   // PKEY_Link_Arguments, pid 100

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        static extern int SHCreateItemFromParsingName(string path, IntPtr bindCtx, [MarshalAs(UnmanagedType.LPStruct)] Guid iid, [MarshalAs(UnmanagedType.Interface)] out IActionShellItem2 item);
        [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool ShellExecuteEx(ref SHELLEXECUTEINFO info);

        static string Read(IActionShellItem2 item, Guid fmtid, uint pid) {
            var key = new PropKey { Fmtid = fmtid, Pid = pid };
            string value;
            return item.GetString(ref key, out value) == 0 && value != null ? value : "";
        }

        /// <summary>De um app do Iniciar: [caminho do programa, argumentos do atalho], com as maiúsculas do Windows; "" no que não existir
        /// (app da Store não tem programa; link devolve o endereço)</summary>
        public static string[] Target(string id) {
            string path = "", arguments = "";
            if (!String.IsNullOrEmpty(id)) {
                IActionShellItem2 item = null;
                try {
                    if (SHCreateItemFromParsingName("shell:AppsFolder\\" + id, IntPtr.Zero, typeof(IActionShellItem2).GUID, out item) == 0 && item != null) {
                        path = Read(item, TARGET_FMT, 2);
                        arguments = Read(item, ARGUMENTS_FMT, 100);
                    }
                } catch { } finally { if (item != null) Marshal.ReleaseComObject(item); }
            }
            return new string[] { path, arguments };
        }

        static int Execute(string file, string arguments, string directory, uint mask) {
            var info = new SHELLEXECUTEINFO();
            info.cbSize = Marshal.SizeOf(typeof(SHELLEXECUTEINFO));
            info.fMask = SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI | mask;
            info.lpVerb = "runas";
            info.lpFile = file;
            info.lpParameters = arguments;
            info.lpDirectory = directory;
            info.nShow = 1;   // SW_SHOWNORMAL
            if (ShellExecuteEx(ref info)) return 0;
            int error = Marshal.GetLastWin32Error();
            return error == 0 ? -1 : error;
        }

        // Pelo item do Iniciar; se o Windows não aceitar o "runas" por ali, pelo próprio .exe/.msc com os argumentos do atalho
        static int RunAsAdmin(string id) {
            int result = Execute("shell:AppsFolder\\" + id, null, null, SEE_MASK_INVOKEIDLIST);
            if (result == 0 || result == ERROR_CANCELLED) return result;
            string[] target = Target(id);
            string extension = target[0].Length > 4 ? target[0].Substring(target[0].Length - 4).ToLowerInvariant() : "";
            if ((extension != ".exe" && extension != ".msc") || !File.Exists(target[0])) return result;
            return Execute(target[0], target[1], Path.GetDirectoryName(target[0]), 0);
        }

        /// <summary>Abre como administrador numa thread STA própria (o pedido do Windows bloqueia quem chamou).
        /// Resultado: 0 = abriu, 1223 = cancelado, outro = erro do Windows</summary>
        public static Task<int> RunAsAdminAsync(string id) {
            var done = new TaskCompletionSource<int>();
            var thread = new Thread(delegate () {
                try { done.SetResult(RunAsAdmin(id)); } catch (Exception error) { done.SetException(error); }
            });
            thread.SetApartmentState(ApartmentState.STA);
            thread.IsBackground = true;
            thread.Start();
            return done.Task;
        }
    }
}
