// Instala a status line do notch no Claude Code (~/.claude/settings.json)
// Uso: node instalar-statusline.js            -> instala
//      node instalar-statusline.js --remover  -> remove (volta a status line que existia antes, se havia)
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

// NOTCH_CLAUDE_SETTINGS troca o arquivo (para testar sem mexer no ~/.claude real)
const ARQUIVO = process.env.NOTCH_CLAUDE_SETTINGS || path.join(os.homedir(), '.claude', 'settings.json');
const BASE = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'gustavo-notch');
const ORIGINAL = path.join(BASE, 'statusline-original.json');
const SCRIPT = path.join(__dirname, 'statusline.js').replace(/\\/g, '/');   // caminho com barras /: o Git Bash come as invertidas
const MARCA = 'notch/claude/statusline.js';
const REMOVER = process.argv.includes('--remover');

const comandoNosso = (encadear) => `node "${SCRIPT}"${encadear ? ' --encadear' : ''}`;
const ehNosso = (sl) => Boolean(sl && typeof sl.command === 'string' && sl.command.replace(/\\/g, '/').toLowerCase().includes(MARCA));
const temComando = (sl) => Boolean(sl && typeof sl === 'object' && typeof sl.command === 'string' && sl.command.trim());

function lerJson(arquivo) {
  try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch { return null; }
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
  const pastas = new Set([process.cwd(), path.resolve(__dirname, '..', '..')]);
  for (const pasta of pastas) {
    for (const nome of ['settings.json', 'settings.local.json']) {
      const projeto = path.join(pasta, '.claude', nome);
      if (path.resolve(projeto) === path.resolve(ARQUIVO)) continue;
      const c = lerJson(projeto);
      if (c && temComando(c.statusLine) && !ehNosso(c.statusLine)) {
        console.log(`Atenção: ${projeto} tem uma status line própria, que tem precedência sobre a do usuário nesse projeto.`);
      }
    }
  }
}
