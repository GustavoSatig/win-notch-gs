// Ajustes › Sobre: o que a linha de atualizar mostra e faz (puro, sem React; teste em tools/testes/sobre-atualizar.test.mjs).
//   pacote (instalado por instalar.ps1 / instalar-linux.sh): "Procurar versão nova" → "Atualizar para X" (checkUpdate / installUpdate)
//   clone (repositório de desenvolvimento): um botão "Atualizar" só; puxa do GitHub se der, senão só recompila (pullUpdate / update)
import type { AboutInfo, MaintenanceAction } from './about'

export type UpdateTone = 'neutral' | 'busy' | 'ok' | 'new' | 'warn' | 'error'

export interface UpdateRow {
  /** o que o clique manda ao host; null = linha só informa */
  action: MaintenanceAction | null
  label: string
  detail: string
  tone: UpdateTone
  /** mostra o spinner no lugar do ícone */
  busy: boolean
  disabled: boolean
}

export function isPackage(about: AboutInfo | null): boolean {
  return about?.install?.kind === 'package'
}

/** "2026-12-20T17:02:11.000Z" → "14:02" (hora local; timeZone só para os testes) */
export function formatClock(iso: string | null | undefined, timeZone?: string): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false, ...(timeZone ? { timeZone } : {}) })
}

/** Linha do pacote, conforme o estado da conferência */
export function packageUpdateRow(about: AboutInfo | null, timeZone?: string): UpdateRow {
  const row = packageRow(about, timeZone)
  return about?.updating ? { ...row, action: null, disabled: true } : row // o aviso "Atualizando…" da página já fala por ela
}

function packageRow(about: AboutInfo | null, timeZone?: string): UpdateRow {
  const update = about?.update
  switch (update?.state) {
    case 'checking':
      return { action: null, label: 'Procurando…', detail: 'falando com o GitHub', tone: 'busy', busy: true, disabled: true }
    case 'available':
      return {
        action: 'installUpdate',
        label: `Atualizar para ${update.latest ?? 'a versão nova'}`,
        detail: 'baixa do GitHub, confere e reabre',
        tone: 'new',
        busy: false,
        disabled: false,
      }
    case 'current': {
      const at = formatClock(update.checkedAt, timeZone)
      return { action: 'checkUpdate', label: at ? `Atualizado · conferido às ${at}` : 'Atualizado', detail: 'conferir de novo', tone: 'ok', busy: false, disabled: false }
    }
    case 'error':
      return {
        action: 'checkUpdate',
        label: 'Não consegui falar com o GitHub',
        detail: update.error ? `tentar de novo · ${update.error}` : 'tentar de novo',
        tone: 'error',
        busy: false,
        disabled: false,
      }
    default:
      return { action: 'checkUpdate', label: 'Procurar versão nova', detail: 'confere no GitHub se saiu uma versão', tone: 'neutral', busy: false, disabled: false }
  }
}

/** Linha do clone (botão único "Atualizar"): repositório limpo e com upstream puxa; com mudanças locais só recompila; sem git, explica o pacote */
export function cloneUpdateRow(about: AboutInfo | null): UpdateRow {
  const row = cloneRow(about)
  return about?.updating ? { ...row, action: null, disabled: true } : row
}

function cloneRow(about: AboutInfo | null): UpdateRow {
  const base = { label: 'Atualizar', busy: false }
  const git = about?.git
  if (!git || !git.repo) {
    return { ...base, action: null, detail: 'Sem git nesta pasta: para atualizar, rode o comando de instalação do pacote', tone: 'neutral', disabled: true }
  }
  if (git.clean === null || git.upstream === null) return { ...base, action: null, detail: 'Conferindo o repositório…', tone: 'neutral', disabled: true }
  if (!git.clean) return { ...base, action: 'update', detail: 'Só recompila: há mudanças locais', tone: 'warn', disabled: false }
  if (!git.upstream) return { ...base, action: 'update', detail: 'Só recompila: a branch não tem upstream', tone: 'warn', disabled: false }
  return { ...base, action: 'pullUpdate', detail: 'Puxa do GitHub (git pull) e recompila', tone: 'neutral', disabled: false }
}

/** A linha de atualizar que a página mostra (pacote ou clone) */
export function updateRow(about: AboutInfo | null, timeZone?: string): UpdateRow {
  return isPackage(about) ? packageUpdateRow(about, timeZone) : cloneUpdateRow(about)
}

/** "abc1234 · v0.7.0" (a tag da release) no pacote; "abc1234 · main" no clone; "sem git" sem commit. Curto de propósito: a coluna da esquerda é estreita */
export function commitLabel(about: AboutInfo | null): string {
  if (!about?.commit) return isPackage(about) ? 'sem registro' : 'sem git'
  const short = about.commit.slice(0, 7)
  if (isPackage(about)) return about.install?.tag ? `${short} · ${about.install.tag}` : short
  return about.branch ? `${short} · ${about.branch}` : short
}

/** A pasta que a linha "Pasta" mostra: a da instalação no pacote, a do repositório no clone */
export function folderLabel(about: AboutInfo | null): string {
  if (isPackage(about) && about?.install?.dir) return about.install.dir
  return about?.root ?? '—'
}

/** O que a página mostra na hora, antes do host responder (o host manda o `about` de novo ao mudar) */
export function optimisticAbout(about: AboutInfo, action: MaintenanceAction): AboutInfo {
  switch (action) {
    case 'update':
    case 'pullUpdate':
    case 'installUpdate':
      return { ...about, updating: true, updateError: null }
    case 'checkUpdate':
      return about.update ? { ...about, update: { ...about.update, state: 'checking', error: null } } : { ...about, update: { state: 'checking', latest: null, checkedAt: null, error: null } }
    default:
      return about
  }
}
