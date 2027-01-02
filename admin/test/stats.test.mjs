import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { fakeAccess, fakeGitHub, startAdmin } from './world.mjs';

const SITE = 'https://toodle.page';
const POST = `/history-blog/posts/${encodeURIComponent('시험-글')}/`;
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 20_0 like Mac OS X) Mobile/15E148 KAKAOTALK 26.1';
const PC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) Safari/605';
const day = (ago) => new Date(Date.now() + 9 * 3600_000 - ago * 86400_000).toISOString().slice(0, 10);

let gh, access, site, manage, counter, head;
before(async () => {
  // 가짜 공개 사이트: 글 하나만 있다
  site = http.createServer((req, res) => {
    const ok = req.url === POST;
    res.writeHead(ok ? 200 : 404); res.end(ok ? '<meta property="og:title" content="시험 &#38; 글">' : '');
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  gh = await fakeGitHub(); access = await fakeAccess();
  manage = await startAdmin({ gh, access, at: 'manage', sql: `
    INSERT INTO hits VALUES ('${day(3)}', 9, 'visit', '', 'JP', 'google.com', 'pc', 5), ('${day(3)}', 9, 'open', '/games/watercraft/', 'JP', '', 'pc', 4),
      ('${day(40)}', 9, 'visit', '', 'JP', 'google.com', 'pc', 100);` });
  counter = await startAdmin({ gh, access, at: 'count', dir: manage.dir, vars: { PAGES: `http://127.0.0.1:${site.address().port}` } });
  head = { 'cf-access-jwt-assertion': await access.ticket() };
});
after(async () => { await counter?.close(); await manage?.close(); site?.close(); gh?.close(); access?.close(); });

const hit = async (body, { origin = SITE, ua = PC } = {}) =>
  (await fetch(counter.url, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { ...(origin && { origin }), 'user-agent': ua } })).status;
const stats = async (q) => (await fetch(`${manage.url}/api/stats?${q}`, { headers: head })).json();
const sum = (rows, k, event) => rows.filter((r) => r.k === k && r.event === event).reduce((n, r) => n + r.n, 0);

test('방문을 세어 관리 화면까지 이어진다', async () => {
  for (const body of [{ event: 'visit', path: '/', from: 'www.google.com' }, { event: 'open', path: POST }, { event: 'open', path: POST }, { event: 'start', path: POST }, { event: 's30', path: POST }])
    assert.equal(await hit(body), 204);
  assert.equal(await hit({ event: 'visit', path: '/', from: '' }, { ua: PHONE }), 204);

  const s = await stats('days=1');
  assert.equal(sum(s.sources, 'google.com', 'visit'), 1);
  assert.equal(sum(s.sources, 'kakaotalk', 'visit'), 1);
  assert.equal(sum(s.devices, 'mobile', 'visit'), 1);
  const path = decodeURIComponent(POST);
  assert.equal(sum(s.paths, path, 'open'), 2); assert.equal(sum(s.paths, path, 'start'), 1); assert.equal(sum(s.paths, path, 's30'), 1);
  assert.equal(s.titles[path], '시험 & 글');
});

test('지어낸 값·다른 사이트·자동 프로그램은 세지 않는다', async () => {
  const before = JSON.stringify(await stats('days=1'));
  const open = { event: 'open', path: POST };
  assert.equal(await hit(open, { origin: 'https://evil.test' }), 403);
  assert.equal(await hit(open, { origin: null }), 403);
  assert.equal((await fetch(counter.url)).status, 405);
  assert.equal(await hit(open, { ua: 'Googlebot/2.1' }), 204);
  for (const bad of ['x', 'null', { event: 'buy', path: POST }, { event: 'open', path: '/games/no-such-game/' }, { event: 'open', path: '/privacy/' },
    { event: 'open', path: '//evil.test/games/a/' }, { event: 'open', path: '/%' }, { event: 'open', path: POST, from: 'x'.repeat(3000) }])
    assert.equal(await hit(bad), 400, JSON.stringify(bad).slice(0, 60));
  assert.equal(JSON.stringify(await stats('days=1')), before);
});

test('기간과 나라로 걸러진다', async () => {
  assert.equal(sum((await stats('days=1')).countries, 'JP', 'visit'), 0);
  assert.equal(sum((await stats('days=7')).countries, 'JP', 'visit'), 5);
  assert.equal(sum((await stats('days=90')).countries, 'JP', 'visit'), 105);
  const jp = await stats('days=7&country=JP');
  assert.deepEqual(jp.paths.filter((r) => r.k), [{ k: '/games/watercraft/', event: 'open', n: 4 }]);
  assert.ok((await stats("days=7&country=' OR 1=1 --")).paths.length === 0);
  assert.ok((await stats('days=9999')).error);
  assert.equal((await fetch(`${manage.url}/api/stats?days=7`)).status, 401);
});

test('한 곳에서 너무 많이 보내면 막는다', async () => {
  const all = await Promise.all(Array.from({ length: 80 }, () => hit({ event: 'visit', path: '/' })));
  assert.ok(all.includes(429));
});

test('메인 페이지에는 최근 7일의 날짜별 방문 수와 나라 수만 나간다', async () => {
  const res = await fetch(`${counter.url}/summary`);
  assert.equal(res.headers.get('access-control-allow-origin'), SITE);
  const s = await res.json();
  assert.deepEqual(Object.keys(s).sort(), ['countries', 'days']);
  assert.equal(s.days.length, 7);
  assert.deepEqual(s.days[3], { day: day(3), n: 5 });
  assert.equal(s.days[2].n, 0);
  assert.ok(s.days.every((d) => Object.keys(d).join() === 'day,n'));
  assert.ok(s.countries >= 1);
});
