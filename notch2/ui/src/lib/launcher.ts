// Launcher da aba Apps: o campo de busca entende prefixos. Sem prefixo busca apps; "=" faz conta (lib/calc.ts); ">" lista os comandos do notch;
// "/" procura arquivos no índice do Windows (lib/file-search.ts).
// Aqui ficam o prefixo, a lista de comandos e o filtro. Quem executa cada comando é o notch.tsx (runLauncherCommand), com as ações que já existem.
// O texto digitado só vai ao host depois da "/" (a consulta ao índice local); nos outros casos só o comando escolhido ou o app aberto.
import { can, canDockWindow, type Capabilities, type Capability } from './capabilities'
import type { ActiveModules } from './modules'
import { PROFILE_LAYOUT_LABEL, type ProfilesState } from './profile-set'
import type { ModuleId } from './settings'
import { normalize, score } from './apps'
import { micCommandHint, micCommandLabel } from './mic'
import { activeElementAny, isElement } from './surface-docs'

/** apps: busca no Menu Iniciar | calc: depois do "=" | commands: depois do ">" | files: depois do "/" (arquivos do índice do Windows) */
export type LauncherKind = 'apps' | 'calc' | 'commands' | 'files'

export interface LauncherQuery {
  kind: LauncherKind
  /** o texto sem o prefixo (apps: o próprio texto digitado) */
  text: string
}

/** Separa o prefixo do que foi digitado; espaços antes do prefixo não contam. `files: false` (host sem a capacidade fileSearch): a "/" vira texto comum da busca de apps */
export function parseLauncherQuery(query: string, opts: { files?: boolean } = {}): LauncherQuery {
  const q = query.trimStart()
  if (q.startsWith('=')) return { kind: 'calc', text: q.slice(1) }
  if (q.startsWith('>')) return { kind: 'commands', text: q.slice(1) }
  if (q.startsWith('/') && opts.files !== false) return { kind: 'files', text: q.slice(1) }
  return { kind: 'apps', text: query }
}

/** Sem prefixo, comandos entram depois dos apps: com no mínimo 2 letras, no máximo 3, e só se casarem bem (começo, palavra ou iniciais) */
export const APP_SUGGESTION_MAX = 3
export const APP_SUGGESTION_MIN_CHARS = 2
export const APP_SUGGESTION_MIN_SCORE = 2

/** Comandos da tabela (LAUNCHER_COMMANDS) */
export type FixedCommandId =
  | 'game.toggle'
  | 'layout.dock'
  | 'layout.notch'
  | 'layout.both'
  | 'profiles.open'
  | 'notch.reopen'
  | 'printer.open'
  | 'queue.open'
  | 'agents.open'
  | 'calendar.open'
  | 'notes.open'
  | 'tasks.open'
  | 'notices.open'
  | 'reminder.new'
  | 'timer.new'
  | 'note.new'
  | 'task.new'
  | 'habit.new'
  | 'focus.new'
  | 'quiet.hour'
  | 'quiet.hold'
  | 'quiet.off'
  | 'settings.open'
  | 'power.efficiency'
  | 'power.balanced'
  | 'power.performance'
  | 'avell.office'
  | 'avell.balance'
  | 'avell.turbo'
  | 'windows.lock'
  | 'windows.taskmgr'
  | 'windows.snip'
  | 'windows.settings'
  | 'sound.mute'
  | 'mic.mute'
  | 'system.sleep'
  | 'system.hibernate'
  | 'system.restart'
  | 'system.shutdown'
  | 'system.signout'
  | 'notch.quit'
/** Os da tabela e um por perfil (`profile:<id>`) */
export type LauncherCommandId = FixedCommandId | `profile:${string}`

