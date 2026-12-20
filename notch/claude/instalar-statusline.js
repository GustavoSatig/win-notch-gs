// Instala a status line do notch no Claude Code (~/.claude/settings.json)
// Uso: node instalar-statusline.js            -> instala
//      node instalar-statusline.js --remover  -> remove (volta a status line que existia antes, se havia)
//      node instalar-statusline.js --verificar -> só confere e imprime um JSON (nunca grava nada)
// Casos:
//   sem status line      -> grava a do notch
//   já é a do notch      -> só atualiza o caminho do script (rodar de novo não muda mais nada)
//   é de outra pessoa    -> guarda a original em %LOCALAPPDATA%\gustavo-notch\statusline-original.json e grava a do notch com
//                           --encadear (ela roda a original e mostra a saída dela; padding e refreshInterval são mantidos)
// Nunca mexe em status line de terceiros ao remover. settings.json inválido: nada é alterado (sai com código 1).
// Antes de gravar faz backup: settings.json.bak-<data-hora>
const fs = require('fs');
const path = require('path');
const os = require('os');

// dados.js define a pasta de dados; sem ele, o caminho de sempre
/** @type {() => string} */
let dataDir;
try { dataDir = require('./dados').dataDir; } catch { dataDir = () => path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'gustavo-notch'); }

// NOTCH_CLAUDE_SETTINGS troca o arquivo (para testar sem mexer no ~/.claude real)
const ARQUIVO = process.env.NOTCH_CLAUDE_SETTINGS || path.join(os.homedir(), '.claude', 'settings.json');
const BASE = dataDir();
const ORIGINAL = path.join(BASE, 'statusline-original.json');
const MARCA = 'notch/claude/statusline.js';
const REMOVER = process.argv.includes('--remover');
const VERIFICAR = process.argv.includes('--verificar');
// Raiz estável (pasta com notch/claude): NOTCH_APP_DIR (pacote: a junção "atual", que sobrevive à troca de versão) ou, sem ela, esta pasta do clone.
// O Node resolve junção e link no __dirname, então só a variável faz o comando gravado apontar para o caminho estável.
const APP_DIR = process.env.NOTCH_APP_DIR ? path.resolve(process.env.NOTCH_APP_DIR) : '';
const SCRIPT = (APP_DIR ? path.join(APP_DIR, 'notch', 'claude', 'statusline.js') : path.join(__dirname, 'statusline.js')).replace(/\\/g, '/');   // caminho com barras /: o Git Bash come as invertidas
// Executável do começo do comando: NOTCH_NODE_CMD (ex.: o lançador notch-node) ou "node". Com espaço, / ou \ vai entre aspas, com barras /.
const NODE_PEDIDO = String(process.env.NOTCH_NODE_CMD || '').trim();
const NODE_CMD = /[\s/\\]/.test(NODE_PEDIDO) ? `"${NODE_PEDIDO.replace(/\\/g, '/')}"` : (NODE_PEDIDO || 'node');
// Variável mal configurada: não grava nada (a status line gravada não rodaria). Remover não usa o comando e passa sempre.
const ERRO_AMBIENTE = REMOVER ? '' : NODE_PEDIDO.includes('"') ? 'NOTCH_NODE_CMD não pode ter aspas'
  : (APP_DIR && !fs.existsSync(path.join(APP_DIR, 'notch', 'claude', 'statusline.js'))) ? `NOTCH_APP_DIR sem notch/claude/statusline.js: ${APP_DIR}` : '';
if (ERRO_AMBIENTE) {
  console.error(ERRO_AMBIENTE + '; nada foi alterado.');
  if (VERIFICAR) console.log(JSON.stringify({ estado: 'error', comando: '', caminhoCerto: false, projetos: [], erro: ERRO_AMBIENTE }));
  process.exitCode = 1;
  return;   // o módulo do Node é uma função: encerra aqui sem process.exit
}

const comandoNosso = (encadear) => `${NODE_CMD} "${SCRIPT}"${encadear ? ' --encadear' : ''}`;
const ehNosso = (sl) => Boolean(sl && typeof sl.command === 'string' && sl.command.replace(/\\/g, '/').toLowerCase().includes(MARCA));
const temComando = (sl) => Boolean(sl && typeof sl === 'object' && typeof sl.command === 'string' && sl.command.trim());

function lerJson(arquivo) {
  try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch { return null; }
}

