import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyStats, fmtTok, fromApi, inTokens, line, parseStats, record, resetChat } from '../src/agent/usagePure.ts';

test('API usage 변환과 누적', () => {
  const u = fromApi({ input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 900, cache_creation_input_tokens: 10, server_tool_use: { web_search_requests: 2 } });
  assert.equal(inTokens(u), 1010);
  let s = emptyStats('2026-12-03');
  s = record(s, '2026-12-03', u);
  s = record(s, '2026-12-03', fromApi({ input_tokens: 1, output_tokens: 2 }));
  assert.equal(s.total.calls, 2);
  assert.equal(s.days['2026-12-03'].output, 52);
  assert.equal(s.chat.searches, 2);
  assert.equal(resetChat(s).chat.calls, 0);
  assert.equal(resetChat(s).total.calls, 2);
});

test('이상한 값은 0 으로, 손상된 저장값은 새로 시작', () => {
  assert.deepEqual(fromApi(undefined), { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, searches: 0, calls: 1 });
  assert.equal(parseStats('{oops', '2026-12-03').total.calls, 0);
  assert.equal(parseStats(null, '2026-12-03').since, '2026-12-03');
});

test('60일 넘은 날짜는 버리고 표시 형식', () => {
  let s = emptyStats('2026-01-01');
  for (let i = 1; i <= 70; i++) s = record(s, `2026-${String(Math.ceil(i / 28)).padStart(2, '0')}-${String(((i - 1) % 28) + 1).padStart(2, '0')}`, fromApi({ input_tokens: 1 }));
  assert.ok(Object.keys(s.days).length <= 60);
  assert.equal(fmtTok(1234), '1.2k');
  assert.equal(line(fromApi({ input_tokens: 5, output_tokens: 7 })), '입력 5 · 출력 7');
});
