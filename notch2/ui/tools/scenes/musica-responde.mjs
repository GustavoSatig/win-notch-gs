// Cenas do preview: Visual › Música que responde (parte 5 de 6). PREVIEW_SLOT=174. Escritas e NÃO rodadas (a orquestradora roda na junção).
// O preview não tem host: a cena manda o que o host mandaria (media com canSeek, mediaPeak) e confere o que a interface faz e manda de volta (media seek, peakWatch).
// Arrastando: o balão com o tempo segue o ponteiro, nada vai ao host até soltar, e ao soltar sai UM `media` com action 'seek' e a posição certa; clicar na onda não abre o app (mediaFocus).
// Sem canSeek: a onda é só desenho (sem role slider). Setas do teclado: ±5 s, um envio por tecla.
// Medidor: peakWatch on com painel aberto + tocando + nível fluido; barras em nível 0, 40 e 100 (scaleY); pausar, nível de economia e celular não pedem nada; fechar o painel manda peakWatch off.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=174 node tools/preview.mjs <pasta-saida> musica-responde-seek,musica-responde-sem-seek,musica-responde-barras,musica-responde-pedidos
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, sleep, load, hoverOpen, SETTINGS, SESSIONS, MEDIA, pngIcon } = ctx

  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const track = (id, over = {}) => ({ ...MEDIA[0], id, positionAt: Date.now(), cover: null, icon: 'media:app', title: 'Faixa de teste ' + id, artist: 'Artista ' + id, duration: 200, position: 40, canSeek: true, playing: true, ...over })
  const MODULES = { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, chat: true }
  const CLOSED = { ...SETTINGS.closed, media: true }
  const motion = (level) => ({ look: { motion: level, tabs: 'icons', accent: 'white', glass: 'off' } })
  const rectOf = (sel) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })()`)
  const WAVE = '[data-pane="now"] [role="slider"]'
  const MEDIA_VIEW_WAVE = '[data-part="media-view"] [role="slider"]'

  async function boot(v, sessions, extra = {}) {
    await setView(v)
    await load({ settings: { ...SETTINGS, closed: CLOSED, modules: MODULES, ...motion('fluid'), ...extra }, sessions: SESSIONS })
    await host({ type: 'image', key: 'media:app', data: pngIcon('claude') })
    await host({ type: 'media', sessions }); await sleep(300)
    await hoverOpen(); await sleep(500)
  }
  const peak = (level) => host({ type: 'mediaPeak', level })
  const barScales = () => evaluate(`Array.from(document.querySelectorAll('[data-part="live-bars"] .live-bar')).map((b) => Number((b.style.transform.match(/scaleY\\(([\\d.]+)\\)/) || [0, 0])[1]))`)

  return {
    // Arrastar a onda: balão, um só envio ao soltar, clique que não abre o app, setas
    async 'musica-responde-seek'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Música que responde: arrastar, tamanho ${size}`)
          await boot(v, [track('a')])
          const wave = await rectOf(WAVE)
          if (!wave) { console.log('  onda (slider) não existe ERRADO'); continue }
          console.log('  onda é slider com data-no-drag:', ok(await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(WAVE)}); return e.hasAttribute('data-no-drag') && e.getAttribute('aria-valuemax') === '200' })()`)))
          await clearSent()
          // arrasta até 75 %: o balão aparece com o tempo (2:30) e NADA foi enviado ainda
          const y = wave.y + wave.h / 2
          await mouse('mouseMoved', wave.x + wave.w * 0.2, y)
          await mouse('mousePressed', wave.x + wave.w * 0.2, y, 'left', 1)
          await mouse('mouseMoved', wave.x + wave.w * 0.5, y); await mouse('mouseMoved', wave.x + wave.w * 0.75, y); await sleep(200)
          const balloon = await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(WAVE)} + ' span'); return e ? e.textContent : null })()`)
          console.log(`  ${size} balão ao arrastar: ${balloon}`, ok(balloon === '2:30' || balloon === '2:29'), '| nada enviado antes de soltar', ok((await sent('media')).length === 0))
          await shotFull(`musica-responde-arrastando-${size.toLowerCase()}`, v)
          await mouse('mouseReleased', wave.x + wave.w * 0.75, y, 'left', 1); await sleep(300)
          const seeks = (await sent('media')).filter((m) => m.action === 'seek')
          console.log(`  ${size} ao soltar: um só seek`, ok(seeks.length === 1), seeks[0] ? `posição ${seeks[0].position.toFixed(1)} s (esperado ~150)` : '', ok(seeks[0] && Math.abs(seeks[0].position - 150) < 3), '| o app não abriu', ok((await sent('mediaFocus')).length === 0))
          // fica no ponto solto até o host confirmar (sem pular para trás)
          const held = await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(WAVE)}); const c = e.querySelector('[style*="clip-path"]'); return c ? c.style.clipPath : null })()`)
          console.log(`  ${size} barra segura no ponto solto: ${held}`)
          // teclado: seta direita = +5 s, esquerda = -5 s (a partir do ponto pedido, não do que o host ainda mostra), cada uma manda um seek
          await clearSent()
          await evaluate(`document.querySelector(${JSON.stringify(WAVE)}).focus()`)
          await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 }); await sleep(250)
          await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 }); await sleep(250)
          const keys = (await sent('media')).filter((m) => m.action === 'seek').map((m) => m.position)
          console.log(`  ${size} setas: ${JSON.stringify(keys.map((p) => Math.round(p)))}`, ok(keys.length === 2 && Math.abs(keys[0] - keys[1] - 5) < 1.5))
          await shotFull(`musica-responde-onda-${size.toLowerCase()}`, v)
          // clique simples na onda: pula (um seek) e não abre o app
          await clearSent()
          await click(wave.x + wave.w * 0.4, y); await sleep(300)
          console.log(`  ${size} clique na onda: um seek`, ok((await sent('media')).filter((m) => m.action === 'seek').length === 1), '| não abriu o app', ok((await sent('mediaFocus')).length === 0))
          // tela Música: mesma onda, mais alta (20 px)
          await click(...Object.values(await evaluate(`(() => { const b = document.querySelector('button[title="Abrir a Música"]'); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`))); await sleep(500)
          const big = await rectOf(MEDIA_VIEW_WAVE)
          console.log(`  ${size} tela Música: onda arrastável`, ok(Boolean(big)), big ? `${Math.round(big.w)}x${Math.round(big.h)}` : '')
          await shotFull(`musica-responde-tela-${size.toLowerCase()}`, v)
        }
      } finally { await resetView() }
    },

    // Sem canSeek, no celular e na prévia dos Ajustes: só desenho
    async 'musica-responde-sem-seek'() {
      try {
        const v = VIEWS.M
        console.log('== Música que responde: sem canSeek')
        await boot(v, [track('a', { canSeek: false })])
        console.log('  sem canSeek: sem slider', ok(!(await rectOf(WAVE))), '| barra de progresso desenhada', ok(Boolean(await rectOf('[data-pane="now"] [role="presentation"]'))))
        await shotFull('musica-responde-sem-seek', v)
        await boot(v, [track('a', { canSeek: undefined })])
        console.log('  host antigo (campo ausente): sem slider', ok(!(await rectOf(WAVE))))
        await boot(v, [track('a', { duration: 0, position: 0 })])
        console.log('  ao vivo (sem duração): sem slider e sem erro', ok(!(await rectOf(WAVE))))
        // prévia dos Ajustes › Estilo: a onda parada não é controle e não liga o medidor
        await clearSent()
        const ajustes = await evaluate(`(() => { const b = Array.from(document.querySelectorAll('button')).find((x) => /Ajustes/.test(x.title || x.getAttribute('aria-label') || '')); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
        if (ajustes) {
          await click(ajustes.x, ajustes.y); await sleep(400)
          console.log('  Ajustes aberto: nenhum peakWatch on enviado', ok(!(await sent('peakWatch')).some((m) => m.on)), '| sem slider na prévia', ok(!(await evaluate(`document.querySelector('[class*="grid-cols-[120px"] [role="slider"]') !== null`))))
        } else console.log('  não achei o botão de Ajustes (conferir à mão a prévia do Estilo)')
      } finally { await resetView() }
    },

    // Barras que respondem: níveis 0, 40 e 100
    async 'musica-responde-barras'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Música que responde: barras, tamanho ${size}`)
          await boot(v, [track('a'), track('b', { playing: false })])
          await peak(30); await sleep(250) // as barras só existem depois do primeiro nível
          console.log(`  ${size} barras na Agora (tocando, fluido)`, ok(Boolean(await rectOf('[data-pane="now"] [data-part="live-bars"]'))))
          const levels = {}
          for (const level of [0, 40, 100]) {
            await peak(level); await sleep(250)
            levels[level] = await barScales()
            console.log(`  ${size} nível ${level}: escalas ${JSON.stringify(levels[level])}`)
            await shotFull(`musica-responde-barras-${size.toLowerCase()}-nivel-${level}`, v)
          }
          console.log(`  ${size} sobem com o nível`, ok(levels[0].every((s) => s === 0.15) && levels[40].every((s, i) => s >= levels[0][i] && s <= levels[100][i]) && Math.max(...levels[100]) > Math.max(...levels[40])), '| entre 0,15 e 1', ok(levels[100].every((s) => s >= 0.15 && s <= 1)))
          await peak(null); await sleep(250)
          console.log(`  ${size} sem medidor (null): barras somem`, ok(!(await rectOf('[data-part="live-bars"]'))))
          // tela Música: as barras ficam ao lado dos botões
          await peak(70)
          await click(...Object.values(await evaluate(`(() => { const b = document.querySelector('button[title="Abrir a Música"]'); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`))); await sleep(500)
          await peak(71); await sleep(250) // a tela nova pede de novo e o host manda o nível atual
          console.log(`  ${size} tela Música: barras`, ok(Boolean(await rectOf('[data-part="media-view"] [data-part="live-bars"]'))))
          await shotFull(`musica-responde-barras-tela-${size.toLowerCase()}`, v)
          // animação: nenhuma `infinite`; a transição das barras é só de transform
          const anims = await evaluate(`document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && a.effect.target.closest('[data-part="live-bars"]')).map((a) => a.transitionProperty || a.animationName)`)
          console.log(`  ${size} animações nas barras: ${JSON.stringify(anims)}`, ok(anims.every((p) => p === 'transform')))
        }
      } finally { await resetView() }
    },

    // Quando a interface pede (ou não) o medidor ao host
    async 'musica-responde-pedidos'() {
      try {
        const v = VIEWS.M
        const asked = async () => (await sent('peakWatch')).map((m) => `${m.on ? 'on' : 'off'}${m.surface ? ':' + m.surface : ''}`)
        console.log('== Música que responde: pedidos peakWatch')
        await setView(v)
        await load({ settings: { ...SETTINGS, closed: CLOSED, modules: MODULES, ...motion('fluid') }, sessions: SESSIONS })
        await host({ type: 'media', sessions: [track('a')] }); await sleep(300)
        console.log('  painel fechado: nenhum pedido', ok((await asked()).length === 0))
        await hoverOpen(); await sleep(500)
        console.log('  painel aberto na Agora e tocando: on', ok((await asked()).join() === 'on'), JSON.stringify(await asked()))
        await host({ type: 'media', sessions: [track('a', { playing: false })] }); await sleep(300)
        console.log('  pausou: off', ok((await asked()).join() === 'on,off'), JSON.stringify(await asked()))
        await host({ type: 'media', sessions: [track('a')] }); await sleep(300)
        console.log('  voltou a tocar: on de novo', ok((await asked()).join() === 'on,off,on'), JSON.stringify(await asked()))
        // wake: o host não religa sozinho, a interface pede de novo
        await host({ type: 'wake', id: 1 }); await sleep(300)
        console.log('  wake: pede de novo', ok((await asked()).join() === 'on,off,on,on'), JSON.stringify(await asked()))
        // sair da Agora (outra aba): off
        await clearSent()
        await evaluate(`(() => { const t = Array.from(document.querySelectorAll('button[role="tab"], nav button')).find((b) => /Trabalho|Controle|Agenda|Apps/.test(b.title || b.textContent || b.getAttribute('aria-label') || '')); if (t) t.click() })()`); await sleep(500)
        console.log('  trocou de aba: off', ok((await asked()).includes('off')), JSON.stringify(await asked()))
        // nível economia e Modo Jogo: não pede
        await clearSent()
        await load({ settings: { ...SETTINGS, closed: CLOSED, modules: MODULES, ...motion('economy') }, sessions: SESSIONS })
        await host({ type: 'media', sessions: [track('a')] }); await sleep(300); await hoverOpen(); await sleep(500)
        console.log('  nível de economia: nenhum on', ok(!(await asked()).some((a) => a.startsWith('on'))), JSON.stringify(await asked()))
        await clearSent()
        await load({ settings: { ...SETTINGS, closed: CLOSED, modules: MODULES, ...motion('fluid') }, sessions: SESSIONS })
        await host({ type: 'game', on: true }); await host({ type: 'media', sessions: [track('a')] }); await sleep(300); await hoverOpen(); await sleep(500)
        console.log('  Modo Jogo (economia à força): nenhum on', ok(!(await asked()).some((a) => a.startsWith('on'))), JSON.stringify(await asked()))
      } finally { await resetView() }
    },
  }
}
