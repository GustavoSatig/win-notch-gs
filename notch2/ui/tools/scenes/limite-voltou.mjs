// Cena (slot 192) do Claude › O limite voltou (lib/limit-back.ts, hooks/use-limit-back.ts, usage-peek.tsx, dock-notice.tsx).
// "O limite do Claude voltou": 60 s depois da hora de volta o notch avisa uma vez (cartão de 60 s + som + linha no sino).
// Casos: cartão no notch; trecho no dock; sino; Modo Jogo (só o sino); em chamada (só o sino, sem som); Modo fino (som e sino, sem cartão);
// "Avisos de uso" desligado; sessão que terminou bem depois do limite (cancela calado); guarda o limite ao vê-lo (hora, texto da semana, sem horário).
// O pedido guardado é plantado no localStorage antes de recarregar a interface, com a hora de disparo 12 s à frente do plantio:
// a cena espera esse tempo e manda uma mensagem do host (o relógio lento do notch) para o aviso sair.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=192 node tools/preview.mjs <pasta-saida> limite-voltou
export default function scenes(ctx) {
  const { OUT, fs, path, call, evaluate, host, load, dockLoad, mouse, sleep, shotBottom, iso, SETTINGS, SESSIONS, DOCK_SETTINGS, VW, VH } = ctx
  const MIN = 60_000
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const KEY = 'notch.limitBack.v1'
  const TITLE = 'O limite do Claude voltou'
  const IDLE = [{ ...SESSIONS[1], fim: iso(40 * MIN), atualizado: iso(40 * MIN) }] // pronta há 40 min: já saiu da lista, não cancela nada
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const ALERTS = { on: true, levels: [50, 75, 90, 95] }
  const notchSettings = (over = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, openPanel: 'click', usageAlerts: ALERTS, ...over })
  const dockSettings = (over = {}) => ({ ...DOCK_SETTINGS, usageAlerts: ALERTS, ...over })
  const CAPS = { type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { privacyUse: true } }
  const claude = (sessions = IDLE, limit = null) => host({ type: 'claude', sessions, requests: [], limit })

  const shotTop = async (name, h = 110) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: h, scale: 1.5 } })).data, 'base64'))
  const sounds = async () => (await evaluate('window.__sent')).filter((m) => m.type === 'sound').map((m) => m.kind)
  const shown = () => evaluate(`document.body.innerText.includes(${JSON.stringify(TITLE)})`)
  const bell = () => evaluate(`JSON.parse(localStorage.getItem('notch.notices') || '[]').filter((n) => n.id.startsWith('usage:limit-back')).map((n) => ({ title: n.title, priority: n.priority }))`)
  const pending = () => evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(KEY)}) || 'null')`)

  // Planta o limite guardado (visto há 5 min, volta 60 s antes da hora de disparo), carrega a interface e espera a hora; devolve quando o aviso já devia ter saído.
  async function arm({ dock = false, settings, before, sessions = IDLE } = {}) {
    await load({ settings: notchSettings(), sessions: IDLE, placement: NOTCH_PLACEMENT }) // só para ter a origem do localStorage
    const t0 = Date.now()
    const fireAt = t0 + 12_000
    await evaluate(`localStorage.setItem(${JSON.stringify(KEY)}, JSON.stringify({ since: ${t0 - 5 * MIN}, until: ${fireAt - MIN} })); localStorage.removeItem('notch.notices')`)
    if (dock) await dockLoad({ settings: settings ?? dockSettings(), sessions })
    else await load({ settings: settings ?? notchSettings(), sessions, placement: NOTCH_PLACEMENT })
    await host(CAPS)
    if (before) await before()
    await mouse('mouseMoved', 5, VH - 5)
    while (Date.now() < fireAt + 500) await sleep(300)
    await evaluate('window.__sent.length = 0')
    await claude(sessions) // o relógio lento: uma mensagem do host faz a interface conferir de novo
    await sleep(900)
  }

  return {
    async 'limite-voltou'() {
      // 1) cartão no notch: texto, som, sino, e some ao clicar
      console.log('== 1) cartão no notch')
      await arm()
      console.log('  cartão "' + TITLE + '":', ok(await shown()), '| som de atenção uma vez:', ok((await sounds()).join() === 'attention'), '| linha no sino (prioridade alta):', ok(JSON.stringify(await bell()) === JSON.stringify([{ title: TITLE, priority: 'high' }])))
      console.log('  sem "volta às" nem % no cartão:', ok(!(await evaluate(`/volta às|em \\d+%/.test(document.body.innerText)`))), '| guardado como "done" (um disparo só):', ok((await pending())?.done === true))
      await shotTop('limite-voltou-1-cartao')
      await claude() // outro tick: não avisa de novo
      await sleep(500)
      console.log('  segundo tick não repete o som nem a linha:', ok((await sounds()).length === 1 && (await bell()).length === 1))
      await mouse('mouseMoved', VW / 2, 40); await sleep(200)
      const box = await evaluate(`(() => { const e = [...document.querySelectorAll('p')].find((p) => p.textContent.includes(${JSON.stringify(TITLE)})); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      if (box) { await mouse('mouseMoved', box[0], box[1]); await mouse('mousePressed', box[0], box[1], 'left', 1); await mouse('mouseReleased', box[0], box[1], 'left', 1); await sleep(600) }
      console.log('  clicar fecha o cartão:', ok(box && !(await shown())))

      // 2) trecho no dock
      console.log('== 2) trecho no dock')
      await arm({ dock: true })
      const dockTxt = await evaluate(`[...document.querySelectorAll('button[data-dock-item]')].map((b) => b.title).filter((t) => t === ${JSON.stringify(TITLE)}).length`)
      const dockShort = await evaluate(`[...document.querySelectorAll('button[data-dock-item]')].some((b) => b.textContent.trim() === 'Limite voltou' && b.scrollWidth <= b.clientWidth + 1)`)
      console.log('  trecho ao lado do Neko (dica com o texto inteiro, "Limite voltou" sem corte):', ok(dockTxt === 1 && dockShort), '| som e sino:', ok((await sounds()).join() === 'attention' && (await bell()).length === 1))
      await shotBottom('limite-voltou-2-dock', 120)

      // 3) sino: a linha tem título, texto e cor verde guardados
      console.log('== 3) sino')
      const notice = await evaluate(`JSON.parse(localStorage.getItem('notch.notices') || '[]').find((n) => n.id.startsWith('usage:limit-back'))`)
      console.log('  título, texto, fonte "usage" e cor verde:', ok(notice && notice.title === TITLE && notice.text === 'Pode voltar a usar' && notice.source === 'usage' && notice.color === '#34D399'), JSON.stringify(notice))

      // 4) Modo Jogo: só o sino
      console.log('== 4) Modo Jogo')
      await arm({ before: () => host({ type: 'game', on: true }) })
      console.log('  sem cartão e sem som:', ok(!(await shown()) && (await sounds()).length === 0), '| a linha do sino sai:', ok((await bell()).length === 1))

      // 5) em chamada: só o sino, sem som e sem cartão
      console.log('== 5) em chamada')
      await arm({ before: () => host({ type: 'privacy', mic: [{ name: 'Discord', icon: null }], cam: [] }) })
      console.log('  sem cartão e sem som:', ok(!(await shown()) && (await sounds()).length === 0), '| a linha do sino sai:', ok((await bell()).length === 1))

      // 6) Modo fino: som e sino (a superfície esconde o cartão)
      console.log('== 6) Modo fino')
      await arm({ settings: notchSettings({ thin: true }) })
      console.log('  som e sino, sem cartão:', ok(!(await shown()) && (await sounds()).join() === 'attention' && (await bell()).length === 1))

      // 7) "Avisos de uso" desligado: nada
      console.log('== 7) Avisos de uso desligado')
      await arm({ settings: notchSettings({ usageAlerts: { on: false, levels: [50, 75, 90, 95] } }) })
      console.log('  nem cartão, nem som, nem sino:', ok(!(await shown()) && (await sounds()).length === 0 && (await bell()).length === 0))

      // 8) sessão terminou bem depois do limite: o limite já tinha voltado, cancela calado
      console.log('== 8) sessão terminou bem depois do limite')
      const worked = [{ ...SESSIONS[1], id: 's7', fim: iso(1 * MIN), atualizado: iso(1 * MIN) }]
      await arm({ sessions: worked })
      console.log('  nem cartão, nem som, nem sino:', ok(!(await shown()) && (await sounds()).length === 0 && (await bell()).length === 0), '| guardado como "done":', ok((await pending())?.done === true))

      // 9) ao ver o limite: guarda a hora (volta em 1 h), o texto da semana e nada quando não há horário
      console.log('== 9) guarda o limite ao vê-lo')
      const seen = async (limit) => {
        await load({ settings: notchSettings(), sessions: IDLE, placement: NOTCH_PLACEMENT })
        await evaluate(`localStorage.removeItem(${JSON.stringify(KEY)})`)
        await load({ settings: notchSettings(), sessions: IDLE, placement: NOTCH_PLACEMENT })
        await claude(IDLE, limit)
        await sleep(600)
        return pending()
      }
      const since = new Date(Date.now() - 2 * MIN)
      const back = Date.now() + 60 * MIN
      let p = await seen({ desde: since.toISOString(), volta: new Date(back).toISOString(), voltaTexto: '', detalhe: 'Você atingiu o limite' })
      console.log('  com horário: guarda a volta:', ok(p && Math.abs(p.until - back) < 1000 && Math.abs(p.since - since.getTime()) < 1000 && !p.done), JSON.stringify(p))
      p = await seen({ desde: since.toISOString(), volta: null, voltaTexto: 'Mon 12:00am', detalhe: 'Você atingiu o limite semanal' })
      const monday = new Date(); monday.setDate(monday.getDate() + ((1 - monday.getDay() + 7) % 7 || 7)); monday.setHours(0, 0, 0, 0)
      console.log('  texto da semana "Mon 12:00am": guarda a próxima segunda à meia-noite:', ok(p && (p.until === monday.getTime())), JSON.stringify(p), monday.toISOString())
      p = await seen({ desde: since.toISOString(), volta: null, voltaTexto: '', detalhe: 'Você atingiu o limite' })
      console.log('  sem horário: não guarda nada (não avisa):', ok(p === null))
    },
  }
}
