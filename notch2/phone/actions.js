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
/** Apps e energia (parte 5): id opaco de app, listas e resposta máxima do host */
const APP_ID_RE = /^[0-9a-f]{12}$/;
const APPS_CACHE_MS = 30 * 1000;
const RUNNING_CACHE_MS = 2000;
const ANSWER_MAX_CHARS = 256 * 1024;
const APPS_MAX = 500;
const PINNED_MAX = 24;
const RUNNING_MAX = 80;
/** Abertos: onde o app está e em que pé está o pedido de fechar (nomes do host -> nomes da ponte); fora da tabela cai no padrão */
const RUNNING_WHERE = { janela: 'window', bandeja: 'tray', fundo: 'background' };
const RUNNING_STATE = { fechando: 'closing', continua: 'stillOpen', negado: 'denied', voltou: 'reopened' };
const NAME_MAX = 60;
/** Ícones dos abertos (running.icon): o id vale 60 s depois da última lista que a ponte viu (o mesmo prazo do host); PNG de até 24 KB, 100 guardados (o mais antigo sai) */
const RUNNING_IDS_VALID_MS = 60 * 1000;
const ICON_MAX_BYTES = 24 * 1024;
const ICON_CACHE_MAX = 100;
const ICON_IN_FLIGHT_MAX = 4;
const ICON_B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const POWER_KINDS = ['sleep', 'restart', 'shutdown', 'signout'];
/** Atalhos (shortcuts.ps1): id de 8 letras/números, lista do host em cache e andamento no state.get */
const SHORTCUT_ID_RE = /^[a-z0-9]{8}$/;
const SHORTCUTS_CACHE_MS = 30 * 1000;
const SHORTCUTS_MAX = 12;
const SHORTCUT_ICONS = ['briefcase', 'gamepad', 'moon', 'sun', 'music', 'film', 'coffee', 'code', 'headphones', 'zap', 'home', 'bed'];
const SHORTCUT_STEPS_MAX = 8;
const SHORTCUT_ERRORS = ['falhou', 'jogo', 'modulo'];
const AVELL_MODES = ['Office', 'Balance', 'Turbo'];

/**
 * Lista branca. `game` = passa no Modo Jogo (igual ao host); `confirm` = o corpo precisa de `confirm: true`
 * (ligar o Modo Jogo, fechar à força e desligar/reiniciar/suspender/sair não são um toque solto); `range` = o valor é um inteiro nesse intervalo;
 * `pattern` = o valor é um texto que casa com a expressão (id opaco de app); sem `range` nem `pattern` não leva valor.
 * @type {ReadonlyMap<string, { game: boolean, confirm?: boolean, range?: [number, number], pattern?: RegExp }>}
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
  // Apps e energia (parte 5). As listas (apps.list, running.list) não entram aqui: têm rotas próprias (GET /api/apps e /api/running)
  ['apps.launch', { game: false, pattern: APP_ID_RE }],
  ['running.close', { game: false, pattern: APP_ID_RE }],
  ['running.kill', { game: false, pattern: APP_ID_RE, confirm: true }],
  ['pc.sleep', { game: false, confirm: true }],
  ['pc.restart', { game: false, confirm: true }],
  ['pc.shutdown', { game: false, confirm: true }],
  ['pc.signout', { game: false, confirm: true }],
  ['pc.cancel', { game: true }], // cancelar a contagem passa até no Modo Jogo
  // Atalhos: o host decide pelo 1º passo no Modo Jogo (por isso game: true); a confirmação vem da lista em cache (atalho com game.on ou windows.lock), não desta tabela
  ['shortcut.run', { game: true, pattern: SHORTCUT_ID_RE }],
]);

/** Erro da resposta do host -> status HTTP e erro da ponte (`desligada` = API local desligada em Ajustes › Sobre) */
const HOST_ERRORS = {
  desligada: [409, 'desligada'],
  jogo: [409, 'jogo'],
  modulo: [409, 'modulo'],
  falhou: [409, 'falhou'],
  ocupado: [409, 'ocupado'], // já há uma contagem de energia em andamento
  negado: [409, 'negado'], // forçar um app que roda como administrador
  limite: [429, 'limite'],
  velho: [504, 'velho'],
};

