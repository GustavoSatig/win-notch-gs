// Cenas do preview: Modo Dock no topo (placement.edge = 'top'): dock colado na borda de cima, com os ombros do notch, e os cartões
// (painel, prévia, menu, pergunta) abrindo abaixo dele. Recebe os ajudantes de tools/preview.mjs.
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, mouse, click, sleep, iso, load, dockCheck, SESSIONS, DOCK_SETTINGS, DOCK_PLACEMENT, pngIcon, W, dApp, baseApps } = ctx

  const IDLE = [SESSIONS[1]] // Claude parado: o Neko pode ficar sozinho
  // No topo o host manda floating false, up false, edgeGap 0 e edge 'top'
  const TOP_PLACEMENT = { ...DOCK_PLACEMENT, floating: false, up: false, edgeGap: 0, edge: 'top' }
  const NEKO_SETTINGS = { ...DOCK_SETTINGS, variant: { notch: 'strip', dock: 'neko' } }
  const LIST = { ...DOCK_SETTINGS, dock: { ...DOCK_SETTINGS.dock, thumbnails: false } }
  const LONG_QUESTION = {
    id: 'r2', sessao: 's1', projeto: 'note-setup', ferramenta: 'AskUserQuestion', titulo: 'Pergunta', alvo: '', tipo: 'pergunta', criado: iso(1000),
    perguntas: [
      { pergunta: 'Como você quer o layout da tela de Ajustes? Um texto um pouco maior para ver a quebra de linha no cartão do dock', cabecalho: 'Layout', opcoes: [{ rotulo: 'Painel mais alto', descricao: 'Cabe tudo sem rolar' }, { rotulo: 'Mais compacto', descricao: 'Menos espaço entre os itens' }, { rotulo: 'Com rolagem', descricao: 'A lista rola dentro do cartão' }] },
      { pergunta: 'E o brilho?', cabecalho: 'Brilho', opcoes: [{ rotulo: 'Forte' }, { rotulo: 'Fraco' }] },
    ],
  }
  // Muitas opções com descrição: passa dos 320 px e o cartão fica no limite (DOCK_QUESTION_MAX_H)
  const TALL_QUESTION = {
    ...LONG_QUESTION,
    id: 'r3',
    perguntas: [
      { pergunta: 'Qual destes caminhos você prefere seguir para a próxima fase do projeto, considerando prazo, risco e esforço?', cabecalho: 'Caminho', opcoes: Array.from({ length: 8 }, (_, i) => ({ rotulo: 'Opção ' + (i + 1), descricao: 'Descrição da opção ' + (i + 1) + ' com um texto um pouco longo' })) },
    ],
  }

  // Igual ao dockLoad, mas com o dock no topo
  async function topLoad({ settings = DOCK_SETTINGS, apps = baseApps(), requests = [], sessions = SESSIONS } = {}) {
    await load({ settings, placement: TOP_PLACEMENT, requests, sessions })
    await host({ type: 'dock', apps, foreground: null })
    await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
    for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio', 'beamng']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
    await sleep(700)
    await mouse('mouseMoved', 5, VH - 5) // longe do topo: nada abre sozinho
    await sleep(300)
  }
  // Print do trecho de cima da janela (h px de CSS)
  const shotTop = async (name, h = 120) => {
    const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: h, scale: 1.5 } })
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'))
  }
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const parts = () =>
    evaluate(`(() => [...document.querySelectorAll('[data-part]')].map((n) => { const r = n.getBoundingClientRect(); return { part: n.dataset.part, open: n.dataset.open, hidden: n.dataset.hidden, floating: n.dataset.floating, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) } }))()`)
  const lastBounds = async () => (await evaluate(`window.__sent.filter((m) => m.type === 'bounds').slice(-1)`))[0]
  const settle = () => sleep(800) // a área clicável encolhe para o tamanho exato no fim da animação

  // Confere o desenho do topo: base em y 0 (retângulo e peça), cartão abaixo dela, tudo dentro da janela
  async function check(label, { card = false, neko = false } = {}) {
    await settle()
    const b = await lastBounds()
    const p = await parts()
    const rects = b?.rects ?? []
    const base = p.find((x) => x.part === 'base')
    const cardEl = p.find((x) => x.part === 'card')
    const out = []
    if (rects.length !== (card ? 2 : 1)) out.push(`rects: ${rects.length}`)
    const [r0, r1] = rects
    if (!r0 || r0.y !== 0) out.push(`base fora de y 0 (${r0?.y})`)
    if (neko && r0 && (r0.w !== 30 || r0.h !== 22) && !card) out.push(`Neko ${r0.w}x${r0.h} (esperado 30x22)`)
    if (base && base.y !== 0) out.push(`peça da base em y ${base.y}`)
    if (base && base.hidden !== 'true' && base.floating !== 'false') out.push('base com data-floating diferente de false')
    if (base && r0 && base.hidden !== 'true' && base.h !== r0.h) out.push(`altura da base ${base.h} x retângulo ${r0.h}`)
    if (card) {
      if (!cardEl) out.push('sem peça do cartão')
      if (r1 && r1.y !== 40) out.push(`cartão do retângulo começa em y ${r1.y} (esperado 40)`)
      if (cardEl && cardEl.y < 48) out.push(`cartão sobe até y ${cardEl.y} (esperado >= 48)`)
      if (cardEl && cardEl.bottom > VH) out.push(`cartão passa do fundo da janela (${cardEl.bottom} > ${VH})`)
      if (cardEl && r1 && (cardEl.y < r1.y || cardEl.bottom > r1.y + r1.h)) out.push('cartão fora do retângulo dele')
      if (cardEl && cardEl.x < 0) out.push('cartão sai pela esquerda')
    } else if (cardEl) out.push('cartão na tela sem pedir')
    // conteúdo do cartão dentro dele
    const clipped = await evaluate(`(() => { const c = document.querySelector('[data-part="card"]'); if (!c) return []; const nb = c.getBoundingClientRect(); const out = [];
      for (const e of c.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (r.bottom > nb.bottom + 0.5 || r.top < nb.top - 0.5) out.push('vertical: ' + (e.textContent || e.tagName).trim().slice(0, 30)); if (r.right > nb.right + 0.5 || r.left < nb.left - 0.5) out.push('lateral: ' + (e.textContent || e.tagName).trim().slice(0, 30)) }
      return [...new Set(out)].slice(0, 6) })()`)
    out.push(...clipped)
    console.log(`  ${label}:`, out.length ? 'PROBLEMA ' + out.join('; ') : 'ok', '| peças', JSON.stringify(p.map((x) => `${x.part}${x.open === 'true' ? '(aberto)' : ''}${x.hidden === 'true' ? '(neko)' : ''} ${x.x},${x.y} ${x.w}x${x.h}`)), '| rects', JSON.stringify(rects))
  }

  // Mouse sai do dock, entra no ícone e para (vindo de baixo: o dock fica em cima)
  async function hoverIcon(label, wait = 1300) {
    await mouse('mouseMoved', 5, VH - 5); await sleep(300)
    const pos = await center(`button[aria-label^="${label}"]`)
    await mouse('mouseMoved', pos[0], 300); await sleep(60)
    await mouse('mouseMoved', pos[0], pos[1]); await sleep(wait)
    return pos
  }

  return {
    async 'dock-topo'() {
      await topLoad({ sessions: IDLE })
      await shotTop('dock-topo', 120)
      // Zoom no canto esquerdo: os ombros (curvas) ligando a barra à borda de cima da tela
      const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 110, y: 0, width: 80, height: 50, scale: 8 } })
      fs.writeFileSync(path.join(OUT, 'dock-topo-ombro.png'), Buffer.from(data, 'base64'))
      await check('repouso')
      await dockCheck('dock-topo')
      // A base não pode "pular": a altura é a do dock desde o primeiro quadro
      const base = await evaluate(`(() => { const r = document.querySelector('[data-part="base"]').getBoundingClientRect(); return { top: r.top, h: r.height, w: r.width } })()`)
      console.log('  base:', JSON.stringify(base))
    },

    async 'dock-topo-painel'() {
      await topLoad({ sessions: IDLE })
      const n = await center('button[aria-label="Abrir o painel"]')
      await mouse('mouseMoved', n[0], n[1]); await sleep(400)
      console.log('  0,4 s no Neko: painel?', await evaluate(`!!document.querySelector('[data-part="card"][data-open="true"]')`))
      await sleep(600)
      await shotTop('dock-topo-painel', 440)
      await check('painel', { card: true })
      await mouse('mouseMoved', 5, VH - 5); await sleep(1900)
      await check('painel fechado de novo')
    },

    async 'dock-topo-previa'() {
      await topLoad({ settings: LIST, sessions: IDLE, apps: baseApps() })
      await hoverIcon('Visual Studio Code', 600)
      console.log('  0,6 s no VS Code: cartão?', await evaluate(`!!document.querySelector('[data-part="card"]')`))
      await sleep(900)
      await shotTop('dock-topo-previa', 300)
      await check('prévia', { card: true })
    },

    async 'dock-topo-menu'() {
      await topLoad({ sessions: IDLE })
      const vs = await center('button[aria-label^="Visual Studio Code"]')
      await click(vs[0], vs[1], 'right'); await sleep(600)
      await shotTop('dock-topo-menu', 300)
      await check('menu do app', { card: true })
    },

    async 'dock-topo-pergunta'() {
      await topLoad({ requests: [LONG_QUESTION], sessions: IDLE })
      await sleep(900)
      await shotTop('dock-topo-pergunta', 440)
      await check('pergunta longa (2 perguntas)', { card: true })
      await host({ type: 'claude', sessions: IDLE, requests: [TALL_QUESTION], limit: null }); await sleep(1000)
      await shotTop('dock-topo-pergunta-320', 440)
      await check('pergunta de 320', { card: true })
      const c = (await parts()).find((x) => x.part === 'card')
      console.log('  altura do cartão da pergunta:', c && c.h, '(esperado 320 de conteúdo: 8 + 320 + 30 cabem em 440)')
    },

    async 'dock-topo-neko'() {
      await topLoad({ settings: NEKO_SETTINGS, sessions: IDLE })
      await shotTop('dock-topo-neko-1-repouso', 80)
      await check('Neko pendurado', { neko: true })
      // parar o mouse no Neko mostra o dock (no Dock · Neko, o dock aparece antes do painel)
      const seat = await center('[data-part="base"]')
      await mouse('mouseMoved', seat[0], seat[1]); await sleep(700)
      await shotTop('dock-topo-neko-2-hover', 120)
      const base = (await parts()).find((x) => x.part === 'base')
      console.log('  mouse parado no Neko: base', JSON.stringify(base), base && base.w > 100 ? '(barra apareceu)' : '(SEM barra)')
      await check('Neko com a barra à mostra')
      await mouse('mouseMoved', 5, VH - 5); await sleep(2200)
      await check('Neko de novo', { neko: true })
    },
  }
}
