// Apoio dos testes da parte 2 (pedidos do Claude e push): ponte de verdade numa porta aleatória de 127.0.0.1, pasta de dados
// temporária, Tailscale falso, servidor de push falso local e o lado do aparelho (chave + decifrar), escrito sem usar push.js.
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { startBridge } = require('../server');
const { phonePaths } = require('../paths');
const { sha256, newCode } = require('../auth');

const OWNER = 'dono@example.com';
const fx = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b64u = (buf) => Buffer.from(buf).toString('base64url');

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = /** @type {any} */ (s.address());
      s.close(() => resolve(port));
    });
  });
}

/** Pedido HTTP à ponte; headers padrão = dono do Tailscale */
function request(port, { method = 'GET', url = '/', headers = {}, body, host }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: { Host: host || `127.0.0.1:${port}`, ...headers }, setHost: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        const text = buffer.toString('utf8');
        let json = null;
        try {
          json = JSON.parse(text);
        } catch {
          // estático
        }
        resolve({ status: res.statusCode, headers: res.headers, text, json, buffer });
      });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

/** Sobe a ponte. extra: { pushTransport, pushAfterMs, pushRetryDelaysMs, mirrorFirstWaitMs (padrão 0 aqui: a 1ª resposta do espelho não espera o 1º lote), dnsName, statusJson } (dnsName troca o nome da máquina do Tailscale falso; statusJson é o texto inteiro do `status --json`) */
async function boot({ dnsName, statusJson, ...extra } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-p2-'));
  const dist = path.join(base, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>pwa</title>');
  const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist });
  fs.mkdirSync(paths.claude, { recursive: true });
  fs.writeFileSync(paths.heartbeat, '');
  const port = await freePort();
  const exec = async (_e, args) => {
    const k = args.join(' ');
    if (k === 'status --json') return { stdout: statusJson ? statusJson : dnsName ? fx('status-ok.json').replace('avell.tail1234.ts.net', dnsName) : fx('status-ok.json') };
    if (k === 'serve status --json') return { stdout: fx('serve-ok.json').replace('47630', String(port)) };
    throw new Error('?');
  };
  const bridge = await startBridge({ paths, port, exec, exe: 'ts-falso', onExit: () => {}, tickMs: 40, tailscaleEveryMs: 60000, pushAfterMs: 250, pushRetryDelaysMs: [20, 20], mirrorFirstWaitMs: 0, ...extra });
  await bridge.refreshTailscale();
  const env = { base, paths, port, bridge };
  return env;
}

const asOwner = (h = {}) => ({ 'Tailscale-User-Login': OWNER, ...h });
const bearer = (t) => ({ Authorization: `Bearer ${t}` });

/** Pareia um aparelho pelo caminho de verdade (pedido do host + POST /api/pair) e devolve o token */
async function pairDevice(env, name = 'Xiaomi') {
  const code = newCode();
  fs.writeFileSync(path.join(env.paths.requests, `p${Math.random().toString(16).slice(2, 8)}.json`), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 1e5 }));
  await sleep(150);
  const res = await request(env.port, { method: 'POST', url: '/api/pair', headers: asOwner(), body: JSON.stringify({ code, name }) });
  if (res.status !== 200) throw new Error(`pareamento falhou: ${res.status}`);
  return { token: res.json.token, deviceId: res.json.deviceId };
}

/** Chamada autenticada (dono + Bearer) com corpo JSON opcional */
const call = (env, token, method, url, body) =>
  request(env.port, { method, url, headers: asOwner(bearer(token)), body: body === undefined ? undefined : JSON.stringify(body) });

/** Grava um pedido de permissão como o hook grava (claude\pedidos\<id>.json) */
function writeRequest(paths, id, extra = {}) {
  fs.mkdirSync(paths.claudeRequests, { recursive: true });
  const data = { id, sessao: 'sess-1', projeto: 'meu-proj', conversa: 'Conversa X', origem: 'terminal-vscode', ferramenta: 'Bash', titulo: 'Rodando comando', alvo: 'rm -rf SEGREDO-ALVO', tipo: 'comando', criado: new Date().toISOString(), ...extra };
  fs.writeFileSync(path.join(paths.claudeRequests, `${id}.json`), JSON.stringify(data));
  return data;
}

/** Pergunta do AskUserQuestion no formato do hook */
const QUESTIONS = [
  { pergunta: 'Qual banco usar?', cabecalho: 'Banco', multipla: false, opcoes: [{ rotulo: 'Oracle', descricao: 'o de sempre' }, { rotulo: 'Postgres', descricao: '' }] },
  { pergunta: 'Quais extras?', cabecalho: 'Extras', multipla: true, opcoes: [{ rotulo: 'Docker', descricao: '' }, { rotulo: 'CI', descricao: '' }, { rotulo: 'Testes', descricao: '' }] },
];