/** Problema da lista de atalhos -> status e erro da ponte (o mesmo de HOST_ERRORS para o que o host diz) */
const LIST_PROBLEM_STATUS = { fechado: [409, 'fechado'], desligada: [409, 'desligada'], jogo: [409, 'jogo'], modulo: [409, 'modulo'], 'sem-resposta': [504, 'sem-resposta'], host: [502, 'host'] };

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
 * @returns {{ ok: true, action: string, value: number | string | null } | { ok: false, error: 'pedido' | 'acao' | 'valor' | 'confirmacao' }}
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
  } else if (spec.pattern) {
    if (typeof b.value !== 'string' || !spec.pattern.test(b.value)) return { ok: false, error: 'valor' };
    value = b.value;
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
    canGame: r.podeJogar !== false, // pacote Jogos desligado (ou máquina sem Modo Jogo); ausente (host antigo) = pode
    pendingPower: normalizePendingPower(r.energiaPendente),
    shortcut: normalizeShortcutState(r.atalho), // atalho do celular rodando agora (ou terminado há pouco): id, passo, total, erro
    screen: { enabled: r.verTela === true, count: int(r.telas, 1, 4) ?? 1, control: r.verTela === true && r.controlarTela === true }, // ver e controlar a tela do PC (screen.js): ajustes ligados e quantas telas
    touchpad: r.touchpad === true, // touchpad e teclado sem ver a tela (input.js): o ajuste está ligado
    vpn: normalizeVpnState(r.vpn), // VPNs de cliente ligadas no PC: só a quantidade (sem nome de VPN, perfil ou túnel)
  };
}

/** VPNs ligadas ({ ativas }) -> { active } (inteiro de 0 a 20); qualquer outra coisa (ou o host sem a leitura) = null */
function normalizeVpnState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const active = int(/** @type {Record<string, any>} */ (raw).ativas, 0, 20);
  return active === null ? null : { active };
}

/** Andamento de um atalho ({ id, passo, total, erro, fim }) -> { id, step, total, error, done }; qualquer outra coisa = null */
function normalizeShortcutState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = /** @type {Record<string, any>} */ (raw);
  const total = int(r.total, 1, SHORTCUT_STEPS_MAX);
  const step = int(r.passo, 1, SHORTCUT_STEPS_MAX);
  if (typeof r.id !== 'string' || !SHORTCUT_ID_RE.test(r.id) || total === null || step === null || step > total) return null;
  return { id: r.id, step, total, error: SHORTCUT_ERRORS.includes(r.erro) ? r.erro : null, done: r.fim === true };
}

/**
 * Lista de atalhos do host ({ atalhos: [{ id, nome, icone, confirmar }] }) -> { items: [{ id, name, icon, confirm }] }. Item fora do padrão sai; nome limpo e cortado.
 * @param {unknown} raw
 */
function normalizeShortcuts(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = /** @type {Record<string, any>} */ (raw);
  if (!Array.isArray(r.atalhos)) return null;
  const items = [];
  const seen = new Set();
  for (const item of r.atalhos) {
    if (items.length >= SHORTCUTS_MAX) break;
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !SHORTCUT_ID_RE.test(item.id) || seen.has(item.id)) continue;
    const name = cleanName(item.nome);
    if (!name || !SHORTCUT_ICONS.includes(item.icone)) continue;
    seen.add(item.id);
    items.push({ id: item.id, name, icon: item.icone, confirm: item.confirmar === true });
  }
  return { items };
}

/** Contagem de energia em andamento no PC ({ acao, ate }) -> { action, until } (até em ISO UTC); qualquer outra coisa = null */
function normalizePendingPower(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = /** @type {Record<string, any>} */ (raw);
  const t = typeof r.ate === 'string' ? Date.parse(r.ate) : NaN;
  if (!POWER_KINDS.includes(r.acao) || !Number.isFinite(t)) return null;
  return { action: r.acao, until: new Date(t).toISOString() };
}

