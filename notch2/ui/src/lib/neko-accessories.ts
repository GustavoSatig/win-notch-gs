import { parseAccessory, pathPoints, type AccessorySlot, type NekoAccessory, type SkinShape } from './neko-skin'
import type { RawNekoPackError, RawNekoPackFile } from '../contracts/files'

// Enfeites do Neko (chapéu, óculos escuros, laço...): um por encaixe, escolhidos nos Ajustes › Neko › Aparência.
// Os indicadores (óculos de trabalho, fone) continuam automáticos e vencem o enfeite do mesmo lugar.

export const ACCESSORY_SLOTS: AccessorySlot[] = ['head', 'face', 'neck']

// Desenhados nas âncoras do Neko (cabeça [32,12], olhos [32,37], pescoço [32,52]); com outro bicho, o Mascot leva até as âncoras dele.
// Cores fixas e vivas (aparecem no fundo preto do notch), contorno escuro de 1,2 para separar do corpo; traço nunca abaixo de 1,2 (24 px).
const INK = { stroke: 'ink', sw: 1.2, join: 'round' } as const
const line = (d: string, stroke: string, sw = 1.2, strokeOpacity?: number, mirror?: boolean): SkinShape => ({
  el: 'path', d, fill: 'none', stroke, sw, cap: 'round',
  ...(strokeOpacity === undefined ? {} : { strokeOpacity }),
  ...(mirror ? { mirror } : {}),
  part: 'extra',
})

const RED = '#E5484D'
const BLUE = '#3B82F6'
const GOLD = '#F5C542'
const PINK = '#F472B6'

/** Gorro de lã: copa vermelha, barra clara canelada e pompom (entre as orelhas) */
const BEANIE: NekoAccessory = {
  format: 1,
  id: 'gorro',
  name: 'Gorro',
  slot: 'head',
  shapes: [
    { el: 'path', d: 'M20.5 15 C20.5 4.5 43.5 4.5 43.5 15 Z', fill: RED, ...INK, part: 'extra' },
    line('M24.6 12.2 Q25 8.8 28.4 7.6', 'light', 1.2, 0.45),
    { el: 'rect', x: 18.5, y: 12.5, w: 27, h: 5.5, rx: 2.75, fill: 'light', ...INK, part: 'extra' },
    line('M24 14 L24 16.5', '#B5B0D3'),
    line('M28 14 L28 16.5', '#B5B0D3'),
    line('M32 14 L32 16.5', '#B5B0D3'),
    line('M36 14 L36 16.5', '#B5B0D3'),
    line('M40 14 L40 16.5', '#B5B0D3'),
    { el: 'circle', cx: 32, cy: 6, r: 3, fill: 'light', ...INK, part: 'extra' },
  ],
}

/** Boné azul com a aba virada para o lado */
const CAP: NekoAccessory = {
  format: 1,
  id: 'bone',
  name: 'Boné',
  slot: 'head',
  shapes: [
    { el: 'path', d: 'M20 16.5 C20 5 44 5 44 16.5 Z', fill: BLUE, ...INK, part: 'extra' },
    line('M32 8.4 L32 16', 'ink', 1.2, 0.5),
    line('M24.2 13.8 Q24.6 9.6 28.2 8.2', 'light', 1.2, 0.45),
    { el: 'circle', cx: 32, cy: 7.6, r: 1.6, fill: BLUE, ...INK, part: 'extra' },
    // aba
    { el: 'path', d: 'M40 14.5 Q51 12.5 56.5 16 Q51.5 19 40.5 18 Z', fill: '#2563EB', ...INK, part: 'extra' },
  ],
}

/** Coroa dourada de três pontas, com a pedra do meio na cor do humor */
const CROWN: NekoAccessory = {
  format: 1,
  id: 'coroa',
  name: 'Coroa',
  slot: 'head',
  shapes: [
    { el: 'path', d: 'M20.5 17 L19 7.5 L25.5 12 L32 4.5 L38.5 12 L45 7.5 L43.5 17 Z', fill: GOLD, ...INK, part: 'extra' },
    line('M21.2 15.2 L42.8 15.2', '#C98F1E', 1.2, 0.9),
    { el: 'circle', cx: 19, cy: 7.5, r: 1.5, fill: GOLD, ...INK, part: 'extra' },
    { el: 'circle', cx: 32, cy: 4.5, r: 1.6, fill: GOLD, ...INK, part: 'extra' },
    { el: 'circle', cx: 45, cy: 7.5, r: 1.5, fill: GOLD, ...INK, part: 'extra' },
    { el: 'circle', cx: 32, cy: 12.2, r: 2, fill: 'mood', ...INK, part: 'extra' },
  ],
}

