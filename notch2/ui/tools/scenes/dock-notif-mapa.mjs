// Cenas do preview: mapa manual de notificações por app (linha "Notificações por app ›" com a pílula âmbar, e a folha).
// Imita a cena dock-notificacoes-ajustes: o preview não tem host, então a cena confere o que a interface manda (__sent) e injeta o dockNotifList
// que o host mandaria. Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365. Recebe os ajudantes de tools/preview.mjs.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, sleep, load, SETTINGS, SESSIONS, pngIcon } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const caps = (map) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const shotFull = async (name, v) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const esc = async () => {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await sleep(300)
  }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')

  const FOREST = { background: { color: '#132219', top: '#050A07', moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: true, color: 'mood', strength: 'medium' } }
  const forestStyle = { dockSameAsNotch: true, notch: FOREST, dock: FOREST, limitOnEdge: true }
  const dockSettings = (extra = {}) => ({ ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true }, ...extra })
  const placement = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6 }

  const KEYS = { claude: 'aumid:claude', vscode: 'aumid:vscode', calc: 'aumid:calc', explorer: 'aumid:explorer', studio: 'aumid:studio' }
  const targets = [
    { key: KEYS.claude, name: 'Claude', icon: 'app:claude' },
    { key: KEYS.vscode, name: 'Visual Studio Code', icon: 'app:vscode' },
    { key: KEYS.calc, name: 'Calculator', icon: 'app:calc' },
    { key: KEYS.explorer, name: 'File Explorer', icon: 'app:explorer' },
    { key: KEYS.studio, name: 'Android Studio', icon: 'app:studio' },
  ]
  const WHATS = '5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App'
  const SKETCH = 'Microsoft.ScreenSketch_8wekyb3d8bbwe!App'
  const NONAME = 'Algum.App.Sem.Nome.Do.Registro.1781542159'
  // Os 4 estados, mais "fora do dock agora" e um app sem nome (mostra o id)
  const apps = [
    { id: WHATS, name: 'WhatsApp', count: 3, state: 'unmatched', target: null, pinnable: true },
    { id: SKETCH, name: 'Captura de tela', count: 2, state: 'unmatched', target: null },
    { id: NONAME, name: '', count: 1, state: 'unmatched', target: null },
    { id: 'Claude_pzs8sxrjxfjjc!Claude', name: 'Claude', count: 1, state: 'auto', target: KEYS.claude },
    { id: 'Spotify.desktop.client', name: 'Spotify', count: 4, state: 'mapped', target: KEYS.explorer },
    { id: 'Nome.Muito.Comprido.Para.Ver.Se.Corta.Direito.Na.Linha.Do.App', name: 'Aplicativo com um nome bem comprido para conferir o corte', count: 120, state: 'mapped', target: 'exe:c:\\sumiu\\app.exe' },
    { id: 'Windows.SystemToast.Updates', name: 'Atualizações', count: 0, state: 'forgotten', target: null },
  ]
  const list = (over = {}) => ({ type: 'dockNotifList', available: true, full: false, apps, targets, ...over })

  const open = async (v, settings, map = { dockThumbs: true, dockBadges: true }) => {
    await setView(v)
    await load({ settings, sessions: [SESSIONS[1]], placement })
    await host(caps(map)); await sleep(200)
    await click(v.w / 2, v.h - 20, 'right'); await sleep(500)
    await clickText('Ajustes'); await sleep(500)
    await clickText('Dock', '[class*="grid-cols-[120px"] > nav > button'); await sleep(300)
    for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
  }
  const centerOf = (expr) => evaluate(`(() => { const b = ${expr}; if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const clickEl = async (expr, label) => {
    const p = await centerOf(expr)
    if (!p) { console.log('  não achei:', label); return false }
    await click(p[0], p[1]); await sleep(350)
    return true
  }
  const LINK = `document.querySelector('[data-setting="dock.notifApps"]')`
  const linkInfo = () => evaluate(`(() => { const e = document.querySelector('[data-setting="dock.notifApps"]'); if (!e) return null; const r = e.getBoundingClientRect(); const sel = document.querySelector('[data-setting="dock.notifications"]').getBoundingClientRect(); return { text: e.textContent.replace(/\\s+/g, ' ').trim(), gapBelowSelo: Math.round(r.top - sel.bottom), h: Math.round(r.height) } })()`)
  const sheetHead = () => evaluate(`(() => { const s = document.querySelector('[data-panel-sheet]'); if (!s) return null; const btns = [...s.querySelectorAll('button')].slice(0, 2); return { trail: s.querySelector('p')?.textContent, firstTitle: s.querySelector('button')?.title, firstAria: s.querySelector('button')?.getAttribute('aria-label'), hasX: !!s.querySelector('button[aria-label="Fechar"]') } })()`)
  const chip = () => evaluate(`(() => { const e = document.querySelector('[data-notif-chip]'); if (!e) return null; const r = e.getBoundingClientRect(); return { text: e.textContent.trim(), urgent: e.className.includes('amber'), h: Math.round(r.height) } })()`)
  const rowButton = (state, text, btn) =>
    `(() => { const li = [...document.querySelectorAll('[data-notif-row="${state}"]')].find((l) => l.textContent.includes(${JSON.stringify(text)})); return li && [...li.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(${JSON.stringify(btn)})) })()`
  const watchState = async () => {
    const m = await sent('dockNotifWatch')
    return m.map((x) => x.on)
  }

  // Nada passa da borda do cartão: coluna do Dock sem rolar nem cortar texto (o mesmo settingsClip da cena dock-notificacoes-ajustes)
  const settingsClip = async (name) => {
    const r = await evaluate(`(() => {
      const card = document.querySelector('[data-part="card"]').getBoundingClientRect(); const out = [];
      for (const sec of document.querySelectorAll('[data-part="card"] section.card')) {
        const sb = sec.getBoundingClientRect();
        if (sec.scrollHeight > sec.clientHeight + 1) out.push('coluna rola: ' + sec.scrollHeight + ' > ' + sec.clientHeight);
        for (const e of sec.querySelectorAll('*')) {
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          if (r.bottom > sb.bottom - 4) out.push('passa da coluna (' + Math.round(r.bottom - sb.bottom) + ' px): ' + (e.textContent || e.tagName).trim().slice(0, 30));
          if (r.right > sb.right + 0.5) out.push('passa da direita: ' + (e.textContent || e.tagName).trim().slice(0, 30));
          if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 40));
        }
        if (sb.bottom > card.bottom - 6) out.push('coluna passa do cartão: ' + Math.round(sb.bottom - card.bottom));
      }
      return [...new Set(out)].slice(0, 10);
    })()`)
    console.log('  cortes (' + name + '):', r.length ? '\n    ' + r.join('\n    ') : 'nenhum')
  }
  // A folha fica dentro do cartão; o rodapé aparece inteiro; nenhuma linha passa da largura da folha
  const sheetCheck = async (name) => {
    const r = await evaluate(`(() => {
      const card = document.querySelector('[data-part="card"]'); const sheet = document.querySelector('[data-panel-sheet]');
      if (!sheet) return { missing: true };
      const c = card.getBoundingClientRect(); const s = sheet.getBoundingClientRect(); const out = [];
      if (s.left < c.left - 1 || s.right > c.right + 1 || s.top < c.top - 1 || s.bottom > c.bottom + 1) out.push('folha passa do cartão');
      const foot = sheet.lastElementChild.getBoundingClientRect(); if (foot.bottom > s.bottom + 0.5) out.push('rodapé cortado');
      const body = sheet.querySelector('.notch-scroll');
      for (const e of sheet.querySelectorAll('li, button, p, h3')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (r.right > s.right + 0.5 || r.left < s.left - 0.5) out.push('lateral: ' + (e.textContent || '').trim().slice(0, 30));
        if (e.tagName === 'LI' && e.scrollWidth > e.clientWidth + 1) out.push('linha mais larga que a folha: ' + e.textContent.trim().slice(0, 30));
        // só o corpo rola: fora dele nada pode passar do fundo
        if (!body.contains(e) && r.bottom > s.bottom + 0.5) out.push('passa do fundo: ' + (e.textContent || '').trim().slice(0, 30));
      }
      return { out: [...new Set(out)].slice(0, 8), rolls: body.scrollHeight > body.clientHeight + 1, h: Math.round(s.height), bodyH: Math.round(body.clientHeight) };
    })()`)
    if (r.missing) { console.log('  folha (' + name + '): NÃO ABRIU'); return }
    console.log('  folha (' + name + '):', r.out.length ? '\n    ' + r.out.join('\n    ') : 'nenhum corte', JSON.stringify({ rola: r.rolls, altura: r.h, corpo: r.bodyH }))
  }
  const toTop = () => evaluate(`(() => { const b = document.querySelector('[data-panel-sheet] .notch-scroll'); if (b) b.scrollTop = 0 })()`)
  const sheetRows = () =>
    evaluate(`[...document.querySelectorAll('[data-notif-row]')].map((li) => li.getAttribute('data-notif-row') + ':' + li.querySelector('span.block, .block')?.textContent.trim().slice(0, 28) + (li.querySelector('[title*="pendente"]') ? '#' + li.querySelector('[title*="pendente"]').textContent.trim() : ''))`)
  const buttonsOf = () => evaluate(`[...document.querySelectorAll('[data-notif-row] button')].map((b) => b.textContent.trim() + (b.disabled ? '(desligado)' : '')).filter(Boolean)`)

  async function runSize(sizeName, v, themed) {
    const lower = sizeName.toLowerCase()
    const tag = themed ? 'floresta-' : ''
    const settings = dockSettings(themed ? { style: forestStyle } : {})
    await open(v, settings)
    console.log('== tamanho ' + sizeName + (themed ? ' (tema Floresta)' : ''))
    console.log('  dockNotifWatch ao mostrar a linha:', JSON.stringify(await watchState()), ok(JSON.stringify(await watchState()) === '[true]'))
    const li0 = await linkInfo()
    console.log('  antes da lista chegar: linha na tela, sem pílula:', JSON.stringify(li0), ok(li0 && li0.text.startsWith('Notificações por app') && (await chip()) === null))
    await host(list()); await sleep(300)
    const c = await chip()
    console.log('  pílula:', JSON.stringify(c), ok(c && c.text === '3 sem ícone' && c.urgent && c.h <= 18))
    const li1 = await linkInfo()
    console.log('  linha logo abaixo do selo:', JSON.stringify(li1), ok(li1 && li1.gapBelowSelo >= -1 && li1.gapBelowSelo <= 6))
    await shotFull('notif-mapa-' + tag + 'chip-' + lower, v); await settingsClip('chip ' + sizeName)

    // folha com os 4 estados, "fora do dock agora" e o app sem nome
    await clickEl(LINK, 'linha Notificações por app'); await sleep(250)
    const head = await sheetHead()
    console.log('  cabeçalho da folha:', JSON.stringify(head), ok(head && head.trail === 'Ajustes › Dock' && head.firstAria === 'Voltar para Dock' && head.firstTitle === 'Voltar (Esc)' && !head.hasX))
    console.log('  linhas:', JSON.stringify(await sheetRows()))
    console.log('  botões:', JSON.stringify(await buttonsOf()))
    await shotFull('notif-mapa-' + tag + 'folha-' + lower, v); await sheetCheck('lista ' + sizeName)
    await evaluate(`document.querySelector('[data-panel-sheet] .notch-scroll').scrollTop = 9999`); await sleep(200)
    await shotFull('notif-mapa-' + tag + 'folha-baixo-' + lower, v)
    await evaluate(`document.querySelector('[data-panel-sheet] .notch-scroll').scrollTop = 0`); await sleep(100)
    if (themed) return

    // ‹ na raiz fecha a folha e o painel continua; reabre pela linha
    await clickEl(`document.querySelector('[data-panel-sheet] button[aria-label^="Voltar"]')`, 'Voltar da raiz')
    console.log('  ‹ na raiz fecha a folha:', ok(await evaluate(`!document.querySelector('[data-panel-sheet]')`)), '| painel continua:', ok(await evaluate(`!!document.querySelector('[data-part="card"]')`)))
    await clickEl(LINK, 'linha Notificações por app'); await sleep(250)

    // Associar a… → escolher o app: manda dockNotifMap map e volta para a lista
    await clearSent()
    await clickEl(rowButton('unmatched', 'Captura de tela', 'Associar'), 'Associar a… (Captura de tela)'); await sleep(250)
    const head2 = await sheetHead()
    console.log('  passo interno: ‹ volta e X fecha tudo:', JSON.stringify(head2), ok(head2 && head2.firstAria === 'Voltar' && head2.hasX))
    console.log('  escolha do app:', JSON.stringify(await evaluate(`[...document.querySelectorAll('[data-notif-pick]')].map((b) => b.getAttribute('data-notif-pick') + (b.querySelector('svg.lucide-check') ? ' ✓' : ''))`)))
    await shotFull('notif-mapa-escolha-' + lower, v); await sheetCheck('escolha ' + sizeName)
    await clickEl(`document.querySelector('[data-notif-pick="${KEYS.explorer}"]')`, 'File Explorer')
    const m = (await sent('dockNotifMap')).slice(-1)[0]
    console.log('  clique mandou:', JSON.stringify(m), ok(m && m.action === 'map' && m.id === SKETCH && m.key === KEYS.explorer))
    console.log('  voltou para a lista:', ok(await evaluate(`!!document.querySelector('[data-notif-sheet="list"]')`)))

    // Trocar… num app associado: o atual vem marcado; Esc volta para a lista; Esc de novo fecha a folha e o painel continua aberto
    await clickEl(rowButton('mapped', 'Spotify', 'Trocar'), 'Trocar… (Spotify)'); await sleep(250)
    console.log('  trocar (Spotify → File Explorer atual):', JSON.stringify(await evaluate(`[...document.querySelectorAll('[data-notif-pick]')].filter((b) => b.querySelector('svg.lucide-check')).map((b) => b.getAttribute('data-notif-pick'))`)))
    await esc()
    console.log('  Esc na escolha volta para a lista (folha aberta):', ok(await evaluate(`!!document.querySelector('[data-notif-sheet="list"]')`)))
    await esc()
    console.log('  Esc na lista fecha a folha:', ok(await evaluate(`!document.querySelector('[data-panel-sheet]')`)), '| painel de Ajustes continua:', ok(await evaluate(`!!document.querySelector('[data-part="card"]')`)))

    // Esquecer, Desfazer e Fixar no dock mandam o dockNotifMap certo
    await clickEl(LINK, 'linha Notificações por app'); await sleep(250)
    await clearSent()
    await clickEl(rowButton('unmatched', 'Captura de tela', 'Esquecer'), 'Esquecer'); await sleep(150)
    await clickEl(rowButton('forgotten', 'Atualizações', 'Desfazer'), 'Desfazer'); await sleep(150)
    await clickEl(rowButton('unmatched', 'WhatsApp', 'Fixar'), 'Fixar no dock'); await sleep(150)
    const acts = (await sent('dockNotifMap')).map((x) => x.action + ':' + (x.id === SKETCH ? 'captura' : x.id === WHATS ? 'whatsapp' : x.id === 'Windows.SystemToast.Updates' ? 'atualizacoes' : x.id))
    console.log('  Esquecer, Desfazer, Fixar mandaram:', JSON.stringify(acts), ok(JSON.stringify(acts) === JSON.stringify(['forget:captura', 'reset:atualizacoes', 'pin:whatsapp'])))

    // Mapa cheio: Associar e Esquecer de app novo ficam desligados (com a dica), Trocar e Desfazer continuam
    await host(list({ full: true })); await sleep(250)
    console.log('  mapa cheio, botões:', JSON.stringify(await buttonsOf()))
    console.log('  dica do limite:', JSON.stringify(await evaluate(`[...document.querySelectorAll('[data-notif-row="unmatched"] button')].filter((b) => b.disabled).map((b) => b.title).slice(0, 2)`)))
    await toTop(); await shotFull('notif-mapa-cheio-' + lower, v); await sheetCheck('mapa cheio ' + sizeName)

    // Leitura pausada (Modo Jogo, dock fora da tela): só "Ajustados por você", com Desfazer
    await host(list({ available: false, apps: apps.filter((a) => a.state === 'mapped' || a.state === 'forgotten').map((a) => ({ ...a, count: 0 })) })); await sleep(250)
    console.log('  leitura pausada:', JSON.stringify(await sheetRows()), JSON.stringify(await buttonsOf()))
    console.log('  texto do pausado:', ok((await evaluate(`document.querySelector('[data-notif-sheet="list"] p')?.textContent`)) === 'Sem leitura agora (Modo Notch, Modo Jogo ou dock fora da tela). O que você ajustou continua valendo.'))
    console.log('  aviso:', JSON.stringify(await evaluate(`document.querySelector('[data-notif-sheet="list"] p')?.textContent`)))
    await toTop(); await shotFull('notif-mapa-pausado-' + lower, v); await sheetCheck('pausado ' + sizeName)

    // Sem nada para mostrar
    await host(list({ apps: [] })); await sleep(250)
    console.log('  lista vazia:', JSON.stringify(await evaluate(`document.querySelector('[data-notif-sheet="list"]')?.textContent.trim()`)))
    await esc(); await sleep(200)
    console.log('  lista vazia: linha continua, sem pílula:', ok((await chip()) === null && !!(await linkInfo())))

    // Lista mal formada é ignorada: a anterior continua
    await host(list()); await sleep(250)
    await host({ type: 'dockNotifList', available: true, apps: 'lixo', targets: [] }); await sleep(250)
    console.log('  mensagem mal formada ignorada (pílula continua):', ok((await chip())?.text === '3 sem ícone'))
    // hello zera a lista: sem chip
    await host({ type: 'hello', version: 'preview', webview: '1', dpi: 1.5 }); await sleep(250)
    console.log('  hello zera: sem pílula:', ok((await chip()) === null))
    await host(list()); await sleep(250)

    // clicar em "Dock" na coluna com a folha aberta fecha a folha
    await clickEl(LINK, 'linha Notificações por app'); await sleep(200)
    await clickText('Dock', '[class*="grid-cols-[120px"] > nav > button'); await sleep(350)
    console.log('  "Dock" na coluna com a folha aberta fecha a folha:', ok(await evaluate(`!document.querySelector('[data-panel-sheet]')`)), '| linha continua:', ok(!!(await linkInfo())))

    // desligar "Notificações no selo": a linha sai e a folha fecha; o vigia desliga (e liga de novo ao religar)
    await clickEl(LINK, 'linha Notificações por app'); await sleep(200)
    await clearSent()
    await host({ type: 'notchConfig', ...settings, dock: { ...settings.dock, notifications: false } }); await sleep(350) // o host devolve o ajuste desligado
    console.log('  ajuste desligado: sem linha nem folha:', ok((await linkInfo()) === null && (await evaluate(`!document.querySelector('[data-panel-sheet]')`))), '| vigia:', JSON.stringify(await watchState()), '(esperado [false])')
    await settingsClip('ajuste desligado ' + sizeName)

    // religa o ajuste (o host devolve o notchConfig) e sai da página: o vigia desliga
    await host({ type: 'notchConfig', ...settings }); await sleep(300)
    await host(list()); await sleep(250)
    await clearSent()
    await clickText('Estilo'); await sleep(300)
    console.log('  saiu da página Dock: vigia desligado:', JSON.stringify(await watchState()), '(esperado [false])')
  }

  return {
    async 'dock-notif-mapa'() {
      try {
        for (const [size, view] of Object.entries(VIEWS)) await runSize(size, view, false)
        await runSize('M', VIEWS.M, true)
        // sem a capacidade (Linux): nada de linha nem de pedido ao host
        await open(VIEWS.M, dockSettings(), { dockThumbs: false, dockBadges: false })
        await host(list()); await sleep(300)
        console.log('== sem a capacidade dockBadges: sem linha e nenhum dockNotifWatch:', ok((await linkInfo()) === null && (await watchState()).length === 0))
        // Modo Notch: a linha aparece (sem pílula e sem pedir a lista ao host); o detalhe da folha fica na cena ajustes-dock-folha-notch
        await open(VIEWS.M, { ...dockSettings(), layout: 'notch', variant: { notch: 'strip', dock: 'full' } })
        await host(list()); await sleep(300)
        console.log('== Modo Notch: linha na tela, sem pílula e nenhum dockNotifWatch:', ok(!!(await linkInfo()) && (await chip()) === null && (await watchState()).length === 0))
      } finally { await resetView() }
    },
  }
}
