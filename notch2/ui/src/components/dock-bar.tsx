import type { DockApi } from '../hooks/use-dock'

// Dock dentro do notch fechado (apps fixados e abertos, status, data). Encaixe: sem desenho por enquanto
export function DockBar({ dock }: { dock: DockApi }) {
  void dock
  return null
}
