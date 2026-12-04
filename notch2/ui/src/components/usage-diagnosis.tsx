import { diagnoseUsage, type ClaudeHealth } from '../lib/integration'

interface UsageDiagnosisProps {
  health: ClaudeHealth | null
  /** instala a status line do notch */
  onInstall: () => void
  /** abre Ajustes › Claude (Integração) */
  onOpenClaude: () => void
}

// Pasta do projeto de um arquivo .claude/settings.json ("C:\x\meu-app\.claude\settings.json" -> "meu-app")
function projectName(file: string) {
  const parts = file.split(/[\\/]/).filter(Boolean)
  const at = parts.lastIndexOf('.claude')
  return at > 0 ? parts[at - 1] : (parts.at(-1) ?? file)
}

const link = 'font-semibold text-white/80 underline decoration-white/30 underline-offset-2 transition hover:text-white'
const action = 'mt-1 h-6 rounded-full bg-emerald-400/20 px-3 text-[12px] font-semibold text-emerald-200 transition hover:bg-emerald-400/30 active:scale-95'

// Por que ainda não há leitura de uso, a partir da saúde da integração (só quando a lista de leituras está vazia)
export function UsageDiagnosis({ health, onInstall, onOpenClaude }: UsageDiagnosisProps) {
  const diagnosis = diagnoseUsage(health)
  const cls = 'text-[11.5px] leading-snug text-white/50'
  switch (diagnosis.kind) {
    case 'checking':
      return <p className={cls}>Verificando por que ainda não há leitura…</p>
    case 'notInstalled':
      return (
        <div className={cls}>
          <p>A status line do notch não está instalada: é por ela que o % do limite chega.</p>
          <button type="button" onClick={onInstall} className={action}>
            Instalar
          </button>
        </div>
      )
    case 'error':
      return <p className={cls}>{diagnosis.detail}</p>
    case 'panelOnly':
      return (
        <p className={cls}>
          Suas sessões estão no painel do VS Code, onde a status line não roda. O % do limite só chega de sessões no terminal.{' '}
          <button type="button" onClick={onOpenClaude} className={link}>
            Claude › Integração
          </button>
        </p>
      )
    case 'projectOverride':
      return (
        <p className={cls}>
          {diagnosis.files.length === 1 ? 'O projeto' : 'Os projetos'} {diagnosis.files.map(projectName).join(', ')} {diagnosis.files.length === 1 ? 'tem' : 'têm'} uma status line própria, que vale mais que a do notch
          nesse projeto.
        </p>
      )
    case 'terminalNoReading':
      return (
        <p className={cls}>
          Há sessão no terminal, mas sem leitura ainda: conta sem limites (API ou Console), ou nenhuma resposta do Claude nesta sessão.{' '}
          <button type="button" onClick={onOpenClaude} className={link}>
            Claude › Integração
          </button>
        </p>
      )
    default:
      return <p className={cls}>Sem leitura ainda. Abra o Claude Code no terminal e mande uma mensagem (conta Pro ou Max).</p>
  }
}
