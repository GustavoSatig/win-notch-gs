// O que o celular pode ver: PC, notch aberto, Modo Jogo, sessões do Claude e os pedidos de permissão pendentes.
// Sessões: nunca entram mensagem, prompt, alvo de ferramenta nem caminho.
// Pedidos (claude.requests): levam o alvo (até 300 caracteres), porque aprovar sem ver o que o Claude vai fazer não tem sentido;
// é o mesmo texto que o notch mostra. Só passa por aqui depois do Bearer, do dono e do Host (server.js).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { listRequests } = require('./claude');

const ALIVE_MS = 15 * 1000; // notch2.vivo mais novo que isso = notch aberto (mesma regra do hook)
const SESSION_MAX_AGE_MS = 6 * 3600 * 1000;
const SESSION_MAX = 20;
const STATES = { trabalhando: 'working', esperando: 'waiting', pronto: 'done' };
const ORDER = { waiting: 0, working: 1, done: 2 };

/** @param {unknown} value @param {number} max */
const text = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');

/** Notch aberto? (batimento do host com menos de 15 s) */
function isAlive(paths, now = Date.now()) {
  try {
    return now - fs.statSync(paths.heartbeat).mtimeMs < ALIVE_MS;
  } catch {
    return false; // sem batimento = notch fechado
  }
}

const isGameMode = (paths) => fs.existsSync(paths.gameFlag);

/**
 * @param {{ claude: string, claudeRequests: string, heartbeat: string, gameFlag: string }} paths
 * @param {{ now?: () => number, pcName?: string }} [opcoes]
 */
function readPhoneState(paths, opcoes = {}) {
  const now = opcoes.now ? opcoes.now() : Date.now();
  const alive = isAlive(paths, now);
  const gameMode = isGameMode(paths);
  const sessions = [];
  try {
    for (const name of fs.readdirSync(paths.claude)) {
      if (!name.endsWith('.json')) continue;
      const file = path.join(paths.claude, name);
      try {
        const stat = fs.statSync(file);
        if (!stat.isFile() || now - stat.mtimeMs > SESSION_MAX_AGE_MS) continue;
        const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
        const state = raw && STATES[raw.estado];
        if (!state) continue;
        sessions.push({ project: text(raw.projeto, 60), state, title: text(raw.titulo, 100) });
      } catch {
        // arquivo ilegível ou pela metade: pula
      }
    }
  } catch {
    // sem a pasta: nenhuma sessão
  }
  sessions.sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.project.localeCompare(b.project));
  return {
    pc: { name: opcoes.pcName || os.hostname() },
    notch: { alive },
    gameMode,
    claude: { sessions: sessions.slice(0, SESSION_MAX), requests: listRequests(paths, { now: () => now, alive, gameMode }) },
  };
}

module.exports = { readPhoneState, isAlive, isGameMode, ALIVE_MS };
