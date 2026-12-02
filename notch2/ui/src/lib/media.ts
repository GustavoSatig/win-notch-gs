// Sessão de mídia do Windows (Spotify, navegador...) como o host manda
export interface MediaSession {
  id: string
  app: string
  title: string
  artist: string
  playing: boolean
  canPrev: boolean
  canNext: boolean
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
