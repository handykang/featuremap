import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { parseLanguage } from './entry'
import { HomePage } from './HomePage'
import './home.css'

const root = document.getElementById('root')
if (root) {
  const page = (
    <StrictMode>
      <HomePage language={parseLanguage(document.documentElement.lang) ?? 'en'} />
    </StrictMode>
  )
  if (root.firstElementChild) hydrateRoot(root, page)
  else createRoot(root).render(page)
}
