// "Em chamada": algum app que não é o notch está usando o microfone ou a câmera (o ponto de privacidade do Windows 11).
// Nessa hora o notch fica discreto: sem som de aviso, sem avisos de baixa prioridade e, no pedido e na pergunta do Claude,
// só a ferramenta e o projeto (o comando, o diff e o texto da pergunta ficam fora da tela que pode estar compartilhada).
// Funções puras (só import type): rodam também no node --test (tools/testes/chamada.test.mjs)
import type { PermissionRequest } from './claude'
import type { PrivacyUse } from './system-icons'

export interface PrivacyLists {
  mic: readonly PrivacyUse[]
  cam: readonly PrivacyUse[]
}

/**
 * Em chamada = câmera em uso, ou microfone em uso por outro app.
 * ownMicTest: o teste de microfone do próprio notch está aberto (Ajustes › Som); o host é quem abre o microfone,
 * então a lista do microfone não conta enquanto o teste dura. A câmera conta sempre (o notch nunca abre a câmera).
 */
export function callActive(privacy: PrivacyLists, ownMicTest: boolean): boolean {
  return privacy.cam.length > 0 || (!ownMicTest && privacy.mic.length > 0)
}

/**
 * O que o aviso discreto mostra de um pedido: só o projeto e o nome da ferramenta (Bash, Edit, AskUserQuestion...).
 * Nunca o `title` (vem do hook como "Editando arquivo.ts" ou "Rodando comando..."), o `target` (comando, caminho), o diff nem o texto da pergunta
 */
export function discreetLabel(request: Pick<PermissionRequest, 'project' | 'tool'>): { project: string; tool: string } {
  return { project: request.project, tool: request.tool || 'Ferramenta' }
}
