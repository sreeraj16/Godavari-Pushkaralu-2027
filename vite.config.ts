import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'SANGAMA - Pushkaralu 2027 Family Safety',
        short_name: 'SANGAMA',
        description: 'Family Safety & Help System for Godavari Pushkaralu 2027',
        theme_color: '#0f766e',
        background_color: '#fffbf5',
        display: 'standalone',
        icons: [
          {
            src: 'favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/[abc]\.tile\.openstreetmap\.org\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'osm-tiles',
              expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 7 }
            }
          },
          {
            urlPattern: /\/api\/(bootstrap|assistant\/offline-pack|assistant\/facilities)/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'sangam-offline-data',
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 }
            }
          }
        ]
      }
    })
  ],
  define: {
    __DEMO_MODE__: JSON.stringify(
      process.env.DEMO_MODE === 'true' || process.env.VITE_DEMO_MODE === 'true'
    ),
    __ASSISTANT_ENABLED__: JSON.stringify(
      process.env.ASSISTANT_ENABLED === 'true' || process.env.VITE_ASSISTANT_ENABLED === 'true'
    ),
    __INTEL_ENABLED__: JSON.stringify(
      process.env.INTEL_ENABLED === 'true' || process.env.VITE_INTEL_ENABLED === 'true'
    ),
    __CROWD_ENABLED__: JSON.stringify(
      process.env.CROWD_ENABLED === 'true' || process.env.VITE_CROWD_ENABLED === 'true'
    ),
    __TRAFFIC_ENABLED__: JSON.stringify(
      process.env.TRAFFIC_ENABLED === 'true' || process.env.VITE_TRAFFIC_ENABLED === 'true'
    ),
    __AMBULANCE_ENABLED__: JSON.stringify(
      process.env.AMBULANCE_ENABLED === 'true' || process.env.VITE_AMBULANCE_ENABLED === 'true'
    ),
    __FAMILY_QR_V2__: JSON.stringify(
      process.env.FAMILY_QR_V2 === 'true' || process.env.VITE_FAMILY_QR_V2 === 'true'
    ),
    __FOLLOWUP_ENABLED__: JSON.stringify(
      process.env.FOLLOWUP_ENABLED === 'true' || process.env.VITE_FOLLOWUP_ENABLED === 'true'
    ),
    __GPS_CROWD_ENABLED__: JSON.stringify(
      process.env.GPS_CROWD_ENABLED === 'true' || process.env.VITE_GPS_CROWD_ENABLED === 'true'
    ),
    __I18N_V2__: JSON.stringify(
      process.env.I18N_V2 === 'true' || process.env.VITE_I18N_V2 === 'true'
    ),
    __SUPABASE_URL__: JSON.stringify(
      process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || ''
    ),
    __SUPABASE_KEY__: JSON.stringify(
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
        process.env.VITE_SUPABASE_ANON_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
        ''
    ),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  },
  server: {
    port: 5173,
    watch: {
      ignored: ['**/server/data/**']
    }
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/tests/setup.ts']
  }
});
