import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const ROOT = path.resolve(import.meta.dirname, '..');

/** 아이콘 전체 목록을 화면 파일과 함께 내보낸다. 로컬 편집기의 /api/icons 와 같은 모양. */
const icons = () => ({
  name: 'toodle-admin-icons',
  async generateBundle() {
    const set = JSON.parse(await readFile(path.join(ROOT, 'node_modules/@iconify-json/fa6-solid/icons.json'), 'utf8'));
    const list = Object.entries(set.icons).map(([name, def]) => ({
      name,
      body: def.body,
      viewBox: `0 0 ${def.width ?? set.width ?? 512} ${def.height ?? set.height ?? 512}`,
    }));
    this.emitFile({ type: 'asset', fileName: 'icons.json', source: JSON.stringify({ icons: list }) });
  },
});

/** 로컬 편집기(studio/)와 같은 화면을 온라인용으로 짓는다. 결과는 공개 사이트와 섞이지 않는 admin/build/ 에. */
export default defineConfig({
  root: path.join(ROOT, 'studio'),
  publicDir: false,
  define: { __ONLINE__: 'true' },
  build: { outDir: path.join(import.meta.dirname, 'build'), emptyOutDir: true },
  plugins: [react(), icons()],
});
