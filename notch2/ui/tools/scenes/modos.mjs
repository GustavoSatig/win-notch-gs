// Cenas dos Modos (onda 1): Notch · Faixa, Notch · Neko, Dock · Completo, Dock · Neko e o menu "Virar dock/notch".
// Conferem também o que a interface manda ao host (notchConfigSave com layout, variant e hideTaskbar por modo; sem dragStart no dock).
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { VW, VH, evaluate, host, mouse, click, clickText, shot, sleep, load, clipCheck, dockLoad, dockShot, dockCheck, SETTINGS, SESSIONS, DOCK_SETTINGS, DOCK_PLACEMENT } = ctx

  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const IDLE = [SESSIONS[1]] // Claude parado (sem atividade): o Neko pode ficar sozinho
  const notchState = () =>
    evaluate(`(() => { const n = document.querySelector('.notch'); const r = n.getBoundingClientRect(); return { hidden: n.dataset.hidden, open: n.dataset.open, w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottomGap: Math.round(innerHeight - r.bottom) } })()`)
  const lastSave = async () => {
    const m = (await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').slice(-1)`))[0]
    return m ? { layout: m.layout, variant: m.variant, hideTaskbar: m.hideTaskbar, dock: m.dock, display: m.display } : null
  }
  const sentTypes = async (re) => (await evaluate('window.__sent')).map((m) => m.type).filter((t) => re.test(t))
  // O host respondeu à troca: manda o lugar novo e os ajustes salvos
  const hostApplies = async (save) => {
    const dock = save.layout === 'dock'
    await host({ type: 'placement', ...(dock ? DOCK_PLACEMENT : NOTCH_PLACEMENT) })
    await host({ type: 'notchConfig', ...save })
    await sleep(700)
  }
  const dockCenter = () => [VW / 2, VH - 6 - 20] // meio do dock (6 px da base, 40 de altura)

  return {
    // Notch · Faixa: a faixa no topo (como o Fixo de hoje)
    async 'modos-notch-faixa'() {
      await load({ settings: { ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' } }, sessions: IDLE, placement: NOTCH_PLACEMENT })
      await sleep(600); await shot('m1-notch-faixa', 80)
      console.log('  estado:', JSON.stringify(await notchState()))
    },
    // Notch · Neko: só o Neko pendurado (como o Dinâmico de hoje); com o Claude trabalhando, volta a faixa
    async 'modos-notch-neko'() {
      await load({ settings: { ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' } }, sessions: IDLE, placement: NOTCH_PLACEMENT })
      await sleep(900); await shot('m2-notch-neko', 60)
      console.log('  repouso:', JSON.stringify(await notchState()))
      await host({ type: 'claude', sessions: [SESSIONS[0]], requests: [], limit: null }); await sleep(700)
      await shot('m2b-notch-neko-trabalhando', 60)
      console.log('  Claude trabalhando:', JSON.stringify(await notchState()))
    },
    // Dock · Completo: o dock inteiro na base (como a barra de hoje)
    async 'modos-dock-completo'() {
      await dockLoad({ settings: { ...DOCK_SETTINGS, variant: { notch: 'strip', dock: 'full' } }, sessions: IDLE })
      await dockShot('m3-dock-completo'); await dockCheck('dock-completo')
      console.log('  estado:', JSON.stringify(await notchState()))
    },
    // Dock · Neko: só o Neko sentado; o mouse parado nele mostra o dock
    async 'modos-dock-neko'() {
      await dockLoad({ settings: { ...DOCK_SETTINGS, variant: { notch: 'strip', dock: 'neko' } }, sessions: IDLE })
      await sleep(600); await dockShot('m4-dock-neko', 80)
      console.log('  repouso:', JSON.stringify(await notchState()))
      await mouse('mouseMoved', VW / 2, VH - 18); await sleep(250); await mouse('mouseMoved', VW / 2 + 2, VH - 18); await sleep(700)
      await dockShot('m4b-dock-neko-mouse'); console.log('  mouse no Neko:', JSON.stringify(await notchState()))
    },
    // Menu rápido: "Virar dock" no Notch, "Virar notch" no Dock; a troca vai por notchConfigSave (layout) e o host aplica
    async 'modos-menu-virar'() {
      await load({ settings: { ...SETTINGS, layout: 'notch', hideTaskbar: { notch: false, dock: true } }, sessions: IDLE, placement: NOTCH_PLACEMENT })
      await click(VW / 2, 15, 'right'); await sleep(600); await shot('m5-menu-notch', 80); await clipCheck()
      await clickText('Virar dock'); await sleep(300)
      const toDock = await lastSave()
      console.log('  salvou (Virar dock):', JSON.stringify(toDock))
      console.log('  ainda no topo até o host mover? docked =', JSON.stringify(await notchState()))
      await hostApplies(toDock)
      await host({ type: 'dock', apps: [], foreground: null }); await sleep(400)
      await dockShot('m5b-virou-dock'); console.log('  depois do host:', JSON.stringify(await notchState()))
      // No dock não arrasta: apertar e mover não manda dragStart
      const [cx, cy] = dockCenter()
      await mouse('mouseMoved', cx - 200, cy); await mouse('mousePressed', cx - 200, cy, 'left', 1); await mouse('mouseMoved', cx - 120, cy - 40, 'left'); await mouse('mouseReleased', cx - 120, cy - 40, 'left', 1); await sleep(300)
      console.log('  dragStart no dock:', (await sentTypes(/^dragStart$/)).length)
      await click(cx, cy, 'right'); await sleep(600); await dockShot('m5c-menu-dock', 160)
      await clickText('Virar notch'); await sleep(300)
      const toNotch = await lastSave()
      console.log('  salvou (Virar notch):', JSON.stringify(toNotch))
      await hostApplies(toNotch); await shot('m5d-virou-notch', 80); console.log('  depois do host:', JSON.stringify(await notchState()))
    },
    // Ajustes › Barra no Dock: "Esconder a barra" mexe só na escolha do Dock; Geral › Exibição grava a variante do modo atual
    async 'modos-ajustes-dock'() {
      await dockLoad({ settings: { ...DOCK_SETTINGS, hideTaskbar: { notch: false, dock: true } }, sessions: IDLE })
      const [cx, cy] = dockCenter()
      await click(cx, cy, 'right'); await sleep(500); await clickText('Ajustes'); await sleep(600)
      await clickText('Barra'); await sleep(300); await shot('m6-ajustes-barra-dock', VH); await clipCheck()
      await clickText('Esconder a barra'); await sleep(300)
      console.log('  Esconder a barra (no Dock):', JSON.stringify((await lastSave())?.hideTaskbar))
      await clickText('Geral'); await sleep(300); await clickText('Dinâmico'); await sleep(300)
      console.log('  Exibição Dinâmico (no Dock):', JSON.stringify((await lastSave())?.variant))
      await shot('m6b-ajustes-geral-dock', VH); await clipCheck()
    },
  }
}
