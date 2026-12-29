// Ociosidade do PC: há quantos segundos não há teclado nem mouse (GetLastInputInfo). Só leitura, de um contador que o Windows já mantém:
// nada de gancho de teclado, nada de simular entrada. Usado pelo celular para saber se o Gustavo está longe do PC (phone.ps1).
// Compila no Add-Type do PowerShell 5.1 (C# 5).
using System;
using System.Runtime.InteropServices;

namespace Notch2.Idle {
    public static class Input {
        [StructLayout(LayoutKind.Sequential)]
        private struct LASTINPUTINFO {
            public uint cbSize;
            public uint dwTime;
        }

        [DllImport("user32.dll")]
        private static extern bool GetLastInputInfo(ref LASTINPUTINFO info);

        /// <summary>Segundos desde o último teclado ou mouse; -1 se o Windows não respondeu.
        /// Os dois contadores são de 32 bits em milissegundos e dão a volta juntos (a cada ~49 dias): a conta sem sinal acerta a diferença.</summary>
        public static double SecondsSinceLastInput() {
            LASTINPUTINFO info = new LASTINPUTINFO();
            info.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
            if (!GetLastInputInfo(ref info)) return -1;
            uint now = unchecked((uint)Environment.TickCount);
            uint diff = unchecked(now - info.dwTime);
            return diff / 1000.0;
        }
    }
}
