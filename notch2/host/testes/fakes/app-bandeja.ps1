# App falso para testar o "Fechar" da bandeja (bandeja-menu.test.ps1): uma janela de topo escondida, sem nada na tela, que obedece ou ignora o WM_CLOSE.
# Rodar (o teste faz isso com uma cópia do powershell.exe de nome próprio, via conhost --headless):
#   app-bandeja.exe -NoProfile -File app-bandeja.ps1 -Modo obedecer|ignorar -Pronto <arquivo>
# -Modo obedecer: ao receber WM_CLOSE o processo termina (como um app comum). ignorar: engole o WM_CLOSE e continua rodando (como um app travado).
# -Pronto: arquivo onde o app grava "<pid> <hwnd>" quando a janela existe (o teste espera por ele).
# Termina sozinho em 120 s se o teste esquecer de encerrá-lo.
param(
    [Parameter(Mandatory)][ValidateSet('obedecer', 'ignorar')][string]$Modo,
    [Parameter(Mandatory)][string]$Pronto
)
Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @'
using System;
using System.Windows.Forms;
public class Notch2FakeApp : NativeWindow {
    public bool Obey;
    protected override void WndProc(ref Message m) {
        if (m.Msg == 0x10) {                       // WM_CLOSE
            if (Obey) Application.ExitThread();   // obedece: sai
            return;                                // ignora: engole
        }
        base.WndProc(ref m);
    }
}
'@
Add-Type -AssemblyName System.Windows.Forms
$app = New-Object Notch2FakeApp
$app.Obey = ($Modo -eq 'obedecer')
$params = New-Object System.Windows.Forms.CreateParams
$params.Caption = 'Notch2FakeApp'
$params.Style = 0   # janela de topo sem WS_VISIBLE: existe, recebe mensagens, não aparece
$app.CreateHandle($params)
[IO.File]::WriteAllText($Pronto, "$PID $($app.Handle.ToInt64())")
$timeout = New-Object System.Windows.Forms.Timer
$timeout.Interval = 120000
$timeout.Add_Tick({ [System.Windows.Forms.Application]::ExitThread() })
$timeout.Start()
[System.Windows.Forms.Application]::Run()
