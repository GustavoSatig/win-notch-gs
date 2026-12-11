// Tailscale pela CLI (execFile, sem shell): estado, nome da máquina, dono (login) e se o `tailscale serve` aponta para a ponte.
// Formato do JSON do Tailscale é suposição ([S] do plano): tudo defensivo; resposta fora do formato = 'error'.
// O executor é injetável (testes usam fixtures e uma CLI falsa; a ponte real usa o execFile).
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const WIN_EXE = 'C:\\Program Files\\Tailscale\\tailscale.exe';
const TIMEOUT_MS = 5000;

/**
 * tailscale.exe no PATH ou na pasta padrão do instalador
 * @param {{ env?: Record<string, string | undefined>, platform?: string, exists?: (file: string) => boolean }} [opcoes]
 * @returns {string | null}
 */
function findExe(opcoes = {}) {
  const env = opcoes.env || process.env;
  const platform = opcoes.platform || process.platform;
  const exists = opcoes.exists || ((f) => fs.existsSync(f));
  const name = platform === 'win32' ? 'tailscale.exe' : 'tailscale';
  const separator = platform === 'win32' ? ';' : ':';
  for (const part of String(env.PATH || env.Path || '').split(separator)) {
    const dir = part.trim().replace(/^"|"$/g, '');
    if (dir && exists(path.join(dir, name))) return path.join(dir, name);
  }
  if (platform === 'win32' && exists(WIN_EXE)) return WIN_EXE;
  return null;
}

/** Executor de verdade: (arquivo, argumentos) -> Promise<{ stdout }>; rejeita com .code (ENOENT etc.) */
function defaultExec(file, args) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: TIMEOUT_MS, windowsHide: true, maxBuffer: 1024 * 1024, shell: false }, (erro, stdout) => {
      if (erro) reject(erro);
      else resolve({ stdout: String(stdout) });
    });
  });
}

/**
 * `tailscale status --json` -> { backend, dnsName, owner }
 * @param {string} text
 * @returns {{ backend: string, dnsName: string | null, owner: string | null } | null} null = não é o JSON esperado
 */
function parseStatus(text) {
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (!json || typeof json !== 'object' || typeof json.BackendState !== 'string') return null;
  const self = json.Self && typeof json.Self === 'object' ? json.Self : null;
  const dns = self && typeof self.DNSName === 'string' ? self.DNSName.replace(/\.$/, '').toLowerCase() : '';
  const user = self && json.User && typeof json.User === 'object' ? json.User[String(self.UserID)] : null;
  const owner = user && typeof user.LoginName === 'string' && user.LoginName ? user.LoginName.toLowerCase() : null;
  return { backend: json.BackendState, dnsName: /^[a-z0-9.-]+\.ts\.net$/.test(dns) ? dns : null, owner };
}

/** `tailscale serve status --json` aponta para 127.0.0.1:<porta>? */
function parseServe(text, port) {
  try {
    const json = JSON.parse(text);
    return Boolean(json && typeof json === 'object') && JSON.stringify(json).includes(`127.0.0.1:${port}`);
  } catch {
    return false;
  }
}

/**
 * Lê tudo de uma vez. Nunca rejeita.
 * @param {{ exe: string | null, port: number, exec?: (file: string, args: string[]) => Promise<{ stdout: string }> }} opcoes
 * @returns {Promise<{ tailscale: 'ok' | 'missing' | 'stopped' | 'error', serve: 'ok' | 'missing', dnsName: string | null, owner: string | null }>}
 */
async function readTailscale({ exe, port, exec = defaultExec }) {
  const none = { tailscale: 'missing', serve: 'missing', dnsName: null, owner: null };
  if (!exe) return none;
  let status;
  try {
    status = parseStatus((await exec(exe, ['status', '--json'])).stdout);
  } catch (erro) {
    return { ...none, tailscale: erro && erro.code === 'ENOENT' ? 'missing' : 'error' };
  }
  if (!status) return { ...none, tailscale: 'error' };
  if (status.backend !== 'Running') return { ...none, tailscale: 'stopped' };
  if (!status.dnsName) return { ...none, tailscale: 'error' };
  let serve = 'missing';
  try {
    if (parseServe((await exec(exe, ['serve', 'status', '--json'])).stdout, port)) serve = 'ok';
  } catch {
    // sem serve configurado a CLI pode sair com erro: vale "faltando"
  }
  return { tailscale: 'ok', serve, dnsName: status.dnsName, owner: status.owner };
}

module.exports = { findExe, readTailscale, parseStatus, parseServe, defaultExec, WIN_EXE };
