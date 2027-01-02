import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { collect, decode, encode, problemIn } from '../../scripts/pixel-arts.mjs';
import { exactCells, reduceCells } from '../manage/ui/pixels.js';
import { fakeAccess, fakeGitHub, startAdmin } from './world.mjs';

let gh, access, admin, head;
before(async () => {
  gh = await fakeGitHub(); access = await fakeAccess(); admin = await startAdmin({ gh, access, at: 'manage' });
  head = { 'cf-access-jwt-assertion': await access.ticket(), origin: 'http://admin.toodle.page' };
});
after(async () => { await admin?.close(); gh?.close(); access?.close(); });

const post = async (p, body, headers = head) => { const r = await fetch(admin.url + p, { method: 'POST', headers, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const arts = async () => (await (await fetch(`${admin.url}/api/pixel-arts`, { headers: head })).json()).arts;
const R = '#EF4444'; const G = '#22C55E';
const cells = [null, G, null, R, R, R];
const art = { title: '딸기', width: 3, height: 2, ...encode(cells) };

test('나만 올리고 고치고 내릴 수 있다', async () => {
  const strangers = [
    { origin: head.origin },
    { ...head, 'cf-access-jwt-assertion': await access.ticket({ email: 'other@example.test' }) },
    { ...head, 'cf-access-jwt-assertion': await access.ticket({ forged: true }) },
    { ...head, origin: 'https://toodle.page' },
  ];
  const writes = gh.writes;
  for (const headers of strangers) {
    for (const p of ['/api/pixel-art', '/api/pixel-art-title', '/api/pixel-art-remove'])
      assert.ok([401, 403].includes((await post(p, art, headers)).status), p);
  }
  assert.equal(gh.writes, writes);
});

test('올린 그림이 목록에 나오고, 제목을 고치고, 내릴 수 있다', async () => {
  const start = (await arts()).length;
  const r = await post('/api/pixel-art', { ...art, title: ' 딸기 ', extra: 'x' });
  assert.ok(r.ok, r.error);
  const file = `content/pixel-arts/${r.art.id}.json`;
  const saved = JSON.parse(gh.text(file));
  assert.equal(saved.title, '딸기'); assert.equal(saved.extra, undefined); assert.deepEqual(decode(saved), cells);
  assert.equal((await arts())[0].id, r.art.id);

  gh.beforeMove = () => gh.outside('content/other.txt', '다른 글'); // 다른 커밋이 끼어들어도 잃지 않는다
  assert.ok((await post('/api/pixel-art-title', { id: r.art.id, title: '산딸기' })).ok);
  assert.deepEqual(JSON.parse(gh.text(file)), { ...saved, title: '산딸기' });
  assert.ok(gh.files().has('content/other.txt'));

  assert.ok((await post('/api/pixel-art-remove', { id: r.art.id })).ok);
  assert.equal((await arts()).length, start);
  assert.equal((await post('/api/pixel-art-remove', { id: r.art.id })).status, 409);
  assert.equal((await post('/api/pixel-art-title', { id: r.art.id, title: '또' })).status, 409);
});

test('다른 파일을 건드리거나 잘못된 그림을 올릴 수 없다', async () => {
  const files = new Map(gh.files());
  for (const id of ['../games', 'pub_../../games', '', null]) {
    assert.equal((await post('/api/pixel-art-remove', { id })).status, 400);
    assert.equal((await post('/api/pixel-art-title', { id, title: 'x' })).status, 400);
  }
  for (const bad of [{ title: ' ' }, { title: '가'.repeat(31) }, { width: 4 }, { width: 257 }, { width: 1.5 }, { palette: [] }, { palette: ['red', R] },
    { palette: [G, G] }, { palette: [G, R, '#000000'] }, { rle: '' }, { rle: '-1,0,-1,2*3' }, { rle: '-1,0,-1,1*99999' }, { rle: '<b>' }])
    assert.equal((await post('/api/pixel-art', { ...art, ...bad })).status, 400, JSON.stringify(bad));
  assert.deepEqual(gh.files(), files);
  assert.throws(() => collect([{ name: 'x.json', text: JSON.stringify({ ...art, createdAt: '2027-01-01T00:00:00Z' }) }]));
});

const draw = (width, height, at) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(at(x, y), (y * width + x) * 4);
  return { data, width, height };
};
const rgba = (c) => (c ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(255) : [0, 0, 0, 0]);

test('크게 복사한 픽셀아트는 원래 칸과 색을 그대로 되찾는다', () => {
  for (const scale of [1, 4, 73]) {
    const got = exactCells(draw(5 * scale, 4 * scale, (x, y) => { const X = Math.floor(x / scale) - 1; const Y = Math.floor(y / scale) - 1; return rgba(X >= 0 && X < 3 && Y >= 0 && Y < 2 ? cells[Y * 3 + X] : null); }));
    assert.deepEqual(got, { width: 3, height: 2, cells }, `${scale}배`);
  }
  assert.equal(exactCells(draw(300, 300, (x, y) => [x % 256, y % 256, 0, 255])), null, '사진');
  assert.equal(exactCells(draw(4, 4, () => [0, 0, 0, 0])), null, '빈 그림');
});

test('사진은 정한 색 수 안으로 줄고, 바깥 흰 배경만 비운다', () => {
  const photo = draw(20, 20, (x, y) => (x > 4 && x < 15 && y > 4 && y < 15 ? (x === 9 && y === 9 ? [255, 255, 255, 255] : [x * 12, y * 12, 90, 255]) : [255, 255, 255, 255]));
  const got = reduceCells(photo, 6, true);
  assert.deepEqual([got.width, got.height], [10, 10]);
  assert.ok(got.cells.every(Boolean)); assert.ok(new Set(got.cells).size <= 6);
  assert.equal(problemIn({ title: 'x', width: 10, height: 10, createdAt: '2027-01-01T00:00:00Z', ...encode(got.cells) }), null);
  assert.equal(reduceCells(draw(5, 5, () => [255, 255, 255, 255]), 4, true), null);
});
