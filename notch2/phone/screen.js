// Ver e controlar a tela do PC pelo celular (CONTRATOS §9, "Ver a tela do PC" e "Controlar a tela do PC"). A ponte NÃO decide nada sozinha: quem autoriza é o host.
// - POST /api/screen/start vira o pedido `screen.start` da API local; o host confere (ajuste ligado, Modo Jogo, tela cheia, anti-cheat, limite),
//   grava <dados>\celular\tela.ativa e responde { sessao, ate, telas, tela }. Só então a ponte abre o capturador (tela.ps1).
// - O capturador (processo à parte, PowerShell 5.1) confere o tela.ativa a cada quadro: apagado, vencido ou de outra sessão = ele para.
// - GET /api/screen/frame pede UM quadro ao capturador (`f <tela> <lado> <qualidade>`) e devolve o JPEG; "igual ao anterior" = 204.
//   Quadro nenhum vai para o disco nem fica na memória depois da resposta; o log nunca tem bytes de imagem.
// - 15 s sem pedido de quadro, prazo vencido ou tela.ativa apagado = sessão encerrada (o host é avisado com `screen.stop` quando o motivo é daqui).
// - Um aparelho por vez: a sessão fica presa ao deviceId de quem abriu (outro aparelho recebe `ocupada`).
// - Controle: toda sessão começa só vendo. POST /api/screen/control { on } vira o pedido `screen.control` (o host confere o ajuste "Deixar o celular controlar a
//   tela", Modo Jogo, tela cheia e anti-cheat e regrava o tela.ativa com controle: true). POST /api/screen/input { kind, ... } vira UMA linha para o capturador
//   (m/c/w/t/k), que é quem injeta (SendInput) e quem recusa de novo (controle, anti-cheat, bloqueio, input local, 30 eventos/s). Aqui a ponte só valida o
//   formato (lista fixa de teclas, coordenadas 0 a 1, texto até 500 caracteres sem caractere de controle) e limita a 30 eventos por segundo.
//   O texto digitado NUNCA vai a log nem a disco (só passa pela memória, do corpo da chamada ao stdin do capturador).
// - GET /api/screen/stream[?save=1] é a mesma captura em fluxo contínuo (CONTRATOS §9): uma resposta só, sem Content-Length, com registros `etiqueta (4 ASCII) | tamanho
//   (uint32 BE) | dados` (JPEG, LOCK, PING, STOP). O ritmo é do screen-pace.js (200 ms de base, igual espaça, comando antecipa, rede lenta desce a escada de qualidade) e a
//   ponte só pede uma captura quando o res.write está livre. O capturador não muda: é a mesma linha `f <tela> <lado> <qualidade>`. Uma corrente por sessão (a nova fecha a
//   anterior com STOP `outra`); corrente aberta conta como atividade e fechada por 15 s encerra a sessão. O /frame continua como plano B.
// Protocolo do capturador (stdin/stdout): ver o cabeçalho de tela.cs. Log (ponte.log): "tela: aberta", "tela: encerrada (motivo)", "tela: fluxo aberto",
// "tela: fluxo fechado (motivo)" e "tela: plano B (quadro a quadro)". Nunca bytes de imagem, sessão ou tela.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { createPace } = require('./screen-pace');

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
/** Controle: no máximo 30 eventos por segundo (cada tecla repetida conta uma vez), texto de até 500 caracteres, lista fixa de teclas */
const INPUT_RATE_MAX = 30;
const INPUT_RATE_WINDOW_MS = 1000;
const TEXT_MAX = 500;
const WHEEL_MAX = 1200;
const REPEAT_MAX = 30;
const SIMPLE_KEYS = ['enter', 'backspace', 'tab', 'esc', 'up', 'down', 'left', 'right', 'win', 'delete', 'home', 'end', 'pageup', 'pagedown', 'space', 'f5', 'f11'];
/** Combinações (um SendInput só, modificador solto no fim; sem repetir; sem Win+qualquer coisa nem Ctrl+Alt+Del). Mesma lista no capturador (tela.cs) e na interface (screen-logic.ts) */
const COMBO_KEYS = ['shift+tab', 'alt+tab', 'alt+f4', 'ctrl+a', 'ctrl+c', 'ctrl+v', 'ctrl+x', 'ctrl+z', 'ctrl+y', 'ctrl+f', 'ctrl+s', 'ctrl+w', 'ctrl+t', 'ctrl+l'];
const KEYS = [...SIMPLE_KEYS, ...COMBO_KEYS];
/** Lote: de 1 a 32 comandos por pedido */
const BATCH_MAX = 32;
const FRACTION = 10000;
/** Quanto a ponte espera o capturador responder a uma linha de controle (digitar 500 caracteres leva uns 300 ms) */
const INPUT_TIMEOUT_MS = 4000;
// caractere de controle (C0, DEL e C1), separadores de linha/parágrafo e substituto sozinho (UTF-16 quebrado)
const BAD_TEXT_RE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
/** Etiquetas de resposta do capturador a uma linha de controle (as de quadro são JPEG, SAME, LOCK e ERRO; STOP vale para as duas) */
const INPUT_TAGS = new Set(['OKAY', 'NEGA', 'PAUS', 'LIMI', 'TRAV']);
/** Zoom nítido: com um recorte pedido, a cada tanto sai o quadro inteiro pequeno (o fundo sob o recorte); no máximo 10 mudanças de vista por segundo */
const BASE_EVERY_MS = 3000;
const BASE_SIDE = 640;
const BASE_QUALITY = 40;
const VIEW_RATE_MAX = 10;
const VIEW_RATE_WINDOW_MS = 1000;
/** Menor recorte: 5% da tela em cada lado (o capturador recusa abaixo disso) */
const VIEW_MIN = 0.05;
/** Corrente de quadros: sem registro por tanto tempo, a ponte manda um PING (a corrente parada não parece morta) */
const PING_MS = 5 * 1000;
/** Motivo do STOP da corrente por motivo de fim da sessão (o que não está aqui vira `parada`) */
const STOP_FOR = { prazo: 'tempo', 'capturador caiu': 'captura' };
/** Erros seguidos do capturador (ERRO) que fecham a corrente */
const STREAM_ERRORS_MAX = 3;

