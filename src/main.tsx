import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RolliApp } from './RolliApp'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RolliApp />
  </StrictMode>,
)
