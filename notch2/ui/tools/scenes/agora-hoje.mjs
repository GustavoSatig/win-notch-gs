// Cenas do preview: Notch › Organização das abas (parte 1 de 5): o cartão "Hoje" da aba Agora (no lugar do relógio grande e do Neko).
// A Mídia ocupa o alto da coluna da direita e o "Hoje" fica embaixo, em largura inteira: data e hora pequena, próximo evento, uso da IA e subagentes.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365. Roda no Modo Notch (painel aberto passando o mouse) e no Modo Dock (botão "Abrir o painel").
// Uso: node tools/preview.mjs <pasta> agora-hoje
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, sleep, iso, load, dockLoad, hoverOpen, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx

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
    await click(at[0], at[1]); await sleep(600)
    return true
  }
  // Esc por CDP (o painel não tem foco no preview: o evento chega pela página)
  const esc = async () => {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await sleep(600)
  }

  // ---------- Dados ----------
  const pad = (n) => String(n).padStart(2, '0')
  const ymd = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
  const local = (d) => `${ymd(d)}T${pad(d.getHours())}${pad(d.getMinutes())}00`
  const inMin = (min) => new Date(Math.floor(Date.now() / 60_000) * 60_000 + min * 60_000)
  const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
  const vevent = (uid, title, start, end) => ['BEGIN:VEVENT', 'UID:' + uid, 'SUMMARY:' + title, 'DTSTART:' + local(start), 'DTEND:' + local(end), 'END:VEVENT']
  const ics = (...events) => ['BEGIN:VCALENDAR', ...events.flat(), 'END:VCALENDAR'].join('\r\n')
  const agendaMsg = (text) => ({ type: 'agenda', calendars: [{ id: 'c1', name: 'Trabalho', color: 'sky', ics: text, fetchedAt: iso(4 * 60_000), loading: false, error: null }], adding: false, addResult: null, max: 5 })
  // Os eventos de hoje não podem cair em outro dia: perto da meia-noite o "futuro" e o "agora" não se sustentam (a cena avisa)
  const FUTURE_AT = inMin(50)
  const AGENDA_FUTURE = agendaMsg(ics(vevent('cliente', 'Reunião com cliente: proposta Exemplo', FUTURE_AT, inMin(95))))
  const AGENDA_LIVE = agendaMsg(ics(vevent('daily', 'Daily do time', inMin(-10), inMin(40))))
  const AGENDA_EMPTY = agendaMsg(ics())
  const USAGE = { type: 'usage', sources: [{ versao: 1, fonte: 'claude', nome: 'Claude', atualizado: iso(1000), janelas: [{ id: '5h', rotulo: '5 h', uso: 42, volta: new Date(Date.now() + 3 * 3600e3).toISOString() }, { id: 'semana', rotulo: 'semana', uso: 18, volta: new Date(Date.now() + 4 * 86400e3).toISOString() }] }] }
  const NO_USAGE = { type: 'usage', sources: [] }
  const run = (id, sessao, estado) => ({ versao: 1, id, sessao, tipo: 'Explore', descricao: 'Procura os destinos', prompt: 'x', segundoPlano: false, estado, inicio: iso(20000), fim: estado === 'rodando' ? null : iso(5000), ferramentas: 3, resumo: estado === 'rodando' ? '' : 'ok', atualizado: iso(1000) })
  const AGENTS = { type: 'agents', sessions: SESSIONS.map((s) => ({ id: s.id, info: null, agents: [run('a-' + s.id, s.id, 'rodando'), run('b-' + s.id, s.id, 'pronto')] })) }
  const AGENTS_MANY = { type: 'agents', sessions: SESSIONS.map((s) => ({ id: s.id, info: null, agents: Array.from({ length: 12 }, (_, i) => run(`m${i}-${s.id}`, s.id, i < 6 ? 'rodando' : 'pronto')) })) }
  const USAGE_FULL = { ...USAGE, sources: USAGE.sources.map((s) => ({ ...s, janelas: s.janelas.map((j) => ({ ...j, uso: 100 })) })) }
  const NO_AGENTS = { type: 'agents', sessions: [] }
  const MODULES_ON = { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, chat: true }
  const CLOSED = { ...SETTINGS.closed, usage: true, agents: true }

  // Temas (formato do notchConfig, como em estilo.mjs): o padrão não manda `style`; Minimal e Neon conferem o contraste do cartão
  const side = (color, top, moodTint, border, glow) => ({ background: { color, top, moodTint }, border, glow })
  const THEMES = {
    padrao: null,
    minimal: side('#0B0B0D', null, false, { on: false, color: 'neutral', width: 1 }, { on: false, color: 'mood', strength: 'medium' }),
    neon: side('#050507', null, false, { on: true, color: 'mood', width: 2 }, { on: true, color: 'mood', strength: 'strong' }),
  }
  const styleOf = (s) => ({ dockSameAsNotch: true, notch: s, dock: s })

  // Estados da Agora: o que o cartão deve mostrar (os textos esperados e os que não podem aparecer)
  const STATES = {
    evento: { agenda: AGENDA_FUTURE, usage: USAGE, agents: NO_AGENTS, modules: {}, has: [hhmm(FUTURE_AT), 'Reunião com cliente', '42%', '18%'], not: ['agora ·', 'Nada mais', 'Agenda desligada', 'sem leitura'], chip: false },
    agora: { agenda: AGENDA_LIVE, usage: USAGE, agents: NO_AGENTS, modules: {}, has: ['agora', 'Daily do time', '42%'], not: ['Nada mais', 'Agenda desligada'], chip: false },
    vazio: { agenda: AGENDA_EMPTY, usage: NO_USAGE, agents: NO_AGENTS, modules: {}, has: ['Nada mais na agenda hoje', 'Uso da IA: sem leitura'], not: ['%'], chip: false },
    'agenda-off': { agenda: AGENDA_FUTURE, usage: USAGE, agents: NO_AGENTS, modules: { agenda: false }, has: ['Agenda desligada · ligar em Módulos', '42%'], not: ['Reunião com cliente'], chip: false },
    agentes: { agenda: AGENDA_FUTURE, usage: USAGE, agents: AGENTS, modules: {}, has: ['Reunião com cliente', '2/4'], not: [], chip: true },
    // Pior caso da linha: uso em 100% nas duas janelas e dezenas de agentes
    'agentes-cheio': { agenda: AGENDA_EMPTY, usage: USAGE_FULL, agents: AGENTS_MANY, modules: {}, has: ['100%', '12/24'], not: [], chip: true },
    'agentes-sem-uso': { agenda: AGENDA_EMPTY, usage: NO_USAGE, agents: AGENTS, modules: {}, has: ['4 agentes', '2 rodando'], not: [], chip: true },
  }

  // O painel (.notch) e o que passa do fundo (14 px de respiro) ou do cartão fora de uma área que rola (mesma conferência de abas-cabem.mjs)
  const fitCheck = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = []; const limit = nb.bottom - 14;
      const header = n.querySelector('header'); const top = header ? header.getBoundingClientRect().bottom : nb.top;
      const scrollerOf = (e) => { for (let a = e.parentElement; a && a !== n; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if (o === 'auto' || o === 'scroll') return a } return null };
      const label = (e) => (e.textContent || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 26);
      const isDock = !!n.querySelector('button[aria-label="Abrir o painel"]');
      const cardsBottom = Math.max(0, ...[...n.querySelectorAll('section.card')].map((s) => s.getBoundingClientRect().bottom));
      for (const e of n.querySelectorAll('*')) {
        if (header && header.contains(e)) continue;
        const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.top < top - 1) continue;
        if (isDock && r.top >= cardsBottom - 1) continue; // barra do dock, abaixo do painel
        if (getComputedStyle(e).opacity === '0' || e.closest('.notch-glow') || e.className.toString().includes('notch-glow')) continue;
        if (scrollerOf(e)) continue;
        if (r.bottom > limit + 0.5) out.push('passa do fundo: ' + label(e) + ' (' + Math.round(r.bottom - limit) + 'px)');
        if (r.right > nb.right - 14 + 0.5 || r.left < nb.left + 14 - 0.5) out.push('lateral: ' + label(e));
      }
      for (const sec of n.querySelectorAll('section.card')) {
        const sb = sec.getBoundingClientRect(); const o = getComputedStyle(sec).overflowY;
        if (sec.scrollHeight > sec.clientHeight + 1 && o !== 'auto' && o !== 'scroll') out.push('cartão cortado (' + (sec.scrollHeight - sec.clientHeight) + 'px): ' + label(sec));
        for (const e of sec.querySelectorAll('*')) {
          if (scrollerOf(e) && sec.contains(scrollerOf(e))) continue;
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
          if (r.bottom > sb.bottom + 1) out.push('passa do cartão (' + Math.round(r.bottom - sb.bottom) + 'px): ' + label(e));
        }
      }
      return { out: [...new Set(out)].slice(0, 6), cards: n.querySelectorAll('section.card').length };
    })()`)

  // Texto do cartão, caixa do cartão e o que não pode existir mais na Agora
  const todayInfo = () =>
    evaluate(`(() => {
      const t = document.querySelector('[data-part="today"]'); if (!t) return null;
      const r = t.getBoundingClientRect(); const media = t.parentElement;
      const clipped = [...t.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'hidden' && getComputedStyle(e).textOverflow !== 'ellipsis').length;
      return {
        text: t.textContent.replace(/\\s+/g, ' ').trim(),
        h: Math.round(r.height), w: Math.round(r.width), parentW: Math.round(media.getBoundingClientRect().width),
        siblings: media.children.length,
        big: [...document.querySelectorAll('.notch *')].filter((e) => getComputedStyle(e).fontSize === '24px' && e.textContent.trim()).length,
        chip: !!t.querySelector('[data-part="today-agents"]'), usage: !!t.querySelector('[data-part="today-usage"]'),
        clipped,
        // uso e agentes dividem a linha: o conteúdo de um não pode entrar no outro
        overlap: (() => { const u = t.querySelector('[data-part="today-usage"]'); const a = t.querySelector('[data-part="today-agents"]'); if (!u || !a) return false; const left = a.getBoundingClientRect().left; return [...u.querySelectorAll('*')].some((e) => !getComputedStyle(e).textOverflow.includes('ellipsis') && e.getBoundingClientRect().right > left + 0.5) })(),
      };
    })()`)
  const inAgenda = () => evaluate(`!document.querySelector('[data-part="today"]') && [...document.querySelectorAll('.notch button')].some((b) => b.textContent.trim() === 'Agenda')`)
  const inAgents = () => evaluate(`!!document.querySelector('[data-part="agents-view"]')`)
  const inSettingsUsage = () => evaluate(`!!document.querySelector('[data-setting^="usage."]')`)

  // Abre o painel (Notch: mouse no topo; Dock: botão "Abrir o painel") com o estado pedido
  async function boot(mode, v, state, theme = 'padrao') {
    const st = STATES[state]
    await setView(v)
    const style = THEMES[theme] ? { style: styleOf(THEMES[theme]) } : {}
    const modules = { ...MODULES_ON, ...st.modules }
    if (mode === 'dock') await dockLoad({ settings: { ...DOCK_SETTINGS, closed: CLOSED, modules, ...style }, sessions: SESSIONS })
    else await load({ settings: { ...SETTINGS, closed: CLOSED, modules, ...style }, sessions: SESSIONS })
    await host(st.agenda); await host(st.usage); await host(st.agents); await sleep(300)
    if (mode === 'dock') {
      if (!(await press('button[aria-label="Abrir o painel"]'))) return false
      await sleep(400)
    } else await hoverOpen()
    return true
  }

  async function checkState(mode, size, state, theme = 'padrao', extras = false) {
    const v = VIEWS[size]
    const st = STATES[state]
    const tag = `${mode} ${size} ${state}${theme === 'padrao' ? '' : ' (' + theme + ')'}`
    if (!(await boot(mode, v, state, theme))) return
    const info = await todayInfo()
    if (!info) { console.log(`  ${tag}: cartão "Hoje" não existe ERRADO`); return }
    const fit = await fitCheck()
    const missing = st.has.filter((s) => !info.text.includes(s))
    const extra = st.not.filter((s) => info.text.includes(s))
    console.log(`  ${tag}:`, fit.out.length ? 'CORTE ' + fit.out.join(' | ') : 'ok', '| texto', ok(!missing.length && !extra.length), missing.length ? 'falta ' + JSON.stringify(missing) : '', extra.length ? 'sobra ' + JSON.stringify(extra) : '',
      '| sem hora grande', ok(info.big === 0), '| sem cartão do Neko', ok(info.siblings === 2), '| cartão', info.w + 'x' + info.h, ok(info.w === info.parentW), '| chip de agentes', ok(info.chip === st.chip), '| sem texto cortado', ok(info.clipped === 0), '| uso e agentes separados', ok(!info.overlap))
    await shotFull(`agora-hoje-${size.toLowerCase()}-${state}${mode === 'dock' ? '-dock' : ''}${theme === 'padrao' ? '' : '-' + theme}`, v)
    if (!extras) return

    // Clicar no "Hoje" abre a Agenda (ou os Módulos, com a Agenda desligada); voltar (‹ Agenda) devolve o cartão
    if (state === 'agenda-off') {
      await press('[data-part="today"] p')
      console.log(`    ${tag}: clicar no "Hoje" abre os Ajustes em Módulos:`, ok(!(await todayInfo()) && (await evaluate(`!!document.querySelector('[data-setting^="modules."]')`))))
      await clickText('Agora', 'header button'); await sleep(400)
    } else {
      await press('[data-part="today"] p')
      console.log(`    ${tag}: clicar no "Hoje" abre a Agenda:`, ok(await inAgenda()))
      await clickText('Agenda', '.notch button'); await sleep(400)
      console.log(`    ${tag}: ‹ Agenda volta para a Agora:`, ok(!!(await todayInfo())))
      // Esc na Agenda: informação (a Agenda não tem tratamento próprio do Esc; quem decide é o notch)
      await press('[data-part="today"] p')
      await esc()
      console.log(`    ${tag}: Esc na Agenda (informativo): ${(await todayInfo()) ? 'voltou para a Agora' : (await evaluate(`!!document.querySelector('header nav')`)) ? 'ficou na Agenda' : 'fechou o notch'}`)
      if (!(await todayInfo())) await boot(mode, v, state, theme)
    }
    // A linha do uso abre os Ajustes em Claude › Uso da IA
    if (info.usage || state === 'vazio') {
      await press(info.usage ? '[data-part="today"] [data-part="today-usage"]' : '[data-part="today"] button')
      console.log(`    ${tag}: linha do uso abre Ajustes › Claude › Uso da IA:`, ok(await inSettingsUsage()))
      await clickText('Agora', 'header button'); await sleep(400)
    }
    // O chip de agentes abre a tela dos Agentes; o Esc volta
    if (st.chip) {
      await press('[data-part="today"] [data-part="today-agents"]')
      console.log(`    ${tag}: chip de agentes abre os Agentes:`, ok(await inAgents()))
      await esc()
      console.log(`    ${tag}: Esc volta para a Agora:`, ok(!(await inAgents()) && !!(await todayInfo())))
    }
  }

  return {
    async 'agora-hoje'() {
      try {
        const h = new Date().getHours()
        if (h === 23 || h === 0) console.log('  aviso: perto da meia-noite, os estados "evento" e "agora" podem cair em outro dia')
        for (const size of ['M', 'G']) {
          for (const mode of ['notch', 'dock']) {
            console.log(`== Hoje na Agora, ${mode === 'dock' ? 'Modo Dock' : 'Modo Notch'}, tamanho ${size}`)
            for (const state of Object.keys(STATES)) await checkState(mode, size, state, 'padrao', size === 'M')
          }
        }
        // Temas: o padrão já foi acima; Minimal e Neon conferem o cartão (com e sem subagentes)
        console.log('== Hoje na Agora, temas Minimal e Neon')
        for (const theme of ['minimal', 'neon']) for (const state of ['evento', 'agentes']) await checkState('notch', 'M', state, theme)
      } finally {
        await resetView()
      }
    },
  }
}
