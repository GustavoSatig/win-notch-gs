import { useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { NO_PROFILES, normalizeProfiles, usableUndo, type ProfileIcon, type ProfilesState, type ProfileUndo } from '../lib/profile-set'
import { UNDO_MS } from '../lib/profiles'
import type { NotchSettings } from '../lib/settings'

// Perfis: a última lista que o host mandou e o Desfazer. Ficam fora do React porque a troca pode fechar o painel (mudou de modo) e a busca também troca:
// o Desfazer continua na página Perfis por 10 s, aberta quando for
export interface ProfilesInfo {
  profiles: ProfilesState
  /** o Desfazer que ainda vale (null = nenhum) */
  undo: ProfileUndo | null
}

let profiles = NO_PROFILES
let pending: ProfileUndo | null = null
let undoTimer: ReturnType<typeof setTimeout> | undefined
let info: ProfilesInfo = { profiles, undo: null }
const listeners = new Set<() => void>()

function publish() {
  info = { profiles, undo: usableUndo(profiles, pending) }
  listeners.forEach((listener) => listener())
}
function setUndo(next: ProfileUndo | null) {
  clearTimeout(undoTimer)
  pending = next
  if (next) undoTimer = setTimeout(() => setUndo(null), UNDO_MS)
  publish()
}

onHostMessage((message) => {
  if (message.type !== 'profiles') return
  profiles = normalizeProfiles(message)
  if (profiles.error) setUndo(null) // o pedido não valeu: não há o que desfazer
  else publish()
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export const getProfiles = (): ProfilesInfo => info

export const useProfiles = (): ProfilesInfo => useSyncExternalStore(subscribe, getProfiles)

/** Pede a lista de novo (limpa o erro do pedido anterior) */
export const askProfiles = () => send({ type: 'profiles' })

/** Liga o perfil; por 10 s dá para voltar ao de antes */
export function applyProfile(id: string) {
  if (id === profiles.active) return
  setUndo(profiles.active ? { kind: 'apply', to: id, back: profiles.active } : null)
  send({ type: 'profileApply', id })
}

/** Volta o perfil ligado para como estava ao ligar. `before`: os ajustes de agora, para o Desfazer */
export function restoreProfile(before: NotchSettings) {
  setUndo({ kind: 'restore', to: profiles.active, before })
  send({ type: 'profileRestore' })
}

/** Desfaz. Troca: liga o de antes. "Voltar como estava": devolve os ajustes que quem chamou precisa salvar */
export function undoProfile(): NotchSettings | null {
  const undo = info.undo
  setUndo(null)
  if (undo?.kind === 'apply') send({ type: 'profileApply', id: undo.back })
  return undo?.kind === 'restore' ? undo.before : null
}

/** Cria e liga. Sem `settings`, como está agora */
export function createProfile(name: string, icon: ProfileIcon, settings?: NotchSettings) {
  setUndo(null)
  send({ type: 'profileCreate', name, icon, ...(settings ? { settings } : null) })
}
export const renameProfile = (id: string, name: string, icon: ProfileIcon) => send({ type: 'profileRename', id, name, icon })
export const deleteProfile = (id: string) => send({ type: 'profileDelete', id })
