import { Bot, Briefcase, CalendarDays, Container, Gauge, LayoutGrid, ListOrdered, MessagesSquare, Monitor, Music, BatteryCharging, Printer, Workflow, type LucideIcon } from 'lucide-react'
import { can, type Capabilities, type Capability } from './capabilities'
import { PACK_LABEL, type ModuleId, type ModuleSettings, type PackId, type PackSettings } from './settings'

// Módulos: partes inteiras do notch que dá para desligar (Ajustes › Módulos).
// Módulo ligado = ligado nos Ajustes E com a capacidade de que depende (se depender de alguma) disponível nesta máquina.
// O host aplica a mesma regra (modules.ps1): desligado = sem vigia, sem timer e sem leitura.
export interface ModuleInfo {
  id: ModuleId
  label: string
  icon: LucideIcon
  /** o que o módulo é, em uma linha */
  detail: string
  /** o que desligar tira do notch (dica da linha) */
  off: string
  /** capacidade do host de que ele depende; sem ela o módulo fica indisponível */
  capability?: Capability
  /** por que está indisponível (quando a capacidade falta) */
  missing?: string
  /** pacote de uso que segura a capacidade dele (Ajustes › Geral) */
  pack?: PackId
}

export const MODULES: ModuleInfo[] = [
  {
    id: 'claude',
    label: 'Claude Code',
    icon: Bot,
    detail: 'Sessões, permissões e avisos de “terminou”',
    off: 'Desligado: o notch para de ler as sessões e de responder permissões (o Claude volta a perguntar no terminal). Some o card do Claude e os avisos.',
  },
  {
    id: 'claudeDesktop',
    label: 'Claude Desktop',
    icon: Monitor,
    detail: 'Perguntas do app Claude Desktop no notch',
    off: 'Desligado: o notch deixa de olhar a janela do app Claude Desktop em busca de perguntas.',
    capability: 'claudeDesktop',
    missing: 'o app Claude Desktop não foi encontrado',
  },
  {
    id: 'media',
    label: 'Mídia',
    icon: Music,
    detail: 'Card de música, capa e controles',
    off: 'Desligado: some o card de mídia e a capa no notch fechado; o notch não consulta mais o que está tocando.',
  },
  {
    id: 'agenda',
    label: 'Agenda',
    icon: CalendarDays,
    detail: 'Calendários iCal e aviso de reuniões',
    off: 'Desligado: o notch não baixa mais as agendas, some o próximo evento do relógio e os avisos de reunião.',
  },
  {
    id: 'apps',
    label: 'Apps',
    icon: LayoutGrid,
    detail: 'Aba Apps: busca, fixados e janelas',
    off: 'Desligado: some a aba Apps (busca no Iniciar, fixados e janelas abertas). O dock da barra continua com os próprios ajustes.',
  },
  {
    id: 'accessories',
    label: 'Acessórios',
    icon: BatteryCharging,
    detail: 'Bateria de mouse, fone e controle',
    off: 'Desligado: o notch para de ler a bateria dos acessórios e some o aviso de bateria baixa e a tela de aparelhos Bluetooth.',
  },
  {
    id: 'docker',
    label: 'Docker',
    icon: Container,
    detail: 'Tela Docker: containers e imagens',
    off: 'Desligado: some a entrada do Docker na aba Controle e o notch não consulta mais o docker.exe.',
    capability: 'docker',
    missing: 'o Docker não está instalado',
    pack: 'work',
  },
  {
    id: 'agents',
    label: 'Agentes',
    icon: Workflow,
    detail: 'Subagentes do Claude (tela na Agora e bolinhas)',
    off: 'Desligado: some a tela dos Agentes e as bolinhas do notch fechado; o notch não vigia mais a pasta dos subagentes.',
  },
  {
    id: 'usage',
    label: 'Uso da IA',
    icon: Gauge,
    detail: 'Barrinhas e avisos do limite de uso',
    off: 'Desligado: somem as barrinhas, os avisos de 50/75/90/95% e o aviso “sem leitura”; o notch não lê mais a pasta de uso.',
  },
  {
    id: 'queue',
    label: 'Fila',
    icon: ListOrdered,
    detail: 'Aba Fila e próximo prompt ao terminar',
    off: 'Desligado: some a aba Fila e o contador do notch fechado; o notch não oferece mais o próximo prompt quando o Claude termina (os itens ficam guardados).',
  },
  {
    id: 'chat',
    label: 'Chat de IA',
    icon: MessagesSquare,
    detail: 'Aba Chat: conversa com o Claude, com o contexto do dia',
    off: 'Desligado: some a aba Chat e a resposta em andamento para; as conversas ficam guardadas.',
    capability: 'aiChat',
    missing: 'Claude Code (claude.exe) não encontrado',
  },
  {
    id: 'work',
    label: 'Trabalho',
    icon: Briefcase,
    detail: 'Tickets do trabalho: build, container e status',
    off: 'Desligado: some a aba Trabalho e o notch para de consultar o serviço do trabalho (nada roda em segundo plano).',
    capability: 'work',
    missing: 'sem configuração do trabalho neste computador',
    pack: 'work',
  },
  {
    id: 'printer',
    label: 'Impressora 3D',
    icon: Printer,
    detail: 'OctoPrint: estado, temperaturas e avisos',
    off: 'Desligado: o notch para de consultar o OctoPrint; somem a tela Impressora e os avisos.',
    capability: 'printer',
    missing: 'só no Windows por enquanto',
  },
]

export type ActiveModules = Record<ModuleId, boolean>

/** Tudo ligado (antes de o host mandar ajustes e capacidades) */
export const ALL_MODULES_ON: ActiveModules = {
  claude: true,
  claudeDesktop: true,
  media: true,
  agenda: true,
  apps: true,
  accessories: true,
  docker: true,
  agents: true,
  usage: true,
  queue: true,
  chat: true,
  work: true,
  printer: true,
}

/** O módulo existe nesta máquina? (a capacidade de que depende está disponível) */
export function moduleAvailable(info: ModuleInfo, capabilities: Capabilities): boolean {
  return !info.capability || can(capabilities, info.capability)
}

/** Por que o módulo está indisponível: o pacote dele desligado ou, senão, o que falta nesta máquina (undefined = sem texto próprio) */
export function missingReason(info: ModuleInfo, packs: PackSettings): string | undefined {
  if (info.pack && !packs[info.pack]) return `o pacote ${PACK_LABEL[info.pack]} está desligado (Ajustes › Geral)`
  return info.missing
}

/** Ligado nos Ajustes E disponível nesta máquina */
export function activeModules(modules: ModuleSettings, capabilities: Capabilities): ActiveModules {
  const active = { ...ALL_MODULES_ON }
  for (const info of MODULES) active[info.id] = modules[info.id] && moduleAvailable(info, capabilities)
  return active
}
