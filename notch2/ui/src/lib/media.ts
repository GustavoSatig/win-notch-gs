// Sessão de mídia do Windows (Spotify, navegador...) como o host manda
export interface MediaSession {
  id: string
  app: string
  title: string
  artist: string
  playing: boolean
  canPrev: boolean
  canNext: boolean
  /** o app deixa pular para um ponto da faixa (arrastar a onda); ausente = não (hosts antigos e o Linux) */
  canSeek?: boolean
  /** posição em segundos no instante positionAt (ms desde 1970) */
  position: number
  /** duração em segundos (0 = sem linha do tempo, ex.: live) */
  duration: number
  positionAt: number
  /** chave da capa / do ícone do app (imagens chegam à parte, mensagem "image") */
  cover: string | null
  icon: string | null
}

export type MediaAction = 'playpause' | 'next' | 'prev'

// Posição atual estimada: a última posição informada + o tempo que passou tocando
export function currentPosition(m: MediaSession, now: number) {
  if (!m.duration) return 0
  const elapsed = m.playing ? Math.max(0, (now - m.positionAt) / 1000) : 0
  return Math.min(m.duration, m.position + elapsed)
}

// 3:07 / 1:02:45
export function formatClock(seconds: number) {
  const s = Math.floor(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/** Passo das setas do teclado na onda de progresso, em segundos */
export const SEEK_STEP_S = 5

/** Posição pedida (segundos) limitada entre 0 e a duração; valor que não é número finito vira 0 */
export function clampSeek(seconds: number, duration: number): number {
  if (!Number.isFinite(seconds) || !(duration > 0)) return 0
  return Math.min(duration, Math.max(0, seconds))
}

/** Em que ponto da onda (0 a 1) o ponteiro está: `left` e `width` são da caixa da onda; sem largura, 0 */
export function seekFraction(clientX: number, left: number, width: number): number {
  if (!(width > 0) || !Number.isFinite(clientX)) return 0
  return Math.min(1, Math.max(0, (clientX - left) / width))
}

/** Posição depois de uma seta: `dir` -1 volta e 1 avança `SEEK_STEP_S`; sempre dentro da faixa */
export function stepSeek(position: number, dir: -1 | 1, duration: number): number {
  return clampSeek(position + dir * SEEK_STEP_S, duration)
}
