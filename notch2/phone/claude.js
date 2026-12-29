// Pedidos do Claude pelo celular: lista os pedidos de permissão/pergunta (claude\pedidos) e grava a resposta (claude\respostas)
// do mesmo jeito que o host (Send-PermissionAnswer): { decisao: permitir | negar | terminal | responder, respostas? }.
// O hook (notch/claude/hook.js) é quem espera, confere e apaga: aqui só se escreve o arquivo.
// Fora: pedidos desk-<hash> (espelho da janela do Claude Desktop, "responda no PC"), diff completo, aviso de limite.
// Regra: o celular nunca manda texto de resposta. Pergunta vai por ÍNDICE da opção e a ponte tira o rótulo do pedido original
// (o hook compara pergunta e rótulo exatos, sem cortar nem limpar).
// Comando perigoso (raw.perigo, conferido pelo hook): o celular vê `danger` (o motivo) e NUNCA pode permitir: allow = 400 `so-no-pc` (a ponte é quem recusa:
// o app do celular pode estar com uma cópia antiga). Comando cortado (raw.alvoCortado) vira `cut`: o app avisa que o texto inteiro está no PC.
// Nenhum dos dois pedidos leva `id` no push: a notificação só abre o app. "Sempre" não existe aqui: nunca passa regra pelo celular.
// Plano (ExitPlanMode, tipo 'plano'): o celular só vê o aviso "plano pronto" e só pode mandar "terminal"; o texto do plano nunca sai daqui
// e aprovar é no PC (a ponte é quem recusa: o app do celular pode estar com uma cópia antiga).
const fs = require('fs');
const path = require('path');
const { sessionKey } = require('./notice');

const ID_RE = /^[\w-]{1,64}$/;
const LIST_MAX = 10;
/** Pedido mais velho que isto não aparece (o hook espera no máximo 9 min; sem o hook o arquivo pode ficar para trás) */
const REQUEST_MAX_AGE_MS = 15 * 60 * 1000;
/** Quanto o hook espera um pedido (notch/claude/hook.js): 5 min com o Gustavo no PC; no plano e, longe do PC (celular\\ausente.ativo no 5º minuto), nos outros também, 9 min */
const HOOK_WAIT_MS = 5 * 60 * 1000;
const HOOK_WAIT_LONG_MS = 9 * 60 * 1000;
/** Folga depois do prazo do hook */
const HOOK_MARGIN_MS = 30 * 1000;
/** Pedido visto aberto com mais de HOOK_WAIT_MS + isto é pedido que o hook segurou além dos 5 min (o hook apaga o arquivo em menos de 1 s depois do prazo) */
const HOOK_EXTEND_SEEN_MS = 5 * 1000;
/** Passou disto o pedido já não tem quem espere a resposta. Quem dá o fim de verdade é o hook, ao apagar o arquivo: aqui vale o prazo mais longo (9 min) */
const ANSWERABLE_MAX_MS = HOOK_WAIT_LONG_MS + HOOK_MARGIN_MS;
const PLAN_ANSWERABLE_MAX_MS = HOOK_WAIT_LONG_MS + HOOK_MARGIN_MS;
/** Marcador celular\\ausente.ativo sem renovação há mais que isto não vale (o host regrava a data a cada ~10 s) */
const AWAY_FRESH_MS = 30 * 1000;
/** Arquivo de pedido maior que isto não é lido (o plano chega a 20.000 caracteres) */
const REQUEST_FILE_MAX = 160 * 1024;
/** Pedido parado há quanto tempo vira push (com ele no PC: dá tempo de responder no notch) */
const PUSH_AFTER_MS = 20 * 1000;
/** O mesmo, longe do PC (ausente.ativo): não há quem responda no notch */
const AWAY_PUSH_AFTER_MS = 3 * 1000;
/** ttl do push do pedido: o que resta do prazo do hook, entre estes dois (segundos) */
const PUSH_TTL_MIN_S = 60;
const PUSH_TTL_MAX_S = 540;
/** Modo fino: no máximo um push "terminou" por sessão neste intervalo */
const DONE_GAP_MS = 60 * 1000;
/** Modo fino: um "terminou" cujo `fim` é mais velho que isto já não é "acabou agora" (relógio torto, arquivo parado): não vira push */
const DONE_FRESH_MS = 5 * 60 * 1000;
/** Aviso "respondido" (`{ t: 'clear', r }`): só vai a service worker deste nível ou maior (o antigo trata tipo desconhecido como "pedido esperando você") */
const CLEAR_LEVEL = 3;
const CLEAR_TTL_S = 120;
/** Pedido que passou disto sem sair já não interessa ao "respondido" */
const CLEAR_KEEP_MS = 15 * 60 * 1000;
const CLEAR_KEEP_MAX = 20;
const SESSION_FILE_MAX = 256 * 1024;
const QUESTION_MAX = 4;
const OPTION_MAX = 12;
const ANSWER_BODY_ERROR = 'resposta';

