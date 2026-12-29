/**
 * dist/ 안의 모든 내부 링크와 사진이 실제 파일을 가리키는지 검사한다.
 * 블로그가 /history-blog/ 아래에 있어서 base 를 빠뜨린 링크는 여기서 걸린다.
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const DIST = path.resolve(import.meta.dirname, '../dist');
const ORIGIN = 'https://toodle.page';
const decode = (s) => s.replace(/&#38;|&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

const pages = (await readdir(DIST, { recursive: true })).filter((f) => /\.(html|xml)$/.test(f));
const broken = new Set();
let checked = 0;

for (const page of pages) {
  const body = await readFile(path.join(DIST, page), 'utf8');
  const here = new URL(page.split(path.sep).map(encodeURIComponent).join('/'), ORIGIN + '/');
  const found = [
    ...body.matchAll(/\s(?:href|src|content|component-url|renderer-url)="([^"]+)"/g),
    ...body.matchAll(/<(?:loc|link|guid[^>]*)>([^<]+)</g),
  ].map((m) => decode(m[1]));
  for (const raw of found) {
    if (!/^(\/(?!\/)|https:\/\/toodle\.page)/.test(raw)) continue;
    checked++;
    let file = path.join(DIST, decodeURIComponent(new URL(raw, here).pathname));
    if (file.endsWith('/')) file = path.join(file, 'index.html');
    const ok = await stat(file).then((s) => s.isFile(), () => false);
    if (!ok) broken.add(`${page} → ${raw}`);
  }
}

if (broken.size) {
  console.error(`❌ 끊어진 내부 링크 ${broken.size}개:`);
  for (const b of broken) console.error(`   ${b}`);
  process.exit(1);
}
console.log(`✅ 내부 링크 정상 — ${checked}개 확인.`);
