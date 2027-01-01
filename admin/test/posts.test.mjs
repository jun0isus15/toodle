import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import matter from 'gray-matter';
import sharp from 'sharp';
import { fakeAccess, fakeGitHub, startAdmin } from './world.mjs';

let gh, access, admin, head;
before(async () => {
  gh = await fakeGitHub(); access = await fakeAccess(); admin = await startAdmin({ gh, access });
  head = { 'cf-access-jwt-assertion': await access.ticket(), origin: 'http://writer.toodle.page' };
});
after(async () => { await admin?.close(); gh?.close(); access?.close(); });

const get = async (p) => (await fetch(admin.url + p, { headers: head })).json();
const post = async (p, body) => { const r = await fetch(admin.url + p, { method: 'POST', headers: head, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
const fm = (o = {}) => ({ kind: '유산', title: '시험 글', date: '2026-12-31', category: '답사기', heritage: [{ name: '시험탑' }], draft: true, ...o });
const file = (slug) => `content/posts/${slug}.md`;
const open = (slug) => get(`/api/post?slug=${encodeURIComponent(slug)}`);
const listed = async (slug) => (await get('/api/posts')).posts.filter((p) => p.slug === slug);
const upload = async (slug, name, body) => {
  const r = await fetch(`${admin.url}/api/upload`, { method: 'POST', body, headers: { ...head, 'x-slug': encodeURIComponent(slug), 'x-filename': encodeURIComponent(name) } });
  return { status: r.status, ...(await r.json()) };
};
const picture = (o = {}) => sharp({ create: { width: 40, height: 30, channels: 3, background: '#9e3a2f', ...o } });

test('초고는 GitHub 에 닿지 않는다', async () => {
  const before = gh.writes;
  const a = await post('/api/save', { slug: '초고 하나', frontmatter: fm(), html: '<p>비밀</p>' });
  assert.ok(a.ok); assert.equal(a.slug, '초고-하나'); assert.equal(a.where, 'draft');
  const b = await post('/api/save', { slug: a.slug, frontmatter: fm({ title: '고침' }), html: '<p>비밀 2</p>', rev: a.rev });
  assert.ok(b.ok);
  const o = await open(a.slug);
  assert.equal(o.body, '<p>비밀 2</p>'); assert.equal(o.frontmatter.title, '고침');
  assert.equal((await listed(a.slug))[0].draft, true);
  assert.equal(gh.writes, before);
  // 옛 판으로 저장하면 덮어쓰지 않는다
  assert.equal((await post('/api/save', { slug: a.slug, frontmatter: fm(), html: '<p>x</p>', rev: a.rev })).status, 409);
  // 같은 이름의 새 글도 막는다
  assert.equal((await post('/api/save', { slug: a.slug, frontmatter: fm(), html: '<p>x</p>' })).status, 409);
  assert.equal((await open(a.slug)).body, '<p>비밀 2</p>');
});

test('사진이 든 초고를 공개하면 커밋 하나로 올라간다', async () => {
  const slug = '사진-글(시험)&';
  const webp = await picture().webp().toBuffer();
  const up = await Promise.all([upload(slug, '내 사진.JPG', webp), upload(slug, '둘째.png', await picture().jpeg().toBuffer())]);
  assert.ok(up.every((u) => u.ok), JSON.stringify(up));
  assert.notEqual(up[0].src, up[1].src);
  const img = (s) => `<figure><img src="${s.replace(/&/g, '&amp;')}" alt=""><figcaption></figcaption></figure>`;
  const html = `<p>본문</p>${img(up[0].src)}`;
  const body = fm({ draft: false, cover: up[1].src });

  const d = await post('/api/save', { slug, frontmatter: { ...body, draft: true }, html });
  assert.ok(![...gh.files().keys()].some((k) => k.includes('사진-글')));
  const seen = await fetch(admin.url + encodeURI(up[0].src), { headers: head });
  assert.deepEqual(Buffer.from(await seen.arrayBuffer()), webp);

  // 사진을 먼저 보내지 않으면 공개되지 않는다
  assert.equal((await post('/api/save', { slug, frontmatter: body, html, rev: d.rev })).status, 400);
  for (const u of up) assert.ok((await post('/api/stage', { src: u.src })).ok);
  const start = gh.head;
  const p = await post('/api/save', { slug, frontmatter: body, html, rev: d.rev });
  assert.ok(p.ok, JSON.stringify(p));
  assert.deepEqual(gh.commits.get(gh.head).parents, [start]);
  assert.match(gh.commits.get(gh.head).author.email, /@users\.noreply\.github\.com$/);
  assert.ok(up.every((u) => gh.files().has(`public${u.src}`)));
  const saved = matter(gh.text(file(slug)));
  assert.equal(saved.data.title, '시험 글'); assert.equal(saved.data.draft, false); assert.equal(saved.content.trim(), html);
  assert.equal((await listed(slug)).length, 1); assert.equal((await listed(slug))[0].draft, false);
  assert.equal(p.rev, (await open(slug)).rev);
  // 공개된 뒤에는 GitHub 에서 사진이 나온다
  assert.equal((await fetch(admin.url + encodeURI(up[0].src), { headers: head })).status, 200);
  assert.equal((await get(`/api/deploy?sha=${p.commit}`)).state, 'done');
});

test('실제 글을 열어 그대로 저장해도 내용이 변하지 않는다', async () => {
  const slug = (await get('/api/posts')).posts.find((p) => p.title.startsWith('리움')).slug;
  const before = matter(gh.text(file(slug)), {});
  const o = await open(slug);
  const r = await post('/api/save', { slug, frontmatter: o.frontmatter, html: o.body, rev: o.rev });
  assert.ok(r.ok, JSON.stringify(r));
  const now = matter(gh.text(file(slug)), {});
  assert.deepEqual(now.data, before.data); assert.equal(now.content.trim(), before.content.trim());
});

test('없는 사진이 든 글은 공개되지 않는다', async () => {
  const start = gh.head;
  const r = await post('/api/save', { slug: '깨진-사진', frontmatter: fm({ draft: false }), html: '<img src="/images/posts/none/01.webp">' });
  assert.equal(r.status, 400); assert.equal(gh.head, start);
});

test('다른 곳에서 바뀐 공개 글을 덮어쓰지 않는다', async () => {
  const p = await post('/api/save', { slug: '겹침', frontmatter: fm({ draft: false }), html: '<p>1</p>' });
  gh.outside(file('겹침'), '---\ntitle: 남이 고침\n---\n<p>2</p>');
  assert.equal((await post('/api/save', { slug: '겹침', frontmatter: fm({ draft: false }), html: '<p>3</p>', rev: p.rev })).status, 409);
  assert.equal((await post('/api/delete', { slug: '겹침', rev: p.rev })).status, 409);
  assert.match(gh.text(file('겹침')), /남이 고침/);
});

test('올리는 순간 다른 커밋이 끼어들면 둘 다 살린다', async () => {
  gh.beforeMove = () => gh.outside('home/index.html', 'other');
  const r = await post('/api/save', { slug: '끼어듦', frontmatter: fm({ draft: false }), html: '<p>a</p>' });
  assert.ok(r.ok); assert.equal(gh.text('home/index.html'), 'other'); assert.ok(gh.files().has(file('끼어듦')));
  // 같은 글에 끼어들면 멈춘다
  gh.beforeMove = () => gh.outside(file('끼어듦'), '남의 것');
  assert.equal((await post('/api/save', { slug: '끼어듦', frontmatter: fm({ draft: false }), html: '<p>b</p>', rev: r.rev })).status, 409);
  assert.equal(gh.text(file('끼어듦')), '남의 것');
});

test('공개 글 → 초고 → 휴지통 → 되살리기', async () => {
  const p = await post('/api/save', { slug: '오르내림', frontmatter: fm({ draft: false }), html: '<p>본문</p>' });
  assert.equal((await post('/api/save', { slug: '오르내림', frontmatter: fm(), html: '<p>본문</p>', rev: p.rev })).status, 400);
  const d = await post('/api/save', { slug: '오르내림', frontmatter: fm(), html: '<p>본문</p>', rev: p.rev, unpublish: true });
  assert.ok(d.ok && d.commit); assert.ok(!gh.files().has(file('오르내림')));
  assert.equal((await post('/api/delete', { slug: '오르내림', rev: 'draft:old' })).status, 409);
  assert.ok((await post('/api/delete', { slug: '오르내림', rev: d.rev })).ok);
  assert.equal((await listed('오르내림')).length, 0);
  const t = (await get('/api/trash')).posts.find((x) => x.slug === '오르내림');
  assert.ok((await post('/api/restore', { id: t.id })).ok);
  const o = await open('오르내림');
  assert.equal(o.body, '<p>본문</p>'); assert.equal(o.frontmatter.draft, true);

  // 공개 글을 바로 내려도 휴지통에 남는다
  const q = await post('/api/save', { slug: '바로내림', frontmatter: fm({ draft: false }), html: '<p>남아라</p>' });
  assert.ok((await post('/api/delete', { slug: '바로내림', rev: q.rev })).commit); assert.ok(!gh.files().has(file('바로내림')));
  const u = (await get('/api/trash')).posts.find((x) => x.slug === '바로내림');
  await post('/api/restore', { id: u.id });
  assert.equal((await open('바로내림')).body, '<p>남아라</p>');
});

test('경로를 벗어나는 이름을 쓸 수 없다', async () => {
  const r = await post('/api/save', { slug: '../../home/index', frontmatter: fm({ draft: false }), html: '<p>x</p>' });
  assert.ok(r.ok); assert.ok([...gh.files().keys()].every((k) => !k.includes('..')));
  assert.equal(r.slug.includes('/'), false);
  assert.equal((await fetch(`${admin.url}/images/..%2f..%2fpackage.json`, { headers: head })).status, 404);
});

test('너무 크거나 사진이 아닌 파일을 거절한다', async () => {
  assert.equal((await upload('x', 'a.webp', Buffer.from('<script>alert(1)</script>'))).status, 400);
  assert.equal((await upload('x', 'a.webp', Buffer.alloc(1_500_000))).status, 400);
});

test('한도에 가까운 사진도 올리고 공개할 수 있다', async () => {
  const noise = Buffer.from(Uint8Array.from({ length: 1250 * 1000 * 3 }, () => Math.random() * 256));
  const big = await sharp(noise, { raw: { width: 1250, height: 1000, channels: 3 } }).jpeg({ quality: 96 }).toBuffer();
  assert.ok(big.length > 1_200_000 && big.length < 1_450_000, `크기 ${big.length}`);
  const u = await upload('큰사진', 'big.jpg', big);
  assert.ok(u.ok, JSON.stringify(u)); assert.ok((await post('/api/stage', { src: u.src })).ok);
  const r = await post('/api/save', { slug: '큰사진', frontmatter: fm({ draft: false }), html: `<img src="${u.src}">` });
  assert.ok(r.ok, JSON.stringify(r));
});
