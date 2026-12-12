// O que o celular pode ver: PC, notch aberto, Modo Jogo, sessões do Claude e os pedidos de permissão pendentes.
// Sessões: nunca entram mensagem, prompt, alvo de ferramenta nem caminho. Entra só a atividade: uma categoria fixa
// (a lista ACTIVITY abaixo, tirada do `atividade.tipo` que o hook grava) e o instante em que ela começou.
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
/** `atividade.tipo` do hook -> categoria que o celular mostra. Tipo desconhecido (ou sem ferramenta) = "Pensando" */
const ACTIVITY = {
  editar: 'Editando arquivo',
  escrever: 'Editando arquivo',
  comando: 'Rodando comando',
  ler: 'Lendo arquivos',
  buscar: 'Pesquisando',
  web: 'Na web',
  agente: 'Rodando agentes',
};
const ACTIVITY_THINKING = 'Pensando';
const ACTIVITY_WAITING = 'Esperando você';

/** Categoria da sessão: esperando = "Esperando você"; trabalhando = pela ferramenta; pronto = nenhuma */
function activityOf(raw, state) {
  if (state === 'done') return null;
  if (state === 'waiting') return ACTIVITY_WAITING;
  const kind = raw && raw.atividade && typeof raw.atividade.tipo === 'string' ? raw.atividade.tipo : '';
  return Object.prototype.hasOwnProperty.call(ACTIVITY, kind) ? ACTIVITY[kind] : ACTIVITY_THINKING;
}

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
        const activity = activityOf(raw, state);
        // `atualizado` é quando o hook gravou a ferramenta atual; sem ele (ou no futuro) vale a data do arquivo
        const updated = Date.parse(raw.atualizado);
        const since = activity ? new Date(Number.isFinite(updated) && updated <= now + 60 * 1000 ? updated : stat.mtimeMs).toISOString() : null;
        sessions.push({ project: text(raw.projeto, 60), state, title: text(raw.titulo, 100), activity, since });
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
    // "Notch inteiro no celular" ligado no PC (marcador do host): a PWA troca a aba Agora pelo notch espelhado
    mirror: { enabled: Boolean(paths.mirrorOn) && fs.existsSync(paths.mirrorOn) },
    gameMode,
    claude: { sessions: sessions.slice(0, SESSION_MAX), requests: listRequests(paths, { now: () => now, alive, gameMode }) },
  };
}

module.exports = { readPhoneState, isAlive, isGameMode, ALIVE_MS };
