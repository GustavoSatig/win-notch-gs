// Injetor falso: fala o mesmo protocolo do entrada.ps1 (stdin: uma linha por comando m/c/d/u/w/h/t/k, `q`; stdout: etiqueta de 4 bytes + tamanho de 4 bytes + dados)
// sem injetar nada. Os testes da ponte o abrem no lugar do powershell.exe. Confere o entrada.ativa como o de verdade (sessão, modo e prazo).
// Modo (arquivo <dados>\falso-toque.txt, lido a cada linha): ok (padrão) · nega-anticheat · nega-pedido · nega-falhou (NEGA com o motivo) · limite (LIMI) ·
//   travado (TRAV) · fisico (STOP "fisico" e sai) · parar (STOP e sai) · mudo (não responde) · cair (sai sem responder)
// Grava <dados>\falso-toque.log: `aberto sessao=<id> pid=<pid>` e `cmd <linha>` (só para os testes conferirem; nunca em produção).
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const session = arg('-Sessao');
const dataDir = arg('-Dados');
const authFile = path.join(dataDir, 'celular', 'entrada.ativa');
const modeFile = path.join(dataDir, 'falso-toque.txt');
const logFile = path.join(dataDir, 'falso-toque.log');

const note = (line) => {
  try {
    fs.appendFileSync(logFile, `${line}\n`);
  } catch {
    // sem pasta: ignora
  }
};
const reply = (tag, data) => {
  const body = data ? Buffer.from(data, 'ascii') : Buffer.alloc(0);
  const head = Buffer.alloc(8);
  head.write(tag, 0, 'ascii');
  head.writeUInt32BE(body.length, 4);
  process.stdout.write(Buffer.concat([head, body]));
};
const mode = () => {
  try {
    return fs.readFileSync(modeFile, 'utf8').trim() || 'ok';
  } catch {
    return 'ok';
  }
};
const authorized = () => {
  try {
    const a = JSON.parse(fs.readFileSync(authFile, 'utf8'));
    return a && a.v === 1 && a.sessao === session && a.modo === 'touchpad' && Date.parse(a.ate) > Date.now();
  } catch {
    return false;
  }
};
const quit = () => setTimeout(() => process.exit(0), 20);

note(`aberto sessao=${session} pid=${process.pid}`);
let buf = '';
process.stdin.on('data', (chunk) => {
  buf += chunk.toString('ascii');
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (line === 'q') return process.exit(0);
    note(`cmd ${line}`);
    if (!authorized()) {
      reply('STOP', 'sumiu');
      return quit();
    }
    const m = mode();
    if (m === 'mudo') continue;
    if (m === 'cair') return process.exit(1);
    if (m === 'parar') {
      reply('STOP', 'vida');
      return quit();
    }
    if (m === 'fisico') {
      reply('STOP', 'fisico');
      return quit();
    }
    if (m === 'limite') reply('LIMI');
    else if (m === 'travado') reply('TRAV');
    else if (m.startsWith('nega-')) reply('NEGA', m.slice(5));
    else reply('OKAY');
  }
});
process.stdin.on('end', () => process.exit(0));
