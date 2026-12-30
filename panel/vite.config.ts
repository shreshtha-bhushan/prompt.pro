import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

const DECORATION = ['decoration', 'styles', 'ui/words', 'ui/shader', 'ui/Star', 'ui/fly', 'ui/stage', 'lib/sound'].map((name) => `src/${name}.test.*`);

/** `--mode plain`: the same tests, with every decoration replaced by nothing */
export default defineConfig(({ mode }) => ({
  base: './', // the panel is a page of the extension, not at the root of a site
  plugins: [react(), tailwindcss()],
  server: { fs: { allow: ['..'] } }, // shared/ is used by the chat pages too
  build: { outDir: 'dist', target: 'chrome116', modulePreload: { polyfill: false }, assetsInlineLimit: 0, reportCompressedSize: false },
  test: {
    environment: 'jsdom', pool: 'vmThreads', setupFiles: ['src/test/setup.ts', ...(mode === 'plain' ? ['src/test/plain.tsx'] : [])],
    exclude: mode === 'plain' ? DECORATION : [], include: ['src/**/*.test.{ts,tsx}'],
    css: { include: [/styles\.css\?raw/] }, restoreMocks: true
  }
}));
