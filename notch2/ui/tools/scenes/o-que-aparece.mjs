// Cena (slot 184; `o-que-aparece-perfil-ligado` no 211) do Notch e Dock › A tela "O que aparece" (parte 4 de 6): Ajustes › Aparência › O que aparece, a primeira aba.
// Casos (rodar um por vez ou juntos): `o-que-aparece-modos` (os três modos em P, M e G: prévia, linhas, sem rolagem horizontal, sem corte),
// `o-que-aparece-fichas` (clicar, arrastar de uma linha para outra e para Fora, menu da ficha e teclado, conferindo o que vai para o host),
// `o-que-aparece-perfis` (Mínimo, Padrão e Desfazer, num host sem perfis), `o-que-aparece-perfil-ligado` (com a capacidade profiles: o nome do perfil no lugar do Mínimo), `o-que-aparece-busca` ("relógio", "bandeja", "iniciar" acendem a ficha) e
// `o-que-aparece-previa` (a prévia não manda mensagem ao host e não aceita clique).
// Rodar: PREVIEW_SLOT=184 NOTCH_DIST=<build> node tools/preview.mjs <pasta> o-que-aparece-modos,o-que-aparece-fichas,...
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, clickText, openAjustes, sleep, load, SETTINGS, SESSIONS } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const VIEWS = { P: { w: 700, h: 400 }, M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_ALL = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: false, openFirst: true, tray: true, trayMenu: true, edge: 'bottom', autoHide: false, magnify: false }
  const L = (order = [], on = {}) => ({ order, on })
  const NONE = { notch: L(), dock: L(), both: { notch: L(), dock: L() } }
  const caps = (map = {}) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const TAB = '[data-settings-pane] [data-settings-tab]'
  const NAV_BTN = '[class*="grid-cols-[120px"] > nav > button'
  const setView = (v, size) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))

  const base = (layout, over = {}) => ({
    ...SETTINGS,
    layout,
    variant: { notch: 'strip', dock: 'full' },
    openPanel: 'hover',
    hideTaskbar: { notch: true, dock: false },
    closed: { ...SETTINGS.closed, mascot: true, time: true, media: true, limit: true, system: false, queue: true, fps: true, usage: true, agents: true, battery: true },
    dock: { ...DOCK_ALL },
    surfaceItems: NONE,
    ...over,
  })

  // Abre Ajustes › Aparência (a primeira aba é O que aparece)
  async function open(settings, v = VIEWS.M, capMap = { dockWindow: true }) {
    await setView(v)
    current = settings
    await load({ settings, sessions: [SESSIONS[1]], placement: NOTCH_PLACEMENT })
    await host(caps(capMap)); await sleep(200)
    await openAjustes(); await sleep(500)
    await clickText('Aparência', NAV_BTN); await sleep(500)
  }
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const lastSave = async () => (await sent('notchConfigSave')).slice(-1)[0] ?? null
  // Devolve ao host o que ele recebeu (o host de verdade responde com notchConfig)
  let current = SETTINGS
  const echo = async () => {
    const save = await lastSave()
    if (save) { const { type, ...rest } = save; current = { ...current, ...rest }; await host({ type: 'notchConfig', ...current }); await sleep(350) }
    return save
  }
  const rowsState = () =>
    evaluate(`(() => Object.fromEntries([...document.querySelectorAll('[data-item-row]')].map((row) => [row.dataset.itemRow, [...row.querySelectorAll('[data-item-chip]')].map((c) => c.dataset.itemChip)])))()`)
  const centerOf = (id, row) =>
    evaluate(`(() => { const e = document.querySelector('[data-item-row="${row}"] [data-item-main="${id}"]'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  // Arrasta a ficha até a linha de destino; se a linha está fora da vista, segura o mouse na borda da lista até ela rolar até lá (testa a rolagem do arrasto)
  const dragChip = async (id, row, toRow, offset = null) => {
    await evaluate(`document.querySelector('[data-item-row="${row}"] [data-item-main="${id}"]').scrollIntoView({ block: 'nearest' })`); await sleep(150)
    const from = await centerOf(id, row)
    if (!from) { console.log('  ficha não achada:', id, row); return }
    await mouse('mouseMoved', from[0], from[1]); await mouse('mousePressed', from[0], from[1], 'left', 1)
    const scroller = await evaluate(`(() => { const r = document.querySelector('[data-item-scroll]').getBoundingClientRect(); return [r.top, r.bottom] })()`)
    await mouse('mouseMoved', from[0] + 10, from[1], 'left'); await sleep(20)
    for (let i = 0; i < 30; i++) {
      const t = await evaluate(`(() => { const e = document.querySelector('[data-item-row="${toRow}"]'); const r = e.getBoundingClientRect(); return [r.x + r.width - 40, r.y + r.height / 2] })()`)
      if (t[1] > scroller[0] + 26 && t[1] < scroller[1] - 26) break
      const y = t[1] >= scroller[1] - 26 ? scroller[1] - 6 : scroller[0] + 6
      await mouse('mouseMoved', from[0] + 10 + (i % 2), y, 'left'); await sleep(30)
    }
    const to = await evaluate(`(() => { const e = document.querySelector('[data-item-row="${toRow}"]'); const r = e.getBoundingClientRect(); return [r.x + r.width - 40, r.y + r.height / 2] })()`)
    let target = to
    if (offset) { const c = await evaluate(`(() => { const first = document.querySelector('[data-item-row="${toRow}"] [data-item-main]'); if (!first) return null; const r = first.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`); if (c) target = [c[0] + offset[0], c[1] + offset[1]] }
    for (let i = 1; i <= 6; i++) { await mouse('mouseMoved', from[0] + 10 + ((target[0] - from[0] - 10) * i) / 6, target[1], 'left'); await sleep(20) }
    await mouse('mouseReleased', target[0], target[1], 'left', 1); await sleep(350)
  }
  const state = () =>
    evaluate(`(() => {
      const pane = document.querySelector('[data-settings-pane]'); const sec = pane?.querySelector('section.card'); const scroller = sec?.querySelector('.notch-nav');
      const tabs = [...pane.querySelectorAll('[data-settings-tab]')];
      return {
        tabs: tabs.map((b) => b.textContent.trim()), pressed: tabs.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent.trim()),
        preview: !!pane.querySelector('[data-surface-preview]'), previewH: Math.round(pane.querySelector('[data-surface-preview]')?.getBoundingClientRect().height ?? 0),
        previewNotch: !!pane.querySelector('[data-preview-notch]'), previewDock: !!pane.querySelector('[data-preview-dock]'),
        modes: [...pane.querySelectorAll('[data-setting="items.profile"] button[aria-pressed]')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent.trim()),
        rows: [...pane.querySelectorAll('[data-item-row]')].map((r) => r.dataset.itemRow),
        hScroll: sec ? sec.scrollWidth > sec.clientWidth + 1 || (scroller ? scroller.scrollWidth > scroller.clientWidth + 1 : false) : null,
        wide: [...pane.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); const s = sec?.getBoundingClientRect(); return s && r.width && r.right > s.right + 1 }).length,
      };
    })()`)

  return {
    // Os três modos (Só notch, Só dock, Os dois) em P, M e G: a prévia, as linhas que o modo mostra e nada passa dos lados
    async 'o-que-aparece-modos'() {
      for (const size of ['P', 'M', 'G']) {
        for (const layout of ['notch', 'dock', 'both']) {
          console.log(`== ${size} · ${layout}`)
          await open(base(layout, { size }), size === 'G' ? VIEWS.G : VIEWS.M)
          const s = await state()
          const want = layout === 'notch' ? 'notch,out' : layout === 'dock' ? 'dock,out' : 'notch,dock,out'
          console.log('  abas:', s.tabs.join(' | '), '| marcada:', s.pressed.join(), ok(s.tabs.join() === 'O que aparece,Modo,Estilo' && s.pressed.join() === 'O que aparece'))
          console.log('  prévia:', JSON.stringify({ h: s.previewH, notch: s.previewNotch, dock: s.previewDock }), ok(s.preview && s.previewNotch === (layout !== 'dock') && s.previewDock === (layout !== 'notch') && s.previewH === (layout === 'both' ? 84 : 52)))
          console.log('  linhas:', s.rows.join(), ok(s.rows.join() === want), '| modo marcado:', s.modes.join(), ok(s.modes.length === 1))
          console.log('  rolagem horizontal:', ok(!s.hScroll && s.wide === 0), JSON.stringify({ h: s.hScroll, wide: s.wide }))
          console.log('  linhas:', JSON.stringify(await rowsState()))
          const fit = await evaluate(`(() => {
            const n = document.querySelector('.notch').getBoundingClientRect(); const out = [];
            for (const sel of ['[data-settings-tab]', '[data-surface-preview]', '[data-setting="items.profile"]', '[data-item-scroll]', '[data-item-scroll] ~ *']) for (const e of document.querySelectorAll(sel)) {
              const r = e.getBoundingClientRect(); if (r.bottom > n.bottom - 14 || r.right > n.right - 14 || r.left < n.left + 14) out.push(sel + ' ' + Math.round(r.bottom - n.bottom) + 'px');
            }
            const sc = document.querySelector('[data-item-scroll]'); const rolls = sc ? sc.scrollHeight > sc.clientHeight + 1 : null;
            return { out, rolls, chipsH: Math.round(sc?.clientHeight ?? 0) };
          })()`)
          console.log('  cabe no painel (abas, prévia, modos e a lista que rola):', ok(fit.out.length === 0), JSON.stringify(fit))
          await shotFull(`o-que-aparece-${size}-${layout}`, size === 'G' ? VIEWS.G : VIEWS.M)
        }
      }
      await resetView()
    },

    // Clicar, arrastar, menu e teclado, e o que vai para o host
    async 'o-que-aparece-fichas'() {
      // Os dois: a hora sai do notch (clique), vai para o dock (arrasto), a Fila vai para Fora (arrasto), o sino vai antes da hora (ordem)
      await open(base('both'))
      console.log('== 1) clicar na hora do notch desliga só ali')
      await evaluate('window.__sent.length = 0')
      await click(...(await centerOf('time', 'notch'))); await sleep(350)
      let save = await echo()
      console.log('  salvou:', JSON.stringify({ time: save?.surfaceItems?.both?.notch?.on?.time, closed: save?.closed?.time }), ok(save?.surfaceItems?.both?.notch?.on?.time === false && save?.closed?.time === true))
      let rows = await rowsState()
      console.log('  hora em Fora:', ok(rows.out.includes('time') && !rows.notch.includes('time')))
      console.log('== 2) arrastar a hora de Fora para o dock')
      await evaluate('window.__sent.length = 0')
      await dragChip('time', 'out', 'dock')
      save = await echo(); rows = await rowsState()
      console.log('  linhas:', JSON.stringify(rows), ok(rows.dock.includes('time') && !rows.out.includes('time')))
      console.log('== 3) arrastar a Fila do notch para Fora')
      await evaluate('window.__sent.length = 0')
      await dragChip('queue', 'notch', 'out')
      save = await echo(); rows = await rowsState()
      console.log('  Fila em Fora:', ok(rows.out.includes('queue') && !rows.notch.includes('queue')))
      console.log('== 4) ordem: o sino antes do primeiro do notch')
      await dragChip('bell', 'notch', 'notch', [-20, 0])
      await echo(); rows = await rowsState()
      console.log('  notch:', rows.notch.join(), ok(rows.notch[0] === 'bell'))
      await shotFull('o-que-aparece-fichas-1', VIEWS.M)
      console.log('== 5) menu da ficha: Nos dois')
      await evaluate(`document.querySelector('[data-item-row="notch"] [data-item-chip="status"] button[aria-haspopup="menu"]').click()`); await sleep(300)
      console.log('  menu:', JSON.stringify(await evaluate(`[...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].map((b) => b.textContent.trim() + (b.getAttribute('aria-checked') === 'true' ? ' ✓' : ''))`)))
      await shotFull('o-que-aparece-fichas-menu', VIEWS.M)
      await clickText('Nos dois'); await sleep(350); await echo(); rows = await rowsState()
      console.log('  status nos dois:', ok(rows.notch.includes('status') && rows.dock.includes('status')))
      console.log('== 6) Hora: menu tem Segundos')
      await evaluate(`document.querySelector('[data-item-row="dock"] [data-item-chip="time"] button[aria-haspopup="menu"]').click()`); await sleep(300)
      console.log('  Segundos:', ok(await evaluate(`!!document.querySelector('[role="menu"] [data-setting="closed.seconds"]')`)))
      await evaluate('window.__sent.length = 0')
      await clickText('Segundos'); await sleep(300)
      console.log('  salvou segundos:', JSON.stringify((await lastSave())?.closed?.seconds), ok((await lastSave())?.closed?.seconds === !SETTINGS.closed.seconds))
      console.log('== 7) teclado: Alt + → anda uma posição')
      await echo()
      await evaluate(`(document.querySelector('[data-item-row="notch"] [data-item-main="bell"]')).focus()`)
      await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, modifiers: 1 })
      await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, modifiers: 1 }); await sleep(400)
      await echo(); rows = await rowsState()
      console.log('  notch:', rows.notch.join(), ok(rows.notch[1] === 'bell'))
      await shotFull('o-que-aparece-fichas-2', VIEWS.M)
      await resetView()
    },

    // Mínimo, Padrão e Desfazer
    async 'o-que-aparece-perfis'() {
      await open(base('dock', { closed: { ...base('dock').closed, media: false, system: true }, dock: { ...DOCK_ALL, status: false } }))
      console.log('== 1) Mínimo')
      await evaluate('window.__sent.length = 0')
      await clickText('Mínimo'); await sleep(400)
      let save = await echo()
      console.log('  salvou:', JSON.stringify({ layout: save?.layout, mascot: save?.closed?.mascot, time: save?.closed?.time, media: save?.closed?.media, system: save?.closed?.system }), ok(save?.layout === 'notch' && save.closed.mascot && save.closed.time && !save.closed.media && !save.closed.system))
      const undoBtn = await evaluate(`[...document.querySelectorAll('[data-undo]')].map((b) => b.textContent.trim())`)
      console.log('  Desfazer à vista:', JSON.stringify(undoBtn), ok(undoBtn.length === 1))
      await shotFull('o-que-aparece-perfis-minimo', VIEWS.M)
      console.log('== 2) Desfazer volta ao Só dock com o que tinha')
      await evaluate('window.__sent.length = 0')
      await evaluate(`document.querySelector('[data-undo]').click()`); await sleep(400)
      save = await echo()
      console.log('  salvou:', JSON.stringify({ layout: save?.layout, media: save?.closed?.media, system: save?.closed?.system, status: save?.dock?.status }), ok(save?.layout === 'dock' && save.closed.media === false && save.closed.system === true && save.dock.status === false))
      console.log('  Desfazer some:', ok(!(await evaluate(`!!document.querySelector('[data-undo]')`))))
      console.log('== 3) Padrão (Só dock): volta os itens de fábrica')
      await evaluate('window.__sent.length = 0')
      await clickText('Padrão'); await sleep(400)
      save = await echo()
      console.log('  salvou:', JSON.stringify({ media: save?.closed?.media, system: save?.closed?.system, status: save?.dock?.status, layout: save?.layout }), ok(save?.layout === 'dock' && save.closed.media === true && save.closed.system === false && save.dock.status === true))
      console.log('== 4) o Desfazer some sozinho em 10 s')
      await sleep(10_500)
      console.log('  Desfazer some:', ok(!(await evaluate(`!!document.querySelector('[data-undo]')`))))
      await resetView()
    },

    // Host com perfis: quatro abas, o nome do ligado no lugar do Mínimo (leva à aba Perfis) e o Desfazer do Padrão some quando o perfil muda
    async 'o-que-aparece-perfil-ligado'() {
      const profile = (id, name, icon) => ({ id, name, icon, layout: 'both', fallback: false, when: { game: false, monitor: null, network: null } })
      const items = [profile('p1', 'Casa', 'home'), profile('p2', 'Reunião na mesa grande 2', 'briefcase')]
      const use = async (active) => {
        await host({ type: 'profiles', active, changed: false, max: 8, error: null, items })
        current = { ...current, profile: active }; await host({ type: 'notchConfig', ...current }); await sleep(350)
      }
      const buttons = () => evaluate(`[...document.querySelectorAll('[data-setting="items.profile"] button')].map((b) => b.textContent.trim())`)
      for (const size of ['P', 'M', 'G']) {
        const v = VIEWS[size]
        await open(base('both', { size }), v, { dockWindow: true, profiles: true })
        console.log(`== ${size}`)
        console.log('  sem perfil criado o botão é "Perfis":', ok((await buttons()).includes('Perfis') && !(await buttons()).includes('Mínimo')))
        await use('p2')
        const s = await state()
        console.log('  abas:', s.tabs.join(' | '), ok(s.tabs.join() === 'O que aparece,Modo,Estilo,Perfis'), '| nada passa dos lados:', ok(!s.hScroll && s.wide === 0))
        console.log('  botões:', JSON.stringify(await buttons()), ok((await buttons()).includes('Reunião na mesa grande 2')))
        await clickText('Padrão'); await sleep(300); await echo()
        const one = await state()
        console.log('  com o Desfazer à vista continua cabendo:', ok(!one.hScroll && one.wide === 0 && (await buttons()).includes('Desfazer Padrão')))
        await shotFull(`o-que-aparece-perfil-ligado-${size}`, v)
        await use('p1')
        console.log('  outro perfil ligado: o Desfazer some:', ok(!(await evaluate(`!!document.querySelector('[data-undo]')`))))
      }
      await evaluate(`document.querySelector('[data-active-profile]').click()`); await sleep(400)
      const s = await state()
      console.log('  o botão leva à aba Perfis:', ok(s.pressed.join() === 'Perfis'))
      await resetView()
    },

    // Busca: "relógio", "bandeja" e "iniciar"
    async 'o-que-aparece-busca'() {
      for (const [query, setting, mode] of [['relogio', 'closed.time', 'notch'], ['bandeja', 'dock.tray', 'dock'], ['iniciar', 'items.windows', 'both'], ['bandeja', 'dock.tray', 'notch']]) {
        console.log(`== busca "${query}" (${mode})`)
        await open(base(mode))
        await clickText('Geral', NAV_BTN); await sleep(300)
        const r = await evaluate(`(() => { const i = document.querySelector('input[aria-label="Buscar nos ajustes"]'); const b = i.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
        await click(r[0], r[1]); await sleep(150)
        await call('Input.insertText', { text: query }); await sleep(300)
        console.log('  resultados:', JSON.stringify(await evaluate(`[...document.querySelectorAll('section.card button')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim()).slice(0, 4)`)))
        await evaluate('window.__anims = []; const orig = Element.prototype.animate; Element.prototype.animate = function (...a) { window.__anims.push(this.dataset.setting || this.tagName); return orig.apply(this, a) }')
        await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
        await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await sleep(900)
        const page = await evaluate(`({ nav: document.querySelector('nav [aria-current="page"]')?.textContent.trim(), tab: [...document.querySelectorAll('${TAB}')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent.trim()).join(), anims: window.__anims })`)
        console.log('  abriu:', JSON.stringify(page), ok(page.nav === 'Aparência' && page.tab === 'O que aparece' && page.anims.length >= 1))
      }
      await resetView()
    },

    // A prévia não manda mensagem ao host e não aceita clique. "Os dois" salvo num host sem a segunda janela: a prévia mostra o dock, mas o notch de verdade não monta nenhum
    async 'o-que-aparece-previa'() {
      await open(base('both'), VIEWS.M, {})
      const types = await evaluate(`window.__sent.map((m) => m.type)`)
      console.log('  mensagens desde que abriu (host sem a segunda janela):', JSON.stringify([...new Set(types)]))
      const s = await state()
      console.log('  a prévia tem o dock e o notch:', ok(s.previewDock && s.previewNotch))
      // linha de base: o que a janela manda sozinha com a prévia fora da tela (aba Modo) durante o mesmo tempo
      await clickText('Modo', TAB); await sleep(300)
      await evaluate('window.__sent.length = 0'); await sleep(900)
      const baseline = new Set(await evaluate(`window.__sent.map((m) => m.type)`))
      console.log('  sozinha, sem a prévia:', JSON.stringify([...baseline]))
      await evaluate('window.__sent.length = 0')
      await clickText('O que aparece', TAB); await sleep(900)
      const box = await evaluate(`(() => { const r = document.querySelector('[data-surface-preview]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height - 20, r.x + r.width / 2, r.y + 14] })()`)
      const closed = () => evaluate(`window.__sent.some((m) => m.type === 'panel' && m.open === false)`)
      await mouse('mouseMoved', box[0], box[1]); await sleep(200)
      console.log('  passar o mouse por cima não fecha o painel:', ok(!(await closed())))
      await click(box[0], box[1]); await sleep(200)
      console.log('  clicar na prévia não fecha o painel:', ok(!(await closed())))
      await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: box[0], y: box[1], deltaX: 0, deltaY: -120 }); await sleep(300)
      const after = await evaluate(`window.__sent.map((m) => m.type)`)
      const bad = after.filter((t) => !baseline.has(t) || ['appIcons', 'dockSlots', 'dockWatch', 'taskbarKey', 'volume', 'kbLayout', 'shellOpen', 'dockClick', 'dockLaunch', 'notchConfigSave'].includes(t))
      console.log('  mensagens depois de remontar e clicar na prévia:', JSON.stringify([...new Set(after)]), ok(bad.length === 0))
      console.log('  a prévia é inert:', JSON.stringify(await evaluate(`document.querySelector('[data-surface-preview]').outerHTML.slice(0, 160)`)), ok(await evaluate(`document.querySelector('[data-surface-preview]').inert === true`)))
      console.log('  nada animando na prévia:', ok(await evaluate(`[...document.querySelectorAll('[data-surface-preview] *')].every((e) => getComputedStyle(e).animationName === 'none' || getComputedStyle(e).animationDuration === '0s' || getComputedStyle(e).animationName === '')`)))
      await shotFull('o-que-aparece-previa', VIEWS.M)
      await resetView()
    },
  }
}
