// Cena do preview: Claude › Atalho para permitir e negar (CC4). PREVIEW_SLOT=194.
// O preview não tem host: a cena manda o que o host mandaria (askKeysState, askKey, capabilities) e confere o que a interface pede (askKeys) e responde (permission).
// Dica nos botões (↵ e ⌫) só com a tecla valendo; o Permitir só libera depois de 1,5 s com o cartão parado; perigoso e comando cortado só com o Negar; trocar de pedido,
// campo aberto, em chamada, hook antigo, ajuste ou capacidade desligados soltam as teclas; aperto atrasado, de outro pedido ou do Permitir bloqueado é ignorado.
// Ajustes › Teclado: linha ligada, em conflito e pausada.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=194 node tools/preview.mjs <pasta-saida> claude-atalho-notch,claude-atalho-dock,claude-atalho-ajustes
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, clickText, openAjustes, sleep, iso, load, SETTINGS, SESSIONS, pngIcon, baseApps } = ctx
  const VIEW = { w: 900, h: 560 }
  const SET_VIEW = { w: 900, h: 420 }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const IDLE = [SESSIONS[1]]
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: false, trayMenu: true }
  const CAPS = { privacyUse: true, askKeys: true, micKey: true, keyOsd: true, winKey: true }
  const ON = { type: 'askKeysState', state: 'on', reason: null }
  const NAV = '[class*="grid-cols-[120px"] > nav > button'

  const base = (id, extra = {}) => ({ id, sessao: SESSIONS[1].id, projeto: 'note-setup', conversa: 'Notch 2.0', ferramenta: 'Bash', titulo: 'Rodando comando', alvo: 'npm test', tipo: 'comando', criado: iso(1000), formato: 2, perigo: null, ...extra })
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name, bottom, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: bottom ? VIEW.h - h : 0, width: VIEW.w, height: h, scale: 1.5 } })).data, 'base64'))
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const clearSent = () => evaluate('window.__sent.length = 0')
  const sentOf = async (type) => (await evaluate('window.__sent')).filter((m) => m.type === type)
  const perm = () => sentOf('permission')
  const lastKeys = async () => (await sentOf('askKeys')).slice(-1)[0] ?? null
  const claude = (sessions, requests) => host({ type: 'claude', sessions, requests, limit: null })
  const away = (bottom) => mouse('mouseMoved', 5, bottom ? 5 : VIEW.h - 5)
  const key = (id, action) => host({ type: 'askKey', id, action })
  const hints = () => evaluate(`[...document.querySelectorAll('[data-key-hint]')].map((e) => e.dataset.keyHint + ':' + e.textContent.trim())`)
  const titles = () => evaluate(`[...document.querySelectorAll('button')].map((e) => e.title).filter((t) => /Ctrl\\+Alt/.test(t))`)
  const btn = (label) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => (e.textContent.trim().startsWith(${JSON.stringify(label)}) || e.getAttribute('aria-label') === ${JSON.stringify(label)}) && e.getBoundingClientRect().width); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const text = () => evaluate('document.body.innerText')
  const fits = () => evaluate(`(() => { const card = document.querySelector('[data-part="card"]') || document.querySelector('.notch'); const n = card.getBoundingClientRect(); const out = []; for (const e of card.querySelectorAll('button, kbd')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > n.right + 0.5 || r.left < n.left - 0.5 || r.bottom > n.bottom + 0.5 || r.top < n.top - 0.5)) out.push('fora do cartão: ' + (e.textContent || e.title).trim().slice(0, 20)) } return out })()`)

  async function loadNotch(settings = SETTINGS, caps = CAPS) {
    await setView(VIEW)
    await load({ settings: { ...settings, layout: 'notch' }, placement: NOTCH_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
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

  async function run(label, bottom) {
    const tag = 'atalho-' + label
    const shotH = bottom ? 300 : 260
    console.log('== ' + label)

    // ---- Cartão novo: só o Negar vale nos primeiros 1,5 s; depois o Permitir também ----
    await clearSent()
    await claude(IDLE, [base('a1')]); await sleep(700)
    let k = await lastKeys()
    console.log('  logo que o cartão aparece: pede só o Negar (allow false):', ok(k && k.id === 'a1' && k.allow === false), JSON.stringify(k))
    host(ON)
    console.log('  dica só no Negar (⌫), Permitir sem dica:', ok(JSON.stringify(await hints()) === '["deny:⌫"]'), JSON.stringify(await hints()))
    await shot(tag + '-1-so-negar', bottom, shotH)
    await sleep(1200)
    k = await lastKeys()
    console.log('  depois de 1,5 s parado: pede o Permitir também:', ok(k && k.id === 'a1' && k.allow === true), JSON.stringify(k))
    console.log('  dicas nos dois botões e no balão:', ok(JSON.stringify(await hints()) === '["allow:↵","deny:⌫"]'), JSON.stringify(await titles()))
    console.log('  nada passa do cartão:', ok((await fits()).length === 0), JSON.stringify(await fits()))
    await shot(tag + '-2-dicas', bottom, shotH)

    // ---- O aperto ----
    await clearSent()
    await key('a1', 'allow'); await sleep(300)
    let p = await perm()
    console.log('  Ctrl+Alt+Enter permite uma vez:', ok(p.length === 1 && p[0].decision === 'permitir' && p[0].id === 'a1' && p[0].always === undefined), JSON.stringify(p))
    await claude(IDLE, []); await sleep(500)
    console.log('  sem cartão: solta as teclas (id null):', ok((await lastKeys())?.id === null))
    await clearSent()
    await claude(IDLE, [base('a2')]); await sleep(2000)
    await key('a2', 'deny'); await sleep(300)
    p = await perm()
    console.log('  Ctrl+Alt+Backspace nega, sem motivo:', ok(p.length === 1 && p[0].decision === 'negar' && p[0].id === 'a2' && p[0].message === undefined), JSON.stringify(p))
    await claude(IDLE, []); await sleep(500)

    // ---- Cedo demais: o Permitir antes de 1,5 s é ignorado; o Negar antes de 350 ms também ----
    await clearSent()
    await claude(IDLE, [base('a3')]); await sleep(200)
    await key('a3', 'deny'); await sleep(100)
    console.log('  Negar antes da trava de clique (350 ms): ignorado:', ok((await perm()).length === 0))
    await sleep(500)
    await key('a3', 'allow'); await sleep(200)
    console.log('  Permitir antes de 1,5 s (host avisando mesmo assim): ignorado:', ok((await perm()).length === 0))
    await sleep(1000)
    await key('a3', 'allow'); await sleep(300)
    console.log('  e depois de 1,5 s vale:', ok((await perm()).length === 1 && (await perm())[0].decision === 'permitir'))
    await claude(IDLE, []); await sleep(500)

    // ---- Trocar de pedido recomeça os 1,5 s; aperto atrasado do pedido antigo é ignorado ----
    await clearSent()
    await claude(IDLE, [base('b1')]); await sleep(2000)
    await claude(IDLE, [base('b2', { alvo: 'npm run build' })]); await sleep(600)
    k = await lastKeys()
    console.log('  pedido novo: o Permitir volta a ficar bloqueado:', ok(k && k.id === 'b2' && k.allow === false), JSON.stringify(k))
    await key('b1', 'deny'); await key('b2', 'allow'); await sleep(300)
    console.log('  aperto do pedido antigo e Permitir do novo ainda bloqueado: nada enviado:', ok((await perm()).length === 0))
    await claude(IDLE, []); await sleep(500)

    // ---- Perigoso e comando cortado: só o Negar, mesmo parado ----
    await clearSent()
    await claude(IDLE, [base('d1', { alvo: 'git reset --hard origin/main', perigo: { motivo: 'pode perder trabalho do git' } })]); await sleep(2100)
    host(ON)
    k = await lastKeys()
    console.log('  perigoso: só o Negar (allow false) mesmo depois de 2 s:', ok(k && k.id === 'd1' && k.allow === false), JSON.stringify(k), '| dicas:', JSON.stringify(await hints()), ok(JSON.stringify(await hints()) === '["deny:⌫"]'))
    await shot(tag + '-3-perigoso', bottom, shotH)
    await key('d1', 'allow'); await sleep(300)
    console.log('  Ctrl+Alt+Enter no perigoso é ignorado:', ok((await perm()).length === 0))
    await key('d1', 'deny'); await sleep(300)
    console.log('  Ctrl+Alt+Backspace no perigoso nega:', ok((await perm()).length === 1 && (await perm())[0].decision === 'negar'))
    await claude(IDLE, []); await sleep(500)
    await clearSent()
    await claude(IDLE, [base('c1', { alvo: 'echo ' + 'a'.repeat(260), alvoCortado: true, alvoInteiro: 'echo ' + 'a'.repeat(260) + '\n# fim' })]); await sleep(2100)
    k = await lastKeys()
    console.log('  comando cortado: só o Negar:', ok(k && k.id === 'c1' && k.allow === false), JSON.stringify(k))
    await claude(IDLE, []); await sleep(500)

    // ---- Campo do motivo e linha do Sempre abertos: teclas soltas ----
    await clearSent()
    await claude(IDLE, [base('e1', { sempre: ['Bash(npm test)'] })]); await sleep(2000)
    const pen = await btn('Negar e dizer o motivo')
    await click(pen[0], pen[1]); await sleep(500)
    k = await lastKeys()
    console.log('  campo "Diga o motivo" aberto: teclas soltas (id null):', ok(k && k.id === null), JSON.stringify(k), '| sem dica:', ok((await hints()).length === 0))
    await key('e1', 'deny'); await sleep(200)
    console.log('  aperto atrasado com o campo aberto: ignorado:', ok((await perm()).length === 0))
    await claude(IDLE, []); await sleep(500)

    // ---- Hook antigo (sem formato 2): sem atalho ----
    await clearSent()
    await claude(IDLE, [{ ...base('o1'), formato: undefined, perigo: undefined }]); await sleep(2000)
    console.log('  hook antigo: nenhum id pedido ao host:', ok((await sentOf('askKeys')).every((m) => m.id === null)), '| sem dica:', ok((await hints()).length === 0))
    await claude(IDLE, []); await sleep(500)

    // ---- Em chamada: sem atalho ----
    await clearSent()
    await host({ type: 'privacy', mic: [{ name: 'Discord', icon: null }], cam: [] }); await sleep(300)
    await claude(IDLE, [base('m1')]); await sleep(2000)
    console.log('  em chamada: nenhum id pedido ao host:', ok((await sentOf('askKeys')).every((m) => m.id === null)))
    await host({ type: 'privacy', mic: [], cam: [] })
    await claude(IDLE, []); await sleep(500)
  }

  return {
    'claude-atalho-notch': async () => {
      try {
        await loadNotch()
        await run('notch', false)
        // ajuste desligado e capacidade ausente
        await loadNotch({ ...SETTINGS, askKeys: false })
        await clearSent()
        await claude(IDLE, [base('x1')]); await sleep(2000)
        console.log('== ajuste desligado: nenhum id pedido ao host', ok((await sentOf('askKeys')).every((m) => m.id === null)), '| sem dica:', ok((await hints()).length === 0))
        await loadNotch(SETTINGS, { privacyUse: true })
        await clearSent()
        await claude(IDLE, [base('x2')]); await sleep(2000)
        console.log('== host sem a capacidade askKeys (antigo ou Linux): nenhum id pedido ao host', ok((await sentOf('askKeys')).every((m) => m.id === null)), '| sem dica:', ok((await hints()).length === 0))
        await loadNotch(SETTINGS, { ...CAPS, askKeys: false })
        await clearSent()
        await claude(IDLE, [base('x3')]); await sleep(2000)
        console.log('== capacidade askKeys false (Linux): nenhum id pedido ao host', ok((await sentOf('askKeys')).every((m) => m.id === null)))
      } finally {
        await resetView()
      }
    },
    'claude-atalho-dock': async () => {
      try {
        await loadDock()
        await run('dock', true)
      } finally {
        await resetView()
      }
    },
    'claude-atalho-ajustes': async () => {
      try {
        await setView(SET_VIEW)
        await load({ settings: { ...SETTINGS, keyOsd: true }, placement: NOTCH_PLACEMENT, sessions: IDLE })
        await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: CAPS })
        await openAjustes(); await sleep(500)
        await clickText('Teclado', NAV); await sleep(400)
        const row = () => evaluate(`(() => { const e = document.querySelector('[data-setting="keys.askKeys"]'); if (!e) return null; const w = e.parentElement; return { state: w.dataset.askKeysState, text: e.textContent.trim(), on: e.querySelector('[role="switch"]')?.getAttribute('aria-checked') ?? null, rose: /rose/.test(w.className), amber: /amber/.test(w.className) } })()`)
        const scroll = () => evaluate(`document.querySelector('[data-setting="keys.askKeys"]')?.scrollIntoView({ block: 'end' })`)
        let r = await row()
        console.log('== Ajustes › Teclado: linha dos atalhos do pedido:', ok(r && /Atalhos do pedido do Claude/.test(r.text)), JSON.stringify(r))
        await host({ type: 'askKeysState', state: 'on', reason: null }); await sleep(200)
        r = await row(); console.log('  ligado e ativo:', ok(r && r.state === 'on' && r.on === 'true' && /Ctrl\+Alt\+Enter permite/.test(r.text)))
        await scroll(); await sleep(100); await shotFull('atalho-ajustes-ativo', SET_VIEW)
        await host({ type: 'askKeysState', state: 'conflict', reason: 'allow' }); await sleep(200)
        r = await row(); console.log('  em conflito (Ctrl+Alt+Enter):', ok(r && r.state === 'conflict' && /Outro programa já usa Ctrl\+Alt\+Enter/.test(r.text) && r.rose))
        await scroll(); await sleep(100); await shotFull('atalho-ajustes-conflito', SET_VIEW)
        await host({ type: 'askKeysState', state: 'paused', reason: 'anticheat' }); await sleep(200)
        r = await row(); console.log('  pausado por anti-cheat:', ok(r && /Pausados: anti-cheat aberto/.test(r.text) && r.amber))
        await clearSent()
        const sw = await evaluate(`(() => { const b = document.querySelector('[data-setting="keys.askKeys"] [role="switch"]'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
        await click(sw[0], sw[1]); await sleep(400)
        const saves = await sentOf('notchConfigSave')
        console.log('  desligar salva askKeys false:', ok(saves.length >= 1 && saves[saves.length - 1].askKeys === false), '| linha desligada:', ok((await row())?.state === 'off'))
        await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { ...CAPS, askKeys: false } }); await sleep(300)
        console.log('  sem a capacidade (Linux): a linha some:', ok((await row()) === null))
        await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { micKey: true, keyOsd: true, winKey: true } }); await sleep(300)
        console.log('  capacidade ausente (host antigo): a linha some:', ok((await row()) === null))
      } finally {
        await resetView()
      }
    },
  }
}
