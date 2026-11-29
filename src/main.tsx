import React from 'react'
import ReactDOM from 'react-dom/client'
import { RouterProvider } from '@tanstack/react-router'
import { getRouter } from './router'
import { clearSiteCookiesOnce } from './lib/first-visit-cookie-cleanup'

// Run before React mounts so the first visit starts with a clean cookie jar.
try {
  clearSiteCookiesOnce(document, window.localStorage, window.location)
} catch {
  // Privacy-restricted browsers may block storage access; keep the site usable.
}

const router = getRouter()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
)
