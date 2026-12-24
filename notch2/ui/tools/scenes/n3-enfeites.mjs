// Cenas dos enfeites do Neko (N3): cada enfeite sozinho e combinados no notch fechado (24 px, com zoom ×4) em todo bicho embutido,
// o indicador escondendo o enfeite do mesmo encaixe, as sombras sem enfeite, o card do painel (34 px), Ajustes › Neko
// (faixa de 22 px, prévia de 44 px e a aba Aparência com o seletor), pendurado e sentado.
// Relógio parado e Math.random = 0.999 (a piscada só vem depois de ~7 s). Prints com o prefixo n3e-.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
import fs from 'node:fs'
import '../testes/ts.mjs'

// Ids dos bichos embutidos (lib/neko-skins/*.ts): bicho novo da N2 entra na cena sozinho
async function skinIds() {
  const dir = new URL('../../src/lib/neko-skins/', import.meta.url)
  const ids = []
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.ts')).sort()) {
    const mod = await import(new URL(file, dir).href)
    for (const v of Object.values(mod)) if (v && typeof v === 'object' && v.format === 1 && 'body' in v) ids.push(v.id)
  }
  return ids.sort((a, b) => (a === 'neko' ? -1 : b === 'neko' ? 1 : a.localeCompare(b)))
}

