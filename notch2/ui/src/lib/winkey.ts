// Tecla Win no notch: estado mandado pelo host (winkey.ps1)

/** off: desligada nos Ajustes | on: capturando | paused: pausada (ver reason) | error: não conseguiu ligar */
export type WinKeyState = 'off' | 'on' | 'paused' | 'error'

/** Por que está pausada: jogo (Modo Jogo) | tela cheia | anti-cheat aberto | sem interface (WebView2 caiu ou ainda não carregou) */
export type WinKeyReason = 'game' | 'fullscreen' | 'anticheat' | 'noUi'
