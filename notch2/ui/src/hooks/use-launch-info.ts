import { useSyncExternalStore } from 'react'
import { onHostMessage } from '../lib/bridge'
import { LAUNCH_NOTICE_MS, launchNotice, normalizeLaunchOptions, type LaunchOptions } from '../lib/button-apps'

// Avisos e opções dos botões Config., Tarefas e Captura (Central › App de cada botão).
// Guardados aqui, fora das telas: o `launchOptions` chega junto com cada notchConfig (antes de a folha abrir) e o aviso vale por alguns segundos
let options: LaunchOptions = {}
let notice: string | null = null
let noticeTimer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

onHostMessage((message) => {
  if (message.type === 'launchOptions') {
    options = normalizeLaunchOptions(message.options)
    emit()
  } else if (message.type === 'launchResult') {
    const text = launchNotice(message)
    if (!text) return
    notice = text
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => {
      notice = null
      emit()
    }, LAUNCH_NOTICE_MS)
    emit()
  }
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Programas conhecidos que o host Linux achou (vazio no Windows e em host antigo) */
export function useLaunchOptions(): LaunchOptions {
  return useSyncExternalStore(subscribe, () => options)
}

/** Aviso do último botão que não abriu o app escolhido ("ShareX não foi achado · abri o padrão"); some sozinho depois de 5 s */
export function useLaunchNotice(): string | null {
  return useSyncExternalStore(subscribe, () => notice)
}
