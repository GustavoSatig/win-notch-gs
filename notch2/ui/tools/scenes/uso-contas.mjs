// Cenas do uso do Claude separado por conta: Ajustes › Claude › Uso da IA com uma e com duas contas (nome pelo plano, "Conta N", nome dado pelo Gustavo,
// leitura velha esmaecida, previsão de cada conta) e a dica do chip de uso com as duas contas. Em M e G, tema Padrão.
// As mensagens `usage` são as do host: um arquivo por conta (fonte `claude-<chave>`, com `conta` e `plano`). As chaves abaixo são inventadas.
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365. Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, hoverOpen, sleep, load, SETTINGS, SESSIONS } = ctx
  const MIN = 60_000, H = 3_600_000, D = 86_400_000
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NAV = '[class*="grid-cols-[120px"] > nav > button'
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const IDLE = [SESSIONS[1]]
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const SETTINGS_NOTCH = {
    ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, hideTaskbar: { notch: true, dock: false },
    dock: { openApps: true, reserve: true, reserveNeko: false, status: true, date: true },
  }
  const K1 = '11e594f48195', K2 = '642c62760aa5'

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const capsMsg = () => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })

  // Arquivo de uso de uma conta, como o host manda: "ago" = há quanto tempo foi lido; "back" = daqui a quanto a janela volta
  const win = (id, rotulo, uso, back) => ({ id, rotulo, uso, volta: new Date(Date.now() + back).toISOString() })
  const account = (key, plan, ago, p5h, pSem, backs = [3 * H, 4 * D]) => ({
    versao: 1, fonte: `claude-${key}`, nome: 'Claude', conta: key, ...(plan ? { plano: plan } : {}), via: 'cache', atualizado: new Date(Date.now() - ago).toISOString(),
    janelas: [win('5h', '5 h', p5h, backs[0]), win('semana', 'Semana', pSem, backs[1])],
  })

  // Abre Ajustes › Claude › Uso da IA com as mensagens `usage` (cada uma com todas as contas) e devolve a leitura dos cartões
  async function openUso(v, msgs, settings = SETTINGS_NOTCH) {
    await setView(v)
    await load({ settings, sessions: IDLE, placement: NOTCH_PLACEMENT })
    await host(capsMsg()); await sleep(200)
    for (const sources of msgs) { await host({ type: 'usage', sources }); await sleep(150) }
    await click(v.w / 2, 20, 'right'); await sleep(500)
    await clickText('Ajustes'); await sleep(500)
    await clickText('Claude', NAV); await sleep(300)
    await clickText('Uso da IA'); await sleep(400)
  }
  // Cada cartão da lista de leituras: nome, esmaecido, campo "Nome desta conta" (valor e sugestão), janelas e linhas de previsão
  const readCards = () =>
    evaluate(`(() => {
      const list = document.querySelector('[data-setting="usage.readings"]');
      const cards = list ? [...list.children].map((c) => {
        const input = c.querySelector('input[aria-label="Nome desta conta"]');
        const lines = [...c.querySelectorAll('[data-forecast]')].map((e) => e.dataset.forecast);
        return { name: c.querySelector('p')?.textContent.replace(/\\s+/g, ' ').trim(), faded: c.className.includes('opacity-45'), field: !!input, value: input ? input.value : null, placeholder: input ? input.placeholder : null,
          windows: [...c.querySelectorAll('div.flex.items-center.gap-2')].map((e) => e.textContent.replace(/\\s+/g, ' ').trim()), forecast: lines, inputCut: input ? input.scrollWidth > input.clientWidth + 1 : false };
      }) : [];
      return { cards, listH: list ? Math.round(list.clientHeight) : null, listScroll: list ? list.scrollHeight - list.clientHeight : null };
    })()`)
  // Nada passa do fundo do painel nem dos lados e o cartão da direita não rola (a lista de leituras rola por conta própria)
  const cardCheck = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
      for (const e of [...n.querySelectorAll('[class*="grid-cols-[120px"] *')]) {
        if (e.closest('.notch') !== n) continue;
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (e.closest('.notch-scroll')) { if (r.right > nb.right - 14) out.push('lateral (lista): ' + e.textContent.trim().slice(0, 30)); continue; }
        if (r.bottom > nb.bottom - 14) out.push('passa do fundo: ' + (e.textContent || e.tagName).trim().slice(0, 30));
        if (r.right > nb.right - 14 || r.left < nb.left + 14) out.push('lateral: ' + (e.textContent || e.tagName).trim().slice(0, 30));
      }
      for (const sec of n.querySelectorAll('[class*="grid-cols-[120px"] section.card')) if (sec.scrollHeight > sec.clientHeight + 1) out.push('cartão rola: ' + sec.scrollHeight + ' > ' + sec.clientHeight);
      return [...new Set(out)].slice(0, 8);
    })()`)
  const scrollList = (to) => evaluate(`(() => { const l = document.querySelector('[data-setting="usage.readings"]'); l.scrollTop = ${to === 'end' ? 'l.scrollHeight' : 0}; return l.scrollTop })()`)
  const chipTitle = () => evaluate(`(() => { const e = document.querySelector('span[title^="Uso da IA"], button[title^="Uso da IA"]'); return e ? e.title : null })()`)
  const log = (cards) => console.log('  cartões:', JSON.stringify(cards.map((c) => [c.name, c.field ? `campo "${c.value}" (sugestão "${c.placeholder}")` : 'sem campo', c.faded ? 'esmaecido' : 'normal'])))

  async function twoAccounts(name, size, sources, expectNames, expectPlaceholders) {
    const v = VIEWS[size]
    console.log(`== ${name} (${size})`)
    await openUso(v, [sources()])
    const r = await readCards()
    log(r.cards)
    console.log('  nomes esperados', JSON.stringify(expectNames), ok(JSON.stringify(r.cards.map((c) => c.name)) === JSON.stringify(expectNames)))
    console.log('  campo "Nome desta conta" em cada cartão, vazio e com a sugestão:', ok(r.cards.length === 2 && r.cards.every((c, i) => c.field && c.value === '' && c.placeholder === expectPlaceholders[i])))
    console.log('  lista de leituras: altura', r.listH, 'px, rola', r.listScroll, 'px (rola sozinha, o cartão não)')
    console.log('  texto do campo cortado:', ok(!r.cards.some((c) => c.inputCut)))
    const cuts = await cardCheck()
    console.log('  cortes:', cuts.length ? 'CORTE ' + cuts.join(' | ') : 'ok')
    await shotFull(`uso-contas-${name}-${size.toLowerCase()}`, v)
    if (r.listScroll > 0) { await scrollList('end'); await sleep(200); await shotFull(`uso-contas-${name}-${size.toLowerCase()}-fim`, v) }
  }

  return {
    // Uma conta só: "Claude", sem o campo de nome
    async 'uso-contas-uma'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== uma conta (${size})`)
          await openUso(v, [[account(K1, 'Ultra', MIN, 30, 40)]])
          const r = await readCards()
          log(r.cards)
          console.log('  um cartão "Claude", sem campo de nome:', ok(r.cards.length === 1 && r.cards[0].name === 'Claude' && !r.cards[0].field))
          const cuts = await cardCheck()
          console.log('  cortes:', cuts.length ? 'CORTE ' + cuts.join(' | ') : 'ok')
          await shotFull(`uso-contas-uma-${size.toLowerCase()}`, v)
        }
      } finally { await resetView() }
    },

    // Duas contas com planos diferentes: "Claude · Ultra" e "Claude · Max 5x"; a mais nova na frente
    async 'uso-contas-duas'() {
      try {
        for (const size of ['M', 'G']) await twoAccounts('duas', size, () => [account(K1, 'Ultra', 5 * MIN, 30, 40), account(K2, 'Max 5x', MIN, 62, 18)], ['Claude · Max 5x', 'Claude · Ultra'], ['Max 5x', 'Ultra'])
      } finally { await resetView() }
    },

    // Duas contas com o mesmo plano: "Conta 1" e "Conta 2" pela ordem fixa da chave (a de chave menor é a Conta 1, mesmo com a leitura mais velha)
    async 'uso-contas-iguais'() {
      try {
        for (const size of ['M', 'G']) await twoAccounts('iguais', size, () => [account(K1, 'Max 5x', 5 * MIN, 30, 40), account(K2, 'Max 5x', MIN, 62, 18)], ['Claude · Conta 2', 'Claude · Conta 1'], ['Conta 2', 'Conta 1'])
      } finally { await resetView() }
    },

    // O Gustavo dá um nome à conta (campo de texto): o cartão, a dica do chip e o que vai para o host mudam; Esc desfaz; vazio volta ao padrão
    async 'uso-contas-nome'() {
      const v = VIEWS.M
      try {
        console.log('== nome dado à conta (M)')
        const settings = { ...SETTINGS_NOTCH, closed: { ...SETTINGS_NOTCH.closed, usage: true } }
        await openUso(v, [[account(K1, 'Ultra', 5 * MIN, 30, 40), account(K2, 'Max 5x', MIN, 62, 18)]], settings)
        const typeInto = async (index, text, key = 'Enter') => {
          const at = await evaluate(`(() => { const i = [...document.querySelectorAll('input[aria-label="Nome desta conta"]')][${index}]; i.scrollIntoView({ block: 'center' }); const r = i.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
          await click(at[0], at[1]); await sleep(200)
          await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 })
          if (text) await call('Input.insertText', { text }); else await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 })
          await sleep(200)
          await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode: key === 'Enter' ? 13 : 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: key === 'Enter' ? 13 : 27 })
          await sleep(400)
        }
        const sent = () => evaluate(`(() => { const m = window.__sent.filter((x) => x.type === 'notchConfigSave').pop(); return m ? m.usageAccounts : null })()`)
        let r = await readCards()
        log(r.cards)
        // a conta de leitura mais nova (K2, Max 5x) é o cartão 0
        await typeInto(0, 'Trabalho')
        r = await readCards(); log(r.cards)
        console.log('  cartão ganha o nome dado:', ok(r.cards[0].name === 'Claude · Trabalho' && r.cards[0].value === 'Trabalho' && r.cards[1].name === 'Claude · Ultra'))
        console.log('  enviado ao host (usageAccounts):', JSON.stringify(await sent()), ok(JSON.stringify(await sent()) === JSON.stringify({ [K2]: 'Trabalho' })))
        await shotFull('uso-contas-nome-m', v)
        // Esc desfaz o que foi digitado e não grava
        await typeInto(0, 'Outro nome', 'Escape')
        r = await readCards()
        console.log('  Esc desfaz:', ok(r.cards[0].name === 'Claude · Trabalho' && r.cards[0].value === 'Trabalho'), JSON.stringify(await sent()))
        // nome grande demais é cortado em 24 letras
        await typeInto(1, 'um nome de conta bem mais comprido que o limite')
        r = await readCards(); log(r.cards)
        console.log('  limite de 24 letras:', ok(r.cards[1].value.length <= 24 && r.cards[1].name === 'Claude · ' + r.cards[1].value), JSON.stringify(r.cards[1].value))
        // vazio volta ao nome padrão e tira a conta do que é gravado
        await typeInto(0, '')
        r = await readCards()
        console.log('  vazio volta ao padrão:', ok(r.cards[0].name === 'Claude · Max 5x' && r.cards[0].value === ''), JSON.stringify(await sent()))
      } finally { await resetView() }
    },

    // Uma das contas sem leitura nova há mais de 1 h: esmaecida e "pode estar desatualizado"; a outra normal
    async 'uso-contas-velha'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== conta velha (${size})`)
          await openUso(v, [[account(K1, 'Ultra', 3 * H, 30, 40), account(K2, 'Max 5x', MIN, 62, 18)]])
          const r = await readCards()
          log(r.cards)
          console.log('  a velha esmaecida, a nova normal:', ok(r.cards.length === 2 && !r.cards[0].faded && r.cards[1].faded && r.cards[1].name.includes('pode estar desatualizado')))
          console.log('  campo de nome também nos dois cartões:', ok(r.cards.every((c) => c.field)))
          const cuts = await cardCheck()
          console.log('  cortes:', cuts.length ? 'CORTE ' + cuts.join(' | ') : 'ok')
          await shotFull(`uso-contas-velha-${size.toLowerCase()}`, v)
        }
      } finally { await resetView() }
    },

    // Previsão de cada conta: as amostras seguem a conta (uma acaba antes de voltar, a outra dura)
    async 'uso-contas-previsao'() {
      const v = VIEWS.M
      try {
        console.log('== previsão por conta (M)')
        const before = [account(K1, 'Ultra', 30 * MIN, 30, 20), account(K2, 'Max 5x', 30 * MIN, 38, 20, [3 * H, 5 * D])]
        const now = [account(K1, 'Ultra', MIN, 45, 20), account(K2, 'Max 5x', MIN, 38, 20, [3 * H, 5 * D])]
        await openUso(v, [before, now])
        const r = await readCards()
        log(r.cards)
        console.log('  previsão de cada conta:', JSON.stringify(r.cards.map((c) => [c.name, c.forecast])))
        // conta mais nova primeiro: empate de leitura -> ordem do id; K1 sobe (acaba), K2 parada (dura)
        const byName = Object.fromEntries(r.cards.map((c) => [c.name, c.forecast]))
        console.log('  Ultra (sobe 15 pontos em 29 min): acaba antes de voltar; Max 5x (parada): dura:', ok(byName['Claude · Ultra']?.[0] === 'runsOut' && byName['Claude · Max 5x']?.[0] === 'lasts'))
        const cuts = await cardCheck()
        console.log('  cortes:', cuts.length ? 'CORTE ' + cuts.join(' | ') : 'ok')
        await shotFull('uso-contas-previsao-m', v)
        if (r.listScroll > 0) { await scrollList('end'); await sleep(200); await shotFull('uso-contas-previsao-m-fim', v) }
      } finally { await resetView() }
    },

    // Dica do chip de uso e do cabeçalho com as duas contas (cada janela com o nome da conta; uma delas com o nome dado nos Ajustes)
    async 'uso-contas-chip'() {
      const settings = { ...SETTINGS, closed: { ...SETTINGS.closed, usage: true }, usageAccounts: { [K1]: 'Casa' } }
      await load({ settings, sessions: IDLE, placement: NOTCH_PLACEMENT })
      await host(capsMsg())
      await host({ type: 'usage', sources: [account(K1, 'Ultra', 4.5 * MIN, 30, 40), account(K2, 'Max 5x', 2.5 * MIN, 62, 18)] }) // idades longe da virada de minuto: a dica não muda entre as duas leituras
      await sleep(400)
      const pill = await chipTitle()
      console.log('  dica da faixa:\n    ' + (pill ?? 'NÃO ACHADA').split('\n').join('\n    '))
      console.log('  uma linha por janela de cada conta, com o nome:', ok(!!pill && pill.includes('Claude · Max 5x · 5 h: 62%') && pill.includes('Claude · Casa · 5 h: 30%') && !pill.includes(K1) && !pill.includes(K2)))
      await hoverOpen()
      const header = await evaluate(`(() => { const b = document.querySelector('header button[title$="Clique para abrir os Ajustes"]'); return b ? b.title : null })()`)
      console.log('  dica do cabeçalho igual à da faixa (mais o "Clique…"):', ok(!!header && !!pill && header === pill + '\n\nClique para abrir os Ajustes'))
      if (header !== pill + '\n\nClique para abrir os Ajustes') console.log('  cabeçalho:\n    ' + String(header).split('\n').join('\n    '))
      await ctx.shot('uso-contas-chip-aberto', 420)
    },
  }
}
