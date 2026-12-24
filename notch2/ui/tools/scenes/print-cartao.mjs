// Cena do preview: Entradas › Print vira cartão: o cartão (parte 3 de 3). PREVIEW_SLOT=201.
// O preview não tem host: a cena manda o que o host mandaria (screenshot, screenshotResult, phone, phoneTransfer) e confere o que o cartão mostra e pede.
// Paisagem, retrato e minúsculo; com e sem celular; copiado, falha e esperando o celular; mouse em cima; em chamada, silêncio e fino; jogo; sem capacidade;
// notch M e G, dock e "Os dois"; a linha em Ajustes › Geral sem rolar.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=201 node tools/preview.mjs <pasta-saida> print-cartao-notch,print-cartao-celular,print-cartao-estados,print-cartao-dock,print-cartao-dois,print-cartao-ajustes
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, sleep, load, openAjustes, SETTINGS, SESSIONS, pngIcon, baseApps, dockPage } = ctx
  const VIEW = { w: 900, h: 420 }
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const IDLE = [SESSIONS[1]]
  const DOCK = { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, tray: false, trayMenu: true }
  const PHONE = {
    type: 'phone', available: true,
    state: { tailscale: 'ok', serve: 'ok', url: 'https://maquina.falsa.ts.net', pairing: null, mirrorViewers: 0, devices: [{ id: '0123456789abcdef', name: 'Xiaomi', createdAt: '2026-12-01T10:00:00Z', seenAt: '2026-12-24T10:00:00Z' }] },
  }

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name, h = 120, bottom = false) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: bottom ? VIEW.h - h : 0, width: VIEW.w, height: h, scale: 1.5 } })).data, 'base64'))
  const sent = async (type) => (await evaluate('window.__sent')).filter((m) => m.type === type)
  const clearSent = () => evaluate('window.__sent.length = 0')
  // o que o cartão mostra: passo, linha, botões, miniatura e o que passa da borda ou fica cortado
  const card = () => evaluate(`(() => {
    const e = document.querySelector('[data-screenshot]'); if (!e) return null
    const box = e.getBoundingClientRect(); const all = [...e.querySelectorAll('*')]
    const img = e.querySelector('img')?.getBoundingClientRect()
    return {
      step: e.dataset.screenshot, line: e.querySelector('[data-screenshot-line]').innerText.trim(), buttons: [...e.querySelectorAll('button')].map((b) => b.innerText.trim() || b.title),
      img: img ? [Math.round(img.width), Math.round(img.height)] : null,
      fits: all.every((c) => { const r = c.getBoundingClientRect(); return r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 }) && all.every((c) => getComputedStyle(c).textOverflow !== 'ellipsis' || c.scrollWidth <= c.clientWidth + 1),
    }
  })()`)
  const buttonAt = (name) => evaluate(`(() => { const b = [...document.querySelectorAll('[data-screenshot] button')].find((x) => (x.innerText.trim() || x.title) === ${JSON.stringify(name)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const press = async (name) => { const at = await buttonAt(name); if (at) await click(at[0], at[1]); await sleep(150) }
  const away = async (docked = false) => { await mouse('mouseMoved', 5, docked ? 5 : VIEW.h - 5); await sleep(150) }

  // Miniatura falsa (até 192x120, como a do host): janelas e texto desenhados num canvas
  const thumbOf = (w, h) => evaluate(`(() => {
    const k = Math.min(1, 192 / ${w}, 120 / ${h}); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(${w} * k)); c.height = Math.max(1, Math.round(${h} * k))
    const g = c.getContext('2d'); const f = g.createLinearGradient(0, 0, c.width, c.height); f.addColorStop(0, '#dbeafe'); f.addColorStop(1, '#1d4ed8'); g.fillStyle = f; g.fillRect(0, 0, c.width, c.height)
    g.fillStyle = '#fff'; g.fillRect(c.width * 0.15, c.height * 0.2, c.width * 0.6, c.height * 0.5); g.fillStyle = '#334155'; for (let i = 0; i < 4; i += 1) g.fillRect(c.width * 0.2, c.height * (0.28 + i * 0.09), c.width * (0.45 - i * 0.07), 2)
    return c.toDataURL('image/jpeg', 0.8)
  })()`)
  let seq = 0
  let id = ''
  const take = async (w = 2560, h = 1600, bytes = 1_258_291) => {
    seq += 1
    id = seq.toString(16).padStart(16, '0')
    await host({ type: 'screenshot', shot: { id, at: Date.now(), w, h, bytes, thumb: await thumbOf(w, h) } })
    await sleep(700)
  }
  const answer = async (action, good) => { await host({ type: 'screenshotResult', id, action, ok: good }); await sleep(250) }
  const PORT = 4317 + Number(process.env.PREVIEW_SLOT || 0) * 10
  async function open({ settings = {}, placement = NOTCH_PLACEMENT, caps = {}, phone = true } = {}) {
    await call('Emulation.setDeviceMetricsOverride', { width: VIEW.w, height: VIEW.h, deviceScaleFactor: 1.5, mobile: false })
    await call('Page.navigate', { url: `http://127.0.0.1:${PORT}/` }) // abre a origem para limpar o localStorage que sobrou de outra rodada
    await sleep(700)
    await evaluate(`for (const k of ['notch.quiet.v1', 'notch.notices', 'notch.notices.seen']) localStorage.removeItem(k)`)
    await load({ settings: { ...SETTINGS, layout: 'notch', phone: { ...SETTINGS.phone, enabled: phone }, ...settings }, placement, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { privacyUse: true, screenshots: true, ...caps } })
    if (phone) await host(PHONE)
    await sleep(500)
    await away(placement === DOCK_PLACEMENT)
    await clearSent()
  }

  return {
    async 'print-cartao-notch'() {
      console.log('== print-cartao-notch')
      await open({ phone: false })
      for (const [name, w, h, bytes, detail] of [['paisagem', 2560, 1600, 1_258_291, '2560x1600 · 1,2 MB'], ['retrato', 900, 1600, 640_000, '900x1600 · 625 KB'], ['minusculo', 24, 16, 420, '24x16 · 420 B'], ['faixa', 5120, 200, 90_000, '5120x200 · 88 KB']]) {
        await take(w, h, bytes)
        const c = await card()
        console.log(`  ${name}: "${detail}"`, ok(c?.line === detail), '| miniatura até 96x60:', ok(c?.img && c.img[0] <= 96 && c.img[1] <= 60), '| nada cortado:', ok(c?.fits), '| sem celular, sem o botão:', ok(c && !c.buttons.includes('Celular')), JSON.stringify(c))
        await shot('print-cartao-1-' + name)
      }
      console.log('  sem som:', ok((await sent('sound')).length === 0))
      await host({ type: 'screenshot', shot: null }); await sleep(500)
      console.log('  apagado: some na hora:', ok((await card()) === null))
      await take(); await sleep(6500)
      const before = await card(); await sleep(1500)
      console.log('  some sozinho em 8 s:', ok(before !== null && (await card()) === null))

      // o mouse em cima segura; os botões pedem ao host
      await take()
      const at = await buttonAt('Copiar caminho')
      await mouse('mouseMoved', at[0], at[1]); await sleep(8500)
      console.log('  mouse em cima: continua depois de 8 s:', ok((await card()) !== null))
      await clearSent(); await press('Copiar caminho')
      console.log('  Copiar caminho pede ao host:', ok(JSON.stringify(await sent('screenshotAct')) === JSON.stringify([{ type: 'screenshotAct', id, action: 'copyPath' }])))
      await answer('copyPath', true)
      console.log('  copiado:', ok((await card())?.line === 'Caminho copiado'))
      await shot('print-cartao-2-copiado')
      await sleep(1600)
      console.log('  fecha em 1,5 s, mesmo com o mouse em cima:', ok((await card()) === null))
      await away()
      await take(); await press('Copiar caminho'); await answer('copyPath', false)
      const failed = await card()
      console.log('  falhou: avisa e deixa os botões:', ok(failed?.line === 'Não consegui copiar' && failed.buttons.includes('Copiar caminho') && failed.fits))
      await shot('print-cartao-3-falha')
      await clearSent(); await press('Abrir o print')
      console.log('  clicar na miniatura abre:', ok((await sent('screenshotAct'))[0]?.action === 'open'))
      await answer('open', true)
      console.log('  abriu: fecha já:', ok((await card()) === null))

      // atrás de um pedido do Claude e o chip "+1" por baixo da miniatura
      await open({ phone: false })
      await host({ type: 'phoneInbox', items: [{ id: '00112233445566aa', kind: 'link', state: 'asking', url: 'https://exemplo.com.br/a', host: 'exemplo.com.br', at: Date.now() }] })
      await take()
      console.log('  na frente do link do celular:', ok((await card()) !== null))
      await shot('print-cartao-4-empilhado')
      await resetView()
    },

    async 'print-cartao-celular'() {
      console.log('== print-cartao-celular')
      await open()
      await take()
      const c = await card()
      console.log('  com um aparelho: botão Celular e nada cortado:', ok(c?.buttons.includes('Celular') && c.fits), JSON.stringify(c?.buttons))
      await shot('print-cartao-5-com-celular')
      await clearSent(); await press('Celular')
      console.log('  pede ao host:', ok((await sent('screenshotAct'))[0]?.action === 'send'))
      await host({ type: 'phoneTransfer', out: { kind: 'file', state: 'waiting', name: 'Captura de tela Banco.png', size: 1_258_291 }, inbox: [] })
      await answer('send', true)
      const w = await card()
      console.log('  esperando o celular, sem o nome do arquivo:', ok(w?.line === 'Esperando o celular baixar o print (1,2 MB)' && w.fits))
      await shot('print-cartao-6-esperando')
      await sleep(4000)
      console.log('  fecha em 4 s:', ok((await card()) === null))
      await take(); await press('Celular')
      await host({ type: 'phoneTransfer', out: { kind: 'file', state: 'refused', reason: 'ocupado', name: '', size: 0 }, inbox: [] })
      await answer('send', false)
      console.log('  recusado, com o motivo:', ok((await card())?.line === 'Já há um arquivo esperando o celular.'))
      await shot('print-cartao-7-recusado')
      await resetView()
    },

    async 'print-cartao-estados'() {
      console.log('== print-cartao-estados')
      await open()
      await host({ type: 'privacy', mic: [{ name: 'Discord', icon: null }], cam: [] }); await sleep(500)
      await take()
      const c = await card()
      console.log('  em chamada: cartão sem miniatura:', ok(c && c.img === null && c.fits))
      await shot('print-cartao-8-chamada')
      await open({ settings: { thin: true } }); await take()
      console.log('  Modo fino: aparece:', ok((await card()) !== null)); await shot('print-cartao-9-fino')
      await open(); await host({ type: 'game', on: true }); await sleep(400); await take()
      console.log('  Modo Jogo: não aparece:', ok((await card()) === null))
      await open({ settings: { screenshotCard: false } }); await take()
      console.log('  ajuste desligado: não aparece:', ok((await card()) === null))
      await open({ caps: { screenshots: undefined } }); await take()
      console.log('  host sem a capacidade: não aparece:', ok((await card()) === null))
      await open({ settings: { size: 'G' } }); await take()
      console.log('  notch G: nada cortado:', ok((await card())?.fits)); await shot('print-cartao-10-grande', 160)
      await resetView()
    },

    async 'print-cartao-dock'() {
      console.log('== print-cartao-dock')
      await open({ settings: { layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: 'bottom' } }, placement: DOCK_PLACEMENT })
      await host({ type: 'dock', apps: baseApps(), foreground: null })
      for (const a of ['claude', 'vscode', 'calc', 'explorer']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
      await sleep(800)
      await take()
      console.log('  cartão em cima do dock:', ok((await card())?.fits))
      await shot('print-cartao-11-dock', 190, true)
      await resetView()
    },

    async 'print-cartao-dois'() {
      console.log('== print-cartao-dois')
      await open({ settings: { layout: 'both' }, caps: { dockWindow: true } })
      await host({ type: 'dock', apps: baseApps(), foreground: null })
      await host({ type: 'dockWindow', state: 'ready' }); await sleep(1200)
      const dp = await dockPage()
      await take()
      const inDock = dp ? await dp.evaluate(`Boolean(document.querySelector('[data-screenshot]'))`) : null
      console.log('  "Os dois": aparece no notch:', ok((await card()) !== null), '| e não no dock:', ok(inDock === false))
      await shot('print-cartao-12-os-dois')
      await resetView()
    },

    async 'print-cartao-ajustes'() {
      console.log('== print-cartao-ajustes')
      for (const screenshots of [true, false]) {
        await open({ caps: { screenshots, volumeStep: true } })
        await openAjustes(); await sleep(500)
        const row = await evaluate(`(() => { const e = document.querySelector('[data-setting="general.screenshots"]'); const c = document.querySelector('[data-setting="general.meetings"]').closest('section'); return { has: Boolean(e), fits: c.scrollHeight <= c.clientHeight + 1, h: [c.scrollHeight, c.clientHeight] } })()`)
        console.log(`  capacidade ${screenshots}: linha "Print vira cartão"`, ok(row.has === screenshots), '| Geral sem rolar:', ok(row.fits), row.h.join('/'))
        await shot(`print-cartao-13-ajustes-${screenshots ? 'com' : 'sem'}`, 400)
      }
      await resetView()
    },
  }
}
