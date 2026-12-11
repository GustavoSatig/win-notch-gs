import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { existsSync, renameSync } from 'node:fs'
import { join } from 'node:path'

// PWA do celular (parte 1 do "Celular"): sai em dist/phone, servida pela ponte (notch2/phone/server.js). A página de entrada vira index.html
const OUT_DIR = 'dist/phone'
const renameEntry = (): Plugin => ({
  name: 'phone-entry-index',
  closeBundle() {
    const page = join(OUT_DIR, 'phone.html')
    if (existsSync(page)) renameSync(page, join(OUT_DIR, 'index.html'))
  },
})

export default defineConfig({
  base: './',
  publicDir: 'phone-public',
  plugins: [react(), tailwindcss(), renameEntry()],
  build: {
    target: 'chrome110',
    outDir: OUT_DIR,
    emptyOutDir: true,
    rollupOptions: { input: 'phone.html' },
  },
})
