// Aviso → destino: o que o toque num aviso do celular precisa saber (GET /api/notice?r=<pedido> ou ?s=<sessão>).
// Pedido: aberto (com o cartão pronto, título e linha) ou já saiu, e como saiu (`how`: phone = respondido por esta ponte · expired = sumiu depois do
// prazo de espera do hook (o hook desistiu, ninguém respondeu) · other = sumiu antes do prazo: respondido no PC). A memória é só RAM, dura 30 min e guarda no máximo 50 itens;
// ponte reiniciada sem memória = `other`. Sessão: o push leva `s` (16 hex, início do SHA-256 de id + fim da sessão), nunca o texto; aqui `s` volta à sessão
// pela memória ou, sem ela, recalculando sobre as sessões atuais, e o resumo sai do arquivo da sessão (titulo, resumo, projeto, fim, erro), sem ler transcript.
// Nada daqui vai a log (nem id, nem título, nem texto); o texto só sai na resposta, depois do Host, do dono e do Bearer.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { noticeText } = require('./notice-text');

const ID_RE = /^[\w-]{1,64}$/;
const SESSION_KEY_RE = /^[0-9a-f]{16}$/;
const MEMORY_TTL_MS = 30 * 60 * 1000;
const MEMORY_MAX = 50;
const SESSION_FILE_MAX = 256 * 1024;
const PROJECT_MAX = 60;
const TITLE_MAX = 100;
const SUMMARY_MAX = 220;
/** Sem o prazo de espera de um pedido (a ponte de verdade passa o do hook), vale este */
const DEFAULT_LIMIT_MS = 5 * 60 * 1000;

/** @param {unknown} value @param {number} max */
const clean = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');

/** Chave de uma sessão que acabou: 16 hex do SHA-256 de "<id da sessão>\n<fim em ms>". Muda a cada fim novo; não revela o id */
function sessionKey(id, fimMs) {
  return crypto.createHash('sha256').update(`${id}\n${fimMs}`).digest('hex').slice(0, 16);
}

/**
 * @param {{ paths: { claude: string }, now?: () => number, listPending: () => any[], limitMs?: (view: { kind?: string }, seenAgeMs: number) => number }} opcoes
 * `listPending` = os pedidos pendentes como o celular os vê (claude.js listRequests); `limitMs(view, seenAgeMs)` = por quanto tempo o hook espera aquele pedido
 * (`seenAgeMs` = a maior idade em que a ponte o viu aberto: visto aberto depois dos 5 min, o hook o segurou até 9 min; ver hookWaitMs em claude.js)
 */
