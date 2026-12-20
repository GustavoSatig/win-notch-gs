// Instaladores (--verificar, instalar, --remover) e vscode-terminal.js, tudo em pasta temporária:
// nunca mexem no ~/.claude nem nas configurações reais do VS Code (NOTCH_CLAUDE_SETTINGS e NOTCH_VSCODE_SETTINGS)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { CLAUDE } = require('./ajuda');

// As variáveis do pacote não podem vazar do ambiente de quem roda o teste (os casos que precisam delas passam por rodar())
delete process.env.NOTCH_APP_DIR; delete process.env.NOTCH_NODE_CMD;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-instaladores-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const ok = (cond, nome, extra) => assert.ok(cond, extra === undefined ? nome : `${nome}: ${JSON.stringify(extra)}`);
let r, antes, cfg, conteudo;

function rodar(script, args, env) {
  const r = spawnSync(process.execPath, [path.join(CLAUDE, script), ...args], { encoding: 'utf8', env: { ...process.env, LOCALAPPDATA: path.join(tmp, 'local'), NOTCH_DATA_DIR: path.join(tmp, 'local', 'gustavo-notch'), ...env } });
  let json = null;
  try { json = JSON.parse(r.stdout.trim().split(/\r?\n/).filter((l) => l.startsWith('{')).pop()); } catch { /* sem json */ }
  return { code: r.status, out: r.stdout, err: r.stderr, json };
}

test('instalar-hooks: verificar, instalar, remover e preservar hooks de terceiros', () => {
const S = path.join(tmp, 'settings.json');
const envH = { NOTCH_CLAUDE_SETTINGS: S };
r = rodar('instalar-hooks.js', ['--verificar'], envH);
ok(r.code === 0 && r.json.valido && r.json.existe === false, 'hooks: arquivo inexistente', r.json);
ok(Object.values(r.json.eventos).every((v) => v === 'falta') && Object.keys(r.json.eventos).length === 12, 'hooks: 12 eventos, todos falta');
ok(!fs.existsSync(S), 'hooks: verificar nao criou o arquivo');

r = rodar('instalar-hooks.js', [], envH);
ok(r.code === 0, 'hooks: instalar', r.err);
antes = fs.statSync(S).mtimeMs; conteudo = fs.readFileSync(S, 'utf8');
r = rodar('instalar-hooks.js', ['--verificar'], envH);
ok(r.json.valido && Object.values(r.json.eventos).every((v) => v === 'ok') && r.json.duplicados.length === 0, 'hooks: completo = tudo ok', r.json);
ok(fs.statSync(S).mtimeMs === antes && fs.readFileSync(S, 'utf8') === conteudo, 'hooks: mtime e conteudo iguais');
ok(fs.readdirSync(tmp).filter((n) => n.includes('.bak-')).length === 0, "hooks: verificar nao fez backup");

// faltando 2
cfg = JSON.parse(fs.readFileSync(S, 'utf8'));
delete cfg.hooks.Stop; delete cfg.hooks.SessionEnd;
fs.writeFileSync(S, JSON.stringify(cfg, null, 2));
antes = fs.statSync(S).mtimeMs;
r = rodar('instalar-hooks.js', ['--verificar'], envH);
ok(r.json.eventos.Stop === 'falta' && r.json.eventos.SessionEnd === 'falta' && Object.values(r.json.eventos).filter((v) => v === 'ok').length === 10, 'hooks: faltando 2', r.json.eventos);
ok(fs.statSync(S).mtimeMs === antes, 'hooks: mtime igual (faltando 2)');

// caminho errado
cfg = JSON.parse(fs.readFileSync(S, 'utf8'));
cfg.hooks.Notification[0].hooks[0].command = 'node "d:/outro/lugar/notch/claude/hook.js" Notification';
fs.writeFileSync(S, JSON.stringify(cfg, null, 2));
r = rodar('instalar-hooks.js', ['--verificar'], envH);
ok(r.json.eventos.Notification === 'caminho-errado', 'hooks: caminho errado', r.json.eventos);

// reinstalar limpa o caminho errado e repoe os que faltam, sem duplicar
r = rodar('instalar-hooks.js', [], envH);
r = rodar('instalar-hooks.js', ['--verificar'], envH);
ok(Object.values(r.json.eventos).every((v) => v === 'ok') && r.json.duplicados.length === 0, 'hooks: reinstalar conserta caminho errado e faltantes', r.json);

// duplicado
cfg = JSON.parse(fs.readFileSync(S, 'utf8'));
cfg.hooks.Stop.push(JSON.parse(JSON.stringify(cfg.hooks.Stop[0])));
fs.writeFileSync(S, JSON.stringify(cfg, null, 2));
r = rodar('instalar-hooks.js', ['--verificar'], envH);
ok(r.json.duplicados.includes('Stop'), 'hooks: duplicado', r.json.duplicados);

// opcoes diferentes
cfg = JSON.parse(fs.readFileSync(S, 'utf8'));
cfg.hooks.Stop.pop();
delete cfg.hooks.PreToolUse[0].hooks[0].async;
fs.writeFileSync(S, JSON.stringify(cfg, null, 2));
r = rodar('instalar-hooks.js', ['--verificar'], envH);
ok(r.json.eventos.PreToolUse === 'opcoes-diferentes', 'hooks: opcoes diferentes', r.json.eventos);

// hook de terceiros nao entra na conta nem e removido
cfg = JSON.parse(fs.readFileSync(S, 'utf8'));
cfg.hooks.Stop.push({ hooks: [{ type: 'command', command: 'echo outro' }] });
fs.writeFileSync(S, JSON.stringify(cfg, null, 2));
rodar('instalar-hooks.js', [], envH);
ok(JSON.parse(fs.readFileSync(S, 'utf8')).hooks.Stop.some((g) => g.hooks.some((h) => h.command === 'echo outro')), 'hooks: instalar preserva hook de terceiros');
r = rodar('instalar-hooks.js', ['--remover'], envH);
cfg = JSON.parse(fs.readFileSync(S, 'utf8'));
ok(Object.keys(cfg.hooks).length === 1 && cfg.hooks.Stop.length === 1, 'hooks: remover deixa so o de terceiros', cfg);
r = rodar('instalar-hooks.js', ['--verificar'], envH);
ok(Object.values(r.json.eventos).every((v) => v === 'falta'), 'hooks: apos remover, tudo falta');

// invalido
fs.writeFileSync(S, '{ "hooks": ');
antes = fs.statSync(S).mtimeMs;
r = rodar('instalar-hooks.js', ['--verificar'], envH);
ok(r.code === 1 && r.json.valido === false, 'hooks: invalido sai com 1', { code: r.code, json: r.json });
ok(fs.statSync(S).mtimeMs === antes, 'hooks: mtime igual (invalido)');
});

