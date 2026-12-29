import { createContext, useContext, useLayoutEffect } from 'react'

// A aba Controle (PC) abre na altura do que está à mostra. Cada peça (coluna da esquerda, da direita, folhas abertas, edição) conta a sua parte por aqui e o DevicePanel junta.
// `number` = altura do conteúdo da peça (px); `null` = esta peça pede a altura cheia (edição, folha aberta); `undefined` = a peça não conta (saiu ou não se aplica)

export type ContentValue = number | null | undefined
export type ContentReport = (key: string, value: ContentValue) => void

/** Quem junta as partes (o DevicePanel provê). Fora dele (celular) não há quem ouça */
export const ControlHeightContext = createContext<ContentReport | null>(null)

/** Conta a parte desta peça (antes de a tela aparecer: layout effect). Fora do provedor não faz nada */
export function useReportContent(key: string, value: ContentValue): void {
  const report = useContext(ControlHeightContext)
  useLayoutEffect(() => {
    report?.(key, value)
    return () => report?.(key, undefined)
  }, [report, key, value])
}