/** O que decide se um comando aparece e como se chama agora */
export interface LauncherContext {
  caps: Capabilities
  modules: ActiveModules
  /** Modo Jogo ligado */
  game: boolean
  /** modo em uso agora (o comando de layout mostra só os outros) */
  layout: 'notch' | 'dock' | 'both'
  /** o host lê o modo de energia do sistema (controls.powerMode diferente de null) */
  powerAvailable: boolean
  /** saída de áudio no mudo */
  muted: boolean
  /** microfone do sistema no mudo (a última leitura do host); ausente = ligado */
  micMuted?: boolean
  /** o silêncio manual está ligado (o comando de desligar só existe com ele); ausente = não */
  manualQuiet?: boolean
  /** o foco: as durações dos Ajustes e se há foco ou pausa agora; ausente = o padrão, parado */
  focus?: { minutes: number; breakMinutes: number; running: boolean }
  /** o host sabe hibernar (capacidade `hibernate`); ausente = não */
  hibernate?: boolean
  /** o host faz a contagem de 10 s de Reiniciar, Desligar e Sair (capacidade `powerCountdown`); ausente = não: sem ela esses comandos não aparecem (a busca não tem segundo clique) */
  countdown?: boolean
  /** perfis do notch (só valem com a capacidade `profiles`); ausente = nenhum */
  profiles?: Pick<ProfilesState, 'active' | 'items'>
}

type Dynamic = string | ((ctx: LauncherContext) => string)

export interface LauncherCommand {
  id: LauncherCommandId
  label: Dynamic
  /** linha de apoio, menor, ao lado do rótulo */
  hint: Dynamic
  /** outras palavras que acham o comando (sem acento e sem maiúscula não importam) */
  keywords: string[]
  /** capacidade do host de que o comando depende */
  needs?: Capability
  /** módulo que precisa estar ligado */
  module?: ModuleId
  /** condição extra (estado do notch) */
  when?: (ctx: LauncherContext) => boolean
  /** só aparece com o prefixo ">": fora dele (as sugestões depois dos apps) nunca entra */
  prefixOnly?: boolean
}

