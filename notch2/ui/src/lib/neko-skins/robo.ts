import type { NekoSkin } from '../neko-skin'

// Robozinho: cabeça quadrada com antena, parafusos nas laterais e visor escuro; rosto do Neko aceso no visor (cor do humor)

export const ROBO_SKIN: NekoSkin = {
  format: 1,
  id: 'robo',
  name: 'Robozinho',
  gradient: ['#3F5C78', '#1E2A3A'],
  anchors: { eyes: [32, 37], head: [32, 12], neck: [32, 52], hand: [53.5, 55.5] },
  body: [
    // parafusos das laterais (o da direita é o espelho), atrás do corpo
    { el: 'rect', x: 4.5, y: 31, w: 5, h: 11, rx: 1.6, fill: 'dark', stroke: 'mood', strokeOpacity: 0.75, sw: 1.2, mirror: true, part: 'ears' },
    // antena com a bolinha na cor do humor
    { el: 'path', d: 'M32 18.5 L32 10.5', fill: 'none', stroke: 'mood', strokeOpacity: 0.85, sw: 1.6, cap: 'round', part: 'ears' },
    { el: 'circle', cx: 32, cy: 7.8, r: 2.9, fill: 'mood', part: 'ears' },
    // cabeça quadrada e reflexo
    { el: 'rect', x: 8.5, y: 17.5, w: 47, h: 38.5, rx: 9, fill: 'body', stroke: 'mood', strokeOpacity: 0.9, sw: 1.5, part: 'body' },
    { el: 'rect', x: 13.5, y: 21, w: 11, h: 2.2, rx: 1.1, fill: '#FFFFFF', opacity: 0.13, part: 'body' },
    // visor
    { el: 'rect', x: 13, y: 27, w: 38, h: 24.5, rx: 6, fill: 'ink', opacity: 0.85, stroke: 'mood', strokeOpacity: 0.35, sw: 1.2, part: 'body' },
  ],
  cheeks: [
    { el: 'ellipse', cx: 18.5, cy: 46, rx: 3, ry: 1.8, fill: 'blush', part: 'extra' },
    { el: 'ellipse', cx: 45.5, cy: 46, rx: 3, ry: 1.8, fill: 'blush', part: 'extra' },
  ],
}
