// Área clicável em vários retângulos (Modo Dock: base e cartão): união de regiões do GDI
// C# 5 (Add-Type do PowerShell 5.1). Só funções do gdi32; sem tipos de outros arquivos do host
using System;
using System.Runtime.InteropServices;

namespace Notch2.Region {
    public static class Rgn {
        [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
        [DllImport("gdi32.dll")] static extern IntPtr CreateRectRgn(int l, int t, int r, int b);
        [DllImport("gdi32.dll")] static extern int CombineRgn(IntPtr dest, IntPtr a, IntPtr b, int mode);
        [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
        [DllImport("gdi32.dll")] static extern bool PtInRegion(IntPtr rgn, int x, int y);
        [DllImport("gdi32.dll")] static extern int GetRgnBox(IntPtr rgn, out RECT r);
        const int RGN_OR = 2;

        /// <summary>União dos retângulos (l, t, r, b em sequência, px). IntPtr.Zero se a lista está vazia</summary>
        public static IntPtr Union(int[] ltrb) {
            if (ltrb == null || ltrb.Length < 4) return IntPtr.Zero;
            IntPtr rgn = CreateRectRgn(ltrb[0], ltrb[1], ltrb[2], ltrb[3]);
            if (rgn == IntPtr.Zero) return IntPtr.Zero;
            for (int i = 4; i + 3 < ltrb.Length; i += 4) {
                IntPtr tmp = CreateRectRgn(ltrb[i], ltrb[i + 1], ltrb[i + 2], ltrb[i + 3]);
                if (tmp == IntPtr.Zero) continue;
                CombineRgn(rgn, rgn, tmp, RGN_OR);
                DeleteObject(tmp);
            }
            return rgn;
        }

        /// <summary>O ponto (px, relativo à região) está dentro?</summary>
        public static bool Contains(IntPtr rgn, int x, int y) { return rgn != IntPtr.Zero && PtInRegion(rgn, x, y); }

        /// <summary>Retângulo que contém a região: l, t, r, b</summary>
        public static int[] Box(IntPtr rgn) {
            RECT r;
            GetRgnBox(rgn, out r);
            return new int[] { r.Left, r.Top, r.Right, r.Bottom };
        }

        /// <summary>Apaga uma região que não foi entregue ao Windows (SetWindowRgn falhou)</summary>
        public static void Delete(IntPtr rgn) { if (rgn != IntPtr.Zero) DeleteObject(rgn); }
    }
}
