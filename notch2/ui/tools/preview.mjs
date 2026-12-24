// Renderiza o dist do notch num Edge headless (invisível) com host simulado e tira print de cada tela
// Uso: node tools/preview.mjs <pasta-saida> [cenas separadas por vírgula]
// Variáveis de ambiente:
//   NOTCH_DIST     pasta do build da interface (padrão: ../dist, ao lado deste script)
//   PREVIEW_SLOT   número para rodar vários previews ao mesmo tempo (portas e perfil do Edge); padrão 0
//   EDGE_PATH      caminho do msedge.exe (padrão: as pastas de instalação do Edge no Windows)
//   EDGE_PROFILE   pasta do perfil temporário do Edge (padrão: <pasta-saida>/../edge-prof-<slot>)
// As cenas ficam em tools/scenes/*.mjs (cada arquivo exporta uma função que recebe os ajudantes e devolve as cenas).
// Nenhum dado pessoal: sessões, redes e aparelhos são inventados.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DIST = process.env.NOTCH_DIST || path.join(HERE, '..', 'dist')
const OUT = process.argv[2]
if (!OUT) { console.error('Uso: node tools/preview.mjs <pasta-saida> [cenas]'); process.exit(1) }
const ONLY = process.argv[3] ? process.argv[3].split(',') : null
const SLOT = Number(process.env.PREVIEW_SLOT || 0)
const PORT = 4317 + SLOT * 10, CDP = 9444 + SLOT * 10, VW = 1000, VH = 440
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' }
const server = http.createServer((req, res) => {
  const p = path.join(DIST, decodeURIComponent(req.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]))
  fs.readFile(p, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return }
    res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(data)
  })
}).listen(PORT)

const EDGE_PATH = process.env.EDGE_PATH || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p))
if (!EDGE_PATH) { console.error('Edge não encontrado: defina EDGE_PATH'); process.exit(1) }
const EDGE_PROFILE = process.env.EDGE_PROFILE || path.join(OUT, '..', 'edge-prof-' + SLOT)
const edge = spawn(EDGE_PATH, [
  '--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${EDGE_PROFILE}`,
  '--force-device-scale-factor=1.5', `--window-size=${VW},${VH}`, '--no-first-run', '--hide-scrollbars', '--disable-popup-blocking', 'about:blank',
], { stdio: 'ignore' })

let list
for (let i = 0; i < 50 && !list; i++) { await sleep(200); try { list = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json() } catch {} }
const page = list.find((t) => t.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
let id = 0; const pending = new Map()
const call = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result ?? m.error); pending.delete(m.id) } }
await new Promise((r) => (ws.onopen = r))
await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
await call('Emulation.setDefaultBackgroundColorOverride', { color: { r: 40, g: 44, b: 52, a: 1 } })

// host falso: guarda o que a UI manda e deixa o Node empurrar mensagens
await call('Page.addScriptToEvaluateOnNewDocument', { source: `
  const et = new EventTarget(); window.__sent = [];
  window.chrome = window.chrome || {};
  window.chrome.webview = { postMessage: (m) => window.__sent.push(m), postMessageWithAdditionalObjects: (m, objs) => { window.__sent.push(m); window.__sentFiles = [...(window.__sentFiles || []), ...Array.from(objs).map((f) => f.name)] }, addEventListener: (t, l) => et.addEventListener(t, l), removeEventListener: (t, l) => et.removeEventListener(t, l) };
  window.__host = (m) => et.dispatchEvent(new MessageEvent('message', { data: m }));
` })
await call('Page.enable'); await call('Runtime.enable')

