import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fakeAccess, fakeGitHub, startAdmin } from './world.mjs';

let gh, access, admin;
before(async () => { gh = await fakeGitHub(); access = await fakeAccess(); admin = await startAdmin({ gh, access }); });
after(async () => { await admin?.close(); gh?.close(); access?.close(); });

const PATHS = ['/', '/index.html', '/icons.json', '/api/posts', '/api/trash', '/images/posts/x/01-a.webp'];
const statuses = (ticket, url = admin.url) =>
  Promise.all(PATHS.map(async (p) => (await fetch(url + p, { headers: ticket ? { 'cf-access-jwt-assertion': ticket } : {} })).status));
const blocked = (list) => list.every((s) => s === 401 || s === 403);

test('편집기 주소에서는 편집기가 열리고 관리 기능은 없다', async () => {
  const headers = { 'cf-access-jwt-assertion': await access.ticket() };
  assert.doesNotMatch(await (await fetch(admin.url, { headers })).text(), /toodle 관리/);
  assert.equal((await fetch(`${admin.url}/api/games`, { headers })).status, 404);
});

test('본인은 들어간다', async () => {
  const s = await statuses(await access.ticket());
  assert.deepEqual(s.slice(0, 1).concat(s.slice(2, 5)), [200, 200, 200, 200]);
  assert.equal((await statuses(await access.ticket({ email: 'ME@Example.test' })))[3], 200);
});

for (const [name, make] of [
  ['표 없음', () => null],
  ['엉터리 표', () => 'a.b.c'],
  ['다른 사람 이메일', () => access.ticket({ email: 'other@example.test' })],
  ['내 이메일로 끝나는 다른 주소', () => access.ticket({ email: 'not-me@example.test' })],
  ['이메일 없는 표', () => access.ticket({ email: null })],
  ['위조한 서명', () => access.ticket({ forged: true })],
  ['만료된 표', () => access.ticket({ exp: Math.floor(Date.now() / 1000) - 60 })],
  ['다른 앱의 표', () => access.ticket({ aud: 'another-app' })],
  ['다른 팀의 표', () => access.ticket({ iss: 'https://evil.cloudflareaccess.com' })],
]) {
  test(`막는다: ${name}`, async () => assert.ok(blocked(await statuses(await make()))));
}

test('서명 없는 표(alg none)와 쿠키만 든 요청을 막는다', async () => {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const none = `${b({ alg: 'none' })}.${b({ email: 'me@example.test', aud: ['test-aud'], iss: access.issuer, exp: 9e9 })}.`;
  assert.ok(blocked(await statuses(none)));
  const r = await fetch(`${admin.url}/api/posts`, { headers: { cookie: `CF_Authorization=${await access.ticket()}` } });
  assert.equal(r.status, 401);
});

test('다른 사이트에서 온 쓰기 요청을 막는다', async () => {
  const head = { 'cf-access-jwt-assertion': await access.ticket() };
  for (const origin of ['https://evil.test', 'https://toodle.page', 'null', undefined]) {
    const r = await fetch(`${admin.url}/api/save`, { method: 'POST', body: '{}', headers: { ...head, ...(origin && { origin }) } });
    assert.equal(r.status, 403, String(origin));
  }
});

test('설정이 하나라도 비면 본인도 못 들어간다', async () => {
  const worlds = await Promise.all(['TEAM_DOMAIN', 'POLICY_AUD', 'ALLOWED_EMAIL'].map((k) => startAdmin({ gh, access, omit: [k] })));
  try {
    const ticket = await access.ticket();
    for (const w of worlds) assert.ok(blocked(await statuses(ticket, w.url)));
  } finally { await Promise.all(worlds.map((w) => w.close())); }
});

test('보안 머리말이 붙는다', async () => {
  for (const h of [{}, { 'cf-access-jwt-assertion': await access.ticket() }]) {
    const r = await fetch(admin.url, { headers: h });
    assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.match(r.headers.get('x-robots-tag'), /noindex/);
  }
  assert.equal(gh.writes, 0);
});
