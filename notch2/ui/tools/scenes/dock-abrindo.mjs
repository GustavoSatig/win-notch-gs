// Cena do preview: retorno ao abrir um app no dock (Dock › Retorno ao abrir um app, retoque A1). PREVIEW_SLOT=121.
// Confere: clicar num fixado sem janela manda dockClick e arma o estado (ícone com 2 pulinhos de 700 ms, ponto apagado); a animação não repete em loop
// (depois dos 2 pulinhos não sobra nenhuma); a janela aparecer troca o ponto apagado pelo ponto de aberto; sem janela o prazo de 12 s desarma;
// fixado com janela não arma; abrir outra instância (botão do meio) arma; movimento reduzido: sem animação, só o ponto apagado.
// O preview não tem host: a cena conta o que a interface manda e empurra as respostas. Nomes inventados.
export default function scenes(ctx) {
  const { evaluate, host, click, call, sleep, dockLoad, dockShot, dockCheck, baseApps, W } = ctx
  const CALC = 'aumid:calc'
  const pos = (label) => evaluate(`(() => { const b = document.querySelector('button[aria-label^="${label}"]'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const sentDock = async () => (await evaluate('window.__sent')).filter((m) => /^dock(Click|Launch)$/.test(m.type)).map((m) => `${m.type}:${m.key}`)
  // estado do slot do Calculator: classe do ícone, ponto apagado, animações em curso (com repetições e duração) e ponto de "aberto"
  const slot = () => evaluate(`(() => {
    const b = document.querySelector('button[aria-label^="Calculator"]'); const img = b.querySelector('img');
    const an = img.getAnimations().map((a) => ({ n: a.animationName, it: a.effect.getComputedTiming().iterations, d: a.effect.getComputedTiming().duration }));
    return { hop: img.classList.contains('dock-launching'), dot: !!b.querySelector('[data-launching-dot]'), an, openDot: !!b.querySelector('span.absolute.rounded-full:not([data-launching-dot])') }
  })()`)
  const check = (nome, ok) => console.log('  ' + nome + ':', ok ? 'ok' : 'ERRADO')
  const withCalcWindow = () => baseApps().map((a) => (a.key === CALC ? { ...a, windows: [W('w9', 'Calculator')] } : a))
  return {
    async dockAbrindo() {
      await dockLoad({ apps: baseApps() })
      let s = await slot()
      check('antes do clique: nada pulando, sem ponto', !s.hop && !s.dot && !s.an.length)
      await dockShot('a1-antes', 120)

      const [x, y] = await pos('Calculator')
      await click(x, y); await sleep(100)
      s = await slot()
      check('clicar mandou dockClick', JSON.stringify(await sentDock()) === JSON.stringify(['dockClick:' + CALC]))
      check('ícone pulando com 1 animação de 2 repetições x 700 ms', s.hop && s.an.length === 1 && s.an[0].n === 'dock-launch-hop' && s.an[0].it === 2 && s.an[0].d === 700)
      check('ponto apagado à vista', s.dot)
      // congela no alto do pulo para o print
      await evaluate(`(() => { const a = document.querySelector('button[aria-label^="Calculator"] img').getAnimations()[0]; a.pause(); a.currentTime = 280 })()`)
      await sleep(60); await dockShot('a2-pulando-no-alto', 120); await dockCheck('dock-abrindo-pulo')
      await evaluate(`document.querySelector('button[aria-label^="Calculator"] img').getAnimations()[0].play()`)
      await sleep(1700)
      s = await slot()
      check('depois dos 2 pulinhos não sobra animação (nada em loop)', s.an.length === 0)
      check('segue com o ponto apagado até a janela abrir', s.dot)
      await dockShot('a3-ponto-apagado', 120); await dockCheck('dock-abrindo-ponto')

      // a janela abriu: o ponto apagado dá lugar ao ponto de aberto
      await host({ type: 'dock', apps: withCalcWindow(), foreground: CALC }); await sleep(300)
      s = await slot()
      check('janela apareceu: sem ícone pulando e sem ponto apagado', !s.hop && !s.dot)
      check('janela apareceu: ponto de aberto (em foco) à vista', s.openDot)
      await dockShot('a4-janela-abriu', 120); await dockCheck('dock-abrindo-abriu')

      // a janela fechou: o app volta ao fixado fechado, sem nada pendente
      await host({ type: 'dock', apps: baseApps(), foreground: null }); await sleep(300)
      s = await slot()
      check('janela fechou: fixado quieto (sem pulo nem ponto apagado)', !s.hop && !s.dot)
    },
    async dockAbrindoPrazo() {
      await dockLoad({ apps: baseApps() })
      const [x, y] = await pos('Calculator')
      await click(x, y); await sleep(2200)
      let s = await slot()
      check('2 s depois: ponto apagado', s.dot)
      await sleep(10500)
      s = await slot()
      check('12,7 s depois, sem janela: o ponto apagado sumiu (prazo)', !s.dot && !s.hop)
      await dockShot('a5-prazo-acabou', 120)
    },
    async dockAbrindoSemJanela() {
      await dockLoad({ apps: baseApps() })
      const [x, y] = await pos('Visual Studio Code')
      await click(x, y); await sleep(200)
      const vs = await evaluate(`(() => { const b = document.querySelector('button[aria-label^="Visual Studio Code"]'); return { hop: !!b.querySelector('.dock-launching'), dot: !!b.querySelector('[data-launching-dot]') } })()`)
      check('fixado com janela: clicar não arma (nem pula, nem ponto apagado)', !vs.hop && !vs.dot)
      // abrir outra instância (botão do meio) num fixado sem janela arma
      const [cx, cy] = await pos('Calculator')
      await ctx.mouse('mouseMoved', cx, cy); await ctx.mouse('mousePressed', cx, cy, 'middle', 1); await ctx.mouse('mouseReleased', cx, cy, 'middle', 1); await sleep(150)
      const s = await slot()
      check('botão do meio num fixado fechado manda dockLaunch e arma', s.hop && s.dot && (await sentDock()).includes('dockLaunch:' + CALC))
      // o app some da lista (desafixado e sem janela): o estado cai junto
      await host({ type: 'dock', apps: baseApps().filter((a) => a.key !== CALC), foreground: null }); await sleep(300)
      await host({ type: 'dock', apps: baseApps(), foreground: null }); await sleep(300)
      check('sumiu da lista e voltou: sem estado velho', !(await slot()).dot)
    },
    async dockAbrindoMovimentoReduzido() {
      await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
      try {
        await dockLoad({ apps: baseApps() })
        const [x, y] = await pos('Calculator')
        await click(x, y); await sleep(150)
        const s = await slot()
        check('movimento reduzido: sem animação nenhuma', s.an.length === 0)
        check('movimento reduzido: o ponto apagado continua avisando', s.dot)
        await dockShot('a6-movimento-reduzido', 120)
      } finally {
        await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
      }
    },
  }
}
