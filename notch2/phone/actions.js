// Controlar o PC pelo celular: ações da lista branca e o estado do PC (CONTRATOS §9, "Controlar o PC").
// A ponte NÃO mexe no sistema: cada ação vira um pedido da API local do notch (api\pedidos\<id>.json, CONTRATOS §3.1, origem "celular"),
// o host confere de novo, executa e responde em api\respostas\<id>.json. Sem porta, sem pipe, sem comando livre: o celular só escolhe
// um id da lista abaixo (e um número de 0 a 100 no volume); nada que vem do celular chega ao host como texto.
// Lista = a da API local menos `notch.*` (abrir/reiniciar o notch fica só no PC) e menos `ping` (o estado já diz se o host responde).
// Os testes conferem esta lista e o filtro do Modo Jogo contra o `$API_ACTIONS` do api.ps1 (nenhuma das duas pode andar sozinha).
// Log (ponte.log): só o id da ação e o motivo da recusa; nunca valor, token nem caminho.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ORIGIN = 'celular';
/** Quanto a ponte espera a resposta do host (o cliente do KDE espera 3 s; aqui o celular está parado olhando o botão) */
const ANSWER_WAIT_MS = 5000;
const POLL_MS = 100;
/** `state.get` é cacheado: vários celulares e o ciclo de 3 s da tela viram no máximo um pedido ao host por 2 s */
const STATE_CACHE_MS = 2000;
/** Limite da ponte (o do host é 10 em 10 s e vale para todo mundo; aqui sobra folga para o KDE e os scripts) */
const RATE_MAX = 8;
const RATE_WINDOW_MS = 10 * 1000;
const MAX_IN_FLIGHT = 4;
const USAGE_FILE_RE = /^claude(-[0-9a-f]{12})?\.json$/;
const USAGE_ACCOUNTS_MAX = 4;
const USAGE_FILE_MAX = 64 * 1024;
const USAGE_LABELS = { '5h': '5 h', semana: 'Semana', gasto: 'Gasto' };
const POWER_MODES = ['efficiency', 'balanced', 'performance', 'custom'];
const AVELL_MODES = ['Office', 'Balance', 'Turbo'];

/**
 * Lista branca. `game` = passa no Modo Jogo (igual ao host); `confirm` = o corpo precisa de `confirm: true`
 * (ligar o Modo Jogo fecha apps: nunca por um toque solto); `range` = o valor é um inteiro nesse intervalo; sem `range` não leva valor.
 * @type {ReadonlyMap<string, { game: boolean, confirm?: boolean, range?: [number, number] }>}
 */
const ACTIONS = new Map([
  ['media.playPause', { game: true }],
  ['media.next', { game: true }],
  ['media.previous', { game: true }],
  ['sound.muteToggle', { game: true }],
  ['sound.volume', { game: true, range: [0, 100] }],
  ['mic.muteToggle', { game: true }],
  ['game.on', { game: false, confirm: true }],
  ['game.off', { game: true }],
  ['game.toggle', { game: true, confirm: true }], // pode ligar o Modo Jogo: leva a mesma confirmação
  ['power.efficiency', { game: false }],
  ['power.balanced', { game: false }],
  ['power.performance', { game: false }],
  ['avell.office', { game: false }],
  ['avell.balance', { game: false }],
  ['avell.turbo', { game: false }],
  ['windows.lock', { game: false }],
  ['tailscale.down', { game: false, confirm: true }], // tira o PC da tailnet: o celular perde o acesso até alguém ligar no PC (por isso confirma)
]);

/** Erro da resposta do host -> status HTTP e erro da ponte (`desligada` = API local desligada em Ajustes › Sobre) */
const HOST_ERRORS = {
  desligada: [409, 'desligada'],
  jogo: [409, 'jogo'],
  modulo: [409, 'modulo'],
  falhou: [409, 'falhou'],
  limite: [429, 'limite'],
  velho: [504, 'velho'],
};

const sleepReal = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isDir = (dir) => {
  try {
    return fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
};
const int = (value, min, max) => (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null);
const bool = (value) => (typeof value === 'boolean' ? value : null);

/**
 * Confere o corpo do POST /api/action. Só devolve ação da lista, valor inteiro dentro do intervalo e confirmação boa.
 * @param {unknown} body
 * @returns {{ ok: true, action: string, value: number | null } | { ok: false, error: 'pedido' | 'acao' | 'valor' | 'confirmacao' }}
 */
function validateAction(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'pedido' };
  const b = /** @type {Record<string, unknown>} */ (body);
  if (typeof b.action !== 'string' || !ACTIONS.has(b.action)) return { ok: false, error: 'acao' };
  const spec = /** @type {NonNullable<ReturnType<typeof ACTIONS.get>>} */ (ACTIONS.get(b.action));
  let value = null;
  if (spec.range) {
    value = int(b.value, spec.range[0], spec.range[1]);
    if (value === null) return { ok: false, error: 'valor' };
  } else if (b.value !== undefined && b.value !== null) return { ok: false, error: 'valor' };
  if (b.confirm !== undefined && typeof b.confirm !== 'boolean') return { ok: false, error: 'confirmacao' };
  if (spec.confirm && b.confirm !== true) return { ok: false, error: 'confirmacao' };
  return { ok: true, action: b.action, value };
}

