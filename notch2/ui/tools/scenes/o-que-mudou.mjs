// Cenas do preview: Mão rápida › O que mudou (parte 5 de 5). PREVIEW_SLOT=198.
// O cartão "Notch atualizado" no notch, no dock e em "Os dois"; o que adia (chamada, jogo, Modo fino, painel); uma vez por versão; instalação nova calada;
// a lista em Ajustes › Sobre (M e G, Windows e Linux); e o aviso do sino.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=198 node tools/preview.mjs <pasta-saida> o-que-mudou-notch,o-que-mudou-dock,o-que-mudou-dois,o-que-mudou-adia,o-que-mudou-instalacao-nova,o-que-mudou-lista,o-que-mudou-sino
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, clickText, openAjustes, sleep, load, SETTINGS, SESSIONS, pngIcon, baseApps, dockPage } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: false, trayMenu: true }
  const IDLE = [SESSIONS[1]]
  const PORT = 4317 + Number(process.env.PREVIEW_SLOT || 0) * 10
  const VERSION = '0.10.0'
  const NEWS = JSON.parse(fs.readFileSync(new URL('../../src/data/novidades.json', import.meta.url), 'utf8')).versoes
  const itemsOf = (version, platform) => NEWS.find((v) => v.versao === version).itens.filter((i) => !i.so || i.so === platform)
  const APPEARS_MS = 9000 // 6 s depois de abrir ou 1,5 s de momento livre, o que vier depois, com folga

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => setView({ w: ctx.VW, h: ctx.VH })
  const shot = async (name, v, h = v.h, bottom = false) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: bottom ? v.h - h : 0, width: v.w, height: h, scale: 1.5 } })).data, 'base64'))
  const seen = () => evaluate(`localStorage.getItem('notch.news.seen')`)
  const bell = () => evaluate(`JSON.parse(localStorage.getItem('notch.notices') || '[]').filter((n) => n.source === 'news').map((n) => n.title + ' | ' + n.text)`)
  const card = () => evaluate(`(() => {
    const e = document.querySelector('[data-news]'); if (!e) return null
    const box = e.getBoundingClientRect(); const p = e.querySelector('p')
    const inside = [...e.querySelectorAll('p, button, svg')].every((c) => { const r = c.getBoundingClientRect(); return r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 })
    return { text: p.innerText.replace(/\\s+/g, ' ').trim(), cut: p.scrollWidth > p.clientWidth + 1, inside, buttons: e.querySelectorAll('button').length }
  })()`)
  /** Espera o cartão aparecer; devolve o cartão (ou null) e se a patinha do aceno apareceu junto */
  const waitCard = async (ms = APPEARS_MS) => {
    for (let t = 0; t < ms; t += 150) {
      if (await evaluate(`!!document.querySelector('[data-news]')`)) {
        const waved = await evaluate(`new Promise((done) => { let n = 0; const look = () => (document.querySelector('.neko-gesture-wave') ? done(true) : ++n > 20 ? done(false) : setTimeout(look, 40)); look() })`)
        await sleep(500)
        return { ...(await card()), waved }
      }
      await sleep(150)
    }
    return null
  }

  // Abre a página com o que já estaria guardado (null = apaga a chave) e a versão do host
  async function open({ settings = {}, placement = NOTCH_PLACEMENT, view = VIEWS.M, stored = {}, clear = false, version = VERSION, platform = 'windows', caps = { privacyUse: true }, before } = {}) {
    await setView(view)
    await call('Page.navigate', { url: `http://127.0.0.1:${PORT}/` })
    await sleep(500)
    await evaluate(`(() => {
      if (${clear}) localStorage.clear()
      for (const k of ['notch.quiet.v1', 'notch.notices', 'notch.notices.seen', 'notch.news.seen']) localStorage.removeItem(k)
      for (const [k, v] of Object.entries(${JSON.stringify(stored)})) localStorage.setItem(k, v)
    })()`)
    await load({ settings: { ...SETTINGS, layout: 'notch', ...settings }, placement, sessions: IDLE })
    if (before) await before()
    await host({ type: 'capabilities', platform, shell: platform === 'linux' ? 'electron' : 'wpf-webview2', hostVersion: version, caps })
    await mouse('mouseMoved', 5, placement === DOCK_PLACEMENT ? 5 : view.h - 5)
  }
  const UPDATED = { 'notch.news.seen': '0.9.0' }
  const count = itemsOf(VERSION, 'windows').length
  const TITLE = `Notch atualizado para a ${VERSION} · ${count} novidades`

  const listText = () => evaluate(`(() => { const e = document.querySelector('[data-news-list]'); return e ? e.innerText.replace(/\\s+/g, ' ') : null })()`)
  // A lista: rola por dentro, nada passa dos lados nem do fundo do notch
  const listFit = () => evaluate(`(() => {
    const e = document.querySelector('[data-news-list]'); const box = e.getBoundingClientRect(); const notch = document.querySelector('.notch').getBoundingClientRect()
    const side = [...e.querySelectorAll('li, h3, h4')].filter((c) => { const r = c.getBoundingClientRect(); return r.right > box.right + 1 || r.left < box.left - 1 }).map((c) => c.textContent.slice(0, 30))
    return { side, bottom: box.bottom <= notch.bottom - 8, rolls: e.scrollHeight > e.clientHeight + 1, h: Math.round(e.clientHeight) }
  })()`)

  return {
    async 'o-que-mudou-notch'() {
      console.log('== o-que-mudou-notch')
      await open({ stored: UPDATED })
      await sleep(1000)
      console.log('  antes dos 6 s: nada:', ok((await card()) === null && (await seen()) === '0.9.0'))
      const c = await waitCard()
      console.log('  cartão:', ok(c?.text === TITLE), '| inteiro e dentro:', ok(c && !c.cut && c.inside), '| Ver e ×:', ok(c?.buttons === 2), '| o Neko acena:', ok(c?.waved), JSON.stringify(c))
      console.log('  ao aparecer: marcado como visto e no sino:', ok((await seen()) === VERSION && (await bell()).join() === `Notch atualizado para a ${VERSION} | ${count} novidades`))
      await shot('o-que-mudou-1-notch', VIEWS.M, 100)
      await clickText('Fechar', '[data-news] button')
      console.log('  × fecha:', ok((await card()) === null))

      await open({ stored: { 'notch.news.seen': VERSION } })
      console.log('  já visto (reiniciou): não volta:', ok((await waitCard()) === null))

      await open({ stored: { 'notch.news.seen': '0.8.0' } })
      const jumped = await waitCard()
      const both = count + itemsOf('0.9.0', 'windows').length
      console.log('  pulou a 0.9.0: conta as duas versões:', ok(jumped?.text === `Notch atualizado para a ${VERSION} · ${both} novidades`), jumped?.text)

      await open({ stored: UPDATED, settings: { neko: { gestures: 'none' } } })
      console.log('  Gestos "Nenhum": aparece sem acenar:', ok((await waitCard())?.waved === false))
      await resetView()
    },

    async 'o-que-mudou-dock'() {
      console.log('== o-que-mudou-dock')
      await open({
        stored: UPDATED, placement: DOCK_PLACEMENT, settings: { layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: 'bottom' } },
        before: async () => {
          await host({ type: 'dock', apps: baseApps(), foreground: null })
          await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
          for (const a of ['claude', 'vscode', 'calc', 'explorer']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
        },
      })
      const c = await waitCard()
      console.log('  cartão em cima do dock:', ok(c?.text === TITLE && c.inside && !c.cut))
      await shot('o-que-mudou-2-dock', VIEWS.M, 170, true)
      await resetView()
    },

    async 'o-que-mudou-dois'() {
      console.log('== o-que-mudou-dois')
      await open({ stored: UPDATED, settings: { layout: 'both' }, caps: { privacyUse: true, dockWindow: true } })
      await host({ type: 'dock', apps: baseApps(), foreground: null })
      await host({ type: 'dockWindow', state: 'ready' }); await sleep(1000)
      const c = await waitCard()
      const dp = await dockPage()
      console.log('  no notch:', ok(c?.text === TITLE), '| e não no dock:', ok(dp ? (await dp.evaluate(`!document.querySelector('[data-news]')`)) === true : false))
      await shot('o-que-mudou-3-os-dois', VIEWS.M, 100)
      await resetView()
    },

    // O que adia: nada aparece nem é marcado; livre de novo, aparece
    async 'o-que-mudou-adia'() {
      console.log('== o-que-mudou-adia')
      const call_ = (mic) => host({ type: 'privacy', mic, cam: [] })
      for (const [name, on, off, settings] of [
        ['chamada', () => call_([{ name: 'Discord', icon: null }]), () => call_([]), {}],
        ['jogo', () => host({ type: 'game', on: true }), () => host({ type: 'game', on: false }), {}],
        ['fino', async () => {}, () => host({ type: 'notchConfig', ...SETTINGS, layout: 'notch', thin: false }), { thin: true }],
      ]) {
        await open({ stored: UPDATED, settings, before: on })
        const early = await waitCard()
        console.log(`  ${name}: nada na tela, nem marcado, nem no sino:`, ok(early === null && (await seen()) === '0.9.0' && (await bell()).length === 0))
        await shot('o-que-mudou-4-' + name, VIEWS.M, 100)
        await off()
        console.log(`  ${name} acabou: aparece:`, ok((await waitCard(5000)) !== null))
      }
      // com o cartão na tela, a chamada o esconde
      await call_([{ name: 'Discord', icon: null }]); await sleep(700)
      console.log('  chamada com o cartão na tela: some:', ok((await card()) === null))

      await open({ stored: UPDATED })
      await mouse('mouseMoved', VIEWS.M.w / 2, 12); await sleep(250); await mouse('mouseMoved', VIEWS.M.w / 2, 60)
      console.log('  painel aberto: espera:', ok((await waitCard()) === null && (await seen()) === '0.9.0'))
      await resetView()
    },

    async 'o-que-mudou-instalacao-nova'() {
      console.log('== o-que-mudou-instalacao-nova')
      await open({ clear: true })
      console.log('  instalação nova: calada, já marcada, sem sino:', ok((await waitCard()) === null && (await seen()) === VERSION && (await bell()).length === 0))
      await open({ stored: { 'notch.chat.v1': '{}' } })
      const c = await waitCard()
      console.log('  atualização vinda de antes das novidades: só a versão instalada:', ok(c?.text === TITLE), c?.text)
      await resetView()
    },

    async 'o-que-mudou-lista'() {
      console.log('== o-que-mudou-lista')
      await open({ stored: UPDATED })
      await waitCard()
      await clickText('Ver', '[data-news] button'); await sleep(900)
      const text = await listText()
      console.log('  Ver abre a lista, sem o cartão:', ok(text !== null && (await card()) === null), '| a mais nova em cima:', ok(text && text.indexOf('Versão 0.10.0') >= 0 && text.indexOf('Versão 0.10.0') < text.indexOf('Versão 0.9.0')))
      console.log('  todos os itens do Windows e nenhum só do Linux:', ok(text && itemsOf(VERSION, 'windows').every((i) => text.includes(i.texto)) && !NEWS[0].itens.some((i) => i.so === 'linux' && text.includes(i.texto))))

      for (const [size, view] of Object.entries(VIEWS)) {
        await open({ stored: { 'notch.news.seen': VERSION }, view, settings: { size } })
        await openAjustes(); await sleep(400)
        await clickText('Sobre', '[class*="grid-cols-[120px"] > nav > button'); await sleep(400)
        await shot(`o-que-mudou-5-sobre-${size}`, view)
        await clickText('O que mudou', '[data-setting="about.news"]'); await sleep(400)
        const fit = await listFit()
        console.log(`  ${size}: nada passa dos lados nem do fundo:`, ok(fit.side.length === 0 && fit.bottom), JSON.stringify(fit))
        await shot(`o-que-mudou-6-lista-${size}`, view)
        await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
        await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(400)
        console.log(`  ${size}: Esc volta para o Sobre com o painel aberto:`, ok((await listText()) === null && (await evaluate(`!!document.querySelector('[data-setting="about.version"]')`))))
        await clickText('O que mudou', '[data-setting="about.news"]'); await sleep(300)
        await clickText('O que mudou', 'section[aria-label="O que mudou"] button')
        console.log(`  ${size}: ‹ volta:`, ok((await listText()) === null))
      }

      // versão instalada mais velha que a mais nova do arquivo: a futura não aparece. Linux: os itens dele
      for (const [name, version, platform] of [['0.9.0', '0.9.0', 'windows'], ['linux', VERSION, 'linux']]) {
        await open({ stored: { 'notch.news.seen': version }, version, platform })
        await openAjustes(); await sleep(400)
        await clickText('Sobre', '[class*="grid-cols-[120px"] > nav > button'); await sleep(400)
        await clickText('O que mudou', '[data-setting="about.news"]'); await sleep(400)
        const t = (await listText()) ?? ''
        console.log(`  ${name}:`, ok(platform === 'linux' ? itemsOf(VERSION, 'linux').every((i) => t.includes(i.texto)) && !NEWS[0].itens.some((i) => i.so === 'windows' && t.includes(i.texto)) : t.includes('Versão 0.9.0') && !t.includes('0.10.0')))
        await shot('o-que-mudou-7-' + name, VIEWS.M)
      }
      await resetView()
    },

    async 'o-que-mudou-sino'() {
      console.log('== o-que-mudou-sino')
      await open({ stored: UPDATED })
      await waitCard()
      await clickText('Fechar', '[data-news] button')
      await mouse('mouseMoved', VIEWS.M.w / 2, 12); await sleep(250); await mouse('mouseMoved', VIEWS.M.w / 2, 60); await sleep(800)
      await evaluate(`document.querySelector('button[title^="Avisos"]')?.click()`); await sleep(700)
      console.log('  o aviso está na lista:', ok(await evaluate(`document.body.innerText.includes('Notch atualizado para a ${VERSION}')`)))
      await shot('o-que-mudou-8-sino', VIEWS.M, 340)
      await clickText('Ver'); await sleep(700)
      console.log('  Ver abre a lista em Ajustes › Sobre:', ok((await listText()) !== null))
      await resetView()
    },
  }
}
