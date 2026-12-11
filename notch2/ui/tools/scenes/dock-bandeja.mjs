// Cenas do preview: ícones promovidos da bandeja do Windows à vista no dock, antes do "^" (T7).
// Cena com 3 promovidos e 2 não: só os 3 aparecem; clique manda trayOpen; botão direito manda taskbarKey tray (Win+B) e não abre o menu rápido.
// Largura (M e G, muitos apps), opção desligada, Modo Jogo e sem a capacidade tray. M e G, tema Padrão e Floresta, dock embaixo e no topo.
// O preview não tem host: a cena confere o que a interface manda. Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, sleep, load, SETTINGS, SESSIONS, DOCK_SETTINGS, pngIcon, baseApps, manyApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const FOREST = { background: { color: '#132219', top: '#050A07', moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } }
  const forestStyle = { dockSameAsNotch: true, notch: FOREST, dock: FOREST, limitOnEdge: true }
  const BASE_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const TOP_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'dock', edgeGap: 0, edge: 'top' }
  const IDLE = [SESSIONS[1]]
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: true }

  const tray = (id, name, promoted, o = {}) => ({ id, name, tooltip: o.tooltip ?? null, icon: 'app:tray:' + id + ':1', open: o.open ?? 'window', hasWindow: (o.open ?? 'window') === 'window', promoted })
  // 3 promovidos (Discord, Spotify, Notion) e 2 que não (Steam, Docker Desktop)
  const FIVE = [tray('d1', 'Discord', true, { tooltip: 'Discord - 2 mensagens' }), tray('s1', 'Spotify', true), tray('n1', 'Notion', true), tray('st', 'Steam', false), tray('dk', 'Docker Desktop', false)]
  const EIGHT = ['Discord', 'Spotify', 'Notion', 'TeamSpeak', 'OneDrive', 'Razer', 'Docker', 'Outlook'].map((n, i) => tray('p' + i, n, true))
  const ICONS = ['claude', 'vscode', 'calc', 'explorer', 'studio', 'beamng', 'spot']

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
  const shown = () => evaluate(`[...document.querySelectorAll('[data-tray-item]')].map((b) => b.dataset.trayItem)`)

  async function loadDock(v, edge, { themed = false, dockOver = {}, apps = baseApps(), items = FIVE, capMap = null } = {}) {
    await setView(v)
    const settings = { ...DOCK_SETTINGS, dock: { ...DOCK, ...dockOver, edge: edge === 'top' ? 'top' : 'bottom' }, ...(themed ? { style: forestStyle } : {}) }
    await load({ settings, placement: edge === 'top' ? TOP_PLACEMENT : BASE_PLACEMENT, sessions: IDLE })
    if (capMap) await host(caps(capMap))
    await host({ type: 'dock', apps, foreground: null })
    await host({ type: 'dockStatus', ...STATUS })
    for (const a of ICONS) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    for (const [i, t] of items.entries()) await host({ type: 'image', key: t.icon, data: pngIcon(ICONS[i % ICONS.length]) })
    await host({ type: 'tray', items, full: true })
    await sleep(900)
    await away(v, edge); await sleep(300)
  }

  // Dock inteiro dentro da janela e sem corte; devolve a largura
  async function fit(name, v) {
    const r = await evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
      if (nb.width > 820) out.push('largura > 820');
      if (nb.left < 0 || nb.right > innerWidth + 0.5) out.push('dock sai da janela');
      for (const e of n.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (r.bottom > nb.bottom + 0.5 || r.top < nb.top - 0.5) out.push('vertical: ' + (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30));
      }
      for (const e of n.querySelectorAll('[data-tray-item]')) { const r = e.getBoundingClientRect(); if (r.right > nb.right + 0.5 || r.left < nb.left - 0.5) out.push('ícone da bandeja fora do dock: ' + e.dataset.trayItem) }
      return { w: Math.round(nb.width), out: [...new Set(out)].slice(0, 8) };
    })()`)
    console.log('  ' + name + ':', 'largura', r.w, r.out.length ? 'PROBLEMA ' + r.out.join('; ') : 'ok')
    return r.w
  }

  // M mostra os 3 promovidos; G (janela de 782) só tem lugar para os 2 primeiros: o corte vem da largura, sempre do fim da lista
  const prefixOk = (ids, sizeName) => { const all = ['d1', 's1', 'n1']; return JSON.stringify(ids) === JSON.stringify(all.slice(0, ids.length)) && ids.length >= (sizeName === 'M' ? 3 : 2) }

  async function runSize(sizeName, themed, edge) {
    const v = VIEWS[sizeName]
    const tag = (themed ? 'floresta-' : 'padrao-') + sizeName.toLowerCase() + '-' + (edge === 'top' ? 'topo' : 'base')
    console.log('== tamanho ' + sizeName + (themed ? ' (Floresta)' : ' (Padrão)') + ', dock ' + (edge === 'top' ? 'no topo' : 'embaixo'))
    await loadDock(v, edge, { themed })
    const ids = await shown()
    console.log('  à vista:', JSON.stringify(ids), ok(prefixOk(ids, sizeName)))
    const watch = (await sent('trayWatch')).filter((m) => m.on)
    console.log('  trayWatch ao mostrar o dock:', JSON.stringify(watch), ok(watch.length === 1 && watch[0].full === false))
    await fit('dock', v)
    await shotEdge('bandeja-' + tag + '-1-repouso', v, edge, 110)

    // Clique abre o app (trayOpen com o id); não abre painel nem menu
    const d = await center('[data-tray-item="d1"]')
    await clearSent(); await click(d[0], d[1]); await sleep(300)
    const opens = await sent('trayOpen')
    console.log('  clique no Discord:', JSON.stringify(opens), ok(opens.length === 1 && opens[0].id === 'd1'), '| painel aberto:', await evaluate(`!!document.querySelector('[data-part="card"][data-open="true"]')`))
    await away(v, edge); await sleep(300)

    // Botão direito: Bandeja do Windows (Win+B); o menu rápido do notch não abre
    const s = await center('[data-tray-item="s1"]')
    await clearSent(); await click(s[0], s[1], 'right'); await sleep(500)
    const keys = await sent('taskbarKey')
    const menuOpen = await evaluate(`!!document.querySelector('[data-part="card"]')`)
    console.log('  botão direito no Spotify:', JSON.stringify(keys), ok(keys.length === 1 && keys[0].key === 'tray'), '| trayOpen:', (await sent('trayOpen')).length, ok((await sent('trayOpen')).length === 0), '| cartão/menu na tela:', menuOpen, ok(!menuOpen))
    await away(v, edge); await sleep(300)

    // Dica ao parar o mouse: nome e botão direito
    const tip = await evaluate(`[...document.querySelectorAll('[data-tray-item]')].map((b) => b.title)`)
    console.log('  dicas:', JSON.stringify(tip), ok(tip[0].startsWith('Discord · Discord - 2 mensagens') && tip.every((t) => t.includes('Bandeja do Windows'))))
    await shotEdge('bandeja-' + tag + '-2-depois', v, edge, 110)

    // Ícone sem foto ainda: o quadradinho no lugar (nada de imagem quebrada)
    await host({ type: 'tray', items: [tray('x1', 'App sem foto', true)].map((t) => ({ ...t, icon: null })), full: false }); await sleep(300)
    const noIcon = await evaluate(`(() => { const b = document.querySelector('[data-tray-item="x1"]'); return b ? { img: !!b.querySelector('img'), w: Math.round(b.getBoundingClientRect().width) } : null })()`)
    console.log('  sem foto:', JSON.stringify(noIcon), ok(noIcon && !noIcon.img))
    await host({ type: 'tray', items: FIVE.filter((t) => t.promoted), full: false }); await sleep(300)
    console.log('  leitura leve (só os 3): à vista', JSON.stringify(await shown()), ok(prefixOk(await shown(), sizeName)))
  }

  const lastSave = async () => (await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').slice(-1)`))[0] ?? null
  async function openModo(v, settings, placement) {
    await setView(v)
    await load({ settings, sessions: IDLE, placement })
    await host(caps({})); await sleep(200)
    const y = placement.edge === 'top' ? 20 : v.h - 20
    await click(v.w / 2, y, 'right'); await sleep(500)
    await clickText('Ajustes'); await sleep(500)
    await clickText('Dock', '[class*="grid-cols-[120px"] > nav > button'); await sleep(300)
  }
  const settingsClip = async (name) => {
    const r = await evaluate(`(() => {
      const card = document.querySelector('[data-part="card"]').getBoundingClientRect(); const out = [];
      for (const sec of document.querySelectorAll('[data-part="card"] section.card')) {
        const sb = sec.getBoundingClientRect();
        if (sec.scrollHeight > sec.clientHeight + 1) out.push('coluna rola: ' + sec.scrollHeight + ' > ' + sec.clientHeight);
        for (const e of sec.querySelectorAll('*')) {
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          if (r.bottom > sb.bottom - 2) out.push('passa da coluna (' + Math.round(r.bottom - sb.bottom) + ' px): ' + (e.textContent || e.tagName).trim().slice(0, 30));
          if (r.right > sb.right + 0.5) out.push('passa da direita: ' + (e.textContent || e.tagName).trim().slice(0, 30));
          if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 40));
        }
        if (sb.bottom > card.bottom - 6) out.push('coluna passa do cartão: ' + Math.round(sb.bottom - card.bottom));
      }
      return [...new Set(out)].slice(0, 10);
    })()`)
    console.log('  cortes (' + name + '):', r.length ? '\n    ' + r.join('\n    ') : 'nenhum')
  }
  async function runSettings(sizeName, themed, edge) {
    const v = VIEWS[sizeName]
    const tag = (themed ? 'floresta-' : 'padrao-') + sizeName.toLowerCase() + '-' + (edge === 'top' ? 'topo' : 'base')
    console.log('== Ajustes › Dock, tamanho ' + sizeName + (themed ? ' (Floresta)' : ' (Padrão)') + ', dock ' + (edge === 'top' ? 'no topo' : 'embaixo'))
    const settings = { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: edge === 'top' ? 'top' : 'bottom' }, ...(themed ? { style: forestStyle } : {}) }
    await openModo(v, settings, edge === 'top' ? TOP_PLACEMENT : BASE_PLACEMENT)
    const row = await evaluate(`(() => { const r = document.querySelector('[data-setting="dock.tray"]'); if (!r) return null; return { text: r.textContent.trim().slice(0, 40), on: r.getAttribute('aria-checked') } })()`)
    console.log('  linha:', JSON.stringify(row), ok(row && row.text.startsWith('Ícones da bandeja') && row.on === 'true'))
    await settingsClip('Modo ' + tag)
    await shotFull('bandeja-' + tag + '-3-ajustes', v)
    await clearSent()
    await clickText('Ícones da bandeja'); await sleep(300)
    const save = await lastSave()
    console.log('  desligou:', JSON.stringify(save?.dock?.tray), ok(save?.dock?.tray === false), '| outras chaves do dock intactas:', ok(save?.dock?.openApps === true && save?.dock?.thumbnails === true && save?.dock?.openFirst !== false && save?.dock?.edge === (edge === 'top' ? 'top' : 'bottom')))
  }

  return {
    // Cena de 3 promovidos e 2 não: M e G, Padrão e Floresta, dock embaixo e no topo
    async 'dock-bandeja'() {
      try {
        for (const edge of ['bottom', 'top']) for (const themed of [false, true]) for (const size of ['M', 'G']) await runSize(size, themed, edge)
      } finally { await resetView() }
    },

    // Ajustes › Dock: a linha nova cabe (M e G, Padrão e Floresta, dock embaixo e no topo) e liga/desliga
    async 'dock-bandeja-ajustes'() {
      try {
        for (const edge of ['bottom', 'top']) for (const themed of [false, true]) for (const size of ['M', 'G']) await runSettings(size, themed, edge)
      } finally { await resetView() }
    },

    // Largura, opção desligada, Modo Jogo, menu do "^" e sem a capacidade tray
    async 'dock-bandeja-limites'() {
      try {
        for (const edge of ['bottom', 'top']) {
          for (const size of ['M', 'G']) {
            const v = VIEWS[size]
            console.log('== 8 promovidos e muitos apps, ' + size + ', dock ' + (edge === 'top' ? 'no topo' : 'embaixo'))
            for (const n of [3, 6, 12]) {
              await loadDock(v, edge, { apps: n === 3 ? baseApps().slice(0, 3) : manyApps(n), items: EIGHT })
              const ids = await shown()
              const appSlots = await evaluate(`Math.round(document.querySelector('.notch div.overflow-x-auto').getBoundingClientRect().width / 32)`)
              console.log('  ' + n + ' apps: ícones da bandeja', ids.length, '(máx. 6) | vagas de app à vista', appSlots, '(mín. ' + Math.min(n, 4) + ')', ok(ids.length <= 6 && appSlots >= Math.min(n, 4)))
              await fit(n + ' apps', v)
              if (n === 12) await shotEdge('bandeja-limite-' + size.toLowerCase() + '-' + (edge === 'top' ? 'topo' : 'base') + '-8-promovidos', v, edge, 110)
            }
          }
          const v = VIEWS.M
          console.log('== opção desligada, Modo Jogo, menu do ^ e sem capacidade, dock ' + (edge === 'top' ? 'no topo' : 'embaixo'))
          await loadDock(v, edge, { dockOver: { tray: false } })
          console.log('  opção desligada: ícones', (await shown()).length, ok((await shown()).length === 0), '| trayWatch ligado:', (await sent('trayWatch')).filter((m) => m.on).length, ok((await sent('trayWatch')).filter((m) => m.on).length === 0))
          await loadDock(v, edge)
          console.log('  ligada: ícones', (await shown()).length, ok((await shown()).length === 3))
          await clearSent(); await host({ type: 'game', on: true }); await sleep(700)
          console.log('  Modo Jogo: ícones', (await shown()).length, ok((await shown()).length === 0), '| trayWatch off mandado:', JSON.stringify(await sent('trayWatch')), ok((await sent('trayWatch')).some((m) => m.on === false)))
          await host({ type: 'game', on: false }); await sleep(700)
          console.log('  saiu do Modo Jogo: ícones', (await shown()).length, ok((await shown()).length === 3))
          // Menu do ^ pede a lista completa (full) e os ícones continuam à vista
          const caret = await center('button[title="Bandeja"]')
          await clearSent(); await click(caret[0], caret[1]); await sleep(700)
          const w = await sent('trayWatch')
          console.log('  abrir o ^:', JSON.stringify(w), ok(w.length >= 1 && w[w.length - 1].on === true && w[w.length - 1].full === true), '| ícones à vista', (await shown()).length)
          await shotEdge('bandeja-limite-menu-' + (edge === 'top' ? 'topo' : 'base'), v, edge, edge === 'top' ? 320 : 330)
          await loadDock(v, edge, { capMap: { tray: false } })
          console.log('  sem a capacidade tray: ícones', (await shown()).length, ok((await shown()).length === 0), '| botão ^:', await evaluate(`!!document.querySelector('button[title="Bandeja"]')`), '| trayWatch ligado:', (await sent('trayWatch')).filter((m) => m.on).length)
        }
      } finally { await resetView() }
    },
  }
}
