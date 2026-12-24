// Cenas do preview: Central › Organização (parte 3 de 3: abas do topo). PREVIEW_SLOT=112.
// O preview não tem host: a cena manda as mensagens (trabalho, uso, subagentes) e confere o que a interface mostra.
// A barra tem no máximo 6 abas (Agora, Fila, Trabalho, Controle, Apps, Chat), "Trabalho" com o nome inteiro ao lado do chip de uso, e não pula
// quando um subagente começa ou termina. Os Agentes são uma tela dentro da Agora: abrem pela linha "N agentes" do cartão do Claude, pela bolinha
// do notch fechado e por `> Agentes`; ‹ e Esc voltam (o 2º Esc fecha o notch). O Esc vai por CDP (Input.dispatchKeyEvent), nunca por window.dispatchEvent.
// Uso: PREVIEW_SLOT=112 node tools/preview.mjs <pasta> abas-topo
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, clickText, sleep, iso, load, hoverOpen, VH, SETTINGS, SESSIONS } = ctx

  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))

  // Mensagens do host: Trabalho configurado (a aba só existe assim), uso da IA (chip no cabeçalho) e subagentes de duas sessões
  const WORK = { type: 'work', configured: true, items: [], checking: null, updatedAt: iso(120000), paused: null, error: null, canMark: true, action: null }
  const USAGE = { type: 'usage', sources: [{ versao: 1, fonte: 'claude', nome: 'Claude', atualizado: iso(1000), janelas: [{ id: '5h', rotulo: '5 h', uso: 42, volta: new Date(Date.now() + 3 * 3600e3).toISOString() }, { id: 'semana', rotulo: 'semana', uso: 18, volta: new Date(Date.now() + 4 * 86400e3).toISOString() }] }] }
  const run = (id, sessao, estado) => ({ versao: 1, id, sessao, tipo: 'Explore', descricao: 'Procura os destinos', prompt: 'x', segundoPlano: false, estado, inicio: iso(20000), fim: estado === 'rodando' ? null : iso(5000), ferramentas: 3, resumo: estado === 'rodando' ? '' : 'ok', atualizado: iso(1000) })
  const AGENTS = { type: 'agents', sessions: SESSIONS.map((s) => ({ id: s.id, info: null, agents: [run('a-' + s.id, s.id, 'rodando'), run('b-' + s.id, s.id, 'pronto')] })) }
  const NO_AGENTS = { type: 'agents', sessions: [] }
  const SETTINGS_TOP = { ...SETTINGS, closed: { ...SETTINGS.closed, usage: true, agents: true } }

  // Abas da barra: id, texto, posição e largura (para comparar com e sem subagente)
  const tabRects = () =>
    evaluate(`[...document.querySelectorAll('header nav button[data-tab]')].map((b) => { const r = b.getBoundingClientRect(); return { id: b.dataset.tab, text: b.getAttribute('aria-label'), x: Math.round(r.x * 2) / 2, w: Math.round(r.width * 2) / 2, active: b.getAttribute('aria-current') === 'true' } })`)
  const header = () =>
    evaluate(`(() => {
      const nav = document.querySelector('header nav'); if (!nav) return null;
      const n = nav.getBoundingClientRect();
      const chip = [...document.querySelectorAll('header button')].find((b) => /uso|limite/i.test(b.getAttribute('aria-label') || b.title || ''));
      const bell = document.querySelector('header button[title="Avisos"]').getBoundingClientRect();
      const c = chip ? chip.getBoundingClientRect() : null;
      return { navRight: Math.round(n.right), chip: c ? [Math.round(c.left), Math.round(c.right)] : null, bell: Math.round(bell.left), navRola: nav.scrollWidth > nav.clientWidth + 1 };
    })()`)
  const panelOpen = () => evaluate(`!!document.querySelector('header nav')`)
  const inAgents = () => evaluate(`!!document.querySelector('[data-part="agents-view"]')`)
  const activeTab = async () => (await tabRects()).find((t) => t.active)?.id ?? null
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const press = async (sel) => {
    const at = await center(sel)
    if (!at) { console.log('  não achei:', sel); return false }
    await click(at[0], at[1]); await sleep(600)
    return true
  }
  // Esc por CDP (o painel não tem foco no preview: o evento chega pela página, como com o teclado aberto pela tecla Win)
  const esc = async () => {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await sleep(600)
  }
  const same = (a, b) => JSON.stringify(a.map(({ id, x, w }) => [id, x, w])) === JSON.stringify(b.map(({ id, x, w }) => [id, x, w]))

  // Painel aberto pelo mouse, com Trabalho configurado e o chip de uso; sem subagente
  async function open(v) {
    await setView(v)
    await load({ settings: SETTINGS_TOP, sessions: SESSIONS })
    await host(WORK); await host(USAGE); await host(NO_AGENTS); await sleep(300)
    await hoverOpen()
  }

  // Notch fechado (faixa, painel só no clique) com a bolinha de subagentes
  async function openClosed() {
    const MODULES = { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true }
    const CLOSED_ALL = { mascot: true, time: true, seconds: true, media: true, limit: true, system: true, queue: true, fps: true, usage: true, agents: true }
    await load({ settings: { ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, closed: CLOSED_ALL, modules: MODULES, openPanel: 'click' }, sessions: SESSIONS, placement: { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' } })
    await host(AGENTS); await host(WORK); await host(USAGE); await sleep(500)
    await mouse('mouseMoved', 5, VH - 5); await sleep(300)
  }

  return {
    async 'abas-topo'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log('== Abas do topo, tamanho ' + size)
          await open(v)

          // Sem subagente: 6 abas na ordem, "Trabalho" inteiro e o chip de uso ao lado, sem sobrepor
          const sem = await tabRects()
          const names = sem.map((t) => t.text.replace(/\d+$/, ''))
          console.log('  abas:', JSON.stringify(names), ok(JSON.stringify(sem.map((t) => t.id)) === '["now","queue","work","device","apps","chat"]' && sem.length <= 6))
          console.log('  "Controle" no lugar de "Note":', ok(names.includes('Controle') && !names.includes('Note')), '| sem aba "Agentes":', ok(!names.includes('Agentes')))
          console.log('  "Trabalho" com o nome inteiro:', ok(sem.find((t) => t.id === 'work')?.text === 'Trabalho'))
          const h = await header()
          console.log('  cabeçalho:', JSON.stringify(h), !h.chip ? 'SEM chip de uso' : h.navRight <= h.chip[0] && h.chip[1] <= h.bell && !h.navRola ? 'ok' : 'SOBREPÕE ou rola')
          await shotFull(`abas-topo-${size.toLowerCase()}-sem-agentes`, v)

          // Um subagente começa: a barra não pula (mesmas posições x e larguras) e a Agora continua marcada
          await host(AGENTS); await sleep(500)
          const com = await tabRects()
          console.log('  com subagente, a barra não pula:', ok(same(sem, com)), '| 6 abas:', ok(com.length === 6))
          await shotFull(`abas-topo-${size.toLowerCase()}-com-agentes`, v)

          // A linha "N agentes" do cartão do Claude abre a tela (dentro da Agora)
          if (await press('button[title="Ver os agentes"]')) {
            console.log('  linha "N agentes" abre a tela:', ok(await inAgents()), '| aba marcada:', await activeTab(), ok((await activeTab()) === 'now'), '| barra igual:', ok(same(sem, await tabRects())))
            await shotFull(`abas-topo-${size.toLowerCase()}-tela-agentes`, v)
            // ‹ volta para o cartão do Claude
            await press('[data-part="agents-view"] button')
            console.log('  ‹ volta:', ok(!(await inAgents()) && (await panelOpen())))
            // Esc volta (o notch continua aberto) e o 2º Esc fecha o notch
            await press('button[title="Ver os agentes"]')
            await esc()
            console.log('  Esc volta e o notch continua aberto:', ok(!(await inAgents()) && (await panelOpen())))
            await press('button[title="Ver os agentes"]')
            await esc(); await esc()
            console.log('  2º Esc fecha o notch:', ok(!(await panelOpen())))
          }

          // Clicar noutra aba com a tela aberta fecha a tela; os subagentes somem com a tela aberta: volta para a Agora e a barra não muda
          await hoverOpen()
          if (await press('button[title="Ver os agentes"]')) {
            await clickText('Fila', 'header button'); await clickText('Agora', 'header button')
            console.log('  trocar de aba fecha a tela:', ok(!(await inAgents())))
            await press('button[title="Ver os agentes"]')
            await host(NO_AGENTS); await sleep(500)
            console.log('  subagentes sumiram: volta para a Agora:', ok(!(await inAgents()) && (await activeTab()) === 'now'), '| barra igual:', ok(same(sem, await tabRects())))
          }
        }
      } finally {
        await resetView()
      }
      await atalhos()
    },
  }

  // Bolinha do notch fechado e `> Agentes`: os dois levam à Agora com a tela dos Agentes
  async function atalhos() {
    await openClosed()
    console.log('== Bolinha do notch fechado')
    if (await press('button[aria-label^="Subagentes"]')) {
      console.log('  abre a Agora com a tela dos Agentes:', ok((await panelOpen()) && (await inAgents()) && (await activeTab()) === 'now'))
    }
    // `> Agentes` na busca da aba Apps
    console.log('== > Agentes (busca da aba Apps)')
    await load({ settings: SETTINGS_TOP, sessions: SESSIONS })
    await host(AGENTS); await host(WORK); await host(USAGE); await sleep(300)
    await hoverOpen()
    await clickText('Apps', 'header button'); await sleep(400)
    const SEARCH = 'input[placeholder^="Buscar app"]'
    await evaluate(`(() => { const i = document.querySelector(${JSON.stringify(SEARCH)}); i?.focus(); i?.select() })()`)
    await call('Input.insertText', { text: '> agentes' }); await sleep(350)
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await sleep(600)
    console.log('  `> Agentes` abre a Agora com a tela dos Agentes:', ok((await inAgents()) && (await activeTab()) === 'now'))
  }
}
