// Docs › Documentação num lugar só: links, citações, linha Estado dos planos, tamanho do quadro, arquivos soltos e endereço privado.
// Rodar (em notch2/ui): node --test tools/testes/docs.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url))
const SELF = 'notch2/ui/tools/testes/docs.test.mjs' // os casos falsos daqui não contam
const BOARD_LIMIT = 14000
const DOC_ROOT = ['README.md', 'feito.md', 'ideias-para-depois.md', 'quadro.md', 'refatoracao-modos-notch-dock.md', 'release-notas-modelo.md', 'retomada.md']
const CODE = /\.(m?[jt]s|cjs|tsx|jsx|ps1|psm1|cs|sh|ya?ml|json|cmd|css|html)$/i
// onde cada plano tem de aparecer, conforme a linha Estado
const HOME_BY_STATE = { feito: 'docs/feito.md', parcial: 'docs/quadro.md', travado: 'docs/quadro.md', arquivado: 'docs/ideias-para-depois.md' }

const lineOf = (text, index) => text.slice(0, index).split('\n').length
const slash = (p) => p.replace(/\\/g, '/')
/** Troca os blocos de código por linhas vazias, para não ler exemplo como link */
const withoutFences = (text) => text.replace(/^ *```[\s\S]*?^ *```/gm, (b) => b.replace(/[^\n]/g, ''))

/** Links relativos que não existem */
export function brokenLinks(file, text, exists) {
  const found = []
  const clean = withoutFences(text)
  for (const m of clean.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = m[1].split('#')[0]
    if (!target || /^[a-z]+:/i.test(target) || /[<>*…]/.test(target)) continue
    const path = posix.normalize(posix.join(posix.dirname(file), slash(target))).replace(/\/$/, '')
    if (!exists(path)) found.push(`${file}:${lineOf(clean, m.index)}: link para "${m[1]}" que não existe. Corrija o caminho ou tire o link.`)
  }
  return found
}

/** Caminhos docs/….md e notch2/….md citados que não existem */
export function missingPaths(file, text, exists) {
  const found = []
  for (const m of text.matchAll(/(?<![\w.-])((?:docs|notch2)[\\/][\w.\\/-]*?\.md)(?![\w])/g)) {
    const before = text.slice(Math.max(0, m.index - 200), m.index)
    if (/https?:\/\/\S*$/.test(before)) continue
    const path = posix.normalize(slash(m[1].replace(/\\\.md$/, '.md'))) // ".md" escapado dentro de uma regex
    if (!exists(path)) found.push(`${file}:${lineOf(text, m.index)}: cita "${m[1]}", que não existe. Se o arquivo mudou de lugar, atualize o caminho (antigos ficam em docs/historico/).`)
  }
  return found
}

/** Números de seção dos títulos: "## 3. X" → 3, "### 8.8 Y" → 8.8, "## N2 Z" → N2 */
export function headingNumbers(text) {
  const numbers = new Set()
  for (const m of text.matchAll(/^#{1,6}\s+(?:§\s*)?([A-Z]{0,3}\d+(?:\.\d+)*[a-z]?)(?=[\s.):,-]|$)/gm)) numbers.add(m[1])
  return numbers
}

/** Citações "CONTRATOS §2, §3 e §5" ou "docs/planos/x.md §4" cuja seção não existe no alvo */
export function missingSections(file, text, read) {
  const found = []
  const cite = /(?:(CONTRATOS)(?:\.md)?|(docs[\\/][\w.\\/-]+?\.md))`?(?:\]\([^)]*\))?\s*(§\s*[\w.]*\w(?:\s*(?:,|e|a|ou|\/|–|-)\s*§\s*[\w.]*\w)*)/g
  for (const m of text.matchAll(cite)) {
    const target = m[1] ? 'notch2/CONTRATOS.md' : posix.normalize(slash(m[2]))
    const doc = read(target)
    if (doc === null) continue // o caminho que falta já é acusado em missingPaths
    const numbers = headingNumbers(doc)
    for (const n of m[3].matchAll(/§\s*([\w.]*\w)/g)) {
      if (!/\d/.test(n[1])) continue // "§N" de exemplo
      if (!numbers.has(n[1])) found.push(`${file}:${lineOf(text, m.index)}: cita ${target} §${n[1]}, mas não há título com esse número lá.`)
    }
  }
  return found
}

/** Citações arquivo.md › "Título" sem título com esse nome no arquivo */
export function missingTitles(file, text, read) {
  const found = []
  for (const m of text.matchAll(/([\w.\\/-]*\w\.md)`?(?:\]\([^)]*\))?\s*›\s*"([^"\n]+)"/g)) {
    const name = slash(m[1])
    const tries = [posix.join(posix.dirname(file), name), name, posix.join('docs', name)].map((p) => posix.normalize(p))
    const target = tries.find((p) => read(p) !== null)
    if (!target) continue // arquivo de outro lugar (memória do Claude, outra máquina)
    const titles = [...read(target).matchAll(/^#{1,6}\s+(.+)$/gm)].map((h) => h[1].trim())
    if (!titles.some((t) => t === m[2] || t.startsWith(`${m[2]} (`))) found.push(`${file}:${lineOf(text, m.index)}: cita ${target} › "${m[2]}", mas não há esse título lá.`)
  }
  return found
}

