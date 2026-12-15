import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // SW は自動登録スクリプトを index.html に注入する（virtual module を import しないのでテストに影響しない）
      injectRegister: 'auto',
      workbox: {
        // woff2: まるい フォント（オフラインでも 文字が かわらない）
        globPatterns: ['**/*.{js,css,html,json,svg,png,jpg,webp,woff2}'],
      },
      manifest: {
        name: 'エレモン',
        short_name: 'エレモン',
        lang: 'ja',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        background_color: '#0d1022',
        theme_color: '#0d1022',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { environment: 'jsdom', setupFiles: ['tests/setup.ts'] },
})
