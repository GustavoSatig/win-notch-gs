// Busca de arquivos (lib/file-search.ts e o prefixo "/" do lib/launcher.ts): regras do texto, a lista de programas que só se mostram na pasta
// (a mesma do host), a validação da resposta do host e a data relativa.
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const fs = await import('../../src/lib/file-search.ts')
const { parseLauncherQuery } = await import('../../src/lib/launcher.ts')
const { can, DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')

const HOST_CS = readFileSync(fileURLToPath(new URL('../../../host/file-search.cs', import.meta.url)), 'utf8')

// ---------- texto ----------

test('texto: letras e números contam (acento e dígito também); o resto só separa', () => {
  assert.equal(fs.fileSearchChars(''), 0)
  assert.equal(fs.fileSearchChars('  '), 0)
  assert.equal(fs.fileSearchChars('a'), 1)
  assert.equal(fs.fileSearchChars('relatório 2024'), 13)
  assert.equal(fs.fileSearchChars("';--%_ []"), 0, 'símbolos não são letras')
  assert.equal(fs.FILE_SEARCH_MIN_CHARS, 2)
})

test('texto: o que vai ao host é aparado e tem no máximo 80 caracteres', () => {
  assert.equal(fs.fileSearchText('  relat  '), 'relat')
  assert.equal(fs.fileSearchText('x'.repeat(200)).length, 80)
  assert.equal(fs.FILE_SEARCH_MAX_TEXT, 80)
  assert.equal(fs.fileSearchText(''), '')
})

test('resultado velho: só serve esmaecido quando um texto continua o outro (digitando ou apagando)', () => {
  assert.equal(fs.fileTextsRelated('rel', 'rela'), true)
  assert.equal(fs.fileTextsRelated('rela', 'rel'), true)
  assert.equal(fs.fileTextsRelated('Rel', 'rel'), true)
  assert.equal(fs.fileTextsRelated('rel', 'foto'), false)
  assert.equal(fs.fileTextsRelated('', 'rel'), false)
  assert.equal(fs.fileTextsRelated('rel', ''), false)
})

// ---------- prefixo "/" ----------

test('prefixo "/": arquivos; espaços antes não contam; sozinha e com texto', () => {
  assert.deepEqual(parseLauncherQuery('/relat'), { kind: 'files', text: 'relat' })
  assert.deepEqual(parseLauncherQuery('/ relat mensal'), { kind: 'files', text: ' relat mensal' })
  assert.deepEqual(parseLauncherQuery('  /relat'), { kind: 'files', text: 'relat' })
  assert.deepEqual(parseLauncherQuery('/'), { kind: 'files', text: '' })
  assert.equal(parseLauncherQuery('a/b').kind, 'apps', 'só vale no começo')
})

test('prefixo "/": não briga com "=" nem com ">"', () => {
  assert.equal(parseLauncherQuery('= 4/2').kind, 'calc')
  assert.equal(parseLauncherQuery('> jogo').kind, 'commands')
  assert.equal(parseLauncherQuery('=/').kind, 'calc')
  assert.equal(parseLauncherQuery('>/').kind, 'commands')
  assert.equal(parseLauncherQuery('/=').kind, 'files')
})

test('prefixo "/": sem a capacidade fileSearch (Linux) a barra é texto comum da busca de apps', () => {
  assert.deepEqual(parseLauncherQuery('/usr', { files: false }), { kind: 'apps', text: '/usr' })
  assert.equal(parseLauncherQuery('/usr', { files: true }).kind, 'files')
  assert.equal(parseLauncherQuery('/usr').kind, 'files')
  assert.equal(can(DEFAULT_CAPABILITIES, 'fileSearch'), true, 'host antigo (chave ausente) vale "sim"')
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { fileSearch: false } }, 'fileSearch'), false)
})

// ---------- programas e scripts só se mostram na pasta ----------

