// Tela "Rede" da aba Note, como o host manda (só com a tela aberta)

export interface CableLink {
  connected: boolean
  ip: string | null
  /** velocidade do link em Mb/s */
  speed: number | null
  /** nome da placa (ex.: "Realtek Gaming 2.5GbE Family Controller") */
  name: string
}

export interface NetworkState {
  cable: CableLink | null
  wifi: {
    available: boolean
    on: boolean
    connected: boolean
    ssid: string | null
    /** 0–100 */
    signal: number | null
    /** "5 GHz" */
    band: string | null
    ip: string | null
    speed: number | null
  }
  tailscale: { installed: boolean; connected: boolean; ip: string | null }
  /** ms; -1 = sem resposta; null = sem alvo ainda */
  ping: { internet: number | null; router: number | null }
  /** redes por perto (melhor sinal primeiro) */
  nearby: { ssid: string; signal: number; saved: boolean }[]
  /** redes salvas no Windows */
  saved: string[]
}

// "100 Mb/s", "2,5 Gb/s"
export function formatSpeed(mbps: number) {
  return mbps >= 1000 ? `${(mbps / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} Gb/s` : `${mbps} Mb/s`
}

// Velocidade máxima da placa pelo nome (2.5GbE, Gigabit); null se não dá para saber
export function cableMaxSpeed(name: string) {
  if (/2\.5\s?G/i.test(name)) return 2500
  if (/5\s?GbE/i.test(name)) return 5000
  if (/10\s?G(bE|igabit)/i.test(name)) return 10000
  if (/gigabit|GbE|\b1G\b/i.test(name)) return 1000
  return null
}

// Cor do ping: verde até 40 ms, amarelo até 100, vermelho acima ou sem resposta
export function pingColor(ms: number | null) {
  if (ms === null) return 'rgb(255 255 255 / 0.35)'
  if (ms < 0 || ms > 100) return '#F87171'
  return ms > 40 ? '#FBBF24' : '#34D399'
}
