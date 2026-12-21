// Capturador falso: fala o mesmo protocolo do tela.ps1 (stdin: `f <tela> <lado> <qualidade> [<x> <y> <w> <h>]` / `q`; stdout: etiqueta de 4 bytes + tamanho de 4 bytes + dados)
// sem capturar nada. Os testes da ponte o abrem no lugar do powershell.exe. Confere o tela.ativa como o de verdade (sessão e prazo).
// Modo (variável FALSO_MODO ou arquivo <dados>\falso-modo.txt, lido a cada pedido):
//   jpeg (padrão) = um quadro novo a cada pedido, com o número do quadro nos bytes do "JPEG"   igual = SAME   bloqueado = LOCK
//   parar = STOP e sai   erro = ERRO   mudo = não responde (a ponte tem que desistir)   cair = sai sem responder
// Com recorte (x y w h, de 0 a 10000) o quadro novo sai como JPGR: 8 bytes (x, y, w, h em uint16 big-endian) + o "JPEG" de mentira; o recorte inválido é ERRO como no tela.cs.
// FALSO_JPEG = caminho de um JPEG que vira o quadro (as cenas de preview usam o desenho tela-falsa.jpg); sem ele, o "JPEG" de mentira abaixo.
// Grava <dados>\falso-pedidos.log com o que a ponte mandou (uma linha por pedido) e o pid, para os testes conferirem. Nunca grava imagem.
// Controle (linhas m/c/w/t/k, como o tela.cs): responde OKAY com o tela.ativa válido e `controle: true`; sem isso, NEGA "controle". Cada linha de controle
// entra em falso-pedidos.log como `controle <linha>` (os quadros continuam `pedido <linha>`). Modo do controle (arquivo <dados>\falso-controle.txt, lido a cada linha):
//   ok (padrão)   nega-controle / nega-anticheat / nega-pedido / nega-falhou = NEGA com o motivo      pausado = PAUS 2400      limite = LIMI
//   travado = TRAV      parar = STOP e sai      mudo = não responde      cair = sai sem responder
//   apos-<n>-<modo> (ex.: apos-2-pausado) = as n primeiras linhas depois de escrever o modo dão OKAY, as outras seguem o <modo> (lote que para no meio)
// FALSO_ATRASO_MS = quanto o quadro demora a ser respondido (para provar que o quadro e o controle não se misturam).
// FALSO_TAMANHO = tamanho em bytes do "JPEG" de mentira (para encher os buffers da rede nos testes da corrente de quadros).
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
const controlFile = path.join(dataDir, 'falso-controle.txt');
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
const controlMode = () => {
  try {
    return fs.readFileSync(controlFile, 'utf8').trim() || 'ok';
  } catch {
    return 'ok';
  }
};
/** tela.ativa válido: existe, é desta sessão e não venceu */
const authFor = () => {
  try {
    const a = JSON.parse(fs.readFileSync(authFile, 'utf8'));
    return a && a.v === 1 && a.sessao === session && Date.parse(a.ate) > Date.now() ? a : null;
  } catch {
    return null;
  }
};
const authorized = () => Boolean(authFor());
const DELAY = Number(process.env.FALSO_ATRASO_MS || 0);
/** Linha de controle: responde como o tela.cs (a ponte já validou o formato; o capturador de verdade confere de novo) */
let lastLater = '';
let laterCount = 0;
function handleInput(line) {
  note(`controle ${line}`);
  const auth = authFor();
  if (!auth) {
    reply('STOP');
    setTimeout(() => process.exit(0), 20);
    return false;
  }
  let mode = controlMode();
  // apos-<n>-<modo>: as n primeiras linhas depois de o modo ser escrito dão OKAY, as seguintes seguem o <modo> (testa o lote que para no meio)
  const later = /^apos-(\d+)-(.+)$/.exec(mode);
  if (later) {
    if (mode !== lastLater) {
      lastLater = mode;
      laterCount = 0;
    }
    mode = laterCount++ >= Number(later[1]) ? later[2] : 'ok';
  }
  if (mode === 'parar') {
    reply('STOP');
    setTimeout(() => process.exit(0), 20);
    return false;
  }
  if (mode === 'cair') process.exit(3);
  if (mode === 'mudo') return true;
  if (auth.controle !== true) reply('NEGA', Buffer.from('controle'));
  else if (mode.startsWith('nega-')) reply('NEGA', Buffer.from(mode.slice(5)));
  else if (mode === 'pausado') reply('PAUS', Buffer.from('2400'));
  else if (mode === 'limite') reply('LIMI');
  else if (mode === 'travado') reply('TRAV');
  else reply('OKAY');
  return true;
}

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
    if (/^[mcwtk]( |$)/.test(line)) {
      if (!handleInput(line)) return;
      continue;
    }
    note(`pedido ${line}`);
    const m = /^f (\d+) (\d+) (\d+)(?: (\d+) (\d+) (\d+) (\d+))?$/.exec(line);
    const region = m && m[4] !== undefined ? [m[4], m[5], m[6], m[7]].map(Number) : null;
    if (!m || (region && (region[2] < 500 || region[3] < 500 || region[0] + region[2] > 10000 || region[1] + region[3] > 10000))) {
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
    if (DELAY > 0 && current !== 'erro') {
      // quadro devagar: as linhas seguintes esperam (o capturador de verdade também é uma coisa só) e a resposta sai depois do atraso
      const until = Date.now() + DELAY;
      while (Date.now() < until) { /* espera ocupada curta: o teste quer a ordem das respostas */ }
    }
    if (current === 'erro') reply('ERRO');
    else if (current === 'igual') reply('SAME');
    else if (current === 'bloqueado') reply('LOCK');
    else {
      frame++;
      // "JPEG" de mentira: começa com FFD8 e termina com FFD9, com o número do quadro no meio
      const head = region ? Buffer.concat(region.map((v) => Buffer.from([v >> 8, v & 255]))) : Buffer.alloc(0);
      const tag = region ? 'JPGR' : 'JPEG';
      if (process.env.FALSO_JPEG) reply(tag, Buffer.concat([head, fs.readFileSync(process.env.FALSO_JPEG)]));
      else {
        const label = Buffer.from(`quadro-${frame}-tela-${m[1]}-lado-${m[2]}-q-${m[3]}`);
        // FALSO_TAMANHO = tamanho do "JPEG" em bytes (enche com um padrão que muda a cada quadro): os testes da corrente precisam de quadros grandes para encher os buffers da rede
        const pad = Number(process.env.FALSO_TAMANHO || 0) > label.length + 4 ? Buffer.alloc(Number(process.env.FALSO_TAMANHO) - label.length - 4, frame % 251) : Buffer.alloc(0);
        reply(tag, Buffer.concat([head, Buffer.from([0xff, 0xd8]), label, pad, Buffer.from([0xff, 0xd9])]));
      }
    }
  }
});
process.stdin.on('end', () => process.exit(0));
process.stdin.on('error', () => process.exit(0));
