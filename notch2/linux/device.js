// @ts-check
'use strict'
// Aba Note: junta brilho, volume, Wi-Fi/cabo, Bluetooth e os números do sistema nas mensagens controls e system
// (formato de ui/src/lib/device.ts), e trata os controles (brightness, volume, mute, radio, launch).
// Só lê com a aba na tela (deviceWatch): a cada 2 s; brilho, Wi-Fi, cabo e Bluetooth a cada 3 leituras (são mais lentos).
// Chip do notch fechado (miniSystem): a cada 3 s, só com o item "sistema" ligado nos Ajustes.
// Do Windows e fora daqui: modo Avell, modo de energia e layout de teclado (a interface os esconde pelas capacidades).
// Modo Jogo: só o estado (game.js); busy é sempre false (no Linux não há script rodando).

const DEVICE_MS = 2000
const SLOW_EVERY = 3
const MINI_MS = 3000
const SOON_MS = 700

/**
 * @param {{ send: (m: object) => void, log: (m: string) => void,
 *           brightness: ReturnType<typeof import('./brightness').createBrightness>, audio: ReturnType<typeof import('./audio').createAudio>,
 *           network: ReturnType<typeof import('./network').createNetwork>, bluetooth: ReturnType<typeof import('./bluetooth').createBluetooth>,
 *           system: ReturnType<typeof import('./system').createSystem>, launch: (target: unknown) => boolean, gameOn?: () => boolean }} deps
 */
function createDevice({ send, log, brightness, audio, network, bluetooth, system, launch, gameOn = () => false }) {
  /** @type {NodeJS.Timeout | null} */ let timer = null
  /** @type {NodeJS.Timeout | null} */ let miniTimer = null
  /** @type {NodeJS.Timeout | null} */ let soonTimer = null
  let tick = 0
  /** o que a interface pediu (vale mesmo com o timer parado pelo sono) */
  let watchWanted = false
  let miniWanted = false
  /** sono profundo (tela cheia na tela do notch): sem leitura periódica; a saída religa o que estava pedido */
  let sleeping = false
  /** valores lentos guardados entre as leituras */
  /** @type {{ brightness: number | null, wifi: { available: boolean, on: boolean, name: string | null }, cable: { connected: boolean, speed: number | null }, bluetooth: { available: boolean, on: boolean } }} */
  const slow = { brightness: null, wifi: { available: false, on: false, name: null }, cable: { connected: false, speed: null }, bluetooth: { available: false, on: false } }

  async function readSlow() {
    slow.brightness = brightness.read()
    const [net, bt] = await Promise.all([network.controls().catch(() => null), bluetooth.radio().catch(() => null)])
    if (net) { slow.wifi = net.wifi; slow.cable = net.cable }
    if (bt) slow.bluetooth = bt
  }

  /** Mensagem controls @param {boolean} [full] relê também as partes lentas */
  async function sendControls(full = false) {
    try {
      if (full) await readSlow()
      const v = await audio.controls()
      send({
        type: 'controls',
        brightness: slow.brightness,
        volume: v.volume,
        muted: v.muted,
        wifi: slow.wifi,
        cable: slow.cable,
        bluetooth: slow.bluetooth,
        gameMode: { on: gameOn(), busy: false },
        avell: null,
        powerMode: null,
        keyboard: null,
      })
    } catch (e) { log(`Controles: ${e}`) }
  }

  async function sendSystem(waitGpu = false) {
    try { send(await system.stats({ waitGpu })) } catch (e) { log(`Sistema: ${e}`) }
  }

  /** Pouco depois de uma ação: relê tudo (o rádio leva um instante) */
  function soon() {
    if (soonTimer) clearTimeout(soonTimer)
    soonTimer = setTimeout(() => { soonTimer = null; sendControls(true) }, SOON_MS)
  }

  /** Aba Note na tela? @param {boolean} on */
  function setWatch(on) {
    watchWanted = on
    if (!on) { if (timer) { clearInterval(timer); timer = null } return }
    if (sleeping) return
    system.primeCpu()
    tick = 0
    sendControls(true)
    sendSystem(true)
    if (!timer) {
      timer = setInterval(() => {
        tick++
        sendSystem()
        sendControls(tick % SLOW_EVERY === 0)
      }, DEVICE_MS)
    }
  }

  /** Chip CPU/RAM do notch fechado @param {boolean} on */
  function setMini(on) {
    miniWanted = on
    if (!on) { if (miniTimer) { clearInterval(miniTimer); miniTimer = null } return }
    if (miniTimer || sleeping) return
    system.primeCpu()
    miniTimer = setInterval(() => { try { send(system.mini()) } catch (e) { log(`Mini sistema: ${e}`) } }, MINI_MS)
  }

  /** Controles da aba Note (valores conferidos aqui; a interface não manda comando livre) @param {any} msg */
  async function handle(msg) {
    try {
      switch (msg.type) {
        case 'deviceWatch': setWatch(Boolean(msg.on)); break
        case 'brightness':
          if (await brightness.set(Number(msg.value))) slow.brightness = brightness.read()
          break
        case 'volume': await audio.setVolume(Number(msg.value)); break
        case 'mute': await audio.setMute(Boolean(msg.on)); await sendControls(); break
        case 'radio':
          if (msg.kind === 'bluetooth') await bluetooth.setRadio(Boolean(msg.on))
          else if (msg.kind === 'wifi') await network.setRadio(Boolean(msg.on))
          soon()
          break
        case 'launch': launch(msg.target); break
      }
    } catch (e) { log(`Controles (${msg.type}): ${e}`) }
  }

  /** Sono profundo: para os timers (o que a interface pediu fica guardado); ao acordar, religa e relê na hora @param {boolean} on */
  function setSleeping(on) {
    if (on === sleeping) return
    sleeping = on
    if (on) {
      if (timer) { clearInterval(timer); timer = null }
      if (miniTimer) { clearInterval(miniTimer); miniTimer = null }
      if (soonTimer) { clearTimeout(soonTimer); soonTimer = null }
      return
    }
    if (watchWanted) setWatch(true)
    if (miniWanted) setMini(true)
  }

  function stop() {
    setWatch(false)
    setMini(false)
    if (soonTimer) { clearTimeout(soonTimer); soonTimer = null }
  }

  return { setWatch, setMini, setSleeping, handle, sendControls, soon, stop, get watching() { return Boolean(timer) }, get miniOn() { return Boolean(miniTimer) } }
}

module.exports = { createDevice }
