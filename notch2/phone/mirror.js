// Espelho do notch no celular (ida, host -> celular). O host grava lotes em <dados>\celular\espelho\<seq>.json só quando o ajuste
// "Notch inteiro no celular" está ligado (marcador espelho.ligado) e há um aparelho olhando (marcador espelho.ativo, que esta ponte renova).
// A ponte lê o lote, apaga o arquivo, SANEIA por tipo (lista fechada), guarda o último de cada tipo e entrega por long-poll em GET /api/mirror.
// Nada do que não está na lista passa; texto é cortado; imagem só data:image/png|jpeg ≤ 400 KB. Log só com o tipo, nunca o conteúdo.
//   <dados>\celular\espelho.ligado   host: ajuste ligado (arquivo vazio)
//   <dados>\celular\espelho.ativo    ponte: { v, epoch, updatedAt, devices, watches } a cada 10 s enquanto alguém consulta; 30 s sem consulta = apagado
//   <dados>\celular\espelho\<seq 12 dígitos>.json  host: { v: 1, epoch, seq, reset, msgs: [ ... ] }
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/** Tipos que o NI1 espelha (H -> U). Tipo fora desta lista é descartado */
const MIRROR_TYPES = ['capabilities', 'notchConfig', 'claude', 'media', 'image', 'usage', 'agents', 'game'];
const LEASE_RENEW_MS = 10 * 1000;
const LEASE_DEAD_MS = 30 * 1000;
const POLL_HOLD_MS = 25 * 1000;
const POLL_MAX = 10;
const RING_MAX = 200;
const IMAGE_MAX_COUNT = 32;
const IMAGE_MAX_TOTAL = 4 * 1024 * 1024;
const IMAGE_MAX = 400 * 1024;
const BATCH_MAX = 1024 * 1024;
const NO_ANSWER_MS = 10 * 1000;
/** Chaves de ajuste que o celular vê (o resto - phone, api, winKey, hideTaskbar, dock, keyOsd, desktopClick - nunca sai do PC) */
const SETTINGS_KEEP = ['size', 'layout', 'variant', 'thin', 'openPanel', 'closed', 'sound', 'focusMinutes', 'meetingAlerts', 'autoQueue', 'usageAlerts', 'usageAccounts', 'neko', 'style', 'modules'];
const KEY_RE = /^[\w.:|-]{1,200}$/;
const IMAGE_RE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/;

/**
 * Copia um valor JSON limitando profundidade, listas e textos; tira chaves proibidas e caracteres de controle.
 * @param {unknown} value @param {{ str?: number, list?: number, drop?: Set<string>, depth?: number }} opts
 */
function clean(value, opts = {}, level = 0) {
  const { str = 300, list = 50, drop = new Set(), depth = 6 } = opts;
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').slice(0, str);
  if (level >= depth) return null;
  if (Array.isArray(value)) return value.slice(0, list).map((v) => clean(v, opts, level + 1));
  if (typeof value === 'object') {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const key of Object.keys(value).slice(0, 80)) {
      if (drop.has(key) || !/^[\w$-]{1,40}$/.test(key) || key === '__proto__') continue;
      out[key] = clean(/** @type {any} */ (value)[key], opts, level + 1);
    }
    return out;
  }
  return null;
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Mensagem do host -> a que o celular recebe; null = não passa.
 * @param {any} msg
 */
function sanitize(msg) {
  if (!isObject(msg) || typeof msg.type !== 'string' || !MIRROR_TYPES.includes(msg.type)) return null;
  switch (msg.type) {
    case 'capabilities':
      return { type: 'capabilities', platform: clean(msg.platform, { str: 20 }), shell: clean(msg.shell, { str: 30 }), hostVersion: clean(msg.hostVersion, { str: 30 }), caps: clean(isObject(msg.caps) ? msg.caps : {}, { str: 10 }) };
    case 'notchConfig': {
      const out = { type: 'notchConfig' };
      for (const key of SETTINGS_KEEP) if (key in msg) out[key] = clean(msg[key], { str: 200, list: 30 });
      return out;
    }
    case 'claude': {
      const sessions = (Array.isArray(msg.sessions) ? msg.sessions : []).filter(isObject).slice(0, 20).map((s) => clean(s, { str: 400, list: 8, drop: new Set(['cwd', 'entrada']) }));
      const requests = (Array.isArray(msg.requests) ? msg.requests : [])
        .filter((r) => isObject(r) && typeof r.id === 'string' && !r.id.startsWith('desk-'))
        .slice(0, 10)
        .map((r) => clean(r, { str: 400, list: 12, drop: new Set(['cwd', 'entrada']) }));
      return { type: 'claude', sessions, requests, limit: isObject(msg.limit) ? clean(msg.limit, { str: 120 }) : null };
    }
    case 'media':
      return { type: 'media', sessions: (Array.isArray(msg.sessions) ? msg.sessions : []).filter(isObject).slice(0, 10).map((s) => clean(s, { str: 200 })) };
    case 'image': {
      if (typeof msg.key !== 'string' || !KEY_RE.test(msg.key) || msg.key.startsWith('app:')) return null;
      if (typeof msg.data !== 'string' || msg.data.length > IMAGE_MAX || !IMAGE_RE.test(msg.data)) return null;
      return { type: 'image', key: msg.key, data: msg.data };
    }
    case 'usage':
      return { type: 'usage', sources: (Array.isArray(msg.sources) ? msg.sources : []).filter(isObject).slice(0, 6).map((s) => clean(s, { str: 120, list: 10 })) };
    case 'agents':
      return { type: 'agents', sessions: (Array.isArray(msg.sessions) ? msg.sessions : []).filter(isObject).slice(0, 20).map((s) => clean(s, { str: 400, list: 20 })) };
    case 'game':
      return { type: 'game', on: msg.on === true };
    default:
      return null;
  }
}

