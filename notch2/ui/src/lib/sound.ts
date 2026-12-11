// Tela "Som" da aba Note, como o host manda (só com a tela aberta)

export interface AudioDevice {
  id: string
  name: string
  default: boolean
}

export interface AudioApp {
  /** 0 = sons do sistema */
  pid: number
  name: string
  /** 0–100 */
  volume: number
  muted: boolean
  system: boolean
  /** chave da imagem do ícone (mensagem "image") */
  icon: string | null
}

export interface AudioState {
  outputs: AudioDevice[]
  inputs: AudioDevice[]
  /** microfone padrão; null sem microfone */
  mic: { volume: number; muted: boolean } | null
  apps: AudioApp[]
}

export type DeviceKind = 'headset' | 'monitor' | 'speaker' | 'mic'

// Tipo do dispositivo pelo nome (o Windows não diz de forma confiável): fone, monitor/TV ou caixa de som
export function deviceKind(name: string, input: boolean): DeviceKind {
  if (/\bfones? de ouvido|headset|headphone|earphone|buds|airpods|barracuda|kraken|hyperx|arctis|bluetooth|hands-free/i.test(name)) return 'headset'
  if (input) return 'mic'
  if (/nvidia high definition|hdmi|displayport|intel.*display|amd high definition|\btv\b/i.test(name)) return 'monitor'
  return 'speaker'
}

// "Alto-falantes (Razer Barracuda X 2.4)" -> nome principal "Razer Barracuda X 2.4" e detalhe "Alto-falantes"
export function splitDeviceName(name: string) {
  const m = /^(.+?)\s*\((.+)\)$/.exec(name)
  if (!m) return { title: name, detail: '' }
  const [, outer, inner] = m
  // "27G2G4 (NVIDIA High Definition Audio)": o de fora é o monitor
  if (/^(alto-falantes|speakers|microfone|microphone|fones de ouvido|headphones|headset|linha|line)/i.test(outer)) return { title: inner, detail: outer }
  return { title: outer, detail: inner }
}

// Teste do microfone (mensagem micTest, ~12 por segundo enquanto o teste está aberto)
export interface MicTestState {
  /** microfone aberto */
  on: boolean
  /** 0–100 (escala de -60 dB a 0 dB) */
  level: number
  recording: boolean
  /** tocando a gravação */
  playing: boolean
  /** "denied" = o Windows bloqueou o microfone para apps */
  error: string | null
}

// Medidor de pico ao vivo (mensagem audioPeaks): só o host do Windows manda, ~10 por segundo e só se mudou, com a tela Som aberta
export interface AudioPeaks {
  /** pico da saída padrão, 0–100 (escala de -60 dB a 0 dB, a mesma do teste do microfone); null se o aparelho não tem medidor */
  master: number | null
  /** pico por app; pid 0 = sons do sistema. Sessões do mesmo app já vêm somadas (o maior pico) */
  apps: { pid: number; peak: number }[]
}

const clampPeak = (value: number) => (Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 0)

/** Pico de um app (0–100). null = sem medidor ainda (nada chegou ou o host não manda, como no Linux): a barra não aparece. App fora da mensagem = 0 */
export function peakOf(peaks: AudioPeaks | null, pid: number): number | null {
  if (!peaks) return null
  const entry = peaks.apps.find((a) => a.pid === pid)
  return entry ? clampPeak(entry.peak) : 0
}

/** Pico da saída padrão (0–100); null = sem medidor */
export function masterPeakOf(peaks: AudioPeaks | null): number | null {
  if (!peaks || peaks.master === null || peaks.master === undefined) return null
  return clampPeak(peaks.master)
}

/** O que a barra mostra: mudo zera a barra (sem medidor, null, continua sem barra) */
export function shownPeak(peak: number | null, muted: boolean): number | null {
  return peak === null ? null : muted ? 0 : peak
}

export const TONE_MS = 1250 // tom de teste: esquerda (0–550 ms), pausa, direita (700–1250 ms)
export const RECORD_S = 3
