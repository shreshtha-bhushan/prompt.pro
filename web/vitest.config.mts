import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/** The tests of parts and hooks. Plain files are tested with `node --test`, see package.json. */
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const stub = './src/components/workspace/test';
export default defineConfig({
  resolve: { alias: { 'next/navigation': at(`${stub}/next-navigation.ts`), 'next/link': at(`${stub}/next-link.tsx`), '@clerk/nextjs/server': at(`${stub}/clerk.ts`), '@clerk/nextjs': at(`${stub}/clerk.ts`), '@': at('./src') } },
  // 5 seconds are not enough while the computer is busy with other work
  test: { environment: 'jsdom', pool: 'vmThreads', setupFiles: ['src/ui/test/setup.ts'], include: ['src/**/*.test.tsx'], restoreMocks: true, testTimeout: 30_000, hookTimeout: 30_000 },
});