export default function scenes(ctx) {
  const { path, OUT, VW, VH, call, evaluate, host, mouse, click, clickPane, openAjustes, shotBottom, sleep, hoverOpen, clipCheck } = ctx
  const { SETTINGS, DOCK_SETTINGS, DOCK_PLACEMENT, MEDIA, CONTROLS, SYSTEM, GAMECFG, QUEUE, baseApps, pngIcon } = ctx

  const DAY = new Date(2026, 11, 7, 14, 48, 0).getTime()
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const NO_ALERTS = { usageAlerts: { on: false, levels: [] } }
  const STRIP = { ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, ...NO_ALERTS }
  const HANG = { ...STRIP, variant: { notch: 'neko', dock: 'full' } }
  const SIT = { ...DOCK_SETTINGS, variant: { notch: 'strip', dock: 'neko' }, ...NO_ALERTS }
  const NONE = { head: null, face: null, neck: null }
  const withNeko = (settings, species, accessories) => ({ ...settings, neko: { species, accessories: { ...NONE, ...accessories } } })

  let frozen = null
  const freeze = async () => {
    if (frozen) return
    const source = `(() => {
      Math.random = () => 0.999;
      const R = Date, T = ${DAY};
      class D extends R { constructor(...a) { super(...(a.length ? a : [T])) } static now() { return T } }
      window.Date = D;
    })()`
    frozen = (await call('Page.addScriptToEvaluateOnNewDocument', { source })).identifier
  }
  const unfreeze = async () => {
    if (frozen) await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: frozen })
    frozen = null
  }

  const at = (ms) => new Date(DAY - ms).toISOString()
  const sess = (id, estado, o = {}) => ({ id, estado, projeto: 'note-setup', titulo: 'Sessão ' + id, mensagem: 'Trabalhando no Neko', prompt: 'enfeita o neko', inicio: at(120000), atualizado: at(2000), ferramentas: 3, ...o })
  const working = (n) => Array.from({ length: n }, (_, i) => sess('w' + i, 'trabalhando'))
  const MOODS = {
    idle: {},
    working: { sessions: working(1) },
    waiting: { sessions: [sess('e1', 'esperando')] },
    done: { sessions: [sess('p1', 'pronto', { fim: at(60000), atualizado: at(60000), resumo: 'Terminei' })] },
    limit: { lim: { desde: at(60000), volta: at(-7200000) } },
  }

  const load = async ({ settings = STRIP, sessions = [], playing = false, lim = null, placement = NOTCH_PLACEMENT } = {}) => {
    await call('Page.navigate', { url: `http://127.0.0.1:${4317 + Number(process.env.PREVIEW_SLOT || 0) * 10}/` })
    await sleep(700)
    await evaluate(`localStorage.removeItem('notch.focus'); localStorage.removeItem('notch.focus.v2')`)
    await host({ type: 'hello', version: '0.4.0', webview: 'x', dpi: 1.5 })
    await host({ type: 'notchConfig', ...settings })
    await host({ type: 'placement', ...placement })
    await host({ type: 'claude', sessions, requests: [], limit: lim })
    await host({ type: 'media', sessions: playing ? MEDIA.map((m) => ({ ...m, positionAt: DAY })) : [] })
    await host({ type: 'controls', ...CONTROLS })
    await host({ type: 'system', ...SYSTEM })
    await host({ type: 'miniSystem', cpu: 23, ram: 45 })
    await host({ type: 'gameConfig', ...GAMECFG })
    await host({ type: 'queue', items: QUEUE })
    await host({ type: 'usage', sources: [] })
    await mouse('mouseMoved', 5, VH - 5)
    await sleep(1200)
  }
  const dockLoad = async (o) => {
    await load({ placement: DOCK_PLACEMENT, ...o })
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
    for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio', 'beamng']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(1300)
  }

  // Recorte do Neko (com as sombras): normal (escala 1,5 do note) e com zoom ×4
  const NEKO = 'svg[role="img"][aria-label^="Neko"]'
  const crop = async (name, { sel = NEKO, pad = 6, index = 0, zoom = true } = {}) => {
    const r = await evaluate(`(() => {
      const all = [...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.getBoundingClientRect().width);
      const s = all[${index}]; if (!s) return null;
      const w = s.closest('span.inline-flex') || s; const b = w.getBoundingClientRect();
      return [b.x, b.y, b.width, b.height, s.getAttribute('aria-label'), s.querySelectorAll('[data-neko-part="extra"]').length];
    })()`)
    if (!r) { console.log('  ' + name + ': Neko não achado'); return }
    const clip = { x: Math.max(0, r[0] - pad), y: Math.max(0, r[1] - pad), width: r[2] + pad * 2, height: r[3] + pad * 2 }
    for (const [suffix, scale] of zoom ? [['', 1.5], ['-x4', 6]] : [['', 1.5]]) {
      const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale } })
      fs.writeFileSync(path.join(OUT, name + suffix + '.png'), Buffer.from(data, 'base64'))
    }
    console.log(`  ${name}: ${r[4]} ${Math.round(r[2])}x${Math.round(r[3])} formas de enfeite=${r[5]}`)
  }
  // Formas de enfeite por Neko desenhado (principal e sombras): confere quem tem e quem não tem
  const extras = async (label) => {
    const list = await evaluate(`[...document.querySelectorAll('svg[viewBox="0 0 64 64"]')].filter((s) => s.getBoundingClientRect().width).map((s) => (s.getAttribute('aria-hidden') ? 'sombra' : 'neko') + ':' + s.querySelectorAll('[data-neko-part="extra"]').length)`)
    console.log(`  ${label}: ${list.join(' ')}`)
  }
  const top = async (name, h = 60) => {
    const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: VW / 2 - 200, y: 0, width: 400, height: h, scale: 1.5 } })
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'))
  }
  const run = (fn) => async () => { await freeze(); try { await fn() } finally { await unfreeze() } }

  const ALONE = [['gorro', { head: 'gorro' }], ['bone', { head: 'bone' }], ['coroa', { head: 'coroa' }], ['oculos', { face: 'oculos-escuros' }], ['laco', { neck: 'laco' }], ['cachecol', { neck: 'cachecol' }]]
  const COMBOS = [['gorro-oculos-cachecol', { head: 'gorro', face: 'oculos-escuros', neck: 'cachecol' }], ['coroa-laco', { head: 'coroa', neck: 'laco' }], ['bone-oculos-laco', { head: 'bone', face: 'oculos-escuros', neck: 'laco' }]]

  return {
    // Cada enfeite sozinho (De boa) e as combinações em 5 humores, no fechado (24 px), em todo bicho embutido
    'n3-enfeites': run(async () => {
      for (const species of await skinIds()) {
        for (const [name, acc] of ALONE) {
          await load({ settings: withNeko(STRIP, species, acc) })
          await crop(`n3e-${species}-${name}`)
        }
        for (const [name, acc] of COMBOS) {
          for (const [mood, o] of Object.entries(MOODS)) {
            if (mood === 'working') continue // trabalhando = indicador (cena n3-indicadores)
            await load({ settings: withNeko(STRIP, species, acc), ...o })
            await crop(`n3e-${species}-${name}-${mood}`)
          }
        }
      }
    }),
    // O indicador vence: óculos de trabalho no lugar dos escuros, fone no lugar do chapéu; sombras sem enfeite
    'n3-indicadores': run(async () => {
      const all = { head: 'coroa', face: 'oculos-escuros', neck: 'cachecol' }
      for (const species of await skinIds()) {
        const cases = [
          ['sem-indicador', {}],
          ['oculos', { sessions: working(1) }],
          ['fone', { sessions: working(1), playing: true }],
          ['sombras', { sessions: working(4) }],
        ]
        for (const [name, o] of cases) {
          await load({ settings: withNeko(STRIP, species, all), ...o })
          await crop(`n3i-${species}-${name}`)
          await extras(name)
        }
      }
    }),
    // Tamanhos: card do painel (34 px), Ajustes › Neko (faixa 22 px, prévia 44 px) e a aba Aparência com o seletor
    'n3-tamanhos': run(async () => {
      const settings = withNeko(STRIP, 'neko', { head: 'gorro', face: 'oculos-escuros', neck: 'laco' })
      await load({ settings, sessions: [sess('p1', 'pronto', { fim: at(60000), atualizado: at(60000), resumo: 'Terminei' })] })
      await hoverOpen(); await sleep(400)
      await evaluate(`document.head.insertAdjacentHTML('beforeend', '<style>*, *::before, *::after { animation: none !important; transition: none !important }</style>')`)
      await crop('n3t-card-34', { sel: NEKO + '[width="34"]' })
      await load({ settings })
      await openAjustes(); await sleep(500)
      await clickPane('Neko', 'side'); await sleep(400)
      await evaluate(`document.head.insertAdjacentHTML('beforeend', '<style>*, *::before, *::after { animation: none !important; transition: none !important }</style>')`)
      for (let i = 0; i < 7; i++) await crop('n3t-faixa-22-' + i, { sel: '[data-setting="neko.moods"] ' + NEKO, index: i, pad: 3, zoom: false })
      await crop('n3t-previa-44', { sel: NEKO + '[width="44"]' })
      await clickPane('Aparência', 'tab'); await sleep(300)
      await ctx.shot('n3t-ajustes-aparencia', 330); await clipCheck()
      // trocar pelo seletor: Coroa na cabeça e Nenhum no rosto
      // um clique por vez (cada um salva a escolha inteira)
      for (const [group, label] of [['Cabeça', 'Coroa'], ['Rosto', 'Nenhum']]) {
        await evaluate(`[...document.querySelectorAll('[data-setting="neko.accessories"] [role="group"][aria-label="${group}"] button')].find((b) => b.textContent.trim() === '${label}').click()`)
        await sleep(400)
      }
      const pressed = await evaluate(`[...document.querySelectorAll('[data-setting="neko.accessories"] button[aria-pressed="true"]')].map((b) => b.textContent.trim())`)
      console.log('  escolhidos depois do clique:', JSON.stringify(pressed))
      await ctx.shot('n3t-ajustes-aparencia-trocado', 330)
    }),
    // Pendurado e sentado com enfeites escolhidos (o plano: lá não aparecem)
    'n3-dinamico': run(async () => {
      const acc = { head: 'coroa', face: 'oculos-escuros', neck: 'cachecol' }
      await load({ settings: withNeko(HANG, 'neko', acc) })
      await sleep(600); await top('n3d-pendurado'); await crop('n3d-pendurado-neko'); await extras('pendurado')
      await dockLoad({ settings: withNeko(SIT, 'neko', acc) })
      await sleep(600); await shotBottom('n3d-sentado', 80); await crop('n3d-sentado-neko'); await extras('sentado')
    }),
  }
}
