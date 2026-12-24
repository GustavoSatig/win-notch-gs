// Menus de cartão do notch (botão direito, menu de um app do dock, "^" e ⊞): um só aberto por vez.
// kind: quick = menu rápido do botão direito | app = menu de um app do dock (key) | tray = "^" do dock | power = "Desligar e mais" (⏻ do menu rápido) | overflow = "…" do dock (apps que não couberam na barra)
// x: centro (px da janela) do botão clicado; o menu abre embaixo dele (power: null = centrado, sem botão de origem)
export type OpenMenu = { kind: 'quick' } | { kind: 'app'; key: string; x: number } | { kind: 'tray'; x: number } | { kind: 'power'; x: number | null } | { kind: 'overflow'; x: number }
export type MenuKind = OpenMenu['kind']

// open: abre um e fecha os outros | toggleQuick: botão direito de novo fecha o menu rápido | close: fecha tudo ou só o tipo dado
export type MenuAction = { type: 'open'; menu: OpenMenu } | { type: 'toggleQuick' } | { type: 'close'; kind?: MenuKind }

export function menuReducer(state: OpenMenu | null, action: MenuAction): OpenMenu | null {
  switch (action.type) {
    case 'open':
      return action.menu
    case 'toggleQuick':
      return state?.kind === 'quick' ? null : { kind: 'quick' }
    case 'close':
      return action.kind === undefined || state?.kind === action.kind ? null : state
  }
}

// Os valores que o resto do notch lê do menu aberto
export function menuView(menu: OpenMenu | null) {
  return {
    quick: menu?.kind === 'quick',
    appKey: menu?.kind === 'app' ? menu.key : null,
    tray: menu?.kind === 'tray',
    power: menu?.kind === 'power',
    overflow: menu?.kind === 'overflow',
    x: menu && menu.kind !== 'quick' ? menu.x : null,
  }
}
