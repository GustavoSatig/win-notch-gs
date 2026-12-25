// Aviso das teclas de volume e mudo: o que a barra do notch mostra. Funções puras (rodam também no node --test).

/** Resultado de uma tecla de volume ou da roda do mouse no notch (mensagem keyOsd do host) */
export interface KeyOsdInfo {
  /** volume: as teclas + e -; mute: a tecla de mudo; mic: o mudo do microfone (atalho ou comando; o texto vem de micNoticeText); game: o atalho do Modo Jogo (o texto vem de gameKeyText) */
  kind: 'volume' | 'mute' | 'mic' | 'game'
  /** volume 0 a 100 */
  value: number
  muted: boolean
  /** só kind mic: o Windows não tem microfone (muted fica false e o aviso diz "Sem microfone") */
  noMic?: boolean
  /** só kind game: 1º aperto (ask, "aperte de novo") ou 2º (start, ligando) e quantos apps o Modo Jogo fecha, no máximo */
  game?: GameKeyInfo
  /** wheel: a mudança veio da roda do mouse em cima do notch (a barra não fica mais estreita que a faixa); ausente = tecla */
  source?: 'wheel'
  /** conta as vezes que o aviso foi mostrado: tecla repetida reinicia o tempo na tela */
  seq: number
}

/** Quanto o aviso fica na tela depois da última tecla */
export const KEY_OSD_MS = 1500

/** Atalho do Modo Jogo (Ctrl+Alt+J, dois apertos): o que o host mandou em gameKey */
export interface GameKeyInfo {
  phase: 'ask' | 'start'
  apps: number
}

/** O aviso do 1º aperto fica 5 s, o mesmo tempo que o host espera o 2º; o do 2º ("Ligando…") fica o tempo normal */
export const GAME_KEY_ASK_MS = 5000
export const GAME_KEY_START_MS = KEY_OSD_MS

/** Quanto este aviso fica na tela depois da última mensagem (o do atalho do Modo Jogo tem tempo próprio) */
export function keyOsdMs(info: Pick<KeyOsdInfo, 'kind' | 'game'>): number {
  if (info.kind !== 'game') return KEY_OSD_MS
  return info.game?.phase === 'ask' ? GAME_KEY_ASK_MS : GAME_KEY_START_MS
}

/** O aviso do atalho do Modo Jogo a partir da mensagem gameKey (null = fase que esta versão não conhece: não mostra nada). `seq` é o do aviso anterior */
export function gameKeyOsd(message: { phase: unknown; apps: unknown }, prevSeq = 0): KeyOsdInfo | null {
  if (message.phase !== 'ask' && message.phase !== 'start') return null
  return { kind: 'game', value: 0, muted: false, game: { phase: message.phase, apps: gameKeyApps(message.apps) }, seq: prevSeq + 1 }
}

/** Quantidade de apps como número inteiro de 0 para cima (valor estranho vira 0) */
export const gameKeyApps = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0)

/**
 * Texto do aviso do atalho do Modo Jogo. Cartão (300 x 46): duas linhas. Faixa do painel aberto (260 x 30, `compact`): uma linha curta.
 * O número de apps é "até": soma das duas listas salvas, e app que não está aberto não conta como fechado.
 */
export function gameKeyText(game: GameKeyInfo, compact = false): { title: string; detail: string | null } {
  if (game.phase === 'start') return { title: 'Ligando o Modo Jogo…', detail: null }
  if (compact) return { title: 'De novo liga o Modo Jogo', detail: null }
  const apps = gameKeyApps(game.apps)
  const closes = apps === 0 ? '' : apps === 1 ? ' · fecha 1 app' : ` · fecha até ${apps} apps`
  return { title: 'Aperte de novo para ligar o Modo Jogo', detail: `Ctrl+Alt+J${closes}` }
}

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
