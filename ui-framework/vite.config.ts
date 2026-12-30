import { reactRouter } from '@react-router/dev/vite';
import { defineConfig } from 'vite';

// The proxy keeps the API same-origin, so the refresh cookie just works.
export default defineConfig({
  plugins: [reactRouter()],
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://127.0.0.1:3000' } },
});
