// Ponte do celular: HTTP só em 127.0.0.1 (o celular chega pelo `tailscale serve`, nunca por porta aberta).
// Abre: node server.js --parent <pid do host>   (o host abre com o node.exe do Find-NodeExe)
// Segurança de toda rota /api: Host na lista (.ts.net ou 127.0.0.1:porta) -> cabeçalho Tailscale-User-Login igual ao dono -> Authorization: Bearer
// (pareamento e health não pedem o Bearer). Sem dono identificado a API fica fechada.
// Host <-> ponte só por arquivos na pasta celular\ (paths.js). Log nunca tem código, token, hash, nome da tailnet,
// endereço de push nem conteúdo de pedido do Claude.
// Parte 2: responder pedidos do Claude (claude.js grava claude\respostas como o host) e push de pedido parado (push.js).
// Parte 3: painel com vários notes. A PWA aberta num note chama os outros por fetch cross-origin: CORS só para a mesma tailnet
// (cors.js), com `Origin` fora da lista = 403 antes de qualquer outra checagem; OPTIONS responde sem dado; DELETE /api/device
// deixa o aparelho se remover sozinho ("Remover do painel").
// Parte 4: controlar o PC. POST /api/action vira um pedido da API local do notch (actions.js, lista branca, sem texto livre) e
// GET /api/pc devolve o estado do PC (bateria, CPU, volume...) e a cota do Claude; a ponte só passa o pedido por arquivo, nunca mexe no sistema.
// Parte 5: GET /api/apps (apps do Iniciar e fixados) e GET /api/running (apps abertos) vêm do host pelo mesmo caminho; abrir, fechar, forçar e a energia
// (com contagem de 15 s no notch) são ações da lista de /api/action. GET /api/running/icon?id=<12 hex> devolve o PNG do ícone de um app da última lista.
// Ver a tela do PC (screen.js): POST /api/screen/start|switch|renew|stop, GET /api/screen/stream (quadros em fluxo contínuo) e GET /api/screen/frame (um JPEG por consulta, plano B); o host autoriza (tela.ativa), o
// capturador roda num processo à parte e nada de imagem vai para o disco. Zoom nítido: POST /api/screen/view { x, y, w, h } | { full: true }. Controlar: POST /api/screen/control { on } e POST /api/screen/input { kind, ... }
// (mouse e teclado, só com o ajuste do PC; o texto digitado nunca vai a log).
// O notch inteiro no celular (mirror.js, relay.js): GET /api/mirror (long-poll, só com o ajuste ligado no PC) entrega o espelho saneado e
// POST /api/ui devolve ao host o que o celular fez (lista fechada, host valida de novo).
// Área de transferência (transfer.js): GET /api/clipboard (só id e tamanho do texto que o PC mandou), POST /api/clipboard/take (pega o texto, uso único) e
// POST /api/clipboard { text } (texto do celular para a área de transferência do PC; corpo de até 96 KB só nesta rota). O texto nunca vai a log, estado nem push.
// Mandar link e arquivo do celular (inbox.js): POST /api/inbox/link, /api/inbox/start e /api/inbox/<id> (corpo cru, direto ao disco); o Share Target da PWA
// (POST /compartilhar) é do service worker: sem ele a ponte só devolve 303 para a página, sem ler o corpo.
// Arquivo do PC para o celular (outbox.js): GET /api/outbox (nome, tamanho e prazo; nunca o caminho) e GET /api/outbox/<id> (o arquivo, uso único, só com o Bearer).
// Bateria do celular (battery.js): POST /api/battery { level, charging } guarda só o último valor do aparelho do Bearer (memória da ponte); o valor vai no estado.json e nunca ao log.
// Avisos (push.js): GET /api/push/status (estado e última entrega do aparelho do Bearer) e POST /api/push/test (um aviso de teste só para ele, 1 a cada 10 s); o log só leva evento e código.
// Resumo numa consulta só (summary.js): GET /api/summary?since=<etag>&c=<id da página> junta estado, números do PC, texto e arquivo do PC; segura até 20 s sem novidade; as rotas separadas continuam.
// `c` (8 hex, também no /api/mirror): a consulta nova da mesma página troca a antiga, que termina com 204; sem `c` vale a regra de antes (uma por aparelho, a segunda volta 429).
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { createAuth, sha256, writeJsonAtomic } = require('./auth');
const { allowedOrigin, cspFor, preflightHeaders } = require('./cors');
const { createLog } = require('./log');
const { createStaticFiles } = require('./static-files');
const { PORT, phonePaths } = require('./paths');
const { createActions } = require('./actions');
const { createScreen } = require('./screen');
const { createInput } = require('./input');
const { createMirror } = require('./mirror');
const { createRelay } = require('./relay');
const { BODY_MAX_CLIPBOARD, createTransfer } = require('./transfer');
const { createInbox } = require('./inbox');
const { createOutbox } = require('./outbox');
const { createSummary } = require('./summary');
const { createBattery, parseBattery } = require('./battery');
const { answerRequest, createClaudeNotifier, listRequests, hookWaitMs } = require('./claude');
const { createNotice, SESSION_KEY_RE } = require('./notice');
const { LEVEL_MAX, createPusher, createPushStore, loadOrCreateVapid, parseSubscription } = require('./push');
const { isAlive, isGameMode, readPhoneState } = require('./state');
const { findExe, readTailscale } = require('./tailscale');
const { createLink } = require('./link');
const { createOwnerGate } = require('./owner-gate');

const BODY_MAX = 4096;
const HEARTBEAT_STALE_MS = 30 * 1000;
const TAILSCALE_EVERY_MS = 60 * 1000;
/** Depois de uma leitura do Tailscale com erro: relê em 5, 10 e 20 s e só então volta ao ritmo normal */
const TAILSCALE_RETRY_MS = [5000, 10000, 20000];
const STATE_EVERY_MS = 10 * 1000;
const TICK_MS = 1000;
/** Relógio de cada pedido: o corpo tem que chegar inteiro neste tempo (o envio de arquivo tem os relógios dele, em inbox.js) */
const REQUEST_READ_MS = 15000;
/** Aviso de teste (POST /api/push/test): no máximo um a cada 10 s por aparelho */
const PUSH_TEST_EVERY_MS = 10 * 1000;
const REQUEST_FILE_RE = /^[\w-]{1,64}\.json$/;
const TS_HOST_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.ts\.net(:\d{1,5})?$/;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/** Cabeçalhos de segurança de toda resposta; o CSP libera os outros notes da tailnet em `connect-src` só com o nome da máquina conhecido */
function securityHeaders(dnsName) {
  return {
    'Content-Security-Policy': cspFor(dnsName),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
}

/** Host da lista: o do serve (*.ts.net) ou o direto (127.0.0.1:porta) */
function hostAllowed(host, port) {
  const h = String(host || '').toLowerCase();
  return h === `127.0.0.1:${port}` || TS_HOST_RE.test(h);
}

// Os cabeçalhos de segurança e de CORS entram antes (res.setHeader, no começo do pedido) e o writeHead só junta os da resposta
/** @param {import('http').ServerResponse} res */
function send(res, status, body, extra = {}) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(payload),
    ...extra,
  });
  res.end(payload);
}

