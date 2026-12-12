// Atalhos do celular: sequências de ações da lista branca, configuradas em Ajustes › Atalhos e rodadas pelo host (host/shortcuts.ps1).
// A validação daqui é a mesma do host (mesmos casos em tools/testes/atalhos.test.mjs); o host confere de novo ao ler e ao rodar.

export const SHORTCUT_MAX = 12
export const SHORTCUT_STEPS_MAX = 8
export const SHORTCUT_NAME_MAX = 24
export const SHORTCUT_ID_RE = /^[a-z0-9]{8}$/
export const SHORTCUT_APP_MAX = 300

export const SHORTCUT_ICONS = ['briefcase', 'gamepad', 'moon', 'sun', 'music', 'film', 'coffee', 'code', 'headphones', 'zap', 'home', 'bed'] as const
export type ShortcutIcon = (typeof SHORTCUT_ICONS)[number]

/** Ícone em emoji (o app do celular não leva biblioteca de ícones) */
export const SHORTCUT_EMOJI: Record<ShortcutIcon, string> = {
  briefcase: '💼',
  gamepad: '🎮',
  moon: '🌙',
  sun: '☀️',
  music: '🎵',
  film: '🎬',
  coffee: '☕',
  code: '💻',
  headphones: '🎧',
  zap: '⚡',
  home: '🏠',
  bed: '🛏️',
}

export type ShortcutAction =
  | 'avell.office'
  | 'avell.balance'
  | 'avell.turbo'
  | 'power.efficiency'
  | 'power.balanced'
  | 'power.performance'
  | 'sound.volume'
  | 'media.playPause'
  | 'media.next'
  | 'media.previous'
  | 'app.open'
  | 'game.on'
  | 'game.off'
  | 'windows.lock'
  | 'wait'

export interface ShortcutStep {
  action: ShortcutAction
  /** volume (0 a 100), segundos (1 a 10) ou AppID do Menu Iniciar; null nos passos sem valor */
  value: number | string | null
}

export interface Shortcut {
  id: string
  name: string
  icon: ShortcutIcon
  steps: ShortcutStep[]
}

interface StepSpec {
  label: string
  /** none = sem valor · range = inteiro entre min e max · app = AppID */
  kind: 'none' | 'range' | 'app'
  range?: [number, number]
  initial: number | string | null
  /** passa no Modo Jogo */
  game: boolean
  /** pode vir depois de "Ligar o Modo Jogo" */
  afterGame: boolean
}

const NONE = { kind: 'none', initial: null } as const
export const SHORTCUT_STEPS: Record<ShortcutAction, StepSpec> = {
  'avell.office': { ...NONE, label: 'Avell: Office', game: false, afterGame: false },
  'avell.balance': { ...NONE, label: 'Avell: Balance', game: false, afterGame: false },
  'avell.turbo': { ...NONE, label: 'Avell: Turbo', game: false, afterGame: false },
  'power.efficiency': { ...NONE, label: 'Energia: Eficiência', game: false, afterGame: false },
  'power.balanced': { ...NONE, label: 'Energia: Equilibrado', game: false, afterGame: false },
  'power.performance': { ...NONE, label: 'Energia: Desempenho', game: false, afterGame: false },
  'sound.volume': { label: 'Volume', kind: 'range', range: [0, 100], initial: 30, game: true, afterGame: true },
  'media.playPause': { ...NONE, label: 'Mídia: play/pausa', game: true, afterGame: true },
  'media.next': { ...NONE, label: 'Mídia: próxima', game: true, afterGame: true },
  'media.previous': { ...NONE, label: 'Mídia: anterior', game: true, afterGame: true },
  'app.open': { label: 'Abrir app', kind: 'app', initial: '', game: false, afterGame: false },
  'game.on': { ...NONE, label: 'Ligar o Modo Jogo', game: false, afterGame: false },
  'game.off': { ...NONE, label: 'Desligar o Modo Jogo', game: true, afterGame: false },
  'windows.lock': { ...NONE, label: 'Bloquear o Windows', game: false, afterGame: false },
  wait: { label: 'Esperar (segundos)', kind: 'range', range: [1, 10], initial: 3, game: true, afterGame: true },
}
export const SHORTCUT_ACTIONS = Object.keys(SHORTCUT_STEPS) as ShortcutAction[]

export type ShortcutProblem = 'vazio' | 'muitos' | 'acao' | 'valor' | 'jogo' | 'bloqueio'

/** Texto de cada recusa (o editor mostra; o host recusa com o mesmo código) */
export const SHORTCUT_PROBLEM_TEXT: Record<ShortcutProblem, string> = {
  vazio: 'Coloque pelo menos um passo.',
  muitos: `No máximo ${SHORTCUT_STEPS_MAX} passos por atalho.`,
  acao: 'Passo desconhecido.',
  valor: 'Falta o valor de um passo (ou ele está fora do limite).',
  jogo: 'Depois de ligar o Modo Jogo só valem mídia, volume e esperar.',
  bloqueio: 'Bloquear o Windows só pode ser o último passo.',
}

