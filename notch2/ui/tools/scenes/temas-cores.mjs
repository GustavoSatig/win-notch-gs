// Cenas dos Temas de cores (Aparência › Estilo): Rosé, Sakura, Oceano e Uva. PREVIEW_SLOT=282. Plano: docs/planos/temas-de-cores.md §7.2.
// `temas-cores-pagina` (16 temas sem corte lateral, prévia de 96 px, 8 bolinhas no Destaque sem quebrar a linha),
// `temas-cores-cara` (cada tema novo: notch fechado, painel na Agora, painel no Controle e dock; --accent na raiz, fundo enviado, movimento e abas intactos),
// `temas-cores-destaque` (tema e depois "Capa": o destaque vira `cover` e o tema segue aceso),
// `temas-cores-os-dois` (notch e dock com a mesma cor; com "Mesmo estilo" desligado, só o lado escolhido muda),
// `temas-cores-vidro` (Vidro e depois Sakura: o vidro continua em Suave; fotos com papel claro e escuro),
// `temas-cores-menus` (no Sakura: menu da bandeja, menu do Windows, destino da Fila, aviso de volume e menu da ficha, todos na cor do tema).
// Rodar: PREVIEW_SLOT=282 NOTCH_DIST=<build> node tools/preview.mjs <pasta> temas-cores-pagina,temas-cores-cara,...
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365. Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, openAjustes, hoverOpen, shot, shotBottom, sleep, load, dockLoad, SETTINGS, DOCK_SETTINGS, SESSIONS, pngIcon, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NAV = '[class*="grid-cols-[120px"] > nav > button'
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const IDLE = [SESSIONS[1]]
  const MODULES = { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, chat: true, work: true }

  // Os temas como a interface os conhece (lib/style.ts › STYLE_PRESETS), no formato da mensagem notchConfig
  const side = (color, top, accent) => ({ background: { color, top, moodTint: false }, border: { on: true, color: accent, width: 1 }, glow: { on: true, color: accent, strength: 'soft' } })
  const THEMES = {
    rose: { label: 'Rosé', accent: '#F2B8A8', surface: side('#301D1D', '#130A0A', '#F2B8A8') },
    sakura: { label: 'Sakura', accent: '#F9A8D4', surface: side('#331626', '#14070F', '#F9A8D4') },
    oceano: { label: 'Oceano', accent: '#7DD3FC', surface: side('#0A2233', '#040C13', '#7DD3FC') },
    uva: { label: 'Uva', accent: '#C4B5FD', surface: side('#261A3D', '#0E0918', '#C4B5FD') },
  }
  const LOOK = { motion: 'economy', tabs: 'text', accent: 'white', glass: 'off' }
  const styleOf = (s, dock = null) => ({ dockSameAsNotch: !dock, notch: s, dock: dock || s, limitOnEdge: true })
  const themed = (t, over = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, modules: MODULES, style: styleOf(t.surface), look: { ...LOOK, accent: t.accent }, ...over })
  const dockThemed = (t, over = {}) => ({ ...DOCK_SETTINGS, style: styleOf(t.surface), look: { ...LOOK, accent: t.accent }, ...over })

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const lastSave = async () => (await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').slice(-1)`))[0] ?? null
  const root = (name) => evaluate(`document.documentElement.style.getPropertyValue(${JSON.stringify(name)}) + '|' + document.documentElement.dataset.accent`)
  const bgOf = () => evaluate(`getComputedStyle(document.querySelector('.notch')).getPropertyValue('--bg').trim().toUpperCase()`)
  const caps = (extra = {}) => host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: extra })
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  // Cor de fundo (RGB) do elemento, para comparar com o --bg-mid do tema
  const bgColorOf = (sel) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? getComputedStyle(e).backgroundColor : null })()`)
  const midOf = () => evaluate(`(() => { const p = document.createElement('i'); p.style.background = getComputedStyle(document.querySelector('.notch')).getPropertyValue('--bg-mid').trim(); document.body.appendChild(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c })()`)

  // Papel de parede de mentira (64 x 40, como o host manda), desenhado no canvas da página; tela de 2560 x 1600 a 150 % = 1706,7 x 1066,7 px de CSS, janela no meio do topo
  let keySeq = 0
  async function sendPaper(kind) {
    const data = await evaluate(`(() => {
      const c = document.createElement('canvas'); c.width = 64; c.height = 40; const g = c.getContext('2d');
      const l = g.createLinearGradient(0, 0, 64, 40);
      if (${JSON.stringify(kind)} === 'claro') { l.addColorStop(0, '#ffffff'); l.addColorStop(1, '#eef2fb') } else { l.addColorStop(0, '#070b18'); l.addColorStop(1, '#17233f') }
      g.fillStyle = l; g.fillRect(0, 0, 64, 40);
      return c.toDataURL('image/jpeg', 0.8);
    })()`)
    const key = 'wallpaper:' + String(++keySeq).padStart(12, '0')
    await host({ type: 'image', key, data })
    await host({ type: 'wallpaper', image: key, w: 1706.7, h: 1066.7, x: 403.3, y: 0 })
  }

  async function openStyle(v, settings) {
    await setView(v)
    await load({ settings, sessions: IDLE, placement: NOTCH_PLACEMENT })
    await caps(); await sleep(200)
    await openAjustes(); await sleep(500)
    await clickText('Aparência', NAV); await sleep(300)
    await clickText('Estilo', '[data-settings-tab]'); await sleep(400)
  }
  // Escolhe na página, lê o que ela mandou ao host e devolve a mensagem de volta como o host faria
  async function pick(text, selector, settings) {
    await clickText(text, selector); await sleep(250)
    const save = await lastSave()
    await host({ type: 'notchConfig', ...settings, style: save.style, look: save.look }); await sleep(350)
    return save
  }
  const pageCheck = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
      for (const e of [...n.querySelectorAll('[class*="grid-cols-[120px"] *')]) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (r.right > nb.right - 14 + 0.5 || r.left < nb.left + 14 - 0.5) out.push('lateral: ' + (e.textContent || e.tagName).trim().slice(0, 30));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 40));
      }
      const sc = n.querySelector('[data-style-scroll]');
      const dots = [...n.querySelectorAll('[data-setting="style.accent"] button')];
      const tops = new Set(dots.map((b) => Math.round((b.getBoundingClientRect().top + b.getBoundingClientRect().bottom) / 8)));
      return { out: [...new Set(out)].slice(0, 6), rola: sc ? sc.scrollHeight > sc.clientHeight + 1 : null, previa: n.querySelector('[data-look-preview]')?.getBoundingClientRect().height ?? null,
        temas: n.querySelectorAll('[data-setting="style.theme"] button').length, destaque: dots.length, linhasDestaque: tops.size };
    })()`)

  return {
    // 16 temas sem corte lateral, prévia de 96 px, as 8 bolinhas do Destaque (6 antigas + Rosé e Sakura) na mesma linha
    async 'temas-cores-pagina'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log('== Aparência › Estilo, tamanho ' + size)
          await openStyle(v, themed(THEMES.sakura))
          const c = await pageCheck()
          console.log('  16 temas na lista:', ok(c.temas === 16), c.temas)
          console.log('  sem corte lateral, prévia de 96 px:', ok(!c.out.length && c.previa === 96), JSON.stringify(c))
          console.log('  Destaque: Branco, Humor, Capa e 8 cores, na mesma linha:', ok(c.destaque === 11 && c.linhasDestaque === 1), `${c.destaque} botões em ${c.linhasDestaque} linha(s)`)
          console.log('  a página rola (16 temas ocupam mais uma linha):', c.rola)
          await shotFull(`temas-cores-pagina-${size.toLowerCase()}`, v)
          await evaluate(`document.querySelector('[data-style-scroll]').scrollTop = 9999`); await sleep(200)
          await shotFull(`temas-cores-pagina-${size.toLowerCase()}-rolada`, v)
        }
      } finally { await resetView() }
    },

    // Cada tema novo: faixa fechada, painel na Agora, painel no Controle e dock
    async 'temas-cores-cara'() {
      try {
        const v = VIEWS.M
        for (const [id, t] of Object.entries(THEMES)) {
          console.log('== tema ' + t.label)
          await setView(v)
          await load({ settings: themed(t), sessions: SESSIONS, placement: NOTCH_PLACEMENT })
          await caps(); await sleep(500)
          console.log('  --accent na raiz:', ok((await root('--accent')).toUpperCase().startsWith(t.accent)), await root('--accent'))
          console.log('  fundo enviado ao notch:', ok((await bgOf()) === t.surface.background.color), await bgOf())
          console.log('  movimento e abas intactos:', ok(await evaluate(`document.documentElement.dataset.motion === 'economy'`)))
          await shot(`temas-cores-cara-${id}-fechado`, 100)
          await hoverOpen(); await sleep(500)
          console.log('  abas em texto (a escolha do tema não mexe nelas):', ok(await evaluate(`!document.querySelector('[data-tab-label]')`)))
          await shot(`temas-cores-cara-${id}-agora`, ctx.VH)
          await clickText('Controle'); await sleep(600)
          await shot(`temas-cores-cara-${id}-controle`, ctx.VH)
          await resetView()
          await dockLoad({ settings: dockThemed(t), sessions: IDLE })
          await caps(); await sleep(500)
          console.log('  dock com o mesmo --accent:', ok((await root('--accent')).toUpperCase().startsWith(t.accent)))
          await shotBottom(`temas-cores-cara-${id}-dock`, 180)
        }
      } finally { await resetView() }
    },

    // Tema e depois "Capa": o destaque vira `cover` e o tema segue aceso (só a superfície conta)
    async 'temas-cores-destaque'() {
      try {
        const v = VIEWS.M
        const t = THEMES.sakura
        await openStyle(v, themed(t, { look: { ...LOOK, accent: 'white' } }))
        let s = await pick('Sakura', '[data-setting="style.theme"] button', themed(t, { look: { ...LOOK, accent: 'white' } }))
        console.log('  Sakura aplicado: fundo e destaque do tema:', ok(s.style.notch.background.color === t.surface.background.color && s.look.accent === t.accent), JSON.stringify(s.look))
        s = await pick('Capa', '[data-setting="style.accent"] button', themed(t))
        console.log('  clicar em Capa: o destaque vira cover:', ok(s.look.accent === 'cover'), JSON.stringify(s.look))
        console.log('  o tema Sakura continua aceso:', ok(await evaluate(`[...document.querySelectorAll('[data-setting="style.theme"] button')].find((b) => b.textContent.trim() === 'Sakura')?.getAttribute('aria-pressed') === 'true'`)))
        await shotFull('temas-cores-destaque-capa', v)
        s = await pick('Humor', '[data-setting="style.accent"] button', themed(t, { look: s.look }))
        console.log('  clicar em Humor: o destaque vira mood e o tema segue aceso:', ok(s.look.accent === 'mood' && (await evaluate(`[...document.querySelectorAll('[data-setting="style.theme"] button')].find((b) => b.textContent.trim() === 'Sakura')?.getAttribute('aria-pressed') === 'true'`))))
      } finally { await resetView() }
    },

    // Notch e dock com a mesma cor; com "Mesmo estilo" desligado, só o lado escolhido muda
    async 'temas-cores-os-dois'() {
      try {
        const v = VIEWS.M
        const base = themed(THEMES.rose, { layout: 'both', dock: { ...DOCK_SETTINGS.dock }, style: styleOf(THEMES.rose.surface) })
        await openStyle(v, base)
        let s = await pick('Oceano', '[data-setting="style.theme"] button', base)
        console.log('  Mesmo estilo: notch e dock com o fundo do Oceano:', ok(s.style.notch.background.color === '#0A2233' && (s.style.dockSameAsNotch === true)), JSON.stringify(s.style.dockSameAsNotch))
        // "Mesmo estilo no dock" desligado: o tema vale só para o lado escolhido
        const split = { ...base, style: { ...styleOf(THEMES.rose.surface, THEMES.rose.surface), dockSameAsNotch: false } }
        await host({ type: 'notchConfig', ...split }); await sleep(400)
        await evaluate('window.__sent.length = 0')
        s = await pick('Uva', '[data-setting="style.theme"] button', split)
        const notchBg = s.style.notch.background.color
        const dockBg = s.style.dock.background.color
        console.log('  Mesmo estilo desligado: só um lado muda (o outro fica no Rosé):', ok((notchBg === '#261A3D') !== (dockBg === '#261A3D') && (notchBg === '#301D1D' || dockBg === '#301D1D')), notchBg, dockBg)
        console.log('  o destaque é um só para os dois:', ok(s.look.accent === '#C4B5FD'), s.look.accent)
        await shotFull('temas-cores-os-dois', v)
      } finally { await resetView() }
    },

    // Vidro e depois Sakura: o vidro continua em Suave; fotos com papel claro e escuro
    async 'temas-cores-vidro'() {
      try {
        const v = VIEWS.M
        const t = THEMES.sakura
        const glass = { ...themed(THEMES.sakura), look: { ...LOOK, accent: 'white', glass: 'soft' } }
        for (const paper of ['claro', 'escuro']) {
          console.log('== papel de parede ' + paper)
          await setView(v)
          await load({ settings: glass, sessions: IDLE, placement: NOTCH_PLACEMENT })
          await caps({ wallpaper: true }); await sleep(300)
          await sendPaper(paper); await sleep(300)
          await openAjustes(); await sleep(500)
          await clickText('Aparência', NAV); await sleep(300)
          await clickText('Estilo', '[data-settings-tab]'); await sleep(400)
          const s = await pick('Sakura', '[data-setting="style.theme"] button', glass)
          console.log('  Sakura sobre o vidro: o vidro continua em Suave:', ok(s.look.glass === 'soft' && s.look.accent === t.accent), JSON.stringify(s.look))
          await shotFull('temas-cores-vidro-' + paper, v)
        }
        const g = await pick('Vidro', '[data-setting="style.theme"] button', glass)
        console.log('  tema Vidro liga o suave:', ok(g.look.glass === 'soft'))
        const s2 = await pick('Sakura', '[data-setting="style.theme"] button', { ...glass, look: g.look })
        console.log('  Vidro e depois Sakura: continua Suave e o destaque é o do Sakura:', ok(s2.look.glass === 'soft' && s2.look.accent === t.accent))
      } finally { await resetView() }
    },

    // Os cinco menus que tinham cor fixa, no Sakura: todos com o --bg-mid do tema
    async 'temas-cores-menus'() {
      try {
        const v = VIEWS.M
        const t = THEMES.sakura
        // --bg-mid do tema, em RGB (o fundo do menu tem que bater)
        const check = async (nome, sel) => {
          const mid = await midOf()
          const got = await bgColorOf(sel)
          console.log(`  ${nome} na cor do tema (${mid}):`, ok(got === mid), got)
        }
        // 1 e 2. Bandeja (menu do "^") e menu do Windows: no dock
        await setView(v)
        const DOCKS = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: true, trayMenu: true, edge: 'bottom' }
        const dockSettings = themed(t, { layout: 'dock', variant: { notch: 'strip', dock: 'full' }, dock: DOCKS })
        const BASE = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
        await load({ settings: dockSettings, placement: BASE, sessions: IDLE })
        await caps({ taskbarWindows: true }); await sleep(200)
        await host({ type: 'dock', apps: baseApps(), foreground: null })
        const item = { id: 'dk', name: 'Docker Desktop', tooltip: null, icon: 'app:tray:dk:1', open: 'click', hasWindow: false, promoted: true, menu: true, close: true }
        await host({ type: 'image', key: item.icon, data: pngIcon('claude') })
        await host({ type: 'tray', items: [item], full: true }); await sleep(900)
        const caret = await center('button[title="Bandeja"]')
        await click(caret[0], caret[1]); await sleep(700)
        await host({ type: 'tray', items: [item], full: true }); await sleep(300)
        const cell = await evaluate(`(() => { const b = [...document.querySelectorAll('.notch button')].find((e) => e.title && e.title.startsWith('Docker Desktop') && e.querySelector('span.truncate')); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
        if (cell) { await click(cell[0], cell[1], 'right'); await sleep(400) }
        await check('minimenu da bandeja', '[data-tray-menu]')
        await shotFull('temas-cores-menus-bandeja', v)

        await load({ settings: themed(t), sessions: SESSIONS, placement: NOTCH_PLACEMENT })
        await caps({ taskbarWindows: true }); await sleep(300)
        await hoverOpen(); await sleep(500)
        await clickText('Apps'); await sleep(600)
        const win = await center('button[title="Abrir algo do Windows"]')
        if (win) {
          await click(win[0], win[1]); await sleep(400)
          await check('menu do Windows', '[role="menu"]')
          await shotFull('temas-cores-menus-windows', v)
        } else console.log('  botão "Windows" não achado na aba Apps (depende da capacidade do host): ERRADO')

        // 3. destino da Fila
        await clickText('Fila'); await sleep(600)
        const move = await center('button[title="Mudar a sessão de destino"]')
        if (move) {
          await click(move[0], move[1]); await sleep(450)
          console.log('  lista "Mandar para" aberta:', ok(await evaluate(`document.body.textContent.includes('Mandar para')`)))
          const r = await evaluate(`(() => { const p = [...document.querySelectorAll('p')].find((e) => e.textContent.startsWith('Mandar para')); const box = p?.closest('div[class*="z-10"]'); return box ? getComputedStyle(box).backgroundColor : null })()`)
          const mid = await midOf()
          console.log(`  destino da Fila na cor do tema (${mid}):`, ok(r === mid), r)
          await shotFull('temas-cores-menus-fila', v)
          await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
          await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(300)
        } else console.log('  nenhum item na Fila com o botão de destino: ERRADO')

        // 4. aviso de volume dentro do painel
        await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { keyOsd: true, taskbarWindows: true } })
        await host({ type: 'keyOsd', kind: 'volume', value: 40, muted: false }); await sleep(600)
        await check('aviso de volume no painel', '[data-key-osd]')
        await shotFull('temas-cores-menus-volume', v)
        await sleep(1900)

        // 5. menu da ficha em Ajustes › Aparência › O que aparece
        const L = (order = [], on = {}) => ({ order, on })
        const oa = themed(t, { surfaceItems: { notch: L(['status', 'time']), dock: L(), both: { notch: L(), dock: L() } } })
        await load({ settings: oa, sessions: IDLE, placement: NOTCH_PLACEMENT })
        await caps({ dockWindow: true }); await sleep(200)
        await openAjustes(); await sleep(500)
        await clickText('Aparência', NAV); await sleep(300)
        const opened = await evaluate(`(() => { const b = document.querySelector('[data-item-row] [data-item-chip] button[aria-haspopup="menu"]'); if (!b) return false; b.click(); return true })()`)
        await sleep(350)
        if (opened) {
          await check('menu da ficha (O que aparece)', '[data-item-menu]')
          await shotFull('temas-cores-menus-ficha', v)
        } else console.log('  nenhuma ficha com menu em O que aparece: ERRADO')
      } finally { await resetView() }
    },
  }
}
