// Segunda ponte para o teste REAL do painel de notes (Celular parte 3): outra ponte de verdade em 127.0.0.1:47631 com pasta de dados
// temporária, para o celular ter dois notes na mesma tailnet (o do Avell em https://<maquina>.<tailnet>.ts.net e este em ...:8443).
// Não é teste automático (por isso não termina em .test.js): quem roda é a pessoa, no Avell, com o Tailscale ligado.
//
//   node notch2/phone/testes/ponte-extra.js [--port 47631] [--https-port 8443]
//
// Antes (admin, avisado; desfazer: serve --https=8443 off):
//   & "C:\Program Files\Tailscale\tailscale.exe" serve --bg --https=8443 http://127.0.0.1:47631
// O que faz: sobe a ponte só em 127.0.0.1 (nunca em 0.0.0.0, nunca Funnel), grava o batimento a cada 5 s, abre um pareamento de 5 min
// e grava um .html temporário com o QR (https://<maquina>.<tailnet>.ts.net:8443/#parear=<código>). Enter = novo QR. Ctrl+C = sai e apaga tudo.
// A pasta temporária e o .html têm o código de pareamento (vale uma vez, 5 min); nada disso vai para o repositório nem para o log da ponte.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { newCode, sha256 } = require('../auth');
const { phonePaths } = require('../paths');
const { startBridge } = require('../server');
const { findExe, readTailscale } = require('../tailscale');

const argValue = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? Number(process.argv[i + 1]) || fallback : fallback;
};
const PORT = argValue('--port', 47631);
const HTTPS_PORT = argValue('--https-port', 8443);

/** QR como SVG de quadradinhos (a mesma ideia de ui/src/lib/qr.ts), com margem de 4 módulos */
function qrSvg(text) {
  const qrcode = require(require.resolve('qrcode-generator', { paths: [path.join(__dirname, '..', '..', 'ui')] }));
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const size = qr.getModuleCount();
  let d = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  const side = size + 8;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" width="320" height="320" shape-rendering="crispEdges" role="img" aria-label="QR de pareamento"><rect width="${side}" height="${side}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

async function main() {
  if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535 || PORT === 47630) {
    console.error('Porta inválida: use outra que não seja a 47630 (a da ponte de verdade).');
    process.exit(2);
  }
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-extra-'));
  const paths = phonePaths({ env: { NOTCH_DATA_DIR: base } });
  fs.mkdirSync(paths.requests, { recursive: true });
  const beat = () => fs.writeFileSync(paths.heartbeat, '');
  beat();
  const timer = setInterval(beat, 5000);

  let bridge;
  let leaving = false;
  const leave = (code) => {
    if (leaving) return;
    leaving = true;
    clearInterval(timer);
    try {
      if (bridge) bridge.stop(0);
    } catch {
      // já parou
    }
    fs.rmSync(base, { recursive: true, force: true });
    process.exit(code);
  };
  process.on('SIGINT', () => leave(0));
  process.on('SIGTERM', () => leave(0));

  try {
    bridge = await startBridge({ paths, port: PORT, onExit: (code) => leave(code) });
  } catch (erro) {
    console.error(erro && erro.code === 'EADDRINUSE' ? `A porta ${PORT} já está em uso.` : `Não consegui subir a ponte (${erro && erro.code ? erro.code : 'erro'}).`);
    return leave(1);
  }
  await bridge.refreshTailscale();
  const tail = await readTailscale({ exe: findExe(), port: PORT });
  const origin = tail.tailscale === 'ok' && tail.dnsName ? `https://${tail.dnsName}${HTTPS_PORT === 443 ? '' : `:${HTTPS_PORT}`}` : `http://127.0.0.1:${PORT}`;
  if (tail.tailscale !== 'ok') console.log('Aviso: Tailscale não está pronto; o link vale só neste PC (http://127.0.0.1) e serve só para conferir a ponte.');
  else if (tail.serve !== 'ok') console.log(`Aviso: falta o serve. Como administrador: tailscale serve --bg --https=${HTTPS_PORT} http://127.0.0.1:${PORT}`);

  const html = path.join(base, 'parear.html');
  function openPairing() {
    const code = newCode();
    fs.writeFileSync(path.join(paths.requests, `p${Date.now().toString(36)}.json`), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 5 * 60 * 1000 }));
    const link = `${origin}/#parear=${code}`;
    fs.writeFileSync(
      html,
      `<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>Parear ponte extra</title><body style="font-family:sans-serif;text-align:center;background:#111;color:#eee"><h2>Ponte extra (porta ${PORT})</h2>${qrSvg(link)}<p>Vale por 5 minutos, uma vez só.</p><p style="word-break:break-all;font-size:12px;color:#aaa">${link}</p></body>`,
    );
    console.log(`\nQR novo (5 min): ${html}\nLink para colar no painel: ${link}`);
  }
  openPairing();
  console.log(`Ponte extra no ar em 127.0.0.1:${PORT}. Enter = novo QR; Ctrl+C = sair e apagar a pasta temporária (${base}).`);
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', () => openPairing());
}

main().catch(() => process.exit(1));
