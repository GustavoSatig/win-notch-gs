// Cena do Celular › Fechar apps do PC (parte 5): os ícones dos apps na tela "Abertos" do celular. PREVIEW_SLOT=116 (qualquer slot livre serve).
//   celular-abertos-icones   ícone de 32 px à esquerda do nome (buscado com o Bearer, URL de blob), letra inicial num quadrado neutro quando o ícone falta,
//                            no máximo 2 buscas ao mesmo tempo, cada id uma vez, nada pedido com a aba fechada nem no Modo Jogo, URLs de blob revogadas ao sair
// PWA de verdade, ponte real numa porta aleatória de 127.0.0.1, host falso que responde `running.list` e `running.icon` (PNG inventado, gerado aqui).
// Dados inventados (maquina.falsa.ts.net, dono@example.com). Precisa do build da PWA (ui\dist\phone). Recebe os ajudantes de tools/preview.mjs.
import { createRequire } from 'node:module'
import os from 'node:os'
import net from 'node:net'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, click, sleep } = ctx
  const require = createRequire(import.meta.url)
  const HERE = path.dirname(fileURLToPath(import.meta.url))
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
  const hid = (n) => n.toString(16).padStart(12, 'a')

  // PNG de 32 px inventado (cor de fundo + quadrado claro no meio), sem nenhum arquivo do PC
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type), data])
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
    return Buffer.concat([len, body, crc])
  }
  const fakePng = ([r, g, b]) => {
    const w = 32
    const rows = []
    for (let y = 0; y < w; y++) {
      const row = Buffer.alloc(1 + w * 4)
      for (let x = 0; x < w; x++) {
        const inner = x >= 9 && x < 23 && y >= 9 && y < 23
        row.set(inner ? [255, 255, 255, 255] : [r, g, b, 255], 1 + x * 4)
      }
      rows.push(row)
    }
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(w, 4); ihdr.set([8, 6, 0, 0, 0], 8)
    return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))])
  }

  /** Uma linha de `running.list` do host (campos em português). `color` = ícone que o host dá; sem `color` o host não tem ícone (falha) */
  const row = (n, nome, over = {}) => ({ id: hid(n), nome, janelas: 1, fechando: false, forcar: false, onde: 'janela', processos: 1, ramMb: 50, estado: null, soFechar: false, ...over })
  const baseApps = () => [
    row(1, 'Bloco de Notas', { ramMb: 12, color: [60, 140, 220] }),
    row(2, 'Calculadora', { ramMb: 30, color: [90, 90, 100] }),
    row(3, 'Configurações', { janelas: 2, processos: 3, ramMb: 320 }), // o host não tem o ícone: fica a letra "C"
    row(4, 'Steam', { janelas: 2, processos: 9, ramMb: 410, color: [30, 50, 80] }),
    row(5, 'Discord', { janelas: 0, onde: 'bandeja', processos: 6, ramMb: 520 }), // sem ícone: letra "D"
    row(6, 'WhatsApp', { janelas: 0, onde: 'bandeja', processos: 4, ramMb: 180, color: [40, 170, 90] }),
    row(7, 'Atualizador de drivers', { janelas: 0, onde: 'fundo', processos: 2, ramMb: 140, color: [200, 120, 40] }),
    row(8, 'Sincronizador de nuvem', { janelas: 0, onde: 'fundo', processos: 1, ramMb: 90 }),
    row(9, 'Serviço de impressão', { janelas: 0, onde: 'fundo', processos: 1, ramMb: 21, color: [150, 60, 150] }),
  ]

  /** Ponte de verdade + host falso (estado, lista de abertos e ícones). `opts.running` = linhas do host; `game.on` = Modo Jogo */
  async function bootBridge(opts) {
    const dist = path.join(HERE, '..', '..', 'dist', 'phone')
    if (!fs.existsSync(path.join(dist, 'index.html'))) return null
    const { startBridge } = require('../../../phone/server.js')
    const { phonePaths } = require('../../../phone/paths.js')
    const { sha256, newCode } = require('../../../phone/auth.js')
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-abertos-icones-'))
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist })
    for (const dir of [paths.claude, paths.apiRequests, paths.apiAnswers, paths.usage]) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(paths.heartbeat, '')
    const beat = setInterval(() => fs.writeFileSync(paths.heartbeat, ''), 1000)
    const iconAsks = [] // pedidos de ícone que chegaram ao host (só id)
    const iconFailed = new Set() // ids para os quais o host respondeu "falhou" (sem ícone: a ponte não guarda a falha)
    const timers = []
    const game = { on: false }
    const pc = { cpu: 17, ram: 52, bateria: { pct: 81, tomada: true, carregando: true }, volume: 35, mudo: false, microfoneMudo: false, energia: null, avell: null, jogoOcupado: false, energiaPendente: null }
    const running = opts.running
    const answerLater = (name, req, answer, ms) => timers.push(setTimeout(() => {
      const id = name.slice(0, -5)
      try {
        fs.writeFileSync(path.join(paths.apiAnswers, id + '.tmp'), JSON.stringify({ formato: 1, id, ...answer }))
        fs.renameSync(path.join(paths.apiAnswers, id + '.tmp'), path.join(paths.apiAnswers, id + '.json'))
      } catch { /* a ponte já saiu */ }
    }, ms))
    const hostTimer = setInterval(() => {
      try {
        for (const name of fs.readdirSync(paths.apiRequests).filter((n) => n.endsWith('.json'))) {
          const file = path.join(paths.apiRequests, name)
          const req = JSON.parse(fs.readFileSync(file, 'utf8'))
          fs.rmSync(file, { force: true })
          const answer = { ok: true, erro: null, resultado: null }
          let delay = 0
          if (req.acao === 'state.get') answer.resultado = pc
          else if (req.acao === 'apps.list') answer.resultado = { fixados: [], apps: [] }
          else if (req.acao === 'running.list') {
            if (game.on) { answer.ok = false; answer.erro = 'jogo' }
            else answer.resultado = { apps: running.map(({ color, ...shown }) => shown), protegidos: 0 }
          } else if (req.acao === 'running.icon') {
            iconAsks.push(req.valor)
            delay = 300 // devagar de propósito: dá para ver quantas buscas andam juntas
            const r = running.find((x) => x.id === req.valor)
            if (game.on) { answer.ok = false; answer.erro = 'jogo' }
            else if (!r || !r.color) { answer.ok = false; answer.erro = 'falhou'; iconFailed.add(req.valor) }
            else answer.resultado = { png: fakePng(r.color).toString('base64') }
          }
          answerLater(name, req, answer, delay)
        }
      } catch { /* a próxima volta tenta de novo */ }
    }, 30)
    const port = await freePort()
    const status = JSON.stringify({ BackendState: 'Running', Self: { UserID: 1, DNSName: 'maquina.falsa.ts.net.' }, User: { 1: { LoginName: 'dono@example.com' } } })
    const exec = async (_e, args) => ({ stdout: args.join(' ') === 'status --json' ? status : JSON.stringify({ Web: { x: { Handlers: { '/': { Proxy: `http://127.0.0.1:${port}` } } } } }) })
    const bridge = await startBridge({ paths, port, exec, exe: 'falso', onExit: () => {}, tickMs: 100, stateCacheMs: 300, actionWaitMs: 1500 })
    await bridge.refreshTailscale()
    await call('Network.enable')
    await call('Network.setExtraHTTPHeaders', { headers: { 'Tailscale-User-Login': 'dono@example.com' } })
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true })
    const code = newCode()
    fs.writeFileSync(path.join(paths.requests, 'p.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 120000 }))
    await sleep(400)
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/#parear=${code}` }); await sleep(900)
    return {
      iconAsks,
      iconFailed,
      game,
      port,
      stop: async () => {
        clearInterval(beat); clearInterval(hostTimer); timers.forEach(clearTimeout)
        await call('Network.setExtraHTTPHeaders', { headers: {} })
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
        bridge.stop()
        fs.rmSync(base, { recursive: true, force: true })
      },
    }
  }

  const pageText = () => evaluate('document.body.innerText')
  const until = async (fn, ms = 8000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { if (await fn()) return true; await sleep(120) }
    return false
  }
  const fullShot = async (name) => {
    const h = await evaluate('Math.ceil(document.documentElement.scrollHeight)')
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: h, deviceScaleFactor: 2, mobile: true }); await sleep(250)
    await call('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64')))
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true }); await sleep(150)
  }
  const goTab = async (label) => { await evaluate(`(() => { const b = [...document.querySelectorAll('nav[aria-label="Seções do note"] button')].find((e) => e.textContent.includes(${JSON.stringify(label)})); if (b) b.click() })()`); await sleep(250) }
  const btnFind = (label) => `(() => [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === ${JSON.stringify(label)} && e.getBoundingClientRect().width))()`
  const showButton = async (find) => { for (const t of [null, 'Agora', 'Controle', 'Apps', 'Tela', 'Energia']) { if (t) await goTab(t); if (await evaluate(`!!${find}`)) return true } return false }
  const tapAt = async (find, label) => {
    let state = null
    await until(async () => {
      state = await evaluate(`(() => { const b = ${find}; if (!b) return null; b.scrollIntoView({ block: 'center' }); return b.disabled ? 'desligado' : 'ligado' })()`)
      return state === 'ligado' || state === null
    }, 3000)
    if (state !== 'ligado') { console.log('  botão', state ?? 'não achado', ':', label); return false }
    await sleep(200)
    const at = await evaluate(`(() => { const r = ${find}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    await click(at[0], at[1])
    return true
  }
  const tap = async (label) => { const find = btnFind(label); await showButton(find); return tapAt(find, label) }
  const noOverflow = () => evaluate('document.documentElement.scrollWidth <= window.innerWidth')
  const hasButton = (label) => evaluate(`!!${btnFind(label)}`)

  /** Conta os `fetch` de ícone no navegador (endereço, cabeçalho Authorization e quantos andam juntos) */
  const spyIcons = () => evaluate(`(() => {
    window.__ic = { urls: [], bearer: [], open: 0, max: 0 }
    const orig = window.fetch
    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : input.url
      if (url.includes('/api/running/icon')) {
        const h = (init && init.headers) || {}
        window.__ic.urls.push(url); window.__ic.bearer.push(/^Bearer [A-Za-z0-9_-]+$/.test(h.Authorization || ''))
        window.__ic.open++; window.__ic.max = Math.max(window.__ic.max, window.__ic.open)
        return orig.apply(this, arguments).finally(() => { window.__ic.open-- })
      }
      return orig.apply(this, arguments)
    }
  })()`)
  const iconInfo = () => evaluate('JSON.stringify(window.__ic)').then((t) => JSON.parse(t))
  /** Cartão pelo nome: tem <img> de blob de 32 px, ou a letra */
  const cardInfo = (name) => evaluate(`(() => {
    const li = [...document.querySelectorAll('li')].find((l) => l.textContent.includes(${JSON.stringify(name)}))
    if (!li) return null
    const img = li.querySelector('img')
    const first = li.querySelector('span[aria-hidden="true"]')
    return JSON.stringify({ img: !!img, blob: !!img && img.src.startsWith('blob:'), w: img ? img.getBoundingClientRect().width : 0, natural: img ? img.naturalWidth : 0, letter: first ? first.textContent : null })
  })()`).then((t) => (t ? JSON.parse(t) : null))
  const imgCount = () => evaluate('document.querySelectorAll("li img").length')
  const blobImgCount = () => evaluate('document.querySelectorAll("img[src^=\\"blob:\\"]").length')

  async function openRunning(opts) {
    const b = await bootBridge(opts)
    if (!b) { console.log('  dist/phone não existe: rode npm run build'); return null }
    await click(195, 400)
    if (await evaluate(`!!${btnFind('Conectar')}`)) await tap('Conectar')
    await until(async () => /Notch (aberto|fechado)/.test(await pageText()) && /CPU/.test(await pageText()), 10000)
    await spyIcons()
    await goTab('Apps')
    await tap('Abertos')
    return b
  }

  return {
    'celular-abertos-icones': async () => {
      console.log('PWA do celular: ícones dos apps em Abertos (32 px, letra de reserva, fila de 2, nada com a aba fechada)')
      const b = await openRunning({ running: baseApps() })
      if (!b) return
      try {
        await until(async () => /Com janela \(/.test(await pageText()), 10000)
        const loaded = await until(async () => (await imgCount()) >= 4, 12000)
        await sleep(600)
        const notes = await cardInfo('Bloco de Notas')
        console.log('  ícone do Bloco de Notas: <img> de blob, 32 px de largura e imagem de verdade (32 px):', ok(loaded && notes && notes.blob && notes.w === 32 && notes.natural === 32))
        const cfg = await cardInfo('Configurações')
        const dis = await cardInfo('Discord')
        console.log('  sem ícone no host: Configurações com a letra "C" e Discord com "D" (quadrado neutro, sem <img>):', ok(cfg && !cfg.img && cfg.letter === 'C' && dis && !dis.img && dis.letter === 'D'))
        const withImg = await Promise.all(['Bloco de Notas', 'Calculadora', 'Steam', 'WhatsApp'].map(cardInfo))
        console.log('  os 4 apps que o host tem ícone mostram <img> (nenhum com letra):', ok(withImg.every((c) => c && c.blob && !c.letter)))
        const t = await pageText()
        console.log('  a lista não quebra: nomes, contagem e 2 seções iguais:', ok(/Bloco de Notas/.test(t) && /6 apps abertos|9 apps abertos/.test(t) && /Com janela \(4\)/.test(t) && /Na bandeja \(2\)/.test(t)))
        console.log('  segundo plano continua recolhido (nenhum ícone dele pedido ainda):', ok(!/Atualizador de drivers/.test(t) && b.iconAsks.every((id) => [1, 2, 3, 4, 5, 6].map(hid).includes(id))))
        console.log('  sem rolagem para o lado (390 px):', ok(await noOverflow()))
        await fullShot('celular-abertos-icones')

        // quantas buscas andam juntas, de onde vêm e como vão (Bearer no cabeçalho, nunca na URL)
        let ic = await iconInfo()
        console.log('  no máximo 2 buscas de ícone ao mesmo tempo no celular:', ok(ic.max >= 1 && ic.max <= 2), `(máximo visto ${ic.max})`)
        console.log('  todas com Authorization: Bearer (o <img src> direto não mandaria):', ok(ic.bearer.length > 0 && ic.bearer.every(Boolean)))
        console.log('  endereço só com o id (nada de token nem nome):', ok(ic.urls.every((u) => /\/api\/running\/icon\?id=[0-9a-f]{12}$/.test(u))))
        console.log('  cada app uma busca só (6 cartões, 6 buscas):', ok(ic.urls.length === 6 && new Set(ic.urls).size === 6), `(buscas ${ic.urls.length})`)

        // passam duas consultas da lista (4 s cada): nenhum ícone de novo (cache por id nos dois lados)
        await sleep(9000)
        ic = await iconInfo()
        console.log('  depois de 2 consultas da lista, nenhuma busca nova (cache por id):', ok(ic.urls.length === 6 && b.iconAsks.length === 6), `(celular ${ic.urls.length}, host ${b.iconAsks.length})`)

        // abrir o segundo plano pede só os 3 dele
        await tap('Mostrar')
        await until(async () => (await iconInfo()).urls.length >= 9, 6000)
        await sleep(700)
        ic = await iconInfo()
        const bg = await Promise.all(['Atualizador de drivers', 'Sincronizador de nuvem', 'Serviço de impressão'].map(cardInfo))
        console.log('  Mostrar o segundo plano: 3 buscas novas; com ícone onde há, e a letra "S" onde o host não tem:', ok(ic.urls.length === 9 && bg[0] && bg[0].blob && bg[1] && bg[1].letter === 'S' && !bg[1].img && bg[2] && bg[2].blob))
        await fullShot('celular-abertos-icones-fundo')
        await tap('Ocultar')
        await sleep(300)

        // sair da aba: nada é pedido e as URLs de blob são soltas
        const blobsOn = await blobImgCount()
        await goTab('Controle')
        const before = (await iconInfo()).urls.length
        await sleep(6000)
        console.log('  com a aba Abertos fechada nada pede ícone (nem o host):', ok((await iconInfo()).urls.length === before && b.iconAsks.length === 9), `(celular ${(await iconInfo()).urls.length}, host ${b.iconAsks.length})`)
        console.log('  nenhuma imagem de blob sobra na tela (URLs revogadas):', ok(blobsOn >= 4 && (await blobImgCount()) === 0))
        // voltar: cartões novos, cache da tela vazio, a ponte entrega do cache dela (o host não é perguntado de novo)
        await goTab('Apps')
        await tap('Abertos')
        const back = await until(async () => (await imgCount()) >= 4, 12000)
        await sleep(500)
        console.log('  voltando para Abertos os ícones aparecem de novo:', ok(back))
        // a ponte guarda só ícone que deu certo: os apps COM ícone saem do cache dela; os 2 SEM ícone (Configurações e Discord) o host é perguntado de novo, uma vez cada
        const again = b.iconAsks.slice(9)
        console.log('  a ponte respondeu do cache dela (só os 2 apps sem ícone foram perguntados de novo ao host):', ok(again.length === 2 && again.every((id) => b.iconFailed.has(id))), `(host ${b.iconAsks.length})`)

        // Modo Jogo: aviso, nenhum cartão, nenhuma busca nova; ao desligar a lista volta com os ícones
        const asksBefore = (await iconInfo()).urls.length
        b.game.on = true
        const warned = await until(async () => /Modo Jogo, jogo em tela cheia ou anti-cheat aberto: o notch não mexe em apps agora\./.test(await pageText()), 12000)
        await sleep(5000)
        console.log('  Modo Jogo: aviso, nenhum cartão e nenhuma busca de ícone nova:', ok(warned && (await imgCount()) === 0 && (await iconInfo()).urls.length === asksBefore))
        await fullShot('celular-abertos-icones-jogo')
        b.game.on = false
        console.log('  desligou: a lista e os ícones voltam:', ok(await until(async () => (await imgCount()) >= 4, 14000)))
      } finally {
        await b.stop()
      }
    },
  }
}
