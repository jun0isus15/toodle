import assert from 'node:assert/strict';
import { newer, range, today } from './events.mjs';
assert.deepEqual(range('2026-12-18~2027-03-31'), ['2026-12-18', '2027-03-31']);
assert.deepEqual(range("'26.11.3.~'27.3.28."), ['2026-11-03', '2027-03-28']);
assert.deepEqual(range('2026-10-30 ~ 11-01'), ['2026-10-30', '2026-11-01']);
assert.deepEqual(range('2026. 10. 2.(금)~11. 8.(일)'), ['2026-10-02', '2026-11-08']);
assert.equal(range('1월 6일(월) 10시 부터'), null);
assert.equal(range('2024.5.17. ~ 2023.5.27.'), null);
assert.equal(today(new Date('2027-01-01T16:00:00Z')), '2027-01-02');
assert.deepEqual(newer({ a: { asOf: '2027-01-02' }, b: { asOf: '2027-01-05' }, c: { asOf: null } }, { a: { asOf: '2027-01-04' }, b: { asOf: '2027-01-03' }, c: { asOf: '2027-01-01' } }), {
  a: { asOf: '2027-01-04' }, b: { asOf: '2027-01-05' }, c: { asOf: '2027-01-01' },
});
assert.deepEqual(newer({ a: { asOf: '2027-01-02' } }, undefined), { a: { asOf: '2027-01-02' } });
console.log('✅ 날짜 읽기와 최근 일정 고르기 정상');
