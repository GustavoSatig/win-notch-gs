// Ver a tela do PC pelo celular (CONTRATOS §9, "Ver a tela do PC"). A ponte NÃO decide nada sozinha: quem autoriza é o host.
// - POST /api/screen/start vira o pedido `screen.start` da API local; o host confere (ajuste ligado, Modo Jogo, tela cheia, anti-cheat, limite),
//   grava <dados>\celular\tela.ativa e responde { sessao, ate, telas, tela }. Só então a ponte abre o capturador (tela.ps1).
// - O capturador (processo à parte, PowerShell 5.1) confere o tela.ativa a cada quadro: apagado, vencido ou de outra sessão = ele para.
// - GET /api/screen/frame pede UM quadro ao capturador (`f <tela> <lado> <qualidade>`) e devolve o JPEG; "igual ao anterior" = 204.
//   Quadro nenhum vai para o disco nem fica na memória depois da resposta; o log nunca tem bytes de imagem.
// - 15 s sem pedido de quadro, prazo vencido ou tela.ativa apagado = sessão encerrada (o host é avisado com `screen.stop` quando o motivo é daqui).
// - Um aparelho por vez: a sessão fica presa ao deviceId de quem abriu (outro aparelho recebe `ocupada`).
// Protocolo do capturador (stdin/stdout): ver o cabeçalho de tela.cs. Log (ponte.log): só "tela: aberta" e "tela: encerrada (motivo)".
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

/** Lado maior e qualidade JPEG pedidos ao capturador. 1280 e não 1600: medido, o capturador passa de 5% de um núcleo a 1600 px e fica abaixo a 1280 (regra do plano); o JPEG também encolhe uns 30% */
const SIDE = 1280;
const QUALITY = 55;
/** A ponte nunca pede quadro com menos de 300 ms do anterior (2 quadros por segundo é o ritmo da PWA) */
const FLOOR_MS = 300;
/** Sem pedido de quadro por tanto tempo, a sessão acaba (aba fechada, celular sem sinal) */
const IDLE_MS = 15 * 1000;
/** Quanto a ponte espera a resposta do capturador a um quadro */
const FRAME_TIMEOUT_MS = 10 * 1000;
const FRAME_MAX = 8 * 1024 * 1024;
const RESPAWN_MAX = 3;
const SESSION_RE = /^[0-9a-f]{16}$/;

/** Erro da resposta do host -> status HTTP e erro da ponte */
const HOST_ERRORS = {
  modulo: [409, 'tela-desligada'], // o ajuste "Deixar o celular ver a tela" está desligado
  jogo: [409, 'jogo'], // Modo Jogo, tela cheia ou anti-cheat
  falhou: [409, 'falhou'], // sem interface no notch ou tela que não existe
  desligada: [409, 'desligada'], // API local desligada em Ajustes › Sobre
  limite: [429, 'limite'], // 6 sessões em 10 min
  velho: [504, 'velho'],
};

const sleepReal = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const int = (value, min, max) => (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null);

