import { useEffect, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { applyRequest, leaveTransfer, NO_TRANSFER, NO_TRANSFER_VIEW, normalizeTransfer, receiveTransfer, type TransferJob, type TransferView } from '../lib/transfer'

// Perfis › Levar para outro PC: o último estado que o host mandou, o pedido em andamento e as escolhas da prévia.
// Fica fora do React porque a caixa de arquivo do Windows fecha o painel: a resposta chega sem a tela montada

/** Aplicar e voltar levam cerca de 1 s; sem resposta neste prazo, solta os botões e pergunta de novo. As caixas de arquivo não têm prazo */
const ANSWER_MS = 20_000

let view: TransferView = NO_TRANSFER_VIEW
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function publish(next: TransferView) {
  if (next.job === null) clearTimeout(timer)
  if (next === view) return
  view = next
  listeners.forEach((listener) => listener())
}

onHostMessage((message) => {
  if (message.type === 'settingsTransfer') publish(receiveTransfer(view, normalizeTransfer(message)))
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const getView = (): TransferView => view

export const useSettingsTransfer = (): TransferView => useSyncExternalStore(subscribe, getView)

const ask = () => send({ type: 'settingsTransfer' })

/** Só na linha da página: pede o estado ao abrir e fecha a folha ao sair */
export function useTransferPage() {
  useEffect(() => {
    ask()
    return () => publish(leaveTransfer(view))
  }, [])
}

function start(job: TransferJob) {
  publish({ ...view, job })
  clearTimeout(timer)
  if (job === 'apply' || job === 'undo')
    timer = setTimeout(() => {
      publish({ ...view, job: null })
      ask()
    }, ANSWER_MS)
}

export const openTransfer = () => publish({ ...view, open: true })

export function exportSettings() {
  if (view.job) return
  start('export')
  send({ type: 'settingsExport' })
}
export function pickSettingsFile() {
  if (view.job) return
  start('pick')
  send({ type: 'settingsImportPick' })
}
export function applyImport() {
  const { token } = view.transfer
  const { groups, turnOn } = applyRequest(view)
  if (view.job || !token || groups.length === 0) return
  start('apply')
  send({ type: 'settingsImportApply', token, groups, turnOn })
}
export function undoImport() {
  if (view.job) return
  start('undo')
  send({ type: 'settingsImportUndo' })
}

/** Desiste da prévia e volta ao começo da folha */
export function cancelImport() {
  if (view.job || view.transfer.state !== 'preview') return
  publish({ ...view, dropped: view.transfer.token, transfer: { ...NO_TRANSFER, undo: view.transfer.undo }, picked: [], turnOn: false })
  send({ type: 'settingsImportCancel' })
}
export function closeTransfer() {
  cancelImport()
  publish({ ...view, open: false })
}

export const togglePicked = (id: string) => publish({ ...view, picked: view.picked.includes(id) ? view.picked.filter((g) => g !== id) : [...view.picked, id] })
export const toggleTurnOn = () => publish({ ...view, turnOn: !view.turnOn })
