// Bateria do celular no notch (lógica sem React, testada em tools/testes/phone.test.mjs): lê a bateria do aparelho com `navigator.getBattery()` e manda a leitura
// a cada note do painel que tem token. O app só lê com ele aberto (a API não existe em service worker): manda ao abrir, ao voltar para a tela, quando o nível
// ou a tomada mudam com a tela visível e ao sair da tela. Falha de envio é ignorada (não conta na saúde da conexão); 404 = ponte antiga, não tenta mais neste note.

export interface BatteryReading {
  /** inteiro de 0 a 100 */
  level: number
  charging: boolean
}

export interface BatteryManagerLike {
  /** 0 a 1 */
  level: number
  charging: boolean
  addEventListener(type: 'levelchange' | 'chargingchange', listener: () => void): void
  removeEventListener(type: 'levelchange' | 'chargingchange', listener: () => void): void
}
export interface BatteryNavigator {
  getBattery?: () => Promise<BatteryManagerLike>
}
export interface BatteryDocument {
  visibilityState: string
  addEventListener(type: 'visibilitychange', listener: () => void): void
  removeEventListener(type: 'visibilitychange', listener: () => void): void
}

/** 'ok' guardou · 'old' a ponte não tem a rota (404): não tenta de novo · 'fail' qualquer outra coisa (ignorada) */
export type BatterySendResult = 'ok' | 'old' | 'fail'

/** Nível do navegador (0.62) e tomada -> leitura (62), ou null se o valor não serve */
export function toReading(level: unknown, charging: unknown): BatteryReading | null {
  if (typeof level !== 'number' || !Number.isFinite(level) || level < 0 || level > 1) return null
  if (typeof charging !== 'boolean') return null
  return { level: Math.round(level * 100), charging }
}

/**
 * O núcleo: `start` pede a bateria (se o navegador tem) e passa a mandar; `stop` solta tudo. `setTargets` troca a lista de notes sem perder quem já é "ponte antiga".
 * `send` é o envio de um note (o app usa phone-api.sendBattery); `keepalive` é verdadeiro só no envio ao sair da tela.
 */
export function createBatteryReporter<T extends { id: string }>(deps: {
  nav: BatteryNavigator
  doc: BatteryDocument
  send: (target: T, reading: BatteryReading, keepalive: boolean) => Promise<BatterySendResult>
}) {
  let targets: readonly T[] = []
  let wanted = false
  let manager: BatteryManagerLike | null = null
  let started = false
  /** notes cuja ponte respondeu 404: valem até recarregar a página */
  const old = new Set<string>()

  const visible = () => deps.doc.visibilityState === 'visible'

  const report = (keepalive: boolean) => {
    if (!wanted || !manager) return
    const reading = toReading(manager.level, manager.charging)
    if (!reading) return
    for (const target of targets) {
      if (old.has(target.id)) continue
      deps
        .send(target, reading, keepalive)
        .then((result) => {
          if (result === 'old') old.add(target.id)
        })
        .catch(() => {})
    }
  }
  const onChange = () => {
    if (visible()) report(false)
  }
  const onVisibility = () => report(!visible())

  return {
    start() {
      if (wanted || typeof deps.nav.getBattery !== 'function') return
      wanted = true
      deps.doc.addEventListener('visibilitychange', onVisibility)
      deps.nav
        .getBattery()
        .then((next) => {
          if (!wanted) return
          manager = next
          next.addEventListener('levelchange', onChange)
          next.addEventListener('chargingchange', onChange)
          started = true
          if (visible()) report(false)
        })
        .catch(() => {
          // sem permissão (ou o navegador recusou): sem bateria, nada mais
        })
    },
    stop() {
      if (!wanted) return
      wanted = false
      deps.doc.removeEventListener('visibilitychange', onVisibility)
      if (manager && started) {
        manager.removeEventListener('levelchange', onChange)
        manager.removeEventListener('chargingchange', onChange)
      }
      manager = null
      started = false
    },
    /** Lista de notes de agora; um note novo recebe a leitura na hora (se a tela está visível) */
    setTargets(next: readonly T[]) {
      const known = new Set(targets.map((t) => t.id))
      const added = next.some((t) => !known.has(t.id))
      targets = next
      if (added && wanted && visible()) report(false)
    },
    /** Notes que a ponte antiga já recusou (para os testes) */
    get oldIds() {
      return [...old]
    },
  }
}
