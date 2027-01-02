/** 메인 페이지(home/)를 dist/ 맨 위에 놓는다. 블로그는 dist/history-blog/ 에 이미 지어져 있다. */
import { cp, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { cardsFor, problemsIn } from './games.mjs';
import { DIR, collect } from './pixel-arts.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
await cp(path.join(ROOT, 'home'), path.join(ROOT, 'dist'), {
  recursive: true,
  filter: (src) => !src.endsWith('.DS_Store'),
});

const games = JSON.parse(await readFile(path.join(ROOT, 'content/games.json'), 'utf8'));
const problems = problemsIn(games);
if (problems.length) throw new Error(`content/games.json 을 고쳐야 합니다.\n${problems.join('\n')}`);
const list = path.join(ROOT, 'dist/games/index.html');
const SLOT = '            <!-- 게임 카드: content/games.json -->\n';
const html = await readFile(list, 'utf8');
if (!html.includes(SLOT)) throw new Error('home/games/index.html 에 게임 카드 자리가 없습니다.');
await writeFile(list, html.replace(SLOT, () => cardsFor(games)));

// 관리 화면에서 올린 픽셀드로우 그림을 게임이 읽을 파일 하나로 모은다
const names = (await readdir(path.join(ROOT, DIR)).catch(() => [])).filter((f) => f.endsWith('.json'));
const arts = collect(await Promise.all(names.map(async (name) => ({ name, text: await readFile(path.join(ROOT, DIR, name), 'utf8') }))));
await writeFile(path.join(ROOT, 'dist/games/pixeldraw/arts.json'), JSON.stringify(arts));
console.log('메인 페이지를 dist/ 에 넣었습니다.');
