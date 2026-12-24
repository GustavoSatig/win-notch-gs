// Perfis do notch (Ajustes › Aparência › Perfis): conjuntos de ajustes que se trocam de uma vez. Quem guarda e troca é o host (host/profiles.ps1);
// aqui ficam os tipos, a limpeza do que ele manda e as regras do nome. Contrato: CONTRATOS.md §2.2 e §5.3. Funções puras (tools/testes/perfis.test.mjs)
import { Briefcase, Gamepad2, House, Monitor, Moon, Star, type LucideIcon } from 'lucide-react'
import type { LayoutMode, NotchSettings } from './settings'

export const PROFILE_ICON_IDS = ['home', 'briefcase', 'gamepad', 'moon', 'monitor', 'star'] as const
export type ProfileIcon = (typeof PROFILE_ICON_IDS)[number]
/** Desenho e nome (para a dica) de cada ícone */
export const PROFILE_ICONS: Record<ProfileIcon, { label: string; icon: LucideIcon }> = {
  home: { label: 'Casa', icon: House },
  briefcase: { label: 'Trabalho', icon: Briefcase },
  gamepad: { label: 'Jogo', icon: Gamepad2 },
  moon: { label: 'Noite', icon: Moon },
  monitor: { label: 'Monitor', icon: Monitor },
  star: { label: 'Estrela', icon: Star },
}
export const DEFAULT_PROFILE_ICON: ProfileIcon = 'star'

export const PROFILE_MAX = 8
export const PROFILE_NAME_MAX = 24

/** Alvo de uma condição de troca (monitor ou rede) */
export interface ProfileTarget {
  key: string
  name: string
}
/** Quando o perfil liga sozinho (parte 3): todas as condições marcadas têm de valer */
export interface ProfileWhen {
  game: boolean
  /** any = qualquer monitor externo */
  monitor: null | 'any' | ProfileTarget
  network: null | ProfileTarget
}
export interface ProfileItem {
  id: string
  name: string
  icon: ProfileIcon
  /** modo dele (no ligado, o de agora) */
  layout: LayoutMode
  /** usado quando nenhuma condição casa */
  fallback: boolean
  when: ProfileWhen
}
/** Por que o último pedido não valeu: nome vazio, comprido ou repetido | já são 8 | o perfil não existe */
export type ProfileError = 'name' | 'limit' | 'missing'
export interface ProfilesState {
  /** id do ligado; '' sem perfis */
  active: string
  /** os ajustes de agora diferem de como o perfil estava ao ligar */
  changed: boolean
  max: number
  error: ProfileError | null
  items: ProfileItem[]
}
export const NO_PROFILES: ProfilesState = { active: '', changed: false, max: PROFILE_MAX, error: null, items: [] }

/** O que o host manda para a tela "Trocar sozinho" (parte 3) */
export interface ProfileAutoState {
  monitors: { key: string; name: string }[]
  networks: { id: string; name: string }[]
  /** por que o perfil atual foi ligado */
  reason: string | null
  /** o que está segurando a troca agora */
  holding: string | null
}
/** O que a tela "Trocar sozinho" manda: monitor pela chave; rede: keep = mantém a guardada */
export interface ProfileWhenChoice {
  game: boolean
  monitor: null | 'any' | (string & {})
  network: null | 'keep' | (string & {})
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function normalizeTarget(raw: unknown): ProfileTarget | null {
  if (!isObject(raw) || typeof raw.key !== 'string' || !raw.key) return null
  return { key: raw.key, name: typeof raw.name === 'string' ? raw.name : '' }
}

/** A mensagem `profiles` limpa: item sem id ou nome sai; o que faltar fica no valor neutro */
export function normalizeProfiles(raw: unknown): ProfilesState {
  if (!isObject(raw)) return NO_PROFILES
  const items: ProfileItem[] = []
  for (const entry of Array.isArray(raw.items) ? (raw.items as unknown[]) : []) {
    if (!isObject(entry) || typeof entry.id !== 'string' || !entry.id || typeof entry.name !== 'string' || !entry.name) continue
    if (items.some((p) => p.id === entry.id)) continue
    const when = isObject(entry.when) ? entry.when : {}
    items.push({
      id: entry.id,
      name: entry.name,
      icon: PROFILE_ICON_IDS.find((i) => i === entry.icon) ?? DEFAULT_PROFILE_ICON,
      layout: entry.layout === 'dock' || entry.layout === 'both' ? entry.layout : 'notch',
      fallback: entry.fallback === true,
      when: { game: when.game === true, monitor: when.monitor === 'any' ? 'any' : normalizeTarget(when.monitor), network: normalizeTarget(when.network) },
    })
  }
  const active = items.some((p) => p.id === raw.active) ? (raw.active as string) : ''
  return {
    active,
    changed: active !== '' && raw.changed === true,
    max: typeof raw.max === 'number' && raw.max >= 1 ? raw.max : PROFILE_MAX,
    error: raw.error === 'name' || raw.error === 'limit' || raw.error === 'missing' ? raw.error : null,
    items,
  }
}

export const activeProfile = (state: ProfilesState): ProfileItem | null => state.items.find((p) => p.id === state.active) ?? null

export const PROFILE_LAYOUT_LABEL: Record<LayoutMode, string> = { notch: 'Só notch', dock: 'Só dock', both: 'Os dois' }

/** Nome como vai ao host: sem caractere de controle, espaços juntos, até 24 */
export const cleanProfileName = (value: string): string => value.replace(/[\p{Cc}\s]+/gu, ' ').trim().slice(0, PROFILE_NAME_MAX).trim()

/** O perfil com este nome (sem diferenciar maiúsculas, como o host); `exceptId`: o próprio, ao renomear */
export const profileNamed = (items: ProfileItem[], name: string, exceptId = ''): ProfileItem | null => items.find((p) => p.id !== exceptId && p.name.toLowerCase() === name.toLowerCase()) ?? null

export const PROFILE_ERROR_TEXT: Record<ProfileError, string> = {
  name: 'O nome não valeu: precisa ter de 1 a 24 letras e não pode repetir.',
  limit: 'Limite de perfis: apague um para criar outro.',
  missing: 'Esse perfil não existe mais.',
}
export const NAME_USED_TEXT = 'Já existe um perfil com esse nome.'

/** Desfazer da última troca (liga o de antes) ou do "Voltar como estava" (devolve os ajustes de antes). `to`: o perfil em que ele vale */
export type ProfileUndo = { kind: 'apply'; to: string; back: string } | { kind: 'restore'; to: string; before: NotchSettings }

/** O Desfazer só vale com o perfil dele ainda ligado (outra troca, até automática, o tira) e com o de antes ainda na lista */
export function usableUndo(state: ProfilesState, undo: ProfileUndo | null): ProfileUndo | null {
  if (!undo || state.active !== undo.to) return null
  return undo.kind === 'apply' && !state.items.some((p) => p.id === undo.back) ? null : undo
}
