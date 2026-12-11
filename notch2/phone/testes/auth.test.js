const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createAuth, sha256, newCode, MAX_DEVICES } = require('../auth');

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'celular-auth-'));
}
function setup() {
  const dir = tmp();
  const clock = { t: 1_700_000_000_000 };
  const file = path.join(dir, 'aparelhos.json');
  const auth = createAuth({ file, now: () => clock.t });
  return { dir, file, clock, auth };
}

test('código certo vira token; só o hash do token fica no arquivo', () => {
  const { file, auth } = setup();
  const code = newCode();
  assert.equal(auth.startPairing(sha256(code), Date.now() + 1e9), true);
  const r = auth.pair(code, 'Xiaomi');
  assert.equal(r.ok, true);
  assert.match(r.token, /^[A-Za-z0-9_-]{43}$/);
  const disk = fs.readFileSync(file, 'utf8');
  assert.ok(!disk.includes(r.token), 'token em claro no arquivo');
  assert.ok(disk.includes(sha256(r.token)));
  assert.ok(!disk.includes(code));
  assert.equal(auth.check(r.token).id, r.deviceId);
});

test('código errado, reusado e vencido', () => {
  const { clock, auth } = setup();
  const code = newCode();
  auth.startPairing(sha256(code), clock.t + 1e9);
  assert.equal(auth.pair('errado-errado-errado', 'x').error, 'codigo');
  assert.equal(auth.pair(code, 'a').ok, true);
  clock.t += 61_000;
  assert.equal(auth.pair(code, 'b').error, 'codigo', 'uso único');
  const c2 = newCode();
  auth.startPairing(sha256(c2), clock.t + 1e9);
  clock.t += 5 * 60_000 + 1;
  assert.equal(auth.pair(c2, 'c').error, 'codigo', 'vencido (5 min)');
  assert.equal(auth.pairing(), null);
});

test('expiresAt do host nunca passa de 5 min', () => {
  const { clock, auth } = setup();
  auth.startPairing(sha256('x'.repeat(22)), clock.t + 3600_000);
  assert.equal(auth.pairing().expiresAt, clock.t + 5 * 60_000);
});

test('limite de 5 tentativas por minuto', () => {
  const { clock, auth } = setup();
  const code = newCode();
  auth.startPairing(sha256(code), clock.t + 1e9);
  for (let i = 0; i < 5; i++) assert.equal(auth.pair('errado-errado-errado', 'x').error, 'codigo');
  assert.equal(auth.pair(code, 'x').error, 'rate', 'até o certo é barrado');
  clock.t += 61_000;
  assert.equal(auth.pair(code, 'x').ok, true);
});

test('até 5 aparelhos; Desconectar revoga', () => {
  const { clock, auth } = setup();
  const tokens = [];
  for (let i = 0; i < MAX_DEVICES; i++) {
    clock.t += 61_000;
    const code = newCode();
    auth.startPairing(sha256(code), clock.t + 1e9);
    const r = auth.pair(code, `cel ${i}`);
    assert.equal(r.ok, true);
    tokens.push(r);
  }
  clock.t += 61_000;
  const code = newCode();
  auth.startPairing(sha256(code), clock.t + 1e9);
  assert.equal(auth.pair(code, 'sexto').error, 'limite');
  assert.equal(auth.forget(tokens[0].deviceId), true);
  assert.equal(auth.check(tokens[0].token), null);
  assert.ok(auth.check(tokens[1].token));
  assert.equal(auth.forget('../../etc/passwd'), false);
  assert.equal(auth.list().length, 4);
  assert.ok(!JSON.stringify(auth.list()).includes('hash'));
});

test('aparelhos sobrevivem a reiniciar; arquivo corrompido = lista vazia; sem .tmp sobrando', () => {
  const { dir, file, clock, auth } = setup();
  const code = newCode();
  auth.startPairing(sha256(code), clock.t + 1e9);
  const r = auth.pair(code, 'a');
  const again = createAuth({ file, now: () => clock.t });
  assert.ok(again.check(r.token));
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.endsWith('.tmp')), []);
  fs.writeFileSync(file, '{ quebrado');
  assert.equal(createAuth({ file }).list().length, 0);
});

test('token mal formado ou de outro tipo não passa', () => {
  const { auth } = setup();
  for (const t of ['', 'abc', undefined, null, 'x'.repeat(500), '../..', 'a b c d e f g h i j k l m']) assert.equal(auth.check(t), null);
});

test('nome é limpo', () => {
  const { clock, auth } = setup();
  const code = newCode();
  auth.startPairing(sha256(code), clock.t + 1e9);
  auth.pair(code, '<b>Meu\ncel</b>' + 'z'.repeat(80));
  const name = auth.list()[0].name;
  assert.ok(name.length <= 40);
  assert.ok(!/[<>\n]/.test(name));
});
