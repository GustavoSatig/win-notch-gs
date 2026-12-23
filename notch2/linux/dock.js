// @ts-check
'use strict'
// Dock (o notch como barra de tarefas no Modo Dock) e aba Apps: apps fixados e abertos, janelas agrupadas por app, ícones e status.
//   Apps: .desktop (apps.js). Janelas: X11 (windows.js). Fixados: apps.json na pasta de dados ([{ id, name }], id = id do .desktop),
//   o mesmo formato do Windows (lá o id é o do Menu Iniciar).
//   Chave do app no dock: 'desktop:<id do .desktop>' ou, para janela sem .desktop, 'class:<WM_CLASS em minúsculas>'.
//   Ícones: chaves 'app:desktop:<id>' (ícone do tema; sem ele, o da janela) e 'app:class:<classe>' (_NET_WM_ICON de uma janela),
//   mandados uma vez cada por `image` (a interface pede com appIcons; o host esquece no ready).
//   Observa as janelas só com o dock visível (dockWatch) ou a aba Apps aberta (appsWatch); status (rede, som, bateria) a cada 5 s
//   só com o dock visível no Modo Dock e o item "status" ligado.
// Mensagens: dockWatch, dockClick, dockLaunch, dockWindow, dockPin, dockPinMove, appsWatch, appIcons, appLaunch, windowFocus, appPin (U->H);
//            dock, dockStatus, appList, windows, image (H->U).

const fs = require('node:fs')
const path = require('node:path')

const MAX_PINNED = 24 // o dock comporta mais que a aba Apps (como no Windows, onde o dock.ps1 sobe o limite para 24)
const STATUS_MS = 5000
const ACTIONS = ['focus', 'minimize', 'close']

/**
 * @typedef {import('./windows').XWindow} XWindow
 * @typedef {{ id: string, title: string, minimized: boolean, flashing: boolean }} DockWindow
 * @typedef {{ key: string, name: string, icon: string | null, pinned: boolean, pinId: string | null, launchable: boolean, windows: DockWindow[] }} DockApp
 */

/** Chave do app de uma janela sem .desktop @param {XWindow} w */
function classKey(w) {
  const c = String(w.cls || w.instance || '').toLowerCase()
  return c ? `class:${c}` : `win:${w.id}`
}

/**
 * Monta a lista do dock: fixados primeiro (ordem do apps.json), depois os abertos não fixados na ordem em que apareceram.
 * @param {{ pins: { id: string, name: string }[], windows: XWindow[], appFor: (w: XWindow) => string | null,
 *           appName: (id: string) => string | null, showOpen: boolean, order: string[] }} o
 *   windows: a mais recente primeiro; appFor: id do .desktop da janela; appName: nome do .desktop (null = não instalado)
 * @returns {{ apps: DockApp[], order: string[] }}
 */
function buildDock({ pins, windows, appFor, appName, showOpen, order }) {
  /** @type {Map<string, DockApp>} */
  const groups = new Map()
  for (const p of pins) {
    const key = `desktop:${p.id}`
    if (groups.has(key)) continue
    const installed = appName(p.id)
    groups.set(key, { key, name: installed || p.name || p.id, icon: `app:${key}`, pinned: true, pinId: p.id, launchable: Boolean(installed), windows: [] })
  }
  for (const w of windows) {
    const id = appFor(w)
    let key = id ? `desktop:${id}` : classKey(w)
    let g = groups.get(key)
    if (!g) {
      if (!showOpen) continue
      g = id
        ? { key, name: appName(id) || id, icon: `app:${key}`, pinned: false, pinId: null, launchable: Boolean(appName(id)), windows: [] }
        : { key, name: w.cls || w.instance || w.title || 'Janela', icon: key.startsWith('class:') ? `app:${key}` : null, pinned: false, pinId: null, launchable: false, windows: [] }
      groups.set(key, g)
    }
    g.windows.push({ id: String(w.id), title: w.title, minimized: w.minimized, flashing: w.attention })
  }
  const open = [...groups.values()].filter((g) => !g.pinned).map((g) => g.key)
  const newOrder = [...order.filter((k) => open.includes(k)), ...open.filter((k) => !order.includes(k))]
  const apps = [...[...groups.values()].filter((g) => g.pinned), ...newOrder.map((k) => /** @type {DockApp} */ (groups.get(k)))]
  return { apps, order: newOrder }
}