/** Erro da resposta do host -> status HTTP e erro da ponte */
const HOST_ERRORS = {
  modulo: [409, 'tela-desligada'], // o ajuste "Deixar o celular ver a tela" está desligado
  jogo: [409, 'jogo'], // Modo Jogo, tela cheia ou anti-cheat
  controle: [409, 'controle-desligado'], // o ajuste "Deixar o celular controlar a tela" está desligado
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
  let alive = true;
  let broken = false;
  // Duas filas de resposta, cada uma com no máximo um leitor: a dos quadros (JPEG, SAME, LOCK, ERRO) e a do controle (OKAY, NEGA, PAUS, LIMI, TRAV).
  // O capturador responde uma linha de cada vez, na ordem; STOP (ele vai sair) vale para as duas.
  const makeChannel = () => {
    /** @type {{ tag: string, data: Buffer }[]} */
    const queue = [];
    /** @type {((m: { tag: string, data: Buffer } | null) => void) | null} */
    let waiter = null;
    return {
      queue,
      get waiter() {
        return waiter;
      },
      set waiter(w) {
        waiter = w;
      },
      wake(message) {
        if (!waiter) return false;
        const w = waiter;
        waiter = null;
        w(message);
        return true;
      },
    };
  };
  const frames = makeChannel();
  const inputs = makeChannel();
  const wake = (message) => {
    frames.wake(message);
    inputs.wake(message);
  };
  const deliver = (message) => {
    if (message.tag === 'STOP') {
      // as duas filas veem o STOP (quem espera acorda; quem não espera o encontra ao ler)
      if (!frames.wake(message)) frames.queue.push(message);
      if (!inputs.wake(message)) inputs.queue.push(message);
      return;
    }
    const channel = INPUT_TAGS.has(message.tag) ? inputs : frames;
    if (!channel.wake(message)) channel.queue.push(message);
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
      deliver(message);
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

  function readFrom(channel, ms) {
    const queued = channel.queue.shift();
    if (queued) return Promise.resolve(queued);
    if (!alive) return Promise.resolve(null);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (channel.waiter === onMessage) channel.waiter = null;
        resolve(null);
      }, ms);
      const onMessage = (message) => {
        clearTimeout(timer);
        resolve(message);
      };
      channel.waiter = onMessage;
    });
  }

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
    /** Próxima resposta de quadro; null = o capturador saiu ou não respondeu em `ms` */
    read(ms) {
      return readFrom(frames, ms);
    },
    /** Próxima resposta de controle (OKAY, NEGA, PAUS, LIMI, TRAV ou STOP); null = o capturador saiu ou não respondeu em `ms` */
    readInput(ms) {
      return readFrom(inputs, ms);
    },
    kill,
  };
}

