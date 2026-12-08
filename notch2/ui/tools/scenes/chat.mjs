// Cenas da Q1 (aba Chat com o contexto do dia) e da Q2 (conversa, resposta ao vivo, erros, histórico, módulo): cada cena nas escalas 1,0 e 1,5, com print recortado no painel
// e a conferência de nada sair da caixa (760×310). Também confere o teclado (keyboard on/off) e as animações no fechado.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }. Dados inventados.
export default function scenes(ctx) {
  const { fs, path, OUT, VW, VH, call, evaluate, host, mouse, click, clickText, sleep, iso, load, hoverOpen, dockLoad, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx
  const SCALES = [1, 1.5]
  let dsf = 1.5
  const setScale = async (s) => {
    dsf = s
    await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: s, mobile: false })
  }

  // ---------- Dados ----------
  const pad = (n) => String(n).padStart(2, '0')
  const ymd = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
  const local = (d) => `${ymd(d)}T${pad(d.getHours())}${pad(d.getMinutes())}00`
  const today = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()) }
  const at = (h, m = 0) => { const d = today(); d.setHours(h, m); return d }
  const inMin = (min) => new Date(Math.floor(Date.now() / 60_000) * 60_000 + min * 60_000)
  const vevent = (uid, title, start, end, extra = []) => ['BEGIN:VEVENT', 'UID:' + uid, 'SUMMARY:' + title, 'DTSTART:' + local(start), 'DTEND:' + local(end), ...extra, 'END:VEVENT']
  const allDay = (uid, title) => { const d = today(); const n = new Date(d); n.setDate(d.getDate() + 1); return ['BEGIN:VEVENT', 'UID:' + uid, 'SUMMARY:' + title, 'DTSTART;VALUE=DATE:' + ymd(d), 'DTEND;VALUE=DATE:' + ymd(n), 'END:VEVENT'] }
  const ics = (...events) => ['BEGIN:VCALENDAR', ...events.flat(), 'END:VCALENDAR'].join('\r\n')
  const calendar = (id, name, color, text) => ({ id, name, color, ics: text, fetchedAt: iso(4 * 60_000), loading: false, error: null })
  const agendaMsg = (calendars) => ({ type: 'agenda', calendars, adding: false, addResult: null, max: 5 })

  // 4 eventos de hoje: dia todo, um que já foi, uma reunião com link daqui a pouco e um à noite
  const DAY_AGENDA = agendaMsg([
    calendar('c1', 'Trabalho', 'sky', ics(
      vevent('daily', 'Daily do time', at(9, 30), at(9, 45)),
      vevent('cliente', 'Reunião com cliente: proposta Exemplo', inMin(50), inMin(95), ['DESCRIPTION:Entrar: https://meet.google.com/abc-defg-hij', 'LOCATION:Sala 3']),
    )),
    calendar('c2', 'Pessoal', 'emerald', ics(allDay('aniv', 'Aniversário da Ana'), vevent('academia', 'Academia', at(19), at(20)))),
  ])
  const FULL_AGENDA = agendaMsg([
    calendar('c1', 'Trabalho', 'sky', ics(...Array.from({ length: 15 }, (_, i) => vevent('e' + i, `Compromisso ${i + 1} com um título um pouco maior`, at(7 + Math.floor(i * 0.9), (i * 20) % 60), at(7 + Math.floor(i * 0.9), ((i * 20) % 60) + 15))))),
  ])
  const EMPTY_AGENDA = agendaMsg([calendar('c1', 'Trabalho', 'sky', ics())])

  const notice = (id, source, title, text, msAgo) => ({ id, source, priority: 'normal', title, text, actions: [], at: Date.now() - msAgo })
  const DAY_NOTICES = [
    notice('n1', 'meeting', 'Reunião com cliente em 10 min', 'Google Meet · Trabalho', 5 * 60_000),
    notice('n2', 'battery', 'Fone com bateria baixa', 'Fone Exemplo: 15%', 40 * 60_000),
    notice('n0', 'usage', 'Aviso de ontem', 'não entra', 30 * 3600_000),
  ]
  const FULL_NOTICES = Array.from({ length: 12 }, (_, i) => notice('f' + i, i % 2 ? 'battery' : 'meeting', `Aviso ${i + 1} de hoje`, 'Texto do aviso', i * 60_000))
  const FULL_SESSIONS = Array.from({ length: 7 }, (_, i) => ({ ...SESSIONS[0], id: 'x' + i, titulo: `Sessão ${i + 1} do projeto`, projeto: 'projeto-' + i }))
  const USAGE = { type: 'usage', sources: [{ versao: 1, fonte: 'claude', nome: 'Claude', atualizado: iso(60_000), janelas: [{ id: '5h', rotulo: '5 h', uso: 42, volta: iso(-3_600_000) }, { id: 'semana', rotulo: 'semana', uso: 18 }] }] }

  // ---------- Dados da Q2 (chat de verdade) ----------
  // Linhas do stream-json do fixture (amostra trocada): 0 init, 4-6 pedaços do texto, 12 result
  const STREAM = fs.readFileSync(new URL('../testes/fixtures/chat-stream.jsonl', import.meta.url), 'utf8').trim().split('\n')
  const CONV_ID = '0f0e0d0c-0b0a-4908-8706-050403020100'
  const msg = (role, text, o = {}) => ({ role, text, at: Date.now() - 5 * 60_000, error: null, tokens: null, durationMs: null, model: null, ...o })
  const answer = (text, o = {}) => msg('assistant', text, { tokens: { input: 2, output: 180, cacheRead: 1200, cacheWrite: 900 }, durationMs: 4200, model: 'claude-sonnet-exemplo', ...o })
  const conversation = (messages, o = {}) => ({ id: CONV_ID, title: 'Como está meu dia?', createdAt: Date.now() - 20 * 60_000, updatedAt: Date.now() - 60_000, model: 'sonnet', contextHash: 'abcdef12', messages, ...o })
  const DAY_TALK = [
    msg('user', 'Como está meu dia?'),
    answer('Seu dia tem **3 compromissos**:\n- 09:30 Daily do time (já foi)\n- Reunião com cliente daqui a 50 min, com link\n- 19:00 Academia\n\nTambém há 2 avisos: o fone está com `15%` de bateria.'),
    msg('user', 'Me lembra o que preciso levar para a reunião?'),
    answer('Não tenho a descrição da reunião, só o título. Uma lista curta que costuma servir:\n1. A proposta aberta\n2. Os números do mês\n\n```\nproposta-exemplo.pdf\n```', { model: 'claude-haiku-exemplo', tokens: { input: 2, output: 60, cacheRead: 2100, cacheWrite: 120 }, durationMs: 2100 }),
  ]
  const listItem = (id, title, minAgo, count) => ({ id, title, updatedAt: Date.now() - minAgo * 60_000, count })
  const LIST = [
    listItem(CONV_ID, 'Como está meu dia?', 1, 4),
    listItem('1a2b3c4d-0000-4000-8000-000000000002', 'O que as sessões do Claude estão fazendo?', 90, 2),
    listItem('1a2b3c4d-0000-4000-8000-000000000003', 'Resuma meus avisos', 60 * 26, 6),
    listItem('1a2b3c4d-0000-4000-8000-000000000004', 'Ideias para o jantar de sexta com pouca louça para lavar', 60 * 50, 8),
    listItem('1a2b3c4d-0000-4000-8000-000000000005', 'Explica o erro do build de ontem', 60 * 75, 3),
  ]
  const chatState = (o = {}) => ({ type: 'chatState', available: true, conversation: null, list: [], running: null, error: null, apiKeySource: 'none', ...o })

  // ---------- Montagem ----------
  // Avisos e preferências vivem no localStorage: grava antes de carregar a página.
  // chat = o chatState que o host falso manda (null = host antigo, sem o chat)
  async function chatLoad({ notices = [], prefs = null, agenda = DAY_AGENDA, sessions = SESSIONS, usage = USAGE, dock = false, chat = chatState(), caps = null } = {}) {
    await call('Page.navigate', { url: 'about:blank' }); await sleep(100)
    await load({ sessions: [] }) // abre a origem uma vez para poder gravar
    await evaluate(`localStorage.setItem('notch.notices', ${JSON.stringify(JSON.stringify(notices))}); ${prefs ? `localStorage.setItem('notch.chat.prefs', ${JSON.stringify(JSON.stringify(prefs))})` : `localStorage.removeItem('notch.chat.prefs')`}`)
    if (dock) await dockLoad({ settings: DOCK_SETTINGS, sessions })
    else await load({ settings: SETTINGS, sessions })
    if (caps) await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
    if (agenda) await host(agenda)
    await host(usage ?? { type: 'usage', sources: [] })
    if (chat) await host(chat)
    await sleep(300)
  }
  async function openChat(dock = false) {
    if (dock) {
      const neko = await evaluate(`(() => { const b = document.querySelector('button[aria-label="Abrir o painel"]'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      if (neko) { await click(neko[0], neko[1]); await sleep(750) } else console.log('  Neko do dock não achado')
    } else await hoverOpen()
    await clickText('Chat'); await sleep(400)
  }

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
    const clip = { x: Math.max(0, r.box.x - m), y, width: Math.min(VW, r.box.w + 2 * m), height: Math.min(VH - y, r.box.h + 2 * m), scale: 1 } // a imagem sai em css × escala
    const { data } = await call('Page.captureScreenshot', { format: 'png', clip })
    fs.writeFileSync(path.join(OUT, tag + '.png'), Buffer.from(data, 'base64'))
    console.log(tag, `${r.box.w}×${r.box.h}`, r.out.length ? '\n  ' + r.out.join('\n  ') : 'ok')
  }
  const sent = async (type) => (await evaluate('window.__sent')).filter((m) => m.type === type)
  const each = (fn) => async () => {
    try { for (const s of SCALES) { await setScale(s); await fn() } } finally { await setScale(1.5) }
  }
  const textarea = () => evaluate(`(() => { const t = document.querySelector('textarea[aria-label="Mensagem para o chat"]'); if (!t) return null; const r = t.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const key = async (k, o = {}) => {
    const base = { key: k, code: k, windowsVirtualKeyCode: k === 'Enter' ? 13 : 0, ...o }
    await call('Input.dispatchKeyEvent', { type: 'keyDown', ...base, text: k === 'Enter' ? '\r' : undefined })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
  }

  return {
    // Começo vazio: sem eventos, sem avisos, sem sessões e sem uso (cada seção com o texto de vazio)
    'chat-vazio': each(async () => {
      await chatLoad({ agenda: EMPTY_AGENDA, sessions: [], usage: null }); await openChat(); await snap('chat-vazio')
      console.log('  abas:', JSON.stringify(await evaluate(`[...document.querySelectorAll('nav button')].map((b) => b.textContent.trim())`)))
      console.log('  foco foi sozinho para o campo?', await evaluate(`document.activeElement?.tagName === 'TEXTAREA'`), '| keyboard mandado:', (await sent('keyboard')).length)
    }),

    // Dia normal: 4 eventos, 2 avisos de hoje (o de ontem fica de fora), 2 sessões e uso
    'chat-hoje': each(async () => {
      await chatLoad({ notices: DAY_NOTICES }); await openChat(); await snap('chat-hoje')
    }),

    // Muitos itens: a coluna rola (print do topo e do fim)
    'chat-hoje-cheio': each(async () => {
      await chatLoad({ notices: FULL_NOTICES, agenda: FULL_AGENDA, sessions: FULL_SESSIONS }); await openChat(); await snap('chat-hoje-cheio')
      const scroll = await evaluate(`(() => { const s = [...document.querySelectorAll('.notch-scroll')].find((e) => e.scrollHeight > e.clientHeight + 2 && e.tagName === 'DIV'); if (!s) return null; s.scrollTop = s.scrollHeight; return [s.clientHeight, s.scrollHeight] })()`)
      console.log('  rolagem da coluna (visível, total):', JSON.stringify(scroll))
      await sleep(200); await snap('chat-hoje-cheio-fim')
    }),

    // "Ver o que vai junto": o texto formatado numa caixa com rolagem; desligar Avisos tira a seção do texto
    'chat-junto': each(async () => {
      await chatLoad({ notices: DAY_NOTICES }); await openChat()
      const label = () => evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.startsWith('Ver o que vai junto'))?.textContent`)
      const before = await label()
      await clickText('Ver o que vai junto'); await sleep(250)
      console.log('  texto com tudo ligado:\n    ' + (await evaluate('document.querySelector("pre")?.textContent')).split('\n').join('\n    '))
      await clickText('Fechar a prévia'); await sleep(250)
      await click(...(await evaluate(`(() => { const b = document.querySelector('button[aria-label="Incluir Avisos no chat"]'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`))); await sleep(250)
      const after = await label()
      console.log('  rodapé com avisos:', before, '| sem avisos:', after)
      console.log('  prefs salvas:', await evaluate(`localStorage.getItem('notch.chat.prefs')`))
      await snap('chat-junto-sem-avisos')
      await clickText('Ver o que vai junto'); await sleep(300); await snap('chat-junto')
      const text = await evaluate(`document.querySelector('pre')?.textContent`)
      console.log('  texto (' + (text?.length ?? 0) + ' caracteres):\n    ' + (text ?? '').split('\n').join('\n    '))
      console.log('  sem URL nem local?', !/https?:|Sala 3/.test(text ?? ''), '| sem avisos?', !/Avisos de hoje/.test(text ?? ''))
    }),

    // Digitando: 5 linhas (Shift+Enter, o campo rola depois de 4); teclado liga ao focar e desliga 200 ms depois de sair; Enter envia (Q2)
    'chat-digitando': each(async () => {
      await chatLoad({ notices: DAY_NOTICES }); await openChat()
      const pos = await textarea(); await click(pos[0], pos[1]); await sleep(100)
      const on = (await sent('keyboard')).map((m) => m.on)
      await call('Input.insertText', { text: 'Como está meu dia? ação çã' })
      for (const line of ['Segunda linha', 'Terceira linha', 'Quarta linha', 'Quinta linha (rola)']) { await key('Enter', { modifiers: 8 }); await call('Input.insertText', { text: line }) }
      await sleep(200)
      const value = await evaluate(`document.querySelector('textarea[aria-label="Mensagem para o chat"]').value`)
      console.log('  linhas no campo:', value.split('\n').length, '| primeira linha:', JSON.stringify(value.split('\n')[0]))
      await snap('chat-digitando')
      // sai do campo: clica no título "Hoje" da coluna
      const hoje = await evaluate(`(() => { const e = [...document.querySelectorAll('span')].find((s) => s.textContent === 'Hoje'); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      await click(hoje[0], hoje[1]); await sleep(80)
      const mid = (await sent('keyboard')).map((m) => m.on)
      await sleep(250)
      const end = (await sent('keyboard')).map((m) => m.on)
      console.log('  keyboard ao focar:', JSON.stringify(on), '| 80 ms depois do blur:', JSON.stringify(mid), '| 330 ms:', JSON.stringify(end))
      // rascunho continua ao trocar de aba
      await clickText('Fila'); await sleep(250); await clickText('Chat'); await sleep(300)
      console.log('  rascunho guardado ao trocar de aba?', (await evaluate(`document.querySelector('textarea[aria-label="Mensagem para o chat"]').value`)) === value)
      // contador: aparece acima de 6000 caracteres; abaixo de 8000 o enviar fica ligado e o Enter manda (Q2)
      const p2 = await textarea(); await click(p2[0], p2[1]); await call('Input.insertText', { text: ' ' + 'x'.repeat(6100) }); await sleep(200)
      console.log('  contador:', await evaluate(`[...document.querySelectorAll('span')].find((s) => / \\/ 8\\.000$/.test(s.textContent))?.textContent ?? 'não apareceu'`),
        '| enviar desligado?', await evaluate(`document.querySelector('button[aria-label="Enviar"]').disabled`), '| title:', await evaluate(`document.querySelector('button[aria-label="Enviar"]').title`))
      await key('Enter'); await sleep(200)
      console.log('  Enter mandou chatSend?', (await sent('chatSend')).length === 1, '| campo limpo?', (await evaluate(`document.querySelector('textarea[aria-label="Mensagem para o chat"]').value`)) === '')
      await evaluate(`(() => { const t = document.querySelector('textarea[aria-label="Mensagem para o chat"]'); t.blur() })()`); await sleep(300)
    }),

    // Modo Dock: o painel abre para cima, em cima do dock
    'chat-dock': each(async () => {
      await chatLoad({ notices: DAY_NOTICES, dock: true }); await openChat(true); await snap('chat-dock')
    }),

    // Sem a mensagem agenda (Linux ou host antigo): a seção Agenda some
    'chat-sem-agenda': each(async () => {
      await chatLoad({ notices: DAY_NOTICES, agenda: null }); await openChat(); await snap('chat-sem-agenda')
      console.log('  seção Agenda na tela?', await evaluate(`!!document.querySelector('button[aria-label="Incluir Agenda no chat"]')`))
    }),

    // Painel fechado depois de usar a aba: nenhuma animação infinita
    'chat-fechado': async () => {
      await chatLoad({ notices: DAY_NOTICES }); await openChat()
      await mouse('mouseMoved', 5, VH - 5); await sleep(1500)
      const r = await evaluate(`(() => ({ open: document.querySelector('.notch')?.dataset.open, infinite: document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).map((a) => a.animationName || a.id || a.constructor.name) }))()`)
      console.log('  painel aberto?', r.open, '| animações infinitas:', JSON.stringify(r.infinite))
    },

    // ---------- Q2 ----------
    // Conversa com 2 perguntas: markdown (negrito, lista, código), a linha "Modelo · tokens · tempo" e copiar
    'chat-conversa': each(async () => {
      await chatLoad({ notices: DAY_NOTICES, chat: chatState({ conversation: conversation(DAY_TALK), list: LIST }) }); await openChat(); await snap('chat-conversa')
      const meta = await evaluate(`[...document.querySelectorAll('p,span,div')].filter((e) => !e.children.length && /tokens/.test(e.textContent)).map((e) => e.textContent.trim())`)
      console.log('  linhas de meta:', JSON.stringify(meta))
      console.log('  pediu o estado (chat)?', (await sent('chat')).length > 0, '| html cru na tela?', await evaluate(`!!document.querySelector('.notch script, .notch a')`))
      const copy = await evaluate(`(() => { const b = [...document.querySelectorAll('button')].filter((b) => /copiar/i.test(b.getAttribute('aria-label') || b.title)); if (!b.length) return null; const r = b[b.length - 1].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      if (copy) { await click(copy[0], copy[1]); await sleep(150) }
      console.log('  copiar mandou:', JSON.stringify(await sent('chatCopy')))
      // Enviar: manda o contexto sem a linha "Hoje:" e o hash
      const pos = await textarea(); await click(pos[0], pos[1]); await call('Input.insertText', { text: 'E amanhã?' }); await key('Enter'); await sleep(200)
      const s = (await sent('chatSend')).slice(-1)[0]
      console.log('  chatSend:', JSON.stringify({ text: s?.text, model: s?.model, hash: s?.contextHash, contextStart: s?.context.slice(0, 40), hasHoje: /^Hoje:/m.test(s?.context ?? '') }))
      await evaluate(`document.activeElement?.blur()`); await sleep(300)
    }),

    // Resposta chegando: "Pensando… N s", depois o texto parcial, o botão Parar; ao trocar de aba e acabar, o ponto na aba Chat
    'chat-ao-vivo': each(async () => {
      const started = Date.now() - 3000
      const running = (lines) => chatState({ conversation: conversation([msg('user', 'Como está meu dia?')]), list: LIST.slice(0, 1), running: { turn: 't1', startedAt: started, lines } })
      await chatLoad({ notices: DAY_NOTICES, chat: running(STREAM.slice(0, 2)) }); await openChat(); await sleep(300)
      console.log('  pensando:', await evaluate(`[...document.querySelectorAll('span')].find((s) => s.textContent.startsWith('Pensando'))?.textContent ?? 'não apareceu'`))
      await snap('chat-ao-vivo-pensando')
      await host({ type: 'chatStream', turn: 't1', lines: STREAM.slice(2, 6) }); await sleep(250)
      await snap('chat-ao-vivo')
      console.log('  texto parcial:', JSON.stringify(await evaluate(`document.querySelector('[aria-live="polite"]')?.textContent`)), '| Parar na tela?', await evaluate(`!!document.querySelector('button[aria-label="Parar"]')`))
      // Parar manda chatCancel; reabrir a aba reconstrói o texto pelas linhas do running
      await click(...(await evaluate(`(() => { const r = document.querySelector('button[aria-label="Parar"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`))); await sleep(100)
      console.log('  Parar mandou chatCancel?', (await sent('chatCancel')).length === 1)
      await clickText('Fila'); await sleep(200)
      await host(chatState({ conversation: conversation([msg('user', 'Como está meu dia?'), answer('Bom dia! Sua agenda de hoje tem 2 reuniões.')]), list: LIST.slice(0, 1) })); await sleep(200)
      const dot = await evaluate(`(() => { const b = [...document.querySelectorAll('nav button')].find((b) => b.textContent.trim().startsWith('Chat')); return !!b?.querySelector('.bg-sky-300') })()`)
      console.log('  ponto na aba Chat com a resposta nova?', dot)
      await clickText('Chat'); await sleep(300)
      console.log('  ponto some ao abrir a aba?', !(await evaluate(`(() => { const b = [...document.querySelectorAll('nav button')].find((b) => b.textContent.trim().startsWith('Chat')); return !!b?.querySelector('.bg-sky-300') })()`)))
    }),

    // Erros da resposta: não logado e limite de uso, com "Tentar de novo"
    'chat-erro-login': each(async () => {
      await chatLoad({ chat: chatState({ conversation: conversation([msg('user', 'Como está meu dia?'), msg('assistant', '', { error: 'login' })]), list: LIST.slice(0, 1) }) }); await openChat(); await snap('chat-erro-login')
      await clickText('Tentar de novo'); await sleep(150)
      console.log('  Tentar de novo reenviou:', JSON.stringify((await sent('chatSend')).map((m) => m.text)))
    }),
    'chat-erro-limite': each(async () => {
      await chatLoad({ chat: chatState({ conversation: conversation([msg('user', 'Resuma meus avisos'), msg('assistant', 'Hoje você tem 2 avis', { error: 'limit' })]), list: LIST.slice(0, 1) }) }); await openChat(); await snap('chat-erro-limite')
      // pedido recusado antes de rodar (ocupado)
      await host(chatState({ conversation: conversation(DAY_TALK), list: LIST, error: { kind: 'busy', at: Date.now() } })); await sleep(250); await snap('chat-erro-ocupado')
    }),

    // Histórico por cima das mensagens: lista, apagar com confirmação, abrir
    'chat-historico': each(async () => {
      await chatLoad({ chat: chatState({ conversation: conversation(DAY_TALK), list: LIST }) }); await openChat()
      await clickText('Histórico'); await sleep(250); await snap('chat-historico')
      const trash = await evaluate(`(() => { const b = [...document.querySelectorAll('button[aria-label="Apagar a conversa"]')][1]; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      await click(trash[0], trash[1]); await sleep(200); await snap('chat-historico-apagar')
      // o "Apagar" da confirmação (os ícones de lixeira também têm title "Apagar")
      await click(...(await evaluate(`(() => { const r = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Apagar').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`))); await sleep(150)
      await clickText('Explica o erro do build de ontem'); await sleep(150)
      console.log('  apagar mandou:', JSON.stringify(await sent('chatDelete')), '| abrir mandou:', JSON.stringify(await sent('chatOpen')))
    }),

    // Chave da API em uso (apiKeySource diferente de none): aviso de cobrança à parte
    'chat-chave-api': each(async () => {
      await chatLoad({ chat: chatState({ conversation: conversation(DAY_TALK.slice(0, 2)), list: LIST, apiKeySource: 'ANTHROPIC_API_KEY' }) }); await openChat(); await snap('chat-chave-api')
    }),

    // Sem o claude: com aiChat false a aba some e Ajustes › Módulos mostra "Indisponível"; com o host dizendo available false, o aviso na aba
    'chat-indisponivel': each(async () => {
      await chatLoad({ caps: { aiChat: false }, chat: chatState({ available: false }) }); await hoverOpen()
      console.log('  abas com aiChat false:', JSON.stringify(await evaluate(`[...document.querySelectorAll('nav button')].map((b) => b.textContent.trim())`)))
      await clickText('Ajustes (salvos na hora)'); await sleep(300); await clickText('Módulos'); await sleep(300)
      const row = await evaluate(`(() => { const e = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && x.textContent.trim() === 'Chat de IA'); let p = e; for (let i = 0; i < 4 && p; i++) p = p.parentElement; return p?.textContent.replace(/\\s+/g, ' ').trim() })()`)
      console.log('  linha do módulo:', row)
      await snap('chat-indisponivel-ajustes')
      await chatLoad({ chat: chatState({ available: false }) }); await openChat(); await snap('chat-indisponivel')
      console.log('  enviar desligado?', await evaluate(`document.querySelector('button[aria-label="Enviar"]').disabled`))
    }),

    // Host antigo: sem chatState 2 s depois do pedido, o aviso
    'chat-host-antigo': each(async () => {
      await chatLoad({ chat: null }); await openChat(); await sleep(2300); await snap('chat-host-antigo')
    }),

    // Ajustes › Módulos com o Chat de IA; desligar tira a aba
    'ajustes-modulos-chat': each(async () => {
      await chatLoad({ caps: {} }); await hoverOpen()
      await clickText('Ajustes (salvos na hora)'); await sleep(300); await clickText('Módulos'); await sleep(300)
      await evaluate(`(() => { const e = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && x.textContent.trim() === 'Chat de IA'); e.scrollIntoView({ block: 'center' }) })()`); await sleep(200)
      await snap('ajustes-modulos-chat')
      await clickText('Chat de IA'); await sleep(300)
      const saved = (await sent('notchConfigSave')).slice(-1)[0]
      console.log('  modules.chat salvo:', saved?.modules?.chat)
      await host({ type: 'notchConfig', ...SETTINGS, modules: { ...(SETTINGS.modules ?? {}), ...(saved?.modules ?? {}) } }); await sleep(200)
      await clickText('Ajustes (salvos na hora)'); await sleep(250)
      console.log('  abas com o Chat desligado:', JSON.stringify(await evaluate(`[...document.querySelectorAll('nav button')].map((b) => b.textContent.trim())`)))
    }),
  }
}
