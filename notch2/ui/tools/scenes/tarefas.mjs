// Cenas do preview: Notch › Lista de hoje, parte 1 (tarefas). PREVIEW_SLOT=290.
// O preview não tem host: a cena manda a capacidade `tasks`, a lista (`tasks`) e responde sozinha cada `tasksSave` com `tasksResult`.
// O texto das tarefas existe só aqui (exemplos inventados). Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=290 node tools/preview.mjs <pasta-saida> tarefas-vazia,tarefas-lista,tarefas-cheia,tarefas-editar,tarefas-busca,tarefas-cartao,tarefas-falha,tarefas-dois
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, sleep, load, dockLoad, hoverOpen, clipCheck, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx

  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const CAPS = { tasks: true }
  const SEARCH = 'input[placeholder^="Buscar app"]'
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const setBackground = (r, g, b) => call('Emulation.setDefaultBackgroundColorOverride', { color: { r, g, b, a: 1 } })
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const press = async (sel) => {
    const at = await center(sel)
    if (!at) { console.log('  não achei:', sel); return false }
    await click(at[0], at[1]); await sleep(450)
    return true
  }
  const key = async (name, vk, modifiers = 0) => {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: name, code: name, windowsVirtualKeyCode: vk, modifiers })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: vk, modifiers })
    await sleep(450)
  }
  const esc = () => key('Escape', 27)
  const enter = () => key('Enter', 13)
  const altUp = () => key('ArrowUp', 38, 1) // modifiers 1 = Alt
  const sentAll = () => evaluate('window.__sent')
  const sentOf = async (type) => (await sentAll()).filter((m) => m.type === type)
  const clearSent = async () => { await evaluate('window.__sent.length = 0'); answered = 0 }
  const exists = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const focusedIs = (sel) => evaluate(`document.activeElement === document.querySelector(${JSON.stringify(sel)})`)
  const textOf = (sel) => evaluate(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? ''`)

  // O host de mentira: responde cada tasksSave que ainda não foi respondido. `fail`: null = ok | 'io' | 'invalid' = falha | 'silent' = não responde
  let answered = 0
  let fail = null
  async function answer() {
    const all = await sentAll()
    for (const m of all.slice(answered)) {
      if (m.type !== 'tasksSave' || fail === 'silent') continue
      await host({ type: 'tasksResult', seq: m.seq, ok: !fail, reason: fail ?? '' })
    }
    answered = all.length
    await sleep(150)
  }

  const pad = (n) => String(n).padStart(2, '0')
  const dk = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const ago = (days) => { const d = new Date(); d.setDate(d.getDate() - days); return dk(d) }
  const TODAY = ago(0)
  const hex = (n) => n.toString(16).padStart(16, '0')
  const task = (n, text, { day = TODAY, done = false, doneDay } = {}) => ({ id: hex(n), text, day, time: '', alertAt: 0, doneDay: doneDay ?? (done ? TODAY : '') })
  const SAMPLE = [
    task(1, 'Ligar para o dentista e remarcar a limpeza'),
    task(2, 'Comprar cabo USB-C de 2 m', { done: true }),
    task(3, 'Responder o e-mail do orçamento da reforma', { day: ago(1) }),
    task(4, 'Pagar a conta de luz'),
    task(5, 'Separar a roupa para a lavanderia', { done: true }),
    task(6, 'Revisar o texto da apresentação de sexta, com os números do trimestre e as observações da última reunião do time'),
    task(7, 'Marcar o jantar de sábado'),
  ]
  const FULL = Array.from({ length: 50 }, (_, i) => task(100 + i, `Tarefa ${i + 1} de exemplo, um texto um pouco maior para a linha ficar truncada com reticências`, { done: i % 9 === 0 }))
  const HABIT = { id: hex(900), text: 'beber água', days: 127, last: ago(1), streak: 5, prevLast: ago(2), prevStreak: 4 }

  const iso = (ms) => new Date(ms).toISOString()
  const vevent = (title, start, end) => ['BEGIN:VEVENT', 'UID:t1', 'SUMMARY:' + title, 'DTSTART:' + local(start), 'DTEND:' + local(end), 'END:VEVENT']
  const local = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`
  const agendaMsg = (events) => ({ type: 'agenda', calendars: [{ id: 'c1', name: 'Trabalho', color: 'sky', ics: ['BEGIN:VCALENDAR', ...events.flat(), 'END:VCALENDAR'].join('\r\n'), fetchedAt: iso(Date.now() - 4 * 60_000), loading: false, error: null }], adding: false, addResult: null, max: 5 })
  const inMin = (min) => new Date(Math.floor(Date.now() / 60_000) * 60_000 + min * 60_000)

  // Abre o painel com a capacidade ligada e a lista pedida; `listOk:false` simula arquivo travado
  async function boot(v, list, { dock = false, listOk = true, habits = [], agenda = null } = {}) {
    await setView(v)
    if (dock) await dockLoad({ settings: DOCK_SETTINGS, sessions: SESSIONS })
    else await load({ settings: { ...SETTINGS, layout: 'notch' }, sessions: SESSIONS })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: CAPS })
    if (agenda) await host(agenda)
    await clearSent()
    fail = null
    if (dock) {
      await press('button[aria-label="Abrir o painel"]'); await sleep(400)
    } else await hoverOpen()
    await clickText('Agora', 'header button'); await sleep(300)
    await host({ type: 'tasks', ok: listOk, tasks: list, habits })
    await sleep(200)
  }
  // abre a tela Hoje pelo ícone do cartão "Hoje"
  async function openTasks() {
    const done = await press('[data-part="today-tasks"]')
    await sleep(500)
    await host({ type: 'tasks', ok: true, tasks: lastList, habits: lastHabits }) // a tela pede a lista de novo ao abrir
    return done && (await exists('[data-part="tasks-view"]'))
  }
  let lastList = []
  let lastHabits = []
  const bootList = (v, list, opts = {}) => { lastList = list; lastHabits = opts.habits ?? []; return boot(v, list, opts) }
  // a tela Hoje e o cartão dentro do painel (.notch): nada passando do fundo ou das laterais fora de uma área que rola
  const fitCheck = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = []; const limit = nb.bottom - 14;
      const scrolls = (e) => { for (let a = e.parentElement; a && a !== n; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if (o === 'auto' || o === 'scroll') return true } return false };
      for (const e of n.querySelectorAll('[data-part="tasks-view"] *, [data-part="today"] *')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.closest('.notch-glow') || e.className.toString().includes('notch-glow') || scrolls(e)) continue;
        if (r.bottom > limit + 0.5) out.push('passa do fundo: ' + (e.textContent || e.tagName).trim().slice(0, 26) + ' (' + Math.round(r.bottom - limit) + 'px)');
        if (r.right > nb.right - 14 + 0.5 || r.left < nb.left + 14 - 0.5) out.push('lateral: ' + (e.textContent || e.tagName).trim().slice(0, 26));
      }
      return [...new Set(out)].slice(0, 6);
    })()`)
  const check = async (tag) => {
    const out = await fitCheck()
    console.log(`  ${tag}:`, out.length ? 'CORTE ' + out.join(' | ') : 'ok')
    await clipCheck()
  }
  const typeIn = async (sel, text, replace = true) => {
    await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.focus(); ${replace ? 'e.select()' : ''} })()`)
    await sleep(120)
    await call('Input.insertText', { text })
    await sleep(250)
  }
  const rows = () => evaluate(`[...document.querySelectorAll('[data-task-row][data-task-done], [data-part="tasks-list"] [data-task-row]')].map((e) => e.textContent.trim().slice(0, 40))`)
  const rowTexts = () => evaluate(`[...document.querySelectorAll('[data-part="tasks-list"] [data-task-text]')].map((e) => e.textContent.trim())`)
  const lastSave = async () => (await sentOf('tasksSave')).at(-1)
  const keyboardMsgs = async () => (await sentOf('keyboard')).map((m) => m.on)

  return {
    // Sem nenhuma tarefa: tela vazia e sem exemplo; Enter no campo cria e continua no campo
    async 'tarefas-vazia'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Tarefas vazia, tamanho ${size}`)
          await bootList(v, [])
          console.log('  o cartão "Hoje" tem o ícone da lista, sem número:', ok((await exists('[data-part="today-tasks"]')) && !/\d/.test(await textOf('[data-part="today-tasks"]'))))
          console.log('  abriu pelo ícone:', ok(await openTasks()))
          console.log('  estado vazio (sem tarefa de exemplo) e sem contador:', ok((await exists('[data-part="tasks-empty"]')) && !(await exists('[data-part="tasks-count"]')) && (await rowTexts()).length === 0))
          console.log('  o campo não foca sozinho:', ok(!(await focusedIs('[data-part="tasks-input"]'))))
          await shotFull(`tarefas-vazia-${size.toLowerCase()}`, v)
          await check(`vazia ${size}`)
          if (size !== 'M') continue
          await clearSent()
          await typeIn('[data-part="tasks-input"]', '  comprar   pão ')
          await enter(); await answer()
          const save = await lastSave()
          console.log('  Enter grava na hora (sem espera) a tarefa limpa:', ok(save && save.tasks.length === 1 && save.tasks[0].text === 'comprar pão' && save.tasks[0].day === TODAY && save.habits.length === 0))
          console.log('  o campo limpa e continua com o foco:', ok((await evaluate(`document.querySelector('[data-part="tasks-input"]').value`)) === '' && (await focusedIs('[data-part="tasks-input"]'))))
          console.log('  a tarefa aparece e o contador mostra "0 de 1":', ok((await rowTexts()).length === 1 && /0 de 1/.test(await textOf('[data-part="tasks-count"]'))))
          console.log('  mandou keyboard {on:true}:', ok((await keyboardMsgs()).includes(true)))
          console.log('  nada no localStorage:', ok(!(await evaluate(`JSON.stringify({...localStorage}).includes('comprar')`))))
        }
      } finally { await resetView() }
    },

    // 7 tarefas, 2 feitas, uma de ontem, uma muito longa: contador, risco, "de ontem", marcar manda um tasksSave
    async 'tarefas-lista'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Tarefas com lista, tamanho ${size}`)
          await bootList(v, SAMPLE, { habits: [HABIT] })
          console.log('  o cartão mostra 2/8 (as 2 feitas de 7 tarefas, mais o hábito de todo dia que ainda não foi marcado hoje):', ok(/2\/8/.test(await textOf('[data-part="today-tasks"]'))))
          await openTasks()
          console.log('  7 linhas e contador "2 de 8" (o hábito de hoje conta):', ok((await rowTexts()).length === 7 && /2 de 8/.test(await textOf('[data-part="tasks-count"]'))))
          console.log('  a pendente de ontem traz "de ontem":', ok(/de ontem/.test(await textOf('[data-part="tasks-list"]'))))
          console.log('  duas feitas riscadas:', ok((await evaluate(`document.querySelectorAll('[data-task-done]').length`)) === 2))
          console.log('  a tarefa longa fica numa linha só (truncada):', ok(await evaluate(`(() => { const e = [...document.querySelectorAll('[data-task-text]')].find((x) => x.textContent.startsWith('Revisar')); return e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth > e.clientWidth })()`)))
          console.log('  as caixinhas têm role checkbox e aria-checked:', ok(await evaluate(`[...document.querySelectorAll('[data-task-check]')].every((e) => e.getAttribute('role') === 'checkbox' && e.hasAttribute('aria-checked'))`)))
          await shotFull(`tarefas-lista-${size.toLowerCase()}`, v)
          await check(`lista ${size}`)
          if (size !== 'M') continue
          // com o mouse na linha: Subir e lixeira, sem o texto pular
          const before = await evaluate(`Math.round(document.querySelectorAll('[data-task-text]')[3].getBoundingClientRect().width)`)
          const at = await center('[data-part="tasks-list"] li:nth-child(4)')
          await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at[0], y: at[1] }); await sleep(300)
          const after = await evaluate(`Math.round(document.querySelectorAll('[data-task-text]')[3].getBoundingClientRect().width)`)
          console.log('  com o mouse na linha o texto não pula:', ok(before === after), before, after)
          await shotFull('tarefas-lista-hover', v)
          await clearSent()
          await press('[data-part="tasks-list"] li:nth-child(1) [data-task-check]'); await answer()
          const save = await lastSave()
          console.log('  marcar manda um tasksSave com doneDay de hoje e os hábitos de volta:', ok(save && save.tasks[0].doneDay === TODAY && save.habits.length === 1 && save.habits[0].streak === 5))
          console.log('  contador "3 de 8":', ok(/3 de 8/.test(await textOf('[data-part="tasks-count"]'))))
          await clearSent()
          await press('[data-part="tasks-list"] li:nth-child(1) [data-task-check]'); await answer()
          console.log('  desmarcar volta ao não feito:', ok((await lastSave()).tasks[0].doneDay === ''))
          await clearSent()
          await press('[data-part="tasks-list"] li:nth-child(4) [data-task-up]'); await answer()
          console.log('  Subir troca com a de cima:', ok((await lastSave()).tasks[2].text.startsWith('Pagar') && (await rowTexts())[2].startsWith('Pagar')))
          await clearSent()
          await press('[data-part="tasks-list"] li:nth-child(1) [data-task-trash]')
          console.log('  1º clique na lixeira arma "Apagar?" sem apagar:', ok((await sentOf('tasksSave')).length === 0 && /Apagar\?/.test(await textOf('[data-part="tasks-list"] li:nth-child(1) [data-task-trash]'))))
          await shotFull('tarefas-lista-apagar', v)
          await press('[data-part="tasks-list"] li:nth-child(1) [data-task-trash]'); await answer()
          console.log('  2º clique apaga e manda um tasksSave:', ok((await sentOf('tasksSave')).length === 1 && (await rowTexts()).length === 6))
        }
      } finally { await resetView() }
    },

    // 50 tarefas: campo desligado com o aviso, rolagem por dentro
    async 'tarefas-cheia'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Tarefas cheia, tamanho ${size}`)
          await bootList(v, FULL)
          await openTasks()
          console.log('  50 linhas, campo desligado com o aviso:', ok((await rowTexts()).length === 50 && (await evaluate(`document.querySelector('[data-part="tasks-input"]').disabled`)) && /Já são 50/.test(await evaluate(`document.querySelector('[data-part="tasks-input"]').placeholder`))))
          console.log('  a lista rola por dentro:', ok(await evaluate(`(() => { const l = document.querySelector('[data-part="tasks-list"]'); return l.scrollHeight > l.clientHeight + 1 })()`)))
          await shotFull(`tarefas-cheia-${size.toLowerCase()}`, v)
          await check(`cheia ${size}`)
        }
      } finally { await resetView() }
    },

    // Editar na linha: Enter salva, Esc desiste, vazio volta ao anterior, Alt+↑ sobe sem sair do campo
    async 'tarefas-editar'() {
      try {
        const v = VIEWS.M
        await bootList(v, SAMPLE)
        await openTasks()
        const first = (await rowTexts())[0]
        console.log('== 1) Enter salva')
        await clearSent()
        await press('[data-part="tasks-list"] li:nth-child(1) [data-task-text]')
        console.log('  clicar no texto abre o campo com foco:', ok(await focusedIs('[data-task-edit]')))
        await shotFull('tarefas-editar-campo', v)
        await typeIn('[data-task-edit]', 'Ligar para o dentista e marcar a limpeza')
        await enter(); await answer()
        console.log('  um tasksSave com o texto novo, e o campo fecha:', ok((await sentOf('tasksSave')).length === 1 && (await lastSave()).tasks[0].text === 'Ligar para o dentista e marcar a limpeza' && !(await exists('[data-task-edit]'))))
        console.log('== 2) Esc desiste')
        await clearSent()
        await press('[data-part="tasks-list"] li:nth-child(4) [data-task-text]')
        await typeIn('[data-task-edit]', 'texto que não vale')
        await esc()
        console.log('  Esc fecha só a edição (a tela continua) e não grava:', ok(!(await exists('[data-task-edit]')) && (await exists('[data-part="tasks-view"]')) && (await sentOf('tasksSave')).length === 0 && !(await rowTexts()).includes('texto que não vale')))
        console.log('== 3) texto vazio volta ao anterior')
        const fourth = (await rowTexts())[3]
        await press('[data-part="tasks-list"] li:nth-child(4) [data-task-text]')
        await typeIn('[data-task-edit]', '   ')
        await enter(); await sleep(300)
        console.log('  o texto anterior fica e nada é gravado:', ok((await rowTexts())[3] === fourth && (await sentOf('tasksSave')).length === 0))
        console.log('== 4) Alt+↑ sobe a linha em edição, sem perder o campo')
        await press('[data-part="tasks-list"] li:nth-child(4) [data-task-text]')
        await altUp(); await answer()
        // a linha em edição mostra o campo, não o texto: a posição vem da linha que tem o campo
        const editAt = () => evaluate(`[...document.querySelectorAll('[data-task-row]')].findIndex((l) => l.querySelector('[data-task-edit]'))`)
        console.log('  a linha subiu, o campo continua com o foco:', ok((await editAt()) === 2 && (await focusedIs('[data-task-edit]'))), '| gravou:', (await sentOf('tasksSave')).length)
        await key('ArrowDown', 40, 1); await answer()
        console.log('  Alt+↓: a linha desceu, o campo continua com o foco:', ok((await editAt()) === 3 && (await focusedIs('[data-task-edit]'))))
        await esc()
        console.log('  keyboard {on:false} ao sair do campo:', ok((await keyboardMsgs()).includes(false)))
        void first
      } finally { await resetView() }
    },

    // Busca de apps: "> tarefa texto" + Enter grava e fecha; falha mantém o texto e o 2º Enter reusa o mesmo id; ">tarefa" sozinho lista os comandos
    async 'tarefas-busca'() {
      try {
        const v = VIEWS.M
        await bootList(v, SAMPLE)
        await clickText('Apps'); await sleep(350)
        const typeSearch = async (text) => {
          await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(SEARCH)}); e.focus(); e.select() })()`)
          await sleep(120)
          await call('Input.insertText', { text }); await sleep(350)
        }
        console.log('== 1) ">tarefa" sozinho lista os comandos')
        await typeSearch('>tarefa')
        console.log('  sem linha de tarefa, com o comando "Tarefa…":', ok(!(await exists('[data-task-row]')) && /Tarefa…/.test(await evaluate('document.body.innerText'))))
        await shotFull('tarefas-busca-dica', v)
        console.log('== 2) sucesso: Enter grava e fecha')
        await clearSent()
        await typeSearch('>tarefa comprar pilhas AA')
        console.log('  a linha mostra "Para hoje: comprar pilhas AA":', ok(/Para hoje: comprar pilhas AA/.test(await textOf('[data-task-row]'))))
        await shotFull('tarefas-busca-texto', v)
        await enter(); await sleep(300); await answer(); await sleep(800)
        const saves = await sentOf('tasksSave')
        console.log('  um tasksSave com o texto sem o prefixo:', ok(saves.length === 1 && saves[0].tasks.at(-1).text === 'comprar pilhas AA' && saves[0].tasks.length === SAMPLE.length + 1))
        console.log('  a busca limpa e o painel fecha depois do sucesso:', ok(!(await exists('[data-task-row]'))))
        console.log('== 3) "> hoje texto" também vale')
        await bootList(v, SAMPLE); await clickText('Apps'); await sleep(350)
        await typeSearch('>hoje pagar o IPTU')
        console.log('  a linha da tarefa aparece:', ok(/Para hoje: pagar o IPTU/.test(await textOf('[data-task-row]'))))
        console.log('== 4) falha: o texto fica e o 2º Enter reusa o mesmo id')
        await bootList(v, SAMPLE); await clickText('Apps'); await sleep(350)
        await clearSent(); fail = 'silent'
        await typeSearch('>tarefa ligar para a oficina')
        await enter(); await sleep(2600)
        console.log('  mostra o motivo e mantém o texto digitado:', ok((await exists('[data-task-row]')) && /Não deu para guardar/.test(await textOf('[data-task-row]')) && (await evaluate(`document.querySelector(${JSON.stringify(SEARCH)}).value`)).includes('ligar para a oficina')))
        await shotFull('tarefas-busca-falha', v)
        fail = null
        await enter(); await sleep(300); await answer(); await sleep(800)
        const all = await sentOf('tasksSave')
        const ids = all.map((m) => m.tasks.filter((t) => t.text === 'ligar para a oficina').map((t) => t.id)).filter((x) => x.length)
        console.log('  o 2º Enter reenviou a mesma tarefa, sem duplicar:', ok(ids.length >= 2 && ids.every((x) => x.length === 1 && x[0] === ids[0][0])), '| e fechou:', ok(!(await exists('[data-task-row]'))))
      } finally { await resetView() }
    },

    // O cartão "Hoje": 0, 2/7 e 7/7; mesma altura; a próxima tarefa na linha do evento (sem evento e com evento); o clique não abre a Agenda
    async 'tarefas-cartao'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Cartão Hoje, tamanho ${size}`)
          await setView(v)
          await load({ settings: { ...SETTINGS, layout: 'notch' }, sessions: SESSIONS })
          await hoverOpen(); await clickText('Agora', 'header button'); await sleep(300)
          const hBase = await evaluate(`Math.round(document.querySelector('[data-part="today"]').getBoundingClientRect().height)`)
          console.log('  sem a capacidade o ícone não aparece:', ok(!(await exists('[data-part="today-tasks"]'))), '| altura base', hBase)
          const allDone = SAMPLE.map((t) => ({ ...t, doneDay: TODAY }))
          for (const [label, list] of [['0', []], ['2/7', SAMPLE], ['7/7', allDone]]) {
            await bootList(v, list, { agenda: agendaMsg([]) })
            const h = await evaluate(`Math.round(document.querySelector('[data-part="today"]').getBoundingClientRect().height)`)
            const text = (await textOf('[data-part="today-tasks"]')).trim()
            const green = await evaluate(`document.querySelector('[data-part="today-tasks"]').className.includes('emerald')`)
            console.log(`  ${label}: ícone "${text}" | mesma altura:`, ok(h === hBase), h, '| verde só com tudo feito:', ok(green === (label === '7/7')))
            const next = await textOf('[data-part="today-next-task"]')
            console.log('    linha do evento:', label === '2/7' ? ok(/Falta: Ligar para o dentista/.test(next)) : ok(next === ''), JSON.stringify(next))
            await shotFull(`tarefas-cartao-${size.toLowerCase()}-${label.replace('/', 'de')}`, v)
            await check(`cartão ${size} (${label})`)
          }
          // com evento à frente a linha continua sendo a do evento
          await bootList(v, SAMPLE, { agenda: agendaMsg([vevent('Reunião com cliente', inMin(50), inMin(95))]) })
          console.log('  com evento, a linha é a do evento (sem "Falta:"):', ok(!(await exists('[data-part="today-next-task"]')) && /Reunião com cliente/.test(await textOf('[data-part="today"]'))))
          await shotFull(`tarefas-cartao-${size.toLowerCase()}-evento`, v)
          // sem evento: o clique na linha abre a lista, não a Agenda
          await bootList(v, SAMPLE, { agenda: agendaMsg([]) })
          await press('[data-part="today-next-task"]')
          console.log('  clicar na próxima tarefa abre a lista e não a Agenda:', ok(await exists('[data-part="tasks-view"]')))
          await bootList(v, SAMPLE, { agenda: agendaMsg([]) })
          await press('[data-part="today-tasks"]')
          console.log('  clicar no ícone abre a lista e não a Agenda:', ok((await exists('[data-part="tasks-view"]')) && (await exists('[data-part="today"]')) === false))
        }
      } finally { await resetView() }
    },

    // Falhas: arquivo preso ao ler, gravação sem resposta (repete) e recusa do host
    async 'tarefas-falha'() {
      try {
        const v = VIEWS.M
        console.log('== 1) arquivo preso ao ler')
        await bootList(v, [], { listOk: false })
        await press('[data-part="today-tasks"]')
        console.log('  mostra "Não deu para ler a lista", nunca o vazio, e não deixa criar:', ok((await exists('[data-part="tasks-failed"]')) && !(await exists('[data-part="tasks-empty"]')) && !(await exists('[data-part="tasks-input"]'))))
        await shotFull('tarefas-falha-ler', v)
        await clearSent()
        await press('[data-part="tasks-failed"] button')
        console.log('  [Tentar de novo] pede a lista ao host:', ok((await sentOf('tasks')).length >= 1))
        await host({ type: 'tasks', ok: true, tasks: SAMPLE, habits: [] }); await sleep(300)
        console.log('  com a lista boa a tela volta:', ok((await exists('[data-part="tasks-list"]')) && (await rowTexts()).length === 7))
        console.log('== 2) gravação sem resposta')
        await clearSent(); fail = 'silent'
        await typeIn('[data-part="tasks-input"]', 'tarefa sem resposta')
        await enter(); await sleep(2400)
        console.log('  depois de 2 s o topo diz "Não salvou. Tentando de novo…":', ok(/Tentando de novo/.test(await textOf('[data-part="tasks-status"]'))))
        await shotFull('tarefas-falha-repetindo', v)
        fail = null
        await sleep(5200); await answer(); await sleep(300)
        console.log('  repetiu em 5 s e, com a resposta ok, o aviso some:', ok((await sentOf('tasksSave')).length >= 2 && !(await exists('[data-part="tasks-status"]'))))
        console.log('== 3) o host recusa (invalid)')
        await clearSent(); fail = 'invalid'
        await typeIn('[data-part="tasks-input"]', 'outra tarefa')
        await enter(); await answer(); await sleep(300)
        console.log('  falha na hora, com "Não deu para salvar" e [Tentar de novo]:', ok(/Não deu para salvar/.test(await textOf('[data-part="tasks-status"]')) && (await exists('[data-part="tasks-retry"]'))))
        await shotFull('tarefas-falha-recusou', v)
        fail = null
        await clearSent()
        await press('[data-part="tasks-retry"]'); await answer(); await sleep(300)
        console.log('  [Tentar de novo] manda a lista de novo e limpa o aviso:', ok((await sentOf('tasksSave')).length === 1 && !(await exists('[data-part="tasks-retry"]'))))
      } finally { await resetView() }
    },

    // Modo Dock (uma janela só), painel aberto pelo botão. O surface:'dock' do teclado só existe em "Os dois", que se confere no notch real
    async 'tarefas-dois'() {
      try {
        const v = VIEWS.M
        await bootList(v, SAMPLE, { dock: true })
        console.log('  ícone do "Hoje" no painel do dock:', ok(await exists('[data-part="today-tasks"]')))
        await openTasks()
        await clearSent()
        await press('[data-part="tasks-input"]'); await sleep(300)
        const kb = (await sentOf('keyboard')).filter((m) => m.on)
        console.log('  keyboard {on:true} da janela única (sem surface):', ok(kb.length > 0 && kb.every((m) => m.surface === undefined)), JSON.stringify(kb))
        await typeIn('[data-part="tasks-input"]', 'tarefa do dock')
        await enter(); await answer()
        console.log('  criar no dock grava:', ok((await sentOf('tasksSave')).length === 1))
        await shotFull('tarefas-dois-dock', v)
        await check('dock')
        // uma captura no fundo claro e outra no escuro (o painel é escuro nos dois, o que muda é o que aparece em volta)
        await setBackground(236, 238, 242); await sleep(200)
        await shotFull('tarefas-dois-fundo-claro', v)
        await setBackground(40, 44, 52); await sleep(200)
        await shotFull('tarefas-dois-fundo-escuro', v)
      } finally { await setBackground(40, 44, 52); await resetView() }
    },
  }
}
