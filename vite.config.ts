import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { PAGES } from './src/app/models/routes.ts';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// GitHub Pages는 파일이 있는 주소만 연다. 화면 주소마다 같은 index.html을 둔다
const pageFiles: Plugin = {
  name: 'page-files',
  enforce: 'post',
  generateBundle(_, bundle) {
    const index = bundle['index.html'];
    if (index?.type !== 'asset') throw new Error('index.html이 없습니다');
    for (const page of [...PAGES, '404'])
      this.emitFile({ type: 'asset', fileName: `${page}.html`, source: index.source });
  },
};

export default defineConfig({
  root: 'src',
  // GitHub Pages 주소: https://jovid18.github.io/craftsman-cnc-simulator/
  base: '/craftsman-cnc-simulator/',
  plugins: [react(), pageFiles],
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
