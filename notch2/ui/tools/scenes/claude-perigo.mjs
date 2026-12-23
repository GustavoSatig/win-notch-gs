// Cena do preview: Claude › Sempre permitir e comando perigoso (CC3). PREVIEW_SLOT=193.
// Cartão vermelho do comando perigoso (Permitir só segurando 1,2 s: 0, 50 e ~90 %, soltar no meio, trocar de pedido segurando), "Sempre" em dois cliques,
// comando cortado ("ver inteiro" no painel), em chamada (só Ver e Negar) e o pedido de hook antigo. Confere o texto, as alturas e o que a interface manda ao host.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=193 node tools/preview.mjs <pasta-saida> claude-perigo-notch,claude-perigo-dock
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

  const base = (id, extra = {}) => ({ id, sessao: SESSIONS[1].id, projeto: 'note-setup', conversa: 'Notch 2.0', ferramenta: 'Bash', titulo: 'Rodando comando', alvo: 'npm test', tipo: 'comando', criado: iso(1000), formato: 2, ...extra })
  const danger = (id, extra = {}) => base(id, { alvo: 'git reset --hard origin/main', perigo: { motivo: 'pode perder trabalho do git' }, ...extra })
  const normal = (id, extra = {}) => base(id, { perigo: null, ...extra })
  const LONGO = `echo ${'a'.repeat(260)} && ls -la ${'/pasta/muito/funda'.repeat(8)}`
  const INTEIRO = `${LONGO}\n# fim do comando inteiro`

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
  // a barra do botão de segurar: fração da largura do botão (0 a 1)
  const bar = () => evaluate(`(() => { const b = document.querySelector('[data-hold]'); const l = document.querySelector('[data-hold-bar]'); if (!b || !l) return null; return Math.round((l.getBoundingClientRect().width / b.getBoundingClientRect().width) * 100) / 100 })()`)
  const redCard = () => evaluate(`Boolean(document.querySelector('[data-danger]'))`)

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
    const tag = 'perigo-' + label
    const shotH = bottom ? 300 : 260
    let sent
    console.log('== ' + label)

    // ---- Perigoso: vermelho, 114 px, motivo, sem Permitir; clique rápido não faz nada ----
    await clearSent()
    await claude(IDLE, [danger('d1')]); await sleep(1000)
    let t = await text()
    const h = await boxH()
    console.log('  cartão vermelho:', ok(await redCard()), '| motivo escrito:', ok(t.includes('Parece perigoso: pode perder trabalho do git')), '| comando à vista:', ok(t.includes('git reset --hard origin/main')), '| altura 114:', ok(Math.abs(h - 114) <= 2), h)
    console.log('  só "Segure para permitir" (sem Permitir comum nem Sempre):', ok(Boolean(await btn('Segure para permitir')) && !(await btn('Permitir')) && !(await btn('Sempre'))), '| Negar:', ok(Boolean(await btn('Negar'))))
    await shot(tag + '-1-perigoso', bottom, shotH)
    const hold = await btn('Segure para permitir')
    await click(hold[0], hold[1]); await sleep(300)
    console.log('  clique rápido não permite:', ok((await perm()).length === 0))

    // ---- Segurando: 0, ~50 e ~90 %; completa e permite ----
    await mouse('mouseMoved', hold[0], hold[1]); await mouse('mousePressed', hold[0], hold[1], 'left', 1)
    const t0 = Date.now()
    await sleep(40)
    const b0 = await bar()
    await sleep(Math.max(0, 560 - (Date.now() - t0)))
    const b50 = await bar()
    await shot(tag + '-3-segurando-50', bottom, shotH)   // o print demora: a barra já passou do meio quando sai
    await sleep(Math.max(0, 1000 - (Date.now() - t0)))
    const b90 = await bar()
    console.log('  barra enchendo: início', b0, '| meio', b50, '| perto do fim', b90, ':', ok(b0 !== null && b0 < 0.2 && b50 > 0.3 && b50 < 0.75 && b90 !== null && b90 > 0.7 && b90 <= 1))
    await sleep(Math.max(0, 1400 - (Date.now() - t0)))
    await mouse('mouseReleased', hold[0], hold[1], 'left', 1)
    sent = await perm()
    console.log('  segurou 1,2 s: manda permitir uma vez, sem sempre:', ok(sent.length === 1 && sent[0].decision === 'permitir' && sent[0].id === 'd1' && sent[0].always === undefined), JSON.stringify(sent))
    await claude(IDLE, []); await sleep(500)

    // ---- Soltar no meio zera ----
    await clearSent()
    await claude(IDLE, [danger('d2')]); await sleep(1000)
    const h2 = await btn('Segure para permitir')
    await mouse('mouseMoved', h2[0], h2[1]); await mouse('mousePressed', h2[0], h2[1], 'left', 1); await sleep(600)
    const meio = await bar()
    await mouse('mouseReleased', h2[0], h2[1], 'left', 1); await sleep(300)
    console.log('  soltar no meio: barra estava', meio, 'e zera:', ok(meio > 0.3 && (await bar()) === 0), '| nada enviado mesmo esperando:', ok((await perm()).length === 0))
    await sleep(1200)
    console.log('  e continua sem enviar depois de 1,2 s:', ok((await perm()).length === 0))
    // sair do botão segurando também zera
    await mouse('mousePressed', h2[0], h2[1], 'left', 1); await sleep(500)
    await mouse('mouseMoved', h2[0] + 400, h2[1] + 160); await sleep(250)
    const fora = await bar()
    await mouse('mouseReleased', h2[0] + 400, h2[1] + 160, 'left', 1); await sleep(1300)
    console.log('  sair do botão segurando zera (barra', fora + ') e não permite:', ok(fora === 0 && (await perm()).length === 0))

    // ---- Trocar de pedido segurando zera ----
    await clearSent()
    await claude(IDLE, [danger('d3')]); await sleep(1000)
    const h3 = await btn('Segure para permitir')
    await mouse('mouseMoved', h3[0], h3[1]); await mouse('mousePressed', h3[0], h3[1], 'left', 1); await sleep(500)
    await claude(IDLE, [danger('d4', { alvo: 'rm -rf build', perigo: { motivo: 'apaga arquivos' } })]); await sleep(1100)
    const novo = await bar()
    await mouse('mouseReleased', h3[0], h3[1], 'left', 1); await sleep(300)
    console.log('  trocar de pedido segurando: o novo começa do zero (barra', novo + '), mostra o novo comando e nada é enviado:', ok(novo === 0 && (await text()).includes('rm -rf build') && (await perm()).length === 0), JSON.stringify(await perm()))
    await shot(tag + '-5-trocou', bottom, shotH)
    await clearSent()
    await press('Negar')
    sent = await perm()
    console.log('  Negar manda negar:', ok(sent.length === 1 && sent[0].decision === 'negar' && sent[0].id === 'd4'), JSON.stringify(sent))
    await claude(IDLE, []); await sleep(500)

    // ---- Perigoso com regra do Sempre (não deveria vir do hook): sem botão Sempre ----
    await claude(IDLE, [danger('d5', { sempre: ['Bash(git reset --hard origin/main)'] })]); await sleep(900)
    console.log('  perigoso nunca tem Sempre, mesmo com regra no arquivo:', ok(!(await btn('Sempre'))))
    await claude(IDLE, []); await sleep(400)

    // ---- Sempre em dois cliques ----
    await clearSent()
    await claude(IDLE, [normal('s1', { sempre: ['Bash(npm test)'] })]); await sleep(1000)
    const h4 = await boxH()
    console.log('  comando normal: vermelho não:', ok(!(await redCard())), '| botão Sempre:', ok(Boolean(await btn('Sempre'))), '| Permitir:', ok(Boolean(await btn('Permitir'))), '| altura', h4)
    await shot(tag + '-6-sempre-0', bottom, shotH)
    await press('Sempre')
    t = await text()
    const h5 = await boxH()
    console.log('  Sempre abre a linha, sem enviar nada:', ok(t.includes('Nesta sessão, não perguntar mais: Bash(npm test)') && Boolean(await btn('Confirmar')) && Boolean(await btn('Voltar')) && (await perm()).length === 0), '| cartão cresce:', ok(h5 > h4), h4 + ' → ' + h5)
    await shot(tag + '-7-sempre-linha', bottom, shotH)
    await press('Voltar')
    console.log('  Voltar fecha a linha:', ok(!(await text()).includes('não perguntar mais') && (await boxH()) === h4))
    await press('Sempre'); await press('Negar e dizer o motivo')
    console.log('  motivo e Sempre não ficam abertos juntos:', ok(Boolean(await evaluate(`Boolean(document.querySelector('[data-ask-text]'))`)) && !(await text()).includes('não perguntar mais')))
    await press('Sempre')
    console.log('  Sempre fecha o motivo:', ok(!(await evaluate(`Boolean(document.querySelector('[data-ask-text]'))`)) && (await text()).includes('não perguntar mais')))
    await press('Confirmar')
    sent = await perm()
    console.log('  Confirmar manda permitir com always:', ok(sent.length === 1 && sent[0].decision === 'permitir' && sent[0].always === true && sent[0].id === 's1' && Object.keys(sent[0]).sort().join() === 'always,decision,id,type'), JSON.stringify(sent))
    await claude(IDLE, []); await sleep(500)

    // ---- Sem regra aprovada ou de hook antigo: sem Sempre; Permitir comum manda só permitir ----
    await clearSent()
    await claude(IDLE, [normal('s2')]); await sleep(900)
    console.log('  sem regras no pedido: sem Sempre:', ok(!(await btn('Sempre'))), '| altura', await boxH())
    await press('Permitir')
    sent = await perm()
    console.log('  Permitir comum manda só permitir:', ok(sent.length === 1 && sent[0].decision === 'permitir' && sent[0].always === undefined), JSON.stringify(sent))
    await claude(IDLE, []); await sleep(400)
    await claude(IDLE, [base('s3', { formato: undefined, sempre: ['Bash(npm test)'] })]); await sleep(900)
    console.log('  hook antigo (sem formato): sem Sempre, sem vermelho:', ok(!(await btn('Sempre')) && !(await redCard())))
    await claude(IDLE, [base('s4', { formato: undefined, perigo: { motivo: 'apaga arquivos' }, alvo: 'rm -rf x' })]); await sleep(900)
    console.log('  perigo vale até num pedido sem formato (vermelho, só segurar):', ok((await redCard()) && Boolean(await btn('Segure para permitir'))))
    await claude(IDLE, []); await sleep(400)

    // ---- Comando cortado: aviso no cartão e o texto inteiro no painel ----
    await claude(IDLE, [normal('c1', { alvo: LONGO.slice(0, 219) + '…', alvoCortado: true, alvoInteiro: INTEIRO })]); await sleep(1000)
    t = await text()
    console.log('  comando cortado: "Comando cortado · ver inteiro" no cartão:', ok(t.includes('Comando cortado · ver inteiro')), '| altura', await boxH())
    await shot(tag + '-8-cortado', bottom, shotH)
    const head = await evaluate(`(() => { const els = [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && e.textContent.includes('Comando cortado')); const e = els[0]; if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    if (head) { await click(head[0], head[1]); await sleep(900) }
    const inteiro = await evaluate(`(() => { const e = document.querySelector('[data-full-target]'); return e ? e.textContent : null })()`)
    console.log('  clicar abre o painel com o comando inteiro:', ok(inteiro !== null && inteiro.includes('# fim do comando inteiro') && inteiro.includes('/pasta/muito/funda')))
    await shot(tag + '-9-painel-cortado', bottom, bottom ? 420 : 400)
    await claude(IDLE, []); await sleep(600)
    await away(bottom); await sleep(900)

    // ---- Painel: comando perigoso também pede para segurar ----
    await clearSent()
    await claude(IDLE, [danger('p1', { alvoCortado: true, alvoInteiro: 'git reset --hard origin/main\n# comando inteiro' })]); await sleep(900)
    const alvo = await evaluate(`(() => { const e = document.querySelector('[data-danger] pre'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    if (alvo) { await click(alvo[0], alvo[1]); await sleep(900) }
    t = await text()
    console.log('  painel: aviso vermelho no corpo do pedido:', ok(await evaluate(`Boolean(document.querySelector('[data-danger-note]'))`) && t.includes('Parece perigoso')), '| Segure para permitir:', ok(Boolean(await btn('Segure para permitir'))), '| sem Permitir comum:', ok(!(await btn('Permitir'))))
    await shot(tag + '-10-painel-perigoso', bottom, bottom ? 420 : 400)
    const hp = await btn('Segure para permitir')
    if (hp) {
      await mouse('mouseMoved', hp[0], hp[1]); await mouse('mousePressed', hp[0], hp[1], 'left', 1); await sleep(1500)
      await mouse('mouseReleased', hp[0], hp[1], 'left', 1)
    }
    sent = await perm()
    console.log('  painel: segurar permite:', ok(sent.length === 1 && sent[0].decision === 'permitir' && sent[0].id === 'p1'), JSON.stringify(sent))
    await claude(IDLE, []); await sleep(600)
    await away(bottom); await sleep(900)

    // ---- Em chamada: perigoso só com Ver e Negar; comum igual a antes ----
    await privacy(MIC); await sleep(500)
    await clearSent()
    await claude(IDLE, [danger('i1')]); await sleep(1000)
    t = await text()
    const disc = await evaluate(`[...document.querySelectorAll('[data-discreet]')].map((e) => e.dataset.discreet)`)
    console.log('  em chamada, perigoso: discreto', ok(disc.length === 1 && !t.includes('git reset')), '| só Ver e Negar:', ok(Boolean(await btn('Ver')) && Boolean(await btn('Negar')) && !(await btn('Permitir')) && !(await btn('Segure'))), '| diz que parece perigoso:', ok(t.includes('parece perigoso')), '| altura', await boxH())
    await shot(tag + '-11-em-chamada', bottom, shotH)
    await claude(IDLE, [normal('i2')]); await sleep(900)
    console.log('  em chamada, comum: Permitir como antes:', ok(Boolean(await btn('Permitir')) && !(await btn('Ver'))))
    await claude(IDLE, []); await privacy([]); await sleep(500)
  }

  return {
    async 'claude-perigo-notch'() {
      await loadNotch()
      await run('notch', false)
      await resetView()
    },
    async 'claude-perigo-dock'() {
      await loadDock()
      await run('dock', true)
      await resetView()
    },
  }
}
