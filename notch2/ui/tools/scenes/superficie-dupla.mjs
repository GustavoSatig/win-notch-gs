// Cena (slot 183) do Notch e Dock › Cada coisa no seu lugar (parte 2 de 6): em "Os dois" cada cartão aparece na janela dele.
// Casos (em partes, rodar uma por vez): `superficie-dupla` (pedido do Claude em cima com o menu de app embaixo, um painel só, Win duas vezes,
// Esc com campo de texto no dock) e `superficie-dupla-parado` (o que ainda redesenha em cada janela com tudo parado).
// Rodar: PREVIEW_SLOT=183 NOTCH_DIST=<build> node tools/preview.mjs <pasta> superficie-dupla
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { evaluate, host, mouse, load, sleep, dockPage, pngIcon, baseApps, SETTINGS, SESSIONS, DOCK_SETTINGS, VH, iso } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const IDLE = [SESSIONS[1]]
  const PERMISSION = { id: 'r1', sessao: 's1', projeto: 'note-setup', ferramenta: 'Bash', titulo: 'Rodar comando', alvo: 'npm run build && npm run lint', tipo: 'bash', criado: iso(1000) }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const CAPS = { type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { dockWindow: true } }
  const settings = {
    ...SETTINGS,
    layout: 'both',
    variant: { notch: 'neko', dock: 'neko' },
    openPanel: 'hover',
    usageAlerts: { on: false, levels: [50, 75, 90, 95] },
    dock: { ...DOCK_SETTINGS.dock },
  }
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')

  async function start() {
    await load({ settings, sessions: IDLE, placement: NOTCH_PLACEMENT })
    await host(CAPS)
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
    for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await mouse('mouseMoved', 5, VH - 5)
    await host({ type: 'dockWindow', state: 'ready' })
    await sleep(1200)
    return dockPage()
  }

  // Cartões abertos em cada janela: quantos `.notch[data-part="card"]` e o texto deles
  const CARDS = `(() => ({ cards: [...document.querySelectorAll('.notch[data-part="card"]')].map((c) => (c.textContent || '').trim().slice(0, 40)), panel: Boolean(document.querySelector('[data-panel], header button[aria-label="Ajustes"]')) }))()`
  // Na página principal o notch é uma ilha só: painel aberto = data-open; pedido do Claude = o texto do cartão
  const mainCards = () =>
    evaluate(`(() => { const n = document.querySelector('.notch'); const t = (n?.textContent || '').trim(); return { cards: n?.getAttribute('data-open') === 'true' ? ['painel'] : /Rodar comando/.test(t) ? ['pedido'] : [] } })()`)
  const dockCards = (dp) => dp.evaluate(CARDS)
  const key = (dp, k) => dp.call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k === 'Escape' ? 'Escape' : k }).then(() => dp.call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k === 'Escape' ? 'Escape' : k }))
  const centerOf = (dp, sel) => dp.evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); const r = b?.getBoundingClientRect(); return r ? [r.x + r.width / 2, r.y + r.height / 2] : null })()`)

  const WATCH = `(() => new Promise((resolve) => {
        let n = 0; const kinds = {};
        const mo = new MutationObserver((list) => { for (const m of list) { n++; const t = m.target.nodeType === 3 ? m.target.parentElement : m.target; const k = (t?.getAttribute?.('data-part') || t?.className?.toString?.().slice(0, 30) || t?.tagName || '?') + ':' + m.type + (m.attributeName ? '/' + m.attributeName : ''); kinds[k] = (kinds[k] || 0) + 1 } });
        mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
        setTimeout(() => { mo.disconnect(); const anims = document.getAnimations().filter((a) => a.playState === 'running').length; resolve({ mutations: n, running: anims, top: Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 5) }) }, 4000);
      }))()`

  return {
    // Só notch e Só dock parados: a base para comparar com "Os dois" (a mesma medição, uma página só)
    async 'superficie-dupla-base'() {
      for (const layout of ['notch', 'dock']) {
        await load({ settings: { ...settings, layout, variant: { notch: 'strip', dock: 'full' } }, sessions: IDLE, placement: { ...NOTCH_PLACEMENT, layout } })
        await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })
        await host({ type: 'dock', apps: baseApps(), foreground: null })
        await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
        await host({ type: 'system', ...ctx.SYSTEM })
        await mouse('mouseMoved', 5, VH - 5); await sleep(3000)
        const r = await evaluate(WATCH)
        console.log('  Só ' + layout + ', 4 s parado: mutações', r.mutations, '· animações vivas', r.running, JSON.stringify(r.top))
        console.log('    texto:', JSON.stringify(await evaluate(`document.body.innerText.replace(/\\s+/g, ' ').slice(0, 160)`)))
      }
    },

    async 'superficie-dupla'() {
      console.log('== 1) pedido do Claude em cima, menu de app embaixo, ao mesmo tempo')
      const dp = await start()
      if (!dp) { console.log('  janela do dock existe: ERRADO'); return }
      let pos = await centerOf(dp, 'button[aria-label^="Calculator"]')
      await dp.click(pos[0], pos[1], 'right'); await sleep(700)
      let mc = await mainCards(); let dc = await dockCards(dp)
      console.log('  menu do app abre no dock, nada em cima:', ok(dc.cards.length === 1 && mc.cards.length === 0), JSON.stringify({ main: mc.cards, dock: dc.cards }))
      await host({ type: 'claude', sessions: IDLE, requests: [PERMISSION], limit: null }); await sleep(900)
      mc = await mainCards(); dc = await dockCards(dp)
      console.log('  o pedido aparece em cima e o menu do app continua no dock:', ok(mc.cards[0] === 'pedido'), JSON.stringify({ main: mc.cards, dock: dc.cards }))
      console.log('  o menu do dock não foi trocado pelo pedido:', ok(dc.cards.length === 1))
      await ctx.shot('superficie-dupla-1-notch', 220)
      await dp.shot('superficie-dupla-1-dock')
      await host({ type: 'claude', sessions: IDLE, requests: [], limit: null }); await sleep(600)
      await dp.mouse('mouseMoved', 5, 5); await sleep(900)

      console.log('== 2) um painel só: no dock, depois em cima')
      pos = await centerOf(dp, 'button[aria-label="Abrir o painel"]')
      await clearSent()
      if (pos) { await dp.click(pos[0], pos[1]); await sleep(900) }
      mc = await mainCards(); dc = await dockCards(dp)
      console.log('  Neko do dock abre o painel só no dock:', ok(dc.cards.length === 1 && mc.cards.length === 0), JSON.stringify({ main: mc.cards.length, dock: dc.cards.length }))
      const panelMsgs = await sent('panel')
      console.log('  mensagens panel levam surface "dock":', ok(panelMsgs.length >= 1 && panelMsgs.some((m) => m.open === true && m.surface === 'dock')), JSON.stringify(panelMsgs))
      await clearSent()
      await host({ type: 'shellOpen', part: 'notices' }); await sleep(900)
      mc = await mainCards(); dc = await dockCards(dp)
      console.log('  Win+N (avisos) fecha o do dock e abre em cima:', ok(mc.cards.length === 1 && dc.cards.length === 0), JSON.stringify({ main: mc.cards.length, dock: dc.cards.length }))
      const swap = await sent('panel')
      console.log('  o dock recebeu panel open:false e o notch open:true:', ok(swap.some((m) => m.surface === 'dock' && m.open === false) && swap.some((m) => m.surface !== 'dock' && m.open === true)), JSON.stringify(swap))
      await ctx.shot('superficie-dupla-2-notch', 420)

      console.log('== 3) Win duas vezes (abre no dock e a segunda fecha)')
      await host({ type: 'shellOpen', part: 'apps' }); await sleep(900)
      mc = await mainCards(); dc = await dockCards(dp)
      console.log('  Win abre os apps no dock, sem painel em cima:', ok(dc.cards.length === 1 && mc.cards.length === 0), JSON.stringify({ main: mc.cards.length, dock: dc.cards.length }))
      const kb = await sent('keyboard')
      console.log('  keyboard on com surface "dock":', ok(kb.some((m) => m.on === true && m.surface === 'dock')), JSON.stringify(kb.slice(-3)))
      await dp.shot('superficie-dupla-3-dock')
      await host({ type: 'shellOpen', part: 'apps' }); await sleep(900)
      mc = await mainCards(); dc = await dockCards(dp)
      console.log('  Win de novo fecha:', ok(dc.cards.length === 0 && mc.cards.length === 0), JSON.stringify({ main: mc.cards.length, dock: dc.cards.length }))
    },

    async 'superficie-dupla-esc'() {
      console.log('== 4) Esc com campo de texto no dock')
      const dp = await start()
      if (!dp) { console.log('  janela do dock existe: ERRADO'); return }
      await host({ type: 'shellOpen', part: 'apps' }); await sleep(900)
      let dc = await dockCards(dp)
      console.log('  Win abre os apps no dock:', ok(dc.cards.length === 1), JSON.stringify(dc.cards))
      const inp = await dp.evaluate(`(() => { const i = document.querySelector('.notch[data-part="card"] input'); if (!i) return null; i.focus(); return { tag: document.activeElement?.tagName, typing: document.activeElement === i } })()`)
      console.log('  há um campo de busca e o foco entra nele (documento do dock):', ok(Boolean(inp?.typing)), JSON.stringify(inp))
      await clearSent()
      await key(dp, 'Escape'); await sleep(800)
      dc = await dockCards(dp)
      const kb = await sent('keyboard')
      console.log('  1º Esc: sai do campo ou fecha o painel (não deixa o teclado preso):', ok(dc.cards.length === 0), JSON.stringify({ cards: dc.cards.length, kb }))
      if (dc.cards.length) { await key(dp, 'Escape'); await sleep(800); dc = await dockCards(dp) }
      console.log('  Esc fecha o painel do dock:', ok(dc.cards.length === 0), JSON.stringify(dc.cards))
      const last = (await sent('keyboard')).pop()
      console.log('  a janela do dock não fica com o teclado ligado (último keyboard: on false, surface dock):', ok(!last || (last.on === false && last.surface === 'dock')), JSON.stringify(last))
    },

    // O que ainda redesenha em cada janela com tudo parado (sem mouse, sem aviso): mutações do DOM e animações vivas em 4 s
    async 'superficie-dupla-parado'() {
      console.log('== 5) o que redesenha em cada janela com tudo parado')
      const dp = await start()
      if (!dp) { console.log('  janela do dock existe: ERRADO'); return }
      await host({ type: 'system', ...ctx.SYSTEM }); await sleep(3000) // deixa o dock terminar de se assentar
      const [mainR, dockR] = await Promise.all([evaluate(WATCH), dp.evaluate(WATCH)])
      console.log('  janela do notch, 4 s parada: mutações', mainR.mutations, '· animações vivas', mainR.running, JSON.stringify(mainR.top))
      console.log('  janela do dock, 4 s parada: mutações', dockR.mutations, '· animações vivas', dockR.running, JSON.stringify(dockR.top))
      const txt = {
        main: await evaluate(`document.body.innerText.replace(/\\s+/g, ' ').slice(0, 160)`),
        dock: await dp.evaluate(`document.body.innerText.replace(/\\s+/g, ' ').slice(0, 160)`),
      }
      const who = await dp.evaluate(`(() => new Promise((resolve) => {
        const seen = new Map();
        const mo = new MutationObserver((list) => { for (const m of list) { const e = m.target; const id = (e.outerHTML || '').slice(0, 90); const cur = seen.get(id) || { n: 0, last: '' }; cur.n++; cur.last = (e.getAttribute('style') || '').slice(0, 120); seen.set(id, cur) } });
        mo.observe(document.body, { subtree: true, attributes: true });
        setTimeout(() => { mo.disconnect(); resolve([...seen.entries()].slice(0, 4)) }, 3000);
      }))()`)
      console.log('  quem muda no dock:', JSON.stringify(who))
      console.log('  texto no notch:', JSON.stringify(txt.main))
      console.log('  texto no dock:', JSON.stringify(txt.dock))
      console.log('  o dock não tem relógio, CPU/RAM nem uso:', ok(!/\d{1,2}:\d{2}/.test(txt.dock) && !/CPU|RAM/i.test(txt.dock)))
    },
  }
}