test('instalar-statusline: estados e aviso de status line de projeto', () => {
const S2 = path.join(tmp, 'sl', 'settings.json');
fs.mkdirSync(path.dirname(S2), { recursive: true });
const envS = { NOTCH_CLAUDE_SETTINGS: S2 };
r = rodar('instalar-statusline.js', ['--verificar'], envS);
ok(r.code === 0 && r.json.estado === 'none' && r.json.caminhoCerto === false, 'statusline: inexistente = none', r.json);
ok(!fs.existsSync(S2), 'statusline: verificar nao criou arquivo');
rodar('instalar-statusline.js', [], envS);
antes = fs.statSync(S2).mtimeMs;
r = rodar('instalar-statusline.js', ['--verificar'], envS);
ok(r.json.estado === 'ours' && r.json.caminhoCerto === true, 'statusline: ours com caminho certo', r.json);
ok(fs.statSync(S2).mtimeMs === antes, 'statusline: mtime igual');
cfg = JSON.parse(fs.readFileSync(S2, 'utf8'));
cfg.statusLine.command = 'node "d:/velho/notch/claude/statusline.js"';
fs.writeFileSync(S2, JSON.stringify(cfg));
r = rodar('instalar-statusline.js', ['--verificar'], envS);
ok(r.json.estado === 'ours' && r.json.caminhoCerto === false, 'statusline: ours com caminho errado', r.json);
cfg.statusLine.command = `node "${CLAUDE.replace(/\\/g, '/')}/statusline.js" --encadear`;
fs.writeFileSync(S2, JSON.stringify(cfg));
r = rodar('instalar-statusline.js', ['--verificar'], envS);
ok(r.json.estado === 'chained' && r.json.caminhoCerto === true, 'statusline: chained', r.json);
cfg.statusLine = { type: 'command', command: 'bash ~/minha.sh' };
fs.writeFileSync(S2, JSON.stringify(cfg));
r = rodar('instalar-statusline.js', ['--verificar'], envS);
ok(r.json.estado === 'other' && r.json.comando === 'bash ~/minha.sh', 'statusline: other', r.json);
// status line de projeto: cwd com .claude/settings.json proprio
const proj = path.join(tmp, 'proj'); fs.mkdirSync(path.join(proj, '.claude'), { recursive: true });
fs.writeFileSync(path.join(proj, '.claude', 'settings.json'), JSON.stringify({ statusLine: { type: 'command', command: 'echo projeto' } }));
const rp = spawnSync(process.execPath, [path.join(CLAUDE, 'instalar-statusline.js'), '--verificar'], { cwd: proj, encoding: 'utf8', env: { ...process.env, ...envS, LOCALAPPDATA: path.join(tmp, 'local'), NOTCH_DATA_DIR: path.join(tmp, 'local', 'gustavo-notch') } });
const jp = JSON.parse(rp.stdout.trim());
ok(jp.projetos.length === 1 && jp.projetos[0].comando === 'echo projeto', 'statusline: projeto com status line propria', jp);
fs.writeFileSync(S2, '{ nao e json');
r = rodar('instalar-statusline.js', ['--verificar'], envS);
ok(r.code === 1 && r.json.estado === 'error', 'statusline: invalido sai com 1', { code: r.code, json: r.json });
// instalar ainda funciona e aviso de projeto segue
fs.writeFileSync(S2, '{}');
const ri = spawnSync(process.execPath, [path.join(CLAUDE, 'instalar-statusline.js')], { cwd: proj, encoding: 'utf8', env: { ...process.env, ...envS, LOCALAPPDATA: path.join(tmp, 'local'), NOTCH_DATA_DIR: path.join(tmp, 'local', 'gustavo-notch') } });
ok(ri.status === 0 && ri.stdout.includes('Atenção') && ri.stdout.includes('instalada'), 'statusline: instalar mantem aviso de projeto', ri.stdout);
});

