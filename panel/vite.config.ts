import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './', // the panel is a page of the extension, not at the root of a site
  plugins: [react(), tailwindcss()],
  server: { fs: { allow: ['..'] } }, // shared/ is used by the chat pages too
  build: { outDir: 'dist', target: 'chrome116', modulePreload: { polyfill: false }, assetsInlineLimit: 0, reportCompressedSize: false },
  test: { environment: 'jsdom', setupFiles: ['src/test/setup.ts'], include: ['src/**/*.test.{ts,tsx}'], css: false, restoreMocks: true }
});
