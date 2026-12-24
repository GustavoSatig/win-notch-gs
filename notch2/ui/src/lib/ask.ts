// O pedido do Claude que está na tela agora e o que dá para fazer com ele: plano para ler, motivo ao negar e resposta de texto livre.
// Funções puras (só import type, fora a escolha do pedido em card-stack.ts, que também é pura): rodam também no node --test (tools/testes/claude-cartao.test.mjs)
import type { PermissionRequest, Question, QuestionAnswers } from './claude'
import type { UiMessage } from '../contracts/messages'
import { pickAsk, type AskChoice } from './card-stack'

/** permission = Permitir/Negar · question = pergunta com opções · plan = ExitPlanMode · queue = "rodar o próximo da fila?" */
export type AskKind = 'permission' | 'question' | 'plan' | 'queue'

/** Motivo ao negar, pedido de mudança no plano e resposta de texto livre: até isto (o hook confere de novo) */
export const ASK_TEXT_MAX = 2000
/** O contador de caracteres só aparece a partir daqui */
export const ASK_COUNT_FROM = 1500
/** Altura do cartão de permissão (px) sem e com o campo "Diga o motivo" aberto */
export const PERMISSION_H = 62
export const PERMISSION_REASON_H = 112
/** Cartão do comando perigoso (vermelho, comando em até 3 linhas) e a linha a mais do campo do motivo ou do "Sempre" */
export const PERMISSION_DANGER_H = 114
export const PERMISSION_EXTRA_H = PERMISSION_REASON_H - PERMISSION_H
/** Plano: partes fixas do cartão (cabeçalho, botões, respiros) e do campo de texto, para dividir o que sobra com o texto que rola */
export const PLAN_CHROME_H = 96
export const PLAN_FIELD_H = 58
/** Menor altura da área de rolagem do plano */
export const PLAN_TEXT_MIN_H = 64

/**
 * O pedido que a tela mostra: o escolhido nas setas do cartão (pelo id) ou, sem escolha, o mais antigo. Um lugar só decide (o hook use-ask-pick.ts guarda a escolha);
 * mudar de pedido muda o id, e com ele as travas e os campos abertos recomeçam
 */
export function currentAsk(requests: readonly PermissionRequest[], choice: AskChoice | null = null): PermissionRequest | undefined {
  return pickAsk(requests, choice)
}

export function askKind(request: Pick<PermissionRequest, 'queue' | 'plan' | 'questions'>): AskKind {
  if (request.queue) return 'queue'
  if (request.plan) return 'plan'
  return request.questions ? 'question' : 'permission'
}

/**
 * Como o pedido entra nas regras de superfície (lib/surface.ts): o plano conta como pergunta (cartão alto, com altura medida).
 * Recebe booleanos de propósito: o notch.tsx chama isto antes de montar a entrada das superfícies, e passar o objeto do pedido
 * faria o React Compiler achar que a entrada muda depois (ele não memoiza o que cruza com um objeto que outras funções recebem)
 */
export function surfaceRequest(present: boolean, questionLike: boolean): 'none' | 'permission' | 'question' {
  if (!present) return 'none'
  return questionLike ? 'question' : 'permission'
}

/** Altura do cartão de permissão: o comando perigoso é mais alto; o campo do motivo ou a linha do "Sempre" aberta acrescenta uma linha */
export function permissionHeight(extraOpen: boolean, danger = false): number {
  return (danger ? PERMISSION_DANGER_H : PERMISSION_H) + (extraOpen ? PERMISSION_EXTRA_H : 0)
}

/** O pedido parece perigoso (o hook conferiu o comando inteiro)? Texto vazio nunca é perigo: o hook sempre manda o motivo */
export function isDangerous(request: Pick<PermissionRequest, 'danger'>): boolean {
  return typeof request.danger === 'string' && request.danger.length > 0
}

/** "Parece perigoso: apaga arquivos" */
export function dangerText(request: Pick<PermissionRequest, 'danger'>): string {
  return isDangerous(request) ? `Parece perigoso: ${request.danger}` : ''
}

/** Texto da linha do "Sempre": o que passa a valer nesta sessão (regras em texto, separadas por vírgula) */
export function alwaysText(request: Pick<PermissionRequest, 'always'>): string {
  return (request.always ?? []).join(', ')
}

/**
 * O botão "Sempre" aparece? Hook novo (formato 2), com regras que o próprio hook aprovou (nunca em perigo: ele não manda regra),
 * e só em permissão comum (nem fila, nem plano, nem pergunta)
 */
export function canAlways(request: Pick<PermissionRequest, 'writable' | 'always' | 'danger' | 'queue' | 'plan' | 'questions'>): boolean {
  return request.writable && !request.queue && !request.plan && !request.questions && !isDangerous(request) && (request.always?.length ?? 0) > 0
}

