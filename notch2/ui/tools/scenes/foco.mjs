// Cenas do preview: Avisos e tempo › Foco 25/5, timer e Foco do Windows (parte 2 de 4). PREVIEW_SLOT=188.
// O foco e os timers são só da interface (localStorage): a cena guarda o estado antes de abrir e confere a contagem na pílula e no dock (foco, pausa, timer e foco com timer),
// os cartões do fim de cada fase e o do fim atrasado, o som e o sino, a busca ("> foco 50/10", "> timer 10m"), o chip do Foco do Windows e Ajustes › Geral cabendo em P, M e G.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=188 node tools/preview.mjs <pasta-saida> foco-contagem,foco-cartoes,foco-busca,foco-windows,foco-ajustes
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, clickText, openAjustes, sleep, load, hoverOpen, dockLoad, SETTINGS, SESSIONS, VW, VH } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const MIN = 60_000
  const REMINDERS = 'notch.reminders.v1'
  const SEARCH = 'input[placeholder^="Buscar app"]'
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const IDLE = [SESSIONS[1]]
  const CAPS = { privacyUse: true, taskbar: true, volumeStep: true, screenshots: true }
  // As mesmas janelas das cenas perfis e o-que-aparece
  const VIEWS = { P: { w: 700, h: 400 }, M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
  const shot = async (name, { y = 0, h = 110, w = VW } = {}) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y, width: w, height: h, scale: 1.5 } })).data, 'base64'))
  const away = () => mouse('mouseMoved', 5, VH - 5)
  const text = () => evaluate('document.body.innerText')
  const sounds = async () => (await evaluate('window.__sent')).filter((m) => m.type === 'sound').map((m) => m.kind)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const stored = async () => JSON.parse((await evaluate(`localStorage.getItem('notch.focus.v2')`)) ?? 'null')
  const bell = async () => (await evaluate(`localStorage.getItem('notch.notices') ?? ''`)).includes('"source":"focus"')

  // Uma fase que acaba daqui a `leftMs` (negativo = já acabou)
  const cycle = (phase, leftMs, minutes = 25, breakMinutes = 5) => {
    const end = Date.now() + leftMs
    return { phase, start: end - (phase === 'work' ? minutes : breakMinutes) * MIN, end, minutes, breakMinutes }
  }
  const timer = (leftMs, minutes = 10) => ({ id: 't' + leftMs, text: 'SENTINELA macarrão', at: Date.now() + leftMs, createdAt: Date.now(), snoozed: false, timer: { minutes } })
  // Os timers entram antes do load (o notch lê ao abrir)
  async function putTimers(list) {
    await call('Page.navigate', { url: `http://127.0.0.1:${4317 + Number(process.env.PREVIEW_SLOT || 0) * 10}/` })
    await sleep(500)
    await evaluate(`localStorage.setItem('${REMINDERS}', ${JSON.stringify(JSON.stringify(list))}); for (const k of ['notch.notices', 'notch.notices.seen', 'notch.quiet.v1']) localStorage.removeItem(k)`)
  }
  async function open({ focus = null, timers = [], settings = {}, platform = 'windows' } = {}) {
    await putTimers(timers)
    await load({ settings: { ...SETTINGS, layout: 'notch', ...settings }, placement: NOTCH_PLACEMENT, sessions: IDLE, focusCycle: focus })
    await host({ type: 'capabilities', platform, shell: platform === 'linux' ? 'electron' : 'wpf-webview2', hostVersion: 'preview', caps: platform === 'linux' ? {} : CAPS })
    await sleep(300)
    await away()
  }
  const chips = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch').getBoundingClientRect();
      const read = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { text: e.textContent.trim(), title: e.title, phase: e.dataset.focusChip, inside: r.left >= n.left && r.right <= n.right + 0.5 } };
      return { focus: read('[data-focus-chip]'), timer: read('[data-timer-chip]'), silence: read('[data-silence-chip]'), w: Math.round(n.width) };
    })()`)
  const card = () =>
    evaluate(`(() => {
      const c = document.querySelector('[data-focus-card]'); if (!c) return null;
      const n = document.querySelector('.notch').getBoundingClientRect(); const p = c.querySelector('p');
      return { event: c.dataset.focusCard, text: p.textContent.trim(), cut: p.scrollWidth > p.clientWidth + 1, buttons: [...c.querySelectorAll('button')].map((b) => b.textContent.trim()), w: Math.round(n.width), h: Math.round(n.height) };
    })()`)
  const waitCard = async (ms = 9000) => {
    for (let t = 0; t < ms; t += 250) {
      if (await card()) { await sleep(900); return card() } // a caixa termina de crescer e a trava de clique passa
      await sleep(250)
    }
    return null
  }
  const COUNT = /^\d{1,2}:\d\d$/

  async function checkChips(where, y, dockSettings) {
    const cases = [
      ['foco', { focus: cycle('work', 24 * MIN) }],
      ['pausa', { focus: cycle('break', 4 * MIN) }],
      ['timer', { timers: [timer(9 * MIN), timer(20 * MIN, 30)] }],
      ['foco-e-timer', { focus: cycle('work', 24 * MIN), timers: [timer(9 * MIN)] }],
    ]
    for (const [name, state] of cases) {
      if (dockSettings) {
        await putTimers(state.timers ?? [])
        await dockLoad({ sessions: IDLE })
        if (state.focus) { // o dockLoad não leva o ciclo: grava, recarrega e manda de novo o que o host mandaria
          await load({ settings: dockSettings, placement: { ...NOTCH_PLACEMENT, floating: true, up: true, layout: 'dock', edgeGap: 6 }, sessions: IDLE, focusCycle: state.focus })
          await host({ type: 'dock', apps: ctx.baseApps(), foreground: null })
        }
        await sleep(600)
      } else await open(state)
      const a = await chips(); await sleep(1100); const b = await chips()
      const wantFocus = Boolean(state.focus); const wantTimer = Boolean(state.timers)
      console.log(`  ${where}, ${name}: foco`, ok(Boolean(a.focus) === wantFocus && (!wantFocus || (COUNT.test(a.focus.text) && a.focus.phase === state.focus.phase && a.focus.inside))), '| timer', ok(Boolean(a.timer) === wantTimer && (!wantTimer || (COUNT.test(a.timer.text) && a.timer.inside))), '| conta', ok((a.focus ?? a.timer).text !== (b.focus ?? b.timer).text), '| largura estável', ok(a.w === b.w), JSON.stringify([a.focus?.text, a.timer?.text, a.w, b.w]))
      if (wantTimer) console.log('    o mais próximo, sem o texto do timer:', ok(/^[89]:/.test(a.timer.text) && !a.timer.title.includes('SENTINELA') && !(await text()).includes('SENTINELA')))
      await shot(`foco-${where}-${name}`, { y })
    }
  }

  return {
    async 'foco-contagem'() {
      console.log('== contagem na pílula e no dock')
      await checkChips('notch', 0, null)
      await checkChips('dock', VH - 110, { ...SETTINGS, layout: 'dock', dock: { openApps: true, reserve: true, status: true, date: true } })
      await open({ focus: cycle('work', 24 * MIN), settings: { variant: { notch: 'neko', dock: 'full' } } })
      console.log('  Notch · Neko: com foco a faixa fica à mostra:', ok(Boolean((await chips()).focus)))
      await putTimers([])
    },

    async 'foco-cartoes'() {
      console.log('== 1) o foco acaba: a pausa começa sozinha')
      await open({ focus: cycle('work', 6000) })
      await clearSent()
      let c = await waitCard()
      console.log('  cartão:', ok(c?.event === 'workDone' && c.text === 'Pausa de 5 min começou' && c.buttons.join('|') === '+5 min de foco|Parar' && !c.cut), JSON.stringify(c))
      console.log('  um som, o do foco (o silêncio do próprio foco já saiu):', ok((await sounds()).join() === 'focus'), '| fora do sino:', ok(!(await bell())))
      await shot('foco-cartao-1-pausa')
      await clickText('+5 min de foco')
      let s = await stored()
      console.log('  +5 min: volta ao foco por 5 min, com as durações do ciclo:', ok(s?.phase === 'work' && Math.abs(s.end - Date.now() - 5 * MIN) < 3000 && s.minutes === 25 && s.breakMinutes === 5), '| cartão some:', ok(!(await card())))

      console.log('== 2) a pausa acaba: o próximo foco espera o clique')
      await open({ focus: cycle('break', 6000, 50, 10) })
      await clearSent()
      c = await waitCard()
      console.log('  cartão:', ok(c?.event === 'breakDone' && c.text === 'A pausa acabou' && c.buttons.join('|') === 'Começar foco|Parar' && !c.cut), JSON.stringify(c), '| som:', ok((await sounds()).join() === 'focus'), '| nada rodando:', ok((await stored()) === null))
      await shot('foco-cartao-2-fim-da-pausa')
      await clickText('Começar foco')
      s = await stored()
      console.log('  Começar foco: as mesmas durações (50/10):', ok(s?.phase === 'work' && s.minutes === 50 && s.breakMinutes === 10 && Math.abs(s.end - Date.now() - 50 * MIN) < 3000))

      console.log('== 3) Parar no meio da pausa')
      await open({ focus: cycle('work', 6000) })
      await waitCard()
      await clickText('Parar')
      console.log('  sem pausa e sem cartão:', ok((await stored()) === null && !(await card()) && !(await chips()).focus))

      console.log('== 4) acabou com o PC dormindo (há 40 min)')
      await open({ focus: cycle('work', -40 * MIN) })
      c = await waitCard(4000)
      console.log('  cartão com a hora, sem pausa nem botões:', ok(c?.event === 'workLate' && /^Foco de 25 min acabou (ontem )?às \d\d:\d\d$/.test(c.text) && c.buttons.length === 0 && !c.cut && (await stored()) === null), JSON.stringify(c), '| no sino:', ok(await bell()), '| sem som:', ok((await sounds()).length === 0))
      await shot('foco-cartao-3-atrasado')

      console.log('== 5) Modo Jogo: conta, não toca e deixa no sino')
      await open({ focus: cycle('work', 6000) })
      await host({ type: 'game', on: true }); await clearSent()
      await sleep(6500)
      console.log('  sem som:', ok((await sounds()).length === 0), '| no sino:', ok(await bell()), '| a pausa corre:', ok((await stored())?.phase === 'break'))
      await host({ type: 'game', on: false })
    },

    async 'foco-busca'() {
      const type = async (value) => {
        await evaluate(`document.querySelector(${JSON.stringify(SEARCH)})?.focus()`); await sleep(120)
        await evaluate(`document.querySelector(${JSON.stringify(SEARCH)})?.select()`)
        await call('Input.insertText', { text: value }); await sleep(350)
      }
      const enter = async () => {
        await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
        await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await sleep(400)
      }
      const row = (sel) => evaluate(`document.querySelector('${sel}')?.textContent.trim() ?? null`)
      const openApps = async () => { await hoverOpen(); await clickText('Apps'); await sleep(350) }
      console.log('== busca')
      await open({ settings: { focusMinutes: 30, focusBreak: 7 } }); await openApps()
      await type('>foco')
      console.log('  "> foco" usa os Ajustes (30/7):', ok(/^Foco de 30 min até \d\d:\d\d, depois pausa de 7 min/.test((await row('[data-focus-row]')) ?? '')), JSON.stringify(await row('[data-focus-row]')))
      await type('>foco parar')
      console.log('  parar sem foco: dica:', ok(/Nenhum foco rodando/.test((await row('[data-focus-row]')) ?? '')))
      await type('>foco 200')
      console.log('  fora da faixa: dica:', ok(/5 a 120/.test((await row('[data-focus-row]')) ?? '')))
      await type('>foco 50/10')
      await shot('foco-busca-1-foco', { h: 330 })
      await enter()
      const s = await stored()
      console.log('  Enter começa 50/10:', ok(s?.minutes === 50 && s.breakMinutes === 10 && s.phase === 'work'))
      await openApps(); await type('>foco parar'); await enter()
      console.log('  "> foco parar" para:', ok((await stored()) === null))
      await openApps(); await type('>timer 10m macarrão')
      console.log('  "> timer":', ok(/^Timer de 10 min até \d\d:\d\d: macarrão/.test((await row('[data-reminder-row]')) ?? '')), JSON.stringify(await row('[data-reminder-row]')))
      await shot('foco-busca-2-timer', { h: 330 })
      await enter(); await away(); await sleep(900)
      console.log('  Enter cria e a pílula conta:', ok(/^(10:00|9:\d\d)$/.test((await chips()).timer?.text ?? '')))
      await putTimers([])
    },

    async 'foco-windows'() {
      console.log('== Foco do Windows: chip e silêncio; com o ajuste desligado, nada')
      for (const windowsFocus of [true, false]) {
        await open({ settings: { quiet: { windowsFocus } } })
        await host({ type: 'windowsFocus', on: true }); await sleep(500)
        console.log(`  ajuste ${windowsFocus ? 'ligado' : 'desligado'}: chip`, ok(Boolean((await chips()).silence) === windowsFocus), JSON.stringify((await chips()).silence))
        await shot(`foco-windows-${windowsFocus ? 'ligado' : 'desligado'}`)
        await host({ type: 'windowsFocus', on: false }); await sleep(500)
        console.log('    desligou: sem chip', ok(!(await chips()).silence))
      }
      await open({ focus: cycle('work', 24 * MIN) })
      console.log('  o foco do notch não acende o chip do silêncio (a contagem já diz):', ok(!(await chips()).silence))
    },

    async 'foco-ajustes'() {
      try {
        for (const [size, view] of Object.entries(VIEWS)) {
          await open({ settings: { size } })
          await setView(view)
          await openAjustes(); await sleep(500)
          const r = await evaluate(`(() => {
            const pane = document.querySelector('[data-settings-pane]'); const cards = [...pane.querySelectorAll('section.card')];
            const cut = [...pane.querySelectorAll('*')].filter((e) => getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim());
            return { rows: [...pane.querySelectorAll('[data-setting]')].map((e) => e.dataset.setting), fits: cards.every((c) => c.scrollHeight <= c.clientHeight + 1), over: cards.map((c) => c.scrollHeight - c.clientHeight), cut };
          })()`)
          console.log(`== Ajustes › Geral em ${size}: cabe sem rolar`, ok(r.fits), JSON.stringify(r.over), '| nada cortado', ok(r.cut.length === 0), JSON.stringify(r.cut), '| linha do Foco do Windows', ok(r.rows.includes('general.windowsFocus')), '| as quatro linhas da direita', ok(['general.meetings', 'general.screenshots', 'general.wheelVolume', 'general.windowsFocus'].every((id) => r.rows.includes(id))))
          await shot(`foco-ajustes-${size.toLowerCase()}`, { h: view.h, w: view.w })
          await resetView()
        }
        await open(); await openAjustes(); await sleep(500)
        await clearSent()
        await clickText('Mais foco'); await clickText('Menos pausa')
        const last = (await evaluate('window.__sent')).filter((m) => m.type === 'notchConfigSave').at(-1)
        console.log('== passos: foco 25 → 30 e pausa 5 → 4 chegam ao host:', ok(last?.focusMinutes === 30 && last.focusBreak === 4), JSON.stringify([last?.focusMinutes, last?.focusBreak]))
        await open({ platform: 'linux' }); await openAjustes(); await sleep(500)
        console.log('== Linux: sem a linha do Foco do Windows', ok(!(await evaluate(`!!document.querySelector('[data-setting="general.windowsFocus"]')`))))
      } finally {
        await resetView()
      }
    },
  }
}
