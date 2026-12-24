import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Notch } from './components/notch'
import { isHosted } from './lib/bridge'
import './index.css'
import './styles/dock.css'
import './styles/polish.css'
import './styles/neko-gestures.css'
import './styles/thin.css'
import './styles/glass.css'

// Fora do host (navegador), mostra um fundo de prévia atrás do notch
if (!isHosted) document.body.classList.add('preview')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Notch />
  </StrictMode>,
)
