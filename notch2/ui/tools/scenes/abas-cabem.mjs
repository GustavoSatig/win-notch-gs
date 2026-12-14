// Abas do painel cabem: em M e G, com tudo ligado (Tailscale, Avell, Avião/Hotspot/Projetar, celular, impressora), cada aba (Agora, Chat, Fila, Note, Apps) tem os cartões
// inteiros dentro do painel: nada passa do fundo nem do cartão sem rolagem própria, e o que não cabe no cartão rola dentro dele.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365. Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, clickText, sleep, load, hoverOpen, SETTINGS, SESSIONS, QUEUE } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const TABS = ['Agora', 'Chat', 'Fila', 'Note', 'Apps']
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const CAPS = { type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { quickSettings: true, tailscale: true, phone: true } }
  const QUICK = { type: 'quick', airplane: { available: true, on: false }, hotspot: { available: true, on: false, busy: false, reason: null, ssid: 'NOTE-DO-GUSTAVO', clients: 0, max: 8 }, display: { available: true, mode: 'extend', busy: false } }
  const TAILSCALE = { type: 'tailscale', available: true, state: 'connected', reason: null }

  // O painel (.notch) e o que passa do fundo (14 px de respiro) ou do cartão fora de uma área que rola
  const fitCheck = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = []; const limit = nb.bottom - 14;
      const header = n.querySelector('header'); const top = header ? header.getBoundingClientRect().bottom : nb.top;
      const scrollerOf = (e) => { for (let a = e.parentElement; a && a !== n; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if (o === 'auto' || o === 'scroll') return a } return null };
      const label = (e) => (e.textContent || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 26);
      for (const e of n.querySelectorAll('*')) {
        if (header && header.contains(e)) continue;
        const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.top < top - 1) continue;
        if (getComputedStyle(e).opacity === '0' || e.closest('.notch-glow') || e.className.toString().includes('notch-glow')) continue;
        if (scrollerOf(e)) continue;
        if (r.bottom > limit + 0.5) out.push('passa do fundo: ' + label(e) + ' (' + Math.round(r.bottom - limit) + 'px)');
        if (r.right > nb.right - 14 + 0.5 || r.left < nb.left + 14 - 0.5) out.push('lateral: ' + label(e));
      }
      for (const sec of n.querySelectorAll('section.card')) {
        const sb = sec.getBoundingClientRect(); const o = getComputedStyle(sec).overflowY;
        if (sec.scrollHeight > sec.clientHeight + 1 && o !== 'auto' && o !== 'scroll') out.push('cartão cortado (' + (sec.scrollHeight - sec.clientHeight) + 'px): ' + label(sec));
        for (const e of sec.querySelectorAll('*')) {
          if (scrollerOf(e) && sec.contains(scrollerOf(e))) continue;
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          if (r.bottom > sb.bottom + 1) out.push('passa do cartão (' + Math.round(r.bottom - sb.bottom) + 'px): ' + label(e));
        }
      }
      const rolam = [...n.querySelectorAll('section.card, section.card *')].filter((e) => ['auto', 'scroll'].includes(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1).length;
      return { out: [...new Set(out)].slice(0, 6), rolam, cards: n.querySelectorAll('section.card').length };
    })()`)

  // Muitas sessões do Claude e muitos prompts na fila (as listas têm que rolar, não passar do painel)
  const many = (list, times, ...keys) => Array.from({ length: times }, (_, i) => list.map((x) => ({ ...x, ...Object.fromEntries(keys.filter((k) => k in x).map((k) => [k, String(x[k]) + '-' + i])) }))).flat()

  async function open(v, full = false) {
    await setView(v)
    await load(full ? { settings: SETTINGS, sessions: many(SESSIONS, 4, 'id', 'sessionId'), queue: many(QUEUE, 6, 'id') } : { settings: SETTINGS })
    await host(CAPS); await host(QUICK); await host(TAILSCALE); await sleep(300)
    await hoverOpen()
  }

  return {
    // As telas que abrem da aba Note (Som, Rede, Bluetooth, Modo Jogo) e a lista de Avisos
    async 'abas-cabem-telas'() {
      const VIEWS_NOTE = [['Som', 'button[title^="Som:"]'], ['Rede', 'button[title^="Rede:"]'], ['Bluetooth', 'button[title^="Bluetooth: aparelhos"]'], ['Modo Jogo', 'button[title="Configurar o Modo Jogo"]'], ['Avisos', 'header button[title="Avisos"]']]
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log('== Telas do painel, tamanho ' + size)
          for (const [name, sel] of VIEWS_NOTE) {
            await open(v)
            await clickText('Note', 'header button'); await sleep(400)
            const at = await evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
            if (!at) { console.log('  ' + name + ': botão não achado'); continue }
            await ctx.click(at[0], at[1]); await sleep(700)
            const opened = await evaluate(`!document.querySelector('[data-part="quick-toggles"]')`)
            const r = await fitCheck()
            console.log(`  ${name}:`, r.out.length ? 'CORTE ' + r.out.join(' | ') : 'ok', '| abriu a tela', ok(opened), '| cartões', r.cards, '| rolam', r.rolam)
            await shotFull(`abas-cabem-tela-${size.toLowerCase()}-${name.toLowerCase().replace(/ /g, '-')}`, v)
          }
        }
      } finally {
        await resetView()
      }
    },
    // Listas cheias: 4 vezes as sessões e 6 vezes a fila
    async 'abas-cabem-cheias'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log('== Painel com listas cheias, tamanho ' + size)
          await open(v, true)
          for (const tab of ['Agora', 'Fila']) {
            await clickText(tab, 'header button'); await sleep(500)
            const r = await fitCheck()
            console.log(`  ${tab}:`, r.out.length ? 'CORTE ' + r.out.join(' | ') : 'ok', '| cartões', r.cards, '| rolam', r.rolam)
            await shotFull(`abas-cabem-cheias-${size.toLowerCase()}-${tab.toLowerCase()}`, v)
          }
        }
      } finally {
        await resetView()
      }
    },
    async 'abas-cabem'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log('== Painel, tamanho ' + size)
          await open(v)
          for (const tab of TABS) {
            if (!(await evaluate(`[...document.querySelectorAll('header button')].some((b) => b.textContent.trim().startsWith(${JSON.stringify(tab)}))`))) { console.log('  ' + tab + ': aba não existe neste ajuste'); continue }
            await clickText(tab, 'header button'); await sleep(500)
            const r = await fitCheck()
            console.log(`  ${tab}:`, r.out.length ? 'CORTE ' + r.out.join(' | ') : 'ok', '| cartões', r.cards, '| rolam', r.rolam)
            await shotFull(`abas-cabem-${size.toLowerCase()}-${tab.toLowerCase()}`, v)
          }
        }
      } finally {
        await resetView()
      }
    },
  }
}
