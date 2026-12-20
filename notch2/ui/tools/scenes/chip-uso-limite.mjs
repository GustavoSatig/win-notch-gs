// Cena (slot 122) do Notch fechado › Uso e limite num chip só (lib/closed-limit.ts, usage-chip.tsx, closed-pill.tsx).
// Casos: uso normal; limite acabado (ampulheta e "volta 17h" em rosa dentro do chip, sem o chip "Limite" separado);
// leitura velha com o limite (não esmaece); limite desligado; uso escondido com o limite separado; uso ligado sem leitura; dock.
// Modo Notch com "Painel: clicar" (os chips viram botões). Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { OUT, fs, path, call, evaluate, host, click, load, dockLoad, mouse, sleep, shotBottom, SETTINGS, SESSIONS, DOCK_SETTINGS, DOCK_PLACEMENT, VW, VH } = ctx
  const MIN = 60_000, H = 3_600_000, D = 86_400_000
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const IDLE = [SESSIONS[1]]
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const CLOSED = { mascot: true, time: true, seconds: false, media: false, limit: true, system: false, queue: true, fps: true, usage: true, agents: true }
  const settings = (closed = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, openPanel: 'click', usageAlerts: { on: false, levels: [50, 75, 90, 95] }, closed: { ...CLOSED, ...closed } })

  const win = (id, rotulo, uso, back) => ({ id, rotulo, uso, volta: new Date(Date.now() + back).toISOString() })
  const usage = (ago, w5, wk) => ({ type: 'usage', sources: [{ versao: 1, fonte: 'claude', nome: 'Claude', via: 'cache', atualizado: new Date(Date.now() - ago).toISOString(), janelas: [win('5h', '5 h', w5, 2 * H), win('semana', 'Semana', wk, 3 * D)] }] })
  const LIMIT = { desde: new Date(Date.now() - 10 * MIN).toISOString(), volta: null, voltaTexto: '17h', detalhe: 'Você atingiu o limite de 5 h; volta às 17h' }
  const claude = (limit) => host({ type: 'claude', sessions: IDLE, requests: [], limit })

  // O que o notch fechado mostra: barrinhas, textos de %, chip rosa (com ampulheta), chip vermelho separado, botões de limite, opacidade do chip de uso
  const probe = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch'); if (!n) return null;
      const bars = n.querySelectorAll('span.h-\\\\[3px\\\\]').length;
      const pink = [...n.querySelectorAll('span')].filter((e) => e.className.toString().includes('text-pink-300') && e.querySelector('svg'));
      const red = [...n.querySelectorAll('span')].filter((e) => e.className.toString().includes('text-red-300') && e.querySelector('svg'));
      const pct = [...n.querySelectorAll('span')].filter((e) => !e.children.length && /^\\d+%$/.test(e.textContent.trim())).map((e) => e.textContent.trim());
      const limitBtn = [...n.querySelectorAll('[aria-label="Limite do Claude: abrir a aba Agora"]')];
      const usageBtn = [...n.querySelectorAll('[aria-label="Uso da IA: abrir os Ajustes"]')];
      const chip = limitBtn[0] || usageBtn[0];
      const r = pink[0]?.getBoundingClientRect(); const nb = n.getBoundingClientRect();
      return {
        bars, pct, pink: pink.map((e) => e.textContent.trim()), pinkColor: pink[0] ? getComputedStyle(pink[0]).color : null,
        pinkInside: r ? r.left >= nb.left && r.right <= nb.right : null, pinkH: r ? Math.round(r.height) : null,
        red: red.map((e) => e.textContent.trim()), limitBtns: limitBtn.length, usageBtns: usageBtn.length,
        limitBtnHasBars: Boolean(limitBtn[0]?.querySelector('span.h-\\\\[3px\\\\]')),
        title: chip?.title || '', opacity: chip ? getComputedStyle(chip).opacity : null,
      };
    })()`)

  async function open(closed, { limit = null, sources = usage(1 * MIN, 42, 18), cfg } = {}) {
    await load({ settings: cfg ?? settings(closed), sessions: IDLE, placement: NOTCH_PLACEMENT })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })
    await host(sources)
    await claude(limit)
    await mouse('mouseMoved', 5, VH - 5)
    await sleep(700)
  }
  // print do topo (sem a checagem de corte do shot(), que não serve para o notch fechado)
  const shotTop = async (name) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: 90, scale: 1.5 } })).data, 'base64'))

  const shotAt = async (name, h) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: h, scale: 1.5 } })).data, 'base64'))

  return {
    async 'chip-uso-limite'() {
      // 1) uso normal: barrinhas e %, nada de limite
      console.log('== 1) uso normal')
      await open({})
      let p = await probe()
      console.log('  2 barrinhas e 42%:', ok(p.bars === 2 && p.pct.join() === '42%'), '| sem chip rosa nem vermelho:', ok(!p.pink.length && !p.red.length), '| chip de uso clicável:', ok(p.usageBtns === 1 && p.limitBtns === 0))
      await shotTop('chip-uso-limite-1-normal')

      // 2) limite acabado (uso em 100%): ampulheta e "volta 17h" em rosa dentro do chip, sem o chip "Limite" separado
      console.log('== 2) limite acabado, uso à mostra')
      await open({}, { limit: LIMIT, sources: usage(1 * MIN, 100, 62) })
      p = await probe()
      console.log('  barrinhas continuam (2):', ok(p.bars === 2), '| texto rosa "volta 17h" com ampulheta:', ok(p.pink.length === 1 && p.pink[0] === 'volta 17h'), p.pinkColor, '| cor rosa (não vermelho):', ok(/^oklch\(\S+ \S+ 3[3-5]\d/.test(p.pinkColor || '')))
      console.log('  sem % (trocado pelo limite):', ok(!p.pct.length), '| sem chip vermelho separado:', ok(!p.red.length), '| um botão só, dentro do chip de uso (tem as barras):', ok(p.limitBtns === 1 && p.limitBtnHasBars && p.usageBtns === 0))
      console.log('  dica com o detalhe do aviso e o uso:', ok(/atingiu o limite/.test(p.title) && /5 h/i.test(p.title)), '| cabe no notch:', ok(p.pinkInside), '| numa linha só (altura do chip < 22):', ok(p.pinkH > 0 && p.pinkH < 22), p.pinkH)
      await shotTop('chip-uso-limite-2-acabou')
      // clicar no chip abre o painel na aba Agora (onde está o aviso do limite)
      const box = await evaluate(`(() => { const b = document.querySelector('.notch [aria-label="Limite do Claude: abrir a aba Agora"]'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      await click(box[0], box[1]); await sleep(900)
      const open2 = await evaluate(`(() => { const n = document.querySelector('.notch'); return { h: Math.round(n.getBoundingClientRect().height), banner: /limite/i.test(n.textContent) } })()`)
      console.log('  clique abre o painel (aba Agora):', ok(open2.h > 120 && open2.banner), JSON.stringify(open2))
      await shotAt('chip-uso-limite-2b-aberto', 300)

      // 3) leitura velha (3 h) com o limite: o chip não esmaece; sem o limite, esmaece como sempre
      console.log('== 3) leitura velha')
      await open({}, { limit: LIMIT, sources: usage(3 * H, 100, 62) })
      p = await probe()
      console.log('  com o limite: opacidade 1:', ok(p.opacity === '1'), p.opacity)
      await open({}, { limit: null, sources: usage(3 * H, 80, 62) })
      p = await probe()
      console.log('  sem o limite: esmaecido (0,45):', ok(p.opacity === '0.45'), p.opacity)

      // 4) "Limite" desligado nos Ajustes: o limite não aparece em lugar nenhum e o % fica
      console.log('== 4) Limite desligado')
      await open({ limit: false }, { limit: LIMIT, sources: usage(1 * MIN, 100, 62) })
      p = await probe()
      console.log('  sem rosa, sem vermelho, % à mostra:', ok(!p.pink.length && !p.red.length && p.pct.join() === '100%'))
      await shotTop('chip-uso-limite-4-limite-desligado')

      // 5) uso escondido com o limite separado: só o chip "Limite" (vermelho, "17h"), sem barrinhas
      console.log('== 5) uso escondido, limite separado')
      await open({ usage: false }, { limit: LIMIT, sources: usage(1 * MIN, 100, 62) })
      p = await probe()
      console.log('  chip separado "17h" vermelho com ampulheta:', ok(p.red.length === 1 && p.red[0] === '17h'), '| sem barrinhas, sem rosa:', ok(p.bars === 0 && !p.pink.length), '| um botão de limite:', ok(p.limitBtns === 1 && !p.limitBtnHasBars))
      await shotTop('chip-uso-limite-5-uso-escondido')
      // sem limite e com o uso escondido: nada
      await open({ usage: false }, { limit: null })
      p = await probe()
      console.log('  sem limite: nada de uso nem de limite:', ok(p.bars === 0 && !p.pink.length && !p.red.length && p.limitBtns === 0 && p.usageBtns === 0))

      // 6) uso ligado mas sem leitura + limite: o medidor apagado e o limite rosa no mesmo chip (o limite não some)
      console.log('== 6) uso sem leitura, com limite')
      await open({}, { limit: LIMIT, sources: { type: 'usage', sources: [] } })
      p = await probe()
      console.log('  rosa "volta 17h":', ok(p.pink.join() === 'volta 17h'), '| sem barrinhas e sem chip vermelho:', ok(p.bars === 0 && !p.red.length), '| um botão de limite:', ok(p.limitBtns === 1))
      await shotTop('chip-uso-limite-6-sem-leitura')

      // 7) limite com horário de outro dia: "volta amanhã 9h"
      console.log('== 7) volta amanhã')
      const amanha = new Date(); amanha.setDate(amanha.getDate() + 1); amanha.setHours(9, 0, 0, 0)
      await open({}, { limit: { ...LIMIT, volta: amanha.toISOString(), voltaTexto: undefined }, sources: usage(1 * MIN, 100, 90) })
      p = await probe()
      console.log('  "volta amanhã 9h":', ok(p.pink.join() === 'volta amanhã 9h'), '| cabe:', ok(p.pinkInside), '| numa linha só:', ok(p.pinkH > 0 && p.pinkH < 22), p.pinkH)
      await shotTop('chip-uso-limite-7-amanha')

      // 8) aviso sem horário nenhum: só "limite"
      console.log('== 8) sem horário')
      await open({}, { limit: { desde: LIMIT.desde, volta: null, detalhe: '' }, sources: usage(1 * MIN, 100, 90) })
      p = await probe()
      console.log('  só "limite":', ok(p.pink.join() === 'limite'))
    },

    // Dock: os mesmos chips (ClosedChips com docked); o limite também vai para dentro do chip de uso
    async 'chip-uso-limite-dock'() {
      console.log('== Dock: limite dentro do chip de uso')
      const cfg = { ...DOCK_SETTINGS, closed: { ...CLOSED }, openPanel: 'hover', usageAlerts: { on: false, levels: [50, 75, 90, 95] } }
      await dockLoad({ settings: cfg, sessions: IDLE })
      await host(usage(1 * MIN, 100, 62))
      await claude(LIMIT)
      await sleep(700)
      const p = await probe()
      console.log('  rosa "volta 17h":', ok(p.pink.join() === 'volta 17h'), '| sem chip vermelho:', ok(!p.red.length), '| barrinhas:', ok(p.bars >= 2))
      await shotBottom('chip-uso-limite-dock', 120)
    },
  }
}
