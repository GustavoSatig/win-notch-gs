import type { NekoSkin, SkinShape } from '../neko-skin'

// Neko retrô: o gato em pixel art, numa grade de 15 x 15 quadradinhos de 4 unidades (começa em x = 2, y = 2; coluna 7 = meio)
// Contorno de um quadradinho na cor do humor, corpo escuro por cima; um rosto em quadradinhos para cada humor

const CELL = 4
const ORIGIN = 2

// Quadradinho (ou bloco de w x h quadradinhos) na coluna c e linha r
const px = (c: number, r: number, w: number, h: number, fill: SkinShape['fill'], o: Partial<SkinShape> = {}): SkinShape => ({
  el: 'rect', x: ORIGIN + c * CELL, y: ORIGIN + r * CELL, w: w * CELL, h: h * CELL, fill, ...o,
})
// Pedaço do rosto na cor do humor (x, y, largura e altura em unidades do desenho: meio quadradinho para traços finos)
const dot = (x: number, y: number, w: number, h: number, o: Partial<SkinShape> = {}): SkinShape => ({ el: 'rect', x, y, w, h, fill: 'mood', part: 'eyes', ...o })
const mouth = (x: number, y: number, w: number, h: number, o: Partial<SkinShape> = {}): SkinShape => dot(x, y, w, h, { part: 'mouth', ...o })

export const NEKO_RETRO_SKIN: NekoSkin = {
  format: 1,
  id: 'neko-retro',
  name: 'Neko retrô',
  gradient: ['#4B4682', '#2A2745'],
  crisp: true,
  anchors: { eyes: [32, 37], head: [32, 12], neck: [32, 52], hand: [53.5, 55.5] },
  body: [
    // contorno (silhueta um quadradinho maior que o corpo): pontas das orelhas, orelhas, cabeça, cantos de baixo
    px(2, 1, 1, 1, 'mood', { opacity: 0.9, mirror: true, part: 'ears' }),
    px(1, 2, 3, 1, 'mood', { opacity: 0.9, mirror: true, part: 'ears' }),
    px(1, 3, 13, 9, 'mood', { opacity: 0.9, part: 'body' }),
    px(2, 12, 11, 1, 'mood', { opacity: 0.9, part: 'body' }),
    px(3, 13, 9, 1, 'mood', { opacity: 0.9, part: 'body' }),
    // corpo num retângulo só (o degradê vale para o corpo inteiro), depois o contorno por cima: topo da cabeça e cantos de baixo
    px(2, 2, 1, 1, 'body', { mirror: true, part: 'ears' }),
    px(2, 3, 11, 10, 'body', { part: 'body' }),
    px(4, 3, 7, 1, 'mood', { opacity: 0.9, part: 'body' }),
    px(2, 12, 1, 1, 'mood', { opacity: 0.9, mirror: true, part: 'body' }),
    // miolo das orelhas e reflexo
    px(2, 2, 1, 1, 'mood', { opacity: 0.45, mirror: true, part: 'ears' }),
    px(3, 4, 2, 1, '#FFFFFF', { opacity: 0.12, part: 'body' }),
  ],
  cheeks: [
    px(2, 10, 2, 1, 'blush', { part: 'extra' }),
    px(11, 10, 2, 1, 'blush', { part: 'extra' }),
  ],
  faces: {
    // De boa: olhos altos de um quadradinho
    idle: { eyes: [dot(22, 34, 4, 8), dot(38, 34, 4, 8)] },
    // Focado: olhos largos e baixos
    working: { eyes: [dot(18, 38, 8, 4), dot(38, 38, 8, 4)] },
    // Curioso: olhos grandes com brilho e boquinha
    waiting: {
      eyes: [dot(18, 34, 8, 8), dot(38, 34, 8, 8), dot(22, 34, 2, 2, { fill: '#FFFFFF', opacity: 0.9 }), dot(42, 34, 2, 2, { fill: '#FFFFFF', opacity: 0.9 })],
      rest: [mouth(30, 46, 4, 4, { opacity: 0.85 })],
    },
    // Feliz: olhos fechados em ∩ e sorriso (sem piscar)
    done: {
      eyes: [],
      rest: [
        dot(18, 38, 4, 4, { mirror: true }), dot(22, 34, 4, 4, { mirror: true }), dot(26, 38, 4, 4, { mirror: true }),
        mouth(26, 46, 4, 2), mouth(30, 48, 4, 2), mouth(34, 46, 4, 2),
      ],
    },
    // Com sono: olhos fechados em ∪
    sleepy: {
      eyes: [],
      rest: [dot(18, 38, 4, 4, { mirror: true }), dot(22, 42, 4, 4, { mirror: true }), dot(26, 38, 4, 4, { mirror: true })],
    },
    // Cansado: pálpebra caída por cima de meio olho e boca reta
    tired: {
      eyes: [],
      rest: [dot(18, 36, 12, 2, { mirror: true }), dot(22, 38, 4, 4, { mirror: true }), mouth(27, 47, 10, 2)],
    },
    // Bravo: sobrancelhas descendo para o meio, olhos baixos e boca em ∩
    limit: {
      eyes: [],
      rest: [
        dot(18, 30, 4, 2, { mirror: true }), dot(22, 32, 4, 2, { mirror: true }), dot(26, 34, 3, 2, { mirror: true }), dot(22, 38, 4, 4, { mirror: true }),
        mouth(26, 50, 4, 2), mouth(30, 48, 4, 2), mouth(34, 50, 4, 2),
      ],
    },
  },
}
