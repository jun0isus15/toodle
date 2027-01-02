/**
 * 검색엔진과 AI 가 읽는 안내 파일을 dist/ 에 만든다.
 *   sitemap.xml                       메인·게임·블로그의 모든 언어 페이지
 *   history-blog/sitemap-index.xml    예전 주소. 이미 알린 곳이 있을 수 있어 새 사이트맵을 가리키게 남겨 둔다.
 *   llms.txt                          사이트를 짧게 소개하는 글 목록
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const SITE = 'https://toodle.page';
const attr = (html, re) => html.match(re)?.[1];
const plain = (s = '') => s.replace(/&quot;|&#34;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export async function writeSeo(dist) {
  const pages = [];
  for (const file of (await readdir(dist, { recursive: true })).filter((f) => path.basename(f) === 'index.html').sort()) {
    const html = await readFile(path.join(dist, file), 'utf8');
    const address = new URL(encodeURI(file.split(path.sep).join('/').normalize('NFC').replace(/index\.html$/, '')), `${SITE}/`).href;
    const canonical = attr(html, /<link rel="canonical" href="([^"]+)"/);
    // 대표 주소가 자기 자신인 페이지만 알린다. 번역되지 않은 글은 한국어 글이 대표다.
    if (canonical && new URL(plain(canonical)).href !== address) continue;
    if (/<meta name="robots" content="[^"]*noindex/.test(html)) continue;
    pages.push({
      address,
      lang: attr(html, /<html lang="([^"]+)"/),
      title: plain(attr(html, /<title>([^<]*)<\/title>/)),
      description: plain(attr(html, /<meta name="description" content="([^"]*)"/)),
      changed: attr(html, /article:modified_time" content="(\d{4}-\d\d-\d\d)/) ?? attr(html, /article:published_time" content="(\d{4}-\d\d-\d\d)/),
      alternates: [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map(([, l, to]) => [l, new URL(plain(to)).href]),
    });
  }

  await writeFile(
    path.join(dist, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${pages
      .map((p) => `<url><loc>${xml(p.address)}</loc>${p.changed ? `<lastmod>${p.changed}</lastmod>` : ''}${p.alternates.map(([l, to]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${xml(to)}"/>`).join('')}</url>`)
      .join('\n')}\n</urlset>\n`,
  );
  await writeFile(
    path.join(dist, 'history-blog/sitemap-index.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${SITE}/sitemap.xml</loc></sitemap></sitemapindex>\n`,
  );

  const line = (p) => `- [${p.title.split(' · ')[0]}](${p.address})${p.description ? `: ${p.description}` : ''}`;
  const posts = (lang) => pages.filter((p) => p.lang === lang && p.address.includes('/history-blog/posts/')).map(line).join('\n');
  const at = (to) => pages.find((p) => p.address === SITE + to);
  const main = ['/history-blog/', '/history-blog/events/', '/history-blog/map/', '/history-blog/heritage/'].map(at).filter(Boolean).map(line).join('\n');
  const mainEn = ['/en/history-blog/', '/en/history-blog/events/', '/en/history-blog/map/', '/en/history-blog/heritage/'].map(at).filter(Boolean).map(line).join('\n');
  await writeFile(
    path.join(dist, 'llms.txt'),
    `# toodle.page

> 한국 히스토리 여행 블로그와 브라우저 게임. 국가유산 답사기와 박물관 전시 관람기를 직접 다녀와서 쓰고, 가는 방법·입장료·관람 시간을 확인한 날짜와 함께 적습니다.
> A Korea history travel blog and browser games. First-hand visits to Korean heritage sites and museum exhibitions. Also in English, Japanese (/ja/) and German (/de/).

## 한국어
${main}

## 한국어 글
${posts('ko')}

## English
${mainEn}

## English posts
${posts('en')}
`,
  );
  console.log(`사이트맵에 ${pages.length}개 페이지를 넣었습니다.`);
}
