// hook.js e statusline.js nunca podem quebrar: sem dados.js, sem NOTCH_DATA_DIR, stdout vazio e rápido
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { CLAUDE, ambiente, evento, lerJson } = require('./ajuda');

// Cópia dos scripts numa pasta temporária SEM o dados.js (como estaria se o arquivo novo faltasse)
function copiaSemDados() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-semdados-'));
  for (const nome of ['hook.js', 'statusline.js', 'instalar-statusline.js']) fs.copyFileSync(path.join(CLAUDE, nome), path.join(pasta, nome));
  return pasta;
}

function rodar(script, args, env, entrada) {
  return spawnSync(process.execPath, [script, ...args], { input: entrada, env, encoding: 'utf8' });
}

test('sem dados.js: o hook grava no caminho de sempre (LOCALAPPDATA\\gustavo-notch)', () => {
  const amb = ambiente();
  const pasta = copiaSemDados();
  try {
    const env = { ...amb.env };
    delete env.NOTCH_DATA_DIR;   // sem dados.js, só o caminho antigo existe
    const r = rodar(path.join(pasta, 'hook.js'), ['UserPromptSubmit'], env, JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 'sem-dados', cwd: 'C:/x/proj', prompt: 'oi' }));
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
    assert.equal(r.stderr, '');
    assert.equal(lerJson(path.join(amb.base, 'claude', 'sem-dados.json')).estado, 'trabalhando');
  } finally { amb.limpar(); fs.rmSync(pasta, { recursive: true, force: true }); }
});

test('dados.js com erro de sintaxe: o hook também usa o caminho de sempre', () => {
  const amb = ambiente();
  const pasta = copiaSemDados();
  try {
    fs.writeFileSync(path.join(pasta, 'dados.js'), 'module.exports = {{{ isto não é javascript');
    const env = { ...amb.env };
    delete env.NOTCH_DATA_DIR;
    const r = rodar(path.join(pasta, 'hook.js'), ['SessionStart'], env, JSON.stringify({ hook_event_name: 'SessionStart', session_id: 'dados-quebrado', cwd: 'C:/x/proj' }));
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
    assert.ok(fs.existsSync(path.join(amb.base, 'claude', 'dados-quebrado.json')));
  } finally { amb.limpar(); fs.rmSync(pasta, { recursive: true, force: true }); }
});

test('sem dados.js: a status line ainda responde e o instalador roda', () => {
  const amb = ambiente();
  const pasta = copiaSemDados();
  try {
    const env = { ...amb.env };
    delete env.NOTCH_DATA_DIR;
    const s = rodar(path.join(pasta, 'statusline.js'), [], env, JSON.stringify({ session_id: 'sl', cwd: 'C:/x/proj', model: { display_name: 'Opus' } }));
    assert.equal(s.status, 0);
    assert.equal(s.stderr, '');
    const alvo = path.join(amb.local, 'settings.json');
    const i = rodar(path.join(pasta, 'instalar-statusline.js'), ['--verificar'], { ...env, NOTCH_CLAUDE_SETTINGS: alvo }, '');
    assert.equal(i.status, 0, i.stderr);
  } finally { amb.limpar(); fs.rmSync(pasta, { recursive: true, force: true }); }
});

test('stdout vazio em todos os eventos de estado e entrada inválida não quebra', () => {
  const amb = ambiente();
  try {
    for (const nome of ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Notification', 'Stop', 'SessionEnd']) {
      const r = evento(amb, nome, { session_id: 'vazio', tool_name: 'Bash', tool_input: { command: 'ls' } });
      assert.equal(r.status, 0, nome);
      assert.equal(r.out, '', `${nome}: stdout`);
      assert.equal(r.err, '', `${nome}: stderr`);
    }
    const lixo = spawnSync(process.execPath, [path.join(CLAUDE, 'hook.js'), 'Stop'], { input: 'isto não é json', env: amb.env, encoding: 'utf8' });
    assert.equal(lixo.status, 0);
    assert.equal(lixo.stdout, '');
  } finally { amb.limpar(); }
});

test('evento de estado termina rápido (o hook roda em todo evento do Claude Code)', () => {
  const amb = ambiente();
  try {
    evento(amb, 'SessionStart', { session_id: 'rapido' });   // esquenta o disco e o node
    const tempos = [];
    for (let i = 0; i < 8; i++) tempos.push(evento(amb, 'UserPromptSubmit', { session_id: 'rapido', prompt: 'x' }).ms);
    // o melhor tempo: os outros arquivos de teste rodam em paralelo e a máquina carregada atrasa as demais (sozinho: ~70 ms)
    const melhor = Math.min(...tempos);
    assert.ok(melhor < 150, `melhor tempo ${melhor} ms (tempos ${tempos.join(', ')})`);
  } finally { amb.limpar(); }
});

test('NOTCH_DATA_DIR vence o LOCALAPPDATA', () => {
  const amb = ambiente();
  const outra = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-outra-'));
  try {
    const r = evento(amb, 'SessionStart', { session_id: 'outra' }, { NOTCH_DATA_DIR: outra });
    assert.equal(r.out, '');
    assert.ok(fs.existsSync(path.join(outra, 'claude', 'outra.json')));
    assert.ok(!fs.existsSync(path.join(amb.claude, 'outra.json')));
  } finally { amb.limpar(); fs.rmSync(outra, { recursive: true, force: true }); }
});
