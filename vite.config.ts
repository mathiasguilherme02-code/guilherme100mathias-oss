import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, '.', '');
  const appBuildId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(3).toString('hex')}`;

  const gmBuildStampPlugin = () => ({
    name: 'gm-build-stamp-sw',
    apply: 'build' as const,
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      if (!fs.existsSync(distDir)) return;

      const builtAt = new Date().toISOString();
      fs.writeFileSync(
        path.join(distDir, 'version.json'),
        JSON.stringify({ buildId: appBuildId, builtAt }, null, 2),
        'utf8',
      );

      // Clean, build-stamped Service Worker: keeps Web Push (/push-sw.js),
      // forces immediate activation, wipes any legacy Workbox/page caches,
      // and never intercepts fetch requests so index.html and assets are always fresh.
      const cleanSw = `/* GM-Emprestimo Build: ${appBuildId} (${builtAt}) */
importScripts('/push-sw.js');

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(
          keys.map(function (key) {
            return caches.delete(key);
          })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});
`;
      fs.writeFileSync(path.join(distDir, 'sw.js'), cleanSw, 'utf8');

      try {
        for (const entry of fs.readdirSync(distDir)) {
          if (/^(workbox-.*\.js|registerSW\.js)(\.map)?$/.test(entry)) {
            fs.unlinkSync(path.join(distDir, entry));
          }
        }
      } catch {
        // ignore cleanup errors
      }
    },
  });

  return {
    plugins: [
      react(),
      tailwindcss(),
      gmBuildStampPlugin(),
    ],
    build: {
      chunkSizeWarningLimit: 1500,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('recharts') || id.includes('d3-')) return 'vendor-charts';
            if (id.includes('xlsx')) return 'vendor-xlsx';
            if (id.includes('jspdf')) return 'vendor-pdf';
            if (id.includes('html2canvas')) return 'vendor-canvas';
            if (id.includes('jszip')) return 'vendor-zip';
            if (id.includes('@firebase/firestore') || id.includes('firebase/firestore') || id.includes('@firebase/storage') || id.includes('firebase/storage')) return 'vendor-firebase-db';
            if (id.includes('@firebase/') || id.includes('/firebase/')) return 'vendor-firebase-auth';
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('react-dom') || id.includes('/react/')) return 'vendor-react';
          },
        },
      },
    },
    define: {
      __APP_BUILD_ID__: JSON.stringify(appBuildId),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      fs: {
        deny: ['**/.env*', '**/serviceAccountKey.json', '**/data.json'],
      },
    },
  };
});
