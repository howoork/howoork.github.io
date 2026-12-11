import { defineConfig } from 'vite'
import { TanStackRouterVite } from '@tanstack/router-plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// In GitHub Actions, derive the Pages base from the repository name.
// User/organization sites (owner.github.io) live at '/', project sites at '/<repo>/'.
// Local development and preview stay at the domain root.
const repositoryName = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? ''
const githubPagesBase = repositoryName.endsWith('.github.io')
  ? '/'
  : repositoryName
    ? `/${repositoryName}/`
    : '/howork/'

export default defineConfig({
  base: process.env.GITHUB_ACTIONS === 'true' ? githubPagesBase : '/',
  resolve: { tsconfigPaths: true },
  plugins: [TanStackRouterVite({ target: 'react', autoCodeSplitting: false }), viteReact(), tailwindcss()],
  build: { outDir: 'dist', emptyOutDir: true },
})
