import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PanelApp } from './panel-app'
import './phone.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PanelApp />
  </StrictMode>,
)

// PWA instalável: service worker mínimo (sem cache). É o do note do painel (escopo da raiz); os dos outros notes são registrados com escopo ./n/<id>/ só ao ligar o aviso
if ('serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js').catch(() => {})