test('vscode-terminal: ligar, desligar, formato do arquivo e comentários', () => {
const V = path.join(tmp, 'Code', 'User', 'settings.json');
fs.mkdirSync(path.dirname(V), { recursive: true });
const envV = { NOTCH_VSCODE_SETTINGS: V };
r = rodar('vscode-terminal.js', ['--verificar'], envV);
ok(r.code === 0 && r.json.estado === 'off', 'vscode: sem arquivo = off', r.json);
ok(!fs.existsSync(V), 'vscode: verificar nao criou arquivo');
r = rodar('vscode-terminal.js', ['--ligar'], envV);
ok(r.code === 0 && r.json.mudou === true && r.json.estado === 'on' && r.json.backup === null, 'vscode: ligar sem arquivo cria', r.json);
ok(JSON.parse(fs.readFileSync(V, 'utf8'))['claudeCode.useTerminal'] === true, 'vscode: chave gravada');
const unico = fs.statSync(V).mtimeMs;
r = rodar('vscode-terminal.js', ['--ligar'], envV);
ok(r.code === 0 && r.json.mudou === false && fs.statSync(V).mtimeMs === unico, 'vscode: idempotente (nao grava)');
ok(!fs.readdirSync(path.dirname(V)).some((n) => n.includes('.bak-')), 'vscode: idempotente nao faz backup');
r = rodar('vscode-terminal.js', ['--verificar'], envV);
ok(r.json.estado === 'on', 'vscode: verificar on');

// outras chaves, indentacao de 2, CRLF, BOM
fs.writeFileSync(V, '\ufeff{\r\n  "editor.fontSize": 14,\r\n  "files.autoSave": "afterDelay"\r\n}\r\n');
r = rodar('vscode-terminal.js', ['--ligar'], envV);
const novo = fs.readFileSync(V, 'utf8');
ok(r.json.mudou && r.json.backup && fs.existsSync(r.json.backup), 'vscode: backup criado', r.json);
ok(fs.readFileSync(r.json.backup, 'utf8').includes('"editor.fontSize": 14') && !fs.readFileSync(r.json.backup, 'utf8').includes('useTerminal'), 'vscode: backup tem o conteudo antigo');
ok(novo.charCodeAt(0) === 0xfeff && novo.includes('\r\n  "editor.fontSize": 14') && novo.endsWith('}\r\n') && !/[^\r]\n/.test(novo), 'vscode: mantem BOM, CRLF e indentacao 2', JSON.stringify(novo));
const obj = JSON.parse(novo.slice(1));
ok(obj['editor.fontSize'] === 14 && obj['files.autoSave'] === 'afterDelay' && obj['claudeCode.useTerminal'] === true, 'vscode: outras chaves preservadas', obj);

// tabs
fs.writeFileSync(V, '{\n\t"a": 1\n}');
rodar('vscode-terminal.js', ['--ligar'], envV);
ok(fs.readFileSync(V, 'utf8') === '{\n\t"a": 1,\n\t"claudeCode.useTerminal": true\n}', 'vscode: indentacao com tab e sem quebra no fim', JSON.stringify(fs.readFileSync(V, 'utf8')));

// desligar
r = rodar('vscode-terminal.js', ['--desligar'], envV);
ok(r.json.mudou && !('claudeCode.useTerminal' in JSON.parse(fs.readFileSync(V, 'utf8'))) && r.json.estado === 'off', 'vscode: desligar tira a chave', r.json);
r = rodar('vscode-terminal.js', ['--desligar'], envV);
ok(r.json.mudou === false, 'vscode: desligar idempotente');

// comentarios: codigo 2 e nada muda
const comentado = '{\n  // meu comentario\n  "a": 1\n}\n';
fs.writeFileSync(V, comentado);
const bk = fs.readdirSync(path.dirname(V)).length; const mt = fs.statSync(V).mtimeMs;
r = rodar('vscode-terminal.js', ['--ligar'], envV);
ok(r.code === 2 && fs.readFileSync(V, 'utf8') === comentado && fs.statSync(V).mtimeMs === mt && fs.readdirSync(path.dirname(V)).length === bk, 'vscode: comentarios = codigo 2 e nada muda', { code: r.code, json: r.json });
r = rodar('vscode-terminal.js', ['--verificar'], envV);
ok(r.code === 0 && r.json.estado === 'unknown' && r.json.comentarios === true, 'vscode: verificar com comentarios = unknown', r.json);

// sem VS Code
r = rodar('vscode-terminal.js', ['--verificar'], { NOTCH_VSCODE_SETTINGS: path.join(tmp, 'naoexiste', 'User', 'settings.json') });
ok(r.code === 0 && r.json.estado === 'noVscode', 'vscode: sem pasta = noVscode', r.json);
r = rodar('vscode-terminal.js', [], envV);
ok(r.code === 1, 'vscode: sem argumento = codigo 1');
});

