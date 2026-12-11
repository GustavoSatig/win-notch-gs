// Cena do preview: menu do botão direito no ⊞ do dock (Energia › Menu do ⊞). PREVIEW_SLOT=63.
// O preview não tem host: a cena confere o que a interface manda (launch) e que nunca sai um alvo de energia sem o segundo clique.
// Menu aberto, "Reiniciar? Clique de novo" (armado), cancelar (Esc, sair do item, prazo), dock embaixo e no topo, M e G, temas Padrão e Floresta.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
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
  const launches = () => evaluate(`window.__sent.filter((m) => m.type === 'launch').map((m) => m.target)`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const away = (v, edge) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: edge === 'top' ? v.h - 5 : 5, button: 'none', buttons: 0 })
  const labels = () => evaluate(`[...document.querySelectorAll('[data-power-item]')].map((e) => e.textContent.trim())`)
  const menuOpen = () => evaluate(`!!document.querySelector('[data-power-menu]')`)
  const itemAt = (id) => center(`[data-power-item="${id}"]`)
  const key = (k, code) => call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: k === 'Escape' ? 27 : 0 })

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
  const openMenu = async () => {
    const at = await center('button[aria-label="Apps: buscar e fixados"], button[aria-label="Iniciar do Windows"]')
    if (!at) { console.log('  botão ⊞ não achado'); return false }
    await click(at[0], at[1], 'right'); await sleep(600)
    return true
  }
  const fit = async (name) => {
    const r = await evaluate(`(() => {
      const n = document.querySelector('[data-part="card"]') || document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
      const m = document.querySelector('[data-power-menu]');
      if (!m) return { h: Math.round(nb.height), out: ['menu não está na tela'] };
      const mr = m.getBoundingClientRect();
      if (mr.bottom > nb.bottom + 0.5 || mr.top < nb.top - 0.5 || mr.right > nb.right + 0.5 || mr.left < nb.left - 0.5) out.push('menu passa do notch');
      for (const e of m.querySelectorAll('*')) { if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim()); const er = e.getBoundingClientRect(); if (er.right > mr.right + 0.5 || er.bottom > mr.bottom + 0.5) out.push('passa do menu: ' + e.textContent.trim()) }
      return { h: Math.round(nb.height), out: [...new Set(out)].slice(0, 8) };
    })()`)
    console.log('  ' + name + ':', 'altura', r.h, r.out.length ? 'PROBLEMA ' + r.out.join('; ') : 'ok')
  }

  async function run(sizeName, edge, theme) {
    const v = VIEWS[sizeName]
    const tag = `${sizeName.toLowerCase()}-${edge === 'top' ? 'topo' : 'base'}-${theme}`
    console.log(`== ${sizeName}, dock ${edge === 'top' ? 'no topo' : 'embaixo'}, tema ${theme}`)
    await loadDock(v, edge, theme)
    await clearSent()
    const opened = await openMenu()
    const win = await evaluate(`window.__sent.filter((m) => m.type === 'taskbarKey').length`)
    console.log('  botão direito no ⊞ abre o menu:', ok(opened && (await menuOpen())), '| sem Win+X (taskbarKey):', ok(win === 0))
    const ls = await labels()
    const want = ['Bloquear', 'Suspender', 'Reiniciar', 'Desligar', 'Sair', 'Gerenciador de Tarefas', 'Gerenciador de Dispositivos', 'Terminal', 'Configurações']
    console.log('  itens:', ok(JSON.stringify(ls) === JSON.stringify(want)), ls.length === want.length ? '' : JSON.stringify(ls))
    await fit('menu aberto')
    await shotEdge(`energia-${tag}-1-menu`, v, edge, 360)

    // 1º clique em Reiniciar: arma, não manda nada
    await clearSent()
    const r = await itemAt('restart'); await click(r[0], r[1]); await sleep(300)
    const armed = (await labels()).includes('Reiniciar? Clique de novo')
    console.log('  1º clique: armou:', ok(armed), '| nada enviado:', ok((await launches()).length === 0))
    await fit('Reiniciar armado')
    await shotEdge(`energia-${tag}-2-armado`, v, edge, 360)

    // sair do item cancela
    const o = await itemAt('shutdown'); await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: o[0], y: o[1], button: 'none', buttons: 0 }); await sleep(250)
    console.log('  passar para outro item cancela:', ok(!(await labels()).includes('Reiniciar? Clique de novo')))

    // Esc: primeiro desarma, depois fecha o menu
    const r2 = await itemAt('restart'); await click(r2[0], r2[1]); await sleep(250)
    await key('Escape', 'Escape'); await sleep(300)
    console.log('  Esc desarma e o menu continua:', ok(!(await labels()).some((l) => l.includes('Clique de novo')) && (await menuOpen())), '| nada enviado:', ok((await launches()).length === 0))
    await key('Escape', 'Escape'); await sleep(400)
    console.log('  Esc de novo fecha o menu:', ok(!(await menuOpen())))

    // armado e esperar o prazo (4 s): volta ao normal
    await openMenu()
    const r3 = await itemAt('shutdown'); await click(r3[0], r3[1]); await sleep(4400)
    console.log('  prazo de 4 s: desarmou:', ok(!(await labels()).some((l) => l.includes('Clique de novo'))), '| nada enviado:', ok((await launches()).length === 0))

    // 2º clique em seguida executa (só aqui, em runner de mentira: o preview não tem host)
    await click(r3[0], r3[1]); await sleep(200); await click(r3[0], r3[1]); await sleep(400)
    const sent = await launches()
    console.log('  2º clique executa:', JSON.stringify(sent), ok(sent.length === 1 && sent[0] === 'shutdown'), '| menu fechou:', ok(!(await menuOpen())))

    // atalhos: um clique só
    await clearSent(); await openMenu()
    const t = await itemAt('terminal'); await click(t[0], t[1]); await sleep(400)
    console.log('  Terminal (1 clique):', JSON.stringify(await launches()), ok(JSON.stringify(await launches()) === '["terminal"]'))
    await away(v, edge)
  }

  async function runLinux() {
    const v = VIEWS.M
    console.log('== Linux: sem Gerenciador de Dispositivos')
    await loadDock(v, 'bottom')
    await host({ type: 'capabilities', platform: 'linux', shell: 'electron', hostVersion: 'preview', caps: {} }); await sleep(300)
    await openMenu()
    const ls = await labels()
    console.log('  itens:', ok(ls.length === 8 && !ls.includes('Gerenciador de Dispositivos')), JSON.stringify(ls))
    await fit('menu no Linux')
    await shotEdge('energia-linux', v, 'bottom', 360)
  }

  return {
    async 'energia-menu'() {
      try {
        for (const theme of ['padrao', 'floresta']) for (const edge of ['bottom', 'top']) for (const size of ['M', 'G']) await run(size, edge, theme)
        await runLinux()
      } finally { await resetView() }
    },
  }
}