/** Capturador de verdade: powershell.exe 5.1, janela escondida, stdin e stdout em pipe, stderr descartado */
function spawnPowerShell({ script, session, dataDir }) {
  const exe = path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return spawn(exe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Sessao', session, '-Dados', dataDir, '-Pai', String(process.pid)], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
}

/**
 * Cliente do protocolo do capturador: manda uma linha, lê uma resposta (etiqueta de 4 bytes + tamanho de 4 bytes + dados).
 * @param {import('child_process').ChildProcess} child
 */
function createCapturer(child) {
  let buf = Buffer.alloc(0);
  /** @type {{ tag: string, data: Buffer }[]} */
  const queue = [];
  /** @type {((m: { tag: string, data: Buffer } | null) => void) | null} */
  let waiter = null;
  let alive = true;
  let broken = false;

  const wake = (message) => {
    if (!waiter) return false;
    const w = waiter;
    waiter = null;
    w(message);
    return true;
  };
  child.stdout?.on('data', (chunk) => {
    if (broken) return;
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 8) {
      const len = buf.readUInt32BE(4);
      if (len > FRAME_MAX) {
        broken = true;
        buf = Buffer.alloc(0);
        kill();
        return;
      }
      if (buf.length < 8 + len) break;
      const message = { tag: buf.toString('ascii', 0, 4), data: buf.subarray(8, 8 + len) };
      buf = buf.subarray(8 + len);
      if (!wake(message)) queue.push(message);
    }
  });
  child.stdout?.on('error', () => {});
  child.stdin?.on('error', () => {}); // EPIPE: o capturador já saiu
  child.on('error', () => {
    alive = false;
    wake(null);
  });
  child.on('exit', () => {
    alive = false;
    wake(null);
  });

  function kill() {
    alive = false;
    try {
      child.stdin?.end();
    } catch {
      // já fechado
    }
    try {
      child.kill();
    } catch {
      // já saiu
    }
    wake(null);
  }

  return {
    get alive() {
      return alive;
    },
    /** @param {string} line */
    send(line) {
      try {
        child.stdin?.write(`${line}\n`);
      } catch {
        // o 'exit' avisa
      }
    },
    /** Próxima resposta; null = o capturador saiu ou não respondeu em `ms` */
    read(ms) {
      const queued = queue.shift();
      if (queued) return Promise.resolve(queued);
      if (!alive) return Promise.resolve(null);
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (waiter === onMessage) waiter = null;
          resolve(null);
        }, ms);
        const onMessage = (message) => {
          clearTimeout(timer);
          resolve(message);
        };
        waiter = onMessage;
      });
    },
    kill,
  };
}

/**
 * @param {{ paths: { dir: string, base: string }, ask: (action: string, value: number | null) => Promise<any>, now?: () => number, log?: (msg: string) => void, isAlive: () => boolean, isGameMode: () => boolean, spawnCapturer?: (opts: { script: string, session: string, dataDir: string }) => import('child_process').ChildProcess, script?: string, floorMs?: number, idleMs?: number, frameTimeoutMs?: number, sleep?: (ms: number) => Promise<void> }} opcoes
 * `spawnCapturer`, `script`, `floorMs`, `idleMs`, `frameTimeoutMs` e `sleep` só os testes trocam.
 */