/** A linha Estado do plano: { state } ou { error } */
export function planState(file, text) {
  const head = text.split('\n').slice(0, 6)
  const lines = head.filter((l) => l.startsWith('> **Estado ('))
  const help = `Ponha logo abaixo do título: > **Estado (dd/mm/aaaa): ${Object.keys(HOME_BY_STATE).join('|')}.** ...`
  if (lines.length !== 1) return { error: `${file}:1: ${lines.length} linhas de Estado nas 6 primeiras (precisa de uma só). ${help}` }
  const m = /^> \*\*Estado \(\d{2}\/\d{2}\/\d{4}\): ([a-zá-ú]+)\./.exec(lines[0])
  if (!m || !(m[1] in HOME_BY_STATE)) return { error: `${file}:${head.indexOf(lines[0]) + 1}: linha de Estado fora do padrão. ${help}` }
  return { state: m[1] }
}

/** Plano que não aparece no arquivo que o estado dele pede */
export function uncovered(file, state, read) {
  const home = HOME_BY_STATE[state]
  const name = posix.basename(file)
  const text = read(home)
  if (text !== null && new RegExp(`planos/${name.replace(/\./g, '\\.')}`).test(text)) return []
  return [`${file}:1: plano "${state}" não aparece em ${home}. Ponha uma linha com o link planos/${name} lá, ou corrija o Estado.`]
}

export function boardProblems(text) {
  const found = []
  if (text.length > BOARD_LIMIT) found.push(`docs/quadro.md:1: o quadro passou do limite (${text.length} de ${BOARD_LIMIT} caracteres): mova o que foi juntado para \`docs/feito.md\`.`)
  for (const m of text.matchAll(/~~|✅/g)) found.push(`docs/quadro.md:${lineOf(text, m.index)}: item riscado ou marcado como feito: tire do quadro e ponha em \`docs/feito.md\`.`)
  return found
}

export function looseDocs(files) {
  return files
    .filter((f) => posix.dirname(f) === 'docs' && !DOC_ROOT.includes(posix.basename(f)))
    .map((f) => `${f}:1: documento solto em docs/: mova para docs/planos/ ou docs/historico/.`)
}

export function privateAddresses(file, text) {
  return [...text.matchAll(/tail[0-9a-f]{6}\.ts\.net/gi)].map((m) => `${file}:${lineOf(text, m.index)}: endereço real do Tailscale: troque por tailX.ts.net.`)
}

// ---------- o repositório de verdade ----------

const FILES = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64e6 })
  .split('\0')
  .filter((f) => f && existsSync(join(ROOT, f)) && statSync(join(ROOT, f)).isFile())
