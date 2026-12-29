// Conexões › VPNs (partes 1 e 2: ver o FortiClient e o OpenVPN e a tela com todas as conexões): leitura da mensagem do host, textos da tela e da pílula,
// busca, máscara de nomes e as amarras entre as peças (capacidade, mensagens, espelho do celular, telas, host, Linux). Rodar (em notch2/ui): node --test tools/testes/vpn.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const v = await import('../../src/lib/vpn.ts')
const caps = await import('../../src/lib/capabilities.ts')
const remote = await import('../../src/lib/remote.ts')
const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const read = (p) => readFileSync(here(p), 'utf8')

const item = (over = {}) => ({ id: 'v1', name: 'FortiClient', kind: 'fortinet', state: 'off', control: 'none', error: null, ...over })

test('parseVpnMessage: a mensagem do host vira a lista limpa', () => {
  const raw = {
    available: true,
    reason: null,
    items: [item({ id: 'v1', name: 'FortiClient', kind: 'fortinet', state: 'on' }), item({ id: 'v2', name: 'OpenVPN', kind: 'openvpn', state: 'off', profiles: 7 })],
  }
  const info = v.parseVpnMessage(raw)
  assert.equal(info.available, true)
  assert.equal(info.reason, null)
  assert.deepEqual(info.items.map((i) => [i.id, i.name, i.kind, i.state, i.control, i.error, i.profiles]), [['v1', 'FortiClient', 'fortinet', 'on', 'none', null, undefined], ['v2', 'OpenVPN', 'openvpn', 'off', 'none', null, 7]])
})

test('parseVpnMessage: lixo, tipos desconhecidos e campos a mais são descartados', () => {
  assert.deepEqual(v.parseVpnMessage({}), v.EMPTY_VPN)
  assert.deepEqual(v.parseVpnMessage({ available: 'sim', items: [item()] }), { available: false, reason: null, items: [], connections: [] }, 'available tem de ser true')
  assert.deepEqual(v.parseVpnMessage({ available: false, reason: 'error', items: [item()] }), { available: false, reason: 'error', items: [], connections: [] })
  assert.equal(v.parseVpnMessage({ available: false, reason: 'noManager' }).reason, 'noManager')
  assert.equal(v.parseVpnMessage({ available: false, reason: 'qualquer' }).reason, null)
  assert.deepEqual(v.parseVpnMessage({ available: true, items: 'texto' }).items, [])
  assert.deepEqual(v.parseVpnMessage({ available: true, items: [null, 3, 'x', [], {}] }).items, [])
  // id fora do formato ou nome vazio: a linha some
  const dropped = v.parseVpnMessage({ available: true, items: [item({ id: 'x1' }), item({ id: 'v12345' }), item({ id: 7 }), item({ id: 'v3', name: '   ' }), item({ id: 'v4', name: 7 }), item({ id: 'v5' })] })
  assert.deepEqual(dropped.items.map((i) => i.id), ['v5'])
  // tipo e estado fora da lista viram "other" e "off"; control é none, app ou toggle e error é sempre null
  const odd = v.parseVpnMessage({ available: true, items: [item({ kind: 'windows', state: 'quebrada', control: 'toggle', error: 'failed' })] }).items[0]
  assert.deepEqual([odd.kind, odd.state, odd.control, odd.error], ['other', 'off', 'toggle', null])
  assert.equal(v.parseVpnMessage({ available: true, items: [item({ control: 'app' })] }).items[0].control, 'app')
  assert.equal(v.parseVpnMessage({ available: true, items: [item({ control: 'qualquer' })] }).items[0].control, 'none')
  // campos desconhecidos (servidor, usuário) nunca passam para o estado
  const dirty = v.parseVpnMessage({ available: true, items: [{ ...item(), server: 'vpn.exemplo.invalid', user: 'fulano', config: 'x' }] }).items[0]
  assert.deepEqual(Object.keys(dirty).sort(), ['control', 'error', 'id', 'kind', 'name', 'state'])
})

test('parseVpnMessage: nome sem controle e até 60 caracteres; perfis só no OpenVPN, número inteiro e não negativo', () => {
  const name = v.parseVpnMessage({ available: true, items: [item({ name: `\u0000 a\tb\nc ${'x'.repeat(100)}` })] }).items[0].name
  assert.equal(/[\u0000-\u001f]/.test(name), false)
  assert.ok(name.length <= 60 && name.startsWith('abc'))
  const profiles = (kind, value) => v.parseVpnMessage({ available: true, items: [item({ kind, profiles: value })] }).items[0].profiles
  assert.equal(profiles('openvpn', 3), 3)
  assert.equal(profiles('openvpn', 0), 0)
  for (const bad of [-1, 1.5, '4', null, NaN]) assert.equal(profiles('openvpn', bad), undefined, String(bad))
  assert.equal(profiles('fortinet', 3), undefined, 'só o OpenVPN tem perfis')
  assert.equal(profiles('openvpn', 100000), 999)
})

test('parseVpnMessage: no máximo 20 linhas', () => {
  const items = Array.from({ length: 30 }, (_, i) => item({ id: `v${i + 1}`, name: `túnel ${i + 1}`, kind: 'wireguard' }))
  assert.equal(v.parseVpnMessage({ available: true, items }).items.length, 20)
})

