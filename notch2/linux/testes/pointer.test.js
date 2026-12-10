'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { keepPointer } = require('../pointer')

/** X falso: `pointer()` devolve as leituras da fila (a última se repete); warpPointer guarda e passa a ser a posição atual */
function fakeConn(readings) {
  const queue = [...readings]
  let current = queue[0]
  const warps = []
  return {
    warps,
    async pointer() { if (queue.length) current = queue.shift(); return current },
    warpPointer(x, y) { warps.push({ x, y }); current = { x, y, button1: false } },
  }
}
const at = (x, y, button1 = false) => ({ x, y, button1 })
const noWait = async () => {}

test('o WM leva o ponteiro para o outro monitor: ele volta onde estava (e só uma vez)', async () => {
  const conn = fakeConn([at(1280, 20), at(3840, 540)])
  const order = []
  const { settled } = await keepPointer(conn, async () => { order.push('foco') }, { wait: noWait, log: (m) => order.push(m) })
  assert.equal(await settled, true)
  assert.deepEqual(conn.warps, [{ x: 1280, y: 20 }])
  assert.equal(order[0], 'foco')
  assert.match(order[1], /ponteiro: voltou para 1280,20/)
})

test('o WM só leva o ponteiro na 2ª conferência (mais lento): volta também', async () => {
  const conn = fakeConn([at(100, 100), at(101, 100), at(2000, 700)])
  const { settled } = await keepPointer(conn, async () => {}, { wait: noWait })
  assert.equal(await settled, true)
  assert.deepEqual(conn.warps, [{ x: 100, y: 100 }])
})

test('sem salto, ou com movimento pequeno, não mexe no ponteiro', async () => {
  const still = fakeConn([at(500, 500), at(500, 500), at(500, 500)])
  assert.equal(await (await keepPointer(still, async () => {}, { wait: noWait })).settled, false)
  const small = fakeConn([at(500, 500), at(560, 530), at(580, 540)])
  assert.equal(await (await keepPointer(small, async () => {}, { wait: noWait })).settled, false)
  assert.deepEqual([...still.warps, ...small.warps], [])
})

test('botão apertado (arrastando de propósito): não recoloca', async () => {
  const conn = fakeConn([at(100, 100), at(3000, 900, true), at(3000, 900, true)])
  assert.equal(await (await keepPointer(conn, async () => {}, { wait: noWait })).settled, false)
  assert.deepEqual(conn.warps, [])
})

test('sem leitura do ponteiro: a troca de foco acontece e nada é recolocado', async () => {
  let ran = false
  const conn = { pointer: async () => null, warpPointer: () => assert.fail('não devia recolocar') }
  const { settled } = await keepPointer(conn, async () => { ran = true }, { wait: noWait })
  assert.equal(ran, true)
  assert.equal(await settled, false)
  const broken = { pointer: async () => { throw new Error('x') }, warpPointer: () => assert.fail('não devia recolocar') }
  assert.equal(await (await keepPointer(broken, async () => {}, { wait: noWait })).settled, false)
})

test('ação que falha propaga o erro e não recoloca nada; a conferência não bloqueia quem chamou', async () => {
  const conn = fakeConn([at(10, 10), at(3000, 900)])
  await assert.rejects(keepPointer(conn, async () => { throw new Error('sem janela') }, { wait: noWait }), /sem janela/)
  assert.deepEqual(conn.warps, [])
  // a espera das conferências não pode atrasar o retorno: com espera "infinita", keepPointer ainda volta
  let release
  const gate = new Promise((r) => { release = r })
  const slow = fakeConn([at(10, 10), at(3000, 900)])
  const { settled } = await keepPointer(slow, async () => {}, { wait: () => gate })
  assert.deepEqual(slow.warps, [])
  release()
  assert.equal(await settled, true)
  assert.deepEqual(slow.warps, [{ x: 10, y: 10 }])
})
