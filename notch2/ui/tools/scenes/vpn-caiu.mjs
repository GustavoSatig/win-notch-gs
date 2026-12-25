// Cenas do preview: Conexões › Aviso "a VPN caiu" (parte 1 de 1), PREVIEW_SLOT=270.
// Casos: uma VPN ligada caiu sem a pessoa pedir (cartão de 6 s no Modo Notch, trecho ao lado do Neko no Modo Dock, "Os dois"), dois clientes juntos num cartão só,
// a linha no sino ("A VPN caiu", id vpn-dropped separado do vpn-game do aviso do Modo Jogo) e o aviso do Modo Jogo seguindo com o texto dele. Só rótulos de cliente: nenhum SENTINELA pode aparecer no DOM nem no sino.
// O preview não tem host: a cena manda vpnNotice com reason 'dropped' (e sem reason, como o Modo Jogo) e confere o que a interface mostra.
// Não escrita para rodar em modo leve: a orquestradora roda na junção (npm run build antes).
// Uso (em notch2/ui): PREVIEW_SLOT=270 node tools/preview.mjs <pasta> vpn-caiu-notch,vpn-caiu-dock,vpn-caiu-os-dois,vpn-caiu-sino
export default function scenes(ctx) {
  const { evaluate, host, click, mouse, sleep, load, shot, dockLoad, dockPage, shotBottom, SETTINGS, DOCK_SETTINGS, DOCK_PLACEMENT, VW } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const notchSettings = (extra = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, openPanel: 'click', ...extra })
  const dockSettings = () => ({ ...DOCK_SETTINGS, openPanel: 'click', dock: { ...DOCK_SETTINGS.dock, status: true } })
  const CAPS = { type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { vpn: true } }
  const DROPPED_ONE = { type: 'vpnNotice', count: 1, names: ['FortiClient'], reason: 'dropped' }
  const DROPPED_TWO = { type: 'vpnNotice', count: 2, names: ['FortiClient', 'OpenVPN'], reason: 'dropped' }
  const GAME = { type: 'vpnNotice', count: 2, names: ['FortiClient', 'OpenVPN'] }

  // O cartão do aviso no notch (o mesmo do Modo Jogo, com o motivo): texto, se cabe, o escudo e a cor dele
  const cardJs = `(() => {
      const e = document.querySelector('[data-vpn-game]'); if (!e) return null;
      const n = document.querySelector('.notch').getBoundingClientRect(); const r = e.getBoundingClientRect();
      const lines = [...e.querySelectorAll('p')].map((p) => ({ t: p.textContent.trim(), cut: p.scrollWidth > p.clientWidth + 1 }));
      return { lines, reason: e.getAttribute('data-vpn-reason'), inside: r.left >= n.left - 1 && r.right <= n.right + 1, svg: Boolean(e.querySelector('svg')), rose: Boolean(e.querySelector('.text-rose-300')) };
    })()`
  const card = () => evaluate(cardJs)
  // O trecho do aviso no dock (botão com a dica do aviso)
  const chunkJs = (title) => `(() => {
      const b = [...document.querySelectorAll('[data-dock-item]')].find((e) => e.title.startsWith(${JSON.stringify(title)})); if (!b) return null;
      const r = b.getBoundingClientRect(); const cut = b.querySelector('.truncate'); return { text: b.textContent.trim(), title: b.title, cut: Boolean(cut && cut.scrollWidth > cut.clientWidth + 1), x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`
  const chunk = (title = 'A VPN caiu') => evaluate(chunkJs(title))
  const stored = () => evaluate(`localStorage.getItem('notch.notices') ?? ''`)
  // As linhas do sino: [{ id, title, text }] do localStorage
  const bell = async () => {
    try { return JSON.parse((await stored()) || '[]').map((n) => ({ id: n.id, title: n.title, text: n.text, source: n.source })) } catch { return [] }
  }

  return {
    // Modo Notch: a VPN caiu
    async 'vpn-caiu-notch'() {
      console.log('== 1) uma VPN caiu: cartão "A VPN caiu" com o cliente')
      await load({ settings: notchSettings(), placement: NOTCH_PLACEMENT })
      await host(CAPS)
      await evaluate(`localStorage.setItem('notch.notices', '[]')`)
      console.log('  sem aviso do host: nenhum cartão:', ok((await card()) === null))
      const sentAt = Date.now()
      await host(DROPPED_ONE); await sleep(500)
      let c = await card()
      console.log('  título:', ok(c?.lines[0]?.t === 'A VPN caiu'), JSON.stringify(c?.lines[0]?.t), '| cliente:', ok(c?.lines[1]?.t === 'FortiClient'), JSON.stringify(c?.lines[1]?.t))
      console.log('  motivo no cartão:', ok(c?.reason === 'dropped'), '| escudo na cor da queda (rosa):', ok(c?.svg && c.rose), '| cabe no notch, nada truncado:', ok(c?.inside && c.lines.every((l) => !l.cut)), JSON.stringify(c))
      await shot('vpn-caiu-1-cartao', 90)

      console.log('== 2) o cartão some sozinho em 6 s')
      const until = (ms) => sleep(Math.max(0, sentAt + ms - Date.now())) // conta desde o aviso: a foto e as leituras de cima também gastam tempo
      await until(5500)
      console.log('  aos 5,5 s ainda está:', ok((await card()) !== null))
      await until(7200)
      console.log('  aos 7,2 s sumiu:', ok((await card()) === null))

      console.log('== 3) OpenVPN sozinho; sem rótulo: "N VPNs"')
      await host({ type: 'vpnNotice', count: 1, names: ['OpenVPN'], reason: 'dropped' }); await sleep(400)
      console.log('  "OpenVPN":', ok((await card())?.lines[1]?.t === 'OpenVPN'))
      await host({ type: 'vpnNotice', count: 3, names: [], reason: 'dropped' }); await sleep(400)
      console.log('  "3 VPNs" (sem "ligadas": elas caíram):', ok((await card())?.lines[1]?.t === '3 VPNs'))

      console.log('== 4) lixo do host: contagem inválida é ignorada; nome comprido de perfil é descartado; motivo desconhecido vira o aviso do Modo Jogo')
      await sleep(6600)
      for (const bad of [{ count: 0, names: [] }, { count: 'um', names: [] }, { count: 100, names: [] }, { count: 1.5, names: [] }, { names: ['FortiClient'] }]) {
        await host({ type: 'vpnNotice', reason: 'dropped', ...bad }); await sleep(150)
        console.log('  ignorado', JSON.stringify(bad), ok((await card()) === null))
      }
      await host({ type: 'vpnNotice', count: 1, names: ['SENTINELA-PERFIL-DA-EMPRESA-COM-NOME-COMPRIDO', 'FortiClient'], reason: 'dropped' }); await sleep(400)
      console.log('  só o rótulo curto passa:', ok((await card())?.lines[1]?.t === 'FortiClient'))
      await sleep(6600)
      await host({ type: 'vpnNotice', count: 1, names: ['FortiClient'], reason: 'caiu' }); await sleep(400)
      c = await card()
      console.log('  reason desconhecido = aviso do Modo Jogo:', ok(c?.lines[0]?.t === 'VPN ligada: o ping pode subir' && c.reason === 'game'), JSON.stringify(c?.lines[0]?.t))
      const html = await evaluate('document.body.innerHTML')
      console.log('  nenhum SENTINELA no DOM nem no sino:', ok(!html.includes('SENTINELA') && !(await stored()).includes('SENTINELA')))

      console.log('== 5) clicar no cartão dispensa (o clique também abre o painel; por isso é o último)')
      await host(DROPPED_ONE); await sleep(400)
      const at = await evaluate(`(() => { const r = document.querySelector('[data-vpn-game]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      await click(at[0], at[1]); await sleep(400)
      console.log('  dispensado:', ok((await card()) === null))
    },

    // Dois clientes juntos: um cartão só; o aviso do Modo Jogo não muda
    async 'vpn-caiu-dois-clientes'() {
      console.log('== 1) FortiClient e OpenVPN caíram juntos: um cartão só, "FortiClient, OpenVPN"')
      await load({ settings: notchSettings(), placement: NOTCH_PLACEMENT })
      await host(CAPS)
      await host(DROPPED_TWO); await sleep(500)
      const c = await card()
      console.log('  título:', ok(c?.lines[0]?.t === 'A VPN caiu'), '| clientes:', ok(c?.lines[1]?.t === 'FortiClient, OpenVPN'), JSON.stringify(c?.lines[1]?.t), '| cabe, nada truncado:', ok(c?.inside && c.lines.every((l) => !l.cut)))
      console.log('  um cartão só:', ok((await evaluate(`document.querySelectorAll('[data-vpn-game]').length`)) === 1))
      await shot('vpn-caiu-2-dois-clientes', 90)
      console.log('== 2) o aviso do Modo Jogo segue com o texto dele (sem reason)')
      await sleep(6600)
      await host({ type: 'game', on: true }); await host(GAME); await sleep(500)
      const g = await card()
      console.log('  título do Modo Jogo:', ok(g?.lines[0]?.t === 'VPN ligada: o ping pode subir' && g.reason === 'game'), JSON.stringify(g?.lines[0]?.t), '| escudo âmbar (não rosa):', ok(g?.svg && !g.rose), '| clientes:', ok(g?.lines[1]?.t === 'FortiClient, OpenVPN'))
      await shot('vpn-caiu-3-modo-jogo-igual', 90)
    },

    // Modo Dock: vira trecho ao lado do Neko
    async 'vpn-caiu-dock'() {
      console.log('== 1) Modo Dock: o aviso vira um trecho "A VPN caiu" ao lado do Neko')
      await dockLoad({ settings: dockSettings() })
      await host(CAPS)
      console.log('  sem aviso: nenhum trecho:', ok((await chunk()) === null))
      await host(DROPPED_TWO); await sleep(500)
      const t = await chunk()
      console.log('  trecho "A VPN caiu":', ok(t?.text === 'A VPN caiu'), JSON.stringify(t?.text), '| dica com o aviso e os clientes:', ok(/^A VPN caiu\nFortiClient, OpenVPN$/.test(t?.title ?? '')), JSON.stringify(t?.title), '| nada truncado:', ok(t && !t.cut))
      console.log('  não vira cartão no meio da tela:', ok((await evaluate(`!!document.querySelector('[data-vpn-game]')`)) === false))
      await shotBottom('vpn-caiu-4-dock', 110)
      console.log('== 2) o aviso do Modo Jogo no dock segue igual: "2 VPNs ligadas"')
      await sleep(6600)
      await host(GAME); await sleep(400)
      const g = await chunk('VPN ligada: o ping pode subir')
      console.log('  trecho do Modo Jogo:', ok(g?.text === '2 VPNs ligadas'), JSON.stringify(g?.text))
      console.log('== 3) clicar no trecho só dispensa (não abre o painel)')
      await sleep(6600)
      await host(DROPPED_ONE); await sleep(400)
      const d = await chunk()
      await click(d.x, d.y); await sleep(500)
      console.log('  trecho sumiu:', ok((await chunk()) === null), '| painel fechado:', ok((await evaluate(`document.querySelector('.notch').getBoundingClientRect().height`)) < 120))
    },

    // "Os dois": o aviso aparece em uma das janelas (a do notch, como os outros cartões)
    async 'vpn-caiu-os-dois'() {
      console.log('== 1) "Os dois": a VPN caiu com as duas janelas abertas')
      await load({ settings: notchSettings({ layout: 'both' }), placement: NOTCH_PLACEMENT })
      await host({ ...CAPS, caps: { vpn: true, dock: true, dockWindow: true } })
      await host({ type: 'dockWindow', state: 'ready' }); await sleep(1200)
      const dp = await dockPage()
      await host(DROPPED_ONE); await sleep(600)
      const inNotch = await card()
      const inDock = dp ? await dp.evaluate(`!!document.querySelector('[data-vpn-game]') || [...document.querySelectorAll('[data-dock-item]')].some((e) => e.title.startsWith('A VPN caiu'))`) : null
      console.log('  no notch:', ok(inNotch?.lines[0]?.t === 'A VPN caiu'), JSON.stringify(inNotch?.lines[0]?.t), '| na janela do dock:', inDock, '(só informa: o aviso não deve aparecer duas vezes lado a lado)')
      await shot('vpn-caiu-5-os-dois', 100)
      await sleep(6600)
      console.log('  some em 6 s:', ok((await card()) === null))
    },

    // Sino: linha própria da queda, separada da do Modo Jogo
    async 'vpn-caiu-sino'() {
      console.log('== 1) a queda grava "A VPN caiu" no sino, só com o rótulo do cliente')
      await load({ settings: notchSettings(), placement: NOTCH_PLACEMENT })
      await evaluate(`localStorage.setItem('notch.notices', '[]')`) // e carrega de novo: a página lê o sino ao abrir (sobra da cena anterior)
      await load({ settings: notchSettings(), placement: NOTCH_PLACEMENT })
      await host(CAPS)
      await host(DROPPED_TWO); await sleep(500)
      let list = await bell()
      console.log('  uma linha, id vpn-dropped, título "A VPN caiu", texto "FortiClient, OpenVPN", source vpn:', ok(list.length === 1 && list[0].id === 'vpn-dropped' && list[0].title === 'A VPN caiu' && list[0].text === 'FortiClient, OpenVPN' && list[0].source === 'vpn'), JSON.stringify(list))
      console.log('== 2) o aviso do Modo Jogo entra em outra linha (ids diferentes): as duas ficam')
      await sleep(6600)
      await host({ type: 'game', on: true }); await host(GAME); await sleep(500)
      list = await bell()
      console.log('  duas linhas:', ok(list.length === 2 && list.some((n) => n.id === 'vpn-game' && n.title === 'VPN ligada no Modo Jogo') && list.some((n) => n.id === 'vpn-dropped')), JSON.stringify(list.map((n) => n.id)))
      console.log('== 3) outra queda substitui a anterior (mesmo id)')
      await sleep(6600)
      await host({ type: 'vpnNotice', count: 1, names: ['OpenVPN'], reason: 'dropped' }); await sleep(500)
      list = await bell()
      console.log('  continuam duas; a da queda agora diz "OpenVPN":', ok(list.length === 2 && list.find((n) => n.id === 'vpn-dropped')?.text === 'OpenVPN'))
      console.log('== 4) abrir a lista do sino e ver as duas (fora do Modo Jogo, que não abre o painel)')
      await host({ type: 'game', on: false })
      await sleep(6600)
      await mouse('mouseMoved', VW / 2, 12); await sleep(250)
      await click(VW / 2, 12); await sleep(900)
      const at = await evaluate(`(() => { const e = document.querySelector('button[title^="Avisos"]'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      if (at) { await click(at[0], at[1]); await sleep(900) }
      const body = await evaluate('document.body.innerText')
      console.log('  lista aberta com "A VPN caiu" e "VPN ligada no Modo Jogo":', ok(/A VPN caiu/.test(body) && /VPN ligada no Modo Jogo/.test(body)))
      await shot('vpn-caiu-6-sino', 340)
      console.log('  nenhum SENTINELA no sino:', ok(!(await stored()).includes('SENTINELA')))
    },
  }
}
