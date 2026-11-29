import assert from 'node:assert/strict';
import { test } from 'node:test';

import { pickEntry, summarizeEdition } from '../src/integrations/worldbrief/pure.ts';

const index = {
  latest: '2026-11-29-am',
  editions: [
    { id: '2026-11-29-am', date: '2026-11-29', slot: 'am', path: 'data/editions/2026-11-29-am.json' },
    { id: '2026-11-28-pm', date: '2026-11-28', slot: 'pm', path: 'data/editions/2026-11-28-pm.json' },
    { id: '2026-11-28-am', date: '2026-11-28', slot: 'am', path: 'data/editions/2026-11-28-am.json' },
    { id: 'evil', date: '2026-11-30', slot: 'am', path: '../../etc/passwd' },
  ],
};

test('회차 고르기: 최신, 날짜(그날 가장 최근 회차), 위험한 경로 거부', () => {
  assert.equal(pickEntry(index)?.id, '2026-11-29-am');
  assert.equal(pickEntry(index, '2026-11-28')?.id, '2026-11-28-pm');
  assert.equal(pickEntry(index, '2026-11-30'), null);
  assert.equal(pickEntry(null), null);
  assert.equal(pickEntry({ latest: 'evil', editions: [index.editions[3]] }), null);
});

const ed = {
  id: '2026-11-29-am', title: '11월 29일 아침 브리핑', generatedAt: '2026-11-29T08:00:00+09:00', headline: ['A', 'B'], recap: '어제는…',
  themes: [{ title: '흐름', summary: '요약' }],
  worldFlow: [{ id: 'x', title: '관세', stage: 'ongoing', summary: '지금까지', today: '오늘은' }],
  regions: [
    { code: 'KR', items: [{ topic: 'politics', title: 'k1', summary: 's', importance: 1 }, { topic: 'tech', title: 'k2', summary: 's', importance: 3 }] },
    { code: 'US', items: [{ topic: 'economy', title: 'u1', summary: 'x'.repeat(500), importance: 2 }] },
  ],
};

test('요약: 중요도 순, 지역·주제 필터, 글자 수 제한', () => {
  const all = summarizeEdition(ed)!;
  assert.deepEqual(all.items.map((i) => i.title), ['k2', 'u1', 'k1']);
  assert.equal(all.items[1].summary.length, 260);
  assert.deepEqual(summarizeEdition(ed, { region: 'us' })!.items.map((i) => i.title), ['u1']);
  assert.deepEqual(summarizeEdition(ed, { topic: 'tech' })!.items.map((i) => i.title), ['k2']);
  assert.equal(summarizeEdition(ed, { maxItems: 1 })!.items.length, 1);
  assert.equal(all.worldFlow[0].today, '오늘은');
  assert.equal(summarizeEdition('x'), null);
});
