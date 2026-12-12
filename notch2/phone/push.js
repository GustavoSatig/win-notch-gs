// Web Push da ponte, só com node:crypto e https (sem biblioteca):
//   - VAPID (RFC 8292): chave ES256 criada na primeira vez, guardada em celular\vapid.json (só a ponte lê); a pública vai ao celular
//   - criptografia do payload aes128gcm (RFC 8291) com a chave e o segredo de autenticação da inscrição do aparelho
//   - inscrições (celular\push.json): uma por aparelho, só em servidor de push conhecido (FCM, Apple, Mozilla, Windows)
// Regra: o payload nunca leva ferramenta, alvo, título nem conversa. Log nunca leva endpoint, chave nem token: só código de status.
const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const { writeJsonAtomic } = require('./auth');

/** Contato do VAPID: genérico de propósito (nunca e-mail nem nome de ninguém) */
const VAPID_SUBJECT = 'mailto:notch@example.com';
const JWT_TTL_S = 12 * 3600; // o limite do RFC 8292 é 24 h
const RECORD_SIZE = 4096;
const PLAIN_MAX = 2000;
const ENDPOINT_MAX = 1024;
const MAX_SUBS = 5;
const SEND_TIMEOUT_MS = 10 * 1000;
const B64URL_RE = /^[A-Za-z0-9_-]+$/;
const ID_RE = /^[a-f0-9]{16}$/;

/** Servidores de push aceitos (a inscrição vem do celular: sem esta lista a ponte viraria um disparador de POST para qualquer lugar) */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)+push\.apple\.com$/,
  /^([a-z0-9-]+\.)+notify\.windows\.com$/,
];

const b64u = (buf) => Buffer.from(buf).toString('base64url');
/** base64url estrito (sem preenchimento nem caracteres de fora): senão null */
function fromB64u(text) {
  if (typeof text !== 'string' || !text || text.length > 2000 || !B64URL_RE.test(text)) return null;
  return Buffer.from(text, 'base64url');
}

// ---------- VAPID ----------

/**
 * Lê (ou cria) a chave VAPID. O arquivo guarda a chave privada em JWK; a pública é derivada e conferida.
 * @param {string} file
 * @returns {{ privateKey: import('crypto').KeyObject, publicKey: string, created: boolean }} publicKey = ponto X9.62 não comprimido em base64url (o applicationServerKey)
 */
function loadOrCreateVapid(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const jwk = raw && raw.jwk;
    if (jwk && jwk.kty === 'EC' && jwk.crv === 'P-256' && ['x', 'y', 'd'].every((k) => typeof jwk[k] === 'string')) {
      const privateKey = crypto.createPrivateKey({ key: jwk, format: 'jwk' });
      const pub = crypto.createPublicKey(privateKey).export({ format: 'jwk' });
      if (pub.x === jwk.x && pub.y === jwk.y) return { privateKey, publicKey: publicKeyOf(jwk), created: false };
    }
  } catch {
    // sem arquivo, ilegível ou chave que não confere: cria outra
  }
  const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = pair.privateKey.export({ format: 'jwk' });
  writeJsonAtomic(file, { v: 1, jwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d } });
  return { privateKey: pair.privateKey, publicKey: publicKeyOf(jwk), created: true };
}

/** 0x04 || X || Y (65 bytes), em base64url */
function publicKeyOf(jwk) {
  const x = fromB64u(jwk.x);
  const y = fromB64u(jwk.y);
  if (!x || !y || x.length !== 32 || y.length !== 32) throw new Error('chave VAPID inválida');
  return b64u(Buffer.concat([Buffer.from([4]), x, y]));
}

/**
 * JWT ES256 do VAPID (assinatura em IEEE P1363: r||s, 64 bytes, como o JWT pede)
 * @param {{ privateKey: import('crypto').KeyObject }} vapid
 * @param {string} audience origem do servidor de push (https://host)
 * @param {number} nowMs
 */
function vapidJwt(vapid, audience, nowMs, subject = VAPID_SUBJECT) {
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64u(JSON.stringify({ aud: audience, exp: Math.floor(nowMs / 1000) + JWT_TTL_S, sub: subject }));
  const signature = crypto.sign('sha256', Buffer.from(`${head}.${claims}`), { key: vapid.privateKey, dsaEncoding: 'ieee-p1363' });
  return `${head}.${claims}.${b64u(signature)}`;
}

// ---------- criptografia aes128gcm (RFC 8291) ----------

