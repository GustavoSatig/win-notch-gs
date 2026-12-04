import { useCallback, useEffect, useRef, useState } from 'react'
import { send } from '../lib/bridge'
import { pushNotice } from '../lib/notices'
import type { UsageAlertSettings, UsageLevel } from '../lib/settings'
import { alertTitle, formatReturn, levelColor, reachedLevel, type UsageAlert, type UsageSource } from '../lib/usage'

const SHOW_MS = 20_000 // tempo do aviso na tela
const SCREEN_LEVEL: UsageLevel = 90 // a partir daqui o aviso também aparece na tela, com som
const DONE_KEY = 'notch.usageAlerts' // níveis já avisados em cada janela (sobrevive ao notch reiniciar)
const SAME_WINDOW_MS = 30 * 60_000 // voltas com menos que isso de diferença são a mesma janela
const NO_RESET_KEEP_MS = 5 * 60 * 60_000 // janela sem horário de volta: lembra do aviso por 5 h

// "fonte:janela:nivel" -> quando a janela recomeça (ms); é isso que diz se o aviso é desta janela ou de uma anterior
type Done = Record<string, number>

function loadDone(): Done {
  try {
    const raw = JSON.parse(localStorage.getItem(DONE_KEY) ?? '{}') as Done
    const now = Date.now()
    return Object.fromEntries(Object.entries(raw).filter(([, until]) => typeof until === 'number' && until > now))
  } catch {
    return {}
  }
}
function saveDone(done: Done) {
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify(done))
  } catch {
    // sem espaço: fica só na memória
  }
}

// Avisos do uso da IA nos níveis dos Ajustes (padrão 50, 75, 90 e 95%). Cada nível avisa uma vez por janela e entra na central.
// Vários níveis alcançados de uma vez: só o maior. 90% ou mais também aparece na tela, com som (não no Modo Jogo: só na central)
export function useUsageAlerts(sources: UsageSource[], alerts: UsageAlertSettings, game: boolean): { alert: UsageAlert | null; dismiss: () => void } {
  const [alert, setAlert] = useState<UsageAlert | null>(null)
  const done = useRef<Done | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const gameRef = useRef(game)
  useEffect(() => {
    gameRef.current = game
  }, [game])

  const levelsKey = alerts.levels.join(',')
  useEffect(() => {
    if (!alerts.on) return
    done.current ??= loadDone()
    const known = done.current
    const now = Date.now()
    const levels = levelsKey ? (levelsKey.split(',').map(Number) as UsageLevel[]) : []
    let changed = false
    let toShow: UsageAlert | null = null

    for (const source of sources) {
      if (source.stale) continue // leitura velha: o % pode nem valer mais
      for (const w of source.windows) {
        const level = reachedLevel(w.percent, levels)
        if (level === null) continue
        // Níveis abaixo do alcançado contam como avisados (não avisa 50 depois de já ter avisado 75)
        const isDone = (lv: UsageLevel) => {
          const until = known[`${source.id}:${w.id}:${lv}`]
          return until !== undefined && until > now && (w.resetsAt === null || Math.abs(until - w.resetsAt) < SAME_WINDOW_MS)
        }
        const mark = (lv: UsageLevel) => {
          known[`${source.id}:${w.id}:${lv}`] = w.resetsAt ?? now + NO_RESET_KEEP_MS
        }
        const isNew = !isDone(level)
        for (const lv of levels) {
          if (lv < level && !isDone(lv)) {
            mark(lv)
            changed = true
          }
        }
        if (!isNew) continue
        mark(level)
        changed = true
        const back = formatReturn(w.resetsAt, now)
        const next: UsageAlert = { key: `${source.id}:${w.id}:${level}`, sourceName: source.name, windowLabel: w.label, percent: w.percent, level, resetsAt: w.resetsAt, at: now }
        pushNotice({
          id: `usage:${next.key}`,
          source: 'usage',
          priority: level >= SCREEN_LEVEL ? 'high' : 'normal',
          title: alertTitle(next),
          text: back ? `volta ${back}` : 'Uso da IA',
          actions: [],
          at: now,
          color: levelColor(w.percent),
        })
        if (level >= SCREEN_LEVEL && (!toShow || w.percent > toShow.percent)) toShow = next
      }
    }
    for (const [key, until] of Object.entries(known)) if (until <= now) { delete known[key]; changed = true }
    if (changed) saveDone(known)
    if (!toShow || gameRef.current) return
    send({ type: 'sound', kind: 'attention' })
    window.clearTimeout(timer.current)
    setAlert(toShow)
    timer.current = window.setTimeout(() => setAlert(null), SHOW_MS)
  }, [sources, alerts.on, levelsKey])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current)
    setAlert(null)
  }, [])

  return { alert: alerts.on && !game ? alert : null, dismiss }
}
