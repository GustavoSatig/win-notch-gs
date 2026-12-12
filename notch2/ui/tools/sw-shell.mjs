// Cópia do app da PWA do celular, lado do build (vite.phone.config.ts): lista os arquivos da build, tira o hash do conteúdo e escreve os dois
// valores no sw.js de saída (SHELL_VERSION e SHELL_FILES, as duas linhas marcadas em phone-public/sw.js). Testado em tools/testes/celular-offline.test.mjs.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

/** O service worker não entra na cópia nem no hash: ele É a versão (o navegador compara os bytes dele) */
const SW_FILE = 'sw.js'
/** Chave do documento do app na cópia: abrir a raiz devolve o index.html */
export const SHELL_ROOT = './'

/** Caminhos (relativos à pasta, com `/`) de todo arquivo da build, em ordem fixa, sem o sw.js */
export function listBuildFiles(dir) {
  const out = []
  const walk = (folder) => {
    for (const name of readdirSync(folder).sort()) {
      const full = join(folder, name)
      if (statSync(full).isDirectory()) walk(full)
      else out.push(relative(dir, full).split(sep).join('/'))
    }
  }
  walk(dir)
  return out.filter((file) => file !== SW_FILE)
}

/** Lista que o service worker baixa na instalação: a raiz (index.html) e os demais arquivos com `./` na frente */
export function shellFiles(files) {
  return [SHELL_ROOT, ...files.filter((file) => file !== 'index.html').map((file) => `./${file}`)]
}

/** Versão da build: 12 primeiros caracteres do SHA-256 de nome e conteúdo de cada arquivo (mudou um byte = versão nova) */
export function shellVersion(dir, files) {
  const hash = createHash('sha256')
  for (const file of files) {
    hash.update(file).update('\0').update(readFileSync(join(dir, file))).update('\0')
  }
  return hash.digest('hex').slice(0, 12)
}

const VERSION_LINE = /^const SHELL_VERSION = .*$/m
const FILES_LINE = /^const SHELL_FILES = .*$/m

/** Troca as duas linhas do sw.js. Falta uma das duas (alguém mexeu no sw.js) = erro, para o build não sair com cópia sem versão */
export function injectShell(source, version, files) {
  if (!VERSION_LINE.test(source) || !FILES_LINE.test(source)) throw new Error('sw.js sem as linhas SHELL_VERSION e SHELL_FILES')
  if (!/^[a-f0-9]{12}$/.test(version)) throw new Error('versão da build fora do formato')
  return source.replace(VERSION_LINE, () => `const SHELL_VERSION = '${version}'`).replace(FILES_LINE, () => `const SHELL_FILES = ${JSON.stringify(shellFiles(files))}`)
}