const evaluate = async (expression) => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value
const host = (msg) => evaluate(`window.__host(${JSON.stringify(msg)})`)
const mouse = async (type, x, y, button = 'none', clickCount = 0) => call('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: button === 'none' ? 0 : button === 'left' ? 1 : 2 })
const click = async (x, y, button = 'left') => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, button, 1); await mouse('mouseReleased', x, y, button, 1) }
const clickText = async (text, sel = 'button') => {
  const r = await evaluate(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => (e.textContent.trim().startsWith(${JSON.stringify(text)}) || e.title === ${JSON.stringify(text)} || e.getAttribute('aria-label') === ${JSON.stringify(text)}) && e.getBoundingClientRect().width); if (!b) return null; let r = b.getBoundingClientRect(); if (r.bottom > innerHeight || r.top < 0) { b.scrollIntoView({ block: 'center' }); r = b.getBoundingClientRect() } return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  if (!r) { console.log('  botão não achado:', text); return }
  await click(r[0], r[1]); await sleep(450)
}
// Ajustes: o mesmo nome ("Neko", "Aparência") existe no menu lateral, nas abas da página e em botões. where: 'side' = menu lateral (x < 280), 'tab' = dentro da página
const clickPane = async (text, where) => {
  const p = await evaluate(`(() => { const r = [...document.querySelectorAll('button')].filter((x) => x.textContent.trim() === ${JSON.stringify(text)}).map((x) => x.getBoundingClientRect()).find((b) => b.width && (${where === 'side'} ? b.x < 280 : b.x >= 280)); return r ? [r.x + r.width / 2, r.y + r.height / 2] : null })()`)
  if (!p) { console.log('  botão não achado:', text); return }
  await click(p[0], p[1]); await sleep(450)
}
const shot = async (name, h = 400) => {
  const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: h, scale: 1.5 } })
  fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'))
  // procura elementos cortados: conteúdo que passa da borda de baixo do painel ou texto truncado
  const issues = await evaluate(`(() => {
    const n = document.querySelector('.notch'); if (!n) return [];
    const nb = n.getBoundingClientRect(); const out = [];
    // dentro de uma área que rola (a página Estilo), o que passa do fundo está só fora da vista
    const scrolls = (e) => { for (let a = e.parentElement; a && a !== n; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if ((o === 'auto' || o === 'scroll') && a.scrollHeight > a.clientHeight + 1) return true } return false };
    for (const e of n.querySelectorAll('*')) {
      const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
      if (getComputedStyle(e).opacity === '0') continue;
      if (r.bottom > nb.bottom - 4 && !scrolls(e) && !e.classList.contains('notch-glow') && !e.className.toString().includes('notch-') && !e.classList.contains('absolute')) out.push('passa do fundo: ' + (e.textContent || e.tagName).trim().slice(0, 40) + ' (' + Math.round(r.bottom - nb.bottom) + 'px)');
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 50));
    }
    return [...new Set(out)].slice(0, 12);
  })()`)
  console.log(name, issues.length ? '\n  ' + issues.join('\n  ') : 'ok')
}

const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString()
const SETTINGS = { size: 'M', display: 'fixed', closed: { mascot: true, time: true, seconds: true, media: true, limit: true, system: true, queue: true, fps: true }, sound: true, focusMinutes: 25 }
const SESSIONS = [
  { id: 's1', estado: 'trabalhando', projeto: 'note-setup', titulo: 'Notch 2.0 e referências visuais', mensagem: 'Revisando o layout do notch', prompt: 'revisa o layout', inicio: iso(120000), atualizado: iso(2000), ferramentas: 14, atividade: { tipo: 'editar', texto: 'Editando settings-view.tsx', arquivo: 'settings-view.tsx', diff: { removido: ['<div className="old">'], adicionado: ['<div className="new">'] } } },
  { id: 's2', estado: 'pronto', projeto: 'app-exemplo', resumo: 'Corrigi o cálculo da fatura e rodei os testes', inicio: iso(900000), fim: iso(300000), atualizado: iso(300000), ferramentas: 31 },
]
const MEDIA = [{ id: 'm1', app: 'Spotify', title: 'Uma música com nome bem comprido pra testar', artist: 'Artista', playing: true, canPrev: true, canNext: true, position: 42, duration: 210, positionAt: Date.now(), cover: null, icon: null }]
const CONTROLS = { keyboard: { current: '4090409', layouts: [{ id: '4090409', label: 'US', name: 'English (United States)' }, { id: '4160416', label: 'ABNT', name: 'Portuguese (Brazil)' }] }, brightness: 70, volume: 40, muted: false, wifi: { available: true, on: true, name: 'Rede de Exemplo 5G' }, bluetooth: { available: true, on: false }, gameMode: { on: false, busy: false }, avell: { mode: 'Balance', busy: false } }
const SYSTEM = { cpu: 23, ramUsed: 14.2, ramTotal: 31.7, gpu: { use: 8, temp: 48, memUsed: 900, memTotal: 8188 }, battery: { pct: 80, plugged: true, charging: false } }
const GAMECFG = { closeApps: ['Code', 'WhatsApp'], killApps: ['Docker Desktop'], stopWsl: true, avellTurbo: true, anticheatPause: false, apps: [
  { process: 'Code', name: 'Visual Studio Code', kind: 'window', running: true, icon: null },
  { process: 'WhatsApp', name: 'WhatsApp', kind: 'window', running: true, icon: null },
  { process: 'Discord', name: 'Discord', kind: 'window', running: true, icon: null },
  { process: 'Docker Desktop', name: 'Docker Desktop', kind: 'background', running: true, icon: null },
  { process: 'Painel do fabricante', name: 'Painel do fabricante', kind: 'background', running: false, icon: null },
  { process: 'Steam', name: 'Steam', kind: 'window', running: true, icon: null },
] }
const QUEUE = [
  { id: 'q1', text: 'Depois que terminar, roda o build e o lint e me mostra o resultado' },
  { id: 'q2', text: 'Revisa o README com a seção nova do Modo Jogo e o FPS; um texto um pouco maior pra ver como fica a quebra de linha na lista' },
  { id: 'q3', text: 'commit' },
]

