import type { MiniPower } from './settings'

/**
 * Segundos no relógio do notch fechado e do dock: somem no Modo Jogo e fora da tomada (um redesenho por segundo a menos; o FPS continua).
 * power null = sem bateria ou leitura ainda não chegou: vale como na tomada
 */
export function closedClockSeconds(seconds: boolean, game: boolean, power: MiniPower | null): boolean {
  return seconds && !game && power?.plugged !== false
}
