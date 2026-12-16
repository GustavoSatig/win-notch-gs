// Cena do preview: o dock não tem mais o botão ⊞, então não existe mais o botão direito nele (antes abria o menu de energia do notch).
// Confere que o botão sumiu, que o clique direito perto de onde ele ficava não abre o menu de energia nem manda Win+X, e que o dock cabe. PREVIEW_SLOT=63.
// Dock embaixo e no topo, M e G, temas Padrão e Floresta. Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, sleep, load, SETTINGS, SESSIONS, pngIcon, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const BASE_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const TOP_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'dock', edgeGap: 0, edge: 'top' }
  const IDLE = [SESSIONS[1]]
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: false, trayMenu: true }
  const ICONS = ['claude', 'vscode', 'calc', 'explorer']
  const side = (color, top) => ({ background: { color, top, moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } })
  const THEMES = { padrao: side('#191923', '#060609'), floresta: side('#132219', '#050A07') }

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotEdge = async (name, v, edge, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: edge === 'top' ? 0 : v.h - h, width: v.w, height: h, scale: 1.5 } })).data, 'base64'))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const away = (v, edge) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: edge === 'top' ? v.h - 5 : 5, button: 'none', buttons: 0 })
  const has = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)

  async function loadDock(v, edge, theme = 'padrao') {
    await setView(v)
    const st = { dockSameAsNotch: true, notch: THEMES[theme], dock: THEMES[theme] }
    const settings = { ...SETTINGS, style: st, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: edge === 'top' ? 'top' : 'bottom' } }
    await load({ settings, placement: edge === 'top' ? TOP_PLACEMENT : BASE_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', ...STATUS })
    for (const a of ICONS) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(800)
    await away(v, edge); await sleep(300)
  }

  async function run(sizeName, edge, theme) {
    const v = VIEWS[sizeName]
    const tag = `${sizeName.toLowerCase()}-${edge === 'top' ? 'topo' : 'base'}-${theme}`
    console.log(`== ${sizeName}, dock ${edge === 'top' ? 'no topo' : 'embaixo'}, tema ${theme}`)
    await loadDock(v, edge, theme)
    await clearSent()
    const buttons = await evaluate(`[...document.querySelectorAll('.notch button[data-dock-item]')].map((b) => b.getAttribute('aria-label'))`)
    console.log('  sem ⊞ nem Visão de tarefas:', ok(!buttons.includes('Apps: buscar e fixados') && !buttons.includes('Iniciar do Windows') && !buttons.includes('Visão de tarefas')), JSON.stringify(buttons.slice(0, 3)))
    // clique direito no primeiro app (o que fica logo depois do Neko): abre o menu do app, nunca o de energia
    const first = await center('.notch button[data-dock-item][aria-label]:not([aria-label="Abrir o painel"])')
    if (first) { await click(first[0], first[1], 'right'); await sleep(500) }
    console.log('  clique direito no dock: menu de energia aberto?', await has('[data-power-menu]'), '(esperado false) | taskbarKey:', (await evaluate(`window.__sent.filter((m) => m.type === 'taskbarKey').length`)), '(esperado 0)')
    await shotEdge(`energia-${tag}-1-dock`, v, edge, 360)
    await away(v, edge)
  }

  return {
    async 'energia-menu'() {
      try {
        for (const theme of ['padrao', 'floresta']) for (const edge of ['bottom', 'top']) for (const size of ['M', 'G']) await run(size, edge, theme)
      } finally { await resetView() }
    },
  }
}
