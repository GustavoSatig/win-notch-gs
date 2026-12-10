// Cenas do preview: prévia das janelas de um app do dock (mouse parado no ícone). Recebe os ajudantes de tools/preview.mjs.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365 (zoom 1,15). O preview padrão tem 1000 x 440, então cada cena
// troca o tamanho antes de carregar e devolve o padrão no fim.
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, mouse, click, sleep, dockLoad, DOCK_SETTINGS, W, dApp, baseApps } = ctx
  // As miniaturas vêm ligadas por padrão (dock.thumbnails): as cenas de lista desligam pelo ajuste, como o Gustavo faria
  const LIST = { ...DOCK_SETTINGS, dock: { ...DOCK_SETTINGS.dock, thumbnails: false } }
  const CAPS = (caps) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const hasCard = () => evaluate(`!!document.querySelector('[data-part="card"]')`)
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const shotView = async (name, v, h) => {
    const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: v.h - h, width: v.w, height: h, scale: 1.5 } })
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'))
  }
  // O cartão dentro da janela e da região clicável que o host recorta; conteúdo dentro do cartão; títulos cortados com "…" (esperado nos longos)
  const peekCheck = async (name) => {
    const r = await evaluate(`(() => {
      const card = document.querySelector('[data-part="card"]'); if (!card) return { none: true };
      const cb = card.getBoundingClientRect(); const out = []; const cuts = [];
      for (const e of card.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (r.width >= cb.width - 1) continue; // a camada do conteúdo ocupa o cartão inteiro
        if (r.bottom > cb.bottom - 6 || r.top < cb.top + 6) out.push('vertical (a menos de 6 px da borda): ' + (e.textContent || e.tagName).trim().slice(0, 30));
        if (r.right > cb.right - 6 || r.left < cb.left + 6) out.push('lateral (a menos de 6 px da borda): ' + (e.textContent || e.tagName).trim().slice(0, 30));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') cuts.push(e.textContent.trim().slice(0, 40));
      }
      const b = window.__sent.filter((m) => m.type === 'bounds').slice(-1)[0];
      const reg = b && b.rects && b.rects[1];
      const inRegion = reg ? cb.left >= reg.x - 0.5 && cb.right <= reg.x + reg.w + 0.5 && cb.top >= reg.y - 0.5 && cb.bottom <= reg.y + reg.h + 0.5 : null;
      return { card: { w: Math.round(cb.width), h: Math.round(cb.height), left: Math.round(cb.left), top: Math.round(cb.top) }, view: { w: innerWidth, h: innerHeight },
        inView: cb.left >= 0 && cb.right <= innerWidth && cb.top >= 0, inRegion, reg, out: [...new Set(out)].slice(0, 10), cuts: [...new Set(cuts)].slice(0, 10) };
    })()`)
    if (r.none) { console.log(name, 'SEM CARTÃO'); return }
    const bad = r.out.length || !r.inView || r.inRegion === false
    console.log(name, bad ? 'PROBLEMA' : 'ok', JSON.stringify({ card: r.card, view: r.view, inView: r.inView, inRegion: r.inRegion }))
    if (r.out.length) console.log('  corte no cartão:', r.out.join(' | '))
    console.log('  títulos truncados com "…" (esperado nos longos):', r.cuts.length ? r.cuts.join(' | ') : 'nenhum')
  }

  const win = (id, title, o) => W(id, title, o)
  const vscode = (windows) => dApp('aumid:vscode', 'Visual Studio Code', 'vscode', { pinned: true, pinId: 'v', windows })
  const appsWith = (windows) => baseApps().map((a) => (a.key === 'aumid:vscode' ? vscode(windows) : a))
  const nine = Array.from({ length: 9 }, (_, i) => win('v' + i, `arquivo-${i + 1}.tsx - note-setup - Visual Studio Code`, { minimized: i === 3 || i === 7, flashing: i === 5 }))

  // Mouse sai do dock, entra no ícone e para: devolve o centro do ícone
  async function hoverIcon(label, wait = 1000) {
    await mouse('mouseMoved', 5, 5); await sleep(300)
    const pos = await center(`button[aria-label^="${label}"]`)
    await mouse('mouseMoved', pos[0], 400); await sleep(60)
    await mouse('mouseMoved', pos[0], pos[1]); await sleep(wait)
    return pos
  }

  return {
    async 'dock-previa-lista'() {
      await setView(VIEWS.M)
      try {
        await dockLoad({ settings: LIST, apps: appsWith([win('v1', 'dock-bar.tsx - note-setup', { flashing: true }), win('v2', 'LOG.md - note-setup', { minimized: true }), win('v3', 'notch.tsx - note-setup')]) })
        await mouse('mouseMoved', 5, 5); await sleep(300)
        const pos = await center('button[aria-label^="Visual Studio Code"]')
        await mouse('mouseMoved', pos[0], 400); await sleep(60)
        await mouse('mouseMoved', pos[0], pos[1]); await sleep(300)
        console.log('  300 ms parado no ícone: cartão?', await hasCard(), '(esperado false)')
        await sleep(1000)
        console.log('  1,3 s parado: cartão?', await hasCard(), '(esperado true)')
        await shotView('dock-previa-lista', VIEWS.M, 300)
        await peekCheck('dock-previa-lista')
        // troca para outro app com janelas sem fechar o cartão
        const claude = await center('button[aria-label^="Claude"]')
        await mouse('mouseMoved', claude[0], claude[1]); await sleep(40)
        console.log('  40 ms no Claude: cartão ainda é do VS Code?', await evaluate(`document.querySelector('[data-part="card"]').textContent.includes('Visual Studio Code')`))
        await sleep(900)
        console.log('  depois da troca: cartão do Claude?', await evaluate(`document.querySelector('[data-part="card"]').textContent.includes('Claude')`))
        await shotView('dock-previa-lista-claude', VIEWS.M, 300)
        // app sem janela: sem cartão (fica a dica nativa)
        const calc = await center('button[aria-label^="Calculator"]')
        await mouse('mouseMoved', calc[0], calc[1]); await sleep(900)
        console.log('  app sem janela: cartão?', await hasCard(), '(esperado false); title nativo:', await evaluate(`document.querySelector('button[aria-label^="Calculator"]').title`))
        // clicar numa janela: foca e fecha o cartão
        await hoverIcon('Visual Studio Code')
        await click(...(await center('button[title="LOG.md - note-setup"]'))); await sleep(500)
        console.log('  clique na janela:', JSON.stringify((await sent('dockWindow')).slice(-1)), '| cartão fechou?', !(await hasCard()))
        // × fecha direto (sem confirmação) e o cartão continua; sem janelas, o cartão fecha
        await hoverIcon('Visual Studio Code')
        await click(...(await center('[data-part="card"] button[aria-label="Fechar esta janela"]'))); await sleep(400)
        console.log('  ×:', JSON.stringify((await sent('dockWindow')).slice(-1)), '| cartão continua?', await hasCard())
        await host({ type: 'dock', apps: appsWith([win('v1', 'dock-bar.tsx - note-setup'), win('v3', 'notch.tsx - note-setup')]), foreground: null }); await sleep(700)
        console.log('  lista atualizada: linhas', await evaluate(`document.querySelectorAll('[data-part="card"] button[title$="note-setup"]').length`), '(esperado 2)')
        await shotView('dock-previa-lista-depois-do-x', VIEWS.M, 300)
        await host({ type: 'dock', apps: appsWith([]), foreground: null }); await sleep(800)
        console.log('  sem janelas: cartão?', await hasCard(), '(esperado false)')
        // clicar no ícone: ação de hoje e a prévia não reabre até o mouse sair
        await host({ type: 'dock', apps: appsWith([win('v1', 'dock-bar.tsx - note-setup')]), foreground: null }); await sleep(300)
        const icon = await hoverIcon('Visual Studio Code', 800)
        await click(icon[0], icon[1]); await sleep(900)
        console.log('  clique no ícone:', JSON.stringify((await sent('dockClick')).slice(-1)), '| cartão?', await hasCard(), '(esperado false, sem reabrir)')
        // botão direito: menu do app no lugar da prévia
        await mouse('mouseMoved', 5, 5); await sleep(300)
        await hoverIcon('Visual Studio Code', 800)
        await click(icon[0], icon[1], 'right'); await sleep(700)
        console.log('  botão direito: menu do app?', await evaluate(`document.querySelector('[data-part="card"]').textContent.includes('Nova janela')`))
      } finally { await resetView() }
    },

    async 'dock-previa-muitas'() {
      await setView(VIEWS.M)
      try {
        await dockLoad({ settings: LIST, apps: appsWith(nine) })
        await hoverIcon('Visual Studio Code')
        await shotView('dock-previa-muitas', VIEWS.M, 340)
        await peekCheck('dock-previa-muitas')
      } finally { await resetView() }
    },

    async 'dock-previa-neko'() {
      await setView(VIEWS.M)
      try {
        await dockLoad({ settings: { ...LIST, display: 'dynamic' }, apps: appsWith(nine.slice(0, 3)) })
        await sleep(600)
        const seat = await center('[data-part="base"]')
        await mouse('mouseMoved', seat[0], seat[1]); await sleep(900)
        const pos = await center('button[aria-label^="Visual Studio Code"]')
        console.log('  dock à mostra no Neko?', Boolean(pos))
        await mouse('mouseMoved', pos[0], pos[1]); await sleep(1200)
        console.log('  cartão?', await hasCard())
        await shotView('dock-previa-neko', VIEWS.M, 300)
        await peekCheck('dock-previa-neko')
        // sai do dock: a prévia fecha e depois sobra só o Neko
        await mouse('mouseMoved', 300, 100); await sleep(2600)
        console.log('  depois de sair: cartão?', await hasCard(), '| largura da base', await evaluate(`Math.round(document.querySelector('[data-part="base"]').getBoundingClientRect().width)`))
      } finally { await resetView() }
    },

    async 'dock-previa-zoom-g'() {
      await setView(VIEWS.G)
      try {
        await dockLoad({ settings: LIST, apps: appsWith(nine) })
        await hoverIcon('Visual Studio Code')
        await shotView('dock-previa-zoom-g', VIEWS.G, 340)
        await peekCheck('dock-previa-zoom-g (9 janelas, lista)')
        await hoverIcon('Claude')
        await shotView('dock-previa-zoom-g-uma', VIEWS.G, 340)
        await peekCheck('dock-previa-zoom-g (1 janela)')
      } finally { await resetView() }
    },

    // Blocos com miniatura pelo caminho real: dock.thumbnails ligado (padrão) e a capacidade dockThumbs; o preview não tem host,
    // então não há miniatura desenhada (o espaço fica com o ícone até o host mandar dockThumbsShown)
    async 'dock-previa-blocos'() {
      const four = [win('v1', 'dock-bar.tsx - note-setup', { flashing: true }), win('v2', 'LOG.md - note-setup', { minimized: true }), win('v3', 'notch.tsx - note-setup'), win('v4', 'um-nome-de-arquivo-bem-comprido-para-cortar.tsx - note-setup')]
      for (const [name, view, windows] of [['M', VIEWS.M, four.slice(0, 3)], ['G', VIEWS.G, four]]) {
        await setView(view)
        try {
          await dockLoad({ apps: appsWith(windows) })
          await host(CAPS({ dockThumbs: true })); await sleep(200)
          await hoverIcon('Visual Studio Code')
          await shotView('dock-previa-blocos-' + name.toLowerCase(), view, 300)
          await peekCheck('dock-previa-blocos ' + name + ' (' + windows.length + ' janelas)')
        } finally { await resetView() }
      }
      // 5 janelas com miniatura viram lista
      await setView(VIEWS.M)
      try {
        await dockLoad({ apps: appsWith(nine.slice(0, 5)) })
        await host(CAPS({ dockThumbs: true })); await sleep(200)
        await hoverIcon('Visual Studio Code')
        await shotView('dock-previa-blocos-cinco', VIEWS.M, 300)
        await peekCheck('dock-previa-blocos 5 janelas (lista)')
      } finally { await resetView() }
    },
  }
}
