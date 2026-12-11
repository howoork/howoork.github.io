import { createBrowserHistory, createMemoryHistory, createRouter } from '@tanstack/react-router'
import { RouteErrorPage } from '@/components/error-pages'

// Import the generated route tree
import { routeTree } from './routeTree.gen'

// Create a new router instance
export const getRouter = () => {
  // Vite's BASE_URL is '/' locally and '/howork/' on GitHub Pages.
  // TanStack Router expects the basepath without a trailing slash.
  const basepath = import.meta.env.BASE_URL.replace(/\/$/, '') || '/'
  const history =
    typeof window === 'undefined'
      ? createMemoryHistory({ initialEntries: [basepath] })
      : createBrowserHistory()
  const router = createRouter({
    routeTree,
    basepath,
    history,
    defaultErrorComponent: RouteErrorPage,
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
  })

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