// Status lines de projeto (.claude/settings.json ou settings.local.json) que não são a do notch: valem mais que a do usuário nesse projeto
function statusLinesDeProjeto() {
  const achadas = [];
  const pastas = new Set([process.cwd(), path.resolve(__dirname, '..', '..'), ...(APP_DIR ? [APP_DIR] : [])]);
  for (const pasta of pastas) {
    for (const nome of ['settings.json', 'settings.local.json']) {
      const projeto = path.join(pasta, '.claude', nome);
      if (path.resolve(projeto) === path.resolve(ARQUIVO)) continue;
      const c = lerJson(projeto);
      if (c && temComando(c.statusLine) && !ehNosso(c.statusLine)) achadas.push({ arquivo: projeto, comando: c.statusLine.command });
    }
  }
  return achadas;
}

// --verificar: estado da status line no settings.json (ours | chained | other | none | error). Não grava nem faz backup.
function verificar() {
  let cfg = {};
  if (fs.existsSync(ARQUIVO)) {
    try {
      cfg = JSON.parse(fs.readFileSync(ARQUIVO, 'utf8'));
      if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error('não é um objeto JSON');
    } catch (e) {
      console.log(JSON.stringify({ estado: 'error', comando: '', caminhoCerto: false, projetos: [], erro: String(e.message) }));
      return 1;
    }
  }
  const sl = cfg.statusLine;
  const comando = temComando(sl) ? sl.command : '';
  let estado = 'none';
  if (comando) estado = ehNosso(sl) ? (/\s--encadear(\s|$)/.test(comando) ? 'chained' : 'ours') : 'other';
  const caminhoCerto = estado === 'ours' || estado === 'chained' ? comando.replace(/\\/g, '/').toLowerCase().includes(SCRIPT.toLowerCase()) : false;
  console.log(JSON.stringify({ estado, comando, caminhoCerto, projetos: statusLinesDeProjeto() }));
  return 0;
}
if (VERIFICAR) {
  process.exitCode = verificar();
  return;   // o módulo do Node é uma função: encerra aqui sem process.exit (que pode cortar a saída)
}

// Le o settings.json atual (ou começa vazio)
let config = {};
let existe = false;
if (fs.existsSync(ARQUIVO)) {
  existe = true;
  try {
    config = JSON.parse(fs.readFileSync(ARQUIVO, 'utf8'));
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('não é um objeto JSON');
  } catch (e) {
    console.error('settings.json inválido, nada foi alterado:', e.message);
    process.exit(1);
  }
}
const antes = JSON.stringify(config);
const atual = config.statusLine;

let resultado;
if (REMOVER) {
  if (!temComando(atual) || !ehNosso(atual)) {
    resultado = 'Nada a remover: a status line atual não é a do notch (não mexi).';
  } else if (/\s--encadear(\s|$)/.test(atual.command)) {
    const original = lerJson(ORIGINAL);
    if (temComando(original)) {
      config.statusLine = original;
      resultado = 'Status line removida; a original foi restaurada.';
    } else {
      delete config.statusLine;
      resultado = 'Status line removida (o arquivo da original não foi encontrado, então ficou sem status line).';
    }
    fs.rmSync(ORIGINAL, { force: true });
  } else {
    delete config.statusLine;
    fs.rmSync(ORIGINAL, { force: true });
    resultado = 'Status line do notch removida.';
  }
} else if (!temComando(atual)) {
  config.statusLine = { type: 'command', command: comandoNosso(false) };
  resultado = 'Status line do notch instalada.';
} else if (ehNosso(atual)) {
  const encadeada = /\s--encadear(\s|$)/.test(atual.command);
  config.statusLine = { ...atual, type: 'command', command: comandoNosso(encadeada) };
  resultado = encadeada ? 'Status line do notch já instalada (encadeada com a original); caminho conferido.' : 'Status line do notch já instalada; caminho conferido.';
} else {
  fs.mkdirSync(BASE, { recursive: true });
  fs.writeFileSync(ORIGINAL, JSON.stringify(atual, null, 2));
  config.statusLine = { ...atual, type: 'command', command: comandoNosso(true) };
  resultado = `Status line do notch instalada e encadeada com a que você já tinha (guardada em ${ORIGINAL}).`;
}

if (JSON.stringify(config) !== antes) {
  if (existe) {
    const backup = ARQUIVO + '.bak-' + new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(ARQUIVO, backup);
    console.log('Backup:', backup);
  } else {
    fs.mkdirSync(path.dirname(ARQUIVO), { recursive: true });
  }
  fs.writeFileSync(ARQUIVO, JSON.stringify(config, null, 2));
}
console.log(resultado);

// Aviso: status line de projeto (.claude/settings.json ou settings.local.json) vale mais que a do usuário
if (!REMOVER) {
  for (const { arquivo } of statusLinesDeProjeto()) {
    console.log(`Atenção: ${arquivo} tem uma status line própria, que tem precedência sobre a do usuário nesse projeto.`);
  }
}
