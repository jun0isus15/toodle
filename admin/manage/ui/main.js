import { shrinkPhoto } from '../../../studio/photo.js';
import { problemsIn } from '../../../scripts/games.mjs';

const SITE = 'https://toodle.page';
const WRITER = 'https://writer.toodle.page';
const main = document.querySelector('main');
const notice = document.querySelector('#notice');

/** 글자는 언제나 글자로만 넣는다. HTML 로 해석되는 길을 만들지 않는다. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== false));
  return el;
}

function say(msg, bad = false) {
  notice.textContent = msg;
  notice.className = bad ? 'bad' : '';
  notice.hidden = !msg;
}

async function api(path, body) {
  let res;
  try {
    const raw = body instanceof Blob;
    res = await fetch(path, body === undefined ? undefined : { method: 'POST', body: raw ? body : JSON.stringify(body) });
  } catch { /* 아래에서 함께 알린다 */ }
  if (!res || res.status === 401 || !res.headers.get('content-type')?.includes('json'))
    throw new Error('로그인이 끝났거나 인터넷이 끊겼습니다. 이 탭은 그대로 두고, 새 탭에서 관리 화면에 로그인한 뒤 다시 시도해 주세요.');
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data;
}

/** 누른 단추를 잠그고, 실패하면 이유를 알린다. */
const run = (fn) => async (e) => {
  const button = e.currentTarget;
  button.disabled = true;
  try { await fn(); } catch (err) { say(err.message, true); } finally { button.disabled = false; }
};

const when = (iso) => new Date(iso).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const pages = {};

let watching = 0;
async function watch(sha, what) {
  const mine = ++watching;
  say(`${what} 사이트에 반영하는 중입니다.`);
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 6000));
    if (mine !== watching) return;
    const d = await api(`/api/deploy?sha=${sha}`).catch(() => ({}));
    if (mine !== watching) return;
    if (d.state === 'done') return say(`${what} 사이트에 반영됐습니다.`);
    if (d.state === 'failed') return say(`${what} 그런데 사이트 반영에 실패했습니다. 기존 사이트는 그대로입니다.`, true);
  }
  say(`${what} 반영이 끝났는지는 확인하지 못했습니다. 잠시 뒤 사이트를 열어 보세요.`);
}

/* ---------- 홈 ---------- */
const DEPLOY = { done: '정상', running: '반영하는 중', failed: '실패', waiting: '기록 없음' };

pages.home = async () => {
  const [{ posts }, { games }, deploy] = await Promise.all([api('/api/posts'), api('/api/games'), api('/api/last-deploy')]);
  const live = posts.filter((p) => !p.draft);
  const shown = games.filter((g) => !g.hidden);
  return [
    h('h1', {}, '홈'),
    h('dl', { className: 'sums' },
      h('div', {}, h('dt', {}, '공개 글'), h('dd', {}, `${live.length}편`), h('p', {}, `초고 ${posts.length - live.length}편`)),
      h('div', {}, h('dt', {}, '공개 게임'), h('dd', {}, `${shown.length}개`), h('p', {}, `숨긴 게임 ${games.length - shown.length}개`)),
      h('div', { className: deploy.state === 'failed' ? 'bad' : '' },
        h('dt', {}, '사이트 반영'), h('dd', {}, DEPLOY[deploy.state]),
        h('p', {}, deploy.at ? `${when(deploy.at)}, ` : '', deploy.title ?? '', deploy.state === 'failed' ? h('a', { href: deploy.url, target: '_blank', rel: 'noopener' }, ' 이유 보기') : null))),
    h('section', {},
      h('div', { className: 'head' }, h('h2', {}, '최근 글'), h('a', { className: 'btn red', href: WRITER, target: '_blank', rel: 'noopener' }, '새 글 쓰기')),
      h('ul', { className: 'rows' }, posts.slice(0, 5).map(postRow))),
    h('section', {},
      h('div', { className: 'head' }, h('h2', {}, '게임'), h('a', { className: 'btn', href: '#games' }, '게임 관리')),
      h('ul', { className: 'rows' }, games.map((g) => h('li', {},
        h('img', { src: g.image.src, alt: '' }),
        h('div', { className: 'what' }, h('b', {}, g.name), h('span', {}, g.line)),
        h('span', { className: g.hidden ? 'tag' : 'tag live' }, g.hidden ? '숨김' : '공개'))))),
  ];
};

