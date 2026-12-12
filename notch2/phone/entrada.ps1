# ---------- INJETOR DO TOUCHPAD E TECLADO DO CELULAR ----------
# Processo à parte (Windows PowerShell 5.1), aberto pela ponte do celular (phone\input.js) com a janela escondida.
# Injeta mouse e teclado por SendInput (entrada.cs); não captura tela, não grava nada no disco.
# Quem autoriza é o host: só injeta enquanto <dados>\celular\entrada.ativa for desta sessão e não tiver vencido.
# Uso:   powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File entrada.ps1 -Sessao <16 hex> -Dados <pasta de dados> -Pai <pid da ponte>
# Sai com: fim do stdin, "q", entrada.ativa sumida/de outra sessão/vencida, modo-jogo.ativo, ponte morta, 60 s sem comando, 10 min de vida ou mouse/teclado do PC mexendo.
# Protocolo (stdin/stdout): ver o cabeçalho do entrada.cs. Contrato: CONTRATOS.md §9, "Touchpad e teclado do celular".
param(
    [Parameter(Mandatory = $true)][string]$Sessao,   # id da sessão (16 hex), o mesmo do entrada.ativa
    [Parameter(Mandatory = $true)][string]$Dados,    # pasta de dados do notch (tem celular\entrada.ativa e modo-jogo.ativo)
    [int]$Pai = 0                                    # pid da ponte (sem ela o injetor não fica de pé)
)
$ErrorActionPreference = 'Stop'
if ($Sessao -cnotmatch '^[0-9a-f]{16}$' -or -not [IO.Directory]::Exists($Dados)) { exit 2 }
# Compila na memória (passa no Smart App Control); System.Web.Extensions lê o entrada.ativa
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'entrada.cs'))) -ReferencedAssemblies 'System.Web.Extensions'
exit ([Notch2.InputShare.Injector]::Run($Sessao, $Dados, $Pai))
