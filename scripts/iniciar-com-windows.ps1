# Faz o Notch 2.0 abrir sozinho quando o Windows inicia e coloca os atalhos do notch no Menu Iniciar
# Atalhos (só do usuário, sem admin; as definições estão em notch-atalhos.ps1):
#   Inicializar:  "Notch"                     -> abre com o Windows
#   Menu Iniciar: "Notch"                     -> abre ou reabre (se o notch sumiu com o processo aberto, fecha esse e abre de novo)
#                 "Notch - manutenção"        -> menu do Notch.cmd (instalar, atualizar, verificar, desinstalar)
#                 "Notch - devolver a barra"  -> devolve a barra do Windows se o notch a deixou escondida
# Tarefa agendada (opcional, sem admin): abre o notch ~3 s depois do logon, ~10 s antes da pasta Inicializar
# Uso: iniciar-com-windows.ps1              -> cria ou atualiza os atalhos
#      iniciar-com-windows.ps1 -Tarefa      -> também cria a tarefa agendada de logon (o atalho Inicializar fica de reserva)
#      iniciar-com-windows.ps1 -SemTarefa   -> só apaga a tarefa agendada (volta a abrir pela pasta Inicializar)
#      iniciar-com-windows.ps1 -Remover     -> remove os atalhos e a tarefa
# Precisa da interface buildada (notch2\ui\dist) e das DLLs do WebView2 (notch2\host\lib)
param([switch]$Remover, [switch]$Tarefa, [switch]$SemTarefa)

. (Join-Path $PSScriptRoot 'notch-atalhos.ps1')
$raiz = Split-Path $PSScriptRoot -Parent

if ($Remover) {
    [void](Remove-NotchShortcuts $raiz)
    Write-Host 'Notch não abre mais com o Windows e saiu do Menu Iniciar.' -ForegroundColor Yellow
    exit
}

if ($SemTarefa) {
    if (Remove-NotchLogonTask) { Write-Host 'Tarefa agendada apagada: o notch abre pela pasta Inicializar de novo.' -ForegroundColor Yellow }
    else { Write-Host 'Não havia tarefa agendada do notch.' -ForegroundColor DarkGray }
    exit
}

$feitos = @(Install-NotchShortcuts $raiz)
foreach ($f in $feitos) { Write-Host ("  {0,-11} {1}" -f $f.state, $f.name) -ForegroundColor DarkGray }
Write-Host "Notch 2.0 abre com o Windows e está no Menu Iniciar ('Notch')" -ForegroundColor Green

if ($Tarefa) {
    $estado = Install-NotchLogonTask $raiz
    Write-Host ("  {0,-11} {1}" -f $estado, $NOTCH_TASK_NAME) -ForegroundColor DarkGray
    Write-Host 'Tarefa de logon pronta: o notch abre ~3 s depois do login. Para voltar só à pasta Inicializar: iniciar-com-windows.ps1 -SemTarefa' -ForegroundColor Green
}
