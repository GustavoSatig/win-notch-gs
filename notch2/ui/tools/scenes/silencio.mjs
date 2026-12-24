// Cena do preview: Avisos e tempo › Silêncio por 1 hora (parte 1 de 4). PREVIEW_SLOT=187.
// Liga o silêncio pelo menu rápido (botão direito, item só ícone) e confere: o chip na pílula (com prazo e, depois de "Até eu desligar", só o ícone) e no dock;
// o pedido do Claude inteiro e sem nenhum `sound` mandado ao host; "terminou" sem cartão, sem som e no sino; o cartão ao sair do silêncio com 1 e com 4 avisos;
// o texto do pedido que continua inteiro no silêncio manual e continua escondido em chamada (o maior risco da fase); o menu rápido em P, M e G.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=187 node tools/preview.mjs <pasta-saida> silencio-notch,silencio-dock,silencio-menu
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
  const MIC = [{ name: 'Discord', icon: null }]

  const permission = (id) => ({ id, sessao: 's1', projeto: 'note-setup', ferramenta: 'Bash', titulo: 'Rodando comando: ' + COMMAND, alvo: COMMAND, tipo: 'bash', criado: iso(1000) })
  const working = (id) => ({ ...SESSIONS[0], id, estado: 'trabalhando', projeto: 'note-setup', titulo: 'Notch 2.0 ' + id })
  const finished = (id) => ({ ...SESSIONS[1], id, projeto: 'note-setup', titulo: 'Notch 2.0 ' + id, resumo: 'Terminei o deploy do cliente', atualizado: iso(500), fim: iso(500) })

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5, mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name, bottom, h, view = VIEW) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: bottom ? view.h - h : 0, width: view.w, height: h, scale: 1.5 } })).data, 'base64'))
  const clearSent = () => evaluate('window.__sent.length = 0')
  const sounds = async () => (await evaluate('window.__sent')).filter((m) => m.type === 'sound').map((m) => m.kind)
  const text = () => evaluate('document.body.innerText')
  const discreet = () => evaluate(`[...document.querySelectorAll('[data-discreet]')].map((e) => e.dataset.discreet)`)
  const claude = (sessions, requests) => host({ type: 'claude', sessions, requests, limit: null })
  const privacy = (mic, cam) => host({ type: 'privacy', mic, cam })
  const away = (bottom) => mouse('mouseMoved', 5, bottom ? 5 : VIEW.h - 5)
  const center = (selector) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const btn = (label) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => (e.textContent.trim().startsWith(${JSON.stringify(label)}) || e.getAttribute('aria-label') === ${JSON.stringify(label)}) && e.getBoundingClientRect().width); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const clickBtn = async (label, wait = 500) => {
    const c = await btn(label)
    if (c) await click(c[0], c[1])
    else console.log('  botão não achado:', label)
    await sleep(wait)
    return Boolean(c)
  }
  const chip = () => evaluate(`(() => { const e = document.querySelector('[data-silence-chip]'); return e ? { text: e.textContent.trim(), title: e.title } : null })()`)

  // O estado do silêncio e do sino mora no localStorage: limpa na página anterior, antes de navegar, para o notch novo começar do zero
  const PORT = 4317 + Number(process.env.PREVIEW_SLOT || 0) * 10
  const clean = async () => {
    await call('Page.navigate', { url: `http://127.0.0.1:${PORT}/` }) // o perfil do Edge sobrevive entre rodadas: abre a origem para poder limpar o localStorage dela
    await sleep(700)
    await evaluate(`localStorage.removeItem('notch.quiet.v1'); localStorage.removeItem('notch.notices'); localStorage.removeItem('notch.notices.seen')`)
  }
  async function loadNotch(settings = SETTINGS) {
    await setView(VIEW)
    await clean()
    await load({ settings: { ...settings, layout: 'notch' }, placement: NOTCH_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: CAPS })
    await sleep(500)
    await away(false); await sleep(300)
  }
  async function loadDock() {
    await setView(VIEW)
    await clean()
    const settings = { ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, dock: { ...DOCK, edge: 'bottom' } }
    await load({ settings, placement: DOCK_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: CAPS })
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', ...STATUS })
    for (const a of ['claude', 'vscode', 'calc', 'explorer']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(800)
    await away(true); await sleep(300)
  }
  // botão direito no notch (topo) ou no dock (base) e clique no item do silêncio
  async function toggleByMenu(bottom) {
    await click(VIEW.w / 2, bottom ? VIEW.h - 26 : 15, 'right'); await sleep(700)
    if (process.env.SILENCIO_DEBUG) console.log('    [menu]', JSON.stringify(await evaluate(`[...document.querySelectorAll('button')].map((e) => e.getAttribute('aria-label')).filter(Boolean)`)))
    const found = await clickBtn(await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => /^(Silêncio por 1 hora|Desligar o silêncio)$/.test(e.getAttribute('aria-label') || '')); return b ? b.getAttribute('aria-label') : '' })()`), 700)
    await away(bottom); await sleep(700)
    return found
  }
  // Abre os Avisos pelo sino do painel (o mouse parado no topo abre o painel); se já estão abertos, não clica de novo (o sino alterna)
  async function openNotices() {
    if ((await text()).includes('Silêncio 1 h') || (await text()).includes('Até eu desligar')) return true
    await mouse('mouseMoved', VIEW.w / 2, 12); await sleep(250)
    await mouse('mouseMoved', VIEW.w / 2, 60); await sleep(800)
    const c = await center('button[title^="Avisos"]')
    if (c) { await click(c[0], c[1]); await sleep(900) }
    return Boolean(c)
  }

  return {
    async 'silencio-notch'() {
      await loadNotch()
      console.log('== silencio-notch')

      // ---- 1 clique no menu rápido = 1 hora; o chip aparece com o prazo ----
      const item = await evaluate(`!!document.querySelector('button[aria-label="Silêncio por 1 hora"]')`)
      console.log('  (menu fechado: sem o item na tela)', ok(!item))
      console.log('  menu rápido: liga o silêncio:', ok(await toggleByMenu(false)))
      let c = await chip()
      console.log('  chip na pílula com o prazo (59 ou 60 min):', ok(c && /^(59|60) min$/.test(c.text)), JSON.stringify(c))
      await shot('silencio-1-chip-com-prazo', false, 100)

      // ---- o chip abre os Avisos; o cabeçalho mostra o prazo e os botões ----
      // clicar no chip abre os Avisos
      const chipAt = await center('[data-silence-chip]')
      if (chipAt) { await click(chipAt[0], chipAt[1]); await sleep(900) }
      const opened = Boolean(chipAt) && (await text()).includes('Até eu desligar')
      let t = await text()
      console.log('  o chip abre os Avisos:', ok(opened), '| cabeçalho com o prazo:', ok(/até \d\d:\d\d · só o notch/.test(t)), '| "Até eu desligar" e "Desligar":', ok(t.includes('Até eu desligar') && t.includes('Desligar')))
      const bell = await evaluate(`document.querySelector('button[title^="Avisos"] svg')?.getAttribute('class') ?? ''`)
      console.log('  sino do painel vira BellOff:', ok(/bell-off/.test(bell)), bell)
      await shot('silencio-2-avisos-ligado', false, 340)
      await clickBtn('Até eu desligar', 600)
      await away(false); await sleep(1200)
      c = await chip()
      console.log('  sem prazo: só o ícone no chip:', ok(c && c.text === '' && /até eu desligar/i.test(c.title)), JSON.stringify(c))
      await shot('silencio-3-chip-sem-prazo', false, 100)

      // ---- pedido inteiro e nenhum som ----
      await clearSent()
      await claude(IDLE, [permission('p1')]); await sleep(900)
      t = await text()
      console.log('  pedido no silêncio manual, com o comando inteiro:', ok(t.includes('npm run build') && (await discreet()).length === 0), '| nenhum sound mandado:', ok((await sounds()).length === 0))
      await shot('silencio-4-pedido-inteiro', false, 120)
      await claude(IDLE, []); await sleep(500)

      // ---- "terminou": sem cartão, sem som, no sino ----
      await clearSent()
      await claude([working('s9')], []); await sleep(400)
      await claude([finished('s9')], []); await sleep(900)
      t = await text()
      console.log('  "terminou" no silêncio: sem cartão', ok(!t.includes('terminou') && !t.includes('Terminei')), '| nenhum sound mandado:', ok((await sounds()).length === 0))
      await shot('silencio-5-terminou-escondido', false, 100)
      await claude(IDLE, []); await sleep(400)

      // ---- desliga pelo menu (sem abrir os Avisos antes: o que o sino já mostrou não conta): cartão com a contagem (1 aviso) ----
      await toggleByMenu(false)
      t = await text()
      console.log('  desligou: chip some:', ok((await chip()) === null), '| cartão ainda não (espera 3 s):', ok(!t.includes('no silêncio')))
      await sleep(3300)
      t = await text()
      console.log('  cartão ao sair com 1 aviso:', ok(/1 aviso no silêncio · Notch 2\.0 s9 terminou/.test(t)), '| botão Ver:', ok(t.includes('Ver')), JSON.stringify(t.slice(0, 90)))
      await shot('silencio-7-cartao-1-aviso', false, 100)
      // [Ver] abre os Avisos: "terminou" está no sino, só com o nome da sessão
      await clickBtn('Ver', 900)
      t = await text()
      console.log('  [Ver] abre os Avisos com "terminou":', ok(/Notch 2\.0 s9 terminou/.test(t)), '| sem o texto do resumo:', ok(!t.includes('Terminei o deploy')))
      await shot('silencio-6-sino-com-terminou', false, 340)
      await away(false); await sleep(1200)

      // ---- de novo, com 4 avisos ----
      await toggleByMenu(false)
      for (const id of ['s10', 's11', 's12', 's13']) {
        await claude([working(id)], []); await sleep(250)
        await claude([finished(id)], []); await sleep(350)
      }
      await claude(IDLE, []); await sleep(300)
      t = await text()
      console.log('  4 "terminou" no silêncio: nenhum cartão:', ok(!t.includes('terminou')))
      await toggleByMenu(false) // clicar de novo desliga
      console.log('  de novo desliga (chip some):', ok((await chip()) === null))
      await sleep(3600)
      t = await text()
      console.log('  cartão ao sair com 4 avisos:', ok(/4 avisos no silêncio · Notch 2\.0 s13 terminou/.test(t)), JSON.stringify(t.slice(0, 90)))
      await shot('silencio-8-cartao-4-avisos', false, 100)
      // [Ver] abre os Avisos
      await clickBtn('Ver', 900)
      t = await text()
      console.log('  [Ver] abre os Avisos:', ok(t.includes('Silêncio 1 h') && /s13 terminou/.test(t)))
      await shot('silencio-9-ver', false, 340)
      await away(false); await sleep(900)

      // ---- sem nada retido, nada de cartão ----
      await toggleByMenu(false)
      await sleep(400)
      await toggleByMenu(false)
      await sleep(3600)
      t = await text()
      console.log('  silêncio sem nenhum aviso retido: sem cartão:', ok(!t.includes('no silêncio')))

      // ---- chamada: o texto do pedido continua escondido, com ou sem silêncio manual ----
      await privacy(MIC, []); await sleep(500)
      await clearSent()
      await claude(IDLE, [permission('p2')]); await sleep(900)
      t = await text()
      console.log('  em chamada: pedido discreto', ok((await discreet()).join() === 'permission'), '| sem o comando:', ok(!t.includes('npm run') && !t.includes('segredo') && !t.includes('Rodando')), '| botões:', ok(t.includes('Permitir') && t.includes('Negar')), '| nenhum sound:', ok((await sounds()).length === 0))
      await shot('silencio-10-chamada-discreta', false, 100)
      await claude(IDLE, []); await sleep(500)
      await toggleByMenu(false) // o pedido cobre o menu rápido: liga o silêncio manual sem pedido na tela
      await claude(IDLE, [permission('p3')]); await sleep(900)
      t = await text()
      console.log('  chamada + silêncio manual: continua discreto', ok((await discreet()).join() === 'permission' && !t.includes('npm run')), '| nenhum sound:', ok((await sounds()).length === 0))
      await claude(IDLE, []); await sleep(700)
      console.log('  (o pedido saiu: o chip volta à pílula)', ok((await chip()) !== null))
      await claude(IDLE, [permission('p4')]); await sleep(700)
      await privacy([], []); await sleep(600)
      t = await text()
      console.log('  saiu da chamada, silêncio manual ainda ligado: o pedido volta inteiro', ok(t.includes('npm run build') && (await discreet()).length === 0), '')
      await shot('silencio-11-pedido-volta-inteiro', false, 120)
      await claude(IDLE, []); await sleep(300)
      await toggleByMenu(false)
      await resetView()
    },

    async 'silencio-dock'() {
      await loadDock()
      console.log('== silencio-dock')
      console.log('  menu rápido do dock: liga o silêncio:', ok(await toggleByMenu(true)))
      const c = await chip()
      console.log('  chip no dock com o prazo:', ok(c && /^(59|60) min$/.test(c.text)), JSON.stringify(c))
      await shot('silencio-12-dock-chip', true, 140)
      await clearSent()
      await claude([working('s9')], []); await sleep(300)
      await claude([finished('s9')], []); await sleep(900)
      const t = await text()
      console.log('  "terminou" no dock em silêncio: sem trecho ao lado do Neko', ok(!t.includes('terminou')), '| sem som:', ok((await sounds()).length === 0))
      await claude(IDLE, []); await sleep(300)
      await toggleByMenu(true)
      console.log('  desliga: chip some:', ok((await chip()) === null))
      await resetView()
    },

    async 'silencio-menu'() {
      console.log('== silencio-menu')
      for (const [size, v] of Object.entries({ P: { w: 1000, h: 440 }, M: { w: 900, h: 420 }, G: { w: 782, h: 365 } })) {
        await call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
        await clean()
        await load({ settings: { ...SETTINGS, layout: 'notch' }, placement: NOTCH_PLACEMENT, sessions: IDLE })
        await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })
        await sleep(500)
        await click(v.w / 2, 15, 'right'); await sleep(700)
        const s = await evaluate(`(() => {
          const card = document.querySelector('[data-part="card"]') || document.querySelector('.notch'); if (!card || !card.querySelector('button[aria-label="Desligar e mais"]')) return null
          const c = card.getBoundingClientRect(); const btns = [...card.querySelectorAll('button')]; const rects = btns.map((b) => b.getBoundingClientRect())
          return { labels: btns.map((b) => b.getAttribute('aria-label')), inside: rects.every((r) => r.left >= c.left - 0.5 && r.right <= c.right + 0.5), left: Math.round(rects[0].left - c.left), right: Math.round(c.right - rects[rects.length - 1].right), clipped: btns.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.getAttribute('aria-label')), width: Math.round(c.width), win: innerWidth }
        })()`)
        const want = ['Modo Jogo', 'Foco 25 min', 'Virar dock', 'Silêncio por 1 hora', 'Modo fino', 'Desligar e mais']
        console.log(' ', size, JSON.stringify(s))
        console.log('    ordem (silêncio antes do Modo fino):', ok(s && JSON.stringify(s.labels) === JSON.stringify(want)))
        console.log('    botões dentro do cartão:', ok(s && s.inside), '| sobra nas pontas (máx. 24 px):', ok(s && s.left <= 24 && s.right <= 24), s && `${s.left} / ${s.right}`, '| rótulos cortados:', ok(s && !s.clipped.length), '| cabe na janela:', ok(s && s.width <= s.win))
        await shot('silencio-menu-' + size, false, 90, v)
        // ligado, o item fica azul e o rótulo vira "Desligar o silêncio"
        const c = await btn('Silêncio por 1 hora')
        if (c) await click(c[0], c[1])
        await sleep(500)
        await click(v.w / 2, 15, 'right'); await sleep(700)
        const on = await evaluate(`(() => { const b = document.querySelector('button[aria-label="Desligar o silêncio"]'); return b ? b.className.includes('sky') : null })()`)
        console.log('    ligado: item "Desligar o silêncio" azul:', ok(on === true))
        const paint = await evaluate(`(() => { const b = document.querySelector('button[aria-label="Desligar o silêncio"]'); if (!b) return null; const c = getComputedStyle(b); return { bg: c.backgroundColor, color: c.color } })()`)
        console.log('    cores do item ligado (fundo e ícone):', JSON.stringify(paint))
        await shot('silencio-menu-' + size + '-ligado', false, 90, v)
        const off = await btn('Desligar o silêncio')
        if (off) await click(off[0], off[1])
        await sleep(400)
      }
      await resetView()
    },
  }
}
