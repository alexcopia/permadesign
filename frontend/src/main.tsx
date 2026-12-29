import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'

import { recueillirLien } from './api/lienLecture'
import App from './App.tsx'
import './index.css'
// Thème et cadre communs de la suite Permacopia (après index.css : ils le surchargent).
import './cadre/theme.css'
import './cadre/cadre.css'
import './cadre/construction.css'
import './cadre/accueil.css'
import './cadre/terrain.css'
import './cadre/territoire.css'

recueillirLien(window.location, sessionStorage, (url) => window.history.replaceState(null, '', url))

const queryClient = new QueryClient()

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
)
