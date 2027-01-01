import type { Capability } from './capabilities'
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
  /** capacidades que o host precisa ter: sem alguma delas a linha não existe na tela e a busca não a mostra */
  caps?: Capability[]
  /** se a linha não está na tela (ex.: opção do dock no Modo Notch), a busca acende este ajuste no lugar */
  fallback?: SettingId
}

/** Dica sem destino: assunto que não é ajuste mas as pessoas procuram aqui */
export interface SettingHint {
  text: string
  keywords: string
}

// Regra: ajuste novo = id em SETTING_IDS + entrada aqui (o tipo Record abaixo não deixa esquecer)
const ENTRIES: Record<SettingId, Omit<SettingEntry, 'id'>> = {
  'general.size': { page: 'general', label: 'Tamanho do notch', keywords: 'pequeno medio grande p m g largura zoom escala' },
  'general.openPanel': { page: 'general', label: 'Abrir o painel', keywords: 'passar mouse clicar clique hover click aba navegador' },
  'general.packs': { page: 'general', label: 'Uso do note', keywords: 'jogos trabalho tipo do note pacote modo jogo vpn docker fps desligar office' },
  'general.focus': { page: 'general', label: 'Foco', keywords: 'pomodoro timer 25 50 minutos concentracao pausa descanso ciclo' },
  // caps: a barra do Windows existe em todo host Windows e em nenhum Linux, onde a linha não aparece
  'general.windowsFocus': { page: 'general', label: 'Seguir o Foco do Windows', keywords: 'silenciar durante o foco do windows silencio concentracao calar avisos assistente nao perturbe', caps: ['taskbar'] },
  'general.meetings': { page: 'general', label: 'Avisar reuniões', keywords: 'agenda call evento calendario entrar', fallback: 'general.packs' },
  'general.screenshots': { page: 'general', label: 'Print vira cartão', keywords: 'print screenshot captura tela recorte ferramenta copiar caminho imagem celular miniatura', caps: ['screenshots'] },

  'items.profile': { page: 'items', label: 'Modo: só notch, só dock ou os dois', keywords: 'os dois ambos juntos notch dock minimo padrao desfazer restaurar fabrica o que aparece itens ordem previa modo' },
  'items.windows': { page: 'items', label: 'Iniciar: botão Windows (⊞)', keywords: 'start menu botao windows dock barra apps busca energia o que aparece', caps: ['dock'], fallback: 'items.profile' },
  'items.apps': { page: 'items', label: 'Apps do dock', keywords: 'icones fixados abertos janelas dock barra o que aparece lista', caps: ['dock'], fallback: 'items.profile' },
  'items.trayMenu': { page: 'items', label: 'Bandeja (^ e USB)', keywords: 'bandeja ^ seta usb pendrive ejetar icones segundo plano dock barra o que aparece', caps: ['dock', 'tray'], fallback: 'items.profile' },
  'items.bell': { page: 'items', label: 'Sino de avisos', keywords: 'avisos notificacoes sino central ponto o que aparece notch dock', fallback: 'items.profile' },
  'items.desktop': { page: 'items', label: 'Canto da área de trabalho', keywords: 'mostrar area de trabalho desktop canto linha dock barra o que aparece', caps: ['dock'], fallback: 'items.profile' },

  'mode.layout': { page: 'mode', label: 'Modo: Neko, faixa ou dock completo', keywords: 'barra dock taskbar dinamico fixo exibicao neko pendurado sentado faixa completo base topo modo notch variante' },
  'mode.dockEdge': { page: 'mode', label: 'Dock: embaixo ou no topo', keywords: 'topo cima embaixo base barra no topo notch como barra posição posicao dock modo', caps: ['dock', 'dockTop'], fallback: 'mode.layout' },
  'mode.hideTaskbar': { page: 'mode', label: 'Esconder a barra do Windows', keywords: 'taskbar ocultar automaticamente barra modo', caps: ['taskbar'] },
  'mode.reserve': { page: 'mode', label: 'Reservar espaço', keywords: 'maximizadas janelas dock area de trabalho barra sobreposta sobreposto sobrepor por cima overlay espaco neko completo fixo dinamico modo', caps: ['appBar'], fallback: 'mode.layout' },

  'dock.openApps': { page: 'dock', label: 'Apps abertos', keywords: 'dock janelas nao fixados barra', caps: ['dock'] },
  'dock.openFirst': { page: 'dock', label: 'Abertos primeiro', keywords: 'dock ordem fixados arrastar reordenar janelas abertas barra', caps: ['dock'] },
  'dock.thumbnails': { page: 'dock', label: 'Miniaturas das janelas', keywords: 'previa preview hover janelas abertas foto imagem dock barra privacidade', caps: ['dock', 'dockThumbs'] },
  'dock.browserTabs': { page: 'dock', label: 'Abas do navegador', keywords: 'abas guias navegador opera gx previa dock privacidade titulo', caps: ['dock', 'browserTabs'] },
  'dock.notifications': { page: 'dock', label: 'Notificações do Windows', keywords: 'avisos toast central pendentes numero contador selo bolinha icone dock barra privacidade lista sino texto windows', caps: ['dock', 'dockBadges'] },
  'dock.notifApps': { page: 'dock', label: 'Notificações por app', keywords: 'selo icone dock associar sem icone casou mapa esquecer trocar desfazer fixar whatsapp discord spotify opera', caps: ['dock', 'dockBadges'], fallback: 'dock.notifications' },
  'dock.status': { page: 'items', label: 'Ícones de status', keywords: 'rede som bateria wifi volume teclado dock barra notch o que aparece', caps: ['dock'] },
  'dock.tray': { page: 'items', label: 'Ícones da bandeja', keywords: 'bandeja ^ icones promovidos area de notificacao tray dock barra discord spotify win+b o que aparece', caps: ['dock', 'tray'], fallback: 'items.profile' },
  'dock.trayMenu': { page: 'dock', label: 'Menu da bandeja', keywords: 'bandeja menu do app botao direito fechar forcar encerrar sair ^ icones tray espiao dock barra docker teams lightshot', caps: ['dock', 'tray'] },
  'dock.date': { page: 'items', label: 'Data', keywords: 'dia data calendario dock barra notch o que aparece', caps: ['dock'] },
  'dock.autoHide': { page: 'dock', label: 'Esconder sozinho', keywords: 'dock barra some desaparece automatico borda mouse encosta aparece auto hide ocultar', caps: ['dock'] },
  'dock.magnify': { page: 'dock', label: 'Ícones que crescem', keywords: 'dock barra ampliar zoom lupa aumentar icone mouse passa hover efeito', caps: ['dock'] },

  'closed.mascot': { page: 'items', label: 'Neko', keywords: 'mascote gato humor fechado chips dock faixa' },
  'closed.time': { page: 'items', label: 'Hora', keywords: 'relogio fechado chips dock faixa' },
  'closed.seconds': { page: 'items', label: 'Segundos', keywords: 'hora relogio fechado chips dock faixa menu da ficha', fallback: 'closed.time' },
  'closed.media': { page: 'items', label: 'Música', keywords: 'capa tocando spotify midia fechado chips dock faixa' },
  'closed.limit': { page: 'items', label: 'Limite do Claude', keywords: 'ampulheta acabou volta rosa chip uso fechado chips dock faixa' },
  'closed.system': { page: 'items', label: 'CPU e RAM', keywords: 'memoria processador desempenho sistema fechado chips dock faixa' },
  'closed.battery': { page: 'items', label: 'Bateria', keywords: 'carga porcentagem tomada carregador notebook fechado chips dock faixa' },
  'closed.queue': { page: 'items', label: 'Fila', keywords: 'prompts fechado chips dock faixa' },
  'closed.fps': { page: 'items', label: 'FPS', keywords: 'jogo quadros modo jogo fechado chips dock faixa' },
  'closed.usage': { page: 'items', label: 'Uso da IA na faixa', keywords: 'barrinhas chip limite porcentagem fechado chips dock faixa' },
  'closed.agents': { page: 'items', label: 'Agentes', keywords: 'subagentes bolinhas fechado chips dock faixa' },
  'closed.thin': { page: 'mode', label: 'Modo fino', keywords: 'linha fina discreto escondido minimo repouso notch neko avisos push celular terminou faixa' },
  'style.theme': { page: 'style', label: 'Tema do notch', keywords: 'cor fundo tema aparencia escuro padrao grafite meia-noite ameixa floresta minimal neon aurora brasa lilas gelo colorido rose rosa sakura oceano azul uva roxo vidro personalizado' },
  'style.same': { page: 'style', label: 'Mesmo estilo no dock', keywords: 'dock notch separado proprio cor aparencia' },
  'style.background': { page: 'style', label: 'Cor do fundo', keywords: 'cor fundo degrade escuro tom humor aparencia vidro' },
  'style.border': { page: 'style', label: 'Borda', keywords: 'borda contorno linha cor largura humor neutra' },
  'style.glow': { page: 'style', label: 'Brilho em volta', keywords: 'brilho glow luz cor borda forca suave medio forte humor' },
  'style.accent': { page: 'style', label: 'Cor de destaque', keywords: 'destaque cor botao tocar onda aba interruptor controle branco humor capa aurora brasa lilas gelo rose sakura rosa' },
  'style.motion': { page: 'style', label: 'Movimento', keywords: 'movimento animacao fluido equilibrado economia automatico mola reduzir' },
  'style.tabs': { page: 'style', label: 'Abas em ícone ou texto', keywords: 'abas painel icone texto nome barra' },
  'style.glass': { page: 'style', label: 'Vidro', keywords: 'vidro fosco papel parede transparente translucido desfocado cores fundo', caps: ['wallpaper'] },
  'style.limit': { page: 'style', label: 'Limite do Claude na borda', keywords: 'uso barra porcentagem 5 h janela linha borda dock faixa' },
  // só com a capacidade `profiles` (a página some sem ela); as duas últimas têm a própria
  'profiles.list': { page: 'profiles', label: 'Perfis do notch', keywords: 'perfil trocar ligar casa trabalho jogo conjunto voltar como estava renomear icone apagar', caps: ['profiles'] },
  'profiles.new': { page: 'profiles', label: 'Novo perfil', keywords: 'perfis criar salvar guardar como esta agora minimo padrao', caps: ['profiles'] },
  'profiles.auto': { page: 'profiles', label: 'Trocar de perfil sozinho', keywords: 'perfis automatico quando monitor externo rede wifi cabo jogo condicao', caps: ['profiles', 'profilesAuto'] },
  'profiles.transfer': { page: 'profiles', label: 'Levar os ajustes para outro PC', keywords: 'perfis exportar importar arquivo copiar backup computador salvar abrir', caps: ['profiles', 'settingsTransfer'] },

  // A página Teclado aparece com a tecla Win OU com o aviso de volume: as linhas da Win dependem de `winKey`, a de volume de `keyOsd`
  'keys.enabled': { page: 'keys', label: 'Tecla Win no notch', keywords: 'win windows iniciar start tecla atalho super', caps: ['winKey'] },
  'keys.search': { page: 'keys', label: 'Win+S: buscar apps', keywords: 'win windows iniciar start tecla atalho super pesquisa', caps: ['winKey'] },
  'keys.notices': { page: 'keys', label: 'Win+N: avisos do notch', keywords: 'win windows iniciar start tecla atalho super notificacoes', caps: ['winKey'] },
  'keys.quick': { page: 'keys', label: 'Win+A: controles do note', keywords: 'win windows iniciar start tecla atalho super central rapido note', caps: ['winKey'] },
  'keys.tray': { page: 'keys', label: 'Win+B: bandeja', keywords: 'win windows iniciar start tecla atalho super bandeja icones segundo plano', caps: ['winKey', 'tray'] },
  'keys.volume': { page: 'keys', label: 'Teclas de volume', keywords: 'volume mudo osd barra som tecla fn mute indicador aviso windows', caps: ['keyOsd'] },
  // Linha de Geral, mas depois de keys.volume: quem busca "volume" continua caindo primeiro nas teclas
  'general.wheelVolume': { page: 'general', label: 'Roda do mouse no volume', keywords: 'som rolar scroll girar aumentar baixar notch faixa painel barra', caps: ['volumeStep'] },
  'keys.mic': { page: 'keys', label: 'Mudo do microfone', keywords: 'microfone mic mudo mute silenciar atalho ctrl alt m pause teams reuniao chamada tecla', caps: ['micKey'] },
  'keys.askKeys': { page: 'keys', label: 'Atalhos do pedido do Claude', keywords: 'claude pedido permissao permitir negar atalho ctrl alt enter backspace teclado cartao aprovar', caps: ['askKeys'] },
  'keys.tasks': { page: 'keys', label: 'Win+Tab: visão de tarefas do notch', keywords: 'win windows tab tarefas janelas alt visao task view grade tecla atalho super', caps: ['winKey', 'windowsView'] },
  'keys.altTab': { page: 'keys', label: 'Alt+Tab: faixa de janelas do notch', keywords: 'alt tab trocar janelas faixa seletor atalho tecla windows anticheat', caps: ['winKey', 'windowsView'] },
  'keys.digits': { page: 'keys', label: 'Win+1…9: apps do dock', keywords: 'win windows iniciar start tecla atalho super numero numeros digitos dock barra apps abrir', caps: ['winKey'] },
  'keys.anticheat': { page: 'keys', label: 'Pausar com anti-cheat', keywords: 'win windows iniciar start tecla atalho super jogo faceit gamers club', caps: ['winKey'] },
  'keys.state': { page: 'keys', label: 'Estado da tecla Win', keywords: 'win windows iniciar start tecla atalho super pausada ligada erro', caps: ['winKey'] },

  'claude.integration': { page: 'claude', label: 'Integração com o Claude Code', keywords: 'saude sessoes corrigir diagnostico' },
  'claude.hooks': { page: 'claude', label: 'Hooks do Claude', keywords: 'instalar gancho settings.json' },
  'claude.statusLine': { page: 'claude', label: 'Status line (integração)', keywords: 'statusline linha de status instalar' },
  'claude.terminal': { page: 'claude', label: 'Terminal do VS Code', keywords: 'painel useterminal vscode code' },
  'claude.sound': { page: 'claude', label: 'Som do Claude', keywords: 'audio aviso terminou pedido barulho mudo' },
  'claude.desktopClick': { page: 'claude', label: 'Responder no Claude Desktop', keywords: 'app pergunta clicar opcao' },
  'claude.autoQueue': { page: 'claude', label: 'Oferecer a fila ao terminar', keywords: 'proximo item automatico' },

  'neko.moods': { page: 'neko', label: 'Humores do Neko', keywords: 'focado curioso feliz bravo cansado sono gato mascote' },
  'neko.color': { page: 'neko', label: 'Cor do humor', keywords: 'neko gato paleta' },
  'neko.reset': { page: 'neko', label: 'Restaurar o Neko', keywords: 'padrao resetar tudo' },
  'neko.species': { page: 'neko', label: 'Bicho do Neko', keywords: 'aparencia gato raposa urso panda robo pixel skin especie' },
  'neko.gestures': { page: 'neko', label: 'Gestos do Neko', keywords: 'aparencia animacao pulinho mexer movimento espreguicar cochilar sono balancar musica' },
  'neko.accessories': { page: 'neko', label: 'Enfeites do Neko', keywords: 'aparencia acessorios chapeu gorro bone coroa oculos escuros laco cachecol' },

  'usage.statusLine': { page: 'usage', label: 'Status line do uso', keywords: 'instalar remover leitura claude code' },
  'usage.autoRefresh': { page: 'usage', label: 'Consultar o uso sozinho', keywords: 'atualizar agora consulta automatica claude code usage cota ao vivo 30 min', fallback: 'usage.statusLine' },
  'usage.alerts': { page: 'usage', label: 'Avisar quando o uso subir', keywords: 'alerta limite notificacao' },
  'usage.levels': { page: 'usage', label: 'Níveis de aviso do uso', keywords: '50 75 90 95 porcentagem' },
  'usage.readings': { page: 'usage', label: 'Leituras do uso', keywords: 'janela 5 h semana sessao limite desktop cache' },
  'usage.accounts': { page: 'usage', label: 'Nome das contas do Claude', keywords: 'conta contas nome rotulo plano ultra max pro trabalho pessoal desktop terminal organizacao', fallback: 'usage.readings' },

  'phone.enabled': { page: 'phone', label: 'Celular pelo Tailscale', keywords: 'celular android xiaomi telefone pwa ponte tailscale ligar desligar conexao', caps: ['phone'] },
  'phone.status': { page: 'phone', label: 'Estado do celular', keywords: 'tailscale serve ponte porta 47630 magicdns https administrador comando', caps: ['phone'], fallback: 'phone.enabled' },
  'phone.pair': { page: 'phone', label: 'Conectar celular (QR)', keywords: 'qr code parear pareamento camera codigo conectar celular telefone', caps: ['phone'], fallback: 'phone.enabled' },
  'phone.tailscale': { page: 'phone', label: 'Tailscale nesta máquina', keywords: 'tailscale vpn tailnet ligar desligar conectar desconectar chave sem admin', caps: ['tailscale'] },
  'phone.devices': { page: 'phone', label: 'Aparelhos conectados', keywords: 'celular desconectar revogar token aparelho remover esquecer', caps: ['phone'], fallback: 'phone.enabled' },
  // as quatro linhas da aba Tela aparecem sempre (apagadas, se a ponte está desligada): não precisam de fallback
  'phone.screen': { page: 'phoneRemote', label: 'Deixar o celular ver a tela', keywords: 'celular ver tela espelhar monitor remoto captura screenshare olho visualizar pc dados moveis', caps: ['phone'] },
  'phone.mirror': { page: 'phoneRemote', label: 'Notch inteiro no celular', keywords: 'celular notch inteiro espelho espelhar claude sessoes pedidos permitir midia aba agora', caps: ['phone'] },
  'phone.touchpad': { page: 'phoneRemote', label: 'Usar o celular como touchpad e teclado', keywords: 'celular touchpad teclado mouse controle remoto sofá deitado sem ver a tela rolar clicar digitar', caps: ['phone'] },
  'phone.control': { page: 'phoneRemote', label: 'Deixar o celular controlar a tela', keywords: 'celular controlar tela mouse teclado clicar digitar rolar remoto acesso remoto esc cortar anticheat', caps: ['phone'] },
  'phone.screenMinutes': { page: 'phoneRemote', label: 'Cada sessão da tela dura', keywords: 'celular tela sessao duracao tempo minutos 5 15 30 continuar renovar mais longa ver controlar', caps: ['phone'] },
  'shortcuts.list': { page: 'shortcuts', label: 'Atalhos do celular', keywords: 'atalho atalhos sequencia passos botao celular modo trabalho modo jogo avell volume abrir app macro rotina', caps: ['shortcuts', 'phone'] },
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
  'modules.chat': { page: 'modules', label: 'Módulo Chat de IA', keywords: 'conversa claude pergunta ligar desligar' },
  'modules.work': { page: 'modules', label: 'Módulo Trabalho', keywords: 'tickets build container ligar desligar' },
  'modules.printer': { page: 'modules', label: 'Módulo Impressora 3D', keywords: 'impressora 3d octoprint ender temperatura bico mesa ligar desligar' },

  'about.api': { page: 'about', label: 'API local (scripts e atalhos)', keywords: 'comandos de fora kde connect atalho script automacao ponte celular controlar pedidos arquivo cmd aviso build npm git', caps: ['api'] },
  'about.version': { page: 'about', label: 'Versão do notch', keywords: 'commit webview build' },
  'about.news': { page: 'about', label: 'O que mudou', keywords: 'novidades versao nova atualizacao mudancas notas lista changelog' },
  'about.update': { page: 'about', label: 'Atualizar o notch', keywords: 'recompilar puxar github git pull versao nova atualizar', fallback: 'about.checkUpdate' },
  'about.checkUpdate': { page: 'about', label: 'Procurar versão nova e atualizar', keywords: 'atualizar versao nova release github pacote baixar conferir atualizacao', fallback: 'about.update' },
  'about.restart': { page: 'about', label: 'Reiniciar o notch', keywords: 'reabrir' },
  'about.reload': { page: 'about', label: 'Recarregar a interface', keywords: 'atualizar tela f5' },
  'about.quit': { page: 'about', label: 'Fechar o notch', keywords: 'sair encerrar desligar' },
  'about.log': { page: 'about', label: 'Abrir o log', keywords: 'erro diagnostico' },
  'about.data': { page: 'about', label: 'Abrir a pasta de dados', keywords: 'config arquivos' },
  'about.watchdog': { page: 'about', label: 'Vigia (reabre o notch se cair)', keywords: 'vigia watchdog travou caiu reabrir' },
}

