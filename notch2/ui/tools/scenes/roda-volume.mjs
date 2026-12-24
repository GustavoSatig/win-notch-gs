// Cenas do preview: Mão rápida › Roda do mouse no volume (parte 1 de 5). PREVIEW_SLOT=190.
// O preview não tem host nem roda de verdade: a cena dispara WheelEvent no elemento que está sob o mouse (a roda do CDP pode não dar wheelDeltaY múltiplo de 120), confere o
// `volumeStep` que a interface manda e responde o keyOsd com source 'wheel', como o host faria.
// Faixa larga e estreita, cabeçalho e corpo do painel, giro cedo demais, touchpad, Modo fino, Modo Jogo, "Os dois", ajuste desligado e a linha dos Ajustes.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=190 node tools/preview.mjs <pasta-saida> roda-volume
export default function scenes(ctx) {
  const { VW, VH, evaluate, host, mouse, shot, sleep, load, openAjustes, SETTINGS, SESSIONS, MEDIA } = ctx

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const IDLE = [SESSIONS[1]]
  const PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const NARROW = { mascot: true, time: false, seconds: false, media: false, limit: false, system: false, queue: false, fps: false, usage: false, agents: false, battery: false }
  const X = VW / 2
  const base = (over = {}) => ({ ...SETTINGS, openPanel: 'click', wheelVolume: true, ...over })
  const caps = (over = {}) => host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { volumeStep: true, keyOsd: true, ...over } })
  const steps = () => evaluate(`window.__sent.filter((m) => m.type === 'volumeStep').map((m) => m.steps)`)
  const volumes = () => evaluate(`window.__sent.filter((m) => m.type === 'volume').length`)
  const clear = () => evaluate('window.__sent.length = 0')
  const box = () => evaluate(`(() => { const r = document.querySelector('.notch').getBoundingClientRect(); return { x: r.x, y: r.y, w: Math.round(r.width), h: Math.round(r.height) } })()`)
  const osd = (value) => host({ type: 'keyOsd', kind: 'volume', value, muted: false, source: 'wheel' })
  const bar = () => evaluate(`!!document.querySelector('[data-key-osd]')`)
  // up > 0 = roda para cima; `wheelDeltaY` à parte para imitar o touchpad
  const wheel = (x, y, up, extra = {}) =>
    evaluate(`(() => { const e = document.elementFromPoint(${x}, ${y}); if (!e) return false; e.dispatchEvent(new WheelEvent('wheel', { deltaY: ${-100 * up}, wheelDeltaY: ${120 * up}, clientX: ${x}, clientY: ${y}, bubbles: true, cancelable: true, ...${JSON.stringify(extra)} })); return true })()`)
  const away = async () => { await mouse('mouseMoved', 5, VH - 5); await sleep(700) }
  const arrive = async (y = 12) => { await mouse('mouseMoved', X, y); await sleep(320) }

  async function boot(settings, opts = {}) {
    await load({ settings, placement: PLACEMENT, sessions: IDLE, ...opts })
    await caps(opts.caps); await sleep(400)
    await away(); await clear()
  }

  // Giros na faixa: uma mensagem com a soma, a barra no lugar e o mouse ainda em cima dela
  async function strip(name, closed, media) {
    await boot(base({ closed }))
    if (media) { await host({ type: 'media', sessions: MEDIA }); await sleep(500) }
    const before = await box()
    await arrive()
    for (let i = 0; i < 3; i++) await wheel(X, 12, 1)
    await sleep(150)
    const sent = await steps()
    console.log(`  ${name}: 3 giros = uma soma de 3:`, ok(sent.reduce((a, b) => a + b, 0) === 3), JSON.stringify(sent), '| nenhum volume solto:', ok((await volumes()) === 0))
    await osd(46); await sleep(600)
    const after = await box()
    console.log(`  ${name}: barra com ${after.w} px (faixa ${before.w}):`, ok(after.w >= Math.max(300, before.w) - 1))
    await shot(`roda-volume-${name}`, 100)
    await clear(); await wheel(X, 20, -1); await sleep(150)
    console.log(`  ${name}: a barra também responde:`, ok((await steps()).join() === '-1'))
    await sleep(1900)
    console.log(`  ${name}: a barra some:`, ok(!(await bar())))
  }

  async function silent(name, x, y, times = 3) {
    await clear()
    for (let i = 0; i < times; i++) { await wheel(x, y, 1); await sleep(60) }
    await sleep(120)
    console.log(`  ${name}: nada enviado:`, ok((await steps()).length === 0))
  }

  return {
    async 'roda-volume'() {
      console.log('== Faixa fechada')
      await strip('faixa-larga', SETTINGS.closed, true)
      await strip('faixa-estreita', NARROW, false)

      console.log('== Giro cedo demais, touchpad e teclas')
      await boot(base())
      await mouse('mouseMoved', X, 12)
      for (let i = 0; i < 6; i++) { await wheel(X, 12, 1); await sleep(60) }
      await sleep(120)
      console.log('  gesto que já vinha: nada enviado:', ok((await steps()).length === 0))
      await sleep(300); await wheel(X, 12, 1); await sleep(150)
      console.log('  depois da pausa vale:', ok((await steps()).join() === '1'))
      await clear()
      await wheel(X, 12, 1, { wheelDeltaY: 37 }); await wheel(X, 12, 1, { ctrlKey: true }); await wheel(X, 12, 1, { shiftKey: true }); await wheel(X, 12, 1, { buttons: 1 }); await sleep(150)
      console.log('  touchpad, Ctrl, Shift e botão apertado: nada enviado:', ok((await steps()).length === 0))

      console.log('== Painel aberto ("Passar")')
      await boot(base({ openPanel: 'hover' }))
      await arrive(); await sleep(700)
      const p = await box()
      await wheel(X, p.y + 20, 1); await sleep(150)
      console.log('  no cabeçalho vale:', ok((await steps()).join() === '1'))
      await osd(42); await sleep(300); await shot('roda-volume-painel')
      await silent('no corpo do painel', X, p.y + 120)

      console.log('== Modo fino')
      await boot(base({ thin: true, openPanel: 'hover' }))
      await mouse('mouseMoved', X, 2); await sleep(280)
      await silent('na linha', X, 2, 1)
      await sleep(900); await clear(); await wheel(X, 20, 1); await sleep(150)
      console.log('  com o painel aberto o cabeçalho responde:', ok((await steps()).join() === '1'))

      console.log('== Modo Jogo')
      await boot(base()); await host({ type: 'game', on: true }); await sleep(500)
      await arrive(); await silent('na faixa', X, 12)
      await host({ type: 'game', on: false })

      console.log('== "Os dois"')
      await boot(base({ layout: 'both' }), { caps: { dockWindow: true, dock: true } })
      await host({ type: 'dockWindow', state: 'ready' }); await sleep(900)
      await arrive(); await clear(); await wheel(X, 12, 1); await sleep(150)
      console.log('  a faixa responde:', ok((await steps()).join() === '1'))
      await host({ type: 'dockWindow', state: 'off' }); await sleep(300)

      console.log('== Ajuste desligado e host sem a capacidade')
      await boot(base({ wheelVolume: false })); await arrive(); await silent('desligado', X, 12)
      await boot(base(), { caps: { volumeStep: false } }); await arrive(); await silent('sem a capacidade', X, 12)
    },
    async 'roda-volume-ajustes'() {
      for (const volumeStep of [true, false]) {
        await boot(base(), { caps: { volumeStep } })
        await openAjustes(); await sleep(500)
        const row = await evaluate(`(() => { const e = document.querySelector('[data-setting="general.wheelVolume"]'); if (!e) return null; const c = e.closest('section'); return { text: e.textContent, fits: c.scrollHeight <= c.clientHeight + 1 } })()`)
        console.log(`== Ajustes › Geral, volumeStep ${volumeStep}: linha`, ok(Boolean(row) === volumeStep), row ? 'cabe: ' + ok(row.fits) : '')
        await shot(`roda-volume-ajustes-${volumeStep ? 'com' : 'sem'}`)
      }
    },
  }
}