/** Estado do host (`resultado` do `state.get`, campos em português) -> o que o celular vê (inglês, cada campo conferido; o que não bate vira null) */
function normalizePcState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = /** @type {Record<string, any>} */ (raw);
  const pow = r.bateria && typeof r.bateria === 'object' ? r.bateria : null;
  const av = r.avell && typeof r.avell === 'object' ? r.avell : null;
  return {
    cpu: int(r.cpu, 0, 100),
    ram: int(r.ram, 0, 100),
    battery: pow && int(pow.pct, 0, 100) !== null ? { pct: int(pow.pct, 0, 100), plugged: pow.tomada === true, charging: pow.carregando === true } : null,
    volume: int(r.volume, 0, 100),
    muted: bool(r.mudo),
    micMuted: bool(r.microfoneMudo),
    powerMode: POWER_MODES.includes(r.energia) ? r.energia : null,
    avell: av ? { mode: AVELL_MODES.includes(av.modo) ? av.modo : null, busy: av.ocupado === true } : null,
    gameBusy: r.jogoOcupado === true,
  };
}

/**
 * Cota do Claude por conta, lida dos arquivos da status line (uso\claude*.json). Só conta, janela, % e hora da volta:
 * o rótulo vem de uma tabela fixa e o plano é limpo (nunca texto livre do arquivo). Janela cuja volta já passou fica de fora (o número é velho).
 * Fonte: só a status line; o cache do Claude Code e o histórico do Desktop só o host junta [S].
 * @param {string} dir @param {number} now
 */
function readUsage(dir, now) {
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => USAGE_FILE_RE.test(n));
  } catch {
    return [];
  }
  const found = [];
  for (const name of names) {
    try {
      const file = path.join(dir, name);
      const stat = fs.statSync(file);
      if (!stat.isFile() || stat.size > USAGE_FILE_MAX) continue;
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!raw || raw.versao !== 1 || !Array.isArray(raw.janelas)) continue;
      const windows = [];
      for (const w of raw.janelas.slice(0, 6)) {
        if (!w || !Object.prototype.hasOwnProperty.call(USAGE_LABELS, w.id) || typeof w.uso !== 'number' || !Number.isFinite(w.uso)) continue;
        const back = Date.parse(w.volta);
        if (Number.isFinite(back) && back <= now) continue;
        windows.push({ id: w.id, label: USAGE_LABELS[w.id], used: Math.max(0, Math.min(100, Math.round(w.uso * 10) / 10)), resetsAt: Number.isFinite(back) ? new Date(back).toISOString() : null });
      }
      if (!windows.length) continue;
      const plan = typeof raw.plano === 'string' && /^[A-Za-z0-9 .+-]{1,24}$/.test(raw.plano) ? raw.plano : '';
      const at = Date.parse(raw.atualizado);
      found.push({ at: Number.isFinite(at) ? at : stat.mtimeMs, plan, windows });
    } catch {
      // arquivo ilegível ou pela metade: pula
    }
  }
  found.sort((a, b) => b.at - a.at);
  return found.slice(0, USAGE_ACCOUNTS_MAX).map(({ plan, windows }) => ({ plan, windows }));
}

/**
 * @param {{ paths: { apiRequests: string, apiAnswers: string, usage: string }, now?: () => number, log?: (msg: string) => void, isAlive: () => boolean, isGameMode: () => boolean, waitMs?: number, pollMs?: number, stateCacheMs?: number, sleep?: (ms: number) => Promise<void>, newId?: () => string }} opcoes
 * `waitMs`, `pollMs`, `sleep` e `newId` só os testes trocam.
 */
