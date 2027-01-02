/**
 * 한국어 페이지를 바탕으로 영어·일본어판을 만든다. 번역문은 content/translations.json 에 있다.
 * 번역이 없는 문장은 한국어 그대로 둔다. 관리 화면에서 게임 설명을 고쳐도 배포가 멈추지 않게 하기 위해서다.
 */
const SITE = 'https://toodle.page';
const NAMES = { ko: '한국어', en: 'English', ja: '日本語' };
const LOCALES = { ko: 'ko_KR', en: 'en_US', ja: 'ja_JP' };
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

/** 한 페이지의 언어판 하나. 번역하지 못한 문장은 missing 에 모은다. */
export function pageIn(lang, page, korean, words, missing = new Set()) {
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
      .replace(/ href="([^"]+)"/g, (all, to) => (PAGES.includes(to) ? ` href="${addressOf(to, lang)}"` : all))
      .replaceAll(`"${SITE}${page}"`, `"${SITE}${addressOf(page, lang)}"`)
      .replace(`content="${LOCALES.ko}"`, `content="${LOCALES[lang]}"`);
    html = put(html, '<html lang="ko">', () => `<html lang="${lang}">`);
  }
  html = put(html, '<meta charset="utf-8" />\n', (m) => `${m}    <script src="/lang.js"></script>\n`);
  html = put(html, '  </head>', (m) => alternates(page) + m);
  return put(html, '\n    </header>', (m) => menu(page, lang) + m);
}
