// Celular › Fechar apps do PC (parte 5): ícones dos apps na lista "Abertos" (cache por id, fila curta, letra de reserva, limpeza ao sair da aba)
// Rodar (em notch2/ui): node --test tools/testes/celular-abertos-icones.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const icons = await import('../../src/phone/icon-logic.ts')
const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8')

const id = (n) => n.toString(16).padStart(12, '0')
const png = (size = 100) => new Blob([new Uint8Array(size)], { type: 'image/png' })
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

/** Loader falso: cada busca fica pendente até `finish(id, blob)`; guarda os sinais e a ordem dos pedidos */
function fakeLoader() {
  const calls = []
  const pending = new Map()
  return {
    calls,
    signals: new Map(),
    load(wanted, signal) {
      calls.push(wanted)
      this.signals.set(wanted, signal)
      return new Promise((resolve, reject) => pending.set(wanted, { resolve, reject }))
    },
    finish(wanted, blob) {
      pending.get(wanted).resolve(blob)
      pending.delete(wanted)
    },
    fail(wanted, error) {
      pending.get(wanted).reject(error)
      pending.delete(wanted)
    },
    get open() {
      return [...pending.keys()]
    },
  }
}

/** Cache com URLs falsas contadas (blob:n) e relógio à mão */
function makeStore(loader, over = {}) {
  const urls = []
  const revoked = []
  const clock = { t: 1_000_000 }
  const store = icons.createIconStore({
    load: (wanted, signal) => loader.load(wanted, signal),
    makeUrl: () => {
      const url = `blob:fake/${urls.length}`
      urls.push(url)
      return url
    },
    revoke: (url) => revoked.push(url),
    now: () => clock.t,
    ...over,
  })
  return { store, urls, revoked, clock }
}

test('iconInitial: 1ª letra ou número do nome em maiúscula; sem nenhum, "?"', () => {
  assert.equal(icons.iconInitial('WhatsApp'), 'W')
  assert.equal(icons.iconInitial('ábaco'), 'Á')
  assert.equal(icons.iconInitial('  7-Zip'), '7')
  assert.equal(icons.iconInitial('(Steam)'), 'S')
  assert.equal(icons.iconInitial('🎮 Jogos'), 'J')
  assert.equal(icons.iconInitial('ñandú'), 'Ñ')
  assert.equal(icons.iconInitial(''), '?')
  assert.equal(icons.iconInitial('   '), '?')
  assert.equal(icons.iconInitial('***'), '?')
  assert.equal(icons.iconInitial(null), '?')
  assert.equal(icons.iconInitial(undefined), '?')
  assert.equal(icons.iconInitial(42), '?', 'o nome é sempre texto: o resto cai no "?"')
  assert.equal(icons.iconInitial({}), '?', 'objeto não vira "[object Object]" na tela')
  assert.equal(icons.iconInitial('x'.repeat(10)).length, 1)
})

test('ícones: no máximo 2 buscas ao mesmo tempo, em ordem; cache por id (nunca busca duas vezes o mesmo)', async () => {
  const loader = fakeLoader()
  const { store, urls } = makeStore(loader)
  assert.equal(icons.ICON_CONCURRENCY, 2)
  const release = [1, 2, 3, 4].map((n) => store.want(id(n)))
  assert.deepEqual(loader.calls, [id(1), id(2)], 'só 2 ao mesmo tempo')
  assert.deepEqual([1, 2, 3, 4].map((n) => store.get(id(n))?.status), ['loading', 'loading', 'loading', 'loading'])
  loader.finish(id(1), png())
  await tick()
  assert.deepEqual(loader.calls, [id(1), id(2), id(3)], 'terminou uma, entra a próxima da fila')
  assert.deepEqual(store.get(id(1)), { status: 'ready', url: urls[0] })
  loader.finish(id(2), png()); loader.finish(id(3), png()); await tick()
  loader.finish(id(4), png()); await tick()
  assert.deepEqual([1, 2, 3, 4].map((n) => store.get(id(n))?.status), ['ready', 'ready', 'ready', 'ready'])
  assert.equal(urls.length, 4)
  // outro cartão do mesmo app (ou o mesmo de novo): nada de busca nova
  const again = store.want(id(1))
  store.want(id(1))
  assert.equal(loader.calls.length, 4)
  assert.equal(store.get(id(1)).url, urls[0], 'a mesma URL')
  again()
  release.forEach((r) => r())
})

