// Cena do preview: Avisos › Discreto em chamada (retoque A3). PREVIEW_SLOT=123.
// "Em chamada" = outro app usando o microfone ou a câmera (mensagem privacy do host). Nessa hora o notch não toca som de "terminou" nem de atenção,
// esconde os avisos de baixa prioridade e, no pedido de permissão, na pergunta e no "rodar o próximo da fila", mostra só a ferramenta e o projeto
// (sem comando, sem o texto da pergunta e sem o item da fila). Fora de chamada tudo continua como sempre.
// A cena roda os dois lados (fora e dentro da chamada), no Notch e no Dock, e confere o texto na tela e o que a interface manda ao host (sound).
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=123 node tools/preview.mjs <pasta-saida> chamada-notch,chamada-dock
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, sleep, iso, load, SETTINGS, SESSIONS, pngIcon, baseApps } = ctx
  const VIEW = { w: 900, h: 420 }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const IDLE = [SESSIONS[1]]
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: false, trayMenu: true }
  const CAPS = { privacyUse: true }
  const COMMAND = 'npm run build && rm -rf segredo-do-cliente'
  const QUESTION_TEXT = 'Qual senha do banco de produção devo usar?'
  const QUEUE_TEXT = 'Depois roda o deploy com a chave do cliente'
  const MIC = [{ name: 'Discord', icon: null }]
  const MIC_HOST = [{ name: 'Windows PowerShell', icon: null }]
  const CAM = [{ name: 'Teams', icon: null }]

  const permission = (id) => ({ id, sessao: 's1', projeto: 'note-setup', ferramenta: 'Bash', titulo: 'Rodando comando: ' + COMMAND, alvo: COMMAND, tipo: 'bash', criado: iso(1000) })
  const question = (id) => ({
    id, sessao: 's1', projeto: 'note-setup', ferramenta: 'AskUserQuestion', titulo: 'Pergunta', alvo: '', tipo: 'pergunta', criado: iso(1000),
    perguntas: [{ pergunta: QUESTION_TEXT, cabecalho: 'Banco', opcoes: [{ rotulo: 'Produção', descricao: 'Dados reais' }, { rotulo: 'Teste', descricao: 'Base de teste' }] }],
  })
  const queueAsk = (id) => ({ id, sessao: 's1', projeto: 'note-setup', conversa: 'Notch 2.0', ferramenta: 'Fila', tipo: 'fila', titulo: 'Rodar o próximo da fila agora?', alvo: QUEUE_TEXT, criado: iso(1000) })
  const working = { ...SESSIONS[0], id: 's9', estado: 'trabalhando', projeto: 'note-setup' }
  const finished = { ...SESSIONS[1], id: 's9', projeto: 'note-setup', resumo: 'Terminei o deploy do cliente', atualizado: iso(500), fim: iso(500) }

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name, bottom, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: bottom ? VIEW.h - h : 0, width: VIEW.w, height: h, scale: 1.5 } })).data, 'base64'))
  const clearSent = () => evaluate('window.__sent.length = 0')
  const sounds = async () => (await evaluate('window.__sent')).filter((m) => m.type === 'sound').map((m) => m.kind)
  const text = () => evaluate(`document.body.innerText`)
  const discreet = () => evaluate(`[...document.querySelectorAll('[data-discreet]')].map((e) => e.dataset.discreet)`)
  const claude = (sessions, requests) => host({ type: 'claude', sessions, requests, limit: null })
  const privacy = (mic, cam) => host({ type: 'privacy', mic, cam })
  const away = (bottom) => mouse('mouseMoved', 5, bottom ? 5 : VIEW.h - 5)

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
    const tag = 'chamada-' + label
    console.log('== ' + label)
    const asked = (await evaluate('window.__sent')).filter((m) => m.type === 'sysIcons').length
    console.log('  a interface assina o privacy sozinha (pediu sysIcons ao abrir):', ok(asked >= 1), '(' + asked + ')')

    // ---- Fora de chamada: tudo normal ----
    await clearSent()
    await claude(IDLE, [permission('p1')]); await sleep(900)
    let t = await text()
    console.log('  fora de chamada, permissão com o comando:', ok(t.includes('npm run build') && (await discreet()).length === 0), '| som attention:', ok((await sounds()).includes('attention')))
    await shot(tag + '-1-permissao-normal', bottom, bottom ? 160 : 100)
    await claude(IDLE, [question('q1')]); await sleep(900)
    t = await text()
    console.log('  fora de chamada, pergunta com o texto e as opções:', ok(t.includes(QUESTION_TEXT) && t.includes('Produção') && (await discreet()).length === 0))
    await claude(IDLE, [queueAsk('f1')]); await sleep(800)
    t = await text()
    console.log('  fora de chamada, fila com o item:', ok(t.includes(QUEUE_TEXT) && (await discreet()).length === 0))
    await claude(IDLE, []); await sleep(500)

    // "terminou" fora de chamada: cartão e som
    await clearSent()
    await claude([working], []); await sleep(400)
    await claude([finished], []); await sleep(900)
    t = await text()
    console.log('  fora de chamada, "terminou": cartão', ok(t.includes('terminou')), '| som done:', ok((await sounds()).includes('done')))
    await shot(tag + '-2-terminou-normal', bottom, bottom ? 160 : 100)
    await claude(IDLE, []); await sleep(400)

    // ---- Em chamada (microfone do Discord) ----
    await privacy(MIC, []); await sleep(500)
    await clearSent()
    await claude(IDLE, [permission('p2')]); await sleep(900)
    t = await text()
    let kinds = await discreet()
    console.log('  em chamada, permissão discreta:', ok(kinds.join() === 'permission'), '| projeto e ferramenta:', ok(t.includes('note-setup') && t.includes('Bash')),
      '| sem comando:', ok(!t.includes('npm run') && !t.includes('segredo') && !t.includes('Rodando')), '| botões Permitir/Negar:', ok(t.includes('Permitir') && t.includes('Negar')),
      '| sem som attention:', ok(!(await sounds()).includes('attention')))
    await shot(tag + '-3-permissao-discreta', bottom, bottom ? 160 : 100)

    await claude(IDLE, [question('q2')]); await sleep(900)
    t = await text()
    kinds = await discreet()
    const box = await evaluate(`(() => { const r = (document.querySelector('[data-part="card"]') || document.querySelector('.notch')).getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) } })()`)
    console.log('  em chamada, pergunta discreta:', ok(kinds.join() === 'question'), '| projeto e ferramenta:', ok(t.includes('note-setup') && t.includes('AskUserQuestion')),
      '| sem texto nem opções:', ok(!t.includes(QUESTION_TEXT) && !t.includes('Produção') && !t.includes('Teste')), '| tem Ver:', ok(t.includes('Ver')), '| altura de uma linha (<= 80):', ok(box.h <= 80), JSON.stringify(box),
      '| sem som attention:', ok(!(await sounds()).includes('attention')))
    await shot(tag + '-4-pergunta-discreta', bottom, bottom ? 160 : 100)

    await claude(IDLE, [queueAsk('f2')]); await sleep(900)
    t = await text()
    console.log('  em chamada, fila sem o item:', ok((await discreet()).join() === 'queue' && !t.includes(QUEUE_TEXT) && t.includes('Rodar o próximo da fila')))

    // Ver na pergunta discreta: nada some, o painel abre com o conteúdo completo
    await claude(IDLE, [question('q3')]); await sleep(900)
    const ver = await evaluate(`(() => { const b = [...document.querySelectorAll('[data-discreet="question"] button')].find((x) => x.textContent.includes('Ver')); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    if (ver) { await click(ver[0], ver[1]); await sleep(1100) }
    console.log('  "Ver" abre o painel:', ok(Boolean(ver) && (await discreet()).length === 0))
    await away(bottom); await sleep(900)
    await claude(IDLE, []); await sleep(500)

    // "terminou" em chamada: nem cartão nem som
    await clearSent()
    await claude([working], []); await sleep(400)
    await claude([finished], []); await sleep(900)
    t = await text()
    console.log('  em chamada, "terminou": sem cartão', ok(!t.includes('terminou') && !t.includes('Terminei')), '| sem som done:', ok(!(await sounds()).includes('done')))
    await shot(tag + '-5-terminou-em-chamada', bottom, bottom ? 160 : 100)
    await claude(IDLE, []); await sleep(400)

    // ---- O teste de microfone do próprio notch não conta ----
    await claude(IDLE, [permission('p3')]); await sleep(700)
    await privacy(MIC_HOST, []); await host({ type: 'micTest', on: true, level: 20, recording: false, playing: false, error: null }); await sleep(500)
    t = await text()
    console.log('  teste de microfone do notch aberto (host na lista), sem outro app: aviso normal', ok(t.includes('npm run build') && (await discreet()).length === 0))
    await host({ type: 'micTest', on: false, level: 0, recording: false, playing: false, error: null }); await sleep(500)
    console.log('  teste fechado e a lista ainda com o microfone: volta ao discreto', ok((await discreet()).join() === 'permission'))
    await privacy([], []); await sleep(500)
    t = await text()
    console.log('  chamada acabou (lista vazia): aviso normal de novo', ok(t.includes('npm run build') && (await discreet()).length === 0))

    // ---- Só a câmera também conta ----
    await privacy([], CAM); await sleep(500)
    console.log('  só câmera em uso: discreto', ok((await discreet()).join() === 'permission'))
    await shot(tag + '-6-camera', bottom, bottom ? 160 : 100)
    await privacy([], []); await claude(IDLE, []); await sleep(500)

    // ---- Sem a capacidade privacyUse, nunca é chamada ----
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { privacyUse: false } }); await sleep(300)
    await privacy(MIC, CAM); await claude(IDLE, [permission('p4')]); await sleep(800)
    t = await text()
    console.log('  sem a capacidade privacyUse: aviso normal', ok(t.includes('npm run build') && (await discreet()).length === 0), JSON.stringify(t.slice(0, 120)), await discreet())
    await claude(IDLE, []); await privacy([], [])
  }

  return {
    async 'chamada-notch'() {
      await loadNotch()
      await run('notch', false)
      await resetView()
    },
    async 'chamada-dock'() {
      await loadDock()
      await run('dock', true)
      await resetView()
    },
  }
}
