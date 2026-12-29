// Web Push da ponte, só com node:crypto e https (sem biblioteca):
//   - VAPID (RFC 8292): chave ES256 criada na primeira vez, guardada em celular\vapid.json (só a ponte lê); a pública vai ao celular
//   - criptografia do payload aes128gcm (RFC 8291) com a chave e o segredo de autenticação da inscrição do aparelho
//   - inscrições (celular\push.json): uma por aparelho, só em servidor de push conhecido (FCM, Apple, Mozilla, Windows). Guarda também o nível do
//     service worker do aparelho (v), a hora da última entrega (lastOkAt) e, quando o servidor de push encerra a inscrição (404/410), a marca "perdida"
// Regra: o payload nunca leva ferramenta, alvo, título nem conversa. Log nunca leva endpoint, chave nem token: só código de status.
const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const { writeJsonAtomic } = require('./auth');
const { createUnreadableWatch } = require('./ilegivel');

/** Contato do VAPID: genérico de propósito (nunca e-mail nem nome de ninguém) */
const VAPID_SUBJECT = 'mailto:notch@example.com';
const JWT_TTL_S = 12 * 3600; // o limite do RFC 8292 é 24 h
const RECORD_SIZE = 4096;
const PLAIN_MAX = 2000;
const ENDPOINT_MAX = 1024;
const MAX_SUBS = 5;
/** Nível do service worker do aparelho (PUSH_LEVEL do sw.js): inteiro de 1 a 99; sem valor = 1 */
const LEVEL_MAX = 99;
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

/** Nível válido (inteiro de 1 a 99); qualquer outra coisa = 1 */
const cleanLevel = (v) => (Number.isInteger(v) && v >= 1 && v <= LEVEL_MAX ? v : 1);
/** ISO válido ou null */
const cleanIso = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(Date.parse(v)).toISOString() : null);

/**
 * Inscrições de push (celular\push.json): uma por aparelho, até 5. Gravação atômica.
 * Lista não confiável: arquivo preso (EBUSY...) ou JSON quebrado NÃO vira "lista vazia". A ponte guarda a última lista boa, tenta ler de novo
 * a cada mudança e a cada `ready()` (o tick) e nunca grava nem poda por cima enquanto não leu bem. Sem o arquivo (ENOENT) = vazio de verdade.
 * @typedef {{ deviceId: string, endpoint: string, p256dh: string, auth: string, createdAt: string, v: number, lastOkAt: string | null }} Sub
 * @typedef {{ deviceId: string, lostAt: string, v: number, lastOkAt: string | null }} Lost inscrição que o servidor de push encerrou (404/410), até nova inscrição ou o aparelho sair
 * @param {{ file: string, now?: () => number }} opcoes
 */
