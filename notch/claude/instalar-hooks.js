// Instala os hooks do notch no Claude Code (~/.claude/settings.json)
// Uso: node instalar-hooks.js            -> instala
//      node instalar-hooks.js --remover  -> remove so os hooks do notch
//      node instalar-hooks.js --verificar -> só confere e imprime um JSON (nunca grava nada)
// Antes de mexer, faz backup: settings.json.bak-<data-hora>
const fs = require('fs');
const path = require('path');
const os = require('os');

// NOTCH_CLAUDE_SETTINGS troca o arquivo (para testar sem mexer no ~/.claude real)
const ARQUIVO = process.env.NOTCH_CLAUDE_SETTINGS || path.join(os.homedir(), '.claude', 'settings.json');
const REMOVER = process.argv.includes('--remover');
const VERIFICAR = process.argv.includes('--verificar');
// Raiz estável (pasta com notch/claude): NOTCH_APP_DIR (pacote: a junção "atual", que sobrevive à troca de versão) ou, sem ela, esta pasta do clone.
// O Node resolve junção e link no __dirname, então só a variável faz o comando gravado apontar para o caminho estável.
const APP_DIR = process.env.NOTCH_APP_DIR ? path.resolve(process.env.NOTCH_APP_DIR) : '';
const HOOK = (APP_DIR ? path.join(APP_DIR, 'notch', 'claude', 'hook.js') : path.join(__dirname, 'hook.js')).replace(/\\/g, '/');   // caminho do hook.js com barras /
// Executável do começo do comando: NOTCH_NODE_CMD (ex.: o lançador notch-node) ou "node". Com espaço, / ou \ vai entre aspas, com barras /.
const NODE_PEDIDO = String(process.env.NOTCH_NODE_CMD || '').trim();
const NODE_CMD = /[\s/\\]/.test(NODE_PEDIDO) ? `"${NODE_PEDIDO.replace(/\\/g, '/')}"` : (NODE_PEDIDO || 'node');
// Variável mal configurada: não grava nada (o hook gravado não rodaria). Remover não usa o comando e passa sempre.
const ERRO_AMBIENTE = REMOVER ? '' : NODE_PEDIDO.includes('"') ? 'NOTCH_NODE_CMD não pode ter aspas'
  : (APP_DIR && !fs.existsSync(path.join(APP_DIR, 'notch', 'claude', 'hook.js'))) ? `NOTCH_APP_DIR sem notch/claude/hook.js: ${APP_DIR}` : '';
if (ERRO_AMBIENTE) {
  console.error(ERRO_AMBIENTE + '; nada foi alterado.');
  if (VERIFICAR) console.log(JSON.stringify({ valido: false, arquivo: ARQUIVO, hookJs: HOOK, erro: ERRO_AMBIENTE }));
  process.exitCode = 1;
  return;   // o módulo do Node é uma função: encerra aqui sem process.exit
}
const MARCA = 'notch/claude/hook.js';   // identifica um hook do notch, em qualquer pasta (repo movido, outro worktree)
const norm = (texto) => String(texto || '').replace(/\\/g, '/').toLowerCase();

// Eventos do Claude Code que o hook.js trata (o hook descobre o evento pelo stdin)
// matcher '*' = qualquer ferramenta | async = roda em segundo plano, sem atrasar o Claude | timeout em segundos
const EVENTOS = {
  SessionStart: {},                                   // sessão aberta
  UserPromptSubmit: {},                               // você mandou mensagem
  PreToolUse: { matcher: '*', async: true },          // vai usar uma ferramenta (atividade + diff no notch)
  PostToolUse: { matcher: '*' },                      // terminou a ferramenta (volta a trabalhar depois de permissão)
  PermissionRequest: { matcher: '*', timeout: 600 },  // pede permissão: espera Permitir/Negar no Notch 2.0
  Notification: {},                                   // esperando você
  Stop: {},                                           // terminou a resposta
  StopFailure: {},                                    // turno acabou por erro da API (rate_limit = acabou o limite)
  SubagentStart: { async: true },                     // subagente começou (painel de agentes do notch)
  SubagentStop: { async: true },                      // subagente terminou (o hook nunca escreve no stdout: senão o subagente continua)
  PostToolUseFailure: { matcher: 'Agent|Task', async: true }, // ferramenta Agent falhou
  SessionEnd: {}                                      // sessão fechada (apaga do notch)
};