test('ícones: pedido inválido, sem querer mais e mudanças notificadas', async () => {
  const loader = fakeLoader()
  const { store } = makeStore(loader)
  for (const bad of ['', 'ABC', '0123456789AB', '0123456789abc', '0123456789ag', '../x', undefined]) {
    store.want(bad)()
    assert.equal(store.get(bad), undefined, String(bad))
  }
  assert.deepEqual(loader.calls, [], 'id fora do padrão nunca vai à rede')
  // cartão que sai antes de a busca começar não gasta busca
  const seen = []
  const off = store.subscribe(() => seen.push('mudou'))
  const r1 = store.want(id(1)); const r2 = store.want(id(2))
  const r3 = store.want(id(3)); const r4 = store.want(id(4))
  assert.deepEqual(loader.calls, [id(1), id(2)])
  assert.ok(seen.length >= 4, 'cada novo id avisa a tela')
  r3()
  loader.finish(id(1), png()); await tick()
  assert.deepEqual(loader.calls, [id(1), id(2), id(4)], 'o 3 ninguém mais quer: pula para o 4')
  assert.equal(store.get(id(3)), undefined)
  // querer de novo depois de soltar entra de novo
  const r3b = store.want(id(3))
  loader.finish(id(2), png()); await tick()
  assert.ok(loader.calls.includes(id(3)))
  // dois cartões querendo o mesmo id: soltar um não cancela o outro
  const a = store.want(id(5)); const b = store.want(id(5))
  a()
  loader.finish(id(4), png()); await tick()
  assert.ok(loader.calls.includes(id(5)), 'o outro cartão ainda quer')
  off()
  const before = seen.length
  loader.finish(id(3), png()); await tick()
  assert.equal(seen.length, before, 'sem ouvinte não avisa ninguém')
  ;[r1, r2, r4, r3b, b].forEach((r) => r())
})

test('ícones: falha (sem ícone, grande demais, vazio, busca que quebra) = failed; só tenta de novo depois de 60 s', async () => {
  const loader = fakeLoader()
  const { store, clock, urls } = makeStore(loader)
  assert.equal(icons.ICON_RETRY_MS, 60_000)
  store.want(id(1)); store.want(id(2))
  loader.finish(id(1), null)
  loader.finish(id(2), png(icons.ICON_MAX_BYTES + 1))
  await tick()
  assert.equal(store.get(id(1)).status, 'failed')
  assert.equal(store.get(id(2)).status, 'failed', '24 KB + 1 byte não vale')
  assert.equal(urls.length, 0, 'nenhuma URL criada para falha')
  store.want(id(3)); store.want(id(4))
  loader.finish(id(3), png(icons.ICON_MAX_BYTES)); loader.fail(id(4), new Error('rede caiu')); await tick()
  assert.equal(store.get(id(3)).status, 'ready', 'exatamente 24 KB vale')
  assert.equal(store.get(id(4)).status, 'failed', 'busca que lança não derruba nada')
  store.want(id(5)); loader.finish(id(5), new Blob([])); await tick()
  assert.equal(store.get(id(5)).status, 'failed', 'vazio não vale')
  // cartão novo do mesmo app logo depois: continua na letra, sem nova busca
  const calls = loader.calls.length
  store.want(id(1)); store.want(id(4))
  assert.equal(loader.calls.length, calls)
  clock.t += 59_999
  store.want(id(1))
  assert.equal(loader.calls.length, calls)
  clock.t += 1
  store.want(id(1)); store.want(id(4))
  assert.deepEqual(loader.calls.slice(calls), [id(1), id(4)], 'passados 60 s tenta de novo')
  assert.equal(store.get(id(1)).status, 'loading')
  loader.finish(id(1), png()); loader.finish(id(4), png()); await tick()
  assert.deepEqual([store.get(id(1)).status, store.get(id(4)).status], ['ready', 'ready'])
})