function createPushStore({ file, now = Date.now, log = () => {}, unreadableWaitMs }) {
  /** @type {Sub[]} */
  let subs = [];
  /** @type {Lost[]} */
  let lost = [];
  let trusted = false;
  const watch = createUnreadableWatch({ file, label: 'lista de inscrições', now, log, waitMs: unreadableWaitMs });
  /** Conteúdo do último arquivo que abriu sem erro mas era inválido (null = leu bem, ou nem abriu: arquivo preso só espera) */
  let invalidText = null;

  /** @returns {{ subs: Sub[], lost: Lost[] } | null} null = arquivo ilegível agora (não confiável) */
  function read() {
    invalidText = null;
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (erro) {
      return erro && erro.code === 'ENOENT' ? { subs: [], lost: [] } : null;
    }
    let raw;
    try {
      raw = JSON.parse(text);
    } catch {
      invalidText = text;
      return null;
    }
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.subs)) {
      invalidText = text;
      return null;
    }
    /** @type {Sub[]} */
    const ok = [];
    for (const s of raw.subs) {
      const checked = s && ID_RE.test(String(s.deviceId)) ? parseSubscription({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }) : null;
      if (checked && !ok.some((o) => o.deviceId === s.deviceId)) ok.push({ deviceId: s.deviceId, ...checked, createdAt: String(s.createdAt || ''), v: cleanLevel(s.v), lastOkAt: cleanIso(s.lastOkAt) });
    }
    /** @type {Lost[]} */
    const gone = [];
    for (const l of Array.isArray(raw.lost) ? raw.lost : []) {
      if (l && ID_RE.test(String(l.deviceId)) && !gone.some((g) => g.deviceId === l.deviceId)) gone.push({ deviceId: l.deviceId, lostAt: cleanIso(l.lostAt) || '', v: cleanLevel(l.v), lastOkAt: cleanIso(l.lastOkAt) });
    }
    return { subs: ok.slice(0, MAX_SUBS), lost: gone.slice(0, MAX_SUBS) };
  }
  /** Relê enquanto a lista não é confiável; quem já leu bem não relê (a memória é a verdade). true = pode usar e gravar */
  function ready() {
    if (trusted) return true;
    const loaded = read();
    if (loaded) {
      watch.ok();
      subs = loaded.subs;
      lost = loaded.lost;
      trusted = true;
    } else if (invalidText !== null && watch.invalid(invalidText)) {
      // o mesmo conteúdo inválido por 60 s: a cópia ficou em push.json.ilegivel e a lista recomeça vazia (o app recria a inscrição ao abrir)
      subs = [];
      lost = [];
      try {
        save();
        trusted = true;
      } catch {
        // não deu para gravar agora: tenta de novo no próximo tick
      }
    }
    return trusted;
  }
  const save = () => writeJsonAtomic(file, { v: 1, subs, lost });
  ready();
  return {
    ready,
    /** Registra (ou troca) a inscrição do aparelho; o mesmo endereço em outro aparelho sai (um navegador só tem uma inscrição). false = id inválido ou lista ilegível agora */
    set(deviceId, sub, level = 1) {
      if (!ID_RE.test(String(deviceId)) || !ready()) return false;
      const before = subs.find((s) => s.deviceId === deviceId && s.endpoint === sub.endpoint);
      subs = subs.filter((s) => s.deviceId !== deviceId && s.endpoint !== sub.endpoint);
      subs.push({ deviceId, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth, createdAt: new Date(now()).toISOString(), v: cleanLevel(level), lastOkAt: before ? before.lastOkAt : null });
      subs = subs.slice(-MAX_SUBS);
      lost = lost.filter((l) => l.deviceId !== deviceId); // inscrição nova limpa o "perdida"
      save();
      return true;
    },
    /** "Desligar": sai a inscrição e também o "perdida" (não é perda, foi escolha) */
    remove(deviceId) {
      if (!ready()) return false;
      const before = subs.length;
      const lostBefore = lost.length;
      subs = subs.filter((s) => s.deviceId !== deviceId);
      lost = lost.filter((l) => l.deviceId !== deviceId);
      if (subs.length !== before || lost.length !== lostBefore) save();
      return subs.length !== before;
    },
    removeEndpoint(endpoint) {
      if (!ready()) return false;
      const before = subs.length;
      subs = subs.filter((s) => s.endpoint !== endpoint);
      if (subs.length !== before) save();
      return subs.length !== before;
    },
    /** O servidor de push disse 404/410: apaga a inscrição e guarda só { deviceId, lostAt } até nova inscrição ou o aparelho sair */
    markLost(endpoint) {
      if (!ready()) return false;
      const sub = subs.find((s) => s.endpoint === endpoint);
      if (!sub) return false;
      subs = subs.filter((s) => s !== sub);
      lost = lost.filter((l) => l.deviceId !== sub.deviceId);
      lost.push({ deviceId: sub.deviceId, lostAt: new Date(now()).toISOString(), v: sub.v, lastOkAt: sub.lastOkAt });
      save();
      return true;
    },
    /** O servidor de push aceitou um envio: guarda a hora (o app mostra "última entrega há N min") */
    touchOk(endpoint) {
      if (!ready()) return false;
      const sub = subs.find((s) => s.endpoint === endpoint);
      if (!sub) return false;
      sub.lastOkAt = new Date(now()).toISOString();
      save();
      return true;
    },
    /**
     * Aparelho desconectado leva a inscrição junto. \`validDeviceIds\` null (a lista de aparelhos não é confiável) ou lista de inscrições
     * ilegível agora = não poda nada. Devolve quantas inscrições saíram.
     */
    prune(validDeviceIds) {
      if (!Array.isArray(validDeviceIds) || !ready()) return 0;
      const before = subs.length;
      const lostBefore = lost.length;
      subs = subs.filter((s) => validDeviceIds.includes(s.deviceId));
      lost = lost.filter((l) => validDeviceIds.includes(l.deviceId));
      if (subs.length !== before || lost.length !== lostBefore) save();
      return before - subs.length;
    },
    /** Estado do aparelho para GET /api/push/status; null = lista ilegível agora */
    status(deviceId) {
      if (!ready()) return null;
      const sub = subs.find((s) => s.deviceId === deviceId);
      if (sub) return { state: 'on', level: sub.v, lastOkAt: sub.lastOkAt };
      const gone = lost.find((l) => l.deviceId === deviceId);
      if (gone) return { state: 'lost', level: gone.v, lastOkAt: gone.lastOkAt };
      return { state: 'off', level: 1, lastOkAt: null };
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
    if (status >= 200 && status < 300) {
      try {
        store.touchOk(sub.endpoint);
      } catch {
        // sem gravar a hora da entrega: o aviso saiu do mesmo jeito
      }
      return { ok: true, status, gone: false, retry: false };
    }
    if (status === 404 || status === 410) {
      store.markLost(sub.endpoint);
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
     * @param {{ ttl?: number, urgency?: 'very-low' | 'low' | 'normal' | 'high', retry?: boolean }} [opcoes] `retry: false` = uma tentativa só (aviso de teste)
     */
    async send(sub, payload, opcoes = {}) {
      const plain = Buffer.from(JSON.stringify(payload), 'utf8');
      const opts = { ttl: opcoes.ttl ?? 180, urgency: opcoes.urgency ?? 'high' };
      let result = await attempt(sub, plain, opts);
      for (const wait of opcoes.retry === false ? [] : retryDelaysMs) {
        if (!result.retry) break;
        await sleep(wait);
        if (!store.list().some((s) => s.endpoint === sub.endpoint)) break; // aparelho saiu enquanto esperava
        result = await attempt(sub, plain, opts);
      }
      return result;
    },
    /**
     * Manda a todas as inscrições; devolve quantas aceitaram. `onDelivered(deviceId)` (opcional) avisa de cada aparelho cujo servidor de push aceitou o envio
     * (é como a ponte sabe a quem o aviso do pedido chegou, para o "respondido" depois).
     * @param {object} payload
     * @param {{ ttl?: number, urgency?: 'very-low' | 'low' | 'normal' | 'high', retry?: boolean, onDelivered?: (deviceId: string) => void }} [opcoes]
     */
    async broadcast(payload, opcoes) {
      const { onDelivered, ...sendOptions } = opcoes || {};
      const results = await Promise.all(
        store.list().map(async (s) => {
          const result = await this.send(s, payload, sendOptions);
          if (result.ok && onDelivered) {
            try {
              onDelivered(s.deviceId);
            } catch {
              // quem pediu o aviso de entrega não pode derrubar o envio
            }
          }
          return result;
        }),
      );
      return results.filter((r) => r.ok).length;
    },
  };
}

module.exports = { VAPID_SUBJECT, PUSH_HOSTS, MAX_SUBS, LEVEL_MAX, loadOrCreateVapid, publicKeyOf, vapidJwt, encryptPayload, parseEndpoint, parseSubscription, createPushStore, createPusher, httpsPost, fromB64u, b64u };
