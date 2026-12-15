// Configurações rápidas da aba Controle (Modo avião, Hotspot e Projetar), como o host manda (só com a aba na tela)

export type HotspotReason = 'noInternet' | 'policy' | 'hardware' | 'wifiOff' | 'failed'
/** Só esta tela, Duplicar, Estender, Só a segunda */
export type DisplayMode = 'internal' | 'clone' | 'extend' | 'external'

export interface QuickState {
  airplane: { available: boolean; on: boolean }
  hotspot: {
    available: boolean
    on: boolean
    /** ligando, desligando ou trocando */
    busy: boolean
    /** por que não dá, ou o que deu errado agora há pouco */
    reason: HotspotReason | null
    ssid: string | null
    clients: number
    max: number
  }
  /** available = 2 telas ou mais */
  display: { available: boolean; mode: DisplayMode | null; busy: boolean }
}

export const DISPLAY_MODES: { mode: DisplayMode; label: string }[] = [
  { mode: 'internal', label: 'Só esta tela' },
  { mode: 'clone', label: 'Duplicar' },
  { mode: 'extend', label: 'Estender' },
  { mode: 'external', label: 'Só a segunda' },
]

export const DISPLAY_UNAVAILABLE = 'Só uma tela ligada'

/** Nome curto do modo para o detalhe da pílula (a coluna tem uns 55 px de texto: 'Só esta tela' não cabe) */
export const DISPLAY_SHORT: Record<DisplayMode, string> = { internal: 'Esta tela', clone: 'Duplicar', extend: 'Estender', external: '2ª tela' }

export function displayLabel(mode: DisplayMode | null): string {
  return DISPLAY_MODES.find((m) => m.mode === mode)?.label ?? 'Projetar'
}

const HOTSPOT_REASON_TEXT: Record<HotspotReason, string> = {
  noInternet: 'Sem internet para compartilhar',
  policy: 'Bloqueado pela política do Windows',
  hardware: 'A placa de rede não permite agora',
  wifiOff: 'Ligue o Wi-Fi para compartilhar',
  failed: 'Não deu para trocar o hotspot',
}

export const hotspotReasonText = (reason: HotspotReason): string => HOTSPOT_REASON_TEXT[reason]

/** Texto ao lado do nome no botão do Hotspot: conectados/máximo com a zona ligada; vazio nos outros casos (ocupado mostra o ícone girando) */
export function hotspotInline(hotspot: QuickState['hotspot'] | null): string {
  if (!hotspot || hotspot.busy || !hotspot.on) return ''
  return hotspot.max > 0 ? `${hotspot.clients}/${hotspot.max}` : `${hotspot.clients}`
}

/** Resposta na hora, antes do host confirmar (a próxima mensagem do host vale mais) */
export const withAirplane = (state: QuickState, on: boolean): QuickState => ({ ...state, airplane: { ...state.airplane, on } })
export const withHotspot = (state: QuickState, on: boolean): QuickState => ({ ...state, hotspot: { ...state.hotspot, on, busy: true, reason: null } })
export const withDisplayBusy = (state: QuickState): QuickState => ({ ...state, display: { ...state.display, busy: true } })

/** Tira o que o host mandou de formato inesperado (host antigo ou mensagem quebrada): devolve null se não dá para usar */
export function parseQuick(raw: unknown): QuickState | null {
  if (!raw || typeof raw !== 'object') return null
  const m = raw as Record<string, unknown>
  const air = m.airplane as Record<string, unknown> | undefined
  const hot = m.hotspot as Record<string, unknown> | undefined
  const dis = m.display as Record<string, unknown> | undefined
  if (!air || !hot || !dis) return null
  const mode = dis.mode
  const reason = hot.reason
  return {
    airplane: { available: air.available === true, on: air.on === true },
    hotspot: {
      available: hot.available === true,
      on: hot.on === true,
      busy: hot.busy === true,
      reason: typeof reason === 'string' && reason in HOTSPOT_REASON_TEXT ? (reason as HotspotReason) : null,
      ssid: typeof hot.ssid === 'string' && hot.ssid ? hot.ssid : null,
      clients: typeof hot.clients === 'number' ? hot.clients : 0,
      max: typeof hot.max === 'number' ? hot.max : 0,
    },
    display: {
      available: dis.available === true,
      mode: DISPLAY_MODES.some((d) => d.mode === mode) ? (mode as DisplayMode) : null,
      busy: dis.busy === true,
    },
  }
}
