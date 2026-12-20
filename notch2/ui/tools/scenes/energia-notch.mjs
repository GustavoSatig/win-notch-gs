// Cena do preview: Energia › Desligar pelo notch (parte 2 de 3). PREVIEW_SLOT=120.
// O ⏻ do menu rápido (neutro) abre "Desligar e mais"; Reiniciar…, Desligar… e Sair… pedem a contagem de 10 s (powerAsk) e o cartão mostra Agora e Cancelar;
// a do celular (15 s) só tem Cancelar; "Fechar o notch" pede dois cliques; o ⏻ do cabeçalho do painel abre o menu suspenso só com a energia.
// Notch M e G, Dock M e G, Modo fino, temas Padrão e Floresta. Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=120 node tools/preview.mjs <pasta-saida> energia-notch-menu,energia-notch-dock,energia-notch-fino,energia-notch-cabecalho,energia-notch-sem-host
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, sleep, load, SETTINGS, SESSIONS, pngIcon, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const IDLE = [SESSIONS[1]]
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: false, trayMenu: true }
  const side = (color, top) => ({ background: { color, top, moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } })
  const THEMES = { padrao: side('#191923', '#060609'), floresta: side('#132219', '#050A07') }
  const HOST_CAPS = { hibernate: true, powerCountdown: true }

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotEdge = async (name, v, bottom, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: bottom ? v.h - h : 0, width: v.w, height: h, scale: 1.5 } })).data, 'base64'))
  const has = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const clickSel = async (sel) => {
    const c = await center(sel)
    if (!c) { console.log('  não achado:', sel); return false }
    await click(c[0], c[1]); await sleep(450)
    return true
  }
  const sent = async (type) => (await evaluate('window.__sent')).filter((m) => m.type === type)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const away = (v, bottom) => mouse('mouseMoved', 5, bottom ? 5 : v.h - 5)
  const items = () => evaluate(`[...document.querySelectorAll('[data-power-item]')].map((b) => b.getAttribute('data-power-item'))`)
  /** O cartão cabe na janela e nenhum rótulo está cortado */
  const fit = () => evaluate(`(() => {
    const m = document.querySelector('[data-power-menu]'); if (!m) return null
    const c = (m.closest('[data-part="card"]') || m.closest('.notch') || m).getBoundingClientRect()
    const clipped = [...m.querySelectorAll('button')].filter((b) => [...b.querySelectorAll('span')].some((s) => s.scrollWidth > s.clientWidth + 1)).map((b) => b.getAttribute('data-power-item'))
    return { w: Math.round(c.width), h: Math.round(c.height), top: Math.round(c.top), bottom: Math.round(c.bottom), win: [innerWidth, innerHeight], clipped, inside: c.top >= -0.5 && c.bottom <= innerHeight + 0.5 && c.left >= -0.5 && c.right <= innerWidth + 0.5 }
  })()`)

  async function loadNotch(v, theme, { caps = HOST_CAPS, settings = {} } = {}) {
    await setView(v)
    const st = { dockSameAsNotch: true, notch: THEMES[theme], dock: THEMES[theme] }
    await load({ settings: { ...SETTINGS, style: st, layout: 'notch', ...settings }, placement: NOTCH_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
    await sleep(500)
    await away(v, false); await sleep(300)
  }
  async function loadDock(v, theme, caps = HOST_CAPS) {
    await setView(v)
    const st = { dockSameAsNotch: true, notch: THEMES[theme], dock: THEMES[theme] }
    const settings = { ...SETTINGS, style: st, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: 'bottom' } }
    await load({ settings, placement: DOCK_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', ...STATUS })
    for (const a of ['claude', 'vscode', 'calc', 'explorer']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(800)
    await away(v, true); await sleep(300)
  }

  /** Botão direito no notch (ou no dock), ⏻ neutro do menu rápido, e o menu "Desligar e mais" aberto */
  async function openPowerMenu(v, bottom, tag) {
    const at = bottom ? [v.w / 2, v.h - 26] : [v.w / 2, 15]
    await click(at[0], at[1], 'right'); await sleep(700)
    const btn = 'button[aria-label="Desligar e mais"]'
    const rose = await evaluate(`(() => { const b = document.querySelector(${JSON.stringify(btn)}); return b ? /rose|red/.test(b.className) : null })()`)
    console.log('  menu rápido tem o ⏻ "Desligar e mais", neutro (sem vermelho):', ok((await has(btn)) && rose === false), '| sem "Fechar notch":', ok(!(await has('button[aria-label="Fechar notch"]'))))
    await shotEdge(`energia-notch-${tag}-1-menu-rapido`, v, bottom, 100)
    await clickSel(btn)
    await sleep(350)
    return at
  }

  /** Confere o menu de energia aberto e tira a foto */
  async function checkMenu(v, bottom, tag, { hibernate, countdown }) {
    const list = await items()
    const want = ['lock', 'sleep', ...(hibernate ? ['hibernate'] : []), 'restart', 'shutdown', 'signout', 'taskmgr', 'devmgmt', 'terminal', 'settings', 'notchRestart', 'notchQuit']
    console.log('  itens na ordem:', ok(JSON.stringify(list) === JSON.stringify(want)), JSON.stringify(list))
    const labels = await evaluate(`Object.fromEntries([...document.querySelectorAll('[data-power-item]')].map((b) => [b.getAttribute('data-power-item'), b.textContent.trim()]))`)
    console.log('  Hibernar só com a capacidade:', ok(Boolean(labels.hibernate) === hibernate), '| reticências nos itens de contagem:', ok(countdown ? labels.restart === 'Reiniciar…' && labels.shutdown === 'Desligar…' && labels.signout === 'Sair da conta…' : !/…/.test(labels.restart + labels.shutdown + labels.signout)))
    const f = await fit()
    console.log('  cartão cabe na janela, sem rótulo cortado:', ok(f && f.inside && !f.clipped.length), JSON.stringify(f))
    await shotEdge(`energia-notch-${tag}-2-energia`, v, bottom, 360)
  }

  /** Reiniciar… → powerAsk; o host responde com a contagem (aqui simulada); Agora e Cancelar; depois a do celular, só com Cancelar */
  async function checkCountdown(v, bottom, tag) {
    await clearSent()
    await clickSel('[data-power-item="restart"]')
    const asks = await sent('powerAsk')
    console.log('  Reiniciar… manda powerAsk restart (sem launch):', ok(asks.length === 1 && asks[0].action === 'restart' && (await sent('launch')).length === 0))
    await host({ type: 'remotePower', action: 'restart', until: Date.now() + 9500, origin: 'notch' })
    await sleep(900)
    const title = await evaluate(`document.querySelector('[data-remote-power]')?.textContent ?? null`)
    console.log('  cartão da contagem do notch:', ok(await has('[data-power-origin="notch"]')), JSON.stringify(title), '| Agora e Cancelar:', ok((await has('[data-power-now]')) && (await has('[data-power-cancel]'))))
    await shotEdge(`energia-notch-${tag}-3-contagem-notch`, v, bottom, 100)
    // o mouse sai e o cartão fica (vence tudo)
    await away(v, bottom); await sleep(700)
    console.log('  com o mouse fora o cartão continua:', ok(await has('[data-remote-power]')))
    // Agora só vale depois de 700 ms (o clique duplo do menu não executa): testado já depois do prazo
    await clearSent()
    await clickSel('[data-power-now]')
    console.log('  Agora manda powerNow:', ok((await sent('powerNow')).length === 1))
    await clearSent()
    await clickSel('[data-power-cancel]')
    console.log('  Cancelar manda remotePowerCancel:', ok((await sent('remotePowerCancel')).length === 1))
    await host({ type: 'remotePower', action: null })
    await sleep(500)
    // celular: 15 s, "pedido pelo celular", só Cancelar
    await host({ type: 'remotePower', action: 'shutdown', until: Date.now() + 14500, origin: 'celular' })
    await sleep(900)
    const phoneTitle = await evaluate(`document.querySelector('[data-remote-power]')?.textContent ?? null`)
    console.log('  contagem do celular: sem Agora, só Cancelar:', ok((await has('[data-power-origin="celular"]')) && !(await has('[data-power-now]')) && (await has('[data-power-cancel]'))), JSON.stringify(phoneTitle))
    await shotEdge(`energia-notch-${tag}-4-contagem-celular`, v, bottom, 100)
    await host({ type: 'remotePower', action: null })
    await sleep(500)
    console.log('  sem contagem o cartão some:', ok(!(await has('[data-remote-power]'))))
  }

  /** "Fechar o notch" pede dois cliques */
  async function checkQuit(v, bottom, at) {
    await click(at[0], at[1], 'right'); await sleep(700)
    await clickSel('button[aria-label="Desligar e mais"]')
    await clearSent()
    await clickSel('[data-power-item="notchQuit"]')
    const armed = await evaluate(`document.querySelector('[data-power-item="notchQuit"]')?.textContent.trim() ?? null`)
    console.log('  1º clique em "Fechar o notch" arma e não fecha:', ok((await sent('quit')).length === 0), JSON.stringify(armed))
    await shotEdge('energia-notch-fechar-armado', v, bottom, 360)
    await clickSel('[data-power-item="notchQuit"]')
    console.log('  2º clique fecha (quit):', ok((await sent('quit')).length === 1), '| o menu fecha:', ok(!(await has('[data-power-menu]'))))
  }

  async function run(size, theme, mode) {
    const v = VIEWS[size]
    const bottom = mode === 'dock'
    const tag = `${mode}-${size.toLowerCase()}-${theme}`
    console.log(`== ${mode === 'dock' ? 'Dock' : 'Notch'} ${size}, tema ${theme}`)
    if (bottom) await loadDock(v, theme)
    else await loadNotch(v, theme)
    const at = await openPowerMenu(v, bottom, tag)
    await checkMenu(v, bottom, tag, { hibernate: true, countdown: true })
    await checkCountdown(v, bottom, tag)
    await checkQuit(v, bottom, at)
  }

  return {
    async 'energia-notch-menu'() {
      try {
        for (const theme of ['padrao', 'floresta']) for (const size of ['M', 'G']) await run(size, theme, 'notch')
      } finally { await resetView() }
    },
    async 'energia-notch-dock'() {
      try {
        for (const theme of ['padrao', 'floresta']) for (const size of ['M', 'G']) await run(size, theme, 'dock')
      } finally { await resetView() }
    },
    // Modo fino: o botão direito na linha abre o mesmo menu rápido
    async 'energia-notch-fino'() {
      try {
        const v = VIEWS.M
        console.log('== Modo fino')
        await loadNotch(v, 'padrao', { settings: { thin: true } })
        const at = [v.w / 2, 3]
        await click(at[0], at[1], 'right'); await sleep(700)
        console.log('  menu rápido no Modo fino tem o ⏻:', ok(await has('button[aria-label="Desligar e mais"]')))
        await clickSel('button[aria-label="Desligar e mais"]')
        await checkMenu(v, false, 'fino', { hibernate: true, countdown: true })
        await checkCountdown(v, false, 'fino')
      } finally { await resetView() }
    },
    // Cabeçalho do painel: ⏻ depois da engrenagem, menu suspenso só com Energia (largura ~232, à direita), sem título
    async 'energia-notch-cabecalho'() {
      try {
        for (const theme of ['padrao', 'floresta']) {
          const v = VIEWS.M
          console.log(`== Cabeçalho do painel, tema ${theme}`)
          await loadNotch(v, theme)
          await mouse('mouseMoved', v.w / 2, 12); await sleep(250); await mouse('mouseMoved', v.w / 2, 60); await sleep(900)
          const gear = await center('header button[aria-label="Ajustes"]')
          const pw = await center('[data-panel-power] button')
          console.log('  ⏻ do cabeçalho depois da engrenagem:', ok(gear && pw && pw[0] > gear[0]), JSON.stringify([gear, pw]))
          await clickSel('[data-panel-power] button')
          const list = await items()
          console.log('  menu suspenso só com Energia (com Hibernar):', ok(JSON.stringify(list) === JSON.stringify(['lock', 'sleep', 'hibernate', 'restart', 'shutdown', 'signout'])), JSON.stringify(list))
          const box = await evaluate(`(() => { const m = document.querySelector('[data-panel-power-menu]'); const b = document.querySelector('[data-panel-power] button'); if (!m) return null; const r = m.getBoundingClientRect(); const rb = b.getBoundingClientRect(); return { w: Math.round(r.width), rightGap: Math.round(r.right - rb.right), inside: r.right <= innerWidth && r.bottom <= innerHeight, title: !!m.textContent.includes('Desligar e mais') } })()`)
          console.log('  largura ~232, alinhado à direita do botão, sem título:', ok(box && box.w === 232 && Math.abs(box.rightGap) <= 14 && box.inside && !box.title), JSON.stringify(box))
          await shotEdge(`energia-notch-cabecalho-${theme}-1-menu`, v, false, 330)
          // clicar fora fecha; abrir de novo e escolher Desligar…
          await click(v.w / 2, 200); await sleep(400)
          console.log('  clicar fora fecha o menu:', ok(!(await has('[data-panel-power-menu]'))))
          await clickSel('[data-panel-power] button')
          await clearSent()
          await clickSel('[data-power-item="shutdown"]')
          console.log('  Desligar… manda powerAsk shutdown e fecha o menu:', ok((await sent('powerAsk')).some((m) => m.action === 'shutdown') && !(await has('[data-panel-power-menu]'))))
          await host({ type: 'remotePower', action: 'shutdown', until: Date.now() + 9500, origin: 'notch' })
          await sleep(900)
          await shotEdge(`energia-notch-cabecalho-${theme}-2-contagem`, v, false, 100)
          await host({ type: 'remotePower', action: null })
        }
      } finally { await resetView() }
    },
    // Host sem as capacidades novas: sem Hibernar; Reiniciar, Desligar e Sair voltam aos dois cliques e mandam launch
    async 'energia-notch-sem-host'() {
      try {
        const v = VIEWS.M
        console.log('== Host antigo (sem hibernate e com powerCountdown falso)')
        await loadNotch(v, 'padrao', { caps: { hibernate: false, powerCountdown: false } })
        await openPowerMenu(v, false, 'sem-host')
        await checkMenu(v, false, 'sem-host', { hibernate: false, countdown: false })
        await clearSent()
        await clickSel('[data-power-item="shutdown"]')
        const armed = await evaluate(`document.querySelector('[data-power-item="shutdown"]')?.textContent.trim() ?? null`)
        console.log('  1º clique em Desligar arma ("Clique de novo") e não manda nada:', ok(/Clique de novo/.test(armed) && (await sent('launch')).length === 0 && (await sent('powerAsk')).length === 0), JSON.stringify(armed))
        await shotEdge('energia-notch-sem-host-3-armado', v, false, 360)
        await clickSel('[data-power-item="shutdown"]')
        const launches = await sent('launch')
        console.log('  2º clique manda launch shutdown (sem powerAsk):', ok(launches.length === 1 && launches[0].target === 'shutdown' && (await sent('powerAsk')).length === 0))
      } finally { await resetView() }
    },
  }
}
