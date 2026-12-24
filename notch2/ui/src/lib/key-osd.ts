// Aviso das teclas de volume e mudo: o que a barra do notch mostra. Funções puras (rodam também no node --test).

/** Resultado de uma tecla de volume ou da roda do mouse no notch (mensagem keyOsd do host) */
export interface KeyOsdInfo {
  /** volume: as teclas + e -; mute: a tecla de mudo; mic: o mudo do microfone (atalho ou comando; o texto vem de micNoticeText) */
  kind: 'volume' | 'mute' | 'mic'
  /** volume 0 a 100 */
  value: number
  muted: boolean
  /** só kind mic: o Windows não tem microfone (muted fica false e o aviso diz "Sem microfone") */
  noMic?: boolean
  /** wheel: a mudança veio da roda do mouse em cima do notch (a barra não fica mais estreita que a faixa); ausente = tecla */
  source?: 'wheel'
  /** conta as vezes que o aviso foi mostrado: tecla repetida reinicia o tempo na tela */
  seq: number
}

/** Quanto o aviso fica na tela depois da última tecla */
export const KEY_OSD_MS = 1500

/** Volume dentro de 0 a 100 (o host manda inteiro, mas valor estranho não quebra a barra) */
export const clampPercent = (value: number): number => (Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : 0)

/** Ícone da barra: mudo, sem som, baixo ou alto */
export type KeyOsdIcon = 'muted' | 'off' | 'low' | 'high'
export function osdIcon(info: Pick<KeyOsdInfo, 'value' | 'muted'>): KeyOsdIcon {
  if (info.muted) return 'muted'
  const value = clampPercent(info.value)
  if (value === 0) return 'off'
  return value < 50 ? 'low' : 'high'
}

/** Texto à direita da barra: "Mudo" ou o número */
export function osdLabel(info: Pick<KeyOsdInfo, 'value' | 'muted'>): string {
  return info.muted ? 'Mudo' : String(clampPercent(info.value))
}

/** Largura do preenchimento da barra (0 a 100; mudo = barra vazia) */
export function osdFill(info: Pick<KeyOsdInfo, 'value' | 'muted'>): number {
  return info.muted ? 0 : clampPercent(info.value)
}
