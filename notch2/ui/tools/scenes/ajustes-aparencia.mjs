// Organização das abas, parte 4 de 5: Ajustes › Aparência (abas O que aparece | Modo | Estilo), com Neko como página própria.
// Confere, em M e G, no Notch e no Dock: a coluna de 8 itens na ordem nova (Atalhos virou aba de Celular na parte 5); as 3 abas de Aparência sem corte; a busca "faixa" (acende Aparência, aperta a aba
// Modo e acende a linha); "modo fino" leva a closed.thin (aba Modo); o link "Chip de uso na faixa" (em Uso da IA) cai em O que aparece; Esc fecha como antes.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365. Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, openAjustes, sleep, load, SETTINGS, SESSIONS } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NAV_BTN = '[class*="grid-cols-[120px"] > nav > button'
  const TAB = '[data-settings-pane] [data-settings-tab]'
  const COLUMN = ['Geral', 'Aparência', 'Neko', 'Dock', 'Teclado', 'Claude', 'Celular', 'Sobre']
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6 }
  const DOCK_ALL = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: false, openFirst: true, tray: true, trayMenu: true, edge: 'bottom' }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const capsMsg = (map = {}) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })

  async function openAt(v, docked) {
    const settings = {
      ...SETTINGS,
      layout: docked ? 'dock' : 'notch',
      variant: { notch: 'strip', dock: 'full' },
      hideTaskbar: { notch: true, dock: false },
      dock: DOCK_ALL,
    }
    await setView(v)
    await load({ settings, sessions: [SESSIONS[1]], placement: docked ? DOCK_PLACEMENT : NOTCH_PLACEMENT })
    await host(capsMsg({})); await sleep(200)
    await openAjustes(); await sleep(600)
  }

  // Nada passa do fundo nem das laterais do painel; o cartão não passa de si mesmo fora de uma área que rola; texto cortado (reticências)
  const fitCheck = (docked) =>
    evaluate(`(() => {
      const n = document.querySelector('${docked ? '[data-part="card"]' : '.notch'}'); const nb = n.getBoundingClientRect(); const out = [];
      const pane = n.querySelector('[data-settings-pane]'); const limit = nb.bottom - 14;
      const scrollerOf = (e) => { for (let a = e.parentElement; a && a !== n; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if (o === 'auto' || o === 'scroll') return a } return null };
      const label = (e) => (e.textContent || e.tagName).trim().slice(0, 28);
      for (const e of pane.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-glow')) continue;
        if (scrollerOf(e)) continue;
        if (r.bottom > limit + 0.5) out.push('passa do fundo: ' + label(e) + ' (' + Math.round(r.bottom - limit) + 'px)');
        if (r.right > nb.right - 14 + 0.5 || r.left < nb.left + 14 - 0.5) out.push('lateral: ' + label(e));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + label(e));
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
      return { out: [...new Set(out)].slice(0, 6), rolam };
    })()`)

  const columnState = () =>
    evaluate(`(() => { const b = [...document.querySelectorAll('${NAV_BTN}')]; return { labels: b.map((e) => e.textContent.trim()), current: b.filter((e) => e.getAttribute('aria-current') === 'page').map((e) => e.textContent.trim()) } })()`)
  const tabsState = () =>
    evaluate(`(() => { const t = [...document.querySelectorAll('${TAB}')]; return { ids: t.map((b) => b.dataset.settingsTab), labels: t.map((b) => b.textContent.trim()), pressed: t.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.settingsTab) } })()`)
  // Acompanha as animações de "acender a linha" (a busca e os links usam a mesma)
  const watchAnims = () => evaluate(`(() => { const o = Element.prototype.animate; window.__anims = []; Element.prototype.animate = function (...a) { window.__anims.push(this.dataset.setting || this.tagName); return o.apply(this, a) } })()`)
  const typeQuery = async (text) => {
    const r = await evaluate(`(() => { const i = document.querySelector('input[aria-label="Buscar nos ajustes"]'); const b = i.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
    await click(r[0], r[1]); await sleep(150)
    await call('Input.insertText', { text }); await sleep(300)
  }
  const key = async (k, code, vk) => {
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk })
  }

  async function aparencia(sizeName, docked) {
    const v = VIEWS[sizeName]; const where = docked ? 'Dock' : 'Notch'; const tag = `${where.toLowerCase()}-${sizeName.toLowerCase()}`
    console.log(`== ${where}, tamanho ${sizeName}`)
    await openAt(v, docked)

    // 1. a coluna: 8 itens na ordem nova, sem Faixa, Estilo, Módulos nem Uso da IA
    let col = await columnState()
    console.log('  coluna:', col.labels.join(' | '), ok(JSON.stringify(col.labels) === JSON.stringify(COLUMN)))

    // 2. Aparência: 3 abas (O que aparece | Modo | Estilo), O que aparece marcada, cada uma sem corte
    await clickText('Aparência', NAV_BTN); await sleep(400)
    let tabs = await tabsState()
    console.log('  abas:', tabs.labels.join(' | '), '| marcada', tabs.pressed.join(), ok(tabs.ids.join() === 'items,mode,style' && tabs.labels.join() === 'O que aparece,Modo,Estilo' && tabs.pressed.join() === 'items'))
    for (const id of tabs.ids) {
      await evaluate(`document.querySelector('${TAB}[data-settings-tab="${id}"]').click()`); await sleep(400)
      const r = await fitCheck(docked); col = await columnState(); tabs = await tabsState()
      console.log(`  aba ${id}:`, r.out.length ? 'CORTE ' + r.out.join(' | ') : 'ok', '| áreas que rolam:', r.rolam, '| coluna acesa:', col.current.join(), ok(col.current.join() === 'Aparência' && tabs.pressed.join() === id))
      await shotFull(`ajustes-aparencia-${tag}-${id}`, v)
    }

    // 3. Neko é página própria (sem abas de Aparência) e a nota do Estilo aponta para ela
    await clickText('Neko', NAV_BTN); await sleep(400)
    tabs = await tabsState()
    console.log('  Neko sem as abas de Aparência:', ok(!tabs.ids.includes('mode')))
    await clickText('Aparência', NAV_BTN); await sleep(300)
    await evaluate(`document.querySelector('${TAB}[data-settings-tab="style"]').click()`); await sleep(350)
    const nekoLink = await evaluate(`[...document.querySelectorAll('[data-settings-pane] button')].some((b) => b.textContent.trim() === 'Cores dos humores: Ajustes › Neko')`)
    console.log('  Estilo aponta para Ajustes › Neko:', ok(nekoLink || (await evaluate(`/Na base do dock|escurecida/.test(document.body.innerText)`))))
    if (nekoLink) {
      await clickText('Cores dos humores'); await sleep(400)
      col = await columnState()
      console.log('  link leva ao Neko:', col.current.join(), ok(col.current.join() === 'Neko'))
    }

    // 4. busca "faixa": acende Aparência, aperta a aba Modo e acende a linha do modo
    await clickText('Geral', NAV_BTN); await sleep(300)
    await watchAnims()
    await typeQuery('faixa')
    await shotFull(`ajustes-aparencia-${tag}-busca-faixa`, v)
    await key('Enter', 'Enter', 13); await sleep(900)
    col = await columnState(); tabs = await tabsState(); let anims = await evaluate('window.__anims')
    console.log('  busca "faixa": coluna', col.current.join(), '| aba', tabs.pressed.join(), '| acendeu', JSON.stringify(anims), ok(col.current.join() === 'Aparência' && tabs.pressed.join() === 'mode' && anims.some((a) => a.startsWith('mode.'))))

    // 5. busca "modo fino" leva a closed.thin
    await clickText('Geral', NAV_BTN); await sleep(300)
    await evaluate('window.__anims.length = 0')
    await typeQuery('modo fino')
    await key('Enter', 'Enter', 13); await sleep(900)
    col = await columnState(); tabs = await tabsState(); anims = await evaluate('window.__anims')
    console.log('  busca "modo fino": coluna', col.current.join(), '| aba', tabs.pressed.join(), '| acendeu', JSON.stringify(anims), ok(col.current.join() === 'Aparência' && tabs.pressed.join() === 'mode' && anims.includes('closed.thin')))

    // 6. o link "Chip de uso na faixa" (Claude › Uso da IA) cai em O que aparece
    await clickText('Claude', NAV_BTN); await sleep(300)
    await evaluate(`document.querySelector('${TAB}[data-settings-tab="usage"]').click()`); await sleep(400)
    await evaluate('window.__anims.length = 0')
    await clickText('Chip de uso na faixa'); await sleep(800)
    col = await columnState(); tabs = await tabsState(); anims = await evaluate('window.__anims')
    console.log('  link do chip: coluna', col.current.join(), '| aba', tabs.pressed.join(), '| acendeu', JSON.stringify(anims), ok(col.current.join() === 'Aparência' && tabs.pressed.join() === 'items' && anims.includes('closed.usage')))
    await shotFull(`ajustes-aparencia-${tag}-link-chip`, v)

    // 7. Esc fecha os Ajustes como antes
    await key('Escape', 'Escape', 27); await sleep(600)
    const closed = await evaluate(`!document.querySelector('[data-settings-pane]')`)
    console.log('  Esc fecha os Ajustes:', ok(closed))
  }

  return {
    async 'ajustes-aparencia'() {
      try {
        for (const [size, docked] of [['M', false], ['G', false], ['M', true], ['G', true]]) await aparencia(size, docked)
      } finally {
        await resetView()
      }
    },
  }
}
