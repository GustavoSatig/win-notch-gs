// Cenas (slot 271) do Notch › Reabrir na última aba (parte 1 de 1): o painel que fecha volta como estava se reabrir em até 5 minutos; passou disso, abre na Agora.
// Casos, uma cena por grupo (rodar juntas ou uma por vez):
//   ultima-aba-abas      fechar e reabrir em Agora, Fila, Controle e Apps; "Controle" não volta numa tela interna (Som); Avisos volta a aba de baixo
//   ultima-aba-folhas    Agenda, Agentes, Música e Ajustes (página Teclado) voltam; Ajustes em outra página; tela de Agentes que sumiu não volta
//   ultima-aba-vence     o destino pedido vence a lembrança: cartão "terminou" do Claude (aba Agora), tecla Win (shellOpen), Esc fecha e a lembrança vale de novo
//   ultima-aba-prazo     4 min 50 s volta, 5 min 10 s abre na Agora (Date.now trocado na página); música parou e Agenda desligada: só a aba volta
//   ultima-aba-dock      Modo Dock: abrir pelo Neko e reabrir na última aba
//   ultima-aba-os-dois   "Os dois", lado do notch: fecha pelo mouse e reabre na última aba
// Rodar: PREVIEW_SLOT=271 NOTCH_DIST=<build> node tools/preview.mjs <pasta> ultima-aba-abas,ultima-aba-folhas,ultima-aba-vence,ultima-aba-prazo,ultima-aba-dock,ultima-aba-os-dois
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }. Nenhum dado pessoal: tudo inventado.
export default function scenes(ctx) {
  const { evaluate, host, mouse, click, clickText, clickPane, sleep, load, hoverOpen, shot, dockLoad, call, openAjustes, SETTINGS, SESSIONS, DOCK_SETTINGS, VW, VH, iso } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const MODULES = { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, chat: true }
  const settings = (extra = {}) => ({ ...SETTINGS, modules: MODULES, openPanel: 'hover', ...extra })
  const run = (id, sessao, estado) => ({ versao: 1, id, sessao, tipo: 'Explore', descricao: 'Procura os destinos', prompt: 'x', segundoPlano: false, estado, inicio: iso(20000), fim: estado === 'rodando' ? null : iso(5000), ferramentas: 3, resumo: estado === 'rodando' ? '' : 'ok', atualizado: iso(1000) })
  const AGENTS = { type: 'agents', sessions: SESSIONS.map((s) => ({ id: s.id, info: null, agents: [run('a-' + s.id, s.id, 'rodando'), run('b-' + s.id, s.id, 'pronto')] })) }
  const NO_AGENTS = { type: 'agents', sessions: [] }
  const MEDIA = [{ id: 'm1', app: 'Spotify', title: 'Faixa de teste', artist: 'Artista', playing: true, canPrev: true, canNext: true, position: 42, duration: 210, positionAt: Date.now(), cover: null, icon: null }]
  const DONE = { type: 'claude', sessions: [SESSIONS[0], { ...SESSIONS[1], estado: 'pronto', resumo: 'Corrigi o cálculo da fatura e rodei os testes', fim: iso(0), atualizado: iso(0) }], requests: [], limit: null }

  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const press = async (sel) => {
    const at = await center(sel)
    if (!at) { console.log('  não achei:', sel); return false }
    await click(at[0], at[1]); await sleep(600)
    return true
  }
  const esc = async () => {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await sleep(700)
  }

  // O que o painel mostra: aberto?, aba ativa (null = coberta por Avisos ou visão de tarefas), tela de leitura e, nos Ajustes, a página da coluna
  const state = () =>
    evaluate(`(() => {
      const nav = document.querySelector('header nav'); if (!nav) return { open: false };
      const tab = nav.querySelector('button[data-tab][aria-current="true"]')?.dataset.tab ?? null;
      const settings = Boolean(document.querySelector('[data-settings-pane]'));
      const agora = !document.querySelector('[data-part="today"]') && [...document.querySelectorAll('.notch button')].some((b) => b.textContent.trim() === 'Agenda');
      const sheet = settings ? 'settings' : document.querySelector('[data-part="agents-view"]') ? 'agents' : document.querySelector('[data-part="media-view"]') ? 'media' : agora ? 'calendar' : null;
      const page = settings ? ([...document.querySelectorAll('nav button')].find((b) => b.getAttribute('aria-current') === 'page')?.textContent.trim() ?? null) : null;
      return { open: true, tab, sheet, page, covered: tab === null && !sheet };
    })()`)
  const same = (got, want) => Object.entries(want).every(([k, v]) => got[k] === v)
  const check = async (label, want) => {
    const got = await state()
    console.log(`  ${label}:`, ok(same(got, want)), JSON.stringify(got), same(got, want) ? '' : `(esperado ${JSON.stringify(want)})`)
  }
  // Fecha: mouse sai do notch e espera o atraso de fechar (320 ms) e a animação
  const leave = async () => { await mouse('mouseMoved', 5, VH - 5); await sleep(1000) }
  const closed = async (label) => console.log(`  ${label}:`, ok(!(await state()).open))
  const fakeNow = (ms) => evaluate(`(() => { if (!window.__realNow) { window.__realNow = Date.now; window.__off = 0; Date.now = () => window.__realNow() + window.__off } window.__off = ${ms}; return true })()`)
  const gotoTab = (name) => clickText(name, 'header nav button')
  const openAgenda = () => press('[data-part="today"] p') // a primeira linha do cartão Hoje
  const openAgents = () => press('button[title="Ver os agentes"]')
  const openMedia = () => press('button[aria-label="Abrir a Música"]')

  async function start(extra = {}, sessions = SESSIONS) {
    await load({ settings: settings(extra), sessions })
    await host(AGENTS)
    await host({ type: 'media', sessions: MEDIA })
    await sleep(300)
  }

  return {
    // Cada aba volta; Avisos por cima volta a aba de baixo; tela interna da aba Controle não volta
    async 'ultima-aba-abas'() {
      console.log('== 1) sem lembrança (primeira abertura): Agora')
      await start()
      await hoverOpen()
      await check('primeira abertura', { open: true, tab: 'now', sheet: null })

      console.log('== 2) cada aba fecha e reabre no mesmo lugar')
      for (const [label, id] of [['Fila', 'queue'], ['Controle', 'device'], ['Apps', 'apps'], ['Agora', 'now']]) {
        await gotoTab(label)
        await leave(); await closed(`${label}: fechou`)
        await hoverOpen()
        await check(`${label}: reabriu`, { open: true, tab: id, sheet: null })
      }
      await gotoTab('Fila'); await shot('ultima-aba-1-fila-aberta', VH)
      await leave(); await hoverOpen(); await shot('ultima-aba-1-fila-reaberta', VH)

      console.log('== 3) Avisos por cima: reabre na aba de baixo, sem os Avisos')
      await host({ type: 'shellOpen', part: 'notices' }); await sleep(600)
      await check('Avisos aberto', { open: true, covered: true })
      await leave(); await hoverOpen()
      await check('depois de fechar e reabrir', { open: true, tab: 'queue', sheet: null })

      console.log('== 4) tela interna da aba Controle não volta (Som liga uma leitura ao abrir)')
      await gotoTab('Controle')
      await clickText('Som: saída, microfone e apps'); await sleep(300)
      const inSom = await evaluate(`!document.querySelector('[data-part="tools"]')`)
      console.log('  dentro da tela Som (sem o cartão Sistema):', ok(inSom))
      await leave(); await hoverOpen()
      await check('reabriu na aba Controle', { open: true, tab: 'device', sheet: null })
      console.log('  de volta à tela principal (cartão Sistema à mostra):', ok(await evaluate(`!!document.querySelector('[data-part="tools"]')`)))
      await shot('ultima-aba-2-controle-reaberto', VH)
    },

    // Agenda, Agentes, Música e Ajustes voltam; a tela que sumiu não volta
    async 'ultima-aba-folhas'() {
      await start()
      console.log('== 1) Agenda')
      await hoverOpen(); await openAgenda()
      await check('Agenda aberta', { open: true, tab: 'now', sheet: 'calendar' })
      await leave(); await closed('fechou'); await hoverOpen()
      await check('reabriu na Agenda', { open: true, tab: 'now', sheet: 'calendar' })
      await shot('ultima-aba-3-agenda-reaberta', VH)

      console.log('== 2) Agentes')
      await clickText('Agenda', '.notch button'); await sleep(500); await check('o voltar foi para a Agora', { open: true, tab: 'now', sheet: null })
      await openAgents()
      await check('Agentes aberto', { open: true, tab: 'now', sheet: 'agents' })
      await leave(); await hoverOpen()
      await check('reabriu nos Agentes', { open: true, tab: 'now', sheet: 'agents' })
      await shot('ultima-aba-4-agentes-reaberto', VH)

      console.log('== 3) Música')
      await esc(); await openMedia()
      await check('Música aberta', { open: true, tab: 'now', sheet: 'media' })
      await leave(); await hoverOpen()
      await check('reabriu na Música', { open: true, tab: 'now', sheet: 'media' })
      await shot('ultima-aba-5-musica-reaberta', VH)

      console.log('== 4) Ajustes na página Teclado (não na Geral)')
      await esc(); await openAjustes(); await sleep(400)
      await check('Ajustes aberto na Geral', { open: true, sheet: 'settings', page: 'Geral' })
      await clickPane('Teclado', 'side')
      await check('Ajustes na página Teclado', { open: true, sheet: 'settings', page: 'Teclado' })
      await leave(); await closed('fechou com o mouse')
      await hoverOpen()
      await check('reabriu nos Ajustes › Teclado', { open: true, sheet: 'settings', page: 'Teclado' })
      await shot('ultima-aba-6-ajustes-reaberto', VH)

      console.log('== 5) Ajustes numa página filha (Aparência › Perfis): a coluna mostra a dona')
      await clickPane('Aparência', 'side')
      await leave(); await hoverOpen()
      await check('reabriu nos Ajustes › Aparência', { open: true, sheet: 'settings', page: 'Aparência' })

      console.log('== 6) dos Ajustes para a aba Fila: a lembrança é a última coisa vista (Fila, sem Ajustes)')
      await gotoTab('Fila')
      await leave(); await hoverOpen()
      await check('reabriu na Fila', { open: true, tab: 'queue', sheet: null })

      console.log('== 7) Agentes que sumiram com o painel fechado: volta só a aba Agora')
      await gotoTab('Agora'); await openAgents()
      await check('Agentes aberto', { open: true, sheet: 'agents' })
      await leave(); await host(NO_AGENTS); await sleep(200); await hoverOpen()
      await check('reabriu sem a tela dos Agentes', { open: true, tab: 'now', sheet: null })
    },

    // O destino pedido sempre vence a lembrança
    async 'ultima-aba-vence'() {
      await start()
      console.log('== 1) cartão do Claude ("terminou") abre na Agora, mesmo lembrando a Fila')
      await hoverOpen(); await gotoTab('Fila'); await leave()
      await host(DONE); await sleep(900)
      await shot('ultima-aba-7-cartao-terminou', 140)
      const at = await evaluate(`(() => { const n = document.querySelector('.notch'); if (!n || !n.textContent.includes('Corrigi o cálculo')) return null; const r = n.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      if (!at) console.log('  o cartão "terminou" não apareceu (ajustar a cena)')
      else {
        await click(at[0], at[1]); await sleep(900)
        await check('clicou no cartão', { open: true, tab: 'now', sheet: null })
      }

      console.log('== 2) tecla Win (shellOpen) abre o destino pedido, não a lembrança')
      await gotoTab('Fila'); await leave(); await closed('fechou')
      await host({ type: 'shellOpen', part: 'device' }); await sleep(800)
      await check('Win abre o Controle', { open: true, tab: 'device', sheet: null })
      await host({ type: 'shellOpen', part: 'apps' }); await sleep(500)
      await check('Win+S abre o Apps com o painel aberto', { open: true, tab: 'apps', sheet: null })

      console.log('== 3) lembrança nova depois do destino pedido: abre onde o painel estava ao fechar (Apps)')
      await esc(); await closed('Esc fechou')
      await mouse('mouseMoved', 5, VH - 5); await sleep(400)
      await hoverOpen()
      await check('mouse reabre onde fechou', { open: true, tab: 'apps', sheet: null })

      console.log('== 4) abrir de novo com o painel já aberto não mexe (mouse entra e sai sem fechar)')
      await mouse('mouseMoved', VW / 2, 80); await sleep(400)
      await check('continua no Apps', { open: true, tab: 'apps', sheet: null })
    },

    // Prazo: 4 min 59 s volta; 5 min e 1 ms abre na Agora. Música parou e Agenda desligada: só a aba
    async 'ultima-aba-prazo'() {
      await start()
      await fakeNow(0)
      // O fechar leva ~0,7 s de relógio de verdade antes de reabrir: a cena usa 4 min 50 s e 5 min 10 s (as bordas 4:59 e 5:00,001 estão no last-pane.test.mjs)
      console.log('== 1) 4 min 50 s depois: volta a Fila')
      await hoverOpen(); await gotoTab('Fila'); await leave()
      await fakeNow(4 * 60_000 + 50_000); await hoverOpen()
      await check('4 min 50 s', { open: true, tab: 'queue', sheet: null })

      console.log('== 2) 5 min 10 s depois: Agora')
      await leave(); await fakeNow(4 * 60_000 + 50_000 + 5 * 60_000 + 10_000); await hoverOpen()
      await check('5 min 10 s depois do último fechar', { open: true, tab: 'now', sheet: null })

      console.log('== 3) Ajustes vencidos: abre na Agora, sem Ajustes')
      await openAjustes(); await sleep(300); await clickPane('Teclado', 'side')
      await leave(); await fakeNow(20 * 60_000); await hoverOpen()
      await check('20 min depois', { open: true, tab: 'now', sheet: null })

      console.log('== 4) a música parou com a tela Música lembrada: fica só a aba Agora')
      await openMedia()
      await check('Música aberta', { open: true, sheet: 'media' })
      await leave(); await host({ type: 'media', sessions: [] }); await sleep(200); await hoverOpen()
      await check('reabriu sem a tela Música', { open: true, tab: 'now', sheet: null })

      console.log('== 5) Agenda desligada com a Agenda lembrada: fica só a aba Agora')
      await host({ type: 'media', sessions: MEDIA }); await sleep(200)
      await openAgenda()
      await check('Agenda aberta', { open: true, sheet: 'calendar' })
      await leave(); await host({ type: 'notchConfig', ...settings({ modules: { ...MODULES, agenda: false } }) }); await sleep(300); await hoverOpen()
      await check('reabriu sem a Agenda', { open: true, tab: 'now', sheet: null })
    },

    // Modo Dock: o Neko do dock abre o painel; reabre na última aba
    async 'ultima-aba-dock'() {
      await dockLoad({ settings: { ...DOCK_SETTINGS, modules: MODULES } })
      await mouse('mouseMoved', 5, 5); await sleep(300)
      console.log('== 1) Neko abre na Agora; vai à Fila; Esc; Neko de novo reabre na Fila')
      await clickText('Abrir o painel'); await sleep(900)
      await check('primeira abertura', { open: true, tab: 'now', sheet: null })
      await gotoTab('Fila')
      await esc(); await closed('Esc fechou')
      await clickText('Abrir o painel'); await sleep(900)
      await check('reabriu pelo Neko', { open: true, tab: 'queue', sheet: null })
      await shot('ultima-aba-8-dock', VH)

      console.log('== 2) Ajustes no dock voltam na mesma página')
      await openAjustes(); await sleep(300); await clickPane('Teclado', 'side')
      await esc(); await esc(); await closed('fechou')
      await clickText('Abrir o painel'); await sleep(900)
      const s = await state()
      console.log('  reabriu (Ajustes › Teclado, ou só a aba se o Esc voltou antes):', JSON.stringify(s))
    },

    // "Os dois", lado do notch (a janela do dock fica de fora desta cena: precisa da página extra do dock)
    async 'ultima-aba-os-dois'() {
      await load({ settings: settings({ layout: 'both', variant: { notch: 'neko', dock: 'neko' } }), placement: { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 } })
      await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { dockWindow: true } })
      await host({ type: 'dockWindow', state: 'ready' }); await sleep(900)
      await host(AGENTS); await host({ type: 'media', sessions: MEDIA })
      console.log('== painel do notch: Fila, sai o mouse, volta')
      await hoverOpen(); await gotoTab('Fila')
      await leave(); await closed('fechou')
      await hoverOpen()
      await check('reabriu na Fila', { open: true, tab: 'queue', sheet: null })
    },
  }
}
