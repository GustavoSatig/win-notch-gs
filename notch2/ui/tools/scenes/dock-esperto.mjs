// Cena do preview: Dock mais esperto (parte 5 de 6 de "Notch e Dock"): o "…" no lugar da rolagem, esconder sozinho e ícones que crescem.
// Confere: 30 apps (a barra e o cartão do "…" somam a lista, o app em foco escondido sobe, Win+1…9 só nos apps da barra, clique e botão direito no
// cartão), esconder sozinho (escondido = só a faixa da borda; acordar; janela piscando enquanto escondido; cartão aberto segura), ícones que
// crescem (1,35× e 1,15×, 12 px a mais na área clicável, desligam com movimento reduzido) e tudo igual a hoje com as opções desligadas.
// O preview não tem host: a cena confere o que a interface manda e responde com a lista que o host mandaria.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365 (zoom 1,15). Recebe os ajudantes de tools/preview.mjs.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, load, sleep, mouse, SESSIONS, DOCK_SETTINGS, pngIcon, manyApps, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const BASE_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const TOP_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'dock', edgeGap: 0, edge: 'top' }
  const IDLE = [SESSIONS[1]]
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true }
  const ICONS = ['claude', 'vscode', 'calc', 'explorer', 'studio', 'beamng']

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = async () => {
    await call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
    await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
  }
  const save = (name, data) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'))
  const shotView = async (name, v, h) => save(name, (await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: v.h - h, width: v.w, height: h, scale: 1.5 } })).data)
  const shotTop = async (name, v, h) => save(name, (await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: h, scale: 1.5 } })).data)
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const lastBounds = async () => (await sent('bounds')).slice(-1)[0]
  const away = (v, edge) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: edge === 'top' ? v.h - 5 : 5, button: 'none', buttons: 0 })
  const centerOf = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const rightClick = async (x, y) => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, 'right', 1); await mouse('mouseReleased', x, y, 'right', 1) }
  const leftClick = async (x, y) => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, 'left', 1); await mouse('mouseReleased', x, y, 'left', 1) }

  // A faixa dos apps (o contêiner de largura fixa) e o que há nela
  const strip = () =>
    evaluate(`(() => {
      const mid = [...document.querySelectorAll('.notch div')].find((d) => d.style.width && (d.className.includes('overflow-x-auto') || d.className.includes('overflow-visible')));
      if (!mid) return null;
      const btns = [...mid.querySelectorAll('button[data-dock-item]')];
      const more = btns.find((b) => (b.getAttribute('aria-label') || '').startsWith('Mais '));
      return { slots: Math.round(mid.getBoundingClientRect().width / 32), apps: btns.filter((b) => b !== more).map((b) => b.getAttribute('aria-label').split(' · ')[0]), more: more ? more.getAttribute('aria-label') : null, scroll: mid.scrollWidth > mid.clientWidth + 1 };
    })()`)
  // Os apps do cartão do "…"
  const cardApps = () => evaluate(`(() => { const c = document.querySelector('[data-dock-overflow]'); return c ? [...c.querySelectorAll('button[data-dock-item]')].map((b) => b.getAttribute('aria-label').split(' · ')[0]) : null })()`)
  // Escala (matriz) do ícone de cada vaga: 1 = normal
  const scales = () =>
    evaluate(`(() => {
      const mid = [...document.querySelectorAll('.notch div')].find((d) => d.style.width && (d.className.includes('overflow-x-auto') || d.className.includes('overflow-visible')));
      return [...mid.querySelectorAll('button[data-dock-item]')].map((b) => { const w = b.firstElementChild; const m = new DOMMatrixReadOnly(getComputedStyle(w).transform === 'none' ? undefined : getComputedStyle(w).transform); return Math.round(m.a * 100) / 100 });
    })()`)
  const wakeStrip = () => evaluate(`(() => { const e = document.querySelector('[data-dock-wake]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } })()`)
  // O dock (a base) está dentro da janela? (escondido ele desce para fora da borda)
  const baseBox = () => evaluate(`(() => { const e = document.querySelector('[data-part="base"]'); const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight } })()`)

  async function loadDock(v, edge, { dockOver = {}, apps = baseApps(), fg = null, caps = null } = {}) {
    await setView(v)
    const settings = { ...DOCK_SETTINGS, dock: { ...DOCK, ...dockOver } }
    await load({ settings, placement: edge === 'top' ? TOP_PLACEMENT : BASE_PLACEMENT, sessions: IDLE })
    if (caps) await host(caps)
    await host({ type: 'dock', apps, foreground: fg })
    await host({ type: 'dockStatus', ...STATUS })
    for (const a of ICONS) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(500)
    await away(v, edge)
  }

  return {
    async 'dock-esperto'() {
      for (const [size, v] of Object.entries(VIEWS)) {
        const tag = size.toLowerCase()
        try {
          // ---------- 30 apps: o "…" no lugar da rolagem ----------
          console.log('== ' + size + ': "…"')
          const many = manyApps(30)
          const fgKey = many[25].key
          await loadDock(v, 'bottom', { apps: many, fg: fgKey })
          await sleep(500)
          let s = await strip()
          console.log('  vagas', s.slots, '| apps na barra', s.apps.length, '| "…":', s.more, '| rola:', s.scroll, ok(s.more && s.apps.length + 1 === s.slots && !s.scroll))
          console.log('  o app em foco (App 25, escondido) subiu para a barra:', ok(s.apps.includes('App 25')))
          console.log('  a barra segue a ordem da lista:', ok(s.apps.every((n, i, a) => i === 0 || Number(n.split(' ')[1]) > Number(a[i - 1].split(' ')[1]))))
          await shotView('dock-esperto-muitos-' + tag, v, 90)
          await ctx.dockCheck('dock-esperto muitos ' + size)
          // Win+1…9: só os apps da barra (o "…" não conta); a mensagem dockSlots diz quantas vagas valem
          const slotsMsg = (await sent('dockSlots')).slice(-1)[0]
          console.log('  dockSlots mandado:', slotsMsg && slotsMsg.visible, '(esperado', Math.min(9, s.apps.length) + ')', ok(slotsMsg && slotsMsg.visible === Math.min(9, s.apps.length)))
          await clearSent()
          await host({ type: 'shellOpen', part: 'slot', index: 2 })
          await sleep(200)
          const n2 = (await sent('dockClick'))[0]
          const want2 = await evaluate(`(() => { const mid = [...document.querySelectorAll('.notch div')].find((d) => d.style.width); return mid.querySelectorAll('button[data-dock-item]')[1].getAttribute('aria-label') })()`)
          console.log('  Win+2 abre a 2ª vaga da barra:', n2 && n2.key, '→', want2.split(' · ')[0], ok(n2 && many.find((a) => a.key === n2.key)?.name === want2.split(' · ')[0]))
          await clearSent()
          await host({ type: 'shellOpen', part: 'slot', index: s.slots })
          await sleep(200)
          console.log('  Win+' + s.slots + ' (a vaga do "…") não abre app:', ok((await sent('dockClick')).length === 0 || s.slots > 9))

          // ---------- cartão do "…" ----------
          await away(v, 'bottom'); await sleep(400)
          const more = await centerOf('button[aria-label^="Mais "]')
          await leftClick(more[0], more[1])
          await sleep(900)
          const inCard = await cardApps()
          const expectHidden = 30 - s.apps.length
          console.log('  cartão: apps', inCard && inCard.length, '(esperado', expectHidden + ')', ok(inCard && inCard.length === expectHidden), '| sem repetir os da barra:', ok(inCard && !inCard.some((n) => s.apps.includes(n))))
          const geo = await evaluate(`(() => { const c = document.querySelector('[data-part="card"]').getBoundingClientRect(); const b = document.querySelector('[data-part="base"]').getBoundingClientRect(); return { card: [Math.round(c.left), Math.round(c.top), Math.round(c.width), Math.round(c.height)], inside: c.left >= 0 && c.right <= innerWidth && c.top >= 0, above: c.bottom <= b.top + 0.5, w: innerWidth } })()`)
          const bb = await lastBounds()
          console.log('  cartão dentro da janela e em cima do dock:', JSON.stringify(geo.card), ok(geo.inside && geo.above), '| área clicável com 2 peças:', ok(bb && bb.rects && bb.rects.length === 2))
          await shotView('dock-esperto-cartao-' + tag, v, 300)
          await ctx.dockCheck('dock-esperto cartão ' + size)
          // clique em um app do cartão: abre o app (dockClick) e o cartão fecha
          await clearSent()
          const firstIn = await evaluate(`(() => { const b = document.querySelector('[data-dock-overflow] button[data-dock-item]'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, b.getAttribute('aria-label').split(' · ')[0]] })()`)
          await leftClick(firstIn[0], firstIn[1])
          await sleep(700)
          const clicked = (await sent('dockClick'))[0]
          console.log('  clique no app do cartão:', clicked && clicked.key, ok(clicked && many.find((a) => a.key === clicked.key)?.name === firstIn[2]), '| cartão fechou:', ok(!(await cardApps())))
          // botão direito: o menu do app (o cartão do "…" dá lugar a ele)
          await away(v, 'bottom'); await sleep(400)
          const more2 = await centerOf('button[aria-label^="Mais "]')
          await leftClick(more2[0], more2[1]); await sleep(900)
          const second = await evaluate(`(() => { const b = document.querySelectorAll('[data-dock-overflow] button[data-dock-item]')[1]; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, b.getAttribute('aria-label').split(' · ')[0]] })()`)
          await rightClick(second[0], second[1]); await sleep(900)
          const menuTitle = await evaluate(`(() => { const c = document.querySelector('[data-part="card"]'); return c ? c.textContent.slice(0, 60) : null })()`)
          console.log('  botão direito no app do cartão abre o menu dele:', JSON.stringify(menuTitle), ok(menuTitle && menuTitle.includes(second[2]) && !(await cardApps())))
          await shotView('dock-esperto-cartao-menu-' + tag, v, 300)
          await away(v, 'bottom'); await sleep(800)

          // ---------- janela piscando escondida sobe para a barra ----------
          const flashed = many.map((a, i) => (i === 27 ? { ...a, windows: [{ id: 'wf', title: 'Aviso', minimized: false, flashing: true }] } : a))
          await host({ type: 'dock', apps: flashed, foreground: null })
          await sleep(500)
          s = await strip()
          console.log('  App 27 piscando sobe para a barra:', ok(s.apps.includes('App 27')), '| sem foco o App 25 volta ao cartão:', ok(!s.apps.includes('App 25')))
          await shotView('dock-esperto-piscando-' + tag, v, 90)

          // ---------- poucos apps: sem "…" ----------
          await loadDock(v, 'bottom', { apps: baseApps() })
          await sleep(400)
          s = await strip()
          console.log('  6 apps: sem "…" e sem rolagem:', ok(!s.more && !s.scroll && s.apps.length === 6))
        } finally {
          await resetView()
        }
      }
    },

    async 'dock-esperto-esconder'() {
      for (const [size, v] of Object.entries(VIEWS)) {
        const tag = size.toLowerCase()
        for (const edge of ['bottom', 'top']) {
          const where = edge === 'top' ? 'topo' : 'base'
          try {
            console.log('== ' + size + ', dock ' + (edge === 'top' ? 'no topo' : 'embaixo') + ': esconder sozinho')
            await loadDock(v, edge, { apps: baseApps(), dockOver: { autoHide: true } })
            // o mouse nunca esteve no dock: desce depois de 800 ms (+ o deslize de 0,2 s)
            await sleep(1500)
            const wake = await wakeStrip()
            const bx = await baseBox()
            const gone = edge === 'top' ? bx.bottom <= 1 : bx.top >= bx.h - 1
            console.log('  escondido: o dock saiu pela borda', JSON.stringify(bx), ok(gone), '| faixa de acordar', JSON.stringify(wake), ok(wake && wake.h === 8))
            await sleep(600)
            const hb = await lastBounds()
            console.log('  área clicável só a faixa:', JSON.stringify(hb && hb.rects), ok(hb && hb.rects && hb.rects.length === 1 && hb.rects[0].h === 8 && hb.rects[0].w === wake.w))
            await shotView('dock-esperto-escondido-' + tag + '-' + where, v, 90)
            await shotTop('dock-esperto-escondido-' + tag + '-' + where + '-topo', v, 90)
            // Win+1…9 continuam valendo com o dock escondido (a barra segue montada)
            await clearSent()
            await host({ type: 'shellOpen', part: 'slot', index: 1 })
            await sleep(200)
            console.log('  Win+1 com o dock escondido:', ok((await sent('dockClick')).length === 1))
            // passar pela faixa sem parar (menos de 150 ms) não acorda
            const edgeY = edge === 'top' ? 3 : v.h - 3
            await mouse('mouseMoved', v.w / 2, edgeY); await sleep(60)
            await away(v, edge); await sleep(400)
            console.log('  passar pela faixa sem parar não acorda:', ok(!!(await wakeStrip())))
            // parar na faixa por 150 ms acorda; meio caminho do deslize (acordando)
            await mouse('mouseMoved', v.w / 2, edgeY)
            await sleep(240)
            await shotView('dock-esperto-acordando-' + tag + '-' + where, v, 90)
            await sleep(500)
            const awake = await baseBox()
            const up = edge === 'top' ? awake.top >= -1 && awake.bottom > 20 : awake.bottom <= awake.h + 1
            console.log('  parado na faixa: o dock subiu', JSON.stringify(awake), ok(up && !(await wakeStrip())))
            const ab = await lastBounds()
            console.log('  área clicável de volta ao dock inteiro:', ok(ab && ab.rects && ab.rects[0].h > 30))
            // mouse dentro: não desce
            await sleep(1500)
            console.log('  mouse parado no dock: não desce:', ok(!(await wakeStrip())))
            // sai: desce de novo
            await away(v, edge); await sleep(1700)
            console.log('  mouse fora de novo: desce:', ok(!!(await wakeStrip())))
            // janela pedindo atenção enquanto escondido: o dock sobe sozinho
            await host({ type: 'dockAttention', window: 'w6', on: true })
            await sleep(700)
            console.log('  janela piscando enquanto escondido: o dock sobe:', ok(!(await wakeStrip())))
            await shotView('dock-esperto-piscando-escondido-' + tag + '-' + where, v, 90)
            await host({ type: 'dockAttention', window: 'w6', on: false })
            await sleep(1700)
            console.log('  atenção resolvida: desce de novo:', ok(!!(await wakeStrip())))
          } finally {
            await resetView()
          }
        }
      }
      // Cartão aberto segura o dock; ao fechar, conta 800 ms
      const v = VIEWS.M
      try {
        console.log('== cartão aberto segura o dock')
        await loadDock(v, 'bottom', { apps: manyApps(30), dockOver: { autoHide: true } })
        await sleep(400)
        await mouse('mouseMoved', v.w / 2, v.h - 3); await sleep(500) // acorda
        const more = await centerOf('button[aria-label^="Mais "]')
        await leftClick(more[0], more[1]); await sleep(700)
        console.log('  cartão do "…" aberto:', ok(!!(await cardApps())))
        await mouse('mouseMoved', v.w / 2, 60); await sleep(2000) // o mouse sai da janela do dock (o cartão fecha em 320 ms)
        // depois de fechar, +800 ms e o deslize
        await sleep(1500)
        console.log('  depois de fechar o cartão e esperar: desceu:', ok(!!(await wakeStrip())))
      } finally {
        await resetView()
      }
    },

    async 'dock-esperto-cresce'() {
      for (const [size, v] of Object.entries(VIEWS)) {
        const tag = size.toLowerCase()
        for (const edge of ['bottom', 'top']) {
          const where = edge === 'top' ? 'topo' : 'base'
          try {
            console.log('== ' + size + ', dock ' + (edge === 'top' ? 'no topo' : 'embaixo') + ': ícones que crescem')
            await loadDock(v, edge, { apps: baseApps(), dockOver: { magnify: true } })
            await sleep(500)
            const at = await centerOf('.notch button[aria-label^="File Explorer"]')
            await mouse('mouseMoved', at[0], at[1]); await sleep(450)
            const sc = await scales()
            console.log('  escalas (Claude, VS Code, Calculator, Explorer…):', JSON.stringify(sc))
            // abertos primeiro: Claude, VS Code, File Explorer, Android Studio, Navegador, Calculator → o Explorer é o 3º
            console.log('  o ícone do mouse 1,35× e os vizinhos 1,15×:', ok(sc[2] === 1.35 && sc[1] === 1.15 && sc[3] === 1.15 && sc[0] === 1 && sc[4] === 1))
            const gb = await lastBounds()
            const base = gb.rects[0]
            console.log('  área clicável com 12 px a mais:', JSON.stringify(base), ok(base.h === (edge === 'top' ? 52 : 58)))
            await shotView('dock-esperto-cresce-' + tag + '-' + where, v, 90)
            await shotTop('dock-esperto-cresce-' + tag + '-' + where + '-topo', v, 90)
            // um clique no ícone continua sendo um clique
            await clearSent()
            await mouse('mousePressed', at[0], at[1], 'left', 1); await mouse('mouseReleased', at[0], at[1], 'left', 1)
            await sleep(200)
            console.log('  clique no ícone crescido abre o app:', ok((await sent('dockClick')).length === 1))
            // mouse sai do dock: tudo volta a 1 e a área volta ao normal
            await away(v, edge); await sleep(1200)
            const back = await scales()
            const bb = await lastBounds()
            console.log('  mouse fora: escalas todas 1:', ok(back.every((x) => x === 1)), '| área normal:', ok(bb.rects[0].h === 46 || bb.rects[0].h === 40))
          } finally {
            await resetView()
          }
        }
      }
      // movimento reduzido desliga o efeito
      const v = VIEWS.M
      try {
        console.log('== ícones que crescem: movimento reduzido')
        await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
        await loadDock(v, 'bottom', { apps: baseApps(), dockOver: { magnify: true } })
        await sleep(500)
        const at = await centerOf('.notch button[aria-label^="File Explorer"]')
        await mouse('mouseMoved', at[0], at[1]); await sleep(450)
        const sc = await scales()
        console.log('  com o Windows pedindo menos movimento: nenhum ícone cresce:', ok(sc.every((x) => x === 1)))
      } finally {
        await resetView()
      }
    },

    async 'dock-esperto-desligado'() {
      // As duas opções desligadas (padrão): o dock é o de hoje
      const v = VIEWS.M
      try {
        console.log('== opções desligadas: tudo igual a hoje')
        await loadDock(v, 'bottom', { apps: baseApps() })
        await sleep(1800)
        console.log('  sem faixa de acordar (o dock não esconde):', ok(!(await wakeStrip())))
        const bx = await baseBox()
        console.log('  dock dentro da janela:', JSON.stringify(bx), ok(bx.bottom <= bx.h))
        const at = await centerOf('.notch button[aria-label^="File Explorer"]')
        await mouse('mouseMoved', at[0], at[1]); await sleep(450)
        const sc = await scales()
        console.log('  nenhum ícone cresce:', ok(sc.every((x) => x === 1)))
        const bb = await lastBounds()
        console.log('  área clicável do dock do tamanho de sempre (a prévia de um app com janela é outra peça):', JSON.stringify(bb.rects[0]), ok(bb.rects[0].h === 46))
        const s = await strip()
        console.log('  sem "…":', ok(!s.more && s.apps.length === 6))
        await shotView('dock-esperto-desligado', v, 90)
        await ctx.dockCheck('dock-esperto desligado')
      } finally {
        await resetView()
      }
    },
  }
}
