// Cenas dos olhos do Neko seguindo o mouse (Neko mais vivo, NV1, slot 350): os 5 bichos na faixa nas escalas 1, 1,275 e 1,5 olhando
// para as 8 direções (folhas neko-olhos-folha-*), a volta ao centro depois de 1,5 s, óculos no Focado, o dock com o painel aberto,
// as pausas (Nenhum, Modo Jogo, menos movimento) e a contagem de quadros com o mouse longe.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
import fs from 'node:fs'

const BICHOS = ['neko', 'raposa', 'panda', 'robo', 'neko-retro']
const SCALES = [1, 1.275, 1.5]
const DIRS = [['centro', 0, 0], ['n', 0, -1], ['ne', 1, -1], ['e', 1, 0], ['se', 1, 1], ['s', 0, 1], ['sw', -1, 1], ['w', -1, 0], ['nw', -1, -1]]

export default function scenes(ctx) {
  const { path, OUT, VW, VH, call, evaluate, host, mouse, click, sleep } = ctx
  const { SETTINGS, DOCK_SETTINGS, DOCK_PLACEMENT, CONTROLS, SYSTEM, baseApps, pngIcon } = ctx
  const PORT = 4317 + Number(process.env.PREVIEW_SLOT || 0) * 10

  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const NO_ALERTS = { usageAlerts: { on: false, levels: [] } }
  const neko = (species, gestures = 'events') => ({ neko: { glow: true, species, gestures } })
  // "Painel: clicar": o mouse passeia em cima da faixa sem abrir o painel
  const STRIP = (species, gestures) => ({ ...SETTINGS, openPanel: 'click', layout: 'notch', variant: { notch: 'strip', dock: 'full' }, ...NO_ALERTS, ...neko(species, gestures) })
  const DOCK = (species) => ({ ...DOCK_SETTINGS, openPanel: 'click', variant: { notch: 'strip', dock: 'full' }, ...NO_ALERTS, ...neko(species) })
  const working = [{ id: 'w1', estado: 'trabalhando', projeto: 'note-setup', titulo: 'Olhos do Neko', mensagem: 'Trabalhando', prompt: 'olha', inicio: new Date().toISOString(), atualizado: new Date().toISOString(), ferramentas: 3 }]

  const load = async ({ settings, placement = NOTCH_PLACEMENT, sessions = [] }) => {
    await call('Page.navigate', { url: `http://127.0.0.1:${PORT}/` })
    await sleep(700)
    await host({ type: 'hello', version: '0.4.0', webview: 'x', dpi: 1.5 })
    await host({ type: 'notchConfig', ...settings })
    await host({ type: 'placement', ...placement })
    await host({ type: 'claude', sessions, requests: [], limit: null })
    await host({ type: 'media', sessions: [] })
    await host({ type: 'controls', ...CONTROLS })
    await host({ type: 'system', ...SYSTEM })
    await host({ type: 'miniSystem', cpu: 23, ram: 45 })
    await host({ type: 'queue', items: [] })
    await host({ type: 'usage', sources: [] })
    await mouse('mouseMoved', 5, VH - 5)
    await sleep(1200)
  }
  const dockLoad = async (species) => {
    await load({ settings: DOCK(species), placement: DOCK_PLACEMENT })
    await host({ type: 'dock', apps: baseApps(), foreground: null })
    await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
    for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio', 'beamng']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(1300)
  }

  const NEKO = 'svg[role="img"][aria-label^="Neko"]'
  const rect = () => evaluate(`(() => { const s = [...document.querySelectorAll(${JSON.stringify(NEKO)})].find((e) => e.getBoundingClientRect().width); if (!s) return null; const b = s.getBoundingClientRect(); return [b.x, b.y, b.width, b.height] })()`)
  const eyes = () => evaluate(`[...document.querySelectorAll('.neko-gaze')].map((g) => g.getAttribute('transform') || 'centro').join(' | ') || 'sem grupo'`)
  const count = () => evaluate(`document.querySelectorAll('.neko-gaze').length`)
  // mouse a 17 px do meio do Neko em cada eixo (fora dos 14 px do centro e dentro da tela, mesmo com o Neko no topo)
  const look = async (dx, dy) => {
    const r = await rect()
    await mouse('mouseMoved', r[0] + r[2] / 2 + dx * 17, Math.max(0, r[1] + r[3] / 2 + dy * 17))
    await sleep(90)
  }
  const crop = async () => {
    const r = await rect()
    const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, r[0] - 6), y: Math.max(0, r[1] - 6), width: r[2] + 12, height: r[3] + 12, scale: 4 } })
    return data
  }
  // folha de contato: os recortes lado a lado num PNG só (montada na própria página)
  const sheet = async (name, rows) => {
    const data = await evaluate(`(async () => {
      const rows = ${JSON.stringify(rows)};
      const load = (src) => new Promise((resolve) => { const i = new Image(); i.onload = () => resolve(i); i.src = 'data:image/png;base64,' + src });
      const images = await Promise.all(rows.map((row) => Promise.all(row.cells.map(load))));
      const w = images[0][0].width, h = images[0][0].height;
      const canvas = document.createElement('canvas');
      canvas.width = 150 + w * images[0].length; canvas.height = h * images.length;
      const g = canvas.getContext('2d');
      g.fillStyle = '#282c34'; g.fillRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = '#fff'; g.font = '16px sans-serif';
      images.forEach((row, y) => { g.fillText(rows[y].label, 8, y * h + h / 2); row.forEach((img, x) => g.drawImage(img, 150 + x * w, y * h)) });
      return canvas.toDataURL('image/png').split(',')[1];
    })()`)
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'))
    console.log('  folha', name, '(colunas: ' + DIRS.map((d) => d[0]).join(', ') + ')')
  }
  const scale = async (s) => call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: s, mobile: false })

  return {
    'neko-olhos': async () => {
      // sorteio fixo: a piscada só vem ~7 s depois de carregar (fora dos recortes)
      const { identifier } = await call('Page.addScriptToEvaluateOnNewDocument', { source: 'Math.random = () => 0.999' })
      try {
        for (const [mood, sessions] of [['de-boa', []], ['focado', working]]) {
          for (const s of SCALES) {
            await scale(s)
            const rows = []
            for (const species of BICHOS) {
              await load({ settings: STRIP(species), sessions })
              const cells = [], seen = []
              for (const [name, dx, dy] of DIRS) {
                if (name === 'centro') await sleep(1700) // o mouse do carregamento já mexeu os olhos: espera voltar
                else await look(dx, dy)
                seen.push(`${name}=${await eyes()}`)
                cells.push(await crop())
              }
              rows.push({ label: species, cells })
              if (s === 1.5) console.log(`  ${species} ${mood}: ${seen.join(' ')}`)
            }
            await sheet(`neko-olhos-folha-${mood}-${String(s).replace('.', '_')}`, rows)
          }
        }
      } finally { await scale(1.5) }

      // volta ao centro sem movimento
      await load({ settings: STRIP('neko') })
      await look(1, 0)
      const moved = await eyes()
      await sleep(1700)
      console.log('  volta ao centro:', moved, '->', await eyes(), (await eyes()) === 'centro' ? 'ok' : 'ERRADO')

      // pausas: sem grupo movido
      const still = async (label) => {
        if (!(await rect())) return console.log(`  ${label}: sem Neko na tela (ícone do Modo Jogo) ok`)
        await look(1, 0)
        const value = await eyes()
        console.log(`  ${label}: ${value} ${value === 'centro' || value === 'sem grupo' ? 'ok' : 'ERRADO'}`)
      }
      await host({ type: 'notchConfig', ...STRIP('neko', 'none') }); await sleep(200); await still('Gestos: Nenhum')
      await load({ settings: STRIP('neko') }); await host({ type: 'game', on: true }); await sleep(200); await still('Modo Jogo')
      await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
      await load({ settings: STRIP('neko') }); await still('menos movimento')
      await call('Emulation.setEmulatedMedia', { features: [] })

      // dock: o Neko acompanha o mouse em cima do painel aberto; só ele segue o mouse
      await dockLoad('neko')
      const r = await rect()
      await click(r[0] + r[2] / 2, r[1] + r[3] / 2)
      await sleep(900)
      await mouse('mouseMoved', VW / 2 + 60, VH - 200); await sleep(90)
      console.log('  dock com o painel aberto:', await eyes(), 'grupos:', await count(), (await count()) === 1 ? 'ok' : 'ERRADO')
      await ctx.shot('neko-olhos-dock-painel', VH)

      // mouse longe e parado: nenhum quadro nem animação em loop
      await load({ settings: STRIP('neko') })
      await sleep(1700)
      const before = await evaluate(`new Promise((resolve) => { let n = 0; const t0 = performance.now(); const raf = window.requestAnimationFrame; window.requestAnimationFrame = (cb) => { n++; return raf(cb) }; setTimeout(() => { window.requestAnimationFrame = raf; resolve([n, document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().iterations === Infinity).length]) }, 3000) })`)
      console.log(`  parado: raf3s=${before[0]} infinitas=${before[1]} ${before[0] === 0 && before[1] === 0 ? 'ok' : 'ERRADO'}`)
      await call('Page.removeScriptToEvaluateOnNewDocument', { identifier })
    },
  }
}