/** Servidor de push falso (HTTP puro em 127.0.0.1): guarda o que chegou e responde o status pedido. `transport` é o que a ponte usa no lugar do https */
async function fakePushServer(status = 201) {
  /** @type {{ url: string, headers: Record<string, any>, body: Buffer, origHost: string }[]} */
  const received = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      received.push({ url: req.url || '', headers: req.headers, body: Buffer.concat(chunks), origHost: String(req.headers['x-orig-host'] || '') });
      const code = typeof status === 'function' ? status(received.length) : status;
      res.writeHead(code);
      res.end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', () => r(undefined)));
  const port = /** @type {any} */ (server.address()).port;
  const transport = (url, headers, body) =>
    new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method: 'POST', path: `${url.pathname}${url.search}`, headers: { ...headers, 'Content-Length': body.length, 'X-Orig-Host': url.host } }, (res) => {
        res.resume();
        res.on('end', () => resolve({ status: res.statusCode || 0 }));
      });
      req.on('error', reject);
      req.end(body);
    });
  return { received, transport, close: () => server.close() };
}

// ---------- o lado do aparelho (independente de push.js: HKDF feito à mão com HMAC) ----------

function hkdf(salt, ikm, info, length) {
  const prk = crypto.createHmac('sha256', salt).update(ikm).digest();
  let block = Buffer.alloc(0);
  let out = Buffer.alloc(0);
  for (let i = 1; out.length < length; i++) {
    block = crypto.createHmac('sha256', prk).update(Buffer.concat([block, info, Buffer.from([i])])).digest();
    out = Buffer.concat([out, block]);
  }
  return out.subarray(0, length);
}

/** Decifra o corpo aes128gcm (RFC 8188/8291) como o navegador faz */
function decryptPush(body, uaEcdh, authSecret) {
  const salt = body.subarray(0, 16);
  const idLen = body[20];
  const asPublic = body.subarray(21, 21 + idLen);
  const sealed = body.subarray(21 + idLen);
  const secret = uaEcdh.computeSecret(asPublic);
  const ikm = hkdf(authSecret, secret, Buffer.concat([Buffer.from('WebPush: info\0'), uaEcdh.getPublicKey(), asPublic]), 32);
  const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const decipher = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(sealed.subarray(sealed.length - 16));
  const plain = Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - 16)), decipher.final()]);
  let end = plain.length;
  while (end > 0 && plain[end - 1] === 0) end--; // preenchimento
  if (plain[end - 1] !== 2) throw new Error('delimitador do último registro ausente');
  return { text: plain.subarray(0, end - 1).toString('utf8'), recordSize: body.readUInt32BE(16), idLen };
}

/** Aparelho de mentira: chave e segredo de autenticação, e o corpo de inscrição que o navegador mandaria */
function fakeDevice(endpointTail = 'ENDPOINT-SENTINELA-123') {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const authSecret = crypto.randomBytes(16);
  const subscription = { endpoint: `https://fcm.googleapis.com/fcm/send/${endpointTail}`, keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(authSecret) } };
  return { ecdh, authSecret, subscription, decrypt: (body) => decryptPush(body, ecdh, authSecret) };
}

/**
 * Host de mentira da API local (parte 4): vigia api\pedidos, lê e APAGA cada pedido (como o api.ps1) e grava a resposta inteira
 * (`.tmp` + renomear) em api\respostas. `handle(pedido)` devolve { ok, erro?, resultado? }; `null` = host mudo (não responde).
 * @param {{ paths: any }} env
 * @param {(req: any) => ({ ok: boolean, erro?: string | null, resultado?: any } | null | Promise<any>)} handle
 */
function fakeApiHost(env, handle) {
  fs.mkdirSync(env.paths.apiRequests, { recursive: true });
  fs.mkdirSync(env.paths.apiAnswers, { recursive: true });
  /** @type {any[]} */
  const requests = [];
  /** @type {string[]} */
  const names = [];
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      for (const name of fs.readdirSync(env.paths.apiRequests).filter((n) => n.endsWith('.json'))) {
        const file = path.join(env.paths.apiRequests, name);
        let req;
        try {
          req = JSON.parse(fs.readFileSync(file, 'utf8'));
        } catch {
          continue;
        }
        fs.rmSync(file, { force: true });
        requests.push(req);
        names.push(name);
        const out = await handle(req);
        if (!out) continue;
        const id = name.slice(0, -5);
        const answer = { formato: 1, id, ok: out.ok, erro: out.erro ?? null, resultado: out.resultado ?? null };
        const tmp = path.join(env.paths.apiAnswers, `${id}.tmp`);
        fs.writeFileSync(tmp, JSON.stringify(answer));
        fs.renameSync(tmp, path.join(env.paths.apiAnswers, `${id}.json`));
      }
    } finally {
      busy = false;
    }
  }, 15);
  return { requests, names, stop: () => clearInterval(timer) };
}

/** Apaga a pasta temporária da ponte */
const cleanup = (env) => {
  env.bridge.stop();
  fs.rmSync(env.base, { recursive: true, force: true });
};

module.exports = { OWNER, fx, sleep, b64u, freePort, request, boot, asOwner, bearer, pairDevice, call, writeRequest, QUESTIONS, fakePushServer, fakeDevice, decryptPush, hkdf, fakeApiHost, cleanup };
