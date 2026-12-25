'use strict'
// Bateria dos desktops: as tabelas (WMs, rodadas, conferências) e a comparação com o esperado.json. Tudo puro, sem X e sem container:
// é o que o desktops.test.js confere. Quem usa: casos.js.

// Rodadas de cada WM (caso 9): o i3 e o Openbox não têm compositor próprio, então rodam sem ele e com o picom; os outros, como vêm.
// A mesma tabela está no rodar.ps1 (o teste compara as duas).
const ROUNDS = {
  i3: ['sem', 'picom'],
  openbox: ['sem', 'picom'],
  xfwm4: ['nativo'],
  marco: ['nativo'],
  mutter: ['nativo'],
  muffin: ['nativo'],
  kwin: ['nativo'],
}

// Conferências, por caso do plano (docs/planos/linux-outros-desktops.md §4). A chave é a usada no esperado.json
const CHECKS = {
  '1.mapeada': 'janela do notch na tela',
  '1.tipo': 'tipo da janela (i3: notificação; outros: dock)',
  '1.lugar': 'no topo e no centro da tela',
  '1.fechado': 'abrir por clique: o mouse já parado no topo não abre o painel quando o notch inicia',
  '2.por-cima': 'janela maximizada não cobre o notch',
  '3.foco': 'clicar no notch não muda a janela ativa',
  '3.recorte': 'clicar fora do recorte chega à janela de baixo',
  '4.digita': 'modo teclado: o texto cai no notch, não na janela de baixo',
  '4.foco-volta': 'sair do modo teclado devolve o foco',
  '5.reserva': 'Modo Dock com reserva: a janela maximizada para acima do dock',
  '5.sair': 'sair do Modo Dock devolve o espaço',
  '5.fechar': 'fechar o notch devolve o espaço',
  '6.area-antes': 'trocar de área de trabalho: o notch continua na tela',
  '6.esconde': 'tela cheia esconde o notch',
  '6.volta': 'sair da tela cheia mostra o notch',
  '6.area-depois': 'depois da tela cheia, trocar de área: o notch continua na tela',
  '7.lista': 'o dock lista as janelas abertas',
  '7.foca': 'o dock foca a janela',
  '7.minimiza': 'o dock minimiza a janela',
  '7.fecha': 'o dock fecha a janela',
  '8.topo-clicavel': 'painel no topo: o notch não fica coberto (nem depois que o mouse sai dele)',
  '8.topo-nao-cobre': 'painel no topo: o notch não cobre o painel',
  '8.base-clicavel': 'painel embaixo: o dock não fica coberto',
  '8.base-nao-cobre': 'painel embaixo: o dock não cobre o painel',
  '8.base-janela': 'painel embaixo: a janela maximizada para acima do dock',
  '9.compositor': 'o notch enxerga o compositor da rodada',
  '9.janela': 'janela transparente só com compositor',
  '10.vivo': 'o Plank continua aberto com o notch em Modo Dock',
  '10.detectado': 'o diagnóstico do notch diz que o Plank está aberto',
  '10.aviso-fecha': 'o Plank fechou com o notch ligado: o aviso dos Ajustes some',
  '10.aviso-abre': 'o Plank abriu com o notch ligado: o aviso dos Ajustes aparece',
}

/** Número do caso de uma conferência: '6.volta' -> 6 @param {string} id */
const caseOf = (id) => Number(id.split('.')[0])

/** Conferências de um caso @param {number} n */
const checksOf = (n) => Object.keys(CHECKS).filter((id) => caseOf(id) === n)

/** Lista "1,3,8" -> [1, 3, 8]; vazia = todos. Número desconhecido lança @param {string | undefined} text */
function parseCases(text) {
  const all = [...new Set(Object.keys(CHECKS).map(caseOf))]
  const asked = String(text || '').split(',').map((s) => s.trim()).filter(Boolean)
  if (!asked.length) return all
  const bad = asked.filter((s) => !all.includes(Number(s)))
  if (bad.length) throw new Error(`caso desconhecido: ${bad.join(', ')} (há ${all.join(', ')})`)
  return all.filter((n) => asked.some((s) => Number(s) === n))
}

/**
 * Marca de uma conferência no esperado.json, ou null. A do WM vale antes da '*' (todos). `rodada` na marca a limita a uma rodada.
 * @param {any} expected @param {'falhas' | 'naoSeAplica'} group @param {string} wm @param {string} round @param {string} id
 * @returns {{ parte?: number, motivo: string, rodada?: string } | null}
 */
function markOf(expected, group, wm, round, id) {
  for (const key of [wm, '*']) {
    const mark = expected[group] && expected[group][key] && expected[group][key][id]
    if (mark && (!mark.rodada || mark.rodada === round)) return mark
  }
  return null
}

