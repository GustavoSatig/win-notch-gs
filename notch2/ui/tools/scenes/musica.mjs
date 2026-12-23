// Cenas do preview: Visual › Música nova (parte 2 de 6): o cartão da Agora (capa 84, selo, onda), a tela Música (capa 200), o fechado com capa e barrinhas.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365. Uso: PREVIEW_SLOT=171 node tools/preview.mjs <pasta> musica
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, sleep, load, hoverOpen, SETTINGS, SESSIONS, MEDIA, pngIcon } = ctx

  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const press = async (sel) => {
    const at = await center(sel)
    if (!at) { console.log('  não achei:', sel); return false }
    await click(at[0], at[1]); await sleep(500)
    return true
  }
  const esc = async () => {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await sleep(500)
  }
  // Capa de teste: degradê colorido (data URL) desenhado numa página em branco, sem arquivo nenhum
  const art = (hue) => evaluate(`(() => { const c = document.createElement('canvas'); c.width = c.height = 200; const g = c.getContext('2d'); const l = g.createLinearGradient(0, 0, 200, 200); l.addColorStop(0, 'hsl(${hue} 80% 55%)'); l.addColorStop(1, 'hsl(${hue + 60} 70% 25%)'); g.fillStyle = l; g.fillRect(0, 0, 200, 200); g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(70, 70, 60, 60); return c.toDataURL('image/png') })()`)
  const track = (id, over = {}) => ({ ...MEDIA[0], id, positionAt: Date.now(), cover: 'cover:' + id, icon: 'media:app', title: 'Faixa de teste ' + id, artist: 'Artista ' + id, ...over })
  const MODULES = { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, chat: true }
  const CLOSED = { ...SETTINGS.closed, media: true }

  async function boot(v, sessions, extra = {}) {
    await setView(v)
    await load({ settings: { ...SETTINGS, closed: CLOSED, modules: MODULES, ...extra }, sessions: SESSIONS })
    await host({ type: 'image', key: 'media:app', data: pngIcon('claude') })
    await host({ type: 'image', key: 'cover:a', data: await art(200) })
    await host({ type: 'image', key: 'cover:b', data: await art(320) })
    await host({ type: 'media', sessions }); await sleep(300)
  }
  // Cartão e tela: medidas, textos e o que passa da caixa (corte)
  const cardInfo = () =>
    evaluate(`(() => {
      const a0 = document.querySelector('[data-pane="now"] .art-pause'); const s = a0 && a0.closest('section'); if (!s) return null
      const r = s.getBoundingClientRect(); const clipped = []
      for (const e of s.querySelectorAll('*')) { if (e.closest('canvas') || e.closest('[role="presentation"]')) continue; const b = e.getBoundingClientRect(); if (b.width && b.height && (b.bottom > r.bottom + 1 || b.right > r.right + 1)) clipped.push((e.textContent || e.tagName).trim().slice(0, 20)) }
      const art = s.querySelector('.art-pause'); const ab = art && art.getBoundingClientRect()
      return { w: Math.round(r.width), h: Math.round(r.height), art: ab ? Math.round(ab.width) : 0, scroll: s.scrollHeight - s.clientHeight, clipped, text: s.textContent.replace(/\\s+/g, ' ').trim(), canvas: !!s.querySelector('canvas'), seal: !!s.querySelector('img.rounded-full') }
    })()`)
  const viewInfo = () =>
    evaluate(`(() => {
      const v = document.querySelector('[data-part="media-view"]'); if (!v) return null
      const sec = v.querySelector('section'); const r = sec.getBoundingClientRect(); const out = []
      for (const e of sec.querySelectorAll('*')) { if (e.closest('canvas') || e.closest('[role="presentation"]')) continue; const b = e.getBoundingClientRect(); if (b.width && b.height && (b.bottom > r.bottom + 0.5 || b.top < r.top - 0.5 || b.right > r.right + 0.5)) out.push((e.textContent || e.tagName).trim().slice(0, 20)) }
      const art = v.querySelector('.art-pause'); const ab = art && art.getBoundingClientRect()
      return { w: Math.round(r.width), h: Math.round(r.height), art: ab ? Math.round(ab.width) : 0, out, pills: v.querySelectorAll('button[aria-pressed]').length }
    })()`)
  const anims = () => evaluate(`document.getAnimations().filter((a) => a.playState === 'running').map((a) => (a.effect && a.effect.target ? a.effect.target.className : '') + ':' + (a.animationName || a.transitionProperty || ''))`)
  const waveX = () => evaluate(`(() => { const a0 = document.querySelector('[data-pane="now"] .art-pause'); const s = a0 && a0.closest('section'); const v = s && s.querySelector('[role="presentation"] [style*="background-image"]'); return v ? v.style.backgroundPositionX : null })()`)

  return {
    async musica() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Música, tamanho ${size}`)
          const cases = {
            tocando: [track('a')],
            pausada: [track('a', { playing: false })],
            'sem-capa': [track('a', { cover: null })],
            'titulo-longo': [track('a', { title: 'Um título muito, muito comprido de uma música que não cabe em duas linhas do cartão de jeito nenhum', artist: 'Artista com nome também bem comprido e vários colaboradores' })],
            'ao-vivo': [track('a', { duration: 0, position: 0 })],
            'duas-midias': [track('a'), track('b', { app: 'Navegador', playing: false })],
          }
          for (const [name, sessions] of Object.entries(cases)) {
            await boot(v, sessions); await hoverOpen(); await sleep(400)
            const info = await cardInfo()
            if (!info) { console.log(`  ${size} ${name}: cartão não existe ERRADO`); continue }
            console.log(`  ${size} ${name}: cartão ${info.w}x${info.h} capa ${info.art}`, ok(info.art === (name === 'pausada' ? 77 : 84)), '| sem rolagem', ok(info.scroll <= 0), '| sem corte', ok(!info.clipped.length), info.clipped.length ? JSON.stringify(info.clipped) : '', '| fundo da capa', ok(info.canvas === Boolean(sessions[0].cover)), '| selo', ok(info.seal === Boolean(sessions[0].cover)))
            await shotFull(`musica-cartao-${size.toLowerCase()}-${name}`, v)
          }
          // Tela Música (pelo cantinho da capa), duas mídias; Esc e ‹ voltam
          await boot(v, cases['duas-midias']); await hoverOpen(); await sleep(300)
          await evaluate(`document.querySelector('[data-pane="now"] button[aria-label="Abrir a Música"]').scrollIntoView()`)
          console.log(`  ${size}: cantinho da capa abre a tela Música:`, ok(await press('button[aria-label="Abrir a Música"]') && (await viewInfo())))
          const vi = await viewInfo()
          if (vi) console.log(`  ${size} tela Música: ${vi.w}x${vi.h} capa ${vi.art}`, ok(vi.art === 200), '| sem corte', ok(!vi.out.length), vi.out.length ? JSON.stringify(vi.out) : '', '| pílulas', ok(vi.pills === 2), '| altura do painel', await evaluate(`Math.round(document.querySelector('.notch').getBoundingClientRect().height)`))
          await shotFull(`musica-tela-${size.toLowerCase()}-duas`, v)
          await press('[data-part="media-view"] button[aria-pressed="false"]')
          await shotFull(`musica-tela-${size.toLowerCase()}-segunda`, v)
          await esc()
          console.log(`  ${size}: Esc volta para a Agora:`, ok(!(await viewInfo()) && !!(await cardInfo())))
          await press('[data-pane="now"] button[aria-label="Abrir a Música"]')
          await press('[data-part="media-view"] button[title^="Voltar"]')
          console.log(`  ${size}: ‹ Música volta para a Agora:`, ok(!(await viewInfo()) && !!(await cardInfo())))
          // Tela Música com uma mídia, sem capa e ao vivo
          await boot(v, [track('a', { cover: null, duration: 0 })]); await hoverOpen()
          await press('[data-pane="now"] button[aria-label="Abrir a Música"]')
          const v2 = await viewInfo()
          console.log(`  ${size} tela sem capa e ao vivo:`, v2 ? ok(!v2.out.length) : 'ERRADO (não abriu)')
          await shotFull(`musica-tela-${size.toLowerCase()}-sem-capa`, v)
        }

        console.log('== Onda e animações (M)')
        const v = VIEWS.M
        await boot(v, [track('a')]); await hoverOpen(); await sleep(600)
        const x1 = await waveX(); await sleep(400); const x2 = await waveX()
        console.log('  tocando: a onda anda (nível fluido):', ok(x1 !== x2), x1, '->', x2)
        await host({ type: 'media', sessions: [track('a', { playing: false })] }); await sleep(600)
        const y1 = await waveX(); await sleep(400); const y2 = await waveX()
        console.log('  pausada: a onda para:', ok(y1 === y2), y1)
        const paused = await evaluate(`(() => { const a = document.querySelector('.art-pause'); return a ? getComputedStyle(a).transform : null })()`)
        console.log('  pausada: a capa encolhe (escala 0,92):', ok(paused && paused.startsWith('matrix(0.92')), paused)
        await host({ type: 'media', sessions: [track('a', { playing: true })] }); await sleep(300)
        const before = await evaluate(`document.querySelector('.art-pause img') ? document.querySelector('.art-pause').children.length : 0`)
        // reenvio da mesma faixa com a posição nova: não pode animar a capa (nenhuma .art-in)
        await host({ type: 'media', sessions: [track('a', { position: 120, positionAt: Date.now() })] }); await sleep(200)
        console.log('  reenvio da mesma faixa não anima a capa:', ok(await evaluate(`!document.querySelector('.art-in')`)), before)
        await host({ type: 'media', sessions: [track('b')] }); await sleep(120)
        console.log('  trocar de faixa: a capa nova entra por cima (.art-in):', ok(await evaluate(`!!document.querySelector('.art-in')`)))
        await sleep(500)
        console.log('  depois de 0,5 s a capa antiga sai:', ok(await evaluate(`!document.querySelector('.art-in')`)))
        console.log('  sem "transition-[width]" na barra de progresso:', ok(await evaluate(`![...document.querySelectorAll('.notch *')].some((e) => e.className.toString().includes('transition-[width]'))`)))
        // Fechou: nada anima
        await host({ type: 'media', sessions: [track('a')] })
        await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 20, y: 400 }); await sleep(2500)
        const run = await anims()
        console.log('  2 s depois de fechar, animações em andamento:', ok(run.length === 0), JSON.stringify(run))

        console.log('== Fechado')
        await boot(v, [track('a')]); await sleep(1500)
        const closed = await evaluate(`(() => { const c = document.querySelector('.notch'); const bars = c.querySelectorAll('.bar-once'); const imgs = [...c.querySelectorAll('img')]; return { bars: bars.length, imgs: imgs.length, running: document.getAnimations().filter((a) => a.playState === 'running').length, order: [...c.querySelectorAll('[aria-label="Música: abrir a tela Música"], canvas, svg')].length } })()`)
        console.log('  com música: capa e 4 barrinhas:', ok(closed.bars === 4 && closed.imgs >= 1), '| 1,5 s depois nada anima', ok(closed.running === 0), JSON.stringify(closed))
        await shotFull('musica-fechado-tocando', { w: 900, h: 80 })
        await boot(v, []); await sleep(500)
        console.log('  sem música: nada de barras:', ok(await evaluate(`document.querySelectorAll('.bar-once').length === 0`)))
        await shotFull('musica-fechado-vazio', { w: 900, h: 80 })
        await boot(v, [track('a')], { openPanel: 'click' }); await sleep(400)
        await press('[aria-label="Música: abrir a tela Música"]')
        console.log('  clicar na capa abre a tela Música:', ok(!!(await viewInfo())))
      } finally {
        await resetView()
      }
    },
  }
}