/** Nome mostrado no celular: sem caracteres de controle, espaços juntos, até NAME_MAX (o host já limpa; a ponte confere de novo) */
function cleanName(value) {
  if (typeof value !== 'string') return '';
  const text = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return text.length > NAME_MAX ? text.slice(0, NAME_MAX).trimEnd() : text;
}

/**
 * Lista do Iniciar do host ({ fixados: [id], apps: [{ id, nome }] }) -> { pinned: [id], apps: [{ id, name }] }. Id fora do padrão sai; nome limpo e cortado.
 * @param {unknown} raw
 */
function normalizeApps(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = /** @type {Record<string, any>} */ (raw);
  if (!Array.isArray(r.apps)) return null;
  const apps = [];
  const seen = new Set();
  for (const item of r.apps) {
    if (apps.length >= APPS_MAX) break;
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !APP_ID_RE.test(item.id) || seen.has(item.id)) continue;
    const name = cleanName(item.nome);
    if (!name) continue;
    seen.add(item.id);
    apps.push({ id: item.id, name });
  }
  const pinned = (Array.isArray(r.fixados) ? r.fixados : []).filter((id) => typeof id === 'string' && seen.has(id)).filter((id, i, all) => all.indexOf(id) === i).slice(0, PINNED_MAX);
  return { pinned, apps };
}

/**
 * Apps abertos do host ({ apps: [{ id, nome, janelas, fechando, forcar, onde, processos, ramMb, estado, soFechar }], protegidos }) ->
 * { apps: [{ id, name, windows, closing, canForce, where, processes, ramMb, state, closeOnly }], hidden }.
 * Campo fora da regra cai no padrão seguro (where 'background', state null, closeOnly false, processes 1, ramMb null, windows 1); host antigo, sem os campos novos, continua valendo.
 * @param {unknown} raw
 */
function normalizeRunning(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = /** @type {Record<string, any>} */ (raw);
  if (!Array.isArray(r.apps)) return null;
  const apps = [];
  const seen = new Set();
  for (const item of r.apps) {
    if (apps.length >= RUNNING_MAX) break;
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !APP_ID_RE.test(item.id) || seen.has(item.id)) continue;
    const name = cleanName(item.nome);
    if (!name) continue;
    seen.add(item.id);
    const windows = int(item.janelas, 0, 999);
    const processes = int(item.processos, 1, 999);
    const closeOnly = item.soFechar === true;
    apps.push({
      id: item.id,
      name,
      windows: windows === null ? 1 : windows,
      closing: item.fechando === true,
      canForce: item.fechando === true && item.forcar === true && !closeOnly,
      where: typeof item.onde === 'string' && Object.prototype.hasOwnProperty.call(RUNNING_WHERE, item.onde) ? RUNNING_WHERE[item.onde] : 'background',
      processes: processes === null ? 1 : processes,
      ramMb: int(item.ramMb, 0, 999999),
      state: typeof item.estado === 'string' && Object.prototype.hasOwnProperty.call(RUNNING_STATE, item.estado) ? RUNNING_STATE[item.estado] : null,
      closeOnly,
    });
  }
  return { apps, hidden: int(r.protegidos, 0, 999) ?? 0 };
}

/**
 * PNG do ícone vindo do host (`resultado.png`, base64) -> Buffer, ou null se não for um PNG de até ICON_MAX_BYTES (texto estranho, tamanho, assinatura).
 * @param {unknown} raw
 */
