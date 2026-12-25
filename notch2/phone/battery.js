// Bateria do celular (Celular › Bateria do celular no notch): o app manda { level, charging } quando está aberto e a ponte guarda só o último valor de cada aparelho
// pareado, na memória. Nada vai ao log, ao disco da ponte nem ao push; o `estado.json` leva o valor para o host mostrar no notch.
// A hora é a da ponte (não a do celular): o notch mostra "62% às 14:32" e esmaece a leitura velha.

/**
 * Corpo do POST /api/battery -> leitura limpa, ou null (fora do formato).
 * `level` é inteiro de 0 a 100 e `charging` é booleano; o que sobrar no corpo é ignorado e nunca guardado.
 * @param {unknown} body
 * @returns {{ level: number, charging: boolean } | null}
 */
function parseBattery(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const { level, charging } = /** @type {Record<string, unknown>} */ (body);
  if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > 100) return null;
  if (typeof charging !== 'boolean') return null;
  return { level, charging };
}

/**
 * Última leitura de cada aparelho (só na memória; some quando a ponte reinicia).
 * @param {{ now?: () => number }} [opcoes]
 */
function createBattery({ now = Date.now } = {}) {
  /** @type {Map<string, { level: number, charging: boolean, at: string }>} */
  const readings = new Map();
  return {
    /** Guarda a leitura do aparelho (já validada por parseBattery); a hora é a de agora */
    set(deviceId, reading) {
      readings.set(deviceId, { level: reading.level, charging: reading.charging, at: new Date(now()).toISOString() });
    },
    /** Última leitura do aparelho, ou null (nunca leu) */
    get(deviceId) {
      return readings.get(deviceId) || null;
    },
    /** O aparelho saiu do painel: a leitura vai junto */
    forget(deviceId) {
      readings.delete(deviceId);
    },
    /** Descarta a leitura de quem não está mais pareado */
    prune(keepIds) {
      const keep = new Set(keepIds);
      for (const id of [...readings.keys()]) if (!keep.has(id)) readings.delete(id);
    },
  };
}

module.exports = { parseBattery, createBattery };
