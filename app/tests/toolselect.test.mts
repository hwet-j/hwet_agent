import assert from 'node:assert/strict';
import { test } from 'node:test';

import { groupsOfTool, selectGroups, selectTools } from '../src/agent/toolSelectPure.ts';

const names = ['add_task', 'set_reminder', 'calendar_app_events', 'gcal_list_events', 'flowledger_add', 'leaselog_query', 'rent_sync_to_flowledger', 'routinelog_log', 'launcher_open_app', 'world_brief', 'today_overview', 'connector_x'];
const tools = names.map((name) => ({ name }));
const pick = (text: string, history: { role: string; content: unknown }[] = [], hasImages = false) => selectGroups({ userText: text, history, hasImages });
const sel = (text: string, history: { role: string; content: unknown }[] = []) => selectTools(tools, pick(text, history)).map((t) => t.name);

test('그룹이 없는 도구는 항상 포함', () => {
  const out = sel('내일 3시 치과 약속');
  for (const n of ['add_task', 'set_reminder', 'today_overview', 'connector_x', 'calendar_app_events', 'gcal_list_events']) assert.ok(out.includes(n), n);
  for (const n of ['flowledger_add', 'leaselog_query', 'routinelog_log', 'launcher_open_app', 'world_brief']) assert.ok(!out.includes(n), n);
});

test('질문별 그룹 선택', () => {
  assert.deepEqual([...pick('점심 9천원 썼어')!], ['flowledger']);
  assert.deepEqual([...pick('101호 45만원 입금')!].sort(), ['flowledger', 'leaselog']);
  assert.ok(pick('비타민D 먹었어')!.has('routinelog'));
  assert.ok(pick('유튜브 열어줘')!.has('launcher'));
  assert.ok(pick('오늘 세계 뉴스')!.has('worldbrief'));
});

test('단서가 없으면 null(전부 보냄)이고 도구도 전부', () => {
  assert.equal(pick('고마워'), null);
  assert.equal(selectTools(tools, null).length, tools.length);
});

test('영수증 사진은 가계부', () => {
  assert.ok(pick('', [], true)!.has('flowledger'));
});

test('대화 중에는 이전에 쓴 그룹이 유지된다', () => {
  const history = [
    { role: 'user', content: '점심 9천원 썼어' },
    { role: 'assistant', content: [{ type: 'tool_use', id: 'a', name: 'flowledger_add', input: {} }] },
  ];
  assert.ok(sel('방금 거 취소해줘', history).includes('flowledger_add'));
  const h2 = [{ role: 'assistant', content: [{ type: 'tool_use', id: 'b', name: 'launcher_open_app', input: {} }] }];
  assert.ok(sel('그거 다시', h2).includes('launcher_open_app'));
});

test('월세 동기화 도구는 월세·가계부 중 하나만 있어도 포함, 순서 유지', () => {
  assert.ok(sel('이번 달 미납').includes('rent_sync_to_flowledger'));
  assert.ok(sel('커피 4500원').includes('rent_sync_to_flowledger'));
  const out = sel('이번 달 미납');
  assert.deepEqual(out, names.filter((n) => out.includes(n)));
  assert.deepEqual(groupsOfTool('rent_sync_to_flowledger'), ['leaselog', 'flowledger']);
});

test('흔한 말(점심·커피·얼마)만으로 앱을 좁히지 않는다', () => {
  assert.equal(pick('점심 12시에 김대리 만나'), null); // 단서 없음 → 전부
  assert.equal(pick('커피 한잔 하자고 연락해'), null);
  assert.ok(sel('점심 12시에 김대리 만나').includes('calendar_app_events'));
  assert.ok(pick('점심 9천원 썼어')!.has('flowledger')); // 금액·썼어는 확실한 단서
});

test('"하자고" 같은 말투는 월세 하자로 보지 않지만 하자 등록은 월세', () => {
  assert.ok(!pick('커피 한잔 하자고 연락해')); // 단서 없음
  assert.ok(pick('101호 누수 하자 등록해줘')!.has('leaselog'));
  assert.ok(pick('현관 하자가 생겼어')!.has('leaselog'));
});

test('일정 대화 중에 돈 얘기를 해도 가계부 도구를 보낸다', () => {
  const history = [{ role: 'user', content: '내일 3시 회의 일정 등록해줘' }];
  for (const userText of ['이번 달 돈 얼마나 나갔어?', '카드 내역 보여줘', '최근 거래 알려줘', '이번 달 쓴 돈', '플로우레저 열람해줘', 'flowleger 보여줘']) {
    assert.ok(selectGroups({ userText, history })?.has('flowledger'), userText);
  }
});

test('연동·읽기 자체를 물으면 모든 앱 도구를 보낸다', () => {
  for (const userText of ['다른 앱 읽을 수 있어?', '가계부 읽기 권한 있어?', '연동된 앱 뭐 있어?', '앱 데이터 읽어줘']) {
    assert.equal(selectGroups({ userText, history: [] }), null, userText);
  }
  assert.deepEqual([...selectGroups({ userText: '유튜브 앱 열어줘', history: [] })!], ['launcher']);
});
