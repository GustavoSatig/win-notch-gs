import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PhoneApp } from './phone-app'
import './phone.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PhoneApp />
  </StrictMode>,
)

// PWA instalável: service worker mínimo (sem cache)
if ('serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js').catch(() => {})