function normalizeIcon(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const text = /** @type {Record<string, any>} */ (raw).png;
  if (typeof text !== 'string' || text.length === 0 || text.length > Math.ceil((ICON_MAX_BYTES * 4) / 3) + 4 || text.length % 4 !== 0 || !ICON_B64_RE.test(text)) return null;
  const bytes = Buffer.from(text, 'base64');
  if (bytes.length <= PNG_SIGNATURE.length || bytes.length > ICON_MAX_BYTES || !bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) return null;
  return bytes;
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
  /** Listas de apps, de abertos e de atalhos: cache por tipo e um pedido só em chamadas juntas ({ at, value } e a promessa em andamento) */
  /** @type {Record<'apps' | 'running' | 'shortcuts', { cache: { at: number, value: any, ttl: number } | null, pending: Promise<any> | null, ttl: number }>} */
  const lists = { apps: { cache: null, pending: null, ttl: APPS_CACHE_MS }, running: { cache: null, pending: null, ttl: RUNNING_CACHE_MS }, shortcuts: { cache: null, pending: null, ttl: SHORTCUTS_CACHE_MS } };
  const LIST_ASK = { apps: 'apps.list', running: 'running.list', shortcuts: 'shortcuts.list' };
  const LIST_EMPTY = { apps: { pinned: [], apps: [] }, running: { apps: [], hidden: 0 }, shortcuts: { items: [] } };
  /** Ids da última lista de abertos que a ponte leu (só eles têm ícone); lista com problema ou vazia = nenhum id */
  let runningSeen = { at: 0, ids: /** @type {Set<string>} */ (new Set()) };
  /** Ícones: id -> PNG (o Map guarda a ordem de uso: o primeiro é o mais antigo), pedidos juntos do mesmo id e quantos estão no host agora */
  const icons = /** @type {Map<string, Buffer>} */ (new Map());
  const iconPending = /** @type {Map<string, Promise<any>>} */ (new Map());
  let iconInFlight = 0;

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
        if (text.length > ANSWER_MAX_CHARS) return { kind: 'bad' }; // resposta enorme não é de um host desta versão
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

  /**
   * Lista pedida ao host (apps.list ou running.list), conferida e guardada. Sempre { ...lista, problem }: o problema do host é dado, não erro da rota.
   * problem = null | 'fechado' | 'desligada' | 'jogo' | 'modulo' | 'sem-resposta' | 'host'
   * @param {'apps' | 'running' | 'shortcuts'} kind
   */
  async function readList(kind) {
    const slot = lists[kind];
    const t = now();
    const empty = LIST_EMPTY[kind];
    if (!slot.cache || t - slot.cache.at >= slot.cache.ttl || slot.cache.at > t) {
      if (!slot.pending) {
        slot.pending = (async () => {
          const result = await ask(LIST_ASK[kind], null);
          let value;
          if (result.kind === 'closed') value = { ...empty, problem: 'fechado' };
          else if (result.kind === 'off') value = { ...empty, problem: 'desligada' };
          else if (result.kind === 'timeout') value = { ...empty, problem: 'sem-resposta' };
          else if (result.kind === 'bad') value = { ...empty, problem: 'host' };
          else if (result.answer.ok) {
            const list = kind === 'apps' ? normalizeApps(result.answer.resultado) : kind === 'running' ? normalizeRunning(result.answer.resultado) : normalizeShortcuts(result.answer.resultado);
            value = list ? { ...list, problem: null } : { ...empty, problem: 'host' };
          } else {
            const e = result.answer.erro;
            value = { ...empty, problem: e === 'desligada' || e === 'jogo' || e === 'modulo' ? e : 'host' };
          }
          if (kind === 'running') runningSeen = { at: now(), ids: new Set(value.problem ? [] : value.apps.map((a) => a.id)) };
          // com problema (notch fechado, sem resposta...) o cache é curto: quando o notch volta, a lista volta logo
          slot.cache = { at: now(), value, ttl: value.problem ? Math.min(slot.ttl, RUNNING_CACHE_MS) : slot.ttl };
          return value;
        })().finally(() => {
          slot.pending = null;
        });
      }
      return await slot.pending;
    }
    return slot.cache.value;
  }

  return {
    /** GET /api/apps -> { pinned, apps: [{ id, name }], problem } (sempre 200; cache de 30 s) */
    appsList: () => readList('apps'),
    /** GET /api/running -> { apps: [{ id, name, windows, closing, canForce, where, processes, ramMb, state, closeOnly }], hidden, problem } (sempre 200; cache de 2 s) */
    runningList: () => readList('running'),
    /**
     * GET /api/running/icon?id=<12 hex> -> { status: 200, png } ou { status, body: { error } }.
     * 400 id fora do padrão · 404 id que não está na última lista que a ponte leu (60 s) ou ícone que o host não deu · 409 jogo/fechado/desligada · 429 limite · 502 host · 504 sem-resposta.
     * Modo Jogo = 409 sem ir ao host (e sem servir o guardado). Guardado por id (LRU de 100); nunca log, nome nem caminho.
     * @param {unknown} id
     */
    async runningIcon(id) {
      if (typeof id !== 'string' || !APP_ID_RE.test(id)) return { status: 400, body: { error: 'valor' } };
      if (isGameMode()) return { status: 409, body: { error: 'jogo' } };
      const t = now();
      if (!runningSeen.ids.has(id) || t - runningSeen.at > RUNNING_IDS_VALID_MS || runningSeen.at > t) return { status: 404, body: { error: 'nao-achado' } };
      const hit = icons.get(id);
      if (hit) {
        icons.delete(id); // volta para o fim: o mais antigo é o que sai
        icons.set(id, hit);
        return { status: 200, png: hit };
      }
      let running = iconPending.get(id);
      if (!running) {
        if (iconInFlight >= ICON_IN_FLIGHT_MAX) return { status: 429, body: { error: 'limite' } };
        iconInFlight++;
        running = (async () => {
          const result = await ask('running.icon', id);
          if (result.kind === 'closed') return { status: 409, body: { error: 'fechado' } };
          if (result.kind === 'off') return { status: 409, body: { error: 'desligada' } };
          if (result.kind === 'timeout') return { status: 504, body: { error: 'sem-resposta' } };
          if (result.kind === 'bad') return { status: 502, body: { error: 'host' } };
          if (!result.answer.ok) return result.answer.erro === 'jogo' ? { status: 409, body: { error: 'jogo' } } : { status: 404, body: { error: 'nao-achado' } };
          const png = normalizeIcon(result.answer.resultado);
          if (!png) return { status: 404, body: { error: 'nao-achado' } }; // resposta fora do formato (grande demais, não é PNG): sem ícone
          icons.set(id, png);
          while (icons.size > ICON_CACHE_MAX) icons.delete(/** @type {string} */ (icons.keys().next().value));
          return { status: 200, png };
        })().finally(() => {
          iconInFlight--;
          iconPending.delete(id);
        });
        iconPending.set(id, running);
      }
      return await running;
    },
    /** GET /api/shortcuts -> { items: [{ id, name, icon, confirm }], problem } (sempre 200; cache de 30 s) */
    shortcutsList: () => readList('shortcuts'),
    /** Pedido cru ao host, sem lista branca nem limite da ponte: só para quem tem a própria lista (screen.js); nunca recebe texto do celular */
    ask,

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
      if (checked.action === 'shortcut.run') {
        // a confirmação vem da lista em cache: atalho com game.on (fecha apps) ou windows.lock só roda com `confirm: true`; id fora da lista = falhou sem ir ao host
        const known = await readList('shortcuts');
        if (known.problem) return refuse(...(LIST_PROBLEM_STATUS[known.problem] || [502, 'host']));
        const shortcut = known.items.find((item) => item.id === checked.value);
        if (!shortcut) return refuse(409, 'falhou');
        if (shortcut.confirm && /** @type {any} */ (body).confirm !== true) return { status: 400, body: { error: 'confirmacao' }, action: checked.action, error: 'confirmacao' };
      }
      if (inFlight >= MAX_IN_FLIGHT || !allowRate()) return refuse(429, 'limite');
      inFlight++;
      try {
        const result = await ask(checked.action, checked.value);
        cache = null; // o que a ação mudou aparece na próxima leitura do estado, não daqui a 2 s
        lists.apps.cache = null; // ... e nas listas de apps e de abertos
        lists.running.cache = null;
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

module.exports = { createActions, validateAction, normalizePcState, normalizeApps, normalizeRunning, normalizeIcon, normalizeShortcuts, ICON_MAX_BYTES, ICON_CACHE_MAX, ICON_IN_FLIGHT_MAX, RUNNING_IDS_VALID_MS, normalizeShortcutState, readUsage, SHORTCUTS_CACHE_MS, ACTIONS, APPS_CACHE_MS, RUNNING_CACHE_MS, ANSWER_MAX_CHARS, ANSWER_WAIT_MS, STATE_CACHE_MS, RATE_MAX, RATE_WINDOW_MS, MAX_IN_FLIGHT };
