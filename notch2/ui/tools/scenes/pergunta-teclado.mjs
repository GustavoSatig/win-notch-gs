// Cenas do preview: Mão rápida › Responder pergunta pelo teclado (parte 3 de 5). PREVIEW_SLOT=196.
// O preview não tem host nem teclado global: a cena manda o que o host mandaria (askKeysState, askKey) e confere o que a interface pede (askKeys com options) e responde (permission).
// 2, 3, 4 e 7 opções; várias escolhas; 3 perguntas no mesmo pedido; pergunta cortada; "Outra resposta"; pilha com permissão; em chamada; conflito; AltGr; painel sem teclas; notch e dock.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=196 node tools/preview.mjs <pasta-saida> pergunta-teclado-notch,pergunta-teclado-estados,pergunta-teclado-dock
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, sleep, iso, load, SETTINGS, SESSIONS, pngIcon, baseApps } = ctx
  const VIEW = { w: 900, h: 560 }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: false, trayMenu: true }
  const IDLE = [SESSIONS[1]]
  const CAPS = { privacyUse: true, askKeys: true, micKey: true, keyOsd: true, winKey: true }
  const LABELS = ['Rápido', 'Seguro', 'Barato', 'Completo', 'Simples', 'Antigo', 'Nenhum']

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const base = (id, extra = {}) => ({ id, sessao: SESSIONS[1].id, projeto: 'note-setup', conversa: 'Notch 2.0', ferramenta: 'Bash', titulo: 'Rodando comando', alvo: 'npm test ' + id, tipo: 'comando', criado: iso(1000), formato: 2, perigo: null, ...extra })
  const quest = (text, n, multi = false) => ({ pergunta: text, cabecalho: 'Caminho', multipla: multi, opcoes: LABELS.slice(0, n).map((rotulo) => ({ rotulo, descricao: 'O caminho ' + rotulo.toLowerCase() + ' para esta fase' })) })
  const ask = (id, perguntas, extra) => base(id, { tipo: 'pergunta', ferramenta: 'AskUserQuestion', titulo: 'Pergunta', alvo: perguntas[0].pergunta, perguntas, ...extra })
  const setView = () => call('Emulation.setDeviceMetricsOverride', { width: VIEW.w, height: VIEW.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name, bottom, h = 380) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: bottom ? VIEW.h - h : 0, width: VIEW.w, height: h, scale: 1.5 } })).data, 'base64'))
  const clearSent = () => evaluate('window.__sent.length = 0')
  const sentOf = async (type) => (await evaluate('window.__sent')).filter((m) => m.type === type)
  const lastKeys = async () => (await sentOf('askKeys')).slice(-1)[0] ?? null
  const perm = () => sentOf('permission')
  const claude = (requests) => host({ type: 'claude', sessions: IDLE, requests, limit: null })
  const state = (s, reason = null, taken) => host({ type: 'askKeysState', state: s, reason, ...(taken ? { taken } : null) })
  const press = (id, option) => host({ type: 'askKey', id, action: 'option', option })
  const enter = (id) => host({ type: 'askKey', id, action: 'allow' })
  const seals = () => evaluate(`[...document.querySelectorAll('[data-key-hint]')].map((e) => e.dataset.keyHint).join(',')`)
  const lit = () => evaluate(`document.querySelectorAll('[data-key-flash]').length`)
  const text = () => evaluate('document.body.innerText')
  const btn = (label) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => e.textContent.trim().startsWith(${JSON.stringify(label)}) && e.getBoundingClientRect().width); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const clickBtn = async (label) => { const c = await btn(label); if (c) await click(c[0], c[1]); await sleep(300) }
  const clickSel = async (selector) => { const c = await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`); if (c) await click(c[0], c[1]); await sleep(300) }
  const clear = async () => { await claude([]); await sleep(500); await state('idle'); await clearSent() }
  // cartão novo parado: espera a interface pedir e responde como o host
  const show = async (requests, wait = 2100) => { await clearSent(); await claude(requests); await sleep(wait); await state('on'); await sleep(150) }

  async function loadNotch(settings = SETTINGS) {
    await setView()
    await load({ settings: { ...settings, layout: 'notch' }, placement: NOTCH_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: CAPS })
    await state('idle'); await sleep(500)
    await mouse('mouseMoved', 5, VIEW.h - 5); await sleep(300)
  }
  async function loadDock() {
    await setView()
    const settings = { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: 'bottom' } }
    await load({ settings, placement: DOCK_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: CAPS })
    await state('idle')
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    for (const a of ['claude', 'vscode', 'calc', 'explorer']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(800)
    await mouse('mouseMoved', 5, 5); await sleep(300)
  }

  async function run(label, bottom) {
    const tag = 'pergunta-teclado-' + label
    console.log('== ' + label)
    // ---- quantidade de opções ----
    for (const n of [2, 3, 4, 7]) {
      await clearSent()
      await claude([ask('n' + n, [quest('Qual caminho?', n)])]); await sleep(700)
      const early = await sentOf('askKeys')
      await sleep(1400); await state('on'); await sleep(150)
      const k = await lastKeys()
      const want = Math.min(n, 6)
      console.log(`  ${n} opções: nada antes de 1,5 s, depois os números até ${want}:`, ok(early.every((m) => m.id === null) && k && k.id === 'n' + n && k.options === want && k.allow === false), JSON.stringify(k))
      console.log('    um selo por número:', ok((await seals()) === Array.from({ length: want }, (_, i) => 'option' + (i + 1)).join(',')), await seals())
      await shot(`${tag}-${n}-opcoes`, bottom)
      await clear()
    }

    // ---- escolha única: acende e responde ----
    await show([ask('u1', [quest('Qual caminho?', 3)])])
    await press('u1', 2); await sleep(60)
    console.log('  Ctrl+Alt+2: a opção acende antes de responder:', ok((await lit()) === 1 && (await perm()).length === 0))
    await shot(tag + '-acesa', bottom)
    await press('u1', 3); await sleep(500)
    let p = await perm()
    console.log('  responde uma vez, com a 2 (o 3 apertado no meio não conta):', ok(p.length === 1 && p[0].id === 'u1' && p[0].decision === 'responder' && p[0].answers['Qual caminho?'] === 'Seguro'), JSON.stringify(p))
    await clear()

    // ---- cedo demais e fora do lugar ----
    await claude([ask('c1', [quest('Qual caminho?', 3)])]); await sleep(700)
    await state('on'); await press('c1', 1); await sleep(400)
    console.log('  número antes de 1,5 s: ignorado:', ok((await perm()).length === 0))
    await sleep(1200); await press('outro', 1); await press('c1', 4); await enter('c1'); await sleep(400)
    console.log('  de outro pedido, além das opções e enviar em escolha única: ignorados:', ok((await perm()).length === 0))
    await clear()

    // ---- várias escolhas ----
    await show([ask('m1', [quest('O que incluir?', 4, true)])])
    await enter('m1'); await sleep(200)
    console.log('  várias: enviar sem nada marcado é ignorado:', ok((await perm()).length === 0 && !/allow/.test(await seals())))
    await press('m1', 3); await press('m1', 1); await sleep(200)
    let k = await lastKeys()
    console.log('  marcar pede o enviar (allow true) e mostra o selo dele:', ok(k && k.allow === true && k.options === 4 && /allow/.test(await seals())), JSON.stringify(k))
    await shot(tag + '-varias', bottom)
    await press('m1', 1); await sleep(200)
    await enter('m1'); await sleep(400)
    p = await perm()
    console.log('  desmarcou a 1 e enviou só a 3:', ok(p.length === 1 && p[0].answers['O que incluir?'] === 'Barato'), JSON.stringify(p))
    await clear()

    // ---- 3 perguntas no mesmo pedido ----
    await show([ask('t1', [quest('Primeira?', 2), quest('Segunda?', 3), quest('Terceira?', 4)])])
    await press('t1', 1); await sleep(500)
    k = await lastKeys()
    console.log('  passou para a 2 de 3: solta e recomeça a espera:', ok(/Pergunta 2\/3/.test(await text()) && k && k.id === null), JSON.stringify(k))
    await press('t1', 1); await sleep(400)
    console.log('  número logo depois de passar: ignorado:', ok(/Pergunta 2\/3/.test(await text())))
    await sleep(1300); await state('on'); await sleep(100)
    k = await lastKeys()
    console.log('  parada de novo: os números da segunda:', ok(k && k.id === 't1' && k.options === 3), JSON.stringify(k))
    await press('t1', 3); await sleep(2100); await press('t1', 4); await sleep(500)
    p = await perm()
    console.log('  as três respostas saem juntas:', ok(p.length === 1 && JSON.stringify(p[0].answers) === JSON.stringify({ 'Primeira?': 'Rápido', 'Segunda?': 'Barato', 'Terceira?': 'Completo' })), JSON.stringify(p))
    await clear()
  }

  return {
    'pergunta-teclado-notch': async () => {
      try { await loadNotch(); await run('notch', false) } finally { await resetView() }
    },
    'pergunta-teclado-dock': async () => {
      try { await loadDock(); await run('dock', true) } finally { await resetView() }
    },
    'pergunta-teclado-estados': async () => {
      try {
        await loadNotch()
        console.log('== estados')
        const one = (id, extra) => ask(id, [quest('Qual caminho?', 3)], extra)
        const none = async () => (await sentOf('askKeys')).every((m) => m.id === null) && (await seals()) === ''

        await show([one('k1')])
        await state('conflict', 'options', [2]); await sleep(150)
        console.log('  Ctrl+Alt+2 de outro programa: a 1 e a 3 continuam com selo:', ok((await seals()) === 'option1,option3'), await seals())
        await shot('pergunta-teclado-conflito', false)
        await press('k1', 2); await sleep(400)
        console.log('  número sem selo não responde:', ok((await perm()).length === 0))
        await state('conflict', 'allow'); await sleep(150)
        console.log('  conflito do Ctrl+Alt+Enter não mexe nos números:', ok((await seals()) === 'option1,option2,option3'))
        await state('paused', 'altgr'); await sleep(150)
        console.log('  AltGr usado: os selos somem e o número não vale:', ok((await seals()) === ''))
        await shot('pergunta-teclado-altgr', false)
        await press('k1', 1); await sleep(400)
        console.log('  aperto atrasado depois do AltGr:', ok((await perm()).length === 0))
        await clear()

        await show([one('o1')])
        await clickBtn('Outra resposta')
        console.log('  "Outra resposta" aberta: solta as teclas:', ok((await lastKeys())?.id === null && (await seals()) === ''))
        await clear()

        await show([ask('g1', [quest('Uma pergunta enorme. '.repeat(90), 3)])])
        console.log('  pergunta que rola (não está inteira à vista): sem teclas:', ok(await none()))
        await shot('pergunta-teclado-cortada', false)
        await clear()

        await show([one('desk-7')])
        console.log('  pergunta lida da janela do Claude Desktop: sem teclas:', ok(await none()))
        await clear()

        await show([base('p1'), one('p2', { criado: iso(500) })])
        let k = await lastKeys()
        console.log('  pilha, permissão na tela: teclas da permissão, sem options:', ok(k && k.id === 'p1' && k.allow === true && k.options === undefined), JSON.stringify(k))
        await clickSel('[data-stack-next]'); await sleep(1900)
        k = await lastKeys()
        console.log('  seta para a pergunta: os números dela:', ok(k && k.id === 'p2' && k.options === 3), JSON.stringify(k))
        await clickSel('[data-stack-prev]'); await sleep(200)
        k = await lastKeys()
        console.log('  volta para a permissão: só o Negar no começo:', ok(k && k.id === 'p1' && k.allow === false && k.options === undefined), JSON.stringify(k))
        await clear()

        await host({ type: 'privacy', mic: [{ name: 'Discord', icon: null }], cam: [] }); await sleep(300)
        await show([one('v1')])
        console.log('  em chamada: sem teclas:', ok(await none()))
        await host({ type: 'privacy', mic: [], cam: [] }); await clear()

        await show([one('w1')])
        await press('w1', 1); await sleep(60); await clickBtn('Barato'); await sleep(400)
        const p = await perm()
        console.log('  clicar enquanto a opção está acesa: vale só o clique:', ok(p.length === 1 && p[0].answers['Qual caminho?'] === 'Barato'), JSON.stringify(p))
        await clear()

        await loadNotch({ ...SETTINGS, askKeys: false })
        await show([one('x1')])
        console.log('  ajuste desligado: sem teclas:', ok(await none()))
        await clear()
      } finally {
        await resetView()
      }
    },
  }
}