const isAction = (value: unknown): value is ShortcutAction => typeof value === 'string' && Object.prototype.hasOwnProperty.call(SHORTCUT_STEPS, value)
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/

/** O passo vale? (ação da lista; valor inteiro dentro do intervalo, AppID de texto sem caractere de controle ou nenhum valor) */
export function stepProblem(step: { action?: unknown; value?: unknown }): 'acao' | 'valor' | null {
  if (!isAction(step.action)) return 'acao'
  const spec = SHORTCUT_STEPS[step.action]
  const v = step.value
  if (spec.kind === 'range') {
    const [min, max] = spec.range as [number, number]
    return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? null : 'valor'
  }
  if (spec.kind === 'app') return typeof v === 'string' && v.length >= 1 && v.length <= SHORTCUT_APP_MAX && !CONTROL.test(v) ? null : 'valor'
  return v === null || v === undefined ? null : 'valor'
}

/** A lista de passos vale? Devolve o motivo da recusa ou null (as mesmas regras do host: Test-ShortcutSteps) */
export function stepsProblem(steps: readonly { action?: unknown; value?: unknown }[]): ShortcutProblem | null {
  if (steps.length === 0) return 'vazio'
  if (steps.length > SHORTCUT_STEPS_MAX) return 'muitos'
  let afterGame = false
  for (let i = 0; i < steps.length; i++) {
    const bad = stepProblem(steps[i])
    if (bad) return bad
    const action = steps[i].action as ShortcutAction
    if (action === 'windows.lock' && i !== steps.length - 1) return 'bloqueio'
    if (afterGame && !SHORTCUT_STEPS[action].afterGame) return 'jogo'
    if (action === 'game.on') afterGame = true
  }
  return null
}

/** Nome limpo: sem caractere de controle, espaços juntos, aparado */
export const cleanShortcutName = (value: unknown): string =>
  typeof value === 'string'
    ? value
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim()
    : ''

/** O atalho todo vale? (id, nome de 1 a 24, ícone da lista e passos) */
export function shortcutProblem(shortcut: { id?: unknown; name?: unknown; icon?: unknown; steps?: unknown }): 'id' | 'nome' | 'icone' | ShortcutProblem | null {
  if (typeof shortcut.id !== 'string' || !SHORTCUT_ID_RE.test(shortcut.id)) return 'id'
  const name = cleanShortcutName(shortcut.name)
  if (name.length < 1 || name.length > SHORTCUT_NAME_MAX) return 'nome'
  if (typeof shortcut.icon !== 'string' || !(SHORTCUT_ICONS as readonly string[]).includes(shortcut.icon)) return 'icone'
  return Array.isArray(shortcut.steps) ? stepsProblem(shortcut.steps) : 'vazio'
}

/** Lista que o host manda (config velha ou à mão): item inválido sai inteiro, id repetido sai, até 12 atalhos */
export function normalizeShortcuts(raw: unknown): Shortcut[] {
  if (!Array.isArray(raw)) return []
  const out: Shortcut[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (out.length >= SHORTCUT_MAX) break
    if (!item || typeof item !== 'object') continue
    const s = item as Record<string, unknown>
    if (shortcutProblem(s) || seen.has(s.id as string)) continue
    seen.add(s.id as string)
    out.push({
      id: s.id as string,
      name: cleanShortcutName(s.name),
      icon: s.icon as ShortcutIcon,
      steps: (s.steps as { action: ShortcutAction; value?: unknown }[]).map((st) => ({ action: st.action, value: SHORTCUT_STEPS[st.action].kind === 'none' ? null : (st.value as number | string) })),
    })
  }
  return out
}

/** Atalho com game.on (fecha apps) ou windows.lock: o celular pede confirmação */
export const shortcutNeedsConfirm = (shortcut: { steps: readonly { action: string }[] }): boolean => shortcut.steps.some((s) => s.action === 'game.on' || s.action === 'windows.lock')

/** Id novo de 8 letras/números que não repete os de `taken` (`random` só os testes trocam) */
export function newShortcutId(taken: readonly string[], random: () => number = Math.random): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
  for (;;) {
    let id = ''
    for (let i = 0; i < 8; i++) id += alphabet[Math.floor(random() * alphabet.length) % alphabet.length]
    if (!taken.includes(id)) return id
  }
}

/** Passo novo com o valor inicial da ação */
export const newStep = (action: ShortcutAction): ShortcutStep => ({ action, value: SHORTCUT_STEPS[action].initial })

/** Texto de um passo na lista do editor; `appName` = nome do app (o AppID nunca aparece) */
export function stepText(step: ShortcutStep, appName?: string): string {
  const spec = SHORTCUT_STEPS[step.action]
  if (step.action === 'sound.volume') return `Volume em ${step.value}%`
  if (step.action === 'wait') return `Esperar ${step.value} s`
  if (step.action === 'app.open') return `Abrir ${appName || 'app (não escolhido)'}`
  return spec.label
}