/**
 * Compara os resultados com o esperado.
 *   ok           passou e não estava marcada
 *   conhecida    falhou e está marcada (a parte do plano que corrige, ou o motivo)
 *   erro         falhou sem marca, ou o caso parou antes de conferir (`skipped`): a marca só desculpa uma falha medida
 *   desatualizada passou, mas está marcada: tirar a marca do esperado.json
 *   fora         não se aplica a este WM (nem é contada)
 * @param {{ id: string, ok: boolean, detail?: string, skipped?: boolean }[]} results @param {any} expected @param {string} wm @param {string} round
 */
function judge(results, expected, wm, round) {
  return results.map((r) => {
    const skip = markOf(expected, 'naoSeAplica', wm, round, r.id)
    if (skip) return { ...r, verdict: 'fora', why: skip.motivo }
    const mark = r.skipped ? null : markOf(expected, 'falhas', wm, round, r.id)
    const why = mark ? `${mark.parte ? `parte ${mark.parte}: ` : ''}${mark.motivo}` : ''
    if (r.ok) return { ...r, verdict: mark ? 'desatualizada' : 'ok', why }
    return { ...r, verdict: mark ? 'conhecida' : 'erro', why }
  })
}

/** Código de saída: 1 = falha sem marca; 3 = só marcas para tirar; 0 = tudo como esperado @param {{ verdict: string }[]} judged */
function exitCode(judged) {
  if (judged.some((j) => j.verdict === 'erro')) return 1
  return judged.some((j) => j.verdict === 'desatualizada') ? 3 : 0
}

/** Linha da saída @param {ReturnType<typeof judge>[number]} j */
function line(j) {
  const text = `${j.id.padEnd(17)} ${CHECKS[j.id]}`
  const detail = j.detail ? ` [${j.detail}]` : ''
  switch (j.verdict) {
    case 'ok': return `  ok       ${text}`
    case 'fora': return `  -        ${text} (não se aplica: ${j.why})`
    case 'conhecida': return `  FALHOU*  ${text}${detail} (esperado, ${j.why})`
    case 'desatualizada': return `  ok!      ${text} (passou, mas está marcada no esperado.json: tire a marca. Era ${j.why})`
    default: return `  FALHOU   ${text}${detail}`
  }
}

/** Resumo de uma linha @param {{ verdict: string }[]} judged */
function summary(judged) {
  const n = (/** @type {string} */ v) => judged.filter((j) => j.verdict === v).length
  return `${n('ok') + n('desatualizada')} ok, ${n('erro')} FALHOU, ${n('conhecida')} falha(s) já conhecida(s), ${n('desatualizada')} marca(s) para tirar, ${n('fora')} não se aplica(m)`
}

/**
 * Cliques (botão 1 apertado) que chegaram ao xterm: ele responde em SGR (ESC [ < 0 ; coluna ; linha M), que não tem o limite de
 * 223 colunas do modo antigo. @param {string} bytes
 */
const terminalClicks = (bytes) => (bytes.match(/\x1b\[<0;\d+;\d+M/g) || []).length

/** O que foi digitado no xterm, sem as respostas do mouse @param {string} bytes */
const terminalText = (bytes) => bytes.replace(/\x1b\[<\d+;\d+;\d+[Mm]/g, '')

/** O diagnóstico do notch acusa o Plank? Linha "outros docks: plank; painéis: ..." (plano §3) @param {string} report */
const reportsPlank = (report) => /outros docks:[^\n;]*plank/i.test(report)

/** Dois retângulos se cruzam? @typedef {{ x: number, y: number, width: number, height: number }} Rect @param {Rect} a @param {Rect} b */
const intersects = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** Retângulo que contém todos @param {Rect[]} rects @returns {Rect} */
function boxOf(rects) {
  const x = Math.min(...rects.map((r) => r.x))
  const y = Math.min(...rects.map((r) => r.y))
  return { x, y, width: Math.max(...rects.map((r) => r.x + r.width)) - x, height: Math.max(...rects.map((r) => r.y + r.height)) - y }
}

/**
 * Painel de mentira: retângulo e _NET_WM_STRUT_PARTIAL (12 números, a mesma ordem de reserve.js).
 * @param {'topo' | 'base'} side @param {number} px @param {{ width: number, height: number }} screen
 */
function panelSpec(side, px, screen) {
  const end = screen.width - 1
  return side === 'topo'
    ? { rect: { x: 0, y: 0, width: screen.width, height: px }, strut: [0, 0, px, 0, 0, 0, 0, 0, 0, end, 0, 0] }
    : { rect: { x: 0, y: screen.height - px, width: screen.width, height: px }, strut: [0, 0, 0, px, 0, 0, 0, 0, 0, 0, 0, end] }
}

module.exports = { ROUNDS, CHECKS, caseOf, checksOf, parseCases, markOf, judge, exitCode, line, summary, terminalClicks, terminalText, reportsPlank, intersects, boxOf, panelSpec }
