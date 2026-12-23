import type { ClosedItems, LayoutMode, LayoutVariants, ModuleId, NekoSettings, NotchSettings, NotchSize, OpenPanelMode, StyleSettings, UsageAlertSettings } from './settings'
import { USAGE_LEVELS } from './settings'

// Ajustes do notch pelo celular (lógica pura, testada em tools/testes/notch-remoto.test.mjs): quais chaves o celular pode mudar, o patch que sai,
// a junção de rajadas e a camada que mostra o valor novo na tela até o PC confirmar. As mesmas regras da ponte (phone/relay.js) e do host (phone-settings.ps1)

/** Módulos que o celular não liga nem desliga */
export const PHONE_MODULES_OUT: readonly ModuleId[] = ['chat', 'work']
export type PhoneModuleId = Exclude<ModuleId, 'chat' | 'work'>

/** Só estas chaves de cima saem do celular, nesta ordem (as três pontas conferem a mesma lista) */
export const PHONE_SETTINGS_KEYS = ['size', 'layout', 'variant', 'thin', 'openPanel', 'closed', 'sound', 'focusMinutes', 'meetingAlerts', 'autoQueue', 'usageAlerts', 'neko', 'style', 'modules'] as const
export type PhoneSettingsKey = (typeof PHONE_SETTINGS_KEYS)[number]

const CLOSED_KEYS: readonly (keyof ClosedItems)[] = ['mascot', 'time', 'seconds', 'media', 'limit', 'system', 'queue', 'fps', 'usage', 'agents', 'battery']
const MODULE_KEYS: readonly PhoneModuleId[] = ['claude', 'claudeDesktop', 'media', 'agenda', 'apps', 'accessories', 'docker', 'agents', 'usage', 'queue', 'printer']
const NEKO_KEYS = ['glow', 'moods', 'species', 'accessories', 'gestures']
const STYLE_KEYS = ['dockSameAsNotch', 'notch', 'dock', 'limitOnEdge']

/** O que o celular manda: só as chaves que mudaram; `closed` e `modules` levam só os itens que mudaram */
export interface PhoneSettingsPatch {
  size?: NotchSize
  layout?: LayoutMode
  variant?: LayoutVariants
  thin?: boolean
  openPanel?: OpenPanelMode
  closed?: Partial<ClosedItems>
  sound?: boolean
  focusMinutes?: 25 | 50
  meetingAlerts?: boolean
  autoQueue?: boolean
  usageAlerts?: UsageAlertSettings
  neko?: NekoSettings
  style?: StyleSettings
  modules?: Partial<Record<PhoneModuleId, boolean>>
}

/**
 * Modos que a tela Aparência oferece: Notch sempre; Dock quando o PC tem dock (ou já está nele); "Os dois" só com a capacidade dockWindow
 * (ou já ligado, para não esconder a escolha de quem está nela)
 */
export function layoutChoices(current: LayoutMode, caps: { dock: boolean; dockWindow: boolean }): { value: LayoutMode; label: string }[] {
  const out: { value: LayoutMode; label: string }[] = [{ value: 'notch', label: 'Notch' }]
  if (caps.dock || current === 'dock') out.push({ value: 'dock', label: 'Dock' })
  if (caps.dockWindow || current === 'both') out.push({ value: 'both', label: 'Os dois' })
  return out
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)

/** O que mudou entre dois conjuntos de ajustes, só nas chaves da lista (e sem chat/work); nada mudou = null */
export function settingsPatch(prev: NotchSettings, next: NotchSettings): PhoneSettingsPatch | null {
  const patch: Record<string, unknown> = {}
  for (const key of PHONE_SETTINGS_KEYS) {
    if (key === 'closed') {
      const delta: Record<string, boolean> = {}
      for (const k of CLOSED_KEYS) if (prev.closed[k] !== next.closed[k]) delta[k] = next.closed[k]
      if (Object.keys(delta).length) patch.closed = delta
    } else if (key === 'modules') {
      const delta: Record<string, boolean> = {}
      for (const k of MODULE_KEYS) if (prev.modules[k] !== next.modules[k]) delta[k] = next.modules[k]
      if (Object.keys(delta).length) patch.modules = delta
    } else if (!same(prev[key], next[key])) {
      patch[key] = next[key]
    }
  }
  return Object.keys(patch).length ? (patch as PhoneSettingsPatch) : null
}

/** Junta dois patches (o segundo vale mais); `closed` e `modules` se somam item a item */
export function mergePatch(a: PhoneSettingsPatch | null, b: PhoneSettingsPatch): PhoneSettingsPatch {
  const out: Record<string, unknown> = { ...(a ?? {}) }
  for (const [key, value] of Object.entries(b)) {
    out[key] = (key === 'closed' || key === 'modules') && isObject(out[key]) ? { ...(out[key] as object), ...(value as object) } : value
  }
  return out as PhoneSettingsPatch
}

