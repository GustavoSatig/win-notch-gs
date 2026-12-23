// Cena do preview: Claude › Ler o plano e escrever ao Claude (CC1). PREVIEW_SLOT=191.
// O plano do Claude (ExitPlanMode) para ler e decidir no notch, o motivo ao negar, "Outra resposta" nas perguntas, o aviso discreto em chamada
// e o pedido de um hook antigo (sem `formato`), que continua só com os botões. Confere o texto na tela, as alturas e o que a interface manda ao host.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=191 node tools/preview.mjs <pasta-saida> claude-plano-notch,claude-plano-dock
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, sleep, iso, load, SETTINGS, SESSIONS, pngIcon, baseApps } = ctx
  const VIEW = { w: 900, h: 560 }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const IDLE = [SESSIONS[1]]
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: false, trayMenu: true }
  const CAPS = { privacyUse: true }
  const MIC = [{ name: 'Discord', icon: null }]

  const SHORT = '# Trocar o filtro de busca\n\n1. Ler `search.ts` e achar o ponto do filtro.\n2. Trocar o `includes` por busca sem acento.\n3. Rodar os testes de `search`.\n\n**Risco:** nenhum, só a busca muda.'
  const LONG = '# Plano grande\n\n' + Array.from({ length: 120 }, (_, i) => `${i + 1}. Passo número ${i + 1} do plano, com um texto um pouco mais comprido para quebrar a linha.`).join('\n')
  const BIG = Array.from({ length: 150 }, (_, i) => `Linha ${i + 1} do plano muito grande.`).join('\n')
  const ask = (id, extra = {}) => ({ id, sessao: 's1', projeto: 'note-setup', conversa: 'Notch 2.0', ferramenta: 'ExitPlanMode', titulo: 'Plano pronto para revisar', alvo: 'Plano', tipo: 'plano', criado: iso(1000), formato: 2, ...extra })
  const plan = (id, texto = SHORT, extra = {}) => ask(id, { plano: { texto, cortado: false, aprovar: true }, ...extra })
  const permission = (id, extra = {}) => ({ id, sessao: 's1', projeto: 'note-setup', ferramenta: 'Bash', titulo: 'Rodando comando: npm run build', alvo: 'npm run build', tipo: 'bash', criado: iso(1000), formato: 2, ...extra })
  const question = (id, multi = false, extra = {}) => ({
    id, sessao: 's1', projeto: 'note-setup', ferramenta: 'AskUserQuestion', titulo: 'Pergunta', alvo: '', tipo: 'pergunta', criado: iso(1000), formato: 2,
    perguntas: [{ pergunta: 'Qual cor usar no botão?', cabecalho: 'Cor', multipla: multi, opcoes: [{ rotulo: 'Azul', descricao: 'Padrão' }, { rotulo: 'Verde', descricao: 'Sucesso' }] }], ...extra,
  })

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name, bottom, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: bottom ? VIEW.h - h : 0, width: VIEW.w, height: h, scale: 1.5 } })).data, 'base64'))
  const clearSent = () => evaluate('window.__sent.length = 0')
  const perm = async () => (await evaluate('window.__sent')).filter((m) => m.type === 'permission')
  const text = () => evaluate('document.body.innerText')
  const claude = (sessions, requests) => host({ type: 'claude', sessions, requests, limit: null })
  const privacy = (mic) => host({ type: 'privacy', mic, cam: [] })
  const away = (bottom) => mouse('mouseMoved', 5, bottom ? 5 : VIEW.h - 5)
  const boxH = () => evaluate(`(() => { const r = (document.querySelector('[data-part="card"]') || document.querySelector('.notch')).getBoundingClientRect(); return Math.round(r.height) })()`)
  const btn = (label) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => (e.textContent.trim().startsWith(${JSON.stringify(label)}) || e.title.startsWith(${JSON.stringify(label)}) || e.getAttribute('aria-label') === ${JSON.stringify(label)}) && e.getBoundingClientRect().width); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, b.disabled] })()`)
  const press = async (label) => { const p = await btn(label); if (!p) { console.log('  botão não achado:', label); return false } await click(p[0], p[1]); await sleep(500); return true }
  // clique no campo de texto e digitação (o campo nunca pega foco sozinho)
  const typeInField = async (value) => {
    const f = await evaluate(`(() => { const t = document.querySelector('[data-ask-text]'); if (!t) return null; const r = t.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    if (!f) return false
    await click(f[0], f[1]); await sleep(300)
    await call('Input.insertText', { text: value }); await sleep(250)
    return true
  }
  const key = async (k) => { await call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: k === 'Enter' ? 13 : 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: k === 'Enter' ? 13 : 27 }); await sleep(450) }

  async function loadNotch() {
    await setView(VIEW)
    await load({ settings: { ...SETTINGS, layout: 'notch' }, placement: NOTCH_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: CAPS })
    await sleep(500)
    await away(false); await sleep(300)
  }
  async function loadDock() {
    await setView(VIEW)
    const settings = { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: 'bottom' } }
    await load({ settings, placement: DOCK_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: CAPS })
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', ...STATUS })
    for (const a of ['claude', 'vscode', 'calc', 'explorer']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(800)
    await away(true); await sleep(300)
  }

  async function run(label, bottom) {
    const tag = 'plano-' + label
    const shotH = bottom ? 420 : 400
    console.log('== ' + label)

    // ---- Plano curto: texto, botões e aprovar ----
    await clearSent()
    await claude(IDLE, [plan('p1')]); await sleep(1000)
    let t = await text()
    console.log('  plano curto: texto lido', ok(t.includes('Trocar o filtro de busca') && t.includes('Risco')), '| botões Aprovar e Pedir mudança:', ok(t.includes('Aprovar') && t.includes('Pedir mudança')), '| altura', await boxH())
    await shot(tag + '-1-curto', bottom, shotH)
    await press('Aprovar')
    let sent = await perm()
    console.log('  Aprovar manda permitir:', ok(sent.length === 1 && sent[0].decision === 'permitir' && sent[0].id === 'p1'), JSON.stringify(sent))
    await claude(IDLE, []); await sleep(500)

    // ---- Plano de 9.000 caracteres: rola dentro do cartão, não passa do teto ----
    await clearSent()
    await claude(IDLE, [plan('p2', LONG)]); await sleep(1000)
    const h = await boxH()
    const scroll = await evaluate(`(() => { const e = document.querySelector('[data-plan-text]'); return e ? [e.scrollHeight > e.clientHeight + 4, e.clientHeight] : null })()`)
    console.log('  plano longo: rola por dentro', ok(scroll && scroll[0]), JSON.stringify(scroll), '| altura do cartão', h, '(teto 360 no notch, 320 no dock):', ok(h <= 372), '| Aprovar visível:', ok(Boolean(await btn('Aprovar'))))
    await shot(tag + '-2-longo', bottom, shotH)

    // ---- Pedir mudança: o campo abre, o cartão cresce menos que o teto, Enter manda negar com a mensagem ----
    await press('Pedir mudança')
    const abriu = await evaluate(`Boolean(document.querySelector('[data-ask-text]'))`)
    const h2 = await boxH()
    console.log('  Pedir mudança abre o campo:', ok(abriu), '| cartão ainda dentro do teto:', ok(h2 <= 372), h2, '| botão de enviar no campo:', ok(Boolean(await btn('Pedir mudança (Enter)'))))
    await typeInField('Faltou rodar o lint')
    await shot(tag + '-3-pedir-mudanca', bottom, shotH)
    await clearSent()
    await key('Enter')
    sent = await perm()
    console.log('  Enter envia negar com a mensagem:', ok(sent.length === 1 && sent[0].decision === 'negar' && sent[0].message === 'Faltou rodar o lint'), JSON.stringify(sent))
    await claude(IDLE, []); await sleep(500)

    // ---- Esc fecha só o campo; o cartão continua ----
    await claude(IDLE, [plan('p3')]); await sleep(900)
    await press('Pedir mudança'); await typeInField('rascunho'); await key('Escape')
    console.log('  Esc fecha só o campo:', ok(!(await evaluate(`Boolean(document.querySelector('[data-ask-text]'))`)) && (await text()).includes('Trocar o filtro')))
    await claude(IDLE, []); await sleep(400)

    // ---- Plano cortado ou de origem não conferida: só "Abrir para aprovar" ----
    await clearSent()
    await claude(IDLE, [ask('p4', { plano: { texto: BIG.slice(0, 5000), cortado: true, aprovar: false } })]); await sleep(1000)
    t = await text()
    console.log('  plano cortado: sem Aprovar', ok(!(await btn('Aprovar'))), '| explica o porquê:', ok(await evaluate(`Boolean(document.querySelector('[data-plan-app]'))`)), '| Abrir para aprovar:', ok(t.includes('Abrir para aprovar')))
    await shot(tag + '-4-cortado', bottom, shotH)
    await press('Abrir para aprovar')
    sent = await perm()
    console.log('  Abrir para aprovar manda terminal:', ok(sent.some((m) => m.decision === 'terminal' && m.id === 'p4')), JSON.stringify(sent))
    await claude(IDLE, []); await sleep(500)

    // ---- Plano sem texto (hook de outra versão) ----
    await claude(IDLE, [ask('p5')]); await sleep(900)
    console.log('  plano sem texto: aviso e sem Aprovar', ok(await evaluate(`Boolean(document.querySelector('[data-plan-empty]'))`) && !(await btn('Aprovar'))))
    await claude(IDLE, []); await sleep(400)

    // ---- Permissão com motivo ----
    await clearSent()
    await claude(IDLE, [permission('c1')]); await sleep(900)
    const h3 = await boxH()
    const lapis = await btn('Negar e dizer o motivo')
    console.log('  permissão normal: altura', h3, '| botão do motivo:', ok(Boolean(lapis)))
    await shot(tag + '-5-permissao', bottom, shotH)
    await press('Negar e dizer o motivo')
    const h4 = await boxH()
    console.log('  motivo aberto: cartão cresce (62 → 112):', ok(h4 > h3), h3 + ' → ' + h4)
    await typeInField('Não rode isso agora')
    await shot(tag + '-6-motivo', bottom, shotH)
    await clearSent()
    await key('Enter')
    sent = await perm()
    console.log('  Enter envia negar com o motivo:', ok(sent.length === 1 && sent[0].decision === 'negar' && sent[0].message === 'Não rode isso agora'), JSON.stringify(sent))
    await claude(IDLE, []); await sleep(500)

    // ---- Outra resposta: simples e múltipla ----
    await clearSent()
    await claude(IDLE, [question('q1')]); await sleep(1000)
    console.log('  pergunta: botão Outra resposta', ok(Boolean(await btn('Outra resposta'))))
    await press('Outra resposta'); await typeInField('Roxo')
    await shot(tag + '-7-outra-resposta', bottom, shotH)
    await key('Enter')
    sent = await perm()
    console.log('  Outra resposta (simples) manda o texto em free:', ok(sent.length === 1 && sent[0].decision === 'responder' && JSON.stringify(sent[0].answers) === '{"Qual cor usar no botão?":"Roxo"}' && JSON.stringify(sent[0].free) === '["Qual cor usar no botão?"]'), JSON.stringify(sent))
    await claude(IDLE, []); await sleep(500)

    await clearSent()
    await claude(IDLE, [question('q2', true)]); await sleep(1000)
    await press('Azul')
    await press('Outra resposta'); await typeInField('Roxo')
    await key('Enter')
    sent = await perm()
    console.log('  Outra resposta (múltipla) junta as marcadas e o texto:', ok(sent.length === 1 && sent[0].answers && Object.values(sent[0].answers)[0] === 'Azul, Roxo'), JSON.stringify(sent))
    await claude(IDLE, []); await sleep(500)

    // ---- Pedido de hook antigo: sem formato, só os botões ----
    await clearSent()
    await claude(IDLE, [permission('c2', { formato: undefined })]); await sleep(900)
    console.log('  hook antigo: sem botão de motivo', ok(!(await btn('Negar e dizer o motivo'))), '| altura', await boxH())
    await claude(IDLE, [question('q3', false, { formato: undefined })]); await sleep(900)
    console.log('  hook antigo: sem Outra resposta', ok(!(await btn('Outra resposta'))))
    await claude(IDLE, []); await sleep(500)

    // ---- Em chamada: plano discreto ----
    await privacy(MIC); await sleep(500)
    await claude(IDLE, [plan('p6')]); await sleep(1000)
    t = await text()
    const disc = await evaluate(`[...document.querySelectorAll('[data-discreet]')].map((e) => e.dataset.discreet)`)
    console.log('  em chamada: plano discreto', ok(disc.length === 1 && !t.includes('Trocar o filtro') && t.includes('plano pronto')), JSON.stringify(disc), '| altura', await boxH(), '| tem Ver:', ok(t.includes('Ver')))
    await shot(tag + '-8-em-chamada', bottom, shotH)
    await claude(IDLE, []); await privacy([]); await sleep(500)
  }

  return {
    async 'claude-plano-notch'() {
      await loadNotch()
      await run('notch', false)
      await resetView()
    },
    async 'claude-plano-dock'() {
      await loadDock()
      await run('dock', true)
      await resetView()
    },
  }
}
