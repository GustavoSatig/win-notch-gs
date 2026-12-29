// Celular › Avisar mais cedo quando ele está longe do PC (parte 7): o marcador celular\ausente.ativo (o host cria com 2 min sem teclado nem mouse e renova a data)
// muda o push do pedido para 3 s (perto: 20 s), o ttl vira o que resta do prazo do hook (60 a 540 s) e o prazo do hook passa a valer 5 ou 9 min:
// um pedido que o hook abandonou aos 5 min nunca vira "respondido no PC" nem recebe o aviso de "respondido". Tudo em pasta temporária, relógio falso e
// push falso: nunca o LOCALAPPDATA de verdade, nunca um push de verdade.
// Rodar: node --test notch2/phone/testes/avisos-longe.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const claude = require('../claude');
const { createNotice } = require('../notice');
const { phonePaths } = require('../paths');
const { boot, call, cleanup, fakeDevice, fakePushServer, pairDevice, sleep, writeRequest } = require('./ajuda');

const MIN = 60e3;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'celular-longe-'));

test('hookWaitMs: plano espera 9 min sempre; os outros 5 min, ou 9 min se a ponte os viu abertos depois dos 5 min', () => {
  assert.equal(claude.hookWaitMs('plan'), 9 * MIN);
  assert.equal(claude.hookWaitMs('plan', 0), 9 * MIN);
  assert.equal(claude.hookWaitMs('permission'), 5 * MIN);
  assert.equal(claude.hookWaitMs('permission', 0), 5 * MIN);
  assert.equal(claude.hookWaitMs('question', 5 * MIN + 4999), 5 * MIN, 'visto aberto até 5 min e 5 s: ainda pode ser o hook desistindo');
  assert.equal(claude.hookWaitMs('question', 5 * MIN + 5001), 9 * MIN, 'visto aberto depois disso: o hook o segurou');
  assert.equal(claude.answerableLimitMs('permission'), 5 * MIN + 30e3, 'a conta antiga continua: prazo + 30 s');
  assert.equal(claude.answerableLimitMs('permission', 6 * MIN), 9 * MIN + 30e3);
  assert.equal(claude.answerableLimitMs('plan'), 9 * MIN + 30e3);
  assert.equal(claude.ANSWERABLE_MAX_MS, 9 * MIN + 30e3, 'quem dá o fim real é o hook, ao apagar o arquivo');
  assert.equal(claude.AWAY_PUSH_AFTER_MS, 3000);
  assert.equal(claude.PUSH_AFTER_MS, 20000);
});

/** Avisador de verdade com relógio falso e envio falso. O marcador `awayOn` é de verdade (a data do arquivo segue o relógio falso) */
function rig({ withNotice = true } = {}) {
  const base = tmp();
  const dist = path.join(base, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist });
  fs.mkdirSync(paths.claudeRequests, { recursive: true });
  fs.mkdirSync(paths.dir, { recursive: true });
  const state = { clock: Date.now(), broadcasts: [], sent: [], log: [] };
  const subs = [{ deviceId: 'd1', endpoint: 'https://fcm.googleapis.com/fcm/send/d1', v: 3 }];
  const pusher = {
    broadcast: async (payload, opts) => {
      state.broadcasts.push({ payload, opts, at: state.clock });
      opts.onDelivered('d1');
      return 1;
    },
    send: async (sub, payload, opts) => {
      state.sent.push({ to: sub.deviceId, payload, opts });
      return { ok: true };
    },
  };
  const now = () => state.clock;
  const notice = withNotice
    ? createNotice({ paths, now, listPending: () => claude.listRequests(paths, { now, alive: true, gameMode: false }), limitMs: (view, seen) => claude.hookWaitMs(view.kind, seen) })
    : null;
  const notifier = claude.createClaudeNotifier({ paths, pusher, store: { list: () => subs }, isAlive: () => true, isGameMode: () => false, now, log: (m) => state.log.push(m), notice });
  const tick = async () => {
    notice?.tick();
    notifier.tick();
    await notifier.idle();
  };
  /** Avança o relógio em passos de 1 s, com um tick por passo (a ponte faz isso a cada 1 s) */
  const advance = async (ms) => {
    const end = state.clock + ms;
    while (state.clock < end) {
      state.clock = Math.min(end, state.clock + 1000);
      keepAway();
      await tick();
    }
  };
  /** O papel do host: enquanto `away` vale, a data do marcador acompanha o relógio (renovada) */
  let away = false;
  const keepAway = () => {
    if (!away) return;
    const date = new Date(state.clock);
    fs.utimesSync(paths.awayOn, date, date);
  };
  return {
    base, paths, state, notice, notifier, tick, advance,
    goAway() {
      away = true;
      fs.writeFileSync(paths.awayOn, '');
      keepAway();
    },
    /** O host caiu: o marcador fica no disco, sem ninguém renovar a data */
    hostDied() {
      away = false;
    },
    comeBack() {
      away = false;
      fs.rmSync(paths.awayOn, { recursive: true, force: true });
    },
    open: (id, extra = {}) => writeRequest(paths, id, { criado: new Date(state.clock).toISOString(), ...extra }),
    close: (id) => fs.rmSync(path.join(paths.claudeRequests, `${id}.json`)),
    cleared: () => state.sent.filter((s) => s.payload.t === 'clear'),
    done: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}

