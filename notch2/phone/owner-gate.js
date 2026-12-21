// Porteiro do dono da ponte (puro, relógio e releitura injetáveis): decide se o login que o `tailscale serve` mandou é o do dono do PC.
// O dono vem da leitura do Tailscale, que às vezes falha por um instante (Tailscale recém-ligado, CLI lenta logo depois do boot).
// Para isso não virar "Conta do Tailscale diferente" no celular:
//  - leitura `ok` = vale o que veio;
//  - leitura com erro logo depois de uma `ok` = segue valendo a última boa por até `graceMs` (10 min);
//  - dono ainda desconhecido (Tailscale parado, ausente ou sem leitura boa) e login presente = 'starting' (a ponte responde 503 e relê).
// O login e o nome da máquina nunca saem daqui para log.

/**
 * @param {{ now?: () => number, refresh?: () => void, graceMs?: number, debounceMs?: number }} [opcoes]
 */
function createOwnerGate({ now = Date.now, refresh = () => {}, graceMs = 10 * 60 * 1000, debounceMs = 3000 } = {}) {
  /** @type {{ owner: string | null, dnsName: string | null, at: number } | null} última leitura boa */
  let lastOk = null;
  /** @type {'none' | 'ok' | 'error' | 'stopped' | 'missing'} resultado da leitura mais recente */
  let latest = 'none';
  let lastRefresh = -Infinity;

  return {
    /** Guarda a leitura nova (o objeto que o readTailscale devolve) */
    update(tail) {
      const status = tail && typeof tail.tailscale === 'string' ? tail.tailscale : 'error';
      latest = status === 'ok' || status === 'error' || status === 'stopped' || status === 'missing' ? status : 'error';
      if (latest === 'ok') lastOk = { owner: tail.owner || null, dnsName: tail.dnsName || null, at: now() };
    },
    /** Dono e nome da máquina que valem agora */
    effective() {
      if (latest === 'ok' && lastOk) return { owner: lastOk.owner, dnsName: lastOk.dnsName };
      if (latest === 'error' && lastOk && now() - lastOk.at <= graceMs) return { owner: lastOk.owner, dnsName: lastOk.dnsName };
      return { owner: null, dnsName: null };
    },
    /**
     * 'ok' = é o dono · 'owner' = login vazio ou diferente (403) · 'starting' = ainda não sei quem é o dono (503; pede nova leitura, no máximo 1 a cada `debounceMs`)
     * @param {string} login
     */
    check(login) {
      const given = String(login || '').toLowerCase();
      if (!given) return 'owner';
      const { owner } = this.effective();
      if (owner) return given === owner ? 'ok' : 'owner';
      // leitura boa sem dono (máquina com etiqueta, sem usuário): não é questão de esperar, a API fica fechada de vez
      if (latest === 'ok') return 'owner';
      const t = now();
      if (t - lastRefresh >= debounceMs) {
        lastRefresh = t;
        try {
          refresh();
        } catch {
          // a releitura é só uma ajuda
        }
      }
      return 'starting';
    },
  };
}

module.exports = { createOwnerGate };
