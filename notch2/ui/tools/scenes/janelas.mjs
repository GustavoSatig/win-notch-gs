// Cenas do preview: visão de tarefas do notch (JV1, Win+Tab). Recebe os ajudantes de tools/preview.mjs.
// O preview não tem host nem DWM: a cena confere o que a interface PEDE (windowsWatch, windowThumbs, windowAction, taskbarKey) e responde com o que o host mandaria.
// Tamanho da janela do host em px de CSS: M 900 x 420.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, sleep, load, SETTINGS, DOCK_SETTINGS, DOCK_PLACEMENT, SESSIONS, pngIcon, baseApps } = ctx
  const VIEW = { w: 900, h: 420 }
  const setView = () => call('Emulation.setDeviceMetricsOverride', { width: VIEW.w, height: VIEW.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VIEW.w, height: VIEW.h, scale: 1.5 } })).data, 'base64'))
  const caps = (map) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const key = (k) => call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: { ArrowRight: 39, ArrowLeft: 37, ArrowDown: 40, ArrowUp: 38, Enter: 13, Delete: 46, PageDown: 34, PageUp: 33 }[k] || 0 }).then(() => call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k }))
  const typeText = (text) => call('Input.insertText', { text })

  const APPS = [['Visual Studio Code', 'vscode'], ['Claude', 'claude'], ['Explorador de Arquivos', 'explorer'], ['Android Studio', 'studio'], ['Calculadora', 'calc'], ['Opera GX', 'beamng']]
  const TITLES = ['dock-bar.tsx - note-setup - Visual Studio Code', 'Claude', 'Local Disk (C:)', 'Android Studio', 'Calculadora', 'Agenda - Opera GX', 'LOG.md - note-setup - Visual Studio Code', 'Relatório de vendas', 'Terminal', 'Câmera', 'NOTCH2.md - note-setup', 'Spotify']
  const items = (n) =>
    Array.from({ length: n }, (_, i) => {
      const [app, icon] = APPS[i % APPS.length]
      return { id: String(1000 + i), title: TITLES[i % TITLES.length], app, icon: 'app:' + icon, minimized: i === 3, screen: i === 5 ? 'Tela 2' : null }
    })
  const view = (n, extra = {}) => ({ type: 'windowsView', items: items(n), available: true, ...extra })

  async function openView(list) {
    await setView()
    await load({ settings: SETTINGS, sessions: [SESSIONS[1]] })
    await host(caps({ windowsView: true, dockThumbs: true }))
    for (const [, icon] of APPS) await host({ type: 'image', key: 'app:' + icon, data: pngIcon(icon) })
    await clearSent()
    await host({ type: 'shellOpen', part: 'windows' })
    await sleep(900)
    await host(list)
    await sleep(700) // a grade para de animar e as miniaturas são pedidas
  }
  const tiles = () => evaluate(`[...document.querySelectorAll('[data-window-tile]')].map((e) => ({ id: e.dataset.windowTile, selected: e.dataset.selected === 'true' || e.hasAttribute('data-selected') }))`)

  return {
    // 12 janelas: a primeira página tem 8 cartões (4×2), a seleção na primeira, o "1/2" e a etiqueta "Tela 2"
    async 'janelas-grade'() {
      try {
        await openView(view(12))
        await shotFull('janelas-grade')
        const t = await tiles()
        const watch = await sent('windowsWatch')
        const asked = (await sent('windowThumbs')).slice(-1)[0]
        console.log('janelas-grade', ok(t.length === 8 && t[0].selected && watch.length === 1 && watch[0].on === true), JSON.stringify({ cartoes: t.length, primeiraSelecionada: t[0] && t[0].selected, windowsWatch: watch.map((m) => m.on) }))
        // minimizada (índice 3) fica sem caixa de miniatura: só o ícone
        console.log('janelas-miniaturas', ok(asked && asked.items.length === 7 && !asked.items.some((it) => it.id === '1003')), JSON.stringify({ pedidas: asked ? asked.items.length : null, semAMinimizada: asked ? !asked.items.some((it) => it.id === '1003') : null }))
        const region = await evaluate(`(() => { const b = window.__sent.filter((m) => m.type === 'bounds').slice(-1)[0]; return b ? { x: b.x, y: b.y, w: b.w, h: b.h } : null })()`)
        const inside = region && asked && asked.items.every((it) => it.x >= region.x - 0.01 && it.y >= region.y - 0.01 && it.x + it.w <= region.x + region.w + 0.01 && it.y + it.h <= region.y + region.h + 0.01)
        console.log('janelas-miniaturas-na-regiao', ok(inside), JSON.stringify({ region }))
        await host({ type: 'windowThumbsShown', ids: asked.items.map((it) => it.id) })
        await sleep(300)
        await shotFull('janelas-miniatura-desenhada')
      } finally { await resetView() }
    },

    // Teclado: setas movem, PgDn troca de página (miniaturas saem antes), Enter traz à frente, Delete fecha
    async 'janelas-teclado'() {
      try {
        await openView(view(12))
        await evaluate(`document.querySelector('input[aria-label="Buscar janela"]').focus()`)
        await key('ArrowRight'); await key('ArrowDown')
        let t = await tiles()
        console.log('janelas-setas', ok(t[5] && t[5].selected), JSON.stringify(t.map((x) => x.selected ? 1 : 0)))
        await clearSent()
        await key('PageDown'); await sleep(200)
        const clears = await sent('windowThumbs')
        t = await tiles()
        console.log('janelas-pagina-2', ok(t.length === 4 && clears.length >= 1 && clears[0].items.length === 0), JSON.stringify({ cartoes: t.length, aoTrocar: clears.map((m) => m.items.length) }))
        await sleep(500)
        await shotFull('janelas-pagina-2')
        await clearSent()
        await key('Enter'); await sleep(300)
        const act = await sent('windowAction')
        console.log('janelas-enter', ok(act.length === 1 && act[0].action === 'focus' && act[0].id === '1011'), JSON.stringify(act)) // de 6ª posição + PgDn: a última da lista
      } finally { await resetView() }
    },

    async 'janelas-fechar'() {
      try {
        await openView(view(5))
        await evaluate(`document.querySelector('input[aria-label="Buscar janela"]').focus()`)
        await clearSent()
        await key('Delete'); await sleep(250)
        await key('Delete'); await sleep(250) // a mesma janela não recebe um segundo pedido
        const act = await sent('windowAction')
        console.log('janelas-delete', ok(act.length === 1 && act[0].action === 'close' && act[0].id === '1000'), JSON.stringify(act))
        await shotFull('janelas-fechando')
        // o host manda a lista sem a janela: a seleção fica na mesma posição
        await host(view(4, { items: items(5).slice(1) }))
        await sleep(400)
        const t = await tiles()
        console.log('janelas-depois-de-fechar', ok(t.length === 4 && t[0].selected), JSON.stringify(t))
      } finally { await resetView() }
    },

    // Busca: sem acento e por título ou app
    async 'janelas-busca'() {
      try {
        await openView(view(12))
        await evaluate(`document.querySelector('input[aria-label="Buscar janela"]').focus()`)
        await typeText('camera'); await sleep(500)
        let t = await tiles()
        console.log('janelas-busca-camera', ok(t.length === 1 && t[0].id === '1009'), JSON.stringify(t))
        await call('Input.insertText', { text: '' })
        await evaluate(`(() => { const i = document.querySelector('input[aria-label="Buscar janela"]'); i.select() })()`)
        await typeText('code'); await sleep(500)
        t = await tiles()
        console.log('janelas-busca-code', ok(t.length === 2), JSON.stringify(t))
        await shotFull('janelas-busca')
        await evaluate(`(() => { const i = document.querySelector('input[aria-label="Buscar janela"]'); i.select() })()`)
        await typeText('zzzz'); await sleep(400)
        const empty = await evaluate(`!!document.querySelector('[data-empty]')`)
        console.log('janelas-vazia', ok(empty))
        await shotFull('janelas-busca-vazia')
      } finally { await resetView() }
    },

    // Sem janelas
    async 'janelas-nenhuma'() {
      try {
        await openView({ type: 'windowsView', items: [], available: true })
        await shotFull('janelas-nenhuma')
        console.log('janelas-nenhuma', ok(await evaluate(`!!document.querySelector('[data-empty]')`)))
      } finally { await resetView() }
    },

    // Anti-cheat, jogo ou tela cheia: a tela explica; o dock não tem botão de Visão de tarefas
    async 'janelas-bloqueada'() {
      try {
        await openView({ type: 'windowsView', items: [], available: false, reason: 'anticheat' })
        await shotFull('janelas-bloqueada')
        const txt = await evaluate(`document.body.innerText.includes('Anti-cheat aberto')`)
        const fallbackSent = (await sent('taskbarKey')).length
        console.log('janelas-bloqueada-atalho', ok(txt && fallbackSent === 0), JSON.stringify({ texto: txt, taskbarKey: fallbackSent }))

        await setView()
        await load({ settings: DOCK_SETTINGS, placement: DOCK_PLACEMENT, sessions: [SESSIONS[1]] })
        await host(caps({ windowsView: true, taskbar: true, dock: true }))
        await host({ type: 'dock', apps: baseApps(), foreground: null })
        await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
        await sleep(700)
        await clearSent()
        const hasButton = await evaluate(`!!document.querySelector('button[aria-label="Visão de tarefas"]')`)
        console.log('janelas-dock-sem-botao', ok(!hasButton), JSON.stringify({ botao: hasButton }))
        // Win+Tab (shellOpen windows) abre a visão do notch; bloqueada, a tela só explica (nada de taskview do Windows)
        await host({ type: 'shellOpen', part: 'windows' }); await sleep(900)
        const watch = await sent('windowsWatch')
        console.log('janelas-atalho-abre-a-do-notch', ok(watch.some((m) => m.on === true) && (await sent('taskbarKey')).length === 0), JSON.stringify({ windowsWatch: watch.map((m) => m.on) }))
        await host({ type: 'windowsView', items: [], available: false, reason: 'anticheat' })
        await sleep(600)
        const task = await sent('taskbarKey')
        console.log('janelas-atalho-anticheat-so-explica', ok(task.length === 0 && (await evaluate(`document.body.innerText.includes('Anti-cheat aberto')`))), JSON.stringify(task))
      } finally { await resetView() }
    },
  }
}
