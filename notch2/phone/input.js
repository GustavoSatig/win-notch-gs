// Touchpad e teclado do celular, sem ver a tela (CONTRATOS §9, "Touchpad e teclado do celular"). A ponte NÃO decide nada sozinha: quem autoriza é o host.
// - POST /api/input/start vira o pedido `input.start` da API local; o host confere (ajuste ligado, Modo Jogo, anti-cheat, limite), grava
//   <dados>\celular\entrada.ativa e responde { sessao, ate }. Só então a ponte abre o injetor (entrada.ps1, processo à parte; entrada.cs).
// - POST /api/input { seq, events } manda até 64 eventos (move, click, down/up, scroll, hscroll, text, key) ao injetor, uma linha cada, na ordem; o injetor
//   é quem injeta (SendInput) e quem recusa de novo (anti-cheat, bloqueio, ritmo, mouse ou teclado do PC mexendo).
// - 60 s sem comando, prazo vencido ou entrada.ativa apagado = sessão encerrada. Um aparelho por vez (os outros recebem `ocupada`).
// - O texto digitado NUNCA vai a log nem a disco (só passa pela memória, do corpo da chamada ao stdin do injetor). Log: "toque: aberta", "toque: encerrada (motivo)".
// Protocolo do injetor (stdin/stdout): cabeçalho de entrada.cs; o enquadramento é o mesmo do capturador da tela (createCapturer, de screen.js).
const fs = require('fs');
const path = require('path');
const { createCapturer, spawnPowerShell } = require('./screen');

const SESSION_RE = /^[0-9a-f]{16}$/;
/** Sem comando por tanto tempo a sessão acaba (aba fechada, celular sem sinal) */
const IDLE_MS = 60 * 1000;
const INPUT_TIMEOUT_MS = 4000;
const BATCH_MAX = 64;
const MOVE_MAX = 400;
const WHEEL_MAX = 1200;
const TEXT_MAX = 200;
/** No máximo 250 eventos por segundo (cada evento do lote conta um; movimentos que se somam contam um só) */
const RATE_MAX = 250;
const RATE_WINDOW_MS = 1000;
const BUTTONS = ['l', 'r', 'm'];
/** Lista fixa de teclas do injetor (entrada.cs) */
const KEYS = ['esc', 'tab', 'enter', 'backspace', 'delete', 'up', 'down', 'left', 'right', 'home', 'end', 'pageup', 'pagedown', 'space', 'f5', 'f11', 'alt+tab', 'alt+f4'];
// caractere de controle (menos \n e \t), separadores de linha/parágrafo e substituto sozinho (UTF-16 quebrado)
const BAD_TEXT_RE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
/** Erro da resposta do host -> status HTTP e erro da ponte */
const HOST_ERRORS = {
  modulo: [409, 'toque-desligado'], // o ajuste "Usar o celular como touchpad e teclado" está desligado
  jogo: [409, 'jogo'], // Modo Jogo ou anti-cheat
  falhou: [409, 'falhou'], // sem interface no notch
  desligada: [409, 'desligada'], // API local desligada em Ajustes › Sobre
  limite: [429, 'limite'], // 6 sessões em 10 min
  velho: [504, 'velho'],
};

const refuse = (status, error) => ({ status, body: { error } });
const isInt = (v, min, max) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/**
 * Corpo de POST /api/input -> { lines: linhas para o injetor, weight } ou null (formato ruim).
 * { seq?, events: [{ k: 'm', x, y } | { k: 'c', b } | { k: 'd' | 'u', b: 'l' } | { k: 'w' | 'h', v } | { k: 't', s } | { k: 'key', n }] }.
 * Movimentos seguidos se somam (e voltam a ser partidos em passos de até 400). Campo a mais é ignorado e nunca repassado.
 * @param {unknown} body
 * @returns {{ lines: string[], weight: number } | null}
 */
