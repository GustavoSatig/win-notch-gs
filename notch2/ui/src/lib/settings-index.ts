import { SETTINGS_PAGES, type SettingId, type SettingsPage } from './settings-pages'

/** Um ajuste pesquisável: leva à linha `data-setting="<id>"` da página dele */
export interface SettingEntry {
  id: SettingId
  page: SettingsPage
  label: string
  /** outras palavras que levam a ele (sem acento, em minúsculas) */
  keywords: string
  /** a página ainda não tem essa linha (fase futura): fica fora dos resultados até sair daqui */
  soon?: boolean
}

/** Dica sem destino: assunto que não é ajuste mas as pessoas procuram aqui */
export interface SettingHint {
  text: string
  keywords: string
}

// Regra: ajuste novo = id em SETTING_IDS + entrada aqui (o tipo Record abaixo não deixa esquecer)
const ENTRIES: Record<SettingId, Omit<SettingEntry, 'id'>> = {
  'general.size': { page: 'general', label: 'Tamanho do notch', keywords: 'pequeno medio grande p m g largura zoom escala' },
  'general.display': { page: 'general', label: 'Exibição', keywords: 'fixo dinamico esconder neko pendurado sempre visivel' },
  'general.openPanel': { page: 'general', label: 'Abrir o painel', keywords: 'passar mouse clicar clique hover click aba navegador' },
  'general.focus': { page: 'general', label: 'Foco', keywords: 'pomodoro timer 25 50 minutos concentracao' },
  'general.sound': { page: 'general', label: 'Som do Claude', keywords: 'audio aviso terminou pedido barulho mudo' },
  'general.meetings': { page: 'general', label: 'Avisar reuniões', keywords: 'agenda call evento calendario entrar' },

  'bar.use': { page: 'bar', label: 'Usar o notch como barra', keywords: 'dock barra de tarefas taskbar apps base' },
  'bar.hideTaskbar': { page: 'bar', label: 'Esconder a barra do Windows', keywords: 'taskbar ocultar automaticamente' },
  'bar.openApps': { page: 'bar', label: 'Apps abertos', keywords: 'dock janelas nao fixados' },
  'bar.reserve': { page: 'bar', label: 'Reservar espaço', keywords: 'maximizadas janelas dock area de trabalho' },
  'bar.status': { page: 'bar', label: 'Ícones de status', keywords: 'rede som bateria wifi volume dock' },
  'bar.date': { page: 'bar', label: 'Data na barra', keywords: 'dia dock relogio' },
  'bar.where': { page: 'bar', label: 'Onde mostrar o dock', keywords: 'so na barra sempre topo posicao' },
  'bar.back': { page: 'bar', label: 'Voltar para a barra do Windows', keywords: 'desfazer devolver taskbar' },

  'keys.enabled': { page: 'keys', label: 'Tecla Win no notch', keywords: 'win windows iniciar start tecla atalho super' },
  'keys.search': { page: 'keys', label: 'Win+S: buscar apps', keywords: 'win windows iniciar start tecla atalho super pesquisa' },
  'keys.notices': { page: 'keys', label: 'Win+N: avisos do notch', keywords: 'win windows iniciar start tecla atalho super notificacoes' },
  'keys.quick': { page: 'keys', label: 'Win+A: controles do note', keywords: 'win windows iniciar start tecla atalho super central rapido note' },
  'keys.tray': { page: 'keys', label: 'Win+B: segundo plano', keywords: 'win windows iniciar start tecla atalho super bandeja icones' },
  'keys.anticheat': { page: 'keys', label: 'Pausar com anti-cheat aberto', keywords: 'win windows iniciar start tecla atalho super jogo faceit gamers club' },
  'keys.state': { page: 'keys', label: 'Estado da tecla Win', keywords: 'win windows iniciar start tecla atalho super pausada ligada erro' },

  'closed.mascot': { page: 'closed', label: 'Neko no notch fechado', keywords: 'mascote gato humor' },
  'closed.time': { page: 'closed', label: 'Hora', keywords: 'relogio' },
  'closed.seconds': { page: 'closed', label: 'Segundos', keywords: 'hora relogio' },
  'closed.media': { page: 'closed', label: 'Música', keywords: 'capa tocando spotify midia' },
  'closed.limit': { page: 'closed', label: 'Limite do Claude', keywords: 'ampulheta acabou' },
  'closed.system': { page: 'closed', label: 'CPU e RAM', keywords: 'memoria processador desempenho sistema' },
  'closed.queue': { page: 'closed', label: 'Fila', keywords: 'prompts' },
  'closed.fps': { page: 'closed', label: 'FPS', keywords: 'jogo quadros modo jogo' },
  'closed.usage': { page: 'closed', label: 'Uso da IA no fechado', keywords: 'barrinhas limite porcentagem' },
  'closed.agents': { page: 'closed', label: 'Agentes', keywords: 'subagentes bolinhas' },

  'claude.integration': { page: 'claude', label: 'Integração com o Claude Code', keywords: 'saude sessoes corrigir diagnostico' },
  'claude.hooks': { page: 'claude', label: 'Hooks do Claude', keywords: 'instalar gancho settings.json' },
  'claude.statusLine': { page: 'claude', label: 'Status line (integração)', keywords: 'statusline linha de status instalar' },
  'claude.terminal': { page: 'claude', label: 'Terminal do VS Code', keywords: 'painel useterminal vscode code' },
  'claude.desktopClick': { page: 'claude', label: 'Responder no Claude Desktop', keywords: 'app pergunta clicar opcao' },
  'claude.autoQueue': { page: 'claude', label: 'Oferecer a fila ao terminar', keywords: 'proximo item automatico' },

  'neko.glow': { page: 'neko', label: 'Brilho em volta do notch', keywords: 'luz cor borda glow' },
  'neko.moods': { page: 'neko', label: 'Humores do Neko', keywords: 'focado curioso feliz bravo cansado sono gato mascote' },
  'neko.color': { page: 'neko', label: 'Cor do humor', keywords: 'neko gato paleta' },
  'neko.reset': { page: 'neko', label: 'Restaurar o Neko', keywords: 'padrao resetar tudo' },

  'usage.statusLine': { page: 'usage', label: 'Status line do uso', keywords: 'instalar remover leitura claude code' },
  'usage.showClosed': { page: 'usage', label: 'Mostrar uso no notch fechado', keywords: 'barrinhas chip porcentagem' },
  'usage.alerts': { page: 'usage', label: 'Avisar quando o uso subir', keywords: 'alerta limite notificacao' },
  'usage.levels': { page: 'usage', label: 'Níveis de aviso do uso', keywords: '50 75 90 95 porcentagem' },
  'usage.readings': { page: 'usage', label: 'Leituras do uso', keywords: 'janela 5 h semana sessao limite desktop cache' },

  'modules.claude': { page: 'modules', label: 'Módulo Claude', keywords: 'ligar desligar' },
  'modules.claudeDesktop': { page: 'modules', label: 'Módulo Claude Desktop', keywords: 'ligar desligar' },
  'modules.media': { page: 'modules', label: 'Módulo Mídia', keywords: 'musica ligar desligar' },
  'modules.agenda': { page: 'modules', label: 'Módulo Agenda', keywords: 'calendario ligar desligar' },
  'modules.apps': { page: 'modules', label: 'Módulo Apps', keywords: 'ligar desligar' },
  'modules.accessories': { page: 'modules', label: 'Módulo Acessórios', keywords: 'bluetooth bateria ligar desligar' },
  'modules.docker': { page: 'modules', label: 'Módulo Docker', keywords: 'containers ligar desligar' },
  'modules.agents': { page: 'modules', label: 'Módulo Agentes', keywords: 'subagentes ligar desligar' },
  'modules.usage': { page: 'modules', label: 'Módulo Uso da IA', keywords: 'limite ligar desligar' },
  'modules.queue': { page: 'modules', label: 'Módulo Fila', keywords: 'prompts ligar desligar' },

  'about.version': { page: 'about', label: 'Versão do notch', keywords: 'commit webview build' },
  'about.update': { page: 'about', label: 'Atualizar o notch', keywords: 'recompilar puxar github git pull' },
  'about.restart': { page: 'about', label: 'Reiniciar o notch', keywords: 'reabrir' },
  'about.reload': { page: 'about', label: 'Recarregar a interface', keywords: 'atualizar tela f5' },
  'about.quit': { page: 'about', label: 'Fechar o notch', keywords: 'sair encerrar desligar' },
  'about.log': { page: 'about', label: 'Abrir o log', keywords: 'erro diagnostico' },
  'about.data': { page: 'about', label: 'Abrir a pasta de dados', keywords: 'config arquivos' },
  'about.pull': { page: 'about', label: 'Puxar do GitHub e atualizar', keywords: 'git pull atualizar versao nova' },
  'about.watchdog': { page: 'about', label: 'Vigia (reabre o notch se cair)', keywords: 'vigia watchdog travou caiu reabrir' },
}