// Rótulos sem o verbo "Abrir" no começo de propósito: sem prefixo, "ab" não deve trazer meia dúzia de comandos
export const LAUNCHER_COMMANDS: LauncherCommand[] = [
  {
    id: 'game.toggle',
    label: (c) => (c.game ? 'Desligar Modo Jogo' : 'Ligar Modo Jogo'),
    hint: (c) => (c.game ? 'Encerra o Modo Jogo' : 'Aplica o que está em Configurar o Modo Jogo'),
    keywords: ['jogo', 'game', 'gamemode', 'fps'],
    needs: 'gameMode',
  },
  { id: 'layout.dock', label: (c) => (c.layout === 'both' ? 'Só o dock' : 'Virar dock'), hint: (c) => (c.layout === 'both' ? 'Fecha o notch e deixa só a barra de apps' : 'Troca a ilha pela barra de apps'), keywords: ['dock', 'barra', 'layout'], needs: 'dock', when: (c) => c.layout !== 'dock' },
  { id: 'layout.notch', label: (c) => (c.layout === 'both' ? 'Só o notch' : 'Virar notch'), hint: (c) => (c.layout === 'both' ? 'Fecha o dock e deixa só a ilha do notch' : 'Volta para a ilha do notch'), keywords: ['notch', 'ilha', 'layout'], when: (c) => c.layout !== 'notch' },
  { id: 'layout.both', label: 'Notch e dock juntos', hint: 'A ilha em cima e a barra de apps embaixo, ao mesmo tempo', keywords: ['dock', 'notch', 'juntos', 'dois', 'ambos', 'layout'], when: (c) => c.layout !== 'both' && canDockWindow(c.caps) },
  // Perfis: só com ">", para um Enter na busca de apps não trocar o notch sem querer. Os de cada perfil entram logo antes deste (profileCommands)
  { id: 'profiles.open', label: 'Perfis do notch', hint: 'Abre Ajustes › Aparência › Perfis', keywords: ['perfil', 'perfis', 'profiles', 'trocar'], needs: 'profiles', prefixOnly: true },
  { id: 'notch.reopen', label: 'Reiniciar o notch', hint: 'Fecha e abre o notch de novo', keywords: ['reabrir', 'restart', 'reload', 'travou', 'sumiu'] },
  { id: 'printer.open', label: 'Impressora 3D', hint: 'Abre a Impressora na aba Controle', keywords: ['impressora', 'octoprint', 'printer', '3d'], module: 'printer' },
  { id: 'queue.open', label: 'Fila', hint: 'Abre a aba Fila de prompts', keywords: ['fila', 'prompts', 'queue'], module: 'queue' },
  { id: 'agents.open', label: 'Agentes', hint: 'Abre os Agentes na aba Agora', keywords: ['agentes', 'subagentes', 'agents'], module: 'agents' },
  { id: 'calendar.open', label: 'Agenda', hint: 'Abre a Agenda na aba Agora', keywords: ['agenda', 'calendario', 'eventos', 'reuniao', 'calendar'], module: 'agenda' },
  { id: 'notes.open', label: 'Notas', hint: 'Abre as notas rápidas na aba Agora', keywords: ['notas', 'anotacoes', 'anotar', 'notes'], needs: 'notes' },
  { id: 'tasks.open', label: 'Lista de hoje', hint: 'Abre as tarefas na aba Agora', keywords: ['tarefas', 'hoje', 'lista', 'afazeres', 'pendencias', 'todo', 'habitos'], needs: 'tasks' },
  { id: 'notices.open', label: 'Avisos do notch', hint: 'Abre a central de Avisos', keywords: ['avisos', 'notificacoes', 'notices'] },
  { id: 'reminder.new', label: 'Lembrar…', hint: 'Ex.: > lembrar 15m revisar o PR (soneca de 5 e 15 min)', keywords: ['lembrete', 'lembrar', 'alarme', 'avisar'], prefixOnly: true },
  { id: 'timer.new', label: 'Timer…', hint: 'Ex.: > timer 10m macarrão (a contagem fica no notch)', keywords: ['timer', 'temporizador', 'contagem', 'cronometro', 'alarme'], prefixOnly: true },
  { id: 'note.new', label: 'Nota…', hint: 'Ex.: > nota comprar pão (Enter guarda e fecha)', keywords: ['nota', 'notas', 'anotar', 'anotacao', 'lembrete'], needs: 'notes', prefixOnly: true },
  { id: 'task.new', label: 'Tarefa…', hint: 'Ex.: > tarefa comprar pão (Enter guarda e fecha)', keywords: ['tarefa', 'tarefas', 'hoje', 'afazer', 'todo'], needs: 'tasks', prefixOnly: true },
  { id: 'habit.new', label: 'Hábito…', hint: 'Ex.: > habito beber água (todo dia; Enter guarda e fecha)', keywords: ['habito', 'habitos', 'rotina', 'repetir', 'sequencia'], needs: 'tasks', prefixOnly: true },
  { id: 'focus.new', label: 'Foco…', hint: (c) => (c.focus?.running ? 'Ex.: > foco parar, ou > foco 50/10 para recomeçar' : 'Ex.: > foco 50/10 (foco e pausa)'), keywords: ['foco', 'pomodoro', 'concentracao', 'pausa'], prefixOnly: true },
  // Silêncio do notch: cala o som e os avisos de baixa prioridade (lib/quiet.ts). O pedido do Claude, a reunião e o lembrete continuam, sem som
  { id: 'quiet.hour', label: 'Silêncio por 1 hora', hint: (c) => (c.manualQuiet ? 'Recomeça a contagem: 1 hora a partir de agora' : 'Cala o som e os avisos do notch (os do Windows continuam)'), keywords: ['silencio', 'silenciar', 'calar', 'quieto', 'nao perturbe', 'mudo', 'avisos', 'quiet'] },
  { id: 'quiet.hold', label: 'Silêncio até eu desligar', hint: 'Sem prazo: fica até desligar aqui, no menu rápido ou nos Avisos', keywords: ['silencio', 'silenciar', 'calar', 'quieto', 'sem prazo', 'avisos', 'quiet'] },
  { id: 'quiet.off', label: 'Desligar o silêncio', hint: 'Os avisos do notch voltam', keywords: ['silencio', 'voltar', 'avisos', 'quiet'], when: (c) => c.manualQuiet === true },
  { id: 'settings.open', label: 'Ajustes do notch', hint: 'Abre os Ajustes do notch', keywords: ['ajustes', 'opcoes', 'preferencias', 'settings', 'config'] },
  {
    id: 'power.efficiency',
    label: 'Energia: Eficiência',
    hint: 'Modo de energia do sistema',
    keywords: ['energia', 'power', 'bateria', 'economia', 'eficiencia'],
    when: (c) => c.powerAvailable,
  },
  { id: 'power.balanced', label: 'Energia: Equilibrado', hint: 'Modo de energia do sistema', keywords: ['energia', 'power', 'equilibrado', 'balanceado'], when: (c) => c.powerAvailable },
  { id: 'power.performance', label: 'Energia: Desempenho', hint: 'Modo de energia do sistema', keywords: ['energia', 'power', 'desempenho', 'performance'], when: (c) => c.powerAvailable },
  { id: 'avell.office', label: 'Avell: Office', hint: 'Perfil do painel da Avell', keywords: ['avell', 'perfil', 'silencioso', 'office'], needs: 'avell' },
  { id: 'avell.balance', label: 'Avell: Balance', hint: 'Perfil do painel da Avell (Game Mode)', keywords: ['avell', 'perfil', 'game mode', 'balance'], needs: 'avell' },
  { id: 'avell.turbo', label: 'Avell: Turbo', hint: 'Perfil do painel da Avell', keywords: ['avell', 'perfil', 'ventoinha', 'turbo'], needs: 'avell' },
  { id: 'windows.lock', label: 'Bloquear a tela', hint: 'Bloqueia o computador', keywords: ['travar', 'lock', 'bloquear', 'sair'] },
  { id: 'windows.taskmgr', label: 'Gerenciador de tarefas', hint: 'Abre o gerenciador de tarefas do sistema', keywords: ['processos', 'task manager', 'monitor', 'taskmgr'] },
  { id: 'windows.snip', label: 'Recortar a tela', hint: 'Abre a captura de tela do sistema', keywords: ['print', 'captura', 'screenshot', 'snip', 'recorte'] },
  { id: 'windows.settings', label: 'Configurações do sistema', hint: 'Abre as configurações do sistema', keywords: ['windows', 'painel de controle', 'sistema'] },
  {
    id: 'sound.mute',
    label: (c) => (c.muted ? 'Reativar o som' : 'Silenciar o som'),
    hint: (c) => (c.muted ? 'Volta o som da saída de áudio' : 'Silencia a saída de áudio'),
    keywords: ['mudo', 'mute', 'audio', 'volume', 'silencio', 'som'],
  },
  {
    id: 'mic.mute',
    label: (c) => micCommandLabel(Boolean(c.micMuted)),
    hint: (c) => micCommandHint(Boolean(c.micMuted)),
    keywords: ['microfone', 'mic', 'mudo', 'mute', 'silenciar', 'reuniao', 'teams', 'chamada'],
    needs: 'micKey',
  },
  // Energia: só com ">" (sem o prefixo "desl" não sugere Desligar). Suspender e Hibernar rodam na hora; os outros três abrem a contagem de 10 s no notch, com Cancelar
  { id: 'system.sleep', label: 'Suspender', hint: 'Suspende o computador agora', keywords: ['dormir', 'repouso', 'sleep', 'suspend'], prefixOnly: true },
  { id: 'system.hibernate', label: 'Hibernar', hint: 'Hiberna o computador agora', keywords: ['hibernacao', 'hibernate'], prefixOnly: true, when: (c) => c.hibernate === true },
  { id: 'system.restart', label: 'Reiniciar o computador', hint: 'Contagem de 10 s, com Cancelar', keywords: ['reboot', 'restart', 'reiniciar', 'pc'], prefixOnly: true, when: (c) => c.countdown === true },
  { id: 'system.shutdown', label: 'Desligar o computador', hint: 'Contagem de 10 s, com Cancelar', keywords: ['shutdown', 'poweroff', 'desligar', 'pc'], prefixOnly: true, when: (c) => c.countdown === true },
  {
    id: 'system.signout',
    label: (c) => (c.caps.platform === 'linux' ? 'Sair da sessão' : 'Sair da conta'),
    hint: 'Contagem de 10 s, com Cancelar',
    keywords: ['logout', 'logoff', 'signout', 'encerrar sessao'],
    prefixOnly: true,
    when: (c) => c.countdown === true,
  },
  { id: 'notch.quit', label: 'Fechar o notch', hint: 'Encerra o notch (reabre pelo Menu Iniciar)', keywords: ['quit', 'encerrar', 'fechar', 'exit'], prefixOnly: true },
]

