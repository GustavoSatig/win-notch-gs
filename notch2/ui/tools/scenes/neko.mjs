// Cenas do Neko (N1, Neko em dados): os 7 humores no fechado (e com zoom ×4), indicadores, pendurado, sentado, Neko no dock,
// card do painel, Ajustes › Neko (Humores e Aparência) e a contagem de quadros.
// Comparação byte a byte com outro build: NEKO_BASE_DIST=<pasta do dist da base> sobe um servidor numa segunda porta que serve
// a base e depois o build (NOTCH_DIST), no mesmo endereço e no mesmo Edge: de um Edge para outro, ou de um endereço para outro,
// o desenho varia 1 a 7 tons; no mesmo endereço é estável.
// Os prints da base saem com o prefixo base-; no fim de cada cena sai a lista do que ficou diferente.
// Para o print não variar: relógio parado (Date fixo), Math.random = 0.999 (a piscada só vem depois de ~7 s),
// horários relativos ao relógio parado e recortes só do Neko. Prints com o prefixo n-.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
import fs from 'node:fs'
import http from 'node:http'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const ROUNDS = 3 // rodadas da comparação byte a byte

// Maior diferença por canal entre dois PNGs do mesmo tamanho (8 bits, RGB ou RGBA, sem entrelaçar); null = tamanhos diferentes
function pngMaxDiff(fileA, fileB) {
  const decode = (file) => {
    const b = fs.readFileSync(file)
    let p = 8, w = 0, h = 0, bpp = 4
    const idat = []
    while (p < b.length) {
      const len = b.readUInt32BE(p), type = b.toString('ascii', p + 4, p + 8), data = b.subarray(p + 8, p + 8 + len)
      if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bpp = data[9] === 6 ? 4 : 3 }
      if (type === 'IDAT') idat.push(data)
      p += 12 + len
    }
    const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, out = Buffer.alloc(h * stride)
    for (let y = 0; y < h; y++) {
      const f = raw[y * (stride + 1)]
      for (let x = 0; x < stride; x++) {
        const left = x >= bpp ? out[y * stride + x - bpp] : 0, up = y ? out[(y - 1) * stride + x] : 0, corner = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0
        let v = raw[y * (stride + 1) + 1 + x]
        if (f === 1) v += left
        else if (f === 2) v += up
        else if (f === 3) v += (left + up) >> 1
        else if (f === 4) { const q = left + up - corner, pa = Math.abs(q - left), pb = Math.abs(q - up), pc = Math.abs(q - corner); v += pa <= pb && pa <= pc ? left : pb <= pc ? up : corner }
        out[y * stride + x] = v & 255
      }
    }
    return { w, h, px: out }
  }
  const a = decode(fileA), b = decode(fileB)
  if (a.w !== b.w || a.h !== b.h || a.px.length !== b.px.length) return null
  let max = 0
  for (let i = 0; i < a.px.length; i++) max = Math.max(max, Math.abs(a.px[i] - b.px[i]))
  return max
}