/**
 * Criptografa o payload para um aparelho. Devolve o corpo do POST (cabeçalho do RFC 8188 + um registro).
 * @param {Buffer} plain
 * @param {string} p256dh chave pública do aparelho (65 bytes, base64url)
 * @param {string} authSecret segredo de autenticação do aparelho (16 bytes, base64url)
 * @param {{ ecdh?: import('crypto').ECDH, salt?: Buffer }} [fixed] só o teste do vetor do RFC fixa a chave efêmera e o sal
 */
function encryptPayload(plain, p256dh, authSecret, fixed = {}) {
  const uaPublic = fromB64u(p256dh);
  const auth = fromB64u(authSecret);
  if (!uaPublic || uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error('chave do aparelho inválida');
  if (!auth || auth.length !== 16) throw new Error('segredo do aparelho inválido');
  if (plain.length > PLAIN_MAX) throw new Error('payload grande');
  const ecdh = fixed.ecdh || crypto.createECDH('prime256v1');
  if (!fixed.ecdh) ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey(); // 65 bytes
  const secret = ecdh.computeSecret(uaPublic); // lança se o ponto não está na curva
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'latin1'), uaPublic, asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', secret, auth, keyInfo, 32));
  const salt = fixed.salt || crypto.randomBytes(16);
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'latin1'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'latin1'), 12));
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  // registro único: payload || 0x02 (delimitador do último registro, sem preenchimento)
  const sealed = Buffer.concat([cipher.update(Buffer.concat([plain, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(RECORD_SIZE);
  return Buffer.concat([salt, size, Buffer.from([asPublic.length]), asPublic, sealed]);
}

// ---------- inscrições ----------

/**
 * Endereço do servidor de push aceito: https, porta padrão, sem usuário/senha/fragmento, só os servidores da lista.
 * @returns {URL | null}
 */
function parseEndpoint(raw) {
  if (typeof raw !== 'string' || raw.length < 12 || raw.length > ENDPOINT_MAX || /[\s\u0000-\u001f\u007f]/.test(raw)) return null;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return null;
  if (!PUSH_HOSTS.some((re) => re.test(url.hostname))) return null;
  return url;
}

/**
 * Confere o corpo de POST /api/push/subscribe (formato do PushSubscription.toJSON()).
 * @returns {{ endpoint: string, p256dh: string, auth: string } | null}
 */
function parseSubscription(body) {
  if (!body || typeof body !== 'object') return null;
  const url = parseEndpoint(body.endpoint);
  const keys = body.keys;
  if (!url || !keys || typeof keys !== 'object') return null;
  const p256dh = fromB64u(keys.p256dh);
  const auth = fromB64u(keys.auth);
  if (!p256dh || p256dh.length !== 65 || p256dh[0] !== 4 || !auth || auth.length !== 16) return null;
  try {
    const probe = crypto.createECDH('prime256v1');
    probe.generateKeys();
    probe.computeSecret(p256dh); // ponto fora da curva lança
  } catch {
    return null;
  }
  return { endpoint: url.href, p256dh: b64u(p256dh), auth: b64u(auth) };
}

/**
 * Inscrições de push (celular\push.json): uma por aparelho, até 5. Gravação atômica.
 * @typedef {{ deviceId: string, endpoint: string, p256dh: string, auth: string, createdAt: string }} Sub
 * @param {{ file: string, now?: () => number }} opcoes
 */
function createPushStore({ file, now = Date.now }) {
  /** @type {Sub[]} */
  let subs = load();
  function load() {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      const list = Array.isArray(raw && raw.subs) ? raw.subs : [];
      /** @type {Sub[]} */
      const ok = [];
      for (const s of list) {
        const checked = s && ID_RE.test(String(s.deviceId)) ? parseSubscription({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }) : null;
        if (checked && !ok.some((o) => o.deviceId === s.deviceId)) ok.push({ deviceId: s.deviceId, ...checked, createdAt: String(s.createdAt || '') });
      }
      return ok.slice(0, MAX_SUBS);
    } catch {
      return [];
    }
  }
  const save = () => writeJsonAtomic(file, { v: 1, subs });
  return {
    /** Registra (ou troca) a inscrição do aparelho; o mesmo endereço em outro aparelho sai (um navegador só tem uma inscrição) */
    set(deviceId, sub) {
      if (!ID_RE.test(String(deviceId))) return false;
      subs = subs.filter((s) => s.deviceId !== deviceId && s.endpoint !== sub.endpoint);
      subs.push({ deviceId, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth, createdAt: new Date(now()).toISOString() });
      subs = subs.slice(-MAX_SUBS);
      save();
      return true;
    },
    remove(deviceId) {
      const before = subs.length;
      subs = subs.filter((s) => s.deviceId !== deviceId);
      if (subs.length !== before) save();
      return subs.length !== before;
    },
    removeEndpoint(endpoint) {
      const before = subs.length;
      subs = subs.filter((s) => s.endpoint !== endpoint);
      if (subs.length !== before) save();
      return subs.length !== before;
    },
    /** Aparelho desconectado leva a inscrição junto */
    prune(validDeviceIds) {
      const before = subs.length;
      subs = subs.filter((s) => validDeviceIds.includes(s.deviceId));
      if (subs.length !== before) save();
      return before - subs.length;
    },
    has: (deviceId) => subs.some((s) => s.deviceId === deviceId),
    list: () => subs.map((s) => ({ ...s })),
  };
}

// ---------- envio ----------

/** @typedef {(url: URL, headers: Record<string, string>, body: Buffer) => Promise<{ status: number }>} Transport */

/**
 * POST pelo https do Node (sem seguir redirecionamento, com limite de tempo). Os testes trocam isto por um transporte que fala com um servidor local.
 * @param {URL} url
 * @param {Record<string, string>} headers
 * @param {Buffer} body
 * @returns {Promise<{ status: number }>}
 */
function httpsPost(url, headers, body) {
  return new Promise((resolve, reject) => {
    const req = https.request({ protocol: 'https:', hostname: url.hostname, path: `${url.pathname}${url.search}`, method: 'POST', headers: { ...headers, 'Content-Length': body.length }, timeout: SEND_TIMEOUT_MS }, (res) => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode || 0 }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('tempo'), { code: 'ETIMEDOUT' })));
    req.on('error', reject);
    req.end(body);
  });
}

