// Cenas do preview: Notch › Lista de hoje, parte 3 (hábitos com sequência). PREVIEW_SLOT=292.
// O preview não tem host: a cena manda a capacidade `tasks`, a lista (`tasks`, com os hábitos) e responde sozinha cada `tasksSave` com `tasksResult`.
// O texto dos hábitos existe só aqui (exemplos inventados; a SENTINELA confere o que nunca pode aparecer). Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Os dias previstos vêm do dia da semana de hoje (a cena roda em qualquer dia): `WD` é o getDay de hoje; "de hoje" liga o bit dele, "de outro dia" desliga.
// Casos: vazia, 5 hábitos (marcar, desmarcar, apagar, os de hoje primeiro), 20 com rolagem, dias abertos (Enter, Esc, sair da linha), "fiz ontem", repetir uma tarefa,
// a busca ("> habito"), o cartão "Hoje" e o foco no hábito.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=292 node tools/preview.mjs <pasta-saida> habitos-vazia,habitos-lista,habitos-cheia,habitos-dias,habitos-ontem,habitos-repetir,habitos-busca,habitos-cartao,habitos-foco
// Depois repetir as cenas `tarefas-*` (slot 290): a tela agora tem duas colunas e o contador soma os hábitos de hoje.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, sleep, load, hoverOpen, clipCheck, SETTINGS, SESSIONS } = ctx

  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const CAPS = { tasks: true }
  const SEARCH = 'input[placeholder^="Buscar app"]'
  const SENTINEL = 'SENTINELA-cofre-9981'
  const FOCUS_KEY = 'notch.focus.v2'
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
  const key = async (name, vk, modifiers = 0) => {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: name, code: name, windowsVirtualKeyCode: vk, modifiers })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: vk, modifiers })
    await sleep(450)
  }
  const esc = () => key('Escape', 27)
  const enter = () => key('Enter', 13)
  const sentAll = () => evaluate('window.__sent')
  const sentOf = async (type) => (await sentAll()).filter((m) => m.type === type)
  const exists = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const focusedIs = (sel) => evaluate(`document.activeElement === document.querySelector(${JSON.stringify(sel)})`)
  const textOf = (sel) => evaluate(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? ''`)
  const lastSave = async () => (await sentOf('tasksSave')).at(-1)
  const typeIn = async (sel, text) => {
    await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.focus(); e.select() })()`)
    await sleep(120)
    await call('Input.insertText', { text })
    await sleep(250)
  }

  // O host de mentira: responde cada tasksSave ainda não respondido. `fail`: null = ok | 'io' | 'invalid' = falha | 'silent' = não responde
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
  const clearSent = async () => { await evaluate('window.__sent.length = 0'); answered = 0 }

  const pad = (n) => String(n).padStart(2, '0')
  const dk = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const ago = (days) => { const d = new Date(); d.setDate(d.getDate() - days); return dk(d) }
  const TODAY = ago(0)
  const WD = new Date().getDay()
  const ALL = 127
  const ONLY_TODAY = 1 << WD // só o dia da semana de hoje
  const NOT_TODAY = ALL ^ ONLY_TODAY // todo dia menos hoje
  const hex = (n) => n.toString(16).padStart(16, '0')
  const task = (n, text, { day = TODAY, done = false } = {}) => ({ id: hex(n), text, day, time: '', alertAt: 0, doneDay: done ? TODAY : '' })
  const habit = (n, text, { days = ALL, last = '', streak = 0, prevLast = '', prevStreak = 0 } = {}) => ({ id: hex(500 + n), text, days, last, streak, prevLast, prevStreak })
  const TASKS = [task(1, 'Ligar para o dentista e remarcar a limpeza'), task(2, 'Comprar cabo USB-C de 2 m', { done: true }), task(3, 'Pagar a conta de luz')]
  // 5 hábitos: marcado hoje com sequência, vivo sem marca, de hoje sem sequência, e dois que não são de hoje (um de todo dia menos hoje, um de dois dias da semana)
  const FIVE = [
    habit(1, 'Beber 2 litros de água', { last: TODAY, streak: 5, prevLast: ago(1), prevStreak: 4 }),
    habit(2, 'Ler 10 páginas', { last: ago(1), streak: 12, prevLast: ago(2), prevStreak: 11 }),
    habit(3, 'Alongar ao acordar'),
    habit(4, 'Treino de perna', { days: NOT_TODAY, last: ago(1), streak: 3 }),
    habit(5, 'Regar as plantas', { days: (1 << ((WD + 3) % 7)) | (1 << ((WD + 5) % 7)), last: ago(7), streak: 2 }), // dois dias da semana, nenhum é hoje
  ]
  const TWENTY = Array.from({ length: 20 }, (_, i) => habit(10 + i, `Hábito ${i + 1} de exemplo, com um nome um pouco maior para a linha ficar truncada`, { last: i % 3 === 0 ? TODAY : ago(1), streak: i % 3 === 0 ? i + 1 : i }))

  // Abre o painel com a capacidade ligada e a lista pedida
  async function boot(v, list, hs, { listOk = true, settings = {} } = {}) {
    await setView(v)
    await load({ settings: { ...SETTINGS, layout: 'notch', ...settings }, sessions: SESSIONS })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: CAPS })
    await clearSent()
    fail = null
    await hoverOpen()
    await clickText('Agora', 'header button'); await sleep(300)
    await host({ type: 'tasks', ok: listOk, tasks: list, habits: hs })
    await sleep(200)
    lastList = list
    lastHabits = hs
  }
  let lastList = []
  let lastHabits = []
  // abre a tela Hoje pelo ícone do cartão "Hoje"
  async function openTasks() {
    const done = await press('[data-part="today-tasks"]')
    await sleep(500)
    await host({ type: 'tasks', ok: true, tasks: lastList, habits: lastHabits }) // a tela pede a lista de novo ao abrir
    return done && (await exists('[data-part="tasks-view"]'))
  }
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
  // as linhas dos hábitos, na ordem da tela: nome, se é de hoje, se está marcado, o texto da sequência e dos dias
  const habitRows = () =>
    evaluate(`[...document.querySelectorAll('[data-part="habits-list"] [data-habit-row]')].map((r) => ({
      text: r.querySelector('[data-habit-text], [data-habit-edit]')?.textContent?.trim() || r.querySelector('[data-habit-edit]')?.value || '',
      due: r.hasAttribute('data-habit-due'), done: r.hasAttribute('data-habit-done'), check: !!r.querySelector('[data-habit-check]'),
      streak: r.querySelector('[data-habit-streak]')?.textContent?.trim() ?? '', days: r.querySelector('[data-habit-days]')?.textContent?.trim() ?? '', late: r.querySelector('[data-habit-late]')?.textContent?.trim() ?? '',
    }))`)
  const names = async () => (await habitRows()).map((r) => r.text)
  const rowSel = (n) => `[data-part="habits-list"] li:nth-child(${n})`
  const counter = () => textOf('[data-part="tasks-count"]')
  const dayBits = () => evaluate(`[...document.querySelectorAll('[data-habit-day]')].map((b) => b.getAttribute('aria-pressed') === 'true' ? 1 : 0).join('')`)

  return {
    // Sem nenhum hábito: texto de ajuda; Enter no campo cria um hábito de todo dia, sem sequência, e as tarefas seguem como estavam
    async 'habitos-vazia'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Hábitos vazia, tamanho ${size}`)
          await boot(v, TASKS, [])
          console.log('  o cartão conta só as tarefas (1 feita de 3: "1/3"):', ok(/1\/3/.test(await textOf('[data-part="today-tasks"]'))))
          console.log('  abriu pelo ícone:', ok(await openTasks()))
          console.log('  duas colunas: Tarefas e Hábitos:', ok((await exists('[data-part="tasks-column"]')) && (await exists('[data-part="habits-column"]')) && /Hábitos/.test(await textOf('[data-part="habits-title"]'))))
          console.log('  texto de ajuda do vazio:', ok(/Nenhum hábito\. Escreva um, ou use o botão de repetir numa tarefa\./.test(await textOf('[data-part="habits-empty"]'))))
          console.log('  o campo "Novo hábito…" não foca sozinho:', ok(!(await focusedIs('[data-part="habits-input"]')) && (await evaluate(`document.querySelector('[data-part="habits-input"]').placeholder`)) === 'Novo hábito…'))
          await shotFull(`habitos-vazia-${size.toLowerCase()}`, v)
          await check(`vazia ${size}`)
          if (size !== 'M') continue
          await clearSent()
          await typeIn('[data-part="habits-input"]', '  beber   água ')
          await enter(); await answer()
          const save = await lastSave()
          console.log('  Enter grava na hora um hábito de todo dia, sem sequência, e as 3 tarefas como estavam:', ok(save && save.habits.length === 1 && save.habits[0].text === 'beber água' && save.habits[0].days === 127 && save.habits[0].last === '' && save.habits[0].streak === 0 && save.tasks.length === 3), JSON.stringify(save?.habits))
          console.log('  o campo limpa e continua com o foco; a linha aparece com "todo dia" e sem sequência:', ok((await focusedIs('[data-part="habits-input"]')) && (await habitRows()).length === 1 && (await habitRows())[0].days === 'todo dia' && (await habitRows())[0].streak === ''))
          console.log('  o contador soma o hábito de hoje (1 de 4):', ok(/1 de 4/.test(await counter())))
          console.log('  Esc no campo sai dele e a tela continua:', ok(await (async () => { await esc(); return (await exists('[data-part="tasks-view"]')) && !(await focusedIs('[data-part="habits-input"]')) })()))
        }
      } finally { await resetView() }
    },

    // 5 hábitos: os de hoje primeiro, os outros apagados e sem caixinha; marcar soma, desmarcar volta, lixeira com dois cliques
    async 'habitos-lista'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Hábitos com lista, tamanho ${size}`)
          await boot(v, TASKS, FIVE)
          await openTasks()
          const rows = await habitRows()
          console.log('  5 linhas, os de hoje primeiro (3), os outros depois (2):', ok(rows.length === 5 && rows.slice(0, 3).every((r) => r.due) && rows.slice(3).every((r) => !r.due)), JSON.stringify(rows.map((r) => r.text)))
          console.log('  os que não são de hoje ficam sem caixinha:', ok(rows.slice(0, 3).every((r) => r.check) && rows.slice(3).every((r) => !r.check)))
          console.log('  o marcado hoje mostra "5 dias seguidos · todo dia" e a caixinha marcada:', ok(rows[0].done && rows[0].streak === '5 dias seguidos' && rows[0].days === 'todo dia'), JSON.stringify(rows[0]))
          console.log('  o vivo sem marca ainda mostra a sequência (12 dias seguidos):', ok(!rows[1].done && rows[1].streak === '12 dias seguidos'))
          console.log('  o sem sequência mostra só os dias:', ok(rows[2].streak === '' && rows[2].days === 'todo dia'))
          console.log('  o que não é de todo dia usa "vezes seguidas" ou só os dias:', ok(rows[4].streak === '' || /vezes? seguidas?|1 vez/.test(rows[4].streak)), JSON.stringify(rows[4]))
          console.log('  a linha tem duas alturas de texto (nome e, embaixo, a sequência):', ok(await evaluate(`(() => { const r = document.querySelector('[data-part="habits-list"] li'); const a = r.querySelector('[data-habit-text]').getBoundingClientRect(); const b = r.querySelector('[data-habit-meta]').getBoundingClientRect(); return b.top >= a.bottom - 1 && r.getBoundingClientRect().height >= 36 })()`)))
          console.log('  o contador soma tarefas e hábitos de hoje (1 de 3 tarefas + 1 de 3 hábitos = "2 de 6"):', ok(/2 de 6/.test(await counter())))
          await shotFull(`habitos-lista-${size.toLowerCase()}`, v)
          await check(`lista ${size}`)
          if (size !== 'M') continue

          console.log('== marcar o 2º (Ler 10 páginas): soma 1 e guarda o estado de antes')
          await clearSent()
          await press(`${rowSel(2)} [data-habit-check]`); await answer()
          const marked = await lastSave()
          const read = marked?.habits.find((h) => h.text === 'Ler 10 páginas')
          console.log('  tasksSave com last = hoje, streak 13, prevLast/prevStreak = ontem/12:', ok(read && read.last === TODAY && read.streak === 13 && read.prevLast === ago(1) && read.prevStreak === 12), JSON.stringify(read))
          console.log('  as 3 tarefas e os outros 4 hábitos vão de volta como estavam:', ok(marked && marked.tasks.length === 3 && marked.habits.length === 5 && marked.tasks[0].id === TASKS[0].id && marked.habits.filter((h) => h.text !== 'Ler 10 páginas').every((h) => FIVE.some((f) => JSON.stringify(f) === JSON.stringify(h)))))
          console.log('  a sequência mostra 13 e o contador sobe ("3 de 6"):', ok((await habitRows())[1].streak === '13 dias seguidos' && /3 de 6/.test(await counter())))
          await shotFull('habitos-lista-marcado', v)
          console.log('== desmarcar volta ao que era')
          await clearSent()
          await press(`${rowSel(2)} [data-habit-check]`); await answer()
          const back = (await lastSave())?.habits.find((h) => h.text === 'Ler 10 páginas')
          console.log('  last = ontem, streak 12:', ok(back && back.last === ago(1) && back.streak === 12), JSON.stringify(back))
          console.log('== marcar uma tarefa não mexe nos hábitos')
          await clearSent()
          await press('[data-part="tasks-list"] li:nth-child(1) [data-task-check]'); await answer()
          const afterTask = await lastSave()
          const noRead = (hs) => JSON.stringify(hs.filter((h) => h.text !== 'Ler 10 páginas')) // o desfazer do "Ler" apagou o estado de antes dele
          console.log('  os 5 hábitos vão de volta sem mudar:', ok(afterTask && afterTask.habits.length === 5 && noRead(afterTask.habits) === noRead(FIVE) && afterTask.habits.find((h) => h.text === 'Ler 10 páginas').last === ago(1)))
          console.log('== com o mouse na linha: foco e lixeira, sem o texto pular')
          const before = await evaluate(`Math.round(document.querySelectorAll('[data-habit-text]')[2].getBoundingClientRect().width)`)
          const at = await center(rowSel(3))
          await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at[0], y: at[1] }); await sleep(300)
          const after = await evaluate(`Math.round(document.querySelectorAll('[data-habit-text]')[2].getBoundingClientRect().width)`)
          console.log('  o texto não pula:', ok(before === after), before, after)
          await shotFull('habitos-lista-hover', v)
          console.log('== lixeira: dois cliques')
          await clearSent()
          await press(`${rowSel(3)} [data-habit-trash]`)
          console.log('  1º clique arma "Apagar?" sem apagar:', ok((await sentOf('tasksSave')).length === 0 && /Apagar\?/.test(await textOf(`${rowSel(3)} [data-habit-trash]`)) && (await habitRows()).length === 5))
          await shotFull('habitos-lista-apagar', v)
          await press(`${rowSel(3)} [data-habit-trash]`); await answer()
          const removed = await lastSave()
          console.log('  2º clique apaga só esse hábito; as tarefas seguem:', ok(removed && removed.habits.length === 4 && !removed.habits.some((h) => h.text === 'Alongar ao acordar') && removed.tasks.length === 3 && (await habitRows()).length === 4))
        }
      } finally { await resetView() }
    },

    // 20 hábitos: campo desligado com o aviso, rolagem por dentro, o botão de repetir das tarefas desligado
    async 'habitos-cheia'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Hábitos cheia, tamanho ${size}`)
          await boot(v, TASKS, TWENTY)
          await openTasks()
          console.log('  20 linhas, campo desligado com o aviso:', ok((await habitRows()).length === 20 && (await evaluate(`document.querySelector('[data-part="habits-input"]').disabled`)) && /Já são 20/.test(await evaluate(`document.querySelector('[data-part="habits-input"]').placeholder`))))
          console.log('  a lista rola por dentro:', ok(await evaluate(`(() => { const l = document.querySelector('[data-part="habits-list"]'); return l.scrollHeight > l.clientHeight + 1 })()`)))
          console.log('  o botão de repetir de todas as tarefas está desligado:', ok(await evaluate(`[...document.querySelectorAll('[data-task-repeat]')].length === 3 && [...document.querySelectorAll('[data-task-repeat]')].every((b) => b.disabled)`)))
          await shotFull(`habitos-cheia-${size.toLowerCase()}`, v)
          await check(`cheia ${size}`)
          if (size !== 'M') continue
          await clearSent()
          await press('[data-task-repeat]')
          console.log('  clicar no repetir desligado não grava nem tira a tarefa:', ok((await sentOf('tasksSave')).length === 0 && (await evaluate(`document.querySelectorAll('[data-part="tasks-list"] [data-task-row]').length`)) === 3))
        }
      } finally { await resetView() }
    },

    // Dias abertos: clicar no nome abre o campo e os sete botões D S T Q Q S S; Enter salva, Esc desiste, sair da linha salva; nunca zero dias
    async 'habitos-dias'() {
      try {
        const v = VIEWS.M
        await boot(v, TASKS, FIVE)
        await openTasks()
        console.log('== 1) abrir')
        await press(`${rowSel(1)} [data-habit-text]`)
        console.log('  o campo abre com o nome e o foco; sete botões D S T Q Q S S:', ok((await focusedIs('[data-habit-edit]')) && (await evaluate(`document.querySelector('[data-habit-edit]').value`)) === 'Beber 2 litros de água' && (await evaluate(`[...document.querySelectorAll('[data-habit-day]')].map((b) => b.textContent).join('')`)) === 'DSTQQSS'))
        console.log('  todo dia: os sete ligados:', ok((await dayBits()) === '1111111'))
        console.log('  a linha continua com a mesma altura (a lista não pula):', ok(await evaluate(`Math.round(document.querySelector('[data-part="habits-list"] li').getBoundingClientRect().height) === 38`)))
        await shotFull('habitos-dias-aberto', v)
        await check('dias aberto')
        console.log('== 2) desligar sáb e dom, trocar o nome, Enter')
        await clearSent()
        await press(`${rowSel(1)} [data-habit-day="0"]`)
        await press(`${rowSel(1)} [data-habit-day="6"]`)
        console.log('  o campo do nome continua com o foco depois de clicar num dia:', ok(await focusedIs('[data-habit-edit]')))
        console.log('  os botões mostram seg a sex:', ok((await dayBits()) === '0111110'))
        console.log('  nada foi gravado ainda (só o Enter ou sair da linha grava):', ok((await sentOf('tasksSave')).length === 0))
        await shotFull('habitos-dias-semana', v)
        await typeIn('[data-habit-edit]', 'Beber água na semana')
        await enter(); await answer()
        const saved = (await lastSave())?.habits[0]
        console.log('  um tasksSave com os dias 62 (seg a sex) e o nome novo, a sequência intacta:', ok(saved && saved.days === 62 && saved.text === 'Beber água na semana' && saved.streak === 5 && saved.last === TODAY), JSON.stringify(saved))
        console.log('  o campo fecha e a linha mostra "seg a sex":', ok(!(await exists('[data-habit-edit]')) && /seg a sex/.test((await habitRows()).find((r) => r.text === 'Beber água na semana')?.days ?? '')))
        console.log('== 3) Esc desiste')
        await clearSent()
        const row = (await names()).indexOf('Ler 10 páginas') + 1
        await press(`${rowSel(row)} [data-habit-text]`)
        await press(`${rowSel(row)} [data-habit-day="3"]`)
        await typeIn('[data-habit-edit]', 'texto que não vale')
        await esc()
        console.log('  Esc fecha só a edição (a tela continua) e não grava:', ok(!(await exists('[data-habit-edit]')) && (await exists('[data-part="tasks-view"]')) && (await sentOf('tasksSave')).length === 0 && !(await names()).includes('texto que não vale')))
        console.log('  keyboard {on:false} ao sair do campo:', ok((await sentOf('keyboard')).some((m) => m.on === false)))
        console.log('== 4) sair da linha salva')
        await clearSent()
        const row2 = (await names()).indexOf('Ler 10 páginas') + 1
        await press(`${rowSel(row2)} [data-habit-text]`)
        await press(`${rowSel(row2)} [data-habit-day="2"]`)
        await press('[data-part="habits-title"]'); await answer()
        const left = (await lastSave())?.habits.find((h) => h.text === 'Ler 10 páginas')
        console.log('  clicar fora da linha grava os dias (terça desligada):', ok(left && (left.days & 4) === 0 && left.days === 123 && left.streak === 12), JSON.stringify(left))
        console.log('== 5) nunca zero dias')
        await clearSent()
        await press(`${rowSel(1)} [data-habit-text]`)
        for (let d = 0; d < 7; d++) if (d !== 3 && (await dayBits())[d] === '1') await press(`${rowSel(1)} [data-habit-day="${d}"]`)
        console.log('  só quarta ligada:', ok((await dayBits()) === '0001000'))
        await press(`${rowSel(1)} [data-habit-day="3"]`)
        console.log('  o último dia ligado não desliga:', ok((await dayBits()) === '0001000'))
        console.log('== 6) texto vazio mantém o nome e grava os dias')
        await typeIn('[data-habit-edit]', '   ')
        await enter(); await answer()
        const keep = (await lastSave())?.habits.find((h) => h.days === 8)
        console.log('  o nome anterior fica e os dias (só quarta) gravam:', ok(keep && keep.text.length > 0 && keep.text !== '   '), JSON.stringify(keep?.text))
        await shotFull('habitos-dias-fechado', v)
      } finally { await resetView() }
    },

    // "fiz ontem": um dia previsto ficou sem marca, havia sequência viva; clicar marca aquele dia; dois dias perdidos não oferecem nada
    async 'habitos-ontem'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Fiz ontem, tamanho ${size}`)
          const lost = habit(1, 'Meditar 10 minutos', { last: ago(2), streak: 8, prevLast: ago(3), prevStreak: 7 })
          const twoLost = habit(2, 'Escrever o diário', { last: ago(3), streak: 6 })
          const alive = habit(3, 'Tomar vitamina', { last: ago(1), streak: 4 })
          await boot(v, TASKS, [lost, twoLost, alive])
          await openTasks()
          const rows = await habitRows()
          const at = (text) => rows.find((r) => r.text === text)
          console.log('  o de um dia perdido mostra "fiz ontem" e a sequência já zerada some:', ok(at('Meditar 10 minutos')?.late === 'fiz ontem' && at('Meditar 10 minutos')?.streak === ''), JSON.stringify(at('Meditar 10 minutos')))
          console.log('  dois dias perdidos: sem botão e sem sequência:', ok(at('Escrever o diário')?.late === '' && at('Escrever o diário')?.streak === ''))
          console.log('  o que foi marcado ontem não mostra o botão (hoje ainda dá tempo):', ok(at('Tomar vitamina')?.late === '' && at('Tomar vitamina')?.streak === '4 dias seguidos'))
          await shotFull(`habitos-ontem-${size.toLowerCase()}`, v)
          await check(`ontem ${size}`)
          if (size !== 'M') continue
          await clearSent()
          await press('[data-habit-late]'); await answer()
          const saved = (await lastSave())?.habits.find((h) => h.text === 'Meditar 10 minutos')
          console.log('  clicar marca ontem: last = ontem, streak 9, estado de antes guardado:', ok(saved && saved.last === ago(1) && saved.streak === 9 && saved.prevLast === ago(2) && saved.prevStreak === 8), JSON.stringify(saved))
          const after = (await habitRows()).find((r) => r.text === 'Meditar 10 minutos')
          console.log('  o botão some e a sequência volta (9 dias seguidos):', ok(after && after.late === '' && after.streak === '9 dias seguidos'), JSON.stringify(after))
          await shotFull('habitos-ontem-salvo', v)
          await clearSent()
          const idx = (await names()).indexOf('Meditar 10 minutos') + 1
          await press(`${rowSel(idx)} [data-habit-check]`); await answer()
          const today = (await lastSave())?.habits.find((h) => h.text === 'Meditar 10 minutos')
          console.log('  marcar hoje soma de novo (10):', ok(today && today.last === TODAY && today.streak === 10), JSON.stringify(today))
          console.log('  as tarefas foram junto, sem mudar:', ok((await lastSave())?.tasks.length === 3))
        }
      } finally { await resetView() }
    },

    // Repetir uma tarefa: ela vira hábito de todo dia, sem horário, já com os dias abertos; feita hoje nasce marcada
    async 'habitos-repetir'() {
      try {
        const v = VIEWS.M
        const timed = { ...task(4, 'Tomar o remédio da tarde'), time: '23:59', alertAt: Date.now() + 3600_000 }
        await boot(v, [...TASKS, timed], [])
        await openTasks()
        console.log('== 1) tarefa não feita')
        console.log('  o botão tem a dica certa:', ok((await evaluate(`document.querySelector('[data-task-repeat]').title`)) === 'Repetir (vira hábito, sem horário)'))
        await clearSent()
        await press('[data-part="tasks-list"] li:nth-child(1) [data-task-repeat]'); await answer()
        const save = await lastSave()
        const made = save?.habits[0]
        console.log('  uma só gravação: a tarefa saiu e o hábito entrou, mesmo id, todo dia, sem sequência:', ok(save && save.tasks.length === 3 && save.habits.length === 1 && made.id === TASKS[0].id && made.days === 127 && made.last === '' && made.streak === 0 && made.text === TASKS[0].text), JSON.stringify(made))
        console.log('  os dias já abrem no hábito novo (campo com foco e 7 botões ligados):', ok((await exists('[data-habit-edit]')) && (await focusedIs('[data-habit-edit]')) && (await dayBits()) === '1111111'))
        await shotFull('habitos-repetir-aberto', v)
        await esc()
        console.log('== 2) tarefa com horário: o hábito não tem horário nem aviso')
        await clearSent()
        const i = (await evaluate(`[...document.querySelectorAll('[data-part="tasks-list"] [data-task-text]')].findIndex((e) => e.textContent.startsWith('Tomar o remédio'))`)) + 1
        await press(`[data-part="tasks-list"] li:nth-child(${i}) [data-task-repeat]`); await answer()
        const second = await lastSave()
        console.log('  o hábito tem só id, texto e dias (o horário e o aviso ficam para trás):', ok(second && second.habits.length === 2 && second.habits[1].text === 'Tomar o remédio da tarde' && !('time' in second.habits[1]) && !('alertAt' in second.habits[1]) && !second.tasks.some((t) => t.id === timed.id)))
        await esc()
        console.log('== 3) tarefa feita hoje: nasce marcada, com 1')
        await clearSent()
        const j = (await evaluate(`[...document.querySelectorAll('[data-part="tasks-list"] [data-task-text]')].findIndex((e) => e.textContent.startsWith('Comprar cabo'))`)) + 1
        await press(`[data-part="tasks-list"] li:nth-child(${j}) [data-task-repeat]`); await answer()
        const third = (await lastSave())?.habits.find((h) => h.text === 'Comprar cabo USB-C de 2 m')
        console.log('  last = hoje, streak 1:', ok(third && third.last === TODAY && third.streak === 1), JSON.stringify(third))
        await esc()
        const row = (await habitRows()).find((r) => r.text === 'Comprar cabo USB-C de 2 m')
        console.log('  a linha mostra a caixinha marcada e "1 dia":', ok(row && row.done && row.streak === '1 dia'), JSON.stringify(row))
        await shotFull('habitos-repetir-feito', v)
        await check('repetir')
      } finally { await resetView() }
    },

    // Busca de apps: "> habito texto" + Enter grava e fecha; sem texto lista os comandos; falha mantém o texto e o 2º Enter reusa o mesmo id
    async 'habitos-busca'() {
      try {
        const v = VIEWS.M
        await boot(v, TASKS, [])
        await clickText('Apps'); await sleep(350)
        const typeSearch = async (text) => {
          await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(SEARCH)}); e.focus(); e.select() })()`)
          await sleep(120)
          await call('Input.insertText', { text }); await sleep(350)
        }
        const row = () => textOf('[data-habit-search-row]')
        console.log('== 1) ">habito" sozinho lista os comandos')
        await typeSearch('>habito')
        console.log('  sem linha de hábito, com o comando "Hábito…":', ok(!(await exists('[data-habit-search-row]')) && /Hábito…/.test(await evaluate('document.body.innerText'))))
        await shotFull('habitos-busca-dica', v)
        console.log('== 2) sucesso: Enter grava e fecha (com ou sem acento)')
        await clearSent()
        await typeSearch('>hábito beber 2 litros de água')
        console.log('  a linha mostra "Hábito todo dia: beber 2 litros de água":', ok(/Hábito todo dia: beber 2 litros de água/.test(await row())), JSON.stringify(await row()))
        await shotFull('habitos-busca-texto', v)
        await enter(); await sleep(300); await answer(); await sleep(800)
        const saves = await sentOf('tasksSave')
        console.log('  um tasksSave com o hábito de todo dia e as tarefas como estavam:', ok(saves.length === 1 && saves[0].habits.length === 1 && saves[0].habits[0].text === 'beber 2 litros de água' && saves[0].habits[0].days === 127 && saves[0].tasks.length === 3))
        console.log('  a busca limpa e o painel fecha depois do sucesso:', ok(!(await exists('[data-habit-search-row]'))))
        console.log('== 3) falha: o texto fica e o 2º Enter reusa o mesmo id')
        await boot(v, TASKS, []); await clickText('Apps'); await sleep(350)
        await clearSent(); fail = 'silent'
        await typeSearch('>habito ler antes de dormir')
        await enter(); await sleep(2600)
        console.log('  mostra o motivo e mantém o texto digitado:', ok((await exists('[data-habit-search-row]')) && /Não deu para guardar/.test(await row()) && (await evaluate(`document.querySelector(${JSON.stringify(SEARCH)}).value`)).includes('ler antes de dormir')))
        await shotFull('habitos-busca-falha', v)
        fail = null
        await enter(); await sleep(300); await answer(); await sleep(800)
        const all = await sentOf('tasksSave')
        const ids = all.map((m) => m.habits.filter((h) => h.text === 'ler antes de dormir').map((h) => h.id)).filter((x) => x.length)
        console.log('  o 2º Enter reenviou o mesmo hábito, sem duplicar:', ok(ids.length >= 2 && ids.every((x) => x.length === 1 && x[0] === ids[0][0])), '| e fechou:', ok(!(await exists('[data-habit-search-row]'))))
        console.log('== 4) lista cheia (20): recusa e o texto fica')
        await boot(v, TASKS, TWENTY); await clickText('Apps'); await sleep(350)
        await clearSent()
        await typeSearch('>habito mais um')
        await enter(); await sleep(500)
        console.log('  a linha diz "Já são 20 hábitos: apague algum" e nada é gravado:', ok(/Já são 20 hábitos/.test(await row()) && (await sentOf('tasksSave')).length === 0))
      } finally { await resetView() }
    },

    // O cartão "Hoje": o contador soma tarefas e hábitos de hoje; só hábitos também conta; a altura do cartão não muda
    async 'habitos-cartao'() {
      try {
        const v = VIEWS.M
        const cardHeight = () => evaluate(`Math.round(document.querySelector('[data-part="today"]').getBoundingClientRect().height)`)
        await boot(v, [], [])
        const base = await cardHeight()
        console.log('== 1) sem nada: só o ícone, sem número')
        console.log('  ícone sem número:', ok(!/\d/.test(await textOf('[data-part="today-tasks"]'))), '| altura', base)
        console.log('== 2) só hábitos de hoje: "1/2" (um marcado, um não); o de outro dia não conta')
        await host({ type: 'tasks', ok: true, tasks: [], habits: [habit(1, 'Beber água', { last: TODAY, streak: 1 }), habit(2, 'Ler', { last: ago(1), streak: 2 }), habit(3, 'Só em outro dia', { days: NOT_TODAY })] }); await sleep(300)
        console.log('  cartão "1/2":', ok(/1\/2/.test(await textOf('[data-part="today-tasks"]'))), JSON.stringify((await textOf('[data-part="today-tasks"]')).trim()))
        console.log('  a altura do cartão não muda:', ok((await cardHeight()) === base))
        await shotFull('habitos-cartao-habitos', v)
        console.log('== 3) tarefas e hábitos: o mesmo número no cartão e na tela')
        await host({ type: 'tasks', ok: true, tasks: TASKS, habits: FIVE }); await sleep(300)
        lastList = TASKS; lastHabits = FIVE
        const card = (await textOf('[data-part="today-tasks"]')).trim()
        await openTasks()
        const screen = (await counter()).replace(/\s+/g, ' ').trim()
        console.log('  cartão "2/6" e tela "2 de 6":', ok(card === '2/6' && screen === '2 de 6'), JSON.stringify([card, screen]))
        console.log('  tudo feito fica verde no cartão:', ok(await (async () => {
          await esc(); await sleep(300)
          await host({ type: 'tasks', ok: true, tasks: [task(1, 'x', { done: true })], habits: [habit(1, 'y', { last: TODAY, streak: 1 })] }); await sleep(300)
          return await evaluate(`/emerald/.test(document.querySelector('[data-part="today-tasks"]').className)`)
        })()))
      } finally { await resetView() }
    },

    // Foco no hábito: o botão de relógio da linha começa um foco nele; só o id vai ao localStorage, nunca o texto
    async 'habitos-foco'() {
      try {
        const v = VIEWS.M
        await boot(v, TASKS, [habit(1, SENTINEL + ' respirar fundo', { last: ago(1), streak: 3 }), habit(2, 'Ler 10 páginas')], { settings: { focusMinutes: 25, focusBreak: 5 } })
        await openTasks()
        await evaluate(`localStorage.removeItem(${JSON.stringify(FOCUS_KEY)})`)
        await press(`${rowSel(1)} [data-habit-focus]`); await sleep(600)
        const stored = JSON.parse((await evaluate(`localStorage.getItem(${JSON.stringify(FOCUS_KEY)})`)) ?? 'null')
        console.log('  começa com as durações dos Ajustes (25/5) e guarda só o id do hábito:', ok(stored && stored.minutes === 25 && stored.breakMinutes === 5 && stored.task === hex(501)), JSON.stringify(stored))
        console.log('  o texto do hábito nunca vai ao localStorage:', ok(!(await evaluate(`JSON.stringify({...localStorage}).includes('SENTINELA')`))))
        console.log('  a linha mostra a contagem e o botão Parar; o botão de foco some dela:', ok((await exists(`${rowSel(1)} [data-focus-chip]`)) && (await exists(`${rowSel(1)} [data-habit-focus-stop]`)) && !(await exists(`${rowSel(1)} [data-habit-focus]`))))
        await shotFull('habitos-foco', v)
        await check('foco')
        await press(`${rowSel(1)} [data-habit-focus-stop]`); await sleep(500)
        console.log('  Parar tira a contagem e o foco do disco:', ok(!(await exists('[data-focus-chip]')) && (await evaluate(`localStorage.getItem(${JSON.stringify(FOCUS_KEY)})`)) === null))
      } finally { await resetView() }
    },
  }
}
