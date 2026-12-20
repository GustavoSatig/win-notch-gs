// Lançador notch-node (sh): node do PATH, Electron do pacote ou do clone como node, ou nada (sai com 0 e avisa no stderr).
// Precisa de um "sh" (Linux, WSL ou o Git Bash do Windows); sem ele os casos são pulados. Tudo em pasta temporária, com Electron falso.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { CLAUDE } = require('./ajuda');

const LANCADOR = path.join(CLAUDE, 'notch-node');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-node-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// caminho absoluto do sh (com o PATH vazio dos casos abaixo o Windows não acharia "sh" pelo nome)
const SH = process.platform === 'win32' ? String(spawnSync('where', ['sh'], { encoding: 'utf8' }).stdout || '').split(/\r?\n/)[0].trim() : '/bin/sh';
const semSh = !SH || spawnSync(SH, ['-c', 'exit 0']).error ? 'sem sh nesta máquina' : false;
// PATH vazio (uma pasta sem nada): o "node" do sistema não aparece e o notch-node só usa comandos internos do sh
const PATH_VAZIO = path.join(tmp, 'vazio');
fs.mkdirSync(PATH_VAZIO, { recursive: true });
const semNode = () => semSh || (spawnSync(SH, ['-c', 'command -v node'], { env: { ...process.env, PATH: PATH_VAZIO } }).stdout.length ? 'o sh desta máquina acha node mesmo com o PATH vazio' : false);
// o sh do Windows (Git Bash) quer caminhos com barras /
const sh = (p) => p.replace(/\\/g, '/');

// <raiz>/notch/claude/notch-node (cópia, com +x) e um script que mostra como foi chamado
function raiz(nome) {
  const r = path.join(tmp, nome);
  fs.mkdirSync(path.join(r, 'notch', 'claude'), { recursive: true });
  fs.copyFileSync(LANCADOR, path.join(r, 'notch', 'claude', 'notch-node'));
  fs.chmodSync(path.join(r, 'notch', 'claude', 'notch-node'), 0o755);
  fs.writeFileSync(path.join(r, 'notch', 'claude', 'x.js'), 'console.log("js:" + (process.env.ELECTRON_RUN_AS_NODE || "-") + ":" + process.argv.slice(2).join(","));');
  return r;
}
// Electron falso: um sh que imprime o ELECTRON_RUN_AS_NODE e os argumentos
function electronFalso(arquivo) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, '#!/bin/sh\necho "falso ELECTRON_RUN_AS_NODE=$ELECTRON_RUN_AS_NODE args=$*"\n');
  fs.chmodSync(arquivo, 0o755);
}
const rodar = (r, args, path_) => spawnSync(SH, [sh(path.join(r, 'notch', 'claude', 'notch-node')), ...args], { encoding: 'utf8', env: { ...process.env, PATH: path_ } });

test('notch-node: com node no PATH roda o node, sem tocar em ELECTRON_RUN_AS_NODE', { skip: semSh }, () => {
  const r = raiz('com-node');
  const out = spawnSync(SH, [sh(path.join(r, 'notch', 'claude', 'notch-node')), sh(path.join(r, 'notch', 'claude', 'x.js')), 'a', 'b'], { encoding: 'utf8', env: { ...process.env, ELECTRON_RUN_AS_NODE: '' } });
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout.trim(), 'js:-:a,b');
});

test('notch-node: sem node usa o Electron do pacote como node', { skip: semNode() }, () => {
  const r = raiz('pacote');
  electronFalso(path.join(r, 'electron', 'electron'));
  const out = rodar(r, ['x.js', '1', '2'], PATH_VAZIO);
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout.trim(), 'falso ELECTRON_RUN_AS_NODE=1 args=x.js 1 2');
});

test('notch-node: sem node e sem o do pacote usa o Electron do clone; o do pacote vence', { skip: semNode() }, () => {
  const r = raiz('clone');
  electronFalso(path.join(r, 'notch2', 'linux', 'node_modules', 'electron', 'dist', 'electron'));
  let out = rodar(r, ['x.js'], PATH_VAZIO);
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout.trim(), 'falso ELECTRON_RUN_AS_NODE=1 args=x.js');
  // com os dois, vale o do pacote
  electronFalso(path.join(r, 'electron', 'electron'));
  fs.writeFileSync(path.join(r, 'electron', 'electron'), '#!/bin/sh\necho "pacote $*"\n');
  out = rodar(r, ['y.js'], PATH_VAZIO);
  assert.equal(out.stdout.trim(), 'pacote y.js');
});

test('notch-node: sem node e sem Electron escreve no stderr e sai com 0', { skip: semNode() }, () => {
  const r = raiz('nada');
  const out = rodar(r, ['x.js'], PATH_VAZIO);
  assert.equal(out.status, 0);
  assert.equal(out.stdout, '');
  assert.match(out.stderr, /notch-node: nem node nem o Electron/);
});

// A raiz vale pelo caminho da chamada (a ligação "atual"), não pelo destino: trocar de versão não muda o que os hooks gravados enxergam
test('notch-node: chamado por um link simbólico "atual", acha o Electron pela raiz do link', { skip: semNode() || (process.platform === 'win32' ? 'link simbólico só no Linux (no Windows o teste do WSL cobre)' : false) }, () => {
  const v1 = raiz('versao-1');
  const v2 = raiz('versao-2');
  electronFalso(path.join(v1, 'electron', 'electron'));
  fs.writeFileSync(path.join(v1, 'electron', 'electron'), '#!/bin/sh\necho v1\n');
  fs.writeFileSync(path.join(v2, 'x'), '');
  electronFalso(path.join(v2, 'electron', 'electron'));
  fs.writeFileSync(path.join(v2, 'electron', 'electron'), '#!/bin/sh\necho v2\n');
  const atual = path.join(tmp, 'atual');
  fs.symlinkSync(v1, atual);
  assert.equal(rodar(atual, ['x.js'], PATH_VAZIO).stdout.trim(), 'v1');
  fs.rmSync(atual);
  fs.symlinkSync(v2, atual);
  assert.equal(rodar(atual, ['x.js'], PATH_VAZIO).stdout.trim(), 'v2');
});

test('notch-node: o arquivo é LF e começa com #!/bin/sh', () => {
  const bytes = fs.readFileSync(LANCADOR);
  assert.ok(bytes.subarray(0, 10).toString() === '#!/bin/sh\n');
  assert.ok(!bytes.includes(13), 'CRLF no lançador quebra o sh');
});
