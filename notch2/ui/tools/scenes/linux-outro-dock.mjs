// Cena do aviso de outro dock (Linux › Outros desktops, parte 4): Ajustes › Aparência › Modo com a mensagem `linuxDesktop` do host.
// Sem Plank, com Plank (Dock e "Os dois"), limite de reserva, Modo Notch e Windows (nada aparece). Confere o texto, a falta de botão novo e o corte.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { evaluate, host, clickText, openAjustes, shot, sleep, load, clipCheck, SETTINGS, SESSIONS } = ctx

  const PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }
  const PLANK = 'O Plank também está aberto. Feche-o e tire-o dos aplicativos de início para não ficarem dois docks.'
  const NO_RESERVE = 'Este gerenciador de janelas não deixa reservar espaço.'
  const settings = (layout) => ({ ...SETTINGS, layout, variant: { notch: 'strip', dock: 'full' }, hideTaskbar: { notch: false, dock: false }, dock: { openApps: true, reserve: true, reserveNeko: false, status: true, date: true } })
  const linuxCaps = (appBar) => ({
    type: 'capabilities', platform: 'linux', shell: 'electron', hostVersion: 'preview',
    caps: { avell: false, fps: false, claudeDesktop: false, taskbar: false, appBar, dockTop: false, dockThumbs: false, dockBadges: false, startup: false, background: false, winKey: false, micKey: false, tray: false, docker: false, perMonitorDpi: false, dock: true, dockWindow: true },
  })
  const desktop = (otherDock, limits = []) => ({ type: 'linuxDesktop', name: 'Xfwm4', otherDock, limits })

  // Abre Ajustes › Aparência › Modo. A mensagem do host chega antes de abrir, como no `ready`
  const openMode = async (layout, message, linux = true) => {
    await load({ settings: settings(layout), sessions: [SESSIONS[1]], placement: PLACEMENT })
    if (linux) await host(linuxCaps(!message.limits.includes('reserve')))
    await host(message)
    await sleep(300)
    await openAjustes(); await sleep(500)
    await clickText('Aparência'); await sleep(300)
    await clickText('Modo', '[data-settings-tab]'); await sleep(300)
  }
  const check = async (what, want) => {
    const got = await evaluate(`[...document.querySelectorAll('[data-desktop-note]')].map((e) => e.textContent.trim())`)
    const buttons = await evaluate(`document.querySelectorAll('[data-desktop-note] button, [data-desktop-note] a').length`)
    console.log(`  ${what}:`, JSON.stringify(got), JSON.stringify(got) === JSON.stringify(want) && buttons === 0 ? 'ok' : 'ERRADO')
  }

  return {
    async 'linux-outro-dock'() {
      await openMode('dock', desktop(null))
      await check('sem Plank', []); await shot('lod1-sem-plank', 330); await clipCheck()
      // o Plank abre e fecha com a página aberta
      await host(desktop('plank')); await sleep(250)
      await check('Plank abriu', [PLANK]); await shot('lod2-plank', 330); await clipCheck()
      await host(desktop(null)); await sleep(250)
      await check('Plank fechou', [])

      await openMode('both', desktop('plank'))
      await check('Os dois com Plank', [PLANK]); await shot('lod3-os-dois', 330); await clipCheck()

      await openMode('dock', desktop('plank', ['reserve']))
      await check('Plank e limite', [PLANK, NO_RESERVE]); await shot('lod4-limite', 330); await clipCheck()

      await openMode('notch', desktop('plank', ['reserve']))
      await check('Modo Notch', []); await shot('lod5-notch', 330)

      await openMode('dock', desktop('plank', ['reserve']), false)
      await check('Windows', []); await shot('lod6-windows', 330)
    },
  }
}