/**
 * O que o clique no app faz: sem janela abre; app na frente minimiza (1 janela) ou passa para a próxima (ordem fixa pelo id,
 * para alternar entre todas); senão traz a mais recente. Mesma regra do Windows (Get-DockClickPlan).
 * @param {DockApp} app @param {number} foreground
 * @returns {{ action: 'launch' | 'minimize' | 'focus', id: string | null }}
 */
function clickPlan(app, foreground) {
  if (!app.windows.length) return { action: 'launch', id: null }
  const ids = app.windows.map((w) => Number(w.id)).sort((a, b) => a - b)
  const at = ids.indexOf(foreground)
  if (at < 0) return { action: 'focus', id: app.windows[0].id }
  if (ids.length === 1) return { action: 'minimize', id: String(ids[0]) }
  return { action: 'focus', id: String(ids[(at + 1) % ids.length]) }
}

/**
 * Status do dock (formato DockStatus de ui/src/lib/dock.ts). Cabo tem preferência.
 * @param {{ wifi: { name: string | null }, cable: { connected: boolean } } | null} net
 * @param {{ volume: number | null, muted: boolean } | null} audio
 * @param {{ pct: number, charging: boolean } | null} battery
 */
function dockStatusFrom(net, audio, battery, vpn = 0) {
  const kind = net && net.cable && net.cable.connected ? 'cable' : net && net.wifi && net.wifi.name ? 'wifi' : 'none'
  return {
    ...(vpn > 0 ? { vpn: Math.min(Math.floor(vpn), 99) } : {}), // cadeado no ícone de rede; sem a chave = nenhuma VPN ligada
    type: 'dockStatus',
    net: kind,
    volume: audio && typeof audio.volume === 'number' ? audio.volume : null,
    muted: Boolean(audio && audio.muted),
    battery: battery ? Math.round(battery.pct) : null,
    charging: Boolean(battery && battery.charging),
  }
}

/** Fixados do apps.json (lista de { id, name } com id em texto); qualquer problema = vazio @param {string} file */
function readPins(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    return (Array.isArray(data) ? data : []).filter((p) => p && typeof p.id === 'string' && p.id).map((p) => ({ id: String(p.id), name: String(p.name || p.id) }))
  } catch { return [] }
}

/**
 * Muda a ordem dos fixados: o app `id` vai para antes do app `beforeId` (null ou '' = fim). Pura: devolve a lista nova
 * ou null quando nada muda (id ou destino fora da lista, destino igual ao próprio app, já estava nessa posição).
 * Mesma regra do Windows (Move-PinnedApp).
 * @template {{ id: string }} P
 * @param {P[]} pins @param {string} id @param {string | null} beforeId
 * @returns {P[] | null}
 */
function movePin(pins, id, beforeId) {
  const from = pins.findIndex((p) => p.id === id)
  if (from < 0) return null
  const target = beforeId ? pins.findIndex((p) => p.id === beforeId) : -1
  if ((beforeId && target < 0) || target === from) return null
  const rest = pins.filter((_, i) => i !== from)
  const at = beforeId ? target - (target > from ? 1 : 0) : rest.length // posição do destino depois de tirar o app
  if (at === from) return null
  rest.splice(at, 0, pins[from])
  return rest
}

/** @param {string} file @param {{ id: string, name: string }[]} pins */
function writePins(file, pins) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(pins))
  fs.renameSync(tmp, file)
}

