import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEFAULT_POLICY, isQuietAt, parsePolicy } from '../src/wakeword/policyPure.ts';

test('쉬는 시간: 자정을 넘는 구간', () => {
  const [a, b] = [23 * 60, 7 * 60];
  assert.equal(isQuietAt(23 * 60, a, b), true);
  assert.equal(isQuietAt(2 * 60, a, b), true);
  assert.equal(isQuietAt(7 * 60 - 1, a, b), true);
  assert.equal(isQuietAt(7 * 60, a, b), false);
  assert.equal(isQuietAt(12 * 60, a, b), false);
});

test('쉬는 시간: 같은 날 구간과 시작=끝', () => {
  assert.equal(isQuietAt(13 * 60, 12 * 60, 14 * 60), true);
  assert.equal(isQuietAt(14 * 60, 12 * 60, 14 * 60), false);
  assert.equal(isQuietAt(5, 8 * 60, 8 * 60), false);
});

test('정책 파싱: 깨진 값은 기본값', () => {
  assert.deepEqual(parsePolicy(null), DEFAULT_POLICY);
  assert.deepEqual(parsePolicy('{oops'), DEFAULT_POLICY);
  const p = parsePolicy('{"chargingOnly":true,"quiet":true,"quietStart":99999,"quietEnd":"x"}');
  assert.equal(p.chargingOnly, true);
  assert.equal(p.quietStart, 24 * 60 - 1);
  assert.equal(p.quietEnd, 7 * 60);
});
