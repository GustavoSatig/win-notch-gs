// Cenas da Fase AI: capacidades do host (o que some quando a máquina não tem) e módulos ligados e desligados.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { VW, evaluate, host, clickText, shot, sleep, load, hoverOpen, clipCheck, dockLoad, dockShot, SETTINGS, SESSIONS, MEDIA, CONTROLS, SYSTEM, DOCK_SETTINGS } = ctx

  // mensagem capabilities do host: só o que for false esconde; o resto vale "sim"
  const caps = (off = [], platform = 'windows') => ({
    type: 'capabilities', platform, shell: 'wpf-webview2', hostVersion: 'preview',
    caps: Object.fromEntries(off.map((k) => [k, false])),
  })
  const openNote = async () => { await hoverOpen(); await clickText('Controle'); await sleep(350) }
  // Nomes dos botões do cartão Sistema (as duas linhas) e a legenda da energia ("Energia", "Modo Avell" ou "Trocando…")
  const toolLabels = () => evaluate(`[...document.querySelectorAll('[data-part="tools"] button')].map((b) => b.textContent.trim())`)
  const powerLegend = () => evaluate(`document.querySelector('[data-part="power"] > p')?.textContent.trim() ?? null`)
  const openSettings = async (page) => {
    await hoverOpen(); await clickText('Ajustes (salvos na hora)'); await sleep(300)
    if (page) { await clickText(page); await sleep(300) }
  }
  const sentConfig = async () => (await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').slice(-1)`))[0]
  const allModules = (over = {}) => ({
    claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, ...over,
  })

  return {
    // Máquina sem Docker: a aba Controle não mostra o botão "Docker" do cartão Sistema
    async 'sem-docker'() {
      await load(); await host(caps())
      await openNote(); await host({ type: 'dockerInstalled', installed: true }); await sleep(300)   // o hook só ouve depois de montar
      await shot('ai1a-note-com-docker')
      console.log('  com Docker: botão "Docker" nas ferramentas:', (await toolLabels()).includes('Docker') ? 'ok' : 'ERRADO')
      await load(); await host(caps(['docker'])); await host({ type: 'dockerInstalled', installed: false })
      await openNote(); await shot('ai1b-note-sem-docker')
      console.log('  sem Docker: sem o botão "Docker" (e a linha do notch continua só com o que existe):', (await toolLabels()).includes('Docker') ? 'ERRADO' : 'ok', JSON.stringify(await toolLabels()))
      await openSettings('Módulos'); await shot('ai1c-modulos-docker-indisponivel', 330); await clipCheck()
    },

    // Máquina sem o painel do fabricante nem GPU dedicada: só o modo de energia do sistema, sem linhas da GPU
    async 'sem-avell'() {
      await load(); await host(caps()); await openNote(); await shot('ai2a-note-com-avell')
      console.log('  com Avell: "Modo Avell" no topo do cartão Sistema e botão "Avell":', (await powerLegend()) === 'Modo Avell' && (await toolLabels()).includes('Avell') ? 'ok' : 'ERRADO')
      await load(); await host(caps(['avell', 'gpu', 'bluetooth']))
      await host({ type: 'controls', ...CONTROLS, avell: null, powerMode: 'balanced', bluetooth: { available: false, on: false } })
      await host({ type: 'system', ...SYSTEM, gpu: null, hasGpu: false })
      await openNote(); await shot('ai2b-note-sem-avell')
      console.log('  sem Avell nem GPU: "Energia" no lugar do Modo Avell, sem o botão "Avell", sem GPU/VRAM:', (await powerLegend()) === 'Energia' && !(await toolLabels()).includes('Avell') && !(await evaluate(`/GPU|VRAM/.test(document.querySelector('[data-part="stats"]')?.textContent ?? '')`)) ? 'ok' : 'ERRADO')
    },

    // Máquina sem barra de tarefas própria nem dock: a aba Apps sem os botões da barra e Ajustes › Modo só com os quadros Notch
    async 'sem-taskbar'() {
      await load(); await host(caps()); await hoverOpen(); await clickText('Apps'); await sleep(350); await shot('ai3a-apps-com-barra')
      await load(); await host(caps(['taskbar', 'dock', 'appBar'])); await hoverOpen(); await clickText('Apps'); await sleep(350); await shot('ai3b-apps-sem-barra')
      await clickText('Ajustes (salvos na hora)'); await sleep(300); await clickText('Aparência'); await sleep(300); await shot('ai3c-ajustes-modo-sem-dock', 330); await clipCheck()
      // sem a capacidade dock a página Dock some da coluna (e o atalho em Modo também)
      const navDock = await evaluate(`[...document.querySelectorAll('[class*="grid-cols-[120px"] > nav > button')].map((b) => b.textContent.trim())`)
      const shortcut = await evaluate(`!!document.body.innerText.match(/Opções do dock|Apps, ícones e selo do dock/)`)
      console.log('  sem dock: coluna', navDock.join(' | '), '| sem a página Dock:', navDock.includes('Dock') ? 'ERRADO' : 'ok', '| sem o atalho:', shortcut ? 'ERRADO' : 'ok')
    },

    // Ajustes › Módulos: a página inteira, um módulo desligado e o salvamento
    async modulos() {
      await load(); await host(caps()); await openSettings('Módulos')
      await shot('ai4a-modulos', 330); await clipCheck()
      await clickText('Mídia'); await sleep(350)
      await shot('ai4b-modulos-midia-desligada', 330)
      console.log('  modules salvos:', JSON.stringify((await sentConfig())?.modules))
      await load({ settings: { ...SETTINGS, modules: allModules({ claudeDesktop: false, docker: false, usage: false }) } })
      await host(caps(['docker', 'claudeDesktop'])); await openSettings('Módulos'); await shot('ai4c-modulos-indisponiveis', 330); await clipCheck()
    },

    // Módulo Claude desligado: o card Agora avisa, sem sessões e sem permissões; as abas e os chips seguem os módulos
    async 'sem-claude'() {
      const off = allModules({ claude: false, agents: false, usage: false, queue: false })
      await load({ settings: { ...SETTINGS, modules: off }, sessions: [], queue: [] })
      await host(caps()); await host({ type: 'claude', sessions: [], requests: [], limit: null }); await host({ type: 'agents', sessions: [] }); await host({ type: 'usage', sources: [] })
      await sleep(400); await shot('ai5a-fechado-sem-claude', 80)
      await hoverOpen(); await shot('ai5b-agora-sem-claude'); await clipCheck()
      await clickText('Módulo Claude Code'); await sleep(400); await shot('ai5c-clique-leva-aos-modulos', 330)
    },

    // Sem a captura da tecla Win (ex.: outro sistema): a página Teclado some da coluna dos Ajustes e da busca
    async 'sem-winkey'() {
      await load(); await host(caps()); await openSettings('Teclado'); await shot('ai6a-teclado-com-winkey', 330); await clipCheck()
      await load(); await host(caps(['winKey'])); await openSettings(); await shot('ai6b-ajustes-sem-teclado', 330); await clipCheck()
      const pages = await evaluate(`[...document.querySelectorAll('nav button')].map((b) => b.textContent.trim()).filter((t) => t === 'Teclado')`)
      console.log('  páginas "Teclado" na coluna (esperado 0):', pages.length)
    },

    // Sem a bandeja do Windows: a aba Apps perde o "Segundo plano" e o dock perde o "^"
    async 'sem-tray'() {
      await load(); await host(caps()); await hoverOpen(); await clickText('Apps'); await sleep(350); await shot('ai7a-apps-com-tray')
      await load(); await host(caps(['tray'])); await hoverOpen(); await clickText('Apps'); await sleep(350); await shot('ai7b-apps-sem-tray'); await clipCheck()
      await dockLoad(); await host(caps()); await sleep(300); await dockShot('ai7c-dock-com-tray')
      await dockLoad(); await host(caps(['tray'])); await sleep(300); await dockShot('ai7d-dock-sem-tray')
      const chevrons = await evaluate(`[...document.querySelectorAll('button')].filter((b) => b.title === 'Bandeja').length`)
      console.log('  botões "^" do dock sem a capacidade (esperado 0):', chevrons)
    },

    // Módulo Mídia desligado: o card de mídia avisa e o chip da música some do notch fechado
    async 'sem-midia'() {
      await load({ settings: { ...SETTINGS, modules: allModules({ media: false }) } })
      await host(caps()); await host({ type: 'media', sessions: [] }); await sleep(400)
      await shot('ai8a-fechado-sem-midia', 80)
      await hoverOpen(); await shot('ai8b-agora-sem-midia'); await clipCheck()
      await clickText('Módulo Mídia'); await sleep(400); await shot('ai8c-clique-leva-aos-modulos', 330)
    },

    // Módulo Apps desligado (D4): a aba Apps some, o dock não tem botão de Iniciar e a página Teclado avisa
    async 'apps-desligado'() {
      const settings = { ...SETTINGS, modules: allModules({ apps: false }) }
      await load({ settings }); await host(caps()); await hoverOpen(); await shot('ai9a-abas-sem-apps')
      const tabs = await evaluate(`[...document.querySelectorAll('nav button')].map((b) => b.textContent.trim())`)
      console.log('  abas:', tabs.join(' | '), '(esperado sem Apps)')
      await openSettings('Teclado'); await shot('ai9b-teclado-apps-desligado', 330); await clipCheck()
      await dockLoad({ settings: { ...DOCK_SETTINGS, modules: allModules({ apps: false }) } }); await host(caps()); await sleep(300)
      await dockShot('ai9c-dock-sem-apps')
      const startButtons = () => evaluate(`document.querySelectorAll('button[aria-label="Iniciar do Windows"], button[aria-label="Apps: buscar e fixados"]').length`)
      console.log('  botão ⊞ no dock com Apps desligado (esperado 0, o dock não tem mais o botão):', await startButtons())
      await dockLoad(); await host(caps()); await sleep(300); await dockShot('ai9d-dock-com-apps')
      console.log('  botão ⊞ no dock com Apps ligado (esperado 0):', await startButtons())
      // A Win (shellOpen apps) abre a aba Apps pelo teclado, sem mandar atalho do Windows
      await evaluate('window.__sent.length = 0'); await host({ type: 'shellOpen', part: 'apps' }); await sleep(500)
      console.log('  Win com Apps ligado enviou taskbarKey:', JSON.stringify(await evaluate(`window.__sent.filter((m) => m.type === 'taskbarKey')`)), '(esperado vazio) | shellAck:', JSON.stringify(await evaluate(`window.__sent.filter((m) => m.type === 'shellAck')`)))
    },
  }
}
