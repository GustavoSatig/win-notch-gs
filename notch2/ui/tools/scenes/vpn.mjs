// Cenas do preview: Conexões › VPNs (parte 1: ver o FortiClient e o OpenVPN, PREVIEW_SLOT=95; parte 2: tela com todas as conexões, PREVIEW_SLOT=96;
// parte 3: ligar e desligar o OpenVPN pelo notch, PREVIEW_SLOT=97: vpn-ligando, vpn-prazo, vpn-fora-do-notch).
// O preview não tem host: a cena manda a mensagem vpn (e network/quick/capabilities) e confere o que a interface mostra e o que ela manda de volta (vpnWatch, vpnOpenApp).
// Pílula "VPN" na fileira "Conexões" da aba Controle (2ª fileira, depois do Tailscale; só com a capacidade, a leitura disponível e pelo menos 1 VPN) e a lista vazia.
// A pílula inteira abre a tela de VPNs (não há mais folha): a tela mostra as conexões de cada cliente, com busca, e o botão "Abrir no FortiClient".
// Nomes de teste com SENTINELA-: a cena do celular vendo a tela confere que nenhum aparece no DOM.
// Uso (parte 3): PREVIEW_SLOT=97 node tools/preview.mjs <pasta> vpn-ligando,vpn-prazo,vpn-fora-do-notch
// Uso: PREVIEW_SLOT=96 node tools/preview.mjs <pasta> vpn-pilula,vpn-tela,vpn-tela-um-grupo,vpn-busca,vpn-mascara,vpn-pilula-abre-tela,vpn-voltar,vpn-vazio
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
  const vpn = (items, connections = [], extra = {}) => ({ type: 'vpn', available: true, reason: null, items, connections, ...extra })
  const formiApp = (state, over = {}) => ({ ...forti(state), control: 'app', active: state === 'on' ? 1 : 0, ...over })
  const openActive = (state, profiles = 12) => ({ ...open(state, profiles), active: state === 'on' ? 1 : 0 })
  // parte 3: OpenVPN com o openvpn-gui.exe (control toggle)
  const openToggle = (state = 'off', over = {}) => ({ ...openActive(state), control: 'toggle', ...over })
  // nomes do OpenVPN com um estado (e erro) só em algumas conexões: byName = { 'filial-sp': { state, error, last } }
  const toggleConns = (byName = {}) => OPEN_NAMES.map((name, i) => ({ ...conn(i + 1, 'v2', name, 'ovpn'), ...(byName[name] ?? {}) }))
  // Aperta o botão (Conectar, Cancelar, Desconectar, Tentar de novo) da linha do perfil `name`
  const pressRowButton = async (name, label) => {
    const at = await evaluate(`(() => { const li = [...document.querySelectorAll('[data-part="vpn-conn"]')].find((e) => e.title === ${JSON.stringify(name)}); const b = li && [...li.querySelectorAll('[data-part="vpn-action"]')].find((x) => x.textContent.trim() === ${JSON.stringify(label)}); if (!b) return null; li.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, b.disabled] })()`)
    if (!at) { console.log('  não achei o botão', label, 'de', name); return false }
    await click(at[0], at[1]); await sleep(300)
    return !at[2]
  }
  const rowButtons = (name) => evaluate(`(() => { const li = [...document.querySelectorAll('[data-part="vpn-conn"]')].find((e) => e.title === ${JSON.stringify(name)}); return li ? [...li.querySelectorAll('[data-part="vpn-action"]')].map((b) => b.textContent.trim() + (b.disabled ? ' (desativado)' : '')) : null })()`)
  const conn = (n, client, name, type, state = 'off') => ({ id: `c${n}`, client, name, type, state, error: null })
  const OPEN_NAMES = ['Escritório Matriz', 'filial-sp', 'filial-rj', 'cliente-ação', 'homologação', 'produção', 'backup noturno', 'suporte', 'laboratório', 'parceiros', 'SENTINELA-A', 'SENTINELA-B']
  const openConns = (state = 'off') => OPEN_NAMES.map((name, i) => conn(i + 1, 'v2', name, 'ovpn', state))
  const fortiConns = (state = 'off') => [conn(20, 'v1', 'SENTINELA-SSL', 'ssl', state), conn(21, 'v1', 'SENTINELA-IPSEC', 'ipsec', state)]
  const SHARE_ON = { type: 'screenShare', on: true, until: Date.now() + 600e3, screen: 0 }
  const SHARE_OFF = { type: 'screenShare', on: false }
  const viewText = () => evaluate(`document.querySelector('[data-part="vpn-view"]')?.innerText ?? ''`)
  const rows = (client) => evaluate(`[...document.querySelectorAll('[data-part="vpn-group"][data-client="${client}"] [data-part="vpn-conn"], [data-part="vpn-group"][data-client="${client}"] [data-part="vpn-row"]')].map((r) => r.innerText.replace(/\\n/g, ' | '))`)
  // Abre a aba Note com as VPNs e aperta a pílula: a tela de VPNs
  async function openVpnView(message, caps = CAPS) {
    await openNote(message, caps)
    await press('[data-part="vpn-toggle"] > button')
    await sleep(300)
  }
  const esc = async () => {
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await sleep(250)
  }
  // Nada passou do cartão nem ficou truncado onde não devia: devolve as linhas problemáticas
  const fits = (sel) =>
    evaluate(`(() => { const root = document.querySelector(${JSON.stringify(sel)}); if (!root) return ['sem tela']; const box = root.getBoundingClientRect(); const out = [];
      for (const e of root.querySelectorAll('[data-part="vpn-summary"], [data-part="vpn-group"] > p')) { if (e.scrollWidth > e.clientWidth + 1) out.push('cabecalho truncado: ' + e.textContent.trim()) }
      for (const e of root.querySelectorAll('section.card')) { const r = e.getBoundingClientRect(); if (r.right > box.right + 1 || r.bottom > box.bottom + 1) out.push('cartão fora da tela') }
      return out })()`)

  // Abre a aba Note com a fileira rápida e o que o host mandou de VPN
  async function openNote(message, caps = CAPS) {
    await load()
    await host({ type: 'capabilities', ...caps })
    await hoverOpen(); await clickText('Controle'); await sleep(300)
    await host({ type: 'controls', ...CONTROLS })
    await host(quick)
    await host(ts('stopped'))
    if (message) await host(message)
    await sleep(300)
  }
  // A fileira da aba Note: texto da pílula VPN, aceso, altura, largura e se algo ficou truncado ou passou do cartão
  const readPill = () =>
    evaluate(`(() => {
      const wrap = document.querySelector('[data-part="vpn-toggle"]'); if (!wrap) return null;
      const b = wrap.querySelector(':scope > button'); const row = document.querySelector('[data-part="quick-toggles"]').getBoundingClientRect();
      const out = []; for (const e of b.querySelectorAll('*')) { if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim()) }
      const r = b.getBoundingClientRect();
      return { text: b.textContent.trim(), on: b.className.includes('bg-white/90'), h: Math.round(r.height), w: Math.round(r.width), rowRight: Math.round(row.right), right: Math.round(r.right), pressed: b.getAttribute('aria-pressed'), popup: b.getAttribute('aria-haspopup'), arrow: b.lastElementChild?.tagName.toLowerCase() === 'svg', out };
    })()`)
  // As colunas da fileira: cada invólucro data-part é uma coluna; devolve x e largura de cada um (as 3 colunas são iguais às dos blocos de cima)
  const cols = () =>
    evaluate(`[...document.querySelectorAll('[data-part="quick-toggles"] > [data-part]')].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.part, Math.round(r.x), Math.round(r.width)] })`)

  return {
    // Pílula "VPN" na fileira da aba Note
    async 'vpn-pilula'() {
      console.log('== sem nenhuma VPN: a fileira fica como era (altura de referência)')
      await clearSent()
      await openNote(vpn([]))
      const base = await rect('[data-part="quick-toggles"]')
      const noVpnCols = await cols()
      console.log('  sem pílula:', ok(!(await has('[data-part="vpn-toggle"]'))), '| Avião, Hotspot, Projetar e Tailscale em 1 coluna cada:', JSON.stringify(noVpnCols), ok(noVpnCols.map((c) => c[0]).join() === 'airplane-toggle,hotspot-toggle,display-toggle,tailscale-toggle' && noVpnCols.every((c) => c[2] === noVpnCols[0][2])), '| altura da fileira:', Math.round(base.h))
      const watch = await sent('vpnWatch')
      console.log('  vpnWatch ligado ao abrir a aba:', JSON.stringify(watch.map((m) => m.on)), ok(watch.length === 1 && watch[0].on === true))

      console.log('== FortiClient e OpenVPN desligados')
      await host(vpn([forti('off'), open('off')])); await sleep(300)
      let r = await readPill()
      console.log('  pílula:', JSON.stringify([r.text, r.on, r.h, r.w]), ok(r && r.text === 'VPNDesligada' && !r.on && r.h >= 30 && r.h <= 40))
      const three = await cols()
      console.log('  Avião, Hotspot, Projetar / Tailscale, VPN: 5 pílulas, todas com a largura de 1 das 3 colunas:', JSON.stringify(three), ok(three.map((c) => c[0]).join() === 'airplane-toggle,hotspot-toggle,display-toggle,tailscale-toggle,vpn-toggle' && three.every((c) => Math.abs(c[2] - three[0][2]) <= 1) && three[3][1] === three[0][1] && three[4][1] === three[1][1]), '| à direita do cartão:', ok(r.right <= r.rowRight))
      console.log('  a pílula inteira abre a tela (sem aria-haspopup nem aria-pressed) e leva a seta dentro:', JSON.stringify([r.popup, r.pressed, r.arrow]), ok(r.popup === null && r.pressed === null && r.arrow))
      console.log('  detalhe truncado na coluna de ~114 px (2ª linha da pílula; "Desligada" cabe, nomes compridos cortam com reticências):', JSON.stringify(r.out))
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

      console.log('== sem Tailscale: a VPN ocupa o lugar dele (a largura da coluna não muda)')
      await host({ type: 'capabilities', ...CAPS, caps: { ...CAPS.caps, tailscale: false } }); await sleep(300)
      r = await readPill()
      const two = await cols()
      console.log('  a VPN ocupa o lugar do Tailscale (1ª coluna da 2ª fileira), colunas iguais às de antes:', JSON.stringify(two), ok(r && two.map((c) => c[0]).join() === 'airplane-toggle,hotspot-toggle,display-toggle,vpn-toggle' && two.every((c) => c[2] === three[0][2]) && two[3][1] === three[3][1]), JSON.stringify([r.text, r.w, r.out]))
      await shot('vpn-5-pilula-sozinha', 340)

      console.log('== leitura indisponível: a pílula some')
      await host({ type: 'capabilities', ...CAPS }); await sleep(200)
      await host({ type: 'vpn', available: false, reason: 'error', items: [] }); await sleep(250)
      console.log('  sem pílula e o Tailscale continua na 2ª fileira:', ok(!(await has('[data-part="vpn-toggle"]')) && (await has('[data-part="tailscale-toggle"]')) && (await cols()).length === 4))
    },

    // A tela de VPNs: 12 perfis do OpenVPN e 2 conexões do FortiClient em 760 x 310
    async 'vpn-tela'() {
      console.log('== FortiClient (2 conexões) e OpenVPN (12 perfis), tudo desligado')
      await clearSent()
      await openVpnView(vpn([formiApp('off'), openActive('off')], [...openConns(), ...fortiConns()]))
      console.log('  a tela abriu e a fileira de pílulas saiu:', ok((await has('[data-part="vpn-view"]')) && !(await has('[data-part="quick-toggles"]'))))
      console.log('  sem folha por cima:', ok(!(await has('[data-panel-sheet]'))))
      const ov = await rows('openvpn')
      const fc = await rows('fortinet')
      console.log('  OpenVPN: 12 linhas, ordenadas por nome, sem botão de ligar:', ov.length, ok(ov.length === 12 && !(await has('[data-part="vpn-group"][data-client="openvpn"] button'))))
      console.log('  FortiClient: 2 linhas com o tipo SSL e IPsec:', JSON.stringify(fc), ok(fc.length === 2 && fc.some((l) => l.includes('SSL · Desconectada')) && fc.some((l) => l.includes('IPsec · Desconectada'))))
      const text = await viewText()
      console.log('  cabeçalho "VPNs" e resumo "Nenhuma ligada":', ok(text.startsWith('VPNs') && text.includes('Nenhuma ligada')))
      const cards = await evaluate(`[...document.querySelectorAll('[data-part="vpn-view"] section.card')].map((c) => { const r = c.getBoundingClientRect(); return [c.querySelector('[data-part="vpn-group"]').dataset.client, Math.round(r.x), Math.round(r.width)] })`)
      console.log('  dois cartões: FortiClient à esquerda (1fr) e OpenVPN à direita (1,4fr):', JSON.stringify(cards), ok(cards.length === 2 && cards[0][0] === 'fortinet' && cards[1][0] === 'openvpn' && cards[1][2] > cards[0][2]))
      console.log('  busca visível (12 perfis, mais que 6):', ok(await has('[data-part="vpn-search"] input')))
      console.log('  nada passa do cartão nem do cabeçalho:', JSON.stringify(await fits('[data-part="vpn-view"]')), ok((await fits('[data-part="vpn-view"]')).length === 0))
      const scroll = await evaluate(`(() => { const l = document.querySelector('[data-part="vpn-group"][data-client="openvpn"]').closest('.notch-scroll'); return [Math.round(l.clientHeight), Math.round(l.scrollHeight)] })()`)
      console.log('  o cartão do OpenVPN rola (12 linhas):', JSON.stringify(scroll), ok(scroll[1] > scroll[0]))
      console.log('  vpnWatch ligado e nenhum pedido de ligar:', JSON.stringify((await sent('vpnWatch')).map((m) => m.on)), ok((await sent('vpnWatch')).some((m) => m.on === true) && (await sent('vpnConnect')).length === 0))
      await shot('vpn-9-tela', 340)

      console.log('== "Abrir no FortiClient ↗"')
      await clearSent()
      await press('[data-part="vpn-open-app"]')
      const opened = await sent('vpnOpenApp')
      console.log('  manda vpnOpenApp só com o id do cliente (nunca o nome):', JSON.stringify(opened), ok(opened.length === 1 && opened[0].id === 'v1' && Object.keys(opened[0]).sort().join() === 'id,type'))
      console.log('  o OpenVPN não tem o botão:', ok(!(await has('[data-part="vpn-group"][data-client="openvpn"] [data-part="vpn-open-app"]'))))

      console.log('== FortiClient ligado com 2 conexões: não sabe qual; com 1 só: aquela')
      await host(vpn([formiApp('on'), openActive('off')], [...openConns(), ...fortiConns('unknown')])); await sleep(300)
      let fl = await rows('fortinet')
      console.log('  "Uma delas está ligada (veja no app)":', JSON.stringify(fl), ok(fl.length === 2 && fl.every((l) => l.includes('Uma delas está ligada'))))
      console.log('  resumo "1 ligada":', ok((await viewText()).includes('1 ligada')))
      await shot('vpn-10-tela-uma-delas', 340)
      await host(vpn([formiApp('on'), openActive('off')], [...openConns(), conn(20, 'v1', 'SENTINELA-SSL', 'ssl', 'on')])); await sleep(300)
      fl = await rows('fortinet')
      console.log('  uma conexão só ligada:', JSON.stringify(fl), ok(fl.length === 1 && fl[0].includes('SSL · Conectada')))
    },

    // Um grupo só: um cartão na largura toda, linhas em duas colunas
    async 'vpn-tela-um-grupo'() {
      console.log('== só o OpenVPN (5 perfis): um cartão e linhas em duas colunas')
      await openVpnView(vpn([openActive('off', 5)], openConns().slice(0, 5)))
      const cards = await evaluate(`[...document.querySelectorAll('[data-part="vpn-view"] section.card')].map((c) => Math.round(c.getBoundingClientRect().width))`)
      const list = await evaluate(`getComputedStyle(document.querySelector('[data-part="vpn-list"]')).gridTemplateColumns.split(' ').length`)
      console.log('  um cartão:', JSON.stringify(cards), ok(cards.length === 1), '| duas colunas de linhas:', list, ok(list === 2))
      console.log('  sem busca (5 perfis, até 6):', ok(!(await has('[data-part="vpn-search"]'))))
      console.log('  nada passa do cartão:', JSON.stringify(await fits('[data-part="vpn-view"]')), ok((await fits('[data-part="vpn-view"]')).length === 0))
      await shot('vpn-11-tela-um-grupo', 340)
      console.log('== FortiClient sem conexão salva e OpenVPN com perfis')
      await host(vpn([formiApp('off'), openActive('off', 5)], openConns().slice(0, 5))); await sleep(300)
      console.log('  "Nenhuma conexão salva." no FortiClient:', ok((await viewText()).includes('Nenhuma conexão salva.')))
      console.log('== um WireGuard junto: uma linha só dele no cartão da esquerda')
      await host(vpn([formiApp('off'), openActive('off', 5), wire(1, 'on')], openConns().slice(0, 5))); await sleep(300)
      const wg = await rows('wireguard')
      console.log('  linha do WireGuard ligada:', JSON.stringify(wg), ok(wg.length === 1 && wg[0].includes('Conectada')))
      await shot('vpn-12-tela-wireguard', 340)
    },

    // Busca: filtra sem diferença de maiúscula e acento; Esc limpa e solta o foco
    async 'vpn-busca'() {
      console.log('== busca')
      await openVpnView(vpn([formiApp('off'), openActive('off')], [...openConns(), ...fortiConns()]))
      await clearSent()
      await press('[data-part="vpn-search"] input')
      await call('Input.insertText', { text: 'ESCRITORIO' }); await sleep(300)
      let ov = await rows('openvpn')
      console.log('  "ESCRITORIO" acha "Escritório Matriz":', JSON.stringify(ov), ok(ov.length === 1 && ov[0].startsWith('Escritório Matriz')))
      console.log('  o teclado do host liga ao focar:', JSON.stringify((await sent('keyboard')).map((m) => m.on)), ok((await sent('keyboard')).some((m) => m.on === true)))
      await evaluate(`(() => { const i = document.querySelector('[data-part="vpn-search"] input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'cliente-aca'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`); await sleep(300)
      ov = await rows('openvpn')
      console.log('  "cliente-aca" acha "cliente-ação":', JSON.stringify(ov), ok(ov.length === 1 && ov[0].startsWith('cliente-ação')))
      await evaluate(`(() => { const i = document.querySelector('[data-part="vpn-search"] input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'zzz'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`); await sleep(300)
      console.log('  sem resultado: "Nada com esse nome.":', ok((await viewText()).includes('Nada com esse nome.')))
      await shot('vpn-13-busca-vazia', 340)
      await esc()
      const after = await evaluate(`({ value: document.querySelector('[data-part="vpn-search"] input').value, focused: document.activeElement?.tagName === 'INPUT', view: !!document.querySelector('[data-part="vpn-view"]') })`)
      console.log('  Esc no campo limpa a busca, solta o foco e fica na tela:', JSON.stringify(after), ok(after.value === '' && !after.focused && after.view && (await rows('openvpn')).length === 12))
    },

    // Celular vendo a tela: nomes viram "Conexão N" e a busca some; nada de SENTINELA no DOM
    async 'vpn-mascara'() {
      console.log('== com o celular vendo a tela')
      await openVpnView(vpn([formiApp('off'), openActive('off')], [...openConns(), ...fortiConns()]))
      console.log('  sem a máscara os nomes aparecem (controle):', ok((await viewText()).includes('SENTINELA-A')))
      await host(SHARE_ON); await sleep(400)
      const html = await evaluate(`document.documentElement.innerHTML + ' ' + document.documentElement.innerText + ' ' + [...document.querySelectorAll('[title]')].map((e) => e.title).join(' ')`)
      console.log('  nenhum nome no DOM (texto, atributos e dicas):', ok(!/SENTINELA|Escritório|filial|homologação/.test(html)))
      const ov = await rows('openvpn')
      console.log('  linhas "Conexão N":', JSON.stringify(ov.slice(0, 3)), ok(ov.length === 12 && ov.every((l) => l.startsWith('Conexão '))))
      console.log('  aviso "Nomes ocultos enquanto o celular vê a tela" e sem busca:', ok((await viewText()).includes('Nomes ocultos enquanto o celular vê a tela') && !(await has('[data-part="vpn-search"]'))))
      await shot('vpn-14-mascara', 340)
      console.log('== a pílula também não diz o nome (FortiClient ligado com uma conexão só)')
      await host(vpn([formiApp('on'), openActive('off')], [...openConns(), conn(20, 'v1', 'SENTINELA-SSL', 'ssl', 'on')])); await sleep(300)
      await press('[data-part="vpn-view"] button')   // ‹ VPNs
      await sleep(300)
      const pill = await readPill()
      console.log('  pílula:', JSON.stringify(pill && pill.text), ok(pill && pill.text.includes('Conexão ') && !pill.text.includes('SENTINELA')))
      await host(SHARE_OFF); await sleep(400)
      const back = await readPill()
      console.log('  sem o celular vendo, a pílula diz o nome da conexão ligada:', JSON.stringify(back && back.text), ok(back && back.text.includes('SENTINELA-SSL')))
      await shot('vpn-15-pilula-nome', 340)
    },

    // A pílula abre a tela (sem folha), e o vpnWatch fica ligado
    async 'vpn-pilula-abre-tela'() {
      console.log('== apertar a pílula')
      await clearSent()
      await openNote(vpn([formiApp('off'), openActive('off')], [...openConns(), ...fortiConns()]))
      await press('[data-part="vpn-toggle"] > button')
      console.log('  abre a tela de VPNs, sem folha e sem aria-haspopup:', ok((await has('[data-part="vpn-view"]')) && !(await has('[data-panel-sheet]'))))
      const watch = await sent('vpnWatch')
      console.log('  vpnWatch termina ligado (a pílula desmonta e a tela assina):', JSON.stringify(watch.map((m) => m.on)), ok(watch.length > 0 && watch[watch.length - 1].on === true))
      console.log('  nunca liga nem desliga nada:', ok((await sent('vpnConnect')).length === 0 && (await sent('vpnDisconnect')).length === 0))
    },

    // ‹ e Esc voltam para a aba Controle
    async 'vpn-voltar'() {
      console.log('== voltar')
      await openVpnView(vpn([formiApp('off'), openActive('off')], [...openConns(), ...fortiConns()]))
      await press('[data-part="vpn-view"] button')
      console.log('  ‹ VPNs volta para a fileira de pílulas:', ok(!(await has('[data-part="vpn-view"]')) && (await has('[data-part="vpn-toggle"]'))))
      await press('[data-part="vpn-toggle"] > button')
      await esc()
      console.log('  Esc volta (o notch continua aberto):', ok(!(await has('[data-part="vpn-view"]')) && (await has('[data-part="vpn-toggle"]'))))
      await clearSent()
      await press('[data-part="vpn-toggle"] > button'); await press('[data-part="vpn-view"] button')
      await sleep(200)
      console.log('  sair da tela e voltar mantém o vigia ligado no fim:', JSON.stringify((await sent('vpnWatch')).map((m) => m.on)), ok((await sent('vpnWatch')).length === 0 || (await sent('vpnWatch')).at(-1).on === true))
    },

    // Sem VPN: a pílula não aparece; com a leitura que falha a tela avisa
    async 'vpn-tela-vazia'() {
      console.log('== a tela aberta e as VPNs somem')
      await openVpnView(vpn([formiApp('off'), openActive('off')], [...openConns(), ...fortiConns()]))
      await host(vpn([])); await sleep(300)
      console.log('  "Nenhuma VPN neste computador.":', ok((await viewText()).includes('Nenhuma VPN neste computador.')))
      await shot('vpn-16-tela-vazia', 340)
      await host({ type: 'vpn', available: false, reason: 'error', items: [], connections: [] }); await sleep(300)
      console.log('  leitura que falha: "Não consegui ler as VPNs agora.":', ok((await viewText()).includes('Não consegui ler as VPNs agora.')))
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

    // Parte 3: ligar, cancelar e desligar um perfil do OpenVPN (o host manda só o estado; a interface manda só o id)
    async 'vpn-ligando'() {
      console.log('== OpenVPN com o GUI: cada perfil tem o botão Conectar; o FortiClient não')
      await openVpnView(vpn([formiApp('off'), openToggle('off')], [...toggleConns(), ...fortiConns()]))
      const target = OPEN_NAMES[1]
      console.log('  botões de', target, ':', JSON.stringify(await rowButtons(target)), ok((await rowButtons(target))?.join() === 'Conectar'))
      console.log('  linha do FortiClient sem botão de liga/desliga:', ok((await evaluate(`document.querySelectorAll('[data-part="vpn-group"][data-client="fortinet"] [data-part="vpn-action"]').length`)) === 0))
      console.log('  sem "Desligar todas" com nada ligado:', ok(!(await has('[data-part="vpn-disconnect-all"]'))))
      await shot('vpn-20-ligar-botoes', 340)

      console.log('== Conectar: a interface manda só o id da conexão')
      await clearSent()
      await pressRowButton(target, 'Conectar')
      const sentConnect = await sent('vpnConnect')
      const id = toggleConns()[1].id
      console.log('  vpnConnect:', JSON.stringify(sentConnect), ok(sentConnect.length === 1 && sentConnect[0].id === id && Object.keys(sentConnect[0]).sort().join() === 'id,type'))

      console.log('== o host diz "conectando": spinner, segundos, Cancelar; os outros Conectar ficam desativados')
      await host(vpn([formiApp('off'), openToggle('connecting')], [...toggleConns({ [target]: { state: 'connecting' } }), ...fortiConns()])); await sleep(2300)
      const txt = await viewText()
      console.log('  "Conectando… N s" na linha:', ok(/Conectando… \d s/.test(txt)))
      console.log('  botões da linha:', JSON.stringify(await rowButtons(target)), ok((await rowButtons(target))?.join() === 'Cancelar'))
      console.log('  outro perfil:', JSON.stringify(await rowButtons(OPEN_NAMES[2])), ok((await rowButtons(OPEN_NAMES[2]))?.join() === 'Conectar (desativado)'))
      await shot('vpn-21-ligando', 340)
      await clearSent()
      await pressRowButton(target, 'Cancelar')
      const cancel = await sent('vpnCancel')
      console.log('  Cancelar manda vpnCancel só com o id:', JSON.stringify(cancel), ok(cancel.length === 1 && cancel[0].id === id))

      console.log('== ligada: o botão vira Desconectar; "Desligar todas" e o resumo aparecem no cabeçalho')
      await host(vpn([formiApp('off'), openToggle('on')], [...toggleConns({ [target]: { state: 'on', last: true } }), ...fortiConns()])); await sleep(300)
      console.log('  botões:', JSON.stringify(await rowButtons(target)), ok((await rowButtons(target))?.join() === 'Desconectar'))
      console.log('  cabeçalho "1 ligada":', ok(/1 ligada/.test(await viewText())), '| "Desligar todas":', ok(await has('[data-part="vpn-disconnect-all"]')))
      await shot('vpn-22-ligada', 340)
      await clearSent()
      await pressRowButton(target, 'Desconectar')
      const off = await sent('vpnDisconnect')
      console.log('  Desconectar manda vpnDisconnect só com o id da conexão:', JSON.stringify(off), ok(off.length === 1 && off[0].id === id))

      console.log('== desconectando: sem botão na linha')
      await host(vpn([formiApp('off'), openToggle('on', { state: 'disconnecting' })], [...toggleConns({ [target]: { state: 'disconnecting' } }), ...fortiConns()])); await sleep(300)
      console.log('  botões:', JSON.stringify(await rowButtons(target)), ok((await rowButtons(target))?.length === 0))
      console.log('  texto "Desconectando…":', ok((await viewText()).includes('Desconectando…')))

      console.log('== a pílula (voltar para a aba Note): "Conectando…" com spinner')
      await host(vpn([formiApp('off'), openToggle('connecting')], toggleConns({ [target]: { state: 'connecting' } }))); await sleep(250)
      await press('[data-part="vpn-view"] button'); await sleep(300)
      const pill = await readPill()
      console.log('  pílula:', JSON.stringify(pill?.text), ok(pill && pill.text.includes('Conectando…')), '| gira:', ok(await has('[data-part="vpn-toggle"] svg.animate-spin')))
    },

    // Parte 3: falhas do liga/desliga ficam na linha por ~15 s, com "Tentar de novo"
    async 'vpn-prazo'() {
      const [a, b, c] = OPEN_NAMES
      console.log('== passou de 45 s: timeout e waitingApp na linha, com Tentar de novo')
      await openVpnView(vpn([formiApp('off'), openToggle('off')], [...toggleConns({ [a]: { error: 'timeout' }, [b]: { error: 'waitingApp' }, [c]: { error: 'failed' } }), ...fortiConns()]))
      const txt = await viewText()
      console.log('  "Sem resposta; tente de novo.":', ok(txt.includes('Sem resposta; tente de novo.')), '| "Esperando a janela do app.":', ok(txt.includes('Esperando a janela do app.')), '| "Não deu certo; tente de novo.":', ok(txt.includes('Não deu certo; tente de novo.')))
      console.log('  botões:', JSON.stringify(await rowButtons(a)), ok((await rowButtons(a))?.join() === 'Tentar de novo'))
      console.log('  falha sem truncar e sem passar do cartão:', JSON.stringify(await fits('[data-part="vpn-view"]')), ok((await fits('[data-part="vpn-view"]')).length === 0))
      await shot('vpn-23-prazo', 340)
      await clearSent()
      await pressRowButton(a, 'Tentar de novo')
      const again = await sent('vpnConnect')
      console.log('  Tentar de novo manda vpnConnect:', JSON.stringify(again), ok(again.length === 1 && again[0].id === toggleConns()[0].id))
      console.log('== a falha some quando o host para de mandar')
      await host(vpn([formiApp('off'), openToggle('off')], [...toggleConns(), ...fortiConns()])); await sleep(300)
      console.log('  sem texto de falha:', ok(!(await viewText()).includes('tente de novo')))
      console.log('== app do OpenVPN sumiu: appMissing sem Tentar de novo')
      await host(vpn([formiApp('off'), openToggle('off')], toggleConns({ [a]: { error: 'appMissing' } }))); await sleep(300)
      console.log('  texto:', ok((await viewText()).includes('O app da VPN não foi encontrado.')), '| botões:', JSON.stringify(await rowButtons(a)), ok((await rowButtons(a))?.join() === 'Conectar'))
    },

    // Parte 3: placa do OpenVPN ligada por fora do notch ("1 fora do notch") e "Desligar todas"
    async 'vpn-fora-do-notch'() {
      console.log('== uma placa ligada e nenhum perfil identificado')
      await openVpnView(vpn([formiApp('off'), openToggle('on', { untracked: 1 })], [...toggleConns(), ...fortiConns()]))
      const txt = await viewText()
      console.log('  cabeçalho "1 fora do notch":', ok(/1 fora do notch/.test(txt)), '| nenhuma linha ligada:', ok((await evaluate(`document.querySelectorAll('[data-part="vpn-conn"][data-state="on"]').length`)) === 0))
      console.log('  "Desligar todas" no cabeçalho:', ok(await has('[data-part="vpn-disconnect-all"]')))
      console.log('  cabeçalho sem truncar:', JSON.stringify(await fits('[data-part="vpn-view"]')), ok((await fits('[data-part="vpn-view"]')).length === 0))
      await shot('vpn-24-fora-do-notch', 340)
      await clearSent()
      await press('[data-part="vpn-disconnect-all"]')
      const all = await sent('vpnDisconnect')
      console.log('  Desligar todas manda vpnDisconnect com o id do cliente:', JSON.stringify(all), ok(all.length === 1 && all[0].id === 'v2'))
      console.log('== com o celular vendo a tela: nomes escondidos e nenhum aparece no DOM')
      await host(SHARE_ON); await sleep(300)
      const html = await evaluate('document.body.innerHTML')
      console.log('  sem SENTINELA no DOM:', ok(!html.includes('SENTINELA')), '| botões continuam:', ok(await has('[data-part="vpn-disconnect-all"]')))
      await host(SHARE_OFF)
    },
  }

}