/** Óculos escuros: lentes bem escuras (os olhos ainda aparecem de leve), armação na cor do humor (os óculos de trabalho são claros e redondos) */
const SUNGLASSES: NekoAccessory = {
  format: 1,
  id: 'oculos-escuros',
  name: 'Óculos escuros',
  slot: 'face',
  shapes: [
    { el: 'path', d: 'M16 32 L30.5 32 L30 37.5 Q29.5 42.5 24 42.5 L22 42.5 Q16.8 42.5 16.3 37.5 Z', fill: 'ink', opacity: 0.82, mirror: true, part: 'extra' },
    { el: 'path', d: 'M16 32 L30.5 32 L30 37.5 Q29.5 42.5 24 42.5 L22 42.5 Q16.8 42.5 16.3 37.5 Z', fill: 'none', stroke: 'mood', sw: 1.3, join: 'round', mirror: true, part: 'extra' },
    line('M15.6 32 L30.9 32', 'mood', 2, undefined, true),
    line('M16 33.4 L9.5 31.4', 'mood', 1.3, undefined, true),
    line('M30.6 33.4 Q32 32.4 33.4 33.4', 'mood', 1.3),
    // reflexo (mesma direção nas duas lentes)
    line('M19.2 36 L22.4 33.8', '#FFFFFF', 1.3, 0.85),
    line('M35.8 36 L39 33.8', '#FFFFFF', 1.3, 0.85),
  ],
}

/** Laço rosa no pescoço, com as duas pontinhas caídas */
const BOW: NekoAccessory = {
  format: 1,
  id: 'laco',
  name: 'Laço',
  slot: 'neck',
  shapes: [
    { el: 'path', d: 'M30.8 55 L27 60.8 Q29.5 59.8 31.6 61.2 Z', fill: '#EC4899', ...INK, mirror: true, part: 'extra' },
    { el: 'path', d: 'M32 53 C28 48 21.5 47.5 21.5 53 C21.5 58.5 28 58 32 53 Z', fill: PINK, ...INK, mirror: true, part: 'extra' },
    line('M25.2 51 Q27 53 25.2 55', '#BE185D', 1.2, 0.8, true),
    { el: 'rect', x: 29.4, y: 50.4, w: 5.2, h: 5.2, rx: 2, fill: '#EC4899', ...INK, part: 'extra' },
  ],
}

/** Cachecol vermelho listrado, com uma ponta caída na frente */
const SCARF: NekoAccessory = {
  format: 1,
  id: 'cachecol',
  name: 'Cachecol',
  slot: 'neck',
  shapes: [
    { el: 'path', d: 'M9.5 45 Q32 54 54.5 45 L55.5 52.5 Q32 60.5 8.5 52.5 Z', fill: RED, ...INK, part: 'extra' },
    line('M26 50 L25.7 57', 'light', 1.6, 0.85, true),
    // ponta caída
    { el: 'path', d: 'M13.8 51 L22.2 53 L21.4 60.4 L13.2 59.6 Z', fill: RED, ...INK, part: 'extra' },
    line('M13.6 56.2 L21.7 57.1', 'light', 1.6, 0.85),
  ],
}

/** Catálogo de enfeites embutidos (um objeto por enfeite, no formato de lib/neko-skin.ts), na ordem do seletor */
export const NEKO_ACCESSORIES: NekoAccessory[] = [BEANIE, CAP, CROWN, SUNGLASSES, BOW, SCARF]

/** Escolha de enfeite por encaixe (null = nenhum) */
export type AccessoryChoice = Record<AccessorySlot, string | null>

export const NO_ACCESSORIES: AccessoryChoice = { head: null, face: null, neck: null }

