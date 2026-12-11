// Cenas do preview: reordenar os fixados do dock arrastando o ícone (T4) e a opção "Abertos primeiro" (dock.openFirst).
// Arrastar o Calculator para antes do Claude manda dockPinMove; clique curto (ou com tremida abaixo do limiar) continua dockClick;
// soltar no lugar, Esc no meio do arrasto e app aberto não fixado não mandam nada; com openFirst desligado a ordem dos fixados fica
// como o host mandou. M e G, tema Padrão e Floresta, dock embaixo e no topo. O preview não tem host: a cena confere o que a interface manda
// e responde com a lista que o host mandaria. Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, sleep, load, SETTINGS, SESSIONS, DOCK_SETTINGS, pngIcon, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const FOREST = { background: { color: '#132219', top: '#050A07', moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } }
  const forestStyle = { dockSameAsNotch: true, notch: FOREST, dock: FOREST, limitOnEdge: true }
  const BASE_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const TOP_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'dock', edgeGap: 0, edge: 'top' }
  const IDLE = [SESSIONS[1]]
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true }

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotEdge = async (name, v, edge, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: edge === 'top' ? 0 : v.h - h, width: v.w, height: h, scale: 1.5 } })).data, 'base64'))
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const caps = (map) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const away = (v, edge) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: edge === 'top' ? v.h - 5 : 5, button: 'none', buttons: 0 })
  const slot = (name) => `.notch button[aria-label^="${name}"]`
  // Ordem dos apps na faixa, pelo nome (a dica "Nome · 2 janelas" perde o final)
  const order = () => evaluate(`[...document.querySelectorAll('.notch div.overflow-x-auto button[data-dock-item]')].map((b) => b.getAttribute('aria-label').split(' · ')[0])`)
  const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b)

  // Mouse com o botão apertado durante o arrasto (o ajudante do preview não manda "buttons" nos movimentos)
  const mv = (type, x, y, buttons = 0) => call('Input.dispatchMouseEvent', { type, x, y, button: buttons || type === 'mouseReleased' ? 'left' : 'none', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 })
  async function press(from) { await mv('mouseMoved', from[0], from[1]); await sleep(60); await mv('mousePressed', from[0], from[1], 1) }
  async function moveTo(from, to, steps = 8) {
    for (let i = 1; i <= steps; i++) { await mv('mouseMoved', from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps, 1); await sleep(25) }
  }
  const release = async (at) => { await mv('mouseReleased', at[0], at[1], 0); await sleep(250) }

  // Lista que o host mandaria depois de gravar: fixados na ordem nova, depois os abertos não fixados
  const reorder = (apps, keys) => [...keys.map((k) => apps.find((a) => a.key === k)), ...apps.filter((a) => !a.pinned)]
  const pinnedKeys = (apps) => apps.filter((a) => a.pinned).map((a) => a.key)

  async function loadDock(v, edge, { themed = false, dockOver = {}, apps = baseApps() } = {}) {
    await setView(v)
    const settings = { ...DOCK_SETTINGS, dock: { ...DOCK, ...dockOver }, ...(themed ? { style: forestStyle } : {}) }
    await load({ settings, placement: edge === 'top' ? TOP_PLACEMENT : BASE_PLACEMENT, sessions: IDLE })
    await host({ type: 'dock', apps, foreground: null })
    await host({ type: 'dockStatus', ...STATUS })
    for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio', 'beamng']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(900)
    await away(v, edge); await sleep(300)
  }

  // Dock inteiro dentro da janela, nada cortado
  async function fit(name, v) {
    const r = await evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
      if (nb.width > 820) out.push('largura > 820');
      if (nb.left < 0 || nb.right > innerWidth + 0.5) out.push('dock sai da janela');
      for (const e of n.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (r.bottom > nb.bottom + 0.5 || r.top < nb.top - 0.5) out.push('vertical: ' + (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30));
      }
      return { w: Math.round(nb.width), out: [...new Set(out)].slice(0, 8) };
    })()`)
    console.log('  ' + name + ':', 'largura', r.w, r.out.length ? 'PROBLEMA ' + r.out.join('; ') : 'ok')
  }

  async function runSize(sizeName, themed, edge) {
    const v = VIEWS[sizeName]
    const tag = (themed ? 'floresta-' : 'padrao-') + sizeName.toLowerCase() + '-' + (edge === 'top' ? 'topo' : 'base')
    console.log('== tamanho ' + sizeName + (themed ? ' (Floresta)' : ' (Padrão)') + ', dock ' + (edge === 'top' ? 'no topo' : 'embaixo'))
    const apps = baseApps()
    await loadDock(v, edge, { themed, apps })
    const start = await order()
    console.log('  ordem inicial (abertos primeiro):', JSON.stringify(start), ok(sameList(start, ['Claude', 'Visual Studio Code', 'File Explorer', 'Android Studio', 'Navegador', 'Calculator'])))
    await fit('dock', v)
    await shotEdge('arrastar-' + tag + '-1-antes', v, edge, 110)

    // 1) O Calculator (fechado, último na faixa) arrastado para antes do Claude: o ícone segue o mouse e as outras vagas abrem espaço.
    //    Com "Abertos primeiro" ligado a ordem fica gravada, mas a faixa agrupa abertos antes de fechados e ele volta ao lugar
    const calc = await center(slot('Calculator')); const claude = await center(slot('Claude'))
    await clearSent(); await press(calc); await moveTo(calc, [claude[0] - 4, claude[1]]); await sleep(120)
    const mid = await evaluate(`(() => { const b = document.querySelector(${JSON.stringify(slot('Calculator'))}); const r = b.getBoundingClientRect(); return { dragging: b.dataset.dragging === 'true', x: Math.round(r.x + r.width / 2), z: getComputedStyle(b).zIndex } })()`)
    console.log('  durante o arrasto:', JSON.stringify(mid), 'mouse', Math.round(claude[0] - 4), ok(mid.dragging && mid.z === '10' && Math.abs(mid.x - (claude[0] - 4)) <= 1))
    await shotEdge('arrastar-' + tag + '-2-arrastando', v, edge, 110)
    await release([claude[0] - 4, claude[1]])
    const moves = await sent('dockPinMove')
    console.log('  dockPinMove:', JSON.stringify(moves), ok(moves.length === 1 && moves[0].key === 'aumid:calc' && moves[0].before === 'aumid:claude'), '| dockClick:', (await sent('dockClick')).length, ok((await sent('dockClick')).length === 0))
    console.log('  faixa agrupada (abertos primeiro): o Calculator volta ao fim:', ok(sameList(await order(), start)))
    let cur = reorder(apps, ['aumid:calc', ...pinnedKeys(apps).filter((k) => k !== 'aumid:calc')])
    await host({ type: 'dock', apps: cur, foreground: null }); await sleep(300)
    console.log('  depois da resposta do host (ordem gravada, faixa igual):', ok(sameList(await order(), start)))

    // 2) Um fixado aberto (File Explorer) arrastado para antes do Visual Studio Code: a ordem muda na hora, antes do host responder
    const exp = await center(slot('File Explorer')); const vsc = await center(slot('Visual Studio Code'))
    await clearSent(); await press(exp); await moveTo(exp, [vsc[0] - 4, vsc[1]]); await sleep(120); await shotEdge('arrastar-' + tag + '-3-arrastando-aberto', v, edge, 110); await release([vsc[0] - 4, vsc[1]])
    const moves2 = await sent('dockPinMove')
    console.log('  dockPinMove:', JSON.stringify(moves2), ok(moves2.length === 1 && moves2[0].key === 'aumid:explorer' && moves2[0].before === 'aumid:vscode'))
    const after = await order()
    console.log('  ordem logo depois de soltar (antes do host responder):', JSON.stringify(after), ok(sameList(after, ['Claude', 'File Explorer', 'Visual Studio Code', 'Android Studio', 'Navegador', 'Calculator'])))
    await shotEdge('arrastar-' + tag + '-4-solto', v, edge, 110)
    cur = reorder(apps, ['aumid:calc', 'aumid:claude', 'aumid:explorer', 'aumid:vscode', 'aumid:studio'])
    await host({ type: 'dock', apps: cur, foreground: null }); await sleep(300)
    const confirmed = await order()
    console.log('  depois da resposta do host:', JSON.stringify(confirmed), ok(sameList(confirmed, after)))
    await sleep(1700) // passa do PIN_MOVE_GUARD_MS: nada volta atrás
    console.log('  1,7 s depois:', ok(sameList(await order(), confirmed)))
    // Host que recusa (não responde): a ordem volta à do host depois do tempo de guarda
    const calc3 = await center(slot('Android Studio')); const exp3 = await center(slot('Claude'))
    await clearSent(); await press(calc3); await moveTo(calc3, [exp3[0] - 4, exp3[1]]); await release([exp3[0] - 4, exp3[1]])
    const instant = await order()
    await sleep(1700)
    console.log('  host que não responde: ordem na hora', JSON.stringify(instant), '→ depois de 1,7 s', JSON.stringify(await order()), ok(instant[0] === 'Android Studio' && sameList(await order(), confirmed)))

    // Clique curto continua clique; tremida de 4 px (abaixo do limiar de 6) também
    const vs = await center(slot('Visual Studio Code'))
    await clearSent(); await click(vs[0], vs[1]); await sleep(300)
    console.log('  clique curto:', JSON.stringify(await sent('dockClick')), '| dockPinMove:', (await sent('dockPinMove')).length, ok((await sent('dockClick')).length === 1 && (await sent('dockPinMove')).length === 0))
    await clearSent(); await press(vs); await moveTo(vs, [vs[0] + 4, vs[1]], 2); await release([vs[0] + 4, vs[1]])
    console.log('  clique com tremida de 4 px:', ok((await sent('dockClick')).length === 1 && (await sent('dockPinMove')).length === 0), '(dockClick', (await sent('dockClick')).length + ')')

    // Soltar no lugar depois de arrastar: não é clique nem movimento
    await clearSent(); await press(vs); await moveTo(vs, [vs[0] + 12, vs[1]], 3); await release([vs[0] + 12, vs[1]])
    console.log('  arrastou e soltou no lugar:', ok((await sent('dockClick')).length === 0 && (await sent('dockPinMove')).length === 0), '(dockClick', (await sent('dockClick')).length + ', dockPinMove', (await sent('dockPinMove')).length + ')')

    // Esc no meio do arrasto cancela: o ícone volta e soltar depois não faz nada
    const exp2 = await center(slot('Visual Studio Code')); const cl2 = await center(slot('Calculator'))
    await clearSent(); await press(exp2); await moveTo(exp2, [cl2[0], cl2[1]], 5)
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await sleep(200)
    const back = await order()
    await release([cl2[0], cl2[1]])
    console.log('  Esc no arrasto:', ok(sameList(back, confirmed) && (await sent('dockPinMove')).length === 0 && (await sent('dockClick')).length === 0), '| ordem:', JSON.stringify(back))

    // App aberto que não está fixado não arrasta (o clique fica normal)
    const nav = await center(slot('Navegador'))
    await clearSent(); await press(nav); await moveTo(nav, [claude[0], nav[1]], 6); await release([claude[0], nav[1]])
    console.log('  Navegador (não fixado) arrastado:', ok((await sent('dockPinMove')).length === 0 && sameList(await order(), confirmed)), '| dockPinMove:', (await sent('dockPinMove')).length)

    // Botão direito num fixado continua abrindo o menu do app (não vira arrasto)
    const vs2 = await center(slot('Visual Studio Code'))
    await clearSent(); await click(vs2[0], vs2[1], 'right'); await sleep(600)
    console.log('  botão direito abre o menu do app:', ok((await evaluate(`!!document.querySelector('button[title="Fechar esta janela"]')`)) && (await sent('dockPinMove')).length === 0))
    await shotEdge('arrastar-' + tag + '-6-menu', v, edge, 280)
  }

  // Ajustes › Dock: a linha "Abertos primeiro" cabe na coluna do Dock (M e G, Padrão e Floresta, dock embaixo e no topo) e liga/desliga
  async function openModo(v, settings, placement) {
    await setView(v)
    await load({ settings, sessions: IDLE, placement })
    await host(caps({})); await sleep(200)
    const y = placement.edge === 'top' ? 20 : v.h - 20
    await click(v.w / 2, y, 'right'); await sleep(500)
    await clickText('Ajustes'); await sleep(500)
    await clickText('Dock', '[class*="grid-cols-[120px"] > nav > button'); await sleep(300)
  }
  const lastSave = async () => (await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').slice(-1)`))[0] ?? null
  const settingsClip = async (name) => {
    const r = await evaluate(`(() => {
      const card = document.querySelector('[data-part="card"]').getBoundingClientRect(); const out = [];
      for (const sec of document.querySelectorAll('[data-part="card"] section.card')) {
        const sb = sec.getBoundingClientRect();
        if (sec.scrollHeight > sec.clientHeight + 1) out.push('coluna rola: ' + sec.scrollHeight + ' > ' + sec.clientHeight);
        for (const e of sec.querySelectorAll('*')) {
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          if (r.bottom > sb.bottom - 2) out.push('passa da coluna (' + Math.round(r.bottom - sb.bottom) + ' px): ' + (e.textContent || e.tagName).trim().slice(0, 30));
          if (r.right > sb.right + 0.5) out.push('passa da direita: ' + (e.textContent || e.tagName).trim().slice(0, 30));
          if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 40));
        }
        if (sb.bottom > card.bottom - 6) out.push('coluna passa do cartão: ' + Math.round(sb.bottom - card.bottom));
      }
      return [...new Set(out)].slice(0, 10);
    })()`)
    console.log('  cortes (' + name + '):', r.length ? '\n    ' + r.join('\n    ') : 'nenhum')
  }
  async function runSettings(sizeName, themed, edge) {
    const v = VIEWS[sizeName]
    const tag = (themed ? 'floresta-' : 'padrao-') + sizeName.toLowerCase() + '-' + (edge === 'top' ? 'topo' : 'base')
    console.log('== Ajustes › Dock, tamanho ' + sizeName + (themed ? ' (Floresta)' : ' (Padrão)') + ', dock ' + (edge === 'top' ? 'no topo' : 'embaixo'))
    const settings = { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: edge === 'top' ? 'top' : 'bottom' }, ...(themed ? { style: forestStyle } : {}) }
    await openModo(v, settings, edge === 'top' ? TOP_PLACEMENT : BASE_PLACEMENT)
    const row = await evaluate(`(() => { const r = document.querySelector('[data-setting="dock.openFirst"]'); if (!r) return null; const sw = r.querySelector('[role="switch"], button[aria-pressed]'); return { text: r.textContent.trim().slice(0, 40), on: sw ? (sw.getAttribute('aria-checked') ?? sw.getAttribute('aria-pressed')) : null } })()`)
    console.log('  linha:', JSON.stringify(row), ok(row && row.text.startsWith('Abertos primeiro')))
    await settingsClip('Modo ' + tag)
    await shotFull('arrastar-' + tag + '-5-ajustes', v)
    await clearSent()
    await clickText('Abertos primeiro'); await sleep(300)
    const save = await lastSave()
    console.log('  desligou:', JSON.stringify(save?.dock?.openFirst), ok(save?.dock?.openFirst === false), '| outras chaves do dock intactas:', ok(save?.dock?.openApps === true && save?.dock?.thumbnails === true && save?.dock?.edge === (edge === 'top' ? 'top' : 'bottom')))
  }

  return {
    // Arrastar fixados: M e G, Padrão e Floresta, dock embaixo e no topo
    async 'dock-arrastar'() {
      try {
        for (const edge of ['bottom', 'top']) for (const themed of [false, true]) for (const size of ['M', 'G']) await runSize(size, themed, edge)
      } finally { await resetView() }
    },

    // "Abertos primeiro" desligado: os fixados ficam parados na ordem do host (abertos e fechados misturados) e arrastar continua valendo
    async 'dock-arrastar-parado'() {
      try {
        for (const edge of ['bottom', 'top']) {
          const v = VIEWS.M
          console.log('== openFirst desligado, dock ' + (edge === 'top' ? 'no topo' : 'embaixo'))
          const apps = baseApps()
          await loadDock(v, edge, { dockOver: { openFirst: false }, apps })
          const start = await order()
          console.log('  ordem = a do host:', JSON.stringify(start), ok(sameList(start, ['Claude', 'Visual Studio Code', 'Calculator', 'File Explorer', 'Android Studio', 'Navegador'])))
          await shotEdge('arrastar-parado-' + edge + '-1', v, edge, 110)
          // Calculator para a direita, passando o Explorer: antes do Android Studio
          const calc = await center(slot('Calculator'))
          await clearSent(); await press(calc); await moveTo(calc, [calc[0] + 33, calc[1]], 4); await release([calc[0] + 33, calc[1]])
          const moves = await sent('dockPinMove')
          console.log('  dockPinMove:', JSON.stringify(moves), ok(moves.length === 1 && moves[0].key === 'aumid:calc' && moves[0].before === 'aumid:studio'))
          const after = await order()
          console.log('  ordem depois:', JSON.stringify(after), ok(sameList(after, ['Claude', 'Visual Studio Code', 'File Explorer', 'Calculator', 'Android Studio', 'Navegador'])))
          await shotEdge('arrastar-parado-' + edge + '-2', v, edge, 110)
          // O host confirma com a ordem nova e a faixa não muda
          await host({ type: 'dock', apps: reorder(apps, ['aumid:claude', 'aumid:vscode', 'aumid:explorer', 'aumid:calc', 'aumid:studio']), foreground: null }); await sleep(300)
          console.log('  depois da resposta do host:', ok(sameList(await order(), after)))
          // Janela abre ou fecha: nada se reordena por isso (o host manda a mesma ordem com outras janelas)
          const calcOpen = reorder(apps, ['aumid:claude', 'aumid:vscode', 'aumid:explorer', 'aumid:calc', 'aumid:studio']).map((a) => (a.key === 'aumid:calc' ? { ...a, windows: [{ id: 'w9', title: 'Calculator', minimized: false, flashing: false }] } : a))
          await host({ type: 'dock', apps: calcOpen, foreground: 'aumid:calc' }); await sleep(300)
          console.log('  Calculator aberto: continua no lugar:', ok(sameList(await order(), after)))
        }
      } finally { await resetView() }
    },

    // Ajustes › Dock: a linha nova cabe em M e G, Padrão e Floresta, dock embaixo e no topo
    async 'dock-arrastar-ajustes'() {
      try {
        for (const edge of ['bottom', 'top']) for (const themed of [false, true]) for (const size of ['M', 'G']) await runSettings(size, themed, edge)
      } finally { await resetView() }
    },
  }
}
