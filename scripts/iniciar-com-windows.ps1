# Faz o Notch 2.0 abrir sozinho quando o Windows inicia e coloca os atalhos do notch no Menu Iniciar
# Atalhos (só do usuário, sem admin; as definições estão em notch-atalhos.ps1):
#   Inicializar:  "Notch"                     -> abre com o Windows
#   Menu Iniciar: "Notch"                     -> abre ou reabre (se o notch sumiu com o processo aberto, fecha esse e abre de novo)
#                 "Notch - manutenção"        -> menu do Notch.cmd (instalar, atualizar, verificar, desinstalar)
#                 "Notch - devolver a barra"  -> devolve a barra do Windows se o notch a deixou escondida
# Uso: iniciar-com-windows.ps1            -> cria ou atualiza os atalhos
#      iniciar-com-windows.ps1 -Remover   -> remove os atalhos
# Precisa da interface buildada (notch2\ui\dist) e das DLLs do WebView2 (notch2\host\lib)
param([switch]$Remover)

. (Join-Path $PSScriptRoot 'notch-atalhos.ps1')
$raiz = Split-Path $PSScriptRoot -Parent

if ($Remover) {
    [void](Remove-NotchShortcuts $raiz)
    Write-Host 'Notch não abre mais com o Windows e saiu do Menu Iniciar.' -ForegroundColor Yellow
    exit
}

$feitos = @(Install-NotchShortcuts $raiz)
foreach ($f in $feitos) { Write-Host ("  {0,-11} {1}" -f $f.state, $f.name) -ForegroundColor DarkGray }
Write-Host "Notch 2.0 abre com o Windows e está no Menu Iniciar ('Notch')" -ForegroundColor Green
