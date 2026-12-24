import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// 채점기(tests/run.py)가 Node에서 앱의 판독 코드를 돌릴 수 있게 한 파일로 묶는다
export default defineConfig({
  resolve: {
    alias: [
      { find: '@', replacement: path('./src') },
      { find: /^pdfjs-dist$/, replacement: path('./tests/pdfjs-node.ts') },
    ],
  },
  build: {
    ssr: path('./tests/readpdf.ts'),
    outDir: path('./tests/.build'),
    target: 'node22',
    minify: false,
  },
});
