// Mandar arquivo do PC para o celular (CONTRATOS §9, "Arquivo do PC para o celular"). Só por botão, nunca automático.
//   O host (phone-transfer.ps1) confere o arquivo escolhido e grava celular\envios\<id>.json { v: 1, id, path, name, size, mtimeMs, expiresAt }.
//   A ponte lê no tick, guarda SÓ NA MEMÓRIA (10 min), apaga o arquivo de passagem e avisa o celular por push { t: 'file' } (nunca nome nem caminho).
//   O celular lista (GET /api/outbox: id, nome, tamanho e prazo; nunca o caminho) e baixa (GET /api/outbox/<id>), uma vez, com o Bearer de um aparelho pareado.
//   celular\envios\cancelar-<id>.json cancela (host -> ponte).
// Link de uso único: o id tem 128 bits; o primeiro aparelho que começa a baixar fica com ele (os outros: 409 ocupado); morre no primeiro download
// COMPLETO; um download interrompido pode recomeçar dentro do prazo (só o mesmo aparelho). Arquivo mudado (tamanho ou data) = 409 mudou.
// Antes de cada download a ponte confere DE NOVO: arquivo comum (nunca link), fora da pasta de dados do notch e de ~/.ssh (pelo caminho real), e abre o
// arquivo uma vez só (descritor): tamanho e data vêm desse descritor e os bytes saem dele, no máximo `size` bytes.
// Log: só o evento e o motivo. Nunca nome de arquivo nem caminho.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { cleanDevice } = require('./transfer');

