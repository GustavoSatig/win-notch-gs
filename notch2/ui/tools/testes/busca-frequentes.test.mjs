// Busca › Os apps que você mais abre primeiro: o histórico de aberturas (lib/launch-history.ts) e o desempate da busca (lib/apps.ts).
// Regra principal: o uso só desempata dentro da MESMA nota de texto; nunca põe na frente um app que casa pior.
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const H = await import('../../src/lib/launch-history.ts')
const { searchApps, score } = await import('../../src/lib/apps.ts')
const { parseLauncherQuery, searchCommands } = await import('../../src/lib/launcher.ts')

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const app = (id, name) => ({ id, name, icon: 'app:' + id })
const ids = (list) => list.map((a) => a.id)
const usageOf = (...entries) => H.toUsage(entries.map(([id, n, last = 1]) => ({ id, n, last })))

// Apps que começam com "s" (nota 4), um que tem palavra com "s" (nota 3) e um que só contém "s" (nota 1)
const APPS = [app('steam', 'Steam'), app('slack', 'Slack'), app('spotify', 'Spotify'), app('sticky', 'Sticky Notes'), app('sync', 'Remote Sync'), app('notes', 'Notes')]

test('sem histórico a ordem é a de sempre: nota, nome mais curto, alfabética', () => {
  assert.deepEqual(ids(searchApps(APPS, 's')), ['slack', 'steam', 'spotify', 'sticky', 'sync', 'notes'])
  assert.deepEqual(ids(searchApps(APPS, 's', H.NO_USAGE)), ids(searchApps(APPS, 's')))
})

test('o uso desempata dentro da mesma nota: mais abertos primeiro', () => {
  const r = ids(searchApps(APPS, 's', usageOf(['spotify', 5], ['sticky', 3])))
  assert.deepEqual(r.slice(0, 4), ['spotify', 'sticky', 'slack', 'steam'], 'os dois usados à frente; os sem uso seguem pelo tamanho do nome')
})

test('o uso nunca põe na frente um app que casa pior com o texto', () => {
  const heavy = usageOf(['sync', 500], ['notes', 999])
  const r = ids(searchApps(APPS, 's', heavy))
  assert.deepEqual(r, ['slack', 'steam', 'spotify', 'sticky', 'sync', 'notes'], 'nota 3 e nota 1 ficam atrás de todos os de nota 4, por mais abertos que sejam')
  for (let i = 1; i < r.length; i++) {
    const prev = score(APPS.find((a) => a.id === r[i - 1]).name, 's')
    const cur = score(APPS.find((a) => a.id === r[i]).name, 's')
    assert.ok(prev >= cur, 'as notas só descem')
  }
})

test('mesmo número de aberturas: vale o aberto mais recentemente; depois, o tamanho do nome', () => {
  assert.deepEqual(ids(searchApps(APPS, 's', usageOf(['spotify', 2, 100], ['sticky', 2, 900]))).slice(0, 2), ['sticky', 'spotify'])
  assert.deepEqual(ids(searchApps(APPS, 's', usageOf(['spotify', 2, 100], ['sticky', 2, 100]))).slice(0, 2), ['spotify', 'sticky'], 'empate total no uso: tamanho do nome (Spotify 7 < Sticky Notes 12)')
})

test('a busca com texto que não casa não traz ninguém, com ou sem uso; texto vazio, também', () => {
  assert.deepEqual(searchApps(APPS, 'zzz', usageOf(['spotify', 9])), [])
  assert.deepEqual(searchApps(APPS, '   ', usageOf(['spotify', 9])), [])
  assert.deepEqual(ids(searchApps([...APPS, app('x', 'Xbox')], 'xb', usageOf(['spotify', 9]))), ['x'], 'app usado que não casa não aparece')
})

test('o uso não muda a lista de entrada nem repete app', () => {
  const copy = [...APPS]
  const r = searchApps(APPS, 's', usageOf(['sticky', 4]))
  assert.deepEqual(APPS, copy)
  assert.equal(new Set(ids(r)).size, r.length)
})

test('recordLaunch: cria com n=1, soma e marca o instante; não altera a lista de entrada', () => {
  const a = H.recordLaunch([], 'x', 10)
  assert.deepEqual(a, [{ id: 'x', n: 1, last: 10 }])
  const frozen = Object.freeze([Object.freeze({ id: 'x', n: 1, last: 10 })])
  const b = H.recordLaunch(frozen, 'x', 20)
  assert.deepEqual(b, [{ id: 'x', n: 2, last: 20 }])
  assert.deepEqual(frozen, [{ id: 'x', n: 1, last: 10 }])
  assert.deepEqual(H.recordLaunch(b, 'y', 30), [{ id: 'x', n: 2, last: 20 }, { id: 'y', n: 1, last: 30 }])
  assert.deepEqual(H.recordLaunch(b, '', 30), b, 'AppID vazio não entra')
})

