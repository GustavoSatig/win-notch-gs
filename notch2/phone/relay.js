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

/**
 * Regras por tipo: devolve a mensagem limpa (só os campos conhecidos) ou { error: 'campo' }.
 * `light` = continua valendo no Modo Jogo.
 */
const RULES = {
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
};

/**
 * @param {{ paths: { interface: string, mirrorOn: string, gameFlag: string }, now?: () => number, alive: () => boolean }} opts
 */
function createRelay({ paths, now = Date.now, alive }) {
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
      if (!Object.prototype.hasOwnProperty.call(RULES, type)) return { status: 400, body: { error: 'tipo' }, type: 'recusado' };
      if (body.confirm !== undefined && typeof body.confirm !== 'boolean') return { status: 400, body: { error: 'confirmacao' }, type };
      const message = RULES[type].build(body.message);
      if (!message) return { status: 400, body: { error: 'campo' }, type };
      if (!fs.existsSync(paths.mirrorOn)) return { status: 409, body: { error: 'desligado' }, type };
      if (!alive()) return { status: 409, body: { error: 'fechado' }, type };
      if (!RULES[type].light && fs.existsSync(paths.gameFlag)) return { status: 409, body: { error: 'jogo' }, type };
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

module.exports = { createRelay, RULES, BODY_MAX };