/** Ajustes com o patch por cima, num objeto novo (o original não muda): a tela mostra o valor novo na hora */
export function applyPatch(settings: NotchSettings, patch: PhoneSettingsPatch | null): NotchSettings {
  if (!patch) return settings
  const { closed, modules, ...rest } = patch
  return {
    ...settings,
    ...rest,
    closed: closed ? { ...settings.closed, ...closed } : settings.closed,
    modules: modules ? { ...settings.modules, ...modules } : settings.modules,
  }
}

const flagsOf = (value: unknown, allowed: readonly string[]): Record<string, boolean> | null => {
  if (!isObject(value)) return null
  const out: Record<string, boolean> = {}
  for (const k of Object.keys(value)) {
    if (!allowed.includes(k) || typeof value[k] !== 'boolean') return null
    out[k] = value[k] as boolean
  }
  return out
}

const shallowOf = (value: unknown, allowed: readonly string[]): Record<string, unknown> | null => {
  if (!isObject(value)) return null
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(value)) {
    if (!allowed.includes(k)) return null
    out[k] = value[k]
  }
  return out
}

/** Valida o patch como a ponte e o host (objeto novo, nunca espalha o que veio); null = recusado. `layout` só com `confirmed` */
export function sanitizePatch(raw: unknown, confirmed: boolean): PhoneSettingsPatch | null {
  if (!isObject(raw)) return null
  const keys = Object.keys(raw)
  if (keys.length < 1 || keys.length > PHONE_SETTINGS_KEYS.length || keys.some((k) => !(PHONE_SETTINGS_KEYS as readonly string[]).includes(k))) return null
  const out: Record<string, unknown> = {}
  for (const k of keys as PhoneSettingsKey[]) {
    const v = raw[k]
    switch (k) {
      case 'size':
        if (v !== 'P' && v !== 'M' && v !== 'G') return null
        out.size = v
        break
      case 'layout':
        if ((v !== 'notch' && v !== 'dock' && v !== 'both') || !confirmed) return null
        out.layout = v
        break
      case 'variant': {
        if (!isObject(v) || Object.keys(v).length !== 2 || (v.notch !== 'neko' && v.notch !== 'strip') || (v.dock !== 'neko' && v.dock !== 'full')) return null
        out.variant = { notch: v.notch, dock: v.dock }
        break
      }
      case 'thin':
      case 'sound':
      case 'meetingAlerts':
      case 'autoQueue':
        if (typeof v !== 'boolean') return null
        out[k] = v
        break
      case 'openPanel':
        if (v !== 'hover' && v !== 'click') return null
        out.openPanel = v
        break
      case 'focusMinutes':
        if (v !== 25 && v !== 50) return null
        out.focusMinutes = v
        break
      case 'closed': {
        const c = flagsOf(v, CLOSED_KEYS)
        if (!c) return null
        out.closed = c
        break
      }
      case 'modules': {
        const m = flagsOf(v, MODULE_KEYS)
        if (!m) return null
        out.modules = m
        break
      }
      case 'usageAlerts': {
        if (!isObject(v) || Object.keys(v).length !== 2 || typeof v.on !== 'boolean' || !Array.isArray(v.levels)) return null
        const levels = v.levels as unknown[]
        if (levels.some((l, i) => !USAGE_LEVELS.includes(l as never) || levels.indexOf(l) !== i)) return null
        out.usageAlerts = { on: v.on, levels: [...levels] }
        break
      }
      case 'neko': {
        const n = shallowOf(v, NEKO_KEYS)
        if (!n) return null
        out.neko = n
        break
      }
      case 'style': {
        const s = shallowOf(v, STYLE_KEYS)
        if (!s) return null
        out.style = s
        break
      }
    }
  }
  return out as PhoneSettingsPatch
}

/** Telas do bloco "Notch do PC" no celular (Ajustes) */
export type SettingsPage = 'general' | 'look' | 'closed' | 'style' | 'neko' | 'claude' | 'modules'
export const PAGES: SettingsPage[] = ['general', 'look', 'closed', 'style', 'neko', 'claude', 'modules']
export const PAGE_TITLE: Record<SettingsPage, string> = { general: 'Geral', look: 'Aparência', closed: 'Indicadores', style: 'Estilo', neko: 'Neko', claude: 'Claude e uso', modules: 'Módulos' }
export const PAGE_DETAIL: Record<SettingsPage, string> = { general: 'Tamanho, painel, foco, reuniões', look: 'Notch ou Dock, em repouso, fino', closed: 'O que a faixa e o dock mostram', style: 'Tema, fundo, borda e brilho', neko: 'Bicho, humores, gestos, brilho', claude: 'Som, fila, avisos de uso', modules: 'Ligar e desligar partes do notch' }
