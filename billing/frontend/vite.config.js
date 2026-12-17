import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Built into AltText's static folder and served by Flask at /billing/app/.
// Dev server: run AltText on :5000, then `npm run dev` here (log in to AltText first).
export default defineConfig({
  base: '/billing/app/',
  plugins: [react()],
  build: {
    outDir: '../../static/billing',
    emptyOutDir: true,
  },
  server: {
    port: 6001,
    proxy: {
      '/billing/api': 'http://localhost:5000',
    },
  },
});
