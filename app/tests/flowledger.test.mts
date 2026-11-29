import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildAddArgs, buildUpdateArgs, filterTxs, previewText, previousPeriod, summarize, won, type LedgerQuery, type Tx,
} from '../src/integrations/flowledger/pure.ts';

test('금액 표기', () => {
  assert.equal(won(1234000), '1,234,000원');
  assert.equal(won(-500), '-500원');
});

test('추가 요청 검증: 정상/금액/유형/날짜/시간', () => {
  const a = buildAddArgs({ type: 'expense', amount: 9000, category: '외식', merchant: ' 김밥천국 ' }, 'req1');
  assert.deepEqual(a, { req_id: 'req1', type: 'expense', amount: 9000, category: '외식', merchant: '김밥천국' });
  assert.throws(() => buildAddArgs({ type: 'expense', amount: 0 }, 'r'));
  assert.throws(() => buildAddArgs({ type: 'expense', amount: 12.5 }, 'r'));
  assert.throws(() => buildAddArgs({ type: 'expense', amount: '9000' }, 'r'));
  assert.throws(() => buildAddArgs({ type: 'gift', amount: 1 }, 'r'));
  assert.throws(() => buildAddArgs({ type: 'expense', amount: 1, date: '2026-02-30' }, 'r'));
  assert.throws(() => buildAddArgs({ type: 'expense', amount: 1, date: '내일' }, 'r'));
  assert.throws(() => buildAddArgs({ type: 'expense', amount: 1, time: '25:00' }, 'r'));
  assert.throws(() => buildAddArgs({ type: 'expense', amount: 10_000_000_000 }, 'r'));
});

test('통장·이체는 지원하지 않는다: 이체 유형 거부, 통장 관련 필드는 요청에 실리지 않는다', () => {
  assert.throws(() => buildAddArgs({ type: 'transfer', amount: 100, account: 'a', to_account: 'b' }, 'r'), /expense, income/);
  const a = buildAddArgs({ type: 'expense', amount: 100, account: '국민카드', to_account: 'x' }, 'r');
  assert.ok(!('account' in a) && !('to_account' in a));
  assert.ok(!('account' in buildUpdateArgs({ id: 'x1', amount: 5, account: '국민카드' })));
});

test('수정 요청: 바꿀 항목 필수, 비우기', () => {
  assert.deepEqual(buildUpdateArgs({ id: 'x1', amount: 5000 }), { id: 'x1', amount: 5000 });
  assert.deepEqual(buildUpdateArgs({ id: 'x1', memo: '' }), { id: 'x1', memo: null });
  assert.throws(() => buildUpdateArgs({ id: 'x1' }));
  assert.throws(() => buildUpdateArgs({ amount: 1 }));
  assert.throws(() => buildUpdateArgs({ id: 'x1', time: '99:99' }));
});

test('미리보기 문구', () => {
  const args = buildAddArgs({ type: 'expense', amount: 9000, category: '식비>외식', merchant: '김밥천국' }, 'r');
  const t = previewText(args, '2026-11-27');
  assert.match(t, /지출 9,000원/);
  assert.ok(!/통장/.test(t));
  assert.match(t, /2026-11-27 \(오늘\)/);
});

const tx = (p: Partial<Tx>): Tx => ({ id: Math.random().toString(36), type: 'expense', amount: 1000, date: '2026-11-10', account: '국민은행', ...p });
const txs: Tx[] = [
  tx({ amount: 9000, category: '식비>외식', merchant: '김밥천국', date: '2026-11-02' }),
  tx({ amount: 12000, category: '식비>외식', merchant: '김밥천국', date: '2026-11-05' }),
  tx({ amount: 5000, category: '식비>카페/간식', merchant: '스타벅스', date: '2026-11-06', account: '신한카드' }),
  tx({ amount: 80000, category: '쇼핑>의류', merchant: '무신사', date: '2026-11-12', account: '신한카드' }),
  tx({ amount: 3_000_000, type: 'income', category: '급여', date: '2026-11-25' }),
  tx({ amount: 500000, type: 'transfer', to_account: '신한카드', date: '2026-11-20' }),
  tx({ amount: 20000, category: '식비>외식', date: '2026-10-05' }),
  tx({ amount: 30000, category: '쇼핑>의류', date: '2026-10-07' }),
];

test('통계: 합계·분류 롤업·비율·가맹점·이체 분리', () => {
  const s = summarize(txs, '2026-11-01', '2026-11-30');
  assert.equal(s.expense, 106000);
  assert.equal(s.income, 3_000_000);
  assert.equal(s.net, 2_894_000);
  assert.equal(s.transferTotal, 500000);
  assert.equal(s.period.days, 30);
  assert.equal(s.dailyAverageExpense, Math.round(106000 / 30));
  assert.deepEqual(s.byCategory.map((c) => c.category), ['쇼핑', '식비']);
  const food = s.byCategory.find((c) => c.category === '식비')!;
  assert.equal(food.amount, 26000);
  assert.equal(food.count, 3);
  assert.equal(food.ratio, Math.round((26000 / 106000) * 1000) / 10);
  assert.deepEqual(food.top[0], { name: '외식', amount: 21000 });
  assert.ok(!('byAccount' in s), '통장별 통계는 없다');
  assert.deepEqual(s.topMerchants[0], { merchant: '무신사', amount: 80000, count: 1 });
  assert.equal(s.largest[0].amount, 80000);
});

