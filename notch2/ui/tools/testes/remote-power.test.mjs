// Energia pelo celular (parte 5): lógica pura da contagem de 15 s que o notch mostra (lib/remote-power.ts), o tamanho do cartão e os contratos
// Rodar (em notch2/ui): node --test tools/testes/remote-power.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const rp = await import('../../src/lib/remote-power.ts')
const { SIZES, NO_AUTO_OPEN } = await import('../../src/lib/notch-modes.ts')

test('parseRemotePower: só as 4 ações, com fim numérico; o resto é "sem contagem"; sem origin (host antigo) vale celular', () => {
  const until = 1_800_000_000_000
  for (const action of ['sleep', 'restart', 'shutdown', 'signout']) assert.deepEqual(rp.parseRemotePower({ action, until }), { action, until, origin: 'celular' }, action)
  assert.deepEqual(rp.parseRemotePower({ action: 'shutdown', until, origin: 'notch' }), { action: 'shutdown', until, origin: 'notch' })
  assert.deepEqual(rp.parseRemotePower({ action: 'shutdown', until, origin: 'celular' }), { action: 'shutdown', until, origin: 'celular' })
  assert.equal(rp.parseRemotePower({ action: 'shutdown', until, origin: 'outro' }).origin, 'celular', 'origem desconhecida = celular (a mais restrita: sem Agora)')
  for (const bad of [{ action: null }, { action: 'sleep' }, { action: 'format', until }, { action: 'SHUTDOWN', until }, { action: ['sleep'], until }, { action: 'sleep', until: '123' }, { action: 'sleep', until: NaN }, { action: 'sleep', until: Infinity }, { until }, {}]) {
    assert.equal(rp.parseRemotePower(bad), null, JSON.stringify(bad))
  }
})

test('remainingSeconds: arredonda para cima e fica entre 0 e 15', () => {
  const now = 1_000_000
  assert.equal(rp.remainingSeconds(now + 15_000, now), 15)
  assert.equal(rp.remainingSeconds(now + 14_001, now), 15)
  assert.equal(rp.remainingSeconds(now + 14_000, now), 14)
  assert.equal(rp.remainingSeconds(now + 200, now), 1, '0,2 s ainda é 1 s')
  assert.equal(rp.remainingSeconds(now, now), 0)
  assert.equal(rp.remainingSeconds(now - 5000, now), 0, 'passou do fim')
  assert.equal(rp.remainingSeconds(now + 3_600_000, now), 15, 'relógio estranho nunca mostra mais de 15 s')
  assert.equal(rp.remainingSeconds(NaN, now), 0)
  assert.equal(rp.REMOTE_POWER_SECONDS, 15)
})

test('remainingSeconds com teto de 10 s (contagem do notch)', () => {
  const now = 1_000_000
  assert.equal(rp.LOCAL_POWER_SECONDS, 10)
  assert.equal(rp.powerCountdownMax('notch'), 10)
  assert.equal(rp.powerCountdownMax('celular'), 15)
  assert.equal(rp.remainingSeconds(now + 10_000, now, 10), 10)
  assert.equal(rp.remainingSeconds(now + 15_000, now, 10), 10, 'nunca passa de 10 s')
  assert.equal(rp.remainingSeconds(now + 9_001, now, 10), 10)
  assert.equal(rp.remainingSeconds(now + 9_000, now, 10), 9)
  assert.equal(rp.remainingSeconds(now - 1, now, 10), 0)
})

test('texto do cartão: um verbo por ação e "pedido pelo celular"', () => {
  assert.equal(rp.remotePowerTitle('shutdown', 12), 'Desligando em 12 s')
  assert.equal(rp.remotePowerTitle('restart', 15), 'Reiniciando em 15 s')
  assert.equal(rp.remotePowerTitle('sleep', 1), 'Suspendendo em 1 s')
  assert.equal(rp.remotePowerTitle('signout', 3), 'Saindo da conta em 3 s')
  assert.equal(rp.REMOTE_POWER_SUBTITLE, 'pedido pelo celular')
})