async function load({ settings = SETTINGS, sessions = SESSIONS, requests = [], queue = QUEUE, focus = null, focusCycle = null, placement = { dx: 0, floating: false, up: false, dragging: false, moved: false } } = {}) {
  await call('Page.navigate', { url: `http://127.0.0.1:${PORT}/` })
  await sleep(700)
  // o ciclo de foco (notch.focus.v2) é lido ao carregar a página: o que sobrou da cena anterior sai, o que a cena pediu entra, e recarrega
  const cycleLeft = await evaluate(`(() => { const left = localStorage.getItem('notch.focus.v2') !== null; localStorage.removeItem('notch.focus.v2'); return left })()`)
  if (focusCycle) await evaluate(`localStorage.setItem('notch.focus.v2', ${JSON.stringify(JSON.stringify(focusCycle))})`)
  await evaluate(focus ? `localStorage.setItem('notch.focus', ${JSON.stringify(JSON.stringify(focus))})` : `localStorage.removeItem('notch.focus')`)
  if (focus || focusCycle || cycleLeft) { await call('Page.reload'); await sleep(700) }
  await evaluate(`localStorage.removeItem('notch.launchHistory.v1')`) // histórico da busca de apps começa vazio em toda cena
  await host({ type: 'hello', version: '0.4.0', webview: 'x', dpi: 1.5 })
  await host({ type: 'notchConfig', ...settings })
  await host({ type: 'placement', ...placement })
  await host({ type: 'claude', sessions, requests, limit: null })
  await host({ type: 'media', sessions: MEDIA })
  await host({ type: 'controls', ...CONTROLS })
  await host({ type: 'system', ...SYSTEM })
  await host({ type: 'miniSystem', cpu: 23, ram: 45 })
  await host({ type: 'gameConfig', ...GAMECFG })
  await host({ type: 'queue', items: queue })
  await mouse('mouseMoved', 5, VH - 5)
  await sleep(500)
}
const hoverOpen = async () => { await mouse('mouseMoved', VW / 2, 12); await sleep(250); await mouse('mouseMoved', VW / 2, 60); await sleep(700) }

