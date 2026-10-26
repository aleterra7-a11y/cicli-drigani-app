import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(`${pkg.version} · ${new Date().toISOString().slice(0, 10)}`),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        globIgnores: ['**/xlsx-*.js'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      manifest: {
        id: '/',
        name: 'Cicli Drigani – Gestionale',
        short_name: 'Drigani',
        description: 'Magazzino, spedizioni, montaggi e preventivi di Cicli Drigani.',
        lang: 'it',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#f8fafc',
        background_color: '#f8fafc',
        icons: [
          { src: '/manifest-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/manifest-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/manifest-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Nuova uscita', url: '/uscite/nuova', icons: [{ src: '/manifest-icon-192.png', sizes: '192x192' }] },
          { name: 'Nuova entrata', url: '/entrate/nuova', icons: [{ src: '/manifest-icon-192.png', sizes: '192x192' }] },
          { name: 'Preventivi', url: '/preventivi', icons: [{ src: '/manifest-icon-192.png', sizes: '192x192' }] },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-firebase': ['firebase/app', 'firebase/auth', 'firebase/firestore', 'firebase/storage', 'firebase/functions', 'firebase/messaging'],
        },
      },
    },
    chunkSizeWarningLimit: 900,
  },
});
