import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createSerial } from '../src/integrations/serialPure.ts';
import { pickModel } from '../src/agent/modelPickPure.ts';

test('여러 요청은 한 번에 하나씩, 앞 요청이 끝난 뒤 간격을 두고 실행한다', async () => {
  const log: string[] = [];
  const sleeps: number[] = [];
  const run = createSerial({ gapMs: 500, sleep: async (ms) => { sleeps.push(ms); }, beforeRun: async () => { log.push('ready'); } });
  const job = (name: string, ms: number) => run(async () => {
    log.push(`start ${name}`);
    await new Promise((r) => setTimeout(r, ms));
    log.push(`end ${name}`);
    return name;
  });
  const out = await Promise.all([job('a', 20), job('b', 5), job('c', 1)]);
  assert.deepEqual(out, ['a', 'b', 'c']);
  assert.deepEqual(log.filter((l) => l !== 'ready'), ['start a', 'end a', 'start b', 'end b', 'start c', 'end c']); // 겹치지 않음
  assert.deepEqual(sleeps, [500, 500]); // 첫 요청은 바로, 이후는 간격
  assert.equal(log.filter((l) => l === 'ready').length, 3);
});

test('앞 요청이 실패해도 다음 요청은 실행된다', async () => {
  const run = createSerial({ gapMs: 0, sleep: async () => {} });
  const bad = run(async () => { throw new Error('x'); });
  const good = run(async () => 'ok');
  await assert.rejects(bad, /x/);
  assert.equal(await good, 'ok');
});

const base = { main: 'claude-sonnet-5-5', light: 'claude-haiku-5-5', userText: '점심 9천원', historyLen: 0, hasImages: false, groupCount: 1 };

test('가벼운 모델: 새 대화의 짧은 한 앱 요청에만', () => {
  assert.equal(pickModel(base), 'claude-haiku-5-5');
  assert.equal(pickModel({ ...base, light: '' }), base.main); // 기본(꺼짐)
  assert.equal(pickModel({ ...base, light: undefined }), base.main);
  assert.equal(pickModel({ ...base, historyLen: 2 }), base.main); // 이어지는 대화는 캐시 유지
  assert.equal(pickModel({ ...base, hasImages: true }), base.main);
  assert.equal(pickModel({ ...base, userText: '가'.repeat(41) }), base.main);
  assert.equal(pickModel({ ...base, groupCount: 2 }), base.main); // 여러 앱
  assert.equal(pickModel({ ...base, groupCount: null }), base.main); // 단서 없음
  assert.equal(pickModel({ ...base, groupCount: 0 }), base.main);
  assert.equal(pickModel({ ...base, light: base.main }), base.main);
});
