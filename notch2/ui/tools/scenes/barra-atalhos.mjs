// Cenas do preview: botões e atalhos da barra no dock (T2). Botão direito no ⊞ (Win+X), Visão de tarefas, Shift+clique (nova instância),
// roda do mouse no volume, indicador do teclado, arquivo arrastado sobre um ícone, "Gerenciador" no menu rápido e os atalhos novos do menu
// "Windows" da aba Apps; com a capacidade taskbar desligada nada disso aparece. M e G, tema Padrão e Floresta, dock embaixo e no topo.
// O preview não tem host: a cena confere o que a interface manda. Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, sleep, load, SETTINGS, SESSIONS, DOCK_SETTINGS, pngIcon, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const FOREST = { background: { color: '#132219', top: '#050A07', moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } }
  const forestStyle = { dockSameAsNotch: true, notch: FOREST, dock: FOREST, limitOnEdge: true }
  const BASE_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const TOP_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'dock', edgeGap: 0, edge: 'top' }
  const IDLE = [SESSIONS[1]]
  const TWO_LAYOUTS = { current: '4160416', layouts: [{ id: '4160416', label: 'ABNT', name: 'Português (Brasil)' }, { id: '4090409', label: 'US', name: 'Inglês (EUA)' }] }
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }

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
  const has = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const label = (a) => `button[aria-label="${a}"]`

  async function loadDock(v, edge, { themed = false, status = { ...STATUS, kb: TWO_LAYOUTS }, capsMap = null, apps = baseApps() } = {}) {
    await setView(v)
    const settings = { ...DOCK_SETTINGS, ...(themed ? { style: forestStyle } : {}) }
    await load({ settings, placement: edge === 'top' ? TOP_PLACEMENT : BASE_PLACEMENT, sessions: IDLE })
    if (capsMap) await host(caps(capsMap))
    await host({ type: 'dock', apps, foreground: null })
    await host({ type: 'dockStatus', ...status })
    for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio', 'beamng']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(900)
    await away(v, edge); await sleep(300)
  }

  // Dock inteiro dentro da janela, nada cortado e sem passar de 800 px (DOCK_MAX_W); mostra a largura
  async function fit(name, v) {
    const r = await evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
      const res = { w: Math.round(nb.width), h: Math.round(nb.height), left: Math.round(nb.left), right: Math.round(innerWidth - nb.right) };
      if (nb.width > 820) out.push('largura > 820');
      if (nb.left < 0 || nb.right > innerWidth + 0.5) out.push('dock sai da janela');
      for (const e of n.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (r.bottom > nb.bottom + 0.5 || r.top < nb.top - 0.5) out.push('vertical: ' + (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30));
        if (r.right > nb.right + 0.5 || r.left < nb.left - 0.5) out.push('lateral: ' + (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 40));
      }
      const mid = [...n.querySelectorAll('div')].find((d) => d.style.width && d.className.includes('overflow-x-auto'));
      res.vagas = mid ? Math.round(parseFloat(mid.style.width) / 32) : null;
      res.apps = mid ? mid.querySelectorAll('button').length : null;
      return { res, out: [...new Set(out)].slice(0, 8) };
    })()`)
    console.log('  ' + name + ':', JSON.stringify(r.res), r.out.length ? 'PROBLEMA ' + r.out.join('; ') : 'ok')
    return r
  }

  // Mouse com modificador (o ajudante do preview não passa modifiers): 8 = Shift
  const shiftClick = async (x, y) => {
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 })
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, modifiers: 8 })
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1, modifiers: 8 })
    await sleep(400)
  }
  const wheel = async (x, y, deltaY) => {
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 })
    await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY })
    await sleep(120)
  }
  // Arrasto de arquivo sobre um elemento (eventos sintéticos: o Edge headless não tem arrasto do sistema)
  const dragEvent = (sel, type) =>
    evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); const dt = new DataTransfer(); dt.items.add(new File(['x'], 'nota.txt', { type: 'text/plain' }));
      const e = new DragEvent(${JSON.stringify(type)}, { bubbles: true, cancelable: true, dataTransfer: dt }); el.dispatchEvent(e); return e.defaultPrevented })()`)

  async function runSize(sizeName, themed, edge) {
    const v = VIEWS[sizeName]
    const tag = (themed ? 'floresta-' : 'padrao-') + sizeName.toLowerCase() + '-' + (edge === 'top' ? 'topo' : 'base')
    console.log('== tamanho ' + sizeName + (themed ? ' (Floresta)' : ' (Padrão)') + ', dock ' + (edge === 'top' ? 'no topo' : 'embaixo'))
    await loadDock(v, edge, { themed })
    await fit('dock com os botões novos', v)
    await shotEdge('barra-' + tag + '-1-dock', v, edge, 110)

    // Botão direito no ⊞: Win+X, e o menu rápido do notch NÃO abre junto
    const start = await center(label('Apps: buscar e fixados'))
    await clearSent(); await click(start[0], start[1], 'right'); await sleep(500)
    const keys = await sent('taskbarKey')
    console.log('  botão direito no ⊞:', JSON.stringify(keys), ok(keys.length === 1 && keys[0].key === 'powerMenu'), '| menu rápido aberto?', await has('button[aria-label="Fechar notch"]'))
    const title = await evaluate(`document.querySelector(${JSON.stringify(label('Apps: buscar e fixados'))}).title`)
    console.log('  dica do ⊞:', JSON.stringify(title), ok(/botão direito: menu do Windows/.test(title)))

    // Visão de tarefas fica logo depois do ⊞
    const order = await evaluate(`[...document.querySelectorAll('.notch button[data-dock-item]')].slice(0, 4).map((b) => b.getAttribute('aria-label'))`)
    console.log('  ordem dos primeiros botões:', JSON.stringify(order), ok(order[1] === 'Apps: buscar e fixados' && order[2] === 'Visão de tarefas'))
    const tv = await center(label('Visão de tarefas'))
    await clearSent(); await click(tv[0], tv[1]); await sleep(400)
    const tvk = await sent('taskbarKey')
    console.log('  Visão de tarefas:', JSON.stringify(tvk), ok(tvk.length === 1 && tvk[0].key === 'taskview'))

    // Shift+clique: nova instância nos apps que dá (dockLaunch); sem entrada no Iniciar o clique é o normal
    const vs = await center('button[aria-label^="Visual Studio Code"]')
    await clearSent(); await shiftClick(vs[0], vs[1])
    const launch = await sent('dockLaunch'); const clicks = await sent('dockClick')
    console.log('  Shift+clique no VS Code:', JSON.stringify(launch), '| dockClick:', clicks.length, ok(launch.length === 1 && launch[0].key === 'aumid:vscode' && clicks.length === 0))
    await evaluate(`document.querySelector('button[aria-label^="Navegador"]').scrollIntoView({ inline: 'center' })`); await sleep(200)
    const nav = await center('button[aria-label^="Navegador"]')
    await clearSent(); await shiftClick(nav[0], nav[1])
    console.log('  Shift+clique no app sem entrada no Iniciar:', JSON.stringify(await sent('dockLaunch')), JSON.stringify(await sent('dockClick')), '(esperado: só dockClick)')
    await clearSent(); await click(vs[0], vs[1]); await sleep(400)
    console.log('  clique normal no VS Code:', JSON.stringify(await sent('dockClick')), '| dockLaunch:', (await sent('dockLaunch')).length, ok((await sent('dockLaunch')).length === 0))

    // Roda do mouse no status: sobe de 2 em 2 sem esperar o host; a dica avisa
    const st = await center(label('Rede, som e bateria'))
    await clearSent(); await wheel(st[0], st[1], -100); await wheel(st[0], st[1], -100); await wheel(st[0], st[1], 100)
    const vols = (await sent('volume')).map((m) => m.value)
    console.log('  roda no status (cima, cima, baixo):', JSON.stringify(vols), ok(vols.join() === '42,44,42'))
    await host({ type: 'dockStatus', ...STATUS, volume: 42, kb: TWO_LAYOUTS }); await sleep(200)
    await clearSent(); await wheel(st[0], st[1], -100)
    console.log('  depois do host confirmar 42:', JSON.stringify((await sent('volume')).map((m) => m.value)), '(esperado 44)')
    const statusTitle = await evaluate(`document.querySelector(${JSON.stringify(label('Rede, som e bateria'))}).title`)
    console.log('  dica do status:', JSON.stringify(statusTitle), ok(/roda do mouse: volume/.test(statusTitle)))
    // Volume no teto e no piso não manda nada novo
    await host({ type: 'dockStatus', ...STATUS, volume: 100, kb: TWO_LAYOUTS }); await sleep(200)
    await clearSent(); await wheel(st[0], st[1], -100)
    console.log('  no 100, roda para cima:', JSON.stringify(await sent('volume')), '(esperado vazio)')
    await host({ type: 'dockStatus', ...STATUS, kb: TWO_LAYOUTS }); await sleep(200)

    // Indicador do teclado: ABNT; clique pede o próximo layout
    const kb = await evaluate(`(() => { const b = document.querySelector('button[aria-label^="Teclado"]'); return b ? { text: b.textContent.trim(), title: b.title } : null })()`)
    console.log('  indicador:', JSON.stringify(kb), ok(kb && kb.text === 'ABNT' && /clique troca/.test(kb.title)))
    const kbc = await center('button[aria-label^="Teclado"]')
    await clearSent(); await click(kbc[0], kbc[1]); await sleep(300)
    const kbl = await sent('kbLayout')
    console.log('  clique no indicador:', JSON.stringify(kbl), ok(kbl.length === 1 && kbl[0].id === '4090409'))
    await host({ type: 'dockStatus', ...STATUS, kb: { ...TWO_LAYOUTS, current: '4090409' } }); await sleep(250)
    console.log('  depois do host (US):', await evaluate(`document.querySelector('button[aria-label^="Teclado"]').textContent.trim()`))
    await shotEdge('barra-' + tag + '-2-teclado-us', v, edge, 110)
    await host({ type: 'dockStatus', ...STATUS }); await sleep(250)
    console.log('  um layout só: indicador some?', ok(!(await has('button[aria-label^="Teclado"]'))))
    await host({ type: 'dockStatus', ...STATUS, kb: TWO_LAYOUTS }); await sleep(250)

    // Arquivo arrastado e parado sobre o VS Code (0,6 s) traz a janela mais recente (w2); sair antes não faz nada
    const sel = 'button[aria-label^="Visual Studio Code"]'
    await clearSent(); await dragEvent(sel, 'dragenter'); await sleep(300); await dragEvent(sel, 'dragleave'); await sleep(600)
    console.log('  arrasto que saiu antes de 0,6 s:', JSON.stringify(await sent('dockWindow')), '(esperado vazio)')
    await clearSent(); await dragEvent(sel, 'dragenter'); await sleep(750)
    const dw = await sent('dockWindow')
    console.log('  arrasto parado 0,75 s:', JSON.stringify(dw), ok(dw.length === 1 && dw[0].id === 'w2' && dw[0].action === 'focus'))
    await clearSent(); await dragEvent('button[aria-label^="Calculator"]', 'dragenter'); await sleep(750)
    console.log('  arrasto sobre app sem janela:', JSON.stringify(await sent('dockWindow')), '(esperado vazio)')
    // Soltar não navega: dragover e drop cancelados na janela toda
    const over = await dragEvent('body', 'dragover'); const drop = await dragEvent('button[aria-label^="Visual Studio Code"]', 'drop')
    console.log('  dragover e drop cancelados:', over, drop, ok(over && drop))

    // Menu rápido no dock: "Gerenciador" (Gerenciador de Tarefas); o menu cabe na janela
    const clock = await center('button[aria-label="Abrir a Agenda"]')
    await clearSent(); await click(clock[0], clock[1], 'right'); await sleep(700)
    const qm = await evaluate(`(() => { const b = document.querySelector('button[aria-label="Gerenciador"]'); if (!b) return null; const c = document.querySelector('[data-part="card"]').getBoundingClientRect(); const r = b.getBoundingClientRect(); return { title: b.title, inside: r.left >= c.left && r.right <= c.right, card: Math.round(c.width), win: innerWidth } })()`)
    console.log('  menu rápido:', JSON.stringify(qm), ok(qm && qm.inside && qm.card <= qm.win))
    await shotFull('barra-' + tag + '-3-menu-rapido', v)
    if (qm) {
      const g = await center('button[aria-label="Gerenciador"]')
      await clearSent(); await click(g[0], g[1]); await sleep(400)
      console.log('  clique no Gerenciador:', JSON.stringify(await sent('launch')), ok((await sent('launch'))[0]?.target === 'taskmgr'))
    }
    await away(v, edge); await sleep(1900)

    // Menu "Windows" da aba Apps: os 3 itens que só o Windows tem (Win+K, Luz noturna, Acessibilidade) e o que cada um manda; Avião, Hotspot e Projetar saíram (têm botão na aba Note)
    const s2 = await center(label('Apps: buscar e fixados'))
    await click(s2[0], s2[1]); await sleep(900)
    await clickText('Windows'); await sleep(400)
    const items = await evaluate(`[...document.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent.trim())`)
    console.log('  menu Windows:', JSON.stringify(items), ok(items.length === 7 && !items.includes('Projetar a tela') && !items.includes('Modo avião') && !items.includes('Zona Wi-Fi (hotspot)')))
    await sleep(200)
    const clipped = await evaluate(`(() => { const m = document.querySelector('[role="menu"]'); if (!m) return null; const c = document.querySelector('[data-part="card"]').getBoundingClientRect(); const r = m.getBoundingClientRect(); return { top: Math.round(r.top - c.top), bottom: Math.round(c.bottom - r.bottom), left: Math.round(r.left - c.left), right: Math.round(c.right - r.right), w: Math.round(r.width), h: Math.round(r.height) } })()`)
    console.log('  menu Windows dentro do cartão (folgas):', JSON.stringify(clipped), ok(clipped && clipped.top >= 0 && clipped.bottom >= 8 && clipped.left >= 0 && clipped.right >= 0))
    await shotFull('barra-' + tag + '-4-menu-windows', v)
    const expect = [['Transmitir para uma tela', 'taskbarKey', 'cast'], ['Luz noturna', 'launch', 'nightlight'], ['Acessibilidade', 'launch', 'access']]
    const got = []
    for (const [text, type, val] of expect) {
      if (!(await has('[role="menu"]'))) {
        // cada item fecha o painel (onDone): reabre a aba Apps e o menu
        await away(v, edge); await sleep(1900)
        const again = await center(label('Apps: buscar e fixados'))
        await click(again[0], again[1]); await sleep(900)
        await clickText('Windows'); await sleep(300)
      }
      await clearSent()
      const pos = await evaluate(`(() => { const b = [...document.querySelectorAll('[role="menuitem"]')].find((x) => x.textContent.trim() === ${JSON.stringify(text)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      if (!pos) { got.push(text + ': ITEM FALTANDO'); continue }
      await click(pos[0], pos[1]); await sleep(350)
      const m = (await sent(type))[0]
      got.push(text + ' → ' + (m ? (m.key || m.target) : 'nada') + ((m?.key || m?.target) === val ? '' : ' ERRADO'))
    }
    console.log('  itens novos:', JSON.stringify(got))
  }

  return {
    // Todos os botões e atalhos: M e G, Padrão e Floresta, dock embaixo e no topo
    async 'barra-atalhos'() {
      try {
        for (const edge of ['bottom', 'top']) for (const themed of [false, true]) for (const size of ['M', 'G']) await runSize(size, themed, edge)
      } finally { await resetView() }
    },

    // Sem a capacidade taskbar (Linux ou host antigo): nenhum botão do Windows, sem Gerenciador e sem o menu "Windows"; o ⊞ não tem botão direito
    async 'barra-atalhos-sem-taskbar'() {
      try {
        const v = VIEWS.M
        await loadDock(v, 'bottom', { capsMap: { taskbar: false }, status: { ...STATUS } })
        await fit('dock sem taskbar', v)
        await shotEdge('barra-sem-taskbar-1-dock', v, 'bottom', 110)
        console.log('  Visão de tarefas existe?', await has(label('Visão de tarefas')), '(esperado false)')
        const start = await center(label('Apps: buscar e fixados'))
        await clearSent(); await click(start[0], start[1], 'right'); await sleep(500)
        console.log('  botão direito no ⊞:', JSON.stringify(await sent('taskbarKey')), '(esperado vazio)')
        const title = await evaluate(`document.querySelector(${JSON.stringify(label('Apps: buscar e fixados'))}).title`)
        console.log('  dica do ⊞:', JSON.stringify(title), ok(title === 'Apps: buscar e fixados'))
        // o botão direito no ⊞ sem a capacidade cai no menu rápido do notch (nada de Win+X)
        await away(v, 'bottom'); await sleep(1900)
        const clock = await center('button[aria-label="Abrir a Agenda"]')
        await click(clock[0], clock[1], 'right'); await sleep(700)
        console.log('  menu rápido: Gerenciador?', await has('button[aria-label="Gerenciador"]'), '(esperado false) | Fechar notch?', await has('button[aria-label="Fechar notch"]'))
        await shotFull('barra-sem-taskbar-2-menu-rapido', v)
        await away(v, 'bottom'); await sleep(1900)
        const s2 = await center(label('Apps: buscar e fixados'))
        await click(s2[0], s2[1]); await sleep(900)
        console.log('  aba Apps: botão "Windows"?', await evaluate(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Windows')`), '(esperado false)')
        await shotFull('barra-sem-taskbar-3-apps', v)
      } finally { await resetView() }
    },
  }
}
