import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'
import { artVersionsPlugin, pwaArtConfig } from './scripts/lib/pwa-art.mjs'

const artConfig = pwaArtConfig(JSON.parse(readFileSync(new URL('./public/art/art-manifest.json', import.meta.url), 'utf8')))

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [
    react(),
    // 配る art-manifest.json に 絵の ハッシュを 入れる（絵の URL に ?v=<hash>。さしかえた 絵が キャッシュに のこらない）
    artVersionsPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      // SW は自動登録スクリプトを index.html に注入する（virtual module を import しないのでテストに影響しない）
      injectRegister: 'auto',
      workbox: {
        // woff2: まるい フォント（オフラインでも 文字が かわらない）
        globPatterns: ['**/*.{js,css,html,json,svg,png,jpg,webp,woff2}'],
        // 絵は 最初の子・1年の 背景などだけ はじめに 入れ、ほかは つかう ときに 読んで ためる（scripts/lib/pwa-art.mjs）
        globIgnores: [...artConfig.globIgnores, '**/node_modules/**'],
        ignoreURLParametersMatching: artConfig.ignoreURLParametersMatching,
        runtimeCaching: artConfig.runtimeCaching,
      },
      manifest: {
        name: 'エレメンタリーモンスターズ',
        short_name: 'エレモン',
        lang: 'ja',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        // Android の Chrome で「もう インストール して あるか」を しらべる（getInstalledRelatedApps）
        related_applications: [{ platform: 'webapp', url: 'https://sanotyan1202.github.io/elemon/manifest.webmanifest' }],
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
