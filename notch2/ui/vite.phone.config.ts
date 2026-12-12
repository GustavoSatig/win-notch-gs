import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { injectShell, listBuildFiles, shellVersion } from './tools/sw-shell.mjs'

// PWA do celular (parte 1 do "Celular"): sai em dist/phone, servida pela ponte (notch2/phone/server.js). A página de entrada vira index.html
const OUT_DIR = 'dist/phone'
// Fecha o build: (1) a página de entrada vira index.html; (2) o sw.js recebe a versão (hash do conteúdo) e a lista de arquivos da cópia do app,
// o que deixa a PWA abrir sem o note de origem. Os dois passos num plugin só e em ordem: o closeBundle dos plugins roda em paralelo
const finishBuild = (): Plugin => ({
  name: 'phone-finish-build',
  closeBundle() {
    const page = join(OUT_DIR, 'phone.html')
    if (existsSync(page)) renameSync(page, join(OUT_DIR, 'index.html'))
    const sw = join(OUT_DIR, 'sw.js')
    if (!existsSync(sw)) throw new Error('dist/phone/sw.js não existe: a cópia do app não tem versão')
    const files = listBuildFiles(OUT_DIR)
    writeFileSync(sw, injectShell(readFileSync(sw, 'utf8'), shellVersion(OUT_DIR, files), files))
  },
})

export default defineConfig({
  base: './',
  publicDir: 'phone-public',
  plugins: [react(), tailwindcss(), finishBuild()],
  build: {
    target: 'chrome110',
    outDir: OUT_DIR,
    emptyOutDir: true,
    rollupOptions: { input: 'phone.html' },
  },
})
