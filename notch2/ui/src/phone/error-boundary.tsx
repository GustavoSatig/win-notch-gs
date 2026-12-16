import { Component, type ErrorInfo, type ReactNode } from 'react'

// Rede de segurança do app do celular: se uma tela quebrar ao desenhar, mostra o motivo e o que fazer no lugar de deixar o app todo preto.
// Só mostra o texto do erro e os nomes dos componentes (nunca dados do PC, token ou código de pareamento).

interface Props {
  /** o nome da tela, para o aviso ("Controle", "Agora") */
  name: string
  /** muda quando a pessoa troca de aba: o aviso some e a tela nova tenta de novo (sem remontar o que não quebrou) */
  resetKey?: string
  children: ReactNode
}

interface State {
  error: Error | null
  stack: string
}

export class PhoneErrorBoundary extends Component<Props, State> {
  state: State = { error: null, stack: '' }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null, stack: '' })
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const names = (info.componentStack ?? '')
      .split('\n')
      .map((line) => line.trim().replace(/^at\s+/, '').split(' ')[0])
      .filter(Boolean)
      .slice(0, 4)
      .join(' › ')
    this.setState({ stack: names })
    console.error('tela do celular quebrou:', this.props.name, error)
  }

  render() {
    const { error, stack } = this.state
    if (!error) return this.props.children
    return (
      <section role="alert" className="flex flex-col gap-2 rounded-2xl bg-rose-400/10 p-4 ring-1 ring-rose-300/20">
        <p className="text-sm font-semibold text-rose-200">Esta tela quebrou ({this.props.name}).</p>
        <p className="text-xs break-words text-white/70">{error.message || String(error)}</p>
        {stack && <p className="text-[11px] break-words text-white/40">{stack}</p>}
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={() => this.setState({ error: null, stack: '' })} className="h-10 flex-1 rounded-full bg-white/10 text-sm font-semibold ring-1 ring-white/15 active:scale-[0.98]">
            Tentar de novo
          </button>
          <button type="button" onClick={() => window.location.reload()} className="h-10 flex-1 rounded-full bg-white/10 text-sm font-semibold ring-1 ring-white/15 active:scale-[0.98]">
            Recarregar o app
          </button>
        </div>
      </section>
    )
  }
}