/** Resposta sem corpo (204) */
function sendEmpty(res, status, extra = {}) {
  res.writeHead(status, { 'Cache-Control': 'no-store', ...extra });
  res.end();
}

/** Lê o corpo até `max` (BODY_MAX, 4 KB; só a área de transferência pede mais); passou disso = null (o chamador responde 413) */
function readBody(req, max = BODY_MAX) {
  return new Promise((resolve) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > max) return resolve(null);
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > max) {
        resolve(null);
        req.resume(); // descarta o resto sem derrubar a conexão (o 413 precisa chegar)
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(null));
  });
}

/** Corpo JSON de um POST (até `max`, BODY_MAX por padrão): { ok: true, data } ou { ok: false, status, body } com o erro pronto */
async function readJson(req, max = BODY_MAX) {
  const body = await readBody(req, max);
  if (body === null) return { ok: false, status: 413, body: { error: 'grande' } };
  try {
    return { ok: true, data: JSON.parse(body) };
  } catch {
    return { ok: false, status: 400, body: { error: 'json' } };
  }
}

/**
 * Cria o servidor (sem abrir a porta). `info` é lido a cada pedido: { owner, dnsName }.
 * @param {{ paths: ReturnType<typeof phonePaths>, auth: ReturnType<typeof createAuth>, info: () => { owner: string | null, dnsName: string | null }, port?: number, log?: (msg: string) => void, now?: () => number, pcName?: string, push?: { key: string, store: ReturnType<typeof createPushStore>, pusher?: ReturnType<typeof createPusher> | null }, actions?: ReturnType<typeof createActions> }} opcoes
 * `port` é a porta que vale no Host (a real da ponte; os testes usam uma aleatória). `push` sem valor = rotas de push respondem 404; `actions` sem valor = /api/action e /api/pc respondem 404.
 * `gate` (owner-gate.js) decide o dono; sem ele vale só o `info().owner` (sem dono = 403, nunca 503).
 */