/** @param {unknown} value @param {number} max */
const text = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');

const isDesktopId = (id) => String(id).startsWith('desk-');

/** Até quando um pedido ainda pode ser respondido pela ponte (o arquivo some quando o hook desiste) */
const answerableMs = (raw) => (raw && raw.tipo === 'plano' ? PLAN_ANSWERABLE_MAX_MS : ANSWERABLE_MAX_MS);
/**
 * Por quanto tempo o hook espera este pedido, a partir do tipo que o celular vê ('plan' = plano). O plano espera sempre 9 min. Os outros esperam 5 min, ou 9 min se
 * o hook ainda os segurava passados os 5 min (o Gustavo estava longe do PC): a ponte sabe disso por ter VISTO o pedido aberto depois do prazo (`seenAgeMs` = a maior idade
 * em que o viu aberto). Sem ter visto, vale 5 min: na dúvida o pedido que sumiu é "o hook desistiu", nunca "respondido no PC".
 * @param {string} kind @param {number} [seenAgeMs]
 */
function hookWaitMs(kind, seenAgeMs = 0) {
  if (kind === 'plan') return HOOK_WAIT_LONG_MS;
  return seenAgeMs > HOOK_WAIT_MS + HOOK_EXTEND_SEEN_MS ? HOOK_WAIT_LONG_MS : HOOK_WAIT_MS;
}
/** O prazo do hook mais a folga */
const answerableLimitMs = (kind, seenAgeMs = 0) => hookWaitMs(kind, seenAgeMs) + HOOK_MARGIN_MS;

/** @param {string} dir @param {string} id */
function requestFile(dir, id) {
  return path.join(dir, `${id}.json`);
}

/**
 * Pedido cru -> o que o celular vê (`danger`: motivo do perigo ou ''; `cut`: o comando passou do que o cartão mostra). Pergunta e opção só para exibir (cortadas); a escolha é por índice.
 * @param {any} raw @param {string} id
 */
function toPublic(raw, id, { createdAt, answerable }) {
  const asked = Array.isArray(raw.perguntas) ? raw.perguntas : [];
  const kind = raw.tipo === 'fila' ? 'queue' : raw.tipo === 'plano' ? 'plan' : asked.length ? 'question' : 'permission';
  /** @type {any} */
  const view = {
    id,
    project: text(raw.projeto, 60),
    conversation: text(raw.conversa, 100),
    tool: text(raw.ferramenta, 60),
    title: text(raw.titulo, 120),
    target: kind === 'plan' ? '' : text(raw.alvo, 300),
    kind,
    origin: text(raw.origem, 32),
    createdAt,
    answerable,
    danger: kind === 'permission' && raw.perigo && typeof raw.perigo === 'object' ? text(raw.perigo.motivo, 80) || 'parece perigoso' : '',
    cut: kind === 'permission' && raw.alvoCortado === true,
  };
  if (kind === 'question') {
    view.questions = asked.slice(0, QUESTION_MAX).map((q) => ({
      question: text(q && q.pergunta, 300),
      header: text(q && q.cabecalho, 40),
      multiple: Boolean(q && q.multipla),
      options: (Array.isArray(q && q.opcoes) ? q.opcoes : []).slice(0, OPTION_MAX).map((o) => ({ label: text(o && o.rotulo, 200), description: text(o && o.descricao, 200) })),
    }));
  }
  return view;
}

