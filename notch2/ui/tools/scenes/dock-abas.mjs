// Cenas do preview: abas do navegador (Opera GX) na prévia do dock (Dock › Abas do navegador na prévia). PREVIEW_SLOT=214.
// O preview não tem host: as cenas conferem o que a interface PEDE (dockTabs, dockTabOpen, dockThumbs) e empurram as respostas que o host mandaria (dockTabsList).
// Confere: a coluna à direita das miniaturas (ou da lista), nada cortado (a coluna dentro do cartão e o cartão dentro da janela e da região clicável),
// um dockTabs só por abertura, a aba ativa visível quando há muitas, grupos por janela na ordem da prévia, o que some sem espaço (3 janelas em G),
// as miniaturas saindo antes das caixas novas quando as abas chegam tarde, o clique (dockTabOpen antes de fechar a prévia e dockTabs com key vazia depois),
// tudo igual a hoje sem resposta, com resposta velha, com o ajuste desligado, sem a capacidade, em Modo Jogo e em chamada, e a linha dos Ajustes.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365 (zoom 1,15). Títulos inventados.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=214 node tools/preview.mjs <pasta-saida> dock-abas-uma,dock-abas-muitas,dock-abas-duas-janelas,dock-abas-lista,dock-abas-chegam-tarde,dock-abas-clique,dock-abas-nada,dock-abas-topo-e-dois,dock-abas-ajustes
export default function scenes(ctx) {
  const { fs, path, OUT, VH, call, evaluate, host, mouse, click, clickText, openAjustes, sleep, load, dockPage, SETTINGS, SESSIONS, DOCK_SETTINGS, pngIcon, W, dApp, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const KEY = 'exe:c:\\opera\\opera.exe'
  const LABEL = 'Opera GX'
  const ICONS = ['claude', 'vscode', 'calc', 'explorer', 'studio']
  const BASE_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const TOP_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'dock', edgeGap: 0, edge: 'top' }
  const IDLE = [SESSIONS[1]]
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, openFirst: true, tray: false, trayMenu: true, autoHide: false, magnify: false, browserTabs: true }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const caps = (map) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const shotView = async (name, v, h, edge = 'bottom', cdp = call) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: edge === 'top' ? 0 : v.h - h, width: v.w, height: h, scale: 1.5 } })).data, 'base64'))

  // Opera GX no dock (troca a Calculadora, que não tem janela) com as janelas pedidas
  const opera = (windows) => dApp(KEY, LABEL, 'explorer', { pinned: true, pinId: 'o', windows })
  const appsWith = (windows) => baseApps().map((a) => (a.key === 'aumid:calc' ? opera(windows) : a))
  const wins = (n) => Array.from({ length: n }, (_, i) => W('o' + (i + 1), `Janela do navegador ${i + 1}`))
  const tabs = (prefix, n, active = 0) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}-${i + 1}`, title: `${prefix.toUpperCase()} aba de teste número ${i + 1} com um título comprido para ver a reticência`, active: i === active }))
  const tabsWin = (id, prefix, n, active = 0, more = 0) => ({ id, tabs: tabs(prefix, n, active), more })

  // O que uma superfície (a página principal ou, em "Os dois", a janela do dock) mostra
  const probe = (ev) =>
    ev(`(() => {
      const c = document.querySelector('[data-part="card"]');
      const card = c ? (() => { const r = c.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height } })() : null;
      const col = document.querySelector('[data-peek-tabs]');
      const cr = col ? col.getBoundingClientRect() : null;
      const rows = col ? [...col.querySelectorAll('button')].map((b) => { const r = b.getBoundingClientRect(); return { t: r.top, b: r.bottom, h: r.height, cur: b.hasAttribute('aria-current'), text: b.textContent.trim() } }) : [];
      const slots = [...document.querySelectorAll('[data-thumb-slot]')].map((e) => { const r = e.getBoundingClientRect(); return { id: e.dataset.thumbSlot, x: r.x, y: r.y, w: r.width, h: r.height } });
      return {
        card, tiles: slots.length, tilesRight: slots.length ? Math.max(...slots.map((s) => s.x + s.w)) : null, win: { w: innerWidth, h: innerHeight },
        col: cr ? { l: cr.left, t: cr.top, r: cr.right, b: cr.bottom, w: cr.width, scrollH: col.scrollHeight, clientH: col.clientHeight, scrollTop: col.scrollTop, rows, labels: [...col.querySelectorAll('p')].map((p) => p.textContent.trim()), activeCount: rows.filter((r) => r.cur).length } : null,
        listTitleRight: (() => { const s = [...document.querySelectorAll('[data-part="card"] span')].find((e) => e.textContent.trim() === ${JSON.stringify(LABEL)}); return s ? s.getBoundingClientRect().right : null })(),
      };
    })()`)
  const inside = (p, q) => q.l >= p.l - 0.5 && q.r <= p.r + 0.5 && q.t >= p.t - 0.5 && q.b <= p.b + 0.5

  async function loadDock(v, { edge = 'bottom', settings = null, apps = appsWith(wins(1)), capMap = { browserTabs: true, dockThumbs: true } } = {}) {
    await setView(v)
    const base = { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: edge === 'top' ? 'top' : 'bottom' } }
    await load({ settings: settings ?? base, placement: edge === 'top' ? TOP_PLACEMENT : BASE_PLACEMENT, sessions: IDLE })
    await host(caps(capMap))
    await host({ type: 'dock', apps, foreground: null })
    await host(STATUS)
    for (const a of ICONS) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(900)
    await mouse('mouseMoved', 5, edge === 'top' ? v.h - 5 : 5); await sleep(300)
  }
  const center = (ev, label) => ev(`(() => { const b = document.querySelector('button[aria-label^="${label}"]'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  // Para o mouse no ícone e espera a prévia abrir e parar (o cartão anima até o tamanho final)
  async function hover(v, { edge = 'bottom', wait = 1100, ev = evaluate, mv = mouse } = {}) {
    await mv('mouseMoved', 5, edge === 'top' ? v.h - 5 : 5); await sleep(300)
    const pos = await center(ev, LABEL)
    await mv('mouseMoved', pos[0], edge === 'top' ? 200 : 400); await sleep(60)
    await mv('mouseMoved', pos[0], pos[1]); await sleep(wait)
    return pos
  }
  const asked = async () => (await sent('dockTabs')).filter((m) => m.key)
  const closes = async () => (await sent('dockTabs')).filter((m) => m.key === '')
  const reply = async (windows, over = {}) => {
    const req = (await asked()).slice(-1)[0]
    if (!req) return null
    await host({ type: 'dockTabsList', key: req.key, seq: req.seq, windows, ...over })
    return req
  }
  const region = (ev = evaluate) => ev(`(() => { const b = window.__sent.filter((m) => m.type === 'bounds').slice(-1)[0]; return b && b.rects ? b.rects : null })()`)

  // Confere a coluna: dentro do cartão, à direita das miniaturas (ou da lista), cartão dentro da janela
  function checkColumn(name, p, { rows, tilesLeftOf = true } = {}) {
    const good = p.col && p.card && inside(p.card, p.col) && p.card.r <= p.win.w - 30 + 0.5 && p.card.l >= -0.5 && p.col.w > 0
    const right = !tilesLeftOf || p.tilesRight === null || p.tilesRight <= p.col.l + 0.5
    const count = rows === undefined || (p.col && p.col.rows.length === rows)
    console.log(' ', name + ':', ok(good && right && count && p.col.rows.every((r) => Math.abs(r.h - 24) < 0.6)), JSON.stringify({ card: p.card && { w: Math.round(p.card.w), h: Math.round(p.card.h) }, coluna: p.col && { l: Math.round(p.col.l), r: Math.round(p.col.r), linhas: p.col.rows.length, ativas: p.col.activeCount }, miniaturasAte: p.tilesRight && Math.round(p.tilesRight) }))
  }

  return {
    // 1 janela, 6 abas, em M e G: coluna à direita, nada cortado, um dockTabs só
    async 'dock-abas-uma'() {
      for (const [name, v] of Object.entries(VIEWS)) {
        try {
          await loadDock(v)
          await clearSent()
          await hover(v, { wait: 900 })
          const requests = await asked()
          console.log(`== ${name}: um dockTabs com chave e seq por abertura:`, ok(requests.length === 1 && requests[0].key === KEY && Number.isInteger(requests[0].seq)), JSON.stringify(requests))
          const before = await probe(evaluate)
          console.log(`  antes da resposta: sem coluna, cartão de hoje (1 bloco, 184 x 149):`, ok(!before.col && before.card && Math.abs(before.card.w - 184) < 1 && Math.abs(before.card.h - 149) < 1), JSON.stringify(before.card && { w: before.card.w, h: before.card.h }))
          await reply([tabsWin('o1', 'a', 6, 2)])
          await sleep(1200)
          const p = await probe(evaluate)
          checkColumn(`${name} depois da resposta`, p, { rows: 6 })
          console.log(`  ${name} cartão alargou 240 px (184 → 424) e continua com 149 de altura; 1 ativa, visível na coluna:`, ok(p.card && Math.abs(p.card.w - 424) < 1.5 && Math.abs(p.card.h - 149) < 1 && p.col.activeCount === 1 && p.col.rows.filter((x) => x.cur).every((x) => x.t >= p.col.t - 1 && x.b <= p.col.b + 1)))
          const reg = await region()
          console.log(`  ${name} cartão dentro da última região clicável mandada ao host:`, ok(reg && reg.some((r) => p.card.l >= r.x - 0.5 && p.card.t >= r.y - 0.5 && p.card.r <= r.x + r.w + 0.5 && p.card.b <= r.y + r.h + 0.5)))
          console.log(`  ${name} ainda um dockTabs com chave (a resposta não pede de novo):`, ok((await asked()).length === 1))
          await shotView(`dock-abas-uma-${name}`, v, 240)
        } finally { await resetView() }
      }
    },

    // 30 abas: a coluna rola, a ativa fica visível e o "e mais N abas" aparece
    async 'dock-abas-muitas'() {
      const v = VIEWS.M
      try {
        await loadDock(v)
        await clearSent()
        await hover(v, { wait: 900 })
        await reply([tabsWin('o1', 'm', 30, 22, 5)])
        await sleep(1200)
        const p = await probe(evaluate)
        checkColumn('30 abas', p, { rows: 30 })
        const active = p.col.rows.find((r) => r.cur)
        console.log('  a coluna rola (conteúdo maior que a coluna) e o cartão não cresce (149):', ok(p.col.scrollH > p.col.clientH + 10 && Math.abs(p.card.h - 149) < 1), JSON.stringify({ conteudo: p.col.scrollH, coluna: p.col.clientH }))
        console.log('  a aba ativa (a 23ª) já está visível dentro da coluna, rolada sozinha:', ok(active && active.t >= p.col.t - 1 && active.b <= p.col.b + 1 && p.col.scrollTop > 0), JSON.stringify({ rolou: Math.round(p.col.scrollTop) }))
        console.log('  "e mais 5 abas" no fim da coluna:', ok(p.col.labels.includes('e mais 5 abas')), JSON.stringify(p.col.labels))
        console.log('  o cartão da prévia não rolou (só a coluna):', ok(await evaluate(`(() => { const c = document.querySelector('[data-part="card"]'); return c.scrollTop === 0 })()`)))
        await shotView('dock-abas-muitas', v, 240)
      } finally { await resetView() }
    },

    // Duas janelas: grupos na ordem da prévia; em G cabe com 2 e some com 3; em M cabe com 3
    async 'dock-abas-duas-janelas'() {
      try {
        await loadDock(VIEWS.M, { apps: appsWith(wins(2)) })
        await clearSent()
        await hover(VIEWS.M, { wait: 900 })
        await reply([tabsWin('o2', 'b', 3), tabsWin('o1', 'a', 4, 1)]) // a resposta vem na ordem trocada: a tela segue a ordem da prévia
        await sleep(1200)
        let p = await probe(evaluate)
        checkColumn('M com 2 janelas', p, { rows: 7 })
        console.log('  grupos "Janela 1 · 4 abas" e "Janela 2 · 3 abas", na ordem das janelas do app:', ok(JSON.stringify(p.col.labels) === JSON.stringify(['Janela 1 · 4 abas', 'Janela 2 · 3 abas'])), JSON.stringify(p.col.labels))
        console.log('  a primeira linha é da janela 1 (aba A):', ok(p.col.rows[0].text.startsWith('A aba')), p.col.rows[0].text.slice(0, 12))
        await shotView('dock-abas-duas-janelas-M', VIEWS.M, 240)
        // M com 3 janelas: ainda cabe
        await loadDock(VIEWS.M, { apps: appsWith(wins(3)) })
        await clearSent()
        await hover(VIEWS.M, { wait: 900 })
        await reply([tabsWin('o1', 'a', 2), tabsWin('o2', 'b', 2), tabsWin('o3', 'c', 2)])
        await sleep(1200)
        p = await probe(evaluate)
        checkColumn('M com 3 janelas', p, { rows: 6 })
        // G com 2 janelas: cabe
        await loadDock(VIEWS.G, { apps: appsWith(wins(2)) })
        await clearSent()
        await hover(VIEWS.G, { wait: 900 })
        await reply([tabsWin('o1', 'a', 4, 1), tabsWin('o2', 'b', 3)])
        await sleep(1200)
        p = await probe(evaluate)
        checkColumn('G com 2 janelas', p, { rows: 7 })
        await shotView('dock-abas-duas-janelas-G', VIEWS.G, 240)
        // G com 3 janelas: sem espaço na largura, a prévia fica como hoje (sem coluna, mesmo cartão de 3 blocos)
        await loadDock(VIEWS.G, { apps: appsWith(wins(3)) })
        await clearSent()
        await hover(VIEWS.G, { wait: 900 })
        await reply([tabsWin('o1', 'a', 4, 1), tabsWin('o2', 'b', 3), tabsWin('o3', 'c', 2)])
        await sleep(1200)
        p = await probe(evaluate)
        console.log('  G com 3 janelas: sem coluna e o cartão de hoje (3 blocos, 536 x 149):', ok(!p.col && p.card && Math.abs(p.card.w - 536) < 1.5 && Math.abs(p.card.h - 149) < 1 && p.tiles === 3), JSON.stringify(p.card && { w: p.card.w, h: p.card.h, blocos: p.tiles }))
        await shotView('dock-abas-duas-janelas-G3', VIEWS.G, 240)
      } finally { await resetView() }
    },

    // Miniaturas desligadas: a lista à esquerda e a coluna à direita
    async 'dock-abas-lista'() {
      const v = VIEWS.M
      try {
        await loadDock(v, { apps: appsWith(wins(2)), settings: { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, thumbnails: false } } })
        await clearSent()
        await hover(v, { wait: 900 })
        await reply([tabsWin('o1', 'a', 5, 0), tabsWin('o2', 'b', 2)])
        await sleep(1200)
        const p = await probe(evaluate)
        checkColumn('lista + coluna', p, { rows: 7, tilesLeftOf: false })
        console.log('  sem blocos de miniatura, o nome do app fica à esquerda da coluna e o cartão tem 320 + 240 de largura:', ok(p.tiles === 0 && p.listTitleRight !== null && p.listTitleRight <= p.col.l && Math.abs(p.card.w - 560) < 1.5), JSON.stringify({ largura: p.card && Math.round(p.card.w), tituloAte: p.listTitleRight && Math.round(p.listTitleRight), colunaDe: p.col && Math.round(p.col.l) }))
        console.log('  nenhum dockThumbs com caixa (miniaturas desligadas):', ok(!(await sent('dockThumbs')).some((m) => m.items.length > 0)))
        await shotView('dock-abas-lista', v, 240)
      } finally { await resetView() }
    },

    // As abas chegam 400 ms depois: dockThumbs manda [] antes de as caixas novas saírem
    async 'dock-abas-chegam-tarde'() {
      const v = VIEWS.M
      try {
        await loadDock(v, { apps: appsWith(wins(2)) })
        await clearSent()
        await hover(v, { wait: 1100 })
        const first = (await sent('dockThumbs')).map((m) => m.items.length)
        console.log('  com o cartão parado as miniaturas foram pedidas (2 caixas):', ok(first.length > 0 && first[first.length - 1] === 2), JSON.stringify(first))
        await clearSent()
        await sleep(400)
        // as abas chegam: a requisição foi limpa pelo clearSent, então responde com o último seq conhecido
        await host({ type: 'dockTabsList', key: KEY, seq: 1, windows: [tabsWin('o1', 'a', 4, 1), tabsWin('o2', 'b', 3)] })
        await sleep(60)
        const early = (await sent('dockThumbs')).map((m) => m.items.length)
        console.log('  logo que as abas chegam (cartão alargando): saiu [] e nenhuma caixa nova ainda:', ok(early.length >= 1 && early.every((n) => n === 0)), JSON.stringify(early))
        await sleep(1300)
        const seq = (await sent('dockThumbs')).map((m) => m.items.length)
        const firstZero = seq.indexOf(0)
        const firstBoxes = seq.findIndex((n) => n > 0)
        console.log('  depois de parar: as caixas voltam (2), sempre depois de um []:', ok(firstZero >= 0 && firstBoxes > firstZero && seq[seq.length - 1] === 2), JSON.stringify(seq))
        const p = await probe(evaluate)
        const last = (await sent('dockThumbs')).slice(-1)[0]
        const same = last && p.card && last.items.length === 2 && last.items.every((it) => it.x >= p.card.l && it.y >= p.card.t && it.x + it.w <= p.card.r && it.y + it.h <= p.card.b && it.x + it.w <= p.col.l + 0.5)
        console.log('  as caixas novas ficam dentro do cartão e à esquerda da coluna:', ok(Boolean(same)))
        checkColumn('coluna que chegou tarde', p, { rows: 7 })
        await shotView('dock-abas-chegam-tarde', v, 240)
      } finally { await resetView() }
    },

    // Clique: um dockTabOpen, a prévia fecha, e depois dockTabs com key vazia
    async 'dock-abas-clique'() {
      const v = VIEWS.M
      try {
        await loadDock(v, { apps: appsWith(wins(2)) })
        await clearSent()
        await hover(v, { wait: 900 })
        await reply([tabsWin('o1', 'a', 4, 1), tabsWin('o2', 'b', 3)])
        await sleep(1200)
        // a 2ª aba da janela 2 pode estar fora da parte visível da coluna: rola até ela antes de clicar
        await evaluate(`[...document.querySelectorAll('[data-peek-tabs] button')][5].scrollIntoView({ block: 'center' })`)
        await sleep(200)
        const p = await probe(evaluate)
        const row = p.col.rows[5]
        const cx = (p.col.l + p.col.r) / 2, cy = (row.t + row.b) / 2
        console.log('  a linha clicada está dentro da coluna visível:', ok(row.t >= p.col.t - 0.5 && row.b <= p.col.b + 0.5))
        await clearSent()
        await click(cx, cy)
        await sleep(900)
        const order = await evaluate(`window.__sent.filter((m) => m.type === 'dockTabOpen' || m.type === 'dockTabs').map((m) => m.type + ':' + (m.key === '' ? '(vazia)' : m.key ? 'app' : '') + (m.id ? ':' + m.id : ''))`)
        const opens = await sent('dockTabOpen')
        console.log('  um dockTabOpen só, com a chave do app e o id da aba clicada (a 2ª da janela 2 = b-2):', ok(opens.length === 1 && opens[0].key === KEY && opens[0].id === 'b-2'), JSON.stringify(opens))
        console.log('  a prévia fechou (nenhum cartão):', ok(!(await probe(evaluate)).card))
        console.log('  depois do dockTabOpen vem o dockTabs com key vazia (o host esquece a lista):', ok(order[0] === 'dockTabOpen:app:b-2' && order.includes('dockTabs:(vazia)') && order.indexOf('dockTabs:(vazia)') > 0), JSON.stringify(order))
        // o botão do meio não faz nada: a prévia continua e nada é mandado
        await hover(v, { wait: 900 })
        await reply([tabsWin('o1', 'a', 4, 1), tabsWin('o2', 'b', 3)])
        await sleep(1200)
        await evaluate(`[...document.querySelectorAll('[data-peek-tabs] button')][2].scrollIntoView({ block: 'center' })`)
        await sleep(200)
        const q = await probe(evaluate)
        await clearSent()
        await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: (q.col.l + q.col.r) / 2, y: (q.col.rows[2].t + q.col.rows[2].b) / 2, button: 'none', buttons: 0 })
        await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: (q.col.l + q.col.r) / 2, y: (q.col.rows[2].t + q.col.rows[2].b) / 2, button: 'middle', buttons: 4, clickCount: 1 })
        await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: (q.col.l + q.col.r) / 2, y: (q.col.rows[2].t + q.col.rows[2].b) / 2, button: 'middle', buttons: 0, clickCount: 1 })
        await sleep(500)
        console.log('  botão do meio na aba: nada é mandado e a prévia continua:', ok((await sent('dockTabOpen')).length === 0 && (await sent('dockWindow')).length === 0 && (await probe(evaluate)).card !== null))
      } finally { await resetView() }
    },

    // Sem resposta, resposta velha, outro app, ajuste desligado, sem a capacidade, Modo Jogo e em chamada: a prévia é a de hoje
    async 'dock-abas-nada'() {
      const v = VIEWS.M
      try {
        // referência: o host antigo (sem a capacidade) mostra a prévia de hoje: 2 blocos
        await loadDock(v, { apps: appsWith(wins(2)), capMap: { dockThumbs: true } })
        await clearSent()
        await hover(v, { wait: 900 })
        const base = await probe(evaluate)
        const baseline = base.card && { w: Math.round(base.card.w), h: Math.round(base.card.h) }
        console.log('  referência de hoje (capacidade ausente): 2 blocos de 360 x 149, nenhum dockTabs com chave:', ok(baseline && baseline.w === 360 && baseline.h === 149 && (await asked()).length === 0), JSON.stringify(baseline))
        await reply([tabsWin('o1', 'a', 3)]).catch(() => null)
        await host({ type: 'dockTabsList', key: KEY, seq: 1, windows: [tabsWin('o1', 'a', 3)] })
        await sleep(900)
        const ignored = await probe(evaluate)
        console.log('  capacidade ausente: mesmo uma resposta solta não vira coluna:', ok(!ignored.col && Math.round(ignored.card.w) === baseline.w))
        const same = (p) => p.card && !p.col && Math.round(p.card.w) === baseline.w && Math.round(p.card.h) === baseline.h

        // sem resposta nenhuma
        await loadDock(v, { apps: appsWith(wins(2)) })
        await clearSent()
        await hover(v, { wait: 1400 })
        let p = await probe(evaluate)
        console.log('  sem resposta (pedido feito, host mudo): prévia de hoje:', ok(same(p) && (await asked()).length === 1))

        // resposta com seq velho e com chave de outro app
        await loadDock(v, { apps: appsWith(wins(2)) })
        await clearSent()
        await hover(v, { wait: 900 })
        const req = (await asked())[0]
        await host({ type: 'dockTabsList', key: KEY, seq: req.seq - 1, windows: [tabsWin('o1', 'a', 3)] })
        await host({ type: 'dockTabsList', key: 'exe:c:\\outro.exe', seq: req.seq, windows: [tabsWin('o1', 'a', 3)] })
        await host({ type: 'dockTabsList', key: KEY, seq: req.seq, windows: 'lixo' })
        await sleep(900)
        p = await probe(evaluate)
        console.log('  seq velho, chave de outro app e lista com lixo: prévia de hoje:', ok(same(p)))

        // ajuste desligado, capacidade ausente, Modo Jogo e em chamada: nenhum dockTabs com chave
        const off = { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, browserTabs: false } }
        const cases = [
          ['ajuste desligado', { settings: off, capMap: { browserTabs: true, dockThumbs: true } }],
          ['capacidade ausente (host antigo)', { capMap: { dockThumbs: true } }],
          ['capacidade falsa (Linux)', { capMap: { browserTabs: false, dockThumbs: true } }],
          ['Modo Jogo', { capMap: { browserTabs: true, dockThumbs: true }, game: true }],
          ['em chamada', { capMap: { browserTabs: true, dockThumbs: true, privacyUse: true }, call: true }],
        ]
        for (const [name, c] of cases) {
          await loadDock(v, { apps: appsWith(wins(2)), capMap: c.capMap, settings: c.settings })
          if (c.game) await host({ type: 'game', on: true })
          if (c.call) await host({ type: 'privacy', mic: [{ name: 'Discord', icon: null }], cam: [] })
          await sleep(300)
          await clearSent()
          await hover(v, { wait: 900 })
          await host({ type: 'dockTabsList', key: KEY, seq: 1, windows: [tabsWin('o1', 'a', 3)] })
          await sleep(700)
          p = await probe(evaluate)
          const calls = await asked()
          const tilesOk = c.game ? p.card !== null : p.card && Math.round(p.card.h) === 149 // em Modo Jogo a prévia é a lista
          console.log(' ', name + ': prévia de hoje e nenhum dockTabs com chave:', ok(p.card && !p.col && calls.length === 0 && tilesOk), JSON.stringify({ pedidos: calls.length, coluna: Boolean(p.col), cartao: p.card && { w: Math.round(p.card.w), h: Math.round(p.card.h) } }))
          if (c.call) await shotView('dock-abas-nada-chamada', v, 240)
        }
      } finally { await resetView() }
    },

    // Dock no topo e "Os dois": a coluna aparece igual (no topo, o cartão abre abaixo do dock)
    async 'dock-abas-topo-e-dois'() {
      const v = VIEWS.M
      try {
        await loadDock(v, { edge: 'top', apps: appsWith(wins(2)) })
        await clearSent()
        await hover(v, { edge: 'top', wait: 900 })
        await reply([tabsWin('o1', 'a', 4, 1), tabsWin('o2', 'b', 3)])
        await sleep(1200)
        const p = await probe(evaluate)
        checkColumn('dock no topo', p, { rows: 7 })
        console.log('  no topo o cartão abre abaixo do dock (começa abaixo de 30 px):', ok(p.card && p.card.t >= 30), JSON.stringify(p.card && { topo: Math.round(p.card.t) }))
        await shotView('dock-abas-topo', v, 240, 'top')

        // "Os dois": o dock fica na segunda janela (popup); os pedidos e as respostas passam pela página principal
        await setView(v)
        const settings = { ...SETTINGS, layout: 'both', variant: { notch: 'neko', dock: 'neko' }, openPanel: 'hover', usageAlerts: { on: false, levels: [50, 75, 90, 95] }, dock: { ...DOCK_SETTINGS.dock, thumbnails: true, browserTabs: true } }
        await load({ settings, sessions: IDLE, placement: { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 } })
        await host(caps({ dockWindow: true, browserTabs: true, dockThumbs: true }))
        await host({ type: 'dock', apps: appsWith(wins(2)), foreground: null })
        await host(STATUS)
        for (const a of ICONS) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
        await mouse('mouseMoved', 5, VH - 5)
        await host({ type: 'dockWindow', state: 'ready' })
        await sleep(1200)
        const dp = await dockPage()
        console.log('  Os dois: a janela do dock existe:', ok(Boolean(dp)))
        if (!dp) return
        await clearSent()
        await hover(v, { wait: 900, ev: dp.evaluate, mv: dp.mouse })
        const req = (await asked())[0]
        console.log('  Os dois: um dockTabs com chave e seq saiu da janela do dock:', ok(Boolean(req) && req.key === KEY && (await asked()).length === 1), JSON.stringify(req))
        await host({ type: 'dockTabsList', key: KEY, seq: req.seq, windows: [tabsWin('o1', 'a', 4, 1), tabsWin('o2', 'b', 3)] })
        await sleep(1300)
        const d = await probe(dp.evaluate)
        checkColumn('Os dois (janela do dock)', d, { rows: 7 })
        console.log('  Os dois: nada na página principal (só o dock mostra a coluna):', ok((await probe(evaluate)).col === null))
        await dp.shot('dock-abas-os-dois')
      } finally { await resetView() }
    },

    // Ajustes › Dock: a linha nova em M e G sem corte; clicar salva só browserTabs
    async 'dock-abas-ajustes'() {
      for (const [name, v] of Object.entries(VIEWS)) {
        try {
          await setView(v)
          const settings = { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK } }
          await load({ settings, sessions: IDLE, placement: BASE_PLACEMENT })
          await host(caps({ dockThumbs: true, dockBadges: true, browserTabs: true, tray: true, trayMenu: true })); await sleep(200)
          await openAjustes(); await sleep(500)
          await clickText('Dock', '[class*="grid-cols-[120px"] > nav > button'); await sleep(400)
          const row = () => evaluate(`(() => { const e = document.querySelector('[data-setting="dock.browserTabs"]'); if (!e) return null; return { text: e.textContent.replace(/\\s+/g, ' ').trim(), title: e.title, on: e.getAttribute('aria-checked') } })()`)
          const r = await row()
          console.log(`== ${name}: a linha existe, ligada, com o rótulo e o detalhe no tooltip (linha compacta):`, ok(r && r.on === 'true' && r.text.includes('Abas do navegador') && r.title === 'Opera GX: na prévia, só na tela'), JSON.stringify(r))
          const clip = await evaluate(`(() => {
            const card = document.querySelector('[data-part="card"]').getBoundingClientRect(); const out = [];
            for (const sec of document.querySelectorAll('[data-part="card"] section.card')) {
              const sb = sec.getBoundingClientRect();
              if (sec.scrollHeight > sec.clientHeight + 1) out.push('coluna rola: ' + (sec.getAttribute('aria-label') || '') + ' ' + sec.scrollHeight + ' > ' + sec.clientHeight);
              for (const e of sec.querySelectorAll('*')) {
                const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
                if (r.bottom > sb.bottom - 2) out.push('passa da coluna: ' + (e.textContent || e.tagName).trim().slice(0, 30));
                if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 40));
              }
              if (sb.bottom > card.bottom - 6) out.push('coluna passa do cartão: ' + Math.round(sb.bottom - card.bottom));
            }
            const row = document.querySelector('[data-setting="dock.browserTabs"]'); const rb = row ? row.getBoundingClientRect() : null; const sec = row ? row.closest('section') : null;
            return { out: [...new Set(out)].slice(0, 10), linha: rb && sec ? { fundo: Math.round(rb.bottom), colunaAte: Math.round(sec.getBoundingClientRect().bottom) } : null };
          })()`)
          console.log(`  ${name}: nada cortado nem rolando nos cartões do Dock:`, ok(clip.out.length === 0), JSON.stringify(clip))
          await shotView(`dock-abas-ajustes-${name}`, v, v.h, 'top')
          await clearSent()
          const pos = await evaluate(`(() => { const e = document.querySelector('[data-setting="dock.browserTabs"]'); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
          await click(pos[0], pos[1]); await sleep(400)
          const save = (await sent('notchConfigSave')).slice(-1)[0]
          const want = { ...DOCK, browserTabs: false }
          const diff = save ? Object.keys(want).filter((k) => JSON.stringify(save.dock[k]) !== JSON.stringify(want[k])) : ['sem mensagem']
          console.log(`  ${name}: clicar salva browserTabs = false e mais nada do dock mudou:`, ok(save && save.dock.browserTabs === false && diff.length === 0), JSON.stringify({ browserTabs: save && save.dock.browserTabs, diferencas: diff }))
          // sem a capacidade (Linux): a linha não existe
          await host(caps({ dockThumbs: true, dockBadges: true, browserTabs: false })); await sleep(400)
          console.log(`  ${name}: sem a capacidade a linha some:`, ok((await row()) === null))
        } finally { await resetView() }
      }
    },
  }
}
