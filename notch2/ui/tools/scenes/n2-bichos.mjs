// Cenas da N2 (bichos novos): cada bicho de lib/neko-skins/ nos 7 humores no fechado (24 px) nas escalas 1, 1,275 e 1,5,
// indicadores (óculos, fone, mouse, gota, raiva), pendurado (26 px de cabeça pra baixo) e sentado (26 px) com a conferência
// do que passa da área clicável, Ajustes › Neko (faixa de 22 px, prévia de 44 px, seletor em cartões de 34/24 px, teclado e Esc)
// e a contagem de quadros. Prints com o prefixo n2-; as folhas de contato (n2-folha-*) juntam os recortes num PNG só.
// Para o print não variar: relógio parado (Date fixo) e Math.random = 0.999 (a piscada só vem depois de ~7 s).
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
import fs from 'node:fs'

const BICHOS = [['neko', 'Neko'], ['raposa', 'Raposa'], ['panda', 'Panda'], ['robo', 'Robozinho'], ['neko-retro', 'Neko retrô']]
const MOODS = ['idle', 'working', 'waiting', 'done', 'sleepy', 'tired', 'limit']
const SCALES = [1, 1.275, 1.5]

export default function scenes(ctx) {
  const { path, OUT, VW, VH, call, evaluate, host, mouse, click, clickPane, openAjustes, sleep, hoverOpen, clipCheck } = ctx
  const { SETTINGS, DOCK_SETTINGS, DOCK_PLACEMENT, MEDIA, CONTROLS, SYSTEM, GAMECFG, QUEUE, baseApps, pngIcon } = ctx
  const PORT = 4317 + Number(process.env.PREVIEW_SLOT || 0) * 10

  const DAY = new Date(2026, 11, 7, 14, 48, 0).getTime()
  const NIGHT = new Date(2026, 11, 7, 3, 0, 0).getTime()
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const NO_ALERTS = { usageAlerts: { on: false, levels: [] } }
  const neko = (species) => ({ neko: { glow: true, species } })
  const STRIP = (s) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, ...NO_ALERTS, ...neko(s) })
  const HANG = (s) => ({ ...STRIP(s), variant: { notch: 'neko', dock: 'full' } })
  const SIT = (s) => ({ ...DOCK_SETTINGS, variant: { notch: 'strip', dock: 'neko' }, ...NO_ALERTS, ...neko(s) })

  // Relógio parado, sorteio fixo e contador de requestAnimationFrame, antes dos scripts da página
  let frozen = null
  let now = DAY
  const freeze = async (t) => {
    if (frozen) await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: frozen })
    now = t
    const source = `(() => {
      Math.random = () => 0.999;
      const R = Date, T = ${t};
      class D extends R { constructor(...a) { super(...(a.length ? a : [T])) } static now() { return T } }
      window.Date = D;
      window.__raf = 0;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => { window.__raf++; return raf(cb) };
    })()`
    frozen = (await call('Page.addScriptToEvaluateOnNewDocument', { source })).identifier
  }
  const unfreeze = async () => {
    if (frozen) await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: frozen })
    frozen = null
  }

  let dsf = 1.5
  const setScale = async (s) => {
    dsf = s
    await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: s, mobile: false })
  }

  const at = (ms) => new Date(now - ms).toISOString()
  const sess = (id, estado, o = {}) => ({ id, estado, projeto: 'note-setup', titulo: 'Sessão ' + id, mensagem: 'Trabalhando no Neko', prompt: 'desenha o neko', inicio: at(120000), atualizado: at(2000), ferramentas: 3, ...o })
  const working = (n, o = {}) => Array.from({ length: n }, (_, i) => sess('w' + i, 'trabalhando', o))
  const usage = (pct) => (pct === null ? [] : [{ versao: 1, fonte: 'claude', nome: 'Claude', atualizado: at(60000), janelas: [{ id: '5h', rotulo: '5 h', uso: pct, volta: at(-3600000) }] }])
  const limit = () => ({ desde: at(60000), volta: at(-7200000) })
  // Dados de cada humor no fechado (Com sono vem do relógio: madrugada)
  const MOOD_CASE = {
    idle: {},
    working: { sessions: working(1) },
    waiting: { sessions: [sess('e1', 'esperando')] },
    done: { sessions: [sess('p1', 'pronto', { fim: at(60000), atualizado: at(60000), resumo: 'Terminei o desenho' })] },
    sleepy: {},
    tired: { pct: 85 },
    limit: { lim: limit() },
  }

  const nekoLoad = async ({ settings, sessions = [], playing = false, lim = null, pct = null, placement = NOTCH_PLACEMENT } = {}) => {
    await call('Page.navigate', { url: `http://127.0.0.1:${PORT}/` })
    await sleep(700)
    await evaluate(`localStorage.removeItem('notch.focus'); localStorage.removeItem('notch.focus.v2')`)
    await host({ type: 'hello', version: '0.4.0', webview: 'x', dpi: dsf })
    await host({ type: 'notchConfig', ...settings })
    await host({ type: 'placement', ...placement })
    await host({ type: 'claude', sessions, requests: [], limit: lim })
    await host({ type: 'media', sessions: playing ? MEDIA.map((m) => ({ ...m, positionAt: now })) : [] })
    await host({ type: 'controls', ...CONTROLS })
    await host({ type: 'system', ...SYSTEM })
    await host({ type: 'miniSystem', cpu: 23, ram: 45 })
    await host({ type: 'gameConfig', ...GAMECFG })
    await host({ type: 'queue', items: QUEUE })
    await host({ type: 'usage', sources: usage(pct) })
    await mouse('mouseMoved', 5, VH - 5)
    await sleep(1100)
  }
  const dockNekoLoad = async (o) => {
    await nekoLoad({ placement: DOCK_PLACEMENT, ...o })
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
    for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio', 'beamng']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(700)
  }

  const NEKO = 'svg[role="img"][aria-label^="Neko"]'
  // Recorte de uma área (px de CSS) na escala atual; devolve o PNG em base64
  const grab = async (clip) => (await call('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: dsf } })).data
  // Recorte do bicho (com as sombras), com folga
  const cropNeko = async (sel = NEKO, { pad = 5, index = 0 } = {}) => {
    const r = await evaluate(`(() => {
      const all = [...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.getBoundingClientRect().width);
      const s = all[${index}]; if (!s) return null;
      const w = s.closest('span.inline-flex') || s; const b = w.getBoundingClientRect();
      return [b.x, b.y, b.width, b.height, s.getAttribute('aria-label'), s.getAttribute('width')];
    })()`)
    if (!r) return { data: null, label: 'não achado' }
    const data = await grab({ x: Math.max(0, r[0] - pad), y: Math.max(0, r[1] - pad), width: r[2] + pad * 2, height: r[3] + pad * 2 })
    return { data, label: `${r[4]} · ${r[5]} px` }
  }
  const save = (name, data) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'))

  // Folha de contato: grade de recortes com rótulos, desenhada no próprio Edge e salva pixel a pixel (escala 1, sem suavizar)
  const sheet = async (name, title, cols, rows, cells, zoom = 1) => {
    const keep = dsf
    await setScale(1)
    await call('Page.navigate', { url: 'about:blank' }); await sleep(200)
    const html = `<style>body{margin:0;background:#282C34;color:#ddd;font:12px Segoe UI,sans-serif}table{border-collapse:collapse;margin:8px}
      td,th{padding:4px 6px;text-align:center;vertical-align:middle;border:1px solid #3a3f4b}th{font-weight:600;color:#aaa}
      img{image-rendering:pixelated;display:block;margin:auto}h1{font-size:13px;margin:8px 10px 0}</style>
      <h1>${title}</h1><table><tr><th></th>${cols.map((c) => `<th>${c}</th>`).join('')}</tr>
      ${rows.map((r, i) => `<tr><th>${r}</th>${cols.map((_, j) => { const d = cells[i][j]; return `<td>${d ? `<img data-z="${zoom}" src="data:image/png;base64,${d}">` : '—'}</td>` }).join('')}</tr>`).join('')}</table>`
    await evaluate(`document.open(); document.write(${JSON.stringify(html)}); document.close();
      Promise.all([...document.images].map((i) => i.decode().then(() => { i.style.width = i.naturalWidth * Number(i.dataset.z) + 'px' }))).then(() => true)`)
    await sleep(200)
    const size = await evaluate(`(() => { const t = document.body.getBoundingClientRect(); return [Math.ceil(document.documentElement.scrollWidth), Math.ceil(document.documentElement.scrollHeight)] })()`)
    await call('Emulation.setDeviceMetricsOverride', { width: Math.max(VW, size[0]), height: Math.max(VH, size[1]), deviceScaleFactor: 1, mobile: false })
    await sleep(150)
    const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size[0], height: size[1], scale: 1 }, captureBeyondViewport: true })
    save(name, data)
    console.log('  folha:', name + '.png', size.join('x'))
    await setScale(keep)
  }

  // Desenho do bicho (sem a sombra no chão) contra a área clicável que o notch mandou ao host (bounds): o que passar some no notch real
  const regionCheck = async (label) => {
    await sleep(500) // a área encolhe ao tamanho exato depois de 450 ms
    const r = await evaluate(`(() => {
      const b = window.__sent.filter((m) => m.type === 'bounds').slice(-1)[0]; if (!b) return null;
      const rects = b.rects && b.rects.length ? b.rects : [b];
      const box = rects.reduce((a, q) => ({ l: Math.min(a.l, q.x), t: Math.min(a.t, q.y), r: Math.max(a.r, q.x + q.w), b: Math.max(a.b, q.y + q.h) }), { l: 1e9, t: 1e9, r: -1e9, b: -1e9 });
      const svg = [...document.querySelectorAll(${JSON.stringify(NEKO)})].find((e) => e.getBoundingClientRect().width); if (!svg) return null;
      const d = { l: 1e9, t: 1e9, r: -1e9, b: -1e9 };
      for (const e of svg.querySelectorAll('path, rect, circle, ellipse')) {
        if (e.closest('.mascot-shadow') || e.classList.contains('mascot-shadow') || e.closest('defs')) continue;
        const q = e.getBoundingClientRect(); if (!q.width && !q.height) continue;
        d.l = Math.min(d.l, q.left); d.t = Math.min(d.t, q.top); d.r = Math.max(d.r, q.right); d.b = Math.max(d.b, q.bottom);
      }
      const f = (n) => Math.round(n * 10) / 10;
      return { area: [box.l, box.t, box.r - box.l, box.b - box.t], over: { esq: f(box.l - d.l), dir: f(d.r - box.r), cima: f(box.t - d.t), baixo: f(d.b - box.b) }, area0: box };
    })()`)
    if (!r) { console.log('  ' + label + ': sem bounds ou sem bicho'); return null }
    const o = r.over
    // a borda da tela corta de verdade (pendurado no topo: o que sobe acima do y 0 não aparece em lugar nenhum)
    const bad = Object.entries(o).filter(([k, v]) => v > 0.5 && !(k === 'cima' && r.area0.t <= 0)).map(([k, v]) => `${k} ${v}px`)
    console.log(`  ${label}: área ${r.area.map(Math.round).join(',')} · passa: ${JSON.stringify(o)} ${bad.length ? '→ CORTA ' + bad.join(', ') : 'ok'}`)
    return { area: r.area }
  }

  return {
    // Os 5 bichos × 7 humores no notch fechado (24 px), nas 3 escalas: uma folha por escala
    'n2-galeria': async () => {
      try {
        for (const scale of SCALES) {
          await setScale(scale)
          const cells = []
          for (const [id] of BICHOS) {
            const row = []
            for (const mood of MOODS) {
              await freeze(mood === 'sleepy' ? NIGHT : DAY)
              await nekoLoad({ settings: STRIP(id), ...MOOD_CASE[mood] })
              const { data, label } = await cropNeko()
              if (!label.includes(':')) console.log('  ' + id + ' ' + mood + ': ' + label)
              row.push(data)
            }
            cells.push(row)
          }
          const tag = String(scale).replace('.', '_')
          await sheet('n2-folha-galeria-' + tag, `Fechado (24 px) · escala ${scale} · com indicadores automáticos (Focado = óculos, Cansado = gota, Bravo = raiva)`, MOODS, BICHOS.map((b) => b[1]), cells)
          await sheet('n2-folha-galeria-' + tag + '-x3', `Fechado (24 px) · escala ${scale} · ampliado 3×`, MOODS, BICHOS.map((b) => b[1]), cells, 3)
        }
      } finally { await setScale(1.5); await unfreeze() }
    },
    // Indicadores em cada bicho (1,5): óculos nos olhos, fone nas laterais, mouse na pata, sombras, gota e raiva
    'n2-indicadores': async () => {
      try {
        await setScale(1.5); await freeze(DAY)
        const cases = [
          ['óculos', { sessions: working(1) }],
          ['fone', { sessions: working(1), playing: true }],
          ['mouse', { sessions: working(1, { atividade: { tipo: 'computador', texto: 'Clicando no navegador' } }) }],
          ['sombras', { sessions: working(3) }],
          ['gota', { pct: 90 }],
          ['raiva', { lim: limit() }],
          ['tudo', { sessions: working(3, { atividade: { tipo: 'computador', texto: 'Clicando' } }), playing: true, pct: 85 }],
        ]
        const cells = []
        for (const [id] of BICHOS) {
          const row = []
          for (const [, o] of cases) { await nekoLoad({ settings: STRIP(id), ...o }); row.push((await cropNeko()).data) }
          cells.push(row)
        }
        await sheet('n2-folha-indicadores', 'Indicadores no fechado (24 px, escala 1,5, ampliado 3×)', cases.map((c) => c[0]), BICHOS.map((b) => b[1]), cells, 3)
      } finally { await unfreeze() }
    },
    // Notch · Neko: pendurado (26 px de cabeça pra baixo) e Dock · Neko: sentado (26 px), nas 3 escalas, com a conferência da área
    'n2-pendurado-sentado': async () => {
      try {
        await freeze(DAY)
        for (const scale of SCALES) {
          await setScale(scale)
          const cells = []
          for (const [id] of BICHOS) {
            const row = []
            for (const [kind, o] of [['pendurado', {}], ['pendurado', { lim: limit() }], ['sentado', {}], ['sentado', { sessions: working(1) }]]) {
              if (kind === 'pendurado') await nekoLoad({ settings: HANG(id), ...o })
              else await dockNekoLoad({ settings: SIT(id), ...o })
              await sleep(600)
              const reg = await regionCheck(`${scale} ${id} ${kind}${o.lim ? ' bravo' : o.sessions ? ' focado' : ''}`)
              // recorte da área clicável com 4 px de folga (o que estiver fora dela some no notch real)
              const a = reg ? reg.area : [VW / 2 - 20, 0, 40, 30]
              row.push(await grab({ x: Math.max(0, a[0] - 4), y: Math.max(0, a[1] - 4), width: a[2] + 8, height: Math.min(VH - Math.max(0, a[1] - 4), a[3] + 8) }))
            }
            cells.push(row)
          }
          const tag = String(scale).replace('.', '_')
          await sheet('n2-folha-pendurado-sentado-' + tag, `Pendurado e sentado (26 px) · escala ${scale} · área clicável + 4 px · ampliado 3×`, ['pendurado', 'pendurado bravo', 'sentado', 'sentado focado'], BICHOS.map((b) => b[1]), cells, 3)
        }
      } finally { await setScale(1.5); await unfreeze() }
    },
    // Ajustes › Neko: cada bicho na faixa (22 px) e na prévia (44 px); seletor em cartões nos 7 humores; clique, setas e Esc
    'n2-ajustes': async () => {
      try {
        await setScale(1.5); await freeze(DAY)
        const openNeko = async (id) => {
          await nekoLoad({ settings: STRIP(id) })
          await openAjustes(); await sleep(500)
          await clickPane('Neko', 'side'); await sleep(400)
          await evaluate(`document.head.insertAdjacentHTML('beforeend', '<style>*, *::before, *::after { animation: none !important; transition: none !important }</style>')`)
        }
        const strip = []
        for (const [id] of BICHOS) {
          await openNeko(id)
          const row = []
          for (let i = 0; i < 7; i++) row.push((await cropNeko('[data-setting="neko.moods"] ' + NEKO, { index: i, pad: 3 })).data)
          row.push((await cropNeko(NEKO.replace(']', '][width="44"]'))).data)
          strip.push(row)
          if (id === 'raposa') {
            const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: 330, scale: 1.5 } })
            save('n2-ajustes-humores-raposa', data); await clipCheck()
          }
        }
        await sheet('n2-folha-ajustes-faixa', 'Ajustes › Neko: faixa dos humores (22 px) e prévia (44 px), escala 1,5, ampliado 2×', [...MOODS, 'prévia 44'], BICHOS.map((b) => b[1]), strip, 2)

        // Aparência em cada humor (o humor vem da faixa da aba Humores)
        await openNeko('neko')
        for (const mood of MOODS) {
          const label = { idle: 'De boa', working: 'Focado', waiting: 'Curioso', done: 'Feliz', sleepy: 'Com sono', tired: 'Cansado', limit: 'Bravo' }[mood]
          const sel = await evaluate(`(() => { const b = [...document.querySelectorAll('[data-setting="neko.moods"] button')].find((x) => x.textContent.includes(${JSON.stringify(label)})); if (!b) return false; b.click(); return true })()`)
          if (!sel) console.log('  humor não achado:', label)
          await sleep(150); await clickPane('Aparência', 'tab'); await sleep(300)
          const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: 330, scale: 1.5 } })
          save('n2-ajustes-aparencia-' + mood, data)
          if (mood === 'idle') await clipCheck()
          await clickPane('Humores', 'tab'); await sleep(250)
        }
        await clickPane('Aparência', 'tab'); await sleep(300)
        // recorte do seletor (só a grade) ampliado
        const grid = await evaluate(`(() => { const g = document.querySelector('[data-setting="neko.species"]'); if (!g) return null; const r = g.getBoundingClientRect(); return [r.x, r.y, r.width, r.height] })()`)
        console.log('  seletor:', JSON.stringify(grid && grid.map(Math.round)))
        if (grid) {
          const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: grid[0] - 4, y: grid[1] - 4, width: grid[2] + 8, height: grid[3] + 8, scale: 3 } })
          save('n2-seletor-x2', data)
        }
        // cartões cortados: nome truncado ou conteúdo fora do cartão
        console.log('  cartões:', JSON.stringify(await evaluate(`[...document.querySelectorAll('[data-setting="neko.species"] [role="radio"]')].map((b) => {
          const r = b.getBoundingClientRect(); const name = b.lastElementChild;
          const out = [...b.querySelectorAll('*')].some((e) => { const q = e.getBoundingClientRect(); return q.width && (q.left < r.left - 0.5 || q.right > r.right + 0.5 || q.top < r.top - 0.5 || q.bottom > r.bottom + 0.5) });
          return b.getAttribute('aria-label') + (b.getAttribute('aria-checked') === 'true' ? '*' : '') + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + (name.scrollWidth > name.clientWidth + 1 ? ' TRUNCADO' : '') + (out ? ' PASSA' : '');
        })`)))

        // clique no cartão inteiro (no canto, longe do bicho): escolhe e a prévia de 44 px troca
        const sent0 = await evaluate('window.__sent.length')
        const card = await evaluate(`(() => { const b = document.querySelector('[data-setting="neko.species"] [aria-label="Panda"]'); const r = b.getBoundingClientRect(); return [r.right - 4, r.bottom - 3] })()`)
        await click(card[0], card[1]); await sleep(400)
        const saved = await evaluate(`window.__sent.slice(${sent0}).filter((m) => m.type === 'notchConfigSave').map((m) => m.neko.species)`)
        const checked = () => evaluate(`document.querySelector('[data-setting="neko.species"] [aria-checked="true"]').getAttribute('aria-label')`)
        console.log('  clique no canto do cartão Panda →', await checked(), '· salvo:', JSON.stringify(saved), '· prévia:', await evaluate(`(() => { const s = document.querySelector('svg[width="44"]'); return s && s.closest('div').parentElement.textContent.slice(0, 30) })()`))
        const { data: afterClick } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: 330, scale: 1.5 } })
        save('n2-ajustes-aparencia-panda', afterClick)
        // teclado: foco no escolhido, seta para a direita e End
        await evaluate(`document.querySelector('[data-setting="neko.species"] [aria-checked="true"]').focus()`)
        await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 })
        await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 })
        await sleep(300)
        console.log('  seta → :', await checked(), '· foco:', await evaluate('document.activeElement.getAttribute("aria-label")'))
        await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'End', code: 'End', windowsVirtualKeyCode: 35 })
        await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'End', code: 'End', windowsVirtualKeyCode: 35 })
        await sleep(300)
        console.log('  End :', await checked(), '· foco:', await evaluate('document.activeElement.getAttribute("aria-label")'))
        const { data: retro } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: 330, scale: 1.5 } })
        save('n2-ajustes-aparencia-retro-teclado', retro)
        // Esc com o foco no cartão: o painel recolhe (como em todo o notch)
        const openBefore = await evaluate(`!!document.querySelector('[data-setting="neko.species"]')`)
        await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
        await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
        await sleep(700)
        console.log('  Esc: seletor antes', openBefore, '· depois', await evaluate(`!!document.querySelector('[data-setting="neko.species"]')`))
        const { data: esc } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: 60, scale: 1.5 } })
        save('n2-ajustes-esc', esc)
      } finally { await unfreeze() }
    },
    // Quadros a 240 Hz com o Neko retrô (crisp) e a raposa: nada infinito e nenhum requestAnimationFrame parado
    'n2-quadros': async () => {
      const frames = async (name) => {
        await sleep(1000)
        const infinite = await evaluate(`document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations === Infinity).map((a) => a.animationName || a.constructor.name)`)
        const r0 = await evaluate('window.__raf')
        await sleep(5000)
        const r1 = await evaluate('window.__raf')
        console.log(`  quadros ${name}: infinitas=${infinite.length}${infinite.length ? ' ' + JSON.stringify(infinite) : ''} raf5s=${r1 - r0}`)
      }
      try {
        await setScale(1.5); await freeze(DAY)
        for (const id of ['neko-retro', 'raposa']) {
          await nekoLoad({ settings: STRIP(id), sessions: working(3), playing: true, pct: 85 }); await frames(id + ' fechado')
          await nekoLoad({ settings: HANG(id) }); await frames(id + ' pendurado')
          await dockNekoLoad({ settings: SIT(id) }); await frames(id + ' sentado')
          await dockNekoLoad({ settings: { ...DOCK_SETTINGS, variant: { notch: 'strip', dock: 'full' }, ...NO_ALERTS, ...neko(id) }, sessions: working(2), playing: true }); await frames(id + ' dock')
        }
        // painel aberto com o card do humor (34 px, animado): só para ver o bicho no card
        await nekoLoad({ settings: STRIP('robo'), sessions: working(2), playing: true })
        await hoverOpen(); await sleep(400)
        const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: 330, scale: 1.5 } })
        save('n2-card-painel-robo', data)
      } finally { await unfreeze() }
    },
  }
}
