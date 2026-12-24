// Modelos Mínimo e Padrão. Na tela "O que aparece" cada um é um remendo (só o que mexe) e vem com o desfazer (o valor antigo das mesmas chaves);
// na aba Perfis são o ponto de partida de um perfil novo (templateSettings). Os perfis salvos são de lib/profile-set.ts.
// O desfazer fica só na memória e só devolve o que o perfil mexeu: o que se mudou depois, em outra chave, continua. Funções puras (tools/testes/itens-tela.test.mjs e perfis.test.mjs)
import { resetItems } from './surface-items'
import { DEFAULT_SETTINGS, type ClosedItems, type DockSettings, type NotchSettings } from './settings'

export type TemplateId = 'minimal' | 'default'
export const TEMPLATE_LABEL: Record<TemplateId, string> = { minimal: 'Mínimo', default: 'Padrão' }

/** O que um modelo muda nos ajustes */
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

export const profilePatch = (id: TemplateId, s: NotchSettings): ProfilePatch => (id === 'minimal' ? minimalPatch(s) : defaultPatch(s))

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

/** O que é de cada perfil salvo (o resto é sempre global). As mesmas chaves do host: $PROFILE_KEYS e $PROFILE_DOCK_KEYS em host/profiles.ps1 (perfis.test.mjs compara) */
export const PROFILE_KEYS = ['size', 'layout', 'variant', 'thin', 'openPanel', 'closed', 'surfaceItems', 'style', 'look', 'neko', 'hideTaskbar', 'sound'] as const satisfies readonly (keyof NotchSettings)[]
export const PROFILE_DOCK_KEYS = ['openApps', 'reserve', 'reserveNeko', 'status', 'date', 'thumbnails', 'notifications', 'openFirst', 'tray', 'edge', 'autoHide', 'magnify'] as const satisfies readonly (keyof DockSettings)[]

/** `base` com o que é do perfil vindo de `from`; o que é global continua o de `base` */
export const withProfileOf = (base: NotchSettings, from: NotchSettings): NotchSettings => ({ ...base, ...pick(from, PROFILE_KEYS), dock: { ...base.dock, ...pick(from.dock, PROFILE_DOCK_KEYS) } })

/** Ajustes de um perfil novo criado de um modelo: Mínimo parte de como está agora; Padrão é tudo de fábrica no que é do perfil */
export const templateSettings = (id: TemplateId, s: NotchSettings): NotchSettings => (id === 'minimal' ? applyPatch(s, minimalPatch(s)) : withProfileOf(s, DEFAULT_SETTINGS))