export const SETTINGS_INDEX: SettingEntry[] = (Object.keys(ENTRIES) as SettingId[]).map((id) => ({ id, ...ENTRIES[id] }))

// Wi-Fi e rede não são ajuste: ficam na aba Controle
export const SETTING_HINTS: SettingHint[] = [{ text: 'Wi-Fi e rede ficam em Controle › Rede', keywords: 'wifi wi-fi rede internet senha conectar' }]

const pageLabel = (page: SettingsPage) => SETTINGS_PAGES.find((p) => p.id === page)?.label ?? ''

/** minúsculas e sem acento */
export const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

type CanFn = (capability: Capability) => boolean
const canAll: CanFn = () => true

export interface SearchResult {
  entries: SettingEntry[]
  hints: SettingHint[]
}

// Cada palavra digitada tem que aparecer no rótulo, na página ou nas palavras-chave; rótulo antes de palavra-chave
// hidden: páginas que não existem nesta máquina (ex.: Teclado sem a captura da tecla Win); as linhas delas não entram
// can: o host tem esta capacidade? (padrão: tudo pode); a linha que depende de capacidade ausente não entra
export function searchSettings(query: string, hidden: SettingsPage[] = [], can: CanFn = canAll): SearchResult {
  const tokens = normalize(query).split(/\s+/).filter(Boolean)
  if (!tokens.length) return { entries: [], hints: [] }

  const ranked: { entry: SettingEntry; score: number; order: number }[] = []
  SETTINGS_INDEX.forEach((entry, order) => {
    if (entry.soon || hidden.includes(entry.page) || (entry.caps && !entry.caps.every((c) => can(c)))) return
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
export const firstResult = (query: string, hidden: SettingsPage[] = [], can: CanFn = canAll): SettingEntry | undefined => searchSettings(query, hidden, can).entries[0]
