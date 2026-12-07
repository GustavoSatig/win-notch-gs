// hook.js: Stop com item na fila direcionada (.proximo): pergunta "Rodar o próximo da fila agora?" no notch e devolve block + reason em caso de Sim
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ambiente, evento, pedir, responder, sleep, lerJson } = require('./ajuda');

const SID = 'sessao-a';
const DADOS = { session_id: SID, cwd: 'C:/x/projeto', last_assistant_message: 'feito' };

// Cada teste tem a sua pasta; o ambiente inclui o "host" que grava o .proximo
function preparar() {
  const amb = ambiente();
  amb.vivo();
  const arquivo = (ext) => path.join(amb.claude, `${SID}.${ext}`);
  return {
    amb,
    arquivo,
    proximo: (id, texto) => fs.writeFileSync(arquivo('proximo'), JSON.stringify({ id, texto })),
    estado: () => lerJson(arquivo('json')).estado,
    // arquivos da sessão (sem os marcadores .passo e sem as pastas pedidos/respostas)
    lista: () => fs.readdirSync(amb.claude).filter((f) => !f.endsWith('.passo') && !['pedidos', 'respostas'].includes(f)).sort(),
    // Stop com a espera da pergunta encurtada (90 s de verdade)
    stop: (resp, extra = {}, esperaMs = 3000) => pedir(amb, 'Stop', { ...DADOS, ...extra }, resp, { NOTCH_FILA_ESPERA_MS: String(esperaMs) }),
  };
}
const responde = (amb, decisao, depoisMs = 300) => async (arq) => { await sleep(depoisMs); responder(amb, arq, { decisao }); };

test('Stop sem .proximo: não pergunta e a sessão fica pronta', async () => {
  const t = preparar();
  try {
    const r = await t.stop(null);
    assert.equal(r.pedido, null);
    assert.equal(r.out, '');
    assert.equal(t.estado(), 'pronto');
  } finally { t.amb.limpar(); }
});

test('Sim: devolve block com o texto, marca como enviado e a sessão volta a trabalhar', async () => {
  const t = preparar();
  try {
    t.proximo('item1', 'Roda os testes de novo');
    const r = await t.stop(responde(t.amb, 'permitir'));
    assert.equal(r.pedido.tipo, 'fila');
    assert.equal(r.pedido.titulo, 'Rodar o próximo da fila agora?');
    assert.equal(r.pedido.alvo, 'Roda os testes de novo');
    assert.deepEqual(JSON.parse(r.out), { decision: 'block', reason: 'Roda os testes de novo' });
    assert.deepEqual(t.lista(), ['sessao-a.cadeia', 'sessao-a.enviado', 'sessao-a.json']);
    assert.equal(t.estado(), 'trabalhando');
  } finally { t.amb.limpar(); }
});

test('Não: o item continua na fila e nada é escrito', async () => {
  const t = preparar();
  try {
    t.proximo('item2', 'Atualiza o README');
    const r = await t.stop(responde(t.amb, 'negar'));
    assert.equal(r.out, '');
    assert.deepEqual(t.lista(), ['sessao-a.json', 'sessao-a.proximo']);
    assert.equal(t.estado(), 'pronto');
  } finally { t.amb.limpar(); }
});

test('sem resposta até o tempo esgotar: não escreve nada e o item continua', async () => {
  const t = preparar();
  try {
    t.proximo('item2', 'Atualiza o README');
    const r = await t.stop(null, {}, 1500);
    assert.ok(r.pedido, 'a pergunta chegou ao notch');
    assert.equal(r.out, '');
    assert.deepEqual(t.lista(), ['sessao-a.json', 'sessao-a.proximo']);
  } finally { t.amb.limpar(); }
});

test('notch parado (batimento velho) ou Modo Jogo: nem pergunta', async () => {
  const t = preparar();
  try {
    t.proximo('item2', 'Atualiza o README');
    const velho = new Date(Date.now() - 60000);
    fs.utimesSync(path.join(t.amb.base, 'notch2.vivo'), velho, velho);
    let r = await pedir(t.amb, 'Stop', DADOS, null, {}, false);
    assert.equal(r.pedido, null);
    assert.equal(r.out, '');

    t.amb.vivo();
    fs.writeFileSync(path.join(t.amb.base, 'modo-jogo.ativo'), '');
    r = await t.stop(null);
    assert.equal(r.pedido, null);
    assert.equal(r.out, '');
    assert.deepEqual(t.lista(), ['sessao-a.json', 'sessao-a.proximo']);
  } finally { t.amb.limpar(); }
});

test('notch fecha no meio da pergunta: o hook desiste e o item continua', async () => {
  const t = preparar();
  try {
    t.proximo('item2', 'Atualiza o README');
    const velho = new Date(Date.now() - 60000);
    const r = await pedir(t.amb, 'Stop', DADOS, async () => { await sleep(300); fs.utimesSync(path.join(t.amb.base, 'notch2.vivo'), velho, velho); }, { NOTCH_FILA_ESPERA_MS: '3000' }, false);
    assert.ok(r.pedido);
    assert.equal(r.out, '');
    assert.deepEqual(t.lista(), ['sessao-a.json', 'sessao-a.proximo']);
  } finally { t.amb.limpar(); }
});

test('host retira o item no meio da pergunta (Copiar e ir): nada é enviado', async () => {
  const t = preparar();
  try {
    t.proximo('item2', 'Atualiza o README');
    const r = await t.stop(async () => {
      await sleep(300);
      fs.rmSync(t.arquivo('perguntando'), { force: true });
    });
    assert.ok(r.pedido);
    assert.equal(r.out, '');
    assert.deepEqual(t.lista(), ['sessao-a.json']);
  } finally { t.amb.limpar(); }
});

test('dois Stop seguidos: o 1º pergunta e recebe Sim; o 2º, durante a pergunta, não pergunta de novo', async () => {
  const t = preparar();
  try {
    t.proximo('item3', 'Outro');
    const primeiro = t.stop(responde(t.amb, 'permitir', 1200));
    await sleep(500);
    const segundo = await pedir(t.amb, 'Stop', DADOS, null, {}, true);
    assert.equal(segundo.out, '');
    const a = await primeiro;
    assert.deepEqual(JSON.parse(a.out), { decision: 'block', reason: 'Outro' });
  } finally { t.amb.limpar(); }
});

test('Stop da continuação (stop_hook_active) sem item novo: não reenvia', async () => {
  const t = preparar();
  try {
    t.proximo('item1', 'Roda os testes de novo');
    await t.stop(responde(t.amb, 'permitir'));
    fs.rmSync(t.arquivo('enviado'), { force: true });   // o host consome o .enviado
    const r = await t.stop(null, { stop_hook_active: true });
    assert.equal(r.pedido, null);
    assert.equal(r.out, '');
    assert.equal(t.estado(), 'pronto');
  } finally { t.amb.limpar(); }
});
