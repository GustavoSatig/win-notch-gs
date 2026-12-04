// Instala os hooks do notch no Claude Code (~/.claude/settings.json)
// Uso: node instalar-hooks.js            -> instala
//      node instalar-hooks.js --remover  -> remove so os hooks do notch
// Antes de mexer, faz backup: settings.json.bak-<data-hora>
const fs = require('fs');
const path = require('path');
const os = require('os');

// NOTCH_CLAUDE_SETTINGS troca o arquivo (para testar sem mexer no ~/.claude real)
const ARQUIVO = process.env.NOTCH_CLAUDE_SETTINGS || path.join(os.homedir(), '.claude', 'settings.json');
const HOOK = path.join(__dirname, 'hook.js').replace(/\\/g, '/');   // caminho do hook.js com barras /
const REMOVER = process.argv.includes('--remover');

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
  // Remove entradas antigas do notch (identificadas pelo caminho do hook.js; sem diferenciar maiúsculas: c:/ e C:/ são o mesmo)
  const grupos = (config.hooks[evento] || [])
    .map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !String(h.command || '').toLowerCase().includes(HOOK.toLowerCase())) }))
    .filter((g) => g.hooks.length > 0);

  if (!REMOVER && opcoes) {
    const hook = { type: 'command', command: `node "${HOOK}" ${evento}` };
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