export const SETTINGS_INDEX: SettingEntry[] = (Object.keys(ENTRIES) as SettingId[]).map((id) => ({ id, ...ENTRIES[id] }))

// Wi-Fi e rede não são ajuste: ficam na aba Note
export const SETTING_HINTS: SettingHint[] = [{ text: 'Wi-Fi e rede ficam em Note › Rede', keywords: 'wifi wi-fi rede internet senha conectar' }]

const pageLabel = (page: SettingsPage) => SETTINGS_PAGES.find((p) => p.id === page)?.label ?? ''

/** minúsculas e sem acento */
export const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export interface SearchResult {
  entries: SettingEntry[]
  hints: SettingHint[]
}

// Cada palavra digitada tem que aparecer no rótulo, na página ou nas palavras-chave; rótulo antes de palavra-chave
// hidden: páginas que não existem nesta máquina (ex.: Teclado sem a captura da tecla Win); as linhas delas não entram
export function searchSettings(query: string, hidden: SettingsPage[] = []): SearchResult {
  const tokens = normalize(query).split(/\s+/).filter(Boolean)
  if (!tokens.length) return { entries: [], hints: [] }

  const ranked: { entry: SettingEntry; score: number; order: number }[] = []
  SETTINGS_INDEX.forEach((entry, order) => {
    if (entry.soon || hidden.includes(entry.page)) return
    const label = normalize(entry.label)
    const page = normalize(pageLabel(entry.page))
    let score = 0
    for (const token of tokens) {
      if (label.startsWith(token) || label.includes(` ${token}`)) score += 0
      else if (label.includes(token)) score += 1
      else if (entry.keywords.includes(token)) score += 2
      else if (page.includes(token)) score += 3
      else return
    }
    ranked.push({ entry, score, order })
  })
  ranked.sort((a, b) => a.score - b.score || a.order - b.order)

  const hints = SETTING_HINTS.filter((hint) => tokens.every((token) => hint.keywords.includes(token) || normalize(hint.text).includes(token)))
  return { entries: ranked.map((r) => r.entry), hints }
}

/** Primeiro resultado da busca (o que o Enter abre) */
export const firstResult = (query: string, hidden: SettingsPage[] = []): SettingEntry | undefined => searchSettings(query, hidden).entries[0]
