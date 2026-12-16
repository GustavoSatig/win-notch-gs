// Cenas da Onda 2A (superfície): no Modo Dock, base (dock ou Neko sentado) e cartão (aviso, menu ou painel) em cima do dock,
// com a área clicável em retângulos (bounds.rects). Conferem as peças por [data-part] e o que a interface manda ao host.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { VW, VH, evaluate, host, mouse, click, clickText, shot, shotBottom, sleep, iso, load, hoverOpen, dockLoad, SETTINGS, SESSIONS, DOCK_SETTINGS, baseApps } = ctx

  const IDLE = [SESSIONS[1]] // Claude parado: o Neko pode ficar sozinho
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const VARIANTS = {
    'notch-faixa': { layout: 'notch', variant: { notch: 'strip', dock: 'full' } },
    'notch-neko': { layout: 'notch', variant: { notch: 'neko', dock: 'full' } },
    'dock-neko': { layout: 'dock', variant: { notch: 'strip', dock: 'neko' } },
    'dock-completo': { layout: 'dock', variant: { notch: 'strip', dock: 'full' } },
  }
  const PERMISSION = { id: 'r1', sessao: 's1', projeto: 'note-setup', ferramenta: 'Bash', titulo: 'Rodar comando', alvo: 'npm run build && npm run lint', tipo: 'bash', criado: iso(1000) }
  const LONG_QUESTION = {
    id: 'r2', sessao: 's1', projeto: 'note-setup', ferramenta: 'AskUserQuestion', titulo: 'Pergunta', alvo: '', tipo: 'pergunta', criado: iso(1000),
    perguntas: [
      { pergunta: 'Como você quer o layout da tela de Ajustes? Um texto um pouco maior para ver a quebra de linha no cartão do dock', cabecalho: 'Layout', opcoes: [{ rotulo: 'Painel mais alto', descricao: 'Cabe tudo sem rolar' }, { rotulo: 'Mais compacto', descricao: 'Menos espaço entre os itens' }, { rotulo: 'Com rolagem', descricao: 'A lista rola dentro do cartão' }] },
      { pergunta: 'E o brilho?', cabecalho: 'Brilho', opcoes: [{ rotulo: 'Forte' }, { rotulo: 'Fraco' }] },
    ],
  }

  async function open(name) {
    const v = VARIANTS[name]
    if (v.layout === 'dock') await dockLoad({ settings: { ...DOCK_SETTINGS, ...v }, sessions: IDLE })
    else await load({ settings: { ...SETTINGS, ...v }, sessions: IDLE, placement: NOTCH_PLACEMENT })
    await sleep(700)
    return v.layout === 'dock'
  }
  // Peças na tela e a última área clicável mandada ao host
  const parts = () =>
    evaluate(`(() => [...document.querySelectorAll('[data-part]')].map((n) => { const r = n.getBoundingClientRect(); return { part: n.dataset.part, open: n.dataset.open, hidden: n.dataset.hidden, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(innerHeight - r.bottom) } }))()`)
  const lastBounds = async () => (await evaluate(`window.__sent.filter((m) => m.type === 'bounds').slice(-1)`))[0]
  const sent = async (re) => (await evaluate('window.__sent')).filter((m) => re.test(m.type))
  const hasCard = () => evaluate(`!!document.querySelector('[data-part="card"]')`)
  const cardOpen = () => evaluate(`!!document.querySelector('[data-part="card"][data-open="true"]')`)
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const neko = () => center('button[aria-label="Abrir o painel"]')

  // Confere as regras da área clicável: no Modo Dock 1 ou 2 retângulos, base com 0 em cima e 6 embaixo, cartão encostado;
  // no Modo Notch, sem rects. E nada de cartão passando do fundo.
  async function check(label, docked) {
    await sleep(650) // a área encolhe para o tamanho exato no fim da animação
    const b = await lastBounds()
    const p = await parts()
    const out = []
    if (docked) {
      const rects = b?.rects ?? []
      if (rects.length < 1 || rects.length > 2) out.push(`rects: ${rects.length}`)
      const [base, card] = rects
      const baseEl = p.find((x) => x.part === 'base')
      const cardEl = p.find((x) => x.part === 'card')
      if (base && baseEl && baseEl.hidden !== 'true' && base.y + base.h !== VH) out.push(`base não chega na borda de baixo (${base.y + base.h})`)
      if (base && baseEl && baseEl.hidden !== 'true' && base.y !== baseEl.y) out.push(`base: ${base.y - baseEl.y} px acima do dock`)
      if (card && base && card.y + card.h !== base.y) out.push(`cartão não encosta no dock (${card.y + card.h} x ${base.y})`)
      if (cardEl && !card) out.push('cartão na tela sem retângulo')
      if (cardEl && card && (cardEl.y < card.y || cardEl.y + cardEl.h > card.y + card.h)) out.push('cartão fora do retângulo dele')
      if (cardEl && baseEl && cardEl.y + cardEl.h + 8 !== baseEl.y && baseEl.hidden !== 'true') out.push(`vão cartão-dock: ${baseEl.y - cardEl.y - cardEl.h}`)
    } else if (b?.rects) out.push('Modo Notch mandou rects')
    const clipped = await evaluate(`(() => { const c = document.querySelector('[data-part="card"]'); if (!c) return []; const nb = c.getBoundingClientRect(); const out = [];
      for (const e of c.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (r.bottom > nb.bottom + 0.5) out.push('passa do fundo: ' + (e.textContent || e.tagName).trim().slice(0, 30)); if (r.right > nb.right + 0.5 || r.left < nb.left - 0.5) out.push('lateral: ' + (e.textContent || e.tagName).trim().slice(0, 30)) }
      return [...new Set(out)].slice(0, 6) })()`)
    out.push(...clipped)
    console.log(`  ${label}:`, out.length ? 'PROBLEMA ' + out.join('; ') : 'ok', '| peças', JSON.stringify(p.map((x) => `${x.part}${x.open === 'true' ? '(aberto)' : ''}${x.hidden === 'true' ? '(neko)' : ''} ${x.w}x${x.h}`)), '| bounds', JSON.stringify(b?.rects ?? [b?.x, b?.y, b?.w, b?.h]))
  }
  const shoot = (name, docked, h = 440) => (docked ? shotBottom(name, h) : shot(name, h))

  const variantScenes = {}
  for (const name of Object.keys(VARIANTS)) {
    variantScenes['superficie-' + name] = async () => {
      const docked = await open(name)
      const tag = 's-' + name
      console.log(name)
      await shoot(tag + '-1-repouso', docked, docked ? 120 : 80); await check('repouso', docked)
      // painel: no dock pelo Neko (parar o mouse; no Dock · Neko primeiro aparece o dock); no topo, passando o mouse
      if (docked) {
        const seat = await center('[data-part="base"]')
        await mouse('mouseMoved', seat[0], seat[1]); await sleep(700)
        const n = await neko(); await mouse('mouseMoved', n[0], n[1]); await sleep(900)
      } else if (name === 'notch-neko') { await mouse('mouseMoved', VW / 2, 10); await sleep(900); await mouse('mouseMoved', VW / 2, 60); await sleep(700) } else await hoverOpen()
      await shoot(tag + '-2-painel', docked); await check('painel', docked)
      await mouse('mouseMoved', 5, 5); await sleep(1900)
      // permissão
      await host({ type: 'claude', sessions: IDLE, requests: [PERMISSION], limit: null }); await sleep(500)
      await shoot(tag + '-3-permissao', docked, docked ? 200 : 120); await check('permissão', docked)
      // pergunta longa
      await host({ type: 'claude', sessions: IDLE, requests: [LONG_QUESTION], limit: null }); await sleep(700)
      await shoot(tag + '-4-pergunta', docked, docked ? 440 : 400); await check('pergunta longa', docked)
      await host({ type: 'claude', sessions: IDLE, requests: [], limit: null }); await sleep(600)
      if (docked) {
        // menu de app (botão direito no VS Code): em cima do ícone
        if (name === 'dock-neko') { const seat = await center('[data-part="base"]'); await mouse('mouseMoved', seat[0], seat[1]); await sleep(700) }
        const vs = await center('button[aria-label^="Visual Studio Code"]')
        await click(vs[0], vs[1], 'right'); await sleep(600)
        await shoot(tag + '-5-menu-app', docked, 320); await check('menu de app', docked)
        await mouse('mouseMoved', 5, 5); await sleep(900); await click(5, 5); await sleep(300)
        await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await sleep(500)
        // menu do "^"
        if (name === 'dock-neko') { const seat = await center('[data-part="base"]'); await mouse('mouseMoved', seat[0], seat[1]); await sleep(700) }
        const tray = await center('button[title="Bandeja"]')
        if (tray) {
          await host({ type: 'tray', items: [{ id: 't1', name: 'Discord', icon: null, open: 'window' }, { id: 't2', name: 'Steam', icon: null, open: 'window' }] })
          await click(tray[0], tray[1]); await sleep(600)
          await shoot(tag + '-6-menu-bandeja', docked, 320); await check('menu do ^', docked)
          await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await sleep(500)
        } else console.log('  menu do ^: sem o botão (sem a capacidade tray)')
      }
      // trecho de aviso (bateria): no dock vira trecho ao lado do Neko; no topo, aviso
      await host({ type: 'battery', devices: [{ id: 'dev:mouse', name: 'Mouse sem fio', kind: 'mouse', level: 9, charging: false }] }); await sleep(700)
      await shoot(tag + '-7-aviso', docked, docked ? 120 : 80); await check('aviso', docked)
      await host({ type: 'battery', devices: [] }); await sleep(400)
      // Modo Jogo
      await host({ type: 'game', on: true }); await host({ type: 'fps', fps: 240 }); await sleep(700)
      await shoot(tag + '-8-jogo', docked, docked ? 120 : 80); await check('Modo Jogo', docked)
    }
  }

  return {
    ...variantScenes,

    // Clicar num app com o painel aberto: o app vem, o cartão fecha; parado no Neko não reabre; sair e voltar reabre
    async 'superficie-clique-app'() {
      await open('dock-completo')
      const n = await neko(); await mouse('mouseMoved', n[0], n[1]); await sleep(900)
      console.log('  painel aberto pelo Neko:', await cardOpen())
      const vs = await center('button[aria-label^="Visual Studio Code"]')
      await click(vs[0], vs[1]); await sleep(500)
      console.log('  mandou dockClick:', JSON.stringify((await sent(/^dockClick$/)).slice(-1)), '| cartão sumiu:', !(await hasCard()))
      await mouse('mouseMoved', n[0], n[1]); await sleep(700)
      console.log('  parado 700 ms no Neko depois do clique, reabriu?', await hasCard())
      await mouse('mouseMoved', 5, 5); await sleep(400)
      await mouse('mouseMoved', n[0], n[1]); await sleep(900)
      console.log('  saiu e voltou ao Neko, reabriu?', await cardOpen())
      await shotBottom('s-clique-app-reabriu', 440)
    },

    // Cartão que aparece sozinho: clique em "Permitir" com 100 ms não vale; com 500 ms vale (nos dois modos)
    async 'superficie-permissao-arma'() {
      for (const name of ['dock-completo', 'notch-faixa']) {
        await open(name)
        await host({ type: 'claude', sessions: IDLE, requests: [PERMISSION], limit: null }); await sleep(100)
        await clickText('Permitir')
        const early = (await sent(/^permission$/)).length
        await host({ type: 'claude', sessions: IDLE, requests: [{ ...PERMISSION, id: 'r9' }], limit: null }); await sleep(500)
        await clickText('Permitir')
        const late = (await sent(/^permission$/)).map((m) => m.id)
        console.log(`  ${name}: clique com 100 ms mandou ${early} | com 500 ms mandou ${JSON.stringify(late)}`)
      }
    },

    // Trocar o modo com o painel aberto fecha o painel na hora
    async 'superficie-troca-modo'() {
      await open('dock-completo')
      const n = await neko(); await mouse('mouseMoved', n[0], n[1]); await sleep(900)
      console.log('  painel aberto:', await cardOpen())
      await host({ type: 'placement', ...NOTCH_PLACEMENT }); await sleep(120)
      console.log('  120 ms depois de virar notch, painel aberto?', await evaluate(`!!document.querySelector('.notch[data-open="true"]')`))
    },

    // Do cartão para o dock pelo vão de 8 px (e de volta): o painel não fecha nem pisca
    async 'superficie-vao'() {
      await open('dock-completo')
      const n = await neko(); await mouse('mouseMoved', n[0], n[1]); await sleep(900)
      const c = await evaluate(`(() => { const r = document.querySelector('[data-part="card"]').getBoundingClientRect(); return [r.x + r.width / 2, r.bottom] })()`)
      const closes = async () => (await sent(/^panel$/)).filter((m) => !m.open).length
      const before = await closes()
      for (let y = c[1] - 20; y <= VH - 10; y += 4) { await mouse('mouseMoved', c[0], y); await sleep(30) }
      await sleep(600)
      for (let y = VH - 10; y >= c[1] - 40; y -= 4) { await mouse('mouseMoved', c[0], y); await sleep(30) }
      await sleep(600)
      console.log('  depois de ir e voltar pelo vão: aberto?', await cardOpen(), '| painel fechou no caminho:', (await closes()) - before, 'vez(es)')
    },

    // A Win (shellOpen apps) abre Apps com a busca focada (como o Iniciar); o dock não tem mais o botão ⊞
    async 'superficie-iniciar'() {
      await open('dock-completo')
      console.log('  botão ⊞ no dock (esperado false):', await evaluate(`!!document.querySelector('button[aria-label="Apps: buscar e fixados"], button[aria-label="Iniciar do Windows"]')`))
      await host({ type: 'shellOpen', part: 'apps' }); await sleep(700)
      const st =await evaluate(`(() => { const a = document.activeElement; return { card: !!document.querySelector('[data-part="card"][data-open="true"]'), focused: a && a.tagName === 'INPUT' ? a.placeholder : (a && a.tagName) } })()`)
      console.log('  ⊞:', JSON.stringify(st), '| keyboard:', JSON.stringify((await sent(/^keyboard$/)).slice(-1)))
      await shotBottom('s-iniciar', 440)
    },

    // Dock · Neko: app pedindo atenção (barra escondida) mostra o dock até parar
    async 'superficie-atencao'() {
      await open('dock-neko')
      const base = async () => evaluate(`(() => { const b = document.querySelector('[data-part="base"]'); return b.dataset.hidden === 'true' ? 'neko' : 'dock' })()`)
      console.log('  repouso:', await base())
      await host({ type: 'dockAttention', window: '123', on: true }); await sleep(600)
      console.log('  atenção:', await base(), '| dockWatch:', JSON.stringify((await sent(/^dockWatch$/)).slice(-1)))
      await shotBottom('s-atencao', 120)
      await host({ type: 'dockAttention', window: '123', on: false }); await sleep(600)
      console.log('  parou:', await base())
    },
  }
}
