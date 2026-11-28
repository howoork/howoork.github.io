import { defineConfig } from 'vite'
import { TanStackRouterVite } from '@tanstack/router-plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// GitHub Pages project site: https://kostyanche.github.io/howork/
// Keep local development on the domain root. GitHub Actions sets GITHUB_ACTIONS=true.
export default defineConfig({
  base: process.env.GITHUB_ACTIONS === 'true' ? '/howork/' : '/',
  resolve: { tsconfigPaths: true },
  plugins: [TanStackRouterVite({ target: 'react', autoCodeSplitting: false }), viteReact(), tailwindcss()],
  build: { outDir: 'dist', emptyOutDir: true },
})