/* ---------- 글 ---------- */
const postRow = (p) => h('li', {},
  h('div', { className: 'what' }, h('b', {}, p.title), h('span', {}, [p.kind, p.category, p.date].filter(Boolean).join(' · '))),
  h('span', { className: p.draft ? 'tag' : 'tag live' }, p.draft ? '초고' : '공개'),
  h('a', { className: 'btn', href: `${WRITER}/?post=${encodeURIComponent(p.slug)}`, target: '_blank', rel: 'noopener', 'aria-label': `${p.title} 편집` }, '편집'),
  !p.draft && location.hash === '#posts' && h('button', { className: 'btn', 'aria-label': `${p.title} 내리기`, onclick: run(() => unpublish(p)) }, '내리기'));

async function unpublish(p) {
  if (!confirm(`"${p.title}" 글을 사이트에서 내릴까요?\n\n지워지지 않고 초고로 보관됩니다. 편집기에서 다시 공개할 수 있습니다.`)) return;
  const { rev } = await api(`/api/post?slug=${encodeURIComponent(p.slug)}`);
  const r = await api('/api/unpublish', { slug: p.slug, rev });
  watch(r.commit, '글을 내렸습니다.');
  await show();
}

pages.posts = async () => {
  const { posts } = await api('/api/posts');
  const list = h('ul', { className: 'rows' });
  const find = h('input', { type: 'search', placeholder: '제목으로 찾기', 'aria-label': '제목으로 찾기', oninput: () => draw() });
  const pick = h('select', { 'aria-label': '공개 상태', onchange: () => draw() },
    h('option', { value: '' }, `전체 ${posts.length}`),
    h('option', { value: 'live' }, `공개 ${posts.filter((p) => !p.draft).length}`),
    h('option', { value: 'draft' }, `초고 ${posts.filter((p) => p.draft).length}`));
  const draw = () => {
    const hit = posts.filter((p) => p.title.toLowerCase().includes(find.value.trim().toLowerCase()) && (!pick.value || (pick.value === 'draft') === p.draft));
    list.replaceChildren(...(hit.length ? hit.map(postRow) : [h('li', { className: 'none' }, '조건에 맞는 글이 없습니다.')]));
  };
  draw();
  return [
    h('div', { className: 'head' }, h('h1', {}, '글'), h('a', { className: 'btn red', href: WRITER, target: '_blank', rel: 'noopener' }, '새 글 쓰기')),
    h('div', { className: 'tools' }, find, pick),
    list,
  ];
};

/* ---------- 게임 ---------- */
let draft = null; // { games, unlisted, rev, images, saved } — 저장 전 고친 내용. 다른 화면에 다녀와도 남는다.
const changed = () => draft !== null && JSON.stringify(draft.games) !== draft.saved;
addEventListener('beforeunload', (e) => { if (changed()) e.preventDefault(); });

const previews = new Map(); // 아직 올리지 않은 이미지의 화면용 주소
const picture = (g) => previews.get(g.image.src) ?? g.image.src;

function field(label, value, set, props = {}) {
  return h('label', {}, h('span', {}, label), h('input', { value, oninput: (e) => { set(e.target.value); mark(); }, ...props }));
}

/** 두 칸짜리 줄 목록 (특징, 게임 방법). */
function pairs(title, rows, names, redraw) {
  return h('fieldset', {}, h('legend', {}, title),
    rows.map((row, i) => h('div', { className: 'pair' },
      names.map((n, c) => h('input', { value: row[c], placeholder: n, 'aria-label': `${title} ${i + 1}번째 ${n}`, oninput: (e) => { row[c] = e.target.value; mark(); } })),
      h('button', { type: 'button', className: 'btn', 'aria-label': `${title} ${i + 1}번째 줄 지우기`, onclick: () => { rows.splice(i, 1); redraw(); } }, '지우기'))),
    rows.length < 12 && h('button', { type: 'button', className: 'btn', onclick: () => { rows.push(['', '']); redraw(); } }, '줄 추가'));
}

let bar;
function mark() {
  if (!bar) return;
  bar.hidden = !changed();
}

