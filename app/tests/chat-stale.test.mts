import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isChatStale } from '../src/agent/history.ts';

const at = (y: number, mo: number, d: number, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();

test('같은 날이고 오래 안 지났으면 이어 간다', () => {
  assert.equal(isChatStale(at(2026, 12, 8, 12), at(2026, 12, 8, 13)), false);
  assert.equal(isChatStale(at(2026, 12, 8, 9), at(2026, 12, 8, 14, 59)), false);
});

test('다음 날이면 시간이 얼마 안 지나도 새 대화 (점심 기록 후 다음날 음료 요청)', () => {
  assert.equal(isChatStale(at(2026, 12, 7, 12), at(2026, 12, 8, 12)), true);
  assert.equal(isChatStale(at(2026, 12, 7, 23, 50), at(2026, 12, 8, 0, 10)), true);
});

test('같은 날이어도 6시간 이상 지나면 새 대화', () => {
  assert.equal(isChatStale(at(2026, 12, 8, 6), at(2026, 12, 8, 12)), true);
  assert.equal(isChatStale(at(2026, 12, 8, 6, 1), at(2026, 12, 8, 12)), false);
});

test('시각을 모르는 옛 데이터·잘못된 값은 이어 가지 않는다', () => {
  assert.equal(isChatStale(null, Date.now()), true);
  assert.equal(isChatStale(undefined, Date.now()), true);
  assert.equal(isChatStale(NaN, Date.now()), true);
  assert.equal(isChatStale(Number(''), Date.now()), true);
  assert.equal(isChatStale(at(2027, 1, 1), at(2026, 12, 8)), true); // 미래 시각(시계 오류)
});
