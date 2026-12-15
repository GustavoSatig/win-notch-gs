// Conexões › VPNs (parte 1: ver o FortiClient e o OpenVPN): leitura da mensagem do host, textos da lista e da pílula, e as amarras entre as peças
// (capacidade, mensagens, espelho do celular, telas, host, Linux). Rodar (em notch2/ui): node --test tools/testes/vpn.test.mjs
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
  assert.deepEqual(v.parseVpnMessage({ available: 'sim', items: [item()] }), { available: false, reason: null, items: [] }, 'available tem de ser true')
  assert.deepEqual(v.parseVpnMessage({ available: false, reason: 'error', items: [item()] }), { available: false, reason: 'error', items: [] })
  assert.equal(v.parseVpnMessage({ available: false, reason: 'noManager' }).reason, 'noManager')
  assert.equal(v.parseVpnMessage({ available: false, reason: 'qualquer' }).reason, null)
  assert.deepEqual(v.parseVpnMessage({ available: true, items: 'texto' }).items, [])
  assert.deepEqual(v.parseVpnMessage({ available: true, items: [null, 3, 'x', [], {}] }).items, [])
  // id fora do formato ou nome vazio: a linha some
  const dropped = v.parseVpnMessage({ available: true, items: [item({ id: 'x1' }), item({ id: 'v12345' }), item({ id: 7 }), item({ id: 'v3', name: '   ' }), item({ id: 'v4', name: 7 }), item({ id: 'v5' })] })
  assert.deepEqual(dropped.items.map((i) => i.id), ['v5'])
  // tipo e estado fora da lista viram "other" e "off"; control e error são sempre none e null por enquanto
  const odd = v.parseVpnMessage({ available: true, items: [item({ kind: 'windows', state: 'quebrada', control: 'toggle', error: 'failed' })] }).items[0]
  assert.deepEqual([odd.kind, odd.state, odd.control, odd.error], ['other', 'off', 'none', null])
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
  // o Linux declara false (a leitura é só do Windows até a parte 4)
  assert.match(read('../../../linux/capabilities.js'), /vpn: false/)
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
  for (const m of ["type: 'vpn'", "type: 'vpnWatch'"]) assert.ok(messages.includes(m), m)
  const hostMain = read('../../../host/notch2.ps1')
  assert.match(hostMain, /'vpnWatch'\s+\{ Invoke-VpnAction/)
  assert.match(hostMain, /'vpn\.ps1'/)
  assert.match(hostMain, /'ready'\s+\{ Reset-VpnWatch/)
  assert.match(hostMain, /Stop-Vpn/)
  assert.match(read('../../../host/capabilities.ps1'), /vpn\s+=\s+\{ \$true \}/)
  // o contrato descreve as duas mensagens e a capacidade
  const contratos = read('../../../CONTRATOS.md')
  assert.match(contratos, /^\| `vpn` \| H->U \|/m)
  assert.match(contratos, /^\| `vpnWatch` \| U->H \|/m)
  assert.match(contratos, /^\| `vpn` \| fixo `true` no Windows/m)
  // sem C# novo e sem leitura do RAS (nativas do Windows saíram do plano)
  assert.ok(!/vpn/.test(read('../../../host/cs-bundle.ps1')))
})

test('o hook conta os assinantes e só manda vpnWatch (nenhum liga/desliga nesta parte)', () => {
  const hook = read('../../src/hooks/use-vpn.ts')
  assert.match(hook, /watchers\+\+ === 0\) send\(\{ type: 'vpnWatch', on: true \}\)/)
  assert.match(hook, /--watchers === 0\) send\(\{ type: 'vpnWatch', on: false \}\)/)
  assert.equal((hook.match(/send\(/g) ?? []).length, 2)
  assert.match(hook, /if \(!enabled\) return/, 'sem a capacidade não assina')
  assert.ok(!/vpnSet|vpnConnect|vpnDisconnect|vpnLogin/.test(hook + read('../../src/lib/vpn.ts') + read('../../src/components/vpn-list.tsx')))
})

test('as telas: pílula com folha na aba Note (coluna da direita), só com a capacidade e só lendo; a tela Rede não tem seção de VPN (o cartão não tem espaço)', () => {
  const network = read('../../src/components/network-view.tsx')
  assert.ok(!/vpn/i.test(network), 'a tela Rede não mostra VPN')
  const quick = read('../../src/components/quick-toggles.tsx')
  assert.match(quick, /useCan\('vpn'\)/)
  assert.match(quick, /useVpn\(canVpn\)/)
  assert.match(quick, /const showVpn = canVpn && vpnInfo\.available && vpnItems\.length > 0/)
  assert.match(quick, /sheet === 'vpn' && !showVpn\) setSheet\(null\)/)   // as VPNs somem: a folha fecha junto
  // 3ª coluna da fileira (depois do Hotspot e do Tailscale), sem col-span: cada pílula é uma coluna (central.test.mjs)
  assert.match(quick, /quickPillIds\(\{ quick: true, tailscale: canTailscale, vpn: showVpn \}\)/)
  assert.equal(/col-span|narrow/.test(quick), false)
  assert.match(quick, /label="VPN"/)
  assert.match(quick, /part="vpn-toggle"/)
  // a pílula inteira abre (nunca liga nem desliga direto): a folha, ou a tela de VPNs quando o DevicePanel passa onOpenVpn
  assert.match(quick, /opensSheet/)
  assert.match(quick, /aria-haspopup=\{opensSheet \? 'dialog' : undefined\}/)
  assert.match(quick, /<PanelSheet title="VPNs"/)
  assert.match(quick, /onOpenVpn\?: \(\) => void/)
  // só leitura: sem interruptor e sem botão "Configurações" nesta parte
  const list = read('../../src/components/vpn-list.tsx')
  assert.ok(!/role="switch"|Configurações|onClick/.test(list))
})
