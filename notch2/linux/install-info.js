// @ts-check
'use strict'
// Como o notch foi instalado e a atualização pelo Ajustes › Sobre (só no Linux; o lado do Windows é o maintenance.ps1).
//   pacote = instalado por notch2/linux/instalar-linux.sh (pasta com pacote.json na raiz, a ligação "atual")
//   clone  = repositório de desenvolvimento (sem pacote.json): conferir e instalar versão nova não valem
// readInstall lê o pacote.json; parseCheck lê a última linha do `instalar-linux.sh --so-verificar`; createUpdater faz as duas ações
// do Sobre (checkUpdate e installUpdate). Contrato: notch2/CONTRATOS.md §10.7.

const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')

const CHECK_TIMEOUT_MS = 20 * 1000 // o --so-verificar fala com o GitHub: passou disso, é erro
const CHECK_MAX_AGE_MS = 6 * 3600 * 1000 // ao abrir o Sobre, só confere se a última conferência é mais velha que isso
const OUTPUT_MAX = 64 * 1024

/**
 * @typedef {{ kind: 'clone' | 'package', dir: string | null, tag: string | null, commit: string | null, version: string | null }} InstallInfo
 * @typedef {{ state: 'idle' | 'checking' | 'available' | 'current' | 'error', latest: string | null, checkedAt: string | null, error: string | null }} UpdateState
 */

/** Pasta da instalação: o pai de `atual` (a ligação) ou o avô de `versoes/<v>`; qualquer outra coisa, a própria pasta @param {string} appDir */
function installDir(appDir) {
  const dir = path.resolve(appDir)
  if (path.basename(dir) === 'atual') return path.dirname(dir)
  if (path.basename(path.dirname(dir)) === 'versoes') return path.dirname(path.dirname(dir))
  return dir
}

/**
 * Pacote ou clone. Nunca lança.
 * @param {string} appDir raiz estável (NOTCH_APP_DIR, ou a pasta do repositório)
 * @param {{ readFileSync: (file: string, enc: 'utf8') => string }} [fsImpl] só os testes trocam
 * @returns {InstallInfo}
 */
function readInstall(appDir, fsImpl = fs) {
  let text
  try { text = fsImpl.readFileSync(path.join(appDir, 'pacote.json'), 'utf8') } catch { return { kind: 'clone', dir: null, tag: null, commit: null, version: null } }
  /** @type {any} */
  let json = null
  try { json = JSON.parse(text) } catch {}
  const str = (/** @type {unknown} */ v) => (typeof v === 'string' && v ? v : null)
  return {
    kind: 'package',
    dir: installDir(appDir),
    tag: json ? str(json.tag) : null,
    commit: json ? str(json.commit) : null,
    version: json ? str(json.versao) : null,
  }
}

/**
 * A última linha não vazia do stdout do `--so-verificar`: {"atual":"0.7.0","nova":"0.7.1","tag":"v0.7.1","temNova":true,"erro":null}
 * @param {string} text
 * @returns {{ current: string | null, latest: string | null, tag: string | null, hasNew: boolean, error: string | null } | null} null = não é a linha esperada
 */
function parseCheck(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const last = lines[lines.length - 1]
  if (!last) return null
  /** @type {any} */
  let json
  try { json = JSON.parse(last) } catch { return null }
  if (!json || typeof json !== 'object' || typeof json.temNova !== 'boolean') return null
  const str = (/** @type {unknown} */ v) => (typeof v === 'string' && v ? v : null)
  return { current: str(json.atual), latest: str(json.nova), tag: str(json.tag), hasNew: json.temNova, error: str(json.erro) }
}

/** Linha do diagnóstico: "Instalação: pacote v0.7.0 em /…/gustavo-notch" ou "Instalação: clone em /…/repo" @param {InstallInfo} install @param {string} appDir */
function installLine(install, appDir) {
  if (install.kind === 'package') return `Instalação: pacote ${install.tag || (install.version ? `v${install.version}` : '(versão desconhecida)')} em ${install.dir || appDir}`
  return `Instalação: clone em ${appDir}`
}

/** Última linha com texto de um arquivo de log (vazio se não leu) @param {string} file */
function lastLine(file) {
  try {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    return (lines[lines.length - 1] || '').slice(0, 300)
  } catch { return '' }
}

/**
 * As duas ações do Sobre (checkUpdate e installUpdate) e os campos que o `about` ganha (install, update, commit, updating, updateError).
 * No clone as ações são ignoradas. O instalador roda em segundo plano e fecha este notch ao reabrir o novo.
 * @param {{
 *   install: InstallInfo, appDir: string, dataDir: string, log: (m: string) => void, onChange: () => void,
 *   spawnImpl?: typeof spawn, now?: () => number, env?: NodeJS.ProcessEnv, timeoutMs?: number, maxAgeMs?: number
 * }} opts
 */
