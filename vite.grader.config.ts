import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// --mode로 한 기계만 있는 판을 만든다. 없으면 둘 다 있는 판이다
const NAMES: Record<string, string> = { milling: '채점기_밀링', turning: '채점기_선반' };

// 인터넷 없이 더블클릭으로 열 수 있게 코드와 스타일을 HTML 하나에 넣는다
const oneFile = (name = '채점기_통합'): Plugin => ({
  name: 'one-file',
  enforce: 'post',
  generateBundle: {
    // Vite가 코드의 빈자리를 다 채운 뒤에 묶는다
    order: 'post',
    handler(_, bundle) {
      const html = bundle['grader.html'];
      if (html?.type !== 'asset') throw new Error('grader.html이 없습니다');
      let page = String(html.source);
      const inline = (tag: RegExp, body: string) => {
        if (!tag.test(page)) throw new Error(`넣을 자리가 없습니다: ${tag}`);
        page = page.replace(tag, () => body);
      };
      for (const [name, file] of Object.entries(bundle)) {
        if (file === html) continue;
        if (file.type === 'chunk')
          inline(
            /<script type="module"[^>]*src=[^>]*><\/script>/,
            `<script type="module">${file.code.replaceAll('</script', '<\\/script')}</script>`,
          );
        else if (name.endsWith('.css')) inline(/<link rel="stylesheet"[^>]*>/, `<style>${file.source}</style>`);
        else throw new Error(`HTML에 넣지 못한 파일입니다: ${name}`);
        delete bundle[name];
      }
      delete bundle['grader.html'];
      if (page.includes('__VITE_PRELOAD__')) throw new Error('Vite가 채우지 않은 자리가 남았습니다');
      this.emitFile({ type: 'asset', fileName: `${name}.html`, source: page });
    },
  },
});

export default defineConfig(({ mode }) => ({
  root: 'src',
  base: './',
  plugins: [react(), oneFile(NAMES[mode])],
  resolve: {
    alias: [
      { find: '@', replacement: path('./src') },
      { find: './create-worker', replacement: path('./src/app/libs/worker/create-worker.inline.ts') },
    ],
  },
  build: {
    outDir: path('./dist-grader'),
    emptyOutDir: !NAMES[mode],
    // PDF를 읽는 작업자도 HTML 안에 넣는다
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    chunkSizeWarningLimit: 10_000,
    rolldownOptions: { input: path('./src/grader.html'), output: { codeSplitting: false } },
  },
}));
