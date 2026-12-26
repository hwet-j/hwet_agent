import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addMonths, alertBody, dday, expiryAlerts, nextDue, toItem, validDate, within } from '../src/automation/expiryPure.ts';

const it = (id: number, due: string, today: string) => toItem({ id, title: `항목${id}`, due, repeat_months: 12 }, today);

test('실제로 있는 날짜만 받는다', () => {
  for (const ok of ['2027-03-15', '2028-02-29']) assert.equal(validDate(ok), true);
  for (const bad of ['2027-02-29', '2027-13-01', '27-03-15', '', null, 20270315, '1999-01-01']) assert.equal(validDate(bad), false);
});

test('남은 날과 월말 갱신을 계산한다', () => {
  assert.equal(it(1, '2027-01-01', '2026-12-25').left, 7);
  assert.equal(it(1, '2026-12-20', '2026-12-25').left, -5);
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(nextDue('2026-12-31', 12, '2026-12-25'), '2027-12-31');
  assert.equal(nextDue('2023-05-10', 12, '2026-12-25'), '2027-05-10'); // 오래 지난 것도 앞으로 넘긴다
  assert.equal(nextDue('2027-01-31', 1, '2027-02-28'), '2027-03-31'); // 말일이 28일로 굳지 않는다
  assert.equal(nextDue('2026-12-31', 0, '2027-12-25'), '2026-12-31');
  assert.deepEqual([dday(0), dday(3), dday(-2)], ['오늘', 'D-3', '2일 지남']);
});

test('단계마다 한 번만 알리고, 건너뛴 단계는 몰아서 한 번 알린다', () => {
  const due = '2027-03-01';
  let seen = {};
  const on = (today: string) => { const r = expiryAlerts([it(1, due, today)], seen); seen = r.seen; return r.due.length; };
  assert.equal(on('2026-12-25'), 0); // 66일 전
  assert.equal(on('2026-12-31'), 1); // 60일
  assert.equal(on('2027-01-10'), 0);
  assert.equal(on('2027-02-20'), 1); // 30일을 건너뛰고 9일 전 → 14일 단계 한 번
  assert.equal(on('2027-02-22'), 1); // 7일
  assert.equal(on('2027-02-28'), 1); // 1일
  assert.equal(on('2027-03-01'), 1); // 당일
  assert.equal(on('2027-03-02'), 0); // 지난 뒤에는 반복하지 않는다
});

test('지난 것을 처음 등록하면 한 번 알리고, 갱신하면 새 기한으로 다시 알린다', () => {
  const a = expiryAlerts([it(1, '2026-12-01', '2026-12-25')], {});
  assert.equal(a.due.length, 1);
  assert.equal(expiryAlerts([it(1, '2026-12-01', '2026-12-26')], a.seen).due.length, 0);
  const renewed = expiryAlerts([it(1, '2027-01-10', '2026-12-26')], a.seen);
  assert.equal(renewed.due.length, 1);
  assert.deepEqual(Object.keys(renewed.seen), ['e|1|2027-01-10']); // 옛 기록은 남기지 않는다
});

test('화면용 목록은 가까운 순서, 알림 글은 5건까지', () => {
  const l = [1, 2, 3, 4, 5, 6].map((i) => it(i, `2027-01-0${7 - i}`, '2026-12-25'));
  assert.equal(within(l, 9)[0].title, '항목6');
  assert.equal(within(l, 9).length, 3);
  assert.match(alertBody(l), /외 1건$/);
});
