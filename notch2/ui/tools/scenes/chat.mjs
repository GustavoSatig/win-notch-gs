// Cenas da Q1 (aba Chat com o contexto do dia): cada cena nas escalas 1,0 e 1,5, com print recortado no painel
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

  // ---------- Montagem ----------
  // Avisos e preferências vivem no localStorage: grava antes de carregar a página
  async function chatLoad({ notices = [], prefs = null, agenda = DAY_AGENDA, sessions = SESSIONS, usage = USAGE, dock = false } = {}) {
    await call('Page.navigate', { url: 'about:blank' }); await sleep(100)
    await load({ sessions: [] }) // abre a origem uma vez para poder gravar
    await evaluate(`localStorage.setItem('notch.notices', ${JSON.stringify(JSON.stringify(notices))}); ${prefs ? `localStorage.setItem('notch.chat.prefs', ${JSON.stringify(JSON.stringify(prefs))})` : `localStorage.removeItem('notch.chat.prefs')`}`)
    if (dock) await dockLoad({ settings: DOCK_SETTINGS, sessions })
    else await load({ settings: SETTINGS, sessions })
    if (agenda) await host(agenda)
    await host(usage ?? { type: 'usage', sources: [] })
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

    // Digitando: 4 linhas (Shift+Enter), Enter sozinho não quebra; teclado liga ao focar e desliga 200 ms depois de sair
    'chat-digitando': each(async () => {
      await chatLoad({ notices: DAY_NOTICES }); await openChat()
      const pos = await textarea(); await click(pos[0], pos[1]); await sleep(100)
      const on = (await sent('keyboard')).map((m) => m.on)
      await call('Input.insertText', { text: 'Como está meu dia? ação çã' })
      await key('Enter')
      for (const line of ['Segunda linha', 'Terceira linha', 'Quarta linha', 'Quinta linha (rola)']) { await key('Enter', { modifiers: 8 }); await call('Input.insertText', { text: line }) }
      await sleep(200)
      const value = await evaluate(`document.querySelector('textarea[aria-label="Mensagem para o chat"]').value`)
      console.log('  linhas no campo:', value.split('\n').length, '| Enter sozinho quebrou?', value.startsWith('Como está meu dia? ação çã\n\n'))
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
      // contador: aparece acima de 6000 caracteres; o botão enviar segue desligado (Q1)
      const p2 = await textarea(); await click(p2[0], p2[1]); await call('Input.insertText', { text: ' ' + 'x'.repeat(6100) }); await sleep(200)
      console.log('  contador:', await evaluate(`[...document.querySelectorAll('span')].find((s) => / \\/ 8\\.000$/.test(s.textContent))?.textContent ?? 'não apareceu'`),
        '| enviar desligado?', await evaluate(`document.querySelector('button[aria-label="Enviar"]').disabled`), '| title:', await evaluate(`document.querySelector('button[aria-label="Enviar"]').title`))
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
  }
}