test('linha de baixo por origem e ação: celular não muda; notch pede para salvar (em Sair: os apps vão fechar)', () => {
  for (const action of ['sleep', 'restart', 'shutdown', 'signout']) assert.equal(rp.remotePowerSubtitle('celular', action), 'pedido pelo celular', action)
  assert.equal(rp.remotePowerSubtitle('notch', 'shutdown'), 'Salve o que estiver aberto')
  assert.equal(rp.remotePowerSubtitle('notch', 'restart'), 'Salve o que estiver aberto')
  assert.equal(rp.remotePowerSubtitle('notch', 'signout'), 'Os apps abertos vão fechar')
})

test('cartão: tamanho de uma linha (como os avisos), com botão: passar o mouse não abre o painel por cima', () => {
  assert.deepEqual(SIZES.remotePower, { w: 460, h: 54, r: 22 })
  assert.ok(NO_AUTO_OPEN.includes('remotePower'))
})

test('contratos: remotePower (host -> interface) e remotePowerCancel (interface -> host) existem, e o cartão não anima em loop', () => {
  const messages = fs.readFileSync(new URL('../../src/contracts/messages.ts', import.meta.url), 'utf8')
  assert.match(messages, /\{ type: 'remotePower'; action: RemotePowerAction \| null; until\?: number; origin\?: RemotePowerOrigin \}/)
  assert.match(messages, /\{ type: 'remotePowerCancel' \}/)
  assert.match(messages, /\{ type: 'powerAsk'; action: PowerAskAction \}/)
  assert.match(messages, /\{ type: 'powerNow' \}/)
  const card = fs.readFileSync(new URL('../../src/components/remote-power-card.tsx', import.meta.url), 'utf8')
  assert.ok(!/animate-|infinite|animation/.test(card), 'sem animação em loop (tela de 240 Hz)')
  const hook = fs.readFileSync(new URL('../../src/hooks/use-remote-power.ts', import.meta.url), 'utf8')
  assert.match(hook, /remotePowerCancel/)
  assert.match(hook, /type: 'powerNow'/)
  assert.match(hook, /setInterval\([\s\S]*?\}, 1000\)/, 'o número anda de 1 em 1 s')
  assert.match(hook, /clearInterval\(timer\) \/\/ passou do fim/, 'o relógio para quando a contagem passou do fim')
})

test('cartão: "Agora" só com origem notch (e só depois de 700 ms); Cancelar sempre; powerAsk e powerNow nunca saem do celular', () => {
  const card = fs.readFileSync(new URL('../../src/components/remote-power-card.tsx', import.meta.url), 'utf8')
  assert.match(card, /origin === 'notch' && \(/)
  assert.match(card, /NOW_ARM_MS = 700/)
  assert.match(card, /data-power-now/)
  assert.match(card, /data-power-cancel/)
  assert.ok(card.indexOf('data-power-now') < card.indexOf('data-power-cancel'), 'Agora antes de Cancelar (Cancelar é o principal, à direita)')
  const notch = fs.readFileSync(new URL('../../src/components/notch.tsx', import.meta.url), 'utf8')
  assert.match(notch, /<RemotePowerCard action=\{remotePower\.countdown\.action\} seconds=\{remotePower\.seconds\} origin=\{remotePower\.origin\} onCancel=\{remotePower\.cancel\} onNow=\{remotePower\.now\} \/>/)
})

test('espelho do celular: powerAsk e powerNow são `drop`, a energia do PC não aparece no celular (powerCountdown e hibernate `off`) e remotePower continua `skip`', async () => {
  const remote = await import('../../src/lib/remote.ts')
  assert.equal(remote.RELAY_KIND.powerAsk, 'drop')
  assert.equal(remote.RELAY_KIND.powerNow, 'drop')
  assert.equal(remote.RELAY_KIND.remotePowerCancel, 'drop')
  assert.equal(remote.MIRROR_KIND.remotePower, 'skip')
  assert.equal(remote.REMOTE_CAPS.powerCountdown, 'off')
  assert.equal(remote.REMOTE_CAPS.hibernate, 'off')
  const seen = remote.remoteCapabilities({ platform: 'windows', shell: 'wpf-webview2', hostVersion: 't', caps: { hibernate: true, powerCountdown: true } })
  assert.equal(seen.caps.hibernate, false)
  assert.equal(seen.caps.powerCountdown, false)
  // o botão ⏻ do cabeçalho some com useRemote()
  const panel = fs.readFileSync(new URL('../../src/components/panel-power.tsx', import.meta.url), 'utf8')
  assert.match(panel, /if \(remote\) return null/)
})
