// Cenas do preview: Conexões › VPNs (parte 5: aviso no Modo Jogo, cadeado no dock e celular), PREVIEW_SLOT=99.
// Casos: o Modo Jogo ligou com VPN ligada (cartão de 6 s no Modo Notch, trecho ao lado do Neko no Modo Dock, linha no sino só com rótulos de cliente),
// mensagem sem contagem válida (ignorada), nome comprido de perfil (descartado), cadeado no ícone de rede do dock (1, 2 e nenhuma VPN) e a dica dele.
// O preview não tem host: a cena manda vpnNotice, game e dockStatus e confere o que a interface mostra. Nomes de teste com SENTINELA-: nenhum pode aparecer no DOM nem no localStorage.
// Uso: PREVIEW_SLOT=99 node tools/preview.mjs <pasta> vpn-jogo-notch,vpn-jogo-dock,vpn-dock-cadeado
export default function scenes(ctx) {
  const { evaluate, host, click, mouse, sleep, load, shot, dockLoad, shotBottom, SETTINGS, DOCK_SETTINGS, DOCK_PLACEMENT, VW, VH } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const notchSettings = (extra = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, openPanel: 'click', ...extra })
  const dockSettings = () => ({ ...DOCK_SETTINGS, openPanel: 'click', dock: { ...DOCK_SETTINGS.dock, status: true } })
  const STATUS = { type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  const NOTICE = { type: 'vpnNotice', count: 2, names: ['FortiClient', 'OpenVPN'] }

  // O cartão do aviso no notch: texto, se cabe e se tem o escudo
  const card = () =>
    evaluate(`(() => {
      const e = document.querySelector('[data-vpn-game]'); if (!e) return null;
      const n = document.querySelector('.notch').getBoundingClientRect(); const r = e.getBoundingClientRect();
      const lines = [...e.querySelectorAll('p')].map((p) => ({ t: p.textContent.trim(), cut: p.scrollWidth > p.clientWidth + 1 }));
      return { lines, inside: r.left >= n.left - 1 && r.right <= n.right + 1, h: Math.round(r.height), svg: Boolean(e.querySelector('svg')) };
    })()`)
  // O trecho do aviso no dock (botão com a dica do aviso)
  const chunk = () =>
    evaluate(`(() => {
      const b = [...document.querySelectorAll('[data-dock-item]')].find((e) => e.title.startsWith('VPN ligada: o ping pode subir')); if (!b) return null;
      const r = b.getBoundingClientRect(); const cut = b.querySelector('.truncate'); return { text: b.textContent.trim(), title: b.title, cut: Boolean(cut && cut.scrollWidth > cut.clientWidth + 1), x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`)
  const stored = () => evaluate(`localStorage.getItem('notch.notices') ?? ''`)
  const lock = () =>
    evaluate(`(() => {
      const b = document.querySelector('[aria-label="Rede, som e bateria"]'); if (!b) return null;
      const l = b.querySelector('[data-dock-vpn]'); const r = l?.getBoundingClientRect(); const br = b.getBoundingClientRect();
      return { has: Boolean(l), title: b.title, size: r ? Math.round(r.width) : null, inside: r ? r.right <= br.right + 2 && r.bottom <= br.bottom + 2 : null };
    })()`)

  return {
    // Modo Notch: o Modo Jogo ligou com VPN ligada
    async 'vpn-jogo-notch'() {
      console.log('== 1) Modo Jogo ligou com 2 VPNs: cartão com o aviso e os clientes')
      await load({ settings: notchSettings(), placement: NOTCH_PLACEMENT })
      await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { vpn: true } })
      await host({ type: 'game', on: true }); await sleep(300)
      console.log('  sem aviso do host: nenhum cartão:', ok((await card()) === null))
      const sentAt = Date.now()
      await host(NOTICE); await sleep(500)
      let c = await card()
      console.log('  título:', ok(c?.lines[0]?.t === 'VPN ligada: o ping pode subir'), JSON.stringify(c?.lines[0]?.t), '| clientes:', ok(c?.lines[1]?.t === 'FortiClient, OpenVPN'), JSON.stringify(c?.lines[1]?.t))
      console.log('  escudo, cabe no notch, uma linha cada, nada truncado:', ok(c?.svg && c.inside && c.lines.every((l) => !l.cut)), JSON.stringify(c))
      await shot('vpn-jogo-1-cartao', 90)
      const sino = await stored()
      console.log('  sino: "VPN ligada no Modo Jogo" com os clientes:', ok(sino.includes('"id":"vpn-game"') && sino.includes('VPN ligada no Modo Jogo') && sino.includes('FortiClient, OpenVPN')), '| source vpn:', ok(sino.includes('"source":"vpn"')))
      console.log('  nada de nome de perfil no sino:', ok(!sino.includes('SENTINELA')))

      console.log('== 2) o cartão some sozinho em 6 s')
      const until = (ms) => sleep(Math.max(0, sentAt + ms - Date.now())) // conta desde o aviso: a foto e as leituras de cima também gastam tempo
      await until(5500)
      console.log('  aos 5,5 s ainda está:', ok((await card()) !== null))
      await until(7200)
      console.log('  aos 7,2 s sumiu:', ok((await card()) === null))

      console.log('== 3) uma VPN só: a segunda linha é o cliente; sem rótulo: a contagem')
      await host({ type: 'vpnNotice', count: 1, names: ['OpenVPN'] }); await sleep(400)
      console.log('  "OpenVPN":', ok((await card())?.lines[1]?.t === 'OpenVPN'))
      await host({ type: 'vpnNotice', count: 3, names: [] }); await sleep(400)
      console.log('  "3 VPNs ligadas":', ok((await card())?.lines[1]?.t === '3 VPNs ligadas'))

      console.log('== 4) lixo do host: contagem inválida é ignorada; nome comprido de perfil é descartado')
      await host({ type: 'vpnNotice', count: 1, names: ['SENTINELA-PERFIL-DA-EMPRESA-COM-NOME-COMPRIDO', 'FortiClient'] }); await sleep(400)
      const junk = await card()
      console.log('  só o rótulo curto passa:', ok(junk?.lines[1]?.t === 'FortiClient'), JSON.stringify(junk?.lines[1]?.t))
      await sleep(6600)
      for (const bad of [{ count: 0, names: [] }, { count: 'dois', names: [] }, { count: 100, names: [] }, { count: 1.5, names: [] }, { names: ['FortiClient'] }]) {
        await host({ type: 'vpnNotice', ...bad }); await sleep(150)
        console.log('  ignorado', JSON.stringify(bad), ok((await card()) === null))
      }
      const html = await evaluate('document.body.innerHTML')
      console.log('  nenhum SENTINELA no DOM nem no sino:', ok(!html.includes('SENTINELA') && !(await stored()).includes('SENTINELA')))

      console.log('== 5) o Modo Jogo desligado depois não tira o aviso à força (some pelo tempo)')
      await host(NOTICE); await sleep(300)
      await host({ type: 'game', on: false }); await sleep(300)
      console.log('  continua:', ok((await card()) !== null))
      console.log('== 6) clicar no cartão dispensa (como os outros avisos, o clique também abre o painel; por isso é o último)')
      const at = await evaluate(`(() => { const r = document.querySelector('[data-vpn-game]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      await click(at[0], at[1]); await sleep(400)
      console.log('  dispensado:', ok((await card()) === null))

    },

    // Modo Dock: vira trecho ao lado do Neko
    async 'vpn-jogo-dock'() {
      console.log('== 1) Modo Dock: o aviso vira um trecho ao lado do Neko')
      await dockLoad({ settings: dockSettings() })
      await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { vpn: true } })
      await host({ type: 'game', on: true }); await sleep(300)
      console.log('  sem aviso: nenhum trecho:', ok((await chunk()) === null))
      await host(NOTICE); await sleep(500)
      const t = await chunk()
      console.log('  trecho "2 VPNs ligadas":', ok(t?.text === '2 VPNs ligadas'), JSON.stringify(t?.text), '| dica com o aviso e os clientes:', ok(/ping pode subir\nFortiClient, OpenVPN/.test(t?.title ?? '')), '| nada truncado:', ok(t && !t.cut))
      console.log('  não vira cartão no meio da tela:', ok((await evaluate(`!!document.querySelector('[data-vpn-game]')`)) === false))
      await shotBottom('vpn-jogo-2-dock', 110)
      console.log('== 2) clicar no trecho só dispensa (não abre o painel)')
      await click(t.x, t.y); await sleep(500)
      console.log('  trecho sumiu:', ok((await chunk()) === null), '| painel fechado:', ok((await evaluate(`document.querySelector('.notch').getBoundingClientRect().height`)) < 120))
      console.log('== 3) o aviso não empurra o cadeado nem mexe nos ícones de status')
      await host(NOTICE); await sleep(400)
      console.log('  ícones de status continuam:', ok((await lock()) !== null))
    },

    // Cadeado no ícone de rede do dock
    async 'vpn-dock-cadeado'() {
      console.log('== 1) sem VPN: sem cadeado e a dica de sempre')
      await dockLoad({ settings: dockSettings() })
      let l = await lock()
      console.log('  sem cadeado:', ok(l && !l.has), '| dica sem VPN:', ok(l && !/VPN/.test(l.title)), JSON.stringify(l?.title))
      await host({ ...STATUS, vpn: 0 }); await sleep(300); l = await lock()
      console.log('  vpn 0: sem cadeado:', ok(l && !l.has))
      console.log('== 2) 1 VPN: cadeado de 8 px no canto do ícone de rede, dica "VPN ligada"')
      await host({ ...STATUS, vpn: 1 }); await sleep(300); l = await lock()
      console.log('  cadeado:', ok(l?.has && l.size === 8 && l.inside), JSON.stringify(l), '| dica:', ok(/bateria 80% · VPN ligada\n/.test(l?.title ?? '')), JSON.stringify(l?.title))
      await shotBottom('vpn-dock-1-cadeado', 70)
      console.log('== 3) 2 VPNs: a dica diz a contagem')
      await host({ ...STATUS, vpn: 2 }); await sleep(300); l = await lock()
      console.log('  dica:', ok(/2 VPNs ligadas/.test(l?.title ?? '')))
      console.log('== 4) a VPN desligou: o cadeado some')
      await host({ ...STATUS }); await sleep(300); l = await lock()
      console.log('  sem cadeado:', ok(l && !l.has))
      console.log('== 5) o cadeado não engole o clique: o ponto do cadeado e o do ícone de rede caem no mesmo botão de status')
      await host({ ...STATUS, vpn: 1 }); await sleep(300)
      const hit = await evaluate(`(() => { const l = document.querySelector('[data-dock-vpn]').getBoundingClientRect(); const n = document.querySelector('[aria-label="Rede, som e bateria"] svg').getBoundingClientRect(); const of = (x, y) => document.elementFromPoint(x, y)?.closest('button')?.getAttribute('aria-label'); return [of(l.x + l.width / 2, l.y + l.height / 2), of(n.x + 3, n.y + 3)] })()`)
      console.log('  cliques caem em:', JSON.stringify(hit), ok(hit.every((h) => h === 'Rede, som e bateria')))
    },
  }
}