function parseEvents(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = /** @type {Record<string, unknown>} */ (body);
  if (b.seq !== undefined && !isInt(b.seq, 0, Number.MAX_SAFE_INTEGER)) return null;
  const events = b.events;
  if (!Array.isArray(events) || events.length === 0 || events.length > BATCH_MAX) return null;
  /** @type {string[]} */
  const lines = [];
  let pendX = 0;
  let pendY = 0;
  const flushMove = () => {
    while (pendX !== 0 || pendY !== 0) {
      const dx = Math.max(-MOVE_MAX, Math.min(MOVE_MAX, pendX));
      const dy = Math.max(-MOVE_MAX, Math.min(MOVE_MAX, pendY));
      lines.push(`m ${dx} ${dy}`);
      pendX -= dx;
      pendY -= dy;
    }
  };
  for (const raw of events) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const e = /** @type {Record<string, unknown>} */ (raw);
    switch (e.k) {
      case 'm':
        if (!isInt(e.x, -MOVE_MAX, MOVE_MAX) || !isInt(e.y, -MOVE_MAX, MOVE_MAX)) return null;
        pendX += /** @type {number} */ (e.x);
        pendY += /** @type {number} */ (e.y);
        continue;
      case 'c':
        if (typeof e.b !== 'string' || !BUTTONS.includes(e.b)) return null;
        flushMove();
        lines.push(`c ${e.b}`);
        continue;
      case 'd':
      case 'u':
        if (e.b !== 'l') return null;
        flushMove();
        lines.push(`${e.k} l`);
        continue;
      case 'w':
      case 'h':
        if (!isInt(e.v, -WHEEL_MAX, WHEEL_MAX) || e.v === 0) return null;
        flushMove();
        lines.push(`${e.k} ${e.v}`);
        continue;
      case 't': {
        const s = e.s;
        if (typeof s !== 'string' || s.length === 0 || s.length > TEXT_MAX || BAD_TEXT_RE.test(s)) return null;
        flushMove();
        lines.push(`t ${Buffer.from(s, 'utf8').toString('base64')}`);
        continue;
      }
      case 'key':
        if (typeof e.n !== 'string' || !KEYS.includes(e.n)) return null;
        flushMove();
        lines.push(`k ${e.n}`);
        continue;
      default:
        return null;
    }
  }
  flushMove();
  return { lines, weight: lines.length };
}

/**
 * @param {{ paths: { dir: string, base: string }, ask: (action: string, value: number | null) => Promise<any>, now?: () => number, log?: (msg: string) => void, isAlive: () => boolean, isGameMode: () => boolean, spawnInjector?: (opts: { script: string, session: string, dataDir: string }) => import('child_process').ChildProcess, script?: string, idleMs?: number, inputTimeoutMs?: number }} opcoes
 * `spawnInjector`, `script`, `idleMs` e `inputTimeoutMs` só os testes trocam.
 */
