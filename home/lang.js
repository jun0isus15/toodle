/**
 * 한국어 주소로 온 사람에게 맞는 언어판을 보여 준다.
 * 직접 고른 언어 → 브라우저에 설정된 언어 → 영어 순서로 정한다. /en/ 처럼 언어가 적힌 주소로 바로 온 사람은 옮기지 않는다.
 * 검색 로봇은 옮기지 않는다. 옮기면 한국어 페이지가 검색에서 빠진다.
 */
(() => {
  const LANGS = ['ko', 'en', 'ja', 'de'];
  const BOT = /bot|crawl|spider|slurp|yeti|headless|lighthouse|preview|scrap/i;

  addEventListener('click', (e) => {
    const menu = document.querySelector('.lang');
    if (menu && !menu.contains(e.target)) menu.open = false;
    const link = e.target.closest?.('a[hreflang]');
    if (link) try { localStorage.setItem('lang', link.hreflang); } catch { /* 저장이 막혀 있으면 이번만 옮긴다 */ }
  });

  if (document.documentElement.lang !== 'ko' || BOT.test(navigator.userAgent)) return;
  let lang = null;
  try { lang = localStorage.getItem('lang'); } catch { /* 위와 같음 */ }
  if (!LANGS.includes(lang)) lang = navigator.languages.map((l) => l.slice(0, 2).toLowerCase()).find((l) => LANGS.includes(l)) ?? 'en';
  if (lang === 'ko') return;
  // 옮겨 가면 어디에서 왔는지가 지워진다. 방문 집계(analytics.js)가 읽고 바로 지운다.
  try { sessionStorage.setItem('came-from', document.referrer); } catch { /* 위와 같음 */ }
  location.replace(`/${lang}${location.pathname}${location.search}${location.hash}`);
})();
