// Cenas do preview: menu e "Fechar" dos apps da bandeja (Bandeja › Menu e fechar app direto no notch). PREVIEW_SLOT=62.
// O preview não tem host: a cena confere o que a interface manda (trayMenu, trayOpen com mode, trayClose, trayKill) e mostra a resposta do host (trayCloseState).
// Minimenu do botão direito no menu do "^" e em Apps › Bandeja: com dados ao vivo (Menu do app, Abrir, Fechar), sem eles (Menu do Windows), item protegido (sem Fechar),
// os estados (Fechando…, Não fechou. Forçar?, Precisa de admin), o rodapé "Bandeja do Windows" que saiu e o botão direito no ícone do dock. M e G, dock embaixo e no topo.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, sleep, load, SETTINGS, SESSIONS, pngIcon, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const BASE_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const TOP_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'dock', edgeGap: 0, edge: 'top' }
  const IDLE = [SESSIONS[1]]
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: true, trayMenu: true }
  const ICONS = ['claude', 'vscode', 'calc', 'explorer', 'studio', 'beamng', 'spot']

  const item = (id, name, o = {}) => ({
    id, name, tooltip: o.tooltip ?? null, icon: 'app:tray:' + id + ':1', open: o.open ?? 'window', hasWindow: (o.open ?? 'window') === 'window',
    promoted: o.promoted ?? false, menu: o.menu ?? false, close: o.close ?? true,
  })
  // Docker e Lightshot: dados ao vivo (menu do app, fecha); FortiClient: sem dados ao vivo; FACEIT: menu mas protegido; Segurança do Windows: nada
  const LIST = [
    item('dk', 'Docker Desktop', { menu: true, open: 'click', promoted: true }),
    item('ls', 'Lightshot', { menu: true, open: 'click', promoted: true }),
    item('fc', 'FortiClient'),
    item('fa', 'FACEIT AC', { menu: true, open: 'click', close: false }),
    item('sh', 'Segurança do Windows', { open: 'none', close: false }),
    item('tm', 'Teams', { menu: true, open: 'click' }),
  ]

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotEdge = async (name, v, edge, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: edge === 'top' ? 0 : v.h - h, width: v.w, height: h, scale: 1.5 } })).data, 'base64'))
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const away = (v, edge) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: edge === 'top' ? v.h - 5 : 5, button: 'none', buttons: 0 })
  const rowLabels = () => evaluate(`[...document.querySelectorAll('[data-tray-menu] > *')].map((e) => e.textContent.trim())`)
  const rowCenter = (label) =>
    evaluate(`(() => { const b = [...document.querySelectorAll('[data-tray-menu] > *')].find((e) => e.textContent.trim() === ${JSON.stringify(label)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const clickRow = async (label) => {
    const at = await rowCenter(label)
    if (!at) { console.log('  linha não achada:', label); return false }
    await click(at[0], at[1]); await sleep(350)
    return true
  }
  const cellCenter = (id) =>
    evaluate(`(() => { const names = ${JSON.stringify(Object.fromEntries(LIST.map((i) => [i.id, i.name])))}; const b = [...document.querySelectorAll('.notch button')].find((e) => e.title && e.title.startsWith(names[${JSON.stringify(id)}]) && !e.dataset.trayItem && e.querySelector('span.truncate')); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const rightClickCell = async (id) => {
    const at = await cellCenter(id)
    if (!at) { console.log('  célula não achada:', id); return false }
    await click(at[0], at[1], 'right'); await sleep(350)
    return true
  }
  const shownMenu = () => evaluate(`!!document.querySelector('[data-tray-menu]')`)

  async function loadDock(v, edge, { items = LIST, dockOver = {} } = {}) {
    await setView(v)
    const settings = { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, ...dockOver, edge: edge === 'top' ? 'top' : 'bottom' } }
    await load({ settings, placement: edge === 'top' ? TOP_PLACEMENT : BASE_PLACEMENT, sessions: IDLE })
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', ...STATUS })
    for (const a of ICONS) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    for (const [i, t] of items.entries()) await host({ type: 'image', key: t.icon, data: pngIcon(ICONS[i % ICONS.length]) })
    await host({ type: 'tray', items, full: true })
    await sleep(900)
    await away(v, edge); await sleep(300)
  }

  // Abre o menu do "^"
  async function openCaret(v, edge) {
    const caret = await center('button[title="Bandeja"]')
    await click(caret[0], caret[1]); await sleep(700)
    await host({ type: 'tray', items: LIST, full: true }); await sleep(300)
  }

  // O minimenu e o menu do "^" inteiros dentro do notch, sem corte
  async function fit(name) {
    const r = await evaluate(`(() => {
      const n = document.querySelector('[data-part="card"]') || document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
      const m = document.querySelector('[data-tray-menu]');
      if (m) { const mr = m.getBoundingClientRect(); if (mr.bottom > nb.bottom - 2 || mr.top < nb.top || mr.right > nb.right - 2 || mr.left < nb.left) out.push('minimenu fora do notch'); for (const e of m.querySelectorAll('*')) { if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim()); const er = e.getBoundingClientRect(); if (er.right > mr.right + 0.5 || er.bottom > mr.bottom + 0.5) out.push('linha passa do minimenu: ' + e.textContent.trim()) } }
      for (const e of n.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-') || e.closest('[data-tray-menu]')) continue;
        if (r.bottom > nb.bottom + 0.5 || r.top < nb.top - 0.5) out.push('vertical: ' + (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30));
      }
      return { h: Math.round(nb.height), out: [...new Set(out)].slice(0, 8) };
    })()`)
    console.log('  ' + name + ':', 'altura', r.h, r.out.length ? 'PROBLEMA ' + r.out.join('; ') : 'ok')
  }

  async function runSize(sizeName, edge) {
    const v = VIEWS[sizeName]
    const tag = sizeName.toLowerCase() + '-' + (edge === 'top' ? 'topo' : 'base')
    console.log('== tamanho ' + sizeName + ', dock ' + (edge === 'top' ? 'no topo' : 'embaixo'))
    await loadDock(v, edge)
    await openCaret(v, edge)
    const footer = await evaluate(`[...document.querySelectorAll('.notch button')].some((b) => b.textContent.includes('Bandeja do Windows'))`)
    console.log('  rodapé "Bandeja do Windows" no menu do ^:', footer, ok(!footer))
    await fit('menu do ^ (sem minimenu)')
    await shotEdge('menu-' + tag + '-1-lista', v, edge, 330)

    // com dados ao vivo: Menu do app, Abrir, Fechar
    await rightClickCell('dk')
    const live = await rowLabels()
    console.log('  Docker (ao vivo):', JSON.stringify(live), ok(JSON.stringify(live) === JSON.stringify(['Menu do app', 'Abrir', 'Fechar'])))
    await fit('minimenu do Docker')
    await shotEdge('menu-' + tag + '-2-ao-vivo', v, edge, 330)
    // Esc fecha só o minimenu
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(250)
    console.log('  Esc: minimenu', await shownMenu(), ok(!(await shownMenu())), '| menu do ^ ainda aberto:', await evaluate(`!!document.querySelector('.notch button[title^="Docker"]')`))

    // sem dados ao vivo: Abrir, Fechar, Menu do Windows
    await rightClickCell('fc')
    const noLive = await rowLabels()
    console.log('  FortiClient (sem dados):', JSON.stringify(noLive), ok(JSON.stringify(noLive) === JSON.stringify(['Abrir', 'Fechar', 'Menu do Windows'])))
    await fit('minimenu do FortiClient')
    await shotEdge('menu-' + tag + '-3-sem-dados', v, edge, 330)
    await away(v, edge)
    await click(v.w / 2, edge === 'top' ? 200 : 100); await sleep(250)

    // protegido: sem Fechar; nada de nada: só Menu do Windows
    await openCaretIfNeeded(v, edge)
    await rightClickCell('fa')
    const guard = await rowLabels()
    console.log('  FACEIT AC (protegido):', JSON.stringify(guard), ok(JSON.stringify(guard) === JSON.stringify(['Menu do app', 'Abrir'])))
    await fit('minimenu do FACEIT')
    await shotEdge('menu-' + tag + '-4-protegido', v, edge, 330)
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(250)
    await rightClickCell('sh')
    const nothing = await rowLabels()
    console.log('  Segurança do Windows (nada):', JSON.stringify(nothing), ok(JSON.stringify(nothing) === JSON.stringify(['Menu do Windows'])))
  }

  // Se o menu do "^" fechou (por um clique fora), abre de novo
  async function openCaretIfNeeded(v, edge) {
    const open = await evaluate(`!!document.querySelector('.notch button[title^="Docker Desktop"]') && !!document.querySelector('.notch button[title^="Lightshot"]') && !![...document.querySelectorAll('.notch span')].find((s) => s.textContent.trim() === 'Bandeja')`)
    if (!open) await openCaret(v, edge)
  }

  // Fluxo completo do Fechar e das ações (M, dock embaixo)
  async function runActions() {
    const v = VIEWS.M, edge = 'bottom'
    console.log('== ações do minimenu (M, embaixo)')
    await loadDock(v, edge)
    await openCaret(v, edge)

    await rightClickCell('dk'); await clearSent(); await clickRow('Menu do app')
    const menu = await sent('trayMenu')
    console.log('  Menu do app:', JSON.stringify(menu), ok(menu.length === 1 && menu[0].id === 'dk'), '| menu do ^ fechou:', ok(!(await evaluate(`!!document.querySelector('.notch button[title^="Docker"]')`))))

    await openCaretIfNeeded(v, edge)
    await rightClickCell('dk'); await clearSent(); await clickRow('Abrir')
    const open = await sent('trayOpen')
    console.log('  Abrir:', JSON.stringify(open), ok(open.length === 1 && open[0].id === 'dk' && open[0].mode === 'app'))

    await openCaretIfNeeded(v, edge)
    await clearSent()
    const cell = await cellCenter('dk'); await click(cell[0], cell[1]); await sleep(300)
    const plain = await sent('trayOpen')
    console.log('  clique no ícone (sem mode):', JSON.stringify(plain), ok(plain.length === 1 && plain[0].id === 'dk' && plain[0].mode === undefined))

    await openCaretIfNeeded(v, edge)
    await rightClickCell('dk'); await clearSent(); await clickRow('Fechar')
    const first = await sent('trayClose')
    console.log('  Fechar, 1º clique só arma:', JSON.stringify(first), ok(first.length === 0), '|', JSON.stringify(await rowLabels()))
    await clickRow('Fechar? Clique de novo')
    const close = await sent('trayClose')
    console.log('  Fechar, 2º clique:', JSON.stringify(close), ok(close.length === 1 && close[0].id === 'dk'), '| minimenu continua:', await shownMenu())
    await host({ type: 'trayCloseState', id: 'dk', state: 'closing' }); await sleep(250)
    const closing = await rowLabels()
    console.log('  closing:', JSON.stringify(closing), ok(JSON.stringify(closing) === JSON.stringify(['Fechando…'])))
    await shotEdge('menu-acao-1-fechando', v, edge, 330)
    await host({ type: 'trayCloseState', id: 'dk', state: 'stuck' }); await sleep(250)
    const stuck = await rowLabels()
    console.log('  stuck:', JSON.stringify(stuck), ok(JSON.stringify(stuck) === JSON.stringify(['Não fechou. Forçar?', 'Forçar', 'Cancelar'])))
    await fit('minimenu em stuck')
    await shotEdge('menu-acao-2-nao-fechou', v, edge, 330)
    await clearSent(); await clickRow('Forçar')
    const kill = await sent('trayKill')
    console.log('  Forçar:', JSON.stringify(kill), ok(kill.length === 1 && kill[0].id === 'dk'))
    await host({ type: 'trayCloseState', id: 'dk', state: 'denied' }); await sleep(250)
    const denied = await rowLabels()
    console.log('  denied:', JSON.stringify(denied), ok(JSON.stringify(denied) === JSON.stringify(['Precisa de admin', 'Voltar'])))
    await shotEdge('menu-acao-3-admin', v, edge, 330)
    await clickRow('Voltar')
    console.log('  Voltar: minimenu', await shownMenu(), ok(!(await shownMenu())))
    await rightClickCell('dk')
    const again = await rowLabels()
    console.log('  de novo: estado esquecido', JSON.stringify(again), ok(JSON.stringify(again) === JSON.stringify(['Menu do app', 'Abrir', 'Fechar'])))
    await clickRow('Fechar'); await clickRow('Fechar? Clique de novo'); await host({ type: 'trayCloseState', id: 'dk', state: 'stuck' }); await sleep(250)
    await clickRow('Cancelar')
    console.log('  Cancelar: minimenu', await shownMenu(), ok(!(await shownMenu())))
    // fechou: o minimenu some e o item sai da lista
    await rightClickCell('ls'); await clickRow('Fechar'); await clickRow('Fechar? Clique de novo'); await host({ type: 'trayCloseState', id: 'ls', state: 'closing' }); await sleep(200)
    await host({ type: 'trayCloseState', id: 'ls', state: 'closed' }); await sleep(300)
    console.log('  closed: minimenu', await shownMenu(), ok(!(await shownMenu())))
    await host({ type: 'tray', items: LIST.filter((i) => i.id !== 'ls'), full: true }); await sleep(400)
    const gone = await evaluate(`!![...document.querySelectorAll('.notch button')].find((b) => b.title && b.title.startsWith('Lightshot') && b.querySelector('span.truncate'))`)
    console.log('  Lightshot saiu da lista:', !gone, ok(!gone))
    // um item que volta com o mesmo id não reabre o minimenu sozinho
    await host({ type: 'tray', items: LIST, full: true }); await sleep(400)
    console.log('  item de volta: minimenu fechado', ok(!(await shownMenu())))

    // sem espiã (host sem menu): o Menu do Windows continua pedindo a bandeja do Windows
    await rightClickCell('fc'); await clearSent(); await clickRow('Menu do Windows')
    const win = await sent('taskbarKey')
    console.log('  Menu do Windows:', JSON.stringify(win), ok(win.length === 1 && win[0].key === 'tray'))
  }

  // Botão direito no ícone promovido do dock: com dados ao vivo manda trayMenu (e a dica diz menu do app); sem eles, a bandeja do Windows
  async function runDock(sizeName, edge) {
    const v = VIEWS[sizeName]
    console.log('== ícone promovido no dock, ' + sizeName + ', ' + (edge === 'top' ? 'topo' : 'base'))
    await loadDock(v, edge, { items: [item('dk', 'Docker Desktop', { menu: true, open: 'click', promoted: true }), item('fc', 'FortiClient', { promoted: true })] })
    const tips = await evaluate(`[...document.querySelectorAll('[data-tray-item]')].map((b) => b.title)`)
    console.log('  dicas:', JSON.stringify(tips), ok(tips[0].includes('menu do app') && tips[1].includes('Bandeja do Windows')))
    const d = await center('[data-tray-item="dk"]')
    await clearSent(); await click(d[0], d[1], 'right'); await sleep(450)
    const menu = await sent('trayMenu'), keys = await sent('taskbarKey')
    console.log('  direito no Docker:', JSON.stringify(menu), ok(menu.length === 1 && menu[0].id === 'dk' && keys.length === 0))
    await away(v, edge); await sleep(300)
    const f = await center('[data-tray-item="fc"]')
    await clearSent(); await click(f[0], f[1], 'right'); await sleep(450)
    const keys2 = await sent('taskbarKey')
    console.log('  direito no FortiClient (sem dados):', JSON.stringify(keys2), ok(keys2.length === 1 && keys2[0].key === 'tray' && (await sent('trayMenu')).length === 0))
    await away(v, edge)
  }

  // Apps › Bandeja: a mesma grade e o mesmo minimenu
  async function runApps(sizeName) {
    const v = VIEWS[sizeName]
    console.log('== Apps › Bandeja, ' + sizeName)
    await setView(v)
    await load({ settings: { ...SETTINGS, layout: 'notch' }, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })
    for (const [i, t] of LIST.entries()) await host({ type: 'image', key: t.icon, data: pngIcon(ICONS[i % ICONS.length]) })
    await host({ type: 'shellOpen', part: 'tray' }); await sleep(900)
    await host({ type: 'tray', items: LIST, full: true }); await sleep(400)
    const grid = await evaluate(`[...document.querySelectorAll('.notch button span.truncate')].map((s) => s.textContent.trim())`)
    console.log('  itens:', JSON.stringify(grid), ok(grid.length === LIST.length))
    await rightClickCell('dk')
    const rows = await rowLabels()
    console.log('  Docker:', JSON.stringify(rows), ok(JSON.stringify(rows) === JSON.stringify(['Menu do app', 'Abrir', 'Fechar'])))
    await fit('minimenu em Apps › Bandeja')
    await shotFull('menu-apps-' + sizeName.toLowerCase(), v)
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(250)
    const footer = await evaluate(`[...document.querySelectorAll('.notch button')].some((b) => b.textContent.includes('Bandeja do Windows'))`)
    console.log('  sem rodapé do Windows:', ok(!footer))
  }

  // Ajustes › Dock: a linha do ajuste
  async function runSettings(sizeName, edge) {
    const v = VIEWS[sizeName]
    console.log('== Ajustes › Dock, ' + sizeName + ', ' + (edge === 'top' ? 'topo' : 'base'))
    await setView(v)
    const settings = { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: edge === 'top' ? 'top' : 'bottom' } }
    await load({ settings, sessions: IDLE, placement: edge === 'top' ? TOP_PLACEMENT : BASE_PLACEMENT })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} }); await sleep(200)
    await click(v.w / 2, edge === 'top' ? 20 : v.h - 20, 'right'); await sleep(500)
    const settingsBtn = await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => e.textContent.trim().startsWith('Ajustes') && e.getBoundingClientRect().width); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    if (settingsBtn) { await click(settingsBtn[0], settingsBtn[1]); await sleep(500) }
    const dockTab = await evaluate(`(() => { const b = [...document.querySelectorAll('[class*="grid-cols-[120px"] > nav > button')].find((e) => e.textContent.trim().startsWith('Dock')); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    if (dockTab) { await click(dockTab[0], dockTab[1]); await sleep(300) }
    const row = await evaluate(`(() => { const r = document.querySelector('[data-setting="dock.trayMenu"]'); if (!r) return null; return { text: r.textContent.trim().slice(0, 60), on: r.getAttribute('aria-checked') } })()`)
    console.log('  linha:', JSON.stringify(row), ok(row && row.text.startsWith('Menu da bandeja') && row.on === 'true'))
    const cuts = await evaluate(`(() => {
      const card = document.querySelector('[data-part="card"]').getBoundingClientRect(); const out = [];
      for (const sec of document.querySelectorAll('[data-part="card"] section.card')) {
        const sb = sec.getBoundingClientRect();
        if (sec.scrollHeight > sec.clientHeight + 1) out.push('coluna rola: ' + sec.scrollHeight + ' > ' + sec.clientHeight);
        for (const e of sec.querySelectorAll('*')) {
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          if (r.bottom > sb.bottom - 2) out.push('passa da coluna: ' + (e.textContent || e.tagName).trim().slice(0, 30));
          if (r.right > sb.right + 0.5) out.push('passa da direita: ' + (e.textContent || e.tagName).trim().slice(0, 30));
          if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 40));
        }
        if (sb.bottom > card.bottom - 6) out.push('coluna passa do cartão');
      }
      return [...new Set(out)].slice(0, 10);
    })()`)
    console.log('  cortes:', cuts.length ? '\n    ' + cuts.join('\n    ') : 'nenhum')
    await shotFull('menu-ajustes-' + sizeName.toLowerCase() + '-' + (edge === 'top' ? 'topo' : 'base'), v)
    await evaluate(`window.__sent.length = 0`)
    if (row) {
      const at = await center('[data-setting="dock.trayMenu"]'); await click(at[0], at[1]); await sleep(300)
      const save = (await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').slice(-1)`))[0]
      console.log('  desligou:', JSON.stringify(save?.dock?.trayMenu), ok(save?.dock?.trayMenu === false), '| ícones da bandeja intactos:', ok(save?.dock?.tray === true))
    }
  }

  return {
    // O minimenu do botão direito no menu do "^": linhas, encaixe e PNGs (M e G, dock embaixo e no topo)
    async 'bandeja-menu'() {
      try {
        for (const edge of ['bottom', 'top']) for (const size of ['M', 'G']) await runSize(size, edge)
      } finally { await resetView() }
    },
    // Ações e estados do Fechar (Menu do app, Abrir, Fechar, Forçar, Cancelar, admin) e o ícone promovido do dock
    async 'bandeja-menu-acoes'() {
      try {
        await runActions()
        for (const edge of ['bottom', 'top']) for (const size of ['M', 'G']) await runDock(size, edge)
      } finally { await resetView() }
    },
    // Apps › Bandeja e Ajustes › Dock
    async 'bandeja-menu-apps'() {
      try {
        for (const size of ['M', 'G']) await runApps(size)
        for (const edge of ['bottom', 'top']) for (const size of ['M', 'G']) await runSettings(size, edge)
      } finally { await resetView() }
    },
  }
}
