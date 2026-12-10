// Miniaturas ao vivo das janelas na prévia do dock: o DWM compõe a imagem direto na janela do notch (DwmRegisterThumbnail).
// Nenhum pixel passa pelo processo: nada de bitmap, arquivo ou log. Sem COM. Autossuficiente: não usa os tipos dos outros .cs.
// Compila no Add-Type do PowerShell 5.1 (C# 5: sem ?., $"" nem out var).
// A miniatura NÃO é recortada pelo SetWindowRgn da janela de destino: quem chama só pode pedir retângulos dentro da área clicável.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace Notch2.DockThumbs {
    [StructLayout(LayoutKind.Sequential)]
    struct ThumbRect { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    struct ThumbSize { public int Width, Height; }

    // DWM_THUMBNAIL_PROPERTIES
    [StructLayout(LayoutKind.Sequential)]
    struct ThumbProps {
        public int Flags;
        public ThumbRect Dest;
        public ThumbRect Src;
        public byte Opacity;
        [MarshalAs(UnmanagedType.Bool)] public bool Visible;
        [MarshalAs(UnmanagedType.Bool)] public bool ClientOnly;
    }

    public static class Live {
        [DllImport("dwmapi.dll")] static extern int DwmRegisterThumbnail(IntPtr dest, IntPtr src, out IntPtr thumb);
        [DllImport("dwmapi.dll")] static extern int DwmUnregisterThumbnail(IntPtr thumb);
        [DllImport("dwmapi.dll")] static extern int DwmUpdateThumbnailProperties(IntPtr thumb, ref ThumbProps props);
        [DllImport("dwmapi.dll")] static extern int DwmQueryThumbnailSourceSize(IntPtr thumb, out ThumbSize size);
        [DllImport("dwmapi.dll")] static extern int DwmIsCompositionEnabled([MarshalAs(UnmanagedType.Bool)] out bool enabled);
        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);

        // RECTDESTINATION | OPACITY | VISIBLE | SOURCECLIENTAREAONLY
        const int FLAGS = 0x1 | 0x4 | 0x8 | 0x10;
        const int MIN_SIDE = 8; // janela minimizada pode devolver tamanho 0 ou estranho: abaixo disto não desenha

        static readonly Dictionary<long, IntPtr> registered = new Dictionary<long, IntPtr>();
        static IntPtr destination = IntPtr.Zero;

        /// <summary>Composição do DWM ligada (sem ela não há miniatura)</summary>
        public static bool CompositionOn() {
            try { bool on; return DwmIsCompositionEnabled(out on) == 0 && on; } catch (Exception) { return false; }
        }

        /// <summary>
        /// Encaixa a fonte (srcW x srcH) na caixa l,t,r,b mantendo a proporção, centralizada e sem ampliar além do tamanho real ("fit", nada cortado).
        /// Devolve { l, t, r, b } ou null (fonte 0x0, negativa ou caixa vazia).
        /// </summary>
        public static int[] Fit(int srcW, int srcH, int l, int t, int r, int b) {
            int boxW = r - l, boxH = b - t;
            if (srcW <= 0 || srcH <= 0 || boxW <= 0 || boxH <= 0) return null;
            double scale = Math.Min((double)boxW / srcW, (double)boxH / srcH);
            if (scale > 1.0) scale = 1.0;
            int w = Math.Max(1, (int)Math.Round(srcW * scale));
            int h = Math.Max(1, (int)Math.Round(srcH * scale));
            if (w > boxW) w = boxW;
            if (h > boxH) h = boxH;
            int x = l + (boxW - w) / 2;
            int y = t + (boxH - h) / 2;
            return new int[] { x, y, x + w, y + h };
        }

        static void Drop(long id) {
            IntPtr thumb;
            if (registered.TryGetValue(id, out thumb)) {
                try { DwmUnregisterThumbnail(thumb); } catch (Exception) { }
                registered.Remove(id);
            }
        }

        /// <summary>Tira todas as miniaturas</summary>
        public static void Clear() {
            foreach (long id in new List<long>(registered.Keys)) Drop(id);
            destination = IntPtr.Zero;
        }

        /// <summary>
        /// Desenha as miniaturas das janelas ids na janela dest, cada uma na caixa de ltrb (4 inteiros por id, px da janela dest).
        /// Tira as que saíram e registra as novas. Devolve os ids que ficaram desenhados (janela que sumiu, minimizada sem imagem ou
        /// com tamanho inválido fica de fora: a interface mantém o ícone).
        /// </summary>
        public static string[] Show(IntPtr dest, long[] ids, int[] ltrb) {
            var shown = new List<string>();
            if (dest == IntPtr.Zero || ids == null || ltrb == null || ltrb.Length < ids.Length * 4) { Clear(); return shown.ToArray(); }
            if (destination != dest) Clear(); // outra janela de destino: registro velho não vale
            destination = dest;
            var want = new HashSet<long>(ids);
            foreach (long id in new List<long>(registered.Keys)) if (!want.Contains(id)) Drop(id);
            for (int i = 0; i < ids.Length; i++) {
                long id = ids[i];
                IntPtr src = new IntPtr(id);
                try {
                    if (!IsWindow(src)) { Drop(id); continue; }
                    IntPtr thumb;
                    if (!registered.TryGetValue(id, out thumb)) {
                        if (DwmRegisterThumbnail(dest, src, out thumb) != 0 || thumb == IntPtr.Zero) continue;
                        registered[id] = thumb;
                    }
                    ThumbSize size;
                    if (DwmQueryThumbnailSourceSize(thumb, out size) != 0 || size.Width < MIN_SIDE || size.Height < MIN_SIDE) { Drop(id); continue; }
                    int[] box = Fit(size.Width, size.Height, ltrb[i * 4], ltrb[i * 4 + 1], ltrb[i * 4 + 2], ltrb[i * 4 + 3]);
                    if (box == null) { Drop(id); continue; }
                    var props = new ThumbProps();
                    props.Flags = FLAGS;
                    props.Dest = new ThumbRect { Left = box[0], Top = box[1], Right = box[2], Bottom = box[3] };
                    props.Opacity = 255;
                    props.Visible = true;
                    props.ClientOnly = false;
                    if (DwmUpdateThumbnailProperties(thumb, ref props) != 0) { Drop(id); continue; }
                    shown.Add(id.ToString());
                } catch (Exception) { Drop(id); }
            }
            return shown.ToArray();
        }
    }
}
