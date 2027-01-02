import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import { cardsFor, problemsIn } from '../../scripts/games.mjs';
import { fakeAccess, fakeGitHub, startAdmin } from './world.mjs';

let gh, access, admin, head;
before(async () => {
  gh = await fakeGitHub(); access = await fakeAccess(); admin = await startAdmin({ gh, access, at: 'manage' });
  head = { 'cf-access-jwt-assertion': await access.ticket(), origin: 'http://admin.toodle.page' };
});
after(async () => { await admin?.close(); gh?.close(); access?.close(); });

const LIST = 'content/games.json';
const get = async (p) => (await fetch(admin.url + p, { headers: head })).json();
const send = async (p, body) => { const r = await fetch(admin.url + p, { method: 'POST', headers: head, body }); return { status: r.status, ...(await r.json()) }; };
const post = (p, body) => send(p, JSON.stringify(body));

test('로그인하지 않거나 남의 표로는 들어올 수 없다', async () => {
  for (const ticket of [null, await access.ticket({ email: 'other@example.test' })]) {
    for (const p of ['/', '/api/posts', '/api/games', '/img/marble.webp']) {
      const r = await fetch(admin.url + p, { headers: ticket ? { 'cf-access-jwt-assertion': ticket } : {} });
      assert.ok([401, 403].includes(r.status), p);
    }
  }
  const evil = await fetch(`${admin.url}/api/games`, { method: 'POST', body: '{}', headers: { ...head, origin: 'https://evil.test' } });
  assert.equal(evil.status, 403);
  assert.equal(gh.writes, 0);
});

test('/edit 에서 편집기가 열리고 초고를 저장한다', async () => {
  const page = await (await fetch(`${admin.url}/edit?post=x`, { headers: head })).text();
  assert.doesNotMatch(page, /toodle 관리/);
  const files = [...page.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)];
  assert.ok(files.length);
  for (const [, file] of files) assert.equal((await fetch(admin.url + file, { headers: head })).status, 200, file);
  assert.equal((await fetch(`${admin.url}/edit`)).status, 403);
  const saved = await post('/api/save', { slug: 'from-admin', frontmatter: { title: '시험', draft: true }, html: '<p>글</p>' });
  assert.ok(saved.ok, saved.error);
  assert.equal((await get('/api/post?slug=from-admin')).body, '<p>글</p>');
  assert.equal(gh.writes, 0);
});

test('화면과 게임 사진이 열린다', async () => {
  const page = await (await fetch(admin.url, { headers: head })).text();
  assert.match(page, /toodle 관리/);
  for (const [, file] of page.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) assert.equal((await fetch(admin.url + file, { headers: head })).status, 200, file);
  const r = await fetch(`${admin.url}/img/marble.webp`, { headers: head });
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/webp');
  assert.equal((await get('/api/last-deploy')).state, 'done');
});

test('순서·숨기기·글자를 고치면 커밋 하나로 올라간다', async () => {
  const { games, rev, unlisted } = await get('/api/games');
  assert.deepEqual(unlisted, []);
  const next = [{ ...games[1], name: '새 이름' }, { ...games[0], hidden: true }, ...games.slice(2)];
  const before = gh.head;
  const r = await post('/api/games', { games: next, rev });
  assert.ok(r.ok, r.error);
  assert.deepEqual(gh.commits.get(gh.head).parents, [before]);
  assert.deepEqual(JSON.parse(gh.text(LIST)), next);
  assert.equal((await get('/api/games')).rev, r.rev);
  // 옛 판으로는 덮어쓰지 못한다
  assert.equal((await post('/api/games', { games, rev })).status, 409);
  assert.deepEqual(JSON.parse(gh.text(LIST)), next);
});

test('새 게임 카드를 대표 이미지와 함께 올린다', async () => {
  gh.outside('home/games/new-game/index.html', '<!doctype html>');
  const { games, rev, unlisted } = await get('/api/games');
  assert.deepEqual(unlisted, ['new-game']);
  const webp = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#1f3b38' } }).webp().toBuffer();
  const { src, sha } = await send('/api/game-image', webp);
  const card = { slug: 'new-game', name: '새 게임', line: '설명', image: { src, width: 40, height: 30, alt: '화면' }, facts: [], how: [], hidden: false };

  assert.equal((await post('/api/games', { games: [...games, card], rev })).status, 400, '이미지 sha 없이');
  const r = await post('/api/games', { games: [...games, card], rev, images: { [src]: sha } });
  assert.ok(r.ok, r.error);
  assert.deepEqual(gh.blobs.get(gh.files().get(`home${src}`)), webp);

  const ghost = { ...card, slug: 'no-such-game' };
  assert.match((await post('/api/games', { games: [ghost], rev: r.rev })).error, /게임 파일이 저장소에 없습니다/);
});

test('촬영 정보가 남은 이미지와 사진이 아닌 파일을 막는다', async () => {
  const exif = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#000' } }).withExif({ IFD0: { Copyright: 'x' } }).webp().toBuffer();
  assert.equal((await send('/api/game-image', exif)).status, 400);
  assert.equal((await send('/api/game-image', '<svg/>')).status, 400);
});

test('글을 내리면 초고로 남고, 옛 판으로는 내리지 못한다', async () => {
  const p = (await get('/api/posts')).posts.find((x) => !x.draft);
  const file = `content/posts/${p.slug}.md`;
  const { rev, body } = await get(`/api/post?slug=${encodeURIComponent(p.slug)}`);
  assert.equal((await post('/api/unpublish', { slug: p.slug, rev: `live:${'0'.repeat(40)}` })).status, 409);
  assert.ok(gh.files().has(file));
  const r = await post('/api/unpublish', { slug: p.slug, rev });
  assert.ok(r.ok, r.error);
  assert.ok(!gh.files().has(file));
  const now = await get(`/api/post?slug=${encodeURIComponent(p.slug)}`);
  assert.match(now.rev, /^draft:/); assert.equal(now.body, body.trim()); assert.equal(now.frontmatter.title, p.title);
  assert.equal((await post('/api/unpublish', { slug: p.slug, rev: now.rev })).status, 400);
});

test('카드의 글자는 HTML 로 해석되지 않고, 잘못된 목록은 걸러진다', () => {
  const good = { slug: 'a', name: '<b>"', line: '&', image: { src: '/img/a.webp', width: 1, height: 1, alt: 'x' }, facts: [], how: [], hidden: false };
  assert.deepEqual(problemsIn([good]), []);
  assert.ok(!cardsFor([good]).includes('<b>'));
  assert.equal(cardsFor([{ ...good, hidden: true }]), '');
  for (const bad of [{ slug: '../x' }, { name: ' ' }, { image: { ...good.image, src: 'https://evil.test/a.webp' } }, { facts: [['a', '']] }, { hidden: 'no' }])
    assert.equal(problemsIn([{ ...good, ...bad }]).length, 1, JSON.stringify(bad));
  assert.equal(problemsIn([good, good]).length, 1);
  assert.equal(problemsIn(null).length, 1);
});
