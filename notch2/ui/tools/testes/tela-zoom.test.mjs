// Celular › Zoom nítido na tela (parte 4): o pedaço à vista (visibleRegion), quando pedir outro (needsNewRegion), onde ele fica (regionBox), o registro JPGR da corrente,
// o POST /api/screen/view (screenView) e o hook que junta tudo sem tocar no armazenamento. Sem rede de verdade. Rodar (em notch2/ui): node --test tools/testes/tela-zoom.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const lg = await import('../../src/phone/screen-logic.ts')
const st = await import('../../src/phone/screen-stream.ts')
const api = await import('../../src/phone/screen-api.ts')

const BOX = { w: 1000, h: 600 }
const SHOWN = { w: 1000, h: 562.5 } // quadro 16:9 numa caixa um pouco mais alta
const near = (a, b, eps = 0.0006) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`)
const inside = (r) => r.x >= 0 && r.y >= 0 && r.w >= lg.SHARP_MIN && r.h >= lg.SHARP_MIN && r.x + r.w <= 1 + 1e-9 && r.y + r.h <= 1 + 1e-9

test('visibleRegion: abaixo de 1,5× é null (o quadro inteiro basta)', () => {
  assert.equal(lg.visibleRegion(lg.FIT, BOX, SHOWN), null)
  assert.equal(lg.visibleRegion({ zoom: 1.49, x: 0, y: 0 }, BOX, SHOWN), null)
  assert.ok(lg.visibleRegion({ zoom: 1.5, x: 0, y: 0 }, BOX, SHOWN))
  assert.equal(lg.visibleRegion({ zoom: 2, x: 0, y: 0 }, { w: 0, h: 0 }, SHOWN), null)
  assert.equal(lg.visibleRegion({ zoom: NaN, x: 0, y: 0 }, BOX, SHOWN), null)
})

test('visibleRegion: zoom 2× no centro = a metade do meio do quadro mais 10% de cada lado', () => {
  const r = lg.visibleRegion({ zoom: 2, x: 0, y: 0 }, BOX, SHOWN)
  // à vista: u de 0,25 a 0,75 (largura 0,5); com 10% de margem de cada lado, 0,2 a 0,8
  near(r.x, 0.2)
  near(r.w, 0.6)
  // v: a caixa é mais alta que o quadro (letterbox de 18,75 px): à vista de 0,2333 a 0,7667 (altura 0,5333), margem de 0,0533
  near(r.y, 0.2333 - 0.0533)
  near(r.h, 0.5333 + 2 * 0.0533)
  assert.ok(inside(r))
})

test('visibleRegion: arrastar a imagem desloca o pedaço e ele nunca sai do quadro (cantos)', () => {
  // imagem empurrada ao máximo para a direita e para baixo = o canto de cima à esquerda do quadro à vista
  const tl = lg.visibleRegion({ zoom: 2, x: 500, y: 300 }, BOX, SHOWN)
  near(tl.x, 0)
  near(tl.y, 0)
  assert.ok(inside(tl))
  const br = lg.visibleRegion({ zoom: 2, x: -500, y: -300 }, BOX, SHOWN)
  near(br.x + br.w, 1)
  near(br.y + br.h, 1)
  assert.ok(inside(br))
  // dentro do limite: meio caminho
  const mid = lg.visibleRegion({ zoom: 2, x: 250, y: 0 }, BOX, SHOWN)
  near(mid.x, 0.075)
  near(mid.w, 0.6)
})

test('visibleRegion: zoom 4× dá um pedaço pequeno e a conta bate com pointToFrame (o centro da caixa está dentro do pedaço)', () => {
  for (const view of [{ zoom: 4, x: 0, y: 0 }, { zoom: 3, x: 120, y: -40 }, { zoom: 2.2, x: -300, y: 100 }, { zoom: 1.5, x: 10, y: 10 }]) {
    const r = lg.visibleRegion(view, BOX, SHOWN)
    assert.ok(r && inside(r), JSON.stringify(view))
    for (const p of [{ x: 500, y: 300 }, { x: 5, y: 5 }, { x: 995, y: 595 }]) {
      const f = lg.pointToFrame(p, view, BOX, SHOWN)
      if (!f) continue // letterbox
      assert.ok(f.x >= r.x - 0.002 && f.x <= r.x + r.w + 0.002 && f.y >= r.y - 0.002 && f.y <= r.y + r.h + 0.002, `${JSON.stringify(view)} ${JSON.stringify(p)} fora de ${JSON.stringify(r)}`)
    }
  }
  const four = lg.visibleRegion({ zoom: 4, x: 0, y: 0 }, BOX, SHOWN)
  assert.ok(four.w < 0.35 && four.h < 0.35, 'a 4× o pedaço é bem menor que o quadro')
})

test('visibleRegion: o pedido sempre cabe no que a ponte aceita (w e h >= 0,05, x + w <= 1) em qualquer enquadramento', () => {
  for (let zoom = 1.5; zoom <= 4.001; zoom += 0.25) {
    for (const fx of [-1, -0.37, 0, 0.5, 1]) {
      for (const fy of [-1, 0, 0.8, 1]) {
        const lim = { x: lg.panLimit(zoom, BOX.w, SHOWN.w), y: lg.panLimit(zoom, BOX.h, SHOWN.h) }
        const r = lg.visibleRegion({ zoom, x: fx * lim.x, y: fy * lim.y }, BOX, SHOWN)
        assert.ok(r && inside(r), `${zoom} ${fx} ${fy}`)
        assert.ok(r.x + r.w <= 1 && r.y + r.h <= 1, 'sem estourar por arredondamento')
        for (const v of Object.values(r)) assert.equal(Math.round(v * 10000) / 10000, v, 'no máximo 4 casas')
      }
    }
  }
})

test('visibleRegion: quadro mais estreito que a caixa (letterbox dos lados) também fecha', () => {
  const narrow = { w: 800, h: 600 } // quadro 4:3 numa caixa 1000x600
  const r = lg.visibleRegion({ zoom: 2, x: 0, y: 0 }, BOX, narrow)
  assert.ok(r && inside(r))
  // quadro de 800 px no meio de 1000: a 2× a caixa mostra de 0,1875 a 0,8125 do quadro (largura 0,625); a margem de 10% dá 0,125 a 0,875
  near(r.x, 0.125)
  near(r.w, 0.75)
})

test('needsNewRegion: sem pedido (ou desconhecido) pede; dentro do que já foi pedido não; fora pede; muito maior que o necessário pede de novo', () => {
  const want = { x: 0.2, y: 0.2, w: 0.5, h: 0.5 }
  assert.equal(lg.needsNewRegion(null, want), true)
  assert.equal(lg.needsNewRegion(undefined, want), true)
  assert.equal(lg.needsNewRegion({ x: 0.2, y: 0.2, w: 0.5, h: 0.5 }, want), false, 'o mesmo pedaço')
  assert.equal(lg.needsNewRegion({ x: 0.15, y: 0.15, w: 0.6, h: 0.6 }, want), false, 'o pedido já cobre a vista')
  assert.equal(lg.needsNewRegion({ x: 0.3, y: 0.2, w: 0.5, h: 0.5 }, want), true, 'a vista saiu do pedaço (arrastou)')
  assert.equal(lg.needsNewRegion({ x: 0, y: 0, w: 1, h: 1 }, want), true, 'o pedido é o quadro inteiro e a vista encolheu (deu mais zoom)')
  assert.equal(lg.needsNewRegion({ x: 0.1, y: 0.1, w: 0.7, h: 0.7 }, want), false, 'pouca folga não pede de novo')
})

test('regionBox: o pedaço fica no lugar dele dentro do quadro (a mesma transformação do quadro de baixo)', () => {
  const b = lg.regionBox({ x: 0.25, y: 0.5, w: 0.5, h: 0.25 }, BOX, SHOWN)
  near(b.left, 0.25 * 1000, 1e-9)
  near(b.width, 500, 1e-9)
  near(b.height, 0.25 * 562.5, 1e-9)
  near(b.top, 18.75 + 0.5 * 562.5, 1e-9)
  // vista → pedaço → posição: o centro do pedaço pedido cai no centro do pedaço desenhado
  const view = { zoom: 3, x: 40, y: -20 }
  const r = lg.visibleRegion(view, BOX, SHOWN)
  const box = lg.regionBox(r, BOX, SHOWN)
  near(box.left + box.width / 2, (BOX.w - SHOWN.w) / 2 + (r.x + r.w / 2) * SHOWN.w, 1e-9)
})

// ---------- o registro JPGR da corrente ----------

const rec = (tag, data = Buffer.alloc(0)) => {
  const head = Buffer.alloc(8)
  head.write(tag, 0, 'ascii')
  head.writeUInt32BE(data.length, 4)
  return Buffer.concat([head, data])
}
const jpeg = (n, size = 20) => Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(size, n), Buffer.from([0xff, 0xd9])])
const region = (x, y, w, h, body = jpeg(7)) => {
  const head = Buffer.alloc(8)
  ;[x, y, w, h].forEach((v, i) => head.writeUInt16BE(v, i * 2))
  return Buffer.concat([head, body])
}

test('FrameReader: JPGR traz a posição (uint16 BE de 0 a 10000 -> frações) e o JPEG sem o cabeçalho; vem misturado com JPEG e em pedaços', () => {
  const stream = Buffer.concat([rec('PING'), rec('JPEG', jpeg(1)), rec('JPGR', region(2500, 2500, 5000, 5000, jpeg(9, 5000))), rec('JPEG', jpeg(2)), rec('JPGR', region(0, 9500, 10000, 500))])
  const all = new st.FrameReader().push(new Uint8Array(stream))
  assert.deepEqual(all.map((r) => r.tag), ['PING', 'JPEG', 'JPGR', 'JPEG', 'JPGR'])
  assert.deepEqual(all[2].rect, { x: 0.25, y: 0.25, w: 0.5, h: 0.5 })
  assert.equal(all[2].data.length, 5004)
  assert.deepEqual([...all[2].data.subarray(0, 2)], [0xff, 0xd8])
  assert.deepEqual(all[4].rect, { x: 0, y: 0.95, w: 1, h: 0.05 })
  const slow = new st.FrameReader()
  let got = []
  for (let i = 0; i < stream.length; i += 5) got = got.concat(slow.push(new Uint8Array(stream.subarray(i, i + 5))))
  assert.deepEqual(got.map((r) => r.tag), ['PING', 'JPEG', 'JPGR', 'JPEG', 'JPGR'])
  assert.deepEqual(got[2].rect, all[2].rect)
})

test('FrameReader: JPGR fora do contrato é descartado sem derrubar a corrente (curto, sem JPEG, w ou h zero, passa da borda)', () => {
  const bad = [rec('JPGR', Buffer.alloc(3)), rec('JPGR', Buffer.alloc(8)), rec('JPGR', region(0, 0, 0, 5000)), rec('JPGR', region(0, 0, 5000, 0)), rec('JPGR', region(6000, 0, 5000, 5000)), rec('JPGR', region(0, 6000, 5000, 5000))]
  const out = new st.FrameReader().push(new Uint8Array(Buffer.concat([...bad, rec('JPEG', jpeg(3))])))
  assert.deepEqual(out.map((r) => r.tag), ['JPEG'])
})

test('recordStep: JPGR vira região com a posição; as outras etiquetas seguem como antes', () => {
  const step = st.recordStep({ tag: 'JPGR', rect: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }, data: new Uint8Array([1, 2]) })
  assert.equal(step.kind, 'region')
  assert.deepEqual(step.rect, { x: 0.1, y: 0.2, w: 0.3, h: 0.4 })
  assert.equal(st.recordStep({ tag: 'JPEG', data: new Uint8Array([1]) }).kind, 'frame')
  assert.equal(st.recordStep({ tag: 'LOCK' }).kind, 'locked')
})

// ---------- o pedido ----------

globalThis.window ??= globalThis // screen-api usa window.setTimeout
const NOTE = { host: 'pc.tail1234.ts.net', token: 'TOKEN-DE-TESTE' }
async function withFetch(fake, run) {
  const real = globalThis.fetch
  globalThis.fetch = fake
  try {
    return await run()
  } finally {
    globalThis.fetch = real
  }
}

test('screenView: POST /api/screen/view com Bearer só no cabeçalho, corpo JSON, sem cookie nem Referer; devolve o status', async () => {
  const calls = []
  const answer = (status) => async (url, init) => {
    calls.push({ url: String(url), init })
    return new Response(null, { status })
  }
  const body = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }
  assert.equal(await withFetch(answer(204), () => api.screenView(NOTE, body)), 204)
  assert.equal(await withFetch(answer(404), () => api.screenView(NOTE, { full: true })), 404)
  assert.equal(await withFetch(answer(409), () => api.screenView(NOTE, { full: true })), 409)
  assert.equal(await withFetch(async () => { throw new Error('sem rede') }, () => api.screenView(NOTE, { full: true })), 0)
  const first = calls[0]
  assert.equal(first.url, 'https://pc.tail1234.ts.net/api/screen/view')
  assert.equal(first.init.method, 'POST')
  assert.equal(first.init.headers.Authorization, 'Bearer TOKEN-DE-TESTE')
  assert.equal(first.init.credentials, 'omit')
  assert.equal(first.init.referrerPolicy, 'no-referrer')
  assert.equal(first.init.redirect, 'error')
  assert.deepEqual(JSON.parse(first.init.body), body)
  assert.ok(!first.url.includes('TOKEN') && !first.url.includes('0.25'), 'nada na URL')
})

test('o zoom nítido não guarda nada no aparelho (nem região, nem quadro) e solta as URLs locais', () => {
  const read = (f) => fs.readFileSync(new URL('../../src/phone/' + f, import.meta.url), 'utf8').replace(/\/\/ .*$/gm, '')
  const hook = read('use-sharp-region.ts')
  assert.ok(!/localStorage|sessionStorage|indexedDB|caches\.|console\.|FileReader|navigator\.share/.test(hook))
  assert.ok(hook.includes('URL.createObjectURL') && hook.includes('URL.revokeObjectURL'))
  assert.ok(read('screen.tsx').includes('data-sharp'), 'o visualizador marca quando o pedaço nítido está na tela')
})