// ---------- raiz estável (NOTCH_APP_DIR) e executável do comando (NOTCH_NODE_CMD) ----------
const BARRAS = (p) => p.replace(/\\/g, '/');
const EVENTOS_12 = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PermissionRequest', 'Notification', 'Stop', 'StopFailure', 'SubagentStart', 'SubagentStop', 'PostToolUseFailure', 'SessionEnd'];
const todosOk = (j) => Object.values(j.eventos).every((v) => v === 'ok') && j.duplicados.length === 0;
const comandosHooks = (arquivo) => Object.values(JSON.parse(fs.readFileSync(arquivo, 'utf8')).hooks).flat().flatMap((g) => g.hooks.map((h) => h.command));

// Pasta de pacote falsa: <tmp>/<nome>/v1/notch/claude/{hook.js,statusline.js} e a junção <tmp>/<nome>/atual -> v1
function pacoteFalso(nome) {
  const base = path.join(tmp, nome);
  const v1 = path.join(base, 'v1');
  fs.mkdirSync(path.join(v1, 'notch', 'claude'), { recursive: true });
  fs.writeFileSync(path.join(v1, 'notch', 'claude', 'hook.js'), '// falso');
  fs.writeFileSync(path.join(v1, 'notch', 'claude', 'statusline.js'), '// falso');
  const atual = path.join(base, 'atual');
  fs.symlinkSync(v1, atual, 'junction');   // junção no Windows (sem admin), link simbólico no Linux
  return { base, v1, atual };
}

