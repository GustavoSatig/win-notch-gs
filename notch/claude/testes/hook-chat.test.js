// Chat do notch (claude -p com NOTCH_CHAT=1): o hook não grava nada, não escreve no stdout e sai rápido
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ambiente, evento } = require('./ajuda');

// Tudo o que existe na pasta de dados (caminhos relativos), menos o batimento que o próprio teste grava
function arquivos(base) {
  const lista = [];
  const andar = (pasta) => {
    for (const nome of fs.readdirSync(pasta)) {
      const p = path.join(pasta, nome);
      if (fs.statSync(p).isDirectory()) andar(p);
      else lista.push(path.relative(base, p));
    }
  };
  andar(base);
  return lista.filter((p) => p !== 'notch2.vivo').sort();
}

for (const nome of ['SessionStart', 'UserPromptSubmit', 'PermissionRequest', 'Stop', 'StopFailure', 'SessionEnd']) {
  test(`NOTCH_CHAT=1: ${nome} não grava nada e não escreve no stdout`, () => {
    const amb = ambiente();
    try {
      amb.vivo();   // notch aberto: sem a guarda o PermissionRequest esperaria o clique
      const r = evento(amb, nome, { prompt: 'oi', tool_name: 'Bash', tool_input: { command: 'ls' }, error: 'rate_limit' }, { NOTCH_CHAT: '1' });
      assert.equal(r.status, 0);
      assert.equal(r.out, '');
      assert.equal(r.err, '');
      assert.ok(r.ms < 1000, `demorou ${r.ms} ms`);
      assert.deepEqual(arquivos(amb.base), []);
    } finally { amb.limpar(); }
  });
}

test('sem NOTCH_CHAT o hook segue gravando a sessão (controle)', () => {
  const amb = ambiente();
  try {
    const r = evento(amb, 'UserPromptSubmit', { prompt: 'oi' });
    assert.equal(r.status, 0);
    assert.deepEqual(arquivos(amb.base), [path.join('claude', 'sessao-teste.json'), path.join('claude', 'sessao-teste.passo')].sort());
  } finally { amb.limpar(); }
});

test('NOTCH_CHAT com outro valor não liga a guarda', () => {
  const amb = ambiente();
  try {
    evento(amb, 'UserPromptSubmit', { prompt: 'oi' }, { NOTCH_CHAT: '0' });
    assert.ok(arquivos(amb.base).includes(path.join('claude', 'sessao-teste.json')));
  } finally { amb.limpar(); }
});