/** Enfeites escolhidos que existem no catálogo e são do encaixe certo, na ordem cabeça, rosto, pescoço */
export function resolveAccessories(choice: AccessoryChoice, list: NekoAccessory[] = NEKO_ACCESSORIES): NekoAccessory[] {
  const out: NekoAccessory[] = []
  for (const slot of ACCESSORY_SLOTS) {
    const id = choice[slot]
    const found = id ? list.find((a) => a.id === id && a.slot === slot) : undefined
    if (found) out.push(found)
  }
  return out
}

/** O indicador vence: com os óculos de trabalho o enfeite do rosto some; com o fone, o da cabeça */
export function visibleAccessories(accessories: NekoAccessory[], look: { glasses: boolean; headphones: boolean }): NekoAccessory[] {
  return accessories.filter((a) => !(a.slot === 'face' && look.glasses) && !(a.slot === 'head' && look.headphones))
}

/**
 * Caixa [x0, y0, x1, y1] que as formas ocupam no viewBox 64x64, com metade do traço e o lado espelhado
 * (giro não entra: os enfeites embutidos não giram). Serve para o recorte do seletor e para o teste da caixa 2..62
 */
export function shapesBox(shapes: SkinShape[], dx = 0, dy = 0): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const s of shapes) {
    const pad = s.stroke && s.stroke !== 'none' ? (s.sw ?? 1) / 2 : 0
    const pts: [number, number][] =
      s.el === 'rect' ? [[s.x!, s.y!], [s.x! + s.w!, s.y! + s.h!]]
        : s.el === 'circle' ? [[s.cx! - s.r!, s.cy! - s.r!], [s.cx! + s.r!, s.cy! + s.r!]]
          : s.el === 'ellipse' ? [[s.cx! - s.rx!, s.cy! - s.ry!], [s.cx! + s.rx!, s.cy! + s.ry!]]
            : pathPoints(s.d ?? '') ?? []
    for (const [px, py] of pts) {
      for (const x of s.mirror ? [px, 64 - px] : [px]) {
        x0 = Math.min(x0, x - pad + dx); x1 = Math.max(x1, x + pad + dx)
      }
      y0 = Math.min(y0, py - pad + dy); y1 = Math.max(y1, py + pad + dy)
    }
  }
  return [x0, y0, x1, y1]
}

// ---------- Pacotes importados (pasta neko/; o catálogo junto com os bichos sai de buildCatalog em lib/neko-skins.ts) ----------

const PACK_ERRORS_SHOWN = 3

/** Mensagem de um arquivo recusado: os primeiros problemas do parse, em pt */
export function packErrorText(kind: 'bicho' | 'enfeite', problems: string[]): string {
  const shown = problems.slice(0, PACK_ERRORS_SHOWN).join('; ')
  const more = problems.length > PACK_ERRORS_SHOWN ? ` (+${problems.length - PACK_ERRORS_SHOWN})` : ''
  return `${kind} recusado: ${shown || 'formato inválido'}${more}`
}

/** Enfeites da pasta neko/ que passam no parseAccessory. id de embutido ou repetido fica de fora, com aviso (vale o embutido ou o primeiro arquivo) */
export function importAccessories(files: RawNekoPackFile[], builtin: NekoAccessory[] = NEKO_ACCESSORIES): { accessories: NekoAccessory[]; errors: RawNekoPackError[] } {
  const accessories: NekoAccessory[] = []
  const errors: RawNekoPackError[] = []
  const from = new Map<string, string>()
  for (const { file, data } of files) {
    const { accessory, errors: problems } = parseAccessory(data)
    if (!accessory) { errors.push({ file, message: packErrorText('enfeite', problems) }); continue }
    if (builtin.some((a) => a.id === accessory.id)) { errors.push({ file, message: `id "${accessory.id}" é de um enfeite que já vem no notch: vale o de fábrica` }); continue }
    const first = from.get(accessory.id)
    if (first) { errors.push({ file, message: `id "${accessory.id}" repetido (já veio de ${first}): vale o primeiro` }); continue }
    from.set(accessory.id, file)
    accessories.push(accessory)
  }
  return { accessories, errors }
}
