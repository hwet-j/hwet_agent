import assert from 'node:assert/strict';
import { test } from 'node:test';

import { makeBackup, memoriesToAdd, missingRows, parseBackup } from '../src/core/backupPure.ts';

const task = { title: '장보기', due: null, done: 0, created_at: '2026-12-01T00:00:00Z' };
const note = { title: '메모', body: '내용', created_at: '2026-12-01T00:00:00Z' };

test('내보낸 것을 그대로 읽고, 이미 있는 것은 다시 넣지 않는다', () => {
  const b = parseBackup(JSON.stringify(makeBackup([task], [note], [{ id: 'a', text: '커피 좋아함', at: '2026-12-01' }])));
  assert.equal(b.memories[0].text, '커피 좋아함');
  assert.deepEqual(missingRows(b, [task], []), { tasks: [], notes: [note] });
});

test('다른 파일·깨진 내용은 거절', () => {
  assert.throws(() => parseBackup('abc'), /JSON/);
  assert.throws(() => parseBackup('{"app":"x"}'), /비서 백업/);
  assert.throws(() => parseBackup(JSON.stringify({ ...makeBackup([], [], []), tasks: [{ title: 1 }] })), /올바르지/);
});

test('기억은 남는 자리만큼만: 기존 것을 밀어내지 않는다', () => {
  const cur = Array.from({ length: 49 }, (_, i) => ({ text: `c${i}` }));
  const inc = ['c0', 'n1', 'n2'].map((text) => ({ id: text, text, at: 'x' }));
  assert.deepEqual(memoriesToAdd(cur, inc).map((m) => m.text), ['n2']);
  assert.deepEqual(memoriesToAdd([...cur, { text: 'z' }], inc), []);
});