/** Quando o pedido nasceu: `criado` do hook, ou a data do arquivo se faltar ou estiver no futuro */
function createdMs(raw, mtimeMs, now) {
  const t = Date.parse(raw && raw.criado);
  return Number.isFinite(t) && t <= now + 60 * 1000 ? t : mtimeMs;
}

/**
 * Pedidos pendentes (do mais antigo ao mais novo), sem os desk-.
 * @param {{ claudeRequests: string }} paths
 * @param {{ now?: () => number, alive: boolean, gameMode: boolean }} ctx
 */
function listRequests(paths, { now = Date.now, alive, gameMode }) {
  const t = now();
  let names = [];
  try {
    names = fs.readdirSync(paths.claudeRequests);
  } catch {
    return [];
  }
  const found = [];
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const id = name.slice(0, -5);
    if (!ID_RE.test(id) || isDesktopId(id)) continue;
    try {
      const file = requestFile(paths.claudeRequests, id);
      const stat = fs.statSync(file);
      if (!stat.isFile() || stat.size > REQUEST_FILE_MAX) continue;
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!raw || typeof raw !== 'object') continue;
      const created = createdMs(raw, stat.mtimeMs, t);
      const age = t - created;
      if (age > REQUEST_MAX_AGE_MS) continue;
      found.push({ created, view: toPublic(raw, id, { createdAt: new Date(created).toISOString(), answerable: alive && !gameMode && age <= answerableMs(raw) }) });
    } catch {
      // arquivo sumiu ou está pela metade: pula
    }
  }
  found.sort((a, b) => a.created - b.created);
  return found.slice(0, LIST_MAX).map((f) => f.view);
}

/**
 * Das respostas por índice ([[opção, ...], ...], uma lista por pergunta) tira o mapa { pergunta: rótulo } que o hook confere.
 * Rótulo e pergunta saem do pedido original, sem cortar. null = resposta inválida.
 */
function resolveAnswers(raw, picks) {
  const asked = Array.isArray(raw.perguntas) ? raw.perguntas : [];
  if (!asked.length || !Array.isArray(picks) || picks.length !== asked.length) return null;
  /** @type {Record<string, string>} */
  const map = {};
  for (let i = 0; i < asked.length; i++) {
    const q = asked[i];
    if (!q || typeof q.pergunta !== 'string' || !q.pergunta || Object.prototype.hasOwnProperty.call(map, q.pergunta)) return null;
    const options = Array.isArray(q.opcoes) ? q.opcoes : [];
    const list = picks[i];
    if (!Array.isArray(list) || list.length < 1 || list.length > options.length || (!q.multipla && list.length !== 1)) return null;
    if (new Set(list).size !== list.length || !list.every((n) => Number.isInteger(n) && n >= 0 && n < options.length)) return null;
    const labels = list.map((n) => options[n] && options[n].rotulo);
    // múltipla vira "a, b" e o hook separa por ", ": rótulo vazio ou com ", " não volta inteiro
    if (!labels.every((l) => typeof l === 'string' && l)) return null;
    if (q.multipla && labels.some((l) => l.includes(', '))) return null;
    map[q.pergunta] = labels.join(', ');
  }
  return map;
}

/** Texto da recusa de Permitir num pedido perigoso (o app mostra o dele, este serve a app velho e ao log) */
const SO_NO_PC_TEXT = 'Este pedido só pode ser permitido no PC';
const DECISIONS = { allow: 'permitir', deny: 'negar', terminal: 'terminal', answer: 'responder' };
// plan: o celular só manda "terminal" (ler e aprovar é no PC)
const ALLOWED = { permission: ['allow', 'deny', 'terminal'], question: ['answer', 'terminal'], queue: ['allow', 'deny'], plan: ['terminal'] };

