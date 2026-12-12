import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PanelApp } from './panel-app'
import { registerShell } from './sw-update'
import './phone.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PanelApp />
  </StrictMode>,
)

// PWA instalável e aberta da cópia guardada: o service worker é o do note do painel (escopo da raiz); os dos outros notes são registrados
// com escopo ./n/<id>/ só ao ligar o aviso. Versão nova do app recarrega a página uma vez (sw-update.ts)
registerShell()
