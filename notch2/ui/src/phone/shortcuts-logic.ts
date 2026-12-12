// Lógica pura de "Atalhos" na PWA (testada em tools/testes/atalhos.test.mjs): lista do PC (GET /api/shortcuts), andamento e textos.
// O celular só escolhe o id (8 letras/números) que a ponte devolveu; passos, nomes de app e caminhos nunca chegam aqui.
import { SHORTCUT_ICONS, SHORTCUT_ID_RE, SHORTCUT_MAX, SHORTCUT_NAME_MAX, type ShortcutIcon } from '../lib/shortcuts'
import type { ListProblem } from './apps-logic'
import type { ShortcutProgress } from './control-logic'

export interface PhoneShortcut {
  id: string
  name: string
  icon: ShortcutIcon
  /** tem game.on (fecha apps) ou windows.lock: o celular pede confirmação */
  confirm: boolean
}
export interface ShortcutsData {
  items: PhoneShortcut[]
  problem: ListProblem | null
}

const PROBLEMS: readonly string[] = ['fechado', 'desligada', 'sem-resposta', 'host', 'jogo', 'modulo']

/** Confere o corpo de GET /api/shortcuts (a ponte pode ser de outra versão): id fora do padrão, nome vazio, ícone desconhecido e repetido saem */
export function parseShortcuts(raw: unknown): ShortcutsData | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!Array.isArray(r.items)) return null
  const items: PhoneShortcut[] = []
  const seen = new Set<string>()
  for (const entry of r.items) {
    if (items.length >= SHORTCUT_MAX) break
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    const name = typeof e.name === 'string' ? e.name.replace(/\s+/g, ' ').trim().slice(0, SHORTCUT_NAME_MAX) : ''
    if (typeof e.id !== 'string' || !SHORTCUT_ID_RE.test(e.id) || !name || seen.has(e.id)) continue
    if (typeof e.icon !== 'string' || !(SHORTCUT_ICONS as readonly string[]).includes(e.icon)) continue
    seen.add(e.id)
    items.push({ id: e.id, name, icon: e.icon as ShortcutIcon, confirm: e.confirm === true })
  }
  const problem = typeof r.problem === 'string' && PROBLEMS.includes(r.problem) ? (r.problem as ListProblem) : null
  return { items, problem }
}

/** "Modo trabalho · passo 2 de 4" (rodando) ou o motivo da parada */
export function progressText(name: string, p: ShortcutProgress): string {
  if (p.error) return `${name}: ${SHORTCUT_STOP_TEXT[p.error]} (passo ${p.step} de ${p.total})`
  if (p.done) return `${name}: pronto`
  return `${name} · passo ${p.step} de ${p.total}`
}

/** Por que o atalho parou no meio */
export const SHORTCUT_STOP_TEXT: Record<NonNullable<ShortcutProgress['error']>, string> = {
  falhou: 'parou (um passo não deu certo, por exemplo um app que não está mais no PC)',
  jogo: 'parou: no Modo Jogo só valem mídia, volume e esperar',
  modulo: 'parou: este PC não tem o recurso de um dos passos',
}

/** O atalho `id` está rodando agora? (o state.get guarda o fim por 5 s, com done: true) */
export const isRunning = (p: ShortcutProgress | null, id: string): boolean => p !== null && p.id === id && p.error === null && !p.done
/** Algum atalho está rodando agora? (um por vez no PC) */
export const anyRunning = (p: ShortcutProgress | null): boolean => p !== null && p.error === null && !p.done

export const confirmTitle = (name: string): string => `Rodar "${name}"?`
export const CONFIRM_TEXT = 'Este atalho liga o Modo Jogo (fecha apps) ou bloqueia o Windows. Rodar mesmo?'
