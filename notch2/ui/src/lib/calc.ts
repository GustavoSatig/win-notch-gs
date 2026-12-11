// Conta do launcher (= 2,5*4): parser próprio de descida recursiva. Nunca usa eval nem Function: o texto só vira números e operadores conhecidos.
//
// Gramática (do que menos para o que mais prende):
//   soma    := termo (('+' | '-') termo)*
//   termo   := unário (('*' | 'x' | '×' | '/' | '÷') unário)*
//   unário  := ('-' | '+') unário | potência
//   potência:= pós ('^' unário)?          (à direita: 2^3^2 = 2^9; e 2^-1 vale)
//   pós     := átomo '%'*                 (n% = n / 100)
//   átomo   := número | '(' soma ')'
// Número: dígitos com ',' ou '.' decimal (sem separador de milhar: 1.000 vale 1).

export type CalcFailure = 'incomplete' | 'invalid' | 'zero' | 'range'
export type CalcResult = { ok: true; value: number; text: string } | { ok: false; reason: CalcFailure; message: string }

/** Textos de cada falha (a dica da conta incompleta mostra um exemplo) */
export const CALC_MESSAGES: Record<CalcFailure, string> = {
  incomplete: 'ex.: = 12*3,5',
  invalid: 'Não entendi essa conta',
  zero: 'Não dá para dividir por zero',
  range: 'O resultado não cabe na tela',
}

/** Conta maior que isso nem é tentada (limita a profundidade dos parênteses) */
export const CALC_MAX_LENGTH = 200

type Token = { kind: 'num'; value: number } | { kind: 'op'; op: string }

const OPERATORS = new Map<string, string>([
  ['+', '+'],
  ['-', '-'],
  ['*', '*'],
  ['x', '*'],
  ['X', '*'],
  ['×', '*'],
  ['/', '/'],
  ['÷', '/'],
  ['^', '^'],
  ['%', '%'],
  ['(', '('],
  [')', ')'],
])

// Interrompe a conta: o resultado vira uma falha, sem exceção escapando
class CalcError extends Error {
  readonly reason: CalcFailure
  constructor(reason: CalcFailure) {
    super(reason)
    this.reason = reason
  }
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  while (i < source.length) {
    const ch = source[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }
    if (/[0-9]/.test(ch) || ((ch === ',' || ch === '.') && /[0-9]/.test(source[i + 1] ?? ''))) {
      const match = /^(?:[0-9]+(?:[.,][0-9]+)?|[.,][0-9]+)/.exec(source.slice(i))
      if (!match) throw new CalcError('invalid')
      tokens.push({ kind: 'num', value: Number(match[0].replace(',', '.')) })
      i += match[0].length
      continue
    }
    // "2," ou "2." no fim: o número ainda está sendo digitado
    if ((ch === ',' || ch === '.') && source.slice(i + 1).trim() === '') throw new CalcError('incomplete')
    const op = OPERATORS.get(ch)
    if (!op) throw new CalcError('invalid') // qualquer outra letra ou símbolo (constructor, alert(1), ;) é recusado aqui
    tokens.push({ kind: 'op', op })
    i++
  }
  return tokens
}

// Estado do cálculo: posição na lista e se alguma divisão por zero aconteceu (a conta não para: o Infinity decide no fim)
class Parser {
  private pos = 0
  private readonly tokens: Token[]
  divZero = false
  constructor(tokens: Token[]) {
    this.tokens = tokens
  }

  private peekOp(): string | null {
    const t = this.tokens[this.pos]
    return t && t.kind === 'op' ? t.op : null
  }

  // Falta algo depois do que já foi lido ("2+", "(1+2") = conta incompleta; sobra algo fora do lugar ("2 3", ")") = inválida
  private fail(): never {
    throw new CalcError(this.pos >= this.tokens.length ? 'incomplete' : 'invalid')
  }

  parse(): number {
    if (this.tokens.length === 0) throw new CalcError('incomplete')
    const value = this.sum()
    if (this.pos < this.tokens.length) throw new CalcError('invalid')
    return value
  }

  private sum(): number {
    let value = this.term()
    for (let op = this.peekOp(); op === '+' || op === '-'; op = this.peekOp()) {
      this.pos++
      const right = this.term()
      value = op === '+' ? value + right : value - right
    }
    return value
  }

  private term(): number {
    let value = this.unary()
    for (let op = this.peekOp(); op === '*' || op === '/'; op = this.peekOp()) {
      this.pos++
      const right = this.unary()
      if (op === '*') value *= right
      else {
        if (right === 0) this.divZero = true
        value /= right
      }
    }
    return value
  }

  private unary(): number {
    const op = this.peekOp()
    if (op === '-' || op === '+') {
      this.pos++
      const value = this.unary()
      return op === '-' ? -value : value
    }
    return this.power()
  }

  private power(): number {
    const base = this.postfix()
    if (this.peekOp() !== '^') return base
    this.pos++
    const exponent = this.unary()
    if (base === 0 && exponent < 0) this.divZero = true
    return base ** exponent
  }

  private postfix(): number {
    let value = this.atom()
    while (this.peekOp() === '%') {
      this.pos++
      value /= 100
    }
    return value
  }

  private atom(): number {
    const t = this.tokens[this.pos]
    if (!t) return this.fail()
    if (t.kind === 'num') {
      this.pos++
      return t.value
    }
    if (t.op === '(') {
      this.pos++
      const value = this.sum()
      if (this.peekOp() !== ')') return this.fail()
      this.pos++
      return value
    }
    return this.fail() // operador onde devia vir um número
  }
}

const NUMBER_FORMAT = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 10 })

/** Número do jeito que o Brasil escreve: 1.234,5 (até 10 casas; sem "-0") */
export function formatCalc(value: number): string {
  const text = NUMBER_FORMAT.format(value)
  return text === '-0' ? '0' : text
}

/** Calcula o texto digitado depois do "=" */
export function calculate(source: string): CalcResult {
  const fail = (reason: CalcFailure): CalcResult => ({ ok: false, reason, message: CALC_MESSAGES[reason] })
  if (source.length > CALC_MAX_LENGTH) return fail('invalid')
  try {
    const parser = new Parser(tokenize(source))
    const value = parser.parse()
    if (parser.divZero) return fail('zero') // qualquer divisão por zero invalida a conta, mesmo que o resto a "salve" (1/(1/0))
    if (Number.isNaN(value)) return fail('invalid') // ex.: raiz de número negativo ((-8)^0,5)
    if (!Number.isFinite(value)) return fail('range')
    return { ok: true, value, text: formatCalc(value) }
  } catch (error) {
    if (error instanceof CalcError) return fail(error.reason)
    return fail('invalid')
  }
}