test('sem variáveis o comando é byte a byte o de sempre e um settings.json do formato antigo dá ok', () => {
  const S = path.join(tmp, 'antigo', 'settings.json');
  fs.mkdirSync(path.dirname(S), { recursive: true });
  const hookJs = BARRAS(path.join(CLAUDE, 'hook.js'));
  // O que o instalador gravava antes desta mudança, escrito à mão
  const antigo = { hooks: {} };
  for (const ev of EVENTOS_12) {
    const hook = { type: 'command', command: `node "${hookJs}" ${ev}` };
    if (['PreToolUse', 'SubagentStart', 'SubagentStop', 'PostToolUseFailure'].includes(ev)) hook.async = true;
    if (ev === 'PermissionRequest') hook.timeout = 600;
    const grupo = { hooks: [hook] };
    if (['PreToolUse', 'PostToolUse', 'PermissionRequest'].includes(ev)) grupo.matcher = '*';
    if (ev === 'PostToolUseFailure') grupo.matcher = 'Agent|Task';
    antigo.hooks[ev] = [grupo];
  }
  fs.writeFileSync(S, JSON.stringify(antigo, null, 2));
  r = rodar('instalar-hooks.js', ['--verificar'], { NOTCH_CLAUDE_SETTINGS: S });
  ok(r.code === 0 && todosOk(r.json), 'antigo: o formato do Avell continua ok', r.json);
  // E o que o instalador grava hoje, sem variáveis, é igual byte a byte ao antigo
  fs.rmSync(S);
  rodar('instalar-hooks.js', [], { NOTCH_CLAUDE_SETTINGS: S });
  assert.equal(fs.readFileSync(S, 'utf8'), JSON.stringify(antigo, null, 2));
  // status line
  const S2 = path.join(tmp, 'antigo', 'sl.json');
  rodar('instalar-statusline.js', [], { NOTCH_CLAUDE_SETTINGS: S2 });
  assert.equal(JSON.parse(fs.readFileSync(S2, 'utf8')).statusLine.command, `node "${BARRAS(path.join(CLAUDE, 'statusline.js'))}"`);
});

test('NOTCH_APP_DIR por uma junção grava o caminho da junção, não o da versão', () => {
  const { atual, v1 } = pacoteFalso('pacote-a');
  const S = path.join(tmp, 'pacote-a', 'settings.json');
  const env = { NOTCH_CLAUDE_SETTINGS: S, NOTCH_APP_DIR: atual };
  r = rodar('instalar-hooks.js', [], env);
  ok(r.code === 0, 'junção: instalar', r.err);
  const comandos = comandosHooks(S);
  ok(comandos.length === 12 && comandos.every((c) => c.startsWith(`node "${BARRAS(atual)}/notch/claude/hook.js" `)), 'junção: comando com o caminho de atual', comandos[0]);
  ok(!comandos.some((c) => c.includes(BARRAS(v1))), 'junção: nenhum comando com o caminho da versão');
  r = rodar('instalar-hooks.js', ['--verificar'], env);
  ok(r.json.hookJs === `${BARRAS(atual)}/notch/claude/hook.js` && todosOk(r.json), 'junção: verificar ok', r.json);
  // sem a variável, o clone daqui não bate: caminho-errado (a marca é a mesma, a pasta não)
  r = rodar('instalar-hooks.js', ['--verificar'], { NOTCH_CLAUDE_SETTINGS: S });
  ok(Object.values(r.json.eventos).every((v) => v === 'caminho-errado'), 'junção: outra raiz = caminho-errado', r.json.eventos);
  // a status line também
  const S2 = path.join(tmp, 'pacote-a', 'sl.json');
  rodar('instalar-statusline.js', [], { NOTCH_CLAUDE_SETTINGS: S2, NOTCH_APP_DIR: atual });
  assert.equal(JSON.parse(fs.readFileSync(S2, 'utf8')).statusLine.command, `node "${BARRAS(atual)}/notch/claude/statusline.js"`);
  r = rodar('instalar-statusline.js', ['--verificar'], { NOTCH_CLAUDE_SETTINGS: S2, NOTCH_APP_DIR: atual });
  ok(r.json.estado === 'ours' && r.json.caminhoCerto === true, 'junção: status line ok', r.json);
  // trocar de versão (a junção aponta para outra pasta) não muda nada gravado
  const v2 = path.join(tmp, 'pacote-a', 'v2');
  fs.mkdirSync(path.join(v2, 'notch', 'claude'), { recursive: true });
  fs.writeFileSync(path.join(v2, 'notch', 'claude', 'hook.js'), '// falso');
  fs.rmSync(atual, { recursive: true, force: true });   // só a junção (o alvo não é apagado)
  fs.symlinkSync(v2, atual, 'junction');
  ok(fs.existsSync(path.join(v1, 'notch', 'claude', 'hook.js')), 'junção: trocar o alvo não apagou a versão antiga');
  r = rodar('instalar-hooks.js', ['--verificar'], env);
  ok(todosOk(r.json), 'junção: depois de trocar de versão continua ok', r.json);
});