test('describeVpn: estado, subtítulo "<tipo> · <N perfis> · <estado>" (tipo só se diferente do nome) e a dica', () => {
  const view = (over) => v.describeVpn(item(over))
  assert.deepEqual([view({ state: 'on' }).label, view({ state: 'on' }).on, view({ state: 'on' }).busy], ['Conectada', true, false])
  assert.deepEqual([view({ state: 'off' }).label, view({ state: 'off' }).on, view({ state: 'off' }).busy], ['Desconectada', false, false])
  assert.deepEqual([view({ state: 'connecting' }).label, view({ state: 'connecting' }).on, view({ state: 'connecting' }).busy], ['Conectando…', false, true])
  assert.deepEqual([view({ state: 'disconnecting' }).label, view({ state: 'disconnecting' }).on, view({ state: 'disconnecting' }).busy], ['Desconectando…', true, true])
  assert.equal(view({ state: 'on' }).subtitle, 'Conectada', 'FortiClient: o tipo é igual ao nome')
  assert.equal(view({ id: 'v2', name: 'OpenVPN', kind: 'openvpn', state: 'off', profiles: 7 }).subtitle, '7 perfis · Desconectada')
  assert.equal(view({ id: 'v2', name: 'OpenVPN', kind: 'openvpn', state: 'on', profiles: 1 }).subtitle, '1 perfil · Conectada')
  assert.equal(view({ id: 'v2', name: 'OpenVPN', kind: 'openvpn', state: 'on', profiles: 0 }).subtitle, 'Conectada', 'sem perfis contados, não diz nada')
  assert.equal(view({ id: 'v3', name: 'trabalho', kind: 'wireguard', state: 'on' }).subtitle, 'WireGuard · Conectada')
  assert.equal(view({ id: 'v4', name: 'Túnel', kind: 'other', state: 'off' }).subtitle, 'Desconectada')
  assert.equal(view({ id: 'v5', name: 'meu-tunel', kind: 'other', state: 'off' }).subtitle, 'Túnel · Desconectada')
  assert.equal(view().hint, 'Controle pelo app da VPN')
  assert.equal(v.VPN_EMPTY_TEXT, 'Nenhuma VPN neste computador.')
  assert.equal(v.profilesText(1), '1 perfil')
  assert.equal(v.profilesText(2), '2 perfis')
})

test('vpnPillDetail e activeVpnCount: Desligada, o nome da única ligada ou N ligadas', () => {
  const on = (id, name) => item({ id, name, state: 'on' })
  const off = (id, name) => item({ id, name, state: 'off' })
  assert.equal(v.vpnPillDetail([]), 'Desligada')
  assert.equal(v.vpnPillDetail([off('v1', 'FortiClient'), off('v2', 'OpenVPN')]), 'Desligada')
  assert.equal(v.vpnPillDetail([on('v1', 'FortiClient'), off('v2', 'OpenVPN')]), 'FortiClient')
  assert.equal(v.vpnPillDetail([on('v1', 'FortiClient'), on('v2', 'OpenVPN')]), '2 ligadas')
  assert.equal(v.activeVpnCount([on('v1', 'a'), off('v2', 'b'), on('v3', 'c')]), 2)
  assert.equal(v.activeVpnCount([]), 0)
})

test('capacidade vpn: chave ausente vale "sim" (host antigo); false esconde; o celular nunca vê', () => {
  const base = { platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: {} }
  assert.equal(caps.can(base, 'vpn'), true)
  assert.equal(caps.can({ ...base, caps: { vpn: false } }, 'vpn'), false)
  assert.equal(remote.REMOTE_CAPS.vpn, 'off')
  assert.equal(remote.remoteCapabilities({ ...base, caps: { vpn: true } }).caps.vpn, false)
  // o Linux declara true desde a parte 6 (NetworkManager pelo D-Bus, vpn.js)
  assert.match(read('../../../linux/capabilities.js'), /vpn: true/)
})

test('espelho do celular: a lista de VPNs fica no PC e o celular não assina', () => {
  assert.equal(remote.MIRROR_KIND.vpn, 'skip')
  assert.equal(remote.RELAY_KIND.vpnWatch, 'drop')
  const mirror = read('../../../phone/mirror.js')
  const relay = read('../../../phone/relay.js')
  const hostMirror = read('../../../host/phone-mirror.ps1')
  for (const text of [mirror, relay, hostMirror]) assert.ok(!/\bvpn(Watch)?\b/.test(text), 'a ponte e o espelho do host não conhecem VPN')
})

