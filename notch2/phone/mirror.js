// Espelho do notch no celular (ida, host -> celular). O host grava lotes em <dados>\celular\espelho\<seq>.json só quando o ajuste
// "Notch inteiro no celular" está ligado (marcador espelho.ligado) e há um aparelho olhando (marcador espelho.ativo, que esta ponte renova).
// A ponte lê o lote, apaga o arquivo, SANEIA por tipo (lista fechada), guarda o último de cada tipo e entrega por long-poll em GET /api/mirror.
// Nada do que não está na lista passa; texto é cortado; imagem só data:image/png|jpeg ≤ 400 KB. Log só com o tipo, nunca o conteúdo.
//   <dados>\celular\espelho.ligado   host: ajuste ligado (arquivo vazio)
//   <dados>\celular\espelho.ativo    ponte: { v, epoch, updatedAt, devices, watches } a cada 10 s enquanto alguém consulta; 30 s sem consulta = apagado.
//                                    watches = vigias que os celulares seguram (deviceWatch, audioWatch, btWatch, dockerWatch, printerWatch); o host faz ui OR phone
//   <dados>\celular\espelho\<seq 12 dígitos>.json  host: { v: 1, epoch, seq, reset, msgs: [ ... ] }
// Consultas abertas por aparelho: sem `c` (app antigo) uma só (a segunda volta 429); com `c` (8 hex, o id da página) a mesma página TROCA a consulta antiga
// pela nova (a antiga termina com 204) e páginas diferentes convivem, até 2. Com alguém esperando, a ponte lê os lotes do host a cada `fastMs` (125 ms) em vez de só
// no tick de 1 s; sem ninguém esperando e depois de `shutdown()` nenhum temporizador fica vivo. A 1ª resposta de uma época nova espera o 1º lote (até `firstWaitMs`, 1,5 s).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/** Tipos que o celular espelha (H -> U): NI1 (Agora) e NI2 (Note, Som, Bluetooth, Docker, Impressora). Tipo fora desta lista é descartado */
const MIRROR_TYPES = ['capabilities', 'notchConfig', 'claude', 'media', 'image', 'usage', 'agents', 'queue', 'game', 'controls', 'system', 'audio', 'bluetooth', 'battery', 'docker', 'dockerInstalled', 'printer'];
/** Vigias que o celular liga (U -> H): o host só lê controles, som, Bluetooth, Docker e impressora com alguém olhando; o celular que olha também vale */
const WATCH_TYPES = ['deviceWatch', 'audioWatch', 'btWatch', 'dockerWatch', 'printerWatch'];
const LEASE_RENEW_MS = 10 * 1000;
const LEASE_DEAD_MS = 30 * 1000;
const POLL_HOLD_MS = 25 * 1000;
const POLL_MAX = 10;
/** Consultas abertas de um aparelho com `c` diferentes */
const PER_DEVICE_MAX = 2;
const PAGE_RE = /^[0-9a-f]{8}$/;
/** Leitura dos lotes do host enquanto alguém espera */
const FAST_MS = 125;
/** Quanto a 1ª resposta de uma época nova espera o 1º lote do host (sem isso o celular desenha cartões vazios) */
const FIRST_WAIT_MS = 1500;
const RING_MAX = 200;
const IMAGE_MAX_COUNT = 32;
const IMAGE_MAX_TOTAL = 4 * 1024 * 1024;
const IMAGE_MAX = 400 * 1024;
const BATCH_MAX = 1024 * 1024;
const NO_ANSWER_MS = 10 * 1000;
/** Chaves de ajuste que o celular vê (o resto - phone, api, winKey, hideTaskbar, dock, keyOsd, desktopClick - nunca sai do PC) */
const SETTINGS_KEEP = ['size', 'layout', 'variant', 'thin', 'openPanel', 'closed', 'sound', 'focusMinutes', 'meetingAlerts', 'autoQueue', 'usageAlerts', 'usageAccounts', 'neko', 'style', 'modules', 'packs', 'control'];
const KEY_RE = /^[\w.:|-]{1,200}$/;
const QUEUE_ITEMS_MAX = 50;
const QUEUE_ID_RE = /^[\w-]{1,64}$/;
const QUEUE_SESSION_RE = /^[\w-]{0,64}$/;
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
        // plano: o texto fica no PC (aprovar é lá); o espelho mostra só "plano pronto" e sem campos de texto (formato).
        // sempre (regras do "Sempre") e alvoInteiro (o comando inteiro) ficam no PC; perigo e alvoCortado seguem: o cartão perigoso do celular só tem Negar
        .map((r) => clean(r, { str: 400, list: 12, drop: new Set(['cwd', 'entrada', 'plano', 'formato', 'sempre', 'alvoInteiro']) }));
      return { type: 'claude', sessions, requests, limit: isObject(msg.limit) ? clean(msg.limit, { str: 120 }) : null };
    }
    case 'media':
      return { type: 'media', sessions: (Array.isArray(msg.sessions) ? msg.sessions : []).filter(isObject).slice(0, 10).map((s) => clean(s, { str: 200 })) };
    case 'image': {
      if (typeof msg.key !== 'string' || !KEY_RE.test(msg.key) || msg.key.startsWith('app:') || msg.key.startsWith('wallpaper:')) return null; // ícone de app e papel de parede do vidro ficam no PC
      if (typeof msg.data !== 'string' || msg.data.length > IMAGE_MAX || !IMAGE_RE.test(msg.data)) return null;
      return { type: 'image', key: msg.key, data: msg.data };
    }
    case 'usage':
      return { type: 'usage', sources: (Array.isArray(msg.sources) ? msg.sources : []).filter(isObject).slice(0, 6).map((s) => clean(s, { str: 120, list: 10 })) };
    case 'agents':
      return { type: 'agents', sessions: (Array.isArray(msg.sessions) ? msg.sessions : []).filter(isObject).slice(0, 20).map((s) => clean(s, { str: 400, list: 20 })) };
    case 'queue': {
      // fila de prompts: só { id, text, session } de cada item (no máximo 50); id e sessão só no formato do host, o texto é cortado em 1000
      const items = [];
      for (const item of Array.isArray(msg.items) ? msg.items : []) {
        if (items.length >= QUEUE_ITEMS_MAX) break;
        if (!isObject(item) || typeof item.id !== 'string' || !QUEUE_ID_RE.test(item.id) || typeof item.text !== 'string') continue;
        items.push({ id: item.id, text: clean(item.text, { str: 1000 }), session: typeof item.session === 'string' && QUEUE_SESSION_RE.test(item.session) ? item.session : '' });
      }
      return { type: 'queue', items };
    }
    case 'game':
      return { type: 'game', on: msg.on === true };
    case 'controls': {
      // layouts do teclado ficam no PC; o nome da rede Wi-Fi é cortado
      const out = clean(msg, { str: 40, list: 10, drop: new Set(['keyboard']) });
      out.keyboard = null;
      return out;
    }
    case 'system':
      return clean(msg, { str: 40, list: 10 });
    case 'audio': {
      const devices = (list) => (Array.isArray(list) ? list : []).filter(isObject).slice(0, 30).map((d) => clean(d, { str: 120 }));
      const apps = (Array.isArray(msg.apps) ? msg.apps : [])
        .filter(isObject)
        .slice(0, 40)
        .map((a) => {
          const app = clean(a, { str: 80 });
          // ícones de app ficam no PC (a imagem `app:` não é espelhada)
          if (typeof app.icon !== 'string' || app.icon.startsWith('app:') || !KEY_RE.test(app.icon)) app.icon = null;
          return app;
        });
      return { type: 'audio', outputs: devices(msg.outputs), inputs: devices(msg.inputs), mic: isObject(msg.mic) ? clean(msg.mic, { str: 20 }) : null, apps };
    }
    case 'bluetooth':
      return { type: 'bluetooth', radio: isObject(msg.radio) ? clean(msg.radio, { str: 20 }) : { available: false, on: false }, devices: (Array.isArray(msg.devices) ? msg.devices : []).filter(isObject).slice(0, 40).map((d) => clean(d, { str: 80 })) };
    case 'battery':
      return { type: 'battery', devices: (Array.isArray(msg.devices) ? msg.devices : []).filter(isObject).slice(0, 20).map((d) => clean(d, { str: 80 })) };
    case 'dockerInstalled':
      return { type: 'dockerInstalled', installed: msg.installed === true };
    case 'docker':
      return {
        type: 'docker',
        installed: msg.installed === true,
        running: msg.running === true,
        timedOut: msg.timedOut === true,
        error: typeof msg.error === 'string' ? clean(msg.error, { str: 120 }) : null,
        loading: msg.loading === true,
        version: typeof msg.version === 'string' ? clean(msg.version, { str: 40 }) : null,
        desktop: msg.desktop === true,
        containers: (Array.isArray(msg.containers) ? msg.containers : []).filter(isObject).slice(0, 100).map((c) => clean(c, { str: 200 })),
        images: (Array.isArray(msg.images) ? msg.images : []).filter(isObject).slice(0, 100).map((i) => clean(i, { str: 120 })),
        busy: (Array.isArray(msg.busy) ? msg.busy : []).filter((id) => typeof id === 'string').slice(0, 100).map((id) => id.slice(0, 64)),
      };
    case 'printer': {
      // o caminho do octoprint.json e o modelo ficam no PC (a chave de API nunca esteve na mensagem: só hasKey)
      const out = clean(msg, { str: 200, list: 10, drop: new Set(['configPath', 'template']) });
      out.configPath = '';
      out.template = null;
      return out;
    }
    default:
      return null;
  }
}