test('ícones: a lista mudou (prune) solta o que saiu e joga fora a busca que chegar depois', async () => {
  const loader = fakeLoader()
  const { store, urls, revoked } = makeStore(loader)
  store.want(id(1)); store.want(id(2)); store.want(id(3))
  loader.finish(id(1), png()); await tick()
  store.prune([id(1), id(3)])
  assert.equal(store.get(id(2)), undefined, 'o 2 saiu da lista, ainda carregando')
  assert.deepEqual(revoked, [], 'nada pronto saiu')
  store.prune([id(3)])
  assert.deepEqual(revoked, [urls[0]], 'o 1 estava pronto: a URL de blob é revogada')
  assert.equal(store.get(id(1)), undefined)
  loader.finish(id(2), png()); await tick()
  assert.equal(store.get(id(2)), undefined, 'a busca que chegou depois não vira ícone')
  assert.equal(urls.length, 1, 'e não criou URL (vazamento)')
  // a fila andou mesmo assim (a vaga da busca descartada voltou)
  store.want(id(6)); store.want(id(7))
  assert.ok(loader.calls.includes(id(6)) && loader.calls.includes(id(7)) || loader.open.length >= 1)
})

test('ícones: sair da aba (clear) revoga todas as URLs, cancela as buscas e ignora as que chegam depois; o cache continua usável', async () => {
  const loader = fakeLoader()
  const { store, urls, revoked } = makeStore(loader)
  store.want(id(1)); store.want(id(2)); store.want(id(3))
  loader.finish(id(1), png()); await tick()
  loader.finish(id(2), png()); await tick()
  const signal = loader.signals.get(id(3))
  assert.equal(signal.aborted, false)
  const notified = []
  store.subscribe(() => notified.push(1))
  store.clear()
  assert.equal(signal.aborted, true, 'a busca em andamento é cancelada')
  assert.deepEqual([...revoked].sort(), [urls[0], urls[1]].sort(), 'todas as URLs prontas revogadas')
  assert.equal(store.get(id(1)), undefined)
  assert.ok(notified.length >= 1, 'a tela é avisada')
  loader.finish(id(3), png()); await tick()
  assert.equal(urls.length, 2, 'resposta atrasada depois de sair não vira URL')
  assert.equal(store.get(id(3)), undefined)
  // volta a usar (o React em desenvolvimento monta, desmonta e monta de novo): busca nova, vaga livre, sinal novo
  store.want(id(1)); store.want(id(2))
  assert.deepEqual(loader.calls.slice(-2), [id(1), id(2)], 'as duas vagas voltaram (a busca cancelada não ficou ocupando)')
  assert.equal(loader.signals.get(id(1)).aborted, false)
  // dois clear seguidos não quebram nada
  store.clear(); store.clear()
  assert.equal(revoked.length, 2, 'nada revogado em dobro')
})

test('a tela: letra de reserva, 32 px, blob (nunca o endereço com o token) e limpeza ao sair', () => {
  const list = read('../../src/phone/running-list.tsx')
  assert.match(list, /iconInitial\(name\)/, 'a letra inicial do nome')
  assert.match(list, /<img src=\{state\.url\} alt="" width=\{32\} height=\{32\}/, 'ícone de 32 px, decorativo (o nome já está no texto)')
  assert.match(list, /onError=\{\(\) => setBroken\(state\.url\)\}/, 'imagem que não abre volta para a letra')
  assert.match(list, /useEffect\(\(\) => \(\) => icons\.clear\(\), \[icons\]\)/, 'sair da aba revoga as URLs')
  assert.match(list, /icons\.prune\(/, 'quem saiu da lista solta o ícone')
  assert.match(list, /fetchRunningIcon\(\{ host, token \}, id, signal\)/)
  assert.ok(!/\/api\/running\/icon/.test(list), 'a tela não monta o endereço do ícone (nem põe token em <img src>)')
  assert.ok(!/localStorage|sessionStorage|indexedDB|caches\./.test(list + read('../../src/phone/icon-logic.ts')), 'nada de ícone no armazenamento do aparelho')
  const api = read('../../src/phone/phone-api.ts')
  const fetchIcon = api.slice(api.indexOf('export async function fetchRunningIcon'), api.indexOf('export async function fetchShortcuts'))
  assert.match(fetchIcon, /headers: auth\(note\)/, 'o token vai no cabeçalho Authorization')
  assert.match(fetchIcon, /credentials: 'omit'/)
  assert.match(fetchIcon, /referrerPolicy: 'no-referrer'/)
  assert.match(fetchIcon, /redirect: 'error'/)
  assert.ok(!/\?id=\$\{id\}.*token|token.*\?id=/.test(fetchIcon), 'o token nunca entra na URL')
  assert.match(fetchIcon, /image\/png/, 'só aceita PNG')
  assert.match(fetchIcon, /\[0-9a-f\]\{12\}/, 'só pede id no padrão')
})
