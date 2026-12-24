// Cenas do preview: Usos › Avisos empilhados (parte 3 de 3). PREVIEW_SLOT=178.
// O preview não tem host: a cena manda o que o host mandaria (claude, agenda, battery, askKeysState, askKey) e confere o que a interface mostra e responde.
// 3 pedidos de permissão (contador "1 de 3", 2 bordas, setas, aprovar o escolhido e o próximo subir), o atalho só no pedido da tela (com os 1,5 s e a trava de 350 ms
// recomeçando ao trocar), perigoso com contador, permissão + pergunta juntas, reunião com bateria (chip +1 e dica), e o dock (só o contador, sem bordas).
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=178 node tools/preview.mjs <pasta-saida> avisos-pilha-notch,avisos-pilha-mistos,avisos-pilha-dock
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, sleep, iso, load, SETTINGS, SESSIONS, pngIcon, baseApps } = ctx
  const VIEW = { w: 900, h: 560 }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const IDLE = [SESSIONS[1]]
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: false, trayMenu: true }
  const CAPS = { privacyUse: true, askKeys: true, micKey: true, keyOsd: true, winKey: true }
  const ON = { type: 'askKeysState', state: 'on', reason: null }

  const base = (id, extra = {}) => ({ id, sessao: SESSIONS[1].id, projeto: 'note-setup', conversa: 'Notch 2.0', ferramenta: 'Bash', titulo: 'Rodando comando', alvo: 'npm test ' + id, tipo: 'comando', criado: iso(3000 - Number(id.replace(/\D/g, '') || 0)), formato: 2, perigo: null, ...extra })
  const ask = (id, extra) => base(id, { tipo: 'pergunta', ferramenta: 'AskUserQuestion', titulo: 'Pergunta', alvo: 'Qual caminho?', perguntas: [{ pergunta: 'Qual caminho?', opcoes: [{ rotulo: 'Rápido' }, { rotulo: 'Seguro' }] }], ...extra })
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name, bottom, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: bottom ? VIEW.h - h : 0, width: VIEW.w, height: h, scale: 1.5 } })).data, 'base64'))
  const clearSent = () => evaluate('window.__sent.length = 0')
  const sentOf = async (type) => (await evaluate('window.__sent')).filter((m) => m.type === type)
  const lastKeys = async () => (await sentOf('askKeys')).slice(-1)[0] ?? null
  const claude = (sessions, requests) => host({ type: 'claude', sessions, requests, limit: null })
  const away = (bottom) => mouse('mouseMoved', 5, bottom ? 5 : VIEW.h - 5)
  const key = (id, action) => host({ type: 'askKey', id, action })
  const text = () => evaluate('document.body.innerText')
  const position = () => evaluate(`document.querySelector('[data-stack-position]')?.textContent.trim() ?? null`)
  const edges = () => evaluate(`document.querySelectorAll('.notch-stack-edge').length`)
  const more = () => evaluate(`(() => { const e = document.querySelector('[data-stack-more]'); return e ? { text: e.textContent.trim(), title: e.title } : null })()`)
  const center = (selector) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const clickSel = async (selector, wait = 350) => { const c = await center(selector); if (c) await click(c[0], c[1]); await sleep(wait) }
  const btn = (label) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => (e.textContent.trim().startsWith(${JSON.stringify(label)}) || e.getAttribute('aria-label') === ${JSON.stringify(label)}) && e.getBoundingClientRect().width); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const fits = () => evaluate(`(() => { const b = document.querySelector('[data-stack-badge]'); if (!b) return ['sem contador']; const n = b.offsetParent.getBoundingClientRect(); const r = b.getBoundingClientRect(); return r.left < n.left - 0.5 || r.right > n.right + 0.5 || r.bottom > n.bottom + 0.5 || r.top < n.top - 0.5 ? ['contador fora do cartão'] : [] })()`)

  async function loadNotch(settings = SETTINGS) {
    await setView(VIEW)
    await load({ settings: { ...settings, layout: 'notch' }, placement: NOTCH_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: CAPS })
    await host(ON)
    await sleep(500)
    await away(false); await sleep(300)
  }
  async function loadDock() {
    await setView(VIEW)
    const settings = { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: 'bottom' } }
    await load({ settings, placement: DOCK_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: CAPS })
    await host(ON)
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', ...STATUS })
    for (const a of ['claude', 'vscode', 'calc', 'explorer']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(800)
    await away(true); await sleep(300)
  }

  async function empilhados(label, bottom) {
    const tag = 'avisos-pilha-' + label
    const shotH = bottom ? 300 : 260
    console.log('== ' + label)
    await clearSent()
    await claude(IDLE, [base('p1'), base('p2'), base('p3')]); await sleep(900)
    console.log('  contador "1 de 3":', ok((await position()) === '1 de 3'), JSON.stringify(await position()))
    console.log('  bordas atrás do cartão:', bottom ? ok((await edges()) === 0) + ' (dock: só o contador)' : ok((await edges()) === 2), await edges())
    console.log('  o contador cabe no cartão:', ok((await fits()).length === 0), JSON.stringify(await fits()))
    await shot(tag + '-1-tres', bottom, shotH)

    // ---- Setas ----
    await clickSel('[data-stack-next]')
    console.log('  seta ›: "2 de 3" e o texto do segundo pedido:', ok((await position()) === '2 de 3' && /npm test p2/.test(await text())), JSON.stringify(await position()))
    await clickSel('[data-stack-prev]'); await clickSel('[data-stack-prev]')
    console.log('  seta ‹ dá a volta (1 → 3):', ok((await position()) === '3 de 3'))
    await clickSel('[data-stack-next]')
    console.log('  seta › dá a volta (3 → 1):', ok((await position()) === '1 de 3'))
    console.log('  as setas não abrem o painel nem respondem nada:', ok((await sentOf('permission')).length === 0 && !(await evaluate(`document.querySelector('.notch')?.dataset.open === 'true'`))))

    // ---- Atalho: só o pedido da tela; trocar recomeça os 1,5 s e a trava de 350 ms ----
    await clickSel('[data-stack-next]')
    await clearSent()
    await clickSel('[data-stack-prev]') // volta ao p1 com a lista limpa: o tempo dele recomeça aqui
    await sleep(1800)
    let k = await lastKeys()
    console.log('  parado há 1,5 s: o host recebe o p1 com Permitir liberado:', ok(k && k.id === 'p1' && k.allow === true), JSON.stringify(k))
    await clickSel('[data-stack-next]'); await sleep(150)
    k = await lastKeys()
    console.log('  trocou para o p2: o host recebe o p2 e o Permitir volta a ficar bloqueado:', ok(k && k.id === 'p2' && k.allow === false), JSON.stringify(k))
    await key('p1', 'deny'); await key('p2', 'allow'); await sleep(250)
    console.log('  tecla do p1 e Permitir do p2 (bloqueado): nada enviado:', ok((await sentOf('permission')).length === 0))
    await sleep(1600)
    k = await lastKeys()
    console.log('  depois de 1,5 s no p2: Permitir liberado:', ok(k && k.id === 'p2' && k.allow === true), JSON.stringify(k))
    await clickSel('[data-stack-next]', 40); await key('p3', 'deny'); await sleep(150)
    console.log('  Negar logo depois de trocar (trava de 350 ms): ignorado:', ok((await sentOf('permission')).length === 0))
    await sleep(500)
    await key('p3', 'deny'); await sleep(300)
    const p = await sentOf('permission')
    console.log('  e depois da trava vale, só no p3:', ok(p.length === 1 && p[0].id === 'p3' && p[0].decision === 'negar'), JSON.stringify(p))
    await shot(tag + '-2-depois-do-negar', bottom, shotH)

    // ---- O próximo sobe ----
    await sleep(500)
    console.log('  respondido o p3 (o último): sobe o p2, "2 de 2":', ok((await position()) === '2 de 2' && /npm test p2/.test(await text())), JSON.stringify(await position()), '| bordas:', await edges())
    await claude(IDLE, [base('p1'), base('p2'), base('p4')]); await sleep(500)
    console.log('  chega um pedido novo: o p2 continua na tela ("2 de 3"):', ok((await position()) === '2 de 3' && /npm test p2/.test(await text())), JSON.stringify(await position()))
    await claude(IDLE, [base('p1'), base('p2')]); await sleep(500)
    await clearSent()
    const allow = await btn('Permitir')
    if (allow) { await click(allow[0], allow[1]); await sleep(300) }
    console.log('  Permitir no pedido da tela manda só o dele:', ok((await sentOf('permission')).length === 1 && (await sentOf('permission'))[0].id === 'p2'), JSON.stringify(await sentOf('permission')))
    await sleep(400)
    console.log('  sobrou um pedido: sem contador nem bordas:', ok((await position()) === null && (await edges()) === 0))
    await claude(IDLE, []); await sleep(500)

    // ---- Pedido escolhido que some (respondido no terminal) ----
    await claude(IDLE, [base('t1'), base('t2'), base('t3')]); await sleep(700)
    console.log('  fila nova depois de vazia começa no mais antigo:', ok((await position()) === '1 de 3' && /npm test t1/.test(await text())), JSON.stringify(await position()))
    await clickSel('[data-stack-next]')
    await claude(IDLE, [base('t1'), base('t3')]); await sleep(500)
    console.log('  o t2 foi respondido no terminal: sobe o t3 ("2 de 2"):', ok((await position()) === '2 de 2' && /npm test t3/.test(await text())), JSON.stringify(await position()))
    await claude(IDLE, []); await sleep(500)
  }

  return {
    'avisos-pilha-notch': async () => {
      try {
        await loadNotch()
        await empilhados('notch', false)
        // comando perigoso entre os pedidos: o cartão alto (114 px) leva o contador e continua só com o Negar no atalho
        await clearSent()
        await claude(IDLE, [base('d1', { alvo: 'git reset --hard origin/main', perigo: { motivo: 'pode perder trabalho do git' } }), base('d2')]); await sleep(2100)
        console.log('== perigoso + normal')
        console.log('  contador "1 de 2" no cartão vermelho:', ok((await position()) === '1 de 2' && (await evaluate(`!!document.querySelector('[data-danger]')`))), JSON.stringify(await position()))
        console.log('  o contador cabe no cartão alto:', ok((await fits()).length === 0))
        let k = await lastKeys()
        console.log('  atalho do perigoso: só o Negar:', ok(k && k.id === 'd1' && k.allow === false), JSON.stringify(k))
        await shot('avisos-pilha-3-perigoso', false, 260)
        await clickSel('[data-stack-next]'); await sleep(2000)
        k = await lastKeys()
        console.log('  no pedido normal (2 de 2), depois de 1,5 s: Permitir liberado:', ok(k && k.id === 'd2' && k.allow === true), JSON.stringify(k))
        await claude(IDLE, []); await sleep(500)
      } finally {
        await resetView()
      }
    },
    'avisos-pilha-mistos': async () => {
      try {
        await loadNotch({ ...SETTINGS, meetingAlerts: true })
        // permissão e pergunta juntas: o contador conta os dois e a seta troca o tipo do cartão
        await clearSent()
        await claude(IDLE, [base('m1'), ask('q1')]); await sleep(900)
        console.log('== permissão e pergunta juntas')
        console.log('  contador "1 de 2" na permissão:', ok((await position()) === '1 de 2' && /npm test m1/.test(await text())))
        await clickSel('[data-stack-next]'); await sleep(500)
        const k = await lastKeys() // antes da foto, que com a máquina ocupada passa de 1,5 s
        console.log('  seta: vira o cartão da pergunta ("2 de 2", opções à vista):', ok((await position()) === '2 de 2' && /Rápido/.test(await text()) && /Seguro/.test(await text())), JSON.stringify(await position()))
        console.log('  o contador cabe no cartão da pergunta:', ok((await fits()).length === 0), JSON.stringify(await fits()))
        await shot('avisos-pilha-4-permissao-e-pergunta', false, 300)
        console.log('  pergunta que acabou de aparecer (antes de 1,5 s): nenhum atalho registrado (id null):', ok(k && k.id === null), JSON.stringify(k))
        await claude(IDLE, []); await sleep(500)

        // reunião com bateria: chip +1 com o nome na dica; sem pedido, sem contador
        const pad = (n) => String(n).padStart(2, '0')
        const stamp = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`
        const start = new Date(Math.floor(Date.now() / 60_000) * 60_000 + 8 * 60_000)
        const end = new Date(start.getTime() + 45 * 60_000)
        const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:pilha', 'SUMMARY:Reunião com cliente', 'DTSTART:' + stamp(start), 'DTEND:' + stamp(end), 'LOCATION:Google Meet', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
        await host({ type: 'battery', devices: [{ id: 'dev:mouse', name: 'Mouse sem fio', kind: 'mouse', level: 9, charging: false, hasBattery: true }] })
        await host({ type: 'agenda', calendars: [{ id: 'c1', name: 'Trabalho', color: 'sky', ics, fetchedAt: iso(60_000), loading: false, error: null }], adding: false, addResult: null, max: 5 })
        let seen = false
        for (let i = 0; i < 24 && !seen; i += 1) { await sleep(1000); seen = /Reunião com cliente/.test(await text()) && Boolean(await more()) }
        const chip = await more()
        console.log('== reunião com bateria')
        console.log('  reunião na tela e o chip "+1":', ok(seen && chip && chip.text === '+1'), JSON.stringify(chip))
        console.log('  a dica do chip nomeia o aviso que espera:', ok(chip && /Bateria/.test(chip.title)), chip?.title)
        console.log('  sem pedido não há contador, e a borda de trás aparece (2 cartões = 1 borda):', ok((await position()) === null && (await edges()) === 1), await edges())
        await shot('avisos-pilha-5-reuniao-bateria', false, 260)
        // pedido do Claude por cima: passa na frente e leva "+2"
        await claude(IDLE, [base('r1')]); await sleep(700)
        const chip2 = await more()
        console.log('  pedido do Claude chega: passa na frente com "+2" (reunião e bateria):', ok(chip2 && chip2.text === '+2' && /Reunião/.test(chip2.title) && /Bateria/.test(chip2.title)), JSON.stringify(chip2))
        await shot('avisos-pilha-6-pedido-reuniao-bateria', false, 260)
        await claude(IDLE, []); await sleep(500)
      } finally {
        await resetView()
      }
    },
    'avisos-pilha-dock': async () => {
      try {
        await loadDock()
        await empilhados('dock', true)
      } finally {
        await resetView()
      }
    },
  }
}
