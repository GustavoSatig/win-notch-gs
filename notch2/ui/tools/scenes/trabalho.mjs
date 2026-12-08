// Cenas da N2a (aba Trabalho: tickets, build, container, links e status): cada cena nas escalas 1,0 e 1,5, com print recortado no painel
// e a conferência de nada sair da caixa (760×310). Também confere o workWatch (on ao mostrar a aba, off ao sair) e as animações no fechado.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }. Dados inventados (ids feat/fix/hot1000xx, URLs exemplo.invalid).
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, mouse, click, clickText, sleep, iso, load, hoverOpen, dockLoad, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx
  const SCALES = [1, 1.5]
  let dsf = 1.5
  const setScale = async (s) => {
    dsf = s
    await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: s, mobile: false })
  }

  // ---------- Dados ----------
  const link = (label, kind, id) => ({ label, url: `https://exemplo.invalid/${kind}/${id}` })
  const item = (id, o = {}) => ({
    id, title: null, status: null, phase: 'ok', phaseText: 'Pronto', container: 'none', done: true,
    links: [link('Build', 'build', id)], marks: ['EM_HOMOLOGACAO', 'CONCLUIDO'], repos: 1, pinned: false, checkedAt: iso(2 * 60_000), error: null, ...o,
  })
  const FOUR = [
    item('feat100001', { phase: 'running', phaseText: 'Compilando 1/3', done: false, repos: 2, status: 'EM_ANDAMENTO' }),
    item('feat100004', { phaseText: 'Pronto em 4 min · ação çã ü 😀', container: 'up', links: [link('Container', 'container', 'feat100004'), link('Build', 'build', 'feat100004')], pinned: true, repos: 0 }),
    item('fix100002', { phase: 'failed', phaseText: 'Falhou em modulo-a: teste de integração quebrou no passo 3 de 5', container: 'down', links: [link('Build com falha', 'build', 'fix100002')] }),
    item('hot100003', { phase: 'none', phaseText: 'Sem build', links: [], marks: [] }),
  ]
  const TWELVE = Array.from({ length: 12 }, (_, i) => {
    const id = `${['feat', 'fix', 'hot'][i % 3]}1000${String(10 + i).padStart(2, '0')}`
    const phase = ['running', 'ok', 'failed', 'none'][i % 4]
    return item(id, { phase, phaseText: { running: 'Compilando 2/5', ok: 'Pronto', failed: 'Falhou em modulo-b', none: 'Sem build' }[phase], container: i % 4 === 1 ? 'up' : i % 5 === 0 ? 'offNetwork' : 'none', repos: (i % 3) + (i % 2), pinned: i % 3 === 0 })
  })
  const work = (o = {}) => ({ type: 'work', configured: true, items: FOUR, checking: null, updatedAt: iso(2 * 60_000), paused: null, error: null, canMark: true, action: null, ...o })
  const AGENTS = [{ id: 's1', info: null, agents: [
    { versao: 1, id: 'a1', sessao: 's1', tipo: 'Explore', descricao: 'Procura', prompt: 'x', segundoPlano: false, estado: 'rodando', inicio: iso(20000), fim: null, ferramentas: 3, resumo: '', atualizado: iso(1000) },
  ] }]
  const USAGE = { type: 'usage', sources: [{ versao: 1, fonte: 'claude', nome: 'Claude', atualizado: iso(60_000), janelas: [{ id: '5h', rotulo: '5 h', uso: 42, volta: iso(-3_600_000) }, { id: 'semana', rotulo: 'semana', uso: 18 }] }] }

  // ---------- Montagem ----------
  async function workLoad({ state = work(), notices = [], dock = false, caps = null, agents = false, usage = USAGE } = {}) {
    await call('Page.navigate', { url: 'about:blank' }); await sleep(100)
    await load({ sessions: [] }) // abre a origem uma vez para poder gravar
    await evaluate(`localStorage.setItem('notch.notices', ${JSON.stringify(JSON.stringify(notices))})`)
    if (dock) await dockLoad({ settings: DOCK_SETTINGS, sessions: SESSIONS })
    else await load({ settings: SETTINGS, sessions: SESSIONS })
    if (caps) await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
    if (agents) await host({ type: 'agents', sessions: AGENTS })
    await host(usage ?? { type: 'usage', sources: [] })
    if (state) await host(state)
    await sleep(300)
  }
  async function openWork(dock = false) {
    if (dock) {
      const neko = await evaluate(`(() => { const b = document.querySelector('button[aria-label="Abrir o painel"]'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      if (neko) { await click(neko[0], neko[1]); await sleep(750) } else console.log('  Neko do dock não achado')
    } else await hoverOpen()
    await clickText((await tabs()).includes('Trab.') ? 'Trab.' : 'Trabalho'); await sleep(400) // com as 7 abas o rótulo é curto
  }
  const tabs = () => evaluate(`[...document.querySelectorAll('nav button')].map((b) => b.textContent.trim())`)
  const sent = async (type) => ((await evaluate('window.__sent')) ?? []).filter((m) => m.type === type)
  const center = (sel, index = 0) => evaluate(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})][${index}]; if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const buttonByText = (text, index = 0) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].filter((e) => e.textContent.trim() === ${JSON.stringify(text)} && e.getBoundingClientRect().width)[${index}]; if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)

  // Print recortado no painel (com margem) e conferência: nada fora da caixa; dentro de áreas com rolagem, só a própria área conta
  async function snap(name) {
    const tag = name + '-' + dsf.toFixed(1).replace('.', '_')
    const r = await evaluate(`(() => {
      const n = document.querySelector('[data-part="card"]') || document.querySelector('.notch'); const b = n.getBoundingClientRect();
      const out = [];
      const clipped = (e) => { for (let p = e.parentElement; p && p !== n; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowY + s.overflowX)) return true } return false };
      for (const e of n.querySelectorAll('*')) {
        const q = e.getBoundingClientRect(); if (!q.width || !q.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (!clipped(e) && (q.bottom > b.bottom + 0.5 || q.top < b.top - 0.5 || q.right > b.right + 0.5 || q.left < b.left - 0.5)) out.push('fora da caixa: ' + (e.textContent || e.tagName).trim().slice(0, 40));
        else if (!clipped(e) && !e.children.length && e.textContent.trim() && q.bottom > b.bottom - 10) out.push('encostado no fundo: ' + e.textContent.trim().slice(0, 40));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 50));
      }
      return { box: { x: b.left, y: b.top, w: Math.round(b.width), h: Math.round(b.height) }, out: [...new Set(out)].slice(0, 12) };
    })()`)
    const m = 16
    const y = Math.max(0, r.box.y - m)
    const clip = { x: Math.max(0, r.box.x - m), y, width: Math.min(VW, r.box.w + 2 * m), height: Math.min(VH - y, r.box.h + 2 * m), scale: 1 }
    const { data } = await call('Page.captureScreenshot', { format: 'png', clip })
    fs.writeFileSync(path.join(OUT, tag + '.png'), Buffer.from(data, 'base64'))
    console.log(tag, `${r.box.w}×${r.box.h}`, r.out.length ? '\n  ' + r.out.join('\n  ') : 'ok')
  }
  const each = (fn) => async () => {
    try { for (const s of SCALES) { await setScale(s); await fn() } } finally { await setScale(1.5) }
  }

  return {
    // 4 itens: rodando (ponto âmbar na aba), pronto no ar (fixado), falhou (texto longo cortado), sem build; workWatch on/off
    'trabalho-lista': each(async () => {
      await workLoad(); await hoverOpen()
      const dot = await evaluate(`(() => { const b = [...document.querySelectorAll('nav button')].find((b) => b.textContent.trim().startsWith('Trabalho')); return b?.querySelector('[aria-label]')?.getAttribute('aria-label') ?? null })()`)
      console.log('  abas:', JSON.stringify(await tabs()), '| ponto na aba:', dot)
      await clickText('Trabalho'); await sleep(400)
      await snap('trabalho-lista')
      console.log('  workWatch ao mostrar:', JSON.stringify((await sent('workWatch')).map((m) => m.on)))
      await clickText('Fila'); await sleep(250)
      console.log('  workWatch ao sair:', JSON.stringify((await sent('workWatch')).map((m) => m.on)))
      await clickText('Trabalho'); await sleep(300)
      // Abrir e copiar mandam o id e a URL do item
      const open = await buttonByText('Container ↗'); if (open) { await click(...open); await sleep(150) }
      const copy = await center('button[title^="Copiar o link"]', 1); if (copy) { await click(...copy); await sleep(150) }
      await clickText('Atualizar'); await sleep(150)
      console.log('  workOpen:', JSON.stringify(await sent('workOpen')), '| workCopy:', JSON.stringify(await sent('workCopy')), '| workRefresh:', (await sent('workRefresh')).length)
      // Rodando com a aba à mostra: o ícone do Atualizar gira
      await host(work({ checking: 'feat100001' })); await sleep(200)
      console.log('  Atualizar girando com checking?', await evaluate(`!!document.querySelector('button[title^="Consultar"] .animate-spin')`))
    }),

    // 12 itens, com rolagem
    'trabalho-cheio': each(async () => {
      await workLoad({ state: work({ items: TWELVE }) }); await openWork(); await snap('trabalho-cheio')
      const sc = await evaluate(`(() => { const e = document.querySelector('.notch-scroll'); return e ? { rolagem: e.scrollHeight > e.clientHeight, linhas: e.children.length } : null })()`)
      console.log('  lista:', JSON.stringify(sc))
    }),

    'trabalho-vazio': each(async () => {
      await workLoad({ state: work({ items: [], updatedAt: null }) }); await openWork(); await snap('trabalho-vazio')
    }),

    // Sem login: faixa vermelha com "Copiar comando"; ponto vermelho na aba
    'trabalho-login': each(async () => {
      await workLoad({ state: work({ error: { code: 'login', message: 'Sem login no serviço', help: 'comando-de-login-falso' } }) }); await openWork(); await snap('trabalho-login')
      const dot = await evaluate(`(() => { const b = [...document.querySelectorAll('nav button')].find((b) => b.textContent.trim().startsWith('Trabalho')); return b?.querySelector('[aria-label]')?.getAttribute('aria-label') ?? null })()`)
      await clickText('Copiar comando'); await sleep(150)
      console.log('  ponto na aba:', dot, '| copiar mandou:', JSON.stringify(await sent('workCopy')))
    }),

    'trabalho-pausado': each(async () => {
      await workLoad({ state: work({ paused: 'game' }) }); await openWork(); await snap('trabalho-pausado')
    }),

    // Primeiro clique: "Confirmar?" (âmbar); segundo: manda o workMark; com ação rodando os botões ficam desativados
    'trabalho-confirmar': each(async () => {
      await workLoad(); await openWork()
      const b = await buttonByText('Homologação'); await click(...b); await sleep(200)
      await snap('trabalho-confirmar')
      console.log('  workMark depois do 1º clique:', (await sent('workMark')).length)
      const c = await buttonByText('Confirmar?'); await click(...c); await sleep(200)
      console.log('  workMark depois do 2º:', JSON.stringify(await sent('workMark')))
      await host(work({ action: { id: 'feat100001', status: 'EM_HOMOLOGACAO', state: 'running', previous: null, error: null, at: iso(0) } })); await sleep(200)
      console.log('  botões desativados com ação rodando?', await evaluate(`[...document.querySelectorAll('button')].filter((b) => ['Homologação', 'Concluído'].includes(b.textContent.trim())).every((b) => b.disabled)`))
      await snap('trabalho-marcando')
    }),

    'trabalho-acao-ok': each(async () => {
      const items = FOUR.map((i) => (i.id === 'feat100001' ? { ...i, status: 'EM_HOMOLOGACAO' } : i))
      await workLoad({ state: work({ items, action: { id: 'feat100001', status: 'EM_HOMOLOGACAO', state: 'ok', previous: 'EM_ANDAMENTO', error: null, at: iso(0) } }) }); await openWork(); await snap('trabalho-acao-ok')
      await host(work({ items, action: { id: 'feat100555', status: 'CONCLUIDO', state: 'error', previous: null, error: 'conflict', at: iso(0) } })); await sleep(250); await snap('trabalho-acao-conflito')
    }),

    'trabalho-erro-item': each(async () => {
      const items = FOUR.map((i) => (i.id === 'fix100002' ? { ...i, error: 'timeout' } : i.id === 'hot100003' ? { ...i, error: 'adapter' } : i))
      await workLoad({ state: work({ items, error: { code: 'config', message: 'A pasta do workspace não existe', help: null } }) }); await openWork(); await snap('trabalho-erro-item')
    }),

    // Modo Dock: painel para cima
    'trabalho-dock': each(async () => {
      await workLoad({ dock: true }); await openWork(true); await snap('trabalho-dock')
    }),

    // Cabeçalho com as 7 abas (Agentes com subagente) e o chip de uso: tudo cabe sem sobrepor os botões da direita
    'trabalho-abas': each(async () => {
      await workLoad({ agents: true }); await openWork(); await snap('trabalho-abas')
      const r = await evaluate(`(() => { const nav = document.querySelector('nav'); const last = [...nav.querySelectorAll('button')].pop().getBoundingClientRect(); const bell = document.querySelector('button[title="Avisos"]').getBoundingClientRect(); const chip = [...document.querySelectorAll('header button')].find((b) => /uso|limite/i.test(b.getAttribute('aria-label') || b.title || '')); const c = chip?.getBoundingClientRect(); return { abas: [...nav.querySelectorAll('button')].map((b) => b.textContent.trim()), fimDasAbas: Math.round(last.right), chip: c ? [Math.round(c.left), Math.round(c.right)] : null, sino: Math.round(bell.left), navRolando: nav.scrollWidth > nav.clientWidth } })()`)
      console.log('  cabeçalho:', JSON.stringify(r), r.chip ? (r.fimDasAbas <= r.chip[0] ? 'ok' : 'SOBREPÕE o chip') : r.fimDasAbas <= r.sino ? 'ok' : 'SOBREPÕE o sino')
    }),

    // Capacidade work false (sem config na máquina): nenhuma aba; configured false também esconde
    'trabalho-sem-capacidade': each(async () => {
      await workLoad({ caps: { work: false } }); await hoverOpen()
      console.log('  abas com work false:', JSON.stringify(await tabs()))
      await snap('trabalho-sem-capacidade')
      await workLoad({ state: work({ configured: false, items: [] }) }); await hoverOpen()
      console.log('  abas com configured false:', JSON.stringify(await tabs()), '| workWatch mandado:', (await sent('workWatch')).length)
    }),

    // Fim de build: rodando → pronto e falhou viram avisos na central (sem URL); a central mostra o ícone do Trabalho
    'avisos-trabalho': each(async () => {
      await workLoad(); await hoverOpen()
      await host(work({ items: FOUR.map((i) => (i.id === 'feat100001' ? { ...i, phase: 'ok', phaseText: 'Pronto em 4 min', container: 'up', done: true } : i)) })); await sleep(300)
      const stored = JSON.parse((await evaluate(`localStorage.getItem('notch.notices')`)) || '[]').filter((n) => n.source === 'work')
      console.log('  avisos work:', JSON.stringify(stored.map((n) => ({ title: n.title, text: n.text, priority: n.priority, url: /https?:/.test(JSON.stringify(n)) }))))
      await clickText('Avisos'); await sleep(400); await snap('avisos-trabalho')
    }),

    // Ajustes › Módulos: Trabalho disponível; sem a capacidade, "Indisponível"
    'ajustes-modulos-trabalho': each(async () => {
      for (const [name, caps] of [['ajustes-modulos-trabalho', {}], ['ajustes-modulos-trabalho-indisponivel', { work: false }]]) {
        await workLoad({ caps }); await hoverOpen()
        await clickText('Ajustes (salvos na hora)'); await sleep(300); await clickText('Módulos'); await sleep(300)
        await evaluate(`(() => { const e = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && x.textContent.trim() === 'Trabalho' && !x.closest('nav')); e?.scrollIntoView({ block: 'center' }) })()`); await sleep(200)
        const row = await evaluate(`(() => { const e = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && x.textContent.trim() === 'Trabalho' && !x.closest('nav')); let p = e; for (let i = 0; i < 4 && p; i++) p = p.parentElement; return p?.textContent.replace(/\\s+/g, ' ').trim() })()`)
        console.log('  linha do módulo:', row)
        await snap(name)
      }
    }),

    // Painel fechado depois de usar a aba: nenhuma animação infinita (nem com build rodando)
    'trabalho-fechado': async () => {
      await workLoad({ state: work({ checking: 'feat100001' }) }); await openWork()
      await mouse('mouseMoved', 5, VH - 5); await sleep(1500)
      const r = await evaluate(`(() => ({ open: document.querySelector('.notch')?.dataset.open, infinite: document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).map((a) => a.animationName || a.id || a.constructor.name) }))()`)
      console.log('  painel aberto?', r.open, '| animações infinitas:', JSON.stringify(r.infinite), '| workWatch:', JSON.stringify((await sent('workWatch')).map((m) => m.on)))
    },
  }
}
