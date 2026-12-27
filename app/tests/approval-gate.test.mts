import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createApprovalGate } from '../src/agent/approvalGate.ts';

const tool = (name: string, needsConfirm: boolean, skip?: boolean) =>
  ({ name, label: name, description: '', inputSchema: {}, needsConfirm, ...(skip === undefined ? {} : { skipConfirm: async () => skip }), run: async () => null }) as never;

test('같은 요청에서 60번 삭제해도 승인은 한 번만 묻는다', async () => {
  let asked = 0;
  const gate = createApprovalGate(async () => { asked++; return true; });
  const del = tool('calendar_app_delete_event', true);
  for (let i = 0; i < 60; i++) assert.equal(await gate(del, { id: String(i) }), true);
  assert.equal(asked, 1);
});

test('다른 종류의 도구는 따로 묻는다', async () => {
  const asked: string[] = [];
  const gate = createApprovalGate(async (t) => { asked.push(t.name); return true; });
  await gate(tool('a', true), {});
  await gate(tool('b', true), {});
  await gate(tool('a', true), {});
  assert.deepEqual(asked, ['a', 'b']);
});

test('거부하면 실행하지 않고, 기억하지 않아 다시 요청하면 또 묻는다', async () => {
  let asked = 0;
  const gate = createApprovalGate(async () => { asked++; return false; });
  assert.equal(await gate(tool('del', true), {}), false);
  assert.equal(await gate(tool('del', true), {}), false);
  assert.equal(asked, 2);
});

test('확인이 필요 없는 도구는 묻지 않고, 요청마다 새로 시작한다', async () => {
  let asked = 0;
  const confirm = async () => { asked++; return true; };
  assert.equal(await createApprovalGate(confirm)(tool('add', false), {}), true);
  assert.equal(asked, 0);
  const t = tool('del', true);
  await createApprovalGate(confirm)(t, {});
  await createApprovalGate(confirm)(t, {}); // 새 요청 = 새 게이트
  assert.equal(asked, 2);
});

test('skipConfirm 이 true 면 묻지 않는다', async () => {
  let asked = 0;
  const gate = createApprovalGate(async () => { asked++; return true; });
  assert.equal(await gate(tool('x', true, true), {}), true);
  assert.equal(asked, 0);
});

test('confirmEach 도구는 승인해도 건마다 다시 묻는다 (101호 퇴실 승인이 102호까지 이어지지 않는다)', async () => {
  let asked = 0;
  const gate = createApprovalGate(async () => { asked++; return true; });
  const t = { ...(tool('leaselog_move_out', true) as object), confirmEach: true } as never;
  await gate(t, { room: '101' });
  await gate(t, { room: '102' });
  assert.equal(asked, 2);
});
