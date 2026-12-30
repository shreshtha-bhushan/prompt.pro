import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/** The tests of parts and hooks. Plain files are tested with `node --test`, see package.json. */
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { environment: 'jsdom', pool: 'vmThreads', setupFiles: ['src/ui/test/setup.ts'], include: ['src/**/*.test.tsx'], restoreMocks: true },
});
