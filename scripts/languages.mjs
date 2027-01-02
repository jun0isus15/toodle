/**
 * 한국어 페이지를 바탕으로 다른 언어판을 만든다. 번역문은 content/translations.json 에 있다.
 * 번역이 없는 문장은 한국어 그대로 둔다. 관리 화면에서 게임 설명을 고쳐도 배포가 멈추지 않게 하기 위해서다.
 *
 * 게임 안의 글자는 코드 곳곳에 있어서, content/game-translations/게임주소.json 에 적힌 조각을 코드에서 찾아 바꾼다.
 */
const SITE = 'https://toodle.page';
const NAMES = { ko: '한국어', en: 'English', ja: '日本語', de: 'Deutsch' };
const LOCALES = { ko: 'ko_KR', en: 'en_US', ja: 'ja_JP', de: 'de_DE' };
const HANGUL = /[가-힣]/;
export const LANGS = Object.keys(NAMES);

/** 언어별 판이 있는 주소 */
export const PAGES = ['/', '/games/', '/karl/'];
export const addressOf = (page, lang) => (lang === 'ko' ? page : `/${lang}${page}`);

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');

const menu = (page, lang) => `
      <details class="lang">
        <summary aria-label="Language: ${NAMES[lang]}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/></svg><span>${NAMES[lang]}</span></summary>
        <ul>${LANGS.map((l) => `<li><a href="${addressOf(page, l)}" hreflang="${l}" lang="${l}"${l === lang ? ' aria-current="true"' : ''}>${NAMES[l]}</a></li>`).join('')}</ul>
      </details>`;

const alternates = (page) => [...LANGS.map((l) => [l, l]), ['x-default', 'ko']]
  .map(([code, l]) => `    <link rel="alternate" hreflang="${code}" href="${SITE}${addressOf(page, l)}" />\n`).join('');

/** 게임 화면의 <!-- 언어 고르기 --> 자리에 들어가는 링크 */
const links = (page, lang) => LANGS
  .map((l) => `<a href="${addressOf(page, l)}" hreflang="${l}" lang="${l}" style="color:inherit;${l === lang ? 'font-weight:800' : 'opacity:.75'}"${l === lang ? ' aria-current="true"' : ''}>${NAMES[l]}</a>`).join(' · ');

const HIDDEN = [/\/\*[\s\S]*?\*\//g, /<!--[\s\S]*?-->/g, /(^|\s)\/\/.*$/gm, /console\.error\(.*$/gm, / data-game="[^"]*"/g]; // 화면에 나오지 않는 한국어

/** 게임 파일 하나의 글자를 바꾼다. 긴 조각부터 찾으므로 짧은 낱말이 문장 속을 건드리지 않는다. */
export function gameText(lang, korean, words, missing = new Set()) {
  const keys = Object.keys(words).sort((a, b) => b.length - a.length);
  const any = new RegExp(keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  const out = korean.replace(any, (k) => words[k][lang] ?? k);
  for (const line of HIDDEN.reduce((t, re) => t.replace(re, ''), out).split('\n')) if (HANGUL.test(line)) missing.add(line.trim());
  return out;
}

/** 게임 첫 화면 파일에 언어 표시와 언어 링크를 넣는다. */
export function gamePage(lang, page, html, css = '') {
  for (const mark of ['<html lang="ko">', '<head>\n', '</head>', '<!-- 언어 고르기 -->']) if (!html.includes(mark)) throw new Error(`home${page}index.html 에 ${mark.trim()} 가 없습니다.`);
  return html
    .replace('<html lang="ko">', `<html lang="${lang}">`)
    .replace('<head>\n', () => '<head>\n<script src="/lang.js"></script>\n')
    .replace('</head>', () => `<link rel="canonical" href="${SITE}${addressOf(page, lang)}" />\n${alternates(page)}${css && `<style>${css}</style>\n`}</head>`)
    .replaceAll(' href="/games/"', ` href="${addressOf('/games/', lang)}"`)
    .replace('<!-- 언어 고르기 -->', () => links(page, lang));
}

/** 한 페이지의 언어판 하나. translated 는 언어별 판이 있는 주소들. 번역하지 못한 문장은 missing 에 모은다. */
export function pageIn(lang, page, korean, words, translated, missing = new Set()) {
  const say = (raw) => {
    const key = unesc(raw.trim());
    if (lang === 'ko' || !HANGUL.test(key)) return raw;
    const found = words[key]?.[lang];
    if (!found) { missing.add(key); return raw; }
    return raw.replace(raw.trim(), () => esc(found));
  };
  const put = (html, mark, make) => {
    if (!html.includes(mark)) throw new Error(`home${page}index.html 에 ${mark} 가 없습니다.`);
    return html.replace(mark, () => make(mark));
  };

  let html = korean
    .replace(/>([^<>]+)</g, (_, t) => `>${say(t)}<`)
    .replace(/ (alt|content|aria-label)="([^"]*)"/g, (_, name, v) => ` ${name}="${say(v)}"`);
  if (lang !== 'ko') {
    html = html
      .replace(/ href="([^"]+)"/g, (all, to) => (translated.includes(to) ? ` href="${addressOf(to, lang)}"` : all))
      .replaceAll(`"${SITE}${page}"`, `"${SITE}${addressOf(page, lang)}"`)
      .replace(`content="${LOCALES.ko}"`, `content="${LOCALES[lang]}"`);
    html = put(html, '<html lang="ko">', () => `<html lang="${lang}">`);
  }
  html = put(html, '<meta charset="utf-8" />\n', (m) => `${m}    <script src="/lang.js"></script>\n`);
  html = put(html, '  </head>', (m) => alternates(page) + m);
  return put(html, '\n    </header>', (m) => menu(page, lang) + m);
}
