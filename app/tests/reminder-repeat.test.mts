import assert from 'node:assert/strict';
import { test } from 'node:test';

import { describeRepeat, parseRepeat, repeatTrigger } from '../src/builtin/reminderPure.ts';

test('반복 값 파싱', () => {
  assert.equal(parseRepeat('daily'), 'daily');
  assert.equal(parseRepeat('weekly'), 'weekly');
  assert.equal(parseRepeat('monthly'), 'none');
  assert.equal(parseRepeat(undefined), 'none');
});

test('반복 트리거: 시·분과 요일(일요일=1)', () => {
  const mon9 = new Date(2026, 10, 30, 9, 5); // 2026-11-30 은 월요일
  assert.equal(mon9.getDay(), 1);
  assert.deepEqual(repeatTrigger(mon9, 'daily'), { kind: 'daily', hour: 9, minute: 5 });
  assert.deepEqual(repeatTrigger(mon9, 'weekly'), { kind: 'weekly', weekday: 2, hour: 9, minute: 5 });
  assert.equal(repeatTrigger(mon9, 'none'), null);
});

test('반복 설명', () => {
  assert.equal(describeRepeat({ type: 'daily', hour: 9, minute: 0 }), '매일 09:00');
  assert.equal(describeRepeat({ type: 'weekly', weekday: 2, hour: 7, minute: 30 }), '매주 월 07:30');
  assert.equal(describeRepeat({ type: 'weekly', weekday: 1, hour: 7, minute: 30 }), '매주 일 07:30');
  assert.equal(describeRepeat({ type: 'date', value: 1 }), null);
  assert.equal(describeRepeat(null), null);
});
