// Contas do mês da Agenda (lib/calendar-month.ts): a grade de 42 dias e quais eventos encostam em cada dia
// Rodar (em notch2/ui): node --test tools/testes/calendario-mes.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { addDays, GRID_DAYS, gridStartOf, monthGrid, startOfDay, touchesDay } = await import('../../src/lib/calendar-month.ts')

const key = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
const event = (start, end) => ({ start, end })

test('dia: zera a hora e soma dias virando mês e ano', () => {
  assert.equal(startOfDay(new Date(2027, 0, 1, 23, 59)).getTime(), new Date(2027, 0, 1).getTime())
  assert.equal(key(addDays(new Date(2026, 11, 31), 1)), '2027-1-1')
  assert.equal(key(addDays(new Date(2027, 0, 1), -1)), '2026-12-31')
})

test('grade: 42 dias seguidos, começando no domingo, com o dia 1 na primeira semana', () => {
  for (let m = 0; m < 24; m++) {
    const month = new Date(2027, m, 1)
    const days = monthGrid(month)
    assert.equal(days.length, GRID_DAYS)
    assert.equal(days[0].getDay(), 0, key(month))
    assert.equal(days[0].getTime(), gridStartOf(month).getTime())
    assert.equal(key(days[month.getDay()]), key(month))
    for (let i = 1; i < days.length; i++) assert.equal(key(days[i]), key(addDays(days[i - 1], 1)))
  }
})

test('grade na virada de ano: janeiro de 2027 começa em dezembro, dezembro de 2026 termina em janeiro', () => {
  const january = monthGrid(new Date(2027, 0, 1))
  assert.equal(key(january[0]), '2026-12-27')
  assert.equal(key(january[5]), '2027-1-1')
  const december = monthGrid(new Date(2026, 11, 1))
  assert.equal(key(december[0]), '2026-11-29')
  assert.equal(key(december.at(-1)), '2027-1-9')
})

test('grade no bissexto: fevereiro de 2028 tem o dia 29; o de 2027 não', () => {
  const inFebruary = (year) => monthGrid(new Date(year, 1, 1)).filter((d) => d.getMonth() === 1).map((d) => d.getDate())
  assert.equal(inFebruary(2028).length, 29)
  assert.equal(inFebruary(2028).at(-1), 29)
  assert.equal(inFebruary(2027).length, 28)
})

test('grade: mês que começa no domingo não puxa a semana anterior, e o dia passado no meio do mês dá a mesma grade', () => {
  assert.equal(key(gridStartOf(new Date(2026, 10, 1))), '2026-11-1')
  assert.equal(key(gridStartOf(new Date(2027, 0, 20))), key(gridStartOf(new Date(2027, 0, 1))))
})

test('evento que atravessa a meia-noite encosta nos dois dias, e só neles', () => {
  const e = event(new Date(2026, 11, 31, 23, 0), new Date(2027, 0, 1, 1, 0))
  assert.equal(touchesDay(e, new Date(2026, 11, 30)), false)
  assert.equal(touchesDay(e, new Date(2026, 11, 31)), true)
  assert.equal(touchesDay(e, new Date(2027, 0, 1)), true)
  assert.equal(touchesDay(e, new Date(2027, 0, 2)), false)
})

test('evento que termina à meia-noite (dia inteiro) não invade o dia seguinte', () => {
  const allDay = event(new Date(2027, 0, 1), new Date(2027, 0, 2))
  assert.equal(touchesDay(allDay, new Date(2027, 0, 1)), true)
  assert.equal(touchesDay(allDay, new Date(2027, 0, 2)), false)
  assert.equal(touchesDay(allDay, new Date(2026, 11, 31)), false)
})

test('evento sem duração vale no próprio dia, inclusive à meia-noite', () => {
  const noon = new Date(2027, 0, 1, 12, 0)
  const midnight = new Date(2027, 0, 2)
  assert.equal(touchesDay(event(noon, noon), new Date(2027, 0, 1)), true)
  assert.equal(touchesDay(event(noon, noon), new Date(2027, 0, 2)), false)
  assert.equal(touchesDay(event(midnight, midnight), new Date(2027, 0, 2)), true)
  assert.equal(touchesDay(event(midnight, midnight), new Date(2027, 0, 1)), false)
})
