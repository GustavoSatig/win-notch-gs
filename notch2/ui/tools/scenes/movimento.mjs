// Cenas do preview: linguagem de movimento do notch (parte 1 de 6). Slot sugerido: 170.
// Quadros da abertura e do fechamento, as 6 abas em M e G sem corte, o pedido do Claude nascendo da pílula, movimento reduzido,
// a posição das abas no dock e a garantia de que nada anima em repouso.
// Recebe os ajudantes de tools/preview.mjs. Uso: PREVIEW_SLOT=170 node tools/preview.mjs <pasta> movimento-quadros,movimento-abas,movimento-pedido,movimento-reduzido,movimento-dock,movimento-repouso
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, clickText, sleep, load, hoverOpen, dockLoad, SETTINGS, SESSIONS, QUEUE } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const scale = (v) => 1.5 * (v.w === 782 ? 1.15 : 1)
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: scale(v), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotView = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: scale(v) } })).data, 'base64'))
  const notchBox = () => evaluate(`(() => { const r = document.querySelector('.notch').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom) } })()`)
  const level = () => evaluate('document.documentElement.dataset.motion')
  // Amostra a caixa a cada quadro dentro da página (relógio da própria página) e mostra os quadros a 0, 60, 120, 200 e 400 ms da primeira mudança
  async function sampleAround(trigger, label) {
    const sampler = evaluate(`new Promise((resolve) => {
      const n = document.querySelector('.notch'); const log = []; const t0 = performance.now(); let first = null;
      const tick = () => { const r = n.getBoundingClientRect(); const t = performance.now() - t0; log.push({ t, w: Math.round(r.width), h: Math.round(r.height) });
        if (t < 900) requestAnimationFrame(tick); else resolve(log) };
      requestAnimationFrame(tick);
    })`)
    await sleep(30)
    await trigger()
    const log = await sampler
    const start = log.findIndex((f) => f.w !== log[0].w || f.h !== log[0].h)
    const base = start < 0 ? 0 : log[start].t
    const pick = [0, 60, 120, 200, 400].map((at) => { const f = log.find((x) => x.t >= base + at) || log[log.length - 1]; return at + 'ms ' + f.w + 'x' + f.h })
    const maxH = Math.max(...log.map((f) => f.h)); const maxW = Math.max(...log.map((f) => f.w)); const last = log[log.length - 1]
    console.log(label + ' (' + log.length + ' quadros em 900 ms): ' + pick.join(' | '))
    return { maxH, maxW, last }
  }
  const TABS = ['Agora', 'Fila', 'Trabalho', 'Controle', 'Apps', 'Chat']
  const WORK = { type: 'work', configured: true, items: [], error: null }
  const REQUEST = { id: 'r1', sessao: 's1', projeto: 'note-setup', ferramenta: 'Bash', titulo: 'Rodar comando', alvo: 'npm run build', tipo: 'bash', criado: new Date().toISOString() }

  // Quantas animações de verdade (CSS, Web Animations) estão rodando agora
  // Corte de verdade: o que passa do fundo (14 px de respiro) ou das laterais, fora de áreas que rolam (mesma regra da cena abas-cabem)
  const fitCheck = async () => {
    const r = await evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = []; const limit = nb.bottom - 14;
      const header = n.querySelector('header'); const top = header ? header.getBoundingClientRect().bottom : nb.top;
      const scrollerOf = (e) => { for (let a = e.parentElement; a && a !== n; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if (o === 'auto' || o === 'scroll') return a } return null };
      const label = (e) => (e.textContent || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 26);
      for (const e of n.querySelectorAll('*')) {
        if (header && header.contains(e)) continue;
        const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.top < top - 1) continue;
        if (getComputedStyle(e).opacity === '0' || e.closest('.notch-glow') || e.className.toString().includes('notch-glow')) continue;
        if (scrollerOf(e)) continue;
        if (r.bottom > limit + 0.5 && r.bottom - 0.5 < nb.bottom + 400 && !e.hasAttribute('data-panel-pane') && !e.matches('[data-panel-pane] > *')) out.push('passa do fundo: ' + label(e) + ' (' + Math.round(r.bottom - limit) + 'px)');
        if (r.right > nb.right - 14 + 0.5 || r.left < nb.left + 14 - 0.5) out.push('lateral: ' + label(e));
      }
      return [...new Set(out)].slice(0, 6);
    })()`)
    console.log('   cortes:', r.length ? 'CORTE ' + r.join(' | ') : 'nenhum')
  }
  const running = () => evaluate(`document.getAnimations().filter((a) => a.playState === 'running').map((a) => (a.effect && a.effect.target ? a.effect.target.className || a.effect.target.tagName : '?').toString().slice(0, 40))`)

  return {
    // Abertura e fechamento: tamanho da caixa a 0, 60, 120, 200 e 400 ms
    async 'movimento-quadros'() {
      await load()
      console.log('== nível de movimento:', await level())
      await mouse('mouseMoved', 500, 12)
      await sleep(250)
      const op = await sampleAround(() => mouse('mouseMoved', 500, 60), 'abrindo')
      console.log('  largura nunca passa de 760 (a janela cortaria):', ok(op.maxW <= 760), '| altura passa do ponto no máximo 30 px (margem do brilho):', ok(op.maxH <= 310 + 30), '(máx ' + op.maxW + 'x' + op.maxH + ')')
      const open = await notchBox()
      console.log('  aberta 760 de largura e no máximo 350 de altura:', ok(open.w <= 760 && open.h <= 350), JSON.stringify(open))
      await ctx.shot('movimento-aberta', 400)
      await sleep(400)
      await sampleAround(() => mouse('mouseMoved', 500, 420), 'fechando')
      await sleep(600)
      const closed = await notchBox()
      console.log('  fechada de novo (altura < 60):', ok(closed.h < 60), JSON.stringify(closed))
    },

    // As 6 abas em M e G: altura por tela, nada cortado, nunca mais alto que a janela menos 30 px
    async 'movimento-abas'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          await setView(v)
          await load({ settings: { ...SETTINGS, size }, queue: QUEUE })
          await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })
          await host(WORK)
          await hoverOpen()
          console.log('== ' + size + ' (' + v.w + 'x' + v.h + ')')
          for (const name of TABS) {
            const found = await evaluate(`!![...document.querySelectorAll('header button[data-tab]')].find((b) => b.textContent.trim().startsWith(${JSON.stringify(name)}))`)
            if (!found) { console.log('  ' + name + ': aba ausente (módulo desligado nesta cena)'); continue }
            await clickText(name, 'header button[data-tab]')
            await sleep(700)
            const box = await notchBox()
            const screens = await evaluate(`document.querySelectorAll('[data-panel-pane]').length`)
            console.log('  ' + name + ':', 'altura', box.h, '| cabe na janela (altura <= ' + (v.h - 30) + '):', ok(box.h <= v.h - 30), '| baixo ' + box.bottom + ' <= ' + v.h + ':', ok(box.bottom <= v.h), '| telas montadas (1):', ok(screens === 1))
            await fitCheck()
            await shotView('movimento-aba-' + size.toLowerCase() + '-' + name.toLowerCase(), v)
          }
        }
      } finally { await resetView() }
    },

    // Um pedido do Claude nascendo da pílula: quadros da caixa e a origem da transformação
    async 'movimento-pedido'() {
      await load()
      const out = []
      await host({ type: 'claude', sessions: SESSIONS, requests: [REQUEST], limit: null })
      const t0 = Date.now()
      for (const at of [0, 60, 120, 200, 400]) {
        const wait = at - (Date.now() - t0)
        if (wait > 0) await sleep(wait)
        out.push(at + 'ms ' + JSON.stringify(await notchBox()))
      }
      console.log('pedido nasce da pílula:\n   ' + out.join('\n   '))
      await sleep(600)
      const origin = await evaluate(`getComputedStyle(document.querySelector('.notch > div:last-child > div')).transformOrigin`)
      console.log('  origem da transformação em cima (y = 0):', ok(/ 0px$/.test(origin)), origin)
      await ctx.shot('movimento-pedido', 200)
    },

    // Windows pedindo menos movimento: o nível é economia e a troca de aba não anima
    async 'movimento-reduzido'() {
      try {
        await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
        await load()
        console.log('== nível com prefers-reduced-motion:', await level(), ok((await level()) === 'economy'))
        await hoverOpen()
        const before = await running()
        await clickText('Controle', 'header button[data-tab]')
        await sleep(60)
        const o = await evaluate(`Number(getComputedStyle(document.querySelector('.notch > div:last-child > div > div')).opacity)`)
        console.log('  60 ms depois de trocar de aba o conteúdo já está visível (sem animação):', ok(o === 1), 'opacidade', o, '| animações antes:', before.length)
        await ctx.shot('movimento-reduzido', 400)
      } finally {
        await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
      }
    },

    // Dock embaixo: a posição das abas é a mesma em todas (a altura do painel é uma só)
    async 'movimento-dock'() {
      await dockLoad()
      await mouse('mouseMoved', 500, 420)
      await sleep(300)
      const opened = await evaluate(`!!document.querySelector('button[aria-label="Abrir o painel"]')`)
      if (opened) await clickText('Abrir o painel')
      await sleep(900)
      const pos = {}
      for (const name of ['Agora', 'Controle', 'Apps', 'Chat']) {
        if (!(await evaluate(`!![...document.querySelectorAll('header button[data-tab]')].find((b) => b.textContent.trim().startsWith(${JSON.stringify(name)}))`))) continue
        await clickText(name, 'header button[data-tab]')
        await sleep(800)
        pos[name] = await evaluate(`Math.round(document.querySelector('header nav').getBoundingClientRect().top)`)
      }
      console.log('top das abas por tela no dock embaixo:', JSON.stringify(pos))
      const tops = new Set(Object.values(pos))
      console.log('  mesma posição em todas:', ok(tops.size === 1 && tops.size > 0))
      await ctx.dockShot('movimento-dock', 440)
    },

    // Repouso: 2 s depois de fechar, nenhuma animação rodando (a tela é de 240 Hz)
    async 'movimento-repouso'() {
      await load()
      await hoverOpen()
      await clickText('Controle', 'header button[data-tab]')
      await sleep(600)
      await mouse('mouseMoved', 500, 420)
      await sleep(2200)
      const list = await running()
      console.log('animações rodando 2 s depois de fechar:', list.length, ok(list.length === 0), list.join(', '))
    },
  }
}
