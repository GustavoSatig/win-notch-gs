# ---------- INTEGRAÇÃO COM O CLAUDE CODE ----------
# Saúde dos hooks, da status line e do terminal do VS Code (mensagens claudeHealth, claudeFix, vscodeTerminal).
# Encaixe: as funções existem e não fazem nada; a fase da integração preenche.
# Usa: $DATA, Send-ToUi, Write-NotchLog

# Prepara o que a integração precisa (chamada no ready)
function Start-Integration { }

# Para timers e tarefas da integração (chamada ao fechar)
function Stop-Integration { }

# Mensagens da interface: claudeHealth | claudeFix | vscodeTerminal
function Invoke-IntegrationAction($msg) { }