/**
 * POST /api/claude/answer { id, decision, answers? }. Devolve { status, body }.
 *   400 pedido ruim (id, decisão, resposta) · 409 { error: 'sumiu' } pedido que já foi respondido ou terminou · 409 { error: 'indisponivel' } notch fechado ou Modo Jogo
 * @param {{ claudeRequests: string, claudeAnswers: string }} paths
 * @param {any} body
 * @param {{ now?: () => number, alive: boolean, gameMode: boolean }} ctx
 * @returns {{ status: number, body: any, decision?: string }}
 */
function answerRequest(paths, body, { now = Date.now, alive, gameMode }) {
  if (!body || typeof body !== 'object' || typeof body.id !== 'string' || !ID_RE.test(body.id) || isDesktopId(body.id)) return { status: 400, body: { error: 'pedido' } };
  const decision = body.decision;
  if (typeof decision !== 'string' || !Object.prototype.hasOwnProperty.call(DECISIONS, decision)) return { status: 400, body: { error: 'decisao' } };
  const file = requestFile(paths.claudeRequests, body.id);
  /** @type {any} */
  let raw;
  let mtimeMs = 0;
  try {
    mtimeMs = fs.statSync(file).mtimeMs;
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return { status: 409, body: { error: 'sumiu' } };
  }
  if (!raw || typeof raw !== 'object') return { status: 409, body: { error: 'sumiu' } };
  const t = now();
  const age = t - createdMs(raw, mtimeMs, t);
  if (age > REQUEST_MAX_AGE_MS) return { status: 409, body: { error: 'sumiu' } };
  if (!alive || gameMode || age > answerableMs(raw)) return { status: 409, body: { error: 'indisponivel' } };
  const view = toPublic(raw, body.id, { createdAt: '', answerable: true });
  if (!ALLOWED[view.kind].includes(decision)) return { status: 400, body: { error: 'decisao' } };
  // comando perigoso: só o PC permite (segurando o botão); daqui só negar ou mandar o Claude perguntar no terminal
  if (view.danger && decision === 'allow') return { status: 400, body: { error: 'so-no-pc', message: SO_NO_PC_TEXT } };

  /** @type {{ decisao: string, respostas?: Record<string, string> }} */
  const reply = { decisao: DECISIONS[decision] };
  if (decision === 'answer') {
    const map = resolveAnswers(raw, body.answers);
    if (!map) return { status: 400, body: { error: ANSWER_BODY_ERROR } };
    reply.respostas = map;
  }
  try {
    fs.mkdirSync(paths.claudeAnswers, { recursive: true });
    // 'wx': quem respondeu primeiro (notch ou outro aparelho) vale; o hook relê até o arquivo ficar legível
    fs.writeFileSync(requestFile(paths.claudeAnswers, body.id), JSON.stringify(reply), { flag: 'wx' });
  } catch (erro) {
    if (erro && erro.code === 'EEXIST') return { status: 409, body: { error: 'sumiu' } };
    return { status: 500, body: { error: 'interno' } };
  }
  return { status: 200, body: { ok: true }, decision };
}

/**
 * Sessões que acabaram (estado "pronto" com `fim`): id -> { fim (ms), project }. Lê claude\\<id>.json, que o hook grava; pedidos, respostas e
 * o resto da pasta ficam de fora. Só o projeto sai daqui (até 40 caracteres): nunca o resumo, o título nem o prompt da sessão.
 * `cache` guarda o que já foi lido de cada arquivo (por data de modificação e tamanho): sessão que não mudou não é relida a cada volta.
 * @param {{ claude: string }} paths
 * @param {Map<string, { mtimeMs: number, size: number, value: { fim: number, project: string } | null }>} cache
 * @returns {Map<string, { fim: number, project: string }>}
 */
