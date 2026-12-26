import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

const VITE_BUNDLED_IMAGES = new Set([
  'forest_phones_hero_bg_1795363834985.jpg',
  'discounts_offers_banner_1795623949855.jpg',
  'merchant_welcome_hero.jpg',
  'merchant_verification_shield.jpg',
  'merchant_ads_showcase.jpg',
  'admin_governance_hero.svg',
]);

export default defineConfig(() => {
  const rootDir = import.meta.dirname;
  const googleServicesPath = path.resolve(rootDir, 'android/app/google-services.json');
  const hasFirebaseAndroidConfig =
    fs.existsSync(googleServicesPath) && fs.statSync(googleServicesPath).size > 2;
  return {
    base: process.env.VITE_BASE_PATH || './',
    define: {
      __MOBIELY_HAS_FIREBASE__: JSON.stringify(
        process.env.VITE_ENABLE_FCM_PUSH === 'true' || hasFirebaseAndroidConfig
      ),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies unbundled src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." still resolve in production builds, while
      // skipping images already emitted by Vite with content hashes.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {
              recursive: true,
              force: true,
              filter: (srcPath) => !VITE_BUNDLED_IMAGES.has(path.basename(srcPath)),
            });
          }
        },
      },
    ],
    build: {
      target: 'es2020',
      cssCodeSplit: true,
      sourcemap: false,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-motion',
                test: /node_modules[\\/](motion|framer-motion)[\\/]/,
                priority: 25,
              },
              {
                name: 'vendor-icons',
                test: /node_modules[\\/]lucide-react[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-leaflet',
                test: /node_modules[\\/]leaflet[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-xlsx',
                test: /node_modules[\\/]xlsx[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-capacitor',
                test: /node_modules[\\/]@capacitor[\\/]/,
                priority: 15,
              },
              {
                name: 'vendor-social-login',
                test: /node_modules[\\/]@capgo[\\/]/,
                priority: 15,
              },
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      proxy: {
        '/api': {
          target: process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:8000',
          changeOrigin: false,
        },
        '/media-transfer': {
          target: process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:8000',
          changeOrigin: false,
        },
      },
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
