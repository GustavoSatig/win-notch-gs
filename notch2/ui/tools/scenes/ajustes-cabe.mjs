// Ajustes cabem no painel: em M e G, toda página tem o menu lateral fino que cabe inteiro (sem rolar) e nada passa do fundo do painel nem do cartão dele sem
// rolagem própria: o que não cabe no cartão rola dentro do cartão (`notch-scroll`). Passa por todas as páginas da coluna, no Notch e no Dock.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365. Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, openAjustes, sleep, load, SETTINGS, SESSIONS } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NAV_BTN = '[class*="grid-cols-[120px"] > nav > button'
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6 }
  const DOCK_ALL = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: false, openFirst: true, tray: true, trayMenu: true, edge: 'bottom' }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const capsMsg = (map = {}) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

  async function openAt(v, docked) {
    const settings = docked
      ? { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: DOCK_ALL }
      : { ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: DOCK_ALL }
    await setView(v)
    await load({ settings, sessions: [SESSIONS[1]], placement: docked ? DOCK_PLACEMENT : NOTCH_PLACEMENT })
    await host(capsMsg({})); await sleep(200)
    await openAjustes(); await sleep(600)
  }

  // Confere a página aberta: menu que cabe, nada além do fundo/lados do painel e do cartão fora de uma área que rola
  const fitCheck = (docked) =>
    evaluate(`(() => {
      const n = document.querySelector('${docked ? '[data-part="card"]' : '.notch'}'); const nb = n.getBoundingClientRect(); const out = [];
      const grid = n.querySelector('[class*="grid-cols-[120px"]'); const nav = grid.querySelector('nav'); const pane = grid.children[1];
      const limit = nb.bottom - 14;
      const last = nav.lastElementChild.getBoundingClientRect(); const first = nav.querySelector('button');
      if (last.bottom > limit) out.push('menu passa do fundo (' + Math.round(last.bottom - limit) + 'px)');
      if (nav.scrollHeight > nav.clientHeight + 1) out.push('menu rola (' + nav.scrollHeight + ' > ' + nav.clientHeight + ')');
      const scrollerOf = (e) => { for (let a = e.parentElement; a && a !== n; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if (o === 'auto' || o === 'scroll') return a } return null };
      const label = (e) => (e.textContent || e.tagName).trim().slice(0, 28);
      for (const e of pane.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-glow')) continue;
        if (scrollerOf(e)) continue;
        if (r.bottom > limit + 0.5) out.push('passa do fundo: ' + label(e) + ' (' + Math.round(r.bottom - limit) + 'px)');
        if (r.right > nb.right - 14 + 0.5 || r.left < nb.left + 14 - 0.5) out.push('lateral: ' + label(e));
      }
      for (const sec of pane.querySelectorAll('section.card')) {
        const sb = sec.getBoundingClientRect();
        for (const e of sec.querySelectorAll('*')) {
          if (scrollerOf(e) && sec.contains(scrollerOf(e))) continue;
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          if (r.bottom > sb.bottom + 1) out.push('passa do cartão (' + Math.round(r.bottom - sb.bottom) + 'px): ' + label(e));
        }
      }
      const rolam = [...pane.querySelectorAll('*')].filter((e) => ['auto', 'scroll'].includes(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1).length;
      return { out: [...new Set(out)].slice(0, 6), rolam, itens: nav.querySelectorAll('button').length, sobra: Math.round(nb.bottom - last.bottom), altura: Math.round(first.getBoundingClientRect().height) };
    })()`)

  // Estresse: um bloco de 400 px entra no fim de cada cartão da página (como uma lista que cresceu): o cartão tem que rolar por dentro, sem empurrar o painel
  const stress = () =>
    evaluate(`(() => { const pane = document.querySelector('[data-settings-pane]'); let n = 0; for (const sec of pane.querySelectorAll('section.card')) { const d = document.createElement('div'); d.setAttribute('data-stress', ''); d.style.cssText = 'height:400px;flex:none'; sec.appendChild(d); n += 1 } return n })()`)

  async function sweep(sizeName, docked) {
    const v = VIEWS[sizeName]; const where = docked ? 'Dock' : 'Notch'
    console.log(`== ${where}, tamanho ${sizeName}`)
    await openAt(v, docked)
    const labels = await evaluate(`[...document.querySelectorAll('${NAV_BTN}')].map((b) => b.textContent.trim())`)
    console.log('  páginas:', labels.join(' | '))
    for (const label of labels) {
      await clickText(label, NAV_BTN); await sleep(400)
      const r = await fitCheck(docked)
      console.log(`  ${label}:`, r.out.length ? 'CORTE ' + r.out.join(' | ') : 'ok', '| menu', r.itens, 'itens de', r.altura, 'px, sobra', r.sobra, 'px | áreas que rolam:', r.rolam)
      const n = await stress(); await sleep(150)
      const s = await fitCheck(docked)
      console.log(`    com ${n} cartão(ões) crescendo 400 px:`, s.out.length ? 'CORTE ' + s.out.join(' | ') : 'ok', '| áreas que rolam:', s.rolam, ok(s.out.length === 0 && s.rolam >= n))
      await clickText(label, NAV_BTN); await sleep(300)
      // cada aba da página (Geral › Módulos, Aparência › O que aparece, Modo e Estilo, Claude › Uso da IA, Celular › Tela e Atalhos): a mesma conferência, a primeira aba já foi
      const tabs = await evaluate(`[...document.querySelectorAll('[data-settings-pane] [data-settings-tab]')].map((b) => [b.dataset.settingsTab, b.textContent.trim()])`)
      for (const [tabId, tabLabel] of tabs.slice(1)) {
        await evaluate(`document.querySelector('[data-settings-pane] [data-settings-tab="${tabId}"]').click()`); await sleep(350)
        const t = await fitCheck(docked)
        console.log(`    aba ${label} › ${tabLabel}:`, t.out.length ? 'CORTE ' + t.out.join(' | ') : 'ok', '| áreas que rolam:', t.rolam, '| menu', t.itens, 'itens, sobra', t.sobra, 'px')
        if (label === 'Aparência' || label === 'Celular') await shotFull(`ajustes-cabe-${where.toLowerCase()}-${sizeName.toLowerCase()}-${slug(label)}-${slug(tabLabel)}`, v)
      }
      if (tabs.length > 1) { await clickText(label, NAV_BTN); await sleep(300) }
      if (label === 'Celular' || label === 'Geral' || label === 'Aparência') await shotFull(`ajustes-cabe-${where.toLowerCase()}-${sizeName.toLowerCase()}-${slug(label)}`, v)
    }
  }

  return {
    async 'ajustes-cabe'() {
      try {
        for (const [size, docked] of [['M', false], ['G', false], ['M', true], ['G', true]]) await sweep(size, docked)
      } finally {
        await resetView()
      }
    },
  }
}
