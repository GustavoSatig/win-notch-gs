// Cenas do preview: Mão rápida › Dois dedos trocam a música (parte 2 de 5). PREVIEW_SLOT=195.
// O preview não tem touchpad: a cena manda eventos de roda lateral pelo CDP (Input.dispatchMouseEvent type mouseWheel com deltaX) e confere o que a interface
// manda ao host (`media` com action next ou prev). Cartão da Agora e tela Música: um gesto longo troca uma vez, inércia não troca de novo, dois gestos trocam duas,
// diagonal, Shift e botão apertado (gesto sobre a onda, arrastando a onda) não trocam, sem próxima/anterior não manda nada.
// O celular não tem cena aqui (a PWA precisa da ponte real): o hook devolve undefined com useRemote() e o teste dois-dedos.test.mjs confere o código.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=195 node tools/preview.mjs <pasta-saida> dois-dedos
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, sleep, load, hoverOpen, SETTINGS, SESSIONS, MEDIA, pngIcon } = ctx

  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const actions = () => evaluate(`window.__sent.filter((m) => m.type === 'media').map((m) => m.action)`)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const track = (id, over = {}) => ({ ...MEDIA[0], id, positionAt: Date.now(), cover: null, icon: 'media:app', title: 'Faixa de teste ' + id, artist: 'Artista ' + id, duration: 200, position: 40, canSeek: true, playing: true, ...over })
  const MODULES = { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, chat: true }
  const CLOSED = { ...SETTINGS.closed, media: true }
  const rectOf = (sel) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })()`)
  const CARD = '[data-pane="now"] .art-pause'
  const cardBox = () => evaluate(`(() => { const a = document.querySelector(${JSON.stringify(CARD)}); const s = a && a.closest('section'); if (!s) return null; const r = s.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })()`)
  const WAVE = '[data-pane="now"] [role="slider"]'
  const VIEW = '[data-part="media-view"] section'
  const MODIFIER = { shift: 8 }

  async function boot(v, sessions) {
    await setView(v)
    await load({ settings: { ...SETTINGS, closed: CLOSED, modules: MODULES }, sessions: SESSIONS })
    await host({ type: 'image', key: 'media:app', data: pngIcon('claude') })
    await host({ type: 'media', sessions }); await sleep(300)
    await hoverOpen(); await sleep(500)
  }
  // Um evento de roda, como o touchpad manda: a cada 8 ms, em pixels
  const wheel = (x, y, deltaX, deltaY = 0, extra = {}) => call('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX, deltaY, ...extra })
  const gesture = async (at, steps, dx, dy = 0, extra = {}) => {
    for (let i = 0; i < steps; i++) { await wheel(at[0], at[1], dx, dy, extra); await sleep(8) }
  }
  // Ponto do cartão sem botão nem onda (a capa fica à esquerda; o título, em cima)
  const spot = (box) => [box.x + box.w * 0.62, box.y + box.h * 0.25]

  async function run(where, boxOf, spotOf) {
    const at = async () => spotOf(await boxOf())
    // um gesto longo (400 px) = uma troca só
    await clearSent()
    await gesture(await at(), 40, 10); await sleep(300)
    const a = await actions()
    console.log(`  ${where}: gesto longo para a esquerda troca uma vez (next):`, ok(a.length === 1 && a[0] === 'next'), JSON.stringify(a))
    // inércia de ~1 s depois do gesto: nenhuma troca nova
    await clearSent()
    await gesture(await at(), 10, 12)
    for (let i = 0; i < 125; i++) { await wheel((await at())[0], (await at())[1], Math.max(1, 12 - i * 0.1)); await sleep(8) }
    await sleep(300)
    const b = await actions()
    console.log(`  ${where}: gesto + inércia de 1 s trocam uma vez:`, ok(b.length === 1 && b[0] === 'next'), JSON.stringify(b))
    // dois gestos separados: next e prev
    await clearSent()
    await gesture(await at(), 10, 10); await sleep(400); await gesture(await at(), 10, -10); await sleep(300)
    const c = await actions()
    console.log(`  ${where}: dois gestos separados (esquerda e direita):`, ok(c.length === 2 && c[0] === 'next' && c[1] === 'prev'), JSON.stringify(c))
    // diagonal e rolagem vertical
    await clearSent()
    await gesture(await at(), 30, 5, 5); await sleep(400); await gesture(await at(), 30, 2, 30); await sleep(300)
    console.log(`  ${where}: diagonal e rolagem vertical não trocam:`, ok((await actions()).length === 0))
    // Shift+roda
    await clearSent()
    await gesture(await at(), 20, 40, 0, { modifiers: MODIFIER.shift }); await sleep(300)
    console.log(`  ${where}: Shift+roda não troca:`, ok((await actions()).length === 0))
    // botão apertado (arrastando o notch ou a onda)
    await clearSent()
    await gesture(await at(), 20, 40, 0, { buttons: 1 }); await sleep(300)
    console.log(`  ${where}: com botão do mouse apertado não troca:`, ok((await actions()).length === 0))
  }

  return {
    async 'dois-dedos'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Dois dedos, tamanho ${size}`)

          // Cartão da Agora
          await boot(v, [track('a')])
          if (!(await cardBox())) { console.log('  cartão não existe ERRADO'); continue }
          await run(`${size} cartão`, cardBox, spot)
          await shotFull(`dois-dedos-cartao-${size.toLowerCase()}`, v)

          // Sobre a capa e sobre os botões também vale (é o cartão inteiro)
          await clearSent()
          const box = await cardBox()
          await gesture([box.x + 40, box.y + 40], 20, 10); await sleep(300)
          console.log(`  ${size} cartão: sobre a capa também troca:`, ok((await actions()).join() === 'next'))
          await clearSent(); await sleep(300)
          await gesture([box.x + box.w - 30, box.y + box.h / 2], 20, -10); await sleep(300)
          console.log(`  ${size} cartão: sobre os botões (para a direita = prev):`, ok((await actions()).join() === 'prev'))

          // Sobre a onda, sem botão: troca; arrastando a onda: não troca e o seek sai uma vez só, ao soltar
          const wave = await rectOf(WAVE)
          if (wave) {
            const y = wave.y + wave.h / 2
            await sleep(300); await clearSent()
            await gesture([wave.x + wave.w / 2, y], 20, 10); await sleep(300)
            console.log(`  ${size} sobre a onda (sem botão): troca:`, ok((await actions()).join() === 'next'))
            await sleep(300); await clearSent()
            await mouse('mouseMoved', wave.x + wave.w * 0.2, y)
            await mouse('mousePressed', wave.x + wave.w * 0.2, y, 'left', 1)
            await mouse('mouseMoved', wave.x + wave.w * 0.5, y)
            await gesture([wave.x + wave.w * 0.5, y], 20, 40, 0, { buttons: 1 }); await sleep(200)
            console.log(`  ${size} arrastando a onda: nada trocou:`, ok((await actions()).length === 0))
            await shotFull(`dois-dedos-arrastando-${size.toLowerCase()}`, v)
            await mouse('mouseReleased', wave.x + wave.w * 0.5, y, 'left', 1); await sleep(300)
            const after = await evaluate(`window.__sent.filter((m) => m.type === 'media').map((m) => m.action)`)
            console.log(`  ${size} ao soltar: um seek só, sem next nem prev:`, ok(after.length === 1 && after[0] === 'seek'), JSON.stringify(after))
          } else console.log(`  ${size} onda não existe ERRADO`)

          // Sem próxima nem anterior: nada vai ao host
          await boot(v, [track('a', { canNext: false, canPrev: false })])
          await clearSent()
          await gesture(spot(await cardBox()), 20, 10); await sleep(400); await gesture(spot(await cardBox()), 20, -10); await sleep(300)
          console.log(`  ${size} sem próxima nem anterior: nada enviado:`, ok((await actions()).length === 0))
          await boot(v, [track('a', { canNext: false })])
          await clearSent()
          await gesture(spot(await cardBox()), 20, 10); await sleep(400); await gesture(spot(await cardBox()), 20, -10); await sleep(300)
          console.log(`  ${size} sem próxima (com anterior): só o prev vai:`, ok((await actions()).join() === 'prev'))

          // Dicas dos botões
          await boot(v, [track('a')])
          const tips = await evaluate(`[...document.querySelectorAll('[data-pane="now"] button.media-btn')].map((b) => b.title)`)
          console.log(`  ${size} dicas: ${JSON.stringify(tips)}`, ok(tips[0] === 'Anterior (dois dedos para a direita)' && tips[2] === 'Próxima (dois dedos para a esquerda)'))

          // Tela Música
          await boot(v, [track('a')])
          await evaluate(`document.querySelector('[data-pane="now"] button[aria-label="Abrir a Música"]').click()`); await sleep(500)
          if (await rectOf(VIEW)) {
            const viewBox = () => rectOf(VIEW)
            const viewSpot = (b) => [b.x + b.w * 0.45, b.y + b.h * 0.12]
            await run(`${size} tela Música`, viewBox, viewSpot)
            await shotFull(`dois-dedos-tela-${size.toLowerCase()}`, v)
          } else console.log(`  ${size} tela Música não abriu ERRADO`)
        }
      } finally {
        await resetView()
      }
    },
  }
}
