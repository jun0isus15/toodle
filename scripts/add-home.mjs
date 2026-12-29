/** 메인 페이지(home/)를 dist/ 맨 위에 놓는다. 블로그는 dist/history-blog/ 에 이미 지어져 있다. */
import { cp } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
await cp(path.join(ROOT, 'home'), path.join(ROOT, 'dist'), {
  recursive: true,
  filter: (src) => !src.endsWith('.DS_Store'),
});
console.log('메인 페이지를 dist/ 에 넣었습니다.');
