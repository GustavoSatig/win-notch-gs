// "Tempos desta abertura" (folha Conexão): quanto o app levou para ficar pronto, para o 1º resumo, para o 1º espelho e para voltar do segundo plano.
// Só números, só em memória e só na tela: nada vai à ponte, ao disco nem ao log. Serve para saber, no aparelho de verdade, se a lentidão é do nosso
// código ou do caminho até o PC (Tailscale acordando, relé). Lógica pura: o relógio entra por parâmetro nos testes.

export interface OpenTimings {
  /** ms desde que a página abriu até o código do app rodar */
  ready: number | null
  /** ms desde que a página abriu até a 1ª resposta boa do resumo */
  summary: number | null
  /** ms desde que a página abriu até o 1º lote do espelho */
  mirror: number | null
  /** ms entre voltar do segundo plano e chegar o 1º resumo novo */
  resume: number | null
}

const clock = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now())

const EMPTY: OpenTimings = { ready: null, summary: null, mirror: null, resume: null }
let state: OpenTimings = { ...EMPTY }
/** Quando a página voltou a ficar visível e ainda não chegou resumo novo */
let resumeFrom: number | null = null
const listeners = new Set<() => void>()

function set(patch: Partial<OpenTimings>): void {
  state = { ...state, ...patch }
  for (const listener of [...listeners]) listener()
}

/** O código do app começou a rodar (esta linha roda quando o pacote do app é carregado) */
export function markReady(now: number = clock()): void {
  if (state.ready === null) set({ ready: Math.max(0, now) })
}

/** 1ª resposta boa do resumo desta página (as seguintes não mudam o número) */
export function markFirstSummary(now: number = clock()): void {
  if (state.summary === null) set({ summary: Math.max(0, now) })
}

/** 1º lote do espelho desta página */
export function markFirstMirror(now: number = clock()): void {
  if (state.mirror === null) set({ mirror: Math.max(0, now) })
}

/** A página voltou do segundo plano: começa a contar até o próximo resumo */
export function markResumeStart(now: number = clock()): void {
  resumeFrom = now
}

/** Chegou um resumo: se havia uma volta em andamento, fecha a conta */
export function markResumeData(now: number = clock()): void {
  if (resumeFrom === null) return
  const took = Math.max(0, now - resumeFrom)
  resumeFrom = null
  set({ resume: took })
}

/** O que se sabe agora (o mesmo objeto até algo mudar: serve para o useSyncExternalStore) */
export function getTimings(): OpenTimings {
  return state
}

export function subscribeTimings(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Volta ao zero (só os testes) */
export function resetTimings(): void {
  state = { ...EMPTY }
  resumeFrom = null
  for (const listener of [...listeners]) listener()
}

/** 640 -> "640 ms"; 1400 -> "1,4 s"; 12500 -> "12,5 s"; null -> "—" */
export function formatTiming(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—'
  if (ms < 1000) return `${Math.round(ms)} ms`
  return `${(ms / 1000).toFixed(1).replace('.', ',')} s`
}

export interface TimingRow {
  id: 'ready' | 'summary' | 'mirror' | 'resume'
  label: string
  text: string
}

/** As linhas da folha, sempre as quatro, na mesma ordem; o que ainda não aconteceu mostra "—" */
export function timingRows(timings: OpenTimings): TimingRow[] {
  return [
    { id: 'ready', label: 'App pronto', text: formatTiming(timings.ready) },
    { id: 'summary', label: '1º resumo do PC', text: formatTiming(timings.summary) },
    { id: 'mirror', label: '1º lote do espelho', text: formatTiming(timings.mirror) },
    { id: 'resume', label: 'Última volta do segundo plano', text: formatTiming(timings.resume) },
  ]
}

markReady()