export default function scenes(ctx) {
  const { path, OUT, VW, VH, call, evaluate, host, mouse, click, clickText, shot, shotBottom, sleep, hoverOpen, clipCheck } = ctx
  const { SETTINGS, DOCK_SETTINGS, DOCK_PLACEMENT, MEDIA, CONTROLS, SYSTEM, GAMECFG, QUEUE, baseApps, pngIcon } = ctx

  // Endereço: o servidor do preview (NOTCH_DIST) ou, na comparação, o servidor daqui, que serve a pasta da passada
  const PORT = 4317 + Number(process.env.PREVIEW_SLOT || 0) * 10
  const BASE_DIST = process.env.NEKO_BASE_DIST
  const MAIN_DIST = process.env.NOTCH_DIST || fileURLToPath(new URL('../../dist/', import.meta.url))
  const ORIGIN = BASE_DIST ? `http://127.0.0.1:${PORT + 5}/` : `http://127.0.0.1:${PORT}/`
  let serving = BASE_DIST
  if (BASE_DIST) {
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' }
    const server = http.createServer((req, res) => {
      const rel = decodeURIComponent(req.url.split('?')[0])
      const p = path.join(serving, rel === '/' ? 'index.html' : rel)
      fs.readFile(p, (err, data) => {
        if (err) { res.writeHead(404); res.end(); return }
        res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(data)
      })
    }).listen(PORT + 5)
    server.unref() // não segura o node depois que o preview termina
  }

  const DAY = new Date(2026, 11, 7, 14, 48, 0).getTime() // 14:48 (hora local)
  const NIGHT = new Date(2026, 11, 7, 3, 0, 0).getTime() // 03:00: Com sono
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const NO_ALERTS = { usageAlerts: { on: false, levels: [] } }
  const STRIP = { ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, ...NO_ALERTS }
  const HANG = { ...STRIP, variant: { notch: 'neko', dock: 'full' } }
  const SIT = { ...DOCK_SETTINGS, variant: { notch: 'strip', dock: 'neko' }, ...NO_ALERTS }
  const DOCK_FULL = { ...DOCK_SETTINGS, variant: { notch: 'strip', dock: 'full' }, ...NO_ALERTS }

  // Relógio parado, sorteio fixo e contador de requestAnimationFrame, antes dos scripts da página
  let frozen = null
  let now = DAY
  const unfreeze = async () => {
    if (frozen) await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: frozen })
    frozen = null
  }
  const freeze = async (t) => {
    await unfreeze()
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

  const at = (ms) => new Date(now - ms).toISOString()
  const sess = (id, estado, o = {}) => ({ id, estado, projeto: 'note-setup', titulo: 'Sessão ' + id, mensagem: 'Trabalhando no Neko', prompt: 'desenha o neko', inicio: at(120000), atualizado: at(2000), ferramentas: 3, ...o })
  const working = (n, o = {}) => Array.from({ length: n }, (_, i) => sess('w' + i, 'trabalhando', o))
  const usage = (pct) => (pct === null ? [] : [{ versao: 1, fonte: 'claude', nome: 'Claude', atualizado: at(60000), janelas: [{ id: '5h', rotulo: '5 h', uso: pct, volta: at(-3600000) }] }])
  const limit = () => ({ desde: at(60000), volta: at(-7200000) })

  // Uma passada da cena: endereço do build e prefixo dos prints
  let pass = { dist: MAIN_DIST, prefix: '', files: [] }

  // Como o load do preview, no endereço da passada, com os dados do Neko: sessões, música (ou nada), limite e uso
  const nekoLoad = async ({ settings = STRIP, sessions = [], playing = false, lim = null, pct = null, placement = NOTCH_PLACEMENT } = {}) => {
    serving = pass.dist
    await call('Page.navigate', { url: ORIGIN })
    await sleep(700)
    await evaluate(`localStorage.removeItem('notch.focus')`)
    await host({ type: 'hello', version: '0.4.0', webview: 'x', dpi: 1.5 })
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
    await sleep(1200)
  }
  const dockNekoLoad = async ({ settings = DOCK_FULL, ...o } = {}) => {
    await nekoLoad({ settings, placement: DOCK_PLACEMENT, ...o })
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
    for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio', 'beamng']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(700)
  }

  // Prints da passada (com o prefixo)
  const full = async (name, h) => { await shot(pass.prefix + name, h); pass.files.push(name + '.png') }
  const bottom = async (name, h) => { await shotBottom(pass.prefix + name, h); pass.files.push(name + '.png') }
  // Recorte do Neko (com as sombras): normal e com zoom ×4
  const NEKO = 'svg[role="img"][aria-label^="Neko"]'
  const crop = async (name, sel = NEKO, { pad = 6, index = 0, zoom = true } = {}) => {
    const r = await evaluate(`(() => {
      const all = [...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.getBoundingClientRect().width);
      const s = all[${index}]; if (!s) return null;
      const w = s.closest('span.inline-flex') || s; const b = w.getBoundingClientRect();
      return [b.x, b.y, b.width, b.height, s.getAttribute('aria-label')];
    })()`)
    if (!r) { console.log('  ' + pass.prefix + name + ': Neko não achado'); return }
    const clip = { x: Math.max(0, r[0] - pad), y: Math.max(0, r[1] - pad), width: r[2] + pad * 2, height: r[3] + pad * 2 }
    for (const [suffix, scale] of zoom ? [['', 1.5], ['-x4', 6]] : [['', 1.5]]) {
      const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale } })
      fs.writeFileSync(path.join(OUT, pass.prefix + name + suffix + '.png'), Buffer.from(data, 'base64'))
      pass.files.push(name + suffix + '.png')
    }
    if (!pass.prefix) console.log('  ' + name + ':', r[4], Math.round(r[2]) + 'x' + Math.round(r[3]))
  }
  // Sem animação CSS (o card e a prévia dos Ajustes animam em loop): o print fica igual em qualquer momento
  const stopAnimations = async (name) => {
    const list = await evaluate(`document.getAnimations().map((a) => a.animationName || a.transitionProperty || a.constructor.name).sort()`)
    console.log('  ' + (pass.prefix || 'build-') + 'animações em ' + name + ':', JSON.stringify(list))
    await evaluate(`document.head.insertAdjacentHTML('beforeend', '<style id="n-noanim">*, *::before, *::after { animation: none !important; transition: none !important }</style>')`)
    await sleep(100)
  }
  // Quadros: animações infinitas rodando e requestAnimationFrame em 5 s
  const frames = async (name) => {
    await sleep(1000)
    const infinite = await evaluate(`document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations === Infinity).map((a) => a.animationName || a.constructor.name)`)
    const r0 = await evaluate('window.__raf')
    await sleep(5000)
    const r1 = await evaluate('window.__raf')
    console.log(`  ${pass.prefix}quadros ${name}: infinitas=${infinite.length}${infinite.length ? ' ' + JSON.stringify(infinite) : ''} raf5s=${r1 - r0}`)
  }

  // Roda a cena com o relógio parado na base (se houver) e no build, e compara os prints byte a byte
  let warm = false
  const scene = (fn, t = DAY) => async () => {
    await freeze(t)
    try {
      // primeira carga do Edge fica diferente das outras: aquece os dois endereços antes
      if (!warm) {
        for (const dist of [BASE_DIST, MAIN_DIST].filter(Boolean)) { pass = { dist, prefix: '', files: [] }; await nekoLoad({}) }
        warm = true
      }
      if (!BASE_DIST) {
        pass = { dist: MAIN_DIST, prefix: '', files: [] }
        await fn()
        return
      }
      // Rodada 1: base- e build; rodadas 2 e 3 (r2-, r3-) só se algum print ficou diferente.
      // Diferença de verdade se repete a cada carga; o ruído do Edge (1 a 7 tons) não: vale igual em qualquer rodada
      let files = []
      const equal = new Set()
      const worst = new Map()
      for (let round = 1; round <= ROUNDS; round++) {
        const tag = round === 1 ? '' : `r${round}-`
        for (const [dist, prefix] of [[BASE_DIST, tag + 'base-'], [MAIN_DIST, tag]]) {
          pass = { dist, prefix, files: [] }
          await fn()
        }
        if (round === 1) files = pass.files
        if (!files.length) break // cena sem prints (quadros)
        for (const f of files) {
          if (equal.has(f)) continue
          const a = path.join(OUT, tag + 'base-' + f), b = path.join(OUT, tag + f)
          if (!fs.existsSync(a) || !fs.existsSync(b)) { worst.set(f, 'só num dos builds'); continue }
          if (fs.readFileSync(a).equals(fs.readFileSync(b))) equal.add(f)
          else worst.set(f, pngMaxDiff(a, b) ?? 'tamanho diferente')
        }
        if (equal.size === files.length) {
          console.log(`  byte a byte: ${files.length}/${files.length} iguais (rodada ${round})`)
          break
        }
        if (round === ROUNDS) {
          const diff = files.filter((f) => !equal.has(f)).map((f) => `${f} (maior diferença ${worst.get(f) ?? '?'})`)
          console.log(`  byte a byte: ${equal.size}/${files.length} iguais em ${ROUNDS} rodadas · diferentes: ${diff.join(', ')}`)
        }
      }
    } finally {
      await unfreeze()
    }
  }

  return {
    // Os 7 humores no notch fechado (faixa), com recorte e zoom ×4
    'neko-humores': scene(async () => {
      const cases = [
        ['idle', {}],
        ['working', { sessions: working(1) }],
        ['waiting', { sessions: [sess('e1', 'esperando')] }],
        ['done', { sessions: [sess('p1', 'pronto', { fim: at(60000), atualizado: at(60000), resumo: 'Terminei o desenho' })] }],
        ['tired', { pct: 85 }],
        ['limit', { lim: limit() }],
      ]
      for (const [mood, o] of cases) {
        await nekoLoad(o)
        await full('n1-humor-' + mood, 60)
        await crop('n1-humor-' + mood + '-neko')
      }
    }),
    'neko-humor-sono': scene(async () => {
      await nekoLoad({})
      await full('n1-humor-sleepy', 60)
      await crop('n1-humor-sleepy-neko')
    }, NIGHT),
    // Indicadores no fechado: óculos, fone, mouse, sombras 1 a 3, gota (Cansado) e raiva (Bravo)
    'neko-indicadores': scene(async () => {
      const cases = [
        ['oculos', { sessions: working(1) }],
        ['fone', { sessions: working(1), playing: true }],
        ['mouse', { sessions: working(1, { atividade: { tipo: 'computador', texto: 'Clicando no navegador' } }) }],
        ['sombra1', { sessions: working(2) }],
        ['sombra2', { sessions: working(3) }],
        ['sombra3', { sessions: working(4), playing: true }],
        ['gota', { pct: 90 }],
        ['raiva', { lim: limit() }],
        ['tudo', { sessions: working(3, { atividade: { tipo: 'computador', texto: 'Clicando' } }), playing: true, pct: 85 }],
      ]
      for (const [name, o] of cases) {
        await nekoLoad(o)
        await full('n2-ind-' + name, 60)
        await crop('n2-ind-' + name + '-neko')
      }
    }),
    // Notch · Neko: pendurado de cabeça pra baixo (De boa, Bravo; Com sono na outra cena)
    'neko-pendurado': scene(async () => {
      await nekoLoad({ settings: HANG })
      await sleep(600); await full('n3-pendurado-idle', 60); await crop('n3-pendurado-idle-neko')
      await nekoLoad({ settings: HANG, lim: limit() })
      await sleep(600); await full('n3-pendurado-limit', 60); await crop('n3-pendurado-limit-neko')
    }),
    'neko-pendurado-sono': scene(async () => {
      await nekoLoad({ settings: HANG })
      await sleep(600); await full('n3-pendurado-sleepy', 60); await crop('n3-pendurado-sleepy-neko')
    }, NIGHT),
    // Dock · Neko: sentado na borda de baixo (parado e com o Claude trabalhando)
    'neko-sentado': scene(async () => {
      await dockNekoLoad({ settings: SIT })
      await sleep(600); await bottom('n4-sentado-idle', 80); await crop('n4-sentado-idle-neko')
      await dockNekoLoad({ settings: SIT, sessions: working(1) })
      await sleep(600); await bottom('n4-sentado-working', 80); await crop('n4-sentado-working-neko')
    }),
    // Dock · Completo: o Neko na zona do painel
    'neko-dock': scene(async () => {
      await dockNekoLoad({})
      await bottom('n5-dock-idle', 80); await crop('n5-dock-idle-neko')
      await dockNekoLoad({ sessions: working(2), playing: true })
      await bottom('n5-dock-working', 80); await crop('n5-dock-working-neko')
      await dockNekoLoad({ pct: 85 })
      await bottom('n5-dock-tired', 80); await crop('n5-dock-tired-neko')
    }),
    // Painel aberto: card do humor (34 px, animado: o print é sem animação)
    'neko-card': scene(async () => {
      await nekoLoad({ sessions: working(2), playing: true })
      await hoverOpen(); await sleep(400)
      await stopAnimations('card')
      await full('n6-card-painel', 330)
      await crop('n6-card-neko')
    }),
    // Ajustes › Neko: aba Humores (a faixa dos 7 humores em 22 px e a prévia em 44 px) e aba Aparência
    'neko-ajustes': scene(async () => {
      await nekoLoad({})
      await click(VW / 2, 15, 'right'); await sleep(500); await clickText('Ajustes'); await sleep(500)
      await clickText('Neko'); await sleep(400)
      await stopAnimations('ajustes')
      // recortes antes do print inteiro: tudo antes da primeira piscada (~7 s depois de abrir)
      for (let i = 0; i < 7; i++) await crop('n7-ajustes-faixa-' + i, '[data-setting="neko.moods"] ' + NEKO, { index: i, pad: 3, zoom: false })
      await crop('n7-ajustes-previa', NEKO.replace(']', '][width="44"]'), { zoom: false })
      await full('n7-ajustes-neko', 330); await clipCheck()
      // aba Aparência (só existe a partir da N1)
      const look = await evaluate(`!![...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Aparência')`)
      if (look) {
        await clickText('Aparência'); await sleep(300)
        await full('n7b-ajustes-aparencia', 330); await clipCheck()
        await clickText('Humores'); await sleep(300)
      }
    }),
    // Quadros a 240 Hz: nada infinito e nenhum requestAnimationFrame parado (fechado, pendurado, sentado, dock)
    'neko-quadros': scene(async () => {
      await nekoLoad({ sessions: working(3), playing: true, pct: 85 }); await frames('fechado')
      await nekoLoad({ settings: HANG }); await frames('pendurado')
      await dockNekoLoad({ settings: SIT }); await frames('sentado')
      await dockNekoLoad({ sessions: working(2), playing: true }); await frames('dock')
    }),
  }
}
