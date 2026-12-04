// Status line do Claude Code para o notch: mostra o modelo e o % do limite e grava o uso para o Neko
// Uso (no ~/.claude/settings.json): "statusLine": { "type": "command", "command": "node \"<repo>/notch/claude/statusline.js\"" }
// Entrada: JSON do Claude Code pelo stdin; rate_limits.five_hour / seven_day { used_percentage (0-100), resets_at (epoch s) }
//   (só aparece em contas Pro/Max, depois da primeira resposta da sessão)
// Saída: uma linha no terminal e %LOCALAPPDATA%\gustavo-notch\claude-uso.json
//   { atualizado, cincoHoras: { uso, volta } | null, seteDias: { uso, volta } | null }  (volta em ISO)
// Só regrava o arquivo quando o % muda ou a cada 10 min (o notch relê a cada gravação)
// Regra: nunca quebrar a status line — qualquer erro é engolido e a linha sai mesmo assim
const fs = require('fs');
const path = require('path');
const os = require('os');

const USO = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'gustavo-notch', 'claude-uso.json');
const REGRAVAR_MS = 10 * 60_000;

// Janela do limite no formato do notch; null se o Claude Code não mandou
function janela(j) {
  if (!j || typeof j.used_percentage !== 'number') return null;
  const volta = Number(j.resets_at) > 0 ? new Date(Number(j.resets_at) * 1000).toISOString() : null;
  return { uso: Math.round(j.used_percentage * 10) / 10, volta };
}

function gravarUso(limites) {
  const novo = { cincoHoras: janela(limites.five_hour), seteDias: janela(limites.seven_day) };
  if (!novo.cincoHoras && !novo.seteDias) return;
  let atual = null;
  try { atual = JSON.parse(fs.readFileSync(USO, 'utf8')); } catch { /* ainda não existe */ }
  const igual = atual && JSON.stringify({ cincoHoras: atual.cincoHoras, seteDias: atual.seteDias }) === JSON.stringify(novo);
  if (igual && Date.now() - Date.parse(atual.atualizado) < REGRAVAR_MS) return;
  fs.mkdirSync(path.dirname(USO), { recursive: true });
  const tmp = `${USO}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ atualizado: new Date().toISOString(), ...novo }));
  fs.renameSync(tmp, USO);
}

function linha(dados) {
  const partes = [dados.model?.display_name || 'Claude'];
  const l = dados.rate_limits || {};
  if (typeof l.five_hour?.used_percentage === 'number') partes.push(`5h ${Math.round(l.five_hour.used_percentage)}%`);
  if (typeof l.seven_day?.used_percentage === 'number') partes.push(`7d ${Math.round(l.seven_day.used_percentage)}%`);
  return partes.join(' · ');
}

let entrada = '';
process.stdin.on('data', (parte) => (entrada += parte));
process.stdin.on('end', () => {
  let dados = {};
  try { dados = JSON.parse(entrada || '{}') || {}; } catch { /* entrada inválida */ }
  try { if (dados.rate_limits) gravarUso(dados.rate_limits); } catch { /* o uso é só para o notch */ }
  let texto = 'Claude';
  try { texto = linha(dados); } catch { /* linha padrão */ }
  process.stdout.write(texto);
});
