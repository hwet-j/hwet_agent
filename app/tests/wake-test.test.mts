import assert from 'node:assert/strict';
import { test } from 'node:test';

import { levelBar, testStep } from '../src/wakeword/testPure.ts';

test('호출 테스트 단계', () => {
  const t0 = 1000;
  assert.equal(testStep(t0, { lastHeard: 0, testAt: 0, testText: '' }), 'waiting');
  assert.equal(testStep(t0, { lastHeard: 500, testAt: 2000, testText: '예전 말' }), 'waiting');
  assert.equal(testStep(t0, { lastHeard: 1500, testAt: 0, testText: '' }), 'detected');
  assert.equal(testStep(t0, { lastHeard: 1500, testAt: 3000, testText: '오늘 날씨' }), 'recognized');
  assert.equal(testStep(t0, { lastHeard: 1500, testAt: 3000, testText: '  ' }), 'missed');
});

test('마이크 막대', () => {
  assert.equal(levelBar(0), 0);
  assert.equal(levelBar(1), 1);
  assert.ok(levelBar(0.01) > 0.05);
  assert.equal(levelBar(-1), 0);
});