function createServer({ paths, auth, info, gate, port = PORT, log = () => {}, now = Date.now, pcName, push, actions, screen, input, mirror, relay, transfer, inbox, outbox, link, summary, battery, notice }) {
  const ownerGate = gate || {
    check: (login) => {
      const { owner } = info();
      return owner && login && login.toLowerCase() === owner ? 'ok' : 'owner';
    },
  };
  let hostLogged = false;
  /** Quando cada aparelho pediu o último aviso de teste (só memória) */
  const pushTestedAt = new Map();
  /** Último log de recusa do controle, por motivo (no máximo um a cada 10 s) */
  const inputLogged = new Map();
  const root = (() => {
    try {
      return fs.realpathSync(paths.dist);
    } catch {
      return path.resolve(paths.dist);
    }
  })();

  /** Registra uma vez o FORMATO do Host recebido (nunca o nome): ajuda a descobrir o que o serve repassa */
  function noteHost(host) {
    if (hostLogged) return;
    hostLogged = true;
    const h = String(host || '').toLowerCase();
    const { dnsName } = info();
    const kind = h === `127.0.0.1:${port}` ? 'local' : dnsName && (h === dnsName || h.startsWith(`${dnsName}:`)) ? 'igual ao da máquina' : TS_HOST_RE.test(h) ? 'ts.net diferente do da máquina' : 'fora da lista';
    log(`primeiro Host recebido: ${kind}`);
  }

  /** Compressão, ETag e Cache-Control dos arquivos do app (static-files.js); nada é lido nem comprimido antes de alguém pedir */
  const statics = createStaticFiles();

  function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'metodo' }, { Allow: 'GET, HEAD' });
    let rel;
    try {
      rel = decodeURIComponent(pathname);
    } catch {
      return send(res, 404, { error: 'nao-achado' });
    }
    if (rel === '/') rel = '/index.html';
    // sem "..", barra invertida, dois-pontos (fluxo alternativo do NTFS), nem byte nulo
    if (/[\\:\0]/.test(rel) || rel.split('/').some((part) => part === '..' || part === '.')) return send(res, 404, { error: 'nao-achado' });
    const type = MIME[path.extname(rel).toLowerCase()];
    if (!type) return send(res, 404, { error: 'nao-achado' });
    let file;
    try {
      file = fs.realpathSync(path.join(root, rel));
    } catch {
      return send(res, 404, { error: 'nao-achado' });
    }
    if (!file.startsWith(root + path.sep)) return send(res, 404, { error: 'nao-achado' });
    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      return send(res, 404, { error: 'nao-achado' });
    }
    if (!stat.isFile()) return send(res, 404, { error: 'nao-achado' });
    statics.send(req, res, { file, stat, rel, ext: path.extname(rel).toLowerCase(), type });
  }

  async function api(req, res, pathname) {
    const route = pathname.replace(/\/+$/, '');
    // CORS (depois do Host, antes do dono): `Origin` fora da tailnet = 403; origem boa recebe os cabeçalhos em toda resposta,
    // até nos erros (o painel precisa ler o 403 "dono" e o 401 para dizer o que houve). Sem `Origin` (mesma origem, curl) não tem CORS
    res.setHeader('Vary', 'Origin');
    const origin = req.headers.origin;
    let allowed = null;
    if (origin !== undefined) {
      allowed = allowedOrigin(origin, { dnsName: info().dnsName, port });
      if (!allowed) return send(res, 403, { error: 'origem' });
      res.setHeader('Access-Control-Allow-Origin', allowed);
    }
    if (req.method === 'OPTIONS') {
      // preflight: sem dado e sem Bearer; qualquer rota /api responde igual (não revela quais existem)
      if (!allowed) return send(res, 403, { error: 'origem' });
      return sendEmpty(res, 204, preflightHeaders(allowed));
    }
    // Dono: sem ele identificado a API fica fechada; pedido local direto não traz o cabeçalho e é recusado (403).
    // Dono ainda desconhecido (Tailscale acabou de voltar, CLI lenta) com login presente = 503 "iniciando": o app tenta de novo em 2 s, sem dizer "conta diferente"
    const verdict = ownerGate.check(String(req.headers['tailscale-user-login'] || ''));
    if (verdict === 'starting') return send(res, 503, { error: 'iniciando' }, { 'Retry-After': '2' });
    if (verdict !== 'ok') return send(res, 403, { error: 'dono' });

    if (route === '/api/health') {
      if (req.method !== 'GET') return send(res, 405, { error: 'metodo' }, { Allow: 'GET' });
      return send(res, 200, { ok: true });
    }
    if (route === '/api/pair') {
      if (req.method !== 'POST') return send(res, 405, { error: 'metodo' }, { Allow: 'POST' });
      const body = await readBody(req);
      if (body === null) return send(res, 413, { error: 'grande' }, { Connection: 'close' });
      let data;
      try {
        data = JSON.parse(body);
      } catch {
        return send(res, 400, { error: 'json' });
      }
      if (!data || typeof data !== 'object' || typeof data.code !== 'string') return send(res, 400, { error: 'pedido' });
      const result = auth.pair(data.code, data.name);
      if (!result.ok) {
        log(`pareamento recusado: ${result.error}`);
        // 'ocupado' = aparelhos.json ilegível agora (arquivo preso): o código continua valendo e o app tenta de novo
        if (result.error === 'ocupado') return send(res, 503, { error: 'iniciando' }, { 'Retry-After': '2' });
        return send(res, result.error === 'rate' ? 429 : result.error === 'limite' ? 409 : 401, { error: result.error });
      }
      log('aparelho pareado');
      return send(res, 200, { token: result.token, deviceId: result.deviceId, pcName: pcName || os.hostname() });
    }

    // daqui para baixo: Bearer
    const header = String(req.headers.authorization || '');
    const match = /^Bearer ([A-Za-z0-9_-]+)$/.exec(header);
    // Lista de aparelhos ilegível agora (arquivo preso): "iniciando", não "token revogado" (o app tenta de novo em 2 s em vez de achar que perdeu o acesso)
    if (match && !auth.ready()) return send(res, 503, { error: 'iniciando' }, { 'Retry-After': '2' });
    const device = match ? auth.check(match[1]) : null;
    if (!device) return send(res, 401, { error: 'token' });
    // "Este aparelho consultou a ponte" (o app aberto): é o que impede o aviso "respondido" de ir a quem já viu a resposta. O texto do aviso e o push ficam de fora (é o service worker sozinho)
    if (notice && route !== '/api/notice' && !route.startsWith('/api/push/')) notice.deviceSeen(device.id);
    if (route === '/api/state') {
      if (req.method !== 'GET') return send(res, 405, { error: 'metodo' }, { Allow: 'GET' });
      return send(res, 200, readPhoneState(paths, { now, pcName }));
    }
    if (summary && route === '/api/summary') {
      // Resumo do note (summary.js): a consulta fica aberta até haver novidade (20 s no máximo). Nada dele vai ao log
      if (req.method !== 'GET') return send(res, 405, { error: 'metodo' }, { Allow: 'GET' });
      const params = new URL(req.url || '/', 'http://x').searchParams;
      const since = params.get('since') || '';
      const page = params.get('c') || ''; // id da página (8 hex): a consulta nova da mesma página troca a antiga; sem ele, a regra de antes
      let closed = false;
      let abort = () => {};
      res.on('close', () => {
        closed = true;
        abort();
      });
      const result = await summary.poll(device.id, { since, c: page }, { onAbort: (fn) => ((abort = fn), closed && fn()) });
      if (closed) return;
      if (!result) return send(res, 429, { error: 'limite' });
      if (result.replaced) return sendEmpty(res, 204); // uma consulta mais nova desta página tomou o lugar
      return send(res, 200, result);
    }
    if (link && route === '/api/link') {
      // Como este celular chega ao PC (direto ou pelo relé) e o que está de pé: só códigos, nunca IP, nome nem login (link.js)
      if (req.method !== 'GET') return send(res, 405, { error: 'metodo' }, { Allow: 'GET' });
      const way = await link.lookup(String(req.headers['x-forwarded-for'] || ''));
      let apiDir = false;
      try {
        apiDir = fs.statSync(paths.apiRequests).isDirectory();
      } catch {
        // sem pasta = API local desligada
      }
      return send(res, 200, { path: way.path, region: way.region, checks: { notch: isAlive(paths, now()), api: apiDir, mirror: Boolean(paths.mirrorOn) && fs.existsSync(paths.mirrorOn) } });
    }
    if (route === '/api/device') {
      // "Remover do painel": o aparelho do Bearer se revoga sozinho (depois disso o token dá 401) e leva a inscrição de push
      if (req.method !== 'DELETE') return send(res, 405, { error: 'metodo' }, { Allow: 'DELETE' });
      auth.forget(device.id);
      if (push) push.store.remove(device.id);
      if (battery) battery.forget(device.id);
      log('aparelho removido pelo próprio celular');
      return sendEmpty(res, 204);
    }
    // Bateria do celular: o aparelho vem do Bearer, nunca do corpo; nada do valor vai ao log. 204 guardou · 400 fora do formato · 413 corpo grande
    if (battery && route === '/api/battery') {
      if (req.method !== 'POST') return send(res, 405, { error: 'metodo' }, { Allow: 'POST' });
      const parsed = await readJson(req);
      if (!parsed.ok) return send(res, parsed.status, parsed.body, parsed.status === 413 ? { Connection: 'close' } : {});
      const reading = parseBattery(parsed.data);
      if (!reading) return send(res, 400, { error: 'pedido' });
      battery.set(device.id, reading);
      return sendEmpty(res, 204);
    }
    if (actions && route === '/api/action') {
      if (req.method !== 'POST') return send(res, 405, { error: 'metodo' }, { Allow: 'POST' });
      const parsed = await readJson(req);
      if (!parsed.ok) return send(res, parsed.status, parsed.body, parsed.status === 413 ? { Connection: 'close' } : {});
      const result = await actions.run(parsed.data);
      // log só com o id da lista branca e o motivo: nunca valor nem corpo do celular
      if (result.action) log(`ação do celular: ${result.action} ${result.status === 200 ? 'ok' : `recusada (${result.error})`}`);
      return send(res, result.status, result.body);
    }
    if (actions && route === '/api/pc') {
      if (req.method !== 'GET') return send(res, 405, { error: 'metodo' }, { Allow: 'GET' });
      return send(res, 200, await actions.pcState());
    }
    // Ícone de um app aberto (Celular › Fechar apps do PC, parte 5): PNG de 32 px de um id da última lista de /api/running. Mesma cadeia de toda rota (Host, Origin, dono, Bearer);
    // 400 id fora do padrão, 404 fora da lista. Nada vai ao log (nem id, nem nome)
    if (actions && route === '/api/running/icon') {
      if (req.method !== 'GET') return send(res, 405, { error: 'metodo' }, { Allow: 'GET' });
      const ids = new URL(req.url || '/', 'http://x').searchParams.getAll('id');
      const icon = await actions.runningIcon(ids.length === 1 ? ids[0] : null); // sem id, ou id repetido = valor fora do padrão (400)
      if (icon.status === 200 && icon.png) {
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'Content-Length': icon.png.length });
        return res.end(icon.png);
      }
      return send(res, icon.status, icon.body || { error: 'interno' });
    }
    // Apps e energia (parte 5): listas do Iniciar e dos apps abertos; sempre 200 (o problema do host vai em `problem`); nada vai ao log
    if (actions && (route === '/api/apps' || route === '/api/running')) {
      if (req.method !== 'GET') return send(res, 405, { error: 'metodo' }, { Allow: 'GET' });
      return send(res, 200, route === '/api/apps' ? await actions.appsList() : await actions.runningList());
    }
    // Atalhos configurados no PC (shortcuts.ps1): sempre 200 (o problema do host vai em `problem`); rodar um é POST /api/action { action: 'shortcut.run', value, confirm? }
    if (actions && route === '/api/shortcuts') {
      if (req.method !== 'GET') return send(res, 405, { error: 'metodo' }, { Allow: 'GET' });
      return send(res, 200, await actions.shortcutsList());
    }
    if (screen && route.startsWith('/api/screen/')) {
      const part = route.slice('/api/screen/'.length);
      if (part === 'frame') {
        if (req.method !== 'GET') return send(res, 405, { error: 'metodo' }, { Allow: 'GET' });
        const frame = await screen.frame(device);
        if (frame.status === 200 && frame.jpeg) {
          res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'Content-Length': frame.jpeg.length });
          return res.end(frame.jpeg);
        }
        if (frame.status === 204) return sendEmpty(res, 204);
        return send(res, frame.status, frame.body || { error: 'interno' });
      }
      // Corrente de quadros (CONTRATOS §9): uma resposta só, sem Content-Length (chunked), com registros etiqueta + tamanho + dados. `?save=1` = economia de dados
      if (part === 'stream') {
        if (req.method !== 'GET') return send(res, 405, { error: 'metodo' }, { Allow: 'GET' });
        const query = new URL(req.url || '/', 'http://x').searchParams;
        const opened = screen.stream(device, { save: query.get('save') === '1' });
        if (opened.status !== 200 || !opened.attach) return send(res, opened.status, opened.body || { error: 'interno' });
        res.setHeader('Content-Type', 'application/vnd.notch.frames');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Accel-Buffering', 'no'); // proxy que respeita: não segura a corrente
        res.writeHead(200);
        res.flushHeaders();
        opened.attach(res);
        return;
      }
      if (part === 'start' || part === 'switch' || part === 'control' || part === 'renew' || part === 'stop') {
        if (req.method !== 'POST') return send(res, 405, { error: 'metodo' }, { Allow: 'POST' });
        let data;
        if (part !== 'stop' && part !== 'renew') {
          const parsed = await readJson(req);
          if (!parsed.ok) return send(res, parsed.status, parsed.body, parsed.status === 413 ? { Connection: 'close' } : {});
          data = parsed.data;
        }
        const result = await screen[part](device, data);
        // log só com a palavra e o motivo da recusa: nunca valor, sessão nem imagem
        log(`tela do celular: ${part} ${result.status === 200 ? 'ok' : `recusada (${result.body && result.body.error})`}`);
        return send(res, result.status, result.body);
      }
      // Zoom nítido: POST { x, y, w, h } (frações de 0 a 1) ou { full: true } -> 204. O valor nunca vai ao log; a recusa entra só com o motivo, uma vez por motivo a cada 10 s
      if (part === 'view') {
        if (req.method !== 'POST') return send(res, 405, { error: 'metodo' }, { Allow: 'POST' });
        const parsed = await readJson(req);
        if (!parsed.ok) return send(res, parsed.status, parsed.body, parsed.status === 413 ? { Connection: 'close' } : {});
        const result = screen.view(device, parsed.data);
        if (result.status === 204) return sendEmpty(res, 204);
        const reason = `vista ${String(result.body && result.body.error)}`;
        const t = now();
        if (!(inputLogged.get(reason) > t - 10000)) {
          inputLogged.set(reason, t);
          log(`tela do celular: ${reason}`);
        }
        return send(res, result.status, result.body);
      }
      // Controle (mouse e teclado): POST { kind, ... }. NADA do corpo vai ao log (texto digitado!); o sucesso nem aparece (são até 30 por segundo) e a recusa
      // entra só com o motivo, no máximo uma vez por motivo a cada 10 s
      if (part === 'input') {
        if (req.method !== 'POST') return send(res, 405, { error: 'metodo' }, { Allow: 'POST' });
        const parsed = await readJson(req);
        if (!parsed.ok) return send(res, parsed.status, parsed.body, parsed.status === 413 ? { Connection: 'close' } : {});
        const result = await screen.input(device, parsed.data);
        if (result.status !== 200) {
          const reason = String(result.body && result.body.error);
          const t = now();
          if (!(inputLogged.get(reason) > t - 10000)) {
            inputLogged.set(reason, t);
            log(`tela do celular: controle recusado (${reason})`);
          }
        }
        return send(res, result.status, result.body);
      }
      return send(res, 404, { error: 'nao-achado' });
    }
    // Touchpad e teclado sem ver a tela (input.js): POST /api/input/start|stop e POST /api/input { seq, events }. NADA do corpo vai ao log (texto digitado!)
    if (input && (route === '/api/input' || route === '/api/input/start' || route === '/api/input/stop')) {
      if (req.method !== 'POST') return send(res, 405, { error: 'metodo' }, { Allow: 'POST' });
      if (route === '/api/input/stop') {
        const result = await input.stop(device);
        return send(res, result.status, result.body);
      }
      if (route === '/api/input/start') {
        const result = await input.start(device);
        log(`toque do celular: início ${result.status === 200 ? 'ok' : `recusado (${result.body && result.body.error})`}`);
        return send(res, result.status, result.body);
      }
      const parsed = await readJson(req);
      if (!parsed.ok) return send(res, parsed.status, parsed.body, parsed.status === 413 ? { Connection: 'close' } : {});
      const result = await input.send(device, parsed.data);
      if (result.status === 204) return sendEmpty(res, 204);
      const reason = String(result.body && result.body.error);
      const t = now();
      if (!(inputLogged.get(reason) > t - 10000)) {
        inputLogged.set(reason, t);
        log(`toque do celular: comando recusado (${reason})`);
      }
      return send(res, result.status, result.body);
    }
    if (mirror && route === '/api/mirror') {
      if (req.method !== 'GET') return send(res, 405, { error: 'metodo' }, { Allow: 'GET' });
      const params = new URL(req.url || '/', 'http://x').searchParams;
      const since = Number(params.get('since'));
      let closed = false;
      let abort = () => {};
      res.on('close', () => {
        closed = true;
        abort();
      });
      const result = await mirror.poll(device.id, { epoch: String(params.get('epoch') || ''), since: Number.isInteger(since) ? since : 0, c: params.get('c') || '' }, { onAbort: (fn) => ((abort = fn), closed && fn()) });
      if (closed) return;
      if (!result) return send(res, 429, { error: 'limite' });
      if (result.replaced) return sendEmpty(res, 204); // uma consulta mais nova desta página tomou o lugar
      return send(res, 200, result);
    }
    if (relay && route === '/api/ui') {
      if (req.method !== 'POST') return send(res, 405, { error: 'metodo' }, { Allow: 'POST' });
      const parsed = await readJson(req);
      if (!parsed.ok) return send(res, parsed.status, parsed.body, parsed.status === 413 ? { Connection: 'close' } : {});
      const result = relay.send(device.id, parsed.data);
      // log só com o tipo aceito e o motivo da recusa: nunca o conteúdo
      if (result.type) log(`celular (notch): ${result.type} ${result.status === 202 ? 'ok' : `recusado (${result.body && result.body.error})`}`);
      return send(res, result.status, result.body);
    }
    // Área de transferência: o texto só passa depois de Host + dono + Bearer; nada dele (nem o tamanho) vai ao log
    if (transfer && (route === '/api/clipboard' || route === '/api/clipboard/take')) {
      const take = route === '/api/clipboard/take';
      if (!take && req.method === 'GET') {
        const waiting = transfer.peek();
        return waiting ? send(res, 200, waiting) : sendEmpty(res, 204);
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'metodo' }, { Allow: take ? 'POST' : 'GET, POST' });
      const parsed = await readJson(req, take ? BODY_MAX : BODY_MAX_CLIPBOARD);
      if (!parsed.ok) return send(res, parsed.status, parsed.body, parsed.status === 413 ? { Connection: 'close' } : {});
      const result = take ? transfer.take(parsed.data, device) : await transfer.receive(parsed.data, device);
      return send(res, result.status, result.body);
    }
    if (inbox && route.startsWith('/api/inbox/')) {
      const part = route.slice('/api/inbox/'.length);
      if (req.method !== 'POST') return send(res, 405, { error: 'metodo' }, { Allow: 'POST' });
      let result;
      if (part === 'link' || part === 'start') {
        const parsed = await readJson(req);
        if (!parsed.ok) return send(res, parsed.status, parsed.body, parsed.status === 413 ? { Connection: 'close' } : {});
        result = inbox[part](device, parsed.data);
      } else {
        result = await inbox.upload(device, part, req);
        if (result.status === 499) return res.destroy();
      }
      // log só com o evento e o motivo: nunca nome, endereço, domínio nem caminho
      if (result.event) log(`recebido do celular: ${result.event}`);
      return send(res, result.status, result.body, result.status >= 400 && part !== 'link' && part !== 'start' ? { Connection: 'close' } : {});
    }
    // Arquivo do PC para o celular: só depois de Host + dono + Bearer; nome e caminho nunca vão ao log nem a uma resposta de erro
    if (outbox && (route === '/api/outbox' || route.startsWith('/api/outbox/'))) {
      if (req.method !== 'GET') return send(res, 405, { error: 'metodo' }, { Allow: 'GET' });
      if (route === '/api/outbox') return send(res, 200, outbox.list());
      const result = outbox.serve(device, route.slice('/api/outbox/'.length), res);
      if (result === null) return; // o arquivo está saindo (outbox.js escreve a resposta)
      if (result.event) log(`envio ao celular: ${result.event}`);
      return send(res, result.status, result.body);
    }
    if (route === '/api/claude/answer') {
      if (req.method !== 'POST') return send(res, 405, { error: 'metodo' }, { Allow: 'POST' });
      const parsed = await readJson(req);
      if (!parsed.ok) return send(res, parsed.status, parsed.body, parsed.status === 413 ? { Connection: 'close' } : {});
      const result = answerRequest(paths, parsed.data, { now, alive: isAlive(paths, now()), gameMode: isGameMode(paths) });
      // log só com o tipo da decisão: nunca o id, a ferramenta nem o alvo do pedido
      log(result.status === 200 ? `pedido do Claude respondido pelo celular (${result.decision})` : `resposta ao pedido do Claude recusada (${result.status})`);
      if (result.status === 200 && notice) notice.markAnswered(parsed.data.id, device.id); // o toque num aviso velho diz "você já respondeu isso pelo celular"
      return send(res, result.status, result.body);
    }
    // Para onde o toque num aviso leva (notice.js): ?r=<pedido> (aberto, com título e linha, ou como saiu) ou ?s=<16 hex> (resumo da sessão que terminou).
    // 400 pedido se faltar, vierem os dois, repetido ou fora do formato. O log só leva o tipo e o estado: nunca id, título nem texto
    if (notice && route === '/api/notice') {
      if (req.method !== 'GET') return send(res, 405, { error: 'metodo' }, { Allow: 'GET' });
      const params = new URL(req.url || '/', 'http://x').searchParams;
      const asked = params.getAll('r');
      const session = params.getAll('s');
      if (asked.length + session.length !== 1) return send(res, 400, { error: 'pedido' });
      if (asked.length === 1 && !/^[\w-]{1,64}$/.test(asked[0])) return send(res, 400, { error: 'pedido' });
      if (session.length === 1 && !SESSION_KEY_RE.test(session[0])) return send(res, 400, { error: 'pedido' });
      const result = asked.length === 1 ? notice.request(asked[0]) : notice.session(session[0]);
      log(`aviso consultado: ${result.kind} ${result.state}`);
      return send(res, 200, result);
    }
    if (push && route === '/api/push/key') {
      if (req.method !== 'GET') return send(res, 405, { error: 'metodo' }, { Allow: 'GET' });
      return send(res, 200, { key: push.key });
    }
    // Estado do aviso deste aparelho (só o do Bearer): on (inscrito) · lost (o servidor de push encerrou a inscrição) · off; level = nível do service worker; lastOkAt = última entrega aceita
    if (push && route === '/api/push/status') {
      if (req.method !== 'GET') return send(res, 405, { error: 'metodo' }, { Allow: 'GET' });
      const status = push.store.status(device.id);
      return status ? send(res, 200, status) : send(res, 503, { error: 'ocupado' });
    }
    // Aviso de teste só para o aparelho do Bearer. 404 sem-inscricao · 409 app-antigo (service worker de nível 1, não entende o teste) · 410 perdida · 429 espere · 502 envio. Log só com o resultado
    if (push && push.pusher && route === '/api/push/test') {
      if (req.method !== 'POST') return send(res, 405, { error: 'metodo' }, { Allow: 'POST' });
      const status = push.store.status(device.id);
      if (!status) return send(res, 503, { error: 'ocupado' });
      if (status.state === 'lost') return send(res, 410, { error: 'perdida' });
      const sub = push.store.list().find((s) => s.deviceId === device.id);
      if (status.state !== 'on' || !sub) return send(res, 404, { error: 'sem-inscricao' });
      if (status.level < 2) return send(res, 409, { error: 'app-antigo' });
      const t = now();
      for (const [id, at] of pushTestedAt) if (t - at >= PUSH_TEST_EVERY_MS) pushTestedAt.delete(id);
      if (pushTestedAt.has(device.id)) return send(res, 429, { error: 'espere' }, { 'Retry-After': String(Math.ceil(PUSH_TEST_EVERY_MS / 1000)) });
      pushTestedAt.set(device.id, t);
      const result = await push.pusher.send(sub, { t: 'test' }, { ttl: 60, urgency: 'normal', retry: false });
      if (result.ok) {
        log('aviso de teste enviado');
        return send(res, 200, { ok: true });
      }
      if (result.gone) {
        log('aviso de teste: inscrição perdida');
        return send(res, 410, { error: 'perdida' });
      }
      log(`aviso de teste: recusado (${result.status || 'rede'})`);
      return send(res, 502, { error: 'envio' });
    }
    if (push && route === '/api/push/subscribe') {
      if (req.method === 'DELETE') {
        if (!push.store.ready()) return send(res, 503, { error: 'ocupado' });
        if (push.store.remove(device.id)) log('inscrição de push removida');
        return send(res, 200, { ok: true });
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'metodo' }, { Allow: 'POST, DELETE' });
      const parsed = await readJson(req);
      if (!parsed.ok) return send(res, parsed.status, parsed.body, parsed.status === 413 ? { Connection: 'close' } : {});
      const sub = parseSubscription(parsed.data);
      if (!sub) {
        log('inscrição de push recusada: formato ou servidor de push fora da lista');
        return send(res, 400, { error: 'inscricao' });
      }
      // `v` opcional = nível do service worker do aparelho (1 a 99); ausente = 1 (app antigo)
      const level = parsed.data.v === undefined ? 1 : parsed.data.v;
      if (!Number.isInteger(level) || level < 1 || level > LEVEL_MAX) {
        log('inscrição de push recusada: nível fora do formato');
        return send(res, 400, { error: 'inscricao' });
      }
      if (!push.store.set(device.id, sub, level)) return send(res, 503, { error: 'ocupado' });
      log('inscrição de push registrada');
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: 'nao-achado' });
  }

  const server = http.createServer((req, res) => {
    const host = req.headers.host;
    noteHost(host);
    for (const [name, value] of Object.entries(securityHeaders(info().dnsName))) res.setHeader(name, value);
    const pathname = String(req.url || '/').split('?')[0].split('#')[0];
    if (!hostAllowed(host, port)) return send(res, 403, { error: 'host' });
    // Relógio do corpo: 15 s para chegar inteiro (menos o envio de arquivo, que tem os dele em inbox.js)
    const hasBody = req.method === 'POST' && (Number(req.headers['content-length']) > 0 || req.headers['transfer-encoding'] !== undefined);
    if (hasBody && !/^\/api\/inbox\/[0-9a-f]{32}$/.test(pathname)) {
      const clock = setTimeout(() => req.destroy(), REQUEST_READ_MS);
      clock.unref?.();
      req.once('end', () => clearTimeout(clock));
      res.once('close', () => clearTimeout(clock));
    }
    // Share Target sem service worker ativo: a página abre com o aviso, o corpo nem é lido
    if (pathname === '/compartilhar') return send(res, req.method === 'POST' ? 303 : 405, { error: 'compartilhar' }, req.method === 'POST' ? { Location: '/#compartilhar=erro', Connection: 'close' } : { Allow: 'POST' });
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      api(req, res, pathname).catch((erro) => {
        log(`erro na rota: ${erro && erro.name}`);
        if (!res.headersSent) send(res, 500, { error: 'interno' });
      });
      return;
    }
    serveStatic(req, res, pathname);
  });
  server.maxHeadersCount = 40;
  server.headersTimeout = 10000;
  server.requestTimeout = 16 * 60 * 1000; // o envio de arquivo (até 15 min); os outros pedidos têm o relógio de 15 s acima
  server.keepAliveTimeout = 5000;
  return server;
}

