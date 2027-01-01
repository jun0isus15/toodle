/**
 * 방문 통계 (Google Analytics 4).
 *
 * 방문자가 동의하기 전에는 Google 에 아무것도 보내지 않는다.
 * 모든 콘텐츠가 같은 세 단계를 남기므로 나라별·콘텐츠별 퍼널을 하나로 볼 수 있다.
 *
 *   content_open      게임 또는 글을 열었다
 *   content_start     게임을 시작했다 / 글을 4분의 1 읽었다
 *   content_complete  게임을 5분 했다 / 글을 끝까지 읽었다
 *
 * 머문 시간은 화면을 보고 있던 시간만 더하고, 다른 페이지로 옮겨 가도 이어서 잰다.
 *
 *   stay_30s → stay_1m → stay_3m → stay_10m
 *
 * 게임 페이지:  <script src="/analytics.js" data-game="게임 이름" data-start="#시작버튼" defer></script>
 * data-start 가 없으면 처음 키나 마우스를 누른 때를 시작으로 본다.
 */
(() => {
  const ID = 'G-3VB2B6JDSS';
  const KEY = 'analytics-consent'; // 모으는 정보가 늘면 이름을 바꿔 다시 묻는다
  const PLAY_SECONDS = 300;
  const tag = document.currentScript;

  let choice = null;
  try { choice = localStorage.getItem(KEY); } catch { /* 저장이 막혀 있으면 매번 묻는다 */ }
  const save = (v) => { choice = v; try { localStorage.setItem(KEY, v); } catch { /* 위와 같음 */ } };

  /* ---------- 보내기 ---------- */
  const waiting = [];
  let on = false;
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  const track = (name, params) => (on ? gtag('event', name, params) : waiting.push([name, params]));

  function enable() {
    if (on) return;
    on = true;
    // 나이·성별은 광고 쿠키를 허용해야 쌓인다. 맞춤 광고에는 쓰지 않는다
    gtag('consent', 'default', {
      analytics_storage: 'granted', ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'denied',
    });
    gtag('js', new Date());
    gtag('config', ID, { allow_ad_personalization_signals: false });
    waiting.splice(0).forEach(([name, params]) => track(name, params));
    // 내 컴퓨터에서 확인할 때는 실제 통계에 섞이지 않게 보내지 않는다
    if (location.hostname !== 'toodle.page') return;
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
    document.head.append(s);
  }

  /* ---------- 퍼널 ---------- */
  const game = tag.dataset.game;
  const article = location.pathname.startsWith('/history-blog/posts/') && document.querySelector('article');
  let content;
  if (game || article) {
    content = {
      content_type: game ? 'game' : 'post',
      content_name: game || document.querySelector('meta[property="og:title"]').content,
    };
    const sent = new Set();
    const step = (name) => { if (!sent.has(name)) { sent.add(name); track(name, content); } };
    step('content_open');

    if (game) {
      const start = () => {
        if (sent.has('content_start')) return;
        step('content_start');
        let played = 0;
        const timer = setInterval(() => {
          if (document.visibilityState === 'visible' && ++played >= PLAY_SECONDS) {
            clearInterval(timer);
            step('content_complete');
          }
        }, 1000);
      };
      if (tag.dataset.start) document.querySelector(tag.dataset.start).addEventListener('click', start);
      else for (const type of ['keydown', 'pointerdown']) {
        addEventListener(type, (e) => { if (!e.target.closest?.('.ask-stats')) start(); });
      }
    } else {
      addEventListener('scroll', () => {
        const box = article.getBoundingClientRect();
        const read = (innerHeight - box.top) / box.height;
        if (read >= 0.25) step('content_start');
        if (read >= 1) step('content_complete');
      }, { passive: true });
    }
  }

  /* ---------- 머문 시간 ---------- */
  const STAY = { 30: 'stay_30s', 60: 'stay_1m', 180: 'stay_3m', 600: 'stay_10m' };
  const STAY_KEY = 'analytics-stay';
  let stayed = 0;
  try { stayed = Number(sessionStorage.getItem(STAY_KEY)) || 0; } catch { /* 이 페이지부터 잰다 */ }
  setInterval(() => {
    if (document.visibilityState !== 'visible' || choice === 'no') return;
    stayed++;
    if (on) try { sessionStorage.setItem(STAY_KEY, stayed); } catch { /* 위와 같음 */ }
    if (STAY[stayed]) track(STAY[stayed], content ?? {});
  }, 1000);

  /* ---------- 동의 ---------- */
  function ask() {
    const style = document.createElement('style');
    style.textContent = `
      .ask-stats { position: fixed; left: 16px; bottom: 16px; z-index: 9999; box-sizing: border-box;
        width: min(360px, calc(100vw - 32px)); padding: 18px 20px; border-radius: 10px;
        background: #fff; color: #17191c; box-shadow: 0 8px 32px rgb(23 25 28 / .28);
        font: 400 14px/1.6 'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif;
        text-align: left; word-break: keep-all; }
      .ask-stats p { margin: 0; color: inherit; font-size: 14px; }
      .ask-stats a { color: inherit; text-decoration: underline; text-underline-offset: 3px; }
      .ask-stats div { display: flex; gap: 8px; margin-top: 14px; }
      .ask-stats button { flex: 1; padding: 10px 12px; border: 0; border-radius: 6px; cursor: pointer;
        background: #17191c; color: #fff; font: inherit; font-weight: 600; }
      .ask-stats button:focus-visible { outline: 3px solid #9e3a2f; outline-offset: 2px; }`;
    document.head.append(style);
    const box = document.createElement('section');
    box.className = 'ask-stats';
    box.setAttribute('aria-label', '방문 통계 동의');
    box.innerHTML = `<p>어떤 글과 게임을 많이 찾는지 알기 위해 방문 통계를 모아도 될까요? Google 광고 쿠키로 추정한 나이대와 성별도 포함됩니다. 거절해도 똑같이 이용할 수 있고, 만 14세 미만이면 거절을 눌러 주세요. <a href="/privacy/">모으는 정보</a></p>
      <div><button type="button" value="no">거절</button><button type="button" value="yes">동의</button></div>`;
    box.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      save(button.value);
      if (choice === 'yes') enable();
      box.remove();
      document.dispatchEvent(new Event('stats-choice'));
    });
    document.body.append(box);
  }

  if (choice === 'yes') enable();
  else if (choice !== 'no') ask();

  /* ---------- 안내 페이지의 '선택 바꾸기' ---------- */
  const change = document.querySelector('[data-stats-change]');
  if (change) {
    const now = document.querySelector('[data-stats-now]');
    const show = () => {
      now.textContent = { yes: '동의했습니다', no: '거절했습니다' }[choice] ?? '아직 고르지 않았습니다';
      change.hidden = !choice;
    };
    change.addEventListener('click', () => {
      try { localStorage.removeItem(KEY); } catch { /* 지울 것이 없다 */ }
      try { sessionStorage.removeItem(STAY_KEY); } catch { /* 위와 같음 */ }
      for (const c of document.cookie.split('; ')) {
        const name = c.split('=')[0];
        if (!name.startsWith('_ga')) continue;
        for (const domain of ['', `; domain=${location.hostname}`]) document.cookie = `${name}=; max-age=0; path=/${domain}`;
      }
      location.reload();
    });
    document.addEventListener('stats-choice', show);
    show();
  }
})();