// --verificar: confere cada evento (ok | falta | caminho-errado | opcoes-diferentes) e lista os duplicados. Não grava nem faz backup.
// Arquivo inexistente conta como "tudo falta"; JSON inválido sai com código 1.
function verificar() {
  let cfg = {};
  if (fs.existsSync(ARQUIVO)) {
    try {
      cfg = JSON.parse(fs.readFileSync(ARQUIVO, 'utf8'));
      if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error('não é um objeto JSON');
    } catch (e) {
      console.log(JSON.stringify({ valido: false, arquivo: ARQUIVO, hookJs: HOOK, erro: String(e.message) }));
      return 1;
    }
  }
  const hooks = cfg.hooks && typeof cfg.hooks === 'object' && !Array.isArray(cfg.hooks) ? cfg.hooks : {};
  const doNotch = (evento) =>
    (Array.isArray(hooks[evento]) ? hooks[evento] : []).flatMap((g) =>
      (g && Array.isArray(g.hooks) ? g.hooks : []).filter((h) => norm(h && h.command).includes(MARCA)).map((h) => ({ g, h })));
  const eventos = {};
  const duplicados = [];
  for (const [evento, opcoes] of Object.entries(EVENTOS)) {
    const todos = doNotch(evento);
    const meus = todos.filter(({ h }) => norm(h.command).includes(norm(HOOK)));
    if (todos.length > 1) duplicados.push(evento);
    if (!todos.length) { eventos[evento] = 'falta'; continue; }
    if (!meus.length) { eventos[evento] = 'caminho-errado'; continue; }
    const { g, h } = meus[0];
    const igual = norm(h.command) === norm(`${NODE_CMD} "${HOOK}" ${evento}`)
      && Boolean(h.async) === Boolean(opcoes.async)
      && (h.timeout || 0) === (opcoes.timeout || 0)
      && (g.matcher || '') === (opcoes.matcher || '');
    eventos[evento] = igual ? 'ok' : 'opcoes-diferentes';
  }
  // Eventos que versões antigas instalaram e saíram da lista
  const extras = Object.keys(hooks).filter((e) => !EVENTOS[e] && doNotch(e).length);
  console.log(JSON.stringify({ valido: true, arquivo: ARQUIVO, existe: fs.existsSync(ARQUIVO), hookJs: HOOK, eventos, duplicados, extras }));
  return 0;
}
if (VERIFICAR) {
  process.exitCode = verificar();
  return;   // o módulo do Node é uma função: encerra aqui sem process.exit (que pode cortar a saída)
}

// Le o settings.json atual (ou comeca vazio)
let config = {};
if (fs.existsSync(ARQUIVO)) {
  try {
    config = JSON.parse(fs.readFileSync(ARQUIVO, 'utf8'));
  } catch (e) {
    console.error('settings.json invalido, nada foi alterado:', e.message);
    process.exit(1);
  }
  const backup = ARQUIVO + '.bak-' + new Date().toISOString().replace(/[:.]/g, '-');
  fs.copyFileSync(ARQUIVO, backup);
  console.log('Backup:', backup);
} else {
  fs.mkdirSync(path.dirname(ARQUIVO), { recursive: true });
}

config.hooks = config.hooks || {};

// Eventos que versões antigas instalaram e não estão mais na lista: só remove
const TODOS = [...new Set([...Object.keys(EVENTOS), ...Object.keys(config.hooks)])];

for (const evento of TODOS) {
  const opcoes = EVENTOS[evento];
  // Remove entradas antigas do notch (identificadas por notch/claude/hook.js, de qualquer pasta: repo movido ou outro worktree não deixa duplicata)
  const grupos = (config.hooks[evento] || [])
    .map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !norm(h.command).includes(MARCA)) }))
    .filter((g) => g.hooks.length > 0);

  if (!REMOVER && opcoes) {
    const hook = { type: 'command', command: `${NODE_CMD} "${HOOK}" ${evento}` };
    if (opcoes.async) hook.async = true;
    if (opcoes.timeout) hook.timeout = opcoes.timeout;
    const grupo = { hooks: [hook] };
    if (opcoes.matcher) grupo.matcher = opcoes.matcher;
    grupos.push(grupo);
  }

  if (grupos.length) config.hooks[evento] = grupos;
  else delete config.hooks[evento];
}
if (!Object.keys(config.hooks).length) delete config.hooks;

fs.writeFileSync(ARQUIVO, JSON.stringify(config, null, 2));
console.log(REMOVER ? 'Hooks do notch removidos.' : 'Hooks do notch instalados em ' + ARQUIVO);
