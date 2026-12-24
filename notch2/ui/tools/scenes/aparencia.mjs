// Cenas da Aparência (Visual › Aparência, parte 4 de 6): Ajustes › Aparência › Estilo com a prévia fixa (Fechado/Aberto), Destaque, Movimento e Abas, os 4 temas novos
// e o que a escolha muda no notch (cor de destaque no ponto da aba, nos interruptores e no trilho; abas em texto; nível de movimento).
// Tamanhos da janela do host em px de CSS: M 900 x 420, G 782 x 365. Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, OUT, call, evaluate, host, click, clickText, openAjustes, hoverOpen, sleep, load, SETTINGS, SESSIONS } = ctx
  const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
  const NAV = '[class*="grid-cols-[120px"] > nav > button'
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * (v.w === 782 ? 1.15 : 1), mobile: false })
  const resetView = () => call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false })
  const shotFull = async (name, v) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1.5 } })).data, 'base64'))
  const lastSave = async () => (await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').slice(-1)`))[0] ?? null
  const root = (name) => evaluate(`document.documentElement.style.getPropertyValue(${JSON.stringify(name)}) + '|' + document.documentElement.dataset.accent`)
  const settingsFor = (over = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, hideTaskbar: { notch: true, dock: false }, ...over })

  const MODULES = { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, chat: true, work: true }
  const panelSettings = (over = {}) => ({ ...SETTINGS, modules: MODULES, ...over })

  async function openStyle(v, over = {}) {
    await setView(v)
    await load({ settings: settingsFor(over), sessions: [SESSIONS[1]], placement: NOTCH_PLACEMENT })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} }); await sleep(200)
    await openAjustes(); await sleep(500)
    await clickText('Aparência', NAV); await sleep(300)
    await clickText('Estilo', '[data-settings-tab]'); await sleep(400)
  }
  // Escolhe na página, lê o que ela mandou ao host e devolve o `look` (e o `style`) como o host devolveria
  async function pick(text, selector = '[data-style-scroll] button', over = {}) {
    await clickText(text, selector); await sleep(250)
    const save = await lastSave()
    await host({ type: 'notchConfig', ...settingsFor(over), style: save.style, look: save.look }); await sleep(350)
    return save
  }
  // Nada passa das laterais do painel; o fundo só conta fora da área que rola (a página rola)
  const pageCheck = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
      for (const e of [...n.querySelectorAll('[class*="grid-cols-[120px"] *')]) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
        if (r.right > nb.right - 14 + 0.5 || r.left < nb.left + 14 - 0.5) out.push('lateral: ' + (e.textContent || e.tagName).trim().slice(0, 30));
        if (!e.closest('[data-style-scroll]') && r.bottom > nb.bottom - 14 + 0.5) out.push('passa do fundo: ' + (e.textContent || e.tagName).trim().slice(0, 30));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 40));
      }
      const sc = n.querySelector('[data-style-scroll]');
      return { out: [...new Set(out)].slice(0, 6), rola: sc ? sc.scrollHeight > sc.clientHeight + 1 : null, previa: n.querySelector('[data-look-preview]')?.getBoundingClientRect().height ?? null };
    })()`)
  const rows = () => evaluate(`['style.theme','style.accent','style.motion','style.tabs','style.background','style.border','style.glow'].map((id) => !!document.querySelector('[data-setting="' + id + '"]')).join()`)

  return {
    // A página nos dois tamanhos: prévia de 96 px fixa, as 7 linhas na ordem do plano, prévia Fechado e Aberto
    async 'aparencia-pagina'() {
      try {
        for (const size of ['M', 'G']) {
          const v = VIEWS[size]
          console.log('== Aparência › Estilo, tamanho ' + size)
          await openStyle(v)
          const c = await pageCheck()
          console.log('  sem corte lateral ou no fundo (a página rola), prévia de 96 px:', ok(!c.out.length && c.previa === 96), JSON.stringify(c))
          console.log('  as 7 linhas existem:', ok((await rows()) === 'true,true,true,true,true,true,true'))
          console.log('  ordem: Temas, Destaque, Movimento, Abas, Fundo, Borda, Brilho:', ok(await evaluate(`(() => { const ids = ['style.theme','style.accent','style.motion','style.tabs','style.background','style.border','style.glow'].map((id) => document.querySelector('[data-setting="' + id + '"]').getBoundingClientRect().top); return ids.every((y, i) => i === 0 || y > ids[i - 1]) })()`)))
          console.log('  prévia: Fechado mostra a faixa, Aberto mostra as abas e a onda:', ok(await evaluate(`document.querySelector('[data-look-preview="closed"]') && !document.querySelector('[data-look-preview] nav')`)))
          await shotFull(`aparencia-${size.toLowerCase()}-fechado`, v)
          await clickText('Aberto', '[data-look-preview] button'); await sleep(300)
          console.log('  prévia Aberto: abas de verdade, botão de tocar e onda:', ok(await evaluate(`!!document.querySelector('[data-look-preview="open"] nav [data-tab="now"]') && !!document.querySelector('[data-look-preview="open"] .media-play')`)))
          await shotFull(`aparencia-${size.toLowerCase()}-aberto`, v)
          await evaluate(`document.querySelector('[data-style-scroll]').scrollTop = 9999`); await sleep(200)
          await shotFull(`aparencia-${size.toLowerCase()}-rolada`, v)
        }
      } finally { await resetView() }
    },
    // Os 4 temas novos: Estilo e destaque mudam juntos; movimento e abas ficam como estavam
    async 'aparencia-temas'() {
      try {
        const v = VIEWS.M
        await openStyle(v, { look: { motion: 'economy', tabs: 'text', accent: 'white' } })
        const want = { Aurora: ['#0B1416', '#5EEAD4'], Brasa: ['#17100C', '#FDBA74'], 'Lilás': ['#14101C', '#C4B5FD'], Gelo: ['#0E1319', '#7DD3FC'] }
        for (const [name, [bg, accent]] of Object.entries(want)) {
          const s = await pick(name, '[data-setting="style.theme"] button', { look: { motion: 'economy', tabs: 'text', accent: 'white' } })
          console.log(`  tema ${name}: fundo ${bg}, destaque ${accent}, movimento e abas intactos:`, ok(s.style.notch.background.color === bg && s.look.accent === accent && s.look.motion === 'economy' && s.look.tabs === 'text'), JSON.stringify(s.look))
          console.log(`    --accent na raiz:`, ok((await root('--accent')).startsWith(accent)), await root('--accent'))
          await shotFull(`aparencia-tema-${name.toLowerCase().replace('á', 'a')}`, v)
        }
        // volta a um tema antigo: o destaque volta ao branco
        const back = await pick('Padrão', '[data-setting="style.theme"] button', { look: { motion: 'economy', tabs: 'text', accent: '#7DD3FC' } })
        console.log('  tema Padrão volta o destaque ao branco:', ok(back.look.accent === 'white'))
      } finally { await resetView() }
    },
    // Destaque, Movimento e Abas: o que a página manda e o que o notch faz com isso
    async 'aparencia-escolhas'() {
      try {
        const v = VIEWS.M
        await openStyle(v)
        let s = await pick('Capa', '[data-setting="style.accent"] button')
        console.log('  destaque Capa:', ok(s.look.accent === 'cover'), await root('--accent'))
        s = await pick('Lilás', '[data-setting="style.accent"] button')
        console.log('  destaque cor fixa Lilás (#C4B5FD):', ok(s.look.accent === '#C4B5FD' && (await root('--accent')).startsWith('#C4B5FD|custom')), await root('--accent'))
        console.log('  interruptor ligado e trilho usam o destaque:', ok(await evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--accent-ui').trim() === '#C4B5FD'`)))
        s = await pick('Humor', '[data-setting="style.accent"] button', { look: s.look })
        console.log('  destaque Humor (cor do humor agora):', ok(s.look.accent === 'mood' && /^#[0-9A-F]{6}\|custom$/i.test(await root('--accent'))), await root('--accent'))
        s = await pick('Branco', '[data-setting="style.accent"] button')
        console.log('  destaque Branco = o de sempre (interruptor verde):', ok(s.look.accent === 'white' && (await root('--accent-ui')).startsWith('#34D399|white')), await root('--accent-ui'))
        for (const [label, id] of [['Fluido', 'fluid'], ['Equilibrado', 'balanced'], ['Economia', 'economy'], ['Automático', 'auto']]) {
          s = await pick(label, '[data-setting="style.motion"] button')
          const level = await evaluate(`document.documentElement.dataset.motion`)
          console.log(`  movimento ${label}: salvou ${id} e o notch ficou em`, level, ok(s.look.motion === id && (id === 'auto' || level === id)))
        }
        s = await pick('Texto', '[data-setting="style.tabs"] button')
        console.log('  abas Texto:', ok(s.look.tabs === 'text'))
        await shotFull('aparencia-escolhas-pagina', v)
        // fora dos Ajustes: o painel com as abas em texto
        await load({ settings: panelSettings({ look: { motion: 'auto', tabs: 'text', accent: '#C4B5FD' } }), sessions: [SESSIONS[1]] })
        await host({ type: 'chatState', available: true, conversation: null, list: [], running: null, error: null, apiKeySource: 'none' })
        await hoverOpen(); await sleep(700)
        const t = await evaluate(`(() => { const nav = document.querySelector('header nav'); return { labels: [...nav.querySelectorAll('button')].map((b) => b.querySelector('span:not([aria-label])')?.textContent.trim()), noSlot: !document.querySelector('[data-tab-label]'), dot: getComputedStyle(document.querySelector('[data-tab-dot]')).backgroundColor, w: Math.round(nav.getBoundingClientRect().width) } })()`)
        console.log('  painel com abas em texto: nomes, sem espaço do nome ao lado, ponto na cor do destaque:', ok(t.labels.join() === 'Agora,Fila,Controle,Apps,Chat' && t.noSlot && t.dot === 'rgb(196, 181, 253)'), JSON.stringify(t))
        console.log('  botão de tocar na cor do destaque, com texto legível:', ok(await evaluate(`(() => { const b = document.querySelector('.media-play'); const c = getComputedStyle(b); return c.backgroundColor === 'rgb(196, 181, 253)' && c.color === 'rgb(0, 0, 0)' })()`)))
        console.log('  barra de abas cabe antes do chip e do sino:', ok(await evaluate(`(() => { const nav = document.querySelector('header nav').getBoundingClientRect(); const bell = document.querySelector('header button[title="Avisos"]').getBoundingClientRect(); return nav.right < bell.left })()`)))
        await shotFull('aparencia-painel-abas-texto', v)
      } finally { await resetView() }
    },
    // Mensagem do host sem `look` (host antigo): tudo no padrão, sem erro
    async 'aparencia-host-antigo'() {
      try {
        const v = VIEWS.M
        await setView(v)
        const old = panelSettings()
        delete old.look
        await load({ settings: old, sessions: [SESSIONS[1]] })
        await hoverOpen(); await sleep(600)
        const r = await evaluate(`({ tabLabel: !!document.querySelector('[data-tab-label]'), accent: document.documentElement.dataset.accent, motion: document.documentElement.dataset.motion })`)
        console.log('  sem look: abas em ícone, destaque branco, movimento automático:', ok(r.tabLabel && r.accent === 'white'), JSON.stringify(r))
      } finally { await resetView() }
    },
  }
}
