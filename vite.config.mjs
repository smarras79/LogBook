import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The site is published at https://smarras79.github.io/LogBook/
export default defineConfig({
  base: '/LogBook/',
  plugins: [react()],
  server: { port: 3000, open: true },
  build: {
    outDir: 'build',          // what `npm run deploy` publishes
    target: 'es2020',         // works in Safari 14+, Chrome/Edge/Firefox from 2020 on
    chunkSizeWarningLimit: 1200,
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.js',
    include: ['src/**/*.test.{js,jsx}'],
  },
});