function createNotice({ paths, now = Date.now, listPending, limitMs = () => DEFAULT_LIMIT_MS }) {
  /** @type {Map<string, { how: 'phone' | 'expired' | 'other', at: number, by: string | null }>} `by` = aparelho que respondeu (só quando how = phone) */
  const gone = new Map();
  /** @type {Map<string, number>} aparelho -> quando ele consultou a ponte pela última vez (o app aberto; o aviso buscando texto não conta) */
  const seen = new Map();
  /** @type {Map<string, { created: number, view: { kind?: string }, seenAge: number }>} pedidos vistos abertos (para saber como saíram); `seenAge` = a maior idade em que foi visto aberto */
  const known = new Map();
  /** @type {Map<string, { id: string, fim: number, at: number }>} */
  const sessions = new Map();

  /** Esquece o que passou de 30 min e o que passa de 50 itens (o mais antigo sai primeiro) */
  function prune(map, field) {
    const t = now();
    for (const [key, value] of map) if (t - value[field] > MEMORY_TTL_MS) map.delete(key);
    while (map.size > MEMORY_MAX) map.delete(map.keys().next().value);
  }

  function note(id, how, by = null) {
    gone.delete(id); // reinsere no fim: o mais novo é o último a sair
    gone.set(id, { how, at: now(), by });
    prune(gone, 'at');
  }

  /** Confere a lista de pendentes: o que estava aberto e sumiu vira "saiu" (expired se já tinha passado do prazo do hook, senão other) */
  function observe(pending) {
    const t = now();
    const present = new Set();
    for (const view of pending) {
      present.add(view.id);
      const created = Date.parse(view.createdAt);
      const entry = known.get(view.id) || { created, view: { kind: view.kind }, seenAge: 0 };
      if (Number.isFinite(created)) entry.seenAge = Math.max(entry.seenAge, t - created);
      known.set(view.id, entry);
    }
    for (const [id, seen] of [...known]) {
      if (present.has(id)) continue;
      known.delete(id);
      if (!gone.has(id)) note(id, Number.isFinite(seen.created) && t - seen.created >= limitMs(seen.view, seen.seenAge) ? 'expired' : 'other');
    }
    while (known.size > MEMORY_MAX * 2) known.delete(known.keys().next().value);
  }

  /** Lê o arquivo de uma sessão (claude\<id>.json); null = não existe, grande demais ou ilegível */
  function readSession(id) {
    if (!ID_RE.test(id)) return null;
    try {
      const file = path.join(paths.claude, `${id}.json`);
      const stat = fs.statSync(file);
      if (!stat.isFile() || stat.size > SESSION_FILE_MAX) return null;
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      return raw && typeof raw === 'object' ? raw : null;
    } catch {
      return null;
    }
  }

  /** Sessão que bate com `s` olhando só as sessões atuais (a memória não tem): { id, raw } ou null */
  function findByScan(key) {
    let names = [];
    try {
      names = fs.readdirSync(paths.claude);
    } catch {
      return null;
    }
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      const id = name.slice(0, -5);
      const raw = readSession(id);
      const fim = raw && raw.estado === 'pronto' ? Date.parse(raw.fim) : NaN;
      if (Number.isFinite(fim) && sessionKey(id, fim) === key) return { id, raw };
    }
    return null;
  }

  /** A ponte mandou o push de "terminou" desta sessão: guarda `s` -> sessão */
  function rememberSession(key, id, fimMs) {
    if (!SESSION_KEY_RE.test(key) || !ID_RE.test(id)) return;
    sessions.delete(key);
    sessions.set(key, { id, fim: fimMs, at: now() });
    prune(sessions, 'at');
  }

  return {
    sessionKey,
    /** O celular respondeu este pedido por esta ponte (POST /api/claude/answer deu certo); `deviceId` = qual aparelho */
    markAnswered(id, deviceId) {
      if (typeof id === 'string' && ID_RE.test(id)) note(id, 'phone', typeof deviceId === 'string' ? deviceId : null);
    },
    /** Um aparelho consultou a ponte agora (qualquer rota do app; o texto do aviso e as rotas de push ficam de fora: é o que o service worker faz sozinho) */
    deviceSeen(deviceId) {
      if (typeof deviceId !== 'string') return;
      seen.delete(deviceId);
      seen.set(deviceId, now());
      while (seen.size > 20) seen.delete(seen.keys().next().value);
    },
    /** Quando o aparelho consultou a ponte pela última vez (ms); 0 = nunca nesta partida da ponte */
    seenAt(deviceId) {
      return seen.get(deviceId) || 0;
    },
    /** Como o pedido saiu (depois de conferir os pendentes agora): { how, by } ou null se esta ponte nunca o viu aberto ou já esqueceu */
    departure(id) {
      observe(listPending());
      const memory = gone.get(id);
      return memory ? { how: memory.how, by: memory.by } : null;
    },
    /** Dá uma olhada nos pendentes (a cada volta da ponte): é o que descobre como cada pedido saiu */
    tick() {
      observe(listPending());
    },
    rememberSession,
    /** GET /api/notice?r=<id>: o pedido aberto (com título, linha e o cartão) ou como ele saiu */
    request(id) {
      const pending = listPending();
      observe(pending);
      const memory = gone.get(id);
      const view = pending.find((v) => v.id === id);
      // respondido por esta ponte, mas o hook ainda não apagou o arquivo: já não está esperando
      if (memory && memory.how === 'phone') return { kind: 'request', state: 'gone', how: 'phone' };
      if (view) {
        const total = Math.max(1, pending.filter((v) => v.answerable && v.kind !== 'queue' && v.id !== id).length + 1);
        const text = noticeText(view, total);
        return { kind: 'request', state: 'open', n: total, title: text.title, line: text.line, request: view };
      }
      return { kind: 'request', state: 'gone', how: memory ? memory.how : 'other' };
    },
    /** GET /api/notice?s=<16 hex>: o resumo da sessão que terminou, ou { state: 'gone' } */
    session(key) {
      prune(sessions, 'at');
      let id = '';
      let raw = null;
      const entry = sessions.get(key);
      if (entry) {
        id = entry.id;
        raw = readSession(id);
        if (!raw) sessions.delete(key);
      }
      if (!raw) {
        const found = findByScan(key);
        if (!found) return { kind: 'session', state: 'gone' };
        id = found.id;
        raw = found.raw;
        const fim = Date.parse(raw.fim);
        if (Number.isFinite(fim)) rememberSession(key, id, fim);
      }
      const endedAt = Date.parse(raw.fim);
      return {
        kind: 'session',
        state: 'open',
        project: clean(raw.projeto, PROJECT_MAX),
        title: clean(raw.titulo, TITLE_MAX),
        summary: clean(raw.resumo, SUMMARY_MAX),
        endedAt: Number.isFinite(endedAt) && raw.estado === 'pronto' ? new Date(endedAt).toISOString() : null,
        error: Boolean(raw.erro),
        working: raw.estado === 'trabalhando' || raw.estado === 'esperando',
      };
    },
  };
}

module.exports = { createNotice, sessionKey, MEMORY_TTL_MS, MEMORY_MAX, SESSION_KEY_RE };
