// Cenas do preview: Ajustes › Modo com a linha "Dock: Embaixo · No topo" (capacidade dockTop, dock.edge). Confere o que a interface manda
// ao host (notchConfigSave com dock.edge), que a linha some sem a capacidade e que a coluna do Dock não corta nada, em M e G e nos temas
// Padrão e Floresta. O preview não tem host: a cena devolve o notchConfig e o placement que o host mandaria depois do clique.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365. Recebe os ajudantes de tools/preview.mjs.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, sleep, load, SETTINGS, SESSIONS, pngIcon } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const caps = (map) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')

  const FOREST = { background: { color: '#132219', top: '#050A07', moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } }
  const forestStyle = { dockSameAsNotch: true, notch: FOREST, dock: FOREST, limitOnEdge: true }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true }
  const dockSettings = (over = {}, dockOver = {}) => ({
    ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, ...dockOver }, ...over,
  })
  const BASE_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const TOP_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'dock', edgeGap: 0, edge: 'top' }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const IDLE = [SESSIONS[1]]

  // Abre Ajustes › Modo pelo botão direito no notch (na base da janela com o dock embaixo, no topo com ele em cima)
  async function openModo(v, settings, placement, capsMap = {}) {
    await setView(v)
    await load({ settings, sessions: IDLE, placement })
    await host(caps(capsMap)); await sleep(200)
    const y = placement.layout === 'notch' || placement.edge === 'top' ? 20 : v.h - 20
    await click(v.w / 2, y, 'right'); await sleep(500)
    await clickText('Ajustes'); await sleep(500)
    await clickText('Modo'); await sleep(300)
    for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
  }
  const edgeRow = () =>
    evaluate(`(() => {
      const row = document.querySelector('[data-setting="mode.dockEdge"]'); if (!row) return null;
      const btns = [...row.querySelectorAll('button')];
      return { buttons: btns.map((b) => b.textContent.trim()), pressed: btns.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent.trim()) };
    })()`)
  // Miniaturas dos quadros Dock: faixa reservada no topo ou na base do desenho
  const sketchEdges = () =>
    evaluate(`[...document.querySelectorAll('[data-setting="mode.layout"] button')].filter((b) => b.querySelector('[data-reserved="true"]')).map((b) => b.textContent.trim() + ':' + (b.querySelector('[data-reserved="true"]').className.includes('top-0') ? 'topo' : 'base'))`)
  const lastSave = async () => (await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').slice(-1)`))[0] ?? null
  // Nada passa da borda do cartão: a coluna do Dock não rola nem corta texto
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
        if (sb.top < card.top - 1 || sb.left < card.left - 1) out.push('coluna fora do cartão por cima ou pela esquerda');
      }
      return [...new Set(out)].slice(0, 10);
    })()`)
    console.log('  cortes (' + name + '):', r.length ? '\n    ' + r.join('\n    ') : 'nenhum')
  }

  async function runSize(sizeName, themed) {
    const v = VIEWS[sizeName]
    const tag = (themed ? 'floresta-' : 'padrao-') + sizeName.toLowerCase()
    const over = themed ? { style: forestStyle } : {}
    console.log('== tamanho ' + sizeName + (themed ? ' (tema Floresta)' : ' (tema Padrão)'))

    // Dock embaixo: a linha existe, "Embaixo" marcado, faixa reservada na base dos quadros
    const base = dockSettings(over)
    await openModo(v, base, BASE_PLACEMENT)
    const row = await edgeRow()
    console.log('  linha:', JSON.stringify(row), ok(row && row.buttons.join('|') === 'Embaixo|No topo' && row.pressed.join() === 'Embaixo'))
    console.log('  faixa nos quadros (base):', JSON.stringify(await sketchEdges()))
    await shotFull('modo-topo-' + tag + '-1-embaixo', v); await settingsClip(tag + ' embaixo')

    // Clique em "No topo": manda dock.edge top e não mexe no resto
    await evaluate('window.__sent.length = 0')
    await clickText('No topo'); await sleep(300)
    const save = await lastSave()
    const keepOk = save && save.dock?.edge === 'top' && save.layout === 'dock' && save.dock.reserve === true && save.dock.openApps === true && JSON.stringify(save.hideTaskbar) === JSON.stringify(base.hideTaskbar)
    console.log('  salvou:', JSON.stringify(save && { layout: save.layout, dock: save.dock, hideTaskbar: save.hideTaskbar }), ok(keepOk))

    // O host grava, devolve o notchConfig e move o dock: placement com edge top
    await host({ type: 'notchConfig', ...base, dock: { ...base.dock, edge: 'top' } })
    await host({ type: 'placement', ...TOP_PLACEMENT }); await sleep(900)
    const rowTop = await edgeRow()
    console.log('  depois do host:', JSON.stringify(rowTop), ok(rowTop && rowTop.pressed.join() === 'No topo'))
    console.log('  faixa nos quadros (topo):', JSON.stringify(await sketchEdges()))
    await shotFull('modo-topo-' + tag + '-2-no-topo', v); await settingsClip(tag + ' no topo')

    // Volta para "Embaixo"
    await evaluate('window.__sent.length = 0')
    await clickText('Embaixo'); await sleep(300)
    const back = await lastSave()
    console.log('  voltou:', JSON.stringify(back?.dock?.edge), ok(back?.dock?.edge === 'bottom'))
  }

  return {
    // Linha nova em M e G, tema Padrão e Floresta
    async 'ajustes-modo-topo'() {
      try {
        for (const themed of [false, true]) for (const size of ['M', 'G']) await runSize(size, themed)

        // Sem a capacidade dockTop (Linux ou host antigo com ela falsa): a linha some e o resto fica igual
        const v = VIEWS.M
        await openModo(v, dockSettings(), BASE_PLACEMENT, { dockTop: false })
        console.log('== sem dockTop\n  linha some:', ok((await edgeRow()) === null))
        console.log('  faixa nos quadros (sem dockTop, sempre base):', JSON.stringify(await sketchEdges()))
        await shotFull('modo-topo-sem-capacidade', v); await settingsClip('sem dockTop')

        // Host que manda dock.edge top sem a capacidade: o desenho continua na base (a linha é quem decide)
        await openModo(v, dockSettings({}, { edge: 'top' }), BASE_PLACEMENT, { dockTop: false })
        console.log('  edge top sem capacidade: faixa nos quadros', JSON.stringify(await sketchEdges()))

        // Notch: a linha não aparece (a coluna do quadro Notch · Neko não comporta) e a dica da direita manda escolher um Dock
        await openModo(v, { ...dockSettings(), layout: 'notch' }, NOTCH_PLACEMENT)
        const hint = await evaluate(`document.body.innerText.includes('No topo') && document.body.innerText.includes('Quer apps, bandeja e hora sempre no topo?')`)
        const rowNotch = await edgeRow()
        console.log('== Modo Notch\n  dica do topo:', ok(hint), '| linha ausente:', ok(rowNotch === null))
        await shotFull('modo-topo-notch-dica', v)
      } finally { await resetView() }
    },

    // A busca acha a linha nova
    async 'busca-topo'() {
      const v = VIEWS.M
      await openModo(v, dockSettings(), BASE_PLACEMENT)
      const input = await evaluate(`(() => { const i = document.querySelector('input[aria-label="Buscar nos ajustes"]'); const b = i.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
      await click(input[0], input[1]); await sleep(150)
      await call('Input.insertText', { text: 'topo' }); await sleep(300)
      const results = await evaluate(`[...document.querySelectorAll('section.card button')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim()).slice(0, 6)`)
      console.log('  resultados para "topo":', JSON.stringify(results), ok(results.some((r) => r.includes('Dock: embaixo ou no topo'))))
      await shotFull('modo-topo-busca', v)
      await resetView()
    },
  }
}
