/**
 * 방문 집계. 쿠키도, 브라우저에 남기는 값도, 방문자를 구분하는 번호도 없다.
 * count.toodle.page 에 "무엇을 했다"만 알리면 그쪽에서 합친 숫자를 하나 올린다. (admin/count/)
 *
 *   visit              밖에서 사이트로 들어왔다
 *   open               게임이나 글을 열었다
 *   start              게임을 시작했다 / 글을 4분의 1 읽었다
 *   done               게임을 5분 했다 / 글을 끝까지 읽었다
 *   s30 s60 s180 s600  그 게임이나 글을 화면에 띄워 두고 본 시간(초)
 *
 * 게임 페이지:  <script src="/analytics.js" data-game="게임 이름" data-start="#시작버튼" defer></script>
 * data-start 가 없으면 처음 키나 마우스를 누른 때를 시작으로 본다.
 */
(() => {
  const PLAY_SECONDS = 300;
  const tag = document.currentScript;

  /* 예전에 쓰던 Google Analytics 가 남긴 것을 지운다 */
  try { localStorage.removeItem('analytics-consent'); } catch { /* 저장이 막혀 있으면 지울 것도 없다 */ }
  try { sessionStorage.removeItem('analytics-stay'); } catch { /* 위와 같음 */ }
  for (const c of document.cookie.split('; ')) {
    const name = c.split('=')[0];
    if (!name.startsWith('_ga')) continue;
    for (const domain of ['', `; domain=${location.hostname}`]) document.cookie = `${name}=; max-age=0; path=/${domain}`;
  }

  /* 언어판으로 옮겨 온 방문이면 lang.js 가 넘겨준 원래 출처를 쓰고 바로 지운다 */
  let referrer = document.referrer;
  try {
    referrer = sessionStorage.getItem('came-from') ?? referrer;
    sessionStorage.removeItem('came-from');
  } catch { /* 위와 같음 */ }

  // 추적 거부를 켠 방문자와 자동 프로그램은 세지 않는다
  if (navigator.globalPrivacyControl || navigator.doNotTrack === '1' || navigator.webdriver) return;

  const sent = new Set();
  function count(event, from) {
    if (sent.has(event)) return;
    sent.add(event);
    const path = location.pathname.replace(/^\/(en|ja|de)(?=\/)/, ''); // 어느 언어로 해도 같은 게임으로 센다
    const body = JSON.stringify({ event, path, from });
    // 내 컴퓨터에서 확인할 때는 실제 통계에 섞이지 않게 보여 주기만 한다
    if (location.hostname !== 'toodle.page') return console.log('[방문 집계]', body);
    navigator.sendBeacon('https://count.toodle.page/', body);
  }

  let from = '';
  try { from = new URL(referrer).hostname; } catch { /* 출처가 없다 */ }
  const inside = from === location.hostname || from.endsWith('.toodle.page');
  const arrived = performance.getEntriesByType('navigation')[0]?.type === 'navigate'; // 새로고침·뒤로 가기는 빼고
  if (arrived && !inside) count('visit', new URLSearchParams(location.search).get('utm_source') || from);

  const game = tag.dataset.game;
  const article = location.pathname.startsWith('/history-blog/posts/') && document.querySelector('article');
  if (!game && !article) return;
  count('open');

  let seconds = 0;
  let startedAt = null;
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    seconds++;
    if ([30, 60, 180, 600].includes(seconds)) count(`s${seconds}`);
    if (game && startedAt !== null && seconds - startedAt >= PLAY_SECONDS) count('done');
  }, 1000);

  if (game) {
    const start = () => { startedAt ??= seconds; count('start'); };
    if (tag.dataset.start) document.querySelector(tag.dataset.start).addEventListener('click', start);
    else for (const type of ['keydown', 'pointerdown']) addEventListener(type, start);
  } else {
    addEventListener('scroll', () => {
      const box = article.getBoundingClientRect();
      const read = (innerHeight - box.top) / box.height;
      if (read >= 0.25) count('start');
      if (read >= 1) count('done');
    }, { passive: true });
  }
})();
