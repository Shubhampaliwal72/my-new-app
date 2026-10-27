import fs from 'node:fs';
import buildInputs from '../scripts/build-inputs.cjs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  // Server-only credential: never use a VITE_ prefix or embed it in renderer assets.
  const headers = process.env.LYMORA_API_TOKEN ? { Authorization: `Bearer ${process.env.LYMORA_API_TOKEN}` } : {};
  return {
    base: './',
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    plugins: [react(), tailwindcss(), {name:'record-build-inputs',closeBundle(){fs.writeFileSync(path.resolve(import.meta.dirname,'dist/build-manifest.json'),JSON.stringify({sourceHash:buildInputs.inputs('frontend')},null,2)+'\n');}}],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, 'src'),
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
    server: {
      port: 3000,
      host: '127.0.0.1',
      strictPort: true,
      allowedHosts: ['localhost', '127.0.0.1'],
      cors: false,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8085',
          changeOrigin: true,
          headers,
        },
        '/ws-messenger': {
          target: 'ws://127.0.0.1:8085',
          ws: true,
          headers,
        },
      },
    },
  };
});
