// Cenas do preview: Música › Progresso em onda e capa como disco (plano docs/planos/musica-onda-disco.md §7.2).
// O preview não tem host: a cena manda o que o host mandaria (media, image) e confere o desenho (disco, rótulo que gira, linha do resto, ponto).
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=281 node tools/preview.mjs <pasta-saida> musica-disco,musica-disco-gira,musica-disco-ponto,musica-disco-temas
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, sleep, load, hoverOpen, SETTINGS, SESSIONS, MEDIA, pngIcon } = ctx

  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const rectOf = (sel) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })()`)
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const press = async (sel) => {
    const at = await center(sel)
    if (!at) { console.log('  não achei:', sel); return false }
    await click(at[0], at[1]); await sleep(500)
    return true
  }
  // Capa de teste: degradê colorido (data URL) desenhado numa página em branco, sem arquivo nenhum. `w` x `h` = tamanho da imagem (quadrada por padrão)
  const art = (hue, w = 200, h = 200) => evaluate(`(() => { const c = document.createElement('canvas'); c.width = ${w}; c.height = ${h}; const g = c.getContext('2d'); const l = g.createLinearGradient(0, 0, ${w}, ${h}); l.addColorStop(0, 'hsl(${hue} 80% 55%)'); l.addColorStop(1, 'hsl(${hue + 60} 70% 25%)'); g.fillStyle = l; g.fillRect(0, 0, ${w}, ${h}); g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(${w / 2 - 30}, ${h / 2 - 30}, 60, 60); return c.toDataURL('image/png') })()`)
  // Capa quase preta (a cena do tema Minimal: o disco quase some no fundo)
  const darkArt = () => evaluate(`(() => { const c = document.createElement('canvas'); c.width = c.height = 200; const g = c.getContext('2d'); g.fillStyle = '#0d0d10'; g.fillRect(0, 0, 200, 200); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(80, 80, 40, 40); return c.toDataURL('image/png') })()`)
  const track = (id, over = {}) => ({ ...MEDIA[0], id, positionAt: Date.now(), cover: 'cover:' + id, icon: 'media:app', title: 'Faixa de teste ' + id, artist: 'Artista ' + id, duration: 200, position: 80, canSeek: true, playing: true, ...over })
  const MODULES = { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, chat: true }
  const CLOSED = { ...SETTINGS.closed, media: true }
  const motion = (level, accent = 'white') => ({ look: { motion: level, tabs: 'icons', accent, glass: 'off' } })
  const NOW = '[data-pane="now"]'
  const WAVE = `${NOW} [role="slider"], ${NOW} [role="presentation"]`

  async function boot(v, sessions, extra = {}, covers = {}) {
    await setView(v)
    await load({ settings: { ...SETTINGS, closed: CLOSED, modules: MODULES, ...motion('fluid'), ...extra }, sessions: SESSIONS })
    await host({ type: 'image', key: 'media:app', data: pngIcon('claude') })
    await host({ type: 'image', key: 'cover:a', data: covers.a ?? (await art(200)) })
    await host({ type: 'image', key: 'cover:b', data: covers.b ?? (await art(320)) })
    await host({ type: 'image', key: 'cover:wide', data: await art(40, 320, 180) })
    await host({ type: 'media', sessions }); await sleep(300)
    await hoverOpen(); await sleep(500)
  }
  // Disco do cartão da Agora: existe, medidas do .art-pause, ponto e linha do resto
  const cardInfo = () =>
    evaluate(`(() => {
      const now = document.querySelector('${NOW}'); const a = now && now.querySelector('.art-pause'); const s = a && a.closest('section'); if (!s) return null
      const ab = a.getBoundingClientRect(); const sr = s.getBoundingClientRect(); const clipped = []
      for (const e of s.querySelectorAll('*')) { if (e.closest('canvas')) continue; const b = e.getBoundingClientRect(); if (b.width && b.height && (b.bottom > sr.bottom + 1 || b.right > sr.right + 1)) clipped.push((e.textContent || e.tagName).trim().slice(0, 20)) }
      const wave = s.querySelector('[role="slider"], [role="presentation"]')
      return { vinyl: !!s.querySelector('[data-part="vinyl"]'), label: !!s.querySelector('[data-part="vinyl-label"]'), art: Math.round(ab.width), dot: !!(wave && wave.querySelector('[data-part="wave-dot"]')), rest: !!(wave && wave.querySelector('[data-part="wave-rest"]')), clipped, scroll: s.scrollHeight - s.clientHeight, text: s.textContent.replace(/\\s+/g, ' ').trim() }
    })()`)
  const viewInfo = () =>
    evaluate(`(() => {
      const v = document.querySelector('[data-part="media-view"]'); if (!v) return null
      const sec = v.querySelector('section'); const r = sec.getBoundingClientRect(); const out = []
      for (const e of sec.querySelectorAll('*')) { if (e.closest('canvas')) continue; const b = e.getBoundingClientRect(); if (b.width && b.height && (b.bottom > r.bottom + 0.5 || b.top < r.top - 0.5 || b.right > r.right + 0.5)) out.push((e.textContent || e.tagName).trim().slice(0, 20)) }
      const a = v.querySelector('.art-pause'); const ab = a && a.getBoundingClientRect(); const wave = v.querySelector('[role="slider"], [role="presentation"]')
      return { vinyl: !!v.querySelector('[data-part="vinyl"]'), art: ab ? Math.round(ab.width) : 0, out, dot: !!(wave && wave.querySelector('[data-part="wave-dot"]')), rest: !!(wave && wave.querySelector('[data-part="wave-rest"]')), waveH: wave ? Math.round(wave.getBoundingClientRect().height) : 0 }
    })()`)
  // Giro do rótulo: o `transform` escrito pelo relógio (vazio = nunca girou)
  const labelAngle = () => evaluate(`(() => { const l = document.querySelector('${NOW} [data-part="vinyl-label"]'); return l ? l.style.transform : null })()`)
  const anims = () => evaluate(`document.getAnimations().filter((a) => a.playState === 'running').map((a) => (a.effect && a.effect.target ? a.effect.target.className : '') + ':' + (a.animationName || a.transitionProperty || ''))`)
  // Centro do ponto e caixa da onda (para comparar com a posição); os números do tempo são os irmãos da onda
  const dotInfo = (scope) =>
    evaluate(`(() => {
      const wave = document.querySelector('${scope} [role="slider"], ${scope} [role="presentation"]'); const dot = wave && wave.querySelector('[data-part="wave-dot"]'); if (!dot) return null
      const w = wave.getBoundingClientRect(); const d = dot.getBoundingClientRect(); const prev = wave.previousElementSibling; const next = wave.nextElementSibling
      return { left: w.left, width: w.width, cx: d.left + d.width / 2, cy: d.top + d.height / 2, wy: w.top + w.height / 2, dw: d.width, dl: d.left, dr: d.right, prevRight: prev ? prev.getBoundingClientRect().right : null, nextLeft: next ? next.getBoundingClientRect().left : null }
    })()`)

  return {
    // Os casos do disco e da onda nova, no cartão da Agora e na tela Música
    async 'musica-disco'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Disco e onda, tamanho ${size}`)
          const cases = {
            tocando: [track('a')],
            pausada: [track('a', { playing: false })],
            'sem-capa': [track('a', { cover: null })],
            'ao-vivo': [track('a', { duration: 0, position: 0 })],
            'capa-16-9': [track('a', { cover: 'cover:wide' })],
            'titulo-longo': [track('a', { title: 'Um título muito, muito comprido de uma música que não cabe em duas linhas do cartão de jeito nenhum', artist: 'Artista com nome também bem comprido e vários colaboradores' })],
            'duas-midias': [track('a'), track('b', { app: 'Navegador', playing: false })],
          }
          for (const [name, sessions] of Object.entries(cases)) {
            await boot(v, sessions); await sleep(300)
            const info = await cardInfo()
            if (!info) { console.log(`  ${size} ${name}: cartão não existe ERRADO`); continue }
            const live = name === 'ao-vivo'
            console.log(
              `  ${size} ${name}: disco`, ok(info.vinyl === (name !== 'capa-16-9')),
              '| capa', info.art, ok(info.art === (name === 'pausada' ? 77 : 84)),
              '| ponto', ok(info.dot === !live), '| linha do resto', ok(info.rest === !live),
              '| sem rolagem', ok(info.scroll <= 0), '| sem corte', ok(!info.clipped.length), info.clipped.length ? JSON.stringify(info.clipped) : '',
            )
            await shotFull(`musica-disco-cartao-${size.toLowerCase()}-${name}`, v)
          }
          // Tela Música: disco de 200 px (a capa 16:9 e a sem capa também), onda de 14 px (26 com a área de clique)
          for (const [name, sessions] of Object.entries({ tocando: cases.tocando, pausada: cases.pausada, 'sem-capa': cases['sem-capa'], 'ao-vivo': cases['ao-vivo'], 'capa-16-9': cases['capa-16-9'], 'duas-midias': cases['duas-midias'] })) {
            await boot(v, sessions)
            await press(`${NOW} button[aria-label="Abrir a Música"]`)
            const vi = await viewInfo()
            if (!vi) { console.log(`  ${size} tela ${name}: não abriu ERRADO`); continue }
            const live = name === 'ao-vivo'
            console.log(
              `  ${size} tela ${name}: disco`, ok(vi.vinyl === (name !== 'capa-16-9')),
              '| capa', vi.art, ok(vi.art === (name === 'pausada' ? 184 : 200)),
              '| onda', vi.waveH, ok(vi.waveH === (live ? 14 : 26)), '| ponto', ok(vi.dot === !live), '| linha', ok(vi.rest === !live),
              '| nada cortado', ok(!vi.out.length), vi.out.length ? JSON.stringify(vi.out) : '',
            )
            await shotFull(`musica-disco-tela-${size.toLowerCase()}-${name}`, v)
          }
        }
      } finally {
        await resetView()
      }
    },

    // O rótulo gira só tocando, no nível Fluido e com capa; trocar de faixa não zera o ângulo; fechado, nada anima
    async 'musica-disco-gira'() {
      try {
        const v = VIEWS.M
        console.log('== Disco girando (M)')
        await boot(v, [track('a')]); await sleep(500)
        const a1 = await labelAngle(); await sleep(400); const a2 = await labelAngle()
        console.log('  Fluido, tocando: o rótulo gira em 400 ms:', ok(a1 !== a2 && a2 !== null), a1, '->', a2)
        // trocar de faixa: o rótulo é o mesmo (as duas capas ficam dentro dele) e o ângulo continua
        await host({ type: 'media', sessions: [track('b')] }); await sleep(120)
        const b1 = await labelAngle()
        console.log('  trocar de faixa: o ângulo não volta a zero:', ok(b1 !== null && b1 !== '' && b1 !== 'rotate(0.00deg)'), a2, '->', b1)
        await sleep(500)
        const b2 = await labelAngle(); await sleep(300); const b3 = await labelAngle()
        console.log('  depois da troca continua girando:', ok(b2 !== b3), b2, '->', b3)
        // pausada: para onde está
        await host({ type: 'media', sessions: [track('b', { playing: false })] }); await sleep(500)
        const p1 = await labelAngle(); await sleep(400); const p2 = await labelAngle()
        console.log('  pausada: o rótulo para onde está:', ok(p1 === p2 && p1 !== null), p1, '->', p2)
        console.log('  pausada: a capa encolhe e escurece (escala 0,92):', ok((await evaluate(`getComputedStyle(document.querySelector('${NOW} .art-pause')).transform`)).startsWith('matrix(0.92')))
        await host({ type: 'media', sessions: [track('b')] }); await sleep(500)
        const r1 = await labelAngle(); await sleep(300); const r2 = await labelAngle()
        console.log('  tocando de novo: continua dali:', ok(r1 !== r2), r1, '->', r2)

        // Os outros níveis e a capa que não pode girar
        for (const [name, level] of [['Equilibrado', 'balanced'], ['Economia', 'economy']]) {
          await boot(v, [track('a')], motion(level)); await sleep(500)
          const x1 = await labelAngle(); await sleep(400); const x2 = await labelAngle()
          console.log(`  ${name}: o rótulo não gira:`, ok(x1 === x2), x1, '->', x2)
        }
        await boot(v, [track('a', { cover: null })]); await sleep(500)
        const s1 = await labelAngle(); await sleep(400); const s2 = await labelAngle()
        console.log('  sem capa (ícone do app no centro): não gira:', ok(s1 === s2), s1, '->', s2)
        await shotFull('musica-disco-sem-capa', v)

        // Fechou: nada anima e nenhum relógio roda (os componentes nem existem)
        await boot(v, [track('a')]); await sleep(500)
        await mouse('mouseMoved', 20, 400); await sleep(2500)
        const run = await anims()
        console.log('  2 s depois de fechar, animações em andamento:', ok(run.length === 0), JSON.stringify(run))
        console.log('  painel fechado: o disco nem existe:', ok(await evaluate(`!document.querySelector('[data-part="vinyl"]')`)))
      } finally {
        await resetView()
      }
    },

    // O ponto bate com a posição (0, 50 e 100 %), não encosta nos números e segue o ponteiro ao arrastar
    async 'musica-disco-ponto'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Ponto da onda, tamanho ${size}`)
          for (const pct of [0, 50, 100]) {
            await boot(v, [track('a', { playing: false, position: (200 * pct) / 100 })])
            const d = await dotInfo(NOW)
            if (!d) { console.log(`  ${size} ${pct}%: sem ponto ERRADO`); continue }
            const want = d.left + (d.width * pct) / 100
            console.log(
              `  ${size} ${pct}%: centro do ponto x=${d.cx.toFixed(1)} (esperado ${want.toFixed(1)})`, ok(Math.abs(d.cx - want) <= 1),
              '| centrado na onda', ok(Math.abs(d.cy - d.wy) <= 1), '| tamanho', d.dw, ok(d.dw === 10),
              '| não encosta no tempo', ok(d.dl >= d.prevRight && d.dr <= d.nextLeft), `(${(d.dl - d.prevRight).toFixed(1)} e ${(d.nextLeft - d.dr).toFixed(1)} px)`,
            )
            await shotFull(`musica-disco-ponto-${size.toLowerCase()}-${pct}`, v)
          }
          // Tela Música: ponto de 12 px
          await boot(v, [track('a', { playing: false, position: 100 })])
          await press(`${NOW} button[aria-label="Abrir a Música"]`)
          const big = await dotInfo('[data-part="media-view"]')
          console.log(`  ${size} tela Música 50%:`, big ? `ponto ${big.dw} px, centro x=${big.cx.toFixed(1)}` : 'sem ponto', ok(big && big.dw === 12 && Math.abs(big.cx - (big.left + big.width / 2)) <= 1), '| não encosta no tempo', ok(big && big.dl >= big.prevRight && big.dr <= big.nextLeft))
          await shotFull(`musica-disco-ponto-${size.toLowerCase()}-tela`, v)

          // Arrastando: o ponto segue o ponteiro (e cresce 20%)
          await boot(v, [track('a', { position: 40 })])
          const wave = await rectOf(`${NOW} [role="slider"]`)
          if (!wave) { console.log(`  ${size} onda (slider) não existe ERRADO`); continue }
          const y = wave.y + wave.h / 2
          await mouse('mouseMoved', wave.x + wave.w * 0.3, y)
          await mouse('mousePressed', wave.x + wave.w * 0.3, y, 'left', 1)
          for (const f of [0.55, 0.8]) {
            const x = wave.x + wave.w * f
            await mouse('mouseMoved', x, y); await sleep(150)
            const d = await dotInfo(NOW)
            console.log(`  ${size} arrastando até ${Math.round(f * 100)}%: o ponto segue o ponteiro (±1,5 px)`, ok(d && Math.abs(d.cx - x) <= 1.5), d ? `${d.cx.toFixed(1)} x ${x.toFixed(1)}` : '')
          }
          const scaled = await evaluate(`document.querySelector('${NOW} [data-part="wave-dot"]').style.transform`)
          console.log(`  ${size} arrastando: o ponto cresce (scale 1,2):`, ok(/scale\(1\.2\)/.test(scaled)), scaled)
          await shotFull(`musica-disco-ponto-${size.toLowerCase()}-arrastando`, v)
          await mouse('mouseReleased', wave.x + wave.w * 0.8, y, 'left', 1); await sleep(200)
        }
      } finally {
        await resetView()
      }
    },

    // Tema Minimal (fundo quase igual ao disco) e destaque fixo: o disco e a onda continuam legíveis
    async 'musica-disco-temas'() {
      const side = (color, top, moodTint, border, glow) => ({ background: { color, top, moodTint }, border, glow })
      const minimal = side('#0B0B0D', null, false, { on: false, color: 'neutral', width: 1 }, { on: false, color: 'mood', strength: 'medium' })
      const styleOf = (s) => ({ dockSameAsNotch: true, notch: s, dock: s })
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Disco nos temas, tamanho ${size}`)
          // foto no tema Minimal, com a capa quase preta (o pior caso para o disco sumir)
          await boot(v, [track('a')], { style: styleOf(minimal) }, { a: await darkArt() })
          const m = await cardInfo()
          console.log(`  ${size} Minimal, capa escura: disco`, ok(m && m.vinyl), '| ponto', ok(m && m.dot), '| linha do resto', ok(m && m.rest))
          const base = await evaluate(`(() => { const d = document.querySelector('${NOW} [data-part="vinyl"]'); return d ? { bg: getComputedStyle(d).backgroundColor, shadow: getComputedStyle(d).boxShadow } : null })()`)
          console.log(`  ${size} Minimal: base do disco e contorno de 1 px visíveis:`, ok(base && base.bg === 'rgb(11, 11, 14)' && base.shadow !== 'none'), JSON.stringify(base))
          await shotFull(`musica-disco-minimal-${size.toLowerCase()}`, v)
          // destaque de cor fixa: onda e ponto na cor escolhida, resto em branco translúcido
          await boot(v, [track('a')], motion('fluid', '#C4B5FD'))
          const c = await evaluate(`(() => { const dot = document.querySelector('${NOW} [data-part="wave-dot"]'); const rest = document.querySelector('${NOW} [data-part="wave-rest"]'); return { dot: dot ? getComputedStyle(dot).backgroundColor : null, rest: rest ? getComputedStyle(rest).backgroundColor : null } })()`)
          console.log(`  ${size} destaque fixo (#C4B5FD): ponto lilás`, ok(c.dot === 'rgb(196, 181, 253)'), c.dot, '| resto branco 38%', ok(c.rest === 'rgba(255, 255, 255, 0.38)'), c.rest)
          await shotFull(`musica-disco-destaque-${size.toLowerCase()}`, v)
          // tela Música no Minimal
          await boot(v, [track('a')], { style: styleOf(minimal) }, { a: await darkArt() })
          await press(`${NOW} button[aria-label="Abrir a Música"]`)
          const vi = await viewInfo()
          console.log(`  ${size} tela Música no Minimal: disco`, ok(vi && vi.vinyl), '| nada cortado', ok(vi && !vi.out.length))
          await shotFull(`musica-disco-minimal-tela-${size.toLowerCase()}`, v)
        }
      } finally {
        await resetView()
      }
    },
  }
}