function createInput({ paths, ask, now = Date.now, log = () => {}, isAlive, isGameMode, spawnInjector = spawnPowerShell, script = path.join(__dirname, 'entrada.ps1'), idleMs = IDLE_MS, inputTimeoutMs = INPUT_TIMEOUT_MS }) {
  const authFile = path.join(paths.dir, 'entrada.ativa');
  /** @type {null | { deviceId: string, id: string, untilMs: number, cap: ReturnType<typeof createCapturer>, lastCmd: number, chain: Promise<unknown>, stamps: number[] }} */
  let session = null;
  let control = Promise.resolve();
  const serial = (fn) => {
    const run = control.then(fn, fn);
    control = run.catch(() => {});
    return run;
  };

  /** Fecha a sessão daqui. `tellHost`: pede ao host para cortar também (o entrada.ativa some e o chip do notch com ele) */
  function endSession(reason, tellHost) {
    const s = session;
    if (!s) return;
    session = null;
    s.cap.kill();
    log(`toque: encerrada (${reason})`);
    if (tellHost) void ask('input.stop', null).catch(() => {});
  }

  async function askHost(action) {
    if (!isAlive()) return { ok: false, ...refuse(409, 'fechado') };
    const result = await ask(action, null);
    if (result.kind === 'closed') return { ok: false, ...refuse(409, 'fechado') };
    if (result.kind === 'off') return { ok: false, ...refuse(409, 'desligada') };
    if (result.kind === 'timeout') return { ok: false, ...refuse(504, 'sem-resposta') };
    if (result.kind === 'bad') return { ok: false, ...refuse(502, 'host') };
    const { answer } = result;
    if (answer.ok) return { ok: true, answer };
    const mapped = Object.prototype.hasOwnProperty.call(HOST_ERRORS, answer.erro) ? HOST_ERRORS[answer.erro] : null;
    return { ok: false, ...(mapped ? refuse(mapped[0], mapped[1]) : refuse(502, 'host')) };
  }

  function translate(s, reply) {
    switch (reply.tag) {
      case 'NEGA': {
        const reason = reply.data.toString('ascii');
        if (reason === 'anticheat') return refuse(409, 'jogo');
        if (reason === 'pedido') return refuse(400, 'valor');
        return refuse(502, 'captura');
      }
      case 'LIMI':
        return refuse(429, 'ritmo');
      case 'TRAV':
        return refuse(409, 'bloqueada');
      case 'STOP': {
        // o injetor parou: mouse ou teclado do PC mexeram ("fisico") ou a autorização acabou; com o entrada.ativa ainda lá o host é avisado
        const why = reply.data.toString('ascii');
        endSession(why === 'fisico' ? 'mouse ou teclado do PC' : 'injetor parou', fs.existsSync(authFile));
        return refuse(409, why === 'fisico' ? 'fisico' : 'parada');
      }
      default:
        return refuse(502, 'captura');
    }
  }

  async function sendLines(s, lines) {
    if (session !== s || !s.cap.alive) return session !== s ? refuse(409, 'parada') : refuse(502, 'captura');
    for (const line of lines) {
      s.cap.send(line);
      const reply = await s.cap.readInput(inputTimeoutMs);
      if (session !== s) return refuse(409, 'parada');
      if (!reply) {
        endSession('injetor sem resposta', true);
        return refuse(502, 'captura');
      }
      if (reply.tag !== 'OKAY') return translate(s, reply);
    }
    return { status: 204, body: null };
  }

  return {
    /** POST /api/input/start -> 200 { until (ms) } */
    start(device) {
      return serial(async () => {
        if (session && session.deviceId !== device.id) return refuse(409, 'ocupada');
        if (isGameMode()) return refuse(409, 'jogo');
        const asked = await askHost('input.start');
        if (!asked.ok) return { status: asked.status, body: asked.body };
        const r = asked.answer.resultado;
        const id = r && typeof r.sessao === 'string' && SESSION_RE.test(r.sessao) ? r.sessao : null;
        const untilMs = r && typeof r.ate === 'string' ? Date.parse(r.ate) : NaN;
        if (!id || !Number.isFinite(untilMs)) {
          void ask('input.stop', null).catch(() => {});
          return refuse(502, 'host');
        }
        if (session) endSession('nova sessão', false); // "Continuar": a anterior sai e o injetor novo entra
        let cap;
        try {
          cap = createCapturer(spawnInjector({ script, session: id, dataDir: paths.base }));
        } catch {
          void ask('input.stop', null).catch(() => {});
          return refuse(502, 'captura');
        }
        session = { deviceId: device.id, id, untilMs, cap, lastCmd: now(), chain: Promise.resolve(), stamps: [] };
        log('toque: aberta');
        return { status: 200, body: { until: untilMs } };
      });
    },

    /** POST /api/input/stop -> 200 { ok: true } (sem sessão também: parar é idempotente) */
    stop(device) {
      return serial(async () => {
        if (session && session.deviceId !== device.id) return refuse(409, 'ocupada');
        const had = Boolean(session);
        endSession('celular', false);
        if (had || isAlive()) await ask('input.stop', null).catch(() => {}); // o host apaga o entrada.ativa e tira o aviso do notch
        return { status: 200, body: { ok: true } };
      });
    },

    /**
     * POST /api/input { seq?, events } -> 204. 400 valor · 409 parada, ocupada, fisico, jogo, bloqueada · 429 ritmo · 502 captura.
     * Nada do corpo vai ao log (texto digitado!).
     * @returns {Promise<{ status: number, body: object | null }>}
     */
    async send(device, body) {
      const s = session;
      const parsed = parseEvents(body);
      if (!parsed) return refuse(400, 'valor');
      if (!s) return refuse(409, 'parada');
      if (s.deviceId !== device.id) return refuse(409, 'ocupada');
      if (now() >= s.untilMs) {
        endSession('prazo', false);
        return refuse(409, 'parada');
      }
      if (isGameMode() || !fs.existsSync(authFile)) {
        endSession('cortada no PC', false);
        return refuse(409, 'parada');
      }
      const t = now();
      s.stamps = s.stamps.filter((stamp) => t - stamp < RATE_WINDOW_MS);
      if (s.stamps.length + parsed.weight > RATE_MAX) return refuse(429, 'ritmo'); // recusar não grava: a enxurrada não prolonga o bloqueio
      for (let i = 0; i < parsed.weight; i++) s.stamps.push(t);
      s.lastCmd = t;
      const run = s.chain.then(() => sendLines(s, parsed.lines));
      s.chain = run.catch(() => {});
      return run;
    },

    /** Uma volta por segundo (a ponte chama no tick): ociosidade, prazo e entrada.ativa apagado */
    tick() {
      const s = session;
      if (!s) return;
      if (now() >= s.untilMs) return endSession('prazo', false);
      if (!fs.existsSync(authFile)) return endSession('cortada no PC', false);
      if (now() - s.lastCmd > idleMs) endSession('ocioso', true);
    },

    /** A ponte vai sair: mata o injetor (o entrada.ativa é do host) */
    shutdown() {
      endSession('ponte saindo', false);
    },

    get active() {
      return session ? { deviceId: session.deviceId, untilMs: session.untilMs } : null;
    },
  };
}

module.exports = { createInput, parseEvents, IDLE_MS, RATE_MAX, KEYS, HOST_ERRORS };
