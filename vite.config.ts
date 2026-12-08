import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:4321',
      '/fonts': 'http://127.0.0.1:4321',
      '/logos': 'http://127.0.0.1:4321',
      '/exports': 'http://127.0.0.1:4321',
    },
  },
});
