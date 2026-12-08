// Markdown simples das respostas do chat (lib/chat.ts › parseChatMarkdown) e textos auxiliares
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { parseChatMarkdown, parseInline, formatTokens, modelLabel, errorText, formatDuration } = await import('../../src/lib/chat.ts')

test('<script> e HTML aparecem como texto', () => {
  const blocks = parseChatMarkdown('Olha <script>alert(1)</script> e <b>isso</b>')
  assert.deepEqual(blocks, [{ kind: 'paragraph', spans: [{ kind: 'text', text: 'Olha <script>alert(1)</script> e <b>isso</b>' }] }])
})

test('link em markdown fica como texto', () => {
  assert.deepEqual(parseInline('veja [aqui](https://exemplo.com)'), [{ kind: 'text', text: 'veja [aqui](https://exemplo.com)' }])
})

test('bloco de código sem fechar vai até o fim', () => {
  const blocks = parseChatMarkdown('Antes\n```ps1\nGet-Date\n**não é negrito**')
  assert.deepEqual(blocks, [
    { kind: 'paragraph', spans: [{ kind: 'text', text: 'Antes' }] },
    { kind: 'code', text: 'Get-Date\n**não é negrito**' },
  ])
})

test('bloco de código fechado, parágrafos e listas', () => {
  const blocks = parseChatMarkdown('# Título\n\nlinha 1\nlinha 2\n\n- um **forte**\n* dois `x`\n1. três\n```\na\n```\nfim')
  assert.deepEqual(blocks.map((b) => b.kind), ['heading', 'paragraph', 'item', 'item', 'item', 'code', 'paragraph'])
  assert.deepEqual(blocks[1], { kind: 'paragraph', spans: [{ kind: 'text', text: 'linha 1\nlinha 2' }] })
  assert.deepEqual(blocks[2], { kind: 'item', marker: '•', spans: [{ kind: 'text', text: 'um ' }, { kind: 'bold', text: 'forte' }] })
  assert.deepEqual(blocks[3].spans, [{ kind: 'text', text: 'dois ' }, { kind: 'code', text: 'x' }])
  assert.equal(blocks[4].marker, '1.')
  assert.equal(blocks[5].text, 'a')
})

test('texto vazio não dá bloco; asterisco solto fica como texto', () => {
  assert.deepEqual(parseChatMarkdown(''), [])
  assert.deepEqual(parseInline('2 * 3 = 6'), [{ kind: 'text', text: '2 * 3 = 6' }])
})

test('textos auxiliares', () => {
  assert.equal(formatTokens(950), '950')
  assert.equal(formatTokens(2140), '2,1 mil')
  assert.equal(modelLabel('claude-sonnet-5-5'), 'Sonnet')
  assert.equal(modelLabel('haiku'), 'Haiku')
  assert.equal(modelLabel(null), '')
  assert.equal(formatDuration(4200), '4 s')
  assert.equal(formatDuration(65_000), '1 min 05 s')
  assert.match(errorText('login'), /login/)
})
