import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sameRow } from '../src/screens/chatRowPure.ts';

test('대화 줄: 내용이 같으면 같은 줄, 실패 표시나 링크 주소가 바뀌면 다른 줄', () => {
  const tool = { key: '1-0', kind: 'tool', tool: 'x', text: '조회', icon: '🔎', failed: false };
  assert.equal(sameRow(tool, { ...tool }), true);
  assert.equal(sameRow(tool, { ...tool, failed: true }), false);
  assert.equal(sameRow({ key: '2', kind: 'assistant', text: '가' }, { key: '2', kind: 'assistant', text: '가나' }), false);
  const link = (path: string) => ({ key: '1-0-l', kind: 'link', link: { app: 'flowledger', label: '열기', path } });
  assert.equal(sameRow(link('list'), link('list')), true);
  assert.equal(sameRow(link('list'), link('stats')), false);
});
