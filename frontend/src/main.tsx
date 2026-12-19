import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { SessionQueryBoundary } from './components/SessionQueryBoundary'
import { BrandProvider } from './context/BrandProvider'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SessionQueryBoundary>
        <BrandProvider>
          <App />
        </BrandProvider>
      </SessionQueryBoundary>
    </BrowserRouter>
  </StrictMode>,
)
