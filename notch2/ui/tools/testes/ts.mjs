// Deixa o node --test importar os .ts puros de src/lib: import relativo sem extensão ('./dock') vira './dock.ts'.
// O Node (22.18+) já tira os tipos sozinho; só falta achar o arquivo. Uso: import './ts.mjs' e depois import() do .ts
import { registerHooks } from 'node:module'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && !/\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL?.endsWith('.ts')) {
      const url = new URL(specifier + '.ts', context.parentURL)
      if (fs.existsSync(fileURLToPath(url))) return next(url.href, context)
    }
    return next(specifier, context)
  },
})
