import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const isDesktopBuild = process.env.VITE_DESKTOP === 'true';
  const fbCfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  let localFbConfig: Record<string, string> = {};
  if (fs.existsSync(fbCfgPath)) {
    try {
      localFbConfig = JSON.parse(fs.readFileSync(fbCfgPath, 'utf-8')) as Record<string, string>;
    } catch {
      localFbConfig = {};
    }
  }
  const resolvedFirebaseConfig = {
    apiKey: process.env.VITE_FIREBASE_API_KEY || localFbConfig.apiKey || '',
    authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || localFbConfig.authDomain || '',
    projectId: process.env.VITE_FIREBASE_PROJECT_ID || localFbConfig.projectId || '',
    storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET || localFbConfig.storageBucket || '',
    messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || localFbConfig.messagingSenderId || '',
    appId: process.env.VITE_FIREBASE_APP_ID || localFbConfig.appId || '',
    measurementId: process.env.VITE_FIREBASE_MEASUREMENT_ID || localFbConfig.measurementId || '',
    firestoreDatabaseId: process.env.VITE_FIREBASE_DATABASE_ID || localFbConfig.firestoreDatabaseId || '(default)',
    oAuthClientId: process.env.VITE_FIREBASE_OAUTH_CLIENT_ID || localFbConfig.oAuthClientId || '',
    recaptchaSiteKey: process.env.VITE_FIREBASE_RECAPTCHA_SITE_KEY || localFbConfig.recaptchaSiteKey || '',
  };

  return {
    define: {
      __OTEN_FIREBASE_CONFIG__: JSON.stringify(resolvedFirebaseConfig),
    },
    plugins: [
      react(),
      tailwindcss(),
      ...(!isDesktopBuild
        ? [
            VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'assets/oten-logo-transparent.png', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
        manifest: {
          id: '/',
          name: 'OTen — AI Workspace',
          short_name: 'OTen',
          description: 'Installable multilingual AI workspace, OTEX Code engineering studio, and visual platform.',
          theme_color: '#000000',
          background_color: '#000000',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          navigateFallbackDenylist: [/^\/api\//, /^\/vendor\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
            }),
          ]
        : []),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'motion/react',
        'lucide-react',
      ],
    },
    server: {
      // HMR is disabled via DISABLE_HMR env var when running headless.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