// ---------- Fase AF: auxiliares do dock ----------
// Modo Dock: o ajuste salvo (layout) e o lugar que o host manda (placement.layout); no dock o host manda moved false e edgeGap 6
const DOCK_SETTINGS = { ...SETTINGS, layout: 'dock', dock: { openApps: true, reserve: true, status: true, date: true } }
const DOCK_PLACEMENT = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6 }
const ICON_COLORS = { claude: '#d97757', vscode: '#2f80ed', calc: '#8a8f98', explorer: '#e8b339', studio: '#3ddc84', beamng: '#e5532d', spot: '#1db954' }
const pngIcon = (n) => 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" rx="10" fill="${ICON_COLORS[n] || '#6b7280'}"/><text x="24" y="32" font-size="24" font-family="sans-serif" fill="#fff" text-anchor="middle">${String(n).slice(0, 1).toUpperCase()}</text></svg>`).toString('base64')
const W = (id, title, o = {}) => ({ id, title, minimized: false, flashing: false, ...o })
const dApp = (key, name, icon, o = {}) => ({ key, name, icon: icon ? 'app:' + icon : null, pinned: false, pinId: null, launchable: true, windows: [], ...o })
const baseApps = () => [
  dApp('aumid:claude', 'Claude', 'claude', { pinned: true, pinId: 'c', windows: [W('w1', 'Claude')] }),
  dApp('aumid:vscode', 'Visual Studio Code', 'vscode', { pinned: true, pinId: 'v', windows: [W('w2', 'dock-bar.tsx - note-setup - Visual Studio Code'), W('w3', 'LOG.md - note-setup - Visual Studio Code', { minimized: true })] }),
  dApp('aumid:calc', 'Calculator', 'calc', { pinned: true, pinId: 'k' }),
  dApp('aumid:explorer', 'File Explorer', 'explorer', { pinned: true, pinId: 'e', windows: [W('w4', 'Local Disk (C:)')] }),
  dApp('aumid:studio', 'Android Studio', 'studio', { pinned: true, pinId: 's', windows: [W('w5', 'Android Studio', { minimized: true })] }),
  dApp('exe:c:\\navegador.exe', 'Navegador', null, { launchable: false, windows: [W('w6', 'Agenda - Navegador')] }),
]
const manyApps = (n) => Array.from({ length: n }, (_, i) => {
  const icons = ['claude', 'vscode', 'calc', 'explorer', 'studio', 'beamng']
  return dApp(i < 3 ? 'aumid:app' + i : 'exe:c:\\app' + i + '.exe', 'App ' + i, icons[i % icons.length], { pinned: i < 5, pinId: i < 5 ? 'p' + i : null, windows: i % 3 === 0 ? [] : [W('x' + i, 'Janela ' + i)] })
})
async function dockLoad({ settings = DOCK_SETTINGS, apps = baseApps(), fg = null, requests = [], sessions = SESSIONS } = {}) {
  await load({ settings, placement: DOCK_PLACEMENT, requests, sessions })
  await host({ type: 'dock', apps, foreground: fg })
  await host({ type: 'dockStatus', net: 'wifi', volume: 40, muted: false, battery: 80, charging: false })
  for (const a of ['claude', 'vscode', 'calc', 'explorer', 'studio', 'beamng']) await host({ type: 'image', key: 'app:' + a, data: pngIcon(a) })
  await sleep(700)
}
const dockShot = (name, h = 120) => shotBottom(name, h)
const shotBottom = async (name, h) => {
  const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: VH - h, width: VW, height: h, scale: 1.5 } })
  fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'))
}
// largura do notch (<= 820), nada passando do fundo ou das laterais, conteúdo cortado
async function dockCheck(name) {
  const r = await evaluate(`(() => {
    const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
    const res = { w: Math.round(nb.width), h: Math.round(nb.height), bottomGap: Math.round(innerHeight - nb.bottom), left: Math.round(nb.left), right: Math.round(innerWidth - nb.right) };
    if (nb.width > 820) out.push('largura > 820');
    for (const e of n.querySelectorAll('*')) {
      const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
      if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
      if (r.bottom > nb.bottom + 0.5 || r.top < nb.top - 0.5) out.push('vertical: ' + (e.textContent || e.tagName).trim().slice(0, 30) + ' ' + Math.round(r.top - nb.top) + '..' + Math.round(r.bottom - nb.top));
      if (r.right > nb.right + 0.5 || r.left < nb.left - 0.5) out.push('lateral: ' + (e.textContent || e.tagName).trim().slice(0, 30) + ' ' + Math.round(r.left - nb.left) + '..' + Math.round(r.right - nb.left));
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 50));
    }
    return { res, out: [...new Set(out)].slice(0, 10) };
  })()`)
  console.log(name, JSON.stringify(r.res), r.out.length ? '\n  ' + r.out.join('\n  ') : 'ok')
}
async function clipCheck() {
  const r = await evaluate(`(() => {
    const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect(); const out = [];
    for (const e of n.querySelectorAll('*')) {
      const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
      if (getComputedStyle(e).opacity === '0' || e.className.toString().includes('notch-')) continue;
      if (r.bottom > nb.bottom - 14) out.push('passa do fundo: ' + (e.textContent || e.tagName).trim().slice(0, 30) + ' (' + Math.round(r.bottom - nb.bottom) + 'px)');
      if (r.right > nb.right - 14 || r.left < nb.left + 14) out.push('lateral: ' + (e.textContent || e.tagName).trim().slice(0, 30));
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.push('truncado: ' + e.textContent.trim().slice(0, 50));
    }
    return [...new Set(out)].slice(0, 10);
  })()`)
  console.log('   cortes:', r.length ? '\n    ' + r.join('\n    ') : 'nenhum')
}

