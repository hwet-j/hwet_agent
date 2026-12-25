import type { AgentTool } from '@/agent/tool';

import { setExpiry } from './controls';
import { addExpiry, expiryItems, getExpiryNotify, listExpiries, removeExpiry, updateExpiry, ymd } from './expiry';
import { daysLeft } from './expiryPure';

const id = (v: unknown): number => {
  if (typeof v !== 'number' || !Number.isInteger(v)) throw new Error('id 는 정수여야 합니다');
  return v;
};

/** 보험·자동차 검사·여권·면허·구독처럼 기한이 있는 것 */
export const expiryTools: AgentTool[] = [
  {
    name: 'save_expiry',
    label: '만료일 저장',
    describe: (i) => `만료일 저장: ${i.title ?? `#${i.id}`}${i.date ? ` (${i.date})` : ''}`,
    description: '보험·자동차 검사·여권·면허·계약처럼 만료일이 있는 것을 저장한다. 60·30·14·7·1일 전과 당일에 비서가 알려 준다. id 를 주면 기존 항목을 고친다("여권 갱신했어, 2036년 3월까지"). 월세 계약 만기는 LeaseLog 에서 자동으로 읽으므로 저장하지 않는다. 날짜를 모르면 먼저 묻는다.',
    needsConfirm: false,
    inputSchema: { type: 'object', properties: { id: { type: 'integer', description: '고칠 때만 (list_expiries 의 id)' }, title: { type: 'string' }, date: { type: 'string', description: '만료일 YYYY-MM-DD' }, repeat_months: { type: 'integer', description: '갱신 주기(개월). 1년마다면 12, 없으면 0' } } },
    async run(input) {
      if (input.id !== undefined) return { updated: await updateExpiry(id(input.id), { title: input.title, due: input.date, months: input.repeat_months }) };
      const newId = await addExpiry(input.title, input.date, input.repeat_months);
      let notify = await getExpiryNotify();
      if (!notify) notify = (await setExpiry(true)).ok;
      return { id: newId, days_left: daysLeft(ymd(new Date()), input.date as string), ...(notify ? {} : { note: '알림 권한이 없어 미리 알려 주지 못해요. 활동 탭 → 자동화에서 켜 달라고 안내하세요.' }) };
    },
  },
  {
    name: 'list_expiries',
    label: '만료일 조회',
    readOnly: true,
    needsConfirm: false,
    describe: () => '만료일 조회',
    description: '저장한 만료일과 월세 계약 만기를 가까운 순서로 조회한다. left 는 남은 일수(음수면 지남). id 가 있는 것만 고치거나 지울 수 있다.',
    inputSchema: { type: 'object', properties: {} },
    async run() {
      const ids = new Map((await listExpiries()).map((r) => [`e|${r.id}|${r.due}`, r]));
      return (await expiryItems()).slice(0, 100).map((i) => ({ id: ids.get(i.key)?.id, title: i.title, date: i.due, left: i.left, repeat_months: ids.get(i.key)?.repeat_months }));
    },
  },
  {
    name: 'delete_expiry',
    label: '만료일 삭제',
    describe: (i) => `만료일 삭제 (#${i.id})`,
    description: 'id 로 만료일을 삭제한다. 되돌릴 수 없다.',
    needsConfirm: true,
    inputSchema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] },
    async run(input) { return { deleted: await removeExpiry(id(input.id)) }; },
  },
];
