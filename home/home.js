/** 메인 페이지: 스크롤하면 한강 야경으로 바뀌는 첫 화면과 방문 요약 그래프 */
const scene = document.querySelector('.scene');
const hero = scene.firstElementChild;
scene.classList.add('pin');
const turn = () => {
  const p = Math.min(1, Math.max(0, scrollY / (scene.offsetHeight - hero.offsetHeight)));
  const night = Math.min(1, Math.max(0, (p - 0.1) / 0.6)); // 다 바뀐 뒤 잠깐 머문다
  hero.style.setProperty('--night', night);
  hero.classList.toggle('dark', night > 0.45);
};
addEventListener('scroll', turn, { passive: true });
addEventListener('resize', turn);
turn();

// 합친 숫자만 받는다. 받지 못하면 그래프 자리를 숨긴 채로 둔다. 내 컴퓨터에서는 dist/summary.json 을 본다.
fetch(location.hostname === 'toodle.page' ? 'https://count.toodle.page/summary' : '/summary.json')
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
  .then(({ days, countries }) => {
    const total = days.reduce((n, d) => n + d.n, 0);
    if (!total) return;
    const lang = document.documentElement.lang;
    const box = document.querySelector('.count');
    const top = Math.max(...days.map((d) => d.n));
    const date = new Intl.DateTimeFormat(lang, { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
    box.querySelector('#visits').textContent = total.toLocaleString(lang);
    box.querySelector('#countries').textContent = countries.toLocaleString(lang);
    box.querySelector('ol').append(...days.map(({ day, n }) => {
      const li = document.createElement('li');
      const bar = Object.assign(document.createElement('i'), { style: `height:${(n / top) * 96}px` });
      li.append(Object.assign(document.createElement('time'), { dateTime: day, textContent: date.format(new Date(day)) }), bar, Object.assign(document.createElement('b'), { textContent: n.toLocaleString(lang) }));
      return li;
    }));
    box.hidden = false;
  })
  .catch((e) => console.warn('방문 요약을 읽지 못함:', e.message));
