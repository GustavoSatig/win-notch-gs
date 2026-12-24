// Perfis › Trocar sozinho: limpeza do `profileAutoState`, textos dos códigos do host (host/profiles-auto.ps1) e as opções de monitor e rede da folha.
// Funções puras (tools/testes/perfis-auto.test.mjs). Contrato: CONTRATOS.md §2.2 e §5.3
import type { ProfileAutoState, ProfileItem, ProfileWhen, ProfileWhenChoice } from './profile-set'

export const NO_PROFILE_AUTO: ProfileAutoState = { monitors: [], networks: [], reason: null, holding: null }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

/** Os itens com id (monitor: key; rede: id), sem repetir; sem nome vale o texto neutro */
function cleanList(raw: unknown, idKey: 'key' | 'id', fallbackName: string): { id: string; name: string }[] {
  const list: { id: string; name: string }[] = []
  for (const entry of Array.isArray(raw) ? (raw as unknown[]) : []) {
    if (!isObject(entry)) continue
    const id = text(entry[idKey])
    if (id && !list.some((e) => e.id === id)) list.push({ id, name: text(entry.name) ?? fallbackName })
  }
  return list
}

export function normalizeProfileAuto(raw: unknown): ProfileAutoState {
  if (!isObject(raw)) return NO_PROFILE_AUTO
  return {
    monitors: cleanList(raw.monitors, 'key', 'Monitor').map(({ id, name }) => ({ key: id, name })),
    networks: cleanList(raw.networks, 'id', 'Rede'),
    reason: text(raw.reason),
    holding: text(raw.holding),
  }
}

const CONDITION_TEXT: Record<string, string> = { game: 'Modo Jogo', network: 'rede', monitor: 'monitor externo' }
const HOLDING_TEXT: Record<string, string> = {
  fullscreen: 'tela cheia',
  parked: 'jogo minimizado',
  ui: 'notch abrindo',
  sleep: 'notch dormindo',
  displays: 'telas mudando',
  panel: 'painel aberto',
  keyboard: 'você está digitando',
  drag: 'notch sendo movido',
  dock: 'dock abrindo',
  power: 'contagem para desligar',
  ask: 'pedido do Claude na tela',
  interval: 'acabou de trocar',
}
const own = (map: Record<string, string>, key: string): string | null => (Object.hasOwn(map, key) ? map[key] : null)
const joinAnd = (parts: string[]): string => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`)

/** Por que o perfil atual está ligado ou o que segura a troca; '' = nada a dizer. Código desconhecido (host mais novo) vira o texto genérico */
export function profileAutoStatus({ reason, holding }: ProfileAutoState): string {
  if (holding === 'network') return 'Esperando saber em que rede o PC está'
  if (holding) {
    const why = own(HOLDING_TEXT, holding)
    return why ? `Esperando para trocar: ${why}` : 'Esperando para trocar'
  }
  if (!reason) return ''
  if (reason === 'manual') return 'Ligado por você'
  if (reason === 'fallback') return 'Ligado sozinho: nenhuma condição vale agora'
  const parts = reason.split('+').map((code) => own(CONDITION_TEXT, code)).filter((t) => t !== null)
  return parts.length ? `Ligado sozinho: ${joinAnd(parts)}` : 'Ligado sozinho'
}

export const hasCondition = ({ game, monitor, network }: ProfileWhen): boolean => game || monitor !== null || network !== null

/** Resumo das condições na linha do perfil */
export function whenSummary({ when, fallback }: ProfileItem): string {
  const parts: string[] = []
  if (when.game) parts.push('Modo Jogo')
  if (when.network) parts.push(when.network.name || 'Rede')
  if (when.monitor) parts.push(when.monitor === 'any' ? 'Monitor externo' : when.monitor.name || 'Monitor')
  if (fallback) parts.push(parts.length ? 'ou quando nada casar' : 'Quando nada casar')
  return parts.length ? parts.join(' + ').replace(' + ou ', ', ou ') : 'Só quando você liga'
}

/** As condições guardadas como a tela as devolve ao host: a rede guardada vai como keep */
export const whenChoice = ({ game, monitor, network }: ProfileWhen): ProfileWhenChoice => ({
  game,
  monitor: monitor === null || monitor === 'any' ? monitor : monitor.key,
  network: network ? 'keep' : null,
})

export interface WhenOption<T> {
  /** o que vai ao host */
  value: T
  label: string
  on: boolean
  /** guardado, mas sem estar ligado agora */
  away: boolean
}

/** Nomes iguais (dois monitores do mesmo modelo) ganham número */
function numbered<T>(options: WhenOption<T>[]): WhenOption<T>[] {
  const seen = new Map<string, number>()
  return options.map((option) => {
    const n = (seen.get(option.label) ?? 0) + 1
    seen.set(option.label, n)
    return n > 1 ? { ...option, label: `${option.label} ${n}` } : option
  })
}

/** Monitor: nenhum, qualquer externo, os ligados agora e o guardado (mesmo desligado) */
export function monitorOptions({ monitor }: ProfileWhen, { monitors }: ProfileAutoState): WhenOption<ProfileWhenChoice['monitor']>[] {
  const saved = monitor !== null && monitor !== 'any' ? monitor : null
  const away = saved && !monitors.some((m) => m.key === saved.key) ? [{ value: saved.key, label: saved.name || 'Monitor', on: true, away: true }] : []
  return [
    { value: null, label: 'Nenhum', on: monitor === null, away: false },
    { value: 'any', label: 'Qualquer externo', on: monitor === 'any', away: false },
    ...numbered([...monitors.map((m) => ({ value: m.key, label: m.name, on: saved?.key === m.key, away: false })), ...away]),
  ]
}

/** Rede: nenhuma, as de agora e a guardada (mesmo longe dela) */
export function networkOptions({ network }: ProfileWhen, { networks }: ProfileAutoState): WhenOption<ProfileWhenChoice['network']>[] {
  const isSaved = (id: string) => network?.key.toLowerCase() === id.toLowerCase()
  const away = network && !networks.some((n) => isSaved(n.id)) ? [{ value: 'keep', label: network.name || 'Rede', on: true, away: true }] : []
  return [{ value: null, label: 'Nenhuma', on: network === null, away: false }, ...numbered([...networks.map((n) => ({ value: isSaved(n.id) ? 'keep' : n.id, label: n.name, on: isSaved(n.id), away: false })), ...away])]
}
