import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages sirve la app en https://javierhornero.github.io/poketasador/,
// así que todas las rutas de los recursos deben empezar por /poketasador/.
const BASE = '/poketasador/';

export default defineConfig({
  // Fecha de compilación, para enseñar la versión en Ajustes.
  define: { __BUILD_DATE__: JSON.stringify(new Date().toISOString()) },
  base: BASE,
  // El worker del modo en vivo carga el motor que toque con import().
  worker: { format: 'es' },
  plugins: [
    react(),
    VitePWA({
      // 'prompt': cuando hay versión nueva NO se recarga sola; se muestra un aviso
      // y el usuario decide. Así nunca se recarga en mitad de una negociación.
      registerType: 'prompt',
      // Lo que se precachea lo decide solo workbox.globPatterns (abajo), que ya
      // incluye todo public/. Sin esto los iconos del manifest se listarían dos veces.
      includeManifestIcons: false,
      manifest: {
        name: 'PokéTasador',
        short_name: 'PokéTasador',
        description: 'Identifica cartas Pokémon con una foto y tasa lotes con precios de Cardmarket.',
        lang: 'es',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#12151c',
        theme_color: '#12151c',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precachea la interfaz (JS, CSS, HTML, iconos) para que abra sin conexión.
        // El manifest.webmanifest no va aquí porque el plugin ya lo añade solo.
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        // Cualquier navegación dentro de la app devuelve index.html desde la caché.
        navigateFallback: `${BASE}index.html`,
        // Las imágenes de las cartas no cambian nunca: «cache first» = si está en
        // caché se usa sin ir a la red. Se limita para no llenar el iPhone.
        // Los datos y precios de la API NO se cachean: siempre van a la red.
        runtimeCaching: [
          {
            // Motor de reconocimiento (varios MB): se guarda la primera vez que se usa.
            // Las huellas y los modelos los guarda la propia app (src/vivo/descarga.ts).
            urlPattern: ({ url }) => url.origin === self.location.origin && url.pathname.endsWith('.wasm'),
            handler: 'CacheFirst',
            options: { cacheName: 'motor-reconocimiento', expiration: { maxEntries: 3 }, cacheableResponse: { statuses: [200] } },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://assets.tcgdex.net',
            handler: 'CacheFirst',
            options: {
              cacheName: 'tcgdex-images',
              expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 60, purgeOnQuotaError: true },
              // Solo respuestas 200 reales. Las imágenes se piden con CORS
              // (crossOrigin="anonymous"), así que nunca son respuestas «opacas» (status 0).
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
});
