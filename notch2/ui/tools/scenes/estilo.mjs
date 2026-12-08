// Cenas do Estilo (fundo, borda e brilho): cada tema na faixa, com o Claude trabalhando, na ilha, no painel, no aviso de permissão,
// no Dock · Completo e no cartão em cima do dock; variante sólida (sem transparência), fundo claro posto à mão,
// brilho cabendo na área clicável e nada animando em loop com o notch parado.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { VH, evaluate, host, mouse, shot, shotBottom, sleep, iso, load, hoverOpen, dockLoad, SETTINGS, SESSIONS, DOCK_SETTINGS } = ctx

  // Temas como a interface os conhece (lib/style.ts › STYLE_PRESETS), no formato da mensagem notchConfig
  const side = (color, top, moodTint, border, glow) => ({ background: { color, top, moodTint }, border, glow })
  const B = (on, color, width = 1) => ({ on, color, width })
  const G = (on, color, strength) => ({ on, color, strength })
  const THEMES = {
    padrao: side('#191923', '#060609', true, B(true, 'mood'), G(true, 'mood', 'medium')),
    grafite: side('#1F2023', '#0A0A0B', false, B(true, 'neutral'), G(true, 'mood', 'soft')),
    meianoite: side('#141B2E', '#05070D', true, B(true, 'mood'), G(true, 'mood', 'medium')),
    ameixa: side('#22152A', '#0A060D', true, B(true, 'mood'), G(true, 'mood', 'medium')),
    floresta: side('#132219', '#050A07', true, B(true, 'mood'), G(true, 'mood', 'medium')),
    minimal: side('#0B0B0D', null, false, B(false, 'neutral'), G(false, 'mood', 'medium')),
    neon: side('#050507', null, false, B(true, 'mood', 2), G(true, 'mood', 'strong')),
  }
  const style = (s, dock = null) => ({ dockSameAsNotch: !dock, notch: s, dock: dock || s })
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const ISLAND = { dx: 0, floating: true, up: false, dragging: false, moved: true, layout: 'notch' }
  const PERMISSION = { id: 'r1', sessao: 's1', projeto: 'note-setup', ferramenta: 'Bash', titulo: 'Rodar comando', alvo: 'npm run build && npm run lint', tipo: 'bash', criado: iso(1000) }
  const IDLE = [SESSIONS[1]]
  // Extensão do brilho de cada força (igual a GLOW_TABLE): caixa, cartão; a base do dock é por dentro
  const EXTENT = { soft: { box: [4, 14, 24], card: [14, 8, 2] }, medium: { box: [8, 20, 32], card: [20, 14, 8] }, strong: { box: [20, 22, 30], card: [24, 16, 8] } }

  const caps = (extra = {}) => host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: extra })
  const notchLoad = (s, o = {}) => load({ settings: { ...SETTINGS, style: s }, placement: NOTCH_PLACEMENT, ...o })
  const dockOpen = (s, o = {}) => dockLoad({ settings: { ...DOCK_SETTINGS, style: s }, ...o })

  // A peça desenhada (.notch) e o brilho dela cabem na última área clicável mandada ao host?
  async function boundsCheck(label, strength, kind = 'box') {
    await sleep(650)
    const r = await evaluate(`(() => {
      const b = window.__sent.filter((m) => m.type === 'bounds').slice(-1)[0];
      const pieces = [...document.querySelectorAll('.notch')].map((n) => { const r = n.getBoundingClientRect(); return { part: n.dataset.part || 'box', glow: n.dataset.glow, hidden: n.dataset.hidden, x: r.left, y: r.top, w: r.width, h: r.height } });
      return { b, pieces };
    })()`)
    const rects = r.b?.rects ?? (r.b ? [{ x: r.b.x, y: r.b.y, w: r.b.w, h: r.b.h }] : [])
    const out = []
    for (const p of r.pieces) {
      if (p.hidden === 'true') continue
      const k = p.part === 'base' ? null : p.part === 'card' ? 'card' : kind
      const [top, sideX, bottom] = k && p.glow === 'true' ? EXTENT[strength][k] : [0, 0, 0]
      const need = { x0: p.x - sideX, y0: p.y - top, x1: p.x + p.w + sideX, y1: p.y + p.h + bottom }
      // cortado pela janela (borda da tela) não conta: o brilho só não pode ser cortado pela região
      // tolerância de 2 px embaixo: a ponta do desfoque do Médio (32 numa margem de 30, igual a antes do Estilo)
      const fit = rects.some((q) => need.x0 >= q.x - 0.5 && (need.y0 >= q.y - 0.5 || q.y <= 0) && need.x1 <= q.x + q.w + 0.5 && (need.y1 <= q.y + q.h + 2.5 || q.y + q.h >= VH))
      if (!fit) out.push(`${p.part} ${Math.round(p.w)}x${Math.round(p.h)} brilho ${top}/${sideX}/${bottom} fora de ${JSON.stringify(rects)}`)
    }
    console.log(`  bounds ${label}:`, out.length ? 'PROBLEMA ' + out.join('; ') : 'ok')
  }

  // Animações em loop nas camadas do notch e quadros de requestAnimationFrame em 5 s (parado tem que dar 0)
  async function idleCheck(label) {
    await sleep(1000)
    await evaluate(`window.__raf = 0; if (!window.__rafWrapped) { const r = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => { window.__raf++; return r(cb) }; window.__rafWrapped = true }`)
    await sleep(5000)
    const r = await evaluate(`(() => {
      const inf = document.getAnimations().filter((a) => a.effect?.getComputedTiming?.().iterations === Infinity);
      const layers = inf.filter((a) => (a.effect?.target?.className?.baseVal ?? a.effect?.target?.className ?? '').toString().startsWith('notch-'));
      return { infinite: inf.length, layers: layers.length, mascot: inf.length - layers.length, raf: window.__raf };
    })()`)
    console.log(`  animações ${label}: camadas em loop ${r.layers}, mascote em loop ${r.mascot}, rAF em 5 s ${r.raf}`, r.layers === 0 && r.raf === 0 ? 'ok' : 'PROBLEMA')
  }

  const themeScenes = {}
  for (const [id, s] of Object.entries(THEMES)) {
    themeScenes['estilo-' + id] = async () => {
      const st = style(s)
      console.log('tema', id)
      await notchLoad(st, { sessions: IDLE }); await shot(`e-${id}-1-faixa`, 80); await boundsCheck('faixa', s.glow.strength)
      await notchLoad(st); await shot(`e-${id}-2-faixa-trabalhando`, 80)
      await notchLoad(st, { placement: ISLAND }); await sleep(400); await shot(`e-${id}-3-ilha`, 130); await boundsCheck('ilha', s.glow.strength)
      await notchLoad(st); await hoverOpen(); await shot(`e-${id}-4-painel`, 420)
      const breathing = await evaluate(`document.getAnimations().filter((a) => a.effect?.target?.classList?.contains('notch-glow') && a.effect.getComputedTiming().iterations === Infinity).length`)
      console.log(`  painel aberto: brilho respirando ${breathing}`, breathing === (s.glow.on ? 1 : 0) ? 'ok' : 'PROBLEMA')
      await notchLoad(st, { requests: [PERMISSION] }); await shot(`e-${id}-5-permissao`, 150); await boundsCheck('permissão', s.glow.strength)
      await dockOpen(st, { sessions: IDLE }); await shotBottom(`e-${id}-6-dock`, 120); await boundsCheck('dock', s.glow.strength)
      await dockOpen(st, { requests: [PERMISSION] }); await sleep(400); await shotBottom(`e-${id}-7-dock-cartao`, 260); await boundsCheck('cartão', s.glow.strength)
    }
  }

  return {
    ...themeScenes,
    // Sem compositor (Linux): sem brilho nem curvas, borda por dentro
    async 'estilo-solido'() {
      const st = style(THEMES.padrao)
      await notchLoad(st, { sessions: IDLE }); await caps({ transparency: false }); await sleep(400); await shot('e-solido-1-faixa', 80)
      const r = await evaluate(`(() => { const n = document.querySelector('.notch'); return { solid: n.dataset.solid, glow: getComputedStyle(n.querySelector('.notch-glow')).display, shoulder: getComputedStyle(n.querySelector('.notch-shoulder')).display } })()`)
      console.log('  sólido:', JSON.stringify(r), r.solid === 'true' && r.glow === 'none' && r.shoulder === 'none' ? 'ok' : 'PROBLEMA')
      await hoverOpen(); await shot('e-solido-2-painel', 420)
      await dockOpen(st, { sessions: IDLE }); await caps({ transparency: false }); await sleep(400); await shotBottom('e-solido-3-dock', 120)
    },
    // Fundo claro posto à mão no config: a interface escurece (OKLab L <= 0,40)
    async 'estilo-claro'() {
      const st = style(side('#FFFFFF', '#FFFFFF', false, B(true, 'mood'), G(true, 'mood', 'medium')))
      await notchLoad(st, { sessions: IDLE }); await shot('e-claro-1-faixa', 80)
      await hoverOpen(); await shot('e-claro-2-painel', 420)
      console.log('  --bg:', await evaluate(`getComputedStyle(document.querySelector('.notch')).getPropertyValue('--bg')`))
    },
    // Dock com estilo próprio (sem "mesmo estilo"): faixa no Padrão e dock no Neon
    async 'estilo-dock-proprio'() {
      const st = style(THEMES.padrao, THEMES.neon)
      await dockOpen(st, { sessions: IDLE }); await shotBottom('e-proprio-1-dock-neon', 120)
      const v = await evaluate(`getComputedStyle(document.querySelector('[data-part="base"]')).getPropertyValue('--bg')`)
      console.log('  base do dock --bg:', v, v.trim() === '#050507' ? 'ok' : 'PROBLEMA')
      await notchLoad(st, { sessions: IDLE }); await shot('e-proprio-2-faixa-padrao', 80)
    },
    // Nada em loop nas camadas com o notch parado (faixa, dock e Neko), nos temas com brilho
    async 'estilo-animacoes'() {
      for (const id of ['padrao', 'neon', 'minimal']) {
        const st = style(THEMES[id])
        await notchLoad(st, { sessions: IDLE }); await mouse('mouseMoved', 5, VH - 5); await idleCheck(`${id} faixa`)
        await dockOpen(st, { sessions: IDLE }); await mouse('mouseMoved', 5, 5); await idleCheck(`${id} dock`)
        await notchLoad({ ...st }, { sessions: IDLE }); await host({ type: 'notchConfig', ...SETTINGS, style: st, variant: { notch: 'neko', dock: 'full' } }); await sleep(900); await idleCheck(`${id} Neko pendurado`)
      }
    },
  }
}