function readFinishedSessions(paths, cache) {
  /** @type {Map<string, { fim: number, project: string }>} */
  const out = new Map();
  let names = [];
  try {
    names = fs.readdirSync(paths.claude);
  } catch {
    cache.clear();
    return out;
  }
  const present = new Set();
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const id = name.slice(0, -5);
    if (!ID_RE.test(id)) continue;
    present.add(id);
    try {
      const file = path.join(paths.claude, name);
      const stat = fs.statSync(file);
      if (!stat.isFile() || stat.size > SESSION_FILE_MAX) continue;
      let entry = cache.get(id);
      if (!entry || entry.mtimeMs !== stat.mtimeMs || entry.size !== stat.size) {
        const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
        const fim = raw && typeof raw === 'object' && raw.estado === 'pronto' ? Date.parse(raw.fim) : NaN;
        entry = { mtimeMs: stat.mtimeMs, size: stat.size, value: Number.isFinite(fim) ? { fim, project: text(raw.projeto, 40) } : null };
        cache.set(id, entry);
      }
      if (entry.value) out.set(id, entry.value);
    } catch {
      // arquivo sumiu ou está pela metade: pula (a próxima volta lê de novo)
      cache.delete(id);
    }
  }
  for (const id of [...cache.keys()]) if (!present.has(id)) cache.delete(id);
  return out;
}

/**
 * Avisa por push o pedido que fica parado: notch aberto, fora do Modo Jogo, pendente há PUSH_AFTER_MS (20 s; 3 s com o marcador celular\\ausente.ativo, o Gustavo longe do PC), um push por pedido.
 * O ttl do push é o que resta do prazo do hook (entre 60 e 540 s).
 * Payload só { t: 'claude', n, p, id?, r? }: nunca ferramenta, alvo, título nem conversa. `r` = id opaco do pedido mais recente esperando (de qualquer tipo): é o destino do toque no aviso. O `id` (opaco, sem texto) vai só quando há UM pedido
 * esperando e ele é de permissão: é o que deixa o celular mostrar Permitir/Negar na própria notificação. Pergunta, ou mais de um pedido, sem `id`:
 * a notificação só abre o app.
 * Modo fino (só com o marcador celular\\fino.ativo, que o host cria com o fino ligado): "Claude terminou" vira push, `{ t: 'done', p, s }` e nada mais (s = 16 hex opacos da sessão; p = projeto, até 40
 * caracteres; nunca o resumo nem texto da sessão), quando uma sessão passa a "pronto" com um `fim` novo; um por sessão a cada 60 s, só com o notch vivo e fora do Modo Jogo.
 * A primeira volta com o marcador só anota o que já tinha acabado (não avisa o passado).
 * "Respondido" (`{ t: 'clear', r }`, só id opaco): quando o pedido que foi avisado sai e NADA está aberto, o aparelho que recebeu o aviso ganha um segundo push, para o aviso da bandeja
 * sumir. Só vai se TODAS valerem: o push do pedido foi aceito pelo servidor de push para esse aparelho; o service worker dele é de nível 3 ou mais; o pedido saiu respondido (por outro
 * aparelho ou no PC; nunca por este aparelho, nem pelo prazo, nem com o notch fechado); o aparelho não consultou a ponte depois do push (com o app aberto ele mesmo fecha o aviso); não há
 * outro pedido aberto. ttl 120, urgência normal, sem repetir. Na dúvida (sem `notice`, sem registro de como saiu) não manda. O log leva só o evento: nunca id nem texto.
 * @param {{ paths: any, pusher: ReturnType<typeof import('./push').createPusher>, store: ReturnType<typeof import('./push').createPushStore>, isAlive: () => boolean, isGameMode: () => boolean, now?: () => number, log?: (msg: string) => void, afterMs?: number }} opcoes
 */
