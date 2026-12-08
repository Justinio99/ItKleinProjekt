import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    vue(),
    tailwindcss(),
    VitePWA({
      // The user decides when a new version is applied (never mid-game): see lib/pwa.js.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Minigolf Bern-Waldau',
        short_name: 'Minigolf Waldau',
        description: 'Scorekarte für die Minigolfanlage des Minigolf-Club Bern in der Waldau.',
        lang: 'de-CH',
        dir: 'ltr',
        id: '/',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#08140d',
        background_color: '#08140d',
        categories: ['sports', 'games'],
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell + all (lazy) route chunks. Non-latin font subsets are left out of the
        // precache (they are fetched, then cached, only if a page really needs them).
        globPatterns: ['**/*.{js,css,html,png,webmanifest}', '**/*-latin-*.woff2', '**/*-latin-ext-*.woff2'],
        globIgnores: ['**/icon-512.png', '**/icon-maskable-512.png'],
        navigateFallback: 'index.html',
        // Firebase auth helper pages (/__/auth/...), and anything that looks like an API/file.
        navigateFallbackDenylist: [/^\/__\//, /^\/api\//, /\.[a-z0-9]+$/i],
        cleanupOutdatedCaches: true,
        // Only static assets are cached at runtime. Firestore / Auth / Analytics are cross-origin
        // network calls that this service worker never touches (no route matches them). The one
        // cross-origin exception is Firebase Storage for hole photos (bucket
        // minigolf-club-bern-holes): read-only image downloads, cached so photos show offline.
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.hostname === 'firebasestorage.googleapis.com' &&
              url.pathname.startsWith('/v0/b/minigolf-club-bern-holes/o/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'hole-photos',
              // 0 = opaque response of an <img> request without CORS; the files are immutable
              // (timestamped names, cache-control 1 year).
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30, purgeOnQuotaError: true },
            },
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\.(?:woff2|png|svg|jpg|jpeg|webp)$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'static-assets',
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 90 },
            },
          },
        ],
      },
    }),
  ],
  server: { port: 3000 },
  // functions/test uses node:test against the emulators (see functions/package.json)
  test: { include: ['tests/**/*.test.js'] },
})
