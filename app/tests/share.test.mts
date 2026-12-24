import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isShareUrl, sharedDraft, SHARE_TEXT_MAX } from '../src/core/sharePure.ts';

test('공유 주소만 알아본다', () => {
  assert.ok(isShareUrl('hwetassistant://expo-sharing'));
  assert.ok(!isShareUrl('hwetassistant://result?id=1'));
  assert.ok(!isShareUrl('/settings'));
});

test('글·링크는 합치고 이미지는 최대 3장, 나머지는 버림', () => {
  const img = (n: number) => ({ shareType: 'image', value: `content://v${n}`, contentUri: `file://${n}.jpg` });
  const d = sharedDraft([{ shareType: 'text', value: ' 내일 3시 치과 ' }, { shareType: 'url', value: 'https://example.com' }, img(1), img(2), img(3), img(4), { shareType: 'video', value: 'x' }]);
  assert.equal(d.text, '내일 3시 치과\nhttps://example.com');
  assert.deepEqual(d.images, ['file://1.jpg', 'file://2.jpg', 'file://3.jpg']);
  assert.equal(sharedDraft([{ shareType: 'text', value: 'a'.repeat(9000) }]).text.length, SHARE_TEXT_MAX);
});
