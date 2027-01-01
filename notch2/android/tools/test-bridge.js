// Ponte de verdade para testar o app: mesmo arranjo do phone/testes/ajuda.js
// (NOTCH_DATA_DIR temporário, porta aleatória em 127.0.0.1, Tailscale falso). Usada pelo BridgeRealTest e no emulador:
//   node test-bridge.js [minutos]   -> digitar "code" e colar no app http://10.0.2.2:<porta>/#parear=<código>
// Saída: uma linha JSON { port } e uma resposta por comando. Comandos: code, game-on, game-off, notch-off, notch-on, devices.
// Fecha quando a entrada fecha ou passa o prazo (argumento em minutos, padrão 2).
const fs = require('fs');
const readline = require('readline');
const { boot, cleanup, sleep } = require('../../phone/testes/ajuda.js');
const { newCode, sha256 } = require('../../phone/auth.js');

const minutes = Number(process.argv[2]) || 2;
const say = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

/** Abre um pareamento como o host faz e espera a ponte pegar o pedido */
async function openPairing(env) {
  const code = newCode();
  const file = `${env.paths.requests}/app${Date.now().toString(16)}.json`;
  fs.writeFileSync(file, JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 5 * 60 * 1000 }));
  for (let i = 0; i < 100 && fs.existsSync(file); i++) await sleep(20);
  return code;
}

async function main() {
  const env = await boot();
  // batimento do host de mentira: sem ele a ponte sai em 30 s
  let notchOn = true;
  const beat = () => notchOn && fs.writeFileSync(env.paths.heartbeat, '');
  const heart = setInterval(beat, 5000);
  const done = () => {
    clearInterval(heart);
    cleanup(env);
    process.exit(0);
  };
  setTimeout(done, minutes * 60 * 1000).unref();
  const lines = readline.createInterface({ input: process.stdin });
  lines.on('close', done);
  const commands = {
    code: async () => ({ code: await openPairing(env) }),
    'game-on': async () => (fs.writeFileSync(env.paths.gameFlag, ''), {}),
    'game-off': async () => (fs.rmSync(env.paths.gameFlag, { force: true }), {}),
    // batimento velho (a ponte só sai depois de 30 s)
    'notch-off': async () => {
      notchOn = false;
      const old = new Date(Date.now() - 20000);
      fs.utimesSync(env.paths.heartbeat, old, old);
      return {};
    },
    'notch-on': async () => {
      notchOn = true;
      beat();
      return {};
    },
    devices: async () => {
      let list = [];
      try {
        list = JSON.parse(fs.readFileSync(env.paths.devices, 'utf8')).devices;
      } catch {
        // ainda sem aparelhos
      }
      return { names: list.map((d) => d.name) };
    },
  };
  lines.on('line', async (line) => {
    const run = commands[line.trim()];
    say(run ? await run() : { error: 'comando' });
  });
  say({ port: env.port });
}

main().catch(() => process.exit(1));