test('push do pedido: perto do PC sai aos 20 s, longe (marcador renovado) aos 3 s; marcador velho, no futuro ou que é pasta não conta', async () => {
  // perto
  let r = rig();
  try {
    r.open('perm-1');
    await r.advance(19e3);
    assert.equal(r.state.broadcasts.length, 0, 'perto: ainda não');
    await r.advance(2e3);
    assert.equal(r.state.broadcasts.length, 1, 'perto: aos 20 s');
  } finally { r.done(); }
  // longe
  r = rig();
  try {
    r.goAway();
    r.open('perm-1');
    await r.advance(2e3);
    assert.equal(r.state.broadcasts.length, 0, 'longe: ainda não aos 2 s');
    await r.advance(2e3);
    assert.equal(r.state.broadcasts.length, 1, 'longe: aos 3 s');
    assert.deepEqual(r.state.broadcasts[0].payload, { t: 'claude', n: 1, p: 'meu-proj', r: 'perm-1', id: 'perm-1' }, 'o payload é o de sempre');
  } finally { r.done(); }
  // marcador que ninguém renova (o host caiu): 30 s depois deixa de valer
  r = rig();
  try {
    r.goAway();
    r.hostDied();
    r.state.clock += 31e3; // sem renovação: o arquivo ficou com a data de 31 s atrás
    r.open('perm-1');
    await r.advance(5e3);
    assert.equal(r.state.broadcasts.length, 0, 'marcador velho: vale o prazo de sempre');
    await r.advance(16e3);
    assert.equal(r.state.broadcasts.length, 1);
  } finally { r.done(); }
  // data no futuro e pasta no lugar do arquivo
  for (const prepare of [(p) => { fs.writeFileSync(p, ''); const t = new Date(Date.now() + 3600e3); fs.utimesSync(p, t, t); }, (p) => fs.mkdirSync(p)]) {
    r = rig();
    try {
      prepare(r.paths.awayOn);
      r.open('perm-1');
      await r.advance(10e3);
      assert.equal(r.state.broadcasts.length, 0);
    } finally { r.done(); }
  }
  // voltou a mexer no PC (marcador apagado) antes do aviso: prazo de sempre
  r = rig();
  try {
    r.goAway();
    r.open('perm-1');
    await r.advance(1e3);
    r.comeBack();
    await r.advance(5e3);
    assert.equal(r.state.broadcasts.length, 0);
  } finally { r.done(); }
});

