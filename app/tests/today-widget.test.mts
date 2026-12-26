import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fitRows, maxRows, todayRows } from '../src/widget/todayPure.ts';
import { buildDigest, monthSpent } from '../src/automation/digestPure.ts';

const base = { today: '2026-12-25', unpaid: null, payToday: null, expiring: null, events: null, routinesLeft: null, tasks: null } as never as Parameters<typeof todayRows>[0];

test('읽지 못한 앱은 줄을 만들지 않는다', () => assert.deepEqual(todayRows(base, [], '09:00'), []));

test('지나간 일정은 빼고 종일 일정과 남은 일정만 보인다', () => {
  const events = [
    { title: '아침 회의', start: '2026-12-25T08:00', allDay: false },
    { title: '저녁 약속', start: '2026-12-25T19:00', allDay: false },
    { title: '크리스마스', start: '2026-12-25', allDay: true },
  ];
  const [r] = todayRows({ ...base, events } as never, [], '12:00');
  assert.equal(r.title, '남은 일정 2건');
  assert.equal(r.detail, '크리스마스 · 19:00 저녁 약속');
  const [none] = todayRows({ ...base, events: [events[0]] } as never, [], '12:00');
  assert.equal(none.title, '남은 일정 없음');
  assert.equal(none.tone, 'done');
});

test('미납·만료·지출을 보이고 급한 것은 표시한다', () => {
  const rows = todayRows(
    { ...base, unpaid: [{ building: '행복', room: '101호', remaining: 500000, overdue: true }], spent: 123456, budgets: [] } as never,
    [{ title: '자동차 보험', left: 3, label: 'D-3' }], '12:00');
  assert.deepEqual(rows.map((r) => [r.key, r.tone]), [['rent', 'warn'], ['expiry', 'warn'], ['spent', 'normal']]);
  assert.equal(rows[0].title, '월세 미납 1건 · 500,000원');
  assert.equal(rows[2].title, '이번 달 지출 123,456원');
});

test('칸이 좁으면 급한 줄을 남기고 순서는 지킨다', () => {
  const mk = (key: string, tone: string) => ({ key, tone }) as never;
  const rows = [mk('events', 'done'), mk('routines', 'normal'), mk('rent', 'warn'), mk('spent', 'normal')];
  assert.deepEqual(fitRows(rows, 2).map((r) => r.key), ['routines', 'rent']);
  assert.equal(maxRows(60), 1);
  assert.equal(maxRows(180), 2);
  assert.equal(maxRows(1000), 6);
});

test('이번 달 지출은 수입·지난달·미래를 빼고 더한다', () => {
  const t = (type: string, amount: number, date: string) => ({ type, amount, date });
  assert.equal(monthSpent([t('expense', 1000, '2026-12-01'), t('expense', 500, '2026-12-25'), t('expense', 9, '2026-12-26'), t('income', 7, '2026-12-02'), t('expense', 3, '2026-11-30')], '2026-12-25'), 1500);
});

test('요약 알림에 만료일이 들어가고 지출만으로는 알리지 않는다', () => {
  assert.match(buildDigest({ ...base, expiries: [{ title: '여권', left: 0 }, { title: '검사', left: -2 }] }).body, /만료일: 여권 오늘 · 검사 2일 지남/);
  assert.equal(buildDigest({ ...base, spent: 1000 }).empty, true);
});
