// Cenas dos gestos do Neko (N4): cada gesto parado no pico (pulinho, inclinação com "!", tremida, óculos descendo, olhar, orelhas)
// em todo bicho embutido, com e sem enfeites, no dock (24 px), pendurado e sentado (26 px); a contagem de quadros (animação
// infinita e requestAnimationFrame) entre gestos e durante um gesto; as pausas (Nenhum, Só nos eventos, Modo Jogo, menos movimento,
// arrasto, painel aberto) e o gesto que a pílula faz quando volta depois do cartão de "terminou".
// N6 (mais gestos, leva 1): n6-espreguicar, n6-cochilo, n6-balanco, n6-pulinho-duplo e n6-quadros (prefixo n6-).
// Relógio parado e Math.random = 0.999 (piscada só depois de ~7 s; "de vez em quando" em ~60 s). Prints com o prefixo n4-.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
import fs from 'node:fs'
import '../testes/ts.mjs'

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
  const { path, OUT, VW, VH, call, evaluate, host, mouse, click, clickText, sleep, shotBottom, clipCheck } = ctx
  const { SETTINGS, DOCK_SETTINGS, DOCK_PLACEMENT, MEDIA, CONTROLS, SYSTEM, GAMECFG, baseApps, pngIcon } = ctx

  const DAY = new Date(2026, 11, 7, 14, 48, 0).getTime()
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const NO_ALERTS = { usageAlerts: { on: false, levels: [] } }
  const NONE = { head: null, face: null, neck: null }
  const STRIP = { ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, ...NO_ALERTS }
  const HANG = { ...STRIP, variant: { notch: 'neko', dock: 'full' } }
  const DOCK = { ...DOCK_SETTINGS, variant: { notch: 'strip', dock: 'full' }, ...NO_ALERTS }
  const SIT = { ...DOCK_SETTINGS, variant: { notch: 'strip', dock: 'neko' }, ...NO_ALERTS }
  const withNeko = (settings, { species = 'neko', accessories = {}, gestures = 'events' } = {}) => ({ ...settings, neko: { species, accessories: { ...NONE, ...accessories }, gestures } })

  // Antes dos scripts da página: relógio parado, sorteio fixo, contador de rAF, timers longos (≥ 25 s = "de vez em quando")
  // contados e, com __fast, encurtados 100×; com __hold, o fim do gesto (500–1000 ms) espera (para o print no pico)
  let frozen = null
  const freeze = async (fast = false) => {
    if (frozen) return
    const source = `(() => {
      Math.random = () => 0.999;
      const R = Date, T = ${DAY};
      class D extends R { constructor(...a) { super(...(a.length ? a : [T])) } static now() { return T } }
      window.Date = D;
      window.__raf = 0;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => { window.__raf++; return raf(cb) };
      window.__long = new Set(); window.__fast = ${fast}; window.__hold = false; window.__fastSway = false;
      const st = window.setTimeout.bind(window), ct = window.clearTimeout.bind(window);
      window.setTimeout = (fn, ms = 0, ...a) => {
        const long = ms >= 25000;
        const sway = ms >= 8000 && ms <= 12000; // espera do balanço com a música (8–12 s)
        const held = window.__hold && ms >= 500 && ms <= 1000; // fim do gesto
        const wait = long && window.__fast ? ms / 100 : sway && window.__fastSway ? ms / 100 : held ? 600000 : ms;
        const id = st((...b) => { window.__long.delete(id); typeof fn === 'function' ? fn(...b) : 0 }, wait, ...a);
        if (long) window.__long.add(id);
        return id;
      };
      window.clearTimeout = (id) => { window.__long.delete(id); ct(id) };
      // gestos vistos: cada classe neko-gesture-* que aparece num grupo
      window.__gestures = [];
      new MutationObserver((list) => {
        for (const m of list) {
          const c = m.target.getAttribute && m.target.getAttribute('class');
          const g = c && /neko-gesture-(hop2|hop|tilt|shake|glasses|look|ears|stretch|snooze|sway)/.exec(c);
          if (g) window.__gestures.push(g[1]);
        }
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
    })()`
    frozen = (await call('Page.addScriptToEvaluateOnNewDocument', { source })).identifier
  }
  const unfreeze = async () => {
    if (frozen) await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: frozen })
    frozen = null
    await call('Emulation.setEmulatedMedia', { features: [] })
  }
  const run = (fn, fast = false) => async () => { await freeze(fast); try { await fn() } finally { await unfreeze() } }

  const at = (ms) => new Date(DAY - ms).toISOString()
  const sess = (id, estado, o = {}) => ({ id, estado, projeto: 'note-setup', titulo: 'Sessão ' + id, mensagem: 'Trabalhando no Neko', prompt: 'faz o neko mexer', inicio: at(120000), atualizado: at(2000), ferramentas: 3, ...o })
  const MOOD = {
    idle: { sessions: [], limit: null },
    working: { sessions: [sess('w1', 'trabalhando')], limit: null },
    waiting: { sessions: [sess('e1', 'esperando')], limit: null },
    done: { sessions: [sess('p1', 'pronto', { fim: at(30000), atualizado: at(30000), resumo: 'Terminei' })], limit: null },
    limit: { sessions: [], limit: { desde: at(60000), volta: at(-7200000) } },
  }
  const mood = (m) => host({ type: 'claude', requests: [], ...MOOD[m] })

  const load = async ({ settings = STRIP, placement = NOTCH_PLACEMENT, from = 'idle' } = {}) => {
    await call('Page.navigate', { url: `http://127.0.0.1:${4317 + Number(process.env.PREVIEW_SLOT || 0) * 10}/` })
    await sleep(700)
    await evaluate(`localStorage.removeItem('notch.focus')`)
    await host({ type: 'hello', version: '0.4.0', webview: 'x', dpi: 1.5 })
    await host({ type: 'notchConfig', ...settings })
    await host({ type: 'placement', ...placement })
    await mood(from)
    await host({ type: 'media', sessions: [] })
    await host({ type: 'controls', ...CONTROLS })
    await host({ type: 'system', ...SYSTEM })
    await host({ type: 'miniSystem', cpu: 23, ram: 45 })
    await host({ type: 'gameConfig', ...GAMECFG })
    await host({ type: 'queue', items: [] })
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

  // Recorte do Neko com folga (para ver se algo passa da caixa), normal e com zoom ×6
  const NEKO = 'svg[role="img"][aria-label^="Neko"]'
  const crop = async (name, { pad = 8, zoom = true } = {}) => {
    const r = await evaluate(`(() => {
      const s = [...document.querySelectorAll(${JSON.stringify(NEKO)})].find((e) => e.getBoundingClientRect().width);
      if (!s) return null; const b = s.getBoundingClientRect();
      const g = s.querySelector('[class*="neko-gesture-"]');
      return [b.x, b.y, b.width, b.height, g ? g.getAttribute('class') : '-', g ? g.getAttribute('style') || '' : ''];
    })()`)
    if (!r) { console.log('  ' + name + ': Neko não achado'); return }
    const clip = { x: Math.max(0, r[0] - pad), y: Math.max(0, r[1] - pad), width: r[2] + pad * 2, height: r[3] + pad * 2 }
    for (const [suffix, scale] of zoom ? [['', 1.5], ['-x6', 6]] : [['', 1.5]]) {
      const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale } })
      fs.writeFileSync(path.join(OUT, name + suffix + '.png'), Buffer.from(data, 'base64'))
    }
    console.log(`  ${name}: ${r[4]} ${r[5]}`)
  }

  // Pico de cada gesto (ms) para parar a animação e tirar o print
  // (N6: pulinho duplo no 1º pico, esticar no alto, balanço para um lado, os 3 "Z" já à vista; o "Z" tem atraso próprio)
  const PEAK = { 'neko-hop': 294, 'neko-hop2': 198, 'neko-tilt': 450, 'neko-shake': 73, 'neko-glasses': 140, 'neko-look': 400, 'neko-ears': 112, 'neko-mark': 450, 'neko-stretch': 400, 'neko-sway': 225, 'neko-snooze': 250 }
  const freezeAtPeak = (override = {}) => evaluate(`(() => {
    const peak = ${JSON.stringify({ ...PEAK, ...override })};
    const list = document.getAnimations().filter((a) => a.animationName in peak);
    for (const a of list) { a.pause(); a.currentTime = peak[a.animationName] + (a.effect.getTiming().delay || 0) }
    return list.map((a) => a.animationName);
  })()`)
  // Troca o humor e para o gesto no pico (o fim do gesto espera com __hold)
  const gestureAt = async (name, to) => {
    await evaluate('window.__hold = true')
    await mood(to)
    await sleep(80)
    const paused = await freezeAtPeak()
    await crop(name)
    if (!paused.length) console.log('    (nenhum gesto rodando)')
  }
  // Espera o gesto <animação> aparecer (até ~4 s) e o para no pico; true se achou (o fim do gesto espera com __hold)
  const waitPeak = (animation) => evaluate(`new Promise((resolve) => {
    const t0 = performance.now();
    const look = () => {
      const list = document.getAnimations().filter((a) => a.animationName === ${JSON.stringify(animation)});
      if (list.length) { for (const a of list) { a.pause(); a.currentTime = ${PEAK[animation]} + (a.effect.getTiming().delay || 0) } resolve(true) }
      else if (performance.now() - t0 > 4000) resolve(false);
      else setTimeout(look, 5);
    };
    look();
  })`)
  // Gesto de "de vez em quando" sem esperar 30–60 s: __fast encurta o timer; o sorteio escolhe o gesto pela posição na lista do bicho
  // (olhar, orelhas só em bicho com orelha espelhada: o meio de cada fatia)
  const idleAt = async (name, want, settings) => {
    const species = settings.neko.species
    const options = ['look', ...(species === 'robo' || species === 'neko-retro' ? [] : ['ears'])]
    await evaluate(`Math.random = () => ${(options.indexOf(want) + 0.5) / options.length}; window.__hold = true; window.__gestures = []; window.__fast = true`)
    // rearma o timer já acelerado: "Só nos eventos" e de volta para "Também de vez em quando"
    await host({ type: 'notchConfig', ...settings, neko: { ...settings.neko, gestures: 'events' } }); await sleep(100)
    await host({ type: 'notchConfig', ...settings })
    let got = null
    for (let i = 0; i < 60 && !got; i++) {
      await sleep(50)
      got = await evaluate(`(() => { const a = document.getAnimations().find((a) => a.animationName === ${JSON.stringify('neko-' + want)}); if (!a) return null; a.pause(); a.currentTime = ${PEAK['neko-' + want]}; return a.animationName })()`)
    }
    await evaluate('window.__fast = false')
    if (got) await crop(name)
    else console.log(`  ${name}: ${want} não apareceu (${await evaluate('JSON.stringify(window.__gestures)')})`)
  }

  const frames = async (label) => {
    await sleep(1000)
    const infinite = await evaluate(`document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations === Infinity).map((a) => a.animationName || a.constructor.name)`)
    const r0 = await evaluate('window.__raf')
    await sleep(5000)
    const r1 = await evaluate('window.__raf')
    const timers = await evaluate('window.__long.size')
    console.log(`  quadros ${label}: infinitas=${infinite.length}${infinite.length ? ' ' + JSON.stringify(infinite) : ''} raf5s=${r1 - r0} timers-longos=${timers}`)
  }

  const ACC = { head: 'coroa', face: 'oculos-escuros', neck: 'laco' }

  return {
    // Cada gesto de evento parado no pico, no dock (24 px), em todo bicho, sem e com enfeites (coroa + óculos escuros + laço)
    'n4-gestos': run(async () => {
      for (const species of await skinIds()) {
        for (const [tag, accessories] of [['', {}], ['-enfeites', ACC]]) {
          const settings = withNeko(DOCK, { species, accessories })
          for (const [g, from, to] of [['pulinho', 'idle', 'done'], ['inclina', 'idle', 'waiting'], ['tremida', 'idle', 'limit'], ['oculos', 'idle', 'working']]) {
            await dockLoad({ settings, from })
            await crop(`n4-${species}${tag}-${g}-antes`, { zoom: g === 'pulinho' })
            await gestureAt(`n4-${species}${tag}-${g}`, to)
          }
        }
      }
    }),
    // "De vez em quando" (olhar pro lado, orelhas), no dock, em todo bicho
    'n4-vez-em-quando': run(async () => {
      for (const species of await skinIds()) {
        for (const want of ['look', 'ears']) {
          if (want === 'ears' && (species === 'robo' || species === 'neko-retro')) continue
          const settings = withNeko(DOCK, { species, gestures: 'all' })
          await dockLoad({ settings })
          await idleAt(`n4-${species}-${want === 'look' ? 'olhar' : 'orelhas'}`, want, settings)
        }
      }
    }),
    // Pendurado e sentado (26 px, sem enfeites): tremida, pulinho e orelhas no pico, com a região da janela (print do topo e do pé)
    'n4-dinamico': run(async () => {
      for (const species of ['neko', 'raposa', 'robo']) {
        for (const [g, to] of [['tremida', 'limit'], ['pulinho', 'done']]) {
          await load({ settings: withNeko(HANG, { species, accessories: ACC }) })
          await gestureAt(`n4-${species}-pendurado-${g}`, to)
          const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: VW / 2 - 60, y: 0, width: 120, height: 40, scale: 4 } })
          fs.writeFileSync(path.join(OUT, `n4-${species}-pendurado-${g}-topo.png`), Buffer.from(data, 'base64'))
          await dockLoad({ settings: withNeko(SIT, { species, accessories: ACC }) })
          await gestureAt(`n4-${species}-sentado-${g}`, to)
          await shotBottom(`n4-${species}-sentado-${g}-pe`, 60)
        }
        if (species !== 'robo') {
          const settings = withNeko(HANG, { species, gestures: 'all' })
          await load({ settings })
          await idleAt(`n4-${species}-pendurado-orelhas`, 'ears', settings)
        }
      }
    }),
    // 240 Hz: fechado, pendurado, sentado e dock com "Também de vez em quando" (o pior caso): nada infinito, 0 rAF em 5 s, um
    // timer longo por Neko da tela; durante um gesto: as animações (todas finitas, ≤ 1 s) e os rAF; depois dele, nada sobra
    'n4-quadros': run(async () => {
      const all = (s) => withNeko(s, { species: 'raposa', gestures: 'all' })
      await load({ settings: all(STRIP) }); await frames('fechado')
      await load({ settings: all(HANG) }); await frames('pendurado')
      await dockLoad({ settings: all(SIT) }); await frames('sentado')
      await dockLoad({ settings: all(DOCK) }); await frames('dock')
      for (const [to, label] of [['done', 'pulinho'], ['waiting', 'inclina'], ['limit', 'tremida']]) {
        await dockLoad({ settings: all(DOCK) })
        await sleep(300)
        const r0 = await evaluate('window.__raf')
        await mood(to)
        await sleep(120)
        const during = await evaluate(`document.getAnimations().filter((a) => a.playState === 'running').map((a) => { const t = a.effect.getComputedTiming(); return (a.animationName || a.constructor.name) + ':' + t.iterations + 'x' + Math.round(t.duration) + 'ms' })`)
        await sleep(1300)
        const r1 = await evaluate('window.__raf')
        const left = await evaluate(`[document.getAnimations().filter((a) => String(a.animationName).startsWith('neko-')).length, document.querySelectorAll('[class*="neko-gesture-"]').length]`)
        console.log(`  gesto ${label}: rodando=${JSON.stringify(during)} raf=${r1 - r0} depois: animações-neko=${left[0]} classes=${left[1]}`)
      }
    }),
    // Pausas: Nenhum, Só nos eventos (sem "de vez em quando"), Modo Jogo, menos movimento, arrasto e painel aberto: nenhum gesto
    'n4-pausas': run(async () => {
      const seen = async (label, fn, settings = withNeko(DOCK, { gestures: 'all' })) => {
        await dockLoad({ settings })
        await evaluate('window.__gestures = []')
        await fn()
        await sleep(400)
        const timersBefore = await evaluate('window.__long.size')
        await sleep(3000) // com __fast desde o início, o "de vez em quando" vem a cada 0,3–0,6 s
        await mood('done'); await sleep(900)
        console.log(`  ${label}: gestos=${JSON.stringify(await evaluate('window.__gestures'))} timers-longos=${timersBefore}`)
      }
      await seen('controle (Também de vez em quando, sem pausa)', async () => {})
      await seen('Só nos eventos', async () => {}, withNeko(DOCK, { gestures: 'events' }))
      await seen('Nenhum', async () => {}, withNeko(DOCK, { gestures: 'none' }))
      await seen('Modo Jogo', async () => { await host({ type: 'game', on: true }); await sleep(300) })
      await seen('menos movimento', async () => { await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await sleep(300) })
      await call('Emulation.setEmulatedMedia', { features: [] })
      await seen('arrastando', async () => { await host({ type: 'placement', ...DOCK_PLACEMENT, dragging: true }) })
      await seen('painel aberto', async () => {
        // no dock o painel abre parando o mouse no Neko de baixo
        const r = await evaluate(`(() => { const b = document.querySelector(${JSON.stringify(NEKO)}).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
        await mouse('mouseMoved', r[0], r[1]); await sleep(900)
        console.log('    painel aberto:', await evaluate(`!!document.querySelector('.notch[data-open="true"]')`))
      })
    }, true),
    // Ajustes › Neko › Aparência: a linha "Gestos" (3 opções), salvar "Também de vez em quando" e a busca achando "gestos"
    'n4-ajustes': run(async () => {
      await load({ settings: withNeko(STRIP) })
      await click(VW / 2, 15, 'right'); await sleep(500); await clickText('Ajustes'); await sleep(500)
      await clickText('Neko'); await sleep(400); await clickText('Aparência'); await sleep(400)
      await evaluate(`document.head.insertAdjacentHTML('beforeend', '<style>*, *::before, *::after { animation: none !important; transition: none !important }</style>')`)
      await ctx.shot('n4-ajustes-aparencia', 400); await clipCheck()
      // a aba rola: a linha Gestos fica no fim
      await evaluate(`document.querySelector('[data-setting="neko.gestures"]').scrollIntoView({ block: 'nearest' })`); await sleep(200)
      await ctx.shot('n4-ajustes-aparencia-rolada', 400)
      const row = await evaluate(`(() => { const r = document.querySelector('[data-setting="neko.gestures"]'); if (!r) return null; const b = r.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), labels: [...r.querySelectorAll('button')].map((x) => [x.textContent.trim(), x.scrollWidth > x.clientWidth + 1]) } })()`)
      console.log('  linha Gestos:', JSON.stringify(row))
      await evaluate('window.__sent = []')
      await evaluate(`[...document.querySelectorAll('[data-setting="neko.gestures"] button')].find((b) => b.textContent.trim().startsWith('Também')).click()`)
      await sleep(300)
      const saved = await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').map((m) => m.neko && m.neko.gestures)`)
      console.log('  salvo:', JSON.stringify(saved))
      await ctx.shot('n4-ajustes-aparencia-todos', 400)
      // busca: "gestos" acha "Gestos do Neko" e leva à aba Aparência
      await clickText('Geral'); await sleep(300)
      const input = await evaluate(`(() => { const i = document.querySelector('input[type="search"], input[placeholder*="Buscar"], input[placeholder*="buscar"]'); if (!i) return null; const b = i.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
      if (input) {
        await click(input[0], input[1]); await sleep(200)
        await call('Input.insertText', { text: 'gestos' }); await sleep(400)
        await ctx.shot('n4-ajustes-busca', 400)
        const hit = await evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Gestos do Neko'))`)
        console.log('  busca acha "Gestos do Neko":', !!hit)
        await clickText('Gestos do Neko'); await sleep(700)
        console.log('  depois do clique, linha Gestos na tela:', await evaluate(`!!document.querySelector('[data-setting="neko.gestures"]')`))
        await ctx.shot('n4-ajustes-busca-aberta', 400)
      } else console.log('  campo de busca não achado')
    }),
    // Modo Notch: Focado → Feliz abre o cartão de "terminou" por cima da pílula; quando ele some (7 s), a pílula volta e pula
    'n4-volta': run(async () => {
      await load({ settings: withNeko(STRIP), from: 'working' })
      await evaluate('window.__gestures = []')
      // a mesma sessão passa de trabalhando para pronto: abre o cartão de "terminou"
      await host({ type: 'claude', requests: [], limit: null, sessions: [sess('w1', 'pronto', { fim: at(1000), atualizado: at(1000), resumo: 'Terminei' })] })
      await sleep(1500)
      const during = await evaluate(`[!!document.querySelector(${JSON.stringify(NEKO)}), JSON.stringify(window.__gestures)]`)
      { const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: VW / 2 - 250, y: 0, width: 500, height: 80, scale: 1.5 } }); fs.writeFileSync(path.join(OUT, 'n4-volta-cartao.png'), Buffer.from(data, 'base64')) }
      await sleep(7000)
      { const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: VW / 2 - 250, y: 0, width: 500, height: 80, scale: 1.5 } }); fs.writeFileSync(path.join(OUT, 'n4-volta-depois.png'), Buffer.from(data, 'base64')) }
      console.log(`  cartão aberto: neko-na-tela=${during[0]} gestos=${during[1]}; depois que o cartão some: gestos=${JSON.stringify(await evaluate('window.__gestures'))}`)
    }),

    // ---------- N6 · Mais gestos (leva 1): uma cena por gesto ----------

    // Espreguiçar: o Gustavo volta ao note. (a) janela escondida por 11 min e à vista de novo; (b) 31 min sem mexer no notch e o mouse
    // chega; controles: janela escondida só 5 min, "Só nos eventos". O relógio da página anda de uma vez (Date.now trocado)
    'n6-espreguicar': run(async () => {
      const awayThenBack = (minutes) => evaluate(`(() => {
        const base = Date.now();
        window.__hidden = true;
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hidden });
        document.dispatchEvent(new Event('visibilitychange'));
        Date.now = () => base + ${minutes} * 60000;
        window.__hidden = false;
        document.dispatchEvent(new Event('visibilitychange'));
      })()`)
      const idleThenMouse = (minutes) => evaluate(`(() => { const base = Date.now(); Date.now = () => base + ${minutes} * 60000; document.dispatchEvent(new Event('pointermove')) })()`)
      for (const species of await skinIds()) {
        for (const [tag, accessories] of [['', {}], ['-enfeites', ACC]]) {
          await dockLoad({ settings: withNeko(DOCK, { species, accessories, gestures: 'all' }) })
          await evaluate('window.__hold = true; window.__gestures = []')
          await crop(`n6-${species}${tag}-espreguicar-antes`, { zoom: false })
          await awayThenBack(11)
          if (await waitPeak('neko-stretch')) await crop(`n6-${species}${tag}-espreguicar`)
          else console.log(`  ${species}${tag}: espreguiçar não apareceu`)
        }
      }
      const control = async (label, settings, trigger) => {
        await dockLoad({ settings })
        await evaluate('window.__hold = true; window.__gestures = []')
        await trigger()
        await sleep(2500)
        console.log(`  ${label}: gestos=${JSON.stringify(await evaluate('window.__gestures'))}`)
      }
      const ALL = withNeko(DOCK, { gestures: 'all' })
      await control('controle: 11 min escondida (deve espreguiçar)', ALL, () => awayThenBack(11))
      await control('janela escondida só 5 min (não)', ALL, () => awayThenBack(5))
      await control('31 min parado e o mouse chega (deve espreguiçar)', ALL, () => idleThenMouse(31))
      await control('29 min parado e o mouse chega (não)', ALL, () => idleThenMouse(29))
      await control('Só nos eventos, 11 min escondida (não)', withNeko(DOCK, { gestures: 'events' }), () => awayThenBack(11))
      // devido com o painel aberto: espera e espreguiça quando o painel fecha (até 30 s depois de ficar devido)
      await dockLoad({ settings: ALL })
      await evaluate('window.__hold = false; window.__gestures = []')
      const r = await evaluate(`(() => { const b = document.querySelector(${JSON.stringify(NEKO)}).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
      await mouse('mouseMoved', r[0], r[1]); await sleep(900)
      await awayThenBack(11)
      await sleep(2500)
      const during = await evaluate('JSON.stringify(window.__gestures)')
      await mouse('mouseMoved', 5, VH - 5); await sleep(3500)
      console.log(`  painel aberto e depois fechado: durante=${during} depois=${await evaluate('JSON.stringify(window.__gestures)')} (esperado: nada durante, espreguiçar depois)`)
    }),

    // Cochilo ("Com sono"): entra no humor de madrugada (o relógio da página passa para 03:10 e uma mensagem do host atualiza o relógio
    // lento); os 3 "Z" no pico, no dock com e sem enfeites, pendurado e sentado
    'n6-cochilo': run(async () => {
      const NIGHT = new Date(2026, 11, 8, 3, 10, 0).getTime()
      const toNight = async () => {
        await evaluate(`window.__hold = true; window.__gestures = []; Date.now = () => ${NIGHT}`)
        await mood('idle')
        await sleep(150)
        if (!(await waitPeak('neko-snooze'))) console.log('    (cochilo não apareceu)')
      }
      for (const species of await skinIds()) {
        for (const [tag, accessories] of [['', {}], ['-enfeites', ACC]]) {
          await dockLoad({ settings: withNeko(DOCK, { species, accessories }) })
          await crop(`n6-${species}${tag}-cochilo-antes`, { zoom: false })
          await toNight()
          await crop(`n6-${species}${tag}-cochilo`)
        }
      }
      for (const species of ['neko', 'raposa', 'robo']) {
        await load({ settings: withNeko(HANG, { species }) })
        await toNight()
        await crop(`n6-${species}-pendurado-cochilo`)
        const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: VW / 2 - 60, y: 0, width: 120, height: 40, scale: 4 } })
        fs.writeFileSync(path.join(OUT, `n6-${species}-pendurado-cochilo-topo.png`), Buffer.from(data, 'base64'))
        await dockLoad({ settings: withNeko(SIT, { species }) })
        await toNight()
        await crop(`n6-${species}-sentado-cochilo`)
        await shotBottom(`n6-${species}-sentado-cochilo-pe`, 60)
      }
      // "Só nos eventos" também cochila (é troca de humor); "Nenhum" não
      for (const gestures of ['events', 'none']) {
        await dockLoad({ settings: withNeko(DOCK, { gestures }) })
        await evaluate(`window.__gestures = []; Date.now = () => ${NIGHT}`)
        await mood('idle'); await sleep(1200)
        console.log(`  ${gestures}: gestos=${JSON.stringify(await evaluate('window.__gestures'))}`)
      }
    }),

    // Balançar com a música: Focado + música tocando = fone à vista; o balanço vem a cada 8–12 s (aqui encurtado 100× com __fastSway),
    // para quando a música para e não vem no Modo Jogo. Dois prints por bicho: um lado e o outro (45% e 75% do gesto)
    'n6-balanco': run(async () => {
      const MUSIC = MEDIA.map((m) => ({ ...m, positionAt: DAY }))
      for (const species of await skinIds()) {
        await dockLoad({ settings: withNeko(DOCK, { species, gestures: 'all' }), from: 'working' })
        await evaluate('window.__fastSway = true; window.__hold = true; window.__gestures = []') // antes da música: o timer já nasce curto
        await host({ type: 'media', sessions: MUSIC })
        if (await waitPeak('neko-sway')) {
          await crop(`n6-${species}-balanco-a`)
          await freezeAtPeak({ 'neko-sway': 675 })
          await crop(`n6-${species}-balanco-b`)
        } else console.log(`  ${species}: balanço não apareceu`)
      }
      // para quando a música para; não vem com o Modo Jogo ligado
      await dockLoad({ settings: withNeko(DOCK, { gestures: 'all' }), from: 'working' })
      await evaluate('window.__fastSway = true; window.__gestures = []')
      await host({ type: 'media', sessions: MUSIC })
      await sleep(1500)
      const playing = await evaluate(`window.__gestures.filter((g) => g === 'sway').length`)
      await host({ type: 'media', sessions: [] })
      await sleep(1200) // o que já estava em curso termina
      await evaluate('window.__gestures = []')
      await sleep(2500)
      console.log(`  com música: ${playing} balanços em 1,5 s; depois que a música parou: ${await evaluate(`window.__gestures.filter((g) => g === 'sway').length`)} em 2,5 s (esperado: vários, 0)`)
      await host({ type: 'media', sessions: MUSIC }); await sleep(800)
      await host({ type: 'game', on: true }); await sleep(1200)
      await evaluate('window.__gestures = []')
      await sleep(2500)
      console.log(`  Modo Jogo ligado: ${await evaluate(`window.__gestures.filter((g) => g === 'sway').length`)} balanços em 2,5 s (esperado: 0)`)
      // "Só nos eventos": sem balanço
      await host({ type: 'game', on: false })
      await dockLoad({ settings: withNeko(DOCK, { gestures: 'events' }), from: 'working' })
      await evaluate('window.__fastSway = true; window.__gestures = []')
      await host({ type: 'media', sessions: MUSIC }); await sleep(2500)
      console.log(`  Só nos eventos: ${await evaluate(`window.__gestures.filter((g) => g === 'sway').length`)} balanços em 2,5 s (esperado: 0)`)
    }),

    // Pulinho duplo: o trabalho que terminou durou 5 min 40 s (duplo); prints nos dois picos. Depois, os limites: 1 min 30 s e 1 min 59 s
    // dão o pulinho simples; 2 min exatos dão o duplo (LONG_WORK_MS)
    'n6-pulinho-duplo': run(async () => {
      const done = (inicio) => ({ sessions: [sess('p1', 'pronto', { inicio: at(inicio), fim: at(30000), atualizado: at(30000), resumo: 'Terminei' })], limit: null })
      const finish = (cfg) => host({ type: 'claude', requests: [], ...cfg })
      for (const species of await skinIds()) {
        for (const [tag, accessories] of [['', {}], ['-enfeites', ACC]]) {
          await dockLoad({ settings: withNeko(DOCK, { species, accessories }), from: 'working' })
          await evaluate('window.__hold = true; window.__gestures = []')
          await crop(`n6-${species}${tag}-pulinho-duplo-antes`, { zoom: false })
          await finish(done(400000))
          await sleep(80)
          const paused = await freezeAtPeak()
          await crop(`n6-${species}${tag}-pulinho-duplo-1`)
          await freezeAtPeak({ 'neko-hop2': 558 })
          await crop(`n6-${species}${tag}-pulinho-duplo-2`)
          if (!paused.includes('neko-hop2')) console.log(`    ${species}${tag}: pulinho duplo não rodou (${JSON.stringify(paused)})`)
        }
      }
      const cases = [['5 min 40 (duplo)', done(370000), 'hop2'], ['1 min 30 (simples)', done(120000), 'hop'], ['2 min exatos (duplo)', done(150000), 'hop2'], ['1 min 59 (simples)', done(149000), 'hop']]
      for (const [label, cfg, want] of cases) {
        await dockLoad({ settings: withNeko(DOCK), from: 'working' })
        await evaluate('window.__gestures = []')
        await finish(cfg)
        await sleep(1200)
        const seen = await evaluate('JSON.stringify(window.__gestures)')
        console.log(`  ${label}: ${seen} (esperado ${want})`)
      }
    }),

    // 240 Hz: com o fone à vista (balanço armado), o espreguiçar e os gestos de vez em quando ligados, no dock, pendurado e sentado:
    // nada infinito e 0 rAF em 5 s; durante o espreguiçar, o cochilo e o balanço: só animações finitas e 0 rAF; depois, nada sobra
    'n6-quadros': run(async () => {
      const all = (s) => withNeko(s, { species: 'raposa', gestures: 'all' })
      const MUSIC = MEDIA.map((m) => ({ ...m, positionAt: DAY }))
      await dockLoad({ settings: all(DOCK), from: 'working' })
      await host({ type: 'media', sessions: MUSIC })
      await frames('dock com música (balanço armado)')
      await load({ settings: all(HANG) }); await frames('pendurado')
      await dockLoad({ settings: all(SIT) }); await frames('sentado')
      const during = async (label, trigger, wait = 300) => {
        await dockLoad({ settings: all(DOCK) })
        await sleep(300)
        const r0 = await evaluate('window.__raf')
        await trigger()
        await sleep(wait)
        const running = await evaluate(`document.getAnimations().filter((a) => a.playState === 'running').map((a) => { const t = a.effect.getComputedTiming(); return (a.animationName || a.constructor.name) + ':' + t.iterations + 'x' + Math.round(t.duration) + 'ms' })`)
        await sleep(1500)
        const r1 = await evaluate('window.__raf')
        const left = await evaluate(`[document.getAnimations().filter((a) => String(a.animationName).startsWith('neko-')).length, document.querySelectorAll('[class*="neko-gesture-"]').length]`)
        console.log(`  gesto ${label}: rodando=${JSON.stringify(running)} raf=${r1 - r0} depois: animações-neko=${left[0]} classes=${left[1]}`)
      }
      // (o espreguiçar devido espera 400 ms antes da primeira tentativa)
      await during('espreguiçar', () => evaluate(`(() => { const base = Date.now(); Date.now = () => base + 31 * 60000; document.dispatchEvent(new Event('pointermove')) })()`), 700)
      await during('cochilo', async () => { await evaluate(`Date.now = () => ${new Date(2026, 11, 8, 3, 10, 0).getTime()}`); await mood('idle') })
      await during('pulinho duplo', async () => {
        await mood('working'); await sleep(200)
        await host({ type: 'claude', requests: [], sessions: [sess('p1', 'pronto', { inicio: at(400000), fim: at(30000), atualizado: at(30000), resumo: 'Terminei' })], limit: null })
      })
      await during('balanço', async () => {
        await evaluate('window.__fastSway = true')
        await mood('working')
        await host({ type: 'media', sessions: MUSIC })
      })
    }),
  }
}