const cache = new Map()
const read = (path) => {
  if (!cache.has(path)) {
    const full = join(ROOT, path)
    cache.set(path, existsSync(full) && statSync(full).isFile() ? readFileSync(full, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n') : null)
  }
  return cache.get(path)
}
const exists = (path) => existsSync(join(ROOT, dirname(path), posix.basename(path)))
/** Registro da época: as citações de dentro não são conferidas */
const isRecord = (f) => f === 'LOG.md' || f.startsWith('docs/planos/') || f.startsWith('docs/historico/')
const live = FILES.filter((f) => f !== SELF && !isRecord(f) && (f.endsWith('.md') || CODE.test(f)))
const liveDocs = live.filter((f) => f.endsWith('.md'))
const plans = FILES.filter((f) => f.startsWith('docs/planos/') && f.endsWith('.md'))
const none = (list) => assert.equal(list.length, 0, `\n${list.join('\n')}`)

test('a lista de arquivos foi lida', () => {
  assert.ok(liveDocs.includes('README.md') && liveDocs.includes('docs/quadro.md') && plans.length > 50 && live.length > liveDocs.length)
})

test('links relativos dos docs vivos existem', () => none(liveDocs.flatMap((f) => brokenLinks(f, read(f), exists))))
test('caminhos docs/ e notch2/ citados existem', () => none(live.flatMap((f) => missingPaths(f, read(f), exists))))
test('seções (§) citadas existem', () => none(live.flatMap((f) => missingSections(f, read(f), read))))
test('títulos citados com › existem', () => none(live.flatMap((f) => missingTitles(f, read(f), read))))

test('cada plano tem uma linha Estado e aparece onde o estado pede', () => {
  none(plans.flatMap((f) => {
    const { state, error } = planState(f, read(f))
    return error ? [error] : uncovered(f, state, read)
  }))
})

test('o quadro é curto e só tem o que está aberto', () => none(boardProblems(read('docs/quadro.md'))))
test('nada solto na raiz de docs/', () => none(looseDocs(FILES)))
test('nenhum doc traz o endereço real do Tailscale', () => none(FILES.filter((f) => f.endsWith('.md')).flatMap((f) => privateAddresses(f, read(f)))))

// ---------- as checagens reprovam o que é para reprovar ----------

const docs = { 'docs/planos/a.md': '# A\n## 1. Um\n### 2.3 Dois\n## N2 Três\n', 'notch2/CONTRATOS.md': '## 2. Mensagens\n## 3. Arquivos\n', 'NOTCH2.md': '## Roteiro e perguntas pendentes\n', 'docs/feito.md': '[a](planos/a.md)', 'docs/quadro.md': '' }
const fakeRead = (p) => docs[p] ?? null
const fakeExists = (p) => p in docs

test('falso: link quebrado e caminho que não existe são acusados', () => {
  assert.equal(brokenLinks('docs/x.md', '[ok](planos/a.md) [ruim](planos/b.md) [site](https://x.y) [âncora](#z)', fakeExists).length, 1)
  assert.equal(missingPaths('a.ps1', '# ver docs\\planos\\a.md e docs/nada.md', fakeExists).length, 1)
})

test('falso: seção e título que não existem são acusados, inclusive em lista', () => {
  assert.equal(missingSections('x', 'CONTRATOS §2 e §3; `docs/planos/a.md` §2.3, §N2 e §1', fakeRead).length, 0)
  assert.equal(missingSections('x', '`CONTRATOS.md` §99', fakeRead).length, 1)
  assert.equal(missingSections('x', 'CONTRATOS §2, §3 e §5', fakeRead).length, 1)
  assert.equal(missingSections('x', '`docs/planos/a.md` §99', fakeRead).length, 1)
  assert.equal(missingTitles('x.md', '`NOTCH2.md` › "Roteiro e perguntas pendentes"', fakeRead).length, 0)
  assert.equal(missingTitles('x.md', '`NOTCH2.md` › "Sumiu"', fakeRead).length, 1)
})

test('falso: plano sem Estado, fora do padrão, repetido ou sem lugar é acusado', () => {
  const ok = '# P\n\n> **Estado (25/12/2026): feito.** x\n'
  assert.equal(planState('p.md', ok).state, 'feito')
  assert.ok(planState('p.md', '# P\n\ntexto\n').error)
  assert.ok(planState('p.md', '# P\n\n> **Estado (25/12/2026): pronto.**\n').error)
  assert.ok(planState('p.md', `${ok}> **Estado (25/12/2026): feito.**\n`).error)
  assert.equal(uncovered('docs/planos/a.md', 'feito', fakeRead).length, 0)
  assert.equal(uncovered('docs/planos/a.md', 'parcial', fakeRead).length, 1)
})

test('falso: quadro grande ou riscado, doc solto e endereço real são acusados', () => {
  assert.equal(boardProblems('curto').length, 0)
  assert.equal(boardProblems('x'.repeat(BOARD_LIMIT + 1)).length, 1)
  assert.equal(boardProblems('~~velho~~ ✅').length, 3)
  assert.equal(looseDocs(['docs/quadro.md', 'docs/novo.md', 'docs/planos/a.md']).length, 1)
  assert.equal(privateAddresses('x.md', `pc.tail${'0a1b2c'}.ts.net e pc.tailX.ts.net`).length, 1)
})
