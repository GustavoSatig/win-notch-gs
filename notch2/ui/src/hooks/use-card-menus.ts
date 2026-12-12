import { useCallback, useReducer } from 'react'
import { menuReducer, menuView, type MenuKind, type OpenMenu } from '../lib/menus'

// Estado único dos menus de cartão (lib/menus.ts): abrir um fecha os outros
export function useCardMenus() {
  const [openMenu, dispatch] = useReducer(menuReducer, null)
  const open = useCallback((menu: OpenMenu) => dispatch({ type: 'open', menu }), [])
  const toggleQuick = useCallback(() => dispatch({ type: 'toggleQuick' }), [])
  const close = useCallback((kind?: MenuKind) => dispatch({ type: 'close', kind }), [])
  return { ...menuView(openMenu), open, toggleQuick, close }
}