function createClaudeNotifier({ paths, pusher, store, isAlive, isGameMode, now = Date.now, log = () => {}, afterMs = PUSH_AFTER_MS, notice = null }) {
  /** @type {Set<string>} */
  const notified = new Set();
  /** @type {Set<Promise<unknown>>} */
  const inflight = new Set();
  // Modo fino: "terminou" por push
  /** @type {Map<string, { mtimeMs: number, size: number, value: { fim: number, project: string } | null }>} */
  const sessionCache = new Map();
  /** @type {Map<string, number>} sessão -> `fim` (ms) que já foi visto */
  const seenFim = new Map();
  /** @type {Map<string, number>} sessão -> quando saiu o último push dela */
  const lastDone = new Map();
  let armed = false;
  /** @type {Map<string, { at: number, createdAt: number, kind: string, seen: number, shown: string, devices: Map<string, number>, goneAt: number | null }>} pedido avisado -> a quem o aviso chegou (aparelho -> quando); `seen` = a maior idade em que foi visto aberto */
  const pushed = new Map();
  /** O Gustavo está longe do PC: o host mantém o marcador celular\\ausente.ativo com a data renovada (sem renovação há 30 s não vale) */
  function awayFresh() {
    try {
      const stat = fs.statSync(paths.awayOn);
      if (!stat.isFile()) return false;
      const age = now() - stat.mtimeMs;
      return age >= -5000 && age <= AWAY_FRESH_MS;
    } catch {
      return false;
    }
  }
  function clearTick(pending) {
    const t = now();
    for (const [id, entry] of [...pushed]) if (t - entry.at > CLEAR_KEEP_MS) pushed.delete(id);
    const open = new Set(pending.map((r) => r.id));
    for (const [id, entry] of pushed) {
      if (open.has(id)) entry.seen = Math.max(entry.seen, t - entry.createdAt);
      else if (entry.goneAt === null) entry.goneAt = t;
    }
    // algum pedido ainda aberto (de qualquer tipo): espera; o "respondido" sai quando não sobrar nenhum
    if (pending.length > 0 || pushed.size === 0) return;
    const entries = [...pushed].sort((a, b) => a[1].at - b[1].at);
    pushed.clear();
    if (!notice || !isAlive() || typeof pusher.send !== 'function') return;
    // o aviso que está na bandeja de cada aparelho é o do último push que ele recebeu
    /** @type {Map<string, { id: string, entry: (typeof entries)[number][1], at: number }>} */
    const last = new Map();
    for (const [id, entry] of entries) for (const [deviceId, at] of entry.devices) last.set(deviceId, { id, entry, at });
    const subs = store.list();
    for (const [deviceId, shown] of last) {
      const sub = subs.find((s) => s && s.deviceId === deviceId);
      if (!sub || !Number.isInteger(sub.v) || sub.v < CLEAR_LEVEL) continue;
      const left = notice.departure(shown.id);
      if (!left || left.how === 'expired' || left.by === deviceId || (left.how === 'phone' && !left.by)) continue;
      const age = (shown.entry.goneAt ?? t) - shown.entry.createdAt;
      if (!Number.isFinite(age) || age >= hookWaitMs(shown.entry.kind, shown.entry.seen)) continue; // saiu no prazo do hook (ou depois): pode ter sido ele desistindo
      if (notice.seenAt(deviceId) > shown.at) continue;
      const job = pusher
        .send(sub, { t: 'clear', r: shown.entry.shown }, { ttl: CLEAR_TTL_S, urgency: 'normal', retry: false })
        .then((result) => log(result.ok ? 'push de "respondido" enviado' : 'push de "respondido": recusado'))
        .catch(() => log('push de "respondido": erro'))
        .finally(() => inflight.delete(job));
      inflight.add(job);
    }
  }
  function doneTick() {
    if (!fs.existsSync(paths.thinOn)) {
      armed = false;
      seenFim.clear();
      lastDone.clear();
      sessionCache.clear();
      return;
    }
    const finished = readFinishedSessions(paths, sessionCache);
    if (!armed) {
      for (const [id, s] of finished) seenFim.set(id, s.fim);
      armed = true;
      return;
    }
    const t = now();
    for (const id of [...seenFim.keys()]) if (!finished.has(id)) seenFim.delete(id);
    for (const [id, at] of [...lastDone]) if (t - at >= DONE_GAP_MS) lastDone.delete(id);
    for (const [id, s] of finished) {
      if (seenFim.get(id) === s.fim) continue;
      seenFim.set(id, s.fim);
      if (!isAlive() || isGameMode() || !store.list().length) continue;
      if (t - s.fim > DONE_FRESH_MS || s.fim - t > 60 * 1000 || lastDone.has(id)) continue;
      lastDone.set(id, t);
      const key = sessionKey(id, s.fim);
      if (notice) notice.rememberSession(key, id, s.fim); // o toque no aviso volta à sessão por esta chave
      const job = pusher
        .broadcast({ t: 'done', p: s.project, s: key }, { ttl: 300, urgency: 'normal' })
        .then((count) => log(`push de "terminou" enviado a ${count} aparelho(s)`))
        .catch(() => log('push de "terminou": erro'))
        .finally(() => inflight.delete(job));
      inflight.add(job);
    }
  }
  return {
    /** Chamada a cada tick da ponte (1 s) */
    tick() {
      try {
        doneTick();
      } catch {
        log('push de "terminou": erro ao ler as sessões');
      }
      const pending = listRequests(paths, { now, alive: isAlive(), gameMode: isGameMode() });
      const present = new Set(pending.map((r) => r.id));
      for (const id of notified) if (!present.has(id)) notified.delete(id);
      try {
        clearTick(pending);
      } catch {
        log('push de "respondido": erro ao conferir');
      }
      if (!store.list().length) return;
      // a fila ("rodar o próximo?") espera só 90 s e não trava o Claude: aparece no celular, mas sem push
      const blocking = pending.filter((r) => r.answerable && r.kind !== 'queue');
      /** @type {boolean | null} conferido uma vez por volta, só se há pedido por avisar */
      let away = null;
      for (const request of blocking) {
        if (notified.has(request.id)) continue;
        if (away === null) away = awayFresh();
        const waitMs = away ? Math.min(afterMs, AWAY_PUSH_AFTER_MS) : afterMs;
        if (now() - Date.parse(request.createdAt) < waitMs) continue;
        notified.add(request.id);
        /** @type {{ t: string, n: number, p: string, id?: string, r?: string }} */
        const payload = { t: 'claude', n: Math.min(blocking.length, 99), p: text(request.project, 40) };
        // pedido mais recente esperando (a lista vem do mais antigo ao mais novo): é para onde o toque no aviso leva
        payload.r = blocking[blocking.length - 1].id;
        // perigoso ou comando cortado: sem id (a notificação não leva Permitir; só abre o app, onde o aviso aparece)
        if (blocking.length === 1 && request.kind === 'permission' && !request.danger && !request.cut) payload.id = request.id;
        // quem recebeu este aviso (o servidor de push aceitou): é a quem o "respondido" pode ir depois
        const created = Date.parse(request.createdAt);
        const entry = { at: now(), createdAt: created, kind: request.kind, seen: 0, shown: payload.r, devices: new Map(), goneAt: null };
        // longe do PC o hook segura o pedido até 9 min; perto, 5 min: o aviso vale o que resta disso
        const leftS = Math.ceil((created + (away ? HOOK_WAIT_LONG_MS : hookWaitMs(request.kind)) - now()) / 1000);
        const ttl = Math.min(PUSH_TTL_MAX_S, Math.max(PUSH_TTL_MIN_S, Number.isFinite(leftS) ? leftS : PUSH_TTL_MIN_S));
        pushed.set(request.id, entry);
        while (pushed.size > CLEAR_KEEP_MAX) pushed.delete(pushed.keys().next().value);
        const job = pusher
          .broadcast(payload, { ttl, onDelivered: (deviceId) => entry.devices.set(deviceId, now()) })
          .then((count) => log(`push do Claude enviado a ${count} aparelho(s)`))
          .catch(() => log('push do Claude: erro'))
          .finally(() => inflight.delete(job));
        inflight.add(job);
      }
    },
    /** Espera os envios em andamento (teste) */
    async idle() {
      await Promise.all([...inflight]);
    },
  };
}

module.exports = { listRequests, answerRequest, answerableLimitMs, hookWaitMs, resolveAnswers, createClaudeNotifier, toPublic, PUSH_AFTER_MS, AWAY_PUSH_AFTER_MS, ANSWERABLE_MAX_MS, REQUEST_MAX_AGE_MS };
