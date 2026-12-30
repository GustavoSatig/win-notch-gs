// Cenas do Desempenho › Relógio e brilho baratos (partes DS4): slot 140 = desempenho-relogio, slot 141 = desempenho-painel.
// Relógio: com segundos, sem segundos e no Modo Jogo (perde os segundos); largura estável entre as trocas do texto; contido (contain).
// Painel: aberto e parado (nenhum loop de animação do brilho nem do mascote); o brilho segue na força dos Ajustes e some desligado.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { OUT, fs, path, call, evaluate, host, load, mouse, sleep, shot, SETTINGS, SESSIONS, VW, VH } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const IDLE = [SESSIONS[1]]
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const CLOSED = { mascot: true, time: true, seconds: true, media: false, limit: false, system: false, queue: true, fps: true, usage: false, agents: true, battery: false }
  const settings = (closed = {}, extra = {}) => ({
    ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, openPanel: 'hover',
    usageAlerts: { on: false, levels: [50, 75, 90, 95] }, closed: { ...CLOSED, ...closed }, ...extra,
  })
  const surface = (glowOn) => ({ background: { color: '#191923', top: '#060609', moodTint: true }, border: { on: true, color: 'mood', width: 1 }, glow: { on: glowOn, color: 'mood', strength: 'medium' } })
  const shotTop = async (name, h = 90) =>
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: h, scale: 1.5 } })).data, 'base64'))

  async function openClosed(closed = {}, { game = false, glow } = {}) {
    await load({ settings: settings(closed, glow === undefined ? {} : { style: { dockSameAsNotch: true, notch: surface(glow), dock: surface(glow) } }), sessions: IDLE, placement: NOTCH_PLACEMENT })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })
    if (game) await host({ type: 'game', on: true })
    await mouse('mouseMoved', 5, VH - 5)
    await sleep(700)
  }

  // O relógio do notch fechado: texto, formato, tamanho do relógio e do notch, contenção
  const clockProbe = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch'); const c = n?.querySelector('[data-closed-clock]');
      if (!c) return null;
      const cs = getComputedStyle(c); const r = c.getBoundingClientRect(); const nb = n.getBoundingClientRect();
      return { text: c.textContent.trim(), w: Math.round(r.width * 100) / 100, nw: Math.round(nb.width), contain: cs.contain, nums: cs.fontVariantNumeric, inside: r.left >= nb.left && r.right <= nb.right };
    })()`)
  // Animações em loop vivas na página (o spinner de "Lendo…" não conta: nada lendo na cena)
  const loops = () => evaluate(`document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations === Infinity).map((a) => a.animationName || a.constructor.name)`)
  const glowProbe = () =>
    evaluate(`(() => {
      const g = document.querySelector('.notch > .notch-glow'); if (!g) return null;
      const cs = getComputedStyle(g); return { opacity: Number(cs.opacity), anim: cs.animationName, animations: g.getAnimations().length };
    })()`)

  return {
    async 'desempenho-relogio'() {
      console.log('== 1) com segundos (fora do Modo Jogo)')
      await openClosed({ seconds: true })
      let p = await clockProbe()
      console.log('  HH:MM:SS:', ok(p && /^\d{2}:\d{2}:\d{2}$/.test(p.text)), p?.text, '| contido (layout paint style):', ok(p && (p.contain === 'content' || (/layout/.test(p.contain) && /paint/.test(p.contain) && /style/.test(p.contain)))), p?.contain,
        '| dígitos tabulares:', ok(p && /tabular-nums/.test(p.nums)), '| dentro do notch:', ok(p?.inside))
      // 6 leituras em ~3,3 s: o texto muda, a largura do relógio e do notch não
      const widths = new Set(), notchWidths = new Set(), texts = new Set()
      for (let i = 0; i < 6; i++) { const q = await clockProbe(); widths.add(q.w); notchWidths.add(q.nw); texts.add(q.text); await sleep(560) }
      console.log('  texto trocou ao vivo:', ok(texts.size >= 3), texts.size, '| largura do relógio estável:', ok(widths.size === 1), [...widths].join(','), '| largura do notch estável:', ok(notchWidths.size === 1), [...notchWidths].join(','))
      await shotTop('desempenho-relogio-1-segundos')

      console.log('== 2) sem segundos')
      await openClosed({ seconds: false })
      p = await clockProbe()
      console.log('  HH:MM:', ok(p && /^\d{2}:\d{2}$/.test(p.text)), p?.text)

      console.log('== 3) Modo Jogo perde os segundos (o ajuste continua ligado)')
      await openClosed({ seconds: true }, { game: true })
      p = await clockProbe()
      const gamepad = await evaluate(`Boolean(document.querySelector('.notch [title="Modo Jogo ativo"]'))`)
      console.log('  controle do Modo Jogo no lugar do mascote:', ok(gamepad), '| HH:MM sem segundos:', ok(p && /^\d{2}:\d{2}$/.test(p.text)), p?.text)
      await shotTop('desempenho-relogio-2-modo-jogo')

      console.log('== 4) saiu do Modo Jogo: os segundos voltam')
      await host({ type: 'game', on: false }); await sleep(500)
      p = await clockProbe()
      console.log('  HH:MM:SS de novo:', ok(p && /^\d{2}:\d{2}:\d{2}$/.test(p.text)), p?.text)

      console.log('== 5) notch fechado sem nada em loop')
      await openClosed({ seconds: true })
      const l = await loops()
      console.log('  animações em loop:', ok(l.length === 0), l.join(',') || 'nenhuma')
    },

    // Dock (PREVIEW_SLOT=137): o relógio do dock segue a regra do notch fechado
    async 'desempenho-relogio-dock'() {
      const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6 }
      const dockClock = () => evaluate(`document.querySelector('.notch button[aria-label="Abrir a Agenda"] span')?.textContent.trim() ?? null`)
      const openDock = async (game) => {
        await load({ settings: { ...settings({ seconds: true }), layout: 'dock' }, sessions: IDLE, placement: DOCK_PLACEMENT })
        await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })
        if (game) await host({ type: 'game', on: true })
        await sleep(900)
      }
      console.log('== 1) dock com segundos (fora do Modo Jogo)')
      await openDock(false)
      let t = await dockClock()
      console.log('  HH:MM:SS:', ok(t && /^\d{2}:\d{2}:\d{2}$/.test(t)), t)
      console.log('== 2) Modo Jogo: o dock também perde os segundos')
      await openDock(true)
      t = await dockClock()
      console.log('  HH:MM:', ok(t && /^\d{2}:\d{2}$/.test(t)), t)
      await shot('desempenho-relogio-dock-modo-jogo')
      console.log('== 3) saiu do Modo Jogo: os segundos voltam')
      await host({ type: 'game', on: false }); await sleep(600)
      t = await dockClock()
      console.log('  HH:MM:SS de novo:', ok(t && /^\d{2}:\d{2}:\d{2}$/.test(t)), t)
      console.log('== 4) na bateria os segundos somem; na tomada (mesmo sem carregar) voltam')
      for (const [plugged, want] of [[false, /^\d{2}:\d{2}$/], [true, /^\d{2}:\d{2}:\d{2}$/]]) {
        await host({ type: 'miniPower', pct: 80, plugged, charging: false }); await sleep(600)
        t = await dockClock()
        console.log(`  ${plugged ? 'tomada' : 'bateria'}:`, ok(t && want.test(t)), t)
        await shot(`desempenho-relogio-dock-${plugged ? 'tomada' : 'bateria'}`)
      }
    },

    async 'desempenho-painel'() {
      console.log('== 1) fechado: brilho parado e nada em loop')
      await openClosed({ seconds: false })
      let g = await glowProbe()
      let l = await loops()
      console.log('  brilho sem animação:', ok(g && g.anim === 'none' && g.animations === 0), g?.anim, '| loops:', ok(l.length === 0), l.join(',') || 'nenhum')

      console.log('== 2) aberto: brilho parado (sem notch-breathe), opacidade fixa')
      await mouse('mouseMoved', VW / 2, 12); await sleep(250); await mouse('mouseMoved', VW / 2, 60); await sleep(900)
      const open = await evaluate(`document.querySelector('.notch')?.dataset.open`)
      console.log('  painel aberto:', ok(open === 'true'), open)
      g = await glowProbe()
      const ops = new Set()
      for (let i = 0; i < 5; i++) { ops.add((await glowProbe()).opacity); await sleep(400) }
      console.log('  brilho sem animação:', ok(g && g.anim === 'none' && g.animations === 0), g?.anim, '| opacidade fixa em 2 s:', ok(ops.size === 1), [...ops].join(','), '| na força dos Ajustes (> 0):', ok(g && g.opacity > 0))
      l = await loops()
      console.log('  nenhum loop de brilho ou mascote:', ok(!l.some((n) => /breathe|mascot|float|hop|tilt|scan/.test(n))), l.join(',') || 'nenhum')
      await shot('desempenho-painel-1-aberto')

      console.log('== 3) aberto: o mascote do painel faz o movimento uma vez só')
      const mascots = await evaluate(`[...document.querySelectorAll('.notch [class*="mascot-"]')].map((e) => getComputedStyle(e).animationIterationCount).filter((c) => c !== '1' && c !== '0')`)
      console.log('  nenhum mascote com iteração infinita:', ok(mascots.length === 0), mascots.join(',') || 'nenhum')

      console.log('== 4) brilho desligado nos Ajustes some (borda continua)')
      await openClosed({ seconds: false }, { glow: false })
      await mouse('mouseMoved', VW / 2, 12); await sleep(250); await mouse('mouseMoved', VW / 2, 60); await sleep(900)
      g = await glowProbe()
      console.log('  opacidade 0:', ok(g && g.opacity === 0), g?.opacity)
    },
  }
}
