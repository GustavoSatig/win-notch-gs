/** Segundos no relógio do notch fechado e do dock: no Modo Jogo ele perde os segundos (um redesenho por segundo a menos; o FPS continua) */
export function closedClockSeconds(seconds: boolean, game: boolean): boolean {
  return seconds && !game
}