/**
 * Envia notificações. `send` devolve { ok, status, gone }: gone = o servidor de push disse que a inscrição acabou (404/410) e ela já foi apagada.
 * @param {{ vapid: ReturnType<typeof loadOrCreateVapid>, store: ReturnType<typeof createPushStore>, transport?: typeof httpsPost, log?: (msg: string) => void, now?: () => number, retryDelaysMs?: number[], sleep?: (ms: number) => Promise<void> }} opcoes
 */
function createPusher({ vapid, store, transport = httpsPost, log = () => {}, now = Date.now, retryDelaysMs = [5000, 20000], sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  /** Uma tentativa */
  async function attempt(sub, plain, { ttl, urgency }) {
    const url = parseEndpoint(sub.endpoint);
    if (!url) return { ok: false, status: 0, gone: false, retry: false };
    let status = 0;
    try {
      const body = encryptPayload(plain, sub.p256dh, sub.auth);
      const jwt = vapidJwt(vapid, `${url.protocol}//${url.host}`, now());
      const headers = {
        Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(ttl),
        Urgency: urgency,
      };
      ({ status } = await transport(url, headers, body));
    } catch (erro) {
      log(`push: falha de rede (${erro && erro.code ? erro.code : 'erro'})`);
      return { ok: false, status: 0, gone: false, retry: true };
    }
    if (status >= 200 && status < 300) return { ok: true, status, gone: false, retry: false };
    if (status === 404 || status === 410) {
      store.removeEndpoint(sub.endpoint);
      log(`push: inscrição encerrada pelo servidor (${status}), apagada`);
      return { ok: false, status, gone: true, retry: false };
    }
    log(`push: recusado (${status})`);
    return { ok: false, status, gone: false, retry: status === 429 || status >= 500 };
  }

  return {
    /**
     * Manda o payload (objeto JSON pequeno) a uma inscrição; tenta de novo se a rede ou o servidor falharem.
     * @param {Sub} sub
     * @param {object} payload
     * @param {{ ttl?: number, urgency?: 'very-low' | 'low' | 'normal' | 'high' }} [opcoes]
     */
    async send(sub, payload, opcoes = {}) {
      const plain = Buffer.from(JSON.stringify(payload), 'utf8');
      const opts = { ttl: opcoes.ttl ?? 180, urgency: opcoes.urgency ?? 'high' };
      let result = await attempt(sub, plain, opts);
      for (const wait of retryDelaysMs) {
        if (!result.retry) break;
        await sleep(wait);
        if (!store.list().some((s) => s.endpoint === sub.endpoint)) break; // aparelho saiu enquanto esperava
        result = await attempt(sub, plain, opts);
      }
      return result;
    },
    /** Manda a todas as inscrições; devolve quantas aceitaram */
    async broadcast(payload, opcoes) {
      const results = await Promise.all(store.list().map((s) => this.send(s, payload, opcoes)));
      return results.filter((r) => r.ok).length;
    },
  };
}

module.exports = { VAPID_SUBJECT, PUSH_HOSTS, MAX_SUBS, loadOrCreateVapid, publicKeyOf, vapidJwt, encryptPayload, parseEndpoint, parseSubscription, createPushStore, createPusher, httpsPost, fromB64u, b64u };
