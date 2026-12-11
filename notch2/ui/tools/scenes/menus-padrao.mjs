// Cena do preview: menus e avisos no mesmo padrão (Acabamento › Organizar o notch, parte 2). PREVIEW_SLOT=67.
// Confere nos três menus (energia do ⊞, app do dock, bandeja "^"): cabeçalho de 30 px, linhas de 28 px, o mesmo vermelho de perigo e a mesma
// confirmação "<Ação>? Clique de novo" (energia, fechar janela do app, fechar app da bandeja). Depois a barra de volume: com "terminou" na tela
// ela aparece (antes ficava escondida) e com o painel aberto vira uma faixa de 260 x 30 no topo, sem pegar o mouse.
// Dock embaixo, tamanhos M (900 x 420) e G (782 x 365).
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, sleep, iso, load, hoverOpen, shot, SETTINGS, SESSIONS, pngIcon, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const BASE_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const IDLE = [SESSIONS[1]]
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: true, trayMenu: true }
  const ICONS = ['claude', 'vscode', 'calc', 'explorer', 'studio']
  const item = (id, name, o = {}) => ({ id, name, tooltip: null, icon: 'app:tray:' + id + ':1', open: o.open ?? 'window', hasWindow: true, promoted: o.promoted ?? false, menu: o.menu ?? false, close: o.close ?? true })
  const LIST = [item('dk', 'Docker Desktop', { menu: true, open: 'click', promoted: true }), item('fc', 'FortiClient'), item('tm', 'Teams', { menu: true, open: 'click' })]

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotBase = async (name, v, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: v.h - h, width: v.w, height: h, scale: 1.5 } })).data, 'base64'))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const textCenter = (scope, text) =>
    evaluate(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(scope + ' button, ' + scope + ' [role="menuitem"]')})].find((e) => e.textContent.trim() === ${JSON.stringify(text)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const away = (v) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5, button: 'none', buttons: 0 })
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const key = (k) => call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: 27 })
  // altura do cabeçalho (primeiro filho do menu) e das linhas dentro do menu
  const metrics = (scope, rowSel) =>
    evaluate(`(() => { const m = document.querySelector(${JSON.stringify(scope)}); if (!m) return null; const h = m.firstElementChild.getBoundingClientRect().height; const rows = [...m.querySelectorAll(${JSON.stringify(rowSel)})].map((e) => Math.round(e.getBoundingClientRect().height * 10) / 10); return { header: Math.round(h * 10) / 10, rows } })()`)
  const dangerBg = (sel) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? getComputedStyle(e).backgroundColor : null })()`)

  async function loadDock(v) {
    await setView(v)
    const settings = { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: 'bottom' } }
    await load({ settings, placement: BASE_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', ...STATUS })
    for (const a of ICONS) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    for (const [i, t] of LIST.entries()) await host({ type: 'image', key: t.icon, data: pngIcon(ICONS[i % ICONS.length]) })
    await host({ type: 'tray', items: LIST, full: true })
    await sleep(900)
    await away(v); await sleep(300)
  }

  async function menus(sizeName) {
    const v = VIEWS[sizeName], tag = sizeName.toLowerCase()
    console.log('== menus, ' + sizeName)
    await loadDock(v)
    const found = {}

    // Energia
    let at = await center('button[aria-label="Apps: buscar e fixados"], button[aria-label="Iniciar do Windows"]')
    await click(at[0], at[1], 'right'); await sleep(600)
    found.power = await metrics('[data-power-menu]', '[data-power-item]')
    console.log('  energia: cabeçalho', found.power?.header, '| linhas', JSON.stringify([...new Set(found.power?.rows)]))
    await shotBase(`menus-${tag}-1-energia`, v, 330)
    let r = await textCenter('[data-power-menu]', 'Reiniciar'); await click(r[0], r[1]); await sleep(300)
    found.powerDanger = await dangerBg('[data-power-item="restart"]')
    await shotBase(`menus-${tag}-1b-energia-armado`, v, 330)
    await key('Escape'); await sleep(250); await key('Escape'); await sleep(400)

    // App do dock (VS Code: 2 janelas)
    at = await center('button[aria-label^="Visual Studio Code"]')
    await click(at[0], at[1], 'right'); await sleep(600)
    found.app = await metrics('[data-menu="app"]', 'button[role="menuitem"]')
    console.log('  app do dock: cabeçalho', found.app?.header, '| linhas de ação', JSON.stringify([...new Set(found.app?.rows)]))
    await shotBase(`menus-${tag}-2-app`, v, 330)
    // "Fechar todas" na mesma linha das outras duas ações
    const rowsY = await evaluate(`[...document.querySelectorAll('.notch button[role="menuitem"]')].map((e) => ({ t: e.textContent.trim(), y: Math.round(e.getBoundingClientRect().y) }))`)
    const ys = new Set(rowsY.map((e) => e.y))
    console.log('  Nova janela, Desafixar e Fechar todas na mesma linha:', ok(rowsY.length === 3 && ys.size === 1), JSON.stringify(rowsY))
    await clearSent()
    r = await textCenter('.notch', 'Fechar todas'); await click(r[0], r[1]); await sleep(300)
    console.log('  Fechar todas: 1º clique não fecha nada:', ok((await sent('dockWindow')).length === 0 && (await sent('dock')).filter((m) => m.action === 'close').length === 0), '| armado:', ok(!!(await textCenter('.notch', 'Fechar todas? Clique de novo'))))
    found.appDanger = await evaluate(`(() => { const e = [...document.querySelectorAll('.notch button')].find((b) => b.textContent.includes('Clique de novo')); return e ? getComputedStyle(e).backgroundColor : null })()`)
    await shotBase(`menus-${tag}-2b-app-armado`, v, 330)
    await key('Escape'); await sleep(400)

    // Bandeja
    at = await center('button[title="Bandeja"]')
    await click(at[0], at[1]); await sleep(600)
    found.tray = await metrics('[data-menu="tray"]', 'x-nenhum')
    console.log('  bandeja: cabeçalho', found.tray?.header)
    const cell = await center('[title="Docker Desktop"]:not([aria-label])') || await center('.notch button[title^="Docker"]')
    await click(cell[0], cell[1], 'right'); await sleep(400)
    await shotBase(`menus-${tag}-3-bandeja`, v, 330)
    await clearSent()
    r = await textCenter('[data-tray-menu]', 'Fechar'); await click(r[0], r[1]); await sleep(300)
    console.log('  Fechar na bandeja: 1º clique só arma:', ok((await sent('trayClose')).length === 0 && !!(await textCenter('[data-tray-menu]', 'Fechar? Clique de novo'))))
    found.trayDanger = await evaluate(`(() => { const e = [...document.querySelectorAll('[data-tray-menu] button')].find((b) => b.textContent.includes('Clique de novo')); return e ? getComputedStyle(e).backgroundColor : null })()`)
    await shotBase(`menus-${tag}-3b-bandeja-armado`, v, 330)
    r = await textCenter('[data-tray-menu]', 'Fechar? Clique de novo'); await click(r[0], r[1]); await sleep(300)
    console.log('  2º clique manda o fechamento:', ok((await sent('trayClose')).length === 1))

    console.log('  cabeçalho igual nos três (30 px):', ok(found.power?.header === 30 && found.app?.header === 30 && found.tray?.header === 30))
    console.log('  linhas de 28 px (energia e app):', ok(found.power?.rows.every((h) => h === 28) && found.app?.rows.every((h) => h === 28)))
    console.log('  mesmo vermelho de perigo nos três:', ok(found.powerDanger && found.powerDanger === found.appDanger && found.appDanger === found.trayDanger), JSON.stringify([found.powerDanger, found.appDanger, found.trayDanger]))
    await away(v)
  }

  const volumeBox = () =>
    evaluate(`(() => { const e = document.querySelector('[data-key-osd]'); if (!e) return null; const r = e.getBoundingClientRect(); const n = document.querySelector('.notch').getBoundingClientRect(); return { overlay: e.hasAttribute('data-key-osd-overlay'), w: Math.round(r.width), h: Math.round(r.height), inside: r.left >= n.left - 0.5 && r.right <= n.right + 0.5 && r.top >= n.top - 0.5, events: getComputedStyle(e).pointerEvents } })()`)

  async function volume() {
    console.log('== barra de volume')
    await resetView()
    await load({ settings: SETTINGS, placement: NOTCH_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { keyOsd: true } })
    await sleep(400)
    // "terminou" na tela: a barra passa na frente
    await host({ type: 'claude', sessions: [{ ...SESSIONS[0], estado: 'pronto', resumo: 'Revisei o layout de todas as telas', fim: iso(0), atualizado: iso(0) }, SESSIONS[1]], requests: [], limit: null })
    await sleep(700)
    await shot('menus-volume-0-terminou', 140)
    await host({ type: 'keyOsd', kind: 'volume', value: 55, muted: false }); await sleep(600)
    let b = await volumeBox()
    console.log('  com "terminou" na tela: a barra aparece:', ok(b && !b.overlay), JSON.stringify(b))
    await shot('menus-volume-1-com-terminou', 140)
    await sleep(2000)
    console.log('  some em ~1,5 s:', ok((await volumeBox()) === null))

    // painel aberto: faixa por cima
    await host({ type: 'claude', sessions: IDLE, requests: [], limit: null })
    await load({ settings: SETTINGS, placement: NOTCH_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { keyOsd: true } })
    await hoverOpen()
    const open = await evaluate(`!!document.querySelector('.notch header')`)
    await host({ type: 'keyOsd', kind: 'volume', value: 70, muted: false }); await sleep(500)
    b = await volumeBox()
    console.log('  painel aberto (' + open + '): faixa 260x30 por cima, sem pegar o mouse:', ok(open && b && b.overlay && b.w === 260 && b.h === 30 && b.inside && b.events === 'none'), JSON.stringify(b))
    await shot('menus-volume-2-painel', 140)
    await sleep(2000)
    console.log('  faixa some e o painel continua:', ok((await volumeBox()) === null && (await evaluate(`!!document.querySelector('.notch header')`))))
    void mouse
  }

  return {
    async 'menus-padrao'() {
      try {
        for (const size of ['M', 'G']) await menus(size)
        await volume()
      } finally { await resetView() }
    },
  }
}
