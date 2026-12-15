// Configurações rápidas › Botões que faltam: leitura da mensagem do host, respostas na hora e as amarras com a tela (a fileira hoje só tem Hotspot, Tailscale e VPN)
// Rodar (em notch2/ui): node --test tools/testes/config-rapidas.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const q = await import('../../src/lib/quick-settings.ts')
const caps = await import('../../src/lib/capabilities.ts')

const good = () => ({
  type: 'quick',
  airplane: { available: true, on: false },
  hotspot: { available: true, on: true, busy: false, reason: null, ssid: 'REDE-DO-NOTE', clients: 2, max: 8 },
  display: { available: true, mode: 'extend', busy: false },
})

test('parseQuick: mensagem completa vira o estado (sem o campo type)', () => {
  const s = q.parseQuick(good())
  assert.deepEqual(s, {
    airplane: { available: true, on: false },
    hotspot: { available: true, on: true, busy: false, reason: null, ssid: 'REDE-DO-NOTE', clients: 2, max: 8 },
    display: { available: true, mode: 'extend', busy: false },
  })
})

test('parseQuick: mensagem quebrada ou de host antigo não vira estado', () => {
  assert.equal(q.parseQuick(null), null)
  assert.equal(q.parseQuick(undefined), null)
  assert.equal(q.parseQuick('x'), null)
  assert.equal(q.parseQuick({ type: 'quick' }), null)
  assert.equal(q.parseQuick({ type: 'quick', airplane: { available: true, on: true } }), null)
})

test('parseQuick: valores fora do contrato são trocados por um padrão seguro', () => {
  const m = good()
  m.hotspot.reason = 'qualquer'
  m.hotspot.ssid = ''
  m.hotspot.clients = '3'
  m.display.mode = 'duplicate'
  m.airplane.on = 'true'
  const s = q.parseQuick(m)
  assert.equal(s.hotspot.reason, null)
  assert.equal(s.hotspot.ssid, null)
  assert.equal(s.hotspot.clients, 0)
  assert.equal(s.display.mode, null)
  assert.equal(s.airplane.on, false)
})

test('parseQuick: os 5 motivos do contrato passam', () => {
  for (const reason of ['noInternet', 'policy', 'hardware', 'wifiOff', 'failed']) {
    const m = good()
    m.hotspot.reason = reason
    assert.equal(q.parseQuick(m).hotspot.reason, reason, reason)
    assert.ok(q.hotspotReasonText(reason).length > 5, reason)
  }
})

test('parseQuick: não carrega a senha nem nada que o host não prometeu', () => {
  const m = good()
  m.hotspot.passphrase = 'SENHA-FALSA'
  m.password = 'SENHA-FALSA'
  assert.equal(JSON.stringify(q.parseQuick(m)).includes('SENHA-FALSA'), false)
})

test('modos de projeção: o host ainda manda os 4 (a mensagem continua valendo), mas a tela não tem mais o botão Projetar', () => {
  assert.deepEqual([...q.DISPLAY_MODES], ['internal', 'clone', 'extend', 'external'])
  for (const mode of q.DISPLAY_MODES) assert.equal(q.parseQuick({ ...good(), display: { available: true, mode, busy: false } }).display.mode, mode, mode)
  for (const gone of ['displayLabel', 'DISPLAY_UNAVAILABLE', 'withAirplane', 'withDisplayBusy']) assert.equal(gone in q, false, gone)
})

test('resposta na hora: o hotspot fica ocupado sem motivo; o resto (avião, projeção) não muda', () => {
  const s = q.parseQuick(good())
  const failed = { ...s, hotspot: { ...s.hotspot, on: false, reason: 'failed' } }
  const h = q.withHotspot(failed, true)
  assert.deepEqual([h.hotspot.on, h.hotspot.busy, h.hotspot.reason], [true, true, null])
  assert.equal(h.hotspot.ssid, 'REDE-DO-NOTE')
  assert.deepEqual(h.airplane, s.airplane)
  assert.deepEqual(h.display, s.display)
  assert.equal(s.hotspot.busy, false, 'não mexe no estado original')
})

