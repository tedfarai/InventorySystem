import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'node:fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';

function loadLocalFirebaseEnvFallback(mode: string): Record<string, string> {
  const loaded = loadEnv(mode, process.cwd(), 'VITE_');
  const effectiveApiKey = (process.env.VITE_FIREBASE_API_KEY || loaded.VITE_FIREBASE_API_KEY || '').trim();
  if (effectiveApiKey) {
    return {};
  }
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    return {};
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as Record<string, string>;
    const map: Record<string, string> = {};
    const assignIfMissing = (envKey: string, fallbackValue?: string) => {
      const current = (process.env[envKey] || loaded[envKey] || '').trim();
      if (!current && fallbackValue) {
        map[`import.meta.env.${envKey}`] = JSON.stringify(fallbackValue);
      }
    };
    assignIfMissing('VITE_FIREBASE_API_KEY', parsed.apiKey);
    assignIfMissing('VITE_FIREBASE_AUTH_DOMAIN', parsed.authDomain);
    assignIfMissing('VITE_FIREBASE_PROJECT_ID', parsed.projectId);
    assignIfMissing('VITE_FIREBASE_STORAGE_BUCKET', parsed.storageBucket);
    assignIfMissing('VITE_FIREBASE_MESSAGING_SENDER_ID', parsed.messagingSenderId);
    assignIfMissing('VITE_FIREBASE_APP_ID', parsed.appId);
    assignIfMissing('VITE_FIREBASE_MEASUREMENT_ID', parsed.measurementId);
    assignIfMissing('VITE_FIREBASE_DATABASE_ID', parsed.firestoreDatabaseId);
    return map;
  } catch {
    return {};
  }
}

export default defineConfig(({ mode }) => ({
  define: loadLocalFirebaseEnvFallback(mode),
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'lucide-react',
      'motion/react',
      'recharts',
      'd3',
      'exceljs',
      'jspdf',
      'pdfjs-dist',
      'jszip',
      'idb',
      'firebase/app',
      'firebase/auth',
      'firebase/firestore',
      'firebase/analytics',
      'workbox-window',
    ],
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: [
        'pwa-192x192.png',
        'pwa-512x512.png',
        'maskable-icon.png',
        'browserconfig.xml',
        'sw-custom.js',
        'PEX Logo.png',
        'assets/PEX Logo.png',
      ],
      manifest: {
        name: 'Paramount Exports — Stationery & Cleaning Inventory',
        short_name: 'Paramount',
        description: 'Automated stationery and cleaning stock management system with offline-first Cloud Firestore persistence and PWA installation.',
        theme_color: '#0f172a',
        background_color: '#f8fafc',
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone', 'minimal-ui', 'browser'],
        orientation: 'any',
        start_url: '/',
        scope: '/',
        id: '/',
        dir: 'ltr',
        lang: 'en-US',
        categories: ['business', 'productivity', 'utilities'],
        prefer_related_applications: false,
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-icon.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
        shortcuts: [
          {
            name: 'Master Stock Ledger',
            short_name: 'Stock',
            url: '/?tab=simulator',
            description: 'View current inventory ledger, physical counts, and unit balances',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }],
          },
          {
            name: 'Receive Goods (GRN)',
            short_name: 'Receive',
            url: '/?tab=simulator&action=delivery',
            description: 'Log supplier deliveries and generate Goods Received Notes',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }],
          },
          {
            name: 'Issue Requests (SIV)',
            short_name: 'Issue',
            url: '/?tab=simulator&action=issue',
            description: 'Process departmental stock requests and issue vouchers',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }],
          },
          {
            name: 'Stock Reconciliation',
            short_name: 'Adjustment',
            url: '/?tab=simulator&action=adjustment',
            description: 'Submit and verify physical count adjustments',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }],
          },
          {
            name: 'Executive Dashboard',
            short_name: 'Dashboard',
            url: '/?tab=dashboard',
            description: 'View inventory valuation, turnover, and demand forecasting',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }],
          },
          {
            name: 'Audit Log Analytics',
            short_name: 'Audit',
            url: '/?tab=audit',
            description: 'View full movement trail, voucher records, and tamper-proof logs',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }],
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,txt,woff2}'],
        maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
        importScripts: ['sw-custom.js'],
        navigateFallback: '/index.html',
        skipWaiting: false,
        clientsClaim: false,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-charts': ['recharts', 'd3'],
          'vendor-icons': ['lucide-react'],
          'vendor-pdf': ['jspdf', 'pdfjs-dist'],
          'vendor-motion': ['motion'],
          'vendor-firebase': ['firebase/app', 'firebase/auth', 'firebase/firestore', 'firebase/analytics'],
          'vendor-db': ['idb'],
        },
      },
    },
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, '.') },
    dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true as const,
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
}));
