/** 메인 페이지: 자동으로 좌우로 넘어가는 첫 화면 사진과 방문 요약 그래프 */
const slides = document.querySelector('.slides');
const photos = [...slides.querySelectorAll('img')];
const play = document.querySelector('[data-play]');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let step = 1; // 오른쪽 끝까지 가면 왼쪽으로 되돌아온다
let timer;

const at = () => Math.round(slides.scrollLeft / slides.clientWidth);
function go(to) {
  const n = Math.min(photos.length - 1, Math.max(0, to));
  for (const i of [n, n + step]) if (photos[i]) photos[i].loading = 'eager'; // 다음 사진을 미리 받아 둔다
  slides.scrollTo({ left: n * slides.clientWidth, behavior: calm ? 'instant' : 'smooth' });
}
function next() {
  if (document.hidden || slides.getBoundingClientRect().bottom < 0) return;
  if (!photos[at() + step]) step = -step;
  go(at() + step);
}
function run(on) {
  clearInterval(timer);
  if (on) timer = setInterval(next, 5000);
  play.setAttribute('aria-pressed', String(!on));
}
play.addEventListener('click', () => run(play.getAttribute('aria-pressed') === 'true'));
for (const b of document.querySelectorAll('[data-go]')) b.addEventListener('click', () => { run(false); step = Number(b.dataset.go); go((at() + step + photos.length) % photos.length); });
for (const type of ['pointerdown', 'wheel', 'keydown']) slides.addEventListener(type, (e) => { if (type !== 'wheel' || Math.abs(e.deltaX) > Math.abs(e.deltaY)) if (e.key !== 'Tab') run(false); }, { passive: true }); // 직접 넘기면 자동은 멈춘다
addEventListener('resize', () => slides.scrollTo({ left: at() * slides.clientWidth, behavior: 'instant' }));
document.querySelector('.turn').hidden = false;
photos[1].loading = 'eager';
run(!calm);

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
