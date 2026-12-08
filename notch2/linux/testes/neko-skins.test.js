'use strict'
// Pacotes do Neko no Linux (neko-skins.js): mesmo contrato do host do Windows (limites, bicho x enfeite, avisos) e a vigia mandando de novo
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { readNekoPacks, createNekoSkins, MAX_FILES } = require('../neko-skins')

const EXAMPLES = path.join(__dirname, '..', '..', 'exemplos', 'neko')
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'neko-linux-'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

test('sem pasta: listas vazias', () => {
  assert.deepEqual(readNekoPacks(path.join(os.tmpdir(), 'nao-existe-neko-' + process.pid)), { type: 'nekoSkins', skins: [], accessories: [], errors: [] })
})

test('exemplos, JSON quebrado, grande, não objeto e limite de arquivos', () => {
  const dir = tmp()
  try {
    fs.copyFileSync(path.join(EXAMPLES, 'coelho.json'), path.join(dir, 'coelho.json'))
    fs.writeFileSync(path.join(dir, 'flor.json'), '﻿' + fs.readFileSync(path.join(EXAMPLES, 'flor.json'), 'utf8'))
    fs.writeFileSync(path.join(dir, 'quebrado.json'), '{ "format": 1, ')
    fs.writeFileSync(path.join(dir, 'grande.json'), '{"x":"' + 'a'.repeat(1024 * 1024) + '"}')
    fs.writeFileSync(path.join(dir, 'lista.json'), '[1]')
    fs.writeFileSync(path.join(dir, 'leia.txt'), 'não é json')
    fs.mkdirSync(path.join(dir, 'pasta.json'))
    let m = readNekoPacks(dir)
    assert.deepEqual(m.skins.map((s) => s.file), ['coelho.json'])
    assert.equal(/** @type {any} */ (m.skins[0].data).id, 'coelho')
    assert.deepEqual(m.accessories.map((s) => s.file), ['flor.json'])
    assert.deepEqual(m.errors, [
      { file: 'grande.json', message: 'ignorado: arquivo com mais de 64 KB' },
      { file: 'lista.json', message: 'não é um bicho nem um enfeite (esperado um objeto { ... })' },
      { file: 'quebrado.json', message: 'não é um JSON válido' },
    ])
    for (let i = 1; i <= MAX_FILES; i++) fs.writeFileSync(path.join(dir, `z${String(i).padStart(2, '0')}.json`), '{"format":1,"id":"z","slot":"neck","shapes":[]}')
    m = readNekoPacks(dir)
    assert.equal(m.errors.filter((e) => e.message.startsWith('ignorado: só os 32')).length, 5) // 5 válidos/quebrados antes + 32 z = 37 lidos
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('vigia: arquivo novo manda de novo; abrir pasta cria e abre', async () => {
  const data = tmp()
  /** @type {any[]} */ const sent = []
  /** @type {string[]} */ const opened = []
  const neko = createNekoSkins({ paths: { data }, send: (m) => sent.push(m), log: () => {}, openPath: (p) => { opened.push(p) } })
  try {
    neko.handle({ type: 'nekoSkinsFolder' })
    assert.equal(fs.existsSync(path.join(data, 'neko')), true)
    assert.deepEqual(opened, [path.join(data, 'neko')])
    assert.equal(sent.length, 1)
    fs.copyFileSync(path.join(EXAMPLES, 'coelho.json'), path.join(data, 'neko', 'coelho.json'))
    for (let i = 0; i < 30 && !sent.some((m) => m.skins.length); i++) await sleep(100)
    assert.deepEqual(sent.at(-1).skins.map((/** @type {any} */ s) => s.file), ['coelho.json'])
  } finally { neko.stop(); fs.rmSync(data, { recursive: true, force: true }) }
})
