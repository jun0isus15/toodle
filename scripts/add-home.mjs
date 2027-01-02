/** 메인 페이지(home/)를 dist/ 맨 위에 놓는다. 블로그는 dist/history-blog/ 에 이미 지어져 있다. */
import { cp, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { cardsFor, problemsIn } from './games.mjs';
import { addressOf, gamePage, gameText, LANGS, PAGES, pageIn } from './languages.mjs';
import { DIR, collect } from './pixel-arts.mjs';
import { writeSeo } from './seo.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
await cp(path.join(ROOT, 'home'), path.join(ROOT, 'dist'), {
  recursive: true,
  filter: (src) => !src.endsWith('.DS_Store'),
});

// 블로그의 언어판은 history-blog/en/ 에 지어진다. 사이트의 다른 페이지처럼 en/history-blog/ 로 옮긴다.
for (const lang of LANGS.filter((l) => l !== 'ko')) {
  await mkdir(path.join(ROOT, 'dist', lang), { recursive: true });
  await rename(path.join(ROOT, 'dist/history-blog', lang), path.join(ROOT, 'dist', lang, 'history-blog'));
}
const blogPages = (await readdir(path.join(ROOT, 'dist/en/history-blog'), { recursive: true }))
  .filter((f) => path.basename(f) === 'index.html')
  .map((f) => `/history-blog/${f.split(path.sep).join('/').normalize('NFC').replace(/index\.html$/, '')}`);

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

const words = JSON.parse(await readFile(path.join(ROOT, 'content/translations.json'), 'utf8'));
const BOOKS = path.join(ROOT, 'content/game-translations');
const translatedGames = (await readdir(BOOKS)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const translated = [...PAGES, ...translatedGames.map((slug) => `/games/${slug}/`), ...blogPages];
const missing = new Set();
const dist = (page, lang) => path.join(ROOT, 'dist', addressOf(page, lang));

for (const page of PAGES) {
  const korean = await readFile(path.join(dist(page, 'ko'), 'index.html'), 'utf8');
  for (const lang of LANGS) {
    await mkdir(dist(page, lang), { recursive: true });
    await writeFile(path.join(dist(page, lang), 'index.html'), pageIn(lang, page, korean, words, translated, missing));
  }
}

for (const slug of translatedGames) {
  const page = `/games/${slug}/`;
  const book = JSON.parse(await readFile(path.join(BOOKS, `${slug}.json`), 'utf8'));
  for (const lang of LANGS.toReversed()) { // 한국어판은 다른 언어판의 바탕이라 마지막에 손댄다
    const dir = dist(page, lang);
    if (lang !== 'ko') {
      await cp(dist(page, 'ko'), dir, { recursive: true });
      for (const file of (await readdir(dir)).filter((f) => /\.(html|js)$/.test(f))) {
        await writeFile(path.join(dir, file), gameText(lang, await readFile(path.join(dir, file), 'utf8'), book.words, missing));
      }
    }
    const index = path.join(dir, 'index.html');
    await writeFile(index, gamePage(lang, page, await readFile(index, 'utf8'), book.css?.[lang]));
  }
}
if (missing.size) console.warn(`⚠️ 번역이 없어 한국어로 남은 문장 ${missing.size}개 (content/translations.json, content/game-translations/):\n   ${[...missing].join('\n   ')}`);
// 다음 수집이 실패했을 때 scripts/events.mjs 가 이 파일을 읽어 대신 쓴다
await cp(path.join(ROOT, 'content/events.json'), path.join(ROOT, 'dist/history-blog/events.json'));
await writeSeo(path.join(ROOT, 'dist'));
console.log('메인 페이지를 dist/ 에 넣었습니다.');
