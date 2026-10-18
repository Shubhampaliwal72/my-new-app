import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import http from 'http';
import { spawn } from 'child_process';
import { defineConfig, Plugin } from 'vite';

function goBackendPlugin(): Plugin {
  return {
    name: 'go-backend-daemon',
    apply: 'serve',
    configureServer() {
      const checkReq = http.get('http://127.0.0.1:8085/api/health', (res) => {
        if (res.statusCode === 200) {
          console.log('[Vite] Native Go backend is active on port 8085.');
        }
      });
      checkReq.on('error', () => {
        const binPath = path.resolve(__dirname, 'backend-go/messenger-backend');
        if (fs.existsSync(binPath)) {
          try {
            try {
              fs.chmodSync(binPath, 0o755);
            } catch {}
            console.log('[Vite] Spawning background Go backend daemon on port 8085...');
            const child = spawn(binPath, [], {
              cwd: path.resolve(__dirname, 'backend-go'),
              env: { ...process.env, HTTP_PORT: '8085' },
              stdio: 'ignore',
              detached: true,
            });
            child.on('error', (err) => {
              console.warn('[Vite] Notice: Go backend daemon child process error:', err.message);
            });
            child.unref();
          } catch (e: any) {
            console.warn('[Vite] Notice: Could not start Go daemon:', e.message);
          }
        }
      });
    },
  };
}

export default defineConfig(() => {
  return {
    base: './',
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    plugins: [react(), tailwindcss(), goBackendPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
      dedupe: ['react', 'react-dom'],
    },
    build: {
      sourcemap: false,
      minify: 'esbuild',
      cssMinify: true,
      reportCompressedSize: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/lucide-react')) {
              return 'vendor-icons';
            }
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8085',
          changeOrigin: true,
        },
        '/ws-messenger': {
          target: 'ws://127.0.0.1:8085',
          ws: true,
        },
      },
    },
  };
});
