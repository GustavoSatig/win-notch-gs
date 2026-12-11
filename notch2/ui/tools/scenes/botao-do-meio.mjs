// Cenas do preview: botão do meio (ícone do dock, linha e bloco da prévia) e prévia das janelas na aba Apps (Modo Notch e painel do Modo Dock).
// Recebe os ajudantes de tools/preview.mjs. O `mouse` do preview.mjs não tem o botão do meio, então o ajudante `middle` é local.
// Tamanho da janela do host em px de CSS: M 900 x 420 (o preview padrão tem 1000 x 440; as cenas do dock trocam e devolvem).
export default function scenes(ctx) {
  const { fs, path, OUT, VH, VW, call, evaluate, host, mouse, click, clickText, sleep, load, hoverOpen, clipCheck, shot, dockLoad, shotBottom, DOCK_SETTINGS, W, dApp, baseApps, pngIcon } = ctx
  const LIST = { ...DOCK_SETTINGS, dock: { ...DOCK_SETTINGS.dock, thumbnails: false } }
  const CAPS = (caps) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
  const VIEW_M = { w: 900, h: 420 }

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const last = async (type) => JSON.stringify((await sent(type)).slice(-1))
  const count = (sel) => evaluate(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
  const shotView = async (name, v, h) => {
    const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: v.h - h, width: v.w, height: h, scale: 1.5 } })
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'))
  }

  // Botão do meio: mover, apertar e soltar (CDP: button 'middle', buttons 4)
  const middle = async (x, y) => {
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 })
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'middle', buttons: 4, clickCount: 1 })
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'middle', buttons: 0, clickCount: 1 })
  }
  // window.__mid guarda, a cada mousedown do meio, se alguém cancelou o evento (sem cancelar, o navegador liga a rolagem automática)
  const listenMiddle = () => evaluate(`window.__mid = []; window.addEventListener('mousedown', (e) => { if (e.button === 1) window.__mid.push(e.defaultPrevented) })`)
  const mid = () => evaluate('JSON.stringify(window.__mid)')

  const win = (id, title, o) => W(id, title, o)
  const vscode = (windows) => dApp('aumid:vscode', 'Visual Studio Code', 'vscode', { pinned: true, pinId: 'v', windows })
  const appsWith = (windows) => baseApps().map((a) => (a.key === 'aumid:vscode' ? vscode(windows) : a))
  const three = () => [win('v1', 'dock-bar.tsx - note-setup', { flashing: true }), win('v2', 'LOG.md - note-setup', { minimized: true }), win('v3', 'notch.tsx - note-setup')]
  const nine = Array.from({ length: 9 }, (_, i) => win('v' + i, `arquivo-${i + 1}.tsx - note-setup - Visual Studio Code`, { minimized: i === 3 || i === 7, flashing: i === 5 }))

  // Dock: mouse sai, entra no ícone e para
  async function hoverIcon(label, wait = 1000) {
    await mouse('mouseMoved', 5, 5); await sleep(300)
    const pos = await center(`button[aria-label^="${label}"]`)
    await mouse('mouseMoved', pos[0], 400); await sleep(60)
    await mouse('mouseMoved', pos[0], pos[1]); await sleep(wait)
    return pos
  }

  // ---------- Aba Apps ----------
  const A = (id, name, icon) => ({ id, name, icon: 'app:' + icon })
  const START = [A('c', 'Claude', 'claude'), A('v', 'Visual Studio Code', 'vscode'), A('k', 'Calculator', 'calc'), A('e', 'File Explorer', 'explorer'), A('s', 'Android Studio', 'studio'), A('x', 'Spotify', 'spot')]
  const PINNED = START.slice(0, 5).map((a) => ({ ...a, missing: false })).concat([{ id: 'old', name: 'App antigo', icon: 'app:old', missing: true }])
  const OPEN_WINDOWS = [
    { id: '1', title: 'Notch 2.0 e referências visuais - note-setup - Visual Studio Code', app: 'Visual Studio Code', icon: 'app:vscode' },
    { id: '2', title: 'Local Disk (C:) - File Explorer', app: 'Windows Explorer', icon: 'app:explorer' },
    { id: '3', title: 'Calculator', app: 'Calculator', icon: 'app:calc' },
  ]
  const feedApps = async () => {
    await host({ type: 'appList', apps: START, pinned: PINNED })
    await host({ type: 'windows', windows: OPEN_WINDOWS })
    for (const n of ['claude', 'vscode', 'calc', 'explorer', 'studio', 'spot']) await host({ type: 'image', key: 'app:' + n, data: pngIcon(n) })
  }
  const watchOn = async () => (await sent('dockWatch')).filter((m) => m.on).length
  const watchLast = async () => { const l = (await sent('dockWatch')).slice(-1)[0]; return l ? l.on : 'nenhum' }
  const searchInput = 'input[placeholder^="Buscar app"]'
  const tileAt = (name) => evaluate(`(() => { const b = [...document.querySelectorAll('.group.relative > button')].find((e) => e.textContent.trim() === ${JSON.stringify(name)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  // Mouse na busca (dentro do painel, sem fechá-lo) e depois parado num fixado
  async function hoverTile(name, wait = 900) {
    const away = await center(searchInput)
    await mouse('mouseMoved', away[0], away[1]); await sleep(700)
    const pos = await tileAt(name)
    await mouse('mouseMoved', pos[0], pos[1] - 6); await sleep(40)
    await mouse('mouseMoved', pos[0], pos[1]); await sleep(wait)
    return pos
  }
  // O painel aberto na aba Apps (o notch lembra a última aba)
  async function openApps() {
    if (await center(searchInput)) return
    await mouse('mouseMoved', 5, VH - 5); await sleep(900)
    await hoverOpen()
    if (!(await center(searchInput))) await clickText('Apps')
    await sleep(500)
  }
  const hasPeek = () => evaluate(`!!document.querySelector('[data-apps-peek]')`)
  // O cartão dentro do painel (.notch ou o cartão do Modo Dock), dentro da aba, e à direita da coluna dos fixados (sem cobri-los)
  const placeCheck = async (name, panelSel) => {
    const r = await evaluate(`(() => {
      const c = document.querySelector('[data-apps-peek]'); if (!c) return { none: true };
      const panel = document.querySelector(${JSON.stringify(panelSel)}).getBoundingClientRect(); const cb = c.getBoundingClientRect();
      const root = c.offsetParent.getBoundingClientRect(); const col = [...document.querySelectorAll('section')].find((s) => s.textContent.startsWith('Fixados')).getBoundingClientRect();
      const b = window.__sent.filter((m) => m.type === 'bounds').slice(-1)[0]; const reg = b && b.rects && b.rects[1];
      return { card: { l: Math.round(cb.left), t: Math.round(cb.top), w: Math.round(cb.width), h: Math.round(cb.height) },
        inPanel: cb.left >= panel.left && cb.right <= panel.right && cb.top >= panel.top && cb.bottom <= panel.bottom,
        inRoot: cb.left >= root.left - 0.5 && cb.right <= root.right + 0.5 && cb.top >= root.top - 0.5 && cb.bottom <= root.bottom + 0.5,
        besideColumn: cb.left >= col.right, inRegion: reg ? cb.left >= reg.x && cb.right <= reg.x + reg.w && cb.top >= reg.y && cb.bottom <= reg.y + reg.h : null,
        rows: document.querySelectorAll('[data-apps-peek] button[title]:not([aria-label])').length, more: (c.textContent.match(/e mais \\d+ janelas?/) || [''])[0] };
    })()`)
    if (r.none) { console.log(name, 'SEM CARTÃO'); return r }
    const bad = !r.inPanel || !r.inRoot || !r.besideColumn || r.inRegion === false
    console.log(name, bad ? 'PROBLEMA' : 'ok', JSON.stringify(r))
    return r
  }

  return {
    // Botão do meio no dock: ícone abre outra instância; linha e bloco da prévia fecham a janela
    async 'dock-meio'() {
      await setView(VIEW_M)
      try {
        await dockLoad({ settings: LIST, apps: appsWith(three()) })
        await listenMiddle()
        // 1. meio no ícone do VS Code (launchable): dockLaunch e o mousedown do meio foi cancelado (sem rolagem automática)
        let pos = await center('button[aria-label^="Visual Studio Code"]')
        await middle(pos[0], pos[1]); await sleep(300)
        console.log('  1. meio no ícone do VS Code:', await last('dockLaunch'), '| mousedown do meio cancelado:', await mid(), '(esperado [true])')
        // 2. meio no Navegador (launchable false): nada
        const launches = (await sent('dockLaunch')).length
        pos = await center('button[aria-label^="Navegador"]')
        await middle(pos[0], pos[1]); await sleep(300)
        console.log('  2. meio no Navegador (sem Menu Iniciar): dockLaunch novos =', (await sent('dockLaunch')).length - launches, '(esperado 0)')
        // 3. prévia aberta, meio na linha LOG.md: fecha a janela, o cartão continua e a linha fica "fechando…"
        await hoverIcon('Visual Studio Code')
        pos = await center('[data-part="card"] button[title="LOG.md - note-setup"]')
        await middle(pos[0], pos[1]); await sleep(400)
        const closes = async () => (await sent('dockWindow')).filter((m) => m.action === 'close')
        console.log('  3. meio na linha:', JSON.stringify((await closes()).slice(-1)), '| cartão continua?', await count('[data-part="card"] button[title="LOG.md - note-setup"]') === 1, '| data-closing:', await count('[data-part="card"] [data-closing]'), '(esperado 1) | "fechando…"?', await evaluate(`document.querySelector('[data-part="card"]').textContent.includes('fechando…')`), '| × da linha escondido?', await count('[data-part="card"] [data-closing] button[aria-label="Fechar esta janela"]') === 0)
        await shotView('dock-meio-fechando', VIEW_M, 300)
        // 4. segundo meio na mesma linha: nenhum WM_CLOSE novo
        const before = (await closes()).length
        await middle(pos[0], pos[1]); await sleep(300)
        console.log('  4. segundo meio na mesma linha: dockWindow close novos =', (await closes()).length - before, '(esperado 0)')
        // 5. o host tirou a janela da lista: a linha some
        await host({ type: 'dock', apps: appsWith([win('v1', 'dock-bar.tsx - note-setup', { flashing: true }), win('v3', 'notch.tsx - note-setup')]), foreground: null }); await sleep(600)
        console.log('  5. lista atualizada: linhas', await count('[data-part="card"] button[title$="note-setup"]'), '(esperado 2) | data-closing', await count('[data-part="card"] [data-closing]'), '(esperado 0)')
        // 6. sem janelas: o cartão some
        await host({ type: 'dock', apps: appsWith([]), foreground: null }); await sleep(800)
        console.log('  6. sem janelas: cartão?', await count('[data-part="card"][data-open="true"]') > 0, '(esperado false)')
        // 7. clique esquerdo na linha: traz a janela e fecha o cartão (regressão)
        await host({ type: 'dock', apps: appsWith(three()), foreground: null }); await sleep(300)
        await hoverIcon('Visual Studio Code')
        await click(...(await center('[data-part="card"] button[title="notch.tsx - note-setup"]'))); await sleep(500)
        console.log('  7. clique esquerdo na linha:', JSON.stringify((await sent('dockWindow')).slice(-1)), '| cartão fechou?', await count('[data-part="card"][data-open="true"]') === 0)
        // botão direito no ícone continua abrindo o menu do app (os handlers do meio filtram button === 1)
        pos = await hoverIcon('Visual Studio Code', 800)
        await click(pos[0], pos[1], 'right'); await sleep(700)
        console.log('  botão direito: menu do app?', await evaluate(`document.querySelector('[data-part="card"]').textContent.includes('Nova janela')`))
      } finally { await resetView() }

      // 8. blocos com miniatura: meio no espaço da miniatura fecha a janela
      await setView(VIEW_M)
      try {
        await dockLoad({ apps: appsWith(three()) })
        await host(CAPS({ dockThumbs: true })); await sleep(200)
        await listenMiddle()
        await hoverIcon('Visual Studio Code')
        const slot = await center('[data-part="card"] [data-thumb-slot="v2"]')
        await middle(slot[0], slot[1]); await sleep(400)
        console.log('  8. blocos, meio na miniatura:', JSON.stringify((await sent('dockWindow')).slice(-1)), '| data-closing:', await count('[data-part="card"] [data-closing]'), '(esperado 1) | mousedown cancelado:', await mid())
        await shotView('dock-meio-blocos', VIEW_M, 300)
      } finally { await resetView() }
    },

    // Modo Notch: prévia das janelas ao parar o mouse num fixado da aba Apps
    async 'apps-previa'() {
      const fresh = async ({ caps, apps }) => {
        await load()
        if (caps) await host(CAPS(caps))
        await listenMiddle()
        await hoverOpen()
        return { before: await watchOn(), apps }
      }
      const openAndFeed = async (apps) => {
        await clickText('Apps'); await sleep(300)
        await feedApps()
        await host({ type: 'dock', apps, foreground: null })
        await sleep(500)
      }

      // dockWatch: só liga com a aba Apps aberta; desliga ao fechar o painel
      let s = await fresh({ apps: appsWith(three()) })
      console.log('  antes da aba Apps: dockWatch ligado', s.before, 'vez(es) (esperado 0)')
      await openAndFeed(s.apps)
      console.log('  com a aba Apps aberta: dockWatch', await last('dockWatch'), '(esperado on:true)')

      // parar no VS Code (3 janelas): cartão dentro do painel e ao lado da coluna; Calculator (sem janela): nada
      const dockOnly = await hasPeek()
      console.log('  sem o mouse parado: cartão?', dockOnly, '(esperado false)')
      await hoverTile('Visual Studio Code')
      console.log('  parado no VS Code: cartão?', await hasPeek(), '| dica nativa do fixado:', JSON.stringify(await evaluate(`[...document.querySelectorAll('.group.relative > button')].find((e) => e.textContent.trim() === 'Visual Studio Code').title`)), '(esperado "")')
      await placeCheck('apps-previa', '.notch')
      await shot('apps-previa', 400)
      await clipCheck()
      console.log('  traço de "aberto" nos fixados com janela:', await count('.group.relative > span.rounded-full'), '(esperado 4: Claude, VS Code, Explorer, Android Studio)')

      // meio na linha: fecha a janela, o cartão e o painel continuam
      let pos = await center('[data-apps-peek] button[title="LOG.md - note-setup"]')
      await middle(pos[0], pos[1]); await sleep(400)
      console.log('  meio na linha:', JSON.stringify((await sent('dockWindow')).slice(-1)), '| cartão continua?', await hasPeek(), '| painel continua?', Boolean(await center(searchInput)), '| closing:', await count('[data-apps-peek] [data-closing]'))
      // sem janela: sem cartão e com a dica nativa
      await hoverTile('Calculator')
      console.log('  parado no Calculator (sem janela): cartão?', await hasPeek(), '(esperado false) | dica:', JSON.stringify(await evaluate(`[...document.querySelectorAll('.group.relative > button')].find((e) => e.textContent.trim() === 'Calculator').title`)))
      // rolar a grade ou sair do painel fecha o cartão; aqui, o cartão do VS Code sai ao trocar para o app sem janela
      await hoverTile('Visual Studio Code')
      const cardBefore = await hasPeek()
      const claude = await tileAt('Claude')
      await mouse('mouseMoved', claude[0], claude[1]); await sleep(60)
      console.log('  VS Code com cartão:', cardBefore, '| 60 ms depois no Claude ainda é o do VS Code?', await evaluate(`document.querySelector('[data-apps-peek]')?.textContent.includes('Visual Studio Code') ?? false`))
      await sleep(700)
      console.log('  depois da troca: cartão do Claude?', await evaluate(`document.querySelector('[data-apps-peek]')?.textContent.includes('Claude') ?? false`))
      // meio no fixado: abre o app (como o clique) e o mousedown do meio foi cancelado; o painel fecha
      pos = await tileAt('Visual Studio Code')
      await mouse('mouseMoved', pos[0], pos[1]); await sleep(100)
      await middle(pos[0], pos[1]); await sleep(500)
      console.log('  meio no fixado:', await last('appLaunch'), '| mousedown cancelado:', await mid(), '| painel fechou?', !(await center(searchInput)))
      await mouse('mouseMoved', 5, VH - 5); await sleep(1500)
      console.log('  painel fechado: dockWatch', await last('dockWatch'), '(esperado on:false)')

      // clique numa linha: traz a janela e fecha o painel
      await openApps(); await feedApps(); await host({ type: 'dock', apps: s.apps, foreground: null }); await sleep(500)
      await hoverTile('Visual Studio Code')
      await click(...(await center('[data-apps-peek] button[title="notch.tsx - note-setup"]'))); await sleep(600)
      console.log('  clique na linha:', JSON.stringify((await sent('dockWindow')).slice(-1)), '| painel fechou?', !(await center(searchInput)))

      // digitar na busca com o cartão aberto: o cartão some
      await mouse('mouseMoved', 5, VH - 5); await sleep(1200)
      await openApps(); await feedApps(); await host({ type: 'dock', apps: s.apps, foreground: null }); await sleep(500)
      await hoverTile('Visual Studio Code')
      const open1 = await hasPeek()
      await evaluate(`document.querySelector(${JSON.stringify(searchInput)}).focus()`)
      await call('Input.insertText', { text: 'vs' }); await sleep(400)
      console.log('  com cartão aberto, digitou na busca: cartão antes?', open1, '| depois?', await hasPeek(), '(esperado false)')

      // 9 janelas: no máximo 6 linhas e "e mais 3 janelas"
      s = await fresh({ apps: appsWith(nine) })
      await openAndFeed(s.apps)
      await hoverTile('Visual Studio Code')
      const many = await placeCheck('apps-previa-muitas', '.notch')
      console.log('  9 janelas: linhas', many.rows, '(esperado 6) | texto:', many.more, '(esperado "e mais 3 janelas")')
      await shot('apps-previa-muitas', 400)
      await clipCheck()

      // sem a capacidade dock: sem cartão e sem dockWatch
      s = await fresh({ caps: { dock: false }, apps: appsWith(three()) })
      await openAndFeed(s.apps)
      await hoverTile('Visual Studio Code')
      console.log('  sem a capacidade dock: cartão?', await hasPeek(), '(esperado false) | dockWatch ligado', await watchOn(), 'vez(es) (esperado 0)')
    },

    // Painel da aba Apps no Modo Dock: o mesmo cartão, dentro do cartão do painel
    async 'apps-previa-dock'() {
      await dockLoad({ settings: LIST, apps: appsWith(three()) })
      await listenMiddle()
      await feedApps(); await sleep(300)
      await clickText('Apps: buscar e fixados'); await sleep(700)
      console.log('  painel da aba Apps aberto?', Boolean(await center(searchInput)))
      await hoverTile('Visual Studio Code')
      await placeCheck('apps-previa-dock', '[data-part="card"]')
      await shotBottom('apps-previa-dock', 440)
      // meio na linha também fecha por aqui
      const pos = await center('[data-apps-peek] button[title="LOG.md - note-setup"]')
      if (pos) { await middle(pos[0], pos[1]); await sleep(400) }
      console.log('  meio na linha:', JSON.stringify((await sent('dockWindow')).slice(-1)), '| cartão continua?', await hasPeek())
    },
  }
}