test('o histórico guarda no máximo 200 apps e tira o que foi aberto há mais tempo', () => {
  assert.equal(H.LAUNCH_HISTORY_MAX, 200)
  let list = []
  for (let i = 0; i < 205; i++) list = H.recordLaunch(list, 'app' + i, 1000 + i)
  assert.equal(list.length, 200)
  assert.ok(!list.some((e) => e.id === 'app0' || e.id === 'app4'), 'os 5 mais antigos saíram')
  assert.ok(list.some((e) => e.id === 'app204'), 'o mais novo ficou')
  // um app antigo reaberto escapa da poda
  let again = H.recordLaunch(list, 'app10', 5000)
  again = H.recordLaunch(again, 'novo', 5001)
  assert.equal(again.length, 200)
  assert.ok(again.some((e) => e.id === 'app10' && e.n === 2))
})

test('parseHistory: lixo, tipos errados, repetidos e vazio nunca lançam', () => {
  for (const raw of [null, undefined, '', 'não é json', '{}', '"x"', '123', 'null']) assert.deepEqual(H.parseHistory(raw), [], String(raw))
  const raw = JSON.stringify([{ id: 'a', n: 3, last: 7 }, { id: 'a', n: 9, last: 9 }, { id: '', n: 1, last: 1 }, { id: 'b', n: 0, last: 1 }, { id: 'c', n: 'x', last: 1 }, { id: 'd', n: 2 }, null, 5, { id: 'e', n: 2.9, last: 4, extra: 'não guarda' }])
  assert.deepEqual(H.parseHistory(raw), [{ id: 'a', n: 3, last: 7 }, { id: 'e', n: 2, last: 4 }])
})

test('load e save: só id, n e last; a chave tem versão; armazenamento ausente ou que recusa não derruba', () => {
  assert.equal(H.LAUNCH_HISTORY_KEY, 'notch.launchHistory.v1')
  const data = new Map()
  const store = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
  assert.deepEqual(H.loadHistory(store), [])
  H.saveHistory([{ id: 'a', n: 2, last: 5 }], store)
  assert.equal(data.get('notch.launchHistory.v1'), '[{"id":"a","n":2,"last":5}]')
  assert.deepEqual(H.loadHistory(store), [{ id: 'a', n: 2, last: 5 }])
  const broken = { getItem: () => { throw new Error('bloqueado') }, setItem: () => { throw new Error('cheio') } }
  assert.deepEqual(H.loadHistory(broken), [])
  assert.doesNotThrow(() => H.saveHistory([{ id: 'a', n: 1, last: 1 }], broken))
  assert.deepEqual(H.loadHistory(null), [])
  assert.doesNotThrow(() => H.saveHistory([], null))
})

test('o resto do launcher não muda: prefixos e comandos de energia seguem iguais', () => {
  assert.equal(parseLauncherQuery('>desl').kind, 'commands')
  assert.equal(parseLauncherQuery('= 2+2').kind, 'calc')
  const ctx = { caps: { platform: 'windows', caps: {} }, modules: {}, game: false, layout: 'notch', powerAvailable: false, muted: false, hibernate: true, countdown: true }
  assert.ok(searchCommands(ctx, 'desl').some((c) => c.id === 'system.shutdown'), '">" acha Desligar o computador')
  assert.ok(!searchCommands(ctx, 'desl', { prefix: false }).some((c) => c.id === 'system.shutdown'), 'sem ">" os comandos de energia não entram')
})

test('ligação na interface: grava só pelo launch do apps-tab, só fora do celular, e não manda nada ao host', () => {
  const tab = read('../../src/components/apps-tab.tsx')
  assert.match(tab, /const remote = useRemote\(\)/)
  assert.match(tab, /useState<LaunchEntry\[\]>\(\(\) => \(remote \? \[\] : loadHistory\(\)\)\)/, 'no celular nem lê')
  assert.match(tab, /useMemo\(\(\) => \(remote \? NO_USAGE : toUsage\(history\)\)/, 'no celular a busca fica só pelo texto')
  assert.match(tab, /searchApps\(apps, query, usage\)/)
  assert.match(tab, /if \(!remote\) \{[^}]*recordLaunch\(history, app\.id, Date\.now\(\)\)[^}]*saveHistory\(next\)/s, 'grava só fora do celular')
  assert.equal((tab.match(/recordLaunch\(/g) ?? []).length, 1, 'um único ponto de registro (o launch)')
  const lib = read('../../src/lib/launch-history.ts')
  assert.ok(!/\bsend\b|bridge/.test(lib), 'a lib do histórico não fala com o host')
  assert.ok(!/history|usage/i.test(read('../../src/lib/bridge.ts')), 'o contrato com o host não ganhou nada')
})
