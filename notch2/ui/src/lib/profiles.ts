// Perfis da tela "O que aparece": Mínimo e Padrão. Cada um é um remendo (só o que mexe) e vem com o desfazer (o valor antigo das mesmas chaves).
// O desfazer fica só na memória e só devolve o que o perfil mexeu: o que se mudou depois, em outra chave, continua. Funções puras (tools/testes/itens-tela.test.mjs)
import { resetItems } from './surface-items'
import { DEFAULT_SETTINGS, type ClosedItems, type DockSettings, type NotchSettings } from './settings'

export type ProfileId = 'minimal' | 'default'

/** O que um perfil muda nos ajustes */
export interface ProfilePatch {
  layout?: NotchSettings['layout']
  variant?: NotchSettings['variant']
  thin?: boolean
  closed?: Partial<ClosedItems>
  dock?: Partial<DockSettings>
  surfaceItems?: NotchSettings['surfaceItems']
}

/** Quanto tempo o Desfazer fica à vista */
export const UNDO_MS = 10_000

const ITEM_KEYS = ['mascot', 'time', 'media', 'limit', 'system', 'queue', 'fps', 'usage', 'agents', 'battery'] as const satisfies readonly (keyof ClosedItems)[]
const DOCK_ITEM_KEYS = ['tray', 'status', 'date'] as const satisfies readonly (keyof DockSettings)[]
const pick = <T extends object, K extends keyof T>(from: T, keys: readonly K[]): Pick<T, K> => Object.fromEntries(keys.map((k) => [k, from[k]])) as Pick<T, K>

/** Mínimo: o notch no topo com só o Neko e a hora (na faixa, sem o Modo fino, senão nenhum dos dois apareceria) */
export function minimalPatch(s: NotchSettings): ProfilePatch {
  return {
    layout: 'notch',
    variant: { ...s.variant, notch: 'strip' },
    thin: false,
    closed: { ...Object.fromEntries(ITEM_KEYS.map((k) => [k, false])), mascot: true, time: true },
    surfaceItems: resetItems(s.surfaceItems, 'notch', 'notch'),
  }
}

/** Padrão: itens e ordem de fábrica do modo atual (em "Os dois" só as listas dele; o resto das chaves é de Só notch e Só dock) */
export function defaultPatch(s: NotchSettings): ProfilePatch {
  if (s.layout === 'both') return { surfaceItems: resetItems(s.surfaceItems, 'both') }
  const closed = pick(DEFAULT_SETTINGS.closed, ITEM_KEYS)
  if (s.layout === 'notch') return { closed, surfaceItems: resetItems(s.surfaceItems, 'notch', 'notch') }
  return { closed, dock: pick(DEFAULT_SETTINGS.dock, DOCK_ITEM_KEYS), surfaceItems: resetItems(s.surfaceItems, 'dock', 'dock') }
}

export const profilePatch = (id: ProfileId, s: NotchSettings): ProfilePatch => (id === 'minimal' ? minimalPatch(s) : defaultPatch(s))

/** Aplica o remendo (closed e dock entram por cima, chave a chave) */
export function applyPatch(s: NotchSettings, patch: ProfilePatch): NotchSettings {
  return {
    ...s,
    ...(patch.layout !== undefined ? { layout: patch.layout } : null),
    ...(patch.variant !== undefined ? { variant: patch.variant } : null),
    ...(patch.thin !== undefined ? { thin: patch.thin } : null),
    ...(patch.surfaceItems !== undefined ? { surfaceItems: patch.surfaceItems } : null),
    closed: patch.closed ? { ...s.closed, ...patch.closed } : s.closed,
    dock: patch.dock ? { ...s.dock, ...patch.dock } : s.dock,
  }
}

/** O remendo que desfaz este: o valor que `s` tem hoje em cada chave que o remendo toca */
export function inversePatch(s: NotchSettings, patch: ProfilePatch): ProfilePatch {
  const out: ProfilePatch = {}
  if (patch.layout !== undefined) out.layout = s.layout
  if (patch.variant !== undefined) out.variant = s.variant
  if (patch.thin !== undefined) out.thin = s.thin
  if (patch.surfaceItems !== undefined) out.surfaceItems = s.surfaceItems
  if (patch.closed) out.closed = pick(s.closed, Object.keys(patch.closed) as (keyof ClosedItems)[])
  if (patch.dock) out.dock = pick(s.dock, Object.keys(patch.dock) as (keyof DockSettings)[])
  return out
}
