// Atividade das sessões do Claude em /api/state: categoria fixa + quando começou, nunca caminho, arquivo, comando nem prompt.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readPhoneState } = require('../state');

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atividade-'));
  const paths = { claude: path.join(dir, 'claude'), claudeRequests: path.join(dir, 'pedidos'), heartbeat: path.join(dir, 'vivo'), gameFlag: path.join(dir, 'jogo') };
  fs.mkdirSync(paths.claude, { recursive: true });
  return { dir, paths };
}
const write = (paths, name, data) => fs.writeFileSync(path.join(paths.claude, `${name}.json`), JSON.stringify(data));
const NOW = Date.parse('2026-12-12T12:00:00Z');
const at = (msAgo) => new Date(NOW - msAgo).toISOString();
const sessionsOf = (paths) => readPhoneState(paths, { now: () => NOW, pcName: 'x' }).claude.sessions;

test('categoria sai do tipo da ferramenta', () => {
  const { dir, paths } = setup();
  try {
    const kinds = { editar: 'Editando arquivo', escrever: 'Editando arquivo', comando: 'Rodando comando', ler: 'Lendo arquivos', buscar: 'Pesquisando', web: 'Na web', agente: 'Rodando agentes', pensar: 'Pensando', planejar: 'Pensando', outro: 'Pensando', computador: 'Pensando' };
    for (const [tipo, label] of Object.entries(kinds)) {
      fs.rmSync(paths.claude, { recursive: true });
      fs.mkdirSync(paths.claude);
      write(paths, 's', { estado: 'trabalhando', projeto: 'p', atividade: { tipo, texto: 'x' }, atualizado: at(120000) });
      const [s] = sessionsOf(paths);
      assert.equal(s.activity, label, tipo);
      assert.equal(s.since, at(120000));
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('esperando, pronto e sem atividade', () => {
  const { dir, paths } = setup();
  try {
    write(paths, 'a', { estado: 'esperando', projeto: 'a', atualizado: at(5000) });
    write(paths, 'b', { estado: 'pronto', projeto: 'b', atualizado: at(5000), atividade: { tipo: 'editar' } });
    write(paths, 'c', { estado: 'trabalhando', projeto: 'c', atividade: null });
    const by = Object.fromEntries(sessionsOf(paths).map((s) => [s.project, s]));
    assert.equal(by.a.activity, 'Esperando você');
    assert.equal(by.b.activity, null);
    assert.equal(by.b.since, null);
    assert.equal(by.c.activity, 'Pensando');
    assert.ok(Number.isFinite(Date.parse(by.c.since)), 'sem `atualizado` vale a data do arquivo');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('nenhum texto da atividade vaza', () => {
  const { dir, paths } = setup();
  try {
    write(paths, 's', { estado: 'trabalhando', projeto: 'p', prompt: 'SEGREDO-PROMPT', atividade: { tipo: 'comando', texto: 'SEGREDO-TEXTO', arquivo: 'SEGREDO-ARQ.txt', comando: 'SEGREDO-CMD', diff: { adicionado: ['SEGREDO-DIFF'] } }, atualizado: at(1000) });
    assert.ok(!JSON.stringify(sessionsOf(paths)).includes('SEGREDO'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
