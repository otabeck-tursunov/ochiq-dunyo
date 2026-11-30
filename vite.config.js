import { defineConfig } from 'vite';

// Ishlab chiqish paytida /ws so'rovlari o'yin serveriga (npm run server) uzatiladi.
export default defineConfig({
  server: { proxy: { '/ws': { target: 'ws://localhost:8080', ws: true } } },
});
