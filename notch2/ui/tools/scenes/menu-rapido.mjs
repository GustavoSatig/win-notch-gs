// Cena do preview: menu rápido (botão direito) enxuto, sem Controle, Ajustes nem Gerenciador. PREVIEW_SLOT=64.
// Notch e Dock; 1 e 2 telas; fora do centro (moved) ou não; tamanhos M (900 x 420) e G (782 x 365); Linux sem Modo Jogo.
// Confere: rótulos na ordem; cada botão dentro do cartão; sobra de no máximo 24 px de cada lado (a largura do menu bate com os itens);
// nenhum rótulo cortado; clique no vazio não abre o painel; novo botão direito e Esc fecham o menu.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, sleep, load, SETTINGS, SESSIONS, DOCK_SETTINGS, DOCK_PLACEMENT, pngIcon, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const IDLE = [SESSIONS[1]]
  const TWO_SCREENS = { type: 'screens', screens: [{ key: 'a', name: 'Tela principal', current: true, scale: 150 }, { key: 'b', name: 'Monitor externo', current: false, scale: 100 }], next: 'b' }
  const ONE_SCREEN = { type: 'screens', screens: [{ key: 'a', name: 'Tela principal', current: true, scale: 150 }], next: null }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotEdge = async (name, v, dock, h = 90) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: dock ? v.h - h : 0, width: v.w, height: h, scale: 1.5 } })).data, 'base64'))
  const menuState = () => evaluate(`(() => {
    const card = document.querySelector('[data-part="card"]') || document.querySelector('.notch'); if (!card || !card.querySelector('button[aria-label="Desligar e mais"]')) return null
    const c = card.getBoundingClientRect()
    const btns = [...card.querySelectorAll('button')]
    if (!btns.length) return null
    const rects = btns.map((b) => b.getBoundingClientRect())
    return {
      labels: btns.map((b) => b.getAttribute('aria-label')),
      inside: rects.every((r) => r.left >= c.left - 0.5 && r.right <= c.right + 0.5),
      left: Math.round(rects[0].left - c.left), right: Math.round(c.right - rects[rects.length - 1].right),
      clipped: btns.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.getAttribute('aria-label')),
      width: Math.round(c.width), win: innerWidth,
    }
  })()`)
  const gearShown = () => evaluate(`!!document.querySelector('header button[aria-label="Ajustes"]')`)

  // ordem esperada dos itens (Modo Jogo só com a capacidade; os do meio só quando existem)
  const expected = ({ game, screens, moved, docked }) => [
    ...(game ? ['Modo Jogo'] : []), 'Foco 25 min',
    ...(screens === 2 ? ['Outra tela'] : []),
    ...(moved ? ['Voltar pro centro'] : []),
    docked ? 'Virar notch' : 'Virar dock', 'Silêncio por 1 hora', 'Modo fino', 'Desligar e mais',
  ]

  async function open({ docked, size, screens, moved, game }) {
    const v = VIEWS[size]
    await setView(v)
    const caps = game ? {} : { gameMode: false }
    if (docked) await load({ settings: { ...DOCK_SETTINGS, layout: 'dock' }, placement: DOCK_PLACEMENT, sessions: IDLE })
    else await load({ settings: { ...SETTINGS, layout: 'notch' }, placement: { ...NOTCH_PLACEMENT, moved }, sessions: IDLE })
    await host({ type: 'capabilities', platform: game ? 'windows' : 'linux', shell: game ? 'wpf-webview2' : 'linux', hostVersion: 'preview', caps })
    if (docked) {
      await host({ type: 'dock', apps: baseApps(), foreground: null })
      await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
      for (const a of ['claude', 'vscode', 'calc', 'explorer']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    }
    await host(screens === 2 ? TWO_SCREENS : ONE_SCREEN)
    await sleep(500)
    const at = docked ? [v.w / 2, v.h - 26] : [v.w / 2, 15]
    await click(at[0], at[1], 'right'); await sleep(700)
    return { v, at }
  }

  async function check(name, o) {
    const { v, at } = await open(o)
    const s = await menuState()
    const want = expected(o)
    console.log(' ', name, JSON.stringify(s))
    console.log('    ordem dos itens:', ok(s && JSON.stringify(s.labels) === JSON.stringify(want)), JSON.stringify(want))
    console.log('    botões dentro do cartão:', ok(s && s.inside), '| sem Controle, Ajustes nem Gerenciador:', ok(s && !s.labels.some((l) => ['Controle', 'Ajustes', 'Gerenciador'].includes(l))))
    console.log('    sobra nas pontas (máx. 24 px):', ok(s && s.left <= 24 && s.right <= 24), s && `${s.left} / ${s.right}`, '| rótulos cortados:', ok(s && !s.clipped.length), s && s.clipped.join(','))
    console.log('    cartão cabe na janela:', ok(s && s.width <= s.win))
    await shotEdge('menu-rapido-' + name, v, o.docked)
    // clique no vazio do menu (na borda esquerda do cartão): não abre o painel e o menu continua
    const edge = await evaluate(`(() => { const r = (document.querySelector('[data-part="card"]') || document.querySelector('.notch')).getBoundingClientRect(); return [r.left + 3, r.top + r.height / 2] })()`)
    await click(edge[0], edge[1]); await sleep(500)
    console.log('    clique no vazio não abre o painel:', ok(!(await gearShown())), '| menu ainda aberto:', ok(Boolean(await menuState())))
    // novo botão direito fecha
    await click(at[0], at[1], 'right'); await sleep(600)
    console.log('    novo botão direito fecha:', ok(!(await menuState())))
    // Esc fecha
    await click(at[0], at[1], 'right'); await sleep(600)
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await sleep(600)
    console.log('    Esc fecha:', ok(!(await menuState())))
  }

  const run = (fn) => async () => { try { await fn() } finally { await resetView() } }
  return {
    'menu-rapido-notch': run(async () => {
      console.log('Menu rápido › Notch')
      for (const size of ['M', 'G']) for (const screens of [1, 2]) for (const moved of [false, true]) {
        await check(`notch-${size}-${screens}tela${screens > 1 ? 's' : ''}${moved ? '-fora-do-centro' : ''}`, { docked: false, size, screens, moved, game: true })
      }
    }),
    'menu-rapido-dock': run(async () => {
      console.log('Menu rápido › Dock')
      for (const size of ['M', 'G']) for (const screens of [1, 2]) {
        await check(`dock-${size}-${screens}tela${screens > 1 ? 's' : ''}`, { docked: true, size, screens, moved: false, game: true })
      }
    }),
    'menu-rapido-linux': run(async () => {
      console.log('Menu rápido › Linux (sem Modo Jogo)')
      await check('linux-notch-M', { docked: false, size: 'M', screens: 1, moved: false, game: false })
    }),
  }
}
