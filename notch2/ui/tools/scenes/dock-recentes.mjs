// Cena do preview: "Recentes" no menu do botão direito de um app do dock (jump list; Dock › Recentes no menu dos apps). PREVIEW_SLOT=57.
// Confere: o menu pede a lista (dockJump) ao abrir, a seção só entra quando a lista chega (sem "Lendo…"), 5 itens com nomes longos,
// sem itens (nada muda), 4 janelas + 5 recentes (só entram as linhas que cabem), dock no topo, sem a capacidade dockJump,
// o clique manda dockJumpOpen { key, id } e fecha o menu, e a lista antiga nunca aparece ao abrir de novo.
// Nada cortado: o conteúdo cabe no menu e o menu cabe dentro do cartão e da janela do host. Tamanhos M (900 x 420) e G (782 x 365).
// O preview não tem host: a cena conferiu o que a interface manda e empurra as respostas. Nomes inventados.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, sleep, load, SETTINGS, SESSIONS, pngIcon, dApp, W, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const BASE_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const TOP_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'dock', edgeGap: 0, edge: 'top' }
  const IDLE = [SESSIONS[1]]
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: false }
  const ICONS = ['claude', 'vscode', 'calc', 'explorer', 'studio']
  const KEY = 'aumid:vscode'
  const ROW_H = 28

  // 5 recentes inventados, com nomes compridos para ver as reticências; ícone = chave 'app:jump:<tipo>'
  const FIVE = [
    { id: 'j1-1', name: 'relatorio-trimestral-final-revisado-versao-3-com-comentarios-da-diretoria.docx', icon: 'app:jump:docx' },
    { id: 'j1-2', name: 'notas.txt', icon: 'app:jump:txt' },
    { id: 'j1-3', name: 'Pasta com um nome bem comprido para testar a reticência do menu', icon: 'app:jump:pasta' },
    { id: 'j1-4', name: 'Planilha de gastos 2026.xlsx', icon: 'app:jump:xlsx' },
    { id: 'j1-5', name: 'Projetos', icon: 'app:jump:item' },
  ]
  const JUMP_ICONS = ['docx', 'txt', 'pasta', 'xlsx', 'item']
  // VS Code com 4 janelas (a lista do menu cheia)
  const fourWindows = () => baseApps().map((a) => (a.key === KEY ? { ...a, windows: [W('w2', 'dock-bar.tsx - app - Visual Studio Code'), W('w3', 'LOG.md - app - Visual Studio Code', { minimized: true }), W('w7', 'notch.tsx - app - Visual Studio Code'), W('w8', 'CONTRATOS.md - app - Visual Studio Code')] } : a))
  const noWindows = () => baseApps().map((a) => (a.key === KEY ? { ...a, windows: [] } : a))

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotEdge = async (name, v, edge, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: edge === 'top' ? 0 : v.h - h, width: v.w, height: h, scale: 1.5 } })).data, 'base64'))
  const caps = (map) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const away = (v, edge) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: edge === 'top' ? v.h - 5 : 5, button: 'none', buttons: 0 })
  const key = (k, code) => call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: code })

  async function loadDock(v, edge, { apps = baseApps(), capMap = {} } = {}) {
    await setView(v)
    const settings = { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: edge === 'top' ? 'top' : 'bottom' } }
    await load({ settings, placement: edge === 'top' ? TOP_PLACEMENT : BASE_PLACEMENT, sessions: IDLE })
    await host(caps(capMap))
    await host({ type: 'dock', apps, foreground: null })
    await host({ type: 'dockStatus', ...STATUS })
    for (const a of ICONS) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(900)
    await away(v, edge); await sleep(300)
  }

  // Botão direito no ícone do VS Code: abre o menu do app
  async function openMenu(v, edge) {
    const at = await center('button[aria-label^="Visual Studio Code"]')
    await clearSent()
    await click(at[0], at[1], 'right'); await sleep(600)
    return at
  }

  const jumpState = () =>
    evaluate(`(() => {
      const m = document.querySelector('[data-menu="app"]'); if (!m) return null;
      const rows = [...m.querySelectorAll('[data-jump]')];
      const label = [...m.querySelectorAll('p')].some((p) => p.textContent.trim() === 'Recentes');
      return { open: true, label, ids: rows.map((r) => r.dataset.jump), heights: rows.map((r) => Math.round(r.getBoundingClientRect().height * 10) / 10), titled: rows.every((r) => r.title && r.title.length > 0), icons: rows.filter((r) => r.querySelector('img')).length,
        menuH: Math.round(m.getBoundingClientRect().height) }
    })()`)

  // Conteúdo dentro do menu, menu dentro do cartão e da janela, nada cortado nas laterais
  async function menuClip(name, v) {
    const r = await evaluate(`(() => {
      const m = document.querySelector('[data-menu="app"]'); if (!m) return ['menu não abriu'];
      const mb = m.getBoundingClientRect(); const nb = (m.closest('[data-part="card"]') || document.querySelector('.notch')).getBoundingClientRect(); const out = [];
      if (m.scrollHeight > m.clientHeight + 1) out.push('conteúdo passa do menu: ' + m.scrollHeight + ' > ' + m.clientHeight);
      if (mb.top < nb.top - 0.5 || mb.bottom > nb.bottom + 0.5 || mb.left < nb.left - 0.5 || mb.right > nb.right + 0.5) out.push('menu fora do cartão');
      if (mb.top < 0 || mb.bottom > innerHeight + 0.5 || mb.left < 0 || mb.right > innerWidth + 0.5) out.push('menu fora da janela do host');
      for (const e of m.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (r.bottom > mb.bottom - 4) out.push('passa do fundo: ' + (e.textContent || e.tagName).trim().slice(0, 30) + ' (' + Math.round(r.bottom - mb.bottom) + ' px)');
        if (r.right > mb.right + 0.5 || r.left < mb.left - 0.5) out.push('lateral: ' + (e.textContent || e.tagName).trim().slice(0, 30));
      }
      return [...new Set(out)].slice(0, 8);
    })()`)
    console.log('  cortes (' + name + '):', r.length ? 'PROBLEMA\n    ' + r.join('\n    ') : 'nenhum')
    return r.length === 0
  }

  async function run(sizeName, edge) {
    const v = VIEWS[sizeName]
    const tag = sizeName.toLowerCase() + '-' + (edge === 'top' ? 'topo' : 'base')
    const shotH = v.h
    console.log('== Recentes, tamanho ' + sizeName + ', dock ' + (edge === 'top' ? 'no topo' : 'embaixo'))

    // 1. VS Code com 2 janelas: o menu pede a lista; a seção só entra com a resposta; 5 nomes longos
    await loadDock(v, edge)
    await openMenu(v, edge)
    const asked = await sent('dockJump')
    console.log('  menu aberto manda dockJump com a chave do app:', JSON.stringify(asked), ok(asked.length === 1 && asked[0].key === KEY))
    const before = await jumpState()
    console.log('  antes da resposta: sem seção nem "Lendo…":', ok(before && !before.label && before.ids.length === 0), '| altura', before?.menuH)
    for (const t of JUMP_ICONS) await host({ type: 'image', key: 'app:jump:' + t, data: pngIcon(t) })
    await host({ type: 'dockJumpList', key: KEY, items: FIVE }); await sleep(500)
    const st = await jumpState()
    // 2 janelas: o menu inteiro com 5 linhas é 322 px; cabe no tamanho M (cartão de até 336) e no G só 3 linhas (até 281)
    const expectRows = sizeName === 'M' ? 5 : 3
    console.log('  depois da resposta:', JSON.stringify({ rótulo: st?.label, linhas: st?.ids.length, alturas: [...new Set(st?.heights)], ícones: st?.icons, menu: st?.menuH }),
      ok(st && st.label && st.ids.length === expectRows && st.heights.every((h) => h === ROW_H) && st.titled && st.icons === expectRows))
    await menuClip('2 janelas + 5 nomes longos', v)
    await shotEdge('dock-recentes-' + tag + '-1-cinco-nomes-longos', v, edge, shotH)

    // 2. O nome inteiro fica na dica (title) e o clique manda dockJumpOpen com a chave e o id da lista; o menu fecha
    const hint = await evaluate(`document.querySelector('[data-jump="j1-1"]')?.title ?? null`)
    console.log('  dica do nome comprido:', ok(hint === FIVE[0].name))
    const second = await center('[data-jump="j1-2"]')
    await clearSent(); await click(second[0], second[1]); await sleep(500)
    const opened = await sent('dockJumpOpen')
    const closed = !(await jumpState())
    console.log('  clique no 2º recente:', JSON.stringify(opened), ok(opened.length === 1 && opened[0].key === KEY && opened[0].id === 'j1-2' && Object.keys(opened[0]).sort().join() === 'id,key,type'), '| menu fechou:', ok(closed))
    await away(v, edge); await sleep(300)

    // 3. Abrir de novo: a lista antiga não aparece antes da nova; o host é consultado outra vez
    await openMenu(v, edge)
    const again = await jumpState()
    console.log('  reabrir: nova leitura pedida:', ok((await sent('dockJump')).length === 1), '| lista antiga fora da tela:', ok(again && !again.label && again.ids.length === 0))
    // 4. Sem itens: a seção não existe e o menu fica do mesmo tamanho
    await host({ type: 'dockJumpList', key: KEY, items: [] }); await sleep(400)
    const empty = await jumpState()
    console.log('  sem itens: sem seção, mesma altura de antes:', ok(empty && !empty.label && empty.ids.length === 0 && empty.menuH === before.menuH), '(' + empty?.menuH + ' x ' + before?.menuH + ')')
    await shotEdge('dock-recentes-' + tag + '-2-sem-itens', v, edge, shotH)
    // Lista que chega depois de trocar de app não aparece (outra chave)
    await host({ type: 'dockJumpList', key: 'aumid:claude', items: FIVE }); await sleep(300)
    console.log('  lista de outro app é ignorada:', ok((await jumpState())?.ids.length === 0))
    await key('Escape', 27); await sleep(400)
    await away(v, edge); await sleep(300)

    // 5. 4 janelas + 5 recentes: só entram as linhas que cabem na janela do host
    await loadDock(v, edge, { apps: fourWindows() })
    await openMenu(v, edge)
    for (const t of JUMP_ICONS) await host({ type: 'image', key: 'app:jump:' + t, data: pngIcon(t) })
    await host({ type: 'dockJumpList', key: KEY, items: FIVE }); await sleep(500)
    const four = await jumpState()
    const expectFour = sizeName === 'M' ? 3 : 1
    console.log('  4 janelas + 5 recentes:', JSON.stringify({ rótulo: four?.label, linhas: four?.ids.length, menu: four?.menuH }), ok(four && four.label && four.ids.length === expectFour))
    await menuClip('4 janelas + 5 recentes', v)
    await shotEdge('dock-recentes-' + tag + '-3-quatro-janelas-cinco-recentes', v, edge, shotH)
    await key('Escape', 27); await sleep(400)
    await away(v, edge); await sleep(300)

    // 6. App sem janela aberta (fixado): menu só com título, recentes e ações
    await loadDock(v, edge, { apps: noWindows() })
    await openMenu(v, edge)
    await host({ type: 'dockJumpList', key: KEY, items: FIVE }); await sleep(500)
    const none = await jumpState()
    console.log('  app fechado + 5 recentes:', JSON.stringify({ linhas: none?.ids.length, menu: none?.menuH }), ok(none && none.label && none.ids.length === 5))
    await menuClip('app sem janela + 5 recentes', v)
    await shotEdge('dock-recentes-' + tag + '-4-app-fechado', v, edge, shotH)
    await away(v, edge)
  }

  return {
    async 'dock-recentes'() {
      try {
        for (const edge of ['bottom', 'top']) for (const size of ['M', 'G']) await run(size, edge)

        // Sem a capacidade dockJump: o menu nem pergunta e a seção não aparece, mesmo que chegue uma lista
        const v = VIEWS.M
        console.log('== sem a capacidade dockJump')
        await loadDock(v, 'bottom', { capMap: { dockJump: false } })
        await openMenu(v, 'bottom')
        console.log('  dockJump mandado:', JSON.stringify(await sent('dockJump')), ok((await sent('dockJump')).length === 0))
        await host({ type: 'dockJumpList', key: KEY, items: FIVE }); await sleep(400)
        const off = await jumpState()
        console.log('  seção ausente:', ok(off && !off.label && off.ids.length === 0))
        await key('Escape', 27); await sleep(300)

        // Lista malformada do host: vira vazia; itens ruins são descartados, o resto aparece
        console.log('== lista malformada')
        await loadDock(v, 'bottom')
        await openMenu(v, 'bottom')
        await host({ type: 'dockJumpList', key: KEY, items: [null, 3, { id: 1 }, { id: 'a', name: '' }, { id: 'j1-9', name: 'Só este presta', icon: 'http://x.invalid/a.png', path: 'C:\\nunca\\aparece.txt' }] }); await sleep(400)
        const bad = await jumpState()
        const text = await evaluate(`document.querySelector('[data-menu="app"]')?.textContent ?? ''`)
        console.log('  só o item inteiro entra, sem caminho na tela:', JSON.stringify(bad?.ids), ok(bad && bad.ids.length === 1 && bad.ids[0] === 'j1-9' && !text.includes('nunca')))
        await menuClip('lista malformada', v)
      } finally { await resetView() }
    },
  }
}
