import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { requestSystemIcons } from '../lib/system-icons-ask'
import { DRIVE_EJECT_WAIT_MS, DRIVE_RESULT_MS, driveState, ejectResultState, withGhosts, type DriveEjectState, type DriveItem } from '../lib/system-icons'
import { useCan } from './use-capabilities'

// Unidades removíveis (pendrive, cartão SD): a lista do host, o andamento da ejeção de cada uma e o resultado ("Pode remover", "Em uso por algum app").
// A lista fica num lugar só: o ícone USB do dock, o menu do "^", Apps › Bandeja e a altura do menu leem a mesma
interface DrivesState {
  items: DriveItem[]
  /** resultado da ejeção por id (some depois de DRIVE_RESULT_MS) */
  results: Readonly<Record<string, DriveEjectState>>
  /** unidades que saíram da lista logo depois de "Pode remover": ficam na tela só enquanto o resultado dura */
  ghosts: DriveItem[]
}

const NO_RESULTS: Readonly<Record<string, DriveEjectState>> = {}
const NO_ITEMS: DriveItem[] = []
let state: DrivesState = { items: NO_ITEMS, results: NO_RESULTS, ghosts: NO_ITEMS }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const clearTimers = new Map<string, number>() // id -> timer que apaga o resultado
const waitTimers = new Map<string, number>() // id -> timer da ejeção sem resposta

function setResult(id: string, result: DriveEjectState | null) {
  const results = { ...state.results }
  if (result) results[id] = result
  else delete results[id]
  state = { ...state, results, ghosts: result ? state.ghosts : state.ghosts.filter((g) => g.id !== id) }
  emit()
}

// O resultado fica DRIVE_RESULT_MS na linha e some (a unidade que já saiu some junto)
function scheduleClear(id: string) {
  window.clearTimeout(clearTimers.get(id))
  clearTimers.set(
    id,
    window.setTimeout(() => {
      clearTimers.delete(id)
      setResult(id, null)
    }, DRIVE_RESULT_MS),
  )
}

onHostMessage((message) => {
  if (message.type === 'drives') {
    const items = Array.isArray(message.items) ? message.items : []
    const ids = new Set(items.map((item) => item.id))
    // quem acabou de ficar "Pode remover" e saiu da lista continua na tela até o resultado sumir
    const left = state.items.filter((item) => !ids.has(item.id) && state.results[item.id] === 'removable')
    const ghosts = [...state.ghosts.filter((g) => !ids.has(g.id)), ...left.filter((item) => !state.ghosts.some((g) => g.id === item.id))]
    state = { ...state, items, ghosts }
    emit()
  } else if (message.type === 'driveEjectResult') {
    window.clearTimeout(waitTimers.get(message.id))
    waitTimers.delete(message.id)
    const next = ejectResultState(message.ok, message.reason)
    const present = state.items.some((item) => item.id === message.id) || state.ghosts.some((g) => g.id === message.id)
    const ghosts = next === 'removable' && !present ? [...state.ghosts, { id: message.id, label: message.label, letters: [], size: null, busy: false }] : state.ghosts
    state = { ...state, results: { ...state.results, [message.id]: next }, ghosts }
    emit()
    scheduleClear(message.id)
  }
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function eject(id: string) {
  if (state.results[id] === 'ejecting') return
  window.clearTimeout(clearTimers.get(id))
  clearTimers.delete(id)
  setResult(id, 'ejecting')
  window.clearTimeout(waitTimers.get(id))
  waitTimers.set(
    id,
    window.setTimeout(() => {
      waitTimers.delete(id)
      if (state.results[id] !== 'ejecting') return
      setResult(id, 'failed') // o host não respondeu
      scheduleClear(id)
    }, DRIVE_EJECT_WAIT_MS),
  )
  send({ type: 'driveEject', id })
}

const actions = { eject }

/** items: as unidades removíveis agora (vazio sem a capacidade drives); state(item): o que a linha mostra (null = o botão Ejetar); actions.eject(id) pede ao Windows */
export function useDrives() {
  const enabled = useCan('drives')
  const snapshot = useSyncExternalStore(subscribe, () => state)

  useEffect(() => {
    if (enabled) requestSystemIcons()
  }, [enabled])

  const items = useMemo(() => (enabled ? withGhosts(snapshot.items, snapshot.ghosts) : NO_ITEMS), [enabled, snapshot.items, snapshot.ghosts])
  const stateOf = useMemo(() => (item: DriveItem) => driveState(item, snapshot.results), [snapshot.results])
  return { items, state: stateOf, actions }
}

export type DrivesApi = ReturnType<typeof useDrives>
