// A piscada do Neko não pode voltar a ter transição no CSS: a 240 Hz cada uma custava ~80 ms de CPU com o notch fechado (docs/planos/consumo-minimo.md)
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (file) => fs.readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '')

test('os olhos que piscam não têm transition nem animation', () => {
  const css = read('index.css')
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) => selector.includes('.mascot-eyes'))
  assert.ok(rules.length > 0, 'a regra dos olhos existe (transform-origin)')
  for (const [, selector, body] of rules) assert.doesNotMatch(body, /\b(transition|animation)/, selector.trim())
})

test('só pisca quem usa os olhos que piscam: sombra e humor focado não ligam o temporizador', () => {
  assert.match(read('components/mascot.tsx'), /useBlink\(!ghost && mood !== 'working'\)/)
})
