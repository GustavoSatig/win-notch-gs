// Gera os ícones da PWA do celular (phone-public/icon-192.png e icon-512.png) sem dependências: PNG escrito à mão com zlib.
// Desenho: fundo escuro arredondado com a pílula do notch (preta, com um brilho verde). Rodar (em notch2/ui): node tools/gerar-icones-celular.mjs
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'phone-public')
mkdirSync(OUT, { recursive: true })

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const sum = Buffer.alloc(4)
  sum.writeUInt32BE(crc(body))
  return Buffer.concat([len, body, sum])
}

// distância assinada a um retângulo arredondado (negativa dentro)
const roundRect = (px, py, cx, cy, hw, hh, r) => {
  const dx = Math.abs(px - cx) - (hw - r)
  const dy = Math.abs(py - cy) - (hh - r)
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r
}
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))

function icon(size) {
  const rows = []
  const bg = [11, 11, 16]
  const card = [24, 24, 32]
  const pill = [0, 0, 0]
  const glow = [74, 222, 128]
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size
      const v = (y + 0.5) / size
      let color = bg
      // cartão arredondado que ocupa o ícone (a PWA "any" mostra como está)
      if (roundRect(u, v, 0.5, 0.5, 0.5, 0.5, 0.22) < 0) color = card
      // pílula do notch, colada no alto
      const d = roundRect(u, v, 0.5, 0.3, 0.3, 0.1, 0.1)
      if (d < 0) color = pill
      else if (d < 0.02) color = mix(pill, glow, 1 - d / 0.02)
      // pontinho verde (a conexão)
      if (Math.hypot(u - 0.66, v - 0.3) < 0.035) color = glow
      // barras de "sessões" embaixo
      for (const [i, w] of [0.5, 0.36, 0.44].entries()) {
        if (roundRect(u, v, 0.5 - (0.5 - w) / 2 + 0.0, 0.55 + i * 0.12, w / 2, 0.035, 0.035) < 0) color = i === 0 ? glow : [60, 60, 74]
      }
      row[1 + x * 4] = color[0]
      row[2 + x * 4] = color[1]
      row[3 + x * 4] = color[2]
      row[4 + x * 4] = 255
    }
    rows.push(row)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8 // 8 bits
  header[9] = 6 // RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))])
}

for (const size of [192, 512]) writeFileSync(join(OUT, `icon-${size}.png`), icon(size))
console.log('ícones gerados em', OUT)
