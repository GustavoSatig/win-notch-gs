// Notch fechado: onde o limite do Claude aparece (um assunto, um chip só)

/** Onde mostrar o limite: 'chip' dentro do chip de uso, 'separate' no chip "Limite" sozinho, 'none' em lugar nenhum */
export type LimitPlace = 'chip' | 'separate' | 'none'

/**
 * O limite só tem um lugar:
 * - sem limite ativo ou com "Limite" desligado nos Ajustes: nenhum;
 * - com o chip de uso à mostra: dentro dele;
 * - com o chip de uso escondido (ajuste ou módulo desligado): o chip "Limite" separado.
 */
export function limitPlace(limitActive: boolean, limitOn: boolean, usageOn: boolean): LimitPlace {
  if (!limitActive || !limitOn) return 'none'
  return usageOn ? 'chip' : 'separate'
}

/** Texto do limite dentro do chip de uso: "volta 17h"; sem horário nenhum (o rótulo vem como "limite"), só "limite" */
export function limitChipText(limitLabel: string): string {
  const label = limitLabel.trim()
  if (!label || label === 'limite') return 'limite'
  return `volta ${label}`
}