const ORDER = { capabilities: 0, notchConfig: 1, image: 2 };

/**
 * @param {{ paths: { dir: string, mirrorOn: string, mirrorLease: string, mirror: string, heartbeat: string }, now?: () => number, log?: (msg: string) => void, alive?: () => boolean, holdMs?: number, firstWaitMs?: number, fastMs?: number }} opts
 */
function createMirror({ paths, now = Date.now, log = () => {}, alive = () => true, holdMs = POLL_HOLD_MS, firstWaitMs = FIRST_WAIT_MS, fastMs = FAST_MS }) {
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
  /** @type {Map<string, Set<{ c: string | null, replaced: boolean, aborted: boolean, release: () => void }>>} aparelho -> consultas abertas */
  const open = new Map();
  let closed = false;
  /** @type {ReturnType<typeof setInterval> | null} leitura rápida dos lotes: só existe enquanto alguém espera */
  let fastTimer = null;
  /** @type {Map<string, { names: Set<string>, at: number }>} aparelho -> vigias que ele ligou (somem com o aparelho: 30 s sem consulta nem pedido) */
  const watchByDevice = new Map();

  const enabled = () => fs.existsSync(paths.mirrorOn);
  /** União dos vigias dos aparelhos vivos, na ordem de WATCH_TYPES (vai no espelho.ativo para o host) */
  function liveWatches() {
    const t = now();
    const all = new Set();
    for (const [id, entry] of watchByDevice) {
      if (t - entry.at > LEASE_DEAD_MS) {
        watchByDevice.delete(id);
        continue;
      }
      for (const name of entry.names) all.add(name);
    }
    return WATCH_TYPES.filter((name) => all.has(name));
  }
  /** Consulta ou pedido de um aparelho: renova o que ele segura */
  function touch(deviceId) {
    viewers.set(deviceId, now());
    const entry = watchByDevice.get(deviceId);
    if (entry) entry.at = now();
  }
  const wake = () => {
    for (const w of [...waiters]) w();
  };

  function fastStop() {
    if (fastTimer) clearInterval(fastTimer);
    fastTimer = null;
  }
  function fastStart() {
    if (fastTimer || closed || fastMs <= 0) return;
    fastTimer = setInterval(() => {
      if (closed || !epoch || !enabled()) return;
      ingest();
    }, fastMs);
  }

  const total = () => {
    let n = 0;
    for (const list of open.values()) n += list.size;
    return n;
  };

  /** Aceita uma consulta nova: mesma página (`c` igual) troca a antiga; sem `c` só uma por aparelho; com `c` até PER_DEVICE_MAX. null = recusada (429) */
  function admit(deviceId, c) {
    let list = open.get(deviceId);
    if (!list) {
      list = new Set();
      open.set(deviceId, list);
    }
    if (c) {
      for (const old of [...list]) {
        if (old.c !== c) continue;
        old.replaced = true;
        list.delete(old);
        old.release();
      }
    }
    if (list.size >= (c ? PER_DEVICE_MAX : 1) || total() >= POLL_MAX) {
      if (list.size === 0) open.delete(deviceId);
      return null;
    }
    const entry = { c, replaced: false, aborted: false, release: () => {} };
    list.add(entry);
    return entry;
  }

  function leave(deviceId, entry) {
    const list = open.get(deviceId);
    if (!list) return;
    list.delete(entry);
    if (list.size === 0) open.delete(deviceId);
  }

  /** Espera `ms` ou até alguém acordar (lote novo, troca da consulta, conexão que caiu, ponte encerrando). Enquanto há quem espere, a leitura rápida roda */
  function sleepFor(entry, ms) {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        waiters.delete(done);
        entry.release = () => {};
        if (waiters.size === 0) fastStop();
        resolve(undefined);
      };
      const timer = setTimeout(done, Math.max(1, ms));
      waiters.add(done);
      entry.release = done;
      fastStart();
    });
  }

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
      fs.writeFileSync(tmp, JSON.stringify({ v: 1, epoch, updatedAt: new Date(t).toISOString(), devices: viewers.size, watches: liveWatches() }));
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
          watchByDevice.clear();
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
     * Devolve null quando o aparelho já tem consultas demais (o chamador responde 429) e `{ replaced: true }` quando uma consulta mais nova
     * da mesma página (`c`) tomou o lugar desta (o chamador responde 204).
     * @param {string} deviceId @param {{ epoch?: string, since?: number, c?: string }} query @param {{ aborted?: boolean, onAbort?: (fn: () => void) => void }} [conn]
     */
    async poll(deviceId, query, conn = {}) {
      if (closed) return null;
      const c = typeof query.c === 'string' && PAGE_RE.test(query.c) ? query.c : null;
      const entry = admit(deviceId, c);
      if (!entry) return null;
      try {
        // registrado já na entrada: a conexão que cai durante a espera também solta a consulta
        conn.onAbort?.(() => {
          entry.aborted = true;
          entry.release();
        });
        touch(deviceId);
        if (enabled() && !epoch) {
          newEpoch();
          writeLease(true);
        } else if (enabled()) {
          writeLease(!fs.existsSync(paths.mirrorLease));
        }
        const since = Number.isInteger(query.since) && query.since >= 0 ? query.since : 0;
        let first = reply(since, Boolean(epoch) && query.epoch === epoch);
        // 1ª resposta de uma época nova, ainda sem nenhum lote do host: segura até o 1º lote (no máximo firstWaitMs) para não mandar cartões vazios
        const emptyStart = (r) => firstWaitMs > 0 && r.reset && r.msgs.length === 0 && !r.problem && lastBatchAt === 0;
        if (emptyStart(first)) {
          const until = Date.now() + firstWaitMs;
          while (emptyStart(first) && !entry.aborted && !entry.replaced && !closed && Date.now() < until) {
            await sleepFor(entry, until - Date.now());
            first = reply(since, Boolean(epoch) && query.epoch === epoch);
          }
          touch(deviceId);
        }
        if (entry.replaced) return { replaced: true };
        if (first.reset || first.msgs.length > 0 || first.problem || entry.aborted || closed) return first;
        // nada novo: segura
        await sleepFor(entry, holdMs);
        touch(deviceId);
        if (entry.replaced) return { replaced: true };
        return reply(since, Boolean(epoch) && query.epoch === epoch);
      } finally {
        leave(deviceId, entry);
      }
    },
    viewers: () => {
      prune();
      return viewers.size;
    },
    /**
     * O aparelho liga ou desliga um vigia (deviceWatch, audioWatch, btWatch, dockerWatch, printerWatch). O host decide se vale (Modo Jogo e tela cheia ignoram).
     * @param {string} deviceId @param {string} type @param {boolean} on
     */
    setWatch(deviceId, type, on) {
      if (!WATCH_TYPES.includes(type)) return false;
      let entry = watchByDevice.get(deviceId);
      if (!entry) {
        entry = { names: new Set(), at: now() };
        watchByDevice.set(deviceId, entry);
      }
      entry.at = now();
      if (on) entry.names.add(type);
      else entry.names.delete(type);
      // aparelho ainda não consultou (o 1ª consulta grava o marcador já com os vigias): só reescreve com o espelho de pé
      if (epoch && enabled() && watching()) writeLease(true);
      return true;
    },
    watches: liveWatches,
    /** Quantos temporizadores de espera estão vivos (teste: tem de ser 0 sem ninguém esperando) */
    timers: () => waiters.size + (fastTimer ? 1 : 0),
    /** Esvazia tudo (ponte encerrando) */
    shutdown() {
      closed = true;
      fastStop();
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

module.exports = { createMirror, sanitize, clean, MIRROR_TYPES, WATCH_TYPES, SETTINGS_KEEP, LEASE_DEAD_MS, LEASE_RENEW_MS, POLL_HOLD_MS, PER_DEVICE_MAX, FAST_MS, FIRST_WAIT_MS };
