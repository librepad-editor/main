import { defineConfig, loadEnv } from 'vite';
import { resolve } from 'node:path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  // Dev/test only: browser still calls same-origin /api.php.
  // Vite proxies it to a local/demo PHP backend. This URL is never bundled into librepad.js.
  const phpBackendOrigin = env.LIBREPAD_DEV_BACKEND_ORIGIN || 'http://localhost:8080';

  return {
    server: {
      host: '0.0.0.0',
      proxy: {
        '/api.php': {
          target: phpBackendOrigin,
          changeOrigin: true
        },
        '/upload-image.php': {
          target: phpBackendOrigin,
          changeOrigin: true
        },
        '/uploads': {
          target: phpBackendOrigin,
          changeOrigin: true
        }
      }
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      copyPublicDir: true,
      lib: {
        entry: resolve(__dirname, 'src/index.ts'),
        name: 'LibrePad',
        formats: ['iife'],
        fileName: () => 'librepad.js'
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
          assetFileNames: 'assets/[name][extname]'
        }
      }
    }
  };
});
