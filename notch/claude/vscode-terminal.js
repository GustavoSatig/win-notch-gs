// Liga ou desliga "claudeCode.useTerminal" no settings.json do usuário do VS Code (a extensão do Claude Code abre no terminal
// em vez do painel gráfico; só no terminal a status line roda e o uso do limite chega ao notch).
// Uso: node vscode-terminal.js --verificar  -> imprime o estado (nunca grava)
//      node vscode-terminal.js --ligar      -> useTerminal = true
//      node vscode-terminal.js --desligar   -> tira a chave (volta ao padrão, que é false)
// Saída: uma linha de JSON { ok, estado, arquivo, mudou, backup, erro }. Estado: on | off | unknown | noVscode
// Códigos: 0 ok | 1 uso errado | 2 o arquivo tem comentários ou não é JSON puro (nada é alterado)
// Antes de gravar faz backup (settings.json.bak-<data-hora>) e mantém indentação, quebra de linha e BOM do arquivo.
// NOTCH_VSCODE_SETTINGS troca o arquivo (para testar sem mexer no VS Code real)
const fs = require('fs');
const path = require('path');
const os = require('os');

const CHAVE = 'claudeCode.useTerminal';
const ARQUIVO = process.env.NOTCH_VSCODE_SETTINGS
  || path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Code', 'User', 'settings.json');
const ACAO = ['--verificar', '--ligar', '--desligar'].find((a) => process.argv.includes(a));

function imprimir(resposta) {
  console.log(JSON.stringify({ arquivo: ARQUIVO, ...resposta }));
}

// Lê e entende o arquivo. Sem arquivo = objeto vazio (padrão do VS Code). JSON que não é puro (comentários, vírgula sobrando) = erro
function ler() {
  if (!fs.existsSync(ARQUIVO)) return { config: {}, existe: false, bom: false, indent: 4, eol: '\n', fim: true };
  const bruto = fs.readFileSync(ARQUIVO, 'utf8');
  const bom = bruto.charCodeAt(0) === 0xfeff;
  const texto = bom ? bruto.slice(1) : bruto;
  const eol = texto.includes('\r\n') ? '\r\n' : '\n';
  const recuo = /^([ \t]+)"/m.exec(texto);
  const indent = recuo ? (recuo[1].includes('\t') ? '\t' : recuo[1].length) : 4;
  let config = {};
  if (texto.trim()) {
    try {
      config = JSON.parse(texto);
      if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('não é um objeto JSON');
    } catch (e) {
      return { erro: `settings.json do VS Code não é JSON puro (comentários?): ${e.message}` };
    }
  }
  return { config, existe: true, bom, indent, eol, fim: !texto.trim() || /\n\s*$/.test(texto) };
}

function estadoDe(config) {
  return config[CHAVE] === true ? 'on' : 'off';
}

function main() {
  if (!ACAO) { imprimir({ ok: false, erro: 'Use --verificar, --ligar ou --desligar' }); return 1; }
  // Sem a pasta do VS Code do usuário não há o que ajustar
  if (!fs.existsSync(path.dirname(ARQUIVO)) && !fs.existsSync(path.resolve(path.dirname(ARQUIVO), '..'))) {
    imprimir({ ok: ACAO === '--verificar', estado: 'noVscode', mudou: false });
    return ACAO === '--verificar' ? 0 : 1;
  }
  const lido = ler();
  if (lido.erro) {
    imprimir({ ok: ACAO === '--verificar', estado: 'unknown', mudou: false, comentarios: true, erro: lido.erro });
    return ACAO === '--verificar' ? 0 : 2;
  }
  const estado = estadoDe(lido.config);
  if (ACAO === '--verificar') { imprimir({ ok: true, estado, mudou: false, comentarios: false }); return 0; }

  const ligar = ACAO === '--ligar';
  if ((ligar && estado === 'on') || (!ligar && !(CHAVE in lido.config))) {
    imprimir({ ok: true, estado, mudou: false });   // já está assim: não grava nem faz backup
    return 0;
  }
  const novo = { ...lido.config };
  if (ligar) novo[CHAVE] = true;
  else delete novo[CHAVE];

  let backup = null;
  if (lido.existe) {
    backup = ARQUIVO + '.bak-' + new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(ARQUIVO, backup);
  } else {
    fs.mkdirSync(path.dirname(ARQUIVO), { recursive: true });
  }
  let saida = JSON.stringify(novo, null, lido.indent);
  if (lido.eol === '\r\n') saida = saida.replace(/\n/g, '\r\n');
  if (lido.fim) saida += lido.eol;
  fs.writeFileSync(ARQUIVO, (lido.bom ? '﻿' : '') + saida);
  imprimir({ ok: true, estado: estadoDe(novo), mudou: true, backup });
  return 0;
}

try {
  process.exitCode = main();
} catch (e) {
  imprimir({ ok: false, estado: 'unknown', mudou: false, erro: String(e && e.message) });
  process.exitCode = 1;
}
