import type { NekoSkin } from '../neko-skin'

// Panda: orelhas redondas escuras, cara clara, manchas escuras em volta dos olhos e narizinho; rosto do Neko (olhos na cor do humor)

export const PANDA_SKIN: NekoSkin = {
  format: 1,
  id: 'panda',
  name: 'Panda',
  gradient: ['#4A4A5C', '#202028'],
  anchors: { eyes: [32, 37], head: [32, 12], neck: [32, 52], hand: [53.5, 55.5] },
  body: [
    // orelhas redondas (a da direita é o espelho), atrás do corpo
    { el: 'circle', cx: 14.5, cy: 16.5, r: 7, fill: 'ink', stroke: 'mood', strokeOpacity: 0.85, sw: 1.3, mirror: true, part: 'ears' },
    { el: 'circle', cx: 14.5, cy: 16.5, r: 3.4, fill: 'mood', opacity: 0.3, mirror: true, part: 'ears' },
    // corpo bem redondo e reflexo
    { el: 'rect', x: 7.5, y: 16, w: 49, h: 40, rx: 20, fill: 'body', stroke: 'mood', strokeOpacity: 0.9, sw: 1.5, part: 'body' },
    { el: 'ellipse', cx: 22, cy: 22, rx: 7, ry: 2.4, fill: '#FFFFFF', opacity: 0.1, rotate: [-14, 22, 22], part: 'body' },
    // cara clara
    { el: 'ellipse', cx: 32, cy: 40, rx: 20, ry: 14, fill: '#FFFFFF', opacity: 0.3, part: 'body' },
    // manchas dos olhos, caídas para fora
    { el: 'ellipse', cx: 23.5, cy: 37.5, rx: 6.4, ry: 7.8, fill: 'ink', opacity: 0.95, rotate: [28, 23.5, 37.5], mirror: true, part: 'body' },
    // narizinho
    { el: 'ellipse', cx: 32, cy: 42, rx: 2.5, ry: 1.6, fill: 'ink', part: 'mouth' },
  ],
  cheeks: [
    { el: 'ellipse', cx: 14.5, cy: 46, rx: 3.4, ry: 2.1, fill: 'blush', part: 'extra' },
    { el: 'ellipse', cx: 49.5, cy: 46, rx: 3.4, ry: 2.1, fill: 'blush', part: 'extra' },
  ],
}