test('ttl do push = o que resta do prazo do hook, entre 60 e 540 s', async () => {
  const ttlOf = async ({ away, kind = {}, created = 0, wait }) => {
    const r = rig();
    try {
      if (away) r.goAway();
      r.state.clock += 0;
      r.open('p-1', { criado: new Date(r.state.clock - created).toISOString(), ...kind });
      await r.advance(wait);
      return r.state.broadcasts.length ? r.state.broadcasts[0].opts.ttl : null;
    } finally { r.done(); }
  };
  assert.equal(await ttlOf({ away: false, wait: 20e3 }), 280, 'perto: 5 min - 20 s');
  assert.equal(await ttlOf({ away: true, wait: 3e3 }), 537, 'longe: 9 min - 3 s');
  assert.equal(await ttlOf({ away: false, kind: { tipo: 'plano', ferramenta: 'ExitPlanMode', plano: { texto: 'x', cortado: false, aprovar: true } }, wait: 20e3 }), 520, 'plano: 9 min - 20 s');
  assert.equal(await ttlOf({ away: false, created: 4 * MIN + 50e3, wait: 1e3 }), 60, 'quase no prazo do hook: no mínimo 60 s');
  assert.equal(await ttlOf({ away: true, created: 9 * MIN + 10e3, wait: 1e3 }), 60, 'já passou do prazo: 60 s');
  assert.ok((await ttlOf({ away: true, wait: 3e3 })) <= 540);
});

test('hook segurou o pedido até 9 min (longe do PC): respondido no PC aos 7 min = "respondido" para o aparelho (clear); o hook desistindo aos 5 min nunca', async () => {
  // longe, visto aberto depois dos 5 min, respondido aos 7: o hook ainda esperava
  let r = rig();
  try {
    r.goAway();
    r.open('perm-1');
    await r.advance(7 * MIN);
    assert.equal(r.state.broadcasts.length, 1);
    r.close('perm-1'); // respondido no notch aos 7 min
    await r.tick();
    assert.equal(r.cleared().length, 1, 'o aviso de "respondido" sai');
    assert.equal(r.notice.departure('perm-1').how, 'other');
  } finally { r.done(); }
  // longe, mas ninguém respondeu: o hook desistiu aos 9 min
  r = rig();
  try {
    r.goAway();
    r.open('perm-1');
    await r.advance(9 * MIN + 1e3);
    r.close('perm-1');
    await r.tick();
    assert.equal(r.notice.departure('perm-1').how, 'expired');
    assert.equal(r.cleared().length, 0, 'abandonado aos 9 min não é respondido');
  } finally { r.done(); }
  // perto: o hook desiste aos 5 min (o marcador nunca esteve lá)
  r = rig();
  try {
    r.open('perm-1');
    await r.advance(5 * MIN + 1e3);
    r.close('perm-1');
    await r.tick();
    assert.equal(r.notice.departure('perm-1').how, 'expired', 'abandonado aos 5 min: expirou, nunca "respondido no PC"');
    assert.equal(r.cleared().length, 0);
  } finally { r.done(); }
  // longe aos 3 s, mas voltou ao PC (marcador apagado) antes dos 5 min: o hook desiste aos 5 min
  r = rig();
  try {
    r.goAway();
    r.open('perm-1');
    await r.advance(10e3);
    r.comeBack();
    await r.advance(5 * MIN - 10e3 + 1e3);
    r.close('perm-1');
    await r.tick();
    assert.equal(r.notice.departure('perm-1').how, 'expired');
    assert.equal(r.cleared().length, 0);
  } finally { r.done(); }
  // respondido no PC antes dos 5 min continua valendo, com ou sem o marcador
  for (const away of [false, true]) {
    r = rig();
    try {
      if (away) r.goAway();
      r.open('perm-1');
      await r.advance(30e3);
      r.close('perm-1');
      await r.tick();
      assert.equal(r.notice.departure('perm-1').how, 'other', `away=${away}`);
      assert.equal(r.cleared().length, 1, `away=${away}`);
    } finally { r.done(); }
  }
});

