// Cenas do preview: Alt+Tab do notch (JV2). O host manda altTab { open, items, index } (aberto, depois só index, depois open false) e a interface
// responde altTabAck na hora, desenha a faixa 120 ms depois e pede as miniaturas (windowThumbs) com a faixa parada.
// O preview não tem host nem DWM nem gancho de teclado: a cena confere o que a interface PEDE e responde com o que o host mandaria.
// Rodar com o slot 90 (não conflita com outros previews): PREVIEW_SLOT=90 node tools/preview.mjs alt-tab-faixa alt-tab-rapido alt-tab-poucas alt-tab-clique
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, sleep, load, SETTINGS, SESSIONS, pngIcon } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const caps = (map) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: map })
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const clearSent = () => evaluate('window.__sent.length = 0')

  const APPS = [['Visual Studio Code', 'vscode'], ['Claude', 'claude'], ['Explorador de Arquivos', 'explorer'], ['Android Studio', 'studio'], ['Calculadora', 'calc'], ['Opera GX', 'beamng']]
  const TITLES = ['dock-bar.tsx - note-setup - Visual Studio Code', 'Claude', 'Local Disk (C:)', 'Android Studio', 'Calculadora', 'Agenda - Opera GX', 'LOG.md - note-setup - Visual Studio Code', 'Relatório de vendas', 'Terminal', 'Câmera', 'NOTCH2.md - note-setup', 'Spotify']
  const items = (n) =>
    Array.from({ length: n }, (_, i) => {
      const [app, icon] = APPS[i % APPS.length]
      return { id: String(2000 + i), title: TITLES[i % TITLES.length], app, icon: 'app:' + icon, minimized: i === 3, screen: i === 5 ? 'Tela 2' : null }
    })

  async function loadStrip(v) {
    await setView(v)
    await load({ settings: { ...SETTINGS, winKey: { ...SETTINGS.winKey, altTab: true } }, sessions: [SESSIONS[1]] })
    await host(caps({ winKey: true, windowsView: true, dockThumbs: true }))
    for (const [, icon] of APPS) await host({ type: 'image', key: 'app:' + icon, data: pngIcon(icon) })
    await sleep(300)
    await clearSent()
  }
  const cards = () => evaluate(`[...document.querySelectorAll('[data-alt-tab-card]')].map((e) => ({ id: e.dataset.altTabCard, selected: e.hasAttribute('data-selected'), w: Math.round(e.getBoundingClientRect().width) }))`)
  const label = () => evaluate(`(document.querySelector('[data-alt-tab-name]') || {}).textContent || ''`)
  const counter = () => evaluate(`(document.querySelector('[data-alt-tab-counter]') || {}).textContent || ''`)
  const lastThumbs = async () => (await sent('windowThumbs')).slice(-1)[0]

  return {
    // 12 janelas, Alt segurado: sem faixa nos primeiros 60 ms (e o altTabAck já foi), faixa com 7 cartões depois de 120 ms, a marcada em destaque,
    // miniaturas pedidas só com a faixa parada (sem a minimizada), anda com o index e a faixa acompanha, fecha com open false e as miniaturas saem
    async 'alt-tab-faixa'() {
      try {
        await loadStrip(VIEWS.M)
        await host({ type: 'altTab', open: true, items: items(12), index: 1 })
        await sleep(60)
        const early = await cards()
        const acks = await sent('altTabAck')
        await sleep(500)
        const c = await cards()
        const name = await label()
        console.log('alt-tab-atraso', ok(early.length === 0 && acks.length === 1), JSON.stringify({ cartoesAos60ms: early.length, altTabAck: acks.length }))
        console.log('alt-tab-cartoes', ok(c.length === 7 && c[1].selected && c.filter((x) => x.selected).length === 1 && name.includes('Claude') && (await counter()) === '2/12'), JSON.stringify({ cartoes: c.length, marcada: c.findIndex((x) => x.selected), titulo: name, contador: await counter() }))
        await shotFull('alt-tab-faixa', VIEWS.M)
        // largura da faixa dentro da janela (o notch não pode passar da janela menos a curva e o brilho)
        const region = await evaluate(`(() => { const b = window.__sent.filter((m) => m.type === 'bounds').slice(-1)[0]; return b ? { x: b.x, y: b.y, w: b.w, h: b.h } : null })()`)
        const thumbs = await lastThumbs()
        const inside = region && thumbs && thumbs.items.every((it) => it.x >= region.x - 0.01 && it.y >= region.y - 0.01 && it.x + it.w <= region.x + region.w + 0.01 && it.y + it.h <= region.y + region.h + 0.01)
        console.log('alt-tab-miniaturas', ok(thumbs && thumbs.items.length === 6 && !thumbs.items.some((it) => it.id === '2003') && inside), JSON.stringify({ pedidas: thumbs ? thumbs.items.length : null, semAMinimizada: thumbs ? !thumbs.items.some((it) => it.id === '2003') : null, naRegiao: Boolean(inside) }))
        await host({ type: 'windowThumbsShown', ids: thumbs.items.map((it) => it.id) })
        await sleep(300)
        await shotFull('alt-tab-miniatura-desenhada', VIEWS.M)

        // Tab, Tab, Tab...: a marcada anda dentro da faixa sem ela pular; passando do sétimo, a faixa anda o mínimo
        await clearSent()
        await host({ type: 'altTab', index: 4 })
        await sleep(150)
        const mid = await cards()
        await host({ type: 'altTab', index: 8 })
        await sleep(150)
        const far = await cards()
        console.log('alt-tab-anda', ok(mid[4].selected && mid[0].id === '2000' && far.length === 7 && far[6].selected && far[0].id === '2002' && (await counter()) === '9/12'), JSON.stringify({ marcadaMeio: mid.findIndex((x) => x.selected), primeiraDepois: far[0] && far[0].id, contador: await counter() }))
        await shotFull('alt-tab-faixa-andou', VIEWS.M)

        // soltou o Alt: o host manda open false; a faixa some e as miniaturas saem
        await host({ type: 'altTab', open: false })
        await sleep(400)
        const gone = await cards()
        const last = await lastThumbs()
        console.log('alt-tab-fecha', ok(gone.length === 0 && last && last.items.length === 0), JSON.stringify({ cartoes: gone.length, ultimasMiniaturas: last ? last.items.length : null }))
      } finally {
        await resetView()
      }
    },

    // Alt+Tab rápido (soltou antes dos 120 ms): a interface responde o altTabAck mas nunca desenha nada nem pede miniatura
    async 'alt-tab-rapido'() {
      try {
        await loadStrip(VIEWS.M)
        await host({ type: 'altTab', open: true, items: items(5), index: 1 })
        await sleep(40)
        await host({ type: 'altTab', open: false })
        await sleep(500)
        const c = await cards()
        const acks = await sent('altTabAck')
        const thumbs = await sent('windowThumbs')
        console.log('alt-tab-rapido', ok(c.length === 0 && acks.length === 1 && thumbs.length === 0), JSON.stringify({ cartoes: c.length, altTabAck: acks.length, windowThumbs: thumbs.length }))
      } finally {
        await resetView()
      }
    },

    // Poucas janelas (2) no tamanho G (janela estreita): a faixa fica pequena e no meio; 12 janelas em G: cartões encolhem e cabem
    async 'alt-tab-poucas'() {
      try {
        await loadStrip(VIEWS.G)
        await host({ type: 'altTab', open: true, items: items(2), index: 1 })
        await sleep(600)
        const few = await cards()
        await shotFull('alt-tab-poucas', VIEWS.G)
        await host({ type: 'altTab', open: false })
        await sleep(300)
        await host({ type: 'altTab', open: true, items: items(12), index: 0 })
        await sleep(600)
        const many = await cards()
        const box = await evaluate(`(() => { const e = document.querySelector('[data-alt-tab-card]'); const p = e && e.parentElement; if (!p) return null; const r = p.getBoundingClientRect(); return { x: Math.round(r.x), w: Math.round(r.width) } })()`)
        console.log('alt-tab-poucas', ok(few.length === 2 && few[1].selected && many.length === 7 && box && box.x >= 0 && box.x + box.w <= VIEWS.G.w), JSON.stringify({ poucas: few.length, muitas: many.length, larguraCartao: many[0] && many[0].w, faixa: box }))
        await shotFull('alt-tab-muitas-G', VIEWS.G)
        await host({ type: 'altTab', open: false })
      } finally {
        await resetView()
      }
    },

    // Clique num cartão: a interface manda altTabPick com o índice na lista inteira e fecha a faixa na hora
    async 'alt-tab-clique'() {
      try {
        await loadStrip(VIEWS.M)
        await host({ type: 'altTab', open: true, items: items(9), index: 0 })
        await sleep(700)
        const pos = await evaluate(`(() => { const e = [...document.querySelectorAll('[data-alt-tab-card]')][2]; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
        await click(pos[0], pos[1])
        await sleep(300)
        const picks = await sent('altTabPick')
        const c = await cards()
        console.log('alt-tab-clique', ok(picks.length === 1 && picks[0].index === 2 && c.length === 0), JSON.stringify({ altTabPick: picks.map((m) => m.index), cartoesDepois: c.length }))
      } finally {
        await resetView()
      }
    },
  }
}
