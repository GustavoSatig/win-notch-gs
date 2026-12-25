// Ponte falsa para o celular.test.ps1: mesmo contrato de arquivos da ponte de verdade (estado.json, pedidos\, parar.pedido), sem rede.
// Grava o que recebeu em falso-recebidos.jsonl (na pasta celular) para o teste conferir. Controle: arquivo falso-aparelho.json (+1 aparelho).
// Env FALSO_SAI=<código>: sai logo com esse código (testa a ponte que cai).
const fs = require('fs');
const path = require('path');
const dir = path.join(process.env.NOTCH_DATA_DIR, 'celular');
const requests = path.join(dir, 'pedidos');
fs.mkdirSync(requests, { recursive: true });
if (process.env.FALSO_SAI) process.exit(Number(process.env.FALSO_SAI));
const devices = [];
let pairing = null;
function write() {
  const state = { v: 1, pid: process.pid, startedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), error: null, tailscale: 'ok', serve: 'ok', url: 'https://maquina.falsa.ts.net', pairing, devices };
  const tmp = path.join(dir, 'estado.tmp');
  fs.writeFileSync(tmp, JSON.stringify(state));
  try {
    fs.renameSync(tmp, path.join(dir, 'estado.json'));
  } catch {
    // o teste está lendo o arquivo neste instante (o Windows recusa a troca): sai na volta seguinte, 100 ms depois
  }
}
/** O teste que abriu esta ponte ainda existe? Sem isto ela ficava de pé quando o teste caía no meio */
const parent = Number(process.argv[process.argv.indexOf('--parent') + 1]) || 0;
function parentAlive() {
  if (!parent) return true;
  try {
    process.kill(parent, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}
/** Lê um pedido, ou null se o arquivo ainda está sendo gravado (fica para a volta seguinte) */
function readRequest(file) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    return { text, data: JSON.parse(text) };
  } catch {
    return null;
  }
}
setInterval(() => {
  if (fs.existsSync(path.join(dir, 'parar.pedido')) || !parentAlive()) process.exit(0);
  for (const n of fs.readdirSync(requests).filter((x) => x.endsWith('.json'))) {
    const f = path.join(requests, n);
    const request = readRequest(f);
    if (!request) continue;
    const { text, data: r } = request;
    fs.appendFileSync(path.join(dir, 'falso-recebidos.jsonl'), text + '\n');
    if (r.action === 'pair-start') pairing = { expiresAt: new Date(r.expiresAt).toISOString() };
    if (r.action === 'pair-cancel') pairing = null;
    if (r.action === 'forget') devices.splice(0, devices.length, ...devices.filter((d) => d.id !== r.id));
    fs.rmSync(f);
  }
  const add = path.join(dir, 'falso-aparelho.json');
  if (fs.existsSync(add)) {
    fs.rmSync(add);
    devices.push({ id: '0123456789abcdef', name: 'Xiaomi', createdAt: new Date().toISOString(), seenAt: new Date().toISOString() });
    pairing = null;
  }
  write();
}, 100);
write();
