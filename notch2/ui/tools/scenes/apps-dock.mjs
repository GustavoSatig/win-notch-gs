// Cenas do preview: aba Apps no Modo Dock só com a busca e a Bandeja (o dock já tem fixados e janelas abertas). M e G.
// Confere: sem "Fixados" nem "Janelas abertas"; a grade da Bandeja aparece; "calc" mostra os resultados e o alfinete "Fixar no dock"; o Esc limpa a busca;
// sem a capacidade tray aparece a dica; shellOpen com part 'tray' abre a Bandeja no Dock; o host não lê as janelas (appsWatch); no Modo Notch ainda há "Fixados" e "Janelas abertas"; sem corte.
// O preview não tem host: a cena confere o que a interface mostra e manda. Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, clickText, sleep, load, hoverOpen, SETTINGS, SESSIONS, DOCK_SETTINGS, pngIcon, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const BASE_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const IDLE = [SESSIONS[1]]
  const ICONS = ['claude', 'vscode', 'calc', 'explorer', 'studio', 'beamng', 'spot']
  const SEARCH = 'input[placeholder^="Buscar app"]'
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')

  const A = (id, name) => ({ id, name, icon: 'app:' + id })
  const START = [A('calc', 'Calculator'), A('claude', 'Claude'), A('vscode', 'Visual Studio Code'), A('explorer', 'File Explorer')]
  const tray = (id, name, o = {}) => ({ id, name, tooltip: null, icon: 'app:tray:' + id + ':1', open: o.open ?? 'window', hasWindow: (o.open ?? 'window') === 'window', promoted: false, menu: o.menu ?? false, close: true })
  const TRAY = [tray('dk', 'Docker Desktop', { menu: true, open: 'click' }), tray('ls', 'Lightshot', { menu: true, open: 'click' }), tray('fc', 'FortiClient'), tray('dc', 'Discord'), tray('sp', 'Spotify')]

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const caps = (map) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const has = (text) => evaluate(`[...document.querySelectorAll('.notch p, .notch section')].some((e) => e.textContent.includes(${JSON.stringify(text)}))`)
  const press = async (key, vk) => {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode: vk })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: vk })
    await sleep(300)
  }
  const type = async (text) => {
    await evaluate(`document.querySelector(${JSON.stringify(SEARCH)})?.focus()`); await sleep(120)
    await call('Input.insertText', { text }); await sleep(400)
  }

  // Nada passando do fundo do painel nem do cartão (a lista de ícones rola dentro do cartão)
  async function fitCheck(name) {
    const r = await evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = []; const limit = nb.bottom - 14;
      const scrollerOf = (e) => { for (let a = e.parentElement; a && a !== n; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if (o === 'auto' || o === 'scroll') return a } return null };
      for (const e of n.querySelectorAll('section.card, section.card *')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height || scrollerOf(e)) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-glow')) continue;
        if (r.bottom > limit + 0.5) out.push('passa do fundo: ' + (e.textContent || e.tagName).trim().slice(0, 26));
        if (r.right > nb.right - 14 + 0.5 || r.left < nb.left + 14 - 0.5) out.push('lateral: ' + (e.textContent || e.tagName).trim().slice(0, 26));
      }
      for (const sec of n.querySelectorAll('section.card')) {
        const o = getComputedStyle(sec).overflowY;
        if (sec.scrollHeight > sec.clientHeight + 1 && o !== 'auto' && o !== 'scroll') out.push('cartão cortado (' + (sec.scrollHeight - sec.clientHeight) + 'px)');
      }
      return [...new Set(out)].slice(0, 6);
    })()`)
    console.log('  CORTE (' + name + '):', r.length ? r.join('; ') : 'nenhum', ok(r.length === 0))
  }

  async function feed() {
    await host({ type: 'appList', apps: START, pinned: [START[1], START[2]].map((a) => ({ ...a, missing: false })) })
    await host({ type: 'windows', windows: [{ id: '1', title: 'notch.tsx - note-setup', app: 'Visual Studio Code', icon: 'app:vscode' }] })
    for (const a of ICONS) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    for (const [i, t] of TRAY.entries()) await host({ type: 'image', key: t.icon, data: pngIcon(ICONS[i % ICONS.length]) })
    await host({ type: 'tray', items: TRAY, full: true })
    await sleep(300)
  }

  // Dock embaixo, painel aberto na aba Apps
  async function openDock(v, capMap = { tray: true, dock: true, taskbar: true }) {
    await setView(v)
    await load({ settings: { ...DOCK_SETTINGS, layout: 'dock' }, placement: BASE_PLACEMENT, sessions: IDLE })
    await host(caps(capMap))
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
    await feed()
    await sleep(500)
    await host({ type: 'shellOpen', part: 'apps' }); await sleep(700) // a Win abre a aba Apps (o dock não tem mais o botão ⊞)
  }

  async function runSize(sizeName) {
    const v = VIEWS[sizeName]
    const tag = sizeName.toLowerCase()
    console.log('== Apps no Modo Dock, ' + sizeName)
    await openDock(v)
    console.log('  painel aberto na aba Apps:', ok(Boolean(await center(SEARCH))))
    const noFixados = !(await has('Fixados')) && !(await has('Janelas abertas'))
    console.log('  sem "Fixados" nem "Janelas abertas":', ok(noFixados))
    console.log('  sem as abas Janelas abertas | Bandeja:', ok((await evaluate(`document.querySelectorAll('.notch [role="tab"]').length`)) === 0))
    const grid = await evaluate(`[...document.querySelectorAll('.notch button span.truncate')].map((s) => s.textContent.trim())`)
    console.log('  grade da Bandeja:', JSON.stringify(grid), ok(await has('Bandeja') && grid.length === TRAY.length))
    const watch = (await sent('appsWatch')).filter((m) => m.on)
    console.log('  o host não lê as janelas (appsWatch on):', watch.length, ok(watch.length === 0))
    await fitCheck('bandeja')
    await shotFull('apps-dock-' + tag + '-1-bandeja', v)

    // "calc": resultados com o alfinete do dock; o Esc limpa a busca e a Bandeja volta
    await type('calc')
    const results = await evaluate(`[...document.querySelectorAll('.notch span.truncate')].map((s) => s.textContent.trim())`)
    console.log('  resultados de "calc":', JSON.stringify(results), ok(results.includes('Calculator')))
    const pin = await evaluate(`[...document.querySelectorAll('.notch button[title]')].map((b) => b.title).filter((t) => /dock$/.test(t))`)
    console.log('  alfinete:', JSON.stringify(pin), ok(pin.length > 0 && pin.every((t) => t === 'Fixar no dock' || t === 'Tirar do dock')))
    await fitCheck('resultados')
    await shotFull('apps-dock-' + tag + '-2-busca', v)
    await press('Escape', 27)
    console.log('  Esc limpou a busca e a Bandeja voltou:', ok((await evaluate(`document.querySelector(${JSON.stringify(SEARCH)}).value`)) === '' && (await has('Bandeja'))))

    // Sem a capacidade tray: só a dica
    await openDock(v, { tray: false, dock: true, taskbar: true })
    const hint = await has('Busque um app acima. Os fixados e as janelas abertas ficam no dock.')
    console.log('  sem tray: dica à vista e sem grade:', ok(hint && !(await has('Lendo a bandeja'))))
    await shotFull('apps-dock-' + tag + '-3-sem-tray', v)
  }

  return {
    async 'apps-dock'() {
      try {
        for (const size of ['M', 'G']) await runSize(size)

        // shellOpen com part 'tray' no Dock abre a Bandeja
        const v = VIEWS.M
        console.log('== shellOpen tray no Dock')
        await setView(v)
        await load({ settings: { ...DOCK_SETTINGS, layout: 'dock' }, placement: BASE_PLACEMENT, sessions: IDLE })
        await host(caps({ tray: true, dock: true, taskbar: true }))
        await host({ type: 'dock', apps: baseApps(), foreground: null })
        await feed()
        await host({ type: 'shellOpen', part: 'tray' }); await sleep(900)
        const grid = await evaluate(`document.querySelectorAll('.notch button span.truncate').length`)
        console.log('  Bandeja aberta:', ok((await has('Bandeja')) && grid === TRAY.length))
        await fitCheck('shellOpen tray')

        // Modo Notch: fica como era (Fixados e Janelas abertas)
        console.log('== Modo Notch (regressão)')
        await setView(VIEWS.M)
        await load({ settings: { ...SETTINGS, layout: 'notch' }, sessions: IDLE })
        await host(caps({ tray: true, taskbar: true }))
        await feed()
        await hoverOpen(); await clickText('Apps'); await sleep(500)
        console.log('  "Fixados" e "Janelas abertas" à vista:', ok((await has('Fixados')) && (await has('Janelas abertas'))))
        const pinTitle = await evaluate(`document.querySelector('.notch button[title="Desafixar"]') ? 'Desafixar' : null`)
        console.log('  botão de desafixar do Notch intacto:', ok(pinTitle === 'Desafixar'))
        await shotFull('apps-dock-notch-regressao', VIEWS.M)
      } finally { await resetView() }
    },
  }
}