/**
 * @param {{ apps: ReturnType<typeof import('./apps').createApps>, windows: ReturnType<typeof import('./windows').createWindows> | null,
 *           pinsFile: string, send: (m: object) => void, log: (m: string) => void, toPng: (bgra: Buffer, width: number, height: number) => Buffer | null,
 *           settings: () => Record<string, any>, foreground: () => Promise<number>, keyboardOff: () => Promise<void>,
 *           status: () => Promise<object>, canMinimize: boolean }} deps
 *   settings: ajustes do notch (inglês); foreground: janela ativa de outro app; keyboardOff: sai do modo teclado sem devolver o foco
 */
function createDock({ apps, windows, pinsFile, send, log, toPng, settings, foreground, keyboardOff, status, canMinimize }) {
  let dockOn = false
  let appsOn = false
  /** @type {DockApp[]} */ let dockApps = []
  /** @type {string[]} */ let order = []
  let dockSig = ''
  let windowsSig = ''
  /** janelas da última lista (só elas recebem ação) @type {Set<string>} */ let knownWindows = new Set()
  /** chave do ícone -> de onde vem @type {Map<string, { desktop?: string, window?: number }>} */ const iconSources = new Map()
  /** @type {Set<string>} */ const iconsSent = new Set()
  /** @type {NodeJS.Timeout | null} */ let statusTimer = null
  /** sono profundo: sem status periódico */
  let sleeping = false
  let statusSig = ''

  const dockSettings = () => {
    const d = settings().dock
    return d && typeof d === 'object' ? d : {}
  }

  /** Lê as janelas e manda o que mudou (dock e/ou aba Apps) @param {boolean} [force] */
  async function update(force = false) {
    if (!windows || (!dockOn && !appsOn)) return
    try {
      apps.refresh()
      const list = await windows.list()
      for (const w of list) {
        const id = apps.appFor(w)
        const key = id ? `app:desktop:${id}` : `app:${classKey(w)}`
        const src = iconSources.get(key) || {}
        if (id) src.desktop = id
        if (!src.window) src.window = w.id
        iconSources.set(key, src)
      }
      if (dockOn) await sendDock(list, force)
      if (appsOn) sendWindows(list, force)
    } catch (e) { log(`Dock: ${e instanceof Error ? e.message : e}`) }
  }

  /** @param {XWindow[]} list @param {boolean} force */
  async function sendDock(list, force) {
    const pins = readPins(pinsFile)
    for (const p of pins) {
      const k = `app:desktop:${p.id}`
      iconSources.set(k, { ...(iconSources.get(k) || {}), desktop: p.id })
    }
    const r = buildDock({
      pins, windows: list, order,
      appFor: (w) => apps.appFor(w),
      appName: (id) => { const a = apps.get(id); return a ? a.name : null },
      showOpen: dockSettings().openApps !== false,
    })
    order = r.order
    let fg = await foreground()
    let fgKey = null
    for (const a of r.apps) if (a.windows.some((w) => Number(w.id) === fg)) fgKey = a.key
    knownWindows = new Set(list.map((w) => String(w.id)))
    const sig = JSON.stringify([r.apps, fgKey])
    if (!force && sig === dockSig) return
    dockSig = sig
    dockApps = r.apps
    send({ type: 'dock', apps: r.apps, foreground: fgKey })
  }

  /** Aba Apps: janelas abertas (OpenWindow de ui/src/lib/apps.ts) @param {XWindow[]} list @param {boolean} force */
  function sendWindows(list, force) {
    const out = list.map((w) => {
      const id = apps.appFor(w)
      const a = id ? apps.get(id) : null
      return { id: String(w.id), title: w.title, app: a ? a.name : w.cls || w.instance || '', icon: id ? `app:desktop:${id}` : `app:${classKey(w)}` }
    })
    knownWindows = new Set([...knownWindows, ...out.map((w) => w.id)])
    const sig = out.map((w) => `${w.id}|${w.title}`).join('\n')
    if (!force && sig === windowsSig) return
    windowsSig = sig
    send({ type: 'windows', windows: out })
  }

  /** Aba Apps: lista dos .desktop e fixados */
  function sendAppList() {
    apps.refresh()
    const installed = apps.list.map((a) => ({ id: a.id, name: a.name, icon: `app:desktop:${a.id}` }))
    for (const a of installed) iconSources.set(a.icon, { ...(iconSources.get(a.icon) || {}), desktop: a.id })
    const pinned = readPins(pinsFile).map((p) => {
      const a = apps.get(p.id)
      return { id: p.id, name: a ? a.name : p.name, icon: `app:desktop:${p.id}`, missing: !a }
    })
    send({ type: 'appList', apps: installed, pinned })
  }

  /** Manda os ícones pedidos (só chaves conhecidas; uma vez cada) @param {unknown} keys */
  async function sendIcons(keys) {
    for (const key of Array.isArray(keys) ? keys.map(String) : []) {
      if (iconsSent.has(key)) continue
      const src = iconSources.get(key)
      if (!src) continue
      iconsSent.add(key)
      try {
        let data = src.desktop ? apps.iconOf(src.desktop) : null
        if (!data && src.window && windows) {
          const ic = await windows.icon(src.window)
          const png = ic ? toPng(ic.bgra, ic.width, ic.height) : null
          if (png) data = `data:image/png;base64,${png.toString('base64')}`
        }
        if (data) send({ type: 'image', key, data })
      } catch (e) { log(`Ícone ${key}: ${e}`) }
    }
  }

  async function sendStatus(force = false) {
    const mode = settings().layout
    // em Os dois o status é um item do notch ou do dock (surfaceItems): dock.status só vale em Só dock
    if (!dockOn || !(mode === 'both' || (mode === 'dock' && dockSettings().status !== false))) return
    try {
      const s = await status()
      const sig = JSON.stringify(s)
      if (!force && sig === statusSig) return
      statusSig = sig
      send(s)
    } catch (e) { log(`Dock (status): ${e}`) }
  }

  async function syncWatch() {
    const on = dockOn || appsOn
    if (!windows) return
    if (on && !windows.watching) await windows.start()
    else if (!on && windows.watching) windows.stop()
  }

  /** @param {boolean} on */
  async function setDockWatch(on) {
    dockOn = on
    if (statusTimer) { clearInterval(statusTimer); statusTimer = null }
    await syncWatch()
    if (!on) return
    if (!sleeping) statusTimer = setInterval(() => sendStatus(), STATUS_MS)
    sendStatus(true)
    await update(true)
  }

  /** @param {boolean} on */
  async function setAppsWatch(on) {
    appsOn = on
    await syncWatch()
    if (!on) return
    sendAppList()
    await update(true)
  }

  /** @param {string} key */
  const findApp = (key) => dockApps.find((a) => a.key === key) || null

  /** @param {string} key */
  async function launchApp(key) {
    const app = findApp(key)
    const id = key.startsWith('desktop:') ? key.slice(8) : null
    if (!app || !id) { log('Dock: app sem .desktop, não dá para abrir'); return }
    await keyboardOff()
    apps.launch(id)
  }

  /** @param {string} key */
  async function click(key) {
    const app = findApp(key)
    if (!app || !windows) return
    const plan = clickPlan(app, await foreground())
    await keyboardOff()
    if (plan.action === 'launch') await launchApp(key)
    else if (plan.action === 'minimize') { if (canMinimize) await windows.minimize(Number(plan.id)) }
    else if (plan.id) await windows.focus(Number(plan.id))
    await update()
  }

  /** @param {string} id @param {string} action */
  async function windowAction(id, action) {
    if (!windows || !knownWindows.has(String(id)) || !ACTIONS.includes(action)) return
    await keyboardOff()
    if (action === 'focus') await windows.focus(Number(id))
    else if (action === 'minimize') { if (canMinimize) await windows.minimize(Number(id)) }
    else await windows.close(Number(id))
    await update()
  }

  /** Fixa (precisa ter .desktop) ou desafixa @param {string} id id do .desktop @param {boolean} on */
  function pin(id, on) {
    const pins = readPins(pinsFile).filter((p) => p.id !== id)
    if (on) {
      const a = apps.get(id)
      if (!a || pins.length >= MAX_PINNED) { log(`Fixar: '${id}' sem .desktop ou fixados demais`); return false }
      pins.push({ id, name: a.name })
    }
    try { writePins(pinsFile, pins) } catch (e) { log(`Fixar: ${e}`); return false }
    return true
  }

  /** @param {string} key @param {boolean} on */
  async function dockPin(key, on) {
    const app = findApp(key)
    if (!app) return
    const id = on ? (key.startsWith('desktop:') ? key.slice(8) : null) : app.pinId
    if (!id) { log(`Dock: '${app.name}' não tem .desktop, não dá para fixar`); return }
    pin(id, on)
    await update(true)
  }

  /**
   * Reordena fixados arrastando: o app `key` vai para antes do app `beforeKey` (null = fim). As duas chaves têm que ser de
   * fixados da última lista mandada; senão nada muda. Responde com a lista do dock e a da aba Apps.
   * @param {string} key @param {string | null} beforeKey
   */
  async function dockPinMove(key, beforeKey) {
    const app = findApp(key)
    if (!app || !app.pinned || !app.pinId) return
    let beforeId = null
    if (beforeKey) {
      const target = findApp(beforeKey)
      if (!target || !target.pinned || !target.pinId) return
      beforeId = target.pinId
    }
    const moved = movePin(readPins(pinsFile), app.pinId, beforeId)
    if (moved) {
      try { writePins(pinsFile, moved) } catch (e) { log(`Reordenar fixados: ${e}`); return }
    }
    sendAppList()
    await update(true)
  }

  /** Mensagens da interface @param {any} msg */
  async function handle(msg) {
    switch (msg.type) {
      case 'dockWatch': await setDockWatch(Boolean(msg.on)); break
      case 'dockClick': await click(String(msg.key)); break
      case 'dockLaunch': await launchApp(String(msg.key)); break
      case 'dockWindow': await windowAction(String(msg.id), String(msg.action)); break
      case 'dockPin': await dockPin(String(msg.key), Boolean(msg.on)); break
      case 'dockPinMove': await dockPinMove(String(msg.key), typeof msg.before === 'string' && msg.before ? msg.before : null); break
      case 'appsWatch': await setAppsWatch(Boolean(msg.on)); break
      case 'appIcons': await sendIcons(msg.keys); break
      case 'appLaunch': await keyboardOff(); apps.launch(String(msg.id)); break
      case 'windowFocus':
        if (windows && knownWindows.has(String(msg.id))) { await keyboardOff(); await windows.focus(Number(msg.id)) }
        break
      case 'appPin':
        pin(String(msg.id), Boolean(msg.on))
        sendAppList()
        if (dockOn) await update(true)
        break
    }
  }

  /** A interface recarregou: esquece os ícones mandados e o que foi mandado */
  function reset() {
    iconsSent.clear()
    dockSig = ''; windowsSig = ''; statusSig = ''
  }

  /** Sono profundo: para o status do dock; ao acordar, religa (se o dock está visível) e manda o status na hora @param {boolean} on */
  function setSleeping(on) {
    if (on === sleeping) return
    sleeping = on
    if (on) {
      if (statusTimer) { clearInterval(statusTimer); statusTimer = null }
      return
    }
    if (dockOn && !statusTimer) {
      statusTimer = setInterval(() => sendStatus(), STATUS_MS)
      sendStatus(true)
    }
  }

  function stop() {
    dockOn = false; appsOn = false
    if (statusTimer) { clearInterval(statusTimer); statusTimer = null }
    if (windows && windows.watching) windows.stop()
  }

  return { handle, update, reset, stop, setSleeping, sendStatus, get dockOn() { return dockOn }, get appsOn() { return appsOn } }
}

module.exports = { MAX_PINNED, classKey, buildDock, clickPlan, dockStatusFrom, readPins, writePins, movePin, createDock }
