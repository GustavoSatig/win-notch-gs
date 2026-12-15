// Cenas do preview: Conexões › VPNs (parte 1 de 4: ver o FortiClient e o OpenVPN). PREVIEW_SLOT=95.
// O preview não tem host: a cena manda a mensagem vpn (e network/quick/capabilities) e confere o que a interface mostra e o que ela manda de volta (vpnWatch).
// Pílula "VPN" na fileira da aba Note (só com a capacidade, a leitura disponível e pelo menos 1 VPN),
// folha da pílula e a lista vazia. Só leitura: nenhuma cena tem interruptor nem botão "Configurações".
// Uso: PREVIEW_SLOT=95 node tools/preview.mjs <pasta> vpn-pilula,vpn-folha,vpn-vazio
export default function scenes(ctx) {
  const { call, evaluate, host, click, clickText, shot, sleep, load, hoverOpen, CONTROLS } = ctx

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const clearSent = () => evaluate('window.__sent.length = 0')
  const sent = (type) => evaluate(`window.__sent.filter((m) => m.type === ${JSON.stringify(type)})`)
  const has = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const press = async (sel) => { const at = await center(sel); if (!at) { console.log('  não achei:', sel); return false } await click(at[0], at[1]); await sleep(300); return true }
  const rect = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom } })()`)

  const CAPS = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { quickSettings: true, tailscale: true, vpn: true } }
  const quick = { type: 'quick', airplane: { available: true, on: false }, hotspot: { available: true, on: false, busy: false, reason: null, ssid: 'NOTE-DO-GUSTAVO', clients: 0, max: 8 }, display: { available: true, mode: 'extend', busy: false } }
  const ts = (state) => ({ type: 'tailscale', available: true, state, reason: null })
  const NET = { cable: { connected: true, ip: '192.168.1.93', speed: 1000, name: 'Controlador Ethernet' }, tailscale: { installed: true, connected: true, ip: '100.101.7.12' }, ping: { internet: 12, router: 2 }, saved: ['Casa 5G'],
    wifi: { available: true, on: true, connected: false, ssid: null, signal: null, band: null, ip: null, speed: null }, nearby: [{ ssid: 'Casa 5G', signal: 86, saved: true }] }
  const forti = (state) => ({ id: 'v1', name: 'FortiClient', kind: 'fortinet', state, control: 'none', error: null })
  const open = (state, profiles = 7) => ({ id: 'v2', name: 'OpenVPN', kind: 'openvpn', state, control: 'none', error: null, profiles })
  const wire = (n, state = 'off') => ({ id: `v${n + 2}`, name: `tunel-${n}`, kind: 'wireguard', state, control: 'none', error: null })
  const vpn = (items, extra = {}) => ({ type: 'vpn', available: true, reason: null, items, ...extra })

  // Abre a aba Note com a fileira rápida e o que o host mandou de VPN
  async function openNote(message, caps = CAPS) {
    await load()
    await host({ type: 'capabilities', ...caps })
    await hoverOpen(); await clickText('Note'); await sleep(300)
    await host({ type: 'controls', ...CONTROLS })
    await host(quick)
    await host(ts('stopped'))
    if (message) await host(message)
    await sleep(300)
  }
  // A fileira da aba Note: classes de coluna, texto da pílula VPN, aceso, altura, largura e se algo ficou truncado ou passou do cartão
  const readPill = () =>
    evaluate(`(() => {
      const wrap = document.querySelector('[data-part="vpn-toggle"]'); if (!wrap) return null;
      const b = wrap.querySelector(':scope > button'); const row = document.querySelector('[data-part="quick-toggles"]').getBoundingClientRect();
      const t = document.querySelector('[data-part="tailscale-toggle"]');
      const out = []; for (const e of b.querySelectorAll('*')) { if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim()) }
      const r = b.getBoundingClientRect();
      return { text: b.textContent.trim(), on: b.className.includes('bg-white/90'), h: Math.round(r.height), w: Math.round(r.width), wrap: wrap.className, tsWrap: t ? t.className : null, tsW: t ? Math.round(t.getBoundingClientRect().width) : null, rowRight: Math.round(row.right), right: Math.round(r.right), out };
    })()`)

  return {
    // Pílula "VPN" na fileira da aba Note
    async 'vpn-pilula'() {
      console.log('== sem nenhuma VPN: a fileira fica como era (altura de referência)')
      await clearSent()
      await openNote(vpn([]))
      const base = await rect('[data-part="quick-toggles"]')
      console.log('  sem pílula:', ok(!(await has('[data-part="vpn-toggle"]'))), '| Tailscale ocupa a fileira inteira:', ok(((await readTs())?.includes('col-span-3')) ?? false), '| altura da fileira:', Math.round(base.h))
      const watch = await sent('vpnWatch')
      console.log('  vpnWatch ligado ao abrir a aba:', JSON.stringify(watch.map((m) => m.on)), ok(watch.length === 1 && watch[0].on === true))

      console.log('== FortiClient e OpenVPN desligados')
      await host(vpn([forti('off'), open('off')])); await sleep(300)
      let r = await readPill()
      console.log('  pílula:', JSON.stringify([r.text, r.on, r.h, r.w]), ok(r && r.text === 'VPNDesligada' && !r.on && r.h === 28))
      console.log('  Tailscale 2 colunas e VPN 1 coluna:', ok(r.tsWrap.includes('col-span-2') && r.wrap.includes('col-span-1')), '| à direita do cartão:', ok(r.right <= r.rowRight))
      console.log('  detalhe truncado na coluna estreita (se aparecer, a pílula pode mostrar só "VPN" quando desligada):', JSON.stringify(r.out))
      const now = await rect('[data-part="quick-toggles"]')
      console.log('  altura da fileira não mudou:', Math.round(now.h), ok(Math.abs(now.h - base.h) < 1))
      await shot('vpn-3-pilula-desligada', 340)

      console.log('== FortiClient ligado: acende e diz o nome')
      await host(vpn([forti('on'), open('off')])); await sleep(250)
      r = await readPill()
      console.log('  pílula:', JSON.stringify([r.text, r.on]), ok(r.on && r.text.startsWith('VPNForti')), '| truncado:', JSON.stringify(r.out))
      await shot('vpn-4-pilula-ligada', 340)
      await host(vpn([forti('on'), open('on')])); await sleep(250)
      r = await readPill()
      console.log('  duas ligadas:', JSON.stringify([r.text, r.on]), ok(r.on && r.text.startsWith('VPN2')))

      console.log('== sem Tailscale: a pílula ocupa a fileira inteira')
      await host({ type: 'capabilities', ...CAPS, caps: { ...CAPS.caps, tailscale: false } }); await sleep(300)
      r = await readPill()
      console.log('  VPN em 3 colunas:', ok(r && r.wrap.includes('col-span-3')), JSON.stringify([r.text, r.w, r.out]))
      await shot('vpn-5-pilula-sozinha', 340)

      console.log('== leitura indisponível: a pílula some')
      await host({ type: 'capabilities', ...CAPS }); await sleep(200)
      await host({ type: 'vpn', available: false, reason: 'error', items: [] }); await sleep(250)
      console.log('  sem pílula e o Tailscale volta a ocupar 3 colunas:', ok(!(await has('[data-part="vpn-toggle"]')) && ((await readTs())?.includes('col-span-3') ?? false)))
    },

    // Folha da pílula
    async 'vpn-folha'() {
      console.log('== folha com FortiClient e OpenVPN')
      await openNote(vpn([forti('on'), open('off')]))
      await press('[data-part="vpn-toggle"] > button')
      console.log('  folha aberta:', ok(await has('[role="dialog"][aria-label="VPNs"]')))
      const rows = await evaluate(`[...document.querySelectorAll('[role="dialog"][aria-label="VPNs"] [data-part="vpn-row"]')].map((r) => r.textContent.trim())`)
      console.log('  linhas:', JSON.stringify(rows), ok(rows.length === 2 && rows[0] === 'FortiClientConectada' && rows[1] === 'OpenVPN7 perfis · Desconectada'))
      console.log('  sem interruptor nem botão "Configurações":', ok(!(await has('[role="dialog"][aria-label="VPNs"] [role="switch"]')) && !(await evaluate(`document.querySelector('[role="dialog"][aria-label="VPNs"]').innerText.includes('Configurações')`))))
      const sheet = await rect('[role="dialog"][aria-label="VPNs"]')
      console.log('  a folha cabe na tela:', JSON.stringify([Math.round(sheet.x), Math.round(sheet.y), Math.round(sheet.right), Math.round(sheet.bottom)]), ok(sheet.x >= 0 && sheet.y >= 0 && sheet.right <= 1000))
      await shot('vpn-6-folha', 340)
      await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
      await sleep(250)
      console.log('  Esc fecha só a folha (o notch continua aberto):', ok(!(await has('[role="dialog"][aria-label="VPNs"]')) && (await has('[data-part="vpn-toggle"]'))))
      await press('[data-part="vpn-toggle"] > button')
      await click(20, 200); await sleep(250)
      console.log('  clicar fora fecha:', ok(!(await has('[role="dialog"][aria-label="VPNs"]'))))

      console.log('== muitas VPNs: até 4 linhas visíveis e rolagem')
      await openNote(vpn([forti('on'), open('on'), wire(1), wire(2), wire(3), wire(4), wire(5)]))   // abre de novo: o clique fora da cena de cima deixa o notch recolhendo
      await press('[data-part="vpn-toggle"] > button')
      const box = await evaluate(`(() => { const s = document.querySelector('[role="dialog"][aria-label="VPNs"]'); const l = s.querySelector('.notch-scroll'); return { client: Math.round(l.clientHeight), scroll: Math.round(l.scrollHeight), top: Math.round(s.getBoundingClientRect().top) } })()`)
      console.log('  rolagem na folha:', JSON.stringify(box), ok(box.client <= 152 && box.scroll > box.client && box.top >= 0))
      await shot('vpn-7-folha-muitas', 340)

      console.log('== a folha fecha sozinha se as VPNs somem')
      await host(vpn([])); await sleep(300)
      console.log('  sem pílula nem folha:', ok(!(await has('[data-part="vpn-toggle"]')) && !(await has('[role="dialog"][aria-label="VPNs"]'))))
    },

    // Lista vazia, leitura indisponível e sem a capacidade: a pílula não aparece
    async 'vpn-vazio'() {
      console.log('== leitura funcionando e nenhuma VPN: sem pílula')
      await openNote(vpn([]))
      console.log('  sem pílula:', ok(!(await has('[data-part="vpn-toggle"]'))))
      await shot('vpn-8-vazio', 340)

      console.log('== leitura indisponível (reason error): a pílula some')
      await host(vpn([forti('on')])); await sleep(250)
      console.log('  com uma VPN a pílula aparece:', ok(await has('[data-part="vpn-toggle"]')))
      await host({ type: 'vpn', available: false, reason: 'error', items: [] }); await sleep(250)
      console.log('  sem pílula:', ok(!(await has('[data-part="vpn-toggle"]'))))

      console.log('== sem a capacidade vpn: nada na tela e nada pedido ao host')
      await clearSent()
      await openNote(vpn([forti('on')]), { ...CAPS, caps: { ...CAPS.caps, vpn: false } })
      console.log('  sem pílula:', ok(!(await has('[data-part="vpn-toggle"]'))))
      console.log('  nenhum vpnWatch ligado:', JSON.stringify((await sent('vpnWatch')).map((m) => m.on)), ok(!(await sent('vpnWatch')).some((m) => m.on === true)))
    },
  }

  // Classes da coluna do Tailscale (para conferir o col-span)
  function readTs() {
    return evaluate(`document.querySelector('[data-part="tailscale-toggle"]')?.className ?? null`)
  }
}
