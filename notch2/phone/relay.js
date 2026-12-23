// Espelho do notch no celular (volta, celular -> host): POST /api/ui { message, confirm? }.
// A ponte valida o tipo e os campos contra uma lista fechada e grava <dados>\celular\interface\<id>.json ({ v, at, device, confirm, message });
// o host valida DE NOVO e remonta só os campos validados antes de chamar o mesmo tratador que a interface do PC usa.
// Nunca passa: permission (o Claude continua em POST /api/claude/answer), ready, bounds, panel, keyboard, sound, focus e tudo que é do PC.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BODY_MAX = 16 * 1024;
const RATE_MAX = 30;
const RATE_WINDOW_MS = 10 * 1000;
const MEDIA_ID_RE = /^[\w.:|-]{1,200}$/;
const MEDIA_ACTIONS = ['playpause', 'next', 'prev'];
const AUDIO_ID_RE = /^[\w{}.:|-]{1,200}$/;
const BT_ID_RE = /^bt:[\w:.-]{1,60}$/;
const CONTAINER_ID_RE = /^[0-9a-f]{12,64}$/;
const PROJECT_RE = /^[\w.-]{1,64}$/;
const QUEUE_TEXT_MAX = 2000;
const QUEUE_ID_RE = /^[\w-]{1,64}$/;
const QUEUE_SESSION_RE = /^[\w-]{0,64}$/;
const QUEUE_CONTROL_RE = /[\u0000-\u0008\u000B-\u001F\u007F]/;
const CONTAINER_ACTIONS = ['start', 'stop', 'restart'];
const AVELL_MODES = ['Office', 'Balance', 'Turbo'];
const POWER_MODES = ['efficiency', 'balanced', 'performance'];
const WATCH_TYPES = ['deviceWatch', 'audioWatch', 'btWatch', 'dockerWatch', 'printerWatch'];

const SETTINGS_KEYS = ['size', 'layout', 'variant', 'thin', 'openPanel', 'closed', 'sound', 'focusMinutes', 'meetingAlerts', 'autoQueue', 'usageAlerts', 'neko', 'style', 'modules'];
const SETTINGS_CLOSED = ['mascot', 'time', 'seconds', 'media', 'limit', 'system', 'queue', 'fps', 'usage', 'agents', 'battery'];
const SETTINGS_MODULES = ['claude', 'claudeDesktop', 'media', 'agenda', 'apps', 'accessories', 'docker', 'agents', 'usage', 'queue', 'printer']; // sem chat e work: só no PC
const SETTINGS_NEKO = ['glow', 'moods', 'species', 'accessories', 'gestures'];
const SETTINGS_STYLE = ['dockSameAsNotch', 'notch', 'dock', 'limitOnEdge'];
const USAGE_LEVELS = [50, 75, 90, 95];
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** Objeto com só chaves de `allowed` (próprias) e valores booleanos; devolve uma cópia nova */
function flags(v, allowed) {
  if (!isPlainObject(v)) return null;
  const out = {};
  for (const k of Object.keys(v)) {
    if (!allowed.includes(k) || typeof v[k] !== 'boolean') return null;
    out[k] = v[k];
  }
  return out;
}
/** Objeto com só chaves de `allowed`; o host valida o resto. Cópia rasa nova */
function shallow(v, allowed) {
  if (!isPlainObject(v)) return null;
  const out = {};
  for (const k of Object.keys(v)) {
    if (!allowed.includes(k)) return null;
    out[k] = v[k];
  }
  return out;
}
/** Ajustes do notch pelo celular: 1 a 14 chaves da lista, cada uma no formato certo; qualquer chave fora da lista recusa o pedido inteiro */
function buildSettingsPatch(p) {
  if (!isPlainObject(p)) return null;
  const keys = Object.keys(p);
  if (keys.length < 1 || keys.length > SETTINGS_KEYS.length || keys.some((k) => !SETTINGS_KEYS.includes(k))) return null;
  const out = {};
  for (const k of keys) {
    const v = p[k];
    switch (k) {
      case 'size': if (!['P', 'M', 'G'].includes(v)) return null; out.size = v; break;
      case 'layout': if (v !== 'notch' && v !== 'dock' && v !== 'both') return null; out.layout = v; break;
      case 'variant':
        if (!isPlainObject(v) || Object.keys(v).length !== 2 || !['neko', 'strip'].includes(v.notch) || !['neko', 'full'].includes(v.dock)) return null;
        out.variant = { notch: v.notch, dock: v.dock };
        break;
      case 'thin': case 'sound': case 'meetingAlerts': case 'autoQueue': if (typeof v !== 'boolean') return null; out[k] = v; break;
      case 'openPanel': if (v !== 'hover' && v !== 'click') return null; out.openPanel = v; break;
      case 'focusMinutes': if (v !== 25 && v !== 50) return null; out.focusMinutes = v; break;
      case 'closed': { const c = flags(v, SETTINGS_CLOSED); if (!c) return null; out.closed = c; break; }
      case 'modules': { const m = flags(v, SETTINGS_MODULES); if (!m) return null; out.modules = m; break; }
      case 'usageAlerts': {
        if (!isPlainObject(v) || Object.keys(v).length !== 2 || typeof v.on !== 'boolean' || !Array.isArray(v.levels)) return null;
        if (v.levels.some((l, i) => !USAGE_LEVELS.includes(l) || v.levels.indexOf(l) !== i)) return null;
        out.usageAlerts = { on: v.on, levels: [...v.levels] };
        break;
      }
      case 'neko': { const n = shallow(v, SETTINGS_NEKO); if (!n) return null; out.neko = n; break; }
      case 'style': { const s = shallow(v, SETTINGS_STYLE); if (!s) return null; out.style = s; break; }
      default: return null;
    }
  }
  return out;
}