// "Os dois": a janela do dock é um popup (window.open) da página; ele vira outra aba do Edge. Devolve os mesmos ajudantes da página principal
// (evaluate, shot, mouse, click) apontados para ele, ou null se ainda não abriu. Chamar de novo depois de recarregar a página: a janela anterior
// continua aberta e é a mesma (nome fixo), então o alvo é o mesmo
const dockPageSockets = new Map()
async function dockPage() {
  const targets = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()
  const t = targets.find((x) => x.type === 'page' && x.id !== page.id && !x.url.startsWith('edge://')) // o Edge também abre páginas dele (login, boas-vindas)
  if (!t) return null
  let conn = dockPageSockets.get(t.id)
  if (!conn) {
    const sock = new WebSocket(t.webSocketDebuggerUrl)
    let n = 0; const waiting = new Map()
    sock.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m.result ?? m.error); waiting.delete(m.id) } }
    await new Promise((r) => (sock.onopen = r))
    conn = { sock, call: (method, params = {}) => new Promise((r) => { const i = ++n; waiting.set(i, r); sock.send(JSON.stringify({ id: i, method, params })) }) }
    dockPageSockets.set(t.id, conn)
    // o tamanho da janela do host: 900 x 420 (WINDOW_W x WINDOW_H), no mesmo zoom do preview
    await conn.call('Emulation.setDeviceMetricsOverride', { width: 900, height: 420, deviceScaleFactor: 1.5, mobile: false })
    await conn.call('Emulation.setDefaultBackgroundColorOverride', { color: { r: 40, g: 44, b: 52, a: 1 } })
  }
  const { call: dcall } = conn
  const dmouse = (type, x, y, button = 'none', clickCount = 0) => dcall('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: button === 'none' ? 0 : button === 'left' ? 1 : 2 })
  return {
    id: t.id,
    call: dcall,
    evaluate: async (expression) => (await dcall('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value,
    mouse: dmouse,
    click: async (x, y, button = 'left') => { await dmouse('mouseMoved', x, y); await dmouse('mousePressed', x, y, button, 1); await dmouse('mouseReleased', x, y, button, 1) },
    shot: async (name, h = 420) => {
      const { data } = await dcall('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 900, height: h, scale: 1.5 } })
      fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'))
    },
  }
}

// Abre os Ajustes pela engrenagem do painel (o menu rápido não tem mais "Ajustes"): no dock clica no botão que abre o painel;
// no notch passa o mouse no topo; se o painel não abrir (modo "clicar"), clica no topo
const openAjustes = async () => {
  const w = await evaluate('innerWidth')
  const gear = 'header button[aria-label="Ajustes"]'
  if (await evaluate(`!!document.querySelector('button[aria-label="Abrir o painel"]')`)) await clickText('Abrir o painel')
  else { await mouse('mouseMoved', w / 2, 12); await sleep(250); await mouse('mouseMoved', w / 2, 60) }
  await sleep(700)
  if (!(await evaluate(`!!document.querySelector(${JSON.stringify(gear)})`))) { await click(w / 2, 12); await sleep(700) }
  await clickText('Ajustes', gear)
}

// Ajudantes entregues às cenas
const ctx = {
  fs, path, VW, VH, OUT, call, evaluate, host, mouse, click, clickText, clickPane, openAjustes, shot, shotBottom, sleep, iso, load, hoverOpen, clipCheck, dockCheck, dockLoad, dockShot, dockPage,
  SETTINGS, SESSIONS, MEDIA, CONTROLS, SYSTEM, GAMECFG, QUEUE, DOCK_SETTINGS, DOCK_PLACEMENT, pngIcon, W, dApp, baseApps, manyApps,
}
const scenes = {}
for (const file of fs.readdirSync(path.join(HERE, 'scenes')).filter((f) => f.endsWith('.mjs')).sort()) {
  Object.assign(scenes, (await import(pathToFileURL(path.join(HERE, 'scenes', file)).href)).default(ctx))
}

try {
  // Nome errado sai com código 1: sem isto a rodada termina "certa" sem ter olhado nada
  if (ONLY) for (const n of ONLY) if (!scenes[n]) { process.exitCode = 1; console.log('cena desconhecida:', n, '(disponíveis:', Object.keys(scenes).join(', ') + ')') }
  for (const [name, fn] of Object.entries(scenes)) {
    if (ONLY && !ONLY.includes(name)) continue
    try { await fn() } catch (e) { console.log(name, 'ERRO', e.message) }
  }
} finally {
  for (const c of dockPageSockets.values()) c.sock.close()
  ws.close(); edge.kill(); server.close()
}
