import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

// Genera todos los PNG (iconos de la PWA, apple-touch-icon, favicon.ico)
// a partir de un único SVG. Se ejecuta con `npm run icons`.
export default defineConfig({
  preset: {
    ...minimal2023Preset,
    // En iOS el icono no puede tener transparencia: se rellena con el color de fondo.
    apple: { sizes: [180], padding: 0, resizeOptions: { background: '#12151c' } },
    maskable: { sizes: [512], padding: 0.2, resizeOptions: { background: '#12151c' } },
  },
  images: ['public/favicon.svg'],
});
