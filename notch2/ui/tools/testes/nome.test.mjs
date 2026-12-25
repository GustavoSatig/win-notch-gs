// Nome › O produto se chama Notch, sem o número: nenhum texto vivo do repositório pode trazer o nome antigo, e os títulos das janelas são iguais em todo lugar.
// Rodar (em notch2/ui): node --test tools/testes/nome.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url))
const SELF = 'notch2/ui/tools/testes/nome.test.mjs' // os exemplos daqui não contam

// "Notch 2.0" em qualquer grafia: espaço comum ou fixo, quebra de linha, hífen, ponto escapado numa regex
const OLD = /notch(?:[\s\u00a0#/*>|_-]|\\u00a0|&nbsp;|&#(?:160|xa0);)*2\s*\\?[.,]\s*0(?!\d)/gi
// registro da época: não muda
const isRecord = (f) => f === 'LOG.md' || f.startsWith('docs/planos/') || f.startsWith('docs/historico/')
// arquivo -> por que ainda pode ter o nome antigo
const ALLOWED = {
  'PLAN.md': 'fases antigas: "2.0" separa do notch/notch.ps1',
  'CLAUDE.md': 'regra do Gustavo: sai daqui quando o patch dele entrar',
  '.claude/agents/executor.md': 'idem',
  '.claude/agents/planejador.md': 'idem',
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length

/** Ocorrências do nome antigo, como "arquivo:linha: …" */
export function oldNames(file, text) {
  return [...text.matchAll(OLD)].map((m) => `${file}:${lineOf(text, m.index)}: "${m[0].replace(/\s+/g, ' ')}". O produto se chama Notch, sem o número.`)
}

// ---------- o regex em si ----------

// montados em pedaços para o teste não se acusar
const OLD_NAME = 'Notch ' + '2' + '.0'

test('pega as grafias do nome antigo', () => {
  const casos = [
    OLD_NAME,
    'Notch\n# ' + '2' + '.0',
    'Notch\u00a0' + '2' + '.0',
    'Notch ' + '2' + '\\.0',
    'notch' + '2' + '.0',
    'NOTCH ' + '2' + '.0',
    'Notch&nbsp;' + '2' + '.0',
    'Notch\\u00a0' + '2' + '.0',
  ]
  for (const c of casos) assert.equal(oldNames('x.md', c).length, 1, JSON.stringify(c))
})

test('deixa passar o que não é o nome antigo', () => {
  const casos = ['notch' + '2.ps1', 'notch' + '2/ui', 'Notch v0.10.0', 'notch #' + '2', 'Notch' + '2.Native', 'notch' + '2.vivo', 'Notch Dock', 'Notch 20']
  for (const c of casos) assert.deepEqual(oldNames('x.md', c), [], JSON.stringify(c))
})

// ---------- o repositório de verdade ----------

const FILES = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64e6 })
  .split('\0')
  .filter((f) => f && existsSync(join(ROOT, f)) && statSync(join(ROOT, f)).isFile())
const cache = new Map()
/** Texto do arquivo, ou null se for binário ou grande demais */
const read = (path) => {
  if (!cache.has(path)) {
    const full = join(ROOT, path)
    let text = null
    if (statSync(full).size < 4e6) {
      const buf = readFileSync(full)
      if (!buf.includes(0)) text = buf.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
    }
    cache.set(path, text)
  }
  return cache.get(path)
}
const live = FILES.filter((f) => f !== SELF && !isRecord(f))

test('a lista de arquivos foi lida', () => {
  assert.ok(FILES.length > 300, `só ${FILES.length} arquivos`)
  assert.ok(FILES.includes('README.md'))
})

test('nenhum texto vivo traz o nome antigo', () => {
  const found = []
  for (const f of live) {
    if (f in ALLOWED) continue
    const text = read(f)
    if (text) found.push(...oldNames(f, text))
  }
  assert.deepEqual(found, [])
})

test('exceção que não precisa mais é acusada', () => {
  for (const [f, why] of Object.entries(ALLOWED)) {
    const text = read(f)
    assert.ok(text, `${f} sumiu: tire da lista de exceções (${why})`)
    assert.ok(oldNames(f, text).length > 0, `${f} já não traz o nome antigo: tire da lista de exceções (${why})`)
  }
})

// ---------- o título é o mesmo em todo lugar ----------

const must = (f) => {
  const text = read(f)
  assert.ok(text, `${f} não existe`)
  return text
}

test('título da janela principal: Notch', () => {
  assert.match(must('notch2/ui/index.html'), /<title>Notch<\/title>/)
  assert.match(must('notch2/host/window.ps1'), /'Notch'/)
  assert.match(must('notch2/linux/window.js'), /'Notch'/)
})

test('título do dock: Notch Dock', () => {
  assert.match(must('notch2/host/dock-window.ps1'), /'Notch Dock'/)
  assert.match(must('notch2/linux/window.js'), /'Notch Dock'/)
  assert.match(must('notch2/linux/main.js'), /'Notch Dock'/)
})

test('instalador: o título do XAML é igual ao do C#', () => {
  const xaml = must('scripts/janela/janela.xaml').match(/<Window\b[^>]*\bTitle="([^"]+)"/)
  const cs = must('scripts/janela/janela.cs').match(/\bTitle\s*=\s*"([^"]+)"/)
  assert.ok(xaml && cs, 'não achei o Title no XAML ou no C#')
  assert.equal(cs[1], xaml[1])
  assert.equal(xaml[1], 'Notch - Instalador')
})
