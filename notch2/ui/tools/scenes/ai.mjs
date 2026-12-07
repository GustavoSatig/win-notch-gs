// Cenas da Fase AI: capacidades do host (o que some quando a máquina não tem) e módulos ligados e desligados.
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { VW, evaluate, host, clickText, shot, sleep, load, hoverOpen, clipCheck, SETTINGS, SESSIONS, MEDIA, CONTROLS, SYSTEM } = ctx

  // mensagem capabilities do host: só o que for false esconde; o resto vale "sim"
  const caps = (off = [], platform = 'windows') => ({
    type: 'capabilities', platform, shell: 'wpf-webview2', hostVersion: 'preview',
    caps: Object.fromEntries(off.map((k) => [k, false])),
  })
  const openNote = async () => { await hoverOpen(); await clickText('Note'); await sleep(350) }
  const openSettings = async (page) => {
    await hoverOpen(); await clickText('Ajustes (salvos na hora)'); await sleep(300)
    if (page) { await clickText(page); await sleep(300) }
  }
  const sentConfig = async () => (await evaluate(`window.__sent.filter((m) => m.type === 'notchConfigSave').slice(-1)`))[0]
  const allModules = (over = {}) => ({
    claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, ...over,
  })

  return {
    // Máquina sem Docker: a aba Note não mostra o botão do Docker
    async 'sem-docker'() {
      await load(); await host(caps()); await host({ type: 'dockerInstalled', installed: true })
      await openNote(); await shot('ai1a-note-com-docker')
      await load(); await host(caps(['docker'])); await host({ type: 'dockerInstalled', installed: false })
      await openNote(); await shot('ai1b-note-sem-docker')
      await openSettings('Módulos'); await shot('ai1c-modulos-docker-indisponivel', 330); await clipCheck()
    },

    // Máquina sem o painel do fabricante nem GPU dedicada: só o modo de energia do sistema, sem linhas da GPU
    async 'sem-avell'() {
      await load(); await host(caps()); await openNote(); await shot('ai2a-note-com-avell')
      await load(); await host(caps(['avell', 'gpu', 'bluetooth']))
      await host({ type: 'controls', ...CONTROLS, avell: null, powerMode: 'balanced', bluetooth: { available: false, on: false } })
      await host({ type: 'system', ...SYSTEM, gpu: null, hasGpu: false })
      await openNote(); await shot('ai2b-note-sem-avell')
    },

    // Máquina sem barra de tarefas própria nem dock: a aba Apps sem os botões da barra e Ajustes › Barra avisa
    async 'sem-taskbar'() {
      await load(); await host(caps()); await hoverOpen(); await clickText('Apps'); await sleep(350); await shot('ai3a-apps-com-barra')
      await load(); await host(caps(['taskbar', 'dock', 'appBar'])); await hoverOpen(); await clickText('Apps'); await sleep(350); await shot('ai3b-apps-sem-barra')
      await clickText('Ajustes (salvos na hora)'); await sleep(300); await clickText('Barra'); await sleep(300); await shot('ai3c-ajustes-barra-indisponivel', 330); await clipCheck()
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
      await clickText('Claude desligado'); await sleep(400); await shot('ai5c-clique-leva-aos-modulos', 330)
    },
  }
}