test('o host e a interface falam as mesmas mensagens', () => {
  const messages = read('../../src/contracts/messages.ts')
  for (const m of ["type: 'vpn'", "type: 'vpnWatch'", "type: 'vpnOpenApp'"]) assert.ok(messages.includes(m), m)
  assert.match(messages, /connections: VpnConnection\[\]/)
  const hostMain = read('../../../host/notch2.ps1')
  assert.match(hostMain, /'vpnWatch'\s+\{ Invoke-VpnAction/)
  assert.match(hostMain, /'vpnOpenApp'\s+\{ Invoke-VpnAction/)
  assert.match(hostMain, /'vpn\.ps1'/)
  assert.match(hostMain, /'ready'\s+\{ Reset-VpnWatch/)
  assert.match(hostMain, /Stop-Vpn/)
  assert.match(read('../../../host/capabilities.ps1'), /vpn\s+=\s+\{ \$true \}/)
  // o contrato descreve as mensagens e a capacidade
  const contratos = read('../../../CONTRATOS.md')
  assert.match(contratos, /^\| `vpn` \| H->U \|/m)
  assert.match(contratos, /^\| `vpnWatch` \| U->H \|/m)
  assert.match(contratos, /^\| `vpnOpenApp` \| U->H \|/m)
  assert.match(contratos, /^\| `vpn` \| fixo `true` no Windows/m)
  assert.match(hostMain, /\{ \$_ -in 'vpnConnect', 'vpnDisconnect', 'vpnCancel' \} \{ Invoke-VpnAction/)
  for (const m of ["type: 'vpnConnect'", "type: 'vpnDisconnect'", "type: 'vpnCancel'"]) assert.ok(messages.includes(m), m)
  for (const t of ['vpnConnect', 'vpnDisconnect', 'vpnCancel']) assert.match(contratos, new RegExp('^\\| `' + t + '` \\| U->H \\|', 'm'))
  // o C# da leitura B (linha de comando do openvpn.exe) entra no bundle; sem leitura do RAS
  assert.match(read('../../../host/cs-bundle.ps1'), /'vpn\.cs'/)
})

test('o hook conta os assinantes e só manda vpnWatch, vpnOpenApp, vpnConnect, vpnDisconnect e vpnCancel (só com id, nunca nome)', () => {
  const hook = read('../../src/hooks/use-vpn.ts')
  assert.match(hook, /watchers\+\+ === 0\) send\(\{ type: 'vpnWatch', on: true \}\)/)
  assert.match(hook, /--watchers === 0\) send\(\{ type: 'vpnWatch', on: false \}\)/)
  assert.match(hook, /send\(\{ type: 'vpnOpenApp', id \}\)/)
  assert.match(hook, /send\(\{ type: 'vpnConnect', id \}\)/)
  assert.match(hook, /send\(\{ type: 'vpnDisconnect', id \}\)/)
  assert.match(hook, /send\(\{ type: 'vpnCancel', id \}\)/)
  assert.equal((hook.match(/send\(/g) ?? []).length, 6)
  assert.match(hook, /if \(!enabled\) return/, 'sem a capacidade não assina')
  assert.ok(!/vpnSet|vpnLogin/.test(hook + read('../../src/lib/vpn.ts') + read('../../src/components/vpn-list.tsx') + read('../../src/components/vpn-view.tsx')))
  for (const t of ['vpnOpenApp', 'vpnConnect', 'vpnDisconnect', 'vpnCancel']) assert.equal(remote.RELAY_KIND[t], 'drop', `o celular nunca manda ${t}`)
})

test('as telas: pílula abre a tela de VPNs (sem folha), só com a capacidade; a tela Rede não tem seção de VPN', () => {
  const network = read('../../src/components/network-view.tsx')
  assert.ok(!/vpn/i.test(network), 'a tela Rede não mostra VPN')
  const quick = read('../../src/components/quick-toggles.tsx')
  assert.match(quick, /useCan\('vpn'\)/)
  assert.match(quick, /useVpn\(canVpn\)/)
  const pillsHook = read('../../src/hooks/use-connection-pills.ts')
  assert.match(pillsHook, /const showVpn = canVpn && Boolean\(onOpenVpn\) && info\.available && info\.items\.length > 0/)
  assert.match(pillsHook, /quickPillIds\(\{ quick, tailscale: canTailscale, vpn: showVpn \}\)/)
  assert.equal(/col-span|narrow/.test(quick), false)
  assert.match(quick, /label="VPN"/)
  assert.match(quick, /part="vpn-toggle"/)
  // a pílula inteira abre a tela: sem folha, sem aria-haspopup e sem interruptor
  assert.match(quick, /opensScreen/)
  assert.equal(/PanelSheet title="VPNs"|VpnSheetBody|sheet === 'vpn'/.test(quick), false)
  assert.match(quick, /maskNames\(vpnRaw\)/, 'com o celular vendo a tela a pílula não diz o nome')
  const view = read('../../src/components/vpn-view.tsx')
  assert.match(view, /useScreenShare\(\)/)
  assert.match(view, /useTypingField\(onTyping\)/)
  assert.match(view, /event\.key !== 'Escape'/)
  assert.match(view, /SEARCH_ABOVE = 6/)
  assert.match(view, /grid-cols-\[1fr_1\.4fr\]/)
  // a tela nunca grava nome: nada de storage, log nem notificação
  assert.ok(!/localStorage|sessionStorage|console\.|pushNotice|indexedDB/.test(view + read('../../src/components/vpn-list.tsx') + read('../../src/lib/vpn.ts') + read('../../src/hooks/use-vpn.ts')))
  const list = read('../../src/components/vpn-list.tsx')
  assert.ok(!/role="switch"|Configurações/.test(list), 'as linhas não têm interruptor nem abrem configurações')
  // os botões mandam só o id da conexão (o nome nunca volta ao host)
  assert.match(view, /onConnect=\{\(\) => onConnect\(c\.id\)\}/)
  assert.match(view, /onDisconnect\(item\.id\)/)
  const note = read('../../src/components/note-tab.tsx')
  assert.match(note, /'vpn'/)
})

const conn = (over = {}) => ({ id: 'c1', client: 'v2', name: 'trabalho', type: 'ovpn', state: 'off', error: null, ...over })
const withConns = (connections, items = [item({ id: 'v1' }), item({ id: 'v2', name: 'OpenVPN', kind: 'openvpn', profiles: 3 })]) => v.parseVpnMessage({ available: true, items, connections })

test('parseVpnMessage: conexões válidas, com o cliente certo', () => {
  const info = withConns([conn(), conn({ id: 'c2', client: 'v1', name: 'filial', type: 'ipsec', state: 'unknown' }), conn({ id: 'c3', name: 'x', type: 'ssl', state: 'on', error: 'timeout' })])
  assert.deepEqual(info.connections.map((c) => [c.id, c.client, c.name, c.type, c.state, c.error]), [['c1', 'v2', 'trabalho', 'ovpn', 'off', null], ['c2', 'v1', 'filial', 'ipsec', 'unknown', null], ['c3', 'v2', 'x', 'ssl', 'on', 'timeout']])
})

test('parseVpnMessage: conexão com lixo some (id, cliente que não existe, tipo, nome) e campos a mais não passam', () => {
  const bad = [conn({ id: 'x1' }), conn({ id: 'c12345' }), conn({ id: 'c5', client: 'v9' }), conn({ id: 'c6', client: 3 }), conn({ id: 'c7', type: 'wireguard' }), conn({ id: 'c8', name: '   ' }), conn({ id: 'c9', name: 7 }), null, 3, 'x', []]
  assert.deepEqual(withConns(bad).connections, [])
  const odd = withConns([conn({ id: 'c1', state: 'quebrada', error: 'qualquer', server: 'vpn.exemplo.invalid', user: 'fulano' })]).connections[0]
  assert.deepEqual([odd.state, odd.error], ['off', null])
  assert.deepEqual(Object.keys(odd).sort(), ['client', 'error', 'id', 'name', 'state', 'type'])
  assert.deepEqual(v.parseVpnMessage({ available: true, items: [item({ id: 'v2' })], connections: 'texto' }).connections, [])
  const name = withConns([conn({ name: `\u0000 a\tb\nc ${'x'.repeat(100)}` })]).connections[0].name
  assert.equal(/[\u0000-\u001f]/.test(name), false)
  assert.ok(name.length <= 60 && name.startsWith('abc'))
})

test('parseVpnMessage: no máximo 40 conexões por cliente e 60 no total; item novo traz active (0 a 9) e control app', () => {
  const items = [item({ id: 'v1' }), item({ id: 'v2', name: 'OpenVPN', kind: 'openvpn' }), item({ id: 'v3', name: 'WireGuard', kind: 'wireguard' })]
  const many = (client, from, count) => Array.from({ length: count }, (_, i) => conn({ id: `c${from + i}`, client, name: `n${from + i}` }))
  assert.equal(withConns(many('v2', 1, 50), items).connections.length, 40)
  assert.equal(withConns([...many('v1', 1, 40), ...many('v2', 100, 40), ...many('v3', 200, 40)], items).connections.length, 60)
  const act = (value) => v.parseVpnMessage({ available: true, items: [item({ active: value, control: 'app' })] }).items[0]
  assert.equal(act(2).active, 2)
  assert.equal(act(40).active, 9)
  for (const bad of [-1, 1.5, '2', null]) assert.equal(act(bad).active, undefined, String(bad))
  assert.equal(act(1).control, 'app')
})

test('filterConnections: sem diferença de maiúscula nem de acento; vazio = tudo', () => {
  const list = [conn({ id: 'c1', name: 'Escritório Matriz' }), conn({ id: 'c2', name: 'filial-SP' }), conn({ id: 'c3', name: 'cliente_ação' })]
  assert.deepEqual(v.filterConnections(list, '').map((c) => c.id), ['c1', 'c2', 'c3'])
  assert.deepEqual(v.filterConnections(list, '   ').map((c) => c.id), ['c1', 'c2', 'c3'])
  assert.deepEqual(v.filterConnections(list, 'escritorio').map((c) => c.id), ['c1'])
  assert.deepEqual(v.filterConnections(list, 'ESCRITÓRIO m').map((c) => c.id), ['c1'])
  assert.deepEqual(v.filterConnections(list, 'acao').map((c) => c.id), ['c3'])
  assert.deepEqual(v.filterConnections(list, 'sp').map((c) => c.id), ['c2'])
  assert.deepEqual(v.filterConnections(list, 'nada'), [])
})

test('sortConnections: ligadas e trocando primeiro, depois por nome (pt-BR)', () => {
  const list = [conn({ id: 'c1', name: 'zeta' }), conn({ id: 'c2', name: 'Alfa' }), conn({ id: 'c3', name: 'meio', state: 'on' }), conn({ id: 'c4', name: 'beta', state: 'connecting' }), conn({ id: 'c5', name: 'ágata' })]
  assert.deepEqual(v.sortConnections(list).map((c) => c.id), ['c4', 'c3', 'c5', 'c2', 'c1'])
})

test('maskNames: conexões e túneis viram "Conexão N"; os clientes de nome fixo ficam; nada vaza', () => {
  const info = v.parseVpnMessage({
    available: true,
    items: [item({ id: 'v1', name: 'FortiClient' }), item({ id: 'v2', name: 'OpenVPN', kind: 'openvpn' }), item({ id: 'v3', name: 'SENTINELA-TUNEL', kind: 'wireguard' }), item({ id: 'v4', name: 'NordVPN', kind: 'wireguard' })],
    connections: [conn({ id: 'c1', client: 'v1', name: 'SENTINELA-A', type: 'ssl' }), conn({ id: 'c2', client: 'v2', name: 'SENTINELA-B' })],
  })
  const masked = v.maskNames(info)
  assert.deepEqual(masked.items.map((i) => i.name), ['FortiClient', 'OpenVPN', 'Conexão 1', 'NordVPN'])
  assert.deepEqual(masked.connections.map((c) => c.name), ['Conexão 2', 'Conexão 3'])
  assert.equal(JSON.stringify(masked).includes('SENTINELA'), false)
  assert.equal(JSON.stringify(info).includes('SENTINELA-A'), true, 'o original não muda')
  assert.deepEqual(masked.connections.map((c) => [c.id, c.client, c.state]), info.connections.map((c) => [c.id, c.client, c.state]))
})

test('describeConnection: estado, tipo e erro de cada conexão', () => {
  const view = (over) => v.describeConnection(conn(over))
  assert.deepEqual([view({ state: 'on' }).label, view({ state: 'on' }).on, view({ state: 'on' }).busy], ['Conectada', true, false])
  assert.deepEqual([view({ state: 'off' }).label, view({ state: 'off' }).on], ['Desconectada', false])
  assert.deepEqual([view({ state: 'connecting' }).label, view({ state: 'connecting' }).busy, view({ state: 'connecting' }).on], ['Conectando…', true, false])
  assert.deepEqual([view({ state: 'disconnecting' }).label, view({ state: 'disconnecting' }).busy, view({ state: 'disconnecting' }).on], ['Desconectando…', true, true])
  assert.deepEqual([view({ state: 'unknown' }).label, view({ state: 'unknown' }).unknown, view({ state: 'unknown' }).on], ['Uma delas está ligada (veja no app)', true, false])
  assert.equal(view({ type: 'ovpn', state: 'off' }).subtitle, 'Desconectada', 'o OpenVPN não tem tipo')
  assert.equal(view({ type: 'ssl', state: 'on' }).subtitle, 'SSL · Conectada')
  assert.equal(view({ type: 'ipsec', state: 'off' }).subtitle, 'IPsec · Desconectada')
  assert.equal(view().error, null)
  assert.equal(view({ error: 'timeout' }).error, 'Sem resposta; tente de novo.')
  assert.equal(view({ error: 'waitingApp' }).error, 'Esperando a janela do app.')
  assert.equal(view({ error: 'failed' }).error, 'Não deu certo; tente de novo.')
  assert.equal(view({ error: 'appMissing' }).error, 'O app da VPN não foi encontrado.')
  assert.equal(view({ error: 'pickFailed' }).error, 'Abri o FortiClient; escolha a conexão lá.')
})

test('vpnPillDetail com conexões: o nome do perfil quando o notch sabe qual é; senão o do cliente', () => {
  const clients = [item({ id: 'v1', name: 'FortiClient', state: 'on' }), item({ id: 'v2', name: 'OpenVPN', kind: 'openvpn', state: 'off' })]
  const one = [conn({ id: 'c1', client: 'v1', name: 'trabalho', type: 'ssl', state: 'on' }), conn({ id: 'c2', client: 'v1', name: 'filial', type: 'ssl', state: 'off' })]
  assert.equal(v.vpnPillDetail(clients, one), 'trabalho')
  assert.equal(v.vpnPillDetail(clients, [conn({ id: 'c1', client: 'v1', state: 'unknown' })]), 'FortiClient', 'não sabe qual: o nome do cliente')
  assert.equal(v.vpnPillDetail(clients, []), 'FortiClient')
  assert.equal(v.vpnPillDetail([item({ id: 'v1', state: 'off' })], one), 'Desligada')
  assert.equal(v.vpnPillDetail([...clients.map((c) => ({ ...c, state: 'on' }))], one), '2 ligadas')
  assert.equal(v.vpnPillDetail(clients), 'FortiClient', 'sem a lista de conexões (como na parte 1)')
  // com o celular vendo a tela: o nome da conexão nunca aparece
  const masked = v.maskNames({ available: true, reason: null, items: clients, connections: one })
  assert.equal(v.vpnPillDetail(masked.items, masked.connections), 'Conexão 1')
  assert.equal(v.vpnSummary(clients), '1 ligada')
  assert.equal(v.vpnSummary([]), 'Nenhuma ligada')
  assert.equal(v.vpnSummary(clients.map((c) => ({ ...c, state: 'on' }))), '2 ligadas')
})

test('parseVpnMessage: toggle, untracked e last passam; lixo some', () => {
  const info = withConns(
    [conn({ id: 'c1', last: true }), conn({ id: 'c2', name: 'outro', last: 'sim' }), conn({ id: 'c3', name: 'x', state: 'connecting', error: 'waitingApp' })],
    [item({ id: 'v1', name: 'OpenVPN', kind: 'openvpn', control: 'toggle', untracked: 2 }), item({ id: 'v2', name: 'FortiClient', control: 'app', untracked: 3 })],
  )
  assert.deepEqual(info.items.map((i) => [i.control, i.untracked]), [['toggle', 2], ['app', undefined]], 'untracked só no OpenVPN')
  assert.equal(info.connections.length, 3)
  const ov = v.parseVpnMessage({ available: true, items: [item({ id: 'v2', kind: 'openvpn', name: 'OpenVPN', control: 'toggle' })], connections: [conn({ last: true }), conn({ id: 'c2', name: 'b', last: 1 })] })
  assert.deepEqual(ov.connections.map((c) => c.last), [true, undefined])
  for (const bad of [0, -1, 1.5, '2', null]) assert.equal(v.parseVpnMessage({ available: true, items: [item({ kind: 'openvpn', untracked: bad })] }).items[0].untracked, undefined, String(bad))
  assert.equal(v.parseVpnMessage({ available: true, items: [item({ kind: 'openvpn', untracked: 40 })] }).items[0].untracked, 9)
})

test('sortConnections: ligadas primeiro, depois a última usada, depois por nome', () => {
  const list = [conn({ id: 'c1', name: 'beta' }), conn({ id: 'c2', name: 'alfa' }), conn({ id: 'c3', name: 'zeta', last: true }), conn({ id: 'c4', name: 'omega', state: 'on' })]
  assert.deepEqual(v.sortConnections(list).map((c) => c.name), ['omega', 'zeta', 'alfa', 'beta'])
})

test('describeConnection: selo "última" e falhas do liga/desliga; canRetry', () => {
  assert.equal(v.describeConnection(conn({ last: true })).last, true)
  assert.equal(v.describeConnection(conn()).last, false)
  assert.equal(v.describeConnection(conn({ error: 'timeout' })).error, 'Sem resposta; tente de novo.')
  assert.equal(v.describeConnection(conn({ error: 'waitingApp' })).error, 'Esperando a janela do app.')
  assert.equal(v.describeConnection(conn({ error: 'appMissing' })).error, 'O app da VPN não foi encontrado.')
  assert.equal(v.describeConnection(conn({ state: 'connecting' })).busy, true)
  assert.equal(v.describeConnection(conn({ state: 'disconnecting' })).on, true)
  assert.equal(v.canRetry(conn({ error: 'timeout' })), true)
  assert.equal(v.canRetry(conn({ error: 'failed' })), true)
  assert.equal(v.canRetry(conn({ error: 'appMissing' })), false)
  assert.equal(v.canRetry(conn()), false)
  assert.equal(v.canRetry(conn({ state: 'on', error: 'timeout' })), false)
})

test('clientStatus, clientBusy e connectingText', () => {
  const ov = item({ id: 'v2', name: 'OpenVPN', kind: 'openvpn', control: 'toggle' })
  assert.equal(v.clientStatus(ov, [conn()]), '')
  assert.equal(v.clientStatus(ov, [conn({ state: 'on' })]), '1 ligada')
  assert.equal(v.clientStatus({ ...ov, untracked: 1 }, [conn({ state: 'on' }), conn({ id: 'c2', state: 'on' })]), '2 ligadas · 1 fora do notch')
  assert.equal(v.clientStatus({ ...ov, untracked: 1 }, [conn()]), '1 fora do notch')
  assert.equal(v.clientBusy(ov, [conn(), conn({ id: 'c2', state: 'on' })]), false)
  assert.equal(v.clientBusy(ov, [conn({ state: 'connecting' })]), true)
  assert.equal(v.clientBusy(ov, [conn({ state: 'disconnecting' })]), true)
  assert.equal(v.clientBusy({ ...ov, state: 'connecting' }, []), true)
  assert.equal(v.connectingText(0), 'Conectando…')
  assert.equal(v.connectingText(12), 'Conectando… 12 s')
})

test('vpnPillDetail: conectando mostra "Conectando…" e a pílula gira', () => {
  const connecting = [item({ id: 'v1', name: 'OpenVPN', kind: 'openvpn', state: 'connecting', control: 'toggle' })]
  assert.equal(v.vpnPillDetail(connecting), 'Conectando…')
  assert.equal(v.vpnPillDetail([...connecting, item({ id: 'v2', state: 'on' })]), 'Conectando…')
  assert.match(read('../../src/components/quick-toggles.tsx'), /busy=\{vpnItems\.some\(\(i\) => i\.state === 'connecting'\)\}/)
})

test('maskNames: o celular vendo a tela esconde os nomes também dos botões, e o selo "última" não revela qual', () => {
  const info = withConns([conn({ id: 'c1', name: 'segredo', last: true }), conn({ id: 'c2', name: 'outro' })], [item({ id: 'v1' }), item({ id: 'v2', name: 'OpenVPN', kind: 'openvpn', control: 'toggle' })])
  const masked = v.maskNames(info)
  assert.deepEqual(masked.connections.map((c) => c.name), ['Conexão 1', 'Conexão 2'])
  assert.ok(!JSON.stringify(masked).includes('segredo'))
})

test('a tela do OpenVPN: botões por estado, um pedido por vez, cancelar no conectando, "Desligar todas" no cabeçalho', () => {
  const list = read('../../src/components/vpn-list.tsx')
  const view = read('../../src/components/vpn-view.tsx')
  assert.match(list, /connection\.state === 'connecting' \? \(\s*<RowButton label="Cancelar"/)
  assert.match(list, /label="Desconectar"/)
  assert.match(list, /retry \? 'Tentar de novo' : 'Conectar'/)
  assert.match(list, /disabled=\{clientBusy\}/)
  assert.match(list, /VPN_BUSY_HINT/)
  assert.match(view, /Desligar todas/)
  assert.match(view, /\(item\.active \?\? 0\) > 0/)
  assert.match(view, /toggle = item\.control === 'toggle'/)
  // FortiClient e os outros clientes não ganham botão de liga/desliga
  assert.match(view, /controllable=\{toggle\}/)
})

// ---------- Conexões › VPNs, parte 5: aviso no Modo Jogo, cadeado no dock e celular ----------

test('vpnCountText: "VPN ligada" ou "N VPNs ligadas"; sem nenhuma ou lixo, vazio', () => {
  assert.equal(v.vpnCountText(1), 'VPN ligada')
  assert.equal(v.vpnCountText(2), '2 VPNs ligadas')
  for (const bad of [0, -1, 1.5, NaN, '2', null, undefined]) assert.equal(v.vpnCountText(bad), '', String(bad))
})

test('parseVpnNotice: contagem de 1 a 99 e até 3 rótulos curtos de uma linha; o resto é descartado', () => {
  assert.deepEqual(v.parseVpnNotice({ count: 2, names: ['FortiClient', 'OpenVPN'] }), { count: 2, names: ['FortiClient', 'OpenVPN'], reason: 'game' })
  assert.deepEqual(v.parseVpnNotice({ count: 1 }), { count: 1, names: [], reason: 'game' })
  for (const bad of [{}, { count: 0 }, { count: 100 }, { count: 1.5 }, { count: '2' }, { count: null }]) assert.equal(v.parseVpnNotice(bad), null, JSON.stringify(bad))
  // no máximo 3, sem repetido, sem controle, sem texto comprido (nome de perfil ou de túnel nunca passa por engano)
  assert.deepEqual(v.parseVpnNotice({ count: 4, names: ['A', 'A', 'B\n', 'C', 'D', 'E'] }).names, ['A', 'B', 'C'])
  assert.deepEqual(v.parseVpnNotice({ count: 1, names: [1, null, '', 'x'.repeat(25), 'ok'] }).names, ['ok'])
  assert.deepEqual(v.parseVpnNotice({ count: 1, names: 'FortiClient' }).names, [])
})

test('vpnNoticeDetail: os clientes ou, sem eles, só a contagem', () => {
  assert.equal(v.vpnNoticeDetail({ count: 2, names: ['FortiClient', 'OpenVPN'] }), 'FortiClient, OpenVPN')
  assert.equal(v.vpnNoticeDetail({ count: 2, names: [] }), '2 VPNs ligadas')
  assert.equal(v.VPN_NOTICE_TITLE, 'VPN ligada: o ping pode subir')
})

test('AD1: reason ausente ou diferente de "dropped" é o aviso do Modo Jogo; "dropped" é a queda', () => {
  assert.equal(v.parseVpnNotice({ count: 1, names: ['FortiClient'] }).reason, 'game')
  assert.equal(v.parseVpnNotice({ count: 1, names: ['FortiClient'], reason: 'dropped' }).reason, 'dropped')
  for (const other of ['game', 'DROPPED', 'caiu', '', null, undefined, 1, true, {}, ['dropped']]) assert.equal(v.parseVpnNotice({ count: 1, names: [], reason: other }).reason, 'game', String(other))
  // o motivo não muda as regras de contagem e de rótulo
  assert.equal(v.parseVpnNotice({ count: 0, names: ['FortiClient'], reason: 'dropped' }), null)
  assert.equal(v.parseVpnNotice({ count: 100, names: [], reason: 'dropped' }), null)
  assert.deepEqual(v.parseVpnNotice({ count: 1, names: ['SENTINELA-PERFIL-DA-EMPRESA-COM-NOME-COMPRIDO', 'OpenVPN'], reason: 'dropped' }), { count: 1, names: ['OpenVPN'], reason: 'dropped' })
})

test('AD1: textos do aviso de queda: título, clientes, contagem e linha do sino', () => {
  const game = { count: 2, names: ['FortiClient', 'OpenVPN'], reason: 'game' }
  const dropped = { count: 2, names: ['FortiClient', 'OpenVPN'], reason: 'dropped' }
  assert.equal(v.vpnNoticeTitle(game), 'VPN ligada: o ping pode subir')
  assert.equal(v.vpnNoticeTitle(dropped), 'A VPN caiu')
  assert.equal(v.VPN_DROPPED_TITLE, 'A VPN caiu')
  assert.equal(v.vpnNoticeDetail(dropped), 'FortiClient, OpenVPN')
  assert.equal(v.vpnNoticeDetail({ count: 1, names: ['FortiClient'], reason: 'dropped' }), 'FortiClient')
  assert.equal(v.vpnNoticeDetail({ count: 1, names: [], reason: 'dropped' }), '1 VPN')
  assert.equal(v.vpnNoticeDetail({ count: 2, names: [], reason: 'dropped' }), '2 VPNs')
  assert.equal(v.vpnNoticeDetail({ count: 2, names: [], reason: 'game' }), '2 VPNs ligadas')
  assert.deepEqual(v.vpnNoticeBell(game), { id: 'vpn-game', title: 'VPN ligada no Modo Jogo' })
  assert.deepEqual(v.vpnNoticeBell(dropped), { id: 'vpn-dropped', title: 'A VPN caiu' })
  assert.notEqual(v.vpnNoticeBell(game).id, v.vpnNoticeBell(dropped).id)
})

test('AD1: o aviso de queda tem o mesmo cartão de 6 s, ids separados no sino, e o dock e o cartão leem o motivo', () => {
  const hook = read('../../src/hooks/use-vpn-notice.ts')
  assert.match(hook, /const bell = vpnNoticeBell\(next\)/)
  assert.match(hook, /pushNotice\(\{ id: bell\.id, source: 'vpn'/)
  assert.match(hook, /title: bell\.title/)
  assert.match(read('../../src/components/peeks.tsx'), /vpnNoticeTitle\(notice\)/)
  assert.match(read('../../src/components/peeks.tsx'), /data-vpn-reason=\{notice\.reason\}/)
  const dock = read('../../src/components/dock-notice.tsx')
  assert.match(dock, /reason === 'dropped' \? VPN_DROPPED_TITLE : vpnCountText/)
  assert.match(dock, /vpnNoticeTitle\(data\.notice\)/)
  assert.equal(remote.MIRROR_KIND.vpnNotice, 'skip')   // o celular nunca vê o aviso, nem o de queda
  assert.match(read('../../src/contracts/messages.ts'), /type: 'vpnNotice'; count: number; names: string\[\]; reason\?: 'dropped'/)
})

test('dockStatusTitle: acrescenta "VPN ligada" ou "N VPNs ligadas" só com VPN', async () => {
  const { dockStatusTitle } = await import('../../src/lib/dock.ts')
  const base = { net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  assert.doesNotMatch(dockStatusTitle(base), /VPN/)
  assert.doesNotMatch(dockStatusTitle({ ...base, vpn: 0 }), /VPN/)
  assert.match(dockStatusTitle({ ...base, vpn: 1 }), /bateria 80% · VPN ligada\n/)
  assert.match(dockStatusTitle({ ...base, vpn: 2 }), /2 VPNs ligadas/)
})

test('VP5: o aviso do Modo Jogo é um cartão de 6 s, vai ao sino só com rótulos de cliente e nunca ao espelho do celular', () => {
  const hook = read('../../src/hooks/use-vpn-notice.ts')
  assert.equal(v.VPN_NOTICE_CARD_MS, 6000)
  assert.match(hook, /message\.type !== 'vpnNotice'/)
  assert.match(hook, /source: 'vpn'/)
  assert.match(hook, /text: vpnNoticeDetail\(next\)/)
  // o texto do sino só vem do aviso já conferido (rótulos), nunca de uma lista de conexões
  assert.doesNotMatch(hook, /connections|useVpn\b|\.items/)
  assert.equal(remote.MIRROR_KIND.vpnNotice, 'skip')
  assert.match(read('../../src/components/notch.tsx'), /shows\('vpnGame'\) && vpnNotice\.notice/)
  assert.match(read('../../src/components/notices-view.tsx'), /vpn: ShieldAlert/)
  assert.match(read('../../src/components/status-icons.tsx'), /\(status\.vpn \?\? 0\) > 0 && <Lock size=\{8\}/)
})

test('VP5: o celular só recebe o número de VPNs ligadas (control-logic) e o chip não leva nome', async () => {
  const control = await import('../../src/phone/control-logic.ts')
  const base = { pc: { cpu: 1, ram: 1 }, problem: null, claude: { accounts: [] } }
  assert.deepEqual(control.parsePc({ ...base, pc: { ...base.pc, vpn: { active: 2, names: ['SENTINELA'] } } }).pc.vpn, { active: 2 })
  assert.equal(control.parsePc({ ...base, pc: { ...base.pc, vpn: { active: 21 } } }).pc.vpn, null)
  assert.equal(control.parsePc({ ...base, pc: { ...base.pc, vpn: 'x' } }).pc.vpn, null)
  assert.equal(control.parsePc(base).pc.vpn, null)
  assert.ok(!JSON.stringify(control.parsePc({ ...base, pc: { ...base.pc, vpn: { active: 1, names: ['SENTINELA'] } } })).includes('SENTINELA'))
  assert.match(read('../../src/phone/control.tsx'), /vpnCountText\(pc\.vpn\.active\)/)
})

test('VP5: o hook do dock repassa vpn do dockStatus (sem isso o cadeado nunca aparece)', () => {
  assert.match(read('../../src/hooks/use-dock.ts'), /kb: message\.kb, vpn: message\.vpn/)
})
