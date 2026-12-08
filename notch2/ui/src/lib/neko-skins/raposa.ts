import type { NekoSkin } from '../neko-skin'

// Raposa: orelhas altas e pontudas, focinho claro e narizinho; rosto do Neko (olhos na cor do humor)

export const RAPOSA_SKIN: NekoSkin = {
  format: 1,
  id: 'raposa',
  name: 'Raposa',
  gradient: ['#A3532E', '#4A2216'],
  anchors: { eyes: [32, 37], head: [32, 12], neck: [32, 52], hand: [53.5, 55.5] },
  body: [
    // orelhas pontudas (a da direita é o espelho) e o miolo na cor do humor
    { el: 'path', d: 'M11.5 28 C10.2 20 9.2 11.5 9.6 5.5 C15 7.6 22.6 12.6 27.6 18 Z', fill: 'body', stroke: 'mood', strokeOpacity: 0.85, sw: 1.3, join: 'round', mirror: true, part: 'ears' },
    { el: 'path', d: 'M13.4 22 C12.8 17 12.4 12.6 12.6 9.8 C15.6 11.4 19.4 14.2 22.6 17.6 Z', fill: 'mood', opacity: 0.3, mirror: true, part: 'ears' },
    // ponta escura das orelhas
    { el: 'path', d: 'M9.9 6.4 L10.1 12.6 L15.4 8.8 Z', fill: 'ink', opacity: 0.85, join: 'round', mirror: true, part: 'ears' },
    // corpo e reflexo
    { el: 'rect', x: 7.5, y: 16, w: 49, h: 40, rx: 17, fill: 'body', stroke: 'mood', strokeOpacity: 0.9, sw: 1.5, part: 'body' },
    { el: 'ellipse', cx: 21, cy: 22.5, rx: 8, ry: 2.6, fill: '#FFFFFF', opacity: 0.1, rotate: [-14, 21, 22.5], part: 'body' },
    // focinho claro: das bochechas até o queixo, acompanhando a curva do corpo
    { el: 'path', d: 'M8.3 36 L8.3 38 A16.2 16.2 0 0 0 24.5 55.2 L39.5 55.2 A16.2 16.2 0 0 0 55.7 38 L55.7 36 C48 39 40 41 32 41 C24 41 16 39 8.3 36 Z', fill: '#FFFFFF', opacity: 0.32, part: 'body' },
    // narizinho, na ponta do focinho
    { el: 'path', d: 'M29.6 41.6 L34.4 41.6 L32 44 Z', fill: 'ink', stroke: 'ink', sw: 1.2, join: 'round', part: 'mouth' },
  ],
  cheeks: [
    { el: 'ellipse', cx: 15.5, cy: 44, rx: 3.6, ry: 2.2, fill: 'blush', part: 'extra' },
    { el: 'ellipse', cx: 48.5, cy: 44, rx: 3.6, ry: 2.2, fill: 'blush', part: 'extra' },
  ],
}