test('NOTCH_APP_DIR sem hook.js sai com 1 e não grava nada', () => {
  const vazia = path.join(tmp, 'pasta-vazia');
  fs.mkdirSync(path.join(vazia, 'notch', 'claude'), { recursive: true });
  const S = path.join(tmp, 'intacto', 'settings.json');
  fs.mkdirSync(path.dirname(S), { recursive: true });
  const original = JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo meu' }] }] }, statusLine: { type: 'command', command: 'echo sl' } });
  fs.writeFileSync(S, original);
  const mt = fs.statSync(S).mtimeMs;
  for (const [script, args] of [['instalar-hooks.js', []], ['instalar-hooks.js', ['--verificar']], ['instalar-statusline.js', []], ['instalar-statusline.js', ['--verificar']]]) {
    r = rodar(script, args, { NOTCH_CLAUDE_SETTINGS: S, NOTCH_APP_DIR: vazia });
    ok(r.code === 1 && r.err.includes('NOTCH_APP_DIR'), `vazia: ${script} ${args.join(' ')} sai com 1`, { code: r.code, err: r.err });
  }
  ok(fs.readFileSync(S, 'utf8') === original && fs.statSync(S).mtimeMs === mt, 'vazia: arquivo intacto');
  ok(!fs.readdirSync(path.dirname(S)).some((n) => n.includes('.bak-')), 'vazia: sem backup');
  ok(!fs.existsSync(path.join(tmp, 'local', 'gustavo-notch', 'statusline-original.json')), 'vazia: nada gravado na pasta de dados');
  // pasta que nem existe
  r = rodar('instalar-hooks.js', [], { NOTCH_CLAUDE_SETTINGS: S, NOTCH_APP_DIR: path.join(tmp, 'nao-existe') });
  ok(r.code === 1 && fs.readFileSync(S, 'utf8') === original, 'vazia: pasta inexistente sai com 1');
  // remover não precisa do caminho: tira só os do notch e funciona mesmo com a variável errada
  r = rodar('instalar-hooks.js', ['--remover'], { NOTCH_CLAUDE_SETTINGS: S, NOTCH_APP_DIR: vazia });
  ok(r.code === 0, 'vazia: remover funciona', r.err);
});

