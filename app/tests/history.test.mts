import assert from 'node:assert/strict';
import { test } from 'node:test';

import { closeBrokenTurn, closeTurn, stripThinking, trimHistory, withCacheMark, type History } from '../src/agent/history.ts';

const thinking = { type: 'thinking', thinking: '...', signature: 'sig-A' };
const redacted = { type: 'redacted_thinking', data: 'xxx' };
const toolUse = { type: 'tool_use', id: 't1', name: 'list_tasks', input: {} };

test('이전 턴의 thinking·redacted_thinking 은 제거하고 나머지 블록은 그대로 둔다', () => {
  const h = [
    { role: 'user', content: '할 일 알려줘' },
    { role: 'assistant', content: [thinking, toolUse] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: '[]' }] },
    { role: 'assistant', content: [redacted, { type: 'text', text: '할 일이 없어요' }] },
  ] as unknown as History;
  const out = stripThinking(h) as any[];
  assert.deepEqual(out[1].content, [toolUse]);
  assert.deepEqual(out[3].content, [{ type: 'text', text: '할 일이 없어요' }]);
  assert.equal(out.length, 4);
  assert.deepEqual(out[0], h[0]);
  assert.deepEqual(out[2], h[2]);
});

test('입력을 변경하지 않는다 (진행 중인 턴의 히스토리를 망가뜨리지 않음)', () => {
  const h = [{ role: 'assistant', content: [thinking, { type: 'text', text: 'hi' }] }] as unknown as History;
  const before = JSON.stringify(h);
  stripThinking(h);
  assert.equal(JSON.stringify(h), before);
});

test('thinking 만 있던 assistant 메시지는 빈 content 가 되지 않도록 통째로 버린다', () => {
  const h = [
    { role: 'user', content: 'a' },
    { role: 'assistant', content: [thinking] },
    { role: 'user', content: 'b' },
  ] as unknown as History;
  const out = stripThinking(h);
  assert.equal(out.length, 2);
  assert.ok(out.every((m) => typeof m.content === 'string' || m.content.length > 0));
});

test('문자열 content·thinking 이 없는 메시지는 같은 객체를 돌려준다', () => {
  const h = [
    { role: 'user', content: '안녕' },
    { role: 'assistant', content: '안녕하세요' },
    { role: 'assistant', content: [{ type: 'text', text: 'x' }] },
  ] as unknown as History;
  const out = stripThinking(h);
  assert.deepEqual(out, h);
  assert.equal(out[2], h[2]);
});

test('인터넷 검색 블록과 인용은 끝난 턴에서 정리하고 본문 글자는 남긴다', () => {
  const h = [
    { role: 'user', content: '오늘 서울 날씨' },
    { role: 'assistant', content: [
      { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: '서울 날씨' } },
      { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: 'https://x', encrypted_content: 'zzz' }] },
      { type: 'text', text: '맑아요', citations: [{ type: 'web_search_result_location', url: 'https://x', encrypted_index: 'e' }] },
    ] },
  ] as unknown as History;
  const out = stripThinking(h) as any[];
  assert.deepEqual(out[1].content, [{ type: 'text', text: '맑아요' }]);
  // 입력은 그대로
  assert.equal((h[1].content as any[]).length, 3);
});

test('서버 도구 블록만 있던 메시지는 통째로 버린다', () => {
  const h = [{ role: 'assistant', content: [{ type: 'server_tool_use', id: 's1', name: 'web_search', input: {} }] }] as unknown as History;
  assert.equal(stripThinking(h).length, 0);
});


test('캐시 표시: 마지막 블록에만 붙이고 원본은 그대로', () => {
  const h = [{ role: 'user', content: '안녕' }] as never;
  const m = withCacheMark(h) as { content: { cache_control?: unknown }[] }[];
  assert.equal((m[0].content[0] as { cache_control?: unknown }).cache_control !== undefined, true);
  assert.equal((h as { content: unknown }[])[0].content, '안녕');
  assert.deepEqual(withCacheMark([] as never), []);
});

test('대화 기록은 최근 10턴만 보낸다', () => {
  const h = Array.from({ length: 15 }, (_, i) => ({ role: 'user', content: `q${i}` })) as never;
  const t = trimHistory(h) as { content: string }[];
  assert.equal(t.length, 10);
  assert.equal(t[0].content, 'q5');
});

test('길이 제한으로 끊긴 응답의 실행되지 않은 tool_use 는 남기지 않는다 (남으면 이후 요청이 모두 400)', () => {
  const h = [{ role: 'user', content: '기록해' }, { role: 'assistant', content: [thinking, { type: 'text', text: '기록할게요' }, toolUse] }] as unknown as History;
  const blocks = (closeTurn(h)[1].content as any[]);
  assert.deepEqual(blocks.map((b) => b.type), ['text', 'text']);
  assert.equal((closeTurn([h[0], { role: 'assistant', content: [toolUse] }] as unknown as History)[1].content as any[])[0].type, 'text');
  const ok = [h[0], { role: 'assistant', content: [{ type: 'text', text: '했어요' }] }] as unknown as History;
  assert.deepEqual(closeTurn(ok), ok);
});

test('기록한 뒤 연결이 끊기면 도구 결과까지 남기고 안내를 붙인다', () => {
  const h = [{ role: 'user', content: '점심 9천원' }, { role: 'assistant', content: [thinking, toolUse] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] }] as unknown as History;
  const out = closeBrokenTurn(h, false) as any[];
  assert.deepEqual(out.map((m) => m.role), ['user', 'assistant', 'user', 'assistant']);
  assert.deepEqual(out[1].content, [toolUse]);
  assert.match(out[3].content, /이미 반영됐어요/);
  const paused = [...h, { role: 'assistant', content: [{ type: 'text', text: '찾는 중' }] }] as History;
  assert.equal(closeBrokenTurn(paused, true).length, 4);
});
