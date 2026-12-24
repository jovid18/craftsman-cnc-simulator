import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: 'src',
  // GitHub Pages 주소: https://jovid18.github.io/craftsman-cnc-simulator/
  base: '/craftsman-cnc-simulator/',
  plugins: [react()],
  resolve: { alias: { '@': path('./src') } },
  build: { outDir: path('./dist'), emptyOutDir: true },
  test: {
    root: path('.'),
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    globals: true,
    // 밀링 G코드 하나를 만드는 데 2~8초 걸린다
    testTimeout: 40_000,
    setupFiles: ['src/test-setup.ts'],
  },
});