/** O comando como a tela mostra: rótulo e dica já resolvidos para o estado de agora */
export interface CommandResult {
  id: LauncherCommandId
  label: string
  hint: string
}

const resolve = (value: Dynamic, ctx: LauncherContext) => (typeof value === 'function' ? value(ctx) : value)

const isAvailable = (c: LauncherCommand, ctx: LauncherContext) =>
  (!c.needs || can(ctx.caps, c.needs)) && (!c.module || ctx.modules[c.module]) && (!c.when || c.when(ctx))

/** Os comandos que existem agora (capacidade, módulo e estado), na ordem da tabela */
export function availableCommands(ctx: LauncherContext): LauncherCommand[] {
  return LAUNCHER_COMMANDS.filter((c) => isAvailable(c, ctx)).flatMap((c) => (c.id === 'profiles.open' ? [...profileCommands(ctx), c] : [c]))
}

const PROFILE_COMMAND = 'profile:'
/** O perfil de um comando `profile:<id>`; null = é outro comando */
export const commandProfile = (id: LauncherCommandId): string | null => (id.startsWith(PROFILE_COMMAND) ? id.slice(PROFILE_COMMAND.length) : null)

/** Um comando por perfil que não está ligado. A palavra "perfil <nome>" faz "> perfil trabalho" casar pelo começo e ganhar dos outros comandos com "perfil" */
function profileCommands({ profiles }: LauncherContext): LauncherCommand[] {
  return (profiles?.items ?? [])
    .filter((p) => p.id !== profiles?.active)
    .map((p) => ({ id: `profile:${p.id}`, label: `Perfil: ${p.name}`, hint: `Troca o notch para este perfil (${PROFILE_LAYOUT_LABEL[p.layout].toLowerCase()})`, keywords: [`perfil ${p.name}`, 'trocar'], prefixOnly: true }))
}

