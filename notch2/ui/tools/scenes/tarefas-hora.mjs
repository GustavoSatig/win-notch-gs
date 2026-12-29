// Cenas do preview: Notch › Lista de hoje, parte 2 (horário com aviso e foco). PREVIEW_SLOT=291.
// O preview não tem host: a cena manda a capacidade `tasks`, a lista (`tasks`) e responde sozinha cada `tasksSave` com `tasksResult`.
// O texto das tarefas existe só aqui (exemplos inventados; a SENTINELA confere o que nunca pode aparecer). Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Os horários vêm de agora (+60 e +120 min): não rodar perto da meia-noite (a hora cairia no dia seguinte e o aviso não conta).
// Casos: linha com hora e alarme, criar e editar com a hora, a linha da busca, o cartão do aviso (soneca, Feito, 60 s sem resposta e o sino sem o texto),
// o cartão em chamada (só "Tarefa") e o foco na linha (Timer, contagem, Parar; só o id vai ao localStorage).
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=291 node tools/preview.mjs <pasta-saida> tarefas-hora-linha,tarefas-hora-busca,tarefas-hora-cartao,tarefas-hora-chamada,tarefas-hora-foco
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, sleep, load, hoverOpen, clipCheck, mouse, SETTINGS, SESSIONS, VW, VH } = ctx

  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const CAPS = { tasks: true, privacyUse: true }
  const SEARCH = 'input[placeholder^="Buscar app"]'
  const SENTINEL = 'SENTINELA-cofre-9981'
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
  const enter = () => key('Enter', 13)
  const sentAll = () => evaluate('window.__sent')
  const sentOf = async (type) => (await sentAll()).filter((m) => m.type === type)
  const exists = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const textOf = (sel) => evaluate(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? ''`)
  const lastSave = async () => (await sentOf('tasksSave')).at(-1)
  const typeIn = async (sel, text) => {
    await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.focus(); e.select() })()`)
    await sleep(120)
    await call('Input.insertText', { text })
    await sleep(250)
  }

  // O host de mentira: responde cada tasksSave ainda não respondido
  let answered = 0
  async function answer() {
    const all = await sentAll()
    for (const m of all.slice(answered)) if (m.type === 'tasksSave') await host({ type: 'tasksResult', seq: m.seq, ok: true, reason: '' })
    answered = all.length
    await sleep(150)
  }
  const clearSent = async () => { await evaluate('window.__sent.length = 0'); answered = 0 }

  const pad = (n) => String(n).padStart(2, '0')
  const dk = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const ago = (days) => { const d = new Date(); d.setDate(d.getDate() - days); return dk(d) }
  const TODAY = ago(0)
  const hex = (n) => n.toString(16).padStart(16, '0')
  const clock = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
  // o aviso cai no minuto cheio (como o store faz)
  const minuteAt = (min) => { const d = new Date(Date.now() + min * 60_000); d.setSeconds(0, 0); return d.getTime() }
  const task = (n, text, { day = TODAY, time = '', alertAt = 0, done = false } = {}) => ({ id: hex(n), text, day, time, alertAt, doneDay: done ? TODAY : '' })
  const timed = (n, text, min) => { const at = minuteAt(min); return task(n, text, { time: clock(at), alertAt: at }) }
  const dueIn = (n, text, ms, extra = {}) => ({ ...task(n, text), time: clock(Date.now() + ms), alertAt: Date.now() + ms, ...extra })
  const NOTICES = 'notch.notices'
  const FOCUS_KEY = 'notch.focus.v2'

  // Abre o painel (ou só o notch, para o cartão) com a capacidade ligada e a lista que o host mandaria
  // `v` null = a janela inteira do preview (as cenas do cartão do aviso; o cartão é do notch fechado)
  async function boot(v, list, { panel = true, settings = {}, reminders = [] } = {}) {
    if (v) await setView(v)
    await call('Page.navigate', { url: `http://127.0.0.1:${4317 + Number(process.env.PREVIEW_SLOT || 0) * 10}/` })
    await sleep(500)
    await evaluate(`localStorage.removeItem(${JSON.stringify(NOTICES)}); localStorage.removeItem(${JSON.stringify(FOCUS_KEY)}); localStorage.setItem('notch.reminders.v1', ${JSON.stringify(JSON.stringify(reminders))})`)
    await load({ settings: { ...SETTINGS, layout: 'notch', ...settings }, sessions: SESSIONS })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: CAPS })
    await sleep(300) // o hook só assina o host depois da capacidade
    await clearSent()
    await host({ type: 'tasks', ok: true, tasks: list, habits: [] })
    await sleep(200)
    if (!panel) return
    await hoverOpen()
    await clickText('Agora', 'header button'); await sleep(300)
  }
  async function openTasks(list) {
    const done = await press('[data-part="today-tasks"]')
    await sleep(500)
    await host({ type: 'tasks', ok: true, tasks: list, habits: [] }) // a tela pede a lista de novo ao abrir
    return done && (await exists('[data-part="tasks-view"]'))
  }
  const rowTexts = () => evaluate(`[...document.querySelectorAll('[data-part="tasks-list"] [data-task-text]')].map((e) => e.textContent.trim())`)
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
  // o cartão do aviso: texto, botões, e se cabe (mesmo molde da cena lembretes.mjs)
  const card = () =>
    evaluate(`(() => {
      const c = document.querySelector('[data-reminder-card]'); if (!c) return null;
      const n = document.querySelector('.notch').getBoundingClientRect(); const r = c.getBoundingClientRect();
      const p = c.querySelector('p');
      return { text: p?.textContent.trim(), cut: p ? p.scrollWidth > p.clientWidth + 1 : false, buttons: [...c.querySelectorAll('button')].map((b) => b.textContent.trim()), inside: r.left >= n.left - 1 && r.right <= n.right + 1, h: Math.round(n.height), w: Math.round(n.width) };
    })()`)
  const waitCard = async (ms = 9000) => {
    for (let t = 0; t < ms; t += 250) {
      if (await card()) { await sleep(900); return true } // a caixa termina de crescer e a trava de clique passa
      await sleep(250)
    }
    return false
  }
  const shotTop = async (name, h = 130) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: h, scale: 1.5 } })).data, 'base64'))
  const bell = () => evaluate(`localStorage.getItem(${JSON.stringify(NOTICES)}) ?? ''`)
  const away = () => mouse('mouseMoved', 5, VH - 5)

  return {
    // Linha com hora e alarme; criar com "HH:MM texto"; só a hora recusa; editar com a hora na frente
    async 'tarefas-hora-linha'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Horário na linha, tamanho ${size}`)
          const list = [
            timed(1, 'Ligar para o dentista', 60),
            task(2, 'Pagar a conta de luz', { time: '00:01' }), // hora que já passou: guarda a hora, sem aviso
            task(3, 'Responder o e-mail da reforma', { day: ago(1), time: '09:30', alertAt: Date.now() - 20 * 3600_000 }), // de ontem: o horário velho não aparece
            task(4, 'Comprar pão'),
            { ...timed(5, 'Enviar o relatório', 120), doneDay: TODAY, alertAt: 0 },
          ]
          await boot(v, list)
          await openTasks(list)
          console.log('  a linha com aviso mostra a hora e o alarme de 10 px:', ok((await textOf('[data-part="tasks-list"] li:nth-child(1) [data-part="task-time"]')) === list[0].time && (await exists('[data-part="tasks-list"] li:nth-child(1) [data-task-alarm]'))))
          console.log('  a hora que já passou aparece sem o alarme:', ok((await textOf('[data-part="tasks-list"] li:nth-child(2) [data-part="task-time"]')) === '00:01' && !(await exists('[data-part="tasks-list"] li:nth-child(2) [data-task-alarm]'))))
          console.log('  a tarefa de ontem diz "de ontem" e não mostra a hora velha:', ok(/de ontem/.test(await textOf('[data-part="tasks-list"] li:nth-child(3)')) && !(await exists('[data-part="tasks-list"] li:nth-child(3) [data-part="task-time"]'))))
          console.log('  a feita mostra a hora apagada, sem alarme:', ok((await exists('[data-part="tasks-list"] li:nth-child(5) [data-part="task-time"]')) && !(await exists('[data-part="tasks-list"] li:nth-child(5) [data-task-alarm]'))))
          console.log('  a ordem da lista não muda pela hora:', ok((await rowTexts()).join('|') === list.map((t) => t.text).join('|')))
          await shotFull(`tarefas-hora-linha-${size.toLowerCase()}`, v)
          await check(`linha ${size}`)
          if (size !== 'M') continue

          console.log('== criar com a hora na frente')
          await clearSent()
          const at = minuteAt(180)
          await typeIn('[data-part="tasks-input"]', `${clock(at)} revisar o contrato`)
          await enter(); await answer()
          const created = (await lastSave())?.tasks.at(-1)
          console.log('  grava o texto sem a hora, a hora e o aviso de hoje:', ok(created && created.text === 'revisar o contrato' && created.time === clock(at) && created.alertAt === at && created.day === TODAY), JSON.stringify(created))
          await clearSent()
          await typeIn('[data-part="tasks-input"]', '14h ligar para a oficina')
          await enter(); await answer()
          console.log('  "14h" também vale (14:00):', ok((await lastSave())?.tasks.at(-1).time === '14:00'))
          await clearSent()
          await typeIn('[data-part="tasks-input"]', '2h estudar')
          await enter(); await answer()
          console.log('  "2h estudar" continua texto:', ok((await lastSave())?.tasks.at(-1).text === '2h estudar' && (await lastSave())?.tasks.at(-1).time === ''))
          console.log('== só a hora, sem o que fazer')
          await clearSent()
          await typeIn('[data-part="tasks-input"]', '14:30')
          await enter(); await sleep(300)
          console.log('  mostra "Falta o que fazer" e não grava:', ok(/Falta o que fazer/.test(await textOf('[data-part="tasks-status"]')) && (await sentOf('tasksSave')).length === 0))
          await shotFull('tarefas-hora-linha-so-hora', v)

          console.log('== editar com a hora na frente')
          await clearSent()
          await press('[data-part="tasks-list"] li:nth-child(1) [data-task-text]')
          const field = await evaluate(`document.querySelector('[data-task-edit]')?.value`)
          console.log('  a edição abre com a hora na frente:', ok(field === `${list[0].time} Ligar para o dentista`), JSON.stringify(field))
          await shotFull('tarefas-hora-editar', v)
          await typeIn('[data-task-edit]', 'Ligar para o dentista')
          await enter(); await answer()
          const without = (await lastSave())?.tasks[0]
          console.log('  tirar a hora tira o aviso:', ok(without && without.time === '' && without.alertAt === 0))
          await clearSent()
          await press('[data-part="tasks-list"] li:nth-child(3) [data-task-text]')
          await typeIn('[data-task-edit]', `${clock(minuteAt(90))} Responder o e-mail da reforma`)
          await enter(); await answer()
          const moved = (await lastSave())?.tasks[2]
          console.log('  dar hora a uma tarefa de ontem traz ela para hoje, com aviso:', ok(moved && moved.day === TODAY && moved.alertAt > Date.now()), JSON.stringify(moved?.day))
          console.log('  nada do texto no localStorage:', ok(!(await evaluate(`JSON.stringify({...localStorage}).includes('contrato')`))))
        }
      } finally { await resetView() }
    },

    // A linha da busca: hora, "já passou: sem aviso" e só a hora
    async 'tarefas-hora-busca'() {
      try {
        const v = VIEWS.M
        await boot(v, [])
        await clickText('Apps'); await sleep(350)
        const typeSearch = async (text) => {
          await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(SEARCH)}); e.focus(); e.select() })()`)
          await sleep(120)
          await call('Input.insertText', { text }); await sleep(350)
        }
        const rowText = () => textOf('[data-task-row]')
        const future = clock(minuteAt(90))
        console.log('== 1) hora à frente')
        await typeSearch(`>tarefa ${future} ligar para o dentista`)
        console.log('  "Para hoje às HH:MM: ligar para o dentista", sem aviso de hora passada:', ok(new RegExp(`Para hoje às ${future}: ligar para o dentista`).test(await rowText()) && !(await exists('[data-task-passed]'))), JSON.stringify(await rowText()))
        await shotFull('tarefas-hora-busca-futura', v)
        console.log('== 2) hora que já passou: guarda a hora, sem aviso')
        await typeSearch('>tarefa 00:01 pagar a conta')
        console.log('  a linha diz "já passou: sem aviso":', ok(/Para hoje às 00:01: pagar a conta/.test(await rowText()) && /já passou: sem aviso/.test(await textOf('[data-task-passed]'))), JSON.stringify(await rowText()))
        await shotFull('tarefas-hora-busca-passou', v)
        await clearSent()
        await enter(); await sleep(300); await answer(); await sleep(800)
        const saved = (await lastSave())?.tasks.at(-1)
        console.log('  Enter guarda a hora com alertAt 0 e o texto sem a hora:', ok(saved && saved.text === 'pagar a conta' && saved.time === '00:01' && saved.alertAt === 0), JSON.stringify(saved))
        console.log('== 3) só a hora')
        await boot(v, []); await clickText('Apps'); await sleep(350)
        await typeSearch('>tarefa 14:30')
        console.log('  a linha diz "Falta o que fazer" e o Enter não guarda:', ok(/Falta o que fazer/.test(await rowText())))
        await clearSent()
        await enter(); await sleep(400)
        console.log('  nada foi gravado:', ok((await sentOf('tasksSave')).length === 0))
        await shotFull('tarefas-hora-busca-so-hora', v)
        console.log('== 4) "14h30" e "2h estudar"')
        await typeSearch('>tarefa 14h30 reunião')
        console.log('  "14h30" vira 14:30:', ok(/Para hoje às 14:30: reunião/.test(await rowText())), JSON.stringify(await rowText()))
        await typeSearch('>tarefa 2h estudar')
        console.log('  "2h estudar" continua texto:', ok(/Para hoje: 2h estudar/.test(await rowText())), JSON.stringify(await rowText()))
      } finally { await resetView() }
    },

    // O cartão do aviso: texto, soneca, Feito risca, 60 s sem resposta vai para o sino sem o texto; lembrete e tarefa na mesma hora
    async 'tarefas-hora-cartao'() {
      try {
        console.log('== 1) a hora chega: cartão com o texto, 5 min, 15 min e Feito')
        const first = dueIn(1, 'Ligar para o dentista', 3500)
        await boot(null, [first], { panel: false })
        await away()
        console.log('  aparece sozinho:', ok(await waitCard()))
        const c = await card()
        console.log('  texto e botões iguais aos do lembrete:', ok(c?.text === 'Ligar para o dentista' && c.buttons.join('|') === '5 min|15 min|Feito'), JSON.stringify(c))
        console.log('  520x54 e nada cortado:', ok(c?.inside && !c.cut && c.w === 520 && c.h === 54), `${c?.w}x${c?.h}`)
        console.log('  som de atenção tocou:', ok((await sentOf('sound')).some((m) => m.kind === 'attention')))
        await shotTop('tarefas-hora-cartao-aviso')
        console.log('== 2) 5 min: só o alertAt muda, a hora mostrada fica')
        await clearSent()
        await clickText('5 min'); await sleep(400); await answer()
        const snoozed = (await lastSave())?.tasks[0]
        console.log('  cartão sumiu:', ok(!(await card())))
        console.log('  alertAt daqui a ~5 min e a hora (time) como estava:', ok(snoozed && Math.abs(snoozed.alertAt - Date.now() - 5 * 60_000) < 5000 && snoozed.time === first.time), JSON.stringify(snoozed && { time: snoozed.time, em_s: Math.round((snoozed.alertAt - Date.now()) / 1000) }))
        console.log('== 3) Feito risca a tarefa')
        await boot(null, [dueIn(2, 'Tirar o lixo', 3500)], { panel: false }); await away()
        await waitCard()
        await clearSent()
        await clickText('Feito'); await sleep(400); await answer()
        const done = (await lastSave())?.tasks[0]
        console.log('  tasksSave com doneDay de hoje e alertAt 0; sem cartão:', ok(done && done.doneDay === TODAY && done.alertAt === 0 && !(await card())), JSON.stringify(done && { doneDay: done.doneDay, alertAt: done.alertAt }))
        console.log('== 4) sem resposta em 60 s: vai para o sino SEM o texto e a tarefa fica na lista')
        await boot(null, [dueIn(3, SENTINEL + ' ligar', 3500)], { panel: false }); await away()
        await waitCard()
        await clearSent()
        await sleep(62000); await answer()
        const bellText = await bell()
        console.log('  cartão sumiu:', ok(!(await card())))
        console.log('  no sino: "Tarefa das HH:MM" e "Veja na lista de hoje":', ok(/Tarefa das \d\d:\d\d/.test(bellText) && /Veja na lista de hoje/.test(bellText)))
        console.log('  o texto da tarefa não está no sino:', ok(!bellText.includes('SENTINELA')))
        const expired = (await lastSave())?.tasks[0]
        console.log('  a tarefa continua, sem aviso (alertAt 0), com a hora:', ok(expired && expired.alertAt === 0 && expired.doneDay === '' && expired.time !== ''))
        console.log('== 5) lembrete e tarefa na mesma hora: um cartão por vez')
        const at = Date.now() + 3500
        await boot(null, [dueIn(4, 'Tarefa na mesma hora', 3500)], { panel: false, reminders: [{ id: 'r1', text: 'Lembrete na mesma hora', at, createdAt: Date.now(), snoozed: false }] })
        await away(); await waitCard(12000)
        const one = (await card())?.text
        await clickText('Feito'); await sleep(700)
        const two = (await card())?.text
        console.log('  os dois aparecem, um de cada vez:', ok(new Set([one, two]).size === 2 && [one, two].every((t) => /na mesma hora/.test(t ?? ''))), JSON.stringify([one, two]))
      } finally { await resetView() }
    },

    // Em chamada o cartão da tarefa mostra só "Tarefa", sem som
    async 'tarefas-hora-chamada'() {
      try {
        console.log('== em chamada o cartão não mostra o texto e não toca')
        await boot(null, [dueIn(1, SENTINEL + ' ligar', 3500)], { panel: false })
        await host({ type: 'privacy', mic: [{ name: 'Teams', icon: null }], cam: [] })
        await sleep(300)
        await away()
        await clearSent()
        console.log('  aparece:', ok(await waitCard()))
        const c = await card()
        console.log('  só "Tarefa":', ok(c?.text === 'Tarefa'), JSON.stringify(c?.text))
        console.log('  o texto não está em lugar nenhum da tela (nem numa dica):', ok(!(await evaluate('document.body.innerText + [...document.querySelectorAll("[title]")].map((e) => e.title).join(" ")')).includes('SENTINELA')))
        console.log('  sem som:', ok((await sentOf('sound')).length === 0))
        console.log('  os botões continuam:', ok(c?.buttons.join('|') === '5 min|15 min|Feito'))
        await shotTop('tarefas-hora-cartao-chamada')
        await host({ type: 'privacy', mic: [], cam: [] })
      } finally { await resetView() }
    },

    // Foco na linha: botão de relógio, contagem, Parar; só o id vai ao localStorage; as durações são as dos Ajustes
    async 'tarefas-hora-foco'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Foco na tarefa, tamanho ${size}`)
          const list = [task(1, SENTINEL + ' relatório trimestral'), timed(2, 'Ligar para o dentista', 90), task(3, 'Comprar pão', { done: true })]
          await boot(v, list, { settings: { focusMinutes: 30, focusBreak: 7 } })
          await openTasks(list)
          console.log('  cada tarefa não feita tem o botão de foco; a feita não:', ok((await evaluate(`document.querySelectorAll('[data-task-focus]').length`)) === 2))
          await shotFull(`tarefas-hora-foco-antes-${size.toLowerCase()}`, v)
          await press('[data-part="tasks-list"] li:nth-child(1) [data-task-focus]'); await sleep(600)
          const stored = JSON.parse((await evaluate(`localStorage.getItem(${JSON.stringify(FOCUS_KEY)})`)) ?? 'null')
          console.log('  começa com as durações dos Ajustes (30/7) e guarda só o id:', ok(stored && stored.minutes === 30 && stored.breakMinutes === 7 && stored.task === list[0].id), JSON.stringify(stored))
          console.log('  o texto da tarefa nunca vai ao localStorage:', ok(!(await evaluate(`JSON.stringify({...localStorage}).includes('SENTINELA')`))))
          console.log('  o painel continua aberto na lista:', ok(await exists('[data-part="tasks-view"]')))
          console.log('  a linha mostra a contagem e o botão Parar; o botão de foco some dela:', ok((await exists('[data-part="tasks-list"] li:nth-child(1) [data-focus-chip]')) && (await exists('[data-part="tasks-list"] li:nth-child(1) [data-task-focus-stop]')) && !(await exists('[data-part="tasks-list"] li:nth-child(1) [data-task-focus]'))))
          console.log('  a outra tarefa continua com o botão (um foco por vez):', ok(await exists('[data-part="tasks-list"] li:nth-child(2) [data-task-focus]')))
          await shotFull(`tarefas-hora-foco-${size.toLowerCase()}`, v)
          await check(`foco ${size}`)
          if (size !== 'M') continue
          console.log('== outro foco toma o lugar')
          await press('[data-part="tasks-list"] li:nth-child(2) [data-task-focus]'); await sleep(500)
          const second = JSON.parse((await evaluate(`localStorage.getItem(${JSON.stringify(FOCUS_KEY)})`)) ?? 'null')
          console.log('  o foco passou para a 2ª tarefa:', ok(second?.task === list[1].id && !(await exists('[data-part="tasks-list"] li:nth-child(1) [data-focus-chip]')) && (await exists('[data-part="tasks-list"] li:nth-child(2) [data-focus-chip]'))))
          console.log('== Parar')
          await press('[data-part="tasks-list"] li:nth-child(2) [data-task-focus-stop]'); await sleep(500)
          console.log('  Parar tira a contagem e o foco do disco:', ok(!(await exists('[data-focus-chip]')) && (await evaluate(`localStorage.getItem(${JSON.stringify(FOCUS_KEY)})`)) === null))
        }
      } finally { await resetView() }
    },
  }
}