/**
 * Lê os pedidos do host (pedidos\*.json), aplica e apaga. Pedido inválido é apagado sem efeito.
 * @param {ReturnType<typeof phonePaths>} paths
 * @param {ReturnType<typeof createAuth>} auth
 */
function processRequests(paths, auth, log = () => {}, hooks = {}) {
  let names = [];
  try {
    names = fs.readdirSync(paths.requests).filter((n) => REQUEST_FILE_RE.test(n)).sort();
  } catch {
    return 0;
  }
  let applied = 0;
  for (const name of names) {
    const file = path.join(paths.requests, name);
    try {
      if (fs.statSync(file).size > BODY_MAX) throw new Error('grande');
      const req = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (req && req.action === 'pair-start') applied += auth.startPairing(req.codeHash, req.expiresAt) ? 1 : 0;
      else if (req && req.action === 'pair-cancel') (auth.cancelPairing(), applied++);
      else if (req && req.action === 'forget') applied += auth.forget(req.id) ? 1 : 0;
      else if (req && req.action === 'tailscale-refresh' && typeof hooks.refreshTailscale === 'function') (hooks.refreshTailscale(), applied++); // o notch ligou ou desligou o Tailscale: relê já
    } catch {
      log('pedido do host ilegível: ignorado');
    }
    try {
      fs.rmSync(file, { force: true });
    } catch {
      // fica para a próxima rodada
    }
  }
  return applied;
}

