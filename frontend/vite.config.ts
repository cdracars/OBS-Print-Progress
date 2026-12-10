import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/web/',
  build: { outDir: '../web', emptyOutDir: true, manifest: true },
  server: { proxy: { '/api': 'http://127.0.0.1:8786', '/p': 'http://127.0.0.1:8786', '/setup.html': 'http://127.0.0.1:8786' } },
  test: { environment: 'jsdom', restoreMocks: true, include: ['src/**/*.test.{ts,tsx}'] }
});
