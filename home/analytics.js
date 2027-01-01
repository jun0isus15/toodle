/**
 * 방문 통계 자리.
 *
 * 지금은 아무 통계도 모으지 않는다. 예전에 쓰던 Google Analytics 의
 * 쿠키와 저장값이 방문자 브라우저에 남아 있으면 지우기만 한다.
 *
 * 각 페이지의 <script> 태그와 data-game · data-start 는 쿠키 없는 집계를 붙일 때
 * 그대로 쓰려고 남겨 두었다. Google Analytics 를 쓰던 코드는 커밋 0e10793 에 있다.
 */
(() => {
  try { localStorage.removeItem('analytics-consent'); } catch { /* 저장이 막혀 있으면 지울 것도 없다 */ }
  try { sessionStorage.removeItem('analytics-stay'); } catch { /* 위와 같음 */ }
  for (const c of document.cookie.split('; ')) {
    const name = c.split('=')[0];
    if (!name.startsWith('_ga')) continue;
    for (const domain of ['', `; domain=${location.hostname}`]) document.cookie = `${name}=; max-age=0; path=/${domain}`;
  }
})();
