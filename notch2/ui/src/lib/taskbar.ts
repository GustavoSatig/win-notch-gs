// Atalhos do Windows que substituem os botões da barra de tarefas (o host aperta Win, Win+N, Win+A, Win+B, Win+D, Win+S, Win+Tab, Win+X, Win+P ou Win+K).
// A lista é a mesma de $TASKBAR_SHORTCUTS (host/taskbar.ps1): host/testes/barra.test.ps1 e barra-atalhos.test.mjs conferem
export const TASKBAR_KEYS = ['start', 'notifications', 'quick', 'tray', 'desktop', 'search', 'taskview', 'powerMenu', 'project', 'cast'] as const
export type TaskbarKey = (typeof TASKBAR_KEYS)[number]