test('programas e scripts: o Enter só mostra na pasta (a lista do plano)', () => {
  for (const name of ['a.exe', 'a.msi', 'a.lnk', 'a.bat', 'a.cmd', 'a.ps1', 'a.vbs', 'a.js', 'a.wsf', 'a.hta', 'a.reg', 'a.scr', 'a.com', 'A.EXE', 'run.Ps1']) {
    assert.equal(fs.opensAsReveal(name), true, name)
  }
  for (const name of ['a.pdf', 'a.docx', 'a.md', 'a.png', 'exe', 'a.exe.pdf', 'a', 'a.jsx', 'relatório 2024.xlsx', 'pasta']) {
    assert.equal(fs.opensAsReveal(name), false, name)
  }
})

test('programas e scripts: ponto e espaço no fim do nome não escondem a extensão (o Windows os ignora)', () => {
  assert.equal(fs.opensAsReveal('a.exe.'), true)
  assert.equal(fs.opensAsReveal('a.ps1 '), true)
  assert.equal(fs.opensAsReveal('a.exe. .'), true)
})

test('programas e scripts: a lista da interface é a mesma do host (file-search.cs, RunnableExt)', () => {
  const block = HOST_CS.match(/RunnableExt = new HashSet<string>\(StringComparer\.OrdinalIgnoreCase\) \{([^}]*)\}/)
  assert.ok(block, 'RunnableExt não achado no host')
  const host = [...block[1].matchAll(/"(\.[a-z0-9]+)"/g)].map((m) => m[1]).sort()
  assert.deepEqual([...fs.OPENS_AS_REVEAL_EXT].sort(), host)
})

test('tipos: os tipos que o host devolve são os que a interface conhece', () => {
  const body = HOST_CS.slice(HOST_CS.indexOf('public static string KindOf'), HOST_CS.indexOf('public static long ToMs'))
  const hostKinds = [...new Set([...body.matchAll(/return "([a-z]+)"/g)].map((m) => m[1]))].sort()
  assert.deepEqual(hostKinds, ['archive', 'code', 'document', 'folder', 'music', 'other', 'picture', 'video'])
  for (const kind of hostKinds) {
    const parsed = fs.parseFileResults({ seq: 1, state: 'ok', items: [{ id: 'a', name: 'x', folder: '', kind, modified: null }] })
    assert.equal(parsed.items[0].kind, kind, kind)
  }
})

// ---------- resposta do host ----------

const item = (over = {}) => ({ id: 'f1-0', name: 'relatorio.pdf', folder: '~\\Downloads', kind: 'document', modified: 1_780_000_000_000, ...over })

test('resposta: um resultado bom passa inteiro', () => {
  const r = fs.parseFileResults({ seq: 3, state: 'ok', items: [item(), item({ id: 'f1-1', name: 'Pasta', kind: 'folder', modified: null })] })
  assert.equal(r.seq, 3)
  assert.equal(r.state, 'ok')
  assert.equal(r.items.length, 2)
  assert.deepEqual(r.items[0], item())
  assert.equal(r.items[1].modified, null)
})

test('resposta: estados desconhecidos, seq que não é número e lixo são recusados', () => {
  assert.equal(fs.parseFileResults(null), null)
  assert.equal(fs.parseFileResults('x'), null)
  assert.equal(fs.parseFileResults({ seq: '3', state: 'ok', items: [] }), null)
  assert.equal(fs.parseFileResults({ seq: Number.NaN, state: 'ok', items: [] }), null)
  assert.equal(fs.parseFileResults({ seq: 1, state: 'quebrado', items: [] }), null)
  for (const state of ['ok', 'empty', 'unavailable', 'error']) assert.equal(fs.parseFileResults({ seq: 1, state, items: [] }).state, state)
})