const MAX_BYTES = 100 * 1024 * 1024;
const TTL_MS = 10 * 60 * 1000;
const ITEMS_MAX = 3;
const NAME_MAX = 120;
const PATH_MAX = 1024;
const FILE_MAX = 8192;
/** Por quanto tempo o estado final (levado, venceu, cancelado) fica em estado.json */
const KEEP_MS = 60 * 1000;
/** Download sem andar por tanto tempo é cortado; e nenhum passa do total */
const IDLE_MS = 30 * 1000;
const TOTAL_MS = 15 * 60 * 1000;
const MTIME_SLACK_MS = 2;
const ID_RE = /^[0-9a-f]{32}$/;
const OWN_FILE_RE = /^(cancelar-)?[0-9a-f]{32}\.json(\.tmp)?$/;
const NAME_BAD_RE = /[\u0000-\u001f\u007f-\u009f<>:"/\\|?*]/g;

/** Nome mostrado no celular: sem controle nem <>:"/\|?*, até NAME_MAX mantendo a extensão; vazio vira "arquivo" */
function cleanName(value) {
  let name = typeof value === 'string' ? value.replace(NAME_BAD_RE, '').replace(/\s{2,}/g, ' ').trim() : '';
  name = name.replace(/[. ]+$/, '');
  if (!name || /^\.+$/.test(name)) return 'arquivo';
  if (name.length > NAME_MAX) {
    const ext = path.extname(name).slice(0, 30);
    name = name.slice(0, Math.max(1, NAME_MAX - ext.length)).replace(/[. ]+$/, '') + ext;
  }
  return name;
}

/** Valor do cabeçalho Content-Disposition com o nome em UTF-8 (RFC 5987: além do encodeURIComponent, escapa ' ( ) *) */
function dispositionFor(name) {
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename*=UTF-8''${encoded}`;
}

const within = (child, parent) => {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

const realOrSame = (p) => {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return path.resolve(p);
  }
};

/** Lê um arquivo de passagem do host: arquivo comum (nunca link) e pequeno; apaga sempre. null = não existe, link, grande ou ilegível */
function takeFile(file) {
  let text = null;
  try {
    const stat = fs.lstatSync(file);
    if (stat.isFile() && !stat.isSymbolicLink() && stat.size <= FILE_MAX) text = fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
  try {
    fs.rmSync(file, { force: true });
  } catch {
    // fica para o próximo tick
  }
  return text;
}

/**
 * @param {{ paths: { outbox: string, base: string }, now?: () => number, log?: (msg: string) => void, isAlive: () => boolean, isGame?: () => boolean, push?: { pusher: { broadcast: (payload: object, options?: object) => Promise<number> }, store: { list: () => unknown[] } } | null, ttlMs?: number, idleMs?: number, totalMs?: number, homeDir?: string }} opcoes
 * `ttlMs`, `idleMs`, `totalMs` e `homeDir` só os testes trocam.
 */
function createOutbox({ paths, now = Date.now, log = () => {}, isAlive, isGame = () => false, push = null, ttlMs = TTL_MS, idleMs = IDLE_MS, totalMs = TOTAL_MS, homeDir = os.homedir() }) {
  /** @type {Map<string, { id: string, path: string, name: string, size: number, mtimeMs: number, expiresAt: number, state: 'waiting' | 'downloading' | 'taken' | 'expired' | 'canceled', by: string | null, owner: string | null, at: number, active: (() => void) | null }>} */
  const items = new Map();
  /** @type {Set<Promise<unknown>>} */
  const jobs = new Set();
  const live = (item) => item.state === 'waiting' || item.state === 'downloading';
  const reply = (status, error, event) => ({ status, body: { error }, event });

  /** Pastas que nenhum arquivo enviado pode estar dentro: a de dados do notch (aparelhos.json, vapid.json...) e ~/.ssh (pelo caminho real) */
  const protectedRoots = () => [paths.base, realOrSame(paths.base), path.join(homeDir, '.ssh'), realOrSame(path.join(homeDir, '.ssh'))];
  const isProtected = (real) => protectedRoots().some((root) => within(real, root));

  function expire() {
    const t = now();
    for (const [id, item] of items) {
      if (item.state === 'waiting' && t >= item.expiresAt) {
        item.state = 'expired';
        item.at = t;
        log('envio ao celular: venceu');
      } else if (!live(item) && t - item.at > KEEP_MS) items.delete(id);
    }
  }

  function clearFolder() {
    try {
      for (const name of fs.readdirSync(paths.outbox)) {
        if (!OWN_FILE_RE.test(name)) continue;
        try {
          fs.rmSync(path.join(paths.outbox, name), { force: true });
        } catch {
          // segue
        }
      }
    } catch {
      // sem a pasta: o host não ligou o envio
    }
  }

  function cancel(id) {
    const item = items.get(id);
    if (!item || !live(item)) return;
    const active = item.active;
    item.state = 'canceled';
    item.at = now();
    item.active = null;
    if (active) active();
    log('envio ao celular: cancelado');
  }

  function add(id, text) {
    let raw;
    try {
      raw = JSON.parse(text);
    } catch {
      return log('envio ao celular: arquivo do host ilegível: ignorado');
    }
    const t = now();
    const expires = Date.parse(raw && raw.expiresAt);
    const ok =
      raw && typeof raw === 'object' && raw.v === 1 && raw.id === id &&
      typeof raw.path === 'string' && raw.path.length > 0 && raw.path.length <= PATH_MAX && !raw.path.includes('\u0000') && path.isAbsolute(raw.path) && !raw.path.startsWith('\\\\') &&
      Number.isSafeInteger(raw.size) && raw.size >= 0 && raw.size <= MAX_BYTES &&
      typeof raw.mtimeMs === 'number' && Number.isFinite(raw.mtimeMs) &&
      expires > t;
    if (!ok) return log('envio ao celular: arquivo do host recusado');
    expire();
    if ([...items.values()].filter(live).length >= ITEMS_MAX) return log('envio ao celular: lista cheia: ignorado');
    items.set(id, { id, path: raw.path, name: cleanName(raw.name), size: raw.size, mtimeMs: raw.mtimeMs, expiresAt: Math.min(expires, t + ttlMs), state: 'waiting', by: null, owner: null, at: t, active: null });
    const devices = push ? push.store.list().length : 0;
    if (devices === 0) return log('envio ao celular: arquivo guardado (sem aviso: nenhum aparelho inscrito)');
    const job = push.pusher
      .broadcast({ t: 'file' }, { ttl: Math.ceil(ttlMs / 1000), urgency: 'high' })
      .then((count) => log(`envio ao celular: arquivo guardado, aviso enviado a ${count} aparelho(s)`))
      .catch(() => log('envio ao celular: aviso do arquivo falhou'))
      .finally(() => jobs.delete(job));
    jobs.add(job);
  }

  function ingest() {
    let names;
    try {
      names = fs.readdirSync(paths.outbox);
    } catch {
      return;
    }
    for (const name of names.sort()) {
      const match = /^(cancelar-)?([0-9a-f]{32})\.json$/.exec(name);
      if (!match) continue;
      const text = takeFile(path.join(paths.outbox, name));
      if (text === null) continue;
      if (match[1]) cancel(match[2]);
      else add(match[2], text);
    }
  }

  return {
    /** Chamada a cada tick da ponte (1 s): vence o prazo e lê o que o host deixou */
    tick() {
      expire();
      ingest();
    },

    /** GET /api/outbox -> { items: [{ id, name, size, expiresAt }] } (só os que esperam ou estão baixando). Nunca o caminho */
    list() {
      expire();
      return { items: [...items.values()].filter(live).map((i) => ({ id: i.id, name: i.name, size: i.size, expiresAt: new Date(i.expiresAt).toISOString() })) };
    },

    /**
     * GET /api/outbox/<id>: confere tudo de novo e, se estiver certo, responde o arquivo (cabeçalhos e corpo) e devolve null.
     * Senão devolve { status, body, event } (409 ocupado | mudou | jogo | fechado, 410 sumiu) para quem chamou responder.
     * @param {{ id: string, name: string }} device @param {string} id @param {import('http').ServerResponse} res
     */
    serve(device, id, res) {
      expire();
      const item = ID_RE.test(id) ? items.get(id) : undefined;
      if (!item || !live(item)) return reply(410, 'sumiu', 'download recusado (sumiu)');
      if (!isAlive()) return reply(409, 'fechado', 'download recusado (fechado)');
      if (isGame()) return reply(409, 'jogo', 'download recusado (jogo)');
      if (item.owner && item.owner !== device.id) return reply(409, 'ocupado', 'download recusado (ocupado)');
      let fd = null;
      const drop = (event, status, error) => {
        if (fd !== null) {
          try {
            fs.closeSync(fd);
          } catch {
            // já era
          }
        }
        return reply(status, error, event);
      };
      let size = 0;
      try {
        if (isProtected(realOrSame(item.path))) {
          item.state = 'canceled';
          item.at = now();
          return drop('download recusado (protegido)', 410, 'sumiu');
        }
        const link = fs.lstatSync(item.path);
        if (!link.isFile() || link.isSymbolicLink()) {
          item.state = 'canceled';
          item.at = now();
          return drop('download recusado (link)', 410, 'sumiu');
        }
        fd = fs.openSync(item.path, 'r');
        const stat = fs.fstatSync(fd);
        if (!stat.isFile() || stat.size !== item.size || Math.abs(stat.mtimeMs - item.mtimeMs) > MTIME_SLACK_MS) {
          item.state = 'canceled';
          item.at = now();
          return drop('download recusado (mudou)', 409, 'mudou');
        }
        size = stat.size;
      } catch {
        item.state = 'canceled';
        item.at = now();
        return drop('download recusado (sumiu)', 410, 'sumiu');
      }
      // o mesmo aparelho voltando (a conexão antiga caiu e a ponte ainda não viu): a nova leva o lugar
      if (item.active) item.active();
      item.owner = device.id;
      item.by = cleanDevice(device && device.name) || 'Celular';
      item.state = 'downloading';
      item.at = now();
      log('envio ao celular: baixando');
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': dispositionFor(item.name),
        'Content-Length': size,
        'Cache-Control': 'no-store',
      });
      const stream = size > 0 ? fs.createReadStream(null, { fd, start: 0, end: size - 1 }) : null;
      if (!stream) fs.closeSync(fd);
      let idle = null;
      let ended = false;
      const total = setTimeout(() => destroy(), totalMs);
      total.unref?.();
      const arm = () => {
        clearTimeout(idle);
        idle = setTimeout(() => destroy(), idleMs);
        idle.unref?.();
      };
      function destroy() {
        try {
          if (stream) stream.destroy();
        } catch {
          // já era
        }
        res.destroy();
      }
      const finish = (completed) => {
        if (ended) return;
        ended = true;
        clearTimeout(idle);
        clearTimeout(total);
        if (item.active === destroy) item.active = null;
        if (stream) stream.destroy();
        if (item.state !== 'downloading') return;
        item.at = now();
        if (completed) {
          item.state = 'taken';
          log('envio ao celular: baixado pelo celular');
        } else {
          item.state = 'waiting';
          log('envio ao celular: download interrompido');
        }
      };
      item.active = destroy;
      arm();
      res.once('finish', () => finish(true));
      res.once('close', () => finish(res.writableFinished));
      if (!stream) return res.end(), null;
      stream.on('data', arm);
      stream.on('error', () => res.destroy());
      stream.pipe(res);
      return null;
    },

    /** O que entra em estado.json (`transfer.files`): só id, estado e o nome do aparelho; nunca nome de arquivo nem caminho */
    state() {
      expire();
      return [...items.values()].slice(-6).map((i) => ({ id: i.id, kind: 'file', state: i.state, by: i.by }));
    },

    clearFolder,
    /** Ao fechar a ponte: corta os downloads, esquece tudo e esvazia a pasta */
    shutdown() {
      for (const item of items.values()) if (item.active) item.active();
      items.clear();
      clearFolder();
    },
    /** Espera os avisos em andamento (teste) */
    async idle() {
      await Promise.all([...jobs]);
    },
  };
}

module.exports = { createOutbox, cleanName, dispositionFor, MAX_BYTES, TTL_MS, ITEMS_MAX, KEEP_MS, ID_RE };