// Melhor pontuação do texto no rótulo ou nas palavras-chave (as mesmas regras da busca de apps: começo, palavra, iniciais, contém).
// Busca com várias palavras ("ligar jogo"): vale se todas aparecem no conjunto rótulo + palavras-chave (nota mínima)
function commandScore(label: string, keywords: string[], q: string): number {
  let best = score(label, q)
  for (const k of keywords) best = Math.max(best, score(k, q))
  if (best === 0) {
    const words = q.split(/\s+/).filter(Boolean)
    if (words.length > 1) {
      const all = normalize([label, ...keywords].join(' '))
      if (words.every((w) => all.includes(w))) best = 1
    }
  }
  return best
}

/**
 * Filtra os comandos disponíveis. Texto vazio = todos (o ">" sozinho). Melhor casamento primeiro; empate fica na ordem da tabela.
 * limit: quantos no máximo | minScore: nota mínima (a busca sem prefixo pede 2, para "odo" dentro de "Modo" não trazer nada) | prefix: false = busca sem o ">" (os comandos `prefixOnly` ficam de fora)
 */
export function searchCommands(ctx: LauncherContext, text: string, opts: { limit?: number; minScore?: number; prefix?: boolean } = {}): CommandResult[] {
  const q = normalize(text.trim())
  const { limit = Infinity, minScore = 1, prefix = true } = opts
  const pool = availableCommands(ctx)
    .filter((c) => prefix || !c.prefixOnly)
    .map((command, order) => ({ command, order, label: resolve(command.label, ctx) }))
  const ranked = q
    ? pool
        .map((item) => ({ ...item, s: commandScore(item.label, item.command.keywords, q) }))
        .filter((item) => item.s >= minScore)
        .sort((a, b) => b.s - a.s || a.order - b.order)
    : pool
  return ranked.slice(0, limit).map(({ command, label }) => ({ id: command.id, label, hint: resolve(command.hint, ctx) }))
}

/** Sem prefixo: os comandos que aparecem depois dos apps (2+ letras, até 3, só bom casamento) */
export function suggestCommands(ctx: LauncherContext, text: string): CommandResult[] {
  if (normalize(text.trim()).length < APP_SUGGESTION_MIN_CHARS) return []
  return searchCommands(ctx, text, { limit: APP_SUGGESTION_MAX, minScore: APP_SUGGESTION_MIN_SCORE, prefix: false })
}

/** Copia o texto: a área de transferência do navegador e, se ela recusar (WebView2 sem foco), o comando de copiar da página */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // cai no plano B
  }
  try {
    const active = activeElementAny()
    const previous = isElement(active) ? active : null
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    previous?.focus()
    return ok
  } catch {
    return false
  }
}