/** Monta o estado que o host lê (estado.json): sem token, sem hash, sem código */
function buildState({ auth, tail, startedAt, error, url, now, mirrorViewers = 0, transferOut = null, transferFiles = [], battery = null, pushStore = null }) {
  const open = auth.pairing();
  return {
    v: 1,
    pid: process.pid,
    startedAt: new Date(startedAt).toISOString(),
    updatedAt: new Date(now()).toISOString(),
    error: error || null,
    tailscale: tail.tailscale,
    serve: tail.serve,
    url: url || null,
    pairing: open ? { expiresAt: new Date(open.expiresAt).toISOString() } : null,
    // `battery` só existe no aparelho que já mandou uma leitura (nunca nulo): { level, charging, at }
    // `push` = o aviso deste aparelho: 'on' (inscrito), 'lost' (o servidor de push encerrou a inscrição) ou 'off' (sem inscrição); some com a lista ilegível agora
    devices: auth.list().map((d) => {
      const reading = battery ? battery.get(d.id) : null;
      const status = pushStore ? pushStore.status(d.id) : null;
      const out = status ? { ...d, push: status.state } : { ...d };
      if (reading) out.battery = reading;
      return out;
    }),
    mirror: { viewers: mirrorViewers },
    // área de transferência: só o estado do texto que o PC mandou (id, estado, nome do aparelho que levou); nunca o texto
    // arquivo do PC para o celular: `files` só existe com algum item (até 6, { id, kind: 'file', state, by }); nunca nome nem caminho
    transfer: transferFiles.length > 0 ? { out: transferOut, files: transferFiles } : { out: transferOut },
  };
}

