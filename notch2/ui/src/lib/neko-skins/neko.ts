import type { NekoSkin, SkinShape } from '../neko-skin'

// Neko, o gato: corpinho escuro com orelhas, contorno e olhos na cor do humor (o desenho original do notch, agora em dados)

// Traço arredondado sem preenchimento (sobrancelhas, olhos fechados, bocas)
const line = (d: string, sw: number, part: SkinShape['part'] = 'eyes'): SkinShape => ({ el: 'path', d, fill: 'none', stroke: 'mood', sw, cap: 'round', part })
const eyeRect = (x: number, y: number, w: number, h: number, rx: number): SkinShape => ({ el: 'rect', x, y, w, h, rx, fill: 'mood', part: 'eyes' })

export const NEKO_SKIN: NekoSkin = {
  format: 1,
  id: 'neko',
  name: 'Neko',
  gradient: ['#5A5488', '#2C2944'],
  anchors: { eyes: [32, 37], head: [32, 12], neck: [32, 52], hand: [53.5, 55.5] },
  body: [
    // orelhas (a da direita é o espelho)
    { el: 'path', d: 'M12.5 27 C10.5 19 10.8 12 12.8 8.6 C14.6 7.4 21.5 11.8 27.5 18 Z', fill: 'body', stroke: 'mood', strokeOpacity: 0.85, sw: 1.3, join: 'round', mirror: true, part: 'ears' },
    { el: 'path', d: 'M14.2 22 C13.4 17 13.6 13.4 14.6 11.6 C16.4 12.6 19.6 15 22.4 18 Z', fill: 'mood', opacity: 0.28, mirror: true, part: 'ears' },
    // corpo e reflexo
    { el: 'rect', x: 7.5, y: 16, w: 49, h: 40, rx: 17, fill: 'body', stroke: 'mood', strokeOpacity: 0.9, sw: 1.5, part: 'body' },
    { el: 'ellipse', cx: 21, cy: 22.5, rx: 8, ry: 2.6, fill: '#FFFFFF', opacity: 0.1, rotate: [-14, 21, 22.5], part: 'body' },
  ],
  cheeks: [
    { el: 'ellipse', cx: 15.5, cy: 44, rx: 3.6, ry: 2.2, fill: 'blush', part: 'extra' },
    { el: 'ellipse', cx: 48.5, cy: 44, rx: 3.6, ry: 2.2, fill: 'blush', part: 'extra' },
  ],
  faces: {
    idle: { eyes: [eyeRect(20.5, 32, 6.4, 10, 3.2), eyeRect(37.1, 32, 6.4, 10, 3.2)] },
    working: { eyes: [eyeRect(19.5, 35, 8.5, 4.6, 2.3), eyeRect(36, 35, 8.5, 4.6, 2.3)] },
    waiting: {
      eyes: [
        { el: 'circle', cx: 23.5, cy: 36.5, r: 5, fill: 'mood', part: 'eyes' },
        { el: 'circle', cx: 40.5, cy: 36.5, r: 5, fill: 'mood', part: 'eyes' },
        { el: 'circle', cx: 25.3, cy: 34.6, r: 1.5, fill: '#FFFFFF', opacity: 0.9, part: 'eyes' },
        { el: 'circle', cx: 42.3, cy: 34.6, r: 1.5, fill: '#FFFFFF', opacity: 0.9, part: 'eyes' },
      ],
      rest: [{ el: 'ellipse', cx: 32, cy: 46.5, rx: 1.7, ry: 2.1, fill: 'mood', opacity: 0.85, part: 'mouth' }],
    },
    // olhos fechados: sem piscar
    done: {
      eyes: [],
      rest: [line('M19.5 39 Q23.5 32 27.5 39', 3.2), line('M36.5 39 Q40.5 32 44.5 39', 3.2), line('M28.5 45 Q32 48.5 35.5 45', 2.2, 'mouth')],
    },
    sleepy: { eyes: [], rest: [line('M19.5 37 Q23.5 40.5 27.5 37', 2.6), line('M36.5 37 Q40.5 40.5 44.5 37', 2.6)] },
    // Cansado: pálpebras caídas, olho pela metade e boca ondulada
    tired: {
      eyes: [],
      rest: [
        { el: 'path', d: 'M19.8 36.5 L27.2 36.5 Q27 41.5 23.5 41.5 Q20 41.5 19.8 36.5 Z', fill: 'mood', part: 'eyes' },
        { el: 'path', d: 'M36.8 36.5 L44.2 36.5 Q44 41.5 40.5 41.5 Q37 41.5 36.8 36.5 Z', fill: 'mood', part: 'eyes' },
        line('M19 35.5 L28 36.5', 2.2),
        line('M45 35.5 L36 36.5', 2.2),
        line('M28 47 Q30 45.4 32 47 Q34 48.6 36 47', 2, 'mouth'),
      ],
    },
    // Bravo: sobrancelhas franzidas, olhos apertados e boca para baixo
    limit: {
      eyes: [],
      rest: [
        line('M18.5 30.5 L27.5 34', 2.6),
        line('M45.5 30.5 L36.5 34', 2.6),
        line('M27.5 48.5 Q32 43.5 36.5 48.5', 2.3, 'mouth'),
        eyeRect(20.5, 36, 6.4, 5.2, 2.6),
        eyeRect(37.1, 36, 6.4, 5.2, 2.6),
      ],
    },
  },
}
