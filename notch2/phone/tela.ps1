# ---------- CAPTURADOR DA TELA DO CELULAR ----------
# Processo à parte (Windows PowerShell 5.1), aberto pela ponte do celular (phone\screen.js) com a janela escondida.
# Captura a tela por GDI (tela.cs) e entrega um JPEG por pedido pelo stdout; não grava nada no disco.
# Quem autoriza é o host: só captura enquanto <dados>\celular\tela.ativa for desta sessão e não tiver vencido.
# Uso:   powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File tela.ps1 -Sessao <16 hex> -Dados <pasta de dados> -Pai <pid da ponte>
# Sai com: fim do stdin, "q", tela.ativa sumida/de outra sessão/vencida, modo-jogo.ativo, ponte morta ou 35 min de vida.
# Protocolo (stdin/stdout): ver o cabeçalho do tela.cs. Contrato: CONTRATOS.md §9, "Ver a tela do PC".
param(
    [Parameter(Mandatory = $true)][string]$Sessao,   # id da sessão (16 hex), o mesmo do tela.ativa
    [Parameter(Mandatory = $true)][string]$Dados,    # pasta de dados do notch (tem celular\tela.ativa e modo-jogo.ativo)
    [int]$Pai = 0                                    # pid da ponte (sem ela o capturador não fica de pé)
)
$ErrorActionPreference = 'Stop'
if ($Sessao -cnotmatch '^[0-9a-f]{16}$' -or -not [IO.Directory]::Exists($Dados)) { exit 2 }
# Compila na memória (passa no Smart App Control); System.Drawing codifica o JPEG e System.Web.Extensions lê o tela.ativa
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'tela.cs'))) -ReferencedAssemblies 'System.Drawing', 'System.Web.Extensions'
exit ([Notch2.ScreenShare.Capturer]::Run($Sessao, $Dados, $Pai))
