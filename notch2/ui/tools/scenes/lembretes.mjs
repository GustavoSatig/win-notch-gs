// Cenas do preview: Usos › Lembretes com Soneca (parte 2 de 3). PREVIEW_SLOT=177.
// O preview não tem host: a cena guarda lembretes no localStorage antes de carregar (o notch lê na abertura), manda o que o host mandaria (privacy, game) e confere o que a interface mostra e manda.
// Casos: criando pelo launcher ("> lembrar 15m revisar o PR", dicas de entrada incompleta), o cartão (5 min, 15 min, Feito, 60 s sem resposta vai para o sino),
// em chamada (só "Lembrete", sem som), Modo Jogo (nada na tela, cartão ao sair) e o bloco "Lembretes" do sino (hora e Cancelar).
// O contador/chip da pilha fica no canto de baixo à esquerda do cartão: a cena confere que o ícone não encosta nessa faixa.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=177 node tools/preview.mjs <pasta-saida> lembretes-criando,lembretes-cartao,lembretes-chamada,lembretes-jogo,lembretes-sino
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, mouse, click, clickText, sleep, load, hoverOpen, SETTINGS, SESSIONS, VW, VH } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const IDLE = [SESSIONS[1]]
  const KEY = 'notch.reminders.v1'
  const SEARCH = 'input[placeholder^="Buscar app"]'
  const CAPS = { privacyUse: true }
  const shot = async (name, h = 130) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: h, scale: 1.5 } })).data, 'base64'))
  const sent = async (type) => (await evaluate('window.__sent')).filter((m) => m.type === type)
  const clearSent = () => evaluate('window.__sent.length = 0')
  const stored = async () => JSON.parse((await evaluate(`localStorage.getItem(${JSON.stringify(KEY)}) ?? '[]'`)) || '[]')
  const bell = () => evaluate(`localStorage.getItem('notch.notices') ?? ''`)
  const away = () => mouse('mouseMoved', 5, VH - 5)

  // Guarda os lembretes e abre o notch (a página é carregada duas vezes: na primeira o localStorage ainda é do origin certo)
  async function open(reminders, { caps = CAPS } = {}) {
    await call('Page.navigate', { url: `http://127.0.0.1:${4317 + Number(process.env.PREVIEW_SLOT || 0) * 10}/` })
    await sleep(500)
    await evaluate(`localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(reminders))}); localStorage.removeItem('notch.notices')`)
    await load({ settings: { ...SETTINGS, layout: 'notch' }, placement: NOTCH_PLACEMENT, sessions: IDLE })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps })
    await sleep(300)
    await away()
  }
  const rem = (id, text, inMs, extra = {}) => ({ id, text, at: Date.now() + inMs, createdAt: Date.now(), snoozed: false, ...extra })
  const card = () =>
    evaluate(`(() => {
      const c = document.querySelector('[data-reminder-card]'); if (!c) return null;
      const n = document.querySelector('.notch').getBoundingClientRect(); const r = c.getBoundingClientRect();
      const icon = c.querySelector('svg')?.parentElement.getBoundingClientRect();
      const p = c.querySelector('p');
      return { text: p?.textContent.trim(), cut: p ? p.scrollWidth > p.clientWidth + 1 : false, buttons: [...c.querySelectorAll('button')].map((b) => b.textContent.trim()), inside: r.left >= n.left - 1 && r.right <= n.right + 1, h: Math.round(n.height), w: Math.round(n.width),
        // o contador da pilha ocupa 14 px a 3 px do fundo, na esquerda: o ícone tem que ficar acima dele
        iconFree: icon ? icon.bottom <= n.bottom - 17 : null };
    })()`)
  const waitCard = async (ms = 8000) => {
    for (let t = 0; t < ms; t += 250) {
      if (await card()) {
        await sleep(900) // a caixa termina de crescer e a trava de clique (350 ms) passa
        return true
      }
      await sleep(250)
    }
    return false
  }
  const pressKey = async (key, vk) => {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode: vk })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: vk })
    await sleep(300)
  }
  const type = async (text) => {
    await evaluate(`document.querySelector(${JSON.stringify(SEARCH)})?.focus()`)
    await sleep(120)
    await evaluate(`document.querySelector(${JSON.stringify(SEARCH)})?.select()`)
    await call('Input.insertText', { text })
    await sleep(350)
  }
  const row = () => evaluate(`(() => { const e = document.querySelector('[data-reminder-row]'); return e ? e.textContent.trim() : null })()`)

  return {
    // Criando pelo launcher: a linha, as dicas e o Enter
    async 'lembretes-criando'() {
      console.log('== 1) "> lembrar" na busca de apps')
      await open([])
      await hoverOpen()
      await clickText('Apps')
      await sleep(350)
      await clearSent()
      await type('>lembr')
      console.log('  o comando "Lembrar…" aparece na lista:', ok((await evaluate('document.body.innerText')).includes('Lembrar…')))
      await type('>lembrar')
      console.log('  sem argumento: dica com o exemplo:', ok(/lembrar 15m revisar o PR/.test((await row()) ?? '')), JSON.stringify(await row()))
      await type('>lembrar revisar o PR')
      console.log('  sem "quando": dica "Não entendi quando":', ok(/Não entendi quando/.test((await row()) ?? '')), JSON.stringify(await row()))
      await type('>lembrar 15m')
      console.log('  sem texto: dica "Falta o que lembrar":', ok(/Falta o que lembrar/.test((await row()) ?? '')))
      await type('>lembrar 15m revisar o PR')
      const r = await row()
      console.log('  linha "Lembrar às hh:mm: revisar o PR":', ok(/^Lembrar às \d\d:\d\d: revisar o PR/.test(r ?? '')), JSON.stringify(r))
      console.log('  sem "Nenhum comando" em cima do lembrete:', ok(!(await evaluate('document.body.innerText')).includes('Nenhum comando')))
      await shot('lembretes-1-linha', 330)
      await type('>lembrar amanhã 9:00 dentista')
      console.log('  amanhã:', ok(/Lembrar amanhã às 09:00: dentista/.test((await row()) ?? '')), JSON.stringify(await row()))
      await type('>lembrar 15m revisar o PR')
      console.log('== 2) Enter cria, grava e fecha o painel')
      await pressKey('Enter', 13)
      await sleep(500)
      const list = await stored()
      console.log('  1 lembrete gravado em notch.reminders.v1:', ok(list.length === 1 && list[0].text === 'revisar o PR'), JSON.stringify(list.map((x) => ({ text: x.text, em_min: Math.round((x.at - Date.now()) / 60000) }))))
      console.log('  nenhuma mensagem nova ao host (só rotina):', ok((await sent('reminder')).length === 0))
      console.log('  o texto digitado nunca foi ao host:', ok(!JSON.stringify(await evaluate('window.__sent')).includes('revisar o PR')))
    },

    // O cartão: 60 s, sono, soneca e Feito
    async 'lembretes-cartao'() {
      console.log('== 1) lembrete vence: cartão com texto, 5 min, 15 min e Feito, com som')
      await open([rem('a', 'Revisar o PR do notch', 3500)])
      await clearSent()
      console.log('  aparece sozinho:', ok(await waitCard()))
      const c = await card()
      console.log('  texto e botões:', ok(c?.text === 'Revisar o PR do notch' && c.buttons.join('|') === '5 min|15 min|Feito'), JSON.stringify(c))
      console.log('  520x54 (cabe e nada cortado), ícone acima da faixa do contador:', ok(c?.inside && !c.cut && c.iconFree && c.w === 520 && c.h === 54), `${c?.w}x${c?.h}`)
      console.log('  som de atenção tocou:', ok((await sent('sound')).some((m) => m.kind === 'attention')))
      await shot('lembretes-2-cartao')
      console.log('== 2) 5 min: some e volta com horário novo')
      await clickText('5 min'); await sleep(400)
      console.log('  cartão sumiu:', ok(!(await card())))
      const l = await stored()
      console.log('  o mesmo lembrete, adiado, daqui a ~5 min:', ok(l.length === 1 && l[0].snoozed && Math.abs(l[0].at - Date.now() - 5 * 60000) < 4000), JSON.stringify(l.map((x) => ({ snoozed: x.snoozed, em_s: Math.round((x.at - Date.now()) / 1000) }))))
      console.log('== 3) Feito remove')
      await open([rem('b', 'Tirar o lixo', 3500)])
      await waitCard()
      await clickText('Feito'); await sleep(400)
      console.log('  lista vazia e sem cartão:', ok((await stored()).length === 0 && !(await card())))
      console.log('== 4) sem resposta em 60 s: vai para o sino e sai da lista')
      await open([rem('c', 'Ligar para o João', 3500)])
      await waitCard()
      await sleep(62000)
      console.log('  cartão sumiu:', ok(!(await card())))
      console.log('  no sino:', ok((await bell()).includes('Ligar para o João') && (await bell()).includes('"source":"reminder"')))
      console.log('  fora da lista:', ok((await stored()).length === 0))
      console.log('== 5) venceu durante o sono (há 3 h): o cartão aparece ao abrir')
      await open([rem('d', 'Pagar a conta', -3 * 3600000)])
      console.log('  cartão na abertura:', ok(await waitCard(4000)))
      console.log('== 6) dois vencidos: um por vez, o mais antigo primeiro')
      await open([rem('e', 'Segundo', -1000), rem('f', 'Primeiro', -60000)])
      await waitCard(4000)
      console.log('  primeiro o mais antigo:', ok((await card())?.text === 'Primeiro'), JSON.stringify((await card())?.text))
      await clickText('Feito'); await sleep(500)
      console.log('  depois o outro:', ok((await card())?.text === 'Segundo'), JSON.stringify((await card())?.text))
    },

    // Em chamada: só "Lembrete", sem som
    async 'lembretes-chamada'() {
      console.log('== em chamada o cartão não mostra o texto e não toca')
      await open([rem('a', 'SENTINELA-senha do cofre 123', 3500)])
      await host({ type: 'privacy', mic: [{ name: 'Teams', icon: null }], cam: [] })
      await sleep(300)
      await clearSent()
      console.log('  aparece:', ok(await waitCard()))
      const c = await card()
      console.log('  só "Lembrete":', ok(c?.text === 'Lembrete'), JSON.stringify(c?.text))
      console.log('  o texto não está em lugar nenhum da tela (nem na dica):', ok(!(await evaluate('document.body.innerText + [...document.querySelectorAll("[title]")].map((e) => e.title).join(" ")')).includes('SENTINELA')))
      console.log('  sem som:', ok((await sent('sound')).length === 0))
      console.log('  os botões continuam:', ok(c?.buttons.join('|') === '5 min|15 min|Feito'))
      await shot('lembretes-3-chamada')
      await host({ type: 'privacy', mic: [], cam: [] })
    },

    // Modo Jogo: nada na tela; entra no sino; o cartão aparece ao sair
    async 'lembretes-jogo'() {
      console.log('== Modo Jogo: não aparece, vai para o sino, cartão ao sair do jogo')
      await open([rem('a', 'Revisar o PR', 3500)])
      await host({ type: 'game', on: true })
      await sleep(5500)
      console.log('  sem cartão durante o jogo:', ok(!(await card())))
      console.log('  no sino:', ok((await bell()).includes('Revisar o PR')))
      console.log('  continua na lista (o cartão ainda vem):', ok((await stored()).length === 1))
      console.log('  sem som no jogo:', ok((await sent('sound')).filter((m) => m.kind === 'attention').length === 0))
      await host({ type: 'game', on: false })
      console.log('  ao sair do jogo o cartão aparece:', ok(await waitCard(4000)))
      await shot('lembretes-4-pos-jogo')
      console.log('== adiado e vence de novo em outro jogo: avisa outra vez no sino')
      await clickText('5 min'); await sleep(300)
      await host({ type: 'game', on: true })
      await evaluate(`localStorage.removeItem('notch.notices'); window.__now = Date.now; Date.now = () => window.__now.call(Date) + 6 * 60000`)
      await host({ type: 'wake', id: 1 }); await sleep(500)
      console.log('  venceu com o notch dormindo, conferiu ao acordar e avisou no sino:', ok((await bell()).includes('Revisar o PR') && !(await card())))
      await evaluate('Date.now = window.__now')
      await host({ type: 'game', on: false })
    },

    // Sino: o bloco "Lembretes" com hora e Cancelar
    async 'lembretes-sino'() {
      console.log('== bloco "Lembretes" nos Avisos')
      await open([rem('a', 'Revisar o PR', 15 * 60000), rem('b', 'Dentista', 26 * 3600000)])
      await hoverOpen()
      await clickText('Avisos')
      await sleep(500)
      const block = await evaluate(`(() => { const b = document.querySelector('[data-reminders-block]'); return b ? { text: b.innerText.replace(/\\s+/g, ' '), cancels: [...b.querySelectorAll('button')].map((x) => x.textContent.trim()) } : null })()`)
      console.log('  bloco com os dois, hora e Cancelar:', ok(block && /Revisar o PR/.test(block.text) && /Dentista/.test(block.text) && /amanhã/.test(block.text) && block.cancels.length === 2), JSON.stringify(block))
      await shot('lembretes-5-sino', 340)
      await clickText('Cancelar'); await sleep(400)
      console.log('  Cancelar tira da lista:', ok((await stored()).length === 1))
    },
  }
}
