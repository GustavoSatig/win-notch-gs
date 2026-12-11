// Cenas do preview: Notificações › Central dentro do notch (sino › Avisos › Windows): a lista das notificações pendentes na Central do Windows com
// ícone, nome do app, título, texto e hora; "Dispensar" (um item, um app, "Mostrar ocultas"), abrir o app, filtro vindo do selo do dock e do menu do app,
// motivos de pausa (Modo Jogo, tela cheia, ajuste desligado, erro), lista vazia, 100 itens com rolagem e a capacidade falsa (Linux).
// O preview não tem host: a cena manda o notifFeed que o host mandaria e confere o que a interface pede (notifFeedWatch, notifHide, notifOpen).
// Textos inventados (nenhum dado pessoal). Recebe os ajudantes de tools/preview.mjs.
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, mouse, click, clickText, shot, shotBottom, sleep, load, hoverOpen, dockLoad, dockCheck, SETTINGS, DOCK_SETTINGS, SESSIONS, pngIcon, baseApps } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  // Centro do primeiro elemento com esse texto; antes rola a lista até ele (item abaixo da dobra não recebe clique)
  const centerText = (text, sel = 'button') => evaluate(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}) && e.getBoundingClientRect().width); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const sentOf = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const caps = (map) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const save = (name, data) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'))
  const shotView = async (name, v, h) => save(name, (await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: v.h - h, width: v.w, height: h, scale: 1.5 } })).data)
  const say = (label, ok, extra = '') => console.log('  ' + (ok ? 'ok     ' : 'PROBLEMA ') + label + (extra ? ' | ' + extra : ''))

  // ---------- Dados inventados ----------
  const NOW = Date.now()
  const AGO = (min) => (min === null ? null : NOW - min * 60_000)
  const ITEM = (id, app, title, body, min) => ({ id: String(id), app, title, body, at: AGO(min) })
  const CLAUDE = 'Claude_pzs8sxrjxfjjc!Claude'
  const WHATS = '5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App'
  const OPERA = 'OperaSoftware.OperaGXWebBrowser.1781542159'
  const LONG_TITLE = 'Um título de notificação bem comprido que precisa ser cortado em uma linha só sem empurrar a hora para fora do painel do notch'
  const LONG_BODY = 'Um texto longo de exemplo, com várias frases, para ver como a tela corta em duas linhas e deixa o texto inteiro na dica. '.repeat(4)
  const APPS = [
    { id: CLAUDE, name: 'Claude', key: 'aumid:claude', startId: 'st-claude', icon: 'app:claude', count: 3 },
    { id: WHATS, name: 'WhatsApp', key: null, startId: 'st-whats', icon: 'app:spot', count: 3 },
    { id: OPERA, name: '', key: null, startId: null, icon: null, count: 3 },
  ]
  const ITEMS = [
    ITEM(120, CLAUDE, 'Claude terminou', 'A tarefa "revisar o layout do notch" terminou sem erros e os testes passaram.', 1),
    ITEM(119, WHATS, 'Maria (exemplo)', 'Oi! Você viu o arquivo que eu mandei hoje de manhã? Preciso de uma resposta antes do almoço.', 3),
    ITEM(118, WHATS, 'Grupo da família (exemplo)', 'João: bora combinar o fim de semana?', 14),
    ITEM(117, CLAUDE, 'Claude precisa de você', 'Posso rodar o comando npm run build neste projeto?', 40),
    ITEM(116, OPERA, LONG_TITLE, LONG_BODY, 190),
    ITEM(115, WHATS, 'Banco de exemplo', '', 26 * 60),
    ITEM(114, OPERA, '', '', null),
    ITEM(113, CLAUDE, 'Claude terminou', 'Resumo pronto.', 3 * 24 * 60),
    ITEM(112, OPERA, 'Atualização disponível', 'Reinicie o navegador para aplicar a atualização.', 5 * 24 * 60),
  ]
  const feed = (over = {}) => ({ type: 'notifFeed', available: true, items: ITEMS, apps: APPS, truncated: false, hidden: 0, ...over })
  const without = (...ids) => {
    const items = ITEMS.filter((i) => !ids.includes(i.id))
    const apps = APPS.map((a) => ({ ...a, count: items.filter((i) => i.app === a.id).length })).filter((a) => a.count > 0)
    return feed({ items, apps, hidden: ids.length })
  }
  const icons = async () => {
    await host({ type: 'image', key: 'app:claude', data: pngIcon('claude') })
    await host({ type: 'image', key: 'app:spot', data: pngIcon('spot') })
  }
  const many = (n) => {
    const apps = [{ id: CLAUDE, name: 'Claude', key: 'aumid:claude', startId: 'st-claude', icon: 'app:claude', count: n }]
    const items = Array.from({ length: n }, (_, i) => ITEM(900 - i, CLAUDE, 'Aviso ' + (i + 1), 'Texto de exemplo número ' + (i + 1), i + 1))
    return feed({ items, apps, truncated: true })
  }

  // Abre o notch (hover), clica no sino e na seção Windows; devolve o que a interface mandou ao host
  const openAvisos = async ({ clickWindows = true } = {}) => {
    let bell = null
    for (let i = 0; i < 4 && !bell; i++) { await hoverOpen(); bell = await center('button[title="Avisos"]') } // o primeiro hover depois de carregar às vezes não abre
    if (!bell) { console.log('  PROBLEMA o sino não apareceu'); return }
    await click(bell[0], bell[1]); await sleep(600)
    if (clickWindows) { await clickText('Windows'); await sleep(300) }
  }
  const panel = () => evaluate(`(() => {
    const nav = document.querySelector('nav[aria-label="Seção dos avisos"]');
    const ul = document.querySelector('section.card ul.notch-scroll');
    const groups = [...document.querySelectorAll('section.card ul.notch-scroll > li')].map((li) => li.querySelector('span.truncate')?.textContent ?? '');
    const rows = document.querySelectorAll('section.card ul.notch-scroll ul > li').length;
    return { nav: !!nav, tabs: nav ? [...nav.querySelectorAll('button')].map((b) => b.textContent.trim() + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')) : [], groups, rows, scroll: ul ? ul.scrollHeight + '/' + ul.clientHeight : null, text: (document.querySelector('section.card')?.textContent ?? '').replace(/\\s+/g, ' ').trim().slice(0, 140) };
  })()`)
  // Nada passa do fundo do painel nem das laterais do cartão, e a hora de cada item cabe na linha
  const cutCheck = async (name) => {
    const r = await evaluate(`(() => {
      const card = document.querySelector('section.card'); if (!card) return ['sem cartão'];
      const cb = card.getBoundingClientRect(); const out = [];
      const ul = card.querySelector('ul.notch-scroll');
      for (const li of card.querySelectorAll('ul ul > li')) {
        const btn = li.querySelector('button'); const t = [...li.querySelectorAll('span')].find((s) => s.className.includes('w-[68px]'));
        const lb = li.getBoundingClientRect();
        if (lb.right > cb.right + 0.5 || lb.left < cb.left - 0.5) out.push('item passa da lateral: ' + li.textContent.trim().slice(0, 30));
        if (t && t.getBoundingClientRect().right > lb.right + 0.5) out.push('hora passa do item: ' + t.textContent);
        if (t && t.scrollWidth > t.clientWidth + 1) out.push('hora cortada: ' + t.textContent);
        if (t && t.getBoundingClientRect().height > 18) out.push('hora em duas linhas: ' + t.textContent);
        const body = li.querySelector('.line-clamp-2'); if (body && body.getBoundingClientRect().height > 32) out.push('texto passa de 2 linhas: ' + body.textContent.slice(0, 20));
      }
      if (ul) { const ub = ul.getBoundingClientRect(); if (ub.bottom > cb.bottom + 0.5) out.push('lista passa do fundo do cartão'); }
      const nb = document.querySelector('.notch').getBoundingClientRect();
      if (cb.bottom > nb.bottom - 4) out.push('cartão encosta no fundo do notch: ' + Math.round(cb.bottom - nb.bottom));
      return out;
    })()`)
    say(name + ': sem cortes', r.length === 0, r.join(' ; '))
  }

  return {
    // Modo Notch: ligar a seção, ler, hover, dispensar, mostrar ocultas, abrir o app, sair
    async 'avisos-windows'() {
      await load({ settings: SETTINGS })
      await host(caps({ notifList: true, dockBadges: true }))
      await clearSent()
      await openAvisos({ clickWindows: false })
      const watch = await sentOf('notifFeedWatch')
      say('abrir os Avisos liga a leitura (notifFeedWatch on) uma vez', watch.length === 1 && watch[0].on === true, JSON.stringify(watch))
      await clickText('Windows'); await sleep(300)
      await shot('avisos-windows-1-lendo', 330)
      console.log('  lendo:', JSON.stringify(await panel()))
      await icons(); await host(feed()); await sleep(500)
      const p = await panel()
      console.log('  lista:', JSON.stringify(p))
      say('3 apps, 9 notificações, aba Windows marcada com o número', p.groups.length === 3 && p.rows === 9 && p.tabs.some((t) => /^Windows9\*$/.test(t)), JSON.stringify(p.tabs))
      await shot('avisos-windows-2-lista', 330)
      await cutCheck('lista')
      // hover num item: aparece o "×"
      const first = await center('section.card ul ul > li button')
      await mouse('mouseMoved', first[0], first[1]); await sleep(300)
      await shot('avisos-windows-3-hover', 330)
      // dispensar um item: o host recebe só o id
      await clearSent()
      const x = await center('section.card button[aria-label="Dispensar esta notificação"]')
      await mouse('mouseMoved', x[0] - 40, x[1]); await sleep(150)
      await click(x[0], x[1]); await sleep(300)
      const hide = await sentOf('notifHide')
      say('"×" pede só o id do item (notifHide hide ids)', hide.length === 1 && hide[0].action === 'hide' && Array.isArray(hide[0].ids) && hide[0].ids.length === 1 && /^\d+$/.test(hide[0].ids[0]) && !('app' in hide[0]), JSON.stringify(hide))
      // o host responde sem o item e com uma oculta
      await host(without('120')); await sleep(400)
      await shot('avisos-windows-4-ocultas', 330)
      await cutCheck('com ocultas')
      const footer = await evaluate(`[...document.querySelectorAll('section.card button')].map((b) => b.textContent.trim()).filter((t) => t.startsWith('Mostrar ocultas'))`)
      say('rodapé "Mostrar ocultas (1)"', footer.join() === 'Mostrar ocultas (1)', JSON.stringify(footer))
      await clearSent()
      await clickText('Mostrar ocultas'); await sleep(300)
      const restore = await sentOf('notifHide')
      say('"Mostrar ocultas" manda restore e nada mais', restore.length === 1 && restore[0].action === 'restore' && !('ids' in restore[0]) && !('app' in restore[0]), JSON.stringify(restore))
      await host(feed()); await sleep(300)
      // dispensar todas de um app
      await clearSent()
      const all = await centerText('Dispensar todas')
      await click(all[0], all[1]); await sleep(300)
      const byApp = await sentOf('notifHide')
      say('"Dispensar todas" manda o id do app (notifHide hide app)', byApp.length === 1 && byApp[0].action === 'hide' && byApp[0].app === CLAUDE && !('ids' in byApp[0]), JSON.stringify(byApp))
      // clicar numa notificação abre o app e fecha o painel
      await clearSent()
      const row = await centerText('Maria (exemplo)', 'section.card ul ul > li button')
      await click(row[0], row[1]); await sleep(500)
      const opened = await sentOf('notifOpen')
      say('clicar na notificação manda notifOpen com o id do app', opened.length === 1 && opened[0].app === WHATS, JSON.stringify(opened))
      say('o painel dos Avisos fecha depois de abrir o app', !(await panel()).nav)
      const off = await sentOf('notifFeedWatch')
      say('fechar os Avisos desliga a leitura (notifFeedWatch on false)', off.length === 1 && off[0].on === false, JSON.stringify(off))
      // reabre: a lista antiga não aparece (o host a esqueceu); volta para "Lendo..." até a resposta
      await openAvisos({ clickWindows: true })
      say('ao reabrir não sobra lista antiga (volta a "Lendo")', (await panel()).text.startsWith('Lendo as notificações'), (await panel()).text.slice(0, 50))
    },

    // Os estados sem lista: vazia, Modo Jogo, tela cheia, ajuste desligado, erro, truncada com 100 itens
    async 'avisos-windows-estados'() {
      await load({ settings: SETTINGS })
      await host(caps({ notifList: true, dockBadges: true }))
      await openAvisos()
      await host(feed({ items: [], apps: [] })); await sleep(300)
      say('lista vazia: mensagem própria', (await panel()).text === 'Nenhuma notificação pendente no Windows.', (await panel()).text)
      await shot('avisos-windows-5-vazia', 330)
      for (const [reason, name, pattern] of [['game', 'avisos-windows-6-jogo', /Modo Jogo/], ['fullscreen', 'avisos-windows-6b-tela-cheia', /tela cheia/], ['off', 'avisos-windows-6c-desligada', /Ajustes › Dock/], ['error', 'avisos-windows-6d-erro', /Não consegui ler/]]) {
        await host({ type: 'notifFeed', available: false, reason, items: ITEMS, apps: APPS, truncated: true, hidden: 4 }); await sleep(300)
        const p = await panel()
        say('pausa "' + reason + '": mensagem certa, nenhum texto de notificação na tela', pattern.test(p.text) && !p.text.includes('Maria') && p.rows === 0, p.text.slice(0, 80))
        if (reason === 'game' || reason === 'error') await shot(name, 330)
      }
      // 100 itens: rolagem na lista, rodapé "Mostrando as 100 mais novas", sem cortar
      await host(many(100)); await sleep(500)
      const p = await panel()
      const [sh, ch] = (p.scroll || '0/0').split('/').map(Number)
      say('100 itens: a lista rola (conteúdo maior que a área) e o rodapé avisa o limite', sh > ch && /Mostrando as 100 mais novas/.test(await evaluate(`document.querySelector('section.card').textContent`)), p.scroll + ' linhas=' + p.rows)
      await shotView('avisos-windows-7-cem', { w: VW, h: VH }, 330) // sem o shot(): numa lista que rola ele aponta como "cortado" o que só está abaixo da dobra
      await cutCheck('100 itens')
      // mensagens ruins são ignoradas: a lista de agora continua na tela
      await host({ type: 'notifFeed', available: true, items: 'lixo', apps: [] }); await host({ type: 'notifFeed' }); await host({ type: 'notifFeed', available: true, items: [null, 3, { id: 'x' }], apps: [{ id: 5 }] })
      await sleep(300)
      const q = await panel()
      say('mensagem mal formada é ignorada; item e app inválidos saem sem derrubar a tela', q.rows === 100 || q.rows === 0, 'linhas=' + q.rows)
    },

    // Capacidade falsa (Linux ou host sem a lista): a seção Windows não existe e nada é pedido ao host
    async 'avisos-windows-sem-capacidade'() {
      await load({ settings: SETTINGS })
      await host(caps({ notifList: false, dockBadges: false }))
      await clearSent()
      await openAvisos({ clickWindows: false })
      const p = await panel()
      const asked = await sentOf('notifFeedWatch')
      say('Avisos abertos (seção do notch, vazia)', /Nenhum aviso por enquanto/.test(p.text), p.text.slice(0, 60))
      say('sem a capacidade: sem o seletor Notch | Windows e sem pedir leitura ao host', !p.nav && asked.length === 0, JSON.stringify({ nav: p.nav, asked: asked.length }))
      await shot('avisos-windows-8-sem-capacidade', 330)
    },

    // Modo Dock: selo do app abre a lista já filtrada; menu do app tem "Notificações (N)"; "Ver todas" tira o filtro
    async 'avisos-windows-dock'() {
      for (const [size, view] of Object.entries(VIEWS)) {
        await setView(view)
        try {
          const lower = size.toLowerCase()
          await dockLoad({ apps: baseApps() })
          await host(caps({ notifList: true, dockBadges: true }))
          await host({ type: 'dockBadges', counts: { 'aumid:claude': 3, 'aumid:vscode': 2 } }); await sleep(400)
          await mouse('mouseMoved', 5, 5); await sleep(300)
          // o selo do Claude (3 notificações do Windows) é um botão
          const badges = await evaluate(`[...document.querySelectorAll('[data-notif-badge]')].map((b) => b.closest('button').getAttribute('aria-label').split(' · ')[0] + '=' + b.textContent.trim())`)
          say('dock ' + size + ': os selos com notificação do Windows são botões', badges.join() === 'Claude=3,Visual Studio Code=2', JSON.stringify(badges))
          await clearSent()
          const b = await center('button[aria-label^="Claude"] [data-notif-badge]')
          await click(b[0], b[1]); await sleep(600)
          say('dock ' + size + ': clicar no selo não alterna a janela do app', (await sentOf('dockAction')).length === 0, JSON.stringify(await sentOf('dockAction')))
          const watch = await sentOf('notifFeedWatch')
          say('dock ' + size + ': o selo abre os Avisos e liga a leitura', watch.length === 1 && watch[0].on === true, JSON.stringify(watch))
          await icons(); await host(feed()); await sleep(500)
          const p = await panel()
          const chip = await evaluate(`document.querySelector('section.card').parentElement.textContent`)
          say('dock ' + size + ': já na seção Windows, só o Claude, com "Ver todas"', p.tabs.some((t) => t.startsWith('Windows') && t.endsWith('*')) && p.groups.join() === 'Claude' && /Só Claude/.test(chip) && /Ver todas/.test(chip), JSON.stringify({ tabs: p.tabs, groups: p.groups }))
          await shotView('avisos-windows-dock-filtro-' + lower, view, view.h)
          await dockCheck('avisos-windows-dock ' + size + ' (filtro)')
          await clickText('Ver todas'); await sleep(300)
          say('dock ' + size + ': "Ver todas" mostra os 3 apps', (await panel()).groups.length === 3, JSON.stringify((await panel()).groups))
          await shotView('avisos-windows-dock-todas-' + lower, view, view.h)
          await cutCheck('dock ' + size)
          // menu do app (botão direito): "Notificações (3)" abre a mesma lista filtrada
          await dockLoad({ apps: baseApps() })
          await host(caps({ notifList: true, dockBadges: true }))
          await host({ type: 'dockBadges', counts: { 'aumid:claude': 3 } }); await sleep(400)
          await mouse('mouseMoved', 5, 5); await sleep(300)
          const slot = await center('button[aria-label^="Claude"]')
          await click(slot[0] - 10, slot[1] + 8, 'right'); await sleep(600)
          const pill = await evaluate(`[...document.querySelectorAll('button')].map((b) => b.textContent.trim()).filter((t) => t.startsWith('Notificações'))`)
          say('dock ' + size + ': o menu do app tem "Notificações (3)"', pill.join() === 'Notificações (3)', JSON.stringify(pill))
          await shotView('avisos-windows-dock-menu-' + lower, view, view.h)
          await dockCheck('avisos-windows-dock ' + size + ' (menu do app)')
          await clickText('Notificações ('); await sleep(600)
          await host(feed()); await sleep(400)
          const q = await panel()
          say('dock ' + size + ': "Notificações (3)" abre os Avisos filtrados no Claude', q.groups.join() === 'Claude', JSON.stringify(q.groups))
          // app sem notificação do Windows: o menu não mostra o botão
          await dockLoad({ apps: baseApps() })
          await host(caps({ notifList: true, dockBadges: true }))
          await host({ type: 'dockBadges', counts: { 'aumid:claude': 3 } }); await sleep(400)
          await mouse('mouseMoved', 5, 5); await sleep(300)
          const calc = await center('button[title^="Calculator"]')
          await click(calc[0], calc[1], 'right'); await sleep(600)
          const none = await evaluate(`[...document.querySelectorAll('button')].map((b) => b.textContent.trim()).filter((t) => t.startsWith('Notificações'))`)
          say('dock ' + size + ': app sem notificação não tem o botão no menu', none.length === 0, JSON.stringify(none))
          // capacidade falsa: o selo volta a ser só um número (nada de botão)
          await dockLoad({ apps: baseApps() })
          await host(caps({ notifList: false, dockBadges: true }))
          await host({ type: 'dockBadges', counts: { 'aumid:claude': 3 } }); await sleep(400)
          await mouse('mouseMoved', 5, 5); await sleep(300)
          say('dock ' + size + ': sem a capacidade o selo não é botão', (await evaluate(`document.querySelectorAll('[data-notif-badge]').length`)) === 0)
        } finally { await resetView() }
      }
    },
  }
}