test('plano: o hook espera 9 min sempre; abandonado aos 9 min = expired, respondido aos 8 = other', async () => {
  const plan = { tipo: 'plano', ferramenta: 'ExitPlanMode', plano: { texto: 'x', cortado: false, aprovar: true } };
  let r = rig();
  try {
    r.open('plano-1', plan);
    await r.advance(8 * MIN);
    r.close('plano-1');
    await r.tick();
    assert.equal(r.notice.departure('plano-1').how, 'other');
  } finally { r.done(); }
  r = rig();
  try {
    r.open('plano-1', plan);
    await r.advance(9 * MIN + 1e3);
    r.close('plano-1');
    await r.tick();
    assert.equal(r.notice.departure('plano-1').how, 'expired');
    assert.equal(r.cleared().length, 0);
  } finally { r.done(); }
});

test('notice sozinho (sem o avisador): o pedido visto até 5 min e sumido no prazo é expired; o visto depois dos 5 min tem 9 min', () => {
  let clock = Date.now();
  const files = new Map();
  const kinds = new Map();
  const notice = createNotice({
    paths: { claude: tmp() },
    now: () => clock,
    listPending: () => [...files].map(([id, created]) => ({ id, createdAt: new Date(created).toISOString(), kind: kinds.get(id) || 'permission', answerable: true })),
    limitMs: (view, seen) => claude.hookWaitMs(view.kind, seen),
  });
  const run = (id, openFor, goneAfter, kind) => {
    files.set(id, clock);
    kinds.set(id, kind);
    const start = clock;
    clock = start + openFor;
    notice.tick();
    clock = start + goneAfter;
    files.delete(id);
    notice.tick();
    return notice.departure(id).how;
  };
  assert.equal(run('a', 1000, 5 * MIN + 500, 'permission'), 'expired', 'visto aos 1 s, sumiu aos 5 min e meio: o hook desistiu');
  assert.equal(run('b', 1000, 4 * MIN, 'permission'), 'other');
  assert.equal(run('c', 6 * MIN, 7 * MIN, 'permission'), 'other', 'visto aos 6 min: o hook segurou, respondido aos 7');
  assert.equal(run('d', 6 * MIN, 9 * MIN + 100, 'question'), 'expired');
  assert.equal(run('e', 6 * MIN, 8 * MIN, 'plan'), 'other');
  assert.equal(run('f', 1000, 9 * MIN + 100, 'plan'), 'expired');
});

test('estado.json › devices[].push: off sem inscrição, on com inscrição, lost quando o servidor de push encerra a inscrição', async () => {
  const server = await fakePushServer(410);
  let clock = Date.now();
  const env = await boot({ pushTransport: server.transport, now: () => clock });
  try {
    const { token } = await pairDevice(env);
    const read = () => {
      try {
        return JSON.parse(fs.readFileSync(env.paths.state, 'utf8')).devices;
      } catch {
        return [];
      }
    };
    const waitPush = async (want) => {
      const end = Date.now() + 4000;
      while (Date.now() < end) {
        if (read()[0] && read()[0].push === want) return true;
        await sleep(30);
      }
      return false;
    };
    assert.equal(await waitPush('off'), true, 'sem inscrição');
    await call(env, token, 'POST', '/api/push/subscribe', { ...fakeDevice('ENDPOINT-LONGE').subscription, v: 3 });
    assert.equal(await waitPush('on'), true, 'inscrito');
    assert.equal((await call(env, token, 'POST', '/api/push/test')).status, 410);
    assert.equal(await waitPush('lost'), true, 'o servidor de push disse 410');
    assert.deepEqual(Object.keys(read()[0]).sort(), ['createdAt', 'id', 'name', 'push', 'seenAt'], 'só o estado, nenhum endpoint, chave nem token');
    assert.equal((await call(env, token, 'DELETE', '/api/push/subscribe')).status, 200);
    assert.equal(await waitPush('off'), true, 'Desligar limpa');
  } finally {
    await server.close();
    cleanup(env);
  }
});
