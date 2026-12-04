# ---------- USO DA IA ----------
# Uso do limite da IA (% das janelas de 5 h e da semana) e status line do Claude Code.
# Encaixe da Fase R (funções vazias para o roteamento e o ready/Closed do notch2.ps1): a Fase S preenche.
# Mensagens: host -> UI 'usage' { sources } e 'usageStatus' { state; detail }; UI -> host 'usageStatus' e 'usageInstall' { remove }

# Liga a vigia da pasta uso\ e manda a primeira leitura (chamado no 'ready')
function Start-UsageWatch { }

# Para a vigia e os timers (chamado no Closed da janela)
function Stop-UsageWatch { }

# Mensagens da interface: usageStatus (reenvia o estado da status line) | usageInstall (instala ou remove a status line do notch)
function Invoke-UsageAction($msg) { }
