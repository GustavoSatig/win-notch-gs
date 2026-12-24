// Cena do preview: Entradas › Aviso vindo de script (parte 2 de 3). PREVIEW_SLOT=200.
// O cartão (ok, erro, info; título e texto no máximo; origem reservada) no notch, no dock e em "Os dois"; em chamada, Modo fino e jogo só o sino;
// a lista do sino; recarregar não traz de volta; e o cartão esperando atrás de um pedido do Claude.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=200 node tools/preview.mjs <pasta-saida> aviso-script-notch,aviso-script-dock,aviso-script-dois,aviso-script-sino
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, sleep, iso, load, SETTINGS, SESSIONS, pngIcon, baseApps, dockPage } = ctx
  const VIEW = { w: 900, h: 420 }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const IDLE = [SESSIONS[1]]
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: false, trayMenu: true }
  const COMMAND = 'npm run build'
  const permission = { id: 'p1', sessao: 's1', projeto: 'note-setup', ferramenta: 'Bash', titulo: 'Rodando comando: ' + COMMAND, alvo: COMMAND, tipo: 'bash', criado: iso(1000) }

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name, bottom, h) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: bottom ? VIEW.h - h : 0, width: VIEW.w, height: h, scale: 1.5 } })).data, 'base64'))
  const sounds = async () => (await evaluate('window.__sent')).filter((m) => m.type === 'sound').map((m) => m.kind)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const text = () => evaluate('document.body.innerText')
  // o que o cartão mostra: tipo, linhas, se algo passa da borda e quantos links há
  const card = () => evaluate(`(() => {
    const e = document.querySelector('[data-script-notice]'); if (!e) return null
    const box = e.getBoundingClientRect(); const inside = [...e.querySelectorAll('*')].every((c) => { const r = c.getBoundingClientRect(); return r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && r.bottom <= box.bottom + 0.5 })
    return { kind: e.dataset.scriptNotice, lines: [...e.querySelectorAll('p')].map((p) => p.innerText.trim()), inside, links: e.querySelectorAll('a').length, buttons: e.querySelectorAll('button').length }
  })()`)

  // Como o host: a lista dos últimos 10 a cada aviso, com "at" sempre crescente
  let items = []
  let seq = 0
  const notify = async (over = {}) => {
    seq += 1
    items = [...items, { id: 'n' + seq, at: Date.now() + (over.age ? -over.age : 0), title: 'Build terminou', text: 'win-notch-gs, 42 s', kind: 'ok', origin: 'npm', ...over }].slice(-10)
    await host({ type: 'scriptNotice', items })
    await sleep(700)
  }
  const PORT = 4317 + Number(process.env.PREVIEW_SLOT || 0) * 10
  async function open({ settings = {}, placement = NOTCH_PLACEMENT, caps = { privacyUse: true } } = {}) {
    items = []
    await call('Emulation.setDeviceMetricsOverride', { width: VIEW.w, height: VIEW.h, deviceScaleFactor: 1.5, mobile: false })
    await call('Page.navigate', { url: `http://127.0.0.1:${PORT}/` }) // abre a origem para limpar o localStorage que sobrou de outra rodada
    await sleep(700)
    await evaluate(`for (const k of ['notch.quiet.v1', 'notch.notices', 'notch.notices.seen', 'notch.scriptNotice.last']) localStorage.removeItem(k)`)
    await load({ settings: { ...SETTINGS, layout: 'notch', ...settings }, placement, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
    await sleep(500)
    await mouse('mouseMoved', 5, placement === DOCK_PLACEMENT ? 5 : VIEW.h - 5); await sleep(300)
    await clearSent()
  }
  const bell = () => evaluate(`JSON.parse(localStorage.getItem('notch.notices') || '[]').filter((n) => n.source === 'script').map((n) => n.title + ' | ' + n.text)`)

  return {
    async 'aviso-script-notch'() {
      console.log('== aviso-script-notch')
      await open()
      await notify()
      let c = await card()
      console.log('  ok: "Script · npm", título e texto:', ok(c && c.kind === 'ok' && c.lines[0] === 'Script · npm' && /Build terminou/.test(c.lines[1])), '| dentro do cartão:', ok(c?.inside), '| sem link, só o ×:', ok(c?.links === 0 && c?.buttons === 1), '| som:', ok((await sounds()).join() === 'done'), JSON.stringify(c))
      await shot('aviso-script-1-ok', false, 100)
      await clearSent()
      await notify({ kind: 'erro', title: 'Build falhou', text: '', origin: 'git' })
      c = await card()
      console.log('  erro troca o anterior:', ok(c && c.kind === 'erro' && c.lines[0] === 'Script · git'), '| som de atenção:', ok((await sounds()).join() === 'attention'))
      await shot('aviso-script-2-erro', false, 100)
      await clearSent()
      await notify({ kind: 'info', title: 'Veja https://exemplo.com.br & <b>pronto</b>', text: '', origin: 'claude-code' })
      c = await card()
      console.log('  info com endereço e origem reservada: só "Script", nada clicável, sem som:', ok(c && c.lines[0] === 'Script' && c.links === 0 && c.lines[1].includes('<b>pronto</b>') && (await sounds()).length === 0))
      await shot('aviso-script-3-info', false, 100)
      await notify({ title: 'Título com sessenta caracteres para ver onde o cartão o corta'.slice(0, 60), text: 'Texto comprido, com cento e sessenta caracteres. '.repeat(4).slice(0, 160) })
      c = await card()
      console.log('  título e texto no máximo, dentro do cartão:', ok(c?.inside))
      await shot('aviso-script-4-maximo', false, 100)
      await sleep(6000)
      console.log('  some sozinho em 6 s:', ok((await card()) === null))

      // atrás de um pedido do Claude
      await host({ type: 'claude', sessions: IDLE, requests: [permission], limit: null }); await sleep(700)
      await notify()
      console.log('  com pedido do Claude: o pedido fica na frente:', ok((await card()) === null && (await text()).includes('npm run build')))
      await shot('aviso-script-5-atras-do-pedido', false, 120)
      await host({ type: 'claude', sessions: IDLE, requests: [], limit: null }); await sleep(700)
      console.log('  respondido o pedido, o aviso aparece:', ok((await card()) !== null))

      // só o sino
      for (const [name, before, settings] of [
        ['chamada', () => host({ type: 'privacy', mic: [{ name: 'Discord', icon: null }], cam: [] }), {}],
        ['fino', async () => {}, { thin: true }],
        ['jogo', () => host({ type: 'game', on: true }), {}],
      ]) {
        await open({ settings })
        await before(); await sleep(500); await clearSent()
        await notify()
        console.log(`  ${name}: sem cartão e sem som, com sino:`, ok((await card()) === null && (await sounds()).length === 0 && (await bell()).length === 1))
        await shot('aviso-script-6-' + name, false, 100)
      }
      await open()
      await notify({ age: 90_000 })
      console.log('  chegou com mais de 60 s: só o sino:', ok((await card()) === null && (await bell()).length === 1))
      await resetView()
    },

    async 'aviso-script-dock'() {
      console.log('== aviso-script-dock')
      await open({ settings: { layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: 'bottom' } }, placement: DOCK_PLACEMENT })
      await host({ type: 'dock', apps: baseApps(), foreground: null })
      await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
      for (const a of ['claude', 'vscode', 'calc', 'explorer']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
      await sleep(800)
      await notify()
      const c = await card()
      console.log('  cartão em cima do dock:', ok(c?.inside && c.lines[0] === 'Script · npm'))
      await shot('aviso-script-7-dock', true, 170)
      await resetView()
    },

    async 'aviso-script-dois'() {
      console.log('== aviso-script-dois')
      await open({ settings: { layout: 'both' }, caps: { privacyUse: true, dockWindow: true } })
      await host({ type: 'dock', apps: baseApps(), foreground: null })
      await host({ type: 'dockWindow', state: 'ready' }); await sleep(1200)
      const dp = await dockPage()
      await notify()
      const inDock = dp ? await dp.evaluate(`Boolean(document.querySelector('[data-script-notice]'))`) : null
      console.log('  "Os dois": o cartão aparece no notch:', ok((await card()) !== null), '| e não no dock:', ok(inDock === false))
      await shot('aviso-script-8-os-dois', false, 100)
      await resetView()
    },

    async 'aviso-script-sino'() {
      console.log('== aviso-script-sino')
      await open()
      for (let i = 1; i <= 12; i += 1) { items = [...items, { id: 's' + i, at: Date.now() + i, title: 'Aviso ' + i, text: 'texto', kind: 'info', origin: i % 2 ? 'git' : 'npm' }].slice(-10); await host({ type: 'scriptNotice', items }); await sleep(80) }
      const list = await bell()
      console.log('  sino: no máximo 10 de script, o mais novo em cima:', ok(list.length === 10 && list[0] === 'Script · npm | Aviso 12 · texto'), list.length)
      await sleep(6500)
      await mouse('mouseMoved', VIEW.w / 2, 12); await sleep(250)
      await mouse('mouseMoved', VIEW.w / 2, 60); await sleep(800)
      const at = await evaluate(`(() => { const e = document.querySelector('button[title^="Avisos"]'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      if (at) { await click(at[0], at[1]); await sleep(900) }
      console.log('  lista aberta com os avisos:', ok(/Script · npm/.test(await text()) && /Aviso 12/.test(await text())))
      await shot('aviso-script-9-sino', false, 340)

      // limpou e recarregou: a lista antiga do host não volta
      const old = items
      await evaluate(`localStorage.setItem('notch.notices', '[]')`)
      await load({ settings: { ...SETTINGS, layout: 'notch' }, placement: NOTCH_PLACEMENT, sessions: IDLE })
      await host({ type: 'scriptNotice', items: old }); await sleep(600)
      console.log('  recarregou: nada volta ao sino nem vira cartão:', ok((await bell()).length === 0 && (await card()) === null))
      await resetView()
    },
  }
}