/** Pai vivo? (process.kill com sinal 0 só confere) */
function parentAlive(pid) {
  if (!pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (erro) {
    return Boolean(erro && erro.code === 'EPERM');
  }
}

/**
 * Sobe a ponte inteira (servidor, vigia, leitura do Tailscale, estado). Devolve { server, stop } ou rejeita com .code 'EADDRINUSE'.
 * Só os testes trocam: `pushTransport` (o POST do push), `pushAfterMs` (20 s), `pushRetryDelaysMs`, `unreadableWaitMs` (60 s de conteúdo inválido igual até guardar o aparelhos.json/push.json em .ilegivel e recomeçar vazio).
 * @param {{ paths: ReturnType<typeof phonePaths>, port?: number, parent?: number, now?: () => number, exec?: Function, exe?: string | null, onExit?: (code: number) => void, tickMs?: number, tailscaleEveryMs?: number, pushTransport?: import('./push').Transport, pushAfterMs?: number, pushRetryDelaysMs?: number[], actionWaitMs?: number, stateCacheMs?: number, linkCacheMs?: number }} opcoes
 * `actionWaitMs` (espera da resposta do host, 5 s), `stateCacheMs` (cache do estado do PC, 2 s) e `mirrorHoldMs` (long-poll do espelho, 25 s) e `transferOptions` (espera da resposta da área de transferência, vencimento do texto) só os testes trocam. Mandar do celular (inbox.js): `inboxFreeBytes` (espaço livre), `inboxIdleMs` (30 s) e `inboxResultWaitMs` (10 s) também só os testes trocam.
 */
async function startBridge({ paths, port = PORT, parent = 0, now = Date.now, exec, exe, onExit = (code) => process.exit(code), tickMs = TICK_MS, tailscaleEveryMs = TAILSCALE_EVERY_MS, tailscaleRetryMs = TAILSCALE_RETRY_MS, pushTransport, pushAfterMs, pushRetryDelaysMs, actionWaitMs, stateCacheMs, linkCacheMs, screenOptions, inputOptions, mirrorHoldMs, transferOptions, inboxFreeBytes, inboxIdleMs, inboxResultWaitMs, outboxOptions, summaryOptions, mirrorFirstWaitMs, mirrorFastMs, unreadableWaitMs }) {
  fs.mkdirSync(paths.requests, { recursive: true });
  const log = createLog(paths.log);
  const auth = createAuth({ file: paths.devices, now, log, unreadableWaitMs });
  const startedAt = now();
  const exePath = exe === undefined ? findExe() : exe;
  let tail = { tailscale: 'missing', serve: 'missing', dnsName: null, owner: null };
  let tailRead = false;
  // leitura do Tailscale em andamento, erros seguidos, relógio da próxima leitura e ponte encerrada (declarados antes de abrir a porta: um pedido logo na partida já pode pedir a leitura)
  let reading = null;
  let errorStreak = 0;
  let tsTimer = null;
  let stopped = false;
  // Push: chave VAPID (criada na primeira vez), inscrições e o avisador de pedidos parados. Sem a chave (disco) o push fica desligado
  const pushStore = createPushStore({ file: paths.push, now, log, unreadableWaitMs });
  /** @type {{ key: string, store: typeof pushStore } | undefined} */
  let push;
  /** @type {ReturnType<typeof createClaudeNotifier> | null} */
  let notifier = null;
  /** @type {ReturnType<typeof createPusher> | null} */
  let pusher = null;
  // Destino do toque nos avisos (notice.js): só memória; sem push também responde ao app
  const notice = createNotice({ paths, now, listPending: () => listRequests(paths, { now, alive: isAlive(paths, now()), gameMode: isGameMode(paths) }), limitMs: (view, seenAgeMs) => hookWaitMs(view.kind, seenAgeMs) });
  try {
    const vapid = loadOrCreateVapid(paths.vapid);
    if (vapid.created) log('chave VAPID criada');
    pusher = createPusher({ vapid, store: pushStore, transport: pushTransport, log, now, retryDelaysMs: pushRetryDelaysMs });
    push = { key: vapid.publicKey, store: pushStore, pusher };
    notifier = createClaudeNotifier({ paths, pusher, store: pushStore, isAlive: () => isAlive(paths, now()), isGameMode: () => isGameMode(paths), now, log, afterMs: pushAfterMs, notice });
  } catch {
    log('push desligado: não consegui criar a chave VAPID');
  }
  const actions = createActions({ paths, now, log, isAlive: () => isAlive(paths, now()), isGameMode: () => isGameMode(paths), waitMs: actionWaitMs, stateCacheMs });
  const screen = createScreen({ paths, ask: actions.ask, now, log, isAlive: () => isAlive(paths, now()), isGameMode: () => isGameMode(paths), ...screenOptions });
  const input = createInput({ paths, ask: actions.ask, now, log, isAlive: () => isAlive(paths, now()), isGameMode: () => isGameMode(paths), ...inputOptions });
  const mirror = createMirror({ paths, now, log, alive: () => isAlive(paths, now()), holdMs: mirrorHoldMs, firstWaitMs: mirrorFirstWaitMs, fastMs: mirrorFastMs });
  const relay = createRelay({ paths, now, alive: () => isAlive(paths, now()), onWatch: mirror.setWatch });
  const transfer = createTransfer({ paths, now, log, isAlive: () => isAlive(paths, now()), push: pusher ? { pusher, store: pushStore } : null, ...transferOptions });
  transfer.clearFolder();
  const inbox = createInbox({ paths, now, log, alive: () => isAlive(paths, now()), freeBytes: inboxFreeBytes, idleMs: inboxIdleMs, resultWaitMs: inboxResultWaitMs });
  inbox.clear();
  const outbox = createOutbox({ paths, now, log, isAlive: () => isAlive(paths, now()), isGame: () => isGameMode(paths), push: pusher ? { pusher, store: pushStore } : null, ...outboxOptions });
  outbox.clearFolder();
  // Dono e nome da máquina que valem: aguentam um soluço da leitura do Tailscale (owner-gate.js); `check` pede nova leitura quando o dono ainda é desconhecido
  const gate = createOwnerGate({ now, refresh: () => void refreshTailscale() });
  const link = createLink({ exe: exePath, exec, now, log, cacheMs: linkCacheMs });
  const summary = createSummary({ now, readState: () => readPhoneState(paths, { now, pcName: undefined }), peekClip: () => transfer.peek(), listOutbox: () => outbox.list(), pcState: () => actions.pcState(), ...summaryOptions });
  const battery = createBattery({ now });
  const server = createServer({ paths, auth, info: () => gate.effective(), gate, port, log, now, push, actions, screen, input, mirror, relay, transfer, inbox, outbox, link, summary, battery, notice });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve(undefined);
    });
  }).catch((erro) => {
    if (erro && erro.code === 'EADDRINUSE') {
      log('porta ocupada');
      try {
        writeJsonAtomic(paths.state, { ...buildState({ auth, tail, startedAt, error: 'porta', url: null, now }) });
      } catch {
        // sem estado: o host cai no "erro" do processo que saiu
      }
    }
    throw erro;
  });
  log(`ponte no ar (pid ${process.pid})`);

  let lastJson = '';
  let lastWrite = 0;
  function writeState(force) {
    if (!tailRead) return; // só depois da primeira leitura do Tailscale: antes o estado seria "tudo faltando"
    const state = buildState({ auth, tail, startedAt, error: null, url: tail.tailscale === 'ok' && tail.dnsName ? `https://${tail.dnsName}` : null, now, mirrorViewers: mirror.viewers(), transferOut: transfer.state(), transferFiles: outbox.state(), battery, pushStore });
    const comparable = JSON.stringify({ ...state, updatedAt: '' });
    if (!force && comparable === lastJson && now() - lastWrite < STATE_EVERY_MS) return;
    try {
      writeJsonAtomic(paths.state, state);
      lastJson = comparable;
      lastWrite = now();
    } catch {
      log('não consegui gravar o estado');
    }
  }
  // Uma leitura por vez (quem chega durante ela espera a mesma). Depois de `error` relê em 5, 10 e 20 s; nos outros casos, no ritmo normal.
  // Log só quando o estado muda; login e nome da máquina nunca vão a log
  function scheduleTailscale() {
    if (stopped) return;
    clearTimeout(tsTimer);
    const retry = tail.tailscale === 'error' && errorStreak >= 1 && errorStreak <= tailscaleRetryMs.length ? tailscaleRetryMs[errorStreak - 1] : tailscaleEveryMs;
    tsTimer = setTimeout(() => void refreshTailscale(), Math.min(retry, tailscaleEveryMs));
    tsTimer.unref?.();
  }
  function refreshTailscale() {
    if (reading) return reading;
    reading = (async () => {
      const before = `${tail.tailscale}|${tail.serve}`;
      tail = await readTailscale({ exe: exePath, port, exec });
      tailRead = true;
      errorStreak = tail.tailscale === 'error' ? errorStreak + 1 : 0;
      gate.update(tail);
      if (before !== `${tail.tailscale}|${tail.serve}`) log(`tailscale: ${tail.tailscale}, serve: ${tail.serve}`);
      writeState(true);
      scheduleTailscale();
    })().finally(() => {
      reading = null;
    });
    return reading;
  }

  function stop(code = 0) {
    if (stopped) return;
    stopped = true;
    clearInterval(tick);
    clearTimeout(tsTimer);
    screen.shutdown(); // mata o capturador da tela (o tela.ativa é do host)
    input.shutdown(); // mata o injetor do touchpad (o entrada.ativa é do host)
    mirror.shutdown();
    summary.shutdown(); // solta quem espera o resumo
    transfer.shutdown(); // o texto na memória some com o processo; a pasta area\ é esvaziada
    inbox.shutdown();
    outbox.shutdown(); // corta os downloads em andamento; a lista some da memória e a pasta envios\ é esvaziada
    try {
      fs.rmSync(paths.state, { force: true });
    } catch {
      // já era
    }
    server.close();
    server.closeAllConnections();
    log(`ponte encerrada (${code})`);
    onExit(code);
  }
  // Listas de aparelhos e de inscrições lidas sem erro? (log só quando muda; arquivo preso = não poda nada e tenta de novo no próximo tick)
  let devicesWasOk = true;
  let pushWasOk = true;
  const tick = setInterval(() => {
    if (!parentAlive(parent)) return stop(0);
    let heartbeatAge = Infinity;
    try {
      heartbeatAge = now() - fs.statSync(paths.heartbeat).mtimeMs;
    } catch {
      heartbeatAge = now() - startedAt; // sem batimento ainda: dá a mesma folga de 30 s a partir da partida
    }
    if (heartbeatAge > HEARTBEAT_STALE_MS) return stop(0);
    if (fs.existsSync(paths.stop)) {
      try {
        fs.rmSync(paths.stop, { force: true });
      } catch {
        // segue
      }
      return stop(0);
    }
    processRequests(paths, auth, log, { refreshTailscale: () => void refreshTailscale() });
    screen.tick();
    input.tick();
    mirror.tick();
    transfer.tick();
    inbox.sweep();
    outbox.tick();
    writeState(false);
    try {
      const devicesOk = auth.ready();
      const pushOk = pushStore.ready();
      if (devicesOk !== devicesWasOk) log(devicesOk ? 'lista de aparelhos lida de novo' : 'lista de aparelhos ilegível: não poda nada até ler de novo');
      if (pushOk !== pushWasOk) log(pushOk ? 'lista de inscrições lida de novo' : 'lista de inscrições ilegível: não grava nada até ler de novo');
      devicesWasOk = devicesOk;
      pushWasOk = pushOk;
      // sem lista confiável de aparelhos (null) a poda não faz nada: lista vazia por erro de leitura apagaria todas as inscrições
      const deviceIds = devicesOk ? auth.list().map((d) => d.id) : null;
      pushStore.prune(deviceIds); // aparelho desconectado leva a inscrição junto
      if (deviceIds) battery.prune(deviceIds); // e a última leitura de bateria
      notice.tick(); // descobre como cada pedido saiu (respondido aqui, no PC ou passou do prazo)
      if (notifier) notifier.tick();
    } catch {
      log('erro ao avisar pedidos do Claude');
    }
  }, tickMs);
  tick.unref?.();
  void refreshTailscale();
  return { server, stop, port, refreshTailscale, notifier, pushStore, battery };
}

function main() {
  const parentIndex = process.argv.indexOf('--parent');
  const parent = parentIndex > 0 ? Number(process.argv[parentIndex + 1]) || 0 : 0;
  // --port só existe para teste: a ponte de verdade usa sempre a 47630 (e sempre 127.0.0.1)
  const portIndex = process.argv.indexOf('--port');
  const port = portIndex > 0 ? Number(process.argv[portIndex + 1]) || PORT : PORT;
  const paths = phonePaths();
  startBridge({ paths, port, parent }).catch((erro) => {
    process.exit(erro && erro.code === 'EADDRINUSE' ? 3 : 1);
  });
}

if (require.main === module) main();

module.exports = { createServer, startBridge, processRequests, hostAllowed, buildState, parentAlive, BODY_MAX, HEARTBEAT_STALE_MS };
