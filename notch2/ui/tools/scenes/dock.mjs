// Cenas do preview: dock. Cada cena monta o estado da interface com o host falso e tira os prints.
// Recebe os ajudantes de tools/preview.mjs (host, load, shot, clickText...) e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { fs, path, VW, VH, call, evaluate, host, mouse, click, clickText, shot, shotBottom, sleep, iso, load, hoverOpen, clipCheck, dockCheck, dockLoad, dockShot,
    SETTINGS, SESSIONS, MEDIA, CONTROLS, SYSTEM, GAMECFG, QUEUE, DOCK_SETTINGS, DOCK_PLACEMENT, pngIcon, W, dApp, baseApps, manyApps } = ctx
  return {
  async dockVazio() {
    await load({ settings: DOCK_SETTINGS, placement: DOCK_PLACEMENT })
    await sleep(600); await shot('d1-dock-vazio', 440)
    console.log('  notch:', JSON.stringify(await evaluate(`(() => { const r = document.querySelector('[data-part="base"]').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height, w: r.width, vh: innerHeight } })()`)))
    console.log('  bounds:', JSON.stringify(await evaluate(`window.__sent.filter((m) => m.type === 'bounds').slice(-1)`)))
    await load({ settings: SETTINGS, placement: { dx: 0, floating: true, up: true, dragging: false, moved: true, layout: 'notch' } })
    await sleep(600); await shot('d2-barra-sem-dock', 440)
    console.log('  notch sem dock:', JSON.stringify(await evaluate(`(() => { const r = document.querySelector('[data-part="base"]').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height, vh: innerHeight } })()`)))
    console.log('  bounds sem dock:', JSON.stringify(await evaluate(`window.__sent.filter((m) => m.type === 'bounds').slice(-1)`)))
  },
  async dockFixados() { await dockLoad(); await dockShot('f1-dock-fixados'); await dockCheck('dock-fixados') },
  async dockAbertosMuitos() { await dockLoad({ apps: manyApps(26), fg: 'exe:c:\\app5.exe' }); await dockShot('f2-dock-abertos-muitos'); await dockCheck('dock-abertos-muitos') },
  async dockFoco() { await dockLoad({ fg: 'aumid:vscode' }); await dockShot('f3-dock-foco'); await dockCheck('dock-foco') },
  async dockPiscando() {
    const apps = baseApps(); apps[3] = { ...apps[3], windows: [{ id: 'w9', title: 'Explorer', minimized: false, flashing: true }] }
    await dockLoad({ apps }); await dockShot('f4-dock-piscando'); await dockCheck('dock-piscando')
  },
  async dockMenuApp() {
    await dockLoad({ apps: baseApps() })
    const pos = await evaluate(`(() => { const b = document.querySelector('button[aria-label^="Visual Studio Code"]'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    await click(pos[0], pos[1], 'right'); await sleep(600)
    await dockShot('f5-dock-menu-app', 300); await dockCheck('dock-menu-app')
    await clickText('', 'button[title="Fechar esta janela"]'); await sleep(300); await dockShot('f5b-dock-menu-confirmar', 300)
    console.log('  enviado:', JSON.stringify((await evaluate('window.__sent')).filter((m) => /dock/i.test(m.type))))
  },
  async dockMenuAppSem() {
    await dockLoad({ apps: baseApps() })
    const pos = await evaluate(`(() => { const b = document.querySelector('button[title^="Calculator"]'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    await click(pos[0], pos[1], 'right'); await sleep(600); await dockShot('f5c-dock-menu-sem-janela', 300); await dockCheck('dock-menu-sem-janela')
  },
  async dockCliques() {
    await dockLoad({ apps: baseApps() })
    const pos = await evaluate(`(() => { const b = document.querySelector('button[aria-label^="Visual Studio Code"]'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    await click(pos[0], pos[1]); await sleep(200)
    await click(pos[0], pos[1], 'middle'); await sleep(200)
    console.log('  enviado:', JSON.stringify((await evaluate('window.__sent')).filter((m) => /dock/i.test(m.type))))
    await mouse('mouseMoved', pos[0], pos[1]); await sleep(900)
    console.log('  hover no ícone abriu o painel?', await evaluate(`!!document.querySelector('[data-part="card"][data-open="true"]')`))
    const neko = await evaluate(`(() => { const b = document.querySelector('button[aria-label="Abrir o painel"]'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    // depois de clicar num app o Neko só reabre o painel por hover quando o mouse sai do dock e volta
    await mouse('mouseMoved', 5, 5); await sleep(300)
    await mouse('mouseMoved', neko[0], neko[1]); await sleep(150)
    console.log('  Neko 150 ms:', await evaluate(`!!document.querySelector('[data-part="card"][data-open="true"]')`))
    await sleep(500)
    console.log('  Neko 650 ms:', await evaluate(`!!document.querySelector('[data-part="card"][data-open="true"]')`))
    await dockShot('f6-dock-painel-aberto', 440)
  },
  async dockClicarVao() {
    await dockLoad({ settings: { ...DOCK_SETTINGS, openPanel: 'click' }, apps: baseApps() })
    const neko = await evaluate(`(() => { const b = document.querySelector('button[aria-label="Abrir o painel"]'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    await mouse('mouseMoved', neko[0], neko[1]); await sleep(700)
    console.log('  [abrir por clique] passar no Neko abriu?', await evaluate(`!!document.querySelector('[data-part="card"][data-open="true"]')`))
    await click(neko[0], neko[1]); await sleep(700)
    console.log('  clicar no Neko abriu?', await evaluate(`!!document.querySelector('[data-part="card"][data-open="true"]')`))
  },
  async dockAviso() {
    await dockLoad({ apps: baseApps() }); await host({ type: 'queue', items: [] })
    await host({ type: 'claude', sessions: [{ ...SESSIONS[0], estado: 'pronto', resumo: 'Revisei o layout de todas as telas e corrigi os cortes', fim: iso(0), atualizado: iso(0) }, SESSIONS[1]], requests: [], limit: null })
    await sleep(700); await dockShot('f7-dock-aviso-terminou'); await dockCheck('dock-aviso')
    await host({ type: 'battery', devices: [{ id: 'dev:mouse', name: 'Mouse sem fio', kind: 'mouse', level: 9, charging: false }] })
    await host({ type: 'claude', sessions: [SESSIONS[1]], requests: [], limit: null })
    await sleep(600); await dockShot('f7b-dock-aviso-bateria'); await dockCheck('dock-aviso-bateria')
  },
  async dockPermissao() {
    await dockLoad({ apps: baseApps(), requests: [{ id: 'r1', sessao: 's1', projeto: 'note-setup', ferramenta: 'Bash', titulo: 'Rodar comando', alvo: 'npm run build && npm run lint', tipo: 'bash', criado: iso(1000) }] })
    await sleep(500); await dockShot('f8-dock-permissao', 200); await dockCheck('dock-permissao')
  },
  async dockDinamico() {
    await dockLoad({ settings: { ...DOCK_SETTINGS, display: 'dynamic' }, apps: baseApps(), sessions: [SESSIONS[1]] })
    await sleep(900); await dockShot('f9-dock-dinamico-neko', 120)
    console.log('  bounds:', JSON.stringify(await evaluate(`window.__sent.filter((m) => m.type === 'bounds').slice(-1)`)), JSON.stringify(await evaluate(`(() => { const r = document.querySelector('[data-part="base"]').getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height, bottom: r.bottom, vh: innerHeight } })()`)))
    // Claude trabalhando: continua só o Neko, na cor do humor
    await host({ type: 'claude', sessions: SESSIONS, requests: [], limit: null }); await sleep(900); await dockShot('f9b-dock-dinamico-trabalhando', 120)
    console.log('  trabalhando, notch w:', await evaluate(`Math.round(document.querySelector('[data-part="base"]').getBoundingClientRect().width)`))
    // mouse parado em cima: 320 ms mostra o dock (não o painel)
    const nb = await evaluate(`(() => { const r = document.querySelector('[data-part="base"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    await mouse('mouseMoved', nb[0], nb[1]); await sleep(150); console.log('  150 ms: w', await evaluate(`Math.round(document.querySelector('[data-part="base"]').getBoundingClientRect().width)`))
    await sleep(500); await dockShot('f9c-dock-dinamico-hover', 120)
    console.log('  dock à mostra? w', await evaluate(`Math.round(document.querySelector('[data-part="base"]').getBoundingClientRect().width)`), 'painel?', await evaluate(`!!document.querySelector('[data-part="card"][data-open="true"]')`))
    // sai: 1,5 s depois volta só o Neko
    await mouse('mouseMoved', 300, 100); await sleep(800); console.log('  0,8 s depois de sair: w', await evaluate(`Math.round(document.querySelector('[data-part="base"]').getBoundingClientRect().width)`))
    await sleep(1400); await dockShot('f9d-dock-dinamico-voltou', 120); console.log('  2,2 s depois: w', await evaluate(`Math.round(document.querySelector('[data-part="base"]').getBoundingClientRect().width)`))
  },
  async dockJogo() {
    await dockLoad({ apps: baseApps() }); await host({ type: 'game', on: true }); await host({ type: 'fps', fps: 240 }); await sleep(600); await dockShot('f10-dock-jogo'); await dockCheck('dock-jogo')
  },
  }
}
