// Cenas da previsão da cota do Claude (lib/usage-forecast.ts): a linha embaixo de cada janela em Ajustes › Claude › Uso da IA nos 4 estados
// (uso-previsao-acaba, -dura, -esgotado, -medindo), a dica do chip de uso (uso-previsao-chip) e o recomeço da janela (uso-previsao-reset).
// As amostras vêm de 2 ou mais mensagens `usage` com `atualizado` diferente, como o host manda. Em M e G, tema Padrão.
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

  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const capsMsg = () => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })

  // Arquivo de uso como o host manda: "ago" = há quanto tempo foi lido; "back" = daqui a quanto a janela volta (null = sem horário)
  const win = (id, rotulo, uso, back) => ({ id, rotulo, uso, volta: back === null ? null : new Date(Date.now() + back).toISOString() })
  const file = (ago, janelas) => ({ versao: 1, fonte: 'claude', nome: 'Claude', via: 'cache', atualizado: new Date(Date.now() - ago).toISOString(), janelas })
  const GASTO = () => win('gasto', 'Gasto', 12.5, null)

  // Cada caso: mensagens `usage` em ordem e o estado esperado de cada janela
  const CASES = {
    // 5 h: 30 -> 45% em 29 min (ritmo recente, acaba em ~1 h 46 de uma volta em 3 h); semana: 70% em 3,5 d (ritmo da janela, acaba em ~1 d 12 h)
    acaba: {
      msgs: () => [
        file(30 * MIN, [win('5h', '5 h', 30, 3 * H), win('semana', 'Semana', 70, 3.5 * D), GASTO()]),
        file(1 * MIN, [win('5h', '5 h', 45, 3 * H), win('semana', 'Semana', 70, 3.5 * D), GASTO()]),
      ],
      expect: ['runsOut', 'runsOut'],
    },
    // 5 h parada em 38% (ritmo recente 0); semana 20% em 2 d (dura até voltar)
    dura: {
      msgs: () => [
        file(30 * MIN, [win('5h', '5 h', 38, 3 * H), win('semana', 'Semana', 20, 5 * D)]),
        file(1 * MIN, [win('5h', '5 h', 38, 3 * H), win('semana', 'Semana', 20, 5 * D)]),
      ],
      expect: ['lasts', 'lasts'],
    },
    // 5 h em 100% (volta em 1 h 20); semana 85% com 5 d passados (acaba em ~21 h)
    esgotado: {
      msgs: () => [file(1 * MIN, [win('5h', '5 h', 100, 80 * MIN), win('semana', 'Semana', 85, 2 * D)])],
      expect: ['exhausted', 'runsOut'],
    },
    // 5 h com 6 min passados e semana com 2,4 h passadas: ainda sem base para medir
    medindo: {
      msgs: () => [file(1 * MIN, [win('5h', '5 h', 3, 5 * H - 6 * MIN), win('semana', 'Semana', 1, 7 * D - 2.4 * H)])],
      expect: ['measuring', 'measuring'],
    },
  }

  // Abre Ajustes › Claude › Uso da IA com as mensagens do caso (a página abre depois: as amostras já foram guardadas, como no notch de verdade)
  async function openUso(v, msgs, settings = SETTINGS_NOTCH) {
    await setView(v)
    await load({ settings, sessions: IDLE, placement: NOTCH_PLACEMENT })
    await host(capsMsg()); await sleep(200)
    for (const m of msgs) { await host({ type: 'usage', sources: [m] }); await sleep(150) }
    await click(v.w / 2, 20, 'right'); await sleep(500)
    await clickText('Ajustes'); await sleep(500)
    await clickText('Claude', NAV); await sleep(300)
    await clickText('Uso da IA'); await sleep(400)
  }
  // As linhas de previsão da página: estado, texto, dica, cor, se o texto foi cortado e se a lista de leituras rola
  const readLines = () =>
    evaluate(`(() => {
      const list = document.querySelector('[data-setting="usage.readings"]');
      const lines = [...document.querySelectorAll('[data-forecast]')].map((e) => ({ state: e.dataset.forecast, text: e.textContent, title: e.title, color: getComputedStyle(e).color, cut: e.scrollWidth > e.clientWidth + 1, h: Math.round(e.getBoundingClientRect().height) }));
      const rows = list ? [...list.querySelectorAll('div.flex.items-center.gap-2')].map((e) => e.textContent.replace(/\\s+/g, ' ').trim()) : [];
      // quanto a lista rolava sem as linhas de previsão (antes desta fase)
      const hide = [...document.querySelectorAll('[data-forecast]')]; hide.forEach((e) => (e.style.display = 'none'));
      const before = list ? list.scrollHeight - list.clientHeight : null;
      hide.forEach((e) => (e.style.display = ''));
      return { lines, rows, before, listScroll: list ? list.scrollHeight - list.clientHeight : null, listH: list ? Math.round(list.clientHeight) : null };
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

  async function estado(name, size) {
    const c = CASES[name]
    const v = VIEWS[size]
    console.log(`== ${name} (${size})`)
    await openUso(v, c.msgs())
    const r = await readLines()
    console.log('  linhas:', JSON.stringify(r.lines.map((l) => [l.state, l.text])))
    console.log('  estados esperados', JSON.stringify(c.expect), ok(JSON.stringify(r.lines.map((l) => l.state)) === JSON.stringify(c.expect)))
    console.log('  janela "Gasto" sem linha de previsão:', ok(name !== 'acaba' || r.rows.length === 0 || r.lines.length === 2))
    console.log('  dicas:', JSON.stringify(r.lines.map((l) => l.title)))
    console.log('  cor:', JSON.stringify(r.lines.map((l) => l.color)), '| uma linha só (altura):', JSON.stringify(r.lines.map((l) => l.h)), '| texto cortado:', JSON.stringify(r.lines.map((l) => l.cut)))
    console.log('  lista de leituras: altura', r.listH, 'px, rola', r.listScroll, 'px (sem as linhas de previsão rolava', r.before, 'px)')
    const cuts = await cardCheck()
    console.log('  cortes:', cuts.length ? 'CORTE ' + cuts.join(' | ') : 'ok')
    await shotFull(`uso-previsao-${name}-${size.toLowerCase()}`, v)
  }

  return {
    async 'uso-previsao-acaba'() { try { for (const s of ['M', 'G']) await estado('acaba', s) } finally { await resetView() } },
    async 'uso-previsao-dura'() { try { for (const s of ['M', 'G']) await estado('dura', s) } finally { await resetView() } },
    async 'uso-previsao-esgotado'() { try { for (const s of ['M', 'G']) await estado('esgotado', s) } finally { await resetView() } },
    async 'uso-previsao-medindo'() { try { for (const s of ['M', 'G']) await estado('medindo', s) } finally { await resetView() } },

    // Dica do chip (faixa fechada e cabeçalho do painel aberto): a previsão vem embaixo de cada janela; depois de "reiniciar o notch"
    // (a página recarrega, sem amostras) a base volta a ser o início da janela
    async 'uso-previsao-chip'() {
      const settings = { ...SETTINGS, closed: { ...SETTINGS.closed, usage: true } }
      const start = async (msgs) => {
        await load({ settings, sessions: IDLE, placement: NOTCH_PLACEMENT })
        await host(capsMsg())
        for (const m of msgs) { await host({ type: 'usage', sources: [m] }); await sleep(150) }
        await sleep(300)
      }
      await start(CASES.acaba.msgs())
      const pill = await evaluate(`(() => { const e = document.querySelector('span[title^="Uso da IA"], button[title^="Uso da IA"]'); return e ? e.title : null })()`)
      console.log('  dica da faixa:\n    ' + (pill ?? 'NÃO ACHADA').split('\n').join('\n    '))
      console.log('  faixa com a previsão das duas janelas e a base do ritmo:', ok(!!pill && pill.split('\n').filter((l) => l.startsWith('    No ritmo atual acaba em')).length === 2 && pill.includes('ritmo da última hora') && pill.includes('ritmo desde o início da janela')))
      await hoverOpen()
      const header = await evaluate(`(() => { const b = document.querySelector('header button[title$="Clique para abrir os Ajustes"]'); return b ? b.title : null })()`)
      console.log('  dica do cabeçalho igual à da faixa (mais o "Clique…"):', ok(!!header && !!pill && header === pill + '\n\nClique para abrir os Ajustes'))
      await ctx.shot('uso-previsao-chip-aberto', 420)
      // reinício do notch: uma leitura só (sem amostras anteriores)
      await start([CASES.acaba.msgs()[1]])
      const again = await evaluate(`(() => { const e = document.querySelector('span[title^="Uso da IA"], button[title^="Uso da IA"]'); return e ? e.title : null })()`)
      console.log('  depois de reiniciar:\n    ' + (again ?? 'NÃO ACHADA').split('\n').join('\n    '))
      console.log('  base volta para o início da janela:', ok(!!again && !again.includes('ritmo da última hora') && again.includes('ritmo desde o início da janela')))
    },

    // A janela recomeça (outro horário de volta e uso baixo): as amostras antigas saem e a linha volta a "Medindo o ritmo…"
    async 'uso-previsao-reset'() {
      const v = VIEWS.M
      try {
        await openUso(v, CASES.acaba.msgs())
        let r = await readLines()
        console.log('  antes:', JSON.stringify(r.lines.map((l) => [l.state, l.text])), ok(r.lines[0]?.state === 'runsOut'))
        await host({ type: 'usage', sources: [file(0, [win('5h', '5 h', 2, 5 * H - 4 * MIN), win('semana', 'Semana', 70.4, 3.5 * D), GASTO()])] }); await sleep(400)
        r = await readLines()
        console.log('  depois do reset da 5 h:', JSON.stringify(r.lines.map((l) => [l.state, l.text])), ok(r.lines[0]?.state === 'measuring' && r.lines[1]?.state === 'runsOut'))
        await shotFull('uso-previsao-reset-m', v)
      } finally { await resetView() }
    },
  }
}
