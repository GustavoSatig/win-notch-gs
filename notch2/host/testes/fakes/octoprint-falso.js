// OctoPrint falso para os testes do módulo Impressora 3D (impressora.test.ps1). Node puro, só em 127.0.0.1.
// Uso: node octoprint-falso.js   (a primeira linha da saída é {"port":N})
// Chave esperada: variável OCTO_FALSO_CHAVE (padrão CHAVE-FALSA-TESTE-0123456789abcdef). Sem chave ou chave errada: 403.
// Controle (sem chave):
//   POST /__falso/cenario {"cenario":"printing"}  troca o cenário
//   GET  /__falso/registro                        [{ method, path, keyOk, body }] (nunca o valor do cabeçalho)
//   POST /__falso/limpar                          zera o registro
// Cenários: operational, hot-idle, printing, paused, finished, error, off, slow, bad-json, huge, redirect, auth-401
// POST /api/printer/tool e /api/printer/bed só aceitam o corpo exato de "alvo 0": 204 e zera o alvo; outro corpo 400; outro POST 404.
'use strict'
const http = require('http')

const KEY = process.env.OCTO_FALSO_CHAVE || 'CHAVE-FALSA-TESTE-0123456789abcdef'
const TOOL_BODY = '{"command":"target","targets":{"tool0":0}}'
const BED_BODY = '{"command":"target","target":0}'

let scenario = 'operational'
let targets = { tool: 0, bed: 0 }
const log = []

// Alvos de cada cenário (a base antes de qualquer "esfriar")
function resetTargets() {
  if (['hot-idle', 'printing', 'paused'].includes(scenario)) targets = { tool: 210, bed: 60 }
  else targets = { tool: 0, bed: 0 }
}

function flags() {
  const f = { operational: true, paused: false, printing: false, pausing: false, cancelling: false, sdReady: false, error: false, ready: true, closedOrError: false }
  if (scenario === 'printing') { f.printing = true; f.ready = false }
  if (scenario === 'paused') { f.paused = true; f.ready = false }
  if (scenario === 'error') { f.operational = false; f.ready = false; f.error = true; f.closedOrError = true }
  return f
}

function stateText() {
  if (scenario === 'printing') return 'Printing'
  if (scenario === 'paused') return 'Paused'
  if (scenario === 'error') return 'Error: Printer reported a fault'
  return 'Operational'
}

function printerBody() {
  const hot = scenario !== 'operational' && scenario !== 'finished'
  return {
    state: { text: stateText(), flags: flags() },
    temperature: {
      tool0: { actual: hot ? 209.8 : 24.1, target: targets.tool, offset: 0 },
      bed: { actual: hot ? 59.9 : 23.5, target: targets.bed, offset: 0 },
    },
  }
}

function jobBody() {
  const j = { job: { file: { name: null, display: null } }, progress: { completion: null, printTime: null, printTimeLeft: null }, state: stateText() }
  if (scenario === 'printing' || scenario === 'paused') {
    j.job.file = { name: 'peca-ção-teste.gcode', display: 'Peça de teste ção.gcode' }
    j.progress = { completion: 42.5, printTime: 1800, printTimeLeft: 3720 }
  }
  if (scenario === 'finished') {
    j.job.file = { name: 'peca.gcode', display: 'peca.gcode' }
    j.progress = { completion: 100, printTime: 8040, printTimeLeft: 0 }
  }
  if (scenario === 'off') j.state = 'Offline'
  return j
}

function send(res, status, body, type) {
  const data = body === undefined ? '' : (typeof body === 'string' ? body : JSON.stringify(body))
  res.writeHead(status, { 'Content-Type': type || 'application/json', 'Content-Length': Buffer.byteLength(data) })
  res.end(data)
}

const server = http.createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => { raw += c })
  req.on('end', () => {
    const url = req.url || ''
    // ----- controle do teste (sem chave) -----
    if (url.startsWith('/__falso/')) {
      if (req.method === 'POST' && url === '/__falso/cenario') {
        try { scenario = String(JSON.parse(raw).cenario) } catch (e) { return send(res, 400, { erro: 'corpo' }) }
        resetTargets()
        return send(res, 200, { cenario: scenario })
      }
      if (req.method === 'GET' && url === '/__falso/registro') return send(res, 200, log)
      if (req.method === 'POST' && url === '/__falso/limpar') { log.length = 0; return send(res, 200, { ok: true }) }
      return send(res, 404, { erro: 'controle' })
    }
    // ----- API -----
    const keyOk = req.headers['x-api-key'] === KEY
    log.push({ method: req.method, path: url, keyOk, body: raw || null })
    const respond = () => {
      if (scenario === 'redirect') { res.writeHead(302, { Location: '/outro-lugar' }); return res.end() }
      if (scenario === 'auth-401') return send(res, 401, { erro: 'unauthorized' })
      if (!keyOk) return send(res, 403, { erro: 'forbidden' })
      if (scenario === 'bad-json') return send(res, 200, '<html><body>Isto não é o OctoPrint</body></html>', 'text/html')
      if (scenario === 'huge') return send(res, 200, JSON.stringify({ lixo: 'x'.repeat(300000) }))
      if (req.method === 'GET' && url === '/api/version') return send(res, 200, { api: '0.1', server: '2.0.1', text: 'OctoPrint 2.0.1' })
      if (req.method === 'GET' && url.split('?')[0] === '/api/printer') {
        if (scenario === 'off') return send(res, 409, 'Printer is not operational', 'text/plain')
        return send(res, 200, printerBody())
      }
      if (req.method === 'GET' && url === '/api/job') return send(res, 200, jobBody())
      if (req.method === 'POST' && url === '/api/printer/tool') {
        if (raw !== TOOL_BODY) return send(res, 400, { erro: 'corpo' })
        if (scenario === 'off') return send(res, 409, 'Printer is not operational', 'text/plain')
        targets.tool = 0
        return send(res, 204)
      }
      if (req.method === 'POST' && url === '/api/printer/bed') {
        if (raw !== BED_BODY) return send(res, 400, { erro: 'corpo' })
        if (scenario === 'off') return send(res, 409, 'Printer is not operational', 'text/plain')
        targets.bed = 0
        return send(res, 204)
      }
      send(res, 404, { erro: 'nao existe' })
    }
    if (scenario === 'slow') setTimeout(respond, 2000)
    else respond()
  })
})

server.listen(0, '127.0.0.1', () => {
  process.stdout.write(JSON.stringify({ port: server.address().port }) + '\n')
})
