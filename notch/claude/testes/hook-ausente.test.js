// hook.js: pedido de permissão com o Gustavo longe do PC (celular\ausente.ativo). Ao fim dos 5 min o hook segue até 9 min SÓ se o marcador existe e está renovado;
// sem ele (ou com qualquer problema na leitura) tudo fica como era. Os tempos são encurtados por NOTCH_ESPERA_MS (5 min) e NOTCH_ESPERA_AUSENTE_MS (9 min).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ambiente, pedir, responder } = require('./ajuda');

const SESSAO = { session_id: 'abc', cwd: 'C:\\x\\meu-proj' };
const permissao = { ...SESSAO, tool_name: 'Bash', tool_input: { command: 'git push origin main' } };
const CURTA = 1200;   // o "5 min" do teste
const LONGA = 3200;   // o "9 min" do teste
const ENV = { NOTCH_ESPERA_MS: String(CURTA), NOTCH_ESPERA_AUSENTE_MS: String(LONGA) };

/** Marcador de ausência na pasta do teste; `renovar` = o papel do host (regrava a data a cada 100 ms) */
function marcador(amb) {
  const dir = path.join(amb.base, 'celular');
  const arquivo = path.join(dir, 'ausente.ativo');
  let timer = null;
  const agendados = [];
  return {
    arquivo,
    /** setTimeout que o teste cancela ao terminar (um temporizador esquecido deixa o processo vivo) */
    depois(ms, fn) { agendados.push(setTimeout(fn, ms)); },
    liga({ renovar = true } = {}) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(arquivo, '');
      if (renovar) timer = setInterval(() => { try { const t = new Date(); fs.utimesSync(arquivo, t, t); } catch { /* apagado */ } }, 100);
    },
    desliga() { if (timer) clearInterval(timer); timer = null; fs.rmSync(arquivo, { recursive: true, force: true }); },
    encerra() { for (const x of agendados) clearTimeout(x); this.desliga(); },
  };
}
const log = (amb) => (fs.existsSync(path.join(amb.base, 'hook.log')) ? fs.readFileSync(path.join(amb.base, 'hook.log'), 'utf8') : '');
const semSobras = (amb) => { for (const pasta of ['pedidos', 'respostas']) assert.deepEqual(fs.readdirSync(path.join(amb.claude, pasta)), [], `sobras em ${pasta}`); };

test('sem o marcador: o hook desiste no prazo curto, como sempre', async () => {
  const amb = ambiente();
  try {
    const r = await pedir(amb, 'PermissionRequest', permissao, null, ENV);
    assert.equal(r.out, '');
    assert.ok(r.ms >= CURTA - 100 && r.ms < LONGA - 200, `levou ${r.ms} ms`);
    assert.ok(!log(amb).includes('longe do PC'));
    semSobras(amb);
  } finally { amb.limpar(); }
});

test('com o marcador renovado: passado o prazo curto o pedido segue; responder no prazo longo (pelo celular ou pelo notch) vale', async () => {
  const amb = ambiente();
  const m = marcador(amb);
  try {
    m.liga();
    const r = await pedir(amb, 'PermissionRequest', permissao, (arquivo) => m.depois(CURTA + 700, () => responder(amb, arquivo, { decisao: 'permitir' })), ENV);
    assert.equal(JSON.parse(r.out).hookSpecificOutput.decision.behavior, 'allow');
    assert.ok(r.ms >= CURTA + 600 && r.ms < LONGA + 600, `levou ${r.ms} ms`);
    assert.match(log(amb), /longe do PC: espera estendida/);
    semSobras(amb);
  } finally { m.encerra(); amb.limpar(); }
});

test('com o marcador e sem resposta: desiste só no prazo longo, sem escrever nada', async () => {
  const amb = ambiente();
  const m = marcador(amb);
  try {
    m.liga();
    const r = await pedir(amb, 'PermissionRequest', permissao, null, ENV);
    assert.equal(r.out, '');
    assert.ok(r.ms >= LONGA - 100 && r.ms < LONGA + 2500, `levou ${r.ms} ms`);
    semSobras(amb);
  } finally { m.encerra(); amb.limpar(); }
});

test('o marcador só vale no fim do prazo curto: apagado antes, ou criado depois, não estende', async () => {
  for (const [quando, acao] of [['some aos 400 ms', (m) => m.depois(400, () => m.desliga())], ['nasce aos 1500 ms (depois do prazo curto)', (m) => m.depois(CURTA + 300, () => m.liga())]]) {
    const amb = ambiente();
    const m = marcador(amb);
    try {
      if (quando.startsWith('some')) m.liga();
      const r = await pedir(amb, 'PermissionRequest', permissao, () => acao(m), ENV);
      assert.equal(r.out, '', quando);
      assert.ok(r.ms >= CURTA - 100 && r.ms < LONGA - 200, `${quando}: levou ${r.ms} ms`);
      assert.ok(!log(amb).includes('longe do PC'), quando);
      semSobras(amb);
    } finally { m.encerra(); amb.limpar(); }
  }
});

