// Cenas do preview: Notch › Notas rápidas. PREVIEW_SLOT=280.
// O preview não tem host: a cena manda a capacidade `notes`, a lista (`notes`) e responde sozinha cada `noteSave`/`noteDelete` com `noteResult`.
// O texto das notas existe só aqui (exemplos inventados). Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365.
// Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=280 node tools/preview.mjs <pasta-saida> notas-vazia,notas-lista,notas-cheia,notas-busca,notas-hoje,notas-esc,notas-dois
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, sleep, load, dockLoad, hoverOpen, clipCheck, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx

  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const CAPS = { notes: true }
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
    await click(at[0], at[1]); await sleep(500)
    return true
  }
  const key = async (name, vk) => {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: name, code: name, windowsVirtualKeyCode: vk })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: vk })
    await sleep(600)
  }
  const esc = () => key('Escape', 27)
  const enter = () => key('Enter', 13)
  const sentAll = () => evaluate('window.__sent')
  const sentOf = async (type) => (await sentAll()).filter((m) => m.type === type)
  const clearSent = async () => { await evaluate('window.__sent.length = 0'); answered = 0 }
  const exists = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const focusedIs = (sel) => evaluate(`document.activeElement === document.querySelector(${JSON.stringify(sel)})`)

  // O host de mentira: responde cada pedido de gravar/apagar que ainda não foi respondido. `fail` troca o resultado por uma falha
  let answered = 0
  let fail = null
  async function answer() {
    const all = await sentAll()
    for (const m of all.slice(answered)) {
      if (m.type !== 'noteSave' && m.type !== 'noteDelete') continue
      await host({ type: 'noteResult', seq: m.seq, id: m.id, ok: !fail, reason: fail ?? '', updated: Date.now() })
    }
    answered = all.length
    await sleep(150)
  }
  // espera o debounce da gravação (500 ms) e responde
  const settleSaves = async () => { await sleep(750); await answer(); await sleep(300) }

  const NOW = Date.now()
  const hex = (n) => n.toString(16).padStart(16, '0')
  const note = (n, texto, agoMin = n) => ({ id: hex(n), text: texto, created: NOW - agoMin * 60_000 - 60_000, updated: NOW - agoMin * 60_000 })
  const SAMPLE = [
    note(1, 'Pedir o orçamento da reforma do banheiro\nVer prazo e forma de pagamento', 3),
    note(2, 'Senha do Wi-Fi da visita fica no quadro da cozinha', 90),
    note(3, 'Ideias para o fim de semana: trilha, cinema, jantar com a turma', 60 * 26),
    note(4, 'Comprar cabo USB-C de 2 m', 60 * 24 * 3),
    note(5, 'Ligar para o dentista e remarcar a limpeza', 60 * 24 * 9),
  ]
  const LONG = Array.from({ length: 60 }, (_, i) => `Linha ${i + 1} da nota longa: texto de exemplo para conferir a rolagem interna do campo`).join('\n').slice(0, 3000)
  const FULL = Array.from({ length: 100 }, (_, i) => note(100 + i, i === 0 ? LONG : `Nota ${i + 1} de exemplo, um texto um pouco maior para a linha da lista ficar truncada com reticências no fim`, i + 1))

  // Abre o painel com a capacidade ligada e a lista pedida; `ok:false` simula arquivo travado
  async function boot(v, items, { dock = false, listOk = true } = {}) {
    await setView(v)
    if (dock) await dockLoad({ settings: DOCK_SETTINGS, sessions: SESSIONS })
    else await load({ settings: { ...SETTINGS, layout: 'notch' }, sessions: SESSIONS })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: CAPS })
    await clearSent()
    fail = null
    if (dock) {
      await press('button[aria-label="Abrir o painel"]'); await sleep(400)
    } else await hoverOpen()
    await clickText('Agora', 'header button'); await sleep(300)
    await host({ type: 'notes', ok: listOk, items })
    await sleep(200)
  }
  // abre a tela Notas pelo ícone do cartão "Hoje"
  async function openNotes() {
    const done = await press('[data-part="today-notes"]')
    await sleep(500)
    return done && (await exists('[data-part="notes-view"]'))
  }
  // a tela Notas e o cartão Hoje dentro do painel (.notch): nada passando do fundo ou das laterais fora de uma área que rola
  const fitCheck = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = []; const limit = nb.bottom - 14;
      const scrolls = (e) => { for (let a = e.parentElement; a && a !== n; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if (o === 'auto' || o === 'scroll') return true } return false };
      for (const e of n.querySelectorAll('[data-part="notes-view"] *, [data-part="today"] *')) {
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
  const type = async (text) => {
    await evaluate(`(() => { const e = document.querySelector('[data-part="notes-editor"]'); e.focus(); e.select() })()`)
    await sleep(120)
    await call('Input.insertText', { text })
    await sleep(250)
  }
  const items = () => evaluate(`[...document.querySelectorAll('[data-note-item]')].map((e) => e.textContent.trim().slice(0, 40))`)
  const editorText = () => evaluate(`document.querySelector('[data-part="notes-editor"]')?.value ?? null`)
  const keyboardMsgs = async () => (await sentOf('keyboard')).map((m) => m.on)

  return {
    // Sem nenhuma nota: tela vazia, "Nova nota" abre o campo focado e pede o teclado
    async 'notas-vazia'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Notas vazia, tamanho ${size}`)
          await boot(v, [])
          console.log('  abriu pelo ícone do "Hoje":', ok(await openNotes()))
          console.log('  estado vazio (sem nota de exemplo):', ok((await exists('[data-part="notes-empty"]')) && (await items()).length === 0))
          await shotFull(`notas-vazia-${size.toLowerCase()}`, v)
          await check(`vazia ${size}`)
          await clearSent()
          await press('[data-part="notes-new"]'); await sleep(300)
          console.log('  "Nova nota" mostra o campo focado:', ok(await focusedIs('[data-part="notes-editor"]')))
          console.log('  mandou keyboard {on:true}:', ok((await keyboardMsgs()).includes(true)))
          console.log('  nenhum noteSave com a nota em branco:', ok((await sentOf('noteSave')).length === 0))
        }
      } finally { await resetView() }
    },

    // Lista + editor: uma gravação por edição, copiar e apagar com dois cliques
    async 'notas-lista'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Notas com lista, tamanho ${size}`)
          await boot(v, SAMPLE)
          await openNotes()
          console.log('  5 notas na lista, a mais recente primeiro:', ok((await items()).length === 5 && (await items())[0].includes('orçamento')))
          await shotFull(`notas-lista-${size.toLowerCase()}`, v)
          await check(`lista ${size}`)
          if (size !== 'M') continue
          await clearSent()
          await type('Pedir o orçamento da reforma do banheiro e do quarto')
          await settleSaves()
          const saves = await sentOf('noteSave')
          console.log('  uma edição = uma gravação (debounce):', ok(saves.length === 1), saves.length, '| texto fora do localStorage:', ok(!(await evaluate(`JSON.stringify({...localStorage}).includes('do quarto')`))))
          console.log('  status "Salvo" some depois:', ok(!/Salvando/.test((await evaluate(`document.querySelector('[data-part="notes-status"]')?.textContent ?? ''`)) ?? '')))
          await press('[data-part="notes-copy"]')
          console.log('  copiar mostra "Copiado":', ok(/Copiado/.test((await evaluate(`document.querySelector('[data-part="notes-status"]')?.textContent ?? ''`)) ?? '')))
          await clearSent()
          await press('[data-part="notes-trash"]')
          console.log('  1º clique arma "Apagar?" sem apagar:', ok((await sentOf('noteDelete')).length === 0 && /Apagar\?/.test(await evaluate(`document.querySelector('[data-part="notes-trash"]').textContent`))))
          await shotFull('notas-lista-apagar', v)
          await press('[data-part="notes-trash"]'); await sleep(300); await answer(); await sleep(400)
          console.log('  2º clique manda um noteDelete e tira da lista:', ok((await sentOf('noteDelete')).length === 1 && (await items()).length === 4))
        }
      } finally { await resetView() }
    },

    // 100 notas e uma de 3000 caracteres: rolagem interna, contador no limite, "Nova nota" travada
    async 'notas-cheia'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Notas cheia, tamanho ${size}`)
          await boot(v, FULL)
          await openNotes()
          console.log('  100 notas, "Nova nota" desligado:', ok((await items()).length === 100 && (await evaluate(`document.querySelector('[data-part="notes-new"]').disabled`))))
          const scroll = await evaluate(`(() => { const l = document.querySelector('[data-part="notes-list"]'); const e = document.querySelector('[data-part="notes-editor"]'); return { list: l.scrollHeight > l.clientHeight + 1, editor: e.scrollHeight > e.clientHeight + 1, len: e.value.length } })()`)
          console.log('  a lista rola por dentro:', ok(scroll.list), '| o campo (3000 caracteres) rola por dentro:', ok(scroll.editor && scroll.len <= 3000), scroll.len)
          await shotFull(`notas-cheia-${size.toLowerCase()}`, v)
          await check(`cheia ${size}`)
        }
      } finally { await resetView() }
    },

    // Busca de apps: "> nota texto" + Enter grava e fecha; falha mantém o texto e o 2º Enter reusa o mesmo id
    async 'notas-busca'() {
      try {
        const v = VIEWS.M
        await boot(v, SAMPLE)
        await clickText('Apps'); await sleep(350)
        const typeSearch = async (text) => {
          await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(SEARCH)}); e.focus(); e.select() })()`)
          await sleep(120)
          await call('Input.insertText', { text }); await sleep(350)
        }
        console.log('== 1) dica sem texto')
        await typeSearch('>nota')
        console.log('  a linha "Nota…" aparece com dica:', ok(/Nota/.test(await evaluate('document.body.innerText'))))
        await shotFull('notas-busca-dica', v)
        console.log('== 2) sucesso: Enter grava e fecha')
        await clearSent()
        await typeSearch('>nota comprar pilhas AA')
        console.log('  linha da nota mostra o texto:', ok(await exists('[data-note-row]')))
        await shotFull('notas-busca-texto', v)
        await enter(); await sleep(300); await answer(); await sleep(800)
        const saves = await sentOf('noteSave')
        console.log('  um noteSave com texto sem o prefixo "nota":', ok(saves.length === 1 && saves[0].text === 'comprar pilhas AA'))
        console.log('  a busca fecha/limpa depois do sucesso:', ok(!(await exists('[data-note-row]'))))
        console.log('== 3) falha: o texto fica e o 2º Enter reusa o mesmo id')
        await boot(v, SAMPLE); await clickText('Apps'); await sleep(350)
        await clearSent(); fail = 'io'
        await typeSearch('>nota ligar para a oficina')
        await enter(); await sleep(300); await answer(); await sleep(600)
        console.log('  mostra a falha e mantém o texto digitado:', ok((await exists('[data-note-row]')) && (await evaluate(`document.querySelector(${JSON.stringify(SEARCH)}).value`)).includes('ligar para a oficina')))
        await shotFull('notas-busca-falha', v)
        fail = null
        await enter(); await sleep(300); await answer(); await sleep(600)
        const ids = (await sentOf('noteSave')).map((m) => m.id)
        console.log('  2º Enter reenviou com o mesmo id:', ok(ids.length === 2 && ids[0] === ids[1]), '| e fechou:', ok(!(await exists('[data-note-row]'))))
      } finally { await resetView() }
    },

    // O ícone no cartão "Hoje": 0, 3 e 100 notas; mesma altura do cartão; clicar nele não abre a Agenda
    async 'notas-hoje'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log(`== Ícone no Hoje, tamanho ${size}`)
          // sem o recurso: o cartão como era
          await setView(v)
          await load({ settings: { ...SETTINGS, layout: 'notch' }, sessions: SESSIONS })
          await hoverOpen(); await clickText('Agora', 'header button'); await sleep(300)
          const hBase = await evaluate(`Math.round(document.querySelector('[data-part="today"]').getBoundingClientRect().height)`)
          console.log('  sem a capacidade o ícone não aparece:', ok(!(await exists('[data-part="today-notes"]'))), '| altura base', hBase)
          for (const [n, list] of [[0, []], [3, SAMPLE.slice(0, 3)], [100, FULL]]) {
            await boot(v, list)
            const h = await evaluate(`Math.round(document.querySelector('[data-part="today"]').getBoundingClientRect().height)`)
            const label = await evaluate(`document.querySelector('[data-part="today-notes"]')?.getAttribute('aria-label') ?? null`)
            console.log(`  ${n} notas: ícone "${label}" | cartão com a mesma altura:`, ok(h === hBase), h)
            await shotFull(`notas-hoje-${size.toLowerCase()}-${n}`, v)
            await check(`hoje ${size} (${n})`)
          }
          await clearSent()
          await press('[data-part="today-notes"]')
          console.log('  clicar no ícone abre as Notas e não a Agenda:', ok((await exists('[data-part="notes-view"]')) && (await exists('[data-part="today"]')) === false))
        }
      } finally { await resetView() }
    },

    // Esc em degraus: campo → tela → Agora → fechado, um passo por Esc
    async 'notas-esc'() {
      try {
        const v = VIEWS.M
        await boot(v, SAMPLE)
        await openNotes()
        await press('[data-part="notes-editor"]'); await sleep(200)
        console.log('  campo com foco:', ok(await focusedIs('[data-part="notes-editor"]')))
        await esc()
        console.log('  Esc 1: sai do campo, a tela continua:', ok(!(await focusedIs('[data-part="notes-editor"]')) && (await exists('[data-part="notes-view"]'))))
        await esc()
        console.log('  Esc 2: volta para a Agora:', ok(!(await exists('[data-part="notes-view"]')) && (await exists('[data-part="today"]'))))
        await esc()
        const open = await exists('.notch [data-part="today"]')
        console.log('  Esc 3: fecha o notch (ou o painel), sem pular degrau:', ok(!open))
        console.log('  keyboard {on:false} ao sair do campo:', ok((await keyboardMsgs()).includes(false)))
      } finally { await resetView() }
    },

    // Modo Dock (uma janela só), painel aberto pelo botão. O surface:'dock' do teclado só existe em "Os dois", que se confere no notch real
    async 'notas-dois'() {
      try {
        const v = VIEWS.M
        await boot(v, SAMPLE, { dock: true })
        console.log('  ícone do "Hoje" no painel do dock:', ok(await exists('[data-part="today-notes"]')))
        await openNotes()
        await clearSent()
        await press('[data-part="notes-editor"]'); await sleep(300)
        const kb = (await sentOf('keyboard')).filter((m) => m.on)
        console.log('  keyboard {on:true} da janela única (sem surface):', ok(kb.length > 0 && kb.every((m) => m.surface === undefined)), JSON.stringify(kb))
        await shotFull('notas-dois-dock', v)
        await check('dock')
        // uma captura no fundo claro e outra no escuro (o painel é escuro nos dois, o que muda é o que aparece em volta)
        await setBackground(236, 238, 242); await sleep(200)
        await shotFull('notas-dois-fundo-claro', v)
        await setBackground(40, 44, 52); await sleep(200)
        await shotFull('notas-dois-fundo-escuro', v)
      } finally { await setBackground(40, 44, 52); await resetView() }
    },
  }
}