function createActions({ paths, now = Date.now, log = () => {}, isAlive, isGameMode, waitMs = ANSWER_WAIT_MS, pollMs = POLL_MS, stateCacheMs = STATE_CACHE_MS, sleep = sleepReal, newId = () => `cel-${crypto.randomBytes(10).toString('hex')}` }) {
  /** @type {number[]} */
  const stamps = [];
  let inFlight = 0;
  /** @type {{ at: number, value: any } | null} */
  let cache = null;
  /** @type {Promise<any> | null} */
  let pending = null;

  /** Limite da ponte: no máximo RATE_MAX ações em RATE_WINDOW_MS; recusar não conta (a enxurrada não prolonga o bloqueio) */
  function allowRate() {
    const t = now();
    while (stamps.length && stamps[0] <= t - RATE_WINDOW_MS) stamps.shift();
    if (stamps.length >= RATE_MAX) return false;
    stamps.push(t);
    return true;
  }

  /**
   * Grava o pedido, espera a resposta e a apaga. Nunca lança.
   * @returns {Promise<{ kind: 'answer', answer: any } | { kind: 'closed' | 'off' | 'timeout' | 'bad' }>}
   */
  async function ask(action, value) {
    if (!isAlive()) return { kind: 'closed' };
    if (!isDir(paths.apiRequests) || !isDir(paths.apiAnswers)) return { kind: 'off' }; // o host não subiu a API (pasta insegura ou versão antiga)
    const id = newId();
    const file = path.join(paths.apiRequests, `${id}.json`);
    const tmp = path.join(paths.apiRequests, `${id}.tmp`);
    const answerFile = path.join(paths.apiAnswers, `${id}.json`);
    try {
      fs.writeFileSync(tmp, JSON.stringify({ formato: 1, acao: action, valor: value, origem: ORIGIN }), { flag: 'wx' });
      fs.renameSync(tmp, file);
    } catch {
      fs.rmSync(tmp, { force: true });
      return { kind: 'off' };
    }
    const tries = Math.max(1, Math.ceil(waitMs / pollMs));
    for (let i = 0; i <= tries; i++) {
      try {
        const text = fs.readFileSync(answerFile, 'utf8');
        fs.rmSync(answerFile, { force: true });
        const answer = JSON.parse(text);
        if (!answer || typeof answer !== 'object' || answer.formato !== 1 || answer.id !== id || typeof answer.ok !== 'boolean') return { kind: 'bad' };
        return { kind: 'answer', answer };
      } catch (erro) {
        if (!erro || erro.code !== 'ENOENT') {
          // resposta ilegível: apaga para não ficar lixo e desiste (o host grava inteira de uma vez, então isto é versão errada)
          fs.rmSync(answerFile, { force: true });
          return { kind: 'bad' };
        }
      }
      if (i < tries) await sleep(pollMs);
    }
    fs.rmSync(file, { force: true }); // sem resposta: o pedido não deve rodar depois (o host também recusa o que tem mais de 30 s)
    return { kind: 'timeout' };
  }

  return {
    /**
     * POST /api/action { action, value?, confirm? } -> { status, body, action? } (`action` só quando a ação da lista foi aceita para análise)
     * 400 pedido/acao/valor/confirmacao · 409 fechado/desligada/jogo/modulo/falhou · 429 limite · 502 host · 504 velho/sem-resposta
     * @param {unknown} body
     */
    async run(body) {
      const checked = validateAction(body);
      if (!checked.ok) return { status: 400, body: { error: checked.error } };
      const spec = /** @type {NonNullable<ReturnType<typeof ACTIONS.get>>} */ (ACTIONS.get(checked.action));
      const refuse = (status, error) => ({ status, body: { error }, action: checked.action, error });
      if (isGameMode() && !spec.game) return refuse(409, 'jogo'); // o host recusaria do mesmo jeito: poupa a viagem
      if (inFlight >= MAX_IN_FLIGHT || !allowRate()) return refuse(429, 'limite');
      inFlight++;
      try {
        const result = await ask(checked.action, checked.value);
        cache = null; // o que a ação mudou aparece na próxima leitura do estado, não daqui a 2 s
        if (result.kind === 'closed') return refuse(409, 'fechado');
        if (result.kind === 'off') return refuse(409, 'desligada');
        if (result.kind === 'timeout') return refuse(504, 'sem-resposta');
        if (result.kind === 'bad') return refuse(502, 'host');
        const { answer } = result;
        if (answer.ok) return { status: 200, body: { ok: true }, action: checked.action, error: null };
        const mapped = Object.prototype.hasOwnProperty.call(HOST_ERRORS, answer.erro) ? HOST_ERRORS[answer.erro] : null;
        return mapped ? refuse(mapped[0], mapped[1]) : refuse(502, 'host');
      } finally {
        inFlight--;
      }
    },

    /**
     * GET /api/pc -> { pc, problem, claude: { accounts } }. Sempre 200: o estado do host é dado, não erro da rota.
     * `problem` = null | 'fechado' (notch fechado) | 'desligada' (API local desligada) | 'sem-resposta' | 'host'. A cota do Claude não depende do host.
     */
    async pcState() {
      const claude = { accounts: readUsage(paths.usage, now()) };
      const t = now();
      if (!cache || t - cache.at >= stateCacheMs || cache.at > t) {
        if (!pending) {
          pending = (async () => {
            const result = await ask('state.get', null);
            let value;
            if (result.kind === 'closed') value = { pc: null, problem: 'fechado' };
            else if (result.kind === 'off') value = { pc: null, problem: 'desligada' };
            else if (result.kind === 'timeout') value = { pc: null, problem: 'sem-resposta' };
            else if (result.kind === 'bad') value = { pc: null, problem: 'host' };
            else if (result.answer.ok) {
              const pc = normalizePcState(result.answer.resultado);
              value = pc ? { pc, problem: null } : { pc: null, problem: 'host' };
            } else value = { pc: null, problem: result.answer.erro === 'desligada' ? 'desligada' : 'host' };
            cache = { at: now(), value };
            return value;
          })().finally(() => {
            pending = null;
          });
        }
        const value = await pending;
        return { ...value, claude };
      }
      return { ...cache.value, claude };
    },
  };
}

module.exports = { createActions, validateAction, normalizePcState, readUsage, ACTIONS, ANSWER_WAIT_MS, STATE_CACHE_MS, RATE_MAX, RATE_WINDOW_MS, MAX_IN_FLIGHT };
