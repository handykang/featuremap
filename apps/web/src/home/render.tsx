import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import type { Language } from './entry'
import { HomePage } from './HomePage'

export function renderHome(language: Language): string {
  return renderToString(
    <StrictMode>
      <HomePage language={language} />
    </StrictMode>,
  )
}
