// VPNs (vpn.ps1, leitura B): a linha de comando de UM openvpn.exe, para saber qual perfil (--config) o OpenVPN GUI ligou.
// Compila no Add-Type do PowerShell 5.1 (C# 5). Não depende de outro arquivo do host.
// Só leitura: OpenProcess com PROCESS_QUERY_LIMITED_INFORMATION + NtQueryInformationProcess(ProcessCommandLineInformation = 60).
// Não lê a memória do processo, não usa WMI, não injeta nada. Quem chama (vpn.ps1) só passa pid de openvpn.exe e nunca com o Modo Jogo ou anti-cheat rodando.
// Aviso "a VPN caiu" (vpn.ps1): Uptime = quanto tempo o PC dormiu desde que ligou; Front = pid da janela da frente. Nenhum dos dois abre processo.
using System;
using System.Runtime.InteropServices;

namespace Notch2.Vpn {
    public static class Uptime {
        [DllImport("kernel32.dll")] static extern ulong GetTickCount64();
        [DllImport("kernel32.dll")] static extern bool QueryUnbiasedInterruptTime(out ulong time);

        /// <summary>Milissegundos que o PC passou dormindo desde que ligou (acumulado): o relógio que conta o sono menos o que não conta. 0 se não deu para ler</summary>
        public static long SleptMs() {
            try {
                ulong unbiased;
                if (!QueryUnbiasedInterruptTime(out unbiased)) return 0;
                long diff = (long)GetTickCount64() - (long)(unbiased / 10000UL);   // QueryUnbiasedInterruptTime vem em unidades de 100 ns
                return diff < 0 ? 0 : diff;
            } catch (Exception) {
                return 0;
            }
        }
    }

    public static class Front {
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);

        /// <summary>Pid do processo dono da janela da frente (sem abrir o processo); 0 se não há janela</summary>
        public static int Pid() {
            try {
                uint pid;
                GetWindowThreadProcessId(GetForegroundWindow(), out pid);
                return (int)pid;
            } catch (Exception) {
                return 0;
            }
        }
    }

    public static class ProcCmd {
        [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
        [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr process, int infoClass, IntPtr buffer, int length, out int returnLength);

        const int PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
        const int ProcessCommandLineInformation = 60;
        const int MAX_BYTES = 65536;    // linha de comando maior que isto é ignorada

        /// <summary>Linha de comando do processo, ou null se não deu (acesso negado, processo já saiu, sistema sem suporte)</summary>
        public static string Read(int pid) {
            if (pid <= 0) return null;
            IntPtr process = IntPtr.Zero;
            IntPtr buffer = IntPtr.Zero;
            try {
                process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
                if (process == IntPtr.Zero) return null;
                int size = 1024;
                for (int attempt = 0; attempt < 3; attempt++) {
                    buffer = Marshal.AllocHGlobal(size);
                    int needed;
                    int status = NtQueryInformationProcess(process, ProcessCommandLineInformation, buffer, size, out needed);
                    if (status == 0) {
                        // UNICODE_STRING: Length (2 bytes), MaximumLength (2), preenchimento até alinhar o ponteiro, Buffer (ponteiro para o texto, dentro do próprio buffer)
                        int length = (ushort)Marshal.ReadInt16(buffer, 0);
                        IntPtr text = Marshal.ReadIntPtr(buffer, IntPtr.Size);
                        if (length == 0 || text == IntPtr.Zero) return "";
                        return Marshal.PtrToStringUni(text, length / 2);
                    }
                    Marshal.FreeHGlobal(buffer);
                    buffer = IntPtr.Zero;
                    // STATUS_INFO_LENGTH_MISMATCH / STATUS_BUFFER_OVERFLOW / STATUS_BUFFER_TOO_SMALL: tenta de novo com o tamanho pedido
                    if (status != unchecked((int)0xC0000004) && status != unchecked((int)0x80000005) && status != unchecked((int)0xC0000023)) return null;
                    if (needed <= size || needed > MAX_BYTES) return null;
                    size = needed;
                }
                return null;
            } catch (Exception) {
                return null;
            } finally {
                if (buffer != IntPtr.Zero) Marshal.FreeHGlobal(buffer);
                if (process != IntPtr.Zero) CloseHandle(process);
            }
        }
    }
}
