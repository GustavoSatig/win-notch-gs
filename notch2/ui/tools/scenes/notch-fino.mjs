// Notch › Modo fino: no Modo Notch a linha de 120 x 6 (ilha solta 56 x 8) e a área clicável só dela; hover abre o painel; só o que pede você aparece
// (pedido do Claude) e os avisos de baixa prioridade não; menu do botão direito liga e desliga; Ajustes › Fechado tem a opção e cabe; no Modo Dock fica o
// Neko sentado; temas claro, escuro e Estilo sem borda. Rodar (em notch2/ui, depois do build): PREVIEW_SLOT=78 node tools/preview.mjs <pasta-saida> notch-fino-repouso,notch-fino-avisos,notch-fino-ilha,notch-fino-menu,notch-fino-dock,notch-fino-temas
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { VW, VH, call, evaluate, host, mouse, click, clickText, openAjustes, shot, shotBottom, sleep, iso, load, dockLoad, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx
  const IDLE = [SESSIONS[1]] // Claude parado
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const FLOATING_PLACEMENT = { dx: 0, floating: true, up: false, dragging: false, moved: true, layout: 'notch', edgeGap: 30 }
  const PERMISSION = { id: 'r1', sessao: 's1', projeto: 'note-setup', ferramenta: 'Bash', titulo: 'Rodar comando', alvo: 'npm run build && npm run lint', tipo: 'bash', criado: iso(1000) }
  const FINISHED = { ...SESSIONS[0], estado: 'pronto', resumo: 'Revisei o layout de todas as telas', fim: iso(0), atualizado: iso(0) }
  const THIN_SETTINGS = { ...SETTINGS, thin: true }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')

  const lastBounds = async () => (await evaluate(`window.__sent.filter((m) => m.type === 'bounds').slice(-1)`))[0]
  const sent = async (re) => (await evaluate('window.__sent')).filter((m) => re.test(m.type))
  /** Tamanho do notch na tela */
  const notchBox = () => evaluate(`(() => { const n = document.querySelector('.notch'); if (!n) return null; const r = n.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } })()`)
  const hasLine = () => evaluate(`!!document.querySelector('[data-part="thin-line"]')`)
  const lineBox = () => evaluate(`(() => { const n = document.querySelector('[data-part="thin-line"]'); if (!n) return null; const r = n.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } })()`)
  const lineColor = () => evaluate(`(() => { const n = document.querySelector('[data-part="thin-line"]'); return n ? getComputedStyle(n).backgroundColor : null })()`)
  /** Cartão que aparece (aviso, menu ou painel): o notch virou maior que a linha */
  const grown = async () => (await notchBox())?.w > 200
  const open = async (settings = THIN_SETTINGS, placement = NOTCH_PLACEMENT, sessions = IDLE) => {
    await load({ settings, sessions, placement })
    await sleep(900)
  }
  const back = async () => { await mouse('mouseMoved', 5, VH - 5); await sleep(1800) }

  return {
    // Repouso: a linha, o tamanho e a área clicável certos; o mouse parado nela abre o painel em ~0,3 s; sair fecha
    async 'notch-fino-repouso'() {
      await open()
      const box = await notchBox(); const line = await lineBox(); const b = await lastBounds()
      console.log('  linha na tela:', await hasLine(), '| notch', JSON.stringify(box), '| linha', JSON.stringify(line), ok(line && line.w === 120 && line.h === 6))
      console.log('  área clicável só da linha + brilho:', JSON.stringify([b?.x, b?.y, b?.w, b?.h]), ok(b && b.w === 132 && b.h === 12 && b.y === 0), '| sem rects (Modo Notch):', ok(!b?.rects))
      console.log('  cor da linha (humor do Claude parado):', await lineColor())
      await shot('fino-1-repouso', 60)
      // hover: abre depois de 0,32 s (não antes)
      await mouse('mouseMoved', VW / 2, 2); await sleep(150)
      console.log('  aos 150 ms ainda fechado:', ok(!(await grown())))
      await sleep(600)
      console.log('  aos 750 ms o painel abriu:', ok(await grown()), JSON.stringify(await notchBox()))
      await shot('fino-2-painel', 420)
      await back()
      console.log('  saindo do painel, voltou à linha:', ok(!(await grown()) && (await hasLine())))
      // fora da linha (a margem do notch fechado normal) não abre: a área clicável é só a linha
      await mouse('mouseMoved', VW / 2 + 90, 4); await sleep(900)
      console.log('  mouse 90 px ao lado da linha (fora dela) não abre:', ok(!(await grown())))
      await back()
    },

    // O que aparece e o que some: pedido do Claude aparece; "terminou", fila mandada, bateria e uso não; o foco rodando mantém a faixa
    async 'notch-fino-avisos'() {
      await open()
      await host({ type: 'claude', sessions: IDLE, requests: [PERMISSION], limit: null }); await sleep(700)
      console.log('  pedido de permissão aparece:', ok(await grown()), JSON.stringify(await notchBox()))
      await shot('fino-3-pedido', 120)
      await host({ type: 'claude', sessions: IDLE, requests: [], limit: null }); await sleep(1500)
      console.log('  sem pedido, volta à linha:', ok(!(await grown()) && (await hasLine())))
      // "terminou": nada aparece (com o celular vira push, não aparece no PC)
      await host({ type: 'claude', sessions: [FINISHED, SESSIONS[1]], requests: [], limit: null }); await sleep(1000)
      console.log('  "Claude terminou" não abre aviso:', ok(!(await grown()) && (await hasLine())), JSON.stringify(await notchBox()))
      await shot('fino-4-terminou-sem-aviso', 60)
      // bateria baixa e uso alto: também não
      await host({ type: 'battery', devices: [{ id: 'dev:mouse', name: 'Mouse sem fio', kind: 'mouse', level: 9, charging: false }] }); await sleep(900)
      console.log('  bateria baixa não abre aviso:', ok(!(await grown())))
      await host({ type: 'battery', devices: [] }); await sleep(300)
      // Modo Jogo: volta à faixa (o FPS precisa dela); o notch some em tela cheia como sempre
      await host({ type: 'game', on: true }); await host({ type: 'fps', fps: 240 }); await sleep(900)
      console.log('  Modo Jogo mantém a faixa com o FPS:', ok(!(await hasLine())), JSON.stringify(await notchBox()))
      await shot('fino-5-jogo-faixa', 60)
      await host({ type: 'game', on: false }); await sleep(900)
      console.log('  saiu do Modo Jogo, volta à linha:', ok(await hasLine()))
    },

    // Notch solto da borda (ilha): um traço de 56 x 8 que dá para pegar; a área clicável é só dele
    async 'notch-fino-ilha'() {
      await open(THIN_SETTINGS, FLOATING_PLACEMENT)
      const line = await lineBox(); const b = await lastBounds()
      console.log('  ilha: linha', JSON.stringify(line), ok(line && line.w === 56 && line.h === 8), '| área', JSON.stringify([b?.x, b?.y, b?.w, b?.h]), ok(b && b.w === 68 && b.h === 14))
      await shot('fino-6-ilha', 80)
      await mouse('mouseMoved', line.x + line.w / 2, line.y + line.h / 2); await sleep(900)
      console.log('  hover na ilha abre o painel:', ok(await grown()))
      await back()
    },

    // Menu do botão direito: o item liga e desliga o fino; Ajustes › Fechado tem a opção e cabe (cartão rola por dentro)
    async 'notch-fino-menu'() {
      await open({ ...SETTINGS, thin: false })
      console.log('  sem o fino: sem a linha (faixa normal):', ok(!(await hasLine())))
      await click(VW / 2, 12, 'right'); await sleep(600)
      const labelOf = () => evaluate(`(() => { const b = [...document.querySelectorAll('button[aria-label], button[title]')].find((x) => /Modo (fino|normal)/.test((x.getAttribute('aria-label') || '') + (x.getAttribute('title') || ''))); return b ? (b.getAttribute('aria-label') || b.getAttribute('title')) : null })()`)
      console.log('  item do menu:', await labelOf())
      await shot('fino-7-menu', 120)
      const where = await evaluate(`(() => { const b = [...document.querySelectorAll('button[aria-label], button[title]')].find((x) => /Modo fino/.test((x.getAttribute('aria-label') || '') + (x.getAttribute('title') || ''))); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.right] })()`)
      if (where) {
        const menu = await notchBox()
        console.log('  item dentro do menu:', ok(where[2] <= menu.x + menu.w), '| menu', JSON.stringify(menu))
        await click(where[0], where[1]); await sleep(500)
        const saved = (await sent(/^notchConfigSave$/)).slice(-1)[0]
        console.log('  clique mandou thin:', saved?.thin, ok(saved?.thin === true))
      } else console.log('  item "Modo fino" não achado no menu: ERRADO')
      // Ajustes › Fechado com a linha nova
      await load({ settings: { ...SETTINGS, thin: false }, sessions: IDLE, placement: NOTCH_PLACEMENT }); await sleep(700)
      await openAjustes(); await sleep(700)
      await clickText('Aparência', '[class*="grid-cols-[120px"] > nav > button'); await sleep(300)
      await clickText('Indicadores', '[data-settings-tab]'); await sleep(500)
      const fit = await evaluate(`(() => {
        const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const limit = nb.bottom - 14; const out = [];
        const row = [...document.querySelectorAll('[data-settings-pane] *')].find((e) => e.children.length === 0 && e.textContent.trim() === 'Modo fino');
        if (!row) return { found: false, out: ['linha "Modo fino" não achada'] };
        row.scrollIntoView({ block: 'nearest' }); const r = row.getBoundingClientRect();
        const scrollerOf = (e) => { for (let a = e.parentElement; a && a !== n; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if (o === 'auto' || o === 'scroll') return a } return null };
        if (!scrollerOf(row) && r.bottom > limit + 0.5) out.push('passa do fundo do painel (' + Math.round(r.bottom - limit) + ' px) e o cartão não rola');
        const sc = scrollerOf(row);
        return { found: true, rola: !!sc, out };
      })()`)
      console.log('  Ajustes › Fechado tem a linha "Modo fino":', ok(fit.found), '| cabe ou rola por dentro:', fit.out.length ? 'PROBLEMA ' + fit.out.join('; ') : 'ok', '| rola por dentro:', fit.rola)
      await shot('fino-8-ajustes-fechado', 420)
      // ligar pela linha manda thin
      await clickText('Modo fino', 'button, [role="switch"]'); await sleep(400)
      const saved = (await sent(/^notchConfigSave$/)).slice(-1)[0]
      console.log('  ligar pela opção mandou thin:', saved?.thin, ok(saved?.thin === true))
    },

    // Modo Dock: o fino deixa só o Neko sentado (sem o dock cheio); os avisos baixos viram nada e o pedido faz o dock aparecer
    async 'notch-fino-dock'() {
      await dockLoad({ settings: { ...DOCK_SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' }, thin: true }, sessions: IDLE })
      await sleep(900)
      const parts = () => evaluate(`[...document.querySelectorAll('[data-part]')].map((n) => ({ part: n.dataset.part, hidden: n.dataset.hidden }))`)
      const base = (await parts()).find((p) => p.part === 'base')
      console.log('  Dock · Completo + fino: só o Neko sentado (base escondida = Neko):', ok(base?.hidden === 'true'), JSON.stringify(await parts()))
      await shotBottom('fino-9-dock-neko-sentado', 120)
      await host({ type: 'battery', devices: [{ id: 'dev:mouse', name: 'Mouse sem fio', kind: 'mouse', level: 9, charging: false }] }); await sleep(900)
      const baseAfter = (await parts()).find((p) => p.part === 'base')
      console.log('  bateria baixa não traz o dock nem trecho ao lado do Neko:', ok(baseAfter?.hidden === 'true'))
      await host({ type: 'battery', devices: [] }); await sleep(300)
      await host({ type: 'claude', sessions: IDLE, requests: [PERMISSION], limit: null }); await sleep(900)
      const withCard = await parts()
      console.log('  pedido do Claude aparece (cartão em cima do dock):', ok(withCard.some((p) => p.part === 'card')))
      await shotBottom('fino-10-dock-pedido', 260)
    },

    // Temas: escuro (padrão), claro e Estilo sem borda (Minimal): a linha nunca some, nem fica sem cor
    async 'notch-fino-temas'() {
      for (const [name, style] of [['escuro', null], ['sem-borda', { border: { on: false, color: 'mood', width: 1 } }], ['borda-neutra', { border: { on: true, color: 'neutral', width: 1 } }], ['borda-fixa', { border: { on: true, color: '#34d399', width: 1 } }]]) {
        const settings = style ? { ...THIN_SETTINGS, style: { dockSameAsNotch: true, limitOnEdge: true, notch: { background: { color: '#191923', top: '#060609', moodTint: true }, border: style.border, glow: { on: true, color: 'mood', strength: 'medium' } } } } : THIN_SETTINGS
        await open(settings)
        console.log(`  tema ${name}: cor da linha`, await lineColor(), ok(!!(await lineColor())))
        await shot(`fino-11-tema-${name}`, 40)
      }
      // tema claro do sistema (prefers-color-scheme): a linha continua visível
      await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] })
      await open()
      console.log('  tema claro: linha na tela', ok(await hasLine()), await lineColor())
      await shot('fino-12-tema-claro', 40)
      await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
    },
  }
}
