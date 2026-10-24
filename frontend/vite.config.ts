import fs from 'node:fs';
import buildInputs from '../scripts/build-inputs.cjs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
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
      host: '0.0.0.0',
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