function createUpdater(opts) {
  const { install, appDir, dataDir, log, onChange } = opts
  const spawnImpl = opts.spawnImpl || spawn
  const now = opts.now || Date.now
  const env = opts.env || process.env
  const timeoutMs = opts.timeoutMs ?? CHECK_TIMEOUT_MS
  const maxAgeMs = opts.maxAgeMs ?? CHECK_MAX_AGE_MS
  const script = path.join(appDir, 'notch2', 'linux', 'instalar-linux.sh')
  const logFile = path.join(dataDir, 'atualizar.log')
  const isPackage = install.kind === 'package'

  /** @type {UpdateState} */
  let update = { state: 'idle', latest: null, checkedAt: null, error: null }
  let updating = false
  /** @type {string | null} */
  let updateError = null
  let running = false // um --so-verificar em andamento

  /** Ambiente do instalador: a mesma pasta de instalação (a pessoa pode ter usado outra) e nada herdado que atrapalhe */
  function childEnv() {
    /** @type {NodeJS.ProcessEnv} */
    const e = { ...env }
    delete e.ELECTRON_RUN_AS_NODE
    delete e.NOTCH_SEM_ABRIR
    if (install.dir) e.NOTCH_INSTALL_DIR = install.dir
    return e
  }

  /** @param {Partial<UpdateState>} patch */
  function set(patch) { update = { ...update, ...patch }; onChange() }

  /** Confere se há versão nova (sh instalar-linux.sh --so-verificar, até 20 s) */
  function check() {
    if (!isPackage || running || updating) return
    running = true
    set({ state: 'checking', error: null })
    let out = ''
    let done = false
    /** @param {Partial<UpdateState>} patch */
    const finish = (patch) => {
      if (done) return
      done = true
      running = false
      clearTimeout(timer)
      set({ ...patch, checkedAt: new Date(now()).toISOString() })
    }
    let child
    try {
      child = spawnImpl('sh', [script, '--so-verificar'], { env: childEnv(), stdio: ['ignore', 'pipe', 'ignore'] })
    } catch (e) {
      log(`atualização: não consegui rodar o verificador (${e instanceof Error ? e.message : e})`)
      running = false
      set({ state: 'error', error: 'Não consegui rodar o verificador', checkedAt: new Date(now()).toISOString() })
      return
    }
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL') } catch {}
      log('atualização: o verificador passou de 20 s')
      finish({ state: 'error', error: 'Demorou demais para falar com o GitHub' })
    }, timeoutMs)
    timer.unref()
    if (child.stdout) child.stdout.on('data', (/** @type {Buffer | string} */ d) => { if (out.length < OUTPUT_MAX) out += String(d) })
    child.on('error', (/** @type {Error} */ e) => {
      log(`atualização: ${e.message}`)
      finish({ state: 'error', error: 'Não consegui rodar o verificador' })
    })
    child.on('close', () => {
      const r = parseCheck(out)
      if (!r) { log('atualização: resposta inesperada do verificador'); finish({ state: 'error', error: 'Resposta inesperada do verificador' }); return }
      if (r.error) { log(`atualização: ${r.error}`); finish({ state: 'error', error: r.error }); return }
      log(`atualização: instalada ${r.current || '?'}, última ${r.latest || '?'}${r.hasNew ? ' (nova)' : ''}`)
      finish({ state: r.hasNew ? 'available' : 'current', latest: r.latest, error: null })
    })
  }

  /** Ao abrir o Sobre: confere sozinho só se nunca conferiu ou se faz mais de 6 h */
  function autoCheck() {
    if (!isPackage || running || updating) return
    const at = update.checkedAt ? Date.parse(update.checkedAt) : NaN
    if (Number.isFinite(at) && now() - at < maxAgeMs) return
    check()
  }

  /** Instala a versão nova em segundo plano (saída em atualizar.log); o instalador reabre o notch e este processo fecha */
  function installUpdate() {
    if (!isPackage || updating || update.state !== 'available') return
    let fd
    try {
      fs.mkdirSync(dataDir, { recursive: true })
      fd = fs.openSync(logFile, 'w')
    } catch (e) {
      log(`atualização: sem log (${e instanceof Error ? e.message : e})`)
      return
    }
    let child
    try {
      child = spawnImpl('sh', [script], { env: childEnv(), detached: true, stdio: ['ignore', fd, fd] })
    } catch (e) {
      try { fs.closeSync(fd) } catch {}
      log(`atualização: não consegui rodar o instalador (${e instanceof Error ? e.message : e})`)
      updateError = 'Não consegui rodar o instalador'
      onChange()
      return
    }
    try { fs.closeSync(fd) } catch {}
    updating = true
    updateError = null
    log(`atualização: instalando ${update.latest || ''} (saída em ${logFile})`)
    onChange()
    /** @param {number | null} code */
    const ended = (code) => {
      if (!updating) return
      updating = false
      if (code !== 0) updateError = lastLine(logFile) || `O instalador saiu com código ${code}`
      log(`atualização: o instalador terminou (código ${code})`)
      onChange()
      if (code === 0) check() // continua vivo: a instalação não reabriu o notch (ou nada havia a fazer); confere de novo
    }
    child.on('exit', ended)
    child.on('error', (/** @type {Error} */ e) => { log(`atualização: ${e.message}`); ended(-1) })
    child.unref()
  }

  return {
    check, autoCheck, installUpdate,
    /** Campos que o `about` ganha (contrato 10.7) */
    fields() {
      return {
        commit: install.commit,
        updating,
        updateError,
        install: { kind: install.kind, dir: install.dir, tag: install.tag },
        update: { ...update },
      }
    },
  }
}

module.exports = { readInstall, parseCheck, installLine, installDir, createUpdater, CHECK_TIMEOUT_MS, CHECK_MAX_AGE_MS }
