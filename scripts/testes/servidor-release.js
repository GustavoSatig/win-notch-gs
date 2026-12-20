// Servidor de teste do instalador: serve uma pasta por HTTP só em 127.0.0.1, tudo como application/octet-stream sem charset
// (é assim que o GitHub serve os anexos de uma release; o instalar.ps1 não pode depender de tipo nem de charset).
// Uso: node servidor-release.js <pasta> <porta>   (porta 0 = escolhe uma livre; a linha "ouvindo 127.0.0.1:<porta>" sai no stdout)
const http = require('http');
const fs = require('fs');
const path = require('path');

const pasta = path.resolve(process.argv[2] || '.');
const porta = Number(process.argv[3] || 0);

const servidor = http.createServer((req, res) => {
  if (req.method !== 'GET') { res.writeHead(405); res.end(); return; }
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch { res.writeHead(400); res.end(); return; }
  const arquivo = path.resolve(pasta, '.' + rel);
  // nunca sai da pasta servida
  if (arquivo !== pasta && !arquivo.startsWith(pasta + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.stat(arquivo, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); res.end('nao achei'); return; }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': st.size });
    fs.createReadStream(arquivo).pipe(res);
  });
});
servidor.listen(porta, '127.0.0.1', () => {
  console.log('ouvindo 127.0.0.1:' + servidor.address().port);
});
