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
    defaultErrorComponent: ({ error, reset }) => {
      if (
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('debug') === '1'
      ) {
        return (
          <main className="grid min-h-svh place-items-center px-6 py-16">
            <div className="w-full max-w-3xl space-y-4">
              <h1 className="text-2xl font-bold">Диагностика ошибки страницы</h1>
              <pre className="max-h-[70svh] overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-muted p-4 text-left text-xs">
                {error instanceof Error
                  ? `${error.name}: ${error.message}\n\n${error.stack ?? ''}`
                  : String(error)}
              </pre>
              <button
                type="button"
                className="rounded-lg border px-4 py-2"
                onClick={() => {
                  void router.invalidate()
                  reset()
                }}
              >
                Повторить
              </button>
            </div>
          </main>
        )
      }
      return <RouteErrorPage error={error} reset={reset} />
    },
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
