# ---------- AGENTES ----------
# Subagentes do Claude Code por sessão (arquivos gravados pelo hook em agentes\<sessao>\).
# Encaixe da Fase R (funções vazias para o ready/Closed do notch2.ps1): a Fase V preenche.
# Mensagem: host -> UI 'agents' { sessions: [ { id; info; agents } ] }

# Liga a vigia da pasta agentes\ e manda a primeira leitura (chamado no 'ready')
function Start-AgentsWatch { }

# Para a vigia e os timers (chamado no Closed da janela)
function Stop-AgentsWatch { }
