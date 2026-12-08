import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './app/App'
import { iniciarTema } from './shared/lib/tema'

// Rede de segurança do tema: no `index.html` ele já foi pintado antes do
// primeiro pixel, mas quem monta o app fora daquele HTML (teste, embed) não
// passa por lá.
iniciarTema()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
