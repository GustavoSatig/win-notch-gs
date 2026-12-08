// Cenas dos pacotes do Neko (N5): a mensagem nekoSkins do host com os exemplos de notch2/exemplos/neko/ (coelho e flor), um bicho com
// id de embutido, um com <script> no caminho, um nome com HTML (tem que aparecer como texto) e os avisos do host. Prints com o prefixo n5-.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
import fs from 'node:fs'

const EXAMPLES = new URL('../../../exemplos/neko/', import.meta.url)
const example = (name) => JSON.parse(fs.readFileSync(new URL(name, EXAMPLES), 'utf8'))

export default function scenes(ctx) {
  const { VW, evaluate, host, click, clickText, shot, sleep, load, clipCheck, SETTINGS } = ctx
  const NONE = { head: null, face: null, neck: null }
  const settingsWith = (species, accessories = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, usageAlerts: { on: false, levels: [] }, neko: { species, accessories: { ...NONE, ...accessories } } })
  const coelho = example('coelho.json')
  const flor = example('flor.json')
  const PACK = {
    type: 'nekoSkins',
    skins: [
      { file: 'coelho.json', data: coelho },
      { file: 'html.json', data: { ...coelho, id: 'html', name: '<b>neg</b><img src=x>' } },
      { file: 'raposa.json', data: { ...coelho, id: 'raposa', name: 'Raposa falsa' } },
      { file: 'script.json', data: { ...coelho, id: 'mau', body: [{ el: 'path', d: 'M10 10"/><script>alert(1)</script>' }] } },
    ],
    accessories: [{ file: 'flor.json', data: flor }],
    errors: [
      { file: 'grande.json', message: 'ignorado: arquivo com mais de 64 KB' },
      { file: 'quebrado.json', message: 'não é um JSON válido' },
    ],
  }
  // vários bichos importados: a grade quebra em mais linhas
  const MANY = { ...PACK, skins: Array.from({ length: 7 }, (_, i) => ({ file: `c${i}.json`, data: { ...coelho, id: `coelho-${i}`, name: `Coelho ${i + 1}` } })), errors: [] }

  const openLook = async () => {
    await click(VW / 2, 15, 'right'); await sleep(500); await clickText('Ajustes'); await sleep(500)
    await clickText('Neko'); await sleep(400)
    await clickText('Aparência'); await sleep(400)
    await evaluate(`document.head.insertAdjacentHTML('beforeend', '<style>*, *::before, *::after { animation: none !important; transition: none !important }</style>')`)
  }
  // rola a aba Aparência até o fim (a pasta neko e os avisos ficam embaixo)
  const toBottom = async () => { await evaluate(`(() => { const s = document.querySelector('[data-setting="neko.accessories"]').closest('.notch-scroll'); s.scrollTop = s.scrollHeight })()`); await sleep(200) }
  const safety = async (label) => {
    const r = await evaluate(`(() => ({
      inlineScripts: document.querySelectorAll('script:not([src])').length,
      imgs: document.querySelectorAll('.notch img[src="x"], .notch b').length,
      htmlAsText: [...document.querySelectorAll('[role="radio"]')].some((b) => b.getAttribute('aria-label')?.includes('<b>neg</b>')),
      asked: window.__sent.filter((m) => m.type === 'nekoSkins').length,
      folder: window.__sent.filter((m) => m.type === 'nekoSkinsFolder').length,
    }))()`)
    console.log('  ' + label + ':', JSON.stringify(r))
  }

  return {
    'n5-pacotes': async () => {
      await load({ settings: settingsWith('coelho', { head: 'flor' }), sessions: [] })
      await host(PACK)
      await sleep(500)
      await shot('n5-fechado-coelho-flor', 60)
      await openLook()
      await shot('n5-aparencia', 440); await clipCheck()
      await toBottom(); await shot('n5-aparencia-fim', 440)
      await safety('segurança')
      await clickText('Abrir pasta'); await clickText('Recarregar')
      await safety('depois de Abrir pasta e Recarregar')
      // sem resposta do host (host antigo): sem os botões da pasta
      await load({ settings: settingsWith('neko'), sessions: [] })
      await openLook()
      await shot('n5-aparencia-sem-host', 440)
      // muitos importados
      await load({ settings: settingsWith('coelho-3'), sessions: [] })
      await host(MANY)
      await sleep(300)
      await openLook()
      await shot('n5-aparencia-muitos', 440); await clipCheck()
      await toBottom(); await shot('n5-aparencia-muitos-fim', 440)
    },
  }
}