/** Inteiro de 0 a 100 (volume, brilho); qualquer outra coisa = null */
const percent = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : null);

/**
 * Regras por tipo: `build` devolve a mensagem limpa (só os campos conhecidos) ou null (400 campo).
 * `light` = continua valendo no Modo Jogo (boolean, ou função da mensagem já montada).
 * `needsConfirm(msg)` = só vale com `confirm: true` no pedido (a pessoa viu a pergunta no celular).
 */
const RULES = {
  volume: {
    light: true,
    build(m) {
      const value = percent(m.value);
      return value === null ? null : { type: 'volume', value };
    },
  },
  brightness: {
    light: false,
    build(m) {
      const value = percent(m.value);
      return value === null ? null : { type: 'brightness', value };
    },
  },
  mute: {
    light: true,
    build: (m) => (typeof m.on === 'boolean' ? { type: 'mute', on: m.on } : null),
  },
  micMute: {
    light: true,
    build: (m) => (typeof m.on === 'boolean' ? { type: 'micMute', on: m.on } : null),
  },
  radio: {
    light: false,
    build(m) {
      if (typeof m.on !== 'boolean' || (m.kind !== 'wifi' && m.kind !== 'bluetooth')) return null;
      if (m.kind === 'wifi' && m.on !== true) return null; // desligar o Wi-Fi pelo celular cortaria o caminho de volta
      return { type: 'radio', kind: m.kind, on: m.on };
    },
  },
  gameMode: {
    // desligar o Modo Jogo é leve; ligar fecha apps do PC e exige a confirmação feita no celular
    light: (msg) => msg.on === false,
    needsConfirm: (msg) => msg.on === true,
    build: (m) => (typeof m.on === 'boolean' ? { type: 'gameMode', on: m.on } : null),
  },
  avell: {
    light: false,
    build: (m) => (AVELL_MODES.includes(m.mode) ? { type: 'avell', mode: m.mode } : null),
  },
  powerMode: {
    light: false,
    build: (m) => (POWER_MODES.includes(m.mode) ? { type: 'powerMode', mode: m.mode } : null),
  },
  launch: {
    light: false,
    // só bloquear a tela; o resto (Configurações, desligar, reiniciar...) não sai do PC
    build: (m) => (m.target === 'lock' ? { type: 'launch', target: 'lock' } : null),
  },
  audioDefault: {
    light: false,
    build: (m) => (typeof m.id === 'string' && AUDIO_ID_RE.test(m.id) ? { type: 'audioDefault', id: m.id } : null),
  },
  audioApp: {
    light: false,
    build(m) {
      if (!Number.isInteger(m.pid) || m.pid < 0 || m.pid > 4194304) return null;
      const out = { type: 'audioApp', pid: m.pid };
      if (m.volume !== undefined) {
        const volume = percent(m.volume);
        if (volume === null) return null;
        out.volume = volume;
      }
      if (m.muted !== undefined) {
        if (typeof m.muted !== 'boolean') return null;
        out.muted = m.muted;
      }
      return out.volume === undefined && out.muted === undefined ? null : out;
    },
  },
  btLink: {
    light: false,
    build: (m) => (typeof m.id === 'string' && BT_ID_RE.test(m.id) && typeof m.on === 'boolean' ? { type: 'btLink', id: m.id, on: m.on } : null),
  },
  battery: {
    light: false,
    build: () => ({ type: 'battery' }),
  },
  dockerCheck: {
    light: false,
    build: () => ({ type: 'dockerCheck' }),
  },
  dockerAction: {
    light: false,
    build: (m) => (typeof m.id === 'string' && CONTAINER_ID_RE.test(m.id) && CONTAINER_ACTIONS.includes(m.action) ? { type: 'dockerAction', id: m.id, action: m.action } : null),
  },
  dockerProject: {
    light: false,
    build: (m) => (typeof m.project === 'string' && PROJECT_RE.test(m.project) && CONTAINER_ACTIONS.includes(m.action) ? { type: 'dockerProject', project: m.project, action: m.action } : null),
  },
  printerAction: {
    light: false,
    // esfriar a impressora é com a confirmação do celular; o host ainda recusa se estiver imprimindo
    needsConfirm: (msg) => msg.action === 'cool',
    build(m) {
      if (m.action === 'refresh') return { type: 'printerAction', action: 'refresh' };
      if (m.action === 'cool') return { type: 'printerAction', action: 'cool', confirm: true };
      return null;
    },
  },
  media: {
    light: true,
    build(m) {
      if (typeof m.id !== 'string' || !MEDIA_ID_RE.test(m.id) || !MEDIA_ACTIONS.includes(m.action)) return null;
      return { type: 'media', id: m.id, action: m.action };
    },
  },
  notchConfig: {
    light: true,
    build() {
      return { type: 'notchConfig' };
    },
  },
  // Ajustes do notch pelo celular: só as chaves da lista, junção no host (phone-settings.ps1). Nunca vale no Modo Jogo; Notch <-> Dock só com a confirmação do celular
  notchConfigPatch: {
    light: false,
    needsConfirm: (msg) => has(msg.patch, 'layout'),
    build(m) {
      const patch = buildSettingsPatch(m.patch);
      return patch ? { type: 'notchConfigPatch', patch } : null;
    },
  },
  // Fila de prompts: só mexe no fila.json e nos marcadores .proximo (nenhum processo, janela, foco ou área de transferência), por isso vale no Modo Jogo e em tela cheia.
  // "Usar" (queueUse) e "Colar" (queuePaste) ficam de fora: mexem na área de transferência e no foco do PC. O texto nunca vai para log.
  queue: {
    light: true,
    build: () => ({ type: 'queue' }),
  },
  queueAdd: {
    light: true,
    build(m) {
      if (typeof m.text !== 'string' || m.text.length > QUEUE_TEXT_MAX || !m.text.trim() || QUEUE_CONTROL_RE.test(m.text)) return null;
      if (typeof m.session !== 'string' || !QUEUE_SESSION_RE.test(m.session)) return null;
      return { type: 'queueAdd', text: m.text, session: m.session };
    },
  },
  queueRemove: {
    light: true,
    build: (m) => (typeof m.id === 'string' && QUEUE_ID_RE.test(m.id) ? { type: 'queueRemove', id: m.id } : null),
  },
  queueUp: {
    light: true,
    build: (m) => (typeof m.id === 'string' && QUEUE_ID_RE.test(m.id) ? { type: 'queueUp', id: m.id } : null),
  },
  queueTarget: {
    light: true,
    build: (m) => (typeof m.id === 'string' && QUEUE_ID_RE.test(m.id) && typeof m.session === 'string' && QUEUE_SESSION_RE.test(m.session) ? { type: 'queueTarget', id: m.id, session: m.session } : null),
  },
};

