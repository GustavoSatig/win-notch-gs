// Cenas do preview: Visual › Abas e agentes de relance (parte 3 de 6). PREVIEW_SLOT=172.
// 1) Abas só com ícone: 6 células de 38×28 (228 px), selos (Fila, Trabalho e Chat), ponto da ativa, o nome num espaço fixo de 72 px que mostra a aba sob o mouse.
// 2) Agentes de relance com 0, 1, 3 e 9 sessões: bolinhas coloridas no cartão do Claude (até 8 e "+N"), a escolhida guardada por id, e a tela Agentes com o resumo
//    ("N precisam de você · N trabalhando · N terminaram") e uma linha por sessão. Confere o que passa da caixa (CORTE) e o que o preview manda ao host.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365. Uso (em notch2/ui, depois do build): PREVIEW_SLOT=172 node tools/preview.mjs <pasta> abas-icones
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, sleep, iso, load, hoverOpen, SETTINGS, QUEUE } = ctx

  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const press = async (sel) => {
    const at = await center(sel)
    if (!at) { console.log('  não achei:', sel); return false }
    await click(at[0], at[1]); await sleep(450)
    return true
  }

  const MODULES = { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, chat: true, work: true }
  const WORK = { type: 'work', configured: true, items: [{ id: 'feat100001', title: null, status: 'EM_ANDAMENTO', phase: 'running', phaseText: 'Compilando 1/3', container: 'none', done: false, links: [], marks: [], repos: 1, pinned: false, checkedAt: iso(60_000), error: null }], checking: null, updatedAt: iso(60_000), paused: null, error: null, canMark: true, action: null }
  const chatState = (running) => ({ type: 'chatState', available: true, conversation: null, list: [], running, error: null, apiKeySource: 'none' })

  // Sessões inventadas: estados em rodízio (esperando, trabalhando, pronto). Sem pedido aberto de propósito: com pedido o notch abre o cartão do pedido, não o painel
  const STATES = ['esperando', 'trabalhando', 'pronto']
  const sessions = (n) =>
    Array.from({ length: n }, (_, i) => ({
      id: 'sess-' + i, estado: STATES[i % 3], projeto: 'projeto-' + i, titulo: 'Conversa número ' + i + ' com um título comprido para testar o corte', mensagem: 'Qual caminho seguir?', resumo: 'Terminei o que pediu e rodei os testes',
      inicio: iso(120_000), fim: STATES[i % 3] === 'pronto' ? iso(30_000) : null, atualizado: iso(1000 + i * 100), ferramentas: 5 + i, atividade: STATES[i % 3] === 'trabalhando' ? { tipo: 'editar', texto: 'Editando arquivo ' + i + '.tsx' } : undefined,
    }))
  const requestsFor = () => []
  const agentsFor = (n) => ({
    type: 'agents',
    sessions: Array.from({ length: Math.min(n, 4) }, (_, i) => ({
      id: 'sess-' + i,
      info: { versao: 1, sessao: 'sess-' + i, nome: 'Conversa ' + i, modelo: 'Opus', modeloId: 'claude-opus-5-5', esforco: 'high', contexto: i === 0 ? 8 : 20 + i * 18, atualizado: iso(1000) },
      agents: [{ versao: 1, id: 'ag-' + i, sessao: 'sess-' + i, tipo: 'Explore', descricao: 'Procura os destinos', prompt: 'x', segundoPlano: false, estado: 'rodando', inicio: iso(20_000), fim: null, ferramentas: 3, resumo: '', atualizado: iso(1000) }],
    })),
  })

  async function open(v, n = 3) {
    await setView(v)
    await load({ settings: { ...SETTINGS, modules: MODULES, closed: { ...SETTINGS.closed, usage: true, agents: true } }, sessions: sessions(n), requests: requestsFor(n) })
    await host(WORK); await host(agentsFor(n))
    // resposta nova no Chat: um turno que acaba com a aba escondida
    await host(chatState({ turn: 't1', startedAt: Date.now() - 2000, lines: [] })); await sleep(150)
    await host(chatState(null)); await sleep(300)
    await hoverOpen()
  }

  const tabs = () =>
    evaluate(`[...document.querySelectorAll('header nav button[data-tab]')].map((b) => { const r = b.getBoundingClientRect(); return { id: b.dataset.tab, label: b.getAttribute('aria-label'), x: Math.round(r.x * 2) / 2, w: Math.round(r.width * 2) / 2, h: Math.round(r.height * 2) / 2, svg: !!b.querySelector('svg'), active: b.getAttribute('aria-current') === 'true', dot: !!b.querySelector('[data-tab-dot]') } })`)
  const labelBox = () => evaluate(`(() => { const e = document.querySelector('[data-tab-label]'); if (!e) return null; const r = e.getBoundingClientRect(); return { text: e.textContent, x: Math.round(r.x * 2) / 2, w: Math.round(r.width * 2) / 2 } })()`)
  const header = () =>
    evaluate(`(() => {
      const h = document.querySelector('header'); const hb = h.getBoundingClientRect(); const out = [];
      const label = document.querySelector('[data-tab-label]').getBoundingClientRect(); const nav = document.querySelector('header nav').getBoundingClientRect();
      const bell = document.querySelector('header button[title="Avisos"]').getBoundingClientRect();
      const chip = [...document.querySelectorAll('header button')].find((b) => /uso|limite/i.test(b.getAttribute('aria-label') || b.title || ''));
      const c = chip ? chip.getBoundingClientRect() : null;
      if (label.right > (c ? c.left : bell.left) + 0.5) out.push('o nome passa do chip/sino');
      for (const e of h.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (r.width && (r.bottom > hb.bottom + 1 || r.top < hb.top - 1)) out.push('fora do cabeçalho: ' + (e.getAttribute('aria-label') || e.tagName)) }
      return { navW: Math.round(nav.width * 2) / 2, navH: Math.round(nav.height * 2) / 2, headerH: Math.round(hb.height), out: [...new Set(out)].slice(0, 5), chip: !!c }
    })()`)
  const badges = () =>
    evaluate(`(() => { const q = document.querySelector('[data-tab="queue"] [aria-label$="na fila"]'); return { queue: q ? q.textContent.trim() : null, work: !!document.querySelector('[data-tab="work"] [aria-label="build rodando"]'), chat: !!document.querySelector('[data-tab="chat"] [aria-label="resposta nova"]') } })()`)
  // O que passa do fundo ou das laterais do painel, fora de uma área que rola
  const clip = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = []; const limit = nb.bottom - 12;
      const header = n.querySelector('header'); const top = header ? header.getBoundingClientRect().bottom : nb.top;
      const scrollerOf = (e) => { for (let a = e.parentElement; a && a !== n; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if (o === 'auto' || o === 'scroll') return a } return null };
      for (const e of n.querySelectorAll('*')) {
        if (header && header.contains(e)) continue; const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.top < top - 1) continue;
        if (getComputedStyle(e).opacity === '0' || e.closest('.notch-glow') || e.className.toString().includes('notch-glow') || scrollerOf(e)) continue;
        if (r.bottom > limit + 0.5) out.push('passa do fundo: ' + (e.textContent || e.tagName).trim().slice(0, 24) + ' (' + Math.round(r.bottom - limit) + 'px)');
        if (r.right > nb.right - 12 + 0.5 || r.left < nb.left + 12 - 0.5) out.push('lateral: ' + (e.textContent || e.tagName).trim().slice(0, 24));
      }
      return [...new Set(out)].slice(0, 6);
    })()`)
  const dots = () =>
    evaluate(`(() => { const box = document.querySelector('[data-part="session-dots"]'); if (!box) return null; const b = [...box.querySelectorAll('button[data-session]')]; const more = box.querySelector('[data-part="session-more"]'); const r = b[0] ? b[0].getBoundingClientRect() : null; return { count: b.length, current: b.find((x) => x.getAttribute('aria-current') === 'true')?.dataset.session ?? null, more: more ? more.textContent.trim() : null, target: r ? [Math.round(r.width), Math.round(r.height)] : null, colors: b.map((x) => x.firstElementChild.style.background) } })()`)
  const cardTitle = () => evaluate(`(() => { const s = document.querySelector('[data-pane="now"] section'); const t = s && s.querySelector('header span.truncate'); return t ? t.textContent.trim() : null })()`)
  const strip = () =>
    evaluate(`(() => { const s = document.querySelector('[data-part="session-strip"]'); if (!s) return null; const rows = [...s.querySelectorAll('[data-session-row]')]; return { counts: document.querySelector('[data-part="session-counts"]')?.getAttribute('aria-label') ?? null, rows: rows.length, ring: rows.every((r) => { const v = r.querySelector('svg'); return v && Math.round(v.getBoundingClientRect().width) === 18 }), clickable: rows.every((r) => r.tagName === 'BUTTON'), firstProject: rows[0]?.textContent.slice(0, 30) ?? null } })()`)
  const anims = () => evaluate(`document.getAnimations().filter((a) => a.playState === 'running' && a.animationName !== 'spin').length`)

  return {
    async 'abas-icones'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log('== Abas só com ícone, tamanho ' + size)
          await open(v)
          const t = await tabs()
          console.log('  6 abas na ordem:', ok(JSON.stringify(t.map((x) => x.id)) === '["now","queue","work","device","apps","chat"]'))
          console.log('  células 38×28 com ícone:', ok(t.every((x) => x.w === 38 && x.h === 28 && x.svg)))
          const h = await header()
          console.log('  barra de 228 px, cabeçalho sem passar de 28 px de altura, nada fora do cabeçalho:', ok(h.navW === 228 && h.navH === 28 && h.headerH <= 30 && !h.out.length), JSON.stringify(h))
          console.log('  só a Agora ativa, com o ponto:', ok(t.filter((x) => x.active).map((x) => x.id).join() === 'now' && t.filter((x) => x.dot).map((x) => x.id).join() === 'now'))
          const b = await badges()
          console.log('  selos: Fila "3", Trabalho (build rodando) e Chat (resposta nova):', ok(b.queue === String(QUEUE.length) && b.work && b.chat), JSON.stringify(b))
          console.log('  com a Agora ativa o nome ao lado é "Agora":', ok((await labelBox()).text === 'Agora'))
          await shotFull(`abas-icones-${size.toLowerCase()}-repouso`, v)

          // Mouse em cada aba: o nome troca na hora, no mesmo lugar e com a mesma largura; o ponto não sai da ativa
          const slot = await labelBox()
          let still = true
          for (const x of t) {
            const at = await center(`header nav button[data-tab="${x.id}"]`)
            await mouse('mouseMoved', at[0], at[1]); await sleep(120)
            const l = await labelBox()
            const fits = await evaluate(`(() => { const e = document.querySelector('[data-tab-label]'); return e.scrollWidth <= e.clientWidth + 1 })()`)
            const good = l.text === x.label && l.x === slot.x && l.w === slot.w && fits
            if (!good) still = false
            console.log(`  mouse em ${x.label}: nome "${l.text}", espaço fixo (${l.x}, ${l.w}px), cabe sem cortar:`, ok(good))
            if (x.id === 'queue' || x.id === 'chat') await shotFull(`abas-icones-${size.toLowerCase()}-mouse-${x.id}`, v)
          }
          console.log('  o nome nunca mexe o espaço nem a barra:', ok(still && same(t, await tabs())))
          await mouse('mouseMoved', 450, 120); await sleep(150)
          console.log('  mouse fora: volta ao nome da ativa:', ok((await labelBox()).text === 'Agora'))

          // Clicar noutra aba move o ponto e o nome
          await press('header nav button[data-tab="work"]')
          const t2 = await tabs()
          console.log('  clique em Trabalho: ponto e marca passam para ela (um ponto só):', ok(t2.filter((x) => x.dot).map((x) => x.id).join() === 'work' && t2.find((x) => x.id === 'work').active && !t2.find((x) => x.id === 'now').active))
          console.log('  nome da ativa:', ok((await labelBox()).text === 'Trabalho'))
          // Ajustes por cima: nenhuma aba fica marcada
          await press('button[aria-label="Ajustes"]')
          const t3 = await tabs()
          console.log('  Ajustes por cima: nenhuma aba marcada, sem ponto:', ok(t3.every((x) => !x.active && !x.dot)))
          await press('header nav button[data-tab="now"]')
          console.log('  clicar numa aba tira os Ajustes e marca a aba:', ok((await tabs()).find((x) => x.id === 'now').active))
          await sleep(300)
          console.log('  parado depois de trocar de aba (nada anima em repouso):', ok((await anims()) === 0), await anims())
        }
      } finally {
        await resetView()
      }
    },

    // Bolinhas do cartão do Claude e tela Agentes com 0, 1, 3 e 9 sessões
    async 'agentes-relance'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log('== Agentes de relance, tamanho ' + size)

          for (const n of [0, 1]) {
            await open(v, n)
            const d = await dots()
            console.log(`  ${n} sessão(ões): sem bolinhas:`, ok(d === null), '| nada cortado:', ok(!(await clip()).length))
            await shotFull(`agentes-relance-${size.toLowerCase()}-${n}`, v)
          }

          // 3 sessões: 3 bolinhas, a escolhida por id
          await open(v, 3)
          let d = await dots()
          console.log('  3 sessões: 3 bolinhas, sem "+N", a 1ª escolhida:', ok(d && d.count === 3 && d.more === null && d.current), JSON.stringify(d))
          console.log('  cores: a bolinha de quem precisa é azul, a de quem terminou é verde:', ok(d && d.colors.some((c) => /56, 189, 248/.test(c)) && d.colors.some((c) => /52, 211, 153/.test(c))))
          console.log('  alvo de toque no PC: 20 px:', ok(d && d.target[0] === 20))
          const first = await cardTitle()
          const pickId = 'sess-1'
          await press(`[data-part="session-dots"] button[data-session="${pickId}"]`)
          const second = await cardTitle()
          console.log('  clicar na bolinha troca a sessão do cartão:', ok(second && second !== first), `("${first}" → "${second}")`)
          console.log('  a bolinha clicada fica marcada:', ok((await dots()).current === pickId))
          // a lista muda de ordem sozinha (a 2ª passa a esperar resposta e vai para a frente): a escolha continua a mesma
          const reordered = sessions(3).map((s) => (s.id === 'sess-0' ? { ...s, estado: 'pronto', atualizado: iso(100), atividade: undefined } : s.id === 'sess-1' ? { ...s, estado: 'esperando', atividade: undefined } : s))
          await host({ type: 'claude', sessions: reordered, requests: requestsFor(3), limit: null }); await sleep(400)
          console.log('  a lista reordenou: a sessão escolhida continua (por id):', ok((await dots()).current === pickId && (await cardTitle()) === second))
          // a escolhida some da lista: volta para a primeira
          await host({ type: 'claude', sessions: sessions(3).filter((s) => s.id !== pickId), requests: requestsFor(3), limit: null }); await sleep(400)
          const after = await dots()
          console.log('  a escolhida sumiu: volta para a primeira, 2 bolinhas:', ok(after && after.count === 2 && after.current !== pickId), JSON.stringify(after))
          await host({ type: 'claude', sessions: sessions(3), requests: requestsFor(3), limit: null }); await sleep(300)
          await shotFull(`agentes-relance-${size.toLowerCase()}-3-cartao`, v)

          // A tela Agentes com 3 sessões: o resumo e uma linha por sessão (1 espera resposta, 1 trabalha, 1 terminou)
          if (await press('button[title="Ver os agentes"]')) {
            const s = await strip()
            console.log('  tela Agentes (3): resumo "1 precisa de você · 1 trabalhando · 1 terminou":', ok(s && s.counts === '1 precisa de você · 1 trabalhando · 1 terminou'), JSON.stringify(s))
            console.log('  3 linhas, anel de 18 px e clicáveis no PC:', ok(s && s.rows === 3 && s.ring && s.clickable))
            console.log('  nada cortado:', ok(!(await clip()).length), JSON.stringify(await clip()))
            await shotFull(`agentes-relance-${size.toLowerCase()}-3-tela`, v)
            // clicar na linha manda focar a janela do projeto
            await evaluate('window.__sent.length = 0')
            await press('[data-session-row]')
            const sent = (await evaluate('window.__sent')).filter((m) => m.type === 'focus')
            console.log('  clicar na linha manda focar a sessão:', ok(sent.length >= 1), JSON.stringify(sent[0] ?? null))
          }

          // 9 sessões: 8 bolinhas e "+1"; o "+1" leva à escondida
          await open(v, 9)
          d = await dots()
          console.log('  9 sessões: 8 bolinhas e "+1":', ok(d && d.count === 8 && d.more === '+1'), JSON.stringify(d))
          await press('[data-part="session-more"]')
          d = await dots()
          console.log('  o "+1" escolhe a escondida, que ganha bolinha própria:', ok(d && d.count === 8 && d.current === 'sess-8' && d.more === '+1'), JSON.stringify(d))
          console.log('  nada cortado no cartão:', ok(!(await clip()).length), JSON.stringify(await clip()))
          await shotFull(`agentes-relance-${size.toLowerCase()}-9-cartao`, v)
          if (await press('button[title="Ver os agentes"]')) {
            const s = await strip()
            console.log('  tela Agentes (9): resumo "3 precisam de você · 3 trabalhando · 3 terminaram":', ok(s && s.counts === '3 precisam de você · 3 trabalhando · 3 terminaram'), JSON.stringify(s))
            console.log('  9 linhas rolando dentro da tela (nada passa do painel):', ok(s && s.rows === 9 && !(await clip()).length), JSON.stringify(await clip()))
            const scrolls = await evaluate(`(() => { const e = document.querySelector('[data-part="agents-view"] .notch-scroll'); return e ? e.scrollHeight > e.clientHeight : null })()`)
            console.log('  a lista rola (mais linhas que a altura):', ok(scrolls === true))
            await shotFull(`agentes-relance-${size.toLowerCase()}-9-tela`, v)
          }
          console.log('  parado em repouso:', ok((await anims()) === 0), await anims())
        }
      } finally {
        await resetView()
      }
    },
  }

  function same(a, b) {
    return JSON.stringify(a.map(({ id, x, w }) => [id, x, w])) === JSON.stringify(b.map(({ id, x, w }) => [id, x, w]))
  }
}
