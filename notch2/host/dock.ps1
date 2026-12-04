# ---------- DOCK ----------
# O notch fechado como barra de tarefas: janelas abertas, fixados, status do sistema e reserva de espaço na base.
# Encaixe: as funções existem e não fazem nada; a fase do dock preenche.
# Usa: $DATA, Send-ToUi, Write-NotchLog, $script:notchSettings, Test-DockMode (do notch2.ps1)

# Liga a observação das janelas (chamada no ready; só observa com o dock visível ou a aba Apps aberta)
function Start-DockWatch { }

# Desliga a observação e devolve o espaço reservado (chamada ao fechar)
function Stop-DockWatch { }

# Mensagens da interface: dockWatch | dockClick | dockLaunch | dockWindow | dockPin
function Invoke-DockAction($msg) { }

# Reserva (ou devolve) o espaço do dock na base da tela, conforme os ajustes
function Sync-DockReserve { }
