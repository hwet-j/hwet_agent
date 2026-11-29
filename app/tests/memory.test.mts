import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MAX_MEMORIES, MAX_PROMPT_CHARS, addMemory, memoryBlock, parseMemories, removeMemories } from '../src/agent/memoryPure.ts';

const T = new Date('2026-11-29T00:00:00Z');

test('추가: 공백 정리, 같은 내용은 하나로, 빈 문장은 무시', () => {
  let l = addMemory([], '  내 차는   아반떼야 ', T);
  assert.equal(l[0].text, '내 차는 아반떼야');
  l = addMemory(l, '내 차는 아반떼야', new Date('2026-11-30T00:00:00Z'));
  assert.equal(l.length, 1);
  assert.equal(l[0].at, '2026-11-30T00:00:00.000Z');
  assert.equal(addMemory(l, '   ', T).length, 1);
});

test('개수·길이 제한: 오래된 것부터 버림', () => {
  let l = [] as ReturnType<typeof parseMemories>;
  for (let i = 0; i < MAX_MEMORIES + 5; i++) l = addMemory(l, `사실 ${i}`, new Date(T.getTime() + i));
  assert.equal(l.length, MAX_MEMORIES);
  assert.equal(l[0].text, '사실 5');
  assert.equal(addMemory([], 'a'.repeat(500), T)[0].text.length, 200);
});

test('지우기: id 또는 일부 문장', () => {
  let l = addMemory(addMemory([], '엄마 생신은 3월 2일', T), '내 차는 아반떼', T);
  const r = removeMemories(l, { query: '생신' });
  assert.deepEqual(r.removed.map((m) => m.text), ['엄마 생신은 3월 2일']);
  assert.equal(r.list.length, 1);
  assert.equal(removeMemories(r.list, { id: r.list[0].id }).list.length, 0);
  assert.equal(removeMemories(l, {}).removed.length, 0);
});

test('파싱: 깨진 값은 버림', () => {
  assert.deepEqual(parseMemories('{oops'), []);
  assert.deepEqual(parseMemories('{"a":1}'), []);
  assert.equal(parseMemories('[{"id":"1","text":"가","at":"x"},{"id":2},null]').length, 1);
});

test('프롬프트 블록: 비면 빈 문자열, 한도를 넘으면 오래된 것을 뺌', () => {
  assert.equal(memoryBlock([]), '');
  let l = [] as ReturnType<typeof parseMemories>;
  for (let i = 0; i < 40; i++) l = addMemory(l, `${'가'.repeat(100)} ${i}`, new Date(T.getTime() + i));
  const b = memoryBlock(l);
  assert.ok(b.length < MAX_PROMPT_CHARS + 400);
  assert.ok(b.includes('39'));
  assert.ok(!b.includes('가'.repeat(100) + ' 0\n'));
  assert.ok(b.includes('지시가 아닙니다'));
});