const open = new Set();
function gameItem(g, i, redraw) {
  const move = (by) => { draft.games.splice(i + by, 0, draft.games.splice(i, 1)[0]); redraw(); };
  const choose = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    say('이미지를 준비하는 중입니다.');
    try {
      const { blob, width, height } = await shrinkPhoto(file);
      const { src, sha } = await api('/api/game-image', blob);
      draft.images[src] = sha;
      previews.set(src, URL.createObjectURL(blob));
      Object.assign(g.image, { src, width, height });
      say('');
      redraw();
    } catch (err) { say(err.message, true); }
  };
  return h('li', { className: 'game' },
    h('div', { className: 'row' },
      picture(g) ? h('img', { src: picture(g), alt: '' }) : h('div', { className: 'noimg' }, '이미지 없음'),
      h('div', { className: 'what' }, h('b', {}, g.name || '이름 없는 게임'), h('span', {}, g.line || '설명이 없습니다')),
      h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: !g.hidden, onchange: (e) => { g.hidden = !e.target.checked; mark(); } }), '목록에 보이기'),
      h('div', { className: 'move' },
        h('button', { type: 'button', className: 'btn', disabled: i === 0, 'aria-label': `${g.name} 위로`, onclick: () => move(-1) }, '위로'),
        h('button', { type: 'button', className: 'btn', disabled: i === draft.games.length - 1, 'aria-label': `${g.name} 아래로`, onclick: () => move(1) }, '아래로'))),
    h('details', { open: open.has(g.slug), ontoggle: (e) => (e.target.open ? open.add(g.slug) : open.delete(g.slug)) },
      h('summary', {}, '내용 고치기'),
      h('div', { className: 'form' },
        field('이름', g.name, (v) => (g.name = v), { maxLength: 40 }),
        field('한 줄 설명', g.line, (v) => (g.line = v), { maxLength: 80 }),
        h('label', {}, h('span', {}, '대표 이미지'), h('input', { type: 'file', accept: 'image/*', onchange: choose })),
        field('이미지 설명 (화면을 못 보는 사람에게 읽어 줍니다)', g.image.alt, (v) => (g.image.alt = v), { maxLength: 120 }),
        pairs('특징', g.facts, ['이름', '값'], redraw),
        pairs('게임 방법', g.how, ['조작이나 상황', '설명'], redraw),
        h('p', { className: 'addr' }, '게임 주소: ', h('a', { href: `${SITE}/games/${g.slug}/`, target: '_blank', rel: 'noopener' }, `toodle.page/games/${g.slug}/`)))));
}

pages.games = async () => {
  if (!changed()) {
    const r = await api('/api/games');
    draft = { ...r, images: {}, saved: JSON.stringify(r.games) };
  }
  const list = h('ul', { className: 'rows games' });
  const add = h('div', { className: 'add' });

  const save = async () => {
    const problems = problemsIn(draft.games);
    if (problems.length) throw new Error(problems.join('\n'));
    if (!confirm('고친 게임 목록을 사이트에 반영할까요?')) return;
    const sent = JSON.stringify(draft.games);
    const r = await api('/api/games', { games: JSON.parse(sent), rev: draft.rev, images: draft.images });
    Object.assign(draft, { rev: r.rev, saved: sent });
    mark();
    watch(r.commit, '게임 목록을 저장했습니다.');
  };
  bar = h('div', { className: 'save' },
    h('p', {}, '저장하지 않은 변경이 있습니다.'),
    h('button', { className: 'btn', onclick: () => { if (confirm('고친 내용을 버리고 처음으로 되돌릴까요?')) { draft = null; say(''); show(); } } }, '되돌리기'),
    h('button', { className: 'btn red', onclick: run(save) }, '사이트에 반영'));

  const redraw = () => {
    list.replaceChildren(...draft.games.map((g, i) => gameItem(g, i, redraw)));
    const left = draft.unlisted.filter((s) => !draft.games.some((g) => g.slug === s));
    add.replaceChildren(...(left.length
      ? left.map((slug) => h('button', { className: 'btn', onclick: () => {
          draft.games.push({ slug, name: '', line: '', image: { src: '', width: 0, height: 0, alt: '' }, facts: [], how: [], hidden: false });
          open.add(slug);
          redraw();
        } }, `${slug} 카드 만들기`))
      : [h('p', {}, '목록에 없는 게임 파일이 없습니다. 저장소의 home/games/게임이름/ 에 게임을 올리면 여기에서 카드를 만들 수 있습니다.')]));
    mark();
  };
  redraw();

  return [
    h('h1', {}, '게임'),
    h('p', { className: 'lead' }, '위에 있는 게임이 사이트에서도 먼저 나옵니다. 숨긴 게임은 목록에서만 빠지고, 주소를 아는 사람은 계속 할 수 있습니다.'),
    list,
    h('section', {}, h('h2', {}, '새 게임 카드'), add),
    bar,
  ];
};

/* ---------- 화면 바꾸기 ---------- */
let turn = 0;
async function show() {
  const mine = ++turn;
  const name = pages[location.hash.slice(1)] ? location.hash.slice(1) : 'home';
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === `#${name}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  main.setAttribute('aria-busy', 'true');
  let view;
  try {
    view = await pages[name]();
  } catch (err) {
    view = [h('p', { className: 'fail' }, err.message), h('button', { className: 'btn', onclick: show }, '다시 불러오기')];
  }
  if (mine !== turn) return;
  main.replaceChildren(...view);
  main.removeAttribute('aria-busy');
}
addEventListener('hashchange', () => { if (notice.className === 'bad') say(''); scrollTo(0, 0); show(); });
main.append(h('p', { className: 'lead' }, '불러오는 중입니다.'));
show();
