// Recentes de um app do dock (jump list do Windows): lê a lista "Recentes" de um AppID e abre um item com o app.
// Tudo do shell roda numa thread STA própria; objetos COM nunca saem dela (só texto e bytes voltam).
// Nenhum nome de arquivo vai para log, disco ou cache: os nomes só existem na memória, para a tela.
// Autossuficiente (interfaces COM próprias, declaradas pelo IID). Compila no Add-Type do PowerShell 5.1 (C# 5: sem ?., $"" nem out var).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace Notch2.JumpList {
    // ---------- Interfaces COM (pelo IID; nenhuma classe [ComImport]: dois CLSIDs iguais no mesmo processo quebram) ----------

    [ComImport, Guid("3c594f9f-9f30-47a1-979a-c9e83d3d0a06"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IJumpDocumentLists {   // IApplicationDocumentLists
        [PreserveSig] int SetAppID([MarshalAs(UnmanagedType.LPWStr)] string appId);
        [PreserveSig] int GetList(int listType, uint itemsDesired, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object list);
    }

    [ComImport, Guid("92CA9DCD-5622-4bba-A805-5E9F541BD8C9"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IJumpObjectArray {
        [PreserveSig] int GetCount(out uint count);
        [PreserveSig] int GetAt(uint index, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object item);
    }

    [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IJumpShellItem {
        [PreserveSig] int BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);
        [PreserveSig] int GetParent(out IntPtr ppsi);
        [PreserveSig] int GetDisplayName(uint sigdn, out IntPtr name);
        [PreserveSig] int GetAttributes(uint mask, out uint attrs);
        [PreserveSig] int Compare(IntPtr psi, uint hint, out int order);
    }

    [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IJumpShellLink {   // IShellLinkW (só até GetArguments)
        [PreserveSig] int GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file, int cch, IntPtr findData, uint flags);
        [PreserveSig] int GetIDList(out IntPtr pidl);
        [PreserveSig] int SetIDList(IntPtr pidl);
        [PreserveSig] int GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder name, int cch);
        [PreserveSig] int SetDescription([MarshalAs(UnmanagedType.LPWStr)] string name);
        [PreserveSig] int GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder dir, int cch);
        [PreserveSig] int SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string dir);
        [PreserveSig] int GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder args, int cch);
    }

    [ComImport, Guid("2e941141-7f97-4756-ba1d-9decde894a3d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IJumpActivation {   // IApplicationActivationManager (só até ActivateForFile)
        [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string appUserModelId, [MarshalAs(UnmanagedType.LPWStr)] string arguments, int options, out uint pid);
        [PreserveSig] int ActivateForFile([MarshalAs(UnmanagedType.LPWStr)] string appUserModelId, IntPtr itemArray, [MarshalAs(UnmanagedType.LPWStr)] string verb, out uint pid);
    }

    [StructLayout(LayoutKind.Sequential)] struct JumpBitmap { public int bmType, bmWidth, bmHeight, bmWidthBytes; public ushort bmPlanes, bmBitsPixel; public IntPtr bmBits; }
    [StructLayout(LayoutKind.Sequential)] struct JumpBitmapInfo {
        public int biSize, biWidth, biHeight; public short biPlanes, biBitCount;
        public int biCompression, biSizeImage, biXPelsPerMeter, biYPelsPerMeter, biClrUsed, biClrImportant;
    }
    [StructLayout(LayoutKind.Sequential)] struct JumpIconInfo { public bool fIcon; public int xHotspot, yHotspot; public IntPtr hbmMask, hbmColor; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct JumpFileInfo {   // SHFILEINFOW
        public IntPtr hIcon; public int iIcon; public uint dwAttributes;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szDisplayName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 80)] public string szTypeName;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct JumpExecInfo {   // SHELLEXECUTEINFOW
        public int cbSize; public uint fMask; public IntPtr hwnd;
        public string lpVerb, lpFile, lpParameters, lpDirectory;
        public int nShow; public IntPtr hInstApp, lpIDList; public string lpClass;
        public IntPtr hkeyClass; public uint dwHotKey; public IntPtr hIconOrMonitor; public IntPtr hProcess;
    }

    static class JumpNative {
        [DllImport("shell32.dll")] public static extern int SHGetIDListFromObject([MarshalAs(UnmanagedType.IUnknown)] object unk, out IntPtr pidl);
        [DllImport("shell32.dll")] public static extern uint ILGetSize(IntPtr pidl);
        [DllImport("shell32.dll")] public static extern void ILFree(IntPtr pidl);
        [DllImport("shell32.dll")]
        public static extern int SHCreateItemFromIDList(IntPtr pidl, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, [MarshalAs(UnmanagedType.Interface)] out IJumpShellItem item);
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        public static extern int SHCreateItemFromParsingName(string path, IntPtr bindCtx, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, [MarshalAs(UnmanagedType.Interface)] out IJumpShellItem item);
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SHGetFileInfo(string path, uint attrs, ref JumpFileInfo info, uint size, uint flags);
        [DllImport("shell32.dll")] public static extern int SHCreateShellItemArrayFromIDLists(uint count, IntPtr[] pidls, out IntPtr array);
        [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool ShellExecuteEx(ref JumpExecInfo info);
        [DllImport("gdi32.dll", EntryPoint = "GetObject")] public static extern int GetBitmapObject(IntPtr obj, int size, ref JumpBitmap bitmap);
        [DllImport("gdi32.dll")] public static extern int GetDIBits(IntPtr dc, IntPtr bitmap, uint start, uint lines, byte[] bits, ref JumpBitmapInfo info, uint usage);
        [DllImport("user32.dll")] public static extern bool GetIconInfo(IntPtr icon, out JumpIconInfo info);
        [DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr icon);
        [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr window);
        [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr window, IntPtr dc);
        [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr obj);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern uint GetDriveType(string root);
    }

    // ---------- Resultado (só texto e bytes; nada de COM) ----------

    /// <summary>Um item da lista: o que a tela mostra e o que é preciso para abrir. Nome e caminho nunca vão para o log</summary>
    public class JumpItem {
        public string Name = "";
        /// <summary>caminho do sistema de arquivos ("" se o item não é um arquivo ou pasta)</summary>
        public string Path = "";
        /// <summary>file | folder | link</summary>
        public string Kind = "file";
        /// <summary>tipo do ícone: extensão minúscula, pasta ou item (nunca leva o nome)</summary>
        public string IconType = "item";
        /// <summary>atalho (Kind = link): alvo, argumentos e pasta de trabalho</summary>
        public string LinkPath = "", LinkArgs = "", LinkDir = "";
        /// <summary>PIDL absoluto do item (para abrir pelo shell)</summary>
        public byte[] Pidl;
    }

    /// <summary>Ícone de um tipo: pixels BGRA pré-multiplicados, de cima para baixo</summary>
    public class JumpIcon { public string Type = ""; public int Width, Height; public byte[] Pixels; }

    public class JumpResult {
        /// <summary>hr do GetList do último AppID tentado (0 = leu)</summary>
        public int Hr;
        /// <summary>o AppID que deu itens ("" = nenhum deu)</summary>
        public string AppId = "";
        public JumpItem[] Items = new JumpItem[0];
        public int Ms;
        public bool TimedOut;
        /// <summary>candidatos tentados e quantos deram erro no GetList (hr diferente de 0)</summary>
        public int Tried, Failed;
    }

    public static class Reader {
        const int ADLT_RECENT = 0;
        const int MAX_RUNNING = 4;   // leituras presas no shell (disco que não responde): passou disso, não abre outra
        static int running;
        static readonly Guid CLSID_DOCUMENT_LISTS = new Guid("86bec222-30f2-47e0-9f25-60d11cd75c28");
        static readonly Guid CLSID_ACTIVATION = new Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C");
        static readonly Guid IID_OBJECT_ARRAY = new Guid("92CA9DCD-5622-4bba-A805-5E9F541BD8C9");
        static readonly Guid IID_UNKNOWN = new Guid("00000000-0000-0000-C000-000000000046");
        static readonly Guid IID_SHELL_ITEM = new Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe");

        sealed class Stop { public volatile bool Now; }

        // ---------- Regras puras (testadas sem o shell) ----------

        /// <summary>Tipo do ícone: pasta, a extensão em minúsculas (1 a 8 letras e números) ou item. Nunca leva o nome do arquivo</summary>
        public static string IconType(string path, string name, bool folder) {
            if (folder) return "pasta";
            string source = !String.IsNullOrEmpty(path) ? path : name;
            string ext = "";
            try { ext = Path.GetExtension(source ?? ""); } catch { ext = ""; }
            if (String.IsNullOrEmpty(ext)) return "item";
            ext = ext.Substring(1).ToLowerInvariant();
            if (ext.Length < 1 || ext.Length > 8) return "item";
            foreach (char c in ext) { if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9'))) return "item"; }
            return ext;
        }

        /// <summary>Item que a lista não mostra: sem nome, em rede (\\servidor ou unidade mapeada)</summary>
        public static bool IsSkipped(string name, string path, bool remoteDrive) {
            if (String.IsNullOrEmpty(name)) return true;
            if (!String.IsNullOrEmpty(path) && path.StartsWith("\\\\", StringComparison.Ordinal)) return true;
            return remoteDrive;
        }

        /// <summary>Argumento de linha de comando com o caminho entre aspas (barra no fim dobrada, para não escapar a aspa)</summary>
        public static string Quote(string path) {
            string p = path ?? "";
            if (p.EndsWith("\\", StringComparison.Ordinal)) p += "\\";
            return "\"" + p + "\"";
        }

        static bool IsRemote(string path) {
            if (String.IsNullOrEmpty(path) || path.Length < 3 || path[1] != ':') return false;
            try { return GetDriveTypeSafe(path.Substring(0, 3)) == 4; } catch { return false; }   // 4 = DRIVE_REMOTE
        }
        static uint GetDriveTypeSafe(string root) { return JumpNative.GetDriveType(root); }

        // ---------- Leitura ----------

        /// <summary>
        /// Lê os recentes do primeiro AppID da lista que devolver itens (até max), numa thread STA própria. Sem ícones (IconsAsync, à parte).
        /// A tarefa sempre termina em até timeoutMs (a leitura que ficar presa no shell é abandonada e o resultado vem vazio, TimedOut).
        /// </summary>
        public static Task<JumpResult> ReadAsync(string[] appIds, int max, int timeoutMs) {
            var done = new TaskCompletionSource<JumpResult>();
            if (appIds == null || appIds.Length == 0 || max <= 0) { done.SetResult(new JumpResult()); return done.Task; }
            if (Interlocked.Increment(ref running) > MAX_RUNNING) {
                Interlocked.Decrement(ref running);
                var busy = new JumpResult(); busy.Hr = unchecked((int)0x800700AA); busy.Failed = 1; busy.Tried = 1;   // ERROR_BUSY
                done.SetResult(busy);
                return done.Task;
            }
            var stop = new Stop();
            var clock = Stopwatch.StartNew();
            var timer = new Timer(delegate (object state) {
                stop.Now = true;
                var late = new JumpResult(); late.TimedOut = true; late.Ms = (int)clock.ElapsedMilliseconds;
                done.TrySetResult(late);
            }, null, timeoutMs, Timeout.Infinite);   // arma o prazo antes de a leitura começar (leitura rápida descartaria o timer antes)
            var worker = new Thread(delegate () {
                JumpResult r;
                try { r = ReadOnThread(appIds, max, stop); }
                catch (Exception e) { r = new JumpResult(); r.Failed = 1; r.Tried = 1; r.Hr = (e is COMException) ? ((COMException)e).ErrorCode : -1; }
                r.Ms = (int)clock.ElapsedMilliseconds;
                done.TrySetResult(r);
                timer.Dispose();
                Interlocked.Decrement(ref running);
            });
            worker.IsBackground = true;
            worker.SetApartmentState(ApartmentState.STA);   // objetos do shell preferem STA
            worker.Start();
            return done.Task;
        }

        static JumpResult ReadOnThread(string[] appIds, int max, Stop stop) {
            var result = new JumpResult();
            foreach (string appId in appIds) {
                if (stop.Now) break;
                if (String.IsNullOrEmpty(appId)) continue;
                result.Tried++;
                object lists = null, array = null;
                try {
                    lists = Activator.CreateInstance(Type.GetTypeFromCLSID(CLSID_DOCUMENT_LISTS));   // pelo CLSID: nunca classe [ComImport]
                    var docs = (IJumpDocumentLists)lists;
                    int hr = docs.SetAppID(appId);
                    if (hr >= 0) {
                        Guid iid = IID_OBJECT_ARRAY;
                        hr = docs.GetList(ADLT_RECENT, 10, ref iid, out array);
                    }
                    result.Hr = hr;
                    if (hr != 0 || array == null) { result.Failed++; continue; }
                    List<JumpItem> items = ReadItems((IJumpObjectArray)array, max, stop);
                    if (items.Count > 0) { result.AppId = appId; result.Items = items.ToArray(); break; }
                } catch (Exception e) {
                    result.Hr = (e is COMException) ? ((COMException)e).ErrorCode : -1;
                    result.Failed++;
                } finally {
                    if (array != null) Marshal.ReleaseComObject(array);
                    if (lists != null) Marshal.ReleaseComObject(lists);
                }
            }
            return result;
        }

        static List<JumpItem> ReadItems(IJumpObjectArray array, int max, Stop stop) {
            var list = new List<JumpItem>();
            uint count;
            if (array.GetCount(out count) != 0) return list;
            for (uint i = 0; i < count && list.Count < max; i++) {
                if (stop.Now) break;
                object raw = null;
                try {
                    Guid iid = IID_UNKNOWN;
                    if (array.GetAt(i, ref iid, out raw) != 0 || raw == null) continue;
                    JumpItem item = ReadItem(raw);
                    if (item != null) list.Add(item);
                } catch { /* item que o shell não entrega: pula */ } finally { if (raw != null) Marshal.ReleaseComObject(raw); }
            }
            return list;
        }

        static JumpItem ReadItem(object raw) {
            var shellItem = raw as IJumpShellItem;
            if (shellItem != null) return FromShellItem(shellItem, null);
            var link = raw as IJumpShellLink;
            if (link == null) return null;
            // Atalho: o nome e o tipo vêm do alvo; o atalho em si guarda caminho, argumentos e pasta para abrir
            var sb = new StringBuilder(1040);
            string target = "", args = "", dir = "";
            if (link.GetPath(sb, sb.Capacity, IntPtr.Zero, 0) == 0) target = sb.ToString();
            sb.Length = 0; if (link.GetArguments(sb, sb.Capacity) == 0) args = sb.ToString();
            sb.Length = 0; if (link.GetWorkingDirectory(sb, sb.Capacity) == 0) dir = sb.ToString();
            IJumpShellItem targetItem = null;
            IntPtr pidl;
            try {
                if (link.GetIDList(out pidl) == 0 && pidl != IntPtr.Zero) {
                    try { JumpNative.SHCreateItemFromIDList(pidl, IID_SHELL_ITEM, out targetItem); } finally { JumpNative.ILFree(pidl); }
                }
                if (targetItem == null && target.Length > 0) JumpNative.SHCreateItemFromParsingName(target, IntPtr.Zero, IID_SHELL_ITEM, out targetItem);
                if (targetItem == null) return null;
                JumpItem item = FromShellItem(targetItem, target);
                if (item == null) return null;
                item.Kind = "link";
                item.LinkPath = target; item.LinkArgs = args; item.LinkDir = dir;
                return item;
            } finally { if (targetItem != null) Marshal.ReleaseComObject(targetItem); }
        }

        static JumpItem FromShellItem(IJumpShellItem si, string knownPath) {
            string name = DisplayName(si, 0x00000000);                                   // SIGDN_NORMALDISPLAY
            string path = !String.IsNullOrEmpty(knownPath) ? knownPath : DisplayName(si, 0x80058000);   // SIGDN_FILESYSPATH (vazio se não é arquivo)
            if (String.IsNullOrEmpty(path)) path = "";
            if (IsSkipped(name, path, IsRemote(path))) return null;
            uint attrs = 0;
            si.GetAttributes(0x20000000 | 0x00400000, out attrs);                        // SFGAO_FOLDER | SFGAO_STREAM (zip é pasta e fluxo)
            bool folder = (attrs & 0x20000000) != 0 && (attrs & 0x00400000) == 0;
            var item = new JumpItem();
            item.Name = name; item.Path = path;
            item.Kind = folder ? "folder" : "file";
            item.IconType = IconType(path, name, folder);
            item.Pidl = PidlOf(si);
            return item;
        }

        static string DisplayName(IJumpShellItem si, uint sigdn) {
            IntPtr p;
            if (si.GetDisplayName(sigdn, out p) != 0 || p == IntPtr.Zero) return "";
            try { return Marshal.PtrToStringUni(p) ?? ""; } finally { Marshal.FreeCoTaskMem(p); }
        }

        static byte[] PidlOf(object unk) {
            IntPtr pidl;
            if (JumpNative.SHGetIDListFromObject(unk, out pidl) != 0 || pidl == IntPtr.Zero) return null;
            try {
                uint size = JumpNative.ILGetSize(pidl);
                if (size == 0 || size > 65535) return null;
                var bytes = new byte[size];
                Marshal.Copy(pidl, bytes, 0, (int)size);
                return bytes;
            } finally { JumpNative.ILFree(pidl); }
        }

        // ---------- Ícones por tipo (nunca por arquivo; o shell dá o ícone registrado da extensão sem tocar no disco: nada de I/O em disco removido) ----------

        /// <summary>
        /// Ícones dos tipos pedidos (até 12), numa thread STA própria: cada tipo novo leva de 0,1 a 1,5 s na primeira vez,
        /// então nunca fica no caminho da lista. Tipo que o shell não deu fica de fora do resultado.
        /// </summary>
        public static Task<JumpIcon[]> IconsAsync(string[] types) {
            var done = new TaskCompletionSource<JumpIcon[]>();
            var worker = new Thread(delegate () {
                var icons = new List<JumpIcon>();
                try {
                    var seen = new HashSet<string>();
                    foreach (string type in types ?? new string[0]) {
                        if (icons.Count >= 12 || String.IsNullOrEmpty(type) || !seen.Add(type)) continue;
                        JumpIcon icon = TypeIcon(type);
                        if (icon != null) icons.Add(icon);
                    }
                } catch { /* devolve o que deu */ }
                done.TrySetResult(icons.ToArray());
            });
            worker.IsBackground = true;
            worker.SetApartmentState(ApartmentState.STA);
            worker.Start();
            return done.Task;
        }

        /// <summary>Ícone do tipo (extensão, pasta ou item) em pixels BGRA pré-multiplicados, de cima para baixo; null se o shell não deu</summary>
        public static JumpIcon TypeIcon(string type) {
            var fi = new JumpFileInfo();
            bool folder = type == "pasta";
            string name = (folder || type == "item") ? "tipo" : "tipo." + type;
            // 0x100 = SHGFI_ICON, 0x10 = SHGFI_USEFILEATTRIBUTES (o nome nem precisa existir), tamanho grande
            JumpNative.SHGetFileInfo(name, folder ? 0x10u : 0x80u, ref fi, (uint)Marshal.SizeOf(typeof(JumpFileInfo)), 0x100 | 0x10);
            if (fi.hIcon == IntPtr.Zero) return null;
            try { return FromIcon(fi.hIcon, type); } catch { return null; } finally { JumpNative.DestroyIcon(fi.hIcon); }
        }

        static JumpIcon FromIcon(IntPtr hicon, string type) {
            JumpIconInfo ii;
            if (!JumpNative.GetIconInfo(hicon, out ii)) return null;
            IntPtr dc = IntPtr.Zero;
            try {
                if (ii.hbmColor == IntPtr.Zero) return null;   // ícone monocromático: não usa
                var bm = new JumpBitmap();
                if (JumpNative.GetBitmapObject(ii.hbmColor, Marshal.SizeOf(typeof(JumpBitmap)), ref bm) == 0 || bm.bmWidth <= 0 || bm.bmHeight <= 0 || bm.bmWidth > 512 || bm.bmHeight > 512) return null;
                int w = bm.bmWidth, h = bm.bmHeight;
                dc = JumpNative.GetDC(IntPtr.Zero);
                var info = new JumpBitmapInfo { biSize = Marshal.SizeOf(typeof(JumpBitmapInfo)), biWidth = w, biHeight = -h, biPlanes = 1, biBitCount = 32 };   // biHeight < 0 = de cima para baixo
                var pixels = new byte[w * h * 4];
                if (JumpNative.GetDIBits(dc, ii.hbmColor, 0, (uint)h, pixels, ref info, 0) == 0) return null;
                bool alpha = false;
                for (int i = 3; i < pixels.Length; i += 4) { if (pixels[i] != 0) { alpha = true; break; } }
                if (!alpha && ii.hbmMask != IntPtr.Zero) {   // ícone sem canal alfa: a transparência vem da máscara
                    var mask = new byte[w * h * 4];
                    var maskInfo = new JumpBitmapInfo { biSize = Marshal.SizeOf(typeof(JumpBitmapInfo)), biWidth = w, biHeight = -h, biPlanes = 1, biBitCount = 32 };
                    if (JumpNative.GetDIBits(dc, ii.hbmMask, 0, (uint)h, mask, ref maskInfo, 0) != 0) {
                        for (int i = 0; i < w * h; i++) {
                            bool clear = mask[i * 4] != 0;
                            pixels[i * 4 + 3] = clear ? (byte)0 : (byte)255;
                            if (clear) { pixels[i * 4] = 0; pixels[i * 4 + 1] = 0; pixels[i * 4 + 2] = 0; }
                        }
                    }
                }
                var icon = new JumpIcon();
                icon.Type = type; icon.Width = w; icon.Height = h; icon.Pixels = pixels;
                return icon;
            } finally {
                if (dc != IntPtr.Zero) JumpNative.ReleaseDC(IntPtr.Zero, dc);
                if (ii.hbmColor != IntPtr.Zero) JumpNative.DeleteObject(ii.hbmColor);
                if (ii.hbmMask != IntPtr.Zero) JumpNative.DeleteObject(ii.hbmMask);
            }
        }

        // ---------- Abrir um item com o app ----------

        /// <summary>
        /// Abre o item como a barra do Windows faria. 0 = abriu; outro número = não abriu (o código só diz o passo, nunca o nome).
        /// Ordem: atalho (alvo, argumentos e pasta) · app da Store (AUMID com "!": ActivateForFile) · app comum que não é o Explorer
        /// (o .exe com o caminho entre aspas) · o resto pelo shell (ShellExecuteEx com o PIDL).
        /// </summary>
        public static int Open(JumpItem item, string appAumid, string appExe) {
            if (item == null) return 1;
            int firstFail = 0;
            try {
                if (item.Kind == "link" && !String.IsNullOrEmpty(item.LinkPath)) {
                    var psi = new ProcessStartInfo(item.LinkPath);
                    psi.Arguments = item.LinkArgs ?? "";
                    if (!String.IsNullOrEmpty(item.LinkDir) && Directory.Exists(item.LinkDir)) psi.WorkingDirectory = item.LinkDir;
                    psi.UseShellExecute = true;
                    Process.Start(psi);
                    return 0;
                }
            } catch { firstFail = 2; }
            try {
                if (!String.IsNullOrEmpty(appAumid) && appAumid.IndexOf('!') > 0 && item.Pidl != null && ActivateStoreApp(appAumid, item.Pidl)) return 0;
            } catch { if (firstFail == 0) firstFail = 3; }
            try {
                if (!String.IsNullOrEmpty(appExe) && !IsExplorer(appExe) && !String.IsNullOrEmpty(item.Path) && File.Exists(appExe)) {
                    var psi = new ProcessStartInfo(appExe, Quote(item.Path));
                    psi.UseShellExecute = false;
                    Process.Start(psi);
                    return 0;
                }
            } catch { if (firstFail == 0) firstFail = 4; }
            try {
                if (item.Pidl != null && ShellOpen(item.Pidl)) return 0;
                if (!String.IsNullOrEmpty(item.Path)) { Process.Start(new ProcessStartInfo(item.Path) { UseShellExecute = true }); return 0; }
            } catch { if (firstFail == 0) firstFail = 5; }
            return firstFail == 0 ? 6 : firstFail;
        }

        /// <summary>Open numa thread STA própria (o shell pode demorar com disco que não responde); o código volta na tarefa</summary>
        public static Task<int> OpenAsync(JumpItem item, string appAumid, string appExe) {
            var done = new TaskCompletionSource<int>();
            var worker = new Thread(delegate () {
                int code;
                try { code = Open(item, appAumid, appExe); } catch { code = 7; }
                done.TrySetResult(code);
            });
            worker.IsBackground = true;
            worker.SetApartmentState(ApartmentState.STA);
            worker.Start();
            return done.Task;
        }

        static bool IsExplorer(string exe) {
            string name = "";
            try { name = Path.GetFileName(exe); } catch { }
            return String.Equals(name, "explorer.exe", StringComparison.OrdinalIgnoreCase);
        }

        static IntPtr CopyPidl(byte[] pidl) {
            IntPtr p = Marshal.AllocCoTaskMem(pidl.Length);
            Marshal.Copy(pidl, 0, p, pidl.Length);
            return p;
        }

        static bool ActivateStoreApp(string aumid, byte[] pidlBytes) {
            IntPtr pidl = CopyPidl(pidlBytes);
            IntPtr array = IntPtr.Zero;
            object manager = null;
            try {
                if (JumpNative.SHCreateShellItemArrayFromIDLists(1, new IntPtr[] { pidl }, out array) != 0 || array == IntPtr.Zero) return false;
                manager = Activator.CreateInstance(Type.GetTypeFromCLSID(CLSID_ACTIVATION));
                var activation = (IJumpActivation)manager;
                uint pid;
                if (activation.ActivateForFile(aumid, array, "open", out pid) == 0) return true;
                return activation.ActivateForFile(aumid, array, null, out pid) == 0;
            } finally {
                if (manager != null) Marshal.ReleaseComObject(manager);
                if (array != IntPtr.Zero) Marshal.Release(array);
                Marshal.FreeCoTaskMem(pidl);
            }
        }

        static bool ShellOpen(byte[] pidlBytes) {
            IntPtr pidl = CopyPidl(pidlBytes);
            try {
                var info = new JumpExecInfo();
                info.cbSize = Marshal.SizeOf(typeof(JumpExecInfo));
                info.fMask = 0x4 | 0x400;   // SEE_MASK_IDLIST | SEE_MASK_FLAG_NO_UI
                info.lpIDList = pidl;
                info.nShow = 1;             // SW_SHOWNORMAL
                return JumpNative.ShellExecuteEx(ref info);
            } finally { Marshal.FreeCoTaskMem(pidl); }
        }
    }
}
