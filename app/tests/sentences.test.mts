import assert from 'node:assert/strict';
import { test } from 'node:test';

import { takeSentences } from '../src/voice/sentencesPure.ts';

test('문장 단위로 자르고 끝나지 않은 부분은 남긴다', () => {
  const r = takeSentences('내일 오후 3시에 치과 약속이 있어요. 그리고 4시에는 회');
  assert.deepEqual(r.sentences, ['내일 오후 3시에 치과 약속이 있어요.']);
  assert.equal(r.rest, ' 그리고 4시에는 회');
});

test('문장 끝 부호 바로 뒤에 공백이 올 때만 끊는다 (소수점·약어 보호)', () => {
  assert.deepEqual(takeSentences('이번 달 수입은 3.5백만 원이에요').sentences, []);
  assert.deepEqual(takeSentences('이번 달 수입은 3.5백만 원이에요. ').sentences, ['이번 달 수입은 3.5백만 원이에요.']);
});

test('짧은 문장은 다음과 합친다', () => {
  const r = takeSentences('네. 일정을 등록했어요. 다음 일정은 없어요.');
  assert.deepEqual(r.sentences, ['네. 일정을 등록했어요.']);
});

test('줄바꿈도 경계, 마지막에는 남은 것을 모두 내보낸다', () => {
  assert.deepEqual(takeSentences('첫째 항목은 장보기예요\n둘째 항목은 병원이에요').sentences, ['첫째 항목은 장보기예요']);
  const f = takeSentences('끝나지 않은 말', true);
  assert.deepEqual(f.sentences, ['끝나지 않은 말']);
  assert.equal(f.rest, '');
  assert.deepEqual(takeSentences('   ', true).sentences, []);
});
