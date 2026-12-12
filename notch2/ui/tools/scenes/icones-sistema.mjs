// Cenas do preview: ícones do sistema (Bandeja › Ícones do sistema). PREVIEW_SLOT=70.
// O preview não tem host: as cenas mandam o que o host mandaria (drives, driveEjectResult, privacy) e conferem o que a interface manda de volta (sysIcons, driveEject).
// Privacidade: chip de microfone (âmbar) e de câmera (verde) no notch fechado e no dock; um app, dois apps (contagem), só a câmera, some com a lista vazia e sem a capacidade privacyUse.
// Unidades: ícone USB no dock (só com unidade), seção "Unidades removíveis" no topo do menu do "^" e em Apps › Bandeja, Ejetar e os estados (Ejetando…, Em uso, Pode remover, Não deu para ejetar).
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, sleep, load, shot, dockCheck, SETTINGS, SESSIONS, pngIcon, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const BASE_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const TOP_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'dock', edgeGap: 0, edge: 'top' }
  const IDLE = [SESSIONS[1]]
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: true, trayMenu: true }
  const ICONS = ['claude', 'vscode', 'calc', 'explorer', 'studio', 'beamng', 'spot']

  const tray = (id, name) => ({ id, name, tooltip: null, icon: 'app:tray:' + id + ':1', open: 'window', hasWindow: true, promoted: false, menu: false, close: true })
  const LIST = [tray('dk', 'Docker Desktop'), tray('ls', 'Lightshot'), tray('fc', 'FortiClient'), tray('tm', 'Teams')]
  const GB = 1024 ** 3
  const D1 = { id: 'd1', label: 'Kingston (E:)', letters: ['E'], size: 14.9 * GB, busy: false }
  const D2 = { id: 'd2', label: 'Cartão SD (F:)', letters: ['F'], size: 59.5 * GB, busy: false }
  const MIC_DISCORD = [{ name: 'Discord', icon: 'app:discord' }]
  const MIC_TWO = [{ name: 'Discord', icon: 'app:discord' }, { name: 'Gravador de Voz', icon: null }]
  const CAM = [{ name: 'Câmera', icon: null }]

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotEdge = async (name, v, edge, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: edge === 'top' ? 0 : v.h - h, width: v.w, height: h, scale: 1.5 } })).data, 'base64'))
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const caps = (map) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const away = (v, edge) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: edge === 'top' ? v.h - 5 : 5, button: 'none', buttons: 0 })
  // chips de privacidade: texto da dica de cada um
  const chips = () => evaluate(`[...document.querySelectorAll('.notch [role="img"]')].map((e) => ({ title: e.title, text: e.textContent.trim(), color: e.className.includes('amber') ? 'amber' : e.className.includes('emerald') ? 'verde' : '?' }))`)
  const driveRows = () => evaluate(`[...document.querySelectorAll('[data-drive]')].map((e) => ({ id: e.dataset.drive, text: e.textContent.trim(), button: !!e.querySelector('button') }))`)
  const usbButton = () => evaluate(`[...document.querySelectorAll('.notch button')].map((b) => b.title).filter((t) => t.includes('removíve'))`)

  // O que há de cortado dentro do notch (menu do "^" com a seção das unidades)
  async function fit(name) {
    const r = await evaluate(`(() => {
      const n = document.querySelector('[data-part="card"]') || document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
      for (const e of n.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (r.bottom > nb.bottom + 0.5 || r.top < nb.top - 0.5) out.push('vertical: ' + (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30));
        if (r.right > nb.right + 0.5 || r.left < nb.left - 0.5) out.push('lateral: ' + (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 40));
      }
      return { h: Math.round(nb.height), out: [...new Set(out)].slice(0, 8) };
    })()`)
    console.log('  ' + name + ':', 'altura', r.h, r.out.length ? 'PROBLEMA ' + r.out.join('; ') : 'ok')
  }

  async function loadNotch(v, { capMap = null } = {}) {
    await setView(v)
    await load({ settings: { ...SETTINGS, layout: 'notch' }, sessions: IDLE })
    if (capMap) await host(caps(capMap))
    await host({ type: 'image', key: 'app:discord', data: pngIcon('claude') })
    await sleep(300)
  }

  async function loadDock(v, edge, { items = LIST, capMap = null } = {}) {
    await setView(v)
    const settings = { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: edge === 'top' ? 'top' : 'bottom' } }
    await load({ settings, placement: edge === 'top' ? TOP_PLACEMENT : BASE_PLACEMENT, sessions: IDLE })
    if (capMap) await host(caps(capMap))
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', ...STATUS })
    for (const a of ICONS) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await host({ type: 'image', key: 'app:discord', data: pngIcon('claude') })
    for (const [i, t] of items.entries()) await host({ type: 'image', key: t.icon, data: pngIcon(ICONS[i % ICONS.length]) })
    await host({ type: 'tray', items, full: true })
    await sleep(900)
    await away(v, edge); await sleep(300)
  }

  // O "^" do dock: abre o menu e manda a lista de novo (o menu pede ao host quando abre)
  async function openCaret() {
    const caret = await center('button[title="Bandeja"]')
    await click(caret[0], caret[1]); await sleep(700)
    await host({ type: 'tray', items: LIST, full: true }); await sleep(300)
  }

  // ---------- Privacidade ----------

  async function runPrivacyNotch(sizeName) {
    const v = VIEWS[sizeName]
    console.log('== chip de microfone e câmera, notch fechado, ' + sizeName)
    await loadNotch(v)
    const asked = await sent('sysIcons')
    console.log('  pediu os ícones do sistema ao abrir:', asked.length >= 1 ? 'ok' : 'ERRADO', '(' + asked.length + ')')

    const none = await chips()
    console.log('  sem uso: nenhum chip', ok(none.length === 0))

    await host({ type: 'privacy', mic: MIC_DISCORD, cam: [] }); await sleep(300)
    const mic = await chips()
    console.log('  só microfone:', JSON.stringify(mic), ok(mic.length === 1 && mic[0].title === 'Microfone em uso: Discord' && mic[0].color === 'amber' && mic[0].text === ''))
    const withIcon = await evaluate(`!!document.querySelector('.notch [role="img"] img')`)
    console.log('  ícone do app dentro do chip:', ok(withIcon))
    await shot('icones-sistema-1-mic-' + sizeName.toLowerCase(), 140)

    await host({ type: 'privacy', mic: MIC_DISCORD, cam: CAM }); await sleep(300)
    const both = await chips()
    console.log('  microfone e câmera:', JSON.stringify(both), ok(both.length === 2 && both[0].color === 'amber' && both[1].color === 'verde' && both[1].title === 'Câmera em uso: Câmera'))
    await shot('icones-sistema-2-mic-cam-' + sizeName.toLowerCase(), 140)

    await host({ type: 'privacy', mic: MIC_TWO, cam: [] }); await sleep(300)
    const two = await chips()
    console.log('  dois apps no microfone:', JSON.stringify(two), ok(two.length === 1 && two[0].text === '2' && two[0].title === 'Microfone em uso: Discord, Gravador de Voz'))
    await shot('icones-sistema-3-dois-apps-' + sizeName.toLowerCase(), 140)

    // sem animação e sem botão: o notch fechado não anima em loop e o chip não tem clique
    const still = await evaluate(`(() => { const e = document.querySelector('.notch [role="img"]'); if (!e) return null; const all = [e, ...e.querySelectorAll('*')]; return { anim: all.every((n) => getComputedStyle(n).animationName === 'none'), button: !!e.closest('button') } })()`)
    console.log('  chip sem animação e sem botão:', JSON.stringify(still), ok(still && still.anim && !still.button))

    await host({ type: 'privacy', mic: [], cam: [] }); await sleep(300)
    console.log('  lista vazia: chips somem', ok((await chips()).length === 0))

    // sem a capacidade, o chip não aparece mesmo que chegue mensagem
    await host(caps({ privacyUse: false })); await sleep(200)
    await host({ type: 'privacy', mic: MIC_DISCORD, cam: CAM }); await sleep(300)
    console.log('  sem a capacidade privacyUse: nenhum chip', ok((await chips()).length === 0))
  }

  async function runPrivacyDock(sizeName, edge) {
    const v = VIEWS[sizeName]
    const tag = sizeName.toLowerCase() + '-' + (edge === 'top' ? 'topo' : 'base')
    console.log('== chip de microfone e câmera e ícone USB, dock ' + (edge === 'top' ? 'no topo' : 'embaixo') + ', ' + sizeName)
    await loadDock(v, edge)
    console.log('  sem unidade: sem ícone USB', JSON.stringify(await usbButton()), ok((await usbButton()).length === 0))

    await host({ type: 'privacy', mic: MIC_DISCORD, cam: CAM }); await sleep(300)
    const c = await chips()
    console.log('  chips no dock:', JSON.stringify(c.map((x) => x.title)), ok(c.length === 2))

    await host({ type: 'drives', items: [D1] }); await sleep(300)
    const one = await usbButton()
    console.log('  1 unidade: ícone USB', JSON.stringify(one), ok(one.length === 1 && one[0] === 'Unidade removível: ejetar com segurança'))
    await dockCheck('dock com chips e USB (' + tag + ')')
    await shotEdge('icones-sistema-4-dock-' + tag, v, edge, 130)

    await host({ type: 'drives', items: [D1, D2] }); await sleep(300)
    const twoU = await usbButton()
    console.log('  2 unidades: dica', JSON.stringify(twoU), ok(twoU.length === 1 && twoU[0] === '2 unidades removíveis: ejetar com segurança'))

    // o ícone USB abre o menu do "^" com a seção das unidades
    const usb = await center('.notch button[title*="removíve"]')
    await clearSent(); await click(usb[0], usb[1]); await sleep(700)
    await host({ type: 'tray', items: LIST, full: true }); await sleep(300)
    const rows = await driveRows()
    console.log('  clique no USB abre a seção:', JSON.stringify(rows.map((r) => r.id)), ok(rows.length === 2))
    await fit('menu do ^ com 2 unidades (' + tag + ')')
    await shotEdge('icones-sistema-5-menu-' + tag, v, edge, 360)
    await away(v, edge)

    await host({ type: 'drives', items: [] }); await sleep(300)
    console.log('  unidade removida: ícone USB some', ok((await usbButton()).length === 0))
    await host(caps({ drives: false })); await sleep(200)
    await host({ type: 'drives', items: [D1] }); await sleep(300)
    console.log('  sem a capacidade drives: sem ícone USB', ok((await usbButton()).length === 0))
  }

  // ---------- Unidades: Ejetar e os estados (M, dock embaixo) ----------

  async function runDrives() {
    const v = VIEWS.M, edge = 'bottom'
    console.log('== unidades removíveis: Ejetar e estados (M, embaixo)')
    await loadDock(v, edge)
    await host({ type: 'drives', items: [D1, D2] }); await sleep(300)
    await openCaret()
    const rows = await driveRows()
    console.log('  linhas:', JSON.stringify(rows), ok(rows.length === 2 && rows.every((r) => r.button) && rows[0].text.includes('14,9 GB') && rows[1].text.includes('59,5 GB')))
    const header = await evaluate(`!!document.querySelector('[data-drives]')?.textContent.includes('Unidades removíveis')`)
    console.log('  cabeçalho "Unidades removíveis":', ok(header))
    await fit('menu do ^ com 2 unidades')
    await shotEdge('icones-sistema-6-unidades', v, edge, 360)

    // Ejetar a primeira: manda driveEject com o id e a linha mostra Ejetando…
    await clearSent()
    const b1 = await center('[data-drive="d1"] button')
    await click(b1[0], b1[1]); await sleep(300)
    const ej = await sent('driveEject')
    console.log('  Ejetar:', JSON.stringify(ej), ok(ej.length === 1 && ej[0].id === 'd1'))
    let r = await driveRows()
    console.log('  Ejetando…:', JSON.stringify(r[0]), ok(r[0].text.includes('Ejetando…') && !r[0].button))
    await shotEdge('icones-sistema-7-ejetando', v, edge, 360)

    // o Windows recusou: em uso
    await host({ type: 'driveEjectResult', id: 'd1', ok: false, reason: 'inUse', label: D1.label }); await sleep(300)
    r = await driveRows()
    console.log('  Em uso:', JSON.stringify(r[0]), ok(r[0].text.includes('Em uso por algum app') && !r[0].button))
    await shotEdge('icones-sistema-8-em-uso', v, edge, 360)

    // a segunda: pode remover, a unidade sai da lista e a linha continua enquanto o resultado dura
    await clearSent()
    const b2 = await center('[data-drive="d2"] button')
    await click(b2[0], b2[1]); await sleep(300)
    await host({ type: 'driveEjectResult', id: 'd2', ok: true, reason: null, label: D2.label })
    await host({ type: 'drives', items: [D1] }); await sleep(300)
    r = await driveRows()
    const d2 = r.find((x) => x.id === 'd2')
    console.log('  Pode remover (unidade já saiu da lista):', JSON.stringify(d2), ok(!!d2 && d2.text.includes('Pode remover') && !d2.button))
    await shotEdge('icones-sistema-9-pode-remover', v, edge, 360)
    await sleep(5400)
    r = await driveRows()
    console.log('  resultado some em 5 s:', JSON.stringify(r.map((x) => x.id)), ok(r.length === 1 && r[0].id === 'd1' && r[0].button))

    // falha qualquer
    await host({ type: 'drives', items: [D1] })
    const b3 = await center('[data-drive="d1"] button')
    await click(b3[0], b3[1]); await sleep(200)
    await host({ type: 'driveEjectResult', id: 'd1', ok: false, reason: 'failed', label: D1.label }); await sleep(300)
    r = await driveRows()
    console.log('  falha:', JSON.stringify(r[0]), ok(r[0].text.includes('Não deu para ejetar')))
    await shotEdge('icones-sistema-10-falhou', v, edge, 360)

    // o host diz que está ejetando (busy) sem ter sido clique daqui: mostra Ejetando… também
    await sleep(5400)
    await host({ type: 'drives', items: [{ ...D1, busy: true }] }); await sleep(300)
    r = await driveRows()
    console.log('  busy do host:', JSON.stringify(r[0]), ok(r[0].text.includes('Ejetando…') && !r[0].button))
    await host({ type: 'drives', items: [] }); await sleep(300)
    console.log('  sem unidades: seção some', ok((await driveRows()).length === 0 && !(await evaluate(`!!document.querySelector('[data-drives]')`))))
  }

  // ---------- Apps › Bandeja ----------

  async function runApps(sizeName) {
    const v = VIEWS[sizeName]
    console.log('== Apps › Bandeja com unidades, ' + sizeName)
    await setView(v)
    await load({ settings: { ...SETTINGS, layout: 'notch' }, sessions: IDLE })
    await host(caps({}))
    for (const [i, t] of LIST.entries()) await host({ type: 'image', key: t.icon, data: pngIcon(ICONS[i % ICONS.length]) })
    await host({ type: 'shellOpen', part: 'tray' }); await sleep(900)
    await host({ type: 'tray', items: LIST, full: true })
    await host({ type: 'drives', items: [D1, D2] }); await sleep(400)
    const rows = await driveRows()
    console.log('  seção no topo da grade:', JSON.stringify(rows.map((x) => x.id)), ok(rows.length === 2))
    const first = await evaluate(`(() => { const sec = document.querySelector('[data-drives]'); const grid = [...document.querySelectorAll('.notch button span.truncate')][0]; return !!sec && !!grid && sec.getBoundingClientRect().bottom <= grid.getBoundingClientRect().top })()`)
    console.log('  seção acima dos ícones:', ok(first))
    await fit('Apps › Bandeja ' + sizeName)
    await shotFull('icones-sistema-11-apps-' + sizeName.toLowerCase(), v)
  }

  return {
    // Chip de microfone e câmera no notch fechado (M e G): um app, microfone e câmera, dois apps, vazio, sem capacidade
    async 'icones-sistema-privacidade'() {
      try {
        for (const size of ['M', 'G']) await runPrivacyNotch(size)
      } finally { await resetView() }
    },
    // Dock: chips, ícone USB (1 e 2 unidades), menu do "^" com a seção; M e G, embaixo e no topo
    async 'icones-sistema-dock'() {
      try {
        for (const edge of ['bottom', 'top']) for (const size of ['M', 'G']) await runPrivacyDock(size, edge)
      } finally { await resetView() }
    },
    // Ejetar e os estados da linha da unidade (Ejetando…, Em uso, Pode remover, falha) e Apps › Bandeja
    async 'icones-sistema-unidades'() {
      try {
        await runDrives()
        for (const size of ['M', 'G']) await runApps(size)
      } finally { await resetView() }
    },
  }
}