/**
 * Corpo de POST /api/screen/view: { full: true } (quadro inteiro) ou { x, y, w, h } em frações de 0 a 1 da tela. Devolve { region: null } ou { region: { x, y, w, h } } em inteiros de 0 a 10000; inválido = null
 * @returns {{ region: null | { x: number, y: number, w: number, h: number } } | null}
 */
function parseView(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = /** @type {Record<string, unknown>} */ (body);
  if (b.full === true) return Object.keys(b).length === 1 ? { region: null } : null;
  const keys = Object.keys(b);
  if (keys.length !== 4 || !['x', 'y', 'w', 'h'].every((k) => keys.includes(k))) return null;
  const nums = [b.x, b.y, b.w, b.h];
  if (!nums.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1)) return null;
  const [x, y, w, h] = /** @type {number[]} */ (nums);
  if (w < VIEW_MIN - 1e-9 || h < VIEW_MIN - 1e-9 || x + w > 1 + 1e-6 || y + h > 1 + 1e-6) return null;
  const region = {
    w: Math.max(FRACTION * VIEW_MIN, Math.round(w * FRACTION)),
    h: Math.max(FRACTION * VIEW_MIN, Math.round(h * FRACTION)),
    x: Math.round(x * FRACTION),
    y: Math.round(y * FRACTION),
  };
  region.x = Math.min(region.x, FRACTION - region.w); // o arredondamento nunca passa da borda
  region.y = Math.min(region.y, FRACTION - region.h);
  return { region };
}

/** x ou y de 0 a 1 -> 0 a 10000 (inteiro); fora disso = null */
const fraction = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 ? Math.round(v * FRACTION) : null);

/**
 * Corpo de POST /api/screen/input -> { lines: linhas para o capturador (m/c/w/t/k), weight: quantos eventos conta } ou null (formato ruim).
 * move { x, y } · click { x?, y?, button?: 'left'|'right' } · scroll { dy, x?, y? } · text { text } · key { key, repeat? }.
 * x e y são fração do quadro (0 a 1) e vêm juntos ou nenhum; com eles o ponteiro vai antes (linha `m`). Campo a mais é ignorado e nunca repassado.
 * Em lote: { events: [comando, ...] } (1 a 32 comandos, cada um no formato acima; sem `kind` no mesmo corpo). Devolve também `groups` = quantas linhas cada comando gera
 * (o `done` da resposta conta comandos, não linhas). O peso do lote é a soma e não pode passar de 30 (nunca caberia no ritmo): formato ruim, 400.
 * @param {unknown} body
 * @returns {{ lines: string[], weight: number, groups?: number[] } | null}
 */
function parseInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const batch = /** @type {Record<string, unknown>} */ (body);
  if (batch.events === undefined) return parseOne(body);
  if (batch.kind !== undefined || !Array.isArray(batch.events) || batch.events.length < 1 || batch.events.length > BATCH_MAX) return null;
  const lines = [];
  const groups = [];
  let weight = 0;
  for (const event of batch.events) {
    if (event && typeof event === 'object' && !Array.isArray(event) && /** @type {Record<string, unknown>} */ (event).events !== undefined) return null; // sem lote dentro de lote
    const one = parseOne(event);
    if (!one) return null;
    lines.push(...one.lines);
    groups.push(one.lines.length);
    weight += one.weight;
  }
  if (weight > INPUT_RATE_MAX) return null;
  return { lines, weight, groups };
}

/** Um comando só (formato de parseInput sem `events`) */
function parseOne(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = /** @type {Record<string, unknown>} */ (body);
  const hasX = b.x !== undefined;
  const hasY = b.y !== undefined;
  if (hasX !== hasY) return null;
  let move = null;
  if (hasX) {
    const x = fraction(b.x);
    const y = fraction(b.y);
    if (x === null || y === null) return null;
    move = `m ${x} ${y}`;
  }
  switch (b.kind) {
    case 'move':
      return move ? { lines: [move], weight: 1 } : null;
    case 'click': {
      if (b.button !== undefined && b.button !== 'left' && b.button !== 'right') return null;
      const click = `c ${b.button === 'right' ? 'r' : 'l'}`;
      return move ? { lines: [move, click], weight: 2 } : { lines: [click], weight: 1 };
    }
    case 'scroll': {
      const dy = b.dy;
      if (typeof dy !== 'number' || !Number.isInteger(dy) || dy === 0 || dy < -WHEEL_MAX || dy > WHEEL_MAX) return null;
      return move ? { lines: [move, `w ${dy}`], weight: 2 } : { lines: [`w ${dy}`], weight: 1 };
    }
    case 'text': {
      if (hasX) return null;
      const text = b.text;
      if (typeof text !== 'string' || text.length === 0 || text.length > TEXT_MAX * 2 || BAD_TEXT_RE.test(text)) return null;
      if ([...text].length > TEXT_MAX) return null;
      return { lines: [`t ${Buffer.from(text, 'utf8').toString('base64')}`], weight: 1 };
    }
    case 'key': {
      if (hasX || typeof b.key !== 'string' || !KEYS.includes(b.key)) return null;
      let repeat = 1;
      if (b.repeat !== undefined) {
        if (COMBO_KEYS.includes(b.key)) return null; // combinação não repete
        if (typeof b.repeat !== 'number' || !Number.isInteger(b.repeat) || b.repeat < 1 || b.repeat > REPEAT_MAX) return null;
        repeat = b.repeat;
      }
      return { lines: [repeat > 1 ? `k ${b.key} ${repeat}` : `k ${b.key}`], weight: repeat };
    }
    default:
      return null;
  }
}