function createScreen({ paths, ask, now = Date.now, log = () => {}, isAlive, isGameMode, spawnCapturer = spawnPowerShell, script = path.join(__dirname, 'tela.ps1'), floorMs = FLOOR_MS, idleMs = IDLE_MS, frameTimeoutMs = FRAME_TIMEOUT_MS, sleep = sleepReal }) {
  const authFile = path.join(paths.dir, 'tela.ativa');
  /** @type {null | { deviceId: string, id: string, screen: number, screens: number, untilMs: number, cap: ReturnType<typeof createCapturer> | null, respawns: number, inFlight: boolean, lastReq: number, lastEnd: number }} */
  let session = null;
  // start, switch e stop um de cada vez (cada um espera o host)
  let control = Promise.resolve();
  const serial = (fn) => {
    const run = control.then(fn, fn);
    control = run.catch(() => {});
    return run;
  };
  const refuse = (status, error) => ({ status, body: { error } });

  function open(sessionId) {
    const child = spawnCapturer({ script, session: sessionId, dataDir: paths.base });
    return createCapturer(child);
  }

  /** Fecha a sessão daqui (mata o capturador). `tellHost`: pede ao host para cortar também (o tela.ativa some e o chip do notch com ele) */
  function endSession(reason, tellHost) {
    const s = session;
    if (!s) return;
    session = null;
    if (s.cap) s.cap.kill();
    log(`tela: encerrada (${reason})`);
    if (tellHost) void ask('screen.stop', null).catch(() => {});
  }

  /** Pedido ao host -> { ok: true, answer } ou { ok: false, status, error } */
  async function askHost(action, value) {
    if (!isAlive()) return { ok: false, ...refuse(409, 'fechado') };
    const result = await ask(action, value);
    if (result.kind === 'closed') return { ok: false, ...refuse(409, 'fechado') };
    if (result.kind === 'off') return { ok: false, ...refuse(409, 'desligada') };
    if (result.kind === 'timeout') return { ok: false, ...refuse(504, 'sem-resposta') };
    if (result.kind === 'bad') return { ok: false, ...refuse(502, 'host') };
    const { answer } = result;
    if (answer.ok) return { ok: true, answer };
    const mapped = Object.prototype.hasOwnProperty.call(HOST_ERRORS, answer.erro) ? HOST_ERRORS[answer.erro] : null;
    return { ok: false, ...(mapped ? refuse(mapped[0], mapped[1]) : refuse(502, 'host')) };
  }

  /** O que o host respondeu (sessao, ate, telas, tela) conferido campo a campo; null = não bate */
  function parseGrant(result) {
    if (!result || typeof result !== 'object') return null;
    const id = typeof result.sessao === 'string' && SESSION_RE.test(result.sessao) ? result.sessao : null;
    const untilMs = typeof result.ate === 'string' ? Date.parse(result.ate) : NaN;
    const screens = int(result.telas, 1, 4);
    const screen = int(result.tela, 0, 3);
    if (!id || !Number.isFinite(untilMs) || screens === null || screen === null || screen >= screens) return null;
    return { id, untilMs, screens, screen };
  }

  const view = (s) => ({ until: s.untilMs, screens: s.screens, screen: s.screen });

  /** @param {{ id: string }} device @param {unknown} body */
  function parseScreen(body) {
    if (body === undefined || body === null) return 0;
    if (typeof body !== 'object' || Array.isArray(body)) return null;
    const value = /** @type {Record<string, unknown>} */ (body).screen;
    return value === undefined ? 0 : int(value, 0, 3);
  }

  return {
    /** POST /api/screen/start { screen? } -> 200 { until (ms), screens, screen } */
    start(device, body) {
      return serial(async () => {
        const wanted = parseScreen(body);
        if (wanted === null) return refuse(400, 'valor');
        if (session && session.deviceId !== device.id) return refuse(409, 'ocupada');
        if (isGameMode()) return refuse(409, 'jogo');
        const asked = await askHost('screen.start', wanted);
        if (!asked.ok) return { status: asked.status, body: asked.body };
        const grant = parseGrant(asked.answer.resultado);
        if (!grant) {
          void ask('screen.stop', null).catch(() => {});
          return refuse(502, 'host');
        }
        if (session) endSession('nova sessão', false); // "Continuar vendo": a anterior sai e o capturador novo entra
        let cap;
        try {
          cap = open(grant.id);
        } catch {
          void ask('screen.stop', null).catch(() => {});
          return refuse(502, 'captura');
        }
        const t = now();
        session = { deviceId: device.id, id: grant.id, screen: grant.screen, screens: grant.screens, untilMs: grant.untilMs, cap, respawns: 0, inFlight: false, lastReq: t, lastEnd: 0 };
        log('tela: aberta');
        return { status: 200, body: view(session) };
      });
    },

    /** POST /api/screen/switch { screen } -> 200 { until, screens, screen } (o prazo continua o mesmo) */
    switch(device, body) {
      return serial(async () => {
        const wanted = body && typeof body === 'object' && !Array.isArray(body) ? int(/** @type {any} */ (body).screen, 0, 3) : null;
        if (wanted === null) return refuse(400, 'valor');
        if (!session) return refuse(409, 'parada');
        if (session.deviceId !== device.id) return refuse(409, 'ocupada');
        const asked = await askHost('screen.switch', wanted);
        if (!asked.ok) return { status: asked.status, body: asked.body };
        const grant = parseGrant(asked.answer.resultado);
        if (!session || !grant || grant.id !== session.id) return refuse(409, 'parada');
        session.screen = grant.screen;
        session.screens = grant.screens;
        return { status: 200, body: view(session) };
      });
    },

    /** POST /api/screen/stop -> 200 { ok: true } (sem sessão também: parar é idempotente) */
    stop(device) {
      return serial(async () => {
        if (session && session.deviceId !== device.id) return refuse(409, 'ocupada');
        const had = Boolean(session);
        endSession('celular', false);
        if (had || isAlive()) await ask('screen.stop', null).catch(() => {}); // o host apaga o tela.ativa e tira o aviso do notch
        return { status: 200, body: { ok: true } };
      });
    },

    /**
     * GET /api/screen/frame -> { status: 200, jpeg } | { status: 204 } | { status, body } (409 parada/bloqueada/ocupada · 429 ocupado · 502 captura)
     * @returns {Promise<{ status: number, jpeg?: Buffer, body?: object }>}
     */
    async frame(device) {
      const s = session;
      if (!s) return refuse(409, 'parada');
      if (s.deviceId !== device.id) return refuse(409, 'ocupada');
      s.lastReq = now();
      if (now() >= s.untilMs) {
        endSession('prazo', false);
        return refuse(409, 'parada');
      }
      if (isGameMode() || !fs.existsSync(authFile)) {
        endSession('cortada no PC', false); // o host já apagou o tela.ativa (jogo, Parar no notch, anti-cheat...)
        return refuse(409, 'parada');
      }
      if (s.inFlight) return refuse(429, 'ocupado');
      s.inFlight = true;
      try {
        const wait = s.lastEnd + floorMs - now();
        if (wait > 0) await sleep(wait);
        if (session !== s) return refuse(409, 'parada');
        if (!s.cap || !s.cap.alive) {
          if (s.respawns >= RESPAWN_MAX) {
            endSession('capturador caiu', true);
            return refuse(502, 'captura');
          }
          s.respawns++;
          try {
            s.cap = open(s.id);
          } catch {
            return refuse(502, 'captura');
          }
        }
        s.cap.send(`f ${s.screen} ${SIDE} ${QUALITY}`);
        const reply = await s.cap.read(frameTimeoutMs);
        s.lastEnd = now();
        if (session !== s) return refuse(409, 'parada');
        if (!reply) {
          s.cap.kill(); // sem resposta: a próxima consulta abre outro (até RESPAWN_MAX)
          return refuse(502, 'captura');
        }
        if (reply.tag === 'JPEG' && reply.data.length > 0) return { status: 200, jpeg: reply.data };
        if (reply.tag === 'SAME') return { status: 204 };
        if (reply.tag === 'LOCK') return refuse(409, 'bloqueada');
        if (reply.tag === 'STOP') {
          endSession('capturador parou', false); // arquivo apagado, vencido ou Modo Jogo: o host já cortou
          return refuse(409, 'parada');
        }
        return refuse(502, 'captura');
      } finally {
        s.inFlight = false;
      }
    },

    /** Uma volta por segundo (a ponte chama no tick): ociosidade, prazo e tela.ativa apagado */
    tick() {
      const s = session;
      if (!s) return;
      if (now() >= s.untilMs) return endSession('prazo', false);
      if (!fs.existsSync(authFile)) return endSession('cortada no PC', false);
      if (!s.inFlight && now() - s.lastReq > idleMs) endSession('ocioso', true);
    },

    /** A ponte vai sair: mata o capturador (o tela.ativa é do host) */
    shutdown() {
      endSession('ponte saindo', false);
    },

    /** Só para testes e para o estado: há sessão? */
    get active() {
      return session ? { deviceId: session.deviceId, screen: session.screen, untilMs: session.untilMs } : null;
    },
  };
}

module.exports = { createScreen, createCapturer, spawnPowerShell, SIDE, QUALITY, FLOOR_MS, IDLE_MS, FRAME_TIMEOUT_MS, HOST_ERRORS };