const ORDER = { capabilities: 0, notchConfig: 1, image: 2 };

/**
 * @param {{ paths: { dir: string, mirrorOn: string, mirrorLease: string, mirror: string, heartbeat: string }, now?: () => number, log?: (msg: string) => void, alive?: () => boolean, holdMs?: number }} opts
 */
function createMirror({ paths, now = Date.now, log = () => {}, alive = () => true, holdMs = POLL_HOLD_MS }) {
  /** @type {string | null} */
  let epoch = null;
  let seq = 0;
  let lastLeaseWrite = 0;
  let lastBatchAt = 0;
  let epochStartedAt = 0;
  /** @type {{ seq: number, msg: any }[]} */
  let ring = [];
  /** @type {Map<string, any>} último por tipo (imagem: por chave) */
  const last = new Map();
  /** @type {Map<string, number>} aparelho -> última consulta */
  const viewers = new Map();
  /** @type {Set<() => void>} */
  const waiters = new Set();
  /** @type {Map<string, number>} aparelho -> consultas abertas */
  const open = new Map();

  const enabled = () => fs.existsSync(paths.mirrorOn);
  const wake = () => {
    for (const w of [...waiters]) w();
  };

  function prune() {
    const t = now();
    for (const [id, at] of viewers) if (t - at > LEASE_DEAD_MS) viewers.delete(id);
  }
  const watching = () => {
    prune();
    return viewers.size > 0;
  };

  function newEpoch() {
    epoch = crypto.randomBytes(8).toString('hex');
    seq = 0;
    ring = [];
    last.clear();
    epochStartedAt = now();
    lastBatchAt = 0;
  }

  function writeLease(force) {
    const t = now();
    if (!force && t - lastLeaseWrite < LEASE_RENEW_MS) return;
    lastLeaseWrite = t;
    try {
      fs.mkdirSync(paths.dir, { recursive: true });
      const tmp = `${paths.mirrorLease}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ v: 1, epoch, updatedAt: new Date(t).toISOString(), devices: viewers.size, watches: [] }));
      fs.renameSync(tmp, paths.mirrorLease);
    } catch {
      log('espelho: não consegui gravar o marcador');
    }
  }

  function rememberImage(msg) {
    // imagens: LRU de 32 itens / 4 MB (a mais velha sai)
    last.delete(`image:${msg.key}`);
    last.set(`image:${msg.key}`, msg);
    const images = () => [...last.entries()].filter(([k]) => k.startsWith('image:'));
    let list = images();
    let total = list.reduce((n, [, m]) => n + m.data.length, 0);
    while (list.length > IMAGE_MAX_COUNT || total > IMAGE_MAX_TOTAL) {
      const [key, m] = list[0];
      last.delete(key);
      total -= m.data.length;
      list = images();
    }
  }

  /** Lê e apaga os lotes do host; devolve quantas mensagens entraram */
  function ingest() {
    let names = [];
    try {
      names = fs.readdirSync(paths.mirror).filter((n) => /^\d{12}\.json$/.test(n)).sort();
    } catch {
      return 0;
    }
    let count = 0;
    for (const name of names) {
      const file = path.join(paths.mirror, name);
      try {
        const stat = fs.statSync(file);
        if (!stat.isFile() || stat.size > BATCH_MAX) {
          fs.rmSync(file, { force: true });
          continue;
        }
        const batch = JSON.parse(fs.readFileSync(file, 'utf8'));
        fs.rmSync(file, { force: true });
        if (!isObject(batch) || batch.epoch !== epoch || !Array.isArray(batch.msgs)) continue;
        lastBatchAt = now();
        for (const raw of batch.msgs.slice(0, 200)) {
          const msg = sanitize(raw);
          if (!msg) {
            if (isObject(raw) && typeof raw.type === 'string') log(`espelho: tipo descartado (${String(raw.type).slice(0, 30)})`);
            continue;
          }
          if (msg.type === 'image') rememberImage(msg);
          else last.set(msg.type, msg);
          seq += 1;
          ring.push({ seq, msg });
          count += 1;
        }
        if (ring.length > RING_MAX) ring = ring.slice(-RING_MAX);
      } catch {
        // lote pela metade: o host regrava na próxima mudança
        try {
          if (Date.now() - fs.statSync(file).mtimeMs > 10 * 1000) fs.rmSync(file, { force: true });
        } catch {
          // já era
        }
      }
    }
    if (count > 0) wake();
    return count;
  }

  /** Estado completo (para quem chega agora ou perdeu a época): capabilities, notchConfig, imagens, o resto por ordem de chegada */
  function snapshot() {
    return [...last.values()]
      .map((msg, i) => ({ msg, i }))
      .sort((a, b) => (ORDER[a.msg.type] ?? 3) - (ORDER[b.msg.type] ?? 3) || a.i - b.i)
      .map((x) => x.msg);
  }

  function problem() {
    if (!enabled()) return 'desligado';
    if (!alive()) return 'fechado';
    if (epoch && lastBatchAt === 0 && now() - epochStartedAt > NO_ANSWER_MS) return 'sem-resposta';
    return null;
  }

  function reply(since, sameEpoch) {
    const p = problem();
    if (!sameEpoch || since > seq || since < (ring.length ? ring[0].seq - 1 : seq)) {
      return { epoch, seq, reset: true, problem: p, msgs: snapshot() };
    }
    return { epoch, seq, reset: false, problem: p, msgs: ring.filter((e) => e.seq > since).map((e) => e.msg) };
  }

  return {
    /** Chamada a cada tick da ponte (1 s) */
    tick() {
      if (!enabled()) {
        if (epoch) {
          epoch = null;
          last.clear();
          ring = [];
          seq = 0;
          viewers.clear();
          try {
            fs.rmSync(paths.mirrorLease, { force: true });
          } catch {
            // já era
          }
          wake();
        }
        return;
      }
      if (!epoch) newEpoch();
      ingest();
      if (watching()) writeLease(false);
      else if (fs.existsSync(paths.mirrorLease)) {
        try {
          fs.rmSync(paths.mirrorLease, { force: true });
        } catch {
          // já era
        }
        // ninguém olhando: o próximo que chegar começa uma época nova (o host manda o lote reset)
        epoch = null;
      }
    },
    /**
     * GET /api/mirror?epoch=&since=. Segura até holdMs esperando algo novo. Sempre responde 200 { epoch, seq, reset, problem, msgs }.
     * Devolve null quando o aparelho já tem consultas demais (o chamador responde 429).
     * @param {string} deviceId @param {{ epoch?: string, since?: number }} query @param {{ aborted?: boolean, onAbort?: (fn: () => void) => void }} [conn]
     */
    async poll(deviceId, query, conn = {}) {
      if ((open.get(deviceId) || 0) >= 1) return null;
      let total = 0;
      for (const n of open.values()) total += n;
      if (total >= POLL_MAX) return null;
      open.set(deviceId, 1);
      try {
        viewers.set(deviceId, now());
        if (enabled() && !epoch) {
          newEpoch();
          writeLease(true);
        } else if (enabled()) {
          writeLease(!fs.existsSync(paths.mirrorLease));
        }
        const since = Number.isInteger(query.since) && query.since >= 0 ? query.since : 0;
        const sameEpoch = Boolean(epoch) && query.epoch === epoch;
        const first = reply(since, sameEpoch);
        if (first.reset || first.msgs.length > 0 || first.problem) return first;
        // nada novo: segura
        await new Promise((resolve) => {
          const done = () => {
            clearTimeout(timer);
            waiters.delete(done);
            resolve(undefined);
          };
          const timer = setTimeout(done, holdMs);
          waiters.add(done);
          conn.onAbort?.(done);
        });
        viewers.set(deviceId, now());
        return reply(since, Boolean(epoch) && query.epoch === epoch);
      } finally {
        open.delete(deviceId);
      }
    },
    viewers: () => {
      prune();
      return viewers.size;
    },
    /** Esvazia tudo (ponte encerrando) */
    shutdown() {
      try {
        fs.rmSync(paths.mirrorLease, { force: true });
      } catch {
        // já era
      }
      wake();
    },
    sanitize,
    snapshot,
    enabled,
  };
}

module.exports = { createMirror, sanitize, clean, MIRROR_TYPES, SETTINGS_KEEP, LEASE_DEAD_MS, LEASE_RENEW_MS, POLL_HOLD_MS };