/** O texto que o painel mostra do pedido: o inteiro, quando o comando foi cortado e ele veio */
export function fullTargetText(request: Pick<PermissionRequest, 'target' | 'cut' | 'fullTarget'>): string {
  return request.cut && request.fullTarget ? request.fullTarget : request.target
}

/** O hook novo (formato 2) aceita o texto; sem ele (hook antigo, pedido lido da janela do Claude Desktop) o campo nem aparece */
export function canWriteAsk(request: Pick<PermissionRequest, 'writable' | 'queue'>): boolean {
  return request.writable && !request.queue
}

/** O texto digitado serve? Devolve o texto aparado ou null (vazio ou acima de ASK_TEXT_MAX) */
export function askText(raw: string): string | null {
  const text = raw.trim()
  return text.length > 0 && text.length <= ASK_TEXT_MAX ? text : null
}

/**
 * Plano na tela: `review` = tem o texto para ler (aprovar vale se `approvable`); `open` = sem texto (hook de outra versão, espelho do celular):
 * só dá para abrir o app e decidir lá
 */
export function planMode(plan: NonNullable<PermissionRequest['plan']>): 'review' | 'open' {
  return plan.text ? 'review' : 'open'
}

/** Plano que o notch não pode aprovar: cortado, ou origem que ainda não foi conferida. Vira "Abrir para aprovar" */
export function planNeedsApp(plan: NonNullable<PermissionRequest['plan']>): boolean {
  return !plan.approvable
}

/** Por que não se aprova pelo notch (texto do cartão) */
export function planAppReason(plan: NonNullable<PermissionRequest['plan']>): string {
  if (plan.cut) return 'Plano grande demais para aprovar por aqui. Abra no Claude, leia inteiro e aprove lá.'
  return 'Aprovar por aqui não vale nesta origem. Abra no Claude para aprovar.'
}

/** Estimativa da altura do cartão do plano até o próprio cartão medir (cabe até o teto) */
export function planPeekHeightGuess(plan: NonNullable<PermissionRequest['plan']>, max: number): number {
  const lines = Math.ceil(plan.text.length / 90) + (plan.text.match(/\n/g)?.length ?? 0)
  return Math.min(max, PLAN_CHROME_H + Math.max(PLAN_TEXT_MIN_H, Math.min(lines * 18, 220)))
}

/** Altura máxima da área de rolagem do plano: o que cabe no teto do cartão, menos o campo de texto quando está aberto */
export function planTextMaxHeight(cardMax: number, fieldOpen: boolean): number {
  return Math.max(PLAN_TEXT_MIN_H, cardMax - PLAN_CHROME_H - (fieldOpen ? PLAN_FIELD_H : 0))
}

/**
 * Resposta de uma pergunta por "Outra resposta": na escolha única o texto é a resposta; na múltipla ele entra no fim, depois das opções marcadas
 * (na ordem das opções, separadas por ", "). null = texto inválido
 */
export function otherAnswer(question: Pick<Question, 'multi' | 'options'>, picked: ReadonlySet<string>, raw: string): string | null {
  const text = askText(raw)
  if (!text) return null
  if (!question.multi) return text
  const labels = question.options.filter((o) => picked.has(o.label)).map((o) => o.label)
  const answer = [...labels, text].join(', ')
  return answer.length <= ASK_TEXT_MAX ? answer : null   // o hook confere o total
}

/** Mensagem do notch ao host para Permitir, Negar (com o motivo, se o hook aceita) ou terminal */
export function decisionMessage(request: Pick<PermissionRequest, 'id' | 'writable'>, decision: 'permitir' | 'negar' | 'terminal', message?: string): UiMessage {
  if (decision !== 'negar') return { type: 'permission', id: request.id, decision }
  // hook antigo (sem formato 2) não entende o motivo: ele se perderia calado, então nem vai
  const reason = request.writable && message ? message : undefined
  return reason ? { type: 'permission', id: request.id, decision, message: reason } : { type: 'permission', id: request.id, decision }
}

/** "Sempre": permite e não pergunta mais nesta sessão. Só sai com regras aprovadas pelo hook (canAlways); a regra em si nunca passa por aqui */
export function alwaysMessage(request: Pick<PermissionRequest, 'id' | 'writable' | 'always' | 'danger' | 'queue' | 'plan' | 'questions'>): UiMessage {
  return canAlways(request) ? { type: 'permission', id: request.id, decision: 'permitir', always: true } : { type: 'permission', id: request.id, decision: 'permitir' }
}

/** Mensagem do notch ao host para a resposta de uma pergunta; `free` (perguntas respondidas por texto) só vai com o hook que aceita */
export function answerMessage(request: Pick<PermissionRequest, 'id' | 'writable'>, answers: QuestionAnswers, free?: string[]): UiMessage {
  const texts = request.writable && free?.length ? free : undefined
  return texts ? { type: 'permission', id: request.id, decision: 'responder', answers, free: texts } : { type: 'permission', id: request.id, decision: 'responder', answers }
}