test('resposta: item sem id ou sem nome cai; tipo desconhecido vira other; data ruim vira null; pasta ausente vira vazio', () => {
  const r = fs.parseFileResults({
    seq: 1,
    state: 'ok',
    items: [item({ id: '' }), item({ name: '' }), null, 'x', item({ id: 'a', kind: 'exe' }), item({ id: 'b', modified: 'ontem' }), item({ id: 'c', modified: -5 }), item({ id: 'd', folder: undefined })],
  })
  assert.deepEqual(r.items.map((i) => i.id), ['a', 'b', 'c', 'd'])
  assert.equal(r.items[0].kind, 'other')
  assert.equal(r.items[1].modified, null)
  assert.equal(r.items[2].modified, null)
  assert.equal(r.items[3].folder, '')
})

test('resposta: no máximo 12 itens; items que não é lista dá lista vazia', () => {
  const many = Array.from({ length: 40 }, (_, i) => item({ id: 'f-' + i }))
  assert.equal(fs.parseFileResults({ seq: 1, state: 'ok', items: many }).items.length, 12)
  assert.equal(fs.FILE_RESULTS_MAX, 12)
  assert.deepEqual(fs.parseFileResults({ seq: 1, state: 'empty', items: 'x' }).items, [])
  assert.deepEqual(fs.parseFileResults({ seq: 1, state: 'empty' }).items, [])
})

test('resposta: o caminho do arquivo nunca entra no que a interface guarda (só id, nome, pasta, tipo e data)', () => {
  const r = fs.parseFileResults({ seq: 1, state: 'ok', items: [{ ...item(), path: 'C:\\Users\\ana\\segredo.pdf' }] })
  assert.deepEqual(Object.keys(r.items[0]).sort(), ['folder', 'id', 'kind', 'modified', 'name'])
})

// ---------- data relativa ----------

// Datas montadas no horário local (os testes não dependem do fuso da máquina)
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min, 0).getTime()
const NOW = at(2026, 12, 11, 15, 30)

test('data: agora, minutos e horas no mesmo dia', () => {
  assert.equal(fs.relativeDate(NOW - 20_000, NOW), 'agora')
  assert.equal(fs.relativeDate(NOW + 5_000, NOW), 'agora', 'relógio um pouco adiantado')
  assert.equal(fs.relativeDate(NOW - 5 * 60_000, NOW), 'há 5 min')
  assert.equal(fs.relativeDate(NOW - 59 * 60_000, NOW), 'há 59 min')
  assert.equal(fs.relativeDate(at(2026, 12, 11, 13, 0), NOW), 'há 2 h')
  assert.equal(fs.relativeDate(at(2026, 12, 11, 8, 15), NOW), 'há 7 h')
})

test('data: ontem, há N dias e a data (com o ano só quando não é o atual)', () => {
  assert.equal(fs.relativeDate(at(2026, 12, 10, 23, 50), NOW), 'ontem')
  assert.equal(fs.relativeDate(at(2026, 12, 10, 1, 0), NOW), 'ontem')
  assert.equal(fs.relativeDate(at(2026, 12, 8, 9, 0), NOW), 'há 3 dias')
  assert.equal(fs.relativeDate(at(2026, 12, 5, 9, 0), NOW), 'há 6 dias')
  assert.equal(fs.relativeDate(at(2026, 12, 4, 9, 0), NOW), '4 dez')
  assert.equal(fs.relativeDate(at(2026, 9, 14, 17, 33), NOW), '14 set')
  assert.equal(fs.relativeDate(at(2025, 11, 3, 10, 0), NOW), '3 nov 2025')
})

test('data: virada de dia conta pelo calendário, não pelas 24 h', () => {
  const justAfterMidnight = at(2026, 12, 11, 0, 20)
  assert.equal(fs.relativeDate(at(2026, 12, 10, 23, 40), justAfterMidnight), 'há 40 min')
  assert.equal(fs.relativeDate(at(2026, 12, 10, 22, 0), justAfterMidnight), 'ontem')
})

test('data: muito no futuro (relógio errado) mostra a data em vez de "agora"', () => {
  assert.equal(fs.relativeDate(at(2026, 12, 20, 9, 0), NOW), '20 dez')
})