test('marcador que não vale: velho (sem renovação há 60 s), pasta no lugar do arquivo, data no futuro: tudo como sempre', async () => {
  const casos = {
    velho: (arquivo) => { fs.writeFileSync(arquivo, ''); const t = new Date(Date.now() - 60_000); fs.utimesSync(arquivo, t, t); },
    pasta: (arquivo) => fs.mkdirSync(arquivo),
    futuro: (arquivo) => { fs.writeFileSync(arquivo, ''); const t = new Date(Date.now() + 3_600_000); fs.utimesSync(arquivo, t, t); },
  };
  for (const [nome, prepara] of Object.entries(casos)) {
    const amb = ambiente();
    try {
      const dir = path.join(amb.base, 'celular');
      fs.mkdirSync(dir, { recursive: true });
      prepara(path.join(dir, 'ausente.ativo'));
      const r = await pedir(amb, 'PermissionRequest', permissao, null, ENV);
      assert.equal(r.out, '', nome);
      assert.ok(r.ms >= CURTA - 100 && r.ms < LONGA - 200, `${nome}: levou ${r.ms} ms`);
      assert.ok(!log(amb).includes('longe do PC'), nome);
    } finally { amb.limpar(); }
  }
});

test('ele volta ao PC durante a espera extra (o marcador some): o pedido continua até o fim do prazo longo e ainda dá para negar', async () => {
  const amb = ambiente();
  const m = marcador(amb);
  try {
    m.liga();
    const r = await pedir(amb, 'PermissionRequest', permissao, (arquivo) => {
      m.depois(CURTA + 300, () => m.desliga());   // voltou a mexer no mouse: o host apaga o marcador
      m.depois(CURTA + 1200, () => responder(amb, arquivo, { decisao: 'negar' }));
    }, ENV);
    assert.equal(JSON.parse(r.out).hookSpecificOutput.decision.behavior, 'deny');
    assert.ok(r.ms >= CURTA + 1100 && r.ms < LONGA + 600, `levou ${r.ms} ms`);
    semSobras(amb);
  } finally { m.encerra(); amb.limpar(); }
});

test('na espera extra o notch que fecha ou o terminal que responde ainda encerram o pedido', async () => {
  // notch fechou
  let amb = ambiente();
  let m = marcador(amb);
  try {
    m.liga();
    amb.vivo();
    const velho = new Date(Date.now() - 60000);
    const r = await pedir(amb, 'PermissionRequest', permissao, () => m.depois(CURTA + 300, () => fs.utimesSync(path.join(amb.base, 'notch2.vivo'), velho, velho)), ENV, false);
    assert.equal(r.out, '');
    assert.ok(r.ms >= CURTA && r.ms < LONGA - 200, `notch fechado: levou ${r.ms} ms`);
    semSobras(amb);
  } finally { m.encerra(); amb.limpar(); }
  // respondido no terminal (a sessão andou)
  amb = ambiente();
  m = marcador(amb);
  try {
    amb.vivo();
    m.liga();
    const { evento } = require('./ajuda');
    const r = await pedir(amb, 'PermissionRequest', permissao, () => m.depois(CURTA + 400, () => evento(amb, 'PostToolUse', { ...SESSAO, tool_name: 'Bash' })), ENV);
    assert.equal(r.out, '');
    assert.ok(r.ms >= CURTA && r.ms < LONGA - 100, `terminal: levou ${r.ms} ms`);
    semSobras(amb);
  } finally { m.encerra(); amb.limpar(); }
});

test('plano (já espera o prazo longo): o marcador não muda nada', async () => {
  // o plano espera 9 min fixos (sem variável de teste): só conferimos que o marcador não encurta nem muda a resposta de quem responde cedo
  const amb = ambiente();
  const m = marcador(amb);
  try {
    m.liga();
    const plano = { ...SESSAO, tool_name: 'ExitPlanMode', tool_input: { plan: '# Plano\n\n1. Fazer.' } };
    const r = await pedir(amb, 'PermissionRequest', plano, (arquivo) => responder(amb, arquivo, { decisao: 'terminal' }), ENV);
    assert.equal(r.out, '');
    assert.ok(!log(amb).includes('longe do PC'));
  } finally { m.encerra(); amb.limpar(); }
});
