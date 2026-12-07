import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dbBaseUrl, isDatabricksHost, scrub } from '../src/agent/connPure.ts';

test('작업공간 주소 → AI Gateway Anthropic 기본 주소', () => {
  assert.equal(dbBaseUrl('adb-123.7.azuredatabricks.net'), 'https://adb-123.7.azuredatabricks.net/ai-gateway/anthropic');
  assert.equal(dbBaseUrl(' https://x.cloud.databricks.com/some/path?o=1 '), 'https://x.cloud.databricks.com/ai-gateway/anthropic');
  assert.equal(dbBaseUrl(''), null);
  assert.equal(dbBaseUrl('http://x.cloud.databricks.com'), null);
  assert.equal(dbBaseUrl('localhost'), null);
});

test('오류 메시지의 토큰은 가린다', () => {
  assert.ok(!scrub('401 token dapi1234567890abcdef bad').includes('1234567890'));
  assert.ok(!scrub('key sk-ant-api03-ABCDEFGHIJ').includes('ABCDEFGHIJ'));
});

test('알려진 Databricks 도메인만 확인 없이 통과', () => {
  assert.equal(isDatabricksHost('adb-123.7.azuredatabricks.net'), true);
  assert.equal(isDatabricksHost('https://x.cloud.databricks.com/path'), true);
  assert.equal(isDatabricksHost('x.gcp.databricks.com'), true);
  assert.equal(isDatabricksHost('evil-azuredatabricks.net.example.com'), false);
  assert.equal(isDatabricksHost('azuredatabricks.net.evil.com'), false);
  assert.equal(isDatabricksHost('notazuredatabricks.net'), false);
  assert.equal(isDatabricksHost('example.com'), false);
  assert.equal(isDatabricksHost('http://x.cloud.databricks.com'), false);
});

test('scrub 은 Bearer 토큰도 가린다', () => {
  assert.equal(scrub('401 Authorization: Bearer abcdef123456789 invalid').includes('abcdef123456789'), false);
  assert.equal(scrub('bad dapi1234567890abcdef').includes('1234567890abcdef'), false);
});
