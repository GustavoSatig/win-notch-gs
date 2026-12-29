// Cenas do Vidro fosco (Visual › Vidro fosco, parte 6 de 6): o papel de parede da tela por baixo do fundo do Estilo, esticado de 64 px, sem filter nem backdrop-filter.
// Papéis de parede inventados (claro, escuro e colorido), desenhados num canvas da própria página e mandados como o host manda (mensagem `image` com a chave
// `wallpaper:...` e a mensagem `wallpaper` com o tamanho da tela e o canto da janela). Tela de 2560 x 1600 a 150 % = 1706,7 x 1066,7 px de CSS; janela de 900 x 420 (M).
// Casos: notch fechado e aberto, ilha embaixo, dock embaixo e no topo (base e cartão), "Os dois" (cada janela com o seu canto), vidro desligado, sem capacidade,
// sem arquivo, arrastando, a página Vidro nos Ajustes e o tema Vidro.
// Rodar: PREVIEW_SLOT=175 node tools/preview.mjs <pasta> vidro-notch,vidro-ilha,vidro-dock,vidro-os-dois,vidro-desligado,vidro-ajustes (precisa do build: NOTCH_DIST aponta para ele)
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, clickText, openAjustes, hoverOpen, sleep, load, dockLoad, dockPage, pngIcon, baseApps, SETTINGS, SESSIONS, DOCK_SETTINGS, DOCK_PLACEMENT, VW, VH } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const VIEW = { w: 900, h: 420 }
  const SCREEN = { w: 1706.7, h: 1066.7 }
  const X = 403.3 // canto da janela de 900 px no meio da tela
  const Y_BOTTOM = 646.7 // janela colada na base (1066,7 - 420)
  const IDLE = [SESSIONS[1]]
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const CAPS = (caps) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
  const GLASS = (glass) => ({ motion: 'auto', tabs: 'icons', accent: 'white', glass })
  const PAPERS = ['claro', 'escuro', 'marinho', 'colorido']
  const setView = () => call('Emulation.setDeviceMetricsOverride', { width: VIEW.w, height: VIEW.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
  const shotTop = async (name, h, pg = null) => {
    const fn = pg ? pg.call : call
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await fn('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VIEW.w, height: h, scale: 1.5 } })).data, 'base64'))
  }
  const shotBase = async (name, h, pg = null) => {
    const fn = pg ? pg.call : call
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await fn('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: VIEW.h - h, width: VIEW.w, height: h, scale: 1.5 } })).data, 'base64'))
  }
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')

  // Papel de parede de mentira (64 x 40, como o host manda), desenhado no canvas da página e devolvido em data URL JPEG
  const paper = (kind) =>
    evaluate(`(() => {
      const c = document.createElement('canvas'); c.width = 64; c.height = 40; const g = c.getContext('2d');
      const lin = (stops, x0, y0, x1, y1) => { const l = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, col]) => l.addColorStop(o, col)); return l };
      const blob = (x, y, r, col) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(0, 0, 64, 40) };
      if (${JSON.stringify(kind)} === 'claro') { g.fillStyle = lin([[0, '#ffffff'], [1, '#eef2fb']], 0, 0, 64, 40); g.fillRect(0, 0, 64, 40) }
      else if (${JSON.stringify(kind)} === 'escuro') { g.fillStyle = lin([[0, '#070b18'], [1, '#17233f']], 0, 0, 64, 40); g.fillRect(0, 0, 64, 40); blob(46, 30, 26, 'rgba(120,70,200,.55)') }
      else if (${JSON.stringify(kind)} === 'marinho') { g.fillStyle = '#050a30'; g.fillRect(0, 0, 64, 40) }
      else { g.fillStyle = lin([[0, '#ff7a18'], [0.5, '#e6007e'], [1, '#00c2ff']], 0, 0, 64, 40); g.fillRect(0, 0, 64, 40); blob(14, 8, 18, 'rgba(255,230,0,.7)'); blob(52, 34, 20, 'rgba(0,255,170,.55)') }
      return c.toDataURL('image/jpeg', 0.8);
    })()`)

  // Manda ao host falso o que o host de verdade mandaria: a imagem (chave nova a cada papel) e a posição
  let keySeq = 0
  async function sendPaper(kind, geo, { dock = null } = {}) {
    const data = await paper(kind)
    const key = 'wallpaper:' + String(++keySeq).padStart(12, '0')
    await host({ type: 'image', key, data })
    await host({ type: 'wallpaper', image: key, w: SCREEN.w, h: SCREEN.h, x: geo.x, y: geo.y, ...(dock ? { dock } : null) })
    await sleep(350)
    return key
  }

  // O que a página desenhou: o vidro de cada caixa, a posição da imagem (px de CSS, na janela) e o que não pode existir (filtros)
  const probe = (pg = null) =>
    (pg ? pg.evaluate : evaluate)(`(() => {
      const out = { boxes: [], filters: [] };
      for (const n of document.querySelectorAll('.notch')) {
        const img = n.querySelector(':scope > .notch-glass > .notch-glass-img');
        const surf = n.querySelector(':scope > .notch-surface');
        const nb = n.getBoundingClientRect();
        const r = img ? img.getBoundingClientRect() : null;
        out.boxes.push({
          part: n.dataset.part || 'box', w: Math.round(nb.width), h: Math.round(nb.height),
          glass: Boolean(img), left: r ? +r.left.toFixed(1) : null, top: r ? +r.top.toFixed(1) : null, iw: r ? +r.width.toFixed(1) : null, ih: r ? +r.height.toFixed(1) : null,
          alpha: surf ? surf.style.getPropertyValue('--glass-a') : null, surfOpacity: surf ? getComputedStyle(surf).opacity : null,
        });
      }
      // o vidro não usa filter nem backdrop-filter: nem as camadas dele, nem o fundo, nem os ancestrais (um filter num ancestral também desfocaria/repintaria tudo)
      const filtered = (e) => { const s = getComputedStyle(e); return s.filter !== 'none' || (s.backdropFilter && s.backdropFilter !== 'none') };
      for (const e of document.querySelectorAll('.notch-glass, .notch-glass-img, .notch-surface')) {
        for (let a = e; a && a !== document.documentElement; a = a.parentElement) if (filtered(a)) out.filters.push((a.getAttribute('class') || a.tagName).slice(0, 40));
      }
      out.otherFilters = [...document.querySelectorAll('.notch *')].filter(filtered).map((e) => e.tagName + '.' + String(e.getAttribute('class') || '').slice(0, 30)).slice(0, 3);
      out.imgs = document.querySelectorAll('.notch-glass-img').length;
      return out;
    })()`)
  const near = (a, b) => a !== null && Math.abs(a - b) < 0.6

  async function startNotch({ look = GLASS('soft'), caps = { wallpaper: true }, placement = NOTCH_PLACEMENT, layout = 'notch', settings = {} } = {}) {
    await setView()
    await load({ settings: { ...SETTINGS, layout, variant: { notch: 'strip', dock: 'full' }, openPanel: 'hover', look, ...settings }, sessions: IDLE, placement })
    await host(CAPS(caps)); await sleep(350)
  }

  return {
    // Notch no topo: os três papéis, fechado e aberto. A imagem cai na posição certa nos dois tamanhos (a caixa cresce sem a imagem escorregar)
    async 'vidro-notch'() {
      try {
        await startNotch()
        const watch = await sent('wallpaperWatch')
        console.log('  com o vidro ligado a interface pede o papel de parede (wallpaperWatch on):', ok(watch.length >= 1 && watch[watch.length - 1].on === true), JSON.stringify(watch))
        for (const kind of PAPERS) {
          console.log('== notch no topo, papel ' + kind)
          await mouse('mouseMoved', 5, VH - 5); await sleep(300)
          await sendPaper(kind, { x: X, y: 0 })
          let p = await probe()
          let b = p.boxes[0]
          console.log('  fechado: camada de vidro, imagem do tamanho da tela e parada em (-x, 0):', ok(b.glass && near(b.left, -X) && near(b.top, 0) && near(b.iw, SCREEN.w) && near(b.ih, SCREEN.h)), JSON.stringify(b))
          const want = { claro: 0.86, marinho: 0.55 }[kind] // escuro e colorido ficam no meio, conforme o ponto mais claro atrás da janela
          const a = Number(b.alpha)
          console.log('  opacidade do fundo conforme o papel (0,86 no claro, 0,55 no escuro):', ok(want ? a === want : a >= 0.55 && a <= 0.86), b.alpha)
          console.log('  o fundo desenhado tem essa opacidade:', ok(Math.abs(Number(b.surfOpacity) - a) < 0.01), b.surfOpacity)
          console.log('  nenhum filter nem backdrop-filter no notch:', ok(p.filters.length === 0), JSON.stringify(p.filters))
          await shotTop(`vidro-${kind}-fechado`, 90)
          await hoverOpen(); await sleep(500)
          p = await probe(); b = p.boxes[0]
          console.log('  aberto (' + b.w + 'x' + b.h + '): a imagem não escorregou:', ok(b.glass && near(b.left, -X) && near(b.top, 0)), JSON.stringify({ left: b.left, top: b.top }))
          await shotTop(`vidro-${kind}-aberto`, 330)
          // fecha de novo para o papel seguinte
          await mouse('mouseMoved', 5, VH - 5); await sleep(700)
        }
        // nível Forte: 0,78
        await host({ type: 'notchConfig', ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, openPanel: 'hover', look: GLASS('strong') }); await sleep(300)
        await shotTop('vidro-colorido-forte-fechado', 90)
        await sendPaper('claro', { x: X, y: 0 })
        const strong = (await probe()).boxes[0]
        console.log('  nível Forte no papel claro: fundo a 0,78:', ok(strong.alpha === '0.78'), strong.alpha)
        await sendPaper('marinho', { x: X, y: 0 })
        const navy = (await probe()).boxes[0]
        console.log('  nível Forte no papel escuro: fundo a 0,3:', ok(navy.alpha === '0.3'), navy.alpha)
        await hoverOpen(); await sleep(500)
        await shotTop('vidro-marinho-forte-aberto', 330)
      } finally { await resetView() }
    },

    // Ilha solta embaixo (abre para cima) e no meio da tela, e arrastando (o vidro some até soltar)
    async 'vidro-ilha'() {
      try {
        const place = { dx: 0, floating: true, up: true, dragging: false, moved: true, layout: 'notch', edgeGap: 30 }
        await startNotch({ placement: place })
        await sendPaper('colorido', { x: 100, y: Y_BOTTOM })
        let b = (await probe()).boxes[0]
        console.log('== ilha embaixo (abre para cima)')
        console.log('  imagem parada em (-100, -646,7) com a caixa presa embaixo:', ok(b.glass && near(b.left, -100) && near(b.top, -Y_BOTTOM)), JSON.stringify({ left: b.left, top: b.top }))
        await shotBase('vidro-ilha-embaixo-fechada', 150)
        await mouse('mouseMoved', VW / 2, VH - 40); await sleep(900)
        b = (await probe()).boxes[0]
        console.log('  aberta para cima (' + b.w + 'x' + b.h + '): a imagem não escorregou:', ok(b.glass && near(b.left, -100) && near(b.top, -Y_BOTTOM)), JSON.stringify({ left: b.left, top: b.top, h: b.h }))
        await shotTop('vidro-ilha-embaixo-aberta', 420)
        await mouse('mouseMoved', 5, 5); await sleep(700)

        // ilha no meio da tela (presa em cima, com 30 px de folga)
        await load({ settings: { ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, openPanel: 'hover', look: GLASS('soft') }, sessions: IDLE, placement: { dx: 0, floating: true, up: false, dragging: false, moved: true, layout: 'notch', edgeGap: 30 } })
        await host(CAPS({ wallpaper: true })); await sleep(350)
        await sendPaper('escuro', { x: 250, y: 300 })
        b = (await probe()).boxes[0]
        console.log('== ilha solta no meio da tela, folga de 30 px')
        console.log('  imagem em (-250, -300), o canto da janela na tela, com a caixa 30 px abaixo (a folga já entra na conta):', ok(b.glass && near(b.left, -250) && near(b.top, -300)), JSON.stringify({ left: b.left, top: b.top }))
        await shotTop('vidro-ilha-meio', 120)

        // arrastando: a janela anda, o vidro some e o fundo fica opaco; ao soltar, volta
        await host({ type: 'placement', dx: 0, floating: true, up: false, dragging: true, moved: true, layout: 'notch', edgeGap: 30 }); await sleep(300)
        b = (await probe()).boxes[0]
        console.log('== arrastando')
        console.log('  sem camada de vidro e fundo opaco:', ok(!b.glass && (b.surfOpacity === '1' || b.surfOpacity === null)), JSON.stringify({ glass: b.glass, o: b.surfOpacity }))
        await host({ type: 'placement', dx: 0, floating: true, up: false, dragging: false, moved: true, layout: 'notch', edgeGap: 30 })
        await host({ type: 'wallpaper', image: 'wallpaper:' + String(keySeq).padStart(12, '0'), w: SCREEN.w, h: SCREEN.h, x: 500, y: 320 }); await sleep(400)
        b = (await probe()).boxes[0]
        console.log('  soltou: o vidro volta, no canto novo (-500, -320):', ok(b.glass && near(b.left, -500) && near(b.top, -320)), JSON.stringify({ left: b.left, top: b.top }))
      } finally { await resetView() }
    },

    // Modo Dock: base e cartão embaixo e no topo; o dock embaixo vê a parte de baixo do papel de parede
    async 'vidro-dock'() {
      try {
        await setView()
        const bottomSettings = { ...DOCK_SETTINGS, look: GLASS('soft') }
        console.log('== dock embaixo')
        await dockLoad({ settings: bottomSettings })
        await host(CAPS({ wallpaper: true })); await sleep(350)
        await sendPaper('colorido', { x: X, y: Y_BOTTOM })
        let p = await probe()
        let base = p.boxes.find((x) => x.part === 'base')
        console.log('  base: imagem em (-403,3, -646,7):', ok(base?.glass && near(base.left, -X) && near(base.top, -Y_BOTTOM)), JSON.stringify(base))
        console.log('  nenhum filter nem backdrop-filter:', ok(p.filters.length === 0), JSON.stringify(p.filters))
        await shotBase('vidro-colorido-dock', 120)
        for (const kind of ['claro', 'escuro']) { await sendPaper(kind, { x: X, y: Y_BOTTOM }); await shotBase(`vidro-${kind}-dock`, 120) }
        // cartão aberto em cima do dock
        await click(VW / 2 - 50, VH - 30).catch(() => {})
        await evaluate(`(() => { const b = document.querySelector('button[aria-label="Abrir o painel"]'); if (b) b.click() })()`); await sleep(900)
        p = await probe()
        const card = p.boxes.find((x) => x.part === 'card')
        const base2 = p.boxes.find((x) => x.part === 'base')
        console.log('  cartão aberto: imagem no mesmo lugar da base:', ok(card?.glass && near(card.left, -X) && near(card.top, -Y_BOTTOM)), JSON.stringify(card))
        console.log('  e a base não se mexeu:', ok(base2?.glass && near(base2.left, -X) && near(base2.top, -Y_BOTTOM)))
        await shotBase('vidro-colorido-dock-cartao', 380)

        console.log('== dock no topo')
        await dockLoad({ settings: { ...bottomSettings, dock: { ...bottomSettings.dock, edge: 'top' } } })
        await host({ type: 'placement', ...DOCK_PLACEMENT, edge: 'top', floating: false, up: false, edgeGap: 0 })
        await host(CAPS({ wallpaper: true, dockTop: true })); await sleep(350)
        await sendPaper('escuro', { x: X, y: 0 })
        p = await probe()
        base = p.boxes.find((x) => x.part === 'base')
        console.log('  base no topo: imagem em (-403,3, 0):', ok(base?.glass && near(base.left, -X) && near(base.top, 0)), JSON.stringify(base))
        await shotTop('vidro-escuro-dock-topo', 90)
      } finally { await resetView() }
    },

    // "Os dois": a janela principal (notch no topo) e a janela do dock (popup) ancoram cada uma a sua imagem
    async 'vidro-os-dois'() {
      try {
        await setView()
        await load({ settings: { ...SETTINGS, layout: 'both', variant: { notch: 'neko', dock: 'neko' }, openPanel: 'hover', usageAlerts: { on: false, levels: [50, 75, 90, 95] }, dock: { ...DOCK_SETTINGS.dock }, look: GLASS('soft') }, sessions: IDLE, placement: NOTCH_PLACEMENT })
        await host(CAPS({ wallpaper: true, dockWindow: true }))
        await host({ type: 'dock', apps: baseApps(), foreground: null })
        await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
        for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
        await mouse('mouseMoved', 5, VH - 5)
        await host({ type: 'dockWindow', state: 'ready' }); await sleep(1100)
        const dp = await dockPage()
        console.log('== Os dois')
        console.log('  janela do dock existe:', ok(Boolean(dp)))
        if (!dp) return
        for (const kind of PAPERS) {
          await sendPaper(kind, { x: X, y: 0 }, { dock: { x: X, y: Y_BOTTOM } })
          await sleep(300)
          const main = (await probe()).boxes[0]
          const d = await probe(dp)
          const base = d.boxes.find((x) => x.part === 'base')
          console.log(`  papel ${kind}: o notch ancora (-403,3, 0) e o dock ancora (-403,3, -646,7):`, ok(main.glass && near(main.left, -X) && near(main.top, 0) && base?.glass && near(base.left, -X) && near(base.top, -Y_BOTTOM)), JSON.stringify({ notch: [main.left, main.top], dock: base ? [base.left, base.top] : null }))
          console.log('    os filtros: nenhum nas duas janelas:', ok((await probe()).filters.length === 0 && d.filters.length === 0))
          await shotTop(`vidro-os-dois-${kind}-notch`, 90)
          await shotBase(`vidro-os-dois-${kind}-dock`, 120, dp)
        }
        // o dock sem o canto dele (host sem `dock`): sem vidro no dock, notch continua
        const key = 'wallpaper:' + String(keySeq).padStart(12, '0')
        await host({ type: 'wallpaper', image: key, w: SCREEN.w, h: SCREEN.h, x: X, y: 0 }); await sleep(400)
        const d2 = await probe(dp)
        console.log('  mensagem sem `dock`: o dock fica sem vidro (fundo opaco), o notch segue com:', ok(!d2.boxes.find((x) => x.part === 'base')?.glass && (await probe()).boxes[0].glass))
      } finally { await resetView() }
    },

    // Desligado, sem capacidade, sem arquivo e janela sem transparência: nenhuma camada, fundo opaco, e nada pedido ao host
    async 'vidro-desligado'() {
      try {
        console.log('== vidro em Não')
        await startNotch({ look: GLASS('off') })
        let watch = await sent('wallpaperWatch')
        console.log('  pede wallpaperWatch off (o host não lê nada):', ok(watch.length >= 1 && watch.every((m) => m.on === false)), JSON.stringify(watch))
        await sendPaper('claro', { x: X, y: 0 })
        let p = await probe()
        console.log('  mesmo com a imagem na mão, sem camada e fundo opaco:', ok(p.imgs === 0 && p.boxes[0].surfOpacity === '1'), JSON.stringify(p.boxes[0]))

        console.log('== sem a capacidade wallpaper (Linux, host antigo), com o ajuste ligado salvo')
        await startNotch({ look: GLASS('strong'), caps: {} })
        watch = await sent('wallpaperWatch')
        console.log('  a interface não pede o papel de parede (off) e não desenha o vidro:', ok(watch.every((m) => m.on === false) && (await probe()).imgs === 0), JSON.stringify(watch))
        await startNotch({ look: GLASS('strong'), caps: { wallpaper: false } })
        console.log('  capacidade false: também nada:', ok((await sent('wallpaperWatch')).every((m) => m.on === false)))

        console.log('== sem arquivo (cor sólida, papel de parede animado)')
        await startNotch()
        await host({ type: 'wallpaper', image: null, w: SCREEN.w, h: SCREEN.h, x: X, y: 0 }); await sleep(350)
        p = await probe()
        console.log('  image null: sem camada, fundo do Estilo opaco:', ok(p.imgs === 0 && p.boxes[0].surfOpacity === '1'), JSON.stringify(p.boxes[0]))
        await shotTop('vidro-sem-arquivo', 90)

        console.log('== imagem que ainda não chegou (a chave é outra)')
        await host({ type: 'wallpaper', image: 'wallpaper:aaaaaaaaaaaa', w: SCREEN.w, h: SCREEN.h, x: X, y: 0 }); await sleep(350)
        console.log('  sem a imagem da chave, nada de camada:', ok((await probe()).imgs === 0))

        console.log('== janela sem transparência (Linux sem compositor)')
        await startNotch({ caps: { wallpaper: true, transparency: false } })
        console.log('  nada pedido e nada desenhado:', ok((await sent('wallpaperWatch')).every((m) => m.on === false) && (await probe()).imgs === 0))

        console.log('== a mensagem wallpaper e o pedido não vão ao celular, e a imagem não é guardada')
        await startNotch()
        await sendPaper('claro', { x: X, y: 0 })
        const stored = await evaluate(`JSON.stringify(Object.keys(localStorage)) + JSON.stringify(Object.keys(sessionStorage))`)
        console.log('  nada no localStorage nem no sessionStorage:', ok(!/wallpaper|vidro|glass/i.test(stored)), stored)
      } finally { await resetView() }
    },

    // Ajustes › Aparência › Estilo: a linha Vidro (Não, Suave, Forte), o texto de apoio e o tema Vidro; sem a capacidade a linha não existe
    async 'vidro-ajustes'() {
      try {
        const NAV = '[class*="grid-cols-[120px"] > nav > button'
        const openStyle = async (caps, over = {}) => {
          await setView()
          await load({ settings: { ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, ...over }, sessions: IDLE, placement: NOTCH_PLACEMENT })
          await host(CAPS(caps)); await sleep(250)
          await openAjustes(); await sleep(500)
          await clickText('Aparência', NAV); await sleep(300)
          await clickText('Estilo', '[data-settings-tab]'); await sleep(400)
        }
        const lastSave = async () => (await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').slice(-1)`))[0] ?? null
        console.log('== sem a capacidade: a linha Vidro não existe e o tema Vidro não liga nada')
        await openStyle({})
        console.log('  linha Vidro ausente:', ok(!(await evaluate(`!!document.querySelector('[data-setting="style.glass"]')`))))
        await clickText('Vidro', '[data-setting="style.theme"] button'); await sleep(300)
        let s = await lastSave()
        console.log('  tema Vidro troca só o Estilo (glass segue off):', ok(s.look.glass === 'off' && s.style.notch.background.color === '#12161E'), JSON.stringify(s.look))

        console.log('== com a capacidade')
        await openStyle({ wallpaper: true })
        console.log('  linha Vidro existe, depois de Abas e antes de Mesmo estilo:', ok(await evaluate(`(() => { const y = (id) => document.querySelector('[data-setting="' + id + '"]')?.getBoundingClientRect().top; return y('style.glass') > y('style.tabs') && y('style.glass') < y('style.same') })()`)))
        const txt = await evaluate(`document.querySelector('[data-setting="style.glass"]').textContent`)
        console.log('  texto de apoio:', ok(txt.includes('Mostra as cores do papel de parede, não as janelas de trás')), txt)
        console.log('  opções Não, Suave e Forte; Não aceso:', ok(await evaluate(`(() => { const b = [...document.querySelectorAll('[data-setting="style.glass"] button')]; return b.map((x) => x.textContent.trim()).join() === 'Não,Suave,Forte' && b[0].getAttribute('aria-pressed') === 'true' })()`)))
        await evaluate(`document.querySelector('[data-setting="style.glass"]').scrollIntoView({ block: 'center' })`); await sleep(200)
        await clickText('Suave', '[data-setting="style.glass"] button'); await sleep(300)
        s = await lastSave()
        console.log('  Suave: salva glass soft:', ok(s.look.glass === 'soft'), JSON.stringify(s.look))
        await host({ type: 'notchConfig', ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, style: s.style, look: s.look }); await sleep(300)
        console.log('  e o notch passa a pedir o papel de parede:', ok((await sent('wallpaperWatch')).some((m) => m.on === true)))
        await evaluate(`document.querySelector('[data-setting="style.glass"]').scrollIntoView({ block: 'center' })`); await sleep(200)
        await clickText('Forte', '[data-setting="style.glass"] button'); await sleep(300)
        s = await lastSave()
        console.log('  Forte: salva glass strong:', ok(s.look.glass === 'strong'))
        await evaluate(`document.querySelector('[data-style-scroll]').scrollTop = 0`); await sleep(200)
        await clickText('Padrão', 'button'); await sleep(300)
        s = await lastSave()
        console.log('  botão Padrão volta o vidro para Não:', ok(s.look.glass === 'off'), JSON.stringify(s.look))
        await clickText('Vidro', '[data-setting="style.theme"] button'); await sleep(300)
        s = await lastSave()
        console.log('  tema Vidro: Estilo escuro neutro, destaque branco e vidro Suave (única exceção):', ok(s.look.glass === 'soft' && s.look.accent === 'white' && s.style.notch.background.color === '#12161E'), JSON.stringify(s.look))
        await clickText('Aurora', '[data-setting="style.theme"] button'); await sleep(300)
        s = await lastSave()
        console.log('  outro tema depois não mexe no vidro:', ok(s.look.glass === 'soft'), JSON.stringify(s.look))
        await evaluate(`document.querySelector('[data-style-scroll]').scrollTop = 160`); await sleep(200)
        fs.writeFileSync(path.join(OUT, 'vidro-ajustes.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VIEW.w, height: VIEW.h, scale: 1.5 } })).data, 'base64'))
        // busca dos Ajustes: "vidro" leva à linha
        console.log('  a linha tem entrada na busca dos Ajustes (data-setting style.glass):', ok(await evaluate(`!!document.querySelector('[data-setting="style.glass"]')`)))
      } finally { await resetView() }
    },
  }
}