/**
 * `onWatch(deviceId, type, on)` guarda o vigia que o celular ligou (mirror.setWatch); vigia não vira arquivo em interface\: vai no espelho.ativo.
 * @param {{ paths: { interface: string, mirrorOn: string, gameFlag: string }, now?: () => number, alive: () => boolean, onWatch?: (deviceId: string, type: string, on: boolean) => unknown }} opts
 */
function createRelay({ paths, now = Date.now, alive, onWatch = () => {} }) {
  /** @type {Map<string, number[]>} */
  const hits = new Map();
  function limited(deviceId) {
    const t = now();
    const list = (hits.get(deviceId) || []).filter((at) => t - at < RATE_WINDOW_MS);
    if (list.length >= RATE_MAX) {
      hits.set(deviceId, list);
      return true;
    }
    list.push(t);
    hits.set(deviceId, list);
    return false;
  }
  return {
    /**
     * @param {string} deviceId @param {any} body
     * @returns {{ status: number, body: any, type?: string }}
     */
    send(deviceId, body) {
      if (!body || typeof body !== 'object' || Array.isArray(body) || !body.message || typeof body.message !== 'object' || typeof body.message.type !== 'string') return { status: 400, body: { error: 'tipo' } };
      const type = body.message.type;
      const isWatch = WATCH_TYPES.includes(type);
      if (!isWatch && !Object.prototype.hasOwnProperty.call(RULES, type)) return { status: 400, body: { error: 'tipo' }, type: 'recusado' };
      if (body.confirm !== undefined && typeof body.confirm !== 'boolean') return { status: 400, body: { error: 'confirmacao' }, type };
      if (isWatch) {
        // vigia: só { on: boolean }; vale sempre (o host ignora no Modo Jogo e em tela cheia e volta a valer depois)
        if (typeof body.message.on !== 'boolean') return { status: 400, body: { error: 'campo' }, type };
        if (!fs.existsSync(paths.mirrorOn)) return { status: 409, body: { error: 'desligado' }, type };
        if (!alive()) return { status: 409, body: { error: 'fechado' }, type };
        if (limited(deviceId)) return { status: 429, body: { error: 'limite' }, type };
        onWatch(deviceId, type, body.message.on);
        return { status: 202, body: { ok: true }, type };
      }
      const rule = RULES[type];
      const message = rule.build(body.message);
      if (!message) return { status: 400, body: { error: 'campo' }, type };
      if (rule.needsConfirm && rule.needsConfirm(message) && body.confirm !== true) return { status: 400, body: { error: 'confirmacao' }, type };
      if (!fs.existsSync(paths.mirrorOn)) return { status: 409, body: { error: 'desligado' }, type };
      if (!alive()) return { status: 409, body: { error: 'fechado' }, type };
      const light = typeof rule.light === 'function' ? rule.light(message) : rule.light;
      if (!light && fs.existsSync(paths.gameFlag)) return { status: 409, body: { error: 'jogo' }, type };
      if (limited(deviceId)) return { status: 429, body: { error: 'limite' }, type };
      const text = JSON.stringify({ v: 1, at: new Date(now()).toISOString(), device: deviceId, confirm: body.confirm === true, message });
      if (Buffer.byteLength(text) > BODY_MAX) return { status: 413, body: { error: 'grande' }, type };
      try {
        fs.mkdirSync(paths.interface, { recursive: true });
        const id = `${now()}-${crypto.randomBytes(4).toString('hex')}`;
        const tmp = path.join(paths.interface, `${id}.tmp`);
        fs.writeFileSync(tmp, text);
        fs.renameSync(tmp, path.join(paths.interface, `${id}.json`));
      } catch {
        return { status: 500, body: { error: 'interno' }, type };
      }
      return { status: 202, body: { ok: true }, type };
    },
  };
}

module.exports = { createRelay, RULES, WATCH_TYPES, BODY_MAX };
