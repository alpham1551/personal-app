/// <reference types="vitest/config" />
import preact from '@preact/preset-vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'

function buildId(): string {
  let sha = 'nogit'
  try { sha = execSync('git rev-parse --short HEAD').toString().trim() } catch { /* not a git checkout */ }
  const t = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12)
  return `${sha}-${t}`
}

export default defineConfig({
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/favicon.ico', 'icons/favicon-32.png', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Life App',
        short_name: 'Life App',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#0B0C0C',
        theme_color: '#0B0C0C',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/icons/icon-monochrome-512.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' },
        ],
        // Long-press on the app icon. No "Add" shortcuts (F1, 20.12): only these 2.
        shortcuts: [
          { name: 'Shopping list', url: '/#/lists/groceries' },
          { name: 'My card', url: '/#/people' },
        ].map((s) => ({ ...s, icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }] })),
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,woff2}'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  define: { __BUILD_ID__: JSON.stringify(buildId()) },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
  },
})