test('NOTCH_NODE_CMD: com espaço vai entre aspas, trocar de node dá opcoes-diferentes e reinstalar não duplica', () => {
  const S = path.join(tmp, 'nodecmd', 'settings.json');
  fs.mkdirSync(path.dirname(S), { recursive: true });
  const lancador = path.join(tmp, 'pasta com espaço', 'notch', 'claude', 'notch-node');
  r = rodar('instalar-hooks.js', [], { NOTCH_CLAUDE_SETTINGS: S });   // começa com "node" puro
  r = rodar('instalar-hooks.js', ['--verificar'], { NOTCH_CLAUDE_SETTINGS: S });
  ok(todosOk(r.json), 'node: ponto de partida ok');
  const env = { NOTCH_CLAUDE_SETTINGS: S, NOTCH_NODE_CMD: lancador };
  r = rodar('instalar-hooks.js', ['--verificar'], env);
  ok(Object.values(r.json.eventos).every((v) => v === 'opcoes-diferentes'), 'node: trocar de node = opcoes-diferentes', r.json.eventos);
  r = rodar('instalar-hooks.js', [], env);
  ok(r.code === 0, 'node: reinstalar', r.err);
  r = rodar('instalar-hooks.js', ['--verificar'], env);
  ok(todosOk(r.json), 'node: depois de reinstalar tudo ok e sem duplicados', r.json);
  const comandos = comandosHooks(S);
  ok(comandos.length === 12 && comandos.every((c) => c.startsWith(`"${BARRAS(lancador)}" "${BARRAS(path.join(CLAUDE, 'hook.js'))}" `)), 'node: comando com o lançador entre aspas', comandos[0]);
  // e voltar para "node" também não duplica
  rodar('instalar-hooks.js', [], { NOTCH_CLAUDE_SETTINGS: S });
  r = rodar('instalar-hooks.js', ['--verificar'], { NOTCH_CLAUDE_SETTINGS: S });
  ok(todosOk(r.json) && comandosHooks(S).length === 12, 'node: voltar para node não duplica', r.json);
  // sem espaço nem barra: igual ao padrão (sem aspas)
  r = rodar('instalar-hooks.js', ['--verificar'], { NOTCH_CLAUDE_SETTINGS: S, NOTCH_NODE_CMD: 'node' });
  ok(todosOk(r.json), 'node: NOTCH_NODE_CMD=node é o mesmo que ausente', r.json);
  // aspas no valor: recusa sem gravar
  const antes2 = fs.readFileSync(S, 'utf8');
  r = rodar('instalar-hooks.js', [], { NOTCH_CLAUDE_SETTINGS: S, NOTCH_NODE_CMD: 'a"b' });
  ok(r.code === 1 && fs.readFileSync(S, 'utf8') === antes2, 'node: aspas no valor saem com 1 sem gravar');
});

test('status line encadeada continua encadeada com NOTCH_APP_DIR e NOTCH_NODE_CMD', () => {
  const { atual } = pacoteFalso('pacote-b');
  const S = path.join(tmp, 'pacote-b', 'settings.json');
  const lancador = BARRAS(path.join(atual, 'notch', 'claude', 'notch-node'));
  const env = { NOTCH_CLAUDE_SETTINGS: S, NOTCH_APP_DIR: atual, NOTCH_NODE_CMD: lancador };
  fs.writeFileSync(S, JSON.stringify({ statusLine: { type: 'command', command: 'bash ~/minha.sh', padding: 2 } }));
  r = rodar('instalar-statusline.js', [], env);
  ok(r.code === 0, 'encadeada: instalar', r.err);
  let sl = JSON.parse(fs.readFileSync(S, 'utf8')).statusLine;
  assert.equal(sl.command, `"${lancador}" "${BARRAS(atual)}/notch/claude/statusline.js" --encadear`);
  ok(sl.padding === 2, 'encadeada: padding mantido');
  const original = JSON.parse(fs.readFileSync(path.join(tmp, 'local', 'gustavo-notch', 'statusline-original.json'), 'utf8'));
  ok(original.command === 'bash ~/minha.sh', 'encadeada: original guardada', original);
  r = rodar('instalar-statusline.js', ['--verificar'], env);
  ok(r.json.estado === 'chained' && r.json.caminhoCerto === true, 'encadeada: verificar = chained', r.json);
  // reinstalar mantém encadeada e não perde a original
  rodar('instalar-statusline.js', [], env);
  sl = JSON.parse(fs.readFileSync(S, 'utf8')).statusLine;
  ok(sl.command.endsWith('--encadear') && sl.command.startsWith(`"${lancador}"`), 'encadeada: reinstalar mantém encadeada', sl);
  // remover devolve a original
  rodar('instalar-statusline.js', ['--remover'], env);
  ok(JSON.parse(fs.readFileSync(S, 'utf8')).statusLine.command === 'bash ~/minha.sh', 'encadeada: remover restaura a original');
});