test('texto do botão do Hotspot: conectados/máximo só com a zona ligada e parada', () => {
  const s = q.parseQuick(good())
  assert.equal(q.hotspotInline(s.hotspot), '2/8')
  assert.equal(q.hotspotInline({ ...s.hotspot, busy: true }), '')
  assert.equal(q.hotspotInline({ ...s.hotspot, on: false }), '')
  assert.equal(q.hotspotInline({ ...s.hotspot, max: 0, clients: 3 }), '3')
  assert.equal(q.hotspotInline(null), '')
})

test('capacidade quickSettings: chave ausente vale "sim" (host antigo); false esconde', () => {
  assert.equal(caps.can({ ...caps.DEFAULT_CAPABILITIES, caps: {} }, 'quickSettings'), true)
  assert.equal(caps.can({ ...caps.DEFAULT_CAPABILITIES, caps: { quickSettings: false } }, 'quickSettings'), false)
  assert.equal(caps.can({ ...caps.DEFAULT_CAPABILITIES, caps: { quickSettings: true } }, 'quickSettings'), true)
})

// Ligação no código: a fileira só entra com a capacidade; o hook só fala o que o contrato tem; as 3 saídas do menu Windows sumiram
const read = (rel) => fs.readFileSync(new URL(`../../src/${rel}`, import.meta.url), 'utf8')

test('device-panel: a fileira vem depois dos botões e antes do modo de energia, e só com a capacidade', () => {
  const src = read('components/device-panel.tsx')
  assert.match(src, /const canQuick = useCan\('quickSettings'\)/)
  assert.match(src, /\{canQuick && <QuickToggles sheetHost=\{sheetHost\} onOpenVpn=\{onOpenVpn\} \/>\}/)
  assert.ok(src.indexOf('<QuickToggles ') > src.indexOf('Modo Jogo'), 'depois dos botões')
  assert.ok(src.indexOf('<QuickToggles ') < src.indexOf('<Segmented'), 'antes da energia')
})

test('use-quick-settings: só as 3 mensagens do contrato, o vigia liga e desliga com a fileira e a única ação é o hotspot', () => {
  const src = read('hooks/use-quick-settings.ts')
  const types = [...src.matchAll(/send\(\{ type: '(\w+)'/g)].map((m) => m[1])
  assert.deepEqual([...new Set(types)].sort(), ['hotspotPassword', 'quickAction', 'quickWatch'])
  assert.match(src, /send\(\{ type: 'quickWatch', on: true \}\)/)
  assert.match(src, /return \(\) => send\(\{ type: 'quickWatch', on: false \}\)/)
  assert.deepEqual([...src.matchAll(/action: '(\w+)'/g)].map((m) => m[1]), ['hotspot'])
})

test('menu Windows da aba Apps: sem Projetar, Modo avião e Hotspot (o Hotspot tem botão na aba Note; os outros dois ficam só no Windows); Win+K, Luz noturna e Acessibilidade ficam', () => {
  const src = read('components/windows-menu.tsx')
  for (const gone of ["key: 'project'", "target: 'airplane'", "target: 'hotspot'"]) assert.equal(src.includes(gone), false, gone)
  for (const kept of ["key: 'cast'", "target: 'nightlight'", "target: 'access'", "key: 'start'", "key: 'quick'"]) assert.ok(src.includes(kept), kept)
})

test('a folha do hotspot esconde a senha: só a pedido, nunca guardada no estado do hook além da folha', () => {
  const comp = read('components/quick-toggles.tsx') + read('components/quick-sheets.tsx')
  const hook = read('hooks/use-quick-settings.ts')
  assert.match(comp, /Mostrar senha/)
  assert.match(comp, /Ocultar senha/)
  assert.match(comp, /REVEAL_MS/)
  assert.match(read('components/quick-toggles.tsx'), /clearPassword\(\)/, 'fechar a folha apaga a senha')
  assert.match(hook, /const clearPassword = useCallback\(\(\) => setPassword\(undefined\), \[\]\)/)
  assert.equal(/localStorage|sessionStorage/.test(comp + hook), false, 'a senha não vai para o armazenamento do navegador')
})
