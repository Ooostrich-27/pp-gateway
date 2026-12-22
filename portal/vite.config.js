import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { previewApi } from './preview/server.js';

export default defineConfig(({ mode }) => {
  const preview = mode === 'preview';
  return {
    plugins: [tailwindcss(), react(), preview && previewApi()].filter(Boolean),
    base: '/',
    server: {
      host: '127.0.0.1',
      port: 5173,
      proxy: preview
        ? undefined
        : {
            '/api': { target: 'http://127.0.0.1:3001' },
            '/logout': { target: 'http://127.0.0.1:3001' },
          },
    },
    build: {
      assetsDir: '_pp',
      outDir: 'dist',
      emptyOutDir: true,
    },
  };
});
