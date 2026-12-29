// Apoio dos testes do hook, da status line e dos instaladores.
// Todo teste roda numa pasta temporária (NOTCH_DATA_DIR e LOCALAPPDATA apontam para ela): nunca toca nos dados nem no ~/.claude reais.
// Rodar: node --test notch/claude/testes
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CLAUDE = path.join(__dirname, '..');
const HOOK = path.join(CLAUDE, 'hook.js');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Cria a pasta temporária de um teste.
 * @param {string} [prefixo]
 * @returns {{ local: string, base: string, claude: string, env: NodeJS.ProcessEnv, limpar: () => void, vivo: () => void }}
 *   local = pasta que vira o LOCALAPPDATA; base = pasta de dados; claude = <dados>/claude; vivo() = grava o batimento do notch
 */
function ambiente(prefixo = 'notch-teste-') {
  const local = fs.mkdtempSync(path.join(os.tmpdir(), prefixo));
  const base = path.join(local, 'gustavo-notch');
  const claude = path.join(base, 'claude');
  fs.mkdirSync(claude, { recursive: true });
  // NOTCH_CLAUDE_JSON: a status line lê a conta do ~/.claude.json; nos testes ele é um arquivo da pasta temporária (que não existe até o teste criar)
  const env = { ...process.env, LOCALAPPDATA: local, NOTCH_DATA_DIR: base, NOTCH_CLAUDE_JSON: path.join(local, '.claude.json') };
  // A origem da sessão depende destas variáveis; cada teste define as que quer
  for (const nome of ['CLAUDE_CODE_ENTRYPOINT', 'TERM_PROGRAM', 'CLAUDE_PROJECT_DIR', 'NOTCH_FILA_ESPERA_MS', 'NOTCH_ESPERA_MS', 'NOTCH_ESPERA_AUSENTE_MS']) delete env[nome];
  if (!path.resolve(base).startsWith(path.resolve(os.tmpdir()))) throw new Error(`pasta de teste fora do temporário: ${base}`);
  return {
    local, base, claude, env,
    limpar: () => fs.rmSync(local, { recursive: true, force: true }),
    vivo: () => fs.writeFileSync(path.join(base, 'notch2.vivo'), new Date().toISOString()),
  };
}

/** Roda o hook com um evento e espera terminar. */
function evento(amb, nome, dados = {}, env = {}) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [HOOK, nome], {
    input: JSON.stringify({ hook_event_name: nome, session_id: 'sessao-teste', cwd: 'C:/x/proj', ...dados }),
    env: { ...amb.env, ...env },
    encoding: 'utf8',
  });
  return { out: r.stdout || '', err: r.stderr || '', status: r.status, ms: Date.now() - t0 };
}

/**
 * Roda o hook e, quando o pedido aparece na pasta pedidos/, chama responder(arquivo, pedido): o papel do notch.
 * Mantém o batimento do notch vivo enquanto espera (manterVivo = false deixa o teste simular o notch fechando).
 * `hook` = outro hook.js (cópia numa pasta sem o pedidos.js, por exemplo).
 * @returns {Promise<{ out: string, ms: number, pedido: any }>}
 */
function pedir(amb, nome, dados, responder, env = {}, manterVivo = true, hook = HOOK) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    if (manterVivo) amb.vivo();
    const filho = spawn(process.execPath, [hook, nome], { env: { ...amb.env, ...env } });
    let out = '';
    let fim = false;
    let pedido = null;
    filho.stdout.on('data', (d) => (out += d));
    filho.on('close', () => { fim = true; clearInterval(timer); resolve({ out, ms: Date.now() - t0, pedido }); });
    filho.stdin.end(JSON.stringify({ hook_event_name: nome, session_id: 'sessao-teste', cwd: 'C:/x/proj', ...dados }));
    const pasta = path.join(amb.claude, 'pedidos');
    const timer = setInterval(() => {
      if (fim) return;
      if (manterVivo) amb.vivo();
      if (pedido || !fs.existsSync(pasta)) return;
      const arquivo = fs.readdirSync(pasta).find((f) => f.endsWith('.json'));   // o hook grava num .tmp e renomeia: ignora o temporário
      if (!arquivo) return;
      try { pedido = JSON.parse(fs.readFileSync(path.join(pasta, arquivo), 'utf8')); } catch { return; }
      if (responder) responder(arquivo, pedido);
    }, 50);
  });
}

/** Grava a resposta do notch a um pedido (o papel do host). */
function responder(amb, arquivo, resposta) {
  fs.mkdirSync(path.join(amb.claude, 'respostas'), { recursive: true });
  fs.writeFileSync(path.join(amb.claude, 'respostas', arquivo), JSON.stringify(resposta));
}

const lerJson = (arquivo) => JSON.parse(fs.readFileSync(arquivo, 'utf8'));

module.exports = { CLAUDE, HOOK, sleep, ambiente, evento, pedir, responder, lerJson };
