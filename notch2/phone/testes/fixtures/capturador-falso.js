// Capturador falso: fala o mesmo protocolo do tela.ps1 (stdin: `f <tela> <lado> <qualidade>` / `q`; stdout: etiqueta de 4 bytes + tamanho de 4 bytes + dados)
// sem capturar nada. Os testes da ponte o abrem no lugar do powershell.exe. Confere o tela.ativa como o de verdade (sessão e prazo).
// Modo (variável FALSO_MODO ou arquivo <dados>\falso-modo.txt, lido a cada pedido):
//   jpeg (padrão) = um quadro novo a cada pedido, com o número do quadro nos bytes do "JPEG"   igual = SAME   bloqueado = LOCK
//   parar = STOP e sai   erro = ERRO   mudo = não responde (a ponte tem que desistir)   cair = sai sem responder
// FALSO_JPEG = caminho de um JPEG que vira o quadro (as cenas de preview usam o desenho tela-falsa.jpg); sem ele, o "JPEG" de mentira abaixo.
// Grava <dados>\falso-pedidos.log com o que a ponte mandou (uma linha por pedido) e o pid, para os testes conferirem. Nunca grava imagem.
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const session = arg('-Sessao');
const dataDir = arg('-Dados');
const authFile = path.join(dataDir, 'celular', 'tela.ativa');
const modeFile = path.join(dataDir, 'falso-modo.txt');
const logFile = path.join(dataDir, 'falso-pedidos.log');

const note = (line) => {
  try {
    fs.appendFileSync(logFile, `${line}\n`);
  } catch {
    // sem pasta: ignora
  }
};
const reply = (tag, data) => {
  const body = data || Buffer.alloc(0);
  const head = Buffer.alloc(8);
  head.write(tag, 0, 'ascii');
  head.writeUInt32BE(body.length, 4);
  process.stdout.write(Buffer.concat([head, body]));
};
const mode = () => {
  try {
    return fs.readFileSync(modeFile, 'utf8').trim() || process.env.FALSO_MODO || 'jpeg';
  } catch {
    return process.env.FALSO_MODO || 'jpeg';
  }
};
/** tela.ativa válido: existe, é desta sessão e não venceu */
const authorized = () => {
  try {
    const a = JSON.parse(fs.readFileSync(authFile, 'utf8'));
    return a && a.v === 1 && a.sessao === session && Date.parse(a.ate) > Date.now();
  } catch {
    return false;
  }
};

note(`aberto sessao=${session} pid=${process.pid}`);
let frame = 0;
let buffer = '';
process.stdin.on('data', (chunk) => {
  buffer += chunk.toString('latin1');
  let nl;
  while ((nl = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, nl).trim();
    buffer = buffer.slice(nl + 1);
    if (line === 'q') process.exit(0);
    note(`pedido ${line}`);
    const m = /^f (\d+) (\d+) (\d+)$/.exec(line);
    if (!m) {
      reply('ERRO');
      continue;
    }
    if (!authorized() || mode() === 'parar') {
      reply('STOP');
      setTimeout(() => process.exit(0), 20);
      return;
    }
    const current = mode();
    if (current === 'cair') process.exit(3);
    if (current === 'mudo') continue;
    if (current === 'erro') reply('ERRO');
    else if (current === 'igual') reply('SAME');
    else if (current === 'bloqueado') reply('LOCK');
    else {
      frame++;
      // "JPEG" de mentira: começa com FFD8 e termina com FFD9, com o número do quadro no meio
      if (process.env.FALSO_JPEG) reply('JPEG', fs.readFileSync(process.env.FALSO_JPEG));
      else reply('JPEG', Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from(`quadro-${frame}-tela-${m[1]}-lado-${m[2]}-q-${m[3]}`), Buffer.from([0xff, 0xd9])]));
    }
  }
});
process.stdin.on('end', () => process.exit(0));
process.stdin.on('error', () => process.exit(0));