test('통계: 직전 기간 비교', () => {
  const prev = previousPeriod('2026-11-01', '2026-11-30');
  assert.deepEqual(prev, { from: '2026-10-02', to: '2026-10-31' });
  const s = summarize(txs, '2026-11-01', '2026-11-30', prev);
  assert.equal(s.previous?.expense, 50000);
  assert.equal(s.previous?.expenseChangePct, 112);
  assert.equal(s.previous?.categoryChanges[0].category, '쇼핑');
});

test('통계: 빈 기간·미분류', () => {
  const s = summarize([], '2026-11-01', '2026-11-07');
  assert.equal(s.expense, 0);
  assert.equal(s.byCategory.length, 0);
  const u = summarize([tx({ amount: 10 })], '2026-11-01', '2026-11-30');
  assert.equal(u.byCategory[0].category, '미분류');
});

test('거래 필터', () => {
  assert.equal(filterTxs(txs, { merchant: '스타' }).length, 1);
  assert.equal(filterTxs(txs, { category: '식비' }).length, 4);
  assert.equal(filterTxs(txs, { type: 'income' }).length, 1);
  assert.equal(filterTxs(txs, { min: 50000, max: 100000 }).length, 1);
  assert.equal(filterTxs(txs, { text: ' 김밥 천국' }).length, 2);
});

import { buildItems, expenseParts } from '../src/integrations/flowledger/pure.ts';

test('영수증 품목: 검증과 합계 일치', () => {
  const items = [
    { name: '우유 1L', qty: 2, unit_price: 2980, amount: 5960, category: '식비>장보기' },
    { name: '세제', amount: 8900, category: '쇼핑>생활용품' },
    { name: '쿠폰할인', amount: -1000 },
  ];
  assert.equal(buildItems(items, 13860)?.length, 3);
  assert.throws(() => buildItems(items, 14000), /품목 합계 13,860원 가 총액 14,000원/);
  assert.throws(() => buildItems([{ name: '', amount: 100 }]));
  assert.throws(() => buildItems([{ name: 'x', amount: 0 }]));
  assert.throws(() => buildItems([{ name: 'x', amount: 1.5 }]));
  assert.throws(() => buildItems([{ name: 'x', amount: 10, qty: 0 }]));
  assert.throws(() => buildItems([{ name: 'x', amount: 10, unit_price: -1 }]));
  assert.throws(() => buildItems('x'));
  assert.throws(() => buildItems(Array.from({ length: 101 }, () => ({ name: 'a', amount: 1 }))));
  assert.equal(buildItems(undefined), undefined);
});

test('추가 요청에 품목: 합계 불일치, 이체 유형 거부', () => {
  const ok = buildAddArgs({ type: 'expense', amount: 3000, merchant: '마트', items: [{ name: '두부', amount: 2000 }, { name: '콩나물', amount: 1000 }] }, 'r') as any;
  assert.equal(ok.items.length, 2);
  assert.throws(() => buildAddArgs({ type: 'expense', amount: 3000, items: [{ name: '두부', amount: 2000 }] }, 'r'), /달라요/);
  assert.throws(() => buildAddArgs({ type: 'transfer', amount: 10, to_account: 'b', items: [{ name: 'a', amount: 10 }] }, 'r'));
  assert.equal((buildAddArgs({ type: 'expense', amount: 5 }, 'r') as any).items, undefined);
});

test('수정 요청의 품목: 빈 배열은 삭제, 금액과 함께면 합계 검증', () => {
  assert.deepEqual((buildUpdateArgs({ id: 'x', items: [] }) as any).items, []);
  assert.throws(() => buildUpdateArgs({ id: 'x', amount: 100, items: [{ name: 'a', amount: 50 }] }));
  assert.equal((buildUpdateArgs({ id: 'x', items: [{ name: 'a', amount: 50 }] }) as any).items.length, 1);
});

test('미리보기에 품목 표시(최대 12줄)', () => {
  const items = Array.from({ length: 14 }, (_, i) => ({ name: `품목${i}`, amount: 100 }));
  const args = buildAddArgs({ type: 'expense', amount: 1400, items }, 'r');
  const t = previewText(args, '2026-11-27');
  assert.match(t, /품목 14개/);
  assert.match(t, /외 2개/);
});

test('통계: 품목 분류가 영수증을 쪼갠다', () => {
  const receipt: Tx = tx({ amount: 15000, category: '식비>장보기', merchant: '마트', date: '2026-11-03', items: [
    { name: '우유', amount: 5000 }, { name: '세제', amount: 9000, category: '쇼핑>생활용품' }, { name: '쿠폰', amount: 1000 },
  ] });
  assert.deepEqual(expenseParts(receipt), [
    { category: '식비>장보기', amount: 5000 }, { category: '쇼핑>생활용품', amount: 9000 }, { category: '식비>장보기', amount: 1000 },
  ]);
  const s = summarize([receipt], '2026-11-01', '2026-11-30');
  assert.equal(s.expense, 15000);
  assert.deepEqual(s.byCategory.map((c) => [c.category, c.amount, c.count]), [['쇼핑', 9000, 1], ['식비', 6000, 1]]);
  assert.deepEqual(s.topMerchants[0], { merchant: '마트', amount: 15000, count: 1 });
});
