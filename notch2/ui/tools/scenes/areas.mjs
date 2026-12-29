// Cenas do preview: Notch › Áreas de trabalho virtuais (o controle "‹ 2/3 ›"). PREVIEW_SLOT=274.
// O preview não tem host: a cena manda a capacidade `virtualDesktops`, o estado `virtualDesktops` e confere o que a interface desenha e manda de volta (`virtualDesktopStep`).
// O nome da área existe só aqui (exemplos inventados). Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=274 node tools/preview.mjs <pasta-saida> areas-uma,areas-dock,areas-pontas,areas-clique,areas-bloqueada,areas-notch,areas-painel,areas-previa
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, clickText, sleep, load, dockLoad, dockPage, hoverOpen, openAjustes, pngIcon, baseApps, manyApps, SETTINGS, SESSIONS, DOCK_SETTINGS, VW, VH } = ctx

  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const IDLE = [SESSIONS[1]]
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const caps = (map) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const desk = (index, count, name = null, blocked = null) => ({ type: 'virtualDesktops', index, count, name, blocked })
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
  const setBackground = (r, g, b) => call('Emulation.setDefaultBackgroundColorOverride', { color: { r, g, b, a: 1 } })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const shotBottom = async (name, v, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: v.h - h, width: v.w, height: h, scale: 1.5 } })).data, 'base64'))
  const shotTop = async (name, v, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: h, scale: 1.5 } })).data, 'base64'))
  // Duas capturas do mesmo estado: com o fundo claro e com o escuro em volta (o painel é escuro nos dois)
  async function shotThemes(name, take) {
    await setBackground(236, 238, 242); await sleep(200)
    await take(name + '-claro')
    await setBackground(40, 44, 52); await sleep(200)
    await take(name + '-escuro')
  }
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const press = async (sel) => {
    const at = await center(sel)
    if (!at) { console.log('  não achei:', sel); return false }
    await click(at[0], at[1]); await sleep(450)
    return true
  }
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const exists = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const away = (v) => mouse('mouseMoved', 5, v.h - 5)

  // O controle como a tela o vê (em qualquer documento: a página principal ou a janela do dock)
  const PROBE = `(() => {
    const all = [...document.querySelectorAll('[data-desktop-switcher]')];
    const e = all[0];
    return {
      count: all.length,
      text: e ? e.querySelector('[data-desktop-number]').textContent.replace(/\\s+/g, '') : null,
      title: e ? e.title : null,
      prev: e ? (e.querySelector('[data-desktop-step="prev"]') ? { disabled: e.querySelector('[data-desktop-step="prev"]').disabled, label: e.querySelector('[data-desktop-step="prev"]').getAttribute('aria-label') } : null) : null,
      next: e ? (e.querySelector('[data-desktop-step="next"]') ? { disabled: e.querySelector('[data-desktop-step="next"]').disabled, label: e.querySelector('[data-desktop-step="next"]').getAttribute('aria-label') } : null) : null,
      w: e ? Math.round(e.getBoundingClientRect().width) : 0,
      h: e ? Math.round(e.getBoundingClientRect().height) : 0,
      anim: e ? [e, ...e.querySelectorAll('*')].every((n) => getComputedStyle(n).animationName === 'none') : true,
    };
  })()`
  const probe = () => evaluate(PROBE)
  const dockCap = { virtualDesktops: true }

  // Só notch com o painel aberto por clique ou ao passar o mouse
  async function bootNotch(v, { openPanel = 'click', capMap = dockCap, state = desk(2, 3, 'Trabalho'), settings = {} } = {}) {
    await setView(v)
    await load({ settings: { ...SETTINGS, layout: 'notch', openPanel, ...settings }, sessions: IDLE, placement: NOTCH_PLACEMENT })
    await host(caps(capMap))
    if (state) await host(state)
    await away(v); await sleep(500)
  }
  // Só dock
  async function bootDock(v, { capMap = dockCap, state = desk(2, 3, 'Trabalho'), apps = baseApps() } = {}) {
    await setView(v)
    await dockLoad({ settings: DOCK_SETTINGS, apps })
    await host(caps(capMap))
    if (state) await host(state)
    await away(v); await sleep(600)
  }
  // Os dois: a faixa do notch na página principal e o dock na segunda janela (devolve a janela do dock)
  async function bootBoth(v, { capMap = { ...dockCap, dockWindow: true }, state = desk(2, 3, 'Trabalho') } = {}) {
    await setView(v)
    const settings = { ...SETTINGS, layout: 'both', variant: { notch: 'neko', dock: 'neko' }, openPanel: 'hover', usageAlerts: { on: false, levels: [50, 75, 90, 95] }, dock: { ...DOCK_SETTINGS.dock } }
    await load({ settings, sessions: IDLE, placement: NOTCH_PLACEMENT })
    await host(caps(capMap))
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
    for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    if (state) await host(state)
    await away(v)
    await host({ type: 'dockWindow', state: 'ready' })
    await sleep(1500)
    return dockPage()
  }
  // Dentro do notch: nada passando dos lados nem do fundo, e a altura do que está na linha do controle
  const fitRow = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
      for (const e of n.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (r.right > nb.right + 0.5 || r.left < nb.left - 0.5) out.push('lateral: ' + (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 40));
      }
      return [...new Set(out)].slice(0, 8);
    })()`)

  return {
    // Uma área só, ou capacidade ausente: nenhum controle (notch fechado, dock e painel)
    async 'areas-uma'() {
      try {
        const v = VIEWS.M
        console.log('== uma área só (count 1) e leitura ruim: nada aparece')
        for (const [label, state] of [['count 1', desk(1, 1)], ['0, 0', desk(0, 0)], ['índice fora', desk(5, 3)], ['lixo', { type: 'virtualDesktops', index: 'x', count: null }]]) {
          await bootNotch(v, { state, openPanel: 'click' })
          console.log(`  notch, ${label}: nenhum controle`, ok((await probe()).count === 0))
          await bootDock(v, { state })
          console.log(`  dock, ${label}: nenhum controle`, ok((await probe()).count === 0))
        }
        console.log('== capacidade ausente (host antigo, Linux): nada aparece mesmo com a mensagem')
        await bootNotch(v, { capMap: {}, state: desk(2, 3) })
        console.log('  notch sem a capacidade:', ok((await probe()).count === 0))
        await bootNotch(v, { capMap: { virtualDesktops: false }, state: desk(2, 3) })
        console.log('  notch com a capacidade false:', ok((await probe()).count === 0))
        await bootDock(v, { capMap: {}, state: desk(2, 3) })
        console.log('  dock sem a capacidade:', ok((await probe()).count === 0))
        await bootNotch(v, { capMap: {}, state: desk(2, 3), openPanel: 'hover' })
        await hoverOpen()
        console.log('  painel aberto sem a capacidade:', ok((await exists('header button[aria-label="Ajustes"]')) && (await probe()).count === 0))
        await shotFull('areas-uma-painel', v)
        console.log('== a segunda área aparece e a volta para uma área tira o controle')
        await bootDock(v, { state: desk(1, 1) })
        console.log('  dock com uma área:', ok((await probe()).count === 0))
        await host(desk(1, 2)); await sleep(300)
        console.log('  dock com duas áreas:', ok((await probe()).count === 1))
        await host(desk(1, 1)); await sleep(300)
        console.log('  de volta a uma área:', ok((await probe()).count === 0))
      } finally { await resetView() }
    },

    // Só dock e "Os dois" com 2, 3 e 12 áreas: uma vez no dock, dentro da largura máxima
    async 'areas-dock'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Só dock, tamanho ${size}`)
          await bootDock(v, { state: null, apps: manyApps(16) })
          const widthOf = () => evaluate(`Math.round(document.querySelector('.notch').getBoundingClientRect().width)`)
          const without = await widthOf()
          for (const [index, count, name] of [[1, 2, null], [2, 3, 'Trabalho'], [12, 12, 'Estudos e leitura']]) {
            await host(desk(index, count, name)); await sleep(500)
            const p = await probe()
            const w = await widthOf()
            console.log(`  ${index}/${count}: um controle com o número certo, largura do dock ${w} (sem o controle ${without}):`, ok(p.count === 1 && p.text === `${index}/${count}` && p.w <= 64 && w <= 820 && p.anim))
            await ctx.dockCheck(`  dock ${index}/${count}`)
            await shotBottom(`areas-dock-${size.toLowerCase()}-${count}`, v, 120)
          }
          await shotThemes(`areas-dock-${size.toLowerCase()}-12`, (name) => shotBottom(name, v, 120))
          const p = await probe()
          console.log('  controle com 12/12 cabe em 64 px:', ok(p.w <= 64), p.w, '| e dica:', JSON.stringify(p.title))
        }
        console.log('== Os dois: o controle fica no dock; a faixa do notch não tem')
        const v = VIEWS.M
        for (const [index, count] of [[2, 3], [12, 12]]) {
          const dp = await bootBoth(v, { state: desk(index, count, 'Casa') })
          console.log(`  ${index}/${count}: a janela do dock existe:`, ok(Boolean(dp)))
          if (!dp) continue
          const d = await dp.evaluate(PROBE)
          const dockW = await dp.evaluate(`Math.round(document.querySelector('.notch[data-part="base"]').getBoundingClientRect().width)`)
          console.log(`  ${index}/${count}: no dock uma vez com o número certo (largura ${dockW}):`, ok(d.count === 1 && d.text === `${index}/${count}` && dockW <= 900))
          console.log('  na faixa do notch (principal): nenhum controle:', ok((await probe()).count === 0))
          await dp.shot(`areas-dock-dois-${count}`)
        }
      } finally { await setBackground(40, 44, 52); await resetView() }
    },

    // Primeira e última área: a seta do lado certo fica desabilitada
    async 'areas-pontas'() {
      try {
        const v = VIEWS.M
        await bootDock(v, { state: desk(1, 3) })
        let p = await probe()
        console.log('  1/3: anterior desabilitada, próxima habilitada:', ok(p.prev?.disabled === true && p.next?.disabled === false), JSON.stringify([p.prev, p.next]))
        await shotBottom('areas-pontas-primeira', v, 120)
        await host(desk(2, 3)); await sleep(300)
        p = await probe()
        console.log('  2/3: as duas habilitadas:', ok(p.prev?.disabled === false && p.next?.disabled === false))
        await host(desk(3, 3)); await sleep(300)
        p = await probe()
        console.log('  3/3: anterior habilitada, próxima desabilitada:', ok(p.prev?.disabled === false && p.next?.disabled === true))
        await shotBottom('areas-pontas-ultima', v, 120)
        await clearSent()
        await press('[data-desktop-step="next"]')
        console.log('  clicar na seta desabilitada não manda nada:', ok((await sent('virtualDesktopStep')).length === 0))
        await host(desk(1, 2)); await sleep(300)
        p = await probe()
        console.log('  1/2: anterior desabilitada e próxima habilitada:', ok(p.prev?.disabled === true && p.next?.disabled === false))
        await host(desk(2, 2)); await sleep(300)
        p = await probe()
        console.log('  2/2: anterior habilitada e próxima desabilitada:', ok(p.prev?.disabled === false && p.next?.disabled === true))
        console.log('  rótulos das setas:', ok(p.prev?.label === 'Área de trabalho anterior' && p.next?.label === 'Próxima área de trabalho'), JSON.stringify([p.prev?.label, p.next?.label]))
        await shotThemes('areas-pontas', (name) => shotBottom(name, v, 120))
      } finally { await setBackground(40, 44, 52); await resetView() }
    },

    // Um clique = UM virtualDesktopStep; não abre o painel; o número só muda quando o host manda
    async 'areas-clique'() {
      try {
        const v = VIEWS.M
        console.log('== Só dock')
        await bootDock(v, { state: desk(2, 3, 'Trabalho') })
        await clearSent()
        await press('[data-desktop-step="next"]')
        let steps = await sent('virtualDesktopStep')
        console.log('  clique na seta próxima: um virtualDesktopStep next:', ok(steps.length === 1 && steps[0].dir === 'next'), JSON.stringify(steps))
        console.log('  o número continua 2/3 (a interface não adianta):', ok((await probe()).text === '2/3'))
        console.log('  o painel não abriu:', ok(!(await exists('header button[aria-label="Ajustes"]'))))
        await host(desk(3, 3, 'Casa')); await sleep(300)
        console.log('  o host mandou 3/3: o número muda e a dica ganha o nome novo:', ok((await probe()).text === '3/3' && (await probe()).title === 'Área de trabalho 3 de 3: Casa'))
        await clearSent()
        await press('[data-desktop-step="prev"]')
        steps = await sent('virtualDesktopStep')
        console.log('  clique na seta anterior: um virtualDesktopStep prev:', ok(steps.length === 1 && steps[0].dir === 'prev'))
        await clearSent()
        await press('[data-desktop-number]')
        console.log('  clique no número: nada é enviado e o painel não abre:', ok((await sent('virtualDesktopStep')).length === 0 && !(await exists('header button[aria-label="Ajustes"]'))))
        await clearSent()
        await host(desk(2, 3)); await sleep(300)
        await press('[data-desktop-step="next"]'); await press('[data-desktop-step="next"]')
        console.log('  dois cliques seguidos = dois pedidos (um por clique; o host é quem confere a ponta):', ok((await sent('virtualDesktopStep')).length === 2))

        console.log('== Só notch, painel por clique')
        await bootNotch(v, { openPanel: 'click', state: desk(2, 3) })
        await clearSent()
        await press('[data-desktop-step="prev"]')
        steps = await sent('virtualDesktopStep')
        console.log('  notch: um pedido prev e o painel não abriu:', ok(steps.length === 1 && steps[0].dir === 'prev' && !(await exists('header button[aria-label="Ajustes"]'))))
        await press('[data-desktop-number]')
        console.log('  notch: clicar no número não abre o painel:', ok(!(await exists('header button[aria-label="Ajustes"]'))))
        console.log('  o número só muda com a mensagem do host:', ok((await probe()).text === '2/3'))
        await host(desk(1, 3)); await sleep(300)
        console.log('  depois do host:', ok((await probe()).text === '1/3'))

        console.log('== Painel aberto: setas do cabeçalho')
        await bootNotch(v, { openPanel: 'hover', state: desk(2, 3) })
        await hoverOpen()
        await clearSent()
        await press('header [data-desktop-step="next"]')
        steps = await sent('virtualDesktopStep')
        console.log('  cabeçalho: um pedido next e o painel continua aberto:', ok(steps.length === 1 && steps[0].dir === 'next' && (await exists('header button[aria-label="Ajustes"]'))))
      } finally { await resetView() }
    },

    // Anti-cheat, Modo Jogo e tela cheia: só o número, sem setas, com o motivo na dica
    async 'areas-bloqueada'() {
      try {
        const v = VIEWS.M
        const WHY = { anticheat: 'com o anti-cheat aberto', game: 'no Modo Jogo', fullscreen: 'em tela cheia' }
        await bootDock(v, { state: desk(2, 3, 'Trabalho') })
        for (const reason of ['anticheat', 'game', 'fullscreen']) {
          await host(desk(2, 3, 'Trabalho', reason)); await sleep(300)
          const p = await probe()
          console.log(`  ${reason}: só o número, sem setas, dica com o motivo:`, ok(p.count === 1 && p.text === '2/3' && p.prev === null && p.next === null && p.title === `Área de trabalho 2 de 3: Trabalho · troca pausada ${WHY[reason]}`), JSON.stringify(p.title))
          await shotBottom(`areas-bloqueada-${reason}`, v, 120)
        }
        await host(desk(2, 3, 'Trabalho', null)); await sleep(300)
        console.log('  sem bloqueio as setas voltam:', ok((await probe()).next !== null))
        await host(desk(2, 3, null, 'anticheat')); await sleep(300)
        await shotThemes('areas-bloqueada', (name) => shotBottom(name, v, 120))
        console.log('== Só notch por clique, bloqueado')
        await bootNotch(v, { openPanel: 'click', state: desk(2, 3, null, 'game') })
        let p = await probe()
        console.log('  notch fechado bloqueado: só o número:', ok(p.count === 1 && p.prev === null && p.next === null))
        await bootNotch(v, { openPanel: 'hover', state: desk(2, 3, null, 'fullscreen') })
        await hoverOpen()
        p = await probe()
        console.log('  painel aberto bloqueado: só o número:', ok(p.count === 1 && p.prev === null && p.next === null))
        await shotFull('areas-bloqueada-painel', v)
      } finally { await setBackground(40, 44, 52); await resetView() }
    },

    // Só notch: por clique mostra as setas; ao passar o mouse mostra só o número (o painel cobriria o clique)
    async 'areas-notch'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Só notch, tamanho ${size}`)
          await bootNotch(v, { openPanel: 'click', state: desk(2, 3, 'Trabalho') })
          let p = await probe()
          console.log('  painel por clique: número e as duas setas:', ok(p.count === 1 && p.text === '2/3' && p.prev !== null && p.next !== null))
          console.log('  dentro do notch, sem corte:', ok((await fitRow()).length === 0), JSON.stringify(await fitRow()))
          await shotTop(`areas-notch-clique-${size.toLowerCase()}`, v, 70)
          await bootNotch(v, { openPanel: 'hover', state: desk(2, 3, 'Trabalho') })
          p = await probe()
          console.log('  painel ao passar o mouse: só o número, sem setas:', ok(p.count === 1 && p.text === '2/3' && p.prev === null && p.next === null))
          await shotTop(`areas-notch-passar-${size.toLowerCase()}`, v, 70)
          await bootNotch(v, { openPanel: 'click', state: desk(12, 12) })
          p = await probe()
          console.log('  12/12 por clique cabe em 64 px:', ok(p.w <= 64), p.w)
          await shotThemes(`areas-notch-12-${size.toLowerCase()}`, (name) => shotTop(name, v, 70))
        }
        console.log('== Os dois: a faixa do notch (principal) não tem o controle')
        const dp = await bootBoth(VIEWS.M, { state: desk(2, 3) })
        console.log('  principal sem controle e dock com:', ok((await probe()).count === 0 && Boolean(dp) && (await dp.evaluate(PROBE)).count === 1))
      } finally { await setBackground(40, 44, 52); await resetView() }
    },

    // Cabeçalho do painel em M e G, com a aba Controle em edição e "Tela vista" ligada: nada corta nem quebra linha
    async 'areas-painel'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Cabeçalho do painel, tamanho ${size}`)
          await bootNotch(v, { openPanel: 'hover', state: desk(12, 12, 'Estudos e leitura'), settings: { closed: { ...SETTINGS.closed, usage: true } } })
          await hoverOpen()
          await clickText('Controle', 'header button'); await sleep(300)
          // O cabeçalho do painel: o controle dentro dele, sem sobrepor nem quebrar linha, tudo alinhado ao centro e nenhum texto novo cortado (o que já cortava sem o controle fica de fora)
          const headerFit = () =>
            evaluate(`(() => {
              const h = document.querySelector('.notch header'); if (!h) return { missing: true };
              const hb = h.getBoundingClientRect(); const kids = [...h.querySelectorAll(':scope > *')].filter((e) => e.getBoundingClientRect().width > 0);
              const sorted = kids.map((e) => e.getBoundingClientRect()).sort((a, b) => a.left - b.left);
              const overlap = sorted.some((r, i) => i > 0 && r.left < sorted[i - 1].right - 1);
              const mid = hb.top + hb.height / 2;
              const aligned = kids.every((e) => { const r = e.getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - mid) <= 8 });
              const sw = h.querySelector('[data-desktop-switcher]');
              const swb = sw?.getBoundingClientRect();
              const trunc = [...h.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis').map((e) => e.textContent.trim().slice(0, 40));
              return { h: Math.round(hb.height), items: kids.length, overlap, aligned, switcher: !!sw, oneLine: swb ? swb.height <= 24 : null, swInside: swb ? swb.left >= hb.left - 1 && swb.right <= hb.right + 1 : null, scrollsOver: h.scrollWidth > h.clientWidth + 1, trunc };
            })()`)
          const check = async (tag) => {
            await host(caps({})); await sleep(250)
            const base = await headerFit()
            await host(caps(dockCap)); await sleep(300)
            const f = await headerFit()
            const fresh = f.missing ? [] : f.trunc.filter((t) => !base.trunc.includes(t))
            const clean = !f.missing && f.switcher && f.swInside && f.oneLine && !f.overlap && f.aligned && !f.scrollsOver && fresh.length === 0 && f.h === base.h
            console.log(`  ${tag}:`, ok(clean), JSON.stringify({ ...f, trunc: undefined }), fresh.length ? 'CORTE NOVO ' + fresh.join(' | ') : '', base.trunc.length ? '(já cortava sem o controle: ' + base.trunc.join(' | ') + ')' : '')
          }
          await check('aba Controle, com o uso na cabeça')
          await shotFull(`areas-painel-controle-${size.toLowerCase()}`, v)
          await host({ type: 'screenShare', on: true, until: Date.now() + 271e3, screen: 0 }); await sleep(400)
          await check('com "Tela vista" ligada')
          await shotFull(`areas-painel-tela-${size.toLowerCase()}`, v)
          await press('[data-part="control-edit"]'); await sleep(300)
          console.log('  em edição:', ok(await exists('[data-part="control-edit"][aria-pressed="true"]')))
          await check('em edição + "Tela vista"')
          await shotThemes(`areas-painel-edicao-${size.toLowerCase()}`, (name) => shotFull(name, v))
          await press('header [data-desktop-step="prev"]')
          console.log('  seta do cabeçalho em edição manda o pedido e não sai da edição:', ok((await sent('virtualDesktopStep')).length >= 1 && (await exists('[data-part="control-edit"][aria-pressed="true"]'))))
          await host({ type: 'screenShare', on: false })
        }
      } finally { await setBackground(40, 44, 52); await resetView() }
    },

    // Prévia dos Ajustes (Aparência › O que aparece): desenha o notch e o dock de verdade, mas sem o controle
    async 'areas-previa'() {
      try {
        for (const layout of ['notch', 'dock', 'both']) {
          const v = VIEWS.M
          console.log(`== Prévia dos Ajustes, modo ${layout}`)
          await setView(v)
          await load({ settings: { ...SETTINGS, layout, variant: { notch: 'strip', dock: 'full' }, openPanel: 'hover', dock: { ...DOCK_SETTINGS.dock } }, sessions: IDLE, placement: NOTCH_PLACEMENT })
          await host(caps({ ...dockCap, dockWindow: true }))
          await host(desk(2, 3, 'Trabalho'))
          await openAjustes(); await sleep(500)
          await clickText('Aparência', 'nav button, aside button'); await sleep(600)
          const preview = await exists('[data-surface-preview]')
          const inPreview = await evaluate(`document.querySelectorAll('[data-surface-preview] [data-desktop-switcher]').length`)
          console.log('  a prévia existe e não tem o controle:', ok(preview && inPreview === 0), JSON.stringify({ preview, inPreview }))
          const outside = await evaluate(`document.querySelectorAll('[data-desktop-switcher]:not([data-surface-preview] *)').length`)
          console.log('  (o controle de verdade segue no cabeçalho do painel):', ok(outside >= 1), outside)
          await shotFull(`areas-previa-${layout}`, v)
        }
      } finally { await resetView() }
    },
  }
}
