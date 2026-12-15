// Cenas da Modos onda 3 (mapa de botões): cada chip, a hora e o "^" abrem o destino da seção 5 de docs/refatoracao-modos-notch-dock.md.
// Conferem o que o painel mostra (aba, Ajustes, Agenda, Note › Segundo plano), o que a interface manda ao host e a tecla Win (shellOpen).
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { VH, call, evaluate, host, mouse, click, clickText, shot, shotBottom, sleep, iso, load, dockLoad, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx

  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const CLOSED_ALL = { mascot: true, time: true, seconds: true, media: true, limit: true, system: true, queue: true, fps: true, usage: true, agents: true }
  const MODULES = { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true }
  const AGENTS = [{ id: 's1', info: null, agents: [
    { versao: 1, id: 'a1', sessao: 's1', tipo: 'Explore', descricao: 'Procura os destinos', prompt: 'x', segundoPlano: false, estado: 'rodando', inicio: iso(20000), fim: null, ferramentas: 3, resumo: '', atualizado: iso(1000) },
    { versao: 1, id: 'a2', sessao: 's1', tipo: 'Plan', descricao: 'Planeja', prompt: 'y', segundoPlano: false, estado: 'pronto', inicio: iso(60000), fim: iso(10000), ferramentas: 5, resumo: 'ok', atualizado: iso(10000) },
  ] }]
  const USAGE = [{ versao: 1, fonte: 'claude', nome: 'Claude', atualizado: iso(1000), janelas: [
    { id: '5h', rotulo: '5 h', uso: 42, volta: new Date(Date.now() + 3 * 3600e3).toISOString() },
    { id: 'semana', rotulo: 'semana', uso: 18, volta: new Date(Date.now() + 4 * 86400e3).toISOString() },
  ] }]
  const LIMIT = { desde: iso(60000), volta: new Date(Date.now() + 2 * 3600e3).toISOString() }
  const IDLE = [SESSIONS[1]]
  // Botões de cada destino (aria-label) e o que o painel tem que mostrar
  const TARGETS = [
    ['Subagentes', 'button[aria-label^="Subagentes"]', 'aba=Agora agentes'],
    ['Fila', 'button[aria-label^="Fila:"]', 'aba=Fila'],
    ['CPU e RAM', 'button[aria-label^="CPU e RAM"]', 'aba=Controle segundo-plano'],
    ['Uso da IA', 'button[aria-label^="Uso da IA"]', 'aba=- ajustes=Claude aba-claude=Uso da IA'],
    ['Limite', 'button[aria-label^="Limite do Claude"]', 'aba=Agora'],
    ['Música', 'button[aria-label^="Música"]', 'aba=Agora'],
    ['Hora', 'button[aria-label="Abrir a Agenda"]', 'aba=Agora agenda'],
  ]

  // Mensagens que o host mandaria com tudo ligado (agentes, uso, limite e módulos)
  async function extras({ modules = MODULES, caps = {} } = {}) {
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
    await host({ type: 'agents', sessions: AGENTS })
    await host({ type: 'usage', sources: USAGE })
    await host({ type: 'claude', sessions: IDLE, requests: [], limit: LIMIT })
    await sleep(500)
    return modules
  }
  async function dock({ modules = MODULES, caps = {} } = {}) {
    await dockLoad({ settings: { ...DOCK_SETTINGS, variant: { notch: 'strip', dock: 'full' }, closed: CLOSED_ALL, modules }, sessions: IDLE })
    await extras({ modules, caps })
  }
  async function strip(openPanel, { modules = MODULES } = {}) {
    await load({ settings: { ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, closed: CLOSED_ALL, modules, openPanel }, sessions: IDLE, placement: NOTCH_PLACEMENT })
    await extras({ modules })
    await mouse('mouseMoved', 5, VH - 5); await sleep(300)
  }

  // O que o painel mostra agora: aba destacada, página dos Ajustes, Agenda, Segundo plano, Avisos e parte da aba Apps
  const probe = () =>
    evaluate(`(() => {
      const card = document.querySelector('[data-part="card"]'); const root = card && card.querySelector('nav') ? card : document.querySelector('.notch');
      if (!root || !root.querySelector('header nav')) return 'fechado';
      const out = [];
      const tab = [...root.querySelectorAll('header nav button')].find((b) => b.className.includes('bg-white/[0.14]'));
      out.push('aba=' + (tab ? tab.firstChild.textContent.trim() : '-'));
      const page = root.querySelector('[aria-current="page"]'); if (page) out.push('ajustes=' + page.textContent.trim());
      if ([...root.querySelectorAll('button[aria-pressed="true"]')].some((b) => b.textContent.trim() === 'Uso da IA')) out.push('aba-claude=Uso da IA');
      if (root.querySelector('.grid-cols-7')) out.push('agenda');
      if (root.querySelector('[data-part="agents-view"]')) out.push('agentes');
      const texts = [...root.querySelectorAll('button')].map((b) => b.textContent.trim());
      if (texts.includes('Segundo plano')) out.push('segundo-plano');
      if (texts.includes('Avisos')) out.push('avisos');
      const pane = root.querySelector('[role="tab"][aria-selected="true"]'); if (pane) out.push('apps=' + pane.firstChild.textContent.trim());
      return out.join(' ');
    })()`)
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const escape = async () => {
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await sleep(600)
    // Com a tela dos Agentes aberta o 1º Esc só volta para a Agora: o 2º fecha o notch
    if (await evaluate(`!!document.querySelector('[data-part="agents-view"]')`)) return escape()
  }
  const sentTypes = async (re) => (await evaluate('window.__sent')).map((m) => m.type).filter((t) => re.test(t))
  const report = (label, got, want) => console.log(`  ${label}: ${got}${want === undefined ? '' : got === want ? ' ok' : ` PROBLEMA (esperado: ${want})`}`)
  // Clica num botão e confere o destino
  async function press([label, sel, want], tag, shoot) {
    const c = await center(sel)
    if (!c) { report(label, 'botão não achado', want); return }
    await click(c[0], c[1]); await sleep(750)
    report(label, await probe(), want)
    if (tag) await shoot(tag)
  }
  const dockShot = (tag) => shotBottom(tag, VH)

  return {
    // Dock · Completo com todos os chips: cada chip, a hora e o "^" (o dock continua embaixo, dá para clicar com o painel aberto)
    async 'botoes-dock'() {
      await dock()
      await shotBottom('b1-dock-todos-chips', 120)
      console.log('  chips-botão no dock:', await evaluate(`[...document.querySelectorAll('[data-part="base"] button[aria-label]')].map((b) => b.getAttribute('aria-label').split(':')[0]).join(', ')`))
      for (const [i, t] of TARGETS.entries()) await press(t, `b1-${i + 1}-${t[0].replace(/\W+/g, '-').toLowerCase()}`, dockShot)
      // "^": menu da Bandeja em cima do botão
      const tray = await center('button[title="Bandeja"]')
      await click(tray[0], tray[1]); await sleep(750)
      const title = await evaluate(`(() => { const c = document.querySelector('[data-part="card"]'); return c ? c.textContent.slice(0, 40) : null })()`)
      report('^ (menu)', title && title.startsWith('Bandeja') ? 'Bandeja' : String(title), 'Bandeja'); await dockShot('b1-8-bandeja')
      // Pedido de Segundo plano não fica preso: Agora → Note mostra a tela principal da Note
      await escape()
      await press(TARGETS[2], null)
      await clickText('Agora'); await sleep(300); await clickText('Controle'); await sleep(500)
      report('Controle depois do Segundo plano', await probe(), 'aba=Controle')
      // fechar e reabrir pelo Neko: a Note volta na principal
      await escape()
      const neko = await center('button[aria-label="Abrir o painel"]'); await click(neko[0], neko[1]); await sleep(750)
      report('reabrir pelo Neko', await probe(), 'aba=Controle')
      console.log('  mandou ao host:', JSON.stringify([...new Set(await sentTypes(/^(dragStart|shellAck|taskbarKey|keyboard)$/))]))
    },

    // Modo Jogo no dock: controle no lugar do Neko e FPS sem clique
    async 'botoes-dock-jogo'() {
      await dock()
      await host({ type: 'game', on: true }); await host({ type: 'fps', fps: 240 }); await sleep(700)
      await shotBottom('b2-dock-jogo', 120)
      const fps = await evaluate(`(() => { const s = [...document.querySelectorAll('[data-part="base"] [title="FPS do jogo"]')]; return s.map((e) => e.closest('button') ? 'botão' : 'sem clique').join(',') })()`)
      report('FPS', fps, 'sem clique')
      await press(TARGETS[2], 'b2-jogo-cpu', dockShot)
    },

    // Faixa com "Painel: clicar": cada chip e a hora abrem o destino (Esc fecha entre um e outro)
    async 'botoes-faixa-clicar'() {
      await strip('click')
      await shot('b3-faixa-clicar', 80)
      for (const [i, t] of TARGETS.entries()) {
        await press(t, i === 0 || i === 2 || i === 6 ? `b3-${i + 1}-${t[0].replace(/\W+/g, '-').toLowerCase()}` : null, (tag) => shot(tag, VH))
        await escape()
      }
      // fora dos chips o clique continua abrindo o painel (última aba)
      const pill = await evaluate(`(() => { const r = document.querySelector('.notch').getBoundingClientRect(); return [r.left + 8, r.top + r.height / 2] })()`)
      await click(pill[0], pill[1]); await sleep(750)
      report('clique fora dos chips', (await probe()) === 'fechado' ? 'fechado' : 'painel', 'painel')
    },

    // Faixa com "Painel: passar": chips não são botão; apertar e arrastar por um chip manda dragStart
    async 'botoes-faixa-passar'() {
      await strip('hover')
      await shot('b4-faixa-passar', 80)
      report('chips-botão', String(await evaluate(`document.querySelectorAll('.notch button[aria-label]').length`)), '0')
      const q = await evaluate(`(() => { const e = document.querySelector('.notch [title="Prompts na fila"]'); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      await mouse('mouseMoved', q[0], q[1]); await mouse('mousePressed', q[0], q[1], 'left', 1)
      await mouse('mouseMoved', q[0] + 40, q[1] + 30, 'left'); await sleep(100)
      await mouse('mouseReleased', q[0] + 40, q[1] + 30, 'left', 1); await sleep(300)
      report('arrastar pelo chip da fila', JSON.stringify(await sentTypes(/^drag/)), '["dragStart","dragEnd"]')
    },

    // Sem o módulo Agenda a hora leva a Ajustes › Módulos; sem a capacidade 'background' o chip de CPU/RAM fica na Note principal
    async 'botoes-sem-agenda'() {
      await dock({ modules: { ...MODULES, agenda: false } })
      await press(['Hora sem Agenda', 'button[aria-label="Abrir a Agenda"]', 'aba=- ajustes=Módulos'], 'b5-sem-agenda', dockShot)
    },
    async 'botoes-sem-background'() {
      await dock({ caps: { background: false } })
      await press(['CPU sem background', 'button[aria-label^="CPU e RAM"]', 'aba=Controle'], 'b6-sem-background', dockShot)
    },

    // Tecla Win (shellOpen) nas 4 partes: igual à base; apps duas vezes pelo teclado fecha. Rodar também no dist da base para comparar
    async 'botoes-shell'() {
      for (const part of ['apps', 'notices', 'device', 'tray']) {
        await dock()
        await host({ type: 'shellOpen', part }); await sleep(800)
        report(`shellOpen ${part}`, `${await probe()} | ack ${JSON.stringify((await evaluate('window.__sent')).filter((m) => m.type === 'shellAck').map((m) => m.part))}`)
      }
      await strip('hover')
      await host({ type: 'shellOpen', part: 'apps' }); await sleep(800)
      report('faixa: Win', await probe())
      await host({ type: 'shellOpen', part: 'apps' }); await sleep(800)
      report('faixa: Win de novo', await probe(), 'fechado')
    },

    // Nome "Bandeja": título do menu do "^" e a parte da aba Apps
    async 'botoes-bandeja'() {
      await dock()
      await host({ type: 'tray', items: [{ id: 't1', name: 'Exemplo', tooltip: 'Exemplo', icon: null, open: 'window', hasWindow: true }] })
      const tray = await center('button[title="Bandeja"]')
      await click(tray[0], tray[1]); await sleep(750); await dockShot('b7-menu-bandeja')
      await escape()
      await host({ type: 'shellOpen', part: 'tray' }); await sleep(800)
      report('Apps › Bandeja', await probe(), 'aba=Apps apps=Bandeja'); await dockShot('b7-apps-bandeja')
    },
  }
}