/**
 * @param {{ paths: { dir: string, base: string }, ask: (action: string, value: number | null) => Promise<any>, now?: () => number, log?: (msg: string) => void, isAlive: () => boolean, isGameMode: () => boolean, spawnCapturer?: (opts: { script: string, session: string, dataDir: string }) => import('child_process').ChildProcess, script?: string, floorMs?: number, idleMs?: number, frameTimeoutMs?: number, inputTimeoutMs?: number, sleep?: (ms: number) => Promise<void> }} opcoes
 * `spawnCapturer`, `script`, `floorMs`, `idleMs`, `frameTimeoutMs`, `inputTimeoutMs`, `sleep`, `paceOptions` (números do screen-pace.js) e `pingMs` só os testes trocam.
 */
function createScreen({ paths, ask, now = Date.now, log = () => {}, isAlive, isGameMode, spawnCapturer = spawnPowerShell, script = path.join(__dirname, 'tela.ps1'), floorMs = FLOOR_MS, idleMs = IDLE_MS, frameTimeoutMs = FRAME_TIMEOUT_MS, inputTimeoutMs = INPUT_TIMEOUT_MS, sleep = sleepReal, paceOptions = {}, pingMs = PING_MS, baseEveryMs = BASE_EVERY_MS }) {
  const authFile = path.join(paths.dir, 'tela.ativa');
  /** @type {null | { deviceId: string, id: string, screen: number, screens: number, control: boolean, untilMs: number, cap: ReturnType<typeof createCapturer> | null, respawns: number, inFlight: boolean, lastReq: number, lastEnd: number, inputChain: Promise<unknown>, inputStamps: number[], stream: ReturnType<typeof runStream> | null, hadStream: boolean, fallbackLogged: boolean, view: null | { x: number, y: number, w: number, h: number }, viewStamps: number[] }} */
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

  /** O capturador respondeu STOP. O capturador também confere o prazo: se ele venceu no meio do pedido, o motivo é o prazo (o celular mostra "acabou o tempo"), não "parada" */
  function endByCapturerStop(s, tellHost) {
    if (now() >= s.untilMs) return endSession('prazo', false);
    endSession('capturador parou', tellHost);
  }

  /** Fecha a sessão daqui (mata o capturador). `tellHost`: pede ao host para cortar também (o tela.ativa some e o chip do notch com ele). `stopTag`: motivo do STOP da corrente (padrão: pelo motivo da sessão) */
  function endSession(reason, tellHost, stopTag) {
    const s = session;
    if (!s) return;
    session = null;
    if (s.stream) s.stream.close(stopTag || STOP_FOR[reason] || 'parada', true);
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

  /** O que o host respondeu (sessao, ate, telas, tela, controle) conferido campo a campo; null = não bate. Sem `controle` = só vendo */
  function parseGrant(result) {
    if (!result || typeof result !== 'object') return null;
    const id = typeof result.sessao === 'string' && SESSION_RE.test(result.sessao) ? result.sessao : null;
    const untilMs = typeof result.ate === 'string' ? Date.parse(result.ate) : NaN;
    const screens = int(result.telas, 1, 4);
    const screen = int(result.tela, 0, 3);
    if (!id || !Number.isFinite(untilMs) || screens === null || screen === null || screen >= screens) return null;
    return { id, untilMs, screens, screen, control: result.controle === true };
  }

  /** Resposta do capturador a uma linha de controle (que não seja OKAY) -> resposta HTTP */
  function translateInput(s, reply) {
    switch (reply.tag) {
      case 'NEGA': {
        const reason = reply.data.toString('ascii');
        if (reason === 'controle') {
          s.control = false; // o tela.ativa diz que o controle acabou (ajuste desligado, Parar...): a ponte para de repassar
          return refuse(409, 'controle-desligado');
        }
        if (reason === 'anticheat') return refuse(409, 'jogo');
        if (reason === 'pedido') return refuse(400, 'valor');
        return refuse(502, 'captura');
      }
      case 'PAUS': {
        const ms = Number.parseInt(reply.data.toString('ascii'), 10);
        return { status: 409, body: { error: 'pausado', ms: Number.isFinite(ms) ? Math.max(0, Math.min(3000, ms)) : 3000 } };
      }
      case 'LIMI':
        return refuse(429, 'ritmo');
      case 'TRAV':
        return refuse(409, 'bloqueada');
      case 'STOP':
        // o capturador parou: com o tela.ativa ainda lá o host não cortou (ele que decidiu sair), então o host é avisado
        endByCapturerStop(s, fs.existsSync(authFile));
        return refuse(409, 'parada');
      default:
        return refuse(502, 'captura');
    }
  }

  /** Manda as linhas de controle ao capturador, uma de cada vez, e para na primeira resposta que não for OKAY */
  async function sendInput(s, lines, groups) {
    /** Lote: o erro leva `done` (quantos comandos já foram feitos antes dele) */
    const fail = (result, done) => (groups ? { status: result.status, body: { ...result.body, done } } : result);
    const cap = s.cap;
    if (session !== s || !cap || !cap.alive) return fail(session !== s ? refuse(409, 'parada') : refuse(502, 'captura'), 0);
    let done = 0; // comandos completos (lote)
    let left = groups ? groups[0] : 0; // linhas que faltam para fechar o comando atual
    for (const line of lines) {
      cap.send(line);
      const reply = await cap.readInput(inputTimeoutMs);
      if (session !== s) return fail(refuse(409, 'parada'), done);
      if (!reply) {
        cap.kill(); // não respondeu: a próxima consulta de quadro abre outro (até RESPAWN_MAX)
        return fail(refuse(502, 'captura'), done);
      }
      if (reply.tag !== 'OKAY') return fail(translateInput(s, reply), done);
      if (groups && --left === 0) {
        done++;
        left = groups[done] || 0;
      }
    }
    if (s.stream) s.stream.poke(); // o comando mexeu na tela: a próxima captura sai logo
    return { status: 200, body: groups ? { ok: true, done } : { ok: true } };
  }

  const view = (s) => ({ until: s.untilMs, screens: s.screens, screen: s.screen, control: s.control });

  /** Registro da corrente: etiqueta de 4 bytes + tamanho de 4 bytes (big-endian) + dados */
  function record(tag, data) {
    const body = data || Buffer.alloc(0);
    const head = Buffer.alloc(8);
    head.write(tag, 0, 'ascii');
    head.writeUInt32BE(body.length, 4);
    return Buffer.concat([head, body]);
  }

  /**
   * A corrente de quadros de uma sessão (GET /api/screen/stream). Um laço pede uma captura de cada vez ao capturador, no ritmo do screen-pace.js, e só quando o
   * `res.write` está livre; o quadro vai como registro JPEG. Fecha por conta própria quando o celular sai, o res fica sem escoar por `idleMs`, a sessão acaba
   * ou outra corrente a substitui (STOP `outra`). Nada de imagem fica guardado: o quadro só passa pela memória até o write.
   * @param {NonNullable<typeof session>} s @param {import('http').ServerResponse} res @param {boolean} save
   */
  function runStream(s, res, save) {
    if (s.stream) s.stream.close('outra', true);
    const pace = createPace({ ...paceOptions, save });
    let closed = false;
    let lastWrite = now();
    let lastKind = '';
    let errors = 0;
    /** hora do último quadro inteiro pequeno mandado por baixo do recorte */
    let lastBase = 0;
    let hadView = false;
    /** @type {null | (() => void)} */
    let wakeSleep = null;
    /** @type {null | (() => void)} */
    let wakeDrain = null;

    const write = (buffer, cb) => {
      lastWrite = now();
      try {
        return res.write(buffer, cb);
      } catch {
        return false; // já fechada: o 'close' avisa
      }
    };
    const pingTimer = setInterval(() => {
      if (!closed && now() - lastWrite >= pingMs && !res.writableNeedDrain) write(record('PING'));
    }, Math.max(20, Math.floor(pingMs / 4)));
    pingTimer.unref();

    /** `stop`: a ponte fecha e avisa com um STOP (reason = motivo do contrato); sem ele é o celular que saiu ou a rede que não escoou (a resposta só é cortada) */
    function close(reason, stop) {
      if (closed) return;
      closed = true;
      clearInterval(pingTimer);
      if (s.stream === st) s.stream = null;
      s.lastReq = now(); // fechada, os 15 s de ociosidade começam daqui
      try {
        if (stop) {
          res.write(record('STOP', Buffer.from(reason, 'ascii')));
          res.end();
        } else res.destroy();
      } catch {
        // já fechada
      }
      log(`tela: fluxo fechado (${reason})`);
      if (wakeSleep) wakeSleep();
      if (wakeDrain) wakeDrain();
    }
    const st = {
      close,
      /** Um comando de controle foi aceito: a próxima captura sai logo */
      poke() {
        pace.input(now());
        if (wakeSleep) wakeSleep();
      },
    };
    s.stream = st;
    s.hadStream = true;
    s.lastReq = now();
    res.on('close', () => close('celular', false));
    res.on('error', () => {});
    log('tela: fluxo aberto');
    write(record('PING')); // avisa de cara que a corrente está viva (o celular desiste do fluxo se nem isto chegar em 3 s)

    /** Espera a hora da próxima captura (acorda antes se um comando antecipar ou a corrente fechar) */
    const untilDue = () =>
      new Promise((resolve) => {
        let timer;
        const check = () => {
          clearTimeout(timer);
          const ms = pace.wait(now());
          if (closed || ms <= 0) {
            wakeSleep = null;
            return resolve(undefined);
          }
          timer = setTimeout(check, ms);
        };
        wakeSleep = check;
        check();
      });
    /** Espera o res esvaziar; false = passou `idleMs` sem escoar ou a corrente fechou */
    const untilDrained = () =>
      new Promise((resolve) => {
        if (!res.writableNeedDrain) return resolve(true);
        const done = (ok) => {
          clearTimeout(timer);
          res.off('drain', onDrain);
          wakeDrain = null;
          resolve(ok);
        };
        const onDrain = () => done(true);
        const timer = setTimeout(() => done(false), idleMs);
        wakeDrain = () => done(false);
        res.once('drain', onDrain);
      });

    void (async () => {
      while (!closed && session === s) {
        await untilDue();
        if (closed || session !== s) break;
        if (res.writableNeedDrain) {
          if (!(await untilDrained())) {
            close('rede', false);
            break;
          }
          continue;
        }
        if (s.inFlight) {
          await sleepReal(25); // um /frame (plano B) ou a corrente anterior ainda espera o capturador
          continue;
        }
        s.lastReq = now();
        if (now() >= s.untilMs) return void endSession('prazo', false);
        if (isGameMode()) return void endSession('cortada no PC', false, 'jogo');
        if (!fs.existsSync(authFile)) return void endSession('cortada no PC', false);
        if (!s.cap || !s.cap.alive) {
          if (s.respawns >= RESPAWN_MAX) return void endSession('capturador caiu', true);
          s.respawns++;
          try {
            s.cap = open(s.id);
          } catch {
            return void endSession('capturador caiu', true);
          }
        }
        const cap = s.cap;
        const { side, quality } = pace.params();
        s.inFlight = true; // o capturador é desta captura até a resposta (o /frame e a próxima corrente esperam)
        let reply;
        const t0 = now();
        // zoom nítido: o recorte vai no ritmo normal; de tempos em tempos o quadro inteiro pequeno (fora do ritmo, só para o fundo não ficar velho)
        const region = s.view;
        if (region && !hadView) lastBase = t0; // o quadro inteiro de antes ainda vale: o primeiro de baixo sai daqui a baseEveryMs
        hadView = Boolean(region);
        const base = Boolean(region) && t0 - lastBase >= baseEveryMs;
        try {
          if (base) {
            lastBase = t0;
            cap.send(`f ${s.screen} ${BASE_SIDE} ${BASE_QUALITY}`);
          } else {
            pace.started(t0);
            cap.send(region ? `f ${s.screen} ${side} ${quality} ${region.x} ${region.y} ${region.w} ${region.h}` : `f ${s.screen} ${side} ${quality}`);
          }
          reply = await cap.read(frameTimeoutMs);
        } finally {
          s.inFlight = false;
        }
        const t1 = now();
        s.lastEnd = t1;
        if (closed || session !== s) break;
        if (!reply) {
          cap.kill(); // mudo: a volta seguinte abre outro (até RESPAWN_MAX)
          continue;
        }
        // o quadro inteiro pequeno por baixo do recorte não mexe no ritmo (o que manda nele é o recorte)
        const captured = (changed) => {
          if (!base) pace.captured(t1, { changed, captureMs: t1 - t0 });
        };
        if ((reply.tag === 'JPEG' || reply.tag === 'JPGR') && reply.data.length > (reply.tag === 'JPGR' ? 8 : 0)) {
          errors = 0;
          lastKind = 'jpeg';
          captured(true);
          const sentAt = now();
          write(record(reply.tag, reply.data), () => {
            if (!closed && !base) pace.sent(now() - sentAt);
          });
        } else if (reply.tag === 'SAME') {
          errors = 0;
          captured(false);
        } else if (reply.tag === 'LOCK') {
          errors = 0;
          captured(false);
          if (lastKind !== 'lock') {
            lastKind = 'lock';
            write(record('LOCK'));
          }
        } else if (reply.tag === 'STOP') {
          return void endByCapturerStop(s, false); // arquivo apagado, vencido ou Modo Jogo: o host já cortou
        } else {
          captured(false);
          if (++errors >= STREAM_ERRORS_MAX) {
            close('captura', true);
            break;
          }
        }
      }
    })().catch(() => close('captura', true));
    return st;
  }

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
        session = { deviceId: device.id, id: grant.id, screen: grant.screen, screens: grant.screens, control: false, untilMs: grant.untilMs, cap, respawns: 0, inFlight: false, lastReq: t, lastEnd: 0, inputChain: Promise.resolve(), inputStamps: [], stream: null, hadStream: false, fallbackLogged: false, view: null, viewStamps: [] };   // toda sessão começa só vendo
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
        session.control = grant.control;
        session.view = null; // outra tela: o recorte de antes não vale
        return { status: 200, body: view(session) };
      });
    },

    /** POST /api/screen/control { on: boolean } -> 200 { until, screens, screen, control }: liga ou desliga o controle (o host decide e regrava o tela.ativa) */
    control(device, body) {
      return serial(async () => {
        const on = body && typeof body === 'object' && !Array.isArray(body) ? /** @type {any} */ (body).on : undefined;
        if (typeof on !== 'boolean') return refuse(400, 'valor');
        if (!session) return refuse(409, 'parada');
        if (session.deviceId !== device.id) return refuse(409, 'ocupada');
        const asked = await askHost('screen.control', on ? 1 : 0);
        if (!asked.ok) {
          if (!on && session) session.control = false; // desligar nunca fica preso: o capturador só obedece ao que o tela.ativa diz
          return { status: asked.status, body: asked.body };
        }
        const grant = parseGrant(asked.answer.resultado);
        if (!session || !grant || grant.id !== session.id) return refuse(409, 'parada');
        session.control = grant.control;
        return { status: 200, body: view(session) };
      });
    },

    /** POST /api/screen/renew -> 200 { until, screens, screen, control }: o "Continuar" aos 30 s do fim. O host regrava o tela.ativa com o prazo novo (mesma sessão) e a ponte só atualiza o prazo: a imagem e o capturador continuam */
    renew(device) {
      return serial(async () => {
        if (!session) return refuse(409, 'parada');
        if (session.deviceId !== device.id) return refuse(409, 'ocupada');
        const asked = await askHost('screen.renew', null);
        if (!asked.ok) return { status: asked.status, body: asked.body };
        const grant = parseGrant(asked.answer.resultado);
        if (!session || !grant || grant.id !== session.id) return refuse(409, 'parada');
        session.untilMs = grant.untilMs;
        session.control = grant.control;
        log('tela: renovada');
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
      // com a corrente aberta o capturador é dela (uma linha de cada vez): quem cai para o plano B fecha a corrente antes e tenta de novo
      if (s.inFlight || s.stream) return refuse(429, 'ocupado');
      if (s.hadStream && !s.fallbackLogged) {
        s.fallbackLogged = true;
        log('tela: plano B (quadro a quadro)');
      }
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
          endByCapturerStop(s, false); // arquivo apagado, vencido ou Modo Jogo: o host já cortou
          return refuse(409, 'parada');
        }
        return refuse(502, 'captura');
      } finally {
        s.inFlight = false;
      }
    },

    /**
     * GET /api/screen/stream[?save=1]: antes de começar as recusas são as do /frame (409 parada/ocupada). Com a sessão certa devolve { status: 200, attach(res) }:
     * a rota escreve os cabeçalhos (200, application/vnd.notch.frames, sem Content-Length) e entrega o `res`; dali em diante a corrente é desta camada.
     * @returns {{ status: number, body?: object, attach?: (res: import('http').ServerResponse) => void }}
     */
    stream(device, { save = false } = {}) {
      const s = session;
      if (!s) return refuse(409, 'parada');
      if (s.deviceId !== device.id) return refuse(409, 'ocupada');
      s.lastReq = now();
      if (now() >= s.untilMs) {
        endSession('prazo', false);
        return refuse(409, 'parada');
      }
      if (isGameMode() || !fs.existsSync(authFile)) {
        endSession('cortada no PC', false);
        return refuse(409, 'parada');
      }
      return { status: 200, attach: (res) => runStream(s, res, save) };
    },

    /**
     * POST /api/screen/view { x, y, w, h } (frações de 0 a 1) | { full: true } -> 204. O recorte que a corrente manda em alta resolução (zoom nítido); vale o último, até 10 por segundo.
     * 400 valor · 409 parada, ocupada, jogo · 429 ritmo. O valor nunca vai ao log.
     * @returns {{ status: number, body?: object }}
     */
    view(device, body) {
      const s = session;
      const parsed = parseView(body);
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
      s.viewStamps = s.viewStamps.filter((stamp) => t - stamp < VIEW_RATE_WINDOW_MS);
      if (s.viewStamps.length >= VIEW_RATE_MAX) return refuse(429, 'ritmo');
      s.viewStamps.push(t);
      s.lastReq = t;
      s.view = parsed.region;
      if (s.stream) s.stream.poke(); // a próxima captura sai logo, já com a vista nova
      return { status: 204 };
    },

    /**
     * POST /api/screen/input { kind: 'move'|'click'|'scroll'|'text'|'key', ... } -> 200 { ok: true }. Em lote { events: [comando, ...] } (1 a 32) -> 200 { ok: true, done }
     * ou o mesmo erro com `done` (comandos feitos antes dele); para no primeiro que não for OKAY.
     * 400 valor (formato) · 409 parada, ocupada, controle-desligado, jogo, bloqueada, pausado ({ ms }) · 429 ritmo · 502 captura.
     * Nada do corpo vai ao log; o texto só passa pela memória até o stdin do capturador.
     * @returns {Promise<{ status: number, body: object }>}
     */
    async input(device, body) {
      const s = session;
      const parsed = parseInput(body);
      if (!parsed) return refuse(400, 'valor');
      // lote: toda recusa antes de começar diz `done: 0`
      const no = (status, error) => (parsed.groups ? { status, body: { error, done: 0 } } : refuse(status, error));
      if (!s) return no(409, 'parada');
      if (s.deviceId !== device.id) return no(409, 'ocupada');
      if (now() >= s.untilMs) {
        endSession('prazo', false);
        return no(409, 'parada');
      }
      if (isGameMode() || !fs.existsSync(authFile)) {
        endSession('cortada no PC', false);
        return no(409, 'parada');
      }
      if (!s.control) return no(409, 'controle-desligado');
      // 30 eventos por segundo (recusar não grava: a enxurrada não prolonga o bloqueio)
      const t = now();
      s.inputStamps = s.inputStamps.filter((stamp) => t - stamp < INPUT_RATE_WINDOW_MS);
      if (s.inputStamps.length + parsed.weight > INPUT_RATE_MAX) return no(429, 'ritmo');
      for (let i = 0; i < parsed.weight; i++) s.inputStamps.push(t);
      // um de cada vez, na ordem em que chegaram (mover antes de clicar)
      const run = s.inputChain.then(() => sendInput(s, parsed.lines, parsed.groups));
      s.inputChain = run.catch(() => {});
      return run;
    },

    /** Uma volta por segundo (a ponte chama no tick): ociosidade, prazo e tela.ativa apagado */
    tick() {
      const s = session;
      if (!s) return;
      if (now() >= s.untilMs) return endSession('prazo', false);
      if (!fs.existsSync(authFile)) return endSession('cortada no PC', false);
      if (s.stream && isGameMode()) return endSession('cortada no PC', false, 'jogo');
      // corrente aberta conta como atividade: o relógio de ociosidade só corre sem ela (e sem quadro em andamento)
      if (!s.inFlight && !s.stream && now() - s.lastReq > idleMs) endSession('ocioso', true);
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

module.exports = { createScreen, createCapturer, spawnPowerShell, parseInput, parseView, BASE_EVERY_MS, SIDE, QUALITY, FLOOR_MS, IDLE_MS, PING_MS, FRAME_TIMEOUT_MS, INPUT_TIMEOUT_MS, INPUT_RATE_MAX, KEYS, SIMPLE_KEYS, COMBO_KEYS, BATCH_MAX, HOST_ERRORS };
