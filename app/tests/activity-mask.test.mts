import assert from 'node:assert/strict';
import { test } from 'node:test';

import { maskPhones, redactInput } from '../src/core/activityMask.ts';

test('기록: 전화번호 가운데를 가리고, 날짜·금액·긴 번호는 그대로 둔다', () => {
  assert.equal(maskPhones('김민수 010-1234-5678, 01098765432 로 연락'), '김민수 010-****-5678, 010-****-5432 로 연락');
  assert.equal(maskPhones('+82 10-1234-5678'), '+82 10-****-5678');
  assert.equal(maskPhones('02-123-4567'), '02-****-4567');
  for (const s of ['2026-12-27T15:00', '2026-01-05', '450000원', '1234010123456789', '101호 0 10']) assert.equal(maskPhones(s), s);
});

test('기록: 연락처·보호자는 입력했다는 사실만, 나머지는 그대로', () => {
  const r = JSON.parse(redactInput({ name: '박철수', phone: '01012345678', guardian: '보호자', guardian_phone: '010-1111-2222', rent: 500000, memo: '급하면 010-3333-4444', api_key: 'x', note: '' }));
  assert.deepEqual(r, { name: '박철수', phone: '(입력함)', guardian: '(입력함)', guardian_phone: '(입력함)', rent: 500000, memo: '급하면 010-****-4444', api_key: '***', note: '' });
  assert.equal(redactInput(undefined), '{}');
});
